// PISTA-LAB · pantallas LED de retransmisión (solo vídeo; la app no se toca).
//  · Anillo de vallas LED delante del muro (0,9 m de alto, toda la vuelta): paneles de 8 m que alternan logo, zona y
//    velocidad, y lema, con cortinillas escalonadas que dan la vuelta al estadio; a la altura de Lucía, flechas del
//    color de su zona que corren a su velocidad. Cuenta atrás en TODAS las vallas a la vez, «¡YA!» con un barrido
//    que sale de ella en las dos direcciones, y en la meta: fogonazo, «META» y barridos naranjas.
//  · Luces de ritmo en el bordillo (como las de los récords en las retransmisiones): una estela del color de su zona
//    que va con ella.
//  · Matriz de diodos visible de cerca, juntas entre módulos, caída de brillo en ángulo, luz que se derrama sobre el
//    arcén y reflejo en la pista mojada (capa 5 del pase espejo).
import { R0, A, LS, RCP, BEND, LC, WALL, outline } from '../estadio/track.js';
import { saddleY } from './alt.js';
import { officialLogo } from '../estadio/noche-arco.js';

const PL = 8;                      // largo de un panel (m) = ancho de una fila de la textura
const D_LED = WALL - 0.04;         // la cara de las vallas, justo delante del muro
const FONT = (w, s) => `${w} ${s}px -apple-system, "SF Pro Display", system-ui`;

/** σ de la trayectoria de cámara → longitud de arco u del contorno a distancia d del bordillo (el mismo recorrido). */
export function sToU(s, d) {
  const u = ((s % LC) + LC) % LC, R = R0 + d;
  if (u < LS) return u;
  if (u < LS + BEND) return LS + ((u - LS) / RCP) * R;
  if (u < 2 * LS + BEND) return LS + Math.PI * R + (u - LS - BEND);
  return 2 * LS + Math.PI * R + ((u - 2 * LS - BEND) / RCP) * R;
}

const CONTENT = /* glsl */ `
uniform sampler2D uTex; uniform float uTime, uLu, uRL, uCd, uCdK, uYa, uFin, uSpd, uPL;
uniform vec3 uZ;
float wrapd(float d) { return d - uRL * floor(d / uRL + 0.5); }
vec3 rowC(float r, float lx, float v, float bias) { return texture2D(uTex, vec2(lx, 1.0 - (r + 1.0 - v) * 0.25), bias).rgb; }
// contenido de la valla en (u, v) — u arco (m), v 0 abajo … 1 arriba
vec3 ledContent(float u, float v, float bias) {
  float p = floor(u / uPL), lx = 1.0 - fract(u / uPL);   // (vista desde dentro: u crece a la izquierda)
  float tt = uTime + p * 0.11;                                       // escalonado: la cortinilla da la vuelta
  float slot = floor(tt / 6.0), ph = fract(tt / 6.0) * 6.0;
  float rA = mod(p + slot, 3.0), rB = mod(p + slot + 2.0, 3.0);
  rA = rA > 1.5 ? 3.0 : rA; rB = rB > 1.5 ? 3.0 : rB;               // filas: 0 logo · 1 zona y velocidad · 3 lema
  float w = smoothstep(0.0, 0.5, ph), front = 1.0 - w;
  vec3 c = mix(rowC(rB, lx, v, bias), rowC(rA, lx, v, bias), step(front, lx));
  c += vec3(1.0, 0.92, 0.85) * exp(-abs(lx - front) * 70.0) * (1.0 - w) * 1.4;
  c *= 1.0 + 0.35 * exp(-pow(fract(lx * 0.5 - uTime * 0.23 + p * 0.37) - 0.5, 2.0) * 90.0);
  float d = wrapd(u - uLu), ad = abs(d);
  // a su altura: flechas de su zona que corren con ella
  float cz = fract((u - uTime * uSpd) / (uPL * 0.2) + abs(v - 0.5) * 0.55);
  float chev = smoothstep(0.0, 0.06, cz) * (1.0 - smoothstep(0.42, 0.55, cz));
  float near = smoothstep(uPL * 2.2, uPL * 0.75, ad) * (1.0 - step(0.0, uFin)) * (1.0 - step(0.001, uCd));
  c = mix(c, uZ * (0.12 + 1.15 * chev), near * 0.9);
  // cuenta atrás: todas a la vez, latido en cada segundo
  if (uCd > 0.001) c = mix(c, rowC(2.0, lx, v, bias) * (0.55 + 1.1 * uCdK), uCd);
  // ¡YA!: el número se va y un barrido sale de ella hacia los dos lados
  if (uYa >= 0.0 && uYa < 1.6) {
    float k = 1.0 - smoothstep(1.1, 1.6, uYa);
    c = mix(c, rowC(2.0, lx, v, bias), k * 0.9);
    c += uZ * 2.2 * exp(-abs(ad - uYa * 150.0) / 5.0) * k;
  }
  // meta: fogonazo blanco, luego «META» / logo alternos y barridos naranjas que dan vueltas
  if (uFin >= 0.0) {
    float fl = exp(-uFin * 5.0) * step(0.0, uFin);
    vec3 m = mod(p, 2.0) < 0.5 ? rowC(2.0, lx, v, bias) : rowC(0.0, lx, v, bias);
    float strobe = uFin < 1.2 ? 0.75 + 0.5 * step(0.5, fract(uFin * 6.0)) : 1.0;
    c = mix(c, m * strobe, smoothstep(0.0, 0.15, uFin));
    float sw = mod(uFin * 110.0, uRL * 0.5);
    c += vec3(1.0, 0.36, 0.08) * 1.35 * (exp(-abs(ad - sw) / 6.0) + exp(-abs(ad - mod(sw + uRL * 0.25, uRL * 0.5)) / 6.0)) * smoothstep(0.3, 0.8, uFin);
    c = mix(c, vec3(1.0), fl * 0.95);
  }
  return c;
}`;

export async function createLed(ctx, world, o = {}) {
  const { THREE } = ctx;
  const G = new THREE.Group(); G.name = 'pista-led'; world.add(G);

  // ── la textura: 4 filas de un panel de 8 m × 0,9 m (2048 × 256 cada una) ──
  const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 1024;
  const g = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  tex.wrapS = THREE.RepeatWrapping; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
  const SX = (2048 / PL) / (256 / 0.9);                  // texel no cuadrado: se dibuja estrechado en x
  const LG = await officialLogo('#FFFFFF').catch(() => null), logo = LG?.img || null, LR = LG?.ratio || 3.2;      // el logo oficial «Curva» (estadio/noche-arco.js)
  const row = (r, fn) => { g.save(); g.beginPath(); g.rect(0, r * 256, 2048, 256); g.clip(); g.fillStyle = '#050608'; g.fillRect(0, r * 256, 2048, 256); g.translate(1024, r * 256 + 128); g.scale(SX, 1); fn(); g.restore(); };
  const text = (s, size, col, w = 800, sp = 6) => { g.font = FONT(w, size); g.letterSpacing = `${sp}px`; g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, 0, 6); };
  // fila 0: logo (blanco) con dos tajos naranjas
  row(0, () => {
    const gr = g.createLinearGradient(-1100, 0, 1100, 0); gr.addColorStop(0, '#FF5A1F'); gr.addColorStop(0.28, '#3a1206'); gr.addColorStop(0.5, '#0d0f14'); gr.addColorStop(0.72, '#3a1206'); gr.addColorStop(1, '#FF5A1F'); g.fillStyle = gr; g.fillRect(-1200, -128, 2400, 256);
    if (logo) { const h = 190, w = h * LR; g.drawImage(logo, -w / 2, -h / 2 + 4, w, h); }
    g.fillStyle = '#ffffff'; for (const sx of [-1, 1]) { g.save(); g.translate(sx * 860, 0); g.transform(1, 0, -0.45, 1, 0, 0); for (let k = 0; k < 3; k++) g.fillRect(-60 + k * 46, -100, 24, 200); g.restore(); }
  });
  // fila 3: lema
  row(3, () => { g.fillStyle = '#FF5A1F'; g.fillRect(-1200, -128, 2400, 256); text('TU CLASE · TU RITMO', 150, '#0b0c10', 900, 16); });
  let k1 = '', k2 = '';
  const draw1 = (zone, name, kmh, col) => row(1, () => {
    g.fillStyle = col; g.fillRect(-1200, -128, 1250, 256);
    g.fillStyle = '#0b0c10'; g.beginPath(); g.moveTo(50, -128); g.lineTo(-40, 128); g.lineTo(1200, 128); g.lineTo(1200, -128); g.fill();
    g.font = FONT(900, 150); g.letterSpacing = '10px'; g.fillStyle = '#0b0c10'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, -520, 10);
    g.textAlign = 'right'; g.font = FONT(900, 200); g.letterSpacing = '2px'; g.fillStyle = '#fff'; g.fillText(kmh, 700, 14);
    g.font = FONT(800, 70); g.fillStyle = col; g.textAlign = 'left'; g.fillText('km/h', 720, 44);
  });
  const draw2 = (s, col, size = 200, rep = 1) => row(2, () => {
    g.fillStyle = '#07080b'; g.fillRect(-1200, -128, 2400, 256);
    const gr = g.createLinearGradient(0, -128, 0, 128); gr.addColorStop(0, col); gr.addColorStop(1, '#ffffff');
    for (let k = 0; k < rep; k++) { g.save(); g.translate((k - (rep - 1) / 2) * (2048 / rep) / SX, 0); text(s, size, gr, 900, 18); g.restore(); }
  });

  const U = {
    uTex: { value: tex }, uTime: { value: 0 }, uLu: { value: 0 }, uRL: { value: 1 }, uCd: { value: 0 }, uCdK: { value: 0 },
    uYa: { value: -1 }, uFin: { value: -1 }, uSpd: { value: 3 }, uZ: { value: new THREE.Color(1, 0.4, 0.05) }, uB: { value: 3.0 }, uPL: { value: PL },
  };

  // ── las vallas: cinta vertical delante del muro, mirando hacia dentro ──
  const ring = outline(D_LED, 60), n = ring.length, RL = ring[n - 1].u; U.uRL.value = RL;
  U.uH = { value: 0.9 }; U.uPitch = { value: 0.016 };
  const rings = [];
  /** Un anillo de pantallas: d desde el bordillo, alturas abajo/arriba por punto, uniformes propios (u, panel, diodo). */
  function makeRing(d, yLo, yHi, Ux) {
    const ring = outline(d, 60), n = ring.length; Ux.uRL.value = ring[n - 1].u;
    const pos = [], nor = [], uv = [], idx = [];
    for (let j = 0; j < n; j++) {
      const q = ring[j];
      for (const [y, v] of [[yLo(ring[j]), 0], [yHi(ring[j]), 1]]) { pos.push(q.x, y, q.z); nor.push(-q.nx, 0, -q.nz); uv.push(q.u, v); }
      if (j < n - 1) { const a = j * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: Ux, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; varying vec3 vW; varying vec3 vN; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform float uB, uH, uPitch;\n${CONTENT}
varying vec2 vUv; varying vec3 vW; varying vec3 vN;
void main() {
  float u = vUv.x, v = vUv.y;
  vec3 c = ledContent(u, v, 0.0);
  // matriz de diodos (paso de 16 mm): de cerca se ven los puntos; de lejos, liso
  float fw = max(fwidth(u), fwidth(v * uH));
  vec2 dq = vec2(u, v * uH) / uPitch;
  float diode = mix(1.0, 0.3 + 1.45 * smoothstep(0.56, 0.18, length(fract(dq) - 0.5)), 1.0 - smoothstep(uPitch * 0.3, uPitch, fw));
  // juntas entre módulos (cada 1 m) y marco
  float sj = abs(fract(u / (uPitch * 62.5) + 0.5) - 0.5) * uPitch * 62.5;
  float gap = 1.0 - smoothstep(0.004, 0.004 + 1.5 * fwidth(u), sj);
  float inside = smoothstep(0.0, 0.03, v) * smoothstep(1.0, 0.95, v);
  vec3 V = normalize(cameraPosition - vW);
  float ang = 0.35 + 0.65 * pow(abs(dot(normalize(vN), V)), 0.6);
  vec3 col = vec3(0.004, 0.0045, 0.006) + c * uB * diode * ang * inside * (1.0 - 0.85 * gap);
  gl_FragColor = vec4(col, 1.0);
}`,
    });
    const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.layers.enable(5); G.add(m);
    rings.push({ d, Ux, m });
    return m;
  }
  makeRing(D_LED, () => 0.1, () => 1.0, U);
  // segundo anillo: el frente del anfiteatro (2,3 m de alto, a 16 m), que sale en casi todos los planos
  { const e = (q) => Math.pow(Math.abs(q.nx), 1.5), dU = WALL + 24.42;
    const U2 = { ...U, uLu: { value: 0 }, uRL: { value: 1 }, uPL: { value: 20 }, uH: { value: 2.3 }, uPitch: { value: 0.04 }, uB: { value: 2.6 } };
    makeRing(dU, (q) => saddleY(16.25, e(q)), (q) => saddleY(18.55, e(q)), U2); }
  {
    // carcasa negra por detrás y por arriba (las vallas tienen canto)
    const cap = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0x07080a }));
    { const p2 = [], i2 = []; const o2 = outline(D_LED + 0.35, 60);
      for (let j = 0; j < n; j++) { p2.push(ring[j].x, 1.0, ring[j].z, o2[j].x, 1.0, o2[j].z); if (j < n - 1) { const a = j * 2; i2.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
      cap.geometry.setAttribute('position', new THREE.Float32BufferAttribute(p2, 3)); cap.geometry.setIndex(i2); }
    cap.material.side = THREE.DoubleSide; G.add(cap);
  }

  // ── luz derramada en el arcén (aditiva, del color de lo que hay en la valla) ──
  {
    const inner = outline(D_LED - 5.5, 60), pos = [], uv = [], idx = [];
    for (let j = 0; j < n; j++) {
      pos.push(inner[j].x, 0.02, inner[j].z, ring[j].x, 0.02, ring[j].z); uv.push(ring[j].u, 0, ring[j].u, 1);
      if (j < n - 1) { const a = j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uB;\n${CONTENT}
varying vec2 vUv;
void main() {
  vec3 c = (ledContent(vUv.x, 0.35, 6.0) + ledContent(vUv.x, 0.7, 6.0)) * 0.5;
  float k = pow(vUv.y, 2.2) * 0.11;
  gl_FragColor = vec4(c * uB * k, 1.0);
}`,
    });
    const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = 3; G.add(m);
  }

  // ── luces de ritmo en el bordillo ──
  const UK = { uTime: U.uTime, uLk: { value: 0 }, uRL: { value: 1 }, uZ: U.uZ, uOn: { value: 1 }, uFin: U.uFin };
  {
    const kr = outline(-0.005, 60), kb = outline(-0.11, 60), nk = kr.length; UK.uRL.value = kr[nk - 1].u;
    const pos = [], uv = [], idx = [];
    // cara de delante (mira a las calles) y canto de arriba
    for (let j = 0; j < nk; j++) {
      pos.push(kr[j].x, 0.0, kr[j].z, kr[j].x, 0.055, kr[j].z, kb[j].x, 0.055, kb[j].z); uv.push(kr[j].u, 0, kr[j].u, 1, kr[j].u, 2);
      if (j < nk - 1) { const a = j * 3; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: UK, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uTime, uLk, uRL, uOn, uFin; uniform vec3 uZ; varying vec2 vUv;
void main() {
  float u = vUv.x, face = vUv.y;
  float d = u - uLk; d -= uRL * floor(d / uRL + 0.5);
  // la estela: la cabeza, un paso por delante de ella; la cola, 14 m por detrás
  float head = d > 0.6 ? exp(-(d - 0.6) * 3.0) : exp((d - 0.6) / 4.5);
  head *= uOn;
  float led = smoothstep(0.32, 0.12, abs(fract(u / 0.1) - 0.5)) ;
  float fw = fwidth(u); led = mix(led, 0.45, smoothstep(0.02, 0.06, fw));
  float onFace = face < 1.0 ? smoothstep(0.25, 0.45, face) * smoothstep(0.85, 0.65, face) : 0.0;
  vec3 base = vec3(0.045, 0.047, 0.05) * (face < 1.0 ? 0.6 : 1.0);
  vec3 col = base + uZ * 3.2 * head * led * onFace + uZ * 0.4 * head * (face >= 1.0 ? 1.0 : 0.0);
  if (uFin >= 0.0) col += vec3(1.0, 0.36, 0.08) * 1.6 * led * onFace * (0.5 + 0.5 * sin(u * 0.6 - uFin * 14.0)) * smoothstep(0.0, 0.4, uFin);
  gl_FragColor = vec4(col, 1.0);
}`,
    });
    const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.layers.enable(5); G.add(m);
  }

  // ── la pantalla del arco: su velocidad en directo (no el reloj de la clase) y «¡META!» al cruzar ──
  const acv = document.createElement('canvas'); acv.width = 2048; acv.height = 176;
  const ag = acv.getContext('2d'), atex = new THREE.CanvasTexture(acv); atex.colorSpace = THREE.SRGBColorSpace; atex.anisotropy = 8;
  world.traverse((o) => { const u = o.material?.uniforms; if (u?.uMap && u?.uK && !u.uTartanT) u.uMap.value = atex; });
  let ak = '';
  const drawArch = (kmh, col, fin) => {
    const flash = fin >= 0 && fin < 3 ? Math.floor(fin * 4) % 2 : 0, key = `${kmh}|${col}|${fin >= 0}|${flash}`;
    if (key === ak) return; ak = key;
    ag.fillStyle = fin >= 0 && flash ? '#FF5A1F' : '#020203'; ag.fillRect(0, 0, 2048, 176);
    if (logo) { const lh = 104, lw = lh * LR; ag.drawImage(logo, 70, 42, lw, lh); }
    ag.textBaseline = 'middle'; ag.letterSpacing = '8px';
    if (fin >= 0) { ag.textAlign = 'center'; ag.font = FONT(900, 128); ag.fillStyle = flash ? '#0b0c10' : '#FF5A1F'; ag.fillText('¡META!', 1124, 96); }
    else {
      ag.textAlign = 'center'; ag.font = FONT(800, 100); ag.fillStyle = '#ffffff'; ag.fillText('META', 1024, 96);
      ag.textAlign = 'right'; ag.letterSpacing = '2px'; ag.font = FONT(900, 120); ag.fillStyle = col; ag.fillText(kmh, 1800, 98);
      ag.textAlign = 'left'; ag.font = FONT(700, 50); ag.fillStyle = 'rgba(255,255,255,0.75)'; ag.fillText('km/h', 1816, 118);
    }
    ag.fillStyle = 'rgba(0,0,0,0.28)'; for (let y = 0; y < 176; y += 4) ag.fillRect(0, y, 2048, 1); for (let x = 0; x < 2048; x += 4) ag.fillRect(x, 0, 1, 176);
    atex.needsUpdate = true;
  };

  const zc = new THREE.Color();
  return {
    G, U,
    /** info: { zone, name, kmh, col, cd, cdK, cdTxt, cdCol, ya, yaTxt } · s: σ de Lucía · time: reloj · fin: s desde la rotura (o −1) */
    update(info, s, time, fin, spd) {
      U.uTime.value = time; for (const r of rings) r.Ux.uLu.value = sToU(s, r.d); UK.uLk.value = sToU(s, -0.005); U.uFin.value = fin; U.uSpd.value = spd;
      zc.set(info.col).convertSRGBToLinear(); U.uZ.value.lerp(zc, 0.12);
      const t1 = info.name + '|' + info.kmh + '|' + info.col;
      if (t1 !== k1) { k1 = t1; draw1(info.zone, info.name, info.kmh, info.col); tex.needsUpdate = true; }
      const big = fin >= 0 ? (fin < 3.5 ? ['META', '#FF5A1F', 250, 2] : ['¡CLASE COMPLETADA!', '#FF5A1F', 150, 1]) : info.cd ? [info.cdTxt, info.cdCol, 270, 4] : info.ya >= 0 ? [info.yaTxt, info.cdCol, 260, 3] : null;
      if (big) { const t2 = big.join('|'); if (t2 !== k2) { k2 = t2; draw2(...big); tex.needsUpdate = true; } }
      drawArch(info.kmh, info.col, fin);
      U.uCd.value = info.cd ? 1 : 0; U.uCdK.value = info.cdK || 0; U.uYa.value = info.ya ?? -1;
    },
  };
}
