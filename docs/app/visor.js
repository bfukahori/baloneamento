// Visor: a folha (imagem + SVG em pontos do PDF) dentro da área, com zoom e pan por transform (sem a rolagem do
// navegador), o mouse, o fantasma do próximo balão e a seta presa que anda na borda. Como a classe Visor do programa.
// Seleção, arrasto e laço ficam aqui (pelos ganchos aoClicar/aoArrastar/aoSoltar); os menus e o duplo clique, no app.js.
// As zonas são desenhadas por baixo dos balões e criadas aqui (botão direito arrastando, ou o esquerdo com Nova zona).
import { chamar, girar as girarMotor } from "./motor.js";
import { contorno, MM } from "./geometria.js";
import { estado, darId, avisar, ouvir, temDesenho, selecionar, alternar, selecionados, mudou, receberCota } from "./estado.js";
import { achar as acharBalao, dentroDoLaco, moverBaloes, rotulo, efetivo } from "./baloes.js";
import { svgEl as elemento, desenharBalao as desenharCom, desenharZona } from "./desenho.js";
import { ZONA, novoBalao, criarZona, girarFolha, somarGiro } from "./zonas.js";
import { A, agendarAcoes, emCampo } from "./acoes.js";
import { aguarde, pronto, el, mensagem } from "./ui.js";
import { atualizarSituacao, mostrarMensagem } from "./situacao.js";
import * as V from "./vista.js";
import { T } from "./textos.js";
import { op } from "./opcoes.js";

const $ = id => document.getElementById(id);
const ESPERA_AGUARDE = 300;    // ms: trocar de folha (ou girar) só mostra o Aguarde se demorar mais que isto
const ARRASTO_MIN = 6;         // px (distância Manhattan na tela): menos que isto é clique, não arrasto
const TOL_PX = 8;              // px de tela da tolerância do hit-test

let area, folha, imagem, svg, moldura;
let v = { s: 1, tx: 0, ty: 0 };           // vista atual (vista.js)
let mostrada = -1;                         // folha que está na tela (-1 = nenhuma)
let destino = -1;                          // folha pedida (a que está carregando, ou a mostrada); -1 = nenhuma
let carga = 0;                             // conta as trocas de folha: a mais nova ganha
let geracao = 0;                           // conta os desenhos (limparFolhas): imagem de desenho velho é jogada fora
const pedidos = new Map();                 // "folha@graus" → Promise da URL da imagem (cada uma é renderizada uma vez)
const imagens = new Map();                 // "folha@graus" → URL de objeto da imagem já pronta
let rotMotor = {};                         // rotação que o motor tem (ou vai ter: o pedido já foi), {folha: graus}
let urlMostrada = null;                    // URL da imagem que está na tela
let girando = false;                       // giro andando: o mouse na folha e a troca de folha esperam
let refazendo = null;                      // Refazer seta: [px, py] da ponta antiga do pendente (null = balão novo)
let mouse = null;                          // posição do mouse na área (px), ou null fora dela (ou sobre o navegador)
let dentro = false;                        // o mouse está sobre a área (navegador incluído)
let gesto = null;                          // botão apertado: {tipo: "pan"|"vazio"|"gancho", ...}
let espaco = false;                        // Espaço segurado: botão esquerdo faz pan
let ultimoMeio = 0;                        // hora do último clique do meio (duplo clique do meio = Folha inteira)
let fixouAgora = false;                    // o último clique fixou a seta (o dblclick que vem atrás não muda o número)

// <g> onde as zonas e os balões são desenhados (o laço e a zona sendo desenhada vão em camadaTopo).
export let camadaZonas = null, camadaBaloes = null, camadaPendente = null, camadaFantasma = null, camadaTopo = null;

/* Ganchos que a Tarefa 3 (e as seguintes) preenchem. p = ponto da folha {x, y} em pt; ev = o PointerEvent.
   - aoClicar(p, ev) → bool: botão esquerdo sem balão pendente. true = o gancho cuida do gesto: os movimentos vão para
     aoArrastar e o soltar para aoSoltar. false (ou sem gancho) = clique no vazio: soltar sem arrastar põe o balão;
     arrastar mais de 6 px chama aoArrastar(p, ev, gesto) com gesto.vazio = true (laço) e depois aoSoltar.
   - aoArrastar(p, ev, gesto), aoSoltar(p, ev, gesto): gesto = {inicio: p0, tela: {x, y}, somar: Ctrl ou Shift,
     vazio: bool, arrastou: bool}.
   - aoBotaoDireito(p, ev): soltou o botão direito sem arrastar e sem balão pendente (menus).
   - aoDuploClique(p, ev) → bool: duplo clique esquerdo sem pendente (mudar o número). true = tratou.
   - achar(p, tol) → {d, parte: "ponta"|"centro"} | null: hit-test (fantasma e cursor). tol em pt.
   - estiloDe(d) → estilo usado no desenho do balão: o efetivo (o do desenho com o próprio do balão por cima).
   - enfeitar(d, g, grupo): depois de desenhar o balão d (g = geometria) no <g> grupo (destaque da seleção).
   aoClicar, aoArrastar, aoSoltar, achar e enfeitar já vêm preenchidos aqui (seleção, arrasto, laço, destaque);
   aoBotaoDireito e aoDuploClique, o app.js preenche (menus e Mudar nº). */
export const ganchos = {
  aoClicar: clicarNoBalao, aoArrastar: arrastar, aoSoltar: soltarArrasto, aoBotaoDireito: null, aoDuploClique: null,
  achar: (p, tol) => acharBalao(itensDaFolha(), p, tol, ganchos.estiloDe), estiloDe: d => efetivo(d, estado.estilo),
  enfeitar: enfeitarSelecao,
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
export const imagemDaFolha = () => urlMostrada;                    // URL da imagem mostrada (o navegador usa)
const dimensoes = () => estado.folhas[mostrada] ?? estado.folhas[estado.pagina] ?? [1, 1];

// Ponto da folha (pt) sob o evento do mouse.
export function paraFolha(ev) {
  const r = area.getBoundingClientRect();
  return V.paraFolha(v, ev.clientX - r.left, ev.clientY - r.top);
}

// Aplica a vista (presa à cena, como as barras de rolagem do programa), move a folha e avisa "vista".
function aplicar(nova) {
  const [w, h] = dimensoes(), { w: aw, h: ah } = tamanhoArea(), s0 = v.s;
  v = V.limitarVista(nova, w, h, aw, ah);
  const mudouEscala = v.s !== s0;
  folha.style.transform = `translate(${v.tx}px, ${v.ty}px) scale(${v.s})`;
  Object.assign(moldura.style, { left: `${v.tx - 1}px`, top: `${v.ty - 1}px`, width: `${w * v.s + 2}px`, height: `${h * v.s + 2}px` });
  estado.zoom = temDesenho() ? V.zoomPorCento(v.s) : null;
  if (mudouEscala) { atualizarEnfeites(); desenharZonas(); }   // o destaque e a linha da zona têm medidas em px de tela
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

// URL da imagem da folha i: um pedido só por folha e rotação (dois PgDn depressa não renderizam a folha duas vezes; o
// desfazer de um giro reaproveita a imagem de antes). A chave leva os graus que o motor terá quando o pedido chegar
// lá (os pedidos andam em ordem). Se o desenho mudou enquanto a folha renderizava, a URL nem é criada e a Promise falha.
function urlDaFolha(i, [w, h] = estado.folhas[i]) {
  const chave = `${i}@${rotMotor[i] ?? 0}`;
  if (!pedidos.has(chave)) {
    const minha = geracao;
    const pedido = chamar("folha_png", i, V.escalaImagem(w, h)).then(png => {
      if (minha !== geracao) throw new Error("desenho trocado");
      const url = URL.createObjectURL(new Blob([png], { type: "image/png" }));
      imagens.set(chave, url);
      return url;
    });
    pedido.catch(() => { if (pedidos.get(chave) === pedido) pedidos.delete(chave); });   // falhou: o próximo tenta de novo
    pedidos.set(chave, pedido);
  }
  return pedidos.get(chave);
}

// Esquece as imagens das folhas (desenho novo ou fechado) e volta à tela inicial.
export function limparFolhas() {
  for (const url of imagens.values()) URL.revokeObjectURL(url);
  imagens.clear();
  pedidos.clear();
  geracao++;
  rotMotor = {};                               // o motor abre o desenho sem giro
  urlMostrada = null;
  girando = false;
  mostrada = destino = -1;
  carga++;
  gesto = null;
  refazendo = null;
  imagem.removeAttribute("src");
  folha.hidden = moldura.hidden = true;
  $("inicio").hidden = temDesenho();
  for (const g of [camadaZonas, camadaBaloes, camadaPendente, camadaFantasma, camadaTopo]) g.replaceChildren();
  grupos.clear();
  arrasto = laco = null;
  estado.zoom = null;
  atualizarCombo();
}

// Mostra a folha i (0 = a 1ª) em Folha inteira. Cancela o balão pendente. Devolve uma Promise.
// Pedir a folha que já está carregando não faz nada; pedir a mostrada enquanto outra carrega desiste da outra.
export async function irPara(i) {
  if (girando) return atualizarCombo();         // a folha girando fica na tela até o giro acabar
  if (!temDesenho() || !(i >= 0 && i < estado.folhas.length) || i === destino) return;
  cancelar();
  const minha = ++carga;
  destino = i;
  if (i === mostrada) {                          // voltou à folha da tela antes da outra chegar
    atualizarCombo();
    agendarAcoes();
    return;
  }
  agendarAcoes();                              // Anterior/Próxima já contam da folha pedida
  const acabar = aguardeDepois(T("Carregando a folha {n}…", { n: i + 1 }));
  let nova;
  try {
    try {
      nova = await imagemPronta(await urlDaFolha(i));
    } catch (e) {
      if (minha !== carga) return;               // outra troca (ou outro desenho) já tomou o lugar
      destino = mostrada;
      throw e;
    }
  } finally {
    acabar();
  }
  if (minha !== carga) return;
  mostrarFolha(i, nova);
}

// Aguarde das trocas de folha e dos giros, mostrado se passar de 0,3 s. Devolve acabar(): só quem mostrou o Aguarde
// por último o esconde (uma troca de folha desistida não apaga o "Girando a folha…" que veio depois dela).
let donoAguarde = null;
function aguardeDepois(texto) {
  const marca = {};
  const timer = setTimeout(() => { donoAguarde = marca; aguarde(texto); }, ESPERA_AGUARDE);
  return () => {
    clearTimeout(timer);
    if (donoAguarde !== marca) return;
    donoAguarde = null;
    pronto();
  };
}

// <img> com a imagem url já decodificada, fora da tela (url null = vazio). Trocar o elemento inteiro põe a imagem nova
// no mesmo quadro dos balões; trocar só o src deixaria a velha na tela até a nova carregar.
async function imagemPronta(url) {
  const nova = el("img", { id: "imagem", alt: "", draggable: "false" });
  if (url) {
    nova.src = url;
    await nova.decode().catch(() => {});
  }
  return nova;
}

// Põe na tela a folha i com a imagem nova (imagemPronta) em Folha inteira, redesenha e avisa "folha".
function mostrarFolha(i, nova) {
  imagem.replaceWith(nova);
  imagem = nova;
  urlMostrada = nova.getAttribute("src");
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

// ---------------------------------------------------------------- girar

// Giros e desfazer/refazer em ordem: o que chega durante um giro espera ele acabar (a imagem da folha e os balões
// nunca se desencontram). Sem giro andando, f roda na hora.
let fila = Promise.resolve(), naFila = 0;
export function emOrdem(f) {
  const r = naFila ? fila.then(f) : f();
  if (!(r instanceof Promise)) return;
  naFila++;
  fila = r.catch(e => console.error(e)).finally(() => naFila--);
}

/* Gira as folhas no motor (rot = {folha: graus}, a partir do original) e mostra de novo a folha da tela. A imagem
   nova é carregada antes; aplicar() (que gira os balões, ou volta a foto do desfazer) e a troca da imagem vêm no mesmo
   passo, então os balões nunca ficam girados sobre a imagem velha. Cancela o balão pendente; a vista volta à folha
   inteira, como o ir_para do programa. Aguarde "Girando a folha…" se passar de 0,3 s; se o motor falhar, nada muda. */
export async function girarFolhas(rot, aplicar) {
  cancelar();
  largarGesto();
  const minha = geracao, i = mostrada >= 0 ? mostrada : estado.pagina;
  const acabar = aguardeDepois(T("Girando a folha…"));
  girando = true;
  carga++;                                       // uma troca de folha que ainda carregava desiste
  destino = i;
  rotMotor = { ...rot };
  try {
    let folhas;
    try {
      folhas = await girarMotor(rot);
    } catch (e) {                                // o motor volta ao giro de antes (a imagem e os balões não mudaram)
      if (minha === geracao) {
        rotMotor = { ...estado.rotacao };
        girarMotor(estado.rotacao).catch(() => {});
      }
      throw e;
    }
    let nova, falha = null;
    try {
      nova = await imagemPronta(await urlDaFolha(i, folhas[i]));
    } catch (e) {
      falha = e;
      nova = await imagemPronta(null);           // a imagem não veio: a folha fica sem a velha por baixo
    }
    if (minha !== geracao) return;               // outro desenho (ou fechou) enquanto girava
    estado.folhas = folhas;                      // daqui em diante, tudo no mesmo passo
    aplicar();
    mostrarFolha(i, nova);
    if (falha) throw falha;
  } catch (e) {
    if (minha !== geracao) return;
    acabar();
    await mensagem(T("Mapeamento"), T("Não consegui girar a folha:") + "\n" + e.message);
  } finally {
    acabar();
    if (minha === geracao) girando = false;
  }
}

// Desenho reaberto com folhas giradas (projeto guardado): o motor gira antes da 1ª folha aparecer (chamar depois do
// limparFolhas). Devolve as folhas já giradas, [[largura, altura], ...].
export function girarAoAbrir(rot) {
  rotMotor = { ...rot };
  return girarMotor(rot);
}

// Girar à direita (90) ou à esquerda (270) a folha da tela: os balões e as zonas dela giram junto (no tamanho de
// antes) e continuam em pé, como o girar do programa. Entra no desfazer.
function girar(graus) {
  emOrdem(() => {
    const p = mostrada;
    if (!temDesenho() || p < 0) return;
    const [w, h] = estado.folhas[p], rot = somarGiro(estado.rotacao, p, graus);
    return girarFolhas(rot, () => {
      girarFolha(estado, p, graus, w, h);
      estado.rotacao = rot;
      mudou();
    });
  });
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

// Campo "Próximo nº" (1–9999) para a faixa (a Tarefa 6 põe no grupo Numeração). Sempre o mesmo elemento. Mudar o
// valor move o fantasma e a mensagem (não entra no histórico, como o spin do programa).
let campoProx = null;
export function campoProximo() {
  if (!campoProx) {
    campoProx = el("input", { type: "number", class: "campo-proximo", min: 1, max: 9999, step: 1, value: estado.proximo,
      "aria-label": T("Próximo nº") });
    campoProx.addEventListener("input", () => {
      const n = Math.round(Number(campoProx.value));
      if (!(n >= 1 && n <= 9999)) return;   // vazio ou fora da faixa: espera terminar de digitar
      estado.proximo = n;
      atualizarFantasma();
      atualizarSituacao();
    });
    campoProx.addEventListener("change", () => atualizarCampoProximo(true));   // ao sair do campo, mostra o valor que vale
    campoProx.addEventListener("keydown", ev => { if (ev.key === "Enter" || ev.key === "Escape") area?.focus({ preventScroll: true }); });
    atualizarCampoProximo();
  }
  return campoProx;
}

function atualizarCampoProximo(forcar = false) {
  if (!campoProx) return;
  if (String(campoProx.value) !== String(estado.proximo) && (forcar || document.activeElement !== campoProx)) campoProx.value = estado.proximo;
  campoProx.disabled = !temDesenho();
}

function atualizarCombo() {
  if (!combo) return;
  const n = estado.folhas.length;
  if (combo.options.length !== n) combo.replaceChildren(...estado.folhas.map((_, i) => el("option", { value: i }, T("{i} de {n}", { i: i + 1, n }))));
  combo.value = String(estado.pagina);
  combo.disabled = n === 0;
}

// ---------------------------------------------------------------- desenho dos balões

// Desenha o balão d num <g> novo dentro de pai, com o estilo efetivo e o rótulo (1.2 na zona), como o PDF.
const desenharBalao = (d, pai) => desenharCom(d, pai, ganchos.estiloDe(d));

function desenharPendente() {
  camadaPendente.replaceChildren();
  if (estado.pendente && estado.pendente.pag === mostrada) desenharBalao(estado.pendente, camadaPendente);
}

// O balão pendente mudou (posto, cancelado, seta refeita): redesenha e atualiza os botões (Esc, Refazer seta).
function pendenteMudou() {
  redesenhar();
  agendarAcoes();
}

const grupos = new Map();   // id do balão → {d, g, grupo} desenhado na folha mostrada

// Balões da folha mostrada, sem o pendente (o hit-test e o laço usam).
export const itensDaFolha = () => estado.baloes.filter(d => d.pag === mostrada && d !== estado.pendente);

// Zonas da folha mostrada, por baixo dos balões, com o estilo das Configurações (ZONA).
function desenharZonas() {
  camadaZonas.replaceChildren();
  for (const z of estado.zonas) if (z.pag === mostrada) desenharZona(z, camadaZonas, ZONA, 1 / v.s);
}

// Redesenha as zonas e os balões da folha mostrada, o pendente e o fantasma; atualiza a barra, os botões e o Próximo nº.
export function redesenhar() {
  desenharZonas();
  camadaBaloes.replaceChildren();
  grupos.clear();
  for (const d of itensDaFolha()) {
    const { g, grupo } = desenharBalao(d, camadaBaloes);
    grupos.set(d.id, { d, g, grupo });
    ganchos.enfeitar?.(d, g, grupo);
  }
  desenharPendente();
  atualizarFantasma();
  atualizarCampoProximo();
  atualizarSituacao();
}

// Redesenha só os balões dados, no mesmo lugar da camada (arrasto: não refaz a folha toda a cada movimento).
function redesenharAlguns(baloes) {
  for (const d of baloes) {
    const velho = grupos.get(d.id);
    if (!velho) continue;
    const marca = document.createComment("");
    velho.grupo.replaceWith(marca);
    const { g, grupo } = desenharBalao(d, camadaBaloes);
    marca.replaceWith(grupo);
    grupos.set(d.id, { d, g, grupo });
    ganchos.enfeitar?.(d, g, grupo);
  }
}

// ---------------------------------------------------------------- destaque da seleção (visual A)

// Selecionado: contorno da forma 3 px de tela maior, traço de 2 px em destaque, atrás do balão; círculo de 4 px na
// ponta (traço 1,5 px, preenchimento destaque com alfa 60). Sem brilho em camadas.
function enfeitarSelecao(d, g, grupo) {
  for (const e of grupo.querySelectorAll(".enfeite")) e.remove();
  if (!estado.sel.has(d.id)) return;
  const px = 1 / v.s, extra = 3 * px;
  const pts = g.pts ? contorno(ganchos.estiloDe(d).forma, g.c[0], g.c[1], g.r + extra) : null;
  const forma = pts
    ? elemento("polygon", { points: pts.map(p => p.join(",")).join(" "), "stroke-linejoin": "round" }, grupo)
    : elemento("circle", { cx: g.c[0], cy: g.c[1], r: g.r + extra }, grupo);
  forma.setAttribute("class", "enfeite sel-contorno");
  forma.setAttribute("stroke-width", 2 * px);
  grupo.prepend(forma);
  if (d.px != null) elemento("circle", { class: "enfeite sel-ponta", cx: d.px, cy: d.py, r: 4 * px, "stroke-width": 1.5 * px }, grupo);
}

// Depois do zoom: o destaque refeito com as medidas novas (só os selecionados da folha).
function atualizarEnfeites() {
  for (const { d, g, grupo } of grupos.values()) if (estado.sel.has(d.id)) enfeitarSelecao(d, g, grupo);
}

// ---------------------------------------------------------------- balão pendente (2 cliques)

// 1º clique no vazio: o balão nasce com a seta presa no mouse (com zonas, o próximo da zona; fora delas, não entra).
export function porBalao(p) {
  if (estado.sel.size) selecionar([]);
  const d = novoBalao(estado, p.x, p.y, mostrada);
  if (!d) {
    mostrarMensagem(T("Esse ponto está fora das zonas: clique dentro de uma zona ou crie outra com o botão direito, arrastando."));
    return;
  }
  estado.pendente = d;
  setaNoMouse();
  pendenteMudou();
}

// 2º clique: a ponta fica no ponto p. Balão novo: entra na lista com o tipo padrão, o próximo nº vira n + 1 (sem
// zona) e a cota é lida depois (se as Configurações mandam, no raio delas), entrando também nos passos já guardados do
// histórico (mesmo se o balão já foi desfeito ou excluído: o Refazer o traz com ela). Seta refeita: só grava.
export function fixarSeta(p) {
  const d = estado.pendente;
  if (!d) return;
  Object.assign(d, { px: p.x, py: p.y });
  estado.pendente = null;
  if (refazendo) {
    refazendo = null;
    mudou();
    return;
  }
  darId(d);
  if (op("tipo_padrao") !== "Dimensional") d.tipo = op("tipo_padrao");
  estado.baloes.push(d);
  if (!d.zona) estado.proximo = d.n + 1;
  mudou();
  if (!op("ler_cota")) return;
  chamar("ler_cota", d.pag, d.px, d.py, op("raio_cota") * MM)
    .then(c => {
      if (!c) return;
      const atual = receberCota(d.id, c);    // depois de desfazer/refazer o objeto é outro; excluído = null
      if (!atual) return;
      avisar("mudou");
      mostrarMensagem(T("Balão {n}: cota lida do desenho → {cota}  (confira na tabela de cotas)", { n: rotulo(atual), cota: c }));
    })
    .catch(e => console.warn("ler_cota falhou:", e));
}

// Refazer a seta (R): a ponta do balão d volta a seguir o mouse; o clique fixa, Esc ou botão direito devolvem a antiga.
export function refazerSeta(d) {
  if (!d || d.pag !== mostrada || estado.pendente) return;
  refazendo = [d.px ?? null, d.py ?? null];       // fora do balão: nenhuma foto do histórico leva a ponta antiga
  estado.pendente = d;
  setaNoMouse();
  pendenteMudou();
}

// Cancela o balão pendente (Esc, botão direito, troca de folha): o novo some; a seta refeita volta à ponta antiga.
export function cancelar() {
  const d = estado.pendente;
  if (!d) return false;
  if (refazendo) { [d.px, d.py] = refazendo; refazendo = null; }
  estado.pendente = null;
  pendenteMudou();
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

export const tolerancia = () => TOL_PX / v.s;   // 8 px de tela, em pt
export const achar = p => ganchos.achar?.(p, tolerancia()) ?? null;

// Mostra o balão que seria posto no mouse (opacidade 0,35) ou esconde: com pendente, com botão apertado, mouse fora,
// sobre um balão ou ponta, ou fora das zonas. Chamar também quando o próximo nº muda.
export function atualizarFantasma() {
  camadaFantasma.replaceChildren();
  if (!temDesenho() || mostrada < 0 || estado.pendente || gesto || !mouse) return;
  const p = V.paraFolha(v, mouse.x, mouse.y);
  if (achar(p)) return;
  const d = novoBalao(estado, p.x, p.y, mostrada);
  if (d) desenharBalao({ ...d, px: null, py: null }, camadaFantasma);
}

// Cursor: mão no pan (ou com Espaço), mover sobre o centro de um balão (e arrastando o centro), cruz no resto.
function cursor(p) {
  if (gesto?.tipo === "pan") area.style.cursor = "grabbing";
  else if (espaco) area.style.cursor = "grab";
  else if (arrasto?.chave === "x") area.style.cursor = "move";
  else if (!estado.pendente && !gesto && p && achar(p)?.parte === "centro") area.style.cursor = "move";
  else area.style.cursor = "crosshair";
}

// ---------------------------------------------------------------- seleção, arrasto e laço (como o Visor do programa)

let arrasto = null;   // {p0, chave: "x"|"px", orig: [[d, x, y]], moveu}
let laco = null;      // {inicio, somar, ret}

// Botão esquerdo sem pendente. Sobre um balão: Ctrl/Shift liga ou desliga na seleção; clique no centro seleciona (se
// ainda não estava) e arrasta todos os selecionados da folha; clique na ponta seleciona só ele e arrasta só a ponta.
// No vazio devolve false: o visor decide entre pôr balão (soltar sem arrastar) e laço (arrastar).
function clicarNoBalao(p, ev) {
  const h = achar(p);
  if (!h) return false;
  if (ev.ctrlKey || ev.shiftKey || ev.metaKey) {
    alternar(h.d);
    return true;
  }
  if (!estado.sel.has(h.d.id) || h.parte === "ponta") selecionar([h.d]);
  const alvos = h.parte === "ponta" ? [h.d] : selecionados().filter(d => d.pag === mostrada);
  const chave = h.parte === "ponta" ? "px" : "x", chave2 = chave === "x" ? "y" : "py";
  arrasto = { p0: p, chave, chave2, orig: alvos.map(d => [d, d[chave], d[chave2]]), moveu: false };
  cursor();
  return true;
}

function arrastar(p, ev, g) {
  if (g.vazio) {
    if (!laco) {
      if (!g.somar) selecionar([]);
      laco = { inicio: g.inicio, somar: g.somar, ret: elemento("rect", { class: "laco" }, camadaTopo) };
    }
    const px = 1 / v.s, a = laco.inicio;
    Object.entries({ x: Math.min(a.x, p.x), y: Math.min(a.y, p.y), width: Math.abs(p.x - a.x), height: Math.abs(p.y - a.y),
      "stroke-width": px, "stroke-dasharray": `${4 * px} ${3 * px}` }).forEach(([k, val]) => laco.ret.setAttribute(k, val));
    return;
  }
  if (!arrasto) return;
  const dx = p.x - arrasto.p0.x, dy = p.y - arrasto.p0.y;
  for (const [d, ox, oy] of arrasto.orig) { d[arrasto.chave] = ox + dx; d[arrasto.chave2] = oy + dy; }
  arrasto.moveu = true;
  redesenharAlguns(arrasto.orig.map(o => o[0]));
}

function soltarArrasto(p, ev, g) {
  if (g?.vazio && laco) {
    const { inicio, somar, ret } = laco;
    laco = null;
    ret.remove();
    const dentro = dentroDoLaco(itensDaFolha(), inicio, p);
    if (dentro.length || !somar) selecionar(dentro, somar);
    return;
  }
  const a = arrasto;
  arrasto = null;
  if (a?.moveu) mudou();          // 1 passo no histórico por arrasto; sem movimento, nenhum
}

// Gesto interrompido (o navegador tomou o ponteiro): o laço some; o arrasto feito até ali fica e vale como passo.
function cancelarGesto() {
  if (laco) { laco.ret.remove(); laco = null; }
  soltarArrasto();
}

// ---------------------------------------------------------------- zonas: Nova zona e o retângulo arrastado

// Nova zona (Z): ligada, o botão esquerdo arrastando desenha a zona; ligar cancela o balão pendente (modo_zona).
// Desligar no meio do arrasto (Esc) desiste da zona: o retângulo some e o soltar não cria nada.
export function modoZona(ligado = !estado.modoZona) {
  estado.modoZona = ligado;
  if (!ligado && gesto?.tipo === "zona") {
    gesto.caixa?.remove();
    gesto = { tipo: "nada", botao: gesto.botao };
  }
  if (!ligado || !cancelar()) atualizarSituacao();
  agendarAcoes();
}

// Retângulo da zona sendo desenhada (gesto "zona", ou "direito" no vazio, que arrastou): traço de 1 px tracejado e
// fundo com alfa 25, na cor das zonas, como a caixa do programa.
function caixaZona(g, p) {
  if (!g.caixa) g.caixa = elemento("rect", { class: "caixa-zona", fill: ZONA.cor, "fill-opacity": 25 / 255, stroke: ZONA.cor }, camadaTopo);
  const px = 1 / v.s, a = g.inicio;
  Object.entries({ x: Math.min(a.x, p.x), y: Math.min(a.y, p.y), width: Math.abs(p.x - a.x), height: Math.abs(p.y - a.y),
    "stroke-width": px, "stroke-dasharray": `${4 * px} ${2 * px}` }).forEach(([k, val]) => g.caixa.setAttribute(k, val));
}

// Soltou o botão com o retângulo na tela: a parte dentro da folha vira zona (se tiver mais de 5 pt de cada lado), o
// Nova zona desliga e a barra mostra a mensagem do criar_zona. Entra no desfazer.
function terminarZona(g, p) {
  g.caixa.remove();
  const [w, h] = dimensoes(), a = g.inicio;
  const x0 = Math.max(0, Math.min(a.x, p.x)), y0 = Math.max(0, Math.min(a.y, p.y));
  const x1 = Math.min(w, Math.max(a.x, p.x)), y1 = Math.min(h, Math.max(a.y, p.y));
  if (x1 - x0 <= 5 || y1 - y0 <= 5) return;
  estado.modoZona = false;
  const n = criarZona(estado, mostrada, [x0, y0, x1, y1]);
  mudou();
  agendarAcoes();
  mostrarMensagem(T("Zona {n} criada: os balões dentro dela serão {n}.1, {n}.2…", { n }));
}

// Desfazer/Refazer no meio de um arrasto ou laço: o gesto acaba ali, sem passo (o desenho vem do histórico e os
// balões arrastados nem são mais os da lista). O botão segue preso até soltar, sem fazer nada. O pan continua.
export function largarGesto() {
  if (laco) { laco.ret.remove(); laco = null; }
  gesto?.caixa?.remove();
  arrasto = null;
  if (gesto && gesto.tipo !== "pan") gesto = { tipo: "nada", botao: gesto.botao };
  cursor();
}

// ---------------------------------------------------------------- mouse

const telaDe = ev => { const r = area.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
const noNavegador = ev => !!ev.target.closest?.(".navegador");

function aoApertar(ev) {
  if (!temDesenho() || mostrada < 0 || girando || noNavegador(ev)) return;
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
    area.setPointerCapture(ev.pointerId);         // soltar fora da área também fecha o gesto
    if (estado.pendente) { cancelar(); gesto = { tipo: "nada", botao: 2 }; return; }
    // no vazio, arrastar cria zona; sobre um balão, não (o soltar abre o menu do balão)
    gesto = { tipo: "direito", botao: 2, inicio: p, tela, arrastou: false, noBalao: !!achar(p) };
    return;
  }
  if (ev.button !== 0) return;
  area.setPointerCapture(ev.pointerId);
  if (estado.modoZona && !estado.pendente) {      // Nova zona ligada: arrastar desenha a zona
    gesto = { tipo: "zona", botao: 0, inicio: p, tela, arrastou: false };
    atualizarFantasma();
    return;
  }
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
  if ((gesto?.tipo === "zona" || (gesto?.tipo === "direito" && !gesto.noBalao)) && gesto.arrastou) {
    caixaZona(gesto, p);
    return;
  }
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
  if (g.caixa) {
    terminarZona(g, p);
  } else if (g.tipo === "direito") {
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
  const pagina = () => (destino >= 0 ? destino : estado.pagina), n = () => estado.folhas.length;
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
  // Ctrl+R é do app: o teclado (acoes.js) faz o preventDefault e a página não recarrega
  A("girar_esq", { texto: T("Girar à esquerda"), curto: T("À esquerda"), icone: "rotate-left", atalho: "Ctrl+Shift+R",
    dica: T("Gira a folha 90° no sentido anti-horário (os balões giram junto)"), ativo: temDesenho, faz: () => girar(270) });
  A("girar_dir", { texto: T("Girar à direita"), curto: T("À direita"), icone: "rotate-right", atalho: "Ctrl+R",
    dica: T("Gira a folha 90° no sentido horário (os balões giram junto)"), ativo: temDesenho, faz: () => girar(90) });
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
  camadaZonas = elemento("g", { class: "camada-zonas" }, svg);
  camadaBaloes = elemento("g", { class: "camada-baloes" }, svg);
  camadaPendente = elemento("g", { class: "camada-pendente" }, svg);
  camadaFantasma = elemento("g", { class: "camada-fantasma", opacity: "0.35" }, svg);
  camadaTopo = elemento("g", { class: "camada-topo" }, svg);
  registrarAcoes();

  area.addEventListener("pointerdown", aoApertar);
  area.addEventListener("pointermove", aoMover);
  area.addEventListener("pointerup", aoSoltar);
  area.addEventListener("pointercancel", () => { gesto?.caixa?.remove(); gesto = null; cancelarGesto(); atualizarFantasma(); cursor(); });
  area.addEventListener("pointerleave", aoSair);
  area.addEventListener("pointerenter", () => { dentro = true; });
  area.addEventListener("dblclick", aoDuploClique);
  area.addEventListener("wheel", aoRodar, { passive: false });
  area.addEventListener("mousedown", ev => { if (temDesenho() && (ev.button === 1 || ev.button === 0)) ev.preventDefault(); });
  area.addEventListener("contextmenu", ev => { if (temDesenho()) ev.preventDefault(); });
  addEventListener("keydown", aoTecla);
  addEventListener("keyup", aoTecla);
  addEventListener("blur", () => { espaco = false; cursor(); });
  document.addEventListener("fullscreenchange", agendarAcoes);
  new ResizeObserver(() => { if (temDesenho() && mostrada >= 0) aplicar(v); }).observe(area);
  setInterval(andarNaBorda, 30);
  ouvir("mudou", () => { if (mostrada >= 0) redesenhar(); else atualizarCampoProximo(); });
  ouvir("selecao", () => { if (mostrada >= 0) redesenhar(); });
  ouvir("desenho", () => atualizarCampoProximo(true));
}

// Move os selecionados da folha mostrada (centro e ponta) por (dx, dy) pt: setas do teclado, marca "mover".
export function moverSelecao(dx, dy) {
  const alvos = selecionados().filter(d => d.pag === mostrada);
  if (!alvos.length) return;
  moverBaloes(alvos, dx, dy);
  mudou("mover");
}

export const folhaMostrada = () => mostrada;

// textos novos: "Não consegui girar a folha:"
