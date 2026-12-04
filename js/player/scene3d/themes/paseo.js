// COPIA GENERADA por tools/costa-lab/herramientas/a-la-app.sh: no editar aquí; se trabaja en tools/costa-lab/ y se vuelve a pasar el guion.
// RITMUP · costa-lab · «PASEO»: el Costa rehecho como un paseo marítimo mediterráneo a la HORA DORADA (amanecer: en la
// costa de Castellón el sol sale por el mar). Corres por el paseo: a tu izquierda la barandilla, la playa y el mar con
// el sol bajo; palmeras datileras a los dos lados, carril bici rojo, y a tu derecha una avenida con coches y la primera
// línea de apartamentos con sus terrazas y toldos. Nada horneado: el aspecto sale de la luz —sol bajo a contraluz,
// bruma cálida hacia el sol, sombras larguísimas que cruzan las losas, vidrios y mar que devuelven el cielo—.
// Todo sigue el kit de los mundos realistas (js/player/scene3d/themes/kit): el mundo avanza a tu velocidad real, la
// cámara va a la altura de los ojos compuesta para el marcador, el camino serpentea y las balizas y farolas llevan el
// color del tramo con el encendido en cadena.
// LABORATORIO: no está en la app. Tres luces a elegir con window.PASEO.look = 'a' | 'b' | 'c'.
import { createRunner, scrollZ } from './kit/runner.js';
import { worldUrl, loadTex, loadSet, pbr, glowMaterial, halos, addLamps, setInstances } from './kit/world.js';
import { createBend } from './kit/bend.js';
import { ATMOS_GLSL, createAtmos } from './paseo/atmos.js';
import { createShadows, SHADOW_READ } from './paseo/shadow.js';
import { createPalmKit, palmPose } from './paseo/palms.js';
import { createCity } from './paseo/city.js';
import { merge, kerbProfile, sweep, makeRow, hash } from './paseo/geo.js';
import { benchGeometry, pitGeometry, binGeometry } from './paseo/street.js';

export const meta = {
  id: 'paseo',
  name: 'Paseo',
  description: 'Paseo marítimo a la hora dorada: el sol saliendo por el mar, palmeras, gente y la avenida despertando.',
};

const g = (v) => v.toFixed(4);
// perfil (m desde el eje por el que corres; el mar a la izquierda)
const SEA_X = -21;           // orilla
const BEACH_Y = -1.0;
const KERB_SEA0 = -3.5;      // cara del murete que da a la playa
const KERB_SEA1 = -3.0;
const KERB_H = 0.14;
const RAIL_X = -3.25;
const RAIL_TOP = 1.1;
const RAIL_MID = [0.78, 0.46];
const POST_D = 2.4;
const BOL_X = -2.72;         // balizas del color del tramo
const BOL_D = 8;
const PALM_L = -2.15;        // palmeras del lado del mar
const PALM_R = 4.05;         // y del parterre
const PALM_D = 15;
const BIKE0 = 1.95;          // carril bici
const BIKE1 = 3.35;
const KERB_R0 = 4.7;         // bordillo del parterre a la calzada
const ROAD0 = 4.86;
const LANE = 3.5;
const PARK0 = ROAD0 + 2 * LANE;   // 11,86: línea de aparcamiento
const ROAD1 = PARK0 + 2.2;        // 14,06
const WALK1 = 17.7;          // acera de enfrente hasta la fachada
const LAMP_X = 3.78;
const LAMP_D = 30;         // múltiplo del paso de las palmeras: cada farola cae justo entre dos
const HEAD_DX = -1.32;
const HEAD_Y = 5.36;
const POLE_H = 4.95;
const Z0 = 14;
const LEN = 1200;
const NSEG = 300;
const PAVE_TILE = 3.0;
const ROAD_TILE = 7.0;

// ── las tres luces del boceto ──
const LOOKS = {
  a: {
    name: 'Contraluz dorado', sunAz: -12, sunEl: 5.5, sunCol: [1.0, 0.6, 0.24], sunLight: [1.0, 0.7, 0.42], sunInt: 5.0,
    zen: [0.09, 0.16, 0.36], horA: [0.44, 0.36, 0.36], horS: [0.95, 0.5, 0.2], gnd: [0.3, 0.24, 0.18],
    glow: 0.5, haze: 0.0014, hazeSun: 0.9, fall: 4.4, disk: 40,
    cloud: { cov: 0.5, op: 0.8, lit: [1.5, 0.95, 0.5], dark: [0.36, 0.3, 0.38] }, glint: 0.4,
    env: 0.85, exposure: 0.9, lamps: 0.12, lights: 0.35, bloom: 0.34, sea: [0.02, 0.05, 0.06],
  },
  b: {
    name: 'Primer sol', sunAz: -11, sunEl: 2.2, sunCol: [1.0, 0.42, 0.14], sunLight: [1.0, 0.52, 0.27], sunInt: 2.9,
    zen: [0.045, 0.08, 0.19], horA: [0.24, 0.19, 0.29], horS: [1.45, 0.58, 0.2], gnd: [0.12, 0.1, 0.1],
    glow: 0.8, haze: 0.0013, hazeSun: 0.9, fall: 3.6, disk: 42,
    cloud: { cov: 0.47, op: 0.85, lit: [1.6, 0.62, 0.28], dark: [0.15, 0.12, 0.21] },
    env: 1.0, exposure: 0.98, lamps: 1, lights: 1, bloom: 0.6, sea: [0.012, 0.03, 0.045],
  },
  g: {
    name: 'Hora mágica', sunAz: -10, sunEl: 4.4, sunCol: [1.0, 0.5, 0.2], sunLight: [1.0, 0.66, 0.4], sunInt: 4.4,
    zen: [0.055, 0.11, 0.34], horA: [0.5, 0.28, 0.4], horS: [1.05, 0.46, 0.2], gnd: [0.26, 0.2, 0.17],
    glow: 0.42, haze: 0.0011, hazeSun: 0.7, fall: 3.6, disk: 30,
    cloud: { cov: 0.56, op: 0.7, lit: [1.5, 0.62, 0.5], dark: [0.3, 0.2, 0.36] },
    cum: { cov: 0.55, op: 0.97, size: 1.9, bank: 0.3, lit: [1.7, 0.72, 0.42], dark: [0.22, 0.16, 0.32] }, glint: 0.4, wet: 1,
    env: 0.9, exposure: 0.9, lamps: 0.25, lights: 0.4, bloom: 0.2, sea: [0.01, 0.06, 0.075], sat: 1.16, lookX: -5,
  },
  c: {
    name: 'Sol de lado', sunAz: -68, sunEl: 10.5, sunCol: [1.0, 0.8, 0.56], sunLight: [1.0, 0.84, 0.64], sunInt: 5.2,
    zen: [0.09, 0.22, 0.54], horA: [0.36, 0.5, 0.72], horS: [0.95, 0.8, 0.6], gnd: [0.32, 0.27, 0.21],
    glow: 0.45, haze: 0.0012, hazeSun: 0.8, fall: 4.8, disk: 60,
    cloud: { cov: 0.53, op: 0.6, lit: [1.25, 1.05, 0.82], dark: [0.5, 0.5, 0.58] },
    env: 0.9, exposure: 0.92, lamps: 0, lights: 0.15, bloom: 0.4, sea: [0.02, 0.1, 0.14], glint: 0.6,
  },
};

const waterVert = (bend) => /* glsl */ `
varying vec3 vW;
varying float vBx;
${bend.glsl}
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vBx = bendX(w.z);
  w.x += vBx;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const WATER_FRAG = /* glsl */ `
uniform sampler2D uNor;
uniform vec3 uDeep;
uniform vec4 uSea;       // x metros recorridos, y tiempo, z x de la orilla, w brillo del sol en las crestas
varying vec3 vW;
varying float vBx;
${ATMOS_GLSL}
void main() {
  vec2 p = vec2(vW.x, vW.z - uSea.x);
  float t = uSea.y;
  vec3 n1 = texture2D(uNor, p * 0.031 + vec2(t * 0.011, t * 0.007)).rgb * 2.0 - 1.0;
  vec3 n2 = texture2D(uNor, p * 0.093 - vec2(t * 0.017, -t * 0.013)).rgb * 2.0 - 1.0;
  vec3 n3 = texture2D(uNor, p * 0.0071 + vec2(-t * 0.004, t * 0.003)).rgb * 2.0 - 1.0;
  vec3 tn = normalize(n1 + n2 * 0.7 + n3 * 1.2);
  vec3 toCam = cameraPosition - vec3(vW.x + vBx, vW.y, vW.z);
  float dist = length(toCam);
  vec3 V = toCam / dist;
  float flat_ = 0.3 + 0.7 * exp(-dist * 0.004);
  vec3 N = normalize(vec3(tn.x * flat_ * 0.55, 1.0, tn.y * flat_ * 0.55));
  vec3 R = reflect(-V, N);
  R.y = abs(R.y) + 0.045;
  R = normalize(R);
  float fres = 0.02 + 0.7 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);
  vec3 body = uDeep * (uZen * 2.2 + uHorA * 1.2 + uSunCol * 0.25);
  vec3 col = mix(body, atmSky(R), fres);
  // el camino de luz: el sol roto en mil crestas
  float sr = max(dot(R, uSunDir), 0.0);
  float s2 = sr * sr; float s8 = s2 * s2 * s2 * s2; float s64 = s8 * s8 * s8 * s8 * s8 * s8 * s8 * s8;
  float s512 = s64 * s64 * s64 * s64 * s64 * s64 * s64 * s64;
  col += uSunCol * uSea.w * (s512 * s512 * 7.0 + s512 * 0.9 + s64 * s64 * 0.1);
  // la orilla: el agua entra y sale con un reborde de espuma
  float off = uSea.z + (2.8 * sin(p.y * 0.008727) + 1.4 * sin(p.y * 0.02618 + 1.0) - 0.8) - vW.x;
  float fn = texture2D(uNor, p * 0.19 + t * 0.02).b;
  float wob = 0.9 * sin(p.y * 0.21 + t * 0.55) + 0.6 * sin(p.y * 0.063 - t * 0.31) + 1.6 * (fn - 0.5);
  float inn = off + wob;
  float foam = (1.0 - smoothstep(0.0, 0.9, inn)) * smoothstep(0.3, 0.62, fn + 0.25) + smoothstep(0.62, 0.8, fn) * exp(-max(inn, 0.0) / 5.0) * 0.5;
  col = mix(col, (uHorA * 1.2 + uSunCol * 0.5 + uZen), clamp(foam, 0.0, 1.0) * 0.85);
  float a = smoothstep(-0.25, 0.25, inn);
  col = mix(col, atmHaze(-V), atmFog(dist, -V));
  gl_FragColor = vec4(col, a);
}`;

export async function createTheme(ctx) {
  const { THREE, root, camera, scene, renderer } = ctx;
  const look = LOOKS[(typeof window !== 'undefined' && window.PASEO && window.PASEO.look) || 'g'] || LOOKS.g;
  camera.near = 0.08;
  camera.far = 2400;
  renderer.setClearColor(0x0b0d14, 1);
  ctx.post.set({ toneMapping: 'aces', exposure: look.exposure, bloomStrength: look.bloom, bloomThreshold: look.sat ? 1.0 : 0.9, bloomRadius: 0.42, vignette: 0.3, saturation: look.sat ?? 1.06 });

  const PAVE_W = KERB_R0 - KERB_SEA1 + 0.1;
  const ROAD_W = ROAD1 - ROAD0 + 0.3;
  const WALK_W = WALK1 - ROAD1;
  const [paving, beach, road, walk, waterNor] = await Promise.all([
    loadSet(ctx, 'costa', 'paving', [PAVE_W / PAVE_TILE, LEN / PAVE_TILE]),
    loadSet(ctx, 'costa', 'beach', [10 / 4, LEN / 4]),
    loadSet(ctx, 'neon', 'road', [ROAD_W / ROAD_TILE, LEN / ROAD_TILE]),
    loadSet(ctx, 'costa', 'paving', [WALK_W / 2.4, LEN / 2.4]),
    loadTex(ctx, worldUrl('costa', 'water_nor.jpg'), { repeat: [1, 1], aniso: 4 }),
  ]);

  const runner = createRunner(ctx, {
    exposure: look.exposure,
    finaleShot: (P, { clock, portrait, still }) => {
      // plano final: desde la arena, a ras de orilla, con el sol y el paseo a contraluz
      const e = still ? 0.4 : 1 - Math.exp(-Math.min(clock, 90) / 12);
      const az = -(portrait ? 10 : 16) * Math.PI / 180;
      P.position.set(-6.4 - 0.3 * e, -0.35 + 0.6 * e, 6 - 5 * e);
      P.lookAt.set(P.position.x + 100 * Math.sin(az), P.position.y + 3 - 1.5 * e, P.position.z - 100 * Math.cos(az));
      P.fov = portrait ? 72 : 48;
    },
  });
  // el paseo sigue la costa: curvas más marcadas que las del kit (radio mínimo ≈ 135 m; a 13 km/h giras 1,5 °/s: no marea)
  const bend = createBend(ctx, { waves: [[0.3, 80, 2.6], [0.09, 37, 0.4], [0.2, 210, 5.3]] });
  const atm = createAtmos(ctx, look);
  root.add(atm.dome);
  scene.environmentIntensity = look.env;
  scene.fog = new THREE.FogExp2(new THREE.Color().setRGB(...look.horA), look.haze);
  const shadows = createShadows(ctx, bend);
  const sun = new THREE.DirectionalLight(new THREE.Color().setRGB(...look.sunLight), look.sunInt);
  root.add(sun, sun.target);
  const sunE = new THREE.Color().setRGB(...look.sunLight).multiplyScalar(look.sunInt);
  const ambSky = new THREE.Color().setRGB(...look.zen).lerp(new THREE.Color().setRGB(...look.horA), 0.45).multiplyScalar(look.env * 1.15);
  const ambGnd = new THREE.Color().setRGB(...look.gnd).multiplyScalar(look.env);
  const lit = (uni) => { uni.uSunE.value.copy(sunE); uni.uAmbSky.value.copy(ambSky); uni.uAmbGnd.value.copy(ambGnd); };

  // ── materiales: bruma del cielo + camino curvado; los suelos, además, leen la máscara de sombras ──
  const std = (mat) => bend.apply(atm.air(mat));
  const SUN_KEY = 'getDirectionalLightInfo( directionalLight, directLight );';
  const sunChunk = THREE.ShaderChunk?.lights_fragment_begin?.includes(SUN_KEY)
    ? THREE.ShaderChunk.lights_fragment_begin.replace(SUN_KEY, `${SUN_KEY}\n\t\tdirectLight.color *= gSunVis;`)
    : null;
  const groundU = { uGround: { value: new THREE.Vector4(0, look.wet ?? 0, 0, 0) }, uGNoise: { value: atm.noise } };
  let decoN = 0;
  function ground(mat, deco = '', shadowed = true) {
    const prevC = mat.onBeforeCompile;
    const prevKey = mat.customProgramCacheKey;
    const id = ++decoN;
    mat.onBeforeCompile = (sh, r) => {
      prevC?.call(mat, sh, r);
      Object.assign(sh.uniforms, shadows.u, groundU);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vPathW;')
        .replace('#include <project_vertex>', '#include <project_vertex>\n  vPathW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      let fs = sh.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vPathW;\nuniform vec4 uGround;\nuniform sampler2D uGNoise;\n${SHADOW_READ}\nfloat gSunVis = 1.0;\nfloat gGloss = 0.0;\nfloat gRough = -1.0;\nfloat gWet = 0.0;\nfloat gRv = 1.0;`)
        .replace('#include <map_fragment>', `#include <map_fragment>\n  ${shadowed === 'beach' ? 'gSunVis = shSunVisB();' : shadowed ? 'gSunVis = shSunVis();' : ''}\n  { float gx = vPathW.x; float gz = vPathW.z - uGround.x; float glum = dot(diffuseColor.rgb, vec3(0.3333));\n${deco}\n  }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.32, gGloss);\n  if (gRough >= 0.0) roughnessFactor = gRough;\n  roughnessFactor = mix(clamp(roughnessFactor * gRv, 0.05, 1.0), 0.11, gWet);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize(mix(normal, nonPerturbedNormal, gWet * 0.7));');
      if (sunChunk) fs = fs.replace('#include <lights_fragment_begin>', sunChunk);
      sh.fragmentShader = fs;
    };
    mat.customProgramCacheKey = () => `${prevKey ? prevKey.call(mat) : ''}|ground${id}`;
    return std(mat);
  }
  // la sustancia del suelo real: tono y brillo que cambian a manchas, chicles viejos, y el BALDEO de madrugada (zonas
  // recién regadas, oscuras y pulidas, que devuelven el cielo y el sol)
  const WEAR = (wetK) => /* glsl */ `
    vec2 gp = vec2(gx, gz);
    float n1 = texture2D(uGNoise, gp * 0.019).r;
    float n2 = texture2D(uGNoise, gp * 0.087 + 0.37).g;
    float n3 = texture2D(uGNoise, gp * 0.33 + 0.11).r;
    diffuseColor.rgb *= (0.8 + 0.4 * n1) * (0.9 + 0.2 * n2);
    diffuseColor.rgb *= 1.0 - 0.4 * smoothstep(0.665, 0.7, n3);
    gRv = 0.72 + 0.6 * n2;
    float nw = texture2D(uGNoise, vec2(gx * 0.045, gz * 0.011) + 0.53).g;
    gWet = smoothstep(0.555, 0.59, nw * 0.72 + n2 * 0.2 + n3 * 0.08) * uGround.y * ${wetK};
    diffuseColor.rgb *= mix(1.0, 0.62, gWet);
    gSunVis *= mix(1.0, 0.16, gWet);`;
  const addMesh = (geo, mat, parent = root) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; parent.add(m); return m; };
  const strip = (x0, x1, y) => {
    const s = new THREE.PlaneGeometry(x1 - x0, LEN, 1, NSEG);
    s.rotateX(-Math.PI / 2);
    s.translate((x0 + x1) / 2, y, Z0 - LEN / 2);
    return s;
  };
  const SW = { z0: Z0, len: LEN, nseg: NSEG };

  // ── mar ──
  const waterU = {
    ...atm.u, ...bend.u, uNor: { value: waterNor }, uDeep: { value: new THREE.Color().setRGB(...look.sea) },
    uSea: { value: new THREE.Vector4(0, 0, SEA_X, 1) },
  };
  const waterGeo = new THREE.PlaneGeometry(2400, 2420, 1, 150);
  waterGeo.rotateX(-Math.PI / 2);
  waterGeo.translate(SEA_X - 1200 + 4.4, BEACH_Y + 0.07, -1190);
  const water = addMesh(waterGeo, new THREE.ShaderMaterial({ uniforms: waterU, vertexShader: waterVert(bend), fragmentShader: WATER_FRAG, transparent: true }));
  water.renderOrder = 2;

  // ── playa, losas del paseo (con el carril bici y el parterre pintados), calzada y acera de enfrente ──
  // arena: seca y clara arriba; hacia la orilla, mojada, oscura y pulida (devuelve el cielo y el sol)
  addMesh(strip(SEA_X - 6, KERB_SEA0 + 0.05, BEACH_Y), ground(pbr(ctx, beach, { roughness: 0.9, color: new THREE.Color(1.0, 0.92, 0.8) }), /* glsl */ `
    float wl = gx + 0.55 * sin(gz * 0.21) + 0.35 * sin(gz * 0.063 + 1.7) - (2.8 * sin(gz * 0.008727) + 1.4 * sin(gz * 0.02618 + 1.0) - 0.8);
    float wet = 1.0 - smoothstep(${g(SEA_X + 1.0)}, ${g(SEA_X + 3.6)}, wl);
    diffuseColor.rgb *= mix(1.0, 0.42, wet);
    gRough = mix(0.92, 0.16, wet * wet);
    // con el sol tan bajo la arena lisa quedaría a oscuras: la encienden las crestas, las pisadas y el grano que miran
    // al sol (un término de luz rasante, solo donde da el sol)
    float sr = texture2D(uGNoise, vec2(gx * 0.9, gz * 0.23)).r; float sr2 = texture2D(uGNoise, vec2(gx, gz) * 0.21 + 0.4).g;
    float ridge = 0.45 + 1.1 * smoothstep(0.42, 0.72, sr) * (0.6 + 0.8 * sr2);
    diffuseColor.rgb *= 0.86 + 0.28 * sr2;
    totalEmissiveRadiance += diffuseColor.rgb * vec3(${g(look.sunLight[0] * look.sunInt * 0.06)}, ${g(look.sunLight[1] * look.sunInt * 0.06)}, ${g(look.sunLight[2] * look.sunInt * 0.06)}) * gSunVis * ridge * (1.0 - wet);`, 'beach'));
  const paveMat = pbr(ctx, paving, { roughness: 0.78, color: new THREE.Color(0.95, 0.9, 0.84), normalScale: 1.3 });
  addMesh(strip(KERB_SEA1 - 0.05, KERB_R0 + 0.05, 0), paveMat);
  const roadMat = ground(pbr(ctx, road, { roughness: 0.82, color: new THREE.Color(0.62, 0.62, 0.64), normalScale: 1.0 }), /* glsl */ `
    float dash = (1.0 - smoothstep(0.06, 0.08, abs(gx - ${g(ROAD0 + LANE)}))) * step(fract(gz / 12.0), 0.375);
    float edge = (1.0 - smoothstep(0.05, 0.07, abs(gx - ${g(ROAD0 + 0.28)}))) + (1.0 - smoothstep(0.05, 0.07, abs(gx - ${g(PARK0)}))) * step(fract(gz / 5.6), 0.93);
    float zz = mod(gz, 144.0);
    float zebra = step(60.0, zz) * step(zz, 64.0) * step(fract((gx - ${g(ROAD0)}) / 1.0), 0.5) * step(gx, ${g(PARK0 - 0.2)}) * step(${g(ROAD0 + 0.45)}, gx);
    float stop = (1.0 - smoothstep(0.18, 0.2, abs(zz - 66.0))) * step(gx, ${g(ROAD0 + LANE - 0.15)}) * step(${g(ROAD0 + 0.45)}, gx);
    float mk = clamp(dash + edge + zebra + stop, 0.0, 1.0) * (0.55 + 0.45 * smoothstep(0.1, 0.4, glum * 2.2));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.73, 0.7), mk * 0.85);
    gGloss = 0.25 + 0.2 * mk;
${WEAR('0.8')}`);
  addMesh(strip(ROAD0 - 0.15, ROAD1 + 0.15, -0.02), roadMat);
  addMesh(strip(ROAD1, WALK1 + 0.3, 0.1), ground(pbr(ctx, walk, { roughness: 0.85, color: new THREE.Color(0.86, 0.8, 0.74) })));
  // murete del paseo (frente al mar) y bordillos de la calzada: perfiles barridos, sin cantos vivos
  const stoneMat = std(pbr(ctx, paving, { roughness: 0.9, color: new THREE.Color(0.82, 0.78, 0.72) }));
  addMesh(sweep(THREE, kerbProfile(KERB_SEA0, KERB_SEA1, KERB_H, 0.04, BEACH_Y - 0.1, -0.03), PAVE_W, SW), stoneMat);
  addMesh(sweep(THREE, kerbProfile(KERB_R0, ROAD0, 0.12, 0.03, -0.03, -0.06), PAVE_W, SW), stoneMat);
  addMesh(sweep(THREE, kerbProfile(ROAD1 - 0.02, ROAD1 + 0.16, 0.12, 0.03, -0.06, 0.08), PAVE_W, SW), stoneMat);

  // ── barandilla de acero: postes cada 2,4 m, pasamanos y dos travesaños continuos ──
  const lod = (group, geoNear, geoFar, mat, n, near, place) => {
    const a = new THREE.InstancedMesh(geoNear, mat, near);
    setInstances(ctx, a, near, place);
    const b = new THREE.InstancedMesh(geoFar, mat, n - near);
    setInstances(ctx, b, n - near, (i, t) => place(i + near, t));
    for (const m of [a, b]) { m.frustumCulled = false; group.add(m); }
    return [a, b];
  };
  const metal = std(new THREE.MeshStandardMaterial({ color: new THREE.Color(0.62, 0.63, 0.64), roughness: 0.42, metalness: 0.85, envMapIntensity: 1.3 }));
  const nPost = Math.ceil((440 + 20) / POST_D) + 2;
  const postGeo = merge(THREE, [
    new THREE.CylinderGeometry(0.024, 0.024, RAIL_TOP - KERB_H, 10).translate(0, (RAIL_TOP + KERB_H) / 2, 0),
    new THREE.CylinderGeometry(0.04, 0.044, 0.014, 12).translate(0, KERB_H + 0.007, 0),
  ]);
  const postFar = new THREE.CylinderGeometry(0.024, 0.024, RAIL_TOP - KERB_H, 5, 1, true).translate(0, (RAIL_TOP + KERB_H) / 2, 0);
  const postGroup = new THREE.Group();
  const posts = lod(postGroup, postGeo, postFar, metal, nPost, 36, (i, t) => { t.p.set(RAIL_X, 0, 10 - i * POST_D); });
  root.add(postGroup);
  shadows.cast(posts[0]); shadows.cast(posts[1]);
  const railGeo = (y, r, sides) => new THREE.CylinderGeometry(r, r, LEN, sides, NSEG, true).rotateX(Math.PI / 2).translate(RAIL_X, y, Z0 - LEN / 2);
  shadows.cast(addMesh(railGeo(RAIL_TOP, 0.03, 6), metal));
  for (const y of RAIL_MID) shadows.cast(addMesh(railGeo(y, 0.015, 5), metal));

  // ── balizas bajas (cada 8 m): la señal cercana del color del tramo ──
  const nBol = Math.ceil((620 + 20) / BOL_D) + 2;
  const V2 = (x, y) => new THREE.Vector2(x, y);
  const bolGeo = new THREE.LatheGeometry([
    V2(0.1, 0.0), V2(0.098, 0.012), V2(0.085, 0.03), V2(0.085, 0.382), V2(0.07, 0.388), V2(0.07, 0.462), V2(0.085, 0.468),
    V2(0.085, 0.49), V2(0.078, 0.522), V2(0.058, 0.548), V2(0.03, 0.562), V2(0.0, 0.565),
  ], 20);
  const dark = std(new THREE.MeshStandardMaterial({ color: new THREE.Color(0.07, 0.075, 0.08), roughness: 0.38, metalness: 0.75 }));
  const bolFar = new THREE.LatheGeometry([V2(0.1, 0.0), V2(0.085, 0.03), V2(0.085, 0.49), V2(0.058, 0.548), V2(0.0, 0.565)], 8);
  const bolLensGeo = new THREE.CylinderGeometry(0.076, 0.076, 0.074, 12, 1, true).translate(0, 0.425, 0);
  const bolLens = new THREE.InstancedMesh(bolLensGeo, glowMaterial(ctx, runner, { tint: '#ffd9a8', mix: 0.9, power: 7, bend }), nBol);
  const bolHalo = halos(ctx, runner, nBol, { tint: '#ffd9a8', mix: 0.9, size: 0.34, grow: 0.006, power: 0.75, fogD: 0.003, bend });
  setInstances(ctx, bolLens, nBol, (i, t) => { t.p.set(BOL_X, 0, 4 - i * BOL_D); });
  setInstances(ctx, bolHalo, nBol, (i, t) => { t.p.set(BOL_X, 0.425, 4 - i * BOL_D); });
  const bolGroup = new THREE.Group();
  const bols = lod(bolGroup, bolGeo, bolFar, dark, nBol, 14, (i, t) => { t.p.set(BOL_X, 0, 4 - i * BOL_D); });
  for (const m of [bolLens, bolHalo]) { m.frustumCulled = false; bolGroup.add(m); }
  root.add(bolGroup);
  shadows.cast(bols[0]);

  // ── farolas del parterre (cada 36 m): báculo cónico, cuello curvo y luminaria sobre el carril bici ──
  const nLamp = Math.ceil((720 + 30) / LAMP_D) + 2;
  const neck = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0, POLE_H - 0.05, 0), new THREE.Vector3(-0.05, HEAD_Y + 0.22, 0), new THREE.Vector3(HEAD_DX + 0.3, HEAD_Y + 0.03, 0),
  );
  const poleGeo = merge(THREE, [
    new THREE.CylinderGeometry(0.048, 0.085, POLE_H, 12, 1, true).translate(0, POLE_H / 2, 0),
    new THREE.LatheGeometry([V2(0.145, 0.0), V2(0.14, 0.02), V2(0.115, 0.06), V2(0.105, 0.36), V2(0.085, 0.42)], 14),
    new THREE.TubeGeometry(neck, 16, 0.036, 8, false),
    new THREE.SphereGeometry(1, 18, 10).scale(0.4, 0.075, 0.16).translate(HEAD_DX, HEAD_Y, 0),
  ]);
  const poleFar = merge(THREE, [
    new THREE.CylinderGeometry(0.048, 0.085, POLE_H, 6, 1, true).translate(0, POLE_H / 2, 0),
    new THREE.TubeGeometry(neck, 6, 0.036, 5, false),
    new THREE.SphereGeometry(1, 8, 5).scale(0.4, 0.075, 0.16).translate(HEAD_DX, HEAD_Y, 0),
  ]);
  const poleMat = std(new THREE.MeshStandardMaterial({ color: new THREE.Color(0.13, 0.14, 0.15), roughness: 0.42, metalness: 0.7 }));
  const bulbGeo = new THREE.SphereGeometry(1, 12, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(0.3, 0.05, 0.115).translate(HEAD_DX - 0.02, HEAD_Y - 0.03, 0);
  const bulbs = new THREE.InstancedMesh(bulbGeo, glowMaterial(ctx, runner, { tint: '#ffe2b8', mix: 0.5, power: 3 + 6 * look.lamps, bend }), nLamp);
  const lampHalo = halos(ctx, runner, nLamp, { tint: '#ffe2b8', mix: 0.5, size: 0.9, grow: 0.008, power: 0.12 + 0.5 * look.lamps, fogD: 0.0025, bend });
  const LZ = 30;   // farolas en s ≡ 0 (mod 30); las palmeras del parterre van en s ≡ 7,5 (mod 15)
  setInstances(ctx, bulbs, nLamp, (i, t) => { t.p.set(LAMP_X, 0, LZ - i * LAMP_D); });
  setInstances(ctx, lampHalo, nLamp, (i, t) => { t.p.set(LAMP_X + HEAD_DX, HEAD_Y - 0.12, LZ - i * LAMP_D); });
  const lampGroup = new THREE.Group();
  const poles = lod(lampGroup, poleGeo, poleFar, poleMat, nLamp, 6, (i, t) => { t.p.set(LAMP_X, 0, LZ - i * LAMP_D); });
  for (const m of [bulbs, lampHalo]) { m.frustumCulled = false; lampGroup.add(m); }
  root.add(lampGroup);
  shadows.cast(poles[0]); shadows.cast(poles[1]);

  // ── señal de paso de peatones en el parterre, antes de cada paso de cebra (cada 144 m) ──
  const SIGN_D = 144; const SIGN_Z = 65;          // s ≡ 79 (mod 144): un metro antes de las rayas
  const nSign = Math.ceil(750 / SIGN_D) + 2;
  const signCv = document.createElement('canvas'); signCv.width = 128; signCv.height = 128;
  {
    const c = signCv.getContext('2d');
    c.fillStyle = '#e9e9e6'; c.beginPath(); c.roundRect(0, 0, 128, 128, 14); c.fill();
    c.fillStyle = '#1b4a96'; c.beginPath(); c.roundRect(5, 5, 118, 118, 10); c.fill();
    c.fillStyle = '#efefec'; c.beginPath(); c.moveTo(64, 16); c.lineTo(112, 104); c.lineTo(16, 104); c.closePath(); c.fill();
    c.strokeStyle = '#111'; c.fillStyle = '#111'; c.lineWidth = 6; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.arc(61, 46, 5.5, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.moveTo(61, 55); c.lineTo(65, 74); c.lineTo(52, 95); c.moveTo(65, 74); c.lineTo(78, 93);
    c.moveTo(62, 58); c.lineTo(50, 70); c.moveTo(62, 58); c.lineTo(74, 67); c.stroke();
    c.lineWidth = 4; c.beginPath(); for (let i = 0; i < 4; i++) { c.moveTo(40 + i * 14, 99); c.lineTo(46 + i * 14, 99); } c.stroke();
  }
  const signTex = new THREE.CanvasTexture(signCv); signTex.colorSpace = THREE.SRGBColorSpace; signTex.anisotropy = 4;
  const signMat = std(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.5, metalness: 0.1, side: THREE.DoubleSide }));
  const signPole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.03, 0.03, 2.75, 8, 1, false).translate(0, 1.375, 0), poleMat, nSign);
  const signPlate = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.6, 0.6).translate(0, 2.42, 0.034), signMat, nSign);
  const signGroup = new THREE.Group();
  for (const m of [signPole, signPlate]) {
    setInstances(ctx, m, nSign, (i, t) => { t.p.set(ROAD0 - 0.42, 0, SIGN_Z - i * SIGN_D); });
    m.frustumCulled = false; signGroup.add(m); shadows.cast(m);
  }
  root.add(signGroup);

  // charcos de luz de farolas y balizas en las losas (con el color del tramo): se notan en la sombra y antes de salir el sol
  const rowLamp = new THREE.Vector4(LAMP_X + HEAD_DX, HEAD_Y - 0.15, LAMP_D, 0);
  const rowBol = new THREE.Vector4(BOL_X, 0.425, BOL_D, 0);
  addLamps(paveMat, ctx, runner, [rowLamp, rowBol], { tint: '#ffd9a8', mix: 0.6, power: 2 + 8 * look.lamps, range: 16, bend });
  ground(paveMat, /* glsl */ `
    // carril bici: rojo teja con sus líneas; parterre de las palmeras: albero
    float bl = smoothstep(${g(BIKE0)}, ${g(BIKE0 + 0.03)}, gx) * (1.0 - smoothstep(${g(BIKE1 - 0.03)}, ${g(BIKE1)}, gx));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.33, 0.075, 0.055) * (0.5 + 1.7 * glum), bl);
    float ln = (1.0 - smoothstep(0.035, 0.05, abs(gx - ${g(BIKE0 + 0.1)}))) + (1.0 - smoothstep(0.035, 0.05, abs(gx - ${g(BIKE1 - 0.1)})));
    float dsh = (1.0 - smoothstep(0.03, 0.045, abs(gx - ${g((BIKE0 + BIKE1) / 2)}))) * step(fract(gz / 4.0), 0.4);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.79, 0.76), clamp(ln + dsh, 0.0, 1.0) * 0.8);
    float st = smoothstep(${g(BIKE1 + 0.14)}, ${g(BIKE1 + 0.18)}, gx);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.37, 0.2) * (0.55 + 1.3 * glum), st);
    gGloss = bl * 0.3;
${WEAR('1.0')}
    // pintura del carril bici: bici y flecha en cada sentido cada 32 m, gastadas por el uso
    #define SEG(a, b) length(q - (a) - ((b) - (a)) * clamp(dot(q - (a), (b) - (a)) / dot((b) - (a), (b) - (a)), 0.0, 1.0))
    {
      float mark = 0.0;
      for (int ln2 = 0; ln2 < 2; ln2++) {
        float cx = ln2 == 0 ? ${g(BIKE1 - 0.42)} : ${g(BIKE0 + 0.42)};
        float fw = ln2 == 0 ? -1.0 : 1.0;                                  // hacia dónde circula ese carril (en gz)
        float lz = mod(gz + (ln2 == 0 ? 0.0 : 16.0), 32.0) - 16.0;
        vec2 q = vec2((gx - cx) * fw * -1.0, lz * fw * 0.4) / 1.32;        // la marca va estirada a lo largo, como en la calle
        if (abs(q.x) < 0.4 && abs(q.y) < 0.8) {
          float d = min(abs(length(q - vec2(-0.17, 0.0)) - 0.1), abs(length(q - vec2(0.17, 0.0)) - 0.1));
          d = min(d, min(SEG(vec2(-0.17, 0.0), vec2(-0.06, 0.17)), SEG(vec2(-0.06, 0.17), vec2(0.0, 0.0))));
          d = min(d, min(SEG(vec2(-0.17, 0.0), vec2(0.0, 0.0)), SEG(vec2(0.0, 0.0), vec2(0.1, 0.17))));
          d = min(d, min(SEG(vec2(-0.06, 0.17), vec2(0.1, 0.17)), SEG(vec2(0.1, 0.17), vec2(0.17, 0.0))));
          d = min(d, min(SEG(vec2(0.1, 0.17), vec2(0.08, 0.24)), SEG(vec2(0.04, 0.245), vec2(0.13, 0.235))));
          d = min(d, SEG(vec2(-0.11, 0.2), vec2(-0.03, 0.2)));
          // flecha por delante de la bici
          d = min(d, SEG(vec2(0.0, 0.38), vec2(0.0, 0.66)));
          d = min(d, min(SEG(vec2(0.0, 0.7), vec2(-0.11, 0.58)), SEG(vec2(0.0, 0.7), vec2(0.11, 0.58))));
          mark = max(mark, 1.0 - smoothstep(0.016, 0.026, d));
        }
      }
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.79, 0.76), mark * 0.72 * (0.45 + 0.55 * smoothstep(0.3, 0.6, n2 + 0.3 * n3)));
    }
    // tapas de registro en las losas: una redonda de fundición y otra cuadrada rellena, de vez en cuando
    {
      vec2 mq = vec2(gx + 0.62, mod(gz, 54.0) - 27.0);
      float mr = length(mq);
      float cov = 1.0 - smoothstep(0.3, 0.31, mr);
      float pat = 0.5 + 0.5 * sin(mr * 95.0) * step(0.05, mr) * step(mr, 0.25) + 0.3 * step(0.268, mr);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.08, 0.075) * (0.7 + 0.6 * pat), cov);
      gRv = mix(gRv, 0.55, cov);
      vec2 sq = abs(vec2(gx - 1.32, mod(gz + 19.0, 78.0) - 39.0));
      float box = step(max(sq.x, sq.y), 0.3);
      float frm = box * step(0.27, max(sq.x, sq.y));
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.8, box);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.2, 0.2), frm);
      // junta de dilatación cada 12 m
      float jn = 1.0 - smoothstep(0.008, 0.016, abs(mod(gz, 12.0) - 6.0));
      diffuseColor.rgb *= 1.0 - 0.55 * jn * step(gx, ${g(BIKE0)});
    }
    // arena que el viento sube de la playa, junto al murete
    float sd = (1.0 - smoothstep(${g(KERB_SEA1 + 0.1)}, ${g(KERB_SEA1 + 0.75)}, gx + 0.5 * (n2 - 0.5))) * smoothstep(0.42, 0.56, n3 + 0.2 * n2);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.52, 0.38), sd * 0.7 * (1.0 - gWet));`);

  // ── palmeras: dos hileras contrapeadas que no se repiten ──
  const palm = createPalmKit(ctx, atm, bend, { H: 10.2 });
  lit(palm.uni);
  const trunkMat = std(palm.trunkMat);
  const crownSh = palm.shadowMat(shadows);
  const NP = Math.ceil(700 / PALM_D) + 2;
  const NEAR_P = 7;
  const mkPalms = (geo, n) => {
    const tr = new THREE.InstancedMesh(geo.trunk, trunkMat, n * 2);
    const cr = new THREE.InstancedMesh(geo.crown, palm.crownMat, n * 2);
    for (const m of [tr, cr]) m.frustumCulled = false;
    return { tr, cr, n };
  };
  const pNear = mkPalms(palm.near, NEAR_P);
  const pFar = mkPalms(palm.far, NP - NEAR_P);
  const pm = new THREE.Matrix4();
  const pt = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3(1, 1, 1), e: new THREE.Euler() };
  // palmeras jóvenes en el parterre, dos entre cada par de grandes: la misma copa en pequeño sobre un tocón (solo cerca)
  const NYOUNG = 9;
  const yCr = new THREE.InstancedMesh(palm.far.crown, palm.crownMat, NYOUNG * 2);
  const yTr = new THREE.InstancedMesh(palm.far.trunk, trunkMat, NYOUNG * 2);
  for (const m of [yCr, yTr]) m.frustumCulled = false;
  const palmRow = makeRow(THREE, root, {
    D: PALM_D, n: NP, back: 1,
    layout(_b, row) {
      for (let i = 0; i < NP; i++) {
        const k = row.kOf(i);
        const set = i < NEAR_P ? pNear : pFar;
        const j = i < NEAR_P ? i : i - NEAR_P;
        for (let side = 0; side < 2; side++) {
          palmPose(k, side * 20 + 3, pt, side ? PALM_R : PALM_L, row.zOf(i) - side * PALM_D * 0.5);
          pt.q.setFromEuler(pt.e);
          pm.compose(pt.p, pt.q, pt.s);
          set.tr.setMatrixAt(j * 2 + side, pm); set.cr.setMatrixAt(j * 2 + side, pm);
          if (row.pits) { pt.q.identity(); pt.s.set(1, 1, 1); pm.compose(pt.p, pt.q, pt.s); row.pits.setMatrixAt(i * 2 + side, pm); }
        }
      }
      for (let i = 0; i < NYOUNG; i++) {
        const k = row.kOf(i);
        for (let j = 0; j < 2; j++) {
          const sc = 0.17 + 0.08 * hash(k, 71 + j);
          const yx = PALM_R - 0.08 + (hash(k, 73 + j) - 0.5) * 0.16;
          const yz = row.zOf(i) - PALM_D * 0.5 + (j ? -4.7 : 3.9) + (hash(k, 75 + j) - 0.5) * 0.9;
          pt.e.set((hash(k, 77 + j) - 0.5) * 0.1, hash(k, 79 + j) * Math.PI * 2, (hash(k, 81 + j) - 0.5) * 0.1);
          pt.q.setFromEuler(pt.e);
          // ni pegada a la señal del paso de cebra (s ≡ 79 mod 144) ni dentro del propio paso
          const ys = ((k * PALM_D - (yz - row.zOf(i)) - 76) % 144 + 144) % 144;
          const yk = ys < 10 ? 0 : sc;
          pt.p.set(yx, 0.3 - (palm.H - 0.25) * sc, yz); pt.s.set(yk, yk, yk);
          pm.compose(pt.p, pt.q, pt.s); yCr.setMatrixAt(i * 2 + j, pm);
          pt.q.identity(); pt.p.set(yx, -0.02, yz); pt.s.set(yk ? 0.72 : 0, yk ? 0.046 : 0, yk ? 0.72 : 0);
          pm.compose(pt.p, pt.q, pt.s); yTr.setMatrixAt(i * 2 + j, pm);
        }
      }
      yCr.instanceMatrix.needsUpdate = true; yTr.instanceMatrix.needsUpdate = true;
      for (const s of [pNear, pFar]) { s.tr.instanceMatrix.needsUpdate = true; s.cr.instanceMatrix.needsUpdate = true; }
      if (row.pits) row.pits.instanceMatrix.needsUpdate = true;
    },
  });
  for (const s of [pNear, pFar]) { palmRow.group.add(s.tr, s.cr); shadows.cast(s.tr); shadows.cast(s.cr, crownSh); }
  palmRow.group.add(yTr, yCr); shadows.cast(yCr, crownSh);

  // alcorques (uno por palmera) y bancos de listones mirando al mar, entre palmera y palmera
  const furn = std(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.0 }));
  const pits = new THREE.InstancedMesh(pitGeometry(THREE), furn, NP * 2);
  pits.frustumCulled = false;
  palmRow.group.add(pits);
  palmRow.pits = pits;
  const BENCH_D = PALM_D * 2;
  const nBench = Math.ceil(300 / BENCH_D) + 2;
  const benches = new THREE.InstancedMesh(benchGeometry(THREE), furn, nBench);
  setInstances(ctx, benches, nBench, (i, t) => { t.p.set(-2.3, 0, PALM_D * 1.5 - i * BENCH_D); });
  benches.frustumCulled = false;
  const benchGroup = new THREE.Group();
  benchGroup.add(benches);
  // papeleras: una junto a cada banco y otra en el parterre, a media distancia entre bancos
  const bins = new THREE.InstancedMesh(binGeometry(THREE), furn, nBench * 2);
  setInstances(ctx, bins, nBench * 2, (i, t) => { const j = Math.floor(i / 2); if (i % 2) t.p.set(3.62, 0, PALM_D * 0.5 - j * BENCH_D + 2.2); else t.p.set(-2.36, 0, PALM_D * 1.5 - j * BENCH_D - 1.75); });
  bins.frustumCulled = false;
  benchGroup.add(bins);
  shadows.cast(bins);
  root.add(benchGroup);
  shadows.cast(benches);

  // ── primera línea de edificios ──
  const city = createCity(ctx, atm, bend, { BX: WALK1, ahead: 760, std });
  lit(city.uni);
  city.uni.uLights.value = look.lights;

  // ── LABORATORIO: aquí entran la gente (people/crowd.js) y los coches (cars.js) ──
  const extras = [];
  try {
    const vidaMod = await import('./paseo/vida.js');
    const v = await vidaMod.createVida(ctx, { atm, bend, shadows, std, look, lit, runner, layout: { ROAD0, LANE, PARK0, ROAD1, WALK1, BIKE0, BIKE1, PALM_L, PALM_R, RAIL_X, SEA_X, BEACH_Y } });
    if (v) extras.push(v);
  } catch (e) { if (typeof console !== 'undefined') console.warn('paseo: sin gente ni coches todavía ·', e && e.message); }

  try {
    const beachMod = await import('./paseo/beach.js');
    extras.push(beachMod.createBeach(ctx, { bend, shadows, std, look, SEA_X, BEACH_Y, clipX: -5.9 }));
  } catch (e) { if (typeof console !== 'undefined') console.warn('paseo: sin playa vestida ·', e && e.message); }

  if (typeof window !== 'undefined' && window.PASEO) window.PASEO.dbg = { root, shadows, bend, runner };
  const inst = {
    director: (typeof window !== 'undefined' && window.PASEO && window.PASEO.cam) ? false : { scale: 0.9, maxDown: 0.15, orbit: true },
    resize(s) { runner.resize(s); },
    update(f) {
      const st = runner.update(f);
      const S = st.S;
      const head = bend.update(S);
      const time = st.rm ? 0 : f.time;
      atm.setHeading(head, time);
      scene.environmentRotation.y = head;
      const sd = atm.u.uSunDir.value;
      sun.position.copy(sd).multiplyScalar(100);
      shadows.update(sd, 1, 0);
      if (!(f.finale > 0)) ctx.rig.target.lookAt.x = bend.xAt(-55) * (100 / 55) * 0.55 + (look.lookX ?? 0);
      paving.offset.y = (S / PAVE_TILE) % 1;
      beach.offset.y = (S / 4) % 1;
      road.offset.y = (S / ROAD_TILE) % 1;
      walk.offset.y = (S / 2.4) % 1;
      groundU.uGround.value.x = S % 1440;
      postGroup.position.z = scrollZ(S, POST_D);
      bolGroup.position.z = scrollZ(S, BOL_D);
      lampGroup.position.z = scrollZ(S, LAMP_D);
      signGroup.position.z = scrollZ(S, SIGN_D);
      rowLamp.w = lampGroup.position.z + LZ;
      rowBol.w = bolGroup.position.z + 4;
      palmRow.update(S);
      benchGroup.position.z = scrollZ(S, BENCH_D);
      city.update(S);
      palm.uni.uTime.value = time;
      waterU.uSea.value.set(S % 14400, time % 3600, SEA_X, look.glint ?? 1);
      for (const x of extras) x.update(f, S, st);
      // LABORATORIO: cámara de inspección (window.PASEO.cam = { p: [x, y, z], at: [x, y, z], fov })
      const dbg = typeof window !== 'undefined' && window.PASEO && window.PASEO.cam;
      if (dbg) {
        const T = ctx.rig.target;
        T.position.set(dbg.p[0], dbg.p[1], dbg.p[2]); T.lookAt.set(dbg.at[0], dbg.at[1], dbg.at[2]);
        if (dbg.fov) T.fov = dbg.fov;
        T.shift.set(0, 0);
        ctx.rig.bobScale = 0;
        ctx.rig.snap();
      }
    },
    event(type, data) { runner.event(type, data); for (const x of extras) x.event?.(type, data); },
    get _debug() { return { ...runner.debug(), heading: bend.heading, look: look.name }; },
    dispose() { scene.environmentRotation.set(0, 0, 0); atm.dispose(); shadows.dispose(); for (const x of extras) x.dispose?.(); },
  };
  return inst;
}
