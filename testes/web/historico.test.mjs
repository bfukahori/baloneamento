import test from "node:test";
import assert from "node:assert/strict";
import { novoHistorico, guardar, voltar, quebrarMarca, remendar } from "../../docs/app/historico.js";

const passos = (...fotos) => { const h = novoHistorico(); for (const f of fotos) guardar(h, f); return h; };

test("guardar, desfazer e refazer", () => {
  const h = passos("a", "b", "c");
  assert.equal(h.i, 2);
  assert.equal(voltar(h, -1), "b");
  assert.equal(voltar(h, -1), "a");
  assert.equal(voltar(h, -1), null);   // fora do intervalo: ignora
  assert.equal(h.i, 0);
  assert.equal(voltar(h, 1), "b");
  assert.equal(voltar(h, 1), "c");
  assert.equal(voltar(h, 1), null);
});

test("desfazer depois de um novo passo apaga o futuro", () => {
  const h = passos("a", "b", "c");
  voltar(h, -1);
  voltar(h, -1);
  guardar(h, "d");
  assert.deepEqual(h.pilha, ["a", "d"]);
  assert.equal(voltar(h, 1), null);
  assert.equal(voltar(h, -1), "a");
});

test("marca repetida mescla no último passo", () => {
  const h = passos("aberto");
  guardar(h, "m1", "mover");
  guardar(h, "m2", "mover");
  guardar(h, "m3", "mover");
  assert.deepEqual(h.pilha, ["aberto", "m3"]);
  assert.equal(voltar(h, -1), "aberto");
});

test("não mescla: no 1º passo, sem marca, marca diferente, fora do fim, depois de quebrar", () => {
  const h = novoHistorico();
  guardar(h, "x", "mover");
  guardar(h, "y", "mover");                 // i era 0: não mescla com o 1º passo
  assert.deepEqual(h.pilha, ["x", "y"]);
  guardar(h, "z");
  guardar(h, "w");                          // sem marca nunca mescla
  guardar(h, "s1", "todos:cor");
  guardar(h, "s2", "todos:numero");         // marca diferente
  assert.equal(h.pilha.length, 6);
  quebrarMarca(h);
  guardar(h, "s3", "todos:numero");         // seleção no meio: passo novo
  assert.equal(h.pilha.length, 7);
  voltar(h, -1);
  guardar(h, "s4", "todos:numero");         // voltar zera a marca: não mescla
  assert.deepEqual(h.pilha.slice(-2), ["s2", "s4"]);
});

test("estado: mudou grava, voltar restaura balões e estilo, tira a seleção e recalcula o próximo nº", async () => {
  const E = await import("../../docs/app/estado.js");
  const { estado } = E;
  E.reiniciar("x.pdf", [[100, 100]]);
  const estiloObj = estado.estilo;
  estado.baloes.push(E.darId({ n: 1, pag: 0, x: 1, y: 1, px: 1, py: 1 }));
  estado.proximo = 2;
  E.mudou();
  estado.baloes.push(E.darId({ n: 2, pag: 0, x: 5, y: 5, px: 5, py: 5 }));
  estado.estilo.cor = "#00ff00";
  E.mudou();
  E.selecionar([estado.baloes[1]]);
  estado.proximo = 9;
  assert.ok(E.voltar(-1));
  assert.equal(estado.baloes.length, 1);
  assert.equal(estado.estilo, estiloObj);
  assert.equal(estado.estilo.cor, "#d00000");
  assert.equal(estado.sel.size, 0);
  assert.equal(estado.proximo, 2);
  assert.ok(E.voltar(-1));
  assert.equal(estado.baloes.length, 0);
  assert.ok(!E.voltar(-1));
  assert.ok(E.voltar(1) && E.voltar(1));
  assert.equal(estado.baloes.length, 2);
  assert.equal(estado.estilo.cor, "#00ff00");
  // setas seguidas = 1 desfazer; selecionar no meio separa
  estado.baloes[0].x += 1; E.mudou("mover");
  estado.baloes[0].x += 1; E.mudou("mover");
  E.selecionar([estado.baloes[0]]);
  estado.baloes[0].x += 1; E.mudou("mover");
  E.voltar(-1);
  assert.equal(estado.baloes[0].x, 3);
  E.voltar(-1);
  assert.equal(estado.baloes[0].x, 1);
});

test("remendar corrige os passos guardados", () => {
  const h = passos(JSON.stringify({ b: [] }), JSON.stringify({ b: [{ id: 1 }] }), JSON.stringify({ b: [{ id: 1 }, { id: 2 }] }));
  const antes = h.pilha[0];
  remendar(h, o => { const d = o.b.find(x => x.id === 1); if (!d) return false; d.cota = "10"; return true; });
  assert.equal(h.pilha[0], antes);
  assert.equal(JSON.parse(h.pilha[1]).b[0].cota, "10");
  assert.equal(JSON.parse(h.pilha[2]).b[0].cota, "10");
});

test("estado: a cota que chega depois entra no histórico mesmo com o balão desfeito ou excluído", async () => {
  const E = await import("../../docs/app/estado.js");
  const { estado } = E;
  // desfeito: o Refazer traz o balão com a cota
  E.reiniciar("x.pdf", [[100, 100]]);
  const d = E.darId({ n: 1, pag: 0, x: 1, y: 1, px: 1, py: 1 });
  estado.baloes.push(d);
  E.mudou();
  E.voltar(-1);
  assert.equal(E.receberCota(d.id, "12,5"), null);
  assert.ok(E.voltar(1));
  assert.equal(estado.baloes[0].cota, "12,5");
  // excluído: nada na tela, mas o Desfazer da exclusão traz a cota
  E.reiniciar("x.pdf", [[100, 100]]);
  const e = E.darId({ n: 1, pag: 0, x: 1, y: 1, px: 1, py: 1 });
  estado.baloes.push(e);
  E.mudou();
  estado.baloes = [];
  E.mudou(null, true);
  assert.equal(E.receberCota(e.id, "8"), null);
  assert.ok(E.voltar(-1));
  assert.equal(estado.baloes[0].cota, "8");
  // balão na tela: recebe; cota já digitada não é trocada
  const f = estado.baloes[0];
  assert.equal(E.receberCota(f.id, "9"), null);
  assert.equal(f.cota, "8");
  delete f.cota;
  assert.equal(E.receberCota(f.id, "9"), f);
  assert.equal(f.cota, "9");
});

test("estado: as fotos do histórico só levam os campos do balão (sem estado do visor)", async () => {
  const E = await import("../../docs/app/estado.js");
  const { estado } = E;
  E.reiniciar("x.pdf", [[100, 100]]);
  estado.baloes.push(E.darId({ n: 1, pag: 0, x: 1, y: 1, px: 1, py: 1 }));
  E.mudou();
  E.mudou();
  E.voltar(-1);
  assert.ok(!("refazendo" in estado.baloes[0]));
  assert.deepEqual(Object.keys(estado.baloes[0]).sort(), ["id", "n", "pag", "px", "py", "x", "y"]);
});
