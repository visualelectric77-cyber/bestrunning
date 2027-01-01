// RITMUP · mundo «Lucía» · la SALA. Geometría estática con la luz horneada en Blender (tools/lucia-lab/bake.py) en dos
// grupos por vértice: R = luz blanca, G = luz de zona (se tiñe aquí con el color del tramo). Una sola llamada de dibujo.
// Vivo: el color de la zona, las marcas de la banda (pasan a la velocidad real), la sombra de contacto de cada pie y los
// reflejos de las hojas de luz en el suelo pulido (analíticos: sin mapas de reflexión ni pasadas extra).
import { createNave, fanUniforms, FANGL } from './nave.js';
const NBL = 17;      // hojas + pantallas laterales que se reflejan en el suelo
const NSEG = 6;      // segmentos del cuerpo que dan sombra bajo la luz principal
const NLS = 10;      // cápsulas del cuerpo que dan sombra bajo el FOCO (piernas, tronco, cabeza y brazos)
const NPIL = 5;      // parejas de pilares entre la cinta y la pared del foco
const AIRANI = (globalThis.__LUCIA_AIRANI ?? 1) ? 1 : 0;      // v42: cada tramo integra la rejilla A LO LARGO de lo que cruza (filtro anisótropo de la tarjeta): haces limpios sin grano
const NAIR = Math.max(1, Math.min(16, Math.round(globalThis.__LUCIA_AIRN ?? (AIRANI ? 6 : 10))));      // tramos de niebla por píxel
const NTAP = Math.max(1, Math.min(4, Math.round(globalThis.__LUCIA_AIRTAP ?? 2)));        // … y lecturas de la rejilla del foco en cada tramo

// ── v40 · EL FOCO DE VERDAD (Nacho, 6 dic: «la luz no está en medio del pasillo de la sala, no es real ni físicamente posible»).
// Una LÁMPARA con sitio: colgada de la pared del fondo (la sala se acorta: pared a 13 m), en el eje del pasillo. TODO sale de
// ese punto y de ningún otro: la luz sobre suelo, pilares y muros (cae con el cuadrado de la distancia), las sombras de los
// pilares, de la cinta y de Lucía (proyección desde el punto, con penumbra según el tamaño de la lente), el reflejo en el suelo
// y la NIEBLA: cada píxel suma la luz que el aire dispersa entre la cámara y lo que se ve (integral exacta de una luz puntual
// en niebla uniforme, con muestras repartidas por ángulo para las sombras y los haces). Nada mira a la cámara ni sigue a Lucía.
const LAMPGL = /* glsl */ `
uniform vec3 uLamp, uLampAx, uLampUp;   // el foco en los ejes de la sala: dónde está, hacia dónde apunta y su «arriba»
uniform float uLampR, uAirK, uAirT;     // radio de la lente · cuánta niebla hay · su deriva (la bruma no es pareja: pasa despacio por los haces)
uniform float uLampTop;                 // v43 · 1 = el foco cuelga del TECHO, detrás de Lucía, y cae en cono estrecho (0 = el de la pared del fondo)
uniform float uLampE;                   // lo duro que es el borde del haz (4 = se pierde suave; 12 = cañón de borde limpio)
uniform float uLampC;                   // medio ángulo del haz (tangente): 0,62 = baña el pasillo; 0,3 = un cañón
uniform vec2 uLampF;                    // caída con la distancia: un foco con lente concentra el haz (su vértice queda detrás de la lámpara)
float lampFall(float d) { float k = uLampF.x / (d + uLampF.y); return k * k; }      // 1 a la distancia de Lucía
uniform sampler2D uGobo;                // la rejilla de la lente: reparte la luz en haces (fijos en la sala)
uniform vec4 uPil[NPIL];                // cada pareja de pilares vista desde el foco: u mínima, u máxima, y mínima, |x| máxima
uniform vec3 uLsA[NLS]; uniform vec3 uLsB[NLS]; uniform float uLsR[NLS];      // el cuerpo visto desde el foco: (u, w, distancia) de cada extremo
uniform vec4 uLsBox; uniform float uLsD;                                      // la caja que lo encierra (u, w) y lo más cerca del foco que llega
vec3 lampCol() { return mix(uZoneA, vec3(1.0), 0.28) * uSun; }      // la luz lleva el color del tramo; donde quema (la lente, su resplandor) se ve blanca
float lampCone(vec3 d, out vec2 q, out float r) {      // el cono del foco y dónde cae esa dirección en su rejilla
  float c = dot(d, uLampAx); q = vec2(0.0); r = 9.0; if (c < 0.25) return 0.0;
  q = vec2(d.x, dot(d, uLampUp)) / c; r = length(q);
  return smoothstep(0.25, 0.50, c) / (1.0 + pow(r / uLampC, uLampE));
}
vec2 lampQ(vec3 p) { vec3 d = p - uLamp; float c = dot(d, uLampAx); return c > 0.02 ? vec2(d.x, dot(d, uLampUp)) / c : vec2(9.0); }      // dónde cae un punto de la sala en la rejilla
float lampField(vec3 d, float lod) {   // cuánta luz sale del foco en la dirección d (unitaria), EN EL AIRE: la rejilla la reparte en pinceles
  vec2 q; float r, cone = lampCone(d, q, r); if (cone <= 0.0) return 0.0;
  float g = textureLod(uGobo, q * 1.25 + vec2(0.37, 0.61), lod).r;       // desde cualquier lado se ven como rayos que salen del foco
  return cone * mix(1.0, 0.04 + 3.0 * g, max(smoothstep(0.03, 0.085, r), uLampTop));     // el centro (ella), limpio
}
float lampSurf(vec3 d) {               // … y SOBRE LAS COSAS: la misma rejilla desenfocada (una luz moteada suave, no un dibujo)
  vec2 q; float r, cone = lampCone(d, q, r); if (cone <= 0.0) return 0.0;
  float g = textureLod(uGobo, q * 1.25 + vec2(0.37, 0.61), 4.6).r;
  return cone * mix(1.0, 0.50 + 1.35 * g, smoothstep(0.035, 0.10, r));
}
float pillarVis(vec3 P) {
  float ax = abs(P.x), dy = uLamp.y - P.y; if (uLampTop > 0.5 || ax < 1.5 || dy < 0.35) return 1.0;
  float u = ax / dy, lit = 1.0;
  for (int k = 0; k < NPIL; k++) { vec4 p = uPil[k];
    if (u < p.x - 0.05 || u > p.y + 0.05) continue;
    float beyond = max(smoothstep(-0.01, 0.01, p.z - P.y), smoothstep(-0.01, 0.01, ax - p.w));
    float pen = 0.003 + uLampR * 0.5 * max(0.0, 1.0 / (uLamp.y - p.z) - 1.0 / dy);
    lit *= 1.0 - beyond * smoothstep(p.x - pen, p.x + pen, u) * (1.0 - smoothstep(p.y - pen, p.y + pen, u)); }
  return lit;
}
float bodyVis(vec3 P) {
  float dy = uLamp.y - P.y; if (dy < uLsD) return 1.0;
  vec2 q = vec2(P.x - uLamp.x, P.z - uLamp.z) / dy;
  if (q.x < uLsBox.x || q.x > uLsBox.y || q.y < uLsBox.z || q.y > uLsBox.w) return 1.0;
  float lit = 1.0;
  for (int i = 0; i < NLS; i++) {
    vec3 a = uLsA[i], b = uLsB[i];
    vec2 pa = q - a.xy, ba = b.xy - a.xy;
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-9), 0.0, 1.0);
    float ds = mix(a.z, b.z, h), d = length(pa - ba * h) * ds, gap = dy - ds;      // metros a la altura de quien da la sombra · cuánto por detrás
    float pen = 0.006 + uLampR * max(gap, 0.0) / ds, r = uLsR[i];
    lit *= 1.0 - (1.0 - smoothstep(r - pen, r + pen, d)) * smoothstep(-0.02, 0.06, gap);
  }
  return lit;
}
float lampVis(vec3 P) { return pillarVis(P) * bodyVis(P); }
float boxVis(vec3 P) {                 // la sombra del cuerpo de la cinta sobre el suelo y la tarima
  if (P.z > 0.12 || abs(P.x) > 1.3 || P.y > 1.4 || P.y < -2.8) return 1.0;
  vec3 d = uLamp - P + vec3(1e-4), t0 = (vec3(-0.55, -1.06, -0.10) - P) / d, t1 = (vec3(0.55, 1.36, 0.185) - P) / d;
  vec3 a = min(t0, t1), b = max(t0, t1); float tn = max(max(a.x, a.y), max(a.z, 0.0)), tf = min(min(b.x, b.y), b.z);
  return 1.0 - smoothstep(0.0, 0.004, tf - tn);
}
uniform sampler2D uBN; uniform vec4 uBNo; uniform float uAniW; uniform int uAirN;      // v41: el grano de la niebla es ruido azul que cambia cada fotograma (grano de cine), no una trama fija
float airlight(vec3 O, vec3 P) {       // luz que el aire manda a la cámara entre O (la cámara) y P (lo que se ve)
  vec3 v = P - O; float T = length(v); vec3 dir = v / T;
  vec3 ol = uLamp - O; float tc = dot(ol, dir), hp = sqrt(max(dot(ol, ol) - tc * tc, 0.0)) + uLampF.y;
  float ta = atan(-tc / hp), dth = (atan((T - tc) / hp) - ta) / float(uAirN), j = 0.5 + (texture2D(uBN, (gl_FragCoord.xy + uBNo.xy) / 64.0).r - 0.5) * uBNo.z, acc = 0.0;
  bool side = uLampTop < 0.5 && max(abs(O.x), abs(P.x)) > 1.5;       // solo entonces cuentan los pilares
  float sa = 0.0, sb = T;
  if (uLampTop > 0.5) {      // v43 · cañón del techo: el rayo solo cuenta DENTRO del cono (se corta con él, exacto): los tramos se reparten ahí y el borde sale limpio
    float kc = uLampC * 1.5, c2 = 1.0 / (1.0 + kc * kc);
    vec3 co = O - uLamp; float da = dot(dir, uLampAx), ca = dot(co, uLampAx);
    float qa = da * da - c2, qb = da * ca - c2 * dot(dir, co), qc = ca * ca - c2 * dot(co, co), disc = qb * qb - qa * qc;
    qa = abs(qa) < 1e-6 ? (qa < 0.0 ? -1e-6 : 1e-6) : qa;
    if (disc <= 0.0) { if (!(qa > 0.0 && ca > 0.0)) return 0.0; }
    else { float qq = -(qb + (qb < 0.0 ? -1.0 : 1.0) * sqrt(disc)), r1 = qq / qa, r2 = abs(qq) > 1e-9 ? qc / qq : r1; if (r1 > r2) { float t = r1; r1 = r2; r2 = t; }      // (la forma estable: sin restas que se anulen cuando el rayo va casi paralelo al borde del cono)
      if (qa < 0.0) { if (ca + da * 0.5 * (r1 + r2) <= 0.0) return 0.0; sa = max(r1, 0.0); sb = min(r2, T); }
      else if (ca + da * (r2 + 1.0) > 0.0) sa = max(r2, 0.0);
      else if (ca + da * (r1 - 1.0) > 0.0) sb = min(r1, T);
      else return 0.0;
      if (sb <= sa) return 0.0; }
  }
  float A = uLamp.y - O.y, s0 = sa, u0 = O.x / max(A, 0.05); vec2 q0 = lampQ(O + dir * sa);
  for (int i = 0; i < NAIR; i++) { if (i >= uAirN) break;              // tramos más cortos donde el rayo pasa cerca del foco (uAirN ≤ NAIR: el modo ligero usa menos)
    float s1 = uLampTop > 0.5 ? mix(sa, sb, float(i + 1) / float(uAirN)) : i == uAirN - 1 ? T : tc + hp * tan(ta + dth * float(i + 1)), u1 = (O.x + dir.x * s1) / max(A - dir.y * s1, 0.05);
    vec3 lx = O + dir * mix(s0, s1, j) - uLamp; float d = max(length(lx), 1e-3); vec3 ld = lx / d;
    // v41: cada tramo toma la rejilla YA PROMEDIADA sobre lo que el tramo cruza de ella (antes, un punto al azar: grano y trama).
    // De frente el rayo de la cámara va a lo largo de los pinceles (se ven nítidos); de lado los cruza (se funden, como en el aire de verdad).
    vec2 q1 = lampQ(O + dir * s1), qp = q0; float lodS = max(log2(max(length(q1 - q0) * (384.0 / float(NTAP)), 1.0)) + uBNo.w, 0.0), f = 0.0; q0 = q1;
    if (AIRANI == 1 && qp.x < 8.0 && q1.x < 8.0) {      // v42: la rejilla, promediada a lo largo del trozo de recta que el tramo cruza en ella (sin azar: sin grano)
      vec2 qq; float rr, cone = lampCone(ld, qq, rr);
      if (cone > 0.0) { vec2 dq = (q1 - qp) * 1.25; float ln = max(length(dq), 1e-5);
        float g = textureGrad(uGobo, (qp + q1) * 0.625 + vec2(0.37, 0.61), dq, vec2(-dq.y, dq.x) / ln * uAniW).r;
        f = cone * mix(1.0, 0.04 + 3.0 * g, max(smoothstep(0.03, 0.085, rr), uLampTop)); }      // (el cañón del techo no tiene centro limpio: se veía como un hilo en su eje)
    } else {
    for (int k = 0; k < NTAP; k++) f += lampField(normalize(O + dir * mix(s0, s1, (float(k) + j) / float(NTAP)) - uLamp), lodS);
    f /= float(NTAP); }
    if (f > 0.003) {
      float lit = 1.0;
      if (side) {      // sombra de los pilares en el aire, exacta: qué parte del tramo cae dentro de la cuña de sombra de cada uno
        float ua = min(u0, u1) - 0.002, ub = max(u0, u1) + 0.002;
        for (int k = 0; k < NPIL; k++) { vec4 p = uPil[k];
          lit -= smoothstep(0.0, 0.3, -lx.y - (uLamp.y - p.z - 0.17)) * (max(0.0, min(ub, p.y) - max(ua, p.x)) + max(0.0, min(ub, -p.x) - max(ua, -p.y))) / (ub - ua); }
        lit = max(lit, 0.0); }
      float cg = dot(ld, -dir);                                        // 1 = la luz viene de cara a la cámara: la niebla brilla más
      acc += f * lit * bodyVis(lx + uLamp) * lampFall(d) * (s1 - s0) * 0.96 / pow(1.04 - 0.4 * cg, 1.5);      // Henyey-Greenstein, g = 0,2: de lado también se ve el haz
    }
    s0 = s1; u0 = u1;
  }
  return acc;
}`;

const VERT = /* glsl */ `
attribute vec4 aLit;                 // luz blanca, luz de zona, emisión, – (codificadas en raíz)
attribute float aMat;
uniform float uKLit, uKEnv;
uniform vec2 uTilt;                  // CUESTA (v29): seno y coseno del ángulo de la cinta; gira sobre su eje trasero
varying vec3 vP, vW, vN, vLit;
varying float vMat;
void main() {
  vec3 p = position, n = normal;
  // la cinta (bastidor, banda, barras y consola: todo lo que está por encima de su base) sube por delante; la base y la
  // tarima se quedan en el suelo. vP sigue en reposo: las marcas de la banda y las sombras de los pies no se enteran.
  if (uTilt.x != 0.0 && position.z > 0.055 && abs(position.x) < 0.75 && (aMat == 1.0 || aMat == 3.0 || aMat == 6.0)) {
    vec2 d = position.yz - vec2(1.25, 0.10);
    p.yz = vec2(1.25, 0.10) + vec2(d.x * uTilt.y + d.y * uTilt.x, -d.x * uTilt.x + d.y * uTilt.y);
    n.yz = vec2(normal.y * uTilt.y + normal.z * uTilt.x, -normal.y * uTilt.x + normal.z * uTilt.y);
  }
  vec4 w = modelMatrix * vec4(p, 1.0);
  vP = position; vW = w.xyz; vN = normalize(mat3(modelMatrix) * n);
  vLit = vec3(aLit.x * aLit.x * uKLit, aLit.y * aLit.y * uKLit, aLit.z * aLit.z * uKEnv);
  vMat = aMat;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */ `
precision highp float;
uniform vec3 uCamS;                  // la cámara en los ejes de la sala (Z arriba)
uniform vec4 uBlade[${NBL}];         // x, y, z0, z1
uniform vec2 uBladeK[${NBL}];        // radiancia, semiancho
uniform vec4 uFoot[2];               // x, y, altura sobre la banda, –
uniform vec3 uZoneA, uNext;          // color del tramo y del que viene
uniform float uFront, uFrontW;       // hasta dónde ha llegado el color nuevo (y de la sala; viene del fondo) y lo ancho del paso
uniform float uBurst, uTick;         // estallido del cambio de tramo (1 → 0) y pulso de cada número de la cuenta atrás
uniform float uDim;                  // 1 = sala encendida; < 1 = en reposo (antes de empezar y en pausa)
uniform float uTub, uRodaje; uniform float uScroll, uBeltZ, uGate, uSpeedK, uBeat, uGateY, uHot, uChase;   // uHot: cuánto aprieta el tramo (0..1); uChase: ola de luz con la música
uniform vec4 uBelt;                  // semiancho, y mínima, y máxima, –
varying vec3 vP, vW, vN, vLit;
varying float vMat;
ENV_CHUNK
// LUZ DE CINE: la principal cae sobre la cinta y el suelo de alrededor (un charco de luz que se apaga con la distancia)
// y el cuerpo de Lucía le hace SOMBRA: seis segmentos (piernas, tronco, cabeza) proyectados sobre cada superficie
// en la dirección de la luz, más duros junto al pie y más blandos cuanto más alto está lo que da la sombra.
uniform vec3 uSegA[NSEG]; uniform vec3 uSegB[NSEG]; uniform float uSegR[NSEG];
uniform vec4 uShBox;                 // dónde puede caer la sombra (centro x, y · radio²): fuera no se calcula
uniform vec3 uKeyRoom;               // la dirección de la luz principal en los ejes de la sala (Z arriba)
// v41 · LUCÍA REFLEJADA EN EL SUELO PULIDO: su imagen vista desde la cámara espejo (bajo el suelo), desenfocada con la distancia
uniform float uGloss;                // lo que abre los reflejos del suelo por metro de recorrido (0,022 satinado … 0,010 pulido)
uniform sampler2D uRefl; uniform mat4 uReflM; uniform vec4 uReflK;      // uReflK: cuánto · píxeles por radián · x, y de Lucía
LAMP_CHUNK
float keyShadow(vec3 P) {
  vec2 q = P.xy - uShBox.xy; if (dot(q, q) > uShBox.z) return 1.0;
  float lit = 1.0;
  for (int i = 0; i < NSEG; i++) {
    vec3 a = uSegA[i], b = uSegB[i];
    float ha = max(a.z - P.z, 0.0), hb = max(b.z - P.z, 0.0);
    vec2 sa = a.xy - uKeyRoom.xy * (ha / uKeyRoom.z), sb = b.xy - uKeyRoom.xy * (hb / uKeyRoom.z);
    vec2 pa = P.xy - sa, ba = sb - sa;
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
    float d = length(pa - ba * h), hh = mix(ha, hb, h);
    float hard = min(1.0, uSun);                        // bajo el foco la sombra es dura: borde más fino y más negra a lo largo
    float soft = 0.012 + mix(0.11, 0.035, hard) * hh, r = uSegR[i];
    lit *= 1.0 - (1.0 - smoothstep(r - soft, r + soft, d)) * (0.92 / (1.0 + mix(1.1, 0.35, hard) * hh));
  }
  return lit;
}
vec3 zoneAt(float y) { return mix(uZoneA, uNext, smoothstep(uFront - uFrontW, uFront + uFrontW, y)); }
void main() {
  int m = int(vMat + 0.5);
  if (uRodaje > 0.5 && (m == 4 || m == 6) && abs(vP.x) > 0.50 && abs(vP.x) < 0.62 && vP.y > -0.899 && vP.y < -0.40 && vP.z > 0.86 && vP.z < 0.95) discard;      // como en un rodaje: fuera los pasamanos de los lados, que le cruzaban las piernas
  vec3 zc = zoneAt(vP.y);
  vec3 light = (vec3(vLit.r * 0.55) + zc * vLit.g) * 0.42 * (1.0 + 1.6 * uBurst) * uDim;
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  float nv = clamp(dot(N, V), 0.0, 1.0);
  float fres = pow(1.0 - nv, 5.0);
  vec3 keyL = vec3(0.0);
  if (uCine > 0.001 && m != 4 && m != 5) {
    vec2 pd = (vP.xy - vec2(0.05, 0.15)) / vec2(2.1, 2.7);
    float pool = exp(-dot(pd, pd)) * uCine;
    if (pool > 0.004) keyL = uKeyCol * pool * max(dot(N, uKeyDir), 0.0) * mix(keyShadow(vP), 1.0, min(1.0, uSun));
  }
  // EL FOCO: lo que le llega a este punto (color × campo × sombras × distancia) y hacia dónde está
  vec3 lampC = vec3(0.0), Ld = vec3(0.0, 1.0, 0.0), lc = vec3(0.0); float lampS = 0.0;
  if (uSun > 0.001 && m != 4 && m != 5) {
    vec3 lv = uLamp - vP; float d2 = dot(lv, lv); Ld = lv * inversesqrt(d2); lc = lampCol() * uDim;
    float fld = lampSurf(-Ld);
    if (fld > 0.002) { lampS = fld * lampVis(vP) * boxVis(vP); lampC = lc * lampS * lampFall(sqrt(d2)); }
  }
  vec3 col;
  if (m == 0) {                                          // suelo pulido: casi negro, refleja las hojas de luz
    col = vec3(0.018, 0.019, 0.022) * (light * 1.6 + keyL * 1.1);
    vec3 D = normalize(vP - uCamS);
    vec3 R = vec3(D.x, D.y, -D.z);
    float r2 = max(dot(R.xy, R.xy), 1e-5);
    vec3 refl = vec3(0.0);
    for (int i = 0; i < ${NBL}; i++) {
      vec4 b = uBlade[i];
      float t = dot(b.xy - vP.xy, R.xy) / r2;
      if (t > 0.0) {
        vec3 Q = vP + R * t;
        float d = length(Q.xy - b.xy);
        float dz = max(max(b.z - Q.z, Q.z - b.w), 0.0);
        float sg = uBladeK[i].y + uGloss * t;             // el reflejo se abre con la distancia (suelo pulido; v41: más fino)
        float gx = exp(-d * d / (2.0 * sg * sg)) * min(1.0, uBladeK[i].y * 1.6 / sg);
        float gz = exp(-dz * dz / (2.0 * sg * sg * 9.0));
        float ch = fract(b.y * 0.045 + uChase) - 0.5;
        refl += mix(zoneAt(b.y), vec3(1.0), 0.6 * uBurst) * (uBladeK[i].x * gx * gz) * uTub * (1.0 + uBeat * (0.16 + 0.5 * uHot) + 0.8 * uHot * exp(-ch * ch / 0.012) + 2.4 * uBurst + 0.5 * uTick);
      }
    }
    float F = 0.045 + 0.955 * fres;
    float rk = 0.0; vec3 rcol = vec3(0.0);                // su reflejo tapa lo que el suelo reflejaba detrás de ella (hojas, foco)
    if (uReflK.x > 0.001) { vec4 rc = uReflM * vec4(vW, 1.0); vec2 ruv = rc.xy / rc.w * 0.5 + 0.5;
      if (rc.w > 0.0 && ruv.x > 0.0 && ruv.x < 1.0 && ruv.y > 0.0 && ruv.y < 1.0) {
        float rho = length(vP.xy - uReflK.zw), tcam = length(vP - uCamS);
        float px = (0.004 + uGloss * rho) / (tcam + rho) * uReflK.y;                      // el mismo satinado que abre los reflejos de las hojas
        vec4 t = textureLod(uRefl, ruv, clamp(log2(max(px * 2.0, 1.0)), 0.0, 5.0));
        vec3 d = R + vec3(1e-4), t0 = (vec3(-0.55, -1.06, 0.0) - vP) / d, t1 = (vec3(0.55, 1.36, 0.19) - vP) / d;      // … salvo donde lo tapa el cuerpo de la cinta
        vec3 a = min(t0, t1), b = max(t0, t1); float box = smoothstep(0.0, 0.02, min(min(b.x, b.y), b.z) - max(max(a.x, a.y), max(a.z, 0.0)));
        rk = max(t.a, box) * uReflK.x; rcol = t.rgb * (1.0 - box) * uReflK.x; } }
    col += (refl * 0.075 * (1.0 - rk) + rcol * 0.8) * F * uDim;
    col += vec3(0.018, 0.019, 0.022) * lampC * max(Ld.z, 0.0) * 5.0;
    { float tl = dot(uLamp - vP, R);                       // el foco reflejado en el suelo satinado: una estela larga hacia la cámara
      if (tl > 0.0 && lampS > 0.002) { vec3 ms = (uLamp - vP) - R * tl; vec2 hz = normalize(R.xy);
        float eh = dot(ms.xy, vec2(-hz.y, hz.x)) / tl, ev2 = max(dot(ms, ms) / (tl * tl) - eh * eh, 0.0);
        col += lc * lampS * F * exp(-eh * eh / 0.0022) * (1.9 * exp(-ev2 / 0.016) + 0.25 * exp(-ev2 / 0.30)) * uDim * (1.0 - rk); } }
    float far = length(vP.xy - uCamS.xy);
    col *= exp(-far * far * 0.0009);
  } else if (m == 1 || m == 6) {                         // metal de la cinta y tarima
    vec3 R = reflect(-V, N);
    vec3 f0 = m == 6 ? vec3(0.05, 0.052, 0.058) : vec3(0.26, 0.27, 0.29);
    col = vec3(m == 6 ? 0.02 : 0.05) * (light + keyL * (m == 6 ? 0.6 : 1.3)) + envCol(R, m == 6 ? 0.16 : 0.3) * (f0 + (1.0 - f0) * fres) * (m == 6 ? 0.5 : 0.45);
    col += keyL * (f0 + (1.0 - f0) * fres) * pow(max(dot(N, normalize(uKeyDir + V)), 0.0), 26.0) * (m == 6 ? 0.18 : 0.40);
    col += lampC * (vec3(m == 6 ? 0.02 : 0.05) * max(dot(N, Ld), 0.0) * 5.0 + (f0 + (1.0 - f0) * fres) * pow(max(dot(N, normalize(Ld + V)), 0.0), 40.0) * (m == 6 ? 0.9 : 1.6));
  } else if (m == 2) {                                   // muros y pilares
    vec3 alb = vec3(0.024, 0.025, 0.030), spill = vec3(0.0);
    if (vP.y > mix(uLamp.y + 0.3, 12.7, uLampTop)) {                          // la pared del fondo: paneles con sus juntas, y lo que la lámpara salpica en ella
      float sx = abs(fract(vP.x / 1.5 + 0.5) - 0.5) * 1.5, sz = abs(vP.z - 3.1 - 1.55 * floor((vP.z - 3.1) / 1.55 + 0.5));
      alb *= 0.45 + 0.55 * smoothstep(0.0, 0.010 + 1.5 * (fwidth(vP.x) + fwidth(vP.z)), min(sx, sz));
      vec2 rl = vP.xz - uLamp.xz; spill = lampCol() * (2.5 / (1.0 + dot(rl, rl) / 0.35)) * uDim * (1.0 - uLampTop);
    }
    col = alb * (light * 1.5 + keyL * 2.0 + lampC * max(dot(N, Ld), 0.0) * 7.0 + spill);
  } else if (m == 3) {                                   // banda: caucho con marcas que pasan a la velocidad real
    float inY = smoothstep(uBelt.y, uBelt.y + 0.10, vP.y) * (1.0 - smoothstep(uBelt.z - 0.10, uBelt.z, vP.y));
    float sh = 0.0;
    for (int i = 0; i < 2; i++) {
      vec2 d = (vP.xy - uFoot[i].xy) / vec2(0.065, 0.15);
      float h = uFoot[i].z;
      sh = max(sh, exp(-dot(d, d) / (1.0 + h * 14.0)) * (1.0 - smoothstep(0.0, 0.30, h)) * 0.85);
    }
    vec2 bd = (vP.xy - vec2(0.0, 0.08)) / vec2(0.30, 0.42);
    sh = max(sh, exp(-dot(bd, bd)) * 0.35);
    float tex = 0.85 + 0.15 * step(0.5, fract((vP.y - uScroll) / 0.02)) * 0.4;       // dibujo fino del caucho
    col = vec3(0.016) * (light * 2.2 * (1.0 - sh) + keyL * 5.0 * (1.0 - 0.5 * sh) + lampC * (max(Ld.z, 0.0) * 16.0 + 5.0 * pow(max(dot(N, normalize(Ld + V)), 0.0), 18.0))) * tex;
    float fy = fract((vP.y - uScroll) / 0.47);
    float fw = fwidth(vP.y) / 0.47;
    float dash = (1.0 - smoothstep(0.014, 0.014 + fw, abs(fy - 0.5))) * (1.0 - smoothstep(0.075, 0.085, abs(vP.x)));
    float side = (1.0 - smoothstep(0.004, 0.008, abs(abs(vP.x) - (uBelt.x - 0.035))));
    col += zc * (dash * (0.55 + 0.5 * uGate) + side * 0.10) * inY * (1.0 - sh * 0.8) * uSpeedK;
    col += envCol(reflect(-V, N), 0.5) * (0.02 + 0.5 * fres) * 0.12 * (1.0 - sh);
  } else if (m == 4) {                                   // luz de zona (hojas, filos, pantallas)
    // con la música: todas laten con el bombo y, en los tramos fuertes, una ola de luz viene del fondo hacia ti
    float ch = fract(vP.y * 0.045 + uChase) - 0.5;
    float em = min(vLit.b, 26.0) * 0.095;
    if (vLit.b > 30.0) {                                 // los TÓTEMS: un difusor grande reparte su luz (no quema como una hoja fina); se le ven los módulos y el borde
      float mz = abs(fract((vP.z - 0.6) / 0.85) - 0.5) * 0.85, ed = min(min(vP.z - 0.6, 4.0 - vP.z), 0.25 - abs(length(vP.xy - vec2(sign(vP.x) * 2.5, 3.4))));
      em = 0.92 * (0.42 + 0.58 * smoothstep(0.0, 0.17, ed)) * (0.78 + 0.22 * smoothstep(0.0, 0.012 + fwidth(vP.z), 0.425 - mz));
    }
    col = zc * em * (1.0 + uBeat * (0.16 + 0.5 * uHot) + 0.8 * uHot * exp(-ch * ch / 0.012) + 0.7 * uTick + 1.5 * exp(-(vP.y - uGateY) * (vP.y - uGateY) / 12.0));
    // el frente del color nuevo brilla un poco más mientras pasa por cada luz; y en el cambio, todas al blanco un instante
    float edge = 1.0 - abs(smoothstep(uFront - uFrontW, uFront + uFrontW, vP.y) * 2.0 - 1.0);
    col += uNext * em * 0.9 * edge + mix(zc, vec3(1.0), 0.7) * em * 3.2 * uBurst;
    col *= uDim * uTub;
    if (vP.z < 0.02 && abs(vP.x) > 0.9) {                // líneas del suelo: trazos que pasan a la velocidad de la cinta
      float d = fract((vP.y - uScroll * 1.0) / 1.88);
      col *= 0.35 + 2.2 * smoothstep(0.0, 0.08, d) * (1.0 - smoothstep(0.30, 0.42, d)) * uSpeedK;
    }
  } else {                                               // cajas de luz blancas
    if (dot(N, V) * dot(N, vec3(0.0, 1.1, 0.0) - vW) < 0.0) discard;      // v28: solo se ven desde el lado de Lucía (en los planos generales de la entrada y el final, su reverso era un rectángulo gris delante de ella)
    float e = vLit.b * 0.08;
    if (vP.z > 5.5) {                                    // luminarias de techo: difusor con rejilla de celdas; de frente queman, de lado la rejilla las apaga
      vec2 cq = abs(fract(vP.xy / 0.22) - 0.5);
      e *= mix(1.0, 0.16, uLampTop) * mix(0.08, 1.0, smoothstep(0.30, 0.85, abs(dot(N, V)))) *      // (v43: con la sala a oscuras y el cañón, vistas desde abajo lo quemaban todo: su difusor se ve encendido, no blanco)
        mix(0.30, 1.0, smoothstep(0.0, 0.05 + 2.0 * (fwidth(vP.x) + fwidth(vP.y)) / 0.22, 0.5 - max(cq.x, cq.y)));
    }
    col = vec3(e);
  }
  FANAIR
  if (uSun > 0.001) col += lampCol() * airlight(uCamS, vP) * uAirK * uDim;      // el aire entre la cámara y esto, iluminado por el foco
  gl_FragColor = vec4(col, 1.0);
  OUTPUT_CHUNK
}`;

export async function createRoom(ctx, { base, stage, envU, zone, BELT_Z, ENV, nave: inNave = false }) {
  const { THREE } = ctx; let lite = 0;
  const [meta, buf, envTex] = await Promise.all([
    fetch(base + 'meta41.json').then((r) => { if (!r.ok) throw new Error('meta.json'); return r.json(); }),
    fetch(base + 'room41.bin').then((r) => { if (!r.ok) throw new Error('room.bin'); return r.arrayBuffer(); }),
    new Promise((res, rej) => new THREE.TextureLoader().load(base + 'env41.png', (t) => {
      t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; res(t);
    }, undefined, () => rej(new Error('env.png')))),
  ]);
  const NAVE = inNave;      // la NAVE (8 dic): nuestra cinta, tubos y focos dentro de la nave de nave.js; sin ella, la sala v41
  const dv = new DataView(buf); const hl = dv.getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  const off = 4 + hl, n = head.count, st = head.stride;
  const pos = new Float32Array(n * 3), nor = new Int8Array(n * 3), mat = new Float32Array(n), lit = new Uint8Array(n * 4);
  const d = new DataView(buf, off, n * st); const u8 = new Uint8Array(buf, off, n * st);
  for (let i = 0; i < n; i++) {
    const o = i * st;
    pos[i * 3] = d.getFloat32(o, true); pos[i * 3 + 1] = d.getFloat32(o + 4, true); pos[i * 3 + 2] = d.getFloat32(o + 8, true);
    nor[i * 3] = d.getInt8(o + 12); nor[i * 3 + 1] = d.getInt8(o + 13); nor[i * 3 + 2] = d.getInt8(o + 14);
    mat[i] = u8[o + 15]; lit.set(u8.subarray(o + 16, o + 20), i * 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true));
  g.setAttribute('aMat', new THREE.BufferAttribute(mat, 1));
  g.setAttribute('aLit', new THREE.BufferAttribute(lit, 4, true));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(buf.slice(off + n * st, off + n * st + head.index * 4)), 1));

  if (NAVE) { const ix = g.index.array, out = [];      // de la sala v41 se quedan la cinta, la tarima, y los tubos; muros, pilares, techo y suelo los pone la nave
    for (let i = 0; i < ix.length; i += 3) { const a = ix[i], m = mat[a], x = pos[a * 3], y = pos[a * 3 + 1], z = pos[a * 3 + 2], cinta = Math.abs(x) < 0.8 && y > -1.3 && y < 1.5 && z < 2.2;
      if (m === 3 || m === 6 || (m === 1 && cinta) || (m === 4 && y < 12.9 && (z > 0.03 || Math.abs(x) < 0.9) && lit[a * 4 + 2] < 255 && Math.abs(Math.abs(x) - 2.5) > 0.3)) out.push(a, ix[i + 1], ix[i + 2]); }
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(out), 1)); }

  envU.uEnv.value = envTex; envU.uEnvOn.value = 1; envU.uEnvGain.value = meta.kEnv;
  const blades = [], bladeK = [];
  for (const b of meta.blades) { blades.push(new THREE.Vector4(b[0], b[1], b[2], b[3])); bladeK.push(new THREE.Vector2(14, 0.015)); }
  for (const p of meta.panels) { blades.push(new THREE.Vector4(p[0], p[1], p[2], p[3])); bladeK.push(new THREE.Vector2(20, 0.25)); }
  blades.push(new THREE.Vector4(0, 26, 0.2, 3.8)); bladeK.push(new THREE.Vector2(0, 0.45));      // v27: el contraluz del fondo, reflejado en el suelo (se enciende con uStage)
  const iGate = blades.length - 1;
  while (blades.length < NBL) { blades.push(new THREE.Vector4(0, -999, 0, 0)); bladeK.push(new THREE.Vector2(0, 1)); }
  const bl = meta.belt;
  // ── v41 · LA LUZ PRINCIPAL TIENE LÁMPARA: la luminaria grande del techo, delante y a la izquierda de Lucía (meta.key). Su
  // dirección y lo que ocupa su reflejo en la laca salen de dónde está y de lo que mide; antes la luz venía de un lado sin nada.
  if (meta.key) { const [kx, ky, kz, kw, kd] = meta.key, dx = kx, dy = ky - 0.10, dz = kz - 1.30, d = Math.hypot(dx, dy, dz);
    envU.uKeyDir.value.set(dx / d, dz / d, -dy / d); envU.uSBox.value.set(d / (kw / 2), d / ((kd / 2) * (dz / d))); }
  // ── EL FOCO: su sitio en la sala (ejes de la sala: x a los lados, y hacia el fondo, z arriba) y todo lo que se calcula desde él
  const YW = meta.wallY ?? 13.0;                             // la pared del fondo (v41: horneada con la sala)
  // v43 (Nacho, 7 dic: «la luz del foco de atrás quema mucho y deslumbra… a contraluz apenas se le ve a Lucía» → eligió «cañón
  // desde el techo»): el foco ya no está en la pared mirando a la cámara. Cuelga del TECHO justo detrás de Lucía y cae sobre ella
  // en un cono estrecho: la cámara queda fuera del haz (no deslumbra), a ella le dibuja el contorno y en el aire se ve la columna
  // de luz. __LUCIA_FOCO = 'pared' deja el de antes (v40–v42) para comparar.
  const TOP = (globalThis.__LUCIA_FOCO ?? 'techo') !== 'pared';
  const LAMP = new THREE.Vector3(...(globalThis.__LUCIA_LAMP || (TOP ? [0, 1.8, 5.7] : [0, YW - 0.55, 3.1]))), LR = 0.18, AIM = new THREE.Vector3(...(globalThis.__LUCIA_AIM || (TOP ? [0, 0.0, 1.0] : [0, 0.05, 1.25])));
  const LAX = AIM.clone().sub(LAMP).normalize(), LUP = new THREE.Vector3(1, 0, 0).cross(LAX).negate().normalize();
  const gobo = (() => {      // la rejilla de la lente: manchas de luz de tamaños distintos (cada una, un pincel de luz en el aire), fijas
    const W = 512, H = 512, d = new Uint8Array(W * H * 4);
    const hs = (i, j, k) => { const x = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return x - Math.floor(x); };
    const vn = (x, y, p, k) => { const i = Math.floor(x), j = Math.floor(y); let fx = x - i, fy = y - j; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
      const h = (a, b) => hs(((a % p) + p) % p, ((b % p) + p) % p, k);
      return (h(i, j) * (1 - fx) + h(i + 1, j) * fx) * (1 - fy) + (h(i, j + 1) * (1 - fx) + h(i + 1, j + 1) * fx) * fy; };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = x / W, v = y / H;
      const r = vn(a * 7, v * 7, 7, 1) * vn(a * 17, v * 17, 17, 2) * (0.25 + 1.5 * Math.pow(vn(a * 61, v * 61, 61, 3), 2));      // pinceles gordos, medianos y finos
      const o = (y * W + x) * 4; d[o] = d[o + 1] = d[o + 2] = Math.round(255 * Math.min(1, Math.pow(r, 1.5) * 3.4)); d[o + 3] = 255; }
    const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.colorSpace = THREE.NoColorSpace; t.anisotropy = Math.min(16, ctx.renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; return t; })();
  const bnTex = (() => {      // ruido azul 64 × 64: ruido blanco pasado varias veces por «quita lo grueso y reordena»
    const n = 64, N = n * n, k = [0.12, 0.23, 0.30, 0.23, 0.12], v = new Float32Array(N), t = new Float32Array(N), b = new Float32Array(N), idx = new Uint32Array(N); let sd = 12345;
    for (let i = 0; i < N; i++) v[i] = (sd = (sd * 16807) % 2147483647) / 2147483647;
    for (let it = 0; it < 10; it++) {
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let a = 0; for (let j = -2; j <= 2; j++) a += k[j + 2] * v[y * n + ((x + j + n) % n)]; t[y * n + x] = a; }
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let a = 0; for (let j = -2; j <= 2; j++) a += k[j + 2] * t[((y + j + n) % n) * n + x]; b[y * n + x] = a; }
      for (let i = 0; i < N; i++) { v[i] -= b[i]; idx[i] = i; }
      idx.sort((p, q) => v[p] - v[q]); for (let r = 0; r < N; r++) v[idx[r]] = (r + 0.5) / N; }
    const d = new Uint8Array(N * 4); for (let i = 0; i < N; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = Math.round(v[i] * 255); d[i * 4 + 3] = 255; }
    const tx = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.magFilter = tx.minFilter = THREE.NearestFilter; tx.colorSpace = THREE.NoColorSpace; tx.needsUpdate = true; return tx; })();
  const pil = Array.from({ length: NPIL }, (_, k) => { const x = 1.72 + 0.04 * k, y = 1.2 + 2.6 * k, h = 0.17; let u0 = 1e9, u1 = -1e9;
    for (const cx of [x - h, x + h]) for (const cy of [y - h, y + h]) { const u = cx / (LAMP.y - cy); u0 = Math.min(u0, u); u1 = Math.max(u1, u); }
    return new THREE.Vector4(u0, u1, y - h, x + h); });
  const LMP = { uLamp: { value: LAMP }, uLampAx: { value: LAX }, uLampUp: { value: LUP }, uLampR: { value: LR }, uLampC: { value: globalThis.__LUCIA_CONE ?? (TOP ? 0.13 : 0.62) }, uLampE: { value: globalThis.__LUCIA_CONEE ?? (TOP ? 10 : 4) }, uLampTop: { value: TOP ? 1 : 0 }, uLampD2: { value: LAMP.distanceToSquared(AIM) }, uLampF: { value: new THREE.Vector2(LAMP.distanceTo(AIM) + 2.5, 2.5) },
    uAirK: { value: 0 }, uAirT: { value: 0 }, uGobo: { value: gobo }, uPil: { value: pil }, uBN: { value: bnTex }, uBNo: { value: new THREE.Vector4(0, 0, 0.9, -3) }, uAniW: { value: 2 / 512 }, uAirN: { value: NAIR },
    uLsA: { value: Array.from({ length: NLS }, () => new THREE.Vector3(0, 0, 1)) }, uLsB: { value: Array.from({ length: NLS }, () => new THREE.Vector3(0, 0, 1)) },
    uLsR: { value: new Float32Array(NLS) }, uLsBox: { value: new THREE.Vector4(1, -1, 1, -1) }, uLsD: { value: 1e6 } };
  const LGL = LAMPGL.replace(/NPIL/g, String(NPIL)).replace(/NLS/g, String(NLS)).replace(/NAIR/g, String(NAIR)).replace(/NTAP/g, String(NTAP)).replace(/AIRANI/g, String(AIRANI));
  const U = {
    ...envU,
    uKLit: { value: meta.kLit }, uKEnv: { value: meta.kEnv }, uTilt: { value: new THREE.Vector2(0, 1) }, uCamS: { value: new THREE.Vector3() },
    uBlade: { value: blades.slice(0, NBL) }, uBladeK: { value: bladeK.slice(0, NBL) },
    uFoot: { value: [new THREE.Vector4(0, 0, 1, 0), new THREE.Vector4(0, 0, 1, 0)] },
    uTub: { value: 1 }, uRodaje: { value: 0 }, uScroll: { value: 0 }, uBeltZ: { value: bl.z }, uGate: { value: 0 }, uSpeedK: { value: 1 }, uBeat: { value: 0 }, uGateY: { value: -99 }, uHot: { value: 0 }, uChase: { value: 0 },
    uZoneA: { value: new THREE.Color(1, 1, 1) }, uNext: { value: new THREE.Color(1, 1, 1) }, uFront: { value: 99 }, uFrontW: { value: 3 }, uBurst: { value: 0 }, uTick: { value: 0 }, uDim: { value: 1 },
    uBelt: { value: new THREE.Vector4(bl.w / 2, bl.yc - bl.l / 2, bl.yc + bl.l / 2, 0) },
    uSegA: { value: Array.from({ length: NSEG }, () => new THREE.Vector3(0, -99, 9)) }, uSegB: { value: Array.from({ length: NSEG }, () => new THREE.Vector3(0, -99, 9)) },
    uSegR: { value: new Float32Array(NSEG) }, uKeyRoom: { value: new THREE.Vector3(0, 0, 1) }, uShBox: { value: new THREE.Vector4(0, 0, 0, 0) },
    uGloss: { value: 0.012 }, uRefl: { value: null }, uReflM: { value: new THREE.Matrix4() }, uReflK: { value: new THREE.Vector4(0, 600, 0, 0) },
    ...LMP, ...(NAVE ? fanUniforms(THREE, Math.min(16, ctx.renderer.capabilities.getMaxAnisotropy())) : {}),
  };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: U, vertexShader: VERT, fragmentShader: FRAG.replace(/NSEG/g, String(NSEG)).replace('ENV_CHUNK', ENV).replace('LAMP_CHUNK', LGL + (NAVE ? FANGL : '')).replace('FANAIR', NAVE ? 'if (uFanK > 0.0) col += fanCol() * fanAir(uCamS, vP) * uFanK * uDim;' : '').replace('OUTPUT_CHUNK', ctx.shaders.OUTPUT),
  }));
  mesh.frustumCulled = false;
  stage.add(mesh);
  const nave = NAVE ? await createNave(ctx, { base: globalThis.__NAVE_BASE || base + 'nave-1/', stage, U, LGL, ENV }) : null;
  // bruma: un velo de luz alrededor de cada hoja (planos aditivos, sin volumen ni pasadas extra)
  const hp = [], hu = [], hi = [];
  meta.blades.forEach((b, k) => {
    const w = 1.5, z0 = b[2] - 0.5, z1 = b[3] + 0.7, o = k * 4;
    hp.push(b[0] - w / 2, b[1] + 0.02, z0, b[0] + w / 2, b[1] + 0.02, z0, b[0] + w / 2, b[1] + 0.02, z1, b[0] - w / 2, b[1] + 0.02, z1);
    hu.push(0, 0, 1, 0, 1, 1, 0, 1); hi.push(o, o + 1, o + 2, o, o + 2, o + 3);
  });
  const hg = new THREE.BufferGeometry();
  hg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(hp), 3));
  hg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(hu), 2)); hg.setIndex(hi);
  const HU = { uZoneA: U.uZoneA, uNext: U.uNext, uFront: U.uFront, uFrontW: U.uFrontW, uK: { value: 0.05 }, uGateY: U.uGateY };
  const haze = new THREE.Mesh(hg, new THREE.ShaderMaterial({
    uniforms: HU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; varying float vY; void main() { vUv = uv; vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uZoneA, uNext; uniform float uK, uGateY, uFront, uFrontW; varying vec2 vUv; varying float vY;
      void main() { float x = vUv.x * 2.0 - 1.0; float g = exp(-x * x * 7.0) * smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
        float sweep = 1.0 + 1.2 * exp(-(vY - uGateY) * (vY - uGateY) / 12.0);
        vec3 zc = mix(uZoneA, uNext, smoothstep(uFront - uFrontW, uFront + uFrontW, vY));
        gl_FragColor = vec4(zc * g * uK * sweep, 1.0); ${ctx.shaders.OUTPUT} }`,
  }));
  haze.frustumCulled = false; haze.renderOrder = 5; stage.add(haze);
  // ── v27 · CONTRALUZ (boceto, 5 dic 2026: «no se nota apenas nada, no me deja wow»). Una luz grande al fondo del pasillo,
  // detrás de Lucía: lo que se ve de ella es el halo en la niebla alrededor de su silueta y los haces que salen por los
  // lados (ella los tapa: van detrás), su reflejo en el suelo y el polvo del aire, que pasa a la velocidad de la cinta.
  // Sin objetos nuevos en la sala: solo luz. __LUCIA_STAGE = 0 lo apaga.
  const SU = { uZoneA: U.uZoneA, uK: { value: 0 }, uT: { value: 0 }, uBeat: U.uBeat, uBurst: U.uBurst, uHot: U.uHot, uDim: U.uDim, uDrift: { value: 0 }, uPx: { value: 1 }, uSc: { value: 1 }, uCy: { value: 1.62 }, uSunK: { value: 0 }, uDk: { value: 0 }, uLampC: LMP.uLampC, uLampE: LMP.uLampE, uLampTop: LMP.uLampTop, uLamp: LMP.uLamp, uLampAx: LMP.uLampAx, uLampD2: LMP.uLampD2 };
  const qg = new THREE.BufferGeometry();
  qg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-7, 0, -0.4, 7, 0, -0.4, 7, 0, 6.4, -7, 0, 6.4]), 3)); qg.setIndex([0, 1, 2, 0, 2, 3]);
  const back = new THREE.Mesh(qg, new THREE.ShaderMaterial({
    uniforms: SU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vQ; void main() { vQ = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `precision highp float; uniform vec3 uZoneA; uniform float uK, uT, uBeat, uBurst, uHot, uDim, uSc, uCy; varying vec2 vQ;
      float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
      float n1(float x, float per) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h1(mod(i, per)), h1(mod(i + 1.0, per)), f); }
      void main() {
        vec2 d = (vQ - vec2(0.0, uCy)) / uSc;                  // uSc: el plano se acerca con la cámara de lado; el halo se ve igual de grande. uCy: altura de su centro
        float r = length(d * vec2(1.0, 1.15)), u = atan(d.y, d.x) / 6.2831853 + 0.5;
        float halo = exp(-r * r / 0.80) * 0.42 + exp(-r / 1.5) * 0.07;
        // haces: pocos, de anchos distintos, que giran muy despacio unos sobre otros; se apagan hacia arriba (ahí va el marcador)
        float rays = n1(u * 11.0 + uT * 0.035, 11.0) * n1(u * 29.0 - uT * 0.05, 29.0) * (0.55 + 0.45 * n1(u * 67.0 + uT * 0.02, 67.0));
        rays = pow(rays, 1.9) * 3.6 * exp(-r / 1.7) * smoothstep(0.10, 0.80, r);
        float top = 1.0 - 0.75 * smoothstep(2.3, 3.6, d.y + 1.62), low = smoothstep(0.0, 0.9 * uSc, vQ.y);
        vec3 col = (mix(uZoneA, vec3(1.0), 0.40) * halo + mix(uZoneA, vec3(1.0), 0.16) * rays * (0.85 + 0.5 * uHot)) * top * low;
        gl_FragColor = vec4(col * uK * uDim * (1.0 + 0.10 * uBeat + 0.55 * uBurst), 1.0); ${ctx.shaders.OUTPUT} }`,
  }));
  back.frustumCulled = false; back.renderOrder = 4; stage.add(back);
  // ── v40 · LA LÁMPARA (la pared del fondo, a 13 m, va horneada con la sala desde la v41): cuelga de ella en el eje del pasillo,
  // a 3,1 m de alto, apuntando al pecho de Lucía: carcasa, aro y lente (lo único que emite). Solo existen con el foco encendido.
  const foco = new THREE.Group(); foco.visible = false; stage.add(foco);
  const lens = (() => {
    const g = new THREE.Group(); g.position.copy(LAMP); g.rotation.x = Math.asin(-LAX.z); foco.add(g);
    const dark = new THREE.ShaderMaterial({ uniforms: { uZoneA: U.uZoneA, uDim: U.uDim },
      vertexShader: 'varying vec3 vN; void main() { vN = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `precision highp float; uniform vec3 uZoneA; uniform float uDim; varying vec3 vN;
        void main() { float f = pow(1.0 - abs(normalize(vN).z), 3.0); gl_FragColor = vec4(vec3(0.010, 0.0105, 0.012) + (vec3(0.025) + uZoneA * 0.05) * f * uDim, 1.0); ${ctx.shaders.OUTPUT} }` });
    const add = (geo, x, y, z, rx) => { const m = new THREE.Mesh(geo, dark); m.position.set(x, y, z); if (rx) m.rotation.x = rx; g.add(m); return m; };
    add(new THREE.CylinderGeometry(LR + 0.07, LR + 0.04, 0.40, 40, 1, true), 0, 0.20, 0);        // carcasa (eje a lo largo del pasillo)
    add(new THREE.CircleGeometry(LR + 0.04, 40), 0, 0.40, 0, -Math.PI / 2);                        // su tapa trasera
    add(new THREE.TorusGeometry(LR + 0.05, 0.03, 10, 48), 0, 0.0, 0, Math.PI / 2);                // aro de la boca
    if (!TOP) add(new THREE.BoxGeometry(0.16, 0.30, 0.16), 0, 0.50, 0.02);                         // brazo a la pared
    else {      // v43 · cuelga del techo: horquilla a los lados de la carcasa, tubo hasta el techo y la barra de la que cuelga (ejes de la sala)
      const zc = meta.ceil ?? 6.2, hang = (geo, x, y, z) => { const m = new THREE.Mesh(geo, dark); m.position.set(x, y, z); foco.add(m); };
      const cy = LAMP.y - LAX.y * 0.20, cz = LAMP.z - LAX.z * 0.20;                                  // el centro de la carcasa
      for (const sx of [-1, 1]) hang(new THREE.BoxGeometry(0.03, 0.06, 0.34), LAMP.x + sx * (LR + 0.09), cy, cz + 0.13);
      hang(new THREE.BoxGeometry(2 * (LR + 0.09) + 0.03, 0.06, 0.03), LAMP.x, cy, cz + 0.30);
      hang(new THREE.BoxGeometry(0.06, 0.06, Math.max(0.05, zc - cz - 0.30)), LAMP.x, cy, (zc + cz + 0.30) / 2);
      hang(new THREE.BoxGeometry(3.2, 0.07, 0.07), LAMP.x, cy, zc - 0.06);
    }
    const LE = { uZoneA: U.uZoneA, uSun: envU.uSun, uDim: U.uDim, uBeat: U.uBeat, uBurst: U.uBurst };
    const l = new THREE.Mesh(new THREE.CircleGeometry(LR, 48), new THREE.ShaderMaterial({ uniforms: LE,
      vertexShader: `varying vec2 vQ; varying float vMu; void main() { vQ = position.xy / ${LR.toFixed(2)}; vec4 w = modelMatrix * vec4(position, 1.0);
        vMu = dot(normalize(cameraPosition - w.xyz), normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0))); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `precision highp float; uniform vec3 uZoneA; uniform float uSun, uDim, uBeat, uBurst; varying vec2 vQ; varying float vMu;
        void main() { float r = length(vQ), mu = max(vMu, 0.0);
          float e = (0.22 + 9.0 * pow(mu, ${TOP ? '40.0' : '2.5'})) * (1.0 - 0.45 * r * r) * (0.86 + 0.14 * cos(r * 44.0));      // de frente quema; de lado se ven los anillos de la lente
          gl_FragColor = vec4(mix(uZoneA, vec3(1.0), 0.72) * e * uSun * uDim * (1.0 + 0.08 * uBeat + 0.5 * uBurst), 1.0); ${ctx.shaders.OUTPUT} }` }));
    l.rotation.x = Math.PI / 2; l.position.y = -0.01; g.add(l); return l; })();
  // el resplandor de la lente: lo que una cámara ve alrededor de una luz que quema. Va EN LA LÁMPARA (medio metro hacia la
  // cámara para no cortarse con su pared), mira a la cámara y se apaga cuando la lente se ve de canto. Lucía lo tapa si pasa por delante.
  const GU = { uZoneA: U.uZoneA, uK: { value: 0 }, uDim: U.uDim, uBeat: U.uBeat, uBurst: U.uBurst };
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: GU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vQ; void main() { vQ = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `precision highp float; uniform vec3 uZoneA; uniform float uK, uDim, uBeat, uBurst; varying vec2 vQ;
      void main() { float q = length(vQ), r = q * 1.5;
        float g = (exp(-r * r / 0.055) * 2.4 + exp(-r * r / 0.30) * 0.35 + exp(-r / 0.35) * 0.14) * (1.0 - smoothstep(0.65, 1.0, q));
        gl_FragColor = vec4(mix(uZoneA, vec3(1.0), 0.55) * g * uK * uDim * (1.0 + 0.08 * uBeat + 0.5 * uBurst), 1.0); ${ctx.shaders.OUTPUT} }` }));
  glow.frustumCulled = false; glow.renderOrder = 4; glow.scale.setScalar(1.5); foco.add(glow);
  // v44 · DOS CABEZAS MÓVILES en la misma barra del techo (Nacho, 7 dic: «que sea muy muy espectacular»). Cada una es un aparato
  // (carcasa + lente) que gira, y su haz es un cono de verdad: en cada píxel se calcula cuánto aire iluminado atraviesa la mirada
  // (la cuerda del rayo dentro del cono), así que tiene borde, grosor y se ve bien desde dentro. Caen DETRÁS de ella (el suelo
  // entre Lucía y el fondo): nunca la tocan, no hay que iluminarla con ellos, y de frente se cruzan en X a su espalda.
  // Solo se encienden cuando el tramo aprieta (uHot), en el cambio de tramo (un abanico que se abre) y en la fiesta del final.
  const MH = TOP && (globalThis.__LUCIA_MH ?? 1) ? (() => {
    const zc = meta.ceil ?? 6.2, cy = LAMP.y - LAX.y * 0.20, C = globalThis.__LUCIA_MHC ?? 0.036, DOWN = new THREE.Vector3(0, -1, 0);
    const body = new THREE.ShaderMaterial({ uniforms: { uZoneA: U.uZoneA, uDim: U.uDim },
      vertexShader: 'varying vec3 vN; void main() { vN = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `precision highp float; uniform vec3 uZoneA; uniform float uDim; varying vec3 vN;
        void main() { float f = pow(1.0 - abs(normalize(vN).z), 3.0); gl_FragColor = vec4(vec3(0.010, 0.0105, 0.012) + (vec3(0.025) + uZoneA * 0.05) * f * uDim, 1.0); ${ctx.shaders.OUTPUT} }` });
    const mk = (sx, at) => {
      const A = at ? new THREE.Vector3(...at) : new THREE.Vector3(LAMP.x + sx * 1.3, cy, zc - 0.42), ax = new THREE.Vector3(0, 0, -1), tg = new THREE.Vector3(sx, 3.5, 0);
      const u = { uA: { value: A }, uAx: { value: ax }, uC: { value: C }, uL: { value: 7 }, uK: { value: 0 }, uCamS: U.uCamS, uZoneA: U.uZoneA, uDim: U.uDim, uLocal: { value: new THREE.Matrix4() }, uT: SU.uT };
      const cg = new THREE.ConeGeometry(1, 1, 40, 1, true); cg.translate(0, -0.5, 0);      // vértice en el origen, boca en y = −1
      const beam = new THREE.Mesh(cg, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide,
        vertexShader: 'uniform mat4 uLocal; varying vec3 vS; void main() { vS = (uLocal * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `precision highp float; uniform vec3 uA, uAx, uCamS, uZoneA; uniform float uC, uL, uK, uDim, uT; varying vec3 vS;
          void main() { vec3 d = normalize(vS - uCamS), co = uCamS - uA;
            float c2 = 1.0 / (1.0 + uC * uC), da = dot(d, uAx), ca = dot(co, uAx);
            float qa = da * da - c2, qb = da * ca - c2 * dot(d, co), qc = ca * ca - c2 * dot(co, co), disc = qb * qb - qa * qc;
            if (disc <= 0.0) discard; qa = abs(qa) < 1e-6 ? (qa < 0.0 ? -1e-6 : 1e-6) : qa;
            float qq = -(qb + (qb < 0.0 ? -1.0 : 1.0) * sqrt(disc)), r1 = qq / qa, r2 = abs(qq) > 1e-9 ? qc / qq : r1; if (r1 > r2) { float t = r1; r1 = r2; r2 = t; }
            float ta, tb;
            if (qa < 0.0) { if (ca + da * 0.5 * (r1 + r2) <= 0.0) discard; ta = r1; tb = r2; }
            else if (ca + da * (r2 + 1.0) > 0.0) { ta = r2; tb = 1e4; } else if (ca + da * (r1 - 1.0) > 0.0) { ta = -1e4; tb = r1; } else discard;
            if (abs(da) > 1e-5) { float h0 = (0.12 - ca) / da, h1 = (uL - ca) / da; ta = max(ta, min(h0, h1)); tb = min(tb, max(h0, h1)); }      // del aparato al suelo
            ta = max(ta, 0.0); if (tb <= ta) discard;
            float tm = 0.5 * (ta + tb), hm = max(ca + da * tm, 0.12); vec3 pm = co + d * tm; float rho = sqrt(max(dot(pm, pm) - hm * hm, 0.0)), q = rho / (uC * hm);
            float prof = pow(max(1.0 - q * q, 0.0), 0.7), w = uC * hm, b = (tb - ta) / w * prof * (0.55 / (0.35 + hm));      // la cuerda, en diámetros; más viva junto al aparato
            b = min(b, 9.0) * (0.86 + 0.14 * sin(hm * 5.0 - uT * 1.3)) * (1.0 - smoothstep(uL - 0.5, uL, hm) * 0.5);
            b *= smoothstep(0.7, 2.8, tm);      // el aire pegado a la cámara no vela el plano (de espaldas la cámara queda entre los haces)
            gl_FragColor = vec4(mix(uZoneA, vec3(1.0), 0.10) * b * uK * uDim, 1.0); ${ctx.shaders.OUTPUT} }` }));
      beam.frustumCulled = false; beam.renderOrder = 5; beam.visible = false; stage.add(beam);
      const pool = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: 'varying vec2 vQ; void main() { vQ = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `precision highp float; uniform vec3 uZoneA; uniform float uK, uDim; varying vec2 vQ;
          void main() { float r = length(vQ); gl_FragColor = vec4(mix(uZoneA, vec3(1.0), 0.30) * (exp(-r * r * 5.5) * 0.85 + exp(-r * r * 1.6) * 0.16) * (1.0 - smoothstep(0.8, 1.0, r)) * uK * uDim, 1.0); ${ctx.shaders.OUTPUT} }` }));
      pool.frustumCulled = false; pool.renderOrder = 3; pool.visible = false; stage.add(pool);
      const head = new THREE.Group(); head.position.copy(A); head.visible = false; stage.add(head);
      const hm = (geo, y, rx) => { const m = new THREE.Mesh(geo, body); m.position.y = y; if (rx) m.rotation.x = rx; head.add(m); };
      hm(new THREE.CylinderGeometry(0.085, 0.10, 0.30, 28, 1, true), 0.15); hm(new THREE.CircleGeometry(0.085, 28), 0.30, -Math.PI / 2); hm(new THREE.TorusGeometry(0.10, 0.018, 8, 32), 0.0, Math.PI / 2);
      const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, zc - A.z - 0.06), body); yoke.position.set(A.x, A.y, (zc + A.z) / 2 + 0.02); yoke.visible = false; stage.add(yoke);
      const eye = new THREE.Mesh(new THREE.CircleGeometry(0.085, 28), new THREE.ShaderMaterial({ uniforms: u,
        vertexShader: `varying vec2 vQ; varying float vMu; void main() { vQ = position.xy / 0.085; vec4 w = modelMatrix * vec4(position, 1.0);
          vMu = dot(normalize(cameraPosition - w.xyz), normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0))); gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: `precision highp float; uniform vec3 uZoneA; uniform float uK, uDim; varying vec2 vQ; varying float vMu;
          void main() { float r = length(vQ), mu = max(vMu, 0.0); gl_FragColor = vec4(mix(uZoneA, vec3(1.0), 0.6) * (0.35 + 5.0 * pow(mu, 24.0)) * (1.0 - 0.4 * r * r) * (0.25 + uK) * uDim, 1.0); ${ctx.shaders.OUTPUT} }` }));
      eye.rotation.x = Math.PI / 2; eye.position.y = -0.005; head.add(eye);
      return { sx, A, ax, tg, u, beam, pool, head, yoke,
        aim(k) { ax.copy(tg).sub(A); const L = ax.length(); ax.multiplyScalar(1 / L); u.uL.value = L; u.uK.value = k;
          const on = k > 0.004; beam.visible = pool.visible = on; head.visible = yoke.visible = true;
          head.quaternion.setFromUnitVectors(DOWN, ax);
          if (!on) return;
          beam.position.copy(A); beam.quaternion.copy(head.quaternion); beam.scale.set(C * (L + 0.4) * 1.08, L + 0.4, C * (L + 0.4) * 1.08); beam.updateMatrix(); u.uLocal.value.copy(beam.matrix);
          const r = C * L * 2.6; pool.position.set(tg.x, tg.y, 0.012); pool.scale.set(r, r / Math.max(0.3, -ax.z), 1); pool.rotation.z = Math.atan2(-ax.x, ax.y); } };
    };
    return { a: mk(-1), b: mk(1), x: NAVE ? [[-2.2, 7.7], [2.2, 7.7], [-2.9, 10.6], [2.9, 10.6]].map(([x, y]) => mk(Math.sign(x), [x, y, zc - 0.42])) : [], ph: 0, kick: 0, was: 0, k: 0 };
  })() : null;
  const lv = new THREE.Vector3(), lq = new THREE.Quaternion(), lq2 = new THREE.Quaternion();
  // (Por defecto, modo 'ambos': el HALO radial va detrás de ella en todos los planos y estos haces horizontales se suman solo
  //  cuando el tramo aprieta —uHot—: en un sprint de perfil, la luz le pasa por los lados. __LUCIA_SIDEMODE = 'halo' | 'haces' para comparar.)
  // DE PERFIL (Nacho, 5 dic: «de perfil los halos no me gustan, quiero algo más espectacular, del mismo estilo que de frente»).
  // La misma luz del fondo del pasillo, vista de lado: no es un halo, son HACES casi horizontales que vienen de detrás de ella
  // (la fuente queda fuera de cuadro, a su espalda) y cruzan la imagen; más vivos hacia la luz. Dos planos a lo largo del pasillo:
  // uno DETRÁS de Lucía (ella lo tapa: queda recortada, y su cuerpo deja una estela de sombra por delante) y otro DELANTE, más
  // tenue y más blando (aire entre la cámara y ella: profundidad). Se colocan al lado contrario de la cámara cada fotograma.
  const SIDE = (front) => {
    const gq = new THREE.BufferGeometry();
    gq.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -9, -0.3, 0, 16, -0.3, 0, 16, 5.4, 0, -9, 5.4]), 3)); gq.setIndex([0, 1, 2, 0, 2, 3]);
    const su = { ...SU, uK: { value: 0 }, uFr: { value: front ? 1 : 0 }, uBody: { value: new THREE.Vector3(0.05, 0.16, 1.80) },
      uSrc: { value: new THREE.Vector2(26.0, 1.45) }, uAe: { value: new THREE.Vector3(0, 0.0078, 1) } };      // de dónde salen los haces · pendiente central, anchura del abanico y escala del grano
    const m = new THREE.Mesh(gq, new THREE.ShaderMaterial({
      uniforms: su, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vQ; void main() { vQ = position.yz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `precision highp float; uniform vec3 uZoneA, uBody, uAe; uniform vec2 uSrc; uniform float uK, uT, uBeat, uBurst, uHot, uDim, uFr; varying vec2 vQ;
        float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
        float n1(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h1(i), h1(i + 1.0), f); }
        void main() {
          vec2 src = uSrc;                                               // la luz, al fondo del pasillo (con el foco: su sitio de verdad)
          float dx = src.x - vQ.x, a = (vQ.y - src.y) / dx;              // pendiente del rayo que pasa por aquí
          float ae = a - uAe.x, env = exp(-ae * ae / uAe.y), fog = exp(-ae * ae / (uAe.y * 1.6)) * (1.0 - uFr), af = a * uAe.z;
          env *= smoothstep(0.0, 1.2, dx);                               // detrás del foco no hay haces
          float rays = n1(af * 95.0 + uT * 0.07) * n1(af * 240.0 - uT * 0.10 + 3.0) * (0.55 + 0.45 * n1(af * 560.0 + uT * 0.04));
          rays = pow(rays, mix(1.7, 1.2, uFr)) * mix(4.2, 1.5, uFr);
          rays *= 0.62 + 0.38 * n1(vQ.x * 0.8 - uT * 0.5 + af * 300.0);    // el aire no es parejo: cada haz respira a lo largo
          // a lo largo: más luz hacia la fuente; por delante de ella se va apagando
          float along = smoothstep(-8.0, -0.5, vQ.x) * mix(0.40, 1.15, smoothstep(-2.2, 2.6, vQ.x));
          // su sombra en el aire: una estela oscura por delante del cuerpo, que se cierra con la distancia
          float zb = vQ.y + (src.y - vQ.y) * clamp((uBody.x - vQ.x) / dx, 0.0, 1.0);
          float ahead = smoothstep(0.10, -0.55, vQ.x - uBody.x);
          float band = smoothstep(uBody.y - 0.10, uBody.y + 0.25, zb) * (1.0 - smoothstep(uBody.z - 0.22, uBody.z + 0.10, zb));
          float shade = 1.0 - (1.0 - uFr) * 0.88 * ahead * band * exp(-(uBody.x - vQ.x) / 4.5);
          float low = smoothstep(0.22, 1.15, vQ.y);
          vec3 col = (mix(uZoneA, vec3(1.0), 0.30) * fog * 0.10 + mix(uZoneA, vec3(1.0), 0.18) * rays * env) * along * shade * low;
          gl_FragColor = vec4(col * uK * uDim * mix(1.0, 0.20, uFr) * (1.0 + 0.10 * uBeat + 0.5 * uBurst), 1.0); ${ctx.shaders.OUTPUT} }`,
    }));
    m.frustumCulled = false; m.renderOrder = front ? 7 : 4; stage.add(m); return { m, su };
  };
  const sideB = SIDE(false), sideF = SIDE(true);
  // polvo en el aire: motas que solo se ven donde les da la luz; el mundo pasa hacia atrás, y ellas con él
  // v43: con el cañón del techo, además, MOTAS dentro de la columna de luz (caen despacio, entran y salen del haz y solo ahí brillan)
  const ND0 = 520, ND1 = ND0 + (TOP ? 440 : 0), ND = ND1 + (MH ? 280 : 0), dp = new Float32Array(ND * 3), ds = new Float32Array(ND), dm = new Float32Array(ND);
  { let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < ND0; i++) { dp[i * 3] = (rnd() * 2 - 1) * 2.6; dp[i * 3 + 1] = rnd() * 16; dp[i * 3 + 2] = 0.25 + rnd() * 3.0; ds[i] = rnd(); }
    for (let i = ND0; i < ND1; i++) { dp[i * 3] = (rnd() * 2 - 1) * 0.95; dp[i * 3 + 1] = -1.3 + rnd() * 3.4; dp[i * 3 + 2] = 0.2 + rnd() * 5.2; ds[i] = rnd(); dm[i] = 1; }
    for (let i = ND1; i < ND; i++) { dp[i * 3] = rnd(); dp[i * 3 + 1] = rnd() * 6.2832; dp[i * 3 + 2] = Math.sqrt(rnd()) * 0.92; ds[i] = rnd(); dm[i] = 2 + (i & 1); } }      // v45 · motas dentro de cada haz móvil: (a lo largo, ángulo, radio)
  SU.uMhA = { value: MH ? [MH.a.A, MH.b.A] : [new THREE.Vector3(), new THREE.Vector3()] }; SU.uMhAx = { value: MH ? [MH.a.ax, MH.b.ax] : [new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 0, -1)] };
  SU.uMhL = { value: [7, 7] }; SU.uMhC = { value: MH ? MH.a.u.uC.value : 0.04 }; SU.uMhK = { value: 0 };
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3)); dg.setAttribute('aS', new THREE.BufferAttribute(ds, 1)); dg.setAttribute('aM', new THREE.BufferAttribute(dm, 1));
  const dust = new THREE.Points(dg, new THREE.ShaderMaterial({
    uniforms: SU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float aS, aM; uniform float uDrift, uT, uPx, uSunK, uLampD2, uLampC, uLampE, uLampTop, uMhC, uMhK; uniform vec3 uLamp, uLampAx; uniform vec3 uMhA[2], uMhAx[2]; uniform float uMhL[2]; varying float vA;
      void main() { vec3 p = position; float mh = step(1.5, aM);
        if (mh > 0.5) { vec3 A = aM > 2.5 ? uMhA[1] : uMhA[0], ax = aM > 2.5 ? uMhAx[1] : uMhAx[0]; float L = aM > 2.5 ? uMhL[1] : uMhL[0];
          float h = 0.6 + fract(position.x + uT * 0.02 * (0.5 + aS)) * (L - 0.7); vec3 e1 = normalize(cross(ax, vec3(1.0, 0.0, 0.0))), e2 = cross(ax, e1);
          p = A + ax * h + (e1 * cos(position.y) + e2 * sin(position.y)) * position.z * uMhC * h; }
        else { if (aM > 0.5) p.z = 0.2 + mod(p.z - 0.2 - uT * 0.035 * (0.5 + aS), 5.2); else p.y = mod(p.y + uDrift * (0.6 + 0.8 * aS), 16.0) - 3.2;
          p.x += 0.12 * sin(uT * 0.31 + aS * 40.0); p.z += 0.10 * sin(uT * 0.23 + aS * 91.0); }
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        float lit = exp(-(p.x * p.x + (p.z - 1.7) * (p.z - 1.7) * 0.6) / 2.2);                       // más vivas cerca del eje de la luz
        if (uSunK > 0.5) { vec3 ld = p - uLamp; float d2 = dot(ld, ld), c = dot(ld * inversesqrt(d2), uLampAx);      // con el foco: donde les da su luz
          lit = uLampTop > 0.5 ? step(0.0, c) / (1.0 + pow(sqrt(max(1.0 - c * c, 0.0)) / max(c, 1e-3) / uLampC, uLampE)) * min(uLampD2 / d2, 5.0) * (aM > 0.5 ? 1.5 * (0.55 + 0.45 * sin(uT * 1.7 + aS * 50.0)) : 0.8)
            : smoothstep(0.60, 0.97, c) * min(uLampD2 / d2, 4.0) * 0.8; }
        if (mh > 0.5) lit = uMhK * 2.4 * pow(max(sin(uT * 2.3 + aS * 97.0), 0.0), 3.0) * (1.0 - position.z * position.z);
        if (aM > 0.5 && uSunK < 0.5) lit = 0.0;
        vA = lit * (0.35 + 0.65 * aS) * smoothstep(-3.2, -1.6, p.y) * smoothstep(12.8, 9.0, p.y) * smoothstep(0.5, 1.6, -mv.z);
        { vec4 b = modelViewMatrix * vec4(0.0, 0.05, 1.1, 1.0); vec2 q = mv.xy * (b.z / mv.z) - b.xy; vA *= 1.0 - step(b.z - 0.1, mv.z) * (1.0 - smoothstep(0.55, 0.80, abs(q.x))) * (1.0 - smoothstep(1.10, 1.35, abs(q.y))); }      // ninguna mota pasa por delante de ella (una se le paraba en el pecho)
        gl_PointSize = uPx * (1.2 + 2.6 * aS) / max(-mv.z, 0.6); }`,
    fragmentShader: `precision highp float; uniform vec3 uZoneA; uniform float uDk, uDim; varying float vA;
      void main() { vec2 c = gl_PointCoord - 0.5; float a = exp(-dot(c, c) * 14.0) * vA; if (a < 0.004) discard;
        gl_FragColor = vec4(mix(uZoneA, vec3(1.0), 0.55) * a * 0.55 * uDk * uDim, 1.0); ${ctx.shaders.OUTPUT} }`,
  }));
  dust.frustumCulled = false; dust.renderOrder = 6; stage.add(dust);
  // FINAL DE CLASE (v32): dos FUENTES DE CHISPAS de luz a los lados de la cinta, un poco por detrás de ella, como las de un
  // escenario al acabar el concierto. No son objetos: son puntos de luz que suben, se abren y caen. Solo existen mientras
  // dura la fiesta (`party`); cada chispa repite su vuelo con su propio desfase.
  const NS = 640, sp = new Float32Array(NS * 3), sr = new Float32Array(NS * 4);
  { let sd = 91; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < NS; i++) { sr[i * 4] = rnd(); sr[i * 4 + 1] = rnd(); sr[i * 4 + 2] = rnd(); sr[i * 4 + 3] = i % 2 ? 1 : -1; } }
  const sgm = new THREE.BufferGeometry(); sgm.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sgm.setAttribute('aR', new THREE.BufferAttribute(sr, 4));
  const PU = { uZoneA: U.uZoneA, uPT: { value: 0 }, uParty: { value: 0 }, uPx: SU.uPx };
  const sparks = new THREE.Points(sgm, new THREE.ShaderMaterial({
    uniforms: PU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 aR; uniform float uPT, uParty, uPx; varying float vA; varying float vHot;
      void main() {
        float life = 1.25 + 0.9 * aR.x, t0 = uPT - aR.y * life, tt = mod(t0, life);
        float born = step(0.0, t0);                                            // las primeras salen escalonadas, no todas a la vez
        vec3 o = vec3(aR.w * 1.42, 0.55, 0.06);
        vec3 v = vec3(-aR.w * (0.05 + 0.75 * aR.z) + 0.5 * (aR.x - 0.5), 1.1 * (aR.y - 0.5), 4.4 + 2.4 * aR.z);
        vec3 p = o + v * tt + vec3(0.0, 0.0, -4.6) * tt * tt;
        p.z = max(p.z, 0.02);
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        float u = tt / life;
        vA = born * uParty * (1.0 - u * u) * smoothstep(0.0, 0.04, u) * (0.45 + 0.55 * fract(aR.z * 37.0 + uPT * (6.0 + 9.0 * aR.x)));      // titilan
        vHot = 1.0 - u;
        gl_PointSize = uPx * (1.6 + 2.8 * aR.z) * (0.7 + 0.5 * vHot) / max(-mv.z, 0.6); }`,
    fragmentShader: `precision highp float; uniform vec3 uZoneA; varying float vA; varying float vHot;
      void main() { vec2 c = gl_PointCoord - 0.5; float a = exp(-dot(c, c) * 16.0) * vA; if (a < 0.004) discard;
        gl_FragColor = vec4(mix(mix(uZoneA, vec3(1.0, 0.86, 0.62), 0.55), vec3(1.0), 0.75 * vHot * vHot) * a * 2.4, 1.0); ${ctx.shaders.OUTPUT} }`,
  }));
  sparks.frustumCulled = false; sparks.renderOrder = 8; sparks.visible = false; stage.add(sparks);
  let hot = 0, chase = 0, airX = 1, airX0 = false;
  // ── v41 · EL REFLEJO DE LUCÍA EN EL SUELO. El suelo es pulido (refleja las hojas y el foco): le faltaba ella. Una pasada más
  // del cuerpo, pequeña, vista desde la cámara espejo; el suelo la toma con el desenfoque de su satinado. Solo se hace cuando su
  // reflejo cae dentro del cuadro (de frente, con la cámara de la app, no cae: no cuesta nada). __LUCIA_REFL = 0 lo apaga.
  const RS = 640, reflRT = new THREE.WebGLRenderTarget(RS, RS, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  U.uRefl.value = reflRT.texture;
  const vcam = new THREE.PerspectiveCamera(), fr = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere(new THREE.Vector3(), 1.2);
  const fn = new THREE.Vector3(), fp = new THREE.Vector3(), r1 = new THREE.Vector3(), r2 = new THREE.Vector3(), r3 = new THREE.Vector3(), cc = new THREE.Color();
  const mirror = (v, isDir) => { if (!isDir) v.sub(fp); v.addScaledVector(fn, -2 * v.dot(fn)); if (!isDir) v.add(fp); return v; };
  const reflect = (s) => {
    const rn = ctx.renderer, cam = ctx.camera, on = Math.min(1, Math.max(0, globalThis.__LUCIA_REFL ?? 1)), mesh = s.body?.mesh;
    U.uReflK.value.x = 0; if (!rn || !mesh || on < 0.01 || lite > 0 || !(s.refl ?? 1)) return;      // s.refl: la escena dice en qué planos se ve (v43)
    fn.set(0, 0, 1).transformDirection(stage.matrixWorld); fp.set(0, 0, 0).applyMatrix4(stage.matrixWorld);       // el plano del suelo, en el mundo
    cam.updateMatrixWorld(); r1.setFromMatrixPosition(cam.matrixWorld);
    if (r1.clone().sub(fp).dot(fn) < 0.03) return;                                                                 // cámara a ras o por debajo del suelo
    if (!nave) {
    sph.center.set(s.actor.position.x, s.actor.position.y, 1.05).applyMatrix4(stage.matrixWorld); mirror(sph.center, false);
    fr.setFromProjectionMatrix(pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); if (!fr.intersectsSphere(sph)) return; }      // su reflejo no entra en cuadro
    r2.set(0, 0, -1).transformDirection(cam.matrixWorld).add(r1); r3.set(0, 1, 0).transformDirection(cam.matrixWorld);
    vcam.position.copy(mirror(r1, false)); vcam.up.copy(mirror(r3, true)); vcam.lookAt(mirror(r2, false));
    vcam.projectionMatrix.copy(cam.projectionMatrix); vcam.projectionMatrixInverse.copy(cam.projectionMatrixInverse); vcam.updateMatrixWorld();
    U.uReflM.value.multiplyMatrices(vcam.projectionMatrix, vcam.matrixWorldInverse);
    U.uReflK.value.set(on, RS * cam.projectionMatrix.elements[5] * 0.5, s.actor.position.x, s.actor.position.y);
    const rt0 = rn.getRenderTarget(), a0 = rn.getClearAlpha(), ac = rn.autoClear, xr = rn.xr.enabled; rn.getClearColor(cc);
    rn.xr.enabled = false; rn.autoClear = true; rn.setClearColor(0x000000, 0); rn.setRenderTarget(reflRT); rn.clear();
    if (nave) { // la nave entera en el suelo mojado: sin niebla (va en el suelo) ni velos
      const hid = [nave.floor, haze, dust, sparks, glow].filter((o) => o.visible), n0 = U.uAirN.value, k0 = U.uFanK.value, c0 = U.uCamS.value.clone(); for (const o of hid) o.visible = false;
      U.uAirN.value = 0; U.uFanK.value = 0; U.uCamS.value.copy(vcam.position).applyMatrix4(inv); U.uRefl.value = null; rn.render(stage, vcam); U.uRefl.value = reflRT.texture;
      U.uAirN.value = n0; U.uFanK.value = k0; U.uCamS.value.copy(c0); for (const o of hid) o.visible = true;
    } else rn.render(mesh, vcam);
    rn.setRenderTarget(rt0); rn.setClearColor(cc, a0); rn.autoClear = ac; rn.xr.enabled = xr;
  };
  const inv = new THREE.Matrix4();
  // en la nave, el reflejo y la niebla se pintan justo antes del fotograma, con la cámara YA en su sitio (antes iban con la del fotograma
  // anterior: en cada corte de plano había uno con el reflejo del plano viejo)
  let pend = null; const bs = new THREE.Vector2(), antes = (rn, sc, cam, rt) => {
    if (cam !== ctx.camera || !pend) return; inv.copy(stage.matrixWorld).invert(); U.uCamS.value.setFromMatrixPosition(cam.matrixWorld).applyMatrix4(inv);
    reflect(pend); if (rt) bs.set(rt.width, rt.height); else rn.getDrawingBufferSize(bs); SU.uPx.value = bs.y * 0.012; U.uPxH.value = bs.y; nave.air(rn, cam, bs.x, bs.y); };
  if (nave) ctx.scene.onBeforeRender = antes;
  let scroll = 0;
  return {
    update(f, s) {
      stage.updateMatrixWorld();
      inv.copy(stage.matrixWorld).invert();
      U.uCamS.value.copy(ctx.camera.position).applyMatrix4(inv);
      scroll = (scroll + (s.v / 3.6) * f.dt) % 47;          // 47 = 100 × el paso de las marcas
      { // contraluz: de frente se ve entero; con la cámara de lado el halo (un plano) se apaga y queda la luz sobre ella
        const st = Math.min(1, Math.max(0, globalThis.__LUCIA_STAGE ?? 1)), cs = U.uCamS.value;
        // el halo va SIEMPRE detrás de ella visto desde la cámara (como relumbraría un director cada plano): un plano que
        // gira con la cámara alrededor de Lucía; de frente queda lejos (5,15 m) y de lado se acerca (1,35 m: antes de las hojas)
        const bx = s.actor.position.x, byy = s.actor.position.y, ddx = bx - cs.x, ddy = byy - cs.y, dc = Math.max(0.5, Math.hypot(ddx, ddy)), ux = ddx / dc, uy = ddy / dc;
        const lt = Math.min(1, Math.max(0, (Math.abs(ux) - 0.25) / 0.55));
        // v28: … y también en ALTURA. El centro del halo va en la línea que sale de la cámara y pasa por su pecho (1,52 m):
        // con la cámara alta (planos generales, grúa) el halo de antes se quedaba arriba, «en la pared, no detrás de ella».
        // Desde arriba la línea baja hacia el suelo: el plano se acerca lo justo para que el centro no se hunda, y con la
        // cámara casi cenital (el halo sería un plano visto de canto) se apaga.
        const slope = (1.52 - cs.z) / dc, D = Math.max(0.8, Math.min(5.15 + (1.35 - 5.15) * lt * lt * (3 - 2 * lt), slope < -0.01 ? 0.57 / -slope : 99));
        SU.uCy.value = 1.52 + slope * D; const steep = 1 - Math.min(1, Math.max(0, (-slope - 0.45) / 0.35));
        back.position.set(bx + ux * D, byy + uy * D, 0); back.rotation.z = Math.atan2(-ux, uy); SU.uSc.value = 0.443 * (dc + D) / dc;
        const mode = globalThis.__LUCIA_SIDEMODE || 'ambos', fr = mode === 'haces' ? Math.min(1, Math.max(0, (uy - 0.80) / 0.14)) : 1;
        const solOn = (envU.uSun?.value || 0) > 0.001;
        envU.uStage.value = st; SU.uK.value = st * fr * steep * (1 - 0.45 * lt * Math.min(1, U.uHot.value * 1.3));
        // v38 · FOCO FIJO (Nacho, 6 dic: «no es luz fija al fondo de la sala porque ella tiene destellos detrás»): el halo ya NO
        // gira con la cámara. Es un plano quieto al fondo del pasillo, 5,15 m detrás de ella (donde estaba visto de frente):
        // de tres cuartos se ve desplazado hacia el fondo, desde arriba queda por encima de ella, de lado se ve de canto (y se
        // apaga: ahí mandan los haces) y con la cámara a su espalda no está en cuadro. Nada de destellos «detrás de ella» por norma.
        // v40 · con el FOCO no hay planos de destellos: la pared, la lámpara y la niebla (en el sombreador de la sala) lo hacen todo
        SU.uDk.value = solOn && TOP ? st * (globalThis.__LUCIA_MOTAS ?? 1) : SU.uK.value;      // el polvo: con el cañón del techo, las motas dentro del haz
        if (solOn) SU.uK.value = 0;
        foco.visible = solOn;
        if (solOn) { lv.copy(cs).sub(LAMP); const dl = Math.max(0.5, lv.length()), mu = Math.max(0, lv.dot(LAX) / dl);
          glow.position.copy(LAMP).addScaledVector(lv, 0.5 / dl); glow.quaternion.copy(stage.getWorldQuaternion(lq).invert().multiply(ctx.camera.getWorldQuaternion(lq2)));
          GU.uK.value = st * Math.pow(mu, TOP ? 40 : 2.5) * (globalThis.__LUCIA_GLOW ?? 1); glow.visible = GU.uK.value > 0.003; }
 U.uAirT.value = (U.uAirT.value + f.dt * 0.004) % 64;
        { // la cámara se adapta: con la lámpara en cuadro cierra el diafragma; sin ella (de perfil, de espalda) lo abre y los haces del aire se ven más
          lv.set(0, 0, -1).applyQuaternion(ctx.camera.getWorldQuaternion(lq2)).transformDirection(inv); const tl = lq.set(LAMP.x - cs.x, LAMP.y - cs.y, LAMP.z - cs.z, 0);
          const c = (lv.x * tl.x + lv.y * tl.y + lv.z * tl.z) / Math.max(0.5, Math.hypot(tl.x, tl.y, tl.z)), kx = Math.min(1, Math.max(0, (0.92 - c) / 0.37));
          const kb = Math.min(1, Math.max(0, -c / 0.7)), want = 1 + (globalThis.__LUCIA_AIRX ?? 0.9) * kx * kx * (3 - 2 * kx) * (1 - 0.8 * kb * kb * (3 - 2 * kb)); airX += (want - airX) * (airX0 ? 1 - Math.exp(-f.dt * 2.5) : 1); airX0 = true;
          U.uAirK.value = solOn ? (globalThis.__LUCIA_AIR ?? (TOP ? 0.06 : 0.0048)) * st * (TOP ? 1 : airX) : 0; } SU.uSunK.value = solOn ? 1 : 0;
        for (let i = 0; i < meta.blades.length; i++) U.uBladeK.value[i].x = solOn && meta.blades[i][1] > YW ? 0 : 14;      // las hojas de detrás de la pared no se reflejan
        { // la dirección del foco para el cuerpo de Lucía (mundo): de su pecho a la lámpara
          lv.set(LAMP.x - s.actor.position.x, LAMP.y - s.actor.position.y, LAMP.z - 1.3).normalize().transformDirection(stage.matrixWorld); envU.uSunDir.value.copy(lv); }
        back.visible = SU.uK.value > 0.002; dust.visible = st > 0.002;
        const lat = Math.abs(cs.x) / Math.max(0.5, Math.hypot(cs.x, cs.y)), sd = (solOn ? 0 : mode === 'halo' ? 0 : mode === 'ambos' ? 0.08 + 0.50 * Math.min(1, U.uHot.value * 1.3) : 1) * st * Math.min(1, Math.max(0, (lat - 0.50) / 0.30)), sg = cs.x >= 0 ? 1 : -1;
        sideB.su.uK.value = sd; sideF.su.uK.value = sd; sideB.m.visible = sideF.m.visible = sd > 0.002;
        sideB.m.position.x = -1.40 * sg; sideF.m.position.x = Math.min(1.05, Math.abs(cs.x) * 0.45) * sg;
        const by = s.actor.position.y; sideB.su.uBody.value.x = by; sideF.su.uBody.value.x = by;
        SU.uT.value += f.dt; SU.uDrift.value = (SU.uDrift.value + (0.05 + (s.v / 3.6) * 0.55) * f.dt) % 1600;
        SU.uPx.value = ctx.renderer ? ctx.renderer.getDrawingBufferSize(new THREE.Vector2()).y * 0.012 : 12;
        U.uBladeK.value[iGate].x = solOn ? 0 : 20 * st;
      }
      U.uScroll.value = scroll;
      U.uGloss.value = globalThis.__LUCIA_GLOSS ?? 0.012;
      U.uBNo.value.set(Math.floor(Math.random() * 64), Math.floor(Math.random() * 64), globalThis.__LUCIA_AIRJ ?? (AIRANI ? 0.0 : 0.9), globalThis.__LUCIA_AIRB ?? -3); U.uAniW.value = (globalThis.__LUCIA_ANIW ?? 2) / 512;
      // MODO LIGERO (evento 'lite' { level } del motor, apagado de serie; __LUCIA_LITE en el laboratorio): antes de bajar la resolución,
      // menos niebla y sin reflejo. 1 = 4 tramos y sin reflejo de Lucía en el suelo · 2 = 2 tramos.
      lite = Math.min(2, Math.max(0, Math.round(globalThis.__LUCIA_LITE ?? s.lite ?? 0))); U.uAirN.value = globalThis.__LUCIA_AIR0 ? 0 : Math.min(NAIR, [NAIR, 4, 2][lite]);
      for (let i = 0; i < 2; i++) U.uFoot.value[i].set(s.feet[i][0] + s.actor.position.x, s.feet[i][1] + s.actor.position.y, s.feet[i][2], 0);
      // sombra del cuerpo bajo la luz principal: sus segmentos y la dirección de la luz, en los ejes de la sala
      if (s.body?.segments && U.uCine.value > 0.001) {
        const sg = s.body.segments();
        for (let i = 0; i < NSEG && i < sg.length; i++) { U.uSegA.value[i].copy(sg[i].pa).applyMatrix4(inv); U.uSegB.value[i].copy(sg[i].pb).applyMatrix4(inv); U.uSegR.value[i] = sg[i].r; }
        // … y bajo el FOCO: cada cápsula vista desde la lámpara (u, w = desvío por metro de fondo; y su distancia), más la caja que las encierra
        { let u0 = 1e9, u1 = -1e9, w0 = 1e9, w1 = -1e9, dm = 1e9;
          for (let i = 0; i < NLS && i < sg.length; i++) { const r = sg[i].r; U.uLsR.value[i] = r;
            for (const [src, dst] of [[sg[i].pa, U.uLsA.value[i]], [sg[i].pb, U.uLsB.value[i]]]) { lv.copy(src).applyMatrix4(inv); const dy = Math.max(0.5, LAMP.y - lv.y), u = (lv.x - LAMP.x) / dy, w = (lv.z - LAMP.z) / dy, m = (r + 0.03) / dy;
              dst.set(u, w, dy); u0 = Math.min(u0, u - m); u1 = Math.max(u1, u + m); w0 = Math.min(w0, w - m); w1 = Math.max(w1, w + m); dm = Math.min(dm, dy); } }
          U.uLsBox.value.set(u0, u1, w0, w1); U.uLsD.value = dm - 0.25; }
        const K = U.uKeyRoom.value.copy(U.uKeyDir.value).transformDirection(inv), hl = 1.9 / Math.max(0.2, K.z);      // lo que alarga la sombra de la cabeza sobre el suelo
        U.uShBox.value.set(s.actor.position.x - K.x * hl * 0.5, s.actor.position.y - K.y * hl * 0.5, (hl * 0.5 + 0.55) ** 2, 0);
      }
      U.uGate.value = s.gateFlash;
      U.uBeat.value = f.reducedMotion ? 0 : f.beat;
      U.uGateY.value = s.gateFlash > 0.01 ? (1 - s.gateFlash) * 30 - 3 : -99;
      U.uSpeedK.value = Math.min(1, 0.35 + s.v / 6);
      // música y tramo: cuánto aprieta (por zona), el bombo y la ola (una pasada cada dos tiempos)
      const hz = f.zone === 'sprint' ? 1 : f.zone === 'fast' ? 0.75 : f.zone === 'run' ? 0.3 : 0;
      hot += (((f.reducedMotion || f.status !== 'running') ? 0 : hz) - hot) * (1 - Math.exp(-f.dt * 1.2));
      const party = s.party || 0;                           // final de la clase: la ola de luz a tope aunque el motor ya haya parado
      if (party > 0.004 && !f.reducedMotion) { PU.uPT.value = sparks.visible ? PU.uPT.value + f.dt : 0; PU.uParty.value = party; sparks.visible = true; } else sparks.visible = false;
      chase = (chase + f.dt * (Math.max(90, Math.min(190, f.bpm || 120)) / 120)) % 1;
      U.uHot.value = Math.max(hot, party); U.uChase.value = chase;
      const dim = s.dim ?? 1; U.uDim.value = dim;
      HU.uK.value = 0.05 * dim * (1 + U.uBeat.value * (0.15 + 0.35 * Math.max(hot, party)));
      // el tramo que viene: su color entra por el fondo y avanza hacia ti luz a luz; en el cambio, el estallido
      U.uZoneA.value.copy(s.colNow); U.uNext.value.copy(s.colNext); U.uFront.value = s.front; U.uFrontW.value = s.frontW;
      const bk = globalThis.__LUCIA_BURST ?? 0.2;      // v42: con la sala y la niebla de la v41 el estallido entero blanqueaba la pantalla ~0,4 s (Nacho, en el iPhone: «el inicio es un poco brusco»): se queda en un pulso de luz
      U.uBurst.value = s.burst * bk; U.uTick.value = s.tick; { const a = (s.slope || 0) * Math.PI / 180; U.uTilt.value.set(Math.sin(a), Math.cos(a)); }
      HU.uK.value *= 1 + 5 * s.burst * bk + 0.6 * s.tick;
      if (MH) { // las cabezas móviles: barren al compás (un cruce cada 8 tiempos; cada 4 en sprint y en la fiesta) y se abren en abanico en cada cambio de tramo
        const solOn = (envU.uSun?.value || 0) > 0.001, st = Math.min(1, Math.max(0, globalThis.__LUCIA_STAGE ?? 1)), hp = Math.max(hot, party), rm = f.reducedMotion;
        if (!rm && s.burst > MH.was + 0.25) { MH.kick = 1; MH.ph = 0.5; } MH.was = s.burst;      // el golpe: salen cruzados y se abren de un tirón
        MH.kick = Math.max(0, MH.kick - f.dt / 2.6);
        const want = s.luz ? (solOn && lite === 0 ? Math.max(s.luz.haces, s.luz.ap ? 0 : Math.min(1, MH.kick * 2.2)) : 0) : solOn && lite === 0 ? Math.max(Math.min(1, Math.max(0, (hp - 0.42) / 0.33)), Math.min(1, MH.kick * 2.2)) : 0;
        MH.k += (want - MH.k) * (1 - Math.exp(-f.dt * (want > MH.k ? 9 : 2.2)));
        const bps = Math.max(90, Math.min(190, f.bpm || 120)) / 60;
        if (!rm) MH.ph = (MH.ph + f.dt * bps / (hp > 0.9 ? 4 : 8) * (1 + 2.2 * MH.kick * MH.kick)) % 1;
        if (s.luz) { U.uTub.value = s.luz.tubV; U.uRodaje.value = 1; } const c = Math.cos(MH.ph * 6.2832), sn = Math.sin(MH.ph * 6.2832), kk = (s.luz ? 2.7 : 1) * MH.k * st * (globalThis.__LUCIA_MHK ?? 0.55) * (1 + (rm ? 0 : 0.22 * U.uBeat.value + 0.6 * (s.tick || 0)));      // … y laten con cada golpe de corazón del final
        for (const m of [MH.a, MH.b]) { m.tg.set(m.sx * 1.2 * c, 3.7 + 0.9 * sn * m.sx + 0.5 * Math.sin(MH.ph * 12.5664), 0); m.aim(kk);
          m.head.visible = m.yoke.visible = solOn; }
        MH.x.forEach((m, i) => { const q = MH.ph * 6.2832 + (i >> 1) * 1.7, o = i >> 1; m.tg.set(m.A.x * 0.25 + m.sx * 1.9 * Math.cos(q), m.A.y - 2.2 + 1.8 * Math.sin(q * (o ? 1 : 2)), 0); m.aim(kk * (o ? 0.75 : 0.9)); m.head.visible = m.yoke.visible = solOn; });      // las cuatro del fondo de la nave
        SU.uMhK.value = kk; SU.uMhL.value[0] = MH.a.u.uL.value; SU.uMhL.value[1] = MH.b.u.uL.value;
      }
      nave?.update(f, s, U.uHot.value);
      if (nave) pend = s; else reflect(s);
    },
    dispose() { if (nave && ctx.scene.onBeforeRender === antes) ctx.scene.onBeforeRender = () => {}; nave?.dispose(); envTex.dispose(); reflRT.dispose(); bnTex.dispose(); gobo.dispose(); },
  };
}
