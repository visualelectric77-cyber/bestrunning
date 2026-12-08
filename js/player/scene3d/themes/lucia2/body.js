// RITMUP · «Lucía» v2 · el cuerpo: malla continua con esqueleto (65 huesos) y animaciones hechas por un animador
// (Quaternius, CC0: reposo, hablar, andar, trote, sprint), convertida en androide en tools/lucia-lab/v2/build.py.
// Aquí: carga del binario, esqueleto de three (SkinnedMesh), mezcla de animaciones por velocidad y el material:
// carcasa de perla / juntas de fibra decididas POR PÍXEL con un campo de distancia (bordes limpios), filos de luz de zona,
// pelo esculpido y el visor-pantalla de la voz.
const BARS = 9;

const CAPSGL = /* glsl */ `const int ARM = ARMN;
const bool EXO = ARM == 5 || ARM >= 7;      // 7 y 8: la exo con pantalón corto de correr (Nacho, 8 dic: «una corredora lleva el pantalón más corto») · 7 de atletismo · 8 un poco más corto (el elegido: «un poco más cortito y estará genial»)
float hemD(vec3 q) { float x = abs(q.x), th = atan(x - 0.108, 0.025 - q.y), o = max(sin(th), 0.0);      // > 0 dentro del pantalón; el bajo sube en el costado, en curva, como unas de competición
  return q.z - ((ARM == 7 ? 0.768 : 0.798) + 0.034 * o * o * o); }
float rimZ(vec3 q) { vec2 r = vec2(abs(q.x) - 0.110, q.y - 0.026); float c = -r.y / max(length(r), 1e-4); return 0.608 - 0.034 * c + (c > 0.0 ? -0.047 * c * c * c : 0.0); }      // dónde acababa el pantalón largo
float RC = 0.012;
float ci(float a, float b) { vec2 u = max(vec2(RC - a, RC - b), 0.0); return max(RC, min(a, b)) - length(u); }
float ci4(float a, float b, float c, float d) { return ci(ci(a, b), ci(c, d)); }
float caps(vec3 q) {      // hombrera y rodillera: placas nuevas sobre la piel de cobre (dentro > 0)
  float x = abs(q.x), y = q.y, z = q.z; RC = 0.016;
  if (z > 1.30 && x < 0.36) { float w = 0.052 - 0.10 * max(x - 0.20, 0.0); return ci(x - 0.176 - 0.75 * max(1.415 - z, 0.0), (ARM == 4 ? 0.268 : 0.276) - x - (ARM == 6 ? 0.55 * abs(y - 0.055) - 0.012 : 0.0)); }
  if (z > 0.42 && z < 0.60) { vec2 e = vec2(x - 0.113, z - (ARM == 6 ? 0.512 : 0.508)); float k = ARM == 6 ? 0.056 - abs(e.x) - 0.40 * abs(e.y) : 0.044 - abs(e.x); return ci4(k, 0.046 - abs(e.y), 0.045 - y, 1.0); }
  return -1.0;
}
`;
const VERT = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
attribute vec4 aF;                   // F (m, >0 carcasa), P (m a la costura), G (filo de luz 0..1), oclusión
attribute vec3 aUvM;                 // u, v (visor), material (0 cuerpo, 1 pelo, 2 visor)
varying vec3 vN, vW, vRest;
varying vec4 vF;
varying vec3 vUvM;
// v26 · SOMBRA PROPIA bajo la luz principal: el brazo sobre el costado, el casco sobre los hombros, una pierna sobre la otra.
// El cuerpo se resume en NCAP cápsulas (las mismas de la sombra sobre la cinta, más los brazos); cada vértice mira hacia la
// luz y ve cuánto le tapa cada una (no la suya ni la contigua de su misma extremidad). Se calcula por VÉRTICE —la malla es
// densa— y se interpola: no cuesta nada por píxel.
#define NCAP 10
attribute float aCap;                // a qué cápsula pertenece el vértice
uniform vec3 uCapA[NCAP]; uniform vec3 uCapB[NCAP]; uniform float uCapR[NCAP];
uniform vec3 uKeyDir; uniform float uCine, uSelf, uSun;
varying float vSh, vSh2;                // sombra propia bajo la luz de delante · bajo el foco del fondo
uniform vec3 uSunDir;                   // del pecho de Lucía al foco, en el mundo (room.js)
float selfShadow(vec3 P, vec3 L) {
  float lit = 1.0; int own = int(aCap + 0.5);
  for (int i = 0; i < NCAP; i++) {
    int df = i > own ? i - own : own - i;
    if (df == 0 || (df == 2 && ((own < 4 && i < 4) || (own >= 6 && i >= 6))) || (own == 5 && i == 4)) continue;
    vec3 a = uCapA[i] - P, b = uCapB[i] - P;
    float ta = dot(a, L), tb = dot(b, L);
    vec3 pa = a - L * ta, ba = (b - L * tb) - pa;
    float h = clamp(-dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
    float d = length(pa + ba * h), t = mix(ta, tb, h);
    float soft = 0.012 + 0.14 * max(t, 0.0), r = uCapR[i];
    lit *= 1.0 - (1.0 - smoothstep(r - soft, r + soft, d)) * smoothstep(0.035, 0.13, t);
  }
  return lit;
}
CAPS_CHUNK
void main() {
  vec3 transformed = position;
  vec3 objectNormal = normal;
  if (ARM >= 4 && aUvM.z > 4.5 && aUvM.z < 5.5) transformed += normal * 0.0075 * smoothstep(-0.003, 0.010, caps(position));      // hombrera y rodillera: más gruesas que la piel
  if (ARM >= 7 && aUvM.z < 0.5 && position.z > 0.50 && position.z < 0.95 && abs(position.x) < 0.3) {      // por debajo del bajo ya no hay carcasa: es el muslo, 6-9 mm más adentro
    vec2 r = vec2(position.x - 0.110 * sign(position.x), position.y - 0.026);      // en el bajo viejo se mete bajo la piel de la rodilla y no deja marca
    transformed.xy -= normalize(r + 1e-5) * mix(0.0090, 0.0063, smoothstep(0.009, 0.023, position.z - rimZ(position))) * (1.0 - smoothstep(-0.007, 0.002, hemD(position))); }
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  vec4 wp = modelMatrix * vec4(transformed, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(modelMatrix) * objectNormal);
  vF = aF; vUvM = aUvM; vRest = position;
  vSh = uCine * uSelf > 0.001 ? mix(1.0, selfShadow(wp.xyz, uKeyDir), uCine * uSelf) : 1.0;
  vSh2 = uSun > 0.001 ? mix(1.0, selfShadow(wp.xyz, uSunDir), min(1.0, uCine * 0.85)) : 1.0;
  if (aUvM.z > 8.5) { vSh = mix(1.0, vSh, 0.35); vSh2 = mix(1.0, vSh2, 0.5); }      // las manos, casi sin sombra del cuerpo: siempre se leen
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const FRAG = /* glsl */ `
precision highp float;
uniform float uGlow, uTime, uTalk, uDigit, uDigitK, uBlink, uLevel, uBpm, uHrPh, uBeatP, uEffort, uBreath, uLung, uBrOn, uV3;
uniform vec3 uBrN;      // v42 · respiración POR PASOS: (pasos cogiendo aire, pasos soltándolo, en qué paso del ciclo va: 0..in+out, con decimales)
// Una marca por paso: las de coger aire, altas, a la izquierda; las de soltarlo, bajas, a la derecha. Se enciende una por pisada
// y al cambiar de fase se apagan las de la otra. p: metros desde el centro de la franja · W, H: media anchura y media altura.
float brMarks(vec2 p, float W, float H) {
  float n = uBrN.x + uBrN.y, gap = 0.8, w = 2.0 * W / (n + gap), si = floor(uBrN.z), fr = uBrN.z - si, acc = 0.0, aa = fwidth(p.x) * 1.2 + 1e-5;
  bool inh = si < uBrN.x;
  for (int i = 0; i < 12; i++) { float fi = float(i); if (fi >= n) break;
    bool isOut = fi >= uBrN.x; float hh = isOut ? H * 0.50 : H, r = min(w * 0.18, hh * 0.5);
    vec2 c = vec2(-W + w * (fi + 0.5 + (isOut ? gap : 0.0)), -H + hh), dd = abs(p - c) - (vec2(w * 0.37, hh) - r);
    float sd = length(max(dd, 0.0)) + min(max(dd.x, dd.y), 0.0) - r, shape = 1.0 - smoothstep(-aa, aa, sd);
    float lit = (isOut != inh && fi <= si) ? 1.0 : 0.0, now = fi == si ? 1.0 : 0.0;
    acc += shape * (0.13 + lit * (0.62 + now * (0.38 + 0.9 * exp(-fr * 5.0)))); }
  return acc;
}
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
varying float vSh;                   // 1 = le da la luz principal · 0 = otra parte del cuerpo se la tapa
varying float vSh2;                  // lo mismo bajo el foco del fondo
uniform float uMat;                  // v26: acabado nuevo (trama de la fibra, transición cálida de la carcasa)
uniform vec3 uSB;                    // laca: cuánto baja la difusa de la principal · caja de luz en el cuerpo · en el casco
ENV_CHUNK
float seg(vec2 p, vec2 a, vec2 b, float w) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return 1.0 - smoothstep(w, w * 1.6, length(pa - ba * h)); }
float digit(vec2 p, float n) {
  float w = 0.13;
  float A = seg(p, vec2(-0.45, 0.9), vec2(0.45, 0.9), w), B = seg(p, vec2(0.5, 0.82), vec2(0.5, 0.08), w), C = seg(p, vec2(0.5, -0.08), vec2(0.5, -0.82), w);
  float D = seg(p, vec2(-0.45, -0.9), vec2(0.45, -0.9), w), E = seg(p, vec2(-0.5, -0.08), vec2(-0.5, -0.82), w), G = seg(p, vec2(-0.42, 0.0), vec2(0.42, 0.0), w);
  if (n < 1.5) { vec2 q = p + vec2(0.5, 0.0); return max(seg(q, vec2(0.5, 0.82), vec2(0.5, 0.08), w), seg(q, vec2(0.5, -0.08), vec2(0.5, -0.82), w)); }      // el «1», centrado (antes quedaba pegado a un lado del visor)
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
#define EYE_Y -0.06
#define RSHELL 0.50
#define RFIBER 0.60
// un latido de electrocardiograma (u 0..1): P, QRS, T
// carcasa de perla bajo la luz de cine: principal (difusa envolvente + brillo de caja de luz), relleno de la sala y contras
const vec3 LW = vec3(0.30, 0.59, 0.11);
// (modelo nuevo) el nácar no se tiñe del todo con la sala: de espaldas, a contraluz, parecía una estatua de oro y se perdía el cobre
// v51 · ARMADURA para la nave (prueba, __LUCIA_ARM): 0 la de siempre · 1 nácar usado (roces, polvo en las juntas, piel mojada por la luz) · 2 grafito entero · 3 blanco arriba, grafito en pantalón y espinillas
CAPS_CHUNK
float gDk = 0.0, gWet = 0.0;
float ah(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float an(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(ah(i), ah(i + vec3(1, 0, 0)), f.x), mix(ah(i + vec3(0, 1, 0)), ah(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(ah(i + vec3(0, 0, 1)), ah(i + vec3(1, 0, 1)), f.x), mix(ah(i + vec3(0, 1, 1)), ah(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
vec3 armor(vec3 alb, float ao, float helmet, float F) {
  if (ARM == 0 || ARM > 3) return alb;
  float dk = ARM == 2 ? 1.0 - helmet : ARM == 3 ? (1.0 - helmet) * (1.0 - smoothstep(1.085, 1.090, vRest.z)) * step(abs(vRest.x), 0.36) : 0.0;
  float n = an(vRest * 9.0) * 0.6 + an(vRest * 23.0) * 0.4, sc = smoothstep(0.80, 0.90, an(vec3(vRest.xy * 60.0 + vRest.z * 22.0, vRest.z * 190.0))) * smoothstep(0.50, 0.68, n), edge = helmet > 0.5 ? 0.0 : (1.0 - smoothstep(0.001, 0.007, abs(F))) * smoothstep(0.42, 0.60, n);
  gDk = dk; gWet = 1.0;
  vec3 w = alb * mix(vec3(1.0), vec3(0.70, 0.66, 0.62), 0.55 * smoothstep(0.55, 0.15, ao) + 0.22 * smoothstep(0.50, 0.75, n)); w = mix(w, vec3(0.42, 0.41, 0.40), 0.45 * sc + 0.55 * edge);
  vec3 g = vec3(0.050, 0.053, 0.060) * (0.75 + 0.6 * n); g = mix(g, vec3(0.30, 0.29, 0.28), 0.40 * sc + 0.60 * edge);
  return mix(w, g, dk);
}
// v52 · DISEÑO DE ARMADURA (Nacho, 8 dic: «mejoremos el diseño de su armadura»; sigue BLANCA). Placas de verdad: cada una es una zona con esquinas
// redondeadas, levantada sobre una capa de debajo, con canto biselado (relieve) y sombra en la junta. Siguen los músculos. ARM 4 atleta · 5 exo · 6 carrera
float SOFT = 0.0;      // 1 = zona flexible (satinada): costados, cara interna del muslo
float plates(vec3 q) {
  float x = abs(q.x), y = q.y, z = q.z, d = -1.0; SOFT = 0.0;
  if (x > 0.36 && z > 1.2) { RC = 0.008; float a = y - 0.055, e = ARM == 6 ? (x - 0.50) * 0.40 : 0.0;      // antebrazo
    d = ARM == 4 ? 0.574 - x : max(ci(0.574 - x, -(a - e)), ci(0.574 - x, a - e)); return max(d, x - 0.574); }
  if (z > 1.10) {                                                                                          // torso
    float bust = 1.232 + 1.4 * x * x + (ARM == 6 ? -0.45 * x : 0.0), side = y - 0.004 - 0.10 * (z - 1.3), back = y - 0.048 - 0.06 * (z - 1.3);
    if (side > 0.0 && back < 0.0 && z < 1.40) { SOFT = 1.0; float l = min(side, -back); if (ARM >= 6) { RC = 0.004; float v = z + 0.5 * y - 1.22, f = fract(v / 0.022) * 0.022; if (v > 0.0 && v < 0.088) l = min(l, max(ci(f - 0.008, 1.0), -1.0)); } return l; }      // costado flexible (en carrera, con branquias)
    if (y < 0.026) {
      if (z > bust) { float v = 0.070 + 0.35 * max(z - 1.36, 0.0) + 0.20 * max(1.33 - z, 0.0); d = ARM == 6 ? max(ci(z - bust, v - x), ci(ci(x - v, z - bust), -side)) : ci(z - bust, -side); if (z > 1.40) d = max(d, ARM == 6 ? abs(x - v) : 1.0); }
      else { float v = bust - z; if (ARM == 4) d = ci(v, -side); else { float st = 0.030, k = min(floor(v / st), 2.0), f = v - k * st; SOFT = EXO ? 0.0 : 0.0; d = ci4(f, k < 2.0 ? st - f : 1.0, -side, EXO ? 1.0 : 1.0); } }
    } else { float hw = 0.017 + 0.010 * smoothstep(1.20, 1.42, z), sp = x - hw, sc = z - 1.270 - 0.55 * (x - 0.02), bk = z < 1.40 ? back : 1.0;
      if (ARM == 4) d = ci(bk, sc > 0.0 ? sc : -sc); else if (sp > 0.0) d = max(ci4(sc, sp, bk, 1.0), ci4(-sc, sp, bk, 1.0)); else { float f = fract((z + 0.5 * x) / 0.034) * 0.034; RC = 0.005; d = ci4(-sp, 1.0, f, 0.034 - f); } }
    return d; }
  if (z > 0.56) {                                                                                          // cadera y muslo: tres paños largos que bajan de la cintura a la rodilla, como unas mallas de correr
    float t = clamp((z - 0.64) / 0.40, 0.0, 1.0), a = atan(x - 0.108, 0.025 - y) * 0.095; if (a < -0.115) a += 0.597;
    if (ARM >= 7) { float h = hemD(q), b = 1.018 - z, w = 0.030 + 0.016 * smoothstep(0.80, 1.02, z), c = abs(a - 0.154 - 0.10 * (z - 0.80)) ;      // pantalón corto: liso delante y detrás; solo un paño en el costado, con rejillas
      if (b < 0.0) return -b; if (c > w) return min(min(c - w, h), b); SOFT = 0.0; RC = 0.010; d = ci4(w - c, 1.0, h, b);
      float v = z - 0.880 - 0.5 * (a - 0.154), f = fract(v / 0.024) * 0.024; if (v > 0.0 && v < 0.072 && c < w - 0.012) d = min(d, f < 0.009 ? -1.0 : min(f - 0.009, 0.024 - f)); return d; }
    float s0 = mix(-0.066, ARM == 6 ? 0.050 : 0.034, t * (0.45 + 0.55 * t)), s1 = ARM == 6 ? mix(0.060, 0.185, t * t) : mix(0.088, 0.135, t), s2 = mix(0.225, 0.325, t * t), hem = z - 0.634, belt = 1.018 - 0.10 * (y < 0.03 ? 0.0 : 0.0) - z;
    if (hem < 0.0) return -hem; if (a <= s0) return min(s0 - a, hem); if (belt < 0.0) return min(-belt, a < 0.30 ? a - s0 : 1.0);
    if (a > s0 && a < s1) d = ci4(a - s0, s1 - a, hem, belt);
    else if (a >= s1 && a < s2) { d = ci4(a - s1, s2 - a, hem, belt); if (EXO) { float c = z - 0.80 - 0.35 * (a - 0.15); d = max(ci(d, c), ci(d, -c)); } if (ARM == 6) { float v = z - 0.86 - 0.8 * (a - 0.17), f = fract(v / 0.026) * 0.026; RC = 0.004; if (v > 0.0 && v < 0.078 && a > s1 + 0.018 && a < s1 + 0.060) d = min(d, f < 0.009 ? -1.0 : min(f - 0.009, 0.026 - f)); } }
    else d = min(a - s2, min(hem, belt));      // delante, dentro y detrás, una sola pieza lisa: ninguna línea marca la cadera
    return d; }
  if (z > 0.165) { float a = abs(atan(x - 0.119, 0.088 - y)) * 0.062, fr = ARM == 6 ? 0.036 + 0.11 * (z - 0.17) : 0.056, c = z - 0.33 + 0.4 * (a - 0.1);      // espinilla y gemelo
    d = a < fr ? ci(fr - a, z - 0.190) : ci(a - fr, z - 0.190); if (EXO && a > fr) d = max(ci(d, c), ci(d, -c)); return max(d, 0.184 - z); }
  return 1.0;
}
vec3 bump(vec3 N, float h) { vec3 px = dFdx(vW), py = dFdy(vW), r1 = cross(py, N), r2 = cross(N, px); float det = dot(px, r1); return normalize(abs(det) * N - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2)); }
vec3 envP(vec3 d, float r) { vec3 e = envCol(d, r); return mix(e, vec3(dot(e, LW)), mix(0.50, 0.20, gWet) * uV3); }
vec3 pearlCine(vec3 N, vec3 V, vec3 R, vec3 alb, float nv, float fres, float ao, float gloss) {
  float so = mix(0.30, 1.0, ao), sh = vSh;
  vec3 zc = mix(uZone, vec3(dot(uZone, LW)), 0.50 * uV3);
  float kw = keyWrap(N);
  // la carcasa no es yeso: donde la luz se acaba (y en el borde de una sombra) la laca deja pasar un punto de luz cálida
  vec3 warm = vec3(1.0) + uMat * vec3(0.07, 0.01, -0.05) * (4.0 * kw * (1.0 - kw) + 4.0 * sh * (1.0 - sh) * 0.6);
  vec3 dif = alb * (uKeyCol * warm * kw * sh * mix(1.0, uSB.x, uMat) * (0.30 + 0.70 * ao) + envP(N, 1.0) * uFill * (0.26 + 0.74 * ao) * (0.80 + 0.20 * sh));
  vec3 spc = envP(R, RSHELL) * (0.05 + 0.95 * fres) * so * 0.85 + envP(R, 0.45) * 0.06 * so
    + uKeyCol * (keySpec(N, V, 90.0) * 0.45 * (1.0 - uMat) + keySpec(N, V, 14.0) * 0.07) * so * sh
    + uKeyCol * softbox(R, mix(0.42, 0.20, gloss)) * mix(uSB.y, uSB.z, gloss) * (0.60 + 0.40 * fres) * so * sh * uMat;      // la caja de luz en la laca
  spc *= 1.0 + 1.5 * gDk; spc += (envP(R, 0.22) * 0.10 * (0.4 + fres * 2.0) + gDk * envP(R, 0.30) * 0.20) * so * gWet;
  vec3 rim = (zc * 1.5 + vec3(0.10)) * kick(N, nv) * uRim * so * (1.0 + 0.35 * gWet);
  rim += mix(zc, vec3(1.0), 0.55) * backRim(R, nv) * uStage * mix(2.6, 1.8, uV3) * so;
  dif *= 1.0 + 0.20 * uV3;      // modelo nuevo: el nácar de frente quedaba gris; un punto más de luz
  { vec3 sc = mix(zc, vec3(1.0), 0.60) * uSun;      // v36: el foco del fondo le da de lleno en la espalda
    dif += alb * sc * sunWrap(N) * 0.50 * (0.30 + 0.70 * ao) * vSh2; spc += sc * sunSpec(R, 22.0) * 0.18 * so * vSh2; }
  return min(dif + spc + rim, vec3(mix(1.0, 0.95, uMat)));
}
vec3 copper(vec3 N, vec3 V, vec3 R, float nv, float fres, float ao) {
    vec3 col;
    vec3 f0 = vec3(0.86, 0.47, 0.31); float so = mix(0.22, 1.0, ao);
    vec3 fr = f0 + (1.0 - f0) * fres;
    // (el reflejo se lleva a medias hacia blanco: con la sala en verde o azul el cobre seguía pareciendo cobre, no bronce sucio)
    vec3 e1 = envCol(R, 0.40), e2 = envCol(R, 0.9), e3 = envCol(N, 1.0);
    e1 = mix(e1, vec3(dot(e1, LW)), 0.55); e2 = mix(e2, vec3(dot(e2, LW)), 0.55); e3 = mix(e3, vec3(dot(e3, LW)), 0.55);
    col = e1 * fr * so * 1.20 + e2 * f0 * 0.34 * so + e3 * f0 * 0.26 * ao;
    col += uCine * (uKeyCol * f0 * (keyWrap(N) * 0.22 + keySpec(N, V, 26.0) * 0.30 + softbox(R, 0.40) * 0.50) * vSh
      + uZone * kick(N, nv) * 0.6 + mix(uZone, vec3(1.0), 0.55) * backRim(R, nv) * uStage * 0.7) * so;
    col += mix(uZone, vec3(1.0), 0.60) * uSun * f0 * (sunWrap(N) * 0.34 + sunSpec(R, 26.0) * 0.55) * so * vSh2;
    col += uZone * uIgnite * 0.10 * (0.7 + 0.5 * uBeatP) * so;
    return min(col, vec3(1.0));
}
// antebrazos y manos se leen siempre: levantados, la cara que te mira queda a contraluz de la principal y se iba a negro
vec3 lit(vec3 N, vec3 V, float k) { return normalize(N + k * (0.45 * V + 0.50 * uKeyDir)); }
float ecg(float u) { return 0.10 * gs(u, 0.18, 0.035) - 0.13 * gs(u, 0.365, 0.012) + 1.0 * gs(u, 0.40, 0.013) - 0.24 * gs(u, 0.436, 0.014) + 0.22 * gs(u, 0.63, 0.05); }
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  if (!gl_FrontFacing) N = -N;
  float nv = clamp(dot(N, V), 0.0, 1.0);
  // cantos más finos que un píxel (el filo doblado de cada coraza): su brillo de borde salía a puntos blancos; ahí se apaga
  float thin = uV3 * smoothstep(0.18, 0.60, length(fwidth(N))); nv = mix(nv, max(nv, 0.8), thin);
  vec3 R = reflect(-V, N);
  float fres = pow(1.0 - nv, 5.0);
  float ao = smoothstep(0.05, 0.9, vF.w);
  ao *= 1.0 - 0.6 * thin;
  int m = int(vUvM.z + 0.5);
  vec3 col;
  if (m == 0) {
    float F = vF.x, P = vF.y;
    float e = fwidth(F) * 1.1 + 0.00015;
    float shell = smoothstep(-e, e, F);
    float ao0 = ao, pd = 1.0, gp = 1.0, GP = ARM == 4 ? 0.0011 : EXO ? 0.0024 : 0.0017;
    if (ARM >= 4 && uV3 > 0.5) { pd = min(plates(vRest), F + 0.004); float aw = fwidth(vRest.x) + fwidth(vRest.y) + fwidth(vRest.z);
      gp = smoothstep(GP - aw * 0.5, GP + aw * 0.5, pd); float b = clamp((pd - GP) / 0.0055, 0.0, 1.0), fd = 1.0 - smoothstep(0.004, 0.010, aw);
      N = bump(N, 0.0026 * (1.0 - (1.0 - b) * (1.0 - b)) * fd); nv = clamp(dot(N, V), 0.0, 1.0); R = reflect(-V, N); fres = pow(1.0 - nv, 5.0); ao *= mix(0.45, 1.0, smoothstep(GP * 0.5, GP + 0.0045, pd)); gWet = 0.6; }
    float hd = ARM >= 7 && vRest.z > 0.50 && vRest.z < 0.95 && abs(vRest.x) < 0.3 ? hemD(vRest) : 1.0;
    // carcasa: perla con barniz (vira a frío en los bordes)
    vec3 alb = mix(vec3(0.80, 0.79, 0.80), vec3(0.72, 0.76, 0.84), fres * 0.8);
    if (uV3 > 0.5) alb = mix(vec3(0.82, 0.81, 0.80), vec3(0.93, 0.76, 0.79), fres * 0.7);      // modelo nuevo: nácar que vira a rosa en el borde
    if (ARM < 4) alb = armor(alb, ao, 0.0, F);
    if (ARM >= 4) alb *= mix(vec3(1.0), ARM == 4 ? vec3(0.90, 0.89, 0.88) : vec3(0.70, 0.70, 0.71), SOFT);      // zonas flexibles: satinado un punto más oscuro
    alb = mix(alb, alb * vec3(1.05, 0.94, 0.90), uEffort * 0.5);          // con el esfuerzo, la perla se calienta un punto
    float so = mix(0.30, 1.0, ao);
    vec3 sc = envCol(N, 1.0) * alb * (0.26 + 0.74 * ao) + envCol(R, RSHELL) * (0.05 + 0.95 * fres) * so * 1.2 + envCol(R, 0.45) * 0.10 * so;
    sc = min(sc, vec3(1.08));
    if (uCine > 0.001) sc = mix(sc, pearlCine(lit(N, V, uV3 * smoothstep(0.38, 0.46, abs(vRest.x)) * step(1.2, vRest.z)), V, R, alb, nv, fres, ao, 0.0), uCine);
    if (ARM >= 4 && gp < 0.999) { vec3 under = ARM == 4 ? copper(N, V, R, nv, fres, ao) * 0.55 : vec3(0.020, 0.021, 0.024) + envCol(reflect(-V, normalize(vN)), 0.5) * 0.07 * ao + uZone * 0.015; sc = mix(under, sc, gp); }
    if (hd < 0.004) { vec3 n5 = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0); float n5v = clamp(dot(n5, V), 0.0, 1.0), aw = fwidth(hd);      // muslo de cobre, con la sombra que le echa el bajo
      vec3 cu = copper(n5, V, reflect(-V, n5), n5v, pow(1.0 - n5v, 5.0), mix(max(ao0, 0.75), 0.85, 1.0 - smoothstep(0.02, 0.07, vRest.z - rimZ(vRest)))) * mix(1.0, 0.22, exp(min(hd, 0.0) / 0.006)); sc = mix(cu, sc, smoothstep(-aw * 0.5, aw * 0.5, hd)); }
    // junta: fibra oscura satinada, con un tejido muy fino
    vec3 f0 = vec3(0.045, 0.047, 0.052);
    vec3 jc = envCol(R, RFIBER) * (f0 + (1.0 - f0) * fres) * mix(0.25, 1.0, ao) + envCol(N, 1.0) * vec3(0.012) * ao;
    jc += uCine * (uKeyCol * (keySpec(N, V, 34.0) * 0.10 + softbox(R, 0.5) * 0.07 * uMat + keyWrap(N) * 0.012) * vSh + uZone * kick(N, nv) * 0.7 + mix(uZone, vec3(1.0), 0.55) * backRim(R, nv) * uStage * 0.6) * mix(0.25, 1.0, ao);
    jc += mix(uZone, vec3(1.0), 0.60) * uSun * (sunWrap(N) * 0.03 + sunSpec(R, 30.0) * 0.10) * mix(0.25, 1.0, ao) * vSh2;
    // fibra de carbono: sarga de 2 mm que solo se ve de cerca (de lejos se funde); cada hilo devuelve la luz a su manera
    if (uMat > 0.001) {
      float fw = fwidth(vRest.z) + fwidth(vRest.x) + fwidth(vRest.y);
      float near = (1.0 - smoothstep(0.0006, 0.0022, fw)) * uMat;
      if (near > 0.003) {
        float ua = (vRest.x + vRest.y * 0.6 + vRest.z) * 500.0, ub = (vRest.x + vRest.y * 0.6 - vRest.z) * 500.0;
        float tw = step(0.5, fract((floor(ua) + floor(ub)) * 0.25 + 0.125));          // qué hilo queda encima
        float th = mix(abs(fract(ua) - 0.5), abs(fract(ub) - 0.5), tw);              // dentro del hilo: lomo y borde
        float gl = mix(0.72, 1.30, tw) * (1.0 - 0.9 * smoothstep(0.34, 0.5, th));
        jc *= mix(1.0, gl, near * 0.75);
        jc += near * (0.5 + 0.5 * tw) * (uKeyCol * keySpec(N, V, 12.0) * vSh * 0.035 + envCol(R, 0.7) * 0.012) * mix(0.25, 1.0, ao);
      }
    }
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
    if (uV3 < 0.5) {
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
      float ln = (1.0 - smoothstep(0.045, 0.095, d)) * hd * (1.0 - smoothstep(0.82, 0.94, abs(q.x)));
      ln += exp(-d * d / 0.05) * 0.10 * (1.0 - smoothstep(0.7, 0.95, abs(q.x)));
      // guía de respiración: en vez de la línea, una barra que se llena al coger aire y se vacía al soltarlo
      vec2 bq = vec2(q.x - clamp(q.x, -0.74, 0.74), q.y + 0.60); float bd = length(bq) - 0.105;
      float pill = 1.0 - smoothstep(-0.02, 0.02, bd);
      float fillX = -0.845 + 1.69 * uLung;
      float bar = pill * (0.14 + 0.86 * (1.0 - smoothstep(fillX - 0.03, fillX + 0.03, q.x)));
      if (uBrN.x > 0.5) bar = brMarks(vec2(q.x * 0.072, (q.y + 0.56) * 0.050), 0.060, 0.0095);
      scr += mix(ln, bar, uBrOn);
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
      col += scol * halo * (0.45 + 1.5 * mix(uBeatP, uLung * 1.5, uBrOn));
      // con la guía, la luz del pecho crece al coger aire y se recoge al soltarlo
      col += scol * exp(-max(sd - 0.003, 0.0) / (0.004 + 0.020 * uLung)) * 0.42 * uLung * uBrOn * smoothstep(0.0026, 0.0040, sd) * shell;
    }
    if (uV3 > 0.5) {
      float gz = smoothstep(1.150, 1.180, vRest.z) * (1.0 - smoothstep(1.435, 1.470, vRest.z)) * step(0.03, vRest.y), gx = abs(vRest.x);
      col *= 1.0 - 0.70 * (1.0 - smoothstep(0.0006, 0.0013, gx)) * gz;
      col += envCol(R, 0.2) * 0.14 * smoothstep(0.0012, 0.0018, gx) * (1.0 - smoothstep(0.0018, 0.0030, gx)) * gz;
    }
    float line = smoothstep(0.0009, 0.0015, F) * (1.0 - smoothstep(0.0030, 0.0038, F)) * vF.z;
    col += mix(uZone, uHrCol, 0.5 * step(1.0, uBpm)) * uGlow * line * (1.0 + 0.9 * mix(uBeatP, uLung * 1.3, uBrOn));   // los filos laten con tu pulso
  } else if (m == 1) {                            // casco y coleta: la misma perla que la carcasa
    // la abertura del visor se recorta aquí, por píxel (F < 0 = hueco; el vidrio va 3,5 mm por dentro): canto nítido,
    // con su bisel en sombra y el mismo filo de luz que las juntas del cuerpo
    float Fh = vF.x;
    if (Fh < 0.0) discard;
    vec3 alb = mix(vec3(0.80, 0.79, 0.80), vec3(0.72, 0.76, 0.84), fres * 0.8);
    if (uV3 > 0.5) alb = mix(vec3(0.82, 0.81, 0.80), vec3(0.93, 0.76, 0.79), fres * 0.7);      // modelo nuevo: nácar que vira a rosa en el borde
    alb = armor(alb, ao, 1.0, 1.0);
    float so = mix(0.30, 1.0, ao);
    col = min(envCol(N, 1.0) * alb * (0.26 + 0.74 * ao) + envCol(R, RSHELL) * (0.05 + 0.95 * fres) * so * 1.2 + envCol(R, 0.45) * 0.10 * so, vec3(1.08));
    if (uCine > 0.001) col = mix(col, pearlCine(N, V, R, alb, nv, fres, ao, 1.0), uCine);
    float aw = fwidth(Fh) + 1e-5;
    float bev = 1.0 - smoothstep(0.0, 0.0045, Fh);
    col *= 1.0 - 0.72 * bev * bev;
    float hl = smoothstep(0.0012 - aw, 0.0012 + aw, Fh) * (1.0 - smoothstep(0.0026 - aw, 0.0026 + aw, Fh)) * vF.z;
    col += mix(uZone, uHrCol, 0.5 * step(1.0, uBpm)) * uGlow * hl * 0.8 * (1.0 + 0.9 * uBeatP);
  } else if (m == 9) {                            // manos nuevas: carcasa de nácar con bandas de cobre en cada articulación
    float F = vF.x, e = fwidth(F) * 0.8 + 0.00006, sh9 = smoothstep(-e, e, F);
    vec3 alb = mix(vec3(0.82, 0.81, 0.80), vec3(0.93, 0.76, 0.79), fres * 0.7);
    alb = armor(alb, ao, 0.0, 1.0);
    float so = mix(0.30, 1.0, ao);
    vec3 pe = min(envCol(N, 1.0) * alb * (0.26 + 0.74 * ao) + envCol(R, RSHELL) * (0.05 + 0.95 * fres) * so * 1.2 + envCol(R, 0.45) * 0.10 * so, vec3(1.08));
    // (las manos se leen siempre: con la palma hacia abajo o a la sombra del brazo se quedaban negras)
    if (uCine > 0.001) pe = mix(pe, pearlCine(lit(N, V, 1.0), V, R, alb, nv, fres, ao, 0.0), uCine);
    vec3 cu = copper(N, V, R, nv, fres, ao);
    // relieve: la banda va un punto hundida (sombra contra el canto del nácar) y el canto coge un hilo de luz
    float fine = 1.0 - smoothstep(0.0006, 0.0022, fwidth(F));
    cu *= 1.0 - 0.62 * exp(-max(-F, 0.0) / 0.00055) * fine;
    pe *= 1.0 - 0.16 * exp(-max(F, 0.0) / 0.0009) * fine;
    col = mix(cu, pe, sh9);
  } else if (m == 5) {                            // (modelo nuevo) piel de cobre pulido: cuello, hombros, brazos, cintura, rodillas
    float cd = ARM >= 4 ? caps(vRest) : -1.0;
    if (ARM >= 7 && vRest.z > 0.48 && vRest.z < 0.75 && abs(vRest.x) < 0.3) ao = mix(ao, 0.85, smoothstep(-0.045, 0.0, vRest.z - rimZ(vRest)));      // ya no hay pantalón encima que la oscurezca
    if (cd > -0.006) { float aw = fwidth(vRest.x) + fwidth(vRest.y) + fwidth(vRest.z), g5 = smoothstep(-aw * 0.5, aw * 0.5, cd - 0.001), b = clamp((cd - 0.001) / 0.007, 0.0, 1.0);
      vec3 cu = copper(N, V, R, nv, fres, ao) * mix(1.0, 0.25, smoothstep(-0.006, 0.0, cd));
      N = bump(N, 0.0030 * (1.0 - (1.0 - b) * (1.0 - b))); nv = clamp(dot(N, V), 0.0, 1.0); R = reflect(-V, N); fres = pow(1.0 - nv, 5.0); gWet = 0.6;
      vec3 alb = mix(vec3(0.82, 0.81, 0.80), vec3(0.93, 0.76, 0.79), fres * 0.7), pe = pearlCine(lit(N, V, 0.9), V, R, alb, nv, fres, max(ao, 0.7) * mix(0.6, 1.0, b), 0.4); col = mix(cu, pe, g5); }
    else col = copper(N, V, R, nv, fres, ao);
  } else if (m == 6) {                            // (modelo nuevo) pantalla del pecho: tu pulso en grande y, debajo, la respiración
    vec2 q = vec2(vUvM.x * 2.0 - 1.0, vUvM.y * 2.0 - 1.0), pm = q * vec2(0.058, 0.034);     // pm en metros
    float on = step(1.0, uBpm); vec3 scol = mix(uZone, uHrCol, on);
    vec3 glass = envCol(R, 0.35) * (0.02 + 0.22 * fres) + envCol(R, 0.6) * 0.010;
    float dg = 0.0;
    if (on > 0.5) {
      int b = int(uBpm + 0.5); int c2 = b / 100, c1 = (b / 10) % 10, c0 = b % 10;
      float st = 0.45, x0 = c2 > 0 ? -st : -st * 0.5; vec2 sz = vec2(0.30, 0.50); float yc = 0.27;
      if (c2 > 0) dg += seg7((q - vec2(x0, yc)) / sz, c2);
      dg += seg7((q - vec2(x0 + (c2 > 0 ? st : 0.0), yc)) / sz, c1);
      dg += seg7((q - vec2(x0 + (c2 > 0 ? 2.0 * st : st), yc)) / sz, c0);
    }
    // abajo: sin guía, la línea de tu latido (o una onda lenta si no hay pulso); con la guía, la barra de respiración
    float u = fract(q.x * 0.75 - uHrPh);
    float yy = mix(0.14 * sin((q.x * 2.0 - uBreath) * 3.14159), ecg(u) * 0.46, on);
    float d = abs(q.y - (-0.62 + yy));
    float hd = 0.40 + 0.60 * smoothstep(0.0, 1.0, fract(q.x * 0.375 - uHrPh * 0.5 + 0.5));
    float ln = (1.0 - smoothstep(0.05, 0.10, d)) * hd * (1.0 - smoothstep(0.78, 0.90, abs(q.x)));
    vec2 bq = vec2(pm.x - clamp(pm.x, -0.038, 0.038), pm.y + 0.0200); float bd = length(bq) - 0.0056;
    float pill = 1.0 - smoothstep(-0.0008, 0.0008, bd);
    float fillX = -0.0445 + 0.089 * uLung;
    float bar = pill * (0.13 + 0.87 * (1.0 - smoothstep(fillX - 0.0015, fillX + 0.0015, pm.x)));
    if (uBrN.x > 0.5) bar = brMarks(vec2(pm.x, pm.y + 0.0190), 0.046, 0.0090);
    col = glass + scol * (dg * (1.5 + 1.4 * uBeatP) + mix(ln, bar, uBrOn) * 1.8 + 0.05 * uLung * uBrOn);
  } else if (m == 7 || m == 8) {                  // (modelo nuevo) zapatilla: mediasuela de espuma · suela de goma
    vec3 alb = m == 7 ? vec3(0.60, 0.59, 0.58) : vec3(0.030, 0.031, 0.034);
    col = envCol(N, 1.0) * alb * (0.26 + 0.74 * ao) + envCol(R, 0.8) * 0.02 * ao;
    col += uCine * uKeyCol * alb * keyWrap(N) * vSh * 0.70 * (0.30 + 0.70 * ao);
    col += mix(uZone, vec3(1.0), 0.60) * uSun * alb * sunWrap(N) * 0.80 * (0.30 + 0.70 * ao) * vSh2;
  } else if (m == 3) {                            // coletero: metal champán
    vec3 f0 = vec3(0.92, 0.70, 0.52);
    col = min(envCol(R, 0.2) * (f0 + (1.0 - f0) * fres) * 1.1, vec3(1.0));
  } else {                                        // máscara: vidrio negro; dentro, las ondas de la voz
    // (reflejo satinado, no de espejo: con el visor curvo, las hojas de luz y el suelo se dibujaban dentro como si hubiera algo detrás del vidrio)
    vec3 glass = envCol(R, 0.10) * (0.05 + 0.95 * fres) * 0.9 + envCol(R, 0.5) * 0.03;
    glass += uCine * (uKeyCol * (pow(max(dot(R, uKeyDir), 0.0), 50.0) * 0.16 * (1.0 - uMat) + softbox(R, 0.14) * 0.22 * uMat) + uZone * kick(N, nv) * 0.5);      // la caja de luz, apenas, en el vidrio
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
    scr += ln * (0.50 + 0.22 * sin(uTime * 1.3) + 0.45 * hs) * quiet * (1.0 - uBlink * (1.0 - hs)) * (1.0 - uV3);
    // (modelo nuevo) OJOS de almendra llenos de luz, algo rasgados, sin iris ni pupila (elegidos por Nacho el 6 dic): parpadean,
    // contenta se arquean en media luna y con el esfuerzo se entornan; en silencio, una sonrisa pequeña.
    // Medidas en los «píxeles» del boceto (512 × 320 sobre la máscara).
    vec3 eyeC = vec3(0.0);
    if (uV3 > 0.5) {
      vec2 P = vec2(p.x * 256.0, (p.y - EYE_Y) * 160.0) / 1.12;
      vec2 e = vec2(abs(P.x) - 74.0, P.y);
      float ca = 0.9872, sa = 0.1593;
      vec2 rr = vec2(e.x * ca + e.y * sa, -e.x * sa + e.y * ca);
      float uu = clamp(rr.x / 46.0, -1.0, 1.0), k1 = 1.0 - uu * uu, k8 = pow(max(k1, 0.0), 0.8);
      float opn = (1.0 - uBlink) * (1.0 - 0.08 * uEffort * (1.0 - hs));
      float top = mix(2.2 * k8, 21.0 * k8, opn), bot = mix(-1.2 * k1, mix(-10.0 * k1, 21.0 * k8 - 7.5, hs), opn);
      float ins = clamp(min(top - rr.y, rr.y - bot) / 1.5, 0.0, 1.0) * step(abs(rr.x), 46.0);
      float eye = ins * (0.62 + 0.38 * clamp((rr.y + 10.0) / 31.0, 0.0, 1.0));
      eye = max(eye, max(seg(e, vec2(40.0, 6.0), vec2(54.0, 10.0), 2.6), seg(e, vec2(54.0, 10.0), vec2(66.0, 20.0), 2.2)) * 0.9);     // pestaña
      float show = (1.0 - uDigitK) * (1.0 - uSpdK);
      float mx = clamp(P.x / 15.0, -1.0, 1.0);
      float mouth = (1.0 - smoothstep(1.6, 3.2, abs(P.y - (-64.0 - 6.0 * (1.0 - mx * mx))))) * step(abs(P.x), 15.0) * (1.0 - uTalk);
      eyeC = vec3(1.0, 0.97, 0.92) * (eye * 1.45 + mouth * 1.1) * show;      // sin rubor (Nacho, 7 dic: «en pantalla no se aprecia y se ve raro»)
    }
    // hablando: ondas de voz (barras simétricas, más altas en el centro, que siguen el volumen real)
    float cyb = mix(cy, EYE_Y - 0.41, uV3), kb = mix(1.0, 2.4, uV3);      // modelo nuevo: la voz sale por la boca, más pequeña
    float x = p.x / mix(0.60, 0.22, uV3);
    if (abs(x) < 1.0) {
      float n = mix(25.0, 13.0, uV3), t = (x * 0.5 + 0.5) * n, fi = floor(t), cxb = abs(fract(t) - 0.5);
      float c = fi / (n - 1.0) * 2.0 - 1.0;
      float env = exp(-c * c * 2.4);
      float osc = 0.5 + 0.5 * sin(uTime * (10.0 + 4.0 * sin(fi * 1.7)) + fi * 2.1);
      float h = 0.022 + uLevel * env * (0.30 + 0.70 * osc) * 0.52;
      float bar = (1.0 - smoothstep(0.22, 0.32, cxb)) * (1.0 - smoothstep(h, h + 0.022, abs(p.y - cyb) * kb));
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
    col = glass + mix(uVozCol, uZone, 0.30) * scr * 2.6 + eyeC;
  }
  gl_FragColor = vec4(col, 1.0);
  OUTPUT_CHUNK
}`;

// v27 · ESTELA de movimiento (Nacho, 5 dic: «de perfil… como una sombra gaussiana o splash, como desenfoque de movimiento»).
// El mismo cuerpo dibujado una vez más, en luz: los vértices que miran hacia atrás se estiran hacia su espalda (cada franja
// una longitud distinta, que va cambiando) y se desvanecen hacia la punta. Queda una mancha blanda que sale del contorno
// de la espalda, las piernas y los brazos, como una foto con el obturador lento. Una sola pasada más, sin guardar poses.
const SMEAR_VERT = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
uniform vec3 uBackW; uniform float uLen, uTime, uWav;
varying float vA;
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() {
  vec3 transformed = position;
  vec3 objectNormal = normal;
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  vec4 wp = modelMatrix * vec4(transformed, 1.0);
  vec3 N = normalize(mat3(modelMatrix) * objectNormal);
  float facing = smoothstep(0.05, 0.75, dot(N, uBackW)) * smoothstep(-0.55, -0.15, normal.z);   // la suela no deja estela: es plana y salía como un recuadro
  // franjas a lo alto del cuerpo (en reposo: x a lo ancho, z arriba), finas y gruesas, que respiran
  float n = vn(vec2(position.z * 13.0 + uTime * 0.8, position.x * 4.0 * uWav)) * 0.72 + vn(vec2(position.z * 31.0 - uTime * 1.3, position.x * 9.0 * uWav + 7.0)) * 0.28;
  // cada vértice se va atrás una fracción distinta del largo: los que se quedan cerca brillan y los que llegan lejos son
  // ya transparentes; la malla entre unos y otros dibuja el degradado (denso junto al cuerpo, nada en la punta)
  float nn = 0.06 + 0.94 * smoothstep(0.12, 0.88, n);
  wp.xyz += uBackW * (uLen * facing * nn);
  float fade = 1.0 - nn; vA = facing * fade * fade * fade * mix(1.0, fade * fade * fade, smoothstep(0.10, 0.35, nn));
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const SMEAR_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uZone; uniform float uK;
varying float vA;
void main() {
  float a = min(vA * uK, 0.16); if (a < 0.003) discard;                 // capas finas: al sumarse no llegan a quemar
  gl_FragColor = vec4(mix(uZone, vec3(1.0), 0.38) * a, 1.0);
  OUTPUT_CHUNK
}`;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sstep = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Final capturado (final.bin, ver herramientas/mocap-final.py): tronco, cabeza y brazos en una sola línea de tiempo con bucle al final. */
async function loadFinal(url, THREE) {
  try {
    const r = await fetch(url); if (!r.ok) return null;
    const buf = await r.arrayBuffer(), n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), K = h.seg.length, I = new Int16Array(buf, 4 + n);
    return { ...h, q: I.subarray(0, h.n * K * 4), ps: I.subarray(h.n * K * 4), out: Object.fromEntries(h.seg.map((k) => [k, new THREE.Quaternion()])), pos: [0, 0, 0] };
  } catch (e) { return null; }
}
/** Movimiento de carrera capturado (out/…/carrera.bin, ver herramientas/mocap-hornear.py). null si no está: se corre con los clips. */
async function loadRun(url, THREE) {
  try {
    const r = await fetch(url); if (!r.ok) return null;
    const buf = await r.arrayBuffer(), n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
    const I = new Int16Array(buf, 4 + n), K = h.seg.length, F = h.strides * h.frames; let o = 0;
    const take = (len, k) => { const a = new Float32Array(len); for (let i = 0; i < len; i++) a[i] = I[o + i] * k; o += len; return a; };
    const seq = take(F * K * 4, 1 / 32767), del = take(h.frames * K * 4, 1 / 32767), ps = take(F * 3, 1 / 16384), dp = take(h.frames * 3, 1 / 16384);
    // u = cuánto `delta` se suma: −0,7 a 8,3 km/h (algo más viva que la toma cómoda) … +1,1 a 13 km/h
    return { ...h, seq, del, ps, dp, idx: Object.fromEntries(h.seg.map((s, i) => [s, i])), u0: -0.7, u1: 1.1, leg: 0.875, close: 1.6,
      out: h.seg.map(() => new THREE.Quaternion()), pos: [0, 0, 0] };
  } catch { return null; }
}

export async function createBody(ctx, { base, ENV, U, model = 5 }) {
  const { THREE } = ctx;
  // model 6 = la Lucía nueva (v3): piezas de nácar de verdad sobre piel de cobre (lucia6.bin, mismo esqueleto y clips)
  const FILE = model === 6 ? (globalThis.__LUCIA_MANOS === 0 ? 'lucia6.bin' : 'lucia7.bin') : 'lucia5.bin';      // lucia7 = manos nuevas (manos/montar.py)
  const r = await fetch(base + FILE);
  if (!r.ok) throw new Error('lucia: no se pudo cargar ' + FILE);
  const buf = await r.arrayBuffer();
  const dv = new DataView(buf); const hl = dv.getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  const off = 4 + hl, n = head.count, st = head.stride, V3 = head.model === 6;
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

  // ── PRUEBA v25 · la coleta (Nacho, 5 dic: «me recuerda a un espermatozoide»: cabeza redonda + cola fina que acaba en punta y
  // culebrea). Se rehace SOBRE los mismos vértices del archivo (17 anillos de 12 + punta + 2 anillos del coletero), para enseñar
  // opciones sin pasar por Blender: __LUCIA_PONY = 0 (la coleta de siempre) · 'no' (ELEGIDA, por defecto) · 'corta' · 'trenza' · 'aleta' · 'mono'.
  // La elegida habrá que hacerla de verdad en v2/build.py (make_hair) para que lleve su oclusión.
  const PONY = globalThis.__LUCIA_PONY ?? 'no'; let ponySwing = 1;      // Nacho, 5 dic: «sin coleta me gusta más» → por defecto, sin ella
  if (PONY) {
    const ix = g.index.array, bn = head.bones.map((b) => b.name), i1 = bn.indexOf('pony_01'), i2 = bn.indexOf('pony_02'), ih = bn.indexOf('Head');
    const vs = []; for (let i = 0; i < n; i++) { let hit = false; for (let k = 0; k < 4; k++) if (sw[i * 4 + k] > 0 && (si[i * 4 + k] === i1 || si[i * 4 + k] === i2)) hit = true; if (hit) vs.push(i); }
    const NR = 12, NS = 16, v0 = vs[0];
    if (vs.length === (NS + 1) * NR + 1 + 2 * NR && vs[vs.length - 1] === v0 + vs.length - 1) {
      const P0 = [0, 0, 0]; for (let i = 0; i < NR; i++) for (let k = 0; k < 3; k++) P0[k] += pos[(v0 + i) * 3 + k] / NR;
      const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
      // cada estilo: curva (atrás +Y, arriba +Z, desde P0), radio a lo ancho (X) y en fondo, peso del segundo hueso, balanceo
      const ST = {
        no:     { c: [[0, 0], [0, 0], [0, 0], [0, 0]], rx: () => 0, rd: () => 0, w2: () => 0, swing: 0, rigid: 1, sink: 0.03 },
        corta:  { c: [[0, 0], [0.062, 0.030], [0.112, -0.060], [0.104, -0.185]], rx: (u) => (0.031 + 0.017 * sm(0.0, 0.55, u)) * Math.sqrt(Math.max(0, 1 - Math.pow(sm(0.80, 1.0, u), 2) * 0.80)), k: 0.80, w2: (u) => sm(0.35, 0.85, u), swing: 0.40 },
        trenza: { c: [[0, 0], [0.060, 0.028], [0.108, -0.075], [0.098, -0.235]], rx: (u) => (0.040 - 0.008 * u) * (0.80 + 0.20 * Math.pow(Math.abs(Math.sin(Math.PI * (u * 4.0 + 0.5))), 0.55)) * Math.sqrt(Math.max(0, 1 - Math.pow(sm(0.88, 1.0, u), 2) * 0.75)), k: 0.84, w2: (u) => sm(0.35, 0.85, u), swing: 0.45 },
        aleta:  { c: [[0, 0], [0.040, 0.012], [0.085, 0.004], [0.128, -0.022]], rx: (u) => 0.030 * Math.pow(1 - u, 0.7) + 0.004, rd: (u) => 0.062 * Math.pow(1 - u, 0.85) + 0.004, w2: () => 0, swing: 0, rigid: 1 },
        mono:   { c: [[-0.020, -0.008], [0.004, 0.000], [0.030, 0.008], [0.054, 0.016]], rx: (u) => 0.056 * Math.sqrt(Math.max(0, 1 - Math.pow(2 * u - 1, 2))) + 0.002, k: 0.90, w2: () => 0, swing: 0, rigid: 1 },
      }[PONY];
      if (ST) {
        ponySwing = ST.swing;
        const bez = (u) => { const c = ST.c, a = (1 - u) ** 3, b = 3 * u * (1 - u) ** 2, d = 3 * u * u * (1 - u), e = u ** 3; return [P0[0], P0[1] + a * c[0][0] + b * c[1][0] + d * c[2][0] + e * c[3][0] - (ST.sink || 0), P0[2] + a * c[0][1] + b * c[1][1] + d * c[2][1] + e * c[3][1] - (ST.sink || 0)]; };
        const ring = (u, rs) => {                       // centro, y los dos ejes de la sección (X y el perpendicular a la curva)
          const c = bez(u), p = bez(Math.min(1, u + 0.02)), q = bez(Math.max(0, u - 0.02)); let ty = p[1] - q[1], tz = p[2] - q[2]; const l = Math.hypot(ty, tz) || 1; ty /= l; tz /= l;
          const rx = ST.rx(u) * rs, rd = (ST.rd ? ST.rd(u) : ST.rx(u) * ST.k) * rs;
          return { c, ay: -tz, az: ty, ty, tz, rx, rd };
        };
        const put = (i, R, an, along = 0) => { const cs = Math.cos(an), sn = Math.sin(an); pos[i * 3] = R.c[0] + sn * R.rx; pos[i * 3 + 1] = R.c[1] + R.ay * cs * R.rd + R.ty * along; pos[i * 3 + 2] = R.c[2] + R.az * cs * R.rd + R.tz * along; };
        const skin = (i, w2) => { const o = i * 4; si[o + 2] = si[o + 3] = 0; sw[o + 2] = sw[o + 3] = 0; if (ST.rigid) { si[o] = ih; sw[o] = 255; si[o + 1] = ih; sw[o + 1] = 0; } else { si[o] = i1; si[o + 1] = i2; sw[o + 1] = Math.round(255 * w2); sw[o] = 255 - sw[o + 1]; } };
        for (let k = 0; k <= NS; k++) { const u = k / NS, R = ring(u, 1); for (let i = 0; i < NR; i++) { const v = v0 + k * NR + i; put(v, R, 2 * Math.PI * i / NR); skin(v, ST.w2(u)); } }
        const tip = v0 + (NS + 1) * NR, R1 = ring(1, 0); put(tip, R1, 0, PONY === 'no' ? 0 : 0.006); skin(tip, ST.w2(1));
        for (let k = 0; k < 2; k++) for (let i = 0; i < NR; i++) {       // el coletero: un aro donde nace; en la aleta y el moño no hay
          const v = tip + 1 + k * NR + i, band = PONY === 'corta' || PONY === 'trenza', R = ring(band ? 0.07 : 0, band ? 1.13 : 0); put(v, R, 2 * Math.PI * i / NR, band ? k * 0.02 - 0.01 : 0); skin(v, 0);
        }
        for (const v of vs) aF[v * 4 + 3] = 0.94;                       // la oclusión horneada era la de la coleta vieja
        if (PONY === 'no') {                                              // sin coleta: sus triángulos no se dibujan
          const v1 = vs[vs.length - 1], keep = []; for (let t = 0; t < ix.length; t += 3) if (ix[t] < v0 || ix[t] > v1) keep.push(ix[t], ix[t + 1], ix[t + 2]);
          g.setIndex(new THREE.BufferAttribute(new Uint32Array(keep), 1));
        }
        // normales de la pieza: de sus triángulos, y hacia fuera
        const acc = new Float32Array(vs.length * 3), e1 = [0, 0, 0], e2 = [0, 0, 0];
        for (let t = 0; t < ix.length; t += 3) {
          const a = ix[t], b = ix[t + 1], c = ix[t + 2]; if (a < v0 || a > vs[vs.length - 1]) continue;
          for (let k = 0; k < 3; k++) { e1[k] = pos[b * 3 + k] - pos[a * 3 + k]; e2[k] = pos[c * 3 + k] - pos[a * 3 + k]; }
          const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
          for (const v of [a, b, c]) { const o = (v - v0) * 3; acc[o] += nx; acc[o + 1] += ny; acc[o + 2] += nz; }
        }
        let sgn = 0; { const R = ring(0.5, 1), v = v0 + 8 * NR, o = (v - v0) * 3; sgn = (acc[o] * (pos[v * 3] - R.c[0]) + acc[o + 1] * (pos[v * 3 + 1] - R.c[1]) + acc[o + 2] * (pos[v * 3 + 2] - R.c[2])) < 0 ? -1 : 1; }
        for (let j = 0; j < vs.length; j++) { const o = j * 3, l = Math.hypot(acc[o], acc[o + 1], acc[o + 2]); if (l > 1e-12) { const v = v0 + j; nor[v * 3] = sgn * acc[o] / l; nor[v * 3 + 1] = sgn * acc[o + 1] / l; nor[v * 3 + 2] = sgn * acc[o + 2] / l; } }
      }
    } else if (!V3) console.warn('lucia: la coleta no tiene la forma esperada', vs.length);
  }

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
  // modelo nuevo: manos un poco más pequeñas y dedos sueltos, casi rectos (la pose viene en la cabecera, hueso a hueso, como giro sobre el reposo)
  const FQ = [], HP = {};
  if (V3 && head.hands) {      // manos nuevas: las posturas (open, soft, relax, fist) vienen hechas, giro local por hueso
    for (const [k, o] of Object.entries(head.hands)) { HP[k] = restQ.slice(); for (const [nm, q] of Object.entries(o)) HP[k].set(q, byName[nm] * 4); }
    for (const nm of Object.keys(head.hands.relax)) { const i = byName[nm]; FQ.push({ i, side: nm.endsWith('_l') ? 1 : -1, q: new THREE.Quaternion().fromArray(HP.relax, i * 4) }); }
  } else if (V3) {
    for (const sd of ['l', 'r']) bones[byName['hand_' + sd]]?.scale.setScalar(head.handScale || 0.90);
    for (const [nm, d] of Object.entries(head.fingers || {})) { const i = byName[nm]; if (i == null) continue; 
      // la cabecera trae la mano casi recta del boceto; corriendo queda mejor algo más recogida (como quien lleva algo frágil): mismo eje, más ángulo
      const kf = (nm.startsWith('thumb') ? 1.3 : 1) * (globalThis.__LUCIA_DEDOS ?? 2.6), dq = new THREE.Quaternion(d[0], d[1], d[2], d[3]).normalize();
      const sn = Math.hypot(dq.x, dq.y, dq.z), an = 2 * Math.atan2(sn, dq.w) * kf;
      if (sn > 1e-6) dq.set(dq.x / sn * Math.sin(an / 2), dq.y / sn * Math.sin(an / 2), dq.z / sn * Math.sin(an / 2), Math.cos(an / 2));
      FQ.push({ i, side: nm.endsWith('_l') ? 1 : -1, q: bones[i].quaternion.clone().multiply(dq) });
    }
  }
  // v26 · sombra propia: a qué cápsula pertenece cada vértice (por su hueso de más peso, subiendo por el esqueleto)
  const NCAP = 10, CAPOF = { calf_l: 0, calf_r: 1, thigh_l: 2, thigh_r: 3, Head: 5, upperarm_l: 6, upperarm_r: 7, lowerarm_l: 8, lowerarm_r: 9 };
  {
    const capB = head.bones.map((b, i) => { let k = i; while (k >= 0 && CAPOF[head.bones[k].name] == null) k = head.bones[k].parent; return k >= 0 ? CAPOF[head.bones[k].name] : 4; });
    const aCap = new Float32Array(n);
    for (let i = 0; i < n; i++) { let bk = 0; for (let k = 1; k < 4; k++) if (sw[i * 4 + k] > sw[i * 4 + bk]) bk = k; aCap[i] = capB[si[i * 4 + bk]]; }
    g.setAttribute('aCap', new THREE.BufferAttribute(aCap, 1));
  }
  Object.assign(U, { uV3: { value: V3 ? 1 : 0 }, uSelf: { value: 1 }, uMat: { value: 1 }, uSB: { value: new THREE.Vector3(0.80, 1.6, 1.9) }, uCapR: { value: new Float32Array(NCAP) },
    uCapA: { value: Array.from({ length: NCAP }, () => new THREE.Vector3()) }, uCapB: { value: Array.from({ length: NCAP }, () => new THREE.Vector3(0, 1, 0)) } });
  const mesh = new THREE.SkinnedMesh(g, new THREE.ShaderMaterial({
    uniforms: Object.assign(U, { uKit: { value: new THREE.Vector3(head.kit?.zTop || 0, head.kit?.zHem || 0, head.kit ? 1 : 0) } }), vertexShader: VERT.replace('CAPS_CHUNK', CAPSGL).replace('ARMN', String(Math.round(globalThis.__LUCIA_ARM ?? (model === 6 ? 8 : 0)))), side: THREE.DoubleSide,
    fragmentShader: FRAG.replace('CAPS_CHUNK', CAPSGL).replace('ARMN', String(Math.round(globalThis.__LUCIA_ARM ?? (model === 6 ? 8 : 0)))).replace('ENV_CHUNK', ENV).replace('OUTPUT_CHUNK', ctx.shaders.OUTPUT),
  }));
  mesh.frustumCulled = false;
  // (Probada el 2 dic 2026 una sombra del cuerpo proyectada sobre la banda —el mismo cuerpo aplastado, mezclado con «mínimo»—:
  //  no se distingue, la banda es casi negra. No compensa otra pasada del cuerpo; se quitó.)
  mesh.add(rig);
  mesh.bind(skeleton, new THREE.Matrix4());
  // estela de movimiento: la misma malla y el mismo esqueleto, una pasada más en luz (solo cuando se ve: de lado y corriendo)
  const SMU = { uBackW: { value: new THREE.Vector3(0, 0, -1) }, uLen: { value: 0 }, uK: { value: 0 }, uTime: U.uTime, uZone: U.uZone, uWav: { value: globalThis.__LUCIA_SMEARX ?? (V3 ? 0 : 1) } };   // modelo 6: franjas rectas (las onduladas le arrugaban las piezas)
  const ghost = new THREE.SkinnedMesh(g, new THREE.ShaderMaterial({
    uniforms: SMU, vertexShader: SMEAR_VERT, fragmentShader: SMEAR_FRAG.replace('OUTPUT_CHUNK', ctx.shaders.OUTPUT),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 8,
  }));
  ghost.frustumCulled = false; ghost.renderOrder = 8; ghost.visible = false; mesh.add(ghost); ghost.bind(skeleton, new THREE.Matrix4());
  function smear(k, len) { ghost.visible = k > 0.004 && len > 0.01; SMU.uK.value = k; SMU.uLen.value = len; }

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
    let zmin = 9; for (let f = 0; f < c.frames; f++) zmin = Math.min(zmin, p[f * 3 + 2]);
    clips[k] = { q, p, frames: c.frames, dur: c.dur, meanZ: mz, minZ: zmin, mean };
  }
  const Q = new Float32Array(NB * 4), PV = new Float32Array(3), TQ = new Float32Array(NB * 4);
  let PZmin = 0;                                     // la altura más baja de la pelvis en la mezcla de clips de este fotograma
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
    const pm = (c.meanZ + (c.minZ - c.meanZ) * bounce) * wgt;
    if (first) { PV[0] = px * wgt; PV[1] = py * wgt; PV[2] = pz * wgt; PZmin = pm; } else { PV[0] += px * wgt; PV[1] += py * wgt; PV[2] += pz * wgt; PZmin += pm; }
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
      c.peak = [0, 0];
      for (let f = 0; f < c.frames; f++) { fkOf(c.q, f * NB * 4, byName.foot_l, null, pl); fkOf(c.q, f * NB * 4, byName.foot_r, null, pr); const dz = c.p[f * 3 + 2] - bones[iPel].position.z; c.peak[0] = Math.max(c.peak[0], pl.z + dz); c.peak[1] = Math.max(c.peak[1], pr.z + dz); }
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
  const D2R = Math.PI / 180, mix = (a, b, t) => a + (b - a) * t, qSl = new THREE.Quaternion(), mD2 = new THREE.Quaternion();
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
    const open = o.k * Math.max(1 - run, (o.lift || 0) * (o.liftOpen ?? 1), V3 ? 0.85 : 0);      // modelo nuevo: mano suelta también al correr (el puño emborronaba los dedos)
    if (FQ.length) { for (const f of FQ) bones[f.i].quaternion.slerp(f.q, o.k * (1 - (f.side > 0 ? o.gl || 0 : o.gr || 0))); }
    else if (open > 0.01) { const M = clips.idle.mean; for (const i of FINGERS) { tq.set(M[i * 4], M[i * 4 + 1], M[i * 4 + 2], M[i * 4 + 3]); bones[i].quaternion.slerp(tq, open); } }
    for (const a of ARMS) {
      const L = o.lift || 0, D = o.drop || 0, C = o.cheer ? o.cheer.w : 0;
      const g = (a.side > 0 ? o.gl || 0 : o.gr || 0) * (1 - L), sw = (1 - 0.9 * Math.max(g, o.calm || 0)) * (1 - L);
      // (nadie bracea igual dos veces: la amplitud respira despacio, cada brazo a su aire)
      const tt = o.time || 0, wob = 1 + 0.07 * Math.sin(tt * 0.83 + a.side) + 0.045 * Math.sin(tt * 0.47 + 2.1 * a.side);
      const ph = o.phase + (a.side > 0 ? 0 : 0.012), amp = A * (a.side > 0 ? 1 : 0.94) * sw * wob * (1 - 0.85 * D);
      const s1 = Math.cos(tau * ph) * a.side, s2 = Math.cos(tau * (ph - 0.035)) * a.side, s3 = Math.cos(tau * (ph - 0.09)) * a.side;
      // con un gesto en marcha el brazo va a una pose de reposo (codo a noventa junto al cuerpo) y el gesto gira desde ahí
      // (en cuesta el brazo cuelga según la gravedad, no según la banda, y empuja más)
      const th = mix(th0 - (o.slope || 0) + amp * (1 + 0.03 * (o.slope || 0)) * s1, -38, g), fl = mix(f0 + fA * s2 * sw + f2 * Math.cos(2 * tau * ph), 89, g);
      // (v30) al ir atrás la mano pasa POR FUERA de la cadera: el codo se abre y el antebrazo deja de meterse hacia dentro
      const bk = Math.max(0, -s1) * sw * run * (globalThis.__LUCIA_ARMW ?? 1);
      let ab = mix(abd + (5 + 7 * bk) * run * (globalThis.__LUCIA_ARMW ?? 1), 30, g), yw = mix(yaw0 + yawA * s1 * sw - 6 * bk, 0, g), thA = th, flA = fl;
      if (L > 0.001) { thA = mix(th, 6, L); flA = mix(fl, o.liftFlex ?? 12, L); ab = mix(ab, o.liftAng ?? 150, L); yw = mix(yw, 0, L); }
      // soltar los brazos: cuelgan casi rectos y se sacuden (lo que hace una corredora al empezar a recuperar)
      if (D > 0.001) { thA = mix(thA, 3 + 5 * Math.sin(tt * 13 + a.side), D); flA = mix(flA, 14 + 9 * Math.sin(tt * 15 + 1.3 * a.side), D); ab = mix(ab, 11, D); }
      // celebración: cada brazo a la pose que le manda la escena (hombro, codo, apertura, giro)
      if (C > 0.001) { const P = a.side > 0 ? o.cheer.l : o.cheer.r; thA = mix(thA, P[0], C); flA = mix(flA, P[1], C); ab = mix(ab, P[2], C); yw = mix(yw, P[3], C); }
      rZ.setFromAxisAngle(ZA, -a.side * yw * D2R); rY.setFromAxisAngle(YA, -a.side * ab * D2R);
      rS.copy(rZ).multiply(rY);
      // corriendo mandan los brazos de la captura; con un gesto, brazos arriba, sueltos o celebrando vuelven los calculados
      const mk = mcK > 0.001 ? mcK * (1 - Math.max(g, 0.9 * (o.calm || 0))) * (1 - L) * (1 - D) * (1 - C) : 0, sd = a.side > 0 ? 'l' : 'r';
      if (mk > 0.001) qSl.setFromAxisAngle(XA, (o.slope || 0) * D2R);
      // brazo
      rX.setFromAxisAngle(XA, -thA * D2R); tq.copy(rS).multiply(rX); if (mk > 0.001) tq.slerp(mD2.copy(qSl).multiply(mOf('uarm_' + sd)), mk); tq.multiply(a.qu);
      parentQ(a.up, pq); tq.premultiply(pq.invert()); a.up.quaternion.slerp(tq, o.k);
      // antebrazo: mismo giro del hombro más la flexión del codo
      rX.setFromAxisAngle(XA, -(thA + flA) * D2R); tq.copy(rS).multiply(rX); if (mk > 0.001) tq.slerp(mD2.copy(qSl).multiply(mOf('farm_' + sd)), mk); tq.multiply(a.ql);
      parentQ(a.lo, pq); tq.premultiply(pq.invert()); a.lo.quaternion.slerp(tq, o.k);
      // mano: sigue al antebrazo con un punto de retraso (muñeca suelta)
      rX.setFromAxisAngle(XA, -(thA + flA + 5 * s3 * sw * run) * D2R); tq.copy(rS).multiply(rX); if (mk > 0.001) tq.slerp(mD2.copy(qSl).multiply(mOf('hand_' + sd)), mk); tq.multiply(a.qh);
      parentQ(a.hand, pq); tq.premultiply(pq.invert()); a.hand.quaternion.slerp(tq, o.k);
    }
  }
  // ── CARRERA CAPTURADA (v46, 8 dic 2026). Nacho: «la veo correr como un robot, de espaldas es muy falso». Aquí Lucía corre con
  //    el movimiento de una corredora de verdad, grabado en cinta (Riglet et al. 2024, figshare 25592865, CC0): 16 zancadas
  //    seguidas, distintas, en bucle. Cada segmento trae su ORIENTACIÓN en ejes del esqueleto (giro desde «de pie», o desde el
  //    brazo/pierna colgando), así que vale para cualquier cuerpo. `delta` = lo que cambia el ciclo al ir más rápido.
  //    Lo hornea herramientas/mocap-hornear.py. Sin el archivo (o con __LUCIA_MOCAP = 0) corre como antes.
  const MC = await loadRun(base + 'carrera.bin', THREE), WK = MC ? await loadRun(base + 'andar.bin', THREE) : null;      // WK: la misma corredora andando (4,3 y 6,2 km/h)
  const LEAD = { thigh: 'calf', calf: 'foot' };
  let mcN = 0, mcPh = 0, mcK = 0;
  if (MC) {
    MC.ref = {};
    for (const nm of ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head', 'clavicle_l', 'clavicle_r', 'foot_l', 'foot_r', 'ball_l', 'ball_r', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r']) {
      const q = new THREE.Quaternion(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Quaternion(), sd = nm.slice(-2), nx = LEAD[nm.slice(0, -2)];
      fkOf(restQ, 0, byName[nm], q, a);
      if (nx) { fkOf(restQ, 0, byName[nx + sd], null, b); c.setFromUnitVectors(b.sub(a).normalize(), DOWN); q.premultiply(c); }
      MC.ref[nm] = q;
    }
  }
  const mq = new THREE.Quaternion(), ms = new THREE.Quaternion();
  // ── FINAL CAPTURADO (v47, 8 dic 2026): la celebración calculada metía el brazo en el pecho. Ahora choca la mano, saluda y se
  //    queda esperando con los movimientos de una mujer de verdad (CMU 141, uso libre). Las piernas no salen de la captura: las
  //    pone la marcha (aún frenando) o la postura de pie, y la cadera solo se mece; los pies no se despegan de la banda.
  const FC = MC ? await loadFinal(base + 'final.bin', THREE) : null, fT = ['thigh_l', 'thigh_r'].map((nm) => ({ b: bones[byName[nm]], q: new THREE.Quaternion() }));
  function finalAt(t) {
    const L = FC.n - FC.loop; let x = Math.max(0, t * FC.fps); if (x >= FC.n - 1) x = FC.loop + ((x - FC.loop) % L);
    const i = Math.floor(x), j = i + 1 < FC.n ? i + 1 : FC.loop, f = x - i, K = FC.seg.length, S = FC.q;
    for (let k = 0; k < K; k++) { const a = (i * K + k) * 4, b = (j * K + k) * 4, g = S[a] * S[b] + S[a + 1] * S[b + 1] + S[a + 2] * S[b + 2] + S[a + 3] * S[b + 3] < 0 ? -f : f, r = 1 - f;
      FC.out[FC.seg[k]].set(S[a] * r + S[b] * g, S[a + 1] * r + S[b + 1] * g, S[a + 2] * r + S[b + 2] * g, S[a + 3] * r + S[b + 3] * g).normalize(); }
    for (let c = 0; c < 3; c++) FC.pos[c] = (FC.ps[i * 3 + c] * (1 - f) + FC.ps[j * 3 + c] * f) * FC.posK;
  }
  const mF = new THREE.Quaternion();
  function finalBody(k, leg) {      // k: tronco y brazos · leg: cuánto se mece la cadera (solo con la cinta parada)
    const O = FC.out, pp = bones[iPel].position;
    for (const f of fT) { parentQ(f.b, qp); f.q.copy(qp).multiply(f.b.quaternion); }
    pp.x += FC.pos[0] * leg; pp.y += FC.pos[1] * leg; pp.z += FC.pos[2] * leg;
    setW('pelvis', O.pelvis, leg);
    for (const f of fT) { parentQ(f.b, qp); f.b.quaternion.copy(qp.invert()).multiply(f.q); }
    setW('spine_01', mF.copy(O.pelvis).slerp(O.chest, 0.35), k); setW('spine_02', mF.copy(O.pelvis).slerp(O.chest, 0.7), k); setW('spine_03', O.chest, k);
    setW('neck_01', mF.copy(O.chest).slerp(O.head, 0.5), k); setW('Head', O.head, k);
    for (const sd of ['l', 'r']) setW('clavicle_' + sd, mF.copy(O.chest).multiply(O['clav_' + sd]), k);
  }
  function finalArms(k) {
    for (const a of ARMS) { const sd = a.side > 0 ? 'l' : 'r';
      for (const [b, nm, r] of [[a.up, 'uarm_', a.qu], [a.lo, 'farm_', a.ql], [a.hand, 'hand_', a.qh]]) { parentQ(b, qp); ms.copy(qp.invert()).multiply(FC.out[nm + sd]).multiply(r); b.quaternion.slerp(ms, k); } }
  }
  /** Lleva una mano entera a una postura con nombre (open, soft, relax, fist). */
  function handTo(sd, name, k) { const P = HP[name]; if (!P) { if (name === 'open') fingers(sd, 31, k); return; } if (k > 0.001) for (const l of HAND[sd]) for (const i of l) { tq.fromArray(P, i * 4); bones[i].quaternion.slerp(tq, k); } }
  /** Pose de la captura en la fase ph (0..1) de la zancada n, a v km/h, r = 0 andando … 1 corriendo: deja en MC.out el giro de cada segmento. */
  function runPose(n, ph, v, r) {
    const rr = WK && !(globalThis.__LUCIA_ANDAR === 0) ? r : 1;
    if (rr > 0.001) { const U1 = globalThis.__LUCIA_MCU || [MC.u0, MC.u1]; capPose(MC, n, ph, clamp(U1[0] + (U1[1] - U1[0]) * (v - 8.3) / 4.7, -1.2, 1.4)); }
    MC.zN = MC.z0;
    if (rr < 0.999) {
      capPose(WK, n, ph, clamp((v - 6.2) / 1.9, -1.2, 0.2)); const e = rr > 0.001 ? rr : 0;
      for (let k = 0; k < MC.out.length; k++) { if (e) MC.out[k].copy(mq.copy(WK.out[k]).slerp(MC.out[k], e)); else MC.out[k].copy(WK.out[k]); }
      for (let c = 0; c < 3; c++) MC.pos[c] = e ? WK.pos[c] + (MC.pos[c] - WK.pos[c]) * e : WK.pos[c];
      MC.zN = WK.z0 + (MC.z0 - WK.z0) * e;
    }
  }
  function capPose(MC, n, ph, u) {
    const K = MC.seg.length, NF = MC.frames, F = MC.strides * NF, x = (((n % MC.strides) + MC.strides) % MC.strides + ph) * NF, i0 = Math.floor(x) % F, i1 = (i0 + 1) % F, t = x - Math.floor(x);
    const j0 = i0 % NF, j1 = i1 % NF, S = MC.seq, D = MC.del, uL = u > 0 ? u * 1.08 : u, K0 = MC.idx.thigh_l;      // (al esprintar, las piernas se abren más que los brazos)
    for (let k = 0; k < K; k++) {
      const a = (i0 * K + k) * 4, b = (i1 * K + k) * 4, o = MC.out[k];
      const sg = S[a] * S[b] + S[a + 1] * S[b + 1] + S[a + 2] * S[b + 2] + S[a + 3] * S[b + 3] < 0 ? -t : t, r = 1 - t;
      o.set(S[a] * r + S[b] * sg, S[a + 1] * r + S[b + 1] * sg, S[a + 2] * r + S[b + 2] * sg, S[a + 3] * r + S[b + 3] * sg).normalize();
      const c = (j0 * K + k) * 4, d = (j1 * K + k) * 4, dx = D[c] * r + D[d] * t, dy = D[c + 1] * r + D[d + 1] * t, dz = D[c + 2] * r + D[d + 2] * t;
      const sn = Math.hypot(dx, dy, dz); if (sn > 1e-5) { const h = Math.asin(Math.min(1, sn)) * (k < K0 ? u : uL), q = Math.sin(h) / sn; mq.set(dx * q, dy * q, dz * q, Math.cos(h)); o.premultiply(mq); }
    }
    for (let c = 0; c < 3; c++) MC.pos[c] = ((MC.ps[i0 * 3 + c] * (1 - t) + MC.ps[i1 * 3 + c] * t) + u * (MC.dp[j0 * 3 + c] * (1 - t) + MC.dp[j1 * 3 + c] * t)) * MC.leg;
  }
  const mOf = (nm) => MC.out[MC.idx[nm]];
  /** Pone un hueso con la orientación D·referencia (espacio del esqueleto), con peso k. */
  function setW(nm, D, k) { const b = bones[byName[nm]]; parentQ(b, qp); ms.copy(qp).invert().multiply(D).multiply(MC.ref[nm]); if (k > 0.999) b.quaternion.copy(ms); else b.quaternion.slerp(ms, k); }
  const mD = new THREE.Quaternion();
  function runBody(k, still) {       // still (0..1): tronco y cabeza quietos, para los gestos de puntería (el dedo a la sien)
    const pp = bones[iPel].position, P = MC.pos;
    pp.x += (P[0] - pp.x) * k; pp.y += (0.04 + P[1] - pp.y) * k; pp.z += (MC.zN + P[2] - 0.012 - pp.z) * k;
    const pe = mOf('pelvis'), ch = mOf('chest'), hd = mOf('head');
    if (still > 0.001) { rX.setFromAxisAngle(XA, 7 * D2R); ch.slerp(rX, still); rX.setFromAxisAngle(XA, 1.5 * D2R); hd.slerp(rX, still); }
    setW('pelvis', pe, k); setW('spine_01', mD.copy(pe).slerp(ch, 0.35), k); setW('spine_02', mD.copy(pe).slerp(ch, 0.7), k); setW('spine_03', ch, k);
    setW('neck_01', mD.copy(ch).slerp(hd, 0.5), k); setW('Head', hd, k);
    for (const sd of ['l', 'r']) {
      setW('clavicle_' + sd, mD.copy(ch).multiply(mOf('clav_' + sd)), k); if (still > 0.001) toMean([byName['clavicle_' + sd]], still);
      // (las caderas de Lucía son 3 cm más anchas que las de la corredora por lado: las piernas cierran un punto para que pise igual de centrada)
      rY.setFromAxisAngle(YA, (sd === 'l' ? 1 : -1) * MC.close * D2R);
      setW('thigh_' + sd, mD.copy(rY).multiply(mOf('thigh_' + sd)), k); setW('calf_' + sd, mD.copy(rY).multiply(mOf('calf_' + sd)), k); setW('foot_' + sd, mOf('foot_' + sd), k);
    }
  }
  /** La puntera se dobla al despegar: con el metatarso en la banda y el talón arriba, los dedos siguen apoyados. */
  function toes(k) {
    ['l', 'r'].forEach((sd, i) => {
      const L = LEGS[i]; wOf(L.cF, A, qFw); bp.copy(L.ball).applyQuaternion(qFw).add(A);
      va.set(0, 0, 1).applyQuaternion(qn.copy(qFw).multiply(ms.copy(MC.ref['foot_' + sd]).invert())); const pit = Math.atan2(-va.y, va.z);       // + = talón arriba
      const g = (1 - sstep(0.012, 0.075, bp.z)) * clamp(pit, 0, 0.75);
      rX.setFromAxisAngle(XA, -g); mD.copy(rX).multiply(qn); setW('ball_' + sd, mD, k);
    });
  }
  const feet = [[0, 0, 0, 0], [0, 0, 0, 0]];
  const v3 = new THREE.Vector3();
  let tIdle = 0, runState = null, runK = 0, runT = -1;

  /**
   * s = { v (km/h), phase (0..1 zancada), dt, talk (0..1 gesto al hablar), level (0..1 voz), nod (grados), bounce }
   */
  function update(s) {
    const v = s.v;
    // andar o trotar: nadie hace «medio paso, media zancada». Se cambia de golpe (a trotar por encima de 6,6 km/h, a andar
    // por debajo de 6,2) y el fundido dura un cuarto de segundo, lo que tarda un paso.
    if (runState == null) runState = v > 6.4; else if (!runState && v > 6.6) runState = true; else if (runState && v < 6.2) runState = false;
    if (WK && globalThis.__LUCIA_ANDAR !== 0) {                        // las dos capturas van al mismo paso: fundido de medio segundo que arranca y acaba suave
      if (runT < 0) runT = runState ? 1 : 0; else runT = clamp(runT + (runState ? 1 : -1) * (s.dt || 0.016) / 0.55, 0, 1); runK = runT * runT * runT * (runT * (runT * 6 - 15) + 10);
    } else runK += ((runState ? 1 : 0) - runK) * (1 - Math.exp(-(s.dt || 0.016) * 9));
    const w = sstep(0.25, 2.2, v), r1 = runK, r2 = sstep(8.8, 13.2, v);
    const amp = (0.52 + 0.36 * sstep(7.0, 12.5, v)) * (s.vary ?? 1);       // trote suave = zancada corta; se abre al acelerar (s.vary: cada zancada, un pelo distinta)
    const ampT = 0.22 + 0.06 * sstep(8.0, 12.0, v);      // el pecho gira poco (los clips lo retuercen ±40°)
    tIdle += s.dt;
    const wIdle = 1 - w, wWalk = w * (1 - r1), wJog = w * r1 * (1 - r2), wSpr = w * r1 * r2;
    let first = true;
    clips.idle.wNow = wIdle; clips.walk.wNow = wWalk; clips.jog.wNow = wJog; clips.sprint.wNow = wSpr;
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
    // POSTURA DE CORREDORA (v25, `__LUCIA_FINO = 0` vuelve a la de antes): ver posture()
    const FINO = clamp(globalThis.__LUCIA_FINO ?? 1, 0, 1), kf = FINO * (wJog + wSpr);
    mcK = MC && (globalThis.__LUCIA_MOCAP ?? 1) > 0 ? (WK && globalThis.__LUCIA_ANDAR !== 0 ? w : w * r1) : 0;
    if (s.phase < mcPh - 0.5) mcN++; mcPh = s.phase;      // zancada siguiente de la captura
    bones[iPel].position.set(PV[0], PV[1], PV[2] - 0.028 * w * sstep(8.0, 12.0, v) * (1 - FINO));
    // (modelo nuevo) DE PIE: el clip de reposo abre mucho las piernas y separa los brazos con los puños cerrados (de culturista);
    // se cierran unos grados las piernas (los pies siguen planos), los brazos caen más cerca y la mano va suelta
    if (V3 && wIdle > 0.001) {
      const I = Object.assign({ add: 7, arm: 7, up: 0.012 }, globalThis.__LUCIA_IDLE || {}), k = wIdle;
      turn('thigh_l', YA, I.add * k); turn('thigh_r', YA, -I.add * k); turn('foot_l', YA, -I.add * k); turn('foot_r', YA, I.add * k);
      turn('upperarm_l', YA, I.arm * k); turn('upperarm_r', YA, -I.arm * k);
      bones[iPel].position.z += I.up * k;
      for (const f of FQ) bones[f.i].quaternion.slerp(f.q, k);
    }
    // postura de cinta: las carreras de la biblioteca van muy echadas hacia delante (de videojuego); aquí se endereza
    // el tronco y la cabeza vuelve a mirar al frente. s.upright = cuánto (1 = del todo)
    const back = (1 - FINO) * (s.upright ?? 1) * (15 * wJog + 5 * wSpr);          // en el tramo rápido se echa algo más adelante
    // … y van «sentadas» (cadera atrás, tronco adelante): la pelvis se endereza unos grados; los pies los recoloca el anclaje
    const tilt = (1 - FINO) * (globalThis.__LUCIA_TILT ?? 1) * (s.upright ?? 1) * (4 * wJog + 9 * wSpr);
    if (tilt > 0.01) turn('pelvis', XA, -tilt);
    if (back > 0.01 || tilt > 0.01) { turn('spine_01', XA, -back * 0.55); turn('spine_02', XA, -back * 0.45); turn('neck_01', XA, back * 0.55 + tilt * 0.55); }
    if (kf > 0.001 && mcK < 0.999) posture(kf, wJog, wSpr);
    if (mcK > 0.001) { runPose(mcN, s.phase, v, r1); runBody(mcK, gw > 0.001 && g.kind === 'cabeza' ? gw : 0); }
    const fi = FC && s.final && s.final.k > 0.001 ? s.final : null;
    if (fi) { finalAt(fi.t); finalBody(fi.k, fi.k * sstep(0.75, 1, wIdle)); }
    if (Math.abs(s.slope || 0) > 0.05) slopeFit(s.slope);
    // brazos de corredora: los codos más pegados al cuerpo que en la animación (que los abre mucho)
    if (PROC) {
      // con un gesto en marcha, ese brazo deja de bracear para que el gesto se lea
      // (un gesto de un brazo lo lleva a su pose de reposo; uno de los dos brazos solo acorta el braceo, sin sacarlos de sitio)
      const gr = gw > 0.001 && RIGHT.has(g.kind) ? gw * 0.85 : 0, calm = gw > 0.001 && BOTH.has(g.kind) ? gw * 0.55 : 0;
      const lf = s.lift || 0;
      const ch = s.cheer, cw = ch ? ch.w : 0;
      // (celebración) el hombro sube ANTES de colocar el brazo: como en una persona, de los ~155° que sube el brazo un
      // tercio lo pone la cintura escapular (clavícula y omóplato) y el resto la articulación; así el brazo gira menos
      // respecto al hombro y la axila no se retuerce
      if (cw > 0.001) { const e = (globalThis.__LUCIA_SHK ?? 1) * ch.sh * cw; turn('clavicle_l', YA, -e); turn('clavicle_r', YA, e); turn('clavicle_l', ZA, -0.35 * e); turn('clavicle_r', ZA, 0.35 * e); }
      arms({ k: Math.max(w, lf, cw), cheer: ch, slope: s.slope || 0, phase: s.phase, v, run: r1, gl: 0, gr: Math.max(gr, s.raise || 0), calm, lift: lf, liftAng: s.liftAng, liftFlex: s.liftFlex, liftOpen: s.liftOpen, drop: s.drop || 0, time: s.time || 0 });
      if (s.drop > 0.01) { fingers('l', 31, s.drop); fingers('r', 31, s.drop); }
      if (cw > 0.001) {      // el cuerpo acompaña: saca pecho, suben los hombros, puños cerrados, un punto de balanceo
        turn('spine_03', XA, -0.5 * ch.arch); turn('spine_02', XA, -0.3 * ch.arch); turn('spine_01', XA, -0.2 * ch.arch); turn('spine_02', YA, ch.sway);
        fingers('l', ch.fl || 0, cw); fingers('r', ch.fr || 0, cw);      // dedos: 0 = puño; bits = dedos estirados (31 = mano abierta)
      }
      if (fi) { finalArms(fi.k); handTo('l', 'soft', fi.k); handTo('r', 'soft', fi.k); handTo('r', 'open', fi.k * (fi.open || 0)); }
      if (lf > 0.001) { turn('spine_03', XA, -6 * lf); turn('spine_02', XA, -3 * lf); turn('clavicle_l', YA, -7 * lf); turn('clavicle_r', YA, 7 * lf); }
    } else {
      const tuck = (s.tuck ?? 1) * (11 * wJog + 9 * wSpr + 3 * wWalk);
      if (tuck > 0.01) { turn('upperarm_l', YA, tuck); turn('upperarm_r', YA, -tuck); }
    }
    // cuenta atrás: el brazo derecho sube con el puño a la altura de la cara
    if (s.raise > 0.001) { turn('upperarm_r', XA, -52 * s.raise); turn('upperarm_r', YA, 34 * s.raise); turn('lowerarm_r', XA, -30 * s.raise); }
    // tu avatar: con el esfuerzo (tus pulsaciones) respira más hondo y más rápido, sube los hombros y carga la cabeza
    const ef = s.effort || 0;
    const gd = s.guide || 0;
    if (ef > 0.001 || w < 0.99 || gd > 0.001) {
      // con la guía de respiración manda su ciclo (s.lung 0..1) y el pecho se abre más, para que se lea corriendo
      const br0 = 0.5 + 0.5 * Math.sin((s.breath || 0) * Math.PI * 2), br = br0 + ((s.lung || 0) - br0) * gd;
      const k = (0.8 + 3.6 * ef) * (1 - gd) + (3.6 + 2.4 * ef) * gd;
      turn('spine_03', XA, -k * br); turn('clavicle_l', YA, -k * 0.9 * br); turn('clavicle_r', YA, k * 0.9 * br);
      if (gd > 0.001) turn('spine_02', XA, -0.35 * k * br * gd);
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
    if (gw > 0.001) gesture(g.kind, gw, g.t || 0, g.n || 0, kf);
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
      const ps = ponySwing;                               // las coletas de prueba culebrean menos (0 = pieza rígida)
      turn('pony_01', XA, (ps < 1 ? 3 : 5) + (ps < 1 ? 7 : 12) * run + 5 * run * Math.cos(a2 * 2 * (s.phase - 0.08)));
      turn('pony_01', YA, 13 * ps * run * Math.sin(a2 * (s.phase - 0.10)));
      turn('pony_02', XA, 6 * run + 7 * run * Math.cos(a2 * 2 * (s.phase - 0.20)));
      turn('pony_02', YA, 17 * ps * run * Math.sin(a2 * (s.phase - 0.24)));
    }
    if ((globalThis.__LUCIA_FEET ?? 1) > 0) plantFeet(s, FINO);
    if (kf > 0.001 && mcK <= 0.5) soles();
    if (mcK > 0.001) toes(mcK);
  }
  const RIGHT = new Set(['sube', 'baja', 'animo', 'bien', 'agua', 'hola', 'dedos', 'pulgar', 'cabeza']), BOTH = new Set(['pecho', 'calma', 'brazos']);
  // dedos de cada mano: pulgar, índice, corazón, anular, meñique (cada uno con sus falanges)
  const HAND = {};
  for (const sd of ['l', 'r']) HAND[sd] = ['thumb', 'index', 'middle', 'ring', 'pinky'].map((f) => ['01', '02', '03'].map((k) => byName[`${f}_${k}_${sd}`]).filter((i) => i != null));
  /** Pone la mano: bits = qué dedos van estirados (1 pulgar, 2 índice, 4 corazón, 8 anular, 16 meñique); el resto, en puño. */
  function fingers(sd, bits, wgt) {
    if (wgt <= 0.001) return;
    const fist = HP.fist || clips.jog.mean, open = HP.open || restQ;
    HAND[sd].forEach((list, f) => {
      const src = bits & (1 << f) ? open : fist;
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
  const HEAD_G0 = [-49, 34, 21, -58, 8, -27], HEAD_G1 = head.hands ? [-41, 37.5, 11.5, -58.5, 3, -18] : [-39, 42, 11.5, -57.5, 8, -17];      // (con las manos nuevas, la punta del índice cae en el mismo sitio)
  function gesture(kind, w, t, n, fino = 0) {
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
        { const q = globalThis.__LUCIA_HEADG || (fino > 0.5 ? HEAD_G1 : HEAD_G0);      // (v25: con la postura nueva la cabeza va más atrás y más alta: ángulos buscados de nuevo)
          turn('upperarm_r', XA, q[0] * w); turn('upperarm_r', YA, q[1] * w); turn('upperarm_r', ZA, q[2] * w);
          turn('lowerarm_r', XA, q[3] * w); turn('lowerarm_r', YA, q[4] * w); turn('lowerarm_r', ZA, q[5] * w); fingers('r', 2, w); }
        break;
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
      cH: new THREE.Vector3(), cA: new THREE.Vector3(), cQ: new THREE.Quaternion(),
    };
  });
  const H = new THREE.Vector3(), K = new THREE.Vector3(), A = new THREE.Vector3(), T = new THREE.Vector3(), hp = new THREE.Vector3(), bp = new THREE.Vector3();
  const qT = new THREE.Quaternion(), qC = new THREE.Quaternion(), qFw = new THREE.Quaternion(), qPp = new THREE.Quaternion(), qr = new THREE.Quaternion(), qn = new THREE.Quaternion();
  const va = new THREE.Vector3(), vb = new THREE.Vector3(), vn = new THREE.Vector3(), vt = new THREE.Vector3();
  const EPS_ON = 0.034, EPS_OFF = 0.058;
  let pelDrop = 0;
  /**
   * Pies en la banda con la carrera CAPTURADA: el movimiento ya pisa casi bien (a 1–2 cm), así que solo se acompaña, sin
   * escalones: mientras apoya, el punto de contacto (del talón al metatarso, según rueda) va a la velocidad de la cinta y a
   * su altura; al despegar, la corrección se deshace poco a poco. Cerca de la pierna estirada, tope suave (la rodilla no salta).
   */
  function plantRun(s) {
    const dt = Math.min(0.05, Math.max(0.001, s.dt || 0.016)), vms = Math.max(0, s.v || 0) / 3.6;
    for (const L of LEGS) {
      wOf(L.cT, H, qT); wOf(L.cF, A, qFw); hp.copy(L.heel).applyQuaternion(qFw).add(A); bp.copy(L.ball).applyQuaternion(qFw).add(A);
      if (!L.hp0) { L.hp0 = hp.clone(); L.bp0 = bp.clone(); L.c = 0; L.seen = false; }
      const low = Math.min(hp.z, bp.z), wb = sstep(-0.025, 0.025, hp.z - bp.z), first = !L.seen; L.seen = true;
      const vx = first ? 0 : mix(hp.x - L.hp0.x, bp.x - L.bp0.x, wb), vy = first ? vms * dt : mix(hp.y - L.hp0.y, bp.y - L.bp0.y, wb); L.hp0.copy(hp); L.bp0.copy(bp);
      if (!L.on) { if (low < 0.020 && vy > 0.25 * vms * dt) L.on = true; } else if (low > 0.036 || vy < 0) L.on = false;
      L.c += ((L.on ? 1 : 0) - L.c) * (1 - Math.exp(-dt / 0.022));
      L.off.x = (L.off.x - vx * L.c) * (1 - (1 - L.c) * (1 - Math.exp(-dt / 0.07))); L.off.y = (L.off.y + (vms * dt - vy) * L.c) * (1 - (1 - L.c) * (1 - Math.exp(-dt / 0.07)));
      L.off.x = clamp(L.off.x, -0.06, 0.06); L.off.y = clamp(L.off.y, -0.14, 0.14); L.off.z = low < 0 ? -low : -low * L.c;
      T.copy(A).add(L.off); vt.copy(T).sub(H);
      const d = vt.length(), full = L.L1 + L.L2, a = full * 0.984, m = full * 0.9985; if (d > a) { vt.multiplyScalar((a + (m - a) * (1 - Math.exp(-(d - a) / (m - a)))) / d); T.copy(H).add(vt); }
      solveLeg(L, T, qFw); L.pt = 1; L.t = 0; L.lock.copy(bp).add(L.off); L.lock.z = 0; L.yPrev = bp.y;
    }
    pelDrop *= Math.exp(-dt * 12);
  }
  /** De pie en el final: los pies se quedan clavados donde se paró y la cadera se mece encima. */
  function plantStand(s) {
    const full = LEGS[0].L1 + LEGS[0].L2;
    for (const L of LEGS) {
      wOf(L.cT, H, qT); wOf(L.cF, A, qFw); hp.copy(L.heel).applyQuaternion(qFw).add(A); bp.copy(L.ball).applyQuaternion(qFw).add(A);
      if (!L.st) L.st = { x: A.x + L.off.x, y: A.y + L.off.y, z: L.off.z };
      L.st.z += (-Math.min(hp.z, bp.z) - L.st.z) * (1 - Math.exp(-(s.dt || 0.016) * 12));
      L.off.set(L.st.x - A.x, L.st.y - A.y, L.st.z); T.copy(A).add(L.off); vt.copy(T).sub(H);
      const d = vt.length(), a = full * 0.984, m = full * 0.9985; if (d > a) { vt.multiplyScalar((a + (m - a) * (1 - Math.exp(-(d - a) / (m - a)))) / d); T.copy(H).add(vt); }
      solveLeg(L, T, qFw); L.hp0 = null;
    }
  }
  function plantFeet(s, fino = 0) {
    const still = s.final && s.final.k > 0.001 && s.v < 0.25;
    if (still) { plantStand(s); return; }
    for (const L of LEGS) L.st = null;
    if (mcK > 0.5 || (MC && (globalThis.__LUCIA_PW ?? 1))) { plantRun(s); return; }
    for (const L of LEGS) L.seen = false;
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
      // (v25) si la pierna no llega con la punta anclada, lo que sube es el talón —como al despegar—, no baja la cadera
      if (fino > 0 && L.on && L.pt === 1 && d > max) {
        for (let it = 0; it < 9 && d > max; it++) {
          qr.setFromAxisAngle(XA, 0.06 * fino); T.sub(L.lock).applyQuaternion(qr).add(L.lock); qFw.premultiply(qr);
          vt.copy(T).sub(H); d = vt.length();
        }
      }
      if (d > max) { if (L.on) need = Math.max(need, d - max); if (d > max * 1.03) L.on = false; vt.multiplyScalar(max / d); T.copy(H).add(vt); d = max; }
      if (L.off.lengthSq() < 1e-8 && !(fino > 0 && L.on)) continue;
      solveLeg(L, T, qFw);
    }
    pelDrop += (Math.min(0.06, need * 1.6) - pelDrop) * (1 - Math.exp(-dt * (need > pelDrop ? 30 : 6)));
  }

  /** Resuelve una pierna: el tobillo va a T (espacio del esqueleto) y el pie queda con la orientación qFoot (del mundo). */
  function solveLeg(L, Tg, qFoot) {
    wOf(L.cT, H, qT); wOf(L.cC, K, qC); wOf(L.cF, A, qC);
    vt.copy(Tg).sub(H); const d = Math.min(vt.length(), (L.L1 + L.L2) * 0.997);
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
    va.copy(A).sub(H).normalize(); vb.copy(Tg).sub(H).normalize();
    qr.setFromUnitVectors(va, vb);
    wOf(L.cP, vt, qPp);
    qn.copy(qPp).invert().multiply(qr).multiply(qPp).multiply(L.thigh.quaternion); L.thigh.quaternion.copy(qn);
    // 3) el pie conserva su orientación (la del clip: talón, planta, punta)
    wOf(L.cC, vt, qC);
    L.foot.quaternion.copy(qC).invert().multiply(qFoot);
  }

  // ── POSTURA DE CORREDORA (v25, 5 dic 2026). Nacho: «cuando sale de perfil va agachada». Medido (herramientas/
  //    medir-postura.js): con los clips de la biblioteca la rodilla va doblada 55–72° durante TODO el apoyo (una corredora:
  //    ~20° al pisar, ~40° a medio apoyo, ~20° al despegar), pisa de puntillas, el muslo no pasa nunca por detrás de la
  //    cadera y a ritmo rápido el tronco cae 24° y la cabeza se adelanta 22 cm. Aquí, sobre la pose del clip:
  //      1. la cadera sube hasta donde la pierna de apoyo queda casi estirada, y sube y baja menos;
  //      2. pelvis, pecho y cabeza se llevan a su inclinación de corredora (pocos grados, algo más al esprintar);
  //      3. cada pierna se resuelve de nuevo (cadera–rodilla–tobillo) hacia el tobillo del clip: el pie apoya la planta
  //         en vez de ir de puntillas, y el talón sube solo al final del apoyo. Las dos piernas pasan por las mismas
  //         cuentas y el plano de la rodilla es el del clip: ninguna «se va».
  const RESTW = {};
  for (const nm of ['pelvis', 'spine_03', 'Head']) { const q = new THREE.Quaternion(); fkOf(restQ, 0, byName[nm], q, null); RESTW[nm] = q.invert(); }
  function pitchOf(nm) {            // grados que el hueso cae hacia delante respecto a su reposo
    const b = bones[byName[nm]]; parentQ(b, qp);
    qa.copy(qp).multiply(b.quaternion).multiply(RESTW[nm]); va.set(0, 0, 1).applyQuaternion(qa);
    return Math.atan2(-va.y, va.z) * 180 / Math.PI;
  }
  const Tg = new THREE.Vector3(), qFg = new THREE.Quaternion();
  const FINE = Object.assign({ zLow: 0.884, osc: 0.62, reach: 0.85, pel: [3, 6], chest: [6, 11], head: [1, 3], neck: 0.3, flat: [0.7, 0.4], shift: [0.02, 0.03], stride: [1, 0.86], track: 0.92, sym: 1 }, globalThis.__LUCIA_FINE || {});
  const dbg = {};
  function posture(kf, wJ, wS) {
    const fast = wS / Math.max(1e-4, wJ + wS), F = Object.assign(FINE, globalThis.__LUCIA_FINE || {});      // 0 = trote … 1 = sprint
    // a) las piernas tal como las deja el clip
    for (const L of LEGS) { wOf(L.cT, H, qT); wOf(L.cF, A, qFw); L.cH.copy(H); L.cA.copy(A); L.cQ.copy(qFw); }
    // b) cadera alta: a medio apoyo, a la altura que deja la rodilla a unos 40°; el vaivén, recortado
    const pp = bones[iPel].position;
    pp.z += (F.zLow + F.osc * (PV[2] - PZmin) - pp.z) * kf;
    // c) tronco: pelvis, pecho y cabeza a su inclinación
    let e = (pitchOf('pelvis') - mix(F.pel[0], F.pel[1], fast)) * kf; dbg.pel = e; turn('pelvis', XA, -e);
    e = (pitchOf('spine_03') - mix(F.chest[0], F.chest[1], fast)) * kf / 3; dbg.chest = e * 3; turn('spine_01', XA, -e); turn('spine_02', XA, -e); turn('spine_03', XA, -e);
    e = (pitchOf('Head') - mix(F.head[0], F.head[1], fast)) * kf; dbg.head = e; turn('neck_01', XA, -e * F.neck); turn('Head', XA, -e * (1 - F.neck));
    // d) piernas
    { let a0 = 0, a1 = 0; for (const k in clips) { const c = clips[k], wg = c.wNow || 0; a0 += wg * c.peak[0]; a1 += wg * c.peak[1]; }
      const mid = (a0 + a1) / 2; LEGS[0].kz = a0 > 0.17 ? (mid - 0.16) / (a0 - 0.16) : 1; LEGS[1].kz = a1 > 0.17 ? (mid - 0.16) / (a1 - 0.16) : 1; }
    const px = pp.x, flat = mix(F.flat[0], F.flat[1], fast), shift = mix(F.shift[0], F.shift[1], fast);
    for (const L of LEGS) {
      wOf(L.cT, H, qT);
      hp.copy(L.heel).applyQuaternion(L.cQ).add(L.cA); bp.copy(L.ball).applyQuaternion(L.cQ).add(L.cA);
      // el pie de apoyo, de puntillas en el clip, baja el talón (menos cuanto más atrás va: al despegar sí sube)
      const g = 1 - sstep(0.04, 0.13, bp.z), late = sstep(0.04, 0.26, bp.y - L.cH.y);      // (en los clips recortados el pie de apoyo llega a flotar 4–6 cm: cuenta como apoyo)
      const th = Math.max(0, Math.atan2(hp.z - bp.z, Math.max(0.02, Math.abs(hp.y - bp.y))));
      qr.setFromAxisAngle(XA, -th * g * (1 - late) * flat); qFg.copy(qr).multiply(L.cQ);
      Tg.copy(L.cA).sub(bp).applyQuaternion(qr).add(bp);
      // el tobillo, respecto a la cadera nueva: misma zancada, un poco más atrás (la cadera encima del apoyo, no detrás)
      const dy = Tg.y - L.cH.y;                                                          // (−) delante de la cadera · (+) detrás
      Tg.x = px + (Tg.x - px) * F.track; Tg.y = H.y + dy * (dy < 0 ? F.reach : mix(F.stride[0], F.stride[1], fast)) + shift;
      hp.copy(L.heel).applyQuaternion(qFg).add(Tg); bp.copy(L.ball).applyQuaternion(qFg).add(Tg);
      // las dos piernas, iguales: en el clip de sprint el talón izquierdo sube 12 cm más que el derecho al recogerse
      if (Tg.z > 0.16) Tg.z = 0.16 + (Tg.z - 0.16) * (1 + (L.kz - 1) * F.sym);
      const low = Math.min(hp.z, bp.z); if (low < 0) Tg.z -= low;                       // la suela, nunca bajo la banda
      if (kf < 0.999) { wOf(L.cF, A, qn); Tg.sub(A).multiplyScalar(kf).add(A); qFg.copy(qn.slerp(qFg, kf)); }
      solveLeg(L, Tg, qFg);
    }
  }
  /**
   * CUESTA (v29). El esqueleto entero va inclinado con la banda (la escena gira a Lucía con la cinta): los pies pisan
   * igual que en llano. Aquí el cuerpo vuelve a la vertical, como quien sube una cuesta: pelvis y tronco se echan
   * adelante lo que sube la banda y un poco más (se corre inclinado desde los tobillos), la cadera se adelanta para
   * quedar encima del apoyo, la cabeza sigue mirando al frente y las piernas se resuelven de nuevo hacia donde ya pisaban.
   * deg = ángulo de la banda en grados.
   */
  function slopeFit(deg) {
    for (const L of LEGS) { if (!L.sA) { L.sA = new THREE.Vector3(); L.sQ = new THREE.Quaternion(); } wOf(L.cF, A, qFw); L.sA.copy(A); L.sQ.copy(qFw); }
    const lean = 0.40 * deg;
    turn('pelvis', XA, 0.85 * deg);
    turn('spine_01', XA, (0.15 * deg + lean) / 3); turn('spine_02', XA, (0.15 * deg + lean) / 3); turn('spine_03', XA, (0.15 * deg + lean) / 3);
    turn('neck_01', XA, -0.5 * lean); turn('Head', XA, -0.3 * lean);
    bones[iPel].position.y -= 0.9 * Math.tan(deg * D2R) * 0.8;
    for (const L of LEGS) solveLeg(L, L.sA, L.sQ);
  }
  /** Último repaso: ninguna suela bajo la banda (z = 0). */
  function soles() {
    for (const L of LEGS) {
      wOf(L.cF, A, qFw);
      hp.copy(L.heel).applyQuaternion(qFw).add(A); bp.copy(L.ball).applyQuaternion(qFw).add(A);
      const low = Math.min(hp.z, bp.z);
      if (low < -0.002) { Tg.copy(A); Tg.z -= low; qFg.copy(qFw); solveLeg(L, Tg, qFg); }
    }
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
  /** Segmentos del cuerpo (en el MUNDO) para su sombra bajo la luz principal: espinillas, muslos, tronco y cabeza. */
  const SEG = [['foot_l', 'calf_l', 0.050], ['foot_r', 'calf_r', 0.050], ['calf_l', 'thigh_l', 0.068], ['calf_r', 'thigh_r', 0.068],
    ['pelvis', 'neck_01', 0.135], ['Head', 'Head', 0.115],
    ['upperarm_l', 'lowerarm_l', 0.046], ['upperarm_r', 'lowerarm_r', 0.046], ['lowerarm_l', 'middle_01_l', 0.040], ['lowerarm_r', 'middle_01_r', 0.040]]
    .map(([a, b, r]) => ({ a: bones[byName[a]], b: bones[byName[b]], r, pa: new THREE.Vector3(), pb: new THREE.Vector3(), head: a === 'Head' }));
  function segments() {
    mesh.updateMatrixWorld(true);
    for (const g of SEG) { g.pa.setFromMatrixPosition(g.a.matrixWorld); g.pb.setFromMatrixPosition(g.b.matrixWorld); if (g.head) { g.pa.y += 0.10; g.pb.y += 0.10; } }
    for (let i = 0; i < NCAP; i++) { U.uCapA.value[i].copy(SEG[i].pa); U.uCapB.value[i].copy(SEG[i].pb); U.uCapR.value[i] = SEG[i].r; }      // las mismas, para la sombra propia
    U.uSelf.value = clamp(globalThis.__LUCIA_SELF ?? (V3 ? 0.5 : 1), 0, 1) * (1 - 0.4 * Math.min(1, U.uSun?.value || 0));   // modelo 6: sombra propia a la mitad (el brazal se quedaba gris al ir atrás)
    U.uMat.value = clamp(globalThis.__LUCIA_MAT ?? 1, 0, 1); { const sb = globalThis.__LUCIA_SB; if (sb) U.uSB.value.set(sb[0], sb[1], sb[2]); }
    return SEG;
  }
  const hfQ = new THREE.Quaternion(), hfM = new THREE.Matrix4();
  /** Hacia dónde apunta la cara (mundo), con la postura del último fotograma. */
  const headFwd = (out) => { hfM.extractRotation(bones[byName.Head].matrixWorld); hfQ.setFromRotationMatrix(hfM).multiply(RESTW.Head); return out.set(0, -1, 0).applyQuaternion(hfQ); };
  return { mesh, headFwd, walkCap: !!WK, update, feetIn, segments, smear, head, clips, bones, byName, dbg, get runK() { return runK; } };
}
