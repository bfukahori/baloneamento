"""Gera o site em todos os idiomas a partir de idiomas/site/modelo.html.

  docs/index.html      português (com PIX e PayPal)
  docs/xx/index.html   os outros idiomas (só PayPal), com os textos de idiomas/site/xx.json

No modelo, {{t:texto}} é traduzível; os outros {{campos}} são montados aqui.
Uso:
  python idiomas/gerar_site.py           gera as páginas (texto que falta fica em português e é avisado)
  python idiomas/gerar_site.py --modelo  grava idiomas/site/_textos.json (lista em português, base para traduzir)
"""
import json
import re
import sys
from html import escape
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from baloneamento import IDIOMAS, LOCAL_QT  # noqa: E402

AQUI = Path(__file__).parent
SITE = AQUI / "site"
DOCS = AQUI.parent / "docs"
URL = "https://bfukahori.github.io/baloneamento/"
SPONSORS = "https://github.com/sponsors/bfukahori"
SPONSORS_ATIVO = True  # perfil enviado em 28/11/2026; até aprovar, o link leva ao perfil do GitHub
PIX = "cbf16329-635f-4715-8f72-00ebeb0f65e2"
LANG = {"pt": "pt-BR", "zh": "zh-Hans"}
DIREITA_ESQUERDA = {"ar"}

# textos montados aqui ou usados pelo animacao.js (além dos {{t:…}} do modelo)
EXTRAS = [
    "Gostou? Ajude com qualquer valor pelo GitHub Sponsors.", "Apoiar no GitHub Sponsors",
    "Cartão de crédito, de qualquer país. Uma vez só ou todo mês.",
    "Idioma", "Ver esta página em {idioma}", "Fechar",
    "Abra o desenho.", "PDF com várias folhas, DWG, DXF ou imagem. O desenho do cliente abre como está.",
    "Clique no vazio.<br>Clique na cota.",
    "O primeiro clique põe o balão com o próximo número. O segundo fixa a ponta da seta exatamente na cota.",
    "A cota vira linha.", "Quando o PDF tem o texto da cota, ela vai sozinha para a tabela — com mínimo e máximo calculados.",
    "Pronto para medir.", "Salve o desenho baloneado e a lista de cotas em Excel, com colunas de medição e resultado OK/NOK.",
    "{i} de {n}", "Balão {i} de {n}",
]
JS = EXTRAS[6:]  # os que o animacao.js usa


def textos():
    modelo = (SITE / "modelo.html").read_text(encoding="utf-8")
    vistos = list(dict.fromkeys(re.findall(r"\{\{t:(.*?)\}\}", modelo, re.S)))
    return vistos + [t for t in EXTRAS if t not in vistos]


def carregar(codigo):
    if codigo == "pt":
        return {}
    arq = SITE / f"{codigo}.json"
    return json.loads(arq.read_text(encoding="utf-8")) if arq.exists() else {}


def separador(codigo):
    from PySide6.QtCore import QLocale
    return QLocale(LOCAL_QT.get(codigo, codigo)).decimalPoint()


def pagina(codigo, todos):
    d = carregar(codigo)
    falta = [t for t in textos() if codigo != "pt" and not d.get(t)]
    T = lambda t: d.get(t) or t  # noqa: E731
    base = "" if codigo == "pt" else "../"
    s = (SITE / "modelo.html").read_text(encoding="utf-8")
    s = re.sub(r"\{\{t:(.*?)\}\}", lambda m: T(m.group(1)), s, flags=re.S)

    caminho = lambda c: URL if c == "pt" else f"{URL}{c}/"  # noqa: E731
    alternativas = "\n".join(f'<link rel="alternate" hreflang="{LANG.get(c, c)}" href="{caminho(c)}">' for c in IDIOMAS)
    alternativas += f'\n<link rel="alternate" hreflang="x-default" href="{caminho("en")}">\n<link rel="canonical" href="{caminho(codigo)}">'
    links = "".join(f'<a href="{base}{"" if c == "pt" else c + "/"}" hreflang="{LANG.get(c, c)}" lang="{LANG.get(c, c)}"'
                    f'{" class=\"atual\"" if c == codigo else ""} data-idioma="{c}">{escape(n)}</a>' for c, n in IDIOMAS.items())
    seletor = (f'<details class="idioma"><summary aria-label="{escape(T("Idioma"))}"><span class="cod">{codigo.upper()}</span>'
               f'<span class="nome">{escape(IDIOMAS[codigo])}</span></summary><div class="lista">{links}</div></details>')

    sponsors = ""
    if SPONSORS_ATIVO:
        sponsors = (f'      <div class="sponsors">\n        <div class="rotulo">GitHub Sponsors</div>\n'
                    f'        <a class="botao cheio" href="{SPONSORS}" target="_blank" rel="noopener">{T("Apoiar no GitHub Sponsors")}</a>\n'
                    f'        <small>{T("Cartão de crédito, de qualquer país. Uma vez só ou todo mês.")}</small>\n      </div>')
    if codigo == "pt":
        doacao = ('      <div class="rotulo">PIX · chave aleatória</div>\n'
                  f'      <div class="chave"><code id="chave">{PIX}</code><button id="copiar" type="button">Copiar</button></div>\n'
                  '      <small>Cole a chave na área PIX do app do seu banco. Sem taxa, direto para o autor.</small>\n' + sponsors)
        fecho = "Gostou? Ajude com qualquer valor pelo PIX" + (" ou GitHub Sponsors." if SPONSORS_ATIVO else ".")
    else:  # enquanto o Sponsors não está ligado, as outras páginas ficam só com o convite para as Issues
        doacao = sponsors
        fecho = T("Gostou? Ajude com qualquer valor pelo GitHub Sponsors.") if SPONSORS_ATIVO else T("Código aberto no GitHub. Sugestões são bem-vindas.")

    # convite para a página no idioma do navegador (cada convite escrito no próprio idioma)
    convites = {c: [("" if c == "pt" else c + "/"), (carregar(c).get("Ver esta página em {idioma}") or "Ver esta página em {idioma}")
                    .replace("{idioma}", n)] for c, n in IDIOMAS.items()}
    aviso = f"""<script>
(function () {{
  var LINGUAS = {json.dumps(convites, ensure_ascii=False)}, AQUI = "{codigo}";
  function visto() {{ try {{ localStorage.setItem("idioma-visto", "1"); }} catch (e) {{}} }}
  document.querySelectorAll(".idioma .lista a").forEach(function (a) {{ a.addEventListener("click", visto); }});
  try {{ if (localStorage.getItem("idioma-visto")) return; }} catch (e) {{}}
  var pedidos = (navigator.languages || [navigator.language || ""]).map(function (l) {{ return l.toLowerCase().split("-")[0]; }});
  for (var i = 0; i < pedidos.length; i++) {{
    var l = pedidos[i];
    if (l === AQUI) return;
    if (LINGUAS[l]) {{
      var caixa = document.createElement("div");
      caixa.className = "aviso-idioma";
      caixa.lang = l;
      var a = document.createElement("a");
      a.href = BASE + LINGUAS[l][0];
      a.textContent = LINGUAS[l][1] + " →";
      a.addEventListener("click", visto);
      var x = document.createElement("button");
      x.type = "button";
      x.setAttribute("aria-label", {json.dumps(T("Fechar"), ensure_ascii=False)});
      x.textContent = "×";
      x.addEventListener("click", function () {{ visto(); caixa.remove(); }});
      caixa.appendChild(a);
      caixa.appendChild(x);
      document.body.appendChild(caixa);
      return;
    }}
  }}
}})();
</script>"""

    js = {t: T(t) for t in JS}
    js.update({"Copiar": "Copiar", "Copiado": "Copiado", "__sep": separador(codigo)})
    campos = {"lang": LANG.get(codigo, codigo), "dir": ' dir="rtl"' if codigo in DIREITA_ESQUERDA else "", "alternativas": alternativas,
              "seletor": seletor, "doacao": doacao, "fecho_doar": fecho, "textos_js": json.dumps(js, ensure_ascii=False),
              "base": base, "aviso_idioma": aviso,
              "app": f"{base}app/?lang={codigo}"}  # o app abre no idioma da página (se a pessoa ainda não escolheu outro)
    if not doacao:  # sem forma de doar: tira a caixa vazia
        s = re.sub(r'\s*<div class="pix">\s*\{\{doacao\}\}\s*</div>', "", s)
    s = re.sub(r"\{\{(\w+)\}\}", lambda m: campos[m.group(1)], s)
    if base:
        s = re.sub(r'(src|href)="(img|js)/', rf'\1="{base}\2/', s)
    destino = DOCS / "index.html" if codigo == "pt" else DOCS / codigo / "index.html"
    destino.parent.mkdir(exist_ok=True)
    destino.write_text(s, encoding="utf-8")
    return falta


def sitemap():
    """docs/sitemap.xml para o Google e o Bing: uma entrada por idioma, cada uma listando as outras versões."""
    caminho = lambda c: URL if c == "pt" else f"{URL}{c}/"  # noqa: E731
    alternativas = "".join(f'\n    <xhtml:link rel="alternate" hreflang="{LANG.get(c, c)}" href="{caminho(c)}"/>' for c in IDIOMAS)
    alternativas += f'\n    <xhtml:link rel="alternate" hreflang="x-default" href="{caminho("en")}"/>'
    hoje = __import__("datetime").date.today().isoformat()
    urls = "".join(f"\n  <url>\n    <loc>{caminho(c)}</loc>\n    <lastmod>{hoje}</lastmod>{alternativas}\n  </url>" for c in IDIOMAS)
    (DOCS / "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?>\n'
                                      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
                                      f'xmlns:xhtml="http://www.w3.org/1999/xhtml">{urls}\n</urlset>\n', encoding="utf-8")


def main():
    if "--modelo" in sys.argv:
        (SITE / "_textos.json").write_text(json.dumps(textos(), ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"{len(textos())} textos em {SITE / '_textos.json'}")
        return
    if not SPONSORS_ATIVO:
        print("aviso: GitHub Sponsors desligado; as páginas em outros idiomas saem sem botão de doação")
    sitemap()
    for codigo in IDIOMAS:
        falta = pagina(codigo, IDIOMAS)
        if falta:
            print(f"{codigo}: {len(falta)} textos sem tradução (ficaram em português)")
    print(f"{len(IDIOMAS)} páginas geradas em {DOCS}")


if __name__ == "__main__":
    main()
