// Desenho em SVG: o ajudante que cria elementos SVG e o balão (o visor, a amostra do estilo, o navegador e os ícones usam).
import { geometria, tracos } from "./geometria.js";
import { rotulo } from "./baloes.js";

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

// textos novos: nenhum
