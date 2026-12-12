// RITMUP · «Plató 360» · LA PANTALLA. Una cúpula LED que rodea a Lucía entera (como las salas esféricas de conciertos). No es un
// vídeo: cada píxel se calcula a la resolución real del móvil a partir de la DIRECCIÓN en la que se mira: sin costuras, sin texturas
// repetidas a la vista y sin escalera en los bordes (todo se suaviza con el tamaño angular del píxel, `px`).
// v2 (12 dic): casi todo NEGRO, un solo color de luz por tramo
// y una figura colosal a contraluz. Nuestras escenas, con nuestra Lucía en directo:
//   0 columna — una columna de luz de 25 m y su silueta delante   · 1 agua — flota bajo el agua, contra la luz de la superficie
//   2 luces — paredes de bombillas que pasan a la velocidad REAL    · 3 puntos — su cuerpo hecho de luces que se deshace con la música
// El mismo código pinta un panorama pequeño (256 × 128 con sus niveles de desenfoque) que hace de LUZ para la armadura, el suelo, el
// metal y el humo: cuando cambia la pantalla, cambia toda la sala.
export const SHOWS = { columna: 0, agua: 1, luces: 2, puntos: 3 };

export const SCREEN_GLSL = /* glsl */ `
uniform float uT, uDist, uBeat, uBass, uMid, uHigh, uMix, uA, uB, uCd, uCdK, uYa, uGain, uAspG, uAx, uE, uDet;
uniform vec3 uZ, uZ2;                 // color del tramo · acento
uniform sampler2D uGiant, uNoise;
const float PI2 = 6.2831853;
float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float lum(vec3 c) { return dot(c, vec3(0.30, 0.59, 0.11)); }
vec4 nz(vec2 uv, float s) { return textureLod(uNoise, uv, max(0.0, log2(s * 256.0))); }
float azOf(vec3 d) { return atan(d.x, -d.z); }      // 0 = detrás de Lucía, visto desde la cámara
// LA LUZ: de intensidad a color. Poca = el color del tramo, profundo; mucha = se va a blanco, como una lámpara de verdad
vec3 luz(float i) { return uZ * i * (0.55 + 0.75 * i) + vec3(0.92, 0.97, 1.0) * i * i * i * 0.42; }
// Lucía, en directo: p en el plano de la pantalla (0,0 = los pies), H = su altura. rgb = su luz · a = su silueta
vec4 gi(vec2 p, float H) { vec2 uv = vec2(0.5 + p.x / (H * uAspG), p.y / H); if (uv.x < 0.004 || uv.x > 0.996 || uv.y < 0.004 || uv.y > 0.996) return vec4(0.0); return textureLod(uGiant, uv, 0.0); }
// a contraluz: cuerpo casi negro y la luz de detrás comiéndose el contorno
vec4 silueta(vec2 p, float H, float back) {
  vec4 g = gi(p, H); if (g.a < 0.004) return vec4(0.0); vec2 uv = vec2(0.5 + p.x / (H * uAspG), p.y / H); float w = textureLod(uGiant, uv, 3.6).a * 0.5 + textureLod(uGiant, uv, 4.8).a * 0.5;      // el contorno sale de la copia desenfocada: degradado limpio
  float rim = clamp((1.0 - w) * 1.35, 0.0, 1.0); return vec4(luz(rim * rim * 0.95 * back) + uZ * lum(g.rgb) * lum(g.rgb) * 0.16 + uZ * 0.003, g.a);
}
vec3 encima(vec3 c, vec4 s) { return mix(c, s.rgb, s.a); }

// ── 0 · COLUMNA
vec3 sColumna(vec3 d, float px) {
  float az = azOf(d), el = asin(clamp(d.y, -1.0, 1.0)), a = abs(az), f = -d.z;
  float n1 = nz(vec2(az * 0.50, el * 0.16 - uT * 0.030), px * 0.5).r, n2 = nz(vec2(az * 0.22 + 0.3, el * 0.30 - uT * 0.018), px * 0.3).g, st = nz(vec2(az * 2.6, el * 0.05 - uT * 0.06), px * 2.6).b;
  float w = 0.155 + 0.012 * uBeat, i = 1.0 - smoothstep(w - 0.020, w + 0.030 + 0.05 * n2, a + (n1 - 0.5) * 0.05);
  i *= 0.80 + 0.34 * st + 0.12 * uBeat;
  float hz = exp(-max(a - w, 0.0) * 5.5) * (0.10 + 0.50 * n1 * n1) + exp(-max(a - w, 0.0) * 1.7) * 0.10 * (0.4 + 1.2 * n2);      // el humo alrededor se enciende
  vec3 c = luz(i * 0.80 + hz * 0.80 * (1.0 - i));
  if (f > 0.15) c = encima(c, silueta(vec2(d.x / f, d.y / f + 0.010), 0.57, 1.0));
  return c;
}
// ── 1 · AGUA: desde el fondo se ve la luz de la superficie, rota por las olas
vec3 sAgua(vec3 d, float px) {
  float ce = 0.951, se = 0.309;      // la luz está a 18° de altura: por debajo del marcador
  vec3 e = vec3(d.x, d.y * ce + d.z * se, -d.y * se + d.z * ce); float th = acos(clamp(-e.z, -1.0, 1.0)); vec2 p = e.xy / max(length(e.xy), 1e-4) * th;
  vec2 n0 = nz(p * 0.20 + vec2(uT * 0.006, -uT * 0.004), px * 0.2).rg - 0.5; vec2 q = p + n0 * 0.16;
  // pinceladas de agua alrededor de la luz: ruido estirado en círculo (el giro es entero, así que no hay costura)
  float qr = length(q), fi = atan(q.y, q.x) / PI2, lr = log(qr + 0.10); vec2 w1 = (nz(p * 0.55 + vec2(0.0, uT * 0.010), px).ba - 0.5);
  vec2 s1 = vec2(fi * 1.0 + lr * 0.06 + uT * 0.004, lr * 1.00 - uT * 0.026) + w1 * vec2(0.10, 0.22), s2 = vec2(fi * 2.0 - lr * 0.10 - uT * 0.006, lr * 2.60 - uT * 0.050) + w1 * vec2(0.20, 0.50), s3 = vec2(fi * 5.0 + lr * 0.15 + uT * 0.010, lr * 6.00 - uT * 0.09) + w1 * vec2(0.40, 1.10);
  float a1 = nz(s1, px * 1.2).b, a2 = nz(s2, px * 3.0).a, a3 = nz(s3, px * 6.0).r, a4 = nz(s3.yx * 0.8 + 0.4, px * 5.0).g;
  float r1 = smoothstep(0.44, 0.86, a1 * 0.55 + a2 * 0.50), r2 = smoothstep(0.50, 0.80, a2 * 0.50 + a3 * 0.52), rr = max(0.0, qr + (a1 - 0.5) * 0.16 + (a2 - 0.5) * 0.07);
  float i = exp(-pow(rr / 0.205, 2.6)) * (0.82 + 0.12 * r1) + exp(-pow(rr / 0.33, 4.0)) * 0.22 * r2 + exp(-rr * 4.4) * smoothstep(0.10, 0.24, rr) * (0.04 + 0.95 * r1 * r1 + 1.15 * r2 * r2) + exp(-rr * 1.1) * (0.13 * r2 * r2 * (0.15 + r1) + 0.006);
  i *= 0.92 + 0.18 * uBeat;
  float ph = atan(p.x, -p.y), ray = nz(vec2(ph * 0.7, uT * 0.012), px * 2.0).g; i += smoothstep(0.45, 0.85, ray) * exp(-th * 1.5) * 0.10 * smoothstep(0.2, 0.5, th);      // haces que bajan
  vec3 c = luz(i);
  // ella flota: su zancada, tumbada, gira despacio
  float A = 1.05 + 0.35 * sin(uT * 0.11), ca = cos(A), sa = sin(A), H = 0.33; vec2 o = p - vec2(0.02 * sin(uT * 0.17), 0.055 + 0.012 * sin(uT * 0.23)); o += w1 * 0.018; o = vec2(ca * o.x - sa * o.y, sa * o.x + ca * o.y);
  return encima(c, silueta(o + vec2(0.0, H * 0.5), H, 0.85));
}
// ── 2 · LUCES: un pasillo sin fin de columnas de bombillas. Pasan a tu velocidad
float bombillas(float z, float y, float tt, float D, float px, float top) {
  float id = floor(z / 4.0), dz = (fract(z / 4.0) - 0.5) * 4.0, A = px * tt * tt / D + 0.002, Ay = px * tt + 0.002, dy = (fract(y / 0.42) - 0.5) * 0.42;
  float m = smoothstep(-1.7, -1.5, y) * (1.0 - smoothstep(top - 0.2, top, y)), r = 0.085, rd = length(vec2(dz, dy)), aa = max(A, Ay);
  float b = (1.0 - smoothstep(r - aa, r + aa, rd)) * min(1.0, r * r / (aa * aa) * 1.5 + step(aa, r)), av = (1.0 - smoothstep(r - A, r + A, abs(dz))) * min(1.0, r / A) * 0.5; b = mix(b, av, smoothstep(0.06, 0.20, Ay));
  float go = 0.45 + 0.55 * step(0.35, h11(id)) + 0.5 * uBeat * step(0.5, h11(id + 7.0)), ch = 0.65 + 0.35 * sin(y * 1.1 - uT * 5.0 + id * 1.7);
  return m * go * (b * 1.5 * ch + exp(-abs(dz) * 3.2) * 0.085 + exp(-dz * dz * 22.0) * 0.11);
}
vec3 sLuces(vec3 d, float px) {
  float D = 8.0, tt = D / max(abs(d.x), 0.02), z = d.z * tt + uDist * 1.0 + (d.x > 0.0 ? 0.0 : 2.0), i = 0.0, n = nz(vec2(azOf(d) * 0.4, d.y * 0.5 - uT * 0.01), px * 0.4).r;
  if (tt < 150.0) i += bombillas(z, d.y * tt, tt, D, px, 10.0) * exp(-tt * 0.016);
  if (d.y > 0.03) { float T2 = 10.0 / d.y, x = d.x * T2, z2 = d.z * T2 + uDist; if (T2 < 130.0 && abs(x) < 8.0) { float dz = abs(fract(z2 / 8.0) - 0.5) * 8.0, A = px * T2 * T2 / 10.0 + 0.004, w = 0.10; i += ((1.0 - smoothstep(w - A, w + A, dz)) * min(1.0, w / A) * 0.95 + exp(-dz * 2.2) * 0.07) * exp(-T2 * 0.020) * smoothstep(0.35, 0.8, uE) * (0.6 + 0.6 * uBeat); } }
  float r = length(d.xy - vec2(0.0, 0.05)); i += exp(-r * 6.0) * (0.35 + 0.35 * n) + exp(-r * 2.0) * 0.07 * (0.4 + n);      // el fondo del pasillo, en humo
  return luz(i);
}
// ── 3 · PUNTOS: miles de luces que forman su cuerpo y se las lleva el aire
vec3 sPuntos(vec3 d, float px) {
  float f = -d.z, az = azOf(d), el = asin(clamp(d.y, -1.0, 1.0)), n = nz(vec2(az * 0.3 + uT * 0.004, el * 0.4), px * 0.4).r; vec3 c = luz((0.03 + 0.16 * n * n) * exp(-abs(az) * 1.3) * (1.0 + 0.4 * uBeat));
  // polvo de luz por toda la sala
  { vec2 g = vec2(az * 26.0 + uT * 0.10, el * 26.0 - uT * 0.05), k = floor(g), q = fract(g) - 0.5; k.x = mod(k.x, 163.0); float h = h21(k), w = max(0.05, px * 40.0); c += luz((1.0 - smoothstep(0.0, w, length(q - (vec2(h21(k + 3.0), h21(k + 9.0)) - 0.5) * 0.6))) * step(0.86, h) * 0.8 * min(1.0, 0.05 / w)); }
  if (f < 0.2) return c;
  vec2 p = vec2(d.x / f, d.y / f + 0.01); float S = 0.0062, H = 0.58, a = px / f / S;
  for (int L = 0; L < 2; L++) { float fl = float(L); vec2 g = (p + fl * vec2(S * 0.5)) / S, k = floor(g), q = fract(g) - 0.5, ce = (k + 0.5) * S - fl * vec2(S * 0.5);
    vec4 m = nz(ce * 0.9 + vec2(-uT * 0.020, uT * 0.012), 0.01), m2 = nz(ce * 3.1 + vec2(-uT * 0.05, 0.0), 0.01);
    float side = smoothstep(0.045, 0.42, ce.x + (m.r - 0.5) * 0.10) * (0.40 + 0.20 * uBeat + 0.30 * uE); vec2 dp = vec2(0.34 + 0.20 * m.g, (m.b - 0.42) * 0.34) * side + (m2.rg - 0.5) * 0.07 * side;
    vec4 b = gi(ce - dp, H); float I = b.a * (0.16 + 1.15 * lum(b.rgb)) * (1.0 - min(0.85, 1.1 * side)), r = 0.46 * sqrt(clamp(I * 1.1, 0.0, 1.0)); if (I < 0.01) continue;
    float o = (1.0 - smoothstep(r - a, r + a, length(q))) * smoothstep(0.02, 0.10, r); c += luz(o * (0.35 + 0.85 * I)) * (0.85 + 0.3 * h21(k)); }
  return c;
}
vec3 show(float id, vec3 w, float px) {
  float c = cos(uAx), s = sin(uAx); vec3 d = vec3(w.x * c - w.z * s, w.y, w.x * s + w.z * c);      // la escena se compone para la cámara (el pasillo no: ese va con la carrera)
  if (id < 0.5) return sColumna(d, px);
  if (id < 1.5) return sAgua(d, px);
  if (id < 2.5) return sLuces(w, px);
  return sPuntos(d, px);
}
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
float digitD(vec2 p, float n) {
  if (n < 1.5) return min(seg(p, vec2(0.08, 0.80), vec2(0.08, -0.80)), seg(p, vec2(0.08, 0.80), vec2(-0.26, 0.50)));
  if (n < 2.5) { float a = p.y > 0.30 || p.x > 0.30 ? abs(length((p - vec2(0.0, 0.34)) * vec2(1.0, 1.0)) - 0.46) : 9.0; if (p.x < 0.0 && p.y < 0.34) a = 9.0; return min(min(a, seg(p, vec2(0.40, 0.11), vec2(-0.44, -0.80))), seg(p, vec2(-0.44, -0.80), vec2(0.48, -0.80))); }
  float t = abs(length(p - vec2(0.0, 0.40)) - 0.40), b = abs(length(p - vec2(0.0, -0.38)) - 0.44);
  if (p.x < 0.0 && p.y < 0.40 && p.y > -0.38) { t = length(p); b = length(p - vec2(0.0, 0.05)); }
  return min(t, b);
}
vec3 screen(vec3 w, float px) {
  vec3 c; float cx = cos(uAx), sx = sin(uAx); vec3 d = vec3(w.x * cx - w.z * sx, w.y, w.x * sx + w.z * cx);
  if (uMix > 0.001) {      // cambio de escena: una cortina de luz se abre desde detrás de ella hacia los lados
    float a = abs(azOf(d)) / 3.14159, n = nz(vec2(azOf(d) * 0.5, d.y * 0.4), px * 0.5).r, k = uMix * 1.30 - 0.06 - a - (n - 0.5) * 0.12;
    c = k > 0.0 ? show(uB, w, px) : show(uA, w, px); c = c * smoothstep(0.0, 0.10, abs(k)) + luz(exp(-abs(k) * 26.0) * 0.95 * smoothstep(0.0, 0.08, uMix) * (1.0 - uMix));
  } else c = show(uA, w, px);
  if (uCdK > 0.003 && d.z < -0.2) {
    vec2 p = vec2(d.x, d.y) / -d.z; p = (p - vec2(0.0, 0.47)) / (0.175 + 0.03 * uCdK); float dd = digitD(p, uCd), aa = px * 6.0;
    c *= 1.0 - 0.85 * min(1.0, uCdK * 2.0); c += luz((1.0 - smoothstep(0.105 - aa, 0.105 + aa, dd)) * 1.15 * min(1.0, uCdK * 3.0) + exp(-max(dd - 0.10, 0.0) * 4.5) * 0.34 * uCdK);
  } else if (uCdK > 0.003) c *= 1.0 - 0.85 * min(1.0, uCdK * 2.0);
  if (uYa >= 0.0 && uYa < 1.6) { float th = acos(clamp(-d.z, -1.0, 1.0)), x = th - uYa * 2.6; c += luz(exp(-x * x * (x > 0.0 ? 60.0 : 7.0)) * (1.0 - uYa / 1.6) * 0.80); }      // «¡Ya!»
  return c;
}`;

/** Ruido periódico en 4 canales (256², con niveles): humo, agua y brillos. Se calcula al cargar; no hay que bajar nada. */
export function createNoise(THREE, rng, n = 256) {
  const D = new Uint8Array(n * n * 4);
  for (let ch = 0; ch < 4; ch++) {
    const S = new Float32Array(n * n); let amp = 1, tot = 0;
    for (let f = 4; f <= 128; f *= 2) { const g = new Float32Array(f * f); for (let i = 0; i < g.length; i++) g[i] = rng(); tot += amp;
      for (let y = 0; y < n; y++) { const v = y / n * f, y0 = v | 0, b = v - y0, ty = b * b * b * (b * (b * 6 - 15) + 10), r0 = y0 * f, r1 = ((y0 + 1) % f) * f; for (let x = 0; x < n; x++) { const u = x / n * f, x0 = u | 0, a = u - x0, tx = a * a * a * (a * (a * 6 - 15) + 10), x1 = (x0 + 1) % f, A = g[r0 + x0] + (g[r0 + x1] - g[r0 + x0]) * tx, B = g[r1 + x0] + (g[r1 + x1] - g[r1 + x0]) * tx; S[y * n + x] += (A + (B - A) * ty) * amp; } }
      amp *= 0.52; }
    let lo = 9, hi = -9; for (const v of S) { if (v < lo) lo = v; if (v > hi) hi = v; } for (let i = 0; i < S.length; i++) D[i * 4 + ch] = Math.round((S[i] - lo) / (hi - lo) * 255);
  }
  const t = new THREE.DataTexture(D, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

/** Crea la cúpula, el panorama de luz y el retrato en directo de Lucía para la pantalla. */
export function createScreen(ctx, world) {
  const { THREE, renderer } = ctx, R = 25, H = 18.5, noise = createNoise(THREE, ctx.rng(31));
  const v = (value) => ({ value });
  const U = { uT: v(0), uDist: v(0), uBeat: v(0), uBass: v(0), uMid: v(0), uHigh: v(0), uMix: v(0), uA: v(0), uB: v(0), uCd: v(3), uCdK: v(0), uYa: v(-1), uGain: v(1), uAspG: v(0.5), uAx: v(0), uE: v(0.2), uDet: v(1),
    uZ: v(new THREE.Color('#5AC8FA')), uZ2: v(new THREE.Color('#ffffff')), uGiant: v(null), uNoise: v(noise), uHud: v(new THREE.Vector2(0.80, 0.35)), uResY: v(1000) };
  const geo = new THREE.SphereGeometry(1, 96, 40, 0, Math.PI * 2, 0, Math.PI * 0.58); geo.scale(R, H, R);
  const mat = new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `precision highp float; varying vec3 vP; uniform vec2 uHud; uniform float uResY; ${SCREEN_GLSL}
      void main() { vec3 d = normalize(vP - vec3(0.0, 0.2, 0.0)); float px = clamp(0.5 * (length(dFdx(d)) + length(dFdy(d))), 0.0002, 0.03); vec3 c = screen(d, px);
        c *= 1.0 - uHud.y * smoothstep(uHud.x - 0.10, uHud.x + 0.08, gl_FragCoord.y / uResY);      // detrás del marcador, un punto menos
        gl_FragColor = vec4(min(c * uGain, vec3(1.7)), 1.0); ${ctx.shaders.OUTPUT} }` });
  const dome = new THREE.Mesh(geo, mat); dome.frustumCulled = false; dome.renderOrder = -10; world.add(dome);

  const envRT = new THREE.WebGLRenderTarget(256, 128, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping });
  const qs = new THREE.Scene(), qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const qm = new THREE.ShaderMaterial({ uniforms: U, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `precision highp float; varying vec2 vU; ${SCREEN_GLSL}
      void main() { float az = (vU.x - 0.5) * PI2, el = (vU.y - 0.5) * 3.14159265; vec3 d = vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el)); vec3 c = el > -0.08 ? screen(normalize(vec3(d.x, max(d.y, 0.0), d.z)), 0.02) : uZ * 0.01; gl_FragColor = vec4(min(c * uGain, vec3(1.7)), 1.0); }` });
  const qmesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), qm); qmesh.frustumCulled = false; qs.add(qmesh);

  // Lucía en directo para la pantalla: solo su cuerpo
  const GW = 512, GH = 1024; U.uAspG.value = GW / GH * 1.18;
  const giRT = new THREE.WebGLRenderTarget(GW, GH, { type: THREE.HalfFloatType, depthBuffer: true, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); U.uGiant.value = giRT.texture;
  const gcam = new THREE.PerspectiveCamera(22, U.uAspG.value, 0.5, 20); gcam.layers.set(6); const cc = new THREE.Color(); let gN = 0;
  const ANG = [0.0, 1.25, 0, 0.35];      // de frente en la columna; de lado bajo el agua (la zancada se lee en silueta)
  return {
    dome, U, env: envRT.texture, giRT, noise,
    needGiant: () => U.uA.value !== 2 || (U.uMix.value > 0 && U.uB.value !== 2),
    render(every = 1) {
      const prev = renderer.getRenderTarget(), ac = renderer.autoClear, a0 = renderer.getClearAlpha(); renderer.getClearColor(cc); renderer.autoClear = true;
      if (this.needGiant() && gN++ % every === 0) {
        const id = U.uMix.value > 0.5 ? U.uB.value : U.uA.value, a = ANG[id] + 0.22 * Math.sin(U.uT.value * 0.21); gcam.position.set(5.2 * Math.sin(a), id === 0 ? 0.55 : 0.95, 5.2 * Math.cos(a)); gcam.lookAt(0, 0.92, 0); gcam.updateMatrixWorld();
        const bg = ctx.scene.background; ctx.scene.background = null; renderer.setClearColor(0x000000, 0); renderer.setRenderTarget(giRT); renderer.clear(); renderer.render(ctx.scene, gcam); ctx.scene.background = bg;
      }
      renderer.setRenderTarget(envRT); renderer.render(qs, qc); renderer.setRenderTarget(prev); renderer.setClearColor(cc, a0); renderer.autoClear = ac;
    },
    dispose() { envRT.dispose(); giRT.dispose(); geo.dispose(); mat.dispose(); qm.dispose(); qmesh.geometry.dispose(); noise.dispose(); },
  };
}
