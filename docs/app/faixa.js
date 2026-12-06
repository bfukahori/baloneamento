// Cabeçalho (logo, nome, abas, acesso rápido, rótulo do arquivo, botões de canto) e a faixa com uma página por aba.
// A Tarefa 6 monta os grupos de cada página (paginaFaixa(i)); aqui ficam as abas, o recolher e os atalhos (F1).
import { A, atualizarAcoes } from "./acoes.js";
import { el, botao, dica, mostrarAtalhos, aplicarTema, temaAtual } from "./ui.js";
import { T } from "./textos.js";

export const ABAS = ["Arquivo", "Início", "Estilo", "Exibir"];
const ABA_INICIAL = 1; // Início, como no programa

// Lista do F1: a ATALHOS do programa, com as trocas da web (Tabela de cotas = T, 100 % = 1).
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
  ["Copiar / colar estilo", "Ctrl+Shift+C / Ctrl+Shift+V"], ["Tabela de cotas", "T"], ["Lista Excel", "Ctrl+E"],
  ["Nova zona", "Z"], ["Painel de balões", "L"], ["Esconder a faixa", "Ctrl+F1"],
  ["Tema claro / escuro", "Ctrl+Shift+L"], ["Tela cheia", "F11"], ["Configurações", "Ctrl+,"],
];

let aba = ABA_INICIAL;
const botoesAba = [], paginas = [];

export const abaAtual = () => aba;
export const paginaFaixa = i => paginas[i];          // contêiner da página da aba i (a Tarefa 6 enche)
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
  document.dispatchEvent(new CustomEvent("aba", { detail: i })); // a Tarefa 6 mede o modo compacto aqui
}

// Esconde ou mostra a faixa (Ctrl+F1, botão de canto, duplo clique numa aba).
export function recolherFaixa() {
  const faixa = document.getElementById("faixa");
  faixa.hidden = !faixa.hidden;
  const visivel = !faixa.hidden;
  A("recolher", { texto: visivel ? T("Esconder a faixa") : T("Mostrar a faixa"), icone: visivel ? "chevron-up" : "chevron-down" });
}

function acoesDoCabecalho() {
  const iconeTema = () => (temaAtual() === "escuro" ? "white-balance-sunny" : "weather-night");
  A("tema", { texto: T("Trocar tema"), icone: iconeTema(), atalho: "Ctrl+Shift+L", dica: T("Alterna entre tema claro e escuro"),
    faz: () => { aplicarTema(temaAtual() === "escuro" ? "claro" : "escuro", true); A("tema", { icone: iconeTema() }); } });
  A("config", { texto: T("Configurações"), icone: "cog-outline", atalho: "Ctrl+,", futuro: true, faz() {} });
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
    const p = el("div", { class: "pagina-faixa", role: "tabpanel", id: `pagina-${i}`, "aria-labelledby": `aba-${i}` },
      el("span", { class: "marcador" }, T(nome)));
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

// textos novos: "F ou duplo clique na rodinha / 1", "T" (trocas da web na lista de atalhos)
