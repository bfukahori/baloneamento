// Conversa com o trabalhador do motor: chamar("abrir", buffer, nome) → Promise com o resultado.
import { T } from "./textos.js";

const trabalhador = new Worker(new URL("./motor-worker.js", import.meta.url));
const espera = new Map();
let contador = 0;
let falha = null;

function falhar(msg) {
  falha = new Error(msg);
  for (const p of espera.values()) p.rejeitar(falha);
  espera.clear();
}

trabalhador.onmessage = ({ data }) => {
  const p = espera.get(data.id);
  if (!p) return;
  if (data.progresso !== undefined) { // andamento: avisa quem pediu e segue esperando o fim
    // o andamento do Python já vem traduzido (tr); o "Preparando…" do trabalhador, não
    if (p.aoProgredir) p.aoProgredir(data.progresso === "Preparando…" ? T("Preparando…") : data.progresso);
    return;
  }
  espera.delete(data.id);
  // codigo: erro que a tela conhece e troca pela mensagem dela ("dwg": o LibreDWG não converteu)
  if (data.erro !== undefined) p.rejeitar(Object.assign(new Error(data.erro), data.codigo ? { codigo: data.codigo } : {}));
  else p.resolver(data.valor);
};
trabalhador.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); falhar(T("O motor não iniciou neste navegador.")); };
trabalhador.onmessageerror = () => falhar(T("O motor não conseguiu receber os dados."));

export function chamar(func, ...args) {
  return chamarComProgresso(func, null, ...args);
}

// Como chamar, mas aoProgredir(progresso) recebe os avisos de andamento do trabalhador.
export function chamarComProgresso(func, aoProgredir, ...args) {
  if (falha) return Promise.reject(falha);
  return new Promise((resolver, rejeitar) => {
    const id = ++contador;
    espera.set(id, { resolver, rejeitar, aoProgredir });
    trabalhador.postMessage({ id, func, args }, args.filter(a => a instanceof ArrayBuffer));
  });
}

// Salvar como: dados = {formato, paginas, dpi, qualidade, baloes, zonas, estilo, nome, medicoes, casas, data}.
// Devolve [[nome, Uint8Array], ...]; aoProgredir(texto) recebe "Preparando…" (1ª vez do DXF/Excel) e
// "Folha 1 de 2  ·  50 %" (imagens).
export async function gravar(dados, aoProgredir = null) {
  return (await chamarComProgresso("gravar", aoProgredir, JSON.stringify(dados))).arquivos;
}

// Estilo das zonas e idioma dos arquivos para o motor: {zona, idioma, textos} (o que não vier fica como está).
export const configurar = dados => chamar("configurar", JSON.stringify(dados));

// Gira as folhas ({folha: graus}, a partir do original); devolve [[largura, altura], ...] como o abrir.
export async function girar(rotacao) {
  return JSON.parse(await chamar("girar", JSON.stringify(rotacao))).folhas;
}

// textos novos: "Preparando…", "O motor não iniciou neste navegador.", "O motor não conseguiu receber os dados."
