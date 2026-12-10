// RITMUP · «Lucía en la pista» · EL FINAL (solo vídeo): cinta de meta con el logo oficial bajo el arco del estadio de
// noche, que se tensa con el pecho de Lucía y se rompe; cañones de gas a los pies de las torres; confeti blanco y naranja
// que sale de la viga del arco y cae revoloteando; fuegos sobre el estadio. Todo determinista: depende solo del reloj
// que se le pasa (s) y de dónde está el pecho de Lucía; si el reloj va hacia atrás, se recalcula desde el principio.
import { A, R0 } from '../estadio/track.js';
import { ARCH, officialLogo } from '../estadio/noche-arco.js';
import { buildFireworks } from '../estadio/show.js';

const N = 97, DT = 1 / 240, TW = 0.05;
const TAPE = { z0: ARCH.z0 + 0.3, z1: ARCH.z1 - 0.3, y: 1.24 };

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

async function tapeTexture(THREE) {
  const { img, ratio } = await officialLogo('#141416');
  const c = document.createElement('canvas'); c.width = 1024; c.height = 96; const g = c.getContext('2d');
  g.fillStyle = '#f2efe8'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#FF5A1F'; g.fillRect(0, 0, c.width, 8); g.fillRect(0, c.height - 8, c.width, 8);
  const h = 58, w = h * ratio; for (let x = 40; x < c.width; x += w + 110) g.drawImage(img, x, (c.height - h) / 2, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}

/** Humo de un cañón de CO₂ (como los de la nave, más alto y blanco): plano que mira a cámara, ruido que se enrosca. */
function smokeTexture(THREE) {
  const S = 256, d = new Uint8Array(S * S * 4);
  const hs = (i, j, k) => { const x = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return x - Math.floor(x); };
  const vn = (x, y, p, k) => { const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const w = (u, v) => hs(((u % p) + p) % p, ((v % p) + p) % p, k); return (w(i, j) * (1 - a) + w(i + 1, j) * a) * (1 - b) + (w(i, j + 1) * (1 - a) + w(i + 1, j + 1) * a) * b; };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let v = 0, a = 0.5, p = 4; for (let k = 0; k < 5; k++) { v += a * vn(x / S * p, y / S * p, p, k); a *= 0.5; p *= 2; } const o = (y * S + x) * 4; d[o] = d[o + 1] = d[o + 2] = 255 * Math.min(1, Math.max(0, (v / 0.97 - 0.5) * 1.5 + 0.5)); d[o + 3] = 255; }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
const JET_FRAG = /* glsl */ `precision highp float; uniform sampler2D uSmk; uniform float uJ, uS, uK; varying vec2 vQ;
float nz(vec2 p) { return texture2D(uSmk, p).r; }
void main() {
  if (uJ < 0.0) discard;
  float h = vQ.y / 5.0, top = 1.02 * (1.0 - exp(-uJ * 3.2)), off = max(uJ - 1.3, 0.0), w = 0.05 + 0.34 * pow(h, 0.8) + 0.26 * off * (0.35 + h), v = uJ * (0.95 - 0.35 * min(off, 1.0));
  vec2 q = vec2(vQ.x * 0.34 + uS * 0.37, h * 1.15 - v * 0.95); vec2 wp = vec2(nz(q * 0.7 + 0.2), nz(q * 0.7 + 0.63)) - 0.5;
  float a = nz(q + wp * 0.22), b = nz(q * 2.6 + wp * 0.5 + vec2(0.0, -v * 0.5)), n = a * 0.68 + b * 0.32;
  float x = (vQ.x + wp.x * 0.75 * h) / w, e = 1.0 - x * x * 0.62;
  float d = smoothstep(0.0, 0.75, e + (n - 0.5) * 1.5 - 0.12) * smoothstep(top, top - 0.28, h + (a - 0.5) * 0.28);
  d *= 0.35 + 1.15 * smoothstep(0.30, 0.72, n); d *= smoothstep(off * 0.5 - 0.3, off * 0.5 + 0.15, h + 0.08) * exp(-off * 1.1) * mix(1.15, 0.42, h) * smoothstep(1.3, 0.85, abs(vQ.x)) * smoothstep(1.0, 0.8, h);
  gl_FragColor = vec4(vec3(0.92, 0.95, 1.0) * d * 0.62 * uK, 1.0);
  #include <colorspace_fragment>
}`;

export async function createFinal(ctx, world) {
  const { THREE } = ctx;
  const G = new THREE.Group(); G.name = 'pista-final'; world.add(G);
  const r = rng(20261210);

  // ── la cinta ──
  const tex = await tapeTexture(THREE);
  const len = TAPE.z1 - TAPE.z0, seg = len / (N - 1);
  const pos = new Float32Array(N * 3), prev = new Float32Array(N * 3);
  let broken = -1, simT = 0, snapAt = Infinity, chestAt = null;
  const reset = (t) => { for (let i = 0; i < N; i++) { const s = i / (N - 1); pos[i * 3] = A; pos[i * 3 + 1] = TAPE.y - 0.03 * Math.sin(Math.PI * s); pos[i * 3 + 2] = TAPE.z0 + len * s; } prev.set(pos); broken = -1; simT = t; snapAt = Infinity; };
  reset(-1e9);
  const noise = (a, b) => Math.sin(a * 1.7 + b * 3.1) * 0.6 + Math.sin(a * 3.9 - b * 1.3) * 0.4;
  function step(t, C) {
    const free = broken >= 0;
    for (let i = 1; i < N - 1; i++) {
      const k = i * 3, s = i / (N - 1);
      const vx = (pos[k] - prev[k]) * 0.985, vy = (pos[k + 1] - prev[k + 1]) * 0.985, vz = (pos[k + 2] - prev[k + 2]) * 0.985;
      prev[k] = pos[k]; prev[k + 1] = pos[k + 1]; prev[k + 2] = pos[k + 2];
      const wind = noise(t * 2.3, s * 7) * (free ? 2.2 : 0.35), g = free ? -4.2 : -0.6;
      pos[k] += vx + wind * DT * DT * 40; pos[k + 1] += vy + g * DT * DT; pos[k + 2] += vz + noise(t * 1.7 + 3, s * 5) * DT * DT * (free ? 10 : 2);
      if (!free && C) { const dz = Math.abs(pos[k + 2] - C.z); if (dz < 0.26 && pos[k] < C.x) pos[k] = C.x - dz * dz * 0.8; }
      if (pos[k + 1] < 0.02) pos[k + 1] = 0.02;
    }
    for (let it = 0; it < 16; it++) for (let i = 0; i < N - 1; i++) {
      if (i === broken) continue;
      const a = i * 3, b = a + 3, dx = pos[b] - pos[a], dy = pos[b + 1] - pos[a + 1], dz = pos[b + 2] - pos[a + 2], d = Math.hypot(dx, dy, dz) || 1e-6;
      const corr = ((d - seg) / d) * 0.5 * (free ? 0.9 : 0.55), wa = i === 0 ? 0 : 1, wb = i + 1 === N - 1 ? 0 : 1, ws = wa + wb || 1;
      pos[a] += dx * corr * (2 * wa / ws); pos[a + 1] += dy * corr * (2 * wa / ws); pos[a + 2] += dz * corr * (2 * wa / ws);
      pos[b] -= dx * corr * (2 * wb / ws); pos[b + 1] -= dy * corr * (2 * wb / ws); pos[b + 2] -= dz * corr * (2 * wb / ws);
    }
    // se rompe cuando el pecho la ha empujado ~14 cm
    if (!free && C && C.x > A + 0.14) {
      let j = 0; for (let i = 0; i < N - 1; i++) if (pos[i * 3 + 2] <= C.z && pos[i * 3 + 5] > C.z) j = i;
      broken = j; snapAt = t;
      for (let i = 1; i < N - 1; i++) { const k = i * 3, side = i <= j ? -1 : 1, near = Math.exp(-Math.abs(i - (i <= j ? j : j + 1)) / 14); prev[k] -= 2.6 * DT * near; prev[k + 1] -= 2.2 * DT * near; prev[k + 2] -= side * 4.2 * DT * near; }
    }
  }
  const tg = new THREE.BufferGeometry(), vpos = new Float32Array(N * 6), vnor = new Float32Array(N * 6), vuv = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) { const u = (i / (N - 1)) * (len / 1.6); vuv.set([u, 0, u, 1], i * 4); }
  tg.setAttribute('position', new THREE.BufferAttribute(vpos, 3)); tg.setAttribute('normal', new THREE.BufferAttribute(vnor, 3)); tg.setAttribute('uv', new THREE.BufferAttribute(vuv, 2));
  const mkIdx = (skip) => { const idx = []; for (let i = 0; i < N - 1; i++) { if (i === skip) continue; const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } return idx; };
  tg.setIndex(mkIdx(-1)); let idxB = -2;
  const tmat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: tex } }, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vW; void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform sampler2D uMap; varying vec2 vUv; varying vec3 vN; varying vec3 vW;
void main(){ vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW); vec2 uv = vUv; if (dot(N, V) < 0.0) { N = -N; uv.x = -uv.x; }   // app: el logo se lee bien por las dos caras
  vec3 base = texture2D(uMap, uv).rgb;
  float dif = 0.38 + 0.55 * abs(N.y) + 0.3 * max(dot(N, V), 0.0); vec3 H = normalize(vec3(0.0, 1.0, 0.0) + V); float spec = pow(max(dot(N, H), 0.0), 40.0) * 0.5;
  gl_FragColor = vec4(min(base * dif * 0.82 + vec3(spec), vec3(2.0)), 1.0);
  #include <colorspace_fragment>
}`,
  });
  const tape = new THREE.Mesh(tg, tmat); tape.frustumCulled = false; G.add(tape);
  const T = new THREE.Vector3(), Wv = new THREE.Vector3(), Nv = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  function tapeMesh(t) {
    if (broken !== idxB) { tg.setIndex(mkIdx(broken)); idxB = broken; }
    for (let i = 0; i < N; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(N - 1, i + 1) * 3;
      T.set(pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]).normalize();
      Wv.copy(UP).addScaledVector(T, -UP.dot(T)); if (Wv.lengthSq() < 1e-4) Wv.set(1, 0, 0).addScaledVector(T, -T.x); Wv.normalize();
      const s = i / (N - 1), amp = broken >= 0 ? 0.9 * Math.min(1, Math.min(s, 1 - s) * 3) : 0.12;
      Wv.applyAxisAngle(T, amp * Math.sin(t * 9.0 + s * 13.0)); Nv.copy(T).cross(Wv).normalize();
      const k = i * 3;
      vpos[i * 6] = pos[k] - Wv.x * TW * 0.5; vpos[i * 6 + 1] = pos[k + 1] - Wv.y * TW * 0.5; vpos[i * 6 + 2] = pos[k + 2] - Wv.z * TW * 0.5;
      vpos[i * 6 + 3] = pos[k] + Wv.x * TW * 0.5; vpos[i * 6 + 4] = pos[k + 1] + Wv.y * TW * 0.5; vpos[i * 6 + 5] = pos[k + 2] + Wv.z * TW * 0.5;
      vnor.set([Nv.x, Nv.y, Nv.z, Nv.x, Nv.y, Nv.z], i * 6);
    }
    tg.attributes.position.needsUpdate = true; tg.attributes.normal.needsUpdate = true;
  }

  // ── cañones de gas: dos a los pies de cada torre, por fuera de la pista ──
  const smk = smokeTexture(THREE);
  const JETS = [[A + 0.55, ARCH.z0 - 0.35, -1, 0], [A - 0.55, ARCH.z0 - 0.35, 1, 0.12], [A + 0.55, ARCH.z1 + 0.35, 1, 0.06], [A - 0.55, ARCH.z1 + 0.35, -1, 0.18]];
  const jets = JETS.map(([x, z, s, dl]) => {
    const g = new THREE.PlaneGeometry(2.6, 5, 1, 1); g.translate(0, 2.5, 0);
    const u = { uSmk: { value: smk }, uJ: { value: -1 }, uS: { value: s }, uK: { value: 1 } };
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vQ; void main() { vQ = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: JET_FRAG }));
    m.position.set(x, 0.25, z); m.scale.setScalar(1.55); m.frustumCulled = false; m.renderOrder = 6; m.visible = false; G.add(m);
    const nz = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.32, 18), new THREE.MeshBasicMaterial({ color: 0x15171b })); nz.position.set(x, 0.16, z); G.add(nz);
    return { m, u, dl };
  });

  // ── confeti: 1800 papelitos (blanco, naranja de marca, oro), de la viga del arco hacia delante y arriba ──
  const NC = 3200, cg = new THREE.PlaneGeometry(0.06, 0.088);
  const cm = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: `varying vec3 vC; varying vec3 vN; varying vec3 vW; void main() { vC = instanceColor; vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * vec3(0.0, 0.0, 1.0)); vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying vec3 vC; varying vec3 vN; varying vec3 vW; void main() { vec3 V = normalize(cameraPosition - vW); vec3 N = normalize(vN); if (dot(N, V) < 0.0) N = -N;
      float dif = 0.28 + 0.75 * abs(N.y) + 0.2 * max(dot(N, V), 0.0); float gl = pow(max(dot(N, normalize(V + vec3(0.0, 1.0, 0.0))), 0.0), 28.0);
      gl_FragColor = vec4(vC * dif + vec3(1.0, 0.97, 0.9) * gl * 1.6, 1.0);
      #include <colorspace_fragment>
    }`,
  });
  const conf = new THREE.InstancedMesh(cg, cm, NC); conf.frustumCulled = false; conf.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const CP = new Float32Array(NC * 12), col = new THREE.Color();
  for (let i = 0; i < NC; i++) {
    const o = i * 12, vol = i < NC * 0.62 ? 0 : 1;                              // dos andanadas
    if (r() < 0.55) {                                                            // de la viga: hacia delante y algo arriba
      CP[o] = A + (r() - 0.5) * 0.4; CP[o + 1] = ARCH.h + 0.2 + r() * 0.4; CP[o + 2] = ARCH.z0 + 0.6 + r() * (ARCH.z1 - ARCH.z0 - 1.2);
      const sp = 4 + 7 * r(), el = (-5 + 35 * r()) * Math.PI / 180, az = (r() - 0.5) * 1.1;
      CP[o + 3] = Math.cos(el) * Math.cos(az) * sp; CP[o + 4] = Math.sin(el) * sp; CP[o + 5] = Math.cos(el) * Math.sin(az) * sp;
    } else {                                                                     // cañones a los pies de las torres: en diagonal hacia la calle de Lucía
      const side = r() < 0.5 ? -1 : 1, z0 = side < 0 ? ARCH.z0 - 0.3 : ARCH.z1 + 0.3, zc = R0 + 1.83 + (r() - 0.5) * 3;
      CP[o] = A + 0.3 + (r() - 0.5) * 0.3; CP[o + 1] = 0.5 + r() * 0.3; CP[o + 2] = z0;
      const sp = 8 + 6 * r(), el = (48 + 20 * r()) * Math.PI / 180, toZ = (zc - z0), L = Math.hypot(toZ, 4 + 6 * r());
      CP[o + 3] = Math.cos(el) * sp * (4 + 6 * r()) / L; CP[o + 4] = Math.sin(el) * sp; CP[o + 5] = Math.cos(el) * sp * toZ / L * 1.15;
    }
    CP[o + 6] = vol * 1.1 + r() * 0.25;                                          // retraso
    CP[o + 7] = r() * 6.28; CP[o + 8] = 4 + 9 * r(); CP[o + 9] = r(); CP[o + 10] = r(); CP[o + 11] = 0.75 + 0.75 * r();   // giro, aleteo, caída
    const c = r(); if (c < 0.5) col.setRGB(0.95, 0.94, 0.92); else if (c < 0.85) col.set('#FF5A1F').convertSRGBToLinear().multiplyScalar(1.05); else col.set('#FFC24A').convertSRGBToLinear();
    conf.setColorAt(i, col);
  }
  conf.instanceColor.needsUpdate = true; conf.visible = false; G.add(conf);
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), P3 = new THREE.Vector3(), S3 = new THREE.Vector3(1, 1, 1), AX = new THREE.Vector3(), Z0 = new THREE.Vector3(0, 0, 0);
  function confetti(t) {
    const t0 = snapAt; if (!(t >= t0)) { conf.visible = false; return; }
    conf.visible = t - t0 < 22;
    if (!conf.visible) return;
    for (let i = 0; i < NC; i++) {
      const o = i * 12, age = t - t0 - CP[o + 6];
      if (age < 0) { M4.makeScale(0, 0, 0); conf.setMatrixAt(i, M4); continue; }
      // frenado del aire (más de lado que de alto: el papel planea) + velocidad de caída límite
      const k = 2.0, e = (1 - Math.exp(-k * age)) / k, kh = 0.85, eh = (1 - Math.exp(-kh * age)) / kh, vt = CP[o + 11];
      let y = CP[o + 1] + CP[o + 4] * e - vt * (age - e);
      const sw = Math.sin(age * 2.2 + CP[o + 7]) * 0.35 * Math.min(1, age);           // revoloteo
      P3.set(CP[o] + CP[o + 3] * eh + sw, Math.max(0.01, y), CP[o + 2] + CP[o + 5] * eh + Math.cos(age * 1.7 + CP[o + 9] * 6) * 0.3 * Math.min(1, age));
      AX.set(CP[o + 9] - 0.5, 0.6, CP[o + 10] - 0.5).normalize();
      Q.setFromAxisAngle(AX, CP[o + 7] + CP[o + 8] * age * (y > 0.02 ? 1 : 0));
      if (y <= 0.01) Q.setFromAxisAngle(P3.x > -1e9 ? AX.set(1, 0, 0) : AX, -Math.PI / 2);   // en el suelo, plano
      M4.compose(P3, Q, S3); conf.setMatrixAt(i, M4);
    }
    conf.instanceMatrix.needsUpdate = true;
  }

  // ── fuegos sobre la cubierta, delante del arco ──
  const fw = buildFireworks(THREE, rng(977), { bursts: 14, per: 140 }); world.add(fw.mesh);
  const fwCols = ['#FF5A1F', '#FFFFFF', '#FFC24A', '#FF5A1F', '#FFFFFF'].map((c) => new THREE.Color(c).convertSRGBToLinear().multiplyScalar(1.4));
  let fwPlanned = false;

  const camL = new THREE.Vector3();
  return {
    G,
    get snapAt() { return snapAt; },
    get broken() { return broken; },
    /** t: reloj de la clase (s) · chest: { x, z } del pecho de Lucía en el estadio (o null) · time: reloj de animación del núcleo. */
    update(t, chest, time, camera) {
      if (t < simT - 1e-6) { reset(t - 1); fwPlanned = false; fw.clear(); }
      if (simT < t - 30) simT = t - 30;
      while (simT + DT <= t) { simT += DT; step(simT, chest); }
      tapeMesh(t);
      // gas: arranca con la rotura y otra vez a los 1,8 s
      world.worldToLocal(camL.copy(camera.position));
      for (const j of jets) {
        const a1 = t - snapAt - j.dl, a2 = t - snapAt - 1.8 - j.dl, a = a2 >= 0 ? a2 : a1;
        j.u.uJ.value = a >= 0 && a < 4.5 ? a : -1; j.m.visible = j.u.uJ.value >= 0;
        j.m.rotation.set(0, Math.atan2(camL.x - j.m.position.x, camL.z - j.m.position.z), 0);
      }
      confetti(t);
      if (Number.isFinite(snapAt) && !fwPlanned) {
        fwPlanned = true;
        const at0 = time - (t - snapAt);
        for (let k = 0; k < 24; k++) {
          const at = at0 + 0.35 + (k < 6 ? k * 0.32 : 1.6 + (k - 6) * 0.85) + 0.15 * Math.sin(k * 7.1);
          // detrás de ella (la cámara la mira de frente): sobre la recta de meta y la grada de enfrente
          const x = A - 15 - 85 * Math.abs(Math.sin(k * 3.7)), z = 25 + (Math.sin(k * 5.3)) * 50, y = 40 + 28 * Math.abs(Math.sin(k * 2.1));
          fw.launch(at, x, y, z, fwCols[k % fwCols.length], 40 + 14 * Math.abs(Math.sin(k * 1.3)));
        }
      }
      fw.update(time, 2.6, 0);
      const dbg = globalThis.__PISTA_DBG || '';
      fw.mesh.visible = !dbg.includes('nofw'); conf.visible = !dbg.includes('noconf');
      G.visible = !dbg.includes('nofinal');
      if (dbg.includes('nojet')) for (const j of jets) j.m.visible = false;
    },
  };
}
