// O motor do site no Pyodide (como no navegador): abre o exemplo, lê cota, grava o PDF baloneado.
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
