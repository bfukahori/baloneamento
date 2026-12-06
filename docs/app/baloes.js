// Numeração e hit-test dos balões, como o programa (rotulo, ordem_balao, renumerar, abrir_espaco, mudar_numero,
// Visor.achar). Sem DOM (testado no Node).
import { MM } from "./geometria.js";

// Configuração das zonas (fase 3 liga às Configurações): identificação "numero" ou "letra" e o separador.
export const ZONA = { id: "numero", sep: "." };

const zonaDe = d => d.zona || null;

// Identificação da zona: 1, 2, 3… ou A, B, C… (depois do Z vem AA).
export function idZona(n, ez = ZONA) {
  if (ez.id !== "letra") return String(n);
  let letras = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    n = Math.floor((n - 1) / 26);
    letras = String.fromCharCode(65 + r) + letras;
  }
  return letras;
}

// Número escrito no balão: 3, ou 1.2 quando o balão é o 2º da zona 1.
export function rotulo(d, ez = ZONA) {
  return d.zona ? `${idZona(d.zona, ez)}${ez.sep}${d.n}` : String(d.n);
}

// Ordem da lista, da tabela e do Excel: primeiro os balões sem zona, depois zona por zona; dentro, pelo nº e pela folha.
export const ordemBalao = d => [d.zona || 0, d.n, d.pag];

export function compararOrdem(a, b) {
  const x = ordemBalao(a), y = ordemBalao(b);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

// Próximo número sem zona: o maior + 1 (1 se não há nenhum).
export function proximoSemZona(baloes) {
  return baloes.reduce((m, b) => (zonaDe(b) ? m : Math.max(m, b.n)), 0) + 1;
}

// Renumera 1, 2, 3… na ordem atual, cada zona recomeçando do 1. Muda os balões no lugar e devolve a lista.
export function renumerar(baloes) {
  const zonas = new Map();
  for (const b of baloes) {
    const z = zonaDe(b);
    if (!zonas.has(z)) zonas.set(z, []);
    zonas.get(z).push(b);
  }
  for (const grupo of zonas.values()) [...grupo].sort(compararOrdem).forEach((b, i) => { b.n = i + 1; });
  return baloes;
}

// Inserir nº: abre espaço a partir de n (este e os seguintes somam 1), só na zona dada (null = sem zona).
export function inserirNumero(baloes, n, zona = null) {
  for (const b of baloes) if (b.n >= n && zonaDe(b) === (zona || null)) b.n++;
  return baloes;
}

// Outro balão da mesma zona que já tem o número n (o que o Mudar nº troca), ou null.
export function acharConflito(baloes, d, n) {
  return baloes.find(b => b !== d && b.n === n && zonaDe(b) === zonaDe(d)) ?? null;
}

// Mudar nº: d fica com n; se outro balão da mesma zona já tinha n, ele fica com o número antigo de d (troca).
export function trocarNumero(baloes, d, n) {
  const conflito = acharConflito(baloes, d, n);
  if (conflito) conflito.n = d.n;
  d.n = n;
  return { conflito };
}

// Ids dos balões cujo rótulo aparece mais de uma vez.
export function repetidos(baloes) {
  const contagem = new Map();
  for (const b of baloes) contagem.set(rotulo(b), (contagem.get(rotulo(b)) ?? 0) + 1);
  return new Set(baloes.filter(b => contagem.get(rotulo(b)) > 1).map(b => b.id));
}

// Hit-test (Visor.achar): do último item para o primeiro (o mais novo ganha); em cada um, a ponta antes do centro.
// tol em pt; o centro vale até o raio do diâmetro efetivo + tol/2. → {d, parte: "ponta"|"centro"} | null
export function achar(itens, p, tol, estiloDe) {
  for (let i = itens.length - 1; i >= 0; i--) {
    const d = itens[i];
    if (d.px != null && Math.hypot(p.x - d.px, p.y - d.py) <= tol) return { d, parte: "ponta" };
    if (Math.hypot(p.x - d.x, p.y - d.y) <= estiloDe(d).diametro * MM / 2 + tol / 2) return { d, parte: "centro" };
  }
  return null;
}

// Balões cujo centro está no retângulo entre os pontos a e b (o laço).
export function dentroDoLaco(itens, a, b) {
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
  return itens.filter(d => d.x >= x0 && d.x <= x1 && d.y >= y0 && d.y <= y1);
}

// Move os balões (centro e ponta) por (dx, dy) pt.
export function moverBaloes(alvos, dx, dy) {
  for (const d of alvos) {
    d.x += dx;
    d.y += dy;
    if (d.px != null) { d.px += dx; d.py += dy; }
  }
}
