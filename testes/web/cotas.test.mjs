// cotas.js contra o motor: os casos vêm de testes/cotas_casos.py (motor.limites e motor.numero_br de verdade).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import { limites, numeroBr, TIPOS, ESPECIAIS } from "../../docs/app/cotas.js";

const { casos, numeros, tipos, especiais } = JSON.parse(fs.readFileSync(new URL("cotas_casos.json", import.meta.url), "utf8"));

test("limites igual ao motor", () => {
  assert.ok(casos.length > 30);
  for (const c of casos) assert.deepEqual(limites(c.cota, c.tol), [c.min, c.max], `${c.cota} | ${c.tol}`);
});

test("numeroBr igual ao motor (separador e casas 0–4)", () => {
  for (const c of casos)
    for (const [k, [a, b]] of Object.entries(c.textos)) {
      const sep = k[0], casas = Number(k.slice(1));
      assert.equal(numeroBr(c.min, sep, casas), a, `mín de ${c.cota} | ${c.tol} (${k})`);
      assert.equal(numeroBr(c.max, sep, casas), b, `máx de ${c.cota} | ${c.tol} (${k})`);
    }
  for (const n of numeros)
    for (const [k, t] of Object.entries(n.textos)) {
      const v = Object.is(n.v, 0) && t.startsWith("-") ? -0 : n.v;
      assert.equal(numeroBr(v, k[0], Number(k.slice(1))), t, `${n.v} (${k})`);
    }
});

test("Ø10 com ±0,1 dá 9,9 e 10,1", () => {
  const [mn, mx] = limites("Ø10", "±0,1");
  assert.equal(numeroBr(mn), "9,9");
  assert.equal(numeroBr(mx), "10,1");
  assert.deepEqual(limites("2 x Ø10 ±0,1", "").map(v => numeroBr(v)), ["9,9", "10,1"]);
  assert.deepEqual(limites("texto sem número", ""), [null, null]);
  assert.equal(numeroBr(null), "");
});

test("Tipo e Especial: as mesmas opções do motor", () => {
  assert.deepEqual(TIPOS, tipos);
  assert.deepEqual(ESPECIAIS, especiais);
});
