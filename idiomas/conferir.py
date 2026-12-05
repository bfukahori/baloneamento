"""Junta os textos traduzíveis do baloneamento.py e confere os arquivos de idioma (xx.json).

Uso:
  python idiomas/conferir.py            mostra o que falta ou está errado em cada idioma
  python idiomas/conferir.py --modelo   grava idiomas/_textos.json (lista em português, base para traduzir)

Um texto é traduzível quando passa por tr("..."), é título de Grupo/campo/seção, é nome ou dica de ação,
ou está nas listas de opções (FORMAS, PONTAS, TIPOS, COLUNAS, ATALHOS…).
"""
import ast
import json
import re
import string
import sys
from pathlib import Path

AQUI = Path(__file__).parent
PROGRAMAS = [AQUI.parent / "baloneamento.py", AQUI.parent / "motor.py"]
LISTAS = {"PONTAS": None, "FORMAS": None, "LINHAS": None, "TIPOS": None, "ESPECIAIS": None, "COLUNAS": None,
          "ATALHOS": None, "CORES_RAPIDAS": 0, "DPIS": 0, "SECOES": 0, "FORMATOS": 1,
          "POSICOES_ZONA": 1, "ETIQUETAS_ZONA": 1}  # None = todos; n = só a posição n
SO_TECLAS = r"(?:(?:Ctrl|Shift|Alt)\+\S*|F\d+|[A-Z](?![A-Za-z])|Delete|PgUp|PgDn|PDF|JPEG|PNG|DWG|DXF|[ /])+"  # atalhos e siglas não se traduzem
# textos do instalador (Instalador/baloneamento.iss lê das traduções pelo gerar_instalador.py)
INSTALADOR = ["Criar atalho na Área de Trabalho", "Pôr \"Abrir no Mapeamento\" no botão direito de PDF, DWG e DXF",
              "Abrir no Mapeamento", "Abrir o Mapeamento agora"]
CHAMADAS = {"tr": (0,), "Grupo": (0,), "campo": (0,), "_linha": (0, 2), "_pagina": (0,), "_dica": (0,)}


def textos():
    achados = {}
    base = 0

    def guarda(no):
        if (isinstance(no, ast.Constant) and isinstance(no.value, str) and re.search(r"[^\W\d_]", no.value)
                and not re.fullmatch(SO_TECLAS, no.value)):
            achados.setdefault(no.value, base + no.lineno)

    def nome_func(f):
        return f.id if isinstance(f, ast.Name) else f.attr if isinstance(f, ast.Attribute) else None

    for n, programa in enumerate(PROGRAMAS):
        base = n * 10 ** 5  # os textos do programa vêm antes dos do motor
        arvore = ast.parse(programa.read_text(encoding="utf-8"))
        for no in ast.walk(arvore):
            if isinstance(no, ast.Call):
                nome = nome_func(no.func)
                for i in CHAMADAS.get(nome, ()):
                    if i < len(no.args):
                        guarda(no.args[i])
                if nome == "A":  # A(nome, texto, ícone, função, atalho, dica)
                    for i in (1, 5):
                        if i < len(no.args):
                            guarda(no.args[i])
            elif isinstance(no, ast.Assign) and len(no.targets) == 1 and isinstance(no.targets[0], ast.Name) and no.targets[0].id in LISTAS:
                pos = LISTAS[no.targets[0].id]
                valor = no.value
                itens = valor.values if isinstance(valor, ast.Dict) else valor.elts if isinstance(valor, (ast.List, ast.Tuple)) else []
                for item in itens:
                    if pos is None:
                        for sub in ast.walk(item):
                            guarda(sub)
                    elif isinstance(item, ast.Tuple) and pos < len(item.elts):
                        guarda(item.elts[pos])
            elif isinstance(no, (ast.For, ast.ListComp, ast.GeneratorExp)):  # for x in ("A", "B"): … tr(x)
                corpo = no.body if isinstance(no, ast.For) else [no.elt]
                if not isinstance(no, ast.For):
                    no = no.generators[0]
                alvo, it = no.target, no.iter
                if isinstance(it, ast.Call) and nome_func(it.func) == "enumerate" and it.args:
                    it, alvo = it.args[0], alvo.elts[1] if isinstance(alvo, ast.Tuple) else alvo
                if not isinstance(it, (ast.Tuple, ast.List)):
                    continue
                nomes = [alvo.id] if isinstance(alvo, ast.Name) else [e.id if isinstance(e, ast.Name) else None for e in getattr(alvo, "elts", [])]
                usados = {n.args[0].id for c in corpo for n in ast.walk(c) if isinstance(n, ast.Call) and nome_func(n.func) == "tr"
                          and n.args and isinstance(n.args[0], ast.Name)}
                for el in it.elts:
                    partes = [el] if isinstance(alvo, ast.Name) else getattr(el, "elts", [])
                    for nome, parte in zip(nomes, partes):
                        if nome in usados:
                            guarda(parte)
    for t in INSTALADOR:
        achados.setdefault(t, 10 ** 6)
    return dict(sorted(achados.items(), key=lambda kv: kv[1]))


def campos(t):
    return sorted(c for _, c, _, _ in string.Formatter().parse(t) if c is not None)


def igual_forma(original, traducao):
    """Mesmos {campos}, mesmas quebras de linha e as mesmas marcas HTML."""
    return (campos(original) == campos(traducao) and original.count("\n") == traducao.count("\n")
            and re.findall(r"<[^>]+>", original) == re.findall(r"<[^>]+>", traducao))


def main():
    base = textos()
    if "--modelo" in sys.argv:
        (AQUI / "_textos.json").write_text(json.dumps(list(base), ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"{len(base)} textos em {AQUI / '_textos.json'}")
        return
    print(f"{len(base)} textos no programa")
    problema = False
    for arq in sorted(AQUI.glob("[a-z][a-z].json")):
        d = json.loads(arq.read_text(encoding="utf-8"))
        falta = [t for t in base if not d.get(t)]
        errado = [t for t in base if d.get(t) and not igual_forma(t, d[t])]
        sobra = [t for t in d if t not in base]
        if falta or errado:
            problema = True
        print(f"{arq.stem}: faltam {len(falta)}, campos ou quebras errados {len(errado)}, sobram {len(sobra)}")
        for t in (falta + errado)[:5]:
            print("   ", repr(t)[:100])
    site = json.loads((AQUI / "site" / "_textos.json").read_text(encoding="utf-8"))
    print(f"\n{len(site)} textos no site")
    for arq in sorted((AQUI / "site").glob("[a-z][a-z].json")):
        d = json.loads(arq.read_text(encoding="utf-8"))
        falta = [t for t in site if not d.get(t)]
        errado = [t for t in site if d.get(t) and not igual_forma(t, d[t])]
        if falta or errado:
            problema = True
        print(f"site/{arq.stem}: faltam {len(falta)}, campos ou marcas HTML errados {len(errado)}")
        for t in (falta + errado)[:5]:
            print("   ", repr(t)[:100])
    sys.exit(1 if problema else 0)


if __name__ == "__main__":
    main()
