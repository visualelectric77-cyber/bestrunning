// COPIA GENERADA por tools/costa-lab/herramientas/a-la-app.sh: no editar aquí; se trabaja en tools/costa-lab/ y se vuelve a pasar el guion.
// RITMUP · costa-lab · PALMERAS datileras hechas por código (nada de cruces de cartón ni matas ralas): estípite con sus
// cicatrices en rombo y la «piña» bajo la copa, y una copa de palmas de verdad —cada palma es un raquis que se arquea
// con su peso y dos hileras de folíolos en V, dibujados en una textura de recorte generada aquí—. A contraluz los
// folíolos dejan pasar la luz (verde cálido encendido) y el borde de la copa se recorta contra el cielo.
import { ATMOS_GLSL, AIR_FN } from './atmos.js';
import { FLATTEN_GLSL } from './shadow.js';
import { hash } from './geo.js';

const TAU = Math.PI * 2;

/** Textura de una palma: canal alfa = raquis + folíolos (u de punta a punta de los folíolos, v de la base a la punta). */
function leafTexture(ctx) {
  const { THREE } = ctx;
  const W = 128; const H = 1024;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, W, H);
  const r = ctx.rng(7711);
  const N = 92;                       // folíolos por lado
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < N; i++) {
      const t = (i + 0.5 * (side > 0 ? 1 : 0.35)) / N;          // 0 base … 1 punta (los dos lados van contrapeados)
      const y0 = H * (1 - t);
      // los de la base son cortos (espinas), crecen hasta el primer tercio y se acortan hacia la punta
      const len = (W / 2) * Math.min(1, 0.25 + t * 3.2) * (1 - 0.55 * Math.pow(Math.max(0, t - 0.55) / 0.45, 1.6)) * (0.86 + 0.14 * r());
      const fwd = H * (0.028 + 0.03 * t) * (0.8 + 0.4 * r());    // se echan hacia la punta
      const w0 = 6.2 + 1.6 * r();
      const shade = 150 + Math.floor(90 * r());
      g.fillStyle = `rgba(${shade}, ${Math.min(255, shade + 14)}, ${shade - 30}, 1)`;
      g.beginPath();
      g.moveTo(W / 2, y0 + w0 * 0.5);
      g.lineTo(W / 2, y0 - w0 * 0.5);
      g.lineTo(W / 2 + side * len, y0 - fwd - 0.4);
      g.lineTo(W / 2 + side * len, y0 - fwd + 0.6);
      g.closePath();
      g.fill();
    }
  }
  // raquis: más ancho en la base
  const grd = g.createLinearGradient(0, H, 0, 0);
  grd.addColorStop(0, 'rgba(236,224,170,1)'); grd.addColorStop(1, 'rgba(200,214,150,1)');
  g.fillStyle = grd;
  g.beginPath();
  g.moveTo(W / 2 - 5, H); g.lineTo(W / 2 + 5, H); g.lineTo(W / 2 + 1, 0); g.lineTo(W / 2 - 1, 0);
  g.closePath(); g.fill();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy());
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

/** Textura del estípite: cicatrices en rombo de las palmas cortadas (color y relieve). */
function trunkTextures(ctx) {
  const { THREE } = ctx;
  const W = 256; const H = 512;
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const cc = mk(); const cb = mk();
  const g = cc.getContext('2d'); const b = cb.getContext('2d');
  g.fillStyle = '#6d5a48'; g.fillRect(0, 0, W, H);
  b.fillStyle = '#404040'; b.fillRect(0, 0, W, H);
  const r = ctx.rng(5231);
  const cols = 8; const rows = 22;
  for (let j = -1; j <= rows; j++) {
    for (let i = 0; i < cols; i++) {
      const cx = ((i + (j % 2 ? 0.5 : 0)) / cols) * W;
      const cy = (j / rows) * H;
      const rw = (W / cols) * 0.56; const rh = (H / rows) * 1.05;
      for (const dx of [-W, 0, W]) {
        const v = 0.75 + 0.5 * r();
        // escama: rombo más claro arriba (corte seco) y sombra debajo
        const grad = g.createLinearGradient(0, cy - rh, 0, cy + rh);
        grad.addColorStop(0, `rgb(${Math.round(150 * v)},${Math.round(128 * v)},${Math.round(104 * v)})`);
        grad.addColorStop(1, `rgb(${Math.round(70 * v)},${Math.round(56 * v)},${Math.round(44 * v)})`);
        g.fillStyle = grad;
        g.beginPath(); g.moveTo(cx + dx, cy - rh); g.lineTo(cx + dx + rw, cy); g.lineTo(cx + dx, cy + rh * 0.8); g.lineTo(cx + dx - rw, cy); g.closePath(); g.fill();
        const gb = b.createLinearGradient(0, cy - rh, 0, cy + rh);
        gb.addColorStop(0, '#ffffff'); gb.addColorStop(0.75, '#8a8a8a'); gb.addColorStop(1, '#101010');
        b.fillStyle = gb;
        b.beginPath(); b.moveTo(cx + dx, cy - rh); b.lineTo(cx + dx + rw, cy); b.lineTo(cx + dx, cy + rh * 0.8); b.lineTo(cx + dx - rw, cy); b.closePath(); b.fill();
      }
    }
  }
  const tex = (c, srgb) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  };
  return { map: tex(cc, true), bump: tex(cb, false) };
}

/**
 * Copa: n palmas repartidas en espiral, de las nuevas (casi verticales, cortas) a las viejas (colgando). seg tramos
 * a lo largo de cada raquis. Atributos: position, normal, uv y aLeaf (x = cuánto se mueve con el viento, y = fase).
 */
function crownGeometry(THREE, rng, { n = 46, seg = 9, len = 3.7, top = 0 }) {
  const rings = seg + 1;
  const pos = new Float32Array(n * rings * 3 * 3);
  const nor = new Float32Array(n * rings * 3 * 3);
  const uv = new Float32Array(n * rings * 3 * 2);
  const leaf = new Float32Array(n * rings * 3 * 2);
  const idx = [];
  let v = 0;
  const GA = Math.PI * (3 - Math.sqrt(5));
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) / n;                     // 0 = palma nueva del centro · 1 = la más vieja
    const phi = k * GA + (rng() - 0.5) * 0.3;
    const el0 = (82 - 104 * Math.pow(t, 0.85) + (rng() - 0.5) * 10) * Math.PI / 180;   // elevación al nacer
    const droop = (38 + 62 * t + (rng() - 0.5) * 16) * Math.PI / 180;                   // cuánto se vence hasta la punta
    const L = len * (0.6 + 0.4 * Math.min(1, t * 2.4)) * (0.9 + 0.2 * rng());
    const wMax = 0.42 * (0.85 + 0.3 * rng());
    const twist = (rng() - 0.5) * 0.7;
    const vee = (26 + 12 * rng()) * Math.PI / 180;
    const cph = Math.cos(phi); const sph = Math.sin(phi);
    const ph = rng() * TAU;
    let px = 0.12 * cph; let py = top; let pz = 0.12 * sph;
    const v0 = v;
    for (let i = 0; i < rings; i++) {
      const s = i / seg;
      const el = el0 - droop * Math.pow(s, 1.5);
      // tangente del raquis (en el plano vertical de azimut phi), su normal «hacia arriba» y el lateral
      const tx = Math.cos(el) * cph; const ty = Math.sin(el); const tz = Math.cos(el) * sph;
      let nx = -Math.sin(el) * cph; let ny = Math.cos(el); let nz = -Math.sin(el) * sph;
      let bx = -sph; let by = 0; let bz = cph;
      // giro de la palma sobre su raquis (ninguna queda perfectamente plana)
      const tw = twist * (0.4 + 0.6 * s);
      const ct = Math.cos(tw); const st = Math.sin(tw);
      const bx2 = bx * ct + nx * st; const by2 = by * ct + ny * st; const bz2 = bz * ct + nz * st;
      nx = nx * ct - bx * st; ny = ny * ct - by * st; nz = nz * ct - bz * st;
      bx = bx2; by = by2; bz = bz2;
      if (i > 0) { const ds = L / seg; px += tx * ds; py += ty * ds; pz += tz * ds; }
      const w = wMax;                             // el estrechamiento lo hace la textura (los folíolos se acortan)
      const cv = Math.cos(vee); const sv = Math.sin(vee);
      // tres vértices: punta izquierda, raquis, punta derecha; los folíolos suben en V y cuelgan algo hacia la punta
      const sag = 0.1 * s;
      const P = [
        [px + (-bx * cv + nx * sv) * w - 0, py + (-by * cv + ny * sv) * w - sag, pz + (-bz * cv + nz * sv) * w],
        [px, py, pz],
        [px + (bx * cv + nx * sv) * w, py + (by * cv + ny * sv) * w - sag, pz + (bz * cv + nz * sv) * w],
      ];
      const Nn = [
        [nx * cv + bx * sv, ny * cv + by * sv, nz * cv + bz * sv],
        [nx, ny, nz],
        [nx * cv - bx * sv, ny * cv - by * sv, nz * cv - bz * sv],
      ];
      for (let j = 0; j < 3; j++) {
        pos.set(P[j], v * 3); nor.set(Nn[j], v * 3);
        uv[v * 2] = j * 0.5; uv[v * 2 + 1] = s;
        leaf[v * 2] = s * s * (j === 1 ? 0.8 : 1); leaf[v * 2 + 1] = ph;
        v++;
      }
    }
    for (let i = 0; i < seg; i++) {
      const a = v0 + i * 3; const c = a + 3;
      idx.push(a, c, a + 1, a + 1, c, c + 1, a + 1, c + 1, a + 2, a + 2, c + 1, c + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aLeaf', new THREE.BufferAttribute(leaf, 2));
  g.setIndex(idx);
  return g;
}

/** Estípite: algo más grueso al pie, se afina y vuelve a engordar en la «piña» de las palmas cortadas, con una curva leve. */
function trunkGeometry(THREE, H, { sides = 12, rings = 14 } = {}) {
  const pts = [];
  for (let i = 0; i <= rings; i++) {
    const s = i / rings;
    const y = s * H;
    let r = 0.2 + 0.11 * Math.exp(-y / 0.45);                  // pie
    r += 0.13 * Math.exp(-Math.pow((H - y) / 0.75, 2));        // piña
    r *= 1 - 0.3 * Math.max(0, (y - (H - 0.18)) / 0.18);
    pts.push(new THREE.Vector2(r, y));
  }
  const g = new THREE.LatheGeometry(pts, sides);
  // uv en metros (la textura de rombos se repite cada ~1,1 m de altura)
  const uv = g.attributes.uv; const p = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1, p.getY(i) / 1.15);
  // curva suave del estípite
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) / H; p.setX(i, p.getX(i) + 0.22 * y * y); }
  g.computeVertexNormals();
  return g;
}

const crownVert = (bend, shadow) => /* glsl */ `
attribute vec2 aLeaf;
uniform float uTime;
varying vec2 vUv;
varying vec3 vN, vW;
${bend.glsl}
${shadow ? FLATTEN_GLSL : ''}
void main() {
  vUv = uv;
  vec3 p = position;
  // brisa: las palmas se mecen más cuanto más hacia la punta
  float ph = aLeaf.y + uTime * 1.3 + instanceMatrix[3].z * 0.37;
  p.y += aLeaf.x * 0.09 * sin(ph);
  p.x += aLeaf.x * 0.05 * sin(ph * 0.77 + 1.3);
  vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.0);
  vN = normalize(mat3(instanceMatrix) * normal);
  ${shadow ? 'w.xyz = shFlatten(w.xyz);' : ''}
  float tn = bendTurn(w.z);
  vN.z += vN.x * tn;
  w.x += bendX(w.z);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const CROWN_FRAG = /* glsl */ `
uniform sampler2D uLeaf;
uniform vec3 uLeafCol, uSunE, uAmbSky, uAmbGnd;
varying vec2 vUv;
varying vec3 vN, vW;
${ATMOS_GLSL}
${AIR_FN}
void main() {
  vec4 t = texture2D(uLeaf, vUv);
  if (t.a < 0.42) discard;
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vW);
  float nl = dot(N, uSunDir);
  vec3 alb = uLeafCol * t.rgb;
  // por delante, la luz del sol; por detrás, la que atraviesa el folíolo (más amarilla y saturada)
  vec3 col = alb * uSunE * 0.318 * max(nl, 0.0);
  col += alb * vec3(1.2, 0.98, 0.3) * uSunE * 0.318 * max(-nl, 0.0) * 0.5;
  col += alb * mix(uAmbGnd, uAmbSky, N.y * 0.5 + 0.5);
  vec3 Hh = normalize(V + uSunDir);
  col += uSunE * 0.06 * pow(max(dot(N, Hh), 0.0), 20.0) * step(0.0, nl);
  gl_FragColor = vec4(airMix(col, vW), 1.0);
}`;

/**
 * @returns {{ near: {trunk, crown}, far: {trunk, crown}, mats, leafTex }} geometrías y materiales listos para InstancedMesh.
 *   air(mat) y bend.apply(mat) los aplica quien llama al material del estípite (es un Standard).
 */
export function createPalmKit(ctx, atm, bend, { H = 8.2 } = {}) {
  const { THREE } = ctx;
  const leafTex = leafTexture(ctx);
  const tt = trunkTextures(ctx);
  const uni = {
    ...atm.u, ...bend.u,
    uLeaf: { value: leafTex }, uTime: { value: 0 },
    uLeafCol: { value: new THREE.Color().setRGB(0.18, 0.24, 0.07) },
    uSunE: { value: new THREE.Color(1, 1, 1) }, uAmbSky: { value: new THREE.Color(0.2, 0.25, 0.3) }, uAmbGnd: { value: new THREE.Color(0.1, 0.08, 0.06) },
  };
  const crownMat = new THREE.ShaderMaterial({ uniforms: uni, vertexShader: crownVert(bend, false), fragmentShader: CROWN_FRAG, side: THREE.DoubleSide });
  const trunkMat = new THREE.MeshStandardMaterial({ map: tt.map, bumpMap: tt.bump, bumpScale: 2.2, roughness: 0.95, metalness: 0, color: new THREE.Color(0.85, 0.8, 0.74) });
  tt.map.repeat.set(1, 1); tt.bump.repeat.set(1, 1);
  return {
    H, uni, leafTex, crownMat, trunkMat,
    near: { trunk: trunkGeometry(THREE, H, { sides: 14, rings: 16 }), crown: crownGeometry(THREE, ctx.rng(901), { n: 62, seg: 9, top: H - 0.25 }) },
    far: { trunk: trunkGeometry(THREE, H, { sides: 6, rings: 6 }), crown: crownGeometry(THREE, ctx.rng(902), { n: 26, seg: 4, top: H - 0.25 }) },
    /** Material de la sombra de la copa (mismo vértice, aplastado; recorta con la misma textura). */
    shadowMat(shadows) {
      return new THREE.ShaderMaterial({
        uniforms: { ...uni, ...shadows.shU },
        vertexShader: crownVert(bend, true),
        fragmentShader: 'uniform sampler2D uLeaf; varying vec2 vUv; varying vec3 vN, vW; void main() { if (texture2D(uLeaf, vUv).a < 0.42) discard; gl_FragColor = vec4(0.0, 1.0, 1.0, 1.0); }',
        blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
        side: THREE.DoubleSide, depthTest: false, depthWrite: false,
      });
    },
  };
}

/** Variación de la palmera k del mundo: altura, giro, inclinación. Escribe en t { p, e, s } (setInstances del kit). */
export function palmPose(k, salt, t, x, z) {
  const s = 0.82 + 0.5 * hash(k, salt);
  t.p.set(x + (hash(k, salt + 1) - 0.5) * 0.25, 0, z + (hash(k, salt + 2) - 0.5) * 0.8);
  t.e.set((hash(k, salt + 3) - 0.5) * 0.09, hash(k, salt + 4) * TAU, (hash(k, salt + 5) - 0.5) * 0.09);
  t.s.set(s * (0.95 + 0.1 * hash(k, salt + 6)), s, s * (0.95 + 0.1 * hash(k, salt + 6)));
}
