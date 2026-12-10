// RITMUP · «Estadio con Lucía» (mundo de la lista, id 'estadio-lucia'). El Estadio de noche de la app con todo lo del vídeo 2 de
// YouTube (tools/pista-lab): Lucía nueva corriendo DE VERDAD por la calle 2 a la velocidad del mundo, vallas LED con la
// zona, la velocidad y la cuenta atrás, grada en 3D con público que aplaude y se levanta en la meta, concursos pintados en
// el césped, videomarcadores con Lucía en directo, cubierta con cerchas, reloj de meta y la cinta que se rompe al final.
// Los módulos son copias de los del laboratorio (themes/pista/); aquí se cablean a la clase de verdad:
//  · lo que enseñan las vallas sale del fotograma (zona, km/h, segundos al siguiente tramo), no de un guion;
//  · la cámara es un realizador en directo con los planos del vídeo (clase2.js): de frente cuando habla, de cara en la
//    cuenta atrás, lateral al arrancar el tramo, y el resto en rotación; con «reducir movimiento», un único plano fijo;
//  · la cinta de meta solo se arma en los últimos metros de la clase (si estuviera siempre, se rompería en cada vuelta);
//  · nada del gesto de victoria con el brazo arriba (regla de Nacho: nunca brazos por encima del hombro);
//  · en el iPhone, la grada y los videomarcadores van aligerados según la calidad (pesan ~15 M de triángulos enteros).
// Si algo no carga (Lucía, cobertura), estadio.js pone el Estadio de siempre.
import { pathPoint, RC, A, LS, wrapS } from './estadio/track.js';
import { createFinal } from './pista/final.js';
import { createLed } from './pista/led.js';
import { createCrowd, FILLS } from './pista/crowd.js';
import { createCampo, GROUND_PATCH } from './pista/campo.js';
import { createJumbo } from './pista/jumbo.js';
import { createRoof } from './pista/roof.js';
import { createBroadcast } from './pista/broadcast.js';

const ZC = { jog: '#30D158', run: '#FFD60A', fast: '#FF9F0A', walk: '#AEAEB2', sprint: '#FF375F', cooldown: '#7D7AFF' };
const ZN = { jog: 'TROTE', run: 'CORRER', fast: 'RÁPIDO', walk: 'ANDAR', sprint: 'A TOPE', cooldown: 'CALMA', warmup: 'CALENTAR', rest: 'PAUSA' };
const fmt = (v) => (Math.round(v * 10) / 10).toFixed(1).replace('.', ',');

// Planos del vídeo (tools/pista-lab/clase2.js): [u (0..1), th, R, h, lh, fov] en el marco de Lucía.
// th 0 = de frente · + = por fuera de la curva · R distancia · h altura de la cámara · lh altura a la que mira.
const TIPOS = {
  close: [[0, 0.10, 2.75, 1.56, 1.46, 26], [1, -0.04, 2.45, 1.54, 1.46, 26]],
  medio: [[0, -0.14, 3.4, 1.46, 1.36, 31], [1, 0.03, 3.05, 1.44, 1.36, 31]],
  tele: [[0, 0.06, 15, 1.55, 1.22, 11.5], [1, 0.02, 14, 1.5, 1.22, 11.5]],
  frente: [[0, 0.20, 4.6, 1.30, 1.12, 36], [1, 0.04, 3.8, 1.22, 1.10, 36]],
  heroe: [[0, 0.14, 3.4, 0.55, 1.22, 40], [1, 0.04, 3.0, 0.50, 1.30, 42]],
  lateral: [[0, 1.42, 3.7, 0.35, 0.92, 44], [1, 1.58, 3.4, 0.30, 0.90, 44]],
  lateralIn: [[0, -1.42, 3.7, 0.40, 0.95, 44], [1, -1.6, 3.5, 0.34, 0.92, 44]],
  tresCuartos: [[0, 0.95, 3.2, 0.42, 0.95, 42], [1, 0.55, 3.5, 0.95, 1.02, 40]],
  grua: [[0, 0.02, 4.8, 1.2, 1.15, 36], [1, 0.0, 5.8, 3.6, 1.1, 36]],
  dron: [[0, 0.6, 6.8, 4.6, 0.95, 34], [0.5, 1.15, 6.4, 3.6, 0.95, 34], [1, 1.5, 7.0, 3.9, 1.0, 34]],
  grada: [[0, 0.62, 11.5, 6.2, 1.05, 30], [1, 0.36, 10.5, 5.4, 1.05, 30]],
  ganchoIn: [[0, -0.55, 5.6, 2.6, 1.1, 38], [1, -0.15, 4.6, 1.7, 1.15, 36]],
  // la entrada: un dron que baja desde lo alto del césped (por dentro: por fuera estaría la cubierta) hasta su frente
  entrada: [[0, -1.05, 62, 34, 1.0, 44], [0.42, -0.8, 24, 11, 1.05, 42], [0.8, -0.2, 7.5, 2.6, 1.1, 38], [1, 0.12, 4.6, 1.3, 1.12, 36]],
  // LA META: la secuencia aprobada del vídeo (clase2.js FIN), en SEGUNDOS: la clave 10 = rompe la cinta. Llega por detrás
  // y de lado, se pone delante justo antes de la cinta, la rodea despacio y acaba en contrapicado
  meta: [[0.0, 2.45, 4.4, 2.4, 1.25, 42], [3.6, 2.70, 4.0, 2.0, 1.20, 42], [6.4, 0.35, 5.6, 2.3, 1.10, 38], [8.6, 0.08, 5.0, 2.2, 1.15, 34], [10.6, 0.05, 4.4, 1.9, 1.25, 36],
    [13.5, 0.45, 4.6, 2.4, 1.3, 40], [17.0, 0.95, 4.4, 2.1, 1.35, 42], [20.5, 0.30, 3.8, 0.50, 1.95, 50], [26.0, 0.14, 4.3, 0.55, 1.75, 48]],
};
const HABLA = ['close', 'medio', 'close', 'tele', 'close', 'medio'];
const RELLENO = ['frente', 'lateral', 'heroe', 'dron', 'tele', 'tresCuartos', 'frente', 'grada', 'heroe', 'lateralIn', 'grua', 'tele'];
const CALMA = ['grada', 'tele', 'heroe', 'dron', 'frente', 'grua'];
const LEJOS = new Set(['grada', 'dron', 'grua', 'tele', 'ganchoIn']);      // altos o lejos: fuera en los últimos metros (arco de meta)
const CERCA = ['frente', 'heroe', 'tresCuartos', 'medio'];

function keyAt(K, u, out) {
  let i = 0; while (i < K.length - 2 && K[i + 1][0] < u) i++;
  const a = K[i], b = K[Math.min(i + 1, K.length - 1)], s = b[0] > a[0] ? Math.min(1, Math.max(0, (u - a[0]) / (b[0] - a[0]))) : 0;
  const e = s * s * (3 - 2 * s);
  for (let j = 1; j < 6; j++) out[j - 1] = a[j] + (b[j] - a[j]) * e;
  return out;
}

export async function createTheme(ctx, { estadio }) {
  const { THREE } = ctx;
  const sc = ctx.scene;
  // calidad del núcleo: qualityLevel 0 (eco) … 3 (alta). Grada y videomarcadores: enteros en 'high', aligerados en 'med'
  // (lo normal en el iPhone) y a lo justo en 'low'/'eco'
  // (y sigue a la calidad EN VIVO: si la app la baja porque no llega a 60 fps, se pinta menos gente y el videomarcador,
  // más pequeño y menos veces). iPhone SE (pantalla de 4,7″, 375 × 667; Nacho, 10 dic: «en el SE va todo rateado»):
  // desde el primer fotograma lo ligero y sin el espejo del suelo, sin esperar a que la app baje la calidad
  // En cualquier móvil (iPhone 18 Pro Max incluido: «se ve todo rateado») como mínimo el escalón 1: el videomarcador vuelve
  // a pintar TODA la escena (grada de millones de triángulos incluida) y a 1152 con multimuestreo eso no lo aguanta un
  // móvil a 60 fps; en el Mac, entero
  const TOUCH = (() => { try { return matchMedia('(pointer: coarse)').matches; } catch { return false; } })();
  const SMALL = TOUCH && (() => { try { return Math.max(screen.width, screen.height) <= 667; } catch { return false; } })();
  const liteOf = (lvl, q) => Math.max(SMALL ? 2 : TOUCH ? 1 : 0, q === 'eco' || lvl <= 0 ? 3 : lvl >= 3 ? 0 : lvl >= 2 ? 1 : 2);
  const LITE = globalThis.__PISTA_LITE ?? liteOf(Number(ctx.qualityLevel ?? 2), ctx.quality);      // (__PISTA_LITE: a mano, para medir)
  let liteNow = LITE;

  // ── Lucía nueva primero, en su propio contexto (su cámara, su postproceso y lo que cuelga de la cámara no se usan) ──
  const pre = { bg: sc.background, fog: sc.fog, obr: sc.onBeforeRender };
  const lroot = new THREE.Group(); lroot.name = 'pista-lucia';
  const camRootL = new THREE.Group();
  const rigL = { target: { position: new THREE.Vector3(), lookAt: new THREE.Vector3(), fov: 40, roll: 0, shift: new THREE.Vector2() }, settle: {}, bobScale: 0, snap() {}, window: { dist: 0, on: 0, bottom: -1, floorY: -1e9, shadowK: 0, shadow: new Float32Array(8) }, projectBase: () => 1 };
  const postL = { set() {}, pulse() {} };
  const ctxL = Object.create(ctx, { root: { value: lroot }, cameraRoot: { value: camRootL }, rig: { value: rigL }, post: { value: postL } });
  const G0 = { m: globalThis.__LUCIA_MODEL, s: globalThis.__LUCIA_SALA };
  globalThis.__LUCIA_MODEL = 6; globalThis.__LUCIA_SALA = 'nave';
  let lu;
  try { lu = await (await import('./lucia2.js')).createTheme(ctxL); } finally {
    if (G0.m === undefined) delete globalThis.__LUCIA_MODEL; else globalThis.__LUCIA_MODEL = G0.m;
    if (G0.s === undefined) delete globalThis.__LUCIA_SALA; else globalThis.__LUCIA_SALA = G0.s;
  }
  sc.background = pre.bg; sc.fog = pre.fog; sc.onBeforeRender = pre.obr || (() => {});

  // ── el estadio (de noche: es el del vídeo) ──
  const esCtx = { estadioNight: { value: true }, estadioFinish: { value: true } };      // de noche y con la meta en la cinta
  if (SMALL) esCtx.qualityLevel = { get: () => Math.min(1, ctx.qualityLevel ?? 1) };   // SE: sin el espejo del suelo (otro render de todo)
  const es = await estadio(Object.create(ctx, esCtx));
  // NITIDEZ (Nacho, 10 dic: «muchos dientes de sierra… quiero que se vea igual de nítido que la Lucía de la nave»): lo mismo
  // que pide lucia2.js en su nave y aquí se perdía (su post es de mentira): bordes suavizados (fxaa) y pantalla nativa
  // (sharp: el lienzo a los píxeles reales y la escena hasta DPR 2,6 si llega a 60; si no, la app la quita sola)
  ctx.post.set({ fxaa: globalThis.__NO_FXAA ? 0 : 1, sharp: globalThis.__LUCIA_SHARP ?? 1 });
  const world = ctx.root.getObjectByName('estadio-world') || ctx.root;
  world.add(lroot);

  // TARTÁN Y CÉSPED SIN REPETICIÓN (Nacho, 10 dic: «no me gusta nada la textura repetida»): cada muestra se desplaza
  // según un ruido amplio y se funden dos desplazamientos (Íñigo Quílez, «texture repetition»), con las derivadas de la
  // posición original para que no salten las mipmaps. Y los concursos pintados en el césped (campo.js).
  ctx.root.traverse((o) => {
    const m = o.material; if (!m?.uniforms?.uTartanT || m.__noTile) return;
    let fs = m.fragmentShader;
    const FN = `
vec3 texNT(sampler2D s, vec2 x, float sd) {
  vec2 gx = dFdx(x), gy = dFdy(x);
  float l = vnoise(x * 0.11 + sd * 17.0) * 8.0, f = fract(l), ia = floor(l);
  vec2 oa = sin(vec2(3.0, 7.0) * (ia + sd)), ob = sin(vec2(3.0, 7.0) * (ia + 1.0 + sd));
  vec3 a = textureGrad(s, x + oa, gx, gy).rgb, b = textureGrad(s, x + ob, gx, gy).rgb;
  return mix(a, b, smoothstep(0.2, 0.8, f - 0.1 * dot(a - b, vec3(1.0))));
}
`;
    const i = fs.lastIndexOf('void main()'); fs = fs.slice(0, i) + FN + fs.slice(i);
    fs = fs.replace('texture2D(uTartanT, p / 1.3).rgb', 'texNT(uTartanT, p / 1.3, 0.0)').replace('texture2D(uTartanT, p / 7.1 + 0.37).rgb', 'texNT(uTartanT, p / 7.1 + 0.37, 3.0)')
      .replace('texture2D(uGrassT, p / 2.4).rgb', 'texNT(uGrassT, p / 2.4, 5.0)').replace('texture2D(uGrassT, p / 9.0 + 0.21).rgb', 'texNT(uGrassT, p / 9.0 + 0.21, 7.0)')
      .replace('texture2D(uTartanN, p / 1.3).xyz', 'vec3(texNT(uTartanN, p / 1.3, 0.0))');
    const n = (fs.match(/texNT\(/g) || []).length;
    if (n < 6) console.warn('pista: tartán sin repetición, solo', n - 1, 'cambios');
    const k = fs.indexOf('vec3 base = mix(synth, grass'); if (k >= 0) { const e = fs.indexOf(';', k) + 1; fs = fs.slice(0, e) + GROUND_PATCH + fs.slice(e); } else console.warn('pista: sin parche del campo');
    m.fragmentShader = fs; m.needsUpdate = true; m.__noTile = true;
  });
  // la grada fuera del reflejo de la pista mojada (daba un destello de un fotograma)
  ctx.root.traverse((o) => { if (o.material?.uniforms?.uShow) o.layers.disable(5); });

  const fin = await createFinal(ctx, world);
  const led = await createLed(ctx, world);
  let standU = null; world.traverse((o) => { const u = o.material?.uniforms; if (u?.uShow && u?.uSeat) standU = u; });
  const crowd = standU ? createCrowd(ctx, world, standU, { lite: LITE }) : null;
  if (standU) createCampo(ctx, world, standU);
  const jumbo = await createJumbo(ctx, world, { lite: LITE });
  const roof = standU ? createRoof(ctx, world, standU) : null;
  const bc = standU ? createBroadcast(ctx, world, standU) : null;
  let G = null; ctx.root.traverse((o) => { const u = o.material?.uniforms; if (!G && u?.uSigCam) G = u; });

  // de Lucía solo se ve su cuerpo (ni su sala ni su estela)
  let body = null, ghost = null;
  lroot.traverse((o) => { if (o.isSkinnedMesh) { if (o.material?.uniforms?.uWav) ghost = o; else if (!body) body = o; } });
  if (!body) throw new Error('pista: Lucía sin cuerpo');
  const path = new Set(); for (let o = body; o && o !== lroot; o = o.parent) path.add(o);
  const actor = body.parent;
  const hideRest = () => {
    for (let o = actor; o && o !== lroot; o = o.parent) {
      const p = o.parent; if (!p) break;
      for (const c of p.children) if (c !== o && !path.has(c)) c.visible = false;
    }
    if (ghost) ghost.visible = false;
    for (const o of ctx.cameraRoot.children) if (o.renderOrder === 950) o.visible = false;      // el rótulo flotante del estadio la taparía
  };
  body.layers.enable(5);                                   // su reflejo en la pista mojada

  // sombra de contacto
  const shTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const r = g.createRadialGradient(64, 64, 4, 64, 64, 62); r.addColorStop(0, 'rgba(0,0,0,0.62)'); r.addColorStop(0.55, 'rgba(0,0,0,0.30)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.6), new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, toneMapped: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.renderOrder = 2; world.add(shadow);

  const P = { x: 0, z: 0, tx: 1, tz: 0, s: 0 };
  const WHITE = new THREE.Color(1, 1, 1);
  const chest = { x: 0, z: 0 };
  const fwd = new THREE.Vector3(), rgt = new THREE.Vector3(), cp = new THREE.Vector3(), lp = new THREE.Vector3(), base = new THREE.Vector3();
  const st = { kmh: 0, sig: 0 };
  const K5 = [0, 0, 0, 0, 0];

  // ── realizador en directo ──
  let rm = !!ctx.reducedMotion;      // (vivo: se relee en cada fotograma)
  const cam = { toTape: Infinity, tipo: '', K: TIPOS.frente, t0: 0, dur: 8, h: 0, r: 0, c: 0, cut: true, gateAt: -1e9, voiceUntil: -1e9, lastSeg: -1, intro: false, fa: -1 };
  const cutTo = (tipo, dur, time) => { cam.tipo = tipo; cam.K = TIPOS[tipo]; cam.t0 = time; cam.dur = dur; cam.cut = true; };
  const habla = () => { let t = HABLA[cam.h++ % HABLA.length]; if (cam.nearArch && LEJOS.has(t)) t = HABLA[cam.h++ % HABLA.length]; return t; };
  function direct(f) {
    const time = f.time;
    rm = !!f.reducedMotion;
    if (rm) { if (cam.tipo !== 'frente') cutTo('frente', 1e9, time); return 0.5; }
    // la meta: desde ~9,5 s antes de la cinta (por lo que le falta y su velocidad) y, tras romperla, por el reloj del final
    const fa = cam.fa;
    if (fa >= 0 || cam.toTape < 9.5) {
      if (cam.tipo !== 'meta') cutTo('meta', 1e9, time);
      return fa >= 0 ? Math.min(26, 10 + fa) : Math.max(0, Math.min(9.9, 10 - cam.toTape));
    }
    const running = f.status === 'running';
    // la entrada con el dron (al arrancar la clase)
    if (!cam.intro && running && f.t < 2) { cam.intro = true; cutTo('entrada', 6.4, time); }
    if (cam.tipo === 'entrada' && time - cam.t0 < cam.dur) return (time - cam.t0) / cam.dur;
    // cerca del arco de meta (en cada vuelta y al final), un plano alto o lejano pasaría por su viga y sus estroboscopios (a
    // 5-6 m: un fogonazo blanco a pantalla completa) → solo planos bajos y cerca
    const talking = time < cam.voiceUntil;
    if (cam.nearArch && (LEJOS.has(cam.tipo) || cam.tipo === 'entrada')) cutTo(talking ? 'medio' : cam.r++ % 2 ? 'heroe' : 'frente', 8, time);
    const cd = running && f.nextZone && Number.isFinite(f.timeToNext) && f.timeToNext <= 4.3;
    const el = time - cam.t0;
    const isTalk = HABLA.includes(cam.tipo);
    if (cd) { if (cam.tipo !== 'cuenta' && cam.tipo !== 'medio') { cutTo('medio', 6, time); cam.tipo = 'cuenta'; } }
    else if (talking && !isTalk && el > 1.2) cutTo(habla(), 9, time);
    else if (el > cam.dur && !(talking && el < cam.dur + 6)) {
      if (talking) cutTo(habla(), 9, time);
      else if (time - cam.gateAt < 4) cutTo(cam.r % 2 ? 'tresCuartos' : 'lateral', 7.5, time), cam.r++;
      else if (f.zone === 'cooldown' && !cam.nearArch) cutTo(CALMA[cam.c++ % CALMA.length], 10, time);
      else if (cam.nearArch) cutTo(CERCA[cam.r++ % CERCA.length], 8, time);
      else cutTo(RELLENO[cam.r++ % RELLENO.length], 8 + ((cam.r * 37) % 5), time);
    }
    return Math.min(1, (time - cam.t0) / cam.dur);
  }

  // los últimos metros: la cinta se arma cuando falta poco para el final de la clase
  let armed = false, clk = 0;

  const inst = {
    director: false,
    pista: Object.assign(st, { lite: LITE, quality: ctx.quality }),
    update(f) {
      // calidad en vivo (la escalera de 'auto' de la app): grada y videomarcador a la par
      const L = globalThis.__PISTA_LITE ?? liteOf(Number(f.qualityLevel ?? ctx.qualityLevel ?? 2), ctx.quality);
      if (L !== liteNow) { liteNow = L; st.lite = L; crowd?.setFill(FILLS[Math.min(3, L)]); jumbo?.setLite(L); }
      es.update(f);
      st.kmh = f.visualSpeed > 0 ? Math.pow((f.visualSpeed * Math.pow(10, 0.85)) / 1.35, 1 / 1.85) : 0;
      const sig = G ? G.uSigCam.value : 0; st.sig = sig;
      pathPoint(sig, RC, P); P.s = sig;
      lroot.position.set(P.x, -0.16, P.z);
      lroot.rotation.set(0, Math.atan2(P.tx, P.tz), 0);
      shadow.position.set(P.x, 0.012, P.z); shadow.rotation.z = Math.atan2(P.tx, P.tz);

      // la meta: armada en los últimos ~25 s de la clase (o ya en el final), y solo entonces visible
      const nearEnd = f.status === 'finished' || f.finale > 0 || (f.progress > 0.9 && Number.isFinite(f.segRemaining) && !f.nextZone && f.segRemaining < 25);
      armed = armed ? nearEnd || Number.isFinite(fin.snapAt) : nearEnd;
      chest.x = P.x + P.tx * 0.2; chest.z = P.z + P.tz * 0.2;
      // red de seguridad: si la clase acaba y aún no la ha roto (la deriva la deja a unos centímetros), la rompe ya
      if (armed && !Number.isFinite(fin.snapAt) && (f.status === 'finished' || f.finale > 0) && chest.x <= A + 0.14 && P.z > 0 && Math.abs(P.x - A) < 3) chest.x = A + 0.2;
      // reloj del final: el de la clase y, al acabar (el de la clase se para), sigue solo para el confeti, los chorros y la cámara
      clk = f.status === 'finished' || f.finale > 0 ? clk + Math.max(0, f.dt || 0) : f.t;
      fin.update(clk, armed && !Number.isFinite(fin.snapAt) ? chest : null, f.time, ctx.camera);
      fin.G.visible = armed;
      { const u = wrapS(P.s), d = LS - u; cam.nearArch = P.z > 0 && d > -4 && d < 32; }      // metros hasta el arco (recta de meta)                                // la cinta y su pórtico solo en los últimos metros
      cam.fa = Number.isFinite(fin.snapAt) ? clk - fin.snapAt : -1;
      // segundos hasta la cinta (solo en la recta de meta y con la cinta armada)
      { const v = Math.max(0.8, st.kmh / 3.6), d = A + 0.14 - chest.x;
        cam.toTape = armed && !Number.isFinite(fin.snapAt) && P.z > 0 && d > -0.5 && d < 60 ? Math.max(0, d) / v : Infinity; }

      // lo que enseñan las vallas y los marcadores: la zona, la velocidad, la cuenta atrás y el «¡YA!»
      if (f.segIndex !== cam.lastSeg) { if (cam.lastSeg >= 0 && f.status === 'running') cam.gateAt = f.time; cam.lastSeg = f.segIndex; }
      const info = { zone: f.zone || 'jog', name: ZN[f.zone] || String(f.zone || '').toUpperCase(), kmh: fmt(st.kmh || f.speed || 0), col: ZC[f.zone] || '#fff', cd: 0, cdK: 0, ya: -1 };
      if (f.status === 'running' && f.nextZone && Number.isFinite(f.timeToNext) && f.timeToNext <= 3 && f.timeToNext > 0) {
        info.cd = Math.ceil(f.timeToNext); info.cdK = Math.exp(-(info.cd - f.timeToNext) * 5); info.cdTxt = String(info.cd); info.cdCol = ZC[f.nextZone] || '#fff';
      }
      const ya = f.time - cam.gateAt;
      if (ya >= 0 && ya < 1.6) { info.ya = ya; info.yaTxt = '¡YA!'; info.cdCol = info.col; }
      led.update(info, sig, f.time, cam.fa, st.kmh / 3.6);
      if (crowd) {
        crowd.update(f.time, info, cam.fa);
        standU.uShow.value.x = 0; standU.uShow.value.y = 0; standU.uCrowd.value.x = 0; standU.uCrowd.value.z = 0;   // el público pintado queda debajo
      }
      // su zancada sigue la velocidad del mundo (si no, los pies patinan) y sin el realizador de su mundo (aquí manda este)
      const g0 = { k: globalThis.__LUCIA_KMH, s: globalThis.__LUCIA_SHOTS };
      globalThis.__LUCIA_KMH = st.kmh; globalThis.__LUCIA_SHOTS = 0;
      try { lu.update(f); } finally {
        if (g0.k === undefined) delete globalThis.__LUCIA_KMH; else globalThis.__LUCIA_KMH = g0.k;
        if (g0.s === undefined) delete globalThis.__LUCIA_SHOTS; else globalThis.__LUCIA_SHOTS = g0.s;
      }
      hideRest();
      { const u = body.material?.uniforms; if (u?.uZoneK) u.uZoneK.value = 0.07; if (u?.uZone) u.uZone.value.lerp(WHITE, 0.55); }   // la luz que la toca es la de los focos
      if (bc) bc.update(f.t, P, cam.fa);                    // el reloj de meta marca el tiempo de tu clase
      if (roof) roof.update(f.time, cam.fa);
      if (jumbo) jumbo.update(P, info, f.time, cam.fa);

      // la cámara, en el marco de Lucía
      const u = direct(f);
      keyAt(cam.K, u, K5);
      let [th, R, h, lh, fov] = K5;
      if (f.portrait || (f.aspect && f.aspect < 0.9)) {       // en vertical: un poco más lejos para que quepa entera (y la cabeza no entre bajo el marcador)
        const k = R < 8 ? 1.32 : 1.08; R *= k; fov = Math.min(60, fov * 1.06); lh += R < 8 ? 0.06 : 0;
      }
      world.updateMatrixWorld(true);
      fwd.set(P.tx, 0, P.tz); rgt.set(-P.tz, 0, P.tx);
      base.set(P.x, 0, P.z);
      cp.copy(base).addScaledVector(fwd, R * Math.cos(th)).addScaledVector(rgt, R * Math.sin(th)); cp.y = h;
      lp.copy(base); lp.y = lh;
      world.localToWorld(cp); world.localToWorld(lp);
      const T = ctx.rig.target;
      T.position.copy(cp); T.lookAt.copy(lp); T.fov = fov; T.roll = 0; T.shift.set(0, 0);
      const s = ctx.rig.settle; s.position = s.lookAt = s.fov = s.roll = s.shift = 0.001;
      ctx.rig.bobScale = 0;
      if (cam.cut) { cam.cut = false; ctx.rig.snap?.(); }
    },
    event(type, data) {
      if (type === 'voice') {
        const d = Number(data?.dur) || (String(data?.text || '').split(/\s+/).length * 0.42 + 0.8);
        cam.voiceUntil = Math.max(cam.voiceUntil, (cam._now || 0) + Math.min(9, d));
      }
      if (type === 'seek') { armed = false; cam.intro = true; cam.cut = true; }
      try { es.event?.(type, data); } catch (e) { console.warn('pista estadio', type, e); }
      try { lu.event?.(type, data); } catch (e) { console.warn('pista lucía', type, e); }
    },
    resize(s) { es.resize?.(s); lu.resize?.(s); },
    dispose() { try { lu.dispose?.(); } catch { /* nada */ } try { es.dispose?.(); } catch { /* nada */ } shTex.dispose(); },
  };
  // el reloj de animación para los eventos (la voz no trae el suyo)
  const up0 = inst.update;
  inst.update = (f) => { cam._now = f.time; up0(f); };
  try { if (/[?&]debug=/.test(location.search) || localStorage.getItem('ritmup.debug.pista') === '1') globalThis.__pista = { inst, cam, fin, jumbo }; } catch { /* nada */ }      // pruebas (?debug=…)
  return inst;
}
