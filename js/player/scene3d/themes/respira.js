// RITMUP · la pantalla de respirar (id 'respira'). Es la ayuda de los demás mundos y también un mundo que se elige. Como ayuda, se abre y se cierra sobre CUALQUIER mundo de la
// clase (scene3d.js → setAside) cuando notas que no estás respirando bien. Nacho, 20 dic: «la quiero como opción en todos los
// mundos 3D», «Lucía debe renderizarse en esa pantalla, no recortes».
//  · Lucía, la 3D de verdad (la carrera de lucia2.js, sin su nave), de frente como un espejo, a tu cadencia. Es humana
//    (respira-humana.js); la robot espera debajo y sale sola si la humana no carga o el móvil no puede con ella.
//  · A su alrededor, un anillo de luz que hace de pulmón: crece al coger aire (hielo) y encoge al soltarlo (brasa), entre dos
//    rayas finas que no se mueven: cuando llega a una, toca cambiar, y se ve venir. Un corte por pisada. Va con las pisadas de ella, no con un reloj: anillo, pecho y pies coinciden
//    (salvo si has medido tu ritmo: entonces manda el tuyo, exacto).
//  · Esa misma luz le da en la armadura y se ve en el suelo. El aire, unas motas: entran hacia ella y salen de ella.
// El encuadre lo pide la pantalla (evento 'frame' { cx, cy, r }, en fracciones del lienzo: centro y radio del anillo).
// Aquí no hay datos ni letras: van en js/player/respira.js, que lee breathBeat.live.
import { breathBeat } from '../../hud-lucia.js';

const CY = 0.97, R0 = 1.00, RZ = -0.34;       // centro, radio y fondo del anillo (m)
const R1 = 0.76;      // el anillo, vacío (× R0)
const HIELO = '#5CC4FF', BRASA = '#FF4A0A';   // coger · soltar (la brasa es el color de la marca)
const mixN = (a, b, k) => a + (b - a) * k;

// luz del anillo en un punto de su plano; soft = desenfoque (m). La usan el anillo y su reflejo en el suelo
const RING = /* glsl */ `
uniform float uLung, uR, uOf, uOn, uGap, uGuia;
uniform vec3 uCol, uCore;
const float PI = 3.14159265;
float e3(float x) { return x * x * (3.0 - 2.0 * x); }
vec3 ringLight(vec2 p, float soft) {
  float r = length(p), a = acos(clamp(-p.y / max(r, 1e-4), -1.0, 1.0)) / PI;        // 0 abajo · 1 arriba, por los dos lados
  float d = abs(r - uR), w = max(fwidth(r), 0.0005) + soft;
  float s = max(fwidth(a), 0.0005) + soft * 0.3;
  float lit = (0.42 + 0.58 * (1.0 - smoothstep(uLung - s, uLung + s, a))) * uOn;
  float cut = 1.0;                                                                      // un corte por pisada
  for (float q = 1.0; q < 6.0; q += 1.0) { if (q >= uOf) break; float g = abs(a - e3(q / uOf)) * PI * uR; cut = min(cut, smoothstep(uGap - w, uGap + w, g)); }
  cut = mix(cut, 1.0, clamp(soft * 9.0, 0.0, 1.0));
  float sh = 0.16 + soft, halo = (1.0 - smoothstep(uLung - sh, uLung + sh * 0.6, a)) * uOn;      // el resplandor, sin cuña
  float fino = 1.0 - smoothstep(0.0085 - w, 0.0085 + w, d), lleno = 1.0 - smoothstep(0.026 - w, 0.026 + w, d);
  vec3 c = uCol * fino * cut * mix(0.10, 0.22, uOn);
  c += mix(uCol, uCore, 1.0 - smoothstep(0.002, 0.024, d)) * lleno * cut * lit * 1.25;
  float g = min(abs(r - ${(R0 * 1.02).toFixed(3)}), abs(r - ${(R0 * R1).toFixed(3)}));                                               // los topes: lleno y vacío
  c += vec3(0.62, 0.70, 0.80) * (1.0 - smoothstep(0.004 - w, 0.004 + w, g)) * uGuia * (1.0 - clamp(soft * 30.0, 0.0, 1.0));
  c += uCol * halo * (exp(-d * 20.0) * 0.20 + exp(-d * 5.0) * 0.055);                     // el resplandor
  return c;
}`;

export const meta = { id: 'respira', name: 'Respirar', description: 'La ayuda para respirar, sobre cualquier mundo.' };

export async function createTheme(ctx) {
  const { THREE } = ctx, sc = ctx.scene, G = globalThis, damp = ctx.util.damp;

  // ── Lucía, sin su sala (mismo montaje que plato.js) ──
  const lroot = new THREE.Group(), camRootL = new THREE.Group();
  const rigL = { target: { position: new THREE.Vector3(), lookAt: new THREE.Vector3(), fov: 40, roll: 0, shift: new THREE.Vector2() }, settle: {}, bobScale: 0, snap() {}, window: { dist: 0, on: 0, bottom: -1, floorY: -1e9, shadowK: 0, shadow: new Float32Array(8) }, projectBase: () => 1 };
  const ctxL = Object.create(ctx, { root: { value: lroot }, cameraRoot: { value: camRootL }, rig: { value: rigL }, post: { value: { set() {}, pulse() {} } } });
  const con = (o, fn) => { const p = {}; for (const k in o) { p[k] = G[k]; G[k] = o[k]; } try { return fn(); } finally { for (const k in p) if (p[k] === undefined) delete G[k]; else G[k] = p[k]; } };
  // Lucía humana: se descarga a la vez que la robot. Con la calidad más baja o si ya se cayó hoy (memoria), ni se intenta
  const FALLO = 'ritmup.humana', hoy = new Date().toDateString(), lee = () => { try { const [d, k] = (localStorage.getItem(FALLO) || '').split('|'); return d === hoy ? +k || 0 : 0; } catch { return 0; } }, pon = (k) => { try { if (k) localStorage.setItem(FALLO, `${hoy}|${k}`); else localStorage.removeItem(FALLO); } catch { /* sin almacenamiento */ } };
  const mod = ctx.qualityLevel > 0 && lee() < 3 && !G.__LUCIA_ROBOT ? import('./respira-humana.js').then(async (m) => [m, await m.cargar(THREE)]).catch((e) => { console.warn('respira: sin Lucía humana', e); return null; }) : null;
  const g0 = { m: G.__LUCIA_MODEL, s: G.__LUCIA_SALA }; let lu;
  G.__LUCIA_MODEL = 6; G.__LUCIA_SALA = 'sin';
  try { lu = await (await import('./lucia2.js')).createTheme(ctxL); } finally { if (g0.m === undefined) delete G.__LUCIA_MODEL; else G.__LUCIA_MODEL = g0.m; if (g0.s === undefined) delete G.__LUCIA_SALA; else G.__LUCIA_SALA = g0.s; }
  sc.background = new THREE.Color(0x000000); sc.fog = null;
  const world = new THREE.Group(); ctx.root.add(world); world.add(lroot); lroot.position.y = -0.16;
  let body = null, ghost = null; lroot.traverse((o) => { if (o.isSkinnedMesh) { if (o.material?.uniforms?.uWav) ghost = o; else if (!body) body = o; } });
  if (!body) throw new Error('respira: Lucía sin cuerpo');
  const path = new Set(); for (let o = body; o && o !== lroot; o = o.parent) path.add(o);
  const hideRest = () => { for (let o = body.parent; o && o !== lroot.parent; o = o.parent) for (const c of o.children) if (!path.has(c)) c.visible = false; if (ghost) ghost.visible = false; };
  const bu = body.material.uniforms;
  // En cuanto está lista ocupa el sitio de la robot. Se la espera un poco para que salga ya vestida; con mala red, empieza la robot y se cambia después
  let hum = null, fin = false, t10 = 0; const sh = { v: body.material.vertexShader, f: body.material.fragmentShader };
  const viste = mod && mod.then(async (r) => { if (!r || fin) return; const h = await r[0].vestir({ ...ctx, cuerpo: lu._debug.body, root: world, renderer: ctx.renderer, camera: ctx.camera, scene: sc }, body, r[1], sh); if (fin) { h.dispose(); return; } hum = h; try { await h.compila(); } catch { /* se compila al pintar */ } if (!fin) h.ver(true); }).catch((e) => { console.warn('respira: sigue la robot', e); try { hum?.dispose(); } catch { /* nada */ } hum = null; });

  // ── la luz ──
  const U = { uLung: { value: 0 }, uR: { value: R0 }, uOf: { value: 3 }, uOn: { value: 0 }, uGuia: { value: 0 }, uGap: { value: 0.014 }, uCol: { value: new THREE.Color(HIELO) }, uCore: { value: new THREE.Color(1, 1, 1) } };
  const VW = 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';

  // la armadura refleja el anillo que tiene detrás (en el canto) y una pared blanca muy suave delante (en el volumen)
  { const m = body.material, a = 'vec3 envCol(vec3 d, float rough) { vec2 e = envRG(d, rough); return vec3(e.r * uWhiteK) + uZone * (e.g * uZoneK); }';
    if (m.fragmentShader.includes(a)) {
      m.fragmentShader = m.fragmentShader.replace(a, `uniform vec3 uRingC; uniform float uRingK;
        vec3 envCol(vec3 d, float rough) {
          float w = 0.09 + rough * 0.42, z = (d.z + 0.30) / w, up = smoothstep(-1.15, 1.0, d.y);
          vec3 c = uRingC * exp(-z * z) * uRingK * (0.45 + 0.55 * up) / (1.0 + rough * 1.6);
          c += vec3(0.92, 0.96, 1.0) * smoothstep(0.15 - rough * 0.4, 0.95, dot(d, normalize(vec3(-0.35, 0.62, 0.70)))) * 0.34;      // delante, arriba
          return c + vec3(0.016) * smoothstep(-0.3, 0.9, d.y); }`);
      m.uniforms.uRingC = U.uCol; m.uniforms.uRingK = { value: 1 }; m.needsUpdate = true;
    } else console.warn('respira: Lucía sin la luz del anillo'); }

  // ── el anillo ──
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 6.4), new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: VW,
    fragmentShader: `precision highp float; ${RING} varying vec3 vW;
      void main() {
        vec2 p = vW.xy - vec2(0.0, ${CY.toFixed(2)}); float r = length(p);
        vec3 c = ringLight(p, 0.0) * mix(0.55, 1.0, smoothstep(0.0, 0.42, vW.y)) * step(0.0, vW.y);
        // dentro, el aire que llevas: sube con el anillo, casi sin verse
        float top = -cos(PI * uLung) * uR, y = p.y;
        c += uCol * uOn * (1.0 - smoothstep(uR - 0.05, uR - 0.01, r)) * (1.0 - smoothstep(top - 0.45, top, y)) * (0.006 + 0.026 * smoothstep(-uR, top, y));
        gl_FragColor = vec4(c, 1.0); ${ctx.shaders.OUTPUT} }` }));
  ring.position.set(0, CY, RZ); ring.frustumCulled = false; ring.renderOrder = -2; world.add(ring);

  // ── el suelo: negro pulido. Debajo, la misma Lucía del revés (mismo esqueleto, sin pintar la escena dos veces) ──
  const mir = new THREE.SkinnedMesh(body.geometry, body.material);
  mir.bindMode = 'detached'; mir.matrixAutoUpdate = false; mir.matrixWorldAutoUpdate = false; mir.frustumCulled = false; mir.renderOrder = 1;
  mir.bind(body.skeleton, body.bindMatrix); world.add(mir);
  mir.updateMatrixWorld = () => {};      // three pondría aquí la matriz de enlace original y el reflejo saldría desplazado: la lleva update()
  const flip = new THREE.Matrix4().makeScale(1, -1, 1);
  const feet = new THREE.Vector4(9, 9, 9, 9), FU = { ...U, uFeet: { value: feet }, uFH: { value: new THREE.Vector2() }, uMir: { value: 1 } };
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: FU, transparent: true, depthWrite: false, vertexShader: VW,
    fragmentShader: `precision highp float; ${RING} uniform vec4 uFeet; uniform vec2 uFH; uniform float uMir; varying vec3 vW;
      void main() {
        vec3 V = normalize(cameraPosition - vW), R = reflect(-V, vec3(0.0, 1.0, 0.0));
        float t = max(0.0, (${RZ.toFixed(2)} - vW.z) / min(R.z, -1e-3)); vec3 h = vW + R * t;      // sin if: fwidth necesita el punto también en la arista
        vec3 c = ringLight(h.xy - vec2(0.0, ${CY.toFixed(2)}), 0.03 * min(1.0, t)) * 0.55 * exp(-h.y * 3.4);
        if (vW.z < ${RZ.toFixed(2)}) discard;      // por detrás del anillo no hay suelo: es negro
        float rc = length(vec2(vW.x, vW.z - ${RZ.toFixed(2)}));
        c += uCol * uOn * (0.35 + 0.65 * uLung) * exp(-rc * 2.1) * 0.050 * smoothstep(0.0, 0.25, vW.z - (${RZ.toFixed(2)}));                // la luz que cae al pie del anillo
        vec2 f1 = (vW.xz - uFeet.xy) / vec2(0.11, 0.18), f2 = (vW.xz - uFeet.zw) / vec2(0.11, 0.18);
        float sh = (1.0 - 0.8 * exp(-dot(f1, f1)) * uFH.x) * (1.0 - 0.8 * exp(-dot(f2, f2)) * uFH.y);
        gl_FragColor = vec4(c * sh, mix(1.0, 0.86 + 0.14 * smoothstep(0.15, 1.1, vW.z), uMir)); ${ctx.shaders.OUTPUT} }` }));
  floor.frustumCulled = false; floor.renderOrder = 3; world.add(floor);

  // ── el aire: motas que van del anillo a ella al coger y de ella hacia delante al soltar ──
  const NP = 110, rnd = ctx.rng(7), pa = new Float32Array(NP * 3), pb = new Float32Array(NP * 4);
  for (let i = 0; i < NP; i++) { const a = rnd() * Math.PI * 2; pa.set([Math.cos(a), Math.sin(a), rnd()], i * 3); pb.set([rnd(), rnd(), rnd(), rnd()], i * 4); }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pa, 3)); pg.setAttribute('aS', new THREE.BufferAttribute(pb, 4));
  const PU = { ...U, uF: { value: 0 }, uInh: { value: 1 }, uPx: { value: 900 }, uAir: { value: 0 } };
  const air = new THREE.Points(pg, new THREE.ShaderMaterial({ uniforms: PU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float uF, uInh, uPx, uR; attribute vec4 aS; varying float vA;
      void main() {
        float x = clamp(uF * 1.45 - aS.x * 0.45, 0.0, 1.0); vec3 boca = vec3(0.0, 1.50, 0.20);
        vec3 o = vec3(position.xy * uR * (0.86 + 0.14 * aS.y) + vec2(0.0, ${CY.toFixed(2)}), ${RZ.toFixed(2)} + 0.5 * aS.z);
        vec3 s = vec3(position.x * (0.25 + 0.75 * aS.y), 0.55 + 0.75 * aS.z, 1.3 + 1.1 * position.z);
        float k = uInh > 0.5 ? x * x * (3.0 - 2.0 * x) : 1.0 - (1.0 - x) * (1.0 - x);
        vec3 p = uInh > 0.5 ? mix(o, boca, k) : mix(boca, s, k);
        p.xy += 0.035 * sin(vec2(5.0, 4.0) * x + aS.zw * 6.28);
        vA = sin(3.14159 * x) * (0.35 + 0.65 * aS.w);
        vec4 m = viewMatrix * modelMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * m; gl_PointSize = max(1.0, uPx * (0.010 + 0.014 * aS.y) / -m.z);
      }`,
    fragmentShader: `precision highp float; uniform vec3 uCol; uniform float uAir; varying float vA; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(mix(uCol, vec3(1.0), 0.35) * exp(-r * r * 4.0) * (1.0 - smoothstep(0.8, 1.0, r)) * vA * uAir * 0.55, 1.0); ${ctx.shaders.OUTPUT} }` }));
  air.frustumCulled = false; air.renderOrder = 6; world.add(air);

  ctx.post.set({ exposure: 1.0, bloomStrength: 0.40, bloomThreshold: 0.88, bloomRadius: 0.44, vignette: 0.10, saturation: 1.06, fxaa: 1, sharp: G.__LUCIA_SHARP ?? 1 });

  if (viste) await Promise.race([viste, new Promise((ok) => setTimeout(ok, 5000))]);

  const cIn = new THREE.Color(HIELO), cOut = new THREE.Color(BRASA), v3 = new THREE.Vector3(), m4 = new THREE.Matrix4();
  const bone = (n) => body.skeleton.bones.find((b) => b.name === n), fL = bone('foot_l'), fR = bone('foot_r');
  const fr = { cx: 0.5, cy: 0.46, r: 0.197 };
  let told = false;      // hasta que la clase mande su ritmo (en la demo de Perfil no lo manda nadie), 3 · 3 tranquilo
  const kIn = new THREE.Color('#E8F7FF'), kOut = new THREE.Color('#FFC39A');
  let hot = 0, tap = 0;
  const inst = {
    director: false,
    still: true,      // ni el FOV de la velocidad ni tu cabeza mueven esta cámara: el anillo tiene que caer en su sitio
    update(f) {
      const dt = Math.max(0, Math.min(0.1, f.dt || 0));
      if (!told) { told = true; lu.event?.('breath', { in: 3, out: 3, per: 2.2 }); }
      const kmh = f.visualSpeed > 0 ? Math.pow((f.visualSpeed * Math.pow(10, 0.85)) / 1.35, 1 / 1.85) : 0;
      con({ __LUCIA_KMH: kmh, __LUCIA_SHOTS: 0, __LUCIA_KEY: 1.25, __LUCIA_LOOK2: { rim: 0.9, fill: 0.30 } }, () => lu.update(f)); hideRest();
      if (bu.uStage) bu.uStage.value *= 0.2;
      if (hum?.on) { hum.paso(kmh, f.qualityLevel ?? 2, f.totalElapsed); if (!t10) { t10 = performance.now() + 10000; pon(lee() + 1); } else if (t10 > 0 && performance.now() > t10) { t10 = -1; pon(0); } }      // si la app se cierra de golpe antes de 10 s tres veces, hoy sale la robot

      // por dónde va la respiración: la lleva Lucía, con sus pisadas (lucia2.js → brg)
      const b = lu._debug.brg, n = b.in + b.out, at = b.u * n, inh = at < b.in, of = inh ? b.in : b.out, ph = (inh ? at : at - b.in) / Math.max(1, of);
      const lung = f.reducedMotion ? (inh ? 1 : 0.5) : b.lung;
      breathBeat.live = { inh, f: ph, lung, step: Math.min(of - 1, Math.floor(ph * of)), of, w: b.w, per: b.per, n };
      hot = damp(hot, inh ? 0 : 1, 24, dt); U.uCol.value.copy(cIn).lerp(cOut, hot); U.uCore.value.copy(kIn).lerp(kOut, hot);
      tap = damp(tap, 0, 3.2, dt);      // un toque tuyo: destello (también mientras mide tu ritmo, con el anillo callado)
      const sz = mixN(0.88, lung, b.w);
      U.uLung.value = mixN(1, lung, b.w); U.uOf.value = b.w > 0.3 ? of : 1; U.uOn.value = Math.max(b.w, tap * 0.8); U.uGuia.value = 0.13 * b.w; U.uR.value = R0 * (R1 + (1.02 - R1) * sz) * (1 + 0.012 * tap);
      if (bu.uRingK) bu.uRingK.value = 0.35 + (0.9 + 1.5 * lung) * b.w;
      if (bu.uZone) bu.uZone.value.lerp(U.uCol.value, 0.85);
      PU.uF.value = ph; PU.uInh.value = inh ? 1 : 0; PU.uAir.value = f.reducedMotion ? 0 : b.w; PU.uPx.value = (f.height || 900) * (f.dpr || 2);

      // su reflejo y las sombras de contacto de los pies
      body.updateWorldMatrix(true, true);
      const refl = (f.qualityLevel ?? 2) > 0; mir.visible = refl && !hum?.on; FU.uMir.value = refl ? 1 : 0;
      if (refl) { mir.matrixWorld.multiplyMatrices(flip, body.matrixWorld); mir.bindMatrixInverse.copy(m4.copy(body.matrixWorld).invert()); }
      [fL, fR].forEach((o, i) => { if (!o) return; v3.setFromMatrixPosition(o.matrixWorld); feet.setComponent(i * 2, v3.x); feet.setComponent(i * 2 + 1, v3.z + 0.05); FU.uFH.value.setComponent(i, Math.exp(-Math.max(0, v3.y - 0.09) * 9)); });

      // cámara: recta y quieta, como un espejo; el anillo cae justo donde lo pide la pantalla
      const T = ctx.rig.target, fov = 38, tg = Math.tan(fov * Math.PI / 360), d = R0 / (2 * Math.max(0.05, fr.r) * tg), h = 1.18;
      T.position.set(0, h, d + RZ); T.lookAt.set(0, h, RZ); T.fov = fov; T.roll = 0;
      T.shift.set(fr.cx * 2 - 1, 1 - fr.cy * 2 - (CY - h) / (d * tg));
      const s = ctx.rig.settle; s.position = s.lookAt = s.fov = s.roll = s.shift = 0.001; ctx.rig.bobScale = 0;
    },
    event(type, d) {
      if (type === 'frame') { for (const k of ['cx', 'cy', 'r']) if (Number.isFinite(d?.[k])) fr[k] = d[k]; ctx.rig.snap?.(); return; }
      if (type === 'breath') told = true;
      if (type === 'breathsync') { tap = 1; hot = 1; }
      if (type === 'shots' || type === 'head') return;      // aquí la cámara no se mueve
      try { lu.event?.(type, d); } catch (e) { console.warn('respira lucía', type, e); }
    },
    resize(s) { lu.resize?.(s); },
    dispose() { fin = true; if (t10 > 0) pon(0); breathBeat.live = null; try { hum?.dispose(); } catch { /* nada */ } try { lu.dispose?.(); } catch { /* nada */ } },
  };
  return inst;
}
