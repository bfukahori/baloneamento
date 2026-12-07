import test from "node:test";
import assert from "node:assert/strict";
import { T, definirIdioma, idiomaAtual, idiomaDoNavegador, localDoIdioma } from "../../docs/app/textos.js";

test("T: a tradução com os {campos} preenchidos; sem tradução, o português", t => {
  t.after(() => definirIdioma("pt"));
  definirIdioma("en", { "Abrindo {nome}…": "Opening {nome}…", "Salvar": "Save" });
  assert.equal(idiomaAtual(), "en");
  assert.equal(T("Salvar"), "Save");
  assert.equal(T("Abrindo {nome}…", { nome: "placa.pdf" }), "Opening placa.pdf…");
  assert.equal(T("Fechar"), "Fechar");
  assert.equal(T("Folha {n}", { n: 2 }), "Folha 2");
});

test("T: a tradução que erra um campo vale o português, como o tr do programa", t => {
  t.after(() => definirIdioma("pt"));
  definirIdioma("de", { "Excluir {n} balão(ões)?": "{k} Ballons löschen?", "Vazio": "" });
  assert.equal(T("Excluir {n} balão(ões)?", { n: 3 }), "Excluir 3 balão(ões)?");
  assert.equal(T("Vazio"), "Vazio");               // tradução vazia = sem tradução
});

test("português e idioma fora da lista: sem tradução", t => {
  t.after(() => definirIdioma("pt"));
  definirIdioma("pt", { "Salvar": "Save" });
  assert.equal(T("Salvar"), "Salvar");
  definirIdioma("xx", { "Salvar": "Save" });
  assert.equal(idiomaAtual(), "pt");
  assert.equal(T("Salvar"), "Salvar");
});

test("idioma do navegador: a parte antes do '-', se estiver nos IDIOMAS; senão o português", () => {
  assert.equal(idiomaDoNavegador("de-AT"), "de");
  assert.equal(idiomaDoNavegador("AR"), "ar");
  assert.equal(idiomaDoNavegador("eo"), "pt");
  assert.equal(idiomaDoNavegador("ca-ES"), "pt");
  assert.equal(idiomaDoNavegador(""), "pt");
  assert.equal(idiomaDoNavegador(undefined), idiomaDoNavegador(globalThis.navigator?.language));
});

test("nome do idioma para datas e vírgula decimal, como o LOCAL_QT", () => {
  assert.equal(localDoIdioma("pt"), "pt-BR");
  assert.equal(localDoIdioma("zh"), "zh-CN");
  assert.equal(localDoIdioma("de"), "de");
  assert.equal(new Intl.NumberFormat(localDoIdioma("de")).format(1.5), "1,5");
  assert.equal(new Intl.NumberFormat(localDoIdioma("en")).format(1.5), "1.5");
});
