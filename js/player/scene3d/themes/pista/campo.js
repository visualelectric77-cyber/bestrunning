// PISTA-LAB · el césped de un estadio olímpico (solo vídeo; la app no se toca). Nacho, 10 dic: «inspírate en un
// olímpico y cúrratelo de verdad, que no sea cutre».
// Disposición inspirada en los estadios olímpicos reales (sin copiar ninguno):
//  · recta de enfrente (z < 0), por dentro: franja sintética con dos pasillos de longitud / triple, tablas de batida y
//    fosos de arena con su borde;
//  · fondo oeste (D, x < −A): dos pasillos de pértiga con cajetín y colchoneta, y la ría del obstáculo junto al bordillo;
//  · fondo este (D, x > +A): abanico de altura con su colchoneta y saltómetros;
//  · césped: círculo de peso y jaula de disco / martillo con las líneas de sus sectores (34,92°).
// Lo pintado entra en el shader del suelo (misma luz, mismo mojado y mismo reflejo que la pista); lo que tiene
// volumen (colchonetas, postes, jaula, bordes de foso, valla de la ría) son mallas sencillas.
import { A, R0 } from '../estadio/track.js';

export const LAYOUT = {
  jumpZ: [-29.6, -33.0], boards: [22.0, 13.0], pitX: 28.5, pitW: 1.4, pitL: 4.5,
  shot: [-24.0, 14.0, 1.0675], disc: [-30.0, -6.0, 1.25],
  pvZ: [-5.5, 5.5], pvX0: -A - 27.5, pvX1: -A - 1.0,
  hj: [A + 17.0, 0.0],
  water: [-A - 21.5, 26.5],
};
const L = LAYOUT;
const f = (v) => v.toFixed(3);

/** Trozo de GLSL que se inyecta en el suelo justo después de «vec3 base = mix(synth, grass, grassM);». */
export const GROUND_PATCH = /* glsl */ `
  // ── CAMPO OLÍMPICO (pista-lab) ──
  {
    float pw = max(fwidth(p.x), fwidth(p.y)) + 1e-4;
    vec3 PNT = uPaint * 0.9;
    float lines = 0.0;
    // sintético nuevo sobre el césped: franja de saltos (recta de enfrente) y pasillos de pértiga
    float jStrip = step(-36.0, p.x) * step(p.x, 36.0) * step(-(TR0 - 1.0), p.y) * step(p.y, -27.4);
    float pvRun = step(${f(L.pvX0)}, p.x) * step(p.x, ${f(L.pvX1)}) * (step(abs(p.y - (${f(L.pvZ[0])})), 0.61) + step(abs(p.y - (${f(L.pvZ[1])})), 0.61));
    base = mix(base, synth, clamp(jStrip + pvRun, 0.0, 1.0) * grassM);
    // pasillos de saltos horizontales, tablas de batida y fosos de arena
    for (int i = 0; i < 2; i++) {
      float zr = i == 0 ? ${f(L.jumpZ[0])} : ${f(L.jumpZ[1])};
      float tb = i == 0 ? ${f(L.boards[0])} : ${f(L.boards[1])};
      lines += lineAA(abs(abs(p.y - zr) - 0.61), 0.025, pw) * step(-36.0, p.x) * step(p.x, ${f(L.pitX - L.pitL)});
      float board = step(abs(p.x - tb), 0.1) * step(abs(p.y - zr), 0.61);
      base = mix(base, vec3(0.62, 0.62, 0.6), board);
      vec2 dq = abs(p - vec2(${f(L.pitX)}, zr)) - vec2(${f(L.pitL)}, ${f(L.pitW)});
      float pit = 1.0 - smoothstep(-pw, pw, max(dq.x, dq.y));
      float sg = vnoise(p * 11.0) * 0.6 + vnoise(p * 2.3 + 4.0) * 0.4;
      // arena rastrillada (surcos a lo largo) y mojada
      float rake = 0.5 + 0.5 * sin(p.y * 38.0 + sg * 3.0);
      vec3 sand = vec3(0.17, 0.125, 0.08) * (0.75 + 0.45 * sg) * (0.9 + 0.12 * rake);
      base = mix(base, sand, pit);
    }
    // pértiga: líneas de pasillo y cajetín
    for (int i = 0; i < 2; i++) {
      float zr = i == 0 ? ${f(L.pvZ[0])} : ${f(L.pvZ[1])};
      lines += lineAA(abs(abs(p.y - zr) - 0.61), 0.025, pw) * step(${f(L.pvX0)}, p.x) * step(p.x, ${f(L.pvX1)});
      float box = step(abs(p.x - (${f(L.pvX0)} + 0.5)), 0.5) * step(abs(p.y - zr), 0.3 - 0.25 * (p.x - ${f(L.pvX0)}));
      base = mix(base, vec3(0.03), box);
    }
    // círculos de lanzamiento (hormigón, aro blanco) y líneas de sector
    for (int i = 0; i < 2; i++) {
      vec3 c = i == 0 ? vec3(${f(L.shot[0])}, ${f(L.shot[1])}, ${f(L.shot[2])}) : vec3(${f(L.disc[0])}, ${f(L.disc[1])}, ${f(L.disc[2])});
      float len = i == 0 ? 25.0 : 78.0;
      vec2 v = p - c.xy; float rr = length(v);
      base = mix(base, vec3(0.16, 0.16, 0.155) * (0.85 + 0.3 * vnoise(p * 6.0)), 1.0 - smoothstep(c.z - pw, c.z + pw, rr));
      lines += lineAA(abs(rr - c.z - 0.025), 0.025, pw);
      for (int s = 0; s < 2; s++) {
        float a = (s == 0 ? 1.0 : -1.0) * 0.30473;                     // 17,46°
        vec2 d = vec2(cos(a), sin(a));
        float t = dot(v, d), perp = abs(v.x * d.y - v.y * d.x);
        lines += lineAA(perp, 0.03, pw) * step(c.z + 0.1, t) * step(t, len) * grassM;
      }
      // arcos de distancia en el sector, cada 5 m (peso) / 10 m (disco)
      float st = i == 0 ? 5.0 : 10.0;
      float ang = abs(atan(v.y, v.x));
      lines += lineAA(abs(fract(rr / st + 0.5) - 0.5) * st, 0.02, pw) * step(ang, 0.30473) * step(c.z + 3.0, rr) * step(rr, len) * grassM * 0.7;
    }
    // ría del obstáculo: 3,66 × 3,66 m junto al bordillo, agua oscura
    {
      vec2 c = vec2(${f(L.water[0])}, ${f(L.water[1])});
      vec2 tg = normalize(vec2(c.y, -(c.x + TA)));                   // tangente de la curva en ese punto
      vec2 v = p - c; vec2 lq = vec2(dot(v, tg), dot(v, vec2(-tg.y, tg.x)));
      vec2 dq = abs(lq) - vec2(1.83);
      float pool = 1.0 - smoothstep(-pw, pw, max(dq.x, dq.y));
      float rim = lineAA(abs(max(dq.x, dq.y)), 0.06, pw);
      base = mix(base, vec3(0.012, 0.03, 0.035), pool);
      lines += rim;
    }
    base = mix(base, PNT, clamp(lines, 0.0, 1.0) * 0.9);
  }
`;

export function createCampo(ctx, world, standU) {
  const { THREE } = ctx;
  const FU = { uFog: standU.uFog, uFogD: standU.uFogD, uFogMul: standU.uFogMul, uFogBase: standU.uFogBase, uLightAll: standU.uLightAll };
  const G = new THREE.Group(); G.name = 'pista-campo'; world.add(G);
  // luz de los focos (arriba y desde las gradas) + brillo especular sencillo + la niebla del estadio
  const lit = (color, opts = {}) => new THREE.ShaderMaterial({
    uniforms: { ...FU, uC: { value: new THREE.Color(color) }, uMap: { value: opts.map || null }, uHasMap: { value: opts.map ? 1 : 0 }, uRep: { value: new THREE.Vector2(...(opts.repeat || [1, 1])) }, uSpec: { value: opts.metalness ? 0.6 : opts.roughness < 0.5 ? 0.25 : 0.06 } },
    side: opts.side ?? THREE.FrontSide, transparent: !!opts.transparent, depthWrite: opts.depthWrite ?? true,
    vertexShader: 'varying vec3 vN; varying vec3 vW; varying vec2 vUv; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform vec3 uFog, uC; uniform float uFogD, uFogMul, uFogBase, uLightAll, uHasMap, uSpec; uniform sampler2D uMap; uniform vec2 uRep; varying vec3 vN; varying vec3 vW; varying vec2 vUv;
void main() {
  vec4 tx = uHasMap > 0.5 ? texture2D(uMap, vUv * uRep) : vec4(1.0);
  ${opts.alphaTest ? 'if (tx.a < 0.5) discard;' : ''}
  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vW);
  vec3 col = uC * tx.rgb;
  vec3 L1 = normalize(vec3(0.3, 1.0, 0.2)), L2 = normalize(vec3(-vW.x, 0.9 * length(vW.xz) + 30.0, -vW.z) * -1.0 + vec3(0.0, 60.0, 0.0));
  float d = 0.22 + 0.55 * max(dot(N, L1), 0.0) + 0.45 * max(dot(N, normalize(vec3(-vW.x, 40.0, -vW.z))), 0.0);
  float sp = pow(max(dot(reflect(-L1, N), V), 0.0), 40.0) * uSpec;
  col = (col * d + sp) * (0.5 + 0.5 * uLightAll) * 0.55;
  float dist = length(vW - cameraPosition), fx = dist * uFogD * (uFogBase + (uFogMul - 1.0) * exp(-max(0.5 * (cameraPosition.y + vW.y), 0.0) / 28.0));
  gl_FragColor = vec4(mix(col, uFog, 1.0 - exp(-fx * fx)), ${opts.transparent ? 'tx.a * 0.85' : '1.0'});
}`,
  });
  const box = (w, h, d, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.rotation.y = ry; G.add(m); return m; };
  const cyl = (r, h, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 10), mat); m.position.set(x, y, z); G.add(m); return m; };
  const blue = lit(0x1840b8, { roughness: 0.75 }), blueD = lit(0x0d2466, { roughness: 0.8 }), red = lit(0xa3201a, { roughness: 0.75 });
  const white = lit(0xe8e8e8, { roughness: 0.4 }), alu = lit(0xb9bec6, { roughness: 0.3, metalness: 0.8 }), dark = lit(0x1a1c20, { roughness: 0.6 });
  const wood = lit(0x5a4630, { roughness: 0.9 });

  // fosos: bordes (bordillo de goma blanca)
  for (const zr of L.jumpZ) {
    const x0 = L.pitX, w = L.pitL * 2, d = L.pitW * 2;
    box(w + 0.2, 0.05, 0.1, white, x0, 0.025, zr - L.pitW - 0.05); box(w + 0.2, 0.05, 0.1, white, x0, 0.025, zr + L.pitW + 0.05);
    box(0.1, 0.05, d, white, x0 + L.pitL + 0.05, 0.025, zr);
    box(0.06, 0.4, 3.4, wood, x0 + L.pitL + 1.5, 0.2, zr);      // tablón para rastrillar, apoyado
  }
  // pértiga: colchonetas (bloque principal + delanteras), saltómetros y listón
  for (const zr of L.pvZ) {
    const xm = L.pvX0 - 3.1;
    box(6, 0.8, 6, blue, xm, 0.4, zr); box(6.02, 0.06, 6.02, blueD, xm, 0.81, zr);
    for (const s of [-1, 1]) box(1.6, 0.7, 2.0, blue, L.pvX0 + 0.7, 0.35, zr + s * 1.4);
    for (const s of [-1, 1]) { cyl(0.05, 5.2, alu, xm + 1.2, 2.6, zr + s * 2.6); box(0.12, 0.25, 0.4, dark, xm + 1.2, 0.12, zr + s * 2.6); }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 5.2, 8), lit(0xf5f5f5)); bar.rotation.x = Math.PI / 2; bar.position.set(xm + 1.2, 4.7, zr); G.add(bar);
  }
  // altura: colchoneta, saltómetros y listón (abanico en el fondo este)
  {
    const [x, z] = L.hj;
    box(4, 0.7, 6, blue, x + 2.4, 0.35, z); box(4.02, 0.06, 6.02, red, x + 2.4, 0.71, z);
    for (const s of [-1, 1]) { cyl(0.035, 2.6, alu, x, 1.3, z + s * 2.1); box(0.4, 0.05, 0.4, dark, x, 0.025, z + s * 2.1); }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 4.1, 8), lit(0xf5f5f5)); bar.rotation.x = Math.PI / 2; bar.position.set(x, 2.0, z); G.add(bar);
  }
  // jaula de disco / martillo: postes en U alrededor del círculo y red oscura (con su malla)
  {
    const [cx, cz] = L.disc;
    const netTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.clearRect(0, 0, 64, 64); g.strokeStyle = 'rgba(30,32,36,1)'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, 0); g.lineTo(64, 64); g.moveTo(64, 0); g.lineTo(0, 64); g.stroke(); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(30, 12); t.anisotropy = 8; return t; })();
    const net = lit(0x3a3d44, { repeat: [1, 1], map: netTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 0.9 });
    const H = 7, Rr = 3.6, n = 9, Q = [];
    for (let i = 0; i < n; i++) { const a = (50 + i * (260 / (n - 1))) * Math.PI / 180; Q.push([cx + Math.cos(a) * Rr, cz + Math.sin(a) * Rr]); }   // abierta hacia +x
    for (const [x, z] of Q) { cyl(0.07, H, dark, x, H / 2, z); }
    for (let i = 0; i < Q.length - 1; i++) {
      const [x0, z0] = Q[i], [x1, z1] = Q[i + 1], w = Math.hypot(x1 - x0, z1 - z0);
      const nm = net.clone(); nm.uniforms = { ...net.uniforms, uRep: { value: new THREE.Vector2(w / 0.12, H / 0.12) } }; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, H), nm); m.position.set((x0 + x1) / 2, H / 2, (z0 + z1) / 2); m.rotation.y = -Math.atan2(z1 - z0, x1 - x0); G.add(m);
    }
    // compuertas: dos paneles más altos en la boca
    for (const k of [0, Q.length - 1]) { const [x, z] = Q[k]; const a = Math.atan2(z - cz, x - cx); cyl(0.08, H + 2, dark, x + Math.cos(a) * 1.6, (H + 2) / 2, z + Math.sin(a) * 1.6); }
  }
  // peso: contenedor (tope) blanco en el borde del círculo
  { const [x, z, r] = L.shot; box(0.12, 0.1, 1.2, white, x + r + 0.06, 0.05, z); }
  // ría: valla (listón blanco y negro de 3,66 m a 0,914 m) en el borde de entrada, con sus soportes
  {
    const [x, z] = L.water, tx = z, tz = -(x + A), tl = Math.hypot(tx, tz), ux = tx / tl, uz = tz / tl;
    const bx = x - ux * 1.95, bz = z - uz * 1.95, ry = Math.atan2(-uz, ux);
    const strip = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 16; const g = c.getContext('2d'); for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#111' : '#f2f2f2'; g.fillRect(i * 32, 0, 32, 16); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.127, 0.127, 3.96), lit(0xffffff, { map: strip })); beam.position.set(bx, 0.85, bz); beam.rotation.y = ry; G.add(beam);
    for (const s of [-1, 1]) { const m = box(0.1, 0.85, 0.1, dark, bx - uz * s * 1.7 * 0, 0.425, bz); m.position.x = bx + (-uz) * 0 + Math.sin(ry) * s * 1.7; m.position.z = bz + Math.cos(ry) * s * 1.7; }
    // agua: un plano oscuro y brillante, algo por debajo del suelo
    const water = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6), lit(0x0a2a30, { roughness: 0.05 }));
    water.rotation.x = -Math.PI / 2; water.rotation.z = ry; water.position.set(x, 0.008, z); G.add(water);
  }
  return { G };
}
