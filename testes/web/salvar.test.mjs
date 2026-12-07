import test from "node:test";
import assert from "node:assert/strict";
import { saidas, quantosArquivos, extensaoNaJanela, emZip, nomeParaFormato, nomeEscolhido, paginasPor, semExtensao, mimeDe, disponivel,
  tamanhoImagem, dataCurta, textoErro, FORMATOS } from "../../docs/app/salvar.js";

test("nomes dos arquivos por folha: imagem e SVG de várias folhas saem um por folha, como o motor", () => {
  assert.deepEqual(saidas("placa - BALONEADO", "png", [0, 2]), ["placa - BALONEADO - folha 1.png", "placa - BALONEADO - folha 3.png"]);
  assert.deepEqual(saidas("p", "svg", [1, 2]), ["p - folha 2.svg", "p - folha 3.svg"]);
  assert.deepEqual(saidas("p", "jpg", [4]), ["p.jpg"]);              // uma folha: sem o " - folha"
  assert.deepEqual(saidas("p", "pdf", [0, 1, 2]), ["p.pdf"]);
  assert.deepEqual(saidas("p", "dxf", [0, 1]), ["p.dxf"]);           // o DXF conta só ele (as imagens vêm junto)
  assert.deepEqual(saidas("p - COTAS", "xlsx", [0, 1]), ["p - COTAS.xlsx"]);
});

test("janela do sistema: um arquivo vai como ele mesmo; vários (imagem/SVG de várias folhas, DXF com folha escaneada) num .zip", () => {
  assert.equal(extensaoNaJanela("pdf", [0, 1, 2]), "pdf");
  assert.equal(extensaoNaJanela("png", [0]), "png");
  assert.equal(extensaoNaJanela("png", [0, 1]), "zip");
  assert.equal(extensaoNaJanela("svg", [0, 1]), "zip");
  assert.equal(extensaoNaJanela("jpg", [3], [3]), "jpg");          // as escaneadas só contam no DXF
  assert.equal(extensaoNaJanela("xlsx", [0, 1]), "xlsx");
  // DXF: só ele quando nenhuma folha que vai nele é escaneada (ou o desenho veio de CAD: [])
  assert.equal(extensaoNaJanela("dxf", [0, 1]), "dxf");
  assert.equal(extensaoNaJanela("dxf", [0, 1], []), "dxf");
  assert.equal(extensaoNaJanela("dxf", [1], [0]), "dxf");           // a escaneada não vai (só a folha 2)
  assert.equal(extensaoNaJanela("dxf", [0], [0]), "zip");           // DXF + a imagem de fundo
  assert.equal(extensaoNaJanela("dxf", [0, 1], [1]), "zip");
});

test("quantos arquivos o motor grava: um por folha nas imagens e no SVG; o DXF e uma imagem por folha escaneada", () => {
  assert.equal(quantosArquivos("pdf", [0, 1]), 1);
  assert.equal(quantosArquivos("webp", [0, 1, 2]), 3);
  assert.equal(quantosArquivos("svg", [2]), 1);
  assert.equal(quantosArquivos("dxf", [0, 1, 2], [0, 2, 5]), 3);
  assert.equal(quantosArquivos("dxf", [0, 1, 2]), 1);
});

test("download: até 3 arquivos um por um, mais que isso vira zip", () => {
  const n = k => Array.from({ length: k }, (_, i) => [`f${i}.png`, new Uint8Array(1)]);
  assert.equal(emZip(n(1)), false);
  assert.equal(emZip(n(3)), false);
  assert.equal(emZip(n(4)), true);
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
