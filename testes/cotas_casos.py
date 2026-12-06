"""Gera os casos da tabela de cotas: motor.limites e motor.numero_br de verdade (o cotas.js tem de bater)."""
import json
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
import motor  # noqa: E402

COTAS = [
    ("Ø10", "±0,1"), ("25 ±0,1", ""), ("25", "± 0.05"), ("25,4", "+0,2/-0,1"), ("25 +0,2 -0,1", ""), ("25", "+0,3"),
    ("25", "-0,2"), ("25 −0,2", ""), ("25 –0,2", ""), ("máx 3", ""), ("MÁX. 3,5", ""), ("3 max", ""), ("mín 2", ""),
    ("2", "min"), ("R5", "MÍN"), ("2 x Ø10 ±0,1", ""), ("4x Ø8", "+0,1/0"), ("4 × M6", ""), ("3X 12,5", "±0,25"),
    ("Ø10 H7", ""), ("Rugosidade Ra", ""), ("ver nota", "±0,1"), ("", ""), ("", "±0,1"), ("10", ""), ("0,5", "±0,5"),
    ("1.000,5", ""), ("12,345678", "±0,000001"), ("2,5", ""), ("0,125", ""), ("10,625", ""), ("10,375", ""),
    ("0,00005", ""), ("0,00015", ""), ("99999,99995", ""), ("7", "-0,00001"), ("100", "±100"), ("0,1", "±0,3"),
    ("Ø 9,9 ± 0,1", ""), ("45°", "±1°"), ("1/2\"", ""), ("12 h9", "-0,043"), ("x 10", ""),
]

casos = []
for cota, tol in COTAS:
    mn, mx = motor.limites(cota, tol)
    textos = {f"{sep}{casas}": [motor.numero_br(mn, sep, casas), motor.numero_br(mx, sep, casas)]
              for sep in (",", ".") for casas in range(5)}
    casos.append({"cota": cota, "tol": tol, "min": mn, "max": mx, "textos": textos})

# números soltos, para o arredondamento (empate vai para o par, como o format do Python)
numeros = [0.0, -0.0, 1.0, -1.5, 2.5, 3.5, 0.125, 0.375, 10.625, 9.9, 10.1, 1 / 3, 2 / 3, 123456.789, 1e-5, 5e-5,
           -0.00004, 0.99995, 1e21, 1.5e22, 0.1 + 0.2, 1234.56785]
soltos = [{"v": v, "textos": {f"{sep}{casas}": motor.numero_br(v, sep, casas) for sep in (",", ".") for casas in range(5)}}
          for v in numeros]

saida = RAIZ / "testes" / "web" / "cotas_casos.json"
dados = {"casos": casos, "numeros": soltos, "tipos": motor.TIPOS, "especiais": motor.ESPECIAIS}
saida.write_text(json.dumps(dados, ensure_ascii=False, indent=0), encoding="utf-8")
print(len(casos), "cotas e", len(soltos), "numeros em", saida)
