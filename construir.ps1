# Gera o Baloneamento.exe (PyInstaller), o .zip portátil e o instalador (Inno Setup 7).
#
# Precisa de:
#   - Python 3.12 com:  pip install -r requirements.txt pyinstaller
#   - Inno Setup 7:     https://jrsoftware.org/isdl.php
#   - LibreDWG 0.13.3 win64 (https://github.com/LibreDWG/libredwg/releases/tag/0.13.3) extraído numa pasta
#     "LibreDWG" ao lado deste script, com dwg2dxf.exe e as DLLs (libredwg-0.dll, libiconv-2.dll, libpcre2-*.dll).
#
# Uso:  powershell -ExecutionPolicy Bypass -File construir.ps1 [-Versao 1.0.0]
param(
    [string]$Versao = "1.0.0",
    [string]$Iscc = "$env:LOCALAPPDATA\Programs\Inno Setup 7\ISCC.exe"
)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$sobra = @("scipy", "pandas", "lxml", "matplotlib", "tkinter", "IPython",
           "PySide6.QtQml", "PySide6.QtQuick", "PySide6.QtPdf", "PySide6.QtNetwork", "PySide6.QtOpenGL")
$excluir = $sobra | ForEach-Object { "--exclude-module"; $_ }
$icone = (Resolve-Path "Ícone\baloneamento.ico").Path

Write-Host "1/4  Gerando o Baloneamento.exe…"
python -m PyInstaller --noconfirm --windowed --name Baloneamento --icon $icone `
    --distpath dist --workpath build --specpath build @excluir baloneamento.py
if ($LASTEXITCODE) { throw "PyInstaller falhou" }

Write-Host "2/4  Tirando o que o programa não usa e juntando LibreDWG e logo…"
$qt = "dist\Baloneamento\_internal\PySide6"
Remove-Item "$qt\Qt6Quick.dll", "$qt\Qt6Qml*.dll", "$qt\Qt6Pdf.dll", "$qt\Qt6Network.dll", "$qt\opengl32sw.dll",
            "$qt\plugins\imageformats\qpdf.dll" -ErrorAction SilentlyContinue
Get-ChildItem "$qt\translations" -File | Where-Object Name -ne "qtbase_pt_BR.qm" | Remove-Item
New-Item -ItemType Directory -Force "dist\Baloneamento\LibreDWG", "dist\Baloneamento\Ícone" | Out-Null
Copy-Item "LibreDWG\dwg2dxf.exe", "LibreDWG\*.dll" "dist\Baloneamento\LibreDWG\"
Copy-Item "Instalador\LibreDWG-COPYING.txt" "dist\Baloneamento\LibreDWG\COPYING.txt"
Copy-Item "Ícone\logo.png" "dist\Baloneamento\Ícone\"
Copy-Item "LICENSE" "dist\Baloneamento\LICENCA.txt"
Copy-Item "AVISOS-DE-TERCEIROS.md", "Instalador\LEIA-ME.txt" "dist\Baloneamento\"
New-Item -ItemType Directory -Force "dist\Baloneamento\Exemplo" | Out-Null
Copy-Item "exemplo\placa-exemplo.pdf" "dist\Baloneamento\Exemplo\"

Write-Host "3/4  Montando o .zip portátil…"
New-Item -ItemType Directory -Force "Instalador\Saida" | Out-Null
$zip = "Instalador\Saida\Baloneamento-portatil.zip"
Remove-Item $zip -ErrorAction SilentlyContinue
Compress-Archive -Path "dist\Baloneamento" -DestinationPath $zip -CompressionLevel Optimal

Write-Host "4/4  Gerando o instalador…"
& $Iscc /Q "/DVersao=$Versao" "/DFonte=$((Resolve-Path 'dist\Baloneamento').Path)" "Instalador\baloneamento.iss"
if ($LASTEXITCODE) { throw "Inno Setup falhou" }
Write-Host "Pronto: Instalador\Saida\Instalar-Baloneamento.exe e $zip"
