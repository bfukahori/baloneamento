import test from "node:test";
import assert from "node:assert/strict";
import { saidas, pedePasta, emZip, nomeLivre, nomeParaFormato, nomeEscolhido, paginasPor, semExtensao, mimeDe, disponivel,
  tamanhoImagem, dataCurta, textoErro, FORMATOS } from "../../docs/app/salvar.js";

test("nomes dos arquivos por folha: imagem e SVG de várias folhas saem um por folha, como o motor", () => {
  assert.deepEqual(saidas("placa - BALONEADO", "png", [0, 2]), ["placa - BALONEADO - folha 1.png", "placa - BALONEADO - folha 3.png"]);
  assert.deepEqual(saidas("p", "svg", [1, 2]), ["p - folha 2.svg", "p - folha 3.svg"]);
  assert.deepEqual(saidas("p", "jpg", [4]), ["p.jpg"]);              // uma folha: sem o " - folha"
  assert.deepEqual(saidas("p", "pdf", [0, 1, 2]), ["p.pdf"]);
  assert.deepEqual(saidas("p", "dxf", [0, 1]), ["p.dxf"]);           // o DXF conta só ele (as imagens vêm junto)
  assert.deepEqual(saidas("p - COTAS", "xlsx", [0, 1]), ["p - COTAS.xlsx"]);
});

test("pasta na janela do sistema: só quando sai mais de um arquivo (e sempre no DXF)", () => {
  assert.equal(pedePasta("pdf", [0, 1, 2]), false);
  assert.equal(pedePasta("png", [0]), false);
  assert.equal(pedePasta("png", [0, 1]), true);
  assert.equal(pedePasta("svg", [0, 1]), true);
  assert.equal(pedePasta("dxf", [0]), true);
  assert.equal(pedePasta("xlsx", [0, 1]), false);
});

test("download: até 3 arquivos um por um, mais que isso vira zip", () => {
  const n = k => Array.from({ length: k }, (_, i) => [`f${i}.png`, new Uint8Array(1)]);
  assert.equal(emZip(n(1)), false);
  assert.equal(emZip(n(3)), false);
  assert.equal(emZip(n(4)), true);
});

test("salvar com outro nome: o 1º (k) livre de todos os arquivos, sem diferenciar maiúsculas", () => {
  assert.equal(nomeLivre("p", "pdf", [0], new Set(["p.pdf"])), "p (2)");
  assert.equal(nomeLivre("p", "pdf", [0], new Set(["p.pdf", "p (2).pdf", "p (3).pdf"])), "p (4)");
  // várias folhas: basta um arquivo do conjunto existir para o nome não servir
  const existentes = new Set(["p - folha 1.png", "p (2) - folha 2.png"]);
  assert.equal(nomeLivre("p", "png", [0, 1], existentes), "p (3)");
  assert.equal(nomeLivre("P", "pdf", [0], new Set(["p (2).pdf"])), "P (3)");
  const cheia = new Set(Array.from({ length: 999 }, (_, k) => `p (${k + 1}).pdf`));
  assert.equal(nomeLivre("p", "pdf", [0], cheia), null);
});

test("nome ao trocar de formato: BALONEADO e COTAS, como o _formato do programa", () => {
  assert.equal(nomeParaFormato("", "pdf", "placa.pdf"), "placa - BALONEADO.pdf");
  assert.equal(nomeParaFormato("", "xlsx", "placa.dwg"), "placa - COTAS.xlsx");
  assert.equal(nomeParaFormato("placa - BALONEADO.pdf", "png", "placa.pdf"), "placa - BALONEADO.png");
  assert.equal(nomeParaFormato("placa - BALONEADO.png", "xlsx", "placa.pdf"), "placa - COTAS.xlsx");
  assert.equal(nomeParaFormato("placa - COTAS.xlsx", "dxf", "placa.pdf"), "placa - BALONEADO.dxf");
  assert.equal(nomeParaFormato("meu nome", "svg", "placa.pdf"), "meu nome.svg");
  assert.equal(nomeParaFormato("placa.v2 - BALONEADO.pdf", "jpg", "placa.v2.pdf"), "placa.v2 - BALONEADO.jpg");
});

test("nome escolhido: sem pasta, sem extensão e sem caractere que o sistema recusa", () => {
  assert.equal(nomeEscolhido("C:\\pasta\\saida.pdf", "pdf", "placa.pdf"), "saida");
  assert.equal(nomeEscolhido("a/b/c.PNG", "png", "placa.pdf"), "c");
  assert.equal(nomeEscolhido('x:y*z?.pdf', "pdf", "placa.pdf"), "x_y_z_");
  assert.equal(nomeEscolhido("  ", "pdf", "placa.pdf"), "placa - BALONEADO");
  assert.equal(nomeEscolhido("", "xlsx", "placa.pdf"), "placa - COTAS");
  assert.equal(nomeEscolhido("fim. ", "pdf", "placa.pdf"), "fim");
  assert.equal(semExtensao("placa.v2"), "placa.v2");
});

test("folhas: a atual, só as que têm balão (sem balão, a atual) ou todas", () => {
  const e = { pagina: 1, folhas: [[1, 1], [1, 1], [1, 1]], baloes: [{ pag: 2 }, { pag: 0 }, { pag: 2 }] };
  assert.deepEqual(paginasPor("atual", e), [1]);
  assert.deepEqual(paginasPor("baloes", e), [0, 2]);
  assert.deepEqual(paginasPor("todas", e), [0, 1, 2]);
  assert.deepEqual(paginasPor("baloes", { ...e, baloes: [] }), [1]);
});

test("formatos, tipos, DWG indisponível no site", () => {
  assert.deepEqual(Object.keys(FORMATOS), ["pdf", "jpg", "png", "tif", "webp", "bmp", "svg", "dwg", "dxf", "xlsx"]);
  assert.deepEqual(disponivel("dwg"), [false, "Disponível no programa instalado"]);
  assert.deepEqual(disponivel("dxf"), [true, ""]);
  assert.equal(mimeDe("a - folha 1.PNG"), "image/png");
  assert.equal(mimeDe("a.zip"), "application/zip");
  assert.equal(mimeDe("a.xyz"), "application/octet-stream");
});

test("tamanho da imagem, data curta e erro do motor", () => {
  assert.deepEqual(tamanhoImagem([841.89, 595.28], 300), { w: 3507, h: 2480, mp: "9" });
  assert.equal(dataCurta("pt-BR", new Date(2026, 11, 6)), "06/12/2026");
  assert.equal(dataCurta("en-US", new Date(2026, 11, 6)), "12/6/26");
  assert.equal(dataCurta("xx-inválido", new Date(2026, 11, 6)), "06/12/2026");
  assert.equal(textoErro("RuntimeError: A folha 1 em 1200 dpi passa de 400 megapixels."), "A folha 1 em 1200 dpi passa de 400 megapixels.");
  assert.equal(textoErro("sem tipo"), "sem tipo");
});
