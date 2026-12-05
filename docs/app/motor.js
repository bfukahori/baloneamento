// Conversa com o trabalhador do motor: chamar("abrir", buffer, nome) → Promise com o resultado.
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
    if (p.aoProgredir) p.aoProgredir(data.progresso);
    return;
  }
  espera.delete(data.id);
  if (data.erro !== undefined) p.rejeitar(new Error(data.erro));
  else p.resolver(data.valor);
};
trabalhador.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); falhar("O motor não iniciou neste navegador."); };
trabalhador.onmessageerror = () => falhar("O motor não conseguiu receber os dados.");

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
