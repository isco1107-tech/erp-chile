# Ilustración 3D de una pasarela: piso negro brillante, marcos de luz dorada, focos con bruma y sillas doradas.
# Uso: ver ../LEEME.md. Vistas: centro, lado, alto, estrella. HILOS limita los núcleos que usa.
# ESTRELLA=1 cambia el oro por plata y los marcos por la estrella de ocho puntas de Miss Temuco, con el público de un estadio.
import bpy, math, os, random, sys
from mathutils import Vector
args = sys.argv[1:]
out, W, H, SAMPLES, view = args[0], int(args[1]), int(args[2]), int(args[3]), args[4]
random.seed(11)
ESTRELLA = os.environ.get('ESTRELLA') == '1'
pick = lambda oro, plata: plata if ESTRELLA else oro
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
def mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); return m, nt, nt.nodes.new('ShaderNodeOutputMaterial')
def pbr(name, color, metal=0, rough=0.5, coat=0):
    m, nt, o = mat(name); b = nt.nodes.new('ShaderNodeBsdfPrincipled'); b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough; b.inputs['Coat Weight'].default_value = coat
    nt.links.new(b.outputs['BSDF'], o.inputs['Surface']); return m
def emis(name, color, power):
    m, nt, o = mat(name); e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = (*color, 1); e.inputs['Strength'].default_value = power; nt.links.new(e.outputs[0], o.inputs['Surface']); return m
GOLD = pbr('oro', pick((0.86, 0.54, 0.18), (0.72, 0.76, 0.88)), 1, 0.24); BLACK = pbr('negro', (0.012, 0.009, 0.006), 0, 0.42); VELVET = pbr('terciopelo', pick((0.10, 0.006, 0.016), (0.022, 0.014, 0.085)), 0, 0.85)
LED = emis('led', pick((1.0, 0.47, 0.10), (0.52, 0.56, 1.0)), pick(9, 6)); LED2 = emis('led2', pick((1.0, 0.50, 0.13), (0.70, 0.62, 1.0)), 8.5); LED3 = emis('led3', (0.06, 0.42, 0.92), 5); WALL = emis('fondo', pick((1.0, 0.50, 0.15), (0.50, 0.56, 1.0)), 1.7); PAPER = pbr('papelito', pick((1.0, 0.72, 0.30), (0.80, 0.86, 1.0)), 0.85, 0.32)
# Piso de la pasarela: laca negra con reflejo largo y apenas irregular
m, nt, o = mat('laca'); b = nt.nodes.new('ShaderNodeBsdfPrincipled'); b.inputs['Base Color'].default_value = (0.010, 0.0075, 0.005, 1); b.inputs['Coat Weight'].default_value = 0.6; b.inputs['Coat Roughness'].default_value = 0.04
nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 1.1; nz.inputs['Detail'].default_value = 7; mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['To Min'].default_value = 0.06; mr.inputs['To Max'].default_value = 0.26
nt.links.new(nz.outputs['Fac'], mr.inputs['Value']); nt.links.new(mr.outputs['Result'], b.inputs['Roughness']); nt.links.new(b.outputs['BSDF'], o.inputs['Surface']); LACQ = m

CUBE = bpy.data.meshes.new('cubo'); CUBE.from_pydata([(x, y, z) for x in (-.5, .5) for y in (-.5, .5) for z in (-.5, .5)], [], [(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)])
meshes = {}
def box(loc, size, material, bevel=0):
    key = material.name
    if key not in meshes: me = CUBE.copy(); me.materials.append(material); meshes[key] = me
    ob = bpy.data.objects.new('caja', meshes[key]); ob.location = loc; ob.scale = size; scene.collection.objects.link(ob)
    if bevel: md = ob.modifiers.new('b', 'BEVEL'); md.width = bevel; md.segments = 2
    return ob
RW, RH, L = 2.6, 0.34, 34.0        # ancho, alto y largo de la pasarela (hacia +y)
box((0, L / 2 - 3, RH / 2), (RW, L, RH), LACQ)
for s in (-1, 1):
    box((s * (RW / 2 + 0.006), L / 2 - 3, RH - 0.03), (0.012, L, 0.035), LED)          # canto iluminado
    box((s * (RW / 2 - 0.05), L / 2 - 3, RH + 0.003), (0.022, L, 0.006), LED)               # línea dorada en el borde
    box((s * (RW / 2 + 0.004), L / 2 - 3, 0.05), (0.008, L, 0.02), LED)
bpy.ops.mesh.primitive_plane_add(size=80, location=(0, 20, 0)); bpy.context.object.data.materials.append(LACQ)
# Marcos de luz
def star(tip, side, cz, y, r, material):
    # La estrella de festival-art.ts (festivalStarVertices): solo bordes rectos o a 45°.
    quarter = [(tip, side), (side, side), (side, tip), (0, tip - side)]; pts = []
    for k in range(4):
        for a, b in quarter:
            for _ in range(k): a, b = -b, a
            pts.append(Vector((a, y, cz + b)))
    for a, b in zip(pts, pts[1:] + pts[:1]):
        d = b - a; ob = box((a + b) / 2, (r, r, d.length + r), material); ob.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    return pts
FW, FH = 6.0, 4.5
for i in range(7):
    y = 5.2 + i * 3.7
    if ESTRELLA:
        star(2.75, 1.018, 1.98, y, 0.028, LED2); star(2.23, 0.80, 1.98, y + 0.02, 0.020, LED3)   # los dos bordes de su franja
        continue
    for s in (-1, 1):
        box((s * FW / 2, y, FH / 2), (0.10, 0.22, FH), BLACK)
        box((s * (FW / 2 - 0.056), y - 0.0, FH / 2), (0.012, 0.05, FH - 0.1), LED2)
    box((0, y, FH), (FW + 0.10, 0.22, 0.10), BLACK); box((0, y, FH - 0.056), (FW - 0.1, 0.05, 0.012), LED2)
# Fondo: arco luminoso y telón
end = L - 3 + 0.4
def arch(w, h, y, depth, material, t):
    c = bpy.data.curves.new('arco', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = t; c.bevel_resolution = 4
    pts = [(-w / 2, y, 0), (-w / 2, y, h - w / 2)] + [(math.cos(a) * w / 2, y, h - w / 2 + math.sin(a) * w / 2) for a in [math.pi - k * math.pi / 28 for k in range(1, 28)]] + [(w / 2, y, h - w / 2), (w / 2, y, 0)]
    s = c.splines.new('POLY'); s.points.add(len(pts) - 1)
    for i, p in enumerate(pts): s.points[i].co = (*p, 1)
    ob = bpy.data.objects.new('arco', c); c.materials.append(material); scene.collection.objects.link(ob)
if ESTRELLA:
    me = bpy.data.meshes.new('estrella'); me.from_pydata(star(2.3, 0.851, 1.98, end, 0.05, LED2), [], [tuple(range(16))]); me.materials.append(WALL)
    ob = bpy.data.objects.new('estrella', me); ob.location = (0, 0.5, 0); scene.collection.objects.link(ob)
else:
    arch(2.7, 3.7, end, 0, LED2, 0.03); arch(3.4, 4.05, end + 0.05, 0, GOLD, 0.05)
    bpy.ops.mesh.primitive_circle_add(vertices=48, radius=1.3, fill_type='NGON', location=(0, end + 0.5, 2.1), rotation=(math.pi / 2, 0, 0)); bpy.context.object.scale = (1, 1.35, 1); bpy.context.object.data.materials.append(WALL)
for i in range(90):                                                                     # telón con pliegues
    x = -11 + i * 0.247; box((x, end + 1.4 + 0.12 * math.sin(i * 1.9), 3), (0.2, 0.16 + 0.1 * (i % 2), 6.4), VELVET)
# Sillas doradas a ambos lados
def chair():
    v, f = [], []
    def add(c, s, rot=0):
        k = len(v)
        for x in (-.5, .5):
            for y in (-.5, .5):
                for z in (-.5, .5): v.append((c[0] + x * s[0], c[1] + y * s[1], c[2] + z * s[2]))
        f.extend([tuple(k + q for q in fc) for fc in ((0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3))])
    for x in (-.19, .19):
        add((x, -.19, .23), (.026, .026, .46)); add((x, .19, .47), (.026, .026, .94))
        add((x, 0, .16), (.018, .38, .018))
    add((0, 0, .46), (.42, .42, .03))
    for z in (.62, .78, .93): add((0, .19, z), (.38, .022, .026))
    for x in (-.1, 0, .1): add((x, .19, .775), (.016, .016, .31))
    add((0, -.19, .16), (.38, .018, .018)); add((0, .19, .2), (.38, .018, .018))
    n = len(f); add((0, -.005, .50), (.39, .39, .05))
    me = bpy.data.meshes.new('silla'); me.from_pydata(v, [], f); me.materials.append(GOLD); me.materials.append(VELVET)
    for q in range(n, len(f)): me.polygons[q].material_index = 1
    return me
CH = chair()
for row in range(3):
    for k in range(34):
        for s in (-1, 1):
            ob = bpy.data.objects.new('silla', CH); ob.location = (s * (2.25 + row * 0.95), 0.4 + k * 0.72 + (row % 2) * 0.2, 0)
            ob.rotation_euler = (0, 0, s * -math.pi / 2 + random.uniform(-.05, .05)); scene.collection.objects.link(ob)
# Papelitos dorados sobre la pasarela y en el aire
q = bpy.data.meshes.new('papel'); q.from_pydata([(-.5, -.5, 0), (.5, -.5, 0), (.5, .5, 0), (-.5, .5, 0)], [], [(0, 1, 2, 3)]); q.materials.append(PAPER)
for i in range(420):
    ob = bpy.data.objects.new('p', q); s = random.uniform(.035, .075); ob.scale = (s, s * .55, 1)
    if i < 250: ob.location = (random.uniform(-RW / 2 + .05, RW / 2 - .05), random.uniform(-1.5, 22), RH + random.uniform(.002, .012)); ob.rotation_euler = (random.uniform(-.2, .2), random.uniform(-.2, .2), random.uniform(0, 6.3))
    else: ob.location = (random.uniform(-2.8, 2.8), random.uniform(-0.5, 20), random.uniform(.7, 4.6)); ob.rotation_euler = [random.uniform(0, 6.3) for _ in range(3)]
    scene.collection.objects.link(ob)
if ESTRELLA:   # las lucecitas del público, en galerías a ambos lados
    tones = [emis('publico%d' % i, c, 7) for i, c in enumerate([(.72, .80, 1), (.56, .48, 1), (.30, .78, 1)])]
    for _ in range(900):
        d = random.uniform(0, 1) ** .8; x = 5.4 + d * 12; r = random.uniform(.012, .030)
        ob = box((random.choice((-1, 1)) * x, random.uniform(1, 34), .9 + d * 6.2 + random.uniform(-.2, .2)), (r, r, r), random.choice(tones)); ob.rotation_euler = (.6, .6, 0)
# Focos con bruma
def spot(loc, target, power, size, blend=0.35, color=pick((1, .80, .52), (.66, .74, 1))):
    l = bpy.data.lights.new('foco', 'SPOT'); l.energy = power; l.spot_size = math.radians(size); l.spot_blend = blend; l.color = color; l.shadow_soft_size = 0.06
    ob = bpy.data.objects.new('foco', l); ob.location = loc; ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); scene.collection.objects.link(ob)
for i, (x, y, tx, ty) in enumerate([(-3.6, 9, .5, 12.5), (3.6, 9, -.5, 12.5), (-4.4, 16, .3, 20), (4.4, 16, -.3, 20), (-1.6, 24, .9, 27), (1.6, 24, -.9, 27), (-3.0, 3.5, .4, 6.0), (3.0, 3.5, -.4, 6.0)]):
    spot((x, y, 6.6), (tx, ty, RH), pick(9500, 15000) if i < 6 else 5200, 15)
def area(loc, target, sx, sy, power, color):
    l = bpy.data.lights.new('luz', 'AREA'); l.shape = 'RECTANGLE'; l.size = sx; l.size_y = sy; l.energy = power; l.color = color
    ob = bpy.data.objects.new('luz', l); ob.location = loc; ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); scene.collection.objects.link(ob); ob.visible_camera = False; ob.visible_glossy = False
for s in (-1, 1): area((s * 7, -1, 4.5), (s * 2.6, 6, .4), 3, 3, pick(210, 105), pick((1, .72, .42), (.60, .62, 1)))
w = bpy.data.worlds.new('m'); scene.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = pick((.0030, .0019, .0010, 1), (.0016, .0016, .0040, 1))
# Bruma pareja en la sala
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 16, 3.6)); fog = bpy.context.object; fog.scale = (22, 42, 7.4)
m, nt, o = mat('bruma'); vs = nt.nodes.new('ShaderNodeVolumeScatter'); vs.inputs['Density'].default_value = 0.0065; vs.inputs['Anisotropy'].default_value = 0.35; vs.inputs['Color'].default_value = pick((1, .92, .8, 1), (.86, .90, 1, 1)); nt.links.new(vs.outputs[0], o.inputs['Volume']); fog.data.materials.append(m)

cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); scene.collection.objects.link(co); scene.camera = co
VIEWS = {'centro': ((0, -3.4, 1.05), (0, 12, 1.62), 27, 9.0, 2.8), 'lado': ((-2.05, -1.9, 1.32), (.55, 9.5, 1.38), 30, 6.0, 2.0), 'alto': ((0, -4.4, 2.6), (0, 12, 1.2), 30, 9.0, 4.0), 'estrella': ((0, -4.0, 1.05), (0, 12, 1.70), 27, 9.4, 2.8)}
pos, tgt, lens, foc, f = VIEWS[view]
co.location = pos; co.rotation_euler = (Vector(tgt) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler(); cam.lens = lens; cam.dof.use_dof = True; cam.dof.focus_distance = foc; cam.dof.aperture_fstop = f
scene.render.engine = 'CYCLES'; cy = scene.cycles; cy.device = 'CPU'; cy.samples = SAMPLES; cy.use_adaptive_sampling = True; cy.adaptive_threshold = .03; scene.render.threads_mode = 'FIXED'; scene.render.threads = int(os.environ.get('HILOS', '4'))
cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'; cy.max_bounces = 6; cy.glossy_bounces = 5; cy.volume_bounces = 0; cy.caustics_reflective = False; cy.caustics_refractive = False; cy.sample_clamp_indirect = 4
scene.render.resolution_x = W; scene.render.resolution_y = H; scene.render.resolution_percentage = 100
scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - Medium High Contrast'; scene.view_settings.exposure = float(os.environ.get('EXPO', '0'))
scene.render.image_settings.file_format = 'PNG'; scene.render.image_settings.color_depth = '16'; scene.render.filepath = out
import time; t = time.time(); bpy.ops.render.render(write_still=True); print('render', round(time.time() - t, 1), 's')
