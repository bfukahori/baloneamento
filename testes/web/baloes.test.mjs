import test from "node:test";
import assert from "node:assert/strict";
import { rotulo, ordemBalao, compararOrdem, proximoSemZona, renumerar, inserirNumero, acharConflito, trocarNumero,
  repetidos, achar, dentroDoLaco, moverBaloes } from "../../docs/app/baloes.js";
import { idZona, ZONA } from "../../docs/app/zonas.js";
import { ESTILO_PADRAO, MM } from "../../docs/app/geometria.js";

const b = (id, n, extra = {}) => ({ id, n, pag: 0, x: 0, y: 0, px: null, py: null, ...extra });
const estilo = () => ESTILO_PADRAO;

test("rótulo e identificação da zona", () => {
  assert.equal(rotulo(b(1, 3)), "3");
  assert.equal(rotulo(b(1, 2, { zona: 1 })), "1.2");
  assert.equal(rotulo(b(1, 2, { zona: 28 }), { id: "letra", sep: "" }), "AB2");
  assert.deepEqual([1, 26, 27, 52, 703].map(n => idZona(n, { ...ZONA, id: "letra" })), ["A", "Z", "AA", "AZ", "AAA"]);
});

test("ordem: sem zona primeiro, depois zona, nº e folha", () => {
  assert.deepEqual(ordemBalao(b(1, 4, { pag: 2 })), [0, 4, 2]);
  const lista = [b(1, 2, { zona: 1 }), b(2, 5), b(3, 1, { zona: 1 }), b(4, 5, { pag: 0 }), b(5, 1)];
  lista[1].pag = 3;
  assert.deepEqual([...lista].sort(compararOrdem).map(d => d.id), [5, 4, 2, 3, 1]);
});

test("próximo sem zona", () => {
  assert.equal(proximoSemZona([]), 1);
  assert.equal(proximoSemZona([b(1, 3), b(2, 9, { zona: 1 }), b(3, 7)]), 8);
});

test("renumerar 3, 7, 5 dá 1, 2, 3 na ordem", () => {
  const lista = [b(1, 3), b(2, 7), b(3, 5)];
  renumerar(lista);
  assert.deepEqual(lista.map(d => d.n), [1, 3, 2]);
});

test("renumerar recomeça em cada zona", () => {
  const lista = [b(1, 4, { zona: 2 }), b(2, 10), b(3, 9, { zona: 2 }), b(4, 6)];
  renumerar(lista);
  assert.deepEqual(lista.map(d => d.n), [1, 2, 2, 1]);
});

test("inserir nº 2 soma 1 em todos os maiores ou iguais, só na mesma zona", () => {
  const lista = [b(1, 1), b(2, 2), b(3, 3), b(4, 2, { zona: 1 })];
  inserirNumero(lista, 2);
  assert.deepEqual(lista.map(d => d.n), [1, 3, 4, 2]);
  inserirNumero(lista, 1, 1);
  assert.deepEqual(lista.map(d => d.n), [1, 3, 4, 3]);
});

test("trocar número com conflito troca os dois", () => {
  const lista = [b(1, 1), b(2, 2), b(3, 2, { zona: 1 })];
  assert.equal(acharConflito(lista, lista[0], 2), lista[1]);
  const r = trocarNumero(lista, lista[0], 2);
  assert.equal(r.conflito, lista[1]);
  assert.deepEqual(lista.map(d => d.n), [2, 1, 2]);
});

test("trocar número sem conflito", () => {
  const lista = [b(1, 1), b(2, 2)];
  assert.deepEqual(trocarNumero(lista, lista[0], 7), { conflito: null });
  assert.deepEqual(lista.map(d => d.n), [7, 2]);
});

test("repetidos pelo rótulo", () => {
  const lista = [b(1, 1), b(2, 2), b(3, 1), b(4, 1, { zona: 1 }), b(5, 1, { zona: 1 })];
  assert.deepEqual([...repetidos(lista)].sort(), [1, 3, 4, 5]);
  assert.equal(repetidos([b(1, 1), b(2, 2)]).size, 0);
});

test("achar: a ponta tem prioridade sobre o centro", () => {
  // o balão 2 tem a ponta em cima do centro do balão 1; o 1 é o último da lista (o mais novo)
  const d1 = b(1, 1, { x: 100, y: 100, px: 150, py: 150 }), d2 = b(2, 2, { x: 50, y: 50, px: 100, py: 100 });
  assert.deepEqual(achar([d2, d1], { x: 100, y: 100 }, 2, estilo), { d: d1, parte: "centro" });
  assert.deepEqual(achar([d1, d2], { x: 100, y: 100 }, 2, estilo), { d: d2, parte: "ponta" });
  // no mesmo balão, a ponta perto do centro ganha
  const d3 = b(3, 3, { x: 10, y: 10, px: 12, py: 10 });
  assert.equal(achar([d3], { x: 11.5, y: 10 }, 2, estilo).parte, "ponta");
});

test("achar: raio do diâmetro efetivo + tol/2; fora disso, null", () => {
  const d = b(1, 1, { x: 0, y: 0 }), r = ESTILO_PADRAO.diametro * MM / 2;
  assert.equal(achar([d], { x: r + 0.9, y: 0 }, 2, estilo)?.parte, "centro");
  assert.equal(achar([d], { x: r + 1.1, y: 0 }, 2, estilo), null);
  const grande = () => ({ ...ESTILO_PADRAO, diametro: 20 });
  assert.equal(achar([d], { x: r + 5, y: 0 }, 2, grande)?.d, d);
});

test("laço pega os centros dentro e mover leva centro e ponta", () => {
  const lista = [b(1, 1, { x: 10, y: 10 }), b(2, 2, { x: 50, y: 5 }), b(3, 3, { x: 30, y: 40, px: 60, py: 70 })];
  assert.deepEqual(dentroDoLaco(lista, { x: 60, y: 45 }, { x: 5, y: 8 }).map(d => d.id), [1, 3]);
  moverBaloes([lista[0], lista[2]], 2, -1);
  assert.deepEqual([lista[0].x, lista[0].y, lista[0].px], [12, 9, null]);
  assert.deepEqual([lista[2].x, lista[2].y, lista[2].px, lista[2].py], [32, 39, 62, 69]);
});
