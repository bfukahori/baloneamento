// Trabalhador do motor: roda o Python (Pyodide) fora da tela, para ela nunca travar.
importScripts("https://cdn.jsdelivr.net/pyodide/v0.28.3/full/pyodide.js");
const RODA = "vendor/pymupdf-1.28.2-cp313-abi3-pyemscripten_2025_0_wasm32.whl";
let py, ponte;

async function iniciar() {
  py = await loadPyodide();
  await py.loadPackage(["Pillow", new URL(RODA, self.location).href]);
  for (const nome of ["motor.py", "ponte.py"]) {
    py.FS.writeFile(`/home/pyodide/${nome}`, await (await fetch(`py/${nome}`)).text());
  }
  ponte = py.pyimport("ponte");
}
const pronto = iniciar();
pronto.catch(() => {}); // a falha de carga já volta em cada chamada; evita rejeição sem tratamento no log

self.onmessage = async ({ data: { id, func, args } }) => {
  try {
    await pronto;
    if (func === "pronto") return self.postMessage({ id, valor: true });
    if (func === "abrir") {
      const caminho = "/tmp/" + args[1].replace(/[\\/]/g, "_");
      py.FS.writeFile(caminho, new Uint8Array(args[0]));
      args = [caminho];
    }
    let r = ponte[func](...args);
    if (r && typeof r.toJs === "function") { const v = r.toJs(); r.destroy(); r = v; }
    self.postMessage({ id, valor: r }, r instanceof Uint8Array ? [r.buffer] : []);
  } catch (e) {
    // o PythonError traz o traceback inteiro; para a tela só vale a última linha ("Tipo: mensagem")
    const msg = String((e && e.message) || e).trim();
    self.postMessage({ id, erro: msg.split("\n").pop().trim() || msg });
  }
};
