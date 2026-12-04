// COPIA GENERADA por tools/costa-lab/herramientas/a-la-app.sh: no editar aquí; se trabaja en tools/costa-lab/ y se vuelve a pasar el guion.
// RITMUP · costa-lab · coches de la avenida, versión 2: el «Generic passenger car pack» (CC-BY 4.0, Comrade1280)
// cocido por tools/costa-lab/cars/bake.py → out/cars/{cars.json, cars.bin, atlas.webp, atlas_m.png}.
//
//   const cars = await loadCars(THREE, baseUrl?)  → { geos, material(opts), colors, atlas, dispose() }
//       geos[tipo] = { near, far, length, width, height, wheels }   (tipos: sedan hatch compact wagon suv minivan coupe sport)
//   cars.material(opts) → MeshStandardMaterial con UN atlas para todos los tipos, pintura teñible por instancia
//   CAR_COLORS          → paleta de calle española (repetidos = más frecuentes), misma que cars.js
//
// Ejes: origen en el suelo y en el centro del coche; el morro mira a −z; metros. Atributos: position, normal, uv, aKind.
// aKind: 0 carrocería · 1 cristal · 2 rueda · 3 faro delantero · 4 piloto trasero.
//
// Color por instancia: la pintura del atlas está guardada en gris (luminancia relativa) y atlas_m.png dice dónde es
// pintura. El sombreador pinta   instanceColor × gris × 2   donde hay máscara; plásticos, cromados, gomas y llantas
// salen del propio atlas y NO se tiñen. (El SUV y el minivan del pack son negro/rojo oscuro: su máscara sale por
// luminancia, no por tono, y es la menos limpia.)
//
// Material sobrio: pensado para que nada se queme a blanco con el sol a ras. Se limita la luz que llega del sol y del cielo
// sobre el barniz, las llantas son grises mates, el neumático negro mate y el cristal oscuro con un reflejo suave.

export const CAR_COLORS = [
  0xeef0f0, 0xeef0f0, 0xe9ebec, 0xf2f1ec, // blancos
  0x8d9296, 0x6f7479, 0x5a5f64, 0x9a9fa3, // grises
  0x1a1b1d, 0x121314, 0x24262a, // negros
  0xb9bdc1, 0xc6c9cc, 0xaab0b5, // platas
  0x3d4347, // antracita
  0x8f1a1c, 0xa82226, // rojos
  0x1e3a66, 0x2b4d7c, 0x16263f, // azules
  0x2f4a3a, 0x5b6a52, // verdes apagados
  0x6a5640, 0x8a7358, // marrones/beige
  0xc9b88a, // arena
];

const DEFAULT_BASE = new URL('../../../../../assets/world/paseo/cars-1/', import.meta.url).href;

function decode(THREE, buf, e, lvl) {
  const t = e[lvl];
  const dv = new DataView(buf, t.vOff, t.nv * 16);
  const n = t.nv;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), kind = new Float32Array(n);
  const [ex, ey, ez] = t.ext;
  for (let i = 0; i < n; i++) {
    const o = i * 16;
    pos[i * 3] = dv.getInt16(o, true) / 32767 * ex;
    pos[i * 3 + 1] = dv.getInt16(o + 2, true) / 32767 * ey;
    pos[i * 3 + 2] = dv.getInt16(o + 4, true) / 32767 * ez;
    kind[i] = dv.getInt16(o + 6, true);
    const nx = dv.getInt8(o + 8), ny = dv.getInt8(o + 9), nz = dv.getInt8(o + 10);
    const l = Math.hypot(nx, ny, nz) || 1;
    nor[i * 3] = nx / l; nor[i * 3 + 1] = ny / l; nor[i * 3 + 2] = nz / l;
    uv[i * 2] = dv.getUint16(o + 12, true) / 65535;
    uv[i * 2 + 1] = dv.getUint16(o + 14, true) / 65535;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf.slice(t.iOff, t.iOff + t.nt * 6)), 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  g.userData.triangles = t.nt; g.userData.vertices = n;
  return g;
}

function loadTex(THREE, url, color) {
  return new Promise((res, rej) => {
    new THREE.TextureLoader().load(url, (t) => {
      t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.flipY = true; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
      t.anisotropy = 4; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      res(t);
    }, undefined, rej);
  });
}

export async function loadCars(THREE, baseUrl = DEFAULT_BASE) {
  if (!baseUrl.endsWith('/')) baseUrl += '/';
  const meta = await (await fetch(baseUrl + 'cars.json')).json();
  const [buf, atlas, mask] = await Promise.all([
    fetch(baseUrl + 'cars.bin').then((r) => r.arrayBuffer()),
    loadTex(THREE, baseUrl + meta.atlas.file, true),
    loadTex(THREE, baseUrl + meta.atlas.mask, false),
  ]);
  const geos = {};
  for (const k of Object.keys(meta.cars)) {
    const e = meta.cars[k];
    geos[k] = { near: decode(THREE, buf, e, 'near'), far: decode(THREE, buf, e, 'far'), length: e.length, width: e.width, height: e.height, wheels: e.wheels };
  }
  const mats = [];
  return {
    geos, atlas, mask, colors: CAR_COLORS,
    material: (opts = {}) => { const m = carMaterial(THREE, atlas, mask, opts); mats.push(m); return m; },
    dispose() { for (const k of Object.keys(geos)) { geos[k].near.dispose(); geos[k].far.dispose(); } atlas.dispose(); mask.dispose(); for (const m of mats) m.dispose(); },
  };
}

// ───────────────────────── material ─────────────────────────
const CAR_VERT_PARS = /* glsl */`
attribute float aKind;
varying float vCarKind;
varying vec3 vCarPos;
`;
const CAR_FRAG_PARS = /* glsl */`
varying float vCarKind;
varying vec3 vCarPos;
uniform sampler2D uPaintMask;
uniform float uHead;
uniform float uTail;
uniform vec3 uHeadColor;
uniform vec3 uTailColor;
uniform float uSpecCap;
`;
// En lugar de <color_fragment>: el color de instancia NO tiñe todo, solo la pintura.
const CAR_FRAG_COLOR = /* glsl */`
  float carKind = floor(vCarKind + 0.5);
  float carRough = 0.55;
  float carMetal = 0.0;
  float carOcc = 1.0;
  float carDir = 1.0;
  float carSpecI = 1.0;
  vec3 carEmis = vec3(0.0);
  float carPaint = 0.0;
  vec3 carTex = diffuseColor.rgb;
  #if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
    vec3 carTint = vColor.rgb;
  #else
    vec3 carTint = vec3(1.0);
  #endif
  if (carKind < 0.5) {
    carPaint = texture2D(uPaintMask, vMapUv).r;
    // la pintura está guardada como luminancia relativa (0,5 = tono medio): con el color elegido, mismos brillos y sombras
    vec3 paintCol = carTint * clamp(carTex.g * 2.0, 0.0, 1.6);
    vec3 trim = min(carTex, vec3(0.42)); // cromados y blancos del atlas, sin pasarse
    diffuseColor.rgb = mix(trim, paintCol, carPaint);
    float lum = dot(carTint, vec3(0.2126, 0.7152, 0.0722));
    float sat = max(carTint.r, max(carTint.g, carTint.b)) - min(carTint.r, min(carTint.g, carTint.b));
    float flake = (1.0 - smoothstep(0.2, 0.5, lum)) * (1.0 - 0.6 * smoothstep(0.1, 0.4, sat));
    carMetal = mix(0.0, 0.28 * flake, carPaint);
    carRough = mix(0.7, 0.46, carPaint);
    carSpecI = mix(0.5, 0.8, carPaint);
    carOcc = mix(0.62, 1.0, smoothstep(0.05, 0.55, vCarPos.y));
    carDir = mix(0.8, 1.0, smoothstep(0.1, 0.6, vCarPos.y));
  } else if (carKind < 1.5) {
    diffuseColor.rgb = vec3(0.02, 0.026, 0.03);
    carMetal = 0.0; carRough = 0.16; carSpecI = 0.55;
    carOcc = mix(0.75, 1.0, smoothstep(0.4, 0.9, vCarPos.y));
  } else if (carKind < 2.5) {
    vec3 w = min(carTex, vec3(0.34));
    float wl = dot(w, vec3(0.333));
    diffuseColor.rgb = w;
    carMetal = 0.18 * smoothstep(0.1, 0.3, wl); carRough = mix(0.82, 0.58, smoothstep(0.1, 0.3, wl));
    carDir = mix(1.0, 0.2, smoothstep(0.34, 0.6, vCarPos.y));
    carOcc = mix(0.45, 1.0, smoothstep(0.0, 0.3, vCarPos.y)) * mix(1.0, 0.35, smoothstep(0.34, 0.62, vCarPos.y));
    carSpecI = 0.45;
  } else {
    // faros y pilotos: la textura es el cristal de la lámpara; la emisión se limita a lo claro
    vec3 w = min(carTex, vec3(0.6));
    diffuseColor.rgb = w;
    carRough = 0.35; carSpecI = 0.5;
    float el = dot(carTex, vec3(0.3, 0.5, 0.2));
    if (carKind < 3.5) carEmis = uHeadColor * uHead * (0.1 + 0.9 * el);
    else carEmis = uTailColor * uTail * (0.15 + 0.85 * clamp(carTex.r * 1.4 - carTex.g, 0.0, 1.0));
  }
`;
const CAR_FRAG_PBR = /* glsl */`
  roughnessFactor = carRough;
  metalnessFactor = carMetal;
`;
const CAR_FRAG_EMIS = /* glsl */`
  totalEmissiveRadiance += carEmis;
`;
const CAR_FRAG_AO = /* glsl */`
  reflectedLight.indirectDiffuse *= carOcc;
  reflectedLight.indirectSpecular *= carOcc * carSpecI * uSpecCap;
  reflectedLight.directDiffuse *= carDir;
  reflectedLight.directSpecular *= carDir * carSpecI * uSpecCap;
`;

/**
 * Material de los coches (todos los tipos comparten atlas y programa).
 * opts: { head = 0, tail = 0, headColor, tailColor, envMapIntensity = 0.8, specCap = 0.7 }
 * Uniformes en material.userData.car: { uHead, uTail, uHeadColor, uTailColor, uSpecCap } (compartidos; cambia .value).
 * Encadenable: quien venga después guarda este onBeforeCompile y lo llama primero.
 */
export function carMaterial(THREE, atlas, mask, opts = {}) {
  const mat = new THREE.MeshStandardMaterial({ map: atlas, color: 0xffffff, roughness: 0.55, metalness: 0 });
  mat.envMapIntensity = opts.envMapIntensity ?? 0.8;
  mat.shadowSide = THREE.DoubleSide;
  const U = {
    uHead: { value: opts.head ?? 0 },
    uTail: { value: opts.tail ?? 0 },
    uHeadColor: { value: new THREE.Color().setRGB(...(opts.headColor ?? [3.0, 2.8, 2.3])) },
    uTailColor: { value: new THREE.Color().setRGB(...(opts.tailColor ?? [2.2, 0.1, 0.04])) },
    uSpecCap: { value: opts.specCap ?? 0.7 },
    uPaintMask: { value: mask },
  };
  mat.userData.car = U;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${CAR_VERT_PARS}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vCarKind = aKind;\n  vCarPos = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${CAR_FRAG_PARS}`)
      .replace('#include <color_fragment>', CAR_FRAG_COLOR)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${CAR_FRAG_PBR}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${CAR_FRAG_EMIS}`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${CAR_FRAG_AO}`);
  };
  mat.customProgramCacheKey = () => 'costa-cars-2';
  return mat;
}
