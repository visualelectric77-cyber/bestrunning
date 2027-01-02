// RITMUP · escenario «Lucía nueva (beta)». GENERADO por tools/lucia-lab/herramientas/a-la-app.py: no editar aquí. La coach, una robot de carcasas duras, corre DE FRENTE en su cinta,
// en una sala oscura de hojas de luz del color de la zona. Entorno estático (luz horneada en Blender); lo único vivo
// es ella: 18 piezas rígidas movidas por gait.js (zancada a la velocidad real, pies clavados a la banda).
//   · velocidad del tramo → cadencia, zancada y braceo            · zona → color de las hojas de luz y de sus filos
//   · cuenta atrás 3-2-1 → brazo arriba y dígito en el visor      · voz de la coach → ecualizador del visor y cabeceo
// No toca el audio: la voz llega como evento ('voice', { level } o { env, dur }) desde quien sabe qué clip suena.
import { gaitParams, PARTS } from './lucia/gait.js';
import { createBody } from './lucia2/body.js';
import { createRoom } from './lucia2/room.js';
import { worldUrl } from './kit/world.js';
import { LOGO } from '../../../ui/intro-logo.js';
import { breathBeat } from '../../hud-lucia.js';
import { breathSync, breathCarry, breathLead } from '../../../training/breath.js';

export const meta = {
  id: 'lucia',
  name: 'Lucía',
  description: 'Tu coach corre contigo, de frente, en una cinta de luz: su zancada es tu velocidad.',
};

const base = () => (globalThis.__LUCIA_ASSETS || worldUrl('lucia', ''));
const BELT_Z = 0.16;                 // altura de la banda sobre el suelo (m)
const NB = PARTS.length;
const BARS = 9;

const CHAR_VERT = /* glsl */ `
uniform mat4 uBone[${NB}];
attribute vec4 aInfo;                // pieza, material, oclusión, – (0..1)
attribute vec2 aUv;
varying vec3 vN, vW, vL;
varying float vMat, vAO;
varying vec2 vUv;
void main() {
  int bi = int(aInfo.x * 255.0 + 0.5);
  mat4 B = uBone[bi];
  vec4 lp = B * vec4(position, 1.0);
  vec4 wp = modelMatrix * lp;
  vL = lp.xyz; vW = wp.xyz;
  vN = normalize(mat3(modelMatrix) * (mat3(B) * normal));
  vMat = aInfo.y * 255.0; vAO = aInfo.z; vUv = aUv;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

// Entorno de la sala para los reflejos. Con la luz horneada: un panorama con DOS grupos (R = luz blanca, G = luz de
// zona, que se tiñe en vivo) en tres niveles de desenfoque. Sin él (o mientras carga): un entorno analítico parecido.
const ENV = /* glsl */ `
uniform sampler2D uEnv;              // atlas: nítido arriba (½ alto), medio y difuso debajo
uniform float uEnvOn, uWhiteK, uZoneK, uEnvGain;
uniform vec3 uZone;
const float PI = 3.14159265;
vec2 eqUv(vec3 d) { return vec2(atan(-d.x, d.z) / (2.0 * PI) + 0.5, acos(clamp(d.y, -1.0, 1.0)) / PI); }   // centro = delante de ella (+Z)
vec2 envAnalytic(vec3 d, float blur) {
  float w = 0.06 + blur * 0.6;
  float top = smoothstep(0.55 - w, 0.95, dot(d, normalize(vec3(-0.30, 0.78, 0.55)))) * 3.2;       // caja de luz
  top += smoothstep(0.80 - w, 1.0, d.y) * 1.6;                                                      // cenital
  float az = abs(atan(d.x, -d.z));                                                                  // 0 = detrás de ella
  float side = smoothstep(w + 0.35, 0.0, abs(az - 0.62)) * smoothstep(-0.25 - w, 0.1, d.y) * smoothstep(0.75 + w, 0.35, d.y);
  float fl = smoothstep(0.0, -0.5, d.y) * 0.05;
  return vec2(top + 0.012, side * 4.5 + fl + 0.01) * 0.2;
}
vec2 envRG(vec3 d, float rough) {
  if (uEnvOn < 0.5) return envAnalytic(d, rough);
  vec2 uv = eqUv(d);
  uv.x = clamp(uv.x, 0.004, 0.996); uv.y = clamp(uv.y, 0.006, 0.994);
  vec2 a = texture2D(uEnv, vec2(uv.x, uv.y * 0.5)).rg;                              // nítido
  vec2 b = texture2D(uEnv, vec2(uv.x * 0.5, 0.5 + uv.y * 0.25)).rg;                 // medio
  vec2 c = texture2D(uEnv, vec2(0.5 + uv.x * 0.25, 0.5 + uv.y * 0.125)).rg;         // difuso (irradiancia)
  a = a * a * uEnvGain; b = b * b * uEnvGain; c = c * c * uEnvGain;
  // por debajo del horizonte el panorama son las líneas finas del suelo y de la cinta: reflejadas nítidas sobre una pieza
  // curva (el mentón del casco, un muslo) se leían como costuras o vetas; ahí el reflejo va siempre desenfocado
  float t = clamp(max(rough, 0.5 * smoothstep(0.10, -0.30, d.y)) * 2.0, 0.0, 2.0);
  return t < 1.0 ? mix(a, b, t) : mix(b, c, t - 1.0);
}
vec3 envCol(vec3 d, float rough) { vec2 e = envRG(d, rough); return vec3(e.r * uWhiteK) + uZone * (e.g * uZoneK); }
// LUZ DE CINE (v25): una luz principal blanca y cálida —la caja de luz de delante, arriba y a un lado— que modela el
// volumen (un lado claro, el otro cae a la sombra teñida del color del tramo) y dos contras desde detrás, del color
// del tramo (las hojas de luz), que recortan la silueta contra el fondo. Sin luces de three ni mapas de sombras:
// todo analítico. uCine = 0 deja la luz de antes.
uniform float uCine, uFill, uRim;   // uFill: cuánto relleno de la sala queda en la sombra · uRim: fuerza de las contras
uniform vec3 uKeyDir, uKeyCol;       // hacia dónde está la luz principal (mundo) y su color × intensidad
uniform vec2 uSBox;                  // lo que ocupa su luminaria vista desde Lucía (1 / tangente del semiángulo, a lo ancho y a lo alto): lo pone room.js desde la sala
float keyWrap(vec3 N) { float k = clamp((dot(N, uKeyDir) + 0.15) / 1.15, 0.0, 1.0); return k * k; }
float keySpec(vec3 N, vec3 V, float p) { return pow(max(dot(N, normalize(uKeyDir + V)), 0.0), p); }
// v26 · la CAJA DE LUZ reflejada: la principal no es un punto, es un rectángulo de 2 × 3 m a 2,2 m (más alto que ancho).
// En una pieza curva y lacada se ve como en una foto de estudio: un rectángulo blando en el casco, una tira a lo largo de
// brazos y piernas. s = lo blando del borde (0,2 laca brillante … 0,5 satinada).
float softbox(vec3 R, float s) {
  float c = dot(R, uKeyDir); if (c < 0.2) return 0.0;
  vec3 bu = normalize(cross(vec3(0.0, 1.0, 0.0), uKeyDir)), bw = cross(uKeyDir, bu);
  vec2 q = abs(vec2(dot(R, bu), dot(R, bw))) / c * uSBox;
  vec2 e = 1.0 - smoothstep(vec2(1.0 - s), vec2(1.0 + s), q);
  return e.x * e.y;
}
// v27 · el CONTRALUZ del fondo del pasillo visto en una pieza lacada: se refleja donde la superficie se pone de canto
// (el contorno de hombros, brazos, cintura y piernas), más blanco que las contras de las hojas
uniform float uStage;
// v36 (boceto) · EL FOCO DEL FONDO como luz de verdad: una sola fuente fija al fondo del pasillo (detrás de Lucía, algo alta).
// uSun = cuánto ilumina (0 = como antes: solo se veía su halo, siempre detrás de ella según la cámara).
uniform float uSun;
uniform vec3 uSunDir;                // del pecho de Lucía al foco, en el mundo (lo pone room.js cada fotograma desde el sitio de la lámpara)
float sunWrap(vec3 N) { float k = clamp((dot(N, uSunDir) + 0.10) / 1.10, 0.0, 1.0); return k * k; }
float sunSpec(vec3 R, float p) { return pow(max(dot(R, uSunDir), 0.0), p); }
float backRim(vec3 R, float nv) { float c = max(dot(R, vec3(0.0, 0.10, -0.995)), 0.0); c *= c; return c * c * c * (0.10 + 0.90 * pow(1.0 - nv, 2.5)); }
float kick(vec3 N, float nv) {
  float a = max(dot(N, vec3(-0.80, 0.12, -0.585)), 0.0), b = max(dot(N, vec3(0.80, 0.12, -0.585)), 0.0);
  return (a * a + b * b) * pow(1.0 - nv, 2.0);
}
`;

const CHAR_FRAG = /* glsl */ `
precision highp float;
uniform float uGlow, uTime, uTalk, uDigit, uDigitK, uBlink, uDebug;
uniform float uBars[${BARS}];
uniform vec3 uVozCol;
varying vec3 vN, vW, vL;
varying float vMat, vAO;
varying vec2 vUv;
${'ENV_CHUNK'}
float seg(vec2 p, vec2 a, vec2 b, float w) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return 1.0 - smoothstep(w, w * 1.6, length(pa - ba * h)); }
// dígito de 7 segmentos (para la cuenta atrás en el visor). p en −1..1
float digit(vec2 p, float n) {
  float w = 0.13;
  float A = seg(p, vec2(-0.45, 0.9), vec2(0.45, 0.9), w), B = seg(p, vec2(0.5, 0.82), vec2(0.5, 0.08), w), C = seg(p, vec2(0.5, -0.08), vec2(0.5, -0.82), w);
  float D = seg(p, vec2(-0.45, -0.9), vec2(0.45, -0.9), w), E = seg(p, vec2(-0.5, -0.08), vec2(-0.5, -0.82), w), F = seg(p, vec2(-0.5, 0.82), vec2(-0.5, 0.08), w), G = seg(p, vec2(-0.42, 0.0), vec2(0.42, 0.0), w);
  if (n < 1.5) return max(B, C);
  if (n < 2.5) return max(max(max(A, B), max(G, E)), D);
  return max(max(max(A, B), max(G, C)), D);
}
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  if (!gl_FrontFacing) N = -N;
  float nv = clamp(dot(N, V), 0.0, 1.0);
  vec3 R = reflect(-V, N);
  int m = int(vMat + 0.5);
  float ao = smoothstep(0.08, 0.92, vAO);
  float fres = pow(1.0 - nv, 5.0);
  vec3 col;
  if (m == 0) {                                   // carcasa perla: difuso claro + barniz
    vec3 alb = mix(vec3(0.80, 0.79, 0.80), vec3(0.72, 0.76, 0.84), fres * 0.8);     // perla: vira a frío en los bordes
    vec3 dif = envCol(N, 1.0) * alb * (0.26 + 0.74 * ao);
    float so = mix(0.30, 1.0, ao);
    vec3 coat = envCol(R, 0.05) * (0.05 + 0.95 * fres) * so * 1.15;                  // barniz
    vec3 sheen = envCol(R, 0.40) * 0.085 * so;                                       // la laca de debajo
    col = min(dif + coat + sheen, vec3(1.08));          // sin destellos: el brillo del barniz no dispara el resplandor
  } else if (m == 1 || m == 2) {                  // grafito de las juntas (metal)
    vec3 f0 = m == 1 ? vec3(0.22, 0.225, 0.24) : vec3(0.36, 0.37, 0.39);
    float so = mix(0.25, 1.0, ao);
    col = min(envCol(R, m == 1 ? 0.34 : 0.24) * (f0 + (1.0 - f0) * fres) * so + envCol(N, 1.0) * 0.01 * ao, vec3(0.9));
  } else if (m == 3) {                            // suela
    col = envCol(N, 1.0) * vec3(0.02) * ao + envCol(R, 0.5) * (0.03 + 0.5 * fres) * ao;
  } else if (m == 4) {                            // visor: vidrio negro con una pantalla dentro
    vec3 glass = envCol(R, 0.03) * (0.06 + 0.94 * fres);
    vec2 p = vec2(vUv.x * 2.0 - 1.0, vUv.y * 2.0 - 1.0);         // −1..1 a lo ancho del arco y en altura
    float asp = 5.4;                                             // el visor es mucho más ancho que alto
    float scr = 0.0;
    // en silencio: una línea que respira (y parpadea)
    float line = (1.0 - smoothstep(0.10, 0.20, abs(p.y + 0.02))) * (1.0 - smoothstep(0.30, 0.44, abs(p.x)));
    scr += line * (0.55 + 0.25 * sin(uTime * 1.3)) * (1.0 - uTalk) * (1.0 - uDigitK) * (1.0 - uBlink);
    // hablando: ecualizador
    float bx = (p.x / 0.46) * 0.5 + 0.5;
    if (bx > 0.0 && bx < 1.0) {
      float fi = floor(bx * ${BARS}.0); int i = int(fi);
      float h = 0.0;
      for (int k = 0; k < ${BARS}; k++) if (k == i) h = uBars[k];
      float cx = abs(fract(bx * ${BARS}.0) - 0.5);
      float bar = (1.0 - smoothstep(0.26, 0.34, cx)) * (1.0 - smoothstep(h * 0.78 + 0.06, h * 0.78 + 0.14, abs(p.y)));
      scr += bar * uTalk * (1.0 - uDigitK);
    }
    // cuenta atrás: 3 · 2 · 1
    scr += digit(vec2(p.x * asp / 1.9, p.y * 1.25), uDigit) * uDigitK;
    col = glass + uVozCol * scr * 2.4;
  } else if (m == 6) {                            // embellecedores: metal champán pulido
    vec3 f0 = vec3(0.92, 0.70, 0.52);
    col = min(envCol(R, 0.2) * (f0 + (1.0 - f0) * fres) * mix(0.3, 1.0, ao) * 1.1 + f0 * envCol(N, 1.0) * 0.05, vec3(1.05));
  } else {                                        // filos de luz del color de la zona
    col = uZone * uGlow * (0.75 + 0.25 * nv);
  }
  gl_FragColor = vec4(col, 1.0);
  OUTPUT_CHUNK
}`;

async function loadBin(THREE, url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`lucia: no se pudo cargar ${url}`);
  const buf = await r.arrayBuffer();
  const dv = new DataView(buf);
  const hl = dv.getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  const off = 4 + hl, n = head.count, st = head.stride;
  const pos = new Float32Array(n * 3), nor = new Int8Array(n * 3), info = new Uint8Array(n * 4), uv = new Uint8Array(n * 2);
  const d = new DataView(buf, off, n * st);
  const k = head.posScale / 32767;
  for (let i = 0; i < n; i++) {
    const o = i * st;
    pos[i * 3] = d.getInt16(o, true) * k; pos[i * 3 + 1] = d.getInt16(o + 2, true) * k; pos[i * 3 + 2] = d.getInt16(o + 4, true) * k;
    nor[i * 3] = d.getInt8(o + 8); nor[i * 3 + 1] = d.getInt8(o + 9); nor[i * 3 + 2] = d.getInt8(o + 10);
    info[i * 4] = d.getUint8(o + 11); info[i * 4 + 1] = d.getUint8(o + 12); info[i * 4 + 2] = d.getUint8(o + 13);
    uv[i * 2] = d.getUint8(o + 14); uv[i * 2 + 1] = d.getUint8(o + 15);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true));
  g.setAttribute('aInfo', new THREE.BufferAttribute(info, 4, true));
  g.setAttribute('aUv', new THREE.BufferAttribute(uv, 2, true));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(buf.slice(off + n * st, off + n * st + head.index * 4)), 1));
  return { geo: g, head };
}

const MODELO = () => { try { return Number(globalThis.__LUCIA_MODEL ?? (globalThis.localStorage?.getItem('ritmup.lucia.modelo') === '6' ? 6 : 5)) === 6 ? 6 : 5; } catch { return 5; } };

export async function createTheme(ctx) {
  const { THREE, root, rig, post, util } = ctx;
  const { clamp, clamp01, damp, smoothstep } = util;
  const B = base();

  post.set({ toneMapping: 'aces', exposure: 0.95, bloomStrength: 0.27, bloomThreshold: 0.93, bloomRadius: 0.4, vignette: 0.32, saturation: 1.03, fxaa: globalThis.__NO_FXAA ? 0 : 1, sharp: MODELO() === 6 ? globalThis.__LUCIA_SHARP ?? 1 : 0 });   // fxaa: bordes de Lucía sin escalera (postfx.js)
  if (globalThis.__LUCIA_VIEW) post.set({ bloomStrength: 0, vignette: 0 });      // vistas de revisión: sin resplandor
  ctx.scene.background = new THREE.Color('#020304');

  // escenario: los datos vienen en los ejes de Blender (Z arriba, ella mira a −Y); aquí se giran (Y arriba, mira a +Z)
  const stage = new THREE.Group();
  stage.rotation.x = -Math.PI / 2;
  root.add(stage);

  const zone = new THREE.Color();
  const envU = { uEnv: { value: null }, uEnvOn: { value: 0 }, uWhiteK: { value: 0.33 }, uZoneK: { value: 0.30 }, uEnvGain: { value: 64 }, uZone: { value: zone },
    uStage: { value: 1 }, uSun: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 0.141, -0.990) }, uCine: { value: 1 }, uFill: { value: 0.20 }, uRim: { value: 2.4 }, uKeyDir: { value: new THREE.Vector3(0.74, 0.52, 0.42).normalize() }, uSBox: { value: new THREE.Vector2(2.20, 1.45) }, uKeyCol: { value: new THREE.Vector3(0.80, 0.735, 0.655) } };
  const KEY0 = new THREE.Vector3(0.80, 0.735, 0.655);
  const charU = {
    ...envU,
    uGlow: { value: 1.5 }, uTime: { value: 0 }, uLevel: { value: 0 }, uBpm: { value: 0 }, uHrPh: { value: 0 }, uBeatP: { value: 0 }, uEffort: { value: 0 }, uBreath: { value: 0 }, uLung: { value: 0 }, uBrOn: { value: 0 }, uBrN: { value: new THREE.Vector3(0, 0, 0) },
    uHrCol: { value: new THREE.Color('#30D158') }, uTalk: { value: 0 }, uDigit: { value: 3 }, uDigitK: { value: 0 }, uBlink: { value: 0 },
    uBars: { value: new Float32Array(BARS) }, uVozCol: { value: new THREE.Color(0.85, 0.95, 1.0) }, uLook: { value: new THREE.Vector2() }, uSmile: { value: 0 },
    uIgnite: { value: 0 }, uSpd: { value: new THREE.Vector3(-1, 0, 0) }, uSpdK: { value: 0 },
  };
  // el cuerpo: malla con esqueleto y animaciones (body.js)
  // modelo: 5 = la Lucía de siempre · 6 = la nueva (piezas de nácar sobre piel de cobre). Laboratorio: __LUCIA_MODEL; app: interruptor
  // «Lucía nueva (beta)» → localStorage 'ritmup.lucia.modelo' = '6'.
  const MODEL = MODELO();
  const NAVE = (globalThis.__LUCIA_SALA ?? (MODEL === 6 ? 'nave' : '')) === 'nave';      // la Lucía nueva corre en la nave; __LUCIA_SALA = '' la deja en la sala v41
  const body = await createBody(ctx, { base: B, ENV, U: charU, model: MODEL });
  const actor = new THREE.Group();          // Lucía sobre la banda
  actor.position.set(0, 0.05, BELT_Z);
  actor.add(body.mesh); stage.add(actor);
  const invActor = new THREE.Matrix4();
  // CUESTA (v29): en los tramos con pendiente la cinta se inclina (gira sobre su eje trasero, sube por delante, a la
  // velocidad de una cinta de verdad: ~1 % por segundo) y Lucía sube con ella y recoloca el cuerpo (body.slopeFit).
  // El ángulo se dibuja un 25 % mayor que el real para que se lea en pantalla (10 % = 7°). `__LUCIA_INCL` = % a mano.
  const slope = { pct: 0, deg: 0, rise: 0, con: null };
  const PIV = [1.25, 0.10];      // eje trasero de la cinta (fondo, altura) en la sala
  const tiltObj = (o, y0, z0, rx0, py, pz, a) => { const c = Math.cos(a), sn = Math.sin(a), dy = y0 - py, dz = z0 - pz; o.position.y = py + dy * c + dz * sn; o.position.z = pz - dy * sn + dz * c; o.rotation.x = rx0 - a; };

  // sala (luz horneada) — se monta en room.js si está el horneado; si no, un suelo y una banda de respaldo
  let room = null;
  try {
    if (globalThis.__LUCIA_SALA !== 'sin') room = await createRoom(ctx, { base: B, stage, envU, zone, BELT_Z, ENV, nave: NAVE });
  } catch (e) { if (NAVE) throw e; console.warn('lucia: sin sala horneada', e?.message || e); }      // sin la nave no hay Lucía nueva: la app pone la de siempre
  if (!room) {
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshBasicMaterial({ color: 0x07080a }));
    stage.add(fl);
    const belt = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 2.1), new THREE.MeshBasicMaterial({ color: 0x101114 }));
    belt.position.set(0, 0.15, BELT_Z); stage.add(belt);
  }

  // envolventes de la voz de la coach (un nivel por clip, 30 por segundo): solo lectura, no toca el audio
  let VOZ = null;
  fetch(B + 'voz2.json').then((r) => (r.ok ? r.json() : null)).then((j) => { VOZ = j; }).catch(() => {});
  function phraseEnv(ids) {
    let dur = 0; const env = []; const rate = VOZ?.rate || 30;
    for (const id of ids) {
      const c = VOZ?.clips?.[id];
      if (!c) { dur += 1.1; for (let k = 0; k < Math.round(1.1 * rate); k++) env.push(110 + 60 * Math.sin(k * 0.9)); continue; }
      const b = atob(c[1]); for (let k = 0; k < b.length; k++) env.push(b.charCodeAt(k));
      dur += c[0]; const n = Math.round(dur * rate); while (env.length < n) env.push(0); env.length = n;
    }
    return { dur, env, rate };
  }

  // CONSOLA de la cinta: una pieza de vidrio negro de cantos redondos, inclinada hacia ella, con el LOGOTIPO OFICIAL de la
  // app («Curva», la misma geometría que js/ui/wordmark.js) encendido en el frente y un filo de luz del tramo arriba.
  // Envuelve la placa pequeña de la sala horneada (no hay que volver a hornear).
  const conU = { ...envU, uLogo: { value: null }, uK: { value: 1 }, uEdge: { value: 0 } };
  try {
    const [vx, vy, vw, vh] = LOGO.viewBox, CW = 1024, CH = Math.round(CW * vh / vw);
    const cv = document.createElement('canvas'); cv.width = CW; cv.height = CH;
    const g2 = cv.getContext('2d'); g2.translate(CW * 0.04, CH * 0.04); g2.scale(0.92 * CW / vw, 0.92 * CW / vw); g2.translate(-vx, -vy);      // con margen transparente
    g2.fillStyle = '#ffffff'; g2.fill(new Path2D(LOGO.r.white), 'evenodd');
    g2.fillStyle = LOGO.ember; g2.fill(new Path2D(LOGO.r.ember));
    g2.fillStyle = '#ffffff';
    for (const l of LOGO.letters) { g2.save(); g2.translate(l.x, 0); g2.fill(new Path2D(l.d), 'evenodd'); g2.restore(); }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.generateMipmaps = true;
    conU.uLogo.value = tex;
    const W2 = 0.195, H2 = 0.058, RR = 0.024, sh = new THREE.Shape();
    sh.moveTo(-W2 + RR, -H2); sh.lineTo(W2 - RR, -H2); sh.quadraticCurveTo(W2, -H2, W2, -H2 + RR); sh.lineTo(W2, H2 - RR);
    sh.quadraticCurveTo(W2, H2, W2 - RR, H2); sh.lineTo(-W2 + RR, H2); sh.quadraticCurveTo(-W2, H2, -W2, H2 - RR); sh.lineTo(-W2, -H2 + RR); sh.quadraticCurveTo(-W2, -H2, -W2 + RR, -H2);
    const cg = new THREE.ExtrudeGeometry(sh, { depth: 0.044, bevelEnabled: true, bevelThickness: 0.007, bevelSize: 0.007, bevelSegments: 4, curveSegments: 10 });
    cg.translate(0, 0, -0.022);
    const con = new THREE.Mesh(cg, new THREE.ShaderMaterial({
      uniforms: conU,
      vertexShader: 'varying vec3 vN, vW, vL; void main() { vL = position; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `precision highp float; ${ENV}
        uniform sampler2D uLogo; uniform float uK, uEdge; varying vec3 vN, vW, vL;
        void main() {
          vec3 N = normalize(vN), V = normalize(cameraPosition - vW), R = reflect(-V, N);
          float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);
          vec3 col = envCol(R, 0.22) * (0.045 + 0.955 * fres) * 0.85 + envCol(N, 1.0) * 0.010;
          float front = smoothstep(0.019, 0.0215, vL.z);
          // el logotipo: 25 cm de ancho, centrado (un pelo por encima del centro por la «p»)
          vec2 uv = vec2(vL.x / 0.272 + 0.5, 0.5 + (vL.y - 0.003) / (0.272 * ${(vh / vw).toFixed(5)}));
          vec4 lg = texture2D(uLogo, clamp(uv, 0.0, 1.0));      // (sin condicional: en el borde elegía mal el nivel de detalle y dibujaba un marco)
          col += lg.rgb * lg.a * front * (0.50 + 0.35 * uK);
          // filo de luz del tramo en el canto de arriba, y un pulso en cada cambio
          float top = smoothstep(0.053, 0.0575, vL.y) * (1.0 - smoothstep(0.150, 0.170, abs(vL.x)));
          col += uZone * top * (1.3 + 2.2 * uEdge) * uK;
          gl_FragColor = vec4(col, 1.0); ${ctx.shaders.OUTPUT}
        }`,
    }));
    con.position.set(0, BELT_Z + 0.805, 0.9365); con.rotation.x = -0.10; con.renderOrder = 2; root.add(con); slope.con = con;
  } catch (e) { console.warn('lucia: consola', e?.message || e); }

  // ESTELAS del modo sprint: de las manos y los pies sale una cinta de luz que se va hacia atrás a la velocidad de la
  // banda (como si ella avanzara y la luz se quedara en el aire). Solo en los tramos rápidos; nunca con «reducir movimiento».
  const TRN = 30, trails = [];
  const trU = { uCol: { value: zone }, uK: { value: 0 } };
  try {
    const tmat = new THREE.ShaderMaterial({
      uniforms: trU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'attribute vec2 aA; varying vec2 vA; void main() { vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uCol; uniform float uK; varying vec2 vA;
        void main() { float e = 1.0 - vA.y * vA.y; gl_FragColor = vec4(mix(uCol, vec3(1.0), 0.35 * vA.x) * vA.x * e * e * uK * 1.9, 1.0); ${ctx.shaders.OUTPUT} }`,
    });
    for (const [bn, w0] of [['hand_l', 0.011], ['hand_r', 0.011], ['ball_l', 0.015], ['ball_r', 0.015]]) {
      const bi = body.byName[bn]; if (bi == null) continue;
      const pos = new Float32Array(TRN * 6), aA = new Float32Array(TRN * 4), idx = [];
      for (let i = 0; i < TRN; i++) { const u = i / (TRN - 1), a = Math.pow(1 - u, 2.0) * Math.min(1, i / 3); aA.set([a, -1, a, 1], i * 4); }
      for (let i = 0; i < TRN - 1; i++) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
      const tg = new THREE.BufferGeometry();
      const pa = new THREE.BufferAttribute(pos, 3); pa.setUsage(THREE.DynamicDrawUsage);
      tg.setAttribute('position', pa); tg.setAttribute('aA', new THREE.BufferAttribute(aA, 2)); tg.setIndex(idx);
      const tm = new THREE.Mesh(tg, tmat); tm.frustumCulled = false; tm.renderOrder = 7; tm.visible = false; root.add(tm);
      trails.push({ bone: body.bones[bi], pts: new Float32Array(TRN * 3), pos, pa, mesh: tm, w0, on: false });
    }
  } catch (e) { console.warn('lucia: estelas', e?.message || e); }
  const trP = new THREE.Vector3(), trD = new THREE.Vector3(), trC = new THREE.Vector3(), trS = new THREE.Vector3();
  let hum = null, fuera = false, eco = 0;      // la Lucía humana, si va puesta · el mundo ya se ha cerrado
  function updateTrails(k, vms, dt) {
    trU.uK.value = k;
    for (const t of trails) {
      const vis = k > 0.02; t.mesh.visible = vis;
      if (!vis) { t.on = false; continue; }
      trP.setFromMatrixPosition(t.bone.matrixWorld); root.worldToLocal(trP);
      const P = t.pts;
      if (!t.on) { for (let i = 0; i < TRN; i++) { P[i * 3] = trP.x; P[i * 3 + 1] = trP.y; P[i * 3 + 2] = trP.z; } t.on = true; }
      else {
        for (let i = TRN - 1; i > 0; i--) { P[i * 3] = P[i * 3 - 3]; P[i * 3 + 1] = P[i * 3 - 2]; P[i * 3 + 2] = P[i * 3 - 1] - vms * dt * 0.8; }
        P[0] = trP.x; P[1] = trP.y; P[2] = trP.z;
      }
      trC.copy(ctx.camera.position); root.worldToLocal(trC);
      for (let i = 0; i < TRN; i++) {
        const a = Math.max(0, i - 1) * 3, b = Math.min(TRN - 1, i + 1) * 3, o = i * 3;
        trD.set(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]);
        trS.set(trC.x - P[o], trC.y - P[o + 1], trC.z - P[o + 2]).cross(trD);
        const l = trS.length() || 1, w = t.w0 * (1 - 0.6 * i / (TRN - 1)) / l;
        t.pos[i * 6] = P[o] + trS.x * w; t.pos[i * 6 + 1] = P[o + 1] + trS.y * w; t.pos[i * 6 + 2] = P[o + 2] + trS.z * w;
        t.pos[i * 6 + 3] = P[o] - trS.x * w; t.pos[i * 6 + 4] = P[o + 1] - trS.y * w; t.pos[i * 6 + 5] = P[o + 2] - trS.z * w;
      }
      t.pa.needsUpdate = true;
    }
  }

  // versión deportiva: el nombre en la cinturilla de la malla, como en una prenda de verdad (un rótulo pequeño cosido al
  // hueso de la cintura; solo si el cuerpo trae ropa)
  if (body.head.kit) {
    try {
      const tag = ctx.textPlane('RITMUP', { size: 64, weight: 800, tracking: 0.30, height: 0.0100, intensity: 0.5, pad: 0.2 });
      const holder = new THREE.Group(); holder.rotation.x = Math.PI / 2; holder.position.set(0, -0.1125, body.head.kit.zTop - 0.0135);
      holder.add(tag); tag.renderOrder = 6;
      body.mesh.add(holder); body.mesh.updateMatrixWorld(true);
      body.bones[body.byName.spine_01].attach(holder);
    } catch { /* sin rótulo */ }
  }

  // ── estado vivo
  const P = {};
  const out = new Float32Array(NB * 16);
  let v = 0, phase = 0.1, portrait = true, hudVersion = -1, started = false, lite = 0;
  let talk = 0, talkT = 0, voice = null, voiceT0 = 0, level = 0, nodPh = 0;
  let cd = 0, cdN = 3, cdHold = 0, gateFlash = 0, blinkT = 4.4, lookX = 0;
  let gKind = 'talk', gW = 0, gPh = 0, gNum = 0;
  const gest = { kind: 'talk', w: 0, t: 0, n: 0 };
  // tu pulso (evento 'hr' { bpm, zone 1–5, max }): Lucía es tu avatar — marcador en el pecho, color de tu zona, respiración y cansancio
  const HRC = ['#64D2FF', '#64D2FF', '#30D158', '#FFD60A', '#FF9F0A', '#FF375F'].map((h) => new THREE.Color(h));
  // guía de respiración (evento 'breath' { id, in, out, per }): tantos pasos cogiendo aire · tantos soltándolo. Con la guía
  // encendida Lucía respira a ESE ritmo (pecho, hombros, barra de su pantalla y la luz del pecho); sin ella, con tu pulso.
  const brg = { on: false, w: 0, in: 3, out: 3, per: 2.2, u: 0, lung: 0, steps: 0, s0: 0, key: '', beat: '', own: false };      // own: a tu ritmo medido (per manda), no al de las pisadas
  const hr = { bpm: 0, target: 0, zone: 0, max: 0, ph: 0, effort: 0, breath: 0, st: '', stT: 0, was: '', wasT: 0, react: 99 };
  // gestos sin voz, solo cuando significan algo: tu pulso lleva un rato fuera de zona (o acaba de volver), respirar hondo
  // en la vuelta a la calma y celebrar al acabar. La voz manda siempre: si la coach habla, su gesto pasa por delante.
  const auto = { kind: 'talk', t: 9, dur: 0 }; let autoN = 0;
  const fire = (kind, dur) => { if (auto.t < auto.dur) return false; auto.kind = kind; auto.t = 0; auto.dur = dur; return true; };
  const lift = { t: 9, dur: 0, ang: 150, flex: 12, open: 1, pump: 0, v: 0, next: 10, kind: 'breath' };
  const raiseArms = (o) => { if (lift.t < lift.dur) return; Object.assign(lift, { t: 0, pump: 0, ...o }); };
  // FINAL DE LA CLASE (v47, 8 dic 2026). Nacho: «lo que tenemos ahora está roto, se le meten las manos en el pecho». Fuera las
  // celebraciones calculadas (puños arriba, aplausos, puño al pecho). Ahora es movimiento capturado de una mujer de verdad
  // (final.bin, herramientas/mocap-final.py): mientras la cinta frena te enseña la palma, TE CHOCA LA MANO contra la pantalla
  // (la sala late con el golpe), te saluda y se queda esperando, recuperando el aire. Nada pasa por delante del pecho.
  const HIT = 2.80;                                         // el choque (s desde el final), como `hit` en final.bin
  const cheer = { t: 1e6, w: 0, k: 0, l: [0, 0, 0, 0], r: [0, 0, 0, 0], arch: 0, sh: 0, head: 0, sway: 0, pump: 0, fl: 0, fr: 0, pose: false };
  const fin = { t: 0, k: 0, open: 0 };
  const cheerAt = (t) => {
    cheer.k = t < 1e5 ? smoothstep(0.95, 1.6, t) : 0; cheer.w = smoothstep(0, 0.7, t) * (t < 1e5 ? 1 : 0);
    fin.t = t; fin.k = cheer.k; fin.open = smoothstep(1.5, 1.85, t) * (1 - smoothstep(5.1, 5.6, t));
    cheer.head = t < 1e5 ? -5 * Math.exp(-Math.pow((t - 0.55) / 0.22, 2)) : 0;      // asiente al acabar: «hecho»
    const x = t - HIT; cheer.pump = Math.max(t < 1e5 ? Math.exp(-t / 0.2) * 0.7 : 0, x > 0 ? Math.exp(-x / 0.20) : 0);
  };
  const eye = { y: 0, p: 0 }, eyeV = new THREE.Vector3(), eyeT = new THREE.Vector3(), eyeP = new THREE.Vector3();
  const look = { yaw: 0, pitch: 0, glance: 0, next: 38 };
  // expresión de la máscara: contenta un par de segundos cuando te felicita, te saluda o acabáis
  const mood = { hold: 0, k: 0, was: false, kind: '' };
  const PRAISE = new Set(['bien', 'pulgar', 'hola']);
  const ZI = { walk: 0, warmup: 1, cooldown: 1, jog: 2, run: 3, fast: 4, sprint: 5 };
  const drop = { t: 9, dur: 0, v: 0, prev: null, wait: -1 };
  // tu cadencia real (evento 'cadence' { spm }, la mide el Apple Watch): Lucía pisa a tu ritmo; sin ella, la de la fórmula
  const cad = { spm: 0, at: -99, v: 0, k: 0 };
  // el color de la sala lo lleva el tema: el del tramo (colNow) y el del que viene (colNext), que entra por el fondo en los
  // últimos segundos y avanza hacia ti luz a luz (front, en metros de sala); en el cambio, un estallido (burst)
  const colNow = new THREE.Color(), colNext = new THREE.Color(); let colInit = false, colHold = 0, front = 99, tick = 0;
  const armR = { raise: 0, kind: 'count', wob: 0 };
  const bars = charU.uBars.value;
  const view = () => globalThis.__LUCIA_VIEW || null;

  let frameCamera = function () {
    const T = rig.target;
    const vw = view();
    { const c = globalThis.__LUCIA_CAM;          // laboratorio: cámara a mano { p: [x, y, z], l: [x, y, z], fov }
      if (c && c.p) { T.position.set(c.p[0], c.p[1], c.p[2]); T.lookAt.set(c.l[0], c.l[1], c.l[2]); T.fov = c.fov || 30; T.shift.set(0, 0); return; } }
    if (vw === 'pelvis') { T.position.set(0.5, 1.02, 1.7); T.lookAt.set(0, 0.98, 0); T.fov = 24; T.shift.set(0, 0); return; }     // de cerca: ingle y cadera
    if (vw === 'neck') { T.position.set(0.3, 1.52, 1.25); T.lookAt.set(0, 1.47, 0); T.fov = 24; T.shift.set(0, 0); return; }        // de cerca: cuello y escote
    if (vw === 'side') { T.position.set(5.6, 1.15, 0.0); T.lookAt.set(0, 1.05, 0); T.fov = 24; T.shift.set(0, 0); return; }
    if (vw === 'head') { T.position.set(0.25, 1.78, 1.5); T.lookAt.set(0, 1.74, 0); T.fov = 24; T.shift.set(0, 0); return; }
    if (vw === 'front') { T.position.set(0, 1.15, 5.6); T.lookAt.set(0, 1.05, 0); T.fov = 24; T.shift.set(0, 0); return; }
    if (portrait) {
      if (vw === 'full') { T.position.set(0, 1.34, 5.6); T.lookAt.set(0, 1.235, 0); T.fov = 28.8; T.shift.set(0, 0); return; }   // cuerpo entero (el primer boceto)
      // plano medio de monitora: de muslos a cabeza, cerca; la consola y los agarres de la cinta, abajo
      // (v25: con la postura nueva corre unos 5 cm más alta; la cámara sube lo mismo para que la cabeza no entre bajo el marcador)
      const up = 0.045 * clamp(globalThis.__LUCIA_FINO ?? 1, 0, 1);
      T.position.set(0, 1.40 + up, 4.05); T.lookAt.set(0, 1.40 + up, 0); T.fov = 29.5; T.shift.set(0, 0);
    } else {
      // horizontal: Lucía en el centro; el marcador, a los lados (css/hud-lucia.css)
      const up = 0.045 * clamp(globalThis.__LUCIA_FINO ?? 1, 0, 1);
      // (v30: más lejos y más baja, para que la consola con el logo entre en el cuadro)
      T.position.set(0, 1.30 + up, 4.35); T.lookAt.set(0, 1.30 + up, 0); T.fov = 23.5; T.shift.set(0, 0);      // (12 dic) centrada: el marcador va en dos alas, una a cada lado
    }
  };
  const camB = { p: new THREE.Vector3(), l: new THREE.Vector3() };
  let push = 0;
  const dyn = { k: 0 };
  let headFn = null, lean = 0;     // tu cabeza (evento 'head' { pose }): acercarte a la pantalla acerca la cámara a Lucía
  const frame0 = frameCamera;
  frameCamera = () => { frame0(); camB.p.copy(rig.target.position); camB.l.copy(rig.target.lookAt); camB.fov = rig.target.fov; camB.sx = rig.target.shift.x; camB.sy = rig.target.shift.y; };
  // CAMBIOS DE PLANO (encendidos de serie: «aportan variedad y realismo»; el evento 'shots' { on: false } o
  // `__LUCIA_SHOTS = 0` los apagan, y con «reducir movimiento» no hay ninguno). El frontal es la
  // casa: ahí te mira, lleva tu pulso y funciona el zoom de cabeza. Los otros planos salen solo con motivo y por corte
  // limpio en un golpe de la música (nunca en la cuenta atrás): perfil cuando la coach corrige la postura, piernas y pies
  // de vez en cuando en los tramos largos, y tres cuartos al empezar un tramo (el corte lo tapa el estallido del cambio;
  // en los sprints, no).
  const CINE = (ctx.humana || globalThis.__LUCIA_HUMANA_NAVE) && !globalThis.__SIN_CINE && NAVE ? (await import('./lucia2/cine.js')).crear({ THREE, segs: ctx.segments || ctx.workout?.segments || [], retrato: () => portrait, sala: { x: 3.72, z: 7.7 }, punto: (q, o) => { if (q === 'logo') return o.set(0, 1.10, 1.02); const b = body.bones[body.byName[q === 'pie' ? 'foot_l' : q === 'mano' ? (ctx.camera.position.x < 0 ? 'hand_r' : 'hand_l') : 'Head']]; if (!b) return null; o.setFromMatrixPosition(b.matrixWorld); if (q === 'cara') { o.y += 0.06; const c = ctx.camera.position, k = 0.095 / Math.max(0.3, c.distanceTo(o)); o.set(o.x + (c.x - o.x) * k, o.y, o.z + (c.z - o.z) * k); } return o; } }) : null;
  const MESA = (ctx.humana || globalThis.__LUCIA_HUMANA_NAVE) && !globalThis.__SIN_MESA && NAVE ? (await import('./lucia2/luces.js')).crear(ctx.segments || ctx.workout?.segments || []) : null, CONF = MESA ? (await import('./lucia2/luces.js')).confeti(ctx, root, envU.uZone) : null;
  const SHOTS = {
    ...(CINE ? CINE.planos : {}),
    // (encuadres medidos CON el marcador de la app puesto: arriba ocupa el 28 % en un iPhone y abajo el 14 %; la cara nunca
    //  queda debajo)
    perfil: { p: [3.7, 1.1, 1.0], l: [0, 1.17, -0.15], fov: 46 },       // cuerpo entero de perfil, con una hoja de luz detrás; sin la barra de la cinta
    pies: { p: [2.7, 1.15, 0.7], l: [0, 0.34, 0.12], fov: 22 },        // de la rodilla al pie, desde arriba y de lado: se ve la banda y cada pisada
    tres: { p: [1.35, 1.62, 2.55], l: [-0.12, 1.60, 0], fov: 30 },     // tres cuartos de busto, dentro del pasillo de luces (sin la barra de la cinta por delante)
    // VISTAS DE CINE DENTRO DE LA CLASE (v28; «todas esas vistas molan para utilizarlas durante las carreras»): las de la
    // entrada y el final, como planos de la rotación. Entran y salen por corte, se mueven despacio mientras duran y cada
    // vez salen por el lado contrario (`shot.sg`). [θ, R, altura, mira a, focal] de principio a fin.
    general: { anim(u, o) { camK([0.34, 10.6, 4.5, 1.05, 36], [0.20, 8.6, 3.6, 1.15, 36], u, o); } },        // la sala entera desde lejos y arriba, acercándose
    grua: { anim(u, o) { camK([0.98, 3.3, 0.65, 1.50, 42], [0.36, 6.8, 3.3, 1.25, 38], u, o); } },            // de ras de la cinta, sube y se abre
    heroe: { anim(u, o) { camK([1.12, 3.3, 0.55, 1.52, 42], [0.90, 3.1, 0.70, 1.56, 42], u, o); } },          // contrapicado de tres cuartos, rodeándola
    cenital: { anim(u, o) { camK([-0.22, 3.3, 4.3, 1.55, 38], [0.16, 3.1, 4.0, 1.60, 38], u, o); } },         // desde arriba: la banda pasando bajo sus pies
    // PLANOS DE ESPALDA Y DESDE ABAJO (v31; Nacho: «me gustan todos… mételos todos, todo muy espectacular»). Por detrás no
    // hay sala: queda ella a contraluz sobre el halo. [x, y, z] de la cámara de principio a fin, punto al que mira y focal;
    // cada vez salen por el lado contrario (x cambia de signo con `shot.sg`). Encuadres medidos: más allá de |x| ≈ 2 por
    // detrás un panel de la sala tapa el cuadro, y de frente y desde abajo la consola la tapa a ella.
    espalda: { anim(u, o) { camP([0.25, 1.5, -3.9], [-0.15, 1.45, -3.0], [0, 1.3, 0], 36, u, o); } },               // de espalda, entera, acercándose
    espaldaBaja: { anim(u, o) { camP([0.55, 0.32, -2.9], [-0.5, 0.42, -2.5], [0, 1.25, 0], 42, u, o); } },         // contrapicado por detrás
    tresEspalda: { anim(u, o) { camP([-1.75, 0.48, -2.55], [-1.2, 0.62, -3.0], [0, 1.2, 0], 40, u, o); } },        // tres cuartos de espalda, bajo: se ven las estelas
    gruaEspalda: { anim(u, o) { camP([0, 1.7, -3.8], [0.3, 4.1, -2.9], [0, 1.2, 0.4], 38, u, o); } },              // grúa por detrás: sube hasta verla desde arriba
    suelo: { anim(u, o) { camP([2.9, 0.2, 1.0], [2.5, 0.22, -0.5], [0, 1.15, 0], 40, u, o); } },                   // de lado a ras de suelo
    pisada: { anim(u, o) { camP([0.5, 0.5, -2.6], [-0.4, 0.5, -2.5], [0, 0.45, 0.3], 38, u, o); } },               // las piernas y la pisada desde atrás
    hombro: { anim(u, o) { camP([-0.95, 1.72, -2.5], [-0.6, 1.8, -2.2], [0.05, 1.45, 0.5], 40, u, o); } },               // busto por detrás, sobre el hombro
    // PLANOS DE LA SALA NUEVA (v41; Nacho: «todos los planos nuevos que creas que van bien en la app apúntalos para incluirlos»).
    // Los da la sala reconstruida: el foco con sitio, el suelo que la refleja y la sala visible desde cualquier lado. Están
    // hechos y ya en la rotación (CYC, CYC_HOT, CYC_GATE): Nacho los vio en el vídeo de la v41 y dijo «Sí, los cuatro».
    espejo: { anim(u, o) { camP([0.95, 0.30, 6.4], [0.55, 0.34, 5.6], [0, 0.62, 0.8], 40, u, o); } },                // a ras de suelo, de frente: ella y su reflejo en el suelo pulido, con el foco detrás
    pasillo: { anim(u, o) { camP([0.3, 2.9, 7.6], [-0.1, 2.5, 6.4], [0, 1.75, -4], 40, u, o); } },                   // en el eje del pasillo, alta: la sala en perspectiva con el foco en el centro
    eclipse: { anim(u, o) { camP([-0.7, 1.26, 5.6], [0.7, 1.26, 5.3], [0, 1.5, 0], 30, u, o); } },                   // contraluz: la cámara cruza de lado a lado y el foco se esconde detrás de su cabeza y vuelve a salir (a media toma, salga por el lado que salga)
    desdeFoco: { anim(u, o) { camP([0.95, 5.25, -2.5], [0.70, 4.35, -2.15], [0, 0.95, 0.35], 46, u, o); } },                // desde la lámpara: ella de espaldas, bañada de luz, y su reflejo viniendo hacia la cámara
    // PLANOS DEL CAÑÓN (v43; Nacho, 7 dic: «le falta más wow a los planos secundarios, que impacten»): hechos para el foco del techo.
    orbita: { anim(u, o) { camK([1.20, 3.7, 0.95, 1.42, 40], [-0.10, 3.2, 1.40, 1.46, 40], u, o); } },           // la rodea medio giro a la altura del pecho: las hojas de luz pasan por detrás y el haz cae sobre ella
    haz: { anim(u, o) { const th = (globalThis.__LUCIA_HAZS ?? -1) * (1.02 - 0.30 * u), R = 2.7 - 0.25 * u; o.p.set(Math.sin(th) * R, 0.30 + 0.12 * u, Math.cos(th) * R); o.l.set(0, 2.05 + 0.10 * u, 0); o.fov = 58; o.sk = 0; } },   // desde el suelo, mirando arriba: ella y la columna de luz entera hasta la lámpara (siempre por el lado sin la luminaria grande del techo, que desde abajo lo quemaba todo)
    barrido: { anim(u, o) { camK([0.95, 3.5, 1.05, 1.44, 44], [-0.95, 3.5, 1.25, 1.46, 44], u, o); } },   // v45 · barrido: la cámara cruza por delante de ella de lado a lado a la altura del pecho; la sala y los haces pasan volando detrás
    vertigo: { anim(u, o) { const e = u * u * (3 - 2 * u), R = 9.6 - 6.9 * e; o.p.set(0.0, 1.42, R); o.l.set(0, 1.46, 0); o.fov = 2 * Math.atan(1.22 / R) * 57.2958; o.sk = 0; } },   // travelling compensado: ella no cambia de tamaño y la sala se abre detrás
    // HABLANDO (solo la humana): entera dentro del hueco que deja el marcador (arriba 28 %, abajo 14 %), cada vez desde un sitio
    vozFrente: { anim(u, o) { hab([0.30, 1.50], [0.16, 1.42], u, o); } },
    vozTres: { anim(u, o) { hab([0.82, 1.15], [0.62, 1.25], u, o); } },
    vozBaja: { anim(u, o) { hab([0.90, 0.40], [1.06, 0.52], u, o, 4.3); } },
    vozAlta: { anim(u, o) { hab([0.42, 2.70], [0.60, 2.40], u, o); } },
    vozLado: { anim(u, o) { hab([1.30, 1.05], [1.12, 1.15], u, o, 3.75); } },
    // PRIMEROS PLANOS (solo la humana, y nunca hablando): la cara, el pelo y el perfil con la luz del foco
    cara: { anim(u, o) { camP([0.62, 1.66, 1.75], [0.34, 1.70, 1.70], [0, portrait ? 1.72 : 1.66, 0], portrait ? 27 : 20, u, o); } },
    perfilCerca: { anim(u, o) { camP([1.80, 1.62, 0.55], [1.72, 1.66, -0.15], [0, portrait ? 1.68 : 1.60, 0.02], portrait ? 29 : 21, u, o); } },
    coleta: { anim(u, o) { camP([1.15, 1.74, -1.55], [0.80, 1.80, -1.75], [0, portrait ? 1.62 : 1.55, 0.05], portrait ? 34 : 24, u, o); } },
    // PLANOS DE CINE (cámara en movimiento, no corte): `anim(u, out)` con u = 0..1 a lo largo del plano. Van por claves
    // [t, θ, R, altura, altura a la que mira, focal] alrededor de ella (θ = 0: de frente). Desde la v41 la sala está
    // hecha entera (se puede mirar desde cualquier lado, también desde la lámpara); estos planos por claves se quedan en
    // |θ| ≤ ≈ 0,9 y los de espalda y los de sala van con `camP`.
    // · entrada (v28): la clase empieza con un vuelo de grúa. Antes del «3» la cámara espera lejos y arriba, con la sala
    //   en reposo; durante el 3-2-1 baja en picado hasta ras de la cinta, la rodea en contrapicado y sube al frontal de
    //   casa, donde aterriza justo después del «¡Ya!» (acaba exactamente ahí: no hay corte). `intro.tau` = segundos
    //   respecto al «¡Ya!».
    entrada: { free: true, anim(u, o) {
      const K = INTRO, n = K.length - 1, T = rig.target;
      K[n][2] = Math.hypot(camB.p.x, camB.p.z); K[n][3] = camB.p.y; K[n][4] = camB.l.y; K[n][5] = camB.fov || 29.5;
      const c = cine(K, intro.tau), e = smoothstep(K[n - 1][0], K[n][0], intro.tau), w = 1 - smoothstep(-3, -1.6, intro.tau);
      const th = c[1] + 0.05 * w * Math.sin(intro.wait * 0.21), R = c[2] - w * Math.min(1.6, 0.16 * intro.wait);      // mientras espera, se acerca muy despacio
      o.p.set(Math.sin(th) * R + (T.position.x - camB.p.x) * e, c[3] + (T.position.y - camB.p.y) * e, Math.cos(th) * R + (T.position.z - camB.p.z) * e);
      o.l.set(T.lookAt.x * e, c[4] + (T.lookAt.y - camB.l.y) * e, T.lookAt.z * e); o.fov = c[5]; o.sk = e;
    } },
    // · final (v28): al acabar, la cámara cae a ras de la cinta y se mete (contrapicado, los puños subiendo), la rodea
    //   despacio por delante y sale en grúa hacia arriba y atrás hasta ver la sala entera celebrando
    final: { free: true, anim(u, o) {
      const K = FINAL; K[0][2] = Math.hypot(camB.p.x, camB.p.z); K[0][3] = camB.p.y; K[0][4] = camB.l.y; K[0][5] = camB.fov || 29.5;
      const c = cine(K, u), dr = Math.max(0, inst._time - (shot.until - shot.hold) - shot.dur) * 0.02;      // y, ya arriba, sigue abriéndose muy despacio
      const sx = portrait ? -0.12 * smoothstep(0.14, 0.30, u) * (1 - smoothstep(0.64, 0.84, u)) : 0;      // (v47) deja sitio a la mano que choca y saluda
      o.p.set(sx + Math.sin(c[1] + dr * 0.5) * (c[2] + dr * 4), c[3] + dr * 2, Math.cos(c[1] + dr * 0.5) * (c[2] + dr * 4));
      o.l.set(sx, c[4], 0); o.fov = c[5]; o.sk = 1 - smoothstep(0, 0.12, u);
    } },
  };
  const INTRO = [      // [τ (s; 0 = «¡Ya!»), θ, R, altura, mira a, focal]
    [-3.0, 0.30, 11.0, 4.6, 1.00, 36],
    [-1.9, -0.15, 6.4, 1.6, 1.25, 38],
    [-0.9, -0.66, 3.2, 0.50, 1.55, 42],
    [0.0, -0.30, 3.6, 0.95, 1.50, 36],
    [1.5, 0, 4.05, 1.445, 1.445, 29.5],      // el frontal de casa (se rellena con el encuadre real). v42: aterriza en 1,5 s y no en 0,7 (con el tótem y el foco cruzando el cuadro, el giro era un latigazo)
  ];
  const FINAL = [      // [u, θ, R, altura, mira a, focal]
    [0, 0, 4.05, 1.445, 1.445, 29.5],        // sale del frontal de casa (ídem)
    [0.22, -0.16, 3.00, 1.42, 1.50, 34],     // (v47) se acerca de frente, un punto hacia su mano derecha: la palma viene hacia ti
    [0.395, -0.17, 1.98, 1.56, 1.585, 36],   // el choque: de cerca, la mano llega a la pantalla
    [0.50, -0.08, 2.45, 1.54, 1.54, 35.5],
    [0.76, 0.14, 3.9, 1.66, 1.42, 35],       // el saludo, abriéndose
    [1.0, 0.30, 8.6, 3.9, 1.25, 34],         // … y sale en grúa a la sala entera
  ];
  const intro = { on: false, go: null, cdn: 0, tau: -3, wait: 0 };
  // la nave acaba a unos 8 m por delante: los planos lejanos frenan antes de la pared y abren el objetivo, así ella sale igual de grande
  const inNave = (o) => { const R = Math.hypot(o.p.x, o.p.z); if (R < 6.5) return; const k = (6.5 + 1.1 * (1 - Math.exp(-(R - 6.5) / 1.1))) / R; o.p.set(o.p.x * k, o.l.y + (o.p.y - o.l.y) * k, o.p.z * k); o.fov = 2 * Math.atan(Math.tan(o.fov / 114.5916) / k) * 57.2958; };
  const camK = (a, b, u, o) => {
    const m = (i) => a[i] + (b[i] - a[i]) * u, th = m(0) * shot.sg, R = m(1);
    o.p.set(Math.sin(th) * R, m(2), Math.cos(th) * R); o.l.set(0, m(3), 0); o.fov = m(4); o.sk = 0;
  };
  // [ángulo, altura] de la cámara al empezar y al acabar: ella entera, con la cabeza por debajo del marcador y los pies por encima de los botones
  const hab = (a, b, u, o, R = 5.1) => { const e = u * u * (3 - 2 * u), th = a[0] + (b[0] - a[0]) * e; o.p.set(Math.sin(th) * R, a[1] + (b[1] - a[1]) * e, Math.cos(th) * R); o.l.set(0, portrait ? 1.16 : 0.98, 0); o.fov = 2 * Math.atan((portrait ? 1.61 : 1.13) / R) * 57.2958; o.sk = 0; };
  const camP = (a, b, l, fov, u, o) => {
    const e = u * u * (3 - 2 * u), m = (i) => a[i] + (b[i] - a[i]) * 0.5 * (u + e);
    o.p.set(m(0) * shot.sg, m(1), m(2)); o.l.set(l[0] * shot.sg, l[1], l[2]); o.fov = fov; o.sk = 0;
  };
  // la rotación: en tramos tranquilos, una vista distinta cada ~40 s de frontal; con Lucía encendida, perfil o contrapicado
  // (v41: entran los cuatro planos de la sala nueva —Nacho, 6 dic: «Sí, los cuatro»—: repartidos en la rotación tranquila;
  //  el contraluz y el espejo también cuando Lucía se enciende, y el pasillo en los cambios de tramo: se ve llegar el color desde el fondo)
  const CYC_VOZ = ['vozTres', 'vozFrente', 'vozLado', 'vozBaja', 'vozAlta'], CYC_HUM = ['orbita', 'cara', 'espalda', 'heroe', 'perfilCerca', 'espejo', 'tresEspalda', 'vertigo', 'coleta', 'suelo', 'haz', 'grua', 'pies', 'desdeFoco', 'tres', 'espaldaBaja', 'general', 'pisada', 'cenital', 'eclipse', 'hombro', 'pasillo', 'gruaEspalda'];
  let vozI = 0;
  const CYC = ['orbita', 'espejo', 'haz', 'espalda', 'general', 'vertigo', 'heroe', 'pasillo', 'pies', 'suelo', 'tres', 'espaldaBaja', 'eclipse', 'grua', 'hombro', 'cenital', 'desdeFoco', 'tresEspalda', 'pisada', 'gruaEspalda'],
    CYC_HOT = ['barrido', 'general', 'vertigo', 'perfil', 'haz', 'desdeFoco', 'orbita', 'heroe', 'espejo', 'tresEspalda', 'suelo'], CYC_GATE = ['orbita', 'pasillo', 'grua', 'general', 'gruaEspalda', 'tres'];
  // v43: el reflejo de Lucía en el suelo cuesta una pasada entera de su cuerpo. Solo se dibuja en los planos que lo enseñan
  // (antes, en todos los que no eran el frontal: medido, +50 % por fotograma; en el iPhone esos planos iban a tirones).
  const REFL = new Set(['espejo', 'pasillo', 'general', 'entrada', 'final']);
  const cineO = [0, 0, 0, 0, 0, 0];
  // Hermite entre claves (tangentes de Catmull-Rom; en los extremos, 0: sale y llega parada)
  const cine = (K, t) => {
    let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++;
    const a = K[i], b = K[i + 1], h = b[0] - a[0], s = clamp01((t - a[0]) / h), s2 = s * s, s3 = s2 * s;
    const z = K[Math.max(0, i - 1)], c = K[Math.min(K.length - 1, i + 2)];
    for (let k = 1; k < 6; k++) {
      const ma = i > 0 ? (b[k] - z[k]) / (b[0] - z[0]) : 0, mb = i + 2 < K.length ? (c[k] - a[k]) / (c[0] - a[0]) : 0;
      cineO[k] = (2 * s3 - 3 * s2 + 1) * a[k] + (s3 - 2 * s2 + s) * h * ma + (-2 * s3 + 3 * s2) * b[k] + (s3 - s2) * h * mb;
    }
    return cineO;
  };
  const shotO = { p: new THREE.Vector3(), l: new THREE.Vector3(), fov: 30, sk: 0 };
  const shot = { name: null, want: null, hold: 0, until: 0, wait: 0, now: false, prevBeat: 0, on: true, idle: 0, turn: 0, hturn: 0, gturn: 0, sg: 1, rm: false, gate: false, last: -99 };
  // MOMENTOS DE LA CLASE (sin objetos nuevos: lo cuentan las luces y ella). Antes de empezar y en pausa la sala queda EN
  // REPOSO: luces bajas que respiran despacio; al arrancar o reanudar despiertan con un estallido. En pausa, cuando la cinta
  // ya está parada, Lucía se pone en jarras y recupera. Al acabar (el marcador se retira y deja sitio): puños arriba, sonrisa, y la sala late con cada golpe de puño.
  const rest = { k: 0, was: null, pose: 0, party: 0 };
  // MODO SPRINT (los tramos rápidos encienden a Lucía) y la VELOCIDAD NUEVA en el visor al cambiar de tramo
  const ign = { k: 0 }, spd = { t: 9, dur: 2.6 };
  const shotsOn = () => !shot.rm && (globalThis.__LUCIA_SHOTS != null ? globalThis.__LUCIA_SHOTS > 0 : shot.on);
  const askShot = (name, hold, now = false, dur = hold) => { if (!shotsOn() || !SHOTS[name]) return; shot.want = name; shot.hold = hold; shot.dur = dur; shot.wait = 0; shot.now = now; };
  frameCamera(); rig.snap();

  const inst = {
    director: false,                          // nada de planos de retransmisión: aquí la cámara es un trípode
    resize({ aspect }) {
      const p = aspect < 0.9; hudVersion = ctx.hud.version;
      if (p !== portrait) { portrait = p; frameCamera(); rig.snap(); } else frameCamera();
    },
    update(f) {
      const dt = f.dt;
      if (ctx.hud.version !== hudVersion) { hudVersion = ctx.hud.version; frameCamera(); }
      // velocidad: la del tramo, con la inercia de una cinta (≈ 1 km/h por segundo); parada en pausa y antes de empezar
      const ov = globalThis.__LUCIA_KMH;                       // laboratorio: velocidad a mano
      const target = ov != null ? ov : (f.running && !f.paused && f.status === 'running' ? f.speed : 0);
      if (!started) { v = target; started = true; }
      const rate = target > v ? 1.6 : 2.6;
      v += clamp(target - v, -rate * dt, rate * dt);
      gaitParams(v, P);
      { const rk = body.runK; P.cad = (72 + (body.walkCap && globalThis.__LUCIA_ANDAR !== 0 ? 10 : 8.5) * v) * (1 - rk) + clamp(132 + 3.7 * v, 150, 196) * rk; P.T = 120 / Math.max(60, P.cad); }   // andar o trotar, sin término medio
      // … y si el reloj está midiendo tus pasos, su zancada es la tuya (la fórmula sube la cadencia con la velocidad; tú
      // puedes llevar la misma a 8 que a 13 km/h). Solo con lectura reciente y creíble; entra y sale sin saltos.
      {
        const lab = globalThis.__LUCIA_CAD, spm = lab != null ? Number(lab) || 0 : cad.spm;
        const fresh = (lab != null || inst._time - cad.at < 12) && spm >= 90 && spm <= 215 && v > 3 && Math.abs(spm - P.cad) < 45;
        if (fresh) cad.v = cad.v > 0 ? damp(cad.v, spm, 1.2, dt) : spm;
        cad.k = damp(cad.k, fresh ? 1 : 0, 1.5, dt);
        if (cad.k < 0.01) cad.v = 0;
        else if (cad.v > 0) { P.cad += (cad.v - P.cad) * cad.k; P.T = 120 / P.cad; }
      }
      phase = (phase + (v > 0.2 ? dt / P.T : 0)) % 1; brg.steps += v > 0.2 ? (brg.own ? dt * (brg.in + brg.out) / Math.max(0.6, brg.per) : 2 * dt / P.T) : 0;      // v42: pasos que lleva dados (uno cada media zancada)
      { // cuesta: la pendiente del tramo (el reproductor la lleva en workout.segments[i].incline, en %)
        const lab = globalThis.__LUCIA_INCL, live = f.status === 'running' || f.status === 'paused';
        const tg = clamp(lab != null ? Number(lab) || 0 : live ? Number(ctx.workout?.segments?.[f.segIndex]?.incline) || 0 : 0, 0, 15);
        if (tg !== slope.tg) { slope.tg = tg; if (Math.abs(tg - slope.pct) >= 2 && f.status === 'running') slope.show = true; }      // la cinta se mueve: se enseña de perfil
        slope.pct += clamp(tg - slope.pct, -1.0 * dt, 1.0 * dt);
        slope.deg = Math.atan(slope.pct / 100) * 180 / Math.PI * 1.25;
        const a = slope.deg * Math.PI / 180;
        tiltObj(actor, 0.05, BELT_Z, 0, PIV[0], PIV[1], a);                                  // en la sala: delante = −y, arriba = z
        if (slope.con) { const c = slope.con, cs = Math.cos(a), sn = Math.sin(a), dy = BELT_Z + 0.805 - PIV[1], dz = 0.9365 + PIV[0]; c.position.y = PIV[1] + dy * cs + dz * sn; c.position.z = -PIV[0] - dy * sn + dz * cs; c.rotation.x = -0.10 - a; }      // en el mundo: delante = +z, arriba = y
        slope.rise = actor.position.z - BELT_Z;
      }

      { // reposo: antes de empezar y en pausa
        const resting = f.status === 'ready' || f.status === 'paused' || (!!f.paused && f.status !== 'finished');
        if (rest.was === true && !resting && f.status === 'running') {      // despierta
          gateFlash = 0.6; post.pulse(0.05, 1.5);      // v42: medio estallido (la luz ya ha subido durante la cuenta atrás)
          if (intro.on) {      // empieza la clase: el vuelo de entrada aterriza (si no vio la cuenta atrás, entra ya en la recta final)
            if (intro.go == null || Math.abs(f.time - intro.go) > 0.6) intro.go = f.time;
            intro.on = false; if (shot.name === 'entrada') shot.until = intro.go + INTRO[INTRO.length - 1][0] + 0.02;
          }
        }
        // antes de empezar: la cámara espera en el plano general de la entrada; el «3» pone en marcha el vuelo
        if (f.status === 'ready' && !f.reducedMotion && shotsOn()) {
          if (!intro.on) { intro.on = true; intro.go = null; intro.wait = 0; askShot('entrada', 1e6, true); }
          if (intro.cdn) intro.go = f.time + intro.cdn;
          intro.wait += intro.go == null ? dt : 0;
        } else if (intro.on && f.status !== 'running') intro.on = false;
        intro.cdn = 0;
        intro.tau = intro.go != null ? f.time - intro.go : -3;
        rest.ready = f.status === 'ready';
        rest.was = resting;
        rest.k = damp(rest.k, resting ? 1 : 0, resting ? 1.5 : 3.2, dt);      // v42: despierta en ~0,6 s (antes 0,25: con la sala nueva era un fogonazo)
        const lab = globalThis.__LUCIA_REST;
        rest.pose = damp(rest.pose, lab != null ? Number(lab) || 0 : (f.status === 'paused' || f.paused) && f.status !== 'finished' && v < 0.5 ? 1 : 0, 3.2, dt);
        rest.party = Math.max(0, rest.party - dt / 9);
      }
      { // modo sprint: rápido = a medias, sprint = del todo; entra en ~1 s y se apaga despacio
        const lab = globalThis.__LUCIA_IGNITE;
        const tg = lab != null ? Number(lab) || 0 : (f.status === 'running' && !f.paused ? (f.zone === 'sprint' ? 1 : f.zone === 'fast' ? 0.55 : 0) : 0);
        ign.k = damp(ign.k, tg, tg > ign.k ? 2.2 : 0.9, dt);
        charU.uIgnite.value = ign.k;
        spd.t += dt;
        const u = spd.t / spd.dur;
        charU.uSpdK.value = spd.t < spd.dur ? smoothstep(0.0, 0.10, u) * (1 - smoothstep(0.86, 1.0, u)) : 0;
      }
      // voz: nivel 0..1 (de la envolvente del clip que suena, o del evento) → ecualizador y cabeceo
      if (voice) {
        const tt = f.time - voiceT0;
        if (tt >= voice.dur) voice = null;
        else if (voice.env) { const x = tt * voice.rate; const i = Math.floor(x); const a = voice.env[i] || 0, b = voice.env[i + 1] ?? a; level = (a + (b - a) * (x - i)); }
        else level = 0.45 + 0.35 * Math.sin(tt * 17.0) * Math.sin(tt * 5.3 + 1.0);
      } else level = damp(level, 0, 12, dt);
      const speaking = voice ? 1 : 0;
      talk = damp(talk, speaking, speaking ? 18 : 5, dt);
      talkT += dt * (8 + 10 * level);
      for (let i = 0; i < BARS; i++) {
        const c = 1 - Math.abs(i - (BARS - 1) / 2) / (BARS / 2) * 0.55;
        const tgt = clamp01(level * c * (0.65 + 0.5 * Math.sin(talkT * (0.7 + 0.13 * i) + i * 1.9)) + 0.06);
        bars[i] = damp(bars[i], tgt, 26, dt);
      }
      nodPh += dt * 6.5;
      const nod = talk * (1.6 * level * Math.sin(nodPh) + 1.2 * level);

      // cuenta atrás: sube el brazo y enseña el dígito
      cdHold = Math.max(0, cdHold - dt);
      cd = damp(cd, cdHold > 0 ? 1 : 0, cdHold > 0 ? 9 : 5, dt);
      gateFlash = Math.max(0, gateFlash - dt * 1.4);
      blinkT -= dt; if (blinkT < -0.09) blinkT = 4.2 + 3.1 * Math.abs(Math.sin(f.time * 12.9898));
      lookX = damp(lookX, 0, 2, dt);

      // tu pulso frente al objetivo del tramo (hr.st: 'in' | 'high' | 'low' | …): si llevas un rato alto, te pide aflojar con
      // la mano; si vas bajo, te anima; y cuando vuelves a la zona después de un rato fuera, te lo celebra. Con calma: un
      // gesto como mucho cada 50 s, nunca encima de la voz ni de la cuenta atrás.
      const stNow = globalThis.__LUCIA_ST ?? hr.st;
      if (stNow !== hr.was) {
        if (stNow === 'in' && (hr.was === 'high' || hr.was === 'low') && hr.wasT > 18 && hr.react > 12) { if (fire('bien', 1.9)) hr.react = 0; }
        hr.was = stNow; hr.wasT = 0;
      }
      hr.wasT += dt; hr.react += dt;
      const moving = f.status === 'running' && !f.paused && v > 3;
      if (moving && hr.react > 50 && !voice && cd < 0.05) {
        if (stNow === 'high' && hr.wasT > 25) { if (fire('baja', 2.8)) hr.react = 0; }
        else if (stNow === 'low' && hr.wasT > 30) { if (fire('animo', 2.3)) hr.react = 0; }
      }
      // vuelta a la calma (último tramo, ya despacio): cada medio minuto respira hondo subiendo los brazos por los lados
      lift.next -= dt;
      // (v32) QUITADO: en la vuelta a la calma subía los brazos para «respirar» cada 26 s. Nacho, 6 dic: «no quiero el movimiento
      // ese de levantar los brazos durante el enfriamiento, es muy cutre». Queda solo para el laboratorio (__LUCIA_FIRE = 'breath').
      { // laboratorio: __LUCIA_FIRE = 'win' | 'breath' | 'bien' | 'baja' | 'animo' lanza el gesto una vez
        const dbg = globalThis.__LUCIA_FIRE;
        if (dbg) {
          globalThis.__LUCIA_FIRE = null;
          if (dbg === 'win') cheer.t = 0;
          else if (dbg === 'breath') { lift.t = 9; lift.dur = 0; raiseArms({ dur: 6.4, ang: 150, flex: 10, open: 1, kind: 'breath' }); }
          else if (dbg === 'suelta') { drop.t = 0; drop.dur = 2.8; }
          else if (/^dedos\d$/.test(dbg)) { auto.t = 9; auto.dur = 0; fire('dedos', 2.6); gest.n = Number(dbg.slice(5)); autoN = gest.n; }
          else if (SHOTS[dbg]) askShot(dbg, 6);
          else { auto.t = 9; auto.dur = 0; fire(dbg, 2.6); }
        }
      }
      // al pasar de un tramo fuerte a uno suave, suelta y sacude los brazos un par de segundos (si la coach no está gesticulando)
      if (f.zone !== drop.prev) { if (drop.prev != null && (ZI[drop.prev] ?? 2) - (ZI[f.zone] ?? 2) >= 2) drop.wait = 1.4; drop.prev = f.zone; }
      if (drop.wait >= 0) { drop.wait -= dt; if (drop.wait < 0 && !voice && lift.t >= lift.dur && cd < 0.05 && moving) { drop.t = 0; drop.dur = 2.8; } }
      drop.t += dt;
      { const u = drop.t / (drop.dur || 1); drop.v = drop.t < drop.dur ? smoothstep(0, 0.2, u) * (1 - smoothstep(0.75, 1, u)) : 0; }
      auto.t += dt; lift.t += dt; cheer.t += dt; cheerAt(cheer.t);
      { const lp = globalThis.__LUCIA_POSE; cheer.pose = !!lp; if (lp) { cheer.w = 1; cheer.l = lp.l; cheer.r = lp.r; cheer.sh = lp.sh || 0; cheer.arch = lp.arch || 0; cheer.head = lp.head || 0; cheer.sway = 0; cheer.fl = lp.fl || 0; cheer.fr = lp.fr || 0; } }      // laboratorio: pose de brazos a mano
      const autoOn = auto.t < auto.dur && !voice && cd < 0.05 ? 1 : 0;
      let lv = 0;
      if (lift.t < lift.dur) {
        const u = lift.t / lift.dur;
        lv = smoothstep(0, 0.42, u) * (1 - smoothstep(0.55, 1, u)) * (1 - cheer.w);
      }
      lift.v = lv;

      // gesto: en la cuenta atrás manda el brazo arriba; hablando, el gesto de lo que dice (subimos, bajamos, muy bien…)
      const vOn = voice && (f.time - voiceT0) > 0.12 && (f.time - voiceT0) < voice.dur - 0.15 ? 1 : 0;
      const gOn = vOn || autoOn ? 1 : 0;
      const kindNow = voice ? gKind : autoOn ? auto.kind : gest.kind;
      gW = damp(gW, gOn, gOn ? 7 : 4.5, dt); gPh += dt * (4 + 6 * level);
      if (cd > gW) { armR.kind = 'count'; armR.raise = cd * 0.92; armR.wob = 0; }
      else { armR.kind = kindNow; armR.raise = gW * 0.95; armR.wob = Math.sin(gPh) * (0.4 + level); }
      gest.kind = kindNow; gest.n = voice ? gNum : autoOn ? autoN : 0; gest.w = kindNow === 'talk' ? 0 : gW * (1 - cd) * (1 - lv) * (1 - cheer.w);      /* (v32) en la celebración no entra ningún gesto de la voz: en la app el «¡hecho!» de la coach dejaba un brazo enganchado junto a la cabeza */ gest.t = voice ? f.time - voiceT0 : autoOn ? auto.t : gest.t + dt;

      // contenta: al acabar una frase de ánimo (mientras habla, la máscara son las ondas de la voz), durante un gesto
      // de felicitación sin voz y al celebrar el final
      if (voice) { mood.was = true; mood.kind = gKind; } else if (mood.was) { mood.was = false; if (PRAISE.has(mood.kind)) mood.hold = 2.6; }
      if ((autoOn && PRAISE.has(auto.kind)) || cheer.w > 0.2) mood.hold = Math.max(mood.hold, 0.5);
      if (globalThis.__LUCIA_SMILE != null) mood.hold = globalThis.__LUCIA_SMILE > 0 ? 1 : 0;
      mood.hold = Math.max(0, mood.hold - dt);
      mood.k = damp(mood.k, mood.hold > 0 && !voice ? 1 : 0, mood.hold > 0 ? 9 : 4, dt);
      charU.uSmile.value = mood.k;
      // te mira: con «Sigue tu cabeza», gira el cuello hacia donde estás (y los «ojos» de la máscara van un poco más allá);
      // sin él, apenas un vaivén lento para que no parezca una estatua
      {
        // v43 (Nacho, 7 dic: «en los planos auxiliares corría muy robot… de frente corre como una persona»): en los otros planos
        // la cabeza se quedaba CLAVADA al frente (ni vaivén). Ahora solo deja de seguirte a ti; el vaivén sigue, y algo más amplio.
        const hw = f.reducedMotion || shot.name ? 0 : 1, lf = f.reducedMotion ? 0 : shot.name ? 1.7 : 1;          // en otro plano mira al frente, no a la cámara
        const lx = globalThis.__LUCIA_LOOK != null ? Number(globalThis.__LUCIA_LOOK) || 0 : clamp((f.head?.x || 0) / 0.10, -1, 1) * hw;
        const ly = clamp((f.head?.y || 0) / 0.08, -1, 1) * hw;
        look.yaw = damp(look.yaw, lx * 16 + (1.6 * Math.sin(f.time * 0.31) + 0.7 * Math.sin(f.time * 0.83 + 2.0)) * lf, 4, dt);
        // de vez en cuando baja la vista a su consola un segundo, como quien mira el ritmo (nunca hablando ni en la cuenta atrás)
        look.next -= dt; look.glance = Math.max(0, look.glance - dt);
        if (look.next <= 0) { look.next = 75 + 40 * Math.abs(Math.sin(f.time * 7.7)); if (!voice && cd < 0.05 && hw && v > 3) look.glance = 1.5; }
        const gl = look.glance > 0 ? smoothstep(0, 0.35, look.glance) * smoothstep(1.5, 1.15, look.glance) : 0;
        look.pitch = damp(look.pitch, ly * 7 + (0.8 * Math.sin(f.time * 0.23 + 1.3) + 0.4 * Math.sin(f.time * 0.71)) * lf - 13 * gl, 4 + 4 * gl, dt);
        // te mira: la cabeza se va girando despacio hacia la cámara cuando esta se mueve a tu alrededor. Los ojos van pegados a la
        // cara (se probó a que compensaran el vaivén de cada paso; Nacho, 8 dic: «los ojos quedan raros si se mantienen fijos»).
        let ex = 0, ey = 0;
        { const hb = body.bones[body.byName.Head]; if (hb && body.headFwd) { const d = body.headFwd(eyeV); eyeT.copy(ctx.camera.position).sub(eyeP.setFromMatrixPosition(hb.matrixWorld)).normalize();
          ex = (Math.atan2(eyeT.x, eyeT.z) - Math.atan2(d.x, d.z)) * 57.3; ey = (Math.asin(clamp(eyeT.y, -1, 1)) - Math.asin(clamp(d.y, -1, 1))) * 57.3; } }
        { const q = hw && v > 0.5 && !(cheer.k > 0) && !(gest.kind === 'cabeza' && gest.w > 0.01) && (globalThis.__LUCIA_OJOS ?? 1) ? 1 : 0; eye.y = q ? clamp(eye.y + ex * dt * 1.6, -14, 14) : damp(eye.y, 0, 2, dt); eye.p = q ? clamp(eye.p + (ey + 13 * gl) * dt * 1.6 * (1 - gl), -8, 8) : damp(eye.p, 0, 2, dt); }
        if (globalThis.__LUCIA_DBGOJOS) globalThis.__LUCIA_DBGOJOS.push([ex, ey]);
        charU.uLook.value.set(clamp(look.yaw / 16, -1, 1), clamp(look.pitch / 7, -1, 1));
      }
      charU.uLevel.value = level;
      // pulso: fase del latido, color de la zona y esfuerzo (sin sensor: el esfuerzo se estima de la velocidad)
      hr.bpm = hr.target > 0 ? damp(hr.bpm || hr.target, hr.target, 1.2, dt) : 0;
      const bps = (hr.bpm > 0 ? hr.bpm : 58 + 9 * v) / 60;
      hr.ph += dt * bps; const fr = hr.ph % 1;
      const beatP = Math.exp(-((fr / 0.07) ** 2)) + 0.55 * Math.exp(-(((fr - 0.19) / 0.07) ** 2));
      const eTarget = hr.bpm > 0 ? clamp01((hr.bpm / (hr.max || 185) - 0.55) / 0.40) : clamp01((v - 5) / 11) * 0.8;
      hr.effort = damp(hr.effort, eTarget, 0.6, dt);
      hr.breath += dt * (0.24 + 0.62 * hr.effort);
      charU.uBpm.value = Math.round(hr.bpm); charU.uHrPh.value = hr.ph % 64; charU.uBeatP.value = f.reducedMotion ? 0 : beatP;
      charU.uEffort.value = hr.effort; charU.uBreath.value = hr.breath % 64;
      { // guía de respiración: el ciclo dura `per` s; coger aire ocupa in/(in+out). En pausa o parada se apaga sola.
        const lab = globalThis.__LUCIA_BREATH;                                     // laboratorio: { in, out, per } | 0
        if (lab !== undefined) { if (lab && lab.per > 0) { brg.on = true; brg.in = lab.in; brg.out = lab.out; brg.per = lab.per; } else brg.on = false; }
        const go = brg.on && f.status === 'running' && !f.paused && v > 1.5;
        brg.w = damp(brg.w, go ? 1 : 0, go ? 2.2 : 3.5, dt);
        // v42 · POR PASOS (Nacho, en el iPhone: «no entiendo muy bien cómo funciona la barra de respiración del pecho»): el ciclo ya
        // no va por reloj sino con las pisadas de Lucía (que lleva tu cadencia): `in` pasos cogiendo aire y `out` soltándolo, una
        // marca por pisada. __LUCIA_BRSTEPS = 0 vuelve a la barra continua de antes.
        const n = brg.in + brg.out, byStep = (globalThis.__LUCIA_BRSTEPS ?? 1) && !f.reducedMotion, k = brg.in + ':' + brg.out;
        const mod = (m) => (((brg.steps - brg.s0) % m) + m) % m;
        if (k !== brg.key) {      // patrón nuevo: sigue por donde ibas (cogiendo o soltando); el primero, en la pisada siguiente
          const [a, b] = brg.key.split(':').map(Number);
          brg.s0 = b ? brg.steps - breathCarry(mod(a + b), { in: a, out: b }, brg) : Math.ceil(brg.steps); brg.key = k;
        }
        const sc = mod(n);
        if (byStep) brg.u = sc / n; else brg.u = (brg.u + dt / Math.max(0.6, brg.per)) % 1;
        charU.uBrN.value.set(byStep ? brg.in : 0, brg.out, sc);
        { const si = Math.floor(sc), bk = k + ':' + si; if (go && byStep && bk !== brg.beat) { brg.beat = bk; try { breathBeat.step?.(si, brg.in, brg.out); } catch { /* el marcador no puede parar la escena */ } } }      // la misma marca, en el marcador (hud-lucia.js)
        const sp = brg.in / Math.max(1, brg.in + brg.out), e = (x) => x * x * (3 - 2 * x);
        brg.lung = brg.u < sp ? e(brg.u / sp) : 1 - e((brg.u - sp) / (1 - sp));
        charU.uLung.value = f.reducedMotion ? 0.5 : brg.lung; charU.uBrOn.value = brg.w;
      }
      if (hr.zone > 0) charU.uHrCol.value.lerp(HRC[Math.min(5, hr.zone)], 1 - Math.exp(-dt * 2)); else charU.uHrCol.value.copy(zone);
      if (globalThis.__LUCIA_GEST) Object.assign(gest, globalThis.__LUCIA_GEST);      // laboratorio: gesto fijo { kind, w, t, n }
      body.update({
        v, phase, dt, gest, slope: slope.deg, raise: cd * (1 - lv) * (1 - cheer.w), cheer: cheer.pose ? cheer : null, final: fin, level, effort: hr.effort, breath: hr.breath, guide: f.reducedMotion ? 0 : brg.w, lung: brg.lung, nod: nod * 0.6, bounce: (globalThis.__LUCIA_BOUNCE ?? 0.6) * (f.reducedMotion ? 1 : 1 + 0.10 * Math.sin(f.time * 0.37 + 2.0)), vary: f.reducedMotion || globalThis.__LUCIA_VARY === 0 ? 1 : 1 + 0.045 * Math.sin(f.time * 0.53) + 0.03 * Math.sin(f.time * 1.31 + 1.0),      // v43: la zancada respira (cada una, un pelo distinta de la anterior)
         upright: globalThis.__LUCIA_UP ?? 1,
        lookYaw: look.yaw + eye.y, lookPitch: look.pitch + eye.p + cheer.head, count: cdN, drop: drop.v * (1 - lv) * (1 - cheer.w), time: f.time, rest: rest.pose * (1 - cheer.k) * (1 - cd) * (1 - lv) * (1 - (gest.w || 0)), lift: lv, liftAng: lift.ang, liftFlex: lift.flex, liftOpen: lift.open,
      });
      actor.updateMatrixWorld(true); invActor.copy(actor.matrixWorld).invert();
      updateTrails(f.reducedMotion || hum ? 0 : ign.k, v / 3.6, dt);
      conU.uK.value = 1 - 0.55 * rest.k; conU.uEdge.value = f.reducedMotion ? 0 : Math.max(gateFlash, tick * 0.5);

      // cámara viva: se mece despacio a los lados y se acerca cuando el tramo aprieta (nada brusco)
      if (!view() || view() === 'full') {
        push = damp(push, clamp01((v - 8.5) / 5), 0.9, dt);
        const k = f.reducedMotion ? 0 : 1, sw = Math.sin(f.time * 0.23);
        // tu cabeza (si la app la sigue): te acercas a la pantalla ⇒ la cámara se acerca a Lucía (hasta ~20 % más grande con
        // 12 cm); te echas atrás ⇒ se retira un poco. La pose ya viene filtrada (sin el rebote de la zancada) y con su peso.
        let hz = 0;
        let hwt = 0;
        if (headFn && k) { try { const hp = headFn(); if (hp && hp.w > 0) { hwt = hp.w; if (!shot.name) hz = clamp(-hp.z / 0.12, -1, 1) * hp.w; } } catch { hz = 0; } }
        if (globalThis.__LUCIA_LEAN != null) hz = Number(globalThis.__LUCIA_LEAN) || 0;      // laboratorio
        lean = damp(lean, hz, 5, dt);
        const zin = Math.max(0, lean), zout = Math.max(0, -lean);
        // en pausa salen los controles y el marcador baja: la cámara sube un palmo para que su cabeza no quede debajo
        rest.pk = damp(rest.pk || 0, (f.status === 'paused' || f.paused) && f.status !== 'finished' ? 1 : 0, 3, dt);
        const pd = 0.2 * rest.pk;
        rig.target.position.set(camB.p.x + sw * 0.09 * k, camB.p.y + Math.sin(f.time * 0.17 + 1.0) * 0.025 * k + 0.07 * zin + pd,
          camB.p.z - 0.42 * push * k - 0.65 * zin + 0.45 * zout);
        rig.target.lookAt.set(camB.l.x + sw * 0.012 * k, camB.l.y + 0.02 * push * k + 0.07 * zin + pd, camB.l.z);
        // (v30) CÁMARA VIVA de frente: si no sigue tu cabeza, el operador no se queda quieto. Gira despacio alrededor de ella
        // (panorámica en arco), se acerca y se aleja (travelín) y sube y baja un poco. Ciclos largos y que no coinciden,
        // para que no se note el bucle. Con «seguir la cabeza» manda tu cabeza y esto se apaga; en pausa también.
        dyn.k = damp(dyn.k, k * (1 - clamp01(hwt)) * (1 - rest.pk) * clamp01(globalThis.__LUCIA_DYN ?? 1), 0.8, dt);
        if (dyn.k > 0.001) {
          const t = f.time, P = rig.target.position, Lk = rig.target.lookAt, wide = portrait ? 1 : 0.6;
          const a = (0.105 * Math.sin(t * 0.112) + 0.045 * Math.sin(t * 0.287 + 1.3)) * dyn.k * wide;
          const zf = 0.5 + 0.5 * Math.sin(t * 0.078 - 1.2), sc = 1 - 0.11 * zf * dyn.k * wide;
          const dx = P.x - Lk.x, dz = P.z - Lk.z, ca = Math.cos(a), sa = Math.sin(a);
          P.x = Lk.x + (dx * ca + dz * sa) * sc; P.z = Lk.z + (dz * ca - dx * sa) * sc;
          P.y += (0.045 * Math.sin(t * 0.131 + 0.5) - 0.02 * zf) * dyn.k; Lk.y -= 0.03 * zf * dyn.k * wide;
        }
        // cambio de plano
        if (CINE) { shot.idle = 0; shot.gate = false; if (shotsOn() && f.status === 'running' && !f.paused && v > 1.5 && cdHold <= 0 && !voice && !SHOTS[shot.want || shot.name]?.free) { const q = CINE.monta(f, { nombre: shot.name, quedan: shot.name ? shot.until - f.time : f.time - shot.last > 2.2 ? 0 : 1 }); if (q) askShot(q.n, q.dur, q.ya); } }
        shot.rm = !!f.reducedMotion;
        const onBeat = f.beat > 0.7 && shot.prevBeat <= 0.7; shot.prevBeat = f.beat;
        if (shot.want === 'tres' && shot.name !== 'tres' && f.zone === 'sprint') shot.want = shot.name;      // en un sprint no se mueve nada
        // al empezar un tramo, tres cuartos… pero no en los tramos cortos ni si acaba de haber otro plano: en unas series
        // de 30 s un corte en cada cambio marea en vez de dar variedad
        if (shot.gate) { shot.gate = false; if (!voice && (f.segDuration || 60) >= 45 && f.time - shot.last > 45 && f.zone !== 'sprint' && !SHOTS[shot.want || shot.name]?.free) askShot(CYC_GATE[shot.gturn++ % CYC_GATE.length], 8, true); }
        if (slope.show) { slope.show = false; if (f.zone !== 'sprint') askShot('perfil', 8, true); }
        // variedad en los tramos largos: si lleva más de un minuto de frente y queda tramo, un plano corto (pies, tres cuartos…)
        if (shot.name || shot.want) shot.idle = 0; else shot.idle += dt;
        // (en un tramo rápido, con Lucía encendida, el plano es el perfil y llega antes: ahí es donde se ven las estelas)
        const lit = ign.k > 0.3;
        if (shot.idle > (hum ? 13 : lit ? 22 : 40) && shotsOn() && f.status === 'running' && !f.paused && v > 4 && f.zone !== 'sprint' && !voice && cdHold <= 0
          && (Number.isFinite(f.timeToNext) ? f.timeToNext : 0) > 20) { askShot(hum ? CYC_HUM[shot.turn++ % CYC_HUM.length] : lit ? CYC_HOT[shot.hturn++ % CYC_HOT.length] : CYC[shot.turn++ % CYC.length], hum ? 8 : 7); shot.idle = lit && !hum ? -42 : 0; }
        if (shot.name && (f.time > shot.until || (cdHold > 0 && !SHOTS[shot.name].free) || !shotsOn() || (f.status !== 'running' && shot.name !== 'final' && !(shot.name === 'entrada' && f.status === 'ready')))) { if (shot.want === shot.name) { shot.want = null; shot.wait = 0; shot.now = cdHold > 0; } }
        if (shot.want !== shot.name) {
          shot.wait += dt;
          if (shot.now || onBeat || shot.wait > 0.7) { shot.name = shot.want; shot.until = f.time + shot.hold; shot.now = false; shot.cut = true; if (!shot.name) shot.last = f.time; else if (SHOTS[shot.name].anim && !SHOTS[shot.name].free) shot.sg = -shot.sg; }
        }
        const T = rig.target;
        if (shot.name) {
          const S = SHOTS[shot.name]; if (S.cine && shot.cut) CINE.corta(); const dr = (f.time - (shot.until - shot.hold)) * 0.012 * k;      // una deriva lentísima: el plano no está muerto
          if (S.anim) {
            shotO.sk = 0; S.anim(clamp01((f.time - (shot.until - shot.hold)) / shot.dur), shotO); if (NAVE && !S.cine) inNave(shotO);
            T.position.copy(shotO.p); T.lookAt.copy(shotO.l); T.fov = shotO.fov; T.shift.set(camB.sx || 0, camB.sy || 0);      // (v31) en horizontal TODOS los planos van desplazados a la izquierda, como el frontal: a la derecha está el marcador
          } else { T.position.set(S.p[0] + dr, S.p[1], S.p[2] + dr * 0.6); T.lookAt.set(S.l[0], S.l[1], S.l[2]); T.fov = S.fov; T.shift.set(camB.sx || 0, camB.sy || 0); }
        } else if (camB.fov) { T.fov = camB.fov; T.shift.set(camB.sx || 0, camB.sy || 0); }
        if (slope.rise > 0.001) { T.position.y += slope.rise; T.lookAt.y += slope.rise; }      // la cámara sube con ella (su cabeza no entra bajo el marcador)
        if (CINE) { if (shot.cut) CINE.corta(); const q = shot.name && SHOTS[shot.name].cine ? shot.name : null, L = CINE.rueda(f, dt, q, q ? clamp01((f.time - (shot.until - shot.hold)) / shot.dur) : 0, T, ctx.camera, v); rig.settle.position = rig.settle.lookAt = q ? 0.22 : 1.1; rig.settle.fov = q ? 0.2 : 1.4; post.set({ ...L, cine: globalThis.__CINE_FILTRO ?? 1 }); if (globalThis.__CINE_LOG) globalThis.__CINE_LOG({ t: f.time, n: shot.name, z: f.zone, ...L }); }
        if (shot.cut) { shot.cut = false; rig.snap(); }
        { const c = globalThis.__LUCIA_CAM; if (c && c.p) { T.position.set(c.p[0], c.p[1], c.p[2]); T.lookAt.set(c.l[0], c.l[1], c.l[2]); T.fov = c.fov || 30; T.shift.set(0, 0); rig.snap(); } }      // laboratorio: cámara a mano
      }
      // color: en marcha sigue al del tramo; al cambiar ya se ha puesto el nuevo (el del núcleo tarda 1,5 s en llegar)
      if (!colInit) { colNow.copy(f.accent); colInit = true; }
      colHold = Math.max(0, colHold - dt);
      if (colHold <= 0) colNow.lerp(f.accent, 1 - Math.exp(-dt * 3));
      const ttn = Number.isFinite(f.timeToNext) ? f.timeToNext : 99, span = Math.min(14, Math.max(3, (f.segDuration || 60) * 0.5));
      if (f.nextZone != null && f.nextAccent && ttn < span + 1) {
        colNext.copy(f.nextAccent);
        const pr = clamp01(1 - ttn / span);
        front = 31 - 30.5 * pr;                                   // del fondo (31 m) hasta ti (0,5 m) justo en el cambio
      } else front = 99;
      // entrada: durante el 3-2-1 el frente de luz viene del fondo del pasillo y llega a ella en el «¡Ya!»
      const chg = (intro.on || shot.name === 'entrada') && intro.go != null ? clamp01((intro.tau + 3) / 3) : 0;      // v42: sigue valiendo mientras el vuelo aterriza (si no, la sala parpadeaba a oscuras justo en el «¡Ya!»)
      if (chg > 0) { colNext.copy(colNow); front = 31 - 30.5 * chg; }
      tick = Math.max(0, tick - dt * 2.2);
      if (cheer.w > 0.2) tick = Math.max(tick, cheer.pump || 0);      // celebración: la sala late con cada golpe de puño
      const burst = f.reducedMotion ? 0 : MESA && cheer.t < 60 ? (cheer.t < 1.45 ? 0 : 0.8 * Math.exp(-(cheer.t - 1.45) * 2.2)) : gateFlash * gateFlash;
      // Lucía y los reflejos de la sala toman el color nuevo cuando el frente llega a su altura
      zone.copy(colNow).lerp(colNext, front < 90 ? smoothstep(front - 3, front + 3, 1.0) : 0);      // (v41: estaba al revés: Lucía tomaba el color nuevo 14 s antes, en cuanto el frente salía del fondo; se veía verde de espaldas bajo el foco naranja)
      charU.uTime.value = f.time;
      charU.uTalk.value = talk;
      charU.uDigit.value = cdN; charU.uDigitK.value = smoothstep(0.35, 0.9, cd);
      charU.uBlink.value = blinkT < 0 ? 1 : 0;
      charU.uGlow.value = 1.5 + 1.0 * gateFlash + 1.6 * burst + 0.5 * (f.reducedMotion ? 0 : tick) + 0.25 * (f.reducedMotion ? 0 : f.spectrum.bass);
      { // luz de cine: la principal baja con la sala en reposo y sube un punto en el estallido de cada cambio de tramo
        const lab = globalThis.__LUCIA_CINE, kk = globalThis.__LUCIA_KEY ?? ((globalThis.__LUCIA_FOCO ?? 'techo') !== 'pared' ? 1.1 : 1);      // v43: con el cañón del techo, la principal (de frente) un punto más
        envU.uCine.value = lab != null ? Number(lab) || 0 : 1;
        envU.uKeyCol.value.copy(KEY0).multiplyScalar(kk * (1 - rest.k * (0.55 - 0.42 * chg * chg)) * (1 + 0.25 * burst));
        const lk = globalThis.__LUCIA_LOOK2; if (lk) { envU.uFill.value = lk.fill ?? 0.20; envU.uRim.value = lk.rim ?? 2.4; }
        post.set({ vignette: 0.32 + 0.10 * envU.uCine.value });
        envU.uSun.value = clamp(globalThis.__LUCIA_SOL ?? 1, 0, 1.5) * envU.uStage.value * envU.uCine.value;   // v36: el foco del fondo es la luz de la sala (Nacho, 6 dic: «foco fijo de luz de sala… sombra y luz coherente»); __LUCIA_SOL = 0 = como antes
        const kd = globalThis.__LUCIA_KEYDIR; if (kd) envU.uKeyDir.value.set(kd[0], kd[1], kd[2]).normalize();
      }
      { // estela de movimiento: solo con la cámara de lado y corriendo; más larga y más viva cuanto más rápido (__LUCIA_SMEAR = 0 la quita)
        const cp = ctx.camera.position, lat = Math.abs(cp.x) / Math.max(0.5, Math.hypot(cp.x, cp.z)), sd = clamp((lat - 0.35) / 0.40, 0, 1) * ((globalThis.__LUCIA_SMEARB ?? MODEL === 6) ? clamp(1 - (-cp.z / Math.max(0.5, Math.hypot(cp.x, cp.z)) - 0.15) / 0.35, 0, 1) : 1);
        const sp = clamp((v - 6.5) / 8.5, 0, 1), on = clamp(globalThis.__LUCIA_SMEAR ?? (MODEL === 6 ? 0.6 : 1), 0, 2) * envU.uStage.value;   // modelo 6: más fina, y nada con la cámara por detrás (le tapaba la espalda)
        body.smear(on * sd * (0.20 + 0.40 * sp) * (v > 6 ? 1 : 0), 0.30 + 1.0 * sp);
      }
      const LU = MESA ? MESA.paso(f, { voz: !!voice, cd, fin: cheer.t < 1e5 ? cheer.t : -1, burst }) : null; if (LU) { envU.uKeyCol.value.multiplyScalar(LU.cara); envU.uSun.value *= LU.foco; envU.uZoneK.value = 0.30 * LU.amb; envU.uWhiteK.value = 0.33 * LU.amb; CONF.paso(cheer.t < 1e5 && cheer.t > 1.45 && !f.reducedMotion ? cheer.t - 1.45 : -1, LU.sala); }
      room?.update(f, { luz: LU, lite, refl: REFL.has(shot.name) ? 1 : 0, slope: slope.deg, v, phase, P, feet: body.feetIn(invActor), gateFlash, actor, colNow, colNext, front, frontW: 3.2, burst, tick: f.reducedMotion ? 0 : tick, body,
        dim: (LU ? LU.sala : 1) * (1 - rest.k * (0.70 - (f.reducedMotion ? 0 : 0.09 * Math.sin(f.time * 1.35) * (1 - chg)) - 0.56 * chg * chg)), party: f.reducedMotion || (MESA && cheer.t < 1.45) ? 0 : Math.min(1, rest.party * 3) });
    },
    event(type, data) {
      if (type === 'countdown') { cdN = clamp(Math.round(data?.n ?? 3), 1, 3); cdHold = 1.15; tick = 1; intro.cdn = cdN; }   // cada número, un pulso de luz
      else if (type === 'gate') {
        // cambio de tramo: la sala ya es del color nuevo y estalla (un destello que se apaga en ~0,7 s; nada de parpadeos)
        gateFlash = 1; cdHold = 0; post.pulse(0.09, 1.5);
        if (front < 90) { colNow.copy(colNext); colHold = 2.2; front = 99; }
        { const sv = Math.round((Number(data?.speed) || 0) * 10);       // «12,5»: decenas (si hay), unidades y décimas
          if (sv > 0 && sv < 300) { charU.uSpd.value.set(sv >= 100 ? Math.floor(sv / 100) : -1, Math.floor(sv / 10) % 10, sv % 10); spd.t = 0; } }
        shot.gate = true;                             // el corte, dentro del estallido (se decide en el fotograma siguiente, ya con el tramo nuevo)
      }
      else if (type === 'voice') {
        // { level } puntual, o { dur, env (Uint8Array/array 0..255 o 0..1), rate (muestras/s) } de un clip que empieza ahora
        // del reproductor llega { clips, text } (lo que empieza a decir la coach); la envolvente sale de voz.json
        if (data && !data.dur && data.clips && data.clips.length) data = { ...data, ...phraseEnv(data.clips) };
        else if (data && !data.dur && data.text) data = { ...data, dur: clamp(String(data.text).length * 0.062, 0.8, 9) };
        if (data && data.dur) {
          let env = data.env || null;
          if (env && env.length && Math.max(...env) > 1.5) env = Array.from(env, (x) => x / 255);
          voice = { dur: data.dur, env, rate: data.rate || 30 }; voiceT0 = inst._time;
          const id = String(data.clips?.[0] || '');
          // el gesto sale de lo que dice (primer clip de la frase); si no hay uno con sentido, no gesticula: solo habla
          const num = /^(rep|stage)_(\d+)$/.exec(id);
          gNum = num ? Number(num[2]) : /^(rep_last|lastblock|last30|last10)/.test(id) ? 1 : 0;
          gKind = /^intro_/.test(id) ? 'hola' : (gNum >= 1 && gNum <= 5) ? 'dedos' : /^mind/.test(id) ? 'cabeza'
            : /^(hrok|checkok|wok|raceok|vamsafe|halfworkout|racehalf|amraprecord)/.test(id) ? 'pulgar'
            : /^form_1/.test(id) ? 'pecho' : /^form_3/.test(id) ? 'alto' : /^form_4/.test(id) ? 'brazos' : /^(breath|recover|pause)/.test(id) ? 'respira'
            : /^(up|sprintpre|inclup|hrlow|wslow)/.test(id) ? 'sube' : /^(down|recoverpre|incldown|hrhigh|wfast)/.test(id) ? 'baja'
            : /^(hard|last30|last10|now_sprint|now_fast|now_run|resume)/.test(id) ? 'animo' : /^(good|halfseg|finish)/.test(id) ? 'bien'
            : /^hydration/.test(id) ? 'agua' : /^(now_jog|now_walk|now_cooldown|cooldownstart)/.test(id) ? 'calma' : /^checkin/.test(id) ? 'duda' : 'talk';
          if (hum) { gKind = 'talk'; const d = data.dur + 0.5; if (/^voz/.test(shot.name || '')) { shot.hold += Math.max(0, inst._time + d - shot.until); shot.until = Math.max(shot.until, inst._time + d); } else if (shot.name !== 'entrada' && shot.name !== 'final') askShot(CINE ? CINE.voz() : CYC_VOZ[vozI++ % CYC_VOZ.length], Math.max(3.2, d), true, Math.max(6, d)); }
          else if (gKind === 'pecho' || gKind === 'alto' || gKind === 'brazos') askShot('perfil', Math.max(4.5, data.dur + 1.5));   // la postura se ve de perfil
        } else if (data && data.stop) voice = null;
      } else if (type === 'hr') {
        // dos remitentes: el marcador de Lucía ({ bpm, zone, hrMax }) y el pulso grande del HUD ({ bpm, min, max } = franja
        // objetivo). Del segundo solo vale la cifra: su `max` no es tu pulso máximo y no trae zona.
        hr.target = Number(data?.bpm) || 0;
        if (data && 'zone' in data) { hr.zone = Number(data.zone) || 0; hr.max = Number(data.hrMax ?? data.max) || hr.max; hr.st = typeof data.st === 'string' ? data.st : ''; }
      }
      else if (type === 'breath') {
        const per = Number(data?.per) || 0;
        if (per > 0) { brg.on = true; brg.in = clamp(Math.round(Number(data.in) || 3), 1, 6); brg.out = clamp(Math.round(Number(data.out) || 3), 1, 6); brg.per = clamp(per, 0.6, 8); brg.own = !!data.own; }
        else brg.on = false;
      }
      else if (type === 'breathsync') { if (brg.key) { const [a, b] = brg.key.split(':').map(Number), n = a + b; brg.s0 = brg.steps - breathSync((((brg.steps - brg.s0) % n) + n) % n, { in: a, out: b }, breathLead(brg), brg.own); brg.u = a / n; } }      // el corredor suelta el aire AHORA
      else if (type === 'head') { headFn = typeof data?.pose === 'function' ? data.pose : null; }
      else if (type === 'shots') { shot.on = !!data?.on; }
      else if (type === 'lite') { lite = clamp(Math.round(Number(data?.level) || 0), 0, 2); }      // modo ligero (lo pide el motor si el móvil no llega): menos niebla y sin reflejo, antes que menos resolución
      else if (type === 'shot') { askShot(String(data?.name || ''), Number(data?.hold) || 6, !!data?.now); }
      else if (type === 'cadence') { cad.spm = Number(data?.spm) || 0; cad.at = inst._time; }
      else if (type === 'seek') { cheer.t = 1e6; spd.t = 9; voice = null; cdHold = 0; auto.t = 9; lift.t = 9; lift.next = 10; colInit = false; colHold = 0; front = 99; }
      else if (type === 'finish') { post.pulse(0.06, 2.5); gateFlash = 1; rest.party = 1; if (!shot.rm) askShot('final', 16, true, 7.0); lift.t = 9; lift.dur = 0; cheer.t = 0; }   // ¡hecho!: te choca la mano, te saluda y se queda recuperando
      room?.event?.(type, data);
    },
    dispose() { fuera = true; try { hum?.dispose?.(); } catch { /* nada */ } room?.dispose?.(); },
    _time: 0, _debug: { get v() { return v; }, get phase() { return phase; }, get body() { return body; }, P, out, charU, cad, shot, brg },
  };
  const upd = inst.update;
  // LUCÍA HUMANA EN LA NAVE: se viste sobre el cuerpo de la robot y toma la luz de la sala (el foco del techo, los tubos y el color del tramo)
  if ((ctx.humana || globalThis.__LUCIA_HUMANA_NAVE) && globalThis.__LUCIA_SALA !== 'sin') {
    const mb = body.mesh, sh = { v: mb.material.vertexShader, f: mb.material.fragmentShader }, raiz = new THREE.Group(); raiz.visible = false; root.add(raiz);      // raiz: su mancha de luz en el suelo, que aquí sobra
    // se la espera para empezar ya con ella; con mala red empieza la robot y se cambian cuando llega
    const viste = import('./respira-humana.js').then(async (m) => { const dat = await m.cargar(THREE); if (fuera) return; const h = await m.vestir(Object.create(ctx, { cuerpo: { value: body }, root: { value: raiz } }), mb, dat, sh);
      if (fuera) { h.dispose?.(); return; } mb.material.uniforms.uSit.value = 1; mb.material.uniforms.uKl.value = envU.uKeyDir.value; try { await h.compila(); } catch { /* al pintar */ } if (!fuera) { h.ver(true); hum = h; } }).catch((e) => console.warn('nave: sigue la robot', e));
    await Promise.race([viste, new Promise((ok) => setTimeout(ok, 15000))]);
  }
  inst.update = (f) => { inst._time = f.time; upd(f); if (hum) { body.smear(0, 0); const e = hum.paso(v, f.qualityLevel ?? 2, f.totalElapsed, hr.bpm > 40 ? hr.bpm / (hr.max || 185) : 0); if (e !== eco) eco = lite = e; } };
  return inst;
}
