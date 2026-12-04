// COPIA GENERADA por tools/costa-lab/herramientas/a-la-app.sh: no editar aquí; se trabaja en tools/costa-lab/ y se vuelve a pasar el guion.
// RITMUP · costa-lab · SOMBRAS LARGAS del sol bajo, sin mapas de sombras. El suelo es plano: la sombra de un objeto es
// el propio objeto aplastado contra el suelo en la dirección del sol. Cada malla que da sombra tiene una gemela (misma
// geometría y mismas instancias) en una escena aparte con un material que la aplasta; esa escena se pinta desde TU
// cámara en una máscara a media resolución (blanco = sol, negro = sombra) justo antes de pintar el mundo, y los
// materiales del suelo la leen por píxel (gl_FragCoord): donde hay sombra, se quedan sin la luz directa del sol y solo
// con la del cielo (azulada): el contraste cálido/frío de la hora dorada. Coste: una pasada con muy pocos triángulos y
// casi sin píxeles, y 4 lecturas de textura en el suelo.

/** GLSL (vértice): aplasta la posición de mundo (espacio del camino, sin curvar) contra el suelo hacia donde no da el sol. */
export const FLATTEN_GLSL = /* glsl */ `
uniform vec4 uShSun;     // xyz hacia el sol (en tu marco), w cota del suelo
vec3 shFlatten(vec3 w) {
  float tn = bendTurn(w.z);
  float c = cos(tn), s = sin(tn);
  vec3 L = vec3(uShSun.x * c + uShSun.z * s, uShSun.y, -uShSun.x * s + uShSun.z * c);
  float h = max(w.y - uShSun.w, 0.0);
  w -= L * (h / max(L.y, 0.02));
  w.y = uShSun.w;
  return w;
}
`;

export function createShadows(ctx, bend, { scale = 0.5 } = {}) {
  const { THREE, root, renderer } = ctx;
  const shScene = new THREE.Scene();
  shScene.background = new THREE.Color(1, 1, 1);
  shScene.matrixWorldAutoUpdate = false;
  const rt = new THREE.WebGLRenderTarget(16, 16, { depthBuffer: false, stencilBuffer: false, type: THREE.UnsignedByteType, format: THREE.RGBAFormat });
  rt.texture.minFilter = THREE.LinearFilter; rt.texture.magFilter = THREE.LinearFilter; rt.texture.generateMipmaps = false;
  const u = {
    uShMask: { value: rt.texture },
    uShInv: { value: new THREE.Vector4(1, 1, 1, 1) },   // xy 1/tamaño del destino (px) · z cuánta sombra (0..1) · w -
  };
  const shU = { uShSun: { value: new THREE.Vector4(0, 0.1, -1, 0) }, ...bend.u };
  const plain = new THREE.ShaderMaterial({
    uniforms: shU,
    vertexShader: /* glsl */ `
${bend.glsl}
${FLATTEN_GLSL}
void main() {
  vec4 p = vec4(position, 1.0);
  #ifdef USE_INSTANCING
  p = instanceMatrix * p;
  #endif
  vec3 w = shFlatten((modelMatrix * p).xyz);
  w.x += bendX(w.z);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`,
    // canal rojo = sombra sobre el paseo; canal verde = sombra sobre la arena (paseo/beach.js). Se multiplican.
    fragmentShader: 'void main() { gl_FragColor = vec4(0.0, 1.0, 1.0, 1.0); }',
    depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
  });
  const twins = [];
  const size = new THREE.Vector2();
  let busy = false;

  // se engancha al primer objeto que se pinta: en ese momento la cámara ya es la del fotograma
  const hook = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)),
    new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false }));
  hook.frustumCulled = false;
  hook.renderOrder = -1000;
  hook.onBeforeRender = (r, _s, camera) => {
    if (busy) return;
    busy = true;
    const cur = r.getRenderTarget();
    if (cur) size.set(cur.width, cur.height); else r.getDrawingBufferSize(size);
    const w = Math.max(8, Math.round(size.x * scale));
    const h = Math.max(8, Math.round(size.y * scale));
    if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
    u.uShInv.value.x = 1 / size.x; u.uShInv.value.y = 1 / size.y;
    for (const t of twins) { t.twin.matrixWorld.copy(t.src.matrixWorld); t.twin.visible = t.src.visible; if (t.src.isInstancedMesh) t.twin.count = t.src.count; }
    const xr = r.xr.enabled;
    r.xr.enabled = false;
    r.setRenderTarget(rt);
    r.render(shScene, camera);
    r.setRenderTarget(cur);
    r.xr.enabled = xr;
    busy = false;
  };
  root.add(hook);

  const sh = {
    u, shU, scene: shScene, plain,
    /**
     * Esta malla da sombra. Sin material: el aplastado sencillo (mallas normales o instanciadas). Con material propio
     * (palmeras con recorte, gente con esqueleto): debe hacer su misma cadena de vértices y acabar con shFlatten.
     */
    cast(src, material = plain) {
      let twin;
      if (src.isInstancedMesh) {
        twin = new THREE.InstancedMesh(src.geometry, material, src.instanceMatrix.count);
        twin.instanceMatrix = src.instanceMatrix;
        twin.count = src.count;
      } else twin = new THREE.Mesh(src.geometry, material);
      twin.frustumCulled = false;
      twin.matrixAutoUpdate = false;
      twin.matrixWorldAutoUpdate = false;
      shScene.add(twin);
      twins.push({ src, twin });
      return twin;
    },
    /** Cada fotograma: dirección del sol en tu marco y fuerza de la sombra. */
    update(sunDir, strength = 1, groundY = 0) {
      shU.uShSun.value.set(sunDir.x, sunDir.y, sunDir.z, groundY);
      u.uShInv.value.z = strength;
    },
    dispose() { rt.dispose(); plain.dispose(); },
  };
  return sh;
}

/** GLSL (fragmento del suelo): cuánto sol llega a este píxel (1 = todo). */
export const SHADOW_READ = /* glsl */ `
uniform sampler2D uShMask;
uniform vec4 uShInv;
float shSunVis() {
  vec2 su = gl_FragCoord.xy * uShInv.xy;
  vec2 o = uShInv.xy * 1.7;
  float m = 0.25 * (texture2D(uShMask, su + vec2(o.x, o.y * 0.4)).r + texture2D(uShMask, su + vec2(-o.x, -o.y * 0.4)).r
    + texture2D(uShMask, su + vec2(-o.x * 0.4, o.y)).r + texture2D(uShMask, su + vec2(o.x * 0.4, -o.y)).r);
  return mix(1.0, m, uShInv.z);
}
// lo mismo para la arena de la playa (canal verde)
float shSunVisB() {
  vec2 su = gl_FragCoord.xy * uShInv.xy;
  vec2 o = uShInv.xy * 1.7;
  float m = 0.25 * (texture2D(uShMask, su + vec2(o.x, o.y * 0.4)).g + texture2D(uShMask, su + vec2(-o.x, -o.y * 0.4)).g
    + texture2D(uShMask, su + vec2(-o.x * 0.4, o.y)).g + texture2D(uShMask, su + vec2(o.x * 0.4, -o.y)).g);
  return mix(1.0, m, uShInv.z);
}
`;
