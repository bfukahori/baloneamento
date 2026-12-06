// Mín e Máx da tabela de cotas, cópias fiéis de motor.limites e motor.numero_br (conferidas contra o motor pelos casos
// de testes/cotas_casos.py). Sem DOM.

// Opções das colunas Tipo e Especial (motor.TIPOS e motor.ESPECIAIS); a célula aceita também texto livre.
export const TIPOS = ["Dimensional", "Geométrica (GD&T)", "Nota", "Material", "Visual", "Funcional"];
export const ESPECIAIS = ["", "CC (crítica)", "SC (significativa)", "Segurança"];

const NUM = String.raw`\d+(?:[.,]\d+)?`;
const paraNum = s => Number(s.replace(",", "."));

/* (mín, máx) a partir de '25 ±0,1', '25 +0,2/-0,1', 'Ø10 H7' (não calcula ajuste ISO) ou 'máx 3'.
   Devolve [mín|null, máx|null]; [null, null] quando não dá para calcular. */
export function limites(cota, tol) {
  cota = (cota || "").replaceAll("−", "-").replaceAll("–", "-");
  cota = cota.replace(/^\s*\d+\s*[xX×]\s*/, "");   // "4x Ø8": o 4 é a quantidade, não a medida
  tol = (tol || "").replaceAll("−", "-").replaceAll("–", "-");
  const m = new RegExp(NUM).exec(cota);
  if (!m) return [null, null];
  const nom = paraNum(m[0]);
  const resto = (cota.slice(m.index + m[0].length) + " " + tol).toLowerCase();
  const t = new RegExp(`±\\s*(${NUM})`).exec(resto);
  if (t) return [nom - paraNum(t[1]), nom + paraNum(t[1])];
  const sup = new RegExp(`\\+\\s*(${NUM})`).exec(resto), inf = new RegExp(`-\\s*(${NUM})`).exec(resto);
  if (sup || inf) return [nom - (inf ? paraNum(inf[1]) : 0), nom + (sup ? paraNum(sup[1]) : 0)];
  const texto = (cota + " " + tol).toLowerCase();
  if (texto.includes("máx") || texto.includes("max")) return [null, nom];
  if (texto.includes("mín") || texto.includes("min")) return [nom, null];
  return [null, null];
}

// Dígitos decimais exatos de |v| (o double é uma fração binária, então a expansão decimal termina): [inteira, fração].
function digitos(v) {
  const a = Math.abs(v);
  if (a >= 1e21) return [BigInt(a).toString(), ""];          // toFixed passaria a notação científica
  const [i, f = ""] = a.toFixed(100).split(".");
  return [i, f.replace(/0+$/, "")];
}

// f"{v:.{casas}f}" do Python: arredonda o valor exato, e no empate exato (2,5; 0,125) vai para o par.
function fixo(v, casas) {
  if (Number.isNaN(v)) return "nan";
  const sinal = v < 0 || Object.is(v, -0) ? "-" : "";
  if (!Number.isFinite(v)) return sinal + "inf";
  const [inteira, fracao] = digitos(v);
  let n = BigInt(inteira + fracao.padEnd(casas, "0").slice(0, casas));
  const resto = fracao.slice(casas);
  if (resto) {
    const meio = resto[0] > "5" || (resto[0] === "5" && /[1-9]/.test(resto.slice(1)));
    const empate = resto[0] === "5" && !/[1-9]/.test(resto.slice(1));
    if (meio || (empate && n % 2n === 1n)) n += 1n;
  }
  const s = n.toString().padStart(casas + 1, "0");
  return sinal + (casas ? `${s.slice(0, -casas)}.${s.slice(-casas)}` : s);
}

// Número para mostrar: casas=0 tira os zeros à direita (até 4 casas); null → "". sep troca o ponto.
export function numeroBr(v, sep = ",", casas = 0) {
  if (v == null) return "";
  const s = casas ? fixo(v, casas) : fixo(v, 4).replace(/0+$/, "").replace(/\.$/, "");
  return s.replaceAll(".", sep);
}

// textos novos: nenhum
