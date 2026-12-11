"""Assina uma versão do Mapeamento no computador do autor (veja o ASSINAR-VERSOES.md).

Uso:
  python assinar_versao.py --gerar-chave
      Uma vez só: cria a chave privada FORA do repositório (padrão: pasta do usuário, .mapeamento-chave) e grava a
      chave pública no assinatura.py. A privada nunca vai para o GitHub; guarde uma cópia num pen drive.
  python assinar_versao.py Instalador\\Saida\\Ballooning-Setup.exe
      A cada versão: cria Ballooning-Setup.exe.assinatura ao lado do instalador. Publique os dois na página da versão.

A chave privada é procurada em MAPEAMENTO_CHAVE (variável de ambiente) ou no caminho padrão; --chave CAMINHO troca.
"""
import argparse
import hashlib
import os
import re
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent
sys.path.insert(0, str(RAIZ))
import assinatura  # noqa: E402

PADRAO = Path.home() / ".mapeamento-chave" / "chave-privada-mapeamento.txt"


def caminho_chave(dado):
    return Path(dado or os.environ.get("MAPEAMENTO_CHAVE") or PADRAO).expanduser().resolve()


def dentro_do_repositorio(caminho):
    return caminho == RAIZ or RAIZ in caminho.parents


def gerar_chave(caminho):
    if dentro_do_repositorio(caminho):
        sys.exit(f"A chave privada não pode ficar dentro do repositório ({RAIZ}). Escolha outra pasta.")
    if caminho.exists():
        sys.exit(f"Já existe uma chave em {caminho}. Não vou sobrescrever (as versões já publicadas dependem dela).")
    caminho.parent.mkdir(parents=True, exist_ok=True)
    privada = os.urandom(32)
    caminho.write_text(privada.hex() + "\n", encoding="ascii")
    try:
        os.chmod(caminho, 0o600)  # no Mac/Linux, só o dono lê; no Windows a pasta do usuário já é só dele
    except OSError:
        pass
    publica = assinatura.publica_de(privada).hex()
    arquivo = RAIZ / "assinatura.py"
    texto = arquivo.read_text(encoding="utf-8")
    novo, n = re.subn(r'^CHAVE_PUBLICA = "[0-9a-f]*"', f'CHAVE_PUBLICA = "{publica}"', texto, count=1, flags=re.M)
    if n != 1:
        sys.exit("Não achei a linha CHAVE_PUBLICA no assinatura.py.")
    arquivo.write_text(novo, encoding="utf-8")
    print(f"Chave privada criada em: {caminho}")
    print("  Guarde uma cópia num pen drive. Ela NUNCA vai para o GitHub nem para e-mail.")
    print(f"Chave pública gravada no assinatura.py: {publica}")
    print("  Faça o commit do assinatura.py (a pública pode ficar à vista).")


def ler_chave(caminho):
    if not caminho.exists():
        sys.exit(f"Não achei a chave privada em {caminho}. Rode antes: python assinar_versao.py --gerar-chave")
    try:
        privada = bytes.fromhex(caminho.read_text(encoding="ascii").strip())
    except ValueError:
        privada = b""
    if len(privada) != 32:
        sys.exit(f"O arquivo {caminho} não tem uma chave válida.")
    if not assinatura.CHAVE_PUBLICA:
        sys.exit("O assinatura.py está sem a chave pública. Rode: python assinar_versao.py --gerar-chave")
    if assinatura.publica_de(privada).hex() != assinatura.CHAVE_PUBLICA:
        sys.exit("Esta chave privada não é a da chave pública do assinatura.py. Nada foi assinado.")
    return privada


def versao_do_motor():
    achado = re.search(r'^VERSAO = "([\d.]+)"', (RAIZ / "motor.py").read_text(encoding="utf-8"), flags=re.M)
    if not achado:
        sys.exit("Não achei a VERSAO no motor.py.")
    return achado.group(1)


def assinar_arquivo(arquivo, caminho, versao):
    if not arquivo.is_file():
        sys.exit(f"Não achei o arquivo {arquivo}.")
    privada = ler_chave(caminho)
    soma = hashlib.sha256()
    with open(arquivo, "rb") as f:
        while bloco := f.read(1 << 20):
            soma.update(bloco)
    texto = assinatura.montar(privada, versao, arquivo.name, soma.hexdigest())
    assinatura.ler(texto, assinatura.CHAVE_PUBLICA, versao, arquivo.name)  # confere antes de entregar
    saida = arquivo.with_name(arquivo.name + assinatura.EXTENSAO)
    saida.write_text(texto, encoding="ascii", newline="\n")
    print(f"Assinado: {saida.name} (versão {versao}, SHA-256 {soma.hexdigest()})")
    print(f"Publique {arquivo.name} e {saida.name} juntos na página da versão v{versao}.")


def main():
    p = argparse.ArgumentParser(description="Assina as versões do Mapeamento.")
    p.add_argument("arquivo", nargs="?", help="o instalador a assinar (ex.: Instalador\\Saida\\Ballooning-Setup.exe)")
    p.add_argument("--gerar-chave", action="store_true", help="cria a chave (uma vez só)")
    p.add_argument("--chave", help=f"onde fica a chave privada (padrão: {PADRAO})")
    p.add_argument("--versao", help="versão que vai na assinatura (padrão: a VERSAO do motor.py)")
    a = p.parse_args()
    caminho = caminho_chave(a.chave)
    if a.gerar_chave:
        gerar_chave(caminho)
    elif a.arquivo:
        assinar_arquivo(Path(a.arquivo).resolve(), caminho, a.versao or versao_do_motor())
    else:
        p.print_help()


if __name__ == "__main__":
    main()
