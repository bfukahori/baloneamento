# Assinar as versões do Mapeamento

A atualização automática do Windows só instala uma versão nova se ela vier com o arquivo
**`Ballooning-Setup.exe.assinatura`**, assinado com a **chave privada do autor**. Sem esse arquivo, ou se ele não conferir,
o programa avisa e **não instala**. Assim, mesmo que alguém consiga publicar um instalador na página de versões, ele não
roda no computador de ninguém sem a sua chave.

Como funciona, em uma frase: o programa leva dentro a **chave pública** (pode ficar à vista, em `assinatura.py`); só a
**chave privada**, que fica só no seu computador, consegue gerar uma assinatura que essa chave pública aceita. A assinatura
vale para um número de versão e um instalador exatos (SHA-256), então não dá para reaproveitar a de uma versão velha.

Não precisa instalar nada: a assinatura (Ed25519) é feita em Python puro, pelo `assinatura.py`.

## 1. Gerar a chave (uma vez só)

No seu computador, na pasta do repositório:

```
python assinar_versao.py --gerar-chave
```

Isso:

- cria a **chave privada** em `%USERPROFILE%\.mapeamento-chave\chave-privada-mapeamento.txt` (fora do repositório);
- grava a **chave pública** na linha `CHAVE_PUBLICA = "..."` do `assinatura.py`.

Depois:

1. Faça o commit do `assinatura.py` com a chave pública nova.
2. Copie a chave privada para um **pen drive guardado** (se ela se perder, as cópias instaladas deixam de se atualizar
   sozinhas e cada pessoa terá de baixar a versão nova pela página).
3. **Nunca** coloque a chave privada no GitHub, em e-mail, em nuvem compartilhada ou em conversa. O `.gitignore` já
   barra os nomes `chave-privada*`, `*.chave` e `.mapeamento-chave/`, mas o cuidado principal é não copiá-la para a
   pasta do repositório.

Para usar a chave em outro caminho: `--chave CAMINHO` ou a variável de ambiente `MAPEAMENTO_CHAVE`.

## 2. Assinar cada versão

O `construir.ps1` já assina no fim (passo 5/5) se achar a chave neste computador. Se precisar assinar à mão:

```
python assinar_versao.py Instalador\Saida\Ballooning-Setup.exe
```

Ele lê a versão do `motor.py` (`VERSAO`), confere que a chave privada é a da pública do `assinatura.py` e cria
`Instalador\Saida\Ballooning-Setup.exe.assinatura`.

Na página da versão no GitHub (tag `v` + a `VERSAO`), anexe **os dois arquivos**: `Ballooning-Setup.exe` e
`Ballooning-Setup.exe.assinatura`. Se trocar o instalador depois de publicar, assine de novo e troque os dois.

## 3. A passagem para as versões assinadas

- Quem está na **1.4.0 ou antes** tem o atualizador antigo, que não confere assinatura. Essas cópias recebem a primeira
  versão assinada (a próxima que você publicar com este código) do jeito de hoje. Por isso, publique essa versão com a
  verificação em duas etapas do GitHub já ligada, e confira os arquivos da página antes de anunciar.
- A partir dessa versão, todas as atualizações seguintes só se instalam sozinhas se estiverem assinadas.
- Uma cópia compilada com `CHAVE_PUBLICA` vazia não instala nada sozinha: só abre a página de download. Por isso,
  **gere a chave e faça o commit antes de montar a primeira versão assinada.**
- O portátil, o Mac e o Linux continuam como antes: abrem a página no navegador, a pessoa baixa e instala.

## 4. Se a chave vazar ou se perder

- **Vazou**: gere uma chave nova (apague ou renomeie a antiga e rode `--gerar-chave`), faça o commit e publique uma versão
  assinada com a chave **antiga** contendo a pública **nova**. Quem atualizar passa a aceitar só a nova. Troque também a
  senha do GitHub.
- **Perdeu**: gere uma chave nova e publique a versão; as cópias antigas vão avisar que a assinatura não confere, e cada
  pessoa instala essa versão baixando pela página. Daí em diante tudo volta a se atualizar sozinho.

## Testes

```
python testes/assinatura_casos.py
```

Confere a assinatura com os exemplos oficiais da RFC 8032, recusa assinatura de outra chave, de outra versão, de outro
arquivo ou alterada, e confere que sem o arquivo `.assinatura` o instalador nem é baixado. Roda também no GitHub Actions,
junto com o teste do programa.
