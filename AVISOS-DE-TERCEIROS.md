# Componentes de terceiros

O Mapeamento usa os componentes abaixo, cada um com a sua licença.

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
| [QtAwesome](https://github.com/spyder-ide/qtawesome) | ícones no Mac e no Linux (Material Design Icons, abaixo) | MIT |
| [Inno Setup](https://jrsoftware.org/isinfo.php) | gerar o instalador | licença Inno Setup (uso livre) |

O LibreDWG é usado só como programa externo de conversão. O texto da licença dele vai junto, em `LibreDWG/COPYING.txt`, e o código-fonte está em <https://github.com/LibreDWG/libredwg/releases/tag/0.13.3>.

No Windows, os ícones dos botões são desenhados na hora a partir da fonte **Segoe MDL2 Assets**, que já vem no Windows; a fonte não é distribuída com o programa. No Mac e no Linux, e na versão no navegador, os ícones são os **Material Design Icons** (abaixo).

## Versão no navegador

A versão no navegador (<https://bfukahori.github.io/baloneamento/app/>) roda inteira no computador de quem usa: a página baixa os componentes abaixo, que rodam em WebAssembly, e os desenhos não saem do computador.

| Componente | Para que serve | Licença |
|---|---|---|
| [Pyodide 0.28.3](https://pyodide.org) | o Python no navegador (carregado de cdn.jsdelivr.net) | MPL-2.0 |
| [PyMuPDF 1.28.2 para WebAssembly](https://github.com/pymupdf/PyMuPDF) | abrir, desenhar e gravar PDF | mesma licença do PyMuPDF, acima |
| [ezdxf 1.4.5](https://github.com/mozman/ezdxf) | ler e gravar DXF, desenhar o CAD | MIT |
| [openpyxl 3.1.5](https://foss.heptapod.net/openpyxl/openpyxl) | gravar a lista de cotas em Excel | MIT |
| [et_xmlfile 2.0.0](https://foss.heptapod.net/openpyxl/et_xmlfile) | usado pelo openpyxl | MIT |
| [NumPy 2.2.5](https://numpy.org) | usado pelo ezdxf (vem do Pyodide) | BSD-3-Clause |
| [pyparsing 3.2.1](https://github.com/pyparsing/pyparsing) | usado pelo ezdxf (vem do Pyodide) | MIT |
| [fontTools 4.56.0](https://github.com/fonttools/fonttools) | usado pelo ezdxf (vem do Pyodide) | MIT |
| [typing-extensions 4.14.1](https://github.com/python/typing_extensions) | usado pelo ezdxf (vem do Pyodide) | PSF-2.0 |
| [Pillow 11.3.0](https://python-pillow.org) | imagens (vem do Pyodide) | MIT-CMU (HPND) |
| [LibreDWG para navegador (`@mlightcad/libredwg-web` 0.9.10)](https://github.com/mlightcad/libredwg-web) | converter DWG para DXF ao abrir | GPL-3.0 |
| [Fonte DejaVu Sans](https://dejavu-fonts.github.io) | textos do DXF e do DWG | licença Bitstream Vera / DejaVu (uso livre) |
| [Material Design Icons 6.9.96](https://pictogrammers.com/library/mdi/) (Pictogrammers) | ícones dos botões; também no programa no Mac e no Linux | Apache-2.0 |

O LibreDWG do navegador é o LibreDWG compilado para WebAssembly, sem alteração (`app/vendor/libredwg`, com o aviso de licença em `app/vendor/libredwg/LICENSE`). O código-fonte está em <https://github.com/mlightcad/libredwg-web> (versão 0.9.10) e o do LibreDWG em <https://github.com/LibreDWG/libredwg>.

O texto da licença da fonte DejaVu vai junto com ela, em `app/vendor/py-cad.zip` (`fontes/LICENSE_DEJAVU`), e os das bibliotecas Python vão nas pastas `.dist-info` de cada uma.
