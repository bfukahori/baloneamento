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
  moverFontes(py, destino);
}

// A pasta fontes/ do zip (a DejaVu Sans, com que o ezdxf desenha o texto do DXF) vai para onde o ezdxf procura fontes
// no Linux: o Pyodide não tem nenhuma, e sem ela o texto some da folha. O teste do motor no node faz o mesmo.
function moverFontes(py, destino) {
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

// DWG → DXF pelo LibreDWG (dwg.js, importado no 1º DWG; avisar() só nessa vez). DWG que ele não converte vira o erro
// com codigo "dwg", que a tela troca pela mensagem com a sugestão de salvar como DXF.
let dwg = null;
async function dxfDoDwg(bytes, avisar) {
  if (!dwg) {
    avisar();
    dwg = import("./dwg.js");
    dwg.catch(() => { dwg = null; });
  }
  const dxf = await (await dwg).dwgParaDxf(bytes);
  if (!dxf) throw Object.assign(new Error("Não consegui abrir o DWG."), { codigo: "dwg" });
  return dxf;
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
      let dados = new Uint8Array(args[0]), nome = args[1].replace(/[\\/]/g, "_");
      const ext = nome.split(".").pop().toLowerCase();
      if (ext === "dxf" || ext === "dwg") await garantir("cad", () => progresso("Preparando…"));
      if (ext === "dwg") {          // o motor recebe o DXF que o LibreDWG fez; a tela segue com o nome do DWG
        dados = await dxfDoDwg(dados, () => progresso("Preparando…"));
        nome = nome.slice(0, -4) + ".dxf";
      }
      const caminho = "/tmp/" + nome;
      py.FS.writeFile(caminho, dados);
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
    self.postMessage({ id, erro: msg.split("\n").pop().trim() || msg, codigo: e && e.codigo });
  }
}
