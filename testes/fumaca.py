"""Teste rápido do programa inteiro, sem janela (roda no Windows, no Mac e no Linux, e no GitHub Actions).

Abre o desenho de exemplo, cria uma zona, põe balões, gira a folha e salva em PDF, PNG, DXF e Excel.
Não mexe nas configurações nem nos projetos de quem roda: usa uma pasta temporária e um registro de teste.
Uso: python testes/fumaca.py      (sai com erro se algo falhar)
"""
import json
import os
import sys
import tempfile
from pathlib import Path

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))

import baloneamento as b  # noqa: E402
from PySide6.QtCore import QRectF, QSettings  # noqa: E402
from PySide6.QtWidgets import QApplication  # noqa: E402

TMP = Path(tempfile.mkdtemp(prefix="mapeamento_teste_"))
b.PROJETOS = TMP / "Projetos"
b.QSettings = lambda *a: QSettings("Mapeamento-teste", "Mapeamento")
QSettings("Mapeamento-teste", "Mapeamento").clear()


def confere(ok, texto):
    print(("ok    " if ok else "FALHOU") + "  " + texto)
    if not ok:
        confere.falhas += 1


confere.falhas = 0

# o motor da versão web (docs/app/py) é cópia do da raiz; esquecer de rodar gerar_app.py publicaria motor velho
for nome in ("motor.py", "ponte.py"):
    raiz_b = (RAIZ / nome).read_bytes().replace(b"\r\n", b"\n")
    web_b = (RAIZ / "docs" / "app" / "py" / nome).read_bytes().replace(b"\r\n", b"\n")
    confere(raiz_b == web_b, f"versão web: docs/app/py/{nome} igual ao da raiz" + ("" if raiz_b == web_b else " (rode: python gerar_app.py)"))
app = QApplication(sys.argv)
b.carregar_idioma("pt")
j = b.Janela()
j.resize(1400, 860)
confere(not b.glifo(0xE8E5, "#000000").toImage().isNull(), "ícones (" + ("Segoe MDL2" if b.tem_segoe() else "livres") + ")")
j.abrir(RAIZ / "exemplo" / "placa-exemplo.pdf")
confere(j.desenho is not None and j.pagina == 0, "abre o desenho de exemplo")

j.criar_zona(QRectF(390, 30, 350, 370))
posicoes = json.loads((RAIZ / "exemplo" / "posicoes.json").read_text(encoding="utf-8"))
for x, y, px, py in posicoes:
    d = j.novo_balao(x, y)
    if d:
        d.update(px=px, py=py)
        j.colocado(d)
rotulos = [b.rotulo(d) for d in sorted(j.baloes, key=b.ordem_balao)]
confere(rotulos[:3] == ["1.1", "1.2", "1.3"] and len(rotulos) >= 5, f"balões na zona: {', '.join(rotulos)}")
confere(any(d.get("cota") for d in j.baloes), "lê a cota do PDF")

j.girar(90)
confere(j.desenho.rot == {0: 90}, "gira a folha")
j.voltar(-1)
confere(j.desenho.rot == {}, "desfaz o giro")

for formato in ("pdf", "png", "dxf", "xlsx"):
    destino = TMP / f"saida.{formato}"
    try:
        arquivos = j._gravar({"formato": formato, "destino": destino, "folhas": "todas", "paginas": [0], "dpi": 100, "qualidade": 90})
        confere(all(Path(a).exists() and Path(a).stat().st_size > 0 for a in arquivos), f"salva {formato.upper()}")
    except Exception as erro:  # noqa: BLE001
        confere(False, f"salva {formato.upper()}: {erro}")

confere(b.numero_versao("v1.10.0") > b.numero_versao("1.9.2") > b.numero_versao("1.9"), "compara versões (1.10 > 1.9.2 > 1.9)")
confere(b.tem_versao_nova({"versao": "99.0.0"}) and not b.tem_versao_nova({"versao": b.VERSAO}), "reconhece versão nova")
info = {"versao": "99.0.0", "notas": "**Teste**", "pagina": "https://example.com", "arquivo": None, "tamanho": 0, "sha256": ""}
confere(b.DialogoAtualizacao(j, info).windowTitle() != "", "janela de versão nova")
cfg = b.DialogoConfig(j)
confere(cfg.secoes.count() == len(b.DialogoConfig.SECOES) and "atualizar_auto" in cfg.valores(), "configurações com Atualizações")

j.alterado = False
QSettings("Mapeamento-teste", "Mapeamento").clear()
print(f"\n{'tudo certo' if not confere.falhas else str(confere.falhas) + ' falha(s)'}  ({sys.platform})")
sys.exit(1 if confere.falhas else 0)
