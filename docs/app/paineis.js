// Painel Balões (à direita) e Tabela de cotas (embaixo), como as docas do programa: atualizar_lista, _mostrar_selecao,
// _lista_selecionou, _tabela_selecionou, _tabela_editou, editar_na_tabela, _ir_balao, menu_lista, menu_tabela,
// marcar_selecionados e copiar_linhas. As duas listas seguem a ordem do ordem_balao e a seleção do desenho.
import { estado, ouvir, selecionar, selecionados, mudou, temDesenho } from "./estado.js";
import { rotulo, compararOrdem, repetidos, efetivo } from "./baloes.js";
import { limites, numeroBr, TIPOS, ESPECIAIS } from "./cotas.js";
import { A, agendarAcoes, executar } from "./acoes.js";
import { el, menuContexto, dica, direitaParaEsquerda } from "./ui.js";
import { icone } from "./icones.js";
import { op, separadorDecimal } from "./opcoes.js";
import { amostra } from "./estilo.js";
import { T } from "./textos.js";

const $ = id => document.getElementById(id);

// Colunas da tabela (COLUNAS, CAMPOS e larguras do programa; a última estica).
export const COLUNAS = ["Nº", "Folha", "Cota / especificação", "Tolerância", "Mín", "Máx", "Tipo", "Especial", "Observação"];
export const CAMPOS = [null, null, "cota", "tol", null, null, "tipo", "especial", "obs"];
const LARGURAS = [44, 50, 220, 110, 70, 70, 150, 130, 160];
const LARGURA_MIN = 24, ULTIMA_MIN = 80;
const OPCOES = { tipo: TIPOS, especial: ESPECIAIS };

let painelLista, listaEl, tituloLista, painelTabela, rolagem, tabela, corpoTabela, colunas = [], tituloTabela;
let ordem = [];              // balões na ordem da lista e da tabela
let listaPedida = true;      // a lista aparece ao abrir um desenho (o programa guarda se ela estava aberta ao fechar)
let agendado = false;
let atualLista = -1, ancoraLista = -1;           // item com o foco do teclado e a âncora do Shift na lista
let atual = { linha: -1, col: 2 }, ancora = -1;  // célula com o foco e a âncora do Shift na tabela
let edicao = null;           // {d, col, entrada, td, cancelada}
let acoesApp = {};           // {mudarNumero, irPara, centrar, ajustar, folhaMostrada} do app.js

export const listaVisivel = () => !!painelLista && !painelLista.hidden;
export const tabelaVisivel = () => !!painelTabela && !painelTabela.hidden;

// ---------------------------------------------------------------- textos das linhas (sem DOM)

// Valores das 9 colunas da linha do balão d (o atualizar_lista do programa). Mín/Máx com o separador e as casas das
// Configurações ("auto" = o do idioma).
export function valoresLinha(d, sep = separadorDecimal(), casas = op("casas")) {
  const [mn, mx] = limites(d.cota ?? "", d.tol ?? "");
  return [rotulo(d), String(d.pag + 1), d.cota ?? "", d.tol ?? "", numeroBr(mn, sep, casas), numeroBr(mx, sep, casas),
    T(d.tipo ?? "Dimensional"), T(d.especial ?? ""), d.obs ?? ""];
}

// Valor digitado na célula → o que vai para o balão: sem espaços nas pontas; Tipo/Especial voltam ao português.
export function valorDigitado(campo, texto) {
  const valor = texto.trim();
  const opcoes = OPCOES[campo];
  return opcoes ? (opcoes.find(o => T(o) === valor) ?? valor) : valor;
}

// ---------------------------------------------------------------- ir ao balão

// Vai à folha do balão; centra se pediu ou se precisou trocar de folha (o _ir_balao do programa).
export async function irAoBalao(d, centralizar = false) {
  if (!d || !estado.baloes.includes(d)) return;
  if (d.pag !== acoesApp.folhaMostrada()) {
    await acoesApp.irPara(d.pag);
    centralizar = true;
  }
  if (centralizar) acoesApp.centrar(d.x, d.y);
}

const balaoDoId = id => estado.baloes.find(d => d.id === id) ?? null;

// Seleção estendida (Ctrl alterna, Shift vai da âncora até aqui). Devolve os balões a selecionar.
function estender(i, ev, ancoraAtual) {
  if (ev.shiftKey && ancoraAtual >= 0) {
    const [a, b] = [Math.min(ancoraAtual, i), Math.max(ancoraAtual, i)];
    const faixa = ordem.slice(a, b + 1);
    return ev.ctrlKey || ev.metaKey ? [...selecionados(), ...faixa] : faixa;
  }
  const d = ordem[i];
  if (ev.ctrlKey || ev.metaKey) return estado.sel.has(d.id) ? selecionados().filter(b => b !== d) : [...selecionados(), d];
  return [d];
}

// ---------------------------------------------------------------- lista de balões

function montarLista() {
  painelLista = $("painel-baloes");
  tituloLista = el("span", { class: "texto-titulo" });
  const fechar = el("button", { type: "button", class: "bt topo fechar-painel", "aria-label": T("Fechar"),
    onclick: () => executar("lista") }, icone("close", 14));
  listaEl = el("div", { class: "lista-baloes", role: "listbox", tabindex: "0", "aria-multiselectable": "true",
    "aria-label": T("Balões") });
  painelLista.replaceChildren(el("div", { class: "titulo-painel" }, tituloLista, fechar), listaEl);
  painelLista.hidden = true;

  const indice = ev => {
    const item = ev.target.closest?.(".item-balao");
    return item ? Number(item.dataset.i) : -1;
  };
  listaEl.addEventListener("mousedown", ev => { if (ev.shiftKey) ev.preventDefault(); });   // Shift não seleciona texto
  listaEl.addEventListener("click", ev => {
    const i = indice(ev);
    if (i < 0) return;
    if (!ev.shiftKey) ancoraLista = i;
    atualLista = i;
    selecionar(estender(i, ev, ancoraLista));
    irAoBalao(ordem[i]);
  });
  listaEl.addEventListener("dblclick", ev => { const i = indice(ev); if (i >= 0) irAoBalao(ordem[i], true); });
  listaEl.addEventListener("contextmenu", ev => {
    ev.preventDefault();
    const i = indice(ev);
    if (i >= 0) menuLista(ev.clientX, ev.clientY, ordem[i]);
  });
  listaEl.addEventListener("keydown", ev => {
    if (ev.altKey || !ordem.length) return;
    const passo = { ArrowDown: 1, ArrowUp: -1, Home: -Infinity, End: Infinity }[ev.key];
    if (passo == null || (ev.ctrlKey && !ev.shiftKey)) return;
    const i = Math.max(0, Math.min(ordem.length - 1, (atualLista < 0 ? (passo > 0 ? -1 : ordem.length) : atualLista) + passo));
    atualLista = i;
    if (!ev.shiftKey) ancoraLista = i;
    selecionar(estender(i, { shiftKey: ev.shiftKey }, ancoraLista));
    listaEl.children[i]?.scrollIntoView({ block: "nearest" });
    ev.preventDefault();
    ev.stopPropagation();
  });
}

function itemLista(d, i, rep) {
  const texto = el("span", { class: "texto-item" }, " " + T("folha {n}", { n: d.pag + 1 }),
    rep ? el("span", { class: "repetido" }, "   " + T("repetido")) : null,
    d.estilo ? el("span", { class: "proprio" }, "   ◆") : null);
  const item = el("div", { class: "item-balao" + (rep ? " alerta" : ""), role: "option", "data-i": i, "data-id": d.id },
    el("span", { class: "mini-balao" }, amostra(efetivo(d, estado.estilo), 46, 26, rotulo(d), { papel: true })), texto);
  item.setAttribute("aria-label", `${rotulo(d)}${texto.textContent}`);
  const cota = d.cota || "";
  dica(item, d.estilo ? (cota ? cota + "\n" : "") + "◆ = " + T("estilo próprio") : cota);
  return item;
}

function menuLista(x, y, d) {
  if (!estado.sel.has(d.id)) selecionar([d]);
  menuContexto(x, y, [
    { texto: T("Ir ao balão"), icone: "map-outline", faz: () => irAoBalao(d, true) },
    { texto: T("Mudar o número ({n})…", { n: rotulo(d) }), icone: "pencil-outline", atalho: "F2",
      faz: () => acoesApp.mudarNumero?.(d) },
    "-",
    { acao: "copiar" }, { acao: "colar" }, { acao: "restaurar" },
    "-",
    { acao: "excluir" },
  ]);
}

// ---------------------------------------------------------------- tabela de cotas

function montarTabela() {
  painelTabela = $("painel-tabela");
  tituloTabela = el("span", { class: "texto-titulo" });
  const fechar = el("button", { type: "button", class: "bt topo fechar-painel", "aria-label": T("Fechar"),
    onclick: () => executar("tabela") }, icone("close", 14));
  const alca = el("div", { class: "alca-painel", "aria-hidden": "true" });
  colunas = LARGURAS.map(w => el("col", { style: `width: ${w}px` }));
  const cabecalho = el("tr", {}, COLUNAS.map((c, i) => el("th", { scope: "col" }, el("span", {}, T(c)),
    el("span", { class: "alca-coluna", "data-col": i, "aria-hidden": "true" }))));
  corpoTabela = el("tbody");
  tabela = el("table", { class: "tabela-cotas", role: "grid", "aria-multiselectable": "true", "aria-label": T("Tabela de cotas") },
    el("colgroup", {}, colunas), el("thead", {}, cabecalho), corpoTabela);
  rolagem = el("div", { class: "rolagem-tabela", tabindex: "0" }, tabela);
  const listas = Object.entries(OPCOES).map(([campo, ops]) =>
    el("datalist", { id: `opcoes-${campo}` }, ops.filter(Boolean).map(o => el("option", { value: T(o) }))));
  painelTabela.replaceChildren(alca, el("div", { class: "titulo-painel" }, tituloTabela, fechar), rolagem, ...listas);
  painelTabela.hidden = true;

  ligarLarguras(cabecalho);
  ligarAltura(alca);
  new ResizeObserver(esticarUltima).observe(rolagem);

  const celula = ev => {
    const td = ev.target.closest?.("td");
    if (!td || !corpoTabela.contains(td)) return null;
    return { linha: td.parentElement.sectionRowIndex, col: td.cellIndex };
  };
  rolagem.addEventListener("mousedown", ev => {
    if (ev.target.closest("input")) return;
    if (ev.shiftKey) ev.preventDefault();
    const c = celula(ev);
    if (!c || ev.button !== 0) return;
    ev.preventDefault();                                   // o foco vai para a tabela (e não para a célula de texto)
    rolagem.focus({ preventScroll: true });
    if (!ev.shiftKey) ancora = c.linha;
    atual = c;
    selecionar(estender(c.linha, ev, ancora));
    mostrarAtual();
  });
  rolagem.addEventListener("dblclick", ev => {
    const c = celula(ev);
    if (!c) return;
    if (c.col < 2) irAoBalao(ordem[c.linha], true);
    else if (CAMPOS[c.col]) editar(c.linha, c.col);
  });
  rolagem.addEventListener("contextmenu", ev => {
    if (ev.target.closest("input")) return;
    ev.preventDefault();
    const c = celula(ev);
    if (!c) return;
    atual = c;
    menuTabela(ev.clientX, ev.clientY, ordem[c.linha]);
  });
  rolagem.addEventListener("keydown", teclaTabela);
  // clicar fora da célula em edição grava (o visor não tira o foco ao clicar na folha, então o blur não basta)
  addEventListener("pointerdown", ev => {
    if (edicao && !edicao.td.contains(ev.target) && !ev.target.closest?.(".menu")) fecharEdicao(true);
  }, true);
  rolagem.addEventListener("focus", mostrarAtual);
  rolagem.addEventListener("blur", mostrarAtual);
  // Ctrl+C com o foco na tabela (fora da edição): as linhas selecionadas em texto com tabulação (cola no Excel)
  document.addEventListener("copy", ev => {
    if (edicao || !tabelaVisivel() || !rolagem.contains(document.activeElement) && !copiando) return;
    const texto = textoDasLinhas();
    if (!texto) return;
    ev.clipboardData.setData("text/plain", texto);
    ev.preventDefault();
  });
}

function teclaTabela(ev) {
  if (ev.target !== rolagem || edicao || !ordem.length) return;
  const k = ev.key, ctrl = ev.ctrlKey || ev.metaKey;
  const consumir = () => { ev.preventDefault(); ev.stopPropagation(); };
  const linha = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10 }[k];
  if (linha && !ev.altKey && !ctrl) {
    const i = Math.max(0, Math.min(ordem.length - 1, (atual.linha < 0 ? -1 : atual.linha) + linha));
    atual = { linha: i, col: atual.col };
    if (!ev.shiftKey) ancora = i;
    selecionar(estender(i, { shiftKey: ev.shiftKey }, ancora));
    mostrarAtual(true);
    return consumir();
  }
  const col = { ArrowRight: 1, ArrowLeft: -1, Tab: ev.shiftKey ? -1 : 1 }[k];
  if (col && !ev.altKey && !ctrl) {
    const c = atual.col + col;
    if (c < 0 || c >= COLUNAS.length) { if (k === "Tab") return; return consumir(); }
    if (atual.linha < 0) atual.linha = 0;
    atual = { linha: atual.linha, col: c };
    mostrarAtual(true);
    return consumir();
  }
  if (k === "F2" && !ctrl && !ev.altKey && !ev.shiftKey) {
    if (atual.linha >= 0 && CAMPOS[atual.col]) editar(atual.linha, atual.col);
    return consumir();
  }
  // Digitar começa a editar a célula (a tecla substitui o texto, como no programa); fora das colunas que se editam, nada.
  if (k.length === 1 && !ctrl && !ev.altKey) {
    if (atual.linha >= 0 && CAMPOS[atual.col]) editar(atual.linha, atual.col, k);
    return consumir();
  }
}

// Marca a célula atual (o foco do teclado) e a deixa à vista.
function mostrarAtual(rolar = false) {
  corpoTabela?.querySelector(".atual")?.classList.remove("atual");
  const td = corpoTabela?.rows[atual.linha]?.cells[atual.col];
  if (!td) return;
  if (document.activeElement === rolagem) td.classList.add("atual");
  if (rolar) td.scrollIntoView({ block: "nearest", inline: "nearest" });
}

// Abre a edição da célula (linha, col). inicial = texto que substitui o atual (quem começou digitando).
function editar(linha, col, inicial = null) {
  const d = ordem[linha], campo = CAMPOS[col];
  if (!d || !campo) return;
  fecharEdicao(true);
  const td = corpoTabela.rows[linha]?.cells[col];
  if (!td) return;
  atual = { linha, col };
  const exibido = td.textContent;
  const entrada = el("input", { type: "text", class: "editor-celula", value: inicial ?? exibido, spellcheck: "false",
    autocomplete: "off", list: OPCOES[campo] ? `opcoes-${campo}` : null, "aria-label": T(COLUNAS[col]) });
  edicao = { d, col, campo, entrada, td, exibido, cancelada: false };
  td.dataset.editando = "";
  td.classList.remove("atual");
  td.replaceChildren(entrada);
  entrada.addEventListener("keydown", ev => {
    if (ev.key === "Enter" || ev.key === "Escape" || ev.key === "Tab") {
      ev.preventDefault();
      ev.stopPropagation();
      const tab = ev.key === "Tab" ? (ev.shiftKey ? -1 : 1) : 0;
      fecharEdicao(ev.key !== "Escape", true);
      if (tab) {
        atual = { linha: atual.linha, col: Math.max(0, Math.min(COLUNAS.length - 1, atual.col + tab)) };
        mostrarAtual(true);
      }
    }
  });
  entrada.addEventListener("blur", () => { if (edicao?.entrada === entrada) fecharEdicao(true); });
  td.scrollIntoView({ block: "nearest", inline: "nearest" });
  entrada.focus({ preventScroll: true });
  if (inicial == null) entrada.select();
  else entrada.setSelectionRange(inicial.length, inicial.length);
}

// Fecha a edição: gravar = Enter, Tab ou sair da célula; sem gravar = Esc. devolverFoco = o teclado volta à tabela.
// Sem célula em edição não faz nada (o app chama antes de conferir se há mudança não salva).
export function fecharEdicao(gravar, devolverFoco = false) {
  const e = edicao;
  if (!e) return;
  edicao = null;
  delete e.td.dataset.editando;
  const texto = e.entrada.value;
  e.td.textContent = e.exibido;
  if (devolverFoco) rolagem.focus({ preventScroll: true });
  if (gravar && texto !== e.exibido) gravarCelula(e.d, e.campo, texto);
  if (agendado) reconstruir();          // o que mudou durante a edição (e a própria gravação) aparece já
  mostrarAtual();
}

// O _tabela_editou: grava o texto no balão (vazio tira a chave) e marca o passo "tab:{id}:{campo}".
export function gravarCelula(d, campo, texto) {
  if (!estado.baloes.includes(d)) return;
  const valor = valorDigitado(campo, texto);
  if (valor === (d[campo] ?? "")) { reconstruir(); return; }
  if (valor) d[campo] = valor;
  else delete d[campo];
  mudou(`tab:${d.id}:${campo}`);
}

// Abre a tabela já editando a cota do balão (menu do balão: "Editar a cota na tabela").
export function editarNaTabela(d) {
  if (!d || !temDesenho()) return;
  mostrarTabela(true);
  reconstruir();
  const i = ordem.indexOf(d);
  if (i < 0) return;
  ancora = i;
  if (!estado.sel.has(d.id) || estado.sel.size !== 1) selecionar([d]);
  editar(i, 2);
}

function textoDasLinhas() {
  return [...corpoTabela.rows].filter(tr => estado.sel.has(Number(tr.dataset.id)))
    .map(tr => [...tr.cells].map(td => td.textContent).join("\t")).join("\n");
}

let copiando = false;
// copiar_linhas: as linhas selecionadas como texto separado por tabulação (cola no Excel).
export async function copiarLinhas() {
  const texto = textoDasLinhas();
  if (!texto) return;
  try {
    await navigator.clipboard.writeText(texto);
  } catch {
    copiando = true;                       // sem a API (ou recusada): o evento "copy" põe o texto
    try { document.execCommand("copy"); } finally { copiando = false; }
  }
}

function marcarSelecionados(campo, valor) {
  for (const d of selecionados()) {
    if (valor) d[campo] = valor;
    else delete d[campo];
  }
  mudou();
}

function menuTabela(x, y, d) {
  if (!estado.sel.has(d.id)) selecionar([d]);
  const opcoes = (campo, ops) => ops.map(o => ({ texto: T(o) || "—", faz: () => marcarSelecionados(campo, o) }));
  menuContexto(x, y, [
    { texto: T("Ir ao balão"), icone: "map-outline", faz: () => irAoBalao(d, true) },
    { texto: T("Editar a cota"), icone: "pencil-outline", faz: () => editarNaTabela(d) },
    { texto: T("Tipo"), sub: opcoes("tipo", TIPOS) },
    { texto: T("Especial"), sub: opcoes("especial", ESPECIAIS) },
    "-",
    { texto: T("Copiar linhas"), icone: "content-copy", atalho: "Ctrl+C", faz: copiarLinhas },
    "-",
    { acao: "excluir" },
  ]);
}

// Segue o mouse até soltar o botão (na janela toda, para não perder o arrasto fora da alça).
function arrastar(mover) {
  const soltar = () => {
    removeEventListener("pointermove", mover, true);
    removeEventListener("pointerup", soltar, true);
    removeEventListener("pointercancel", soltar, true);
  };
  addEventListener("pointermove", mover, true);
  addEventListener("pointerup", soltar, true);
  addEventListener("pointercancel", soltar, true);
}

// Larguras das colunas: arrastar a borda do cabeçalho; a última coluna estica até o fim (setStretchLastSection).
function ligarLarguras(cabecalho) {
  cabecalho.addEventListener("pointerdown", ev => {
    const alca = ev.target.closest(".alca-coluna");
    if (!alca || ev.button !== 0) return;
    ev.preventDefault();
    const i = Number(alca.dataset.col), x0 = ev.clientX, w0 = colunas[i].getBoundingClientRect().width;
    const lado = direitaParaEsquerda() ? -1 : 1;   // da direita para a esquerda, a borda que se arrasta é a esquerda
    arrastar(e => {
      LARGURAS[i] = Math.max(LARGURA_MIN, Math.round(w0 + lado * (e.clientX - x0)));
      esticarUltima();
    });
  });
}

function esticarUltima() {
  if (!rolagem) return;
  const n = LARGURAS.length - 1;
  const outras = LARGURAS.slice(0, n).reduce((a, b) => a + b, 0);
  const ultima = Math.max(ULTIMA_MIN, rolagem.clientWidth - outras);
  LARGURAS.forEach((w, i) => { colunas[i].style.width = `${i === n ? ultima : w}px`; });
  tabela.style.width = `${outras + ultima}px`;
}

// Altura da tabela: arrastar a borda de cima (a área do desenho fica com pelo menos 120 px).
function ligarAltura(alca) {
  alca.addEventListener("pointerdown", ev => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    const y0 = ev.clientY, h0 = painelTabela.getBoundingClientRect().height;
    const corpo = $("corpo").getBoundingClientRect().height;
    arrastar(e => {
      const h = Math.max(90, Math.min(h0 + corpo - 120, h0 - (e.clientY - y0)));
      painelTabela.style.height = `${Math.round(h)}px`;
    });
  });
}

function linhaTabela(d, rep) {
  const valores = valoresLinha(d);
  return el("tr", { "data-id": d.id }, valores.map((v, c) =>
    el("td", { class: [CAMPOS[c] ? null : "fixa", (c === 0 && rep) || (c === 7 && v) ? "alerta" : null].filter(Boolean).join(" ") || null }, v)));
}

// ---------------------------------------------------------------- reconstruir e seleção

// Refaz a lista e a tabela (o atualizar_lista do programa). Com uma célula em edição, espera ela fechar.
export function reconstruir() {
  agendado = false;
  if (!listaEl) return;
  if (edicao) { agendado = true; return; }
  const rep = repetidos(estado.baloes);
  ordem = [...estado.baloes].sort(compararOrdem);
  const topo = listaEl.scrollTop;
  listaEl.replaceChildren(...ordem.map((d, i) => itemLista(d, i, rep.has(d.id))));
  listaEl.scrollTop = topo;
  tituloLista.textContent = `${T("Balões")}  ·  ${estado.baloes.length}`;
  corpoTabela.replaceChildren(...ordem.map(d => linhaTabela(d, rep.has(d.id))));
  tituloTabela.textContent = T("Tabela de cotas  ·  {x} de {n} preenchidas",
    { x: estado.baloes.filter(d => d.cota).length, n: estado.baloes.length });
  if (atual.linha >= ordem.length) atual.linha = ordem.length - 1;
  if (atualLista >= ordem.length) atualLista = ordem.length - 1;
  mostrarSelecao();
  mostrarAtual();
}

function agendar() {
  if (agendado) return;
  agendado = true;
  // com os dois painéis escondidos, espera: mostrar um deles reconstrói
  requestAnimationFrame(() => { if (agendado && (listaVisivel() || tabelaVisivel())) reconstruir(); });
}

// _mostrar_selecao: marca na lista e na tabela os balões selecionados no desenho.
function mostrarSelecao() {
  for (const item of listaEl.children) {
    const s = estado.sel.has(Number(item.dataset.id));
    item.classList.toggle("sel", s);
    item.setAttribute("aria-selected", s ? "true" : "false");
  }
  for (const tr of corpoTabela.rows) {
    const s = estado.sel.has(Number(tr.dataset.id));
    tr.classList.toggle("sel", s);
    tr.setAttribute("aria-selected", s ? "true" : "false");
  }
}

// ---------------------------------------------------------------- mostrar e esconder

export function mostrarLista(v = !listaVisivel()) {
  painelLista.hidden = !v || !temDesenho();
  if (listaVisivel() && agendado) reconstruir();
  agendarAcoes();
}

export function mostrarTabela(v = !tabelaVisivel()) {
  if (!v) fecharEdicao(true);
  painelTabela.hidden = !v || !temDesenho();
  if (tabelaVisivel()) { esticarUltima(); if (agendado) reconstruir(); }
  agendarAcoes();
}

// Monta os dois painéis, registra as ações lista (L) e tabela (T) e editar_cota, e liga os eventos do estado.
// app = {mudarNumero(d)}: o Mudar nº do app.js (o menu da lista usa); {irPara, centrar, ajustar, folhaMostrada}: o
// visor, passado pelo app (o painel não depende do visor).
export function montarPaineis(app = {}) {
  acoesApp = app;
  montarLista();
  montarTabela();
  A("lista", { texto: T("Balões"), icone: "format-list-bulleted", atalho: "L", dica: T("Mostra ou esconde a lista de balões"),
    ativo: temDesenho, marcado: listaVisivel, faz: () => mostrarLista() });
  // T e não Ctrl+T (o navegador toma o Ctrl+T para abrir aba)
  A("tabela", { texto: T("Tabela de cotas"), icone: "file-table-outline", atalho: "T",
    dica: T("Tabela com cota, tolerância, mín/máx, tipo e característica especial de cada balão"),
    ativo: temDesenho, marcado: tabelaVisivel, faz: () => mostrarTabela() });
  A("editar_cota", { texto: T("Editar a cota na tabela"), icone: "file-table-outline", ativo: temDesenho,
    faz: d => editarNaTabela(d ?? selecionados()[0]) });

  ouvir("mudou", agendar);
  ouvir("selecao", () => { if (listaEl) mostrarSelecao(); });
  ouvir("desenho", () => {
    fecharEdicao(false);
    if (temDesenho()) {
      // no celular a lista não abre sozinha (o desenho precisa da largura); L mostra
      if (listaPedida && innerWidth >= 700) {
        painelLista.hidden = false;
        acoesApp.ajustar();       // a folha abriu em Folha inteira antes da lista tomar a largura dela
      }
      atual = { linha: -1, col: 2 };
      atualLista = ancoraLista = ancora = -1;
    } else {
      listaPedida = listaVisivel();
      painelLista.hidden = painelTabela.hidden = true;
    }
    reconstruir();
    agendarAcoes();
  });
  reconstruir();
}

// textos novos: "Fechar" (botão de fechar dos painéis; o programa usa o X da doca, e "Fechar" já é texto do programa)
