// RITMUP · LA CLASE COMO UNA PELÍCULA (1 ene 2027). Cada plano se escribe como en un rodaje: objetivo en mm, tamaño de plano, sitio de la cámara, diafragma, foco y cómo la lleva el operador.
// La distancia sale del objetivo y del tamaño (fotograma completo: 36 mm de alto en vertical, 24 en horizontal): un 135 se pone lejos y comprime la nave; un 24, cerca, y la abre.
// El montaje corta a golpe de música, nunca entre dos planos parecidos, no cruza el eje dentro de un tramo (se ve siempre el mismo lado) y respira con la clase: planos largos en suave, cortos en el sprint.
const ease = (u) => u * u * (3 - 2 * u), mix = (a, b, u) => a + (b - a) * u, G = 57.29578;
// mm · t: [ángulo de, a] en radianes alrededor de ella (0 = de frente, π = detrás) · y: altura de la cámara · h: metros que entran de alto a su distancia (encuadre) · c: altura de lo que se encuadra
// n: diafragma · m: pulso del operador (0 trípode, 1 cámara en mano) · k: clase de tamaño (G general, E entero, M medio, P primero, D detalle) · z: dónde encaja · fo: foco, [[u, 'cara' | 'pie' | 'mano' | 'logo' | 'fondo']…]
export const PLANOS = {
  // GENERALES: dónde estamos
  cMaestro:   { mm: 24, t: [0.62, 0.34], y: [3.7, 1.5], h: [6.4, 5.0], c: 1.35, n: 2.8, m: 0.1, k: 'G', z: 'suave' },           // grúa: baja desde las vigas hasta su altura
  cPasillo:   { mm: 35, t: [0.10, 0.03], y: [2.5, 1.9], h: [5.9, 4.6], c: 1.45, n: 2.8, m: 0.1, k: 'G', z: 'suave medio fuerte' },     // en el eje de la nave: los tubos en fuga
  cTechos:    { mm: 28, t: [3.75, 3.42], y: [3.3, 2.2], h: [5.0, 4.2], c: 1.15, n: 2.8, m: 0.1, k: 'G', z: 'suave' },            // desde detrás y arriba, hacia el portón
  // ENTEROS: corre
  cDolly:     { mm: 35, t: [1.95, 1.20], y: [0.95, 1.05], h: [3.1, 2.95], c: 0.92, n: 2.0, m: 0.15, k: 'E', z: 'suave medio fuerte' },     // travelín lateral: las columnas pasan por detrás
  cTres50:    { mm: 50, t: [0.86, 0.62], y: [1.25, 1.35], h: [3.05, 2.9], c: 0.92, n: 1.8, m: 0.25, k: 'E', z: 'suave medio fuerte' },
  cHeroe:     { mm: 28, t: [1.42, 1.20], y: [0.34, 0.46], h: [2.75, 2.60], c: 0.98, n: 2.0, m: 0.35, k: 'E', z: 'medio fuerte' },       // contrapicado: ella contra las vigas, sin la barra por delante
  cEspalda:   { mm: 35, t: [3.42, 2.96], y: [1.35, 1.5], h: [3.0, 2.7], c: 0.98, n: 2.0, m: 0.45, k: 'E', z: 'suave medio fuerte' },    // steadicam detrás
  cSuelo:     { mm: 35, t: [3.62, 3.34], y: [0.42, 0.55], h: [3.05, 2.85], c: 0.95, n: 2.0, m: 0.3, k: 'E', z: 'medio fuerte' },           // a ras de la banda, por detrás
  // MEDIOS: trabaja
  cMedio85:   { mm: 85, t: [0.30, 0.12], y: [1.50, 1.52], h: [1.75, 1.55], c: 1.36, n: 1.8, m: 0.25, k: 'M', z: 'suave medio fuerte' },  // de frente, con la nave comprimida detrás
  cHalo:      { mm: 105, t: [0.05, -0.05], y: [1.06, 1.08], h: [1.95, 1.70], c: 1.36, n: 2.0, m: 0.15, k: 'M', z: 'medio fuerte' },      // el ventilador, un disco de luz detrás de su cabeza
  cMedioLado: { mm: 65, t: [1.50, 1.22], y: [1.30, 1.36], h: [1.60, 1.50], c: 1.32, n: 1.8, m: 0.35, k: 'M', z: 'medio fuerte' },
  cHombro:    { mm: 50, t: [2.66, 2.50], y: [1.62, 1.66], h: [1.50, 1.35], c: 1.40, n: 1.8, m: 0.5, k: 'M', z: 'suave medio' },         // por detrás del hombro, lo que ella ve
  // PRIMEROS: siente
  cOjos:      { mm: 135, t: [0.46, 0.34], y: [1.60, 1.60], h: [0.74, 0.64], c: 1.585, n: 2.0, m: 0.3, k: 'P', z: 'suave medio fuerte' },
  cCara85:    { mm: 85, t: [0.66, 0.46], y: [1.54, 1.58], h: [0.98, 0.86], c: 1.555, n: 1.8, m: 0.45, k: 'P', z: 'suave medio fuerte' },
  cPerfil:    { mm: 100, t: [1.52, 1.34], y: [1.56, 1.58], h: [0.90, 0.80], c: 1.56, n: 2.0, m: 0.35, k: 'P', z: 'medio fuerte' },
  cNuca:      { mm: 85, t: [2.52, 2.28], y: [1.66, 1.70], h: [1.05, 0.95], c: 1.54, n: 1.8, m: 0.4, k: 'P', z: 'suave medio' },          // la coleta y la espalda a contraluz
  // DETALLES: insertos cortos
  cPisada:    { mm: 85, t: [1.34, 1.12], y: [0.26, 0.24], h: [1.05, 0.95], c: 0.34, n: 2.8, m: 0.25, k: 'D', fo: [[0, 'pie']], z: 'medio fuerte' },
  cPiernas:   { mm: 65, t: [2.50, 2.24], y: [0.30, 0.36], h: [1.10, 1.00], c: 0.30, n: 2.2, m: 0.35, k: 'D', fo: [[0, 'pie']], z: 'suave medio fuerte' },
  // MOMENTOS
  cTrasfoco:  { mm: 65, t: [0.10, 0.05], y: [1.36, 1.44], h: [1.95, 1.80], c: 1.26, n: 1.6, m: 0.1, k: 'M', fo: [[0, 'logo'], [0.34, 'logo'], [0.5, 'cara']], z: 'inicio' },      // del logo de la cinta a sus ojos
  cVertigo:   { mm: [85, 24], t: [0.42, 0.42], y: [1.35, 1.25], h: [2.25, 2.1], c: 1.20, n: 2.0, m: 0.1, k: 'E', z: 'golpe' },           // travelín compensado al entrar en el sprint: ella no cambia y la nave se abre detrás
  // HABLA: siempre de cuerpo entero
  vozcTres:   { mm: 40, t: [0.84, 0.66], y: [1.15, 1.25], h: [3.2, 3.1], c: 0.88, n: 2.2, m: 0.2, k: 'E', z: 'voz' },
  vozcLado:   { mm: 35, t: [1.26, 1.06], y: [1.05, 1.15], h: [3.15, 3.1], c: 0.88, n: 2.2, m: 0.2, k: 'E', z: 'voz' },
  vozcBaja:   { mm: 28, t: [0.92, 1.06], y: [0.45, 0.55], h: [3.2, 3.1], c: 0.90, n: 2.4, m: 0.25, k: 'E', z: 'voz' },
  vozcGrua:   { mm: 35, t: [0.58, 0.74], y: [2.5, 1.9], h: [3.3, 3.15], c: 0.88, n: 2.4, m: 0.1, k: 'E', z: 'voz' },
};
// segundos de cada plano según lo que se corre
const RITMO = { walk: [9, 12], warmup: [9, 12], jog: [7.5, 10], recovery: [8, 11], run: [5.6, 7.5], fast: [4.2, 5.6], sprint: [2.6, 3.6], cooldown: [9, 13] }, CARACTER = { walk: 'suave', warmup: 'suave', cooldown: 'suave', recovery: 'suave', jog: 'suave', run: 'medio', fast: 'fuerte', sprint: 'fuerte' };
const DUR = { D: 0.62, P: 0.85, M: 1, E: 1, G: 1.15 };
export function crear({ THREE, retrato, punto, sala, segs = [] }) {
  const ULT = ['sprint', 'fast', 'run'].map((z) => segs.map((q) => q.zone).lastIndexOf(z)).find((i) => i >= 0) ?? -1;      // el último esfuerzo: en sus 20 segundos finales, cortes cortos y ella siempre de cara
  const st = { lado: 1, seg: -1, ult: {}, n: 0, ultK: '', det: -9, atras: -9, s: 3, corte: true, an: null, golpe: false, voz: 0, rx: 0, ry: 0, tx: 0, ty: 0, hy: null }, v = new THREE.Vector3(), d = new THREE.Vector3(), rnd = (i) => { const x = Math.sin(i * 91.7 + 13.1) * 43758.5; return x - Math.floor(x); };
  const ruido = (t, k) => 0.5 * Math.sin(t * 0.83 + k * 1.7) + 0.3 * Math.sin(t * 1.91 + k * 4.1) + 0.14 * Math.sin(t * 4.37 + k * 2.3) + 0.06 * Math.sin(t * 9.1 + k);
  const planos = {};
  for (const [n, P] of Object.entries(PLANOS)) planos[n] = { cine: P, anim(u, o) { const e = P.z === 'golpe' ? ease(u) : mix(u, ease(u), 0.6), pt = retrato(), sen = pt ? 36 : 24, en = pt ? 1 : 0.70, h = mix(P.h[0], P.h[1], 0.5) * en, mm = Array.isArray(P.mm) ? 1 / mix(1 / P.mm[0], 1 / P.mm[1], e) : P.mm;
    const hu = mix(P.h[0], P.h[1], e) * en, th = mix(P.t[0], P.t[1], e) * st.lado, y = mix(P.y[0], P.y[1], e), lz = P.lz ?? (P.fo?.[0][1] === 'pie' ? -0.05 : 0), ly = P.c + (pt ? 0.072 * hu : 0.01); let R = hu * mm / sen, f = mm;
    o.p.set(Math.sin(th) * R, y, Math.cos(th) * R + lz); let q = 1; if (Math.abs(o.p.x) > sala.x) q = sala.x / Math.abs(o.p.x); if (o.p.z > sala.z) q = Math.min(q, sala.z / o.p.z); if (q < 1) { o.p.x *= q; o.p.z *= q; f *= q; }      // la pared manda: se acerca y abre el objetivo lo justo
    o.l.set(0, ly, lz); o.fov = 2 * Math.atan(sen / 2 / f) * G; o.sk = 0; o.mm = f; } };
  return { planos, st, es: (n) => !!PLANOS[n],
    // qué plano toca ahora (o null): lo pide quien lleva la clase cuando el que hay se está acabando
    monta(f, { nombre, quedan, rapido }) { const z = f.zone, seg = f.segIndex ?? 0, ttn = Number.isFinite(f.timeToNext) ? f.timeToNext : 99; let fuerza = null;
      if (seg !== st.seg) { const pri = st.seg < 0; st.seg = seg; if (!pri) { st.lado = -st.lado; fuerza = z === 'sprint' ? 'cVertigo' : (z === 'jog' || z === 'recovery') ? 'cCara85' : (z === 'walk' || z === 'warmup' || z === 'cooldown') ? 'cMaestro' : z === 'run' ? 'cTrasfoco' : 'cHeroe'; } }      // el eje solo se cruza al cambiar de tramo
      if (!fuerza && quedan > 0.25) return null; if (ttn < 5) return null; const ult = seg === ULT && ttn < 20, r = ult ? [1.9, 2.6] : RITMO[z] || RITMO.jog, ca = CARACTER[z] || 'medio'; let b = null, bp = -1e9, kA = PLANOS[nombre]?.k || (nombre ? '' : 'M'), tA = PLANOS[nombre]?.t[1] ?? 0;
      if (fuerza) b = fuerza; else for (const n in PLANOS) { const P = PLANOS[n]; if (!P.z.includes(ca) || (ult && Math.abs(P.t[0]) > 1.6)) continue; if (P.k === kA || n === nombre) continue; if (Math.abs(P.t[0] - tA) < 0.5 && Math.abs('GEMPD'.indexOf(P.k) - 'GEMPD'.indexOf(kA)) < 2) continue;      // ni el mismo tamaño ni casi el mismo sitio
        const frente = Math.abs(P.t[0]) < 1 ? 3.4 : P.t[0] > 2 && st.n - st.atras < 5 ? -8 : 0, hace = st.n - (st.ult[n] ?? -12), p = (hace < 4 ? -14 : hace < 6 ? -4 : 0) - (P.k === 'D' && st.n - st.det < 4 ? 9 : 0) + Math.min(hace, 18) * 0.62 + frente + (P.k === 'D' ? -0.9 : P.k === 'G' ? -3.2 : 0) + rnd(st.n * 7.3 + n.length * 3.1 + n.charCodeAt(2)) * 2.2 - (P.k === st.ultK ? 1.6 : 0); if (p > bp) { bp = p; b = n; } }
      if (!b) return null; const P = PLANOS[b], dur = P.z === 'golpe' ? 3.6 : P.z === 'inicio' ? 6 : mix(r[0], r[1], rnd(st.n + 0.37)) * DUR[P.k]; if (P.k === 'D') st.det = st.n; if (P.t[0] > 2) st.atras = st.n; st.ult[b] = st.n++; st.ultK = kA; return { n: b, dur: Math.min(dur, Math.max(1.6, ttn - 3.4)), ya: !!fuerza }; },
    voz() { const L = ['vozcTres', 'vozcLado', 'vozcGrua', 'vozcBaja']; return L[st.voz++ % L.length]; },
    corta() { st.corte = true; },
    // el operador y el ayudante de foco: se llama cada fotograma con la cámara ya puesta; devuelve el objetivo para el desenfoque
    rueda(f, dt, nombre, u, T, cam, v_) { const P = PLANOS[nombre], t = f.time, pt = retrato(), sen = pt ? 36 : 24, mm = sen / 2 / Math.tan(cam.fov / 2 / G), k = P ? P.m : 0.12, h = P ? P.h[1] : 2.1, a = f.reducedMotion ? 0 : k * h * (0.010 + 0.0011 * Math.min(v_, 16));
      if (P) { const c = punto('cara', v); if (c && h < 2) { const y = c.y; st.hy = st.hy == null || st.corte ? y : st.hy + (y - st.hy) * Math.min(1, dt * 2.2); if (P.k === 'P') T.lookAt.y += Math.max(-0.08, Math.min(0.08, st.hy - 1.585)); } T.position.x += a * ruido(t, 1) * 0.9; T.position.y += a * ruido(t, 2) * 0.7; T.lookAt.x += a * ruido(t + 7, 3); T.lookAt.y += a * ruido(t + 3, 4); }
      let foco = 'cara'; if (P?.fo) for (const [q, w] of P.fo) if (u >= q) foco = w; const p = punto(foco, v) || punto('cara', v); if (p) { cam.getWorldDirection(d); const s = Math.max(0.5, p.sub(cam.position).dot(d)); st.s = st.corte ? s : st.s + (s - st.s) * (1 - Math.exp(-dt * (P?.fo?.length > 1 ? 4.2 : 9))); } st.corte = false;
      return { lenF: mm, lenN: (P ? P.n : 2.8) * (pt ? 1 : 0.8), lenS: st.s, lenH: sen }; } };
}
