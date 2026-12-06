// Mapeamento na web — arranque: motor, ligação dos módulos, abrir e salvar.
import { chamar } from "./motor.js";
import { definirLarguras, MM } from "./geometria.js";
import { estado, reiniciar, avisar, temDesenho, selecionar, selecionados, mudou, voltar } from "./estado.js";
import { rotulo, renumerar, inserirNumero, acharConflito, trocarNumero } from "./baloes.js";
import { A, acoes, ligar, executar, estaAtiva, atalhoDe, atualizarAcoes, ligarTeclado } from "./acoes.js";
import { iniciarUi, aguarde, pronto, aguardeFalhou, mensagem, menuContexto, pedirNumero, confirmar, perguntar } from "./ui.js";
import { icone } from "./icones.js";
import { montarCabecalho, montarFaixa, mostrarAba } from "./faixa.js";
import { ligarSituacao, atualizarTitulo } from "./situacao.js";
import { montarVisor, limparFolhas, irPara, cancelar, telaCheia, ganchos, achar, refazerSeta, moverSelecao,
  folhaMostrada, largarGesto, centrar, ajustar } from "./visor.js";
import { montarNavegador } from "./navegador.js";
import { montarEstilo, estiloInicial } from "./estilo.js";
import { montarPaineis, fecharEdicao } from "./paineis.js";
import { T } from "./textos.js";

const $ = id => document.getElementById(id);
let motorPronto = false;

// ---------------------------------------------------------------- abrir e salvar

async function abrirArquivo(arquivo) {
  if (!arquivo || !motorPronto || !(await podeFechar())) return;
  aguarde(T("Abrindo {nome}…", { nome: arquivo.name }));
  try {
    const info = JSON.parse(await chamar("abrir", await arquivo.arrayBuffer(), arquivo.name));
    reiniciar(arquivo.name, info.folhas, estiloInicial());
    limparFolhas();
    try {
      await irPara(0);
    } catch (e) {                     // a 1ª folha não veio: volta à tela inicial, sem desenho pela metade
      reiniciar();
      limparFolhas();
      throw e;
    } finally {
      avisar("desenho");
    }
  } catch (e) {
    pronto();
    await mensagem(T("Mapeamento"), T("Não consegui abrir {nome}:", { nome: arquivo.name }) + "\n" + e.message);
  } finally {
    pronto();
  }
}

const nomePdf = () => `${estado.nome.replace(/\.[^.]+$/, "")} - baloneado.pdf`;

// Salvar (Ctrl+S) e PDF: baixa o PDF com os balões. Devolve se salvou.
async function salvarPdf() {
  cancelar();                         // como o salvar do programa: o balão pendente sai (a seta refeita volta)
  const base = estado.nome.replace(/\.[^.]+$/, "");
  aguarde(T("Salvando {nome}…", { nome: base + ".pdf" }));
  try {
    const pdf = await chamar("gravar_pdf", JSON.stringify({ baloes: estado.baloes, zonas: [], estilo: estado.estilo,
      paginas: estado.folhas.map((_, i) => i) }));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([pdf], { type: "application/pdf" }));
    a.download = nomePdf();
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    estado.salvo = true;
    estado.alterado = false;
    atualizarTitulo();
    return true;
  } catch (e) {
    pronto();
    await mensagem(T("Mapeamento"), T("Não consegui salvar:") + "\n" + e.message);
    return false;
  } finally {
    pronto();
  }
}

// Mudança não salva: pergunta se salva antes, como o pode_fechar do programa. No site o trabalho ainda não fica
// guardado no navegador (fase 3), então pergunta sempre que há mudança depois do último Salvar.
async function podeFechar() {
  fecharEdicao(true);                 // a célula em edição grava antes (pode ser a única mudança)
  if (!temDesenho() || !estado.alterado) return true;
  const r = await perguntar(T("Mapeamento"), T("Salvar as alterações em {nome}?", { nome: nomePdf() }),
    [["salvar", T("Salvar")], ["descartar", T("Descartar")]]);
  if (!r) return false;
  return r === "descartar" || salvarPdf();
}

// Fechar: volta à tela inicial (na aba Início), como o fechar_desenho do programa.
async function fecharDesenho() {
  if (!temDesenho() || !(await podeFechar())) return;
  cancelar();
  reiniciar();
  limparFolhas();
  avisar("desenho");
  mostrarAba(1);
}

// ---------------------------------------------------------------- ações e eventos

function registrarAcoes() {
  A("abrir", { texto: T("Abrir"), icone: "folder-open-outline", atalho: "Ctrl+O", dica: T("Abrir PDF, DWG, DXF ou imagem"),
    ativo: () => motorPronto, faz: () => $("arquivo").click() });
  A("salvar", { texto: T("Salvar"), icone: "content-save-outline", atalho: "Ctrl+S", dica: T("Baixa o PDF com os balões"),
    ativo: temDesenho, faz: salvarPdf });
  // Arquivo: Fechar (sem atalho no site: o navegador toma o Ctrl+W) e PDF já funcionam; o resto chega na fase 3
  A("fechar", { texto: T("Fechar"), icone: "close", dica: T("Fechar o desenho"), ativo: temDesenho, faz: fecharDesenho });
  A("pdf", { texto: T("PDF"), icone: "file-pdf-box", dica: T("Salvar em PDF (vetorial)"), ativo: temDesenho, faz: salvarPdf });
  A("recentes", { texto: T("Recentes"), icone: "history", dica: T("Desenhos abertos por último"), futuro: true, faz() {} });
  A("salvar_como", { texto: T("Salvar como"), icone: "content-save-edit-outline", atalho: "Ctrl+Shift+S",
    dica: T("Escolher outro formato (PDF, imagem, CAD ou Excel), qualidade e lugar"), futuro: true, faz() {} });
  A("jpg", { texto: T("JPEG"), icone: "image-outline", dica: T("Salvar como imagem JPEG"), futuro: true, faz() {} });
  A("png", { texto: T("PNG"), icone: "image-outline", dica: T("Salvar como imagem PNG"), futuro: true, faz() {} });
  A("dwg", { texto: T("DWG"), icone: "format-list-bulleted", dica: T("Salvar em DWG (AutoCAD)"), futuro: true, faz() {} });
  A("dxf", { texto: T("DXF"), icone: "format-list-bulleted", dica: T("Salvar em DXF"), futuro: true, faz() {} });
  A("excel", { texto: T("Lista Excel"), icone: "file-table-outline", atalho: "Ctrl+E",
    dica: T("Relatório de cotas em Excel, com mín/máx e OK/NOK"), futuro: true, faz() {} });
  A("imprimir", { texto: T("Imprimir"), icone: "printer-outline", atalho: "Ctrl+P", dica: T("Imprimir o desenho com os balões"),
    futuro: true, faz() {} });
  // Desfazer/Refazer nunca ficam desabilitados com desenho; com balão pendente, só cancelam o pendente.
  const voltarOuCancelar = passo => {
    if (cancelar()) return;
    largarGesto();                    // arrastando ou no laço: o gesto acaba ali, sem passo
    voltar(passo);
  };
  A("desfazer", { texto: T("Desfazer"), icone: "undo", atalho: "Ctrl+Z", repete: true, ativo: temDesenho, faz: () => voltarOuCancelar(-1) });
  A("refazer", { texto: T("Refazer"), icone: "redo", atalho: ["Ctrl+Y", "Ctrl+Shift+Z"], repete: true, ativo: temDesenho,
    faz: () => voltarOuCancelar(1) });
  // Esc em cascata, como o _esc do programa: cancela o balão pendente, senão sai da tela cheia, senão tira a seleção
  A("esc", { texto: T("Cancelar"), icone: "close-circle-outline", atalho: "Esc",
    ativo: () => !!estado.pendente || !!document.fullscreenElement || estado.sel.size > 0,
    faz: () => {
      if (cancelar()) return;
      if (document.fullscreenElement) telaCheia();
      else selecionar([]);
    } });

  // Início › Numeração, Seleção e Balão (N = selecionados em qualquer folha, como o habilitar do programa)
  const n = () => estado.sel.size;
  A("renumerar", { texto: T("Renumerar"), icone: "sort-numeric-ascending", dica: T("Renumera 1, 2, 3… na ordem atual, sem buracos"),
    ativo: temDesenho, faz: renumerarTudo });
  A("espaco", { texto: T("Inserir nº"), icone: "plus", dica: T("Abre espaço na sequência: do nº escolhido em diante, todos somam 1"),
    ativo: temDesenho, faz: inserirNumeroDlg });
  A("tudo", { texto: T("Selecionar tudo"), icone: "select-all", atalho: "Ctrl+A", dica: T("Seleciona todos os balões da folha"),
    ativo: temDesenho, faz: selecionarTudo });
  A("nada", { texto: T("Limpar seleção"), icone: "selection-off", dica: T("Tira a seleção") + "  (Esc)",
    ativo: () => n() > 0, faz: () => selecionar([]) });
  A("excluir", { texto: T("Excluir"), icone: "delete-outline", atalho: "Delete", dica: T("Exclui os balões selecionados"),
    ativo: () => n() > 0, faz: excluir });
  A("numero", { texto: T("Mudar nº"), icone: "pencil-outline", atalho: "F2", dica: T("Muda o número do balão selecionado"),
    ativo: () => n() === 1, faz: () => mudarNumero(selecionados()[0]) });
  A("seta", { texto: T("Refazer seta"), icone: "refresh", atalho: "R", dica: T("A seta do balão selecionado volta para o mouse"),
    ativo: () => n() === 1 && !estado.pendente, faz: () => refazerSeta(selecionados()[0]) });
  // Estilo: textos e ícones aqui; o estilo.js completa faz, ativo e os atalhos (e registra "igualar").
  A("copiar", { texto: T("Copiar estilo"), curto: T("Copiar"), icone: "content-copy", atalho: "Ctrl+Shift+C",
    dica: T("Copia o estilo do balão selecionado"), ativo: () => false, faz() {} });
  A("colar", { texto: T("Colar estilo"), curto: T("Colar"), icone: "content-paste", atalho: "Ctrl+Shift+V",
    dica: T("Aplica o estilo copiado nos selecionados"), ativo: () => false, faz() {} });
  A("restaurar", { texto: T("Estilo padrão"), curto: T("Padrão"), icone: "backup-restore",
    dica: T("Os selecionados voltam ao estilo padrão"), ativo: () => false, faz() {} });
  A("zona", { texto: T("Nova zona"), icone: "vector-rectangle", atalho: "Z",
    dica: T("Arraste na folha para desenhar a zona (o botão direito arrastando também cria)"), futuro: true, faz() {} });

  // Setas movem os selecionados da folha 0,5 mm (Shift = 5 mm); passos seguidos = 1 Desfazer. Fora dos painéis.
  const podeMover = () => n() > 0 && !estado.pendente && !document.activeElement?.closest?.(".painel-tabela, .painel-lateral");
  for (const [tecla, dx, dy] of [["Left", -1, 0], ["Right", 1, 0], ["Up", 0, -1], ["Down", 0, 1]])
    for (const [mod, passo] of [["", 0.5], ["Shift+", 5]])
      A(`mover_${tecla}${mod ? "_5" : ""}`.toLowerCase(), { texto: T("Mover o selecionado"), atalho: mod + tecla, repete: true,
        ativo: podeMover, faz: () => moverSelecao(dx * passo * MM, dy * passo * MM) });
}

// ---------------------------------------------------------------- balões: numeração, exclusão, seleção

const OPCOES = { confirmar_excluir: true };   // a fase 3 liga às Configurações

function selecionarTudo() {
  cancelar();
  selecionar(estado.baloes.filter(d => d.pag === folhaMostrada()));
}

async function excluir() {
  const alvo = selecionados();
  if (!alvo.length) return;
  if (OPCOES.confirmar_excluir && !(await confirmar(T("Excluir"), T("Excluir {n} balão(ões)?", { n: alvo.length })))) return;
  cancelar();
  const ids = new Set(alvo.map(d => d.id));
  estado.baloes = estado.baloes.filter(d => !ids.has(d.id));
  estado.sel = new Set();
  mudou(null, true);
  avisar("selecao");
}

// Mudar nº (F2, duplo clique, menu): se outro balão da mesma zona já tem o número, pergunta se troca os dois.
async function mudarNumero(d) {
  if (!d) return;
  const n = await pedirNumero(T("Número do balão"), T("Novo número:"), d.n, 1, 9999);
  if (n == null || n === d.n || !estado.baloes.includes(d)) return;
  if (acharConflito(estado.baloes, d, n) &&
      !(await confirmar(T("Número do balão"), T("O balão {n} já existe. Trocar os dois números?", { n: rotulo({ ...d, n }) })))) return;
  trocarNumero(estado.baloes, d, n);
  mudou(null, true);
}

function renumerarTudo() {
  renumerar(estado.baloes);
  mudou(null, true);
}

// Inserir nº: abre espaço a partir do nº escolhido (este e os seguintes somam 1), na zona do 1º selecionado.
async function inserirNumeroDlg() {
  const sel = selecionados();
  const n = await pedirNumero(T("Inserir número"), T("Abrir espaço a partir do nº (este e os seguintes somam 1):"),
    sel[0]?.n ?? estado.proximo, 1, 9999);
  if (n == null) return;
  const zona = sel[0]?.zona || null;
  inserirNumero(estado.baloes, n, zona);
  if (!zona) estado.proximo = n;
  mudou();
  selecionar([]);
}

// ---------------------------------------------------------------- menus do botão direito e duplo clique

function menuBalao(x, y, d) {
  if (!estado.sel.has(d.id)) selecionar([d]);
  const estilo = (chave, texto, icone) => ({ texto, icone, atalho: atalhoDe(acoes[chave]), ativo: () => estaAtiva(chave),
    faz: () => executar(chave) });
  menuContexto(x, y, [
    { texto: T("Mudar o número ({n})…", { n: rotulo(d) }), icone: "pencil-outline", atalho: "F2", faz: () => mudarNumero(d) },
    { texto: T("Refazer a seta"), icone: "refresh", atalho: "R", faz: () => refazerSeta(d) },
    { texto: T("Editar a cota na tabela"), icone: "file-table-outline", ativo: () => estaAtiva("editar_cota"),
      faz: () => executar("editar_cota", d) },
    "-",
    estilo("copiar", T("Copiar estilo"), "content-copy"),
    estilo("colar", T("Colar estilo"), "content-paste"),
    estilo("restaurar", T("Voltar ao estilo padrão"), "backup-restore"),
    "-",
    { acao: "excluir" },
  ]);
}

function menuVazio(x, y) {
  menuContexto(x, y, [
    { acao: "tudo" }, { acao: "colar" }, "-",
    { acao: "ajustar" }, { acao: "real" }, "-",
    { acao: "zona" }, "-",
    { acao: "tabela" },
  ]);
}

function ligarGanchos() {
  ganchos.aoBotaoDireito = (p, ev) => {
    const h = achar(p);
    if (h) menuBalao(ev.clientX, ev.clientY, h.d);
    else menuVazio(ev.clientX, ev.clientY);
  };
  ganchos.aoDuploClique = p => {
    const h = achar(p);
    if (h) mudarNumero(h.d);
    return !!h;
  };
}

function ligarEventos() {
  $("arquivo").onchange = ev => { const f = ev.target.files[0]; ev.target.value = ""; abrirArquivo(f); };
  const inicio = $("abrir-inicio");
  $("icone-abrir").replaceWith(icone("folder-open-outline", 20));
  inicio.addEventListener("click", () => executar("abrir"));
  ligar("abrir", a => inicio.setAttribute("aria-disabled", a.ativo() ? "false" : "true"));
  // Mudança não salva: o navegador pergunta antes de fechar ou recarregar a aba (o texto da pergunta é dele)
  addEventListener("beforeunload", ev => {
    fecharEdicao(true);
    if (!temDesenho() || !estado.alterado) return;
    ev.preventDefault();
    ev.returnValue = "";              // navegadores mais antigos só perguntam com o returnValue
  });
  document.addEventListener("dragover", ev => ev.preventDefault());
  document.addEventListener("drop", ev => {
    ev.preventDefault();
    const f = ev.dataTransfer.files[0];
    if (!f || !motorPronto) return;
    if (!/\.pdf$/i.test(f.name)) return mensagem(T("Mapeamento"), T("Nesta versão do site, abra um PDF."));
    abrirArquivo(f);
  });
}

// ---------------------------------------------------------------- arranque

registrarAcoes();
iniciarUi();
montarVisor();
ligarGanchos();
montarNavegador();
montarCabecalho();
montarEstilo();
montarPaineis({ mudarNumero, irPara, centrar, ajustar, folhaMostrada });
montarFaixa();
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
// "Descartar" (botão padrão do Qt na pergunta de salvar)
