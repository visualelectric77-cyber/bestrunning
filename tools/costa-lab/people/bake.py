# RITMUP · costa-lab · la GENTE del paseo (paseantes y corredores) · cocido de personajes
#
# De los cuerpos base de Quaternius (CC0, en tools/lucia-lab/terceros, solo lectura) saca todo lo que necesita crowd.js:
#   out/people/people.bin + people.json   2 cuerpos (m, f) × 2 niveles de detalle, peinados elegibles, textura de poses
#   out/people/skin_m.jpg, skin_f.jpg     piel a 512² (sin la ropa interior pintada)
#   out/people/eye.jpg                    el ojo (128²)
#
# Qué hace con cada cuerpo:
#   · SUELDA la malla (viene abierta por las costuras de la textura), la hace menos «superhéroe» y alisa el tronco;
#   · manos: los dedos se dejan en una curva relajada DENTRO de la malla y pasan a depender del hueso de la mano
#     (30 huesos menos: el esqueleto que se anima tiene 22);
#   · zapatillas: los dedos del pie se recogen y se tapan con una puntera lisa; el pie se engorda unos milímetros;
#   · peinados, cejas, ojos y barba como sub-mallas con un identificador (aSel) que la instancia enciende o apaga;
#   · L1: la misma malla decimada (el Decimate de Blender conserva pesos y UV);
#   · ANIMACIÓN POR ESQUELETO: por clip, N poses; por pose y hueso, un cuaternión y una traslación ya multiplicados por la
#     inversa de reposo (en espacio de three: Y arriba, mirando a +Z). Los clips de la biblioteca son de videojuego
#     (carrera a 19 km/h inclinada 24°, andar encorvado, reposo de héroe con las piernas abiertas): aquí se enderezan, se
#     acorta la zancada y los pies se CLAVAN al suelo con cinemática inversa: en el apoyo retroceden en línea recta a la
#     velocidad exacta de la zancada que se declara en people.json.
#   · La ROPA no se cuece: la decide el sombreador por píxel a partir de la posición de reposo (que es el atributo cocido)
#     y de los puntos de referencia del cuerpo que van en people.json (cadera, tobillo, hombro, muñeca, cuello).
#
# Uso (unos segundos):
#   nice -n 10 /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/costa-lab/people/bake.py
#   … -- --only m   (un solo cuerpo, para probar)   · --l1 1500 (triángulos del nivel lejano)
import bpy, bmesh, json, math, os, struct, sys
import numpy as np
from mathutils import Matrix, Vector, Quaternion

HERE = os.path.dirname(os.path.abspath(__file__)); LAB = os.path.dirname(HERE); ROOT = os.path.dirname(os.path.dirname(LAB))
T3 = os.path.join(ROOT, 'tools', 'lucia-lab', 'terceros')
UBC = os.path.join(T3, 'ubc', 'Universal Base Characters[Standard]')
ANIM = os.path.join(T3, 'ual', 'Universal Animation Library[Standard]', 'Unreal-Godot', 'UAL1_Standard.glb')
HAIRD = os.path.join(UBC, 'Hairstyles', 'Rigged to Head Bone', 'glTF (Godot -Unreal)')
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def arg(n, d): return type(d)(argv[argv.index(n) + 1]) if n in argv else d
OUT = arg('--out', os.path.join(LAB, 'out', 'people')); os.makedirs(OUT, exist_ok=True)
ONLY = arg('--only', ''); L1_TRIS = arg('--l1', 1150); AO = arg('--ao', 0)

# huesos que se animan (los dedos de manos y pies se pliegan sobre su padre)
KEEP = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head',
        'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r',
        'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r']
FINGER = ('index_', 'middle_', 'ring_', 'pinky_', 'thumb_')
def fold(name):
    if name.startswith(FINGER): return 'hand_' + name[-1]
    if name.startswith('ball_leaf'): return 'ball_' + name[-1]
    if name == 'root': return 'pelvis'
    return name

# clips: (clave, acción de la biblioteca, poses por ciclo, tipo)
CLIPS = [('walk', 'Walk_Loop', 28, 'walk'), ('brisk', 'Walk_Loop', 28, 'walk'), ('jog', 'Jog_Fwd_Loop', 28, 'jog'), ('run', 'Sprint_Loop', 28, 'run'),
         ('idle', 'Idle_Loop', 32, 'stand'), ('talk', 'Idle_Talking_Loop', 48, 'pose'), ('talk2', 'Idle_Talking_Loop', 48, 'pose'),
         ('sit', 'Sitting_Idle_Loop', 8, 'pose'), ('sit2', 'Sitting_Idle_Loop', 8, 'pose'), ('sit3', 'Sitting_Idle_Loop', 8, 'pose'),
         ('lean', 'Idle_Loop', 16, 'pose'), ('phone', 'Idle_Loop', 16, 'pose'), ('stretch', 'Idle_Loop', 8, 'pose')]
RAIL_H = 1.10; SEAT_H = 0.45                # el tubo de la barandilla y el asiento del banco (m, a escala 1)

# peinados por cuerpo: (clave, archivo, cabeza para la que está hecho, triángulos en L1)
HAIRS = {'m': [('buzz', 'Hair_Buzzed', 'm', 240), ('parted', 'Hair_SimpleParted', 'm', 420), ('long', 'Hair_Long', 'f', 680)],
         'f': [('long', 'Hair_Long', 'f', 720), ('buns', 'Hair_Buns', 'f', 760), ('buzz', 'Hair_BuzzedFemale', 'f', 240), ('parted', 'Hair_SimpleParted', 'm', 420)]}
SEL_BEARD = 9

sst = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, dtype=np.float64) - a) / (b - a), 0, 1))
C3 = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], dtype=np.float64)     # Blender (Z arriba, mira a −Y) → three (Y arriba, mira a +Z)

# ───────────────────────────── utilidades de malla ─────────────────────────────
def uv_of(me):
    n = len(me.loops); buf = np.zeros(n * 2, dtype=np.float32)
    try: me.uv_layers[0].uv.foreach_get('vector', buf)
    except Exception: me.uv_layers[0].data.foreach_get('uv', buf)
    return buf.reshape(-1, 2)

def weights_of(ob):
    """Por vértice, hasta 4 (hueso ya plegado, peso), normalizados. Devuelve nombres (n,4) e pesos (n,4)."""
    me = ob.data; names = [g.name for g in ob.vertex_groups]; n = len(me.vertices)
    nm = np.full((n, 4), 'pelvis', dtype=object); w = np.zeros((n, 4), dtype=np.float32)
    for v in me.vertices:
        acc = {}
        for e in v.groups:
            if e.weight > 1e-5: k = fold(names[e.group]); acc[k] = acc.get(k, 0.0) + e.weight
        g = sorted(acc.items(), key=lambda kv: -kv[1])[:4]
        if not g: g = [('Head', 1.0)]
        for k, (a, b) in enumerate(g): nm[v.index, k] = a; w[v.index, k] = b
    w /= np.maximum(1e-8, w.sum(axis=1, keepdims=True))
    return nm, w

def raw_weights(ob):
    """(n, nG) pesos densos por grupo original (sin plegar): para deformar la malla con una pose (dedos)."""
    me = ob.data; n = len(me.vertices); W = np.zeros((n, len(ob.vertex_groups)), dtype=np.float32)
    for v in me.vertices:
        for e in v.groups: W[v.index, e.group] = e.weight
    W /= np.maximum(1e-8, W.sum(axis=1, keepdims=True))
    return W

def get_co(ob):
    me = ob.data; co = np.zeros(len(me.vertices) * 3, dtype=np.float64); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    M = np.array(ob.matrix_world); return co @ M[:3, :3].T + M[:3, 3]
def set_co(ob, co):
    Mi = np.array(ob.matrix_world.inverted()); loc = co @ Mi[:3, :3].T + Mi[:3, 3]
    ob.data.vertices.foreach_set('co', loc.astype(np.float32).ravel()); ob.data.update()

def edges_of(me):
    ed = np.zeros(len(me.edges) * 2, dtype=np.int32); me.edges.foreach_get('vertices', ed); return ed.reshape(-1, 2)

def grab(ob, part, sel=0, custom_normals=False, shade=None):
    """Malla → arrays listos para exportar, partiendo los vértices por las costuras de UV (posición y normal compartidas)."""
    me = ob.data; me.calc_loop_triangles()
    co = get_co(ob); n = len(co)
    nt = len(me.loop_triangles)
    tv = np.zeros(nt * 3, dtype=np.int32); me.loop_triangles.foreach_get('vertices', tv)
    tl = np.zeros(nt * 3, dtype=np.int32); me.loop_triangles.foreach_get('loops', tl)
    uv = uv_of(me)[tl] if me.uv_layers else np.zeros((nt * 3, 2), dtype=np.float32)
    R = np.array(ob.matrix_world.to_3x3())
    if custom_normals:
        cn = np.zeros(len(me.loops) * 3, dtype=np.float32); me.corner_normals.foreach_get('vector', cn); cn = cn.reshape(-1, 3)
        acc = np.zeros((n, 3)); np.add.at(acc, tv, cn[tl]); nor = acc
    else:
        nor = np.zeros(n * 3, dtype=np.float32); me.vertex_normals.foreach_get('vector', nor); nor = nor.reshape(-1, 3).astype(np.float64)
    nor = nor @ R.T; nor /= np.maximum(1e-9, np.linalg.norm(nor, axis=1, keepdims=True))
    nm, w = weights_of(ob)
    key = np.stack([tv, np.round(uv[:, 0] * 2048).astype(np.int64), np.round(uv[:, 1] * 2048).astype(np.int64)], axis=1)
    uq, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
    vi = uq[:, 0]
    sh = np.ones(len(vi), dtype=np.float32) if shade is None else np.asarray(shade, dtype=np.float32)[vi]
    return dict(co=co[vi], nor=nor[vi], uv=uv[first].astype(np.float32), bn=nm[vi], w=w[vi], tri=inv.astype(np.int32),
                part=np.full(len(vi), part, dtype=np.uint8), sel=np.full(len(vi), sel, dtype=np.uint8), shade=sh, ao=np.ones(len(vi), dtype=np.float32))

def decimate(ob, tris):
    me = ob.data; me.calc_loop_triangles(); n0 = len(me.loop_triangles)
    if n0 <= tris: return ob
    for o in bpy.context.selected_objects: o.select_set(False)
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    for m in list(ob.modifiers): ob.modifiers.remove(m)
    m = ob.modifiers.new('dec', 'DECIMATE'); m.decimate_type = 'COLLAPSE'; m.ratio = tris / n0; m.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier='dec')
    for p in ob.data.polygons: p.use_smooth = True
    ob.data.update()
    return ob

def dup(ob, name):
    o = ob.copy(); o.data = ob.data.copy(); o.name = name; bpy.context.scene.collection.objects.link(o)
    M = ob.matrix_world.copy(); o.parent = None; o.matrix_world = M
    return o

# ───────────────────────────── esqueleto y animación (numpy) ─────────────────────────────
class Rig:
    def __init__(s, arm):
        s.arm = arm; B = arm.data.bones
        s.names = [b.name for b in B]; s.ix = {n: i for i, n in enumerate(s.names)}
        s.par = [s.ix[b.parent.name] if b.parent else -1 for b in B]
        s.order = sorted(range(len(B)), key=lambda i: s.depth(i))
        s.RW = np.array([np.array(b.matrix_local) for b in B], dtype=np.float64)          # reposo, en el espacio del esqueleto
        s.RWi = np.linalg.inv(s.RW)
        s.RL = np.array([s.RW[i] if s.par[i] < 0 else np.linalg.inv(s.RW[s.par[i]]) @ s.RW[i] for i in range(len(B))])
        s.head = s.RW[:, :3, 3].copy()
    def move_joint(s, bone, d):
        """Mueve una articulación d (en el espacio del personaje) EN REPOSO; lo que cuelga de ella va detrás. Las poses
        heredan el cambio (Pose copia la traslación local de reposo de los huesos movidos). La malla se mueve aparte."""
        b = s.ix[bone]; p = s.par[b]; s.RL[b, :3, 3] += s.RW[p, :3, :3].T @ np.asarray(d, dtype=np.float64)
        for i in s.order: s.RW[i] = s.RL[i] if s.par[i] < 0 else s.RW[s.par[i]] @ s.RL[i]
        s.RWi = np.linalg.inv(s.RW); s.head = s.RW[:, :3, 3].copy(); s.moved = getattr(s, 'moved', set()) | {b}
    def depth(s, i):
        d = 0
        while s.par[i] >= 0: i = s.par[i]; d += 1
        return d
    def J(s, n): return s.head[s.ix[n]].copy()
    def fk(s, L):
        W = np.empty_like(L)
        for b in s.order:
            p = s.par[b]; W[:, b] = L[:, b] if p < 0 else W[:, p] @ L[:, b]
        return W
    def locals(s, P):
        L = np.empty_like(P)
        for b in range(P.shape[1]):
            p = s.par[b]; L[:, b] = P[:, b] if p < 0 else np.linalg.inv(P[:, p]) @ P[:, b]
        return L
    def sample(s, action, phases):
        sc = bpy.context.scene; arm = s.arm
        arm.animation_data_create(); arm.animation_data.action = action
        try:
            if action.slots: arm.animation_data.action_slot = action.slots[0]
        except Exception as e: print('slot', e)
        f0, f1 = action.frame_range; P = np.zeros((len(phases), len(s.names), 4, 4))
        for k, ph in enumerate(phases):
            f = f0 + (f1 - f0) * (ph % 1.0)
            sc.frame_set(int(math.floor(f)), subframe=f - math.floor(f)); bpy.context.view_layer.update()
            for pb in arm.pose.bones: P[k, s.ix[pb.name]] = np.array(pb.matrix)
        # sin escala: ortonormalizar las rotaciones
        U, _, Vt = np.linalg.svd(P[..., :3, :3]); P[..., :3, :3] = U @ Vt
        return P, (f1 - f0) / sc.render.fps

def rotm(axis, ang):
    """Matrices de giro (…,3,3) alrededor de un eje fijo; ang en radianes (escalar o vector)."""
    a = np.asarray(axis, dtype=np.float64); a = a / np.linalg.norm(a); ang = np.atleast_1d(np.asarray(ang, dtype=np.float64))
    Kx = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(ang)[:, None, None] * Kx + (1 - np.cos(ang))[:, None, None] * (Kx @ Kx)

def minrot(a, b):
    """Giro mínimo (K,3,3) que lleva el vector unitario a (K,3) al b (K,3)."""
    v = np.cross(a, b); c = np.clip((a * b).sum(axis=1), -0.9999, 1.0)
    Kx = np.zeros((len(a), 3, 3)); Kx[:, 0, 1] = -v[:, 2]; Kx[:, 0, 2] = v[:, 1]; Kx[:, 1, 0] = v[:, 2]; Kx[:, 1, 2] = -v[:, 0]; Kx[:, 2, 0] = -v[:, 1]; Kx[:, 2, 1] = v[:, 0]
    return np.eye(3) + Kx + (Kx @ Kx) / (1 + c)[:, None, None]

def unit(v): return v / np.maximum(1e-9, np.linalg.norm(v, axis=-1, keepdims=True))
def quats(Rm):
    """(K,3,3) → (K,4) wxyz, en el mismo hemisferio fotograma a fotograma."""
    q = np.array([tuple(Matrix(m.tolist()).to_quaternion()) for m in Rm])
    for k in range(1, len(q)):
        if (q[k] * q[k - 1]).sum() < 0: q[k] *= -1
    return q
def mats(q): return np.array([np.array(Quaternion(x.tolist()).normalized().to_matrix()) for x in q])
def csmooth(v, sig):
    """Alisado gaussiano circular de una serie por ciclo (K,) o (K,d)."""
    K = len(v); r = int(max(1, math.ceil(sig * 3))); k = np.exp(-0.5 * (np.arange(-r, r + 1) / sig) ** 2); k /= k.sum()
    out = np.zeros_like(v, dtype=np.float64)
    for i, wgt in zip(range(-r, r + 1), k): out += wgt * np.roll(v, -i, axis=0)
    return out

XA, YA, ZA = (1, 0, 0), (0, 1, 0), (0, 0, 1)

class Pose:
    """Un clip como matrices locales (K, huesos, 4, 4), con operaciones de postura."""
    def __init__(s, rig, P):
        s.rig = rig; s.L = rig.locals(P); s.K = P.shape[0]
        for b in getattr(rig, 'moved', ()): s.L[:, b, :3, 3] = rig.RL[b, :3, 3]
    def W(s): return s.rig.fk(s.L)
    def turn(s, bone, axis, deg):
        """Gira un hueso alrededor de un eje del ESPACIO DEL PERSONAJE (X = su izquierda, −Y = delante, Z = arriba)."""
        b = s.rig.ix[bone]; p = s.rig.par[b]; Rp = s.W()[:, p, :3, :3]; Rd = rotm(axis, np.radians(deg))
        s.L[:, b, :3, :3] = np.swapaxes(Rp, 1, 2) @ Rd @ Rp @ s.L[:, b, :3, :3]
    def amp(s, bones, a):
        """Amplitud del giro de unos huesos hacia su pose media del ciclo (1 = como viene)."""
        for bone in bones:
            b = s.rig.ix[bone]; q = quats(s.L[:, b, :3, :3]); m = q.mean(axis=0); m /= np.linalg.norm(m)
            a_ = np.asarray(a, dtype=np.float64); a_ = a_[:, None] if a_.ndim else a_
            s.L[:, b, :3, :3] = mats(m + (q - m) * a_)
    def smooth(s, bones, sig):
        """Alisa en el tiempo (ciclo cerrado) el giro de unos huesos: quita los tirones."""
        for bone in bones:
            b = s.rig.ix[bone]; s.L[:, b, :3, :3] = mats(csmooth(quats(s.L[:, b, :3, :3]), sig))
    def chest(s):
        """Giro (rumbo) y balanceo (grados) de la línea de hombros, por pose."""
        v = s.pos('upperarm_l') - s.pos('upperarm_r'); return np.degrees(np.arctan2(v[:, 1], v[:, 0])), np.degrees(np.arctan2(v[:, 2], np.hypot(v[:, 0], v[:, 1])))
    def head_yr(s):
        b = s.rig.ix['Head']; D = s.W()[:, b, :3, :3] @ s.rig.RWi[b][:3, :3]; f = D @ np.array([0, -1.0, 0]); u = D @ np.array([0, 0, 1.0])
        return np.degrees(np.arctan2(f[:, 0], -f[:, 1])), np.degrees(np.arctan2(u[:, 0], u[:, 2]))
    def steady(s, amp_yaw=None, amp_roll=None, head=0.85):
        """TRONCO DE PERSONA: el pecho no se retuerce (rumbo ±amp_yaw) ni se balancea (±amp_roll), centrado; y la
        cabeza mira al frente (se le quita `head` de su giro y de su ladeo)."""
        for _ in range(2):
            yaw, roll = s.chest()
            for series, axis, sign, amp in ((yaw, ZA, 1.0, amp_yaw), (roll, YA, -1.0, amp_roll)):
                if amp is None: continue
                d = series - series.mean(); delta = d * min(1.0, amp / max(float(np.abs(d).max()), 1e-6)) - series
                for bone, k in (('spine_01', 0.30), ('spine_02', 0.35), ('spine_03', 0.35)): s.turn(bone, axis, sign * delta * k)
        if head:
            for _ in range(2):
                hy, hr = s.head_yr()
                s.turn('neck_01', ZA, -hy * head * 0.5); s.turn('Head', ZA, -hy * head * 0.5); s.turn('Head', YA, -hr * head)
    def to_rest(s, bones, t):
        """Lleva el giro local de unos huesos hacia el de reposo (t = 1: reposo)."""
        for bone in bones:
            b = s.rig.ix[bone]; q0 = Matrix(s.rig.RL[b, :3, :3].tolist()).to_quaternion()
            for k in range(s.K):
                q = Matrix(s.L[k, b, :3, :3].tolist()).to_quaternion(); s.L[k, b, :3, :3] = np.array(q.slerp(q0, t).to_matrix())
    def shift(s, bone, d):
        """Desplaza un hueso d (K,3) en el espacio del personaje."""
        b = s.rig.ix[bone]; p = s.rig.par[b]; Rp = s.W()[:, p, :3, :3] if p >= 0 else np.tile(np.eye(3), (s.K, 1, 1))
        s.L[:, b, :3, 3] += np.einsum('kji,kj->ki', Rp, np.broadcast_to(d, (s.K, 3)))
    def amp_pos(s, bone, a):
        """Amplitud del vaivén de la posición de un hueso (la pelvis) por eje del personaje, hacia su media."""
        b = s.rig.ix[bone]; W = s.W(); p = W[:, b, :3, 3]; m = p.mean(axis=0)
        s.shift(bone, (m + (p - m) * np.asarray(a)) - p)
    def pos(s, bone): return s.W()[:, s.rig.ix[bone], :3, 3]
    def elbow(s, target, amp=1.0):
        """Flexión del codo: media del ciclo a `target` grados y vaivén × amp. Devuelve la media que traía."""
        was = []
        for side in ('l', 'r'):
            W = s.W(); ix = s.rig.ix; a = unit(W[:, ix['lowerarm_' + side], :3, 3] - W[:, ix['upperarm_' + side], :3, 3]); b = unit(W[:, ix['hand_' + side], :3, 3] - W[:, ix['lowerarm_' + side], :3, 3])
            ang = np.degrees(np.arccos(np.clip((a * b).sum(axis=1), -1, 1))); ax = unit(np.cross(a, b)); was.append(float(ang.mean()))
            d = np.radians((target + (ang - ang.mean()) * amp) - ang)
            Kx = np.zeros((s.K, 3, 3)); Kx[:, 0, 1] = -ax[:, 2]; Kx[:, 0, 2] = ax[:, 1]; Kx[:, 1, 0] = ax[:, 2]; Kx[:, 1, 2] = -ax[:, 0]; Kx[:, 2, 0] = -ax[:, 1]; Kx[:, 2, 1] = ax[:, 0]
            Rd = np.eye(3) + np.sin(d)[:, None, None] * Kx + (1 - np.cos(d))[:, None, None] * (Kx @ Kx)
            bb = ix['lowerarm_' + side]; Rp = W[:, s.rig.par[bb], :3, :3]
            s.L[:, bb, :3, :3] = np.swapaxes(Rp, 1, 2) @ Rd @ Rp @ s.L[:, bb, :3, :3]
        return was
    def elbow_now(s):
        out = []
        for side in ('l', 'r'):
            W = s.W(); ix = s.rig.ix; a = unit(W[:, ix['lowerarm_' + side], :3, 3] - W[:, ix['upperarm_' + side], :3, 3]); b = unit(W[:, ix['hand_' + side], :3, 3] - W[:, ix['lowerarm_' + side], :3, 3])
            out.append(float(np.degrees(np.arccos(np.clip((a * b).sum(axis=1), -1, 1))).mean()))
        return out
    def skin(s, bone, pt):
        """Dónde queda un punto de reposo (3,) pegado a un hueso, por pose (K,3)."""
        b = s.rig.ix[bone]; S = s.W()[:, b] @ s.rig.RWi[b]; return S[:, :3, :3] @ np.asarray(pt) + S[:, :3, 3]
    def lean(s):
        v = s.pos('neck_01') - s.pos('pelvis'); v0 = s.rig.J('neck_01') - s.rig.J('pelvis')
        return np.degrees(np.arctan2(-v[:, 1], v[:, 2])) - np.degrees(np.arctan2(-v0[1], v0[2]))      # respecto a estar de pie en reposo
    def gaze(s):
        b = s.rig.ix['Head']; D = s.W()[:, b, :3, :3] @ s.rig.RWi[b][:3, :3]; f = D @ np.array([0, -1.0, 0]); return np.degrees(np.arcsin(np.clip(f[:, 2], -1, 1)))
    def roll(s, n): s.L = np.roll(s.L, -n, axis=0)

    # ── piernas: cinemática inversa de dos huesos ──
    def leg_ik(s, side, At, Rf=None):
        return s.ik2('thigh_' + side, 'calf_' + side, 'foot_' + side, At, Rf)
    def reach(s, side, target, pole):
        """La muñeca a `target` (3,) o (K,3), con el codo hacia `pole`; parte del brazo en reposo (palma hacia abajo)."""
        r = s.rig; ix = r.ix
        for b in ('upperarm_', 'lowerarm_', 'hand_'): s.L[:, ix[b + side], :3, :3] = r.RL[ix[b + side], :3, :3]
        s.ik2('upperarm_' + side, 'lowerarm_' + side, 'hand_' + side, np.broadcast_to(np.asarray(target, dtype=np.float64), (s.K, 3)).copy(), pole=pole)
        s.L[:, ix['hand_' + side], :3, :3] = r.RL[ix['hand_' + side], :3, :3]
    def twist(s, bone, a, b, deg):
        """Gira un hueso alrededor del eje que va de la articulación `a` a la `b` (torsión del antebrazo)."""
        ix = s.rig.ix; W = s.W(); ax = unit(W[:, ix[b], :3, 3] - W[:, ix[a], :3, 3]); d = np.radians(deg) * np.ones(s.K)
        Kx = np.zeros((s.K, 3, 3)); Kx[:, 0, 1] = -ax[:, 2]; Kx[:, 0, 2] = ax[:, 1]; Kx[:, 1, 0] = ax[:, 2]; Kx[:, 1, 2] = -ax[:, 0]; Kx[:, 2, 0] = -ax[:, 1]; Kx[:, 2, 1] = ax[:, 0]
        Rd = np.eye(3) + np.sin(d)[:, None, None] * Kx + (1 - np.cos(d))[:, None, None] * (Kx @ Kx)
        bb = ix[bone]; Rp = W[:, s.rig.par[bb], :3, :3]; s.L[:, bb, :3, :3] = np.swapaxes(Rp, 1, 2) @ Rd @ Rp @ s.L[:, bb, :3, :3]
    def feet_to(s, tg):
        """Pies clavados: lado → (tobillo (3,), grados que abre la puntera, grados de puntera arriba)."""
        r = s.rig; ix = r.ix
        for side, (At, toe, pitch) in tg.items():
            sg = 1.0 if side == 'l' else -1.0
            Rf = rotm(ZA, np.radians(sg * toe))[0] @ rotm(XA, np.radians(-pitch))[0] @ r.RW[ix['foot_' + side], :3, :3]
            s.leg_ik(side, np.tile(np.asarray(At, dtype=np.float64), (s.K, 1)), np.tile(Rf, (s.K, 1, 1))); s.to_rest(['ball_' + side], 1.0)
    def settle(s, tg, reach=0.992, exact=None):
        """Baja la cadera lo justo para que las piernas lleguen a sus tobillos (o la deja con la pierna `exact` estirada)."""
        W = s.W(); ix = s.rig.ix; dz = np.full(s.K, np.inf)
        for side, (At, _, _) in tg.items():
            Hp = W[:, ix['thigh_' + side], :3, 3]; Kn = W[:, ix['calf_' + side], :3, 3]; A = W[:, ix['foot_' + side], :3, 3]
            L = reach * (np.linalg.norm(Kn - Hp, axis=1) + np.linalg.norm(A - Kn, axis=1)); hz = np.minimum(np.linalg.norm((np.asarray(At) - Hp)[:, :2], axis=1), L * 0.98)
            d = At[2] + np.sqrt(L ** 2 - hz ** 2) - Hp[:, 2]
            if exact == side: dz = d; break
            dz = np.minimum(dz, d)
        s.shift('pelvis', np.stack([np.zeros(s.K), np.zeros(s.K), dz if exact else np.minimum(dz, 0.0)], axis=1))
    def ik2(s, b1, b2, b3, At, Rf=None, pole=None):
        """Lleva el tobillo a At (K,3) conservando hacia dónde apunta la rodilla; el pie queda con el giro Rf (o el que tenía)."""
        ix = s.rig.ix; th, ca, ft = ix[b1], ix[b2], ix[b3]
        W = s.W(); H = W[:, th, :3, 3]; Kn = W[:, ca, :3, 3]; A = W[:, ft, :3, 3]
        Rth, Rca = W[:, th, :3, :3], W[:, ca, :3, :3]; Rft = W[:, ft, :3, :3] if Rf is None else Rf
        l1 = np.linalg.norm(Kn - H, axis=1); l2 = np.linalg.norm(A - Kn, axis=1)
        d = At - H; dist = np.linalg.norm(d, axis=1); dc = np.minimum(dist, 0.9995 * (l1 + l2)); u = d / dist[:, None]
        ca_ = np.clip((l1 ** 2 + dc ** 2 - l2 ** 2) / (2 * l1 * dc), -1, 1); sa = np.sqrt(1 - ca_ ** 2)
        ref = (Kn - H) if pole is None else np.broadcast_to(np.asarray(pole, dtype=np.float64), H.shape)
        nrm = ref - (ref * u).sum(axis=1, keepdims=True) * u
        bad = np.linalg.norm(nrm, axis=1) < 1e-4; nrm[bad] = np.array([0, -1.0, 0]) - (np.array([0, -1.0, 0]) * u[bad]).sum(axis=1, keepdims=True) * u[bad]
        nrm = unit(nrm)
        Kn2 = H + l1[:, None] * (ca_[:, None] * u + sa[:, None] * nrm); A2 = H + u * dc[:, None]
        Rth2 = minrot(unit(Kn - H), unit(Kn2 - H)) @ Rth
        Rca2 = minrot(unit(A - Kn), unit(A2 - Kn2)) @ Rca
        Rp = W[:, s.rig.par[th], :3, :3]
        s.L[:, th, :3, :3] = np.swapaxes(Rp, 1, 2) @ Rth2; s.L[:, ca, :3, :3] = np.swapaxes(Rth2, 1, 2) @ Rca2; s.L[:, ft, :3, :3] = np.swapaxes(Rca2, 1, 2) @ Rft
        return dist - dc                                         # lo que no se alcanza (0 si llega)

    def foot_pts(s, side):
        """Puntos de la suela en reposo: bajo la articulación de los dedos (apoyo del antepié), el talón y el tobillo."""
        r = s.rig; a = r.J('foot_' + side); b = r.J('ball_' + side)
        return np.array([b[0], b[1], 0.0]), np.array([a[0], a[1] + 0.045, 0.0])

    @staticmethod
    def stance_w(p, ease, ease_in=None):
        """Peso del apoyo por pose: 1 con el pie en el suelo; entra en `ease_in` (final del vuelo) y sale en `ease`."""
        d = p['dph']; e = np.where(d < 0, ease_in or ease, ease); return 1 - sst(0.0, 1.0, (np.abs(d) - p['fr'] / 2) / e)

    def foot_roll(s, plan, ease, heel, toe, ease_in=None):
        """PISADA DE PERSONA: en el apoyo el pie no llega plano (andar de dibujos, de puntillas): TALONEA con la puntera
        arriba `heel` grados, se asienta, y despega levantando el talón hasta `toe` grados con los dedos planos en el suelo."""
        K = s.K; r = s.rig; ix = r.ix
        def blend(Ra, Rb, w):
            qa = quats(Ra); qb = quats(Rb); sg = np.where((qa * qb).sum(axis=1) < 0, -1.0, 1.0)[:, None]
            return mats(qa + (qb * sg - qa) * w[:, None])
        for side in ('l', 'r'):
            pl = plan[side]; d = pl['dph']; hf = pl['fr'] / 2; ft = ix['foot_' + side]; bl = ix['ball_' + side]
            w = s.stance_w(pl, ease, ease_in); w = np.where(d < 0, np.minimum(1.0, w * 2.6), w)     # la puntera sube pronto, antes de pisar
            pitch = heel * (1 - sst(-hf + 0.01, -hf + 0.11, d)) - toe * sst(0.03, hf, d) ** 1.6      # + puntera arriba
            Rflat = np.tile(r.RW[ft, :3, :3], (K, 1, 1)); Rpre = rotm(XA, np.radians(-pitch)) @ Rflat
            W = s.W(); Rf = blend(W[:, ft, :3, :3], Rpre, w); Rp = W[:, r.par[ft], :3, :3]
            s.L[:, ft, :3, :3] = np.swapaxes(Rp, 1, 2) @ Rf
            Rtoe = rotm(XA, np.radians(-np.maximum(pitch, 0.0))) @ np.tile(r.RW[bl, :3, :3], (K, 1, 1))      # los dedos, planos al despegar
            s.L[:, bl, :3, :3] = blend(s.L[:, bl, :3, :3], np.swapaxes(Rf, 1, 2) @ Rtoe, w)

    def lock_feet(s, stride=None, frac=None, ease=0.07, reach=0.985, tag='', centers=None, ride=None, roll=None, sk=1.0, ease_in=None, width=None):
        """CLAVA LOS PIES. En el apoyo de cada pie, el antepié retrocede en línea recta a la velocidad de la zancada y a la
        altura del suelo; el resto del ciclo sigue la animación, con la corrección fundida. La cadera baja lo justo si la
        pierna no llega. Devuelve (zancada en m por ciclo, fase del centro del apoyo izquierdo, resbalón residual en mm)."""
        K = s.K; ph = np.arange(K) / K; info = {}
        plan = {}; wide = [float(np.abs(s.pos('foot_' + sd)[:, 0]).mean()) for sd in ('l', 'r')]
        def air(p, w):
            """Antes de pisar el pie va en el AIRE (unos centímetros) y cae al talonear: si llega plano y a ras de suelo parece que patina."""
            return np.where(p['dph'] < 0, (0.045 if roll else 0.0) * 4 * w * (1 - w), 0.0)
        def dxw(side, w, A):
            """ANCHURA DEL PASO: en el apoyo el tobillo queda a `width` m del plano central (la biblioteca anda y corre
            con las piernas abiertas, de vaquero); en el vuelo, a medio camino."""
            if width is None: return np.zeros(K)
            return (0.45 + 0.55 * w) * ((1.0 if side == 'l' else -1.0) * width - A[:, 0])
        for side in ('l', 'r'):
            b0, h0 = s.foot_pts(side); B = s.skin('foot_' + side, b0); Hh = s.skin('foot_' + side, h0)
            h = np.minimum(B[:, 2], Hh[:, 2]); hs = csmooth(h, 0.8)
            con = hs < hs.min() + 0.022
            # centro del apoyo: el antepié pasa bajo la cadera yendo hacia atrás (+Y) — robusto en andar y en correr
            rel = B[:, 1] - s.pos('thigh_' + side)[:, 1]; c = None
            for k in range(K):
                a, b_ = rel[k], rel[(k + 1) % K]
                if a <= 0 < b_ and hs[k] < hs.min() + 0.08: c = ((k + (-a) / (b_ - a)) / K) % 1.0; break
            if c is None: c = float(np.argmin(hs)) / K
            if centers is not None: c = centers[0 if side == 'l' else 1] % 1.0
            f0 = float(con.mean()); fr = f0 if frac is None else frac
            dph = (ph - c + 0.5) % 1.0 - 0.5                      # fase relativa al centro del apoyo
            inwin = np.abs(dph) <= max(1.5 / K, min(f0, fr) / 2 * 0.7)
            slope = np.polyfit(dph[inwin], B[inwin, 1], 1) if inwin.sum() >= 3 else (0.0, float(B[np.argmin(np.abs(dph)), 1]))
            plan[side] = dict(c=c, f0=f0, fr=fr, dph=dph, slope=float(slope[0]), yc=float(slope[1]))
        S = float(np.mean([plan[x]['slope'] for x in plan])) * sk if stride is None else float(stride)
        if roll: s.foot_roll(plan, ease, *roll, ease_in=ease_in)
        if ride:
            # ANDAR ERGUIDO: la cadera va a la altura que deja la pierna de apoyo casi estirada (péndulo invertido suavizado);
            # el andar de la biblioteca lleva las rodillas dobladas 40° en pleno apoyo (de dibujos animados)
            W = s.W(); dz = np.full(K, np.inf)
            for side in ('l', 'r'):
                p = plan[side]; b0, h0 = s.foot_pts(side); ix = s.rig.ix
                B = s.skin('foot_' + side, b0); Hh = s.skin('foot_' + side, h0); h = np.minimum(B[:, 2], Hh[:, 2])
                w = s.stance_w(p, ease, ease_in)
                A = W[:, ix['foot_' + side], :3, 3]; At = A + np.stack([dxw(side, w, A), w * (p['yc'] + S * np.clip(p['dph'], -p['fr'] / 2, p['fr'] / 2) - B[:, 1]), np.maximum(-w * h, -h) + air(p, w)], axis=1)
                Hp = W[:, ix['thigh_' + side], :3, 3]; Kn = W[:, ix['calf_' + side], :3, 3]
                lmax = ride * (np.linalg.norm(Kn - Hp, axis=1) + np.linalg.norm(A - Kn, axis=1)); hz = np.minimum(np.linalg.norm((At - Hp)[:, :2], axis=1), lmax * 0.98)
                dz = np.where((w > 0.6) & (np.abs(p['dph']) <= p['fr'] / 2 - 0.012), np.minimum(dz, At[:, 2] + np.sqrt(lmax ** 2 - hz ** 2) - Hp[:, 2]), dz)
            ok = np.isfinite(dz); kk = np.arange(K)
            dz = np.interp(kk, np.concatenate([kk[ok] - K, kk[ok], kk[ok] + K]), np.tile(dz[ok], 3)) if ok.any() else np.zeros(K)
            dzs = np.minimum(csmooth(dz, 1.6), dz + 0.004)
            s.shift('pelvis', np.stack([np.zeros(K), np.zeros(K), dzs], axis=1)); info['ride'] = (float(dzs.min()), float(dzs.max()))
            if os.environ.get('GAIT_DBG'):
                W2 = s.W()
                for side in ('l',):
                    p = plan[side]; b0, h0 = s.foot_pts(side); B = s.skin('foot_' + side, b0); Hh = s.skin('foot_' + side, h0); A = W2[:, s.rig.ix['foot_' + side], :3, 3]; Hp = W2[:, s.rig.ix['thigh_' + side], :3, 3]
                    for k in range(K): print('   DBG %2d dph %+.2f  ball y %+.3f z %.3f  heel z %.3f  ankle y %+.3f z %.3f  hip y %+.3f z %.3f  dz %+.3f dzs %+.3f' % (k, p['dph'][k], B[k, 1], B[k, 2], Hh[k, 2], A[k, 1], A[k, 2], Hp[k, 1], Hp[k, 2], dz[k], dzs[k]))
        for it in range(3):                                       # la cadera baja lo justo (dos pasadas afinan)
            W = s.W(); need = np.zeros(K)
            for side in ('l', 'r'):
                p = plan[side]; b0, h0 = s.foot_pts(side); ix = s.rig.ix
                B = s.skin('foot_' + side, b0); Hh = s.skin('foot_' + side, h0); h = np.minimum(B[:, 2], Hh[:, 2])
                w = s.stance_w(p, ease, ease_in)
                dy = w * (p['yc'] + S * np.clip(p['dph'], -p['fr'] / 2, p['fr'] / 2) - B[:, 1]); dz = np.maximum(-w * h, -h) + air(p, w)   # fuera del apoyo el pie ya no persigue la línea
                A = W[:, ix['foot_' + side], :3, 3]; At = A + np.stack([dxw(side, w, A), dy, dz], axis=1); p['At'] = At; p['w'] = w
                Hp = W[:, ix['thigh_' + side], :3, 3]; Kn = W[:, ix['calf_' + side], :3, 3]
                lmax = reach * (np.linalg.norm(Kn - Hp, axis=1) + np.linalg.norm(A - Kn, axis=1))
                hz = np.linalg.norm((At - Hp)[:, :2], axis=1)
                zmax = At[:, 2] + np.sqrt(np.maximum(1e-6, lmax ** 2 - np.minimum(hz, lmax * 0.98) ** 2))     # altura máxima de la cadera
                need = np.maximum(need, np.where(w > 0.02, (Hp[:, 2] - zmax) * np.minimum(1, w * 2), 0))
            need = np.maximum(need, 0)
            if need.max() < 0.0005 or it == 2: break
            env = need.copy()
            for i in (-2, -1, 1, 2): env = np.maximum(env, np.roll(need, i) * (1 - 0.2 * abs(i)))
            drop = np.maximum(csmooth(env, 1.2), need)
            s.shift('pelvis', np.stack([np.zeros(K), np.zeros(K), -drop], axis=1)); info['drop'] = info.get('drop', 0) + float(drop.max())
        miss = 0.0
        for side in ('l', 'r'): miss = max(miss, float(s.leg_ik(side, plan[side]['At']).max()))
        # comprobación: resbalón del antepié en el apoyo pleno
        slip = 0.0
        for side in ('l', 'r'):
            p = plan[side]; b0, h0 = s.foot_pts(side); B = s.skin('foot_' + side, b0); m = p['w'] > 0.999
            if m.any(): slip = max(slip, float(np.abs(B[m, 1] - (p['yc'] + S * np.clip(p['dph'][m], -p['fr'] / 2, p['fr'] / 2))).max()))
            if os.environ.get('GAIT_DBG'):
                e = np.abs(B[:, 1] - (p['yc'] + S * p['dph'])) * m; W3 = s.W(); ix = s.rig.ix
                Hp = W3[:, ix['thigh_' + side], :3, 3]; Kn = W3[:, ix['calf_' + side], :3, 3]; A = W3[:, ix['foot_' + side], :3, 3]
                for k in np.nonzero(e > 0.0005)[0]: print('   SLIP', tag, side, k, 'dph %.3f err %.2f mm · pierna %.4f de %.4f · tobillo-objetivo %s mm' % (p['dph'][k], e[k] * 1000, np.linalg.norm(A[k] - Hp[k]), np.linalg.norm(Kn[k] - Hp[k]) + np.linalg.norm(A[k] - Kn[k]), np.round((A[k] - p['At'][k]) * 1000, 1)))
        print('   PIES %s pies a ±%.3f → ±%.3f m · zancada %.3f m · apoyo %.0f %% (clip %.0f %%) · centro izq %.3f der %.3f · cadera baja %.1f cm · no alcanza %.1f mm · resbalón %.2f mm' % (
            tag, np.mean(wide), float(np.mean([np.abs(s.pos('foot_' + sd)[:, 0]).mean() for sd in ('l', 'r')])), S, plan['l']['fr'] * 100, plan['l']['f0'] * 100, plan['l']['c'], plan['r']['c'], info.get('drop', 0) * 100, miss * 1000, slip * 1000))
        return S, plan['l']['c'], slip

    def plant(s, gap=0.105, stagger=0.035, toe=9.0, reach=0.9985):
        """De pie de verdad: los pies juntos bajo la cadera (el reposo de la biblioteca es de héroe: piernas abiertas y un
        pie medio metro por delante), planos en el suelo y abiertos unos grados; la cadera, a la altura que deja las
        piernas casi estiradas."""
        K = s.K; r = s.rig; ix = r.ix
        py = float(s.pos('pelvis')[:, 1].mean()) - r.J('pelvis')[1]         # cuánto va la pelvis por detrás del origen
        tg = {}
        for side, sg in (('l', 1.0), ('r', -1.0)):
            a = r.J('foot_' + side); Rf = rotm(ZA, np.radians(sg * toe))[0] @ r.RW[ix['foot_' + side], :3, :3]
            At = np.array([sg * gap, a[1] + py * 0.5 + sg * stagger, a[2]]); tg[side] = (np.tile(At, (K, 1)), np.tile(Rf, (K, 1, 1)))
        # la pelvis, centrada sobre los pies (con su vaivén de respirar) y a la altura de piernas casi rectas
        P = s.pos('pelvis'); m = P.mean(axis=0)
        s.shift('pelvis', np.stack([-(m[0]) + (P[:, 0] - m[0]) * 0 + 0 * P[:, 0], np.zeros(K) + (py * 0.5 - (m[1] - r.J('pelvis')[1])), np.zeros(K)], axis=1))
        W = s.W(); zmax = np.full(K, 9.0)
        for side in ('l', 'r'):
            At = tg[side][0]; Hp = W[:, ix['thigh_' + side], :3, 3]; Kn = W[:, ix['calf_' + side], :3, 3]; A = W[:, ix['foot_' + side], :3, 3]
            lmax = reach * (np.linalg.norm(Kn - Hp, axis=1) + np.linalg.norm(A - Kn, axis=1)); hz = np.linalg.norm((At - Hp)[:, :2], axis=1)
            zmax = np.minimum(zmax, At[:, 2] + np.sqrt(lmax ** 2 - hz ** 2) - (Hp[:, 2] - s.pos('pelvis')[:, 2]))
        zp = s.pos('pelvis')[:, 2]; bob = zp - zp.mean()
        s.shift('pelvis', np.stack([np.zeros(K), np.zeros(K), (zmax.min() + bob * 0.5 - bob.max() * 0.5) - zp], axis=1))
        for side in ('l', 'r'): s.leg_ik(side, tg[side][0], tg[side][1])
        for side in ('l', 'r'): s.to_rest(['ball_' + side], 1.0)

ARMS = ['clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r']
LEGS = ['thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r']
SPINE = ['spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head']

def arm_hang(P, deg_in, fwd=0.0, elbow=0.0):
    """Brazos de persona, no de culturista: se acercan al cuerpo deg_in grados (y los codos se cierran o abren)."""
    P.turn('upperarm_l', YA, deg_in); P.turn('upperarm_r', YA, -deg_in)
    if fwd: P.turn('upperarm_l', XA, fwd); P.turn('upperarm_r', XA, fwd)
    if elbow: P.turn('lowerarm_l', XA, elbow); P.turn('lowerarm_r', XA, elbow)

def abduction(P):
    """Grados que se separa cada brazo de la vertical, visto de frente (media del ciclo)."""
    out = []
    for side, sg in (('l', 1.0), ('r', -1.0)):
        v = P.pos('lowerarm_' + side) - P.pos('upperarm_' + side); out.append(float(np.degrees(np.arctan2(sg * v[:, 0], -v[:, 2])).mean()))
    return out

def level_head(P, target=-2.0, k=1.0):
    g = P.gaze().mean(); d = (target - g) * k
    P.turn('neck_01', XA, -d * 0.5); P.turn('Head', XA, -d * 0.5)

def tuck_arms(P, target):
    """Brazos pegados al cuerpo: cada brazo queda separado `target` grados de la vertical (media del ciclo, visto de frente)."""
    for _ in range(3):
        ab = abduction(P); P.turn('upperarm_l', YA, ab[0] - target); P.turn('upperarm_r', YA, -(ab[1] - target))

def clear_hands(P, lim):
    """Las manos no cruzan por delante del cuerpo: quedan siempre a más de `lim` m del plano central."""
    for _ in range(14):
        ok = True
        if P.pos('hand_l')[:, 0].min() < lim: P.turn('upperarm_l', ZA, 2.5); ok = False
        if P.pos('hand_r')[:, 0].max() > -lim: P.turn('upperarm_r', ZA, -2.5); ok = False
        if ok: break

def open_arms(P, rig, extra=0.080):
    """… pero sin que la mano pase por dentro de la cadera: siempre a más de (cadera + extra) del plano central."""
    lim = abs(rig.J('thigh_l')[0]) + extra
    for _ in range(5):                                             # como mucho 5° más: braceo estrecho ante todo
        ok = True
        if P.pos('hand_l')[:, 0].min() < lim: P.turn('upperarm_l', YA, -1.0); ok = False
        if P.pos('hand_r')[:, 0].max() > -lim: P.turn('upperarm_r', YA, 1.0); ok = False
        if ok: break

def aim_hands(P, target):
    """Antebrazos algo hacia dentro, como corre la gente: la mano queda de media a `target` m del plano central."""
    for _ in range(14):
        ok = True
        if P.pos('hand_l')[:, 0].mean() > target: P.turn('upperarm_l', ZA, -2.0); ok = False
        if P.pos('hand_r')[:, 0].mean() < -target: P.turn('upperarm_r', ZA, 2.0); ok = False
        if ok: break

def straighten(P, tgt):
    for _ in range(4):
        d = float(P.lean().mean()) - tgt
        P.turn('spine_01', XA, -d * 0.40); P.turn('spine_02', XA, -d * 0.35); P.turn('spine_03', XA, -d * 0.25)

def report(P, sex, key, meta):
    """Lo que delata a un muñeco, en números: giro del pecho, cabeza, braceo, manos, rebote y tirones."""
    yaw, roll = P.chest(); hy, hr = P.head_yr(); hl, hr_ = P.pos('hand_l'), P.pos('hand_r'); z = P.pos('pelvis')[:, 2]
    sw = []
    for sd in ('l', 'r'):
        v = P.pos('lowerarm_' + sd) - P.pos('upperarm_' + sd); a = np.degrees(np.arctan2(-v[:, 1], -v[:, 2])); sw.append((a.max() - a.min()) / 2)
    jerk = []
    for b in ('hand_l', 'hand_r', 'Head', 'foot_l'):
        p = P.pos(b); a = np.linalg.norm(np.roll(p, -1, axis=0) - 2 * p + np.roll(p, 1, axis=0), axis=1); jerk.append(a.max() / max(1e-6, np.median(a)))
    el = P.elbow_now()
    v = meta.get('stride', 0) / meta['dur'] if meta.get('stride') else 0
    print('CLIP %s/%-5s zancada %.3f m · %.3f s · %.2f m/s · %3.0f pasos/min | inclinación %.1f° · pecho gira ±%.1f° ladea ±%.1f° · cabeza gira ±%.1f° · braceo ±%.0f°/±%.0f° · codo %.0f° · brazos abiertos %s · mano a %.2f/%.2f m del centro · cadera sube %.1f cm · tirón máx/mediana %s' % (
        sex, key, meta.get('stride', 0), meta['dur'], v, 120 / meta['dur'] if v else 0, P.lean().mean(), np.abs(yaw - yaw.mean()).max(), np.abs(roll - roll.mean()).max(), np.abs(hy).max(),
        sw[0], sw[1], np.mean(el), np.round(abduction(P), 0), hl[:, 0].min(), -hr_[:, 0].max(), (z.max() - z.min()) * 100, np.round(jerk, 1)))

def process_pose(rig, key, action, K, sex):
    """Gente QUIETA con sitio: hablando por turnos, sentada de tres maneras, apoyada en la barandilla, con el móvil,
    estirando. Las manos y los pies van clavados por pose (cinemática inversa), así respiran sin soltarse."""
    A = bpy.data.actions[action]; ph = np.arange(K) / K; tau = 2 * np.pi * ph; ix = rig.ix; meta = dict(n=K, kind='pose', stride=0.0)
    hz = float(rig.J('foot_l')[2]); zero = np.zeros(K); one = np.ones(K)
    idle = bpy.data.actions['Idle_Loop']
    if key in ('talk', 'talk2'):
        # 4 vueltas del clip: dos gesticulando y dos escuchando; `talk2` lo hace en la otra mitad (cara a cara, MISMA fase)
        p2 = (ph + 0.5) % 1.0 if key == 'talk2' else ph
        Pm, dur = rig.sample(A, (4 * p2) % 1.0); P = Pose(rig, Pm)
        env = sst(0.02, 0.10, p2) * (1 - sst(0.42, 0.50, p2))
        Pi = Pose(rig, rig.sample(idle, np.arange(8) / 8)[0]); tuck_arms(Pi, 6.0); Pi.elbow(18.0, 0.5)
        P.amp(SPINE, 0.35 + 0.4 * env)
        for bone in ARMS:
            b = ix[bone]; q = quats(P.L[:, b, :3, :3]); qi = quats(Pi.L[:, b, :3, :3]).mean(axis=0); qi /= np.linalg.norm(qi)
            if (qi * q[0]).sum() < 0: qi = -qi
            g = env * (0.12 if key == 'talk2' and bone.endswith('_l') else 1.0)        # `talk2` habla con una sola mano
            P.L[:, b, :3, :3] = mats(qi + (q - qi) * g[:, None])
        sway = (-0.012 if key == 'talk2' else 0.012) * np.sin(tau) + 0.004 * np.sin(2 * tau + 1.0)
        P.shift('pelvis', np.stack([sway, zero, zero], axis=1)); P.turn('pelvis', YA, -sway / 0.020 * 1.4)
        P.plant()
        d = float(P.lean().mean()) - 1.5; P.turn('spine_01', XA, -d * 0.5); P.turn('spine_02', XA, -d * 0.5)
        P.steady(None, 0.8, head=0.5); level_head(P, -1.0)
        nod = (1 - env) * (sst(0.56, 0.60, p2) * (1 - sst(0.70, 0.74, p2)) + sst(0.82, 0.85, p2) * (1 - sst(0.92, 0.95, p2)))
        P.turn('Head', XA, 4.5 * nod * (0.5 - 0.5 * np.cos(2 * np.pi * p2 * 14)))      # quien escucha asiente a ratos
        P.turn('Head', YA, (3.0 if key == 'talk2' else -2.0) * (1 - env))               # … con la cabeza algo ladeada
        look = 2.5 * np.sin(tau + 1.3) + 1.5 * np.sin(2 * tau); P.turn('neck_01', ZA, look * 0.4); P.turn('Head', ZA, look * 0.6)
        P.smooth(SPINE + ARMS, 0.8); meta.update(dur=round(4 * dur, 4))
    elif key.startswith('sit'):
        Pm, dur = rig.sample(A, ph); P = Pose(rig, Pm); P.amp(SPINE + ARMS, 0.6)
        pz = P.pos('pelvis'); off = 0.197 if sex == 'm' else 0.186          # de la articulación de la pelvis a lo más bajo de la nalga
        P.shift('pelvis', np.stack([zero, -(pz[:, 1].mean() - rig.J('pelvis')[1]) * one, (SEAT_H + off - pz[:, 2].mean()) * one], axis=1))
        al, ar = P.pos('foot_l').mean(axis=0), P.pos('foot_r').mean(axis=0)
        tg = {'l': (np.array([al[0], al[1], hz]), 8.0, 0.0), 'r': (np.array([ar[0], ar[1], hz]), 8.0, 0.0)}
        breath = 0.7 * np.sin(2 * tau)
        if key == 'sit2':                                          # recostado en el respaldo, tobillos cruzados y un brazo sobre el respaldo
            P.turn('pelvis', XA, -13.0); P.turn('spine_01', XA, -3.0); P.turn('spine_02', XA, -4.0 + breath); P.turn('neck_01', XA, 7.0); P.turn('Head', XA, 8.0)
            y = min(al[1], ar[1]) - 0.17
            tg = {'r': (np.array([-0.035, y, hz]), 14.0, 0.0), 'l': (np.array([0.03, y - 0.03, hz + 0.075]), 2.0, -12.0)}
            P.feet_to(tg)
            P.reach('l', np.array([0.50, 0.30, SEAT_H + 0.48 + 0.03]), np.array([0.0, 1.0, 0.5]))
            P.turn('neck_01', ZA, 6.0 * np.sin(tau + 0.6) + 8.0); P.turn('Head', ZA, 8.0 * np.sin(tau + 0.6) + 8.0)
        elif key == 'sit3':                                        # inclinado adelante, antebrazos en los muslos, mirando al suelo
            P.turn('pelvis', XA, 10.0); P.turn('spine_01', XA, 12.0); P.turn('spine_02', XA, 12.0 + breath); P.turn('spine_03', XA, 8.0); P.turn('neck_01', XA, 5.0); P.turn('Head', XA, 9.0)
            tg = {'l': (np.array([0.15, al[1] + 0.05, hz]), 10.0, 0.0), 'r': (np.array([-0.15, ar[1] + 0.05, hz]), 10.0, 0.0)}
            P.feet_to(tg)
            for side, sg in (('l', 1.0), ('r', -1.0)): P.reach(side, np.array([sg * 0.055, -0.40, SEAT_H + 0.17]), np.array([sg * 1.0, 0.3, -0.5]))
            P.turn('Head', ZA, 4.0 * np.sin(tau))
        else:
            P.turn('spine_02', XA, breath); level_head(P, -4.0, 0.7); P.feet_to(tg)
            look = 5.0 * np.sin(tau + 0.6); P.turn('neck_01', ZA, look * 0.4); P.turn('Head', ZA, look * 0.6)
        meta.update(dur={'sit': 6.0, 'sit2': 7.0, 'sit3': 8.0}[key], kind='sit', back=0.19)
    elif key == 'lean':
        # apoyado en la barandilla mirando el mar: antebrazos sobre el tubo, tronco inclinado, un pie algo adelantado
        R = 0.38; Pm, dur = rig.sample(idle, (2 * ph) % 1.0); P = Pose(rig, Pm); P.amp(SPINE + ARMS, 0.5); P.plant()
        sway = 0.010 * np.sin(tau)
        P.shift('pelvis', np.stack([sway, -0.06 * one, zero], axis=1))      # el peso, hacia el tubo
        l1 = float(np.linalg.norm(rig.J('lowerarm_l') - rig.J('upperarm_l'))); l2 = float(np.linalg.norm(rig.J('hand_l') - rig.J('lowerarm_l')))
        E = {sd: np.array([sg * 0.20, -R + 0.03, RAIL_H + 0.062]) for sd, sg in (('l', 1.0), ('r', -1.0))}      # el codo, sobre el tubo
        def torso(Q, th):
            Q.turn('pelvis', XA, th * 0.30); Q.turn('spine_01', XA, th * 0.25); Q.turn('spine_02', XA, th * 0.25); Q.turn('spine_03', XA, th * 0.20)
        best = (9.0, 30.0)
        for th in np.arange(4.0, 62.0, 1.0):
            Q = Pose.__new__(Pose); Q.rig = rig; Q.K = K; Q.L = P.L.copy(); torso(Q, th)
            e = abs(float(np.linalg.norm(Q.pos('upperarm_l').mean(axis=0) - E['l'])) - l1)
            if e < best[0] and Q.pos('upperarm_l')[:, 2].mean() > E['l'][2]: best = (e, th)
        th = best[1]; torso(P, th + 0.6 * np.sin(2 * tau)); P.turn('neck_01', XA, -th * 0.30); P.turn('Head', XA, -th * 0.42)
        tg = {'l': (np.array([0.10, 0.15, hz]), 9.0, 0.0), 'r': (np.array([-0.10, -0.02, hz]), 7.0, 0.0)}
        P.settle(tg); P.feet_to(tg)
        for side, sg in (('l', 1.0), ('r', -1.0)):
            Wr = E[side] + l2 * unit(np.array([-sg * 0.55, -1.0, -0.10])); P.reach(side, Wr, E[side] - P.pos('upperarm_' + side))
            P.turn('hand_' + side, XA, 14.0)                        # la mano cuelga un poco al otro lado
        look = 9.0 * np.sin(tau + 0.8); P.turn('neck_01', ZA, look * 0.4); P.turn('Head', ZA, look * 0.6)
        meta.update(dur=9.0, rail=R, railH=RAIL_H, lean=round(float(th), 1))
    elif key == 'phone':
        # de pie mirando el móvil: peso en una pierna, un antebrazo levantado, cabeza baja
        Pm, dur = rig.sample(idle, (2 * ph) % 1.0); P = Pose(rig, Pm); P.amp(SPINE + ARMS, 0.5)
        sway = 0.030 + 0.006 * np.sin(tau)
        P.shift('pelvis', np.stack([sway, zero, zero], axis=1)); P.turn('pelvis', YA, -2.5); P.plant(stagger=0.05)
        d = float(P.lean().mean()) - 1.5; P.turn('spine_01', XA, -d * 0.5); P.turn('spine_02', XA, -d * 0.5)
        tuck_arms(P, 5.0); P.elbow(14.0, 0.6); P.steady(None, 0.8)
        P.turn('spine_03', XA, 5.0); P.turn('neck_01', XA, 13.0); P.turn('Head', XA, 19.0 + 1.5 * np.sin(2 * tau))
        Sh = P.pos('upperarm_r'); T = np.stack([-0.085 + 0.004 * np.sin(2 * tau), -0.25 * one, Sh[:, 2] - 0.19 + 0.004 * np.sin(tau + 1.0)], axis=1)
        P.reach('r', T, np.array([-0.5, 0.5, -1.0])); P.twist('lowerarm_r', 'lowerarm_r', 'hand_r', 55.0); P.twist('hand_r', 'lowerarm_r', 'hand_r', 55.0)     # la palma, hacia la cara
        meta.update(dur=8.0)
    else:
        # corredor estirando el gemelo: manos en el tubo, una pierna atrás estirada con el talón en el suelo
        R = 0.62; Pm, dur = rig.sample(idle, ph); P = Pose(rig, Pm); P.amp(SPINE + ARMS, 0.3); P.plant()
        rock = 0.012 * np.sin(tau)
        P.shift('pelvis', np.stack([zero, 0.10 - rock, zero], axis=1))
        P.turn('pelvis', XA, 12.0); P.turn('spine_01', XA, 5.0); P.turn('spine_02', XA, 4.0 + 0.6 * np.sin(2 * tau)); P.turn('spine_03', XA, 3.0); P.turn('neck_01', XA, -8.0); P.turn('Head', XA, -8.0)
        tg = {'r': (np.array([-0.09, 0.66, hz]), 4.0, 0.0), 'l': (np.array([0.09, -0.18, hz]), 5.0, 0.0)}
        P.settle(tg, exact='r'); P.feet_to(tg)
        for side, sg in (('l', 1.0), ('r', -1.0)): P.reach(side, np.array([sg * 0.19, -R + 0.035, RAIL_H + 0.05]), np.array([sg * 0.7, 0.3, -1.0]))
        meta.update(dur=8.0, rail=R, railH=RAIL_H)
    P.to_rest([n for n in rig.names if n.startswith(FINGER)], 1.0)
    report(P, sex, key, meta)
    return P, meta

def process(rig, key, action, K, kind, sex):
    if kind == 'pose': return process_pose(rig, key, action, K, sex)
    """Un clip de la biblioteca → poses corregidas. Devuelve (Pose, dict de datos del clip)."""
    A = bpy.data.actions[action]; ph = np.arange(K) / K; meta = dict(n=K, kind=kind, stride=0.0)
    fs = 1.0 if sex == 'm' else 0.955; tau = 2 * np.pi * ph
    if kind in ('jog', 'run'):
        jog = kind == 'jog'
        # 1) dónde apoya cada pie en el clip original, para estirar el apoyo en el tiempo (en la biblioteca es un 10 %
        #    del ciclo: una carrera a saltos de gacela) y que el resto del cuerpo siga acompasado
        P0, dur = rig.sample(A, np.arange(64) / 64); R0 = Pose(rig, P0)
        b0, h0 = R0.foot_pts('l'); hl = np.minimum(R0.skin('foot_l', b0)[:, 2], R0.skin('foot_l', h0)[:, 2])
        hs = csmooth(hl, 1.5); c = float(np.argmin(hs)) / 64
        rel = R0.skin('foot_l', b0)[:, 1] - R0.pos('thigh_l')[:, 1]             # mejor: el antepié pasa bajo la cadera yendo hacia atrás, con el pie abajo
        for k in range(64):
            a_, b_ = rel[k], rel[(k + 1) % 64]
            if a_ <= 0 < b_ and hs[k] < hs.min() + 0.06: c = ((k + (-a_) / (b_ - a_)) / 64) % 1.0; break
        cw = 0.60 if jog else 0.40
        warp = ph - (cw / (4 * math.pi)) * np.sin(4 * math.pi * (ph - c))
        Pm, dur = rig.sample(A, warp); P = Pose(rig, Pm)
        aL, aA, aB = (0.46, 0.42, 0.30) if jog else (0.94, 0.88, 0.50)       # trote suelto: pies bajos, braceo corto · carrera: rodilla alta, talón al glúteo
        P.amp(LEGS, aL)                                            # zancada más corta
        P.amp(SPINE, 0.30); P.amp(['pelvis'], 0.5)
        P.amp(ARMS, aA)
        P.amp_pos('pelvis', (0.4, 0.5, aB))                        # rebote de 24 cm → 7
        # 2) técnica de corredor: tronco casi vertical, codos a 90° junto al costado, manos que no cruzan, pecho quieto
        P.turn('pelvis', XA, -6.0 if jog else -4.0)
        straighten(P, 2.0 if jog else 7.0)
        P.turn('neck_01', XA, -4.0)
        tuck_arms(P, 8.0); P.elbow(98.0 if jog else 90.0, 0.5 if jog else 0.7)
        P.steady(6.0 if jog else 8.0, 2.0); level_head(P, -3.0)
        aim_hands(P, 0.135 * fs); clear_hands(P, 0.075 * fs); tuck_arms(P, 8.0)
        P.smooth(SPINE + ARMS, 0.8)
        z = P.pos('pelvis')[:, 2]; k = (0.050 if jog else 0.085) / max(1e-4, float(z.max() - z.min())); P.shift('pelvis', np.stack([np.zeros(K), np.zeros(K), (z - z.mean()) * (k - 1)], axis=1))   # rebote: 5 cm al trote, 8,5 en carrera
        # la carrera de la biblioteca va «sentada»: la cadera sube hasta quedar unos centímetros bajo la de estar de pie
        zt = rig.J('pelvis')[2] - (0.050 if jog else 0.060); P.shift('pelvis', np.array([0.0, 0.0, zt - float(P.pos('pelvis')[:, 2].mean())]))
        S, c, slip = P.lock_feet(stride=arg('--' + kind, 2.00 if jog else 2.62) * fs, frac=0.38 if jog else 0.20, tag=key, centers=(c, c + 0.5), width=(0.050 if jog else 0.045) * fs)
        P.roll(int(round(c * K))); meta.update(stride=S, dur=round((2.00 / 2.8) if jog else (2.62 / 3.85), 4), slip=round(slip * 1000, 2))    # 168 y 176 pasos/min
    elif kind == 'walk':
        brisk = key == 'brisk'                                     # dos formas de andar: paseo tranquilo y paso vivo
        Pm, dur = rig.sample(A, ph); P = Pose(rig, Pm)
        straighten(P, 2.5 if brisk else 0.8)                       # encorvado 9° → erguido
        P.turn('neck_01', XA, -5.0)                                # la cabeza, sobre los hombros (venía adelantada)
        P.amp(ARMS, 0.95 if brisk else 0.66)                       # braceo corto
        tuck_arms(P, 4.5)
        was = P.elbow(30.0 if brisk else 19.0, 0.8 if brisk else 0.6)
        P.steady(4.5 if brisk else 3.0, 1.2); level_head(P, -2.0)
        for sd in ('l', 'r'):                                      # la muñeca va suelta: se retrasa respecto al antebrazo
            v = P.pos('hand_' + sd) - P.pos('lowerarm_' + sd); a = np.degrees(np.arctan2(-v[:, 1], -v[:, 2])); da = csmooth((np.roll(a, -1) - np.roll(a, 1)) / 2, 1.0)
            P.turn('hand_' + sd, XA, 7.0 * da / max(1e-6, float(np.abs(da).max())))
        tuck_arms(P, 4.5); open_arms(P, rig)
        P.smooth(SPINE + ARMS, 0.8)
        S, c, slip = P.lock_feet(tag=key, reach=0.999, ride=0.996, frac=0.57 if brisk else 0.59, roll=(23.0, 62.0) if brisk else (20.0, 58.0), sk=1.05 if brisk else 0.95, ease_in=0.17, width=(0.062 if brisk else 0.068) * fs)
        P.roll(int(round(c * K))); meta.update(stride=S, dur=1.0 if brisk else 1.15, slip=round(slip * 1000, 2))
    elif kind == 'stand':
        # de pie: dos vueltas del clip (respirar) dentro de un ciclo largo con un cambio de peso lento encima, para que
        # no se vea repetirse; hablando, una vuelta gesticula y la otra escucha
        Pm, dur = rig.sample(A, (2 * ph) % 1.0); P = Pose(rig, Pm); talk = key == 'talk'
        if talk:
            # media vuelta gesticula y la otra media escucha con los brazos caídos (los del clip de estar de pie)
            env = sst(0.02, 0.16, ph) * (1 - sst(0.40, 0.56, ph))
            Pi = Pose(rig, rig.sample(bpy.data.actions['Idle_Loop'], np.arange(8) / 8)[0])
            tuck_arms(Pi, 6.0); Pi.elbow(18.0, 0.5)
            P.amp(ARMS, 0.8); P.amp(SPINE, 0.35 + 0.4 * env)
            for bone in ARMS:
                b = rig.ix[bone]; q = quats(P.L[:, b, :3, :3]); qi = quats(Pi.L[:, b, :3, :3]).mean(axis=0); qi /= np.linalg.norm(qi)
                if (qi * q[0]).sum() < 0: qi = -qi
                P.L[:, b, :3, :3] = mats(qi + (q - qi) * env[:, None])
        else:
            P.amp(ARMS, 0.5); P.amp(SPINE, 0.7)
        sway = (0.012 if talk else 0.020) * np.sin(tau) + 0.005 * np.sin(2 * tau + 1.0)
        P.shift('pelvis', np.stack([sway, np.zeros(K), np.zeros(K)], axis=1))
        P.turn('pelvis', YA, -sway / 0.020 * 1.4)                  # la cadera del lado sin peso cae un poco
        P.plant()
        d = float(P.lean().mean()) - 1.5
        P.turn('spine_01', XA, -d * 0.5); P.turn('spine_02', XA, -d * 0.5)
        if not talk: tuck_arms(P, 5.0)
        if key == 'idle': P.elbow(14.0, 0.6); open_arms(P, rig)
        P.steady(None, 0.8, head=0.5 if talk else 0.85); level_head(P, -1.0)
        look = (2.5 if talk else 5.0) * np.sin(tau + 1.3) + 1.5 * np.sin(2 * tau)
        P.turn('neck_01', ZA, look * 0.4); P.turn('Head', ZA, look * 0.6)       # mira despacio a un lado y a otro
        P.smooth(SPINE + ARMS, 1.0)
        meta.update(dur=7.5 if key == 'idle' else round(2 * dur, 4))
    else:
        Pm, dur = rig.sample(A, ph); P = Pose(rig, Pm)
        py = float(P.pos('pelvis')[:, 1].mean()) - rig.J('pelvis')[1]
        P.shift('pelvis', np.array([0.0, -py, 0.0]))                # sentado: la pelvis sobre el origen (el asiento está ahí)
        P.amp(SPINE + ARMS, 0.7)
        level_head(P, -4.0, 0.7)
        look = 5.0 * np.sin(tau + 0.6)
        P.turn('neck_01', ZA, look * 0.4); P.turn('Head', ZA, look * 0.6)
        P.smooth(SPINE + ARMS, 1.0)
        meta.update(dur=5.0)
    P.to_rest([n for n in rig.names if n.startswith(FINGER)], 1.0)   # los dedos van cocidos en la malla
    if meta['stride']: meta['speed'] = round(meta['stride'] / meta['dur'], 3)
    report(P, sex, key, meta)
    return P, meta

# ───────────────────────────── el cuerpo ─────────────────────────────
def load_body(sex):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(UBC, 'Base Characters', 'Godot - UE', f"Superhero_{'Male' if sex == 'm' else 'Female'}_FullBody.gltf"))
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    body = max(meshes, key=lambda o: len(o.data.vertices)); eyes = bpy.data.objects.get('Eyes'); brows = bpy.data.objects.get('Eyebrows')
    for o in meshes:
        if o not in (body, eyes, brows): bpy.data.objects.remove(o, do_unlink=True)
    for o in (body, eyes, brows):
        for m in list(o.modifiers): o.modifiers.remove(m)
    # soldar: la malla viene abierta por las costuras de la textura (ver tools/lucia-lab/v2/build.py)
    bm = bmesh.new(); bm.from_mesh(body.data); n0 = len(bm.verts)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    print('SOLDADO', sex, n0, '→', len(bm.verts), 'vértices · aristas sueltas:', sum(1 for e in bm.edges if e.is_boundary))
    bm.to_mesh(body.data); bm.free(); body.data.update()
    try:
        bpy.context.view_layer.objects.active = body; bpy.ops.mesh.customdata_custom_splitnormals_clear()
    except Exception as e: print('normales a medida:', e)
    for p in body.data.polygons: p.use_smooth = True
    # las animaciones (se quedan solo las acciones)
    n0 = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=ANIM)
    for o in [o for o in bpy.data.objects if o not in n0]: bpy.data.objects.remove(o, do_unlink=True)
    return arm, body, eyes, brows

def smooth_field(v, ed, n, it=10):
    deg = np.bincount(ed.ravel(), minlength=n).astype(np.float64); v = v.astype(np.float64)
    for _ in range(it):
        acc = np.zeros(n); np.add.at(acc, ed[:, 0], v[ed[:, 1]]); np.add.at(acc, ed[:, 1], v[ed[:, 0]])
        v = 0.5 * v + 0.5 * acc / np.maximum(deg, 1)
    return v

SHOULDER_IN = {'m': 0.022, 'f': 0.006}      # cuánto se meten los hombros (m): la base es de superhéroe, de hombros muy anchos
def narrow_rig(rig, sex):
    d = SHOULDER_IN[sex]
    for sd, sg in (('_l', 1.0), ('_r', -1.0)): rig.move_joint('upperarm' + sd, (-sg * d, 0.0, 0.0))

def reshape(body, rig, sex):
    """Menos superhéroe. Hombre: brazos, hombros, cuello y pecho más finos. Mujer: cintura algo más ancha y cadera más
    recogida (como athletic() de Lucía). Los dos: tronco y muslos alisados (sin abdominales ni pliegues: van bajo la ropa)."""
    me = body.data; co = get_co(body); n = len(co); ed = edges_of(me)
    names = [g.name for g in body.vertex_groups]; RWt = raw_weights(body)
    def mask(*pref, it=8):
        gi = np.array([nm.startswith(pref) for nm in names]); return smooth_field(RWt[:, gi].sum(axis=1), ed, n, it)
    def girth(a, b, m, f):
        ax = unit(b - a); rel = co - a; t = rel @ ax; rad = rel - t[:, None] * ax
        co[:] = a + t[:, None] * ax + rad * (1 + (f - 1) * m)[:, None]
    J = rig.J
    for sd, sg in (('_l', 1.0), ('_r', -1.0)):                    # los brazos siguen al hombro que se metió (narrow_rig)
        co[:, 0] -= sg * SHOULDER_IN[sex] * mask('upperarm' + sd, 'lowerarm' + sd, 'hand' + sd, *[f + '0' for f in FINGER], it=6) * (co[:, 0] * sg > 0)
    if sex == 'm':
        for sd in ('_l', '_r'):
            girth(J('upperarm' + sd), J('lowerarm' + sd), mask('upperarm' + sd), 0.78)
            girth(J('lowerarm' + sd), J('hand' + sd), mask('lowerarm' + sd), 0.84)
            girth(J('thigh' + sd), J('calf' + sd), mask('thigh' + sd), 0.90)
            girth(J('calf' + sd), J('foot' + sd), mask('calf' + sd), 0.90)
        # hombros (deltoides) y trapecios: hacia la articulación
        for sd in ('_l', '_r'):
            c = J('upperarm' + sd); d = np.linalg.norm(co - c, axis=1); m = (1 - sst(0.05, 0.16, d)) * mask('upperarm' + sd, 'clavicle' + sd)
            co[:] = c + (co - c) * (1 - 0.16 * m)[:, None]
        z = co[:, 2]; tor = mask('spine_02', 'spine_03', 'clavicle')
        g = np.exp(-((z - J('spine_03')[2] - 0.05) / 0.16) ** 2) * tor                   # pecho y dorsales
        co[:, 0] *= (1 - 0.09 * g); yc = J('spine_02')[1]; co[:, 1] = yc + (co[:, 1] - yc) * (1 - 0.14 * g)
        girth(J('neck_01') - np.array([0, 0, 0.05]), J('Head'), mask('neck_01', it=4), 0.76)
        tr = np.exp(-((z - J('neck_01')[2] + 0.005) / 0.035) ** 2) * mask('clavicle', 'spine_03') * sst(0.035, 0.09, np.abs(co[:, 0])) * (1 - sst(0.13, 0.19, np.abs(co[:, 0])))   # trapecios de toro
        co[:, 2] -= 0.018 * tr
        gw = np.exp(-((z - J('spine_01')[2] - 0.02) / 0.07) ** 2) * mask('spine_01', 'spine_02', 'pelvis')   # cintura un poco menos de avispa
        co[:, 0] *= (1 + 0.04 * gw)
    else:
        H = co[:, 2].max(); bw = mask('spine_01', 'spine_02', 'spine_03', 'pelvis', 'thigh', it=10); yc = J('pelvis')[1]; z = co[:, 2] / H
        gw = np.exp(-((z - 0.640) / 0.036) ** 2) * bw; gh = np.exp(-((z - 0.520) / 0.052) ** 2) * bw
        co[:, 0] = co[:, 0] * (1 + 0.085 * gw) * (1 - 0.060 * gh)
        y = yc + (co[:, 1] - yc) * (1 + 0.05 * gw); back = np.clip(y - yc, 0, None); co[:, 1] = y - back * 0.10 * gh
        # pecho de heroína → de corredora: se recoge hacia el tórax
        s3 = J('spine_03'); gb = np.exp(-((co[:, 2] - (s3[2] + 0.015)) / 0.075) ** 2) * mask('spine_02', 'spine_03', it=6) * (1 - sst(0.13, 0.17, np.abs(co[:, 0])))
        fr = np.clip((s3[1] - 0.045) - co[:, 1], 0, None); co[:, 1] += fr * 0.58 * gb
        for sd in ('_l', '_r'):
            girth(J('thigh' + sd), J('calf' + sd), mask('thigh' + sd), 0.955); girth(J('upperarm' + sd), J('lowerarm' + sd), mask('upperarm' + sd), 0.95)
    # alisado de Taubin en tronco y muslos (y, en él, los brazos: el relieve de superhéroe)
    m = mask('spine', 'pelvis', 'clavicle', 'thigh', it=10) + (0.6 * mask('upperarm', 'lowerarm', 'calf', it=6) if sex == 'm' else 0.3 * mask('upperarm', it=6))
    m = sst(0.35, 0.85, np.clip(m, 0, 1))
    deg = np.bincount(ed.ravel(), minlength=n).astype(np.float64)
    def lap(x):
        acc = np.zeros_like(x); np.add.at(acc, ed[:, 0], x[ed[:, 1]]); np.add.at(acc, ed[:, 1], x[ed[:, 0]]); return acc / np.maximum(deg, 1)[:, None] - x
    x = co.copy()
    for _ in range(arg('--clean', 40)):
        x = x + 0.50 * m[:, None] * lap(x); x = x - 0.53 * m[:, None] * lap(x)
    print('FORMA', sex, 'alisado: movimiento medio %.2f mm, máximo %.1f mm' % (np.linalg.norm(x - co, axis=1)[m > 0.5].mean() * 1000, np.linalg.norm(x - co, axis=1).max() * 1000))
    # cabeza un 5 % mayor (la base tiene proporción de héroe, de ocho cabezas y pico); pelo, ojos y cejas, igual (head_scale)
    hm = sst(0.3, 0.8, mask('Head', it=4)); c = J('Head'); x = c + (x - c) * (1 + (HEAD_K - 1) * hm)[:, None]
    set_co(body, x)

HEAD_K = 1.05
def head_scale(ob, rig):
    c = rig.J('Head'); co = get_co(ob); set_co(ob, c + (co - c) * HEAD_K)

def measure(body, rig, lm):
    """Medidas del cuerpo ya remodelado, para que el sombreador le ponga la ropa: elipse del pecho (de ahí cuelga la
    camiseta), radios de brazo, muñeca, muslo y gemelo (mangas y perneras son tubos alrededor de esos ejes)."""
    co = get_co(body); nm, w = weights_of(body)
    ws = lambda *pref: (w * np.array([[a.startswith(pref) for a in row] for row in nm])).sum(axis=1)
    sh, el, wr, hip, kn, an = lm['shoulder'], lm['elbow'], lm['wrist'], lm['hip'], lm['knee'], lm['ankle']
    tor = ws('spine', 'clavicle', 'pelvis', 'neck') > 0.6
    cz = sh[2] - 0.15; m = tor & (np.abs(co[:, 2] - cz) < 0.05)
    y0, y1 = np.percentile(co[m, 1], 2), np.percentile(co[m, 1], 98)
    lm['chest'] = [float(cz), float(np.percentile(np.abs(co[m, 0]), 98)), float((y1 - y0) / 2), float((y0 + y1) / 2)]      # altura · semiancho · semifondo · eje (y de Blender)
    def sec(m, i, j):                                             # centro y radio de una sección (ejes i, j)
        c = np.array([co[m, i].mean(), co[m, j].mean()]); return c, float(np.percentile(np.hypot(co[m, i] - c[0], co[m, j] - c[1]), 90))
    ua = (ws('upperarm') > 0.6) & (co[:, 0] > 0); t = (co[:, 0] - sh[0]) / (el[0] - sh[0])
    c, lm['armR'] = sec(ua & (t > 0.3) & (t < 0.75), 1, 2); lm['armC'] = [float(c[0]), float(c[1])]
    la = (ws('lowerarm') > 0.6) & (co[:, 0] > 0); t = (co[:, 0] - el[0]) / (wr[0] - el[0])
    _, lm['wristR'] = sec(la & (t > 0.75) & (t < 0.95), 1, 2); _, lm['foreR'] = sec(la & (t > 0.1) & (t < 0.4), 1, 2)
    th = (ws('thigh') > 0.6) & (co[:, 0] > 0)
    c, lm['thighR'] = sec(th & (co[:, 2] < hip[2] - 0.08) & (co[:, 2] > hip[2] - 0.17), 0, 1); lm['thighC'] = [float(c[0]), float(c[1])]
    ca = (ws('calf') > 0.6) & (co[:, 0] > 0)
    _, lm['calfR'] = sec(ca & (co[:, 2] < kn[2] - 0.06) & (co[:, 2] > kn[2] - 0.2), 0, 1); _, lm['ankleR'] = sec(ca & (co[:, 2] < an[2] + 0.10) & (co[:, 2] > an[2] + 0.04), 0, 1)
    nk = (ws('neck_01', 'Head') > 0.5) & (np.abs(co[:, 2] - (lm['neck'][2] + 0.045)) < 0.015)
    lm['neckR'] = float(np.percentile(np.abs(co[nk, 0]), 95)); lm['height'] = float(co[:, 2].max())
    # perfil del cuello por delante y por detrás (para el plano del escote)
    mid = np.abs(co[:, 0]) < 0.02; zs = np.linspace(lm['neck'][2] - 0.10, lm['neck'][2] + 0.06, 9)
    prof = [(round(float(z), 3), round(float(co[mid & (np.abs(co[:, 2] - z) < 0.012), 1].min()), 3), round(float(co[mid & (np.abs(co[:, 2] - z) < 0.012), 1].max()), 3)) for z in zs]
    side = [(round(float(z), 3), round(float(np.abs(co[(np.abs(co[:, 2] - z) < 0.01) & (np.abs(co[:, 1] - lm['neck'][1]) < 0.02), 0]).max()), 3)) for z in zs]
    print('MEDIDAS', {k: (np.round(v, 3).tolist() if isinstance(v, (list, np.ndarray)) else round(v, 3)) for k, v in lm.items() if k in ('chest', 'armR', 'armC', 'thighC', 'wristR', 'foreR', 'thighR', 'calfR', 'ankleR', 'neckR', 'height')})
    print('   cuello (z, y delante, y detrás):', prof, '· lado (z, |x|):', side, '· cuello_01', np.round(lm['neck'], 3))

def curl_hands(body, rig, hand_L):
    """Dedos relajados COCIDOS en la malla: se deforma con la pose de los dedos (hand_L = matrices locales de una pose,
    solo cuentan los dedos) y los vértices pasan a depender del hueso de la mano."""
    names = [g.name for g in body.vertex_groups]; RWt = raw_weights(body); co = get_co(body)
    L = rig.RL.copy()[None]
    for i, nm in enumerate(rig.names):
        if nm.startswith(FINGER): L[0, i, :3, :3] = hand_L[i, :3, :3]
    S = rig.fk(L)[0] @ rig.RWi                                    # matrices de piel de esa pose
    out = np.zeros_like(co)
    for g, nm in enumerate(names):
        w = RWt[:, g]; sel = w > 0
        if not sel.any(): continue
        M = S[rig.ix[nm]]; out[sel] += w[sel, None] * (co[sel] @ M[:3, :3].T + M[:3, 3])
    set_co(body, out)

SHOE = {}
def shoe_top(sex_lm, y, z):
    """Campo del cuello de la zapatilla (m): < 0 dentro de la zapatilla. Mismo cálculo que el sombreador (en reposo)."""
    ya, za = sex_lm['ankle'][1], sex_lm['ankle'][2]
    return z - (za + 0.012 + 0.026 * sst(0.0, 0.07, np.abs(y - ya + 0.012)))

def shoes(body, rig, lm):
    """Zapatillas: los dedos del pie se recogen (irán dentro de una puntera lisa, toe_caps()), el pie se engorda 4 mm por
    debajo del cuello de la zapatilla y la suela queda plana en z = 0."""
    me = body.data; co = get_co(body); nm, w = weights_of(body)
    toe = np.array([a.startswith('ball') for a in nm[:, 0]]); foot = np.array([a.startswith(('ball', 'foot')) for a in nm[:, 0]])
    nor = np.zeros(len(co) * 3, dtype=np.float32); me.vertex_normals.foreach_get('vector', nor); nor = nor.reshape(-1, 3).astype(np.float64)
    for sgn in (1.0, -1.0):
        m = toe & (co[:, 0] * sgn > 0)
        if not m.any(): continue
        P = co[m]; y1 = float(np.percentile(P[:, 1], 97)); y0 = float(P[:, 1].min()) - 0.006
        allf = foot & (co[:, 0] * sgn > 0) & (np.abs(co[:, 1] - y1) < 0.012); base = co[allf] if allf.sum() > 8 else P[P[:, 1] > y1 - 0.012]
        xa, xb = float(min(base[:, 0].min(), P[:, 0].min())), float(max(base[:, 0].max(), P[:, 0].max()))
        x0 = (xa + xb) / 2; a0 = (xb - xa) / 2; b0 = float(base[:, 2].max()) / 2
        SHOE[sgn] = dict(x0=x0, a0=a0, b0=b0, y1=y1, y0=y0)
        u = np.clip((y1 - P[:, 1]) / (y1 - y0), 0, 1); k = np.clip(u / 0.18, 0, 1); k = k * k * (3 - 2 * k)
        P2 = P.copy(); P2[:, 0] = x0 + (P[:, 0] - x0) * (1 - 0.55 * k); P2[:, 2] = b0 + (P[:, 2] - b0) * (1 - 0.50 * k); P2[:, 1] = y1 - (y1 - P[:, 1]) * (1 - 0.35 * k)
        co[m] = P2
    s = shoe_top(lm, co[:, 1], co[:, 2]); inside = (1 - sst(-0.016, 0.0, s)) * (co[:, 2] < 0.2)
    side = np.clip(1 - np.abs(nor[:, 2]) * 1.2, 0, 1)             # hacia los lados (ni suela ni empeine de más)
    co = co + nor * (0.0045 * inside * (0.4 + 0.6 * side))[:, None]
    low = foot & (co[:, 2] < 0.012); co[low, 2] = np.maximum(0.0, co[low, 2] * 0.5)
    co[foot, 2] = np.maximum(co[foot, 2], 0.0)
    set_co(body, co)
    # los dedos que quedan dentro de la puntera no se dibujan
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
    dead = []
    for f in bm.faces:
        ok = True
        for v in f.verts:
            i = v.index; sgn = 1.0 if co[i, 0] > 0 else -1.0; S = SHOE.get(sgn)
            if not (toe[i] and S and co[i, 1] < S['y1'] - 0.012): ok = False; break
        if ok: dead.append(f)
    bmesh.ops.delete(bm, geom=dead, context='FACES'); bm.to_mesh(me); bm.free(); me.update()
    print('ZAPATILLAS: caras de dedos quitadas', len(dead))

def toe_caps(nu, nv):
    """Las dos punteras (posiciones, triángulos, lado): secciones elípticas de base plana que se cierran en redondo."""
    out = []
    for sgn, S in SHOE.items():
        x0, a0, b0, y1, y0 = S['x0'], S['a0'] * 1.07, S['b0'] * 1.10, S['y1'] + 0.008, S['y0']; Lt = y1 - y0
        V = []
        for i in range(nu):
            u = i / nu; tau = np.sqrt(1 - u ** 2.6); lip = max(0.0, 1 - u / 0.25)
            a = a0 * (1 + 0.03 * lip) * (0.88 + 0.12 * (1 - u)) * tau; b = b0 * (1 + 0.20 * lip) * (0.78 + 0.22 * (1 - u)) * tau ** 0.85
            xc = x0 + sgn * 0.006 * u
            for j in range(nv):
                ph = 2 * np.pi * j / nv; sn = np.sin(ph); sn = sn if sn >= 0 else -abs(sn) ** 0.5
                V.append((xc + a * np.cos(ph), y1 - u * Lt, max(0.0, b * (1 + sn))))
        V.append((x0 + sgn * 0.006, y0, b0 * 0.45)); T = []
        for i in range(nu - 1):
            for j in range(nv):
                a_, b_, c_, d_ = i * nv + j, i * nv + (j + 1) % nv, (i + 1) * nv + j, (i + 1) * nv + (j + 1) % nv; T += [a_, c_, b_, b_, c_, d_]
        tip = nu * nv
        for j in range(nv): T += [(nu - 1) * nv + j, tip, (nu - 1) * nv + (j + 1) % nv]
        Vn = np.array(V); T3 = np.array(T).reshape(-1, 3)
        n0 = np.cross(Vn[T3[:, 1]] - Vn[T3[:, 0]], Vn[T3[:, 2]] - Vn[T3[:, 0]]); cen = Vn[T3].mean(axis=1) - np.array([x0, 0, b0]); cen[:, 1] = 0
        if (n0 * cen).sum() < 0: T3 = T3[:, ::-1]
        # normales suaves de la propia puntera
        fn = np.cross(Vn[T3[:, 1]] - Vn[T3[:, 0]], Vn[T3[:, 2]] - Vn[T3[:, 0]]); nor = np.zeros_like(Vn)
        for k in range(3): np.add.at(nor, T3[:, k], fn)
        nor = unit(nor); n = len(Vn); bn = np.full((n, 4), 'ball_l' if sgn > 0 else 'ball_r', dtype=object); w = np.zeros((n, 4), dtype=np.float32); w[:, 0] = 1
        out.append(dict(co=Vn, nor=nor, uv=np.zeros((n, 2), dtype=np.float32), bn=bn, w=w, tri=T3.ravel().astype(np.int32),
                        part=np.zeros(n, dtype=np.uint8), sel=np.zeros(n, dtype=np.uint8), shade=np.ones(n, dtype=np.float32), ao=np.ones(n, dtype=np.float32)))
    return out

# ───────────────────────────── pelo, cejas, ojos ─────────────────────────────
_lum = {}
def hair_lum(ob):
    """Luminancia de la textura del pelo en cada vértice (el dibujo de los mechones), normalizada a media 1."""
    try:
        img = next(n.image for n in ob.data.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE' and n.image and 'BaseColor' in n.image.name)
    except Exception: return None
    if img.name not in _lum:
        im = img.copy(); im.scale(256, 256); px = np.array(im.pixels[:], dtype=np.float32).reshape(256, 256, 4); _lum[img.name] = px[..., :3].mean(axis=2)
    L = _lum[img.name]; me = ob.data; uv = uv_of(me); acc = np.zeros(len(me.vertices)); cnt = np.zeros(len(me.vertices))
    li = np.zeros(len(me.loops), dtype=np.int32); me.loops.foreach_get('vertex_index', li)
    val = L[np.clip((uv[:, 1] % 1.0 * 256).astype(int), 0, 255), np.clip((uv[:, 0] % 1.0 * 256).astype(int), 0, 255)]
    np.add.at(acc, li, val); np.add.at(cnt, li, 1); v = acc / np.maximum(cnt, 1)
    return np.clip(v / max(1e-6, v.mean()), 0.3, 1.8)

def load_hair(name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(HAIRD, name + '.gltf'))
    new = [o for o in bpy.data.objects if o not in before]
    hm = max([o for o in new if o.type == 'MESH'], key=lambda o: len(o.data.vertices) if o.name.startswith(('Hair', 'Eyebrows')) else 0)
    M = hm.matrix_world.copy(); hm.parent = None; hm.matrix_world = M
    for m in list(hm.modifiers): hm.modifiers.remove(m)
    for o in new:
        if o is not hm: bpy.data.objects.remove(o, do_unlink=True)
    return hm

_bbox = {}
def head_fit(sex_from, sex_to):
    """Transformación afín que pasa un peinado hecho para una cabeza a la otra (de las cajas del rapado de cada una)."""
    if sex_from == sex_to: return None
    for sx, nm in (('m', 'Hair_Buzzed'), ('f', 'Hair_BuzzedFemale')):
        if sx not in _bbox:
            o = load_hair(nm); c = get_co(o); _bbox[sx] = (c.min(axis=0), c.max(axis=0)); bpy.data.objects.remove(o, do_unlink=True)
    (a0, a1), (b0, b1) = _bbox[sex_from], _bbox[sex_to]
    return (b1 - b0) / (a1 - a0), a0, b0

def hair_part(rig, name, made_for, sex, sel, tris=None, part=1):
    o = load_hair(name); co = get_co(o)
    fit = head_fit(made_for, sex)
    if fit is not None: sc, a0, b0 = fit; co = b0 + (co - a0) * sc; set_co(o, co)
    head_scale(o, rig)
    lum = hair_lum(o)
    if tris: decimate(o, tris); lum = None
    for p in o.data.polygons: p.use_smooth = True
    g = grab(o, part, sel, custom_normals=not tris, shade=lum)
    # todo cuelga de la cabeza; lo que cae por debajo de la nuca (melena), a medias con el pecho para que no se clave al girar
    n = len(g['co']); zn = rig.J('neck_01')[2]; t = sst(zn + 0.075, zn - 0.035, g['co'][:, 2]) * 0.85
    g['bn'] = np.full((n, 4), 'Head', dtype=object); g['bn'][:, 1] = 'spine_03'; g['w'] = np.zeros((n, 4), dtype=np.float32); g['w'][:, 0] = 1 - t; g['w'][:, 1] = t
    # oclusión barata del pelo: más oscuro hacia dentro y hacia abajo
    c = np.array([0.0, rig.J('Head')[1] + 0.01, rig.J('Head')[2] + 0.09]); out = unit(g['co'] - c)
    g['ao'] = np.clip(0.55 + 0.45 * (g['nor'] * out).sum(axis=1), 0.25, 1.0).astype(np.float32)
    nt = len(g['tri']) // 3; bpy.data.objects.remove(o, do_unlink=True)
    return g, nt

# ───────────────────────────── texturas ─────────────────────────────
def save_jpg(px, path, q=86):
    """px: (h, w, 3) en sRGB 0..1, fila 0 = abajo (como Blender)."""
    h, w = px.shape[:2]; im = bpy.data.images.new('tmp', w, h, alpha=False)
    buf = np.ones((h, w, 4), dtype=np.float32); buf[..., :3] = px; im.pixels.foreach_set(buf.ravel())
    sc = bpy.context.scene; sc.view_settings.view_transform = 'Standard'; sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = q; sc.render.image_settings.color_mode = 'RGB'
    im.filepath_raw = path; im.file_format = 'JPEG'; im.save(); bpy.data.images.remove(im)

def skin_texture(sex, size=512):
    f = 'T_Superhero_Male_Ligh.png' if sex == 'm' else 'T_Superhero_Female_Light_BaseColor.png'
    img = bpy.data.images.load(os.path.join(UBC, 'Base Characters', 'Textures', f)); W = img.size[0]
    px = np.array(img.pixels[:], dtype=np.float32).reshape(W, W, 4)[..., :3]; bpy.data.images.remove(img)
    k = W // size; px = px.reshape(size, k, size, k, 3).mean(axis=(1, 3))
    # la ropa interior pintada (gris) → piel: se rellena desde el borde hacia dentro y se difumina
    mx, mn = px.max(axis=2), px.min(axis=2); grey = ((mx - mn) < 0.09 * np.maximum(mx, 1e-3) + 0.02) & (mx > 0.30)
    yy, xx = np.mgrid[0:size, 0:size]; face = (xx < size * 0.37) & (yy > size * (1 - 0.37))       # la cara no se toca (fila 0 = abajo)
    mask = grey & ~face
    for _ in range(3): mask = mask | np.roll(mask, 1, 0) | np.roll(mask, -1, 0) | np.roll(mask, 1, 1) | np.roll(mask, -1, 1)
    out = px.copy(); known = ~mask
    for _ in range(400):
        if known.all(): break
        acc = np.zeros_like(out); cnt = np.zeros((size, size))
        for ax, sh in ((0, 1), (0, -1), (1, 1), (1, -1)):
            acc += np.roll(out * known[..., None], sh, ax); cnt += np.roll(known, sh, ax)
        new = (~known) & (cnt > 0); out[new] = acc[new] / cnt[new, None]; known = known | new
    sm = out.copy()
    for _ in range(40):
        sm2 = (np.roll(sm, 1, 0) + np.roll(sm, -1, 0) + np.roll(sm, 1, 1) + np.roll(sm, -1, 1)) / 4; sm = np.where(mask[..., None], sm2, out)
    save_jpg(sm, os.path.join(OUT, f'skin_{sex}.jpg'))
    lin = np.where(sm <= 0.04045, sm / 12.92, ((sm + 0.055) / 1.055) ** 2.4)
    return float(mask.mean()), [round(float(x), 4) for x in np.median(lin.reshape(-1, 3), axis=0)]

def eye_texture():
    img = bpy.data.images.load(os.path.join(UBC, 'Base Characters', 'Textures', 'T_Eye_Brown.png')); W = img.size[0]
    px = np.array(img.pixels[:], dtype=np.float32).reshape(W, W, 4)[..., :3]; bpy.data.images.remove(img)
    k = W // 128; px = px.reshape(128, k, 128, k, 3).mean(axis=(1, 3)); save_jpg(px, os.path.join(OUT, 'eye.jpg'), 88)

# ───────────────────────────── montar un cuerpo ─────────────────────────────
def merge(parts):
    off = 0; out = {k: [] for k in ('co', 'nor', 'uv', 'bn', 'w', 'tri', 'part', 'sel', 'shade', 'ao')}
    for p in parts:
        for k in out: out[k].append(p[k] + off if k == 'tri' else p[k])
        off += len(p['co'])
    return {k: np.concatenate(v) for k, v in out.items()}

def pack(g, cen, ext):
    """24 bytes por vértice: posición i16×3 (normalizada a la caja) · parte u8 · selector u8 · normal octaédrica i8×2 ·
    oclusión u8 · mechón u8 · uv u16×2 · huesos u8×4 · pesos u8×4. Todo ya en el espacio de three."""
    n = len(g['co']); P = (g['co'] @ C3.T - cen) / ext; N = unit(g['nor'] @ C3.T)
    vb = np.zeros(n, dtype=[('p', '<i2', 3), ('part', 'u1'), ('sel', 'u1'), ('n', 'i1', 2), ('ao', 'u1'), ('sh', 'u1'), ('uv', '<u2', 2), ('b', 'u1', 4), ('w', 'u1', 4)])
    vb['p'] = np.round(np.clip(P, -1, 1) * 32767); vb['part'] = g['part']; vb['sel'] = g['sel']
    o = N[:, :2] / np.abs(N).sum(axis=1, keepdims=True); neg = N[:, 2] < 0
    ox = np.where(neg, (1 - np.abs(o[:, 1])) * np.where(o[:, 0] >= 0, 1, -1), o[:, 0]); oy = np.where(neg, (1 - np.abs(o[:, 0])) * np.where(o[:, 1] >= 0, 1, -1), o[:, 1])
    vb['n'] = np.round(np.clip(np.stack([ox, oy], axis=1), -1, 1) * 127)
    vb['ao'] = np.round(np.clip(g['ao'], 0, 1) * 255); vb['sh'] = np.round(np.clip(g['shade'] * 0.5, 0, 1) * 255)
    vb['uv'] = np.round(np.clip(g['uv'], 0, 1) * 65535)
    bi = np.array([[KEEP.index(fold(x)) for x in row] for row in g['bn']], dtype=np.uint8); vb['b'] = bi
    wq = np.round(g['w'] / np.maximum(1e-8, g['w'].sum(axis=1, keepdims=True)) * 255).astype(np.int32); wq[:, 0] += 255 - wq.sum(axis=1); vb['w'] = np.clip(wq, 0, 255)
    assert n < 65536
    return vb.tobytes(), g['tri'].astype('<u2').tobytes(), n, len(g['tri']) // 3

def build(sex):
    arm, body, eyes, brows = load_body(sex); rig = Rig(arm); narrow_rig(rig, sex)
    J = rig.J
    lm = dict(hip=J('thigh_l'), knee=J('calf_l'), ankle=J('foot_l'), ball=J('ball_l'), shoulder=J('upperarm_l'), elbow=J('lowerarm_l'), wrist=J('hand_l'),
              neck=J('neck_01'), head=J('Head'), spine1=J('spine_01'), spine3=J('spine_03'), pelvis=J('pelvis'))
    # animación: primero (hace falta una pose de dedos para cocer las manos)
    clips = []; x0 = 0
    for key, action, K, kind in CLIPS:
        P, meta = process(rig, key, action, K, kind, sex); meta['x0'] = x0; x0 += K + 2; clips.append((key, P, meta))      # K poses + la de cierre + la POSE MEDIA
    # dedos relajados: del puño de la biblioteca, a medio camino del reposo
    Pf, _ = rig.sample(bpy.data.actions['Walk_Loop'], [0.0]); hand = Pose(rig, Pf)
    # cada dedo con su curva (el índice más abierto, el meñique más recogido) y el pulgar suelto: una mano en reposo no es un rastrillo
    for fg, f in (('index_', 0.66), ('middle_', 0.54), ('ring_', 0.45), ('pinky_', 0.38), ('thumb_', 0.48)):
        hand.to_rest([n for n in rig.names if n.startswith(fg)], f)
    arm.animation_data.action = None
    for pb in arm.pose.bones: pb.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()
    reshape(body, rig, sex)
    curl_hands(body, rig, hand.L[0])
    shoes(body, rig, lm)
    # cuello medido en la malla (ancho a la altura de la base): para el escote
    measure(body, rig, lm); co = get_co(body)
    head_scale(eyes, rig); head_scale(brows, rig)
    # dónde están los ojos en la textura de la piel (para pintarlos en L1, que no lleva la malla de los ojos)
    ec = get_co(eyes); eyeuv = []
    me = body.data; uvl = uv_of(me); li = np.zeros(len(me.loops), dtype=np.int32); me.loops.foreach_get('vertex_index', li)
    for sg in (1.0, -1.0):
        c = ec[ec[:, 0] * sg > 0].mean(axis=0); c[1] = ec[:, 1].min(); vi = int(np.argmin(np.linalg.norm(co - c, axis=1))); eyeuv.append([round(float(x), 4) for x in uvl[np.where(li == vi)[0][0]]])
    lm['eyeY'] = float(ec[:, 2].mean())
    # ── L0 ──
    hairs = {}; parts0 = [grab(body, 0)] + toe_caps(9, 16) + [grab(eyes, 3, 0, custom_normals=True), grab(brows, 2, 0, custom_normals=True)]
    cnt0 = dict(cuerpo=len(parts0[0]['tri']) // 3 + sum(len(p['tri']) for p in parts0[1:3]) // 3, ojos=len(parts0[3]['tri']) // 3, cejas=len(parts0[4]['tri']) // 3)
    for i, (key, fname, made, t1) in enumerate(HAIRS[sex]):
        g, nt = hair_part(rig, fname, made, sex, i + 1); parts0.append(g); hairs[key] = dict(sel=i + 1, tris=[nt])
    if sex == 'm':
        g, nt = hair_part(rig, 'Hair_Beard', 'm', sex, SEL_BEARD); parts0.append(g); cnt0['barba'] = nt
    # ── L1 ──
    b1 = dup(body, 'L1'); decimate(b1, L1_TRIS)
    parts1 = [grab(b1, 0)] + toe_caps(4, 8); cnt1 = dict(cuerpo=sum(len(p['tri']) for p in parts1) // 3)
    for i, (key, fname, made, t1) in enumerate(HAIRS[sex]):
        g, nt = hair_part(rig, fname, made, sex, i + 1, tris=t1); parts1.append(g); hairs[key]['tris'].append(nt)
    if sex == 'm':
        g, nt = hair_part(rig, 'Hair_Beard', 'm', sex, SEL_BEARD, tris=90); parts1.append(g); cnt1['barba'] = nt
    G0, G1 = merge(parts0), merge(parts1)
    allc = G0['co'] @ C3.T; cen = (allc.min(axis=0) + allc.max(axis=0)) / 2; ext = (allc.max(axis=0) - allc.min(axis=0)) / 2 * 1.02
    lods = [pack(G0, cen, ext), pack(G1, cen, ext)]
    # ── poses: por columna una pose; por hueso dos filas (cuaternión xyzw · traslación), ya en three y con la inversa de reposo ──
    Wd = x0; tex = np.zeros((2 * len(KEEP), Wd, 4), dtype=np.float32); cmeta = {}
    for key, P, meta in clips:
        W = P.W(); K = P.K
        for bi, bn in enumerate(KEEP):
            b = rig.ix[bn]; S = W[:, b] @ rig.RWi[b]
            Rt = C3 @ S[:, :3, :3] @ C3.T; tt = S[:, :3, 3] @ C3.T; tc = Rt @ cen + tt        # p' = R·(p − cen) + tc
            q = quats(Rt)
            col = slice(meta['x0'], meta['x0'] + K)
            tex[2 * bi, col, :3] = q[:, 1:]; tex[2 * bi, col, 3] = q[:, 0]; tex[2 * bi + 1, col, :3] = tc
            # la columna de cierre repite la primera pose (mismo hemisferio que la última)
            q0 = q[0] if (q[0] * q[-1]).sum() >= 0 else -q[0]
            tex[2 * bi, meta['x0'] + K, :3] = q0[1:]; tex[2 * bi, meta['x0'] + K, 3] = q0[0]; tex[2 * bi + 1, meta['x0'] + K, :3] = tc[0]
            # … y otra con la pose media del ciclo: crowd.js mezcla hacia ella para variar el braceo y el rebote por persona
            qm = q.mean(axis=0); qm /= np.linalg.norm(qm)
            tex[2 * bi, meta['x0'] + K + 1, :3] = qm[1:]; tex[2 * bi, meta['x0'] + K + 1, 3] = qm[0]; tex[2 * bi + 1, meta['x0'] + K + 1, :3] = tc.mean(axis=0)
        cmeta[key] = {k: (round(float(v), 4) if isinstance(v, float) else v) for k, v in meta.items()}
        if meta['kind'] == 'sit':
            W = P.W()
            # altura del asiento: lo más bajo de la nalga en esa pose
            nm, w = weights_of(body); cb = get_co(body); m = (np.array([a == 'pelvis' or a.startswith('thigh') for a in nm[:, 0]])) & (cb[:, 1] > rig.J('pelvis')[1] + 0.02) & (cb[:, 2] > rig.J('calf_l')[2] + 0.2)
            S = W[0, rig.ix['pelvis']] @ rig.RWi[rig.ix['pelvis']]; zz = (cb[m] @ S[:3, :3].T + S[:3, 3])[:, 2]; cmeta[key]['seat'] = round(float(np.percentile(zz, 3)), 3)
    frac, skin_mean = skin_texture(sex)
    t3 = lambda v: [round(float(x), 4) for x in (np.asarray(v) @ C3.T)]
    info = dict(center=[round(float(x), 5) for x in cen], extent=[round(float(x), 5) for x in ext], height=round(lm['height'], 4),
                landmarks=dict(hip=t3(lm['hip']), knee=t3(lm['knee']), ankle=t3(lm['ankle']), ball=t3(lm['ball']), shoulder=t3(lm['shoulder']), elbow=t3(lm['elbow']),
                               wrist=t3(lm['wrist']), neck=t3(lm['neck']), head=t3(lm['head']), spine1=t3(lm['spine1']), spine3=t3(lm['spine3']), pelvis=t3(lm['pelvis']),
                               neckR=round(lm['neckR'], 4), eyeY=round(lm['eyeY'], 4), chestY=round(lm['chest'][0], 4), chestX=round(lm['chest'][1], 4), chestZ=round(lm['chest'][2], 4),
                               torsoZ=round(-lm['chest'][3], 4), armR=round(lm['armR'], 4), foreR=round(lm['foreR'], 4), wristR=round(lm['wristR'], 4), thighR=round(lm['thighR'], 4),
                               calfR=round(lm['calfR'], 4), ankleR=round(lm['ankleR'], 4),
                               armC=[round(lm['armC'][1], 4), round(-lm['armC'][0], 4)], thighC=[round(lm['thighC'][0], 4), round(-lm['thighC'][1], 4)]),
                eyeUV=eyeuv, hair=hairs, beard=SEL_BEARD if sex == 'm' else 0, clips=cmeta, skin=f'skin_{sex}.jpg', skinMean=skin_mean, tris=[cnt0, cnt1])
    print('CUERPO', sex, 'L0', lods[0][2], 'vértices', lods[0][3], 'triángulos', cnt0, '· L1', lods[1][2], 'vértices', lods[1][3], 'triángulos', cnt1, '· pelo', hairs, '· ropa interior repintada %.1f %%' % (frac * 100))
    return info, lods, tex

# ───────────────────────────── principal ─────────────────────────────
blob = bytearray(); bodies = {}
def put(b):
    while len(blob) % 4: blob.append(0)
    o = len(blob); blob.extend(b); return o
for sex in ('m', 'f'):
    if ONLY and sex != ONLY: continue
    info, lods, tex = build(sex)
    info['lods'] = []
    for vb, ib, nv, nt in lods:
        info['lods'].append(dict(vOff=put(vb), vCount=nv, iOff=put(ib), iCount=nt * 3))
    h16 = tex.astype('<f2'); info['pose'] = dict(off=put(h16.tobytes()), width=tex.shape[1], height=tex.shape[0])
    bodies[sex] = info
eye_texture()
head = dict(version=1, stride=24, bones=KEEP, bodies=bodies, eye='eye.jpg', bin='people.bin',
            attrs='pos i16x3 (norm, caja center±extent) · part u8 · sel u8 · normal oct i8x2 · ao u8 · shade u8 (x2) · uv u16x2 · bones u8x4 · weights u8x4',
            parts=dict(body=0, hair=1, brow=2, eye=3), credits='Quaternius · Universal Base Characters + Universal Animation Library · CC0')
with open(os.path.join(OUT, 'people.bin'), 'wb') as f: f.write(blob)
with open(os.path.join(OUT, 'people.json'), 'w') as f: json.dump(head, f, separators=(',', ':'))
files = [x for x in sorted(os.listdir(OUT)) if not x.startswith('.')]
tot = sum(os.path.getsize(os.path.join(OUT, x)) for x in files)
print('HECHO', OUT, {x: round(os.path.getsize(os.path.join(OUT, x)) / 1024, 1) for x in files}, 'KB · total', tot // 1024, 'KB')
