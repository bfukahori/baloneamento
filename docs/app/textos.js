// Textos da tela. Todo texto visível passa por T("..."), com o mesmo português do tr("...") do baloneamento.py,
// para a fase 3 achar a tradução nos idiomas/xx.json. Por enquanto só preenche os {campos}.
export function T(texto, campos = {}) {
  return texto.replace(/\{(\w+)\}/g, (todo, k) => (k in campos ? String(campos[k]) : todo));
}
