// RITMUP · escenario «Lucía». La coach, una robot de carcasas duras, corre DE FRENTE en su cinta,
// en una sala oscura de hojas de luz del color de la zona. Entorno estático (luz horneada en Blender); lo único vivo
// es ella: 18 piezas rígidas movidas por gait.js (zancada a la velocidad real, pies clavados a la banda).
//   · velocidad del tramo → cadencia, zancada y braceo            · zona → color de las hojas de luz y de sus filos
//   · cuenta atrás 3-2-1 → brazo arriba y dígito en el visor      · voz de la coach → ecualizador del visor y cabeceo
// No toca el audio: la voz llega como evento ('voice', { level } o { env, dur }) desde quien sabe qué clip suena.
import { gaitParams, PARTS } from './lucia/gait.js';
import { createBody } from './lucia/body.js';
import { createRoom } from './lucia/room.js';
import { worldUrl } from './kit/world.js';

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
  float t = clamp(rough * 2.0, 0.0, 2.0);
  return t < 1.0 ? mix(a, b, t) : mix(b, c, t - 1.0);
}
vec3 envCol(vec3 d, float rough) { vec2 e = envRG(d, rough); return vec3(e.r * uWhiteK) + uZone * (e.g * uZoneK); }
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

export async function createTheme(ctx) {
  const { THREE, root, rig, post, util } = ctx;
  const { clamp, clamp01, damp, smoothstep } = util;
  const B = base();

  post.set({ toneMapping: 'aces', exposure: 0.95, bloomStrength: 0.27, bloomThreshold: 0.93, bloomRadius: 0.4, vignette: 0.32, saturation: 1.03 });
  if (globalThis.__LUCIA_VIEW) post.set({ bloomStrength: 0, vignette: 0 });      // vistas de revisión: sin resplandor
  ctx.scene.background = new THREE.Color('#020304');

  // escenario: los datos vienen en los ejes de Blender (Z arriba, ella mira a −Y); aquí se giran (Y arriba, mira a +Z)
  const stage = new THREE.Group();
  stage.rotation.x = -Math.PI / 2;
  root.add(stage);

  const zone = new THREE.Color();
  const envU = { uEnv: { value: null }, uEnvOn: { value: 0 }, uWhiteK: { value: 0.33 }, uZoneK: { value: 0.30 }, uEnvGain: { value: 64 }, uZone: { value: zone } };
  const charU = {
    ...envU,
    uGlow: { value: 1.5 }, uTime: { value: 0 }, uLevel: { value: 0 }, uBpm: { value: 0 }, uHrPh: { value: 0 }, uBeatP: { value: 0 }, uEffort: { value: 0 }, uBreath: { value: 0 },
    uHrCol: { value: new THREE.Color('#30D158') }, uTalk: { value: 0 }, uDigit: { value: 3 }, uDigitK: { value: 0 }, uBlink: { value: 0 },
    uBars: { value: new Float32Array(BARS) }, uVozCol: { value: new THREE.Color(0.85, 0.95, 1.0) }, uLook: { value: new THREE.Vector2() },
  };
  // el cuerpo: malla con esqueleto y animaciones (body.js)
  const body = await createBody(ctx, { base: B, ENV, U: charU });
  const actor = new THREE.Group();          // Lucía sobre la banda
  actor.position.set(0, 0.05, BELT_Z);
  actor.add(body.mesh); stage.add(actor);
  const invActor = new THREE.Matrix4();

  // sala (luz horneada) — se monta en room.js si está el horneado; si no, un suelo y una banda de respaldo
  let room = null;
  try {
    room = await createRoom(ctx, { base: B, stage, envU, zone, BELT_Z, ENV });
  } catch (e) { console.warn('lucia: sin sala horneada', e?.message || e); }
  if (!room) {
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshBasicMaterial({ color: 0x07080a }));
    stage.add(fl);
    const belt = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 2.1), new THREE.MeshBasicMaterial({ color: 0x101114 }));
    belt.position.set(0, 0.15, BELT_Z); stage.add(belt);
  }

  // envolventes de la voz de la coach (un nivel por clip, 30 por segundo): solo lectura, no toca el audio
  let VOZ = null;
  fetch(B + 'voz.json').then((r) => (r.ok ? r.json() : null)).then((j) => { VOZ = j; }).catch(() => {});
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

  // la marca, en la consola de la cinta (texto del núcleo: versalitas de retransmisión)
  try {
    const mark = ctx.textPlane('RITMUP', { size: 72, weight: 800, tracking: 0.34, height: 0.030, intensity: 0.85, pad: 0.2 });
    mark.position.set(0, BELT_Z + 0.806, 0.952); mark.renderOrder = 6; root.add(mark);
  } catch { /* sin texto: la consola se queda con sus filos */ }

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
  let v = 0, phase = 0.1, portrait = true, hudVersion = -1, started = false;
  let talk = 0, talkT = 0, voice = null, voiceT0 = 0, level = 0, nodPh = 0;
  let cd = 0, cdN = 3, cdHold = 0, gateFlash = 0, blinkT = 4.4, lookX = 0;
  let gKind = 'talk', gW = 0, gPh = 0;
  const gest = { kind: 'talk', w: 0, t: 0 };
  // tu pulso (evento 'hr' { bpm, zone 1–5, max }): Lucía es tu avatar — marcador en el pecho, color de tu zona, respiración y cansancio
  const HRC = ['#64D2FF', '#64D2FF', '#30D158', '#FFD60A', '#FF9F0A', '#FF375F'].map((h) => new THREE.Color(h));
  const hr = { bpm: 0, target: 0, zone: 0, max: 0, ph: 0, effort: 0, breath: 0, st: '', stT: 0, was: '', wasT: 0, react: 99 };
  // gestos sin voz, solo cuando significan algo: tu pulso lleva un rato fuera de zona (o acaba de volver), respirar hondo
  // en la vuelta a la calma y celebrar al acabar. La voz manda siempre: si la coach habla, su gesto pasa por delante.
  const auto = { kind: 'talk', t: 9, dur: 0 };
  const fire = (kind, dur) => { if (auto.t < auto.dur) return false; auto.kind = kind; auto.t = 0; auto.dur = dur; return true; };
  const lift = { t: 9, dur: 0, ang: 150, flex: 12, open: 1, pump: 0, v: 0, next: 10, kind: 'breath' };
  const raiseArms = (o) => { if (lift.t < lift.dur) return; Object.assign(lift, { t: 0, pump: 0, ...o }); };
  const look = { yaw: 0, pitch: 0 };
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
      T.position.set(0, 1.40, 4.05); T.lookAt.set(0, 1.40, 0); T.fov = 29.5; T.shift.set(0, 0);
    } else {
      // horizontal: Lucía a la izquierda, como una monitora en su vídeo; a la derecha queda sitio para el perfil
      T.position.set(0, 1.42, 3.3); T.lookAt.set(0, 1.42, 0); T.fov = 23.5; T.shift.set(-0.42, 0);
    }
  };
  const camB = { p: new THREE.Vector3(), l: new THREE.Vector3() };
  let push = 0;
  let headFn = null, lean = 0;     // tu cabeza (evento 'head' { pose }): acercarte a la pantalla acerca la cámara a Lucía
  const frame0 = frameCamera;
  frameCamera = () => { frame0(); camB.p.copy(rig.target.position); camB.l.copy(rig.target.lookAt); camB.fov = rig.target.fov; camB.sx = rig.target.shift.x; camB.sy = rig.target.shift.y; };
  // CAMBIOS DE PLANO (encendidos de serie: «aportan variedad y realismo»; el evento 'shots' { on: false } o
  // `__LUCIA_SHOTS = 0` los apagan, y con «reducir movimiento» no hay ninguno). El frontal es la
  // casa: ahí te mira, lleva tu pulso y funciona el zoom de cabeza. Los otros planos salen solo con motivo y por corte
  // limpio en un golpe de la música (nunca en la cuenta atrás): perfil cuando la coach corrige la postura, piernas y pies
  // de vez en cuando en los tramos largos, y tres cuartos al empezar un tramo (el corte lo tapa el estallido del cambio;
  // en los sprints, no).
  const SHOTS = {
    // (encuadres medidos CON el marcador de la app puesto: arriba ocupa el 28 % en un iPhone y abajo el 14 %; la cara nunca
    //  queda debajo)
    perfil: { p: [3.7, 1.1, 1.0], l: [0, 1.17, -0.15], fov: 46 },       // cuerpo entero de perfil, con una hoja de luz detrás; sin la barra de la cinta
    pies: { p: [2.7, 1.15, 0.7], l: [0, 0.34, 0.12], fov: 22 },        // de la rodilla al pie, desde arriba y de lado: se ve la banda y cada pisada
    tres: { p: [1.35, 1.62, 2.55], l: [-0.12, 1.60, 0], fov: 30 },     // tres cuartos de busto, dentro del pasillo de luces (sin la barra de la cinta por delante)
  };
  const shot = { name: null, want: null, hold: 0, until: 0, wait: 0, now: false, prevBeat: 0, on: true, idle: 0, turn: 0, rm: false };
  const shotsOn = () => !shot.rm && (globalThis.__LUCIA_SHOTS != null ? globalThis.__LUCIA_SHOTS > 0 : shot.on);
  const askShot = (name, hold, now = false) => { if (!shotsOn() || !SHOTS[name]) return; shot.want = name; shot.hold = hold; shot.wait = 0; shot.now = now; };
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
      phase = (phase + (v > 0.2 ? dt / P.T : 0)) % 1;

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
      if (moving && f.nextZone == null && v < 7.2 && f.segElapsed > 8 && f.segRemaining > 9 && lift.next <= 0 && !voice && cd < 0.05) {
        raiseArms({ dur: 6.4, ang: 150, flex: 10, open: 1, kind: 'breath' }); lift.next = 26;
      }
      { // laboratorio: __LUCIA_FIRE = 'win' | 'breath' | 'bien' | 'baja' | 'animo' lanza el gesto una vez
        const dbg = globalThis.__LUCIA_FIRE;
        if (dbg) {
          globalThis.__LUCIA_FIRE = null;
          if (dbg === 'win') { lift.t = 9; lift.dur = 0; raiseArms({ dur: 4.6, ang: 160, flex: 14, open: 0, kind: 'win' }); }
          else if (dbg === 'breath') { lift.t = 9; lift.dur = 0; raiseArms({ dur: 6.4, ang: 150, flex: 10, open: 1, kind: 'breath' }); }
          else if (SHOTS[dbg]) askShot(dbg, 6);
          else { auto.t = 9; auto.dur = 0; fire(dbg, 2.6); }
        }
      }
      auto.t += dt; lift.t += dt;
      const autoOn = auto.t < auto.dur && !voice && cd < 0.05 ? 1 : 0;
      let lv = 0;
      if (lift.t < lift.dur) {
        const u = lift.t / lift.dur;
        lv = lift.kind === 'win' ? smoothstep(0, 0.13, u) * (1 - smoothstep(0.80, 1, u)) : smoothstep(0, 0.42, u) * (1 - smoothstep(0.55, 1, u));
        lift.pump = lift.kind === 'win' ? Math.max(0, Math.sin((u - 0.13) * lift.dur * 7.5)) * (u > 0.13 && u < 0.8 ? 1 : 0) : 0;
      }
      lift.v = lv;

      // gesto: en la cuenta atrás manda el brazo arriba; hablando, el gesto de lo que dice (subimos, bajamos, muy bien…)
      const vOn = voice && (f.time - voiceT0) > 0.12 && (f.time - voiceT0) < voice.dur - 0.15 ? 1 : 0;
      const gOn = vOn || autoOn ? 1 : 0;
      const kindNow = voice ? gKind : autoOn ? auto.kind : gest.kind;
      gW = damp(gW, gOn, gOn ? 7 : 4.5, dt); gPh += dt * (4 + 6 * level);
      if (cd > gW) { armR.kind = 'count'; armR.raise = cd * 0.92; armR.wob = 0; }
      else { armR.kind = kindNow; armR.raise = gW * 0.95; armR.wob = Math.sin(gPh) * (0.4 + level); }
      gest.kind = kindNow; gest.w = kindNow === 'talk' ? 0 : gW * (1 - cd) * (1 - lv); gest.t = voice ? f.time - voiceT0 : autoOn ? auto.t : gest.t + dt;

      // te mira: con «Sigue tu cabeza», gira el cuello hacia donde estás (y los «ojos» de la máscara van un poco más allá);
      // sin él, apenas un vaivén lento para que no parezca una estatua
      {
        const hw = f.reducedMotion || shot.name ? 0 : 1;          // en otro plano mira al frente, no a la cámara
        const lx = globalThis.__LUCIA_LOOK != null ? Number(globalThis.__LUCIA_LOOK) || 0 : clamp((f.head?.x || 0) / 0.10, -1, 1) * hw;
        const ly = clamp((f.head?.y || 0) / 0.08, -1, 1) * hw;
        look.yaw = damp(look.yaw, lx * 16 + 1.6 * Math.sin(f.time * 0.31) * hw, 4, dt);
        look.pitch = damp(look.pitch, ly * 7 + 0.8 * Math.sin(f.time * 0.23 + 1.3) * hw, 4, dt);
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
      if (hr.zone > 0) charU.uHrCol.value.lerp(HRC[Math.min(5, hr.zone)], 1 - Math.exp(-dt * 2)); else charU.uHrCol.value.copy(zone);
      body.update({
        v, phase, dt, gest, raise: cd * (1 - lv), level, effort: hr.effort, breath: hr.breath, nod: nod * 0.6, bounce: globalThis.__LUCIA_BOUNCE ?? 0.6, upright: globalThis.__LUCIA_UP ?? 1,
        lookYaw: look.yaw, lookPitch: look.pitch, lift: lv, liftAng: lift.ang + 5 * lift.pump, liftFlex: lift.flex + 16 * lift.pump, liftOpen: lift.open,
      });
      actor.updateMatrixWorld(true); invActor.copy(actor.matrixWorld).invert();

      // cámara viva: se mece despacio a los lados y se acerca cuando el tramo aprieta (nada brusco)
      if (!view() || view() === 'full') {
        push = damp(push, clamp01((v - 8.5) / 5), 0.9, dt);
        const k = f.reducedMotion ? 0 : 1, sw = Math.sin(f.time * 0.23);
        // tu cabeza (si la app la sigue): te acercas a la pantalla ⇒ la cámara se acerca a Lucía (hasta ~20 % más grande con
        // 12 cm); te echas atrás ⇒ se retira un poco. La pose ya viene filtrada (sin el rebote de la zancada) y con su peso.
        let hz = 0;
        if (headFn && k && !shot.name) { try { const hp = headFn(); if (hp && hp.w > 0) hz = clamp(-hp.z / 0.12, -1, 1) * hp.w; } catch { hz = 0; } }
        if (globalThis.__LUCIA_LEAN != null) hz = Number(globalThis.__LUCIA_LEAN) || 0;      // laboratorio
        lean = damp(lean, hz, 5, dt);
        const zin = Math.max(0, lean), zout = Math.max(0, -lean);
        rig.target.position.set(camB.p.x + sw * 0.09 * k, camB.p.y + Math.sin(f.time * 0.17 + 1.0) * 0.025 * k + 0.07 * zin,
          camB.p.z - 0.42 * push * k - 0.65 * zin + 0.45 * zout);
        rig.target.lookAt.set(camB.l.x + sw * 0.012 * k, camB.l.y + 0.02 * push * k + 0.07 * zin, camB.l.z);
        // cambio de plano
        shot.rm = !!f.reducedMotion;
        const onBeat = f.beat > 0.7 && shot.prevBeat <= 0.7; shot.prevBeat = f.beat;
        if (shot.want === 'tres' && shot.name !== 'tres' && f.zone === 'sprint') shot.want = shot.name;      // en un sprint no se mueve nada
        // variedad en los tramos largos: si lleva más de un minuto de frente y queda tramo, un plano corto (pies, tres cuartos…)
        if (shot.name || shot.want) shot.idle = 0; else shot.idle += dt;
        if (shot.idle > 64 && shotsOn() && f.status === 'running' && !f.paused && v > 4 && f.zone !== 'sprint' && !voice && cdHold <= 0
          && (Number.isFinite(f.timeToNext) ? f.timeToNext : 0) > 20) { askShot(shot.turn++ % 2 ? 'tres' : 'pies', 6.5); shot.idle = 0; }
        if (shot.name && (f.time > shot.until || cdHold > 0 || !shotsOn() || f.status !== 'running')) { if (shot.want === shot.name) { shot.want = null; shot.wait = 0; shot.now = cdHold > 0; } }
        if (shot.want !== shot.name) {
          shot.wait += dt;
          if (shot.now || onBeat || shot.wait > 0.7) { shot.name = shot.want; shot.until = f.time + shot.hold; shot.now = false; shot.cut = true; }
        }
        const T = rig.target;
        if (shot.name) {
          const S = SHOTS[shot.name], dr = (f.time - (shot.until - shot.hold)) * 0.012 * k;      // una deriva lentísima: el plano no está muerto
          T.position.set(S.p[0] + dr, S.p[1], S.p[2] + dr * 0.6); T.lookAt.set(S.l[0], S.l[1], S.l[2]); T.fov = S.fov; T.shift.set(0, 0);
        } else if (camB.fov) { T.fov = camB.fov; T.shift.set(camB.sx || 0, camB.sy || 0); }
        if (shot.cut) { shot.cut = false; rig.snap(); }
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
      tick = Math.max(0, tick - dt * 2.2);
      const burst = f.reducedMotion ? 0 : gateFlash * gateFlash;
      // Lucía y los reflejos de la sala toman el color nuevo cuando el frente llega a su altura
      zone.copy(colNow).lerp(colNext, front < 90 ? smoothstep(front + 3, front - 3, 1.0) : 0);
      charU.uTime.value = f.time;
      charU.uTalk.value = talk;
      charU.uDigit.value = cdN; charU.uDigitK.value = smoothstep(0.35, 0.9, cd);
      charU.uBlink.value = blinkT < 0 ? 1 : 0;
      charU.uGlow.value = 1.5 + 1.0 * gateFlash + 1.6 * burst + 0.5 * (f.reducedMotion ? 0 : tick) + 0.25 * (f.reducedMotion ? 0 : f.spectrum.bass);
      room?.update(f, { v, phase, P, feet: body.feetIn(invActor), gateFlash, actor, colNow, colNext, front, frontW: 3.2, burst, tick: f.reducedMotion ? 0 : tick });
    },
    event(type, data) {
      if (type === 'countdown') { cdN = clamp(Math.round(data?.n ?? 3), 1, 3); cdHold = 1.15; tick = 1; }   // cada número, un pulso de luz
      else if (type === 'gate') {
        // cambio de tramo: la sala ya es del color nuevo y estalla (un destello que se apaga en ~0,7 s; nada de parpadeos)
        gateFlash = 1; cdHold = 0; post.pulse(0.09, 1.5);
        if (front < 90) { colNow.copy(colNext); colHold = 2.2; front = 99; }
        askShot('tres', 8, true);                     // el corte, dentro del estallido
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
          gKind = /^form_1/.test(id) ? 'pecho' : /^form_3/.test(id) ? 'alto' : /^form_4/.test(id) ? 'brazos' : /^(breath|recover|pause)/.test(id) ? 'respira'
            : /^(up|sprintpre|inclup|hrlow|wslow)/.test(id) ? 'sube' : /^(down|recoverpre|incldown|hrhigh|wfast)/.test(id) ? 'baja'
            : /^(hard|last30|last10|now_sprint|now_fast|now_run|resume)/.test(id) ? 'animo' : /^(good|halfseg|finish)/.test(id) ? 'bien'
            : /^hydration/.test(id) ? 'agua' : /^(now_jog|now_walk|now_cooldown|cooldownstart)/.test(id) ? 'calma' : /^checkin/.test(id) ? 'duda' : 'talk';
          if (gKind === 'pecho' || gKind === 'alto' || gKind === 'brazos') askShot('perfil', Math.max(4.5, data.dur + 1.5));   // la postura se ve de perfil
        } else if (data && data.stop) voice = null;
      } else if (type === 'hr') {
        // dos remitentes: el marcador de Lucía ({ bpm, zone, hrMax }) y el pulso grande del HUD ({ bpm, min, max } = franja
        // objetivo). Del segundo solo vale la cifra: su `max` no es tu pulso máximo y no trae zona.
        hr.target = Number(data?.bpm) || 0;
        if (data && 'zone' in data) { hr.zone = Number(data.zone) || 0; hr.max = Number(data.hrMax ?? data.max) || hr.max; hr.st = typeof data.st === 'string' ? data.st : ''; }
      }
      else if (type === 'head') { headFn = typeof data?.pose === 'function' ? data.pose : null; }
      else if (type === 'shots') { shot.on = !!data?.on; }
      else if (type === 'shot') { askShot(String(data?.name || ''), Number(data?.hold) || 6, !!data?.now); }
      else if (type === 'cadence') { cad.spm = Number(data?.spm) || 0; cad.at = inst._time; }
      else if (type === 'seek') { voice = null; cdHold = 0; auto.t = 9; lift.t = 9; lift.next = 10; colInit = false; colHold = 0; front = 99; }
      else if (type === 'finish') { post.pulse(0.06, 2.5); lift.t = 9; lift.dur = 0; raiseArms({ dur: 4.6, ang: 160, flex: 14, open: 0, kind: 'win' }); }   // ¡hecho!: los dos puños arriba
      room?.event?.(type, data);
    },
    dispose() { room?.dispose?.(); },
    _time: 0, _debug: { get v() { return v; }, get phase() { return phase; }, get body() { return body; }, P, out, charU, cad, shot },
  };
  const upd = inst.update;
  inst.update = (f) => { inst._time = f.time; upd(f); };
  return inst;
}
