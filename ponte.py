# ponte.py
"""Ponte entre a tela do site (JavaScript) e o motor: entradas e saídas simples (bytes, números, JSON)."""
import json

import motor

ESTADO = {"desenho": None}


def abrir(caminho):
    novo = motor.Desenho(caminho)  # se não abrir, o desenho anterior continua valendo
    _fechar_atual()
    ESTADO["desenho"] = novo
    return json.dumps({"folhas": [[p.rect.width, p.rect.height] for p in ESTADO["desenho"].doc]})


def _fechar_atual():
    """Fecha o desenho aberto (pasta temporária e o PDF em memória)."""
    antigo, ESTADO["desenho"] = ESTADO["desenho"], None
    if antigo:
        antigo.fechar()
        antigo.doc.close()


def folha_png(pag, escala):
    pg = ESTADO["desenho"].doc[pag]
    return pg.get_pixmap(matrix=motor.pymupdf.Matrix(escala, escala), alpha=False).tobytes("png")


def ler_cota(pag, x, y, raio):
    return ESTADO["desenho"].ler_cota(pag, x, y, raio)


def larguras_hebo():
    return json.dumps([motor.pymupdf.get_text_length(chr(c), "hebo", 1) for c in range(256)])


def gravar_pdf(dados):
    d = json.loads(dados)
    doc = motor.baloneado(ESTADO["desenho"].pdf, d["baloes"], d["zonas"], motor.estilo_completo(d["estilo"]), d["paginas"])
    return doc.tobytes(garbage=3, deflate=True)
