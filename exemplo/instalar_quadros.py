"""Põe no site os quadros renderizados pelo filme_blender.py: converte para WebP no tamanho da página
(docs/img/filme/fNNN.webp) e grava docs/js/filme-dados.js, que liga o filme no roteiro.
Uso: python instalar_quadros.py <pasta com f001...> [largura, padrão 1600] [qualidade, padrão 78]
"""
import json
import re
import sys
from pathlib import Path

from PIL import Image

AQUI = Path(__file__).parent
ORIGEM = Path(sys.argv[1])
LARGURA = int(sys.argv[2]) if len(sys.argv) > 2 else 1600
QUALIDADE = int(sys.argv[3]) if len(sys.argv) > 3 else 78
DESTINO = AQUI.parent / "docs" / "img" / "filme"

quadros = sorted(f for f in ORIGEM.glob("f[0-9][0-9][0-9].*") if f.stat().st_size > 0)
numeros = [int(f.stem[1:]) for f in quadros]
if not quadros or numeros != list(range(1, len(quadros) + 1)):
    faltam = sorted(set(range(1, max(numeros, default=0) + 1)) - set(numeros))
    raise SystemExit(f"quadros incompletos em {ORIGEM}; faltam: {faltam[:20]}")
DESTINO.mkdir(parents=True, exist_ok=True)
for velho in DESTINO.glob("f*.webp"):
    velho.unlink()
total = 0
for f in quadros:
    im = Image.open(f).convert("RGB")
    if im.width > LARGURA:
        im = im.resize((LARGURA, round(im.height * LARGURA / im.width)), Image.LANCZOS)
    saida = DESTINO / f"{f.stem}.webp"
    im.save(saida, "WEBP", quality=QUALIDADE, method=6)
    total += saida.stat().st_size
inicio, passo = map(int, re.search(r"INICIO, PASSO = (\d+), (\d+)", (AQUI / "filme_blender.py").read_text(encoding="utf-8")).groups())
dados = {"quadros": len(quadros), "pasta": "img/filme/", "ext": "webp", "inicio": inicio, "passo": passo}
(AQUI.parent / "docs" / "js" / "filme-dados.js").write_text(
    "// Gerado por exemplo/instalar_quadros.py: quadros do filme do roteiro.\nvar FILME = " + json.dumps(dados) + ";\n", encoding="utf-8")
print(f"{len(quadros)} quadros, {total / 1e6:.1f} MB em {DESTINO}")
