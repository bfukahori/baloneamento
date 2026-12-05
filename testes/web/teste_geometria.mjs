import fs from "fs";
import { definirLarguras, geometria } from "../../docs/app/geometria.js";

const { larguras, casos } = JSON.parse(fs.readFileSync(new URL("./geometria_casos.json", import.meta.url)));
definirLarguras(larguras);
const perto = (a, b) => (a === null || b === null) ? a === b
  : Array.isArray(a) ? a.length === b.length && a.every((x, i) => perto(x, b[i]))
  : typeof a === "number" ? Math.abs(a - b) < 1e-6 : a === b;
let falhas = 0;
for (const { d, est, g } of casos) {
  const j = geometria(d, est, String(d.n));
  for (const k of Object.keys(g)) if (!perto(g[k], j[k])) { falhas++; console.log("difere", k, d, est.forma, est.ponta, g[k], j[k]); break; }
}
console.log(falhas ? `${falhas} falha(s)` : `geometria igual ao motor (${casos.length} casos)`);
process.exit(falhas ? 1 : 0);
