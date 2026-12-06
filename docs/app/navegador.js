// Navegador: miniatura da folha sobreposta ao canto inferior direito da área, com os balões como pontos e o retângulo
// da vista. Aparece segurando o Ctrl (180 ms, mouse na área) e some ao soltar; N fixa. Clicar ou arrastar centra a
// vista; a roda dá zoom no centro. Como a classe Navegador do programa.
import { estado, ouvir, temDesenho } from "./estado.js";
import { A, atualizarAcoes } from "./acoes.js";
import { el } from "./ui.js";
import { vista, tamanhoArea, centrar, zoom, imagemDaFolha, mouseNaArea, ganchos } from "./visor.js";
import { tamanhoNavegador, retanguloVisivel, fatorRoda } from "./vista.js";
import { T } from "./textos.js";

const NS = "http://www.w3.org/2000/svg";
const ESPERA_CTRL = 180;   // ms: Ctrl+Z, Ctrl+S… não chegam a abrir o navegador
const MARGEM = 10, TOPO = 26;

let caixa, mini, img, svg;
let fixo = false, ctrl = false, arrastando = false, espera = 0;
let medida = { larg: 1, alt: 1, k: 1 };

export const navegadorVisivel = () => !!caixa && !caixa.hidden;
export const navegadorFixo = () => fixo;

function svgEl(nome, attrs, pai) {
  const e = document.createElementNS(NS, nome);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  pai.appendChild(e);
  return e;
}

// Tamanho da miniatura pela área e pela folha; a caixa fica a 16 px do canto inferior direito (CSS).
function recalcular() {
  const f = estado.folhas[estado.pagina];
  if (!f) return;
  const { w: aw, h: ah } = tamanhoArea();
  medida = tamanhoNavegador(aw, ah, f[0], f[1]);
  Object.assign(mini.style, { width: `${medida.larg}px`, height: `${medida.alt}px` });
  svg.setAttribute("viewBox", `0 0 ${medida.larg} ${medida.alt}`);
  const url = imagemDaFolha();
  if (url && img.getAttribute("src") !== url) img.src = url;
}

// Pontos dos balões da folha (selecionados maiores e em destaque) e o retângulo da vista, com o resto escurecido.
export function atualizarNavegador() {
  if (!navegadorVisivel()) return;
  const { larg, alt, k } = medida;
  svg.replaceChildren();
  for (const d of estado.baloes) {
    if (d.pag !== estado.pagina) continue;
    const sel = estado.sel.has(d.id);
    svgEl("circle", { cx: d.x * k, cy: d.y * k, r: sel ? 3.2 : 2.4, class: sel ? "ponto-sel" : "",
      fill: sel ? "var(--destaque)" : ganchos.estiloDe(d).cor }, svg);
  }
  const { w: aw, h: ah } = tamanhoArea(), r = retanguloVisivel(vista(), aw, ah);
  const x0 = Math.max(0, r.x * k), y0 = Math.max(0, r.y * k);
  const x1 = Math.min(larg, (r.x + r.w) * k), y1 = Math.min(alt, (r.y + r.h) * k);
  if (x1 <= x0 || y1 <= y0) {                       // a vista está toda fora da folha: tudo escurecido
    svgEl("rect", { x: 0, y: 0, width: larg, height: alt, class: "nav-sombra" }, svg);
    return;
  }
  svgEl("path", { d: `M0 0H${larg}V${alt}H0Z M${x0} ${y0}V${y1}H${x1}V${y0}Z`, "fill-rule": "evenodd", class: "nav-sombra" }, svg);
  svgEl("rect", { x: x0 + 1, y: y0 + 1, width: Math.max(0, x1 - x0 - 2), height: Math.max(0, y1 - y0 - 2), class: "nav-vista" }, svg);
}

function aparecer() {
  if (!temDesenho() || !imagemDaFolha()) return;
  caixa.hidden = false;
  recalcular();
  atualizarNavegador();
}

function esconder() {
  caixa.hidden = true;
}

// Ctrl apertado ou solto (com o mouse na área): espera 180 ms para aparecer; solto, some se não está fixo.
function mudarCtrl(apertado) {
  if (apertado === ctrl) return;
  ctrl = apertado;
  clearTimeout(espera);
  if (apertado && !navegadorVisivel()) espera = setTimeout(aparecer, ESPERA_CTRL);
  else if (!apertado && !fixo && !arrastando) esconder();
}

// N: fixa ou solta. Fixo, fica sempre; solto, some se o Ctrl não está apertado.
export function fixar(valor = !fixo) {
  fixo = valor;
  if (fixo) aparecer();
  else if (!ctrl) esconder();
  atualizarAcoes();
}

// Ponto da folha sob o evento, pela miniatura.
function pontoDaFolha(ev) {
  const r = mini.getBoundingClientRect();
  return { x: (ev.clientX - r.left) / medida.k, y: (ev.clientY - r.top) / medida.k };
}

function ligarMouse() {
  caixa.addEventListener("pointerdown", ev => {
    ev.stopPropagation();
    if (ev.button !== 0) return;
    ev.preventDefault();
    arrastando = true;
    caixa.setPointerCapture(ev.pointerId);
    const p = pontoDaFolha(ev);
    centrar(p.x, p.y);
  });
  caixa.addEventListener("pointermove", ev => {
    if (!arrastando) return;
    const p = pontoDaFolha(ev);
    centrar(p.x, p.y);
  });
  const soltar = () => {
    if (!arrastando) return;
    arrastando = false;
    if (!fixo && !ctrl) esconder();
  };
  caixa.addEventListener("pointerup", soltar);
  caixa.addEventListener("pointercancel", soltar);
  caixa.addEventListener("dblclick", ev => ev.stopPropagation());
  caixa.addEventListener("contextmenu", ev => { ev.preventDefault(); ev.stopPropagation(); });
  caixa.addEventListener("wheel", ev => {           // o visor ignora a roda sobre o navegador (preventDefault lá)
    const { w, h } = tamanhoArea();
    zoom(fatorRoda(ev.deltaY, ev.deltaMode), { x: w / 2, y: h / 2 });
  });
}

function ligarTeclas() {
  addEventListener("keydown", ev => {
    if (ev.key === "Control") { if (!ev.repeat && temDesenho() && mouseNaArea()) mudarCtrl(true); }
    else clearTimeout(espera);                      // outra tecla junto (Ctrl+Z, Ctrl+S…): não abre
  });
  addEventListener("keyup", ev => { if (ev.key === "Control") mudarCtrl(false); });
  addEventListener("blur", () => mudarCtrl(false)); // perder o foco da janela solta o Ctrl
  // Ctrl apertado antes de o mouse entrar na área, ou solto fora da janela: o movimento conta
  document.getElementById("area").addEventListener("pointermove", ev => {
    if (arrastando) return;
    if (ev.ctrlKey && !ctrl && temDesenho()) mudarCtrl(true);
    else if (!ev.ctrlKey && ctrl) mudarCtrl(false);
  });
}

// Monta o navegador dentro da área e registra a ação "navegador" (N, checável). Uma vez, no arranque.
export function montarNavegador() {
  img = el("img", { alt: "", draggable: "false" });
  svg = document.createElementNS(NS, "svg");
  mini = el("div", { class: "nav-mini" }, img, svg);
  caixa = el("div", { class: "navegador", hidden: true },
    el("div", { class: "nav-topo" }, el("b", {}, T("Navegador")), el("span", {}, T("clique ou arraste · roda = zoom"))),
    mini);
  caixa.style.setProperty("--nav-margem", `${MARGEM}px`);
  caixa.style.setProperty("--nav-topo", `${TOPO}px`);
  document.getElementById("area").append(caixa);
  A("navegador", { texto: T("Navegador"), icone: "map-outline", atalho: "N",
    dica: T("Mapa da folha para ir rápido a qualquer ponto. Também aparece enquanto você segura o Ctrl"),
    ativo: temDesenho, marcado: () => fixo, faz: () => fixar(!fixo) });
  ligarMouse();
  ligarTeclas();
  ouvir("vista", atualizarNavegador);
  ouvir("mudou", atualizarNavegador);
  ouvir("selecao", atualizarNavegador);
  ouvir("folha", () => { if (navegadorVisivel()) { recalcular(); atualizarNavegador(); } });
  ouvir("desenho", () => { if (!temDesenho()) esconder(); else if (fixo) aparecer(); });
  new ResizeObserver(() => { if (navegadorVisivel()) { recalcular(); atualizarNavegador(); } }).observe(document.getElementById("area"));
}

// textos novos: nenhum (todos do baloneamento.py)
