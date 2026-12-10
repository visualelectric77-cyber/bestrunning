// PISTA-LAB · videomarcadores gigantes con Lucía en directo (solo vídeo; la app no se toca).
// Dos pantallas de 24 × 10,5 m, una en cada fondo, colgadas de la cubierta delante de la grada alta. Una cámara de
// televisión la sigue (tele de frente / lateral / cenital, alternando cada pocos segundos) y se pinta en una textura
// que muestran las pantallas, con rótulos de retransmisión encima (EN DIRECTO, nombre, zona y velocidad, logo).
import { A, R0, RC, WALL, pathPoint } from '../estadio/track.js';
import { saddleY } from './alt.js';
import { officialLogo } from '../estadio/noche-arco.js';

const FONT = (w, s) => `${w} ${s}px -apple-system, "SF Pro Display", system-ui`;
const SW = 40, SH = 17.5;

export async function createJumbo(ctx, world, { lite = 0 } = {}) {
  // app (lite): la pantalla es otro render de la escena entera → en el iPhone, a menos resolución y menos veces por segundo
  // (setLite() lo cambia en vivo, con la calidad de la app)
  const sizeOf = (l) => (l >= 3 ? 384 : l >= 2 ? 512 : l >= 1 ? 768 : 1152), everyOf = (l) => (l >= 3 ? 6 : l >= 2 ? 4 : l >= 1 ? 2 : 1);
  let RW = sizeOf(lite), RH = Math.round(RW * 0.4375), EVERY = everyOf(lite);
  const OW = 1152, OH = 504;   // los rótulos, siempre a 1152 × 504
  let frameN = 0;
  const { THREE, renderer, scene } = ctx;
  const G = new THREE.Group(); G.name = 'pista-jumbo'; world.add(G);
  const rt = new THREE.WebGLRenderTarget(RW, RH, { type: THREE.HalfFloatType, samples: lite ? 0 : 4 });
  rt.texture.colorSpace = THREE.LinearSRGBColorSpace;
  const cam = new THREE.PerspectiveCamera(16, RW / RH, 0.3, 900);

  // rótulos de retransmisión (canvas con transparencia)
  const cv = document.createElement('canvas'); cv.width = OW; cv.height = OH;
  const g = cv.getContext('2d'), otex = new THREE.CanvasTexture(cv); otex.colorSpace = THREE.SRGBColorSpace;
  const LG = await officialLogo('#FFFFFF').catch(() => null), logo = LG?.img || null, LR = LG?.ratio || 3.2;      // el logo oficial «Curva» (estadio/noche-arco.js)
  let key = '';
  const draw = (info, fin) => {
    const k = `${info.name}|${info.kmh}|${info.col}|${fin >= 0}|${info.cd || 0}`;
    if (k === key) return; key = k;
    g.clearRect(0, 0, OW, OH);
    // EN DIRECTO
    g.fillStyle = 'rgba(8,9,12,0.72)'; g.beginPath(); g.roundRect(28, 26, 178, 42, 8); g.fill();
    g.fillStyle = '#ff3b30'; g.beginPath(); g.arc(52, 47, 8, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.font = FONT(800, 22); g.letterSpacing = '3px'; g.textBaseline = 'middle'; g.fillText('EN DIRECTO', 68, 48);
    if (logo) { const h = 40, w = h * LR; g.globalAlpha = 0.92; g.drawImage(logo, OW - 28 - w, 28, w, h); g.globalAlpha = 1; }
    // rótulo inferior: franja de marca + nombre + zona y velocidad
    const y = OH - 112;
    g.fillStyle = 'rgba(8,9,12,0.8)'; g.fillRect(40, y, 640, 78);
    g.fillStyle = fin >= 0 ? '#FF5A1F' : info.col; g.fillRect(40, y, 10, 78);
    g.fillStyle = '#fff'; g.font = FONT(900, 40); g.letterSpacing = '4px'; g.fillText('LUCÍA', 70, y + 40);
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.font = FONT(700, 18); g.letterSpacing = '3px'; g.fillText('COACH RITMUP', 72, y + 66);
    const txt = fin >= 0 && fin < 25 ? '¡META!' : info.cd ? `CAMBIO EN ${info.cd}` : `${info.name}  ${info.kmh} km/h`;
    g.textAlign = 'right'; g.fillStyle = fin >= 0 ? '#FF5A1F' : info.col; g.font = FONT(900, 36); g.letterSpacing = '2px'; g.fillText(txt, 660, y + 40); g.textAlign = 'left';
    otex.needsUpdate = true;
  };

  const mat = new THREE.ShaderMaterial({
    uniforms: { uFeed: { value: rt.texture }, uOv: { value: otex }, uB: { value: 1.35 }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; varying vec3 vW; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */ `uniform sampler2D uFeed, uOv; uniform float uB, uTime; varying vec2 vUv; varying vec3 vW;
vec3 aces(vec3 x) { x *= 0.9; return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main() {
  vec3 c = aces(texture2D(uFeed, vUv).rgb);
  vec4 o = texture2D(uOv, vUv);
  c = mix(c, o.rgb, o.a);
  // matriz de diodos (paso 2 cm) que solo se ve de cerca; marco negro fino
  vec2 dq = vUv * vec2(${SW.toFixed(1)}, ${SH.toFixed(1)}) / 0.02;
  float fw = max(fwidth(dq.x), fwidth(dq.y));
  float diode = mix(1.0, 0.35 + 1.3 * smoothstep(0.55, 0.15, length(fract(dq) - 0.5)), 1.0 - smoothstep(0.3, 1.0, fw));
  float frame = step(0.006, vUv.x) * step(vUv.x, 0.994) * step(0.012, vUv.y) * step(vUv.y, 0.988);
  gl_FragColor = vec4(c * uB * diode * frame + vec3(0.004), 1.0);
}`,
  });
  // las dos pantallas, en los fondos, mirando al centro
  const screens = [];
  for (const side of [1, -1]) {
    const d = WALL + 25.6, x = side * (A + R0 + d), y0 = saddleY(19.2, 1), y1 = y0 + SH;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), mat); m.position.set(x, (y0 + y1) / 2, 0); m.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    m.frustumCulled = false; G.add(m); screens.push(m);
    // carcasa y tirantes a la cubierta
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.2, SH + 0.8, SW + 0.8), new THREE.MeshBasicMaterial({ color: 0x050608 })); box.position.set(x + side * 0.62, (y0 + y1) / 2, 0); G.add(box);
    for (const s of []) { const h = new THREE.Mesh(new THREE.BoxGeometry(0.18, 14, 0.18), new THREE.MeshBasicMaterial({ color: 0x111317 })); h.position.set(x + side * 0.6, y1 + 7, s * SW * 0.38); G.add(h); }
  }

  // realización: tres planos que se alternan cada 4 s (tele de frente · lateral · desde arriba)
  const P = new THREE.Vector3(), F = new THREE.Vector3(), Rr = new THREE.Vector3(), T = new THREE.Vector3(), Wp = new THREE.Vector3();
  if (globalThis.__PISTA_LAB) globalThis.__jumboDump = () => {
    const px = new Uint16Array(RW * RH * 4); renderer.readRenderTargetPixels(rt, 0, 0, RW, RH, px);
    const c = document.createElement('canvas'); c.width = RW; c.height = RH; const gg = c.getContext('2d'), im = gg.createImageData(RW, RH);
    const h2f = (h) => { const s = (h & 0x8000) ? -1 : 1, e = (h >> 10) & 0x1f, f = h & 0x3ff; return e === 0 ? s * 6.1e-5 * (f / 1024) : e === 31 ? 0 : s * Math.pow(2, e - 15) * (1 + f / 1024); };
    for (let y = 0; y < RH; y++) for (let x = 0; x < RW; x++) { const i = ((RH - 1 - y) * RW + x) * 4, o = (y * RW + x) * 4; for (let k = 0; k < 3; k++) { const v = h2f(px[i + k]); im.data[o + k] = Math.min(255, Math.pow(Math.max(0, v / (1 + v)), 1 / 2.2) * 255); } im.data[o + 3] = 255; }
    gg.putImageData(im, 0, 0); return c.toDataURL('image/jpeg', 0.9);
  };
  return {
    G, cam, look: Wp,
    /** pos: { x, z, tx, tz } de Lucía en el estadio · info: lo del marcador · time · fin */
    /** l: 0 (entero) … 3 (ahorro): resolución y cada cuántos fotogramas se vuelve a pintar la pantalla. */
    setLite(l) {
      EVERY = everyOf(l);
      const w = sizeOf(l);
      if (w !== RW) { RW = w; RH = Math.round(w * 0.4375); rt.setSize(RW, RH); }
      if (l > 0 && rt.samples) { rt.dispose(); rt.samples = 0; }      // sin multimuestreo al aligerar (se rehace al usarse)
    },
    update(pos, info, time, fin) {
      draw(info, fin);
      const shot = Math.floor(time / 4.5) % 3;
      F.set(pos.tx, 0, pos.tz); Rr.set(-pos.tz, 0, pos.tx);
      P.set(pos.x, 0, pos.z);
      // las cámaras van siempre sobre la pista (siguiendo la curva), nunca por el césped con sus aparatos
      const Q = {};
      if (shot === 0) { pathPoint(pos.s + 18, RC + 0.5, Q); cam.position.set(Q.x, 1.25, Q.z); T.copy(P).setY(1.0); cam.fov = 12; }
      else if (shot === 1) { pathPoint(pos.s + 3, RC + 7.5, Q); cam.position.set(Q.x, 1.1, Q.z); T.copy(P).addScaledVector(F, 0.6).setY(0.95); cam.fov = 21; }
      else { pathPoint(pos.s + 8, RC + 3.5, Q); cam.position.set(Q.x, 6.5, Q.z); T.copy(P).setY(0.8); cam.fov = 28; }
      cam.updateProjectionMatrix();
      world.localToWorld(cam.position); world.localToWorld(Wp.copy(T)); cam.lookAt(Wp); cam.updateMatrixWorld();
      if (frameN++ % EVERY) return;
      const prev = renderer.getRenderTarget();
      for (const s of screens) s.visible = false;
      renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(prev);
      for (const s of screens) s.visible = true;
    },
  };
}
