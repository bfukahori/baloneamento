// Textos da tela. Todo texto visível passa por T("..."), com o mesmo português do tr("...") do baloneamento.py; a
// tradução vem do idiomas/xx.json (o mesmo do programa), carregado aqui antes de qualquer módulo montar a tela.
import { op } from "./opcoes.js";

// Idiomas do programa (IDIOMAS do motor): código → nome no próprio idioma.
export const IDIOMAS = { pt: "Português", en: "English", es: "Español", de: "Deutsch", fr: "Français", it: "Italiano",
  nl: "Nederlands", pl: "Polski", cs: "Čeština", sk: "Slovenčina", ro: "Română", hu: "Magyar",
  sv: "Svenska", fi: "Suomi", el: "Ελληνικά", ru: "Русский", uk: "Українська", tr: "Türkçe",
  ar: "العربية", hi: "हिन्दी", th: "ไทย", vi: "Tiếng Việt", id: "Bahasa Indonesia",
  zh: "简体中文", ja: "日本語", ko: "한국어" };
// Nome do idioma para o navegador (datas, vírgula decimal), como o LOCAL_QT do programa.
const LOCAL = { pt: "pt-BR", zh: "zh-CN" };
const DIREITA_PARA_ESQUERDA = new Set(["ar"]);

// Idioma do navegador ("pt-BR" → "pt"), se for um dos IDIOMAS; senão o português.
export function idiomaDoNavegador(lingua = globalThis.navigator?.language) {
  const codigo = String(lingua || "").split("-")[0].toLowerCase();
  return codigo in IDIOMAS ? codigo : "pt";
}

// Idioma pedido no endereço (app/?lang=en, o botão do site em outro idioma), se for um dos IDIOMAS; senão null.
export function idiomaDoEndereco(busca = globalThis.location?.search) {
  let codigo = null;
  try { codigo = new URLSearchParams(busca || "").get("lang"); } catch { /* endereço estranho: sem pedido */ }
  codigo = String(codigo || "").toLowerCase();
  return Object.hasOwn(IDIOMAS, codigo) ? codigo : null;
}

// Idioma escolhido nas Configurações (op "idioma"); sem escolha, o pedido no endereço (?lang=, que não é gravado) e,
// sem ele, o do navegador.
export const idiomaEscolhido = () => (op("idioma") in IDIOMAS ? op("idioma") : idiomaDoEndereco() ?? idiomaDoNavegador());

// Textos do idioma em uso: {"texto em português": "tradução"} (vazio = português).
const TXT = {};
let idioma = "pt";
export const idiomaAtual = () => idioma;
export const textosAtuais = () => TXT;
export const localDoIdioma = (codigo = idioma) => LOCAL[codigo] ?? codigo;

// Troca os textos (o arranque, e os testes sem navegador).
export function definirIdioma(codigo, textos = {}) {
  idioma = codigo in IDIOMAS ? codigo : "pt";
  for (const k of Object.keys(TXT)) delete TXT[k];
  if (idioma !== "pt") Object.assign(TXT, textos);
}

const campos = t => [...t.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join(",");
const preencher = (t, valores) => t.replace(/\{(\w+)\}/g, (todo, k) => (k in valores ? String(valores[k]) : todo));

// Texto no idioma em uso, com os {campos} preenchidos, como o tr do programa: sem tradução, o português; se a tradução
// errar um campo, vale o português.
export function T(texto, valores = {}) {
  const t = TXT[texto] || texto;
  return preencher(t !== texto && campos(t) !== campos(texto) ? texto : t, valores);
}

// No navegador: carrega o idiomas/xx.json antes de qualquer módulo que importa o T rodar (espera no topo do módulo), e
// o <html> fica com o lang e a direção do idioma. Sem o arquivo (servidor fora do ar, arquivo faltando), português.
async function carregar() {
  const codigo = idiomaEscolhido();
  let textos = {};
  if (codigo !== "pt") {
    try {
      const r = await fetch(new URL(`idiomas/${codigo}.json`, import.meta.url));
      if (!r.ok) throw new Error(`${r.status}`);
      textos = await r.json();
    } catch (e) {
      console.warn(`idioma ${codigo}:`, e);
    }
  }
  definirIdioma(Object.keys(textos).length ? codigo : "pt", textos);
  const html = document.documentElement;
  html.lang = localDoIdioma();
  html.dir = DIREITA_PARA_ESQUERDA.has(idioma) ? "rtl" : "ltr";
  document.title = T("Mapeamento");
}

if (globalThis.document && globalThis.fetch) await carregar();
