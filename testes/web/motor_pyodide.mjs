// O motor do site no Pyodide (como no navegador): abre o exemplo, lê cota, grava o PDF baloneado, gira a folha e
// grava em todos os formatos do site (PDF, PNG, SVG, DXF e Excel), com o ezdxf e o openpyxl dos zips do vendor.
import { loadPyodide } from "pyodide";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const APP = path.join(RAIZ, "docs", "app");
const py = await loadPyodide();
await py.loadPackage(["Pillow", path.join(APP, "vendor", "pymupdf-1.28.2-cp313-abi3-pyemscripten_2025_0_wasm32.whl").replace(/\\/g, "/")]);
for (const nome of ["motor.py", "ponte.py"]) py.FS.writeFile(`/home/pyodide/${nome}`, fs.readFileSync(path.join(APP, "py", nome)));
py.FS.writeFile("/tmp/placa.pdf", fs.readFileSync(path.join(RAIZ, "exemplo", "placa-exemplo.pdf")));
const ponte = py.pyimport("ponte");
const info = JSON.parse(ponte.abrir("/tmp/placa.pdf"));
if (info.folhas.length !== 1) throw new Error("folhas: " + JSON.stringify(info));
const png = ponte.folha_png(0, 1.0).toJs();
if (png[1] !== 0x50) throw new Error("PNG inválido");
const pdf = ponte.gravar_pdf(JSON.stringify({ baloes: [{ n: 1, pag: 0, x: 100, y: 100, px: 140, py: 130 }], zonas: [], estilo: {}, paginas: [0] })).toJs();
if (String.fromCharCode(...pdf.slice(0, 4)) !== "%PDF") throw new Error("PDF inválido");
// abrir outro desenho fecha o anterior (o PDF em memória e a pasta temporária); o novo segue valendo
const antigo = py.runPython("import ponte; ponte.ESTADO['desenho']");
const pastaAntiga = antigo.tmp.toString();
py.FS.writeFile("/tmp/outra.pdf", fs.readFileSync(path.join(RAIZ, "exemplo", "placa-exemplo.pdf")));
ponte.abrir("/tmp/outra.pdf");
if (!antigo.doc.is_closed) throw new Error("o desenho anterior ficou aberto");
if (py.runPython(`import os; os.path.exists(${JSON.stringify(pastaAntiga)})`)) throw new Error("a pasta temporária ficou");
if (ponte.folha_png(0, 0.5).toJs()[1] !== 0x50) throw new Error("o desenho novo não abriu");
antigo.destroy();
console.log("motor no pyodide ok", png.length, pdf.length);

// ---------------------------------------------------------------- todos os formatos (fase 3)

// Pacotes sob demanda, como o garantir() do trabalhador: os do Pyodide e o zip aberto no site-packages
async function garantir(pyodide, zip) {
  if (pyodide.length) await py.loadPackage(pyodide);
  const destino = py.runPython("import sysconfig; sysconfig.get_paths()['purelib']");
  py.unpackArchive(new Uint8Array(fs.readFileSync(path.join(APP, "vendor", zip))), "zip", { extractDir: destino });
  py.runPython("import importlib; importlib.invalidate_caches()");
}
const comeco = Date.now();
await garantir(["numpy", "pyparsing", "typing-extensions", "fonttools"], "py-cad.zip");
await garantir([], "py-excel.zip");
if (py.runPython("import ezdxf; ezdxf.options.use_c_ext")) throw new Error("ezdxf com acc em C?");
console.log("pacotes cad e excel", Date.now() - comeco, "ms");

// desenho de 2 folhas: o exemplo repetido
py.runPython(`
import pymupdf
d = pymupdf.open("/tmp/placa.pdf")
d.insert_pdf(pymupdf.open("/tmp/placa.pdf"))
d.save("/tmp/duas.pdf")
`);
ponte.abrir("/tmp/duas.pdf");
ponte.configurar(JSON.stringify({ zona: { cor: "#0a6cff" }, idioma: "pt", textos: {} }));
const girado = JSON.parse(ponte.girar(JSON.stringify({ 0: 90 }))).folhas;
const [w0, h0] = info.folhas[0];
if (Math.abs(girado[0][0] - h0) > 0.01 || Math.abs(girado[0][1] - w0) > 0.01) throw new Error("girar: " + JSON.stringify(girado));
if (Math.abs(girado[1][0] - w0) > 0.01) throw new Error("girar mexeu na folha 2: " + JSON.stringify(girado));

const dados = {
  paginas: [0, 1], dpi: 72, qualidade: 90, estilo: {}, nome: "placa - baloneado", medicoes: 3, casas: 1, data: "06/12/2026",
  zonas: [{ n: 1, pag: 0, rect: [40, 40, 300, 300] }],
  baloes: [
    { n: 1, zona: 1, pag: 0, x: 100, y: 100, px: 140, py: 130, cota: "25 ±0,1" },
    { n: 2, zona: 1, pag: 0, x: 200, y: 200, px: 240, py: 230 },
    { n: 1, pag: 1, x: 100, y: 100, px: 140, py: 130, cota: "Ø10" },
  ],
};
const assinaturas = { pdf: "%PDF", png: "\x89PNG", svg: "<svg", dxf: "SECTION", xlsx: "PK" };
const esperados = { pdf: 1, png: 2, svg: 2, dxf: 1, xlsx: 1 };
const gravados = {};
for (const formato of Object.keys(assinaturas)) {
  const avisos = [];
  const r = ponte.gravar(JSON.stringify({ ...dados, formato }), t => avisos.push(t));
  const arquivos = r.toJs({ dict_converter: Object.fromEntries }).arquivos;
  r.destroy();
  if (arquivos.length !== esperados[formato]) throw new Error(`${formato}: ${arquivos.length} arquivos`);
  for (const [nome, b] of arquivos) {
    if (!(b instanceof Uint8Array) || !b.length) throw new Error(`${formato}: ${nome} sem bytes`);
    const inicio = String.fromCharCode(...b.slice(0, 400));
    const sinal = assinaturas[formato];
    if (formato === "dxf" ? !inicio.includes(sinal) : formato === "svg" ? !inicio.includes(sinal) : !inicio.startsWith(sinal))
      throw new Error(`${formato}: ${nome} não começa como ${JSON.stringify(sinal)}`);
  }
  if (formato === "png") {
    const nomes = arquivos.map(a => a[0]).join(" | ");
    if (nomes !== "placa - baloneado - folha 1.png | placa - baloneado - folha 2.png") throw new Error("nomes: " + nomes);
    if (!avisos.length || !avisos.at(-1).startsWith("Folha 2 de 2") || !avisos.at(-1).endsWith("100 %")) throw new Error("andamento: " + avisos.at(-1));
  }
  gravados[formato] = arquivos;
  console.log(`  ${formato}: ${arquivos.map(([n, b]) => `${n} (${b.length} B)`).join(", ")}`);
}

// o PDF tem a etiqueta da zona; o PNG grava o dpi; a planilha abre de volta com os balões na ordem
py.globals.set("pdf_gravado", gravados.pdf[0][1]);
py.globals.set("png_gravado", gravados.png[0][1]);
py.globals.set("xlsx_gravado", gravados.xlsx[0][1]);
py.globals.set("dxf_gravado", gravados.dxf[0][1]);
const conferido = py.runPython(`
import io, json, pymupdf, openpyxl, ezdxf
from PIL import Image
d = pymupdf.open("pdf", bytes(pdf_gravado.to_py()))
img = Image.open(io.BytesIO(bytes(png_gravado.to_py())))
ws = openpyxl.load_workbook(io.BytesIO(bytes(xlsx_gravado.to_py()))).active
cad = ezdxf.read(io.StringIO(bytes(dxf_gravado.to_py()).decode("utf-8", "replace")))
textos = [e.dxf.text for e in cad.modelspace().query("TEXT") if e.dxf.layer in ("BALOES", "ZONAS")]
json.dumps({"zona": "Zona 1" in d[0].get_text(), "folhas": len(d), "dpi": [round(v) for v in img.info.get("dpi", (0, 0))],
            "excel": [ws.cell(6, 1).value, ws.cell(7, 1).value, ws.cell(8, 1).value, ws.cell(7, 5).value],
            "dxf": sorted(textos)})
`);
const c = JSON.parse(conferido);
if (!c.zona) throw new Error("o PDF não tem a etiqueta da zona");
if (c.folhas !== 2) throw new Error("PDF com " + c.folhas + " folhas");
if (c.dpi[0] !== 72) throw new Error("PNG sem dpi: " + c.dpi);
if (JSON.stringify(c.excel) !== JSON.stringify([1, "1.1", "1.2", 24.9])) throw new Error("Excel: " + JSON.stringify(c.excel));
if (JSON.stringify(c.dxf) !== JSON.stringify(["1", "1.1", "1.2", "Zona 1"])) throw new Error("DXF: " + JSON.stringify(c.dxf));
// as outras imagens do Salvar como: o Pillow do Pyodide grava e lê de volta
for (const [formato, tipo] of [["jpg", "JPEG"], ["tif", "TIFF"], ["webp", "WEBP"], ["bmp", "BMP"]]) {
  const r = ponte.gravar(JSON.stringify({ ...dados, formato, paginas: [1] }));
  const [[nome, b]] = r.toJs({ dict_converter: Object.fromEntries }).arquivos;
  r.destroy();
  py.globals.set("imagem", b);
  const lido = py.runPython("import io; from PIL import Image; Image.open(io.BytesIO(bytes(imagem.to_py()))).format");
  if (lido !== tipo || nome !== `placa - baloneado.${formato}`) throw new Error(`${formato}: ${nome} lido como ${lido}`);
}
// juntar num .zip (o download de muitos arquivos)
const zip = ponte.zip_bytes(gravados.png).toJs();
if (String.fromCharCode(...zip.slice(0, 2)) !== "PK") throw new Error("zip inválido");
// desenho escaneado (imagem): o DXF leva a folha como imagem de fundo, citada só pelo nome, e o PNG vem junto
py.runPython(`pymupdf.open("/tmp/placa.pdf")[0].get_pixmap(dpi=50).save("/tmp/escaneado.png")`);
ponte.abrir("/tmp/escaneado.png");
const rEsc = ponte.gravar(JSON.stringify({ ...dados, formato: "dxf", paginas: [0], zonas: [], baloes: [dados.baloes[2]].map(b => ({ ...b, pag: 0 })) }));
const escaneado = rEsc.toJs({ dict_converter: Object.fromEntries }).arquivos;
rEsc.destroy();
const nomesEsc = escaneado.map(a => a[0]);
if (JSON.stringify(nomesEsc) !== JSON.stringify(["placa - baloneado.dxf", "placa - baloneado - fundo folha 1.png"]))
  throw new Error("escaneado: " + JSON.stringify(nomesEsc));
if (escaneado[1][1][0] !== 0x89 || String.fromCharCode(...escaneado[1][1].slice(1, 4)) !== "PNG") throw new Error("escaneado: PNG inválido");
py.globals.set("dxf_escaneado", escaneado[0][1]);
const imagemDef = JSON.parse(py.runPython(`
import io, json, ezdxf
cad = ezdxf.read(io.StringIO(bytes(dxf_escaneado.to_py()).decode("utf-8", "replace")))
json.dumps([d.dxf.filename for d in cad.objects.query("IMAGEDEF")])
`));
if (imagemDef.length !== 1 || /[\\/]/.test(imagemDef[0]) || imagemDef[0] !== nomesEsc[1]) throw new Error("IMAGEDEF: " + JSON.stringify(imagemDef));
console.log("escaneado em DXF ok", JSON.stringify(imagemDef));
console.log("todos os formatos ok", JSON.stringify(c), "zip", zip.length, "B");
