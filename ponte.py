"""Ponte entre a tela do site (JavaScript) e o motor: entradas e saídas simples (bytes, números, JSON)."""
import json
import shutil
import tempfile
from pathlib import Path

import motor

ESTADO = {"desenho": None}


def _folhas():
    return json.dumps({"folhas": [[p.rect.width, p.rect.height] for p in ESTADO["desenho"].doc]})


def abrir(caminho):
    novo = motor.Desenho(caminho)  # se não abrir, o desenho anterior continua valendo
    _fechar_atual()
    ESTADO["desenho"] = novo
    return _folhas()


def _fechar_atual():
    """Fecha o desenho aberto (pasta temporária e o PDF em memória)."""
    antigo, ESTADO["desenho"] = ESTADO["desenho"], None
    if antigo:
        antigo.fechar()
        antigo.doc.close()


def configurar(dados):
    """{"zona": {...ZONA}, "idioma": "xx", "textos": {...}}: estilo das zonas e o idioma dos arquivos (o Pyodide não
    lê os idiomas/xx.json do disco; os textos vêm da tela). O que não vier fica como está."""
    d = json.loads(dados)
    if d.get("zona"):
        motor.ZONA.update({k: v for k, v in d["zona"].items() if k in motor.ZONA})
    if "textos" in d:
        motor.IDIOMA[0] = d.get("idioma") if d.get("idioma") in motor.IDIOMAS else "pt"
        motor.TXT.clear()
        motor.TXT.update(d["textos"] or {})


def girar(rot):
    """{folha: graus}: gira as folhas a partir do desenho original; devolve o tamanho das folhas, como o abrir."""
    ESTADO["desenho"].aplicar_rotacao(json.loads(rot))
    return _folhas()


def folha_png(pag, escala):
    pg = ESTADO["desenho"].doc[pag]
    return pg.get_pixmap(matrix=motor.pymupdf.Matrix(escala, escala), alpha=False).tobytes("png")


def ler_cota(pag, x, y, raio):
    return ESTADO["desenho"].ler_cota(pag, x, y, raio)


def larguras_hebo():
    return json.dumps([motor._HEBO.text_length(chr(c), 1) for c in range(256)])


def gravar_pdf(dados):
    d = json.loads(dados)
    doc = motor.baloneado(ESTADO["desenho"].pdf, d["baloes"], d["zonas"], motor.estilo_completo(d["estilo"]), d["paginas"])
    return doc.tobytes(garbage=3, deflate=True)


def gravar(dados, avisar=None):
    """Salvar como: {formato, paginas, dpi, qualidade, baloes, zonas, estilo, nome, medicoes, casas, data} →
    {"arquivos": [[nome, bytes], ...]}. Imagem e SVG saem um por folha ("{nome} - folha 2.png") quando são várias;
    o DXF leva junto as imagens de fundo. avisar(texto) recebe o andamento das imagens ("Folha 1 de 2  ·  50 %")."""
    d = json.loads(dados)
    des, f, paginas, nome = ESTADO["desenho"], d["formato"], d["paginas"], d["nome"]
    estilo = motor.estilo_completo(d.get("estilo", {}))
    baloes, zonas = d.get("baloes", []), d.get("zonas", [])
    nome_folha = lambda i: f"{nome} - {motor.tr('folha')} {i + 1}.{f}" if len(paginas) > 1 else f"{nome}.{f}"
    if f == "xlsx":
        dados_xlsx = motor.excel_bytes(baloes, d.get("desenho") or des.caminho.name, d.get("medicoes", 5), d.get("casas", 0),
                                       d.get("data", ""))
        return {"arquivos": [[f"{nome}.xlsx", dados_xlsx]]}
    if f == "dxf":  # gravado numa pasta temporária do desenho e lido de volta
        pasta = Path(tempfile.mkdtemp(dir=des.tmp))
        try:
            gravados = motor.gravar_cad(des, baloes, zonas, estilo, paginas, pasta / f"{nome}.dxf", relativo=True)
            return {"arquivos": [[a.name, a.read_bytes()] for a in gravados]}
        finally:
            shutil.rmtree(pasta, ignore_errors=True)
    if f not in motor.FORMATOS or motor.FORMATOS[f][3] == "cad":
        raise ValueError(f"formato: {f}")
    doc = motor.baloneado(des.pdf, baloes, zonas, estilo, paginas)
    try:
        if f == "pdf":
            return {"arquivos": [[f"{nome}.pdf", doc.tobytes(garbage=3, deflate=True)]]}
        if f == "svg":
            return {"arquivos": [[nome_folha(i), s.encode("utf-8")] for s, i in zip(motor.svg_folhas(doc), paginas)]}
        andamento = (lambda k, n, a, b: avisar(motor.tr("Folha {i} de {n}", i=k, n=n) + f"  ·  {100 * a // b} %")) if avisar else None
        imagens = motor.imagens_folhas(doc, f, d.get("dpi", 300), d.get("qualidade", 92), andamento, paginas)
        return {"arquivos": [[nome_folha(i), b] for b, i in zip(imagens, paginas)]}
    finally:
        doc.close()


def folhas_escaneadas():
    """Folhas (índices) que o DXF leva como imagem de fundo, a mesma conta do pdf_para_dxf; [] se veio de CAD (os
    balões vão no próprio desenho). O site pergunta antes de abrir a janela de salvar: DXF com imagem vai num .zip."""
    des = ESTADO["desenho"]
    if des is None or des.cad:
        return json.dumps([])
    # get_images antes: é rápido, e a folha sem imagem nenhuma não precisa contar os traços
    return json.dumps([i for i, pg in enumerate(des.doc) if pg.get_images() and len(pg.get_drawings()) < 5])


def zip_bytes(arquivos):
    """[[nome, bytes], ...] vindos da tela → um .zip em bytes."""
    arquivos = arquivos.to_py() if hasattr(arquivos, "to_py") else arquivos
    return motor.zip_bytes([(str(n), bytes(b)) for n, b in arquivos])
