// COPIA GENERADA por tools/costa-lab/herramientas/a-la-app.sh: no editar aquí; se trabaja en tools/costa-lab/ y se vuelve a pasar el guion.
// RITMUP · costa-lab · EL AIRE de la hora dorada. Un solo modelo de cielo (GLSL, sin fotos) que comparten la cúpula, el
// mar (lo que refleja), la luz de entorno (PMREM) y la bruma: el aire lejano toma el color del cielo en esa dirección y
// se espesa hacia el sol (contraluz). El sol es un disco de verdad en el cielo; las nubes altas y la sierra del fondo
// van pintadas en la propia cúpula (sin geometría ni llamadas de dibujo).
import { tileNoise } from './geo.js';

export const ATMOS_GLSL = /* glsl */ `
uniform vec3 uSunDir;              // hacia el sol, en tu marco (gira con las curvas)
uniform vec3 uSunCol;              // color del resplandor
uniform vec3 uZen, uHorA, uHorS;   // cénit · horizonte lejos del sol · horizonte bajo el sol
uniform vec3 uGnd;                 // lo que devuelve el suelo (para la luz de entorno)
uniform vec4 uAtm;                 // x resplandor, y densidad de la bruma, z refuerzo hacia el sol, w caída con la altura
vec3 atmSky(vec3 d) {
  float y = clamp(d.y, 0.0, 1.0);
  float h = exp(-y * uAtm.w);
  float az = 0.5 + 0.5 * dot(normalize(d.xz + vec2(1e-5)), normalize(uSunDir.xz));
  vec3 c = mix(uZen, mix(uHorA, uHorS, az * az * az), h);
  float mu = max(dot(normalize(vec3(d.x, y, d.z)), uSunDir), 0.0);
  float m2 = mu * mu; float m4 = m2 * m2; float m16 = m4 * m4 * m4 * m4;
  c += uSunCol * uAtm.x * (0.2 * m4 * mu + 0.85 * m16 * m16 * m16);
  return c;
}
vec3 atmHaze(vec3 d) { return atmSky(normalize(vec3(d.x, 0.03, d.z))); }
float atmFog(float dist, vec3 d) {
  float mu = max(dot(d, uSunDir), 0.0);
  float x = dist * uAtm.y * (1.0 + uAtm.z * mu * mu * mu);
  return 1.0 - exp(-x * x);
}
`;

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;
const ENV_VERT = /* glsl */ `
varying vec3 vDir;
void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SKY_FRAG = /* glsl */ `
uniform sampler2D uNoise;
uniform vec4 uCloud;               // x cobertura (umbral), y opacidad, z rumbo (rad), w tiempo
uniform vec3 uCloudLit, uCloudDark;
uniform vec4 uCum;                 // cúmulos: x cobertura (umbral), y opacidad, z tamaño, w cuánto se agolpan hacia el horizonte
uniform vec3 uCumLit, uCumDark;
uniform vec3 uRidge;               // x altura de la sierra (rad), y cuánto se funde con la bruma, z -
uniform float uDisk;
varying vec3 vDir;
${ATMOS_GLSL}
float cumDens(vec2 p) {
  float a = texture2D(uNoise, p * 0.045 + vec2(uCloud.w * 0.0007, 0.0)).r;
  float b = texture2D(uNoise, p * 0.151 + vec2(0.31, uCloud.w * 0.0004)).g;
  float c = texture2D(uNoise, p * 0.49 + 0.73).r;
  return (a * 0.58 + b * 0.29 + c * 0.13 - 0.5) * 2.6 + 0.5;
}
void main() {
  vec3 d = normalize(vDir);
  vec3 c = atmSky(d);
#ifdef ATM_ENV
  c = mix(c, uGnd, smoothstep(0.0, -0.25, d.y));
#else
  // en el mundo (no en tu marco): las nubes y la sierra se quedan en su sitio cuando el paseo gira
  float ch = cos(uCloud.z), sh = sin(uCloud.z);
  vec3 dw = vec3(d.x * ch - d.z * sh, d.y, d.z * ch + d.x * sh);
  float mu = max(dot(d, uSunDir), 0.0);
  if (d.y > 0.0) {
    // nubes altas, deshilachadas: tres escalas de ruido sobre un plano, estiradas a lo largo de la costa
    vec2 cp = dw.xz / (dw.y + 0.09);
    cp = vec2(cp.x + cp.y * 0.35, cp.y);
    float n = texture2D(uNoise, cp * vec2(0.115, 0.04) + vec2(uCloud.w * 0.0011, 0.0)).r * 0.55
      + texture2D(uNoise, cp * vec2(0.37, 0.125) + 0.37).g * 0.3
      + texture2D(uNoise, cp * vec2(1.15, 0.44) + 0.71).r * 0.15;
    n = clamp((n - 0.5) * 2.7 + 0.5, 0.0, 1.0);
    float cov = smoothstep(uCloud.x, uCloud.x + 0.2, n) * smoothstep(0.01, 0.1, d.y);
    // iluminadas desde abajo por el sol que sale: doradas hacia él, malva al otro lado
    float lit = clamp(0.18 + 1.1 * mu * mu + 1.6 * (n - uCloud.x - 0.08), 0.0, 1.0);
    c = mix(c, mix(uCloudDark, uCloudLit, lit) + uSunCol * uAtm.x * 0.5 * pow(mu, 12.0), cov * uCloud.y);
  }
  if (d.y > 0.0 && uCum.y > 0.0) {
    // cúmulos con volumen: masas grandes, más prietas hacia el horizonte; la cara que mira al sol se enciende (salmón),
    // la otra se queda en sombra fría, y el borde contra el sol brilla
    vec2 cq = dw.xz / (dw.y + 0.16) * uCum.z;
    float n = cumDens(cq);
    float bank = uCum.w * exp(-d.y * 5.0);
    float dens = smoothstep(uCum.x - bank, uCum.x - bank + 0.17, n) * smoothstep(0.015, 0.09, d.y);
    vec2 sdir = normalize(vec2(uSunDir.x * ch - uSunDir.z * sh, uSunDir.z * ch + uSunDir.x * sh) + vec2(1e-4));
    float n2 = cumDens(cq + sdir * 0.55);
    float lit = clamp((n - n2) * 3.2 + 0.42, 0.0, 1.0);
    float core = smoothstep(uCum.x - bank + 0.1, uCum.x - bank + 0.5, n);
    vec3 cc = mix(uCumDark, uCumLit, lit * (1.0 - 0.45 * core));
    cc += uSunCol * uAtm.x * (1.6 * pow(mu, 9.0) * (1.0 - core) + 0.25 * mu * mu);
    cc = mix(cc, atmSky(vec3(d.x, 0.02, d.z)), 0.75 * exp(-d.y * 11.0));
    c = mix(c, cc, dens * uCum.y);
  }
  // el sol
  float sd = dot(d, uSunDir);
  c += uSunCol * uDisk * smoothstep(0.99986, 0.99996, sd);
  // la sierra del fondo (lado de tierra) y el cabo que muere en el mar por delante: dos siluetas en la bruma
  float azw = atan(dw.x, -dw.z);
  float el = asin(clamp(d.y, -1.0, 1.0));
  float land = smoothstep(-0.36, 0.1, azw) * (1.0 - smoothstep(2.5, 3.1, azw));
  float r1 = texture2D(uNoise, vec2(azw * 0.21 + 0.13, 0.31)).r * 0.62 + texture2D(uNoise, vec2(azw * 0.83, 0.77)).g * 0.28 + texture2D(uNoise, vec2(azw * 3.1, 0.53)).r * 0.1;
  float r2 = texture2D(uNoise, vec2(azw * 0.33 + 0.61, 0.09)).g * 0.6 + texture2D(uNoise, vec2(azw * 1.27, 0.41)).r * 0.3 + texture2D(uNoise, vec2(azw * 4.3, 0.87)).g * 0.1;
  float h1 = land * uRidge.x * (0.2 + 1.5 * max(r1 - 0.28, 0.0));
  float h2 = smoothstep(-0.2, 0.3, azw) * (1.0 - smoothstep(2.3, 3.0, azw)) * uRidge.x * (0.06 + 1.0 * max(r2 - 0.3, 0.0));
  vec3 hz = atmHaze(d);
  float aa = fwidth(el) * 1.2;
  c = mix(c, mix(hz * vec3(0.5, 0.56, 0.7), hz, uRidge.y), 1.0 - smoothstep(h1 - aa, h1 + aa, el));
  c = mix(c, mix(hz * vec3(0.3, 0.34, 0.44), hz, uRidge.y * 0.72), 1.0 - smoothstep(h2 - aa, h2 + aa, el));
#endif
  gl_FragColor = vec4(c, 1.0);
}`;

const AIR_FOG = /* glsl */ `
#ifdef USE_FOG
  {
    vec3 avd = inverseTransformDirection(-normalize(vViewPosition), viewMatrix);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, atmHaze(avd), atmFog(vFogDepth, avd));
  }
#endif`;

/** GLSL para sombreadores propios: color final con la bruma (worldPos ya curvado, en el espacio de la vista real). */
export const AIR_FN = /* glsl */ `
vec3 airMix(vec3 col, vec3 worldPos) {
  vec3 v = worldPos - cameraPosition;
  float dist = length(v);
  v /= max(dist, 1e-4);
  return mix(col, atmHaze(v), atmFog(dist, v));
}
`;

const DEG = Math.PI / 180;

/**
 * @param {object} ctx
 * @param {object} look  { sunAz, sunEl (°), sunCol, zen, horA, horS, gnd, glow, haze, hazeSun, fall, disk, cloud: { cov, op, lit, dark }, ridge }
 */
export function createAtmos(ctx, look) {
  const { THREE, scene, renderer } = ctx;
  const col = (a) => new THREE.Color().setRGB(a[0], a[1], a[2]);
  const u = {
    uSunDir: { value: new THREE.Vector3(0, 0.1, -1) },
    uSunCol: { value: col(look.sunCol) },
    uZen: { value: col(look.zen) }, uHorA: { value: col(look.horA) }, uHorS: { value: col(look.horS) },
    uGnd: { value: col(look.gnd) },
    uAtm: { value: new THREE.Vector4(look.glow, look.haze, look.hazeSun, look.fall) },
  };
  const noise = tileNoise(ctx, 256, 4421);
  const domeU = {
    ...u,
    uNoise: { value: noise },
    uCloud: { value: new THREE.Vector4(look.cloud.cov, look.cloud.op, 0, 0) },
    uCloudLit: { value: col(look.cloud.lit) }, uCloudDark: { value: col(look.cloud.dark) },
    uRidge: { value: new THREE.Vector3(look.ridge ?? 0.07, look.ridgeHaze ?? 0.45, 0) },
    uDisk: { value: look.disk },
    uCum: { value: new THREE.Vector4(look.cum?.cov ?? 0.6, look.cum?.op ?? 0, look.cum?.size ?? 1, look.cum?.bank ?? 0.12) },
    uCumLit: { value: col(look.cum?.lit ?? [1, 1, 1]) }, uCumDark: { value: col(look.cum?.dark ?? [0.3, 0.3, 0.3]) },
  };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1000, 48, 24),
    new THREE.ShaderMaterial({ uniforms: domeU, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, depthWrite: false, side: THREE.BackSide }),
  );
  dome.frustumCulled = false;
  dome.renderOrder = -100;
  dome.name = 'sky';

  // luz de entorno: el mismo cielo (sin disco: el sol lo pone la luz direccional) y el rebote cálido del suelo
  const envScene = new THREE.Scene();
  const envMesh = new THREE.Mesh(
    new THREE.SphereGeometry(5, 32, 16),
    new THREE.ShaderMaterial({ uniforms: domeU, vertexShader: ENV_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, defines: { ATM_ENV: 1 } }),
  );
  envScene.add(envMesh);
  let envRT = null;
  const sunAz = look.sunAz * DEG;
  const atm = {
    u, dome, domeU, noise, look,
    /** Dirección del sol en tu marco (rumbo del paseo en rad) y nubes/sierra en su sitio. */
    setHeading(head, time = 0) {
      const el = Math.max(look.sunEl, 1.2) * DEG;
      const az = sunAz - head;
      u.uSunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
      domeU.uCloud.value.z = head;
      domeU.uCloud.value.w = time;
    },
    /** (Re)genera la luz de entorno con el sol al frente del mundo (rumbo 0); luego se gira con scene.environmentRotation. */
    bakeEnv() {
      atm.setHeading(0, 0);
      const pm = new THREE.PMREMGenerator(renderer);
      const prev = envRT;
      envRT = pm.fromScene(envScene, 0, 0.1, 20);
      pm.dispose();
      scene.environment = envRT.texture;
      prev?.dispose();
    },
    /** Parchea un material de three (Standard…): la bruma del color del cielo en esa dirección. LLAMAR antes de bend.apply. */
    air(mat, extra = null) {
      const prevC = mat.onBeforeCompile;
      const prevKey = mat.customProgramCacheKey;
      mat.onBeforeCompile = (sh, r) => {
        prevC?.call(mat, sh, r);
        Object.assign(sh.uniforms, u);
        if (extra) extra(sh);
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', `#include <common>\n${ATMOS_GLSL}`)
          .replace('#include <fog_fragment>', AIR_FOG);
      };
      mat.customProgramCacheKey = () => `${prevKey ? prevKey.call(mat) : ''}|air${extra ? extra.key || 'x' : ''}`;
      return mat;
    },
    dispose() { envRT?.dispose(); envMesh.geometry.dispose(); envMesh.material.dispose(); noise.dispose(); },
  };
  atm.bakeEnv();
  return atm;
}
