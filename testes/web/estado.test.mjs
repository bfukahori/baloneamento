// estado.js: o desfazer/refazer de um giro (a rotação volta com a foto, como o voltar do programa).
import test from "node:test";
import assert from "node:assert/strict";
import { estado, reiniciar, mudou, voltar, rotacaoDoPasso } from "../../docs/app/estado.js";
import { girarFolha, somarGiro } from "../../docs/app/zonas.js";

test("desfazer um giro devolve a rotação da foto (e os balões de antes); refazer gira de novo", () => {
  reiniciar("exemplo.pdf", [[600, 400], [600, 400]]);
  estado.baloes.push({ id: 1, n: 1, pag: 0, x: 10, y: 20, px: 30, py: 40 });
  mudou();
  assert.equal(rotacaoDoPasso(1), null);                                     // nada para refazer
  girarFolha(estado, 0, 90, 600, 400);
  estado.rotacao = somarGiro(estado.rotacao, 0, 90);
  mudou();
  assert.deepEqual(rotacaoDoPasso(-1), {});                                  // o app vê antes de voltar que o passo gira
  assert.ok(voltar(-1));
  assert.deepEqual(estado.rotacao, {});
  assert.deepEqual([estado.baloes[0].x, estado.baloes[0].y, estado.baloes[0].px, estado.baloes[0].py], [10, 20, 30, 40]);
  assert.deepEqual(rotacaoDoPasso(1), { 0: 90 });
  assert.ok(voltar(1));
  assert.deepEqual(estado.rotacao, { 0: 90 });
  assert.deepEqual([estado.baloes[0].x, estado.baloes[0].y], [380, 10]);
  assert.deepEqual(rotacaoDoPasso(-2), {});                                  // a foto do desenho aberto: sem giro
  reiniciar();
  assert.deepEqual(estado.rotacao, {});
  assert.equal(rotacaoDoPasso(-1), null);
});
