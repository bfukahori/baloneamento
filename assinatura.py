"""Assinatura das versões do Mapeamento (Ed25519, RFC 8032), em Python puro: não precisa de biblioteca a mais.

Cada versão publicada leva, ao lado do instalador, um arquivo pequeno de texto com o nome do instalador + ".assinatura":

    Mapeamento
    versao 1.5.0
    arquivo Ballooning-Setup.exe
    sha256 <64 letras hex>
    assinatura <128 letras hex>

A assinatura vale para as 4 primeiras linhas (cada uma terminada em \\n). Só quem tem a chave privada do autor consegue
gerá-la; o programa confere com a CHAVE_PUBLICA abaixo antes de rodar qualquer instalador baixado.
Quem assina é o assinar_versao.py (no computador do autor). Veja o ASSINAR-VERSOES.md.
"""
import hashlib
import re

# Chave pública do autor (64 letras hex). Vazia = esta cópia não instala atualização sozinha (só abre a página).
# TROQUE pela sua: python assinar_versao.py --gerar-chave  (grava aqui a pública; a privada fica fora do repositório).
CHAVE_PUBLICA = ""

EXTENSAO = ".assinatura"
CABECALHO = "Mapeamento"

# ---------------------------------------------------------------- Ed25519 (RFC 8032, seção 5.1, código de referência)
# Pontos em coordenadas estendidas (X, Y, Z, T), x = X/Z, y = Y/Z, x*y = T/Z.
_P = 2**255 - 19
_Q = 2**252 + 27742317777372353535851937790883648493  # ordem do grupo
_D = -121665 * pow(121666, _P - 2, _P) % _P
_RAIZ_M1 = pow(2, (_P - 1) // 4, _P)


def _inv(x):
    return pow(x, _P - 2, _P)


def _soma(a, b):
    m = (a[1] - a[0]) * (b[1] - b[0]) % _P
    n = (a[1] + a[0]) * (b[1] + b[0]) % _P
    c = 2 * a[3] * b[3] * _D % _P
    d = 2 * a[2] * b[2] % _P
    e, f, g, h = n - m, d - c, d + c, n + m
    return (e * f % _P, g * h % _P, f * g % _P, e * h % _P)


def _vezes(s, ponto):
    r = (0, 1, 1, 0)  # elemento neutro
    while s > 0:
        if s & 1:
            r = _soma(r, ponto)
        ponto = _soma(ponto, ponto)
        s >>= 1
    return r


def _iguais(a, b):
    return (a[0] * b[2] - b[0] * a[2]) % _P == 0 and (a[1] * b[2] - b[1] * a[2]) % _P == 0


def _x_de(y, sinal):
    if y >= _P:
        return None
    x2 = (y * y - 1) * _inv(_D * y * y + 1) % _P
    if x2 == 0:
        return None if sinal else 0
    x = pow(x2, (_P + 3) // 8, _P)
    if (x * x - x2) % _P:
        x = x * _RAIZ_M1 % _P
    if (x * x - x2) % _P:
        return None
    if (x & 1) != sinal:
        x = _P - x
    return x


_GY = 4 * _inv(5) % _P
_GX = _x_de(_GY, 0)
_G = (_GX, _GY, 1, _GX * _GY % _P)


def _comprimir(ponto):
    zi = _inv(ponto[2])
    x, y = ponto[0] * zi % _P, ponto[1] * zi % _P
    return int.to_bytes(y | ((x & 1) << 255), 32, "little")


def _descomprimir(b):
    if len(b) != 32:
        return None
    y = int.from_bytes(b, "little")
    sinal, y = y >> 255, y & ((1 << 255) - 1)
    x = _x_de(y, sinal)
    return None if x is None else (x, y, 1, x * y % _P)


def _h(b):
    return int.from_bytes(hashlib.sha512(b).digest(), "little") % _Q


def _expandir(privada):
    h = hashlib.sha512(privada).digest()
    a = int.from_bytes(h[:32], "little")
    a &= (1 << 254) - 8
    a |= 1 << 254
    return a, h[32:]


def publica_de(privada):
    """Chave pública (32 bytes) da chave privada (semente de 32 bytes)."""
    if len(privada) != 32:
        raise ValueError("a chave privada tem 32 bytes")
    return _comprimir(_vezes(_expandir(privada)[0], _G))


def assinar(privada, mensagem):
    """Assinatura Ed25519 (64 bytes). Só roda no computador de quem assina (não é de tempo constante)."""
    a, prefixo = _expandir(privada)
    publica = _comprimir(_vezes(a, _G))
    r = _h(prefixo + mensagem)
    rb = _comprimir(_vezes(r, _G))
    s = (r + _h(rb + publica + mensagem) * a) % _Q
    return rb + int.to_bytes(s, 32, "little")


def confere(publica, mensagem, assinatura):
    """True só se a assinatura for da chave privada dessa pública, para essa mensagem exata."""
    if len(publica) != 32 or len(assinatura) != 64:
        return False
    a = _descomprimir(publica)
    r = _descomprimir(assinatura[:32])
    s = int.from_bytes(assinatura[32:], "little")
    if a is None or r is None or s >= _Q:
        return False
    h = _h(assinatura[:32] + publica + mensagem)
    return _iguais(_vezes(s, _G), _soma(r, _vezes(h, a)))


# ---------------------------------------------------------------- arquivo .assinatura

class AssinaturaInvalida(Exception):
    """A assinatura da atualização não confere com a chave do autor: não instalar."""


class SemAssinatura(AssinaturaInvalida):
    """A versão publicada não veio com o arquivo .assinatura: não instalar."""


def _corpo(versao, arquivo, sha256):
    return f"{CABECALHO}\nversao {versao}\narquivo {arquivo}\nsha256 {sha256.lower()}\n".encode("ascii")


def montar(privada, versao, arquivo, sha256):
    """Texto do arquivo .assinatura de uma versão."""
    corpo = _corpo(versao, arquivo, sha256)
    return corpo.decode("ascii") + f"assinatura {assinar(privada, corpo).hex()}\n"


def ler(texto, chave_publica_hex, versao, arquivo):
    """Confere o .assinatura baixado e devolve o SHA-256 que o instalador tem de ter.
    Levanta AssinaturaInvalida se faltar algo, se a assinatura não for da chave do autor, ou se for de outra versão
    ou de outro arquivo (assim ninguém reaproveita a assinatura de uma versão velha)."""
    try:
        publica = bytes.fromhex(chave_publica_hex)
    except ValueError:
        raise AssinaturaInvalida("chave pública inválida") from None
    linhas = texto.replace("\r\n", "\n").split("\n")
    if len(linhas) < 5 or linhas[0] != CABECALHO:
        raise AssinaturaInvalida("arquivo de assinatura fora do formato")
    campos = {}
    for linha in linhas[1:5]:
        chave, _, valor = linha.partition(" ")
        campos[chave] = valor
    if set(campos) != {"versao", "arquivo", "sha256", "assinatura"} or any(l.strip() for l in linhas[5:]):
        raise AssinaturaInvalida("arquivo de assinatura fora do formato")
    if not re.fullmatch(r"[0-9a-f]{64}", campos["sha256"]) or not re.fullmatch(r"[0-9a-f]{128}", campos["assinatura"]):
        raise AssinaturaInvalida("arquivo de assinatura fora do formato")
    corpo = _corpo(campos["versao"], campos["arquivo"], campos["sha256"])
    if corpo != "\n".join(linhas[:4]).encode("utf-8") + b"\n":
        raise AssinaturaInvalida("arquivo de assinatura fora do formato")
    if not confere(publica, corpo, bytes.fromhex(campos["assinatura"])):
        raise AssinaturaInvalida("a assinatura não é da chave do autor")
    if campos["versao"] != versao or campos["arquivo"] != arquivo:
        raise AssinaturaInvalida("a assinatura é de outra versão ou de outro arquivo")
    return campos["sha256"]


def conferir_atualizacao(info, chave_publica_hex, baixar_texto, baixar_instalador):
    """Passos da atualização, na ordem que protege: 1) baixa o .assinatura (baixar_texto(url) → texto) e confere com a
    chave do autor; 2) só então baixa o instalador (baixar_instalador() → SHA-256 do arquivo baixado); 3) o instalador
    tem de ser exatamente o assinado. Qualquer falta ou diferença levanta SemAssinatura / AssinaturaInvalida."""
    if not chave_publica_hex:
        raise AssinaturaInvalida("esta cópia não tem a chave pública do autor")
    if not info.get("assinatura"):
        raise SemAssinatura("a versão não tem o arquivo " + (info.get("nome") or "") + EXTENSAO)
    esperado = ler(baixar_texto(info["assinatura"]), chave_publica_hex, info.get("versao") or "", info.get("nome") or "")
    soma = baixar_instalador()
    if soma.lower() != esperado:
        raise AssinaturaInvalida("o instalador baixado não é o que foi assinado")
    return soma
