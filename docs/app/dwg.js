// DWG → DXF pelo LibreDWG em WebAssembly (vendor/libredwg), para o motor abrir como DXF. Sem DOM: o trabalhador do
// motor importa na 1ª vez que abre um DWG, e o node testa.
const JS = new URL("./vendor/libredwg/libredwg-web.js", import.meta.url);
const CRITICO = 128;   // DWG_ERR_CRITICAL do LibreDWG: abaixo disso são avisos, e o DXF sai
let modulo = null;     // Promise do módulo (uma carga só; se falhar ou o wasm abortar, carrega de novo no próximo)

function carregar() {
  if (!modulo) {
    modulo = import(JS.href).then(m => m.default({ locateFile: arq => new URL(arq, JS).href }));
    modulo.catch(() => { modulo = null; });
  }
  return modulo;
}

function apagar(m, caminho) {
  try { m.FS.unlink(caminho); } catch { /* já não existe */ }
}

// bytes do DWG → bytes do DXF; null se o LibreDWG não converteu (erro crítico, DXF vazio ou o wasm abortou).
// A carga do módulo que falha (rede) lança o erro, porque aí o problema não é o arquivo.
export async function dwgParaDxf(bytes) {
  const m = await carregar();
  try {
    m.FS.writeFile("/in.dwg", bytes);
    if (m.dwg_write_dxf("/in.dwg", "/out.dxf") >= CRITICO) return null;
    const dxf = m.FS.readFile("/out.dxf");
    return dxf.length ? dxf : null;
  } catch {
    modulo = null;
    return null;
  } finally {
    apagar(m, "/in.dwg");
    apagar(m, "/out.dxf");
  }
}
