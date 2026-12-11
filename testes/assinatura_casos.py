"""Testes da assinatura das versões (assinatura.py e assinar_versao.py). Não precisa de internet nem do Qt.

Uso: python testes/assinatura_casos.py      (sai com erro se algo falhar)
"""
import hashlib
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
import assinatura as a  # noqa: E402

falhas = 0


def confere(ok, texto):
    global falhas
    print(("ok    " if ok else "FALHOU") + "  " + texto)
    falhas += not ok


def levanta(classe, func):
    try:
        func()
    except classe:
        return True
    except Exception as erro:  # erro de outro tipo também é falha
        print("      levantou", type(erro).__name__, erro)
        return False
    return False


# RFC 8032, seção 7.1, testes 1 a 3 (chave privada, chave pública, mensagem, assinatura)
RFC = [
    ("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60",
     "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a", "",
     "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b"),
    ("4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb",
     "3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c", "72",
     "92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00"),
    ("c5aa8df43f9f837bedb7442f31dcb7b166d38535076f094b85ce3a2e0b4458f7",
     "fc51cd8e6218a1a38da47ed00230f0580816ed13ba3303ac5deb911548908025", "af82",
     "6291d657deec24024827e69c3abe01a30ce548a284743a445e3680d7db5ac3ac18ff9b538d16f290ae67f760984dc6594a7c15e9716ed28dc027beceea1ec40a"),
]
for i, (priv, pub, msg, sig) in enumerate(RFC, 1):
    priv, pub, msg, sig = (bytes.fromhex(x) for x in (priv, pub, msg, sig))
    confere(a.publica_de(priv) == pub, f"RFC 8032 teste {i}: chave pública")
    confere(a.assinar(priv, msg) == sig, f"RFC 8032 teste {i}: assinatura")
    confere(a.confere(pub, msg, sig), f"RFC 8032 teste {i}: confere")
    confere(not a.confere(pub, msg + b"x", sig), f"RFC 8032 teste {i}: mensagem trocada não confere")
    ruim = bytearray(sig)
    ruim[5] ^= 1
    confere(not a.confere(pub, msg, bytes(ruim)), f"RFC 8032 teste {i}: assinatura trocada não confere")

# s maior que a ordem do grupo (assinatura maleável) não pode passar
priv, pub, msg, sig = (bytes.fromhex(x) for x in RFC[0])
s = int.from_bytes(sig[32:], "little") + (2**252 + 27742317777372353535851937790883648493)
confere(not a.confere(pub, msg, sig[:32] + s.to_bytes(32, "little")), "assinatura com s + ordem do grupo não confere")

# o arquivo .assinatura
CHAVE = os.urandom(32)
PUB = a.publica_de(CHAVE).hex()
OUTRA = a.publica_de(os.urandom(32)).hex()
SOMA = hashlib.sha256(b"instalador de teste").hexdigest()
texto = a.montar(CHAVE, "1.5.0", "Ballooning-Setup.exe", SOMA)
confere(a.ler(texto, PUB, "1.5.0", "Ballooning-Setup.exe") == SOMA, "lê a assinatura certa e devolve o SHA-256")
confere(a.ler(texto.replace("\n", "\r\n"), PUB, "1.5.0", "Ballooning-Setup.exe") == SOMA, "aceita fim de linha do Windows")
confere(levanta(a.AssinaturaInvalida, lambda: a.ler(texto, OUTRA, "1.5.0", "Ballooning-Setup.exe")), "chave de outra pessoa: recusa")
confere(levanta(a.AssinaturaInvalida, lambda: a.ler(texto, PUB, "1.6.0", "Ballooning-Setup.exe")), "assinatura de outra versão: recusa")
confere(levanta(a.AssinaturaInvalida, lambda: a.ler(texto, PUB, "1.5.0", "Mapeamento-Mac.dmg")), "assinatura de outro arquivo: recusa")
outra_soma = hashlib.sha256(b"outro").hexdigest()
confere(levanta(a.AssinaturaInvalida, lambda: a.ler(texto.replace(SOMA, outra_soma), PUB, "1.5.0", "Ballooning-Setup.exe")),
        "SHA-256 trocado no arquivo: recusa")
confere(levanta(a.AssinaturaInvalida, lambda: a.ler(texto.replace("1.5.0", "1.6.0"), PUB, "1.6.0", "Ballooning-Setup.exe")),
        "versão trocada no arquivo: recusa")
linhas = texto.split("\n")
trocado = "\n".join([linhas[0], linhas[2], linhas[1]] + linhas[3:])
confere(levanta(a.AssinaturaInvalida, lambda: a.ler(trocado, PUB, "1.5.0", "Ballooning-Setup.exe")), "linhas fora de ordem: recusa")
for nome, ruim in [("vazio", ""), ("só cabeçalho", "Mapeamento\n"), ("sem a linha da assinatura", "\n".join(linhas[:4]) + "\n"),
                   ("linha a mais", texto + "extra 1\n"), ("HTML de erro", "<html>404</html>")]:
    confere(levanta(a.AssinaturaInvalida, lambda r=ruim: a.ler(r, PUB, "1.5.0", "Ballooning-Setup.exe")), f"arquivo {nome}: recusa")
confere(levanta(a.AssinaturaInvalida, lambda: a.ler(texto, "nao-e-hex", "1.5.0", "Ballooning-Setup.exe")), "chave pública inválida: recusa")

# a ordem da atualização: sem assinatura ou assinatura ruim, o instalador nem é baixado
baixados = []


def instalador(soma):
    def baixa():
        baixados.append(soma)
        return soma
    return baixa


INFO = {"versao": "1.5.0", "nome": "Ballooning-Setup.exe", "assinatura": "https://exemplo/assinatura"}
confere(a.conferir_atualizacao(INFO, PUB, lambda url: texto, instalador(SOMA)) == SOMA and baixados == [SOMA],
        "atualização assinada: baixa e confere")
baixados.clear()
confere(levanta(a.SemAssinatura, lambda: a.conferir_atualizacao(dict(INFO, assinatura=None), PUB, lambda url: texto,
                                                                instalador(SOMA))) and not baixados,
        "versão sem .assinatura: recusa sem baixar o instalador")
confere(levanta(a.AssinaturaInvalida, lambda: a.conferir_atualizacao(INFO, OUTRA, lambda url: texto, instalador(SOMA)))
        and not baixados, "assinada por outra chave: recusa sem baixar o instalador")
confere(levanta(a.AssinaturaInvalida, lambda: a.conferir_atualizacao(INFO, "", lambda url: texto, instalador(SOMA)))
        and not baixados, "cópia sem chave pública: recusa")
confere(levanta(a.AssinaturaInvalida, lambda: a.conferir_atualizacao(INFO, PUB, lambda url: texto, instalador(outra_soma))),
        "instalador diferente do assinado: recusa")
confere(not isinstance(a.CHAVE_PUBLICA, str) or a.CHAVE_PUBLICA == "" or len(bytes.fromhex(a.CHAVE_PUBLICA)) == 32,
        "CHAVE_PUBLICA do assinatura.py vazia ou com 32 bytes" + ("" if a.CHAVE_PUBLICA else " (ainda vazia: troque antes de publicar)"))

# o assinar_versao.py de ponta a ponta, numa cópia do repositório (não mexe no assinatura.py de verdade)
with tempfile.TemporaryDirectory() as tmp:
    tmp = Path(tmp)
    copia = tmp / "repo"
    copia.mkdir()
    for nome in ("assinatura.py", "assinar_versao.py", "motor.py"):
        (copia / nome).write_bytes((RAIZ / nome).read_bytes())
    texto_ass = (copia / "assinatura.py").read_text(encoding="utf-8")
    (copia / "assinatura.py").write_text(re.sub(r'^CHAVE_PUBLICA = "[0-9a-f]*"', 'CHAVE_PUBLICA = ""', texto_ass, flags=re.M),
                                         encoding="utf-8")
    chave = tmp / "fora" / "chave.txt"
    roda = lambda *args: subprocess.run([sys.executable, "-I", str(copia / "assinar_versao.py"), *args],  # noqa: E731
                                        capture_output=True, text=True, encoding="utf-8", env={**os.environ, "PYTHONUTF8": "1"})
    r = roda("--gerar-chave", "--chave", str(chave))
    confere(r.returncode == 0 and chave.exists(), "gera a chave fora do repositório")
    confere(roda("--gerar-chave", "--chave", str(chave)).returncode != 0, "não sobrescreve uma chave que já existe")
    confere(roda("--gerar-chave", "--chave", str(copia / "chave.txt")).returncode != 0, "recusa chave dentro do repositório")
    pub = re.search(r'^CHAVE_PUBLICA = "([0-9a-f]*)"', (copia / "assinatura.py").read_text(encoding="utf-8"), re.M).group(1)
    confere(pub == a.publica_de(bytes.fromhex(chave.read_text().strip())).hex(), "grava a chave pública no assinatura.py")
    setup = tmp / "Ballooning-Setup.exe"
    setup.write_bytes(os.urandom(300_000))
    r = roda(str(setup), "--chave", str(chave), "--versao", "9.9.9")
    sig = setup.with_name(setup.name + a.EXTENSAO)
    confere(r.returncode == 0 and sig.exists(), "assina o instalador")
    if sig.exists():
        soma = hashlib.sha256(setup.read_bytes()).hexdigest()
        confere(a.ler(sig.read_text(encoding="ascii"), pub, "9.9.9", "Ballooning-Setup.exe") == soma,
                "a assinatura gerada confere com a chave pública")
    outra = tmp / "outra.txt"
    outra.write_text(os.urandom(32).hex(), encoding="ascii")
    confere(roda(str(setup), "--chave", str(outra), "--versao", "9.9.9").returncode != 0, "recusa chave que não é a da pública")

print(f"\n{falhas} falha(s)" if falhas else "\ntudo certo")
sys.exit(1 if falhas else 0)
