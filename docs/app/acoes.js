// Registro de ações: o mesmo comando serve para a faixa, o cabeçalho, o menu do botão direito e o teclado.
// Sem DOM: os botões se ligam por ligar(chave, aplicar), e o teclado recebe o evento em tratarTecla(ev).
import { T } from "./textos.js";

export const acoes = {};

/* A(chave, {texto, curto?, icone, atalho?, dica?, faz, ativo?, marcado?, repete?, futuro?})
   - texto: nome completo (menus e dica); curto: nome no botão da faixa (como o setIconText do programa);
   - icone: nome do ICONES (icones.js) ou "balao";
   - atalho: "Ctrl+Shift+S", "F2", "Delete", "PageUp" (ou "PgUp"), "Z"... ou uma lista, e o 1º é o que aparece;
   - faz(...args): o comando; ativo() → bool (habilitada); marcado() → bool (só nas checáveis);
   - repete: a tecla segurada repete o comando (setas); sem isso, a repetição do teclado é ignorada;
   - futuro: ainda não existe no site → sempre desabilitada, com a dica "Chega na próxima etapa do site".
   Chamar A de novo com a mesma chave completa a ação já registrada (os botões ligados continuam ligados). */
export function A(chave, def) {
  const a = acoes[chave] ?? (acoes[chave] = { chave, ligados: new Set() });
  Object.assign(a, def);
  if (a.futuro) a.ativo = () => false;
  a.teclas = [a.atalho ?? []].flat().map(lerAtalho);
  for (const f of a.ligados) f(a);
  return a;
}

const habilitada = a => !a.ativo || !!a.ativo();
export const estaAtiva = chave => !!acoes[chave] && habilitada(acoes[chave]);

// Texto do atalho que aparece na dica e nos menus (o 1º, se houver vários).
export const atalhoDe = a => [a.atalho ?? []].flat()[0] ?? "";

// Dica como no programa: "{dica ou texto}  ({atalho})".
export function dicaDe(a) {
  if (a.futuro) return T("Chega na próxima etapa do site");
  const base = a.dica || a.texto, at = atalhoDe(a);
  return at ? `${base}  (${at})` : base;
}

// Um elemento (botão, item de menu) se liga à ação: aplicar(a) é chamado agora e a cada atualizarAcoes().
// Devolve a função que desliga.
export function ligar(chave, aplicar) {
  const a = acoes[chave];
  if (!a) throw new Error(`ação desconhecida: ${chave}`);
  a.ligados.add(aplicar);
  aplicar(a);
  return () => a.ligados.delete(aplicar);
}

let agendada = false;

// Reaplica habilitado/marcado/texto/ícone em todo elemento ligado a uma ação.
export function atualizarAcoes() {
  agendada = false;
  for (const a of Object.values(acoes)) for (const f of a.ligados) f(a);
}

// Pede um atualizarAcoes no fim da tarefa atual: vários avisos seguidos (mudou, selecao, o executar) = uma vez só.
export function agendarAcoes() {
  if (agendada) return;
  agendada = true;
  queueMicrotask(() => { if (agendada) atualizarAcoes(); });
}

// Executa a ação se ela está habilitada e depois atualiza os botões. Devolve se executou.
export function executar(chave, ...args) {
  const a = acoes[chave];
  if (!a || !a.faz || !habilitada(a)) return false;
  try {
    a.faz(...args);
  } finally {
    atualizarAcoes();
  }
  return true;
}

// ---------------------------------------------------------------- teclado

const NOMES = { pgup: "pageup", pgdown: "pagedown", pgdn: "pagedown", esc: "escape", del: "delete", ins: "insert",
  espaço: " ", espaco: " ", space: " ", "+": "+", cima: "arrowup", baixo: "arrowdown", esquerda: "arrowleft", direita: "arrowright",
  up: "arrowup", down: "arrowdown", left: "arrowleft", right: "arrowright" };

// "Ctrl+Shift+S" → {ctrl: true, shift: true, alt: false, tecla: "s"}. "Ctrl++" é Ctrl com a tecla "+".
export function lerAtalho(texto) {
  const partes = texto.split("+");
  if (texto.endsWith("++")) partes.splice(-2, 2, "+");
  const tecla = partes.pop().toLowerCase();
  const mod = new Set(partes.map(p => p.toLowerCase()));
  return { ctrl: mod.has("ctrl"), shift: mod.has("shift"), alt: mod.has("alt"), tecla: NOMES[tecla] ?? tecla };
}

// O evento de teclado casa com o atalho? (Cmd do Mac vale como Ctrl.)
export function casaAtalho(atalho, ev) {
  const t = typeof atalho === "string" ? lerAtalho(atalho) : atalho;
  const ctrl = !!(ev.ctrlKey || ev.metaKey);
  if (ctrl !== t.ctrl || !!ev.altKey !== t.alt || !!ev.shiftKey !== t.shift) return false;
  return String(ev.key).toLowerCase() === t.tecla;
}

// Foco num lugar onde se digita: input, textarea, select, texto editável ou célula em edição.
export function emCampo(alvo) {
  if (!alvo) return false;
  const tag = String(alvo.tagName || "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || alvo.isContentEditable) return true;
  return !!alvo.closest?.("[data-editando]");
}

const TECLAS_DO_CAMPO = new Set(["a", "c", "v", "x", "z", "y"]); // Ctrl+estas é do campo (copiar, desfazer o texto…)

// Com o foco num campo, o atalho fica para o campo: as teclas sem Ctrl/Alt (letras, Delete, setas, PgUp, Esc)
// e Ctrl+A/C/V/X/Z/Y. As teclas F (F1, F2, F11…) e os outros atalhos com Ctrl continuam valendo.
export function atalhoDoCampo(t) {
  if (/^f\d+$/.test(t.tecla)) return false;
  if (!t.ctrl && !t.alt) return true;
  return t.ctrl && !t.alt && TECLAS_DO_CAMPO.has(t.tecla);
}

// Enquanto isto devolver true (diálogo ou menu aberto), o teclado não dispara ações.
let bloqueio = () => false;
export function definirBloqueio(f) { bloqueio = f; }

// Ctrl+letra que é atalho nosso (e não do campo com o foco): o navegador não age (Ctrl+R não recarrega a página,
// Ctrl+S não abre o "salvar página"), mesmo com o Aguarde ou um diálogo na frente.
function prenderTecla(ev) {
  const noCampo = emCampo(ev.target);
  for (const a of Object.values(acoes)) {
    const t = a.faz && a.teclas.find(t => casaAtalho(t, ev));
    if (t && t.ctrl && /^[a-z]$/.test(t.tecla) && !(noCampo && atalhoDoCampo(t))) return void ev.preventDefault?.();
  }
}

// Trata um keydown: acha a ação, confere ativo() e o foco, chama faz() com preventDefault. Devolve a chave ou null.
export function tratarTecla(ev) {
  if (ev.defaultPrevented || ev.isComposing) return null;
  if (bloqueio(ev)) {
    prenderTecla(ev);
    return null;
  }
  const noCampo = emCampo(ev.target);
  let desabilitada = null;
  for (const a of Object.values(acoes)) {
    if (!a.faz) continue;
    const t = a.teclas.find(t => casaAtalho(t, ev));
    if (!t || (noCampo && atalhoDoCampo(t))) continue;
    if (!habilitada(a)) { desabilitada = t; continue; } // a tecla é desta ação, mas ela está desabilitada agora
    ev.preventDefault?.();
    if (ev.repeat && !a.repete) return null;
    executar(a.chave);
    return a.chave;
  }
  // Ctrl+letra nossa e desabilitada (Ctrl+S sem desenho): não deixa o navegador abrir o "salvar página"
  if (desabilitada?.ctrl && /^[a-z]$/.test(desabilitada.tecla)) ev.preventDefault?.();
  return null;
}

// Liga o teclado da página às ações (uma vez, no arranque).
export function ligarTeclado(alvo = globalThis.document) {
  alvo.addEventListener("keydown", tratarTecla);
}

// textos novos: "Chega na próxima etapa do site"
