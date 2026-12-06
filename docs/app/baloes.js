// Numeração, hit-test e estilo dos balões, como o programa (rotulo, ordem_balao, renumerar, abrir_espaco, mudar_numero,
// Visor.achar, efetivo, aplicar, colar_estilo, restaurar_estilo, igualar_todos). Sem DOM (testado no Node).
import { MM, ESTILO_PADRAO } from "./geometria.js";
import { ZONA, idZona } from "./zonas.js";   // o estilo das zonas (identificação e separador) vem das Configurações

const zonaDe = d => d.zona || null;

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

// ---------------------------------------------------------------- estilo
// Cada balão pode ter d.estilo = {chave: valor} só com o que difere do estilo do desenho (estado.estilo).
// Nas funções abaixo, "e" é o estado (ou um objeto com baloes, estilo e sel = Set de ids).

// Estilo com que o balão é desenhado: o do desenho com o próprio do balão por cima (motor.efetivo).
export const efetivo = (d, estilo) => ({ ...estilo, ...(d.estilo || {}) });

// Estilo padrão completado com o que foi guardado; aceita o formato antigo (motor.estilo_completo). Devolve cópia.
export function estiloCompleto(salvo = {}) {
  const s = { ...(salvo && typeof salvo === "object" ? salvo : {}) };
  if ("fundo" in s) { if (!("preenchido" in s)) s.preenchido = s.fundo; delete s.fundo; }
  if ("cor" in s && !("cor_numero" in s)) s.cor_numero = s.cor;
  if ("linha" in s && !("contorno" in s)) s.contorno = s.linha;
  if ("seta" in s && !("largura_seta" in s)) s.largura_seta = Math.round(s.seta * 0.66 * 10) / 10;
  const e = { ...ESTILO_PADRAO };
  for (const k of Object.keys(ESTILO_PADRAO)) if (k in s) e[k] = s[k];
  return e;
}

const selecionadosDe = e => e.baloes.filter(d => e.sel.has(d.id));

// O que a aba Estilo mostra: o efetivo do 1º selecionado (na ordem em que foram postos); sem seleção, o do desenho.
export function estiloMostrado(e) {
  const sel = selecionadosDe(e);
  return sel.length ? efetivo(sel[0], e.estilo) : { ...e.estilo };
}

// Tira de cada balão as chaves iguais ao estilo do desenho (e o d.estilo que ficar vazio).
export function limparEstilos(e) {
  for (const d of e.baloes) {
    if (!d.estilo) continue;
    for (const k of Object.keys(d.estilo)) if (d.estilo[k] === e.estilo[k]) delete d.estilo[k];
    if (!Object.keys(d.estilo).length) delete d.estilo;
  }
}

// Aba Estilo (aplicar do programa): com seleção, só nos selecionados; sem seleção, no estilo do desenho, tirando a
// chave de todos os balões (os de estilo próprio também). Depois limpa as chaves iguais ao padrão.
// Devolve o escopo, "sel" ou "todos" (a marca do histórico é "{escopo}:{chave}").
export function aplicarEstilo(e, chave, valor) {
  const sel = selecionadosDe(e);
  if (sel.length) for (const d of sel) (d.estilo ??= {})[chave] = valor;
  else {
    e.estilo[chave] = valor;
    for (const d of e.baloes) if (d.estilo) delete d.estilo[chave];
  }
  limparEstilos(e);
  return sel.length ? "sel" : "todos";
}

// Colar estilo: cada selecionado fica só com as chaves do copiado que diferem do estilo do desenho.
export function colarEstilo(e, copiado) {
  if (!copiado) return false;
  for (const d of selecionadosDe(e)) {
    const proprio = {};
    for (const [k, v] of Object.entries(copiado)) if (v !== e.estilo[k]) proprio[k] = v;
    if (Object.keys(proprio).length) d.estilo = proprio;
    else delete d.estilo;
  }
  return true;
}

// Estilo padrão: os selecionados perdem o estilo próprio.
export function restaurarEstilo(e) {
  for (const d of selecionadosDe(e)) delete d.estilo;
}

// Estilo padrão das Configurações (estilo_para_os_proximos do programa): os balões já postos ficam como estão (guardam
// o valor de antes das chaves que mudam), e o estilo do desenho muda no mesmo objeto, para os próximos. Devolve se mudou.
export function estiloParaOsProximos(e, novo) {
  const mudou = Object.keys(novo).filter(k => e.estilo[k] !== novo[k]);
  if (!mudou.length) return false;
  for (const d of e.baloes) for (const k of mudou) if (!(k in (d.estilo ??= {}))) d.estilo[k] = e.estilo[k];
  for (const k of mudou) e.estilo[k] = novo[k];
  limparEstilos(e);
  return true;
}

// Igualar todos: o efetivo do 1º selecionado vira o estilo do desenho (no mesmo objeto) e ninguém fica com estilo próprio.
export function igualarTodos(e) {
  const sel = selecionadosDe(e);
  if (!sel.length) return false;
  Object.assign(e.estilo, efetivo(sel[0], e.estilo));
  for (const d of e.baloes) delete d.estilo;
  return true;
}
