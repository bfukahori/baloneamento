# Componentes de terceiros

O Baloneamento é distribuído sob a [GNU AGPL-3.0](LICENSE). Ele usa os componentes abaixo, cada um com a sua licença.

| Componente | Para que serve | Licença |
|---|---|---|
| [Python](https://www.python.org) | linguagem do programa | PSF License |
| [PySide6 / Qt](https://www.qt.io/qt-for-python) | janela, desenho e interface | LGPL-3.0 |
| [PyMuPDF / MuPDF](https://github.com/pymupdf/PyMuPDF) | abrir, desenhar e gravar PDF | AGPL-3.0 |
| [ezdxf](https://github.com/mozman/ezdxf) | ler e gravar DXF, desenhar o CAD | MIT |
| [openpyxl](https://foss.heptapod.net/openpyxl/openpyxl) | gravar a lista de cotas em Excel | MIT |
| [Pillow](https://python-pillow.org) | imagens e ícone | MIT-CMU (HPND) |
| [NumPy](https://numpy.org) | usado pelo ezdxf | BSD-3-Clause |
| [LibreDWG 0.13.3](https://github.com/LibreDWG/libredwg) | converter DWG para DXF ao abrir (programa `dwg2dxf.exe`, que vai separado na pasta `LibreDWG`) | GPL-3.0 ou posterior |
| [PyInstaller](https://pyinstaller.org) | gerar o `Baloneamento.exe` | GPL-2.0 com exceção para programas gerados |
| [Inno Setup](https://jrsoftware.org/isinfo.php) | gerar o instalador | licença Inno Setup (uso livre) |

O LibreDWG é usado só como programa externo de conversão. O texto da licença dele vai junto, em `LibreDWG/COPYING.txt`, e o código-fonte está em <https://github.com/LibreDWG/libredwg/releases/tag/0.13.3>.

Os ícones dos botões são desenhados na hora a partir da fonte **Segoe MDL2 Assets**, que já vem no Windows; a fonte não é distribuída com o programa.

O logo foi criado com auxílio de IA (Google Gemini) e ajustado à mão.
