// Estado do desenho aberto e os avisos de mudança. Sem DOM (dá para testar no Node).
import { ESTILO_PADRAO } from "./geometria.js";

// Eventos: "desenho" (abriu/fechou), "mudou" (balões, estilo ou cotas mudaram), "selecao", "folha" (trocou a folha),
// "vista" (zoom ou posição da vista).
export const EVENTOS = ["desenho", "mudou", "selecao", "folha", "vista"];

export const estado = {
  nome: "",          // nome do arquivo aberto, com extensão ("" = sem desenho)
  folhas: [],        // [[largura, altura], ...] em pontos do PDF
  pagina: 0,         // folha mostrada (0 = a 1ª)
  baloes: [],        // {id, n, pag, x, y, px, py, cota?, tol?, tipo?, especial?, obs?, zona?, estilo?}
  zonas: [],         // fase 3
  rotacao: {},       // fase 3: {pagina: graus}
  estilo: { ...ESTILO_PADRAO },
  proximo: 1,        // número do próximo balão
  sel: new Set(),    // ids dos balões selecionados
  pendente: null,    // balão posto e com a seta ainda presa no mouse
  alterado: false,   // há mudança depois do último Salvar
  salvo: false,      // já foi salvo alguma vez nesta sessão
  zoom: null,        // zoom em % (100 % = 96/72 px por pt), posto pelo visor; null sem desenho
};

let ultimoId = 0;

// Dá ao balão um id estável (número crescente) se ele ainda não tem; devolve o próprio balão.
export function darId(d) {
  if (d.id == null) d.id = ++ultimoId;
  else ultimoId = Math.max(ultimoId, d.id);
  return d;
}

export const temDesenho = () => estado.folhas.length > 0;

// Começa um desenho novo (folhas vazias = fecha o desenho).
export function reiniciar(nome = "", folhas = []) {
  Object.assign(estado, { nome, folhas, pagina: 0, baloes: [], zonas: [], rotacao: {}, estilo: { ...ESTILO_PADRAO },
    proximo: 1, sel: new Set(), pendente: null, alterado: false, salvo: false, zoom: null });
}

const ouvintes = new Map(EVENTOS.map(e => [e, new Set()]));

// ouvir("mudou", f) → função que desliga o ouvinte.
export function ouvir(evento, f) {
  if (!ouvintes.has(evento)) throw new Error(`evento desconhecido: ${evento}`);
  ouvintes.get(evento).add(f);
  return () => ouvintes.get(evento).delete(f);
}

export function avisar(evento, dados) {
  if (!ouvintes.has(evento)) throw new Error(`evento desconhecido: ${evento}`);
  for (const f of [...ouvintes.get(evento)]) {
    try { f(dados); } catch (e) { console.error(`ouvinte de "${evento}" falhou:`, e); }
  }
}
