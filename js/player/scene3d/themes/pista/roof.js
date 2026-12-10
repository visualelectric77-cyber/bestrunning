// PISTA-LAB · cubierta con estructura y acabados de grada (solo vídeo; la app no se toca).
// La cubierta de la app es una losa lisa. Aquí le colgamos lo que tiene una cubierta de estadio de verdad:
//  · cerchas radiales de acero cada 8 m (cordón superior pegado al intradós, inferior que se hace más profundo hacia
//    atrás, celosía en W), que de noche se leen como costillas contra la niebla iluminada;
//  · un anillo de cercha continuo en el borde, donde cuelgan las baterías de focos, con pasarela;
//  · una línea de luz en el canto de la cubierta (blanca; naranja en la meta) que dibuja el óvalo entero;
//  · barandilla de vidrio con pasamanos brillante encima del frente del anfiteatro.
import { WALL, ROOF_EDGE, ROOF_Y, outline } from '../estadio/track.js';
import { saddleY } from './alt.js';

const D_BACK = WALL + 46;

/** puntos equiespaciados (arco) a distancia d del bordillo, con su normal hacia fuera */
export function ring(d, step, off = 0) {
  const ol = outline(d, 160), out = [];
  let next = off;
  for (let i = 0; i < ol.length - 1; i++) {
    const a = ol[i], b = ol[i + 1], L = b.u - a.u || 1e-6;
    while (next < b.u) {
      const t = (next - a.u) / L;
      let nx = a.nx + (b.nx - a.nx) * t, nz = a.nz + (b.nz - a.nz) * t; const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
      out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, nx, nz, en: Math.pow(Math.abs(nx), 1.5), u: next });
      next += step;
    }
  }
  return out;
}

/** geometría acumulada de vigas (cajas orientadas entre dos puntos) en un solo BufferGeometry */
export function beams(THREE) {
  const P = [], N = [];
  const v = new THREE.Vector3(), up = new THREE.Vector3(), s1 = new THREE.Vector3(), s2 = new THREE.Vector3();
  const add = (a, b, w, h) => {
    v.subVectors(b, a); const len = v.length(); if (len < 1e-4) return; v.divideScalar(len);
    up.set(0, 1, 0); if (Math.abs(v.y) > 0.95) up.set(1, 0, 0);
    s1.crossVectors(v, up).normalize(); s2.crossVectors(s1, v).normalize();
    const c = [];
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) c.push(s1.clone().multiplyScalar(i * w / 2).addScaledVector(s2, j * h / 2));
    const quad = (p0, p1, p2, p3, n) => { for (const p of [p0, p1, p2, p0, p2, p3]) { P.push(p.x, p.y, p.z); N.push(n.x, n.y, n.z); } };
    for (let k = 0; k < 4; k++) {
      const c0 = c[k], c1 = c[(k + 1) % 4], n = c0.clone().add(c1).normalize();
      quad(a.clone().add(c0), b.clone().add(c0), b.clone().add(c1), a.clone().add(c1), n);
    }
  };
  const geo = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); return g; };
  return { add, geo, count: () => P.length / 9 };
}

export function createRoof(ctx, world, standU) {
  const { THREE } = ctx;
  const G = new THREE.Group(); G.name = 'pista-roof'; world.add(G);
  const FU = { uFog: standU.uFog, uFogD: standU.uFogD, uFogMul: standU.uFogMul, uFogBase: standU.uFogBase, uLightAll: standU.uLightAll };
  const FOG = /* glsl */ `
  float dist = length(vW - cameraPosition), fx = dist * uFogD * (uFogBase + (uFogMul - 1.0) * exp(-max(0.5 * (cameraPosition.y + vW.y), 0.0) / 28.0));
  col = mix(col, uFog, 1.0 - exp(-fx * fx));`;
  const VS = 'varying vec3 vN; varying vec3 vW; varying vec2 vUv; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }';

  // acero: lo ilumina desde abajo el rebote del campo y, cerca del borde, los propios focos; filo claro contra la niebla
  const steel = new THREE.ShaderMaterial({
    uniforms: { ...FU, uC: { value: new THREE.Color(0.11, 0.115, 0.125) } },
    vertexShader: VS,
    fragmentShader: /* glsl */ `uniform vec3 uFog, uC; uniform float uFogD, uFogMul, uFogBase, uLightAll; varying vec3 vN; varying vec3 vW;
void main() {
  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vW);
  vec3 toC = normalize(vec3(-vW.x, -vW.y * 0.9, -vW.z));             // hacia el centro del campo, abajo: el rebote
  float bounce = max(dot(N, toC), 0.0), under = max(-N.y, 0.0);
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  float nearEdge = exp(-max(length(vW.xz) - 60.0, 0.0) / 30.0);     // donde cuelgan los focos el acero está más vivo
  vec3 col = uC * (0.18 + 0.9 * bounce + 0.5 * under) * vec3(1.05, 0.98, 0.9);
  col += vec3(0.55, 0.57, 0.62) * rim * 0.18 * (0.4 + nearEdge);
  col *= (0.5 + 0.5 * uLightAll);
  ${FOG}
  gl_FragColor = vec4(col, 1.0);
}`,
  });

  // ── cerchas radiales ──
  const B = beams(THREE);
  const A3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const edgeY = (en) => saddleY(ROOF_Y + 1.2, en), backY = (en) => saddleY(43.6, en);
  const front = ring(ROOF_EDGE, 8, 3);
  const PANELS = 9;
  for (const f of front) {
    const pt = (t, drop) => {               // t: 0 borde → 1 muro trasero; drop: metros por debajo del intradós
      const d = ROOF_EDGE + (D_BACK - ROOF_EDGE) * t;
      const y = edgeY(f.en) + (backY(f.en) - edgeY(f.en)) * t - drop;
      return A3(f.x + f.nx * (d - ROOF_EDGE), y, f.z + f.nz * (d - ROOF_EDGE));
    };
    const depth = (t) => 0.9 + 2.8 * t;
    let pT = pt(0, 0.12), pB = pt(0, 0.12 + depth(0));
    B.add(pT, pB, 0.22, 0.22);
    for (let k = 1; k <= PANELS; k++) {
      const t = k / PANELS;
      const nT = pt(t, 0.12), nB = pt(t, 0.12 + depth(t));
      B.add(pT, nT, 0.32, 0.3); B.add(pB, nB, 0.36, 0.34);           // cordones
      B.add(k % 2 ? pT : pB, k % 2 ? nB : nT, 0.16, 0.16);            // diagonal en W
      B.add(nT, nB, 0.14, 0.14);                                      // montante
      pT = nT; pB = nB;
    }
  }
  // ── anillo del borde (cercha continua de 2 m con pasarela) y correas entre cerchas ──
  const rg = ring(ROOF_EDGE + 1.2, 4, 0);
  const rT = (p) => A3(p.x, edgeY(p.en) - 0.15, p.z), rB = (p) => A3(p.x, edgeY(p.en) - 2.1, p.z);
  const rW = (p) => A3(p.x + p.nx * 1.4, edgeY(p.en) - 2.1, p.z + p.nz * 1.4);
  for (let i = 0; i < rg.length; i++) {
    const a = rg[i], b = rg[(i + 1) % rg.length];
    if (Math.hypot(a.x - b.x, a.z - b.z) > 8) continue;
    B.add(rT(a), rT(b), 0.3, 0.3); B.add(rB(a), rB(b), 0.3, 0.3); B.add(rW(a), rW(b), 0.08, 0.08);
    B.add(i % 2 ? rT(a) : rB(a), i % 2 ? rB(b) : rT(b), 0.14, 0.14); B.add(rB(a), rW(a), 0.1, 0.1);
  }
  const purl = ring(ROOF_EDGE + (D_BACK - ROOF_EDGE) * 0.5, 4, 1), purlT = 0.5;
  for (let i = 0; i < purl.length; i++) {
    const a = purl[i], b = purl[(i + 1) % purl.length]; if (Math.hypot(a.x - b.x, a.z - b.z) > 8) continue;
    const y = (p) => edgeY(p.en) + (backY(p.en) - edgeY(p.en)) * purlT - 0.2;
    B.add(A3(a.x, y(a), a.z), A3(b.x, y(b), b.z), 0.2, 0.2);
  }
  const steelM = new THREE.Mesh(B.geo(), steel); steelM.frustumCulled = false; steelM.layers.disable(5); G.add(steelM);

  // ── línea de luz en el canto de la cubierta ──
  const lip = ring(ROOF_EDGE - 0.02, 2, 0);
  const lipPos = [], lipU = [];
  for (const p of lip) { const y = saddleY(ROOF_Y + 1.25, p.en); lipPos.push(p.x, y, p.z, p.x, y + 0.32, p.z); lipU.push(p.u, 0, p.u, 1); }
  const lipIdx = [];
  for (let i = 0; i < lip.length; i++) { const j = (i + 1) % lip.length, a = i * 2, b = j * 2; lipIdx.push(a, b, a + 1, a + 1, b, b + 1); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lipPos, 3)); lg.setAttribute('uv', new THREE.Float32BufferAttribute(lipU, 2)); lg.setIndex(lipIdx);
  const lipMat = new THREE.ShaderMaterial({
    uniforms: { ...FU, uK: { value: 1 }, uFin: { value: -1 }, uLap: { value: lip[lip.length - 1].u + 2 }, uT: { value: 0 } },
    side: THREE.DoubleSide, vertexShader: VS,
    fragmentShader: /* glsl */ `uniform vec3 uFog; uniform float uFogD, uFogMul, uFogBase, uLightAll, uK, uFin, uLap, uT; varying vec3 vW; varying vec2 vUv;
void main() {
  float core = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.75, vUv.y);
  vec3 col = vec3(1.0, 0.96, 0.9) * 1.25;
  if (uFin >= 0.0) {                       // en la meta: el canto se vuelve naranja y corren dos barridos por el óvalo
    float ph = fract(vUv.x / uLap - uFin * 0.35), ph2 = fract(-vUv.x / uLap - uFin * 0.35);
    float sw = exp(-pow(min(ph, 1.0 - ph) * 40.0, 2.0)) + exp(-pow(min(ph2, 1.0 - ph2) * 40.0, 2.0));
    col = mix(col, vec3(1.0, 0.33, 0.08) * 1.6, smoothstep(0.0, 0.6, uFin)) + vec3(1.0, 0.6, 0.3) * 2.5 * sw;
  }
  col *= core * uK * (0.5 + 0.5 * uLightAll);
  ${FOG}
  gl_FragColor = vec4(col, 1.0);
}`,
  });
  const lipM = new THREE.Mesh(lg, lipMat); lipM.frustumCulled = false; G.add(lipM);

  // ── barandilla de vidrio sobre el frente del anfiteatro (con pasamanos que coge la luz) ──
  const rail = ring(WALL + 25.15, 1.5, 0);
  const rp = [], ru = [];
  for (const p of rail) { const y = saddleY(18.6, p.en); rp.push(p.x, y, p.z, p.x, saddleY(19.65, p.en), p.z); ru.push(p.u, 0, p.u, 1); }
  const ri = [];
  for (let i = 0; i < rail.length; i++) { const j = (i + 1) % rail.length, a = i * 2, b = j * 2; ri.push(a, b, a + 1, a + 1, b, b + 1); }
  const rgeo = new THREE.BufferGeometry(); rgeo.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rgeo.setAttribute('uv', new THREE.Float32BufferAttribute(ru, 2)); rgeo.setIndex(ri);
  const glass = new THREE.ShaderMaterial({
    uniforms: { ...FU }, side: THREE.DoubleSide, transparent: true, depthWrite: false, vertexShader: VS,
    fragmentShader: /* glsl */ `uniform vec3 uFog; uniform float uFogD, uFogMul, uFogBase, uLightAll; varying vec3 vW; varying vec2 vUv;
void main() {
  float post = smoothstep(0.06, 0.0, abs(fract(vUv.x / 1.5) - 0.5) * 1.5 - 0.7);           // junta entre paños
  float top = smoothstep(0.9, 0.97, vUv.y);
  vec3 col = vec3(0.5, 0.56, 0.62) * (0.05 + 0.25 * vUv.y) + vec3(0.85, 0.85, 0.88) * 0.5 * top + vec3(0.2) * post * 0.3;
  float a = 0.16 + 0.8 * top + 0.3 * post;
  col *= (0.5 + 0.5 * uLightAll);
  ${FOG}
  gl_FragColor = vec4(col, a);
}`,
  });
  const railM = new THREE.Mesh(rgeo, glass); railM.frustumCulled = false; railM.layers.disable(5); G.add(railM);

  return {
    G, tris: B.count(),
    update(time, fin) { lipMat.uniforms.uT.value = time; lipMat.uniforms.uFin.value = fin; },
  };
}
