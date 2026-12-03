// RITMUP · costa-lab · coches de la avenida, hechos por código (sin modelos, sin texturas externas, sin azar).
//
//   createCarGeometries(THREE) → { hatch, sedan, suv, van }  cada uno { near, far, length, width, height }
//   carMaterial(THREE, opts)   → MeshStandardMaterial que sombrea por el atributo aPart
//   carShadowGeometry(THREE, car) / carShadowMaterial(THREE, opts) → mancha de contacto bajo el chasis
//   CAR_COLORS                 → paleta de calle española (repetidos = más frecuentes)
//
// Cómo está hecha la carrocería: una superficie continua S(z, fila) definida por curvas de diseño (perfil del techo,
// línea de cintura, borde del techo, planta) que se muestrea en una malla de «topología de cubo»: un LOFT a lo largo
// del coche (costado + techo) y dos tapas (morro y zaga) cosidas a su último anillo. Los extremos se redondean
// encogiendo la sección en cuarto de elipse y luego se curvan en planta (bow) y en perfil (rake). Los pasos de rueda
// se abren remuestreando las filas del costado por encima del arco, así los vértices siguen sobre la superficie lisa.
// Cristales, faros, pilotos, rejillas y matrícula son CELDAS de esa misma malla (nada superpuesto: no hay z-fighting).
//
// Ejes: origen en el suelo, centro del coche; el morro mira a −z; metros. El neumático baja 6 mm del suelo (aplastado).
//
// aPart = parte + fracción. Parte: 0 pintura · 1 cristal · 2 neumático · 3 llanta · 4 faro · 5 piloto · 6 plástico
// oscuro (zócalo, rejillas, forro del paso de rueda, bajos) · 7 matrícula/cromado. La fracción (0…0,25) lleva un dato
// suave por parte, sin gastar triángulos:
//   pintura   distancia (m × 0,5) a la junta de puerta/capó/goma de ventanilla más cercana → el sombreador la dibuja
//   faro/piloto  0 en el borde (carcasa ahumada) … 0,2 en el núcleo (cromado / tira de luz)
//   llanta    oscurecimiento del plato hundido tras los radios
//   plástico  oclusión (0,25 = hueco negro del paso de rueda)
//   matrícula altura dentro de la placa (0…0,09); 0,2 = cromado
//   neumático (solo LOD lejano) radio: la llanta se pinta en la tapa de la rueda
//
// LOD: `near` para 0–35 m; `far` de ahí en adelante (sin retrovisores, juntas ni matrícula; ruedas de 8 lados).
// Las ruedas no giran (van en la misma malla): a 8–15 m y con el coche pasando apenas se nota.

export const PART = { PAINT: 0, GLASS: 1, TIRE: 2, RIM: 3, HEAD: 4, TAIL: 5, PLASTIC: 6, PLATE: 7 };

/** Paleta de calle española: mucho blanco, gris, negro y plata; algún rojo y azul. Hex sRGB. */
export const CAR_COLORS = [
  0xeef0f0, 0xeef0f0, 0xe9ebec, 0xf2f1ec, // blancos
  0x8d9296, 0x6f7479, 0x5a5f64, 0x9a9fa3, // grises
  0x1a1b1d, 0x121314, 0x24262a, // negros
  0xb9bdc1, 0xc6c9cc, 0xaab0b5, // platas
  0x3d4347, // antracita
  0x8f1a1c, 0xa82226, // rojos
  0x1e3a66, 0x2b4d7c, 0x16263f, // azules
  0x6e6a5f, // beis grisáceo
];

const D2R = Math.PI / 180;
// cosenos de los ángulos (30°, 60°) de las columnas del paso de rueda; el resto del arco se afina con puntos intermedios
const CA = [Math.cos(30 * D2R), Math.cos(60 * D2R)];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/**
 * Polilínea con esquinas redondeadas, como función y(z). Puntos [z, y, r]: r = media anchura en z del redondeo
 * (bézier cuadrática con el vértice de control; al estar los tres controles equiespaciados en z, z(s) es lineal).
 */
function curve(pts) {
  const n = pts.length;
  const R = pts.map((p, i) => (i === 0 || i === n - 1 ? 0 : Math.min(p[2] ?? 0.1, 0.5 * (p[0] - pts[i - 1][0]), 0.5 * (pts[i + 1][0] - p[0]))));
  return (z) => {
    if (z <= pts[0][0]) return pts[0][1];
    if (z >= pts[n - 1][0]) return pts[n - 1][1];
    for (let i = 1; i < n - 1; i++) {
      const r = R[i];
      if (r > 0 && Math.abs(z - pts[i][0]) < r) {
        const s = (z - pts[i][0] + r) / (2 * r);
        const [za, ya] = pts[i - 1]; const [zb, yb] = pts[i]; const [zc, yc2] = pts[i + 1];
        const y0 = yb + (ya - yb) * (r / (zb - za));
        const y2 = yb + (yc2 - yb) * (r / (zc - zb));
        return (1 - s) * (1 - s) * y0 + 2 * s * (1 - s) * yb + s * s * y2;
      }
    }
    let i = 0;
    while (z > pts[i + 1][0]) i++;
    const t = (z - pts[i][0]) / (pts[i + 1][0] - pts[i][0]);
    return pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t;
  };
}

// ───────────────────────── acumulador de triángulos ─────────────────────────
function makeBuilder() {
  const tris = [];
  /** a, b, c: [x, y, z]; fr: fracción de aPart (número o [fa, fb, fc]); hint(centro) → vector hacia fuera (orienta). */
  function tri(a, b, c, part, sg, fr = 0, hint = null) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const a2 = nx * nx + ny * ny + nz * nz; // (2·área)²
    const wx = c[0] - b[0], wy = c[1] - b[1], wz = c[2] - b[2];
    const e2 = Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, wx * wx + wy * wy + wz * wz);
    if (a2 < 1e-14 || a2 < e2 * 9e-8) return; // altura mínima < 0,3 mm: astilla, fuera
    const f = typeof fr === 'number' ? [fr, fr, fr] : fr;
    if (hint) {
      const h = hint([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3]);
      if (nx * h[0] + ny * h[1] + nz * h[2] < 0) { tris.push({ p: [a, c, b], f: [f[0], f[2], f[1]], part, sg }); return; }
    }
    tris.push({ p: [a, b, c], f, part, sg });
  }
  /** Cuadrilátero a-b-c-d en sentido antihorario visto desde fuera. flip: diagonal b-d en vez de a-c. */
  function quad(a, b, c, d, part, sg, fr = 0, hint = null, flip = false, part2 = null, fr2 = null) {
    const f = typeof fr === 'number' ? [fr, fr, fr, fr] : fr;
    const g = fr2 == null ? f : (typeof fr2 === 'number' ? [fr2, fr2, fr2, fr2] : fr2);
    const p2 = part2 == null ? part : part2;
    if (flip) {
      tri(a, b, d, part, sg, [f[0], f[1], f[3]], hint);
      tri(b, c, d, p2, sg, [g[1], g[2], g[3]], hint);
    } else {
      tri(a, b, c, part, sg, [f[0], f[1], f[2]], hint);
      tri(a, c, d, p2, sg, [g[0], g[2], g[3]], hint);
    }
  }
  return { tris, tri, quad };
}

/** Espejo en x, normales suaves por grupo (ponderadas por ángulo) y BufferGeometry indexada. */
function finish(THREE, tris, zShift) {
  const all = [];
  for (const t of tris) {
    all.push(t);
    const m = (p) => [-p[0], p[1], p[2]];
    all.push({ p: [m(t.p[0]), m(t.p[2]), m(t.p[1])], f: [t.f[0], t.f[2], t.f[1]], part: t.part, sg: t.sg });
  }
  const q = (v) => Math.round(v * 20000);
  const pk = (p, sg) => `${q(p[0])},${q(p[1])},${q(p[2])}|${sg}`;
  const acc = new Map();
  for (const t of all) {
    const [a, b, c] = t.p;
    const e = [[b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - b[0], c[1] - b[1], c[2] - b[2]], [a[0] - c[0], a[1] - c[1], a[2] - c[2]]];
    let nx = e[0][1] * -e[2][2] - e[0][2] * -e[2][1];
    let ny = e[0][2] * -e[2][0] - e[0][0] * -e[2][2];
    let nz = e[0][0] * -e[2][1] - e[0][1] * -e[2][0];
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    t.n = [nx, ny, nz];
    const len = e.map((v) => Math.hypot(v[0], v[1], v[2]) || 1e-9);
    for (let i = 0; i < 3; i++) {
      const u = e[i], w = e[(i + 2) % 3]; // arista que sale e (invertida) la que llega
      const cos = clamp(-(u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / (len[i] * len[(i + 2) % 3]), -1, 1);
      const ang = Math.acos(cos);
      const k = pk(t.p[i], t.sg);
      let s = acc.get(k);
      if (!s) { s = [0, 0, 0]; acc.set(k, s); }
      s[0] += nx * ang; s[1] += ny * ang; s[2] += nz * ang;
    }
  }
  const pos = [], nor = [], part = [], index = [];
  const vmap = new Map();
  for (const t of all) {
    for (let i = 0; i < 3; i++) {
      const p = t.p[i];
      const k0 = pk(p, t.sg);
      const k = `${k0}|${t.part}|${Math.round(t.f[i] * 4000)}`;
      let id = vmap.get(k);
      if (id === undefined) {
        id = pos.length / 3;
        vmap.set(k, id);
        const s = acc.get(k0);
        const l = Math.hypot(s[0], s[1], s[2]);
        const n = l > 1e-6 ? [s[0] / l, s[1] / l, s[2] / l] : t.n;
        pos.push(p[0], p[1], p[2] + zShift);
        nor.push(n[0], n[1], n[2]);
        part.push(t.part + clamp(t.f[i], 0, 0.3));
      }
      index.push(id);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  g.setIndex(index);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  g.userData.triangles = index.length / 3;
  g.userData.vertices = pos.length / 3;
  return g;
}

// grupos de suavizado
const SG = { BODY: 0, LINER: 1, WALL: 2, TIRE: 3, LIP: 4, DISH: 5, SPOKE: 6, BACK: 7, MIRROR: 8, MGLASS: 9, CLAD: 10, HUB: 11 };

// ───────────────────────── carrocería ─────────────────────────
function buildCar(THREE, S, near) {
  const B = makeBuilder();
  const { PAINT, GLASS, HEAD, TAIL, PLASTIC, PLATE } = PART;
  const L = S.L;
  const cv = {};
  for (const k of ['bot', 'belt', 'edge', 'top', 'wmax', 'tumble', 'ktop']) cv[k] = curve(S[k]);
  const Rw = S.wheel.r;
  const yc = Rw - 0.006; // el neumático se aplasta un poco contra el suelo
  const Ra = S.arch;
  const F = S.front, Rr = S.rear;
  const wRefF = cv.wmax(0), wRefR = cv.wmax(L);
  const rT = S.rT ?? 0.05;
  const PIV = 0.88; // fila del costado donde va la línea de carácter

  function flare(z, y) {
    let o = 0;
    for (const zc of [S.axF, S.axR]) {
      const d = y >= yc ? Math.hypot(z - zc, y - yc) - Ra : Math.abs(z - zc) - Ra;
      if (d < S.flareD) { const t = 1 - Math.max(d, 0) / S.flareD; o += S.flare * t * t; }
    }
    return o;
  }

  function sec(z) {
    const zz = clamp(z, 0, L);
    const yBot = cv.bot(zz), yTop = cv.top(zz);
    const yEdge = Math.min(cv.edge(zz), yTop - 0.012);
    const yBelt = Math.min(cv.belt(zz), yEdge - 0.02);
    const ySill = yBot + rT;
    const wMax = cv.wmax(zz), wSill = wMax - S.sillIn, wBelt = wMax - S.beltIn;
    const yW = ySill + (yBelt - ySill) * S.waist;
    const wEdge = Math.max(0.3, wBelt - cv.tumble(zz) * (yEdge - yBelt));
    const dx = wEdge - wBelt, dy = yEdge - yBelt, len = Math.hypot(dx, dy);
    const r = Math.min(S.rE, 0.48 * len);
    const g1 = [wEdge - (dx / len) * r, yEdge - (dy / len) * r];
    const xr = wEdge - Math.min(S.rE * 1.4, 0.35 * wEdge);
    const roofY = (x) => yEdge + (yTop - yEdge) * (1 - (x / wEdge) ** 2);
    // encogido de los extremos (cuarto de elipse)
    let eF = 0, eR = 0;
    if (zz < F.Rz) { const u = (F.Rz - zz) / F.Rz; eF = 1 - Math.sqrt(Math.max(0, 1 - u * u)); }
    if (zz > L - Rr.Rz) { const u = (zz - (L - Rr.Rz)) / Rr.Rz; eR = 1 - Math.sqrt(Math.max(0, 1 - u * u)); }
    const sx = 1 - (eF * F.Rx + eR * Rr.Rx) / wMax;
    const yb = yBot + eF * F.Rb + eR * Rr.Rb;
    const yt = yTop - eF * F.Rt - eR * Rr.Rt;
    const fit = (x, y) => [x * sx, yb + ((y - yBot) / (yTop - yBot)) * (yt - yb)];
    return { z: zz, yBot, yTop, yEdge, yBelt, ySill, wMax, wSill, wBelt, yW, wEdge, g1, xr, roofY, fit };
  }

  function sideX(s, y) {
    const x = y < s.yW
      ? s.wMax - (s.wMax - s.wSill) * ((s.yW - y) / (s.yW - s.ySill)) ** S.pLow
      : s.wMax - (s.wMax - s.wBelt) * ((y - s.yW) / (s.yBelt - s.yW)) ** S.pUp;
    // línea de carácter: un nervio suave a la altura de las manillas, entre los pasos de rueda
    const fa = (y - s.ySill) / (s.yBelt - s.ySill);
    const ridge = S.crease * Math.max(0, 1 - Math.abs(fa - PIV) / 0.12) * sstep(S.axF - Ra, S.zCowl, s.z) * (1 - sstep(S.axR, S.axR + Ra, s.z));
    return x + flare(s.z, y) + ridge;
  }

  /** Punto de la sección (antes de curvar los extremos): [x, y, pesoTecho]. yA = altura del arco del paso de rueda. */
  function xy(s, row, yA) {
    let x, y, wt = 0;
    if (row.kind === 'tuck' && yA == null) {
      const a = row.a * D2R;
      x = s.wSill - rT * (1 - Math.cos(a)) + flare(s.z, s.ySill);
      y = s.ySill - rT * Math.sin(a);
    } else if (row.kind === 'tuck' || row.kind === 'side') {
      // sobre un paso de rueda las filas se aprietan entre el arco y la fila del nervio (PIV), que no se mueve
      const f = row.kind === 'tuck' ? 0 : row.f;
      const fp = near ? PIV : 1;
      const yp = s.ySill + fp * (s.yBelt - s.ySill);
      y = yA == null || f >= fp ? s.ySill + f * (s.yBelt - s.ySill) : yA + (f / fp) * (yp - yA);
      x = sideX(s, y);
    } else if (row.kind === 'rail') {
      const t = row.s;
      const x2 = s.xr, y2 = s.roofY(s.xr);
      x = (1 - t) * (1 - t) * s.g1[0] + 2 * t * (1 - t) * s.wEdge + t * t * x2;
      y = (1 - t) * (1 - t) * s.g1[1] + 2 * t * (1 - t) * s.yEdge + t * t * y2;
      wt = clamp(1 - (x / s.wEdge) ** 2, 0, 1);
    } else {
      x = row.u * s.xr;
      y = s.roofY(x);
      wt = clamp(1 - (x / s.wEdge) ** 2, 0, 1);
    }
    const p = s.fit(x, y);
    return [p[0], p[1], wt];
  }

  function warp(x, y, z, wt) {
    const ff = 1 - sstep(F.f0, F.f1, z);
    const fr = sstep(L - Rr.f1, L - Rr.f0, z);
    let zz = z;
    if (ff > 0) zz += ff * (F.bow * (Math.abs(x) / wRefF) ** F.p + F.rake(y));
    if (fr > 0) zz -= fr * (Rr.bow * (Math.abs(x) / wRefR) ** Rr.p + Rr.rake(y));
    zz -= cv.ktop(clamp(z, 0, L)) * wt;
    return [x, y, zz];
  }

  // ── filas (media sección, de abajo al centro del techo) ──
  const rows = near ? [
    { kind: 'tuck', a: 90, band: 'skirt' },
    { kind: 'tuck', a: 45, band: 'skirt' },
    { kind: 'side', f: 0, band: 'side' },
    { kind: 'side', f: 0.22, band: 'side' },
    { kind: 'side', f: 0.45, band: 'side' },
    { kind: 'side', f: 0.68, band: 'side' },
    { kind: 'side', f: 0.88, band: 'side' },
    { kind: 'side', f: 1, band: 'glass' },
    { kind: 'rail', s: 0, band: 'rail' },
    { kind: 'rail', s: 0.5, band: 'rail', corner: true },
    { kind: 'rail', s: 1, band: 'top' },
    { kind: 'roof', u: 0.68, band: 'top' },
    { kind: 'roof', u: 0.42, band: 'top' },
    { kind: 'roof', u: 0 },
  ] : [
    { kind: 'tuck', a: 90, band: 'side' },
    { kind: 'side', f: 0.5, band: 'side' },
    { kind: 'side', f: 1, band: 'glass' },
    { kind: 'rail', s: 0.5, band: 'top', corner: true },
    { kind: 'roof', u: 0.5, band: 'top' },
    { kind: 'roof', u: 0 },
  ];
  const NR = rows.length;
  const fOf = (r) => (r.kind === 'side' ? r.f : r.kind === 'tuck' ? 0 : 1);
  const uOf = (r) => (r.kind === 'rail' ? (r.s >= 1 ? 1 : 1.05) : r.kind === 'roof' ? r.u : 1.1);
  for (let k = 0; k < NR - 1; k++) { rows[k].fm = (fOf(rows[k]) + fOf(rows[k + 1])) / 2; rows[k].um = (uOf(rows[k]) + uOf(rows[k + 1])) / 2; }
  const KC = rows.findIndex((r) => r.corner);
  const K_SILL = rows.findIndex((r) => r.kind === 'side');
  const K_BELT = rows.findIndex((r) => r.kind === 'side' && r.f === 1);

  // ── estaciones (columnas) ──
  let st = [];
  const FIL = near ? [90, 65, 40, 18, 0] : [90, 40, 0];
  for (const th of FIL) {
    st.push({ z: F.Rz * (1 - Math.sin(th * D2R)) });
    st.push({ z: L - Rr.Rz * (1 - Math.sin(th * D2R)) });
  }
  for (const zc of [S.axF, S.axR]) {
    for (const c of (near ? [-1, -CA[0], -CA[1], 0, CA[1], CA[0], 1] : [-1, -CA[0], CA[0], 1])) st.push({ z: zc + c * Ra });
  }
  for (const z of (near ? S.cols : S.colsFar)) st.push({ z });
  st.sort((a, b) => a.z - b.z);
  for (let i = st.length - 2; i >= 0; i--) if (st[i + 1].z - st[i].z < 0.004) st.splice(i + 1, 1);
  // toda estación que caiga dentro de un paso de rueda se abre por el arco
  for (const s of st) {
    for (const zc of [S.axF, S.axR]) {
      const dz = s.z - zc;
      if (Math.abs(dz) > Ra + 1e-6) continue;
      s.arch = zc;
      if (Math.abs(dz) < Ra - 1e-6) s.yA = near ? yc + Math.sqrt(Ra * Ra - dz * dz) : yc + Ra * 0.97;
    }
  }
  const NC = st.length;
  const colOf = (z) => { let b = 0; for (let i = 1; i < NC; i++) if (Math.abs(st[i].z - z) < Math.abs(st[b].z - z)) b = i; return b; };

  // ── vértices del loft ──
  const V = st.map((s) => { const sc = sec(s.z); return rows.map((r) => { const p = xy(sc, r, s.yA); return { p: warp(p[0], p[1], s.z, p[2]), d: 9 }; }); });

  // ── tapas (parche de Coons dentro del último anillo) ──
  function faceGrid(front) {
    const z0 = front ? 0 : L;
    const sc = sec(z0);
    const ring = rows.map((r) => xy(sc, r, null));
    const s0 = ring[0], sk = ring[KC];
    const G = [];
    for (let k = 0; k <= KC; k++) {
      G[k] = [];
      for (let j = KC; j < NR; j++) {
        const x = ring[j][0] * (ring[k][0] / sk[0]);
        const y = s0[1] + (ring[k][1] - s0[1]) * ((ring[j][1] - s0[1]) / (sk[1] - s0[1]));
        G[k][j - KC] = { p: warp(x, y, z0, 0), d: 9 };
      }
    }
    return G;
  }
  const GF = faceGrid(true), GR = faceGrid(false);
  // el borde de cada tapa ES el último anillo del loft: mismos objetos (misma distancia a las juntas)
  for (let k = 0; k <= KC; k++) { GF[k][0] = V[0][k]; GR[k][0] = V[NC - 1][k]; }
  for (let j = KC; j < NR; j++) { GF[KC][j - KC] = V[0][j]; GR[KC][j - KC] = V[NC - 1][j]; }

  // ── juntas de puertas/capó: distancia de cada vértice a la junta más cercana ──
  if (near && S.lines) {
    const segs = [];
    const addPoly = (pts) => { for (let i = 0; i + 1 < pts.length; i++) segs.push([pts[i], pts[i + 1]]); };
    // gomas de las ventanillas: bajo el cristal (cintura) y sobre él (borde del techo)
    const zg1 = S.glassTaper ? S.glassTaper[1] : S.glass[1];
    const auto = S.glassLines === false ? [] : [{ k: K_BELT, z0: S.glass[0], z1: S.glass[1] }, { k: K_BELT + 1, z0: S.glass[0], z1: zg1 }];
    for (const ln of [...S.lines, ...auto]) {
      if (ln.z != null) { const i = colOf(ln.z); const pts = []; for (let k = ln.k0; k <= ln.k1; k++) pts.push(V[i][k].p); addPoly(pts); }
      else if (ln.k != null) { const i0 = colOf(ln.z0), i1 = colOf(ln.z1); const pts = []; for (let i = i0; i <= i1; i++) pts.push(V[i][ln.k].p); addPoly(pts); }
      else if (ln.face) { const G = ln.face === 'front' ? GF : GR; const pts = []; for (let k = ln.k0; k <= ln.k1; k++) pts.push(G[k][ln.j < 0 ? NR - 1 - KC + 1 + ln.j : ln.j].p); addPoly(pts); }
    }
    const dist = (p) => {
      let best = 9;
      for (const [a, b] of segs) {
        const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const l2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2] || 1e-9;
        const t = clamp(((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / l2, 0, 1);
        const d = Math.hypot(p[0] - a[0] - ab[0] * t, p[1] - a[1] - ab[1] * t, p[2] - a[2] - ab[2] * t);
        if (d < best) best = d;
      }
      return best;
    };
    for (const col of V) for (const v of col) v.d = dist(v.p);
    for (const G of [GF, GR]) for (const r of G) for (const v of r) v.d = dist(v.p);
  }
  const pf = (v) => Math.min(v.d, 0.5) * 0.5; // fracción de pintura
  // filas interiores de faro/piloto (con celda de faro por encima y por debajo): ahí va el «núcleo» brillante
  const lampRow = (k, lo, hi) => k > 0 && k < NR - 1 && rows[k].band === 'side' && rows[k - 1].band === 'side' && rows[k].fm > lo && rows[k].fm < hi && rows[k - 1].fm > lo && rows[k - 1].fm < hi;
  for (let k = 0; k < NR; k++) { rows[k].headCore = lampRow(k, S.headF, 2); rows[k].tailCore = lampRow(k, S.tailF[0], S.tailF[1]); }
  const fracs = (part, vs, row, ks) => {
    if (part === PAINT) return vs.map(pf);
    if (part === PLATE) return row;
    if (part === HEAD) return near ? ks.map((k) => (rows[k].headCore ? 0.2 : 0)) : 0.1;
    if (part === TAIL) return near ? ks.map((k) => (rows[k].tailCore ? 0.2 : 0)) : 0.1;
    return 0;
  };

  // ── partes del loft ──
  // faros y pilotos: envuelven la esquina y acaban en cuña sobre la aleta (límites = estaciones)
  const nf = FIL.length;
  const HZ = near ? [st[nf - 2].z + 0.004, st[nf - 1].z + 0.004, st[nf].z + 0.004] : [st[nf - 1].z + 0.004, st[nf - 1].z + 0.004];
  const TZ = near ? [st[NC - nf + 1].z - 0.004, st[NC - nf].z - 0.004, st[NC - nf - 1].z - 0.004] : [st[NC - nf].z - 0.004, st[NC - nf].z - 0.004];
  function partLoft(z, row) {
    const b = row.band;
    if (b === 'skirt') return { part: PLASTIC };
    if (b === 'side') {
      const fm = row.fm;
      if (fm > S.headF) {
        const up = fm > S.headF2 ? 1 : 0;
        if (z < HZ[up]) return { part: HEAD };
        if (near && S.headTaper !== false && z < HZ[up + 1]) return { part: HEAD, part2: PAINT };
      }
      if (fm > S.tailF[0] && fm < S.tailF[1]) {
        const up = fm > S.tailF2 ? 1 : 0;
        if (z > TZ[up]) return { part: TAIL };
        if (near && S.tailTaper !== false && z > TZ[up + 1]) return { part: PAINT, part2: TAIL, flip: true };
      }
      if (fm < S.cladF) return { part: PLASTIC };
      if (fm < S.bumpF && (z < S.bumpZ || z > L - S.bumpZ)) return { part: PLASTIC };
      return { part: PAINT };
    }
    if (b === 'glass') {
      if (z > S.glass[0] && z < S.glass[1]) {
        if (z > S.zB[0] && z < S.zB[1]) return { part: PLASTIC };
        if (S.zC && z > S.zC[0] && z < S.zC[1]) return { part: PLASTIC };
        return { part: GLASS };
      }
      if (near && S.glassTaper && z > S.glassTaper[0] && z < S.glassTaper[1]) return { part: GLASS, part2: PAINT };
      return { part: PAINT };
    }
    if (b === 'top') {
      if (z > S.zCowl && z < S.zHead) return { part: GLASS };
      if (S.zBl && z > S.zRoofR && z < S.zBl) return { part: GLASS };
      return { part: PAINT };
    }
    return { part: PAINT };
  }

  // borde del paso de rueda afinado: entre dos columnas del arco se añaden puntos intermedios cada ~15° (sobre la
  // misma superficie) y, en las columnas de los extremos, la esquina donde la pata vertical se une al arco
  const archChain = new Map(); // i → cadena de vértices del borde entre las columnas i e i+1
  const rowS0 = rows[K_SILL];
  if (near) {
    for (let i = 0; i < NC - 1; i++) {
      const s0 = st[i], s1 = st[i + 1];
      if (s0.arch == null || s0.arch !== s1.arch) continue;
      const zc = s0.arch;
      const ang = (s) => Math.acos(clamp((s.z - zc) / Ra, -1, 1));
      const a0 = ang(s0), a1 = ang(s1);
      const mk = (al) => { const zm = zc + Ra * Math.cos(al), ym = yc + Ra * Math.sin(al); const p = xy(sec(zm), rowS0, ym); return { p: warp(p[0], p[1], zm, 0), d: 9 }; };
      const chain = [s0.yA == null ? mk(Math.PI) : V[i][K_SILL]];
      const n = Math.max(1, Math.round((a0 - a1) / (15 * D2R)));
      for (let q = 1; q < n; q++) chain.push(mk(a0 + (a1 - a0) * (q / n)));
      chain.push(s1.yA == null ? mk(0) : V[i + 1][K_SILL]);
      archChain.set(i, chain);
    }
  }
  // donde dos juntas hacen esquina, la diagonal de la celda sale de la esquina: así ningún triángulo tiene sus
  // tres vértices sobre una junta (se pintaría entero)
  const cornerFlip = (o, vs) => {
    if (o.part !== PAINT || o.part2 != null) return false;
    const z = vs.map((v) => v.d < 1e-6);
    return (z[0] && z[1] && z[2]) || (z[0] && z[2] && z[3]);
  };
  for (let i = 0; i < NC - 1; i++) {
    const zm = (st[i].z + st[i + 1].z) / 2;
    for (let k = 0; k < NR - 1; k++) {
      const a = V[i][k], b = V[i + 1][k], c = V[i + 1][k + 1], d = V[i][k + 1];
      const o = partLoft(zm, rows[k]);
      const vs = [a, d, c, b];
      const prow = [0, 0.09, 0.09, 0];
      if (k < K_SILL && (st[i].yA == null) !== (st[i + 1].yA == null)) continue; // el faldón no cruza la pata del arco
      if (k === K_SILL && archChain.has(i)) {
        const ch = archChain.get(i);
        for (const m of ch) if (m.d === 9) m.d = Math.min(a.d, b.d);
        const h = Math.floor(ch.length / 2);
        const T = (p, q2, r) => B.tri(p.p, q2.p, r.p, o.part, SG.BODY, fracs(o.part, [p, q2, r], 0, [k, k, k]));
        for (let n = 0; n + 1 < ch.length; n++) T(ch[n + 1], ch[n], n + 1 <= h ? d : c);
        T(ch[h], d, c);
        continue;
      }
      const ks = [k, k + 1, k + 1, k];
      B.quad(a.p, d.p, c.p, b.p, o.part, SG.BODY, fracs(o.part, vs, prow, ks), null, o.flip ?? cornerFlip(o, vs), o.part2 ?? null, o.part2 != null ? fracs(o.part2, vs, prow, ks) : null);
    }
  }

  // ── partes de las tapas ──
  function emitFace(G, front) {
    const partOf = front ? F.part : Rr.part;
    for (let k = 0; k < KC; k++) {
      for (let j = 0; j < NR - 1 - KC; j++) {
        const a = G[k][j], b = G[k][j + 1], c = G[k + 1][j + 1], d = G[k + 1][j];
        const part = partOf(rows[k], rows[KC + j].um, near);
        const prow = [0, 0, 0.09, 0.09];
        if (front) B.quad(a.p, b.p, c.p, d.p, part, SG.BODY, fracs(part, [a, b, c, d], prow, [k, k, k + 1, k + 1]), null, cornerFlip({ part }, [a, b, c, d]));
        else B.quad(a.p, d.p, c.p, b.p, part, SG.BODY, fracs(part, [a, d, c, b], [0, 0.09, 0.09, 0], [k, k + 1, k + 1, k]), null, cornerFlip({ part }, [a, d, c, b]));
      }
    }
  }
  emitFace(GF, true);
  emitFace(GR, false);

  // ── pasos de rueda: forro hacia dentro y pared del fondo; ruedas ──
  const tireOut = (zc) => cv.wmax(zc) + S.flare - S.wheel.inset;
  for (const zc of [S.axF, S.axR]) {
    const idx = [];
    for (let i = 0; i < NC; i++) if (st[i].arch === zc) idx.push(i);
    const xIn = tireOut(zc) - S.wheel.w - 0.02;
    const toAxle = (c) => [0, yc - c[1], zc - c[2]];
    if (near) {
      // borde del arco: vértices de la fila del estribo + puntos medios
      const rim = [];
      idx.forEach((i, n) => {
        if (n === 0) rim.push(V[i][K_SILL].p);
        const ch = archChain.get(i);
        if (ch) for (let q = (ch[0] === V[i][K_SILL] ? 1 : 0); q < ch.length; q++) rim.push(ch[q].p);
        if (n === idx.length - 1 && rim[rim.length - 1] !== V[i][K_SILL].p) rim.push(V[i][K_SILL].p);
      });
      for (let n = 0; n + 1 < rim.length; n++) {
        const a = rim[n], b = rim[n + 1];
        B.quad(a, b, [xIn, b[1], b[2]], [xIn, a[1], a[2]], PLASTIC, SG.LINER, [0.1, 0.1, 0.25, 0.25], toAxle);
      }
      if (S.clad) { // aro de plástico alrededor del paso (SUV), pegado a la chapa
        const off = 0.006, wd = S.clad;
        const ring = rim.map((p, n) => {
          const dzc = p[2] - zc, dyc = p[1] - yc;
          let z1, y1;
          if (dyc > 1e-4) { const r = Math.hypot(dzc, dyc); z1 = zc + dzc * (r + wd) / r; y1 = yc + dyc * (r + wd) / r; } else { z1 = p[2] + Math.sign(dzc) * wd; y1 = p[1]; }
          const s1 = sec(z1);
          const xb = sideX(s1, Math.max(y1, s1.ySill)) + off;
          return [[p[0] + off, p[1], p[2]], [xb, y1, z1]];
        });
        for (let n = 0; n + 1 < ring.length; n++) B.quad(ring[n][0], ring[n + 1][0], ring[n + 1][1], ring[n][1], PLASTIC, SG.CLAD, 0, () => [1, 0, 0]);
      }
    }
    const sA = sec(zc);
    B.quad([xIn + 0.012, sA.yBot, zc - Ra - 0.02], [xIn + 0.012, sA.yBot, zc + Ra + 0.02], [xIn + 0.012, yc + Ra + 0.02, zc + Ra + 0.02], [xIn + 0.012, yc + Ra + 0.02, zc - Ra - 0.02], PLASTIC, SG.WALL, 0.25, () => [1, 0, 0]);
    wheel(B, S, near, tireOut(zc), yc, zc);
  }

  // ── bajos: una tapa oscura que cierra el casco por debajo (no se ve a través ni entra luz) ──
  {
    const yb = cv.bot(L / 2) + 0.03, xb = cv.wmax(L / 2) - 0.1;
    B.quad([0, yb, 0.3], [xb, yb, 0.3], [xb, yb, L - 0.25], [0, yb, L - 0.25], PLASTIC, SG.WALL, 0.25, () => [0, -1, 0]);
  }

  // ── retrovisores y manillas ──
  if (near) {
    mirror(B, S, sec, sideX);
    for (const hz of (S.handles || [])) {
      const y = sec(hz).yBelt - (S.handleDy ?? 0.085);
      const P = (z, yy) => { const sc = sec(z); const q = sc.fit(sideX(sc, yy), yy); return [q[0] + 0.004, q[1], z]; };
      B.quad(P(hz - 0.15, y - 0.009), P(hz, y - 0.009), P(hz, y + 0.009), P(hz - 0.15, y + 0.009), PLASTIC, SG.CLAD, 0.04, () => [1, 0, 0]);
    }
  }

  // caja y centrado
  let z0 = 1e9, z1 = -1e9, x1 = 0, y1 = 0;
  for (const t of B.tris) for (const p of t.p) { if (p[2] < z0) z0 = p[2]; if (p[2] > z1) z1 = p[2]; if (p[0] > x1 && t.sg !== SG.MIRROR && t.sg !== SG.MGLASS) x1 = p[0]; if (p[1] > y1) y1 = p[1]; }
  const g = finish(THREE, B.tris, -(z0 + z1) / 2);
  g.userData.dims = { length: z1 - z0, width: 2 * x1, height: y1 };
  g.userData.grid = { columns: NC, rows: NR };
  g.userData.wheels = { front: S.axF - (z0 + z1) / 2, rear: S.axR - (z0 + z1) / 2, radius: Rw, x: tireOut(S.axF) - S.wheel.w / 2 };
  return g;
}

// ───────────────────────── rueda ─────────────────────────
function wheel(B, S, near, xo, cy, cz) {
  const { TIRE, RIM, PLASTIC } = PART;
  const R = S.wheel.r, W = S.wheel.w, rim = S.wheel.rim;
  const N = near ? 16 : 8;
  const pt = (r, x, n, off = 0) => { const a = (2 * Math.PI * (n + off)) / N; return [x, cy + r * Math.cos(a), cz + r * Math.sin(a)]; };
  const outT = (c) => [c[0] - (xo - W / 2), (c[1] - cy) * 1.2, (c[2] - cz) * 1.2];
  const px = () => [1, 0, 0];
  const ring = (r0, x0, r1, x1, part, sg, fr, hint) => { for (let n = 0; n < N; n++) B.quad(pt(r0, x0, n), pt(r0, x0, n + 1), pt(r1, x1, n + 1), pt(r1, x1, n), part, sg, fr, hint); };
  if (!near) {
    ring(R, xo - W, R * 0.985, xo - 0.012, TIRE, SG.TIRE, 0, outT);
    const kf = 0.25; // fracción = 0,25·(1 − r/R): el sombreador pinta llanta donde r < rim
    const c = [xo, cy, cz];
    for (let n = 0; n < N; n++) B.tri(c, pt(R * 0.985, xo - 0.012, n), pt(R * 0.985, xo - 0.012, n + 1), TIRE, SG.LIP, [kf, kf * 0.015, kf * 0.015], px);
    return;
  }
  // neumático: banda, hombro y flanco (un solo grupo de suavizado: se ve redondo)
  ring(R, xo - W, R, xo - 0.04, TIRE, SG.TIRE, 0, outT);
  ring(R, xo - 0.04, R - 0.032, xo - 0.004, TIRE, SG.TIRE, 0, outT);
  ring(R - 0.032, xo - 0.004, rim + 0.004, xo - 0.014, TIRE, SG.TIRE, 0, outT);
  // cara interior (cierra el cilindro; solo se ve por debajo del coche)
  for (let n = 1; n < N / 2 - 1; n++) B.tri(pt(R, xo - W, 0), pt(R, xo - W, n * 2), pt(R, xo - W, n * 2 + 2), TIRE, SG.BACK, 0, () => [-1, 0, 0]);
  // llanta: labio, plato hundido oscuro, radios y buje
  const rl = rim - 0.018, xl = xo - 0.006;
  ring(rim + 0.004, xo - 0.014, rl, xl, RIM, SG.LIP, 0, px);
  const apex = [xo - 0.085, cy, cz];
  for (let n = 0; n < N; n++) B.tri(apex, pt(rl, xl, n), pt(rl, xl, n + 1), RIM, SG.DISH, [0.25, 0.14, 0.14], px);
  const NS = S.wheel.spokes ?? 5;
  const rh = rim * 0.3, xh = xo - 0.03;
  const pa = (r, x, deg) => { const a = deg * D2R; return [x, cy + r * Math.cos(a), cz + r * Math.sin(a)]; };
  const stepA = 360 / NS;
  for (let i = 0; i < NS; i++) {
    const a = i * stepA + 18;
    const h = S.wheel.spokeW ?? 9;
    B.quad(pa(rh, xh, a - stepA * 0.25), pa(rh, xh, a + stepA * 0.25), pa(rl - 0.001, xl + 0.002, a + h), pa(rl - 0.001, xl + 0.002, a - h), RIM, SG.SPOKE, 0, px);
    // tramo del buje entre radios
    B.tri(pa(rh, xh, a + stepA * 0.25), pa(rh, xh, a + stepA * 0.75), [xh + 0.004, cy, cz], RIM, SG.HUB, 0, px);
    B.tri(pa(rh, xh, a - stepA * 0.25), pa(rh, xh, a + stepA * 0.25), [xh + 0.004, cy, cz], RIM, SG.HUB, 0, px);
  }
}

// ───────────────────────── retrovisor ─────────────────────────
function mirror(B, S, sec, sideX) {
  const { PAINT, GLASS, PLASTIC } = PART;
  const z = S.zCowl + (S.mirrorDz ?? 0.11);
  const s = sec(z);
  const y = s.yBelt + (S.mirrorDy ?? 0.075);
  const x0 = s.wBelt - 0.035;
  const k = S.mirrorK ?? 1;
  const ry = 0.062 * k, rz = 0.085 * k;
  // secciones a lo largo de x: [x, escala, desplazamiento z]
  const secs = [[x0, 0.42, 0.02], [x0 + 0.07, 0.88, 0.0], [x0 + 0.15, 1.0, -0.005], [x0 + 0.2, 0.8, -0.01], [x0 + 0.225, 0.45, -0.014]];
  const NA = 8;
  const P = (sx, n) => {
    const a = ((n % NA) / NA) * Math.PI * 2 + Math.PI / NA;
    // +z = hacia atrás: se recorta para dejar plana la cara del espejo
    const dz = Math.min(Math.cos(a), 0.45) * rz * sx[1];
    const dy = Math.sin(a) * ry * sx[1];
    return [sx[0], y + dy, z + sx[2] + dz];
  };
  const c0 = [x0 + 0.1, y, z];
  const out = (c) => [c[0] - c0[0], c[1] - c0[1], c[2] - c0[2]];
  for (let i = 0; i + 1 < secs.length; i++) {
    for (let n = 0; n < NA; n++) {
      const a = P(secs[i], n), b = P(secs[i], n + 1), c = P(secs[i + 1], n + 1), d = P(secs[i + 1], n);
      const back = n === NA - 1; // entre 330° y 30°: la cara plana
      if (back) B.quad(a, b, c, d, i === 0 ? PLASTIC : GLASS, SG.MGLASS, 0, out);
      else B.quad(a, b, c, d, i === 0 ? PLASTIC : PAINT, SG.MIRROR, i === 0 ? 0 : 0.25, out);
    }
  }
  const last = secs[secs.length - 1];
  const tip = [last[0] + 0.012, y, z + last[2]];
  for (let n = 0; n < NA; n++) B.tri(P(last, n), P(last, n + 1), tip, PAINT, SG.MIRROR, 0.25, out);
}

// ───────────────────────── fichas de los cuatro coches ─────────────────────────
// Cotas con el morro en z = 0 y la zaga en z = L (luego se centra). Curvas [z, y, radio].
function specs() {
  const C30 = CA[0], C60 = CA[1]; // columnas del paso de rueda a 30° y 60°: ahí se apoyan los rasgos (base del parabrisas…)
  const base = {
    rT: 0.05, sillIn: 0.05, beltIn: 0.05, waist: 0.55, pLow: 2.0, pUp: 2.6, crease: 0.011, rE: 0.07, flare: 0.016, flareD: 0.13,
    headF: 0.7, headF2: 0.86, tailF: [0.66, 1.01], tailF2: 0.86, cladF: -1, bumpF: -1, bumpZ: 0,
  };
  const frontPart = (o) => (row, um, near) => {
    if (row.band === 'skirt') return PART.PLASTIC;
    if (row.band !== 'side') return PART.PAINT;
    const fm = row.fm;
    if (fm > o.head && um > 0.6) return PART.HEAD;
    if (fm > o.grille[0] && fm < o.grille[1] && um < 0.6) return PART.PLASTIC;
    if (near && fm > o.plate[0] && fm < o.plate[1] && um < 0.3) return PART.PLATE;
    if (fm < o.intake && um < (o.intakeU ?? 0.9)) return PART.PLASTIC;
    return PART.PAINT;
  };
  const rearPart = (o) => (row, um, near) => {
    if (row.band === 'skirt') return PART.PLASTIC;
    if (row.band === 'glass') return o.glass && um > 0.3 && um < 0.9 ? PART.GLASS : PART.PAINT;
    if (row.band !== 'side') return PART.PAINT;
    const fm = row.fm;
    if (fm > o.tail[0] && fm < o.tail[1] && um > (o.tailU ?? 0.6)) return PART.TAIL;
    if (near && fm > o.plate[0] && fm < o.plate[1] && um < 0.3) return PART.PLATE;
    if (fm < o.valance) return PART.PLASTIC;
    return PART.PAINT;
  };

  // ── utilitario de 5 puertas ──
  const hatch = (() => {
    const L = 4.05, axF = 0.83, axR = 3.38, Ra = 0.365;
    const zCowl = axF + C30 * Ra, zHead = 1.74, zRoofR = axR + C60 * Ra, zBl = L - 0.2;
    return {
      ...base, L, axF, axR, arch: Ra,
      wheel: { r: 0.315, w: 0.205, rim: 0.215, inset: 0.03 },
      bot: [[0, 0.25], [0.45, 0.19, 0.3], [3.65, 0.2, 0.3], [L, 0.3]],
      belt: [[0, 0.73], [0.5, 0.79, 0.3], [zCowl, 0.885, 0.3], [2.2, 0.92, 0.5], [3.3, 0.975, 0.3], [zBl, 0.965, 0.1], [L, 0.9]],
      edge: [[0, 0.765], [0.5, 0.825, 0.3], [zCowl, 0.92, 0.04], [zHead, 1.355, 0.2], [2.45, 1.395, 0.5], [zRoofR, 1.365, 0.1], [zBl, 1.0, 0.05], [L, 0.935]],
      top: [[0, 0.805], [0.5, 0.875, 0.3], [zCowl, 0.965, 0.04], [zHead, 1.41, 0.22], [2.45, 1.45, 0.5], [zRoofR, 1.42, 0.1], [zBl, 1.04, 0.05], [L, 0.97]],
      wmax: [[0, 0.82], [0.75, 0.86, 0.4], [2.2, 0.866, 1], [3.45, 0.858, 0.4], [L, 0.8]],
      tumble: [[0, 1.1], [0.95, 1.1, 0.1], [1.3, 0.4, 0.15], [3.2, 0.42, 0.2], [3.75, 0.9, 0.1], [L, 1.0]],
      ktop: [[0, 0], [0.4, 0, 0.1], [zCowl, 0.13, 0.2], [zHead, 0.06, 0.2], [2.5, 0, 0.3], [zRoofR, -0.02, 0.1], [zBl, -0.05, 0.05], [L, 0]],
      front: {
        Rz: 0.3, Rx: 0.2, Rt: 0.055, Rb: 0.05, bow: 0.14, p: 2.2, f0: 0.02, f1: axF - Ra - 0.02,
        rake: (y) => 0.1 * (y - 0.45) + (y < 0.4 ? 0.1 * ((0.4 - y) / 0.12) ** 2 : 0),
        part: frontPart({ head: 0.7, grille: [0.7, 0.9], plate: [0.45, 0.7], intake: 0.25, intakeU: 0.6 }),
      },
      rear: {
        Rz: 0.2, Rx: 0.14, Rt: 0.04, Rb: 0.05, bow: 0.08, p: 2.4, f0: 0.0, f1: L - axR - Ra - 0.02,
        rake: (y) => 0.16 * (y - 0.5) + (y < 0.42 ? 0.08 * ((0.42 - y) / 0.15) ** 2 : 0),
        part: rearPart({ tail: [0.66, 1.01], plate: [0.45, 0.7], valance: 0.25 }),
      },
      zCowl, zHead, zRoofR, zBl,
      glass: [zCowl, axR - C30 * Ra], glassTaper: [axR - C30 * Ra, axR - C60 * Ra], zB: [2.17, 2.24],
      cols: [axF + Ra + 0.06, zHead, 2.17, 2.24, 2.65, zBl],
      handles: [2.1, 2.95],
      colsFar: [zHead, zRoofR, zBl],
      lines: [
        { z: axF + Ra + 0.06, k0: 2, k1: 7 }, { z: 2.24, k0: 2, k1: 7 }, { z: axR - Ra, k0: 5, k1: 7 },
        { k: 8, z0: 0.3, z1: zCowl }, { z: zCowl, k0: 8, k1: 13 },
        { z: zBl, k0: 3, k1: 5 },
      ],
    };
  })();

  // ── berlina ──
  const sedan = (() => {
    const L = 4.62, axF = 0.9, axR = 3.64, Ra = 0.375;
    const zCowl = axF + C30 * Ra, zHead = 1.97, zRoofR = 3.2, zBl = axR + C30 * Ra;
    return {
      ...base, L, axF, axR, arch: Ra,
      wheel: { r: 0.325, w: 0.215, rim: 0.225, inset: 0.03 },
      bot: [[0, 0.25], [0.5, 0.18, 0.3], [4.1, 0.19, 0.3], [L, 0.31]],
      belt: [[0, 0.71], [0.5, 0.77, 0.3], [zCowl, 0.895, 0.3], [2.4, 0.93, 0.5], [3.5, 0.99, 0.3], [zBl, 1.0, 0.1], [L, 0.955]],
      edge: [[0, 0.745], [0.5, 0.805, 0.3], [zCowl, 0.93, 0.04], [zHead, 1.34, 0.22], [2.6, 1.385, 0.5], [zRoofR, 1.35, 0.2], [zBl, 1.035, 0.08], [L, 0.99]],
      top: [[0, 0.785], [0.5, 0.855, 0.3], [zCowl, 0.975, 0.04], [zHead, 1.4, 0.25], [2.6, 1.44, 0.5], [zRoofR, 1.405, 0.2], [zBl, 1.075, 0.08], [L, 1.03]],
      wmax: [[0, 0.84], [0.8, 0.885, 0.4], [2.4, 0.892, 1], [3.7, 0.882, 0.4], [L, 0.81]],
      tumble: [[0, 1.1], [1.0, 1.1, 0.1], [1.4, 0.42, 0.15], [3.2, 0.45, 0.2], [3.85, 1.0, 0.1], [L, 1.0]],
      ktop: [[0, 0], [0.4, 0, 0.1], [zCowl, 0.14, 0.2], [zHead, 0.07, 0.2], [2.6, 0, 0.3], [zRoofR, -0.05, 0.1], [zBl, -0.1, 0.05], [L, 0]],
      front: {
        Rz: 0.32, Rx: 0.2, Rt: 0.055, Rb: 0.05, bow: 0.16, p: 2.2, f0: 0.02, f1: axF - Ra - 0.02,
        rake: (y) => 0.12 * (y - 0.45) + (y < 0.4 ? 0.1 * ((0.4 - y) / 0.12) ** 2 : 0),
        part: frontPart({ head: 0.7, grille: [0.45, 0.9], plate: [0.2, 0.45], intake: 0.2, intakeU: 0.6 }),
      },
      rear: {
        Rz: 0.22, Rx: 0.15, Rt: 0.05, Rb: 0.05, bow: 0.1, p: 2.4, f0: 0.0, f1: 0.5,
        rake: (y) => 0.1 * (y - 0.6) + (y < 0.44 ? 0.1 * ((0.44 - y) / 0.15) ** 2 : 0),
        part: rearPart({ tail: [0.66, 1.01], plate: [0.45, 0.7], valance: 0.25 }),
      },
      zCowl, zHead, zRoofR, zBl,
      glass: [zCowl, axR - C30 * Ra], glassTaper: [axR - C30 * Ra, axR - C60 * Ra], zB: [2.44, 2.51],
      cols: [axF + Ra + 0.06, zHead, 2.44, 2.51, 2.85, zRoofR, 4.2],
      handles: [2.37, 3.2],
      colsFar: [zHead, zRoofR],
      lines: [
        { z: axF + Ra + 0.06, k0: 2, k1: 7 }, { z: 2.51, k0: 2, k1: 7 }, { z: axR - Ra, k0: 5, k1: 7 },
        { k: 8, z0: 0.32, z1: zCowl }, { z: zCowl, k0: 8, k1: 13 },
        { z: zBl, k0: 8, k1: 13 }, { k: 8, z0: zBl, z1: L - 0.22 },
      ],
    };
  })();

  // ── SUV compacto ──
  const suv = (() => {
    const L = 4.4, axF = 0.9, axR = 3.56, Ra = 0.405;
    const zCowl = axF + C30 * Ra, zHead = 1.86, zRoofR = axR + C30 * Ra, zBl = L - 0.22;
    return {
      ...base, L, axF, axR, arch: Ra, flare: 0.022, flareD: 0.15,
      wheel: { r: 0.352, w: 0.225, rim: 0.235, inset: 0.028 },
      bot: [[0, 0.33], [0.45, 0.25, 0.25], [3.95, 0.26, 0.25], [L, 0.38]],
      belt: [[0, 0.86], [0.5, 0.93, 0.3], [zCowl, 1.03, 0.3], [2.3, 1.06, 0.5], [3.5, 1.13, 0.3], [zBl, 1.14, 0.1], [L, 1.07]],
      edge: [[0, 0.9], [0.5, 0.97, 0.3], [zCowl, 1.07, 0.04], [zHead, 1.525, 0.2], [2.55, 1.565, 0.5], [zRoofR, 1.535, 0.1], [zBl, 1.175, 0.05], [L, 1.105]],
      top: [[0, 0.945], [0.5, 1.02, 0.3], [zCowl, 1.115, 0.04], [zHead, 1.58, 0.22], [2.55, 1.62, 0.5], [zRoofR, 1.59, 0.1], [zBl, 1.215, 0.05], [L, 1.14]],
      wmax: [[0, 0.86], [0.8, 0.905, 0.4], [2.3, 0.91, 1], [3.6, 0.9, 0.4], [L, 0.84]],
      tumble: [[0, 1.1], [1.0, 1.1, 0.1], [1.4, 0.38, 0.15], [3.4, 0.4, 0.2], [3.95, 0.9, 0.1], [L, 1.0]],
      ktop: [[0, 0], [0.4, 0, 0.1], [zCowl, 0.13, 0.2], [zHead, 0.06, 0.2], [2.5, 0, 0.3], [zRoofR, -0.02, 0.1], [zBl, -0.05, 0.05], [L, 0]],
      front: {
        Rz: 0.28, Rx: 0.19, Rt: 0.06, Rb: 0.06, bow: 0.13, p: 2.4, f0: 0.02, f1: axF - Ra - 0.02,
        rake: (y) => 0.07 * (y - 0.55) + (y < 0.52 ? 0.12 * ((0.52 - y) / 0.15) ** 2 : 0),
        part: frontPart({ head: 0.7, grille: [0.45, 0.9], plate: [0.2, 0.45], intake: 0.2, intakeU: 0.6 }),
      },
      rear: {
        Rz: 0.22, Rx: 0.14, Rt: 0.04, Rb: 0.06, bow: 0.08, p: 2.4, f0: 0.0, f1: L - axR - Ra - 0.02,
        rake: (y) => 0.14 * (y - 0.6) + (y < 0.55 ? 0.1 * ((0.55 - y) / 0.15) ** 2 : 0),
        part: rearPart({ tail: [0.66, 1.01], plate: [0.45, 0.7], valance: 0.45 }),
      },
      zCowl, zHead, zRoofR, zBl,
      glass: [zCowl, axR - C60 * Ra], glassTaper: [axR - C60 * Ra, axR], zB: [2.27, 2.34],
      cladF: 0.2, clad: 0.05,
      cols: [axF + Ra + 0.07, zHead, 2.27, 2.34, 2.75, zBl],
      handles: [2.2, 3.1],
      colsFar: [zHead, 2.3, zRoofR, zBl],
      lines: [
        { z: axF + Ra + 0.07, k0: 3, k1: 7 }, { z: 2.34, k0: 3, k1: 7 }, { z: axR - Ra, k0: 5, k1: 7 },
        { k: 8, z0: 0.28, z1: zCowl }, { z: zCowl, k0: 8, k1: 13 },
        { z: zBl, k0: 3, k1: 5 },
      ],
    };
  })();

  // ── furgoneta de reparto ──
  const van = (() => {
    const L = 4.98, axF = 0.95, axR = 4.05, Ra = 0.395;
    const zCowl = axF - C60 * Ra, zHead = 1.5, zB = 2.1;
    return {
      ...base, L, axF, axR, arch: Ra, beltIn: 0.03, sillIn: 0.03, flare: 0.012, rE: 0.085, waist: 0.45, crease: 0.006,
      wheel: { r: 0.335, w: 0.215, rim: 0.205, inset: 0.035, spokes: 6, spokeW: 14 },
      bot: [[0, 0.3], [0.45, 0.22, 0.25], [4.55, 0.23, 0.25], [L, 0.33]],
      belt: [[0, 0.93], [0.4, 1.0, 0.2], [zCowl, 1.1, 0.2], [1.6, 1.13, 0.4], [L, 1.13]],
      edge: [[0, 0.97], [0.4, 1.04, 0.2], [zCowl, 1.14, 0.04], [zHead, 1.845, 0.16], [2.2, 1.875, 0.4], [L, 1.865]],
      top: [[0, 1.01], [0.4, 1.09, 0.2], [zCowl, 1.2, 0.04], [zHead, 1.9, 0.18], [2.2, 1.94, 0.4], [L, 1.925]],
      wmax: [[0, 0.92], [0.7, 0.955, 0.35], [2.5, 0.96, 1], [L, 0.945]],
      tumble: [[0, 1.0], [0.55, 1.0, 0.1], [1.0, 0.16, 0.2], [L, 0.13]],
      ktop: [[0, 0], [0.3, 0, 0.1], [zCowl, 0.16, 0.2], [zHead, 0.07, 0.2], [2.3, 0, 0.3], [L, 0]],
      front: {
        Rz: 0.26, Rx: 0.2, Rt: 0.07, Rb: 0.05, bow: 0.1, p: 2.4, f0: 0.02, f1: axF - Ra - 0.02,
        rake: (y) => 0.1 * (y - 0.6) + (y < 0.5 ? 0.1 * ((0.5 - y) / 0.15) ** 2 : 0),
        part: frontPart({ head: 0.7, grille: [0.45, 0.9], plate: [0.2, 0.45], intake: 0.2, intakeU: 0.6 }),
      },
      rear: {
        Rz: 0.07, Rx: 0.06, Rt: 0.06, Rb: 0.04, bow: 0.03, p: 3, f0: 0.0, f1: 0.4,
        rake: (y) => 0.02 * (y - 0.6),
        part: rearPart({ tail: [0.45, 1.01], tailU: 0.9, plate: [0.45, 0.7], valance: 0.2, glass: true }),
      },
      zCowl, zHead, zRoofR: 9, zBl: 0,
      glass: [zCowl, zB], zB: [9, 9],
      tailF: [0.45, 1.01], tailF2: 2, tailTaper: false,
      bumpF: 0.2, bumpZ: 0.45,
      cols: [1.2, zHead, zB, 2.65, 3.2, 3.6, 4.7],
      handles: [2.03, 3.14], handleDy: 0.14, glassLines: false,
      colsFar: [zHead, zB],
      lines: [
        { z: zB, k0: 2, k1: 8 }, { z: 3.2, k0: 2, k1: 9 },
        { k: 7, z0: 3.2, z1: 4.7 }, { k: 8, z0: 0.26, z1: zCowl }, { z: zCowl, k0: 8, k1: 13 },
        { face: 'rear', j: -1, k0: 2, k1: 9 },
      ],
      mirrorK: 1.35, mirrorDy: 0.12, mirrorDz: 0.2,
    };
  })();

  return { hatch, sedan, suv, van };
}

/**
 * Geometrías de los cuatro coches. Cada entrada: { near, far, length, width, height, wheels }.
 * near ≤ ~3.000 triángulos; far ≤ ~450. Atributos: position, normal, aPart. Indexadas.
 */
export function createCarGeometries(THREE) {
  const sp = specs();
  const out = {};
  for (const name of Object.keys(sp)) {
    const near = buildCar(THREE, sp[name], true);
    const far = buildCar(THREE, sp[name], false);
    const d = near.userData.dims;
    out[name] = { near, far, length: d.length, width: d.width, height: d.height, wheels: near.userData.wheels };
  }
  return out;
}

// ───────────────────────── material ─────────────────────────
const CAR_VERT_PARS = /* glsl */`
attribute float aPart;
varying float vCarPart;
varying vec3 vCarPos;
`;
const CAR_FRAG_PARS = /* glsl */`
varying float vCarPart;
varying vec3 vCarPos;
uniform float uHead;
uniform float uTail;
uniform vec3 uHeadColor;
uniform vec3 uTailColor;
`;
// Tras <color_fragment>: diffuseColor ya lleva el color de la instancia (o material.color)
const CAR_FRAG_COLOR = /* glsl */`
  float carPart = floor(vCarPart + 0.5);
  float carFrac = vCarPart - carPart;
  float carRough = 0.5;
  float carMetal = 0.0;
  float carCoat = 0.0;
  float carOcc = 1.0;
  float carDir = 1.0;
  float carSpec = 1.0;
  float carSpecI = 1.0;
  vec3 carEmis = vec3(0.0);
  if (carPart < 0.5) {
    // pintura: los grises/negros/platas son metalizados; el blanco y los colores vivos, lisos. Barniz aparte.
    vec3 pc = diffuseColor.rgb;
    float lum = dot(pc, vec3(0.2126, 0.7152, 0.0722));
    float sat = max(pc.r, max(pc.g, pc.b)) - min(pc.r, min(pc.g, pc.b));
    float flake = (1.0 - smoothstep(0.55, 0.8, lum)) * (1.0 - 0.6 * smoothstep(0.1, 0.4, sat));
    carMetal = 0.45 * flake;
    carRough = mix(0.5, 0.46, flake);
    carCoat = 1.0;
    // juntas de puertas y capó: la fracción vale 0 sobre la junta y crece al alejarse. Se dibuja en píxeles
    // (distancia / gradiente), con el ancho real de 8 mm convertido a píxeles: de cerca es una línea fina y
    // de lejos se desvanece sola, sin parpadeo.
    float jg = fwidth(carFrac);
    float jm = max(min(length(dFdx(vCarPos)), length(dFdy(vCarPos))), 1e-5); // metros por píxel
    float jw = 0.008 / jm; // ancho en píxeles
    float jl = jg > 1e-7 ? clamp(0.5 * max(jw, 1.0) + 0.5 - carFrac / jg, 0.0, 1.0) * min(jw, 1.0) : 0.0;
    diffuseColor.rgb *= 1.0 - 0.85 * jl;
    carCoat *= 1.0 - jl;
    carOcc = mix(0.7, 1.0, smoothstep(0.1, 0.6, vCarPos.y));
    carDir = mix(0.85, 1.0, carOcc);
  } else if (carPart < 1.5) {
    diffuseColor.rgb = vec3(0.11, 0.125, 0.135);
    carMetal = 1.0; carRough = 0.04; carCoat = 0.5;
  } else if (carPart < 2.5) {
    float rimK = step(CAR_FAR_RIM, carFrac);
    diffuseColor.rgb = mix(vec3(0.022), vec3(0.4, 0.41, 0.43), rimK);
    carMetal = 0.85 * rimK; carRough = mix(0.88, 0.4, rimK);
    // la parte alta de la rueda queda dentro del paso: a la sombra
    carDir = mix(1.0, 0.12, smoothstep(0.34, 0.6, vCarPos.y) * (1.0 - rimK));
    carOcc = mix(0.5, 1.0, smoothstep(0.0, 0.3, vCarPos.y)) * mix(1.0, 0.3, smoothstep(0.34, 0.62, vCarPos.y));
    carSpec = mix(0.35, 1.0, rimK); carSpecI = carSpec;
  } else if (carPart < 3.5) {
    // la fracción oscurece: plato hundido de la llanta (a la sombra, detrás de los radios)
    float rimD = clamp(1.0 - carFrac * 3.4, 0.0, 1.0);
    diffuseColor.rgb = vec3(0.62, 0.63, 0.65) * rimD;
    carMetal = 0.9; carRough = 0.33;
    carOcc = rimD; carDir = rimD * rimD;
  } else if (carPart < 4.5) {
    // faro: carcasa ahumada en el borde y núcleo cromado (la fracción crece hacia el centro)
    float core = smoothstep(0.02, 0.13, carFrac);
    diffuseColor.rgb = mix(vec3(0.13, 0.14, 0.15), vec3(0.44, 0.46, 0.48), core);
    carMetal = 0.9; carRough = mix(0.3, 0.42, core); carCoat = 0.25;
    carEmis = uHeadColor * uHead * (0.12 + 0.88 * core);
    carSpec = 0.05; carSpecI = 0.6; // el sol y el cielo en el cromado no deben parecer un faro encendido
  } else if (carPart < 5.5) {
    float core = smoothstep(0.02, 0.13, carFrac);
    diffuseColor.rgb = mix(vec3(0.07, 0.003, 0.004), vec3(0.62, 0.02, 0.015), core);
    carMetal = 0.2; carRough = 0.2; carCoat = 1.0;
    carEmis = uTailColor * uTail * (0.15 + 0.85 * core);
  } else if (carPart < 6.5) {
    carOcc = clamp(1.0 - carFrac * 4.0, 0.0, 1.0);
    diffuseColor.rgb = vec3(0.024);
    carRough = 0.6;
    carOcc *= carOcc;
    carDir = carOcc;
    carSpec = 0.3; carSpecI = 0.3;
  } else {
    if (carFrac > 0.15) { // cromado
      diffuseColor.rgb = vec3(0.82); carMetal = 1.0; carRough = 0.14;
    } else { // matrícula: placa blanca, banda azul a la izquierda y caracteres sugeridos
      float pv = carFrac / 0.09;
      float pxs = vCarPos.x * (vCarPos.z < 0.0 ? 1.0 : -1.0);
      vec3 pl = vec3(0.86, 0.87, 0.85);
      float ch = step(0.26, pv) * step(pv, 0.76) * step(abs(pxs + 0.022), 0.17) * step(0.42, fract(pxs * 21.0)) * step(0.2, fract(pxs * 5.25 + 0.12));
      pl = mix(pl, vec3(0.05), ch * 0.85);
      pl = mix(pl, vec3(0.03, 0.12, 0.5), step(0.215, pxs));
      diffuseColor.rgb = pl;
      carRough = 0.45;
    }
  }
`;
const CAR_FRAG_PBR = /* glsl */`
  roughnessFactor = carRough;
  metalnessFactor = carMetal;
`;
const CAR_FRAG_EMIS = /* glsl */`
  totalEmissiveRadiance += carEmis;
`;
// Tras <aomap_fragment>: oclusión propia y barniz (un reflejo nítido más del entorno, con Fresnel)
const CAR_FRAG_AO = /* glsl */`
  reflectedLight.indirectDiffuse *= carOcc;
  reflectedLight.indirectSpecular *= carOcc * carSpecI;
  reflectedLight.directDiffuse *= carDir;
  reflectedLight.directSpecular *= carDir * carSpec;
  #ifdef USE_ENVMAP
  if (carCoat > 0.0) {
    float carNdV = saturate(dot(geometryNormal, geometryViewDir));
    float carFres = 0.04 + 0.96 * pow(1.0 - carNdV, 5.0);
    reflectedLight.indirectSpecular += carCoat * carFres * carOcc * getIBLRadiance(geometryViewDir, geometryNormal, 0.035);
  }
  #endif
`;

/**
 * Material de los coches. Sombrea por aPart; la pintura toma el color de instancia (InstancedMesh.instanceColor)
 * o, sin instancias, material.color. Acepta scene.environment y las luces de three.
 * opts: { head = 0, tail = 0, headColor, tailColor, envMapIntensity = 1, farRim = true }.
 * Uniformes en material.userData.car: { uHead, uTail, uHeadColor, uTailColor } (compartidos; cambia .value).
 * Encadenable: quien venga después guarda este onBeforeCompile, lo llama primero y añade lo suyo (los
 * #include originales siguen en su sitio).
 */
export function carMaterial(THREE, opts = {}) {
  const mat = new THREE.MeshStandardMaterial({ color: opts.color ?? 0xffffff, roughness: 0.5, metalness: 0 });
  mat.envMapIntensity = opts.envMapIntensity ?? 1;
  mat.shadowSide = THREE.DoubleSide; // el casco no es un volumen cerrado: si se usan mapas de sombra, que cuenten las dos caras
  const U = {
    uHead: { value: opts.head ?? 0 },
    uTail: { value: opts.tail ?? 0 },
    uHeadColor: { value: new THREE.Color().setRGB(...(opts.headColor ?? [3.2, 2.9, 2.4])) },
    uTailColor: { value: new THREE.Color().setRGB(...(opts.tailColor ?? [2.4, 0.1, 0.04])) },
  };
  mat.userData.car = U;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${CAR_VERT_PARS}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vCarPart = aPart;\n  vCarPos = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n#define CAR_FAR_RIM 0.095\n${CAR_FRAG_PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${CAR_FRAG_COLOR}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${CAR_FRAG_PBR}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${CAR_FRAG_EMIS}`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${CAR_FRAG_AO}`);
  };
  mat.customProgramCacheKey = () => 'costa-cars-1';
  return mat;
}

// ───────────────────────── sombra de contacto ─────────────────────────
/**
 * Plano bajo el coche (y = 0,012) para la oclusión de contacto. uv 0…1 y atributo aShade (0…1): mancha blanda,
 * más densa bajo el chasis y junto a las ruedas. Píntalo multiplicando: color = mix(1, sombra, aShade · fuerza).
 */
export function carShadowGeometry(THREE, car) {
  const w = car.width + 0.7, l = car.length + 0.7;
  const nx = 8, nz = 14;
  const pos = [], uv = [], sh = [], index = [];
  const hx = car.width / 2 - 0.12, hz = car.length / 2 - 0.16;
  const wz = car.wheels ? [car.wheels.front, car.wheels.rear] : [];
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const u = i / nx, v = j / nz;
      const x = (u - 0.5) * w, z = (v - 0.5) * l;
      // distancia a un rectángulo redondeado (el chasis)
      const dx = Math.max(Math.abs(x) - hx, 0), dz = Math.max(Math.abs(z) - hz, 0);
      const d = Math.hypot(dx, dz);
      let s = 1 - sstep(0, 0.42, d);
      s *= s;
      let k = 0.78;
      for (const zc of wz) k = Math.max(k, 1 - 0.22 * sstep(0.15, 0.6, Math.abs(z - zc)));
      const edge = i === 0 || i === nx || j === 0 || j === nz ? 0 : 1;
      pos.push(x, 0.012, z);
      uv.push(u, v);
      sh.push(s * k * edge);
    }
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; index.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aShade', new THREE.Float32BufferAttribute(sh, 1));
  g.setIndex(index);
  return g;
}

/** Material sencillo para la sombra de contacto (multiplica el suelo). opts: { strength = 0.82, color = 0x0a0c12 }. */
export function carShadowMaterial(THREE, opts = {}) {
  const col = new THREE.Color(opts.color ?? 0x0a0c12);
  return new THREE.ShaderMaterial({
    uniforms: { uStrength: { value: opts.strength ?? 0.82 }, uColor: { value: col } },
    vertexShader: /* glsl */`
      attribute float aShade; varying float vS;
      void main() {
        vS = aShade;
        vec4 p = vec4(position, 1.0);
        #ifdef USE_INSTANCING
        p = instanceMatrix * p;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * p;
      }`,
    fragmentShader: /* glsl */`
      uniform float uStrength; uniform vec3 uColor; varying float vS;
      void main() { gl_FragColor = vec4(mix(vec3(1.0), uColor, clamp(vS * uStrength, 0.0, 1.0)), 1.0); }`,
    blending: THREE.MultiplyBlending, transparent: true, depthWrite: false, premultipliedAlpha: true,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
}
