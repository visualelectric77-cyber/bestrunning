// RITMUP · «Lucía» v2 · el cuerpo: malla continua con esqueleto (65 huesos) y animaciones hechas por un animador
// (Quaternius, CC0: reposo, hablar, andar, trote, sprint), convertida en androide en tools/lucia-lab/v2/build.py.
// Aquí: carga del binario, esqueleto de three (SkinnedMesh), mezcla de animaciones por velocidad y el material:
// carcasa de perla / juntas de fibra decididas POR PÍXEL con un campo de distancia (bordes limpios), filos de luz de zona,
// pelo esculpido y el visor-pantalla de la voz.
const BARS = 9;

const VERT = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
attribute vec4 aF;                   // F (m, >0 carcasa), P (m a la costura), G (filo de luz 0..1), oclusión
attribute vec3 aUvM;                 // u, v (visor), material (0 cuerpo, 1 pelo, 2 visor)
varying vec3 vN, vW, vRest;
varying vec4 vF;
varying vec3 vUvM;
void main() {
  vec3 transformed = position;
  vec3 objectNormal = normal;
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  vec4 wp = modelMatrix * vec4(transformed, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(modelMatrix) * objectNormal);
  vF = aF; vUvM = aUvM; vRest = position;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const FRAG = /* glsl */ `
precision highp float;
uniform float uGlow, uTime, uTalk, uDigit, uDigitK, uBlink, uLevel, uBpm, uHrPh, uBeatP, uEffort, uBreath;
uniform vec3 uHrCol;
uniform float uBars[${BARS}];
uniform vec3 uVozCol;
uniform vec3 uKit;                   // ropa (versión deportiva): altura de la cintura, del bajo de la malla y 1 si lleva ropa
uniform float uIgnite;               // modo sprint (0..1): la fibra de las juntas se enciende por dentro
uniform vec3 uSpd; uniform float uSpdK;   // velocidad nueva en el visor al cambiar de tramo: decenas (−1 = no hay), unidades, décimas · cuánto se ve
uniform float uSmile;                // 0 = línea neutra · 1 = contenta: la línea se parte en dos ojos arqueados (∩ ∩)
uniform vec2 uLook;                  // hacia dónde mira (−1..1): lo de la máscara se desplaza un poco, como unos ojos
varying vec3 vN, vW, vRest;
varying vec4 vF;
varying vec3 vUvM;
ENV_CHUNK
float seg(vec2 p, vec2 a, vec2 b, float w) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return 1.0 - smoothstep(w, w * 1.6, length(pa - ba * h)); }
float digit(vec2 p, float n) {
  float w = 0.13;
  float A = seg(p, vec2(-0.45, 0.9), vec2(0.45, 0.9), w), B = seg(p, vec2(0.5, 0.82), vec2(0.5, 0.08), w), C = seg(p, vec2(0.5, -0.08), vec2(0.5, -0.82), w);
  float D = seg(p, vec2(-0.45, -0.9), vec2(0.45, -0.9), w), E = seg(p, vec2(-0.5, -0.08), vec2(-0.5, -0.82), w), G = seg(p, vec2(-0.42, 0.0), vec2(0.42, 0.0), w);
  if (n < 1.5) return max(B, C);
  if (n < 2.5) return max(max(max(A, B), max(G, E)), D);
  return max(max(max(A, B), max(G, C)), D);
}
// dígito de 7 segmentos completo (0–9) para las pulsaciones
float seg7(vec2 p, int n) {
  int MASK[10] = int[10](63, 6, 91, 79, 102, 109, 125, 7, 127, 111);
  int k = MASK[clamp(n, 0, 9)]; float w = 0.15, a = 0.0;
  if ((k & 1) != 0) a = max(a, seg(p, vec2(-0.42, 0.9), vec2(0.42, 0.9), w));
  if ((k & 2) != 0) a = max(a, seg(p, vec2(0.5, 0.80), vec2(0.5, 0.10), w));
  if ((k & 4) != 0) a = max(a, seg(p, vec2(0.5, -0.10), vec2(0.5, -0.80), w));
  if ((k & 8) != 0) a = max(a, seg(p, vec2(-0.42, -0.9), vec2(0.42, -0.9), w));
  if ((k & 16) != 0) a = max(a, seg(p, vec2(-0.5, -0.10), vec2(-0.5, -0.80), w));
  if ((k & 32) != 0) a = max(a, seg(p, vec2(-0.5, 0.80), vec2(-0.5, 0.10), w));
  if ((k & 64) != 0) a = max(a, seg(p, vec2(-0.40, 0.0), vec2(0.40, 0.0), w));
  return a;
}
float gs(float u, float c, float s) { float d = (u - c) / s; return exp(-d * d); }
// brillo de los reflejos (0 = espejo … 1 = mate). Con el espejo, las luces finas de la sala salían como vetas y esquirlas
// que corrían por el cuerpo al moverse («grietas»): barniz satinado en la carcasa y fibra más mate.
#define RSHELL 0.50
#define RFIBER 0.60
// un latido de electrocardiograma (u 0..1): P, QRS, T
float ecg(float u) { return 0.10 * gs(u, 0.18, 0.035) - 0.13 * gs(u, 0.365, 0.012) + 1.0 * gs(u, 0.40, 0.013) - 0.24 * gs(u, 0.436, 0.014) + 0.22 * gs(u, 0.63, 0.05); }
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  if (!gl_FrontFacing) N = -N;
  float nv = clamp(dot(N, V), 0.0, 1.0);
  vec3 R = reflect(-V, N);
  float fres = pow(1.0 - nv, 5.0);
  float ao = smoothstep(0.05, 0.9, vF.w);
  int m = int(vUvM.z + 0.5);
  vec3 col;
  if (m == 0) {
    float F = vF.x, P = vF.y;
    float e = fwidth(F) * 1.1 + 0.00015;
    float shell = smoothstep(-e, e, F);
    // carcasa: perla con barniz (vira a frío en los bordes)
    vec3 alb = mix(vec3(0.80, 0.79, 0.80), vec3(0.72, 0.76, 0.84), fres * 0.8);
    alb = mix(alb, alb * vec3(1.05, 0.94, 0.90), uEffort * 0.5);          // con el esfuerzo, la perla se calienta un punto
    float so = mix(0.30, 1.0, ao);
    vec3 sc = envCol(N, 1.0) * alb * (0.26 + 0.74 * ao) + envCol(R, RSHELL) * (0.05 + 0.95 * fres) * so * 1.2 + envCol(R, 0.45) * 0.10 * so;
    sc = min(sc, vec3(1.08));
    // junta: fibra oscura satinada, con un tejido muy fino
    vec3 f0 = vec3(0.045, 0.047, 0.052);
    vec3 jc = envCol(R, RFIBER) * (f0 + (1.0 - f0) * fres) * mix(0.25, 1.0, ao) + envCol(N, 1.0) * vec3(0.012) * ao;
    // MODO SPRINT: en los tramos rápidos la fibra se enciende por dentro con el color del tramo — hilos de luz que suben
    // por cada junta y laten con tu pulso; más viva junto al canto de la carcasa
    if (uIgnite > 0.003) {
      // (luz lisa, sin dibujo: a Nacho las rayas sobre el cuerpo no le gustan) sale de dentro, por el canto de la carcasa,
      // y una onda lenta la recorre de abajo arriba
      float core = exp(-max(-F, 0.0) / 0.010);
      float wave = 0.5 + 0.5 * sin(vRest.z * 7.0 - uTime * 3.2);
      jc += uZone * uIgnite * (0.16 + 1.05 * core) * (0.70 + 0.30 * wave) * (0.85 + 0.55 * uBeatP) * mix(0.55, 1.0, ao);
    }
    col = mix(jc, sc, shell);
    // ROPA (versión deportiva): tejido técnico mate sobre el cuerpo. Camiseta del color de la zona y malla grafito; las
    // bandas (cinturilla, dobladillos) son rectas porque se miden en la postura de reposo; ribete reflectante en los cantos.
    float cloth = step(0.025, P) * (1.0 - shell) * uKit.z;
    if (cloth > 0.5) {
      float z = vRest.z, zT = uKit.x, zH = uKit.y;
      float aw = fwidth(z) * 1.2 + 0.0004;
      float top = smoothstep(zT - aw, zT + aw, z);
      vec3 kc = mix(vec3(0.030, 0.031, 0.035), uZone * 0.36 + vec3(0.022), top);        // malla grafito · camiseta en el tono de la zona, teñido profundo
      // cinturilla elástica (2,6 cm, con canalé fino) y dobladillos
      float wb = smoothstep(zT - 0.026 - aw, zT - 0.026 + aw, z) * (1.0 - top);
      kc = mix(kc, vec3(0.062, 0.064, 0.070) * (0.86 + 0.14 * sin(z * 2600.0)), wb);
      float hemT = top * (1.0 - smoothstep(zT + 0.011 - aw, zT + 0.011 + aw, z));
      kc *= 1.0 - 0.28 * hemT;
      float hemS = (1.0 - top) * (1.0 - smoothstep(zH + 0.017 - aw, zH + 0.017 + aw, z));
      kc = mix(kc, vec3(0.055, 0.057, 0.062), hemS);
      // punto técnico: una trama muy fina que se pierde con la distancia
      float kn = sin((vRest.x + vRest.z) * 1500.0) * sin((vRest.x - vRest.z) * 1500.0 + vRest.y * 900.0);
      kc *= 1.0 + 0.10 * kn * (1.0 - smoothstep(0.0010, 0.0030, fwidth(vRest.z)));
      vec3 cc = envCol(N, 1.0) * kc * (0.30 + 0.70 * ao) * 2.4 + envCol(N, 1.0) * fres * 0.06 + envCol(R, 0.8) * 0.018 * ao;
      // ribete reflectante (1,6 mm) en la cinturilla y en el bajo de la malla: devuelve la luz hacia quien mira
      float pipe = (1.0 - smoothstep(0.0008, 0.0008 + aw, abs(z - (zT - 0.026)))) + (1.0 - smoothstep(0.0008, 0.0008 + aw, abs(z - (zH + 0.017))));
      cc += vec3(0.62, 0.66, 0.70) * min(pipe, 1.0) * (0.25 + 0.75 * nv * nv) * envCol(N, 1.0) * 3.0;
      col = cc;
    }
    // canto de la carcasa: sombra en la junta pegada al borde (relieve) y un filo claro en el canto
    col *= 1.0 - 0.6 * exp(-max(-F, 0.0) / 0.0022) * (1.0 - shell);
    col += envCol(R, 0.2) * 0.25 * exp(-abs(F - 0.0006) / 0.0005) * shell;
    // filo de luz del color de la zona
    // marcador de pulso: una ventana rehundida en el propio pecho (coordenadas en metros sobre la superficie)
    {
      vec2 p = (vUvM.xy - 0.5) * 0.40;
      vec2 wh = vec2(0.072, 0.050); float wr = 0.016;
      vec2 dq = abs(p) - (wh - wr);
      float sd = length(max(dq, 0.0)) + min(max(dq.x, dq.y), 0.0) - wr;
      float aa = fwidth(sd) * 1.2 + 0.0002;
      float inside = 1.0 - smoothstep(-aa, aa, sd);
      float on = step(1.0, uBpm);
      vec3 scol = mix(uZone, uHrCol, on);
      // la carcasa se oscurece hacia el hueco (está rehundido)
      col *= 1.0 - 0.30 * exp(-max(sd - 0.004, 0.0) / 0.006);
      // vidrio con el marcador
      vec3 glass = envCol(R, 0.06) * (0.04 + 0.96 * fres) + envCol(R, 0.45) * 0.02;
      vec2 q = p / wh; float scr = 0.0;
      float u = fract(q.x * 0.75 - uHrPh);
      float yy = mix(0.16 * sin((q.x * 2.0 - uBreath) * 3.14159), ecg(u) * 0.62, on);
      float d = abs(q.y - (-0.60 + yy));
      float hd = 0.40 + 0.60 * smoothstep(0.0, 1.0, fract(q.x * 0.375 - uHrPh * 0.5 + 0.5));
      scr += (1.0 - smoothstep(0.045, 0.095, d)) * hd * (1.0 - smoothstep(0.82, 0.94, abs(q.x)));
      scr += exp(-d * d / 0.05) * 0.10 * (1.0 - smoothstep(0.7, 0.95, abs(q.x)));
      if (on > 0.5) {
        int b = int(uBpm + 0.5); int c2 = b / 100, c1 = (b / 10) % 10, c0 = b % 10;
        float st = 0.50, x0 = c2 > 0 ? -st : -st * 0.5; vec2 sz = vec2(0.19, 0.30); float yc = 0.34;
        if (c2 > 0) scr += seg7((q - vec2(x0, yc)) / sz, c2);
        scr += seg7((q - vec2(x0 + (c2 > 0 ? st : 0.0), yc)) / sz, c1);
        scr += seg7((q - vec2(x0 + (c2 > 0 ? 2.0 * st : st), yc)) / sz, c0);
      }
      vec3 screen = glass * (0.55 + 0.45 * smoothstep(0.0, -0.010, sd)) + scol * (scr * (1.5 + 1.6 * uBeatP) + exp(-dot(q, q) * 1.2) * 0.07 * uBeatP);
      col = mix(col, screen, inside);
      // bisel fino de metal y un aro de luz que late
      vec3 mf0 = vec3(0.92, 0.70, 0.52);
      float bezel = smoothstep(-aa, aa, sd) * (1.0 - smoothstep(0.0026 - aa, 0.0026 + aa, sd));
      col = mix(col, min(envCol(R, 0.2) * (mf0 + (1.0 - mf0) * fres) * 1.1, vec3(1.0)), bezel);
      float halo = smoothstep(0.0024, 0.0030, sd) * (1.0 - smoothstep(0.0030, 0.0058, sd));
      col += scol * halo * (0.45 + 1.5 * uBeatP);
    }
    float line = smoothstep(0.0009, 0.0015, F) * (1.0 - smoothstep(0.0030, 0.0038, F)) * vF.z;
    col += mix(uZone, uHrCol, 0.5 * step(1.0, uBpm)) * uGlow * line * (1.0 + 0.9 * uBeatP);   // los filos laten con tu pulso
  } else if (m == 1) {                            // casco y coleta: la misma perla que la carcasa
    // la abertura del visor se recorta aquí, por píxel (F < 0 = hueco; el vidrio va 3,5 mm por dentro): canto nítido,
    // con su bisel en sombra y el mismo filo de luz que las juntas del cuerpo
    float Fh = vF.x;
    if (Fh < 0.0) discard;
    vec3 alb = mix(vec3(0.80, 0.79, 0.80), vec3(0.72, 0.76, 0.84), fres * 0.8);
    float so = mix(0.30, 1.0, ao);
    col = min(envCol(N, 1.0) * alb * (0.26 + 0.74 * ao) + envCol(R, RSHELL) * (0.05 + 0.95 * fres) * so * 1.2 + envCol(R, 0.45) * 0.10 * so, vec3(1.08));
    float aw = fwidth(Fh) + 1e-5;
    float bev = 1.0 - smoothstep(0.0, 0.0045, Fh);
    col *= 1.0 - 0.72 * bev * bev;
    float hl = smoothstep(0.0012 - aw, 0.0012 + aw, Fh) * (1.0 - smoothstep(0.0026 - aw, 0.0026 + aw, Fh)) * vF.z;
    col += mix(uZone, uHrCol, 0.5 * step(1.0, uBpm)) * uGlow * hl * 0.8 * (1.0 + 0.9 * uBeatP);
  } else if (m == 3) {                            // coletero: metal champán
    vec3 f0 = vec3(0.92, 0.70, 0.52);
    col = min(envCol(R, 0.2) * (f0 + (1.0 - f0) * fres) * 1.1, vec3(1.0));
  } else {                                        // máscara: vidrio negro; dentro, las ondas de la voz
    // (reflejo satinado, no de espejo: con el visor curvo, las hojas de luz y el suelo se dibujaban dentro como si hubiera algo detrás del vidrio)
    vec3 glass = envCol(R, 0.10) * (0.05 + 0.95 * fres) * 0.9 + envCol(R, 0.5) * 0.03;
    vec2 p = vec2(vUvM.x * 2.0 - 1.0, vUvM.y * 2.0 - 1.0) - uLook * vec2(0.16, 0.10);
    float cy = 0.22, scr = 0.0;
    float quiet = (1.0 - uTalk) * (1.0 - uDigitK);
    // en silencio: una línea fina que respira (y «parpadea»)
    // expresión, sin rasgos de persona: contenta, la línea se parte en dos arcos (∩ ∩); con el esfuerzo se concentra
    // (los extremos de dentro bajan un poco y se acorta)
    float ax = abs(p.x), hs = uSmile, arc = (ax - 0.25) / 0.17;
    float yl = cy + hs * 0.085 * (1.0 - arc * arc) - uEffort * (1.0 - hs) * 0.040 * (1.0 - smoothstep(0.0, 0.45, ax));
    float gap = 1.0 - hs * (1.0 - smoothstep(0.05, 0.09, ax));
    float ends = 1.0 - smoothstep(mix(0.40 - 0.05 * uEffort, 0.36, hs), mix(0.56 - 0.07 * uEffort, 0.43, hs), ax);
    float ln = (1.0 - smoothstep(0.010 + 0.006 * hs, 0.026 + 0.010 * hs, abs(p.y - yl))) * ends * gap;
    scr += ln * (0.50 + 0.22 * sin(uTime * 1.3) + 0.45 * hs) * quiet * (1.0 - uBlink * (1.0 - hs));
    // hablando: ondas de voz (barras simétricas, más altas en el centro, que siguen el volumen real)
    float x = p.x / 0.60;
    if (abs(x) < 1.0) {
      float n = 25.0, t = (x * 0.5 + 0.5) * n, fi = floor(t), cxb = abs(fract(t) - 0.5);
      float c = fi / (n - 1.0) * 2.0 - 1.0;
      float env = exp(-c * c * 2.4);
      float osc = 0.5 + 0.5 * sin(uTime * (10.0 + 4.0 * sin(fi * 1.7)) + fi * 2.1);
      float h = 0.022 + uLevel * env * (0.30 + 0.70 * osc) * 0.52;
      float bar = (1.0 - smoothstep(0.22, 0.32, cxb)) * (1.0 - smoothstep(h, h + 0.022, abs(p.y - cy)));
      scr += bar * uTalk * (1.0 - uDigitK);
    }
    // cuenta atrás: 3 · 2 · 1 en grande
    scr += digit(vec2(p.x / 0.26, (p.y - cy) / 0.40), uDigit) * uDigitK;
    // cambio de tramo: la velocidad nueva en grande («12,5»), un par de segundos
    if (uSpdK > 0.003) {
      float gw = 0.205, two = step(0.0, uSpd.x), sp = 0.0;
      vec2 q = vec2(p.x, (p.y - cy) / 0.42);
      float x1 = mix(-0.19, -0.06, two);
      if (two > 0.5) sp = max(sp, seg7(vec2((q.x + 0.36) / gw, q.y), int(uSpd.x + 0.5)));
      sp = max(sp, seg7(vec2((q.x - x1) / gw, q.y), int(uSpd.y + 0.5)));
      sp = max(sp, seg(vec2((q.x - x1 - 0.18) / gw, q.y), vec2(0.0, -0.80), vec2(-0.14, -1.16), 0.15));     // la coma
      sp = max(sp, seg7(vec2((q.x - x1 - 0.36) / gw, q.y), int(uSpd.z + 0.5)));
      scr = mix(scr, sp, uSpdK);
    }
    col = glass + mix(uVozCol, uZone, 0.30) * scr * 2.6;
  }
  gl_FragColor = vec4(col, 1.0);
  OUTPUT_CHUNK
}`;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sstep = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export async function createBody(ctx, { base, ENV, U }) {
  const { THREE } = ctx;
  const r = await fetch(base + 'lucia5.bin');
  if (!r.ok) throw new Error('lucia: no se pudo cargar lucia5.bin');
  const buf = await r.arrayBuffer();
  const dv = new DataView(buf); const hl = dv.getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  const off = 4 + hl, n = head.count, st = head.stride;
  const oct = head.nrm === 'oct24';      // normal octaédrica de 12 + 12 bits (lucia5.bin); antes, 8 bits por eje
  const pos = new Float32Array(n * 3), nor = oct ? new Float32Array(n * 3) : new Int8Array(n * 3), si = new Uint16Array(n * 4), sw = new Uint8Array(n * 4), aF = new Float32Array(n * 4), aU = new Float32Array(n * 3);
  const d = new DataView(buf, off, n * st);
  for (let i = 0; i < n; i++) {
    const o = i * st;
    pos[i * 3] = d.getFloat32(o, true); pos[i * 3 + 1] = d.getFloat32(o + 4, true); pos[i * 3 + 2] = d.getFloat32(o + 8, true);
    if (oct) {
      const b0 = d.getUint8(o + 12), b1 = d.getUint8(o + 13), b2 = d.getUint8(o + 14);
      let nx = ((b0 | ((b1 & 15) << 8)) / 4095) * 2 - 1, ny = (((b1 >> 4) | (b2 << 4)) / 4095) * 2 - 1;
      const nz = 1 - Math.abs(nx) - Math.abs(ny), t = Math.max(-nz, 0);
      nx += nx >= 0 ? -t : t; ny += ny >= 0 ? -t : t;
      const l = Math.hypot(nx, ny, nz) || 1;
      nor[i * 3] = nx / l; nor[i * 3 + 1] = ny / l; nor[i * 3 + 2] = nz / l;
    } else { nor[i * 3] = d.getInt8(o + 12); nor[i * 3 + 1] = d.getInt8(o + 13); nor[i * 3 + 2] = d.getInt8(o + 14); }
    aU[i * 3 + 2] = d.getUint8(o + 15);
    for (let k = 0; k < 4; k++) { si[i * 4 + k] = d.getUint8(o + 16 + k); sw[i * 4 + k] = d.getUint8(o + 20 + k); }
    aF[i * 4] = (d.getInt16(o + 24, true) / 32767) * head.fScale; aF[i * 4 + 1] = head.kit ? (d.getUint16(o + 26, true) / 65535) * head.pScale : 0;
    aF[i * 4 + 2] = d.getUint8(o + 28) / 255; aF[i * 4 + 3] = d.getUint8(o + 29) / 255;
    aU[i * 3] = d.getUint8(o + 30) / 255; aU[i * 3 + 1] = d.getUint8(o + 31) / 255;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, !oct));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
  g.setAttribute('aF', new THREE.BufferAttribute(aF, 4));
  g.setAttribute('aUvM', new THREE.BufferAttribute(aU, 3));
  const io = off + n * st;
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(buf.slice(io, io + head.index * 4)), 1));
  const anim = new Float32Array(buf.slice(io + head.index * 4, io + head.index * 4 + head.animFloats * 4));

  // esqueleto
  const NB = head.bones.length;
  const bones = [], byName = {};
  const m4 = new THREE.Matrix4(), sc = new THREE.Vector3();
  const restQ = new Float32Array(NB * 4);
  const rig = new THREE.Group();
  head.bones.forEach((b, i) => {
    const bone = new THREE.Bone(); bone.name = b.name;
    m4.fromArray(b.rest); m4.decompose(bone.position, bone.quaternion, sc);
    restQ.set([bone.quaternion.x, bone.quaternion.y, bone.quaternion.z, bone.quaternion.w], i * 4);
    bones.push(bone); byName[b.name] = i;
  });
  head.bones.forEach((b, i) => { (b.parent >= 0 ? bones[b.parent] : rig).add(bones[i]); });
  rig.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  const mesh = new THREE.SkinnedMesh(g, new THREE.ShaderMaterial({
    uniforms: Object.assign(U, { uKit: { value: new THREE.Vector3(head.kit?.zTop || 0, head.kit?.zHem || 0, head.kit ? 1 : 0) } }), vertexShader: VERT, side: THREE.DoubleSide,
    fragmentShader: FRAG.replace('ENV_CHUNK', ENV).replace('OUTPUT_CHUNK', ctx.shaders.OUTPUT),
  }));
  mesh.frustumCulled = false;
  // (Probada el 2 dic 2026 una sombra del cuerpo proyectada sobre la banda —el mismo cuerpo aplastado, mezclado con «mínimo»—:
  //  no se distingue, la banda es casi negra. No compensa otra pasada del cuerpo; se quitó.)
  mesh.add(rig);
  mesh.bind(skeleton, new THREE.Matrix4());

  // animaciones: por clip, cuaterniones locales [fotograma][hueso] y la posición de la pelvis
  const clips = {};
  for (const [k, c] of Object.entries(head.clips)) {
    const q = anim.subarray(c.off, c.off + c.frames * NB * 4), p = anim.subarray(c.off + c.frames * NB * 4, c.off + c.frames * NB * 4 + c.frames * 3);
    let mz = 0; for (let f = 0; f < c.frames; f++) mz += p[f * 3 + 2]; mz /= c.frames;
    const mean = new Float32Array(NB * 4);
    for (let f = 0; f < c.frames; f++) for (let b = 0; b < NB; b++) {
      const o = f * NB * 4 + b * 4; const sg = q[o] * q[b * 4] + q[o + 1] * q[b * 4 + 1] + q[o + 2] * q[b * 4 + 2] + q[o + 3] * q[b * 4 + 3] < 0 ? -1 : 1;
      for (let j = 0; j < 4; j++) mean[b * 4 + j] += q[o + j] * sg;
    }
    for (let b = 0; b < NB; b++) { const l = Math.hypot(mean[b * 4], mean[b * 4 + 1], mean[b * 4 + 2], mean[b * 4 + 3]) || 1; for (let j = 0; j < 4; j++) mean[b * 4 + j] /= l; }
    clips[k] = { q, p, frames: c.frames, dur: c.dur, meanZ: mz, mean };
  }
  const Q = new Float32Array(NB * 4), PV = new Float32Array(3), TQ = new Float32Array(NB * 4);
  const iPel = byName.pelvis;
  /** Suma en Q/PV la pose del clip en la fase ph (0..1) con peso wgt (la primera llamada de cada fotograma pone a cero). */
  function add(clip, ph, wgt, first, bounce = 1, amp = 1, ampT = amp) {
    const c = clips[clip]; if (!c || wgt <= 0.0001) return;
    ph += c.psi;                                      // fase común: 0 = pie izquierdo lo más atrás (cada clip empieza donde quiere)
    const x = (ph - Math.floor(ph)) * c.frames; const i0 = Math.floor(x) % c.frames, i1 = (i0 + 1) % c.frames, t = x - Math.floor(x);
    const a = i0 * NB * 4, b = i1 * NB * 4, q = c.q;
    for (let k = 0; k < NB; k++) {
      const o = k * 4;
      let x0 = q[a + o], y0 = q[a + o + 1], z0 = q[a + o + 2], w0 = q[a + o + 3];
      let x1 = q[b + o], y1 = q[b + o + 1], z1 = q[b + o + 2], w1 = q[b + o + 3];
      if (x0 * x1 + y0 * y1 + z0 * z1 + w0 * w1 < 0) { x1 = -x1; y1 = -y1; z1 = -z1; w1 = -w1; }
      let qx = x0 + (x1 - x0) * t, qy = y0 + (y1 - y0) * t, qz = z0 + (z1 - z0) * t, qw = w0 + (w1 - w0) * t;
      const am = TORSO[k] ? ampT : amp;
      if (am < 0.999) {                               // amplitud: hacia la pose media del clip (zancada más corta, tronco quieto)
        const amp = am, M = c.mean; let mx = M[o], my = M[o + 1], mz2 = M[o + 2], mw = M[o + 3];
        if (mx * qx + my * qy + mz2 * qz + mw * qw < 0) { mx = -mx; my = -my; mz2 = -mz2; mw = -mw; }
        qx = mx + (qx - mx) * amp; qy = my + (qy - my) * amp; qz = mz2 + (qz - mz2) * amp; qw = mw + (qw - mw) * amp;
      }
      if (first) { Q[o] = qx * wgt; Q[o + 1] = qy * wgt; Q[o + 2] = qz * wgt; Q[o + 3] = qw * wgt; } else {
        if (Q[o] * qx + Q[o + 1] * qy + Q[o + 2] * qz + Q[o + 3] * qw < 0) { qx = -qx; qy = -qy; qz = -qz; qw = -qw; }
        Q[o] += qx * wgt; Q[o + 1] += qy * wgt; Q[o + 2] += qz * wgt; Q[o + 3] += qw * wgt;
      }
    }
    const p = c.p; const pz = c.meanZ + ((p[i0 * 3 + 2] + (p[i1 * 3 + 2] - p[i0 * 3 + 2]) * t) - c.meanZ) * bounce;
    const px = p[i0 * 3] + (p[i1 * 3] - p[i0 * 3]) * t, py = p[i0 * 3 + 1] + (p[i1 * 3 + 1] - p[i0 * 3 + 1]) * t;
    if (first) { PV[0] = px * wgt; PV[1] = py * wgt; PV[2] = pz * wgt; } else { PV[0] += px * wgt; PV[1] += py * wgt; PV[2] += pz * wgt; }
  }
  /** Mezcla hacia otro clip solo una lista de huesos (gestos al hablar con un brazo, sin dejar de correr). */
  function overlay(clip, ph, list, wgt) {
    const c = clips[clip]; if (!c || wgt <= 0.001) return;
    const x = (ph - Math.floor(ph)) * c.frames; const i0 = Math.floor(x) % c.frames, i1 = (i0 + 1) % c.frames, t = x - Math.floor(x);
    const a = i0 * NB * 4, b = i1 * NB * 4, q = c.q;
    for (const k of list) {
      const o = k * 4;
      let qx = q[a + o] + (q[b + o] - q[a + o]) * t, qy = q[a + o + 1] + (q[b + o + 1] - q[a + o + 1]) * t, qz = q[a + o + 2] + (q[b + o + 2] - q[a + o + 2]) * t, qw = q[a + o + 3] + (q[b + o + 3] - q[a + o + 3]) * t;
      if (Q[o] * qx + Q[o + 1] * qy + Q[o + 2] * qz + Q[o + 3] * qw < 0) { qx = -qx; qy = -qy; qz = -qz; qw = -qw; }
      Q[o] += (qx - Q[o]) * wgt; Q[o + 1] += (qy - Q[o + 1]) * wgt; Q[o + 2] += (qz - Q[o + 2]) * wgt; Q[o + 3] += (qw - Q[o + 3]) * wgt;
    }
  }
  const chain = (root) => { const out = []; const walk = (i) => { out.push(i); head.bones.forEach((b, k) => { if (b.parent === i) walk(k); }); }; walk(byName[root]); return out; };
  const ARM_R = chain('clavicle_r'), ARM_L = chain('clavicle_l'), HEADC = [byName.neck_01, byName.Head];
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), ax = new THREE.Vector3();
  const qp = new THREE.Quaternion(), qd = new THREE.Quaternion(), XA = new THREE.Vector3(1, 0, 0), YA = new THREE.Vector3(0, 1, 0), ZA = new THREE.Vector3(0, 0, 1);
  /** Giro acumulado de los padres de un hueso (espacio del esqueleto), en `out`. Sin reservar memoria. */
  function parentQ(b, out) {
    out.identity(); let p = b.parent;
    while (p && p.isBone) { out.premultiply(p.quaternion); p = p.parent; }
    return out;
  }
  /** Gira un hueso alrededor de un eje del ESQUELETO (X = lateral, Z = vertical), no del suyo: L' = P⁻¹ · D · P · L. */
  function turn(name, axis, deg) {
    const b = bones[byName[name]]; if (!b || !deg) return;
    parentQ(b, qp);
    qd.setFromAxisAngle(axis, (deg * Math.PI) / 180);
    qa.copy(qp).invert().multiply(qd).multiply(qp).multiply(b.quaternion); b.quaternion.copy(qa);
  }

  // ── tronco: columna, cuello, cabeza y clavículas (su vaivén se recorta aparte: las carreras de la biblioteca giran
  //    el pecho ±40° por zancada, de videojuego; una corredora de verdad lo gira unos 8–10°)
  const TORSO = new Uint8Array(NB);
  for (const nm of ['spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head', 'clavicle_l', 'clavicle_r']) if (byName[nm] != null) TORSO[byName[nm]] = 1;

  // ── cinemática directa de una pose suelta (cuaterniones locales en un Float32Array), para medir los clips al cargar
  const parentOf = head.bones.map((b) => b.parent);
  const fkQ = new THREE.Quaternion(), fkP = new THREE.Vector3(), fkL = new THREE.Quaternion(), fkV = new THREE.Vector3();
  function fkOf(arr, base, idx, outQ, outP) {
    const chainUp = []; for (let i = idx; i >= 0; i = parentOf[i]) chainUp.push(i);
    fkQ.identity(); fkP.set(0, 0, 0);
    for (let n = chainUp.length - 1; n >= 0; n--) {
      const i = chainUp[n], o = base + i * 4;
      fkV.copy(bones[i].position).applyQuaternion(fkQ); fkP.add(fkV);
      fkL.set(arr[o], arr[o + 1], arr[o + 2], arr[o + 3]).normalize(); fkQ.multiply(fkL);
    }
    if (outQ) outQ.copy(fkQ); if (outP) outP.copy(fkP);
  }
  // fase de cada clip de marcha: en qué punto del ciclo va el pie izquierdo lo más atrás (primer armónico de la
  // separación de los pies). Los tres clips empiezan en puntos distintos; sin esto, al mezclarlos van descompasados.
  {
    const pl = new THREE.Vector3(), pr = new THREE.Vector3();
    for (const k of Object.keys(clips)) {
      const c = clips[k]; let cc = 0, ss = 0;
      for (let f = 0; f < c.frames; f++) {
        fkOf(c.q, f * NB * 4, byName.foot_l, null, pl); fkOf(c.q, f * NB * 4, byName.foot_r, null, pr);
        const g = pl.y - pr.y, a = (f / c.frames) * Math.PI * 2; cc += g * Math.cos(a); ss += g * Math.sin(a);
      }
      c.gap = (2 * Math.hypot(cc, ss)) / c.frames;
      c.psi = c.gap > 0.05 ? Math.atan2(ss, cc) / (Math.PI * 2) : 0;
    }
  }

  // ── brazos de corredora, calculados (no los del clip, que lleva los codos abiertos y los puños por delante):
  //    el brazo cuelga del hombro y va y viene en el plano de la marcha, contrario a la pierna de su lado; el codo se
  //    cierra al subir la mano hacia el pecho y se abre al pasar por la cadera. Referencia: brazo recto hacia abajo.
  const DOWN = new THREE.Vector3(0, 0, -1);
  const ARMS = ['l', 'r'].map((sd) => {
    const iu = byName['upperarm_' + sd], il = byName['lowerarm_' + sd], ih = byName['hand_' + sd];
    const M = clips.walk.mean, qu = new THREE.Quaternion(), ql = new THREE.Quaternion(), qh = new THREE.Quaternion();
    const pu = new THREE.Vector3(), pe = new THREE.Vector3(), pw = new THREE.Vector3(), c = new THREE.Quaternion();
    fkOf(M, 0, iu, qu, pu); fkOf(M, 0, il, ql, pe); fkOf(M, 0, ih, qh, pw);
    c.setFromUnitVectors(pe.clone().sub(pu).normalize(), DOWN); qu.premultiply(c);
    c.setFromUnitVectors(pw.clone().sub(pe).normalize(), DOWN); ql.premultiply(c); qh.premultiply(c);
    return { side: sd === 'l' ? 1 : -1, up: bones[iu], lo: bones[il], hand: bones[ih], qu, ql, qh };
  });
  const FINGERS = [...chain('hand_l'), ...chain('hand_r')].filter((i) => i !== byName.hand_l && i !== byName.hand_r);
  const rX = new THREE.Quaternion(), rY = new THREE.Quaternion(), rZ = new THREE.Quaternion(), rS = new THREE.Quaternion(), tq = new THREE.Quaternion(), pq = new THREE.Quaternion();
  const D2R = Math.PI / 180, mix = (a, b, t) => a + (b - a) * t;
  /**
   * o = { k (0..1 cuánto mandan sobre el clip), phase, v (km/h), run (0 caminar … 1 correr), gl / gr (0..1: ese brazo
   * está haciendo un gesto y deja de bracear), lift (0..1: los dos brazos suben por los lados hasta liftAng grados
   * desde abajo — respirar hondo en la vuelta a la calma, celebrar al acabar —), liftFlex (codo, grados) }
   */
  function arms(o) {
    if (o.k <= 0.001) return;
    const u = sstep(7.0, 16.0, o.v), run = o.run, tau = Math.PI * 2;
    // caminar: péndulo casi recto · correr: codo a noventa, mano de la cadera al pecho
    const th0 = mix(-8, -22 + 5 * u, run), A = mix(clamp(10 + 3.2 * (o.v - 3), 9, 22), 21 + 21 * u, run);
    const f0 = mix(14, 86 - 3 * u, run), fA = mix(9, 10 + 9 * u, run), f2 = mix(0, 3, run);
    const abd = mix(9, 8 + 2 * u, run), yaw0 = mix(3, 5 - u, run), yawA = mix(2, 3, run);   // poca mano hacia dentro: el marcador del pecho no se tapa
    // al caminar la mano va suelta (los dedos de la pose de reposo); al correr, el puño flojo del clip
    const open = o.k * Math.max(1 - run, (o.lift || 0) * (o.liftOpen ?? 1));
    if (open > 0.01) { const M = clips.idle.mean; for (const i of FINGERS) { tq.set(M[i * 4], M[i * 4 + 1], M[i * 4 + 2], M[i * 4 + 3]); bones[i].quaternion.slerp(tq, open); } }
    for (const a of ARMS) {
      const L = o.lift || 0, D = o.drop || 0;
      const g = (a.side > 0 ? o.gl || 0 : o.gr || 0) * (1 - L), sw = (1 - 0.9 * Math.max(g, o.calm || 0)) * (1 - L);
      // (nadie bracea igual dos veces: la amplitud respira despacio, cada brazo a su aire)
      const tt = o.time || 0, wob = 1 + 0.07 * Math.sin(tt * 0.83 + a.side) + 0.045 * Math.sin(tt * 0.47 + 2.1 * a.side);
      const ph = o.phase + (a.side > 0 ? 0 : 0.012), amp = A * (a.side > 0 ? 1 : 0.94) * sw * wob * (1 - 0.85 * D);
      const s1 = Math.cos(tau * ph) * a.side, s2 = Math.cos(tau * (ph - 0.035)) * a.side, s3 = Math.cos(tau * (ph - 0.09)) * a.side;
      // con un gesto en marcha el brazo va a una pose de reposo (codo a noventa junto al cuerpo) y el gesto gira desde ahí
      const th = mix(th0 + amp * s1, -38, g), fl = mix(f0 + fA * s2 * sw + f2 * Math.cos(2 * tau * ph), 89, g);
      let ab = mix(abd, 30, g), yw = mix(yaw0 + yawA * s1 * sw, 0, g), thA = th, flA = fl;
      if (L > 0.001) { thA = mix(th, 6, L); flA = mix(fl, o.liftFlex ?? 12, L); ab = mix(ab, o.liftAng ?? 150, L); yw = mix(yw, 0, L); }
      // soltar los brazos: cuelgan casi rectos y se sacuden (lo que hace una corredora al empezar a recuperar)
      if (D > 0.001) { thA = mix(thA, 3 + 5 * Math.sin(tt * 13 + a.side), D); flA = mix(flA, 14 + 9 * Math.sin(tt * 15 + 1.3 * a.side), D); ab = mix(ab, 11, D); }
      rZ.setFromAxisAngle(ZA, -a.side * yw * D2R); rY.setFromAxisAngle(YA, -a.side * ab * D2R);
      rS.copy(rZ).multiply(rY);
      // brazo
      rX.setFromAxisAngle(XA, -thA * D2R); tq.copy(rS).multiply(rX).multiply(a.qu);
      parentQ(a.up, pq); tq.premultiply(pq.invert()); a.up.quaternion.slerp(tq, o.k);
      // antebrazo: mismo giro del hombro más la flexión del codo
      rX.setFromAxisAngle(XA, -(thA + flA) * D2R); tq.copy(rS).multiply(rX).multiply(a.ql);
      parentQ(a.lo, pq); tq.premultiply(pq.invert()); a.lo.quaternion.slerp(tq, o.k);
      // mano: sigue al antebrazo con un punto de retraso (muñeca suelta)
      rX.setFromAxisAngle(XA, -(thA + flA + 5 * s3 * sw * run) * D2R); tq.copy(rS).multiply(rX).multiply(a.qh);
      parentQ(a.hand, pq); tq.premultiply(pq.invert()); a.hand.quaternion.slerp(tq, o.k);
    }
  }
  const feet = [[0, 0, 0, 0], [0, 0, 0, 0]];
  const v3 = new THREE.Vector3();
  let tIdle = 0, runState = null, runK = 0;

  /**
   * s = { v (km/h), phase (0..1 zancada), dt, talk (0..1 gesto al hablar), level (0..1 voz), nod (grados), bounce }
   */
  function update(s) {
    const v = s.v;
    // andar o trotar: nadie hace «medio paso, media zancada». Se cambia de golpe (a trotar por encima de 6,6 km/h, a andar
    // por debajo de 6,2) y el fundido dura un cuarto de segundo, lo que tarda un paso.
    if (runState == null) runState = v > 6.4; else if (!runState && v > 6.6) runState = true; else if (runState && v < 6.2) runState = false;
    runK += ((runState ? 1 : 0) - runK) * (1 - Math.exp(-(s.dt || 0.016) * 9));
    const w = sstep(0.25, 2.2, v), r1 = runK, r2 = sstep(8.8, 13.2, v);
    const amp = 0.52 + 0.36 * sstep(7.0, 12.5, v);       // trote suave = zancada corta; se abre al acelerar
    const ampT = 0.22 + 0.06 * sstep(8.0, 12.0, v);      // el pecho gira poco (los clips lo retuercen ±40°)
    tIdle += s.dt;
    const wIdle = 1 - w, wWalk = w * (1 - r1), wJog = w * r1 * (1 - r2), wSpr = w * r1 * r2;
    let first = true;
    if (wIdle > 0.0001) { add('idle', tIdle / clips.idle.dur, wIdle, first); first = false; }
    if (wWalk > 0.0001) { add('walk', s.phase, wWalk, first, 1, 1, 0.85); first = false; }
    if (wJog > 0.0001) { add('jog', s.phase, wJog, first, (s.bounce ?? 1) * amp, amp, ampT); first = false; }
    if (wSpr > 0.0001) { add('sprint', s.phase, wSpr, first, (s.bounce ?? 1) * 0.9, 0.92, 0.42); first = false; }
    const g = s.gest, gw = g ? g.w : 0;
    const PROC = (globalThis.__LUCIA_ARMS ?? 1) > 0;      // brazos calculados (0 = los del clip, para comparar)
    if (!PROC) {
      if (gw > 0.001 && RIGHT.has(g.kind)) overlayMean(ARM_R, gw * 0.85);
      if (gw > 0.001 && BOTH.has(g.kind)) { overlayMean(ARM_R, gw * 0.6); overlayMean(ARM_L, gw * 0.6); }
    }
    for (let k = 0; k < NB; k++) {
      const o = k * 4; const l = Math.hypot(Q[o], Q[o + 1], Q[o + 2], Q[o + 3]) || 1;
      bones[k].quaternion.set(Q[o] / l, Q[o + 1] / l, Q[o + 2] / l, Q[o + 3] / l);
    }
    // con la zancada recortada la pierna de apoyo no llega a estirarse del todo: se baja la cadera lo justo para que pise
    bones[iPel].position.set(PV[0], PV[1], PV[2] - 0.028 * w * sstep(8.0, 12.0, v));
    // postura de cinta: las carreras de la biblioteca van muy echadas hacia delante (de videojuego); aquí se endereza
    // el tronco y la cabeza vuelve a mirar al frente. s.upright = cuánto (1 = del todo)
    const back = (s.upright ?? 1) * (15 * wJog + 5 * wSpr);          // en el tramo rápido se echa algo más adelante
    // … y van «sentadas» (cadera atrás, tronco adelante): la pelvis se endereza unos grados; los pies los recoloca el anclaje
    const tilt = (globalThis.__LUCIA_TILT ?? 1) * (s.upright ?? 1) * (4 * wJog + 9 * wSpr);
    if (tilt > 0.01) turn('pelvis', XA, -tilt);
    if (back > 0.01 || tilt > 0.01) { turn('spine_01', XA, -back * 0.55); turn('spine_02', XA, -back * 0.45); turn('neck_01', XA, back * 0.55 + tilt * 0.55); }
    // brazos de corredora: los codos más pegados al cuerpo que en la animación (que los abre mucho)
    if (PROC) {
      // con un gesto en marcha, ese brazo deja de bracear para que el gesto se lea
      // (un gesto de un brazo lo lleva a su pose de reposo; uno de los dos brazos solo acorta el braceo, sin sacarlos de sitio)
      const gr = gw > 0.001 && RIGHT.has(g.kind) ? gw * 0.85 : 0, calm = gw > 0.001 && BOTH.has(g.kind) ? gw * 0.55 : 0;
      const lf = s.lift || 0;
      arms({ k: Math.max(w, lf), phase: s.phase, v, run: r1, gl: 0, gr: Math.max(gr, s.raise || 0), calm, lift: lf, liftAng: s.liftAng, liftFlex: s.liftFlex, liftOpen: s.liftOpen, drop: s.drop || 0, time: s.time || 0 });
      if (s.drop > 0.01) { fingers('l', 31, s.drop); fingers('r', 31, s.drop); }
      if (lf > 0.001) { turn('spine_03', XA, -6 * lf); turn('spine_02', XA, -3 * lf); turn('clavicle_l', YA, -7 * lf); turn('clavicle_r', YA, 7 * lf); }
    } else {
      const tuck = (s.tuck ?? 1) * (11 * wJog + 9 * wSpr + 3 * wWalk);
      if (tuck > 0.01) { turn('upperarm_l', YA, tuck); turn('upperarm_r', YA, -tuck); }
    }
    // cuenta atrás: el brazo derecho sube con el puño a la altura de la cara
    if (s.raise > 0.001) { turn('upperarm_r', XA, -52 * s.raise); turn('upperarm_r', YA, 34 * s.raise); turn('lowerarm_r', XA, -30 * s.raise); }
    // tu avatar: con el esfuerzo (tus pulsaciones) respira más hondo y más rápido, sube los hombros y carga la cabeza
    const ef = s.effort || 0;
    if (ef > 0.001 || w < 0.99) {
      const br = Math.sin((s.breath || 0) * Math.PI * 2), k = 0.8 + 3.6 * ef;
      turn('spine_03', XA, -k * (0.5 + 0.5 * br)); turn('clavicle_l', YA, -k * 0.9 * (0.5 + 0.5 * br)); turn('clavicle_r', YA, k * 0.9 * (0.5 + 0.5 * br));
      turn('neck_01', XA, 5 * ef * ef); turn('spine_02', XA, 3 * ef * ef);
    }
    // en pausa, con la cinta ya parada: en jarras (los puños a la cintura y los codos fuera), como quien recupera
    const rp = s.rest || 0;
    if (rp > 0.001) {
      const q = REST_ARM;
      toMean(GEST_ARM_R, rp); toMean(GEST_ARM_L, rp);
      turn('upperarm_r', XA, q[0] * rp); turn('upperarm_r', YA, q[1] * rp); turn('upperarm_r', ZA, q[2] * rp);
      turn('lowerarm_r', XA, q[3] * rp); turn('lowerarm_r', YA, q[4] * rp); turn('lowerarm_r', ZA, q[5] * rp);
      turn('upperarm_l', XA, q[6] * rp); turn('upperarm_l', YA, q[7] * rp); turn('upperarm_l', ZA, q[8] * rp);
      turn('lowerarm_l', XA, q[9] * rp); turn('lowerarm_l', YA, q[10] * rp); turn('lowerarm_l', ZA, q[11] * rp);
    }
    if (gw > 0.001) gesture(g.kind, gw, g.t || 0, g.n || 0);
    // cuenta atrás: el número, también con los dedos
    if (s.raise > 0.2 && s.count >= 1 && s.count <= 3) fingers('r', NUM[s.count], Math.min(1, (s.raise - 0.2) * 2.2));
    // cabeceo al hablar
    if (s.nod) turn('Head', XA, s.nod);
    // te mira: gira un poco el cuello y la cabeza hacia donde estás (grados; + = hacia su izquierda, que es tu derecha)
    if (s.lookYaw) { turn('neck_01', ZA, s.lookYaw * 0.4); turn('Head', ZA, s.lookYaw * 0.6); }
    if (s.lookPitch) { turn('neck_01', XA, -s.lookPitch * 0.35); turn('Head', XA, -s.lookPitch * 0.65); }
    // coleta: se echa atrás con la velocidad y se balancea a un lado y otro con cada zancada (el segundo tramo, con retraso)
    if (byName.pony_01 != null) {
      const run = w * (0.35 + 0.65 * r1), a2 = Math.PI * 2;
      turn('pony_01', XA, 5 + 12 * run + 5 * run * Math.cos(a2 * 2 * (s.phase - 0.08)));
      turn('pony_01', YA, 13 * run * Math.sin(a2 * (s.phase - 0.10)));
      turn('pony_02', XA, 6 * run + 7 * run * Math.cos(a2 * 2 * (s.phase - 0.20)));
      turn('pony_02', YA, 17 * run * Math.sin(a2 * (s.phase - 0.24)));
    }
    if ((globalThis.__LUCIA_FEET ?? 1) > 0) plantFeet(s);
  }
  const RIGHT = new Set(['sube', 'baja', 'animo', 'bien', 'agua', 'hola', 'dedos', 'pulgar', 'cabeza']), BOTH = new Set(['pecho', 'calma', 'brazos']);
  // dedos de cada mano: pulgar, índice, corazón, anular, meñique (cada uno con sus falanges)
  const HAND = {};
  for (const sd of ['l', 'r']) HAND[sd] = ['thumb', 'index', 'middle', 'ring', 'pinky'].map((f) => ['01', '02', '03'].map((k) => byName[`${f}_${k}_${sd}`]).filter((i) => i != null));
  /** Pone la mano: bits = qué dedos van estirados (1 pulgar, 2 índice, 4 corazón, 8 anular, 16 meñique); el resto, en puño. */
  function fingers(sd, bits, wgt) {
    if (wgt <= 0.001) return;
    const fist = clips.jog.mean;
    HAND[sd].forEach((list, f) => {
      const src = bits & (1 << f) ? restQ : fist;
      for (const i of list) { tq.set(src[i * 4], src[i * 4 + 1], src[i * 4 + 2], src[i * 4 + 3]); bones[i].quaternion.slerp(tq, wgt); }
    });
  }
  /** Lleva unos huesos a su postura media del trote (peso w): así un gesto de precisión sale igual andando que esprintando. */
  const GEST_ARM_L = ['upperarm_l', 'lowerarm_l', 'hand_l'].map((n) => byName[n]).filter((i) => i != null);
  const REST_ARM = [22, -16, 36, 28, 2, 36, 38, -4, 4, 24, 8, -28];     // brazo derecho e izquierdo (buscados midiendo el puño contra la cadera)
  const GEST_ARM_R = ['upperarm_r', 'lowerarm_r', 'hand_r'].map((n) => byName[n]).filter((i) => i != null);
  function toMean(list, wgt) {
    const M = clips.jog.mean;
    for (const i of list) { tq.set(M[i * 4], M[i * 4 + 1], M[i * 4 + 2], M[i * 4 + 3]); bones[i].quaternion.slerp(tq, wgt); }
  }
  const NUM = [0, 2, 6, 14, 30, 31];             // 1 = índice · 2 = índice y corazón · 3 · 4 · 5 = mano abierta
  function overlayMean(list, wgt) {
    const M = clips.jog.mean;
    for (const k of list) {
      const o = k * 4; let mx = M[o], my = M[o + 1], mz = M[o + 2], mw = M[o + 3];
      const l = Math.hypot(Q[o], Q[o + 1], Q[o + 2], Q[o + 3]) || 1;
      if (mx * Q[o] + my * Q[o + 1] + mz * Q[o + 2] + mw * Q[o + 3] < 0) { mx = -mx; my = -my; mz = -mz; mw = -mw; }
      Q[o] = Q[o] / l + (mx - Q[o] / l) * wgt; Q[o + 1] = Q[o + 1] / l + (my - Q[o + 1] / l) * wgt; Q[o + 2] = Q[o + 2] / l + (mz - Q[o + 2] / l) * wgt; Q[o + 3] = Q[o + 3] / l + (mw - Q[o + 3] / l) * wgt;
    }
  }
  /**
   * Gestos CON SENTIDO: Lucía hace lo que dice. Giros sobre los ejes del esqueleto (X lateral, Y delante-atrás, Z vertical),
   * w = cuánto (0..1, entra y sale suave), t = segundos desde que empezó la frase.
   */
  function gesture(kind, w, t, n) {
    const pump = Math.sin(t * 6.5), up = Math.max(0, pump);
    switch (kind) {
      case 'pecho':    // «relaja los hombros y abre el pecho»: hombros atrás y abajo, pecho arriba, brazos algo abiertos
        turn('spine_03', XA, -9 * w); turn('spine_02', XA, -4 * w); turn('clavicle_l', ZA, 13 * w); turn('clavicle_r', ZA, -13 * w);
        turn('clavicle_l', YA, 5 * w); turn('clavicle_r', YA, -5 * w); turn('upperarm_l', YA, -9 * w); turn('upperarm_r', YA, 9 * w); break;
      case 'alto':     // «mirada al frente, cuerpo alto»: se estira
        turn('spine_01', XA, -4 * w); turn('spine_03', XA, -5 * w); turn('neck_01', XA, 4 * w); break;
      case 'brazos':   // «brazos a noventa grados»: codos pegados y braceo recto
        turn('upperarm_l', YA, 9 * w); turn('upperarm_r', YA, -9 * w); turn('lowerarm_l', XA, -14 * w); turn('lowerarm_r', XA, -14 * w); break;
      case 'respira':  // respiración honda: el pecho sube y los hombros acompañan
        turn('spine_03', XA, -7 * w); turn('clavicle_l', YA, -6 * w); turn('clavicle_r', YA, 6 * w); turn('neck_01', XA, -3 * w); break;
      case 'sube':     // «subimos»: la mano marca hacia arriba, dos veces
        turn('upperarm_r', XA, (-96 - 12 * up) * w); turn('upperarm_r', YA, 22 * w); turn('lowerarm_r', XA, -30 * w); break;
      case 'baja':     // «bajamos»: la mano empuja hacia abajo
        turn('upperarm_r', XA, (-52 + 16 * up) * w); turn('upperarm_r', YA, 10 * w); turn('lowerarm_r', XA, 18 * w); break;
      case 'animo':    // «¡vamos!»: puño al frente
        turn('upperarm_r', XA, (-60 - 16 * up) * w); turn('upperarm_r', YA, 12 * w); turn('lowerarm_r', XA, -18 * w); break;
      case 'bien':     // «¡muy bien!»: puño arriba junto al hombro
        turn('upperarm_r', XA, (-38 - 6 * up) * w); turn('upperarm_r', YA, 30 * w); turn('lowerarm_r', XA, -48 * w); break;
      case 'agua':     // «un trago de agua»: la mano a la boca
        turn('upperarm_r', XA, -72 * w); turn('upperarm_r', YA, -8 * w); turn('lowerarm_r', XA, -62 * w); break;
      case 'calma':    // «trote suave»: los dos brazos bajan el ritmo
        turn('upperarm_l', XA, (-28 + 10 * up) * w); turn('upperarm_r', XA, (-28 + 10 * up) * w); turn('lowerarm_l', XA, 14 * w); turn('lowerarm_r', XA, 14 * w); break;
      case 'duda':     // «¿cómo vas?»: ladea la cabeza
        turn('Head', YA, 11 * w); turn('neck_01', ZA, 6 * w); break;
      case 'hola':     // saludo al empezar: brazo arriba, mano abierta, y la mueve a un lado y a otro
        turn('upperarm_r', XA, -70 * w); turn('upperarm_r', YA, 26 * w); turn('lowerarm_r', XA, -52 * w);
        turn('lowerarm_r', YA, 17 * Math.sin(t * 9.5) * w); fingers('r', 31, w); break;
      case 'dedos':    // «repetición tres», «escalón dos»: el número con los dedos (hasta cinco)
        turn('upperarm_r', XA, -52 * w); turn('upperarm_r', YA, 34 * w); turn('lowerarm_r', XA, -30 * w);
        if (n >= 1 && n <= 5) fingers('r', NUM[n], w); break;
      case 'pulgar':   // «vas bien», «en tu zona»: pulgar arriba
        // el brazo como al correr pero quieto y por delante: el puño queda con el pulgar arriba, a la altura del pecho
        turn('upperarm_r', XA, (-50 - 4 * up) * w); turn('upperarm_r', YA, -4 * w); turn('lowerarm_r', XA, (-14 - 5 * up) * w); fingers('r', 1, w); break;
      case 'cabeza':   // la cabeza manda: el índice a la sien
        // (ángulos buscados midiendo la punta del índice contra la sien; el brazo parte de su postura media para que
        //  salga igual andando que esprintando)
        toMean(GEST_ARM_R, w);
        turn('upperarm_r', XA, -49 * w); turn('upperarm_r', YA, 34 * w); turn('upperarm_r', ZA, 21 * w);
        turn('lowerarm_r', XA, -58 * w); turn('lowerarm_r', YA, 8 * w); turn('lowerarm_r', ZA, -27 * w); fingers('r', 2, w); break;
      default: break;
    }
  }
  // ── PIES EN LA BANDA. Los clips, recortados y mezclados, dejan el pie de apoyo flotando o patinando. Aquí cada pierna
  //    se resuelve como cadera–rodilla–tobillo: cuando el talón o la punta llegan a la banda se ANCLAN a ella y viajan
  //    hacia atrás a la velocidad real de la cinta hasta que el clip levanta el pie; en el aire manda el clip. El suelo
  //    es z = 0 en el espacio del esqueleto (la banda); delante es −Y, así que la banda arrastra hacia +Y.
  const chainTo = (i) => { const c = []; for (let k = i; k >= 0; k = parentOf[k]) c.unshift(k); return c; };
  function wOf(chainIdx, outP, outQ) {
    outQ.identity(); outP.set(0, 0, 0);
    for (let n = 0; n < chainIdx.length; n++) { const b = bones[chainIdx[n]]; fkV.copy(b.position).applyQuaternion(outQ); outP.add(fkV); outQ.multiply(b.quaternion); }
  }
  const LEGS = ['l', 'r'].map((sd) => {
    const it = byName['thigh_' + sd], ic = byName['calf_' + sd], ifo = byName['foot_' + sd], ib = byName['ball_' + sd];
    const pT = new THREE.Vector3(), pC = new THREE.Vector3(), pF = new THREE.Vector3(), pB = new THREE.Vector3(), qF = new THREE.Quaternion(), q0 = new THREE.Quaternion();
    fkOf(restQ, 0, it, q0, pT); fkOf(restQ, 0, ic, null, pC); fkOf(restQ, 0, ifo, qF, pF); fkOf(restQ, 0, ib, null, pB);
    const inv = qF.clone().invert();
    return {
      cT: chainTo(it), cC: chainTo(ic), cF: chainTo(ifo), cP: chainTo(parentOf[it]), thigh: bones[it], calf: bones[ic], foot: bones[ifo],
      L1: pT.distanceTo(pC), L2: pC.distanceTo(pF),
      heel: new THREE.Vector3(pF.x, pF.y + 0.040, 0).sub(pF).applyQuaternion(inv),          // bajo el talón, en ejes del pie
      ball: new THREE.Vector3(pB.x, pB.y, 0).sub(pF).applyQuaternion(inv),                   // bajo el metatarso
      hinge: new THREE.Vector3(1, 0, 0).applyQuaternion(q0.clone().invert()),                // eje de la rodilla, en ejes del muslo
      on: false, pt: 1, t: 0, lock: new THREE.Vector3(), off: new THREE.Vector3(), yPrev: null,
    };
  });
  const H = new THREE.Vector3(), K = new THREE.Vector3(), A = new THREE.Vector3(), T = new THREE.Vector3(), hp = new THREE.Vector3(), bp = new THREE.Vector3();
  const qT = new THREE.Quaternion(), qC = new THREE.Quaternion(), qFw = new THREE.Quaternion(), qPp = new THREE.Quaternion(), qr = new THREE.Quaternion(), qn = new THREE.Quaternion();
  const va = new THREE.Vector3(), vb = new THREE.Vector3(), vn = new THREE.Vector3(), vt = new THREE.Vector3();
  const EPS_ON = 0.034, EPS_OFF = 0.058;
  let pelDrop = 0;
  function plantFeet(s) {
    const dt = Math.min(0.05, Math.max(0.001, s.dt || 0.016)), vms = Math.max(0, s.v || 0) / 3.6;
    let need = 0;
    if (pelDrop > 0.0005) bones[iPel].position.z -= pelDrop;
    for (const L of LEGS) {
      wOf(L.cT, H, qT); wOf(L.cC, K, qC); wOf(L.cF, A, qFw);
      hp.copy(L.heel).applyQuaternion(qFw).add(A); bp.copy(L.ball).applyQuaternion(qFw).add(A);
      const low = Math.min(hp.z, bp.z), anchorFK = L.pt ? bp : hp;
      const yRef = bp.y, vy = L.yPrev == null ? vms : (yRef - L.yPrev) / dt; L.yPrev = yRef;
      if (!L.on) {
        // pisa: un punto de la suela llega a la banda y el pie ya va hacia atrás (en el aire, hacia delante, no se ancla)
        if (low < EPS_ON && vy > Math.max(0.25 * vms, -0.02)) {
          L.on = true; L.t = 0; L.pt = hp.z < bp.z ? 0 : 1;
          L.lock.copy(L.pt ? bp : hp).add(L.off); L.lock.z = 0;
        }
      } else {
        L.t += dt; L.lock.y += vms * dt;
        // del talón a la punta, al rodar la pisada (el pie es rígido: la punta queda donde ya estaba)
        if (L.pt === 0 && bp.z < EPS_ON && bp.z <= hp.z + 0.004) { L.lock.add(bp).sub(hp); L.lock.z = 0; L.pt = 1; }
        if (low > EPS_OFF || (L.t > 0.06 && vy < -0.15 * Math.max(vms, 0.4))) L.on = false;       // el clip levanta el pie
      }
      if (L.on) L.off.copy(L.lock).sub(L.pt ? bp : hp);
      else { L.off.multiplyScalar(Math.exp(-dt / 0.06)); if (low + L.off.z < 0) L.off.z = -low; }  // en el aire vuelve al clip; nunca bajo la banda
      T.copy(A).add(L.off);
      // alcance: la pierna no se estira más de lo que da; si falta, la cadera baja un poco en el fotograma siguiente
      vt.copy(T).sub(H); let d = vt.length(); const max = (L.L1 + L.L2) * 0.997;
      if (d > max) { if (L.on) need = Math.max(need, d - max); if (d > max * 1.03) L.on = false; vt.multiplyScalar(max / d); T.copy(H).add(vt); d = max; }
      if (L.off.lengthSq() < 1e-8) continue;
      // 1) rodilla: el ángulo que da esa distancia (dos pasadas: el eje real de la rodilla no es exacto)
      const cosK = clamp((L.L1 * L.L1 + L.L2 * L.L2 - d * d) / (2 * L.L1 * L.L2), -1, 1), flexDes = Math.PI - Math.acos(cosK);
      for (let it = 0; it < 2; it++) {
        va.copy(K).sub(H).normalize(); vb.copy(A).sub(K).normalize();
        const flexCur = Math.acos(clamp(va.dot(vb), -1, 1));
        vn.copy(L.hinge).applyQuaternion(qT).normalize();
        qr.setFromAxisAngle(vn, flexDes - flexCur);
        qn.copy(qT).invert().multiply(qr).multiply(qT).multiply(L.calf.quaternion); L.calf.quaternion.copy(qn);
        wOf(L.cF, A, qC);
      }
      // 2) muslo: lleva el tobillo a su sitio
      va.copy(A).sub(H).normalize(); vb.copy(T).sub(H).normalize();
      qr.setFromUnitVectors(va, vb);
      wOf(L.cP, vt, qPp);
      qn.copy(qPp).invert().multiply(qr).multiply(qPp).multiply(L.thigh.quaternion); L.thigh.quaternion.copy(qn);
      // 3) el pie conserva su orientación (la del clip: talón, planta, punta)
      wOf(L.cC, vt, qC);
      L.foot.quaternion.copy(qC).invert().multiply(qFw);
    }
    pelDrop += (Math.min(0.06, need * 1.6) - pelDrop) * (1 - Math.exp(-dt * (need > pelDrop ? 30 : 6)));
  }

  /** Pies en el espacio de `space` (Object3D): [[x, y, altura, –]…] para las sombras de la banda. */
  function feetIn(inv) {
    mesh.updateMatrixWorld(true);
    ['foot_l', 'foot_r'].forEach((nm, k) => {
      v3.setFromMatrixPosition(bones[byName[nm]].matrixWorld).applyMatrix4(inv);
      feet[k][0] = v3.x; feet[k][1] = v3.y - 0.06; feet[k][2] = Math.max(0, v3.z - 0.105);
    });
    return feet;
  }
  return { mesh, update, feetIn, head, clips, bones, byName, get runK() { return runK; } };
}
