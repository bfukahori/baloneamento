import test from "node:test";
import assert from "node:assert/strict";
import { estiloInicial, mesmoEstilo, valoresIniciais, padroes, opcoesMudadas }
  from "../../docs/app/config.js";
import { estiloParaOsProximos, efetivo } from "../../docs/app/baloes.js";
import { PADROES, op, gravarOp } from "../../docs/app/opcoes.js";
import { ESTILO_PADRAO } from "../../docs/app/geometria.js";
import { IDIOMAS, idiomaDoNavegador } from "../../docs/app/textos.js";

// No fim de cada teste que grava, as opções gravadas aqui voltam ao padrão e o estilo guardado sai. Só estas: a cópia em
// memória do opcoes.js vale antes do localStorage, e o opcoes.test.mjs lê outras (dpi_padrao, casas…) de um falso.
const GRAVADAS = ["medicoes", "qtd_recentes", "zona_etiqueta"];
function restaurar() {
  for (const k of GRAVADAS) gravarOp(k, PADROES[k]);
  gravarOp("estilo", undefined);
}

test("estiloInicial: sem nada guardado, o estilo original; guardado, completado (e no formato antigo)", t => {
  t.after(restaurar);
  assert.deepEqual(estiloInicial(), ESTILO_PADRAO);
  gravarOp("estilo", { forma: "Hexágono", diametro: 9 });
  assert.deepEqual(estiloInicial(), { ...ESTILO_PADRAO, forma: "Hexágono", diametro: 9 });
  gravarOp("estilo", { fundo: true, cor: "#0050ff" });            // o formato antigo, como o estilo_completo
  const e = estiloInicial();
  assert.equal(e.preenchido, true);
  assert.equal(e.cor_numero, "#0050ff");
  assert.notEqual(estiloInicial(), estiloInicial());               // cópia nova a cada vez
  gravarOp("estilo", "estragado");
  assert.deepEqual(estiloInicial(), ESTILO_PADRAO);
});

test("mesmoEstilo compara as chaves do estilo", () => {
  assert.ok(mesmoEstilo({ ...ESTILO_PADRAO }, ESTILO_PADRAO));
  assert.ok(!mesmoEstilo({ ...ESTILO_PADRAO, cor: "#000000" }, ESTILO_PADRAO));
});

test("valoresIniciais: as opções gravadas, o idioma e o tema", t => {
  t.after(restaurar);
  gravarOp("medicoes", 3);
  const v = valoresIniciais({ idioma: "de", tema: "claro" });
  assert.equal(v.medicoes, 3);
  assert.equal(v.qtd_recentes, PADROES.qtd_recentes);
  assert.equal(v.idioma, "de");
  assert.equal(v.tema, "claro");
  for (const k of Object.keys(PADROES)) assert.ok(k in v, k);
});

test("padroes: todas as opções da janela voltam (o idioma e o tema, os do site)", () => {
  const p = padroes({ idioma: "pt", tema: "escuro" });
  assert.deepEqual(p, { ...PADROES, idioma: "pt", tema: "escuro" });
  assert.ok(!("estilo" in p));                       // o estilo dos balões não muda
  assert.ok(!("lembrar_pasta" in p) && !("atualizar_auto" in p) && !("pasta_saida" in p));
});

test("opcoesMudadas: só o que difere do gravado", t => {
  t.after(restaurar);
  const v = valoresIniciais({ idioma: "pt", tema: "escuro" });
  assert.deepEqual(opcoesMudadas(v), []);
  v.qtd_recentes = 2;
  v.zona_etiqueta = "caixa";
  assert.deepEqual(opcoesMudadas(v), [["qtd_recentes", 2], ["zona_etiqueta", "caixa"]]);
  for (const [k, x] of opcoesMudadas(v)) gravarOp(k, x);
  assert.deepEqual(opcoesMudadas(v), []);
  assert.equal(op("qtd_recentes"), 2);
});

test("estiloParaOsProximos: os já postos ficam como estavam, os próximos saem com o novo", () => {
  const b = (id, extra = {}) => ({ id, n: id, pag: 0, x: 0, y: 0, ...extra });
  const estilo = { ...ESTILO_PADRAO };
  const e = { baloes: [b(1), b(2, { estilo: { cor: "#008a3e" } }), b(3, { estilo: { diametro: 12 } })], estilo, sel: new Set() };
  const antes = e.baloes.map(d => efetivo(d, e.estilo));
  const novo = { ...ESTILO_PADRAO, cor: "#0050ff", diametro: 9, forma: "Quadrado" };
  assert.equal(estiloParaOsProximos(e, novo), true);
  assert.deepEqual(e.baloes.map(d => efetivo(d, e.estilo)), antes);       // nenhum balão posto mudou
  assert.equal(e.estilo, estilo);                                          // no mesmo objeto
  assert.deepEqual(e.estilo, novo);                                        // o próximo sai com o novo
  assert.deepEqual(e.baloes[1].estilo, { cor: "#008a3e", diametro: 7, forma: "Círculo" });   // o próprio fica
  assert.equal(estiloParaOsProximos(e, novo), false);                     // igual: nada muda
  // voltando ao estilo de antes, os balões sem estilo próprio deixam de guardar as chaves (iguais ao desenho)
  estiloParaOsProximos(e, { ...ESTILO_PADRAO });
  assert.deepEqual(e.baloes.map(d => efetivo(d, e.estilo)), antes);
  assert.equal(e.baloes[0].estilo, undefined);
});

test("idioma do navegador: a parte antes do '-', se for um dos 26; senão português", () => {
  assert.equal(Object.keys(IDIOMAS).length, 26);
  assert.equal(idiomaDoNavegador("pt-BR"), "pt");
  assert.equal(idiomaDoNavegador("de-AT"), "de");
  assert.equal(idiomaDoNavegador("zh-CN"), "zh");
  assert.equal(idiomaDoNavegador("xx-YY"), "pt");
  assert.equal(idiomaDoNavegador(""), "pt");
});
