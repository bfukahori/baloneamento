// Salvar como, Salvar e Imprimir, como o salvar_como/salvar/pode_gravar/imprimir do programa. Grava pela janela do
// sistema (File System Access: Chrome e Edge) ou, sem ela, baixando. As funções puras (nomes, folhas, zip) ficam sem
// DOM, para o Node testar; o motor e o visor chegam pelo montarSalvar (o Node importa este arquivo sem o trabalhador).
import { estado, ouvir, temDesenho } from "./estado.js";
import { ZONA } from "./zonas.js";
import { el, dica, dialogo, botaoDlg, cancelarDlg, perguntar, mensagem, aguarde, aguardeDica, pronto } from "./ui.js";
import { atualizarTitulo, mostrarMensagem } from "./situacao.js";
import { icone } from "./icones.js";
import { op } from "./opcoes.js";
import { T } from "./textos.js";
import { guardarDepois } from "./projetos.js";

// FORMATOS do motor: formato → [nome, descrição, ícone, tipo]
export const FORMATOS = {
  pdf: ["PDF", "Vetorial. Para enviar, imprimir e arquivar.", "file-pdf-box", "vetor"],
  jpg: ["JPEG", "Imagem leve, boa para e-mail e WhatsApp.", "image-outline", "imagem"],
  png: ["PNG", "Imagem sem perda, traço nítido.", "image-outline", "imagem"],
  tif: ["TIFF", "Imagem sem perda para arquivo técnico.", "image-outline", "imagem"],
  webp: ["WebP", "Imagem moderna, pequena e nítida.", "image-outline", "imagem"],
  bmp: ["BMP", "Imagem sem compressão.", "image-outline", "imagem"],
  svg: ["SVG", "Vetorial para web e edição.", "vector-curve", "vetor"],
  dwg: ["DWG", "AutoCAD. Balões na camada BALOES.", "format-list-bulleted", "cad"],
  dxf: ["DXF", "CAD aberto, qualquer programa.", "format-list-bulleted", "cad"],
  xlsx: ["Excel", "Lista de cotas com mín/máx e OK/NOK.", "file-table-outline", "lista"],
};

// DPIS do programa: [rótulo, dpi] (0 = Personalizado…)
export const DPIS = [["150 dpi · rascunho", 150], ["200 dpi · normal", 200], ["300 dpi · alta (impressão)", 300],
  ["600 dpi · máxima", 600], ["Personalizado…", 0]];

const MIME = { pdf: "application/pdf", jpg: "image/jpeg", png: "image/png", tif: "image/tiff", webp: "image/webp", bmp: "image/bmp",
  svg: "image/svg+xml", dxf: "image/vnd.dxf", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  zip: "application/zip" };

// ---------------------------------------------------------------- funções puras

// [pode, motivo]: o disponivel do programa. No site, o DWG só se grava no programa instalado.
export const disponivel = f => (f === "dwg" ? [false, T("Disponível no programa instalado")] : [f in FORMATOS, ""]);

// Tira a extensão de arquivo conhecida ("placa.pdf" → "placa"; "placa.v2" fica como está).
export const semExtensao = nome => nome.replace(/\.(pdf|jpe?g|png|tiff?|webp|bmp|svg|dwg|dxf|xlsx|zip)$/i, "");

// Tipo do arquivo pelo nome (o download e a janela do sistema).
export const mimeDe = nome => MIME[(nome.match(/\.(\w+)$/)?.[1] ?? "").toLowerCase()] ?? "application/octet-stream";

// Nome do arquivo ao trocar de formato, como o _formato do programa: o nome digitado com a extensão nova; vazio,
// "{desenho} - BALONEADO"; a Lista Excel troca o " - BALONEADO" por " - COTAS" (e os outros formatos, o contrário).
export function nomeParaFormato(atual, formato, desenho) {
  const baloneado = ` - ${T("BALONEADO")}`, cotas = ` - ${T("COTAS")}`;
  let base = semExtensao(atual.trim()) || semExtensao(desenho) + baloneado;
  base = base.replace(cotas, baloneado);
  if (formato === "xlsx") base = base.replace(baloneado, cotas);
  return `${base}.${formato}`;
}

// Nome escolhido no diálogo → nome sem extensão e sem pasta, que o sistema aceita (vazio = o nome padrão).
export function nomeEscolhido(texto, formato, desenho) {
  const nome = texto.split(/[\\/]/).pop().replace(/[<>:"|?*\u0000-\u001f]/g, "_").trim();
  return semExtensao(nome).replace(/[. ]+$/, "") || semExtensao(nomeParaFormato("", formato, desenho));
}

// Folhas que vão no arquivo, como o paginas_por do programa: "atual", "baloes" (sem balão = a atual) ou "todas".
export function paginasPor(folhas, e) {
  if (folhas === "atual") return [e.pagina];
  if (folhas === "baloes") {
    const p = [...new Set(e.baloes.map(d => d.pag))].sort((a, b) => a - b);
    return p.length ? p : [e.pagina];
  }
  return e.folhas.map((_, i) => i);
}

// Arquivos que o salvar vai gravar, como o _saidas do programa: imagem e SVG de várias folhas saem um por folha
// ("{nome} - folha 2.png", o mesmo nome que o motor dá); o resto, um arquivo (o DXF conta só ele).
export function saidas(nome, formato, paginas) {
  if ((FORMATOS[formato]?.[3] === "imagem" || formato === "svg") && paginas.length > 1)
    return paginas.map(i => `${nome} - ${T("folha")} ${i + 1}.${formato}`);
  return [`${nome}.${formato}`];
}

// Quantos arquivos o motor grava: os do saidas e, no DXF, mais uma imagem de fundo por folha escaneada que vai nele
// (escaneadas = as folhas do folhas_escaneadas da ponte; [] no desenho que veio de CAD).
export function quantosArquivos(formato, paginas, escaneadas = []) {
  const n = saidas("", formato, paginas).length;
  return formato === "dxf" ? n + paginas.filter(i => escaneadas.includes(i)).length : n;
}

// Extensão do arquivo que a janela do sistema grava: a do formato ou, quando saem vários arquivos, "zip" (todos
// juntos num .zip).
export const extensaoNaJanela = (formato, paginas, escaneadas = []) =>
  (quantosArquivos(formato, paginas, escaneadas) > 1 ? "zip" : formato);

// No download: até 3 arquivos, um por um; mais que isso, um .zip.
export const emZip = arquivos => arquivos.length > 3;

// Tamanho da imagem da folha [largura, altura] (pontos) no dpi, como o _estimar do programa.
export function tamanhoImagem([largura, altura], dpi) {
  const w = Math.trunc(largura / 72 * dpi), h = Math.trunc(altura / 72 * dpi);
  return { w, h, mp: (w * h / 1e6).toFixed(0) };
}

// Data no formato curto do idioma (a da Lista Excel), como o QLocale.ShortFormat do programa.
export function dataCurta(idioma, data = new Date()) {
  try {
    return new Intl.DateTimeFormat(idioma || "pt-BR", { dateStyle: "short" }).format(data);
  } catch {
    return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" }).format(data);
  }
}

// O último Salvar guardado no projeto serve? {formato do FORMATOS, folhas todas/atual/baloes, nome, dpi e qualidade
// numéricos quando vierem}. Senão o projeto reabre sem ele (o Ctrl+S pergunta de novo).
export function saidaValida(s) {
  const num = x => x == null || (typeof x === "number" && Number.isFinite(x));
  return s != null && typeof s === "object" && !Array.isArray(s) && Object.hasOwn(FORMATOS, s.formato) &&
    ["todas", "atual", "baloes"].includes(s.folhas) && typeof s.nome === "string" && s.nome !== "" && num(s.dpi) && num(s.qualidade);
}

// Erro do motor sem o tipo do Python na frente ("RuntimeError: A folha 1…" → "A folha 1…").
export const textoErro = msg => String(msg).replace(/^[\w.]*(Error|Exception):\s*/, "");

// ---------------------------------------------------------------- ligação com o app

let ctx = {};           // do app: gravar, chamar, configurar, cancelar, emOrdem
// Onde o último Salvar gravou (some com o desenho): {tipo: "arquivo", alca, zip} | {tipo: "download"}. zip = os
// arquivos foram juntos num .zip na alça.
let destino = null;
// Promise com as folhas escaneadas do desenho (o folhas_escaneadas da ponte), pedida uma vez (some com o desenho).
let escaneadas = null;

// Liga o salvar ao motor e ao visor. dep = {gravar, chamar, configurar, cancelar, emOrdem}.
export function montarSalvar(dep) {
  ctx = dep;
  ouvir("desenho", () => { destino = null; escaneadas = null; });
}

// Janela do sistema para escolher onde e com que nome salvar (File System Access: Chrome e Edge).
const temJanelaDoSistema = () => typeof globalThis.showSaveFilePicker === "function";
const ID_JANELA = "mapeamento-salvar";   // o navegador lembra a última pasta por este id
const ESPERA_ESCANEADAS = 3000;          // ms; o navegador só abre a janela do sistema logo depois do clique

// Pede ao motor as folhas escaneadas (sem esperar): o Salvar como pergunta ao abrir o diálogo, e o clique em Salvar
// já acha a resposta pronta. Se o motor falhar, vale [] (DXF sem imagem) e a próxima vez pergunta de novo.
function pedirEscaneadas() {
  if (!escaneadas) {
    const p = Promise.resolve().then(() => ctx.chamar("folhas_escaneadas")).then(JSON.parse).catch(e => {
      console.warn("folhas escaneadas:", e);
      if (escaneadas === p) escaneadas = null;
      return [];
    });
    escaneadas = p;
  }
  return escaneadas;
}

// As folhas escaneadas, esperando no máximo ESPERA_ESCANEADAS; null se o motor não respondeu a tempo.
const escaneadasAgora = () =>
  Promise.race([pedirEscaneadas(), new Promise(r => setTimeout(() => r(null), ESPERA_ESCANEADAS))]);

// Tipo do arquivo na janela do sistema (o filtro "Salvar como tipo").
function tipoNaJanela(ext) {
  const descricao = ext === "zip" ? "ZIP" : FORMATOS[ext][0];
  return { description: descricao, accept: { [mimeDe("." + ext)]: ["." + ext] } };
}

// Nome que o Salvar vai gravar (a pergunta antes de fechar).
export function nomeSaida() {
  const s = estado.saida;
  return s ? `${s.nome}.${s.formato}` : nomeParaFormato("", op("formato_padrao"), estado.nome);
}

// ---------------------------------------------------------------- Salvar como e Salvar

// Salvar como (Ctrl+Shift+S, Exportar): o diálogo, depois a janela do sistema para salvar o arquivo (vários arquivos
// vão juntos num .zip) e a gravação. Sem a janela do sistema, baixa. Devolve se salvou.
export async function salvarComo(formato = null) {
  if (!temDesenho()) return false;
  ctx.cancelar();
  const janela = temJanelaDoSistema();
  if (janela) pedirEscaneadas();                    // o DXF leva imagem de fundo? (a resposta chega com o diálogo aberto)
  const s = estado.saida;
  const o = await dialogoSalvar(formato || s?.formato || op("formato_padrao"), s);
  if (!o) return false;
  const paginas = paginasPor(o.folhas, estado);
  let dest = { tipo: "download" };
  if (janela) {
    // a janela do sistema tem de abrir logo depois do clique em Salvar (o navegador só deixa com o clique recente)
    try {
      // sem resposta do motor a tempo, conta o DXF sem imagem (se vierem imagens, elas baixam ao lado)
      const esc = o.formato === "dxf" ? (await escaneadasAgora()) ?? [] : [];
      const ext = extensaoNaJanela(o.formato, paginas, esc);
      const alca = await globalThis.showSaveFilePicker({ id: ID_JANELA, suggestedName: `${o.nome}.${ext}`,
        types: [tipoNaJanela(ext)] });
      o.nome = semExtensao(alca.name);              // o nome que ficou na janela do sistema
      // arquivo vazio = a janela acabou de criar: se a gravação falhar, ele é apagado (não fica um arquivo de 0 byte)
      let novo = false;
      try { novo = (await alca.getFile()).size === 0; } catch { /* sem ler: fica como está */ }
      dest = { tipo: "arquivo", alca, novo, zip: ext === "zip" };
    } catch (e) {
      if (e?.name === "AbortError") return false;   // fechou a janela do sistema sem escolher
      console.warn("janela do sistema:", e);        // o navegador não deixou (moldura, política): baixa
      dest = { tipo: "download" };
    }
  }
  return gravarEm(o, paginas, dest, T("Salvar como"));
}

// Salvar (Ctrl+S): grava de novo no mesmo formato e no mesmo arquivo, sem perguntar. Na 1ª vez (ou se o arquivo não
// serve mais: era um arquivo só e agora são vários, ou o contrário), vira Salvar como; no download, baixa de novo direto.
export async function salvar() {
  if (!temDesenho()) return false;
  ctx.cancelar();
  const s = estado.saida;
  if (!s || !disponivel(s.formato)[0] || !destino) return salvarComo(s?.formato || null);
  const o = { ...s }, paginas = paginasPor(o.folhas, estado);
  if (destino.tipo === "arquivo") {
    const esc = o.formato === "dxf" ? await escaneadasAgora() : [];
    // sem resposta do motor (null), fica o que era
    if (esc && (extensaoNaJanela(o.formato, paginas, esc) === "zip") !== destino.zip) return salvarComo(o.formato);
    if (!(await permitido(destino.alca))) return salvarComo(o.formato);
  }
  return gravarEm(o, paginas, destino, T("Salvar"));
}

// O navegador ainda deixa gravar na alça? (Na mesma sessão, sim; senão pergunta, com o Ctrl+S como clique.)
async function permitido(alca) {
  if (typeof alca.queryPermission !== "function") return true;
  try {
    if ((await alca.queryPermission({ mode: "readwrite" })) === "granted") return true;
    return (await alca.requestPermission({ mode: "readwrite" })) === "granted";
  } catch {
    return false;
  }
}

// Espera o giro que estiver andando (os balões e as folhas do motor ficam iguais aos da tela).
const esperarGiros = () => new Promise(r => ctx.emOrdem(r));

// Pede os arquivos ao motor: {formato, paginas, …} com os balões, as zonas e o estilo de agora.
async function arquivosDoMotor(o, paginas) {
  await ctx.configurar({ zona: { ...ZONA } });     // o motor desenha as zonas com o estilo de agora
  return ctx.gravar({ formato: o.formato, paginas, dpi: o.dpi, qualidade: o.qualidade, baloes: estado.baloes,
    zonas: estado.zonas, estilo: estado.estilo, nome: o.nome, desenho: estado.nome, medicoes: op("medicoes"),
    casas: op("casas"), data: dataCurta(globalThis.document?.documentElement?.lang) }, aguardeDica);
}

// Grava no destino com o Aguarde e o andamento; erro vira a mensagem do programa. Devolve se salvou.
async function gravarEm(o, paginas, dest, titulo) {
  await esperarGiros();
  aguarde(T("Salvando {nome}…", { nome: `${o.nome}.${o.formato}` }));
  let nomes;
  try {
    nomes = await escrever(dest, o, await arquivosDoMotor(o, paginas));
  } catch (e) {
    pronto();
    if (dest.novo) await dest.alca.remove?.().catch(() => {});
    await mensagem(titulo, T("Não consegui salvar:") + "\n" + textoErro(e.message ?? e));
    return false;
  } finally {
    pronto();
  }
  salvo(o, nomes, dest);
  return true;
}

// Escreve os arquivos [[nome, bytes], ...] no destino. Devolve os nomes gravados (com zip, o do zip).
async function escrever(dest, o, arquivos) {
  if (dest.tipo === "arquivo") {
    if (dest.zip) {
      await escreverAlca(dest.alca, await ctx.chamar("zip_bytes", arquivos));
      return [dest.alca.name];
    }
    await escreverAlca(dest.alca, arquivos[0][1]);
    // o DXF trouxe imagem de fundo que a janela não esperava (o motor não respondeu a tempo): ela baixa ao lado
    await baixarTodos(arquivos.slice(1));
    return [dest.alca.name, ...arquivos.slice(1).map(([nome]) => nome)];
  }
  if (emZip(arquivos)) arquivos = [[`${o.nome}.zip`, await ctx.chamar("zip_bytes", arquivos)]];
  await baixarTodos(arquivos);
  return arquivos.map(([nome]) => nome);
}

async function baixarTodos(arquivos) {
  for (const [i, [nome, bytes]] of arquivos.entries()) {
    if (i) await new Promise(r => setTimeout(r, 250));   // um de cada vez: o navegador perde downloads seguidos demais
    baixar(nome, bytes);
  }
}

async function escreverAlca(alca, bytes) {
  const w = await alca.createWritable();
  try {
    await w.write(bytes);
    await w.close();
  } catch (e) {
    await w.abort?.().catch(() => {});
    throw e;
  }
}

function baixar(nome, bytes) {
  const a = el("a", { href: URL.createObjectURL(new Blob([bytes], { type: mimeDe(nome) })), download: nome });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

// O _salvo do programa: guarda a saída (o Ctrl+S e o projeto), limpa o "alterado" e mostra "Salvo: …" na barra.
function salvo(o, nomes, dest) {
  destino = dest;
  dest.novo = false;                                // gravado: um erro no próximo Ctrl+S não apaga o arquivo
  estado.saida = { formato: o.formato, folhas: o.folhas, dpi: o.dpi, qualidade: o.qualidade, nome: o.nome };
  estado.salvo = true;
  estado.alterado = false;
  guardarDepois();                                  // o projeto leva o último Salvar
  atualizarTitulo();
  mostrarMensagem(T("Salvo: {arquivos}", { arquivos: nomes.slice(0, 3).join(", ") + (nomes.length > 3 ? " …" : "") }));
}

// ---------------------------------------------------------------- diálogo Salvar como

/* O DialogoSalvar do programa: formatos à esquerda (o DWG desabilitado), à direita resolução e qualidade (imagem),
   a nota do formato, as folhas e o nome do arquivo (a pasta vem na janela do sistema). anterior = a última saída.
   → Promise<{formato, folhas, dpi, qualidade, nome} | null>. */
async function dialogoSalvar(formato, anterior) {
  if (!disponivel(formato)[0]) formato = Object.keys(FORMATOS).find(f => disponivel(f)[0]);
  const base = anterior || { dpi: op("dpi_padrao"), qualidade: op("qualidade_padrao") };
  let atual = null;

  const itens = Object.entries(FORMATOS).map(([chave, [nome, desc, ic]]) => {
    const [pode, motivo] = disponivel(chave);
    const b = el("button", { type: "button", class: "formato", role: "option", "data-formato": chave,
      "aria-disabled": pode ? "false" : "true", "aria-selected": "false", tabindex: "-1" },
    icone(ic, 24), el("span", { class: "texto-formato" },
      el("b", {}, pode ? nome : T("{nome}  (indisponível)", { nome })), el("small", {}, pode ? T(desc) : `${motivo}.`)));
    if (pode) b.addEventListener("click", () => escolher(chave));
    else dica(b, motivo);
    return b;
  });
  const lista = el("div", { class: "lista-formatos", role: "listbox", "aria-label": T("Salvar como") }, itens);
  lista.addEventListener("keydown", ev => {
    const passo = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
    if (!passo) return;
    ev.preventDefault();
    const ok = Object.keys(FORMATOS).filter(f => disponivel(f)[0]);
    escolher(ok[(ok.indexOf(atual) + passo + ok.length) % ok.length], true);
  });

  const titulo = el("h3", { class: "titulo-formato" }), desc = el("p", { class: "desc-formato" });
  // imagem: resolução (Personalizado… mostra o número), qualidade (JPEG e WebP) e o tamanho da imagem
  const dpi = el("select", {}, DPIS.map(([rot, v]) => el("option", { value: v }, T(rot))));
  const dpiLivre = el("input", { type: "number", min: 50, max: 1200, step: 10, value: 300, class: "dpi-livre" });
  const qualidade = el("input", { type: "range", min: 40, max: 100, value: base.qualidade ?? 92 });
  const rotQ = el("span", { class: "rot-qualidade" });
  const estimativa = el("p", { class: "nota-salvar" });
  const linhaQ = el("label", { class: "linha-salvar" }, el("span", {}, T("Qualidade")), qualidade, rotQ);
  const caixaImagem = el("div", { class: "caixa-salvar" },
    el("label", { class: "linha-salvar" }, el("span", {}, T("Resolução")), dpi, dpiLivre), linhaQ, estimativa);
  const nota = el("p", { class: "nota-formato" });
  const radio = (valor, texto) => el("label", { class: "opcao-folhas" },
    el("input", { type: "radio", name: "folhas-salvar", value: valor }), el("span", {}, texto));
  const caixaFolhas = el("div", { class: "caixa-salvar" }, el("div", { class: "titulo-salvar" }, T("Folhas")),
    el("div", { class: "folhas-salvar" }, radio("todas", T("Todas")), radio("atual", T("Só a folha atual")),
      radio("baloes", T("Só as que têm balão"))));
  const nome = el("input", { type: "text", class: "nome-salvar", spellcheck: "false", autocomplete: "off",
    value: anterior ? `${anterior.nome}.${anterior.formato}` : "" });
  const painel = el("div", { class: "opcoes-salvar" }, titulo, desc, caixaImagem, nota, caixaFolhas,
    el("label", { class: "nome-arquivo" }, el("span", { class: "titulo-salvar" }, T("Nome do arquivo")), nome));

  const folhasMarcadas = () => painel.querySelector("input[name=folhas-salvar]:checked")?.value || "todas";
  const dpiEscolhido = () => Number(dpi.value) || Math.min(1200, Math.max(50, Math.round(Number(dpiLivre.value)) || 300));
  const estimar = () => {
    const { w, h, mp } = tamanhoImagem(estado.folhas[paginasPor(folhasMarcadas(), estado)[0]], dpiEscolhido());
    estimativa.textContent = T("Tamanho da imagem: {w} × {h} pixels ({mp} megapixels)", { w, h, mp });
  };
  dpi.addEventListener("change", () => { dpiLivre.hidden = Number(dpi.value) !== 0; estimar(); });
  dpiLivre.addEventListener("input", estimar);
  qualidade.addEventListener("input", () => { rotQ.textContent = `${qualidade.value} %`; });
  caixaFolhas.addEventListener("change", estimar);

  // valores de antes (a última saída) ou os padrões das Configurações
  const radios = [...painel.querySelectorAll("input[name=folhas-salvar]")];
  (radios.find(r => r.value === anterior?.folhas) ?? radios.find(r => r.value === "todas")).checked = true;
  const d = base.dpi ?? 300;
  dpi.value = DPIS.some(([, v]) => v === d) ? d : 0;
  dpiLivre.value = d;
  dpiLivre.hidden = Number(dpi.value) !== 0;
  rotQ.textContent = `${qualidade.value} %`;

  function escolher(f, focar = false) {
    atual = f;
    const [nomeF, descF, , tipo] = FORMATOS[f];
    for (const b of itens) {
      const sim = b.dataset.formato === f;
      b.setAttribute("aria-selected", sim ? "true" : "false");
      b.tabIndex = sim ? 0 : -1;
      if (sim && focar) b.focus();
    }
    titulo.textContent = T("Salvar como {formato}", { formato: nomeF });
    desc.textContent = T(descF);
    caixaImagem.hidden = tipo !== "imagem";
    caixaFolhas.hidden = tipo === "lista";
    linhaQ.hidden = f !== "jpg" && f !== "webp";
    const doCad = /\.(dwg|dxf)$/i.test(estado.nome);
    // com a janela do sistema, vários arquivos vão juntos num .zip (no download, até 3 baixam um por um)
    const janela = temJanelaDoSistema(), noZip = janela ? " " + T("Com várias folhas, os arquivos vão juntos num .zip.") : "";
    nota.textContent = {
      cad: doCad ? T("Os balões entram no DWG original, na camada BALOES, nas coordenadas reais do desenho.")
        : janela ? T("O original é PDF/imagem: linhas e textos viram entidades de CAD em mm (conversão aproximada). " +
          "Folha escaneada vai como imagem de fundo, junto com o DXF num .zip.")
          : T("O original é PDF/imagem: linhas e textos viram entidades de CAD em mm (conversão aproximada). " +
          "Folha escaneada vai como imagem de fundo, salva ao lado do arquivo."),
      imagem: T("Com várias folhas, sai um arquivo por folha (… - folha 2, folha 3…).") + noZip,
      vetor: T("Os balões saem em vetor: dá para ampliar sem perder nitidez.") +
        (f === "svg" ? " " + T("Uma página SVG por folha.") + noZip : ""),
      lista: T("Sai uma linha por balão, com Mín/Máx calculados da tolerância e o resultado OK/NOK automático ao digitar as medições."),
    }[tipo];
    nome.value = nomeParaFormato(nome.value, f, estado.nome);
    estimar();
  }
  escolher(formato);

  const r = await dialogo(T("Salvar como"), el("div", { class: "corpo-salvar" }, lista, painel),
    [cancelarDlg(T("Cancelar")), botaoDlg(T("Salvar"), "ok", true)], () => itens.find(b => b.dataset.formato === atual), "dlg-salvar");
  if (r !== "ok") return null;
  return { formato: atual, folhas: FORMATOS[atual][3] === "lista" ? "todas" : folhasMarcadas(), dpi: dpiEscolhido(),
    qualidade: Number(qualidade.value), nome: nomeEscolhido(nome.value, atual, estado.nome) };
}

// ---------------------------------------------------------------- imprimir

let impressao = null;   // {quadro, url} da última impressão (sai na próxima)

/* Imprimir (Ctrl+P): o PDF baloneado de todas as folhas, num <iframe> escondido, e a janela de impressão do
   navegador. Se o navegador não deixar (ou não mostra PDF na página, como no celular), abre o PDF numa aba nova
   para imprimir por ela. */
export async function imprimir() {
  if (!temDesenho()) return;
  ctx.cancelar();
  await esperarGiros();
  aguarde(T("Preparando a impressão…"));
  let pdf;
  try {
    pdf = (await arquivosDoMotor({ formato: "pdf", nome: "impressao" }, estado.folhas.map((_, i) => i)))[0][1];
  } catch (e) {
    pronto();
    await mensagem(T("Imprimir"), T("Não consegui preparar a impressão:") + "\n" + textoErro(e.message ?? e));
    return;
  } finally {
    pronto();
  }
  if (impressao) {
    impressao.quadro?.remove();
    URL.revokeObjectURL(impressao.url);
  }
  const url = URL.createObjectURL(new Blob([pdf], { type: "application/pdf" }));
  impressao = { url, quadro: null };
  if (globalThis.navigator?.pdfViewerEnabled === false) return abrirParaImprimir(url);
  const quadro = el("iframe", { class: "quadro-impressao", title: T("Imprimir"), "aria-hidden": "true", tabindex: "-1" });
  impressao.quadro = quadro;
  const carregou = new Promise(r => {
    quadro.addEventListener("load", () => r(true), { once: true });
    setTimeout(() => r(false), 15000);
  });
  quadro.src = url;
  document.body.append(quadro);
  if (await carregou) {
    const focado = document.activeElement;
    try {
      quadro.contentWindow.focus();
      quadro.contentWindow.print();
      return;
    } catch (e) {
      console.warn("imprimir:", e);
    } finally {
      devolverFoco(focado);
    }
  }
  return abrirParaImprimir(url);
}

// O foco volta para a página (no quadro do PDF, os atalhos do app param até clicar na tela): o elemento de antes ou,
// sem ele, o body.
function devolverFoco(focado) {
  globalThis.focus?.();
  if (focado && focado !== document.body && focado.isConnected && focado !== impressao?.quadro) {
    focado.focus({ preventScroll: true });
    if (document.activeElement === focado) return;
  }
  if (!document.body.hasAttribute("tabindex")) document.body.tabIndex = -1;
  document.body.focus({ preventScroll: true });
}

// O PDF numa aba nova; com a aba bloqueada (o clique já ficou para trás), pergunta e abre com o clique no botão.
async function abrirParaImprimir(url) {
  if (globalThis.open(url, "_blank")) return;
  const r = await perguntar(T("Imprimir"), T("O navegador não deixou imprimir direto. Abra o PDF e imprima por ele."),
    [["abrir", T("Abrir arquivo")]]);
  if (r === "abrir") globalThis.open(url, "_blank");
}

// textos novos: "Disponível no programa instalado", "Nome do arquivo", "Não consegui preparar a impressão:",
// "O navegador não deixou imprimir direto. Abra o PDF e imprima por ele.",
// "Com várias folhas, os arquivos vão juntos num .zip.",
// "O original é PDF/imagem: linhas e textos viram entidades de CAD em mm (conversão aproximada). Folha escaneada vai
// como imagem de fundo, junto com o DXF num .zip."
