"""Gera exemplo/placa-exemplo.pdf: desenho técnico fictício (flange de fixação) para testar e demonstrar o Baloneamento.

Folha A4 deitada com margem e zonas, vista de frente, corte A-A hachurado, cotas com tolerância, quadro de tolerância
geométrica, rugosidade, notas, tabela de revisão e carimbo. As cotas são texto de verdade: o programa lê o valor sozinho.
Uso: python gerar_exemplo.py
"""
import math
from pathlib import Path

import pymupdf

MM = 72 / 25.4
PRETO, AZUL, CINZA = (0, 0, 0), (0.08, 0.22, 0.5), (0.35, 0.35, 0.35)
GROSSA, FINA, MUITO_FINA = 0.5, 0.25, 0.18
TRACO_PONTO = "[14 3 2 3] 0"
doc = pymupdf.open()
pag = doc.new_page(width=297 * MM, height=210 * MM)
d = pag.new_shape()


def P(x, y):
    return pymupdf.Point(x * MM, y * MM)


def linha(x0, y0, x1, y1, w=FINA, cor=PRETO, tipo=None):
    d.draw_line(P(x0, y0), P(x1, y1))
    d.finish(color=cor, width=w * MM, dashes=tipo, lineCap=0)


def circulo(cx, cy, r, w=GROSSA, tipo=None, preenche=None):
    d.draw_circle(P(cx, cy), r * MM)
    d.finish(color=PRETO, width=w * MM, dashes=tipo, fill=preenche)


def texto(x, y, t, tam=3.5, cor=PRETO, rot=0, fonte="helv"):
    pag.insert_text(P(x, y), t, fontsize=tam * MM / 0.72 * 0.72 * 1.0 * (1 / 0.72) * 0.72, fontname=fonte, color=cor, rotate=rot)


def largura(t, tam=3.5):
    return pymupdf.get_text_length(t, "helv", tam * MM) / MM


def seta(x, y, ux, uy, comp=3.0, meia=0.55):
    """Seta cheia com a ponta em (x, y) apontando no sentido (ux, uy)."""
    bx, by = x - ux * comp, y - uy * comp
    d.draw_polyline([P(bx - uy * meia, by + ux * meia), P(x, y), P(bx + uy * meia, by - ux * meia)])
    d.finish(color=PRETO, fill=PRETO, width=0.1 * MM, closePath=True)


def cota_h(x0, x1, y, t, ref0, ref1=None):
    """Cota horizontal com linhas de chamada saindo de y=ref0 (e ref1) e o valor centrado acima da linha."""
    for x, ref in ((x0, ref0), (x1, ref1 if ref1 is not None else ref0)):
        linha(x, ref - 1 if ref > y else ref + 1, x, y - 1.5 if ref > y else y + 1.5, MUITO_FINA)
    linha(x0, y, x1, y, MUITO_FINA)
    seta(x0, y, -1, 0)
    seta(x1, y, 1, 0)
    texto((x0 + x1) / 2 - largura(t) / 2, y - 1.2, t)


def cota_v(y0, y1, x, t, ref):
    """Cota vertical com o valor girado, à esquerda da linha."""
    for yy in (y0, y1):
        linha(ref - 1 if ref > x else ref + 1, yy, x - 1.5 if ref > x else x + 1.5, yy, MUITO_FINA)
    linha(x, y0, x, y1, MUITO_FINA)
    seta(x, y0, 0, -1)
    seta(x, y1, 0, 1)
    texto(x - 1.2, (y0 + y1) / 2 + largura(t) / 2, t, rot=90)


def chamada(px, py, qx, qy, t, para_direita=True):
    """Linha de chamada com seta em (px, py), cotovelo em (qx, qy) e o texto sobre um patamar horizontal."""
    linha(px, py, qx, qy, MUITO_FINA)
    ux, uy = px - qx, py - qy
    n = math.hypot(ux, uy)
    seta(px, py, ux / n, uy / n)
    w = largura(t)
    fx = qx + (w + 2) if para_direita else qx - (w + 2)
    linha(qx, qy, fx, qy, MUITO_FINA)
    texto(qx + 1 if para_direita else fx + 1, qy - 1.2, t)
    return w


def hachura(x0, y0, x1, y1, passo=2.2):
    """Hachura a 45° dentro do retângulo, em fase com a folha (retângulos vizinhos emendam sem degrau)."""
    k = -(y1 - y0)
    k += (-(x0 + k + y1)) % passo
    while k < (x1 - x0):
        a = (x0 + max(k, 0), y1 - max(0, -k))
        bx = min(x1, x0 + k + (y1 - y0))
        b = (bx, y1 - (bx - x0 - k))
        if b[0] > a[0]:
            linha(a[0], a[1], b[0], b[1], MUITO_FINA)
        k += passo


# ------------------------------------------------------------------ folha: margem, zonas, revisão, carimbo
d.draw_rect(pymupdf.Rect(P(5, 5), P(292, 205)))
d.finish(color=PRETO, width=0.25 * MM)
d.draw_rect(pymupdf.Rect(P(15, 10), P(287, 200)))
d.finish(color=PRETO, width=0.7 * MM)
for k in range(6):  # zonas 1–6 em cima e embaixo, A–D nas laterais
    x = 15 + k * (272 / 6)
    if k:
        linha(x, 5, x, 10, FINA)
        linha(x, 200, x, 205, FINA)
    texto(x + 272 / 12 - 1, 8.8, str(k + 1), 2.5)
    texto(x + 272 / 12 - 1, 203.8, str(k + 1), 2.5)
for k in range(4):
    y = 10 + k * (190 / 4)
    if k:
        linha(5, y, 15, y, FINA)
        linha(287, y, 292, y, FINA)
    texto(9, y + 190 / 8 + 1, "ABCD"[k], 2.5)
    texto(288.6, y + 190 / 8 + 1, "ABCD"[k], 2.5)

# tabela de revisão (alto à direita)
rx0, ry0 = 207, 10
d.draw_rect(pymupdf.Rect(P(rx0, ry0), P(287, ry0 + 14)))
d.finish(color=PRETO, width=FINA * MM)
linha(rx0, ry0 + 7, 287, ry0 + 7)
for x in (rx0 + 10, rx0 + 62):
    linha(x, ry0, x, ry0 + 14)
for t, x in (("REV", rx0 + 2), ("DESCRIÇÃO", rx0 + 12), ("DATA", rx0 + 64)):
    texto(x, ry0 + 5, t, 2.3, CINZA)
for t, x in (("A", rx0 + 3.5), ("Emissão inicial", rx0 + 12), ("11/2026", rx0 + 64)):
    texto(x, ry0 + 12, t, 2.6)

# carimbo (embaixo à direita)
cx0, cy0, cx1, cy1 = 172, 160, 287, 200
d.draw_rect(pymupdf.Rect(P(cx0, cy0), P(cx1, cy1)))
d.finish(color=PRETO, width=0.5 * MM)
for y in (167, 179, 186, 193):
    linha(cx0, y, cx1, y)
for x, y0, y1 in ((222, 179, 200), (250, 179, 200), (268, 186, 200), (250, 160, 167)):
    linha(x, y0, x, y1)
texto(cx0 + 2, 165, "DESENHO FICTÍCIO PARA DEMONSTRAÇÃO", 2.4, AZUL)
texto(252, 165, "BALONEAMENTO", 2.4, AZUL)
texto(cx0 + 2, 171, "TÍTULO", 2.0, CINZA)
texto(cx0 + 2, 177, "FLANGE DE FIXAÇÃO", 4.2)
for rot, val, x, y in (("MATERIAL", "Aço SAE 1045", cx0 + 2, 181.5), ("TRATAMENTO", "Oxidado preto", 224, 181.5),
                       ("PESO", "0,62 kg", 252, 181.5), ("TOL. GERAIS", "ISO 2768-m", cx0 + 2, 188.5),
                       ("ESCALA", "1:1", 224, 188.5), ("FOLHA", "1 / 1", 252, 188.5), ("DESENHO Nº", "BLN-0001", cx0 + 2, 195.5),
                       ("UNIDADE", "mm", 224, 195.5), ("REV", "A", 252, 195.5)):
    texto(x, y, rot, 1.9, CINZA)
    texto(x, y + 3.6, val, 2.9)
# símbolo de 1º diedro
sx, sy = 275, 193
d.draw_polyline([P(sx - 9, sy - 2.5), P(sx - 3, sy - 4), P(sx - 3, sy + 4), P(sx - 9, sy + 2.5)])
d.finish(color=PRETO, width=FINA * MM, closePath=True)
circulo(sx + 4, sy, 4, FINA)
circulo(sx + 4, sy, 2.2, FINA)
linha(sx - 11, sy, sx + 9.5, sy, MUITO_FINA, tipo=TRACO_PONTO)

# ------------------------------------------------------------------ vista de frente (lado do cubo)
fx, fy = 78, 98
linha(fx - 56, fy, fx + 56, fy, MUITO_FINA, tipo=TRACO_PONTO)
linha(fx, fy - 56, fx, fy + 56, MUITO_FINA, tipo=TRACO_PONTO)
circulo(fx, fy, 36, MUITO_FINA, tipo=TRACO_PONTO)  # círculo dos furos
circulo(fx, fy, 48)
circulo(fx, fy, 25)
circulo(fx, fy, 15)
circulo(fx, fy, 16, FINA)  # chanfro do furo
for a in (0, 90, 180, 270):  # furos nos eixos: o corte A-A passa pelos de cima e de baixo
    hx, hy = fx + 36 * math.cos(math.radians(a)), fy - 36 * math.sin(math.radians(a))
    circulo(hx, hy, 4.5)
    linha(hx - 6, hy, hx + 6, hy, MUITO_FINA, tipo=TRACO_PONTO)
    linha(hx, hy - 6, hx, hy + 6, MUITO_FINA, tipo=TRACO_PONTO)
# linha de corte A-A
for y0, y1, sentido in ((fy - 58, fy - 52, -1), (fy + 52, fy + 58, 1)):
    linha(fx, y0, fx, y1, 0.7)
    yy = y0 if sentido < 0 else y1
    linha(fx, yy, fx + 7, yy, FINA)
    seta(fx + 7, yy, 1, 0)
    texto(fx + 8.5, yy + (1.3 if sentido < 0 else 1.3), "A", 4.0)
texto(fx - 12, fy + 66, "VISTA DE FRENTE", 3.0)

# ------------------------------------------------------------------ corte A-A
x0, x1, x2 = 190, 202, 216  # face do flange, encosto do cubo, ponta do cubo
cy = fy
R, RC, RF, RFU = 48, 25, 15, 4.5
furo = 36
linha(x0 - 8, cy, x2 + 8, cy, MUITO_FINA, tipo=TRACO_PONTO)
for s in (-1, 1):
    hy = cy + s * furo
    linha(x0 - 4, hy, x1 + 4, hy, MUITO_FINA, tipo=TRACO_PONTO)
    # material hachurado: aba externa (acima do furo de fixação) e o L de aba + cubo, que é uma peça só
    blocos = [(x0, min(cy + s * R, hy + s * RFU), x1, max(cy + s * R, hy + s * RFU)),
              (x0, min(hy - s * RFU, cy + s * RF), x1, max(hy - s * RFU, cy + s * RF)),
              (x1, min(cy + s * RC, cy + s * RF), x2, max(cy + s * RC, cy + s * RF))]
    for bx0, by0, bx1, by1 in blocos:
        hachura(bx0, by0, bx1, by1)
    bx0, by0, bx1, by1 = blocos[0]
    d.draw_rect(pymupdf.Rect(P(bx0, by0), P(bx1, by1)))
    d.finish(color=PRETO, width=GROSSA * MM)
    # contorno do L com o chanfro 1x45° na entrada do furo
    d.draw_polyline([P(x0, hy - s * RFU), P(x1, hy - s * RFU), P(x1, cy + s * RC), P(x2, cy + s * RC), P(x2, cy + s * RF),
                     P(x0 + 1, cy + s * RF), P(x0, cy + s * (RF + 1))])
    d.finish(color=PRETO, width=GROSSA * MM, closePath=True)
texto(x0 + 3, cy + 57, "CORTE A-A", 3.0)

# ------------------------------------------------------------------ cotas
cota_v(cy - R, cy + R, x0 - 14, "Ø96 ±0,2", x0)
cota_v(cy - RC, cy + RC, x2 + 12, "Ø50 h7", x2)
cota_h(x0, x1, cy - R - 10, "12 ±0,1", cy - R)
cota_h(x0, x2, cy - R - 19, "26 ±0,2", cy - R, cy - RC)
chamada(x2 - 3, cy + RF, x2 + 14, cy + 34, "Ø30 H7")
# referencial A preso na linha de chamada do furo: triângulo cheio, haste e quadro com a letra
xm, ym = x2 + 14 + largura("Ø30 H7") - 2, cy + 34
d.draw_polyline([P(xm - 1.3, ym), P(xm + 1.3, ym), P(xm, ym + 2.2)])
d.finish(color=PRETO, fill=PRETO, width=0.1 * MM, closePath=True)
linha(xm, ym + 2.2, xm, ym + 4.5, MUITO_FINA)
d.draw_rect(pymupdf.Rect(P(xm - 2.8, ym + 4.5), P(xm + 2.8, ym + 10)))
d.finish(color=PRETO, width=FINA * MM)
texto(xm - 1.1, ym + 8.6, "A", 3.2)
chamada(x0, cy - RF - 1, x0 - 9, cy - 30, "1x45°", para_direita=False)
# furos: nota e quadro de tolerância de posição
a = math.radians(45)
hx, hy = fx, fy - 36  # furo de cima
chamada(hx + 4.5 * math.cos(a), hy - 4.5 * math.sin(a), fx + 50, fy - 50, "4x Ø9 ±0,1 EQ")
qx, qy = fx + 51, fy - 47.5
for k, w in enumerate((7, 13, 6)):
    d.draw_rect(pymupdf.Rect(P(qx, qy), P(qx + w, qy + 6)))
    d.finish(color=PRETO, width=FINA * MM)
    if k == 0:  # símbolo de posição
        circulo(qx + 3.5, qy + 3, 1.6, FINA)
        linha(qx + 1.2, qy + 3, qx + 5.8, qy + 3, FINA)
        linha(qx + 3.5, qy + 0.7, qx + 3.5, qy + 5.3, FINA)
    if k == 1:
        texto(qx + 1.2, qy + 4.4, "Ø0,1 M", 3.0)
    if k == 2:
        texto(qx + 1.7, qy + 4.4, "A", 3.0)
    qx += w
chamada(fx - 36 * math.cos(a), fy + 36 * math.sin(a), fx - 52, fy + 50, "Ø72", para_direita=False)
# rugosidade no diâmetro do cubo (cabe entre o encosto e a linha de chamada da cota 26)
rx, ry = x1 + 3, cy - RC
linha(rx - 2.5, ry - 3.6, rx, ry, FINA)
linha(rx, ry, rx + 5, ry - 7.2, FINA)
linha(rx + 5, ry - 7.2, rx + 9.5, ry - 7.2, FINA)
texto(rx + 0.6, ry - 8.2, "Ra 1,6", 2.8)
# notas
texto(24, 168, "NOTAS", 3.0)
for k, t in enumerate(("1. Quebrar cantos vivos 0,5 máx.", "2. Tolerâncias gerais ISO 2768-m.", "3. Sem rebarbas nos furos.")):
    texto(24, 174 + k * 5.5, t, 2.8)

d.commit()
saida = Path(__file__).with_name("placa-exemplo.pdf")
doc.set_metadata({"title": "Flange de fixação - desenho fictício", "author": "Baloneamento"})
doc.save(saida, garbage=3, deflate=True)
print(saida)
