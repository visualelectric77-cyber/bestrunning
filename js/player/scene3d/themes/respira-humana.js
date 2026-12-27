// RITMUP · Lucía humana, solo en la pantalla de respirar (Nacho, 27 dic: «Súbelo a la app, a la pantalla de respiración, solo a esa pantalla»).
// Es la misma Lucía: el esqueleto y la carrera de la robot (lucia2.js); cambian la cabeza, el cuerpo, la ropa y la luz de la piel.
// La robot no se toca: se queda debajo sin pintarse, y vuelve sola si esto no carga o si el móvil no puede con ello.
// Taller, orden de los pasos y créditos: tools/respira-lab/humana/LEEME.md y assets/world/CREDITS.md. Los datos salen de empaqueta.mjs.
import { crear } from './respira-tela.js';
import { breathBeat } from '../../hud-lucia.js';
import { diagMark } from '../../../core/diag.js';
const A = new URL('../../../../assets/world/lucia-humana-1/', import.meta.url).href;

/** Descarga y abre los datos (un gzip con números en diferencias) y las fotos de la piel. No toca la escena. */
export async function cargar(THREE) {
  const T = new THREE.TextureLoader(), foto = (n) => T.loadAsync(A + n + '.webp').then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; });
  const datos = (async () => {
    const r = await fetch(A + 'lucia.bin'); if (!r.ok) throw new Error('humana: ' + r.status);
    const buf = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), L = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, L))), D = {}; let o = 4 + L, g0 = '';
    for (const [g, a, N, w, ent, q] of h.lista) {
      if (g !== g0) { g0 = g; await new Promise((ok) => setTimeout(ok, 0)); }      // a trozos: la clase sigue mientras tanto
      const v = ent ? new Uint16Array(N * w) : new Float32Array(N * w);
      for (let e = 0; e < w; e++, o += N * 2) { const b = new Uint8Array(buf, o, N * 2), [lo, k] = q[e]; let x = 0; for (let i = 0, j = e; i < N; i++, j += w) { const z = b[i] | (b[N + i] << 8); x = (x + ((z >>> 1) ^ -(z & 1))) & 65535; v[j] = ent ? x : lo + x * k; } }
      (D[g] ||= {})[a] = v; }
    return { h, D };
  })();
  const [d, piel, ojo, sonr, cuerpo, zf, zt] = await Promise.all([datos, ...['cabeza-piel', 'cabeza-ojo', 'cabeza-sonrisa', 'cuerpo-h', 'zapa-foto', 'zapas'].map(foto)]);
  return { ...d, piel, ojo, sonr, cuerpo, zf, zt };
}

const PIEL = /* glsl */ `
uniform vec3 uTono; uniform float uVivo;
// luz sobre la piel: el rojo se mete por debajo y dobla la sombra más que el verde y el azul; brillo flojo y doble (piel + sudor)
vec3 pielLuz(vec3 N, vec3 V, vec3 alb, float ao, float grasa) {
  { float fw = fwidth(vRest.x) + fwidth(vRest.y) + fwidth(vRest.z), k = 1.0 - smoothstep(0.0009, 0.0030, fw); if (k > 0.01) N = bump(N, k * (0.00007 * an(vRest * 620.0) + 0.00005 * an(vRest * 240.0))); }
  float nv = clamp(dot(N, V), 0.0, 1.0), fres = 0.028 + 0.972 * pow(1.0 - nv, 5.0), nl = dot(N, uKeyDir);
  vec3 R = reflect(-V, N), w = vec3(0.46, 0.24, 0.17), kw = pow(clamp((nl + w) / (1.0 + w), 0.0, 1.0), vec3(1.25, 1.45, 1.5));
  vec3 sh = pow(vec3(clamp(vSh, 0.0, 1.0)), vec3(0.75, 1.05, 1.15)), aoc = pow(vec3(ao), vec3(0.72, 1.0, 1.08));
  vec3 am = mix(envCol(N, 1.0), vec3(dot(envCol(N, 1.0), LW)), 0.45);
  vec3 c = alb * (uKeyCol * kw * sh * (0.35 + 0.65 * aoc) * 0.92 + am * 1.55 * (0.20 + 0.80 * aoc) + vec3(0.055, 0.050, 0.050) * aoc);
  float so = mix(0.25, 1.0, ao);
  c += uKeyCol * (keySpec(N, V, 11.0) * 0.050 + keySpec(N, V, 48.0) * 0.075 * grasa) * so * vSh;
  c += mix(envCol(R, 0.55), vec3(dot(envCol(R, 0.55), LW)), 0.35) * (fres * 0.55 + 0.035 * grasa) * so;
  c += mix(uZone, vec3(1.0), 0.25) * kick(N, nv) * uRim * 0.30 * so * (0.35 + 0.65 * alb / max(alb.r, 0.05));      // el contorno coge la luz del anillo
  return min(c, vec3(1.0));
}
vec3 pielCuerpo() {      // color de la piel del cuerpo: rojeces y manchas muy suaves, un punto más clara por dentro del brazo
  float m1 = an(vRest * 14.0) - 0.5, m2 = an(vRest * 55.0 + 7.0) - 0.5; vec3 c = uTono * (1.0 + 0.10 * m1 + 0.06 * m2);
  return c * mix(vec3(1.0), vec3(1.05, 0.95, 0.93), smoothstep(0.1, 0.45, m1 + uEffort * 0.4));
}`;
const TELA = /* glsl */ `vec3 pearlCine(vec3 N, vec3 V, vec3 R, vec3 alb, float nv, float fres, float ao, float gloss) {
  // tejido técnico: mate, con algo de luz rasante en el borde y casi sin brillo
  float aw = fwidth(vRest.z) + fwidth(vRest.x), pt = sin((vRest.x + vRest.z) * 1500.0) * sin((vRest.x - vRest.z) * 1500.0 + vRest.y * 900.0);
  float x = abs(vRest.x), y = vRest.y, z = vRest.z; bool torso = z > 1.080 && x < 0.30, corto = z > 0.70 && z <= 1.080 && x < 0.30;
  if (torso || corto) {      // arrugas: tirantes en la cintura y en la ingle, casi nada en el pecho
    float kk = torso ? 1.0 - smoothstep(1.10, 1.24, z) * 0.75 : 0.55 + 0.45 * exp(-pow((z - 0.90 - 0.45 * x) / 0.05, 2.0));
    float w = an(vec3(vRest.x * 13.0 + z * 9.0, y * 13.0, z * 46.0)) + 0.45 * an(vec3(vRest.x * 30.0, y * 30.0, z * 90.0 + 4.0));
    N = bump(N, 0.0021 * kk * w); nv = clamp(dot(N, V), 0.0, 1.0); R = reflect(-V, N); }
  alb = vec3(0.50, 0.51, 0.53) * (1.0 + 0.10 * pt * (1.0 - smoothstep(0.0008, 0.0024, aw)));
  float cs = 0.0, F0 = vF.x;
  if (torso) cs = max(cs, 1.0 - smoothstep(0.0006, 0.0006 + aw * 0.7, abs(F0 - 0.011)));                                         // pespunte del dobladillo
  if (corto) { float a = atan(x - 0.108, 0.025 - y) * 0.095, d = abs(a - 0.154 - 0.10 * (z - 0.80)), h = hemD(vRest); alb = mix(alb, vec3(0.060, 0.064, 0.074), 1.0 - smoothstep(0.0105, 0.0105 + aw * 0.7, d));
    cs = max(cs, 1.0 - smoothstep(0.0006, 0.0006 + aw * 0.7, abs(h - 0.012))); }
  if (torso && y > -0.02) { float d = abs(y - 0.026 - 0.08 * (z - 1.3)); alb = mix(alb, alb * 0.72, 1.0 - smoothstep(0.022, 0.022 + aw * 0.7, d)); cs = max(cs, 1.0 - smoothstep(0.0007, 0.0007 + aw * 0.7, abs(d - 0.022))); }
  alb *= 1.0 - 0.42 * cs;
  float so = mix(0.25, 1.0, ao), kw = clamp((dot(N, uKeyDir) + 0.22) / 1.22, 0.0, 1.0); vec3 e = envCol(N, 1.0); e = mix(e, vec3(dot(e, LW)), 0.4); kw = pow(kw, 1.35);
  vec3 c = alb * (uKeyCol * kw * vSh * (0.30 + 0.70 * ao) * 0.95 + e * 1.25 * (0.20 + 0.80 * ao) + vec3(0.045, 0.050, 0.058) * ao);
  c += uKeyCol * keySpec(N, V, 7.0) * 0.045 * vSh * so + e * pow(1.0 - nv, 3.0) * 0.35 * so;
  c += mix(uZone, vec3(1.0), 0.35) * kick(N, nv) * uRim * 0.34 * so;
  return min(c, vec3(0.96));
}`;
const FOTO = /* glsl */ `
uniform float uExp;
vec3 sinCurva(vec3 d) {      // inversa de ACES (three.js): lo que hay que pintar para que en pantalla se vea d
  d = clamp(d, 0.0005, 0.80);
  const mat3 Oi = mat3(vec3(0.643038, 0.059269, 0.005962), vec3(0.311187, 0.931436, 0.063929), vec3(0.045775, 0.009295, 0.930118));
  const mat3 Ii = mat3(vec3(1.764741, -0.147028, -0.036337), vec3(-0.675778, 1.160252, -0.162436), vec3(-0.088963, -0.013224, 1.198773));
  vec3 y = clamp(Oi * d, 0.0, 0.985), a = 1.0 - 0.983729 * y, b = 0.0245786 - 0.4329510 * y, c = -0.000090537 - 0.238081 * y;
  return max(Ii * ((-b + sqrt(max(b * b - 4.0 * a * c, 0.0))) / (2.0 * a)), 0.0) * 0.6 / uExp; }
uniform sampler2D uSM; uniform mat4 uSMat; uniform vec3 uKl; uniform float uSOn;
float SH = 1.0;
float sombra(vec3 P, vec3 N) {      // mapa de sombras propio: borde más blando cuanto más lejos está lo que tapa
  if (uSOn < 0.5) return 1.0;
  float nl = clamp(dot(N, uKl), 0.0, 1.0); vec4 q = uSMat * vec4(P + N * (0.0035 + 0.0065 * (1.0 - nl)), 1.0); vec3 c = q.xyz * 0.5 + 0.5; if (c.x < 0.01 || c.x > 0.99 || c.y < 0.01 || c.y > 0.99) return 1.0;
  float a = fract(an(vRest * 1300.0) * 7.0 + an(vRest * 2900.0) * 3.0) * 1.1 + 0.7 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), zb = 0.0, nb = 0.0; vec2 tx = vec2(1.0 / 1.24, 1.0 / 2.17);
  vec3 ex = normalize(vec3(uSMat[0].x, uSMat[1].x, uSMat[2].x)), ey = normalize(vec3(uSMat[0].y, uSMat[1].y, uSMat[2].y)); vec2 pl = clamp(vec2(dot(N, ex), dot(N, ey)) / max(nl, 0.12), -3.0, 3.0) * 0.25;      // plano de la propia piel: así no se hace sombra a sí misma
  for (int i = 0; i < 12; i++) { float f = float(i) + 0.5, h = 0.6 + f * 2.39996; vec2 o = vec2(cos(h), sin(h)) * sqrt(f / 12.0) * 0.034; float d = texture2D(uSM, c.xy + o * tx).r; if (d < c.z + dot(o, pl) - 0.0014) { zb += d - dot(o, pl); nb += 1.0; } }
  if (nb < 0.5) return 1.0;
  float w = clamp((c.z - zb / nb) * 4.0 * 0.16, vRest.z < 0.95 ? 0.013 : 0.0070, 0.036), l = 0.0;
  for (int i = 0; i < 22; i++) { float f = float(i) + 0.5, h = a + f * 2.39996; vec2 o = vec2(cos(h), sin(h)) * sqrt(f / 22.0) * w; l += step(c.z + dot(o, pl) - 0.0014 - w * 0.05, texture2D(uSM, c.xy + o * tx).r); }
  return mix(1.0, l / 22.0, smoothstep(0.0, 3.5, nb)); }
uniform vec3 uArt[6], uBl[8]; uniform vec2 uFlx;
float gsn(float x, float c, float w) { x = (x - c) / w; return exp(-x * x); }
float musculo() {      // relieve de muslo y gemelo, en metros: se marca al apoyar el pie
  if (vRest.z > 0.92 || abs(vRest.x) > 0.32 || vRest.z < 0.16) return 0.0;
  bool d = vRest.x < 0.0; vec3 A = d ? uArt[3] : uArt[0], B = d ? uArt[4] : uArt[1], C = d ? uArt[5] : uArt[2]; float f = d ? uFlx.y : uFlx.x, ld = d ? -1.0 : 1.0; bool mus = vRest.z > B.z; vec3 a0 = mus ? A : B, b0 = mus ? B : C; float s = clamp((a0.z - vRest.z) / (a0.z - b0.z), 0.0, 1.0); vec3 e = mix(a0, b0, s), q = vRest - e; float an_ = atan(q.x * ld, -q.y), h;      // 0 = delante, + = por fuera
  if (mus) h = gsn(an_, 0.05, 0.42) * smoothstep(0.10, 0.35, s) * smoothstep(0.92, 0.66, s) + 0.9 * gsn(an_, 0.95, 0.42) * smoothstep(0.15, 0.40, s) * smoothstep(0.95, 0.74, s) + 1.05 * gsn(an_, -0.72, 0.36) * gsn(s, 0.80, 0.13);
  else { float t = 3.14159 - abs(an_), l = smoothstep(-0.35, 0.35, sin(an_)); h = gsn(t, 0.62, 0.46) * smoothstep(0.02, 0.20, s) * smoothstep(mix(0.56, 0.48, l), mix(0.40, 0.32, l), s) + 0.45 * gsn(an_, 0.45, 0.28) * smoothstep(0.08, 0.2, s) * smoothstep(0.8, 0.4, s); }
  return h * (0.0022 + 0.0052 * f); }
float surco = 0.0;      // 1 = fondo entre dos músculos: ahí entra menos luz
float cantoTop(vec3 q) {      // metros al canto del top (+ = piel): escote en elipse, más alto por detrás, y sisa redonda
  float ax = abs(q.x), zb = min(q.z - 1.460, 0.0), b = mix(0.134, 0.062, smoothstep(0.02, 0.09, q.y)), d1 = (1.0 - pow(pow(ax / 0.0735, 2.3) + pow(-zb / b, 2.3), 1.0 / 2.3)) * 0.080, u = max(1.460 - q.z, 0.0);
  float da = (ax - 0.0945 - 2.64 * u * u) / sqrt(1.0 + 27.9 * u * u), db = q.z - 1.303, h = clamp(0.5 + 0.5 * (db - da) / 0.022, 0.0, 1.0), d2 = mix(db, da, h) - 0.022 * h * (1.0 - h);
  return max(d1, mix(d2, 0.05, smoothstep(0.225, 0.245, ax))); }
float musculo2() {      // hombro, brazo, antebrazo, abdomen y espalda, en metros (postura de reposo: brazos en cruz, palmas abajo)
  float x = abs(vRest.x), y = vRest.y, z = vRest.z, h = 0.0; surco = 0.0;
  if (z > 1.30 && x > 0.16 && x < 0.69) {
    float cy = mix(0.050, 0.042, smoothstep(0.24, 0.40, x)), ph = atan(z - 1.420, cy - y), e = smoothstep(0.175, 0.235, x) * smoothstep(1.30, 1.335, z);      // 0 = delante, +PI/2 = arriba, PI = detrás
    float at = 3.14159 - abs(ph), dt = x + 0.030 * abs(ph - 1.5708) - 0.312, del = smoothstep(0.022, -0.030, dt) * smoothstep(-1.3, -0.2, ph) * smoothstep(3.10, 2.70, ph);
    float bi = gsn(ph, -0.15, 0.72) * smoothstep(0.250, 0.315, x) * smoothstep(0.432, 0.375, x), tr = gsn(at, 0.10, 0.78) * smoothstep(0.215, 0.275, x) * smoothstep(0.415, 0.340, x);
    float br = gsn(ph, 1.05, 0.55) * smoothstep(0.430, 0.480, x) * smoothstep(0.600, 0.520, x), fl = gsn(ph, -0.75, 0.62) * smoothstep(0.455, 0.500, x) * smoothstep(0.620, 0.540, x);
    h = (0.0052 * del + 0.0050 * bi + 0.0050 * tr + 0.0036 * br + 0.0028 * fl) * e;
    surco = 0.70 * gsn(dt, 0.004, 0.012) * smoothstep(-0.8, 0.2, ph) + 0.60 * gsn(ph, 0.82, 0.22) * smoothstep(0.31, 0.34, x) * smoothstep(0.42, 0.38, x) + 0.50 * gsn(ph, 0.25, 0.18) * smoothstep(0.47, 0.50, x) * smoothstep(0.58, 0.53, x); surco *= e; }
  else if (z > 0.955 && z < 1.20 && y < 0.03) {      // abdomen: línea alba, rectos, cortes y oblicuos
    float k = smoothstep(0.955, 0.985, z) * smoothstep(0.03, 0.005, y), la = gsn(x, 0.0, 0.0075) * smoothstep(1.030, 1.055, z), sl = gsn(x, 0.066 + 0.10 * max(z - 1.06, 0.0), 0.011), co = 0.0; for (int i = 0; i < 2; i++) co += gsn(z + 0.10 * x, i == 0 ? 1.082 : 1.128, 0.0060);
    co *= smoothstep(0.010, 0.022, x) * smoothstep(0.064, 0.048, x); float ob = (0.5 + 0.5 * sin((z - 0.55 * x) * 163.0)) * smoothstep(0.078, 0.095, x) * smoothstep(0.135, 0.115, x) * smoothstep(1.06, 1.09, z);
    surco = k * (0.55 * la + 0.62 * sl + 0.34 * co + 0.14 * ob); h = -0.0030 * k * (0.75 * la + sl + 0.50 * co + 0.22 * ob); }
  else if (z > 0.96 && z < 1.42 && y > 0.05 && x < 0.16) {      // espalda: canal de la columna y los dos cordones
    float kz = smoothstep(1.42, 1.37, z) * smoothstep(0.96, 1.00, z) * smoothstep(0.05, 0.075, y), cn = kz * gsn(x, 0.0, 0.011), er = kz * gsn(x, 0.036, 0.018) * smoothstep(1.32, 1.14, z); surco = 0.55 * cn; h = 0.0030 * er - 0.0028 * cn; }
  return h; }
vec4 gota(vec3 p, float g) {      // gotas de sudor: bolas sueltas en el espacio que la piel corta; xyz = hacia dónde inclina, w = cuánto es gota
  vec3 q = p * 250.0, c = floor(q); vec3 h = fract(sin(vec3(dot(c, vec3(127.1, 311.7, 74.7)), dot(c, vec3(269.5, 183.3, 246.1)), dot(c, vec3(113.5, 271.9, 124.6)))) * 43758.5453); if (h.x > g) return vec4(0.0);
  vec3 d = q - c - 0.35 - 0.30 * h; float R = 0.10 + 0.15 * fract(h.y * 7.3 + h.z), l = length(d); return vec4(d / R, 1.0 - smoothstep(0.80, 1.0, l / R)); }
vec3 comoFoto(vec3 N, vec3 V, vec3 t, float ao, float piel) {      // luz de retrato: una ventana alta y de lado que sí hace sombra, relleno suave junto a la cámara y el anillo
  float nv = clamp(dot(N, V), 0.0, 1.0), so = mix(0.35, 1.0, ao);
  t = mix(t * 0.72, pow(max(t, 0.0), vec3(0.90, 0.92, 0.88)) * vec3(0.98, 1.0, 1.16), piel); t *= mix(vec3(1.0), vec3(1.06, 0.97, 0.86), piel);
  if (piel > 0.5) { float r1 = an(vRest * 13.0) - 0.5, r2 = an(vRest * 46.0) - 0.5, ju = 0.0; for (int i = 0; i < 2; i++) { vec3 k = vRest - (i == 0 ? uArt[1] : uArt[4]); ju += exp(-dot(k * vec3(1.0, 0.6, 1.0), k * vec3(1.0, 0.6, 1.0)) / 0.0022); } ju += smoothstep(0.70, 0.76, abs(vRest.x)) * 0.8; t *= mix(vec3(1.0), vec3(1.05, 0.93, 0.92), clamp(ju * 0.75 + r1 * 0.8 + r2 * 0.6 + 0.25 * uEffort, -0.6, 1.0)); }      // piel viva: zonas más rojas (rodillas, dedos) y más claras      // piel más clara y fresca, menos naranja
  float cr = 1.0 - smoothstep(0.0009, 0.0040, fwidth(vRest.x) + fwidth(vRest.y) + fwidth(vRest.z)), po = an(vRest * 760.0), pz = an(vRest * 1700.0); N = normalize(mix(N, bump(N, (po * 0.00007 + pz * 0.00005) * cr), piel));      // poro
  vec3 wx = dFdx(vW), wy = dFdy(vW), rx = dFdx(vRest), ry = dFdy(vRest); vec4 go = vec4(0.0); if (piel > 0.5 && cr > 0.05) { float zg = max(smoothstep(1.24, 1.38, vRest.z), 0.35); go = gota(vRest, (0.17 + 0.20 * smoothstep(0.2, 0.9, uEffort)) * zg * smoothstep(0.34, 0.66, an(vRest * 21.0))); go.w *= cr; vec3 gw = wx / max(length(wx), 1e-7) * dot(rx, go.xyz) / max(length(rx), 1e-7) + wy / max(length(wy), 1e-7) * dot(ry, go.xyz) / max(length(ry), 1e-7); go.w *= SH; N = normalize(N + gw * 0.28 * go.w); }
  float zs = piel * max(max(smoothstep(1.24, 1.34, vRest.z) * smoothstep(0.16, 0.10, abs(vRest.x)), smoothstep(1.60, 1.70, vRest.z)), 0.45 * smoothstep(0.90, 1.0, vRest.z)), hs = (0.62 + 0.38 * smoothstep(0.2, 0.9, uEffort)) * zs, moj = 0.0, hil = 0.0; if (zs > 0.002) { moj = hs * smoothstep(0.38, 0.66, an(vRest * vec3(17.0, 17.0, 11.0)) * 0.65 + an(vRest * 52.0) * 0.35); if (cr > 0.01 && vRest.y < 0.03 && vRest.z < 1.62) hil = hs * 0.6 * smoothstep(0.03, -0.01, vRest.y) * smoothstep(0.70, 0.86, an(vec3(vRest.xy * 230.0 + 0.8 * an(vRest * 40.0), vRest.z * 14.0))) * smoothstep(1.62, 1.55, vRest.z) * cr; }      // sudor: película húmeda a zonas e hilos que bajan
  float hum = clamp(0.42 + 0.58 * uEffort, 0.0, 1.0), man = smoothstep(0.30, 0.72, an(vRest * vec3(34.0, 34.0, 24.0)) * 0.6 + an(vRest * 95.0) * 0.4), br = (0.34 + 1.25 * man) * mix(1.0, 0.45 + 1.1 * pz, cr) * (0.6 + 0.9 * hum);      // grasa y sudor: a manchas y rotos por el poro
  vec3 Lb = normalize(V + vec3(0.0, 0.35, 0.0)), w = mix(vec3(0.25), vec3(0.50, 0.30, 0.25), piel), sh = mix(vec3(SH), pow(vec3(SH), vec3(0.74, 1.04, 1.14)), piel);
  vec3 kb = pow(clamp((dot(N, Lb) + w) / (1.0 + w), 0.0, 1.0), vec3(1.25)), kk = pow(clamp((dot(N, uKl) + w) / (1.0 + w), 0.0, 1.0), vec3(1.15)) * sh;      // el rojo entra más en la sombra: la luz atraviesa la piel
  vec3 zc = mix(vec3(dot(uZone, LW)), uZone, 0.80), aoc = pow(vec3(ao), mix(vec3(1.0), vec3(0.60, 0.88, 0.96), piel));
  vec3 d = t * ((kb * 0.15 + kk * 1.46 * vec3(1.08, 0.99, 0.86) + piel * (1.0 - SH) * vec3(0.082, 0.038, 0.024) + 0.035 + 0.045 * N.y) * mix(vec3(0.30), vec3(1.0), aoc) + zc * (0.030 + 0.22 * pow(1.0 - nv, 2.6)) * mix(0.35, 1.0, ao));
  d *= 1.0 - 0.10 * moj - 0.10 * hil;
  float l = dot(t, LW), fr = 0.35 + 0.65 * pow(1.0 - nv, 3.0), poro = smoothstep(0.10, 0.45, l), h1 = clamp(dot(N, normalize(Lb + V)), 0.0, 1.0), h2 = clamp(dot(N, normalize(uKl + V)), 0.0, 1.0);
  d += 0.46 * piel * vec3(1.0, 0.95, 0.90) * br * (pow(h1, 18.0) * 0.016 + (pow(h2, 11.0) * 0.030 + pow(h2, 34.0) * 0.16 * poro * mix(1.0, cr > 0.01 && piel > 0.5 ? 0.45 + 1.1 * an(vRest * 3600.0) : 1.0, cr) + pow(h2, 26.0) * 0.07 * fr) * SH) * so * smoothstep(0.12, 0.55, ao) + go.w * (pow(h2, 90.0) * 0.75 * SH + pow(h1, 120.0) * 0.30) + (moj * (pow(h2, 34.0) * 0.27 * SH + pow(h1, 50.0) * 0.060) + hil * (pow(h2, 22.0) * 0.20 * SH + pow(h1, 40.0) * 0.06)) * so;      // brillo ancho de piel sana y uno fino, de sudor
  d += mix(zc, vec3(1.0, 0.86, 0.76) * dot(zc, LW), 0.35 * piel) * pow(1.0 - nv, 3.4) * 0.42 * (0.20 + 0.5 * l) * mix(0.50, 0.42 + 0.22 * br, piel) * so;      // contorno: el vello coge la luz del anillo
  d *= 1.10; d = min(d, vec3(0.55)) + max(d - 0.55, 0.0) * 0.45; return sinCurva(d); }`;
const PELO = /* glsl */ `varying vec3 vT;
vec3 peloLuz(vec3 N, vec3 V, vec3 T, float st, float sf, float ao) {      // castaño oscuro: raíz casi negra, hebras más claras y dos brillos a lo largo del mechón
  float k = 0.55 * st + 0.45 * sf; N = normalize(N + cross(N, T) * ((st - 0.5) * 0.75 + (sf - 0.5) * 0.45)); vec3 alb = mix(vec3(0.0105, 0.0064, 0.0046), vec3(0.072, 0.038, 0.022), k * k * 1.35);
  vec3 H = normalize(uKeyDir + V); float th = dot(T, H) + 0.10 * (sf - 0.5), s1 = pow(max(1.0 - th * th, 0.0), 60.0), th2 = th + 0.12, s2 = pow(max(1.0 - th2 * th2, 0.0), 18.0), nv = clamp(dot(N, V), 0.0, 1.0), nl = clamp(dot(N, uKeyDir) * 0.65 + 0.35, 0.0, 1.0);
  vec3 c = alb * (uKeyCol * nl * SH * 1.15 + envCol(N, 1.0) * 1.6 + 0.05) * mix(0.25, 1.0, ao);
  c += (uKeyCol * (vUvM.z < 10.5 ? 0.30 + 0.5 * sf : 1.0) * (s1 * 0.075 * (0.15 + 1.2 * sf) + vec3(0.72, 0.43, 0.27) * s2 * 0.055 * (0.3 + sf)) * nl * SH + mix(vec3(dot(uZone, LW)), uZone, 0.55) * vec3(0.80, 0.66, 0.56) * (vUvM.z < 10.5 ? 0.55 : 1.0) * (kick(N, nv) * uRim * 0.16 + pow(1.0 - nv, 2.5) * 0.16 * (0.3 + sf)) * (0.4 + k)) * mix(0.15, 1.0, ao);
  return min(c, vec3(1.0));
}`;
const swap = (s, from, to, by) => { const a = s.indexOf(from), b = s.indexOf(to, a); if (a < 0 || b < 0) throw new Error('humana: falta ' + from); return s.slice(0, a) + by + s.slice(b + to.length); };
const change = (s, a, b) => { if (!s.includes(a)) throw new Error('humana: falta ' + a.slice(0, 60)); return s.replace(a, b); };
/** Viste a Lucía sobre el cuerpo de la robot. sh = los sombreadores de la robot tal como los dejó lucia2.js. → { ver(bool), paso(kmh, nivel), dispose() } */
export async function vestir(ctx, body, dat, sh) {
  const { THREE } = ctx, mat = body.material, U = mat.uniforms, cfg = { tono: dat.h.tono }, vel = { kmh: 8 };
  const { piel, ojo, sonr } = dat; U.uCola = { value: new THREE.Vector3() }; U.uExp = { value: 1 }; U.uBlink = { value: 0, nm: 0, mx: 0, my: 0 }; U.uSonrie = { value: 0 }; U.uBocaA = { value: 0 }; U.uBl = { value: Array.from({ length: 8 }, () => new THREE.Vector3()) }; U.uAire = { value: 0 }; U.uSM = { value: null }; U.uArt = { value: Array.from({ length: 6 }, () => new THREE.Vector3()) }; U.uFlx = { value: new THREE.Vector2() }; U.uSMat = { value: new THREE.Matrix4() }; U.uKl = { value: new THREE.Vector3(0.98, 0.76, 0.60).normalize() }; U.uSOn = { value: 0 }; U.uMira = { value: new THREE.Vector2() }; U.uCab = { value: new THREE.Matrix3() };
  U.uTono = { value: new THREE.Vector3().fromArray(cfg.tono).multiply(new THREE.Vector3(0.94, 0.93, 0.93)) }; U.uVivo = { value: 1 };

  // ── el cuerpo: cobre → piel, nácar → tejido ──
  let v = sh.v, f = sh.f;
  const noCaps = 'float caps(vec3 q) { return -1.0;'; v = change(v, 'float caps(vec3 q) {', noCaps); f = change(f, 'float caps(vec3 q) {', noCaps);      // sin hombreras ni rodilleras: hombro y rodilla de persona
  f = change(f, 'float plates(vec3 q) {', 'float plates(vec3 q) { SOFT = 0.0; return 1.0;');      // sin placas: es ropa
  f = swap(f, 'vec3 pearlCine(vec3 N', 'vec3(mix(1.0, 0.95, uMat)));\n}', TELA);
  f = swap(f, 'vec3 copper(vec3 N', 'return min(col, vec3(1.0));\n}', PIEL + '\nvec3 copper(vec3 N, vec3 V, vec3 R, float nv, float fres, float ao) { return pielLuz(N, V, pielCuerpo(), ao, 0.8); }');
  f = change(f, 'col = mix(cu, pe, sh9);', 'col = pielLuz(lit(N, V, 0.5), V, pielCuerpo() * vec3(1.04, 0.96, 0.94), ao, 0.6);');
  f = change(f, 'col += mix(uZone, uHrCol, 0.5 * step(1.0, uBpm)) * uGlow * line', 'col += mix(uZone, uHrCol, 0.5 * step(1.0, uBpm)) * uGlow * 0.35 * line');
  f = swap(f, 'if (!gl_FrontFacing) N = -N;', '\n', 'if (vUvM.z > 4.5 && vUvM.z < 5.5 ? dot(N, V) < -0.15 : !gl_FrontFacing) N = -N;\n');      // en la piel manda la normal, no la cara: el cosido deja caras del revés
  // calcetín corto de correr: por píxel, sobre la espinilla y el tobillo
  f = change(f, 'else col = copper(N, V, R, nv, fres, ao);', `else if (abs(vRest.x) < 0.25 && vRest.z < 0.236) { float zc2 = vRest.z, sw = fwidth(zc2), top = smoothstep(0.226 - sw, 0.226 + sw, zc2), e = 0.232;
      if (zc2 > e) col = copper(N, V, R, nv, fres, ao * mix(0.45, 1.0, smoothstep(e, e + 0.004, zc2)));
      else { N = bump(N, 0.0004 * sin(atan(vRest.y - 0.07, abs(vRest.x) - 0.111) * 46.0) * (1.0 - smoothstep(0.0008, 0.003, sw))); col = pearlCine(N, V, reflect(-V, N), vec3(1.0), nv, fres, max(ao, 0.75), 0.0) * mix(1.0, 0.86, smoothstep(0.212, 0.214, zc2)); } }
    else col = copper(N, V, R, nv, fres, ao);`);
  // zapatillas de la foto: suela oscura, talón naranja y cordones
  { const i = f.lastIndexOf('gl_FragColor'); f = f.slice(0, i) + `if (vRest.z < 0.125 && abs(vRest.x) < 0.25) { float lc = dot(col, LW), zy = vRest.y, xx = abs(abs(vRest.x) - 0.111);
      if (vUvM.z > 7.5 && vUvM.z < 8.5) col = mix(col, vec3(lc) * vec3(0.16, 0.17, 0.19), 0.9);
      else if (vUvM.z > 6.5 && vUvM.z < 7.5) col = mix(col, lc * vec3(1.55, 0.52, 0.10), smoothstep(0.048, 0.052, zy + 1.6 * (vRest.z - 0.018)));
      else if (zy < -0.012 && zy > -0.074 && vRest.z > 0.045) { float u = fract(zy * 96.0), b = smoothstep(0.10, 0.22, u) * (1.0 - smoothstep(0.66, 0.80, u)), w = 1.0 - smoothstep(0.016, 0.0175, xx); col = mix(col, mix(col * 0.34, min(col * 1.18, vec3(0.92)), b), w); } }
    ` + f.slice(i); }
  v = change(v, 'vec3 transformed = position;', 'vec3 transformed = position; if (aUvM.z > 11.5 && aUvM.z < 12.5) { float s = aUvM.y; transformed += uCola * s * s; } if (aUvM.z > 9.5 && aUvM.z < 10.5) { transformed += aT * uBlink * 1.27 * (1.0 - 0.10 * uSonrie) + aS * uSonrie; transformed.z -= aF.y * uBocaA * 0.0125; transformed.y += max(aF.y, 0.0) * uBocaA * 0.0035; } if (aUvM.z > 10.5 && aUvM.z < 11.5 && aUvM.y > 0.498) transformed.y += 0.0050 * uBlink + (0.0010 + 0.0042 * uSonrie) * (1.0 - smoothstep(0.66, 0.79, aUvM.y)); if (aUvM.z > 19.5 && aUvM.z < 20.5) { transformed += aB1.x * uBl[0] + aB1.y * uBl[1] + aB1.z * uBl[2] + aB1.w * uBl[3] + aB2.x * uBl[4] + aB2.y * uBl[5] + aB2.z * uBl[6] + aB2.w * uBl[7]; float tr = 1.0 - smoothstep(0.15, 0.20, abs(position.x)); transformed += normal * uAire * tr * (0.0055 * smoothstep(1.08, 1.20, position.z) * (1.0 - smoothstep(1.32, 1.42, position.z)) + 0.0025 * smoothstep(0.97, 1.02, position.z) * (1.0 - smoothstep(1.05, 1.12, position.z))); } if (aUvM.z > 10.5 && aUvM.z < 11.5 && aUvM.y < 0.498) { float ap = smoothstep(0.15, 0.60, uSonrie); transformed.y -= ap * mix(0.0172, 0.0128, smoothstep(0.30, 0.65, uSonrie)) * max(0.0, 1.0 - 0.78 * position.x * position.x / 0.00050); }'); v = change(v, 'varying vec3 vN, vW, vRest;', 'uniform vec3 uCola; uniform vec3 uBl[8]; uniform float uAire; attribute vec4 aB1, aB2; uniform float uBlink, uSonrie, uBocaA; attribute vec3 aS; attribute vec3 aT; varying vec3 vT; varying vec3 vN, vW, vRest;'); v = change(v, 'vRest = position;', 'vRest = position; vT = mat3(modelMatrix) * (mat3(skinMatrix) * aT);');
  // el pantalón gana a la piel si van casi pegados (1,6 cm hacia la cámara, solo en profundidad): la pierna no asoma por los huecos de la malla
  { const i = v.lastIndexOf('}'); v = v.slice(0, i) + ' if (aUvM.z > 20.5 && aUvM.z < 21.5) { float zv = -gl_Position.w + 0.016; gl_Position.z = (projectionMatrix[2][2] * zv + projectionMatrix[3][2]) / (-zv) * gl_Position.w; }\n' + v.slice(i); }
  // las manos, con la misma piel y la misma luz que el brazo
  { const i = f.lastIndexOf('gl_FragColor'); f = f.slice(0, i) + 'if (vUvM.z < 9.5 && abs(vRest.x) > 0.55) { vec3 tp = vec3(0.445, 0.210, 0.112) * (1.0 + 0.12 * (an(vRest * 60.0) - 0.5)); col = comoFoto(N, V, mix(tp, tp * vec3(1.08, 0.86, 0.80), smoothstep(0.70, 0.80, abs(vRest.x))), ao, 1.0); }\n    ' + f.slice(i); f = f.replace('void main() {', FOTO + '\nvoid main() {'); }
  // ── la cabeza ──
  const h = dat.h, geo = (d, cero) => { const g = new THREE.BufferGeometry(), n = d.position.length / 3; for (const k in d) if (k !== 'index') g.setAttribute(k, new THREE.BufferAttribute(d[k], d[k].length / n)); g.setAttribute('aCap', new THREE.BufferAttribute(new Float32Array(n).fill(5), 1)); if (cero) g.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setIndex(new THREE.BufferAttribute(d.index, 1)); return g; };
  const q = geo(dat.D.cabeza), gr = h.grupos, s0 = (gr[0] + gr[1]) * 3, s1 = s0 + (gr[2] + gr[3] + gr[4]) * 3; q.addGroup(0, s0, 0); q.addGroup(s0, s1 - s0, 1); q.addGroup(s1, h.tris * 3 - s1, 0);
  const pre = change(f.slice(0, f.lastIndexOf('void main() {')), 'return normalize(abs(det) * N - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2)); }', 'float en = smoothstep(0.35, 0.85, sqrt(length(cross(px, py)) / max(length(cross(dFdx(vRest), dFdy(vRest))), 1e-14))); return normalize(abs(det) * N - en * sign(det) * (dFdx(h) * r1 + dFdy(h) * r2)); }');      // donde la piel se encoge (papada, axila), el relieve se apaga en vez de arrugarse
 
  const mk = (main, x) => new THREE.ShaderMaterial({ uniforms: Object.assign(Object.create(null), U, x), vertexShader: v, side: THREE.DoubleSide, fragmentShader: `${pre}\nuniform sampler2D tA, tB, tS; uniform float uSonrie, uBocaA; uniform mat3 uCab; uniform vec2 uMira;\n${f.includes('vec3 comoFoto(') ? '' : FOTO}\n${PELO}\n${main}` });
  const ini = 'vec3 N = normalize(vN), V = normalize(cameraPosition - vW); if (!gl_FrontFacing) N = -N; if (vRest.z > 1.43 && vRest.z < 1.54 && abs(vRest.x) < 0.2 && dot(N, V) < 0.0) N = normalize(N - 1.02 * dot(N, V) * V); float ao = smoothstep(0.02, 0.92, vF.w); int m = int(vUvM.z + 0.5); vec2 uv = vUvM.xy; vec3 col; SH = sombra(vW, N);';
  const solid = mk(`void main() { ${ini}
    if (m == 10) { if (!gl_FrontFacing && vRest.z > 1.560 && vRest.z < 1.614 && vRest.y < 0.03 && abs(vRest.x) < 0.042) { gl_FragColor = vec4(0.030, 0.008, 0.008, 1.0); return; } if (vRest.z > 1.545 && vRest.z < 1.605 && vRest.y < -0.015 && ao < 0.20 * smoothstep(0.12, 0.45, max(uSonrie, uBocaA))) discard; vec3 t = mix(texture2D(tA, uv).rgb, texture2D(tS, uv).rgb, smoothstep(0.05, 0.95, uSonrie)); vec3 alb = mix(uTono, t * uTono / vec3(${cfg.tono.map((x) => x.toFixed(4)).join(',')}), smoothstep(1.515, 1.560, vRest.z));
      float cara = smoothstep(-0.02, -0.07, vRest.y) * smoothstep(1.530, 1.565, vRest.z);
      alb *= mix(vec3(1.0), vec3(1.06, 0.93, 0.92), cara * uEffort * 0.8);
      { float ce = smoothstep(1.6475, 1.6515, vRest.z) * (1.0 - smoothstep(1.672, 1.680, vRest.z)) * (1.0 - smoothstep(0.060, 0.068, abs(vRest.x))) * smoothstep(-0.02, -0.035, vRest.y) * (1.0 - smoothstep(0.05, 0.22, dot(t, LW))); t = mix(t, t * 0.8 + vec3(0.050, 0.023, 0.012), ce * 0.75); t = mix(t, max(t, uTono * 0.62), ce * 0.60); }      // debajo de la ceja solo queda sombra: el pelo va en hebras
      { float oj = exp(-pow((abs(vRest.x) - 0.0145) / 0.0085, 2.0) - pow((vRest.z - 1.640) / 0.0095, 2.0)) * cara; t = mix(t, max(t, uTono * 0.92), oj * 0.65); }      // hueco entre ojo y nariz: sin sombra de ceño
      N = normalize(N + V * 0.28 * cara); SH = mix(SH, 1.0, 0.38 * cara);      // la cara, con luz más suave
      t = mix(uTono, t, smoothstep(1.505, 1.545, vRest.z + 0.8 * min(0.0, -vRest.y - 0.092) * smoothstep(0.050, 0.036, abs(vRest.x))) * (1.0 - smoothstep(-0.005, 0.015, vRest.y) * smoothstep(1.605, 1.585, vRest.z))); vec3 ph = mix(t, t * vec3(1.05, 0.95, 0.94), cara * uEffort); { float e = dot(ph, LW); N = bump(N, 0.0011 * e * (1.0 - smoothstep(0.0009, 0.0030, fwidth(vRest.x) + fwidth(vRest.y) + fwidth(vRest.z)))); }
      ao = mix(ao, max(ao, 0.90), 1.0 - smoothstep(1.495, 1.525, vRest.z)); col = comoFoto(N, V, ph, ao, 1.0);
      if (vF.x > -0.012) {      // pelo tirante: los mechones salen de la frente y las sienes y van todos al nudo de la coleta
        vec3 r = vRest - vec3(0.0, 0.080, 1.757), A = normalize(vec3(0.0, -0.80, -0.60)), e1 = vec3(1.0, 0.0, 0.0), e2 = cross(A, e1); vec2 c = vec2(dot(r, e1), dot(r, e2)); float l = length(c); c /= max(l, 1e-4); float R1 = length(r);
        float st = an(vec3(c * 95.0, R1 * 7.0)), sf = an(vec3(c * 330.0, R1 * 10.0 + 3.0)), hf = an(vec3(c * 640.0, R1 * 14.0)), k = smoothstep(0.0, 0.0095, vF.x - 0.0025 + 0.004 * (st - 0.5) + 0.008 * (sf - 0.5) + 0.007 * (hf - 0.5));
        vec3 Tr = A - r * dot(r, A) / max(dot(r, r), 1e-6), Tw = uCab * Tr, T = normalize(Tw - N * dot(Tw, N) + 1e-5);
        if (k > 0.003) col = mix(col, peloLuz(N, V, T, st, sf, ao * mix(0.55, 1.0, smoothstep(0.012, 0.045, R1))), k); } }
    else if (m == 15) { float aw = fwidth(uv.y), band = smoothstep(0.214 - aw, 0.214 + aw, uv.y); N = bump(N, 0.0005 * sin(uv.x * 40.0) * (1.0 - smoothstep(0.0006, 0.0022, aw)));      // calcetín de canalé
      col = pearlCine(N, V, reflect(-V, N), vec3(1.0), clamp(dot(N, V), 0.0, 1.0), 0.0, ao * mix(0.55, 1.0, smoothstep(0.085, 0.13, uv.y)), 0.0) * mix(1.0, 0.80, band); }
    else if (uv.y < 0.498) { SH = 1.0; vec3 t = texture2D(tB, uv).rgb; float ab = smoothstep(0.03, 0.24, max(uSonrie, uBocaA)), lu = dot(t, LW); t = mix(t, vec3(0.70, 0.63, 0.57) * (0.55 + 0.6 * lu), 0.55 * smoothstep(0.10, 0.28, lu)) * mix(vec3(0.10, 0.035, 0.032), vec3(1.10), ab);      // dientes: sin rayas entre ellos, y a oscuras con la boca cerrada
      col = comoFoto(normalize(N + V), V, t, 1.0, 0.0); }
    else { SH = mix(0.6, 1.0, SH); vec2 c0 = uv.x < 0.5 ? vec2(0.214, 0.760) : vec2(0.780, 0.765), c = c0 + vec2(uv.x < 0.5 ? -0.007 : 0.019, 0.0) + uMira * vec2(0.054, 0.080), q = (uv - c) / vec2(0.054, 0.080) * 1.02; float r = length(q), ar = abs(q.x);      // ojo: el iris de la foto sobre un blanco limpio (la foto traía pestañas pegadas)
      vec3 ir = texture2D(tB, c0 + q * vec2(0.054, 0.080)).rgb * 1.15, bl = mix(vec3(0.47, 0.405, 0.375), vec3(0.42, 0.22, 0.185), smoothstep(1.55, 2.25, ar)) * (1.0 - 0.34 * smoothstep(1.0, 2.1, ar));
      ir *= 1.0 - 0.45 * smoothstep(0.78, 1.0, r); { float ve = 1.0 - smoothstep(0.0, 0.10, abs(an(vec3(q * vec2(3.2, 9.0), 3.0)) - 0.5)); bl *= mix(vec3(1.0), vec3(1.02, 0.80, 0.76), ve * 0.55 * smoothstep(1.2, 2.2, ar)); } vec3 t = mix(ir, bl, smoothstep(0.90, 1.12, r)); t *= mix(0.38, 1.0, smoothstep(1.05, 0.10, q.y)) * mix(0.80, 1.0, smoothstep(-1.1, -0.6, q.y));      // sombra del párpado
      float br = 1.0 - smoothstep(0.10, 0.19, length(q - vec2(-0.26, 0.34))); col = comoFoto(normalize(N + V), V, t, 1.0, 0.0) + br * 0.55; }
    gl_FragColor = vec4(col, 1.0); ${ctx.shaders.OUTPUT} }`, { tA: { value: piel }, tB: { value: ojo }, tS: { value: sonr } });
  const fino = mk(`void main() { ${ini}
    if (uv.x < -5.0) col = pearlCine(N, V, reflect(-V, N), vec3(1.0), clamp(dot(N, V), 0.0, 1.0), 0.0, ao, 0.0) * 0.06;      // la goma
    else { float st = an(vec3(uv.x * 22.0, uv.y * 5.0, 1.0)), sf = an(vec3(uv.x * 130.0, uv.y * 6.0, 4.0)); if (uv.y > 0.60 && 0.15 + 0.7 * st < (uv.y - 0.60) * 3.4) discard;
      vec3 T = normalize(vT); col = peloLuz(N, V, T, st, sf, ao); }
    gl_FragColor = vec4(col, 1.0); ${ctx.shaders.OUTPUT} }`);
  const MA = h.manos, V3 = (k) => MA.unas.map((u) => new THREE.Vector3(...u[k]));
  const SOM = []; let sim_ = null;
  {
    const ft = dat.cuerpo, gg = geo(dat.D.cuerpo, true);
    const cm = mk(`uniform vec3 uRopa; uniform vec3 uUc[10], uUd[10], uUu[10]; uniform float uUw[10];
    void main() { ${ini}
      if (m == 21 && vF.x < 0.0) discard;
      vec3 t = texture2D(tA, uv).rgb; float zAx = m == 20 ? smoothstep(0.100, 0.125, abs(vRest.x)) * smoothstep(1.20, 1.23, vRest.z) * smoothstep(1.42, 1.38, vRest.z) * smoothstep(0.26, 0.22, abs(vRest.x)) : 0.0; if (m == 20) { { vec3 tl = texture2D(tA, uv, 6.0).rgb; float bl_ = step(0.12, tl.r - tl.b); float an_ = an(vRest * 95.0) - 0.5, an2 = an(vRest * 420.0) - 0.5; vec3 tm = texture2D(tA, uv, 4.5).rgb; float bp = mix(1.0, smoothstep(0.12, 0.22, tm.r - tm.b), smoothstep(0.08, 0.16, t.r - t.b)); t = mix(t, mix(tm, tl * (1.0 + 0.10 * an_ + 0.07 * an2), bl_), bp * smoothstep(0.32, 0.66, vF.x) * mix(1.0, smoothstep(0.05, 0.14, t.r - t.b), bl_ * smoothstep(1.30, 1.34, vRest.z))); } if (vRest.z > 1.440 && abs(vRest.x) < 0.17) { float lu = dot(t, LW); t = mix(t, uTono, smoothstep(1.440, 1.462, vRest.z) * (1.0 - smoothstep(0.30, 0.45, lu)) * (1.0 - smoothstep(0.08, 0.17, t.r - t.b))); ao = mix(ao, max(ao, 0.90), smoothstep(1.440, 1.470, vRest.z)); }      if (!gl_FrontFacing && vRest.z > 1.40 && abs(vRest.x) < 0.2) { SH = 0.30; gl_FragColor = vec4(comoFoto(normalize(V + 0.6 * uKl), V, uTono * 0.80, 1.0, 1.0), 1.0); ${ctx.shaders.OUTPUT} return; }      // base del cuello: ni restos del fondo de la foto ni escalón
        t = mix(t, uTono, smoothstep(1.445, 1.482, vRest.z) * (1.0 - smoothstep(0.075, 0.10, abs(vRest.x))) * smoothstep(0.06, 0.18, t.r - t.b)); } if (m == 20 && vRest.z > 0.62 && vRest.z < 1.085 && abs(vRest.x) < 0.3) { float dn = 1.0 - smoothstep(0.08, 0.17, t.r - t.b); t = mix(t, vec3(0.455, 0.208, 0.106), dn); t = mix(t, vec3(0.405, 0.172, 0.086) * (0.93 + 0.10 * an(vRest * 60.0) + 0.06 * an(vRest * 300.0)), smoothstep(0.690, 0.775, vRest.z) * smoothstep(0.96, 0.93, vRest.z)); ao *= 1.0 - 0.45 * dn * smoothstep(0.90, 0.95, vRest.z); } 
      float dT = abs(vRest.x) > 0.24 || vRest.z > 1.50 || vRest.z < 1.16 ? 0.05 : -1.0, kT = -1.0; float eF = 1.0; if (m == 20 && vRest.z > 1.15 && vRest.z < 1.56 && abs(vRest.x) < 0.30) {      // el top, cosido: canto limpio
        dT = max(cantoTop(vRest), 1.187 - vRest.z); kT = smoothstep(-1.0, 1.0, dT / max(length(fwidth(vRest)) * 0.6, 1e-5)); vec3 m3 = texture2D(tA, uv, 2.0).rgb; float M3 = max(m3.r, max(m3.g, m3.b)), s3 = (M3 - min(m3.r, min(m3.g, m3.b))) / max(M3, 0.02);
        vec3 tp = vec3(0.425, 0.198, 0.103) * (0.95 + 0.10 * an(vRest * 190.0)); float vieja = smoothstep(0.003, 0.012, (1.0 - length(vec2(vRest.x / 0.071, min(vRest.z - 1.460, 0.0) / mix(0.083, 0.057, smoothstep(0.03, 0.09, vRest.y))))) * 0.074), foto = smoothstep(0.52, 0.66, s3) * (1.0 - zAx * 0.8) * (abs(vRest.x) < 0.090 ? vieja : smoothstep(0.002, 0.007, dT)) * (1.0 - smoothstep(1.390, 1.415, vRest.z) * smoothstep(0.085, 0.095, abs(vRest.x)) * smoothstep(0.200, 0.150, abs(vRest.x))); eF = foto; vec3 pl_ = mix(tp, t, foto); t = pl_; }
      float mx = max(t.r, max(t.g, t.b)), sat = (mx - min(t.r, min(t.g, t.b))) / max(mx, 0.02), piel = m == 21 ? 0.0 : smoothstep(0.30, 0.55, sat), e = dot(t, LW);
      float eT = mix(max(dot(texture2D(tA, uv, 2.4).rgb, LW), 0.42), 0.60, smoothstep(-0.040, -0.016, dT)), gm = 0.0, liso = m == 20 ? smoothstep(0.045, 0.0, vRest.y) * smoothstep(0.158, 0.128, abs(vRest.x)) * smoothstep(1.150, 1.170, vRest.z) : 0.0, eS = mix(0.25, e, (1.0 - zAx) * eF); if (kT >= 0.0) { kT = step(0.5, kT); piel = kT; } else if (m == 20 && vRest.z > 0.95) { float ps = piel; piel = smoothstep(0.35, 0.65, ps); t = mix(t, vec3(0.425, 0.198, 0.103) * (0.95 + 0.10 * an(vRest * 200.0)), piel * smoothstep(0.66, 0.54, sat)); }
      if (m == 20 && kT < 0.0 && vRest.z > 0.98 && abs(vRest.x) < 0.30) { float no = 1.0 - piel; t = mix(t, vec3(0.455, 0.208, 0.106), no); eS = mix(eS, 0.25, no); piel = 1.0; }      // la cintura es piel siempre: ni un resto de la ropa de la foto en el costado
      eT = mix(eT, 0.60, liso);      // por delante la tela va tirante: sin arrugas sobre el pecho
      float fw = fwidth(vRest.x) + fwidth(vRest.y) + fwidth(vRest.z), cer = 1.0 - smoothstep(0.0012, 0.0050, fw);
      { float hS = ((vRest.z < 0.86 || (vRest.z > 1.02 && vRest.z < 1.20) ? 0.0003 : 0.0010) * eS + 0.00006 * an(vRest * 520.0)) * cer, hC = 0.0016 * (m == 20 && vRest.z > 1.0 ? eT : e) * cer; vec3 nS = bump(N, hS), nC = bump(N, hC); N = normalize(mix(nC, nS, piel)); }
      if (m == 20) { gm = kT >= 0.0 ? smoothstep(1.224, 1.214, vRest.z) * (1.0 - kT) : 0.0; float kT_ = max(kT, 0.0), bo = smoothstep(0.0012, -0.0030, dT), fb = 1.0 - smoothstep(0.0010, 0.0035, fw); N = bump(N, (0.0014 * bo - 0.0007 * gsn(dT, -0.0105, 0.0010) * (1.0 - gm) * smoothstep(0.140, 0.122, abs(vRest.x)) - 0.0008 * gsn(vRest.z, 1.2085, 0.0010) * gm) * fb); ao *= 1.0 - 0.42 * kT_ * smoothstep(0.0075, 0.0, dT); t *= 1.0 - 0.22 * (1.0 - kT_) * mix(gsn(dT, -0.0105, 0.0008), gsn(vRest.z, 1.2085, 0.0009), gm) * fb; }      // el ribete tiene grosor, pespunte y hace sombra en la piel
      if (m == 21) { float cm = clamp(vF.z * 9.0, 0.0, 1.0), sg = vRest.x < 0.0 ? -1.0 : 1.0, fr = 1.0 - smoothstep(0.0, 0.10, vRest.y), rr = length(vec2(vRest.x, vRest.z - 0.84)); vec2 dg = vec2(vRest.x * sg + vRest.z, vRest.z - vRest.x * sg) * 0.707;      // pliegues suaves: caída hacia el bajo, tirones en diagonal desde la entrepierna y arrugas donde la tela se encoge
        float w1 = an(vec3(dg.y * 42.0, dg.x * 10.0, vRest.y * 14.0 + sg)) - 0.5, w2 = an(vec3(vRest.xy * 24.0, vRest.z * 5.0 + 3.0)) - 0.5, w3 = an(vec3(vRest.x * 13.0, vRest.y * 13.0, vRest.z * 58.0 + 0.8 * w2)) - 0.5, w4 = an(vec3(vRest.xy * 85.0, vRest.z * 14.0)) - 0.5;
        float hp = w1 * 0.0046 * smoothstep(0.17, 0.05, rr) * (0.35 + 0.65 * fr) + w2 * 0.0062 * smoothstep(1.0, 0.88, vRest.z) + w3 * 0.0060 * cm + w4 * 0.0012 * smoothstep(0.93, 0.985, vRest.z); N = bump(N, hp * smoothstep(0.0, 4.0, vF.x)); ao *= 1.0 - 0.18 * smoothstep(0.0, -0.3, w3) * cm;
        float tj = (sin((vRest.x + vRest.y) * 5200.0) * sin(vRest.z * 5200.0)) * (1.0 - smoothstep(0.0003, 0.0009, fw)); N = bump(N, 0.00005 * tj); t *= 1.0 + 0.06 * tj; }
      if (m == 21) { if (!gl_FrontFacing) ao *= 0.74; { float hw = fwidth(vF.x), ho = vF.x - 11.0; t *= 1.0 - 0.16 * (1.0 - smoothstep(1.0, 1.0 + hw, abs(ho))) * (1.0 - smoothstep(1.0, 4.0, hw)) - 0.10 * (1.0 - smoothstep(0.0, 1.6, vF.x)); N = bump(N, 0.0007 * smoothstep(13.0, 9.0, vF.x) * cer); }      // dobladillo nuevo
        float aw = fwidth(vF.y), l1 = smoothstep(0.0052 + aw, 0.0052 - aw, abs(vF.y)); t = mix(t, vec3(0.030, 0.032, 0.040), l1 * step(6.0, vF.x) * (aw < 2.5 * fw + 0.0002 ? 0.95 : 0.0)); float tr = sin(vRest.x * 2600.0 + vRest.y * 2600.0) * sin(vRest.z * 2600.0); t *= 1.0 + 0.035 * tr * cer; }
      float cal = 0.0, aCal = 0.0; if (m == 20 && vRest.z < 0.20 && abs(vRest.x) < 0.3) {      // calcetín bajo de correr: puño blando, canalé fino y sombra de contacto suave; por encima, piel
        float dC = vRest.z - 0.119 - 0.16 * (vRest.y - 0.075); aCal = atan(vRest.y - 0.074, abs(vRest.x) - 0.115); cal = 1.0 - smoothstep(-0.5, 0.5, dC / max(fwidth(vRest.z), 1e-5)); ao *= 1.0 - 0.30 * (1.0 - cal) * smoothstep(0.007, 0.0, dC); ao *= 1.0 - 0.35 * cal * smoothstep(0.105, 0.072, vRest.z);
        vec3 tc_ = vec3(0.60, 0.60, 0.61) * (0.95 + 0.05 * sin(aCal * 90.0) * cer) * (1.0 - 0.12 * smoothstep(-0.0012, 0.0, dC) - 0.10 * gsn(dC, -0.0115, 0.0009)) * (0.96 + 0.08 * an(vRest * 240.0)); t = mix(t, tc_, cal); piel = mix(piel, 0.0, cal); e = mix(e, 0.6, cal); }
      if (m == 20 && vRest.z > 1.02 && vRest.z < 1.22 && abs(vRest.x) < 0.25) { float sk = smoothstep(0.05, 0.13, t.r - t.b), lado = max(smoothstep(0.30, 0.62, vF.x), smoothstep(0.02, 0.06, vRest.y)); vec3 bs = vec3(0.455, 0.208, 0.106) * (1.0 + 0.07 * (an(vRest * 45.0) - 0.5) + 0.05 * (an(vRest * 400.0) - 0.5)); t = mix(t, bs, sk * lado * 0.92); vec3 tl = max(texture2D(tA, uv, 5.0).rgb, 0.02); t = mix(t, clamp(t / tl, 0.45, 1.30) * bs, sk * (1.0 - lado) * 0.88 * smoothstep(0.10, 0.18, tl.r - tl.b)); }      // costado y espalda: piel lisa, sin vetas
      if (m == 20 && abs(vRest.x) > 0.20 && abs(vRest.x) < 0.66 && piel > 0.5) { vec3 tl = max(texture2D(tA, uv, 6.0).rgb, 0.02); t = mix(t, clamp(t / tl, 0.6, 1.35) * vec3(0.462, 0.216, 0.112), 0.6 * smoothstep(0.20, 0.30, abs(vRest.x)) * smoothstep(0.66, 0.60, abs(vRest.x)) * smoothstep(0.10, 0.18, tl.r - tl.b)); }      // brazo: mismo tono de arriba abajo
      if (m == 20 && vRest.z > 0.16 && vRest.z < 0.86 && abs(vRest.x) < 0.32 && piel > 0.5) { vec3 tl = max(texture2D(tA, uv, 6.0).rgb, 0.02), tm = max(texture2D(tA, uv, 3.2).rgb, 0.02), hf = t / tm; t = mix(t, clamp(tm / tl, 0.96, 1.05) * clamp(hf, 0.95, 1.05) * vec3(0.462, 0.216, 0.112), 0.90 * smoothstep(0.10, 0.18, tl.r - tl.b) * smoothstep(0.16, 0.22, vRest.z)); }      // pierna: mismo tono, sin rayas
      float una = 0.0;
      if (m == 20 && abs(vRest.x) > 0.60) { vec3 tl = texture2D(tA, uv, 6.5).rgb; float nd = an(vRest * 70.0) - 0.5, nf = an(vRest * 380.0) - 0.5, pal = smoothstep(1.412, 1.392, vRest.z) * smoothstep(0.66, 0.70, abs(vRest.x)); tl = mix(vec3(0.448, 0.204, 0.104), tl, smoothstep(0.10, 0.18, tl.r - tl.b) * 0.25); t = mix(t, tl * (1.0 + 0.09 * nd + 0.06 * nf) * mix(vec3(1.0), vec3(1.05, 0.98, 0.97), pal), 0.90 * smoothstep(0.60, 0.65, abs(vRest.x))); }      // piel de la mano: tono propio, sin vetas de la foto
      if (m == 20 && abs(vRest.x) > 0.66) for (int i = 0; i < 10; i++) { vec3 q = vRest - uUc[i]; if (dot(q, q) > 2.0e-4) continue; float a = dot(q, uUd[i]), b = dot(q, cross(uUu[i], uUd[i])), w = uUw[i], l = w * 1.28; if (dot(q, uUu[i]) < -0.0042) continue;      // uñas
        float r = pow(pow(abs(a / l), 2.6) + pow(abs(b / w), 2.6), 1.0 / 2.6), aw = fwidth(r) + 0.02, k = 1.0 - smoothstep(1.0 - aw, 1.0 + aw, r); una = max(una, k); t *= 1.0 - 0.28 * smoothstep(0.30, 0.0, abs(r - 1.05)) * (1.0 - smoothstep(0.05, 0.6, aw)); t = mix(t, mix(vec3(0.56, 0.29, 0.22), vec3(0.70, 0.52, 0.44), smoothstep(0.70, 0.92, a / l)), k * 0.85); }
      if (m == 20) {
        float mh = 0.0; if (dT > -0.012 || vRest.z < 1.15) mh = (musculo() * 1.25 + musculo2()) * (1.0 - smoothstep(0.0035, 0.0100, fwidth(vRest.x) + fwidth(vRest.y) + fwidth(vRest.z))); vec3 Nm = bump(N, mh);      // fuera del if: las derivadas necesitan el vecino
        vec3 Nc = N, tc = t * 0.86; if (vRest.z > 1.10 && vRest.z < 1.52 && dT < 0.012) {       // top: canalé fino, canto con grosor y pliegues que tiran con el pecho y los hombros
          float ri = 0.135 * atan(vRest.x, 0.03 - vRest.y); float kr = (1.0 - smoothstep(0.0004, 0.0013, fw)) * smoothstep(-0.0100, -0.0125, dT); Nc = bump(Nc, 0.00022 * sin(ri * 2400.0) * kr); tc *= 1.0 + 0.05 * sin(ri * 2400.0) * kr;
          vec3 tb = texture2D(tA, uv, 2.6).rgb; float cb = smoothstep(0.26, 0.08, (max(tb.r, max(tb.g, tb.b)) - min(tb.r, min(tb.g, tb.b))) / max(max(tb.r, max(tb.g, tb.b)), 0.02)); Nc = bump(Nc, 0.0011 * cb * cer * smoothstep(-0.016, -0.040, dT) * (1.0 - gm) * (1.0 - liso)); 
          vec3 bu = uBl[0] + uBl[1]; float lz = vRest.z + 0.35 * abs(vRest.x) * (1.0 + 14.0 * bu.x), pl = an(vec3(vRest.x * 9.0 + bu.x * 30.0, 2.0, lz * 74.0 + bu.z * 60.0)) - 0.5, zo = gsn(vRest.z, 1.165, 0.040) + 0.8 * gsn(abs(vRest.x), 0.150, 0.035) * gsn(vRest.z, 1.27, 0.07); Nc = bump(Nc, 0.0042 * (1.0 - 0.93 * liso) * pl * zo * (0.6 + 26.0 * length(bu)) * cer);  }
        { float q1 = step(0.5, piel), q2 = (1.0 - q1) * step(1.0, vRest.z); N = normalize(Nm * q1 + Nc * q2 + N * (1.0 - q1 - q2)); t = mix(t, tc, q2); }      // mezcla sin ramas: dentro de un if las derivadas del canto salen mal
        if (piel > 0.5) { t *= min(1.0, 0.31 / max(dot(t, LW), 0.02)); t *= mix(vec3(1.0), vec3(1.05, 0.96, 0.90), smoothstep(1.28, 1.34, vRest.z) * smoothstep(1.462, 1.425, vRest.z) * smoothstep(0.21, 0.15, abs(vRest.x))); ao *= 1.0 - 0.34 * clamp(surco, 0.0, 1.0); }
      }
      if (m == 20) { float bz = smoothstep(0.98, 1.02, vRest.z) * smoothstep(1.17, 1.12, vRest.z) * step(abs(vRest.x), 0.25); SH = mix(SH, 1.0, max(0.62 * bz * piel, 0.55 * smoothstep(0.55, 0.66, abs(vRest.x)))); } else SH = mix(SH, 1.0, 0.42);      // lo que rebota del suelo claro y del propio cuerpo
      if (m == 20) t *= 1.0 + 0.16 * smoothstep(0.55, 0.68, abs(vRest.x));
      if (piel < 0.5 && vRest.z > 0.5) { float lt = kT >= 0.0 ? mix(dot(texture2D(tA, uv, 2.5).rgb, LW), 0.60, max(max(gm, liso), smoothstep(-0.040, -0.016, dT))) : dot(texture2D(tA, uv, 2.5).rgb, LW), raya = m == 21 ? smoothstep(0.10, 0.05, lt) : 0.0; float suT = m == 20 ? max(0.62 * gsn(vRest.x, 0.0, 0.085) * gsn(vRest.z, 1.318, 0.034), vRest.y > 0.05 ? gsn(vRest.x, 0.0, 0.055) * gsn(vRest.z, 1.27, 0.10) : 0.0) : 0.5 * smoothstep(0.945, 0.985, vRest.z); suT = smoothstep(0.30, 0.62, suT * (0.75 + 0.5 * an(vRest * 26.0))) * (0.65 + 0.35 * smoothstep(0.2, 0.9, uEffort)); t = mix(uRopa * (1.0 - 0.36 * suT) * clamp(lt / 0.62, m == 20 ? 0.62 : 0.30, 1.08), vec3(0.72), raya); }
      col = comoFoto(N, V, t, ao, piel) + una * keySpec(N, V, 70.0) * 0.10;
      gl_FragColor = vec4(col, 1.0); ${ctx.shaders.OUTPUT} }`, { tA: { value: ft }, uRopa: { value: new THREE.Color('#E2506A').multiplyScalar(1.35) }, uUc: { value: V3('c') }, uUd: { value: V3('d') }, uUu: { value: V3('u') }, uUw: { value: MA.unas.map((u) => u.w) } });
    // zapatillas
    const { zf, zt } = dat, g3 = geo(dat.D.zapas, true);
    const zm = mk(`void main() { ${ini}
      vec3 t = texture2D(tA, uv).rgb; { vec3 tf = texture2D(tB, clamp(vF.xy, 0.004, 0.996)).rgb; float w = gl_FrontFacing ? smoothstep(0.25, 0.75, vF.z) : 0.0; t = mix(t * vec3(0.98, 0.98, 1.02), tf, w); N = bump(N, 0.0014 * dot(tf, LW) * w); } if (!gl_FrontFacing) { ao = 0.55; t = vec3(0.34, 0.34, 0.36); }
      col = comoFoto(N, V, t, ao, 0.0); gl_FragColor = vec4(col, 1.0); ${ctx.shaders.OUTPUT} }`, { tA: { value: zt }, tB: { value: zf } });
    const za = new THREE.SkinnedMesh(g3, zm); za.frustumCulled = false; za.name = 'zapatillas'; body.add(za); za.bind(body.skeleton, body.bindMatrix);
    const cu = new THREE.SkinnedMesh(gg, cm); cu.frustumCulled = false; cu.name = 'cuerpo-foto'; body.add(cu); cu.bind(body.skeleton, body.bindMatrix);
    const TL = { h: h.tela, ...dat.D.tela }, sim = crear(THREE, TL, body.skeleton, cu, body.bindMatrix, vel), nf = TL.h.nf, gt = new THREE.BufferGeometry(), a5 = new Float32Array(nf * 4), a6 = new Float32Array(nf * 3), st = (n, a, c) => gt.setAttribute(n, new THREE.BufferAttribute(a, c)); for (let i = 0; i < nf; i++) { a5[i * 4] = TL.hz[i]; a5[i * 4 + 1] = TL.ray[i]; a5[i * 4 + 3] = 1; a6[i * 3] = TL.uv[i * 2]; a6[i * 3 + 1] = TL.uv[i * 2 + 1]; a6[i * 3 + 2] = 21; }
    st('position', sim.pos, 3); st('normal', sim.nor, 3); st('skinIndex', TL.fi, 4); st('skinWeight', TL.fw, 4); st('aF', a5, 4); st('aUvM', a6, 3); st('aCap', new Float32Array(nf).fill(5), 1); st('aT', new Float32Array(nf * 3), 3); gt.setIndex(new THREE.BufferAttribute(TL.F.slice(), 1)); gt.attributes.position.setUsage(THREE.DynamicDrawUsage); gt.attributes.normal.setUsage(THREE.DynamicDrawUsage);
    const pa = new THREE.SkinnedMesh(gt, cm); pa.frustumCulled = false; pa.name = 'pantalon'; body.add(pa); pa.bind(body.skeleton, body.bindMatrix);
    sim_ = sim; let ts = 0; cu.renderOrder = -1; cu.onBeforeRender = (rn) => { const t = performance.now() / 1000; let dt = t - ts; if (dt < 0.004) return; ts = t; dt = Math.min(dt, 0.034); sim.mueve(dt); for (let k = 0; k < 8; k++) U.uBl.value[k].copy(sim.bl[k]); const L = breathBeat.live, ob = L ? (L.inh ? L.f : 1 - L.f) : 0; U.uAire.value += (ob - U.uAire.value) * (1 - Math.exp(-dt * 7)); for (let i = 0; i < nf; i++) a5[i * 4 + 2] = sim.com[i]; gt.attributes.aF.needsUpdate = true; gt.attributes.position.needsUpdate = gt.attributes.normal.needsUpdate = true; SOM.flex?.(dt); SOM.pinta?.(rn); }; SOM.push(cu, pa, za); }
  const head = new THREE.SkinnedMesh(q, [solid, fino]);
  // hebras: cada pelo es una cinta de su grosor real; si no llega a un píxel, se pinta de un píxel y se transparenta en proporción
  let he; { const D0 = dat.D.hebras.D, { k, m, c } = h.hebras, nv = k * m * 2, I = new Uint32Array(k * (m - 1) * 6), gh = new THREE.BufferGeometry(), G_ = { p: 3, t: 3, n: 3, d: 4, e: 4 }, B_ = {}; for (const x in G_) B_[x] = new Float32Array(nv * G_[x]);
    for (let i = 0, w = 0; i < k * m; i++) { const o = i * c; for (let z = 0; z < 2; z++) { const j = i * 2 + z; for (let a = 0; a < 3; a++) { B_.p[j * 3 + a] = D0[o + a]; B_.t[j * 3 + a] = D0[o + 3 + a]; B_.n[j * 3 + a] = D0[o + 6 + a]; B_.e[j * 4 + a] = D0[o + 12 + a] * 0.01; } B_.d[j * 4] = z * 2 - 1; B_.d[j * 4 + 1] = D0[o + 9]; B_.d[j * 4 + 2] = D0[o + 10] * 0.001; B_.d[j * 4 + 3] = D0[o + 11] + 2 * D0[o + 16]; B_.e[j * 4 + 3] = D0[o + 15]; } if (i % m < m - 1) { const a = i * 2; I.set([a, a + 1, a + 2, a + 2, a + 1, a + 3], w); w += 6; } }
    gh.setAttribute('position', new THREE.BufferAttribute(B_.p, 3)); gh.setAttribute('aTn', new THREE.BufferAttribute(B_.t, 3)); gh.setAttribute('normal', new THREE.BufferAttribute(B_.n, 3)); gh.setAttribute('aD', new THREE.BufferAttribute(B_.d, 4)); gh.setAttribute('aE', new THREE.BufferAttribute(B_.e, 4)); gh.setIndex(new THREE.BufferAttribute(I, 1));
    U.uHM = { value: new THREE.Matrix4() }; U.uPxH = { value: 1000 }; U.uTm = { value: 0 };
    const mh = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: Object.assign(Object.create(null), U), vertexShader: `uniform mat4 uHM, uSMat; uniform sampler2D uSM; uniform vec3 uCola, uKl; uniform float uPxH, uBlink, uSOn, uTm; attribute vec3 aTn; attribute vec4 aD, aE; varying vec3 vN, vW, vRest, vT; varying vec4 vF; varying vec3 vUvM; varying float vSh, vSh2, vA;
      void main() { float fl = aE.w * (0.6 + 0.8 * fract(aD.w * 7.0)); vec3 p = position + uCola * aE.w + fl * vec3(sin(uTm * 6.1 + position.z * 31.0 + aD.w * 40.0) * sin(uTm * 2.3 + aD.w * 17.0), 0.7 * sin(uTm * 4.7 + position.z * 27.0 + aD.w * 23.0), 0.0) * 0.008 + aE.xyz * uBlink * 1.27; vec4 w = uHM * vec4(p, 1.0); vW = w.xyz; vRest = position; vN = mat3(uHM) * normal; vT = mat3(uHM) * aTn; vec4 a = projectionMatrix * viewMatrix * w, b = projectionMatrix * viewMatrix * (w + vec4(vT * 0.002, 0.0)); vec2 asp = vec2(projectionMatrix[1][1] / projectionMatrix[0][0], 1.0), d = (b.xy / b.w - a.xy / a.w) * asp; d = length(d) > 1e-7 ? normalize(d) : vec2(1.0, 0.0);
        float px = aD.z * projectionMatrix[1][1] / a.w * uPxH * 0.5, tg = max(px, 1.15); vA = clamp(px / tg, 0.0, 1.0); a.xy += vec2(-d.y, d.x) / asp * aD.x * tg / uPxH * a.w; gl_Position = a; gl_Position.z -= 0.00002 * a.w; vF = vec4(aD.y, aD.w, 0.0, 1.0); vUvM = vec3(0.0, 0.0, 30.0); vec4 q = uSMat * vec4(vW + uKl * 0.012, 1.0); vSh = uSOn > 0.5 ? mix(0.25, 1.0, step(q.z * 0.5 + 0.5, texture2D(uSM, q.xy * 0.5 + 0.5).r + 0.001)) : 1.0; vSh2 = 1.0; }`,
      fragmentShader: `${pre}\nvarying float vA;\n${f.includes('vec3 comoFoto(') ? '' : FOTO}\n${PELO}\nvoid main() { vec3 N = normalize(vN), V = normalize(cameraPosition - vW), T = normalize(vT); SH = vSh; float pe = step(1.5, vF.y) * step(vF.y, 3.5), cj = step(3.5, vF.y), z = fract(vF.y * 0.999); vec3 col = mix(peloLuz(N, V, T, 0.25 + 0.75 * z, z, 1.0), vec3(0.004, 0.003, 0.003), pe); col = mix(col, vec3(0.040, 0.021, 0.013) * (0.55 + 0.9 * z) * (0.35 + 0.8 * SH), cj); gl_FragColor = vec4(col, vA * mix(1.0, 1.0, pe)); ${ctx.shaders.OUTPUT} }` });
    he = new THREE.Mesh(gh, mh); he.frustumCulled = false; he.renderOrder = 6; he.name = 'hebras'; body.add(he); const dv = new THREE.Vector2(); he.onBeforeRender = (rn) => { U.uTm.value = performance.now() / 1000; const t = rn.getRenderTarget(); U.uPxH.value = t ? t.height : rn.getDrawingBufferSize(dv).y; }; }
  // sombras: ella misma, vista desde la luz, en un mapa de profundidad propio (una vez por fotograma)
  const SW = 768, SHh = 1344, srt = new THREE.WebGLRenderTarget(SW, SHh, { depthBuffer: true, generateMipmaps: false }); srt.depthTexture = new THREE.DepthTexture(SW, SHh, THREE.UnsignedIntType); U.uSM.value = srt.depthTexture;
  const sEsc = new THREE.Scene(), sCam = new THREE.OrthographicCamera(-0.62, 0.62, 1.085, -1.085, 0.5, 4.5), sPar = [], Uv = Object.assign(Object.create(null), U); delete Uv.uSM;
  const su = new THREE.Mesh(new THREE.PlaneGeometry(5, 3.4).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: Object.assign(Object.create(null), { uSM: U.uSM, uSMat: U.uSMat, uKl: U.uKl, uSOn: U.uSOn, uZone: U.uZone }),      // el foco también cae en el suelo y ella le hace sombra
      vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `precision highp float; uniform sampler2D uSM; uniform mat4 uSMat; uniform vec3 uKl, uZone; uniform float uSOn; varying vec3 vW;
        void main() { if (vW.z < -0.34) discard; vec3 c = (uSMat * vec4(vW, 1.0)).xyz * 0.5 + 0.5; float l = 0.0, a = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), zb = 0.0, nb = 0.0;
          for (int i = 0; i < 8; i++) { float f = float(i) + 0.5, h = f * 2.39996; float d = texture2D(uSM, c.xy + vec2(cos(h), sin(h)) * sqrt(f / 8.0) * 0.030 * vec2(0.806, 0.461)).r; if (d < c.z - 0.002) { zb += d; nb += 1.0; } }
          float w = nb > 0.5 ? clamp((c.z - zb / nb) * 0.20, 0.006, 0.075) : 0.0; if (nb > 0.5) for (int i = 0; i < 16; i++) { float f = float(i) + 0.5, h = a + f * 2.39996; l += step(c.z - 0.002, texture2D(uSM, c.xy + vec2(cos(h), sin(h)) * sqrt(f / 16.0) * w * vec2(0.806, 0.461)).r); } else l = 16.0;
          vec2 q = vec2(vW.x, vW.z - 0.18) / vec2(0.72, 0.62); float r = length(q), g = fract(sin(dot(floor(vW.xz * 420.0), vec2(12.9898, 78.233))) * 43758.5453);
          vec3 k = vec3(0.075, 0.069, 0.063) * exp(-r * r * 2.2) * smoothstep(-0.34, 0.12, vW.z) * (0.86 + 0.28 * g) * mix(1.0, l / 16.0, uSOn); gl_FragColor = vec4(k, 1.0); ${ctx.shaders.OUTPUT} }` })); su.position.y = 0.002; su.renderOrder = 4; su.frustumCulled = false; ctx.root.add(su);
  const sMat = new THREE.ShaderMaterial({ uniforms: Uv, vertexShader: v, side: THREE.DoubleSide, fragmentShader: 'precision highp float; varying vec4 vF; varying vec3 vUvM; void main() { if (vUvM.z > 20.5 && vUvM.z < 21.5 && vF.x < 0.0) discard; gl_FragColor = vec4(1.0); }' });
  const proyecta = (o) => { const k = new THREE.SkinnedMesh(o.geometry, sMat); k.frustumCulled = false; k.matrixAutoUpdate = false; k.bind(o.skeleton, o.bindMatrix); sEsc.add(k); sPar.push([k, o]); };
  const sPos = new THREE.Vector3(), sSal = new THREE.Color(); let sT = 0;
  const pintaSombra = (rn) => { const T = performance.now(); if (T - sT < 4) return; sT = T;
    const pel = body.skeleton.bones.find((b) => b.name === 'pelvis') || body.skeleton.bones[0]; sPos.setFromMatrixPosition(pel.matrixWorld); sPos.y = 0.93; sCam.position.copy(sPos).addScaledVector(U.uKl.value, 2.5); sCam.up.set(0, 1, 0); sCam.lookAt(sPos); sCam.updateMatrixWorld(); sCam.updateProjectionMatrix();
    U.uSMat.value.multiplyMatrices(sCam.projectionMatrix, sCam.matrixWorldInverse); for (const [k, o] of sPar) k.matrix.copy(o.matrixWorld);
    const rt = rn.getRenderTarget(), ac = rn.autoClear, xr = rn.xr.enabled, sm = rn.shadowMap.autoUpdate, cf = rn.getActiveCubeFace(), ml = rn.getActiveMipmapLevel(); rn.getClearColor(sSal); const al = rn.getClearAlpha();
    rn.xr.enabled = false; rn.shadowMap.autoUpdate = false; rn.autoClear = true; rn.setRenderTarget(srt); rn.clear(); rn.render(sEsc, sCam); rn.autoClear = ac; rn.xr.enabled = xr; rn.shadowMap.autoUpdate = sm; rn.setClearColor(sSal, al); rn.setRenderTarget(rt, cf, ml); U.uSOn.value = 1; }; head.frustumCulled = false; head.name = 'cabeza'; body.add(head); head.bind(body.skeleton, body.bindMatrix); SOM.push(head); SOM.forEach(proyecta); SOM.pinta = pintaSombra;
  // la coleta: un péndulo que tira del movimiento real de la cabeza
  const bone = body.skeleton.bones[h.hueso], P = new THREE.Vector3(), Pa = new THREE.Vector3(), Va = new THREE.Vector3(), X = new THREE.Vector3(), Xv = new THREE.Vector3(), Q = new THREE.Quaternion(), D = new THREE.Vector3(); let t0 = 0;
  // expresión: sonríe siempre un poco y de vez en cuando de verdad; la boca suelta el aire con la pantalla; la cabeza no va clavada
  const hb = body.skeleton.bones.find((b) => b.name === 'Head'), q0 = new THREE.Quaternion(), qx = new THREE.Quaternion(), rw = new THREE.Quaternion(), ev = new THREE.Euler(), V = { s: 0.3, o: 0, y: 0, p: 0, r: 0, ns: performance.now() / 1000 + 1.2, e: 0 };
  new THREE.Matrix4().copy(body.skeleton.boneInverses[body.skeleton.bones.indexOf(hb)]).invert().decompose(new THREE.Vector3(), rw, new THREE.Vector3()); const rwi = rw.clone().invert();
  const antes = body.skeleton.bones.map((b) => [b, Object.prototype.hasOwnProperty.call(b, 'updateMatrix') ? b.updateMatrix : null]);      // para devolver la robot tal cual
  const um = hb.updateMatrix; hb.updateMatrix = function () { q0.copy(this.quaternion); qx.setFromEuler(ev.set(V.p, V.r, V.y)); qx.premultiply(rwi).multiply(rw); this.quaternion.multiply(qx); const e0 = this.scale.x; this.scale.setScalar(e0 * 1.06); um.call(this); this.scale.setScalar(e0); this.quaternion.copy(q0); };
  // manos de corredora: puño flojo y pulgar apoyado (manos.json); abre y cierra un pelo con el braceo para que no vaya tiesa
  { const J = MA.giros, m0 = new THREE.Quaternion();
    for (const b of body.skeleton.bones) { const q = J[b.name]; if (!q) continue; const t = new THREE.Quaternion().fromArray(q), um = b.updateMatrix, f = b.name.endsWith('_l') ? 0 : 2.1;
      b.updateMatrix = function () { m0.copy(this.quaternion); this.quaternion.slerp(t, (0.93 + 0.07 * Math.sin(performance.now() * 0.0031 + f))); um.call(this); this.quaternion.copy(m0); }; } }
  { const GR = { spine_01: 0.8, spine_02: 1.2, spine_03: 1.4, clavicle_l: 1.6, clavicle_r: 1.6, upperarm_l: 3.2, upperarm_r: 3.2, lowerarm_l: 3.8, lowerarm_r: 3.8, hand_l: 5, hand_r: 5 }, m1 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), e1 = new THREE.Euler(); let hay = 0;
    for (const b of body.skeleton.bones) { const g = GR[b.name]; if (!g) continue; hay++; const o = b.updateMatrix, st = [0, 1, 2].map(() => ({ x: 0, v: 0, m: 0, n: 0 })); let tp = 0;
      b.updateMatrix = function () { const t = performance.now() / 1000, dt = Math.min(0.05, t - tp); if (dt > 0.003) { tp = t; for (const s of st) { if (t > s.n) { s.n = t + 0.35 + Math.random() * 0.9; s.m = (Math.random() * 2 - 1) * g * 0.01745; } s.v += ((s.m - s.x) * 38 - s.v * 11) * dt; s.x += s.v * dt; } } m1.copy(this.quaternion); this.quaternion.multiply(q1.setFromEuler(e1.set(st[0].x, st[1].x, st[2].x))); o.call(this); this.quaternion.copy(m1); }; }
    const PO = { spine_02: -3, spine_03: -6, neck_01: -12, Head: 17 }, q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), q4 = new THREE.Quaternion(), eX = new THREE.Vector3(1, 0, 0), v2 = new THREE.Vector3();      // postura: grados alrededor del eje de lado a lado (− = hacia atrás)
    for (const b of body.skeleton.bones) { if (!(b.name in PO)) continue; const o = b.updateMatrix; b.updateMatrix = function () { const g = PO[b.name]; if (!g || !this.parent) { o.call(this); return; } q4.copy(this.quaternion); this.parent.matrixWorld.decompose(v2, q2, new THREE.Vector3()); q3.setFromAxisAngle(eX, g * 0.01745); this.quaternion.premultiply(q2).premultiply(q3).premultiply(q2.invert()); o.call(this); this.quaternion.copy(q4); }; }
    if (hay < 9) console.warn('humana: huesos sin variar', hay, body.skeleton.bones.map((b) => b.name).join(' ')); }
  { const M_ = new THREE.Matrix4(), bi = new THREE.Matrix4().copy(body.bindMatrix).invert(), idx = ['thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r'].map((n) => body.skeleton.bones.findIndex((b) => b.name === n)); idx.forEach((i, k) => { if (i < 0) { console.warn('humana: falta hueso de pierna', k); return; } M_.copy(body.skeleton.boneInverses[i]).invert().premultiply(bi); U.uArt.value[k].setFromMatrixPosition(M_); }); if (U.uArt.value[0].x < 0) { const a = U.uArt.value; for (let k = 0; k < 3; k++) { const c = a[k]; a[k] = a[k + 3]; a[k + 3] = c; const j = idx[k]; idx[k] = idx[k + 3]; idx[k + 3] = j; } }
    const p = new THREE.Vector3(), mn = [9, 9], fx = U.uFlx.value; SOM.flex = (dt) => { [2, 5].forEach((k, j) => { p.setFromMatrixPosition(body.skeleton.bones[idx[k]].matrixWorld); mn[j] = Math.min(mn[j] + dt * 0.01, p.y); const c = p.y - mn[j] < 0.045 ? 1 : 0, e = j ? 'y' : 'x'; fx[e] += (c - fx[e]) * (1 - Math.exp(-dt * (c ? 26 : 9))); }); }; }
  const gesto = (t, dt) => { const L = breathBeat.live, ef = U.uEffort?.value || 0; if (t > V.ns + 3.4) V.ns = t + 3.5 + Math.random() * 4; const big = t > V.ns ? 1 : 0, sua = (a, b, v) => a + (b - a) * (1 - Math.exp(-dt * v));
    const ts = big ? 0.66 : 0.13 - 0.05 * ef, out = L ? (L.inh ? 0.04 : 0.34 * Math.sin(Math.PI * Math.min(1, Math.max(0, L.f)))) : 0; V.s = sua(V.s, ts, 3.2); V.o = sua(V.o, out * (1 - 0.75 * V.s), 9); U.uSonrie.value = V.s; U.uBocaA.value = V.o;
    if (!(t < V.nm)) { V.nm = t + 0.8 + Math.random() * 2.2; V.mx = (Math.random() - 0.5) * 0.14; V.my = (Math.random() - 0.5) * 0.10; } U.uMira.value.x += ((V.mx || 0) - U.uMira.value.x) * Math.min(1, dt * 26); U.uMira.value.y += ((V.my || 0) - U.uMira.value.y) * Math.min(1, dt * 26);
    V.y = 0.055 * Math.sin(t * 0.43) + 0.03 * Math.sin(t * 0.97 + 1); V.r = 0.014 * Math.sin(t * 0.31 + 2) + 0.012 * (V.s - 0.3); V.p = 0.018 * Math.sin(t * 0.61) + 0.030 * (V.s - 0.3); };
  let bk = performance.now() / 1000 + 2; const mCab = new THREE.Matrix4(), invCab = body.skeleton.boneInverses[body.skeleton.bones.indexOf(hb)];
  head.onBeforeRender = () => { const t = performance.now() / 1000, dt = Math.min(0.05, t - t0); if (dt < 0.004) return; if (t > bk + 0.19) bk = t + 1.6 + Math.random() * 3.2; { const u = (t - bk) / 0.17, b = u < 0 || u > 1 ? 0 : u < 0.38 ? u / 0.38 : 1 - (u - 0.38) / 0.62; U.uBlink.value = Math.max(0.23 + 0.05 * (U.uEffort?.value || 0), b * b * (3 - 2 * b)); } gesto(t, dt); bone.getWorldPosition(P); U.uCab.value.setFromMatrix4(mCab.multiplyMatrices(hb.matrixWorld, invCab)); U.uHM.value.multiplyMatrices(mCab, body.bindMatrix);
    if (t0) { D.copy(P).sub(Pa).divideScalar(dt); const ax = D.x - Va.x, ay = D.y - Va.y, az = D.z - Va.z; Va.lerp(D, 0.6);
      const k = 62, c = 3.2; Xv.x += (-k * X.x - c * Xv.x) * dt - ax * 0.55; Xv.y += (-k * X.y - c * Xv.y) * dt - ay * 0.30; Xv.z += (-k * X.z - c * Xv.z) * dt - az * 0.35; X.addScaledVector(Xv, dt); X.clampLength(0, 0.085);
      body.getWorldQuaternion(Q).invert(); D.copy(X).applyQuaternion(Q); U.uCola.value.copy(D); }
    Pa.copy(P); t0 = t; };

  // ── encender y apagar ──
  const suyos = [...SOM.filter((o) => o.isMesh), he, su], mios = body.skeleton.bones.map((b) => b.updateMatrix); let on = null, t1 = 0, fr = 0, tu = 0, mal = 0, visto = 0;
  const ver = (b) => { if (on === b) return; on = b; for (const o of suyos) o.visible = b; body.geometry.setDrawRange(0, b ? 0 : Infinity);
    antes.forEach(([k, f], i) => { if (b) k.updateMatrix = mios[i]; else if (f) k.updateMatrix = f; else delete k.updateMatrix; }); };
  ver(false);
  // el sombreador depende de dónde se pinta: se compila contra un destino como el de la app, antes de enseñarla
  const compila = async () => { const rn = ctx.renderer, rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }), a = rn.getRenderTarget(), pr = []; try { rn.setRenderTarget(rt); pr.push(rn.compileAsync(body, ctx.camera, ctx.scene), rn.compileAsync(su, ctx.camera, ctx.scene)); rn.setRenderTarget(srt); pr.push(rn.compileAsync(sEsc, sCam)); } finally { rn.setRenderTarget(a); } try { await Promise.all(pr); } finally { rt.dispose(); } };
  // si el móvil no puede (menos de 26 imágenes por segundo, dos veces seguidas y con la calidad ya baja), vuelve la robot y se apunta en el diagnóstico
  const paso = (kmh, nivel) => { if (!on) return; vel.kmh = kmh; const t = performance.now(), dt = t - tu; tu = t; if (dt > 400 || !(kmh > 1)) { t1 = t + 5000; fr = 0; return; }      // en pausa la app ya pinta menos: no cuenta
    if (t < t1) return; if (!fr) { fr = 1; t1 = t; paso.i = t; return; } fr++; t1 = t;
    if (t - paso.i < 6000) return; const fps = (fr - 1) * 1000 / (t - paso.i); fr = 0; visto++; if (visto === 2) diagMark('lucia.humana', { fps, tela: sim_.mide.ms, nivel }); if (fps < 26 && nivel <= 1) mal++; else mal = 0;
    if (mal >= 2) { diagMark('lucia.robot', { fps }); ver(false); } };
  return { ver, paso, compila, get on() { return !!on; }, dispose() { ver(false); srt.depthTexture?.dispose(); srt.dispose(); sMat.dispose(); } };
}
