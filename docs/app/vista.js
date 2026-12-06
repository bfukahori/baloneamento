// Contas da vista do visor, sem DOM (testadas no Node). Vista = {s, tx, ty}: um ponto (x, y) da folha, em pt, fica
// na tela em (x*s + tx, y*s + ty) px, contados do canto da área do desenho. s = px de tela por pt.

export const PX_100 = 96 / 72;          // 100 % = tamanho real: 96 px por polegada de tela, 72 pt por polegada
export const ZOOM_MIN = 0.02, ZOOM_MAX = 80;
export const MARGEM_AJUSTE = 8;          // pt em volta da folha no Folha inteira
export const FAIXA_BORDA = 28;           // px perto da borda em que a seta presa faz a vista andar

// Ponto da tela (px, relativo à área) → ponto da folha (pt).
export function paraFolha(v, sx, sy) {
  return { x: (sx - v.tx) / v.s, y: (sy - v.ty) / v.s };
}

// Ponto da folha (pt) → ponto da tela (px).
export function paraTela(v, x, y) {
  return { x: x * v.s + v.tx, y: y * v.s + v.ty };
}

// Zoom por um fator mantendo parado o ponto da folha que está sob a âncora (ax, ay em px da área).
// Devolve a vista nova, ou null se a escala sairia de ZOOM_MIN..ZOOM_MAX (como no programa: o zoom é ignorado).
export function zoomAncorado(v, fator, ax, ay) {
  const s = v.s * fator;
  if (!(s > ZOOM_MIN && s < ZOOM_MAX)) return null;
  return { s, tx: ax - (ax - v.tx) * fator, ty: ay - (ay - v.ty) * fator };
}

// Folha inteira: a folha (w × h pt) com margem cabe na área (aw × ah px), centrada.
export function ajustarVista(w, h, aw, ah, margem = MARGEM_AJUSTE) {
  const s = Math.min(aw / (w + 2 * margem), ah / (h + 2 * margem));
  return { s, tx: (aw - w * s) / 2, ty: (ah - h * s) / 2 };
}

// Põe o ponto (x, y) da folha no centro da área.
export function centrarVista(v, x, y, aw, ah) {
  return { s: v.s, tx: aw / 2 - x * v.s, ty: ah / 2 - y * v.s };
}

// Como as barras de rolagem do programa: a cena é a folha com folga de 2× o lado maior em volta. Se a cena é menor
// que a área, a folha fica centrada; se é maior, a vista não sai da cena.
export function limitarVista(v, w, h, aw, ah) {
  const m = 2 * Math.max(w, h);
  const eixo = (t, lado, tela) => {
    const cena = (lado + 2 * m) * v.s;
    if (cena <= tela) return (tela - lado * v.s) / 2;
    return Math.min(m * v.s, Math.max(tela - (lado + m) * v.s, t));
  };
  return { s: v.s, tx: eixo(v.tx, w, aw), ty: eixo(v.ty, h, ah) };
}

// Pedaço da folha visível na área, em pt: {x, y, w, h}.
export function retanguloVisivel(v, aw, ah) {
  const a = paraFolha(v, 0, 0);
  return { x: a.x, y: a.y, w: aw / v.s, h: ah / v.s };
}

// Zoom em % para a barra de situação (100 % = 96/72 px por pt).
export const zoomPorCento = s => s / PX_100 * 100;

// Fator da roda: 1,2 por "dente" (100 px de deltaY no Chrome e no Edge; linhas e páginas convertidas).
export function fatorRoda(deltaY, deltaMode = 0) {
  const px = deltaMode === 1 ? deltaY * (100 / 3) : deltaMode === 2 ? deltaY * 100 : deltaY;
  return 1.2 ** (-px / 100);
}

// Seta presa: quanto a vista anda num tique, para uma coordenada pos (px) numa área de tamanho tam.
// Perto da borda esquerda/de cima dá negativo; da direita/de baixo, positivo; longe das bordas, 0.
export function passoBorda(pos, tam, faixa = FAIXA_BORDA) {
  const d = pos < faixa ? -(faixa - pos) : pos > tam - faixa ? pos - (tam - faixa) : 0;
  return Math.trunc(d * 0.6);
}

// Miniatura do navegador (px): largura min(360, max(190, 26 % da área)); se a altura passa de 55 % da área,
// reduz mantendo a proporção. k = px da miniatura por pt.
export function tamanhoNavegador(aw, ah, w, h) {
  let larg = Math.min(360, Math.max(190, aw * 0.26));
  larg = Math.min(larg, Math.max(40, aw - 54));   // visor estreito (painéis abertos no celular): a caixa cabe nele
  let alt = larg * h / w;
  if (alt > ah * 0.55) { alt = ah * 0.55; larg = alt * w / h; }
  larg = Math.max(1, Math.round(larg));
  alt = Math.max(1, Math.round(alt));
  return { larg, alt, k: larg / w };
}

// Escala da imagem da folha: lado maior até 5000 px (no máximo 6 px por pt), como no programa de mesa.
export const escalaImagem = (w, h) => Math.min(6, 5000 / Math.max(w, h));
