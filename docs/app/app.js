// Mapeamento na web — arranque: motor, ligação dos módulos, abrir e salvar.
import { chamar } from "./motor.js";
import { definirLarguras, geometria, tracos, MM } from "./geometria.js";
import { estado, reiniciar, darId, avisar, temDesenho } from "./estado.js";
import { A, ligar, executar, atualizarAcoes, ligarTeclado } from "./acoes.js";
import { iniciarUi, aguarde, pronto, aguardeFalhou, mensagem } from "./ui.js";
import { icone } from "./icones.js";
import { montarCabecalho } from "./faixa.js";
import { ligarSituacao, atualizarSituacao, atualizarTitulo } from "./situacao.js";
import { T } from "./textos.js";

const $ = id => document.getElementById(id);
const NS = "http://www.w3.org/2000/svg";
const PIXELS_MAX = 5000; // lado maior da folha renderizada, como no programa de mesa
let motorPronto = false;

// ---------------------------------------------------------------- desenho dos balões (a Tarefa 2 leva para o visor)

function elemento(nome, attrs, pai) {
  const e = document.createElementNS(NS, nome);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  pai.appendChild(e);
  return e;
}

function desenharBalao(d, pai) {
  const est = estado.estilo, g = geometria(d, est, String(d.n)), cor = est.cor;
  if (g.linha) {
    const t = tracos(est);
    elemento("line", { x1: g.linha[0][0], y1: g.linha[0][1], x2: g.linha[1][0], y2: g.linha[1][1], stroke: cor,
      "stroke-width": g.lw, "stroke-linecap": "round", ...(t ? { "stroke-dasharray": `${t[0]} ${t[1]}` } : {}) }, pai);
  }
  if (g.ponta) {
    const [tipo, v] = g.ponta;
    if (tipo === "ponto") elemento("circle", { cx: v[0], cy: v[1], r: v[2], fill: cor }, pai);
    else elemento(tipo === "tri" ? "polygon" : "polyline", { points: v.map(p => p.join(",")).join(" "),
      fill: tipo === "tri" ? cor : "none", stroke: tipo === "tri" ? "none" : cor, "stroke-width": g.lw, "stroke-linejoin": "round", "stroke-linecap": "round" }, pai);
  }
  const fundo = est.preenchido ? est.cor_fundo : "none";
  if (g.pts) elemento("polygon", { points: g.pts.map(p => p.join(",")).join(" "), fill: fundo, stroke: cor, "stroke-width": g.lw_balao, "stroke-linejoin": "round" }, pai);
  else elemento("circle", { cx: g.c[0], cy: g.c[1], r: g.r, fill: fundo, stroke: cor, "stroke-width": g.lw_balao }, pai);
  const t = elemento("text", { x: g.c[0] - g.larg / 2, y: g.c[1] + 0.718 * g.fs / 2, "font-size": g.fs,
    "font-family": "Helvetica, Arial, sans-serif", "font-weight": "bold", fill: est.cor_numero }, pai);
  t.textContent = g.texto;
}

function redesenhar() {
  const svg = $("baloes");
  svg.replaceChildren();
  for (const d of estado.baloes) if (d.pag === estado.pagina) desenharBalao(d, svg);
  if (estado.pendente) desenharBalao(estado.pendente, svg);
  atualizarSituacao();
  atualizarAcoes();
}

function pontoDaFolha(ev) {
  const svg = $("baloes"), p = svg.createSVGPoint();
  p.x = ev.clientX; p.y = ev.clientY;
  return p.matrixTransform(svg.getScreenCTM().inverse());
}

// ---------------------------------------------------------------- abrir e salvar

async function abrirArquivo(arquivo) {
  if (!arquivo || !motorPronto) return;
  aguarde(T("Abrindo {nome}…", { nome: arquivo.name }));
  try {
    const info = JSON.parse(await chamar("abrir", await arquivo.arrayBuffer(), arquivo.name));
    reiniciar(arquivo.name, info.folhas);
    await mostrarFolha();
    avisar("desenho");
  } catch (e) {
    pronto();
    await mensagem(T("Mapeamento"), T("Não consegui abrir {nome}:", { nome: arquivo.name }) + "\n" + e.message);
  } finally {
    pronto();
  }
}

async function mostrarFolha() {
  const [w, h] = estado.folhas[estado.pagina];
  const escala = Math.min(2, PIXELS_MAX / Math.max(w, h)); // como no programa de mesa: lado maior até 5000 px
  const png = await chamar("folha_png", estado.pagina, escala);
  const img = $("imagem");
  if (img.src) URL.revokeObjectURL(img.src);
  img.src = URL.createObjectURL(new Blob([png], { type: "image/png" }));
  $("baloes").setAttribute("viewBox", `0 0 ${w} ${h}`);
  $("folha").hidden = false;
  $("inicio").hidden = true;
  redesenhar();
  avisar("folha");
}

async function salvarPdf() {
  const base = estado.nome.replace(/\.[^.]+$/, "");
  aguarde(T("Salvando {nome}…", { nome: base + ".pdf" }));
  try {
    const pdf = await chamar("gravar_pdf", JSON.stringify({ baloes: estado.baloes, zonas: [], estilo: estado.estilo,
      paginas: estado.folhas.map((_, i) => i) }));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([pdf], { type: "application/pdf" }));
    a.download = `${base} - baloneado.pdf`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    estado.salvo = true;
    estado.alterado = false;
    atualizarTitulo();
  } catch (e) {
    pronto();
    await mensagem(T("Mapeamento"), T("Não consegui salvar:") + "\n" + e.message);
  } finally {
    pronto();
  }
}

// ---------------------------------------------------------------- ações e eventos

function registrarAcoes() {
  A("abrir", { texto: T("Abrir"), icone: "folder-open-outline", atalho: "Ctrl+O", dica: T("Abrir PDF, DWG, DXF ou imagem"),
    ativo: () => motorPronto, faz: () => $("arquivo").click() });
  A("salvar", { texto: T("Salvar"), icone: "content-save-outline", atalho: "Ctrl+S", dica: T("Baixa o PDF com os balões"),
    ativo: temDesenho, faz: salvarPdf });
  // a Tarefa 3 completa desfazer/refazer (faz e ativo) com o histórico
  A("desfazer", { texto: T("Desfazer"), icone: "undo", atalho: "Ctrl+Z", ativo: () => false, faz() {} });
  A("refazer", { texto: T("Refazer"), icone: "redo", atalho: "Ctrl+Y", ativo: () => false, faz() {} });
  // Esc em cascata, como o _esc do programa: cancela o balão pendente (a Tarefa 3 soma tela cheia e seleção)
  A("esc", { texto: T("Cancelar"), icone: "close-circle-outline", atalho: "Esc", ativo: () => !!estado.pendente,
    faz: () => { estado.pendente = null; redesenhar(); } });
}

function ligarEventos() {
  $("arquivo").onchange = ev => { const f = ev.target.files[0]; ev.target.value = ""; abrirArquivo(f); };
  const inicio = $("abrir-inicio");
  $("icone-abrir").replaceWith(icone("folder-open-outline", 20));
  inicio.addEventListener("click", () => executar("abrir"));
  ligar("abrir", a => inicio.setAttribute("aria-disabled", a.ativo() ? "false" : "true"));
  document.addEventListener("dragover", ev => ev.preventDefault());
  document.addEventListener("drop", ev => {
    ev.preventDefault();
    const f = ev.dataTransfer.files[0];
    if (!f || !motorPronto) return;
    if (!/\.pdf$/i.test(f.name)) return mensagem(T("Mapeamento"), T("Nesta versão do site, abra um PDF."));
    abrirArquivo(f);
  });
  const svg = $("baloes");
  svg.addEventListener("click", ev => {
    const p = pontoDaFolha(ev);
    if (!estado.pendente) {
      estado.pendente = { n: estado.proximo, pag: estado.pagina, x: p.x, y: p.y, px: p.x, py: p.y };
      redesenhar();
      return;
    }
    const d = darId(Object.assign(estado.pendente, { px: p.x, py: p.y }));
    estado.pendente = null;
    estado.baloes.push(d);
    estado.proximo++;
    estado.alterado = true;
    redesenhar();
    avisar("mudou");
    chamar("ler_cota", d.pag, d.px, d.py, 7 * MM)
      .then(c => { d.cota = c; })
      .catch(e => console.warn("ler_cota falhou:", e));
  });
  svg.addEventListener("mousemove", ev => {
    if (!estado.pendente) return;
    const p = pontoDaFolha(ev);
    Object.assign(estado.pendente, { px: p.x, py: p.y });
    redesenhar();
  });
  svg.addEventListener("contextmenu", ev => { if (estado.pendente) { ev.preventDefault(); executar("esc"); } });
}

// ---------------------------------------------------------------- arranque

registrarAcoes();
iniciarUi();
montarCabecalho();
ligarEventos();
ligarSituacao();
ligarTeclado();
aguarde(T("Preparando o Mapeamento…"), T("A primeira vez pode levar um minuto."));
chamar("pronto")
  .then(() => chamar("larguras_hebo"))
  .then(l => { definirLarguras(JSON.parse(l)); motorPronto = true; atualizarAcoes(); pronto(); })
  .catch(e => {
    console.error(e);
    aguardeFalhou(T("Não consegui preparar o Mapeamento neste navegador."), T("Confira a internet e tente de novo."),
      () => location.reload());
  });

// textos novos: "Baixa o PDF com os balões", "Nesta versão do site, abra um PDF.", "Preparando o Mapeamento…",
// "A primeira vez pode levar um minuto.", "Não consegui preparar o Mapeamento neste navegador.",
// "Confira a internet e tente de novo.", "Tentar de novo" (os da fase 1), "Os desenhos não saem do seu computador."
