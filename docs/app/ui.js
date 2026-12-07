// Peças da tela: botão ligado a uma ação, grupo e campo da faixa, menu do botão direito, diálogos, dica,
// janela "Aguarde" e tema.
import { icone } from "./icones.js";
import { acoes, ligar, executar, dicaDe, atalhoDe, definirBloqueio } from "./acoes.js";
import { T } from "./textos.js";

// el("div", {class: "x", onclick: f}, filho1, "texto"...) → elemento
export function el(tag, attrs = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "class") e.className = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const f of filhos.flat()) if (f != null) e.append(f);
  return e;
}

const acaoDe = a => (typeof a === "string" ? acoes[a] : a);
const ativa = a => !a.ativo || !!a.ativo();

// ---------------------------------------------------------------- dica (tooltip no tema)

let dicaEl = null, dicaTimer = 0;

// Põe (ou troca) a dica de um elemento. Texto vazio tira a dica.
export function dica(elemento, texto) {
  if (texto) elemento.dataset.dica = texto;
  else delete elemento.dataset.dica;
}

function esconderDica() {
  clearTimeout(dicaTimer);
  if (dicaEl) dicaEl.hidden = true;
}

function mostrarDica(alvo) {
  const texto = alvo.dataset.dica;
  if (!texto || !alvo.isConnected) return;
  const pai = alvo.closest("dialog") || document.body;   // num diálogo aberto, a dica vai dentro dele (por cima)
  if (dicaEl.parentNode !== pai) pai.append(dicaEl);
  dicaEl.textContent = texto;
  dicaEl.hidden = false;
  const r = alvo.getBoundingClientRect(), d = dicaEl.getBoundingClientRect();
  const x = Math.min(Math.max(4, r.left + r.width / 2 - d.width / 2), innerWidth - d.width - 4);
  const y = r.bottom + 6 + d.height > innerHeight ? r.top - d.height - 6 : r.bottom + 6;
  dicaEl.style.left = `${x}px`;
  dicaEl.style.top = `${Math.max(4, y)}px`;
}

function ligarDicas() {
  dicaEl = document.getElementById("dica") || document.body.appendChild(el("div", { id: "dica", role: "tooltip" }));
  dicaEl.classList.add("dica-flutuante");
  dicaEl.hidden = true;
  let atual = null;
  document.addEventListener("pointerover", ev => {
    const alvo = ev.target.closest?.("[data-dica]");
    if (alvo === atual) return;
    atual = alvo;
    esconderDica();
    if (alvo && ev.pointerType !== "touch") dicaTimer = setTimeout(() => mostrarDica(alvo), 550);
  });
  for (const tipo of ["pointerdown", "keydown", "wheel", "blur"]) addEventListener(tipo, () => { atual = null; esconderDica(); }, true);
}

// ---------------------------------------------------------------- botões, grupos, campos

// Botão ligado a uma ação (chave ou objeto). tamanho: "grande" (ícone 24 px sobre o texto), "pequeno" (ícone 16 px ao
// lado) ou "topo" (só o ícone, 16 px: cabeçalho). Segue ativo/marcado/texto/ícone da ação a cada atualizarAcoes().
export function botao(acao, tamanho = "grande") {
  const a = acaoDe(acao);
  if (!a) throw new Error(`ação desconhecida: ${acao}`);
  const px = tamanho === "grande" ? 24 : 16;
  const b = el("button", { type: "button", class: `bt ${tamanho}`, "data-acao": a.chave });   // data-acao: o menu Recentes acha o botão
  const rotulo = tamanho === "topo" ? null : el("span", { class: "rotulo-bt" });
  b.append(icone(a.icone, px));
  if (rotulo) b.append(rotulo);
  let iconeAtual = a.icone;
  b.addEventListener("click", () => executar(a.chave));
  ligar(a.chave, x => {
    const desligado = !ativa(x);
    b.setAttribute("aria-disabled", desligado ? "true" : "false"); // aria-disabled: a dica aparece mesmo desabilitado
    b.classList.toggle("desligado", desligado);
    if (x.marcado) {
      const m = !!x.marcado();
      b.setAttribute("aria-pressed", m ? "true" : "false");
      b.classList.toggle("marcado", m);
    }
    if (x.icone !== iconeAtual) { b.firstChild.replaceWith(icone(x.icone, px)); iconeAtual = x.icone; }
    if (rotulo) rotulo.textContent = x.curto || x.texto;
    b.setAttribute("aria-label", x.texto);
    // faixa no modo compacto (só ícones): o nome vai para a dica, em cima da explicação
    const d = dicaDe(x), soIcone = rotulo && b.closest?.(".faixa.compacto");
    dica(b, soIcone && !d.startsWith(x.texto) ? `${x.texto}\n${d}` : d);
  });
  return b;
}

// Grupo da faixa: cada coluna é um elemento (vai na linha) ou uma lista de elementos (empilhados em coluna).
// Os rótulos dos campos de uma coluna ficam alinhados pelo maior (grade de 2 colunas no CSS).
export function grupo(titulo, ...colunas) {
  const linha = el("div", { class: "linha" });
  for (const c of colunas) linha.append(Array.isArray(c) ? el("div", { class: "coluna" }, c) : c);
  return el("div", { class: "grupo" }, linha, el("div", { class: "titulo-grupo" }, titulo));
}

// Rótulo + controle. O rótulo aponta para o controle (clicar nele põe o foco no controle); numa caixa composta
// (número com "mm" e setinhas), para a entrada dela (elemento.entrada).
export function campo(rotulo, elemento) {
  const alvo = elemento.entrada || elemento;
  if (!alvo.id) alvo.id = `campo-${++campos}`;
  return el("div", { class: "campo" }, el("label", { class: "rotulo", for: alvo.id }, rotulo), elemento);
}
let campos = 0;

// ---------------------------------------------------------------- menu do botão direito

let menus = []; // menus abertos: o principal e os submenus

export function fecharMenu() {
  for (const m of menus) m.remove();
  menus = [];
}

function itemMenu(item, nivel) {
  if (item === "-") return el("div", { class: "separador", role: "separator" });
  const a = item.acao ? acaoDe(item.acao) : null;
  const texto = a ? a.texto : item.texto, nomeIcone = a ? a.icone : item.icone;
  const ok = a ? ativa(a) : item.ativo === undefined || (typeof item.ativo === "function" ? item.ativo() : !!item.ativo);
  const marcado = a?.marcado ? !!a.marcado() : !!item.marcado;
  const b = el("button", { type: "button", class: "item-menu", role: a?.marcado ? "menuitemcheckbox" : "menuitem",
    "aria-disabled": ok ? "false" : "true", "aria-haspopup": item.sub ? "menu" : null },
    el("span", { class: "icone-menu" }, marcado ? icone("check", 16) : nomeIcone ? icone(nomeIcone, 16) : null),
    el("span", { class: "texto-menu" }, texto),
    el("span", { class: "atalho-menu" }, a ? atalhoDe(a) : item.atalho || ""),
    el("span", { class: "seta-menu" }, item.sub ? icone("chevron-right", 14) : null));
  if (a?.marcado) b.setAttribute("aria-checked", marcado ? "true" : "false");
  if (!ok) b.classList.add("desligado");
  if (item.sub) {
    const abrir = () => {
      if (!ok || b.classList.contains("aberto")) return;
      fecharDesde(nivel + 1);
      const r = b.getBoundingClientRect();
      b.classList.add("aberto");
      if (direitaParaEsquerda()) abrirMenu(r.left + 2, r.top - 5, item.sub, nivel + 1, r.right);
      else abrirMenu(r.right - 2, r.top - 5, item.sub, nivel + 1, r.left);
    };
    b.addEventListener("pointerenter", abrir);
    b.addEventListener("click", abrir);
    b.abrirSub = abrir;
  } else {
    b.addEventListener("pointerenter", () => fecharDesde(nivel + 1));
    b.addEventListener("click", () => {
      if (!ok) return;
      fecharMenu();
      if (a) executar(a.chave);
      else item.faz?.();
    });
  }
  return b;
}

function fecharDesde(nivel) {
  for (const m of menus.splice(nivel)) m.remove();
  menus[nivel - 1]?.querySelectorAll(".aberto").forEach(b => b.classList.remove("aberto"));
}

/* Menu com o canto de cima em (x, y): à direita de x; da direita para a esquerda (árabe), à esquerda de x. Sem espaço,
   o submenu abre do outro lado do menu-pai (xVolta) e o menu do botão direito encosta na borda. */
function abrirMenu(x, y, itens, nivel, xVolta = null) {
  const m = el("div", { class: "menu", role: "menu", tabindex: "-1" }, itens.map(i => itemMenu(i, nivel)));
  m.addEventListener("contextmenu", ev => ev.preventDefault());
  m.addEventListener("keydown", ev => teclaMenu(ev, m, nivel));
  (document.getElementById("camada-menus") || document.body).append(m);
  menus[nivel] = m;
  const r = m.getBoundingClientRect();
  if (direitaParaEsquerda()) {
    x -= r.width;
    if (x < 4) x = xVolta != null ? xVolta - 2 : 4;
  } else if (x + r.width > innerWidth - 4) x = xVolta != null ? xVolta - r.width + 2 : innerWidth - r.width - 4;
  if (y + r.height > innerHeight - 4) y = innerHeight - r.height - 4;
  m.style.left = `${Math.max(4, x)}px`;
  m.style.top = `${Math.max(4, y)}px`;
  (m.querySelector(".item-menu:not(.desligado)") || m).focus();
  return m;
}

function teclaMenu(ev, m, nivel) {
  const itens = [...m.querySelectorAll(":scope > .item-menu:not(.desligado)")];
  const i = itens.indexOf(document.activeElement);
  const k = ev.key, rtl = direitaParaEsquerda();   // o submenu abre para o lado da seta
  const entra = rtl ? "ArrowLeft" : "ArrowRight", sai = rtl ? "ArrowRight" : "ArrowLeft";
  if (k === "ArrowDown" || k === "ArrowUp") itens[(i + (k === "ArrowDown" ? 1 : -1) + itens.length) % itens.length]?.focus();
  else if (k === entra && document.activeElement?.abrirSub) document.activeElement.abrirSub();
  else if (k === sai && nivel > 0) { fecharDesde(nivel); menus[nivel - 1]?.querySelector(".aberto, .item-menu")?.focus(); }
  else if (k === "Escape") fecharMenu();
  else if (k === "Tab") fecharMenu();
  else return;
  ev.preventDefault();
  ev.stopPropagation();
}

/* Menu do botão direito em (x, y) da tela. Item: {acao: "chave"} | {texto, icone?, faz, ativo?, atalho?, marcado?}
   | "-" | {texto, icone?, sub: [...]}. Devolve a função que fecha. */
export function menuContexto(x, y, itens) {
  fecharMenu();
  esconderDica();
  abrirMenu(x, y, itens, 0);
  return fecharMenu;
}

function ligarMenus() {
  addEventListener("pointerdown", ev => { if (menus.length && !ev.target.closest?.(".menu")) fecharMenu(); }, true);
  addEventListener("blur", fecharMenu);
  addEventListener("resize", fecharMenu);
}

// ---------------------------------------------------------------- diálogos

// Monta um <dialog> modal; o resultado é o returnValue ("" = cancelado). Enter confirma e Esc cancela.
// classe: classe a mais no <dialog> (o Salvar como é mais largo).
export function dialogo(titulo, corpo, botoes, focar, classe = "") {
  return new Promise(resolver => {
    const form = el("form", { method: "dialog" },
      el("h2", { class: "titulo-dlg" }, titulo), corpo,
      el("div", { class: "botoes-dlg" }, botoes));
    const d = el("dialog", { class: classe ? `dialogo ${classe}` : "dialogo" }, form);
    d.addEventListener("close", () => { resolver(d.returnValue); d.remove(); });
    d.addEventListener("cancel", () => { d.returnValue = ""; });
    document.body.append(d);
    esconderDica();
    fecharMenu();
    d.showModal();
    (focar?.(d) || d.querySelector("input, button[value]"))?.focus();
  });
}

export const botaoDlg = (texto, valor, primario = false) =>
  el("button", { type: "submit", value: valor, class: primario ? "primario" : null }, texto);
export const cancelarDlg = texto => el("button", { type: "button", onclick: ev => ev.target.closest("dialog").close("") }, texto);

// Pede um número inteiro entre min e max. → Promise<number|null> (null = cancelado).
export async function pedirNumero(titulo, rotulo, valor, min = 1, max = 9999) {
  const entrada = el("input", { type: "number", min, max, step: 1, value: valor, required: true, class: "numero-dlg" });
  entrada.addEventListener("focus", () => entrada.select());
  const r = await dialogo(titulo, el("label", { class: "linha-dlg" }, el("span", {}, rotulo), entrada),
    [botaoDlg(T("OK"), "ok", true), cancelarDlg(T("Cancelar"))], () => entrada);
  if (r !== "ok") return null;
  const n = Math.round(Number(entrada.value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
}

// Pede um texto (o QInputDialog.getText do programa). → Promise<string|null> (null = cancelado).
export async function pedirTexto(titulo, rotulo, valor = "") {
  const entrada = el("input", { type: "text", value: valor, class: "texto-dlg-campo" });
  entrada.addEventListener("focus", () => entrada.select());
  const r = await dialogo(titulo, el("label", { class: "linha-dlg" }, el("span", {}, rotulo), entrada),
    [botaoDlg(T("OK"), "ok", true), cancelarDlg(T("Cancelar"))], () => entrada);
  return r === "ok" ? entrada.value : null;
}

// Pergunta sim ou não. → Promise<bool>
export async function confirmar(titulo, texto) {
  const sim = botaoDlg(T("Sim"), "sim", true);
  return (await dialogo(titulo, el("p", { class: "texto-dlg" }, texto), [sim, cancelarDlg(T("Não"))], () => sim)) === "sim";
}

// Pergunta com várias respostas: botoes = [[valor, texto], ...], mais Cancelar; padrao = índice do botão padrão
// (o 1º, se não vier). → Promise<valor|null> (null = cancelado ou Esc).
export async function perguntar(titulo, texto, botoes, padrao = 0) {
  const bs = botoes.map(([valor, rotulo], i) => botaoDlg(rotulo, valor, i === padrao));
  const r = await dialogo(titulo, el("p", { class: "texto-dlg" }, texto), [...bs, cancelarDlg(T("Cancelar"))], () => bs[padrao]);
  return r || null;
}

// Aviso com OK (troca o alert do navegador, no tema). → Promise
export async function mensagem(titulo, texto) {
  const ok = botaoDlg(T("OK"), "ok", true);
  await dialogo(titulo, el("p", { class: "texto-dlg" }, texto), [ok], () => ok);
}

// Lista de atalhos (F1): lista = [[o que faz, tecla], ...] em português; aqui passa pelo T.
export async function mostrarAtalhos(lista) {
  const ok = botaoDlg(T("OK"), "ok", true);
  const tabela = el("table", { class: "atalhos" },
    lista.map(([o, t]) => el("tr", {}, el("td", {}, T(o)), el("td", { class: "tecla" }, T(t)))));
  await dialogo(T("Atalhos"), el("div", { class: "corpo-atalhos" },
    el("h3", {}, T("Atalhos do teclado")), tabela,
    el("p", { class: "texto-dlg" }, T("1º clique põe o balão · 2º clique fixa a ponta da seta na cota."))), [ok], () => ok);
}

// ---------------------------------------------------------------- aguarde

let aguardeInicio = 0, aguardeTimer = 0, aguardeFixa = "";
const $ = id => document.getElementById(id);

// Janela "Aguarde" (motor carregando, abrindo, salvando). Sem dica, mostra os segundos depois de 2 s, como no programa.
export function aguarde(texto, dicaTexto = "") {
  const caixa = $("aguarde");
  caixa.classList.remove("erro");
  $("aguarde-texto").textContent = texto;
  $("aguarde-dica").textContent = aguardeFixa = dicaTexto;
  $("tentar").hidden = true;
  caixa.hidden = false;
  esconderDica();
  fecharMenu();
  aguardeInicio = performance.now();
  clearInterval(aguardeTimer);
  aguardeTimer = setInterval(() => {
    const s = Math.floor((performance.now() - aguardeInicio) / 1000);
    if (!aguardeFixa && s >= 2) $("aguarde-dica").textContent = T("{s} s  ·  pode demorar em desenhos grandes", { s });
  }, 500);
}

// Andamento no Aguarde aberto ("Folha 1 de 2  ·  50 %"): fica no lugar dos segundos.
export function aguardeDica(texto) {
  $("aguarde-dica").textContent = aguardeFixa = texto;
}

export function pronto() {
  clearInterval(aguardeTimer);
  $("aguarde").hidden = true;
}

// A janela Aguarde vira aviso de erro, com o botão "Tentar de novo".
export function aguardeFalhou(texto, dicaTexto, tentar) {
  aguarde(texto, dicaTexto);
  clearInterval(aguardeTimer);
  $("aguarde").classList.add("erro");
  $("tentar").hidden = false;
  $("tentar").onclick = tentar;
}

export const aguardando = () => !$("aguarde").hidden;

// Tela da direita para a esquerda (árabe): o <html dir="rtl"> que o textos.js põe.
export const direitaParaEsquerda = () => globalThis.document?.documentElement.dir === "rtl";

// ---------------------------------------------------------------- tema

export const TEMAS = ["escuro", "claro"];

export const temaAtual = () => (document.documentElement.dataset.theme === "claro" ? "claro" : "escuro");

// Aplica o tema; gravar=true guarda a escolha no navegador.
export function aplicarTema(nome, gravar = false) {
  nome = TEMAS.includes(nome) ? nome : "escuro";
  document.documentElement.dataset.theme = nome;
  if (gravar) {
    try { localStorage.setItem("tema", nome); } catch { /* sem localStorage: vale só nesta visita */ }
  }
  return nome;
}

// ---------------------------------------------------------------- arranque

// Textos fixos do index.html (elementos com data-t) passam pelo T.
export function traduzir(raiz = document.body) {
  for (const e of raiz.querySelectorAll("[data-t]")) {
    if (!e.dataset.t) e.dataset.t = e.textContent.trim();
    e.textContent = T(e.dataset.t);
  }
  document.documentElement.dataset.textos = "";   // agora os textos aparecem (o app.css os esconde antes, sem piscar o pt)
}

// Há diálogo, menu ou Aguarde na frente? (O teclado das ações fica quieto e nada abre outro desenho por baixo.)
export const ocupado = () => menus.length > 0 || !!document.querySelector("dialog[open]") || aguardando();

// Liga dicas e menus, e deixa o teclado das ações quieto enquanto há diálogo, menu ou Aguarde na frente.
export function iniciarUi() {
  ligarDicas();
  ligarMenus();
  definirBloqueio(ocupado);
  traduzir();
}

// textos novos: "OK", "Sim", "Não" (botões padrão do Qt no programa)
