<p align="center">
  <img src="docs/img/logo.png" width="140" alt="Logo do Mapeamento">
</p>

<h1 align="center">Mapeamento</h1>

<p align="center">
  <b>Numere as cotas de desenhos técnicos com balões em poucos cliques.</b><br>
  Abre PDF, DWG, DXF e imagem · monta a lista de características · exporta o desenho baloneado.<br>
  Grátis, em 26 idiomas e de código aberto.
</p>

<p align="center">
  <a href="../../releases/latest"><b>⬇ Baixar para Windows</b></a> ·
  <a href="#como-usar">Como usar</a> ·
  <a href="#contribua">Contribua</a>
</p>

<p align="center">
  <img src="docs/img/balonear-escuro.png" alt="Mapeamento: balões numerados apontando as cotas de um desenho" width="900">
</p>

---

## O que é baloneamento?

Na inspeção de qualidade (relatório dimensional, PPAP, FAI, primeira peça), cada característica do desenho — cota, tolerância, nota, rugosidade — recebe um **balão numerado**. O número liga o desenho à lista de medições: "balão 5 = Ø20 H7, medido 20,01, OK".

Fazer isso à mão no PDF ou no CAD é lento e fácil de errar. **O Mapeamento faz isso em dois cliques por cota.**

## O que o programa faz

- **Abre o desenho do cliente**: PDF (várias folhas), DWG, DXF e imagens (PNG, JPG, TIFF, BMP, WebP).
- **1º clique põe o balão, 2º clique fixa a seta** — a ponta fica exatamente na ponta do mouse e o número seguinte já fica pronto.
- **Lê a cota sozinho**: quando o PDF tem o texto da cota, ela vai direto para a tabela (ex.: `120 ±0,2`, `4x Ø8 ±0,1`, `R5 máx`).
- **Tabela de cotas** com tolerância, **mínimo e máximo calculados**, tipo da característica e característica especial (CC/SC).
- **Lista em Excel** pronta para medir: 5 colunas de medição e resultado **OK/NOK automático**.
- **Salva em 10 formatos**: PDF (vetorial), JPEG, PNG, TIFF, WebP, BMP, SVG, DXF, DWG\* e Excel — escolhendo a resolução e a qualidade.
- **Balões do seu jeito**: forma (círculo, hexágono, losango, quadrado), tamanho, cores, tipo de ponta, comprimento e largura da seta, linha contínua/tracejada — para todos, só os selecionados ou só os próximos, com **prévia em imagem** de cada opção.
- **Editar é simples**: clique no balão para selecionar, arraste para mover, duplo clique muda o número, Ctrl+Z desfaz. Renumerar e inserir número no meio da sequência.
- **Baloneamento por zona**: botão direito e arraste no vazio cria a zona 1, 2, 3…; os balões dentro dela ficam 1.1, 1.2, 1.3… Nome, letras ou números, separador, linha e etiqueta da zona são escolhidos em Configurações.
- **Girar a folha** de 90 em 90° (desenho escaneado de lado): os balões giram junto e os arquivos saem girados.
- **Navegação rápida**: zoom no ponto do mouse; segurando **Ctrl** aparece um mapa da folha para ir direto a qualquer canto.
- **Nunca perde o trabalho**: o projeto é salvo sozinho; reabrir o desenho continua de onde parou.
- **26 idiomas**: português, inglês, espanhol, alemão, francês, italiano, chinês, japonês, coreano e mais — escolha em Configurações.
- **Configurações** (Ctrl+,): formato, resolução e pasta padrão do Salvar, número inicial, leitura automática da cota, colunas de medição e casas decimais da lista Excel, navegador no Ctrl e confirmação ao excluir.
- **Tema claro e escuro**, janela que se ajusta à tela e atalhos de teclado (F1).

\* Abrir DWG funciona em qualquer máquina (usa o LibreDWG, que vai junto). Salvar em DWG precisa do programa CADCraft instalado; sem ele, salve em DXF, que o AutoCAD abre normalmente.

<p align="center">
  <img src="docs/img/editar-claro.png" alt="Aba Editar no tema claro, com prévia do estilo do balão" width="440">
  <img src="docs/img/tabela-escuro.png" alt="Tabela de cotas com mínimo e máximo calculados" width="440">
</p>

## Como instalar

Usar no navegador: https://bfukahori.github.io/baloneamento/app/ (os desenhos não saem do seu computador; salvar em DWG só no programa instalado)

### Windows

1. Baixe o **`Ballooning-Setup.exe`** na [página de versões](../../releases/latest).
2. Dê dois cliques e siga o assistente (ele e o programa abrem no idioma do Windows). **Não precisa de senha de administrador.**
3. Se o Windows mostrar "O Windows protegeu o computador", clique em **Mais informações → Executar assim mesmo** (o instalador não tem assinatura digital paga).

Prefere sem instalar? Baixe o **`Ballooning-Portable.zip`**, extraia numa pasta e abra o `Baloneamento.exe`.

Requisitos: Windows 10 ou 11, 64 bits.

### Mac (chip Apple: M1, M2, M3…)

1. Baixe o **`Mapeamento-Mac.dmg`** na [página de versões](../../releases/latest), abra e arraste o Mapeamento para **Aplicativos**.
2. Na 1ª vez, o Mac avisa que o desenvolvedor não foi identificado (o app não tem a assinatura paga da Apple):
   abra **Ajustes do Sistema → Privacidade e Segurança** e clique em **Abrir Mesmo Assim**.

### Linux (64 bits)

1. Baixe o **`Mapeamento-Linux-x86_64.AppImage`** na [página de versões](../../releases/latest).
2. Dê permissão de execução (botão direito → Propriedades → Permitir executar, ou `chmod +x`) e abra.

No Mac e no Linux, abrir DWG precisa do LibreDWG instalado (`brew install libredwg` no Mac; no Linux, o pacote `libredwg` da distribuição). PDF, DXF e imagens funcionam sem ele.

## Como usar

| Para… | Faça |
|---|---|
| Pôr um balão | clique no vazio, depois clique na cota |
| Selecionar / mover | clique no balão (ou na ponta da seta) e arraste |
| Selecionar vários | arraste no vazio · Ctrl+clique soma |
| Mudar o número | duplo clique no balão · F2 |
| Cancelar o balão em andamento | Esc ou botão direito |
| Zoom / folha inteira | roda do mouse · F ou duplo clique na rodinha |
| Mapa da folha | segure **Ctrl** |
| Girar a folha 90° | Ctrl+R / Ctrl+Shift+R |
| Criar uma zona (1.1, 1.2…) | botão direito e arraste no vazio · botão direito na zona: mudar o número ou excluir |
| Salvar / Salvar como | Ctrl+S / Ctrl+Shift+S |

Quer testar? Use o desenho fictício [`exemplo/placa-exemplo.pdf`](exemplo/placa-exemplo.pdf).

## Contribua

O Mapeamento é **gratuito para sempre**. Se ele economiza o seu tempo, qualquer valor ajuda a manter e melhorar o programa:

**PIX (chave aleatória):**

```
cbf16329-635f-4715-8f72-00ebeb0f65e2
```

Copie a chave e cole na área PIX do app do seu banco — não tem taxa e vai direto para o autor.

De fora do Brasil? Use o [GitHub Sponsors](https://github.com/sponsors/bfukahori) — cartão de crédito, de qualquer país.

Também dá para ajudar sem dinheiro: avise de erros e dê ideias em [Issues](../../issues), ou envie melhorias por *pull request*.

## Para desenvolvedores

```bash
pip install -r requirements.txt
python baloneamento.py               # roda o programa
python exemplo/gerar_exemplo.py      # recria o desenho de exemplo
python exemplo/posicionar_baloes.py  # acha lugar para os balões sem nenhuma seta cruzar o desenho
python exemplo/gerar_animacao.py     # dados do roteiro animado do site
python idiomas/conferir.py           # confere as traduções do programa e do site
python idiomas/gerar_site.py         # gera o site em todos os idiomas (docs/ e docs/xx/)
```

Os textos ficam em português no código; cada idioma é um arquivo `idiomas/xx.json` (programa) e `idiomas/site/xx.json` (site),
no formato `{"texto em português": "tradução"}`. Correções de tradução são bem-vindas por *pull request*.

O filme do site é renderizado no Blender (Cycles, versão 2.93 a 5.x): `exemplo/montar_kit_filme.py` monta um kit
para rodar em qualquer computador e `exemplo/instalar_quadros.py` põe os quadros prontos em `docs/img/filme/`.

O instalador é gerado por `construir.ps1` (PyInstaller + Inno Setup 7). Veja os comentários no script.
A atualização automática só instala versões assinadas com a chave do autor: veja [ASSINAR-VERSOES.md](ASSINAR-VERSOES.md).

Componentes de terceiros: [AVISOS-DE-TERCEIROS.md](AVISOS-DE-TERCEIROS.md).

Feito por **Bruno Fukahori**.
