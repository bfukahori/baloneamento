import test from "node:test";
import assert from "node:assert/strict";
import { SECOES, OPCOES_DA_SECAO, estiloInicial, mesmoEstilo, valoresIniciais, padroesDaSecao, opcoesMudadas }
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

test("cada opção do programa (menos as que o site não tem) está em uma seção só", () => {
  const todas = Object.values(OPCOES_DA_SECAO).flat().filter(k => k !== "idioma" && k !== "tema");
  assert.deepEqual([...todas].sort(), Object.keys(PADROES).sort());
  assert.equal(new Set(todas).size, todas.length);
  assert.deepEqual(SECOES.map(s => s[0]), Object.keys(OPCOES_DA_SECAO));
  assert.ok(!SECOES.some(s => s[1] === "Atualizações"));
});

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

test("padroesDaSecao volta só a seção aberta; o estilo dos balões não muda", () => {
  const v = { ...PADROES, idioma: "fr", tema: "claro", qtd_recentes: 3, numero_inicial: 50, zona_nome: "Vista",
    zona_cor: "#d00000", casas: 2, dicas: false };
  const z = padroesDaSecao("zonas", v, { idioma: "pt", tema: "escuro" });
  assert.equal(z.zona_nome, "");
  assert.equal(z.zona_cor, PADROES.zona_cor);
  assert.equal(z.casas, 2);                         // de outra seção: fica
  assert.equal(z.numero_inicial, 50);
  assert.equal(v.zona_nome, "Vista");              // cópia: o original não muda
  const g = padroesDaSecao("geral", v, { idioma: "pt", tema: "escuro" });
  assert.deepEqual([g.idioma, g.tema, g.qtd_recentes], ["pt", "escuro", 10]);
  assert.equal(g.zona_nome, "Vista");
  const b = padroesDaSecao("baloes", v, { idioma: "pt", tema: "escuro" });
  assert.equal(b.numero_inicial, 1);
  assert.equal(b.idioma, "fr");
  assert.equal(padroesDaSecao("comportamento", v, { idioma: "pt", tema: "escuro" }).dicas, true);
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
