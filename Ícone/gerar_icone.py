r"""Gera o logo e os ícones do Baloneamento a partir da imagem feita no Gemini.

logo_ia_final.png (1024 px: imagem feita no Google Gemini, com o B reposicionado acima da cota)
  → logo.png (círculo branco recortado, fundo transparente), baloneamento.ico (16 a 256 px),
    imagens do assistente do instalador (..\Instalador\assistente_*.bmp) e a prévia.
Uso: python gerar_icone.py
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw

PASTA = Path(__file__).parent
sys.path.insert(0, str(PASTA.parent))

# recorte do círculo branco (centro 512, raio 287 na imagem do Gemini) com filete azul-claro na borda
im = Image.open(PASTA / "logo_ia_final.png").convert("RGB")
c, R = 512, 287
recorte = im.crop((c - R, c - R, c + R, c + R)).resize((1024, 1024), Image.LANCZOS)
m = Image.new("L", (4096, 4096), 0)
ImageDraw.Draw(m).ellipse((8, 8, 4088, 4088), fill=255)
logo = recorte.convert("RGBA")
logo.putalpha(m.resize((1024, 1024), Image.LANCZOS))
borda = Image.new("RGBA", (4096, 4096), (0, 0, 0, 0))
ImageDraw.Draw(borda).ellipse((14, 14, 4082, 4082), outline=(196, 213, 239, 255), width=22)
Image.alpha_composite(logo, borda.resize((1024, 1024), Image.LANCZOS)).save(PASTA / "logo.png")

from PySide6.QtCore import QRectF, Qt  # noqa: E402
from PySide6.QtGui import QColor, QFont, QImage, QLinearGradient, QPainter  # noqa: E402
from PySide6.QtWidgets import QApplication  # noqa: E402

app = QApplication([])
import baloneamento as b  # noqa: E402

b.salvar_icone(PASTA / "baloneamento.ico", PASTA / "baloneamento.png")

instalador = PASTA.parent / "Instalador"
for escala in (1, 2):  # 100 % e 200 %
    w, h = 164 * escala, 314 * escala
    img = QImage(w, h, QImage.Format_RGB32)
    p = QPainter(img)
    p.setRenderHint(QPainter.Antialiasing)
    g = QLinearGradient(0, 0, w, h)
    g.setColorAt(0, QColor("#0b1a33"))
    g.setColorAt(1, QColor("#150d34"))
    p.fillRect(0, 0, w, h, g)
    s = 120 * escala
    p.save()
    p.translate((w - s) / 2, 52 * escala)
    b.desenhar_marca(p, s)
    p.restore()
    f = QFont("Segoe UI")
    f.setWeight(QFont.Black)
    f.setPixelSize(15 * escala)
    f.setLetterSpacing(QFont.AbsoluteSpacing, 1.5 * escala)
    p.setFont(f)
    p.setPen(QColor("#ffffff"))
    p.drawText(QRectF(0, 192 * escala, w, 24 * escala), Qt.AlignCenter, "BALONEAMENTO")
    f2 = QFont("Segoe UI")
    f2.setPixelSize(10 * escala)
    p.setFont(f2)
    p.setPen(QColor("#7fd8ff"))
    p.drawText(QRectF(10 * escala, 218 * escala, w - 20 * escala, 40 * escala), Qt.AlignHCenter | Qt.TextWordWrap,
               "Numeração de cotas em desenhos técnicos")
    p.end()
    img.save(str(instalador / f"assistente_grande{'' if escala == 1 else '_2x'}.bmp"))
    s = 58 * escala
    img = QImage(s, s, QImage.Format_RGB32)
    img.fill(QColor("#ffffff"))
    p = QPainter(img)
    b.desenhar_marca(p, s)
    p.end()
    img.save(str(instalador / f"assistente_pequeno{'' if escala == 1 else '_2x'}.bmp"))

# prévia: grande + tamanhos reais em fundo claro e escuro
prev = QImage(1180, 520, QImage.Format_RGB32)
prev.fill(QColor("#2a2f3a"))
p = QPainter(prev)
p.setRenderHint(QPainter.Antialiasing)
p.save()
p.translate(20, 20)
b.desenhar_marca(p, 480)
p.restore()
for k, cor in enumerate(("#ffffff", "#1f1f1f")):
    y0 = 20 + k * 250
    p.fillRect(520, y0, 640, 230, QColor(cor))
    x = 540
    for s in (128, 64, 48, 32, 24, 16):
        p.save()
        p.translate(x, y0 + 50 + (128 - s) / 2)
        b.desenhar_marca(p, s)
        p.restore()
        x += s + 18
p.end()
prev.save(str(PASTA / "logo novo (B em cima).png"))
print("ok")
