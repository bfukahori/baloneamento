// Estado do desenho aberto e os avisos de mudança. Sem DOM (dá para testar no Node).
import { ESTILO_PADRAO } from "./geometria.js";
import * as H from "./historico.js";
import { proximoSemZona } from "./baloes.js";
import { op } from "./opcoes.js";

// Eventos: "desenho" (abriu/fechou), "mudou" (balões, estilo ou cotas mudaram), "selecao", "folha" (trocou a folha),
// "vista" (zoom ou posição da vista).
export const EVENTOS = ["desenho", "mudou", "selecao", "folha", "vista"];

export const estado = {
  nome: "",          // nome do arquivo aberto, com extensão ("" = sem desenho)
  folhas: [],        // [[largura, altura], ...] em pontos do PDF
  pagina: 0,         // folha mostrada (0 = a 1ª)
  baloes: [],        // {id, n, pag, x, y, px, py, cota?, tol?, tipo?, especial?, obs?, zona?, estilo?}
  zonas: [],         // {n, pag, rect: [x0, y0, x1, y1], nome?}: com zona, todo balão novo fica numa delas
  rotacao: {},       // {folha: graus} no sentido horário, de 0 a 359 (só as giradas, como o motor)
  estilo: { ...ESTILO_PADRAO },
  proximo: 1,        // número do próximo balão (o desenho novo começa do "Número inicial" das Configurações)
  sel: new Set(),    // ids dos balões selecionados
  pendente: null,    // balão posto e com a seta ainda presa no mouse
  modoZona: false,   // Nova zona (Z) ligada: arrastar com o botão esquerdo desenha a zona
  alterado: false,   // há mudança depois do último Salvar
  salvo: false,      // já foi salvo alguma vez nesta sessão
  saida: null,       // o último Salvar: {formato, folhas, dpi, qualidade, nome} (o Ctrl+S grava igual)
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

// Começa um desenho novo (folhas vazias = fecha o desenho). Com folhas, o histórico nasce com o desenho aberto.
// estilo = estilo inicial do desenho (copiado; o app passa o padrão guardado no navegador).
export function reiniciar(nome = "", folhas = [], estilo = ESTILO_PADRAO) {
  Object.assign(estado, { nome, folhas, pagina: 0, baloes: [], zonas: [], rotacao: {}, estilo: { ...estilo },
    proximo: op("numero_inicial"), sel: new Set(), pendente: null, modoZona: false, alterado: false, salvo: false, saida: null, zoom: null });
  hist = H.novoHistorico();
  if (folhas.length) H.guardar(hist, foto());
}

// ---------------------------------------------------------------- seleção

// Balões selecionados, na ordem em que foram postos.
export const selecionados = () => estado.baloes.filter(d => estado.sel.has(d.id));

// Seleciona os balões dados (somar = junta à seleção atual). Quebra a mesclagem do histórico e avisa "selecao".
export function selecionar(baloes, somar = false) {
  estado.sel = new Set([...(somar ? estado.sel : []), ...baloes.map(d => d.id)]);
  H.quebrarMarca(hist);
  avisar("selecao");
}

// Ctrl ou Shift + clique: liga ou desliga o balão na seleção.
export function alternar(d) {
  if (estado.sel.has(d.id)) selecionar(selecionados().filter(b => b !== d));
  else selecionar([d], true);
}

// ---------------------------------------------------------------- histórico (desfazer/refazer)

let hist = H.novoHistorico();

// Foto do desenho para o histórico: balões, estilo, zonas e rotação (a seleção, a folha e o próximo nº não entram).
const foto = () => JSON.stringify({ b: estado.baloes, e: estado.estilo, z: estado.zonas, r: estado.rotacao });

/* Depois de mudar o desenho: grava o passo no histórico (marca repetida = mesmo passo, ex.: "mover"), marca
   "alterado" e avisa "mudou". recalcular = o próximo nº volta a ser o maior sem zona + 1 (excluir, renumerar...). */
export function mudou(marca = null, recalcular = false) {
  if (recalcular) estado.proximo = proximoSemZona(estado.baloes);
  H.guardar(hist, foto(), marca);
  estado.alterado = true;
  avisar("mudou");
}

export const podeVoltar = passo => hist.i + passo >= 0 && hist.i + passo < hist.pilha.length;

// Rotação da foto a que o Desfazer (-1) ou o Refazer (+1) leva, sem andar; null fora do intervalo. Sendo outra, o app
// gira as folhas no motor antes do voltar (como o voltar do programa).
export function rotacaoDoPasso(passo) {
  if (!podeVoltar(passo)) return null;
  return JSON.parse(hist.pilha[hist.i + passo]).r ?? {};
}

// Desfaz (-1) ou refaz (+1). Fora do intervalo não faz nada. Tira a seleção e o próximo nº vira o maior sem zona + 1.
// (O balão pendente quem cancela antes é o visor.) Devolve se voltou.
export function voltar(passo) {
  const json = H.voltar(hist, passo);
  if (json == null) return false;
  const f = JSON.parse(json);
  estado.baloes = f.b.map(darId);
  estado.zonas = f.z ?? [];
  estado.rotacao = f.r ?? {};
  for (const k of Object.keys(estado.estilo)) delete estado.estilo[k];
  Object.assign(estado.estilo, f.e);            // no lugar: quem guardou o objeto do estilo continua com ele
  estado.alterado = true;
  estado.sel = new Set();
  estado.proximo = proximoSemZona(estado.baloes);
  avisar("mudou");
  avisar("selecao");
  return true;
}

// ---------------------------------------------------------------- projeto guardado no navegador

export const PASSOS_GUARDADOS = 100;   // passos do desfazer que vão com o projeto (os mais novos, com o atual)

/* O projeto do desenho aberto, como o salvar_projeto do programa mais o histórico: {nome, estilo, proximo, saida,
   rotacao, zonas, baloes, historico: {pilha, i}, quando}. Balões, zonas, estilo e rotação vêm do passo atual do
   histórico (o que já foi feito: a seta sendo refeita volta à ponta de antes). Tudo copiado agora. */
export function dadosDoProjeto() {
  const f = JSON.parse(hist.pilha[hist.i] ?? foto());
  return { nome: estado.nome, estilo: f.e, proximo: estado.proximo, saida: estado.saida && { ...estado.saida },
    rotacao: f.r ?? {}, zonas: f.z ?? [], baloes: f.b, historico: H.recorte(hist, PASSOS_GUARDADOS), quando: Date.now() };
}

// O projeto guardado dá para reabrir? Estragado ou de outro formato (balão sem folha ou sem posição, passo do histórico
// que não é JSON...) = false, e o app abre o desenho limpo: a 1ª mudança grava por cima. Sem mexer em nada. A saída (o
// último Salvar) não recusa o projeto: o app a confere à parte (saidaValida do salvar.js) e, estragada, fica sem ela.
export function projetoValido(p) {
  const objeto = x => x != null && typeof x === "object" && !Array.isArray(x);
  const num = x => typeof x === "number" && Number.isFinite(x);
  const balao = d => objeto(d) && num(d.pag) && num(d.n) && num(d.x) && num(d.y);
  const zona = z => objeto(z) && num(z.pag) && num(z.n) && Array.isArray(z.rect) && z.rect.length === 4 && z.rect.every(num);
  try {
    if (!objeto(p) || !Array.isArray(p.baloes) || !p.baloes.every(balao)) return false;
    if (p.zonas != null && !(Array.isArray(p.zonas) && p.zonas.every(zona))) return false;
    if (p.rotacao != null && !(objeto(p.rotacao) && Object.values(p.rotacao).every(num))) return false;
    if (p.estilo != null && !objeto(p.estilo)) return false;
    if (p.proximo != null && !num(p.proximo)) return false;
    const h = p.historico;
    if (h == null) return true;
    if (!objeto(h) || !Array.isArray(h.pilha) || !Number.isInteger(h.i) || h.i < 0 || h.i >= h.pilha.length) return false;
    return h.pilha.every(f => {
      const o = typeof f === "string" ? JSON.parse(f) : null;
      return objeto(o) && Array.isArray(o.b) && o.b.every(balao) && (o.z == null || (Array.isArray(o.z) && o.z.every(zona)))
        && (o.r == null || (objeto(o.r) && Object.values(o.r).every(num))) && (o.e == null || objeto(o.e));
    });
  } catch {
    return false;                       // passo do histórico que não é JSON
  }
}

/* Reabre o projeto guardado depois do reiniciar, com as folhas já giradas no motor (p.rotacao e p.estilo já
   conferidos pelo app): balões, zonas, estilo, próximo nº, último Salvar e o histórico, como o abrir do programa. O que
   cair fora das folhas fica de fora. Continua sem "alterado". Devolve o nº de balões. */
export function restaurarProjeto(p) {
  const dentro = x => x.pag < estado.folhas.length;
  estado.baloes = (p.baloes ?? []).filter(dentro).map(darId);
  estado.zonas = (p.zonas ?? []).filter(dentro);
  estado.rotacao = { ...p.rotacao };
  for (const k of Object.keys(estado.estilo)) delete estado.estilo[k];
  Object.assign(estado.estilo, p.estilo);
  estado.proximo = p.proximo ?? estado.proximo;
  estado.saida = p.saida ?? null;
  hist = H.novoHistorico();
  const h = p.historico;
  if (h && Array.isArray(h.pilha) && h.i >= 0 && h.i < h.pilha.length) {
    hist.pilha = [...h.pilha];
    hist.i = h.i;
    for (const f of hist.pilha) for (const d of JSON.parse(f).b ?? []) darId(d);   // id novo não repete um do refazer
    hist.pilha[hist.i] = foto();        // o passo atual é o desenho como voltou (sem o que caiu fora das folhas)
  } else H.guardar(hist, foto());
  estado.alterado = false;
  return estado.baloes.length;
}

/* A cota lida do desenho chega depois do clique que pôs o balão id. Entra sempre nos passos guardados do histórico
   (onde o balão ainda não tem cota), mesmo se o balão já foi desfeito ou excluído: o Refazer o traz com ela. No balão
   atual, só se ele existe e ainda está sem cota. Devolve o balão atual que recebeu a cota, ou null. */
export function receberCota(id, cota) {
  H.remendar(hist, f => {
    const b = f.b.find(x => x.id === id);
    if (!b || b.cota != null) return false;
    b.cota = cota;
    return true;
  });
  const atual = estado.baloes.find(b => b.id === id);
  if (!atual || atual.cota != null) return null;
  atual.cota = cota;
  return atual;
}

const ouvintes = new Map(EVENTOS.map(e => [e, new Set()]));

// ouvir("mudou", f) → função que desliga o ouvinte.
export function ouvir(evento, f) {
  if (!ouvintes.has(evento)) throw new Error(`evento desconhecido: ${evento}`);
  ouvintes.get(evento).add(f);
  return () => ouvintes.get(evento).delete(f);
}

// Avisa uma vez só, depois do código de agora: várias opções gravadas juntas (o OK das Configurações) = um redesenho.
const depois = new Set();
export function avisarDepois(evento) {
  if (depois.has(evento)) return;
  depois.add(evento);
  queueMicrotask(() => {
    depois.delete(evento);
    avisar(evento);
  });
}

export function avisar(evento, dados) {
  if (!ouvintes.has(evento)) throw new Error(`evento desconhecido: ${evento}`);
  for (const f of [...ouvintes.get(evento)]) {
    try { f(dados); } catch (e) { console.error(`ouvinte de "${evento}" falhou:`, e); }
  }
}
