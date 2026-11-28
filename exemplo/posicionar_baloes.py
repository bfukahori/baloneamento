"""Procura a posição de cada balão do desenho de exemplo e grava exemplo/posicoes.json.

Para cada cota testa centenas de lugares em volta e fica com o de seta mais curta que passa em todas as regras:
a seta não cruza nem raspa traço do desenho, texto, outra seta ou outro balão; o balão não encosta em nada e
fica fora da peça, do carimbo, da tabela de revisão e das notas.
Uso: python posicionar_baloes.py
"""
import json
import math
from pathlib import Path

import numpy as np
import pymupdf

AQUI = Path(__file__).parent
MM = 72 / 25.4
R = 3.5 * MM  # raio do balão (diâmetro padrão 7 mm)
FOLGA = 0.8 * MM  # a ponta encosta nesta distância do texto da cota
# (texto da cota, ordem de leitura); o 5º é a característica crítica (hexágono)
ALVOS = ["Ø72", "4x Ø9 ±0,1 EQ", "Ø0,1 M", "Ø96 ±0,2", "Ø30 H7", "Ø50 h7", "26 ±0,2", "12 ±0,1", "1x45°", "Ra 1,6"]
# zonas proibidas para o centro do balão, em mm: carimbo, revisão, notas e as duas vistas
PROIBIDO = [(170, 158, 288, 201), (205, 9, 288, 26), (20, 160, 100, 192)]
VISTA = (78, 98, 48)  # círculo externo da vista de frente
CORTE = [(190, 50, 202, 146), (202, 73, 216, 123)]  # material do corte A-A (aba e cubo)

pag = pymupdf.open(AQUI / "placa-exemplo.pdf")[0]
segs = []
for d in pag.get_drawings():
    for it in d["items"]:
        if it[0] == "l":
            segs.append((it[1], it[2]))
        elif it[0] == "re":
            c = [it[1].tl, it[1].tr, it[1].br, it[1].bl]
            segs += [(c[i], c[(i + 1) % 4]) for i in range(4)]
        elif it[0] == "qu":
            c = [it[1].ul, it[1].ur, it[1].lr, it[1].ll]
            segs += [(c[i], c[(i + 1) % 4]) for i in range(4)]
        elif it[0] == "c":
            p0, p1, p2, p3 = it[1:5]
            pts = [pymupdf.Point((1 - t) ** 3 * p0.x + 3 * (1 - t) ** 2 * t * p1.x + 3 * (1 - t) * t * t * p2.x + t ** 3 * p3.x,
                                 (1 - t) ** 3 * p0.y + 3 * (1 - t) ** 2 * t * p1.y + 3 * (1 - t) * t * t * p2.y + t ** 3 * p3.y)
                   for t in (k / 8 for k in range(9))]
            segs += list(zip(pts, pts[1:]))
textos = [pymupdf.Rect(w[:4]) for w in pag.get_text("words")]
SA = np.array([(a.x, a.y) for a, _ in segs])
SB = np.array([(b.x, b.y) for _, b in segs])


def cruza_tracos(a, b):
    """True se o segmento a-b cruza algum traço do desenho."""
    a, b = np.array(a), np.array(b)

    def o(p, q, r):
        return (q[..., 0] - p[..., 0]) * (r[..., 1] - p[..., 1]) - (q[..., 1] - p[..., 1]) * (r[..., 0] - p[..., 0])
    return bool(np.any((o(a, b, SA) * o(a, b, SB) < 0) & (o(SA, SB, a) * o(SA, SB, b) < 0)))


def dist_tracos(pts):
    """Menor distância de cada ponto (m, 2) até os traços do desenho."""
    pts = np.asarray(pts)[:, None, :]
    ab = SB - SA
    t = np.clip(((pts - SA) * ab).sum(-1) / np.maximum((ab ** 2).sum(-1), 1e-9), 0, 1)
    return np.hypot(*(pts - (SA + ab * t[..., None])).transpose(2, 0, 1)).min(axis=1)


def cruza(a, b, c, d):
    def o(p, q, r):
        return (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
    return o(a, b, c) * o(a, b, d) < 0 and o(c, d, a) * o(c, d, b) < 0


def dist_seg(p, a, b):
    ab = b - a
    t = max(0, min(1, ((p - a).x * ab.x + (p - a).y * ab.y) / max(ab.x ** 2 + ab.y ** 2, 1e-9)))
    q = a + ab * t
    return math.hypot(p.x - q.x, p.y - q.y)


def lados(r, f=0.0):
    r = pymupdf.Rect(r.x0 - f, r.y0 - f, r.x1 + f, r.y1 + f)
    return [(r.tl, r.tr), (r.tr, r.br), (r.br, r.bl), (r.bl, r.tl)]


def problema(c, tip, alvo, feitos):
    """Primeiro motivo que reprova o balão em c com a ponta em tip; None se está tudo limpo."""
    x, y = c.x / MM, c.y / MM
    if not (15 + 5 < x < 287 - 5 and 10 + 5 < y < 200 - 5):
        return "fora da margem"
    if any(x0 < x < x1 and y0 < y < y1 for x0, y0, x1, y1 in PROIBIDO):
        return "zona proibida"
    if math.hypot(x - VISTA[0], y - VISTA[1]) < VISTA[2] + 4.5 or any(x0 - 4 < x < x1 + 4 and y0 - 4 < y < y1 + 4 for x0, y0, x1, y1 in CORTE):
        return "em cima da peça"
    u = (tip - c) * (1 / max(abs(tip - c), 1e-9))
    ini = c + u * R
    comp = abs(tip - ini)
    amostras = [ini + (tip - ini) * (k / 20) for k in range(21) if abs(ini + (tip - ini) * (k / 20) - tip) > 1.5 * MM]
    if cruza_tracos((ini.x, ini.y), (tip.x, tip.y)):
        return "seta cruza traço"
    if dist_tracos([(c.x, c.y)])[0] < R + 1.2 * MM:
        return "balão encosta em traço"
    if amostras and dist_tracos([(q.x, q.y) for q in amostras]).min() < 0.7 * MM:
        return "seta raspa traço"
    for r in textos:
        if r.intersects(alvo):
            continue
        if any(cruza(ini, tip, a, b) for a, b in lados(r, 1)):
            return "seta passa no texto"
        if abs(c.x - (r.x0 + r.x1) / 2) < R + r.width / 2 + MM and abs(c.y - (r.y0 + r.y1) / 2) < R + r.height / 2 + MM:
            return "balão em cima de texto"
    for c2, ini2, tip2 in feitos:
        if abs(c - c2) < 2 * R + 2.5 * MM:
            return "encosta em outro balão"
        if cruza(ini, tip, ini2, tip2) or dist_seg(c2, ini, tip) < R + MM or dist_seg(c, ini2, tip2) < R + MM:
            return "cruza outro balão"
    return None if comp > 3 * MM else "seta curta demais"


def candidatos(nome, feitos):
    """Lugares limpos para o balão da cota, do melhor para o pior: (nota, centro, ponta)."""
    alvo = min(pag.search_for(nome), key=lambda r: r.width * r.height)
    caixa = pymupdf.Rect(alvo.x0 - FOLGA, alvo.y0 - FOLGA, alvo.x1 + FOLGA, alvo.y1 + FOLGA)
    meio = (caixa.tl + caixa.br) * 0.5
    bons = []
    for ang in range(0, 360, 5):
        for k in range(16):
            dist = (5 + 1.5 * k) * MM  # distância da caixa da cota até o centro do balão
            ux, uy = math.cos(math.radians(ang)), -math.sin(math.radians(ang))
            alcance = abs(caixa.width / 2 * ux) + abs(caixa.height / 2 * uy)
            c = meio + pymupdf.Point(ux, uy) * (alcance + dist)
            tip = pymupdf.Point(min(max(c.x, caixa.x0), caixa.x1), min(max(c.y, caixa.y0), caixa.y1))
            if problema(c, tip, alvo, [f for f in feitos if f]):
                continue
            # seta de uns 8 mm e balão longe dos outros
            nota = abs(abs(c - tip) / MM - 3.5 - 8) + 0.3 * sum(max(0, 20 - abs(c - f[0]) / MM) for f in feitos if f)
            bons.append((nota, c, tip))
    return sorted(bons, key=lambda b: b[0])


# as cotas mais apertadas escolhem lugar primeiro; a numeração segue a ordem de leitura de ALVOS
ordem = sorted(range(len(ALVOS)), key=lambda i: len(candidatos(ALVOS[i], [])))


def arruma(k, feitos):
    """Põe as cotas de ordem[k:] tentando os melhores lugares de cada uma; volta atrás se alguma ficar sem lugar."""
    if k == len(ordem):
        return feitos
    i = ordem[k]
    vistos, opcoes = set(), []
    for cand in candidatos(ALVOS[i], feitos):  # os melhores, um por região de 6 mm, para variar de verdade
        celula = (round(cand[1].x / MM / 6), round(cand[1].y / MM / 6))
        if celula not in vistos:
            vistos.add(celula)
            opcoes.append(cand)
    for _, c, tip in opcoes[:8]:
        u = (tip - c) * (1 / abs(tip - c))
        novo = list(feitos)
        novo[i] = (c, c + u * R, tip)
        pronto = arruma(k + 1, novo)
        if pronto:
            return pronto
    return None


feitos = arruma(0, [None] * len(ALVOS))
if not feitos:
    raise SystemExit("não achei um arranjo limpo para todos os balões")
saida = []
for n, (nome, (c, _, tip)) in enumerate(zip(ALVOS, feitos), 1):
    saida.append([round(c.x, 2), round(c.y, 2), round(tip.x, 2), round(tip.y, 2)])
    print(f"{n:2d} {nome:15s} balão em ({c.x / MM:5.1f}, {c.y / MM:5.1f}) mm, seta {abs(tip - c) / MM - 3.5:4.1f} mm")
(AQUI / "posicoes.json").write_text(json.dumps(saida))
