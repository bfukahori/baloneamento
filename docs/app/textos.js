// Textos da tela. Todo texto visível passa por T("..."), com o mesmo português do tr("...") do baloneamento.py,
// para a fase 3 achar a tradução nos idiomas/xx.json. Por enquanto só preenche os {campos}.
import { op } from "./opcoes.js";

// Idiomas do programa (IDIOMAS do motor): código → nome no próprio idioma.
export const IDIOMAS = { pt: "Português", en: "English", es: "Español", de: "Deutsch", fr: "Français", it: "Italiano",
  nl: "Nederlands", pl: "Polski", cs: "Čeština", sk: "Slovenčina", ro: "Română", hu: "Magyar",
  sv: "Svenska", fi: "Suomi", el: "Ελληνικά", ru: "Русский", uk: "Українська", tr: "Türkçe",
  ar: "العربية", hi: "हिन्दी", th: "ไทย", vi: "Tiếng Việt", id: "Bahasa Indonesia",
  zh: "简体中文", ja: "日本語", ko: "한국어" };

// Idioma do navegador ("pt-BR" → "pt"), se for um dos IDIOMAS; senão o português.
export function idiomaDoNavegador(lingua = globalThis.navigator?.language) {
  const codigo = String(lingua || "").split("-")[0].toLowerCase();
  return codigo in IDIOMAS ? codigo : "pt";
}

// Idioma escolhido nas Configurações (op "idioma"); sem escolha, o do navegador.
export const idiomaEscolhido = () => (op("idioma") in IDIOMAS ? op("idioma") : idiomaDoNavegador());

export function T(texto, campos = {}) {
  return texto.replace(/\{(\w+)\}/g, (todo, k) => (k in campos ? String(campos[k]) : todo));
}
