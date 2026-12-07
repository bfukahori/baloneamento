// Mapeamento na web — arranque: motor, ligação dos módulos, abrir e fechar (salvar e imprimir ficam no salvar.js).
import { chamar, chamarComProgresso, configurar, gravar } from "./motor.js";
import { definirLarguras, MM } from "./geometria.js";
import { estado, reiniciar, avisar, avisarDepois, ouvir, temDesenho, selecionar, selecionados, mudou, voltar, rotacaoDoPasso,
  restaurarProjeto, projetoValido } from "./estado.js";
import { rotulo, renumerar, inserirNumero, acharConflito, trocarNumero, estiloCompleto } from "./baloes.js";
import { A, acoes, ligar, executar, estaAtiva, atalhoDe, atualizarAcoes, ligarTeclado } from "./acoes.js";
import { iniciarUi, aguarde, aguardeDica, pronto, aguardeFalhou, mensagem, menuContexto, pedirNumero, pedirTexto, confirmar,
  perguntar, el, dica, direitaParaEsquerda, ocupado } from "./ui.js";
import { icone } from "./icones.js";
import { montarCabecalho, montarFaixa, mostrarAba, definirTema } from "./faixa.js";
import { ligarSituacao, mostrarMensagem } from "./situacao.js";
import { montarVisor, limparFolhas, irPara, cancelar, telaCheia, ganchos, achar, refazerSeta, moverSelecao,
  folhaMostrada, largarGesto, centrar, ajustar, modoZona, emOrdem, girarFolhas, girarAoAbrir } from "./visor.js";
import { idZona, zonaEm, renumerarZona, nomearZona, excluirZona, baloesDaZona, mesmaRotacao, rotacaoNormal } from "./zonas.js";
import { montarNavegador } from "./navegador.js";
import { montarEstilo, controlesEstilo, controlesZonas, numeroMm, amostra, amostraZona } from "./estilo.js";
import { montarConfig, estiloInicial } from "./config.js";
import { montarPaineis, fecharEdicao } from "./paineis.js";
import { T, idiomaAtual, textosAtuais } from "./textos.js";
import { op, ouvirOp } from "./opcoes.js";
import { montarSalvar, salvar, salvarComo, imprimir, nomeSaida, saidaValida } from "./salvar.js";
import { impressaoDigital, lerProjeto, ligarProjetos, acompanhar, acompanhando, guardarAgora, guardaNoNavegador, abrirBanco,
  listarRecentes, lembrarRecente, limparRecentes, MAX_RECENTE, recarregandoSemPergunta } from "./projetos.js";

const $ = id => document.getElementById(id);
let motorPronto = false;
// o que o motor abre (o EXTENSOES do motor): DWG e DXF pelo ezdxf (o DWG antes pelo LibreDWG), imagem vira folha
const EXTENSOES = "*.pdf *.dwg *.dxf *.png *.jpg *.jpeg *.tif *.tiff *.bmp *.webp";

// ---------------------------------------------------------------- abrir e salvar

// Abre o desenho. Com diálogo, menu ou Aguarde na frente (Salvar como, Configurações...), não faz nada: soltar um
// arquivo ali abriria outro desenho por baixo do que está sendo feito.
async function abrirArquivo(arquivo) {
  if (!arquivo || !motorPronto || ocupado()) return;
  if (!EXTENSOES.split(" ").includes("*." + arquivo.name.split(".").pop().toLowerCase()))   // antes de fechar o atual
    return mensagem(T("Mapeamento"), T("Não consegui abrir {nome}:", { nome: arquivo.name }) + "\n" +
      `${T("Desenhos")} (${EXTENSOES})`);
  if (!(await podeFechar())) return;
  guardarAgora();                     // o que falta gravar do desenho de agora vai antes (os dados saem já)
  aguarde(T("Abrindo {nome}…", { nome: arquivo.name }));
  try {
    const bytes = await arquivo.arrayBuffer();
    // o projeto é do arquivo original (o DWG, não o DXF que o motor faz dele); o motor fica com os bytes depois. Sem a
    // impressão digital (crypto.subtle só existe em https ou localhost) ou sem ler o projeto, abre sem guardar nada.
    let chave = null, projeto = null;
    try {
      chave = await impressaoDigital(bytes);
      projeto = await lerProjeto(chave);
    } catch (e) {
      console.warn("projeto guardado:", e);
      chave = projeto = null;
    }
    // DXF e DWG: na 1ª vez o motor carrega o ezdxf (e o LibreDWG), com o "Preparando…" no Aguarde
    const info = JSON.parse(await chamarComProgresso("abrir", aguardeDica, bytes, arquivo.name));
    reiniciar(arquivo.name, info.folhas, estiloInicial());
    acompanhar(chave);
    limparFolhas();
    let n = 0;
    try {
      if (projeto) n = await continuar(projeto);
      await irPara(0);
    } catch (e) {                     // a 1ª folha não veio: volta à tela inicial, sem desenho pela metade
      acompanhar(null);               // (e o projeto guardado fica como estava)
      reiniciar();
      limparFolhas();
      throw e;
    } finally {
      avisar("desenho");
    }
    const grande = chave != null && arquivo.size > MAX_RECENTE;
    if (chave) lembrarRecente({ chave, nome: arquivo.name, tamanho: arquivo.size, arquivo }, op("qtd_recentes"));
    const avisos = [];
    if (n) avisos.push(T("Continuando de onde parou ({n} balões)", { n }));
    if (grande && !avisouGrande) avisos.push(T("Arquivo acima de 50 MB: fica fora dos recentes (o trabalho continua guardado)."));
    avisouGrande ||= grande;
    if (avisos.length) mostrarMensagem(avisos.join("   ·   "));
  } catch (e) {
    pronto();
    await mensagem(T("Mapeamento"), e.codigo === "dwg"
      ? T("Não consegui abrir o DWG.") + "\n" + T("No programa de CAD, salve o desenho como DXF e abra o DXF aqui.")
      : T("Não consegui abrir {nome}:", { nome: arquivo.name }) + "\n" + e.message);
  } finally {
    pronto();
  }
}

let avisouGrande = false;              // o aviso do arquivo acima de 50 MB sai uma vez por sessão

/* Reabre o projeto guardado do mesmo desenho, como o abrir do programa: as folhas giram no motor antes da 1ª aparecer e
   volta o resto (com o histórico). Projeto estragado ou de outro formato, ou giro que o motor recusa: abre limpo (a 1ª
   mudança grava por cima), para o desenho nunca ficar sem abrir. Devolve o nº de balões. */
async function continuar(p) {
  if (!projetoValido(p)) {
    console.warn("projeto guardado ignorado: formato inesperado");
    return 0;
  }
  const n = estado.folhas.length;
  const rot = Object.fromEntries(Object.entries(rotacaoNormal(p.rotacao)).filter(([f]) => Number(f) < n));
  if (Object.keys(rot).length) {
    try {
      estado.folhas = await girarAoAbrir(rot);   // os balões foram gravados na folha já girada
    } catch (e) {
      console.warn("projeto guardado ignorado: giro recusado:", e);
      estado.folhas = await girarAoAbrir({});    // o motor volta ao desenho sem giro
      return 0;
    }
  }
  // o último Salvar estragado (formato, folhas ou nome que não servem) só se perde ele: o Ctrl+S pergunta de novo
  return restaurarProjeto({ ...p, rotacao: rot, estilo: estiloCompleto(p.estilo ?? {}),
    saida: saidaValida(p.saida) ? p.saida : null });
}

// Fechar pergunta só com mudança depois de um Salvar em arquivo, como o pode_fechar do programa (os balões ficam
// guardados no navegador). Sem guardar no navegador (janela anônima, bloqueio, gravação que falhou, desenho sem
// impressão digital), pergunta com qualquer mudança.
const perguntaAoFechar = () => temDesenho() && estado.alterado && (!!estado.saida || !guardaNoNavegador() || !acompanhando());

// Mudança não salva: pergunta se salva antes, como o pode_fechar do programa.
async function podeFechar() {
  fecharEdicao(true);                 // a célula em edição grava antes (pode ser a única mudança)
  if (!perguntaAoFechar()) return true;
  const r = await perguntar(T("Mapeamento"), T("Salvar as alterações em {nome}?", { nome: nomeSaida() }),
    [["salvar", T("Salvar")], ["descartar", T("Descartar")]]);
  if (!r) return false;
  return r === "descartar" || salvar();
}

// Fechar: volta à tela inicial (na aba Início), como o fechar_desenho do programa.
async function fecharDesenho() {
  if (!temDesenho() || !(await podeFechar())) return;
  cancelar();
  guardarAgora();
  acompanhar(null);
  reiniciar();
  limparFolhas();
  avisar("desenho");
  mostrarAba(1);
}

// ---------------------------------------------------------------- recentes

// Abre a cópia guardada do recente r (com o nome que o arquivo tinha).
const abrirRecente = r => abrirArquivo(new File([r.arquivo], r.nome, { type: r.arquivo?.type || "" }));

// Data e hora curtas do idioma da página ("06/12/2026 14:30").
function quando(ms) {
  try {
    return new Intl.DateTimeFormat(document.documentElement.lang || "pt-BR", { dateStyle: "short", timeStyle: "short" })
      .format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString();
  }
}

/* Arquivo › Recentes: os últimos desenhos (até "Arquivos recentes na lista") e Limpar a lista, embaixo do botão, como
   o _encher_recentes do programa. Lista vazia: "Nenhum arquivo recente". */
async function menuRecentes() {
  const lista = (await listarRecentes()).slice(0, op("qtd_recentes"));
  const r = document.querySelector('#faixa .bt[data-acao="recentes"]')?.getBoundingClientRect();
  const itens = lista.length ? lista.map(x => ({ texto: x.nome, icone: "file-outline", faz: () => abrirRecente(x) }))
    : [{ texto: T("Nenhum arquivo recente"), ativo: false }];
  menuContexto(r?.width ? (direitaParaEsquerda() ? r.right : r.left) : innerWidth / 2, r?.width ? r.bottom : innerHeight / 3, [...itens, "-",
    { texto: T("Limpar a lista"), icone: "delete-outline", ativo: lista.length > 0,
      faz: () => limparRecentes().then(mostrarRecentes) }]);
}

/* Recentes na tela inicial (até 6), como a TelaInicial do programa: o nome e, embaixo, quando foi aberto (no lugar da
   pasta, que o site não sabe). Clicar abre a cópia guardada. */
let pedidoRecentes = 0;
async function mostrarRecentes() {
  const meu = ++pedidoRecentes;
  const lista = (await listarRecentes()).slice(0, Math.min(6, op("qtd_recentes")));
  if (meu !== pedidoRecentes) return;          // outro pedido mais novo já está a caminho
  $("recentes-inicio").replaceChildren(...(lista.length ? [el("div", { class: "titulo-recentes" }, T("Recentes"))] : []),
    ...lista.map(x => el("button", { type: "button", class: "recente", onclick: () => abrirRecente(x) },
      icone("file-outline", 22),
      el("span", { class: "texto-recente" }, el("span", { class: "nome-recente" }, x.nome), el("small", {}, quando(x.quando))))));
}

// ---------------------------------------------------------------- ações e eventos

function registrarAcoes() {
  A("abrir", { texto: T("Abrir"), icone: "folder-open-outline", atalho: "Ctrl+O", dica: T("Abrir PDF, DWG, DXF ou imagem"),
    ativo: () => motorPronto, faz: () => $("arquivo").click() });
  A("salvar", { texto: T("Salvar"), icone: "content-save-outline", atalho: "Ctrl+S",
    dica: T("Grava de novo no mesmo arquivo e formato (na 1ª vez, pergunta onde)"), ativo: temDesenho, faz: salvar });
  // Arquivo: Fechar fica sem atalho no site (o navegador toma o Ctrl+W)
  A("fechar", { texto: T("Fechar"), icone: "close", dica: T("Fechar o desenho"), ativo: temDesenho, faz: fecharDesenho });
  A("recentes", { texto: T("Recentes"), icone: "history", dica: T("Desenhos abertos por último"), ativo: () => motorPronto,
    faz: menuRecentes });
  A("salvar_como", { texto: T("Salvar como"), icone: "content-save-edit-outline", atalho: "Ctrl+Shift+S",
    dica: T("Escolher outro formato (PDF, imagem, CAD ou Excel), qualidade e lugar"), ativo: temDesenho, faz: () => salvarComo() });
  // Exportar: o Salvar como já no formato. O DWG só o programa instalado grava.
  const exportar = f => ({ ativo: temDesenho, faz: () => salvarComo(f) });
  A("pdf", { texto: T("PDF"), icone: "file-pdf-box", dica: T("Salvar em PDF (vetorial)"), ...exportar("pdf") });
  A("jpg", { texto: T("JPEG"), icone: "image-outline", dica: T("Salvar como imagem JPEG"), ...exportar("jpg") });
  A("png", { texto: T("PNG"), icone: "image-outline", dica: T("Salvar como imagem PNG"), ...exportar("png") });
  A("dwg", { texto: T("DWG"), icone: "format-list-bulleted", dica: T("Disponível no programa instalado"), ativo: () => false, faz() {} });
  A("dxf", { texto: T("DXF"), icone: "format-list-bulleted", dica: T("Salvar em DXF"), ...exportar("dxf") });
  A("excel", { texto: T("Lista Excel"), icone: "file-table-outline", atalho: "Ctrl+E",
    dica: T("Relatório de cotas em Excel, com mín/máx e OK/NOK"), ...exportar("xlsx") });
  A("imprimir", { texto: T("Imprimir"), icone: "printer-outline", atalho: "Ctrl+P", dica: T("Imprimir o desenho com os balões"),
    ativo: temDesenho, faz: imprimir });
  // Desfazer/Refazer nunca ficam desabilitados com desenho; com balão pendente, só cancelam o pendente. O passo que
  // muda a rotação gira as folhas no motor antes e troca a imagem junto com a foto (em ordem com os giros).
  const voltarOuCancelar = passo => emOrdem(() => {
    if (cancelar()) return;
    largarGesto();                    // arrastando ou no laço: o gesto acaba ali, sem passo
    const rot = rotacaoDoPasso(passo);
    if (rot == null || mesmaRotacao(rot, estado.rotacao)) return void voltar(passo);
    return girarFolhas(rot, () => voltar(passo));
  });
  A("desfazer", { texto: T("Desfazer"), icone: "undo", atalho: "Ctrl+Z", repete: true, ativo: temDesenho, faz: () => voltarOuCancelar(-1) });
  A("refazer", { texto: T("Refazer"), icone: "redo", atalho: ["Ctrl+Y", "Ctrl+Shift+Z"], repete: true, ativo: temDesenho,
    faz: () => voltarOuCancelar(1) });
  // Esc em cascata, como o _esc do programa: desliga o Nova zona, senão cancela o balão pendente, senão sai da tela
  // cheia, senão tira a seleção
  A("esc", { texto: T("Cancelar"), icone: "close-circle-outline", atalho: "Esc",
    ativo: () => estado.modoZona || !!estado.pendente || !!document.fullscreenElement || estado.sel.size > 0,
    faz: () => {
      if (estado.modoZona) return modoZona(false);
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
    dica: T("Arraste na folha para desenhar a zona (o botão direito arrastando também cria)"), ativo: temDesenho,
    marcado: () => estado.modoZona, faz: () => modoZona() });

  // Setas movem os selecionados da folha 0,5 mm (Shift = 5 mm); passos seguidos = 1 Desfazer. Fora dos painéis.
  const podeMover = () => n() > 0 && !estado.pendente && !document.activeElement?.closest?.(".painel-tabela, .painel-lateral");
  for (const [tecla, dx, dy] of [["Left", -1, 0], ["Right", 1, 0], ["Up", 0, -1], ["Down", 0, 1]])
    for (const [mod, passo] of [["", 0.5], ["Shift+", 5]])
      A(`mover_${tecla}${mod ? "_5" : ""}`.toLowerCase(), { texto: T("Mover o selecionado"), atalho: mod + tecla, repete: true,
        ativo: podeMover, faz: () => moverSelecao(dx * passo * MM, dy * passo * MM) });
}

// ---------------------------------------------------------------- balões: numeração, exclusão, seleção

function selecionarTudo() {
  cancelar();
  selecionar(estado.baloes.filter(d => d.pag === folhaMostrada()));
}

async function excluir() {
  const alvo = selecionados();
  if (!alvo.length) return;
  if (op("confirmar_excluir") && !(await confirmar(T("Excluir"), T("Excluir {n} balão(ões)?", { n: alvo.length })))) return;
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

// Botão direito numa zona (sem arrastar e fora dos balões): o menu_zona do programa.
function menuZona(x, y, z) {
  menuContexto(x, y, [
    { texto: T("Mudar o número da zona ({n})…", { n: idZona(z.n) }), icone: "pencil-outline", faz: () => mudarNumeroZona(z) },
    { texto: T("Dar um nome à zona…"), icone: "pencil", faz: () => darNomeZona(z) },
    { texto: T("Selecionar os balões da zona"), icone: "select-all", faz: () => selecionar(baloesDaZona(estado, z)) },
    "-",
    { texto: T("Excluir a zona {n}", { n: z.n }), icone: "delete-outline", faz: () => apagarZona(z) },
  ]);
}

// Mudar o número da zona: os balões vão junto (1.2 vira 3.2); número já usado, as duas zonas trocam.
async function mudarNumeroZona(z) {
  const n = await pedirNumero(T("Número da zona"), T("Novo número da zona:"), z.n, 1, 999);
  if (n == null || !estado.zonas.includes(z) || !renumerarZona(estado, z, n)) return;
  mudou();
}

// Nome próprio da zona (vazio = "Zona 1" de novo).
async function darNomeZona(z) {
  const nome = await pedirTexto(T("Nome da zona"), T("Nome que aparece na etiqueta (vazio = automático):"), z.nome ?? "");
  if (nome == null || !estado.zonas.includes(z)) return;
  nomearZona(z, nome);
  mudou();
}

// Excluir a zona: com balões dentro, pergunta antes (eles vão junto).
async function apagarZona(z) {
  const k = baloesDaZona(estado, z).length;
  if (k && !(await confirmar(T("Excluir"), T("Excluir a zona {n} e os {k} balões dela?", { n: z.n, k })))) return;
  if (!estado.zonas.includes(z)) return;
  excluirZona(estado, z);
  estado.sel = new Set();
  mudou(null, true);
  avisar("selecao");
}

function ligarGanchos() {
  ganchos.aoBotaoDireito = (p, ev) => {
    const h = achar(p), z = h ? null : zonaEm(estado.zonas, folhaMostrada(), p.x, p.y);
    if (h) menuBalao(ev.clientX, ev.clientY, h.d);
    else if (z) menuZona(ev.clientX, ev.clientY, z);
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
  // Fechar ou recarregar a aba: grava o que falta do projeto (o IndexedDB termina sozinho) e, com mudança não salva em
  // arquivo, o navegador pergunta antes (o texto da pergunta é dele)
  addEventListener("beforeunload", ev => {
    fecharEdicao(true);
    guardarAgora();
    if (!perguntaAoFechar() || recarregandoSemPergunta()) return;   // o recarregar do app com o trabalho já guardado
    ev.preventDefault();
    ev.returnValue = "";              // navegadores mais antigos só perguntam com o returnValue
  });
  // saindo da página (ou ela ficando escondida): a célula em edição grava antes, e o projeto vai junto
  const sair = () => { fecharEdicao(true); guardarAgora(); };
  addEventListener("pagehide", sair);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") sair(); });
  // a tela inicial mostra os recentes de novo ao voltar a ela
  ouvir("desenho", () => { if (!temDesenho()) mostrarRecentes(); });
  // Estilo das zonas mudou (Estilo › Zonas, Configurações ou outra aba): zonas, rótulos (1.2, A-2…), lista e prévia
  // acompanham, sem entrar no desfazer (aplicar_zona do programa)
  ouvirOp(chave => {
    if (chave.startsWith("zona_") && temDesenho()) avisarDepois("mudou");   // várias juntas: um redesenho só
    if (chave === "qtd_recentes") mostrarRecentes();
  });
  document.addEventListener("dragover", ev => ev.preventDefault());
  document.addEventListener("drop", ev => {
    ev.preventDefault();
    abrirArquivo(ev.dataTransfer.files[0]);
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
montarSalvar({ gravar, chamar, configurar, cancelar, emOrdem });
montarConfig({ controlesEstilo, controlesZonas, numeroMm, amostra, amostraZona, definirTema });
montarFaixa();
ligarEventos();
ligarSituacao();
ligarTeclado();
ligarProjetos(() => mostrarMensagem(T("O navegador não deixou guardar o trabalho.")));
// sem guardar no navegador, a dica do rótulo do arquivo ("o trabalho é guardado sozinho") não vale
abrirBanco().then(db => { if (!db) dica($("rotulo-arquivo"), ""); });
mostrarRecentes();
aguarde(T("Preparando o Mapeamento…"), T("A primeira vez pode levar um minuto."));
chamar("pronto")
  .then(() => configurar({ idioma: idiomaAtual(), textos: textosAtuais() }))   // Excel, "Zona 1", "folha" no idioma
  .then(() => chamar("larguras_hebo"))
  .then(l => { definirLarguras(JSON.parse(l)); motorPronto = true; atualizarAcoes(); pronto(); })
  .catch(e => {
    console.error(e);
    aguardeFalhou(T("Não consegui preparar o Mapeamento neste navegador."), T("Confira a internet e tente de novo."),
      () => location.reload());
  });

// textos novos: "Preparando o Mapeamento…",
// "A primeira vez pode levar um minuto.", "Não consegui preparar o Mapeamento neste navegador.",
// "Confira a internet e tente de novo.", "Tentar de novo" (os da fase 1), "Os desenhos não saem do seu computador."
// "Descartar" (botão padrão do Qt na pergunta de salvar), "Não consegui abrir o DWG.",
// "No programa de CAD, salve o desenho como DXF e abra o DXF aqui."
// (Tarefa 6) "Limpar a lista", "Arquivo acima de 50 MB: fica fora dos recentes (o trabalho continua guardado).",
// "O navegador não deixou guardar o trabalho."
