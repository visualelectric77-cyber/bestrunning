// Pruebas de «Ruta real» como clase (js/training/route-class.js): node tools/test-route-class.mjs
import { normalizeRoute, saveRoute, loadRoute, inclineBlocks, routeGain, buildRouteWorkout, isRouteTemplate, saveCatalog, loadCatalog, applyRouteWorld, worldWorkoutId, worldEligible, parseWorldTemplate } from '../js/training/route-class.js';
import { buildWorkout } from '../js/training/generator.js';
import { TEMPLATES } from '../js/training/templates.js';
import { workoutFromId } from '../js/training/generator.js';
import { createEngine } from '../js/player/engine.js';

const fails = [];
let n = 0;
const ok = (c, msg) => { n++; if (!c) fails.push(msg); };

const mem = new Map();
const st = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.localStorage = st;

const LV = { jog: 8, run: 10, fast: 11.4, sprint: 12.8 };
const TM = { hasIncline: true, maxIncline: 12, minSpeed: 1, maxSpeed: 18 };
// perfil inventado: llano 1 km, sube 40 m en 0,8 km (5 %), baja 30 m en 0,6 km, llano hasta 4 km
const prof = [];
for (let k = 0; k <= 4.0001; k += 0.05) {
  const x = Math.round(k * 1000) / 1000;
  const e = x < 1 ? 10 : x < 1.8 ? 10 + (x - 1) * 50 : x < 2.4 ? 50 - (x - 1.8) * 50 : 20;
  prof.push([x, e]);
}

// normalizeRoute
ok(normalizeRoute(null) === null, 'null no es ruta');
ok(normalizeRoute({ id: 'a', km: 0.1 }) === null, 'menos de 300 m no vale');
ok(normalizeRoute({ id: 'a', km: 80 }) === null, 'más de 50 km no vale');
ok(normalizeRoute({ id: '!!', km: 3 }) === null, 'id vacío tras limpiar no vale');
const nr = normalizeRoute({ id: 'Ab-12', name: '  Mi   ruta ', km: 3, profile: [[2, 5], [0, 1], ['x', 3], [9, 4]] });
ok(nr && nr.id === 'ab12' && nr.name === 'Mi ruta', 'id y nombre limpios');
ok(nr && nr.profile.length === 2 && nr.profile[0][0] === 0, 'perfil ordenado y sin puntos fuera de la ruta');

// guardar / cargar
const r = saveRoute({ id: 'val1', name: 'Valencia', km: 4, profile: prof }, st);
ok(r && loadRoute('val1', st)?.km === 4, 'se guarda y se carga');
for (let i = 0; i < 8; i++) saveRoute({ id: `x${i}`, name: 'x', km: 1 }, st);
ok(loadRoute('val1', st) === null, 'solo se guardan las últimas 6');
saveRoute({ id: 'val1', name: 'Valencia', km: 4, profile: prof }, st);

// tramos de inclinación
const bl = inclineBlocks(r, { maxIncline: 12 });
ok(bl.length >= 3, `hay llano, cuesta y llano (${bl.length} tramos)`);
ok(Math.abs(bl[0].fromKm) < 1e-9 && Math.abs(bl[bl.length - 1].toKm - 4) < 1e-9, 'los tramos cubren de 0 a 4 km');
ok(bl.every((b, i) => i === 0 || Math.abs(b.fromKm - bl[i - 1].toKm) < 1e-9), 'tramos seguidos, sin huecos');
ok(bl.every((b) => b.incline >= 0 && b.incline <= 12 && Number.isInteger(b.incline)), 'inclinación entera entre 0 y 12');
ok(bl.every((b, i) => i === 0 || b.incline !== bl[i - 1].incline), 'tramos iguales seguidos, fundidos');
ok(bl.some((b) => b.incline >= 4), 'la subida del 5 % sale como cuesta (≥4 %)');
ok(bl.filter((b) => b.fromKm >= 1.9 && b.toKm <= 2.4).every((b) => b.incline === 0), 'la bajada va plana');
ok(bl.every((b) => b.toKm - b.fromKm >= 0.25), 'ningún tramo de menos de ~300 m');
ok(inclineBlocks(r, { maxIncline: 2 }).every((b) => b.incline <= 2), 'respeta la inclinación máxima de la cinta');
ok(inclineBlocks({ km: 3, profile: [] }).every((b) => b.incline === 0), 'sin perfil, todo llano');
const g = routeGain(r);
ok(g >= 30 && g <= 42, `desnivel positivo ~40 m (${g})`);

// clase
const w = buildRouteWorkout(r, { levels: LV, treadmill: TM });
ok(w && isRouteTemplate(w.templateId), 'clase con plantilla route-');
const rs = w.segments.filter((s) => s.race);
ok(rs.length === bl.length, 'un tramo de clase por tramo de inclinación');
ok(rs.every((s) => Array.isArray(s.routeKm) && s.routeKm[1] > s.routeKm[0]), 'cada tramo sabe sus km de ruta');
ok(rs.every((s, i) => s.incline === bl[i].incline), 'la clase lleva la inclinación de la ruta');
ok(rs.every((s) => s.speed <= 10 + 1e-9 && s.speed >= LV.jog - 1e-9), 'en cuesta se baja algo la velocidad, nunca por debajo del trote');
ok(rs.find((s) => s.incline === 0).speed === 10, 'el llano va a tu velocidad de correr');
ok(w.realroute.start === 300 && w.realroute.end === 300 + rs.reduce((a, s) => a + s.sec, 0), 'realroute.start/end en segundos de clase');
ok(w.segments.every((s) => s.sec > 0 && s.speed > 0), 'todos los tramos con tiempo y velocidad');
const flat = buildRouteWorkout(r, { levels: LV, treadmill: { ...TM, hasIncline: false } });
ok(flat.segments.every((s) => s.incline === 0), 'sin «Mi cinta tiene inclinación», todo plano');
ok(/Activa «Mi cinta tiene inclinación»/.test(flat.description), 'y la descripción lo dice');
const fast = buildRouteWorkout(r, { levels: LV, treadmill: TM, speed: 12.3 });
ok(fast.id.split('~')[2] === (123).toString(36), 'la velocidad va en la semilla del id');

// id → clase (generator.workoutFromId)
const w2 = workoutFromId(w.id, { levels: LV, treadmill: TM });
ok(w2 && w2.id === w.id && w2.segments.length === w.segments.length, 'workoutFromId reconstruye la clase de la ruta');
ok(workoutFromId('route-nohay~30~2s~100', { levels: LV, treadmill: TM }) === null, 'ruta que no está guardada → null');

// ── Mundo ruta: una clase normal por una ruta del catálogo ──
const cat = saveCatalog([{ id: 'valmar', name: 'Maratón Valencia · final', km: 8, profile: prof.map(([k, e]) => [k * 2, e]) }, { id: 'valmar', name: 'dup', km: 3 }, { id: '', km: 2 }], st);
ok(cat.length === 1 && loadCatalog(st).length === 1, 'catálogo: sin repetidos ni rutas inválidas');
ok(loadRoute('valmar', st)?.name === 'Maratón Valencia · final', 'loadRoute encuentra las del catálogo');
ok(parseWorldTemplate('rw-valmar-easy-strides')?.templateId === 'easy-strides' && parseWorldTemplate('easy-strides') === null, 'parseWorldTemplate');
let nWorld = 0;
for (const t of TEMPLATES) {
  const base = buildWorkout(t.id, { minutes: 40, seed: 3, levels: LV, hasIncline: true, treadmill: TM });
  if (!base || !worldEligible(base)) continue;
  const ww = applyRouteWorld(base, loadRoute('valmar', st), { treadmill: TM });
  if (!ww) { fails.push(`${t.id}: sin mundo ruta`); continue; }
  nWorld++;
  const sb = base.segments.reduce((a, x) => a + x.sec, 0), sw = ww.segments.reduce((a, x) => a + x.sec, 0);
  if (sb !== sw) fails.push(`${t.id}: el mundo ruta cambia la duración (${sb} → ${sw})`);
  if (!ww.segments.every((x) => x.sec >= 5)) fails.push(`${t.id}: tramo de menos de 5 s`);
  for (let i = 0; i < base.segments.length; i++) {
    const b0 = base.segments[i];
    if (['fast', 'sprint', 'warmup', 'cooldown'].includes(b0.zone) || b0.amrap) {
      // estos tramos no se tocan (mismo número de tramos con su zona, velocidad e inclinación)
      if (!ww.segments.some((x) => x.zone === b0.zone && x.speed === b0.speed && (x.incline || 0) === (b0.incline || 0))) fails.push(`${t.id}: tocó un tramo ${b0.zone}`);
    }
  }
  if (!ww.segments.every((x) => (x.incline || 0) >= 0 && (x.incline || 0) <= 12)) fails.push(`${t.id}: inclinación fuera de 0–12`);
  ok(ww.id === worldWorkoutId(base, 'valmar'), `${t.id}: id del mundo ruta`);
  const again = workoutFromId(ww.id, { levels: LV, treadmill: TM });
  if (!again || again.segments.length !== ww.segments.length) fails.push(`${t.id}: workoutFromId no rehace el mundo ruta igual`);
  ok(ww.realroute.world && ww.realroute.offset <= 8 && Math.abs(ww.realroute.offset + ww.segments.reduce((a, x) => a + (x.speed * x.sec) / 3600, 0) - 8) < 0.6, `${t.id}: la salida hace acabar en la meta`);
}
ok(nWorld >= 50, `mundo ruta probado en ${nWorld} plantillas`);
const base0 = buildWorkout(TEMPLATES[0].id, { minutes: 30, seed: 1, levels: LV, treadmill: TM });
const flatW = applyRouteWorld(base0, loadRoute('valmar', st), { treadmill: { ...TM, hasIncline: false } });
ok(flatW && flatW.segments.length === base0.segments.length && flatW.segments.every((x, i) => x.incline === base0.segments[i].incline && x.speed === base0.segments[i].speed), 'sin inclinación en la cinta, la clase queda igual (solo el mapa)');
ok(applyRouteWorld(w, loadRoute('valmar', st), { treadmill: TM }) === null, 'una clase de ruta no admite mundo ruta');

// motor: los tramos de ruta acaban por METROS aunque cambie la velocidad
const clock = { t: 1_000_000 };
const eng = createEngine(w, { now: () => clock.t, autoTick: false, treadmill: TM });
const tick = (sec) => { clock.t += sec * 1000; eng.tick(); };
eng.start();
let guard = 0;
while (eng.getState().segIndex < 2 && guard++ < 10000) tick(1);
const i0 = eng.getState().segIndex;
ok(i0 === 2, 'tras el calentamiento empieza la ruta');
const seg0 = w.segments[2];
eng.adjustSpeed(2);
let t = 0;
while (eng.getState().segIndex === 2 && t < 10000) { tick(1); t++; }
const lenKm = seg0.routeKm[1] - seg0.routeKm[0];
const expect = (lenKm / (seg0.speed + 2)) * 3600;
ok(Math.abs(t - expect) <= 8, `más rápido, el tramo de ruta dura menos (${t} s, esperado ~${Math.round(expect)} s)`);
eng.destroy?.();

if (fails.length) {
  console.log(`✗ test-route-class: ${fails.length} fallo(s):`);
  for (const f of fails) console.log(`  · ${f}`);
  process.exit(1);
}
console.log(`✓ test-route-class: ${n} comprobaciones correctas`);
