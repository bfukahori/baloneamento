"""Gera os dados da animação do site (docs/js/animacao-dados.js) e a folha limpa (docs/img/folha-limpa.png).

Usa as mesmas contas do programa (geometria do balão) e as posições conferidas para nenhuma seta cruzar o desenho.
Uso: python gerar_animacao.py
"""
import json
import sys
from pathlib import Path

import pymupdf

AQUI = Path(__file__).parent
sys.path.insert(0, str(AQUI.parent))
import baloneamento as b  # noqa: E402

DOCS = AQUI.parent / "docs"
# balão: (centro x, centro y, ponta x, ponta y) em pontos do PDF — mesmas posições das capturas
POSICOES = json.loads((AQUI / "posicoes.json").read_text())
desenho = pymupdf.open(AQUI / "placa-exemplo.pdf")
pag = desenho[0]
pag.get_pixmap(dpi=160).save(DOCS / "img" / "folha-limpa.png")
baloes = []
for n, (cx, cy, px, py) in enumerate(POSICOES, 1):
    est = dict(b.ESTILO_PADRAO, forma="Hexágono" if n == 5 else "Círculo")
    g = b.geometria({"n": n, "x": cx, "y": cy, "px": px, "py": py}, est)
    tipo, ponta = g["ponta"]
    linhas = {}  # cota = texto mais perto da ponta da seta (o que o programa lê sozinho)
    for w in pag.get_text("words"):
        linhas.setdefault((w[5], w[6]), []).append(w)
    melhor, dist = "", 1e9
    for ws in linhas.values():
        r = pymupdf.Rect(min(w[0] for w in ws), min(w[1] for w in ws), max(w[2] for w in ws), max(w[3] for w in ws))
        d = max(r.x0 - px, 0, px - r.x1) + max(r.y0 - py, 0, py - r.y1)
        if d < dist:
            melhor, dist = " ".join(w[4] for w in ws), d
    mn, mx = b.limites(melhor, "")
    baloes.append({"n": n, "c": [round(cx, 2), round(cy, 2)], "r": round(g["r"], 2), "pts": [[round(x, 2), round(y, 2)] for x, y in g["pts"]] if g["pts"] else None,
                   "linha": [[round(v, 2) for v in g["linha"][0]], [round(v, 2) for v in g["linha"][1]]],
                   "ponta": [[round(x, 2), round(y, 2)] for x, y in ponta], "fs": round(g["fs"], 2), "lw": round(g["lw"], 2),
                   "cota": melhor, "min": b.numero_br(mn), "max": b.numero_br(mx), "especial": n == 5})
dados = {"largura": round(pag.rect.width, 2), "altura": round(pag.rect.height, 2), "baloes": baloes}
(DOCS / "js" / "animacao-dados.js").write_text("const DADOS = " + json.dumps(dados, ensure_ascii=False) + ";\n", encoding="utf-8")
print(len(baloes), "balões;", [x["cota"] for x in baloes])
