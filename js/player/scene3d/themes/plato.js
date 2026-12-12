// RITMUP · «Plató 360» (id 'plato'). Nacho, 12 dic: «un mundo escenario de TV… circular, las cámaras rodean a Lucía con escenas
// increíbles, una pantalla 360 detrás como la que hay en Las Vegas… calidad brutal en el móvil, sin rateos ni dientes de sierra».
// v2 (mismo día): sin público; casi todo negro, un solo color de luz, figura colosal a contraluz, agua, humo y máquina.
//  · plato/screen.js — la cúpula LED (cuatro escenas calculadas por píxel) y el panorama de luz que baña todo lo demás;
//  · plato/escena.js — el plato, el cristal, los cables, las columnas de bombillas, la máquina, los haces y el humo; · aquí — Lucía, el realizador y la regia (qué show toca).
// PENSADO PARA EL MÓVIL: la escena se pinta UNA vez. Lo único aparte es barato: un panorama de 256 × 128, el cuerpo de Lucía para
// su reflejo (a un tercio) y, cuando sale en la pantalla gigante, su retrato de 512 × 1024 (en el estadio se repintaba todo dos veces).
import { createScreen, SHOWS } from './plato/screen.js';
import { createFloor, createSala, createConfeti } from './plato/escena.js';

const ZC = { walk: ['#4FB8FF', '#fff'], jog: ['#12C79A', '#fff'], run: ['#FFB43C', '#fff'], fast: ['#FF6A1E', '#fff'], sprint: ['#FF1F3A', '#fff'], cooldown: ['#6F74FF', '#fff'] };
// qué se ve en la pantalla según el tramo (si el tramo es largo, va cambiando)
const LISTA = { walk: ['agua', 'columna'], jog: ['columna', 'agua', 'puntos'], run: ['luces', 'puntos', 'columna'], fast: ['puntos', 'luces', 'columna'], sprint: ['luces'], cooldown: ['agua', 'columna'] };
const ORO = ['#FFB040', '#FF5A36'];      // la celebración
const ENER = { walk: 0.10, jog: 0.30, run: 0.55, fast: 0.78, sprint: 1.0, cooldown: 0.12 };
const CADA = 42;      // segundos por show dentro de un mismo tramo

// PLANOS: [u, th (rad; 0 = de frente), R, altura, altura a la que mira, fov, giro]. Casi todos RODEAN.
const PI = Math.PI;
const TIPOS = {
  medio: [[0, -0.16, 3.3, 1.46, 1.34, 31], [1, 0.10, 3.0, 1.44, 1.34, 31]],
  cuenta: [[0, -0.16, 5.0, 0.50, 2.45, 50], [1, 0.10, 4.6, 0.42, 2.45, 50]],
  close: [[0, 0.22, 2.7, 1.56, 1.44, 27], [1, -0.10, 2.45, 1.52, 1.44, 27]],
  frente: [[0, 0.45, 4.6, 1.10, 1.08, 38], [1, -0.25, 3.9, 0.95, 1.08, 38]],
  orbita: [[0, -0.5, 4.3, 0.95, 1.06, 42], [1, 2.6, 4.3, 1.25, 1.06, 42]],
  orbitaB: [[0, 2.7, 4.6, 0.42, 1.12, 46], [1, 0.1, 3.9, 0.55, 1.12, 44]],
  heroe: [[0, 0.65, 2.55, 0.24, 1.26, 60, 0.02], [1, -0.15, 2.4, 0.20, 1.30, 61, -0.02]],
  espalda: [[0, PI - 0.5, 4.4, 1.5, 1.20, 48], [1, PI + 0.35, 3.7, 1.25, 1.25, 50]],
  grua: [[0, 0.5, 4.2, 0.5, 1.05, 44], [1, -0.5, 7.2, 3.6, 1.3, 50]],
  agua: [[0, 0.55, 9.6, -0.72, 2.2, 46], [1, 0.05, 8.4, -0.66, 2.3, 46]],
  general: [[0, -0.6, 13.5, 1.2, 3.3, 58], [1, 0.15, 10.5, 0.8, 3.2, 58]],
  cenital: [[0, 0.02, 0.8, 4.9, 0.6, 60, -0.5], [1, 0.02, 0.5, 4.3, 0.6, 60, 0.6]],
  lateral: [[0, 1.25, 3.4, 0.40, 0.95, 46], [1, 1.85, 3.2, 0.34, 0.95, 46]],
  pies: [[0, 0.9, 1.9, 0.16, 0.30, 44], [1, 0.35, 2.1, 0.20, 0.62, 46]],
  entrada: [[0, PI + 0.9, 17, 10.5, 3.0, 58], [0.45, PI + 2.3, 9.0, 4.2, 1.6, 50], [0.8, 2 * PI - 0.35, 5.0, 1.2, 1.15, 42], [1, 2 * PI - 0.1, 3.9, 1.05, 1.12, 38]],
  // el final, en SEGUNDOS: el plano aprobado de Lucía (se acerca, TE CHOCA LA MANO en 2,8 s y te saluda) y, con el confeti, la vuelta a la sala
  fin: [[0, 0, 4.05, 1.445, 1.445, 29.5], [1.54, -0.16, 3.0, 1.42, 1.50, 34], [2.77, -0.17, 1.98, 1.56, 1.585, 36], [3.5, -0.08, 2.45, 1.54, 1.54, 35.5], [5.0, 0.16, 4.2, 1.45, 1.50, 40], [7.2, 0.42, 8.0, 1.7, 2.7, 54], [15, PI + 0.4, 8.6, 1.6, 3.0, 56], [24, 2 * PI - 0.1, 5.2, 0.6, 1.5, 46]],
};
const DUR = { orbita: 13, orbitaB: 12, grua: 11, agua: 10, general: 11, cenital: 5, pies: 6, espalda: 9 };
const HABLA = ['medio', 'close', 'frente'];
const ROT = { calma: ['orbita', 'general', 'frente', 'grua', 'agua', 'espalda', 'medio', 'orbitaB'], fuerte: ['heroe', 'orbita', 'espalda', 'lateral', 'cenital', 'orbitaB', 'agua', 'frente', 'pies', 'grua'] };

function keyAt(K, u, o, lin) {
  let i = 0; while (i < K.length - 2 && K[i + 1][0] < u) i++;
  const a = K[i], b = K[Math.min(i + 1, K.length - 1)], s = b[0] > a[0] ? Math.min(1, Math.max(0, (u - a[0]) / (b[0] - a[0]))) : 0, e = lin ? s + 0.35 * (s * s * (3 - 2 * s) - s) : s * s * (3 - 2 * s);
  for (let j = 1; j < 7; j++) o[j - 1] = (a[j] || 0) + ((b[j] || 0) - (a[j] || 0)) * e;
  return o;
}

export async function createTheme(ctx) {
  const { THREE } = ctx, sc = ctx.scene;
  const TOUCH = (() => { try { return matchMedia('(pointer: coarse)').matches; } catch { return false; } })();
  const liteOf = (lvl, q) => (q === 'eco' || lvl <= 0 ? 3 : lvl >= 3 ? 0 : lvl >= 2 ? 1 : 2);
  const G = globalThis;

  // ── Lucía (la nueva), sin su sala: solo el cuerpo, con su carrera, sus gestos y su voz ──
  const lroot = new THREE.Group(), camRootL = new THREE.Group();
  const rigL = { target: { position: new THREE.Vector3(), lookAt: new THREE.Vector3(), fov: 40, roll: 0, shift: new THREE.Vector2() }, settle: {}, bobScale: 0, snap() {}, window: { dist: 0, on: 0, bottom: -1, floorY: -1e9, shadowK: 0, shadow: new Float32Array(8) }, projectBase: () => 1 };
  const ctxL = Object.create(ctx, { root: { value: lroot }, cameraRoot: { value: camRootL }, rig: { value: rigL }, post: { value: { set() {}, pulse() {} } } });
  const g0 = { m: G.__LUCIA_MODEL, s: G.__LUCIA_SALA }; let lu;
  const con = (o, fn) => { const p = {}; for (const k in o) { p[k] = G[k]; G[k] = o[k]; } try { return fn(); } finally { for (const k in p) if (p[k] === undefined) delete G[k]; else G[k] = p[k]; } };
  G.__LUCIA_MODEL = 6; G.__LUCIA_SALA = 'sin';
  try { lu = await (await import('./lucia2.js')).createTheme(ctxL); } finally { if (g0.m === undefined) delete G.__LUCIA_MODEL; else G.__LUCIA_MODEL = g0.m; if (g0.s === undefined) delete G.__LUCIA_SALA; else G.__LUCIA_SALA = g0.s; }
  sc.background = new THREE.Color(0x000000); sc.fog = null;
  const world = new THREE.Group(); ctx.root.add(world); world.add(lroot); lroot.position.y = -0.16;
  let body = null, ghost = null; lroot.traverse((o) => { if (o.isSkinnedMesh) { if (o.material?.uniforms?.uWav) ghost = o; else if (!body) body = o; } });
  if (!body) throw new Error('plato: Lucía sin cuerpo');
  const path = new Set(); for (let o = body; o && o !== lroot; o = o.parent) path.add(o);
  const hideRest = () => { for (let o = body.parent; o && o !== lroot.parent; o = o.parent) for (const c of o.children) if (!path.has(c)) c.visible = false; if (ghost) ghost.visible = false; };
  body.layers.enable(6); body.frustumCulled = false;

  // ── la sala ──
  const S = createScreen(ctx, world), U = S.U, floor = createFloor(ctx, world, S), sala = createSala(ctx, world, S), conf = createConfeti(ctx, world, S);

  // la armadura refleja la PANTALLA (no la nave): se cambia de dónde saca su entorno
  { const m = body.material, a = 'vec3 envCol(vec3 d, float rough) { vec2 e = envRG(d, rough); return vec3(e.r * uWhiteK) + uZone * (e.g * uZoneK); }';
    if (m.fragmentShader.includes(a)) {
      m.fragmentShader = m.fragmentShader.replace(a, `uniform sampler2D uPano; uniform float uPanoK;
        vec3 envCol(vec3 d, float rough) { vec2 q = vec2(atan(d.x, -d.z) / 6.2831853 + 0.5, asin(clamp(d.y, -1.0, 1.0)) / 3.14159265 + 0.5); vec3 c = textureLod(uPano, q, 1.2 + rough * 4.6).rgb; return c * uPanoK + vec3(0.030) * smoothstep(-0.2, 0.9, d.y); }`);
      m.uniforms.uPano = { value: S.env }; m.uniforms.uPanoK = { value: 1.25 }; m.needsUpdate = true;
    } else console.warn('plato: Lucía sin los reflejos de la pantalla'); }
  const bu = body.material.uniforms, bone = (n) => body.skeleton.bones.find((b) => b.name === n), fL = bone('foot_l'), fR = bone('foot_r'), v3 = new THREE.Vector3();

  ctx.post.set({ exposure: 1.0, bloomStrength: 0.42, bloomThreshold: 0.92, bloomRadius: 0.42, vignette: 0.36, saturation: 1.12, fxaa: 1, sharp: G.__LUCIA_SHARP ?? 1 });

  // justo antes del fotograma, con la cámara YA en su sitio: la luz, el retrato y el reflejo
  let busy = false, lite = 0; const pre = sc.onBeforeRender;
  sc.onBeforeRender = (rn, s, cam, rt) => {
    if (busy || cam !== ctx.camera) return; busy = true;
    try { S.render(lite >= 2 ? 3 : lite >= 1 || TOUCH ? 2 : 1); const b = rn.getRenderTarget(); const W = (rt || b)?.width || 0, H = (rt || b)?.height || 0; const px = H || rn.domElement.height; U.uResY.value = px; sala.BU.uPx.value = px; floor.reflect(cam, lite < 3, lite >= 2 ? 0.22 : 0.34, W, H); } finally { busy = false; }
  };

  // ── regia: qué show está puesto ──
  const A0 = new THREE.Color(), tmp = new THREE.Color(), tmp2 = new THREE.Color();
  const reg = { cur: 'agua', next: null, k: 0, zone: null, i: 0, at: 0, e: 0.2, dist: 0, hot: 0 };
  U.uA.value = SHOWS.agua;
  const poner = (n) => { if (!(n in SHOWS) || n === reg.cur || reg.next) return false; reg.next = n; reg.k = 0; U.uB.value = SHOWS[n]; return true; };

  // ── realizador ──
  const cam = { tipo: '', K: TIPOS.frente, t0: 0, dur: 8, sg: 1, i: 0, h: 0, cut: true, gate: -1e9, voz: -1e9, seg: -1, intro: false, finT: -1, now: 0 };
  const corta = (t, time, dur) => { cam.tipo = t; cam.K = TIPOS[t]; cam.t0 = time; cam.dur = dur || DUR[t] || 8.5; cam.cut = true; cam.sg = ['medio', 'close', 'cuenta', 'entrada', 'fin', 'frente'].includes(t) ? 1 : cam.i % 2 ? -1 : 1; };
  function dirige(f) {
    const t = f.time; if (G.__PLATO_CAM) { const c = G.__PLATO_CAM; if (cam.tipo !== c[0]) corta(c[0], t, 1e9); return c[1]; }
    if (f.reducedMotion) { if (cam.tipo !== 'medio') corta('medio', t, 1e9); return 0.5; }
    if (cam.finT >= 0) { if (cam.tipo !== 'fin') corta('fin', t, 1e9); return Math.min(24, cam.finT); }
    const run = f.status === 'running', el = t - cam.t0, habla = t < cam.voz, esH = HABLA.includes(cam.tipo);
    if (!cam.intro && run) { cam.intro = true; if (f.t < 2) corta('entrada', t, 7.5); }
    if (cam.tipo === 'entrada' && el < cam.dur) return el / cam.dur;
    if (run && f.nextZone && f.timeToNext <= 4.2) { if (cam.tipo !== 'cuenta') corta('cuenta', t, 5); return Math.min(1, el / cam.dur); }
    if (habla && !esH && el > 1.2) corta(HABLA[cam.h++ % HABLA.length], t, 9);
    else if (t - cam.gate < 0.5 && cam.tipo !== 'heroe' && cam.tipo !== 'orbita') corta(reg.e > 0.5 ? 'heroe' : 'orbita', t);
    else if (el > cam.dur && !(habla && el < cam.dur + 5)) { const R = reg.e > 0.5 ? ROT.fuerte : ROT.calma; let n = habla ? HABLA[cam.h++ % HABLA.length] : R[cam.i++ % R.length]; if (n === cam.tipo) n = R[cam.i++ % R.length]; corta(n, t); }
    return Math.min(1, (t - cam.t0) / cam.dur);
  }

  const K6 = [0, 0, 0, 0, 0, 0], damp = ctx.util.damp;
  const inst = {
    director: false,
    update(f) {
      cam.now = f.time; const dt = Math.max(0, Math.min(0.1, f.dt || 0)), z = ZC[f.zone] ? f.zone : 'walk', rm = f.reducedMotion ? 0 : 1;
      const L = G.__PLATO_LITE ?? liteOf(Number(f.qualityLevel ?? ctx.qualityLevel ?? 2), ctx.quality);
      if (L !== lite) { lite = L; sala.smoke.visible = L < 3; }
      const kmh = f.visualSpeed > 0 ? Math.pow((f.visualSpeed * Math.pow(10, 0.85)) / 1.35, 1 / 1.85) : 0;
      if (f.segIndex !== cam.seg) { if (cam.seg >= 0 && f.status === 'running') cam.gate = f.time; cam.seg = f.segIndex; }
      const fin = f.status === 'finished' || f.finale > 0; cam.finT = fin ? Math.max(0, cam.finT) + (cam.finT < 0 ? 0 : dt) : -1;

      // color, energía y velocidad
      const k = reg.zone === null ? 1 : 1 - Math.exp(-dt * 10); U.uZ.value.lerp(tmp.set((fin ? ORO : ZC[z])[0]), k); U.uZ2.value.lerp(tmp2.set((fin ? ORO : ZC[z])[1]), k);
      reg.e = damp(reg.e, fin ? 0.8 : ENER[z], 1.6, dt); reg.dist += (kmh / 3.6) * dt; U.uDist.value = reg.dist; U.uT.value = f.time;
      const sp = f.spectrum || {}; U.uBeat.value = rm * (f.beat || 0) * (0.35 + 0.65 * reg.e); U.uBass.value = sp.bass || 0; U.uMid.value = sp.mid || 0; U.uHigh.value = sp.high || 0;

      // el show
      const lista = LISTA[z];
      if (fin) { if (reg.cur !== 'columna') poner('columna'); }
      else if (reg.zone !== z) { if (reg.zone === null) { reg.cur = lista[0]; U.uA.value = SHOWS[reg.cur]; } reg.zone = z; reg.i = reg.zone ? (reg[z] = ((reg[z] ?? -1) + 1) % lista.length) : 0; reg.at = f.time; if (reg.next) { reg.cur = reg.next; U.uA.value = SHOWS[reg.cur]; reg.next = null; U.uMix.value = 0; } poner(lista[reg.i]); }
      else if (f.time - reg.at > CADA && lista.length > 1 && f.segRemaining > 8) { reg.at = f.time; reg.i = reg[z] = (reg.i + 1) % lista.length; poner(lista[reg.i]); }
      if (G.__PLATO_SHOW != null) { reg.cur = G.__PLATO_SHOW; reg.next = null; U.uA.value = SHOWS[reg.cur]; U.uMix.value = 0; }
      if (reg.next) { reg.k += dt / 1.5; U.uMix.value = Math.min(1, reg.k); if (reg.k >= 1) { reg.cur = reg.next; reg.next = null; U.uA.value = U.uB.value; U.uMix.value = 0; } }

      // cuenta atrás y «¡ya!»
      let ck = 0; if (f.status === 'running' && f.nextZone && f.timeToNext <= 3 && f.timeToNext > 0) { U.uCd.value = Math.ceil(f.timeToNext); ck = rm ? 0.35 + 0.65 * Math.exp(-(U.uCd.value - f.timeToNext) * 4) : 0.6; }
      U.uCdK.value = ck; const ya = f.time - cam.gate; U.uYa.value = rm && ya < 1.6 ? ya : -1;
      U.uGain.value = f.paused ? damp(U.uGain.value, 0.45, 3, dt) : damp(U.uGain.value, 1, 3, dt);

      U.uE.value = reg.e; sala.update(f.time, reg.e, U.uBeat.value, rm); const g = U.uGain.value; sala.FU.uK.value = (0.35 + 0.65 * reg.e) * g * (fin && cam.finT < 5 ? 0.2 + 0.8 * Math.max(0, cam.finT - 4) : 1);
      sala.DU.uK.value = floor.U.uDisc.value = (0.62 + 0.30 * U.uBeat.value) * g; S.uCol.value = (0.55 + 0.60 * reg.e) * g * (1 - 0.6 * Math.min(1, ck * 2));
      conf.update(fin && rm ? cam.finT - 2.8 : -1);

      // Lucía
      con({ __LUCIA_KMH: kmh, __LUCIA_SHOTS: 0, __LUCIA_KEY: 1.35, __LUCIA_LOOK2: { rim: cam.lejos ? 0.45 : 1.0, fill: 0.24 } }, () => lu.update(f)); hideRest();
      if (bu.uStage) bu.uStage.value *= 0.30;      // el contraluz fijo de su nave, casi fuera: en el contorno dejaba puntitos blancos (aquí el borde lo enciende la pantalla)
      if (bu.uZone) bu.uZone.value.lerp(A0.copy(U.uZ.value), 0.8);
      body.updateWorldMatrix(true, true); [fL, fR].forEach((b, i) => { if (!b) return; v3.setFromMatrixPosition(b.matrixWorld); if (i) { floor.U.uFeet.value.z = v3.x; floor.U.uFeet.value.w = v3.z + 0.05; } else { floor.U.uFeet.value.x = v3.x; floor.U.uFeet.value.y = v3.z + 0.05; } floor.U.uFeetH.value.setComponent(i, Math.exp(-Math.max(0, v3.y - 0.10) * 9)); });

      // la cámara
      const u = dirige(f); keyAt(cam.K, u, K6, cam.tipo.startsWith('orbita')); let [th, R, h, lh, fov, roll] = K6; th *= cam.sg; roll *= cam.sg;
      if (f.portrait || f.aspect < 0.9) { const c = R < 8 && cam.tipo !== 'fin'; R *= c ? (cam.tipo === 'cenital' ? 1 : 1.30) : 1.05; if (cam.tipo !== 'fin') { fov = Math.min(64, fov * 1.06); lh += c ? 0.05 : 0.3; } }
      if (rm) { h += 0.02 * Math.sin(f.time * 0.7); th += 0.006 * Math.sin(f.time * 0.43); }
      // la pantalla se compone detrás de ella para cada plano; si la cámara gira, la sigue con retraso (así se ve que la sala gira)
      { const m = cam.cut ? 0 : 1; cam.thA = cam.cut ? th : cam.thA ?? th; U.uAx.value = cam.thA + (th - cam.thA) * 0.87; if (!m) cam.thA = th;
        sala.CG.rotation.y = S.uRot.value = cam.thA + (th - cam.thA) * 0.88 + PI - PI / 18; S.up = cam.tipo === 'cuenta' ? 3.2 : 0; }
      cam.lejos = R > 7; const T = ctx.rig.target; T.position.set(Math.sin(th) * R, Math.max(0.12, h), Math.cos(th) * R); T.lookAt.set(0, lh, 0); T.fov = fov; T.roll = roll * rm; T.shift.set(0, 0);
      const s = ctx.rig.settle; s.position = s.lookAt = s.fov = s.roll = s.shift = 0.001; ctx.rig.bobScale = 0;
      if (cam.cut) { cam.cut = false; ctx.rig.snap?.(); }
    },
    event(type, d) {
      if (type === 'voice') cam.voz = Math.max(cam.voz, cam.now + Math.min(9, Number(d?.dur) || String(d?.text || '').split(/\s+/).length * 0.42 + 0.8));
      if (type === 'seek') { cam.intro = true; cam.cut = true; cam.gate = -1e9; }
      try { lu.event?.(type, d); } catch (e) { console.warn('plato lucía', type, e); }
    },
    resize(s) { lu.resize?.(s); },
    dispose() { sc.onBeforeRender = pre || (() => {}); try { lu.dispose?.(); } catch { /* nada */ } S.dispose(); floor.dispose(); },
    plato: { S, floor, sala, cam, reg },
  };
  try { if (localStorage.getItem('ritmup.debug.plato') === '1') G.__plato = inst; } catch { /* nada */ }
  return inst;
}
