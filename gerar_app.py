"""Prepara a versão web: copia o motor para docs/app/py, baixa a roda WebAssembly do PyMuPDF para docs/app/vendor e
junta o ezdxf, com a fonte do texto do DXF (py-cad.zip), e o openpyxl (py-excel.zip) do Python instalado, só os .py
(o site carrega sob demanda).

Uso: python gerar_app.py   (rodar depois de mexer no motor.py, no ponte.py ou nos idiomas/xx.json)
"""
import hashlib
import re
import importlib.metadata
import importlib.util
import shutil
import urllib.request
import zipfile
from pathlib import Path

RAIZ = Path(__file__).parent
APP = RAIZ / "docs" / "app"
RODA = "pymupdf-1.28.2-cp313-abi3-pyemscripten_2025_0_wasm32.whl"
URL = ("https://files.pythonhosted.org/packages/58/8c/d897dcd32a25b58186c968b15ce4324ca029e9d96460de12325314e390be/" + RODA)
ZIPS = {"py-cad.zip": [("ezdxf", "ezdxf")], "py-excel.zip": [("openpyxl", "openpyxl"), ("et_xmlfile", "et-xmlfile")]}
# arquivos soltos no zip: o ezdxf desenha o texto do DXF com uma fonte TrueType, e o Pyodide não tem nenhuma (sem ela o
# texto some da folha). A DejaVu Sans (licença livre, junto) vem do matplotlib instalado; o trabalhador põe a pasta
# fontes/ onde o ezdxf procura
EXTRAS = {"py-cad.zip": [("matplotlib", "mpl-data/fonts/ttf/DejaVuSans.ttf", "fontes/DejaVuSans.ttf"),
                         ("matplotlib", "mpl-data/fonts/ttf/LICENSE_DEJAVU", "fontes/LICENSE_DEJAVU")]}
# só a mensagem e a documentação do módulo (o código fica igual): os textos do site não citam a licença de outro pacote.
# Cada troca tem de achar o texto uma vez; se o pacote mudar, o gerar_app para e avisa.
TROCAS = {"ezdxf/addons/drawing/pymupdf.py": [
    (r"PyMuPDF \(\w+!\) is required", "PyMuPDF is required"),
    (r"    PyMuPDF is licensed under the `\w+`_\..*?\r?\n\r?\n", ""),
    (r"    \.\. _\w+: https://www\.gnu\.org/licenses/\S+\r?\n", ""),
]}


def juntar(destino, pacotes):
    """Zip com os .py dos pacotes (sem .pyd, sem __pycache__) e, da pasta dist-info, os dados e as licenças.
    Data fixa e ordem fixa: o mesmo Python instalado dá sempre o mesmo zip."""
    itens = []
    for modulo, distribuicao in pacotes:
        pasta = Path(importlib.util.find_spec(modulo).origin).parent
        itens += [(a, a.relative_to(pasta.parent)) for a in pasta.rglob("*.py") if "__pycache__" not in a.parts]
        dist = importlib.metadata.distribution(distribuicao)
        for f in dist.files or []:
            if f.parts[0].endswith(".dist-info") and (f.name == "METADATA" or f.name.upper().startswith(("LICEN", "AUTHORS"))
                                                       or "licenses" in f.parts):
                itens.append((Path(dist.locate_file(f)), Path(*f.parts)))
    for modulo, arquivo, nome in EXTRAS.get(destino.name, []):
        origem = Path(importlib.util.find_spec(modulo).origin).parent / arquivo
        if not origem.exists():
            raise SystemExit(f"{destino.name}: falta {origem}")
        itens.append((origem, Path(nome)))
    with zipfile.ZipFile(destino, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for origem, nome in sorted(itens, key=lambda i: i[1].as_posix()):
            info = zipfile.ZipInfo(nome.as_posix(), date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            dados = origem.read_bytes()
            if nome.suffix == ".py":
                texto = dados.decode("utf-8")
                for padrao, novo in TROCAS.get(nome.as_posix(), []):
                    texto, n = re.subn(padrao, novo, texto, flags=re.DOTALL)
                    if n != 1:
                        raise SystemExit(f"{nome.as_posix()}: o texto do pacote mudou, ajuste as TROCAS ({padrao})")
                dados = texto.encode("utf-8")
            z.writestr(info, dados)
    print(f"{destino.name}: {len(itens)} arquivos, {destino.stat().st_size} bytes")


(APP / "py").mkdir(parents=True, exist_ok=True)
for nome in ("motor.py", "ponte.py"):
    shutil.copy2(RAIZ / nome, APP / "py" / nome)
# idiomas: os mesmos xx.json do programa (a tela carrega o do idioma escolhido antes de montar)
(APP / "idiomas").mkdir(exist_ok=True)
for velho in (APP / "idiomas").glob("*.json"):
    velho.unlink()
for arq in sorted((RAIZ / "idiomas").glob("[a-z][a-z].json")):
    shutil.copy2(arq, APP / "idiomas" / arq.name)
print("idiomas:", len(list((APP / "idiomas").glob("*.json"))))
vendor = APP / "vendor"
vendor.mkdir(exist_ok=True)
if not (vendor / RODA).exists():
    with urllib.request.urlopen(URL, timeout=120) as r:
        (vendor / RODA).write_bytes(r.read())
print("roda:", hashlib.sha256((vendor / RODA).read_bytes()).hexdigest()[:16], (vendor / RODA).stat().st_size, "bytes")
for nome, pacotes in ZIPS.items():
    juntar(vendor / nome, pacotes)
