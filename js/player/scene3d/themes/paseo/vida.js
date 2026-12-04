// COPIA GENERADA por tools/costa-lab/herramientas/a-la-app.sh: no editar aquí; se trabaja en tools/costa-lab/ y se vuelve a pasar el guion.
// RITMUP · costa-lab · LA VIDA del paseo: gente (people/crowd.js) y coches (cars2.js) colocados en el mundo.
//
// Todo vive en «metros de paseo» (s): tú estás en S y lo que está a s − S metros por delante se dibuja en z = −(s − S).
// La gente camina o corre a SU velocidad (los pies no patinan): a los paseantes los adelantas, los corredores de tu
// sentido te adelantan o los alcanzas según tu tramo, y los que vienen de frente pasan a tu lado. Nadie pisa tu carril
// (|x| < 0,8). Hay gente quieta: sentada en los bancos mirando al mar y charlando junto a la barandilla.
// Los coches: fila aparcada al otro lado de la avenida y tráfico en los dos carriles (de frente el más cercano).
import { loadPeople, createCrowd, makeOutfit } from './crowd.js';
import { loadCars, CAR_COLORS } from './cars.js';
import { ATMOS_GLSL, AIR_FN } from './atmos.js';
import { FLATTEN_GLSL } from './shadow.js';
import { hash, makeRow } from './geo.js';
import { createBikeGeometries, BIKE_COLORS } from './bike.js';

const AHEAD = 185;          // hasta dónde hay gente por delante (m); más allá se la come la bruma
const FAR_LOD = 45;           // a partir de aquí, la malla ligera (L2)
const BACK = 9;             // y por detrás (los que te adelantan entran por aquí)
const NEAR = 8.5;           // por debajo, cuerpo detallado
const MOVERS = 34;
const STATIC_MAX = 14;
const CAR_AHEAD = 330;
const CAR_BACK = 30;
const CAR_NEAR = 42;
const TRAFFIC = 9;
const BIKES = 4;             // ciclistas por el carril bici
const SHORE = 6;             // paseantes por la orilla, lejos (siempre cuerpo sencillo)

export async function createVida(ctx, o) {
  const { THREE, root } = ctx;
  const { atm, bend, shadows, std, look, layout: L } = o;
  // cuerpos: MakeHuman (out/people-mh) desde el 4 dic; en el laboratorio, PASEO.people = 'people' vuelve a los de antes
  const people = await loadPeople(THREE, new URL('../../../../../assets/world/paseo/people-1/', import.meta.url).href);

  // ── gente ──
  const AIR = ATMOS_GLSL.replace(/uSunDir/g, 'uASun').replace(/uSunCol/g, 'uAGlow');
  const airU = { uASun: atm.u.uSunDir, uAGlow: atm.u.uSunCol, uZen: atm.u.uZen, uHorA: atm.u.uHorA, uHorS: atm.u.uHorS, uGnd: atm.u.uGnd, uAtm: atm.u.uAtm };
  const sunE = new THREE.Color().setRGB(...look.sunLight).multiplyScalar(look.sunInt * 0.318 * 0.6);
  const skyUp = new THREE.Color().setRGB(...look.zen).lerp(new THREE.Color().setRGB(...look.horA), 0.45).multiplyScalar(look.env * 1.25);
  const skyDown = new THREE.Color().setRGB(...look.gnd).multiplyScalar(look.env * 0.8);
  const crowd = createCrowd(THREE, people, {
    max: MOVERS + STATIC_MAX + SHORE + BIKES,
    worldGLSL: `${bend.glsl}\nvec3 crowdWorld(vec3 w) { w.x += bendX(w.z); return w; }`,
    airGLSL: `${AIR}\n${AIR_FN}\nvec3 crowdAir(vec3 col, vec3 wp) { return airMix(col, wp); }`,
    uniforms: { ...airU, ...bend.u },
    sunDir: atm.u.uSunDir.value, sunCol: sunE, skyUp, skyDown,
  });
  for (const m of crowd.meshes) root.add(m);
  const crowdSh = createCrowd(THREE, people, {
    shadow: true, share: crowd, shadowLod: 1,          // la sombra de los de cerca va con la malla media; la de lejos, con la ligera
    // la gente de la playa da sombra sobre la arena (a su cota) y sin pasar del murete; el resto, sobre el paseo
    worldGLSL: `${bend.glsl}\n${FLATTEN_GLSL}
vec3 crowdWorld(vec3 w) {
  if (w.x < -4.6) {
    float tn = bendTurn(w.z); float c = cos(tn), s = sin(tn);
    vec3 L = vec3(uShSun.x * c + uShSun.z * s, uShSun.y, -uShSun.x * s + uShSun.z * c);
    float k = max(w.y - (${(L.BEACH_Y + 0.03).toFixed(3)}), 0.0) / max(L.y, 0.02);
    float dx = -L.x * k;
    if (dx > 0.0) k *= min(1.0, max(-5.9 - w.x, 0.0) / dx);
    w -= L * k; w.y = ${(L.BEACH_Y + 0.03).toFixed(3)};
  } else w = shFlatten(w);
  w.x += bendX(w.z);
  return w;
}`,
    uniforms: shadows.shU,
    material: { depthTest: false, depthWrite: false },      // (pinta negro: oscurece los dos canales de la máscara)
  });
  for (const m of crowdSh.meshes) shadows.scene.add(m);

  const rnd = ctx.rng(90210);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const me = { S: null, v: 0, time: null };
  const P = Array.from({ length: MOVERS }, () => ({ s: 0, x: 0, xh: 0, xt: 0, vx: 0, v: 0, lod: 1, mate: null, gen: 0 }));
  let ident = 1;

  // por dónde se puede andar (x): lado del mar, lado de la avenida con el carril bici, y la acera de enfrente.
  // Nadie entra en tu carril (|x| < 0,95) ni se mete en bancos, palmeras o farolas.
  // con ciclistas (clip `ride` en people.bin) el carril bici es suyo: los de a pie se quedan en las losas
  const hasBikes = !!people.bodies.m.clips.ride;
  const BANDS = { sea: [-1.7, -0.95], land: [0.95, hasBikes ? 1.86 : 3.15], far: [L.WALK1 - 3.2, L.WALK1 - 2.1] };      // la acera de enfrente, por fuera de las terrazas de los bares
  const clampB = (x, bd) => Math.min(bd[1], Math.max(bd[0], x));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  // clips que pueden no existir todavía en people.bin: se cae al de siempre
  const orClip = (sex, clip, fb) => (crowd.clipOf(sex, clip) ? clip : fb);
  const railOf = (sex, clip, scale) => (crowd.clipOf(sex, clip)?.rail ?? 0.36) * scale;   // pies ↔ tubo de la barandilla
  // un hueco libre junto a la barandilla: ni baliza (s ≡ 4 mod 8), ni palmera (0 mod 15), ni banco (7,5 mod 30)
  const gap = (s, D, o) => { const r = (((s - o) % D) + D) % D; return Math.min(r, D - r); };
  const blocked = (s) => gap(s, 8, 4) < 0.65 || gap(s, 15, 0) < 1.15 || gap(s, 30, 7.5) < 1.9;
  const railSpot = (s) => { for (let k = 0; k < 14 && blocked(s); k++) s += 0.45; return s; };
  const SEA_FACE = -Math.PI / 2;

  const FRESH = { clip2: null, mix: 0, phase2: 0, look: 0, nod: 0 };     // lo que no debe heredar quien ocupa el hueco

  // quién es y cómo se mueve el caminante i (determinista: sale de la cuenta `ident`)
  function cast(i, where) {
    const p = P[i];
    const id = ident++;
    const sex = rnd() < 0.5 ? 'f' : 'm';
    p.gen = (p.gen || 0) + 1; p.vx = 0; p.mate = null; p.off = 0;
    p.mode = null; p.led = null; p.look = 0; p.sex = sex; p.id = id; p.glance = rnd();
    // parejas: uno de cada tres huecos puede ir del brazo del anterior (mismo paso, a su lado, por fuera)
    const lead = i % 3 === 1 ? P[i - 1] : null;
    if (lead && lead.walker && !lead.far && lead.mate == null && rnd() < 0.65) {
      const fit = makeOutfit(id * 13 + 5, sex, 'walker');
      const out = lead.xh > 0 ? 1 : -1;
      lead.xh = out * 1.04;
      p.mate = i - 1; p.leadGen = lead.gen; p.off = out * (0.56 + 0.08 * rnd()); p.band = lead.band; p.far = false; p.walker = true;
      p.s = lead.s + 0.18 * (rnd() - 0.5); p.x = clampB(lead.x + p.off, p.band); p.xh = p.xt = p.x; p.v = lead.v;
      p.clip = lead.clip; lead.led = i; p.scale = fit.scale;
      crowd.setInstance(i, { ...fit, ...FRESH, body: sex, clip: lead.clip, speed: Math.abs(p.v), phase: rnd(), heading: p.v > 0 ? Math.PI : 0, x: p.x, y: 0, z: 0, lod: 1 });
      p.lod = 1;
      return;
    }
    const k = rnd();
    const role = k < 0.5 ? 'walker' : 'runner';
    const clip = k < 0.36 ? 'walk' : k < 0.5 ? 'brisk' : k < 0.86 ? 'jog' : 'run';      // paseo tranquilo · paso vivo · trote · carrera
    const fit = makeOutfit(id * 13 + 5, sex, role);
    // cada uno va a la velocidad de SU zancada (± 7 %): si lo llevas más rápido, la cadencia se acelera y parece de cuerda
    const v = crowd.speedOf(sex, clip, fit.scale) * (0.93 + 0.14 * rnd());
    p.clip = clip;
    const far = role === 'walker' && rnd() < 0.2;            // algunos paseantes van por la acera de enfrente
    let dir = rnd() < 0.5 ? 1 : -1;
    let x; let band;
    if (far) { band = BANDS.far; x = band[0] + (band[1] - band[0]) * rnd(); }
    else if (role === 'runner' && rnd() < 0.4) { band = BANDS.land; x = hasBikes ? 1.4 + 0.42 * rnd() : L.BIKE0 + 0.35 + 0.7 * rnd(); }      // corredores por el carril bici
    else if ((dir > 0) === (rnd() < 0.8)) { band = BANDS.land; x = 1.05 + 0.7 * rnd(); }                         // cada sentido, más o menos, por su derecha
    else { band = BANDS.sea; x = -1.05 - 0.55 * rnd(); }
    p.far = far; p.walker = role === 'walker'; p.band = band;
    p.v = dir * v;
    if (where === 'spread') p.s = me.S - BACK + rnd() * (AHEAD + BACK);
    else {
      const vr = p.v - me.v;
      if (vr > 0.25) p.s = me.S - BACK + 0.4 * rnd();
      else if (vr < -0.25) p.s = me.S + AHEAD - 6 * rnd();
      else { dir = -1; p.v = -v; p.s = me.S + AHEAD - 6 * rnd(); }
    }
    p.x = p.xh = p.xt = x; p.v0 = p.v; p.scale = fit.scale;
    crowd.setInstance(i, { ...fit, ...FRESH, body: sex, clip, speed: v, phase: rnd(), heading: p.v > 0 ? Math.PI : 0, x: p.x, y: 0, z: 0, lod: 1 });
    p.lod = 1;
  }

  // esquivar: quien va a alcanzar o a cruzarse con otro por su misma línea se aparta de lado con tiempo (los que se
  // cruzan, cada uno a su derecha) y vuelve a su sitio al pasar. Movimiento lateral con muelle: sin tirones.
  function steer(dt) {
    for (let i = 0; i < MOVERS; i++) {
      const p = P[i];
      if (p.mate != null || p.mode) continue;
      let xt = p.xh; let best = 3.4;
      const dir = p.v > 0 ? 1 : -1;
      for (let j = 0; j < MOVERS; j++) {
        if (j === i) continue;
        const q = P[j];
        if (q.mate === i || q.far !== p.far) continue;
        const d = (q.s - p.s) * dir;
        if (d <= 0.05 || d > 12) continue;
        const close = Math.abs(p.v) - q.v * dir;
        if (close < 0.2) continue;
        const ttc = d / close;
        if (ttc > best) continue;
        const dx = q.x - p.x;
        if (Math.abs(dx) > 0.72) continue;
        best = ttc;
        const side = Math.abs(dx) > 0.12 ? -Math.sign(dx) : (q.v * dir < 0 ? dir : (p.x > 0 ? -1 : 1));
        const a = clampB(q.x + side * 0.8, p.band); const b = clampB(q.x - side * 0.8, p.band);
        xt = Math.abs(a - q.x) >= Math.abs(b - q.x) - 0.15 ? a : b;
      }
      p.xt = xt;
      p.vx += ((p.xt - p.x) * 5.2 - p.vx * 4.5) * dt;
      p.x += p.vx * dt;
    }
  }

  // ── pararse a mirar el mar ──
  // Algún paseante se desvía hacia la barandilla, frena, se queda un rato (mirando el mar, apoyado o con el móvil) y
  // vuelve a arrancar, a veces por donde vino. Mientras se desvía va como un «monociclo»: avanza hacia donde mira y
  // gira con límite, así nunca se desliza de lado. La postura se funde con la de andar según la velocidad (clip2 + mix).
  function drive(p, aimS, aimX, vmax, dt, acc) {
    const dh = wrap(Math.atan2(aimX - p.x, -(aimS - p.s)) - p.h);
    p.h = wrap(p.h + clamp(dh, -2.6 * dt, 2.6 * dt));
    const tv = vmax * clamp((Math.cos(dh) - 0.15) / 0.6, 0, 1);
    p.sp += clamp(tv - p.sp, -2.4 * dt, acc * dt);
    p.x = Math.max(L.RAIL_X + 0.24, p.x + Math.sin(p.h) * p.sp * dt);
    p.s -= Math.cos(p.h) * p.sp * dt;
    p.v = -Math.cos(p.h) * p.sp;
  }
  const swapClips = (q) => {
    const c = q.clip; q.clip = q.clip2 || c; q.clip2 = c;
    const f = q.phase; q.phase = q.phase2 || 0; q.phase2 = f;
    q.mix = 1 - (q.mix || 0);
  };
  let stopCool = 4;
  function maybeStop(i, p, rel, dt, time) {
    if (p.far || !p.walker || p.led != null || rel < 16 || rel > 80) return;
    if (time < stopCool || rnd() > dt * 0.06) return;
    let busy = 0;
    for (const o of P) if (o.mode === 'arrive' || o.mode === 'stay') busy++;
    if (busy >= 3) return;
    // quien viene del lado de la avenida cruza tu carril: solo si te queda lejos
    if (p.x > 0 && rel - Math.max(0, me.v - p.v) * 6 < 16) return;
    const dir = p.v > 0 ? 1 : -1;
    const s = railSpot(p.s + dir * (Math.abs(p.v) * 2.0 + 1.6 + (p.x > 0 ? 2.2 : 0)));
    for (const st of SITES) if (st.x < -2.4 && Math.abs(st.s - s) < 1.5) return;
    for (const o of P) if (o.mode && Math.abs(o.tgt.s - s) < 1.5) return;
    const k = rnd();
    const stay = k < 0.34 && Math.abs(p.scale - 1) < 0.035 ? orClip(p.sex, 'lean', 'idle') : k < 0.56 ? orClip(p.sex, 'phone', 'idle') : 'idle';
    const onRail = stay === 'lean';
    p.tgt = { s, x: onRail ? L.RAIL_X + railOf(p.sex, stay, p.scale) : -2.86 + 0.12 * rnd(), face: SEA_FACE + (onRail ? 0 : 0.5 * (rnd() - 0.5)) };
    stopCool = time + 5 + 6 * rnd();
    p.stay = stay; p.mode = 'arrive'; p.t0 = time;
    EV.push(['arrive', i, +time.toFixed(1), +rel.toFixed(1), +p.x.toFixed(2), stay]);
    p.h = Math.atan2(p.vx, -p.v); p.sp = Math.hypot(p.vx, p.v);
    const q = crowd.getInstance(i);
    q.clip2 = stay; q.phase2 = rnd(); q.mix = 0;
  }
  function act(i, p, q, rel, dt, time) {
    const v0 = Math.abs(p.v0);
    const up = Math.min(1.0, 0.85 * v0);            // por encima de esta velocidad ya es andar del todo
    if (p.mode === 'arrive') {
      const dist = Math.hypot(p.tgt.x - p.x, p.tgt.s - p.s);
      // apunta un poco «detrás» del sitio para llegar de cara a la barandilla y no de lado
      drive(p, p.tgt.s, p.tgt.x + Math.min(dist * 0.55, 1.0), Math.min(v0, 0.22 + dist * 1.3), dt, 1.5);
      q.mix = 1 - sstep(0.15, up, p.sp);
      q.speed = p.sp;
      if (dist < 0.1 || time - p.t0 > 16) {
        p.mode = 'stay'; p.until = dist < 0.4 ? time + 5 + 15 * rnd() : 0;      // si no ha llegado, sigue su camino
        EV.push(['stay', i, +time.toFixed(1), +rel.toFixed(1), +p.x.toFixed(2), +dist.toFixed(2), +p.h.toFixed(2)]);
        swapClips(q);
      }
    } else if (p.mode === 'stay') {
      p.sp = Math.max(0, p.sp - 2.4 * dt);
      p.x = Math.max(L.RAIL_X + 0.24, p.x + Math.sin(p.h) * p.sp * dt); p.s -= Math.cos(p.h) * p.sp * dt; p.v = 0;
      const dh = wrap(p.tgt.face - p.h);
      p.h = wrap(p.h + clamp(dh, -1.7 * dt, 1.7 * dt));
      q.mix = Math.max(0, (q.mix || 0) - 2.5 * dt);
      q.speed = p.sp;
      if (time > p.until && !(rel > -2 && rel < 5)) {       // no arranca justo cuando pasas a su lado
        p.mode = 'leave';
        EV.push(['leave', i, +time.toFixed(1), +rel.toFixed(1)]);
        const dir = (p.v0 > 0 ? 1 : -1) * (rnd() < 0.3 ? -1 : 1);
        p.v0 = dir * v0;
        if (p.xh > 0 || p.xh < -1.6) { p.band = BANDS.sea; p.xh = -1.05 - 0.5 * rnd(); }   // sigue por el lado del mar
        swapClips(q); q.mix = 1;
      }
    } else {
      const dir = p.v0 > 0 ? 1 : -1;
      drive(p, p.s + dir * 1.7, p.xh, v0, dt, 1.3);
      const m = (1 - sstep(0.1, up, p.sp)) * 0.6;       // en cuanto decide irse suelta la postura de quieto
      q.mix += clamp(m - q.mix, -2.2 * dt, 2.2 * dt);
      q.speed = Math.max(p.sp, 0.001);
      if (Math.abs(p.x - p.xh) < 0.15 && Math.abs(wrap(p.h - (dir > 0 ? Math.PI : 0))) < 0.3 && p.sp > 0.8 * v0) {
        p.mode = null; p.v = p.v0; p.vx = Math.sin(p.h) * p.sp; p.xt = p.xh;
        EV.push(['go', i, +time.toFixed(1), +rel.toFixed(1), +p.x.toFixed(2)]);
        q.clip2 = null; q.mix = 0; q.speed = v0;
      }
    }
  }

  // gente quieta: sitios fijos del mundo (bancos cada 30 m en s ≡ 7,5; barandilla cada 20 m), elegidos por hash
  const SITES = [];
  function staticSites(S) {
    SITES.length = 0;
    const b0 = Math.floor((S - BACK - 7.5) / 30); const b1 = Math.floor((S + 110 - 7.5) / 30);
    for (let j = b0; j <= b1; j++) {
      const h = hash(j, 811);
      if (h > 0.66) continue;
      const s = 30 * j + 7.5;
      const two = h < 0.3;
      for (let n = 0; n < (two ? 2 : 1); n++) {
        const key = j * 8 + n;
        const k = hash(key, 17);
        SITES.push({ key, s: two ? s + (n ? 0.4 : -0.42) : s + 0.1, x: -2.28, heading: SEA_FACE, clip: k < 0.4 ? 'sit' : k < 0.72 ? 'sit2' : 'sit3', fb: 'sit', seat: true,
          look: two ? (n ? 0.3 : -0.3) : 0, wander: 0.3 });
      }
    }
    const r0 = Math.floor((S - BACK) / 20); const r1 = Math.floor((S + 110) / 20);
    for (let j = r0; j <= r1; j++) {
      const h = hash(j, 433);
      if (h > 0.5) continue;
      const s = railSpot(20 * j + 13 + 4 * hash(j, 71));
      const key = j * 8 + 4;
      if (h < 0.16) {       // dos charlando cara a cara: misma fase, se turnan
        SITES.push({ key, s: s - 0.42, x: -2.62, heading: Math.PI, clip: 'talk', fb: 'talk', pair: key });
        SITES.push({ key: key + 1, s: s + 0.42, x: -2.7, heading: 0.15, clip: 'talk2', fb: 'idle', pair: key });
      } else if (h < 0.27) SITES.push({ key, s, x: 0, heading: SEA_FACE, clip: 'lean', fb: 'idle', rail: true, wander: 0.25 });       // apoyado en la barandilla
      else if (h < 0.34) SITES.push({ key, s, x: -2.8, heading: SEA_FACE + 2.2 * (hash(j, 5) - 0.5), clip: 'phone', fb: 'idle' });       // con el móvil
      else if (h < 0.41) SITES.push({ key, s, x: 0, heading: SEA_FACE, clip: 'stretch', fb: 'idle', rail: true, role: 'runner' });       // corredor estirando
      else SITES.push({ key, s, x: -2.8, heading: SEA_FACE + 0.3 * (h - 0.45), clip: 'idle', fb: 'idle', wander: 0.45 });               // mirando el mar
    }
    if (SITES.length > STATIC_MAX) SITES.length = STATIC_MAX;
  }
  // cada sitio conserva su hueco mientras se ve: si no, al entrar o salir uno saltaría la postura de todos
  const slotOf = new Map();
  const slotSite = new Array(STATIC_MAX).fill(null);

  // ── por la orilla: unos pocos paseando descalzos junto al agua (lejos: dan vida a la playa) ──
  const shoreX = (s) => L.SEA_X + 2.8 * Math.sin(-s * 0.008727) + 1.4 * Math.sin(-s * 0.02618 + 1.0) - 0.8;
  const SH = Array.from({ length: SHORE }, () => ({ s: 0, v: 0, off: 0 }));
  function castShore(j, where) {
    const p = SH[j];
    const sex = rnd() < 0.5 ? 'f' : 'm';
    const fit = makeOutfit(7000 + ident++ * 11, sex, 'walker');
    const v = crowd.speedOf(sex, 'walk', fit.scale) * (0.9 + 0.12 * rnd());
    p.v = (rnd() < 0.5 ? 1 : -1) * v;
    p.off = 3.4 + 2.2 * rnd();
    if (where === 'spread') p.s = me.S - 20 + rnd() * 190;
    else p.s = p.v - me.v > 0 ? me.S - 20 : me.S + 170;
    crowd.setInstance(MOVERS + STATIC_MAX + j, { ...fit, ...FRESH, body: sex, clip: 'walk', speed: v, phase: rnd(), heading: p.v > 0 ? Math.PI : 0, x: 0, y: L.BEACH_Y, z: 0, lod: 1 });
  }

  // ── ciclistas: la persona pedalea (clip `ride`) y la bici gira ruedas y bielas con su misma fase ──
  const BK = Array.from({ length: BIKES }, () => ({ s: 0, v: 0, x: 0, scale: 1, col: 0xffffff, dist: 0 }));
  let bikeGeo = null; let bFrame = null; let bWheel = null; let bCrank = null; let bikeMat = null;
  const bikeI = (j) => MOVERS + STATIC_MAX + SHORE + j;
  if (hasBikes) {
    bikeGeo = createBikeGeometries(THREE, people.bodies.m.clips.ride.bike || {});
    bikeMat = std(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.35, envMapIntensity: 0.8 }));
    const mk = (geo, n) => { const m = new THREE.InstancedMesh(geo, bikeMat, n); m.frustumCulled = false; m.count = 0; for (let i = 0; i < n; i++) m.setColorAt(i, new THREE.Color(1, 1, 1)); root.add(m); shadows.cast(m); return m; };
    bFrame = mk(bikeGeo.frame, BIKES); bWheel = mk(bikeGeo.wheel, BIKES * 2); bCrank = mk(bikeGeo.cranks, BIKES);
  }
  function castBike(j, where) {
    const b = BK[j];
    const sex = rnd() < 0.5 ? 'f' : 'm';
    const sporty = rnd() < 0.35 && crowd.clipOf(sex, 'ride2');
    const clip = sporty ? 'ride2' : 'ride';
    const fit = makeOutfit(9000 + ident++ * 17, sex, sporty ? 'runner' : 'walker');
    fit.scale = Math.min(1.03, Math.max(0.97, fit.scale));
    const v = crowd.speedOf(sex, clip, fit.scale) * (0.88 + 0.24 * rnd());
    const dir = rnd() < 0.5 ? 1 : -1;
    b.v = dir * v; b.scale = fit.scale; b.col = BIKE_COLORS[Math.floor(rnd() * BIKE_COLORS.length)]; b.dist = rnd() * 10;
    b.x = (dir > 0 ? L.BIKE1 - 0.42 : L.BIKE0 + 0.42) + 0.12 * (rnd() - 0.5);       // cada sentido por su derecha
    if (where === 'spread') b.s = me.S - 25 + rnd() * 220;
    else b.s = b.v - me.v > 0 ? me.S - 25 - 30 * rnd() : me.S + 195 + 40 * rnd();
    crowd.setInstance(bikeI(j), { ...fit, ...FRESH, body: sex, clip, speed: v, phase: rnd(), heading: dir > 0 ? Math.PI : 0, x: b.x, y: 0, z: 0, lod: 1 });
  }
  const bObj = new THREE.Object3D(); const bPart = new THREE.Object3D(); const bM = new THREE.Matrix4(); const bCol = new THREE.Color();
  function updateBikes(S, dt) {
    if (!hasBikes) return;
    const d = bikeGeo.dims;
    let n = 0;
    const pin = globalThis.PASEO?.bikeAt;              // solo laboratorio: clava los dos primeros ciclistas a esa distancia
    for (let j = 0; j < BIKES; j++) {
      const b = BK[j];
      b.s += b.v * dt; b.dist += Math.abs(b.v) * dt;
      if (pin != null && j < 2) b.s = S + pin + j * 4.5;
      let rel = b.s - S;
      if (rel < -60 || rel > 240) { castBike(j, 'edge'); rel = b.s - S; }
      const q = crowd.getInstance(bikeI(j));
      const vis = rel > -25 && rel < 195;
      q.on = vis;
      if (!vis) continue;
      const h = (b.v > 0 ? Math.PI : 0) - Math.atan(bend.turnAt(-rel));
      q.x = b.x; q.z = -rel; q.heading = h; q.lod = rel > -3 && rel < NEAR ? 0 : rel > FAR_LOD ? 2 : 1;
      bObj.position.set(b.x, 0, -rel); bObj.rotation.set(0, h, 0); bObj.scale.setScalar(b.scale); bObj.updateMatrix();
      bFrame.setMatrixAt(n, bObj.matrix); bFrame.setColorAt(n, bCol.set(b.col));
      const spin = b.dist / (d.wheelR * b.scale);
      for (let w = 0; w < 2; w++) {
        bPart.position.set(0, d.wheelR, w ? d.front : d.rear); bPart.rotation.set(spin, 0, 0); bPart.updateMatrix();
        bM.multiplyMatrices(bObj.matrix, bPart.matrix); bWheel.setMatrixAt(n * 2 + w, bM);
      }
      bPart.position.set(d.bb[0], d.bb[1], d.bb[2]); bPart.rotation.set(q.phase * Math.PI * 2, 0, 0); bPart.updateMatrix();
      bM.multiplyMatrices(bObj.matrix, bPart.matrix); bCrank.setMatrixAt(n, bM);
      n++;
    }
    bFrame.count = bCrank.count = n; bWheel.count = n * 2;
    for (const m of [bFrame, bWheel, bCrank]) { m.visible = n > 0; m.instanceMatrix.needsUpdate = true; }
    bFrame.instanceColor.needsUpdate = true;
  }

  // ── coches ──
  const carPack = await loadCars(THREE, new URL('../../../../../assets/world/paseo/cars-1/', import.meta.url).href);
  const cars = carPack.geos;
  const kinds = Object.keys(cars);
  const carMat = std(carPack.material({ head: look.lights > 0.6 ? 0.55 : look.lights > 0.2 ? 0.1 : 0, tail: look.lights > 0.6 ? 0.5 : 0.06, envMapIntensity: 0.9 }));
  const parkMat = std(carPack.material({ head: 0, tail: 0, envMapIntensity: 0.9 }));
  const PAINT = 0.86;       // el material nuevo ya limita el brillo: con 0,68 los aparcados a la sombra se quedaban todos negros
  const PARK_NEAR = 35;     // aparcados a menos de esto (m): malla original; más allá, la ligera
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const mkCars = (geo, n, parent, mat = carMat) => {
    const m = new THREE.InstancedMesh(geo, mat, n);
    m.frustumCulled = false;
    for (let i = 0; i < n; i++) m.setColorAt(i, col.set(0xffffff));
    m.count = 0;
    parent.add(m);
    return m;
  };
  // aparcados: una fila que no se repite (hueco cada 5,6 m; algunos vacíos). El layout (al cambiar de hueco base) fija
  // qué coche hay en cada hueco; cada fotograma se reparte entre malla cercana y ligera según su distancia real.
  const PARK_D = 5.6;
  // qué coche toca en el hueco k: mezcla de calle mediterránea (muchos utilitarios, pocos todoterrenos) y nunca
  // el mismo modelo que el del hueco anterior (antes salían tres iguales seguidos)
  const MIX = ['hatch', 'compact', 'sedan', 'hatch', 'wagon', 'compact', 'sedan', 'coupe', 'minivan', 'hatch', 'suv', 'sport'].filter((k) => cars[k]);
  const rawKind = (k) => MIX[Math.floor(hash(k, 77) * MIX.length) % MIX.length];
  const parkKind = (k) => { const a = rawKind(k); return a !== rawKind(k - 1) ? a : MIX[(MIX.indexOf(a) + 1 + Math.floor(hash(k, 79) * 3)) % MIX.length]; };
  const NPARK = Math.ceil(300 / PARK_D) + 3;
  const parked = {};
  const parkSlots = [];
  const parkRow = makeRow(THREE, root, {
    D: PARK_D, n: NPARK, back: 3,
    layout(_b, row) {
      parkSlots.length = 0;
      for (let i = 0; i < NPARK; i++) {
        const k = row.kOf(i);
        const h = hash(k, 3301);
        if (h > 0.8) continue;
        const kind = parkKind(k);
        dummy.position.set(L.PARK0 + 1.06 + 0.12 * (hash(k, 5) - 0.5), 0, row.zOf(i) + 0.5 * (hash(k, 9) - 0.5));
        dummy.rotation.set(0, 0.03 * (hash(k, 11) - 0.5), 0);
        dummy.updateMatrix();
        parkSlots.push({ kind, z: dummy.position.z, x: dummy.position.x, m: dummy.matrix.clone(), c: CAR_COLORS[Math.floor(hash(k, 19) * CAR_COLORS.length) % CAR_COLORS.length] });
      }
    },
  });
  for (const k of kinds) {
    parked[k] = { near: mkCars(cars[k].near, NPARK, parkRow.group, parkMat), far: mkCars(cars[k].far, NPARK, parkRow.group, parkMat) };
    shadows.cast(parked[k].near); shadows.cast(parked[k].far);
  }
  const parkCnt = {};
  function placeParked() {
    const off = parkRow.group.position.z;
    for (const k of kinds) parkCnt[k] = [0, 0];
    for (const p of parkSlots) {
      const wz = p.z + off;
      const lvl = Math.hypot(p.x, wz) < PARK_NEAR ? 0 : 1;
      const m = lvl === 0 ? parked[p.kind].near : parked[p.kind].far;
      const n = parkCnt[p.kind][lvl]++;
      m.setMatrixAt(n, p.m);
      m.setColorAt(n, col.set(p.c).multiplyScalar(PAINT));
    }
    for (const k of kinds) for (let lvl = 0; lvl < 2; lvl++) {
      const m = lvl === 0 ? parked[k].near : parked[k].far;
      m.count = parkCnt[k][lvl]; m.visible = m.count > 0;
      if (m.count) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
    }
  }

  // tráfico: carril cercano de frente, carril lejano en tu sentido
  const traffic = {};
  for (const k of kinds) {
    traffic[k] = { near: mkCars(cars[k].near, TRAFFIC, root), far: mkCars(cars[k].far, TRAFFIC, root) };
    shadows.cast(traffic[k].near); shadows.cast(traffic[k].far);
  }
  const T = Array.from({ length: TRAFFIC }, () => ({ s: 0, v: 0, x: 0, kind: kinds[0], color: 0xffffff }));
  function castCar(i, where) {
    const c = T[i];
    const dir = rnd() < 0.5 ? 1 : -1;
    c.kind = pick(kinds);
    c.color = pick(CAR_COLORS);
    c.v = dir * (9.5 + 4 * rnd());
    c.x = dir > 0 ? L.ROAD0 + L.LANE * 1.5 : L.ROAD0 + L.LANE * 0.5;
    if (where === 'spread') c.s = me.S - CAR_BACK + rnd() * (CAR_AHEAD + CAR_BACK);
    else c.s = (c.v - me.v > 0) ? me.S - CAR_BACK - 40 * rnd() : me.S + CAR_AHEAD + 60 * rnd();
  }

  // solo para el laboratorio: qué ha pasado con los que se paran
  const EV = [];
  if (globalThis.PASEO) globalThis.PASEO.vida = { P, SITES, EV, me, BK };

  function reseed() {
    for (let i = 0; i < MOVERS; i++) cast(i, 'spread');
    for (let i = 0; i < TRAFFIC; i++) castCar(i, 'spread');
    for (let j = 0; j < SHORE; j++) castShore(j, 'spread');
    if (hasBikes) for (let j = 0; j < BIKES; j++) castBike(j, 'spread');
  }

  return {
    update(f, S) {
      const time = f.time ?? 0;
      let dt = me.time == null ? 0 : time - me.time;
      me.time = time;
      if (!(dt > 0) || dt > 0.25) dt = 0;
      const dS = me.S == null ? 1e9 : S - me.S;
      me.S = S;
      if (Math.abs(dS) > 40) { me.v = 2.6; reseed(); } else if (dt > 0) me.v += (dS / dt - me.v) * Math.min(1, dt * 2);

      // caminantes y corredores
      if (dt > 0) steer(dt);
      for (let i = 0; i < MOVERS; i++) {
        const p = P[i];
        const q = crowd.getInstance(i);
        if (p.mate != null) {
          const lead = P[p.mate];
          if (lead.gen !== p.leadGen) cast(i, 'edge');
          if (p.mate != null) { p.v = lead.v; p.s += p.v * dt; p.s += (lead.s - p.s) * Math.min(1, dt * 0.5) * 0.2; p.x = clampB(lead.x + p.off, p.band); p.vx = lead.vx; }
        } else if (!p.mode) {
          p.s += p.v * dt;
          if (dt > 0) maybeStop(i, p, p.s - S, dt, time);
        } else if (dt > 0) act(i, p, q, p.s - S, dt, time);
        let rel = p.s - S;
        if (rel < -BACK || rel > AHEAD) { cast(i, 'edge'); rel = p.s - S; }
        // tres niveles: detallado junto a ti, medio hasta ~45 m, ligero más allá (con margen para que no parpadee al cambiar)
        const far2 = rel > (p.lod === 2 ? FAR_LOD - 4 : FAR_LOD) || (p.far && rel > 20);
        const lod = far2 ? 2 : p.far ? 1 : (p.lod === 0 ? (rel > -3 && rel < NEAR + 2 ? 0 : 1) : (rel > -2 && rel < NEAR ? 0 : 1));
        p.lod = lod;
        const h0 = p.mode ? p.h : Math.atan2(p.vx, -p.v);
        // la mirada: al mar de vez en cuando, a su pareja, a quien se cruza (tú)… y quieto, pasea la vista
        let lk = 0;
        if (p.mode === 'stay') lk = 0.4 * Math.sin(time * 0.33 + p.id) + 0.15 * Math.sin(time * 0.9 + p.id * 2.3);
        else if (!p.mode && !p.far) {
          const pal = p.mate != null ? P[p.mate] : p.led != null && P[p.led].mate === i ? P[p.led] : null;
          const me2 = wrap(Math.atan2(-p.x, rel) - h0);
          if (p.glance < 0.4 && rel > 3.5 && rel < 10 && Math.abs(me2) < 0.9) lk = me2;
          else if (pal && Math.sin(time * 0.37 + (p.mate != null ? 0 : 2.6) + p.id) > 0.25) lk = clamp(wrap(Math.atan2(pal.x - p.x, -(pal.s - p.s)) - h0), -0.7, 0.7);
          else if (p.walker && Math.sin(time * 0.23 + p.id * 1.7) > 0.6) lk = clamp(wrap(SEA_FACE - h0), -0.75, 0.75);
        }
        p.look += (lk - p.look) * Math.min(1, dt * 3.5);
        q.look = p.look;
        // el camino se curva desplazando en x: el cuerpo tiene que girar lo mismo o iría de lado en las curvas
        q.x = p.x; q.z = -rel; q.lod = lod; q.heading = h0 - Math.atan(bend.turnAt(-rel));
      }
      // gente quieta
      staticSites(S);
      const seen = new Set();
      for (const site of SITES) {
        let j = slotOf.get(site.key);
        if (j == null) {
          j = slotSite.indexOf(null);
          if (j < 0) continue;
          slotOf.set(site.key, j); slotSite[j] = site.key;
          const sex = hash(site.key, 3) < 0.5 ? 'f' : 'm';
          const fit = makeOutfit(Math.abs(site.key) * 7 + 1001, sex, site.role || 'walker');
          if (site.rail || site.seat) fit.scale = clamp(fit.scale, 0.97, 1.03);      // banco y tubo solo casan cerca de la escala 1
          const clip = orClip(sex, site.clip, site.fb);
          const c = crowd.clipOf(sex, clip);
          const ph = (hash(site.pair ?? site.key, 29) + time / c.dur) % 1;     // la pareja que charla comparte fase
          const x = site.rail ? L.RAIL_X + railOf(sex, clip, fit.scale) : site.x;
          const y = site.seat ? 0.45 - (c.seat ?? 0.387) * fit.scale : 0;
          crowd.setInstance(MOVERS + j, { ...fit, ...FRESH, body: sex, clip, speed: null, phase: ph, heading: site.heading, x, y, z: 0, lod: 1 });
        }
        seen.add(j);
        const rel = site.s - S;
        const q = crowd.getInstance(MOVERS + j);
        q.on = true; q.z = -rel; q.lod = rel > -3 && rel < NEAR ? 0 : rel > FAR_LOD ? 2 : 1;
        q.heading = site.heading - Math.atan(bend.turnAt(-rel));
        q.look = (site.look || 0) + (site.wander || 0) * Math.sin(time * 0.29 + site.key * 1.3);
      }
      for (let j = 0; j < STATIC_MAX; j++) {
        if (seen.has(j) || slotSite[j] == null) continue;
        slotOf.delete(slotSite[j]); slotSite[j] = null; crowd.hide(MOVERS + j);
      }
      for (let j = 0; j < SHORE; j++) {
        const p = SH[j];
        p.s += p.v * dt;
        let rel = p.s - S;
        if (rel < -22 || rel > 172) { castShore(j, 'edge'); rel = p.s - S; }
        const q = crowd.getInstance(MOVERS + STATIC_MAX + j);
        const slope = (shoreX(p.s + 1) - shoreX(p.s - 1)) / 2;      // la orilla entra y sale: caminan siguiéndola
        q.on = true; q.x = shoreX(p.s) + p.off; q.z = -rel; q.lod = rel > 25 ? 2 : 1;
        q.heading = Math.atan2(slope * p.v, -p.v) - Math.atan(bend.turnAt(-rel));
        q.look = clamp(wrap(SEA_FACE - (p.v > 0 ? Math.PI : 0)), -0.6, 0.6) * (0.5 + 0.5 * Math.sin(time * 0.2 + j * 2.1));
      }
      if (hasBikes) for (let j = 0; j < BIKES; j++) { const b = BK[j]; const q = crowd.getInstance(bikeI(j)); q.z = -(b.s + b.v * dt - S); }
      crowd.update(dt);
      updateBikes(S, dt);

      // coches
      parkRow.update(S);
      placeParked();
      const cnt = {};
      for (const k of kinds) cnt[k] = [0, 0];
      for (let i = 0; i < TRAFFIC; i++) {
        const c = T[i];
        c.s += c.v * dt;
        let rel = c.s - S;
        if (rel < -CAR_BACK - 45 || rel > CAR_AHEAD + 65) { castCar(i, 'edge'); rel = c.s - S; }
        if (rel < -CAR_BACK || rel > CAR_AHEAD) continue;
        const near = Math.abs(rel) < CAR_NEAR ? 0 : 1;
        const m = near === 0 ? traffic[c.kind].near : traffic[c.kind].far;
        const n = cnt[c.kind][near]++;
        dummy.position.set(c.x, 0, -rel);
        dummy.rotation.set(0, c.v > 0 ? 0 : Math.PI, 0);
        dummy.updateMatrix();
        m.setMatrixAt(n, dummy.matrix);
        m.setColorAt(n, col.set(c.color).multiplyScalar(PAINT));
      }
      for (const k of kinds) {
        const t = traffic[k];
        t.near.count = cnt[k][0]; t.far.count = cnt[k][1];
        for (const m of [t.near, t.far]) { m.visible = m.count > 0; if (m.count) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } }
      }
    },
    dispose() {
      crowd.dispose(); crowdSh.dispose(); carPack.dispose();
      if (bikeGeo) { bikeGeo.frame.dispose(); bikeGeo.wheel.dispose(); bikeGeo.cranks.dispose(); bikeMat.dispose(); }
    },
  };
}
