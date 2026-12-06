// Trabalhador do motor: roda o Python (Pyodide) fora da tela, para ela nunca travar.
importScripts("https://cdn.jsdelivr.net/pyodide/v0.28.3/full/pyodide.js");
const RODA = "vendor/pymupdf-1.28.2-cp313-abi3-pyemscripten_2025_0_wasm32.whl";
// Pacotes carregados só quando o formato pede (a abertura do site não carrega): os do próprio Pyodide e o zip com os
// .py do Python instalado (gerar_app.py), aberto no site-packages.
const PACOTES = {
  cad: { pyodide: ["numpy", "pyparsing", "typing-extensions", "fonttools"], zip: "vendor/py-cad.zip" },
  excel: { pyodide: [], zip: "vendor/py-excel.zip" },
};
const PEDE = { dxf: "cad", xlsx: "excel" };   // formato de saída → pacote
let py, ponte;
let arquivoAberto = null;   // o arquivo do desenho aberto no /tmp do Pyodide (o anterior é apagado ao abrir outro)
const garantidos = new Map();   // pacote → Promise da carga (uma vez só; se falhar, tenta de novo na próxima)

function apagar(caminho) {
  try { py.FS.unlink(caminho); } catch { /* já não existe */ }
}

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

async function carregar(nome) {
  const p = PACOTES[nome];
  if (p.pyodide.length) await py.loadPackage(p.pyodide);
  const resposta = await fetch(p.zip);
  if (!resposta.ok) throw new Error(`${p.zip}: ${resposta.status}`);
  const destino = py.runPython("import sysconfig; sysconfig.get_paths()['purelib']");
  py.unpackArchive(await resposta.arrayBuffer(), "zip", { extractDir: destino });
  py.runPython("import importlib; importlib.invalidate_caches()");
}

// Carrega o pacote ("cad" ou "excel") na 1ª vez; avisar() é chamado só quando há o que carregar.
function garantir(nome, avisar) {
  if (!PACOTES[nome]) return Promise.reject(new Error(`pacote: ${nome}`));
  if (!garantidos.has(nome)) {
    if (avisar) avisar();
    const carga = carregar(nome);
    carga.catch(() => garantidos.delete(nome));
    garantidos.set(nome, carga);
  }
  return garantidos.get(nome);
}

// Os Uint8Array do resultado vão transferidos (sem cópia) para a tela.
function transferiveis(v, lista = []) {
  if (v instanceof Uint8Array) lista.push(v.buffer);
  else if (Array.isArray(v)) v.forEach(x => transferiveis(x, lista));
  else if (v && typeof v === "object") Object.values(v).forEach(x => transferiveis(x, lista));
  return lista;
}

// Um pedido por vez, na ordem de chegada: um girar (ou folha_png, abrir) que chega enquanto o gravar espera o pacote
// carregar só roda depois dele. tratar nunca rejeita (o erro volta como resposta), então a fila nunca trava.
let fila = Promise.resolve();
self.onmessage = ({ data }) => { fila = fila.then(() => tratar(data)); };

async function tratar({ id, func, args }) {
  const progresso = texto => self.postMessage({ id, progresso: texto });
  try {
    await pronto;
    if (func === "pronto") return self.postMessage({ id, valor: true });
    let r;
    if (func === "abrir") {
      const caminho = "/tmp/" + args[1].replace(/[\\/]/g, "_");
      py.FS.writeFile(caminho, new Uint8Array(args[0]));
      try {
        r = ponte.abrir(caminho);
      } catch (e) {
        if (caminho !== arquivoAberto) apagar(caminho);   // não abriu: o desenho anterior continua aberto
        throw e;
      }
      if (arquivoAberto && arquivoAberto !== caminho) apagar(arquivoAberto);
      arquivoAberto = caminho;
    } else if (func === "garantir") {
      await garantir(args[0], () => progresso("Preparando…"));
      r = true;
    } else if (func === "gravar") {
      const pacote = PEDE[JSON.parse(args[0]).formato];
      if (pacote) await garantir(pacote, () => progresso("Preparando…"));
      r = ponte.gravar(args[0], progresso);
    } else {
      r = ponte[func](...args);
    }
    if (r && typeof r.toJs === "function") { const v = r.toJs({ dict_converter: Object.fromEntries }); r.destroy(); r = v; }
    self.postMessage({ id, valor: r }, transferiveis(r));
  } catch (e) {
    // o PythonError traz o traceback inteiro; para a tela só vale a última linha ("Tipo: mensagem")
    const msg = String((e && e.message) || e).trim();
    self.postMessage({ id, erro: msg.split("\n").pop().trim() || msg });
  }
}
