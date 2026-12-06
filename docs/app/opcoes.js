// Opções das Configurações, guardadas no navegador (localStorage "op_" + chave), como o QSettings do programa.
// Sem DOM (dá para testar no Node). Sem localStorage (janela anônima, bloqueio), valem os padrões e nada fica guardado.

// PADROES do baloneamento.py, menos "lembrar_pasta" e "atualizar_auto" (não existem no site). O tipo do padrão é o
// tipo guardado.
export const PADROES = {
  formato_padrao: "pdf", dpi_padrao: 300, qualidade_padrao: 92, numero_inicial: 1,
  ler_cota: true, raio_cota: 7.0, tipo_padrao: "Dimensional", medicoes: 5, casas: 0, separador: "auto",
  navegador_ctrl: true, qtd_recentes: 10, confirmar_excluir: false,
  zona_nome: "", zona_id: "numero", zona_sep: ".", zona_cor: "#0a6cff", zona_linha: "Tracejada",
  zona_espessura: 0.25, zona_pos: "dentro_esq", zona_etiqueta: "faixa", zona_texto: 3.2, zona_nos_arquivos: true,
  dicas: true,
};

const ouvintes = new Set();
// Cópia em memória do que foi gravado nesta página: vale primeiro, e sem localStorage a opção vale na sessão.
const memoria = new Map();

// Valor guardado convertido para o tipo do padrão; o que não converte volta ao padrão.
function noTipo(valor, padrao) {
  if (typeof padrao === "number") {
    const n = typeof valor === "number" || typeof valor === "string" ? Number(valor) : NaN;
    return Number.isFinite(n) && valor !== "" ? n : padrao;
  }
  if (typeof padrao === "boolean") return valor === true || valor === "true" ? true : valor === false || valor === "false" ? false : padrao;
  return valor == null || typeof valor === "object" ? padrao : String(valor);
}

// Valor da opção: o gravado nesta página, o guardado no navegador ou o padrão do programa.
export function op(chave) {
  const padrao = PADROES[chave];
  if (memoria.has(chave)) return memoria.get(chave);
  let t = null;
  try { t = globalThis.localStorage?.getItem("op_" + chave) ?? null; } catch { /* sem localStorage: o padrão */ }
  if (t == null) return padrao;
  let v = t;
  try { v = JSON.parse(t); } catch { /* texto guardado sem JSON: vale como está */ }
  return padrao === undefined ? v : noTipo(v, padrao);
}

// Grava a opção (no tipo do padrão) e avisa quem ouve com o valor que passa a valer; sem localStorage, ela vale só
// nesta sessão (a cópia em memória). Devolve esse valor.
export function gravarOp(chave, valor) {
  const v = chave in PADROES ? noTipo(valor, PADROES[chave]) : valor;
  memoria.set(chave, v);
  try { globalThis.localStorage?.setItem("op_" + chave, JSON.stringify(v)); } catch { /* sem localStorage: só na memória */ }
  const atual = op(chave);
  for (const f of ouvintes) {
    try { f(chave, atual); } catch (e) { console.warn("ouvirOp:", e); }
  }
  return atual;
}

// f(chave, valor) é chamada quando uma opção muda (aqui ou em outra aba do site). Devolve a função que para de ouvir.
export function ouvirOp(f) {
  ouvintes.add(f);
  return () => ouvintes.delete(f);
}

try {
  globalThis.addEventListener?.("storage", ev => {
    if (!ev.key?.startsWith("op_")) return;
    const chave = ev.key.slice(3);
    memoria.delete(chave);              // a outra aba gravou: vale o que ela guardou
    for (const f of ouvintes) f(chave, op(chave));
  });
} catch { /* sem janela (Node): só as mudanças desta página */ }

// Separador decimal de Mín/Máx: o escolhido, ou o do idioma ("auto"), como o local().decimalPoint() do programa.
export function separadorDecimal(idioma = globalThis.document?.documentElement?.lang || "pt-BR") {
  const s = op("separador");
  if (s !== "auto") return s;
  try {
    return new Intl.NumberFormat(idioma).formatToParts(1.5).find(p => p.type === "decimal")?.value ?? ",";
  } catch { return ","; }
}

// textos novos: nenhum
