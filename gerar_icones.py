"""Gera docs/app/icones.js: os ícones mdi6 do programa (ICONES_LIVRES do baloneamento.py) como caminhos SVG 24x24.

Lê a fonte Material Design Icons que já vem com o qtawesome instalado; nada é baixado.
Uso: python gerar_icones.py   (rodar de novo quando mudar o ICONES_LIVRES)
"""
import ast
import json
import logging
from pathlib import Path

import qtawesome
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

RAIZ = Path(__file__).parent
FONTES = Path(qtawesome.__file__).parent / "fonts"
DESTINO = RAIZ / "docs" / "app" / "icones.js"
EXTRAS = ["check", "menu-down", "square-rounded-outline"]  # só da web: marca de menu, seta de lista, ícone que falta


def icones_livres():
    """O dicionário ICONES_LIVRES do programa, lido do código sem abrir o Qt."""
    arvore = ast.parse((RAIZ / "baloneamento.py").read_text(encoding="utf-8"))
    for no in arvore.body:
        if isinstance(no, ast.Assign) and any(getattr(a, "id", "") == "ICONES_LIVRES" for a in no.targets):
            return ast.literal_eval(no.value)
    raise SystemExit("ICONES_LIVRES não encontrado no baloneamento.py")


def numero(v):
    return f"{v:.2f}".rstrip("0").rstrip(".") if abs(v) >= 0.005 else "0"


def main():
    logging.getLogger("fontTools").setLevel(logging.ERROR)
    fonte = TTFont(next(FONTES.glob("materialdesignicons6-webfont-*.ttf")))
    mapa = json.loads(next(FONTES.glob("materialdesignicons6-webfont-charmap-*.json")).read_text(encoding="utf-8"))
    cmap, glifos = fonte.getBestCmap(), fonte.getGlyphSet()
    em, topo = fonte["head"].unitsPerEm, fonte["hhea"].ascent
    s = 24 / em
    nomes = list(dict.fromkeys(list(icones_livres().values()) + EXTRAS))
    linhas = []
    for nome in nomes:
        caneta = SVGPathPen(glifos, ntos=numero)
        glifos[cmap[int(mapa[nome], 16)]].draw(TransformPen(caneta, (s, 0, 0, -s, 0, topo * s)))  # eixo y invertido
        linhas.append(f'  "{nome}": "{caneta.getCommands()}",')
    DESTINO.write_text(
        "// gerado por gerar_icones.py — não editar\n"
        "// Ícones Material Design Icons (Pictogrammers, mdi6 do qtawesome), viewBox 0 0 24 24.\n"
        "export const ICONES = {\n" + "\n".join(linhas) + "\n};\n\n" + DESENHO, encoding="utf-8", newline="\n")
    print(f"{len(nomes)} ícones em {DESTINO.relative_to(RAIZ)}")


DESENHO = r'''const NS = "http://www.w3.org/2000/svg";

function no(nome, attrs, pai) {
  const e = document.createElementNS(NS, nome);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (pai) pai.appendChild(e);
  return e;
}

// <svg> do ícone na cor do texto (currentColor). "balao" é desenhado como o pixmap_balao do programa.
export function icone(nome, px = 20) {
  const svg = no("svg", { viewBox: "0 0 24 24", width: px, height: px, fill: "currentColor", "aria-hidden": "true",
    class: "icone", focusable: "false" });
  if (nome === "balao") {
    const u = 24, traco = { stroke: "currentColor", "stroke-width": u * 0.07, "stroke-linecap": "round" };
    no("line", { x1: u * 0.5, y1: u * 0.5, x2: u * 0.88, y2: u * 0.12, ...traco }, svg);
    no("polygon", { points: `${u * 0.92},${u * 0.08} ${u * 0.72},${u * 0.16} ${u * 0.84},${u * 0.28}` }, svg);
    no("circle", { cx: u * 0.36, cy: u * 0.64, r: u * 0.27, fill: "none", ...traco }, svg);
    no("text", { x: u * 0.36, y: u * 0.64, "font-size": u * 0.3, "font-weight": "bold", "text-anchor": "middle",
      "dominant-baseline": "central", "font-family": "Segoe UI, system-ui, sans-serif" }, svg).textContent = "1";
    return svg;
  }
  no("path", { d: ICONES[nome] || ICONES["square-rounded-outline"] }, svg);
  return svg;
}
'''

if __name__ == "__main__":
    main()
