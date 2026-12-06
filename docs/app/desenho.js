// Desenho em SVG: o ajudante que cria elementos SVG, o balão e a zona (o visor, a amostra do estilo, o navegador e os
// ícones usam).
import { geometria, tracos } from "./geometria.js";
import { rotulo } from "./baloes.js";
import { ZONA, geometriaZona } from "./zonas.js";

const NS = "http://www.w3.org/2000/svg";

// Cria o elemento SVG nome com os atributos attrs; com pai, já o põe dentro dele. Devolve o elemento.
export function svgEl(nome, attrs = {}, pai = null) {
  const e = document.createElementNS(NS, nome);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  pai?.appendChild(e);
  return e;
}

// Desenha o balão d num <g> novo dentro de pai, com o estilo est. texto = o número escrito (o rótulo, como o
// motor.rotulo do PDF). Devolve {g: geometria, grupo}.
export function desenharBalao(d, pai, est, texto = rotulo(d)) {
  const grupo = svgEl("g", {}, pai);
  const g = geometria(d, est, String(texto)), cor = est.cor;
  if (g.linha) {
    const t = tracos(est);
    svgEl("line", { x1: g.linha[0][0], y1: g.linha[0][1], x2: g.linha[1][0], y2: g.linha[1][1], stroke: cor,
      "stroke-width": g.lw, "stroke-linecap": "round", ...(t ? { "stroke-dasharray": `${t[0]} ${t[1]}` } : {}) }, grupo);
  }
  if (g.ponta) {
    const [tipo, val] = g.ponta;
    if (tipo === "ponto") svgEl("circle", { cx: val[0], cy: val[1], r: val[2], fill: cor }, grupo);
    else svgEl(tipo === "tri" ? "polygon" : "polyline", { points: val.map(p => p.join(",")).join(" "),
      fill: tipo === "tri" ? cor : "none", stroke: tipo === "tri" ? "none" : cor, "stroke-width": g.lw,
      "stroke-linejoin": "round", "stroke-linecap": "round" }, grupo);
  }
  const fundo = est.preenchido ? est.cor_fundo : "none";
  if (g.pts) svgEl("polygon", { points: g.pts.map(p => p.join(",")).join(" "), fill: fundo, stroke: cor,
    "stroke-width": g.lw_balao, "stroke-linejoin": "round" }, grupo);
  else svgEl("circle", { cx: g.c[0], cy: g.c[1], r: g.r, fill: fundo, stroke: cor, "stroke-width": g.lw_balao }, grupo);
  const t = svgEl("text", { x: g.c[0] - g.larg / 2, y: g.c[1] + 0.718 * g.fs / 2, "font-size": g.fs,
    "font-family": "Helvetica, Arial, sans-serif", "font-weight": "bold", fill: est.cor_numero }, grupo);
  t.textContent = g.texto;
  return { g, grupo };
}

/* Desenha a zona z num <g> novo dentro de pai, com o estilo ez, como o desenhar_zona_pdf do motor: retângulo tracejado
   ou pontilhado e a etiqueta (faixa, caixa ou só o texto). px = 1 px de tela em pt: a linha nunca fica mais fina que
   isso (como o pintar_zona do programa). Devolve {g: geometria, grupo}. */
export function desenharZona(z, pai, ez = ZONA, px = 0) {
  const grupo = svgEl("g", {}, pai);
  const g = geometriaZona(z, ez), [x0, y0, x1, y1] = g.rect, [x, y, w, h] = g.etiqueta, lw = Math.max(g.lw, px), t = g.tracos;
  svgEl("rect", { x: x0, y: y0, width: x1 - x0, height: y1 - y0, fill: "none", stroke: g.cor, "stroke-width": lw,
    ...(t ? { "stroke-dasharray": `${t[0]} ${t[1]}`, "stroke-linecap": t[0] < 0.1 ? "round" : "butt" } : {}) }, grupo);
  if (g.estilo !== "texto") svgEl("rect", { x, y, width: w, height: h, fill: g.estilo === "faixa" ? g.cor : "#ffffff", stroke: g.cor,
    "stroke-width": lw }, grupo);
  const texto = svgEl("text", { x: x + g.fs * 0.4, y: y + h / 2 + 0.36 * g.fs, "font-size": g.fs,
    "font-family": "Helvetica, Arial, sans-serif", "font-weight": "bold", fill: g.estilo === "faixa" ? "#ffffff" : g.cor }, grupo);
  texto.textContent = g.texto;
  return { g, grupo };
}

// textos novos: nenhum
