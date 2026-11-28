"""Gera Instalador/idiomas.iss: o idioma do assistente do Inno Setup e os textos próprios do instalador
(nome, tarefas, menu do botão direito, abrir no fim), tirados de idiomas/xx.json. Chamado pelo construir.ps1.
O assistente abre no idioma do Windows, sem perguntar; sem tradução para ele, sai em inglês (o 1º da lista)."""
import json
from pathlib import Path

AQUI = Path(__file__).parent
DESTINO = AQUI.parent / "Instalador" / "idiomas.iss"
# idioma do programa → arquivo de idioma que já vem no Inno Setup 7; o inglês vem primeiro porque é a reserva
# (ro, el, hi, vi e id não têm arquivo no Inno e ficam em inglês)
INNO = {"en": "Default", "pt": "BrazilianPortuguese", "es": "Spanish", "de": "German", "fr": "French", "it": "Italian",
        "nl": "Dutch", "pl": "Polish", "cs": "Czech", "sk": "Slovak", "hu": "Hungarian", "sv": "Swedish", "fi": "Finnish",
        "ru": "Russian", "uk": "Ukrainian", "tr": "Turkish", "ar": "Arabic", "th": "Thai", "zh": "ChineseSimplified",
        "ja": "Japanese", "ko": "Korean"}
MENSAGENS = {"NomePrograma": "Baloneamento", "Atalho": "Criar atalho na Área de Trabalho",
             "Menu": "Pôr \"Balonear com o Baloneamento\" no botão direito de PDF, DWG e DXF",
             "Verbo": "Balonear com o Baloneamento",
             "AbrirAgora": "Abrir o Baloneamento agora"}

linhas = ["; Gerado por idiomas/gerar_instalador.py: não editar à mão.", "", "[Languages]"]
for codigo, arquivo in INNO.items():
    isl = "Default.isl" if arquivo == "Default" else f"Languages\\{arquivo}.isl"
    linhas.append(f'Name: "{codigo}"; MessagesFile: "compiler:{isl}"')
linhas += ["", "[CustomMessages]"]
for codigo in INNO:
    d = {} if codigo == "pt" else json.loads((AQUI / f"{codigo}.json").read_text(encoding="utf-8"))
    for chave, texto in MENSAGENS.items():
        linhas.append(f"{codigo}.{chave}={d.get(texto) or texto}")
DESTINO.write_text("\n".join(linhas) + "\n", encoding="utf-8-sig")
print(DESTINO)
