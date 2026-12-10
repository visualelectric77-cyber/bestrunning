// PISTA-LAB · detalles de retransmisión (solo vídeo; la app no se toca).
//  · reloj de carrera en la meta (en el césped, mirando a la tribuna principal): tiempo de clase en marcha;
//  · cámaras de foto-finish en la línea de meta (poste exterior y poste interior);
//  · cámara en raíl por fuera de la recta principal, que la acompaña a su altura.
import { A, R0, WALL } from '../estadio/track.js';

const FONT = (w, s) => `${w} ${s}px -apple-system, "SF Pro Display", system-ui`;

export function createBroadcast(ctx, world, standU) {
  const { THREE } = ctx;
  const G = new THREE.Group(); G.name = 'pista-broadcast'; world.add(G);
  const FU = { uFog: standU.uFog, uFogD: standU.uFogD, uFogMul: standU.uFogMul, uFogBase: standU.uFogBase, uLightAll: standU.uLightAll };
  const VS = 'varying vec3 vN; varying vec3 vW; varying vec2 vUv; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }';
  const FOG = `float dist = length(vW - cameraPosition), fx = dist * uFogD * (uFogBase + (uFogMul - 1.0) * exp(-max(0.5 * (cameraPosition.y + vW.y), 0.0) / 28.0)); col = mix(col, uFog, 1.0 - exp(-fx * fx));`;
  const lit = (color, spec = 0.1) => new THREE.ShaderMaterial({
    uniforms: { ...FU, uC: { value: new THREE.Color(color) }, uSpec: { value: spec } }, vertexShader: VS,
    fragmentShader: `uniform vec3 uFog, uC; uniform float uFogD, uFogMul, uFogBase, uLightAll, uSpec; varying vec3 vN; varying vec3 vW;
void main() { vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N; vec3 V = normalize(cameraPosition - vW); vec3 L1 = normalize(vec3(0.3, 1.0, 0.2));
  float d = 0.22 + 0.55 * max(dot(N, L1), 0.0) + 0.45 * max(dot(N, normalize(vec3(-vW.x, 40.0, -vW.z))), 0.0);
  float sp = pow(max(dot(reflect(-L1, N), V), 0.0), 40.0) * uSpec;
  vec3 col = (uC * d + sp) * (0.5 + 0.5 * uLightAll) * 0.55; ${FOG} gl_FragColor = vec4(col, 1.0); }`,
  });
  const black = lit(0x0b0c0e, 0.3), alu = lit(0x9aa0a8, 0.5), orange = lit(0xff5a1f, 0.2), grey = lit(0x2a2d33, 0.2);
  const box = (w, h, d, m, x, y, z, ry = 0, parent = G) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.y = ry; parent.add(o); return o; };
  const cyl = (r, h, m, x, y, z, parent = G) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 12), m); o.position.set(x, y, z); parent.add(o); return o; };

  // ── reloj de carrera ──
  const CW = 1024, CH = 300;
  const cv = document.createElement('canvas'); cv.width = CW; cv.height = CH; const g = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  let last = '';
  const drawClock = (txt, fin) => {
    const k = txt + fin; if (k === last) return; last = k;
    g.fillStyle = '#050506'; g.fillRect(0, 0, CW, CH);
    g.fillStyle = '#FF5A1F'; g.fillRect(0, 0, CW, 14);
    g.font = FONT(800, 34); g.letterSpacing = '8px'; g.fillStyle = 'rgba(255,255,255,0.55)'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(fin ? 'TIEMPO FINAL' : 'TIEMPO', 36, 52);
    g.textAlign = 'right'; g.fillStyle = '#FF5A1F'; g.fillText('RITMUP', CW - 36, 52);
    g.font = FONT(800, 190); g.letterSpacing = '6px'; g.fillStyle = fin ? '#FF8A3D' : '#FFE9C7'; g.textAlign = 'center'; g.fillText(txt, CW / 2, 190);
    tex.needsUpdate = true;
  };
  const clockMat = new THREE.ShaderMaterial({
    uniforms: { ...FU, uMap: { value: tex } }, vertexShader: VS,
    fragmentShader: `uniform vec3 uFog; uniform float uFogD, uFogMul, uFogBase; uniform sampler2D uMap; varying vec3 vW; varying vec2 vUv;
void main() { vec3 c = texture2D(uMap, vUv).rgb; c = pow(c, vec3(2.2));
  vec2 q = vUv * vec2(1024.0, 300.0) / 4.0; float dd = smoothstep(0.55, 0.2, length(fract(q) - 0.5));
  float fw = fwidth(q.x); c *= mix(1.0, 0.4 + 1.2 * dd, 1.0 - smoothstep(0.3, 1.0, fw));
  vec3 col = c * 1.7 + 0.004; ${FOG} gl_FragColor = vec4(col, 1.0); }`,
  });
  const CL = new THREE.Group(); G.add(CL);
  CL.position.set(A + 6, 0, R0 - 4.5); CL.rotation.y = -0.4;        // en el césped, justo pasada la meta, mirando a la tribuna y a la recta
  const SW = 3.2, SHh = SW * CH / CW;
  box(SW + 0.16, SHh + 0.16, 0.22, black, 0, 1.55, -0.12, 0, CL);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(SW, SHh), clockMat); face.position.set(0, 1.55, 0.0); CL.add(face);
  const back = face.clone(); back.rotation.y = Math.PI; back.position.z = -0.24; CL.add(back);      // doble cara, como los de verdad
  for (const s of [-1, 1]) { box(0.1, 1.0, 0.1, grey, s * 1.1, 0.5, -0.12, 0, CL); box(0.5, 0.05, 0.6, grey, s * 1.1, 0.025, -0.12, 0, CL); }

  // ── foto-finish: postes en la línea de meta, fuera (detrás del muro) y dentro ──
  for (const [z, h] of [[R0 + WALL - 0.4, 3.6], [R0 - 1.6, 2.6]]) {
    cyl(0.06, h, alu, A, h / 2, z);
    const cam = box(0.36, 0.3, 0.55, black, A, h + 0.12, z);
    cam.rotation.y = 0;
    box(0.2, 0.2, 0.18, black, A, h + 0.12, z + (z > R0 ? -0.36 : 0.36));       // objetivo, mirando a la línea
    box(0.26, 0.03, 0.18, orange, A, h + 0.29, z);                              // piloto de marca
    box(0.5, 0.06, 0.5, grey, A, 0.03, z);
  }

  // ── cámara en raíl por fuera de la recta principal ──
  const zr = R0 + 11.6;
  for (const dz of [-0.35, 0.35]) box(2 * A + 6, 0.06, 0.07, alu, 0, 0.12, zr + dz);
  for (let x = -A - 2; x <= A + 2; x += 2.4) box(0.12, 0.06, 1.0, grey, x, 0.04, zr);
  const cart = new THREE.Group(); G.add(cart); cart.position.set(0, 0, zr);
  box(1.2, 0.22, 0.95, grey, 0, 0.3, 0, 0, cart);
  cyl(0.08, 0.9, black, 0, 0.85, 0, cart);
  box(0.5, 0.36, 0.3, black, 0, 1.42, 0, 0, cart);
  box(0.45, 0.22, 0.24, black, 0, 1.42, -0.32, 0, cart);         // objetivo hacia la pista (−z)
  box(0.06, 0.06, 0.06, lit(0xff2a1a, 0), 0.2, 1.64, 0.1, 0, cart);  // tally rojo
  box(0.55, 0.03, 0.4, orange, 0, 1.62, 0.05, 0, cart);

  let bcFinal = null;      // el tiempo que se queda en el reloj al romper la cinta
  return {
    G,
    update(time, P, fin) {
      const t = Math.max(0, time); const m = Math.floor(t / 60), s = t - m * 60;
      drawClock(fin >= 0 ? (bcFinal ||= `${m}:${String(Math.floor(s)).padStart(2, '0')}.${Math.floor((s % 1) * 10)}`) : `${m}:${String(Math.floor(s)).padStart(2, '0')}.${Math.floor((s % 1) * 10)}`, fin >= 0);
      if (fin < 0) bcFinal = null;
      // el carro la acompaña por la recta, un poco por detrás y con inercia
      if (P.z > 0 && Math.abs(P.x) < A + 2) cart.position.x += (Math.max(-A, Math.min(A, P.x - 1.5)) - cart.position.x) * 0.08;
    },
  };
}
