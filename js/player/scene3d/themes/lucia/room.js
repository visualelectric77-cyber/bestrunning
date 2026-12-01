// RITMUP · mundo «Lucía» · la SALA. Geometría estática con la luz horneada en Blender (tools/lucia-lab/bake.py) en dos
// grupos por vértice: R = luz blanca, G = luz de zona (se tiñe aquí con el color del tramo). Una sola llamada de dibujo.
// Vivo: el color de la zona, las marcas de la banda (pasan a la velocidad real), la sombra de contacto de cada pie y los
// reflejos de las hojas de luz en el suelo pulido (analíticos: sin mapas de reflexión ni pasadas extra).
const NBL = 16;      // hojas + pantallas laterales que se reflejan en el suelo

const VERT = /* glsl */ `
attribute vec4 aLit;                 // luz blanca, luz de zona, emisión, – (codificadas en raíz)
attribute float aMat;
uniform float uKLit, uKEnv;
varying vec3 vP, vW, vN, vLit;
varying float vMat;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vP = position; vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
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
uniform float uScroll, uBeltZ, uGate, uSpeedK, uBeat, uGateY;
uniform vec4 uBelt;                  // semiancho, y mínima, y máxima, –
varying vec3 vP, vW, vN, vLit;
varying float vMat;
ENV_CHUNK
void main() {
  int m = int(vMat + 0.5);
  vec3 light = (vec3(vLit.r * 0.55) + uZone * vLit.g) * 0.42;
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  float nv = clamp(dot(N, V), 0.0, 1.0);
  float fres = pow(1.0 - nv, 5.0);
  vec3 col;
  if (m == 0) {                                          // suelo pulido: casi negro, refleja las hojas de luz
    col = vec3(0.018, 0.019, 0.022) * light * 1.6;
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
        float sg = uBladeK[i].y + 0.022 * t;             // el reflejo se abre con la distancia (suelo satinado)
        float gx = exp(-d * d / (2.0 * sg * sg)) * min(1.0, uBladeK[i].y * 1.6 / sg);
        float gz = exp(-dz * dz / (2.0 * sg * sg * 9.0));
        refl += uZone * (uBladeK[i].x * gx * gz);
      }
    }
    float F = 0.045 + 0.955 * fres;
    col += refl * F * 0.075;
    float far = length(vP.xy - uCamS.xy);
    col *= exp(-far * far * 0.0009);
  } else if (m == 1 || m == 6) {                         // metal de la cinta y tarima
    vec3 R = reflect(-V, N);
    vec3 f0 = m == 6 ? vec3(0.05, 0.052, 0.058) : vec3(0.26, 0.27, 0.29);
    col = vec3(m == 6 ? 0.02 : 0.05) * light + envCol(R, m == 6 ? 0.16 : 0.3) * (f0 + (1.0 - f0) * fres) * (m == 6 ? 0.5 : 0.45);
  } else if (m == 2) {                                   // muros y pilares
    col = vec3(0.024, 0.025, 0.030) * light * 1.5;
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
    col = vec3(0.016) * light * 2.2 * tex * (1.0 - sh);
    float fy = fract((vP.y - uScroll) / 0.47);
    float fw = fwidth(vP.y) / 0.47;
    float dash = (1.0 - smoothstep(0.014, 0.014 + fw, abs(fy - 0.5))) * (1.0 - smoothstep(0.075, 0.085, abs(vP.x)));
    float side = (1.0 - smoothstep(0.004, 0.008, abs(abs(vP.x) - (uBelt.x - 0.035))));
    col += uZone * (dash * (0.55 + 0.5 * uGate) + side * 0.10) * inY * (1.0 - sh * 0.8) * uSpeedK;
    col += envCol(reflect(-V, N), 0.5) * (0.02 + 0.5 * fres) * 0.12 * (1.0 - sh);
  } else if (m == 4) {                                   // luz de zona (hojas, filos, pantallas)
    col = uZone * min(vLit.b, 26.0) * 0.095 * (1.0 + 0.16 * uBeat + 1.5 * exp(-(vP.y - uGateY) * (vP.y - uGateY) / 12.0));
    if (vP.z < 0.02 && abs(vP.x) > 0.9) {                // líneas del suelo: trazos que pasan a la velocidad de la cinta
      float d = fract((vP.y - uScroll * 1.0) / 1.88);
      col *= 0.35 + 2.2 * smoothstep(0.0, 0.08, d) * (1.0 - smoothstep(0.30, 0.42, d)) * uSpeedK;
    }
  } else {                                               // cajas de luz blancas
    col = vec3(vLit.b * 0.08);
  }
  gl_FragColor = vec4(col, 1.0);
  OUTPUT_CHUNK
}`;

export async function createRoom(ctx, { base, stage, envU, zone, BELT_Z, ENV }) {
  const { THREE } = ctx;
  const [meta, buf, envTex] = await Promise.all([
    fetch(base + 'meta.json').then((r) => { if (!r.ok) throw new Error('meta.json'); return r.json(); }),
    fetch(base + 'room.bin').then((r) => { if (!r.ok) throw new Error('room.bin'); return r.arrayBuffer(); }),
    new Promise((res, rej) => new THREE.TextureLoader().load(base + 'env.png', (t) => {
      t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; res(t);
    }, undefined, () => rej(new Error('env.png')))),
  ]);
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

  envU.uEnv.value = envTex; envU.uEnvOn.value = 1; envU.uEnvGain.value = meta.kEnv;
  const blades = [], bladeK = [];
  for (const b of meta.blades) { blades.push(new THREE.Vector4(b[0], b[1], b[2], b[3])); bladeK.push(new THREE.Vector2(14, 0.015)); }
  for (const p of meta.panels) { blades.push(new THREE.Vector4(p[0], p[1], p[2], p[3])); bladeK.push(new THREE.Vector2(20, 0.25)); }
  while (blades.length < NBL) { blades.push(new THREE.Vector4(0, -999, 0, 0)); bladeK.push(new THREE.Vector2(0, 1)); }
  const bl = meta.belt;
  const U = {
    ...envU,
    uKLit: { value: meta.kLit }, uKEnv: { value: meta.kEnv }, uCamS: { value: new THREE.Vector3() },
    uBlade: { value: blades.slice(0, NBL) }, uBladeK: { value: bladeK.slice(0, NBL) },
    uFoot: { value: [new THREE.Vector4(0, 0, 1, 0), new THREE.Vector4(0, 0, 1, 0)] },
    uScroll: { value: 0 }, uBeltZ: { value: bl.z }, uGate: { value: 0 }, uSpeedK: { value: 1 }, uBeat: { value: 0 }, uGateY: { value: -99 },
    uBelt: { value: new THREE.Vector4(bl.w / 2, bl.yc - bl.l / 2, bl.yc + bl.l / 2, 0) },
  };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: U, vertexShader: VERT, fragmentShader: FRAG.replace('ENV_CHUNK', ENV).replace('OUTPUT_CHUNK', ctx.shaders.OUTPUT),
  }));
  mesh.frustumCulled = false;
  stage.add(mesh);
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
  const HU = { uZone: envU.uZone, uK: { value: 0.05 }, uGateY: U.uGateY };
  const haze = new THREE.Mesh(hg, new THREE.ShaderMaterial({
    uniforms: HU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; varying float vY; void main() { vUv = uv; vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uZone; uniform float uK, uGateY; varying vec2 vUv; varying float vY;
      void main() { float x = vUv.x * 2.0 - 1.0; float g = exp(-x * x * 7.0) * smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
        float sweep = 1.0 + 1.2 * exp(-(vY - uGateY) * (vY - uGateY) / 12.0);
        gl_FragColor = vec4(uZone * g * uK * sweep, 1.0); ${ctx.shaders.OUTPUT} }`,
  }));
  haze.frustumCulled = false; haze.renderOrder = 5; stage.add(haze);
  const inv = new THREE.Matrix4();
  let scroll = 0;
  return {
    update(f, s) {
      stage.updateMatrixWorld();
      inv.copy(stage.matrixWorld).invert();
      U.uCamS.value.copy(ctx.camera.position).applyMatrix4(inv);
      scroll = (scroll + (s.v / 3.6) * f.dt) % 47;          // 47 = 100 × el paso de las marcas
      U.uScroll.value = scroll;
      for (let i = 0; i < 2; i++) U.uFoot.value[i].set(s.feet[i][0] + s.actor.position.x, s.feet[i][1] + s.actor.position.y, s.feet[i][2], 0);
      U.uGate.value = s.gateFlash;
      U.uBeat.value = f.reducedMotion ? 0 : f.beat;
      U.uGateY.value = s.gateFlash > 0.01 ? (1 - s.gateFlash) * 30 - 3 : -99;
      HU.uK.value = 0.05 * (1 + 0.15 * U.uBeat.value);
      U.uSpeedK.value = Math.min(1, 0.35 + s.v / 6);
    },
    dispose() { envTex.dispose(); },
  };
}
