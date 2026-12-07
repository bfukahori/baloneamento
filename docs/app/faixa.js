// Cabeçalho (logo, nome, abas, acesso rápido, rótulo do arquivo, botões de canto) e a faixa com uma página por aba,
// montada da tabela FAIXA, como o _faixa do programa. Aqui ficam também o modo compacto, o recolher e os atalhos (F1).
// A aba Estilo é montada pelo estilo.js (submenu, prévia e controles).
import { A, atualizarAcoes, agendarAcoes } from "./acoes.js";
import { el, botao, grupo, campo, dica, mostrarAtalhos, aplicarTema, temaAtual, direitaParaEsquerda } from "./ui.js";
import { ouvir } from "./estado.js";
import { comboFolha, campoProximo } from "./visor.js";
import { T } from "./textos.js";

export const ABAS = ["Arquivo", "Início", "Estilo", "Exibir"];
const ABA_INICIAL = 1; // Início, como no programa
const CELULAR = 700;   // abaixo disto: faixa só com ícones, a página da aba rola por toque

/* Faixa declarativa: aba → grupos [título, ...itens]. Item:
   - "chave": ação registrada, botão grande (ícone 24 px sobre o nome);
   - {coluna: [...]}: itens empilhados; "chave" na coluna vira botão pequeno (ícone 16 px ao lado do nome);
   - {campo: "rótulo", controle: () => elemento}: rótulo + controle (os rótulos de uma coluna se alinham pelo maior);
   - {controle: () => elemento}: o controle sozinho.
   null = página montada por outro módulo (Estilo). */
export const FAIXA = [
  // Arquivo: abrir e entregar
  [["Abrir", "abrir", "recentes", "fechar"],
    ["Salvar", "salvar", "salvar_como"],
    ["Exportar", "excel", { coluna: ["pdf", "jpg", "png"] }, { coluna: ["dwg", "dxf"] }],
    ["Imprimir", "imprimir"]],
  // Início: pôr, numerar, selecionar, conferir
  [["Numeração", { coluna: [{ campo: "Próximo nº", controle: campoProximo }, "renumerar", "espaco"] }],
    ["Seleção", { coluna: ["tudo", "nada"] }],
    ["Balão", { coluna: ["numero", "seta", "excluir"] }],
    ["Zonas", "zona"],
    ["Cotas", "tabela", "excel"]],
  null,
  // Exibir: o que se vê
  [["Zoom", "mais", "menos", { coluna: ["ajustar", "real"] }],
    ["Folha", { coluna: [{ controle: comboFolha }, "anterior", "seguinte"] }],
    ["Girar", { coluna: ["girar_esq", "girar_dir"] }],
    ["Painéis", "navegador", "lista", "tabela"],
    ["Tela", "cheia"]],
];

// Lista do F1: a ATALHOS do programa, com as trocas da web (Tabela de cotas = T, 100 % = 1, copiar/colar estilo também
// com Shift+C/V). O programa não lista o Ctrl+W, que no site o navegador toma (Fechar fica só no botão).
export const ATALHOS = [
  ["Pôr balão", "clique no vazio, depois clique na cota"], ["Selecionar / mover", "clique ou arraste o balão (ou a ponta)"],
  ["Cancelar o balão em andamento", "Esc ou botão direito"], ["Desfazer / Refazer", "Ctrl+Z / Ctrl+Y"],
  ["Salvar / Salvar como", "Ctrl+S / Ctrl+Shift+S"], ["Abrir / Imprimir", "Ctrl+O / Ctrl+P"],
  ["Zoom no ponto do mouse", "roda do mouse · Ctrl+= / Ctrl+-"], ["Navegador (mapa da folha)", "segurar Ctrl · N deixa fixo"],
  ["Folha inteira / tamanho real", "F ou duplo clique na rodinha / 1"], ["Arrastar o desenho", "botão do meio ou segurar Espaço"],
  ["Seta presa no mouse perto da borda", "a tela anda sozinha"],
  ["Folha anterior / próxima", "PgUp / PgDn"], ["Girar a folha", "Ctrl+R / Ctrl+Shift+R"],
  ["Criar zona (balões 1.1, 1.2…)", "botão direito e arraste no vazio"], ["Selecionar tudo", "Ctrl+A"], ["Somar à seleção", "Ctrl+clique"],
  ["Selecionar vários", "arrastar no vazio"], ["Mover o selecionado", "setas (Shift = 5 mm)"],
  ["Mudar número", "F2 ou duplo clique"], ["Refazer a seta", "R"], ["Excluir", "Delete"],
  ["Copiar / colar estilo", "Ctrl+Shift+C / Ctrl+Shift+V · Shift+C / Shift+V"], ["Tabela de cotas", "T"], ["Lista Excel", "Ctrl+E"],
  ["Nova zona", "Z"], ["Painel de balões", "L"], ["Esconder a faixa", "Ctrl+F1"],
  ["Tema claro / escuro", "Ctrl+Shift+L"], ["Tela cheia", "F11"], ["Configurações", "Ctrl+,"],
];

let aba = ABA_INICIAL;
const botoesAba = [], paginas = [];

export const paginaFaixa = i => paginas[i];          // contêiner da página da aba i
export const faixaVisivel = () => !document.getElementById("faixa").hidden;

// Liga ou desliga a aba i (a Estilo fica desligada sem desenho). Desligar a aba mostrada volta para a Início.
export function habilitarAba(i, ok) {
  const b = botoesAba[i];
  if (!b) return;
  b.setAttribute("aria-disabled", ok ? "false" : "true");
  b.classList.toggle("desligada", !ok);
  if (!ok && aba === i) mostrarAba(ABA_INICIAL);
}
const abaLigada = i => botoesAba[i]?.getAttribute("aria-disabled") !== "true";

// Mostra a página da aba i; com a faixa escondida, clicar numa aba mostra a faixa de novo. Aba desligada: nada.
export function mostrarAba(i) {
  if (!abaLigada(i)) return;
  aba = i;
  botoesAba.forEach((b, k) => { b.setAttribute("aria-selected", k === i ? "true" : "false"); b.tabIndex = k === i ? 0 : -1; });
  paginas.forEach((p, k) => { p.hidden = k !== i; });
  if (!faixaVisivel()) recolherFaixa();
  document.dispatchEvent(new CustomEvent("aba", { detail: i })); // mede de novo o modo compacto
}

// Esconde ou mostra a faixa (Ctrl+F1, botão de canto, duplo clique numa aba).
export function recolherFaixa() {
  const faixa = document.getElementById("faixa");
  faixa.hidden = !faixa.hidden;
  const visivel = !faixa.hidden;
  A("recolher", { texto: visivel ? T("Esconder a faixa") : T("Mostrar a faixa"), icone: visivel ? "chevron-up" : "chevron-down" });
  if (visivel) ajustarCompacto();
}

// ---------------------------------------------------------------- modo compacto

let compacto = false;

// Largura que a página pede: do começo até o fim do último grupo, mais o respiro do fim (da direita para a esquerda,
// o começo é a borda direita).
function larguraPedida(p) {
  const r = p.getBoundingClientRect(), rtl = direitaParaEsquerda();
  const comeco = (rtl ? r.right : r.left) - p.scrollLeft;
  let fim = 0;
  for (const c of p.children) {
    const g = c.getBoundingClientRect();
    fim = Math.max(fim, rtl ? comeco - g.left : g.right - comeco);
  }
  return Math.ceil(fim + parseFloat(getComputedStyle(p).paddingInlineEnd || 0));
}

/* Como o ajustar_compacto do programa: se a página da aba não cabe com os nomes nos botões, os botões ficam só com o
   ícone (o nome vai para a dica). Mede com os nomes a cada vez (no mesmo quadro: não pisca). No celular, sempre
   compacto. Se nem compacta ela cabe (celular, ou a aba Estilo numa janela estreita), a página anda de lado por toque
   ou pela roda do mouse, sem barra de rolagem ("apertada"); o programa corta o que sobra. */
export function ajustarCompacto() {
  const faixa = document.getElementById("faixa"), p = paginas[aba];
  if (!faixa || !p || faixa.hidden) return;
  faixa.classList.remove("compacto", "apertada");
  const novo = innerWidth < CELULAR || larguraPedida(p) > p.clientWidth;
  faixa.classList.toggle("compacto", novo);
  faixa.classList.toggle("apertada", novo && larguraPedida(p) > p.clientWidth);
  if (novo !== compacto) {
    compacto = novo;
    atualizarAcoes();   // as dicas dos botões ganham (ou perdem) o nome
  }
}

// Faixa apertada: a roda do mouse (para cima e para baixo) anda a página de lado.
function rodaNaFaixa(ev) {
  const faixa = document.getElementById("faixa"), p = paginas[aba];
  if (ev.defaultPrevented || !faixa.classList.contains("apertada") || ev.ctrlKey) return;
  if (Math.abs(ev.deltaY) <= Math.abs(ev.deltaX)) return;   // a roda de lado (touchpad) o navegador já faz
  ev.preventDefault();
  p.scrollLeft += direitaParaEsquerda() ? -ev.deltaY : ev.deltaY;   // para baixo = rumo ao fim da página
}

// ---------------------------------------------------------------- montagem

function item(x, naColuna) {
  if (typeof x === "string") return botao(x, naColuna ? "pequeno" : "grande");
  if (x.coluna) return x.coluna.map(y => item(y, true));
  const controle = x.controle();
  return x.campo ? campo(T(x.campo), controle) : controle;
}

// Enche as páginas Arquivo, Início e Exibir com a tabela FAIXA. Chamar depois de registradas todas as ações.
export function montarFaixa() {
  FAIXA.forEach((grupos, i) => {
    if (!grupos) return;
    paginas[i].replaceChildren(...grupos.map(([titulo, ...itens]) => grupo(T(titulo), ...itens.map(x => item(x, false)))));
  });
  // habilitação: cada botão segue o ativo() da sua ação
  for (const e of ["mudou", "selecao", "folha", "desenho"]) ouvir(e, agendarAcoes);   // uma vez por aviso (ou por vários juntos)
  ouvir("desenho", ajustarCompacto);           // o combo Folha muda de largura com o nº de folhas
  document.addEventListener("aba", () => ajustarCompacto());
  new ResizeObserver(() => ajustarCompacto()).observe(document.getElementById("faixa"));
  document.getElementById("faixa").addEventListener("wheel", rodaNaFaixa, { passive: false });
  document.fonts?.ready.then(() => ajustarCompacto());
  atualizarAcoes();
  ajustarCompacto();
}

const iconeTema = () => (temaAtual() === "escuro" ? "white-balance-sunny" : "weather-night");

// Aplica e guarda o tema, e o botão de canto troca o ícone (Ctrl+Shift+L e Configurações › Geral).
export function definirTema(nome) {
  aplicarTema(nome, true);
  A("tema", { icone: iconeTema() });
}

function acoesDoCabecalho() {
  A("tema", { texto: T("Trocar tema"), icone: iconeTema(), atalho: "Ctrl+Shift+L", dica: T("Alterna entre tema claro e escuro"),
    faz: () => definirTema(temaAtual() === "escuro" ? "claro" : "escuro") });
  // o config.js completa o faz (montarConfig)
  A("config", { texto: T("Configurações"), icone: "cog-outline", atalho: "Ctrl+,", faz() {} });
  A("recolher", { texto: T("Esconder a faixa"), icone: "chevron-up", atalho: "Ctrl+F1",
    dica: T("Esconde ou mostra a faixa de botões (mais espaço para o desenho)"), faz: recolherFaixa });
  A("ajuda", { texto: T("Atalhos"), icone: "help-circle-outline", atalho: "F1", dica: T("Atalhos do teclado"),
    faz: () => mostrarAtalhos(ATALHOS) });
}

// Monta o cabeçalho em #cabecalho e as páginas vazias da faixa em #faixa. As ações salvar/desfazer/refazer já
// têm de estar registradas (o acesso rápido usa as três).
export function montarCabecalho() {
  acoesDoCabecalho();
  const cab = document.getElementById("cabecalho"), faixa = document.getElementById("faixa");
  const abas = el("div", { class: "abas", role: "tablist" });
  ABAS.forEach((nome, i) => {
    const b = el("button", { type: "button", class: "aba", role: "tab", id: `aba-${i}`, "aria-controls": `pagina-${i}` }, T(nome));
    dica(b, T("Duplo clique esconde ou mostra a faixa"));
    b.addEventListener("click", () => mostrarAba(i));
    b.addEventListener("dblclick", () => { if (abaLigada(i)) recolherFaixa(); });
    b.addEventListener("keydown", ev => {
      const passo = { ArrowRight: 1, ArrowLeft: -1 }[ev.key];
      if (!passo) return;
      ev.preventDefault();
      let j = (i + passo + ABAS.length) % ABAS.length;
      while (!abaLigada(j)) j = (j + passo + ABAS.length) % ABAS.length;   // pula a aba desligada
      mostrarAba(j);
      botoesAba[j].focus();
    });
    botoesAba.push(b);
    abas.append(b);
    const p = el("div", { class: "pagina-faixa", role: "tabpanel", id: `pagina-${i}`, "aria-labelledby": `aba-${i}` });
    paginas.push(p);
    faixa.append(p);
  });
  cab.append(
    el("img", { class: "logo", src: "../img/logo.png", alt: "", width: 22, height: 22 }),
    el("span", { class: "nome-app" }, T("Mapeamento")),
    abas,
    el("div", { class: "rapido" }, ["salvar", "desfazer", "refazer"].map(k => botao(k, "topo"))),
    el("div", { class: "espaco" }),
    el("span", { id: "rotulo-arquivo", class: "rotulo-arquivo",
      "data-dica": T("O trabalho é guardado sozinho: reabrir o mesmo desenho continua de onde parou.") }),
    el("div", { class: "cantos" }, ["tema", "config", "recolher", "ajuda"].map(k => botao(k, "topo"))));
  mostrarAba(ABA_INICIAL);
  atualizarAcoes();
}

// textos novos: "F ou duplo clique na rodinha / 1", "T", "Ctrl+Shift+C / Ctrl+Shift+V · Shift+C / Shift+V" (trocas da
// web na lista de atalhos)
