// Mapeamento na web — arranque: motor, ligação dos módulos, abrir e salvar.
import { chamar } from "./motor.js";
import { definirLarguras } from "./geometria.js";
import { estado, reiniciar, avisar, temDesenho } from "./estado.js";
import { A, ligar, executar, atualizarAcoes, ligarTeclado } from "./acoes.js";
import { iniciarUi, aguarde, pronto, aguardeFalhou, mensagem } from "./ui.js";
import { icone } from "./icones.js";
import { montarCabecalho } from "./faixa.js";
import { ligarSituacao, atualizarTitulo } from "./situacao.js";
import { montarVisor, limparFolhas, irPara, cancelar, telaCheia } from "./visor.js";
import { montarNavegador } from "./navegador.js";
import { T } from "./textos.js";

const $ = id => document.getElementById(id);
let motorPronto = false;

// ---------------------------------------------------------------- abrir e salvar

async function abrirArquivo(arquivo) {
  if (!arquivo || !motorPronto) return;
  aguarde(T("Abrindo {nome}…", { nome: arquivo.name }));
  try {
    const info = JSON.parse(await chamar("abrir", await arquivo.arrayBuffer(), arquivo.name));
    reiniciar(arquivo.name, info.folhas);
    limparFolhas();
    await irPara(0);
    avisar("desenho");
  } catch (e) {
    pronto();
    await mensagem(T("Mapeamento"), T("Não consegui abrir {nome}:", { nome: arquivo.name }) + "\n" + e.message);
  } finally {
    pronto();
  }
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
  // Esc em cascata, como o _esc do programa: cancela o balão pendente, senão sai da tela cheia (a Tarefa 3 soma a seleção)
  A("esc", { texto: T("Cancelar"), icone: "close-circle-outline", atalho: "Esc",
    ativo: () => !!estado.pendente || !!document.fullscreenElement,
    faz: () => { if (!cancelar() && document.fullscreenElement) telaCheia(); } });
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
}

// ---------------------------------------------------------------- arranque

registrarAcoes();
iniciarUi();
montarVisor();
montarNavegador();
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
