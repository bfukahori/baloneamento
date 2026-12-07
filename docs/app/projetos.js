// Projetos guardados no navegador e recentes, como o salvar_projeto e os recentes do programa. O desenho é achado
// pela impressão digital do arquivo (SHA-256 do conteúdo: o site não sabe o caminho). Banco "mapeamento" no IndexedDB:
// store "projetos" (chave = impressão digital) e "recentes" ({chave, nome, tamanho, quando, arquivo: Blob}, com a cópia
// do arquivo para reabrir sem procurar). Sem DOM (testado no Node com um IndexedDB falso). Sem IndexedDB (janela
// anônima, bloqueio), o site funciona sem guardar nada e sem erro.
import { ouvir, dadosDoProjeto } from "./estado.js";

export const BANCO = "mapeamento";
export const MAX_RECENTE = 50 * 1024 * 1024;   // arquivo maior não vira recente (o projeto dele fica guardado)
const ESPERA = 1000;                            // ms depois do último "mudou" para gravar o projeto
const PRAZO_BANCO = 3000;                       // ms: o banco que não abre até aqui (preso, bloqueado) fica de fora

// SHA-256 do conteúdo (ArrayBuffer ou Uint8Array), em hexa.
export async function impressaoDigital(bytes) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...h].map(b => b.toString(16).padStart(2, "0")).join("");
}

// ---------------------------------------------------------------- banco

let fabrica;             // o indexedDB usado (undefined = o do navegador); os testes trocam por um falso
let banco = null;        // Promise<IDBDatabase | null> do banco aberto (null = sem IndexedDB)
let aberto = false;      // o banco abriu: o trabalho fica guardado no navegador
let gravacaoFalhou = false;   // a última gravação do projeto não passou (cota cheia mesmo depois de limpar)

// Troca o indexedDB (testes) e esquece o banco aberto.
export function usarBanco(idb) {
  fabrica = idb;
  banco = null;
  aberto = false;
  gravacaoFalhou = false;
}

// O trabalho fica guardado no navegador? (false até o banco abrir, sem IndexedDB e depois de uma gravação que falhou,
// até a próxima passar.)
export const guardaNoNavegador = () => aberto && !gravacaoFalhou;

/* Abre (uma vez) o banco; sem permissão, null. Preso (outra aba segurando uma versão velha, navegador que não responde):
   em 3 s desiste com null, e o abrir do desenho segue sem projeto. */
export function abrirBanco() {
  if (!banco) banco = new Promise(fim => {
    let pedido, acabou = false;
    const resolver = db => {
      if (acabou) return void db?.close();       // chegou depois do prazo: fica de fora
      acabou = true;
      clearTimeout(prazo);
      fim(db);
    };
    const prazo = setTimeout(() => resolver(null), PRAZO_BANCO);
    try {
      const idb = fabrica === undefined ? globalThis.indexedDB : fabrica;   // ler o indexedDB já pode dar erro (bloqueio)
      if (!idb) return resolver(null);
      pedido = idb.open(BANCO, 1);
    } catch {
      return resolver(null);
    }
    pedido.onblocked = () => resolver(null);
    pedido.onupgradeneeded = () => {
      const db = pedido.result;
      if (!db.objectStoreNames.contains("projetos")) db.createObjectStore("projetos");
      if (!db.objectStoreNames.contains("recentes")) db.createObjectStore("recentes", { keyPath: "chave" });
    };
    pedido.onsuccess = () => {
      const db = pedido.result;
      db.onversionchange = () => {              // outra aba com um banco mais novo: esta larga o dela e reabre no próximo uso
        db.close();
        banco = null;
        aberto = false;
      };
      if (!acabou) aberto = true;
      resolver(db);
    };
    pedido.onerror = ev => {                    // janela anônima do Firefox antigo, disco cheio: sem guardar
      ev?.preventDefault?.();
      resolver(null);
    };
  });
  return banco;
}

/* Transação nos stores dados: f(store, ...) pede o que quiser; a Promise sai quando a transação termina, com o
   resultado do pedido que f devolveu (ou o próprio valor). Recusa com o erro da transação (cota cheia: QuotaExceededError). */
function transacao(db, nomes, modo, f) {
  return new Promise((resolver, rejeitar) => {
    let t, r;
    try {
      t = db.transaction(nomes, modo);
      r = f(...[nomes].flat().map(n => t.objectStore(n)));
    } catch (e) {
      return rejeitar(e);
    }
    t.oncomplete = () => resolver(r && typeof r === "object" && "readyState" in r ? r.result : r);
    t.onerror = ev => ev?.preventDefault?.();   // o erro do pedido desfaz a transação (vem no onabort)
    t.onabort = () => rejeitar(t.error ?? new Error("transação desfeita"));
  });
}

const cotaCheia = e => e?.name === "QuotaExceededError";
const metadeVelha = lista => lista.slice(lista.length - Math.max(1, Math.ceil(lista.length / 2)));   // lista do mais novo

/* Grava; cota cheia: apaga os recentes mais velhos (a metade, pelo menos um) e tenta de novo uma vez. Ainda cheia (são
   os projetos que ocupam): apaga a metade mais velha dos projetos (pelo quando), nunca o do desenho aberto nem o que
   está sendo gravado (manter), e tenta de novo uma vez. Devolve se gravou. */
async function comEspaco(db, gravar, manter = null) {
  try {
    await gravar();
    return true;
  } catch (e) {
    if (!cotaCheia(e)) return false;
  }
  try {
    const velhos = metadeVelha(await listar(db));
    if (velhos.length) await transacao(db, "recentes", "readwrite", s => { for (const r of velhos) s.delete(r.chave); });
    await gravar();
    return true;
  } catch (e) {
    if (!cotaCheia(e)) return false;
  }
  try {
    const [chaves, projetos] = await Promise.all([transacao(db, "projetos", "readonly", s => s.getAllKeys()),
      transacao(db, "projetos", "readonly", s => s.getAll())]);
    const lista = chaves.map((k, i) => ({ k, quando: projetos[i]?.quando ?? 0 })).filter(x => x.k !== atual && x.k !== manter)
      .sort((a, b) => b.quando - a.quando);
    const velhos = lista.length ? metadeVelha(lista) : [];
    if (velhos.length) await transacao(db, "projetos", "readwrite", s => { for (const x of velhos) s.delete(x.k); });
    await gravar();
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- projetos

// Projeto guardado do desenho com essa impressão digital, ou null.
export async function lerProjeto(chave) {
  const db = await abrirBanco();
  if (!db) return null;
  try {
    return (await transacao(db, "projetos", "readonly", s => s.get(chave))) ?? null;
  } catch {
    return null;
  }
}

// Grava o projeto (dadosDoProjeto do estado.js). Devolve se gravou (sem banco, false).
export async function gravarProjeto(chave, dados) {
  const db = await abrirBanco();
  if (!db) return false;
  return comEspaco(db, () => transacao(db, "projetos", "readwrite", s => { s.put(dados, chave); }), chave);
}

// ---------------------------------------------------------------- recentes

// Recentes do mais novo ao mais velho.
const listar = async db => ((await transacao(db, "recentes", "readonly", s => s.getAll())) ?? []).sort((a, b) => b.quando - a.quando);

export async function listarRecentes() {
  const db = await abrirBanco();
  if (!db) return [];
  try {
    return await listar(db);
  } catch {
    return [];
  }
}

let ultimaHora = 0;   // dois recentes no mesmo milissegundo ainda ficam em ordem

/* Põe o desenho no topo dos recentes ({chave, nome, tamanho, arquivo: Blob}) e corta a lista em qtd (os que saem
   perdem só a cópia; o projeto fica). Acima de 50 MB não entra (a lista só é cortada). Devolve se entrou. */
export async function lembrarRecente(r, qtd) {
  const db = await abrirBanco();
  if (!db) return false;
  ultimaHora = Math.max(Date.now(), ultimaHora + 1);
  const entra = qtd > 0 && r.tamanho <= MAX_RECENTE;
  const ok = entra && await comEspaco(db, () => transacao(db, "recentes", "readwrite",
    s => { s.put({ chave: r.chave, nome: r.nome, tamanho: r.tamanho, quando: ultimaHora, arquivo: r.arquivo }); }));
  try {
    const sobra = (await listar(db)).slice(Math.max(0, qtd));
    if (sobra.length) await transacao(db, "recentes", "readwrite", s => { for (const x of sobra) s.delete(x.chave); });
  } catch { /* fica a lista como está */ }
  return ok;
}

// Limpar a lista: os recentes somem (as cópias dos arquivos), os projetos ficam.
export async function limparRecentes() {
  const db = await abrirBanco();
  if (!db) return;
  try {
    await transacao(db, "recentes", "readwrite", s => { s.clear(); });
  } catch { /* nada a fazer */ }
}

// ---------------------------------------------------------------- gravação sozinha

let atual = null;        // impressão digital do desenho aberto (null = nenhum)
let marcada = null;      // gravação marcada para 1 s depois do último "mudou"
let avisou = false;      // a falha já foi avisada neste desenho
let aoFalhar = () => {};

// Liga a gravação sozinha (cada "mudou" marca a gravação) e já abre o banco. falhou() = a barra avisa (o app).
export function ligarProjetos(falhou) {
  aoFalhar = falhou;
  ouvir("mudou", guardarDepois);
  abrirBanco();
}

// O desenho aberto passa a ser este (null = fechou). O que estava marcado do anterior tem de ter sido gravado antes.
export function acompanhar(chave) {
  clearTimeout(marcada);
  marcada = null;
  atual = chave;
  avisou = false;
}

// Recarregar pedido pelo app (idioma novo): grava o que falta e espera; com o trabalho guardado no navegador, o
// beforeunload não pergunta "Sair do site?" nesse recarregar (o desenho volta pelo projeto ao abrir de novo).
let semPergunta = false;
export async function recarregar() {
  await guardarAgora();
  semPergunta = guardaNoNavegador() && acompanhando();
  globalThis.location?.reload();
}
export const recarregandoSemPergunta = () => semPergunta;

// Há desenho aberto com projeto guardado no navegador?
export const acompanhando = () => atual != null;

// Marca a gravação para 1 s depois (de novo a cada mudança).
export function guardarDepois() {
  if (!atual) return;
  clearTimeout(marcada);
  marcada = setTimeout(guardarAgora, ESPERA);
}

// Grava já o que está marcado (fechar, trocar de desenho, sair da página): os dados são tirados agora, a gravação
// segue sozinha. Devolve a Promise de gravou (true quando não havia nada marcado).
export function guardarAgora() {
  if (marcada == null || !atual) return Promise.resolve(true);
  clearTimeout(marcada);
  marcada = null;
  const feito = gravarProjeto(atual, dadosDoProjeto());
  feito.then(ok => {
    if (aberto) gravacaoFalhou = !ok;           // o Fechar volta a perguntar com qualquer mudança até gravar de novo
    if (ok || !aberto || avisou) return;
    avisou = true;
    aoFalhar();
  });
  return feito;
}
