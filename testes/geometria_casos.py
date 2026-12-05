"""Gera os casos de teste da geometria do balão: entrada + resultado do motor (o JavaScript tem de bater)."""
import itertools
import json
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
import motor  # noqa: E402
import ponte  # noqa: E402

casos = []
for forma, ponta, (px, py), n in itertools.product(motor.FORMAS, motor.PONTAS, [(160, 100), (100, 40), (103, 101), (40, 170), (None, None)], [7, 123, 4567]):
    est = dict(motor.ESTILO_PADRAO, forma=forma, ponta=ponta)
    d = {"n": n, "pag": 0, "x": 100.0, "y": 100.0, "px": px, "py": py}
    g = motor.geometria(d, est)
    casos.append({"d": d, "est": est, "g": json.loads(json.dumps(g))})
saida = RAIZ / "testes" / "web" / "geometria_casos.json"
saida.write_text(json.dumps({"larguras": json.loads(ponte.larguras_hebo()), "casos": casos}), encoding="utf-8")
print(len(casos), "casos em", saida)
