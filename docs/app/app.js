// Mapeamento na web — fase 1: abrir PDF, pôr balões (2 cliques), salvar o PDF baloneado.
import { chamar } from "./motor.js";
import { definirLarguras, geometria, tracos, ESTILO_PADRAO, MM } from "./geometria.js";

const T = (t, kw = {}) => t.replace(/\{(\w+)\}/g, (_, k) => kw[k]);  // fase 3: tradução pelos idiomas/xx.json
const $ = id => document.getElementById(id);
const NS = "http://www.w3.org/2000/svg";
const PIXELS_MAX = 5000; // lado maior da folha renderizada, como no programa de mesa
let motorPronto = false;
const estado = { nome: "", folhas: [], pagina: 0, baloes: [], proximo: 1, pendente: null, estilo: { ...ESTILO_PADRAO } };

function aguarde(texto, dica = "") {
  $("aguarde-texto").textContent = texto;
  $("aguarde-dica").textContent = dica;
  $("aguarde").hidden = false;
}
const pronto = () => { $("aguarde").hidden = true; };

function situacao() {
  const [chip, msg] = !estado.folhas.length ? ["● " + T("PRONTO"), T("Abra um desenho (Ctrl+O) ou arraste o arquivo para a janela.")]
    : estado.pendente ? ["↗ " + T("SETA"), T("Clique na cota para fixar a ponta da seta  ·  Esc ou botão direito cancela")]
    : ["● " + T("BALÃO {n}", { n: estado.proximo }), T("Clique no vazio para pôr o balão {n}{aviso}  ·  clique num balão para selecionar  ·  arraste no vazio para selecionar vários  ·  roda = zoom", { n: estado.proximo, aviso: "" })];
  $("chip").textContent = chip;
  $("msg").textContent = msg;
}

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
  situacao();
}

function pontoDaFolha(ev) {
  const svg = $("baloes"), p = svg.createSVGPoint();
  p.x = ev.clientX; p.y = ev.clientY;
  return p.matrixTransform(svg.getScreenCTM().inverse());
}

async function abrirArquivo(arquivo) {
  if (!arquivo || !motorPronto) return;
  aguarde(T("Abrindo {nome}…", { nome: arquivo.name }));
  try {
    const info = JSON.parse(await chamar("abrir", await arquivo.arrayBuffer(), arquivo.name));
    Object.assign(estado, { nome: arquivo.name.replace(/\.[^.]+$/, ""), folhas: info.folhas, pagina: 0, baloes: [], proximo: 1, pendente: null });
    await mostrarFolha();
    $("salvar").disabled = false;
  } catch (e) {
    alert(T("Não consegui abrir:") + "\n" + e.message);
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
}

async function salvarPdf() {
  aguarde(T("Salvando {nome}…", { nome: estado.nome + ".pdf" }));
  try {
    const pdf = await chamar("gravar_pdf", JSON.stringify({ baloes: estado.baloes, zonas: [], estilo: estado.estilo,
      paginas: estado.folhas.map((_, i) => i) }));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([pdf], { type: "application/pdf" }));
    a.download = `${estado.nome} - baloneado.pdf`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  } catch (e) {
    alert(T("Não consegui salvar:") + "\n" + e.message);
  } finally {
    pronto();
  }
}

function ligar() {
  $("abrir").onclick = () => $("arquivo").click();
  $("arquivo").onchange = ev => { const f = ev.target.files[0]; ev.target.value = ""; abrirArquivo(f); };
  $("salvar").onclick = salvarPdf;
  document.addEventListener("dragover", ev => ev.preventDefault());
  document.addEventListener("drop", ev => { ev.preventDefault();
    const f = ev.dataTransfer.files[0];
    if (f && !/\.pdf$/i.test(f.name)) return alert(T("Nesta versão do site, abra um PDF."));
    abrirArquivo(f);
  });
  const svg = $("baloes");
  svg.addEventListener("click", async ev => {
    const p = pontoDaFolha(ev);
    if (!estado.pendente) {
      estado.pendente = { n: estado.proximo, pag: estado.pagina, x: p.x, y: p.y, px: p.x, py: p.y };
    } else {
      const d = Object.assign(estado.pendente, { px: p.x, py: p.y });
      estado.pendente = null;
      estado.baloes.push(d);
      estado.proximo++;
      redesenhar();
      chamar("ler_cota", d.pag, d.px, d.py, 7 * MM)
        .then(c => { d.cota = c; })
        .catch(e => console.warn("ler_cota falhou:", e));
      return;
    }
    redesenhar();
  });
  svg.addEventListener("mousemove", ev => {
    if (!estado.pendente) return;
    const p = pontoDaFolha(ev);
    Object.assign(estado.pendente, { px: p.x, py: p.y });
    redesenhar();
  });
  const cancelar = ev => { if (estado.pendente) { ev.preventDefault(); estado.pendente = null; redesenhar(); } };
  svg.addEventListener("contextmenu", cancelar);
  document.addEventListener("keydown", ev => {
    if (ev.key === "Escape") cancelar(ev);
    if (ev.ctrlKey && ev.key.toLowerCase() === "o" && motorPronto) { ev.preventDefault(); $("arquivo").click(); }
    if (ev.ctrlKey && ev.key.toLowerCase() === "s" && motorPronto && estado.folhas.length) { ev.preventDefault(); salvarPdf(); }
  });
}

ligar();
situacao();
chamar("pronto")
  .then(() => chamar("larguras_hebo"))
  .then(l => { definirLarguras(JSON.parse(l)); motorPronto = true; $("abrir").disabled = false; pronto(); })
  .catch(e => {
    console.error(e);
    $("aguarde").classList.add("erro");
    aguarde(T("Não consegui preparar o Mapeamento neste navegador."), T("Confira a internet e tente de novo."));
    $("tentar").hidden = false;
    $("tentar").onclick = () => location.reload();
  });
