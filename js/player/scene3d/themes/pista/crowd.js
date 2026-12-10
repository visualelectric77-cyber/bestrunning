// PISTA-LAB · gradas de verdad (solo vídeo; la app no se toca). Nacho, 10 dic: «mejora las gradas, son cutres».
// La grada de la app es un plano inclinado con el público pintado (manchas). Aquí, encima de ese plano:
//  · escalones de hormigón (huella + tabica por fila) con el canto iluminado y la escalera de cada pasillo;
//  · asientos en los huecos que quedan libres;
//  · público en 3D (instanciado): sentado, camisetas de colores (mucho naranja de la marca, blanco y oscuro), piel y
//    pelo variados; aplauden (más en la cuenta atrás y en los rápidos) y en la meta se levantan con los brazos arriba.
// Mismos pasillos (cada 18 m del muro) y vomitorios (cada 36 m, grada baja) que el dibujo de la app.
import { WALL, outline } from '../estadio/track.js';
import { saddleY } from './alt.js';

const ROW = 0.82;                    // fila a lo largo de la pendiente (como el dibujo de la app)
const TIERS = [                      // [d0, y0, d1, y1, superior]
  [WALL + 1.1, 2.3, WALL + 24.5, 16.2, 0],
  [WALL + 25.1, 18.6, WALL + 46, 31.5, 1],
];
const SEAT = 0.52;                   // paso de asiento

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Recorre el contorno a distancia d dejando un punto cada `step` m: { x, z, nx, nz, uRef, e }. */
function walk(d, step) {
  const o = outline(d, 60), ref = outline(WALL, 60), out = [];
  let j = 0;
  const L = o[o.length - 1].u;
  for (let s = step / 2; s < L; s += step) {
    while (j < o.length - 2 && o[j + 1].u < s) j++;
    const a = o[j], b = o[j + 1], f = (s - a.u) / Math.max(1e-6, b.u - a.u);
    const nx = a.nx + (b.nx - a.nx) * f, nz = a.nz + (b.nz - a.nz) * f, nl = Math.hypot(nx, nz) || 1;
    out.push({ x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, nx: nx / nl, nz: nz / nl, uRef: ref[j].u + (ref[j + 1].u - ref[j].u) * f });
  }
  for (const p of out) p.e = Math.pow(Math.abs(p.nx), 1.5);
  return out;
}

const FOG = /* glsl */ `uniform vec3 uFog; uniform float uFogD, uFogMul, uFogBase, uLightAll;
vec3 fogIt(vec3 c, vec3 w) { float dist = length(w - cameraPosition);
  float fx = dist * uFogD * (uFogBase + (uFogMul - 1.0) * exp(-max(0.5 * (cameraPosition.y + w.y), 0.0) / 28.0));
  return mix(c, uFog, 1.0 - exp(-fx * fx)); }`;

/** Parte del público pintada según lo ligero que vaya (0 = entero … 3 = ahorro). */
export const FILLS = [1, 0.7, 0.45, 0.3];

export function createCrowd(ctx, world, standU, { lite = 0 } = {}) {
  // app (lite): en el iPhone la grada entera pesa ~7 M de triángulos → cuerpos más sencillos, y cuánta gente se pinta lo
  // decide setFill() en vivo (sigue a la calidad de la app): el público va barajado, así que quitar gente vacía la grada
  // por igual, y su asiento vacío aparece en su sitio
  const FILL = FILLS[Math.min(3, Math.max(0, lite))];
  const { THREE } = ctx;
  const G = new THREE.Group(); G.name = 'pista-gradas'; world.add(G);
  const r = rng(1210);
  const FU = { uFog: standU.uFog, uFogD: standU.uFogD, uFogMul: standU.uFogMul, uFogBase: standU.uFogBase, uLightAll: standU.uLightAll };
  const U = { ...FU, uTime: { value: 0 }, uCheer: { value: 0.15 }, uStand: { value: 0 }, uUp: { value: 0 }, uL: { value: 1 } };

  // ── escalones: por fila, tabica (vertical) + huella (horizontal), siguiendo el contorno ──
  {
    const pos = [], nor = [], at = [], idx = [];
    for (const [d0, y0, d1, y1, up] of TIERS) {
      const len = Math.hypot(d1 - d0, y1 - y0), N = Math.floor(len / ROW), dd = (d1 - d0) / N, dy = (y1 - y0) / N;
      for (let k = 0; k < N; k++) {
        const da = d0 + k * dd, db = da + dd, ya = y0 + k * dy, yb = ya + dy;
        const oa = outline(da, 60), ob = outline(db, 60), ref = outline(WALL, 60), n = oa.length;
        // tabica: de (da, ya) a (da, yb) · huella: de (da, yb) a (db, yb)
        for (const [P0, P1, h0, h1, kind] of [[oa, oa, ya, yb, 0], [oa, ob, yb, yb, 1]]) {
          const base = pos.length / 3;
          for (let j = 0; j < n; j++) {
            const e = Math.pow(Math.abs(oa[j].nx), 1.5);
            pos.push(P0[j].x, saddleY(h0, e), P0[j].z, P1[j].x, saddleY(h1, e), P1[j].z);
            if (kind === 0) nor.push(-oa[j].nx, 0, -oa[j].nz, -oa[j].nx, 0, -oa[j].nz); else nor.push(0, 1, 0, 0, 1, 0);
            at.push(ref[j].u, kind, k + up * 100, ref[j].u, kind + (kind ? 0.999 : 0.999), k + up * 100);
            if (j < n - 1) { const a = base + j * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
          }
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('aI', new THREE.Float32BufferAttribute(at, 3)); geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...U, uConc: standU.uConc, uRim: standU.uRim }, side: THREE.DoubleSide,
      vertexShader: 'attribute vec3 aI; varying vec3 vI; varying vec3 vW; varying vec3 vN; void main() { vI = aI; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `${FOG}\nuniform vec3 uConc, uRim; uniform float uL; varying vec3 vI; varying vec3 vW; varying vec3 vN;
float h1(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  float u = vI.x, kind = step(0.5, fract(vI.y) + floor(vI.y) * 0.0 + (vI.y > 0.5 ? 1.0 : 0.0)), across = fract(vI.y);
  bool tread = vI.y > 0.999;
  float aisleD = abs(fract(u / 18.0 + 0.5) - 0.5) * 18.0, aisle = 1.0 - smoothstep(0.5, 0.62, aisleD);
  vec3 c = uConc * (0.75 + 0.3 * h1(floor(u * 0.5) + vI.z * 7.0));
  float lit = tread ? 1.0 : 0.55;
  // canto de la huella (luz rasante de los focos) y bandas amarillas en la escalera del pasillo
  float nose = tread ? 0.0 : smoothstep(0.75, 1.0, across);
  c = c * lit * (0.55 + 0.45 * uLightAll) * uL + uRim * nose * 0.5;
  c = mix(c, vec3(0.3, 0.24, 0.05) * uL, aisle * nose);
  gl_FragColor = vec4(fogIt(c, vW), 1.0);
}`,
    });
    const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; G.add(m);
  }

  // ── asientos y público: posiciones ──
  const people = [], seats = [];
  for (const [d0, y0, d1, y1, up] of TIERS) {
    const len = Math.hypot(d1 - d0, y1 - y0), N = Math.floor(len / ROW), dd = (d1 - d0) / N, dy = (y1 - y0) / N;
    for (let k = 0; k < N; k++) {
      const ds = d0 + (k + 0.38) * dd, yb = y0 + (k + 1) * dy, along = (k + 0.5) * ROW;
      for (const p of walk(ds, SEAT)) {
        const aisleD = Math.abs(((p.uRef / 18 + 0.5) % 1) - 0.5) * 18;
        if (aisleD < 0.75) continue;
        if (!up && Math.abs(((p.uRef / 36 + 0.5) % 1) - 0.5) * 36 < 1.6 && along > 5.2 && along < 8.4) continue;   // vomitorio
        const y = saddleY(yb, p.e), rot = Math.atan2(-p.nx, -p.nz);
        // sector lleno / medio: la zona de meta y la grada baja, más llenas
        const sec = Math.floor(p.uRef / 18) + up * 50, fill = (up ? 0.58 : 0.76) + 0.2 * Math.sin(sec * 12.9898) - 0.1 * (k / N);
        const s = { x: p.x, y, z: p.z, rot, up };
        if (r() < fill) people.push(s); else seats.push(s);
      }
    }
  }
  // barajado (con su propia semilla: los colores de cada uno no cambian de serie)
  { const r2 = rng(5507); for (let i = people.length - 1; i > 0; i--) { const j = Math.floor(r2() * (i + 1)); const t = people[i]; people[i] = people[j]; people[j] = t; } }
  // asientos: los libres y, detrás, los de la gente en orden inverso (quien se quita deja su asiento: im.count crece)
  const seatsAll = seats.concat(people.slice().reverse());
  let seatIM = null, peopleIG = null;

  // ── asientos libres (instanciados) ──
  {
    const g1 = new THREE.BoxGeometry(0.44, 0.07, 0.4).translate(0, 0.42, 0.05), g2 = new THREE.BoxGeometry(0.44, 0.42, 0.05).translate(0, 0.66, -0.16);
    const geo = mergeBoxes(THREE, [g1, g2]);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const im = new THREE.InstancedMesh(geo, makeLit(THREE, U, false), seatsAll.length); seatIM = im;
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), S = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3(), C = new THREE.Color();
    seatsAll.forEach((s, i) => {
      M.compose(P.set(s.x, s.y, s.z), Q.setFromAxisAngle(Y, s.rot), S); im.setMatrixAt(i, M);
      // asientos: gris antracita con sectores naranjas (la marca)
      const sec = Math.floor((Math.atan2(s.z, s.x) + Math.PI) / (Math.PI * 2) * 24);
      im.setColorAt(i, sec % 3 === 0 ? C.setRGB(0.55, 0.11, 0.025) : C.setRGB(0.05, 0.055, 0.065));
    });
    im.frustumCulled = false; G.add(im); mat.dispose();
  }

  // ── el público ──
  {
    // cuerpo sentado de baja resolución: muslos, piernas, tronco, cabeza (con pelo) y dos brazos con pivote en el hombro
    const parts = [];
    const add = (g, part) => { const n = g.attributes.position.count; g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(n).fill(part), 1)); parts.push(g.toNonIndexed ? g.toNonIndexed() : g); };
    add(new THREE.BoxGeometry(0.36, 0.15, 0.44).translate(0, 0.5, 0.1), 0);                   // muslos (pantalón)
    add(new THREE.BoxGeometry(0.3, 0.44, 0.13).translate(0, 0.25, 0.3), 0);                   // piernas
    add(new THREE.CylinderGeometry(0.19, 0.16, 0.56, lite ? 5 : 7).scale(1, 1, 0.62).translate(0, 0.86, -0.02), 1);   // tronco (camiseta)
    add(new THREE.SphereGeometry(0.105, lite ? 6 : 8, lite ? 4 : 6).scale(0.92, 1.08, 1).translate(0, 1.27, 0), 2); // cabeza
    add(new THREE.BoxGeometry(0.085, 0.5, 0.09).translate(0, -0.25, 0).translate(-0.235, 1.08, -0.02), 3);  // brazo izq.
    add(new THREE.BoxGeometry(0.085, 0.5, 0.09).translate(0, -0.25, 0).translate(0.235, 1.08, -0.02), 4);   // brazo der.
    const geo = mergeBoxes(THREE, parts, ['aPart']);
    const ig = new THREE.InstancedBufferGeometry(); ig.index = geo.index;
    for (const k of Object.keys(geo.attributes)) ig.setAttribute(k, geo.attributes[k]);
    const n = people.length, iP = new Float32Array(n * 4), iC = new Float32Array(n * 3), iS = new Float32Array(n * 3), iH = new Float32Array(n * 4);
    const pal = [[1.0, 0.18, 0.04], [1.0, 0.18, 0.04], [1.0, 0.35, 0.06], [0.9, 0.9, 0.92], [0.85, 0.86, 0.9], [0.03, 0.03, 0.035], [0.05, 0.06, 0.08], [0.06, 0.1, 0.3], [0.35, 0.02, 0.03], [0.4, 0.42, 0.45], [0.02, 0.2, 0.1], [0.9, 0.55, 0.05]];
    const skins = [[0.62, 0.38, 0.27], [0.45, 0.26, 0.17], [0.25, 0.14, 0.09], [0.7, 0.48, 0.36], [0.55, 0.33, 0.22]];
    const hairs = [[0.02, 0.015, 0.01], [0.06, 0.035, 0.02], [0.18, 0.1, 0.04], [0.35, 0.28, 0.18], [0.01, 0.01, 0.01]];
    people.forEach((p, i) => {
      iP.set([p.x, p.y, p.z, p.rot], i * 4);
      const c = pal[Math.floor(r() * pal.length)], k = 0.75 + 0.35 * r(); iC.set([c[0] * k, c[1] * k, c[2] * k], i * 3);
      const s = skins[Math.floor(r() * skins.length)]; iS.set(s, i * 3);
      const h = hairs[Math.floor(r() * hairs.length)]; iH.set([h[0], h[1], h[2], r()], i * 4);
    });
    ig.setAttribute('iP', new THREE.InstancedBufferAttribute(iP, 4)); ig.setAttribute('iC', new THREE.InstancedBufferAttribute(iC, 3));
    ig.setAttribute('iS', new THREE.InstancedBufferAttribute(iS, 3)); ig.setAttribute('iH', new THREE.InstancedBufferAttribute(iH, 4));
    ig.instanceCount = n; peopleIG = ig;
    const mat = new THREE.ShaderMaterial({
      uniforms: U,
      vertexShader: /* glsl */ `attribute float aPart; attribute vec4 iP; attribute vec3 iC, iS; attribute vec4 iH;
uniform float uTime, uCheer, uStand, uUp;
varying vec3 vC; varying vec3 vN; varying vec3 vW; varying float vTop; varying float vY;
mat3 rx(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, -s, 0.0, s, c); }
mat3 rz(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
void main() {
  vec3 p = position, n = normal;
  float sd = iH.w, ph = sd * 6.2831 + uTime * (1.7 + 0.8 * fract(sd * 7.3));
  // quién aplaude / quién se levanta: un umbral por persona
  float clap = step(fract(sd * 13.7), uCheer), stand = smoothstep(0.0, 1.0, clamp(uStand * 1.4 - fract(sd * 5.1) * 0.4, 0.0, 1.0));
  float upA = step(fract(sd * 3.3), uUp) * stand;
  if (aPart > 2.5) {
    float side = aPart > 3.5 ? 1.0 : -1.0;
    vec3 piv = vec3(side * 0.235, 1.08, -0.02);
    float a = 0.42;                                                     // reposo: antebrazos hacia el regazo
    float b = 0.06 * side;
    a = mix(a, 1.25 + 0.08 * sin(ph * 4.2), clap);                        // aplauso: manos delante del pecho
    b = mix(b, -side * (0.12 + 0.12 * max(sin(ph * 8.4), 0.0)), clap);
    a = mix(a, 2.75 + 0.12 * sin(ph * 2.0 + side), upA);                  // brazos arriba
    b = mix(b, side * (0.25 + 0.15 * sin(ph * 2.0)), upA);
    mat3 R = rz(b) * rx(-a);
    p = piv + R * (p - piv); n = R * n;
  }
  // de pie: el cuerpo sube y las piernas se estiran
  if (aPart > 0.5) p.y += 0.42 * stand; else p.y += 0.42 * stand * smoothstep(0.1, 0.5, p.y);
  p.y += 0.02 * sin(ph) * (0.3 + clap);
  float c = cos(iP.w), s = sin(iP.w);
  mat3 Ry = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
  vec4 w = modelMatrix * vec4(iP.xyz + Ry * p, 1.0);
  vW = w.xyz; vN = normalize(mat3(modelMatrix) * (Ry * n));
  vY = position.y;
  vTop = aPart > 1.5 && aPart < 2.5 ? smoothstep(1.26, 1.33, position.y) : 0.0;
  vec3 pants = vec3(0.04, 0.045, 0.06) * (0.6 + 0.8 * fract(sd * 9.1));
  vC = aPart < 0.5 ? pants : aPart < 1.5 ? iC : aPart < 2.5 ? mix(iS, iH.rgb, smoothstep(1.24, 1.3, position.y + 0.04 * fract(sd * 3.0)) ) : (fract(sd * 2.3) < 0.55 ? iC : iS);
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
      fragmentShader: `${FOG}\nuniform float uL; varying vec3 vC; varying vec3 vN; varying vec3 vW; varying float vTop; varying float vY;
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  // focos de la cubierta: desde arriba y desde la pista; un poco de rebote de la pista (rojizo) por debajo
  vec3 L = normalize(vec3(-vW.x, length(vW.xz) * 0.9, -vW.z));
  float dif = max(dot(N, L), 0.0), top = max(N.y, 0.0), rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  vec3 col = vC * (0.16 + 0.9 * dif + 0.25 * top) + vC * vec3(0.12, 0.05, 0.03) * max(-N.y, 0.0) + vec3(0.9, 0.85, 0.8) * rim * 0.06;
  // sombra entre filas (la de delante tapa la luz rasante) y algo menos de saturación: de noche nada es de juguete
  col *= mix(0.35, 1.0, smoothstep(0.35, 1.15, vY));
  col = mix(vec3(dot(col, vec3(0.3, 0.59, 0.11))), col, 0.78) * 0.82;
  col *= (0.5 + 0.5 * uLightAll) * uL;
  gl_FragColor = vec4(fogIt(col, vW), 1.0);
}`,
    });
    const m = new THREE.Mesh(ig, mat); m.frustumCulled = false; G.add(m);
  }

  /** k (0..1): parte del público que se pinta. */
  const setFill = (k) => {
    const n = people.length, m = Math.round(n * Math.min(1, Math.max(0, k)));
    if (peopleIG) peopleIG.instanceCount = m;
    if (seatIM) seatIM.count = seats.length + (n - m);
  };
  setFill(FILL);

  return {
    G, U, count: people.length, seats: seats.length, setFill,
    update(time, info, fin) {
      U.uTime.value = time;
      let cheer = info.zone === 'fast' ? 0.35 : 0.14, stand = 0, up = 0;
      if (info.cd) cheer = 0.6;
      if (info.ya >= 0 && info.ya < 3) cheer = 0.85;
      if (fin >= 0) { stand = Math.min(1, fin / 1.2); up = 0.55; cheer = 0.45; }
      const k = 0.06; U.uCheer.value += (cheer - U.uCheer.value) * k; U.uStand.value += (stand - U.uStand.value) * 0.08; U.uUp.value += (up - U.uUp.value) * 0.08;
    },
  };
}

/** Une geometrías (con normales) en una sola, indexada. */
function mergeBoxes(THREE, gs, extra = []) {
  const P = [], N = [], X = Object.fromEntries(extra.map((k) => [k, []])), I = [];
  let off = 0;
  for (const g0 of gs) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); for (const k of extra) X[k].push(g.attributes[k].getX(i)); I.push(off + i); }
    off += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  for (const k of extra) out.setAttribute(k, new THREE.Float32BufferAttribute(X[k], 1));
  out.setIndex(I);
  return out;
}

/** Material iluminado sencillo para instancias con color (asientos). */
function makeLit(THREE, U, _) {
  return new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: 'varying vec3 vC; varying vec3 vN; varying vec3 vW; void main() { vC = instanceColor; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `${FOG}\nuniform float uL; varying vec3 vC; varying vec3 vN; varying vec3 vW;
void main() { vec3 N = normalize(vN); vec3 L = normalize(vec3(-vW.x, length(vW.xz) * 0.9, -vW.z));
  vec3 col = vC * (0.18 + 0.85 * max(dot(N, L), 0.0)) * (0.5 + 0.5 * uLightAll) * uL; gl_FragColor = vec4(fogIt(col, vW), 1.0); }`,
  });
}
