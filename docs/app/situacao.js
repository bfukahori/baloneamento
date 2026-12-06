// Barra de situação (chip, mensagem, selecionados, zoom, balões), rótulo do arquivo no cabeçalho e título da aba.
// Mesmas mensagens do avisar() do baloneamento.py.
import { estado, ouvir, temDesenho, EVENTOS } from "./estado.js";
import { T } from "./textos.js";
import { op } from "./opcoes.js";

const $ = id => document.getElementById(id);

// Aviso de número repetido: o próximo nº (sem zona) já está num balão.
const avisoNumero = e => (e.baloes.some(b => b.n === e.proximo && !b.zona) ? "   ⚠ " + T("esse número já existe") : "");

// Chip e mensagem para o estado atual: {chip, cor: "destaque"|"editar"|"texto", texto}. Sem DOM.
// Dicas de uso desligadas nas Configurações: com o desenho aberto, sem seta pendente e sem Nova zona, só o aviso, se houver.
export function textoSituacao(e = estado) {
  const s = textoComDicas(e);
  if (e.folhas.length && !e.pendente && !e.modoZona && !op("dicas")) s.texto = avisoNumero(e).trim();
  return s;
}

function textoComDicas(e) {
  const n = e.sel.size, p = e.proximo, aviso = avisoNumero(e);
  if (!e.folhas.length) return { chip: "", cor: "texto", texto: T("Abra um desenho (Ctrl+O) ou arraste o arquivo para a janela.") };
  if (e.modoZona) return { chip: T("Nova zona"), cor: "destaque", texto: T("Arraste na folha para desenhar a zona  ·  Esc cancela") };
  if (e.pendente) return { chip: T("Seta"), cor: "destaque",
    texto: T("Clique na cota para fixar a ponta da seta  ·  Esc ou botão direito cancela") };
  if (e.zonas.length && !n) return { chip: T("Zonas"), cor: "texto",
    texto: T("Clique dentro de uma zona para pôr o balão  ·  botão direito e arraste cria outra zona  ·  roda = zoom") };
  if (n) return { chip: T("{n} selecionado(s)", { n }), cor: "editar",
    texto: T("Arraste para mover · setas do teclado movem · aba Estilo muda a aparência · Delete exclui · " +
      "clique no vazio põe o balão {n}{aviso} · Esc tira a seleção", { n: p, aviso }) };
  return { chip: `${T("Balão")} ${p}`, cor: "texto",
    texto: T("Clique no vazio para pôr o balão {n}{aviso}  ·  clique num balão para selecionar  ·  " +
      "arraste no vazio para selecionar vários  ·  roda = zoom", { n: p, aviso }) };
}

// Atualiza a barra, o rótulo do arquivo e o título. Apaga a mensagem pontual (dura até a próxima atualização).
export function atualizarSituacao() {
  const s = textoSituacao(), n = estado.sel.size;
  const chip = $("chip");
  chip.textContent = s.chip;
  chip.hidden = !s.chip;
  chip.dataset.cor = s.cor;
  $("msg").textContent = s.texto;
  $("rot-sel").textContent = n ? T("{n} selecionado(s)", { n }) : "";
  atualizarZoom();
  $("rot-qtd").textContent = T("{n} balões", { n: estado.baloes.length });
  atualizarTitulo();
}

// Mensagem pontual na barra (ex.: "Estilo do balão 3 copiado…"), até a próxima atualizarSituacao().
export function mostrarMensagem(texto) {
  $("msg").textContent = texto;
}

// Rótulo do arquivo: "{nome}  →  {arquivo salvo}" ou "{nome}  ·  ainda não salvo", com "  ●" se alterado, como o
// mostrar_titulo do programa. Título: "Mapeamento — {nome} *".
export function atualizarTitulo() {
  const rot = $("rotulo-arquivo");
  if (!temDesenho()) {
    rot.textContent = "";
    document.title = T("Mapeamento");
    return;
  }
  const marca = estado.alterado ? "  ●" : "";
  const s = estado.saida;
  rot.textContent = s ? `${estado.nome}  →  ${s.nome}.${s.formato}${marca}` : `${estado.nome}  ·  ${T("ainda não salvo")}${marca}`;
  document.title = `${T("Mapeamento")} — ${estado.nome}${estado.alterado ? " *" : ""}`;
}

// Só o zoom da barra (a vista mudou: zoom, arrasto, janela de outro tamanho), sem apagar a mensagem pontual.
function atualizarZoom() {
  $("rot-zoom").textContent = temDesenho() && estado.zoom != null ? T("Zoom {z} %", { z: Math.round(estado.zoom) }) : "";
}

// A barra acompanha todos os eventos do estado; a vista mexe só no zoom (a mensagem pontual fica, como no programa).
export function ligarSituacao() {
  for (const e of EVENTOS) ouvir(e, e === "vista" ? atualizarZoom : atualizarSituacao);
  atualizarSituacao();
}
