# testes/teste_ponte.py
"""A ponte do site rodando no Python normal: abre o exemplo, lê cota, põe balões e grava o PDF."""
import json
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
import pymupdf  # noqa: E402
import ponte  # noqa: E402

info = json.loads(ponte.abrir(str(RAIZ / "exemplo" / "placa-exemplo.pdf")))
assert len(info["folhas"]) == 1 and info["folhas"][0][0] > 500, info
png = ponte.folha_png(0, 1.0)
assert png[:8] == b"\x89PNG\r\n\x1a\n" and len(png) > 10000
larg = json.loads(ponte.larguras_hebo())
assert len(larg) == 256 and abs(larg[ord("1")] - pymupdf.get_text_length("1", "hebo", 1)) < 1e-9
doc = pymupdf.open(RAIZ / "exemplo" / "placa-exemplo.pdf")
w = next(w for w in doc[0].get_text("words") if any(c.isdigit() for c in w[4]))
assert ponte.ler_cota(0, w[0], w[1], 20) != ""
pdf = ponte.gravar_pdf(json.dumps({"baloes": [{"n": 1, "pag": 0, "x": 100, "y": 100, "px": 140, "py": 130}],
                                   "zonas": [], "estilo": {}, "paginas": [0]}))
saida = pymupdf.open("pdf", pdf)
assert "1" in saida[0].get_text() and len(saida[0].get_drawings()) > len(doc[0].get_drawings())
print("ponte ok")
