# Corona de oro y diamantes: la misma geometría de la portada «Gala» del sitio, trazada con Cycles.
# Uso: ver ../LEEME.md. Vistas: frente, tres, macro, macro2, final, flor, baja.
# FLORES=1 agrega pétalos y luces rosadas; HILOS limita los núcleos que usa.
import bpy, json, math, os, random, sys
from mathutils import Matrix, Vector
args = sys.argv[1:]
out, W, H, SAMPLES, view = args[0], int(args[1]), int(args[2]), int(args[3]), args[4]
random.seed(7)
FLORES = os.environ.get('FLORES') == '1'
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
data = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tiara.json')))   # lo escribe geometria.ts
def P(p): return Vector((p[0], -p[2], p[1]))   # y arriba -> z arriba

def mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    return m, nt, o
def gold(rough=0.13, color=(0.93, 0.60, 0.20)):
    m, nt, o = mat('oro')
    b = nt.nodes.new('ShaderNodeBsdfPrincipled')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Metallic'].default_value = 1
    b.inputs['Roughness'].default_value = rough
    n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 34; n.inputs['Detail'].default_value = 3
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.035
    nt.links.new(n.outputs['Fac'], bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    nt.links.new(b.outputs['BSDF'], o.inputs['Surface'])
    return m
def diamond(name='diamante', mix=0.62, scale=3.2, tint=(1, 1, 1)):
    m, nt, o = mat(name); N = nt.nodes.new; L = nt.links.new
    add1 = N('ShaderNodeAddShader'); add2 = N('ShaderNodeAddShader'); gl = []
    for c, ior in (((1,0,0,1), 2.41), ((0,1,0,1), 2.42), ((0,0,1,1), 2.432)):
        g = N('ShaderNodeBsdfGlass'); g.inputs['Color'].default_value = c; g.inputs['IOR'].default_value = ior; g.inputs['Roughness'].default_value = 0.0; gl.append(g)
    L(gl[0].outputs[0], add1.inputs[0]); L(gl[1].outputs[0], add1.inputs[1]); L(add1.outputs[0], add2.inputs[0]); L(gl[2].outputs[0], add2.inputs[1])
    # Cada faceta «refleja» un estudio de pantallas blancas: contraste limpio de brillante, sin depender del ruido del vidrio.
    tc = N('ShaderNodeTexCoord'); vo = N('ShaderNodeTexVoronoi'); vo.inputs['Scale'].default_value = scale; vo.feature = 'F1'
    oi = N('ShaderNodeObjectInfo'); av = N('ShaderNodeVectorMath'); av.operation = 'ADD'; L(tc.outputs['Reflection'], av.inputs[0]); cm = N('ShaderNodeCombineXYZ'); L(oi.outputs['Random'], cm.inputs[0]); L(oi.outputs['Random'], cm.inputs[2]); L(cm.outputs[0], av.inputs[1]); L(av.outputs[0], vo.inputs['Vector'])
    cr = N('ShaderNodeValToRGB'); cr.color_ramp.interpolation = 'EASE'; e = cr.color_ramp.elements
    T = lambda a, b, c: (a * tint[0], b * tint[1], c * tint[2], 1)
    e[0].position = 0.16; e[0].color = T(1, .97, .92); e[1].position = 0.62; e[1].color = T(.035, .032, .036); k = e.new(0.36); k.color = T(.36, .34, .34)
    L(vo.outputs['Distance'], cr.inputs['Fac']); em = N('ShaderNodeEmission'); em.inputs['Strength'].default_value = 2.6; L(cr.outputs['Color'], em.inputs['Color'])
    ms = N('ShaderNodeMixShader'); ms.inputs[0].default_value = mix; L(add2.outputs[0], ms.inputs[1]); L(em.outputs[0], ms.inputs[2]); L(ms.outputs[0], o.inputs['Surface'])
    return m
GOLD, DIA, HEARTGEM = gold(), diamond(), diamond('corazon', 0.72, 2.4, (1, .10, .42)) if FLORES else diamond('corazon', 0.40, 2.4)

def curve(points, radius, closed=False, taper=True):
    c = bpy.data.curves.new('alambre', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = 1.0; c.bevel_resolution = 5; c.resolution_u = 3; c.use_fill_caps = True
    s = c.splines.new('POLY'); s.points.add(len(points) - 1); s.use_cyclic_u = closed
    n = len(points) - 1
    for i, p in enumerate(points):
        v = P(p); t = i / n
        k = 1 if not taper else 0.55 + 0.45 * min(1, min(t, 1 - t) * 7)
        s.points[i].co = (v.x, v.y, v.z, 1); s.points[i].radius = radius * k
    ob = bpy.data.objects.new('alambre', c); scene.collection.objects.link(ob); c.materials.append(GOLD)
    for sp in c.splines: sp.use_smooth = True
    return ob
BALLS = {}
def ball(center, r, m):
    if m.name not in BALLS:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=16, radius=1); ob = bpy.context.object; me = ob.data; me.materials.append(m)
        for p_ in me.polygons: p_.use_smooth = True
        bpy.data.objects.remove(ob); BALLS[m.name] = me
    ob = bpy.data.objects.new('bola', BALLS[m.name]); ob.location = center; ob.scale = (r, r, r); scene.collection.objects.link(ob); return ob

for w in data['wires']:
    curve(w['p'], w['r'])
    for end in (w['p'][0], w['p'][-1]): ball(P(end), w['r'] * 0.95, GOLD)
curve(data['rings'][0], 0.058, True, False); curve(data['rings'][1], 0.066, True, False)
# Placa entre los dos aros
top, bot = data['rings']; n = len(top)
verts, faces = [], []
for i in range(n):
    for p in (top[i], bot[i]):
        v = P(p); rr = math.hypot(v.x, v.y); f = (rr - 0.03) / rr; verts.append((v.x * f, v.y * f, v.z))
for i in range(n):
    a, b = i * 2, ((i + 1) % n) * 2; faces.append((a, a + 1, b + 1, b))
me = bpy.data.meshes.new('placa'); me.from_pydata(verts, [], faces); me.materials.append(GOLD)
pl = bpy.data.objects.new('placa', me); scene.collection.objects.link(pl); md = pl.modifiers.new('g', 'SOLIDIFY'); md.thickness = 0.03

# Brillante redondo (57 facetas simplificadas), con su engaste de cuatro garras
def brilliant():
    v = [(0, 0, -0.86)]; f = []
    N = 16
    def ringv(r, z, off=0): 
        s = len(v)
        for i in range(N): a = (i + off) * 2 * math.pi / N; v.append((r * math.cos(a), r * math.sin(a), z))
        return s
    lo = ringv(0.55, -0.418, 0.5); g0 = ringv(1.0, -0.03); g1 = ringv(1.0, 0.03); mi = ringv(0.8, 0.2, 0.5)
    N8 = 8; tb = len(v)
    for i in range(N8): a = i * 2 * math.pi / N8; v.append((0.56 * math.cos(a), 0.56 * math.sin(a), 0.33))
    for i in range(N):
        j = (i + 1) % N
        f.append((0, lo + j, lo + i))
        f.append((lo + i, g0 + j, g0 + i)); f.append((lo + i, lo + j, g0 + j))
        f.append((g0 + i, g0 + j, g1 + j, g1 + i))
        f.append((g1 + i, g1 + j, mi + i)); f.append((mi + i, g1 + j, mi + j))
    for k in range(N8):
        a, b = tb + k, tb + (k + 1) % N8
        i0, i1, i2 = mi + (2 * k) % N, mi + (2 * k + 1) % N, mi + (2 * k - 1) % N
        f.append((a, i2, i0)); f.append((a, i0, b)); f.append((b, i0, i1))
    f.append(tuple(tb + k for k in range(N8)))
    me = bpy.data.meshes.new('brillante'); me.from_pydata(v, [], f); me.validate(); me.update()
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    me.materials.append(DIA); return me
GEM = brilliant()
bpy.ops.mesh.primitive_torus_add(major_radius=1.04, minor_radius=0.13, major_segments=32, minor_segments=8)
BEZEL = bpy.context.object.data; BEZEL.materials.append(GOLD)
for p_ in BEZEL.polygons: p_.use_smooth = True
bpy.data.objects.remove(bpy.context.object)
bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.17); CLAW = bpy.context.object.data; CLAW.materials.append(GOLD)
for p_ in CLAW.polygons: p_.use_smooth = True
bpy.data.objects.remove(bpy.context.object)
for g in data['gems']:
    c = P(g['c']); nrm = Vector((c.x, c.y, 0)).normalized(); s = g['s'] * 1.12
    rot = nrm.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    M = Matrix.Translation(c + nrm * 0.03) @ rot @ Matrix.Scale(s, 4)
    for me in (GEM, BEZEL):
        ob = bpy.data.objects.new('g', me); scene.collection.objects.link(ob); ob.matrix_world = M
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        ob = bpy.data.objects.new('garra', CLAW); scene.collection.objects.link(ob); ob.matrix_world = M @ Matrix.Translation((0.93 * math.cos(a), 0.93 * math.sin(a), 0.12))

# Corazón: gema grande facetada con marco de oro
h = data['heart']; hc = P(h['c']); size = h['size']
ol = [((x) * size, (y - 0.56) * size) for x, y in h['outline']]
def heart_gem():
    N = 32; pts = [ol[int(i * len(ol) / N) % len(ol)] for i in range(N)]
    v, f = [], []
    def lay(k, y): 
        s = len(v)
        for x, z in pts: v.append((x * k, y, z * k))
        return s
    back = lay(0.45, 0.17); gb = lay(0.9, 0.02); gf = lay(0.9, -0.02); mid = lay(0.72, -0.12); tab = lay(0.52, -0.16)
    for a, b in ((back, gb), (gb, gf), (gf, mid), (mid, tab)):
        for i in range(N):
            j = (i + 1) % N
            if (a, b) == (gb, gf): f.append((a + i, a + j, b + j, b + i))
            else: f.append((a + i, a + j, b + i)); f.append((b + i, a + j, b + j))
    f.append(tuple(range(back, back + N))[::-1]); f.append(tuple(range(tab, tab + N)))
    me = bpy.data.meshes.new('corazon'); me.from_pydata(v, [], f); me.validate()
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    me.materials.append(HEARTGEM); return me
ob = bpy.data.objects.new('corazon', heart_gem()); ob.location = hc; scene.collection.objects.link(ob)
c = bpy.data.curves.new('marco', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = 0.062; c.bevel_resolution = 6
s = c.splines.new('POLY'); s.points.add(len(ol) - 1); s.use_cyclic_u = True
for i, (x, z) in enumerate(ol): s.points[i].co = (x * 0.98, 0, z * 0.98, 1)
for sp in c.splines: sp.use_smooth = True
c.materials.append(GOLD); ob = bpy.data.objects.new('marco', c); ob.location = hc; scene.collection.objects.link(ob)
# Perlitas de oro alrededor del corazón
acc = 0; step = 0.105
for i in range(len(ol)):
    x0, z0 = ol[i]; x1, z1 = ol[(i + 1) % len(ol)]; d = math.hypot(x1 - x0, z1 - z0); acc += d
    if acc >= step:
        acc = 0; ball(hc + Vector((x1 * 1.09, -0.02, z1 * 1.09)), 0.036, GOLD)

floor_z = data['bands'][1] - 0.066
# Piso negro brillante
bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, floor_z)); fl = bpy.context.object
m, nt, o = mat('piso'); b = nt.nodes.new('ShaderNodeBsdfPrincipled'); b.inputs['Base Color'].default_value = (0.0065, 0.0045, 0.0028, 1); b.inputs['Roughness'].default_value = 0.16; b.inputs['Coat Weight'].default_value = 0.5; b.inputs['Coat Roughness'].default_value = 0.05
nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 1.6; nz.inputs['Detail'].default_value = 6
mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['To Min'].default_value = 0.1; mr.inputs['To Max'].default_value = 0.3
nt.links.new(nz.outputs['Fac'], mr.inputs['Value']); nt.links.new(mr.outputs['Result'], b.inputs['Roughness']); nt.links.new(b.outputs['BSDF'], o.inputs['Surface']); fl.data.materials.append(m)

def emis(name, color, power):
    m, nt, o = mat(name); e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = (*color, 1); e.inputs['Strength'].default_value = power; nt.links.new(e.outputs[0], o.inputs['Surface']); return m
# Luces de fondo desenfocadas (bokeh)
warm = [emis('l%d' % i, c, p) for i, (c, p) in enumerate([((1, 0.52, 0.13), 20), ((1, 0.62, 0.22), 24), ((1, 0.38, 0.08), 16), ((1, 0.72, 0.36), 26)] if not FLORES else [((1, 0.10, 0.36), 17), ((1, 0.46, 0.14), 20), ((0.86, 0.16, 0.62), 15), ((1, 0.68, 0.34), 22), ((1, 0.26, 0.30), 17)])]
for i in range(130):
    a = random.uniform(-1, 1); r = random.uniform(15, 27)
    x = a * r * 0.9; y = math.sqrt(max(1, r * r - x * x)); z = floor_z + abs(random.gauss(0, 1)) * 3.1 + 0.1
    rr_ = random.uniform(0.03, 0.085); ball((x, y, z), rr_, random.choice(warm))

if FLORES:
    # Pétalos: láminas curvas translúcidas, regadas en el piso y cayendo alrededor.
    pm, nt, o = mat('petalo'); N = nt.nodes.new; L = nt.links.new
    oi = N('ShaderNodeObjectInfo'); cr = N('ShaderNodeValToRGB'); e = cr.color_ramp.elements
    e[0].position = 0; e[0].color = (.58, .008, .10, 1); e[1].position = 1; e[1].color = (1, .42, .30, 1)
    for p_, c_ in ((.32, (.86, .03, .20, 1)), (.58, (.95, .16, .34, 1)), (.80, (.98, .46, .56, 1))): k = e.new(p_); k.color = c_
    L(oi.outputs['Random'], cr.inputs['Fac'])
    tc = N('ShaderNodeTexCoord'); sx = N('ShaderNodeSeparateXYZ'); L(tc.outputs['Generated'], sx.inputs[0])
    tip = N('ShaderNodeMix'); tip.data_type = 'RGBA'; tip.inputs[7].default_value = (1, .72, .70, 1); mr = N('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = .45; mr.inputs['To Max'].default_value = .42
    L(sx.outputs[1], mr.inputs['Value']); L(mr.outputs[0], tip.inputs['Factor']); L(cr.outputs['Color'], tip.inputs[6])
    pb = N('ShaderNodeBsdfPrincipled'); pb.inputs['Roughness'].default_value = .42; pb.inputs['Coat Weight'].default_value = .18; L(tip.outputs[2], pb.inputs['Base Color'])
    tr = N('ShaderNodeBsdfTranslucent'); L(tip.outputs[2], tr.inputs['Color']); ms = N('ShaderNodeMixShader'); ms.inputs[0].default_value = .38; L(pb.outputs[0], ms.inputs[1]); L(tr.outputs[0], ms.inputs[2]); L(ms.outputs[0], o.inputs['Surface'])
    def petal(seed):
        r = random.Random(seed); nu, nv = 14, 20; curl = r.uniform(.5, 1.25); cup = r.uniform(.25, .6); wav = r.uniform(.02, .07); wide = r.uniform(.62, .86); v, f = [], []
        for j in range(nv + 1):
            t = j / nv; half = wide * .5 * (math.sin(math.pi * min(1, t ** .62 * .96 + .02)) ** .8 + .05); ang = (t - .35) * curl
            yy = math.sin(ang) / curl; zz = (1 - math.cos(ang)) / curl
            for i in range(nu + 1):
                u = i / nu * 2 - 1; x = u * half
                v.append((x, yy, zz + cup * x * x + wav * math.sin(5 * t + 3 * u + seed) * abs(u) - (.05 * math.exp(-(u * 9) ** 2) * t)))
        for j in range(nv):
            for i in range(nu): a = j * (nu + 1) + i; f.append((a, a + 1, a + nu + 2, a + nu + 1))
        me = bpy.data.meshes.new('petalo'); me.from_pydata(v, [], f); me.materials.append(pm)
        for q in me.polygons: q.use_smooth = True
        return me
    SHAPES = [petal(i) for i in range(9)]
    def put(x, y, z, size, tilt):
        ob = bpy.data.objects.new('petalo', random.choice(SHAPES)); ob.location = (x, y, z); ob.scale = (size,) * 3
        ob.rotation_euler = (random.gauss(0, tilt), random.gauss(0, tilt), random.uniform(0, 6.28)); scene.collection.objects.link(ob)
    k = 0
    while k < 120:   # en el piso
        a = random.uniform(0, 6.28); r = 2.95 + abs(random.gauss(0, 1)) * 3.0; x, y = r * math.cos(a), r * math.sin(a)
        if y < -7: continue
        size = random.uniform(.55, .95); put(x, y, floor_z + .05 + .07 * size, size, .22); k += 1
    for _ in range(9):   # dentro y sobre la corona
        put(random.uniform(-1.7, 1.7), random.uniform(-1.2, 1.4), floor_z + .12, random.uniform(.5, .8), .4)
    for _ in range(34):   # cayendo, detrás
        put(random.uniform(-7, 7), random.uniform(1.5, 10), random.uniform(.8, 6.5), random.uniform(.45, .8), 1.4)
    for x, y, z in ((-2.5, -4.6, 3.1), (2.9, -4.2, 2.7), (-1.2, -3.4, 3.7), (3.4, -5.0, .9), (-3.3, -5.2, 1.4)): put(x, y, z, random.uniform(.34, .5), 1.2)   # cayendo, delante

def area(loc, target, sx, sy, power, color):
    l = bpy.data.lights.new('luz', 'AREA'); l.shape = 'RECTANGLE'; l.size = sx; l.size_y = sy; l.energy = power; l.color = color
    ob = bpy.data.objects.new('luz', l); ob.location = loc; ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); scene.collection.objects.link(ob); ob.visible_camera = False; return ob
W1 = (1.0, 0.80, 0.52); W2 = (1.0, 0.92, 0.80)
area((-5.5, -5.5, 6.0), (0, 0, 0.8), 2.4, 4.0, 620, W2)      # principal
area((6.5, -3.5, 3.0), (0, 0, 0.8), 0.6, 5.0, 330, W1)       # tira derecha
back3 = area((-6.5, 2.5, 2.2), (0, 0, 0.8), 0.6, 5.0, 420, W1)       # contra izquierda
back = area((3.5, 6.5, 5.0), (0, 0, 0.8), 3.0, 2.0, 760, W1)        # contra
area((0, -7.5, 1.2), (0, 0, 0.9), 5.0, 0.25, 110, W2)        # brillo bajo al frente
area((0, 0.5, 8.0), (0, 0, 0), 2.6, 2.6, 420, W2)            # cenital
rosas = [area((-7.0, 4.5, 3.2), (0, 0, .6), 1.2, 4.0, 520, (1, .22, .48)), area((6.5, 5.0, 2.4), (0, 0, .6), 1.0, 3.0, 300, (1, .34, .30))] if FLORES else []   # contras rosadas
w = bpy.data.worlds.new('m'); scene.world = w; w.use_nodes = True; wn = w.node_tree; bg = wn.nodes['Background']
# La cámara ve la sala oscura; el oro y los diamantes «ven» un estudio lleno de pantallas de luz (así chispean).
lp = wn.nodes.new('ShaderNodeLightPath'); tc = wn.nodes.new('ShaderNodeTexCoord'); vo = wn.nodes.new('ShaderNodeTexVoronoi'); vo.inputs['Scale'].default_value = 5.5; vo.feature = 'F1'
cr = wn.nodes.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].position = 0.30; cr.color_ramp.elements[0].color = (11, 10.2, 9.0, 1); cr.color_ramp.elements[1].position = 0.42; cr.color_ramp.elements[1].color = (0.75, 0.66, 0.54, 1)
mx = wn.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs[7].default_value = (0.010, 0.0062, 0.0034, 1)
wn.links.new(tc.outputs['Generated'], vo.inputs['Vector']); wn.links.new(vo.outputs['Distance'], cr.inputs['Fac']); wn.links.new(cr.outputs['Color'], mx.inputs[6]); iv = wn.nodes.new('ShaderNodeMath'); iv.operation = 'SUBTRACT'; iv.inputs[0].default_value = 1; wn.links.new(lp.outputs['Is Transmission Ray'], iv.inputs[1]); wn.links.new(iv.outputs[0], mx.inputs['Factor']); wn.links.new(mx.outputs[2], bg.inputs['Color']); bg.inputs['Strength'].default_value = 1

# Las luces de contra iluminan la corona pero no manchan el piso
sin = bpy.data.collections.new('sin_piso'); sin.objects.link(fl); sin.collection_objects[0].light_linking.link_state = 'EXCLUDE'
for l_ in (back, back3, *rosas): l_.light_linking.receiver_collection = sin
cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); scene.collection.objects.link(co); scene.camera = co
VIEWS = {   # posición, objetivo, lente, foco, f
  'frente': ((0.0, -13.4, 2.3), (0, 0, 1.25), 62, None, 1.1),
  'tres':   ((-5.0, -9.6, 2.5), (-0.1, 0, 0.98), 70, None, 0.9),
  'macro':  ((-3.1, -8.4, 2.0), (-0.25, -2.0, 1.25), 62, None, 0.8),
  'macro2': ((-3.3, -8.9, 2.0), (-0.45, -2.0, 1.12), 58, None, 0.8),
  'final':  ((0.0, -22.0, 2.0), (0, 0, 0.76), 58, None, 0.72),
  'flor':   ((3.1, -10.9, 3.1), (0.1, -0.7, 0.98), 55, None, 0.95),
  'baja':   ((1.9, -9.6, 0.55), (0.25, 0, 1.30), 60, None, 0.9),
}
pos, tgt, lens, foc, f = VIEWS[view]
co.location = pos; co.rotation_euler = (Vector(tgt) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler(); cam.lens = lens
cam.dof.use_dof = True; cam.dof.focus_distance = (Vector((0, -2.55, 1.3)) - Vector(pos)).length; cam.dof.aperture_fstop = f / 10; cam.dof.aperture_blades = 0
if len(args) > 5: cam.shift_x = float(args[5])
if len(args) > 6: cam.shift_y = float(args[6])
scene.render.engine = 'CYCLES'; cy = scene.cycles; cy.device = 'CPU'; cy.samples = SAMPLES; scene.render.threads_mode = 'FIXED'; scene.render.threads = int(os.environ.get('HILOS', '4')); cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.03
cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'; cy.max_bounces = 14; cy.transmission_bounces = 12; cy.glossy_bounces = 6; cy.caustics_reflective = False; cy.caustics_refractive = False; cy.sample_clamp_indirect = 6
scene.render.resolution_x = W; scene.render.resolution_y = H; scene.render.resolution_percentage = 100
scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - Medium High Contrast'; scene.view_settings.exposure = 0.15
scene.render.image_settings.file_format = 'PNG'; scene.render.image_settings.color_depth = '16'; scene.render.filepath = out
import time; t = time.time(); bpy.ops.render.render(write_still=True); print('render', round(time.time() - t, 1), 's')
