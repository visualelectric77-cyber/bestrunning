// RITMUP · OBJETIVO DE CINE (1 ene 2027; Nacho: «muy cinematográfica, con planos y objetivos de cine como si fuese una película»).
// Desenfoque óptico de verdad: el círculo de confusión sale de la focal (mm), el diafragma (f/), la distancia de enfoque y la profundidad de cada punto, sobre HDR
// (las luces del fondo se abren en discos, un poco ovalados como en un anamórfico). No es una máscara: lo que está a la distancia de enfoque queda nítido.
// Un pase a media resolución (color + círculo), la recogida de lo desenfocado con prioridad de lo cercano, un repaso, y la mezcla a resolución completa.
import { Pass, FullScreenQuad } from '../../vendor/three/examples/jsm/postprocessing/Pass.js';
const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const COC = /* glsl */ `uniform sampler2D tDepth; uniform vec2 uNF; uniform vec4 uLen; uniform vec3 uMax;      // uLen: f²/N en mm², enfoque en mm, f, píxeles por mm de sensor · uMax: radio máximo y tamaño
float prof(float d) { return uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)); }
float coc(vec2 uv) { float z = prof(texture2D(tDepth, uv).x) * 1000.0; return clamp(0.5 * uLen.w * uLen.x / max(uLen.y - uLen.z, 1.0) * (z - uLen.y) / z, -uMax.x, uMax.x); }`;      // radio en píxeles de media resolución; negativo: por delante del foco
const MEDIA = `varying vec2 vUv; uniform sampler2D tC; uniform vec2 uT; ${COC}
void main() { vec4 s = vec4(0.0); float c = coc(vUv), w = 0.0; for (int i = 0; i < 4; i++) { vec2 u = vUv + (vec2(i & 1, i >> 1) - 0.5) * uT; float k = coc(u), q = exp(-abs(k - c) * 0.7); vec3 x = min(texture2D(tC, u).rgb, vec3(14.0)); q /= 1.0 + 0.25 * max(x.r, max(x.g, x.b)); s.rgb += x * q; w += q; } gl_FragColor = vec4(s.rgb / w, c); }`;
const RECOGE = `varying vec2 vUv; uniform sampler2D tM; uniform vec2 uT; uniform vec3 uMax; const float GA = 2.39996323;
void main() { vec4 m = texture2D(tM, vUv); float c = abs(m.a), R = uMax.x, tot = 1.0, ne = 0.0, nt = 0.0; vec3 col = m.rgb;
  for (int i = 1; i <= NT; i++) { float r = R * sqrt(float(i) / float(NT)), a = float(i) * GA; vec4 s = textureLod(tM, vUv + vec2(cos(a) * 0.80, sin(a)) * r * uT, 0.0); float k = abs(s.a); if (s.a > m.a + 0.5) k = min(k, c * 2.0);
    float q = smoothstep(r - 1.0, r + 1.0, k); col += mix(col / tot, s.rgb, q); tot += 1.0; float n = q * step(s.a, -1.2) * step(s.a, m.a - 0.6); ne += n; nt += 1.0; }
  gl_FragColor = vec4(col / tot, max(smoothstep(0.35, 1.5, c), smoothstep(0.04, 0.42, ne / nt))); }`;
const REPASO = `varying vec2 vUv; uniform sampler2D tB, tM; uniform vec2 uT; void main() { float c = abs(texture2D(tM, vUv).a); vec4 m = texture2D(tB, vUv), s = m; float w = 1.0, r = 0.6 + max(c, 6.0 * m.a) * 0.20; for (int i = 0; i < 8; i++) { float a = float(i) * 0.7854 + 0.35; vec4 x = textureLod(tB, vUv + vec2(cos(a), sin(a)) * r * (0.6 + 0.4 * float(i & 1)) * uT, 0.0); float q = step(0.02, m.a) * smoothstep(-0.5, 0.0, x.a - m.a + 0.35); s += x * q; w += q; } s /= w; gl_FragColor = vec4(s.rgb, m.a); }`;
const MEZCLA = `varying vec2 vUv; uniform sampler2D tC, tB; uniform vec2 uT; ${COC}
float peso(vec2 u, float a) { float c = coc(u), k = smoothstep(0.35, 1.5, abs(c)); return max(k, c < 0.0 ? a : 0.9 * smoothstep(0.55, 1.0, a)); }      // cuánto se ve desenfocado: por su propio círculo, o porque algo de delante se derrama encima
void main() { vec4 b = texture2D(tB, vUv); float k = 0.25 * peso(vUv, b.a); for (int i = 0; i < 4; i++) { float q = float(i) * 1.5708; vec2 d = vec2(cos(q), sin(q)) * uT * 1.1; k += 0.125 * peso(vUv + d, b.a) + 0.0625 * peso(vUv + (d + vec2(-d.y * uT.x / uT.y, d.x * uT.y / uT.x)) , b.a); } gl_FragColor = vec4(mix(texture2D(tC, vUv).rgb, b.rgb, k), 1.0); }`;      // los contornos, promediados: sin dientes
export class Lente extends Pass {
  constructor(THREE, camera, taps = 52) { super(); this.needsSwap = true; this.camera = camera; this.T = THREE; this.o = null; this.q = new FullScreenQuad(); const H = THREE.HalfFloatType, rt = () => new THREE.WebGLRenderTarget(8, 8, { type: H, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.a = rt(); this.b = rt(); this.c = rt(); const V = (x) => ({ value: x }), co = { tDepth: V(null), uNF: V(new THREE.Vector2()), uLen: V(new THREE.Vector4()), uMax: V(new THREE.Vector3()) }, uT = V(new THREE.Vector2()), uF = V(new THREE.Vector2());
    const m = (fragmentShader, uniforms, defines = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false });
    this.co = co; this.uT = uT; this.uF = uF; this.m1 = m(MEDIA, { ...co, tC: V(null), uT: uF }); this.m2 = m(RECOGE, { tM: V(this.a.texture), uT, uMax: co.uMax }, { NT: taps }); this.m3 = m(REPASO, { tB: V(this.b.texture), tM: V(this.a.texture), uT }); this.m4 = m(MEZCLA, { ...co, tC: V(null), tB: V(this.c.texture), uT: uF }); }
  // o: { f (mm), n (diafragma), s (m), h (alto del sensor, mm) }
  render(rn, wb, rb) { const o = this.o, w = Math.max(8, rb.width >> 1), h = Math.max(8, rb.height >> 1); if (this.a.width !== w || this.a.height !== h) for (const t of [this.a, this.b, this.c]) t.setSize(w, h);
    const co = this.co; co.tDepth.value = rb.depthTexture; co.uNF.value.set(this.camera.near, this.camera.far); co.uLen.value.set(o.f * o.f / o.n, o.s * 1000, o.f, h / o.h); co.uMax.value.set(Math.min(h * 0.026, 30), w, h); this.uT.value.set(1 / w, 1 / h); this.uF.value.set(1 / rb.width, 1 / rb.height); this.m1.uniforms.tC.value = this.m4.uniforms.tC.value = rb.texture;
    for (const [m, t] of [[this.m1, this.a], [this.m2, this.b], [this.m3, this.c], [this.m4, this.renderToScreen ? null : wb]]) { this.q.material = m; rn.setRenderTarget(t); this.q.render(rn); } }
  dispose() { for (const x of [this.a, this.b, this.c, this.m1, this.m2, this.m3, this.m4]) x.dispose(); this.q.dispose(); }
}
