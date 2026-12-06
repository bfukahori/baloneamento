import test from "node:test";
import assert from "node:assert/strict";
import { paraFolha, paraTela, zoomAncorado, ajustarVista, centrarVista, limitarVista, retanguloVisivel, zoomPorCento,
  fatorRoda, passoBorda, tamanhoNavegador, escalaImagem, PX_100 } from "../../docs/app/vista.js";

const perto = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b}`);

test("o zoom ancorado mantém o ponto sob o mouse", () => {
  const v = { s: 0.9, tx: 37, ty: -12 };
  for (const [f, ax, ay] of [[1.25, 400, 300], [0.8, 10, 590], [1.2 ** 3, 999, 0]]) {
    const antes = paraFolha(v, ax, ay), nova = zoomAncorado(v, f, ax, ay);
    perto(nova.s, v.s * f);
    const depois = paraFolha(nova, ax, ay);
    perto(depois.x, antes.x, 1e-9);
    perto(depois.y, antes.y, 1e-9);
  }
});

test("o zoom fora de 0,02..80 px/pt é ignorado", () => {
  assert.equal(zoomAncorado({ s: 70, tx: 0, ty: 0 }, 1.25, 0, 0), null);
  assert.equal(zoomAncorado({ s: 0.021, tx: 0, ty: 0 }, 0.8, 0, 0), null);
  assert.ok(zoomAncorado({ s: 60, tx: 0, ty: 0 }, 1.25, 0, 0));
});

test("Folha inteira: 841,9 × 595,3 numa área de 1000 × 600, com 8 pt de margem", () => {
  const v = ajustarVista(841.9, 595.3, 1000, 600);
  perto(v.s, 600 / (595.3 + 16));                      // a altura manda: 0,98151…
  perto(v.s, 0.981514804, 1e-8);
  perto(v.tx, (1000 - 841.9 * v.s) / 2);                // centrada na largura
  perto(v.ty, (600 - 595.3 * v.s) / 2);                 // 8 pt de margem em cima e embaixo
  perto(v.ty, 8 * v.s);
  const retrato = ajustarVista(595.3, 841.9, 1000, 600);
  perto(retrato.s, 600 / (841.9 + 16));
});

test("100 % = 96/72 px por pt", () => {
  perto(PX_100, 4 / 3);
  perto(zoomPorCento(PX_100), 100);
  perto(zoomPorCento(PX_100 / 2), 50);
});

test("ida e volta tela ↔ folha, centrar e retângulo visível", () => {
  const v = { s: 2, tx: -100, ty: 50 };
  const p = paraTela(v, 30, 40), q = paraFolha(v, p.x, p.y);
  perto(q.x, 30); perto(q.y, 40);
  const c = centrarVista(v, 200, 100, 800, 600);
  const meio = paraFolha(c, 400, 300);
  perto(meio.x, 200); perto(meio.y, 100);
  const r = retanguloVisivel(c, 800, 600);
  perto(r.x, 0); perto(r.y, -50); perto(r.w, 400); perto(r.h, 300);
});

test("a vista não sai da cena (folha + 2× o lado maior); cena menor que a área fica centrada", () => {
  const w = 800, h = 600, aw = 1000, ah = 700;
  const longe = limitarVista({ s: 1, tx: 99999, ty: -99999 }, w, h, aw, ah);
  perto(longe.tx, 2 * 800);                            // borda esquerda da cena encostada na esquerda da área
  perto(longe.ty, ah - (h + 1600));                    // borda de baixo da cena encostada embaixo
  const dentro = limitarVista({ s: 1, tx: 100, ty: 20 }, w, h, aw, ah);
  assert.deepEqual(dentro, { s: 1, tx: 100, ty: 20 });
  const pequena = limitarVista({ s: 0.05, tx: 0, ty: 0 }, w, h, aw, ah);
  perto(pequena.tx, (aw - w * 0.05) / 2);
  perto(pequena.ty, (ah - h * 0.05) / 2);
  const ajuste = ajustarVista(w, h, aw, ah);
  assert.deepEqual(limitarVista(ajuste, w, h, aw, ah), ajuste);  // Folha inteira não é mexida pelo limite
});

test("roda: 1,2 por dente, para cima amplia", () => {
  perto(fatorRoda(-100), 1.2);
  perto(fatorRoda(100), 1 / 1.2);
  perto(fatorRoda(-3, 1), 1.2);                        // Firefox em linhas
  perto(fatorRoda(0), 1);
});

test("seta presa: faixa de 28 px na borda, int(d*0,6)", () => {
  assert.equal(passoBorda(500, 1000), 0);
  assert.equal(passoBorda(28, 1000), 0);
  assert.equal(passoBorda(0, 1000), -16);              // -(28 - 0) * 0,6 = -16,8 → -16
  assert.equal(passoBorda(10, 1000), -10);             // -18 * 0,6 = -10,8 → -10
  assert.equal(passoBorda(1000, 1000), 16);
  assert.equal(passoBorda(980, 1000), 4);              // 8 * 0,6 = 4,8 → 4
});

test("miniatura do navegador: min(360, max(190, 26 %)), altura até 55 % da área", () => {
  let m = tamanhoNavegador(1000, 600, 841.9, 595.3);
  assert.equal(m.larg, 260);
  assert.equal(m.alt, Math.round(260 * 595.3 / 841.9));
  m = tamanhoNavegador(500, 600, 841.9, 595.3);
  assert.equal(m.larg, 190);
  m = tamanhoNavegador(2000, 900, 841.9, 595.3);
  assert.equal(m.larg, 360);
  m = tamanhoNavegador(1000, 300, 595.3, 841.9);       // retrato numa área baixa: a altura limita
  assert.equal(m.alt, 165);
  assert.equal(m.larg, Math.round(165 * 595.3 / 841.9));
  perto(m.k, m.larg / 595.3);
  m = tamanhoNavegador(195, 400, 841.9, 595.3);        // visor estreito (lista aberta no celular): cabe nele
  assert.equal(m.larg, 141);
});

test("imagem da folha: lado maior até 5000 px, no máximo 6 px por pt", () => {
  perto(escalaImagem(841.9, 595.3), 5000 / 841.9);
  assert.equal(escalaImagem(300, 200), 6);
});
