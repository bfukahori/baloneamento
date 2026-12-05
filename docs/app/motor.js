// Conversa com o trabalhador do motor: chamar("abrir", buffer, nome) → Promise com o resultado.
const trabalhador = new Worker(new URL("./motor-worker.js", import.meta.url));
const espera = new Map();
let contador = 0;

trabalhador.onmessage = ({ data }) => {
  const p = espera.get(data.id);
  espera.delete(data.id);
  if (data.erro !== undefined) p.rejeitar(new Error(data.erro));
  else p.resolver(data.ok);
};

export function chamar(func, ...args) {
  return new Promise((resolver, rejeitar) => {
    const id = ++contador;
    espera.set(id, { resolver, rejeitar });
    trabalhador.postMessage({ id, func, args }, args.filter(a => a instanceof ArrayBuffer));
  });
}
