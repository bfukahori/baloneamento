// Aba Estilo: submenu à esquerda (Balões · Setas · Zonas), prévia fixa ao lado e os controles do balão e da seta, como
// o _faixa (bloco ESTILO), aplicar, mostrar_previa, sincronizar_controles, amostra e _menu_cores do programa.
// Os controles mudam os selecionados; sem seleção, todos os balões do desenho (e os próximos). Nada vai para o
// localStorage: o padrão guardado no navegador (Configurações › Balões) só é lido ao abrir um desenho (estiloInicial,
// no config.js). A página Zonas é a exceção: muda as opções zona_* (as das Configurações), como o aplicar_zona do
// programa. Os mesmos controles servem às Configurações (controlesEstilo e controlesZonas, com outro alvo).
import { MM, ESTILO_PADRAO } from "./geometria.js";
import { estado, ouvir, mudou, selecionados, temDesenho } from "./estado.js";
import { ZONA, POSICOES_ZONA, ETIQUETAS_ZONA, idZona } from "./zonas.js";
import { gravarOp } from "./opcoes.js";
import { efetivo, estiloMostrado, aplicarEstilo, colarEstilo, restaurarEstilo, igualarTodos } from "./baloes.js";
import { A } from "./acoes.js";
import { el, grupo, campo, botao, dica, fecharMenu, direitaParaEsquerda } from "./ui.js";
import { icone } from "./icones.js";
import { svgEl as svg, desenharBalao, desenharZona } from "./desenho.js";
import { mostrarMensagem } from "./situacao.js";
import { paginaFaixa, habilitarAba } from "./faixa.js";
import { T } from "./textos.js";

export const FORMAS = ["Círculo", "Hexágono", "Losango", "Quadrado"];
export const PONTAS = ["Seta cheia", "Seta aberta", "Ponto", "Sem ponta"];
export const LINHAS = ["Contínua", "Tracejada", "Pontilhada"];
export const CORES_RAPIDAS = [["Vermelho", "#d00000"], ["Azul", "#0050ff"], ["Azul-escuro", "#00007f"], ["Preto", "#000000"],
  ["Verde", "#008a3e"], ["Laranja", "#ff7a00"], ["Magenta", "#c0007a"], ["Branco", "#ffffff"], ["Amarelo", "#ffe14d"]];
const ABA_ESTILO = 2;

// ---------------------------------------------------------------- amostra (miniatura do balão)

let recortes = 0;

/* Miniatura w×h de um balão com o estilo est, como a amostra do programa (mesma conta). papel = folha branca de cantos
   redondos atrás (cinza quando a linha é branca, senão o balão some). foco "ponta" amplia a ponta da seta (combos
   Ponta e Tipo de linha). numero = texto do balão. Devolve um <svg> de w×h px. */
export function amostra(est, w = 54, h = 30, numero = "1", { papel = false, foco = "balao" } = {}) {
  const raiz = svg("svg", { width: w, height: h, viewBox: `0 0 ${w} ${h}`, class: "amostra", "aria-hidden": "true" });
  if (papel) {
    const branco = ["#ffffff", "#fff"].includes(String(est.cor).toLowerCase());
    svg("rect", { x: 1.5, y: 1.5, width: w - 3, height: h - 3, rx: 6, fill: branco ? "#dfe5ee" : "#ffffff", stroke: "#c9d3e2",
      "stroke-width": 1 }, raiz);
  }
  if (foco === "ponta") {
    const s = (h * 0.36) / (Math.max(est.seta, 1) * MM), id = `recorte-amostra-${++recortes}`;
    svg("rect", { x: 1, y: 1, width: w - 2, height: h - 2 }, svg("clipPath", { id }, svg("defs", {}, raiz)));
    const g = svg("g", { transform: `translate(${w - 8} ${h * 0.5}) scale(${s})` }, svg("g", { "clip-path": `url(#${id})` }, raiz));
    desenharBalao({ n: numero, x: -w * 2 / s, y: 0, px: 0, py: 0 }, g, est, numero);
    return raiz;
  }
  const r = est.diametro * MM / 2 * (est.forma === "Losango" ? 1.2 : 1);
  const s = (h * 0.40) / r, cx = h * 0.5 + 2, cy = h * 0.55;
  const g = svg("g", { transform: `translate(${cx} ${cy}) scale(${s})` }, raiz);
  desenharBalao({ n: numero, x: 0, y: 0, px: (w - 5 - cx) / s, py: (5 - cy) / s }, g, est, numero);
  return raiz;
}

// Prévia da zona (amostra_zona do programa): um pedaço de folha branca w×h com a zona 1 e dois balões, a 1,6 px por pt.
export function amostraZona(ez = ZONA, w = 300, h = 120) {
  const k = 1.6;
  const raiz = svg("svg", { width: w, height: h, viewBox: `0 0 ${w} ${h}`, class: "amostra", "aria-hidden": "true" });
  svg("rect", { x: 0, y: 0, width: w, height: h, fill: "#ffffff" }, raiz);
  const g = svg("g", { transform: `scale(${k})` }, raiz);
  desenharZona({ n: 1, rect: [22, 24, w / k - 22, h / k - 12] }, g, ez, 1 / k);
  [[70, 50], [130, 52]].forEach(([cx, cy], i) => {
    const n = `${idZona(1, ez)}${ez.sep}${i + 1}`;
    desenharBalao({ n, x: cx, y: cy, px: cx + 14, py: cy + 12 }, g, ESTILO_PADRAO, n);
  });
  return raiz;
}

// Mesma amostra, mostrada menor (o combo fechado mostra a miniatura 92×50 em 46×26).
function reduzida(e, w, h) {
  e.setAttribute("width", w);
  e.setAttribute("height", h);
  return e;
}

// ---------------------------------------------------------------- aplicar e prévia

let previa = null, legenda = null, paginaEstilo = null, subAtual = 0;
const controles = [];          // {chave, mostrar(base)}: cada controle sabe se pôr no valor mostrado
const controlesZona = [];      // os mesmos, da página Zonas (base = o ZONA)
let copiado = null;            // estilo copiado (Copiar estilo); fica entre um desenho e outro, como no programa

/* Alvo dos controles: aplicar(chave, valor) muda; controles = [{chave, mostrar(base)}] se põem no valor mostrado;
   base() é o estilo mostrado; previa(chave?, valor?, nome?) mostra como fica (sem argumentos, como está).
   A aba usa BALOES e ZONAS; as Configurações passam os seus (o estilo e as zonas da janela, que só valem no OK). */
const BALOES = { aplicar: (chave, v) => aplicar(chave, v), controles, base: () => estiloMostrado(estado),
  previa: (...a) => mostrarPrevia(...a) };
const ZONAS = { aplicar: aplicarZona, controles: controlesZona, base: () => ZONA, previa() {} };

// Muda a chave no alvo da aba (selecionados; sem seleção, todos) e grava o passo (marca "{sel|todos}:{chave}").
function aplicar(chave, valor) {
  if (!temDesenho()) return;
  const escopo = aplicarEstilo(estado, chave, valor);
  mudou(`${escopo}:${chave}`);
}

// Aparência das zonas (aplicar_zona do programa): vale para todas e fica gravada (é a mesma opção de Configurações ›
// Zonas). O ZONA, a tela, a lista e esta aba acompanham pelo ouvirOp. Não entra no desfazer.
function aplicarZona(chave, valor) {
  if (ZONA[chave] !== valor) gravarOp("zona_" + chave, valor);
}

// Prévia: como está, ou como fica com a opção sob o mouse (chave = valor, legenda "Com: {nome}"). Na página Zonas,
// a prévia da zona.
export function mostrarPrevia(chave = null, valor = null, nome = null) {
  if (!previa || !temDesenho()) return;
  if (subAtual === 2) {
    previa.replaceChildren(amostraZona(ZONA, 108, 66));
    legenda.textContent = T("Todas as zonas");
    return;
  }
  const est = estiloMostrado(estado);
  if (chave) {
    est[chave] = valor;
    if (chave === "cor_fundo") est.preenchido = true;
  }
  previa.replaceChildren(amostra(est, 108, 66, "12", { papel: true }));
  const n = estado.sel.size;
  legenda.textContent = chave ? T("Com: {nome}", { nome: nome ?? valor })
    : n ? T("Selecionados ({n})", { n }) : T("Todos os balões");
}

// Põe nos controles o estilo mostrado (1º selecionado, ou o do desenho) sem realimentar o aplicar, e refaz a prévia.
// Só com a aba Estilo na tela (ao entrar nela, sincroniza).
export function sincronizarControles() {
  if (!previa || !temDesenho() || paginaEstilo?.hidden) return;
  const base = estiloMostrado(estado);
  for (const c of controles) c.mostrar(base);
  for (const c of controlesZona) c.mostrar(ZONA);
  mostrarPrevia();
}

// ---------------------------------------------------------------- lista suspensa (combos e menu de cores)

let lista = null;   // {caixa, ancora, aoFechar}
let fechadaPor = null;   // a âncora cujo clique fechou a lista (o mesmo clique não reabre)

function fecharLista(devolverFoco = false) {
  if (!lista) return;
  const { caixa, ancora, aoFechar } = lista;
  lista = null;
  caixa.remove();
  ancora.setAttribute("aria-expanded", "false");
  aoFechar?.();
  if (devolverFoco) ancora.focus({ preventScroll: true });
}

/* Abre a lista sob a âncora. itens: {imagem, texto, valor?, atual?, faz?} | "-". aoPassar(item) ao passar o mouse
   (ou as setas) num item; aoEscolher(item) no clique ou Enter; aoFechar() sempre que fecha. */
function abrirLista(ancora, itens, { aoPassar, aoEscolher, aoFechar, classe = "" }) {
  fecharLista();
  fecharMenu();
  const caixa = el("div", { class: `menu lista-estilo ${classe}`, role: "listbox", tabindex: "-1" });
  const botoes = [];
  for (const it of itens) {
    if (it === "-") { caixa.append(el("div", { class: "separador", role: "separator" })); continue; }
    const b = el("button", { type: "button", class: "item-menu item-lista" + (it.atual ? " atual" : ""), role: "option",
      "aria-selected": it.atual ? "true" : "false" }, el("span", { class: "imagem-lista" }, it.imagem),
      el("span", { class: "texto-menu" }, it.texto));
    b.addEventListener("pointerenter", () => b.focus({ preventScroll: true }));
    b.addEventListener("focus", () => aoPassar?.(it));
    b.addEventListener("click", () => { fecharLista(true); aoEscolher(it); });
    botoes.push(b);
    caixa.append(b);
  }
  caixa.addEventListener("contextmenu", ev => ev.preventDefault());
  caixa.addEventListener("keydown", ev => {
    const i = botoes.indexOf(document.activeElement);
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      botoes[(i + (ev.key === "ArrowDown" ? 1 : -1) + botoes.length) % botoes.length]?.focus();
      ev.preventDefault();
    } else if (ev.key === "Escape" || ev.key === "Tab") {
      fecharLista(true);
      ev.preventDefault();
    }
    ev.stopPropagation();   // com a lista aberta, as teclas não vão para os atalhos
  });
  // no diálogo (Configurações), a lista vai dentro dele: o resto da página fica inerte atrás do diálogo
  (ancora.closest("dialog") || document.getElementById("camada-menus") || document.body).append(caixa);
  lista = { caixa, ancora, aoFechar };
  ancora.setAttribute("aria-expanded", "true");
  const r = ancora.getBoundingClientRect(), m = caixa.getBoundingClientRect();
  let x = direitaParaEsquerda() ? r.right - m.width : r.left, y = r.bottom + 2;   // alinhada pelo começo do botão
  if (x + m.width > innerWidth - 4) x = innerWidth - m.width - 4;
  if (y + m.height > innerHeight - 4) y = Math.max(4, r.top - m.height - 2);
  caixa.style.left = `${Math.max(4, x)}px`;
  caixa.style.top = `${y}px`;
  (botoes.find(b => b.classList.contains("atual")) || botoes[0])?.focus({ preventScroll: true });
}

function ligarFechamentoDaLista() {
  addEventListener("pointerdown", ev => {
    if (!lista || ev.target.closest?.(".lista-estilo")) return;
    fechadaPor = lista.ancora.contains(ev.target) ? lista.ancora : null;
    fecharLista();
  }, true);
  addEventListener("blur", () => fecharLista());
  addEventListener("resize", () => fecharLista());
}

// Botão que abre a lista (clique, Enter, Espaço, Alt+↓ ou F4). O clique que fechou a lista não a reabre.
function abreLista(botao, abrir) {
  botao.addEventListener("click", () => {
    if (fechadaPor === botao) { fechadaPor = null; return; }
    abrir();
  });
  botao.addEventListener("keydown", ev => {
    if (ev.key === "F4" || (ev.altKey && ev.key === "ArrowDown")) { ev.preventDefault(); ev.stopPropagation(); abrir(); }
  });
}

// ---------------------------------------------------------------- controles

// Combo de opções com a miniatura de cada uma (92×50; fechado, 46×26). Passar o mouse numa opção mostra a prévia.
// ↑ e ↓ com o combo fechado trocam a opção (como o combo do programa).
function combo(opcoes, chave, alvo = BALOES) {
  const foco = chave === "ponta" || chave === "tipo_linha" ? "ponta" : "balao";
  const mini = el("span", { class: "mini-combo" }), texto = el("span", { class: "texto-combo" });
  const b = el("button", { type: "button", class: "combo-estilo", "aria-haspopup": "listbox" }, mini, texto, icone("menu-down", 16));
  let atual = null;
  const escolher = valor => { if (valor !== atual) alvo.aplicar(chave, valor); };
  abreLista(b, () => {
    const base = alvo.base();
    abrirLista(b, opcoes.map(o => ({ valor: o, texto: T(o), atual: o === base[chave],
      imagem: amostra({ ...base, [chave]: o }, 92, 50, "1", { papel: true, foco }) })), {
      aoPassar: it => alvo.previa(chave, it.valor, it.texto),
      aoEscolher: it => escolher(it.valor),
      aoFechar: () => alvo.previa(),
      classe: "lista-combo",
    });
  });
  b.addEventListener("keydown", ev => {
    if (ev.altKey || ev.ctrlKey || (ev.key !== "ArrowDown" && ev.key !== "ArrowUp")) return;
    ev.preventDefault();
    ev.stopPropagation();   // as setas aqui trocam a opção; não movem o balão
    const i = opcoes.indexOf(atual) + (ev.key === "ArrowDown" ? 1 : -1);
    if (i >= 0 && i < opcoes.length) escolher(opcoes[i]);
  });
  alvo.controles.push({ chave, mostrar: base => {
    atual = base[chave];
    texto.textContent = T(atual);
    mini.replaceChildren(reduzida(amostra(base, 92, 50, "1", { papel: true, foco }), 46, 26));
    b.setAttribute("aria-label", T(atual));
  } });
  return b;
}

const arredondar = (v, casas) => Math.round(v * 10 ** casas) / 10 ** casas;

// Número em mm: <input type=number> com mín., máx. e passo do programa, sufixo "mm" e as setinhas do lado. Muda a
// cada passo (setas do teclado, roda, setinhas ou digitando um valor válido); o passo soma ao valor, sem encaixar
// na grade do mín. (como o spin do programa). alvo = ZONAS: muda a opção das zonas, e não o estilo dos balões.
export function numeroMm(chave, min, max, passo, casas = 1, dicaTexto = "", alvo = BALOES) {
  const aplicar = alvo.aplicar;
  const entrada = el("input", { type: "number", class: "num-mm", min, max, step: passo, inputmode: "decimal" });
  const mais = el("button", { type: "button", tabindex: "-1", "aria-hidden": "true" }, icone("chevron-up", 12));
  const menos = el("button", { type: "button", tabindex: "-1", "aria-hidden": "true" }, icone("chevron-down", 12));
  const caixa = el("span", { class: "spin-mm" }, entrada, el("span", { class: "sufixo" }, "mm"), el("span", { class: "setas" }, mais, menos));
  if (dicaTexto) dica(caixa, dicaTexto);
  let mostrado = null;
  const mudar = v => {
    v = arredondar(Math.min(max, Math.max(min, v)), casas);
    if (v === mostrado) return;
    mostrado = v;
    entrada.value = v.toFixed(casas);
    aplicar(chave, v);
  };
  const andar = sinal => mudar((mostrado ?? min) + sinal * passo);
  entrada.addEventListener("input", () => {
    const v = Number(entrada.value);
    if (entrada.value === "" || !Number.isFinite(v) || v < min || v > max) return;   // espera terminar de digitar
    const r = arredondar(v, casas);
    if (r !== mostrado) { mostrado = r; aplicar(chave, r); }
  });
  entrada.addEventListener("change", () => { if (mostrado != null) entrada.value = mostrado.toFixed(casas); });
  entrada.addEventListener("keydown", ev => {
    if (ev.key === "ArrowUp" || ev.key === "ArrowDown") { ev.preventDefault(); andar(ev.key === "ArrowUp" ? 1 : -1); }
    else if (ev.key === "PageUp" || ev.key === "PageDown") { ev.preventDefault(); andar((ev.key === "PageUp" ? 1 : -1) * 10); }
    else if (ev.key === "Enter" || ev.key === "Escape") {
      if (mostrado != null) entrada.value = mostrado.toFixed(casas);
      document.getElementById("area")?.focus({ preventScroll: true });
    }
  });
  caixa.addEventListener("wheel", ev => {
    if (entrada.disabled) return;
    ev.preventDefault();
    andar(ev.deltaY < 0 ? 1 : -1);
  }, { passive: false });
  // setinhas: apertar dá um passo; segurar repete (como o spin)
  for (const [bt, sinal] of [[mais, 1], [menos, -1]]) {
    let t = 0;
    const parar = () => { clearTimeout(t); clearInterval(t); };
    bt.addEventListener("pointerdown", ev => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      entrada.focus({ preventScroll: true });
      andar(sinal);
      parar();
      t = setTimeout(() => { t = setInterval(() => andar(sinal), 60); }, 400);
    });
    for (const tipo of ["pointerup", "pointerleave", "pointercancel"]) bt.addEventListener(tipo, parar);
  }
  alvo.controles.push({ chave, mostrar: base => {
    const v = base[chave];
    mostrado = v;
    // quem está digitando não perde o que digitou (o valor já é o mesmo)
    if (document.activeElement === entrada && arredondar(Number(entrada.value), casas) === v) return;
    entrada.value = Number(v).toFixed(casas);
  } });
  caixa.entrada = entrada;
  return caixa;
}

// Botão de cor: o fundo é a cor; abre o menu com as CORES_RAPIDAS (miniatura 64×34, passar o mouse mostra a prévia)
// e "Outra cor…" (o seletor de cor do navegador).
function botaoCor(chave, alvo = BALOES) {
  const b = el("button", { type: "button", class: "cor-estilo", "aria-haspopup": "listbox", "aria-label": T("Escolher cor") });
  dica(b, T("Escolher cor (passe o mouse nas cores para ver a prévia)"));
  abreLista(b, () => {
    const base = alvo.base();
    const itens = CORES_RAPIDAS.map(([nome, cor]) => {
      const est = { ...base, [chave]: cor };
      if (chave === "cor_fundo") est.preenchido = true;
      return { valor: cor, texto: T(nome), atual: cor === String(base[chave]).toLowerCase(), imagem: amostra(est, 64, 34, "1", { papel: true }) };
    });
    itens.push("-", { texto: T("Outra cor…"), imagem: icone("palette-outline", 16), outra: true });
    abrirLista(b, itens, {
      aoPassar: it => { if (it.valor) alvo.previa(chave, it.valor, it.texto); },
      aoEscolher: it => (it.outra ? outraCor(b, alvo.base()[chave], cor => alvo.aplicar(chave, cor)) : alvo.aplicar(chave, it.valor)),
      aoFechar: () => alvo.previa(),
      classe: "lista-cores",
    });
  });
  alvo.controles.push({ chave, mostrar: base => { b.style.backgroundColor = base[chave]; } });
  return b;
}

// "Outra cor…": o seletor do navegador perto do botão, começando na cor inicial; escolher chama escolher(#rrggbb
// minúsculo).
let seletor = null, aoEscolherCor = null;
function outraCor(perto, inicial, escolher) {
  if (!seletor) {
    seletor = el("input", { type: "color", class: "seletor-cor", tabindex: "-1", "aria-hidden": "true" });
    seletor.addEventListener("change", () => aoEscolherCor?.(seletor.value.toLowerCase()));
  }
  (perto.closest("dialog") || document.body).append(seletor);   // com diálogo aberto, o resto da página fica inerte
  const r = perto.getBoundingClientRect();
  Object.assign(seletor.style, { left: `${r.left}px`, top: `${r.bottom}px` });
  aoEscolherCor = escolher;
  seletor.value = String(inicial).toLowerCase();
  try { seletor.showPicker(); } catch { seletor.click(); }
}

// ---------------------------------------------------------------- controles da página Zonas

// Botão de cor das zonas: o menu com as CORES_RAPIDAS (quadradinho da cor, como o _menu_cor_zona) e "Outra cor…".
function botaoCorZona(alvo = ZONAS) {
  const b = el("button", { type: "button", class: "cor-estilo", "aria-haspopup": "listbox", "aria-label": T("Escolher cor") });
  dica(b, T("Escolher cor"));
  abreLista(b, () => {
    const itens = CORES_RAPIDAS.map(([nome, cor]) => ({ valor: cor, texto: T(nome), atual: cor === String(alvo.base().cor).toLowerCase(),
      imagem: el("span", { class: "quadro-cor", style: `background: ${cor}` }) }));
    itens.push("-", { texto: T("Outra cor…"), imagem: icone("palette-outline", 16), outra: true });
    abrirLista(b, itens, {
      aoEscolher: it => (it.outra ? outraCor(b, alvo.base().cor, cor => alvo.aplicar("cor", cor)) : alvo.aplicar("cor", it.valor)),
      classe: "lista-cores-zona",
    });
  });
  alvo.controles.push({ chave: "cor", mostrar: z => { b.style.backgroundColor = z.cor; } });
  return b;
}

// Lista simples (o QComboBox sem miniatura do programa): opcoes = [[valor, nome já traduzido], ...].
function comboZona(chave, opcoes, alvo = ZONAS) {
  const s = el("select", { class: "combo-zona" }, opcoes.map(([valor, nome]) => el("option", { value: valor }, nome)));
  s.addEventListener("change", () => alvo.aplicar(chave, s.value));
  alvo.controles.push({ chave, mostrar: z => { s.value = String(z[chave]); } });
  return s;
}

function caixaNosArquivos(alvo = ZONAS) {
  const marca = el("input", { type: "checkbox" });
  marca.addEventListener("change", () => alvo.aplicar("nos_arquivos", marca.checked));
  alvo.controles.push({ chave: "nos_arquivos", mostrar: z => { marca.checked = !!z.nos_arquivos; } });
  return el("label", { class: "preencher" }, marca, el("span", {}, T("Mostrar as zonas nos arquivos salvos")));
}

function caixaPreencher(alvo = BALOES) {
  const marca = el("input", { type: "checkbox" });
  marca.addEventListener("change", () => alvo.aplicar("preenchido", marca.checked));
  alvo.controles.push({ chave: "preenchido", mostrar: base => { marca.checked = !!base.preenchido; } });
  return el("label", { class: "preencher" }, marca, el("span", {}, T("Preencher")));
}

// ---------------------------------------------------------------- os controles para as Configurações

// Os controles do balão e da seta (os mesmos da aba, sem as dicas, como o DialogoConfig), ligados ao alvo.
// → {forma, diametro, contorno, numero, cor_numero, cor, cor_fundo, preenchido, ponta, tipo_linha, seta, largura_seta, linha}
export function controlesEstilo(alvo) {
  return {
    forma: combo(FORMAS, "forma", alvo), diametro: numeroMm("diametro", 3, 30, 0.5, 1, "", alvo),
    contorno: numeroMm("contorno", 0.1, 2, 0.05, 2, "", alvo), numero: numeroMm("numero", 1, 15, 0.5, 1, "", alvo),
    cor_numero: botaoCor("cor_numero", alvo), cor: botaoCor("cor", alvo), cor_fundo: botaoCor("cor_fundo", alvo),
    preenchido: caixaPreencher(alvo), ponta: combo(PONTAS, "ponta", alvo), tipo_linha: combo(LINHAS, "tipo_linha", alvo),
    seta: numeroMm("seta", 0.5, 20, 0.5, 1, "", alvo), largura_seta: numeroMm("largura_seta", 0.3, 15, 0.25, 2, "", alvo),
    linha: numeroMm("linha", 0.1, 2, 0.05, 2, "", alvo),
  };
}

// Os controles das zonas (os da página Zonas), ligados ao alvo (sem ele, as opções gravadas, como na aba).
// → {cor, linha, espessura, pos, etiqueta, texto, id, sep, nos_arquivos}
export function controlesZonas(alvo = ZONAS) {
  const sep = [".", "-", "/"].map(x => [x, `1${x}1  ·  A${x}1`]);
  return {
    cor: botaoCorZona(alvo), linha: comboZona("linha", LINHAS.map(t => [t, T(t)]), alvo),
    espessura: numeroMm("espessura", 0.1, 2, 0.05, 2, "", alvo),
    pos: comboZona("pos", POSICOES_ZONA.map(([v, nome]) => [v, T(nome)]), alvo),
    etiqueta: comboZona("etiqueta", ETIQUETAS_ZONA.map(([v, nome]) => [v, T(nome)]), alvo),
    texto: numeroMm("texto", 1.5, 10, 0.25, 2, "", alvo),
    id: comboZona("id", [["numero", T("Números (1, 2, 3)")], ["letra", T("Letras (A, B, C)")]], alvo),
    sep: comboZona("sep", [...sep, ["", T("Sem separador (A1, B2)")]], alvo),
    nos_arquivos: caixaNosArquivos(alvo),
  };
}

// ---------------------------------------------------------------- ações do grupo Estilo

function ligarAcoes() {
  const n = () => estado.sel.size;
  // Ctrl+Shift+C/V e também Shift+C/V: no Chrome com as ferramentas do desenvolvedor abertas, Ctrl+Shift+C abre o inspetor.
  A("copiar", { atalho: ["Ctrl+Shift+C", "Shift+C"], ativo: () => n() > 0, faz: () => {
    const sel = selecionados();
    if (!sel.length) return;
    copiado = efetivo(sel[0], estado.estilo);
    mostrarMensagem(T("Estilo do balão {n} copiado. Selecione outros e use Colar estilo.", { n: sel[0].n }));
  } });
  A("colar", { atalho: ["Ctrl+Shift+V", "Shift+V"], ativo: () => n() > 0 && !!copiado, faz: () => {
    if (colarEstilo(estado, copiado)) mudou();
  } });
  A("restaurar", { ativo: () => n() > 0, faz: () => { restaurarEstilo(estado); mudou(); } });
  A("igualar", { texto: T("Igualar todos"), icone: "equal-box", dica: T("Todos os balões do desenho ficam com o estilo do selecionado"),
    ativo: () => n() > 0, faz: () => { if (igualarTodos(estado)) mudou(); } });
}

// ---------------------------------------------------------------- montagem

function botaoSub(i, texto, nomeIcone, paginas, botoes) {
  const b = el("button", { type: "button", class: "sub", "aria-pressed": "false" }, icone(nomeIcone, 16), el("span", {}, texto));
  b.addEventListener("click", () => mostrarSub(i, paginas, botoes));
  return b;
}

function mostrarSub(i, paginas, botoes) {
  subAtual = i;
  paginas.forEach((p, k) => { p.hidden = k !== i; });
  botoes.forEach((b, k) => { b.setAttribute("aria-pressed", k === i ? "true" : "false"); b.classList.toggle("marcado", k === i); });
  mostrarPrevia();
  document.dispatchEvent(new CustomEvent("aba", { detail: ABA_ESTILO }));   // a largura da faixa mudou (modo compacto)
}

const linha = (...filhos) => el("div", { class: "linha-campo" }, filhos);
const pagina = (...grupos) => el("div", { class: "pagina-sub" }, grupos);

// Monta a aba Estilo no contêiner (a página da aba na faixa) e liga as ações, os eventos e a habilitação da aba.
export function montarEstilo(container = paginaFaixa(ABA_ESTILO)) {
  paginaEstilo = container;
  ligarAcoes();
  ligarFechamentoDaLista();
  previa = el("div", { class: "previa", role: "img", "aria-label": T("Prévia") });
  legenda = el("div", { class: "rotulo-previa", "aria-live": "polite" });
  const gp = grupo(T("Prévia"), el("div", { class: "caixa-previa" }, previa, legenda));

  // Balões
  const forma = combo(FORMAS, "forma");
  const diametro = numeroMm("diametro", 3, 30, 0.5);
  const contorno = numeroMm("contorno", 0.1, 2, 0.05, 2, T("Espessura da linha do balão"));
  const altura = numeroMm("numero", 1, 15, 0.5, 1, T("Altura do número"));
  const pagBaloes = pagina(
    grupo(T("Balão"), [campo(T("Forma"), forma), campo(T("Tamanho"), diametro), campo(T("Contorno"), contorno)]),
    grupo(T("Número"), [campo(T("Altura"), altura), campo(T("Cor"), botaoCor("cor_numero"))]),
    grupo(T("Cores"), [campo(T("Linha"), botaoCor("cor")), campo(T("Fundo"), linha(botaoCor("cor_fundo"), caixaPreencher()))]),
    grupo(T("Estilo"), [botao("copiar", "pequeno"), botao("colar", "pequeno"), botao("restaurar", "pequeno")], botao("igualar", "grande")));

  // Setas (a cor da linha é a mesma do balão: a mesma chave "cor")
  const ponta = combo(PONTAS, "ponta"), tipoLinha = combo(LINHAS, "tipo_linha");
  const seta = numeroMm("seta", 0.5, 20, 0.5, 1, T("Comprimento da ponta da seta"));
  const largura = numeroMm("largura_seta", 0.3, 15, 0.25, 2, T("Abertura da ponta da seta (no Ponto, é o diâmetro)"));
  const espessura = numeroMm("linha", 0.1, 2, 0.05, 2, T("Espessura da linha da seta"));
  const pagSetas = pagina(
    grupo(T("Ponta"), [campo(T("Tipo"), ponta), campo(T("Comprimento"), seta), campo(T("Largura"), largura)]),
    grupo(T("Linha"), [campo(T("Tipo"), tipoLinha), campo(T("Espessura"), espessura), campo(T("Cor"), botaoCor("cor"))]),
    grupo(T("Seta"), botao("seta", "grande")));

  // Zonas: valem para todas as zonas e ficam gravadas, como nas Configurações
  const z = controlesZonas();
  const pagZonas = pagina(
    grupo(T("Zonas"), botao("zona", "grande")),
    grupo(T("Linha"), [campo(T("Cor"), z.cor), campo(T("Tipo"), z.linha), campo(T("Espessura"), z.espessura)]),
    grupo(T("Nome da zona"), [campo(T("Posição"), z.pos), campo(T("Escrita"), z.etiqueta), campo(T("Altura"), z.texto)]),
    grupo(T("Numeração"), [campo(T("Zona"), z.id), campo(T("Balão"), z.sep), z.nos_arquivos]));

  const paginas = [pagBaloes, pagSetas, pagZonas], botoes = [];
  botoes.push(botaoSub(0, T("Balões"), "balao", paginas, botoes), botaoSub(1, T("Setas"), "refresh", paginas, botoes),
    botaoSub(2, T("Zonas"), "vector-rectangle", paginas, botoes));
  const sub = el("div", { class: "grupo submenu-estilo", role: "group", "aria-label": T("Estilo") }, botoes);
  container.replaceChildren(sub, gp, el("div", { class: "sub-estilo" }, paginas));
  container.classList.add("aba-estilo");
  mostrarSub(0, paginas, botoes);

  const atualizar = () => { habilitarAba(ABA_ESTILO, temDesenho()); if (!temDesenho()) fecharLista(); sincronizarControles(); };
  ouvir("desenho", atualizar);
  ouvir("mudou", sincronizarControles);
  ouvir("selecao", sincronizarControles);
  document.addEventListener("aba", ev => { if (ev.detail === ABA_ESTILO) sincronizarControles(); });
  atualizar();
}

// textos novos: nenhum (todos vêm do tr() do programa)
