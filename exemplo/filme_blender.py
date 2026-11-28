"""Renderiza o filme do site no Blender (Cycles; funciona do 2.93 ao 5.x): a folha de exemplo sobre uma mesa escura,
os balões surgindo um a um e a câmera passando de balão em balão. O site mostra o filme quadro a quadro conforme a rolagem.

Uso:
  blender -b -P filme_blender.py -- teste   [largura] [amostras]   -> alguns quadros soltos em ./teste
  blender -b -P filme_blender.py -- filme   [largura] [amostras]   -> o filme inteiro em ./quadros (retoma se parar)
  blender -b -P filme_blender.py -- quadros 1,75,190 [largura] [amostras]
Procura folha.png e dados.json na mesma pasta do roteiro (o kit montado por montar_kit_filme.py); no repositório,
usa docs/js/animacao-dados.js e espera a folha em exemplo/folha.png.
"""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

AQUI = Path(__file__).resolve().parent
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
MODO = args.pop(0) if args else "teste"
SO_QUADROS = [int(q) for q in args.pop(0).split(",")] if MODO == "quadros" else None
LARGURA = int(args[0]) if args else (960 if MODO == "teste" else 1920)
AMOSTRAS = int(args[1]) if len(args) > 1 else (32 if MODO == "teste" else 128)
SAIDA = AQUI / ("quadros" if MODO == "filme" else "teste")

if (AQUI / "dados.json").exists():
    dados = json.loads((AQUI / "dados.json").read_text(encoding="utf-8"))
else:
    dados = json.loads((AQUI.parent / "docs" / "js" / "animacao-dados.js").read_text(encoding="utf-8").split("=", 1)[1].rstrip().rstrip(";"))
TEXTURA = str(AQUI / "folha.png")

MM = 25.4 / 72  # pt do PDF -> mm
FW, FH = dados["largura"] * MM / 1000, dados["altura"] * MM / 1000  # folha em metros


def mundo(p, z=0.0):  # ponto do PDF (pt, y para baixo) -> metros, folha centrada na origem
    return Vector((p[0] * MM / 1000 - FW / 2, FH / 2 - p[1] * MM / 1000, z))


def tenta(obj, atributo, *valores):
    """Atribui o primeiro valor que a versão do Blender aceitar (nomes mudam entre 2.9, 4.x e 5.x)."""
    for v in valores:
        try:
            setattr(obj, atributo, v)
            return v
        except (AttributeError, TypeError, ValueError):
            pass
    return None


def entrada(no, *nomes):
    for n in nomes:
        if n in no.inputs:
            return no.inputs[n]
    return None


# ------------------------------------------------------------------ cena e Cycles
bpy.ops.wm.read_factory_settings(use_empty=True)
cena = bpy.context.scene
cena.render.engine = "CYCLES"
cena.render.resolution_x, cena.render.resolution_y = LARGURA, round(LARGURA * 9 / 16)
cena.render.resolution_percentage = 100
cyc = cena.cycles
cyc.samples = AMOSTRAS
tenta(cyc, "use_adaptive_sampling", True)
tenta(cyc, "use_denoising", True)
tenta(cyc, "denoiser", "OPENIMAGEDENOISE")
cyc.max_bounces, cyc.diffuse_bounces, cyc.glossy_bounces, cyc.transparent_max_bounces = 6, 3, 3, 4
tenta(cyc, "caustics_reflective", False)
tenta(cyc, "caustics_refractive", False)
tenta(cena.render, "use_persistent_data", True)  # a cena não muda de quadro para quadro: não recarrega a textura


def usa_gpu():
    try:
        pref = bpy.context.preferences.addons["cycles"].preferences
    except KeyError:
        return "CPU"
    for tipo in ("OPTIX", "CUDA", "HIP", "ONEAPI", "METAL"):
        try:
            pref.compute_device_type = tipo
            pref.get_devices()
        except (TypeError, ValueError, AttributeError):
            continue
        achados = [d for d in pref.devices if d.type == tipo]
        if achados:
            for d in pref.devices:
                d.use = d.type == tipo
            cyc.device = "GPU"
            return f"{tipo}: " + ", ".join(d.name for d in achados)
    return "CPU"


print("RENDER EM", usa_gpu())
v = cena.view_settings
if tenta(v, "view_transform", "Filmic", "AgX"):  # Filmic segura melhor o vermelho do balão; AgX só se não houver
    tenta(v, "look", "Medium High Contrast", "Filmic - Medium High Contrast", "AgX - Medium High Contrast", "None")
v.exposure = 0.0

ceu = bpy.data.worlds.new("Mundo")
ceu.use_nodes = True
ceu.node_tree.nodes["Background"].inputs[0].default_value = (0.006, 0.008, 0.013, 1)
ceu.node_tree.nodes["Background"].inputs[1].default_value = 1.0
cena.world = ceu


# ------------------------------------------------------------------ materiais
def material(nome, cor, rugosidade=0.5, emissao=0.0):
    m = bpy.data.materials.new(nome)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*cor, 1)
    b.inputs["Roughness"].default_value = rugosidade
    entrada(b, "Specular IOR Level", "Specular").default_value = 0.35
    entrada(b, "Emission Color", "Emission").default_value = (*cor, 1)
    b.inputs["Emission Strength"].default_value = emissao
    return m


def relevo(m, escala, forca, rugosidade=None):
    """Ruído de textura fina no relevo (e, se pedido, na rugosidade: base + variação)."""
    nos, ligas = m.node_tree.nodes, m.node_tree.links
    b = nos["Principled BSDF"]
    ruido = nos.new("ShaderNodeTexNoise")
    ruido.inputs["Scale"].default_value = escala
    ruido.inputs["Detail"].default_value = 8
    bump = nos.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = forca
    bump.inputs["Distance"].default_value = 0.0002
    ligas.new(ruido.outputs["Fac"], bump.inputs["Height"])
    ligas.new(bump.outputs["Normal"], b.inputs["Normal"])
    if rugosidade:
        conta = nos.new("ShaderNodeMath")
        conta.operation = "MULTIPLY_ADD"
        conta.inputs[1].default_value, conta.inputs[2].default_value = rugosidade[1], rugosidade[0]
        ligas.new(ruido.outputs["Fac"], conta.inputs[0])
        ligas.new(conta.outputs[0], b.inputs["Roughness"])


# mesa escura, fosca com manchas de brilho
bpy.ops.mesh.primitive_plane_add(size=4, location=(0, 0, -0.0012))
mesa = bpy.context.object
mm = material("Mesa", (0.012, 0.014, 0.019), rugosidade=0.45)
relevo(mm, 60, 0.08, rugosidade=(0.32, 0.3))
mesa.data.materials.append(mm)

# uma folha em branco embaixo, meio torta, e a folha do desenho por cima
bpy.ops.mesh.primitive_plane_add(size=1, location=(0.012, 0.009, -0.0006), rotation=(0, 0, math.radians(-3.2)))
baixo = bpy.context.object
baixo.scale = (FW, FH, 1)
mb = material("PapelDeBaixo", (0.78, 0.78, 0.76), rugosidade=0.7)
relevo(mb, 900, 0.04)
baixo.data.materials.append(mb)

bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, 0))
folha = bpy.context.object
folha.scale = (FW, FH, 1)
mf = material("Papel", (1, 1, 1), rugosidade=0.68)
tex = mf.node_tree.nodes.new("ShaderNodeTexImage")
tex.image = bpy.data.images.load(TEXTURA)
tex.interpolation = "Cubic"
mf.node_tree.links.new(tex.outputs["Color"], mf.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
relevo(mf, 900, 0.035)
folha.data.materials.append(mf)

# ------------------------------------------------------------------ balões
VERMELHO = (0.8, 0.0, 0.0)
INICIO, PASSO = 31, 16  # 1º balão no quadro 31, um a cada 16 quadros: 7 de viagem da câmera e 9 parada no balão
fonte = None
for f in (r"C:\Windows\Fonts\arialbd.ttf", "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
          "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"):
    if Path(f).exists():
        fonte = bpy.data.fonts.load(f)
        break


def curva(nome, pontos, espessura, ciclica=False):
    c = bpy.data.curves.new(nome, "CURVE")
    c.dimensions = "3D"
    c.bevel_depth, c.bevel_resolution = espessura, 4
    s = c.splines.new("POLY")
    s.points.add(len(pontos) - 1)
    for p, v in zip(s.points, pontos):
        p.co = (v.x, v.y, v.z, 1)
    s.use_cyclic_u = ciclica
    o = bpy.data.objects.new(nome, c)
    cena.collection.objects.link(o)
    return o


def prisma(nome, pontos, z0, z1):
    """Sólido de contorno 'pontos' (em volta da origem) entre as alturas z0 e z1."""
    n = len(pontos)
    vs = [(p.x, p.y, z0) for p in pontos] + [(p.x, p.y, z1) for p in pontos]
    faces = [list(range(n))[::-1], list(range(n, 2 * n))] + [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)]
    me = bpy.data.meshes.new(nome)
    me.from_pydata(vs, [], faces)
    o = bpy.data.objects.new(nome, me)
    cena.collection.objects.link(o)
    return o


def chave_escala(o, quadros_escalas):
    for q, s in quadros_escalas:
        o.scale = (s, s, s)
        o.keyframe_insert("scale", frame=q)


branco = material("Disco", (0.97, 0.97, 0.95), rugosidade=0.45)
for i, b in enumerate(dados["baloes"]):
    q0 = INICIO + i * PASSO
    vermelho = material(f"Vermelho{i}", VERMELHO, rugosidade=0.4)
    emis = vermelho.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"]
    for q, e in ((q0, 0.0), (q0 + 2, 3.5), (q0 + 10, 0.8)):  # acende forte ao nascer e assenta
        emis.default_value = e
        emis.keyframe_insert("default_value", frame=q)
    centro = mundo(b["c"])
    r = b["r"] * MM / 1000
    z = 0.0005  # o balão fica meio milímetro acima do papel e faz uma sombra curta
    pai = bpy.data.objects.new(f"Balao{i}", None)
    cena.collection.objects.link(pai)
    pai.location = centro
    if b["pts"]:
        pts = [mundo(p) - centro for p in b["pts"]]
    else:
        pts = [Vector((r * math.cos(a), r * math.sin(a), 0)) for a in (k * 2 * math.pi / 64 for k in range(64))]
    disco = prisma(f"Disco{i}", pts, 0.0, z)
    disco.data.materials.append(branco)
    disco.parent = pai
    contorno = curva(f"Contorno{i}", [p + Vector((0, 0, z)) for p in pts], 0.0003, ciclica=True)
    contorno.data.materials.append(vermelho)
    contorno.parent = pai
    t = bpy.data.curves.new(f"Num{i}", "FONT")
    t.body, t.align_x, t.align_y = str(b["n"]), "CENTER", "CENTER"
    if fonte:
        t.font = fonte
    t.size, t.extrude = b["fs"] * MM / 1000 * 1.05, 0.00008
    num = bpy.data.objects.new(f"Num{i}", t)
    cena.collection.objects.link(num)
    num.location = (0, 0, z + 0.0001)
    num.data.materials.append(vermelho)
    num.parent = pai
    chave_escala(pai, ((q0, 0.0), (q0 + 3, 1.2), (q0 + 5, 1.0)))
    # linha de chamada que cresce até a cota
    a, zf = mundo(b["linha"][0], 0.0002), mundo(b["linha"][1], 0.0002)
    linha = curva(f"Linha{i}", [a, zf], 0.00017)
    linha.data.materials.append(vermelho)
    for q, f in ((q0 + 3, 0.0), (q0 + 7, 1.0)):
        linha.data.bevel_factor_end = f
        linha.data.keyframe_insert("bevel_factor_end", frame=q)
    # ponta da seta
    tri = [mundo(p, 0.0002) for p in b["ponta"]]
    meio = sum(tri, Vector()) / 3
    ponta = prisma(f"Ponta{i}", [p - meio for p in tri], 0.0, 0.0002)
    ponta.location = meio
    ponta.data.materials.append(vermelho)
    chave_escala(ponta, ((q0 + 6, 0.0), (q0 + 8, 1.0)))

# ------------------------------------------------------------------ luzes: principal quente e macia, recorte frio, foco no balão da vez
bpy.ops.object.light_add(type="AREA", location=(-0.34, -0.30, 0.52))
chave = bpy.context.object
chave.data.size, chave.data.color = 0.5, (1.0, 0.95, 0.88)
chave.rotation_euler = (math.radians(40), math.radians(-30), math.radians(-10))
for q, e in ((1, 0.0), (26, 5.0)):
    chave.data.energy = e
    chave.data.keyframe_insert("energy", frame=q)
bpy.ops.object.light_add(type="AREA", location=(0.40, 0.48, 0.20))
recorte = bpy.context.object
recorte.data.size, recorte.data.energy, recorte.data.color = 0.7, 2.0, (0.55, 0.72, 1.0)
recorte.rotation_euler = (math.radians(-62), math.radians(32), 0)

alvo = bpy.data.objects.new("Alvo", None)
cena.collection.objects.link(alvo)
bpy.ops.object.light_add(type="SPOT", location=(0, 0, 0.42))
foco = bpy.context.object
foco.data.spot_size, foco.data.spot_blend, foco.data.color = math.radians(22), 0.8, (0.9, 0.95, 1.0)
tenta(foco.data, "shadow_soft_size", 0.03)
for q, e in ((24, 0.0), (INICIO, 1.6)):
    foco.data.energy = e
    foco.data.keyframe_insert("energy", frame=q)
cf = foco.constraints.new("TRACK_TO")
cf.target, cf.track_axis, cf.up_axis = alvo, "TRACK_NEGATIVE_Z", "UP_Y"

# ------------------------------------------------------------------ câmera: abre alta no escuro, desce e passa de balão em balão,
# sobe para mostrar a folha inteira baloneada e recua no fim
bpy.ops.object.camera_add()
cam = bpy.context.object
cena.camera = cam
cam.data.lens, cam.data.sensor_width = 45, 36
cam.data.dof.use_dof, cam.data.dof.focus_object, cam.data.dof.aperture_fstop = True, alvo, 6.3
ct = cam.constraints.new("TRACK_TO")
ct.target, ct.track_axis, ct.up_axis = alvo, "TRACK_NEGATIVE_Z", "UP_Y"


def chave_camera(q, pos, olha):
    cam.location = pos
    cam.keyframe_insert("location", frame=q)
    alvo.location = olha
    alvo.keyframe_insert("location", frame=q)
    foco.location = Vector(olha) + Vector((0.02, -0.08, 0.40))
    foco.keyframe_insert("location", frame=q)


chave_camera(1, (0.10, -0.50, 0.36), (0.0, 0.03, 0.0))
chave_camera(26, (0.03, -0.32, 0.25), (-0.01, 0.0, 0.0))
for i, b in enumerate(dados["baloes"]):
    c = mundo(b["c"]).lerp(mundo(b["linha"][1]), 0.45)  # mira entre o balão e a cota
    lado = 0.03 * math.sin(i * 1.7)
    q0 = INICIO + i * PASSO
    # chega um quadro antes do balão nascer e fica até a seta encostar na cota, aproximando devagar
    chave_camera(q0 - 1, (c.x + lado, c.y - 0.078, 0.13), (c.x, c.y + 0.004, 0.0))
    chave_camera(q0 + 9, (c.x + lado * 0.8, c.y - 0.07, 0.116), (c.x, c.y + 0.004, 0.0))
fim_baloes = INICIO + len(dados["baloes"]) * PASSO
chave_camera(fim_baloes + 10, (0.0, -0.17, 0.36), (0.0, 0.0, 0.0))
chave_camera(fim_baloes + 30, (0.0, -0.03, 0.43), (0.0, 0.004, 0.0))
TOTAL = fim_baloes + 46
chave_camera(TOTAL, (0.11, -0.36, 0.30), (0.01, 0.0, 0.0))
cena.frame_start, cena.frame_end = 1, TOTAL

# ------------------------------------------------------------------ saída: WebP quando a versão tem, senão PNG
SAIDA.mkdir(parents=True, exist_ok=True)
img = cena.render.image_settings
if tenta(img, "file_format", "WEBP"):
    img.quality, img.color_mode = 92, "RGB"
else:
    img.file_format, img.color_mode, img.compression = "PNG", "RGB", 30
print("TOTAL_QUADROS", TOTAL, "FORMATO", img.file_format, "LARGURA", LARGURA, "AMOSTRAS", AMOSTRAS)
if MODO == "filme":
    # quadro já pronto é pulado: se o computador desligar, é só rodar de novo que continua de onde parou
    cena.render.use_overwrite, cena.render.use_placeholder = False, True
    for f in SAIDA.glob("f*.*"):  # quadro que ficou pela metade (arquivo vazio) é refeito
        if f.stat().st_size == 0:
            f.unlink()
    cena.render.filepath = str(SAIDA / "f###")
    bpy.ops.render.render(animation=True)
else:
    for q in SO_QUADROS or (1, 26, INICIO + 8, INICIO + 4 * PASSO + 10, fim_baloes + 30, TOTAL):
        cena.frame_set(q)
        cena.render.filepath = str(SAIDA / f"f{q:03d}")
        bpy.ops.render.render(write_still=True)
print("PRONTO")
