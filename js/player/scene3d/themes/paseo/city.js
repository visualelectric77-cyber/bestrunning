// COPIA GENERADA por tools/costa-lab/herramientas/a-la-app.sh: no editar aquí; se trabaja en tools/costa-lab/ y se vuelve a pasar el guion.
// RITMUP · costa-lab · LA PRIMERA LÍNEA: bloques de apartamentos de costa mediterránea (5 a 14 plantas, blancos, crema,
// arena, salmón), con sus terrazas corridas de verdad —forjado que vuela, peto de obra o barandilla de vidrio—, toldos
// de colores, bajos comerciales y huecos entre fincas. Cada parcela (26 m) es un elemento del mundo: no se repite.
// El cuerpo es una caja con la fachada pintada por píxel (puertas correderas, persianas a medio bajar, alguna luz
// encendida, vidrio que refleja el cielo del lado del sol); terrazas, petos y toldos son instancias con volumen real.
import { ATMOS_GLSL, AIR_FN } from './atmos.js';
import { hash, makeRow, merge } from './geo.js';

const LOT = 26;
const FLOOR_H = 3.05;
const GROUND_H = 4.3;
const MAXF = 14;
const AWN = 36;       // toldos por parcela (como mucho)
const SHOP = 6;       // toldos de los bajos
const TERR = 5;       // mesas de terraza por parcela
const TOWEL = 10;     // toallas tendidas en los petos

// toallas de playa secándose en las terrazas
const TOWELS = [[0.75, 0.2, 0.12], [0.1, 0.3, 0.6], [0.85, 0.7, 0.2], [0.8, 0.8, 0.78], [0.1, 0.5, 0.45], [0.7, 0.3, 0.5]];

/** Terraza de bar: velador redondo, tres sillas de aluminio y sombrilla de lona. Todo de revolución, sin cajas. */
function terraceGeometry(THREE, canvas) {
  const col = (g, c) => { g.userData.color = c; return g; };
  const ALU = [0.6, 0.61, 0.62]; const TOP = [0.7, 0.69, 0.66]; const SEAT = [0.2, 0.22, 0.25];
  const cyl = (r0, r1, h, n, y, x = 0, z = 0) => new THREE.CylinderGeometry(r0, r1, h, n).translate(x, y, z);
  const parts = [col(cyl(0.36, 0.36, 0.03, 10, 0.745), TOP), col(cyl(0.03, 0.03, 0.72, 6, 0.37), ALU), col(cyl(0.2, 0.24, 0.03, 6, 0.015), ALU)];
  for (const a of [0.5, 2.6, 4.5]) {
    const cx = 0.66 * Math.cos(a); const cz = 0.66 * Math.sin(a);
    parts.push(col(cyl(0.2, 0.2, 0.035, 8, 0.45, cx, cz), SEAT), col(cyl(0.022, 0.022, 0.44, 4, 0.22, cx, cz), ALU));
    // respaldo curvo, por fuera
    const back = new THREE.CylinderGeometry(0.2, 0.2, 0.3, 4, 1, true, -0.8, 1.6);
    back.rotateY(Math.PI / 2 - a).translate(cx, 0.7, cz);
    parts.push(col(back, ALU));
  }
  parts.push(col(cyl(0.025, 0.025, 2.35, 4, 1.175, 0.0, 0.0), ALU));
  parts.push(col(new THREE.ConeGeometry(1.45, 0.5, 8, 1, true).translate(0, 2.42, 0), canvas));
  return merge(THREE, parts, { name: 'color', size: 3, fill: [1, 1, 1] });
}

// paredes (lineal): cal, crema, arena, ocre claro, salmón, gris perla, blanco roto, terracota suave
const WALLS = [[0.54, 0.52, 0.48], [0.52, 0.46, 0.35], [0.48, 0.4, 0.28], [0.5, 0.37, 0.21], [0.54, 0.33, 0.27], [0.4, 0.43, 0.45], [0.56, 0.54, 0.5], [0.44, 0.25, 0.18], [0.3, 0.44, 0.44], [0.56, 0.5, 0.33], [0.58, 0.4, 0.36], [0.5, 0.45, 0.3]];
// toldos: verde botella, azul marino, naranja teja, crudo, burdeos, verde agua
const AWNS = [[0.07, 0.24, 0.13], [0.06, 0.12, 0.3], [0.62, 0.24, 0.06], [0.72, 0.66, 0.5], [0.4, 0.07, 0.08], [0.2, 0.42, 0.4]];

const bodyVert = (bend) => /* glsl */ `
attribute vec3 aCol;
attribute vec4 aB;       // plantas, semilla, altura de los bajos, altura de planta
varying vec3 vL, vSc, vN, vW, vCol;
varying vec4 vB;
${bend.glsl}
void main() {
  vSc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vL = position * vSc;
  vCol = aCol; vB = aB;
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vN = normal;
  vN.z += vN.x * bendTurn(w.z);
  w.x += bendX(w.z);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const BODY_FRAG = /* glsl */ `
uniform vec3 uSunE, uAmbSky, uAmbGnd;
uniform float uLights;
varying vec3 vL, vSc, vN, vW, vCol;
varying vec4 vB;
${ATMOS_GLSL}
${AIR_FN}
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float bx(float x, float a, float b, float w) { return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  float hY = vL.y + 0.5 * vSc.y;
  vec3 alb = vCol;
  vec3 emis = vec3(0.0);
  float glass = 0.0;
  float seed = vB.y;
  bool side = abs(vN.x) < 0.5;
  if (abs(vN.y) < 0.5) {
    bool front = !side && vN.x < 0.0;
    float uu = side ? vL.x + 0.5 * vSc.x : vL.z + 0.5 * vSc.z;
    float W = side ? vSc.x : vSc.z;
    float gH = vB.z, fH = vB.w;
    float aw = fwidth(uu) * 0.8 + 0.003;
    float ah = fwidth(hY) * 0.8 + 0.003;
    if (hY < gH) {
      if (front) {
        // bajos comerciales entre machones: a esta hora casi todo tiene la persiana echada; algún escaparate, algún
        // local ya abierto con luz dentro, y el portal de la finca. Encima, el rótulo con sus letras.
        float nb = max(1.0, floor(W / 4.6)); float bw = W / nb;
        float bi = floor(uu / bw); float tx = fract(uu / bw) * bw;
        float hs = h21(vec2(bi + seed * 17.0, 3.0));
        float hs2 = fract(hs * 7.31);
        float det = 1.0 - smoothstep(0.012, 0.05, aw);          // el detalle fino se funde de lejos
        float top = gH - 1.1;
        float inX = bx(tx, 0.3, bw - 0.3, aw);
        float sg = inX * bx(hY, gH - 0.95, gH - 0.3, ah);
        alb = mix(vec3(0.25, 0.24, 0.225), vCol * 0.8, smoothstep(0.4 - ah, 0.4 + ah, hY));   // zócalo de piedra
        float g = 0.0;
        if (hs < 0.4) {
          // persiana metálica
          float op = inX * bx(hY, 0.05, top, ah);
          vec3 sc = mix(vec3(0.33, 0.34, 0.35), mix(vec3(0.13, 0.23, 0.17), vec3(0.4, 0.36, 0.28), step(0.5, hs2)), step(0.55, fract(hs * 23.0)));
          sc *= 0.84 + 0.16 * mix(0.5, step(0.5, fract(hY * 9.0)), det);
          sc *= 0.78 + 0.22 * smoothstep(0.0, 1.3, hY);
          alb = mix(alb, sc, op);
        } else if (hs < 0.52) {
          // portal: puerta de vidrio con su carpintería y la luz del zaguán
          float dx = abs(tx - bw * 0.5);
          float door = (1.0 - smoothstep(0.85 - aw, 0.85 + aw, dx)) * bx(hY, 0.04, top - 0.1, ah);
          float fr = max(step(0.78, dx), max(1.0 - smoothstep(0.03, 0.03 + aw, dx), 1.0 - smoothstep(0.035, 0.035 + ah, abs(hY - (top - 0.75)))));
          alb = mix(alb, vec3(0.045, 0.05, 0.055), door);
          alb = mix(alb, vec3(0.2, 0.15, 0.1), door * fr * det);
          g = door * (1.0 - fr * det);
          emis = vec3(1.0, 0.75, 0.48) * g * 0.4 * uLights * smoothstep(0.0, top, hY);
        } else {
          // escaparate: zócalo, montantes y travesaño; los que ya han abierto tienen luz y estantes dentro
          float op = inX * bx(hY, 0.4, top, ah);
          float pw = (bw - 0.6) / 3.0;
          float mx = pw * (0.5 - abs(fract((tx - 0.3) / pw) - 0.5));
          float fr = max(1.0 - smoothstep(0.028, 0.028 + aw, mx), 1.0 - smoothstep(0.028, 0.028 + ah, abs(hY - (top - 0.55)))) * det;
          alb = mix(alb, vec3(0.04, 0.05, 0.055), op);
          alb = mix(alb, mix(vec3(0.08, 0.08, 0.085), vec3(0.55, 0.55, 0.53), step(0.5, hs2)), op * fr);
          g = op * (1.0 - fr);
          float shelf = mix(0.8, 0.55 + 0.45 * step(0.4, fract(hY * 2.4)), det) * (0.7 + 0.3 * h21(vec2(floor(tx * 1.3), bi + seed)));
          emis = vec3(1.0, 0.72, 0.42) * g * step(0.8, hs) * 0.6 * shelf * uLights;
        }
        vec3 sgc = mix(vec3(0.7, 0.67, 0.6), vec3(0.12 + 0.45 * hs, 0.2, 0.42 - 0.3 * hs), step(0.45, hs));
        alb = mix(alb, sgc, sg * 0.92);
        float lx = tx - bw * 0.5;
        float let = step(abs(lx), 0.7 + 0.9 * hs2) * step(0.24, fract(lx * 4.5)) * step(0.14, h21(vec2(floor(lx * 4.5) + 40.0, bi + seed * 5.0)))
          * bx(hY, gH - 0.77, gH - 0.49, ah);
        alb = mix(alb, hs < 0.45 ? vec3(0.07, 0.07, 0.075) : vec3(0.8, 0.78, 0.72), let * sg * det * 0.85);
        glass = g;
      } else alb = vCol * 0.8;
    } else {
      float fy = (hY - gH) / fH; float fl = floor(fy); float ty = fract(fy) * fH;
      float bay = front ? 3.3 : 3.7; float nb = max(1.0, floor(W / bay)); float bw = W / nb;
      float bi = floor(uu / bw); float tx = fract(uu / bw) * bw;
      float hs = h21(vec2(bi + seed * 31.0, fl + seed * 7.0));
      float g = front
        ? bx(tx, 0.42, bw - 0.42, aw) * bx(ty, 0.05, 2.32, ah)
        : bx(tx, bw * 0.5 - 0.6, bw * 0.5 + 0.6, aw) * bx(ty, 0.95, 2.2, ah) * step(0.22, hs);
      g *= step(fl, vB.x - 0.5);
      // persiana a medio bajar (lamas claras)
      float bf = (0.12 + 0.88 * fract(hs * 7.3)) * step(0.35, fract(hs * 3.1));
      float y0 = front ? 0.05 : 0.95; float y1 = front ? 2.32 : 2.2;
      float blind = g * smoothstep(-ah, ah, ty - (y1 - (y1 - y0) * bf));
      alb = mix(vCol, vec3(0.04, 0.05, 0.06), g);
      alb = mix(alb, vec3(0.74, 0.73, 0.7) * (0.9 + 0.1 * step(0.5, fract(ty * 16.0))), blind);
      glass = g * (1.0 - blind);
      // la carpintería parte la corredera en dos hojas
      if (front) alb = mix(alb, vec3(0.55, 0.55, 0.54), g * (1.0 - blind) * (1.0 - smoothstep(0.02, 0.02 + aw, abs(tx - bw * 0.5))));
      emis = vec3(1.0, 0.72, 0.42) * glass * step(1.0 - 0.09 * uLights, fract(hs * 13.7)) * 1.1;
      // bajo cada forjado la pared de la terraza queda en penumbra
      if (front) alb *= 0.74 + 0.26 * smoothstep(fH - 0.5, fH - 1.9, ty);
      else alb *= 1.0 - 0.1 * bx(ty, fH - 0.25, fH, ah);
    }
    // desconchones y churretes suaves
    alb *= 0.9 + 0.1 * h21(floor(vec2(uu * 0.7, hY * 0.23) + seed));
    // el revoco envejece: más sucio hacia abajo y bajo las cornisas
    alb *= 0.88 + 0.12 * smoothstep(0.0, 9.0, hY);
  } else alb = vec3(0.3, 0.29, 0.28);
  float nl = max(dot(N, uSunDir), 0.0);
  vec3 col = alb * (uSunE * 0.318 * nl + mix(uAmbGnd, uAmbSky, N.y * 0.5 + 0.5));
  if (glass > 0.001) {
    vec3 R = reflect(-V, N);
    float fr = 0.05 + 0.95 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
    vec3 rc = min(atmSky(vec3(R.x, abs(R.y), R.z)), vec3(2.2));
    col = mix(col, col * (1.0 - fr) + rc * fr, glass);
    col += uSunCol * glass * min(fr, 0.3) * 1.8 * pow(max(dot(R, uSunDir), 0.0), 1400.0);
  }
  col += emis;
  gl_FragColor = vec4(airMix(col, vW), 1.0);
}`;

/**
 * @param {object} o  { BX: x de la línea de fachada, ahead: m que se ven por delante, std(mat) → material Standard con
 *                      bruma y curva ya aplicadas }
 */
export function createCity(ctx, atm, bend, o) {
  const { THREE, root } = ctx;
  const BX = o.BX;
  const n = Math.ceil((o.ahead + 60) / LOT) + 1;
  const back = 2;
  const box = new THREE.BoxGeometry(1, 1, 1);
  const uni = {
    ...atm.u, ...bend.u,
    uSunE: { value: new THREE.Color(1, 1, 1) }, uAmbSky: { value: new THREE.Color(0.2, 0.25, 0.3) }, uAmbGnd: { value: new THREE.Color(0.1, 0.08, 0.06) },
    uLights: { value: 1 },
  };
  const bodyGeo = box.clone();
  const aCol = new THREE.InstancedBufferAttribute(new Float32Array(n * 2 * 3), 3);
  const aB = new THREE.InstancedBufferAttribute(new Float32Array(n * 2 * 4), 4);
  bodyGeo.setAttribute('aCol', aCol); bodyGeo.setAttribute('aB', aB);
  const bodies = new THREE.InstancedMesh(bodyGeo, new THREE.ShaderMaterial({ uniforms: uni, vertexShader: bodyVert(bend), fragmentShader: BODY_FRAG }), n * 2);
  const white = () => new THREE.MeshStandardMaterial({ color: 0xc2bdb4, roughness: 0.85, metalness: 0 });
  const slabs = new THREE.InstancedMesh(box, o.std(white()), n * (MAXF + 1));
  const walls = new THREE.InstancedMesh(box, o.std(white()), n * MAXF);
  const glassMat = o.std(new THREE.MeshStandardMaterial({ color: new THREE.Color(0.1, 0.14, 0.15), roughness: 0.72, metalness: 0.0, envMapIntensity: 0.9, transparent: true, opacity: 0.7 }));
  const glass = new THREE.InstancedMesh(box, glassMat, n * MAXF);
  const awns = new THREE.InstancedMesh(box, o.std(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0, side: THREE.DoubleSide })), n * AWN);
  // bajos con vida: toldos sobre los escaparates, terrazas de bar en la acera y toallas tendidas en los petos
  const shops = new THREE.InstancedMesh(box, awns.material, n * SHOP);
  const towels = new THREE.InstancedMesh(box, awns.material, n * TOWEL);
  const terrMat = o.std(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide }));
  const terr = [[0.74, 0.7, 0.6], [0.5, 0.1, 0.1], [0.08, 0.2, 0.36]].map((c) => new THREE.InstancedMesh(terraceGeometry(THREE, c), terrMat, n * TERR));
  const all = [bodies, slabs, walls, glass, awns, shops, towels, ...terr];
  const M = new THREE.Matrix4(); const P = new THREE.Vector3(); const Q = new THREE.Quaternion(); const S = new THREE.Vector3(); const E = new THREE.Euler();
  const C = new THREE.Color();
  const put = (mesh, i, x, y, z, sx, sy, sz, rz = 0) => { P.set(x, y, z); S.set(sx, sy, sz); E.set(0, 0, rz); Q.setFromEuler(E); M.compose(P, Q, S); mesh.setMatrixAt(i, M); };
  const hide = (mesh, i) => put(mesh, i, 0, -50, 0, 0, 0, 0);

  function layout(base, row) {
    for (const m of terr) m.userData.c = 0;
    for (let i = 0; i < n; i++) {
      const k = row.kOf(i);
      const z = row.zOf(i);
      const kind = hash(k, 1);
      const gap = kind < 0.09;                                    // bocacalle: no hay finca
      const hotel = kind > 0.9;
      const floors = gap ? 0 : hotel ? 11 + Math.floor(hash(k, 2) * 4) : 4 + Math.floor(hash(k, 2) * 6.99);
      const W = hotel ? 24.5 : 16 + 8.5 * hash(k, 3);
      const D = 15;
      const H = GROUND_H + floors * FLOOR_H + 1.1;
      const wc = WALLS[Math.floor(hash(k, 4) * WALLS.length)];
      const zc = z + (hash(k, 5) - 0.5) * (LOT - W - 0.6);
      const setback = hash(k, 12) < 0.25 ? 2.5 : 0;
      const fx = BX + setback;
      // cuerpo + ático retranqueado
      if (gap) { hide(bodies, i * 2); hide(bodies, i * 2 + 1); } else {
        put(bodies, i * 2, fx + D / 2, H / 2, zc, D, H, W);
        aCol.setXYZ(i * 2, wc[0], wc[1], wc[2]); aB.setXYZW(i * 2, floors, hash(k, 6) * 10, GROUND_H, FLOOR_H);
        const ph = hash(k, 7) < 0.6;
        if (ph) {
          put(bodies, i * 2 + 1, fx + 3 + (D - 4) / 2, H + 1.5, zc, D - 5, 3.0, W * (0.45 + 0.4 * hash(k, 8)));
          aCol.setXYZ(i * 2 + 1, wc[0] * 0.96, wc[1] * 0.96, wc[2] * 0.96); aB.setXYZW(i * 2 + 1, 1, hash(k, 9) * 10, 0.0, 3.0);
        } else hide(bodies, i * 2 + 1);
      }
      // terrazas: forjado que vuela 1,5 m y su peto (obra o vidrio)
      const glassRail = hash(k, 10) < 0.45;
      const edge = hash(k, 13) < 0.5 ? [0.68, 0.67, 0.64] : [wc[0] * 0.92, wc[1] * 0.92, wc[2] * 0.92];
      for (let f = 0; f <= MAXF; f++) {
        const si = i * (MAXF + 1) + f;
        if (gap || f > floors) { hide(slabs, si); } else {
          const y = GROUND_H + f * FLOOR_H;
          const dep = f === 0 ? 1.9 : 1.5;
          put(slabs, si, fx - dep / 2, y - 0.09, zc, dep + 0.02, 0.2, W + 0.24);
          slabs.setColorAt(si, C.setRGB(edge[0], edge[1], edge[2]));
        }
        if (f < MAXF) {
          const ri = i * MAXF + f;
          const on = !gap && f < floors;
          const y = GROUND_H + f * FLOOR_H;
          if (on && !glassRail) { put(walls, ri, fx - 1.44, y + 0.52, zc, 0.12, 1.02, W + 0.24); walls.setColorAt(ri, C.setRGB(edge[0], edge[1], edge[2])); } else hide(walls, ri);
          if (on && glassRail) put(glass, ri, fx - 1.47, y + 0.56, zc, 0.03, 1.0, W + 0.2); else hide(glass, ri);
        }
      }
      // toldos: cada finca, de un color; unas terrazas lo llevan echado y otras no
      const ac = AWNS[Math.floor(hash(k, 14) * AWNS.length)];
      const awnK = gap ? 0 : 0.25 + 0.5 * hash(k, 15);
      const nb = Math.max(1, Math.floor(W / 3.3)); const bw = W / nb;
      let a = 0;
      for (let f = 0; f < floors && a < AWN; f++) {
        for (let b = 0; b < nb && a < AWN; b++) {
          if (hash(k * 131 + f * 17 + b, 16) > awnK) continue;
          const out = 0.9 + 0.5 * hash(k * 131 + f * 17 + b, 17);
          put(awns, i * AWN + a, fx - 0.2 - out * 0.45, GROUND_H + f * FLOOR_H + 2.52 - out * 0.2, zc - W / 2 + (b + 0.5) * bw, out, 0.035, bw - 0.5, 0.42);
          awns.setColorAt(i * AWN + a, C.setRGB(ac[0], ac[1], ac[2]));
          a++;
        }
      }
      for (; a < AWN; a++) hide(awns, i * AWN + a);
      // bajos: toldo recogido o echado sobre algunos locales
      const nbS = Math.max(1, Math.floor(W / 4.6)); const bwS = W / nbS;
      let sa = 0;
      for (let b = 0; !gap && b < nbS && sa < SHOP; b++) {
        if (hash(k * 71 + b, 21) > 0.62) continue;
        const sc = AWNS[Math.floor(hash(k * 71 + b, 22) * AWNS.length)];
        const out = 1.0 + 0.9 * hash(k * 71 + b, 23);
        put(shops, i * SHOP + sa, fx - out * 0.47, GROUND_H - 1.12 - out * 0.16, zc - W / 2 + (b + 0.5) * bwS, out, 0.04, bwS - 0.7, 0.34);
        shops.setColorAt(i * SHOP + sa, C.setRGB(sc[0], sc[1], sc[2]));
        sa++;
      }
      for (; sa < SHOP; sa++) hide(shops, i * SHOP + sa);
      // terraza de bar en la acera (solo si la finca no está retranqueada: ahí hay jardín)
      if (!gap && !setback && i < back + 9 && hash(k, 25) < 0.5) {       // solo hasta unos 230 m: más lejos no se distinguen
        const m = terr[Math.floor(hash(k, 26) * terr.length) % terr.length];
        const nT = 3 + Math.floor(hash(k, 27) * (TERR - 2));
        const z0 = zc - W / 2 + 1.6 + (W - 3.2 - (nT - 1) * 2.7) * hash(k, 28);
        for (let t = 0; t < nT; t++) {
          P.set(fx - 1.05 - 0.25 * hash(k * 9 + t, 29), 0, z0 + t * 2.7); S.set(1, 1, 1); E.set(0, 6.28 * hash(k * 9 + t, 30), 0); Q.setFromEuler(E); M.compose(P, Q, S);
          m.setMatrixAt(m.userData.c++, M);
        }
      }
      // toallas tendidas en algunos petos
      let tw = 0;
      for (let f = 0; !gap && f < floors && tw < TOWEL; f++) {
        for (let b = 0; b < nb && tw < TOWEL; b++) {
          if (hash(k * 57 + f * 13 + b, 33) > 0.09) continue;
          const tc = TOWELS[Math.floor(hash(k * 57 + f * 13 + b, 34) * TOWELS.length)];
          put(towels, i * TOWEL + tw, fx - 1.52, GROUND_H + f * FLOOR_H + 0.74, zc - W / 2 + (b + 0.25 + 0.5 * hash(k * 57 + f * 13 + b, 35)) * bw, 0.03, 0.62, 0.95);
          towels.setColorAt(i * TOWEL + tw, C.setRGB(tc[0], tc[1], tc[2]));
          tw++;
        }
      }
      for (; tw < TOWEL; tw++) hide(towels, i * TOWEL + tw);
    }
    for (const m of terr) m.count = m.userData.c;
    for (const m of all) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    aCol.needsUpdate = true; aB.needsUpdate = true;
  }
  // instanceColor existe desde el principio (si no, three compila el material sin él)
  for (const m of [slabs, walls, awns, shops, towels]) m.setColorAt(0, C.setRGB(1, 1, 1));
  const row = makeRow(THREE, root, { D: LOT, n, back, layout });
  for (const m of all) { m.frustumCulled = false; row.group.add(m); }
  glass.renderOrder = 5;
  return { row, uni, meshes: { bodies, slabs, walls, glass, awns }, update(S) { row.update(S); } };
}
