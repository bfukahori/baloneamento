"""Gera os casos de teste das zonas: geometria_zona e girar_ponto do motor (o JavaScript do site tem de bater)."""
import itertools
import json
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
import motor  # noqa: E402
import ponte  # noqa: E402

casos = []
# automático, nome próprio e nome da área (sem acento: o get_text_length do PyMuPDF erra a largura depois de uma
# letra fora do ASCII, e o site soma letra a letra)
nomes = [({}, ""), ({"nome": "Vista frontal"}, ""), ({}, "Vista")]
for i, (pos, etiqueta, ident, (proprio, area), linha) in enumerate(itertools.product(
        [p for p, _ in motor.POSICOES_ZONA], [e for e, _ in motor.ETIQUETAS_ZONA], ["numero", "letra"], nomes, motor.LINHAS)):
    ez = dict(motor.ZONA, pos=pos, etiqueta=etiqueta, id=ident, nome=area, linha=linha,
              espessura=[0.25, 0.05, 1.4][i % 3], texto=[3.2, 1.5, 7.75][i % 3])
    z = {"n": [3, 28][i % 2], "pag": 0, "rect": [40.0, 60.0, 310.5, 220.25], **proprio}
    casos.append({"z": z, "ez": ez, "g": json.loads(json.dumps(motor.geometria_zona(z, ez)))})

giros = []
for graus, (x, y) in itertools.product([0, 90, 180, 270, 360, -90, 450], [(10, 20), (595.3, 0), (123.4, 567.8)]):
    giros.append({"x": x, "y": y, "w": 595.3, "h": 841.9, "graus": graus, "p": list(motor.girar_ponto(x, y, 595.3, 841.9, graus))})

saida = RAIZ / "testes" / "web" / "zonas_casos.json"
saida.write_text(json.dumps({"larguras": json.loads(ponte.larguras_hebo()), "casos": casos, "giros": giros}), encoding="utf-8")
print(len(casos), "casos de zona e", len(giros), "giros em", saida)
