// RITMUP · «Lucía» · cinemática de la carrera (sin dependencias: sirve en la web y en node para probarla).
// La robot son piezas rígidas colgadas de articulaciones, así que una pose son 18 matrices. Aquí se calculan a partir
// de la FASE de la zancada (0..1 = dos pasos; en 0 apoya el pie izquierdo) y de la VELOCIDAD real de la cinta:
//   · los pies se CLAVAN a la banda: mientras apoyan, retroceden exactamente a la velocidad de la cinta;
//   · la cadencia, el tiempo de apoyo, la altura del talón y el braceo salen de la velocidad (andar ↔ trote ↔ sprint);
//   · las piernas se resuelven por geometría (cadera → tobillo, rodilla hacia delante), no con ángulos a mano.
// Ejes del personaje (los de Blender): X = su izquierda, Y = hacia atrás (mira a −Y), Z = arriba. Suelo en z = 0.
// Matrices 4×4 en columnas (como THREE.Matrix4.elements).

export const PARTS = ['pelvis', 'abdomen', 'chest', 'neck', 'head', 'tail', 'uarmL', 'farmL', 'handL', 'uarmR', 'farmR', 'handR',
  'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
const IDX = Object.fromEntries(PARTS.map((n, i) => [n, i]));
// articulaciones (las mismas de lucia.py): [padre, desplazamiento]
const KNEE_IN = 0.020;
export const JOINTS = {
  pelvis: [null, [0, 0, 0.965]], abdomen: ['pelvis', [0, 0, 0.066]], chest: ['abdomen', [0, 0, 0.142]],
  neck: ['chest', [0, 0.006, 0.276]], head: ['neck', [0, -0.004, 0.080]], tail: ['head', [0, 0.084, 0.212]],
  uarmL: ['chest', [0.150, 0.004, 0.216]], farmL: ['uarmL', [0, 0, -0.266]], handL: ['farmL', [0, 0, -0.240]],
  uarmR: ['chest', [-0.150, 0.004, 0.216]], farmR: ['uarmR', [0, 0, -0.266]], handR: ['farmR', [0, 0, -0.240]],
  thighL: ['pelvis', [0.096, 0.004, -0.036]], shinL: ['thighL', [-KNEE_IN, 0, -0.425]], footL: ['shinL', [0, 0, -0.420]],
  thighR: ['pelvis', [-0.096, 0.004, -0.036]], shinR: ['thighR', [KNEE_IN, 0, -0.425]], footR: ['shinR', [0, 0, -0.420]],
};
const L1 = Math.hypot(KNEE_IN, 0.425), L2 = 0.420, LMAX = L1 + L2;
const BALL = [0, -0.150, -0.084], HEEL = [0, 0.056, -0.084];   // puntos de la suela respecto al tobillo
const D2R = Math.PI / 180;

// ───────────────────────── álgebra mínima ─────────────────────────
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;
function mul(a, b, o) {       // o = a · b
  const r = TMP;
  for (let c = 0; c < 4; c++) for (let rr = 0; rr < 4; rr++) r[c * 4 + rr] = a[rr] * b[c * 4] + a[4 + rr] * b[c * 4 + 1] + a[8 + rr] * b[c * 4 + 2] + a[12 + rr] * b[c * 4 + 3];
  for (let i = 0; i < 16; i++) o[i] = r[i];
  return o;
}
const TMP = new Float64Array(16);
function ident(o) { o.fill(0); o[0] = o[5] = o[10] = o[15] = 1; return o; }
/** o = T(off) · Rx · Ry · Rz (grados): la misma convención que lucia.py. */
function local(o, off, rx, ry, rz) {
  const cx = Math.cos(rx * D2R), sx = Math.sin(rx * D2R), cy = Math.cos(ry * D2R), sy = Math.sin(ry * D2R), cz = Math.cos(rz * D2R), sz = Math.sin(rz * D2R);
  // Rx·Ry·Rz
  o[0] = cy * cz; o[1] = cx * sz + sx * sy * cz; o[2] = sx * sz - cx * sy * cz; o[3] = 0;
  o[4] = -cy * sz; o[5] = cx * cz - sx * sy * sz; o[6] = sx * cz + cx * sy * sz; o[7] = 0;
  o[8] = sy; o[9] = -sx * cy; o[10] = cx * cy; o[11] = 0;
  o[12] = off[0]; o[13] = off[1]; o[14] = off[2]; o[15] = 1;
  return o;
}
function basis(o, x, y, z, t) {
  o[0] = x[0]; o[1] = x[1]; o[2] = x[2]; o[3] = 0; o[4] = y[0]; o[5] = y[1]; o[6] = y[2]; o[7] = 0;
  o[8] = z[0]; o[9] = z[1]; o[10] = z[2]; o[11] = 0; o[12] = t[0]; o[13] = t[1]; o[14] = t[2]; o[15] = 1;
  return o;
}
const tp = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** Catmull-Rom sobre claves [[s, v]…] (s creciente). */
function keys(K, s) {
  if (s <= K[0][0]) return K[0][1];
  const n = K.length;
  if (s >= K[n - 1][0]) return K[n - 1][1];
  let i = 0; while (i < n - 2 && K[i + 1][0] <= s) i++;
  const a = K[i], b = K[i + 1], p = K[Math.max(0, i - 1)], q = K[Math.min(n - 1, i + 2)];
  const h = b[0] - a[0], t = (s - a[0]) / h;
  const ma = i > 0 ? (b[1] - p[1]) / (b[0] - p[0]) : (b[1] - a[1]) / h;
  const mb = i < n - 2 ? (q[1] - a[1]) / (q[0] - a[0]) : (b[1] - a[1]) / h;
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * a[1] + (t3 - 2 * t2 + t) * h * ma + (-2 * t3 + 3 * t2) * b[1] + (t3 - t2) * h * mb;
}

// ───────────────────────── parámetros de la marcha según la velocidad ─────────────────────────
/** Pasos por minuto creíbles a cada velocidad (≈115 andando a 5, 162 trotando a 8, 175 a 13, 185 a 17). */
export function cadenceFor(kmh) {
  const r = sstep(6.0, 7.6, kmh);
  const walk = 72 + 8.5 * kmh, run = clamp(132 + 3.7 * kmh, 150, 196);      // 162 a 8 km/h · 177 a 12 · 180 a 13 · 191 a 16
  return lerp(walk, run, r);
}
/**
 * Parámetros de la marcha a `kmh`. Tres marchas que se funden: parada (w = 0), andar y correr (r = 1).
 * Todo lo que depende de la velocidad está aquí; pose() solo dibuja.
 */
export function gaitParams(kmh, out = {}) {
  const v = Math.max(0, kmh);
  const w = sstep(0.25, 2.2, v);              // 0 parada → 1 en marcha
  const r = sstep(6.0, 7.6, v);               // 0 andar → 1 correr
  const fast = clamp((v - 8) / 8, 0, 1.3);    // cuánto por encima del trote
  const P = out;
  P.kmh = v; P.w = w; P.r = r;
  P.cad = cadenceFor(Math.max(v, 2.5));
  P.T = 120 / P.cad;                          // s por zancada (dos pasos)
  P.duty = lerp(clamp(0.64 - 0.012 * (v - 4), 0.58, 0.66), clamp(0.39 - 0.0115 * (v - 8), 0.25, 0.44), r);
  P.Lc = (v / 3.6) * P.duty * P.T;            // metros que el pie viaja pegado a la banda
  P.c0 = lerp(0.36, 0.34, r);                 // fracción del apoyo que queda por delante de la cadera
  P.stepX = lerp(0.086, lerp(0.068, 0.030, r), w);       // media anchura de paso (corriendo, casi en línea)
  P.toeOut = lerp(7, lerp(6, 4, r), w);
  // el pie: ángulo al aterrizar (− = puntera arriba), al despegar (+ = talón arriba) y altura extra en el aire
  P.aTd = -lerp(0, lerp(16, lerp(5, -2, clamp(fast, 0, 1)), r), w);
  P.aTo = lerp(0, lerp(56, 62 + 6 * clamp(fast, 0, 1), r), w);
  P.swingH = lerp(0, lerp(0.045, clamp(0.20 + 0.19 * fast, 0.18, 0.44), r), w);
  P.aRec = lerp(0, lerp(8, 30 + 22 * clamp(fast, 0, 1), r), w);   // cuánto más se recoge el pie tras despegar
  // pelvis
  P.bounce = lerp(0, lerp(-0.016, clamp(0.036 - 0.010 * fast, 0.022, 0.04), r), w);   // − andando: alto en el apoyo
  P.lean = lerp(0, lerp(2.5, clamp(5.2 + 3.2 * fast, 5, 10), r), w);
  P.yaw = lerp(0, lerp(6.5, 8 + 3 * clamp(fast, 0, 1), r), w);
  P.drop = lerp(0, lerp(6.0, 5.4, r), w);
  P.sway = lerp(0, lerp(0.026, 0.016, r), w);
  // tronco y brazos
  P.shYaw = lerp(0, lerp(4.5, 8 + 3.5 * clamp(fast, 0, 1), r), w);
  P.armMid = lerp(3, lerp(2, 10, r), w);
  P.armAmp = lerp(0, lerp(16, clamp(25 + 15 * fast, 22, 46), r), w);
  P.elbow = lerp(13, lerp(24, 92, r), w);
  P.elbowAmp = lerp(0, lerp(9, 13, r), w);
  P.armOut = lerp(7, lerp(6, 7, r), w);
  P.armTwist = lerp(0, lerp(4, 20, r), w);
  P.tailBack = lerp(4, lerp(8, 16 + 14 * clamp(fast, 0, 1), r), w);
  P.tailSway = lerp(0, lerp(8, 17, r), w);
  // altura de la pelvis: la más alta con la que la pierna de apoyo llega siempre a la banda (casi estirada en su tope)
  let z0 = 10;
  for (let k = 0; k <= 16; k++) {
    const u = k / 16;
    const A = stanceAnkle(P, 1, u, SCR);
    const dy = A[1] - 0.004, dx = A[0] - 0.096;
    const reach = Math.sqrt(Math.max(1e-6, (LMAX * 0.992) ** 2 - dy * dy - dx * dx));
    const psi = (u * P.duty) / 0.5;                       // fase dentro del paso (0..1) para el pie izquierdo
    z0 = Math.min(z0, reach + A[2] + 0.036 - bounceAt(P, psi));
  }
  P.z0 = z0;
  return P;
}
const SCR = [0, 0, 0];
function bounceAt(P, psi) {      // rebote vertical: dos por zancada; mínimo (corriendo) a mitad del apoyo
  const mid = P.duty;            // mitad del apoyo en unidades de paso (apoyo = 2·duty de un paso)
  return -P.bounce * Math.cos(TAU * (psi - mid));
}
function footAngle(P, u) {       // ángulo del pie durante el apoyo (u 0..1): aterriza, plano, sube el talón
  const land = P.aTd * (1 - sstep(0, 0.22, u));
  const push = P.aTo * Math.pow(sstep(0.42, 1.0, u), 1.35);
  return land + push;
}
/** Tobillo durante el apoyo (el pie pivota en el talón al aterrizar y en la puntera al despegar). */
function stanceAnkle(P, sgn, u, o) {
  const a = footAngle(P, u);
  const yb = -0.146 + P.Lc * (u - P.c0);                  // la puntera, clavada a la banda
  const piv = a >= 0 ? BALL : HEEL;
  const py = a >= 0 ? yb : yb + (HEEL[1] - BALL[1]);
  const c = Math.cos(a * D2R), s = Math.sin(a * D2R);
  // tobillo = pivote − Rx(a)·pivote_local
  o[0] = sgn * P.stepX;
  o[1] = py - (piv[1] * c - piv[2] * s);
  o[2] = 0 - (piv[1] * s + piv[2] * c);
  o[3] = a;
  return o;
}
const A0 = [0, 0, 0, 0], A1 = [0, 0, 0, 0];
/** Tobillo y ángulo del pie en la fase f (0..1) de SU ciclo (0 = aterriza). */
function ankleAt(P, sgn, f, o) {
  if (f < P.duty) { stanceAnkle(P, sgn, f / P.duty, o); o[4] = 1; return o; }
  const s = (f - P.duty) / (1 - P.duty);
  stanceAnkle(P, sgn, 1, A0); stanceAnkle(P, sgn, 0, A1);
  const Tsw = (1 - P.duty) * P.T, m = (P.kmh / 3.6) * Tsw;        // sale y entra a la velocidad de la banda
  const s2 = s * s, s3 = s2 * s;
  o[0] = A0[0];
  o[1] = (2 * s3 - 3 * s2 + 1) * A0[1] + (s3 - 2 * s2 + s) * m + (-2 * s3 + 3 * s2) * A1[1] + (s3 - s2) * m;
  const hump = Math.pow(Math.sin(Math.PI * Math.pow(s, 0.72)), 1.25);
  o[2] = lerp(A0[2], A1[2], s * s * (3 - 2 * s)) + P.swingH * hump;
  o[3] = keys([[0, A0[3]], [0.28, A0[3] + P.aRec], [0.62, 18 * P.r * P.w + 4], [0.88, A1[3]], [1, A1[3]]], s);
  o[4] = 0;
  return o;
}

// gestos del brazo: [hombro (− = delante), codo, separación, giro hacia dentro, muñeca, mano hacia fuera]
const GEST = {
  count: [-62, 118, 22, 6, -20, 40],     // cuenta atrás: mano arriba, junto al visor
  thumb: [-36, 104, 30, -10, 0, 0],      // «¡muy bien!»: puño al frente con el pulgar arriba
  up: [-84, 104, 30, -4, -14, 16],       // «subimos»: la mano sube junto a la cara, marcando hacia arriba
  down: [-52, 58, 8, 34, 28, 0],         // «bajamos»: la mano empuja hacia abajo
  talk: [-24, 112, 18, 6, -12, 24],      // hablando: la mano acompaña
};
// ───────────────────────── la pose ─────────────────────────
const M = PARTS.map(() => new Float64Array(16));
const LOC = new Float64Array(16);
const AK = [0, 0, 0, 0, 0];
/**
 * Escribe en `out` (Float32Array de 18×16) las matrices de las piezas. `phase` 0..1, `P` de gaitParams().
 * extra (todo opcional): { talk 0..1, nod grados, lookX, lookY grados, armL/armR { raise 0..1 } gesto, lift m }.
 * Devuelve info de los pies para las sombras: out.feet = [[x, y, z, contacto]…] (izquierdo, derecho).
 */
export function pose(out, phase, P, extra = {}) {
  const ph = phase - Math.floor(phase);
  const psi = (ph % 0.5) / 0.5;
  const cL = Math.cos(TAU * ph), sL = Math.sin(TAU * ph);
  const mid = P.duty / 2;
  // pelvis
  const pz = P.z0 + bounceAt(P, psi) + (extra.lift || 0);
  const px = P.sway * Math.cos(TAU * (ph - mid));
  const pYaw = -P.yaw * Math.cos(TAU * (ph - 0.03));
  const pRoll = -P.drop * Math.cos(TAU * (ph - mid)) * (P.r > 0.5 ? 1 : 1);
  const pLean = P.lean + 0.8 * P.r * P.w * Math.cos(TAU * 2 * (ph - mid));
  local(M[IDX.pelvis], [px, 0, pz], pLean, pRoll, pYaw);
  // tronco: los hombros giran al revés que la cadera y la cabeza se queda quieta, mirando al frente
  const chestYaw = P.shYaw * Math.cos(TAU * (ph - 0.02));
  const twist = (chestYaw - pYaw) / 2;
  local(LOC, JOINTS.abdomen[1], 2.0 * P.w, -pRoll * 0.55, twist); mul(M[IDX.pelvis], LOC, M[IDX.abdomen]);
  local(LOC, JOINTS.chest[1], 2.0 * P.w, -pRoll * 0.55, twist); mul(M[IDX.abdomen], LOC, M[IDX.chest]);
  const nod = (extra.nod || 0), lookX = extra.lookX || 0, lookY = extra.lookY || 0;
  const headPitch = -(pLean + 4 * P.w) * 0.94 + nod;
  local(LOC, JOINTS.neck[1], headPitch * 0.45, pRoll * 0.04 + lookY * 0.4, -chestYaw * 0.5 + lookX * 0.4); mul(M[IDX.chest], LOC, M[IDX.neck]);
  local(LOC, JOINTS.head[1], headPitch * 0.55, lookY * 0.6, -chestYaw * 0.5 + lookX * 0.6); mul(M[IDX.neck], LOC, M[IDX.head]);
  local(LOC, JOINTS.tail[1], P.tailBack + 5 * P.r * P.w * Math.cos(TAU * 2 * (ph - mid - 0.12)), P.tailSway * Math.sin(TAU * (ph - 0.17)), -chestYaw * 0.3); mul(M[IDX.head], LOC, M[IDX.tail]);
  // brazos: al contrario que las piernas (el izquierdo va delante cuando apoya el pie derecho, fase 0,5)
  for (let k = 0; k < 2; k++) {
    const sgn = k === 0 ? 1 : -1, side = k === 0 ? 'L' : 'R';
    const c = Math.cos(TAU * (ph - (k === 0 ? 0.5 : 0) - 0.035));           // 1 = este brazo delante
    const g = extra['arm' + side]; const raise = g ? clamp(g.raise || 0, 0, 1) : 0;
    let sh = P.armMid - P.armAmp * c - 3 * P.r * P.w * Math.cos(TAU * 2 * (ph - mid));
    let el = P.elbow + P.elbowAmp * c;
    let ab = -sgn * (P.armOut + 2 * c * P.r), tw = -sgn * (P.armTwist * (0.55 + 0.45 * c));
    const G = GEST[(g && g.kind) || 'count'] || GEST.count;
    if (raise > 0) {             // gesto de coach: el brazo deja de bracear y va a su pose
      const wob = (g.wob || 0);
      sh = lerp(sh, G[0] + wob * 5, raise); el = lerp(el, G[1] + wob * 7, raise); ab = lerp(ab, -sgn * G[2], raise); tw = lerp(tw, -sgn * G[3], raise);
    }
    local(LOC, JOINTS['uarm' + side][1], sh, ab, tw); mul(M[IDX.chest], LOC, M[IDX['uarm' + side]]);
    local(LOC, JOINTS['farm' + side][1], -el, 0, 0); mul(M[IDX['uarm' + side]], LOC, M[IDX['farm' + side]]);
    local(LOC, JOINTS['hand' + side][1], lerp(-6, G[4], raise), 0, lerp(0, -sgn * G[5], raise)); mul(M[IDX['farm' + side]], LOC, M[IDX['hand' + side]]);
  }
  // piernas: cadera (de la pelvis) → tobillo (de la banda), rodilla hacia delante
  const feet = out.feet || (out.feet = [[0, 0, 0, 0], [0, 0, 0, 0]]);
  for (let k = 0; k < 2; k++) {
    const sgn = k === 0 ? 1 : -1, side = k === 0 ? 'L' : 'R';
    const f = (ph + (k === 0 ? 0 : 0.5)) % 1;
    ankleAt(P, sgn, f, AK);
    const H = tp(M[IDX.pelvis], JOINTS['thigh' + side][1]);
    let A = [AK[0], AK[1], AK[2]];
    let d = sub(A, H); let dl = Math.hypot(d[0], d[1], d[2]);
    const lim = LMAX * 0.9985;
    if (dl > lim) { A = [H[0] + d[0] * lim / dl, H[1] + d[1] * lim / dl, H[2] + d[2] * lim / dl]; d = sub(A, H); dl = lim; }
    const dn = [d[0] / dl, d[1] / dl, d[2] / dl];
    const to = sgn * P.toeOut * D2R * 0.5, yw = pYaw * D2R * 0.35;
    const fw = [Math.sin(to - yw), -Math.cos(to - yw), 0];                  // hacia dónde mira la rodilla
    const n = norm(cross(fw, dn));                                          // eje de la rodilla (≈ +X)
    const p = cross(dn, n);                                                 // «delante» dentro del plano de la pierna
    const a = (L1 * L1 - L2 * L2 + dl * dl) / (2 * dl), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const K = [H[0] + dn[0] * a + p[0] * h, H[1] + dn[1] * a + p[1] * h, H[2] + dn[2] * a + p[2] * h];
    // muslo: su hueso local es (−sgn·KNEE_IN, 0, −0,425); se gira para que apunte de la cadera a la rodilla
    const g2 = norm(sub(H, K)), g1 = cross(g2, n);
    const e2 = [sgn * KNEE_IN / L1, 0, 0.425 / L1], e0 = [e2[2], 0, -e2[0]];   // marco local: e0 = Y × e2
    // R = [n g1 g2] · [e0 Y e2]ᵀ
    const X = [n[0] * e0[0] + g2[0] * e2[0], n[1] * e0[0] + g2[1] * e2[0], n[2] * e0[0] + g2[2] * e2[0]];
    const Z = [n[0] * e0[2] + g2[0] * e2[2], n[1] * e0[2] + g2[1] * e2[2], n[2] * e0[2] + g2[2] * e2[2]];
    basis(M[IDX['thigh' + side]], X, g1, Z, H);
    const s2 = norm(sub(K, A));
    basis(M[IDX['shin' + side]], n, cross(s2, n), s2, K);
    // pie: guiñada (puntera hacia fuera) y cabeceo
    const ca = Math.cos(AK[3] * D2R), sa = Math.sin(AK[3] * D2R), cz = Math.cos(to), sz = Math.sin(to);
    basis(M[IDX['foot' + side]], [cz, sz, 0], [-sz * ca, cz * ca, sa], [sz * sa, -cz * sa, ca], A);
    feet[k][0] = A[0]; feet[k][1] = A[1] - 0.05; feet[k][2] = Math.max(0, A[2] - 0.084); feet[k][3] = AK[4];
  }
  for (let i = 0; i < PARTS.length; i++) for (let j = 0; j < 16; j++) out[i * 16 + j] = M[i][j];
  return out;
}
