import test from "node:test";
import assert from "node:assert/strict";
import { T, definirIdioma, idiomaAtual, idiomaDoNavegador, idiomaDoEndereco, idiomaEscolhido, localDoIdioma } from "../../docs/app/textos.js";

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

test("?lang= do endereço: só os códigos dos IDIOMAS", () => {
  assert.equal(idiomaDoEndereco("?lang=en"), "en");
  assert.equal(idiomaDoEndereco("?x=1&lang=AR"), "ar");
  assert.equal(idiomaDoEndereco("?lang=pt"), "pt");
  assert.equal(idiomaDoEndereco("?lang=eo"), null);
  assert.equal(idiomaDoEndereco("?lang=toString"), null);
  assert.equal(idiomaDoEndereco("?lang="), null);
  assert.equal(idiomaDoEndereco(""), null);
  assert.equal(idiomaDoEndereco(undefined), idiomaDoEndereco(globalThis.location?.search));
});

// endereço e localStorage falsos, postos só durante o teste
function comPagina(busca, guardado, f) {
  const antes = ["location", "localStorage"].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  const m = new Map(guardado == null ? [] : [["op_idioma", JSON.stringify(guardado)]]);
  Object.defineProperty(globalThis, "location", { value: { search: busca }, configurable: true, writable: true });
  Object.defineProperty(globalThis, "localStorage", { value: { getItem: k => (m.has(k) ? m.get(k) : null), setItem() {} },
    configurable: true, writable: true });
  try { return f(); } finally {
    for (const [k, d] of antes) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
  }
}

test("idioma escolhido: o das Configurações manda; sem ele, o ?lang=; sem ele, o do navegador", () => {
  assert.equal(comPagina("?lang=en", null, idiomaEscolhido), "en");
  assert.equal(comPagina("?lang=en", "de", idiomaEscolhido), "de");
  assert.equal(comPagina("?lang=eo", null, idiomaEscolhido), idiomaDoNavegador());
  assert.equal(comPagina("", null, idiomaEscolhido), idiomaDoNavegador());
});
