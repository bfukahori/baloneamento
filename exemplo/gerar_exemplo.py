"""Gera exemplo/placa-exemplo.pdf: desenho técnico fictício (placa de fixação) para testar o Baloneamento.

As cotas são texto de verdade, então o programa lê o valor sozinho ao pôr o balão.
Uso: python gerar_exemplo.py
"""
from pathlib import Path

import pymupdf

MM = 72 / 25.4
PRETO, AZUL = (0, 0, 0), (0.1, 0.25, 0.55)
doc = pymupdf.open()
pag = doc.new_page(width=297 * MM, height=210 * MM)  # A4 deitado
d = pag.new_shape()


def mm(x, y):
    return pymupdf.Point(x * MM, y * MM)


def linha(x0, y0, x1, y1, w=0.25, cor=PRETO, tracejada=False):
    d.draw_line(mm(x0, y0), mm(x1, y1))
    d.finish(color=cor, width=w * MM, dashes="[6 3] 0" if tracejada else None)


def texto(x, y, t, tam=3.2, cor=PRETO, rot=0):
    pag.insert_text(mm(x, y), t, fontsize=tam * MM, fontname="helv", color=cor, rotate=rot)


def cota_h(x0, x1, y, t, ref_y):
    """Cota horizontal: linhas de chamada, linha de cota com setas e o valor em cima."""
    for x in (x0, x1):
        linha(x, ref_y, x, y + 1.5, 0.18)
    linha(x0, y, x1, y, 0.18)
    for x, s in ((x0, 1), (x1, -1)):
        d.draw_polyline([mm(x + 2.5 * s, y - 0.8), mm(x, y), mm(x + 2.5 * s, y + 0.8)])
        d.finish(color=PRETO, fill=PRETO, width=0.1, closePath=True)
    texto((x0 + x1) / 2 - len(t) * 0.8, y - 1.2, t)


def cota_v(y0, y1, x, t, ref_x):
    for y in (y0, y1):
        linha(ref_x, y, x + 1.5, y, 0.18)
    linha(x, y0, x, y1, 0.18)
    for y, s in ((y0, 1), (y1, -1)):
        d.draw_polyline([mm(x - 0.8, y + 2.5 * s), mm(x, y), mm(x + 0.8, y + 2.5 * s)])
        d.finish(color=PRETO, fill=PRETO, width=0.1, closePath=True)
    texto(x - 1.2, (y0 + y1) / 2 + len(t) * 0.8, t, rot=90)


# moldura e carimbo
d.draw_rect(pymupdf.Rect(10 * MM, 10 * MM, 287 * MM, 200 * MM))
d.finish(color=PRETO, width=0.5 * MM)
d.draw_rect(pymupdf.Rect(187 * MM, 170 * MM, 287 * MM, 200 * MM))
d.finish(color=PRETO, width=0.35 * MM)
for y in (178, 186, 193):
    linha(187, y, 287, y, 0.2)
linha(237, 186, 237, 200, 0.2)
texto(190, 176, "DESENHO FICTÍCIO PARA DEMONSTRAÇÃO", 2.6, AZUL)
texto(190, 183.5, "PLACA DE FIXAÇÃO  ·  PEÇA EXEMPLO", 3.4)
texto(190, 191, "Material: aço SAE 1020  ·  esp. 6 mm", 2.6)
texto(190, 198, "Escala 1:1  ·  mm", 2.6)
texto(240, 198, "Tolerância geral ±0,2", 2.6)

# vista de frente da placa: 120 x 70, cantos R5, 4 furos Ø8, furo central Ø20, rasgo 30 x 10
x0, y0, L, A = 60, 55, 120, 70
d.draw_rect(pymupdf.Rect(mm(x0, y0), mm(x0 + L, y0 + A)), radius=5 / 70)
d.finish(color=PRETO, width=0.5 * MM)
for fx, fy in ((x0 + 15, y0 + 15), (x0 + L - 15, y0 + 15), (x0 + 15, y0 + A - 15), (x0 + L - 15, y0 + A - 15)):
    d.draw_circle(mm(fx, fy), 4 * MM)
    d.finish(color=PRETO, width=0.4 * MM)
    linha(fx - 6, fy, fx + 6, fy, 0.15, AZUL, True)
    linha(fx, fy - 6, fx, fy + 6, 0.15, AZUL, True)
cx, cy = x0 + L / 2, y0 + A / 2
d.draw_circle(mm(cx, cy), 10 * MM)
d.finish(color=PRETO, width=0.5 * MM)
linha(cx - 14, cy, cx + 14, cy, 0.15, AZUL, True)
linha(cx, cy - 14, cx, cy + 14, 0.15, AZUL, True)
d.draw_rect(pymupdf.Rect(mm(cx - 15, y0 + A - 13), mm(cx + 15, y0 + A - 3)), radius=0.5)
d.finish(color=PRETO, width=0.4 * MM)

# cotas
cota_h(x0, x0 + L, y0 - 14, "120 ±0,2", y0)
cota_h(x0, x0 + 15, y0 - 5, "15", y0 + 15)
cota_v(y0, y0 + A, x0 - 17, "70 ±0,2", x0)
cota_v(y0, y0 + 15, x0 - 6, "15", x0 + 15)
linha(cx + 15, y0 + A - 8, cx + 30, y0 + A + 7, 0.18)  # rasgo indicado por nota, com espaço livre em volta
texto(cx + 30.5, y0 + A + 7.5, "Rasgo 30 +0,1/-0 x 10", 3.2)
linha(cx + 7, cy - 7, cx + 22, cy - 22, 0.18)
texto(cx + 22.5, cy - 22.5, "Ø20 H7", 3.2)
linha(x0 + L - 15 + 3, y0 + 15 - 3, x0 + L + 8, y0 - 2, 0.18)
texto(x0 + L + 8.5, y0 - 2.5, "4x Ø8 ±0,1", 3.2)
linha(x0 + L - 1.5, y0 + A - 1.5, x0 + L + 8, y0 + A + 6, 0.18)
texto(x0 + L + 8.5, y0 + A + 6.5, "R5 (4x)", 3.2)
texto(cx - 40, y0 + A + 24, "Rugosidade Ra 3,2 máx.", 3.0)

# vista lateral (espessura)
lx = 215
d.draw_rect(pymupdf.Rect(mm(lx, y0), mm(lx + 6, y0 + A)))
d.finish(color=PRETO, width=0.5 * MM)
cota_h(lx, lx + 6, y0 - 6, "6 ±0,1", y0)
texto(20, 20, "Baloneamento · exemplo", 3.0, AZUL)

d.commit()
saida = Path(__file__).with_name("placa-exemplo.pdf")
doc.save(saida, garbage=3, deflate=True)
print(saida)
