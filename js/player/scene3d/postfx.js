// BestRunning · escena 3D · postproceso SOBRIO (SPEC §15.1, §15.3). Escena en HDR lineal (half float, sin MSAA: ver
// QUALITY en scene3d.js) → bloom pequeño SOLO de lo emisivo (umbral ≥ 0,85, intensidad ≤ 0,6, radio pequeño, a
// resolución reducida) → pase final: saturación, viñeta sutil, tone mapping ACES/AgX (exposición ≤ 1,0), sRGB y
// tramado de 1/255 contra las bandas de los degradados oscuros. Opcional (`fxaa`, lo pide cada escenario): suavizado de
// bordes FXAA dentro de ese mismo pase final, para siluetas claras sobre fondo oscuro (el motor pinta como mucho a DPR 2
// y sin MSAA; en un iPhone de DPR 3 los bordes de un personaje se ven en escalera). No es un desenfoque: solo actúa
// donde hay un borde con contraste. Opcional (`sharp`, lo pide cada escenario): PANTALLA NATIVA. El lienzo va a los píxeles reales
// del móvil (DPR 3) y la escena se pinta por dentro a la resolución que aguante; primero se suavizan los bordes a esa
// resolución y el pase final la amplía con un filtro bicúbico nítido (Catmull-Rom acotado por los vecinos: sin halos) en
// vez de la ampliación lineal del navegador, que lo emborronaba todo.
// PROHIBIDO aquí (§15.2, §15.3): máscaras o desenfoques por zonas (nada de recortar el fondo detrás del HUD),
// destellos de pantalla, aberración cromática, rayos, líneas de warp. Los límites se imponen al fijar los parámetros:
// ningún escenario puede saltárselos.
import { EffectComposer } from '../../vendor/three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from '../../vendor/three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from '../../vendor/three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from '../../vendor/three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { clamp } from './util.js';
import { Lente } from './cine-lente.js';

/** Límites duros de la dirección de arte (§15.1). */
export const POST_LIMITS = Object.freeze({
  exposure: [0.35, 1.0], bloomStrength: [0, 0.6], bloomThreshold: [0.85, 4], bloomRadius: [0, 0.45],
  vignette: [0, 0.45], saturation: [0, 1.15], fxaa: [0, 1], sharp: [0, 1], pulse: 0.1,
  cine: [0, 1], lenF: [0, 200], lenN: [1.2, 22], lenS: [0.2, 100], lenH: [12, 48],      // revelado de cine y objetivo (focal mm, diafragma, enfoque m, alto del sensor mm); lenF 0 = sin desenfoque
});

export const POST_DEFAULTS = Object.freeze({
  toneMapping: 'aces', exposure: 0.9, bloomStrength: 0.32, bloomThreshold: 0.9, bloomRadius: 0.18, vignette: 0.22,
  saturation: 1, fxaa: 0, sharp: 0, cine: 0, lenF: 0, lenN: 2.8, lenS: 4, lenH: 36,
});

const TM_KEYS = ['aces', 'agx', 'neutral'];
const NUM_KEYS = ['exposure', 'bloomStrength', 'bloomThreshold', 'bloomRadius', 'vignette', 'saturation', 'fxaa', 'sharp', 'cine', 'lenF', 'lenN', 'lenS', 'lenH'];

/** Copia en `dst` los ajustes válidos de `o`, siempre dentro de POST_LIMITS. Devuelve dst. */
export function sanitizePost(dst, o) {
  if (!o || typeof o !== 'object') return dst;
  if (typeof o.toneMapping === 'string' && TM_KEYS.includes(o.toneMapping)) dst.toneMapping = o.toneMapping;
  for (const k of NUM_KEYS) {
    const v = Number(o[k]);
    if (Number.isFinite(v)) dst[k] = clamp(v, POST_LIMITS[k][0], POST_LIMITS[k][1]);
  }
  return dst;
}

/** FXAA (variante corta de T. Lottes) sobre HDR lineal: ver el comentario del pase final. */
const FXAA_GLSL = /* glsl */ `
const vec3 LUM = vec3(0.2126, 0.7152, 0.0722);
vec3 fxTm(vec2 uv) { vec3 c = clamp(texture2D(tDiffuse, uv).rgb, 0.0, 64.0); return c / (1.0 + dot(c, LUM)); }
float fxL(vec3 c) { return sqrt(dot(c, LUM)); }
vec3 fxaaC(vec2 uv) {      // devuelve el color COMPRIMIDO (Reinhard reversible)
  vec3 m = fxTm(uv);
  vec3 nw = fxTm(uv + vec2(-1.0, -1.0) * uTexel), ne = fxTm(uv + vec2(1.0, -1.0) * uTexel);
  vec3 sw = fxTm(uv + vec2(-1.0, 1.0) * uTexel), se = fxTm(uv + vec2(1.0, 1.0) * uTexel);
  float lM = fxL(m), lNW = fxL(nw), lNE = fxL(ne), lSW = fxL(sw), lSE = fxL(se);
  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  vec3 res = m;
  if (lMax - lMin > max(0.04, lMax * 0.125)) {
    vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
    float red = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);
    dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), -8.0, 8.0) * uTexel;
    vec3 a = 0.5 * (fxTm(uv + dir * (1.0 / 3.0 - 0.5)) + fxTm(uv + dir * (2.0 / 3.0 - 0.5)));
    vec3 b = a * 0.5 + 0.25 * (fxTm(uv - dir * 0.5) + fxTm(uv + dir * 0.5));
    float lB = fxL(b);
    res = (lB < lMin || lB > lMax) ? a : b;
  }
  return res;
}`;
const VS = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
/** `sharp`, paso 1: bordes suavizados a la resolución interna; sale comprimido y en raíz (≈ perceptual), listo para ampliar. */
const EDGES = {
  name: 'SharpEdges',
  uniforms: { tDiffuse: { value: null }, uTexel: { value: null }, uAA: { value: 1 } },
  vertexShader: VS,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse; uniform vec2 uTexel; uniform float uAA; varying vec2 vUv;${FXAA_GLSL}
void main() { gl_FragColor = vec4(sqrt(max(uAA > 0.5 ? fxaaC(vUv) : fxTm(vUv), 0.0)), 1.0); }`,
};

const FINAL = {
  name: 'SoberFinal',
  uniforms: {
    tDiffuse: { value: null },
    uVig: { value: 0.22 },
    uSat: { value: 1 },
    uAspect: { value: 1 },
    uSeed: { value: 0 },
    uAA: { value: 0 },
    uTexel: { value: null },   // 1 / (ancho, alto) del búfer en píxeles reales (lo pone createPost)
    tEdges: { value: null },   // `sharp`, paso 2: la imagen de EDGES
    uSharp: { value: 0 },
    uCine: { value: 0 },
  },
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uVig, uSat, uAspect, uSeed, uAA;
uniform vec2 uTexel;
varying vec2 vUv;
const vec3 LUM = vec3(0.2126, 0.7152, 0.0722);
// FXAA (variante corta de T. Lottes) sobre HDR lineal: las muestras se comprimen con un Reinhard reversible para que un
// brillo fuerte no se coma el borde ni deje puntos, se mezclan ahí y se devuelven a lineal. Sin borde, sale el píxel tal cual.
vec3 fxTm(vec2 uv) { vec3 c = clamp(texture2D(tDiffuse, uv).rgb, 0.0, 64.0); return c / (1.0 + dot(c, LUM)); }
float fxL(vec3 c) { return sqrt(dot(c, LUM)); }
vec3 fxaa(vec2 uv) {
  vec3 m = fxTm(uv);
  vec3 nw = fxTm(uv + vec2(-1.0, -1.0) * uTexel), ne = fxTm(uv + vec2(1.0, -1.0) * uTexel);
  vec3 sw = fxTm(uv + vec2(-1.0, 1.0) * uTexel), se = fxTm(uv + vec2(1.0, 1.0) * uTexel);
  float lM = fxL(m), lNW = fxL(nw), lNE = fxL(ne), lSW = fxL(sw), lSE = fxL(se);
  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  vec3 res = m;
  if (lMax - lMin > max(0.04, lMax * 0.125)) {
    vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
    float red = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);
    dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), -8.0, 8.0) * uTexel;
    vec3 a = 0.5 * (fxTm(uv + dir * (1.0 / 3.0 - 0.5)) + fxTm(uv + dir * (2.0 / 3.0 - 0.5)));
    vec3 b = a * 0.5 + 0.25 * (fxTm(uv - dir * 0.5) + fxTm(uv + dir * 0.5));
    float lB = fxL(b);
    res = (lB < lMin || lB > lMax) ? a : b;
  }
  return res / max(1.0 - dot(res, LUM), 0.015);
}
uniform sampler2D tEdges; uniform float uSharp, uCine;
// REVELADO teal & orange: cada color se acerca al eje naranja - azul verdoso (la piel y las lámparas, a un lado; las sombras, al otro). Las luces fuertes conservan su color: el de la zona se tiene que leer
vec3 revela(vec3 c, vec2 px) { float l = dot(c, vec3(0.299, 0.587, 0.114)); vec3 k = c - l; const vec3 eo = vec3(0.701, -0.113, -0.588) / 0.9219; float a = dot(k, eo); vec3 p = k - eo * a; float vivo = smoothstep(0.50, 0.85, max(c.r, max(c.g, c.b))), pi = smoothstep(0.0, 0.10, a);
  k = eo * a * mix(1.10, 1.02, pi) + p * mix(mix(0.50, 0.46, pi), 0.90, vivo); float s = l * l * (3.0 - 2.0 * l); l = mix(l, s, 0.34); vec3 o = l + k * mix(1.0, 0.94, vivo);
  o += vec3(-0.042, 0.011, 0.040) * (1.0 - smoothstep(0.03, 0.46, l)) * smoothstep(0.0, 0.05, l + 0.02) + vec3(0.026, 0.006, -0.026) * smoothstep(0.34, 0.80, l); o = 0.012 + o * 0.988; return o; }
// Catmull-Rom en 5 lecturas (las esquinas pesan casi nada), acotado entre los cuatro píxeles vecinos con un pelo de margen
vec3 upscale(vec2 uv) {
  vec2 px = uv / uTexel, c = floor(px - 0.5) + 0.5, f = px - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2, t0 = (c - 1.0) * uTexel, t3 = (c + 2.0) * uTexel, t12 = (c + w2 / w12) * uTexel;
  vec4 s = vec4(texture2D(tEdges, vec2(t12.x, t0.y)).rgb, 1.0) * (w12.x * w0.y) + vec4(texture2D(tEdges, vec2(t0.x, t12.y)).rgb, 1.0) * (w0.x * w12.y)
    + vec4(texture2D(tEdges, t12).rgb, 1.0) * (w12.x * w12.y) + vec4(texture2D(tEdges, vec2(t3.x, t12.y)).rgb, 1.0) * (w3.x * w12.y) + vec4(texture2D(tEdges, vec2(t12.x, t3.y)).rgb, 1.0) * (w12.x * w3.y);
  ivec2 i = ivec2(c), m = textureSize(tEdges, 0) - 1;
  vec3 a = texelFetch(tEdges, clamp(i, ivec2(0), m), 0).rgb, b = texelFetch(tEdges, clamp(i + ivec2(1, 0), ivec2(0), m), 0).rgb, d = texelFetch(tEdges, clamp(i + ivec2(0, 1), ivec2(0), m), 0).rgb, e = texelFetch(tEdges, clamp(i + 1, ivec2(0), m), 0).rgb;
  vec3 lo = min(min(a, b), min(d, e)), hi = max(max(a, b), max(d, e)), mg = (hi - lo) * 0.10;
  vec3 r = clamp(s.rgb / s.a, max(lo - mg, 0.0), hi + mg); r *= r;
  return r / max(1.0 - dot(r, LUM), 0.015);
}
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main() {
  vec3 col = uSharp > 0.5 ? upscale(vUv) : uAA > 0.5 ? fxaa(vUv) : clamp(texture2D(tDiffuse, vUv).rgb, 0.0, 64.0);
  float l = dot(col, LUM);
  col = max(mix(vec3(l), col, uSat), 0.0);
  // viñeta sutil y redonda respecto al lado corto (no es una máscara: es la caída óptica de una lente)
  vec2 q = (vUv - 0.5) * vec2(max(uAspect, 1.0), max(1.0 / uAspect, 1.0)) * 2.0;
  float r = length(q) / 1.414;
  col *= 1.0 - uVig * smoothstep(0.35, 1.05, r);
#ifdef TONE_MAPPING
  col = toneMapping(col);
#endif
  gl_FragColor = linearToOutputTexel(vec4(col, 1.0));
  if (uCine > 0.0) { vec3 o = revela(gl_FragColor.rgb, gl_FragCoord.xy); float l = dot(o, vec3(0.299, 0.587, 0.114)), g = hash12(floor(gl_FragCoord.xy / 1.5) + uSeed) + hash12(floor(gl_FragCoord.xy / 1.5 + 0.5) + uSeed * 1.7) - 1.0; o += g * 0.021 * (1.0 - 0.75 * smoothstep(0.25, 0.9, l)); gl_FragColor.rgb = mix(gl_FragColor.rgb, clamp(o, 0.0, 1.0), uCine); }
  gl_FragColor.rgb += (hash12(gl_FragCoord.xy + uSeed) - 0.5) / 255.0;
}`,
};

export function createPost(THREE, renderer, scene, camera) {
  const cur = { ...POST_DEFAULTS };
  let pulse = 0;       // variación de exposición de los "momentos" (≤ 10 %)
  let pulseDecay = 1.5;
  let composer = null;
  let bloom = null;
  let final = null;
  let edges = null;    // pase y destino de `sharp`: solo existen mientras un escenario lo pide
  let edgesRT = null;
  let lente = null;    // objetivo de cine: solo existe mientras un escenario lo pide
  let bloomScale = 0.5;
  let bloomOn = true;
  let samples = 0;
  let w = 1;
  let h = 1;
  let dpr = 1;
  let seed = 0;

  const TM = { aces: THREE.ACESFilmicToneMapping, agx: THREE.AgXToneMapping, neutral: THREE.NeutralToneMapping };

  function build() {
    composer = new EffectComposer(renderer);
    composer.renderTarget2.samples = samples;
    composer.setPixelRatio(dpr);
    const rp = new RenderPass(scene, camera);
    bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), cur.bloomStrength, cur.bloomRadius, cur.bloomThreshold);
    const origSetSize = bloom.setSize.bind(bloom);
    bloom.setSize = (bw, bh) => { const k = bloomScale * Math.min(1, 2 / Math.max(1, dpr)); origSetSize(Math.max(32, Math.round(bw * k)), Math.max(32, Math.round(bh * k))); };      // por encima de DPR 2 el resplandor no crece (es suave: no se nota y no cuesta)
    bloom.enabled = bloomOn;
    // red de seguridad: un valor desorbitado (Inf de un escenario) no puede inundar la pantalla a través del bloom
    try {
      const hp = bloom.materialHighPassFilter;
      hp.fragmentShader = hp.fragmentShader.replace('vec4 texel = texture2D( tDiffuse, vUv );', 'vec4 texel = min( texture2D( tDiffuse, vUv ), vec4( 32.0 ) );');
      hp.needsUpdate = true;
    } catch { /* opcional */ }
    final = new ShaderPass(FINAL);
    final.uniforms.uTexel.value = new THREE.Vector2(1, 1);
    // último pase a pantalla sin intercambio: el segundo búfer del composer nunca llega a reservarse en la GPU
    final.needsSwap = false;
    composer.addPass(rp);
    composer.addPass(bloom);
    composer.addPass(final);
    composer.setSize(w, h);
  }

  /** Paso 1 de `sharp`: de la escena (ya con bloom) a edgesRT. Va justo antes del pase final, dentro del composer. */
  function buildEdges() {
    edges = new ShaderPass(EDGES);
    edges.needsSwap = false;
    edges.uniforms.uTexel.value = new THREE.Vector2(1, 1);
    edgesRT = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    edges.render = (rn, wb, rb) => {
      if (edgesRT.width !== rb.width || edgesRT.height !== rb.height) edgesRT.setSize(rb.width, rb.height);
      edges.uniforms.tDiffuse.value = rb.texture;
      rn.setRenderTarget(edgesRT);
      edges._fsQuad.render(rn);
    };
    composer.insertPass(edges, composer.passes.indexOf(final));
  }

  function ponLente() {
    for (const t of [composer.renderTarget1, composer.renderTarget2]) if (!t.depthTexture) { t.depthTexture = new THREE.DepthTexture(t.width, t.height, THREE.UnsignedIntType); t.dispose(); }
    lente = new Lente(THREE, camera); lente.o = { f: 50, n: 2.8, s: 4, h: 36 }; composer.insertPass(lente, composer.passes.indexOf(bloom));
  }
  function quitaLente() { if (!lente) return; composer?.removePass(lente); lente.dispose(); lente = null; }

  function dropEdges() {
    if (!edges) return;
    composer?.removePass(edges);
    edges.dispose();
    edgesRT.dispose();
    if (final) final.uniforms.tEdges.value = null;
    edges = null;
    edgesRT = null;
  }

  function teardown() {
    if (!composer) return;
    dropEdges(); quitaLente();
    for (const p of composer.passes) p.dispose?.();
    composer.renderTarget1.dispose();
    composer.renderTarget2.dispose();
    composer.dispose();
    composer = null;
    bloom = null;
    final = null;
  }

  const api = {
    /** Parámetros vigentes (solo lectura; usar set()). */
    get settings() { return cur; },
    get built() { return !!composer; },
    get target() { return composer ? composer.readBuffer : null; },
    /**
     * Ajustes del escenario, SIEMPRE dentro de POST_LIMITS: { toneMapping: 'aces'|'agx'|'neutral', exposure,
     * bloomStrength, bloomThreshold, bloomRadius, vignette, saturation }. Las claves que faltan no cambian.
     */
    set(o = {}) { return sanitizePost(cur, o); },
    reset() { Object.assign(cur, POST_DEFAULTS); pulse = 0; },
    /** Variación breve de exposición para un momento (|amount| ≤ 0,1; decae sola en ~decay s). Sin destellos. */
    pulse(amount, decay = 1.5) {
      const a = clamp(Number(amount) || 0, -POST_LIMITS.pulse, POST_LIMITS.pulse);
      if (Math.abs(a) > Math.abs(pulse)) pulse = a;
      pulseDecay = clamp(Number(decay) || 1.5, 0.3, 6);
    },
    /** on = bloom; scale = resolución relativa del bloom; msaa = muestras del destino de la escena (0 o 4). */
    configure(on, scale, msaa = 0) {
      const s = msaa | 0;
      const rebuild = !composer || s !== samples;
      bloomScale = scale || bloomScale;
      bloomOn = !!on;
      samples = s;
      if (rebuild) { teardown(); build(); } else {
        bloom.enabled = bloomOn;
        bloom.setSize(w * dpr, h * dpr);
      }
    },
    /** Libera los render targets (pausa larga en segundo plano); configure() los recrea. */
    release() { teardown(); },
    /** Tras recuperar un contexto WebGL perdido: suelta las referencias sin borrar objetos del contexto viejo. */
    forget() { composer = null; bloom = null; final = null; edges = null; edgesRT = null; lente = null; },
    setSize(cw, ch, pr) {
      w = cw; h = ch; dpr = pr;
      if (composer) { composer.setPixelRatio(pr); composer.setSize(cw, ch); }
    },
    /** dt (s) · extra = { desat (0..1, pausa), exposureMul } */
    render(dt, desat = 0, exposureMul = 1) {
      pulse *= Math.exp(-dt * (3 / pulseDecay));
      if (Math.abs(pulse) < 1e-4) pulse = 0;
      const tm = TM[cur.toneMapping] ?? THREE.ACESFilmicToneMapping;
      if (renderer.toneMapping !== tm) renderer.toneMapping = tm;
      renderer.toneMappingExposure = Math.min(POST_LIMITS.exposure[1], cur.exposure * (1 + pulse) * exposureMul);
      if (!composer) { renderer.render(scene, camera); return; }
      bloom.strength = cur.bloomStrength;
      bloom.radius = cur.bloomRadius;
      bloom.threshold = cur.bloomThreshold;
      bloom.enabled = bloomOn && cur.bloomStrength > 0.001;
      const u = final.uniforms;
      u.uVig.value = cur.vignette;
      u.uSat.value = cur.saturation * (1 - 0.35 * clamp(desat, 0, 1));
      u.uAspect.value = w / Math.max(1, h);
      seed = (seed + 17.17) % 1000;
      u.uSeed.value = seed;
      u.uAA.value = cur.fxaa > 0.5 ? 1 : 0;
      u.uCine.value = cur.cine;
      const conLente = cur.lenF > 0 && samples === 0 && bloomOn; if (conLente && !lente) ponLente(); else if (!conLente && lente) quitaLente(); if (lente) { const o = lente.o; o.f = cur.lenF; o.n = cur.lenN; o.s = cur.lenS; o.h = cur.lenH; }
      const sharp = cur.sharp > 0.5;
      if (sharp && !edges) buildEdges(); else if (!sharp && edges) dropEdges();
      u.uSharp.value = sharp ? 1 : 0;
      const rt = composer.readBuffer;
      u.uTexel.value.set(1 / Math.max(1, sharp ? rt.width : Math.round(w * dpr)), 1 / Math.max(1, sharp ? rt.height : Math.round(h * dpr)));
      if (sharp) { u.tEdges.value = edgesRT.texture; edges.uniforms.uTexel.value.copy(u.uTexel.value); edges.uniforms.uAA.value = u.uAA.value; }
      composer.render(dt);
    },
    dispose() { teardown(); },
  };
  return api;
}
