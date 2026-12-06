// Configurações (Ctrl+, · botão de canto): seções à esquerda, opções à direita e OK, Cancelar e Restaurar padrões, como
// o DialogoConfig e o configuracoes do programa. Vale ao clicar em OK. No site: sem Pasta padrão, sem Usar a última
// pasta, sem Atualizações, e o formato padrão sem o DWG. As funções puras ficam sem DOM, para o Node testar; os
// controles da aba Estilo, as amostras e o tema chegam pelo montarConfig (o Node importa este arquivo sem o estilo.js).
import { estado, temDesenho, mudou, avisar } from "./estado.js";
import { estiloCompleto, estiloParaOsProximos } from "./baloes.js";
import { ESTILO_PADRAO } from "./geometria.js";
import { PADROES, op, gravarOp } from "./opcoes.js";
import { TIPOS } from "./cotas.js";
import { FORMATOS, DPIS, disponivel } from "./salvar.js";
import { A } from "./acoes.js";
import { el, dica, dialogo, botaoDlg, cancelarDlg, confirmar, temaAtual } from "./ui.js";
import { icone } from "./icones.js";
import { T, IDIOMAS, idiomaDoNavegador, idiomaEscolhido } from "./textos.js";

// ---------------------------------------------------------------- funções puras

// Seções da janela: [chave, nome, ícone] (as do programa, menos Atualizações).
export const SECOES = [["geral", "Geral", "cog-outline"], ["baloes", "Balões", "balao"], ["cotas", "Cotas", "file-table-outline"],
  ["zonas", "Zonas", "vector-rectangle"], ["salvar", "Salvar e exportar", "content-save-outline"],
  ["comportamento", "Comportamento", "tune"]];

// Opções de cada seção (as que o Restaurar padrões volta). Em Balões, só o número inicial: o estilo não muda.
export const OPCOES_DA_SECAO = {
  geral: ["idioma", "tema", "qtd_recentes"],
  baloes: ["numero_inicial"],
  cotas: ["ler_cota", "raio_cota", "tipo_padrao", "casas", "separador"],
  zonas: Object.keys(PADROES).filter(k => k.startsWith("zona_")),
  salvar: ["formato_padrao", "dpi_padrao", "qualidade_padrao", "medicoes"],
  comportamento: ["navegador_ctrl", "confirmar_excluir", "dicas"],
};

// Estilo padrão dos balões novos (Configurações › Balões; a chave "estilo" do programa), completado com o ESTILO_PADRAO.
// Um desenho aberto sem projeto guardado nasce com ele. Sem nada guardado (ou sem localStorage), o ESTILO_PADRAO.
export const estiloInicial = () => estiloCompleto(op("estilo") ?? {});

// Mesmo estilo (as chaves do ESTILO_PADRAO)?
export const mesmoEstilo = (a, b) => Object.keys(ESTILO_PADRAO).every(k => a[k] === b[k]);

// O que a janela mostra ao abrir: as opções gravadas (ou os padrões), mais o idioma e o tema em uso.
export function valoresIniciais({ idioma, tema }) {
  return { ...Object.fromEntries(Object.keys(PADROES).map(k => [k, op(k)])), idioma, tema };
}

// Restaurar padrões: as opções da seção voltam ao padrão (o idioma ao do navegador e o tema ao do sistema, os padrões
// do site). Devolve uma cópia.
export function padroesDaSecao(secao, valores, { idioma, tema }) {
  const r = { ...valores };
  for (const k of OPCOES_DA_SECAO[secao] ?? []) r[k] = k === "idioma" ? idioma : k === "tema" ? tema : PADROES[k];
  return r;
}

// O que o OK grava: [chave, valor] das opções que mudaram (o idioma, o tema e o estilo vão à parte).
export const opcoesMudadas = valores => Object.keys(PADROES).filter(k => valores[k] !== op(k)).map(k => [k, valores[k]]);

// ---------------------------------------------------------------- janela

let dep = null;      // {controlesEstilo, controlesZonas, numeroMm, amostra, amostraZona, definirTema}, do montarConfig
let aberta = false;

// Liga a ação "config" (botão de canto e Ctrl+,). dep: os controles e as amostras do estilo.js e o definirTema da faixa.
export function montarConfig(d) {
  dep = d;
  A("config", { faz: () => abrirConfiguracoes() });
}

const temaDoSistema = () => (globalThis.matchMedia?.("(prefers-color-scheme: light)").matches ? "claro" : "escuro");

// Rótulo em cima, o controle e a dica embaixo (o _linha do programa).
let ids = 0;
function linha(rotulo, controle, textoDica = "") {
  const alvo = controle.entrada || controle;
  if (!alvo.id && /^(INPUT|SELECT|BUTTON)$/.test(alvo.tagName)) alvo.id = `config-${++ids}`;
  return el("div", { class: "linha-config" }, el("label", { class: "rotulo", for: alvo.id || null }, rotulo), controle,
    textoDica ? el("p", { class: "dica-config" }, textoDica) : null);
}

const pagina = (titulo, ...filhos) => el("div", { class: "pagina-config", role: "tabpanel" },
  el("h3", { class: "titulo-config" }, T(titulo)), filhos);

export async function abrirConfiguracoes() {
  if (aberta || !dep) return;
  aberta = true;
  try { await janela(); } finally { aberta = false; }
}

async function janela() {
  const v = valoresIniciais({ idioma: idiomaEscolhido(), tema: temaAtual() });
  const est = estiloInicial();
  const ctl = [];                     // mostrar() de cada opção simples (lê de v)
  // o número em mm da distância da cota: o mesmo controle da aba Estilo, com v por alvo
  const opcoes = { controles: [], base: () => v, aplicar: (chave, x) => { v[chave] = x; }, previa() {} };

  // lista simples: [[valor, nome]]; o valor volta no tipo do padrão (número no dpi e nas casas)
  const comoValor = (chave, t) => (typeof PADROES[chave] === "number" ? Number(t) : t);
  const escolha = (chave, itens) => {
    const s = el("select", {}, itens.map(([valor, nome]) => el("option", { value: valor }, nome)));
    s.addEventListener("change", () => { v[chave] = comoValor(chave, s.value); });
    ctl.push(() => {
      s.value = String(v[chave]);
      if (s.selectedIndex < 0) { s.selectedIndex = 0; v[chave] = comoValor(chave, s.value); }   // fora da lista: a 1ª
    });
    return s;
  };
  // número inteiro de min a max (o QSpinBox); digitado fora do intervalo, fica no limite
  const inteiro = (chave, min, max, sufixo = "") => {
    const e = el("input", { type: "number", min, max, step: 1, class: "inteiro-config", inputmode: "numeric" });
    const ler = () => {
      const n = Math.round(Number(e.value));
      if (e.value !== "" && Number.isFinite(n)) v[chave] = Math.min(max, Math.max(min, n));
    };
    e.addEventListener("input", ler);
    e.addEventListener("change", () => { ler(); e.value = v[chave]; });
    ctl.push(() => { e.value = v[chave]; });
    if (!sufixo) return e;
    const caixa = el("span", { class: "linha-campo" }, e, el("span", {}, sufixo));
    caixa.entrada = e;
    return caixa;
  };
  const marca = (chave, texto) => {
    const m = el("input", { type: "checkbox" });
    m.addEventListener("change", () => { v[chave] = m.checked; });
    ctl.push(() => { m.checked = !!v[chave]; });
    return el("label", { class: "preencher marca-config" }, m, el("span", {}, texto));
  };

  // Geral
  const pGeral = pagina("Geral",
    linha(T("Idioma"), escolha("idioma", Object.entries(IDIOMAS)), T("O programa reinicia no idioma escolhido.")),
    linha(T("Tema"), escolha("tema", [["escuro", T("Escuro")], ["claro", T("Claro")]])),
    linha(T("Arquivos recentes na lista"), inteiro("qtd_recentes", 0, 20)));

  // Balões: o estilo padrão dos balões novos, com a prévia e os controles da aba Estilo
  const previa = el("div", { class: "previa previa-config", role: "img", "aria-label": T("Prévia") });
  const previaEst = (chave = null, valor = null) => {
    const e = { ...est };
    if (chave) {
      e[chave] = valor;
      if (chave === "cor_fundo") e.preenchido = true;
    }
    previa.replaceChildren(dep.amostra(e, 146, 80, "12", { papel: true }));
  };
  const alvoEst = { controles: [], base: () => est, previa: previaEst, aplicar(chave, valor) {
    est[chave] = valor;
    if (chave === "cor_fundo") est.preenchido = true;   // escolher o fundo liga o Preencher (_mudar_est)
    mostrarEst();
  } };
  const mostrarEst = () => { for (const c of alvoEst.controles) c.mostrar(est); previaEst(); };
  const trocarEst = novo => {
    for (const k of Object.keys(est)) delete est[k];
    Object.assign(est, novo);
    mostrarEst();
  };
  const c = dep.controlesEstilo(alvoEst);
  const copiar = el("button", { type: "button", disabled: !temDesenho() }, T("Copiar do desenho aberto"));
  copiar.addEventListener("click", () => trocarEst(estiloCompleto(estado.estilo)));
  const original = el("button", { type: "button" }, T("Voltar ao estilo original do programa"));
  original.addEventListener("click", () => trocarEst(estiloCompleto()));
  const par = (rotulo, controle) => [el("span", { class: "rotulo" }, T(rotulo)), controle];
  const grade = el("div", { class: "grade-config" },
    par("Forma", c.forma), par("Ponta", c.ponta), par("Tamanho", c.diametro), par("Linha", c.tipo_linha),
    par("Contorno", c.contorno), par("Espessura", c.linha), par("Altura do número", c.numero), par("Comprimento", c.seta),
    par("Cor do número", c.cor_numero), par("Largura", c.largura_seta), par("Cor da linha", c.cor),
    par("Fundo", el("span", { class: "linha-campo" }, c.cor_fundo, c.preenchido)));
  const pBaloes = pagina("Balões",
    el("div", { class: "topo-config" }, previa, el("div", { class: "botoes-config" }, copiar, original)),
    grade,
    el("p", { class: "dica-config" }, T("Vale para os desenhos novos e para os próximos balões do desenho aberto; " +
      "os balões já postos não mudam. Para mudar os do desenho, use a aba Estilo.")),
    linha(T("Número inicial"), inteiro("numero_inicial", 1, 9999), T("Primeiro número de um desenho novo.")));

  // Cotas
  const pCotas = pagina("Cotas",
    marca("ler_cota", T("Ler a cota do PDF sozinho ao fixar a seta")),
    linha(T("Distância para achar a cota"), dep.numeroMm("raio_cota", 1, 30, 0.5, 1, "", opcoes),
      T("Até que distância da ponta da seta o texto da cota é procurado.")),
    linha(T("Tipo da característica"), escolha("tipo_padrao", TIPOS.map(t => [t, T(t)]))),
    linha(T("Casas decimais de Mín / Máx"), escolha("casas", [[0, T("Automático (até 4)")], ...[1, 2, 3, 4].map(k => [k, String(k)])])),
    linha(T("Separador decimal na tabela"), escolha("separador", [["auto", T("Do idioma")], [",", T("Vírgula (25,4)")],
      [".", T("Ponto (25.4)")]])));

  // Zonas: a página do Estilo › Zonas, com o nome da área (só aqui, como no programa) e a prévia
  const zona = () => Object.fromEntries(OPCOES_DA_SECAO.zonas.map(k => [k.slice(5), v[k]]));
  const previaZona = el("div", { class: "previa-zona", role: "img", "aria-label": T("Prévia") });
  const alvoZona = { controles: [], base: zona, previa() {}, aplicar(chave, x) { v["zona_" + chave] = x; mostrarZona(); } };
  const mostrarZona = () => {
    const ez = zona();
    for (const x of alvoZona.controles) x.mostrar(ez);
    previaZona.replaceChildren(dep.amostraZona(ez, 420, 150));
  };
  const z = dep.controlesZonas(alvoZona);
  const nome = el("input", { type: "text", class: "nome-area", placeholder: T("Zona"), spellcheck: "false", autocomplete: "off" });
  nome.addEventListener("input", () => { v.zona_nome = nome.value.trim(); mostrarZona(); });
  ctl.push(() => { nome.value = v.zona_nome; });
  const pZonas = pagina("Zonas", previaZona,
    el("div", { class: "colunas-config" },
      el("div", { class: "coluna-config" },
        linha(T("Nome da área"), nome, T("Ex.: Zona, Área, Vista, Região. Vazio = Zona.")),
        linha(T("Identificação"), z.id), linha(T("Número do balão na zona"), z.sep), z.nos_arquivos),
      el("div", { class: "coluna-config" },
        linha(T("Linha (cor, tipo e espessura)"), el("span", { class: "linha-campo" }, z.cor, z.linha, z.espessura)),
        linha(T("Onde fica o nome da zona"), z.pos), linha(T("Como fica escrito"), z.etiqueta),
        linha(T("Altura do texto"), z.texto))),
    el("p", { class: "dica-config" }, T("O nome de uma zona só (ex.: Vista frontal): botão direito dentro dela → Dar um nome à zona.")));

  // Salvar e exportar (sem a pasta: o navegador decide)
  const formatos = Object.entries(FORMATOS).filter(([f]) => disponivel(f)[0]).map(([f, [nomeF, desc]]) => [f, `${nomeF}  ·  ${T(desc)}`]);
  const pSalvar = pagina("Salvar e exportar",
    linha(T("Formato padrão"), escolha("formato_padrao", formatos), T("Usado no 1º Salvar de cada desenho.")),
    linha(T("Resolução das imagens"), escolha("dpi_padrao", DPIS.slice(0, -1).map(([rot, x]) => [x, T(rot)]))),
    linha(T("Qualidade JPEG / WebP"), inteiro("qualidade_padrao", 40, 100, "%")),
    linha(T("Colunas de medição na lista Excel"), inteiro("medicoes", 1, 10)));

  // Comportamento
  const pComportamento = pagina("Comportamento",
    marca("navegador_ctrl", T("Mostrar o navegador ao segurar o Ctrl")),
    marca("confirmar_excluir", T("Perguntar antes de excluir balões")),
    marca("dicas", T("Mostrar dicas de uso na barra de status")));

  // seções à esquerda (↑ e ↓ trocam), a página à direita
  const paginas = [pGeral, pBaloes, pCotas, pZonas, pSalvar, pComportamento];
  let atual = 0;
  const botoes = SECOES.map(([, nomeS, ic], i) => {
    const b = el("button", { type: "button", class: "formato secao-config", role: "tab", id: `secao-config-${i}`,
      "aria-selected": "false", tabindex: "-1" }, icone(ic, 22), el("span", {}, T(nomeS)));
    b.addEventListener("click", () => mostrarSecao(i));
    paginas[i].setAttribute("aria-labelledby", b.id);
    return b;
  });
  const lista = el("div", { class: "lista-formatos secoes-config", role: "tablist", "aria-orientation": "vertical",
    "aria-label": T("Configurações") }, botoes);
  lista.addEventListener("keydown", ev => {
    const passo = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
    if (!passo) return;
    ev.preventDefault();
    mostrarSecao((atual + passo + botoes.length) % botoes.length, true);
  });
  function mostrarSecao(i, focar = false) {
    atual = i;
    paginas.forEach((p, k) => { p.hidden = k !== i; });
    botoes.forEach((b, k) => {
      b.setAttribute("aria-selected", k === i ? "true" : "false");
      b.tabIndex = k === i ? 0 : -1;
    });
    if (focar) botoes[i].focus();
  }
  const mostrarTudo = () => {
    for (const f of ctl) f();
    for (const x of opcoes.controles) x.mostrar(v);
    mostrarEst();
    mostrarZona();
  };

  const restaurar = el("button", { type: "button", class: "restaurar-dlg" }, T("Restaurar padrões"));
  dica(restaurar, T("Volta as opções desta seção ao padrão (o estilo dos balões não muda)"));
  restaurar.addEventListener("click", () => {
    Object.assign(v, padroesDaSecao(SECOES[atual][0], v, { idioma: idiomaDoNavegador(), tema: temaDoSistema() }));
    mostrarTudo();
  });

  mostrarTudo();
  mostrarSecao(0);
  const r = await dialogo(T("Configurações"), el("div", { class: "corpo-config" }, lista, el("div", { class: "paginas-config" }, paginas)),
    [restaurar, cancelarDlg(T("Cancelar")), botaoDlg(T("OK"), "ok", true)], d => {
      // os números já ficam nos limites por conta própria; a validação do navegador (passo do <input>) não barra o OK
      d.querySelector("form").noValidate = true;
      return botoes[0];
    }, "dlg-config");
  if (r === "ok") await aplicar(v, est);
}

/* OK, como o configuracoes do programa: grava as opções que mudaram (o ZONA, os recentes e a tela acompanham pelo
   ouvirOp); o estilo padrão novo vale para os próximos balões do desenho aberto, sem tocar nos já postos (entra no
   desfazer); o tema troca na hora; o idioma pergunta se recarrega a página (o projeto guardado continua o trabalho). */
async function aplicar(v, est) {
  for (const [k, x] of opcoesMudadas(v)) gravarOp(k, x);
  let mexeu = false;
  if (!mesmoEstilo(est, estiloInicial())) {
    const novo = estiloCompleto(est);
    gravarOp("estilo", novo);
    if (temDesenho() && estiloParaOsProximos(estado, novo)) {
      mudou();
      mexeu = true;
    }
  }
  if (v.tema !== temaAtual()) dep.definirTema(v.tema);
  if (temDesenho() && !mexeu) avisar("mudou");   // tabela (casas, separador), barra (dicas) e balões com as opções novas
  if (v.idioma !== idiomaEscolhido()) {
    gravarOp("idioma", v.idioma);
    if (await confirmar(T("Mapeamento"), T("O idioma muda quando o programa reinicia. Reiniciar agora?"))) location.reload();
  }
}

// textos novos: "Volta as opções desta seção ao padrão (o estilo dos balões não muda)"
