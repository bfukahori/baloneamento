import test from "node:test";
import assert from "node:assert/strict";
import { PADROES, op, gravarOp, ouvirOp } from "../../docs/app/opcoes.js";

// localStorage falso em memória, posto só durante o teste (os outros testes rodam sem ele)
function comArmazenamento(armazenamento, f) {
  const antes = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { value: armazenamento, configurable: true, writable: true });
  try { return f(); } finally {
    if (antes) Object.defineProperty(globalThis, "localStorage", antes);
    else delete globalThis.localStorage;
  }
}

function memoria(inicial = {}) {
  const m = new Map(Object.entries(inicial));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
}

// No fim de cada teste que grava, tudo volta ao padrão: a cópia em memória do opcoes.js e o ZONA do zonas.js (zona_*)
// não vazam para os outros testes.
const restaurar = () => comArmazenamento(memoria(), () => { for (const [k, v] of Object.entries(PADROES)) gravarOp(k, v); });

test("sem nada guardado (e sem localStorage) vale o padrão do programa", () => {
  assert.equal(op("dpi_padrao"), 300);
  assert.equal(op("confirmar_excluir"), false);
  assert.equal(op("separador"), "auto");
  comArmazenamento(memoria(), () => {
    for (const [k, v] of Object.entries(PADROES)) assert.equal(op(k), v, k);
  });
  assert.ok(!("lembrar_pasta" in PADROES) && !("atualizar_auto" in PADROES));
});

test("o tipo do padrão é mantido: número, booleano e texto", t => {
  t.after(restaurar);
  comArmazenamento(memoria(), () => {
    assert.equal(gravarOp("raio_cota", "5.5"), 5.5);
    assert.equal(op("raio_cota"), 5.5);
    gravarOp("numero_inicial", 10);
    assert.strictEqual(op("numero_inicial"), 10);
    gravarOp("ler_cota", false);
    assert.strictEqual(op("ler_cota"), false);
    gravarOp("dicas", "false");
    assert.strictEqual(op("dicas"), false);
    gravarOp("tipo_padrao", "Nota");
    assert.strictEqual(op("tipo_padrao"), "Nota");
    gravarOp("zona_sep", "-");
    assert.strictEqual(op("zona_sep"), "-");
  });
  // guardado à mão, fora do tipo: converte quando dá, senão volta ao padrão
  comArmazenamento(memoria({ op_dpi_padrao: '"600"', op_casas: "abc", op_navegador_ctrl: '"false"', op_zona_nome: "42" }), () => {
    assert.strictEqual(op("dpi_padrao"), 600);
    assert.strictEqual(op("casas"), 0);
    assert.strictEqual(op("navegador_ctrl"), false);
    assert.strictEqual(op("zona_nome"), "42");
  });
});

test("localStorage que lança erro não quebra: vale o padrão e o gravado vale na sessão", t => {
  t.after(restaurar);
  const bravo = { getItem() { throw new Error("bloqueado"); }, setItem() { throw new Error("bloqueado"); } };
  comArmazenamento(bravo, () => {
    assert.equal(op("qualidade_padrao"), 92);
    assert.equal(gravarOp("qualidade_padrao", 50), 50);
    assert.equal(op("qualidade_padrao"), 50);
  });
  assert.equal(op("qualidade_padrao"), 50);           // sem localStorage nenhum, a cópia em memória continua
});

test("ouvirOp avisa a mudança e para de ouvir", t => {
  t.after(restaurar);
  comArmazenamento(memoria(), () => {
    const vistos = [];
    const parar = ouvirOp((k, v) => vistos.push([k, v]));
    gravarOp("casas", 2);
    parar();
    gravarOp("casas", 3);
    assert.deepEqual(vistos, [["casas", 2]]);
  });
});
