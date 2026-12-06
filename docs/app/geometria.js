// Forma do balão e da seta, igual a motor.geometria (o que aparece na tela é o que sai no arquivo).
export const MM = 72 / 25.4;
export const ESTILO_PADRAO = { forma: "Círculo", diametro: 7.0, numero: 3.5, contorno: 0.35, ponta: "Seta cheia", seta: 3.0,
  largura_seta: 2.0, linha: 0.35, tipo_linha: "Contínua", cor: "#d00000", cor_numero: "#d00000", preenchido: true, cor_fundo: "#ffffff" };
let LARGURAS = null;

export function definirLarguras(lista) { LARGURAS = lista; }

// Largura do texto em Helvetica-Bold (a "hebo" do motor), em pt, com a fonte de fs pt.
export function larguraTexto(texto, fs) {
  let s = 0;
  for (const c of texto) s += LARGURAS[c.charCodeAt(0)] ?? LARGURAS[63];
  return s * fs;
}

const rad = a => a * Math.PI / 180;

export function contorno(forma, cx, cy, r) {
  if (forma === "Hexágono") return [0, 60, 120, 180, 240, 300].map(a => [cx + r * Math.cos(rad(a)), cy + r * Math.sin(rad(a))]);
  if (forma === "Losango") { r *= 1.2; return [[cx + r, cy], [cx, cy + r], [cx - r, cy], [cx, cy - r]]; }
  if (forma === "Quadrado") { r *= 0.9; return [[cx - r, cy - r], [cx + r, cy - r], [cx + r, cy + r], [cx - r, cy + r]]; }
  return null;
}

export function ateABorda(pts, cx, cy, ux, uy, r) {
  if (!pts) return r;
  let melhor = r * 2;
  pts.forEach(([ax, ay], i) => {
    const [bx, by] = pts[(i + 1) % pts.length];
    const ex = bx - ax, ey = by - ay, den = ux * ey - uy * ex;
    if (Math.abs(den) < 1e-12) return;
    const wx = ax - cx, wy = ay - cy;
    const t = (wx * ey - wy * ex) / den, s = (wx * uy - wy * ux) / den;
    if (t >= 0 && s >= -1e-9 && s <= 1 + 1e-9) melhor = Math.min(melhor, t);
  });
  return melhor;
}

export function geometria(d, est, texto) {
  const cx = d.x, cy = d.y, r = est.diametro * MM / 2;
  const pts = contorno(est.forma, cx, cy, r);
  let fs = est.numero * MM, larg = larguraTexto(texto, fs);
  const cabe = r * ({ "Losango": 1.1, "Hexágono": 1.4 }[est.forma] ?? 1.5);
  if (larg > cabe) { fs *= cabe / larg; larg = cabe; }
  const g = { c: [cx, cy], r, pts, lw: est.linha * MM, lw_balao: est.contorno * MM, texto, fs, larg, linha: null, ponta: null };
  if (d.px === null || d.px === undefined) return g;
  const tx = d.px, ty = d.py, dist = Math.hypot(tx - cx, ty - cy);
  if (dist < 1e-6) return g;
  const ux = (tx - cx) / dist, uy = (ty - cy) / dist;
  const borda = ateABorda(pts, cx, cy, ux, uy, r);
  if (dist <= borda + 0.5) return g;
  let fim = [tx, ty];
  const s = Math.min(est.seta * MM, dist - borda);
  if (est.ponta === "Seta cheia" || est.ponta === "Seta aberta") {
    const bx = tx - ux * s, by = ty - uy * s, w = est.largura_seta * MM / 2;
    g.ponta = [est.ponta === "Seta cheia" ? "tri" : "aberta", [[bx - uy * w, by + ux * w], [tx, ty], [bx + uy * w, by - ux * w]]];
    if (est.ponta === "Seta cheia") fim = [bx, by];
  } else if (est.ponta === "Ponto") {
    g.ponta = ["ponto", [tx, ty, Math.max(est.largura_seta * MM / 2, g.lw)]];
  }
  g.linha = [[cx + ux * borda, cy + uy * borda], fim];
  return g;
}

export function tracos(est) {
  return { "Tracejada": [2 * MM, 1 * MM], "Pontilhada": [0.01, 0.9 * MM] }[est.tipo_linha] ?? null;
}
