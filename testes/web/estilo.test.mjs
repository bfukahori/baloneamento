import test from "node:test";
import assert from "node:assert/strict";
import { efetivo, estiloCompleto, estiloMostrado, aplicarEstilo, colarEstilo, restaurarEstilo, igualarTodos, limparEstilos }
  from "../../docs/app/baloes.js";
import { ESTILO_PADRAO } from "../../docs/app/geometria.js";

const b = (id, extra = {}) => ({ id, n: id, pag: 0, x: 0, y: 0, ...extra });
const desenho = (baloes, sel = []) => ({ baloes, estilo: { ...ESTILO_PADRAO }, sel: new Set(sel) });

test("efetivo: o do desenho com o próprio do balão por cima", () => {
  const e = desenho([b(1, { estilo: { cor: "#0050ff" } }), b(2)]);
  assert.equal(efetivo(e.baloes[0], e.estilo).cor, "#0050ff");
  assert.equal(efetivo(e.baloes[0], e.estilo).diametro, 7);
  assert.deepEqual(efetivo(e.baloes[1], e.estilo), ESTILO_PADRAO);
});

test("aplicarEstilo sem seleção: muda o desenho e tira a chave de todos", () => {
  const e = desenho([b(1, { estilo: { diametro: 9, cor: "#000000" } }), b(2, { estilo: { diametro: 5 } }), b(3)]);
  assert.equal(aplicarEstilo(e, "diametro", 10), "todos");
  assert.equal(e.estilo.diametro, 10);
  assert.deepEqual(e.baloes[0].estilo, { cor: "#000000" });
  assert.equal(e.baloes[1].estilo, undefined);        // ficou vazio: some
  assert.equal(efetivo(e.baloes[2], e.estilo).diametro, 10);
  assert.equal(ESTILO_PADRAO.diametro, 7);            // o exportado não muda
});

test("aplicarEstilo com seleção: só nos selecionados", () => {
  const e = desenho([b(1), b(2), b(3)], [2, 3]);
  assert.equal(aplicarEstilo(e, "cor", "#008a3e"), "sel");
  assert.equal(e.estilo.cor, ESTILO_PADRAO.cor);
  assert.equal(e.baloes[0].estilo, undefined);
  assert.deepEqual(e.baloes[1].estilo, { cor: "#008a3e" });
  assert.deepEqual(e.baloes[2].estilo, { cor: "#008a3e" });
  assert.equal(estiloMostrado(e).cor, "#008a3e");     // 1º selecionado na ordem em que foram postos
  e.sel = new Set();
  assert.equal(estiloMostrado(e).cor, ESTILO_PADRAO.cor);
});

test("limpeza: chave igual ao padrão do desenho não fica no balão", () => {
  const e = desenho([b(1, { estilo: { forma: "Losango" } }), b(2)], [1]);
  aplicarEstilo(e, "forma", ESTILO_PADRAO.forma);       // volta ao do desenho → sai do balão
  assert.equal(e.baloes[0].estilo, undefined);
  e.baloes[1].estilo = { numero: 3.5, cor: "#000000" };
  limparEstilos(e);
  assert.deepEqual(e.baloes[1].estilo, { cor: "#000000" });
});

test("colarEstilo guarda só as diferenças", () => {
  const e = desenho([b(1, { estilo: { cor: "#0050ff", diametro: 9 } }), b(2, { estilo: { forma: "Quadrado" } }), b(3)]);
  const copiado = efetivo(e.baloes[0], e.estilo);
  e.sel = new Set([2, 3]);
  assert.equal(colarEstilo(e, copiado), true);
  assert.deepEqual(e.baloes[1].estilo, { cor: "#0050ff", diametro: 9 });
  assert.deepEqual(e.baloes[2].estilo, { cor: "#0050ff", diametro: 9 });
  colarEstilo(e, { ...e.estilo });                      // copiado igual ao desenho: tira o estilo próprio
  assert.equal(e.baloes[1].estilo, undefined);
  assert.equal(colarEstilo(e, null), false);
});

test("restaurarEstilo: os selecionados voltam ao padrão", () => {
  const e = desenho([b(1, { estilo: { cor: "#000000" } }), b(2, { estilo: { cor: "#000000" } })], [2]);
  restaurarEstilo(e);
  assert.deepEqual(e.baloes[0].estilo, { cor: "#000000" });
  assert.equal(e.baloes[1].estilo, undefined);
});

test("igualarTodos: o selecionado vira o padrão e todos ficam iguais", () => {
  const e = desenho([b(1, { estilo: { cor: "#000000" } }), b(2, { estilo: { diametro: 12, forma: "Hexágono" } }), b(3)], [2]);
  const objeto = e.estilo;
  assert.equal(igualarTodos(e), true);
  assert.equal(e.estilo, objeto);                       // no mesmo objeto
  assert.equal(e.estilo.diametro, 12);
  assert.equal(e.estilo.forma, "Hexágono");
  assert.ok(e.baloes.every(d => d.estilo === undefined));
  e.sel = new Set();
  assert.equal(igualarTodos(e), false);
});

test("estiloCompleto: completa com o padrão, ignora chave estranha e aceita o formato antigo", () => {
  assert.deepEqual(estiloCompleto(), ESTILO_PADRAO);
  assert.notEqual(estiloCompleto(), ESTILO_PADRAO);
  assert.deepEqual(estiloCompleto({ diametro: 9, xyz: 1 }), { ...ESTILO_PADRAO, diametro: 9 });
  const antigo = estiloCompleto({ fundo: false, cor: "#000000", linha: 0.5, seta: 4 });
  assert.equal(antigo.preenchido, false);
  assert.equal(antigo.cor_numero, "#000000");
  assert.equal(antigo.contorno, 0.5);
  assert.equal(antigo.largura_seta, 2.6);
  assert.deepEqual(estiloCompleto("lixo"), ESTILO_PADRAO);
});
