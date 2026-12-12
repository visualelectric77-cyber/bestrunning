// RITMUP · «Plató 360» · EL ESCENARIO (v2, 12 dic: sin público; oscuro, de máquina, cristal y agua). Un disco negro espejado donde corre
// Lucía, dos peldaños de cristal encendidos por dentro, haces de cables de luz que salen de debajo, un corro de columnas de bombillas,
// la máquina de encima con su disco de luz y el humo. Todo recibe la luz de la pantalla (uEnv: su panorama desenfocado).
export const R_DISC = 3.4;
export const R_COL = 8.6, N_COL = 18, H_COL = 7.2, Y_PIT = -1.10;
const ENVGL = /* glsl */ `
uniform sampler2D uEnv, uNoise; uniform vec3 uZ, uZ2; uniform float uT, uBeat, uDist, uE, uCol, uRot;
// las columnas que se cruzan entre la cámara y ella se retiran
float paso(vec3 w) { vec2 c = cameraPosition.xz; float L = length(c), t = dot(w.xz, c) / max(L, 0.1); return t > 2.0 && L > 5.5 ? smoothstep(2.2, 3.2, abs(w.x * c.y - w.z * c.x) / L) : 1.0; }
vec2 eqp(vec3 d) { return vec2(atan(d.x, -d.z) / 6.2831853 + 0.5, asin(clamp(d.y, -1.0, 1.0)) / 3.14159265 + 0.5); }
vec3 envL(vec3 d, float l) { return textureLod(uEnv, eqp(d), l).rgb; }
float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
vec3 luz(float i) { return uZ * i * (0.55 + 0.75 * i) + vec3(0.92, 0.97, 1.0) * i * i * i * 0.42; }
// cuánto luce la columna nº id a la altura h (0..1): respira, y con la música corre una ola hacia arriba
float colK(float id, float h) { float s = 0.5 + 0.5 * sin(h * 7.0 - uT * (1.6 + 3.2 * uE) + id * 0.7); return uCol * (0.20 + 0.40 * s * s + 0.45 * uBeat * step(0.5, fract(id * 0.5 + 0.25)) ); }
// las columnas de bombillas, reflejadas (se resuelve con una cuenta: no hace falta volver a pintar la sala)
vec3 colRefl(vec3 P, vec3 R, float bl) {
  float a = dot(R.xz, R.xz), b = dot(P.xz, R.xz), c = dot(P.xz, P.xz) - ${(R_COL * R_COL).toFixed(2)}; float D = b * b - a * c; if (D < 0.0 || a < 1e-5) return vec3(0.0);
  float t = (-b + sqrt(D)) / a; vec3 H = P + R * t; float h = (H.y - (${Y_PIT.toFixed(2)})) / ${H_COL.toFixed(2)}; if (h < 0.0 || h > 1.05) return vec3(0.0);
  float u = (atan(H.x, H.z) - uRot) / 6.2831853 * ${N_COL.toFixed(1)}, id = floor(u + 0.5), x = abs(u - id)  * ${(6.2831853 * R_COL / N_COL).toFixed(4)}, w = 0.06 + bl;
  return luz(colK(mod(id + ${N_COL.toFixed(1)}, ${N_COL.toFixed(1)}), h) * exp(-x * x / (w * w)) * min(1.0, 0.085 / w) * 1.5 * (1.0 - smoothstep(0.95, 1.05, h)));
}
`;
const shared = (S) => ({ uEnv: { value: S.env }, uNoise: S.U.uNoise, uZ: S.U.uZ, uZ2: S.U.uZ2, uT: S.U.uT, uBeat: S.U.uBeat, uDist: S.U.uDist, uE: S.U.uE, uRot: S.uRot || (S.uRot = { value: 0 }), uCol: S.uCol || (S.uCol = { value: 1 }) });
const VW = 'varying vec3 vW, vN; void main() { vW = (modelMatrix * vec4(position, 1.0)).xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }';

/** El plato: un disco negro espejado. Solo la banda marca la velocidad: finas barras de luz que pasan bajo sus pies. */
export function createFloor(ctx, world, S) {
  const { THREE, renderer } = ctx;
  const refl = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const U = { ...shared(S), uYa: S.U.uYa, uRefl: { value: refl.texture }, uReflM: { value: new THREE.Matrix4() }, uReflK: { value: 1 }, uFeet: { value: new THREE.Vector4(0.1, 0, -0.1, 0) }, uFeetH: { value: new THREE.Vector2(0, 0) }, uDisc: { value: 1 } };
  const mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VW,
    fragmentShader: `precision highp float; ${ENVGL} varying vec3 vW, vN; uniform float uYa, uReflK, uDisc; uniform sampler2D uRefl; uniform mat4 uReflM; uniform vec4 uFeet; uniform vec2 uFeetH;
      float ln(float x, float w, float a) { return (1.0 - smoothstep(w - a, w + a, abs(x))) * min(1.0, w / max(a, 1e-5) * 1.5); }
      void main() {
        vec2 p = vW.xz; float r = length(p); vec3 V = normalize(cameraPosition - vW); float nv = clamp(V.y, 0.0, 1.0), fr = 0.05 + 0.95 * pow(1.0 - nv, 5.0), a = 0.7 * length(vec2(length(dFdx(p)), length(dFdy(p))));
        vec3 c = vec3(0.002);
        // la banda: barras finas cada metro, a su velocidad; se apagan hacia el borde
        float bx = abs(p.x), m = p.y + uDist, az = length(vec2(dFdx(p.y), dFdy(p.y))), fz = smoothstep(RD - 0.1, 0.6, abs(p.y)), ch = abs(fract(m) - 0.5), inB = 1.0 - smoothstep(0.46 - a, 0.46 + a, bx);
        float i = inB * fz * ((1.0 - smoothstep(0.014, 0.014 + az, ch)) * min(1.0, 0.022 / max(az, 0.001)) * 0.85 + exp(-ch * 16.0) * 0.07) + ln(bx - 0.50, 0.006, a) * fz * 0.70 + exp(-abs(bx - 0.50) * 20.0) * 0.05 * fz;
        i += (smoothstep(RD - 0.030 - a, RD - 0.030 + a, r) * 0.95 + exp(-(RD - r) * 9.0) * 0.06) * smoothstep(0.8, 5.5, distance(vW, cameraPosition));      // el canto
        if (uYa >= 0.0 && uYa < 1.2) { float x = r - uYa * 4.2; i += exp(-x * x * 16.0) * (1.0 - uYa / 1.2) * 0.9; }
        c += luz(i);
        // espejo: la pantalla, las columnas, el disco de luz de encima… (una película de agua lo mueve un poco)
        vec2 nn = textureLod(uNoise, p * 0.35 + vec2(uT * 0.02, -uT * 0.015), 1.0).rg - 0.5; vec3 R = normalize(reflect(-V, normalize(vec3(nn.x * 0.035, 1.0, nn.y * 0.035))));
        c += (envL(R, 1.4) * 1.1 + colRefl(vW, R, 0.02)) * fr + envL(R, 4.0) * 0.03;
        { float t = (5.3 - vW.y) / max(R.y, 0.05); vec2 q = vW.xz + R.xz * t; c += luz(uDisc * (1.0 - smoothstep(0.5, 1.75, length(q)))) * fr * 1.1; }
        vec4 q = uReflM * vec4(vW, 1.0); vec2 uv = q.xy / q.w * 0.5 + 0.5 + nn * 0.012; float bl = 0.0012 + 0.009 * smoothstep(0.05, 2.0, r), lod = 0.4 + 1.1 * smoothstep(0.05, 2.0, r);
        vec4 rf = vec4(0.0); for (int k = 0; k < 9; k++) { float fi = float(k) - 4.0; rf += textureLod(uRefl, uv + vec2(0.45 * sin(fi * 2.4), fi * 0.5) * bl, lod); } rf /= 9.0;
        float k = (0.22 + 0.62 * pow(1.0 - nv, 2.0)) * uReflK; c = c * (1.0 - rf.a * k * 0.9) + rf.rgb * k;
        vec2 f1 = (p - uFeet.xy) / vec2(0.10, 0.17), f2 = (p - uFeet.zw) / vec2(0.10, 0.17); c *= (1.0 - 0.75 * exp(-dot(f1, f1)) * uFeetH.x) * (1.0 - 0.75 * exp(-dot(f2, f2)) * uFeetH.y);
        gl_FragColor = vec4(min(c, vec3(1.6)), 1.0); ${ctx.shaders.OUTPUT}
      }`.replace(/RD/g, R_DISC.toFixed(2)) });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(R_DISC, 128).rotateX(-Math.PI / 2), mat); disc.frustumCulled = false; world.add(disc);

  // dos peldaños de CRISTAL encendidos por dentro y, alrededor, agua negra hasta la pantalla
  const pts = [[R_DISC, 0], [R_DISC, -0.46], [R_DISC + 0.75, -0.46], [R_DISC + 0.75, Y_PIT], [25.5, Y_PIT]].map((q) => new THREE.Vector2(q[0], q[1]));
  const side = new THREE.Mesh(new THREE.LatheGeometry(pts, 128).toNonIndexed(), new THREE.ShaderMaterial({ uniforms: { ...shared(S), uYa: S.U.uYa, uDisc: U.uDisc }, side: THREE.DoubleSide, vertexShader: VW,
    fragmentShader: `precision highp float; ${ENVGL} varying vec3 vW, vN; uniform float uYa;
      void main() { vec3 N = normalize(cross(dFdx(vW), dFdy(vW))), V = normalize(cameraPosition - vW); if (dot(N, V) < 0.0) N = -N; float r = length(vW.xz), nv = clamp(dot(N, V), 0.0, 1.0), fr = 0.04 + 0.96 * pow(1.0 - nv, 5.0); vec3 c = vec3(0.0);
        if (N.y > 0.5 && r > ${(R_DISC + 0.74).toFixed(2)}) {      // agua
          vec2 n1 = textureLod(uNoise, vW.xz * 0.16 + vec2(uT * 0.010, uT * 0.006), log2(max(1.0, length(fwidth(vW.xz)) * 41.0))).rg - 0.5, n2 = textureLod(uNoise, vW.xz * 0.43 - vec2(uT * 0.014, -uT * 0.009), log2(max(1.0, length(fwidth(vW.xz)) * 110.0))).ba - 0.5;
          vec2 g = (n1 * 0.10 + n2 * 0.06); vec3 R = normalize(reflect(-V, normalize(vec3(g.x, 1.0, g.y)))); R.y = abs(R.y); float f2 = 0.04 + 0.96 * pow(1.0 - clamp(V.y, 0.0, 1.0), 5.0);
          c = (envL(R, 1.8) * 1.15 + colRefl(vW, R, 0.05) * 1.4) * f2 + envL(R, 4.5) * 0.02 + luz(0.30 * exp(-(r - ${(R_DISC + 0.75).toFixed(2)}) * 2.2));
        } else if (N.y > 0.5) { vec3 R = reflect(-V, N); c = (envL(R, 2.0) + colRefl(vW, R, 0.04)) * fr + luz(0.16 * exp(-(r - ${R_DISC.toFixed(2)}) * 5.0) + smoothstep(${(R_DISC + 0.72).toFixed(2)}, ${(R_DISC + 0.735).toFixed(3)}, r) * 0.8); }
        else {      // cristal: placas curvas de 60 cm con la luz dentro, líneas horizontales y la junta oscura
          float A = atan(vW.x, vW.z) * r, w = fwidth(A) + 1e-4, u = A / 0.62, f = abs(fract(u) - 0.5) * 0.62, y0 = r < ${(R_DISC + 0.4).toFixed(2)} ? -0.46 : ${Y_PIT.toFixed(2)}, hh = r < ${(R_DISC + 0.4).toFixed(2)} ? 0.46 : ${(-0.46 - Y_PIT).toFixed(2)}, h = (vW.y - y0) / hh, wy = fwidth(vW.y) + 1e-4, n = textureLod(uNoise, vec2(A * 0.05 + uT * 0.004, h * 0.15), 1.0).r;
          float i = 0.10 + 0.34 * pow(h, 2.0) + 0.22 * n * n + 0.20 * exp(-h * 7.0), ly = abs(fract(vW.y / 0.077) - 0.5) * 0.077; i += (1.0 - smoothstep(0.004, 0.004 + wy, ly)) * min(1.0, 0.006 / wy) * 0.30;
          i *= (0.72 + 0.30 * h11(floor(u + 0.5) + 3.0)) * (0.85 + 0.35 * uBeat); i *= 1.0 - 0.85 * (1.0 - smoothstep(0.010, 0.010 + w, 0.31 - f)) * min(1.0, 0.016 / w); i *= smoothstep(0.0, 0.05, h); i += smoothstep(0.93 - wy / hh, 0.93 + wy / hh, h) * 0.75; i *= 0.12 + 0.88 * smoothstep(0.8, 5.5, distance(vW, cameraPosition));
          c = luz(i) + (envL(reflect(-V, N), 1.5) + colRefl(vW, reflect(-V, N), 0.03)) * fr; }
        gl_FragColor = vec4(min(c, vec3(1.6)), 1.0); ${ctx.shaders.OUTPUT} }` })); side.frustumCulled = false; world.add(side);

  // reflejo de Lucía: solo su cuerpo, a media resolución
  const vcam = new THREE.PerspectiveCamera(); vcam.layers.set(6); const m3 = new THREE.Matrix4(), cp = new THREE.Vector3(), lk = new THREE.Vector3(), sz = new THREE.Vector2(), col = new THREE.Color();
  return {
    disc, U,
    reflect(cam, on, k = 0.36, W = 0, H = 0) {
      U.uReflK.value = on ? 1 : 0; if (!on) return;
      cp.setFromMatrixPosition(cam.matrixWorld); if (cp.y < 0.04) { U.uReflK.value = 0; return; }
      const prev = renderer.getRenderTarget(); if (W) sz.set(W, H); else renderer.getDrawingBufferSize(sz); const w = Math.max(64, Math.round(sz.x * k)), h = Math.max(64, Math.round(sz.y * k)); if (refl.width !== w || refl.height !== h) refl.setSize(w, h);
      m3.extractRotation(cam.matrixWorld); lk.set(0, 0, -1).applyMatrix4(m3).add(cp); vcam.position.set(cp.x, -cp.y, cp.z); vcam.up.set(0, 1, 0).applyMatrix4(m3); vcam.up.y = -vcam.up.y; vcam.lookAt(lk.x, -lk.y, lk.z);
      vcam.updateMatrixWorld(); vcam.projectionMatrix.copy(cam.projectionMatrix); vcam.projectionMatrixInverse.copy(cam.projectionMatrixInverse); U.uReflM.value.multiplyMatrices(vcam.projectionMatrix, vcam.matrixWorldInverse);
      const bg = ctx.scene.background, a0 = renderer.getClearAlpha(), ac = renderer.autoClear; renderer.getClearColor(col); ctx.scene.background = null; renderer.autoClear = true; renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(refl); renderer.clear(); renderer.render(ctx.scene, vcam); renderer.setRenderTarget(prev); renderer.setClearColor(col, a0); renderer.autoClear = ac; ctx.scene.background = bg;
    },
    dispose() { refl.dispose(); },
  };
}


/** Columnas de bombillas, cables de luz y la máquina de encima. */
export function createSala(ctx, world, S) {
  const { THREE } = ctx, rnd = ctx.rng(12), G = new THREE.Group(); world.add(G);
  const merge = (L) => { let n = 0; L = L.map((g) => { if (!g.index) return g; const q = g.toNonIndexed(); q.userData.k = g.userData.k; g.dispose(); return q; }); for (const g of L) n += g.attributes.position.count; const P = new Float32Array(n * 3), N = new Float32Array(n * 3), K = new Float32Array(n); let o = 0; for (const g of L) { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); K.fill(g.userData.k || 0, o, o + g.attributes.position.count); o += g.attributes.position.count; g.dispose(); } const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.BufferAttribute(P, 3)); r.setAttribute('normal', new THREE.BufferAttribute(N, 3)); r.setAttribute('aK', new THREE.BufferAttribute(K, 1)); return r; };
  // metal negro y cables: un solo material. aK: 0 metal · 1 cable encendido · 2 cable oscuro
  const metal = new THREE.ShaderMaterial({ uniforms: shared(S), side: THREE.DoubleSide, vertexShader: 'attribute float aK; varying float vK; varying vec3 vW, vN; void main() { vK = aK; vW = (modelMatrix * vec4(position, 1.0)).xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }',
    fragmentShader: `precision highp float; ${ENVGL} varying float vK; varying vec3 vW, vN; void main() { vec3 N = normalize(vN), V = normalize(cameraPosition - vW); if (dot(N, V) < 0.0) N = -N; float nv = clamp(dot(N, V), 0.0, 1.0), fr = pow(1.0 - nv, 4.0) * (vK > 1.5 ? 0.12 : 0.45); vec3 R = reflect(-V, N), c;
      if (vK > 0.5 && vK < 1.5) { float p = 0.5 + 0.5 * sin(length(vW.xz) * 2.2 + vW.y * 2.0 - uT * (2.0 + 4.0 * uE)); c = luz((0.34 + 0.62 * nv * nv) * (0.55 + 0.55 * p * p + 0.35 * uBeat)); }
      else { c = envL(R, vK > 1.5 ? 3.4 : 3.0) * (0.10 + 0.9 * fr) * (vK > 1.5 ? 0.5 : 0.9) + envL(N, 5.0) * 0.035; float up = exp(-length(vW - vec3(0.0, 5.2, 0.0)) * 0.55) * max(0.0, -N.y * 0.4 + 0.6); c += luz(0.16 * up) * step(2.0, vW.y); }
      gl_FragColor = vec4(min(c, vec3(1.5)), 1.0); ${ctx.shaders.OUTPUT} }` });
  // ── las columnas: un perfil fino y 17 bombillas cada una
  const L = [], LC = [], CG = new THREE.Group(), NB = 17, bp = new Float32Array(N_COL * NB * 3), bk = new Float32Array(N_COL * NB * 2);
  for (let i = 0; i < N_COL; i++) { const a = i / N_COL * Math.PI * 2, x = Math.sin(a) * (R_COL + 0.10), z = Math.cos(a) * (R_COL + 0.10), g = new THREE.PlaneGeometry(2, H_COL).translate(0, Y_PIT + H_COL / 2, 0), n = g.attributes.normal; for (let q = 0; q < 4; q++) { n.setXYZ(q, g.attributes.position.getX(q), x, z); g.attributes.position.setX(q, 0); } LC.push(g);
    for (let j = 0; j < NB; j++) { const o = i * NB + j, h = (j + 0.6) / NB; bp.set([Math.sin(a) * R_COL, Y_PIT + h * H_COL, Math.cos(a) * R_COL], o * 3); bk.set([i, h], o * 2); } }
  // ── cables de luz: salen de debajo del plato, en seis haces, y se arrastran por el agua
  for (let b = 0; b < 6; b++) for (let k = 0; k < 7; k++) { const a0 = (b + 0.5) / 6 * Math.PI * 2 + (k - 3) * 0.030, a1 = a0 + (k - 3) * 0.045 + (rnd() - 0.5) * 0.10, r1 = 5.6 + rnd() * 2.2, P = (a, r, y) => new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
    const c = new THREE.CatmullRomCurve3([P(a0, R_DISC + 0.02, -0.12), P(a0, R_DISC + 0.40 + 0.05 * (k % 3), -0.02 + 0.10 * (k % 2)), P((a0 * 2 + a1) / 3, R_DISC + 0.98 + 0.06 * (k % 3), -0.62), P((a0 + a1) / 2, R_DISC + 1.5, Y_PIT + 0.03), P(a1, r1 + 0.4, Y_PIT - 0.06)]); const g = new THREE.TubeGeometry(c, 44, 0.021, 6); g.userData.k = k % 3 === 2 ? 2 : 1; L.push(g); }
  const fix = new THREE.Mesh(merge(L), metal); fix.frustumCulled = false; G.add(fix, CG); // los postes: tiras que siempre miran a la cámara, con el borde fundido (a esta distancia una arista recta haría escalera)
  const post = new THREE.Mesh(merge(LC), new THREE.ShaderMaterial({ uniforms: shared(S), transparent: true, side: THREE.DoubleSide, depthWrite: false,
    vertexShader: `${ENVGL} varying float vX, vP; varying vec3 vW; void main() { vec3 b = (modelMatrix * vec4(normal.y, position.y, normal.z, 1.0)).xyz; vec2 f = normalize(cameraPosition.xz - b.xz), r = vec2(f.y, -f.x); vX = normal.x * 0.16; b.xz += r * vX - f * 0.03; vW = b; vP = paso(b); gl_Position = projectionMatrix * viewMatrix * vec4(b, 1.0); }`,
    fragmentShader: `precision highp float; ${ENVGL} varying float vX, vP; varying vec3 vW; void main() { float x = abs(vX), w = max(fwidth(vX), 0.002); float a = (1.0 - smoothstep(0.10 - w, 0.10 + w, x)) * smoothstep(0.2, 0.9, vP); vec3 V = normalize(cameraPosition - vW); vec3 c = envL(normalize(vec3(V.x, 0.15, V.z)), 4.0) * 0.05 + luz(0.10 * (1.0 - smoothstep(0.004, 0.004 + w, abs(x - 0.088)))); gl_FragColor = vec4(c, a); ${ctx.shaders.OUTPUT} }` })); post.renderOrder = 2; post.frustumCulled = false; CG.add(post);
  const BU = { ...shared(S), uPx: { value: 1000 } };
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(bp, 3)); bg.setAttribute('aB', new THREE.BufferAttribute(bk, 2));
  const bulbs = new THREE.Points(bg, new THREE.ShaderMaterial({ uniforms: BU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `${ENVGL} attribute vec2 aB; uniform float uPx; varying float vI; void main() { vec4 m = viewMatrix * modelMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * m; vI = colK(aB.x, aB.y) * smoothstep(0.5, 2.0, -m.z) * paso((modelMatrix * vec4(position, 1.0)).xyz); gl_PointSize = clamp(uPx * 0.75 * projectionMatrix[1][1] / -m.z * 0.5, 3.0, 260.0); }`,
    fragmentShader: `precision highp float; ${ENVGL} varying float vI; void main() { float r = length(gl_PointCoord - 0.5) * 2.0, e = fwidth(r); float i = (1.0 - smoothstep(0.20 - e, 0.20 + e, r)) * 1.25 + exp(-r * r * 9.0) * 0.16 + exp(-r * 3.4) * 0.07 * (1.0 - smoothstep(0.7, 1.0, r)); gl_FragColor = vec4(luz(i * vI * 1.35), 1.0); ${ctx.shaders.OUTPUT} }` })); bulbs.frustumCulled = false; bulbs.renderOrder = 4; CG.add(bulbs);

  // ── la máquina: disco de luz, collar de metal, brazos y cables que cuelgan. Baja y sube despacio sobre ella
  const M = new THREE.Group(); G.add(M); const Q = [], tor = (r, t, y) => { const g = new THREE.TorusGeometry(r, t, 10, 96).rotateX(Math.PI / 2).translate(0, y, 0); Q.push(g); };
  tor(1.62, 0.070, 0.02); tor(1.82, 0.030, 0.16); tor(2.75, 0.045, 0.55); tor(2.75, 0.030, 0.85);
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, A = new THREE.Vector3(Math.sin(a) * 1.65, 0.06, Math.cos(a) * 1.65), B = new THREE.Vector3(Math.sin(a) * 2.75, 0.62, Math.cos(a) * 2.75); Q.push(new THREE.TubeGeometry(new THREE.LineCurve3(A, B), 1, 0.036, 8)); Q.push(new THREE.BoxGeometry(0.24, 0.34, 0.20).rotateY(a).translate(Math.sin(a) * 2.75, 0.70, Math.cos(a) * 2.75)); }
  for (let i = 0; i < 26; i++) { const a = rnd() * Math.PI * 2, a1 = a + (rnd() - 0.5) * 0.9, r0 = 1.5 + rnd() * 1.3, P = (an, r, y) => new THREE.Vector3(Math.sin(an) * r, y, Math.cos(an) * r), sag = 0.15 + rnd() * 0.75; const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([P(a, r0, 0.3), P(a, r0 + 0.30, 0.15 - sag * 0.5), P((a + a1) / 2, r0 + 0.75, 0.25 - sag), P(a1, 3.0, 0.9), P(a1, 2.6, 2.6), P(a1, 1.4, 7.5)]), 110, 0.017 + 0.009 * rnd(), 6); g.userData.k = i % 4 === 0 ? 1 : 2; Q.push(g); }
  const maq = new THREE.Mesh(merge(Q), metal); maq.frustumCulled = false; M.add(maq);
  const DU = { ...shared(S), uK: { value: 1 } };
  const lamp = new THREE.Mesh(new THREE.CircleGeometry(1.58, 96).rotateX(Math.PI / 2), new THREE.ShaderMaterial({ uniforms: DU, side: THREE.DoubleSide, vertexShader: 'varying vec3 vP, vW, vN; void main() { vP = position; vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }',
    fragmentShader: `precision highp float; ${ENVGL} varying vec3 vP, vW; uniform float uK; void main() { float r = length(vP.xz) / 1.58, n = textureLod(uNoise, vP.xz * 0.12 + uT * 0.01, 1.0).r; float s = step(cameraPosition.y, vW.y); float w = fwidth(r) + 1e-4, g = r * 9.0, l = abs(fract(g) - 0.5) / 9.0, A = atan(vP.x, vP.z) * 24.0 / 6.2831853, la = abs(fract(A) - 0.5) / 24.0 * 6.2831853 * r;      // lente de anillos, como la de un foco de teatro
      float i = uK * (0.50 + 0.55 * exp(-r * r * 3.0) + 0.16 * n) * (1.0 - 0.22 * (1.0 - smoothstep(0.004, 0.004 + w, 0.0555 - l))) * (1.0 - 0.18 * (1.0 - smoothstep(0.003, 0.003 + w, la)) * step(0.18, r)) * (1.0 - 0.6 * smoothstep(0.90, 1.0, r)); gl_FragColor = vec4(luz(i) * s, 1.0); ${ctx.shaders.OUTPUT} }` })); lamp.frustumCulled = false; M.add(lamp);

  // ── haces: diez cañones desde el collar. Finos, fríos, lentos; en los tramos fuertes barren
  const NF = 12, from = new Float32Array(NF * 3), to = new Float32Array(NF * 3), cK = new Float32Array(NF), g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const aF = new THREE.InstancedBufferAttribute(from, 3), aT = new THREE.InstancedBufferAttribute(to, 3), aK = new THREE.InstancedBufferAttribute(cK, 1); for (const a of [aF, aT, aK]) a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aF', aF); g.setAttribute('aT', aT); g.setAttribute('aI', aK); g.instanceCount = NF;
  const FU = { ...shared(S), uK: { value: 1 } };
  const beams = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: FU, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 aF, aT; attribute float aI; varying vec2 vU; varying vec3 vI, vQ; void main() { vec3 A = aF, B = aT, D = B - A; float L = length(D); D /= L; float s = position.y; vec3 P = A + D * L * s, C = normalize(cross(D, cameraPosition - P)); float w = mix(0.05, 0.045 * L + 0.05, s); vU = vec2(position.x, s); vI = vec3(aI, pow(max(dot(normalize(cameraPosition - A), D), 0.0), 12.0), smoothstep(1.0, 4.5, distance(P, cameraPosition))); vQ = P; gl_Position = projectionMatrix * viewMatrix * vec4(P + C * position.x * w, 1.0); }`,
    fragmentShader: `precision highp float; ${ENVGL} varying vec2 vU; varying vec3 vI, vQ; uniform float uK; void main() { float x = 1.0 - vU.x * vU.x; x *= x * x; float s = vU.y, f = (1.0 - s) * (0.16 + 0.84 * exp(-s * 2.6)) * smoothstep(0.0, 0.02, s), n = textureLod(uNoise, vQ.xy * 0.10 + vec2(uT * 0.012, vQ.z * 0.07), 1.0).r; gl_FragColor = vec4(luz(x * f * vI.x * uK * vI.z * (0.30 + 0.9 * n) * (0.75 + 1.1 * vI.y)), 1.0); ${ctx.shaders.OUTPUT} }` })); beams.frustumCulled = false; beams.renderOrder = 5; G.add(beams);

  // ── HUMO: nubes grandes y blandas que se encienden con lo que tienen detrás. Pocas, para no cargar el móvil
  const NS = 14, sp = new Float32Array(NS * 4), sk = new Float32Array(NS * 4), sg = new THREE.InstancedBufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); sg.setIndex([0, 1, 2, 0, 2, 3]);
  for (let i = 0; i < NS; i++) { const low = i < 9, a = (i / (low ? 9 : 5) + rnd() * 0.08) * Math.PI * 2, r = low ? 5.2 + rnd() * 1.6 : 11 + rnd() * 3; sp.set([a, r, low ? -0.45 + rnd() * 0.35 : 2.5 + rnd() * 2, low ? 2.1 + rnd() * 0.8 : 5.5 + rnd() * 2], i * 4); sk.set([rnd(), rnd(), low ? 0.40 : 0.75, low ? 1 : 0.30], i * 4); }
  sg.setAttribute('s0', new THREE.InstancedBufferAttribute(sp, 4)); sg.setAttribute('s1', new THREE.InstancedBufferAttribute(sk, 4)); sg.instanceCount = NS;
  const HU = { ...shared(S), uK: { value: 1 } };
  const smoke = new THREE.Mesh(sg, new THREE.ShaderMaterial({ uniforms: HU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 s0, s1; uniform float uT; varying vec2 vU; varying vec4 vS; varying vec3 vW; void main() { float a = s0.x + uT * 0.018 * (0.6 + s1.x); vec3 P = vec3(sin(a) * s0.y, s0.z, cos(a) * s0.y), F = normalize(cameraPosition - P), X = normalize(cross(vec3(0.0, 1.0, 0.0), F)), Y = cross(F, X); vU = position.xy; vW = P + X * position.x * s0.w * 1.5 + Y * position.y * s0.w * s1.z; vS = vec4(s1.x, s1.y, smoothstep(0.8, 4.0, distance(P, cameraPosition)), s1.w); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
    fragmentShader: `precision highp float; ${ENVGL} varying vec2 vU; varying vec4 vS; varying vec3 vW; uniform float uK; void main() { float r = dot(vU, vU); if (r > 1.0) discard; vec2 q = vU * 0.20 + vS.xy; float n = textureLod(uNoise, q + vec2(uT * 0.010, -uT * 0.006), 1.0).r, m = textureLod(uNoise, q * 2.3 + (n - 0.5) * 0.15 - vec2(uT * 0.013, 0.0), 1.0).g; float den = smoothstep(0.28, 0.95, n * 0.65 + m * 0.45) * (1.0 - r) * (1.0 - r); vec3 V = normalize(cameraPosition - vW); vec3 c = envL(normalize(-V + vec3(0.0, 0.20, 0.0)), 3.6) * 0.85 + luz(0.20) * vS.w * exp(-max(vW.y + 1.1, 0.0) * 0.8); gl_FragColor = vec4(c * den * vS.z * uK, 1.0); ${ctx.shaders.OUTPUT} }` })); smoke.frustumCulled = false; smoke.renderOrder = 3; G.add(smoke);
  const smooth = (x) => x * x * (3 - 2 * x);
  return { G, CG, M, BU, FU, DU, HU, smoke,
    /** e: energía del tramo 0..1 · q: cuánto se mueve (0 con «reducir movimiento») */
    update(t, e, beat, q) {
      M.position.y = 5.3 + (S.up || 0) + 0.30 * Math.sin(t * 0.23) * q; M.rotation.set(0.07 * Math.sin(t * 0.19) * q, t * 0.02 * q, 0.07 * Math.cos(t * 0.16) * q);
      const mode = Math.floor(t / 16) % 3, u = Math.min(1, (t % 16) / 3), w = (m, i) => { const a = i / NF * Math.PI * 2; if (m === 0) return [Math.sin(a) * 3.35, -0.5, Math.cos(a) * 3.35]; if (m === 1) { const b = a + 0.5 * Math.sin(t * 0.3); return [Math.sin(b) * 13, -1, Math.cos(b) * 13]; } const b = a + t * (0.10 + 0.25 * e), r = 6.5 + 2 * Math.sin(t * 0.4 + i * 2); return [Math.sin(b) * r, -1.1, Math.cos(b) * r]; };
      for (let i = 0; i < NF; i++) { const a = i / NF * Math.PI * 2; from[i * 3] = Math.sin(a) * 2.75; from[i * 3 + 1] = M.position.y + 0.55; from[i * 3 + 2] = Math.cos(a) * 2.75; const A = w((mode + 2) % 3, i), B = w(mode, i), k = smooth(u); for (let j = 0; j < 3; j++) to[i * 3 + j] = A[j] + (B[j] - A[j]) * k; cK[i] = (0.5 + 0.5 * e) * (0.75 + 0.5 * beat * (i % 2)); }
      aF.needsUpdate = aT.needsUpdate = aK.needsUpdate = true;
    } };
}

/** Confeti del final: papelitos que caen girando desde los aros. Todo en la tarjeta gráfica (una sola llamada). */
export function createConfeti(ctx, world, S, n = 900) {
  const { THREE } = ctx; const rnd = ctx.rng(5); const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1.7, 0, 1, -1.7, 0, 1, 1.7, 0, -1, 1.7, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const a = new Float32Array(n * 4), b = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const r = Math.sqrt(rnd()) * 7.5, t = rnd() * 6.2832; a.set([Math.sin(t) * r, rnd(), Math.cos(t) * r, rnd()], i * 4); b.set([rnd(), rnd(), rnd(), rnd()], i * 4); }
  g.setAttribute('a0', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('a1', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = n;
  const U = { uF: { value: -1 }, uZ: S.U.uZ, uZ2: S.U.uZ2, uEnv: { value: S.env } };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: U, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 a0, a1; uniform float uF; varying vec3 vN; varying float vC; void main() { float t = uF - a0.y * 6.0 + 2.6 * step(0.5, a1.w) * step(a0.y, 0.6), v = 1.15 + 0.6 * a1.x, y = 8.0 - v * max(t, 0.0), fl = -1.10 + 0.012; if (length(a0.xz) < 3.3) fl = 0.012; float land = step(y, fl); y = max(y, fl); float q = land > 0.5 ? 0.0 : t; vec3 ax = normalize(vec3(a1.y - 0.5, 0.3, a1.z - 0.5)); float an = q * (3.0 + 5.0 * a1.w) + a1.x * 6.0, c = cos(an), s = sin(an);
      vec3 p = position * 0.021, n = vec3(0.0, 0.0, 1.0); if (land > 0.5) { p = p.xzy; n = n.xzy; float w = a1.w * 6.28; p.xz = mat2(cos(w), sin(w), -sin(w), cos(w)) * p.xz; } else { p = p * c + cross(ax, p) * s + ax * dot(ax, p) * (1.0 - c); n = n * c + cross(ax, n) * s + ax * dot(ax, n) * (1.0 - c); }
      vec3 w = vec3(a0.x + 0.25 * sin(q * 1.3 + a1.y * 20.0), y, a0.z + 0.25 * cos(q * 1.1 + a1.z * 20.0)) + p * step(0.0, t); vN = n; vC = a1.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(w, 1.0); if (t < 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
    fragmentShader: `precision highp float; varying vec3 vN; varying float vC; uniform vec3 uZ, uZ2; void main() { vec3 c = vC < 0.35 ? uZ : vC < 0.6 ? uZ2 : vC < 0.8 ? vec3(1.0, 0.72, 0.25) : vec3(0.9); vec3 N = normalize(vN); gl_FragColor = vec4(c * (0.16 + 0.75 * pow(abs(dot(N, normalize(vec3(0.3, 0.8, 0.5)))), 1.5)), 1.0); ${ctx.shaders.OUTPUT} }` }));
  m.frustumCulled = false; m.visible = false; world.add(m);
  return { update(fa) { m.visible = fa >= 0; U.uF.value = fa; } };
}
