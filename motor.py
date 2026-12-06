r"""Motor do Mapeamento: tudo o que trabalha o desenho sem janela (PDF, DXF, Excel, balões e zonas).

Usado pelo programa (baloneamento.py) e pelo site (docs/app, no navegador pelo Pyodide).
"""
import copy
import io
import json
import math
import re
import shutil
import tempfile
import zipfile
from pathlib import Path

import pymupdf

PASTA_IDIOMAS = [None]  # pasta dos xx.json; quem usa o motor preenche
CONVERSOR_DWG = [None]  # f(origem, destino): DWG → DXF; quem usa o motor preenche


def dwg_para_dxf(origem, destino):
    if CONVERSOR_DWG[0] is None:
        raise RuntimeError("DWG: sem conversor")
    CONVERSOR_DWG[0](origem, destino)


VERSAO = "1.4.0"  # o construir.ps1 e o instalador leem daqui; a release no GitHub tem de ser v + este número


MM = 72 / 25.4  # pontos do PDF por mm
# Helvetica-Bold (a "hebo" dos balões e das zonas): o get_text_length do PyMuPDF erra a largura depois de uma letra
# fora do ASCII ("Área 3"); a fonte mede certo
_HEBO = pymupdf.Font("hebo")


PONTAS = ["Seta cheia", "Seta aberta", "Ponto", "Sem ponta"]


FORMAS = ["Círculo", "Hexágono", "Losango", "Quadrado"]


LINHAS = ["Contínua", "Tracejada", "Pontilhada"]


TIPOS = ["Dimensional", "Geométrica (GD&T)", "Nota", "Material", "Visual", "Funcional"]


ESPECIAIS = ["", "CC (crítica)", "SC (significativa)", "Segurança"]


# seta = comprimento da ponta, largura_seta = abertura da ponta, linha = espessura da seta, contorno = espessura do balão
ESTILO_PADRAO = {"forma": "Círculo", "diametro": 7.0, "numero": 3.5, "contorno": 0.35, "ponta": "Seta cheia", "seta": 3.0,
                 "largura_seta": 2.0, "linha": 0.35,
                 "tipo_linha": "Contínua", "cor": "#d00000", "cor_numero": "#d00000", "preenchido": True, "cor_fundo": "#ffffff"}


EXTENSOES = "*.pdf *.dwg *.dxf *.png *.jpg *.jpeg *.tif *.tiff *.bmp *.webp"


# formato: (nome, descrição, ícone, tipo)
FORMATOS = {
    "pdf": ("PDF", "Vetorial. Para enviar, imprimir e arquivar.", 0xEA90, "vetor"),
    "jpg": ("JPEG", "Imagem leve, boa para e-mail e WhatsApp.", 0xEB9F, "imagem"),
    "png": ("PNG", "Imagem sem perda, traço nítido.", 0xEB9F, "imagem"),
    "tif": ("TIFF", "Imagem sem perda para arquivo técnico.", 0xEB9F, "imagem"),
    "webp": ("WebP", "Imagem moderna, pequena e nítida.", 0xEB9F, "imagem"),
    "bmp": ("BMP", "Imagem sem compressão.", 0xEB9F, "imagem"),
    "svg": ("SVG", "Vetorial para web e edição.", 0xE8B9, "vetor"),
    "dwg": ("DWG", "AutoCAD. Balões na camada BALOES.", 0xE8FD, "cad"),
    "dxf": ("DXF", "CAD aberto, qualquer programa.", 0xE8FD, "cad"),
    "xlsx": ("Excel", "Lista de cotas com mín/máx e OK/NOK.", 0xE9F9, "lista"),
}


IDIOMAS = {"pt": "Português", "en": "English", "es": "Español", "de": "Deutsch", "fr": "Français", "it": "Italiano",
           "nl": "Nederlands", "pl": "Polski", "cs": "Čeština", "sk": "Slovenčina", "ro": "Română", "hu": "Magyar",
           "sv": "Svenska", "fi": "Suomi", "el": "Ελληνικά", "ru": "Русский", "uk": "Українська", "tr": "Türkçe",
           "ar": "العربية", "hi": "हिन्दी", "th": "ไทย", "vi": "Tiếng Việt", "id": "Bahasa Indonesia",
           "zh": "简体中文", "ja": "日本語", "ko": "한국어"}


TXT = {}


IDIOMA = ["pt"]


def tr(texto, **kw):
    """Texto no idioma escolhido; {campos} são preenchidos depois (se a tradução errar um campo, vale o português)."""
    t = TXT.get(texto) or texto
    if not kw:
        return t
    try:
        return t.format(**kw)
    except (KeyError, IndexError, ValueError):
        return texto.format(**kw)


def carregar_idioma(codigo):
    codigo = codigo if codigo in IDIOMAS else "pt"
    IDIOMA[0] = codigo
    TXT.clear()
    arquivo = PASTA_IDIOMAS[0] / f"{codigo}.json" if PASTA_IDIOMAS[0] else None
    if codigo != "pt" and arquivo and arquivo.exists():
        TXT.update(json.loads(arquivo.read_text(encoding="utf-8")))


class Desenho:
    """O desenho aberto: PDF em memória (sem rotação) e, se veio de CAD, o DXF e a posição de cada folha no CAD."""

    def __init__(self, caminho):
        self.caminho = Path(caminho)
        self.tmp = Path(tempfile.mkdtemp(prefix="balao_"))
        try:  # se não abrir (formato, arquivo corrompido), a pasta temporária não fica para trás
            self.cad = None
            self.linhas = {}  # textos de cada folha, para ler a cota
            ext = self.caminho.suffix.lower()
            if ext in (".dwg", ".dxf"):
                doc = pymupdf.open("pdf", self._cad_para_pdf())
            elif ext == ".pdf":
                doc = pymupdf.open(self.caminho)
                if doc.needs_pass and not doc.authenticate(""):
                    raise RuntimeError(tr("PDF protegido por senha."))
            else:
                img = pymupdf.open(self.caminho)
                doc = pymupdf.open("pdf", img.convert_to_pdf())
            for pag in doc:
                if pag.rotation:
                    pag.remove_rotation()
            self.pdf = self.base = doc.tobytes(encryption=pymupdf.PDF_ENCRYPT_NONE)
            self.doc = pymupdf.open("pdf", self.pdf)
            self.rot = {}  # folha → graus no sentido horário (90, 180, 270)
            self.tamanho_base = [(p.rect.width, p.rect.height) for p in self.doc]
        except BaseException:
            shutil.rmtree(self.tmp, ignore_errors=True)
            raise

    def aplicar_rotacao(self, rot):
        """Gira as folhas a partir do desenho original; o resto do programa já recebe a folha girada (texto e traços)."""
        self.rot = {int(p): g % 360 for p, g in rot.items() if g % 360}
        doc = pymupdf.open("pdf", self.base)
        for p, g in self.rot.items():
            doc[p].set_rotation(g)
            doc[p].remove_rotation()
        self.pdf = doc.tobytes()
        self.doc = pymupdf.open("pdf", self.pdf)
        self.linhas.clear()

    def desgirar(self, pag, x, y):
        """Ponto da folha girada → mesmo ponto na folha original (para pôr o balão no lugar certo do CAD)."""
        w0, h0 = self.tamanho_base[pag]
        return {90: (y, h0 - x), 180: (w0 - x, h0 - y), 270: (w0 - y, x)}.get(self.rot.get(pag, 0), (x, y))

    def fechar(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def ler_cota(self, pag, x, y, raio=7 * MM):
        """Texto mais próximo da ponta da seta (só quando o PDF tem texto de verdade)."""
        if pag not in self.linhas:
            grupos = {}
            for w in self.doc[pag].get_text("words"):
                grupos.setdefault((w[5], w[6]), []).append(w)
            self.linhas[pag] = [(pymupdf.Rect(min(w[0] for w in ws), min(w[1] for w in ws), max(w[2] for w in ws), max(w[3] for w in ws)),
                                 " ".join(w[4] for w in ws)) for ws in grupos.values()]
        melhor, dist = "", raio
        for r, texto in self.linhas[pag]:
            if not re.search(r"\d", texto):
                continue
            dx = max(r.x0 - x, 0, x - r.x1)
            dy = max(r.y0 - y, 0, y - r.y1)
            if math.hypot(dx, dy) < dist:
                melhor, dist = texto.strip(), math.hypot(dx, dy)
        return melhor

    def _cad_para_pdf(self):
        """DWG → DXF pelo CADCraft; DXF → PDF pelo ezdxf. Uma folha por layout com desenho; sem layout, o model space."""
        import ezdxf
        from ezdxf import recover
        from ezdxf.addons.drawing import Frontend, RenderContext, config, layout
        from ezdxf.addons.drawing.pymupdf import PyMuPdfBackend, get_coordinate_output_space

        dxf = self.tmp / "desenho.dxf"
        if self.caminho.suffix.lower() == ".dwg":
            copia = self.tmp / "desenho.dwg"
            shutil.copy2(self.caminho, copia)
            dwg_para_dxf(copia, dxf)
        else:
            shutil.copy2(self.caminho, dxf)
        doc, _ = recover.readfile(str(dxf))
        folhas = [lay for lay in doc.layouts if not lay.is_modelspace and len(lay) > 1] or [doc.modelspace()]
        cfg = config.Configuration(background_policy=config.BackgroundPolicy.WHITE, color_policy=config.ColorPolicy.COLOR)
        ajuste = layout.Settings(fit_page=True)
        saida, info = pymupdf.open(), []
        for lay in folhas:
            back = PyMuPdfBackend()
            Frontend(RenderContext(doc), back, config=cfg).draw_layout(lay, finalize=True)
            if lay.is_modelspace:
                ext = ezdxf.bbox.extents(lay, fast=True)
                deitada = not ext.has_data or ext.size.x >= ext.size.y
                pagina = layout.Page(*((420, 297) if deitada else (297, 420)), layout.Units.mm, layout.Margins.all(10))
            else:
                pagina = layout.Page.from_dxf_layout(lay)
            # a mesma conta que o ezdxf faz para pôr o desenho na folha: guarda o caminho de volta (folha → CAD)
            arranjo = layout.Layout(back.player().bbox(), flip_y=True)
            final = arranjo.get_final_page(pagina, ajuste)
            aj = copy.copy(ajuste)
            aj.output_coordinate_space = get_coordinate_output_space(final)
            m = arranjo.get_placement_matrix(final, settings=aj, top_origin=True)
            escala = (m.transform((1, 0)) - m.transform((0, 0))).magnitude  # pontos por unidade do CAD
            inversa = m.copy()
            inversa.inverse()  # inverte no lugar
            info.append({"layout": lay.name, "inversa": inversa, "k": 1 / escala if escala else 1})
            saida.insert_pdf(pymupdf.open("pdf", back.get_pdf_bytes(pagina, settings=ajuste)))
        self.cad = {"dxf": dxf, "folhas": info}
        return saida.tobytes()


# estilo das zonas em uso (as Configurações preenchem); nome vazio = a palavra do idioma ("Zona")
ZONA = {"nome": "", "id": "numero", "sep": ".", "cor": "#0a6cff", "linha": "Tracejada", "espessura": 0.25,
        "pos": "dentro_esq", "etiqueta": "faixa", "texto": 3.2, "nos_arquivos": True}


POSICOES_ZONA = [("dentro_esq", "Dentro, em cima à esquerda"), ("dentro_dir", "Dentro, em cima à direita"),
                 ("fora_esq", "Fora, em cima à esquerda"), ("fora_dir", "Fora, em cima à direita"),
                 ("baixo_esq", "Dentro, embaixo à esquerda"), ("baixo_dir", "Dentro, embaixo à direita")]


ETIQUETAS_ZONA = [("faixa", "Faixa colorida"), ("caixa", "Caixa com borda"), ("texto", "Só o texto")]


def id_zona(n, ez=None):
    """Identificação da zona: 1, 2, 3… ou A, B, C… (depois do Z vem AA)."""
    if (ez or ZONA)["id"] != "letra":
        return str(n)
    letras = ""
    while n > 0:
        n, r = divmod(n - 1, 26)
        letras = chr(65 + r) + letras
    return letras


def rotulo(d):
    """Número escrito no balão: 3, ou 1.2 (A.2, A2…) quando o balão é o 2º da zona 1."""
    return f"{id_zona(d['zona'])}{ZONA['sep']}{d['n']}" if d.get("zona") else str(d["n"])


def ordem_balao(d):
    """Ordem da lista, da tabela e do Excel: primeiro os balões sem zona, depois zona por zona."""
    return (d.get("zona") or 0, d["n"], d["pag"])


def nome_zona(z, ez=None, pdf=False):
    """Etiqueta da zona: o nome próprio dela ou "Zona 1". No PDF e no CAD a fonte padrão só tem letras latinas;
    fora delas, a etiqueta vira só a identificação."""
    ez = ez or ZONA
    t = z.get("nome") or (f"{ez['nome']} {id_zona(z['n'], ez)}" if ez["nome"] else tr("Zona {n}", n=id_zona(z["n"], ez)))
    if pdf:
        try:
            t.encode("cp1252")
        except UnicodeEncodeError:
            return id_zona(z["n"], ez)
    return t


def geometria_zona(z, ez=None, larg=None):
    """Medidas da zona em pontos (iguais na tela, na prévia e nos arquivos): retângulo, traço e etiqueta."""
    ez = ez or ZONA
    x0, y0, x1, y1 = z["rect"]
    lw, fs = max(ez["espessura"], 0.05) * MM, ez["texto"] * MM
    texto = nome_zona(z, ez, pdf=larg is None)
    if larg is None:
        larg = _HEBO.text_length(texto, fs)
    w, h = larg + fs * 0.8, fs * 1.5
    pos = ez["pos"]
    x = x1 - w if pos.endswith("dir") else x0
    y = y0 - h if pos.startswith("fora") else y1 - h if pos.startswith("baixo") else y0
    tracos = {"Tracejada": (max(4.0, 8 * lw), max(2.0, 4 * lw)), "Pontilhada": (0.01, max(1.5, 3 * lw))}.get(ez["linha"])
    return {"rect": (x0, y0, x1, y1), "lw": lw, "tracos": tracos, "texto": texto, "fs": fs, "etiqueta": (x, y, w, h),
            "estilo": ez["etiqueta"], "cor": ez["cor"]}


def girar_ponto(x, y, w, h, graus):
    """Onde fica o ponto (x, y) de uma folha w × h depois de girá-la 'graus' no sentido horário."""
    return {90: (h - y, x), 180: (w - x, h - y), 270: (y, w - x)}.get(graus % 360, (x, y))


NUM = r"\d+(?:[.,]\d+)?"


def para_num(s):
    return float(s.replace(",", "."))


def limites(cota, tol):
    """(mín, máx) a partir de '25 ±0,1', '25 +0,2/-0,1', 'Ø10 H7' (não calcula ajuste ISO) ou 'máx 3'."""
    cota = (cota or "").replace("−", "-").replace("–", "-")
    cota = re.sub(r"^\s*\d+\s*[xX×]\s*", "", cota)  # "4x Ø8": o 4 é a quantidade, não a medida
    tol = (tol or "").replace("−", "-").replace("–", "-")
    m = re.search(NUM, cota)
    if not m:
        return None, None
    nom = para_num(m.group())
    resto = (cota[m.end():] + " " + tol).lower()
    if (t := re.search(r"±\s*(" + NUM + ")", resto)):
        return nom - para_num(t.group(1)), nom + para_num(t.group(1))
    sup, inf = re.search(r"\+\s*(" + NUM + ")", resto), re.search(r"-\s*(" + NUM + ")", resto)
    if sup or inf:
        return nom - (para_num(inf.group(1)) if inf else 0), nom + (para_num(sup.group(1)) if sup else 0)
    texto = (cota + " " + tol).lower()
    if "máx" in texto or "max" in texto:
        return None, nom
    if "mín" in texto or "min" in texto:
        return nom, None
    return None, None


def numero_br(v, sep=",", casas=0):
    """Número para mostrar: casas=0 tira os zeros à direita (até 4 casas)."""
    if v is None:
        return ""
    return (f"{v:.{casas}f}" if casas else f"{v:.4f}".rstrip("0").rstrip(".")).replace(".", sep)


def estilo_completo(salvo):
    """Estilo padrão completado com o que foi salvo; aceita o formato da 1ª versão (fundo, sem cor do número)."""
    salvo = dict(salvo)
    if "fundo" in salvo:
        salvo.setdefault("preenchido", salvo.pop("fundo"))
    if "cor" in salvo:
        salvo.setdefault("cor_numero", salvo["cor"])
    if "linha" in salvo:  # antes a mesma espessura valia para a seta e para o balão
        salvo.setdefault("contorno", salvo["linha"])
    if "seta" in salvo:  # antes a abertura da ponta era 2/3 do comprimento
        salvo.setdefault("largura_seta", round(salvo["seta"] * 0.66, 1))
    e = dict(ESTILO_PADRAO)
    e.update({k: v for k, v in salvo.items() if k in ESTILO_PADRAO})
    return e


def efetivo(d, padrao):
    e = dict(padrao)
    e.update(d.get("estilo", {}))
    return e


def contorno(forma, cx, cy, r):
    """Vértices do balão; None para círculo."""
    if forma == "Hexágono":
        return [(cx + r * math.cos(math.radians(a)), cy + r * math.sin(math.radians(a))) for a in range(0, 360, 60)]
    if forma == "Losango":
        r *= 1.2
        return [(cx + r, cy), (cx, cy + r), (cx - r, cy), (cx, cy - r)]
    if forma == "Quadrado":
        r *= 0.9
        return [(cx - r, cy - r), (cx + r, cy - r), (cx + r, cy + r), (cx - r, cy + r)]
    return None


def ate_a_borda(pts, cx, cy, ux, uy, r):
    """Distância do centro até a borda do balão na direção (ux, uy)."""
    if not pts:
        return r
    melhor = r * 2
    for (ax, ay), (bx, by) in zip(pts, pts[1:] + pts[:1]):
        ex, ey = bx - ax, by - ay
        den = ux * ey - uy * ex
        if abs(den) < 1e-12:
            continue
        wx, wy = ax - cx, ay - cy
        t, s = (wx * ey - wy * ex) / den, (wx * uy - wy * ux) / den
        if t >= 0 and -1e-9 <= s <= 1 + 1e-9:
            melhor = min(melhor, t)
    return melhor


def geometria(d, est):
    """Medidas em pontos do PDF: centro, contorno, número, linha de chamada e ponta (a ponta fica exatamente em px, py)."""
    cx, cy, r = d["x"], d["y"], est["diametro"] * MM / 2
    pts = contorno(est["forma"], cx, cy, r)
    texto, fs = rotulo(d) if isinstance(d["n"], int) else str(d["n"]), est["numero"] * MM
    larg = _HEBO.text_length(texto, fs)
    cabe = r * {"Losango": 1.1, "Hexágono": 1.4}.get(est["forma"], 1.5)
    if larg > cabe:
        fs *= cabe / larg
        larg = cabe
    g = {"c": (cx, cy), "r": r, "pts": pts, "lw": est["linha"] * MM, "lw_balao": est["contorno"] * MM, "texto": texto, "fs": fs,
         "larg": larg, "linha": None, "ponta": None}
    if d.get("px") is None:
        return g
    tx, ty = d["px"], d["py"]
    dist = math.hypot(tx - cx, ty - cy)
    if dist < 1e-6:
        return g
    ux, uy = (tx - cx) / dist, (ty - cy) / dist
    borda = ate_a_borda(pts, cx, cy, ux, uy, r)
    if dist <= borda + 0.5:
        return g
    fim, s = (tx, ty), min(est["seta"] * MM, dist - borda)
    if est["ponta"] in ("Seta cheia", "Seta aberta"):
        bx, by, w = tx - ux * s, ty - uy * s, est["largura_seta"] * MM / 2
        g["ponta"] = ("tri" if est["ponta"] == "Seta cheia" else "aberta", [(bx - uy * w, by + ux * w), (tx, ty), (bx + uy * w, by - ux * w)])
        if est["ponta"] == "Seta cheia":
            fim = (bx, by)
    elif est["ponta"] == "Ponto":
        g["ponta"] = ("ponto", (tx, ty, max(est["largura_seta"] * MM / 2, g["lw"])))
    g["linha"] = ((cx + ux * borda, cy + uy * borda), fim)
    return g


def tracos(est):
    """Traço e espaço da linha de chamada, em pontos; None = contínua."""
    return {"Tracejada": (2 * MM, 1 * MM), "Pontilhada": (0.01, 0.9 * MM)}.get(est["tipo_linha"])


def rgb(cor):
    return tuple(int(cor[i:i + 2], 16) / 255 for i in (1, 3, 5))


def rgb255(cor):
    return tuple(int(cor[i:i + 2], 16) for i in (1, 3, 5))


def desenhar_zona_pdf(pag, z):
    """A zona no PDF, com o estilo das Configurações."""
    g = geometria_zona(z)
    cor = rgb(g["cor"])
    sh = pag.new_shape()
    sh.draw_rect(pymupdf.Rect(*g["rect"]))
    t = g["tracos"]
    sh.finish(color=cor, width=g["lw"], dashes=f"[{t[0]:.2f} {t[1]:.2f}] 0" if t else None, lineCap=1 if t and t[0] < 0.1 else 0)
    x, y, w, h = g["etiqueta"]
    if g["estilo"] != "texto":
        sh.draw_rect(pymupdf.Rect(x, y, x + w, y + h))
        sh.finish(color=cor, fill=cor if g["estilo"] == "faixa" else (1, 1, 1), width=g["lw"])
    sh.commit()
    pag.insert_text((x + g["fs"] * 0.4, y + h / 2 + 0.36 * g["fs"]), g["texto"], fontname="hebo", fontsize=g["fs"],
                    color=(1, 1, 1) if g["estilo"] == "faixa" else cor)


def desenhar_pdf(pag, d, est):
    g, cor = geometria(d, est), rgb(est["cor"])
    sh = pag.new_shape()
    if g["linha"]:
        sh.draw_line(*g["linha"])
        t = tracos(est)
        sh.finish(color=cor, width=g["lw"], lineCap=1, dashes=f"[{t[0]:.2f} {t[1]:.2f}] 0" if t else None)
    if g["ponta"]:
        tipo, v = g["ponta"]
        if tipo == "tri":
            sh.draw_polyline(v)
            sh.finish(color=None, fill=cor, closePath=True)
        elif tipo == "aberta":
            sh.draw_polyline(v)
            sh.finish(color=cor, width=g["lw"], lineCap=1, lineJoin=1, closePath=False)
        else:
            sh.draw_circle(v[:2], v[2])
            sh.finish(color=None, fill=cor)
    if g["pts"]:
        sh.draw_polyline(g["pts"])
    else:
        sh.draw_circle(g["c"], g["r"])
    sh.finish(color=cor, fill=rgb(est["cor_fundo"]) if est["preenchido"] else None, width=g["lw_balao"], closePath=True, lineJoin=1)
    sh.commit()
    cx, cy = g["c"]
    pag.insert_text((cx - g["larg"] / 2, cy + 0.718 * g["fs"] / 2), g["texto"], fontname="hebo", fontsize=g["fs"], color=rgb(est["cor_numero"]))


def espessura_dxf(mm):
    import ezdxf.lldxf.const as c
    return min(c.VALID_DXF_LINEWEIGHTS, key=lambda v: abs(v - mm * 100))


def balao_dxf(doc, lay, d, est, mapa, k):
    """Desenha um balão no layout do CAD. mapa: ponto da folha (pt) → ponto do CAD; k: unidades do CAD por pt."""
    from ezdxf.enums import TextEntityAlignment

    g = geometria(d, est)
    P = lambda p: tuple(mapa(*p))
    base = {"layer": "BALOES", "lineweight": espessura_dxf(est["linha"])}

    def pintar(e, cor):
        e.rgb = rgb255(cor)
        return e

    if est["preenchido"]:
        h = pintar(lay.add_hatch(dxfattribs={"layer": "BALOES"}), est["cor_fundo"])
        h.set_solid_fill(rgb=rgb255(est["cor_fundo"]))
        if g["pts"]:
            h.paths.add_polyline_path([P(p) for p in g["pts"]], is_closed=True)
        else:
            h.paths.add_edge_path().add_arc(P(g["c"]), g["r"] * k, 0, 360)
    if g["linha"]:
        e = pintar(lay.add_line(P(g["linha"][0]), P(g["linha"][1]), dxfattribs=base), est["cor"])
        t = tracos(est)
        if t:
            nome = f"BALAO_{est['tipo_linha'].upper()[:5]}"
            if nome not in doc.linetypes:
                doc.linetypes.add(nome, pattern=[(t[0] + t[1]) * k, t[0] * k if t[0] > 0.1 else 0, -t[1] * k])
            e.dxf.linetype = nome
    if g["ponta"]:
        tipo, v = g["ponta"]
        if tipo == "tri":
            pintar(lay.add_solid([P(a) for a in v], dxfattribs={"layer": "BALOES"}), est["cor"])
        elif tipo == "aberta":
            pintar(lay.add_lwpolyline([P(a) for a in v], dxfattribs=base), est["cor"])
        else:
            h = pintar(lay.add_hatch(dxfattribs={"layer": "BALOES"}), est["cor"])
            h.set_solid_fill(rgb=rgb255(est["cor"]))
            h.paths.add_edge_path().add_arc(P(v[:2]), v[2] * k, 0, 360)
    contorno = dict(base, lineweight=espessura_dxf(est["contorno"]))
    if g["pts"]:
        pintar(lay.add_lwpolyline([P(p) for p in g["pts"]], close=True, dxfattribs=contorno), est["cor"])
    else:
        pintar(lay.add_circle(P(g["c"]), g["r"] * k, dxfattribs=contorno), est["cor"])
    if "BALAO" not in doc.styles:
        doc.styles.add("BALAO", font="arialbd.ttf")
    txt = lay.add_text(g["texto"], height=g["fs"] * 0.718 * k, dxfattribs={"layer": "BALOES", "style": "BALAO"})
    txt.set_placement(P(g["c"]), align=TextEntityAlignment.MIDDLE_CENTER)
    pintar(txt, est["cor_numero"])


def zona_dxf(doc, lay, z, mapa, k):
    """A zona no CAD (camada ZONAS), com o mesmo estilo do PDF."""
    from ezdxf.enums import TextEntityAlignment

    g = geometria_zona(z)
    cor = rgb255(g["cor"])
    if "ZONAS" not in doc.layers:
        doc.layers.add("ZONAS", color=5)
    base = {"layer": "ZONAS", "lineweight": espessura_dxf(g["lw"] / MM)}
    if g["tracos"]:
        nome = f"BALAO_ZONA_{ZONA['linha'].upper()[:5]}"
        if nome not in doc.linetypes:
            a, b = g["tracos"]
            doc.linetypes.add(nome, pattern=[(a + b) * k, a * k if a > 0.1 else 0, -b * k])
        base["linetype"] = nome
    x0, y0, x1, y1 = g["rect"]
    e = lay.add_lwpolyline([tuple(mapa(*p)) for p in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))], close=True, dxfattribs=base)
    e.rgb = cor
    x, y, w, h = g["etiqueta"]
    caixa = [tuple(mapa(*p)) for p in ((x, y), (x + w, y), (x + w, y + h), (x, y + h))]
    if g["estilo"] == "faixa":
        hachura = lay.add_hatch(dxfattribs={"layer": "ZONAS"})
        hachura.set_solid_fill(rgb=cor)
        hachura.paths.add_polyline_path(caixa, is_closed=True)
    if g["estilo"] != "texto":
        lay.add_lwpolyline(caixa, close=True, dxfattribs={"layer": "ZONAS"}).rgb = cor
    t = lay.add_text(g["texto"], height=g["fs"] * 0.718 * k, dxfattribs={"layer": "ZONAS"})
    t.set_placement(tuple(mapa(x + w / 2, y + h / 2)), align=TextEntityAlignment.MIDDLE_CENTER)
    t.rgb = (255, 255, 255) if g["estilo"] == "faixa" else cor


def bezier(p0, p1, p2, p3, n=10):
    return [((1 - t) ** 3 * p0.x + 3 * (1 - t) ** 2 * t * p1.x + 3 * (1 - t) * t * t * p2.x + t ** 3 * p3.x,
             (1 - t) ** 3 * p0.y + 3 * (1 - t) ** 2 * t * p1.y + 3 * (1 - t) * t * t * p2.y + t ** 3 * p3.y)
            for t in (i / n for i in range(n + 1))]


def pdf_para_dxf(doc_pdf, paginas, pasta_imagens, nome):
    """Desenho em PDF → DXF em mm (linhas, curvas e textos). Folha escaneada vira imagem de fundo. Folhas lado a lado."""
    import ezdxf

    dxf = ezdxf.new("R2018", setup=True, units=4)
    msp = dxf.modelspace()
    f, x0, mapas = 25.4 / 72, 0.0, {}
    for i in paginas:
        pg = doc_pdf[i]
        alt = pg.rect.height
        mapa = (lambda x, y, x0=x0, alt=alt: (x0 + x * f, (alt - y) * f))
        mapas[i] = (mapa, f)
        tracos_pdf = pg.get_drawings()
        for dr in tracos_pdf:
            at = {"layer": "DESENHO", "lineweight": espessura_dxf((dr.get("width") or 0) * f)}
            cor = dr.get("color") or dr.get("fill")
            for it in dr["items"]:
                if it[0] == "l":
                    e = msp.add_line(mapa(*it[1]), mapa(*it[2]), dxfattribs=at)
                elif it[0] == "c":
                    e = msp.add_lwpolyline([mapa(*p) for p in bezier(*it[1:5])], dxfattribs=at)
                elif it[0] == "re":
                    r = it[1]
                    e = msp.add_lwpolyline([mapa(r.x0, r.y0), mapa(r.x1, r.y0), mapa(r.x1, r.y1), mapa(r.x0, r.y1)], close=True, dxfattribs=at)
                elif it[0] == "qu":
                    q = it[1]
                    e = msp.add_lwpolyline([mapa(*q.ul), mapa(*q.ur), mapa(*q.lr), mapa(*q.ll)], close=True, dxfattribs=at)
                else:
                    continue
                if cor and cor != (1, 1, 1):
                    e.rgb = tuple(int(c * 255) for c in cor)
        for bloco in pg.get_text("dict")["blocks"]:
            for linha in bloco.get("lines", []):
                ang = math.degrees(math.atan2(-linha["dir"][1], linha["dir"][0]))
                for sp in linha["spans"]:
                    if sp["text"].strip():
                        msp.add_text(sp["text"], height=sp["size"] * 0.7 * f, rotation=ang,
                                     dxfattribs={"layer": "DESENHO-TEXTO", "insert": mapa(*sp["origin"])})
        if len(tracos_pdf) < 5 and pg.get_images():  # escaneado: a folha vai como imagem de fundo
            png = pasta_imagens / f"{nome} - fundo folha {i + 1}.png"
            pix = pg.get_pixmap(dpi=200)
            pix.save(png)
            img = dxf.add_image_def(filename=str(png), size_in_pixel=(pix.width, pix.height))
            msp.add_image(img, insert=(x0, 0), size_in_units=(pg.rect.width * f, alt * f), dxfattribs={"layer": "DESENHO-IMAGEM"})
        x0 += pg.rect.width * f + 20
    return dxf, mapas


def gravar_excel(destino, baloes, desenho, medicoes=5, casas=0, data=""):
    """Relatório de características: nº, cota, tolerância, mín/máx, tipo, especial e as medições com resultado."""
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
    from openpyxl.utils import get_column_letter

    wb = Workbook()
    ws = wb.active
    ws.title = re.sub(r"[\[\]:*?/\\]", "", tr("Cotas"))[:31] or "Cotas"
    fino = Side(style="thin", color="8A96AD")
    borda = Border(left=fino, right=fino, top=fino, bottom=fino)
    ws["A1"] = tr("RELATÓRIO DE CARACTERÍSTICAS (BALONEAMENTO)")
    ws["A1"].font = Font(bold=True, size=14, color="0A3D91")
    ws["A2"] = tr("Desenho: {nome}", nome=desenho.name)
    ws["A3"] = tr("Data: {data}", data=data)
    ws["H2"] = tr("Inspetor:")
    ws["H3"] = tr("Instrumento:")
    cab = ([tr(c) for c in ("Nº", "Folha", "Característica / cota", "Tolerância", "Mín", "Máx", "Tipo", "Especial")]
           + [tr("Medição {n}", n=k) for k in range(1, medicoes + 1)] + [tr("Resultado"), tr("Observação")])
    larguras = [6, 7, 30, 14, 9, 9, 16, 14] + [11] * medicoes + [11, 30]
    c_res, c_obs = 9 + medicoes, 10 + medicoes
    lin0 = 5
    for c, (txt, w) in enumerate(zip(cab, larguras), 1):
        cel = ws.cell(lin0, c, txt)
        cel.font = Font(bold=True, color="FFFFFF")
        cel.fill = PatternFill("solid", fgColor="0A6CFF")
        cel.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cel.border = borda
        ws.column_dimensions[get_column_letter(c)].width = w
    for i, d in enumerate(sorted(baloes, key=ordem_balao), lin0 + 1):
        mn, mx = limites(d.get("cota", ""), d.get("tol", ""))
        valores = [rotulo(d) if d.get("zona") else d["n"], d["pag"] + 1, d.get("cota", ""), d.get("tol", ""), mn, mx, tr(d.get("tipo", "Dimensional")),
                   tr(d.get("especial", ""))]
        for c, v in enumerate(valores, 1):
            ws.cell(i, c, v)
        med = f"I{i}:{get_column_letter(8 + medicoes)}{i}"
        if mn is not None and mx is not None:
            ws.cell(i, c_res, f'=IF(COUNT({med})=0,"",IF(AND(MIN({med})>=E{i},MAX({med})<=F{i}),"OK","NOK"))')
        elif mx is not None:
            ws.cell(i, c_res, f'=IF(COUNT({med})=0,"",IF(MAX({med})<=F{i},"OK","NOK"))')
        elif mn is not None:
            ws.cell(i, c_res, f'=IF(COUNT({med})=0,"",IF(MIN({med})>=E{i},"OK","NOK"))')
        ws.cell(i, c_obs, d.get("obs", ""))
        for c in range(1, c_obs + 1):
            cel = ws.cell(i, c)
            cel.border = borda
            cel.alignment = Alignment(horizontal="left" if c in (3, 7, 8, c_obs) else "center", vertical="center")
            if c in (5, 6):
                cel.number_format = "0." + "0" * casas if casas else "0.0###"
        if d.get("especial"):
            ws.cell(i, 8).font = Font(bold=True, color="C00000")
    ws.freeze_panes = ws.cell(lin0 + 1, 3)
    ws.page_setup.orientation = "landscape"
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.print_title_rows = f"{lin0}:{lin0}"
    wb.save(destino)


def baloneado(pdf, baloes, zonas, estilo, paginas):
    """PDF com os balões (e as zonas, se as Configurações mandam) desenhados, só com as folhas pedidas."""
    doc = pymupdf.open("pdf", pdf)
    for z in zonas if ZONA["nos_arquivos"] else []:
        if z["pag"] in paginas:
            desenhar_zona_pdf(doc[z["pag"]], z)
    for d in baloes:
        if d["pag"] in paginas:
            desenhar_pdf(doc[d["pag"]], d, efetivo(d, estilo))
    if len(paginas) < len(doc):
        doc.select(paginas)
    return doc


def gravar_cad(desenho, baloes, zonas, estilo, paginas, destino_dxf, imagens=None, relativo=False):
    """DXF com os balões (e as zonas, se as Configurações mandam). Desenho que veio de CAD: os balões vão no próprio
    desenho, nas coordenadas reais; PDF: vira DXF em mm, e a folha escaneada vai como imagem de fundo, gravada em
    imagens = (pasta, nome) (sem ele, ao lado do DXF e com o nome dele). relativo = o DXF cita a imagem só pelo nome
    (o site: a pasta de gravação não existe no computador de quem baixa). Devolve os arquivos gravados: DXF e imagens."""
    from ezdxf import recover

    destino_dxf = Path(destino_dxf)
    pasta, nome = imagens or (destino_dxf.parent, destino_dxf.stem)
    gravadas = []
    if desenho.cad:  # veio de CAD: balões no próprio desenho, nas coordenadas reais
        doc, _ = recover.readfile(str(desenho.cad["dxf"]))
        folhas = desenho.cad["folhas"]
        onde = {i: (doc.layouts.get(folhas[i]["layout"]),
                    (lambda x, y, m=folhas[i]["inversa"], i=i: tuple(m.transform((*desenho.desgirar(i, x, y), 0)))[:2]),
                    folhas[i]["k"])
                for i in paginas}
    else:
        doc, mapas = pdf_para_dxf(desenho.doc, paginas, Path(pasta), nome)
        gravadas = [Path(img.dxf.filename) for img in doc.objects.query("IMAGEDEF")]
        if relativo:
            for img in doc.objects.query("IMAGEDEF"):
                img.dxf.filename = Path(img.dxf.filename).name
        msp = doc.modelspace()
        onde = {i: (msp, mapas[i][0], mapas[i][1]) for i in paginas}
    if "BALOES" not in doc.layers:
        doc.layers.add("BALOES", color=1)
    for z in zonas if ZONA["nos_arquivos"] else []:
        if z["pag"] in onde:
            lay, mapa, k = onde[z["pag"]]
            zona_dxf(doc, lay, z, mapa, k)
    for d in baloes:
        if d["pag"] in onde:
            lay, mapa, k = onde[d["pag"]]
            balao_dxf(doc, lay, d, efetivo(d, estilo), mapa, k)
    doc.saveas(destino_dxf)
    return [destino_dxf] + gravadas


def imagens_folhas(doc, formato, dpi, qualidade, aviso=None, paginas=None):
    """Uma imagem por folha do doc, em bytes (jpg, png, tif, webp ou bmp), com o dpi gravado no arquivo. Desenha em
    faixas de até ~2 megapixels, como o renderizar do programa; aviso(k, n, a, b) = folha k de n, faixa a de b.
    paginas = nº de cada folha no desenho (para a mensagem do limite); sem ele, a ordem do doc."""
    from PIL import Image

    paginas = list(paginas) if paginas is not None else list(range(len(doc)))
    escala, saidas = dpi / 72, []
    m = pymupdf.Matrix(escala, escala)
    for k, (pg, i) in enumerate(zip(doc, paginas), 1):
        if pg.rect.width / 72 * dpi * pg.rect.height / 72 * dpi > 400e6:
            raise RuntimeError(tr("A folha {n} em {dpi} dpi passa de 400 megapixels. Escolha uma resolução menor.", n=i + 1, dpi=dpi))
        total = (pg.rect * m).irect
        img = Image.new("RGB", (total.width, total.height), "white")
        faixas = max(1, math.ceil(total.width * total.height / 2e6))
        alt = pg.rect.height / faixas
        for a in range(faixas):
            y0 = pg.rect.y0 + a * alt
            clip = pymupdf.Rect(pg.rect.x0, max(pg.rect.y0, y0 - 1 / escala), pg.rect.x1, min(pg.rect.y1, y0 + alt + 1 / escala))
            pix = pg.get_pixmap(matrix=m, clip=clip, alpha=False)  # faixas se sobrepõem 1 px: sem fresta entre elas
            faixa = Image.frombuffer("RGB", (pix.width, pix.height), pix.samples, "raw", "RGB", pix.stride, 1)
            img.paste(faixa, (pix.x - total.x0, pix.y - total.y0))
            if aviso:
                aviso(k, len(doc), a + 1, faixas)
        saida = io.BytesIO()
        extra = {"quality": qualidade} if formato in ("jpg", "webp") else {}
        img.save(saida, {"jpg": "JPEG", "tif": "TIFF"}.get(formato, formato.upper()), dpi=(dpi, dpi), **extra)
        saidas.append(saida.getvalue())
    return saidas


def svg_folhas(doc):
    """Um SVG por folha do doc (texto virado em contorno, para abrir igual em qualquer lugar)."""
    return [pg.get_svg_image(text_as_path=True) for pg in doc]


def excel_bytes(baloes, nome_desenho, medicoes=5, casas=0, data=""):
    """A lista de cotas em Excel (o gravar_excel), em bytes."""
    saida = io.BytesIO()
    gravar_excel(saida, baloes, Path(nome_desenho), medicoes, casas, data)
    return saida.getvalue()


def zip_bytes(arquivos):
    """Vários arquivos [(nome, bytes)] num .zip (deflate), em bytes."""
    saida = io.BytesIO()
    with zipfile.ZipFile(saida, "w", zipfile.ZIP_DEFLATED) as z:
        for nome, dados in arquivos:
            z.writestr(nome, dados)
    return saida.getvalue()
