// zonas.js contra o motor: os casos de geometria_zona e girar_ponto vêm de testes/zonas_casos.py; o resto, como o
// zona_em, novo_balao, renumerar_zona e excluir_zona do programa.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import { definirLarguras } from "../../docs/app/geometria.js";
import { ZONA, idZona, nomeZona, geometriaZona, girarPonto, zonaEm, novoBalao, criarZona, renumerarZona, nomearZona,
  excluirZona, baloesDaZona, girarFolha, rotacaoNormal, somarGiro, mesmaRotacao } from "../../docs/app/zonas.js";
import { PADROES } from "../../docs/app/opcoes.js";

const { larguras, casos, giros } = JSON.parse(fs.readFileSync(new URL("zonas_casos.json", import.meta.url), "utf8"));
definirLarguras(larguras);

// Igual com tolerância de 0,01 nos números (listas e objetos comparados item a item).
function perto(a, b, onde) {
  if (typeof a === "number" && typeof b === "number") return assert.ok(Math.abs(a - b) <= 0.01, `${onde}: ${a} × ${b}`);
  if (Array.isArray(a) && Array.isArray(b)) {
    assert.equal(a.length, b.length, onde);
    return a.forEach((x, i) => perto(x, b[i], `${onde}[${i}]`));
  }
  assert.deepEqual(a, b, onde);
}

test("ZONA vem das opções zona_* (sem nada guardado, os padrões)", () => {
  for (const [k, v] of Object.entries(PADROES)) if (k.startsWith("zona_")) assert.equal(ZONA[k.slice(5)], v, k);
});

test("geometriaZona igual ao motor (6 posições, 3 etiquetas, número e letra, nomes com e sem acento)", () => {
  assert.equal(casos.length, 540);
  for (const { z, ez, g } of casos) {
    const j = geometriaZona(z, ez);
    for (const k of Object.keys(g)) perto(j[k], g[k], `${k} (${ez.pos}, ${ez.etiqueta}, ${ez.id}, ${z.nome || ez.nome || "-"})`);
  }
});

test("girarPonto igual ao motor (0, 90, 180, 270 e fora da volta)", () => {
  for (const { x, y, w, h, graus, p } of giros) perto(girarPonto(x, y, w, h, graus), p, `${graus}° (${x}, ${y})`);
});

test("nome e identificação da zona", () => {
  assert.equal(nomeZona({ n: 2 }), "Zona 2");
  assert.equal(nomeZona({ n: 28 }, { ...ZONA, id: "letra" }), "Zona AB");
  assert.equal(nomeZona({ n: 3 }, { ...ZONA, nome: "Vista" }), "Vista 3");
  assert.equal(nomeZona({ n: 3, nome: "Corte A-A" }, { ...ZONA, nome: "Vista" }), "Corte A-A");
  assert.deepEqual([1, 26, 27, 52, 703].map(n => idZona(n, { ...ZONA, id: "letra" })), ["A", "Z", "AA", "AZ", "AAA"]);
});

const zona = (n, rect, pag = 0) => ({ n, pag, rect });
const b = (n, zona = undefined) => ({ id: n * 10 + (zona ?? 0), n, pag: 0, x: 0, y: 0, ...(zona ? { zona } : {}) });

test("novoBalao: sem zona, dentro da zona, fora das zonas e zona dentro de zona", () => {
  const e = { pagina: 0, proximo: 7, zonas: [], baloes: [b(1), b(6)] };
  assert.deepEqual(novoBalao(e, 10, 20), { n: 7, pag: 0, x: 10, y: 20, px: 10, py: 20 });
  e.zonas = [zona(1, [0, 0, 500, 500]), zona(2, [100, 100, 200, 200]), zona(3, [0, 0, 50, 50], 1)];
  e.baloes.push(b(1, 2), b(4, 2), b(9, 1));
  assert.deepEqual(novoBalao(e, 150, 150), { n: 5, zona: 2, pag: 0, x: 150, y: 150, px: 150, py: 150 });   // a menor vale
  assert.equal(novoBalao(e, 300, 300).zona, 1);
  assert.equal(novoBalao(e, 300, 300).n, 10);
  assert.equal(novoBalao(e, 600, 10), null);                                // fora de todas as zonas
  assert.equal(novoBalao(e, 10, 10, 1).zona, 3);                            // a zona de outra folha
  assert.equal(novoBalao(e, 10, 10, 1).n, 1);
  assert.equal(novoBalao(e, 60, 10, 1), null);
});

test("zonaEm: a menor que contém o ponto, só na folha dada, com a borda dentro", () => {
  const zs = [zona(1, [0, 0, 500, 500]), zona(2, [100, 100, 200, 200])];
  assert.equal(zonaEm(zs, 0, 100, 200).n, 2);
  assert.equal(zonaEm(zs, 0, 99, 200).n, 1);
  assert.equal(zonaEm(zs, 1, 150, 150), null);
});

test("criar, renumerar (troca com a outra), nomear e excluir a zona", () => {
  const e = { zonas: [], baloes: [b(1, 1), b(2, 1), b(1, 2), b(5)] };
  assert.equal(criarZona(e, 0, [0, 0, 10, 10]), 1);
  assert.equal(criarZona(e, 1, [0, 0, 20, 20]), 2);
  const [z1, z2] = e.zonas;
  assert.equal(renumerarZona(e, z1, 1), false);
  assert.ok(renumerarZona(e, z1, 2));                                       // a zona 2 já existe: as duas trocam
  assert.deepEqual([z1.n, z2.n], [2, 1]);
  assert.deepEqual(e.baloes.map(x => x.zona ?? null), [2, 2, 1, null]);
  renumerarZona(e, z1, 7);                                                  // número livre: só ela muda
  assert.deepEqual(e.baloes.map(x => x.zona ?? null), [7, 7, 1, null]);
  nomearZona(z1, "  Vista frontal ");
  assert.equal(z1.nome, "Vista frontal");
  nomearZona(z1, "   ");
  assert.ok(!("nome" in z1));
  assert.equal(baloesDaZona(e, z1).length, 2);
  excluirZona(e, z1);
  assert.deepEqual(e.zonas, [z2]);
  assert.deepEqual(e.baloes.map(x => x.zona ?? null), [1, null]);
});

test("girarFolha: balões (centro e ponta) e zonas da folha giram; os das outras folhas, não", () => {
  const e = { baloes: [{ pag: 0, x: 10, y: 20, px: 30, py: 40 }, { pag: 0, x: 5, y: 6, px: null, py: null },
    { pag: 1, x: 10, y: 20, px: 30, py: 40 }], zonas: [{ n: 1, pag: 0, rect: [10, 20, 110, 70] }, { n: 2, pag: 1, rect: [1, 2, 3, 4] }] };
  girarFolha(e, 0, 90, 600, 400);                                           // folha 600 × 400 vira 400 × 600
  assert.deepEqual([e.baloes[0].x, e.baloes[0].y, e.baloes[0].px, e.baloes[0].py], [380, 10, 360, 30]);
  assert.deepEqual([e.baloes[1].x, e.baloes[1].y, e.baloes[1].px, e.baloes[1].py], [394, 5, null, null]);
  assert.deepEqual(e.baloes[2], { pag: 1, x: 10, y: 20, px: 30, py: 40 });
  assert.deepEqual(e.zonas[0].rect, [330, 10, 380, 110]);                  // retângulo de novo com x0 < x1 e y0 < y1
  assert.deepEqual(e.zonas[1].rect, [1, 2, 3, 4]);
  girarFolha(e, 0, 270, 400, 600);                                          // à esquerda volta ao que era
  assert.deepEqual([e.baloes[0].x, e.baloes[0].y, e.baloes[0].px, e.baloes[0].py], [10, 20, 30, 40]);
  assert.deepEqual(e.zonas[0].rect, [10, 20, 110, 70]);
});

test("rotação como o motor guarda: de 0 a 359, sem as folhas em 0", () => {
  assert.deepEqual(rotacaoNormal({ 0: 360, 1: -90, 2: 450 }), { 1: 270, 2: 90 });
  assert.deepEqual(somarGiro({}, 0, 90), { 0: 90 });
  assert.deepEqual(somarGiro({ 0: 270, 1: 90 }, 0, 90), { 1: 90 });
  assert.deepEqual(somarGiro({ 0: 90 }, 0, 270), {});
  assert.ok(mesmaRotacao({ 0: 360 }, {}));
  assert.ok(mesmaRotacao({ "1": 90 }, { 1: 90 }));
  assert.ok(!mesmaRotacao({ 0: 90 }, { 0: 270 }));
  assert.ok(!mesmaRotacao({ 0: 90 }, { 0: 90, 1: 180 }));
});
