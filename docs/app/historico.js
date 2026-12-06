// Desfazer/refazer, como o _guardar/voltar do programa. Sem DOM (testado no Node).
// Cada passo é um texto JSON do desenho ({b, e, z, r}); sem limite de tamanho (o projeto guardado leva só um recorte).

export function novoHistorico() {
  return { pilha: [], i: -1, marca: null };
}

// Grava um passo. Com a mesma marca do passo anterior, sendo ele o último e não o 1º, troca o último em vez de
// somar (vários passos do mesmo ajuste = um só Desfazer). Senão apaga o "futuro" e anexa.
export function guardar(h, foto, marca = null) {
  if (marca && marca === h.marca && h.i === h.pilha.length - 1 && h.i > 0) {
    h.pilha[h.i] = foto;
  } else {
    h.pilha.length = h.i + 1;
    h.pilha.push(foto);
    h.i = h.pilha.length - 1;
  }
  h.marca = marca;
}

// Anda passo (-1 desfaz, +1 refaz). Devolve o JSON do passo, ou null fora do intervalo (sem mexer em nada).
export function voltar(h, passo) {
  const j = h.i + passo;
  if (!(j >= 0 && j < h.pilha.length)) return null;
  h.i = j;
  h.marca = null;
  return h.pilha[j];
}

// Selecionar entre dois ajustes separa os passos (o próximo ajuste não se mescla com o anterior).
export function quebrarMarca(h) {
  h.marca = null;
}

// Pedaço do histórico com no máximo max passos, para guardar com o projeto: {pilha, i}. Fica o fim (os passos mais
// novos); se o passo atual ficou antes dele (desfeito muito para trás), o pedaço começa no atual.
export function recorte(h, max) {
  const inicio = Math.max(0, Math.min(h.i, h.pilha.length - max));
  return { pilha: h.pilha.slice(inicio, inicio + max), i: h.i - inicio };
}

// Corrige todos os passos guardados: f(objeto) devolve true quando mudou o objeto (ex.: a cota lida depois do clique).
export function remendar(h, f) {
  h.pilha = h.pilha.map(foto => {
    const o = JSON.parse(foto);
    return f(o) ? JSON.stringify(o) : foto;
  });
}
