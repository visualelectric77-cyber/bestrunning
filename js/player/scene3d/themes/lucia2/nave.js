// RITMUP · mundo «Lucía» · LA NAVE (8 dic 2026). Nuestra sala de siempre (cinta, tubos de luz, foco del techo, cabezas móviles)
// dentro de una nave industrial: estructura, puente grúa, conductos, tuberías y lámparas (piezas CC0 de Poly Haven), con la luz
// horneada en tres grupos por textura (lámparas cálidas · zona · ventilador). salas/hornear-nave.py la construye.
// Vivo: el VENTILADOR gira y su luz pasa entre las aspas. Las aspas son una máscara en el plano de la pared; cada punto de la nave
// mira por dónde le llega la luz a través de ella: por eso barren a la vez la niebla, el suelo y las paredes, sin sombras en tiempo real.
export const FANGL = /* glsl */ `
uniform sampler2D uFanM; uniform vec3 uFanL; uniform vec4 uFan; uniform vec2 uFanR; uniform float uFanK, uFanT; uniform int uFanN;   // máscara · la luz de detrás · x, z, radio, y de la pared · giro · niebla
vec2 fanQ(vec3 p) { vec2 q = (uFanL.xz + (p.xz - uFanL.xz) * ((uFan.w - uFanL.y) / min(p.y - uFanL.y, -0.1)) - uFan.xy) / uFan.z;
  return vec2(q.x * uFanR.x + q.y * uFanR.y, q.y * uFanR.x - q.x * uFanR.y) * 0.4 + 0.5; }
float fanVis(vec3 p) { return p.y > uFan.w ? 0.0 : textureLod(uFanM, fanQ(p), 2.2).r; }
vec3 fanCol() { return mix(mix(uZoneA, uNext, smoothstep(uFront - uFrontW, uFront + uFrontW, uFan.w)), vec3(1.0), 0.04); }
float fanAir(vec3 O, vec3 P) {      // un rayo de la mirada es una RECTA en el plano de las aspas: cada tramo se promedia a lo largo de ella (limpio, sin grano)
  vec3 v = P - O; float T = length(v); vec3 d = v / T; if (P.y > uFan.w - 0.02 && d.y > 0.0) { T *= (uFan.w - 0.02 - O.y) / (P.y - O.y); }
  float acc = 0.0, ds = T / float(uFanN); vec2 q0 = fanQ(O);
  for (int i = 0; i < 7; i++) { if (i >= uFanN) break;
    vec3 X = O + d * ds * (float(i) + 0.5); vec2 q1 = fanQ(O + d * ds * float(i + 1)), dq = q1 - q0; float ln = max(length(dq), 1e-5);
    float m = textureGrad(uFanM, (q0 + q1) * 0.5, dq, vec2(-dq.y, dq.x) / ln * 0.008).r; q0 = q1;
    if (m > 0.002) { vec3 l = X - uFanL; float L2 = dot(l, l), cg = dot(l, -d) * inversesqrt(L2);
      float den = 0.45 + 1.3 * exp(-X.z * 1.7) + 1.3 * textureLod(uGobo, vec2(X.x * 0.10 + X.z * 0.05, X.y * 0.05 + X.z * 0.07) + vec2(uFanT * 0.006, uFanT * 0.011), 4.0).r;
      acc += m * m * 1.35 * den * ds * (110.0 / L2) / pow(1.42 - 1.16 * cg, 1.5) * smoothstep(1.5, 8.0, ds * (float(i) + 0.5)); } }
  return acc; }`;
const VERT = /* glsl */ `attribute vec2 aUv; varying vec3 vP, vW, vN; varying vec2 vUv;
void main() { vP = position; vUv = aUv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normal; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FRAG = /* glsl */ `precision highp float;
uniform sampler2D uMap; uniform vec3 uKl, uCamS, uZoneA, uNext; uniform float uFront, uFrontW, uBurst, uTick, uDim, uBeat, uHot, uChase; uniform vec4 uNk;
uniform sampler2D uRefl; uniform mat4 uReflM; uniform vec4 uReflK; uniform float uRough;
#ifdef AIRTEX
uniform sampler2D uAirB; uniform vec2 uAirS;
#endif
varying vec3 vP, vW, vN; varying vec2 vUv;
ENV_CHUNK
LAMP_CHUNK
vec3 aire() { vec3 a = vec3(0.0); if (uFanK > 0.0) a += fanCol() * fanAir(uCamS, vP) * uFanK * uDim; if (uSun > 0.001 && uAirN > 0) a += lampCol() * airlight(uCamS, vP) * uAirK * uDim; return a; }
void main() {
#ifdef SOLOAIRE
  gl_FragColor = vec4(aire(), 1.0); return;
#else
  vec3 t = texture2D(uMap, vUv).rgb; t *= t * uKl; vec3 N = normalize(vN), V = uCamS - vP; float dist = length(V); V /= dist;
  vec3 zc = mix(uZoneA, uNext, smoothstep(uFront - uFrontW, uFront + uFrontW, vP.y)), fc = fanCol(); float ch = fract(vP.y * 0.045 + uChase) - 0.5, fv = fanVis(vP);
  vec3 col = t.r * vec3(1.0, 0.56, 0.26) * uNk.x + t.g * zc * uNk.y * (1.0 + uBeat * (0.12 + 0.4 * uHot) + 0.9 * uHot * exp(-ch * ch / 0.012) + 1.6 * uBurst + 0.4 * uTick) + t.b * fc * uNk.z * mix(0.30, 1.0, smoothstep(-7.5, -2.0, vP.y)) * fv * (1.0 + uBurst);
  vec3 Lf = normalize(uFanL - vP);
#ifdef SUELO
  // suelo de hormigón MOJADO: charcos (espejo) y zonas húmedas (espejo muy borroso). Refleja la nave entera, con el ventilador girando
  float n1 = texture2D(uGobo, vP.xy * 0.055 + 0.13).r, n2 = texture2D(uGobo, vP.yx * 0.017 + 0.57).r, w = smoothstep(0.06, 0.26, textureLod(uGobo, vP.xy * 0.021 + 0.31, 3.6).r * 0.9 + textureLod(uGobo, vP.yx * 0.06, 3.0).r * 0.45 + 0.06 * n1);
  float fres = 0.07 + 0.93 * pow(1.0 - clamp(V.z, 0.0, 1.0), 5.0); vec3 alb = vec3(0.030, 0.031, 0.034) * (0.6 + 1.2 * n1) * mix(1.0, 0.55, w);
  col = mix(vec3(dot(col, vec3(0.3333))) * 0.2 + col * 0.8, col, w) * mix(0.62, 0.26, w); col -= col * 0.45 * t.r * uNk.x / (0.02 + dot(col, vec3(1.0)));
  vec2 pd = (vP.xy - vec2(0.05, 0.15)) / vec2(2.1, 2.7); col += alb * uKeyCol * exp(-dot(pd, pd)) * uCine * max(uKeyDir.y, 0.0) * 0.6;
  if (uSun > 0.001) { vec3 lv = uLamp - vP; float d2 = dot(lv, lv); vec3 Ld = lv * inversesqrt(d2); float fl = lampSurf(-Ld); if (fl > 0.002) col += alb * lampCol() * fl * lampVis(vP) * boxVis(vP) * lampFall(sqrt(d2)) * max(Ld.z, 0.0) * 5.0; }
  if (uReflK.x > 0.001) { vec4 rc = uReflM * vec4(vW, 1.0); vec2 rip = (vec2(n1, n2) - 0.2) * mix(0.030, 0.004, w), ruv = rc.xy / rc.w * 0.5 + 0.5 + rip;
    vec2 e = smoothstep(vec2(0.0), vec2(0.04), ruv) * smoothstep(vec2(0.0), vec2(0.04), 1.0 - ruv);
    vec3 r = textureLod(uRefl, clamp(ruv, 0.0, 1.0), mix(4.2, 0.7, w)).rgb; col += r * fres * mix(0.55, 1.0, w) * e.x * e.y * uReflK.x * uNk.w / max(uDim, 0.2); }
#else
  col += fc * fv * pow(max(dot(N, normalize(Lf + V)), 0.0), 24.0) * (t.r + t.g + t.b) * 5.0;      // el acero coge el brillo del ventilador
#endif
  col *= uDim * exp(-dist * 0.018);
#ifdef AIRTEX
  if (uAirN > 0) col += texture2D(uAirB, gl_FragCoord.xy * uAirS).rgb;      // la niebla llega ya calculada (air(): a un tercio de resolución; es suave, no se nota)
#else
  col += aire();
#endif
  gl_FragColor = vec4(col, 1.0);
  OUTPUT_CHUNK
#endif
}`;

export const fanUniforms = (THREE, aniso) => {      // las aspas, dibujadas una vez en una textura (blanco = pasa la luz)
  const S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S; const c = cv.getContext('2d'), k = S * 0.4; c.fillStyle = '#000'; c.fillRect(0, 0, S, S); c.translate(S / 2, S / 2); c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, k, 0, 7); c.fill(); c.fillStyle = '#000';
  for (let b = 0; b < NB; b++) { c.beginPath(); const L = [], H = []; for (let i = 0; i <= 40; i++) { const r = 0.12 + 0.86 * i / 40, [a, h] = blade(r); L.push([r, a - h + b * 2 * Math.PI / NB]); H.unshift([r, a + h + b * 2 * Math.PI / NB]); }
    for (const [r, a] of [...L, ...H]) c.lineTo(r * k * Math.cos(a), r * k * Math.sin(a)); c.fill(); }
  c.beginPath(); c.arc(0, 0, k * 0.17, 0, 7); c.fill();
  const tx = new THREE.CanvasTexture(cv); tx.flipY = false; tx.colorSpace = THREE.NoColorSpace; tx.generateMipmaps = true; tx.minFilter = THREE.LinearMipmapLinearFilter; tx.anisotropy = aniso;
  return { uFanM: { value: tx }, uFanL: { value: new THREE.Vector3(0, 20.5, 4.65) }, uFan: { value: new THREE.Vector4(0, 2.75, 1.85, 15) }, uFanR: { value: new THREE.Vector2(1, 0) }, uFanK: { value: 0 }, uAirB: { value: null }, uAirS: { value: new THREE.Vector2(1, 1) }, uFanT: { value: 0 }, uFanN: { value: 6 } }; };
const NB = 5, blade = (r) => [0.10 * r, 0.22 + 0.17 * Math.sin(Math.PI / 2 * Math.min(1, r / 0.5)) * (1 - 0.18 * r) - 0.24 * Math.max(0, (r - 0.72) / 0.26) ** 4];      // por radio: dónde va su centro (barrida hacia atrás) y medio ancho, en ángulo

export async function createNave(ctx, { base, stage, U, LGL, ENV }) {
  const { THREE } = ctx, ani = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy());
  const tex = (n) => new Promise((res, rej) => new THREE.TextureLoader().load(base + n + '.webp', (t) => { t.colorSpace = THREE.NoColorSpace; t.anisotropy = ani; res(t); }, undefined, () => rej(new Error(n))));
  const [buf, ...TX] = await Promise.all([fetch(base + 'nave.bin').then((r) => { if (!r.ok) throw new Error('nave.bin'); return r.arrayBuffer(); }), tex('piezas'), tex('casco'), tex('suelo')]);
  const hl = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), G = new THREE.Group(); stage.add(G); let o = 4 + hl; const M = {};
  const HD = (ctx.humana || globalThis.__LUCIA_HUMANA_NAVE) && !globalThis.__NAVE_VIEJA ? await (await import('./nave-hd.js')).crear(ctx, U, base + '../../lucia-humana-3/nave/').catch((e) => { console.warn('nave nítida:', e); return null; }) : null;
  const mkHD = (d, k, v) => new THREE.ShaderMaterial({ uniforms: U, defines: { ...d, ...((globalThis.__NAVE_AIRDIV ?? 3) ? { AIRTEX: 1 } : {}) }, vertexShader: v, fragmentShader: HD.frag(FRAG, k).replace('ENV_CHUNK', () => ENV).replace('LAMP_CHUNK', () => LGL + FANGL).replace('OUTPUT_CHUNK', () => ctx.shaders.OUTPUT) });
  U.uNk = { value: new THREE.Vector4(...(globalThis.__NAVE_K || [2.6, 3.0, 3.4, 1.8])) };
  ['piezas', 'casco', 'suelo'].forEach((k, j) => { const [n, m] = head[k], ib = new THREE.InterleavedBuffer(new Float32Array(buf, o, n * 5), 5), g = new THREE.BufferGeometry();
    const u16 = new Uint16Array(buf, o, n * 10), i8 = new Int8Array(buf, o, n * 20), uv = new Uint16Array(n * 2), nr = new Int8Array(n * 3); for (let i = 0; i < n; i++) { uv[i * 2] = u16[i * 10 + 6]; uv[i * 2 + 1] = u16[i * 10 + 7]; nr[i * 3] = i8[i * 20 + 16]; nr[i * 3 + 1] = i8[i * 20 + 17]; nr[i * 3 + 2] = i8[i * 20 + 18]; }
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0)); g.setAttribute('aUv', new THREE.BufferAttribute(uv, 2, true)); g.setAttribute('normal', new THREE.BufferAttribute(nr, 3, true)); o += n * 20; g.setIndex(new THREE.BufferAttribute(new Uint32Array(buf, o, m), 1)); o += m * 4;
    const mt = new THREE.ShaderMaterial({ uniforms: { ...U, uMap: { value: TX[j] }, uKl: { value: new THREE.Vector3(...head.kl[k]) } }, defines: { ...(k === 'suelo' ? { SUELO: 1 } : {}), ...((globalThis.__NAVE_AIRDIV ?? 3) ? { AIRTEX: 1 } : {}) }, side: k === 'piezas' ? THREE.DoubleSide : THREE.FrontSide, vertexShader: VERT, fragmentShader: (HD && k !== 'casco' ? HD.frag(FRAG, k) : FRAG).replace('ENV_CHUNK', ENV).replace('LAMP_CHUNK', LGL + FANGL).replace('OUTPUT_CHUNK', ctx.shaders.OUTPUT) });
    M[k] = new THREE.Mesh(g, mt); M[k].frustumCulled = false; G.add(M[k]); });
  HD?.monta(M, mkHD, G);
  // el ventilador: aspas (malla de verdad, giran) y la luz de detrás
  const [cx, cz, R, YB] = U.uFan.value.toArray(), rot = new THREE.Group(); rot.position.set(cx, YB, cz); G.add(rot); const FH = 'uniform vec3 uZoneA, uNext, uCamS; uniform float uFront, uFrontW, uDim, uBurst, uBeat;';
  { const p = [], ix = []; for (let b = 0; b < NB; b++) for (let i = 0; i <= 40; i++) { const r = 0.14 + 0.83 * i / 40, [a, h] = blade(r); for (let j = 0; j <= 4; j++) { const e = j / 2 - 1, an = a + h * e + b * 2 * Math.PI / NB; p.push(R * r * Math.cos(an), e * h * r * R * 0.62 * (1.15 - 0.45 * r) + 0.07 * e * e, R * r * Math.sin(an)); if (i < 40 && j < 4) { const q = b * 205 + i * 5 + j; ix.push(q, q + 1, q + 5, q + 1, q + 6, q + 5); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setIndex(ix); g.computeVertexNormals();
    const m = new THREE.ShaderMaterial({ uniforms: { ...U, uRt: U.uFanR }, side: THREE.DoubleSide, vertexShader: 'varying vec3 vN, vS; uniform vec2 uFanR; uniform vec4 uFan; vec3 rt(vec3 p) { return vec3(p.x * uFanR.x - p.z * uFanR.y, p.y, p.x * uFanR.y + p.z * uFanR.x); } void main() { vN = rt(normal); vec3 q = rt(position); vS = q + vec3(uFan.x, uFan.w, uFan.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(q, 1.0); }',
      fragmentShader: `precision highp float; ${FH} uniform vec3 uFanL; uniform vec4 uFan; uniform vec2 uFanR; uniform sampler2D uGobo; varying vec3 vN, vS; void main() { vec3 V = normalize(uCamS - vS), N = normalize(vN); if (dot(N, V) < 0.0) N = -N; vec3 L = normalize(uFanL - vS), fc = mix(mix(uZoneA, uNext, smoothstep(uFront - uFrontW, uFront + uFrontW, vS.y)), vec3(1.0), 0.12);
        vec3 q = vS - vec3(uFan.x, uFan.w, uFan.y); float rr = length(q.xz) / uFan.z, an = atan(q.z, q.x) - atan(uFanR.y, uFanR.x);
        float n = textureLod(uGobo, vec2(rr * 0.35, an * 0.5), 2.0).r, pl = smoothstep(0.02, 0.0, abs(rr - 0.30)) + smoothstep(0.015, 0.0, abs(rr - 0.62)) * 0.5;      // óxido y polvo; refuerzos atornillados
        float gz = pow(1.0 - max(dot(N, V), 0.0), 2.0), fr = max(dot(N, normalize(vec3(0.5, -0.6, 0.8))), 0.0), fl = max(dot(N, normalize(vec3(-0.8, -0.5, -0.2))), 0.0);
        vec3 c = vec3(0.10, 0.092, 0.085) * (0.75 + 0.55 * n) * (1.0 - 0.45 * pl) * (fc * (0.50 * fr + 0.28 * fl + 0.06) + vec3(0.10) * fr) + fc * (gz * 0.34 + 0.05 * smoothstep(0.82, 1.0, rr));
        gl_FragColor = vec4(c * uDim, 1.0); ${ctx.shaders.OUTPUT} }` });
    const me = new THREE.Mesh(g, m); me.frustumCulled = false; rot.add(me); const hub = new THREE.Mesh(new THREE.SphereGeometry(R * 0.17, 24, 12), m); hub.scale.y = 0.8; rot.add(hub); }
  const pan = new THREE.Mesh(new THREE.CircleGeometry(4.6, 48), new THREE.ShaderMaterial({ uniforms: U, side: THREE.DoubleSide, vertexShader: 'uniform vec4 uFan; varying vec3 vS; void main() { vS = vec3(position.x, 0.0, position.y) + vec3(uFan.x, uFan.w + 2.6, uFan.y + 0.4); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `precision highp float; ${FH} uniform vec3 uFanL; uniform vec4 uFan; uniform float uPan; varying vec3 vS; void main() { vec3 fc = mix(mix(uZoneA, uNext, smoothstep(uFront - uFrontW, uFront + uFrontW, uFan.w)), vec3(1.0), 0.10);
      vec3 d = uFanL - uCamS, q = uCamS + d * ((vS.y - uCamS.y) / d.y); float r = length(vS.xz - q.xz); vec3 c = fc * (0.05 + 0.80 * exp(-r * r / 1.5) + 0.42 * exp(-r / 1.1)) + mix(fc, vec3(1.0), 0.65) * (1.0 * exp(-r * r / 0.10) + 0.22 * exp(-r * r / 0.5));
      gl_FragColor = vec4(c * uPan * uDim * (1.0 + 0.10 * uBeat + 0.6 * uBurst), 1.0); ${ctx.shaders.OUTPUT} }` })); U.uPan = { value: 1 }; pan.material.uniforms = U;
  pan.rotation.x = Math.PI / 2; pan.position.set(cx, YB + 2.6, cz + 0.4); G.add(pan);
  // las lámparas industriales, encendidas: la bombilla y su resplandor en el aire (una sola malla de puntos)
  { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(head.lamps.flatMap((p) => [p[0], p[1], p[2] - 0.06])), 3));
    const b = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { uDim: U.uDim, uH: U.uPxH = { value: 1900 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'uniform float uH; void main() { vec4 m = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * m; gl_PointSize = min(1.1 * uH * projectionMatrix[1][1] * 0.5 / max(-m.z, 0.5), 512.0); }',
      fragmentShader: `precision highp float; uniform float uDim; void main() { float r = length(gl_PointCoord - 0.5) * 1.1; gl_FragColor = vec4(vec3(1.0, 0.60, 0.26) * (5.0 * exp(-r * r / 0.0012) + 0.55 * exp(-r * r / 0.012) + 0.10 * exp(-r / 0.11)) * smoothstep(0.55, 0.40, r) * uDim, 1.0); ${ctx.shaders.OUTPUT} }` })); b.frustumCulled = false; b.renderOrder = 4; G.add(b); }
  // la luz principal de Lucía tiene su caja de luz: delante y a un lado, colgada de la cercha, en la dirección exacta de esa luz
  { const k = new THREE.Vector3(2.61, -2.08, 5.3), g = new THREE.Group(); g.position.copy(k); g.lookAt(new THREE.Vector3(0, 0.1, 1.3)); G.add(g); g.visible = !(ctx.humana || globalThis.__LUCIA_HUMANA_NAVE); const sh = (c) => new THREE.ShaderMaterial({ uniforms: { uDim: U.uDim }, vertexShader: 'varying vec2 vQ; varying vec3 vN; void main() { vQ = uv; vN = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `precision highp float; uniform float uDim; varying vec2 vQ; varying vec3 vN; void main() { ${c} ${ctx.shaders.OUTPUT} }` });
    const b = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 0.14), sh('gl_FragColor = vec4(vec3(0.010 + 0.03 * pow(1.0 - abs(normalize(vN).z), 3.0)), 1.0);')); b.position.z = -0.08; g.add(b); const l = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), sh('vec2 c = abs(fract(vQ * 8.0) - 0.5), q = vQ - 0.5; gl_FragColor = vec4(vec3(1.0, 0.97, 0.92) * (0.95 - 1.1 * dot(q, q)) * mix(0.10, 1.0, smoothstep(0.5, 0.44, max(c.x, c.y))) * (0.3 + 0.7 * uDim), 1.0);')); g.add(l);
    for (const sx of [-0.6, 0.6]) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 1.2), b.material); t.position.set(k.x + sx * 0.6, k.y, k.z + 0.75); t.visible = g.visible; G.add(t); } }
  // CAÑONES DE CO₂, como en un club: dos boquillas detrás de la cinta que disparan al entrar en un tramo fuerte y en la fiesta del final
  // v54 · LA NIEBLA, APARTE. Era dos tercios del coste de cada fotograma (seis tramos por píxel y por luz). Ahora se calcula en un lienzo
  // a un tercio de resolución, sin Lucía ni la cinta (no hay bordes que se manchen), y cada pared, suelo o viga lo lee. __NAVE_AIRDIV = 0: por píxel, como antes
  const DIV = globalThis.__NAVE_AIRDIV ?? 3, airG = new THREE.Group(), airRT = DIV ? new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }) : null;
  if (DIV) { U.uAirB.value = airRT.texture; const fs = M.casco.material.fragmentShader, am = (side) => new THREE.ShaderMaterial({ uniforms: U, defines: { SOLOAIRE: 1 }, side, vertexShader: VERT, fragmentShader: fs }); airG.matrixAutoUpdate = false;
    ['piezas', 'suelo', 'casco'].forEach((k, i) => { const g = M[k].userData.g0 || M[k].geometry, m = new THREE.Mesh(g, am(M[k].material.side)); m.frustumCulled = false; m.renderOrder = 1 + i; airG.add(m); });      // lo de delante primero: cada punto calcula su niebla una sola vez
    const h = new THREE.PlaneGeometry(6, 6), p = h.attributes.position; for (let i = 0; i < 4; i++) p.setXYZ(i, p.getX(i) + cx, YB + 0.3, p.getY(i) + cz); h.setAttribute('aUv', h.attributes.uv); const t = new THREE.Mesh(h, am(THREE.DoubleSide)); t.frustumCulled = false; airG.add(t); }      // tapa el hueco del ventilador: sin ella, su borde salía oscuro
  const air = (rn, cam, W, H) => { if (!DIV) return; const dv = U.uAirN.value < 6 ? DIV + 2 : DIV, w = Math.max(8, Math.ceil(W / dv)), h = Math.max(8, Math.ceil(H / dv)); if (airRT.width !== w || airRT.height !== h) airRT.setSize(w, h); U.uAirS.value.set(1 / W, 1 / H);
    if (U.uAirN.value < 1) return; airG.matrix.copy(stage.matrixWorld); airG.matrixWorldNeedsUpdate = true; const t0 = rn.getRenderTarget(), ac = rn.autoClear; rn.autoClear = true; U.uAirB.value = null; rn.setRenderTarget(airRT); rn.render(airG, cam); rn.setRenderTarget(t0); U.uAirB.value = airRT.texture; rn.autoClear = ac; };
  const smk = (() => { const S = 256, d = new Uint8Array(S * S * 4), hs = (i, j, k) => { const x = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return x - Math.floor(x); }, vn = (x, y, p, k) => { const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * a * (a * (a * 6 - 15) + 10); b = b * b * b * (b * (b * 6 - 15) + 10); const h = (u, v) => hs(u % p, v % p, k); return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b; };
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let v = 0, a = 0.5, p = 4; for (let k = 0; k < 5; k++) { v += a * vn(x / S * p, y / S * p, p, k); a *= 0.5; p *= 2; } const o = (y * S + x) * 4; d[o] = d[o + 1] = d[o + 2] = 255 * Math.min(1, Math.max(0, (v / 0.97 - 0.5) * 1.5 + 0.5)); d[o + 3] = 255; }
    const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; })();
  const JU = { uSmk: { value: smk }, uZoneA: U.uZoneA, uDim: U.uDim, uJ: { value: 9 } }, jets = [-1, 1].map((sx) => {
    const nz = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, 0.13, 16), new THREE.ShaderMaterial({ uniforms: { uZoneA: U.uZoneA, uDim: U.uDim }, vertexShader: 'varying vec3 vN; void main() { vN = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `precision highp float; uniform vec3 uZoneA; uniform float uDim; varying vec3 vN; void main() { float f = pow(1.0 - abs(normalize(vN).z), 2.0); gl_FragColor = vec4(vec3(0.012) + uZoneA * 0.12 * f * uDim, 1.0); ${ctx.shaders.OUTPUT} }` })); nz.rotation.x = Math.PI / 2; nz.position.set(sx * 0.70, 4.3, 0.10); G.add(nz); const bs = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.30, 0.05), nz.material); bs.position.set(sx * 0.70, 4.3, 0.025); G.add(bs);
    const g = new THREE.PlaneGeometry(2.6, 5, 1, 1); g.translate(0, 2.5, 0); const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...JU, uS: { value: sx } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vQ; void main() { vQ = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `precision highp float; uniform sampler2D uSmk; uniform vec3 uZoneA; uniform float uDim, uJ, uS; varying vec2 vQ;
        float nz(vec2 p) { return texture2D(uSmk, p).r; }
        void main() { float h = vQ.y / 5.0, top = 1.02 * (1.0 - exp(-uJ * 3.6)), off = max(uJ - 1.15, 0.0), w = 0.05 + 0.34 * pow(h, 0.8) + 0.24 * off * (0.35 + h), v = uJ * (0.95 - 0.35 * min(off, 1.0));
          vec2 q = vec2(vQ.x * 0.34 + uS * 0.37, h * 1.15 - v * 0.95); vec2 wp = vec2(nz(q * 0.7 + 0.2), nz(q * 0.7 + 0.63)) - 0.5;
          float a = nz(q + wp * 0.22), b = nz(q * 2.6 + wp * 0.5 + vec2(0.0, -v * 0.5)), n = a * 0.68 + b * 0.32;      // humo que se enrosca: ruido suave que se deforma a sí mismo
          float x = (vQ.x + wp.x * 0.75 * h) / w, e = 1.0 - x * x * 0.62; float d = smoothstep(0.0, 0.75, e + (n - 0.5) * 1.5 - 0.12) * smoothstep(top, top - 0.28, h + (a - 0.5) * 0.28);
          d *= 0.35 + 1.15 * smoothstep(0.30, 0.72, n); d *= smoothstep(off * 0.5 - 0.3, off * 0.5 + 0.15, h + 0.08) * exp(-off * 1.35) * mix(1.15, 0.42, h) * smoothstep(1.3, 0.85, abs(vQ.x)) * smoothstep(1.0, 0.8, h);
          gl_FragColor = vec4(mix(uZoneA, vec3(1.0), 0.42) * d * 0.60 * uDim, 1.0); ${ctx.shaders.OUTPUT} }` })); m.rotation.order = 'ZXY'; m.rotation.x = Math.PI / 2; m.position.set(sx * 0.70, 4.3, 0.2); m.frustumCulled = false; m.renderOrder = 5; m.visible = false; G.add(m); return m; });
  let th = 0.3, om = 0.1, was = 0, pty = 0, gasA = 0; const sz = new THREE.Vector2();
  return { G, M, floor: M.suelo, air, update(f, s, hot) {      // gira despacio y acelera con el tramo: nunca más de ~2,5 aspas por segundo (nada de parpadeos)
    const want = f.reducedMotion ? 0.02 : 0.10 + 0.012 * Math.min(12, s.v) + 0.14 * hot; om += (want - om) * (1 - Math.exp(-f.dt * 0.9)); th = (th + om * 2 * Math.PI * f.dt) % (2 * Math.PI); U.uFanR.value.set(Math.cos(th), Math.sin(th)); U.uFanT.value += f.dt * (1 + s.v * 0.2); U.uPxH.value = ctx.renderer.getDrawingBufferSize(sz).y;
    const strong = f.zone === 'sprint' || f.zone === 'fast', p = s.party || 0; if (!f.reducedMotion && ((s.burst > was + 0.25 && strong) || (p > 0.3 && pty <= 0.3 && !s.luz) || (s.luz && s.luz.gas && !gasA))) JU.uJ.value = 0; gasA = s.luz?.gas || 0; was = s.burst; pty = p; JU.uJ.value = Math.min(9, JU.uJ.value + f.dt);
    for (const m of jets) { m.visible = JU.uJ.value < 4; m.rotation.z = Math.atan2(U.uCamS.value.x - m.position.x, -(U.uCamS.value.y - m.position.y)); }
    const k = globalThis.__NAVE_K; if (k) U.uNk.value.set(...k); if (s.luz) U.uNk.value.set(2.6 * s.luz.lamp, 3.0 * s.luz.zonaV, 3.4 * s.luz.fan, 1.8); U.uPan.value = globalThis.__NAVE_PAN ?? 0.95; U.uFanK.value = (globalThis.__NAVE_AIR ?? 0.0088) * (s.luz ? s.luz.fan : 1); },
  dispose() { airRT?.dispose(); airG.traverse((o) => o.material?.dispose()); smk.dispose(); TX.forEach((t) => t.dispose()); U.uFanM.value.dispose(); G.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); }); } };
}
