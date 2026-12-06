// Visor: a folha (imagem + SVG em pontos do PDF) dentro da área, com zoom e pan por transform (sem a rolagem do
// navegador), o mouse, o fantasma do próximo balão e a seta presa que anda na borda. Como a classe Visor do programa.
// A Tarefa 3 põe seleção, arrasto, laço e menus pelos ganchos (ganchos.aoClicar, aoArrastar...), sem mexer no resto.
import { chamar } from "./motor.js";
import { geometria, tracos, MM } from "./geometria.js";
import { estado, darId, avisar, ouvir, temDesenho } from "./estado.js";
import { A, atualizarAcoes, emCampo } from "./acoes.js";
import { aguarde, pronto, el } from "./ui.js";
import { atualizarSituacao } from "./situacao.js";
import * as V from "./vista.js";
import { T } from "./textos.js";

const $ = id => document.getElementById(id);
const NS = "http://www.w3.org/2000/svg";
const ESPERA_AGUARDE = 300;    // ms: trocar de folha só mostra o Aguarde se demorar mais que isto
const ARRASTO_MIN = 6;         // px (distância Manhattan na tela): menos que isto é clique, não arrasto
const TOL_PX = 8;              // px de tela da tolerância do hit-test

let area, folha, imagem, svg, moldura;
let v = { s: 1, tx: 0, ty: 0 };           // vista atual (vista.js)
let mostrada = -1;                         // folha que está na tela (-1 = nenhuma)
let carga = 0;                             // conta as trocas de folha: a mais nova ganha
const imagens = new Map();                 // pagina → URL de objeto da imagem (cada folha é renderizada uma vez)
let mouse = null;                          // posição do mouse na área (px), ou null fora dela (ou sobre o navegador)
let dentro = false;                        // o mouse está sobre a área (navegador incluído)
let gesto = null;                          // botão apertado: {tipo: "pan"|"vazio"|"gancho", ...}
let espaco = false;                        // Espaço segurado: botão esquerdo faz pan
let ultimoMeio = 0;                        // hora do último clique do meio (duplo clique do meio = Folha inteira)
let fixouAgora = false;                    // o último clique fixou a seta (o dblclick que vem atrás não muda o número)

// <g> onde os balões são desenhados (a Tarefa 3 pode pôr destaque e laço em camadaTopo).
export let camadaBaloes = null, camadaPendente = null, camadaFantasma = null, camadaTopo = null;

/* Ganchos que a Tarefa 3 (e as seguintes) preenchem. p = ponto da folha {x, y} em pt; ev = o PointerEvent.
   - aoClicar(p, ev) → bool: botão esquerdo sem balão pendente. true = o gancho cuida do gesto: os movimentos vão para
     aoArrastar e o soltar para aoSoltar. false (ou sem gancho) = clique no vazio: soltar sem arrastar põe o balão;
     arrastar mais de 6 px chama aoArrastar(p, ev, gesto) com gesto.vazio = true (laço) e depois aoSoltar.
   - aoArrastar(p, ev, gesto), aoSoltar(p, ev, gesto): gesto = {inicio: p0, tela: {x, y}, somar: Ctrl ou Shift,
     vazio: bool, arrastou: bool}.
   - aoBotaoDireito(p, ev): soltou o botão direito sem arrastar e sem balão pendente (menus).
   - aoDuploClique(p, ev) → bool: duplo clique esquerdo sem pendente (mudar o número). true = tratou.
   - achar(p, tol) → {d, parte: "ponta"|"centro"} | null: hit-test (fantasma e cursor). tol em pt.
   - estiloDe(d) → estilo usado no desenho do balão (a Tarefa 4 troca pelo efetivo).
   - enfeitar(d, g, grupo): depois de desenhar o balão d (g = geometria) no <g> grupo (destaque da seleção). */
export const ganchos = {
  aoClicar: null, aoArrastar: null, aoSoltar: null, aoBotaoDireito: null, aoDuploClique: null,
  achar: acharSimples, estiloDe: () => estado.estilo, enfeitar: null,
};

// ---------------------------------------------------------------- vista

export const escala = () => v.s;                                   // px de tela por pt
export const vista = () => ({ ...v });
export function tamanhoArea() {                                    // px, com fração (a área nem sempre tem altura inteira)
  if (!area) return { w: 0, h: 0 };
  const r = area.getBoundingClientRect();
  return { w: r.width, h: r.height };
}
export const mouseNaArea = () => dentro;
export const posicaoMouse = () => (mouse ? { ...mouse } : null);    // px relativos à área
export const imagemDaFolha = () => imagens.get(mostrada) ?? null;  // URL da imagem mostrada (o navegador usa)
const dimensoes = () => estado.folhas[mostrada] ?? estado.folhas[estado.pagina] ?? [1, 1];

// Ponto da folha (pt) sob o evento do mouse.
export function paraFolha(ev) {
  const r = area.getBoundingClientRect();
  return V.paraFolha(v, ev.clientX - r.left, ev.clientY - r.top);
}

// Aplica a vista (presa à cena, como as barras de rolagem do programa), move a folha e avisa "vista".
function aplicar(nova) {
  const [w, h] = dimensoes(), { w: aw, h: ah } = tamanhoArea();
  v = V.limitarVista(nova, w, h, aw, ah);
  folha.style.transform = `translate(${v.tx}px, ${v.ty}px) scale(${v.s})`;
  Object.assign(moldura.style, { left: `${v.tx - 1}px`, top: `${v.ty - 1}px`, width: `${w * v.s + 2}px`, height: `${h * v.s + 2}px` });
  estado.zoom = temDesenho() ? V.zoomPorCento(v.s) : null;
  avisar("vista");
}

// Zoom por um fator, ancorado no ponto {x, y} (px da área); sem âncora, no mouse se ele está na área, senão no centro.
export function zoom(fator, ancora = null) {
  if (!temDesenho()) return;
  const { w: aw, h: ah } = tamanhoArea();
  const a = ancora ?? mouse ?? { x: aw / 2, y: ah / 2 };
  const nova = V.zoomAncorado(v, fator, a.x, a.y);
  if (!nova) return;
  aplicar(nova);
  setaNoMouse();
}

// Folha inteira (F): a folha com 8 pt de margem cabe na área.
export function ajustar() {
  if (!temDesenho()) return;
  const [w, h] = dimensoes(), { w: aw, h: ah } = tamanhoArea();
  if (!aw || !ah) return;
  aplicar(V.ajustarVista(w, h, aw, ah));
  setaNoMouse();
}

// 100 % (tecla 1): 96/72 px por pt, ancorado como o zoom.
export function tamanhoReal() {
  zoom(V.PX_100 / v.s);
}

// Põe o ponto (x, y) da folha no centro da área.
export function centrar(x, y) {
  if (!temDesenho()) return;
  const { w: aw, h: ah } = tamanhoArea();
  aplicar(V.centrarVista(v, x, y, aw, ah));
  setaNoMouse();
}

// Desloca a vista em px de tela (pan).
function deslocar(dx, dy) {
  aplicar({ s: v.s, tx: v.tx + dx, ty: v.ty + dy });
}

// ---------------------------------------------------------------- folhas

async function urlDaFolha(i) {
  if (imagens.has(i)) return imagens.get(i);
  const [w, h] = estado.folhas[i];
  const png = await chamar("folha_png", i, V.escalaImagem(w, h));
  const url = URL.createObjectURL(new Blob([png], { type: "image/png" }));
  imagens.set(i, url);
  return url;
}

// Esquece as imagens das folhas (desenho novo ou fechado) e volta à tela inicial.
export function limparFolhas() {
  for (const url of imagens.values()) URL.revokeObjectURL(url);
  imagens.clear();
  mostrada = -1;
  carga++;
  gesto = null;
  imagem.removeAttribute("src");
  folha.hidden = moldura.hidden = true;
  $("inicio").hidden = temDesenho();
  for (const g of [camadaBaloes, camadaPendente, camadaFantasma, camadaTopo]) g.replaceChildren();
  estado.zoom = null;
  atualizarCombo();
}

// Mostra a folha i (0 = a 1ª) em Folha inteira. Cancela o balão pendente. Devolve uma Promise.
export async function irPara(i) {
  if (!temDesenho() || !(i >= 0 && i < estado.folhas.length) || i === mostrada) return;
  cancelar();
  const minha = ++carga;
  let mostrou = false;
  const timer = setTimeout(() => { mostrou = true; aguarde(T("Carregando a folha {n}…", { n: i + 1 })); }, ESPERA_AGUARDE);
  let url;
  try {
    url = await urlDaFolha(i);
    if (minha !== carga) return;
    imagem.src = url;
    await imagem.decode().catch(() => {});
  } finally {
    clearTimeout(timer);
    if (mostrou) pronto();
  }
  if (minha !== carga) return;
  const [w, h] = estado.folhas[i];
  mostrada = estado.pagina = i;
  Object.assign(folha.style, { width: `${w}px`, height: `${h}px` });
  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  folha.hidden = moldura.hidden = false;
  $("inicio").hidden = true;
  ajustar();
  redesenhar();
  atualizarCombo();
  avisar("folha");
}

// Combo "Folha" ({i} de {n}) para a faixa (a Tarefa 6 põe no grupo Folha). Sempre o mesmo elemento.
let combo = null;
export function comboFolha() {
  if (!combo) {
    combo = el("select", { class: "combo-folha", "aria-label": T("Folha") });
    combo.addEventListener("change", () => irPara(Number(combo.value)));
    atualizarCombo();
  }
  return combo;
}

function atualizarCombo() {
  if (!combo) return;
  const n = estado.folhas.length;
  if (combo.options.length !== n) combo.replaceChildren(...estado.folhas.map((_, i) => el("option", { value: i }, T("{i} de {n}", { i: i + 1, n }))));
  combo.value = String(estado.pagina);
  combo.disabled = n === 0;
}

// ---------------------------------------------------------------- desenho dos balões

function elemento(nome, attrs, pai) {
  const e = document.createElementNS(NS, nome);
  for (const [k, val] of Object.entries(attrs)) e.setAttribute(k, val);
  pai.appendChild(e);
  return e;
}

// Desenha o balão d num <g> novo dentro de pai, com o estilo est. Devolve {g: geometria, grupo}.
export function desenharBalao(d, pai, est = ganchos.estiloDe(d)) {
  const grupo = elemento("g", {}, pai);
  const g = geometria(d, est, String(d.n)), cor = est.cor;
  if (g.linha) {
    const t = tracos(est);
    elemento("line", { x1: g.linha[0][0], y1: g.linha[0][1], x2: g.linha[1][0], y2: g.linha[1][1], stroke: cor,
      "stroke-width": g.lw, "stroke-linecap": "round", ...(t ? { "stroke-dasharray": `${t[0]} ${t[1]}` } : {}) }, grupo);
  }
  if (g.ponta) {
    const [tipo, val] = g.ponta;
    if (tipo === "ponto") elemento("circle", { cx: val[0], cy: val[1], r: val[2], fill: cor }, grupo);
    else elemento(tipo === "tri" ? "polygon" : "polyline", { points: val.map(p => p.join(",")).join(" "),
      fill: tipo === "tri" ? cor : "none", stroke: tipo === "tri" ? "none" : cor, "stroke-width": g.lw,
      "stroke-linejoin": "round", "stroke-linecap": "round" }, grupo);
  }
  const fundo = est.preenchido ? est.cor_fundo : "none";
  if (g.pts) elemento("polygon", { points: g.pts.map(p => p.join(",")).join(" "), fill: fundo, stroke: cor,
    "stroke-width": g.lw_balao, "stroke-linejoin": "round" }, grupo);
  else elemento("circle", { cx: g.c[0], cy: g.c[1], r: g.r, fill: fundo, stroke: cor, "stroke-width": g.lw_balao }, grupo);
  const t = elemento("text", { x: g.c[0] - g.larg / 2, y: g.c[1] + 0.718 * g.fs / 2, "font-size": g.fs,
    "font-family": "Helvetica, Arial, sans-serif", "font-weight": "bold", fill: est.cor_numero }, grupo);
  t.textContent = g.texto;
  return { g, grupo };
}

function desenharPendente() {
  camadaPendente.replaceChildren();
  if (estado.pendente && estado.pendente.pag === mostrada) desenharBalao(estado.pendente, camadaPendente);
}

// Redesenha os balões da folha mostrada, o pendente e o fantasma; atualiza a barra e os botões.
export function redesenhar() {
  camadaBaloes.replaceChildren();
  for (const d of estado.baloes) {
    if (d.pag !== mostrada || d === estado.pendente) continue;
    const { g, grupo } = desenharBalao(d, camadaBaloes);
    ganchos.enfeitar?.(d, g, grupo);
  }
  desenharPendente();
  atualizarFantasma();
  atualizarSituacao();
  atualizarAcoes();
}

// ---------------------------------------------------------------- balão pendente (2 cliques)

// 1º clique no vazio: o balão nasce com a seta presa no mouse.
export function porBalao(p) {
  if (estado.sel.size) { estado.sel.clear(); avisar("selecao"); }
  estado.pendente = { n: estado.proximo, pag: mostrada, x: p.x, y: p.y, px: p.x, py: p.y };
  setaNoMouse();
  redesenhar();
}

// 2º clique: a ponta fica no ponto p. Balão novo: entra na lista, o próximo nº avança na hora e a cota é lida depois.
// Seta refeita (pendente.refazendo = [px, py] antigos, Tarefa 3): só grava.
export function fixarSeta(p) {
  const d = estado.pendente;
  if (!d) return;
  Object.assign(d, { px: p.x, py: p.y });
  estado.pendente = null;
  estado.alterado = true;
  if (d.refazendo) {
    delete d.refazendo;
  } else {
    darId(d);
    estado.baloes.push(d);
    estado.proximo++;
    chamar("ler_cota", d.pag, d.px, d.py, 7 * MM)
      .then(c => { d.cota = c; })
      .catch(e => console.warn("ler_cota falhou:", e));
  }
  redesenhar();
  avisar("mudou");
}

// Cancela o balão pendente (Esc, botão direito, troca de folha): o novo some; a seta refeita volta à ponta antiga.
export function cancelar() {
  const d = estado.pendente;
  if (!d) return false;
  if (d.refazendo) { [d.px, d.py] = d.refazendo; delete d.refazendo; }
  estado.pendente = null;
  redesenhar();
  return true;
}

// Com a seta presa, a ponta segue o mouse (depois de zoom, pan ou a vista andar sozinha).
function setaNoMouse() {
  if (!estado.pendente || !mouse) return;
  const p = V.paraFolha(v, mouse.x, mouse.y);
  Object.assign(estado.pendente, { px: p.x, py: p.y });
  desenharPendente();
}

// Tique de 30 ms: com a seta presa e o mouse a menos de 28 px da borda, a vista anda para aquele lado.
function andarNaBorda() {
  if (!estado.pendente || !mouse || gesto?.tipo === "pan") return;
  const { w: aw, h: ah } = tamanhoArea();
  const dx = V.passoBorda(mouse.x, aw), dy = V.passoBorda(mouse.y, ah);
  if (!dx && !dy) return;
  deslocar(-dx, -dy);
  setaNoMouse();
}

// ---------------------------------------------------------------- fantasma e hit-test

// Hit-test do programa (Visor.achar), até a Tarefa 3 trocar pelo de baloes.js: do último para o primeiro, ponta antes
// do centro.
function acharSimples(p, tol) {
  for (let i = estado.baloes.length - 1; i >= 0; i--) {
    const d = estado.baloes[i];
    if (d.pag !== mostrada || d === estado.pendente) continue;
    if (d.px != null && Math.hypot(p.x - d.px, p.y - d.py) <= tol) return { d, parte: "ponta" };
    if (Math.hypot(p.x - d.x, p.y - d.y) <= ganchos.estiloDe(d).diametro * MM / 2 + tol / 2) return { d, parte: "centro" };
  }
  return null;
}

export const tolerancia = () => TOL_PX / v.s;   // 8 px de tela, em pt
export const achar = p => ganchos.achar?.(p, tolerancia()) ?? null;

// Mostra o balão que seria posto no mouse (opacidade 0,35) ou esconde: com pendente, com botão apertado, mouse fora
// ou sobre um balão ou ponta. Chamar também quando o próximo nº muda.
export function atualizarFantasma() {
  camadaFantasma.replaceChildren();
  if (!temDesenho() || mostrada < 0 || estado.pendente || gesto || !mouse) return;
  const p = V.paraFolha(v, mouse.x, mouse.y);
  if (achar(p)) return;
  desenharBalao({ n: estado.proximo, pag: mostrada, x: p.x, y: p.y, px: null, py: null }, camadaFantasma);
}

// Cursor: mão no pan (ou com Espaço), mover sobre o centro de um balão, cruz no resto.
function cursor(p) {
  if (gesto?.tipo === "pan") area.style.cursor = "grabbing";
  else if (espaco) area.style.cursor = "grab";
  else if (!estado.pendente && !gesto && p && achar(p)?.parte === "centro") area.style.cursor = "move";
  else area.style.cursor = "crosshair";
}

// ---------------------------------------------------------------- mouse

const telaDe = ev => { const r = area.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
const noNavegador = ev => !!ev.target.closest?.(".navegador");

function aoApertar(ev) {
  if (!temDesenho() || mostrada < 0 || noNavegador(ev)) return;
  area.focus({ preventScroll: true });
  const tela = telaDe(ev), p = V.paraFolha(v, tela.x, tela.y);
  mouse = tela;
  fixouAgora = false;
  if (ev.button === 1 || (ev.button === 0 && espaco)) {
    if (ev.button === 1 && performance.now() - ultimoMeio < 400) { ultimoMeio = 0; ajustar(); return; } // duplo clique do meio
    if (ev.button === 1) ultimoMeio = performance.now();
    gesto = { tipo: "pan", ultimo: tela, botao: ev.button };
    area.setPointerCapture(ev.pointerId);
    atualizarFantasma();
    cursor();
    return;
  }
  if (ev.button === 2) {
    if (estado.pendente) { cancelar(); gesto = { tipo: "nada", botao: 2 }; return; }
    gesto = { tipo: "direito", botao: 2, inicio: p, tela, arrastou: false };
    return;
  }
  if (ev.button !== 0) return;
  area.setPointerCapture(ev.pointerId);
  if (estado.pendente) { fixarSeta(p); fixouAgora = true; return; }   // 2º clique: vale qualquer clique esquerdo
  const somar = ev.ctrlKey || ev.shiftKey || ev.metaKey;
  const base = { inicio: p, tela, somar, arrastou: false, botao: 0 };
  gesto = ganchos.aoClicar?.(p, ev) ? { tipo: "gancho", vazio: false, ...base } : { tipo: "vazio", vazio: true, ...base };
  atualizarFantasma();
}

function aoMover(ev) {
  dentro = true;
  if (!temDesenho() || mostrada < 0) return;
  const tela = telaDe(ev);
  mouse = noNavegador(ev) && !gesto ? null : tela;
  const p = V.paraFolha(v, tela.x, tela.y);
  if (gesto?.tipo === "pan") {
    deslocar(tela.x - gesto.ultimo.x, tela.y - gesto.ultimo.y);
    gesto.ultimo = tela;
    return;
  }
  if (gesto && "arrastou" in gesto && !gesto.arrastou &&
      Math.abs(tela.x - gesto.tela.x) + Math.abs(tela.y - gesto.tela.y) > ARRASTO_MIN) gesto.arrastou = true;
  if (estado.pendente) {
    Object.assign(estado.pendente, { px: p.x, py: p.y });
    desenharPendente();
    cursor();
    return;
  }
  if (gesto?.tipo === "gancho" || (gesto?.tipo === "vazio" && gesto.arrastou)) {
    ganchos.aoArrastar?.(p, ev, gesto);
    return;
  }
  if (gesto) return;
  atualizarFantasma();
  cursor(p);
}

function aoSoltar(ev) {
  const g = gesto;
  if (!g || ev.button !== g.botao) return;
  gesto = null;
  if (area.hasPointerCapture?.(ev.pointerId)) area.releasePointerCapture(ev.pointerId);
  const tela = telaDe(ev), p = V.paraFolha(v, tela.x, tela.y);
  if (g.tipo === "direito") {
    if (!g.arrastou) ganchos.aoBotaoDireito?.(p, ev);
  } else if (g.tipo === "gancho" || (g.tipo === "vazio" && g.arrastou)) {
    ganchos.aoSoltar?.(p, ev, g);
  } else if (g.tipo === "vazio" && !g.somar) {
    porBalao(g.inicio);                // clique simples no vazio: 1º clique do balão
  }
  atualizarFantasma();
  cursor(p);
}

function aoDuploClique(ev) {
  if (!temDesenho() || mostrada < 0 || ev.button !== 0 || noNavegador(ev)) return;
  if (estado.pendente || fixouAgora) return;    // o 2º clique da seta já foi tratado no pointerdown
  ganchos.aoDuploClique?.(paraFolha(ev), ev);
}

function aoRodar(ev) {
  if (!temDesenho() || mostrada < 0) return;
  ev.preventDefault();                          // sem o zoom da página (Ctrl+roda) nem rolagem
  if (noNavegador(ev)) return;                  // o navegador trata a roda dele
  zoom(V.fatorRoda(ev.deltaY, ev.deltaMode), telaDe(ev));
}

function aoSair() {
  dentro = false;
  if (gesto) return;                            // arrastando com o botão preso: continua valendo
  mouse = null;
  atualizarFantasma();
}

// Espaço segurado: pan com o botão esquerdo (cursor mão aberta).
function aoTecla(ev) {
  if (ev.key !== " " || emCampo(ev.target) || !temDesenho()) return;
  if (ev.type === "keydown") {
    if (!mouse && document.activeElement !== area) return;
    ev.preventDefault();
    if (ev.repeat) return;
    espaco = true;
  } else {
    if (!espaco) return;
    espaco = false;
  }
  cursor();
}

// ---------------------------------------------------------------- ações e montagem

function registrarAcoes() {
  const pagina = () => estado.pagina, n = () => estado.folhas.length;
  A("mais", { texto: T("Ampliar"), icone: "magnify-plus-outline", atalho: ["Ctrl+=", "Ctrl++", "Ctrl+Shift++"], repete: true,
    ativo: temDesenho, faz: () => zoom(1.25) });
  A("menos", { texto: T("Reduzir"), icone: "magnify-minus-outline", atalho: ["Ctrl+-", "Ctrl+Shift+_"], repete: true,
    ativo: temDesenho, faz: () => zoom(0.8) });
  A("ajustar", { texto: T("Folha inteira"), icone: "fit-to-page-outline", atalho: "F", dica: T("Mostra a folha inteira"),
    ativo: temDesenho, faz: ajustar });
  A("real", { texto: T("100 %"), icone: "magnify", atalho: "1", dica: T("Tamanho real da folha"), ativo: temDesenho, faz: tamanhoReal });
  A("anterior", { texto: T("Anterior"), icone: "chevron-left", atalho: "PageUp", dica: T("Folha anterior"),
    ativo: () => temDesenho() && pagina() > 0, faz: () => irPara(pagina() - 1) });
  A("seguinte", { texto: T("Próxima"), icone: "chevron-right", atalho: "PageDown", dica: T("Próxima folha"),
    ativo: () => temDesenho() && pagina() < n() - 1, faz: () => irPara(pagina() + 1) });
  A("cheia", { texto: T("Tela cheia"), icone: "fullscreen", atalho: "F11", dica: T("Tela cheia"),
    ativo: () => !!document.documentElement.requestFullscreen, marcado: () => !!document.fullscreenElement, faz: telaCheia });
}

export function telaCheia() {
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  else document.documentElement.requestFullscreen?.().catch(e => console.warn("tela cheia recusada:", e));
}

// Monta o visor na área (#area) e liga mouse, roda, teclado e o tique da seta presa. Uma vez, no arranque.
export function montarVisor() {
  area = $("area");
  folha = $("folha");
  imagem = $("imagem");
  svg = $("baloes");
  area.tabIndex = -1;
  moldura = el("div", { class: "moldura", "aria-hidden": "true" });
  moldura.hidden = true;
  area.insertBefore(moldura, folha);
  svg.replaceChildren();
  camadaBaloes = elemento("g", { class: "camada-baloes" }, svg);
  camadaPendente = elemento("g", { class: "camada-pendente" }, svg);
  camadaFantasma = elemento("g", { class: "camada-fantasma", opacity: "0.35" }, svg);
  camadaTopo = elemento("g", { class: "camada-topo" }, svg);
  registrarAcoes();

  area.addEventListener("pointerdown", aoApertar);
  area.addEventListener("pointermove", aoMover);
  area.addEventListener("pointerup", aoSoltar);
  area.addEventListener("pointercancel", () => { gesto = null; atualizarFantasma(); cursor(); });
  area.addEventListener("pointerleave", aoSair);
  area.addEventListener("pointerenter", () => { dentro = true; });
  area.addEventListener("dblclick", aoDuploClique);
  area.addEventListener("wheel", aoRodar, { passive: false });
  area.addEventListener("mousedown", ev => { if (temDesenho() && (ev.button === 1 || ev.button === 0)) ev.preventDefault(); });
  area.addEventListener("contextmenu", ev => { if (temDesenho()) ev.preventDefault(); });
  addEventListener("keydown", aoTecla);
  addEventListener("keyup", aoTecla);
  addEventListener("blur", () => { espaco = false; cursor(); });
  document.addEventListener("fullscreenchange", atualizarAcoes);
  new ResizeObserver(() => { if (temDesenho() && mostrada >= 0) aplicar(v); }).observe(area);
  setInterval(andarNaBorda, 30);
  ouvir("mudou", atualizarFantasma);
}

// textos novos: nenhum (todos do baloneamento.py)
