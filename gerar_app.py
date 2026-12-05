"""Prepara a versão web: copia o motor para docs/app/py e baixa a roda WebAssembly do PyMuPDF para docs/app/vendor.

Uso: python gerar_app.py   (rodar depois de mexer no motor.py ou no ponte.py)
"""
import hashlib
import shutil
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).parent
APP = RAIZ / "docs" / "app"
RODA = "pymupdf-1.28.2-cp313-abi3-pyemscripten_2025_0_wasm32.whl"
URL = ("https://files.pythonhosted.org/packages/58/8c/d897dcd32a25b58186c968b15ce4324ca029e9d96460de12325314e390be/" + RODA)

(APP / "py").mkdir(parents=True, exist_ok=True)
for nome in ("motor.py", "ponte.py"):
    shutil.copy2(RAIZ / nome, APP / "py" / nome)
vendor = APP / "vendor"
vendor.mkdir(exist_ok=True)
if not (vendor / RODA).exists():
    with urllib.request.urlopen(URL, timeout=120) as r:
        (vendor / RODA).write_bytes(r.read())
print("roda:", hashlib.sha256((vendor / RODA).read_bytes()).hexdigest()[:16], (vendor / RODA).stat().st_size, "bytes")
