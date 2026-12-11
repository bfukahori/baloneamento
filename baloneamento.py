r"""Mapeamento: baloneamento de desenhos técnicos — abre PDF, DWG, DXF ou imagem e numera as cotas com balões.

1º clique: põe o balão com o próximo número. A seta fica presa na ponta do mouse.
2º clique: fixa a ponta da seta na cota. O número seguinte já fica pronto.
Cada balão pode ter estilo próprio (aba Estilo: nos selecionados ou, sem seleção, em todos);
as opções mostram a prévia de como o balão fica com cada mudança.
Tabela de cotas: lê o texto da cota quando o PDF tem texto, calcula mín/máx e exporta para Excel.
O projeto é salvo sozinho em Projetos\ (reabrir o mesmo desenho continua de onde parou).
Salvar como (Ctrl+S): PDF, JPEG, PNG, TIFF, WebP, BMP, SVG, DWG, DXF ou lista de cotas em Excel. Imprimir: Ctrl+P.
Tema claro ou escuro; a janela se ajusta ao tamanho da tela. F1 mostra os atalhos.
Uso: python baloneamento.py [arquivo]
"""
import ctypes
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

import pymupdf
from PySide6.QtCore import QEvent, QEventLoop, QLibraryInfo, QDate, QDateTime, QLocale, QPointF, QProcess, QRectF, QSettings, QSize, Qt, QTimer, QTranslator, QUrl
from PySide6.QtGui import (
    QAction, QBrush, QColor, QCursor, QDesktopServices, QFont, QFontMetricsF, QGuiApplication, QIcon, QImage, QKeySequence,
    QLinearGradient, QPageLayout,
    QPainter, QPainterPath, QPalette, QPen, QPixmap, QPolygonF,
)
from PySide6.QtWidgets import (
    QAbstractItemView, QApplication, QButtonGroup, QCheckBox, QColorDialog, QComboBox, QDialog, QDockWidget, QDoubleSpinBox,
    QFileDialog, QFrame, QGraphicsItem, QGraphicsScene, QGraphicsView, QGridLayout, QHBoxLayout, QHeaderView,
    QInputDialog, QLabel, QLineEdit, QListWidget, QListWidgetItem, QMainWindow, QMenu, QMessageBox, QProgressBar, QPushButton, QRadioButton,
    QScrollArea, QSizePolicy, QSlider, QSpinBox, QStackedWidget, QStyledItemDelegate, QTableWidget, QTableWidgetItem,
    QTextBrowser, QToolButton, QVBoxLayout, QWidget,
)

import assinatura
import motor
from motor import *  # noqa: F403 — o motor sem janela é a base do programa

REPOSITORIO = "bfukahori/baloneamento"
PASTA = Path(sys.executable).parent if getattr(sys, "frozen", False) else Path(__file__).parent  # no .exe: a pasta do .exe
# arquivos que vão junto (idiomas, logo): no Windows ficam ao lado do .exe; no Mac e no Linux, dentro do pacote
RECURSOS = Path(getattr(sys, "_MEIPASS", PASTA)) if (Path(getattr(sys, "_MEIPASS", PASTA)) / "idiomas").exists() else PASTA
motor.PASTA_IDIOMAS[0] = RECURSOS / "idiomas"
if getattr(sys, "frozen", False) and sys.platform != "win32":  # o aplicativo do Mac/Linux não é gravável: dados na pasta do usuário
    DADOS = Path.home() / ("Library/Application Support/Mapeamento" if sys.platform == "darwin" else ".local/share/mapeamento")
    PROJETOS, SAIDA = DADOS / "Projetos", Path.home() / "Mapeamento"
else:
    PROJETOS = PASTA / "Projetos"
    SAIDA = PASTA / "Baloneados"  # pasta padrão do Salvar como (não grava na pasta do cliente sem você escolher)
# DWG: usa o CADCraft se estiver instalado (mais completo); senão, o LibreDWG que vai junto na pasta LibreDWG
CADCRAFT = next((c for c in (PASTA / "CADCraft" / "cadcraft-cli.exe", Path(r"C:\Program Files\CADCraft\cadcraft-cli.exe")) if c.exists()),
                Path(r"C:\Program Files\CADCraft\cadcraft-cli.exe"))
LIBREDWG = PASTA / "LibreDWG"
PIXELS_MAX = 5000  # maior lado da imagem da folha na tela
CORES_RAPIDAS = [("Vermelho", "#d00000"), ("Azul", "#0050ff"), ("Azul-escuro", "#00007f"), ("Preto", "#000000"),
                 ("Verde", "#008a3e"), ("Laranja", "#ff7a00"), ("Magenta", "#c0007a"), ("Branco", "#ffffff"), ("Amarelo", "#ffe14d")]

# ---------------------------------------------------------------- idiomas
# O programa é escrito em português; cada idioma é um arquivo idiomas/xx.json {"texto em português": "tradução"}.
# Formas, pontas, tipos etc. ficam gravados em português nos projetos e só são traduzidos na hora de mostrar.

LOCAL_QT = {"pt": "pt_BR", "zh": "zh_CN"}  # nome do idioma para o Qt (botões padrão, datas, vírgula decimal)




def local():
    return QLocale(LOCAL_QT.get(IDIOMA[0], IDIOMA[0]))


def idioma_do_sistema():
    codigo = QLocale.system().name().split("_")[0]
    return codigo if codigo in IDIOMAS else "en"




# opções da janela Configurações (o tipo do padrão é o tipo guardado)
PADROES = {"formato_padrao": "pdf", "dpi_padrao": 300, "qualidade_padrao": 92, "lembrar_pasta": True, "numero_inicial": 1,
           "ler_cota": True, "raio_cota": 7.0, "tipo_padrao": "Dimensional", "medicoes": 5, "casas": 0, "separador": "auto",
           "navegador_ctrl": True, "qtd_recentes": 10, "confirmar_excluir": False,
           "zona_nome": "", "zona_id": "numero", "zona_sep": ".", "zona_cor": "#0a6cff", "zona_linha": "Tracejada",
           "zona_espessura": 0.25, "zona_pos": "dentro_esq", "zona_etiqueta": "faixa", "zona_texto": 3.2, "zona_nos_arquivos": True,
           "atualizar_auto": True, "dicas": True}

# ---------------------------------------------------------------- temas

TEMAS = {
    "escuro": {"fundo": "#1b1c1e", "painel": "#222326", "cartao": "#26272a", "borda": "#2e3034", "texto": "#d9d9d6",
               "apagado": "#8d8e8a", "fraco": "#66676a", "destaque": "#4c8dff", "ativo": "#2c3a52", "ativo_texto": "#cfe0ff",
               "sobre": "#0b1220", "campo": "#161719", "campo_borda": "#3a3c40", "botao": "#2a2b2e", "botao_borda": "#3a3c40",
               "menu": "#222326", "area": "#141516", "folha_borda": "#3a3c40", "icone": "#c4c5c1", "icone_on": "#ffffff",
               "icone_off": "#4a4b4e", "titulo": "#f2f2ef", "alerta": "#ff6b6b", "nota": "#e0a44a", "editar": "#e0a44a",
               "barra": "#3a3c40"},
    "claro": {"fundo": "#f5f5f3", "painel": "#fbfbfa", "cartao": "#ffffff", "borda": "#dcdcd8", "texto": "#1f2023",
              "apagado": "#64666b", "fraco": "#9a9b9f", "destaque": "#2563eb", "ativo": "#e3ebfc", "ativo_texto": "#1a3f9e",
              "sobre": "#ffffff", "campo": "#ffffff", "campo_borda": "#cfcfcb", "botao": "#ffffff", "botao_borda": "#cfcfcb",
              "menu": "#ffffff", "area": "#e6e6e3", "folha_borda": "#c8c8c4", "icone": "#3a3c40", "icone_on": "#2563eb",
              "icone_off": "#b8b9bc", "titulo": "#141518", "alerta": "#c62828", "nota": "#a35a00", "editar": "#a35a00",
              "barra": "#cfcfcb"},
}
T = dict(TEMAS["escuro"])  # tema em uso


_FONTE = {}


def fonte_ui():
    """Fonte da interface: Segoe UI no Windows; no Mac e no Linux, a primeira parecida que existir."""
    if "nome" not in _FONTE:
        from PySide6.QtGui import QFontDatabase
        tem = set(QFontDatabase.families())
        _FONTE["nome"] = next((f for f in ("Segoe UI", "SF Pro Text", "Helvetica Neue", "Noto Sans", "Ubuntu", "Cantarell",
                                           "DejaVu Sans") if f in tem), QApplication.font().family())
    return _FONTE["nome"]


def alfa(cor, a):
    r, g, b = (int(cor[i:i + 2], 16) for i in (1, 3, 5))
    return f"rgba({r},{g},{b},{a})"


def setinhas(t):
    """Desenha as setinhas dos campos (▲ ▼) e o ✓ das caixas na cor do tema e devolve os caminhos para o estilo."""
    pasta = Path(tempfile.gettempdir()) / "baloneamento_setas"
    pasta.mkdir(exist_ok=True)
    caminhos = {}
    for nome, pontos, cor in (("cima", [(1, 7), (5, 2.5), (9, 7)], t["apagado"]), ("baixo", [(1, 3), (5, 7.5), (9, 3)], t["apagado"]),
                              ("certo", [(1.8, 5.2), (4, 7.4), (8.4, 2.8)], t["sobre"])):
        pm = QPixmap(20, 20)
        pm.fill(Qt.transparent)
        p = QPainter(pm)
        p.setRenderHint(QPainter.Antialiasing)
        p.setPen(QPen(QColor(cor), 3.2, Qt.SolidLine, Qt.RoundCap, Qt.RoundJoin))
        p.drawPolyline(QPolygonF([QPointF(x * 2, y * 2) for x, y in pontos]))
        p.end()
        arquivo = pasta / f"{nome}_{cor[1:]}.png"
        pm.save(str(arquivo))
        caminhos[nome] = arquivo.as_posix()
    return caminhos


def qss(t):
    d = t["destaque"]
    seta = setinhas(t)
    return f"""
* {{ font-family: "{fonte_ui()}"; font-size: 9.5pt; color: {t['texto']}; }}
QMainWindow, QDialog {{ background: {t['fundo']}; }}
QWidget#cabecalho {{ background: {t['fundo']}; border-bottom: 1px solid {t['borda']}; }}
QLabel#marca {{ color: {t['titulo']}; padding-right: 16px; }}
QToolButton#aba {{ background: transparent; border: none; border-bottom: 2px solid transparent; color: {t['apagado']};
    padding: 10px 12px 8px 12px; font-weight: 500; }}
QToolButton#aba:hover {{ color: {t['texto']}; }}
QToolButton#aba:checked {{ color: {t['titulo']}; border-bottom: 2px solid {d}; }}
QToolButton#topo {{ background: transparent; border: none; border-radius: 5px; padding: 4px; }}
QToolButton#topo:hover {{ background: {t['botao']}; }}
QLabel#arquivo {{ color: {t['apagado']}; padding: 0 12px; }}
QWidget#faixa, QScrollArea#rolagem, QScrollArea#rolagem > QWidget > QWidget {{ background: {t['painel']}; }}
QScrollArea#rolagem {{ border: none; border-bottom: 1px solid {t['borda']}; }}
QFrame#grupo {{ background: transparent; border: none; border-right: 1px solid {t['borda']}; border-radius: 0; }}
QLabel#tituloGrupo {{ color: {t['fraco']}; font-size: 8pt; }}
QLabel#rotulo {{ color: {t['apagado']}; }}
QLabel#previa {{ background: {t['campo']}; border: 1px solid {t['campo_borda']}; border-radius: 5px; }}
QToolButton#grande, QToolButton#pequeno {{ background: transparent; border: none; border-radius: 5px; }}
QToolButton#grande {{ padding: 3px 6px; min-width: 52px; }}
QToolButton#pequeno {{ padding: 3px 8px; text-align: left; }}
QToolButton#grande:hover, QToolButton#pequeno:hover {{ background: {t['botao']}; }}
QToolButton#grande:pressed, QToolButton#pequeno:pressed {{ background: {t['campo_borda']}; }}
QToolButton#grande:checked, QToolButton#pequeno:checked {{ background: {t['ativo']}; color: {t['ativo_texto']}; }}
QToolButton#sub {{ background: transparent; border: none; border-radius: 4px; padding: 5px 10px; color: {t['apagado']};
    text-align: left; }}
QToolButton#sub:hover {{ background: {t['botao']}; color: {t['texto']}; }}
QToolButton#sub:checked {{ background: {t['ativo']}; color: {t['ativo_texto']}; }}
QToolButton:disabled {{ color: {t['icone_off']}; }}
QToolButton::menu-indicator {{ image: none; }}
QToolButton#cor {{ border: 1px solid {t['botao_borda']}; border-radius: 4px; min-width: 40px; min-height: 18px; }}
QToolButton#cor:hover {{ border: 1px solid {d}; }}
QSpinBox, QDoubleSpinBox, QComboBox, QLineEdit {{ background: {t['campo']}; border: 1px solid {t['campo_borda']}; border-radius: 4px;
    padding: 2px 6px; min-height: 20px; selection-background-color: {alfa(d, 140)}; }}
QSpinBox:hover, QDoubleSpinBox:hover, QComboBox:hover, QLineEdit:hover {{ border: 1px solid {t['apagado']}; }}
QSpinBox:focus, QDoubleSpinBox:focus, QComboBox:focus, QLineEdit:focus {{ border: 1px solid {d}; }}
QComboBox::drop-down {{ border: none; width: 20px; }}
QComboBox::down-arrow {{ image: url({seta['baixo']}); width: 10px; height: 10px; }}
QAbstractSpinBox {{ padding-right: 2px; }}
QAbstractSpinBox::up-button, QAbstractSpinBox::down-button {{ subcontrol-origin: border; width: 18px; border: none;
    border-left: 1px solid {t['campo_borda']}; background: transparent; }}
QAbstractSpinBox::up-button {{ subcontrol-position: top right; border-top-right-radius: 4px; }}
QAbstractSpinBox::down-button {{ subcontrol-position: bottom right; border-bottom-right-radius: 4px; }}
QAbstractSpinBox::up-button:hover, QAbstractSpinBox::down-button:hover {{ background: {t['botao']}; }}
QAbstractSpinBox::up-arrow {{ image: url({seta['cima']}); width: 9px; height: 9px; }}
QAbstractSpinBox::down-arrow {{ image: url({seta['baixo']}); width: 9px; height: 9px; }}
QComboBox QAbstractItemView {{ background: {t['menu']}; border: 1px solid {t['campo_borda']}; selection-background-color: {t['ativo']};
    selection-color: {t['ativo_texto']}; outline: 0; padding: 4px; }}
QRadioButton, QCheckBox {{ spacing: 6px; }}
QRadioButton::indicator, QCheckBox::indicator {{ width: 14px; height: 14px; border: 1px solid {t['campo_borda']}; background: {t['campo']}; }}
QRadioButton::indicator {{ border-radius: 8px; }}
QCheckBox::indicator {{ border-radius: 3px; }}
QRadioButton::indicator:hover, QCheckBox::indicator:hover {{ border: 1px solid {d}; }}
QRadioButton::indicator:checked {{ border: 1px solid {d};
    background: qradialgradient(cx:0.5, cy:0.5, radius:0.5, fx:0.5, fy:0.5, stop:0 {d}, stop:0.55 {d}, stop:0.65 {t['campo']}); }}
QCheckBox::indicator:checked {{ border: 1px solid {d}; background: {d}; image: url({seta['certo']}); }}
QRadioButton:disabled {{ color: {t['icone_off']}; }}
QDockWidget {{ color: {t['apagado']}; font-weight: 600; }}
QDockWidget::title {{ background: {t['painel']}; padding: 8px 10px; border-bottom: 1px solid {t['borda']}; }}
QListWidget, QTableWidget {{ background: {t['campo']}; border: none; outline: 0; }}
QListWidget {{ padding: 4px; }}
QListWidget::item {{ padding: 6px 8px; border-radius: 4px; margin: 1px 2px; }}
QListWidget::item:hover {{ background: {t['botao']}; }}
QListWidget::item:selected {{ color: {t['ativo_texto']}; background: {t['ativo']}; }}
QTableWidget {{ gridline-color: {t['borda']}; selection-background-color: {t['ativo']}; selection-color: {t['ativo_texto']}; }}
QTableWidget::item {{ padding: 2px 6px; }}
QHeaderView::section {{ background: {t['painel']}; color: {t['apagado']}; border: none; border-right: 1px solid {t['borda']};
    border-bottom: 1px solid {t['borda']}; padding: 5px 6px; font-weight: 600; }}
QTableCornerButton::section {{ background: {t['painel']}; border: none; }}
QStatusBar {{ background: {t['fundo']}; border-top: 1px solid {t['borda']}; }}
QStatusBar::item {{ border: none; }}
QStatusBar QLabel {{ color: {t['apagado']}; padding: 0 6px; }}
QLabel#chip {{ font-weight: 600; padding: 0 6px; }}
QMenu {{ background: {t['menu']}; border: 1px solid {t['campo_borda']}; padding: 4px; }}
QMenu::item {{ padding: 5px 24px 5px 12px; border-radius: 4px; }}
QMenu::item:selected {{ background: {t['ativo']}; color: {t['ativo_texto']}; }}
QMenu::separator {{ height: 1px; background: {t['borda']}; margin: 4px 6px; }}
QScrollBar:vertical {{ background: transparent; width: 10px; margin: 0; }}
QScrollBar:horizontal {{ background: transparent; height: 10px; margin: 0; }}
QScrollBar::handle {{ background: {t['barra']}; border-radius: 5px; min-height: 30px; min-width: 30px; }}
QScrollBar::handle:hover {{ background: {t['apagado']}; }}
QScrollBar::add-line, QScrollBar::sub-line {{ width: 0; height: 0; }}
QScrollBar::add-page, QScrollBar::sub-page {{ background: transparent; }}
QPushButton {{ background: {t['botao']}; border: 1px solid {t['botao_borda']}; border-radius: 5px; padding: 6px 14px; }}
QPushButton:hover {{ border: 1px solid {t['apagado']}; }}
QPushButton#primario {{ color: {t['sobre']}; background: {d}; font-weight: 600; border: none; padding: 9px 22px; border-radius: 5px; }}
QPushButton#primario:hover {{ background: {alfa(d, 220)}; }}
QPushButton#recente {{ text-align: left; padding: 8px 14px; background: transparent; border: none; border-bottom: 1px solid {t['borda']};
    border-radius: 0; }}
QPushButton#recente:hover {{ background: {t['botao']}; }}
QToolTip {{ background: {t['menu']}; color: {t['texto']}; border: 1px solid {t['campo_borda']}; padding: 5px; }}
QSlider::groove:horizontal {{ height: 4px; background: {t['barra']}; border-radius: 2px; }}
QSlider::sub-page:horizontal {{ background: {d}; border-radius: 2px; }}
QSlider::handle:horizontal {{ background: {d}; width: 14px; margin: -6px 0; border-radius: 7px; }}
QWidget#inicio {{ background: {t['fundo']}; }}
QLabel#titulo {{ color: {t['titulo']}; font-weight: 600; }}
QLabel#subtitulo {{ color: {t['apagado']}; font-size: 11pt; }}
QLabel#dica {{ color: {t['fraco']}; }}
QLabel#tituloDlg {{ font-size: 14pt; font-weight: 600; color: {t['titulo']}; }}
QListWidget#formatos::item {{ padding: 10px 10px; margin: 3px 2px; }}
QFrame#opcoes {{ background: {t['cartao']}; border: 1px solid {t['borda']}; border-radius: 6px; }}
QLabel#nota {{ color: {t['nota']}; }}
QFrame#aguarde {{ background: {t['cartao']}; border: 1px solid {t['borda']}; border-radius: 8px; }}
QProgressBar {{ background: {t['campo']}; border: none; border-radius: 3px; max-height: 6px; }}
QProgressBar::chunk {{ border-radius: 3px; background: {d}; }}
"""


def paleta(t):
    pal = QPalette()
    for papel, cor in ((QPalette.Window, t["fundo"]), (QPalette.Base, t["campo"]), (QPalette.AlternateBase, t["painel"]),
                       (QPalette.Text, t["texto"]), (QPalette.WindowText, t["texto"]), (QPalette.ButtonText, t["texto"]),
                       (QPalette.Button, t["botao"]), (QPalette.Highlight, t["destaque"]), (QPalette.HighlightedText, t["sobre"]),
                       (QPalette.ToolTipBase, t["menu"]), (QPalette.ToolTipText, t["texto"]), (QPalette.PlaceholderText, t["fraco"])):
        pal.setColor(papel, QColor(cor))
    return pal


# ---------------------------------------------------------------- abrir arquivos (tudo vira PDF em memória)



def renderizar(pag, escala, avisar=None):
    """Imagem da folha, desenhada em faixas de até ~2 megapixels. O MuPDF segura o Python inteiro enquanto desenha;
    entre uma faixa e outra a tela volta a responder e o aviso de "Aguarde" continua andando."""
    m = pymupdf.Matrix(escala, escala)
    total = (pag.rect * m).irect
    img = QImage(total.width, total.height, QImage.Format_RGB888)
    img.fill(Qt.white)
    p = QPainter(img)
    faixas = max(1, math.ceil(total.width * total.height / 2e6))
    alt = pag.rect.height / faixas
    for k in range(faixas):
        y0 = pag.rect.y0 + k * alt
        clip = pymupdf.Rect(pag.rect.x0, max(pag.rect.y0, y0 - 1 / escala), pag.rect.x1, min(pag.rect.y1, y0 + alt + 1 / escala))
        pix = pag.get_pixmap(matrix=m, clip=clip, alpha=False)  # faixas se sobrepõem 1 px: sem fresta entre elas
        p.drawImage(pix.x - total.x0, pix.y - total.y0, QImage(pix.samples, pix.width, pix.height, pix.stride, QImage.Format_RGB888))
        if avisar:
            avisar(k + 1, faixas)
    p.end()
    return img














def pintar_zona(p, z, ez=None, px=1.0):
    """Desenha a zona com o QPainter (tela e prévia das Configurações), em pontos da folha."""
    f = QFont("Arial")
    f.setBold(True)
    f.setPixelSize(max(1, round((ez or ZONA)["texto"] * MM)))
    texto = nome_zona(z, ez)
    g = geometria_zona(z, ez, QFontMetricsF(f).horizontalAdvance(texto))
    cor = QColor(g["cor"])
    x0, y0, x1, y1 = g["rect"]
    caneta = QPen(cor, max(g["lw"], px), Qt.SolidLine, Qt.FlatCap)
    if g["tracos"]:
        caneta.setDashPattern([max(g["tracos"][0] / caneta.widthF(), 0.01), g["tracos"][1] / caneta.widthF()])
    p.setPen(caneta)
    p.setBrush(Qt.NoBrush)
    p.drawRect(QRectF(x0, y0, x1 - x0, y1 - y0))
    x, y, w, h = g["etiqueta"]
    if g["estilo"] != "texto":
        p.setPen(QPen(cor, max(g["lw"], px)))
        p.setBrush(cor if g["estilo"] == "faixa" else QColor("#ffffff"))
        p.drawRect(QRectF(x, y, w, h))
    p.setFont(f)
    p.setPen(QColor("#ffffff") if g["estilo"] == "faixa" else cor)
    p.drawText(QRectF(x, y, w, h), Qt.AlignCenter, texto)


def amostra_zona(ez, w=300, h=120):
    """Prévia da zona nas Configurações: um pedaço de folha com a zona e dois balões."""
    pm = QPixmap(w * 2, h * 2)
    pm.setDevicePixelRatio(2)
    pm.fill(QColor("#ffffff"))
    p = QPainter(pm)
    p.setRenderHint(QPainter.Antialiasing)
    k = 1.6  # pontos da folha → pixels da prévia
    p.scale(k, k)
    z = {"n": 1, "rect": [22, 24, w / k - 22, h / k - 12]}
    pintar_zona(p, z, ez, 1 / k)
    est = dict(ESTILO_PADRAO)
    sep = ez["sep"]
    for i, (cx, cy) in enumerate(((70, 50), (130, 52)), 1):
        pintar_balao(p, {"n": f"{id_zona(1, ez)}{sep}{i}", "x": cx, "y": cy, "px": cx + 14, "py": cy + 12}, est, 1 / k)
    p.end()
    return pm




def disponivel(f):
    """(pode, motivo): se esta máquina consegue gravar o formato."""
    tipo = FORMATOS[f][3]
    if f == "dwg" and not CADCRAFT.exists():  # o LibreDWG abre DWG, mas ainda não grava DWG direito
        return False, tr("salvar em DWG precisa do CADCraft; sem ele, use DXF (o AutoCAD abre)")
    if tipo == "imagem":
        from PySide6.QtGui import QImageWriter
        nome = {"jpg": "jpeg", "tif": "tiff"}.get(f, f).encode()
        if nome not in {bytes(x) for x in QImageWriter.supportedImageFormats()}:
            return False, tr("esta máquina não grava esse tipo de imagem")
    try:
        if tipo == "cad":
            import ezdxf  # noqa: F401
        if tipo == "lista":
            import openpyxl  # noqa: F401
    except ImportError:
        return False, tr("falta um componente do programa para esse formato")
    return True, ""


LIMITE_CONVERSAO = 300  # segundos; conversor que passa disso é encerrado, em vez de travar o programa


def rodar(cmd, nome, **kw):
    try:
        return subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=LIMITE_CONVERSAO,
                              creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), **kw)
    except subprocess.TimeoutExpired:
        raise RuntimeError(tr("{nome} passou de {minutos} minutos e foi interrompido.", nome=nome, minutos=LIMITE_CONVERSAO // 60)) from None


def cad(*args):
    r = rodar([str(CADCRAFT), *map(str, args)], "CADCraft")
    if r.returncode:
        raise RuntimeError("CADCraft:\n" + r.stdout + r.stderr)


def dwg2dxf():
    """O conversor do LibreDWG: o que vai junto na pasta LibreDWG (Windows) ou o instalado no sistema (Mac/Linux)."""
    junto = LIBREDWG / ("dwg2dxf.exe" if sys.platform == "win32" else "dwg2dxf")
    return junto if junto.exists() else shutil.which("dwg2dxf")


def libredwg(origem, destino):
    programa = Path(dwg2dxf())
    r = rodar([str(programa), "-y", "-o", str(destino), str(origem)], "LibreDWG", cwd=str(programa.parent))
    if r.returncode or not Path(destino).exists() or Path(destino).stat().st_size == 0:
        raise RuntimeError(tr("LibreDWG não conseguiu converter:") + "\n" + (r.stderr or r.stdout)[-1500:])


def conversor_dwg():
    """Quem converte DWG nesta máquina: 'cadcraft', 'libredwg' ou None."""
    return "cadcraft" if CADCRAFT.exists() else "libredwg" if dwg2dxf() else None


def converter_dwg(origem, destino):
    quem = conversor_dwg()
    if quem == "cadcraft":
        cad("convert", origem, destino)
    elif quem == "libredwg":
        libredwg(origem, destino)
    elif sys.platform == "win32":
        raise RuntimeError(tr("Para abrir DWG falta o conversor (pasta LibreDWG ao lado do programa ou o CADCraft).\n"
                              "PDF, DXF e imagens funcionam sem ele."))
    else:
        raise RuntimeError(tr("Para abrir DWG, instale o LibreDWG (programa dwg2dxf). PDF, DXF e imagens funcionam sem ele."))


motor.CONVERSOR_DWG[0] = converter_dwg


def dxf_para_dwg(origem, destino):
    if not CADCRAFT.exists():  # o dxf2dwg do LibreDWG 0.13.3 gera DWG vazio para outros programas: não usar
        raise RuntimeError(tr("Salvar em DWG precisa do CADCraft. Sem ele, salve em DXF (o AutoCAD abre normalmente)."))
    cad("convert", origem, destino)


# ---------------------------------------------------------------- cota: limites a partir do texto









# ---------------------------------------------------------------- estilo e geometria do balão (a mesma na tela e no arquivo)





















# ---------------------------------------------------------------- saída em CAD (DWG/DXF)













# ---------------------------------------------------------------- desenho do balão (tela e prévias)

FONTE = {}


def fonte_numero():
    if not FONTE:  # criada no 1º uso: precisa da QApplication já aberta
        f = QFont("Arial")
        f.setBold(True)
        f.setPixelSize(100)
        FONTE.update(fonte=f, metrica=QFontMetricsF(f))
    return FONTE["fonte"], FONTE["metrica"]


def forma_qt(p, g, extra=0.0):
    (cx, cy), r = g["c"], g["r"]
    if g["pts"]:
        fator = 1 + extra / r
        p.drawPolygon(QPolygonF([QPointF(cx + (x - cx) * fator, cy + (y - cy) * fator) for x, y in g["pts"]]))
    else:
        p.drawEllipse(QPointF(cx, cy), r + extra, r + extra)


def pintar_balao(p, d, est, px=1.0, selecionado=False):
    """Desenha um balão com o QPainter em coordenadas de pontos do PDF. px = tamanho de 1 pixel da tela nessas coordenadas."""
    g = geometria(d, est)
    cor = QColor(est["cor"])
    p.setRenderHint(QPainter.Antialiasing)
    if selecionado:  # brilho de seleção
        for largura, a in ((9, 35), (5, 70), (2, 200)):
            c = QColor(T["destaque"])
            c.setAlpha(a)
            p.setPen(QPen(c, largura * px))
            p.setBrush(Qt.NoBrush)
            forma_qt(p, g, 3 * px)
    caneta = QPen(cor, g["lw"], Qt.SolidLine, Qt.RoundCap, Qt.RoundJoin)
    if g["linha"]:
        linha = QPen(caneta)
        t = tracos(est)
        if t:
            linha.setDashPattern([max(t[0] / g["lw"], 0.01), t[1] / g["lw"]])
        p.setPen(linha)
        p.drawLine(QPointF(*g["linha"][0]), QPointF(*g["linha"][1]))
    if g["ponta"]:
        tipo, v = g["ponta"]
        if tipo == "aberta":
            p.setPen(caneta)
            p.setBrush(Qt.NoBrush)
            p.drawPolyline(QPolygonF([QPointF(*a) for a in v]))
        else:
            p.setPen(Qt.NoPen)
            p.setBrush(cor)
            if tipo == "tri":
                p.drawPolygon(QPolygonF([QPointF(*a) for a in v]))
            else:
                p.drawEllipse(QPointF(v[0], v[1]), v[2], v[2])
    p.setPen(QPen(cor, g["lw_balao"], Qt.SolidLine, Qt.RoundCap, Qt.RoundJoin))
    p.setBrush(QColor(est["cor_fundo"]) if est["preenchido"] else Qt.NoBrush)
    forma_qt(p, g)
    fonte, metrica = fonte_numero()
    (cx, cy), k = g["c"], g["fs"] / 100
    p.save()
    p.translate(cx - metrica.horizontalAdvance(g["texto"]) * k / 2, cy + metrica.capHeight() * k / 2)
    p.scale(k, k)
    letras = QPainterPath()
    letras.addText(0, 0, fonte, g["texto"])
    p.fillPath(letras, QColor(est["cor_numero"]))
    p.restore()
    if selecionado and d.get("px") is not None:
        p.setPen(QPen(QColor(T["destaque"]), 1.5 * px))
        c = QColor(T["destaque"])
        c.setAlpha(60)
        p.setBrush(c)
        p.drawEllipse(QPointF(d["px"], d["py"]), 4 * px, 4 * px)


def amostra(est, w=54, h=30, numero="1", papel=False, foco="balao"):
    """Miniatura de um balão com o estilo dado (para as opções e a prévia). foco="ponta" amplia a ponta da seta."""
    pm = QPixmap(w * 2, h * 2)
    pm.setDevicePixelRatio(2)
    pm.fill(Qt.transparent)
    p = QPainter(pm)
    p.setRenderHint(QPainter.Antialiasing)
    if papel:  # "papel" atrás do balão; cinza quando o balão é branco, senão ele some
        branco = est["cor"].lower() in ("#ffffff", "#fff")
        p.setPen(QPen(QColor("#c9d3e2"), 1))
        p.setBrush(QColor("#dfe5ee" if branco else "#ffffff"))
        p.drawRoundedRect(QRectF(1.5, 1.5, w - 3, h - 3), 6, 6)
    if foco == "ponta":
        s = (h * 0.36) / (max(est["seta"], 1.0) * MM)
        p.setClipRect(QRectF(1, 1, w - 2, h - 2))
        p.translate(w - 8, h * 0.5)
        p.scale(s, s)
        pintar_balao(p, {"n": numero, "x": -w * 2 / s, "y": 0, "px": 0, "py": 0}, est, 1 / s)
        p.end()
        return pm
    r_pt = est["diametro"] * MM / 2 * (1.2 if est["forma"] == "Losango" else 1)
    s = (h * 0.40) / r_pt
    cx, cy = h * 0.5 + 2, h * 0.55
    p.translate(cx, cy)
    p.scale(s, s)
    d = {"n": numero, "x": 0, "y": 0, "px": (w - 5 - cx) / s, "py": (5 - cy) / s}
    pintar_balao(p, d, est, 1 / s)
    p.end()
    return pm


# ---------------------------------------------------------------- ícones (Segoe MDL2 + desenhados)

# código do Segoe MDL2 → ícone equivalente do Material Design Icons (Mac/Linux, sem o Segoe)
ICONES_LIVRES = {
    0xE8E5: "folder-open-outline", 0xE81C: "history", 0xE74E: "content-save-outline", 0xE792: "content-save-edit-outline",
    0xEA90: "file-pdf-box", 0xEB9F: "image-outline", 0xE8FD: "format-list-bulleted", 0xE9F9: "file-table-outline",
    0xE749: "printer-outline", 0xE8BB: "close", 0xE7A7: "undo", 0xE7A6: "redo", 0xE8CB: "sort-numeric-ascending",
    0xE710: "plus", 0xE8B3: "select-all", 0xE8E6: "selection-off", 0xE74D: "delete-outline", 0xE8AC: "pencil-outline",
    0xE72C: "refresh", 0xE8C8: "content-copy", 0xE77F: "content-paste", 0xE777: "backup-restore", 0xE762: "equal-box",
    0xE8A3: "magnify-plus-outline", 0xE71F: "magnify-minus-outline", 0xE9A6: "fit-to-page-outline", 0xE71E: "magnify",
    0xE76B: "chevron-left", 0xE76C: "chevron-right", 0xE8B4: "rotate-left", -0xE8B4: "rotate-right", 0xE80A: "map-outline",
    0xE706: "white-balance-sunny", 0xE708: "weather-night", 0xE793: "theme-light-dark", 0xE70E: "chevron-up",
    0xE70D: "chevron-down", 0xE740: "fullscreen", 0xE897: "help-circle-outline", 0xE713: "cog-outline",
    0xE711: "close-circle-outline", 0xE790: "palette-outline", 0xE7C3: "file-outline", 0xE8B9: "vector-curve",
    0xE7EF: "tune", 0xE70F: "pencil", 0xE895: "update", 0xE7A8: "vector-rectangle",
}
_SEGOE = {}


def tem_segoe():
    if "ok" not in _SEGOE:
        from PySide6.QtGui import QFontDatabase
        _SEGOE["ok"] = os.environ.get("MAPEAMENTO_ICONES") != "livres" and "Segoe MDL2 Assets" in QFontDatabase.families()
    return _SEGOE["ok"]


def glifo(codigo, cor, px=64):
    if not tem_segoe():
        import qtawesome
        pm = QPixmap(px, px)
        pm.fill(Qt.transparent)
        p = QPainter(pm)
        lado = int(px * 0.82)
        p.drawPixmap((px - lado) // 2, (px - lado) // 2,
                     qtawesome.icon("mdi6." + ICONES_LIVRES.get(codigo, "square-rounded-outline"), color=cor).pixmap(lado, lado))
        p.end()
        return pm
    pm = QPixmap(px, px)
    pm.fill(Qt.transparent)
    p = QPainter(pm)
    p.setRenderHint(QPainter.Antialiasing)
    f = QFont("Segoe MDL2 Assets")
    f.setPixelSize(int(px * 0.72))
    p.setFont(f)
    p.setPen(QColor(cor))
    if codigo < 0:  # código negativo = o mesmo ícone espelhado (o "girar" do Windows é anti-horário)
        p.translate(px, 0)
        p.scale(-1, 1)
    p.drawText(pm.rect(), Qt.AlignCenter, chr(abs(codigo)))
    p.end()
    return pm


def pixmap_balao(cor, px=64, numero="1", fundo=None):
    pm = QPixmap(px, px)
    pm.fill(Qt.transparent)
    p = QPainter(pm)
    p.setRenderHint(QPainter.Antialiasing)
    p.setPen(QPen(QColor(cor), px * 0.07, Qt.SolidLine, Qt.RoundCap))
    p.drawLine(QPointF(px * 0.5, px * 0.5), QPointF(px * 0.88, px * 0.12))
    p.setBrush(QColor(cor))
    p.drawPolygon(QPolygonF([QPointF(px * 0.92, px * 0.08), QPointF(px * 0.72, px * 0.16), QPointF(px * 0.84, px * 0.28)]))
    p.setBrush(QColor(fundo) if fundo else Qt.NoBrush)
    p.drawEllipse(QPointF(px * 0.36, px * 0.64), px * 0.27, px * 0.27)
    f = QFont(fonte_ui())
    f.setBold(True)
    f.setPixelSize(int(px * 0.3))
    p.setFont(f)
    p.drawText(QRectF(px * 0.09, px * 0.37, px * 0.54, px * 0.54), Qt.AlignCenter, numero)
    p.end()
    return pm


def icone_imagem(pm):
    """Ícone de miniatura que não ganha o tom azul quando a opção está marcada."""
    ic = QIcon()
    for modo in (QIcon.Normal, QIcon.Active, QIcon.Selected):
        ic.addPixmap(pm, modo)
    return ic


def icone(codigo):
    """Ícone nas cores do tema: normal, mouse em cima, marcado e desligado."""
    fazer = (lambda c: pixmap_balao(c)) if codigo == "balao" else (lambda c: glifo(codigo, c))
    ic = QIcon()
    ic.addPixmap(fazer(T["icone"]), QIcon.Normal, QIcon.Off)
    ic.addPixmap(fazer(T["destaque"]), QIcon.Active, QIcon.Off)
    ic.addPixmap(fazer(T["icone_on"]), QIcon.Normal, QIcon.On)
    ic.addPixmap(fazer(T["icone_on"]), QIcon.Active, QIcon.On)
    ic.addPixmap(fazer(T["icone_off"]), QIcon.Disabled, QIcon.Off)
    return ic


MARCA_AZUL, MARCA_CIANO, MARCA_ESCURO = "#0a6cff", "#00c2ff", "#0b2e6b"


LOGO_IMG = RECURSOS / "Ícone" / "logo.png"  # círculo branco recortado, fundo transparente
_LOGO = {}


def imagem_logo():
    if "img" not in _LOGO:
        img = QImage(str(LOGO_IMG)) if LOGO_IMG.exists() else QImage()
        _LOGO["img"] = None if img.isNull() else img
    return _LOGO["img"]


def desenhar_marca(p, s):
    """Marca do programa num quadrado de lado s: círculo branco, balão com o 1 e a seta apontando uma cota.
    De 32 px para cima usa a imagem do logo; menor que isso, o desenho simples (a imagem vira uma bolinha)."""
    p.setRenderHint(QPainter.Antialiasing)
    if s > 24 and imagem_logo():
        p.setRenderHint(QPainter.SmoothPixmapTransform)
        alvo = QSize(int(s * 2), int(s * 2))  # reduz em boa qualidade antes de desenhar
        p.drawImage(QRectF(0, 0, s, s), imagem_logo().scaled(alvo, Qt.KeepAspectRatio, Qt.SmoothTransformation))
        return
    # desenho simples, no mesmo arranjo do logo: balão azul com o 1 em cima, seta descendo e a cota embaixo
    borda = max(1.0, s * 0.03)
    p.setPen(QPen(QColor("#c4d5ef"), borda))
    p.setBrush(QColor("#ffffff"))
    m = s * 0.02 + borda / 2
    p.drawEllipse(QRectF(m, m, s - 2 * m, s - 2 * m))
    gradiente = QLinearGradient(QPointF(s * 0.3, s * 0.15), QPointF(s * 0.7, s * 0.65))
    gradiente.setColorAt(0, QColor(MARCA_CIANO))
    gradiente.setColorAt(1, QColor(MARCA_AZUL))
    cx, cy, r = 0.5, 0.40, 0.27
    escuro = QColor(MARCA_ESCURO)
    p.setPen(QPen(escuro, max(1.0, s * 0.05), Qt.SolidLine, Qt.FlatCap))  # cota
    p.drawLine(QPointF(s * 0.26, s * 0.85), QPointF(s * 0.74, s * 0.85))
    p.setPen(QPen(QBrush(gradiente), max(1.0, s * 0.07)))  # seta descendo do balão
    p.drawLine(QPointF(s * cx, s * (cy + r)), QPointF(s * cx, s * 0.72))
    p.setPen(Qt.NoPen)
    p.setBrush(QColor(MARCA_AZUL))
    p.drawPolygon(QPolygonF([QPointF(s * 0.5, s * 0.80), QPointF(s * 0.40, s * 0.69), QPointF(s * 0.60, s * 0.69)]))
    p.setPen(QPen(escuro, max(0.8, s * 0.03)))  # balão
    p.setBrush(QBrush(gradiente))
    p.drawEllipse(QPointF(s * cx, s * cy), s * r, s * r)
    f = QFont(fonte_ui())
    f.setWeight(QFont.Black)
    f.setPixelSize(max(6, int(s * 0.36)))
    p.setFont(f)
    p.setPen(QColor("#ffffff"))
    p.drawText(QRectF(s * (cx - r), s * (cy - r), s * 2 * r, s * 2 * r), Qt.AlignCenter, "1")


def logo(px=128):
    """Logo do programa (círculo branco)."""
    pm = QPixmap(px * 2, px * 2)
    pm.setDevicePixelRatio(2)
    pm.fill(Qt.transparent)
    p = QPainter(pm)
    p.setRenderHint(QPainter.Antialiasing)
    desenhar_marca(p, px)
    p.end()
    return pm


def icone_programa():
    """Ícone da janela, desenhado em cada tamanho (fica nítido de 16 a 256 px)."""
    ic = QIcon()
    for s in (16, 20, 24, 32, 40, 48, 64, 128, 256):
        img = QImage(s, s, QImage.Format_ARGB32)
        img.fill(Qt.transparent)
        p = QPainter(img)
        desenhar_marca(p, s)
        p.end()
        ic.addPixmap(QPixmap.fromImage(img))
    return ic


def salvar_icone(destino_ico, destino_png=None):
    """Grava o .ico (vários tamanhos, para o .exe e o instalador) e um PNG grande."""
    from io import BytesIO

    from PIL import Image
    from PySide6.QtCore import QBuffer, QIODevice

    imagens = []
    for s in (256, 128, 64, 48, 40, 32, 24, 20, 16):
        img = QImage(s, s, QImage.Format_ARGB32)
        img.fill(Qt.transparent)
        p = QPainter(img)
        desenhar_marca(p, s)
        p.end()
        buf = QBuffer()
        buf.open(QIODevice.WriteOnly)
        img.save(buf, "PNG")
        imagens.append(Image.open(BytesIO(bytes(buf.data()))))
        if s == 256 and destino_png:
            grande = QImage(1024, 1024, QImage.Format_ARGB32)
            grande.fill(Qt.transparent)
            p = QPainter(grande)
            desenhar_marca(p, 1024)
            p.end()
            grande.save(str(destino_png))
    imagens[0].save(destino_ico, format="ICO", sizes=[(i.width, i.height) for i in imagens], append_images=imagens[1:])


# ---------------------------------------------------------------- balão na tela

class Balao(QGraphicsItem):
    def __init__(self, d, padrao):
        super().__init__()
        self.d, self.padrao, self.selecionado = d, padrao, False
        self.setZValue(10)
        self.setAcceptedMouseButtons(Qt.NoButton)

    def est(self):
        return efetivo(self.d, self.padrao)

    def atualizar(self):
        self.prepareGeometryChange()
        self.update()

    def _px(self):
        vistas = self.scene().views() if self.scene() else []
        return 1 / vistas[0].transform().m11() if vistas else 1

    def boundingRect(self):
        est = self.est()
        g = geometria(self.d, est)
        (cx, cy), r = g["c"], g["r"] * 1.25
        ret = QRectF(cx - r, cy - r, 2 * r, 2 * r)
        if self.d.get("px") is not None:
            s = est["seta"] * MM
            ret = ret.united(QRectF(self.d["px"] - s, self.d["py"] - s, 2 * s, 2 * s))
        folga = g["lw"] + 8 * self._px()
        return ret.adjusted(-folga, -folga, folga, folga)

    def paint(self, p, *_):
        pintar_balao(p, self.d, self.est(), self._px(), self.selecionado)


class ZonaItem(QGraphicsItem):
    """A zona na tela, igual ao que sai no arquivo: retângulo tracejado e etiqueta."""

    def __init__(self, z):
        super().__init__()
        self.z = z
        self.setZValue(5)
        self.setAcceptedMouseButtons(Qt.NoButton)

    def boundingRect(self):
        x0, y0, x1, y1 = self.z["rect"]
        x, y, w, h = geometria_zona(self.z, larg=600)["etiqueta"]  # largura de sobra: a etiqueta sempre cabe
        return QRectF(x0, y0, x1 - x0, y1 - y0).united(QRectF(x - 600 if x < x0 + 1 else x, y, w + 600, h)).adjusted(-3, -3, 3, 3)

    def atualizar(self):
        self.prepareGeometryChange()
        self.update()

    def paint(self, p, *_):
        vistas = self.scene().views() if self.scene() else []
        pintar_zona(p, self.z, px=1 / vistas[0].transform().m11() if vistas else 1)


# ---------------------------------------------------------------- navegador (mapa da folha, aparece segurando o Ctrl)

def ctrl_seguro():
    """Ctrl apertado agora, perguntando direto ao Windows (funciona mesmo sem a janela ter o teclado)."""
    try:
        return bool(ctypes.windll.user32.GetAsyncKeyState(0x11) & 0x8000)
    except Exception:
        return bool(QGuiApplication.queryKeyboardModifiers() & Qt.ControlModifier)


class Navegador(QWidget):
    MARGEM, TOPO = 10, 26

    def __init__(self, visor):
        super().__init__(visor.viewport())
        self.v = visor
        self.base = self.miniatura = None
        self.k, self.fixo, self.arrastando, self.ctrl_apertado = 1.0, False, False, False
        self.setCursor(Qt.PointingHandCursor)
        self.espera = QTimer(self)
        self.espera.setSingleShot(True)
        self.espera.setInterval(180)  # Ctrl+Z, Ctrl+S… não chegam a abrir o navegador
        self.espera.timeout.connect(self.aparecer)
        self.hide()

    def preparar(self, pix):
        self.base = pix
        self.recalcular()

    def limpar(self):
        self.base = self.miniatura = None
        self.hide()

    def recalcular(self):
        folha = self.v.folha
        if not self.base or folha.isEmpty():
            return
        vp = self.v.viewport().size()
        larg = min(360, max(190, vp.width() * 0.26))
        alt = larg * folha.height() / folha.width()
        if alt > vp.height() * 0.55:
            alt = vp.height() * 0.55
            larg = alt * folha.width() / folha.height()
        self.miniatura = self.base.scaled(int(larg), int(alt), Qt.KeepAspectRatio, Qt.SmoothTransformation)
        self.k = self.miniatura.width() / folha.width()
        self.setFixedSize(self.miniatura.width() + 2 * self.MARGEM, self.miniatura.height() + self.MARGEM + self.TOPO)
        self.move(vp.width() - self.width() - 16, vp.height() - self.height() - 16)
        self.update()

    def ctrl(self, apertado):
        self.ctrl_apertado = apertado
        if apertado and self.base and not self.isVisible():
            self.espera.start()
        elif not apertado:
            self.espera.stop()
            if not self.fixo and not self.arrastando:
                self.hide()

    def outra_tecla(self):
        self.espera.stop()

    def aparecer(self):
        if self.base and self.v.isVisible():
            self.recalcular()
            self.show()
            self.raise_()

    def fixar(self, fixo):
        self.fixo = fixo
        if fixo:
            self.aparecer()
        elif not self.ctrl_apertado:
            self.hide()

    def _cena(self, pos):
        return QPointF((pos.x() - self.MARGEM) / self.k, (pos.y() - self.TOPO) / self.k)

    def paintEvent(self, e):
        if not self.miniatura:
            return
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing)
        fundo = QColor(T["painel"])
        fundo.setAlpha(238)
        borda = QColor(T["destaque"])
        borda.setAlpha(150)
        p.setPen(QPen(borda, 1.2))
        p.setBrush(fundo)
        p.drawRoundedRect(QRectF(0.5, 0.5, self.width() - 1, self.height() - 1), 12, 12)
        f = QFont(fonte_ui())
        f.setPixelSize(11)
        f.setBold(True)
        p.setFont(f)
        p.setPen(QColor(T["destaque"]))
        p.drawText(QRectF(self.MARGEM, 4, self.width(), self.TOPO - 6), Qt.AlignVCenter, tr("Navegador"))
        f.setBold(False)
        p.setFont(f)
        p.setPen(QColor(T["apagado"]))
        p.drawText(QRectF(0, 4, self.width() - self.MARGEM, self.TOPO - 6), Qt.AlignVCenter | Qt.AlignRight,
                   tr("clique ou arraste · roda = zoom"))
        x0, y0 = self.MARGEM, self.TOPO
        p.drawPixmap(x0, y0, self.miniatura)
        for d in self.v.j.baloes:  # balões como pontinhos
            if d["pag"] == self.v.j.pagina:
                sel = id(d) in self.v.j.sel
                p.setPen(Qt.NoPen)
                p.setBrush(QColor(T["destaque"] if sel else efetivo(d, self.v.j.estilo)["cor"]))
                p.drawEllipse(QPointF(x0 + d["x"] * self.k, y0 + d["y"] * self.k), 3.2 if sel else 2.4, 3.2 if sel else 2.4)
        vis = self.v.mapToScene(self.v.viewport().rect()).boundingRect()
        r = QRectF(x0 + vis.x() * self.k, y0 + vis.y() * self.k, vis.width() * self.k, vis.height() * self.k)
        area = QRectF(x0, y0, self.miniatura.width(), self.miniatura.height())
        r = r.intersected(area)
        sombra = QPainterPath()
        sombra.addRect(area)
        janela = QPainterPath()
        janela.addRect(r)
        p.fillPath(sombra.subtracted(janela), QColor(10, 20, 40, 70))  # escurece o que está fora da tela
        cor = QColor(T["destaque"])
        p.setPen(QPen(cor, 2))
        cor.setAlpha(12)
        p.setBrush(cor)
        p.drawRect(r.adjusted(1, 1, -1, -1))
        p.end()

    def mousePressEvent(self, e):
        if e.button() == Qt.LeftButton:
            self.arrastando = True
            self.v.centerOn(self._cena(e.position()))
            self.update()

    def mouseMoveEvent(self, e):
        if self.arrastando:
            self.v.centerOn(self._cena(e.position()))
            self.update()

    def mouseReleaseEvent(self, e):
        self.arrastando = False
        if not self.fixo and not self.ctrl_apertado:
            self.hide()

    def wheelEvent(self, e):
        self.v.zoom(1.2 ** (e.angleDelta().y() / 120), self.v.viewport().rect().center())


# ---------------------------------------------------------------- área do desenho

class Visor(QGraphicsView):
    def __init__(self, janela):
        super().__init__()
        self.j = janela
        self.cena = QGraphicsScene(self)
        self.setScene(self.cena)
        self.setRenderHints(QPainter.Antialiasing | QPainter.SmoothPixmapTransform | QPainter.TextAntialiasing)
        self.setTransformationAnchor(QGraphicsView.NoAnchor)  # o zoom é ancorado à mão, no ponto exato do mouse
        self.setViewportUpdateMode(QGraphicsView.FullViewportUpdate)
        self.setFrameShape(QFrame.NoFrame)
        self.setMouseTracking(True)
        self.setFocusPolicy(Qt.StrongFocus)
        self.vazio = None  # clique no vazio: vira balão se soltar sem arrastar; arrastando, vira seleção
        self.itens, self.folha = [], QRectF()
        self.pendente = self.fantasma = self.arrasto = self.pan = self.laco = self.nova_zona = None
        self.itens_zona = []
        self.refazendo, self.espaco = None, False
        self.nav = Navegador(self)
        for barra in (self.horizontalScrollBar(), self.verticalScrollBar()):
            barra.valueChanged.connect(lambda _: self.nav.isVisible() and self.nav.update())
        self.borda = QTimer(self)  # com a seta no mouse, encostar na borda faz a tela andar
        self.borda.setInterval(30)
        self.borda.timeout.connect(self._tique)
        self.borda.start()

    def drawBackground(self, p, rect):
        p.save()
        p.resetTransform()
        vr = self.viewport().rect()
        p.fillRect(vr, QColor(T["area"]))
        p.restore()
        if not self.folha.isEmpty():
            p.setBrush(Qt.white)
            p.setPen(QPen(QColor(T["folha_borda"]), 1 / self.transform().m11()))
            p.drawRect(self.folha)

    # --- folha e balões
    def mostrar(self, pix, escala, largura, altura):
        self.cena.clear()
        self.itens, self.pendente, self.fantasma, self.refazendo, self.laco = [], None, None, None, None
        self.itens_zona, self.nova_zona = [], None
        fundo = self.cena.addPixmap(pix)
        fundo.setScale(1 / escala)
        fundo.setTransformationMode(Qt.SmoothTransformation)
        self.folha = QRectF(0, 0, largura, altura)
        m = max(largura, altura) * 2  # folga grande em volta: o zoom fica preso no mouse até na borda da folha
        self.cena.setSceneRect(self.folha.adjusted(-m, -m, m, m))
        self.recarregar()
        self.ajustar()
        self.nav.preparar(pix)

    def limpar(self):
        self.cena.clear()
        self.itens, self.pendente, self.fantasma, self.laco, self.folha = [], None, None, None, QRectF()
        self.itens_zona, self.nova_zona = [], None
        self.nav.limpar()

    def resizeEvent(self, e):
        super().resizeEvent(e)
        self.nav.recalcular()

    def recarregar(self):
        for it in self.itens + self.itens_zona:
            self.cena.removeItem(it)
        self.itens_zona = []
        for z in self.j.zonas:
            if z["pag"] == self.j.pagina:
                it = ZonaItem(z)
                self.cena.addItem(it)
                self.itens_zona.append(it)
        self.itens = [self._novo(d) for d in self.j.baloes if d["pag"] == self.j.pagina]
        self.pintar_selecao()

    def _novo(self, d):
        it = Balao(d, self.j.estilo)
        self.cena.addItem(it)
        return it

    def item_de(self, d):
        return next((it for it in self.itens if it.d is d), None)

    def atualizar_todos(self):
        for it in self.itens + ([self.fantasma] if self.fantasma else []):
            it.atualizar()

    def pintar_selecao(self):
        for it in self.itens:
            it.selecionado = id(it.d) in self.j.sel
            it.atualizar()
        self.nav.update()

    def ajustar(self):
        if not self.folha.isEmpty():
            self.fitInView(self.folha.adjusted(-8, -8, 8, 8), Qt.KeepAspectRatio)
            self.j.mostrar_zoom()
            self.nav.update()

    def _mouse(self):
        """Posição do mouse na área do desenho, ou None se estiver fora dela."""
        pos = self.viewport().mapFromGlobal(QCursor.pos())
        return pos if self.viewport().rect().contains(pos) else None

    def zoom(self, f, ancora=None):
        """Zoom mantendo parado o ponto do desenho que está sob o mouse (ou sob a âncora dada)."""
        z = self.transform().m11() * f
        if not 0.02 < z < 80:
            return
        if ancora is None:
            ancora = self._mouse()
        if ancora is None:
            ancora = self.viewport().rect().center()
        alvo = self.mapToScene(ancora)
        self.scale(f, f)
        desvio = self.mapFromScene(alvo) - ancora
        self.horizontalScrollBar().setValue(self.horizontalScrollBar().value() + desvio.x())
        self.verticalScrollBar().setValue(self.verticalScrollBar().value() + desvio.y())
        self.j.mostrar_zoom()
        self.nav.update()
        self._seta_no_mouse()

    def _seta_no_mouse(self):
        pos = self._mouse()
        if self.pendente and pos is not None:
            p = self.mapToScene(pos)
            self.pendente.d["px"], self.pendente.d["py"] = p.x(), p.y()
            self.pendente.atualizar()

    def _tique(self):
        self._olhar_ctrl()
        self._andar_na_borda()

    def _olhar_ctrl(self):
        """Ctrl seguro com o mouse sobre o desenho abre o navegador, mesmo antes de clicar na janela."""
        seguro = ctrl_seguro() and self.j.op["navegador_ctrl"]
        if seguro == self.nav.ctrl_apertado:
            return
        if seguro:
            w = QApplication.widgetAt(QCursor.pos())
            if not self.isVisible() or w is None or not (w is self.viewport() or self.viewport().isAncestorOf(w)):
                return
        self.nav.ctrl(seguro)

    def _andar_na_borda(self):
        """Com a seta presa no mouse, perto da borda da tela o desenho anda sozinho para aquele lado."""
        if not self.pendente or self.pan is not None:
            return
        pos = self._mouse()
        if pos is None:
            return
        r, faixa = self.viewport().rect(), 28
        dx = -(faixa - pos.x()) if pos.x() < faixa else (pos.x() - (r.width() - faixa)) if pos.x() > r.width() - faixa else 0
        dy = -(faixa - pos.y()) if pos.y() < faixa else (pos.y() - (r.height() - faixa)) if pos.y() > r.height() - faixa else 0
        if dx or dy:
            self.horizontalScrollBar().setValue(self.horizontalScrollBar().value() + int(dx * 0.6))
            self.verticalScrollBar().setValue(self.verticalScrollBar().value() + int(dy * 0.6))
            self._seta_no_mouse()

    def achar(self, p):
        tol = 8 / self.transform().m11()
        for it in reversed(self.itens):
            d = it.d
            if d.get("px") is not None and math.hypot(p.x() - d["px"], p.y() - d["py"]) <= tol:
                return it, "ponta"
            if math.hypot(p.x() - d["x"], p.y() - d["y"]) <= it.est()["diametro"] * MM / 2 + tol / 2:
                return it, "centro"
        return None, None

    # --- fantasma: mostra o próximo balão no cursor antes do 1º clique
    def mover_fantasma(self, p):
        if self.pendente or self.arrasto or self.laco or self.vazio or self.folha.isEmpty() or self.achar(p)[0]:
            if self.fantasma:
                self.fantasma.hide()
            return
        novo = self.j.novo_balao(p.x(), p.y())
        if not novo:  # fora das zonas: aqui não entra balão
            if self.fantasma:
                self.fantasma.hide()
            return
        if not self.fantasma:
            self.fantasma = self._novo({"n": 0, "pag": -1, "x": 0, "y": 0, "px": None, "py": None})
            self.fantasma.setOpacity(0.35)
        self.fantasma.d.update(n=novo["n"], zona=novo.get("zona"), x=p.x(), y=p.y())
        self.fantasma.show()
        self.fantasma.atualizar()

    def leaveEvent(self, e):
        if self.fantasma:
            self.fantasma.hide()
        super().leaveEvent(e)

    # --- ações
    def cancelar(self):
        if not self.pendente:
            return
        if self.refazendo:
            self.pendente.d["px"], self.pendente.d["py"] = self.refazendo
            self.pendente.atualizar()
        else:
            self.cena.removeItem(self.pendente)
            self.itens.remove(self.pendente)
        self.pendente = self.refazendo = None
        self.j.avisar()

    def refazer_seta(self, d):
        it = self.item_de(d)
        if not it:
            return
        self.refazendo = (d["px"], d["py"])
        self.pendente = it
        self.j.avisar()

    def menu(self, it, onde):
        if id(it.d) not in self.j.sel:
            self.j.selecionar([it.d])
        m = QMenu(self)
        m.addAction(icone(0xE8AC), tr("Mudar o número ({n})…", n=rotulo(it.d)), lambda: self.j.mudar_numero(it.d))
        m.addAction(icone(0xE72C), tr("Refazer a seta"), lambda: self.refazer_seta(it.d))
        m.addAction(icone(0xE9F9), tr("Editar a cota na tabela"), lambda: self.j.editar_na_tabela(it.d))
        m.addSeparator()
        m.addAction(icone(0xE8C8), tr("Copiar estilo"), self.j.copiar_estilo)
        m.addAction(icone(0xE77F), tr("Colar estilo"), self.j.colar_estilo).setEnabled(bool(self.j.estilo_copiado))
        m.addAction(icone(0xE777), tr("Voltar ao estilo padrão"), self.j.restaurar_estilo)
        m.addSeparator()
        m.addAction(icone(0xE74D), tr("Excluir"), self.j.excluir)
        m.exec(onde)

    def mover_selecao(self, dx, dy):
        alvos = [d for d in self.j.selecionados() if d["pag"] == self.j.pagina]
        for d in alvos:
            d["x"] += dx
            d["y"] += dy
            if d.get("px") is not None:
                d["px"] += dx
                d["py"] += dy
            it = self.item_de(d)
            if it:
                it.atualizar()
        if alvos:
            self.j.mudou(marca="mover")

    # --- mouse e teclado
    def _cena(self, e):
        return self.mapToScene(e.position().toPoint())

    def mousePressEvent(self, e):
        p = self._cena(e)
        if e.button() == Qt.MiddleButton or (e.button() == Qt.LeftButton and self.espaco):
            self.pan = e.position()
            self.viewport().setCursor(Qt.ClosedHandCursor)
            return
        if e.button() == Qt.RightButton:
            if self.pendente:
                self.cancelar()
            else:
                it, _ = self.achar(p)
                if it:
                    self.menu(it, e.globalPosition().toPoint())
                elif not self.folha.isEmpty():  # botão direito no vazio: arrastar cria zona; clique numa zona abre o menu dela
                    self.nova_zona = {"p0": p, "tela": e.position(), "caixa": None}
            return
        if e.button() != Qt.LeftButton or self.folha.isEmpty():
            return
        if self.j.a["zona"].isChecked() and not self.pendente:  # Nova zona ligada: arrastar desenha a zona
            self.nova_zona = {"p0": p, "tela": e.position(), "caixa": None, "botao": Qt.LeftButton}
            return
        if self.pendente:  # 2º clique: a ponta da seta fica onde está o mouse
            it = self.pendente
            it.d["px"], it.d["py"] = p.x(), p.y()
            it.atualizar()
            refazendo, self.pendente, self.refazendo = self.refazendo, None, None
            if refazendo:
                self.j.mudou()
            else:
                self.j.colocado(it.d)
            self.mover_fantasma(p)
            return
        it, parte = self.achar(p)
        ctrl = bool(e.modifiers() & (Qt.ControlModifier | Qt.ShiftModifier))
        if not it:  # no vazio: soltar sem arrastar põe o balão; arrastar seleciona vários (decide no movimento)
            self.vazio = (p, e.position(), ctrl)
            self.mover_fantasma(p)
            return
        if ctrl:
            self.j.alternar(it.d)
            return
        if id(it.d) not in self.j.sel or parte == "ponta":
            self.j.selecionar([it.d])
        alvos = [it.d] if parte == "ponta" else [d for d in self.j.selecionados() if d["pag"] == self.j.pagina]
        chave = ("x", "y") if parte == "centro" else ("px", "py")
        self.arrasto = {"p0": p, "chave": chave, "orig": [(d, d[chave[0]], d[chave[1]]) for d in alvos], "moveu": False}

    def mouseMoveEvent(self, e):
        p = self._cena(e)
        if self.nova_zona:
            z = self.nova_zona
            if not z["caixa"] and (e.position() - z["tela"]).manhattanLength() > 6:
                cor = QColor(ZONA["cor"])
                fundo = QColor(ZONA["cor"])
                fundo.setAlpha(25)
                z["caixa"] = self.cena.addRect(QRectF(z["p0"], p).normalized(), QPen(cor, 0, Qt.DashLine), fundo)
                z["caixa"].setZValue(20)
            if z["caixa"]:
                z["caixa"].setRect(QRectF(z["p0"], p).normalized())
            return
        if self.pan is not None:
            delta = e.position() - self.pan
            self.pan = e.position()
            self.horizontalScrollBar().setValue(self.horizontalScrollBar().value() - int(delta.x()))
            self.verticalScrollBar().setValue(self.verticalScrollBar().value() - int(delta.y()))
            return
        if self.pendente:
            self.pendente.d["px"], self.pendente.d["py"] = p.x(), p.y()
            self.pendente.atualizar()
            return
        if self.arrasto:
            a = self.arrasto
            dx, dy = p.x() - a["p0"].x(), p.y() - a["p0"].y()
            for d, ox, oy in a["orig"]:
                d[a["chave"][0]], d[a["chave"][1]] = ox + dx, oy + dy  # só o balão anda; a ponta continua na cota
                it = self.item_de(d)
                if it:
                    it.atualizar()
            a["moveu"] = True
            return
        if self.vazio and not self.laco:
            inicio, tela, somar = self.vazio
            if (e.position() - tela).manhattanLength() > 6:  # arrastou: é seleção, não balão
                if not somar:
                    self.j.selecionar([])
                cor = QColor(T["destaque"])
                fundo = QColor(T["destaque"])
                fundo.setAlpha(30)
                caixa = self.cena.addRect(QRectF(inicio, p).normalized(), QPen(cor, 0, Qt.DashLine), fundo)
                caixa.setZValue(20)
                self.laco = (inicio, caixa, somar)
                self.vazio = None
            return
        if self.laco:
            self.laco[1].setRect(QRectF(self.laco[0], p).normalized())
            return
        self.mover_fantasma(p)
        it, parte = self.achar(p)
        self.viewport().setCursor(Qt.CrossCursor if not it or parte == "ponta" else Qt.SizeAllCursor)

    def mouseReleaseEvent(self, e):
        if self.nova_zona and e.button() == self.nova_zona.get("botao", Qt.RightButton):
            z, self.nova_zona = self.nova_zona, None
            if z["caixa"]:
                area = z["caixa"].rect().intersected(self.folha)
                self.cena.removeItem(z["caixa"])
                if area.width() > 5 and area.height() > 5:
                    self.j.criar_zona(area)
                    self.j.a["zona"].setChecked(False)
            elif e.button() == Qt.RightButton:
                zona = self.j.zona_em(self.j.pagina, z["p0"].x(), z["p0"].y())
                if zona:
                    self.j.menu_zona(zona, e.globalPosition().toPoint())
                else:
                    self.j.menu_vazio(e.globalPosition().toPoint())
            return
        if self.pan is not None and e.button() in (Qt.MiddleButton, Qt.LeftButton):
            self.pan = None
            self.cursor_do_modo()
        elif self.arrasto and e.button() == Qt.LeftButton:
            if self.arrasto["moveu"]:
                self.j.mudou()
            self.arrasto = None
        elif self.laco and e.button() == Qt.LeftButton:
            inicio, caixa, somar = self.laco
            area = caixa.rect()
            self.cena.removeItem(caixa)
            self.laco = None
            dentro = [it.d for it in self.itens if area.contains(QPointF(it.d["x"], it.d["y"]))]
            if dentro or not somar:
                self.j.selecionar(dentro, somar=somar)
        elif self.vazio and e.button() == Qt.LeftButton:  # clique simples no vazio: 1º clique do balão
            p, _, somar = self.vazio
            self.vazio = None
            if somar:  # Ctrl+clique no vazio não põe balão (estava só somando seleção)
                return
            if self.j.sel:
                self.j.selecionar([])
            d = self.j.novo_balao(p.x(), p.y())
            if not d:
                self.j.msg.setText(tr("Esse ponto está fora das zonas: clique dentro de uma zona ou crie outra com o botão direito, arrastando."))
                return
            self.pendente = self._novo(d)
            self.itens.append(self.pendente)
            self._seta_no_mouse()
            self.mover_fantasma(p)
            self.j.avisar()

    def mouseDoubleClickEvent(self, e):
        if e.button() == Qt.MiddleButton:  # duplo clique na rodinha = folha inteira (como no CAD)
            self.ajustar()
            return
        if e.button() != Qt.LeftButton:
            return
        if self.pendente:  # 2º clique rápido da seta chega como duplo clique: trata como clique normal
            self.mousePressEvent(e)
            return
        it, _ = self.achar(self._cena(e))
        if it:
            self.j.mudar_numero(it.d)
        else:
            self.mousePressEvent(e)

    def wheelEvent(self, e):
        self.zoom(1.2 ** (e.angleDelta().y() / 120), e.position().toPoint())

    def keyPressEvent(self, e):
        setas = {Qt.Key_Left: (-1, 0), Qt.Key_Right: (1, 0), Qt.Key_Up: (0, -1), Qt.Key_Down: (0, 1)}
        if e.key() == Qt.Key_Space and not e.isAutoRepeat():
            self.espaco = True
            self.viewport().setCursor(Qt.OpenHandCursor)
        elif e.key() in setas and self.j.sel and not self.pendente:
            passo = (5 if e.modifiers() & Qt.ShiftModifier else 0.5) * MM
            self.mover_selecao(setas[e.key()][0] * passo, setas[e.key()][1] * passo)
        else:
            super().keyPressEvent(e)

    def keyReleaseEvent(self, e):
        if e.key() == Qt.Key_Space and not e.isAutoRepeat():
            self.espaco = False
            self.cursor_do_modo()
        else:
            super().keyReleaseEvent(e)

    def cursor_do_modo(self):
        self.viewport().setCursor(Qt.CrossCursor)


# ---------------------------------------------------------------- peças da faixa de abas

class Grupo(QFrame):
    def __init__(self, titulo):
        super().__init__()
        self.setObjectName("grupo")
        self.setSizePolicy(QSizePolicy.Maximum, QSizePolicy.Preferred)
        v = QVBoxLayout(self)
        v.setContentsMargins(8, 4, 8, 2)
        v.setSpacing(2)
        self.linha = QHBoxLayout()
        self.linha.setSpacing(4)
        v.addLayout(self.linha)
        v.addStretch(1)
        t = QLabel(tr(titulo))
        t.setObjectName("tituloGrupo")
        t.setAlignment(Qt.AlignCenter)
        t.setSizePolicy(QSizePolicy.Preferred, QSizePolicy.Fixed)  # todos os títulos no pé do grupo, na mesma linha
        v.addWidget(t)
        self.colunas = []  # rótulos de cada coluna: ficam da largura do maior, no idioma em uso

    def add(self, *ws):
        if len(ws) == 1:
            self.linha.addWidget(ws[0])
        else:
            col = QVBoxLayout()
            col.setSpacing(3)
            for w in ws:
                col.addWidget(w)
            col.addStretch()
            self.linha.addLayout(col)
        self.colunas.append([w.rotulo for w in ws if hasattr(w, "rotulo")])

    def showEvent(self, e):
        for rotulos in self.colunas:
            largura = max((r.fontMetrics().horizontalAdvance(r.text()) for r in rotulos), default=0)
            for r in rotulos:
                r.setMinimumWidth(largura + 4)
        super().showEvent(e)


def botao(acao, grande=True):
    b = QToolButton()
    b.setDefaultAction(acao)
    b.setObjectName("grande" if grande else "pequeno")
    b.setToolButtonStyle(Qt.ToolButtonTextUnderIcon if grande else Qt.ToolButtonTextBesideIcon)
    b.setIconSize(QSize(24, 24) if grande else QSize(16, 16))
    b.setCursor(Qt.PointingHandCursor)
    b.setSizePolicy(QSizePolicy.Fixed, QSizePolicy.Fixed)  # nunca encolhe a ponto de cortar o nome
    return b


def campo(rotulo, w, largura=0):
    caixa = QWidget()
    h = QHBoxLayout(caixa)
    h.setContentsMargins(0, 0, 0, 0)
    h.setSpacing(4)
    r = QLabel(tr(rotulo))
    r.setObjectName("rotulo")
    r.setMinimumWidth(largura)
    h.addWidget(r)
    h.addWidget(w, 1)
    caixa.rotulo = r
    return caixa


def numero_mm(minimo, maximo, passo, casas=1):
    s = QDoubleSpinBox()
    s.setRange(minimo, maximo)
    s.setSingleStep(passo)
    s.setDecimals(casas)
    s.setSuffix(" mm")
    s.setFixedWidth(90)
    return s


def pagina_faixa(*grupos):
    w = QWidget()
    w.setObjectName("faixa")
    h = QHBoxLayout(w)
    h.setContentsMargins(8, 8, 8, 8)
    h.setSpacing(6)
    for g in grupos:
        h.addWidget(g)
    h.addStretch()
    return w


class Opcoes(QStyledItemDelegate):
    """Célula da tabela com lista de opções traduzidas (pode digitar outra)."""

    def __init__(self, opcoes, pai):
        super().__init__(pai)
        self.opcoes = opcoes

    def createEditor(self, pai, opcao, indice):
        c = QComboBox(pai)
        c.setEditable(True)
        c.addItems([tr(o) for o in self.opcoes])
        return c

    def setEditorData(self, editor, indice):
        editor.setCurrentText(indice.data() or "")

    def setModelData(self, editor, modelo, indice):
        modelo.setData(indice, editor.currentText())


# ---------------------------------------------------------------- tela inicial

class TelaInicial(QWidget):
    def __init__(self, janela):
        super().__init__()
        self.j = janela
        self.setObjectName("inicio")
        self.setAttribute(Qt.WA_StyledBackground)
        v = QVBoxLayout(self)
        v.addStretch(2)
        self.marca = QLabel()
        self.marca.setAlignment(Qt.AlignCenter)
        v.addWidget(self.marca)
        self.titulo = QLabel(tr("Mapeamento"))  # o nome do programa acompanha o idioma
        self.titulo.setObjectName("titulo")
        self.titulo.setAlignment(Qt.AlignCenter)
        v.addWidget(self.titulo)
        sub = QLabel(tr("Numeração de cotas em desenhos técnicos  ·  PDF  ·  DWG  ·  DXF  ·  imagem"))
        sub.setObjectName("subtitulo")
        sub.setAlignment(Qt.AlignCenter)
        sub.setWordWrap(True)
        v.addWidget(sub)
        v.addSpacing(26)
        self.abrir = QPushButton("  " + tr("Abrir desenho"))
        self.abrir.setObjectName("primario")
        self.abrir.setIconSize(QSize(20, 20))
        self.abrir.setCursor(Qt.PointingHandCursor)
        self.abrir.clicked.connect(lambda: self.j.abrir())
        linha = QHBoxLayout()
        linha.addStretch()
        linha.addWidget(self.abrir)
        linha.addStretch()
        v.addLayout(linha)
        dica = QLabel(tr("ou arraste o arquivo para esta janela  ·  Ctrl+O  ·  F1 mostra os atalhos"))
        dica.setObjectName("dica")
        dica.setAlignment(Qt.AlignCenter)
        v.addWidget(dica)
        v.addSpacing(22)
        self.recentes = QVBoxLayout()
        self.recentes.setSpacing(6)
        caixa = QHBoxLayout()
        caixa.addStretch()
        caixa.addLayout(self.recentes)
        caixa.addStretch()
        v.addLayout(caixa)
        v.addStretch(3)

    def resizeEvent(self, e):
        self.tamanhos()
        super().resizeEvent(e)

    def tamanhos(self):
        """Logo, título e lista acompanham o tamanho da janela."""
        alt = max(self.height(), 300)
        self.marca.setPixmap(logo(int(min(112, alt * 0.13))))
        f = self.titulo.font()
        f.setPointSizeF(max(18, min(30, alt * 0.035)))
        self.titulo.setFont(f)
        for i in range(self.recentes.count()):
            w = self.recentes.itemAt(i).widget()
            if isinstance(w, QPushButton):
                w.setMinimumWidth(int(min(560, self.width() * 0.6)))

    def atualizar(self):
        self.abrir.setIcon(QIcon(glifo(0xE8E5, T["sobre"])))
        while self.recentes.count():
            w = self.recentes.takeAt(0).widget()
            if w:
                w.hide()
                w.deleteLater()
        lista = [c for c in self.j.recentes() if Path(c).exists()][:min(6, self.j.op["qtd_recentes"])]
        if lista:
            t = QLabel(tr("Recentes"))
            t.setObjectName("tituloGrupo")
            self.recentes.addWidget(t)
        for c in lista:
            b = QPushButton(f"{Path(c).name}\n{Path(c).parent}")
            b.setObjectName("recente")
            b.setIcon(QIcon(glifo(0xE7C3, T["destaque"])))
            b.setIconSize(QSize(22, 22))
            b.setCursor(Qt.PointingHandCursor)
            b.clicked.connect(lambda _=False, c=c: self.j.abrir(c))
            self.recentes.addWidget(b)
        self.tamanhos()


# ---------------------------------------------------------------- salvar como

class Aguarde(QDialog):
    """Aviso de trabalho demorado (abrir DWG, salvar…): a janela continua respondendo e mostra o tempo."""

    def __init__(self, janela, texto):
        super().__init__(janela, Qt.FramelessWindowHint | Qt.Dialog)
        self.j = janela
        self.setWindowModality(Qt.ApplicationModal)
        self.setAttribute(Qt.WA_TranslucentBackground)
        caixa = QFrame(self)
        caixa.setObjectName("aguarde")
        v = QVBoxLayout(caixa)
        v.setContentsMargins(24, 18, 24, 18)
        v.setSpacing(10)
        rotulo = QLabel(texto)
        rotulo.setObjectName("tituloDlg")
        rotulo.setStyleSheet("font-size: 11pt;")
        v.addWidget(rotulo)
        barra = QProgressBar()
        barra.setRange(0, 0)  # sem fim definido: só mostra que está trabalhando
        barra.setTextVisible(False)
        barra.setFixedWidth(360)
        v.addWidget(barra)
        self.passo = QLabel("")  # "Folha 2 de 5"…
        self.passo.setObjectName("rotulo")
        v.addWidget(self.passo)
        self.tempo = QLabel("")
        self.tempo.setObjectName("rotulo")
        v.addWidget(self.tempo)
        fora = QVBoxLayout(self)
        fora.setContentsMargins(0, 0, 0, 0)
        fora.addWidget(caixa)
        self.inicio = time.monotonic()

    def atualizar(self):
        s = int(time.monotonic() - self.inicio)
        self.passo.setText(self.j.passo.get("texto") or "")
        self.passo.setVisible(bool(self.passo.text()))
        self.tempo.setText(tr("{s} s  ·  pode demorar em desenhos grandes", s=s) if s >= 2 else "")


class DialogoSalvar(QDialog):
    def __init__(self, janela, formato="pdf", anterior=None):
        super().__init__(janela)
        self.j = janela
        self.setWindowTitle(tr("Salvar como"))
        self.resize(min(940, int(janela.width() * 0.92)), min(600, int(janela.height() * 0.9)))
        h = QHBoxLayout(self)
        h.setContentsMargins(16, 16, 16, 16)
        h.setSpacing(14)
        self.lista = QListWidget()
        self.lista.setObjectName("formatos")
        self.lista.setMaximumWidth(380)
        self.lista.setMinimumWidth(240)
        self.lista.setWordWrap(True)
        self.lista.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        self.lista.setIconSize(QSize(28, 28))
        for chave, (nome, desc, ic, _) in FORMATOS.items():
            pode, motivo = disponivel(chave)
            it = QListWidgetItem(icone(ic), f"{nome}\n{tr(desc)}" if pode else
                                 tr("{nome}  (indisponível)", nome=nome) + f"\n{motivo[0].upper()}{motivo[1:]}.")
            it.setData(Qt.UserRole, chave)
            if not pode:  # só dá para escolher o que esta máquina consegue gravar
                it.setFlags(it.flags() & ~Qt.ItemIsEnabled & ~Qt.ItemIsSelectable)
                it.setToolTip(tr("Indisponível: {motivo}.", motivo=motivo))
            self.lista.addItem(it)
        h.addWidget(self.lista, 2)
        painel = QFrame()
        painel.setObjectName("opcoes")
        v = QVBoxLayout(painel)
        v.setContentsMargins(18, 16, 18, 16)
        v.setSpacing(10)
        self.titulo = QLabel()
        self.titulo.setObjectName("tituloDlg")
        v.addWidget(self.titulo)
        self.desc = QLabel()
        self.desc.setObjectName("rotulo")
        self.desc.setWordWrap(True)
        v.addWidget(self.desc)

        self.caixa_imagem = QWidget()
        vi = QVBoxLayout(self.caixa_imagem)
        vi.setContentsMargins(0, 6, 0, 0)
        self.dpi = QComboBox()
        for rot, val in DPIS:
            self.dpi.addItem(tr(rot), val)
        self.dpi_livre = QSpinBox()
        self.dpi_livre.setRange(50, 1200)
        self.dpi_livre.setValue(300)
        self.dpi_livre.setSuffix(" dpi")
        self.dpi_livre.setVisible(False)
        self.dpi.currentIndexChanged.connect(lambda _: (self.dpi_livre.setVisible(self.dpi.currentData() == 0), self._estimar()))
        self.dpi_livre.valueChanged.connect(self._estimar)
        linha = QHBoxLayout()
        linha.addWidget(self.dpi, 1)
        linha.addWidget(self.dpi_livre)
        vi.addWidget(campo("Resolução", self._embrulhar(linha), 90))
        self.qualidade = QSlider(Qt.Horizontal)
        self.qualidade.setRange(40, 100)
        self.qualidade.setValue(92)
        self.rot_q = QLabel("92 %")
        self.qualidade.valueChanged.connect(lambda v: self.rot_q.setText(f"{v} %"))
        linha = QHBoxLayout()
        linha.addWidget(self.qualidade, 1)
        linha.addWidget(self.rot_q)
        self.campo_q = campo("Qualidade", self._embrulhar(linha), 90)
        vi.addWidget(self.campo_q)
        self.estimativa = QLabel()
        self.estimativa.setObjectName("rotulo")
        vi.addWidget(self.estimativa)
        v.addWidget(self.caixa_imagem)

        self.nota = QLabel()
        self.nota.setObjectName("nota")
        self.nota.setWordWrap(True)
        v.addWidget(self.nota)

        self.caixa_folhas = QWidget()
        vf = QVBoxLayout(self.caixa_folhas)
        vf.setContentsMargins(0, 0, 0, 0)
        r = QLabel(tr("Folhas"))
        r.setObjectName("tituloGrupo")
        vf.addWidget(r)
        self.f_todas, self.f_atual, self.f_baloes = (QRadioButton(tr("Todas")), QRadioButton(tr("Só a folha atual")),
                                                     QRadioButton(tr("Só as que têm balão")))
        self.f_todas.setChecked(True)
        linha = QHBoxLayout()
        for w in (self.f_todas, self.f_atual, self.f_baloes):
            linha.addWidget(w)
            w.toggled.connect(self._estimar)
        linha.addStretch()
        vf.addLayout(linha)
        v.addWidget(self.caixa_folhas)
        v.addStretch()

        r = QLabel(tr("SALVAR EM"))
        r.setObjectName("tituloGrupo")
        v.addWidget(r)
        self.destino = QLineEdit()
        procurar = QPushButton(tr("Procurar…"))
        procurar.clicked.connect(self._procurar)
        linha = QHBoxLayout()
        linha.addWidget(self.destino, 1)
        linha.addWidget(procurar)
        v.addLayout(linha)
        botoes = QHBoxLayout()
        botoes.addStretch()
        cancelar = QPushButton(tr("Cancelar"))
        cancelar.clicked.connect(self.reject)
        salvar = QPushButton("  " + tr("Salvar"))
        salvar.setObjectName("primario")
        salvar.setIcon(QIcon(glifo(0xE74E, T["sobre"])))
        salvar.clicked.connect(self.accept)
        botoes.addWidget(cancelar)
        botoes.addWidget(salvar)
        v.addLayout(botoes)
        h.addWidget(painel, 3)

        base = anterior or {"dpi": janela.op["dpi_padrao"], "qualidade": janela.op["qualidade_padrao"]}
        if anterior:  # volta com o que foi usado da última vez
            self.destino.setText(str(anterior["destino"]))
            {"atual": self.f_atual, "baloes": self.f_baloes}.get(anterior.get("folhas"), self.f_todas).setChecked(True)
        i = self.dpi.findData(base.get("dpi", 300))
        if i >= 0:
            self.dpi.setCurrentIndex(i)
        else:
            self.dpi.setCurrentIndex(self.dpi.count() - 1)
            self.dpi_livre.setValue(base.get("dpi", 300))
        self.qualidade.setValue(base.get("qualidade", 92))
        if not disponivel(formato)[0]:
            formato = next(f for f in FORMATOS if disponivel(f)[0])
        self.lista.currentRowChanged.connect(self._formato)
        self.lista.setCurrentRow(list(FORMATOS).index(formato))

    @staticmethod
    def _embrulhar(layout):
        w = QWidget()
        layout.setContentsMargins(0, 0, 0, 0)
        w.setLayout(layout)
        return w

    def formato(self):
        return self.lista.currentItem().data(Qt.UserRole)

    def _formato(self, _):
        f = self.formato()
        nome, desc, _, tipo = FORMATOS[f]
        self.titulo.setText(tr("Salvar como {formato}", formato=nome))
        self.desc.setText(tr(desc))
        self.caixa_imagem.setVisible(tipo == "imagem")
        self.caixa_folhas.setVisible(tipo != "lista")
        self.campo_q.setVisible(f in ("jpg", "webp"))
        notas = {
            "cad": tr("Os balões entram no DWG original, na camada BALOES, nas coordenadas reais do desenho.")
                   if self.j.desenho.cad else
                   tr("O original é PDF/imagem: linhas e textos viram entidades de CAD em mm (conversão aproximada). "
                      "Folha escaneada vai como imagem de fundo, salva ao lado do arquivo."),
            "imagem": tr("Com várias folhas, sai um arquivo por folha (… - folha 2, folha 3…)."),
            "vetor": tr("Os balões saem em vetor: dá para ampliar sem perder nitidez.")
                     + (" " + tr("Uma página SVG por folha.") if f == "svg" else ""),
            "lista": tr("Sai uma linha por balão, com Mín/Máx calculados da tolerância e o resultado OK/NOK automático ao digitar as medições."),
        }
        self.nota.setText(notas[tipo])
        atual = Path(self.destino.text()) if self.destino.text() else None
        base = Path(str(atual)[:-len(atual.suffix)]) if atual and atual.suffix else atual
        if not base:
            base = Path(self.j.cfg.value("pasta_saida", str(SAIDA))) / f"{self.j.desenho.caminho.stem} - {tr('BALONEADO')}"
        baloneado, cotas = f" - {tr('BALONEADO')}", f" - {tr('COTAS')}"
        base = Path(str(base).replace(cotas, baloneado))
        if f == "xlsx":
            base = Path(str(base).replace(baloneado, cotas))
        self.destino.setText(f"{base}.{f}")
        self._estimar()

    def folhas(self):
        return "atual" if self.f_atual.isChecked() else "baloes" if self.f_baloes.isChecked() else "todas"

    def paginas(self):
        return self.j.paginas_por(self.folhas())

    def dpi_escolhido(self):
        return self.dpi.currentData() or self.dpi_livre.value()

    def _estimar(self, *_):
        pg = self.j.desenho.doc[self.paginas()[0]].rect
        dpi = self.dpi_escolhido()
        w, h = int(pg.width / 72 * dpi), int(pg.height / 72 * dpi)
        self.estimativa.setText(tr("Tamanho da imagem: {w} × {h} pixels ({mp} megapixels)", w=w, h=h, mp=f"{w * h / 1e6:.0f}"))

    def _procurar(self):
        f = self.formato()
        c, _ = QFileDialog.getSaveFileName(self, tr("Salvar como"), self.destino.text(), f"{FORMATOS[f][0]} (*.{f})")
        if c:
            self.destino.setText(c)

    def opcoes(self):
        caminho = Path(self.destino.text())
        if caminho.suffix.lower() != "." + self.formato():
            caminho = Path(f"{caminho}.{self.formato()}")
        return {"formato": self.formato(), "destino": caminho, "folhas": self.folhas(), "paginas": self.paginas(),
                "dpi": self.dpi_escolhido(), "qualidade": self.qualidade.value()}


DPIS = [("150 dpi · rascunho", 150), ("200 dpi · normal", 200), ("300 dpi · alta (impressão)", 300), ("600 dpi · máxima", 600),
        ("Personalizado…", 0)]


# ---------------------------------------------------------------- configurações

class DialogoConfig(QDialog):
    """Configurações do programa: seções à esquerda, opções à direita. Vale ao clicar em OK."""

    SECOES = [("Geral", 0xE713), ("Balões", "balao"), ("Cotas", 0xE9F9), ("Zonas", 0xE80A), ("Salvar e exportar", 0xE74E),
              ("Comportamento", 0xE7EF), ("Atualizações", 0xE895)]

    def __init__(self, janela):
        super().__init__(janela)
        self.j = janela
        self.setWindowTitle(tr("Configurações"))
        self.resize(min(820, int(janela.width() * 0.9)), min(560, int(janela.height() * 0.9)))
        h = QHBoxLayout(self)
        h.setContentsMargins(16, 16, 16, 16)
        h.setSpacing(14)
        self.secoes = QListWidget()
        self.secoes.setObjectName("formatos")
        self.secoes.setFixedWidth(210)
        self.secoes.setIconSize(QSize(22, 22))
        for nome, ic in self.SECOES:
            self.secoes.addItem(QListWidgetItem(icone(ic), tr(nome)))
        h.addWidget(self.secoes)
        direita = QVBoxLayout()
        self.paginas = QStackedWidget()
        direita.addWidget(self.paginas, 1)
        botoes = QHBoxLayout()
        restaurar = QPushButton(tr("Restaurar padrões"))
        restaurar.setToolTip(tr("Volta todas as opções desta janela ao padrão (o estilo dos balões não muda)"))
        restaurar.clicked.connect(self.restaurar)
        botoes.addWidget(restaurar)
        botoes.addStretch()
        cancelar = QPushButton(tr("Cancelar"))
        cancelar.clicked.connect(self.reject)
        ok = QPushButton("  OK  ")
        ok.setObjectName("primario")
        ok.clicked.connect(self.accept)
        botoes.addWidget(cancelar)
        botoes.addWidget(ok)
        direita.addLayout(botoes)
        h.addLayout(direita, 1)
        self.secoes.currentRowChanged.connect(self.paginas.setCurrentIndex)
        self.w = {}
        op = janela.op

        # Geral
        p = self._pagina("Geral")
        self.w["idioma"] = QComboBox()
        for codigo, nome in IDIOMAS.items():
            self.w["idioma"].addItem(nome, codigo)
        p.addWidget(self._linha("Idioma", self.w["idioma"], "O programa reinicia no idioma escolhido."))
        self.w["tema"] = QComboBox()
        self.w["tema"].addItem(tr("Escuro"), "escuro")
        self.w["tema"].addItem(tr("Claro"), "claro")
        p.addWidget(self._linha("Tema", self.w["tema"]))
        self.w["qtd_recentes"] = QSpinBox()
        self.w["qtd_recentes"].setRange(0, 20)
        p.addWidget(self._linha("Arquivos recentes na lista", self.w["qtd_recentes"]))
        p.addStretch()

        # Balões: o estilo padrão dos balões novos
        p = self._pagina("Balões")
        self.est = estilo_completo(json.loads(janela.cfg.value("estilo", "{}")))
        self.e = {}
        self.previa_est = QLabel()
        self.previa_est.setObjectName("previa")
        self.previa_est.setAlignment(Qt.AlignCenter)
        self.previa_est.setFixedSize(150, 84)
        for chave, opcoes in (("forma", FORMAS), ("ponta", PONTAS), ("tipo_linha", LINHAS)):
            c = QComboBox()
            for o in opcoes:
                c.addItem(tr(o), o)
            c.currentIndexChanged.connect(lambda _, k=chave, c=c: self._mudar_est(k, c.currentData()))
            self.e[chave] = c
        for chave, faixa in (("diametro", (3, 30, 0.5)), ("contorno", (0.1, 2, 0.05, 2)), ("numero", (1, 15, 0.5)),
                             ("linha", (0.1, 2, 0.05, 2)), ("seta", (0.5, 20, 0.5)), ("largura_seta", (0.3, 15, 0.25, 2))):
            n = numero_mm(*faixa)
            n.valueChanged.connect(lambda v, k=chave: self._mudar_est(k, v))
            self.e[chave] = n
        for chave in ("cor", "cor_numero", "cor_fundo"):
            b = QPushButton()
            b.setObjectName("cor")
            b.setCursor(Qt.PointingHandCursor)
            b.clicked.connect(lambda _=False, k=chave: self._escolher_cor_est(k))
            self.e[chave] = b
        self.e["preenchido"] = QCheckBox(tr("Preencher"))
        self.e["preenchido"].toggled.connect(lambda v: self._mudar_est("preenchido", v))
        grade = QGridLayout()
        grade.setHorizontalSpacing(10)
        grade.setVerticalSpacing(6)
        fundo = QWidget()
        hf = QHBoxLayout(fundo)
        hf.setContentsMargins(0, 0, 0, 0)
        hf.addWidget(self.e["cor_fundo"])
        hf.addWidget(self.e["preenchido"])
        hf.addStretch()
        linhas = [(("Forma", "forma"), ("Ponta", "ponta")), (("Tamanho", "diametro"), ("Linha", "tipo_linha")),
                  (("Contorno", "contorno"), ("Espessura", "linha")), (("Altura do número", "numero"), ("Comprimento", "seta")),
                  (("Cor do número", "cor_numero"), ("Largura", "largura_seta")), (("Cor da linha", "cor"), ("Fundo", None))]
        for r, pares in enumerate(linhas):
            for c, (rot, chave) in enumerate(pares):
                rotulo_ = QLabel(tr(rot))
                rotulo_.setObjectName("rotulo")
                grade.addWidget(rotulo_, r, c * 2)
                grade.addWidget(fundo if chave is None else self.e[chave], r, c * 2 + 1)
        topo = QHBoxLayout()
        topo.addWidget(self.previa_est)
        topo.addSpacing(10)
        botoes_est = QVBoxLayout()
        copiar = QPushButton(tr("Copiar do desenho aberto"))
        copiar.setEnabled(janela.desenho is not None)
        copiar.clicked.connect(lambda: self._mostrar_est(janela.estilo))
        original = QPushButton(tr("Voltar ao estilo original do programa"))
        original.clicked.connect(lambda: self._mostrar_est(estilo_completo({})))
        botoes_est.addWidget(copiar)
        botoes_est.addWidget(original)
        botoes_est.addStretch()
        topo.addLayout(botoes_est)
        topo.addStretch()
        p.addLayout(topo)
        p.addLayout(grade)
        p.addWidget(self._dica("Vale para os desenhos novos e para os próximos balões do desenho aberto; "
                               "os balões já postos não mudam. Para mudar os do desenho, use a aba Estilo."))
        self.w["numero_inicial"] = QSpinBox()
        self.w["numero_inicial"].setRange(1, 9999)
        p.addWidget(self._linha("Número inicial", self.w["numero_inicial"], "Primeiro número de um desenho novo."))
        p.addStretch()
        self._mostrar_est(self.est)

        # Cotas
        p = self._pagina("Cotas")
        self.w["ler_cota"] = QCheckBox(tr("Ler a cota do PDF sozinho ao fixar a seta"))
        p.addWidget(self.w["ler_cota"])
        self.w["raio_cota"] = numero_mm(1, 30, 0.5)
        p.addWidget(self._linha("Distância para achar a cota", self.w["raio_cota"],
                                "Até que distância da ponta da seta o texto da cota é procurado."))
        self.w["tipo_padrao"] = QComboBox()
        for t in TIPOS:
            self.w["tipo_padrao"].addItem(tr(t), t)
        p.addWidget(self._linha("Tipo da característica", self.w["tipo_padrao"]))
        self.w["casas"] = QComboBox()
        self.w["casas"].addItem(tr("Automático (até 4)"), 0)
        for k in range(1, 5):
            self.w["casas"].addItem(str(k), k)
        p.addWidget(self._linha("Casas decimais de Mín / Máx", self.w["casas"]))
        self.w["separador"] = QComboBox()
        self.w["separador"].addItem(tr("Do idioma"), "auto")
        self.w["separador"].addItem(tr("Vírgula (25,4)"), ",")
        self.w["separador"].addItem(tr("Ponto (25.4)"), ".")
        p.addWidget(self._linha("Separador decimal na tabela", self.w["separador"]))
        p.addStretch()

        # Zonas
        p = self._pagina("Zonas")
        self.previa_zona = QLabel()
        self.previa_zona.setAlignment(Qt.AlignCenter)
        p.addWidget(self.previa_zona)
        grade = QWidget()
        g = QHBoxLayout(grade)
        g.setContentsMargins(0, 0, 0, 0)
        g.setSpacing(14)
        col1, col2 = QVBoxLayout(), QVBoxLayout()
        g.addLayout(col1, 1)
        g.addLayout(col2, 1)
        self.w["zona_nome"] = QLineEdit()
        self.w["zona_nome"].setPlaceholderText(tr("Zona"))
        col1.addWidget(self._linha("Nome da área", self.w["zona_nome"], "Ex.: Zona, Área, Vista, Região. Vazio = Zona."))
        self.w["zona_id"] = QComboBox()
        self.w["zona_id"].addItem(tr("Números (1, 2, 3)"), "numero")
        self.w["zona_id"].addItem(tr("Letras (A, B, C)"), "letra")
        col1.addWidget(self._linha("Identificação", self.w["zona_id"]))
        self.w["zona_sep"] = QComboBox()
        for sep in (".", "-", "/"):
            self.w["zona_sep"].addItem(f"1{sep}1  ·  A{sep}1", sep)
        self.w["zona_sep"].addItem(tr("Sem separador (A1, B2)"), "")
        col1.addWidget(self._linha("Número do balão na zona", self.w["zona_sep"]))
        self.w["zona_nos_arquivos"] = QCheckBox(tr("Mostrar as zonas nos arquivos salvos"))
        col1.addWidget(self.w["zona_nos_arquivos"])
        col1.addStretch()
        self.w["zona_cor"] = QPushButton()
        self.w["zona_cor"].setObjectName("cor")
        self.w["zona_cor"].setCursor(Qt.PointingHandCursor)
        self.w["zona_cor"].clicked.connect(self._escolher_cor_zona)
        self.w["zona_linha"] = QComboBox()
        for t in LINHAS:
            self.w["zona_linha"].addItem(tr(t), t)
        self.w["zona_espessura"] = numero_mm(0.1, 2, 0.05, 2)
        linha = QWidget()
        hl = QHBoxLayout(linha)
        hl.setContentsMargins(0, 0, 0, 0)
        hl.addWidget(self.w["zona_cor"])
        hl.addWidget(self.w["zona_linha"], 1)
        hl.addWidget(self.w["zona_espessura"])
        col2.addWidget(self._linha("Linha (cor, tipo e espessura)", linha))
        self.w["zona_pos"] = QComboBox()
        for chave, nome in POSICOES_ZONA:
            self.w["zona_pos"].addItem(tr(nome), chave)
        col2.addWidget(self._linha("Onde fica o nome da zona", self.w["zona_pos"]))
        self.w["zona_etiqueta"] = QComboBox()
        for chave, nome in ETIQUETAS_ZONA:
            self.w["zona_etiqueta"].addItem(tr(nome), chave)
        col2.addWidget(self._linha("Como fica escrito", self.w["zona_etiqueta"]))
        self.w["zona_texto"] = numero_mm(1.5, 10, 0.25, 2)
        col2.addWidget(self._linha("Altura do texto", self.w["zona_texto"]))
        col2.addStretch()
        p.addWidget(grade)
        p.addWidget(self._dica("O nome de uma zona só (ex.: Vista frontal): botão direito dentro dela → Dar um nome à zona."))
        p.addStretch()
        for chave in ("zona_nome",):
            self.w[chave].textChanged.connect(self._previa_zona)
        for chave in ("zona_id", "zona_sep", "zona_linha", "zona_pos", "zona_etiqueta"):
            self.w[chave].currentIndexChanged.connect(self._previa_zona)
        for chave in ("zona_espessura", "zona_texto"):
            self.w[chave].valueChanged.connect(self._previa_zona)

        # Salvar e exportar
        p = self._pagina("Salvar e exportar")
        self.w["formato_padrao"] = QComboBox()
        for chave, (nome, desc, _, _) in FORMATOS.items():
            self.w["formato_padrao"].addItem(f"{nome}  ·  {tr(desc)}", chave)
        p.addWidget(self._linha("Formato padrão", self.w["formato_padrao"], "Usado no 1º Salvar de cada desenho."))
        self.w["dpi_padrao"] = QComboBox()
        for rot, val in DPIS[:-1]:
            self.w["dpi_padrao"].addItem(tr(rot), val)
        p.addWidget(self._linha("Resolução das imagens", self.w["dpi_padrao"]))
        self.w["qualidade_padrao"] = QSpinBox()
        self.w["qualidade_padrao"].setRange(40, 100)
        self.w["qualidade_padrao"].setSuffix(" %")
        p.addWidget(self._linha("Qualidade JPEG / WebP", self.w["qualidade_padrao"]))
        self.w["pasta_saida"] = QLineEdit()
        procurar = QPushButton(tr("Procurar…"))
        procurar.clicked.connect(self._procurar_pasta)
        caixa = QWidget()
        hl = QHBoxLayout(caixa)
        hl.setContentsMargins(0, 0, 0, 0)
        hl.addWidget(self.w["pasta_saida"], 1)
        hl.addWidget(procurar)
        p.addWidget(self._linha("Pasta padrão", caixa))
        self.w["lembrar_pasta"] = QCheckBox(tr("Usar a última pasta onde salvei"))
        p.addWidget(self.w["lembrar_pasta"])
        self.w["medicoes"] = QSpinBox()
        self.w["medicoes"].setRange(1, 10)
        p.addWidget(self._linha("Colunas de medição na lista Excel", self.w["medicoes"]))
        p.addStretch()

        # Comportamento
        p = self._pagina("Comportamento")
        self.w["navegador_ctrl"] = QCheckBox(tr("Mostrar o navegador ao segurar o Ctrl"))
        p.addWidget(self.w["navegador_ctrl"])
        self.w["confirmar_excluir"] = QCheckBox(tr("Perguntar antes de excluir balões"))
        p.addWidget(self.w["confirmar_excluir"])
        self.w["dicas"] = QCheckBox(tr("Mostrar dicas de uso na barra de status"))
        p.addWidget(self.w["dicas"])
        p.addStretch()

        # Atualizações
        p = self._pagina("Atualizações")
        versao = QLabel(tr("Versão instalada: {v}", v=VERSAO))
        versao.setStyleSheet("font-size: 11pt;")
        p.addWidget(versao)
        self.w["atualizar_auto"] = QCheckBox(tr("Procurar atualizações ao abrir o programa"))
        p.addWidget(self.w["atualizar_auto"])
        procurar = QPushButton(tr("Procurar agora"))
        procurar.setIcon(icone(0xE895))
        procurar.clicked.connect(self._procurar_atualizacao)
        self.situacao = QLabel()
        self.situacao.setObjectName("rotulo")
        self.situacao.setWordWrap(True)
        caixa = QWidget()
        hl = QHBoxLayout(caixa)
        hl.setContentsMargins(0, 0, 0, 0)
        hl.addWidget(procurar)
        hl.addWidget(self.situacao, 1)
        p.addWidget(caixa)
        quando = float(janela.cfg.value("ultima_consulta", 0) or 0)
        self.situacao.setText(tr("Última consulta: {quando}", quando=local().toString(
            QDateTime.fromSecsSinceEpoch(int(quando)), QLocale.ShortFormat)) if quando else tr("Ainda não consultado."))
        p.addWidget(self._dica("A consulta só lê a página de versões do GitHub; nada dos seus desenhos é enviado."))
        p.addStretch()

        valores = dict(op, idioma=IDIOMA[0], tema=janela.cfg.value("tema", "escuro"),
                       pasta_saida=janela.cfg.value("pasta_saida", str(SAIDA)))
        self._mostrar(valores)
        self.secoes.setCurrentRow(0)

    def _pagina(self, titulo):
        w = QFrame()
        w.setObjectName("opcoes")
        v = QVBoxLayout(w)
        v.setContentsMargins(18, 16, 18, 16)
        v.setSpacing(12)
        t = QLabel(tr(titulo))
        t.setObjectName("tituloDlg")
        v.addWidget(t)
        self.paginas.addWidget(w)
        return v

    @staticmethod
    def _linha(rotulo, w, dica=None):
        caixa = QWidget()
        v = QVBoxLayout(caixa)
        v.setContentsMargins(0, 0, 0, 0)
        v.setSpacing(3)
        r = QLabel(tr(rotulo))
        r.setObjectName("rotulo")
        v.addWidget(r)
        if isinstance(w, (QSpinBox, QDoubleSpinBox)):
            w.setMaximumWidth(140)
        v.addWidget(w)
        if dica:
            d = QLabel(tr(dica))
            d.setObjectName("dica")
            d.setWordWrap(True)
            v.addWidget(d)
        return caixa

    @staticmethod
    def _dica(texto):
        d = QLabel(tr(texto))
        d.setObjectName("dica")
        d.setWordWrap(True)
        return d

    def _mudar_est(self, chave, valor):
        if getattr(self, "_mostrando", False):
            return
        self.est[chave] = valor
        if chave == "cor_fundo":
            self.est["preenchido"] = True
            self.e["preenchido"].setChecked(True)
        self._previa_est()

    def _previa_est(self):
        self.previa_est.setPixmap(amostra(self.est, 146, 80, "12", papel=True))

    def _mostrar_est(self, est):
        self._mostrando = True
        self.est = dict(est)
        for chave, w in self.e.items():
            v = self.est[chave]
            if isinstance(w, QComboBox):
                w.setCurrentIndex(max(w.findData(v), 0))
            elif isinstance(w, QDoubleSpinBox):
                w.setValue(v)
            elif isinstance(w, QCheckBox):
                w.setChecked(v)
            else:
                w.setStyleSheet(f"QPushButton {{ background: {v}; min-width: 34px; border-radius: 4px; }}")
        self._mostrando = False
        self._previa_est()

    def _escolher_cor_est(self, chave):
        cor = QColorDialog.getColor(QColor(self.est[chave]), self, tr("Escolher cor"))
        if cor.isValid():
            self._mudar_est(chave, cor.name())
            self._mostrar_est(self.est)

    def estilo_padrao(self):
        return dict(self.est)

    def _escolher_cor_zona(self):
        cor = QColorDialog.getColor(QColor(self.w["zona_cor"].property("cor")), self, tr("Escolher cor"))
        if cor.isValid():
            self._pintar_botao_cor(cor.name())
            self._previa_zona()

    def _pintar_botao_cor(self, cor):
        self.w["zona_cor"].setProperty("cor", cor)
        self.w["zona_cor"].setStyleSheet(f"QPushButton {{ background: {cor}; min-width: 34px; border-radius: 6px; }}")

    def _previa_zona(self, *_):
        if not self.w["zona_cor"].property("cor"):  # ainda montando a janela
            return
        v = self.valores()
        self.previa_zona.setPixmap(amostra_zona({k[5:]: x for k, x in v.items() if k.startswith("zona_")}, 420, 150))

    def _procurar_atualizacao(self):
        try:
            info = self.j.em_segundo_plano(tr("Procurando atualizações…"), ultima_versao)
        except Exception:
            self.situacao.setText(tr("Não consegui consultar. Confira a internet e tente de novo."))
            return
        self.j.cfg.setValue("ultima_consulta", time.time())
        if not tem_versao_nova(info):
            self.situacao.setText(tr("Você está com a versão mais nova ({v}).", v=VERSAO))
            return
        self.situacao.setText(tr("Versão {v} disponível", v=info["versao"]))
        if self.j.oferecer_atualizacao(info) == "atualizar":
            self.reject()  # fecha as configurações antes de o programa fechar para instalar
            QTimer.singleShot(0, lambda: self.j.atualizar_programa(info))

    def _procurar_pasta(self):
        c = QFileDialog.getExistingDirectory(self, tr("Pasta padrão"), self.w["pasta_saida"].text())
        if c:
            self.w["pasta_saida"].setText(c)

    def _mostrar(self, valores):
        for k, w in self.w.items():
            v = valores.get(k)
            if isinstance(w, QComboBox):
                i = w.findData(v)
                w.setCurrentIndex(max(i, 0))
            elif isinstance(w, QCheckBox):
                w.setChecked(bool(v))
            elif isinstance(w, (QSpinBox, QDoubleSpinBox)):
                w.setValue(v)
            elif isinstance(w, QLineEdit):
                w.setText(str(v))
            elif isinstance(w, QPushButton):  # botão de cor
                self._pintar_botao_cor(v)
        self._previa_zona()

    def restaurar(self):
        self._mostrar(dict(PADROES, idioma=idioma_do_sistema(), tema="escuro", pasta_saida=str(SAIDA)))

    def valores(self):
        r = {}
        for k, w in self.w.items():
            if isinstance(w, QComboBox):
                r[k] = w.currentData()
            elif isinstance(w, QCheckBox):
                r[k] = w.isChecked()
            elif isinstance(w, (QSpinBox, QDoubleSpinBox)):
                r[k] = w.value()
            elif isinstance(w, QLineEdit):
                r[k] = w.text().strip()
            elif isinstance(w, QPushButton):
                r[k] = w.property("cor")
        return r


# ---------------------------------------------------------------- atualizações
# A versão nova é a última publicada na página de versões do GitHub (releases/latest).
# A cópia instalada no Windows baixa o instalador e se atualiza; a portátil, a do Mac e a do Linux abrem a página para baixar.
# O instalador só roda se vier com o arquivo .assinatura, assinado com a chave do autor (assinatura.py, ASSINAR-VERSOES.md):
# sem ele, ou se não conferir, o programa avisa e não instala.

def numero_versao(texto):
    """'v1.10.2' → (1, 10, 2), para comparar versões como números."""
    return tuple(int(n) for n in re.findall(r"\d+", texto or "")[:3])


def abrir_url(url, tempo, **cab):
    """HTTPS com os certificados do sistema; no Mac e no Linux empacotados, os do certifi (vão junto no pacote)."""
    import ssl
    import urllib.request
    contexto = ssl.create_default_context()
    if sys.platform != "win32":
        try:
            import certifi
            contexto = ssl.create_default_context(cafile=certifi.where())
        except ImportError:
            pass
    pedido = urllib.request.Request(url, headers={"User-Agent": f"Mapeamento/{VERSAO}", **cab})
    return urllib.request.urlopen(pedido, timeout=tempo, context=contexto)


def ultima_versao():
    """Consulta o GitHub (só leitura, sem enviar nada do usuário) e devolve a última versão e o arquivo deste sistema."""
    with abrir_url(f"https://api.github.com/repos/{REPOSITORIO}/releases/latest", 10, Accept="application/vnd.github+json") as r:
        dados = json.loads(r.read().decode("utf-8"))
    nome = {"win32": "Ballooning-Setup.exe", "darwin": "Mapeamento-Mac.dmg"}.get(sys.platform, "Mapeamento-Linux-x86_64.AppImage")
    anexo = next((a for a in dados.get("assets", []) if a.get("name") == nome), {})
    return {"versao": dados.get("tag_name", "").lstrip("vV"), "notas": dados.get("body") or "",
            "pagina": dados.get("html_url") or f"https://github.com/{REPOSITORIO}/releases/latest",
            "nome": nome, "arquivo": anexo.get("browser_download_url"), "tamanho": anexo.get("size", 0),
            "sha256": (anexo.get("digest") or "").removeprefix("sha256:"),
            "assinatura": next((a.get("browser_download_url") for a in dados.get("assets", [])
                                if a.get("name") == nome + assinatura.EXTENSAO), None)}


def notas_no_idioma(texto):
    """As notas da versão vêm em português e em inglês (**Português** … **English** …): mostra só a parte do idioma."""
    partes = re.split(r"^\*\*English\*\*\s*$", texto, maxsplit=1, flags=re.M)
    if len(partes) < 2:
        return texto
    return re.sub(r"^\*\*Português\*\*\s*$", "", partes[0], flags=re.M).strip() if IDIOMA[0] == "pt" else partes[1].strip()


def tem_versao_nova(info):
    return numero_versao(info.get("versao")) > numero_versao(VERSAO)


def instalado_pelo_instalador():
    """Cópia do Windows instalada pelo instalador (tem o desinstalador ao lado do .exe)."""
    return sys.platform == "win32" and getattr(sys, "frozen", False) and any(PASTA.glob("unins*.exe"))


def instala_sozinho(info):
    """Atualiza sem abrir o navegador: só a cópia do instalador, e só se ela tiver a chave do autor para conferir."""
    return bool(instalado_pelo_instalador() and info.get("arquivo") and assinatura.CHAVE_PUBLICA)


def baixar_conferido(info, destino, passo):
    """Baixa o .assinatura, confere com a chave do autor e só então baixa o instalador, que tem de bater com o assinado.
    Levanta assinatura.SemAssinatura / AssinaturaInvalida em vez de deixar passar (nunca instala sem conferir)."""
    def texto(url):
        with abrir_url(url, 30) as r:
            return r.read(4096).decode("utf-8", "replace")  # o .assinatura tem ~300 bytes

    def instalador():
        soma = baixar(info["arquivo"], destino, info["tamanho"], passo)
        if info["sha256"] and soma != info["sha256"]:
            raise RuntimeError(tr("O arquivo baixado não confere com o publicado. Tente de novo."))
        return soma

    return assinatura.conferir_atualizacao(info, assinatura.CHAVE_PUBLICA, texto, instalador)


def baixar(url, destino, tamanho, passo):
    """Baixa em blocos, contando os MB no passo (o aviso de espera mostra), e devolve o SHA-256 do arquivo."""
    soma, feito = hashlib.sha256(), 0
    with abrir_url(url, 30) as r, open(destino, "wb") as f:
        while bloco := r.read(256 * 1024):
            f.write(bloco)
            soma.update(bloco)
            feito += len(bloco)
            passo["texto"] = tr("{feito} de {total} MB", feito=feito // 2**20, total=max(tamanho, feito) // 2**20)
    if tamanho and feito != tamanho:
        raise RuntimeError(tr("O arquivo baixado não confere com o publicado. Tente de novo."))
    return soma.hexdigest()


class DialogoAtualizacao(QDialog):
    """Versão nova encontrada: mostra as novidades e pergunta o que fazer (escolha: atualizar, pular ou depois)."""

    def __init__(self, janela, info):
        super().__init__(janela)
        self.escolha = "depois"
        self.setWindowTitle(tr("Atualização disponível"))
        self.resize(min(620, int(janela.width() * 0.9)), min(520, int(janela.height() * 0.85)))
        v = QVBoxLayout(self)
        v.setContentsMargins(20, 18, 20, 16)
        v.setSpacing(10)
        titulo = QLabel(tr("{programa} {v} está disponível", programa=tr("Mapeamento"), v=info["versao"]))
        titulo.setObjectName("tituloDlg")
        titulo.setStyleSheet("font-size: 14pt;")
        v.addWidget(titulo)
        atual = QLabel(tr("Você está com a versão {v}.", v=VERSAO))
        atual.setObjectName("rotulo")
        v.addWidget(atual)
        notas = QTextBrowser()
        notas.setOpenExternalLinks(True)
        notas.setMarkdown(f"### {tr('Novidades')}\n\n{notas_no_idioma(info['notas'])}" if info["notas"] else tr("Novidades"))
        v.addWidget(notas, 1)
        instala = instala_sozinho(info)
        dica = QLabel(tr("O programa fecha, instala a versão nova e abre de novo.") if instala
                      else tr("A página de download abre no navegador."))
        dica.setObjectName("dica")
        dica.setWordWrap(True)
        v.addWidget(dica)
        botoes = QHBoxLayout()
        pular = QPushButton(tr("Pular esta versão"))
        pular.clicked.connect(lambda: self._sair("pular"))
        botoes.addWidget(pular)
        botoes.addStretch()
        depois = QPushButton(tr("Depois"))
        depois.clicked.connect(self.reject)
        botoes.addWidget(depois)
        ir = QPushButton(tr("Atualizar agora") if instala else tr("Baixar"))
        ir.setObjectName("primario")
        ir.setDefault(True)
        ir.clicked.connect(lambda: self._sair("atualizar"))
        botoes.addWidget(ir)
        v.addLayout(botoes)

    def _sair(self, escolha):
        self.escolha = escolha
        self.accept()


# ---------------------------------------------------------------- janela

COLUNAS = ["Nº", "Folha", "Cota / especificação", "Tolerância", "Mín", "Máx", "Tipo", "Especial", "Observação"]
CAMPOS = [None, None, "cota", "tol", None, None, "tipo", "especial", "obs"]
ATALHOS = [
    ("Pôr balão", "clique no vazio, depois clique na cota"), ("Selecionar / mover", "clique ou arraste o balão (ou a ponta)"),
    ("Cancelar o balão em andamento", "Esc ou botão direito"), ("Desfazer / Refazer", "Ctrl+Z / Ctrl+Y"),
    ("Salvar / Salvar como", "Ctrl+S / Ctrl+Shift+S"), ("Abrir / Imprimir", "Ctrl+O / Ctrl+P"), ("Zoom no ponto do mouse", "roda do mouse · Ctrl+= / Ctrl+-"),
    ("Navegador (mapa da folha)", "segurar Ctrl · N deixa fixo"),
    ("Folha inteira / tamanho real", "F ou duplo clique na rodinha / Ctrl+1"), ("Arrastar o desenho", "botão do meio ou segurar Espaço"),
    ("Seta presa no mouse perto da borda", "a tela anda sozinha"),
    ("Folha anterior / próxima", "PgUp / PgDn"), ("Girar a folha", "Ctrl+R / Ctrl+Shift+R"),
    ("Criar zona (balões 1.1, 1.2…)", "botão direito e arraste no vazio"), ("Selecionar tudo", "Ctrl+A"), ("Somar à seleção", "Ctrl+clique"),
    ("Selecionar vários", "arrastar no vazio"), ("Mover o selecionado", "setas (Shift = 5 mm)"),
    ("Mudar número", "F2 ou duplo clique"), ("Refazer a seta", "R"), ("Excluir", "Delete"),
    ("Copiar / colar estilo", "Ctrl+Shift+C / Ctrl+Shift+V"), ("Tabela de cotas", "Ctrl+T"), ("Lista Excel", "Ctrl+E"),
    ("Nova zona", "Z"), ("Painel de balões", "L"), ("Esconder a faixa", "Ctrl+F1"),
    ("Tema claro / escuro", "Ctrl+Shift+L"), ("Tela cheia", "F11"), ("Configurações", "Ctrl+,"),
]


class Janela(QMainWindow):
    def __init__(self):
        super().__init__()
        self.cfg = QSettings("Baloneamento", "Baloneamento")
        self.traducao = QTranslator(self)  # botões padrão do Qt no idioma escolhido (Cancelar, Sim, Não…)
        if self.traducao.load(local(), "qtbase", "_", QLibraryInfo.path(QLibraryInfo.TranslationsPath)):
            QApplication.installTranslator(self.traducao)
        self.op = {}
        self.ler_opcoes()
        T.update(TEMAS.get(self.cfg.value("tema", "escuro"), TEMAS["escuro"]))
        self.estilo = estilo_completo(json.loads(self.cfg.value("estilo", "{}")))
        self.desenho = self.saida = None  # saida: arquivo e formato do último Salvar
        self.alterado = False
        self.baloes, self.pagina, self.cache, self.sel = [], 0, {}, set()
        self.hist, self.ih, self.ultima_marca, self.estilo_copiado = [], -1, None, None
        self._tab_ocupada = self._sincronizando = False
        self.compacto, self.larguras = False, {}
        self.passo = {}  # o que o trabalho em segundo plano está fazendo agora ("Folha 2 de 5")
        self.zonas = []  # {"n", "pag", "rect": [x0, y0, x1, y1]}: com zona, todo balão novo fica numa delas
        self.gravados = set()  # arquivos já gravados nesta sessão: o Ctrl+S regrava esses sem perguntar
        self.setWindowTitle(tr("Mapeamento"))
        self.setAcceptDrops(True)
        self.visor = Visor(self)
        self.inicio = TelaInicial(self)
        self.centro = QStackedWidget()
        self.centro.addWidget(self.inicio)
        self.centro.addWidget(self.visor)
        self._acoes()
        topo = QWidget()
        vt = QVBoxLayout(topo)
        vt.setContentsMargins(0, 0, 0, 0)
        vt.setSpacing(0)
        vt.addWidget(self._cabecalho())
        vt.addWidget(self._faixa())
        self.setMenuWidget(topo)  # cabeçalho e faixa ocupam a largura toda, acima dos painéis
        self.setCentralWidget(self.centro)
        self._lista()
        self._tabela()
        self._rodape()
        self.visor.cursor_do_modo()
        self.aplicar_tema(self.cfg.value("tema", "escuro"))
        self.lista_pedida = True  # a lista de balões só aparece com desenho aberto
        self.doca.hide()
        self.habilitar()
        self.avisar()
        QApplication.instance().installEventFilter(self)  # para saber quando o Ctrl está seguro

    # --- ações (os mesmos comandos servem para a faixa, o menu do botão direito e os atalhos)
    def _acao(self, nome, texto, ic, func, atalho=None, dica=None, checavel=False):
        texto, dica = tr(texto), tr(dica) if dica else None
        a = QAction(texto, self)
        a.setData(ic)
        if atalho:
            a.setShortcut(QKeySequence(atalho))
        a.setToolTip(f"{dica or texto}  ({atalho})" if atalho else dica or texto)
        a.setCheckable(checavel)
        a.triggered.connect(func)
        self.addAction(a)
        self.a[nome] = a
        return a

    def _acoes(self):
        self.a = {}
        A = self._acao
        A("abrir", "Abrir", 0xE8E5, lambda: self.abrir(), "Ctrl+O", "Abrir PDF, DWG, DXF ou imagem")
        A("recentes", "Recentes", 0xE81C, lambda: None, dica="Desenhos abertos por último")
        A("salvar", "Salvar", 0xE74E, self.salvar, "Ctrl+S", "Grava de novo no mesmo arquivo e formato (na 1ª vez, pergunta onde)")
        A("salvar_como", "Salvar como", 0xE792, lambda: self.salvar_como(), "Ctrl+Shift+S",
          "Escolher outro formato (PDF, imagem, CAD ou Excel), qualidade e lugar")
        A("pdf", "PDF", 0xEA90, lambda: self.salvar_como("pdf"), dica="Salvar em PDF (vetorial)")
        A("jpg", "JPEG", 0xEB9F, lambda: self.salvar_como("jpg"), dica="Salvar como imagem JPEG")
        A("png", "PNG", 0xEB9F, lambda: self.salvar_como("png"), dica="Salvar como imagem PNG")
        A("dwg", "DWG", 0xE8FD, lambda: self.salvar_como("dwg"), dica="Salvar em DWG (AutoCAD)")
        A("dxf", "DXF", 0xE8FD, lambda: self.salvar_como("dxf"), dica="Salvar em DXF")
        A("excel", "Lista Excel", 0xE9F9, lambda: self.salvar_como("xlsx"), "Ctrl+E",
          "Relatório de cotas em Excel, com mín/máx e OK/NOK")
        A("imprimir", "Imprimir", 0xE749, self.imprimir, "Ctrl+P", "Imprimir o desenho com os balões")
        A("fechar", "Fechar", 0xE8BB, self.fechar_desenho, "Ctrl+W", "Fechar o desenho")
        A("desfazer", "Desfazer", 0xE7A7, lambda: self.voltar(-1), "Ctrl+Z")
        A("refazer", "Refazer", 0xE7A6, lambda: self.voltar(1), "Ctrl+Y")
        A("renumerar", "Renumerar", 0xE8CB, self.renumerar, dica="Renumera 1, 2, 3… na ordem atual, sem buracos")
        A("espaco", "Inserir nº", 0xE710, self.abrir_espaco, dica="Abre espaço na sequência: do nº escolhido em diante, todos somam 1")
        A("tudo", "Selecionar tudo", 0xE8B3, self.selecionar_tudo, "Ctrl+A", "Seleciona todos os balões da folha")
        A("nada", "Limpar seleção", 0xE8E6, lambda: self.selecionar([]), dica="Tira a seleção")
        A("excluir", "Excluir", 0xE74D, self.excluir, "Delete", "Exclui os balões selecionados")
        A("numero", "Mudar nº", 0xE8AC, lambda: self.mudar_numero(self.selecionados()[0]), "F2", "Muda o número do balão selecionado")
        A("seta", "Refazer seta", 0xE72C, lambda: self.visor.refazer_seta(self.selecionados()[0]), "R",
          "A seta do balão selecionado volta para o mouse")
        A("copiar", "Copiar estilo", 0xE8C8, self.copiar_estilo, "Ctrl+Shift+C", "Copia o estilo do balão selecionado")
        A("colar", "Colar estilo", 0xE77F, self.colar_estilo, "Ctrl+Shift+V", "Aplica o estilo copiado nos selecionados")
        A("restaurar", "Estilo padrão", 0xE777, self.restaurar_estilo, dica="Os selecionados voltam ao estilo padrão")
        A("igualar", "Igualar todos", 0xE762, self.igualar_todos, dica="Todos os balões do desenho ficam com o estilo do selecionado")
        A("mais", "Ampliar", 0xE8A3, lambda: self.visor.zoom(1.25), "Ctrl+=")
        A("menos", "Reduzir", 0xE71F, lambda: self.visor.zoom(0.8), "Ctrl+-")
        A("ajustar", "Folha inteira", 0xE9A6, self.visor.ajustar, "F", "Mostra a folha inteira")
        A("real", "100 %", 0xE71E, self.tamanho_real, "Ctrl+1", "Tamanho real da folha")
        A("anterior", "Anterior", 0xE76B, lambda: self.ir_para(self.pagina - 1), "PgUp", "Folha anterior")
        A("seguinte", "Próxima", 0xE76C, lambda: self.ir_para(self.pagina + 1), "PgDown", "Próxima folha")
        A("girar_esq", "Girar à esquerda", 0xE8B4, lambda: self.girar(270), "Ctrl+Shift+R",
          "Gira a folha 90° no sentido anti-horário (os balões giram junto)")
        A("girar_dir", "Girar à direita", -0xE8B4, lambda: self.girar(90), "Ctrl+R",
          "Gira a folha 90° no sentido horário (os balões giram junto)")
        A("lista", "Balões", 0xE8FD, lambda v: self.doca.setVisible(v), "L", "Mostra ou esconde a lista de balões", True)
        A("navegador", "Navegador", 0xE80A, lambda v: self.visor.nav.fixar(v), "N",
          "Mapa da folha para ir rápido a qualquer ponto. Também aparece enquanto você segura o Ctrl", True)
        A("tabela", "Tabela de cotas", 0xE9F9, lambda v: self.doca_tab.setVisible(v), "Ctrl+T",
          "Tabela com cota, tolerância, mín/máx, tipo e característica especial de cada balão", True)
        A("zona", "Nova zona", 0xE7A8, self.modo_zona, "Z",
          "Arraste na folha para desenhar a zona (o botão direito arrastando também cria)", True)
        A("tema", "Trocar tema", 0xE793, lambda: self.aplicar_tema("claro" if T["fundo"] == TEMAS["escuro"]["fundo"] else "escuro"),
          "Ctrl+Shift+L", "Alterna entre tema claro e escuro")
        A("recolher", "Esconder a faixa", 0xE70E, self.recolher_faixa, "Ctrl+F1", "Esconde ou mostra a faixa de botões (mais espaço para o desenho)")
        A("cheia", "Tela cheia", 0xE740, self.tela_cheia, "F11", "Tela cheia")
        A("ajuda", "Atalhos", 0xE897, self.ajuda, "F1", "Atalhos do teclado")
        A("config", "Configurações", 0xE713, self.configuracoes, "Ctrl+,", "Idioma, tema, padrões de salvar, balões e lista Excel")
        A("esc", "Cancelar", 0xE711, self._esc, "Esc")
        for nome, curto in (("copiar", "Copiar"), ("colar", "Colar"), ("restaurar", "Padrão"),
                            ("girar_esq", "À esquerda"), ("girar_dir", "À direita")):
            self.a[nome].setIconText(tr(curto))  # nome curto no botão da faixa; o completo fica na dica
        self.a["nada"].setToolTip(tr("Tira a seleção") + "  (Esc)")
        for a in self.a.values():  # tecla sem Ctrl só vale no desenho: na tabela e nos campos ela digita
            if len(a.shortcut().toString()) == 1:
                self.removeAction(a)
                self.visor.addAction(a)
                a.setShortcutContext(Qt.WidgetWithChildrenShortcut)

    def _esc(self):
        if self.a["zona"].isChecked():
            self.a["zona"].setChecked(False)
            self.avisar()
        elif self.visor.pendente:
            self.visor.cancelar()
        elif self.isFullScreen():
            self.tela_cheia()
        else:
            self.selecionar([])

    def _cabecalho(self):
        w = QWidget()
        w.setObjectName("cabecalho")
        w.setAttribute(Qt.WA_StyledBackground)
        h = QHBoxLayout(w)
        h.setContentsMargins(14, 0, 14, 0)
        h.setSpacing(0)
        self.marca = QLabel()
        h.addWidget(self.marca)
        nome = QLabel(tr("Mapeamento"))
        nome.setObjectName("marca")
        nome.setFont(QFont(fonte_ui(), 10, QFont.DemiBold))
        h.addWidget(nome)
        self.nome_app = nome
        self.abas = QButtonGroup(self)
        for i, texto in enumerate(("Arquivo", "Início", "Estilo", "Exibir")):
            b = QToolButton()
            b.setText(tr(texto))
            b.setObjectName("aba")
            b.setCheckable(True)
            b.setCursor(Qt.PointingHandCursor)
            b.setToolTip(tr("Duplo clique esconde ou mostra a faixa"))
            b.installEventFilter(self)
            self.abas.addButton(b, i)
            h.addWidget(b)
        self.abas.idClicked.connect(self._aba)

        def botoes(nomes):
            for nome_acao in nomes:
                b = QToolButton()
                b.setDefaultAction(self.a[nome_acao])
                b.setObjectName("topo")
                b.setIconSize(QSize(18, 18))
                b.setCursor(Qt.PointingHandCursor)
                h.addWidget(b)

        h.addSpacing(14)
        botoes(("salvar", "desfazer", "refazer"))  # acesso rápido: à mão em qualquer aba
        h.addStretch()
        self.rot_arquivo = QLabel()
        self.rot_arquivo.setObjectName("arquivo")
        self.rot_arquivo.setToolTip(tr("O trabalho é guardado sozinho: reabrir o mesmo desenho continua de onde parou."))
        h.addWidget(self.rot_arquivo)
        h.addSpacing(10)
        botoes(("tema", "config", "recolher", "ajuda"))
        return w

    def _faixa(self):
        a = self.a
        # ARQUIVO: abrir e entregar
        g1 = Grupo("Abrir")
        g1.add(botao(a["abrir"]))
        rec = botao(a["recentes"])
        self.menu_recentes = QMenu(self)
        self.menu_recentes.aboutToShow.connect(self._encher_recentes)
        rec.setMenu(self.menu_recentes)
        rec.setPopupMode(QToolButton.InstantPopup)
        g1.add(rec)
        g1.add(botao(a["fechar"]))
        g2 = Grupo("Salvar")
        g2.add(botao(a["salvar"]))
        g2.add(botao(a["salvar_como"]))
        g3 = Grupo("Exportar")
        g3.add(botao(a["excel"]))
        g3.add(botao(a["pdf"], False), botao(a["jpg"], False), botao(a["png"], False))
        g3.add(botao(a["dwg"], False), botao(a["dxf"], False))
        g4 = Grupo("Imprimir")
        g4.add(botao(a["imprimir"]))
        arquivo = pagina_faixa(g1, g2, g3, g4)

        # INÍCIO: pôr, numerar, selecionar, conferir
        g1 = Grupo("Numeração")
        self.spin = QSpinBox()
        self.spin.setRange(1, 9999)
        self.spin.setFixedWidth(80)
        self.spin.valueChanged.connect(lambda _: (self.avisar(), self.visor.mover_fantasma(self.visor.mapToScene(
            self.visor.viewport().mapFromGlobal(QCursor.pos())))))
        g1.add(campo("Próximo nº", self.spin), botao(a["renumerar"], False), botao(a["espaco"], False))
        g2 = Grupo("Seleção")
        g2.add(botao(a["tudo"], False), botao(a["nada"], False))
        g3 = Grupo("Balão")
        g3.add(botao(a["numero"], False), botao(a["seta"], False), botao(a["excluir"], False))
        g4 = Grupo("Zonas")
        g4.add(botao(a["zona"]))
        g5 = Grupo("Cotas")
        g5.add(botao(a["tabela"]))
        g5.add(botao(a["excel"]))
        inicio = pagina_faixa(g1, g2, g3, g4, g5)

        # ESTILO: como fica o desenho. Submenu à esquerda: Balões, Setas e Zonas
        # (balões e setas mudam os selecionados; sem seleção, todos)
        self.ctl, self.ctl_extra, self.zctl = {}, [], {}
        gp = Grupo("Prévia")
        self.previa = QLabel()
        self.previa.setObjectName("previa")
        self.previa.setAlignment(Qt.AlignCenter)
        self.previa.setFixedSize(112, 70)
        self.rot_previa = QLabel()
        self.rot_previa.setObjectName("rotulo")
        self.rot_previa.setAlignment(Qt.AlignCenter)
        caixa = QWidget()
        vp = QVBoxLayout(caixa)
        vp.setContentsMargins(0, 0, 0, 0)
        vp.setSpacing(2)
        vp.addWidget(self.previa)
        vp.addWidget(self.rot_previa)
        gp.add(caixa)
        self.ctl["forma"] = self._combo(FORMAS, "forma")
        self.ctl["diametro"] = numero_mm(3, 30, 0.5)
        self.ctl["contorno"] = numero_mm(0.1, 2, 0.05, 2)
        self.ctl["contorno"].setToolTip(tr("Espessura da linha do balão"))
        self.ctl["numero"] = numero_mm(1, 15, 0.5)
        self.ctl["numero"].setToolTip(tr("Altura do número"))
        self.ctl["ponta"] = self._combo(PONTAS, "ponta")
        self.ctl["tipo_linha"] = self._combo(LINHAS, "tipo_linha")
        self.ctl["linha"] = numero_mm(0.1, 2, 0.05, 2)
        self.ctl["linha"].setToolTip(tr("Espessura da linha da seta"))
        self.ctl["seta"] = numero_mm(0.5, 20, 0.5)
        self.ctl["seta"].setToolTip(tr("Comprimento da ponta da seta"))
        self.ctl["largura_seta"] = numero_mm(0.3, 15, 0.25, 2)
        self.ctl["largura_seta"].setToolTip(tr("Abertura da ponta da seta (no Ponto, é o diâmetro)"))
        for chave in ("cor", "cor_numero", "cor_fundo"):
            self.ctl[chave] = self._botao_cor(chave)
        self.ctl["preenchido"] = QCheckBox(tr("Preencher"))

        # Balões
        gb = Grupo("Balão")
        gb.add(campo("Forma", self.ctl["forma"]), campo("Tamanho", self.ctl["diametro"]), campo("Contorno", self.ctl["contorno"]))
        gn = Grupo("Número")
        gn.add(campo("Altura", self.ctl["numero"]), campo("Cor", self.ctl["cor_numero"]))
        fundo = QWidget()
        hf = QHBoxLayout(fundo)
        hf.setContentsMargins(0, 0, 0, 0)
        hf.addWidget(self.ctl["cor_fundo"])
        hf.addWidget(self.ctl["preenchido"])
        gc = Grupo("Cores")
        gc.add(campo("Linha", self.ctl["cor"]), campo("Fundo", fundo))
        gx = Grupo("Estilo")
        gx.add(botao(a["copiar"], False), botao(a["colar"], False), botao(a["restaurar"], False))
        gx.add(botao(a["igualar"]))
        pag_baloes = pagina_faixa(gb, gn, gc, gx)

        # Setas (o indicador que liga o balão à cota)
        cor_seta = self._botao_cor("cor")  # a cor da linha é a mesma do balão
        self.ctl_extra.append(("cor", cor_seta))
        gs1 = Grupo("Ponta")
        gs1.add(campo("Tipo", self.ctl["ponta"]), campo("Comprimento", self.ctl["seta"]), campo("Largura", self.ctl["largura_seta"]))
        gs2 = Grupo("Linha")
        gs2.add(campo("Tipo", self.ctl["tipo_linha"]), campo("Espessura", self.ctl["linha"]), campo("Cor", cor_seta))
        gs3 = Grupo("Seta")
        gs3.add(botao(a["seta"]))
        pag_setas = pagina_faixa(gs1, gs2, gs3)

        # Zonas (valem para todas as zonas e ficam gravadas como nas Configurações)
        b = QToolButton()
        b.setObjectName("cor")
        b.setCursor(Qt.PointingHandCursor)
        b.setPopupMode(QToolButton.InstantPopup)
        m = QMenu(b)
        m.aboutToShow.connect(lambda m=m: self._menu_cor_zona(m))
        b.setMenu(m)
        b.setToolTip(tr("Escolher cor"))
        self.zctl["cor"] = b
        for chave, opcoes in (("linha", [(t, t) for t in LINHAS]), ("pos", POSICOES_ZONA), ("etiqueta", ETIQUETAS_ZONA),
                              ("id", [("numero", "Números (1, 2, 3)"), ("letra", "Letras (A, B, C)")]),
                              ("sep", [(x, f"1{x}1  ·  A{x}1") for x in (".", "-", "/")] + [("", "Sem separador (A1, B2)")])):
            c = QComboBox()
            for valor, nome in opcoes:
                c.addItem(tr(nome) if nome[:1] != "1" else nome, valor)
            c.setSizeAdjustPolicy(QComboBox.AdjustToContents)
            c.currentIndexChanged.connect(lambda i, k=chave, c=c: i >= 0 and self.aplicar_zona(k, c.itemData(i)))
            self.zctl[chave] = c
        for chave, faixa in (("espessura", (0.1, 2, 0.05, 2)), ("texto", (1.5, 10, 0.25, 2))):
            n = numero_mm(*faixa)
            n.valueChanged.connect(lambda v, k=chave: self.aplicar_zona(k, v))
            self.zctl[chave] = n
        self.zctl["nos_arquivos"] = QCheckBox(tr("Mostrar as zonas nos arquivos salvos"))
        self.zctl["nos_arquivos"].toggled.connect(lambda v: self.aplicar_zona("nos_arquivos", v))
        gz0 = Grupo("Zonas")
        gz0.add(botao(a["zona"]))
        gz1 = Grupo("Linha")
        gz1.add(campo("Cor", self.zctl["cor"]), campo("Tipo", self.zctl["linha"]), campo("Espessura", self.zctl["espessura"]))
        gz2 = Grupo("Nome da zona")
        gz2.add(campo("Posição", self.zctl["pos"]), campo("Escrita", self.zctl["etiqueta"]), campo("Altura", self.zctl["texto"]))
        gz3 = Grupo("Numeração")
        gz3.add(campo("Zona", self.zctl["id"]), campo("Balão", self.zctl["sep"]), self.zctl["nos_arquivos"])
        pag_zonas = pagina_faixa(gz0, gz1, gz2, gz3)

        self.sub_estilo = QStackedWidget()
        for pg in (pag_baloes, pag_setas, pag_zonas):
            self.sub_estilo.addWidget(pg)
        menu_sub = QFrame()
        menu_sub.setObjectName("grupo")
        menu_sub.setSizePolicy(QSizePolicy.Fixed, QSizePolicy.Preferred)  # mesma largura em Balões, Setas e Zonas
        vs = QVBoxLayout(menu_sub)
        vs.setContentsMargins(8, 6, 8, 6)
        vs.setSpacing(2)
        self.botoes_sub = QButtonGroup(self)
        for i, (texto, ic) in enumerate((("Balões", "balao"), ("Setas", 0xE72C), ("Zonas", 0xE7A8))):
            bs = QToolButton()
            bs.setObjectName("sub")
            bs.setText(tr(texto))
            bs.setProperty("icone", ic)
            bs.setCheckable(True)
            bs.setCursor(Qt.PointingHandCursor)
            bs.setToolButtonStyle(Qt.ToolButtonTextBesideIcon)
            bs.setIconSize(QSize(16, 16))
            bs.setSizePolicy(QSizePolicy.Expanding, QSizePolicy.Fixed)
            self.botoes_sub.addButton(bs, i)
            vs.addWidget(bs)
        vs.addStretch()
        self.botoes_sub.button(0).setChecked(True)
        self.botoes_sub.idClicked.connect(self._sub_estilo)
        estilo = QWidget()
        estilo.setObjectName("faixa")
        he = QHBoxLayout(estilo)
        he.setContentsMargins(8, 8, 8, 8)
        he.setSpacing(6)
        he.addWidget(menu_sub)
        he.addWidget(gp)
        he.addWidget(self.sub_estilo)
        he.addStretch()
        for chave in ("diametro", "numero", "contorno", "seta", "largura_seta", "linha"):
            self.ctl[chave].valueChanged.connect(lambda v, k=chave: self.aplicar(k, v))
        self.ctl["preenchido"].toggled.connect(lambda v: self.aplicar("preenchido", v))

        # EXIBIR: o que se vê
        g1 = Grupo("Zoom")
        g1.add(botao(a["mais"]))
        g1.add(botao(a["menos"]))
        g1.add(botao(a["ajustar"], False), botao(a["real"], False))
        g2 = Grupo("Folha")
        self.folhas = QComboBox()
        self.folhas.setMinimumWidth(90)
        self.folhas.currentIndexChanged.connect(self.ir_para)
        g2.add(self.folhas, botao(a["anterior"], False), botao(a["seguinte"], False))
        g3 = Grupo("Girar")
        g3.add(botao(a["girar_esq"], False), botao(a["girar_dir"], False))
        g4 = Grupo("Painéis")
        g4.add(botao(a["navegador"]))
        g4.add(botao(a["lista"]))
        g4.add(botao(a["tabela"]))
        g5 = Grupo("Tela")
        g5.add(botao(a["cheia"]))
        exibir = pagina_faixa(g1, g2, g3, g4, g5)

        self.paginas_faixa = QStackedWidget()
        for p in (arquivo, inicio, estilo, exibir):
            self.paginas_faixa.addWidget(p)
        self._sub_estilo(0)
        self.rolagem = QScrollArea()
        self.rolagem.setObjectName("rolagem")
        self.rolagem.setWidget(self.paginas_faixa)
        self.rolagem.setWidgetResizable(True)
        self.rolagem.setFixedHeight(132)
        self.rolagem.setVerticalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        self.rolagem.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)  # o que não cabe fica só com o ícone
        self.abas.button(1).setChecked(True)
        self._pagina_faixa(1)
        return self.rolagem

    def _botao_cor(self, chave):
        b = QToolButton()
        b.setObjectName("cor")
        b.setCursor(Qt.PointingHandCursor)
        b.setPopupMode(QToolButton.InstantPopup)
        m = QMenu(b)
        m.aboutToShow.connect(lambda k=chave, m=m: self._menu_cores(k, m))
        m.hovered.connect(lambda acao, k=chave: acao.data() and self.mostrar_previa(k, acao.data(), acao.text()))
        m.aboutToHide.connect(lambda: self.mostrar_previa())
        b.setMenu(m)
        b.setToolTip(tr("Escolher cor (passe o mouse nas cores para ver a prévia)"))
        return b

    def _sub_estilo(self, i):
        """Submenu da aba Estilo; as páginas escondidas não contam na largura da faixa."""
        for k in range(self.sub_estilo.count()):
            politica = QSizePolicy.Preferred if k == i else QSizePolicy.Ignored
            self.sub_estilo.widget(k).setSizePolicy(politica, politica)
        self.sub_estilo.setCurrentIndex(i)
        self.sub_estilo.adjustSize()
        self.botoes_sub.button(i).setChecked(True)
        self.compacto, self.larguras = False, {}
        self.mostrar_previa()
        QTimer.singleShot(0, self.ajustar_compacto)

    def _menu_cor_zona(self, menu):
        menu.clear()
        for nome, cor in CORES_RAPIDAS:
            pm = QPixmap(16, 16)
            pm.fill(QColor(cor))
            menu.addAction(QIcon(pm), tr(nome), lambda c=cor: self.aplicar_zona("cor", c))
        menu.addSeparator()
        menu.addAction(icone(0xE790), tr("Outra cor…"), self._outra_cor_zona)

    def _outra_cor_zona(self):
        cor = QColorDialog.getColor(QColor(ZONA["cor"]), self, tr("Escolher cor"))
        if cor.isValid():
            self.aplicar_zona("cor", cor.name())

    def aplicar_zona(self, chave, valor):
        """Aparência das zonas: vale para todas e fica gravada (é a mesma opção de Configurações › Zonas)."""
        if self._sincronizando:
            return
        self.op["zona_" + chave] = valor
        self.cfg.setValue("zona_" + chave, valor)
        ZONA[chave] = valor
        self.visor.recarregar()
        self.atualizar_lista()
        self.sincronizar_controles()

    def _combo(self, opcoes, chave):
        """Lista de opções com a miniatura de cada uma; passar o mouse mostra a prévia."""
        c = QComboBox()
        for o in opcoes:
            c.addItem(tr(o), o)  # mostra traduzido, guarda o valor em português
        c.setSizeAdjustPolicy(QComboBox.AdjustToContents)  # o nome traduzido pode ser mais comprido
        c.setIconSize(QSize(46, 26))
        c.setItemDelegate(QStyledItemDelegate(c))  # com este, a lista aberta usa o tamanho de ícone da própria lista
        c.view().setIconSize(QSize(92, 50))
        c.view().setMinimumWidth(240)
        c.view().installEventFilter(self)
        c.currentIndexChanged.connect(lambda i: i >= 0 and self.aplicar(chave, c.itemData(i)))
        c.highlighted.connect(lambda i: self.mostrar_previa(chave, c.itemData(i), c.itemText(i)))
        c.setProperty("chave", chave)
        return c

    def _menu_cores(self, chave, menu):
        menu.clear()
        base = self.estilo_mostrado()
        menu.setStyleSheet("QMenu { icon-size: 64px; }")
        for nome, cor in CORES_RAPIDAS:
            est = dict(base, **{chave: cor})
            if chave == "cor_fundo":
                est["preenchido"] = True
            a = menu.addAction(icone_imagem(amostra(est, 64, 34, papel=True)), tr(nome))
            a.setData(cor)
            a.triggered.connect(lambda _=False, c=cor, k=chave: self.aplicar(k, c))
        menu.addSeparator()
        menu.addAction(icone(0xE790), tr("Outra cor…"), lambda: self._escolher_cor(chave))

    def eventFilter(self, obj, ev):
        tipo = ev.type()
        if tipo in (QEvent.KeyPress, QEvent.KeyRelease) and not ev.isAutoRepeat():  # segurar o Ctrl abre o navegador
            if ev.key() == Qt.Key_Control:
                apertado = tipo == QEvent.KeyPress and self.centro.currentWidget() is self.visor and self.op["navegador_ctrl"]
                if apertado != self.visor.nav.ctrl_apertado:  # o mesmo aperto chega várias vezes (widget e janela)
                    self.visor.nav.ctrl(apertado)
            elif tipo == QEvent.KeyPress:
                self.visor.nav.outra_tecla()
            return False
        if tipo == QEvent.ApplicationDeactivate:
            self.visor.nav.ctrl(False)
            return False
        if isinstance(obj, QToolButton) and obj.objectName() == "aba" and tipo == QEvent.MouseButtonDblClick:
            self.recolher_faixa()
            return True
        if ev.type() == QEvent.Hide and isinstance(obj, QAbstractItemView) and self.isVisible():
            self.mostrar_previa()  # lista de opções fechou: a prévia volta a mostrar como está
        return super().eventFilter(obj, ev)

    def _pagina_faixa(self, i):
        """Mostra a página da faixa; as outras não contam na largura (senão sobra rolagem na faixa)."""
        for k in range(self.paginas_faixa.count()):
            politica = QSizePolicy.Preferred if k == i else QSizePolicy.Ignored
            self.paginas_faixa.widget(k).setSizePolicy(politica, politica)
        self.paginas_faixa.setCurrentIndex(i)
        self.paginas_faixa.adjustSize()

    def _aba(self, i):
        self._pagina_faixa(i)
        if not self.rolagem.isVisible():
            self.recolher_faixa()
        QTimer.singleShot(0, self.ajustar_compacto)

    def recolher_faixa(self):
        visivel = not self.rolagem.isVisible()
        self.rolagem.setVisible(visivel)
        self.a["recolher"].setData(0xE70E if visivel else 0xE70D)
        self.a["recolher"].setIcon(icone(self.a["recolher"].data()))
        self.a["recolher"].setText(tr("Esconder a faixa") if visivel else tr("Mostrar a faixa"))

    def tela_cheia(self):
        self.showNormal() if self.isFullScreen() else self.showFullScreen()

    def _lista(self):
        self.doca = QDockWidget(tr("Balões"), self)
        self.doca.setObjectName("doca_lista")
        self.doca.setFeatures(QDockWidget.DockWidgetMovable | QDockWidget.DockWidgetClosable)
        self.lista = QListWidget()
        self.lista.setSelectionMode(QListWidget.ExtendedSelection)
        self.lista.setIconSize(QSize(46, 26))
        self.lista.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        self.lista.itemSelectionChanged.connect(self._lista_selecionou)
        self.lista.itemDoubleClicked.connect(lambda it: self._ir_balao(it.data(Qt.UserRole), centralizar=True))
        self.lista.itemClicked.connect(lambda it: self._ir_balao(it.data(Qt.UserRole)))
        self.lista.setContextMenuPolicy(Qt.CustomContextMenu)
        self.lista.customContextMenuRequested.connect(self.menu_lista)
        self.doca.setWidget(self.lista)
        self.doca.setMinimumWidth(170)
        self.doca.visibilityChanged.connect(self.a["lista"].setChecked)
        self.addDockWidget(Qt.RightDockWidgetArea, self.doca)

    def _tabela(self):
        self.doca_tab = QDockWidget(tr("Tabela de cotas"), self)
        self.doca_tab.setObjectName("doca_tabela")
        self.doca_tab.setFeatures(QDockWidget.DockWidgetMovable | QDockWidget.DockWidgetClosable)
        t = QTableWidget(0, len(COLUNAS))
        t.setHorizontalHeaderLabels([tr(c) for c in COLUNAS])
        t.verticalHeader().setVisible(False)
        t.setSelectionBehavior(QAbstractItemView.SelectRows)
        t.setEditTriggers(QAbstractItemView.DoubleClicked | QAbstractItemView.EditKeyPressed | QAbstractItemView.AnyKeyPressed)
        cab = t.horizontalHeader()
        for c, w in enumerate((44, 50, 220, 110, 70, 70, 150, 130)):
            t.setColumnWidth(c, w)
        cab.setStretchLastSection(True)
        cab.setSectionResizeMode(QHeaderView.Interactive)
        t.setItemDelegateForColumn(6, Opcoes(TIPOS, t))
        t.setItemDelegateForColumn(7, Opcoes(ESPECIAIS, t))
        t.itemChanged.connect(self._tabela_editou)
        t.itemSelectionChanged.connect(self._tabela_selecionou)
        t.cellDoubleClicked.connect(lambda r, c: c < 2 and self._ir_balao(t.item(r, 0).data(Qt.UserRole), centralizar=True))
        t.setContextMenuPolicy(Qt.CustomContextMenu)
        t.customContextMenuRequested.connect(self.menu_tabela)
        copiar = QAction(t)
        copiar.setShortcut(QKeySequence.Copy)
        copiar.setShortcutContext(Qt.WidgetShortcut)
        copiar.triggered.connect(self.copiar_linhas)
        t.addAction(copiar)
        self.tabela = t
        self.doca_tab.setWidget(t)
        self.doca_tab.visibilityChanged.connect(self.a["tabela"].setChecked)
        self.addDockWidget(Qt.BottomDockWidgetArea, self.doca_tab)
        self.doca_tab.hide()

    def _rodape(self):
        sb = self.statusBar()
        self.chip = QLabel()
        self.chip.setObjectName("chip")
        sb.addWidget(self.chip)
        self.msg = QLabel()
        self.msg.setMinimumWidth(50)
        sb.addWidget(self.msg, 1)
        self.rot_sel = QLabel()
        self.rot_zoom = QLabel()
        self.rot_qtd = QLabel()
        for w in (self.rot_sel, self.rot_zoom, self.rot_qtd):
            sb.addPermanentWidget(w)
        self.bt_versao = QPushButton()  # aparece quando a consulta ao abrir acha versão nova
        self.bt_versao.setObjectName("primario")
        self.bt_versao.setCursor(Qt.PointingHandCursor)
        self.bt_versao.clicked.connect(lambda: self.oferecer_atualizacao(self.versao_nova, agir=True))
        self.bt_versao.hide()
        sb.addPermanentWidget(self.bt_versao)

    # --- tema e tamanho da tela
    def aplicar_tema(self, nome):
        nome = nome if nome in TEMAS else "escuro"
        T.clear()
        T.update(TEMAS[nome])
        self.cfg.setValue("tema", nome)
        app = QApplication.instance()
        app.setPalette(paleta(T))
        app.setStyleSheet(qss(T))
        for a in self.a.values():
            if a.data() is not None:
                a.setIcon(icone(a.data()))
        for b in self.botoes_sub.buttons():
            b.setIcon(icone(b.property("icone")))
        self.a["tema"].setData(0xE706 if nome == "escuro" else 0xE708)
        self.a["tema"].setIcon(icone(self.a["tema"].data()))
        self.marca.setPixmap(logo(32))
        self.setWindowIcon(icone_programa())
        barra_do_windows(self, nome == "escuro")
        self.inicio.atualizar()
        self.visor.viewport().update()
        self.visor.pintar_selecao()
        self.avisar()
        self.sincronizar_controles()
        self.atualizar_lista()

    def ajustar_a_tela(self):
        """Abre do tamanho da tela: maximizada em telas pequenas, 88 % e centralizada nas grandes."""
        tela = (self.screen() or QGuiApplication.primaryScreen()).availableGeometry()
        if tela.width() < 1600 or tela.height() < 950:
            self.showMaximized()
        else:
            w, h = int(tela.width() * 0.88), int(tela.height() * 0.9)
            self.resize(w, h)
            self.move(tela.x() + (tela.width() - w) // 2, tela.y() + (tela.height() - h) // 2)
            self.show()

    def resizeEvent(self, e):
        super().resizeEvent(e)
        if not hasattr(self, "doca"):
            return
        self.nome_app.setVisible(self.width() >= 1100)
        self.rot_arquivo.setVisible(self.width() >= 1250)
        self.doca.setMaximumWidth(max(180, int(self.width() * 0.17)))
        QTimer.singleShot(0, self.ajustar_compacto)

    def ajustar_compacto(self):
        """Se a faixa não cabe na largura da janela, os botões ficam só com o ícone (o nome aparece ao passar o mouse)."""
        i = self.paginas_faixa.currentIndex()
        if not self.compacto:
            self.larguras[i] = self.paginas_faixa.widget(i).sizeHint().width()  # medida com os nomes nos botões
        compacto = self.larguras.get(i, 0) > self.rolagem.width() - 4  # sem medida: tenta com os nomes e mede
        if compacto == self.compacto:
            return
        self.compacto = compacto
        for b in self.findChildren(QToolButton):
            if b.objectName() == "grande":
                b.setToolButtonStyle(Qt.ToolButtonIconOnly if compacto else Qt.ToolButtonTextUnderIcon)
            elif b.objectName() == "pequeno":
                b.setToolButtonStyle(Qt.ToolButtonIconOnly if compacto else Qt.ToolButtonTextBesideIcon)
        if not compacto:
            QTimer.singleShot(0, self.ajustar_compacto)  # mede de novo com os nomes e confere

    def ajuda(self):
        linhas = "".join(f"<tr><td style='padding:4px 18px 4px 0'>{tr(o)}</td>"
                         f"<td style='padding:4px 0; color:{T['destaque']}'><b>{tr(t)}</b></td></tr>" for o, t in ATALHOS)
        caixa = QMessageBox(self)
        caixa.setWindowTitle(tr("Atalhos"))
        caixa.setTextFormat(Qt.RichText)
        caixa.setText(f"<h3>{tr('Atalhos do teclado')}</h3><table>{linhas}</table>"
                      f"<p>{tr('1º clique põe o balão · 2º clique fixa a ponta da seta na cota.')}</p>")
        caixa.exec()

    def habilitar(self):
        tem = self.desenho is not None
        n = len(self.selecionados())
        for nome in ("salvar", "salvar_como", "imprimir", "fechar", "tudo", "mais", "menos", "ajustar", "real", "renumerar", "espaco",
                     "girar_esq", "girar_dir"):
            self.a[nome].setEnabled(tem)
        for nome, f in (("pdf", "pdf"), ("jpg", "jpg"), ("png", "png"), ("dwg", "dwg"), ("dxf", "dxf"), ("excel", "xlsx")):
            pode, motivo = disponivel(f)
            self.a[nome].setEnabled(tem and pode)
            if not pode:
                self.a[nome].setToolTip(tr("Indisponível: {motivo}", motivo=motivo))
        for nome in ("excluir", "restaurar", "nada"):
            self.a[nome].setEnabled(n > 0)
        for nome in ("numero", "seta"):
            self.a[nome].setEnabled(n == 1)
        for nome in ("copiar", "igualar"):
            self.a[nome].setEnabled(n > 0)
        self.a["colar"].setEnabled(n > 0 and self.estilo_copiado is not None)
        self.a["anterior"].setEnabled(tem and self.pagina > 0)
        self.a["seguinte"].setEnabled(tem and self.pagina < len(self.desenho.doc) - 1)
        self.a["zona"].setEnabled(tem)

    # --- arquivo
    def recentes(self):
        return json.loads(self.cfg.value("recentes", "[]"))

    def _encher_recentes(self):
        self.menu_recentes.clear()
        for c in [c for c in self.recentes() if Path(c).exists()][:self.op["qtd_recentes"]]:
            self.menu_recentes.addAction(icone(0xE7C3), Path(c).name, lambda c=c: self.abrir(c))
        if self.menu_recentes.isEmpty():
            self.menu_recentes.addAction(tr("Nenhum arquivo recente")).setEnabled(False)

    def abrir(self, caminho=None):
        if not caminho:
            caminho, _ = QFileDialog.getOpenFileName(self, tr("Abrir desenho"), self.cfg.value("pasta", ""),
                                                  f"{tr('Desenhos')} ({EXTENSOES});;{tr('Todos os arquivos')} (*.*)")
            if not caminho:
                return
        caminho = Path(caminho)
        if not self.pode_fechar():
            return
        self.cfg.setValue("pasta", str(caminho.parent))
        QApplication.setOverrideCursor(Qt.WaitCursor)
        try:
            novo = self.em_segundo_plano(tr("Abrindo {nome}…", nome=caminho.name), Desenho, caminho)
        except Exception as erro:
            QApplication.restoreOverrideCursor()
            QMessageBox.critical(self, tr("Mapeamento"), tr("Não consegui abrir {nome}:", nome=caminho.name) + f"\n{erro}")
            return
        QApplication.restoreOverrideCursor()
        if self.desenho:
            self.desenho.fechar()
        self.desenho, self.cache, self.sel = novo, {}, set()
        lista = [str(caminho)] + [c for c in self.recentes() if c.lower() != str(caminho).lower()]
        self.cfg.setValue("recentes", json.dumps(lista[:20]))
        self.baloes, self.zonas, proximo, self.saida = [], [], self.op["numero_inicial"], None
        self.estilo.clear()  # desenho novo nasce com o estilo padrão das Configurações
        self.estilo.update(estilo_completo(json.loads(self.cfg.value("estilo", "{}"))))
        continuando = self.projeto().exists()
        if continuando:
            dados = json.loads(self.projeto().read_text(encoding="utf-8"))
            self.baloes = [b for b in dados["baloes"] if b["pag"] < len(self.desenho.doc)]
            self.zonas = [z for z in dados.get("zonas", []) if z["pag"] < len(self.desenho.doc)]
            self.estilo.clear()
            self.estilo.update(estilo_completo(dados.get("estilo", {})))
            proximo = dados.get("proximo", 1)
            self.saida = dados.get("saida")  # arquivo do último Salvar
            rot = {int(p): g for p, g in dados.get("rotacao", {}).items() if int(p) < len(self.desenho.doc)}
            if rot:  # os balões foram gravados na folha já girada
                self.desenho.aplicar_rotacao(rot)
        self.hist, self.ih, self.ultima_marca = [], -1, None
        self._guardar()
        self.spin.setValue(proximo)
        self.alterado = False
        self.mostrar_titulo()
        self.folhas.blockSignals(True)
        self.folhas.clear()
        self.folhas.addItems([tr("{i} de {n}", i=i + 1, n=len(self.desenho.doc)) for i in range(len(self.desenho.doc))])
        self.folhas.blockSignals(False)
        self.centro.setCurrentWidget(self.visor)
        if self.lista_pedida:
            self.doca.show()
        self.pagina = -1
        self.ir_para(0)
        self.atualizar_lista()
        self.sincronizar_controles()
        self.habilitar()
        if continuando and self.baloes:
            self.msg.setText(tr("Continuando de onde parou ({n} balões)", n=len(self.baloes)))

    def fechar_desenho(self):
        if not self.desenho or not self.pode_fechar():
            return
        self.visor.cancelar()
        self.desenho.fechar()
        self.desenho, self.baloes, self.zonas, self.sel, self.cache = None, [], [], set(), {}
        self.visor.limpar()
        self.atualizar_lista()
        self.lista_pedida = self.doca.isVisible()
        self.doca.hide()
        self.doca_tab.hide()
        self.abas.button(1).setChecked(True)
        self._pagina_faixa(1)
        self.saida, self.alterado = None, False
        self.rot_arquivo.clear()
        self.rot_zoom.clear()
        self.setWindowTitle(tr("Mapeamento"))
        self.inicio.atualizar()
        self.centro.setCurrentWidget(self.inicio)
        self.habilitar()
        self.avisar()

    def closeEvent(self, e):
        if not self.pode_fechar():
            e.ignore()
            return
        if self.desenho:
            self.desenho.fechar()
        super().closeEvent(e)

    def pode_fechar(self):
        """Arquivo já salvo e com mudanças depois disso: pergunta se grava antes (os balões em si nunca se perdem)."""
        if not (self.desenho and self.saida and self.alterado):
            return True
        r = QMessageBox.question(self, tr("Mapeamento"), tr("Salvar as alterações em {nome}?", nome=Path(self.saida["destino"]).name),
                                 QMessageBox.Save | QMessageBox.Discard | QMessageBox.Cancel, QMessageBox.Save)
        if r == QMessageBox.Cancel:
            return False
        return r == QMessageBox.Discard or self.salvar()

    def mostrar_titulo(self):
        if not self.desenho:
            return
        nome = self.desenho.caminho.name
        marca = "  ●" if self.alterado else ""
        destino = f"  →  {Path(self.saida['destino']).name}" if self.saida else "  ·  " + tr("ainda não salvo")
        self.rot_arquivo.setText(f"{nome}{destino}{marca}   ")
        self.rot_arquivo.setToolTip(tr("Salvar (Ctrl+S) grava em:") + f"\n{self.saida['destino']}" if self.saida else
                                    tr("O 1º Salvar pergunta onde gravar"))
        self.setWindowTitle(f"{tr('Mapeamento')} — {nome}{' *' if self.alterado else ''}")

    def projeto(self):
        h = hashlib.md5(str(self.desenho.caminho.resolve()).lower().encode()).hexdigest()[:6]
        return PROJETOS / f"{self.desenho.caminho.stem} [{h}].baloes.json"

    def salvar_projeto(self):
        if not self.desenho:
            return
        PROJETOS.mkdir(parents=True, exist_ok=True)
        dados = {"origem": str(self.desenho.caminho), "estilo": self.estilo, "proximo": self.spin.value(), "saida": self.saida,
                 "rotacao": {str(p): g for p, g in self.desenho.rot.items()}, "zonas": self.zonas, "baloes": self.baloes}
        self.projeto().write_text(json.dumps(dados, ensure_ascii=False, indent=1), encoding="utf-8")

    def dragEnterEvent(self, e):
        if e.mimeData().hasUrls():
            e.acceptProposedAction()

    def dropEvent(self, e):
        self.abrir(e.mimeData().urls()[0].toLocalFile())

    # --- salvar, salvar como e imprimir
    def paginas_por(self, folhas):
        if folhas == "atual":
            return [self.pagina]
        if folhas == "baloes":
            return sorted({d["pag"] for d in self.baloes}) or [self.pagina]
        return list(range(len(self.desenho.doc)))

    def em_segundo_plano(self, texto, func, *args, imediato=False):
        """Roda o trabalho demorado fora da tela (o Windows não marca 'Não respondendo'); devolve o resultado ou o erro.
        imediato=True mostra o aviso antes de começar (salvar, imprimir); senão, só se passar de 0,3 s."""
        resultado = {}
        self.passo = {}
        aviso = None
        if imediato:
            aviso = Aguarde(self, texto)
            aviso.show()
            aviso.repaint()
            QApplication.processEvents()

        def trabalho():
            try:
                resultado["ok"] = func(*args)
            except BaseException as erro:  # devolve qualquer erro para a tela tratar
                resultado["erro"] = erro

        fio = threading.Thread(target=trabalho, daemon=True)
        fio.start()
        fio.join(0.05 if aviso else 0.3)  # coisa rápida nem mostra o aviso
        if fio.is_alive():
            aviso = aviso or Aguarde(self, texto)
            aviso.show()
            while fio.is_alive():
                aviso.atualizar()
                QApplication.processEvents(QEventLoop.AllEvents, 50)
                fio.join(0.03)
        if aviso:
            aviso.close()
        if "erro" in resultado:
            raise resultado["erro"]
        return resultado["ok"]

    def _gravar_com_aviso(self, o, titulo):
        try:
            return self.em_segundo_plano(tr("Salvando {nome}…", nome=o["destino"].name), self._gravar, o, imediato=True)
        except Exception as erro:
            QMessageBox.critical(self, titulo, tr("Não consegui salvar:") + f"\n{erro}\n\n" + tr("O arquivo está aberto em outro programa?"))
            return None

    def _saidas(self, o):
        """Arquivos que o salvar vai gravar (imagem e SVG saem um por folha quando são várias)."""
        destino, paginas = o["destino"], o["paginas"]
        if (FORMATOS[o["formato"]][3] == "imagem" or o["formato"] == "svg") and len(paginas) > 1:
            return [destino.with_name(f"{destino.stem} - {tr('folha')} {i + 1}{destino.suffix}") for i in paginas]
        return [destino]

    def pode_gravar(self, o, sempre):
        """Se o arquivo já existe, pergunta: substituir, salvar com outro nome (… (2)) ou cancelar.
        sempre=False (Ctrl+S): não pergunta de novo por um arquivo que já foi gravado nesta sessão."""
        existentes = [a for a in self._saidas(o) if a.exists() and (sempre or str(a) not in self.gravados)]
        if not existentes:
            return True
        caixa = QMessageBox(self)
        caixa.setIcon(QMessageBox.Warning)
        caixa.setWindowTitle(tr("Substituir arquivo?"))
        caixa.setText(tr("Já existe um arquivo com esse nome:") + "\n" + "\n".join(a.name for a in existentes[:3])
                      + ("\n…" if len(existentes) > 3 else "") + "\n\n" + tr("Deseja substituir?"))
        substituir = caixa.addButton(tr("Substituir"), QMessageBox.AcceptRole)
        outro = caixa.addButton(tr("Salvar com outro nome"), QMessageBox.ActionRole)
        caixa.addButton(tr("Cancelar"), QMessageBox.RejectRole)
        caixa.setDefaultButton(outro)
        caixa.exec()
        if caixa.clickedButton() is substituir:
            return True
        if caixa.clickedButton() is outro:
            base = o["destino"]
            for k in range(2, 1000):
                o["destino"] = base.with_name(f"{base.stem} ({k}){base.suffix}")
                if not any(a.exists() for a in self._saidas(o)):
                    return True
            o["destino"] = base
        return False

    def _salvo(self, o, arquivos):
        self.gravados.update(str(a) for a in arquivos)
        self.saida = {k: (str(v) if k == "destino" else v) for k, v in o.items() if k != "paginas"}
        self.alterado = False
        self.salvar_projeto()
        self.mostrar_titulo()
        self.msg.setText(tr("Salvo: {arquivos}", arquivos=", ".join(a.name for a in arquivos[:3]) + (" …" if len(arquivos) > 3 else "")))

    def salvar(self):
        """Ctrl+S: grava de novo no mesmo arquivo e formato. Na 1ª vez (ou se o formato ficou indisponível), vira Salvar como."""
        if not self.desenho:
            return False
        self.visor.cancelar()
        s = self.saida
        if not s or not disponivel(s["formato"])[0] or not Path(s["destino"]).parent.exists():
            return self.salvar_como(s["formato"] if s else self.op["formato_padrao"])
        o = dict(s, destino=Path(s["destino"]), paginas=self.paginas_por(s.get("folhas", "todas")))
        if not self.pode_gravar(o, sempre=False):
            return False
        arquivos = self._gravar_com_aviso(o, tr("Salvar"))
        if arquivos is None:
            return False
        self._salvo(o, arquivos)
        return True

    def salvar_como(self, formato=None):
        if not self.desenho:
            return False
        self.visor.cancelar()
        SAIDA.mkdir(parents=True, exist_ok=True)
        dlg = DialogoSalvar(self, formato or (self.saida["formato"] if self.saida else self.op["formato_padrao"]), self.saida)
        if dlg.exec() != QDialog.Accepted:
            return False
        o = dlg.opcoes()
        if not o["destino"].parent.exists():
            QMessageBox.warning(self, tr("Salvar como"), tr("A pasta não existe:") + f"\n{o['destino'].parent}")
            return False
        if o["destino"].resolve() == self.desenho.caminho.resolve():  # nunca troca o desenho do cliente sem querer
            if QMessageBox.warning(self, tr("Salvar como"), tr("Isso substitui o desenho ORIGINAL:") + f"\n{o['destino']}\n\n" + tr("Continuar?"),
                                   QMessageBox.Yes | QMessageBox.No, QMessageBox.No) != QMessageBox.Yes:
                return False
        elif not self.pode_gravar(o, sempre=True):
            return False
        arquivos = self._gravar_com_aviso(o, tr("Salvar como"))
        if arquivos is None:
            return False
        self._salvo(o, arquivos)
        if self.op["lembrar_pasta"]:
            self.cfg.setValue("pasta_saida", str(o["destino"].parent))
        caixa = QMessageBox(self)
        caixa.setWindowTitle(tr("Salvar como"))
        caixa.setText(tr("Salvo:") + "\n" + "\n".join(str(a) for a in arquivos[:6]) + ("\n…" if len(arquivos) > 6 else ""))
        abrir = caixa.addButton(tr("Abrir arquivo"), QMessageBox.AcceptRole)
        pasta = caixa.addButton(tr("Abrir pasta"), QMessageBox.ActionRole)
        caixa.addButton(tr("Fechar"), QMessageBox.RejectRole)
        caixa.exec()
        if caixa.clickedButton() is abrir:
            abrir_no_sistema(arquivos[0])
        elif caixa.clickedButton() is pasta:
            abrir_no_sistema(arquivos[0], na_pasta=True)
        return True

    def _baloneado(self, paginas):
        return baloneado(self.desenho.pdf, self.baloes, self.zonas, self.estilo, paginas)

    def _gravar(self, o):
        f, destino, paginas = o["formato"], o["destino"], o["paginas"]
        tipo = FORMATOS[f][3]
        nome_folha = lambda i: destino if len(paginas) == 1 else destino.with_name(f"{destino.stem} - {tr('folha')} {i + 1}{destino.suffix}")
        if f == "pdf":
            self._baloneado(paginas).save(destino, garbage=3, deflate=True)
            return [destino]
        if f == "xlsx":
            gravar_excel(destino, self.baloes, self.desenho.caminho, self.op["medicoes"], self.op["casas"],
                         local().toString(QDate.currentDate(), QLocale.ShortFormat))
            return [destino]
        if f == "svg":
            saidas = []
            for svg, i in zip(svg_folhas(self._baloneado(paginas)), paginas):
                nome_folha(i).write_text(svg, encoding="utf-8")
                saidas.append(nome_folha(i))
            return saidas
        if tipo == "imagem":
            doc, saidas, dpi = self._baloneado(paginas), [], o["dpi"]
            for k, (pg, i) in enumerate(zip(doc, paginas), 1):
                if pg.rect.width / 72 * dpi * pg.rect.height / 72 * dpi > 400e6:
                    raise RuntimeError(tr("A folha {n} em {dpi} dpi passa de 400 megapixels. Escolha uma resolução menor.", n=i + 1, dpi=dpi))
                img = renderizar(pg, dpi / 72, lambda a, b, k=k: self.passo.update(
                    texto=tr("Folha {i} de {n}", i=k, n=len(paginas)) + f"  ·  {100 * a // b} %"))
                img.setDotsPerMeterX(round(dpi / 0.0254))
                img.setDotsPerMeterY(round(dpi / 0.0254))
                qualidade = o["qualidade"] if f in ("jpg", "webp") else -1
                if not img.save(str(nome_folha(i)), {"jpg": "JPG", "tif": "TIFF"}.get(f, f.upper()), qualidade):
                    raise RuntimeError(tr("Falha ao gravar {arquivo}", arquivo=nome_folha(i)))
                saidas.append(nome_folha(i))
            return saidas
        return [self._gravar_cad(f, destino, paginas)]

    def _gravar_cad(self, f, destino, paginas):
        """DXF pelo motor; o DWG é esse DXF convertido (as imagens de fundo ficam ao lado do DWG)."""
        dxf = destino if f == "dxf" else self.desenho.tmp / "saida.dxf"
        gravar_cad(self.desenho, self.baloes, self.zonas, self.estilo, paginas, dxf, imagens=(destino.parent, destino.stem))
        if f != "dxf":
            dxf_para_dwg(dxf, destino)
        return destino

    def imprimir(self):
        if not self.desenho:
            return
        from PySide6.QtPrintSupport import QPrintDialog, QPrinter

        self.visor.cancelar()
        pr = QPrinter(QPrinter.PrinterMode.HighResolution)
        r = self.desenho.doc[self.pagina].rect
        pr.setPageOrientation(QPageLayout.Landscape if r.width > r.height else QPageLayout.Portrait)
        n = len(self.desenho.doc)
        pr.setFromTo(1, n)
        dlg = QPrintDialog(pr, self)
        dlg.setMinMax(1, n)
        if dlg.exec() != QDialog.Accepted:
            return
        paginas = list(range(pr.fromPage() - 1, pr.toPage())) if pr.printRange() == QPrinter.PrintRange.PageRange else list(range(n))
        dpi = min(pr.resolution(), 300)

        def preparar():
            doc = self._baloneado(paginas)
            imagens = []
            for k, pg in enumerate(doc, 1):
                self.passo["texto"] = tr("Folha {i} de {n}", i=k, n=len(paginas))
                imagens.append(renderizar(pg, dpi / 72))
            return imagens

        imagens = self.em_segundo_plano(tr("Preparando a impressão…"), preparar, imediato=True)
        QApplication.setOverrideCursor(Qt.WaitCursor)
        try:
            p = QPainter(pr)
            for k, img in enumerate(imagens):
                if k:
                    pr.newPage()
                area = p.viewport()
                tam = img.size().scaled(area.size(), Qt.KeepAspectRatio)
                p.drawImage(QRectF(area.x() + (area.width() - tam.width()) / 2, area.y() + (area.height() - tam.height()) / 2,
                                   tam.width(), tam.height()), img)
            p.end()
        finally:
            QApplication.restoreOverrideCursor()
        self.msg.setText(tr("Enviado para a impressora: {n} folha(s).", n=len(paginas)))

    # --- folhas
    def ir_para(self, i):
        if not self.desenho or not 0 <= i < len(self.desenho.doc) or i == self.pagina:
            return
        self.visor.cancelar()
        self.pagina = i
        if i not in self.cache:
            QApplication.setOverrideCursor(Qt.WaitCursor)
            try:
                pag = self.desenho.doc[i]
                escala = min(6.0, PIXELS_MAX / max(pag.rect.width, pag.rect.height))
                img = self.em_segundo_plano(tr("Carregando a folha {n}…", n=i + 1), renderizar, pag, escala)
            finally:
                QApplication.restoreOverrideCursor()
            if len(self.cache) >= 2:
                self.cache.pop(next(iter(self.cache)))
            self.cache[i] = (QPixmap.fromImage(img), escala)
        pix, escala = self.cache[i]
        self.visor.mostrar(pix, escala, self.desenho.doc[i].rect.width, self.desenho.doc[i].rect.height)
        self.folhas.blockSignals(True)
        self.folhas.setCurrentIndex(i)
        self.folhas.blockSignals(False)
        self.visor.setFocus()
        self.habilitar()
        self.avisar()

    def girar(self, graus):
        """Gira a folha atual (90 = horário); os balões dela giram junto e continuam em pé."""
        if not self.desenho:
            return
        self.visor.cancelar()
        p, r = self.pagina, self.desenho.doc[self.pagina].rect
        for d in self.baloes:
            if d["pag"] == p:
                d["x"], d["y"] = girar_ponto(d["x"], d["y"], r.width, r.height, graus)
                if d.get("px") is not None:
                    d["px"], d["py"] = girar_ponto(d["px"], d["py"], r.width, r.height, graus)
        for z in self.zonas:
            if z["pag"] == p:
                (ax, ay), (bx, by) = (girar_ponto(z["rect"][0], z["rect"][1], r.width, r.height, graus),
                                      girar_ponto(z["rect"][2], z["rect"][3], r.width, r.height, graus))
                z["rect"] = [min(ax, bx), min(ay, by), max(ax, bx), max(ay, by)]
        rot = dict(self.desenho.rot)
        rot[p] = rot.get(p, 0) + graus
        self.em_segundo_plano(tr("Girando a folha…"), self.desenho.aplicar_rotacao, rot)
        self.cache.pop(p, None)
        self.pagina = -1
        self.ir_para(p)
        self.mudou()

    def tamanho_real(self):
        self.visor.zoom(self.visor.logicalDpiX() / 72 / self.visor.transform().m11())

    def mostrar_zoom(self):
        self.rot_zoom.setText(tr("Zoom {z} %", z=f"{self.visor.transform().m11() / (self.visor.logicalDpiX() / 72) * 100:.0f}"))

    # --- seleção
    def selecionados(self):
        return [d for d in self.baloes if id(d) in self.sel]

    def selecionar(self, dicts, somar=False):
        self.sel = (self.sel if somar else set()) | {id(d) for d in dicts}
        self.ultima_marca = None
        self.visor.pintar_selecao()
        self._mostrar_selecao()
        self.sincronizar_controles()
        self.habilitar()
        self.avisar()

    def alternar(self, d):
        if id(d) in self.sel:
            self.selecionar([b for b in self.selecionados() if b is not d])
        else:
            self.selecionar([d], somar=True)

    def selecionar_tudo(self):
        self.visor.cancelar()
        self.selecionar([d for d in self.baloes if d["pag"] == self.pagina])

    # --- balões
    def proximo(self):
        return self.spin.value()

    def _proximo_sem_zona(self):
        return max((b["n"] for b in self.baloes if not b.get("zona")), default=0) + 1

    def zona_em(self, pag, x, y):
        """Zona que contém o ponto (a menor, se uma estiver dentro da outra)."""
        dentro = [z for z in self.zonas if z["pag"] == pag and z["rect"][0] <= x <= z["rect"][2] and z["rect"][1] <= y <= z["rect"][3]]
        return min(dentro, key=lambda z: (z["rect"][2] - z["rect"][0]) * (z["rect"][3] - z["rect"][1]), default=None)

    def novo_balao(self, x, y):
        """Balão que um clique em (x, y) põe. Sem zonas: o próximo nº. Com zonas: o próximo da zona (1.1, 1.2…);
        fora de todas as zonas não entra balão (devolve None)."""
        d = {"pag": self.pagina, "x": x, "y": y, "px": x, "py": y}
        if not self.zonas:
            return dict(d, n=self.proximo())
        z = self.zona_em(self.pagina, x, y)
        if not z:
            return None
        return dict(d, zona=z["n"], n=max((b["n"] for b in self.baloes if b.get("zona") == z["n"]), default=0) + 1)

    def criar_zona(self, area):
        n = max((z["n"] for z in self.zonas), default=0) + 1
        self.zonas.append({"n": n, "pag": self.pagina, "rect": [area.left(), area.top(), area.right(), area.bottom()]})
        self.visor.recarregar()
        self.mudou()
        self.msg.setText(tr("Zona {n} criada: os balões dentro dela serão {n}.1, {n}.2…", n=n))

    def menu_zona(self, z, onde):
        m = QMenu(self)
        m.addAction(icone(0xE8AC), tr("Mudar o número da zona ({n})…", n=id_zona(z["n"])), lambda: self.renumerar_zona(z))
        m.addAction(icone(0xE70F), tr("Dar um nome à zona…"), lambda: self.nomear_zona(z))
        m.addAction(icone(0xE8B3), tr("Selecionar os balões da zona"),
                    lambda: self.selecionar([b for b in self.baloes if b.get("zona") == z["n"]]))
        m.addSeparator()
        m.addAction(icone(0xE74D), tr("Excluir a zona {n}", n=z["n"]), lambda: self.excluir_zona(z))
        m.exec(onde)

    def modo_zona(self, ligado):
        if ligado and self.visor.pendente:
            self.visor.cancelar()
        self.avisar()

    def menu_vazio(self, onde):
        """Botão direito sem arrastar, fora de balão e de zona."""
        a = self.a
        m = QMenu(self)
        for nome in ("tudo", "colar", None, "ajustar", "real", None, "zona", None, "tabela"):
            m.addSeparator() if nome is None else m.addAction(a[nome])
        m.exec(onde)

    def _balao_do_id(self, ident):
        return next((b for b in self.baloes if id(b) == ident), None)

    def menu_lista(self, pos):
        it = self.lista.itemAt(pos)
        d = it and self._balao_do_id(it.data(Qt.UserRole))
        if not d:
            return
        if id(d) not in self.sel:
            self.selecionar([d])
        m = QMenu(self)
        m.addAction(icone(0xE80A), tr("Ir ao balão"), lambda: self._ir_balao(id(d), centralizar=True))
        m.addAction(icone(0xE8AC), tr("Mudar o número ({n})…", n=rotulo(d)), lambda: self.mudar_numero(d))
        m.addSeparator()
        for nome in ("copiar", "colar", "restaurar", None, "excluir"):
            m.addSeparator() if nome is None else m.addAction(self.a[nome])
        m.exec(self.lista.viewport().mapToGlobal(pos))

    def menu_tabela(self, pos):
        it = self.tabela.itemAt(pos)
        d = it and self._balao_do_id(it.data(Qt.UserRole))
        if not d:
            return
        if id(d) not in self.sel:
            self.selecionar([d])
        m = QMenu(self)
        m.addAction(icone(0xE80A), tr("Ir ao balão"), lambda: self._ir_balao(id(d), centralizar=True))
        m.addAction(icone(0xE8AC), tr("Editar a cota"), lambda: self.editar_na_tabela(d))
        for titulo, campo_, opcoes in (("Tipo", "tipo", TIPOS), ("Especial", "especial", ESPECIAIS)):
            sub = m.addMenu(tr(titulo))
            for o in opcoes:
                sub.addAction(tr(o) or "—", lambda c=campo_, v=o: self.marcar_selecionados(c, v))
        m.addSeparator()
        m.addAction(icone(0xE8C8), tr("Copiar linhas"), self.copiar_linhas, QKeySequence.Copy)
        m.addSeparator()
        m.addAction(self.a["excluir"])
        m.exec(self.tabela.viewport().mapToGlobal(pos))

    def marcar_selecionados(self, campo_, valor):
        for d in self.selecionados():
            if valor:
                d[campo_] = valor
            else:
                d.pop(campo_, None)
        self.mudou()

    def copiar_linhas(self):
        """Linhas selecionadas da tabela como texto separado por tabulação (cola no Excel)."""
        t = self.tabela
        linhas = sorted({i.row() for i in t.selectedIndexes()})
        texto = "\n".join("\t".join(t.item(r, c).text() for c in range(t.columnCount())) for r in linhas)
        if texto:
            QApplication.clipboard().setText(texto)

    def nomear_zona(self, z):
        nome, ok = QInputDialog.getText(self, tr("Nome da zona"), tr("Nome que aparece na etiqueta (vazio = automático):"),
                                        text=z.get("nome", ""))
        if not ok:
            return
        if nome.strip():
            z["nome"] = nome.strip()
        else:
            z.pop("nome", None)
        self.visor.recarregar()
        self.mudou()

    def renumerar_zona(self, z):
        n, ok = QInputDialog.getInt(self, tr("Número da zona"), tr("Novo número da zona:"), z["n"], 1, 999)
        if not ok or n == z["n"]:
            return
        outra = next((o for o in self.zonas if o["n"] == n), None)  # número já usado: as duas trocam
        for b in self.baloes:
            if b.get("zona") == z["n"]:
                b["zona"] = -1
            elif outra and b.get("zona") == n:
                b["zona"] = z["n"]
        for b in self.baloes:
            if b.get("zona") == -1:
                b["zona"] = n
        if outra:
            outra["n"] = z["n"]
        z["n"] = n
        self.visor.recarregar()
        self.mudou()

    def excluir_zona(self, z):
        dela = [b for b in self.baloes if b.get("zona") == z["n"]]
        if dela and QMessageBox.question(self, tr("Excluir"), tr("Excluir a zona {n} e os {k} balões dela?", n=z["n"], k=len(dela))) != QMessageBox.Yes:
            return
        self.zonas = [o for o in self.zonas if o is not z]
        self.baloes = [b for b in self.baloes if b.get("zona") != z["n"]]
        self.sel = set()
        self.visor.recarregar()
        self.mudou(recalcular=True)

    def colocado(self, d):
        cota = self.desenho.ler_cota(d["pag"], d["px"], d["py"], self.op["raio_cota"] * MM) if self.op["ler_cota"] else ""
        if cota:
            d["cota"] = cota
        if self.op["tipo_padrao"] != "Dimensional":
            d["tipo"] = self.op["tipo_padrao"]
        self.baloes.append(d)
        if not d.get("zona"):
            self.spin.setValue(d["n"] + 1)
        self.mudou()
        if cota:
            self.msg.setText(tr("Balão {n}: cota lida do desenho → {cota}  (confira na tabela de cotas)", n=rotulo(d), cota=cota))

    def mudou(self, recalcular=False, marca=None):
        if recalcular:
            self.spin.setValue(self._proximo_sem_zona())
        self._guardar(marca)
        self.visor.nav.update()
        self.alterado = True
        self.mostrar_titulo()
        self.salvar_projeto()
        self.atualizar_lista()
        self.habilitar()
        self.avisar()

    def _guardar(self, marca=None):
        foto = json.dumps({"b": self.baloes, "e": self.estilo, "r": self.desenho.rot if self.desenho else {}, "z": self.zonas})
        if marca and marca == self.ultima_marca and self.ih == len(self.hist) - 1 and self.ih > 0:
            self.hist[self.ih] = foto  # vários passos do mesmo ajuste = um só Desfazer
        else:
            del self.hist[self.ih + 1:]
            self.hist.append(foto)
            self.ih = len(self.hist) - 1
        self.ultima_marca = marca

    def voltar(self, passo):
        if self.visor.pendente:
            self.visor.cancelar()
            return
        if not 0 <= self.ih + passo < len(self.hist):
            return
        self.ih += passo
        self.ultima_marca = None
        foto = json.loads(self.hist[self.ih])
        rot = {int(p): g for p, g in foto.get("r", {}).items()}
        if self.desenho and rot != self.desenho.rot:  # o passo desfeito girou a folha
            self.desenho.aplicar_rotacao(rot)
            self.cache, self.pagina = {}, -1
            self.ir_para(max(0, min(self.folhas.currentIndex(), len(self.desenho.doc) - 1)))
        self.baloes = foto["b"]
        self.zonas = foto.get("z", [])
        self.estilo.clear()
        self.estilo.update(foto["e"])
        self.alterado = True
        self.mostrar_titulo()
        self.sel = set()
        self.spin.setValue(self._proximo_sem_zona())
        self.visor.recarregar()
        self.visor.atualizar_todos()
        self.salvar_projeto()
        self.atualizar_lista()
        self.sincronizar_controles()
        self.habilitar()
        self.avisar()

    def excluir(self):
        alvo = self.selecionados()
        if not alvo:
            return
        if self.op["confirmar_excluir"] and QMessageBox.question(
                self, tr("Excluir"), tr("Excluir {n} balão(ões)?", n=len(alvo))) != QMessageBox.Yes:
            return
        ids = {id(d) for d in alvo}
        self.baloes = [d for d in self.baloes if id(d) not in ids]
        self.sel = set()
        self.visor.recarregar()
        self.mudou(recalcular=True)
        self.sincronizar_controles()

    def mudar_numero(self, d):
        n, ok = QInputDialog.getInt(self, tr("Número do balão"), tr("Novo número:"), d["n"], 1, 9999)
        if not ok or n == d["n"]:
            return
        outro = next((b for b in self.baloes if b["n"] == n and b.get("zona") == d.get("zona")), None)
        if outro:
            if QMessageBox.question(self, tr("Número do balão"), tr("O balão {n} já existe. Trocar os dois números?",
                                                                    n=rotulo(dict(d, n=n)))) != QMessageBox.Yes:
                return
            outro["n"] = d["n"]
        d["n"] = n
        self.visor.atualizar_todos()
        self.mudou(recalcular=True)

    def renumerar(self):
        for zona in {b.get("zona") for b in self.baloes}:  # cada zona recomeça do 1 (1.1, 1.2…)
            for i, d in enumerate(sorted((b for b in self.baloes if b.get("zona") == zona), key=ordem_balao), 1):
                d["n"] = i
        self.visor.atualizar_todos()
        self.mudou(recalcular=True)

    def abrir_espaco(self):
        sel = self.selecionados()
        n, ok = QInputDialog.getInt(self, tr("Inserir número"), tr("Abrir espaço a partir do nº (este e os seguintes somam 1):"),
                                    sel[0]["n"] if sel else self.spin.value(), 1, 9999)
        if not ok:
            return
        zona = sel[0].get("zona") if sel else None  # com zona, o espaço abre só dentro dela
        for d in self.baloes:
            if d["n"] >= n and d.get("zona") == zona:
                d["n"] += 1
        self.visor.atualizar_todos()
        self.mudou()
        if not zona:
            self.spin.setValue(n)
        self.selecionar([])

    # --- lista e tabela
    def atualizar_lista(self):
        contagem = {}
        for d in self.baloes:
            contagem[rotulo(d)] = contagem.get(rotulo(d), 0) + 1
        ordem = sorted(self.baloes, key=ordem_balao)
        self.lista.blockSignals(True)
        self.lista.clear()
        for d in ordem:
            est = efetivo(d, self.estilo)
            texto = (" " + tr("folha {n}", n=d["pag"] + 1) + ("   " + tr("repetido") if contagem[rotulo(d)] > 1 else "")
                     + ("   ◆" if d.get("estilo") else ""))
            item = QListWidgetItem(icone_imagem(amostra(est, 46, 26, rotulo(d), papel=True)), texto)
            if contagem[rotulo(d)] > 1:
                item.setForeground(QColor(T["alerta"]))
            item.setData(Qt.UserRole, id(d))
            item.setToolTip((d.get("cota") or "") + ("\n◆ = " + tr("estilo próprio") if d.get("estilo") else ""))
            self.lista.addItem(item)
        self.lista.blockSignals(False)
        self.doca.setWindowTitle(f"{tr('Balões')}  ·  {len(self.baloes)}")
        self._tab_ocupada = True
        t = self.tabela
        t.setRowCount(len(ordem))
        sep = local().decimalPoint() if self.op["separador"] == "auto" else self.op["separador"]
        for r, d in enumerate(ordem):
            mn, mx = limites(d.get("cota", ""), d.get("tol", ""))
            valores = [rotulo(d), str(d["pag"] + 1), d.get("cota", ""), d.get("tol", ""), numero_br(mn, sep, self.op["casas"]),
                       numero_br(mx, sep, self.op["casas"]), tr(d.get("tipo", "Dimensional")), tr(d.get("especial", "")), d.get("obs", "")]
            for c, v in enumerate(valores):
                it = QTableWidgetItem(v)
                it.setData(Qt.UserRole, id(d))
                if CAMPOS[c] is None:
                    it.setFlags(it.flags() & ~Qt.ItemIsEditable)
                    it.setTextAlignment(Qt.AlignCenter)
                    it.setForeground(QColor(T["apagado"]))
                if c == 0 and contagem[rotulo(d)] > 1:
                    it.setForeground(QColor(T["alerta"]))
                if c == 7 and v:
                    it.setForeground(QColor(T["alerta"]))
                t.setItem(r, c, it)
        self._tab_ocupada = False
        self.doca_tab.setWindowTitle(tr("Tabela de cotas  ·  {x} de {n} preenchidas", x=sum(1 for d in self.baloes if d.get("cota")),
                                        n=len(self.baloes)))
        self._mostrar_selecao()

    def _mostrar_selecao(self):
        self.lista.blockSignals(True)
        for i in range(self.lista.count()):
            it = self.lista.item(i)
            it.setSelected(it.data(Qt.UserRole) in self.sel)
        self.lista.blockSignals(False)
        self.tabela.blockSignals(True)
        self.tabela.clearSelection()
        modo = self.tabela.selectionMode()
        self.tabela.setSelectionMode(QAbstractItemView.MultiSelection)
        for r in range(self.tabela.rowCount()):
            it = self.tabela.item(r, 0)
            if it and it.data(Qt.UserRole) in self.sel:
                self.tabela.selectRow(r)
        self.tabela.setSelectionMode(modo)
        self.tabela.blockSignals(False)

    def _lista_selecionou(self):
        ids = {it.data(Qt.UserRole) for it in self.lista.selectedItems()}
        self.selecionar([d for d in self.baloes if id(d) in ids])

    def _tabela_selecionou(self):
        if self._tab_ocupada:
            return
        ids = {self.tabela.item(i.row(), 0).data(Qt.UserRole) for i in self.tabela.selectionModel().selectedRows()}
        self.selecionar([d for d in self.baloes if id(d) in ids])

    def _tabela_editou(self, it):
        if self._tab_ocupada or CAMPOS[it.column()] is None:
            return
        d = next((b for b in self.baloes if id(b) == it.data(Qt.UserRole)), None)
        if not d:
            return
        valor = it.text().strip()
        campo_ = CAMPOS[it.column()]
        if campo_ in ("tipo", "especial"):  # a opção traduzida volta a ser gravada em português
            valor = {tr(o): o for o in (TIPOS if campo_ == "tipo" else ESPECIAIS)}.get(valor, valor)
        if valor:
            d[campo_] = valor
        else:
            d.pop(campo_, None)
        QTimer.singleShot(0, lambda: self.mudou(marca=f"tab:{id(d)}:{campo_}"))  # depois que a edição da célula termina

    def editar_na_tabela(self, d):
        self.doca_tab.show()
        for r in range(self.tabela.rowCount()):
            if self.tabela.item(r, 0).data(Qt.UserRole) == id(d):
                self.tabela.setCurrentCell(r, 2)
                self.tabela.editItem(self.tabela.item(r, 2))

    def _ir_balao(self, ident, centralizar=False):
        d = next((b for b in self.baloes if id(b) == ident), None)
        if not d:
            return
        if d["pag"] != self.pagina:
            self.ir_para(d["pag"])
            centralizar = True
        if centralizar:
            self.visor.centerOn(QPointF(d["x"], d["y"]))

    # --- estilo
    def escopo(self):
        """A aba Estilo muda os selecionados; sem seleção, todos os balões do desenho (e os próximos)."""
        return "sel" if self.sel else "todos"

    def estilo_mostrado(self):
        sel = self.selecionados()
        return efetivo(sel[0], self.estilo) if sel else dict(self.estilo)

    def aplicar(self, chave, valor):
        if self._sincronizando:
            return
        escopo = self.escopo()
        if escopo == "sel":
            for d in self.selecionados():
                d.setdefault("estilo", {})[chave] = valor
        else:
            self.estilo[chave] = valor
            for d in self.baloes:
                d.get("estilo", {}).pop(chave, None)
        self._limpar_estilos()
        self.visor.atualizar_todos()
        self.sincronizar_controles()
        if self.desenho:
            self.mudou(marca=f"{escopo}:{chave}")

    def _limpar_estilos(self):
        for d in self.baloes:  # estilo igual ao do desenho não precisa ficar guardado no balão
            est = d.get("estilo")
            if est is not None:
                for k in [k for k, v in est.items() if v == self.estilo.get(k)]:
                    del est[k]
                if not est:
                    del d["estilo"]

    def estilo_para_os_proximos(self, novo):
        """Estilo padrão das Configurações: os balões já postos ficam como estão; muda só os próximos."""
        mudou = {k: v for k, v in novo.items() if self.estilo.get(k) != v}
        if not mudou:
            return
        for d in self.baloes:
            for k in mudou:
                d.setdefault("estilo", {}).setdefault(k, self.estilo[k])
        self.estilo.update(mudou)
        self._limpar_estilos()
        self.visor.atualizar_todos()
        self.sincronizar_controles()
        if self.desenho:
            self.mudou()

    def _escolher_cor(self, chave):
        cor = QColorDialog.getColor(QColor(self.estilo_mostrado()[chave]), self, tr("Escolher cor"))
        if cor.isValid():
            self.aplicar(chave, cor.name())

    def mostrar_previa(self, chave=None, valor=None, nome=None):
        """Prévia do balão: como está, ou como fica com a opção que está sob o mouse. No submenu Zonas, a prévia da zona."""
        if self.sub_estilo.currentIndex() == 2:
            self.previa.setPixmap(amostra_zona(dict(ZONA), 108, 66))
            self.rot_previa.setText(tr("Todas as zonas"))
            return
        est = self.estilo_mostrado()
        if chave:
            est[chave] = valor
            if chave == "cor_fundo":
                est["preenchido"] = True
        self.previa.setPixmap(amostra(est, 108, 66, "12", papel=True))
        n = len(self.sel)
        self.rot_previa.setText(tr("Com: {nome}", nome=nome or valor) if chave else
                                tr("Selecionados ({n})", n=n) if n else tr("Todos os balões"))

    def sincronizar_controles(self):
        """Mostra nos controles da aba Estilo o estilo do 1º selecionado (ou o padrão), com as miniaturas de cada opção."""
        self._sincronizando = True
        base = self.estilo_mostrado()
        for chave, w in list(self.ctl.items()) + self.ctl_extra:
            v = base[chave]
            if isinstance(w, QComboBox):
                w.setCurrentIndex(w.findData(v))
                foco = "ponta" if chave in ("ponta", "tipo_linha") else "balao"
                for i in range(w.count()):
                    w.setItemIcon(i, icone_imagem(amostra(dict(base, **{chave: w.itemData(i)}), 92, 50, papel=True, foco=foco)))
            elif isinstance(w, QDoubleSpinBox):
                w.setValue(v)
            elif isinstance(w, QCheckBox):
                w.setChecked(v)
            else:
                w.setStyleSheet(f"QToolButton#cor {{ background: {v}; }}")
        for chave, w in self.zctl.items():
            v = ZONA[chave]
            if isinstance(w, QComboBox):
                w.setCurrentIndex(max(w.findData(v), 0))
            elif isinstance(w, QDoubleSpinBox):
                w.setValue(v)
            elif isinstance(w, QCheckBox):
                w.setChecked(bool(v))
            else:
                w.setStyleSheet(f"QToolButton#cor {{ background: {v}; }}")
        self._sincronizando = False
        self.mostrar_previa()

    def copiar_estilo(self):
        sel = self.selecionados()
        if sel:
            self.estilo_copiado = efetivo(sel[0], self.estilo)
            self.habilitar()
            self.msg.setText(tr("Estilo do balão {n} copiado. Selecione outros e use Colar estilo.", n=sel[0]["n"]))

    def colar_estilo(self):
        if not self.estilo_copiado:
            return
        for d in self.selecionados():
            proprio = {k: v for k, v in self.estilo_copiado.items() if v != self.estilo[k]}
            if proprio:
                d["estilo"] = proprio
            else:
                d.pop("estilo", None)
        self.visor.atualizar_todos()
        self.mudou()
        self.sincronizar_controles()

    def restaurar_estilo(self):
        for d in self.selecionados():
            d.pop("estilo", None)
        self.visor.atualizar_todos()
        self.mudou()
        self.sincronizar_controles()

    def igualar_todos(self):
        sel = self.selecionados()
        if not sel:
            return
        self.estilo.update(efetivo(sel[0], self.estilo))
        for d in self.baloes:
            d.pop("estilo", None)
        self.visor.atualizar_todos()
        self.mudou()
        self.sincronizar_controles()

    # --- configurações
    def ler_opcoes(self):
        for k, padrao in PADROES.items():
            try:
                self.op[k] = type(padrao)(self.cfg.value(k, padrao, type=type(padrao)))
            except (TypeError, ValueError):
                self.op[k] = padrao
        ZONA.update({k[5:]: v for k, v in self.op.items() if k.startswith("zona_")})

    def configuracoes(self):
        dlg = DialogoConfig(self)
        if dlg.exec() != QDialog.Accepted:
            return
        v = dlg.valores()
        for k in PADROES:
            self.cfg.setValue(k, v[k])
        novo = dlg.estilo_padrao()
        if novo != estilo_completo(json.loads(self.cfg.value("estilo", "{}"))):
            self.cfg.setValue("estilo", json.dumps(novo))
            self.estilo_para_os_proximos(novo)
        if v["pasta_saida"]:
            self.cfg.setValue("pasta_saida", v["pasta_saida"])
        self.ler_opcoes()
        if v["tema"] != self.cfg.value("tema", "escuro"):
            self.aplicar_tema(v["tema"])
        self.atualizar_lista()
        self.visor.recarregar()  # zonas e balões com o estilo novo
        self.visor.atualizar_todos()
        self.sincronizar_controles()
        if v["idioma"] != IDIOMA[0]:
            antes = IDIOMA[0]
            self.cfg.setValue("idioma", v["idioma"])
            carregar_idioma(v["idioma"])  # a pergunta já sai no idioma novo
            agora = QMessageBox.question(self, tr("Mapeamento"), tr("O idioma muda quando o programa reinicia. Reiniciar agora?"),
                                         QMessageBox.Yes | QMessageBox.No, QMessageBox.Yes) == QMessageBox.Yes
            carregar_idioma(antes)  # até reiniciar, a tela segue toda no idioma de antes
            if agora and self.pode_fechar():
                self.alterado = False
                reiniciar_programa(self.desenho.caminho if self.desenho else None)
                self.close()

    # --- atualizações
    def procurar_ao_abrir(self):
        """Consulta o GitHub em segundo plano, no máximo 1 vez a cada 20 h; sem internet, tenta na próxima abertura."""
        if not self.op["atualizar_auto"] or time.time() - float(self.cfg.value("ultima_consulta", 0) or 0) < 20 * 3600:
            return
        resultado = {}

        def consultar():
            try:
                resultado["info"] = ultima_versao()
            except Exception:
                pass

        fio = threading.Thread(target=consultar, daemon=True)
        fio.start()

        def ver():
            if fio.is_alive():
                QTimer.singleShot(500, ver)
                return
            info = resultado.get("info")
            if not info:
                return
            self.cfg.setValue("ultima_consulta", time.time())
            if not tem_versao_nova(info) or info["versao"] == self.cfg.value("pular_versao", ""):
                return
            self.versao_nova = info
            self.bt_versao.setText("⬆ " + tr("Versão {v} disponível", v=info["versao"]))
            self.bt_versao.show()
            if not self.desenho and not QApplication.activeModalWidget():  # sem desenho aberto, já pergunta
                self.oferecer_atualizacao(info, agir=True)

        QTimer.singleShot(500, ver)

    def oferecer_atualizacao(self, info, agir=False):
        """Mostra a versão nova; devolve a escolha. agir=True já atualiza quando a escolha é atualizar."""
        dlg = DialogoAtualizacao(self, info)
        dlg.exec()
        if dlg.escolha == "pular":
            self.cfg.setValue("pular_versao", info["versao"])
            self.bt_versao.hide()
        elif dlg.escolha == "atualizar" and agir:
            self.atualizar_programa(info)
        return dlg.escolha

    def atualizar_programa(self, info):
        """Instalado no Windows: baixa o instalador, confere a assinatura do autor, fecha e instala (ele abre o programa de novo).
        Portátil, Mac e Linux (ou cópia sem a chave do autor): abre a página da versão no navegador."""
        if not instala_sozinho(info):
            QDesktopServices.openUrl(QUrl(info["pagina"]))
            return
        if not self.pode_fechar():
            return
        destino = Path(tempfile.gettempdir()) / f"Mapeamento-{info['versao']}-Setup.exe"
        try:
            self.em_segundo_plano(tr("Baixando a versão {v}…", v=info["versao"]),
                                  lambda: baixar_conferido(info, destino, self.passo), imediato=True)
        except assinatura.SemAssinatura:
            destino.unlink(missing_ok=True)
            QMessageBox.warning(self, tr("Atualizações"), tr(
                "A versão {v} não tem a assinatura do autor, então não foi instalada. "
                "Por segurança, o programa só instala versões assinadas.", v=info["versao"]))
            return
        except assinatura.AssinaturaInvalida:
            destino.unlink(missing_ok=True)
            QMessageBox.warning(self, tr("Atualizações"), tr(
                "A assinatura da versão {v} não confere, então ela não foi instalada. "
                "Por segurança, o programa só instala versões assinadas.", v=info["versao"]))
            return
        except Exception as erro:
            destino.unlink(missing_ok=True)
            QMessageBox.warning(self, tr("Atualizações"), tr("Não consegui baixar a atualização:") + f"\n{erro}")
            return
        subprocess.Popen([str(destino), "/SILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/REABRIR=1"])
        self.alterado = False
        self.close()

    def avisar(self):
        n = len(self.selecionados())
        self.rot_sel.setText(tr("{n} selecionado(s)", n=n) if n else "")
        self.rot_qtd.setText(tr("{n} balões", n=len(self.baloes)))
        p = self.proximo()
        aviso = "   ⚠ " + tr("esse número já existe") if any(b["n"] == p and not b.get("zona") for b in self.baloes) else ""
        if not self.desenho:
            chip, cor = "", T["texto"]
            texto = tr("Abra um desenho (Ctrl+O) ou arraste o arquivo para a janela.")
        elif self.a["zona"].isChecked():
            chip, cor = tr("Nova zona"), T["destaque"]
            texto = tr("Arraste na folha para desenhar a zona  ·  Esc cancela")
        elif self.visor.pendente:
            chip, cor = tr("Seta"), T["destaque"]
            texto = tr("Clique na cota para fixar a ponta da seta  ·  Esc ou botão direito cancela")
        elif self.zonas and not n:
            chip, cor = tr("Zonas"), T["texto"]
            texto = tr("Clique dentro de uma zona para pôr o balão  ·  botão direito e arraste cria outra zona  ·  roda = zoom")
        elif n:
            chip, cor = tr("{n} selecionado(s)", n=n), T["editar"]
            texto = tr("Arraste para mover · setas do teclado movem · aba Estilo muda a aparência · Delete exclui · "
                       "clique no vazio põe o balão {n}{aviso} · Esc tira a seleção", n=p, aviso=aviso)
        else:
            chip, cor = f"{tr('Balão')} {p}", T["texto"]
            texto = tr("Clique no vazio para pôr o balão {n}{aviso}  ·  clique num balão para selecionar  ·  "
                       "arraste no vazio para selecionar vários  ·  roda = zoom", n=p, aviso=aviso)
        if self.desenho and not self.op["dicas"] and not self.visor.pendente and not self.a["zona"].isChecked():
            texto = aviso.strip()  # dicas de uso desligadas nas Configurações: só o aviso, se houver
        self.chip.setText(chip)
        self.chip.setVisible(bool(chip))
        self.chip.setStyleSheet(f"color: {cor};")
        self.msg.setText(texto)


def abrir_no_sistema(caminho, na_pasta=False):
    """Abre o arquivo no programa padrão, ou a pasta com ele marcado (Windows, Mac e Linux)."""
    if sys.platform == "win32":
        if na_pasta:
            subprocess.Popen(["explorer", "/select,", str(caminho)])
        else:
            os.startfile(caminho)
    elif sys.platform == "darwin":
        subprocess.Popen(["open", "-R", str(caminho)] if na_pasta else ["open", str(caminho)])
    else:
        subprocess.Popen(["xdg-open", str(Path(caminho).parent if na_pasta else caminho)])


def reiniciar_programa(arquivo=None):
    """Abre o programa de novo (para valer o idioma novo); quem chama fecha esta janela depois."""
    args = [] if getattr(sys, "frozen", False) else [str(Path(__file__).resolve())]
    QProcess.startDetached(sys.executable, args + ([str(arquivo)] if arquivo else []))


def barra_do_windows(janela, escura):
    """Barra de título clara ou escura no Windows 10/11, acompanhando o tema."""
    try:
        valor = ctypes.c_int(1 if escura else 0)
        ctypes.windll.dwmapi.DwmSetWindowAttribute(int(janela.winId()), 20, ctypes.byref(valor), ctypes.sizeof(valor))
    except Exception:
        pass


def main():
    try:  # identidade própria na barra de tarefas (senão, rodando pelo pythonw, aparece o ícone do Python)
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("Baloneamento.Programa")
    except Exception:
        pass
    app = QApplication(sys.argv)
    app.setApplicationName("Baloneamento")
    app.setStyle("Fusion")
    cfg = QSettings("Baloneamento", "Baloneamento")
    if not cfg.value("idioma"):  # 1ª vez: o idioma do Windows, se o programa tiver
        cfg.setValue("idioma", idioma_do_sistema())
    carregar_idioma(cfg.value("idioma"))
    if IDIOMA[0] == "ar":
        app.setLayoutDirection(Qt.RightToLeft)
    j = Janela()
    j.ajustar_a_tela()
    if os.environ.get("MAPEAMENTO_FECHAR_SOZINHO"):  # usado na montagem automática: confere que o programa empacotado abre
        QTimer.singleShot(4000, lambda: (print("abriu:", j.windowTitle(), "| idioma:", IDIOMA[0], "| textos:", len(TXT)), app.quit()))
    if len(sys.argv) > 1:
        j.abrir(sys.argv[1])
    if not os.environ.get("MAPEAMENTO_FECHAR_SOZINHO"):
        QTimer.singleShot(3000, j.procurar_ao_abrir)
    sys.exit(app.exec())


if __name__ == "__main__":
    main()
