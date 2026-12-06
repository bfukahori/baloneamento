// Zonas: o estilo delas (ZONA, das Configurações), a etiqueta e as medidas, a zona sob o ponto e o balão que um clique
// põe, como o id_zona, nome_zona, geometria_zona e girar_ponto do motor e o zona_em, novo_balao, criar_zona,
// renumerar_zona e excluir_zona do programa. Sem DOM (testado no Node).
import { MM, larguraTexto } from "./geometria.js";
import { op, ouvirOp } from "./opcoes.js";
import { T } from "./textos.js";

// Onde fica o nome da zona e como fica escrito (valores gravados em português, como no motor).
export const POSICOES_ZONA = [["dentro_esq", "Dentro, em cima à esquerda"], ["dentro_dir", "Dentro, em cima à direita"],
  ["fora_esq", "Fora, em cima à esquerda"], ["fora_dir", "Fora, em cima à direita"],
  ["baixo_esq", "Dentro, embaixo à esquerda"], ["baixo_dir", "Dentro, embaixo à direita"]];
export const ETIQUETAS_ZONA = [["faixa", "Faixa colorida"], ["caixa", "Caixa com borda"], ["texto", "Só o texto"]];

/* Estilo das zonas em uso: as opções "zona_*" (Configurações › Zonas e Estilo › Zonas), sem o "zona_" na frente —
   {nome, id, sep, cor, linha, espessura, pos, etiqueta, texto, nos_arquivos}, como o motor.ZONA. Sempre o mesmo
   objeto: acompanha sozinho o gravarOp (e outra aba do site). */
export const ZONA = {};
const CHAVES = ["nome", "id", "sep", "cor", "linha", "espessura", "pos", "etiqueta", "texto", "nos_arquivos"];

export function lerZona() {
  for (const k of CHAVES) ZONA[k] = op("zona_" + k);
  return ZONA;
}
lerZona();
ouvirOp((chave, valor) => { if (chave.startsWith("zona_") && CHAVES.includes(chave.slice(5))) ZONA[chave.slice(5)] = valor; });

// Identificação da zona: 1, 2, 3… ou A, B, C… (depois do Z vem AA).
export function idZona(n, ez = ZONA) {
  if (ez.id !== "letra") return String(n);
  let letras = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    n = Math.floor((n - 1) / 26);
    letras = String.fromCharCode(65 + r) + letras;
  }
  return letras;
}

// Etiqueta da zona: o nome próprio dela, "{nome da área} 1" ou "Zona 1". (O corte das letras fora do cp1252 é só do
// arquivo: quem grava é o motor.)
export function nomeZona(z, ez = ZONA) {
  return z.nome || (ez.nome ? `${ez.nome} ${idZona(z.n, ez)}` : T("Zona {n}", { n: idZona(z.n, ez) }));
}

// Medidas da zona em pontos (iguais na tela, na prévia e nos arquivos): retângulo, traço e etiqueta. larg = largura
// do texto em pt (sem ela, a da Helvetica-Bold, como o PDF).
export function geometriaZona(z, ez = ZONA, larg = null) {
  const [x0, y0, x1, y1] = z.rect;
  const lw = Math.max(ez.espessura, 0.05) * MM, fs = ez.texto * MM;
  const texto = nomeZona(z, ez);
  if (larg == null) larg = larguraTexto(texto, fs);
  const w = larg + fs * 0.8, h = fs * 1.5, pos = ez.pos;
  const x = pos.endsWith("dir") ? x1 - w : x0;
  const y = pos.startsWith("fora") ? y0 - h : pos.startsWith("baixo") ? y1 - h : y0;
  const tracos = { "Tracejada": [Math.max(4, 8 * lw), Math.max(2, 4 * lw)], "Pontilhada": [0.01, Math.max(1.5, 3 * lw)] }[ez.linha] ?? null;
  return { rect: [x0, y0, x1, y1], lw, tracos, texto, fs, etiqueta: [x, y, w, h], estilo: ez.etiqueta, cor: ez.cor };
}

// Onde fica o ponto (x, y) de uma folha w × h depois de girá-la "graus" no sentido horário.
export function girarPonto(x, y, w, h, graus) {
  return { 90: [h - y, x], 180: [w - x, h - y], 270: [y, w - x] }[((graus % 360) + 360) % 360] ?? [x, y];
}

/* Girar a folha pag (w × h antes do giro) "graus" no sentido horário: os balões dela (centro e ponta) e as zonas vão
   junto e continuam em pé, como o girar do programa. A rotação do estado não muda aqui (somarGiro). */
export function girarFolha(e, pag, graus, w, h) {
  for (const d of e.baloes) {
    if (d.pag !== pag) continue;
    [d.x, d.y] = girarPonto(d.x, d.y, w, h, graus);
    if (d.px != null) [d.px, d.py] = girarPonto(d.px, d.py, w, h, graus);
  }
  for (const z of e.zonas) {
    if (z.pag !== pag) continue;
    const [ax, ay] = girarPonto(z.rect[0], z.rect[1], w, h, graus), [bx, by] = girarPonto(z.rect[2], z.rect[3], w, h, graus);
    z.rect = [Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)];
  }
}

// Rotação {folha: graus} como o motor guarda (aplicar_rotacao): de 0 a 359, sem as folhas em 0.
export function rotacaoNormal(rot) {
  const r = {};
  for (const [p, g] of Object.entries(rot ?? {})) {
    const n = ((g % 360) + 360) % 360;
    if (n) r[p] = n;
  }
  return r;
}

// Rotação depois de girar a folha pag mais "graus" (90 = à direita, 270 = à esquerda).
export const somarGiro = (rot, pag, graus) => rotacaoNormal({ ...rot, [pag]: (rot?.[pag] ?? 0) + graus });

// As duas rotações deixam as folhas iguais?
export function mesmaRotacao(a, b) {
  const x = rotacaoNormal(a), y = rotacaoNormal(b);
  return Object.keys(x).length === Object.keys(y).length && Object.keys(x).every(p => x[p] === y[p]);
}

// Zona da folha pag que contém o ponto (a menor, se uma estiver dentro da outra), ou null.
export function zonaEm(zonas, pag, x, y) {
  let melhor = null, area = Infinity;
  for (const z of zonas) {
    const [x0, y0, x1, y1] = z.rect;
    if (z.pag !== pag || x < x0 || x > x1 || y < y0 || y > y1) continue;
    const a = (x1 - x0) * (y1 - y0);
    if (a < area) { melhor = z; area = a; }
  }
  return melhor;
}

/* Balão que um clique em (x, y) da folha pag põe (e = o estado: baloes, zonas, proximo). Sem zonas: o próximo nº.
   Com zonas: o próximo da zona (1.1, 1.2…); fora de todas as zonas não entra balão (devolve null). */
export function novoBalao(e, x, y, pag = e.pagina) {
  const d = { pag, x, y, px: x, py: y };
  if (!e.zonas.length) return { n: e.proximo, ...d };
  const z = zonaEm(e.zonas, pag, x, y);
  if (!z) return null;
  return { n: e.baloes.reduce((m, b) => (b.zona === z.n ? Math.max(m, b.n) : m), 0) + 1, zona: z.n, ...d };
}

// Cria a zona rect = [x0, y0, x1, y1] na folha pag com o próximo número. Devolve o número.
export function criarZona(e, pag, rect) {
  const n = e.zonas.reduce((m, z) => Math.max(m, z.n), 0) + 1;
  e.zonas.push({ n, pag, rect });
  return n;
}

// Mudar o número da zona: os balões dela vão junto; se outra zona já tem o número, as duas trocam. Devolve se mudou.
export function renumerarZona(e, z, n) {
  if (n === z.n) return false;
  const outra = e.zonas.find(o => o.n === n) ?? null;
  for (const b of e.baloes) {
    if (b.zona === z.n) b.zona = -1;
    else if (outra && b.zona === n) b.zona = z.n;
  }
  for (const b of e.baloes) if (b.zona === -1) b.zona = n;
  if (outra) outra.n = z.n;
  z.n = n;
  return true;
}

// Dar um nome à zona: vazio volta ao automático ("Zona 1").
export function nomearZona(z, nome) {
  nome = String(nome ?? "").trim();
  if (nome) z.nome = nome;
  else delete z.nome;
}

export const baloesDaZona = (e, z) => e.baloes.filter(b => b.zona === z.n);

// Excluir a zona: some com os balões dela.
export function excluirZona(e, z) {
  e.zonas = e.zonas.filter(o => o !== z);
  e.baloes = e.baloes.filter(b => b.zona !== z.n);
}

// textos novos: nenhum
