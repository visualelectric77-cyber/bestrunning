// COPIA GENERADA por tools/costa-lab/herramientas/a-la-app.sh: no editar aquí; se trabaja en tools/costa-lab/ y se vuelve a pasar el guion.
// RITMUP · costa-lab · la GENTE del paseo: paseantes y corredores dibujados a montones.
//
// Sin dependencias (recibe THREE). Lee lo que cuece bake.py (out/people/): dos cuerpos (m, f) con dos niveles de
// detalle, peinados elegibles, y una textura de POSES del esqueleto (22 huesos; por pose y hueso, cuaternión + traslación
// con la inversa de reposo ya multiplicada). La animación se hace en el sombreador de vértices: una llamada de dibujo por
// cuerpo y nivel (instanciado), y el filtro LINEAR de la textura interpola entre poses.
//
// La ROPA no son modelos: el sombreador decide por píxel, con la posición de reposo de cada punto del cuerpo, qué es
// camiseta, pantalón, calcetín o zapatilla, con los largos y colores de CADA instancia, y engorda la malla donde la tela
// va suelta.
//
//   const people = await loadPeople(THREE, '../out/people/');
//   const crowd = createCrowd(THREE, people, { max: 64 });
//   scene.add(...crowd.meshes);
//   crowd.setInstance(0, { body: 'f', lod: 0, x: 1, z: 6, heading: Math.PI, clip: 'jog', speed: 2.8, ...makeOutfit(7, 'f', 'runner') });
//   crowd.update(dt);                                 // cada fotograma, después de colocar a la gente
//
// Clips: walk (paseo) · brisk (paso vivo) · jog · run · idle · talk · talk2 · sit · sit2 · sit3 · lean · phone · stretch.
// Los que andan tienen su velocidad natural
// (crowd.speedOf(body, clip, scale) = zancada / duración): mueve a la persona a esa velocidad ±10 % y pásala en `speed`.
// Manera de moverse por instancia (opcional): swing (braceo ×), lean (grados adelante), bounce (rebote ×), asym (−0,3…0,3).
// Mezcla de dos clips (opcional): clip2 + mix (0…1; 0 = solo `clip`) + phase2 (la fase del segundo; update() la avanza sola).
// Mirada (opcional): look (radianes, + a su izquierda) y nod (radianes, + hacia abajo), repartidos entre cuello y cabeza.
//
// Ganchos (opts): worldGLSL  → texto que define  vec3 crowdWorld(vec3 w)          (vértices; posición de mundo ya con la instancia)
//                 airGLSL    → texto que define  vec3 crowdAir(vec3 col, vec3 worldPos)   (fragmento; color final lineal)
//                 uniforms   → uniformes extra (los declaras tú en tu texto GLSL)
//                 shadow     → misma cadena de vértices, el fragmento escribe negro; con `share: otraMultitud` usa sus
//                              mismas geometrías y atributos de instancia (no hay que colocar a nadie dos veces)
//                 shadowLod  → nivel mínimo de la MALLA con la que se dibuja (2 = todas con L2); las instancias, las mismas.
//                              Pensado para la multitud de sombras: `{ shadow: true, share: crowd, shadowLod: 2 }`
// Niveles: `lod` 0 (< 6 m) · 1 (hasta 45 m) · 2 (más lejos y sombras). `crowd.meshes` = un grupo por cuerpo y nivel (6).

const STRIDE = 24;                       // bytes por vértice en people.bin
const IFLOATS = 36;                      // números por instancia (9 × vec4)
const CAP_P = '2.6';                      // exponente del superelipsoide de la gorra (el mismo que en bake.py)
const WAIST = -0.115;                    // cinturilla del pantalón, en la coordenada de pierna (0 cadera · 1 tobillo)

/** Carga people.json + people.bin + las texturas. baseUrl = carpeta (acabada en / o no). */
export async function loadPeople(THREE, baseUrl) {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const head = await (await fetch(`${base}people.json`)).json();
  const buf = await (await fetch(`${base}${head.bin || 'people.bin'}`)).arrayBuffer();
  const loader = new THREE.TextureLoader();
  const tex = (file) => new Promise((res, rej) => loader.load(`${base}${file}`, (t) => {
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; res(t);
  }, undefined, () => rej(new Error(`people: no carga ${file}`))));
  const eye = await tex(head.eye);
  const bodies = {};
  for (const key of Object.keys(head.bodies)) {
    const b = head.bodies[key];
    const lods = b.lods.map((l) => {
      const n = l.vCount, dv = new DataView(buf, l.vOff, n * STRIDE);
      const pos = new Int16Array(n * 3), meta = new Uint8Array(n * 4), nrm = new Int8Array(n * 2), uv = new Uint16Array(n * 2), bone = new Uint8Array(n * 4), wgt = new Uint8Array(n * 4);
      for (let i = 0, o = 0; i < n; i++, o += STRIDE) {
        pos[i * 3] = dv.getInt16(o, true); pos[i * 3 + 1] = dv.getInt16(o + 2, true); pos[i * 3 + 2] = dv.getInt16(o + 4, true);
        meta[i * 4] = dv.getUint8(o + 6); meta[i * 4 + 1] = dv.getUint8(o + 7); meta[i * 4 + 2] = dv.getUint8(o + 10); meta[i * 4 + 3] = dv.getUint8(o + 11);
        nrm[i * 2] = dv.getInt8(o + 8); nrm[i * 2 + 1] = dv.getInt8(o + 9);
        uv[i * 2] = dv.getUint16(o + 12, true); uv[i * 2 + 1] = dv.getUint16(o + 14, true);
        for (let k = 0; k < 4; k++) { bone[i * 4 + k] = dv.getUint8(o + 16 + k); wgt[i * 4 + k] = dv.getUint8(o + 20 + k); }
      }
      const attrs = {
        position: new THREE.BufferAttribute(pos, 3, true),       // normalizada a la caja: ×extent + center
        aMeta: new THREE.BufferAttribute(meta, 4, false),        // parte · selector (peinado) · oclusión · mechón
        aNrm: new THREE.BufferAttribute(nrm, 2, true),           // normal octaédrica
        uv: new THREE.BufferAttribute(uv, 2, true),
        aBone: new THREE.BufferAttribute(bone, 4, false),
        aWgt: new THREE.BufferAttribute(wgt, 4, true),
      };
      const index = new THREE.BufferAttribute(new Uint16Array(buf.slice(l.iOff, l.iOff + l.iCount * 2)), 1);
      return { attrs, index, vertices: n, triangles: l.iCount / 3 };
    });
    const p = b.pose, data = new Uint16Array(buf.slice(p.off, p.off + p.width * p.height * 8));
    const pose = new THREE.DataTexture(data, p.width, p.height, THREE.RGBAFormat, THREE.HalfFloatType);
    pose.minFilter = pose.magFilter = THREE.LinearFilter; pose.wrapS = pose.wrapT = THREE.ClampToEdgeWrapping; pose.generateMipmaps = false; pose.flipY = false;
    pose.needsUpdate = true;
    bodies[key] = { key, lods, pose, poseSize: [p.width, p.height], skin: await tex(b.skin), clips: b.clips, hair: b.hair, beard: b.beard, center: b.center, extent: b.extent,
      height: b.height, landmarks: b.landmarks, eyeUV: b.eyeUV, tris: b.tris, skinMean: b.skinMean, cap: b.cap, face: b.face };
  }
  return { head, bodies, eye, bones: head.bones };
}

// ───────────────────────────── GLSL ─────────────────────────────
// Campos de la ropa: funciones de la posición de REPOSO (metros; x = izquierda del personaje, y = arriba, z = delante;
// el cuerpo está en T: brazos en cruz a lo largo de x, piernas verticales). Se evalúan por píxel (bordes limpios, sin
// dientes) y también en el vértice (para dar volumen a la tela).
const FIELDS = /* glsl */`
uniform vec4 uLmA;   // altura de la cadera · del tobillo · de la base del cuello · x del hombro
uniform vec4 uLmB;   // eje del brazo: altura · z   ·   x de la muñeca · z del cuello
uniform vec4 uLmC;   // radio del cuello · z del tobillo · radio del hombro (sisa) · altura total
uniform vec4 uLmD;   // pecho: altura · semiancho · semifondo · z del eje del tronco
uniform vec4 uLmE;   // radio del brazo · de la muñeca · del muslo · z del eje de la pierna
uniform vec4 uLmF;   // x del eje de la pierna · radio del antebrazo · del gemelo · del tobillo
float ss(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }   // como smoothstep, pero vale con a > b
float fLeg(vec3 p) { return (uLmA.x - p.y) / (uLmA.x - uLmA.y); }                   // 0 cadera · 1 tobillo (negativo hacia arriba)
float fArm(vec3 p) {                                                                // 0 hombro · 1 muñeca; en el tronco, negativo (sisa en cono)
  float ax = abs(p.x) - uLmA.w, r = length(vec2(p.y - uLmB.x, p.z - uLmB.y));
  return (ax - 1.2 * max(0.0, r - uLmC.z)) / (uLmB.z - uLmA.w);
}
float fCol(vec3 p, float c) {                                                       // escote (m): > 0 dentro de la prenda. c = cuánto se abre
  float plane = (uLmA.z - 0.010 - 0.30 * (p.z - uLmB.w)) - p.y - 2.2 * c;           // por delante: plano que baja hacia el esternón
  float cyl = length(vec2(p.x, (p.z - uLmB.w) * 0.9)) - (uLmC.x + 0.010) - c;       // por los lados y detrás: aro pegado al cuello
  return max(plane, min(cyl, uLmA.z + 0.045 - p.y));                                // cuello y cara, fuera
}
float fShoe(vec3 p) {                                                               // cuello de la zapatilla (m): < 0 dentro
  return p.y - (uLmA.y + 0.012 + 0.026 * ss(0.0, 0.07, abs(p.z - uLmC.y - 0.012)));
}
// distancias (m) al borde de cada prenda: > 0 dentro. st = manga · bajo del pantalón · bajo de la camiseta · escote
vec3 topEdges(vec3 p, vec4 st) { return vec3((st.x - fArm(p)) * (uLmB.z - uLmA.w), fCol(p, st.w), (st.z - fLeg(p)) * (uLmA.x - uLmA.y)); }
vec2 botEdges(vec3 p, vec4 st) { float l = fLeg(p), k = uLmA.x - uLmA.y; return vec2((l - (${WAIST.toFixed(3)})) * k, (st.y - l) * k); }
`;

// La tela con volumen (vértices): la camiseta CUELGA recta desde el pecho, las mangas y las perneras son tubos alrededor
// del brazo y de la pierna. Nunca mete la tela dentro del cuerpo (solo la saca). loose = holgura 0..1 (camiseta, pantalón).
const DRESS = /* glsl */`
vec3 dress(vec3 p, inout vec3 n, vec4 st, vec2 loose, out vec2 full) {
  vec3 q = p; float l = fLeg(p), a = fArm(p); full = vec2(0.0);
  vec2 be = botEdges(p, st);
  float gB = ss(-0.004, 0.04, be.x), inB = ss(-0.024, -0.005, be.y) * gB;
  if (gB > 0.0 && be.y > -0.07) {
    float sx = p.x >= 0.0 ? 1.0 : -1.0;
    vec2 ax = vec2(sx * uLmF.x, uLmE.w), d = p.xz - ax; float r = length(d) + 1e-5;
    float R0 = uLmE.z * 1.01 + 0.020 * loose.y;                                    // en el muslo
    float Rh = mix(uLmF.w + 0.004, uLmF.z * 1.12, loose.y);                         // bajo de un pantalón largo: de pitillo a recto
    float R = mix(R0, Rh, ss(0.40, 1.0, l));
    float inner = ss(0.35, -0.55, d.x * sx / r);                            // por dentro (cara a la otra pierna) va pegado al muslo
    R = mix(R, min(R, r + 0.005), inner);
    float leg = ss(0.02, 0.15, l);                                          // por encima de la entrepierna no hay tubo: sigue al cuerpo
    float rn = mix(r + 0.002 + 0.007 * loose.y, max(r + 0.002, R), leg * clamp(loose.y * 1.5, 0.0, 1.0));
    full.y = (rn - r) * gB;                                                 // lo que vuela la tela aquí (sin contar el bajo)
    rn = mix(r, rn, inB);
    vec2 t = ax + d / r * rn; if (t.x * sx < 0.004) t.x = sx * 0.004;
    q.xz = t;
    n = normalize(mix(n, vec3(d.x / r, 0.0, d.y / r), 0.6 * ss(0.004, 0.02, rn - r)));
  }
  vec3 te = topEdges(p, st);
  float gT = ss(-0.002, 0.035, te.y), inT = ss(-0.024, -0.005, min(te.x, te.z)) * gT;
  if (gT > 0.0 && min(te.x, te.z) > -0.07) {
    float sl = ss(-0.07, 0.10, a);                                          // 0 tronco · 1 manga
    vec2 d = vec2(q.x, q.z - uLmD.w); float r = length(d) + 1e-5; vec2 u = d / r;
    float re = 1.0 / length(u / vec2(uLmD.y, uLmD.z));                              // la elipse del pecho en esa dirección
    float hang = ss(uLmD.x + 0.04, uLmD.x - 0.12, p.y) * loose.x;
    re *= (0.97 + 0.07 * loose.x) * mix(1.0, 0.87, ss(uLmD.x - 0.06, uLmD.x - 0.36, p.y));   // cae del pecho y se recoge hacia el bajo (sin barriga)
    float rn = max(r + 0.0025 + 0.006 * loose.x, mix(r, re, hang));
    vec3 qt = vec3(u.x * rn, q.y, uLmD.w + u.y * rn);
    vec3 nt = normalize(mix(n, normalize(vec3(u.x / (uLmD.y * uLmD.y), 0.0, u.y / (uLmD.z * uLmD.z))), 0.75 * ss(0.004, 0.03, rn - r)));
    vec2 d2 = vec2(p.y - uLmB.x, p.z - uLmB.y); float r2 = length(d2) + 1e-5;
    float Rs = mix(uLmE.x + 0.003 + 0.016 * loose.x, mix(uLmE.y + 0.004, uLmF.y * 0.92, loose.x), ss(0.40, 1.0, a));
    float r2n = max(r2 + 0.002, mix(r2, Rs, 0.25 + 0.75 * loose.x));
    vec3 qs = vec3(p.x, uLmB.x + d2.x / r2 * r2n, uLmB.y + d2.y / r2 * r2n);
    vec3 qf = mix(qt, qs, sl); full.x = length(qf - q) * gT;
    q = mix(q, qf, inT); n = normalize(mix(n, mix(nt, n, sl), inT));
  }
  float shoe = 1.0 - ss(-0.004, 0.008, fShoe(p));
  q = mix(q, p, shoe); full *= 1.0 - shoe;
  return q;
}`;

const VERT = (o) => /* glsl */`
attribute vec4 aMeta; attribute vec2 aNrm; attribute vec4 aBone; attribute vec4 aWgt;
attribute vec4 iA, iB, iC, iD, iE, iF, iG, iH, iI;
uniform sampler2D uPose; uniform vec2 uPoseSize; uniform vec3 uCenter, uExtent;
uniform vec3 uSunDir; uniform float uPplTime, uLod;
uniform vec3 uCapC, uCapV, uCapN, uCapR;            // gorra: centro, eje hacia delante, normal del plano del borde, radios
${FIELDS}
${DRESS}
varying vec3 vWorld; varying vec3 vNrm; varying vec3 vRest; varying vec4 vUvF; varying vec4 vMeta;
flat varying vec3 vSkin; flat varying vec3 vHair; flat varying vec3 vTop; flat varying vec3 vBot; flat varying vec3 vShoe; flat varying vec3 vAcc;
flat varying vec4 vStA; flat varying vec4 vStB; flat varying vec4 vFx;
${o.uniformsGLSL || ''}
${o.worldGLSL || 'vec3 crowdWorld(vec3 w) { return w; }'}
vec3 unpackCol(float f) {                         // 0xBBGGRR en un número → lineal
  float b = floor(f / 65536.0), g = floor((f - b * 65536.0) / 256.0), r = f - b * 65536.0 - g * 256.0;
  vec3 c = vec3(r, g, b) / 255.0; return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878);            // ≈ sRGB → lineal
}
vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  // ── sub-mallas elegibles: el peinado (y la barba) que no lleva esta instancia se queda en un punto fuera de pantalla
  // flags = barba + 2·reloj + 4·gafas (0–3) + 16·gorra + 32·móvil + 64·auriculares
  float sel = aMeta.y, hairSel = iD.z, flags = iD.w;
  bool beard = mod(flags, 2.0) > 0.5, cap = mod(floor(flags / 16.0), 2.0) > 0.5;
  if (sel > 0.5) {
    bool show;
    if (sel < 8.5) show = abs(sel - hairSel) < 0.5;
    else if (sel < 9.5) show = beard;
    else if (sel < 11.5) show = abs(sel - 9.0 - mod(floor(flags / 4.0), 4.0)) < 0.5;
    else if (sel < 12.5) show = cap;
    else if (sel < 13.5) show = mod(floor(flags / 32.0), 2.0) > 0.5;
    else if (sel < 14.5) show = mod(floor(flags / 64.0), 2.0) > 0.5;
    else show = hairSel > 0.5 || cap;                 // 15 · casquete de L2: con cualquier peinado, y hace de gorra
    if (!show) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  }
  vec3 rest = position * uExtent + uCenter;
  vec3 n0 = vec3(aNrm, 1.0 - abs(aNrm.x) - abs(aNrm.y));
  if (n0.z < 0.0) n0.xy = (1.0 - abs(n0.yx)) * vec2(n0.x >= 0.0 ? 1.0 : -1.0, n0.y >= 0.0 ? 1.0 : -1.0);
  n0 = normalize(n0);
  // ── la ropa da volumen en reposo, antes del esqueleto
  vec3 P = rest; vec2 full = vec2(0.0);
  if (aMeta.x < 0.5) P = dress(rest, n0, iE, iF.xy, full);
  else if (cap && aMeta.x < 1.5) {                          // con gorra, el pelo que queda por encima del borde se mete debajo
    vec3 q = rest - uCapC, l = vec3(q.x, dot(q, uCapV), dot(q, uCapN));
    // … y el flequillo y las patillas, que quedan por debajo y por delante, también (hacia dentro de la frente)
    float t = max(ss(-0.004, 0.010, l.z), ss(0.0, 0.04, l.y) * ss(-0.085, -0.04, l.z));
    if (t > 0.0) {
      float up = max(l.z, 0.0); vec3 e = abs(vec3(l.x, l.y, up) / uCapR);
      float sdist = pow(pow(e.x, ${CAP_P}) + pow(e.y, ${CAP_P}) + pow(e.z, ${CAP_P}), 1.0 / ${CAP_P});
      float k = min(1.0, mix(uLod > 0.5 ? 0.88 : 0.95, 0.80, ss(0.0, -0.02, l.z)) / max(sdist, 1e-4));    // (de lejos la gorra tiene pocas caras: más margen)
      P = rest + (vec3(l.x, 0.0, 0.0) + uCapV * l.y + uCapN * up) * (k - 1.0) * t;
    }
  }
  // ── esqueleto: 4 huesos; la pose sale de la textura (LINEAR entre poses consecutivas)
  float u = (iB.y + 0.5 + fract(iB.w) * iB.z) / uPoseSize.x;
  // segundo clip (para frenar, pararse y arrancar sin salto): cada uno con su fase; mix = 0 no cuesta nada
  float mixv = iH.w, u2 = (iH.x + 0.5 + fract(iH.z) * iH.y) / uPoseSize.x;
  bool two = mixv > 0.002;
  // cada persona se mueve a su manera: el braceo se mezcla con la POSE MEDIA del ciclo (última columna del clip)
  float um = (iB.y + iB.z + 1.5) / uPoseSize.x, swing = iG.x, bounce = iG.z, asym = iG.w;
  bool vary = abs(swing - 1.0) + abs(bounce - 1.0) + abs(asym) > 0.001;
  vec3 dP = vec3(0.0);                                        // vaivén de la cadera respecto a su media (rebote)
  if (vary) dP = textureLod(uPose, vec2(u, 1.5 / uPoseSize.y), 0.0).xyz - textureLod(uPose, vec2(um, 1.5 / uPoseSize.y), 0.0).xyz;
  vec3 pc = P - uCenter, p = vec3(0.0), n = vec3(0.0);
  // el faldón de la camiseta cuelga de la cadera, no del muslo: así no se quiebra sobre la pierna que sube al correr
  float skirt = 0.0;
  if (aMeta.x < 0.5) { float lg = fLeg(rest); skirt = 0.85 * iF.x * ss(iE.z + 0.03, iE.z - 0.01, lg) * ss(-0.10, 0.0, lg); }
  float wHead = 0.0;                                          // cuánto cuelga este vértice de la cabeza (1) y del cuello (0,45)
  for (int k = 0; k < 4; k++) {
    float w = aWgt[k]; if (w <= 0.0) continue;
    float bi = aBone[k], row = bi * 2.0;
    vec4 q = normalize(textureLod(uPose, vec2(u, (row + 0.5) / uPoseSize.y), 0.0));
    vec3 t = textureLod(uPose, vec2(u, (row + 1.5) / uPoseSize.y), 0.0).xyz;
    if (vary && bi > 6.5 && bi < 13.5 && abs(bi - 10.0) > 0.5) {         // brazo, antebrazo y mano (7–9 izq · 11–13 der)
      float g = swing * (bi < 10.0 ? 1.0 + asym : 1.0 - asym);
      vec4 qm = textureLod(uPose, vec2(um, (row + 0.5) / uPoseSize.y), 0.0); if (dot(qm, q) < 0.0) qm = -qm;
      vec3 tm = textureLod(uPose, vec2(um, (row + 1.5) / uPoseSize.y), 0.0).xyz;
      q = normalize(mix(qm, q, g)); t = mix(tm + dP, t, g);               // (la media va con el cuerpo: sube y baja con él)
    }
    bool sk = skirt > 0.0 && (abs(bi - 14.0) < 0.5 || abs(bi - 18.0) < 0.5);          // muslos (14 izq · 18 der) → hacia la pelvis (0)
    if (sk) {
      vec4 qp = textureLod(uPose, vec2(u, 0.5 / uPoseSize.y), 0.0); if (dot(qp, q) < 0.0) qp = -qp;
      q = normalize(mix(q, qp, skirt)); t = mix(t, textureLod(uPose, vec2(u, 1.5 / uPoseSize.y), 0.0).xyz, skirt);
    }
    if (two) {
      vec4 q2 = textureLod(uPose, vec2(u2, (row + 0.5) / uPoseSize.y), 0.0); vec3 t2 = textureLod(uPose, vec2(u2, (row + 1.5) / uPoseSize.y), 0.0).xyz;
      if (sk) {
        vec4 qp = textureLod(uPose, vec2(u2, 0.5 / uPoseSize.y), 0.0); if (dot(qp, q2) < 0.0) qp = -qp;
        q2 = normalize(mix(q2, qp, skirt)); t2 = mix(t2, textureLod(uPose, vec2(u2, 1.5 / uPoseSize.y), 0.0).xyz, skirt);
      }
      if (dot(q2, q) < 0.0) q2 = -q2;
      q = normalize(mix(q, q2, mixv)); t = mix(t, t2, mixv);
    }
    p += w * (qrot(q, pc) + t); n += w * qrot(q, n0);
    if (bi > 3.5 && bi < 5.5) wHead += w * (bi > 4.5 ? 1.0 : 0.45);
  }
  // mirada: la cabeza gira (look) y baja (nod) respecto al cuerpo, repartido entre cuello y cabeza
  if (wHead > 0.0 && (iI.x != 0.0 || iI.y != 0.0)) {
    float rowN = 8.0;                                                     // hueso 4 = cuello
    vec4 qn = normalize(textureLod(uPose, vec2(u, (rowN + 0.5) / uPoseSize.y), 0.0));
    vec3 tn = textureLod(uPose, vec2(u, (rowN + 1.5) / uPoseSize.y), 0.0).xyz;
    if (two) {
      vec4 q2 = textureLod(uPose, vec2(u2, (rowN + 0.5) / uPoseSize.y), 0.0); if (dot(q2, qn) < 0.0) q2 = -q2;
      qn = normalize(mix(qn, q2, mixv)); tn = mix(tn, textureLod(uPose, vec2(u2, (rowN + 1.5) / uPoseSize.y), 0.0).xyz, mixv);
    }
    vec3 piv = qrot(qn, vec3(0.0, uLmA.z, uLmB.w) - uCenter) + tn, up = qrot(qn, vec3(0.0, 1.0, 0.0)), sx = qrot(qn, vec3(1.0, 0.0, 0.0));
    float a1 = iI.x * wHead, a2 = iI.y * wHead, c1 = cos(a1), s1 = sin(a1), c2 = cos(a2), s2 = sin(a2);
    vec3 d = p - piv; d = d * c1 + cross(up, d) * s1 + up * dot(up, d) * (1.0 - c1); n = n * c1 + cross(up, n) * s1 + up * dot(up, n) * (1.0 - c1);
    sx = sx * c1 + cross(up, sx) * s1;
    d = d * c2 + cross(sx, d) * s2 + sx * dot(sx, d) * (1.0 - c2); n = n * c2 + cross(sx, n) * s2 + sx * dot(sx, n) * (1.0 - c2);
    p = piv + d;
  }
  p.y += (bounce - 1.0) * (1.0 - mixv) * dP.y * ss(uLmA.y + 0.04, uLmA.x, rest.y);       // más o menos rebote (los pies no se mueven)
  if (iG.y != 0.0) {                                                      // inclinación del tronco, desde la cadera
    float a = iG.y * ss(uLmA.x - 0.06, uLmA.x + 0.34, rest.y), ca = cos(a), sa = sin(a); vec2 d = vec2(p.y - uLmA.x, p.z);
    p.y = uLmA.x + d.x * ca - d.y * sa; p.z = d.x * sa + d.y * ca; n.yz = vec2(n.y * ca - n.z * sa, n.y * sa + n.z * ca);
  }
  // ── instancia: complexión, altura, rumbo y sitio
  p.x *= iF.w; p *= iB.x;                         // la complexión solo ensancha: a lo largo cambiaría la zancada y patinaría
  float c = cos(iA.w), s = sin(iA.w);
  vec3 w3 = vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z) + iA.xyz;
  vec3 wn = vec3(c * n.x + s * n.z, n.y, -s * n.x + c * n.z);
  w3 = crowdWorld(w3);
  vWorld = w3; vNrm = wn; vRest = rest; vUvF = vec4(uv, full); vMeta = vec4(aMeta.x, aMeta.z / 255.0, aMeta.w / 127.5, iF.z);
  vSkin = unpackCol(iC.x); vHair = unpackCol(iC.y); vTop = unpackCol(iC.z); vBot = unpackCol(iC.w); vShoe = unpackCol(iD.x); vAcc = unpackCol(iD.y);
  if (sel > 14.5 && cap) vHair = iI.z > 0.5 ? unpackCol(iI.z - 1.0) : vAcc;       // L2: el casquete, del color de la gorra
  if (aMeta.x > 3.5) {                                // complementos: el color va en vTop y un parámetro en vBot.x
    float mat = floor(uv.x * 8.0 + 0.5);
    if (mat < 0.5 || mat > 4.5) vTop = iI.z > 0.5 ? unpackCol(iI.z - 1.0) : vAcc;                      // gorra y visera
    else if (mat < 1.5) vTop = vec3(0.012, 0.012, 0.014);                                              // plástico oscuro
    else if (mat < 2.5) { bool sport = sel > 10.5; vTop = sport ? mix(vec3(0.55), vAcc * 1.6 + 0.08, 0.75) : vec3(0.62, 0.58, 0.52); vBot = vec3(sport ? 0.42 : 0.16, 0.0, 0.0); }
    else if (mat < 3.5) vTop = vec3(0.55, 0.68, 0.95);                                                 // pantalla
    else vTop = vec3(0.86, 0.86, 0.84);                                                                // plástico blanco
  }
  // parpadeo: cada 3–6 s, desfasado por persona
  float bT = 3.0 + 3.0 * fract(iI.w * 7.31), bt = mod(uPplTime + iI.w * 17.0, bT);
  vFx = vec4(c, s, 1.0 - ss(0.035, 0.10, abs(bt - 0.10)), hairSel > 0.5 ? 1.0 : 0.0);
  vStA = iE; vStB = vec4(iF.x, iF.y, iF.z, flags);
  gl_Position = projectionMatrix * viewMatrix * vec4(w3, 1.0);
}`;

const FRAG_SHADOW = () => /* glsl */`
void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }`;

const FRAG = (o) => /* glsl */`
uniform sampler2D uSkin; uniform sampler2D uEye;
uniform vec3 uSunDir, uSunCol, uSkyUp, uSkyDown, uSkinMean; uniform float uLod; uniform vec4 uEyeUV; uniform float uExposure;
uniform vec4 uLmG;   // ojo: x · altura · z del centro · radio
uniform vec3 uCapC, uCapV, uCapN;
uniform vec4 uLmH;   // cara: altura de la barbilla · z del frente (entrecejo) · altura del borde de la gorra en la frente · z de la punta de la nariz
${FIELDS}
varying vec3 vWorld; varying vec3 vNrm; varying vec3 vRest; varying vec4 vUvF; varying vec4 vMeta;
flat varying vec3 vSkin; flat varying vec3 vHair; flat varying vec3 vTop; flat varying vec3 vBot; flat varying vec3 vShoe; flat varying vec3 vAcc;
flat varying vec4 vStA; flat varying vec4 vStB; flat varying vec4 vFx;
${o.uniformsGLSL || ''}
${o.airGLSL || 'vec3 crowdAir(vec3 col, vec3 worldPos) { return col; }'}
float edge(float d) { float w = fwidth(d) * 0.75 + 1e-5; return smoothstep(-w, w, d); }        // 1 dentro; borde de un píxel
float band(float d, float a, float b) { return edge(d - a) * (1.0 - edge(d - b)); }
void main() {
  // (de lejos, el pelo lleva normales de casco liso y sus caras, decimadas, miran a cualquier lado: no se les da la vuelta)
  vec3 N = normalize(vNrm); if (!gl_FrontFacing && !(uLod > 0.5 && abs(vMeta.x - 1.0) < 0.5)) N = -N;
  vec3 V = normalize(cameraPosition - vWorld), L = normalize(uSunDir);
  float part = vMeta.x, ao = vMeta.y, strand = vMeta.z;
  vec3 alb; float rough = 0.6, sss = 0.0, fuzz = 0.0, spec = 0.04, thin = 0.0, lens = 0.0, glow = 0.0, shade = 1.0;
  vec3 rest = vRest; vec2 vUv = vUvF.xy, vFull = vUvF.zw;
  bool capOn = mod(floor(vStB.w / 16.0), 2.0) > 0.5, phoneOn = mod(floor(vStB.w / 32.0), 2.0) > 0.5;
  // la cara, en reposo: 1 por delante y por encima de la barbilla
  float face = ss(uLmH.x - 0.012, uLmH.x + 0.012, rest.y) * ss(uLmG.z - 0.050, uLmG.z - 0.010, rest.z);
  vec2 eo = vec2(abs(rest.x) - uLmG.x, rest.y - uLmG.y) / uLmG.w;                 // posición respecto al ojo, en radios del ojo
  // la visera da sombra a la frente y a los ojos (no al propio complemento)
  if (capOn && (part < 0.5 || (part > 1.5 && part < 3.5) || (part > 3.5 && vUvF.x > 0.06 && vUvF.x < 0.31)))
    shade = 1.0 - 0.80 * ss(uLmG.y - 0.034, uLmG.y - 0.002, rest.y) * ss(uLmG.z - 0.030, uLmG.z + 0.004, rest.z);
  if (part < 0.5) {
    // ── piel: la textura solo pone el dibujo (labios, rubor, sombras pintadas); el tono es el de la instancia
    vec3 skin = texture(uSkin, vUv).rgb / uSkinMean;
    if (uLod > 0.5) {                                   // de lejos no hay malla de ojos: dos manchas en la textura
      vec2 e = min(abs(vUv - uEyeUV.xy), abs(vUv - uEyeUV.zw)) / vec2(0.016, 0.008);
      skin *= mix(0.22, 1.0, ss(0.6, 1.3, length(e)));
    }
    alb = clamp(skin, 0.0, 1.6) * vSkin; rough = 0.55; sss = 1.0; fuzz = 0.22; spec = 0.03;
    // de lejos el pelo, decimado, deja huecos: el cuero cabelludo va del color del pelo (por encima del borde de la gorra)
    if (uLod > 0.5 && vFx.w > 0.5) { float sc = ss(0.006, 0.020, dot(rest - uCapC, uCapN)); alb = mix(alb, vHair * 0.62, sc); sss *= 1.0 - sc; }
    if (rest.y > uLmA.z) {
      // labios con algo de color (donde el dibujo es rojizo, por debajo de la nariz)
      float lip = ss(1.45, 2.1, skin.r / max(skin.g, 0.05)) * face * ss(uLmG.y - 0.040, uLmG.y - 0.055, rest.y);
      alb = mix(alb, vSkin * vec3(0.92, 0.50, 0.48), 0.50 * lip);
      // brillo de la piel en frente, nariz y pómulos; cuencas de los ojos, bajo la nariz y bajo la barbilla, en sombra
      rough = mix(rough, 0.46, face); spec = mix(spec, 0.04, face);
      float socket = exp(-dot(eo - vec2(-0.25, 0.55), eo - vec2(-0.25, 0.55)) / 1.4) * face;
      float under = ss(-0.10, -0.80, N.y) * ss(uLmA.z, uLmA.z + 0.03, rest.y);
      ao *= (1.0 - 0.25 * socket) * (1.0 - 0.50 * under);
      shade *= 1.0 - 0.14 * socket - 0.35 * under;
      // la pantalla del móvil alumbra un poco la cara desde abajo
      if (phoneOn) glow = face * max(dot(N, normalize(vec3(vFx.y * 0.5, -0.8, vFx.x * 0.5))), 0.0);
    }
    // ── calcetín y zapatilla
    float sh = fShoe(rest);
    float sock = edge(vMeta.w - sh) * step(0.001, vMeta.w);
    alb = mix(alb, vec3(0.80, 0.79, 0.77) * (0.93 + 0.07 * sin(rest.y * 1100.0)), sock); sss = mix(sss, 0.0, sock); fuzz = mix(fuzz, 0.5, sock); rough = mix(rough, 0.9, sock);
    float shoe = edge(-sh);
    if (shoe > 0.0) {
      vec3 up = vShoe;
      float back = uLmC.y - rest.z;                                                       // hacia el talón
      up = mix(up, vAcc, 0.9 * ss(0.035, 0.05, back) * step(rest.y, uLmA.y - 0.005));   // contrafuerte del talón, en el color de acento
      float lace = ss(0.022, 0.012, abs(abs(rest.x) - uLmF.x - 0.004)) * ss(0.0, -0.02, back + 0.035) * ss(-0.135, -0.11, back) * step(uLmA.y - 0.045, rest.y);
      up = mix(up, up * 0.6 + 0.25, lace * (0.5 + 0.5 * step(0.5, fract(rest.z * 70.0))));  // cordones
      up = mix(up, up * 0.5, band(sh, -0.010, 0.0));                                      // ribete del cuello
      float mid = edge(0.024 + 0.008 * ss(-0.03, 0.06, back) - rest.y);           // mediasuela (más alta en el talón)
      up = mix(up, mix(vec3(0.84, 0.83, 0.80), vAcc, 0.10), mid); up = mix(up, vec3(0.05), edge(0.006 - rest.y));   // … y suela de goma
      alb = mix(alb, up, shoe); sss = mix(sss, 0.0, shoe); fuzz = mix(fuzz, 0.12, shoe); rough = mix(rough, 0.5, shoe); spec = mix(spec, 0.05, shoe);
    }
    // ── pantalón y camiseta (encima)
    vec2 be = botEdges(rest, vStA); vec3 te = topEdges(rest, vStA);
    float bot = edge(be.x) * edge(be.y), top = edge(te.x) * edge(te.y) * edge(te.z);
    // justo por debajo de un bajo suelto se ve el INTERIOR de la prenda y su sombra (así el bajo vuela de verdad).
    // El borde es por píxel (distancia al bajo); cuánto vuela la tela viene del vértice, que varía suave.
    float dT = min(te.x, te.z);
    float underT = (1.0 - edge(dT)) * ss(-0.030, -0.003, dT) * step(0.0, te.y) * ss(0.0015, 0.007, vFull.x);
    float underB = (1.0 - edge(be.y)) * ss(-0.030, -0.003, be.y) * ss(0.0015, 0.007, vFull.y) * (1.0 - top);
    float nearTop = step(underB, underT), inner = max(underT, underB);
    vec3 bc = vBot;
    bc *= 1.0 - 0.20 * band(be.x, 0.0, 0.03);                                            // cinturilla
    bc *= 1.0 - 0.14 * band(be.y, 0.010, 0.014);                                         // pespunte del bajo
    alb = mix(alb, bc, bot); sss = mix(sss, 0.0, bot); fuzz = mix(fuzz, 0.45, bot); rough = mix(rough, 0.85, bot); spec = mix(spec, 0.02, bot);
    thin = mix(thin, 0.35 * vStB.y, bot);
    alb = mix(alb, mix(vBot, vTop, nearTop) * 0.10, inner * 0.92); sss *= 1.0 - inner; ao *= 1.0 - 0.7 * inner; fuzz *= 1.0 - inner;
    vec3 tc = vTop;
    tc *= 1.0 - 0.20 * band(te.y, 0.0, 0.014);                                           // tira del cuello
    tc *= 1.0 - 0.10 * (band(te.x, 0.014, 0.018) + band(te.z, 0.016, 0.020));            // pespuntes de manga y bajo
    alb = mix(alb, tc, top); sss = mix(sss, 0.0, top); fuzz = mix(fuzz, 0.5, top); rough = mix(rough, 0.85, top); spec = mix(spec, 0.02, top);
    thin = mix(thin, 0.3 + 0.7 * vStB.x, top);
    // pliegues: la camiseta que cuelga hace ondas verticales; el pantalón largo se arruga en la rodilla y el tobillo
    vec3 T = normalize(cross(vec3(0.0, 1.0, 0.0), N) + 1e-4);
    vec2 dd = vec2(rest.x, rest.z - uLmD.w); float th = atan(dd.y, dd.x);
    float hang = ss(uLmD.x + 0.02, uLmD.x - 0.16, rest.y) * (1.0 - ss(-0.05, 0.08, fArm(rest)));
    float fold = sin(th * 7.0 + 3.0 * sin(rest.y * 6.0 + vStA.x * 40.0)) + 0.5 * sin(th * 13.0 + rest.y * 9.0);
    N = normalize(N + T * fold * 0.16 * vStB.x * hang * top);
    float l = fLeg(rest); float kn = exp(-pow((l - 0.50) / 0.07, 2.0)) + exp(-pow((l - 0.93) / 0.05, 2.0));
    N = normalize(N + vec3(0.0, 1.0, 0.0) * sin(rest.y * 150.0 + 4.0 * sin(th * 3.0)) * 0.22 * vStB.y * kn * bot * (1.0 - top));
    // reloj en la muñeca izquierda (es gente que entrena)
    if (mod(floor(vStB.w / 2.0), 2.0) > 0.5 && rest.x > 0.0) {
      float wb = band(fArm(rest), 0.915, 0.965) * (1.0 - top);
      alb = mix(alb, vec3(0.03), wb); sss = mix(sss, 0.0, wb); spec = mix(spec, 0.06, wb); rough = mix(rough, 0.35, wb);
    }
  } else if (part < 1.5) {
    alb = vHair * (0.50 + 0.55 * strand); rough = 0.45; fuzz = 1.0; spec = 0.05; thin = 0.6;
  } else if (part < 2.5) {
    alb = mix(vHair * 0.7, vSkin * 0.45, 0.30); rough = 0.6; fuzz = 0.3; spec = 0.02;       // cejas: pelo, no pintura
  } else if (part < 3.5) {
    // ── ojos: iris más pequeño, párpado de arriba pintado sobre el globo (con su línea de pestañas) y parpadeo
    alb = texture(uEye, 0.5 + (vUv - 0.5) * 1.22).rgb * 0.8; rough = 0.22; spec = 0.05; ao *= 0.8;
    float lidY = mix(0.30, -1.3, vFx.z) - 0.28 * eo.x * eo.x, lid = edge(eo.y - lidY);
    alb *= 1.0 - 0.55 * ss(0.30, 0.0, lidY - eo.y) * (1.0 - lid);                   // sombra del párpado sobre el ojo
    alb = mix(alb, vSkin * 0.80, lid); alb = mix(alb, vec3(0.03, 0.02, 0.02), band(eo.y - lidY, -0.07, 0.035));
    sss = lid; rough = mix(rough, 0.5, lid);
  } else {
    // ── complementos: gorra, gafas, móvil, auriculares
    float mat = floor(vUv.x * 8.0 + 0.5); alb = vTop;
    if (mat < 0.5 || mat > 4.5) {
      rough = 0.85; fuzz = 0.45; spec = 0.02;
      vec3 q = rest - uCapC; float ly = dot(q, uCapV), lz = dot(q, uCapN), rad = length(vec2(q.x, ly));
      if (mat < 0.5) {                                // seis gajos cosidos, el botón de arriba y el pespunte de la badana
        float seam = abs(sin(atan(q.x, ly) * 3.0)) * rad / 3.0;
        alb *= 1.0 - 0.30 * (1.0 - ss(0.0006, 0.0020, seam)) * ss(0.004, 0.012, lz) - 0.22 * (1.0 - ss(0.0006, 0.0018, abs(lz - 0.016)));
        alb *= 1.0 - 0.25 * (1.0 - ss(0.009, 0.011, rad));
      } else alb *= 1.0 - 0.16 * (1.0 - ss(0.0005, 0.0016, abs(fract(rad * 110.0) - 0.5) / 110.0)) * ss(0.105, 0.12, rad);      // pespuntes de la visera
    }
    else if (mat < 1.5) { rough = 0.30; spec = 0.05; }
    else if (mat < 2.5) { lens = 1.0; rough = 0.06; spec = 0.08; }
    else if (mat < 3.5) { glow = -1.0; }
    else { rough = 0.30; spec = 0.05; }
  }
  // ── luz: sol + cielo (arriba/abajo), sin sombras propias. Pensado para sol bajo y contraluz.
  float ndl = dot(N, L), nv = clamp(dot(N, V), 0.0, 1.0);
  float wrap = mix(0.10, 0.32, sss);
  float dif = clamp((ndl + wrap) / (1.0 + wrap), 0.0, 1.0);
  vec3 sunLit = uSunCol * dif * shade;
  sunLit *= mix(vec3(1.0), vec3(1.0, 0.72, 0.60), 0.7 * sss * (1.0 - ss(0.0, 0.35, dif)));   // el terminador de la piel se tiñe (dispersión)
  vec3 sky = mix(uSkyDown, uSkyUp, N.y * 0.5 + 0.5) * mix(0.5, 1.0, ao);
  vec3 col = alb * (sunLit * mix(0.75, 1.0, ao) + sky);
  // contraluz: la luz que atraviesa la tela fina y el pelo, y el borde encendido (pelusa de la tela, vello, pelo)
  float back = clamp(dot(V, -L), 0.0, 1.0);
  col += alb * uSunCol * thin * clamp(-ndl, 0.0, 1.0) * (0.06 + 0.22 * back);
  float rim = pow(1.0 - nv, 3.0) * (0.12 + 0.88 * back * back) * ss(-0.55, 0.25, ndl);
  col += uSunCol * mix(vec3(1.0), alb * 2.0, 0.6) * rim * fuzz * 0.5;
  // especular suave
  vec3 Hh = normalize(L + V); float ndh = max(dot(N, Hh), 0.0), sh2 = 2.0 / (rough * rough * rough * rough + 1e-3) - 2.0;
  float fres = spec + (1.0 - spec) * pow(1.0 - max(dot(V, Hh), 0.0), 5.0);
  col += uSunCol * fres * (sh2 + 2.0) / 8.0 * pow(ndh, sh2) * max(ndl, 0.0) * 0.25 * shade;
  col += sky * (spec + (1.0 - spec) * pow(1.0 - nv, 5.0)) * (1.0 - rough) * 0.35;
  if (lens > 0.5) {                                   // cristal oscuro: refleja el cielo y el sol
    vec3 R = reflect(-V, N); float sr = max(dot(R, L), 0.0);
    vec3 env = mix(uSkyDown, uSkyUp, ss(-0.25, 0.45, R.y)) + uSunCol * pow(sr, 10.0) * 0.10;
    col = env * vTop * (vBot.x + 0.90 * pow(1.0 - nv, 4.0)) + vTop * 0.012 * (uSkyUp + uSkyDown)
        + uSunCol * pow(sr, 500.0) * 2.5 * shade;
  }
  if (glow > 0.0) col += alb * vec3(0.50, 0.62, 0.90) * 0.55 * glow;
  if (glow < 0.0) col = vTop * (0.9 + 0.5 * (uSkyUp.g + uSkyDown.g));
  gl_FragColor = vec4(crowdAir(col * uExposure, vWorld), 1.0);
}`;

// ───────────────────────────── colores y atuendos ─────────────────────────────
function colNum(c) {                               // 0xRRGGBB | '#rrggbb' | [r,g,b] 0..1 → número 0xBBGGRR (lo que desempaqueta el sombreador)
  let r, g, b;
  if (Array.isArray(c)) { r = Math.round(c[0] * 255); g = Math.round(c[1] * 255); b = Math.round(c[2] * 255); }
  else { const n = typeof c === 'string' ? parseInt(c.replace('#', ''), 16) : c | 0; r = (n >> 16) & 255; g = (n >> 8) & 255; b = n & 255; }
  return r + g * 256 + b * 65536;
}
/** Generador determinista (mulberry32): nada de Math.random, para capturas repetibles. */
export function rng(seed) {
  let a = (seed | 0) + 0x6d2b79f5;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const SKINS = [0xe2b494, 0xdcab89, 0xd6a480, 0xcb9872, 0xc08c66, 0xb07a55, 0x93623f, 0x6f462d];   // tono de piel (la textura solo pone el dibujo)
const HAIRC = [0x17120e, 0x241a13, 0x3a2a1c, 0x4f3724, 0x6b4a2c, 0x8a6a3e, 0xb89860, 0x77716a, 0xb9b4ab];
const TEES = [0xe9e7e2, 0xf2f1ee, 0x1c1d21, 0x2b3a55, 0x7d8a96, 0xc8452e, 0xe07b2a, 0x3f7d6e, 0x9fb7c9, 0xd9c7a3, 0xb23a48, 0x4a5d3a, 0xe8c547, 0x5b6ee1];
const RUNT = [0xf2f1ee, 0x1c1d21, 0xff5a36, 0x25c2a0, 0xffd23f, 0x3a86ff, 0xff4f8b, 0xb8f35a, 0x7b61ff, 0x9aa3ad];
const BOTS = [0x15171c, 0x1f2a3d, 0x2f3338, 0x5a5f66, 0x3b4a63, 0x6f6455, 0xb9aa8c, 0x2c3e36];
const JEANS = [0x2e4266, 0x44597d, 0x6f86a6, 0x1d2433];
const SHOES = [0xf1efe9, 0x1a1b1e, 0xff5a36, 0x2f7bff, 0x9be15d, 0xd9d2c4, 0x555a61, 0xff9f0a];
/**
 * Atuendo completo y determinista para setInstance. role: 'runner' (camiseta técnica, pantalón corto o mallas,
 * zapatillas vivas) | 'walker' (camiseta, polo o manga larga; vaquero, chino o corto).
 */
export function makeOutfit(seed, sex = 'm', role = 'walker') {
  const r = rng(seed * 7919 + (sex === 'f' ? 13 : 0) + (role === 'runner' ? 101 : 0)); const pick = (a) => a[Math.floor(r() * a.length)];
  const o = { body: sex, skin: pick(SKINS), hair: pick(HAIRC), scale: (sex === 'f' ? 0.955 : 1.0) * (0.95 + r() * 0.1), build: 0.95 + r() * 0.10, watch: r() < 0.6 };
  const hs = sex === 'f' ? ['long', 'long', 'long', 'buns', 'buns', 'buns', 'parted', 'parted', 'buzz'] : ['buzz', 'buzz', 'parted', 'parted', 'parted', 'none', 'long'];
  o.hairStyle = pick(hs); o.beard = sex === 'm' && r() < 0.35;
  if (o.hairStyle === 'buzz') o.hair = pick(HAIRC.slice(0, 4));           // rapado y rubio parece calvo
  if (role === 'runner') {
    o.top = pick(RUNT); o.bottom = pick([0x15171c, 0x15171c, 0x1f2a3d, 0x2f3338, 0x3b4a63]); o.shoe = pick(SHOES); o.accent = pick(RUNT);
    const k = r();
    if (sex === 'f') {
      if (k < 0.3) { o.sleeve = -0.10; o.collar = 0.022; o.topHem = -0.36; o.looseTop = 0.0; }           // top deportivo
      else if (k < 0.65) { o.sleeve = -0.09; o.collar = 0.02; o.topHem = 0.02; o.looseTop = 0.5; }        // tirantes
      else { o.sleeve = 0.30; o.collar = 0.004; o.topHem = 0.04; o.looseTop = 0.6; }                      // camiseta técnica
      const b = r(); if (b < 0.45) { o.hem = 0.30; o.looseBot = 0.0; } else if (b < 0.75) { o.hem = 0.93; o.looseBot = 0.0; } else { o.hem = 0.22; o.looseBot = 0.7; }
    } else {
      if (k < 0.3) { o.sleeve = -0.09; o.collar = 0.02; o.topHem = 0.06; o.looseTop = 0.7; }             // tirantes
      else { o.sleeve = 0.33; o.collar = 0.004; o.topHem = 0.07; o.looseTop = 0.75; }
      const b = r(); if (b < 0.7) { o.hem = 0.26 + r() * 0.1; o.looseBot = 0.8; } else { o.hem = 0.95; o.looseBot = 0.0; }
    }
    o.sock = 0.03 + (r() < 0.4 ? 0.07 : 0);
  } else {
    o.top = pick(TEES); o.shoe = pick([0xf1efe9, 0xf1efe9, 0x1a1b1e, 0xd9d2c4, 0x555a61, 0x8a5a3a]); o.accent = pick([0xf1efe9, 0x1a1b1e, 0xd9d2c4]);
    const k = r();
    if (k < 0.55) { o.sleeve = 0.34 + r() * 0.06; o.collar = 0.004; }                                    // manga corta
    else if (k < 0.8) { o.sleeve = 0.97; o.collar = 0.002; }                                             // manga larga
    else { o.sleeve = sex === 'f' ? -0.09 : 0.34; o.collar = sex === 'f' ? 0.02 : 0.004; }
    o.topHem = 0.05 + r() * 0.05; o.looseTop = (sex === 'f' ? 0.5 : 0.75) + r() * 0.25;
    const b = r();
    if (b < 0.4) { o.bottom = pick(JEANS); o.hem = 0.985; o.looseBot = 0.45 + r() * 0.3; }               // vaquero
    else if (b < 0.7) { o.bottom = pick(BOTS); o.hem = 0.975; o.looseBot = 0.6 + r() * 0.3; }            // chino
    else if (b < 0.9) { o.bottom = pick(BOTS); o.hem = 0.40 + r() * 0.08; o.looseBot = 0.8; }            // bermuda
    else { o.bottom = pick(BOTS); o.hem = sex === 'f' ? 0.62 : 0.44; o.looseBot = sex === 'f' ? 0.0 : 0.8; }
    o.sock = r() < 0.5 ? 0.0 : 0.03;
  }
  const g = rng(seed * 104729 + 7);                                       // manera de moverse (otra tirada: no cambia los atuendos)
  o.swing = 0.72 + g() * 0.5; o.lean = -1.0 + g() * 3.5; o.bounce = 0.8 + g() * 0.4; o.asym = (g() - 0.5) * 0.3;
  // complementos (otra tirada más): amanece frente al mar, así que muchas gafas de sol; gorra y auriculares, sobre todo quien corre
  const a = rng(seed * 15485863 + 29), run = role === 'runner', k1 = a(), k2 = a(), k3 = a(), k4 = a(), k5 = a();
  o.glasses = k1 < (run ? 0.55 : 0.40) ? (k2 < (run ? 0.6 : 0.12) ? 2 : 1) : 0;                        // 1 de pasta · 2 deportivas
  o.cap = o.hairStyle !== 'buns' && k3 < (run ? 0.30 : 0.12);                                           // (con moños no cabe)
  o.capColor = [0xf2f1ee, 0xf2f1ee, 0x1c1d21, 0x1f2a3d, o.accent, 0xc8452e, 0x9aa3ad][Math.floor(k4 * 7)];
  o.buds = k5 < (run ? 0.30 : 0.10);
  return o;
}

// ───────────────────────────── la multitud ─────────────────────────────
const DEF = { on: false, body: 0, lod: 0, x: 0, y: 0, z: 0, heading: 0, scale: 1, build: 1, clip: 'walk', phase: 0, speed: null,
  skin: colNum(0xf6eee8), hair: colNum(0x241a13), top: colNum(0xe9e7e2), bottom: colNum(0x1f2a3d), shoe: colNum(0xf1efe9), accent: colNum(0xff5a36),
  hairSel: 1, beard: 0, watch: 0, sleeve: 0.34, hem: 0.3, topHem: 0.06, collar: 0.004, looseTop: 0.7, looseBot: 0.7, sock: 0.03,
  swing: 1, lean: 0, bounce: 1, asym: 0,
  clip2: null, phase2: 0, mix: 0,                  // segundo clip mezclado (0 = solo `clip`), con su propia fase
  look: 0, nod: 0,
  glasses: 0, cap: 0, capColor: -1, phone: null, buds: 0 };   // gafas (0 no · 1 de pasta · 2 deportivas), gorra, su color (−1 = el de acento), móvil (null = solo en el clip `phone`), auriculares                               // cabeza: giro a su izquierda (+) o derecha (−) y hacia abajo (+), radianes
const COLS = ['skin', 'hair', 'top', 'bottom', 'shoe', 'accent'];

/**
 * createCrowd(THREE, people, opts) → { meshes, count, setInstance(i, o), getInstance(i), hide(i), update(dt), strideOf(body, clip, scale), uniforms, dispose() }
 * opts: { max = 64, worldGLSL, airGLSL, uniformsGLSL, uniforms, shadow = false, share, sunDir, sunCol, skyUp, skyDown, exposure, material: {…props de ShaderMaterial} }
 */
export function createCrowd(THREE, people, opts = {}) {
  const max = opts.share ? opts.share.count : (opts.max || 64);
  const keys = Object.keys(people.bodies);                          // ['m', 'f']
  const shared = opts.uniforms || {};
  const base = {
    uSunDir: { value: opts.sunDir || new THREE.Vector3(0.3, 0.25, -1).normalize() }, uSunCol: { value: opts.sunCol || new THREE.Color(5.0, 3.4, 2.0) },
    uSkyUp: { value: opts.skyUp || new THREE.Color(0.40, 0.48, 0.66) }, uSkyDown: { value: opts.skyDown || new THREE.Color(0.46, 0.36, 0.26) },
    uExposure: { value: opts.exposure ?? 1 }, uEye: { value: people.eye }, uPplTime: { value: 0 },
  };
  const buckets = [];                                               // uno por cuerpo y nivel de detalle
  const meshes = [];
  const NL = Math.max(...keys.map((k) => people.bodies[k].lods.length));          // niveles en el archivo (3: L0, L1, L2)
  const INST = ['iA', 'iB', 'iC', 'iD', 'iE', 'iF', 'iG', 'iH', 'iI'];
  // `shadowLod: n` → la MALLA de cada grupo es, como poco, la del nivel n (las instancias siguen siendo las del nivel de
  // cada persona). Pensado para la multitud de sombras: `shadowLod: 2` las dibuja todas con L2.
  const drawLod = (lod) => Math.min(NL - 1, opts.shadowLod == null ? lod : Math.max(lod, opts.shadowLod | 0));
  for (let bi = 0; bi < keys.length; bi++) {
    const body = people.bodies[keys[bi]], lm = body.landmarks;
    for (let lod = 0; lod < NL; lod++) {
      const id = bi * NL + lod, src = body.lods[Math.min(drawLod(lod), body.lods.length - 1)];
      let geo, ibuf, arr, own = !opts.share;
      const mk = () => {
        const g = new THREE.InstancedBufferGeometry();
        for (const k of Object.keys(src.attrs)) g.setAttribute(k, src.attrs[k]);
        g.setIndex(src.index); g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
        return g;
      };
      if (opts.share) {
        const sb = opts.share._buckets[id]; ({ ibuf, arr } = sb);
        if (sb.drawLod === drawLod(lod)) geo = sb.geo;
        else {                                                          // otra malla, las mismas instancias (el mismo búfer)
          geo = mk(); own = true;
          for (const nm of INST) geo.setAttribute(nm, sb.geo.getAttribute(nm));
        }
      } else {
        geo = mk();
        arr = new Float32Array(max * IFLOATS);
        ibuf = new THREE.InstancedInterleavedBuffer(arr, IFLOATS, 1); ibuf.setUsage(THREE.DynamicDrawUsage);
        INST.forEach((nm, k) => geo.setAttribute(nm, new THREE.InterleavedBufferAttribute(ibuf, 4, k * 4)));
      }
      const uniforms = {
        ...base, ...shared,
        uPose: { value: body.pose }, uPoseSize: { value: new THREE.Vector2(body.poseSize[0], body.poseSize[1]) },
        uCenter: { value: new THREE.Vector3(...body.center) }, uExtent: { value: new THREE.Vector3(...body.extent) },
        uSkin: { value: body.skin }, uLod: { value: drawLod(lod) },
        uLmA: { value: new THREE.Vector4(lm.hip[1], lm.ankle[1], lm.neck[1], lm.shoulder[0]) },
        uLmB: { value: new THREE.Vector4(lm.armC[0], lm.armC[1], lm.wrist[0], lm.neck[2]) },
        uLmC: { value: new THREE.Vector4(lm.neckR, lm.ankle[2], lm.armR * 1.35, body.height) },
        uLmD: { value: new THREE.Vector4(lm.chestY, lm.chestX, lm.chestZ, lm.torsoZ) },
        uLmE: { value: new THREE.Vector4(lm.armR, lm.wristR, lm.thighR, lm.thighC[1]) },
        uLmF: { value: new THREE.Vector4(lm.thighC[0], lm.foreR, lm.calfR, lm.ankleR) },
        uSkinMean: { value: new THREE.Vector3(...body.skinMean) },
        uEyeUV: { value: new THREE.Vector4(body.eyeUV[0][0], body.eyeUV[0][1], body.eyeUV[1][0], body.eyeUV[1][1]) },
        uLmG: { value: new THREE.Vector4(...body.face.eye) }, uLmH: { value: new THREE.Vector4(...body.face.zone) },
        uCapC: { value: new THREE.Vector3(...body.cap.c) }, uCapV: { value: new THREE.Vector3(...body.cap.v) },
        uCapN: { value: new THREE.Vector3(...body.cap.n) }, uCapR: { value: new THREE.Vector3(...body.cap.r) },
      };
      const mat = new THREE.ShaderMaterial({
        uniforms, vertexShader: VERT(opts), fragmentShader: opts.shadow ? FRAG_SHADOW(opts) : FRAG(opts), side: THREE.DoubleSide, ...(opts.material || {}),
      });
      const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.visible = false; mesh.name = `gente-${keys[bi]}${lod}${opts.shadow ? '-sombra' : ''}`;
      mesh.matrixAutoUpdate = false;
      meshes.push(mesh); buckets.push({ geo, ibuf, arr, mesh, body, n: 0, own, drawLod: drawLod(lod) });
    }
  }
  const P = opts.share ? opts.share._people : Array.from({ length: max }, () => ({ ...DEF }));
  const followers = [];
  const bodyIndex = (b) => (typeof b === 'number' ? b : Math.max(0, keys.indexOf(b)));

  /** Cambia lo que venga en o (lo demás se queda como estaba). Colores: 0xRRGGBB, '#rrggbb' o [r,g,b]. */
  function setInstance(i, o) {
    const p = P[i]; if (!p) return;
    p.on = o.visible !== false;
    for (const k in o) {
      const v = o[k];
      if (k === 'body') p.body = bodyIndex(v);
      else if (COLS.includes(k)) p[k] = colNum(v);
      else if (k === 'hairStyle') { const h = people.bodies[keys[p.body]].hair[v]; p.hairSel = typeof v === 'number' ? v : (h ? h.sel : 0); p._hs = v; }
      else if (k === 'beard' || k === 'watch' || k === 'cap' || k === 'buds') p[k] = v ? 1 : 0;
      else if (k === 'capColor') p[k] = v == null || v === -1 ? -1 : colNum(v);
      else if (k === 'glasses') p[k] = Math.max(0, Math.min(2, v | 0));
      else if (k === 'visible') { /* arriba */ }
      else p[k] = v;
    }
    if (o.body != null && o.hairStyle == null && p._hs != null) { const h = people.bodies[keys[p.body]].hair[p._hs]; if (typeof p._hs !== 'number') p.hairSel = h ? h.sel : 0; }
  }
  const hide = (i) => { if (P[i]) P[i].on = false; };
  /** Metros que avanza un ciclo completo (dos pasos) de ese clip, a esa escala. 0 = clip quieto. */
  function strideOf(body, clip, scale = 1) { const c = people.bodies[keys[bodyIndex(body)]].clips[clip]; return c ? c.stride * scale : 0; }
  const clipOf = (body, clip) => people.bodies[keys[bodyIndex(body)]].clips[clip];
  /** Velocidad natural (m/s) de ese clip a esa escala: zancada / duración. Muévelo a esa velocidad ±10 %. */
  function speedOf(body, clip, scale = 1) { const c = clipOf(body, clip); return c && c.stride ? (c.stride * scale) / c.dur : 0; }

  /**
   * Sube las instancias a la GPU. Si dt > 0, a quien tenga `speed` (m/s) se le avanza la fase con la distancia
   * (speed·dt / zancada): los pies no patinan si tú lo mueves a esa misma velocidad. Los clips quietos avanzan con el tiempo.
   */
  function update(dt = 0) {
    if (opts.share) return;
    if (dt > 0) base.uPplTime.value += dt;                                // reloj propio (parpadeo)
    for (const b of buckets) b.n = 0;
    for (let i = 0; i < max; i++) {
      const p = P[i]; if (!p.on) continue;
      const bk = buckets[p.body * NL + Math.max(0, Math.min(NL - 1, p.lod | 0))], body = bk.body, c = body.clips[p.clip] || body.clips.walk, c2 = p.clip2 && p.mix > 0 ? body.clips[p.clip2] : null;
      if (dt > 0) {
        if (c.stride > 0) { if (p.speed != null) p.phase += (Math.abs(p.speed) * dt) / (c.stride * p.scale); }
        else p.phase += dt / c.dur;
        if (c2) { if (c2.stride > 0) { if (p.speed != null) p.phase2 += (Math.abs(p.speed) * dt) / (c2.stride * p.scale); } else p.phase2 += dt / c2.dur; }
      }
      const a = bk.arr; let o = bk.n++ * IFLOATS;
      a[o++] = p.x; a[o++] = p.y; a[o++] = p.z; a[o++] = p.heading;
      a[o++] = p.scale; a[o++] = c.x0; a[o++] = c.n; a[o++] = p.phase - Math.floor(p.phase);
      a[o++] = p.skin; a[o++] = p.hair; a[o++] = p.top; a[o++] = p.bottom;
      const mx = c2 ? Math.min(1, p.mix) : 0;
      const phone = p.phone == null ? (mx < 0.5 ? p.clip === 'phone' : p.clip2 === 'phone') : !!p.phone;     // el móvil sale solo con su clip
      a[o++] = p.shoe; a[o++] = p.accent; a[o++] = p.hairSel; a[o++] = p.beard + 2 * p.watch + 4 * p.glasses + 16 * p.cap + (phone ? 32 : 0) + 64 * p.buds;
      // sentado, la camiseta no baja de la cadera: el faldón, que va cosido al muslo, dejaría una «cola» sobre el regazo
      const sat = (k) => (k.kind === 'sit' || k.kind === 'ride' ? 1 : 0), sitW = sat(c) * (1 - mx) + (c2 ? sat(c2) * mx : 0);      // (en bici, igual)
      a[o++] = p.sleeve; a[o++] = p.hem; a[o++] = p.topHem - sitW * Math.max(0, p.topHem + 0.02); a[o++] = p.collar;
      a[o++] = p.looseTop; a[o++] = p.looseBot; a[o++] = p.sock; a[o++] = p.build;
      a[o++] = p.swing; a[o++] = p.lean * 0.0174533; a[o++] = p.bounce; a[o++] = p.asym;
      a[o++] = c2 ? c2.x0 : 0; a[o++] = c2 ? c2.n : 1; a[o++] = c2 ? p.phase2 - Math.floor(p.phase2) : 0; a[o++] = c2 ? Math.min(1, p.mix) : 0;
      a[o++] = p.look; a[o++] = p.nod; a[o++] = p.capColor < 0 ? 0 : p.capColor + 1; a[o++] = (i * 0.618034) % 1;      // … color de la gorra (+1; 0 = acento) y desfase del parpadeo
    }
    for (let k = 0; k < buckets.length; k++) {
      const b = buckets[k]; b.geo.instanceCount = b.n; b.mesh.visible = b.n > 0;
      if (b.n > 0) { b.ibuf.clearUpdateRanges?.(); b.ibuf.addUpdateRange?.(0, b.n * IFLOATS); b.ibuf.needsUpdate = true; }
      for (const f of followers) { const fb = f._buckets[k]; fb.mesh.visible = b.n > 0; if (fb.geo !== b.geo) fb.geo.instanceCount = b.n; }
    }
  }
  const api = {
    meshes, count: max, setInstance, getInstance: (i) => P[i], hide, update, strideOf, clipOf, speedOf, uniforms: base, keys, lods: NL,
    dispose() { for (const b of buckets) { b.mesh.material.dispose(); if (b.own) b.geo.dispose(); } },
    _buckets: buckets, _people: P, _followers: followers,
  };
  if (opts.share) opts.share._followers.push(api);
  return api;
}
