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
if (ponte.folhas_escaneadas() !== "[]") throw new Error("folhas_escaneadas do exemplo: " + ponte.folhas_escaneadas());
antigo.destroy();
console.log("motor no pyodide ok", png.length, pdf.length);

// ---------------------------------------------------------------- todos os formatos (fase 3)

// Pacotes sob demanda, como o garantir() do trabalhador: os do Pyodide e o zip aberto no site-packages
async function garantir(pyodide, zip) {
  if (pyodide.length) await py.loadPackage(pyodide);
  const destino = py.runPython("import sysconfig; sysconfig.get_paths()['purelib']");
  py.unpackArchive(new Uint8Array(fs.readFileSync(path.join(APP, "vendor", zip))), "zip", { extractDir: destino });
  py.runPython("import importlib; importlib.invalidate_caches()");
  // a fonte do texto do DXF onde o ezdxf procura (o moverFontes do trabalhador)
  py.runPython(`
import os, shutil
pasta = os.path.join(${JSON.stringify(destino)}, "fontes")
if os.path.isdir(pasta):
    os.makedirs("/usr/share/fonts", exist_ok=True)
    for nome in os.listdir(pasta):
        shutil.move(os.path.join(pasta, nome), os.path.join("/usr/share/fonts", nome))
    os.rmdir(pasta)
`);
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
// o site pergunta antes de abrir a janela de salvar se o DXF leva imagem (vai num .zip)
if (ponte.folhas_escaneadas() !== "[0]") throw new Error("folhas_escaneadas da imagem: " + ponte.folhas_escaneadas());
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

// ---------------------------------------------------------------- abrir DXF, DWG e imagens (fase 3)

// DXF feito aqui pelo ezdxf (1 linha e o texto "Ø10"): abre, lê a cota e grava DXF com o balão no próprio desenho
py.runPython(`
import ezdxf
cad = ezdxf.new("R2010", setup=True)
cad.modelspace().add_line((0, 0), (100, 0))
cad.modelspace().add_text("Ø10", height=5, dxfattribs={"insert": (40, 10)})
cad.saveas("/tmp/peca.dxf")
`);
function abrirCad(caminho) {
  const folhas = JSON.parse(ponte.abrir(caminho)).folhas;
  if (folhas.length !== 1) throw new Error(`${caminho}: ${folhas.length} folhas`);
  if (ponte.folhas_escaneadas() !== "[]") throw new Error(`${caminho}: folhas_escaneadas de CAD ${ponte.folhas_escaneadas()}`);
  // o texto "Ø10" está desenhado na folha: o ezdxf faz o texto virar contorno com a fonte do zip (sem ela, o texto
  // some). Por isso a folha de um CAD não tem texto para o ler-cota, como no programa: a cota vai à mão.
  const r = JSON.parse(py.runPython(`
import json, ponte
p = [d["rect"] for d in ponte.ESTADO["desenho"].doc[0].get_drawings() if d["type"] == "f" and len(d["items"]) > 20]
json.dumps([(p[0].x0 + p[0].x1) / 2, (p[0].y0 + p[0].y1) / 2] if p else None)
`));
  if (!r) throw new Error(`${caminho}: o texto "Ø10" não foi desenhado na folha`);
  if (ponte.ler_cota(0, r[0], r[1], 7 * 72 / 25.4) !== "") throw new Error(`${caminho}: a folha do CAD tem texto?`);
  const cota = "Ø10";
  const rg = ponte.gravar(JSON.stringify({ ...dados, formato: "dxf", paginas: [0], zonas: [],
    baloes: [{ n: 1, pag: 0, x: r[0] + 40, y: r[1] - 40, px: r[0], py: r[1], cota }] }));
  const arquivos = rg.toJs({ dict_converter: Object.fromEntries }).arquivos;
  rg.destroy();
  if (arquivos.length !== 1) throw new Error(`${caminho}: DXF com ${arquivos.length} arquivos (veio de CAD, não leva imagem)`);
  py.globals.set("dxf_cad", arquivos[0][1]);
  // os balões entram no próprio desenho: a linha e o texto originais continuam, o balão na camada BALOES
  const ents = JSON.parse(py.runPython(`
import io, json
from ezdxf import recover
cad, _ = recover.read(io.BytesIO(bytes(dxf_cad.to_py())))   # o DXF de um DWG antigo sai em cp1252, como o original
msp = cad.modelspace()
json.dumps({"linhas": len(msp.query("LINE[layer!='BALOES']")), "textos": [e.dxf.text for e in msp.query("TEXT")],
            "balao": [e.dxf.text for e in msp.query("TEXT[layer=='BALOES']")]})
`));
  if (ents.linhas < 1 || !ents.textos.includes("Ø10") || JSON.stringify(ents.balao) !== '["1"]')
    throw new Error(`${caminho}: DXF gravado ${JSON.stringify(ents)}`);
  return ents;
}
console.log("DXF ok", JSON.stringify(abrirCad("/tmp/peca.dxf")));

// DWG: testes/web/amostra.dwg (o mesmo desenho, feito sem dados de ninguém) pelo LibreDWG do vendor, como o
// trabalhador faz (dwg.js), e o DXF que sai aberto pelo motor
const amostra = path.join(RAIZ, "testes", "web", "amostra.dwg");
if (fs.existsSync(amostra)) {
  const { dwgParaDxf } = await import(new URL("../../docs/app/dwg.js", import.meta.url));
  const dxf = await dwgParaDxf(new Uint8Array(fs.readFileSync(amostra)));
  if (!dxf) throw new Error("o LibreDWG não converteu a amostra.dwg");
  py.FS.writeFile("/tmp/amostra.dxf", dxf);
  console.log("DWG ok", dxf.length, "B de DXF", JSON.stringify(abrirCad("/tmp/amostra.dxf")));
} else {
  console.log("AVISO: sem testes/web/amostra.dwg, o DWG fica para o navegador");
}

// imagens: viram PDF de 1 folha do tamanho da imagem (PNG, JPEG e TIFF têm de abrir; WebP e BMP, se o PyMuPDF abrir)
const naoAbriu = [];
for (const [ext, tipo] of [["png", "PNG"], ["jpg", "JPEG"], ["tif", "TIFF"], ["bmp", "BMP"], ["webp", "WEBP"]]) {
  py.runPython(`from PIL import Image; Image.new("RGB", (300, 200), "white").save("/tmp/foto.${ext}", "${tipo}")`);
  try {
    const f = JSON.parse(ponte.abrir(`/tmp/foto.${ext}`)).folhas;
    if (f.length !== 1 || f[0][0] <= f[0][1]) throw new Error(JSON.stringify(f));
  } catch (e) {
    if (["png", "jpg", "tif"].includes(ext)) throw new Error(`${ext}: ${e.message}`);
    naoAbriu.push(ext);
  }
}
console.log("imagens ok", naoAbriu.length ? "(não abrem: " + naoAbriu.join(", ") + ")" : "(png, jpg, tif, bmp, webp)");

// desenho que não abre (DXF corrompido) não deixa a pasta temporária para trás
const pastas = () => py.runPython(`import glob, tempfile; len(glob.glob(tempfile.gettempdir() + "/balao_*"))`);
const antesFalha = pastas();
py.FS.writeFile("/tmp/quebrado.dxf", new TextEncoder().encode("isto não é um DXF"));
let abriuQuebrado = true;
try { ponte.abrir("/tmp/quebrado.dxf"); } catch { abriuQuebrado = false; }
if (abriuQuebrado) throw new Error("o DXF quebrado abriu?");
if (pastas() !== antesFalha) throw new Error(`pasta temporária ficou: ${antesFalha} → ${pastas()}`);
console.log("falha ao abrir sem pasta temporária ok");
