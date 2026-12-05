// RITMUP · mundo «Lucía» · la SALA. Geometría estática con la luz horneada en Blender (tools/lucia-lab/bake.py) en dos
// grupos por vértice: R = luz blanca, G = luz de zona (se tiñe aquí con el color del tramo). Una sola llamada de dibujo.
// Vivo: el color de la zona, las marcas de la banda (pasan a la velocidad real), la sombra de contacto de cada pie y los
// reflejos de las hojas de luz en el suelo pulido (analíticos: sin mapas de reflexión ni pasadas extra).
const NBL = 17;      // hojas + pantallas laterales que se reflejan en el suelo
const NSEG = 6;      // segmentos del cuerpo que dan sombra bajo la luz principal

const VERT = /* glsl */ `
attribute vec4 aLit;                 // luz blanca, luz de zona, emisión, – (codificadas en raíz)
attribute float aMat;
uniform float uKLit, uKEnv;
uniform vec2 uTilt;                  // CUESTA (v29): seno y coseno del ángulo de la cinta; gira sobre su eje trasero
varying vec3 vP, vW, vN, vLit;
varying float vMat;
void main() {
  vec3 p = position, n = normal;
  // la cinta (bastidor, banda, barras y consola: todo lo que está por encima de su base) sube por delante; la base y la
  // tarima se quedan en el suelo. vP sigue en reposo: las marcas de la banda y las sombras de los pies no se enteran.
  if (uTilt.x != 0.0 && position.z > 0.055 && abs(position.x) < 0.75 && (aMat == 1.0 || aMat == 3.0 || aMat == 6.0)) {
    vec2 d = position.yz - vec2(1.25, 0.10);
    p.yz = vec2(1.25, 0.10) + vec2(d.x * uTilt.y + d.y * uTilt.x, -d.x * uTilt.x + d.y * uTilt.y);
    n.yz = vec2(normal.y * uTilt.y + normal.z * uTilt.x, -normal.y * uTilt.x + normal.z * uTilt.y);
  }
  vec4 w = modelMatrix * vec4(p, 1.0);
  vP = position; vW = w.xyz; vN = normalize(mat3(modelMatrix) * n);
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
uniform vec3 uZoneA, uNext;          // color del tramo y del que viene
uniform float uFront, uFrontW;       // hasta dónde ha llegado el color nuevo (y de la sala; viene del fondo) y lo ancho del paso
uniform float uBurst, uTick;         // estallido del cambio de tramo (1 → 0) y pulso de cada número de la cuenta atrás
uniform float uDim;                  // 1 = sala encendida; < 1 = en reposo (antes de empezar y en pausa)
uniform float uScroll, uBeltZ, uGate, uSpeedK, uBeat, uGateY, uHot, uChase;   // uHot: cuánto aprieta el tramo (0..1); uChase: ola de luz con la música
uniform vec4 uBelt;                  // semiancho, y mínima, y máxima, –
varying vec3 vP, vW, vN, vLit;
varying float vMat;
ENV_CHUNK
// LUZ DE CINE: la principal cae sobre la cinta y el suelo de alrededor (un charco de luz que se apaga con la distancia)
// y el cuerpo de Lucía le hace SOMBRA: seis segmentos (piernas, tronco, cabeza) proyectados sobre cada superficie
// en la dirección de la luz, más duros junto al pie y más blandos cuanto más alto está lo que da la sombra.
uniform vec3 uSegA[NSEG]; uniform vec3 uSegB[NSEG]; uniform float uSegR[NSEG];
uniform vec4 uShBox;                 // dónde puede caer la sombra (centro x, y · radio²): fuera no se calcula
uniform vec3 uKeyRoom;               // la dirección de la luz principal en los ejes de la sala (Z arriba)
float keyShadow(vec3 P) {
  vec2 q = P.xy - uShBox.xy; if (dot(q, q) > uShBox.z) return 1.0;
  float lit = 1.0;
  for (int i = 0; i < NSEG; i++) {
    vec3 a = uSegA[i], b = uSegB[i];
    float ha = max(a.z - P.z, 0.0), hb = max(b.z - P.z, 0.0);
    vec2 sa = a.xy - uKeyRoom.xy * (ha / uKeyRoom.z), sb = b.xy - uKeyRoom.xy * (hb / uKeyRoom.z);
    vec2 pa = P.xy - sa, ba = sb - sa;
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
    float d = length(pa - ba * h), hh = mix(ha, hb, h);
    float soft = 0.012 + 0.11 * hh, r = uSegR[i];
    lit *= 1.0 - (1.0 - smoothstep(r - soft, r + soft, d)) * (0.92 / (1.0 + 1.1 * hh));
  }
  return lit;
}
vec3 zoneAt(float y) { return mix(uZoneA, uNext, smoothstep(uFront - uFrontW, uFront + uFrontW, y)); }
void main() {
  int m = int(vMat + 0.5);
  vec3 zc = zoneAt(vP.y);
  vec3 light = (vec3(vLit.r * 0.55) + zc * vLit.g) * 0.42 * (1.0 + 1.6 * uBurst) * uDim;
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  float nv = clamp(dot(N, V), 0.0, 1.0);
  float fres = pow(1.0 - nv, 5.0);
  vec3 keyL = vec3(0.0);
  if (uCine > 0.001 && m != 4 && m != 5) {
    vec2 pd = (vP.xy - vec2(0.05, 0.15)) / vec2(2.1, 2.7);
    float pool = exp(-dot(pd, pd)) * uCine;
    if (pool > 0.004) keyL = uKeyCol * pool * max(dot(N, uKeyDir), 0.0) * keyShadow(vP);
  }
  vec3 col;
  if (m == 0) {                                          // suelo pulido: casi negro, refleja las hojas de luz
    col = vec3(0.018, 0.019, 0.022) * (light * 1.6 + keyL * 1.1);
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
        float ch = fract(b.y * 0.045 + uChase) - 0.5;
        refl += mix(zoneAt(b.y), vec3(1.0), 0.6 * uBurst) * (uBladeK[i].x * gx * gz) * (1.0 + uBeat * (0.16 + 0.5 * uHot) + 0.8 * uHot * exp(-ch * ch / 0.012) + 2.4 * uBurst + 0.5 * uTick);
      }
    }
    float F = 0.045 + 0.955 * fres;
    col += refl * F * 0.075 * uDim;
    float far = length(vP.xy - uCamS.xy);
    col *= exp(-far * far * 0.0009);
  } else if (m == 1 || m == 6) {                         // metal de la cinta y tarima
    vec3 R = reflect(-V, N);
    vec3 f0 = m == 6 ? vec3(0.05, 0.052, 0.058) : vec3(0.26, 0.27, 0.29);
    col = vec3(m == 6 ? 0.02 : 0.05) * (light + keyL * (m == 6 ? 0.6 : 1.3)) + envCol(R, m == 6 ? 0.16 : 0.3) * (f0 + (1.0 - f0) * fres) * (m == 6 ? 0.5 : 0.45);
    col += keyL * (f0 + (1.0 - f0) * fres) * pow(max(dot(N, normalize(uKeyDir + V)), 0.0), 26.0) * (m == 6 ? 0.18 : 0.40);
  } else if (m == 2) {                                   // muros y pilares
    col = vec3(0.024, 0.025, 0.030) * (light * 1.5 + keyL * 2.0);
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
    col = vec3(0.016) * (light * 2.2 * (1.0 - sh) + keyL * 5.0 * (1.0 - 0.5 * sh)) * tex;
    float fy = fract((vP.y - uScroll) / 0.47);
    float fw = fwidth(vP.y) / 0.47;
    float dash = (1.0 - smoothstep(0.014, 0.014 + fw, abs(fy - 0.5))) * (1.0 - smoothstep(0.075, 0.085, abs(vP.x)));
    float side = (1.0 - smoothstep(0.004, 0.008, abs(abs(vP.x) - (uBelt.x - 0.035))));
    col += zc * (dash * (0.55 + 0.5 * uGate) + side * 0.10) * inY * (1.0 - sh * 0.8) * uSpeedK;
    col += envCol(reflect(-V, N), 0.5) * (0.02 + 0.5 * fres) * 0.12 * (1.0 - sh);
  } else if (m == 4) {                                   // luz de zona (hojas, filos, pantallas)
    // con la música: todas laten con el bombo y, en los tramos fuertes, una ola de luz viene del fondo hacia ti
    float ch = fract(vP.y * 0.045 + uChase) - 0.5;
    float em = min(vLit.b, 26.0) * 0.095;
    col = zc * em * (1.0 + uBeat * (0.16 + 0.5 * uHot) + 0.8 * uHot * exp(-ch * ch / 0.012) + 0.7 * uTick + 1.5 * exp(-(vP.y - uGateY) * (vP.y - uGateY) / 12.0));
    // el frente del color nuevo brilla un poco más mientras pasa por cada luz; y en el cambio, todas al blanco un instante
    float edge = 1.0 - abs(smoothstep(uFront - uFrontW, uFront + uFrontW, vP.y) * 2.0 - 1.0);
    col += uNext * em * 0.9 * edge + mix(zc, vec3(1.0), 0.7) * em * 3.2 * uBurst;
    col *= uDim;
    if (vP.z < 0.02 && abs(vP.x) > 0.9) {                // líneas del suelo: trazos que pasan a la velocidad de la cinta
      float d = fract((vP.y - uScroll * 1.0) / 1.88);
      col *= 0.35 + 2.2 * smoothstep(0.0, 0.08, d) * (1.0 - smoothstep(0.30, 0.42, d)) * uSpeedK;
    }
  } else {                                               // cajas de luz blancas
    if (dot(N, V) * dot(N, vec3(0.0, 1.1, 0.0) - vW) < 0.0) discard;      // v28: solo se ven desde el lado de Lucía (en los planos generales de la entrada y el final, su reverso era un rectángulo gris delante de ella)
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
  blades.push(new THREE.Vector4(0, 26, 0.2, 3.8)); bladeK.push(new THREE.Vector2(0, 0.45));      // v27: el contraluz del fondo, reflejado en el suelo (se enciende con uStage)
  const iGate = blades.length - 1;
  while (blades.length < NBL) { blades.push(new THREE.Vector4(0, -999, 0, 0)); bladeK.push(new THREE.Vector2(0, 1)); }
  const bl = meta.belt;
  const U = {
    ...envU,
    uKLit: { value: meta.kLit }, uKEnv: { value: meta.kEnv }, uTilt: { value: new THREE.Vector2(0, 1) }, uCamS: { value: new THREE.Vector3() },
    uBlade: { value: blades.slice(0, NBL) }, uBladeK: { value: bladeK.slice(0, NBL) },
    uFoot: { value: [new THREE.Vector4(0, 0, 1, 0), new THREE.Vector4(0, 0, 1, 0)] },
    uScroll: { value: 0 }, uBeltZ: { value: bl.z }, uGate: { value: 0 }, uSpeedK: { value: 1 }, uBeat: { value: 0 }, uGateY: { value: -99 }, uHot: { value: 0 }, uChase: { value: 0 },
    uZoneA: { value: new THREE.Color(1, 1, 1) }, uNext: { value: new THREE.Color(1, 1, 1) }, uFront: { value: 99 }, uFrontW: { value: 3 }, uBurst: { value: 0 }, uTick: { value: 0 }, uDim: { value: 1 },
    uBelt: { value: new THREE.Vector4(bl.w / 2, bl.yc - bl.l / 2, bl.yc + bl.l / 2, 0) },
    uSegA: { value: Array.from({ length: NSEG }, () => new THREE.Vector3(0, -99, 9)) }, uSegB: { value: Array.from({ length: NSEG }, () => new THREE.Vector3(0, -99, 9)) },
    uSegR: { value: new Float32Array(NSEG) }, uKeyRoom: { value: new THREE.Vector3(0, 0, 1) }, uShBox: { value: new THREE.Vector4(0, 0, 0, 0) },
  };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: U, vertexShader: VERT, fragmentShader: FRAG.replace(/NSEG/g, String(NSEG)).replace('ENV_CHUNK', ENV).replace('OUTPUT_CHUNK', ctx.shaders.OUTPUT),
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
  const HU = { uZoneA: U.uZoneA, uNext: U.uNext, uFront: U.uFront, uFrontW: U.uFrontW, uK: { value: 0.05 }, uGateY: U.uGateY };
  const haze = new THREE.Mesh(hg, new THREE.ShaderMaterial({
    uniforms: HU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; varying float vY; void main() { vUv = uv; vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uZoneA, uNext; uniform float uK, uGateY, uFront, uFrontW; varying vec2 vUv; varying float vY;
      void main() { float x = vUv.x * 2.0 - 1.0; float g = exp(-x * x * 7.0) * smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
        float sweep = 1.0 + 1.2 * exp(-(vY - uGateY) * (vY - uGateY) / 12.0);
        vec3 zc = mix(uZoneA, uNext, smoothstep(uFront - uFrontW, uFront + uFrontW, vY));
        gl_FragColor = vec4(zc * g * uK * sweep, 1.0); ${ctx.shaders.OUTPUT} }`,
  }));
  haze.frustumCulled = false; haze.renderOrder = 5; stage.add(haze);
  // ── v27 · CONTRALUZ (boceto, 5 dic 2026: «no se nota apenas nada, no me deja wow»). Una luz grande al fondo del pasillo,
  // detrás de Lucía: lo que se ve de ella es el halo en la niebla alrededor de su silueta y los haces que salen por los
  // lados (ella los tapa: van detrás), su reflejo en el suelo y el polvo del aire, que pasa a la velocidad de la cinta.
  // Sin objetos nuevos en la sala: solo luz. __LUCIA_STAGE = 0 lo apaga.
  const SU = { uZoneA: U.uZoneA, uK: { value: 0 }, uT: { value: 0 }, uBeat: U.uBeat, uBurst: U.uBurst, uHot: U.uHot, uDim: U.uDim, uDrift: { value: 0 }, uPx: { value: 1 }, uSc: { value: 1 }, uCy: { value: 1.62 } };
  const qg = new THREE.BufferGeometry();
  qg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-7, 0, -0.4, 7, 0, -0.4, 7, 0, 6.4, -7, 0, 6.4]), 3)); qg.setIndex([0, 1, 2, 0, 2, 3]);
  const back = new THREE.Mesh(qg, new THREE.ShaderMaterial({
    uniforms: SU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vQ; void main() { vQ = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `precision highp float; uniform vec3 uZoneA; uniform float uK, uT, uBeat, uBurst, uHot, uDim, uSc, uCy; varying vec2 vQ;
      float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
      float n1(float x, float per) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h1(mod(i, per)), h1(mod(i + 1.0, per)), f); }
      void main() {
        vec2 d = (vQ - vec2(0.0, uCy)) / uSc;                  // uSc: el plano se acerca con la cámara de lado; el halo se ve igual de grande. uCy: altura de su centro
        float r = length(d * vec2(1.0, 1.15)), u = atan(d.y, d.x) / 6.2831853 + 0.5;
        float halo = exp(-r * r / 0.80) * 0.42 + exp(-r / 1.5) * 0.07;
        // haces: pocos, de anchos distintos, que giran muy despacio unos sobre otros; se apagan hacia arriba (ahí va el marcador)
        float rays = n1(u * 11.0 + uT * 0.035, 11.0) * n1(u * 29.0 - uT * 0.05, 29.0) * (0.55 + 0.45 * n1(u * 67.0 + uT * 0.02, 67.0));
        rays = pow(rays, 1.9) * 3.6 * exp(-r / 1.7) * smoothstep(0.10, 0.80, r);
        float top = 1.0 - 0.75 * smoothstep(2.3, 3.6, d.y + 1.62), low = smoothstep(0.0, 0.9 * uSc, vQ.y);
        vec3 col = (mix(uZoneA, vec3(1.0), 0.40) * halo + mix(uZoneA, vec3(1.0), 0.16) * rays * (0.85 + 0.5 * uHot)) * top * low;
        gl_FragColor = vec4(col * uK * uDim * (1.0 + 0.10 * uBeat + 0.55 * uBurst), 1.0); ${ctx.shaders.OUTPUT} }`,
  }));
  back.frustumCulled = false; back.renderOrder = 4; stage.add(back);
  // (Por defecto, modo 'ambos': el HALO radial va detrás de ella en todos los planos y estos haces horizontales se suman solo
  //  cuando el tramo aprieta —uHot—: en un sprint de perfil, la luz le pasa por los lados. __LUCIA_SIDEMODE = 'halo' | 'haces' para comparar.)
  // DE PERFIL (Nacho, 5 dic: «de perfil los halos no me gustan, quiero algo más espectacular, del mismo estilo que de frente»).
  // La misma luz del fondo del pasillo, vista de lado: no es un halo, son HACES casi horizontales que vienen de detrás de ella
  // (la fuente queda fuera de cuadro, a su espalda) y cruzan la imagen; más vivos hacia la luz. Dos planos a lo largo del pasillo:
  // uno DETRÁS de Lucía (ella lo tapa: queda recortada, y su cuerpo deja una estela de sombra por delante) y otro DELANTE, más
  // tenue y más blando (aire entre la cámara y ella: profundidad). Se colocan al lado contrario de la cámara cada fotograma.
  const SIDE = (front) => {
    const gq = new THREE.BufferGeometry();
    gq.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -9, -0.3, 0, 16, -0.3, 0, 16, 5.4, 0, -9, 5.4]), 3)); gq.setIndex([0, 1, 2, 0, 2, 3]);
    const su = { ...SU, uK: { value: 0 }, uFr: { value: front ? 1 : 0 }, uBody: { value: new THREE.Vector3(0.05, 0.16, 1.80) } };
    const m = new THREE.Mesh(gq, new THREE.ShaderMaterial({
      uniforms: su, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vQ; void main() { vQ = position.yz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `precision highp float; uniform vec3 uZoneA, uBody; uniform float uK, uT, uBeat, uBurst, uHot, uDim, uFr; varying vec2 vQ;
        float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
        float n1(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h1(i), h1(i + 1.0), f); }
        void main() {
          vec2 src = vec2(26.0, 1.45);                                   // la luz, al fondo del pasillo
          float dx = src.x - vQ.x, a = (vQ.y - src.y) / dx;              // pendiente del rayo que pasa por aquí
          float env = exp(-a * a / 0.0078), fog = exp(-a * a / 0.0125) * (1.0 - uFr);
          float rays = n1(a * 95.0 + uT * 0.07) * n1(a * 240.0 - uT * 0.10 + 3.0) * (0.55 + 0.45 * n1(a * 560.0 + uT * 0.04));
          rays = pow(rays, mix(1.7, 1.2, uFr)) * mix(4.2, 1.5, uFr);
          rays *= 0.62 + 0.38 * n1(vQ.x * 0.8 - uT * 0.5 + a * 300.0);     // el aire no es parejo: cada haz respira a lo largo
          // a lo largo: más luz hacia la fuente; por delante de ella se va apagando
          float along = smoothstep(-8.0, -0.5, vQ.x) * mix(0.40, 1.15, smoothstep(-2.2, 2.6, vQ.x));
          // su sombra en el aire: una estela oscura por delante del cuerpo, que se cierra con la distancia
          float zb = vQ.y + (src.y - vQ.y) * clamp((uBody.x - vQ.x) / dx, 0.0, 1.0);
          float ahead = smoothstep(0.10, -0.55, vQ.x - uBody.x);
          float band = smoothstep(uBody.y - 0.10, uBody.y + 0.25, zb) * (1.0 - smoothstep(uBody.z - 0.22, uBody.z + 0.10, zb));
          float shade = 1.0 - (1.0 - uFr) * 0.88 * ahead * band * exp(-(uBody.x - vQ.x) / 4.5);
          float low = smoothstep(0.22, 1.15, vQ.y);
          vec3 col = (mix(uZoneA, vec3(1.0), 0.30) * fog * 0.10 + mix(uZoneA, vec3(1.0), 0.18) * rays * env) * along * shade * low;
          gl_FragColor = vec4(col * uK * uDim * mix(1.0, 0.20, uFr) * (1.0 + 0.10 * uBeat + 0.5 * uBurst), 1.0); ${ctx.shaders.OUTPUT} }`,
    }));
    m.frustumCulled = false; m.renderOrder = front ? 7 : 4; stage.add(m); return { m, su };
  };
  const sideB = SIDE(false), sideF = SIDE(true);
  // polvo en el aire: motas que solo se ven donde les da la luz; el mundo pasa hacia atrás, y ellas con él
  const ND = 520, dp = new Float32Array(ND * 3), ds = new Float32Array(ND);
  { let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < ND; i++) { dp[i * 3] = (rnd() * 2 - 1) * 2.6; dp[i * 3 + 1] = rnd() * 16; dp[i * 3 + 2] = 0.25 + rnd() * 3.0; ds[i] = rnd(); } }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3)); dg.setAttribute('aS', new THREE.BufferAttribute(ds, 1));
  const dust = new THREE.Points(dg, new THREE.ShaderMaterial({
    uniforms: SU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float aS; uniform float uDrift, uT, uPx; varying float vA;
      void main() { vec3 p = position; p.y = mod(p.y + uDrift * (0.6 + 0.8 * aS), 16.0) - 3.2;
        p.x += 0.12 * sin(uT * 0.31 + aS * 40.0); p.z += 0.10 * sin(uT * 0.23 + aS * 91.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        float lit = exp(-(p.x * p.x + (p.z - 1.7) * (p.z - 1.7) * 0.6) / 2.2);                       // más vivas cerca del eje de la luz
        vA = lit * (0.35 + 0.65 * aS) * smoothstep(-3.2, -1.6, p.y) * smoothstep(12.8, 9.0, p.y) * smoothstep(0.5, 1.6, -mv.z);
        gl_PointSize = uPx * (1.2 + 2.6 * aS) / max(-mv.z, 0.6); }`,
    fragmentShader: `precision highp float; uniform vec3 uZoneA; uniform float uK, uDim; varying float vA;
      void main() { vec2 c = gl_PointCoord - 0.5; float a = exp(-dot(c, c) * 14.0) * vA; if (a < 0.004) discard;
        gl_FragColor = vec4(mix(uZoneA, vec3(1.0), 0.55) * a * 0.55 * uK * uDim, 1.0); ${ctx.shaders.OUTPUT} }`,
  }));
  dust.frustumCulled = false; dust.renderOrder = 6; stage.add(dust);
  let hot = 0, chase = 0;
  const inv = new THREE.Matrix4();
  let scroll = 0;
  return {
    update(f, s) {
      stage.updateMatrixWorld();
      inv.copy(stage.matrixWorld).invert();
      U.uCamS.value.copy(ctx.camera.position).applyMatrix4(inv);
      scroll = (scroll + (s.v / 3.6) * f.dt) % 47;          // 47 = 100 × el paso de las marcas
      { // contraluz: de frente se ve entero; con la cámara de lado el halo (un plano) se apaga y queda la luz sobre ella
        const st = Math.min(1, Math.max(0, globalThis.__LUCIA_STAGE ?? 1)), cs = U.uCamS.value;
        // el halo va SIEMPRE detrás de ella visto desde la cámara (como relumbraría un director cada plano): un plano que
        // gira con la cámara alrededor de Lucía; de frente queda lejos (5,15 m) y de lado se acerca (1,35 m: antes de las hojas)
        const bx = s.actor.position.x, byy = s.actor.position.y, ddx = bx - cs.x, ddy = byy - cs.y, dc = Math.max(0.5, Math.hypot(ddx, ddy)), ux = ddx / dc, uy = ddy / dc;
        const lt = Math.min(1, Math.max(0, (Math.abs(ux) - 0.25) / 0.55));
        // v28: … y también en ALTURA. El centro del halo va en la línea que sale de la cámara y pasa por su pecho (1,52 m):
        // con la cámara alta (planos generales, grúa) el halo de antes se quedaba arriba, «en la pared, no detrás de ella».
        // Desde arriba la línea baja hacia el suelo: el plano se acerca lo justo para que el centro no se hunda, y con la
        // cámara casi cenital (el halo sería un plano visto de canto) se apaga.
        const slope = (1.52 - cs.z) / dc, D = Math.max(0.8, Math.min(5.15 + (1.35 - 5.15) * lt * lt * (3 - 2 * lt), slope < -0.01 ? 0.57 / -slope : 99));
        SU.uCy.value = 1.52 + slope * D; const steep = 1 - Math.min(1, Math.max(0, (-slope - 0.45) / 0.35));
        back.position.set(bx + ux * D, byy + uy * D, 0); back.rotation.z = Math.atan2(-ux, uy); SU.uSc.value = 0.443 * (dc + D) / dc;
        const mode = globalThis.__LUCIA_SIDEMODE || 'ambos', fr = mode === 'haces' ? Math.min(1, Math.max(0, (uy - 0.80) / 0.14)) : 1;
        envU.uStage.value = st; SU.uK.value = st * fr * steep * (1 - 0.45 * lt * Math.min(1, U.uHot.value * 1.3)); back.visible = SU.uK.value > 0.002; dust.visible = st > 0.002;
        const lat = Math.abs(cs.x) / Math.max(0.5, Math.hypot(cs.x, cs.y)), sd = (mode === 'halo' ? 0 : mode === 'ambos' ? 0.08 + 0.50 * Math.min(1, U.uHot.value * 1.3) : 1) * st * Math.min(1, Math.max(0, (lat - 0.50) / 0.30)), sg = cs.x >= 0 ? 1 : -1;
        sideB.su.uK.value = sd; sideF.su.uK.value = sd; sideB.m.visible = sideF.m.visible = sd > 0.002;
        sideB.m.position.x = -1.40 * sg; sideF.m.position.x = Math.min(1.05, Math.abs(cs.x) * 0.45) * sg;
        const by = s.actor.position.y; sideB.su.uBody.value.x = by; sideF.su.uBody.value.x = by;
        SU.uT.value += f.dt; SU.uDrift.value = (SU.uDrift.value + (0.05 + (s.v / 3.6) * 0.55) * f.dt) % 1600;
        SU.uPx.value = ctx.renderer ? ctx.renderer.getDrawingBufferSize(new THREE.Vector2()).y * 0.012 : 12;
        U.uBladeK.value[iGate].x = 20 * st;
      }
      U.uScroll.value = scroll;
      for (let i = 0; i < 2; i++) U.uFoot.value[i].set(s.feet[i][0] + s.actor.position.x, s.feet[i][1] + s.actor.position.y, s.feet[i][2], 0);
      // sombra del cuerpo bajo la luz principal: sus segmentos y la dirección de la luz, en los ejes de la sala
      if (s.body?.segments && U.uCine.value > 0.001) {
        const sg = s.body.segments();
        for (let i = 0; i < NSEG && i < sg.length; i++) { U.uSegA.value[i].copy(sg[i].pa).applyMatrix4(inv); U.uSegB.value[i].copy(sg[i].pb).applyMatrix4(inv); U.uSegR.value[i] = sg[i].r; }
        const K = U.uKeyRoom.value.copy(U.uKeyDir.value).transformDirection(inv), hl = 1.9 / Math.max(0.2, K.z);      // lo que alarga la sombra de la cabeza sobre el suelo
        U.uShBox.value.set(s.actor.position.x - K.x * hl * 0.5, s.actor.position.y - K.y * hl * 0.5, (hl * 0.5 + 0.55) ** 2, 0);
      }
      U.uGate.value = s.gateFlash;
      U.uBeat.value = f.reducedMotion ? 0 : f.beat;
      U.uGateY.value = s.gateFlash > 0.01 ? (1 - s.gateFlash) * 30 - 3 : -99;
      U.uSpeedK.value = Math.min(1, 0.35 + s.v / 6);
      // música y tramo: cuánto aprieta (por zona), el bombo y la ola (una pasada cada dos tiempos)
      const hz = f.zone === 'sprint' ? 1 : f.zone === 'fast' ? 0.75 : f.zone === 'run' ? 0.3 : 0;
      hot += (((f.reducedMotion || f.status !== 'running') ? 0 : hz) - hot) * (1 - Math.exp(-f.dt * 1.2));
      const party = s.party || 0;                           // final de la clase: la ola de luz a tope aunque el motor ya haya parado
      chase = (chase + f.dt * (Math.max(90, Math.min(190, f.bpm || 120)) / 120)) % 1;
      U.uHot.value = Math.max(hot, party); U.uChase.value = chase;
      const dim = s.dim ?? 1; U.uDim.value = dim;
      HU.uK.value = 0.05 * dim * (1 + U.uBeat.value * (0.15 + 0.35 * Math.max(hot, party)));
      // el tramo que viene: su color entra por el fondo y avanza hacia ti luz a luz; en el cambio, el estallido
      U.uZoneA.value.copy(s.colNow); U.uNext.value.copy(s.colNext); U.uFront.value = s.front; U.uFrontW.value = s.frontW;
      U.uBurst.value = s.burst; U.uTick.value = s.tick; { const a = (s.slope || 0) * Math.PI / 180; U.uTilt.value.set(Math.sin(a), Math.cos(a)); }
      HU.uK.value *= 1 + 5 * s.burst + 0.6 * s.tick;
    },
    dispose() { envTex.dispose(); },
  };
}
