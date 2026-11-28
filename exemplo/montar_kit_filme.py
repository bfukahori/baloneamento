"""Monta o kit para renderizar o filme do site em outro computador: roteiro do Blender, folha em 600 dpi,
dados dos balões, dois atalhos (.bat) e um LEIA-ME. Sai uma pasta e um .zip.
Uso: python montar_kit_filme.py [pasta de saída]   (padrão: ../../Kit do filme)
"""
import json
import shutil
import sys
from pathlib import Path

import pymupdf

AQUI = Path(__file__).parent
KIT = Path(sys.argv[1]) if len(sys.argv) > 1 else AQUI.parent.parent / "Kit do filme"
KIT.mkdir(parents=True, exist_ok=True)

shutil.copy(AQUI / "filme_blender.py", KIT / "filme_blender.py")
pag = pymupdf.open(AQUI / "placa-exemplo.pdf")[0]
pag.get_pixmap(dpi=600, colorspace=pymupdf.csGRAY).save(KIT / "folha.png")
dados = json.loads((AQUI.parent / "docs" / "js" / "animacao-dados.js").read_text(encoding="utf-8").split("=", 1)[1].rstrip().rstrip(";"))
(KIT / "dados.json").write_text(json.dumps(dados, ensure_ascii=False), encoding="utf-8")

ACHA_BLENDER = r"""
:acha_blender
set "BLENDER="
for /d %%d in ("%ProgramFiles%\Blender Foundation\Blender*") do if exist "%%d\blender.exe" set "BLENDER=%%d\blender.exe"
if defined BLENDER goto :achou
set "PF86=%ProgramFiles(x86)%"
if exist "%PF86%\Steam\steamapps\common\Blender\blender.exe" set "BLENDER=%PF86%\Steam\steamapps\common\Blender\blender.exe"
if defined BLENDER goto :achou
where blender >nul 2>nul && set "BLENDER=blender"
if defined BLENDER goto :achou
echo Nao achei o Blender. Arraste o blender.exe para esta janela e tecle Enter:
set /p BLENDER=
set "BLENDER=%BLENDER:"=%"
:achou
echo Usando: %BLENDER%
echo.
exit /b
"""
(KIT / "1 - Teste rapido.bat").write_text(r"""@echo off
setlocal
cd /d "%~dp0"
call :acha_blender
"%BLENDER%" -b -P "%~dp0filme_blender.py" -- teste
echo.
echo Pronto. Os 6 quadros de teste estao na pasta "teste".
start "" "%~dp0teste"
pause
goto :eof
""" + ACHA_BLENDER, encoding="ascii", newline="\r\n")
(KIT / "2 - Renderizar o filme.bat").write_text(r"""@echo off
setlocal
cd /d "%~dp0"
call :acha_blender
echo Renderizando os 217 quadros. Pode fechar a janela a qualquer momento:
echo rodando de novo, ele continua de onde parou.
echo.
"%BLENDER%" -b -P "%~dp0filme_blender.py" -- filme
echo.
echo Pronto. Os quadros estao na pasta "quadros".
start "" "%~dp0quadros"
pause
goto :eof
""" + ACHA_BLENDER, encoding="ascii", newline="\r\n")
(KIT / "LEIA-ME.txt").write_text("""KIT DO FILME DO BALONEAMENTO
============================

Renderiza o filme do site (217 quadros, 1920 x 1080) no Blender, com o Cycles na placa de vídeo.
Funciona do Blender 2.93 ao 5.x. Não precisa abrir o Blender: os atalhos fazem tudo.

1. Dê dois cliques em "1 - Teste rapido.bat".
   Sai a pasta "teste" com 6 quadros em 960 px. Leva um ou dois minutos.
   No começo da janela aparece "RENDER EM ...": se aparecer "CPU", a placa de vídeo não foi usada
   (vai funcionar, mas bem mais devagar).
   Mande os 6 quadros para conferir antes do filme inteiro.

2. Dê dois cliques em "2 - Renderizar o filme.bat".
   Sai a pasta "quadros" com f001 ... f217 (WebP).
   Pode fechar a janela e rodar de novo depois: ele pula os quadros prontos e continua.

3. Compacte a pasta "quadros" e traga de volta.

Se o atalho não achar o Blender, ele pede: arraste o blender.exe para a janela e tecle Enter.

Para mudar tamanho ou qualidade, rode na mão (largura e amostras são opcionais):
  blender -b -P filme_blender.py -- filme 1920 128
""", encoding="utf-8-sig", newline="\r\n")

zipado = shutil.make_archive(str(KIT), "zip", KIT.parent, KIT.name)
print(KIT, "\n", zipado, f"{Path(zipado).stat().st_size / 1e6:.1f} MB")
