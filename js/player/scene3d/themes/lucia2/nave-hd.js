// RITMUP · la nave de Lucía humana, con paredes nítidas (1 ene 2027). Nacho: «hay que cuidar bien las texturas de las paredes, es muy cutre».
// La luz horneada se queda (nave-hd.py la limpia del dibujo del material). La chapa es ondulada en la malla, con planchas distintas que se solapan; el hormigón, a 2 mm.
// El ondulado y los bultos reciben la luz de donde viene: los tubos, los focos del suelo, las lámparas y el ventilador. Solo se usa en su clase; «Lucía» sigue igual.
const VERT = /* glsl */ `attribute vec2 aUv, aT; attribute vec3 aTu, aTv; attribute float aH; varying vec3 vP, vW, vN, vTu, vTv; varying vec2 vUv, vT; varying float vH;
void main() { vP = position; vUv = aUv; vT = aT; vTu = aTu; vTv = aTv; vH = aH; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normal; gl_Position = projectionMatrix * viewMatrix * w; }`;
const COMUN = /* glsl */ `uniform sampler2D uLuzN, uHor; uniform vec3 uLkl; vec3 hT = vec3(1.0); float hS = 0.0;
float h1(float a, float b) { return fract(sin(a * 127.1 + b * 311.7) * 43758.5453); }
// de dónde viene la luz de zona en este punto: los tubos más cercanos y el foco del suelo. Devuelve cuánto cambia por el relieve y el brillo
vec2 zona(vec3 P, vec3 Ng, vec3 N, vec3 V, float ex) { float s = P.x < 0.0 ? -1.0 : 1.0, k0 = clamp(floor((P.y - 1.02) / 2.6 + 0.5), 1.0, 3.0), a = 1e-4, b = 0.0, e = 0.0;
  for (int i = -1; i < 2; i++) { float y = 1.02 + 2.6 * (k0 + float(i)); vec3 l = vec3(s * 1.62, y, clamp(P.z, 0.2, 3.5)) - P; float d = dot(l, l); l *= inversesqrt(d); float w = 1.0 / (d + 0.3); a += w * max(dot(Ng, l), 0.06); b += w * max(dot(N, l), 0.0);
    float zr = clamp(P.z + reflect(-V, N).z / max(length(reflect(-V, N).xy), 0.15) * sqrt(d), 0.2, 3.5); vec3 m = normalize(vec3(s * 1.62, y, zr) - P); e += w * pow(max(dot(N, normalize(m + V)), 0.0), ex); }
  { float y = 2.15 + 2.9 * floor((P.y - 2.15) / 2.9 + 0.5); vec3 l = vec3(s * 3.68, y, 0.17) - P; float d = dot(l, l); l *= inversesqrt(d); float w = 0.55 / (d + 0.4); a += w * max(dot(Ng, l), 0.06); b += w * max(dot(N, l), 0.0); e += 0.5 * w * pow(max(dot(N, normalize(l + V)), 0.0), ex); }
  return vec2(b, e) / a; }
float calida(vec3 P, vec3 Ng, vec3 N) { float y = P.y < 4.8 ? 3.35 : P.y < 9.15 ? 6.25 : 12.05; vec3 l = normalize(vec3(P.x < 0.0 ? -2.95 : 2.95, y, 4.35) - P); return mix(1.0, max(dot(N, l), 0.0) / max(dot(Ng, l), 0.25), 0.75); }
vec3 relieve(vec3 t, vec3 Ng, vec3 N, vec3 V, float ex, float br) { vec2 z = zona(vP, Ng, N, V, ex); vec3 f = normalize(uFanL - vP); hS = br * z.y; return t * vec3(calida(vP, Ng, N), mix(1.0, z.x, 0.88), min(mix(0.25, 1.0, smoothstep(-0.1, 0.5, dot(N, f))) * (0.35 + 0.65 * max(dot(N, f), 0.0) / max(dot(Ng, f), 0.16)), 2.6)); }
vec4 hormi(vec2 q) { float m = smoothstep(0.42, 0.58, textureLod(uGobo, q * vec2(0.11, 0.05) + 0.17, 2.0).r); vec2 r = vec2(0.381 - q.x, q.y); const float e = 1.5 / 1024.0;      // las tablas van en horizontal: la segunda copia, en espejo y corrida, casa sola
  vec3 a = texture2D(uHor, q).rgb, b = texture2D(uHor, r).rgb; vec2 g = vec2(texture2D(uHor, q + vec2(e, 0.0)).g, texture2D(uHor, q + vec2(0.0, e)).g) - a.g, k = vec2(texture2D(uHor, r + vec2(e, 0.0)).g, texture2D(uHor, r + vec2(0.0, e)).g) - b.g; k.x = -k.x; return vec4(mix(a.r, b.r, m) * 2.0, mix(g, k, m), mix(a.b, b.b, m)); }
`;
const PARED = /* glsl */ `varying vec2 vT; varying vec3 vTu, vTv; varying float vH; uniform sampler2D uChA, uChN;
vec3 pared(out vec3 N, vec3 V) { vec3 t = texture2D(uLuzN, vUv).rgb; t *= t * uLkl; vec3 Ns = normalize(vN), U = normalize(vTu), W = normalize(vTv), Ng = cross(U, W); if (dot(Ng, Ns) < 0.0) Ng = -Ng;
#ifdef CHAPA
  vec2 gx = dFdx(vT), gy = dFdy(vT); float fi = step(1.6, vT.y), pl = floor(vT.x), r1 = h1(pl, fi), r2 = h1(pl + 7.0, fi * 3.0 + 1.0); vec2 q = vec2(vT.x, vT.y * (r2 > 0.5 ? 1.0 : -1.0) + r1 * 5.0); gx.y *= r2 > 0.5 ? 1.0 : -1.0; gy.y *= r2 > 0.5 ? 1.0 : -1.0;
  vec3 a = textureGrad(uChA, q, gx, gy).rgb, n = textureGrad(uChN, q, gx, gy).rgb; a *= a * 2.6; n.xy = (n.xy - 0.5) * 3.2; n.y *= r2 > 0.5 ? 1.0 : -1.0;
  float ox = smoothstep(0.42, 0.72, textureLod(uGobo, vec2(vT.x * 0.23 + r1, vT.y * 0.10 + 0.4), 1.0).r + 0.10 * (r1 - 0.5)), go = smoothstep(0.35, 0.75, textureLod(uGobo, vec2(vT.x * 1.9, vT.y * 0.05 + fi * 0.37), 1.0).r);
  float jn = vT.y - 1.6, ch = jn < 0.0 ? 1.0 : exp(-jn * 1.1); a = mix(a, a * vec3(1.15, 0.66, 0.38), 0.75 * ox); a *= 1.0 - 0.38 * go * ch; a *= mix(0.74, 1.16, r2);
  float ao = mix(0.62, 1.06, smoothstep(-0.014, 0.012, vH)) * (1.0 - 0.45 * smoothstep(-0.030, -0.001, jn) * step(jn, 0.0));      // los valles de la onda y la sombra del solape
  N = normalize(Ns + (n.x * U + n.y * W) * 0.8);
  { vec2 c = vec2((fract(vT.x * 4.0 + 0.5) - 0.5) * 0.375, (abs(fract(vT.y / 0.8 + 0.06) - 0.5) - 0.5) * 1.2); float r = length(c), d = smoothstep(0.0105, 0.0085, r); N = normalize(mix(N, normalize(Ng * 0.0075 + U * c.x + W * c.y), d)); a = mix(a * (1.0 - 0.5 * smoothstep(0.022, 0.010, r)), vec3(0.95, 0.92, 0.88), d); }      // tornillos
  float ru = clamp(n.z + 0.25 * ox, 0.2, 1.0); hT = a * ao; return relieve(t, Ng, N, V, mix(70.0, 9.0, ru), mix(1.5, 0.16, ru) * ao);
#else
  vec4 c = hormi(vT); float ch = textureLod(uGobo, vec2(vT.x * 1.1, vT.y * 0.07), 1.0).r, z = vP.z; vec3 a = vec3(c.x) * mix(vec3(1.0), vec3(0.96, 0.99, 1.04), 0.5);
  a *= 1.0 - 0.42 * smoothstep(0.35, 0.75, ch) * (0.35 + 0.65 * smoothstep(0.2, 1.15, z)); a *= mix(0.55, 1.0, smoothstep(0.0, 0.34, z + 0.10 * ch));      // churretes desde arriba y mugre abajo
  N = normalize(Ng - (c.y * U + c.z * W) * 2.6);
  { float x = (fract(vT.x / 1.25) - 0.5) * 2.7, d = smoothstep(0.006, 0.003, abs(x)); a *= 1.0 - 0.6 * d; }      // junta entre paños
  hT = a; return relieve(t, Ng, N, V, mix(40.0, 8.0, c.w), 0.10);
#endif
}
`;
const PIEZA = /* glsl */ `vec3 bicu(sampler2D m, vec2 uv) { const float S = 2048.0; vec2 x = uv * S - 0.5, f = fract(x); x -= f; vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0; w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0; w3 = f * f * f / 6.0; w2 = 1.0 - w0 - w1 - w3; vec2 a = w0 + w1, b = w2 + w3, p = (x - 0.5 + w1 / a) / S, q = (x + 1.5 + w3 / b) / S;
  return (textureLod(m, p, 0.0).rgb * a.x + textureLod(m, vec2(q.x, p.y), 0.0).rgb * b.x) * a.y + (textureLod(m, vec2(p.x, q.y), 0.0).rgb * a.x + textureLod(m, q, 0.0).rgb * b.x) * b.y; }
vec3 pieza(out vec3 N) { vec3 g = fwidth(vUv.xyx) * 2048.0, t = max(g.x, g.y) < 1.2 ? bicu(uMap, vUv) : texture2D(uMap, vUv).rgb; t *= t * uKl; N = normalize(vN); vec3 n = abs(N); vec2 q = n.x > n.y && n.x > n.z ? vP.yz : n.y > n.z ? vP.xz : vP.xy; vec3 c = texture2D(uHor, q * 1.3).rgb; float r = textureLod(uGobo, q * vec2(0.9, 0.35), 1.0).r;
  hT = vec3(mix(0.70, 1.30, smoothstep(0.30, 0.72, c.r))) * mix(vec3(1.0), vec3(1.10, 0.74, 0.50), 0.6 * smoothstep(0.50, 0.78, r)); return t; }
`;
const SUELO = /* glsl */ `vec3 suelo() { vec2 a = vec2((vP.y + 8.5) / 23.5, (vP.x + 4.3) / 8.6); vec3 t = texture2D(uLuzN, uRecS.xy + a * uRecS.zw).rgb; t *= t * uLkl; vec4 c = hormi(vP.yx * 0.4); hT = vec3(mix(1.0, c.x, 0.8)); hG = c.zy; return t; }
`;

export async function crear(ctx, U, base) {
  const { THREE } = ctx, ani = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy());
  const tex = (n, rep) => new Promise((res, rej) => new THREE.TextureLoader().load(base + n + '.webp', (t) => { t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.anisotropy = ani; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; res(t); }, undefined, () => rej(new Error(n))));
  const [J, luz, cA, cN, ho] = await Promise.all([fetch(base + 'nave-hd.json').then((r) => { if (!r.ok) throw new Error('nave-hd.json'); return r.json(); }), tex('luz-nave'), tex('chapa', 1), tex('chapa-n', 1), tex('hormigon', 1)]);
  luz.generateMipmaps = false; luz.minFilter = THREE.LinearFilter; const [LW, LH] = J.luz, R = (k, u, v) => { const r = J.rec[k]; return [(r[0] + u * r[2]) / LW, (r[1] + v * r[3]) / LH]; }, rs = J.rec.suelo;
  Object.assign(U, { uLuzN: { value: luz }, uChA: { value: cA }, uChN: { value: cN }, uHor: { value: ho }, uLkl: { value: new THREE.Vector3(...J.kl) }, uRecS: { value: new THREE.Vector4(rs[0] / LW, rs[1] / LH, rs[2] / LW, rs[3] / LH) } });
  const Y0 = -8.5, YB = 15, HW = 4.1, ZE = 6.3, ZR = 7.7, LR = Math.hypot(HW + 0.2, ZR - ZE), HT = 2 * LR + 2 * (ZE - 1.15), NP = J.perfil.length, OND = 0.78;
  const malla = (L) => { const g = new THREE.BufferGeometry(); for (const [n, c] of [['position', 3], ['normal', 3], ['aUv', 2], ['aT', 2], ['aTu', 3], ['aTv', 3], ['aH', 1]]) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(L[n]), c)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(L.ix), 1)); return g; };
  const nueva = () => ({ position: [], normal: [], aUv: [], aT: [], aTu: [], aTv: [], aH: [], ix: [] });
  // una pared de chapa: pu(u) = punto de abajo, tv = hacia arriba, N = hacia dentro; la onda sale del perfil
  const chapa = (L, { o: O, tu, tv, N, largo, alto, luz: lz, tope }) => { const col = Math.ceil(largo / J.ancho * NP), jn = 1.6 * J.ancho, a = L.position.length / 3, filas = (h) => h > jn + 0.05 ? [[0, 0], [jn, 0], [jn - 0.001, 0.007], [h, 0.007]] : [[0, 0], [h * 0.5, 0], [h * 0.5, 0], [h, 0]];
    for (let i = 0; i <= col; i++) { const u = Math.min(largo, i / NP * J.ancho), k = i % NP, h = J.perfil[k] * OND, pe = J.pend[k] * OND, H = tope ? tope(u) : alto, n = new THREE.Vector3().copy(N).addScaledVector(tu, pe).normalize();
      for (const [v, sal] of filas(H)) { const p = new THREE.Vector3().copy(O).addScaledVector(tu, u).addScaledVector(tv, v).addScaledVector(N, h + sal); L.position.push(p.x, p.y, p.z); L.normal.push(n.x, n.y, n.z); L.aUv.push(...lz(u, v)); L.aT.push(u / J.ancho, v / J.ancho + (sal ? 0.0008 : -0.0008)); L.aTu.push(tu.x, tu.y, tu.z); L.aTv.push(tv.x, tv.y, tv.z); L.aH.push(h); }
      if (i < col) for (let f = 0; f < 3; f++) { const q = a + i * 4 + f; L.ix.push(q, q + 4, q + 1, q + 1, q + 4, q + 5); } } };
  const V = (x, y, z) => new THREE.Vector3(x, y, z), Lc = nueva(), Lh = nueva(), q1 = (L, P, N, tu, tv, uv, t) => { const a = L.position.length / 3; P.forEach((p, i) => { L.position.push(...p); L.normal.push(...N); L.aTu.push(...tu); L.aTv.push(...tv); L.aUv.push(...uv[i]); L.aT.push(...t[i]); L.aH.push(0); }); return a; };
  for (const s of [-1, 1]) { const des = (a) => (s < 0 ? a : HT - a) / HT;
    chapa(Lc, { o: V(s * 4.285, Y0, 1.15), tu: V(0, 1, 0), tv: V(0, 0, 1), N: V(-s, 0, 0), largo: YB - Y0, alto: ZE - 1.15, luz: (u, v) => R('casco', u / 23.5, des(v)) });
    const tv = V(-s * (HW + 0.2), 0, ZR - ZE).divideScalar(LR); chapa(Lc, { o: V(s * (HW + 0.2), Y0, ZE), tu: V(0, 1, 0), tv, N: V(-s * (ZR - ZE), 0, -(HW + 0.2)).divideScalar(LR), largo: YB - Y0, alto: LR, luz: (u, v) => R('casco', u / 23.5, des(ZE - 1.15 + v)) });
    const k = s < 0 ? 'bajoI' : 'bajoD', x = s * 4.17, P = [[x, Y0, 0], [x, YB, 0], [x, YB, 1.15], [x, Y0, 1.15]], a = q1(Lh, P, [-s, 0, 0], [0, 1, 0], [0, 0, 1], P.map((p) => R(k, (p[1] - Y0) / 23.5, p[2] / 1.15)), P.map((p) => [p[1] / 2.16 * -s, p[2] / 2.16 + (s < 0 ? 0.03 : 0.47)])); Lh.ix.push(a, a + 1, a + 2, a, a + 2, a + 3); }
  chapa(Lc, { o: V(-4.3, Y0 - 0.02, 0), tu: V(1, 0, 0), tv: V(0, 0, 1), N: V(0, 1, 0), largo: 8.6, alto: ZR, tope: (u) => ZR - (ZR - ZE) * Math.abs(u - 4.3) / 4.3, luz: (u, v) => R('frente', u / 8.6, v / 7.7) });
  const quita = new Set(J.quita), frag = (F, k) => { const S = (a, b) => { if (!F.includes(a)) throw new Error('nave-hd: no encaja ' + a.slice(0, 40)); F = F.replace(a, () => b); }, ini = 'vec3 t = texture2D(uMap, vUv).rgb; t *= t * uKl; vec3 N = normalize(vN), V = uCamS - vP; float dist = length(V); V /= dist;';
    S('vec3 aire() {', COMUN + (k === 'pared' ? PARED : k === 'piezas' ? PIEZA : 'uniform vec4 uRecS; vec2 hG = vec2(0.0);\n' + SUELO) + 'vec3 aire() {');
    S(ini, 'vec3 N, V = uCamS - vP; float dist = length(V); V /= dist; vec3 t = ' + (k === 'pared' ? 'pared(N, V);' : k === 'piezas' ? 'pieza(N);' : 'suelo(); N = vec3(0.0, 0.0, 1.0);'));
    S('  vec3 Lf = normalize(uFanL - vP);', `  col = col * hT + zc * t.g * uNk.y * hS; vec3 Lf = normalize(uFanL - vP);`); if (k === 'suelo') S('vec2 rip = (vec2(n1, n2) - 0.2) * mix(0.030, 0.004, w)', 'vec2 rip = (vec2(n1, n2) - 0.2) * mix(0.030, 0.004, w) + hG * mix(0.35, 0.02, w)'); return F; };
  return { frag, monta(M, mk, G) {      // M: las mallas de siempre · mk(defines, frag, vert): un material como los suyos
    const g0 = M.piezas.geometry, I = g0.index.array, P = g0.attributes.position, ix = new Uint32Array(I.length - quita.size * 3); let n = 0; for (let t = 0; t < I.length / 3; t++) if (!quita.has(t)) { ix[n++] = I[t * 3]; ix[n++] = I[t * 3 + 1]; ix[n++] = I[t * 3 + 2]; }
    for (const t of J.fondo) { const a = q1(Lh, [0, 1, 2].map((i) => { const j = I[t * 3 + i]; return [P.getX(j), P.getY(j), P.getZ(j)]; }), [0, -1, 0], [1, 0, 0], [0, 0, 1], [0, 1, 2].map((i) => { const j = I[t * 3 + i]; return R('fondo', (P.getX(j) + 4.3) / 8.6, P.getZ(j) / 7.7); }), [0, 1, 2].map((i) => { const j = I[t * 3 + i]; return [P.getX(j) / 2.16 + 0.3, P.getZ(j) / 2.16]; })); Lh.ix.push(a, a + 1, a + 2); }
    M.piezas.userData.g0 = g0; const g1 = new THREE.BufferGeometry(); for (const k in g0.attributes) g1.setAttribute(k, g0.attributes[k]); g1.setIndex(new THREE.BufferAttribute(ix, 1)); M.piezas.geometry = g1; M.casco.visible = false;
    for (const [L, d] of [[Lc, { CHAPA: 1 }], [Lh, {}]]) { const m = new THREE.Mesh(malla(L), mk(d, 'pared', VERT)); m.material.side = THREE.DoubleSide; m.frustumCulled = false; G.add(m); } } };
}
