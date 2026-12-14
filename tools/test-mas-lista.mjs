// RITMUP · tests de «más lista» (14 dic 2026): remate que sube de nivel, velocidades que suben por la tendencia de tu
// pulso y marcas previstas con tu carrera real. Datos inventados (no son de nadie).
// Uso: node tools/test-mas-lista.mjs   (sale con código ≠ 0 si algo falla)
import { defaultState } from '../js/core/store.js';
import { buildWorkout, workoutFromId, remateOf, remateLevelOfId, rematePrefix, REMATE_MAX } from '../js/training/generator.js';
import { remateLevelFor } from '../js/training/planner.js';
import { aerobicTrend, applyFeedback } from '../js/training/progression.js';
import { raceVamNow, vamNow } from '../js/training/levels.js';
import { classAnalysis } from '../js/training/class-analysis.js';
import { addDays } from '../js/core/utils.js';

let failures = 0;
let passes = 0;
const ok = (cond, msg) => { if (cond) { passes++; return true; } failures++; process.stderr.write(`  ✗ ${msg}\n`); return false; };
const eq = (a, b, msg) => ok(a === b, `${msg}: esperado «${b}», obtenido «${a}»`);
const section = (t) => process.stdout.write(`• ${t}\n`);

const LV = { jog: 9.0, run: 10.4, fast: 11.8, sprint: 13.0 };
const TM = { maxSpeed: 16 };
const hardSum = (w) => w.segments.filter((s) => s.block === 'Remate' && s.zone !== 'jog');

/* ───────────── 1 · Remate por niveles ───────────── */
section('El remate sube de nivel');
{
  eq(rematePrefix(0), 'remate-', 'nivel 0: el prefijo de siempre');
  eq(rematePrefix(3), 'remate3-', 'nivel 3');
  eq(rematePrefix(99), `remate${REMATE_MAX}-`, 'nunca por encima del máximo');
  ok(remateOf('remate3-easy-fartlek')?.level === 3 && remateOf('remate3-easy-fartlek')?.base === 'easy-fartlek', 'se lee el nivel del id');
  eq(remateOf('remate3-no-existe'), null, 'plantilla que no existe: null');
  eq(remateLevelOfId('easy-fartlek~20~1~100'), null, 'clase sin remate: sin nivel');
  for (let seed = 1; seed <= 3; seed++) {
    let prev = null;
    for (let L = 0; L <= REMATE_MAX; L++) {
      const w = buildWorkout(`${rematePrefix(L)}easy-fartlek`, { minutes: 20, seed, levels: LV, treadmill: TM });
      const tag = `${w.remate.kind} nivel ${L}`;
      ok(w.remate.level <= L && w.remate.level >= L - 1, `${tag}: sale su nivel (o el anterior si no cabe): ${w.remate.level}`);
      eq(w.totalSec, 1200, `${tag}: la clase sigue durando 20′`);
      ok(JSON.stringify(workoutFromId(w.id, { levels: LV, treadmill: TM }).segments) === JSON.stringify(w.segments), `${tag}: se rehace igual desde su id`);
      ok(hardSum(w).every((s) => s.speed <= LV.sprint + 0.6 + 1e-9), `${tag}: nunca más de +0,6 sobre tu sprint`);
      const work = hardSum(w).reduce((a, s) => a + s.sec * s.speed, 0);
      if (prev != null && w.remate.level > prev.level) ok(work > prev.work - 1e-9, `${tag}: más trabajo que el nivel anterior`);
      prev = { level: w.remate.level, work };
      if (L > 0 && w.remate.level > 0) ok(/nivel/.test(w.coachNotes[0]), `${tag}: la nota dice el nivel`);
    }
  }
  const rect = buildWorkout(`${rematePrefix(5)}easy-fartlek`, { minutes: 20, seed: 3, levels: LV, treadmill: TM });
  ok(rect.remate.kind !== 'rectas' || hardSum(rect).every((s) => s.sec === 20), 'las rectas siguen siendo de 20″ (lo dice la frase grabada)');
  const cierre = [1, 2, 3].map((seed) => buildWorkout(`${rematePrefix(6)}easy-fartlek`, { minutes: 20, seed, levels: LV, treadmill: TM })).find((w) => w.remate.kind === 'cierre');
  eq(hardSum(cierre).reduce((a, s) => a + s.sec, 0), 240, 'el cierre sigue siendo de 4 minutos');

  // el nivel de cada día sale del último remate hecho
  const st = defaultState();
  const id = (L) => `${rematePrefix(L)}easy-fartlek~20~1~100`;
  const ses = (day, L, extra = {}) => ({ id: `s_${day}`, dayKey: day, workoutId: id(L), completionPct: 1, completed: true, feeling: 'hard', ...extra });
  eq(remateLevelFor(st, '2026-12-20'), 0, 'sin remates hechos: nivel 0');
  st.history = [ses('2026-12-18', 0)];
  eq(remateLevelFor(st, '2026-12-20'), 1, 'acabado «exigente»: sube a 1');
  eq(remateLevelFor(st, '2026-12-18'), 0, 'el mismo día no cambia');
  st.history = [ses('2026-12-18', 2, { feeling: 'max' })];
  eq(remateLevelFor(st, '2026-12-20'), 2, 'al límite: se queda');
  st.history = [ses('2026-12-18', 2, { feeling: 'fail' })];
  eq(remateLevelFor(st, '2026-12-20'), 1, 'no pude: baja');
  st.history = [ses('2026-12-18', 2, { completionPct: 0.5 })];
  eq(remateLevelFor(st, '2026-12-20'), 1, 'a medias: baja');
  st.history = [ses('2026-12-18', REMATE_MAX, { feeling: 'easy' })];
  eq(remateLevelFor(st, '2026-12-20'), REMATE_MAX, 'en el máximo no sube más');
  st.history = [ses('2026-12-10', 0), ses('2026-12-18', 3, { feeling: 'ok' }), { id: 'x', dayKey: '2026-12-19', workoutId: 'easy-fartlek~20~1~100', feeling: 'fail' }];
  eq(remateLevelFor(st, '2026-12-20'), 4, 'cuenta el último remate, no la última clase');

  // ficha: nivel y «Tu mejor remate»
  const w = buildWorkout(`${rematePrefix(3)}easy-fartlek`, { minutes: 20, seed: 3, levels: LV, treadmill: TM });
  const s = { id: 'today', dayKey: '2026-12-20', startedAt: '2026-12-20T06:00:00Z', workoutId: w.id, title: w.title, category: w.category, elapsedSec: 1200, plannedSec: 1200, completionPct: 1, completed: true, levelsAtStart: LV };
  const past = [{ id: 'p', dayKey: '2026-12-18', startedAt: '2026-12-18T06:00:00Z', workoutId: id(2), completionPct: 1, feeling: 'hard' }];
  const m = classAnalysis(s, { state: { levels: LV, history: [...past, s], profile: {} }, segments: w.segments })?.moments?.find((x) => x.key === 'remate');
  ok(m && m.label === 'Tu mejor remate' && /nivel 3/.test(m.note), `nivel más alto que nunca: «Tu mejor remate» (${JSON.stringify(m)})`);
  const past4 = [{ ...past[0], workoutId: id(4) }];
  const m2 = classAnalysis(s, { state: { levels: LV, history: [...past4, s], profile: {} }, segments: w.segments })?.moments?.find((x) => x.key === 'remate');
  ok(m2 && m2.label === 'Remate', 'por debajo de tu mejor: «Remate»');
}

/* ───────────── 2 · Tendencia de tu pulso ───────────── */
section('Las velocidades suben por la tendencia de tu pulso');
{
  const T = '2026-12-14';
  // una clase de 20′: 5′ a 8,5 y 15′ a 10,0 con pulso estable `hr10` a 10 km/h (y −9 a 8,5)
  const ses = (day, hr10) => {
    const hr = [];
    for (let t = 0; t < 1200; t += 10) hr.push([t, t < 300 ? hr10 - 9 : hr10]);
    return { id: `s_${day}`, dayKey: day, startedAt: `${day}T06:00:00Z`, plannedSec: 1200, elapsedSec: 1200, completionPct: 1, completed: true, workoutId: 'easy-fartlek~20~1~100', category: 'easy', hrSeries: hr, speedTrace: [[0, 8.5], [300, 10]], timeInZone: { jog: 300, run: 900 } };
  };
  const mk = (recentHr) => {
    const st = defaultState();
    st.levels = { ...LV };
    st.profile.hrMax = 185;
    for (let d = 45; d > 14; d -= 3) st.history.push(ses(addDays(T, -d), 150));
    for (let d = 12; d >= 1; d -= 3) st.history.push(ses(addDays(T, -d), recentHr));
    return st;
  };
  const better = mk(144);
  const same = mk(149);
  const tr = aerobicTrend(better, T);
  ok(tr && tr.ppm <= -4 && tr.n >= 3, `6 ppm menos a las mismas velocidades: tendencia clara (${JSON.stringify(tr)})`);
  ok(aerobicTrend(same, T).ppm > -4, 'casi igual: sin tendencia');
  eq(aerobicTrend(defaultState(), T), null, 'sin historial: null');

  const today = ses(T, 144);
  const r = applyFeedback(better, today, { feeling: 'ok' });
  ok(r.levels.jog === 9.1 && r.levels.run === 10.5, `sube trotar y correr +0,1 (${JSON.stringify(r.levels)})`);
  ok(/ppm menos/.test(r.message) && /sin esperar al test/.test(r.message), `y lo explica: «${r.message}»`);
  eq(r.progression.lastTrend, T, 'apunta el día');
  const again = applyFeedback({ ...better, levels: r.levels, progression: r.progression }, ses(addDays(T, 3), 144), { feeling: 'ok' });
  ok(!again.changes.some((c) => c.reason === 'trend'), 'no vuelve a subir por tendencia antes de 2 semanas');
  ok(!applyFeedback(same, ses(T, 149), { feeling: 'ok' }).changes.some((c) => c.reason === 'trend'), 'sin tendencia, no sube por ella');
  ok(!applyFeedback(better, today, { feeling: 'max' }).changes.some((c) => c.reason === 'trend'), 'tras una clase al límite, no sube');
  ok(!applyFeedback(better, { ...today, completionPct: 0.5 }, { feeling: 'ok' }).changes.some((c) => c.reason === 'trend'), 'a medias, no sube');
}

/* ───────────── 3 · Marcas con tu carrera real ───────────── */
section('Las marcas previstas cuentan con tu carrera real');
{
  const st = defaultState();
  st.levels = { jog: 8.9, run: 10.5, fast: 12.0, sprint: 13.3 };
  st.progression = { lastTest: { date: '2026-11-26', vam: 13.3 } };
  st.levelHistory = [{ date: '2026-11-01', levels: { jog: 8.6, run: 10.3, fast: 11.8, sprint: 13.0 }, reason: 'init' }];
  eq(raceVamNow(st, '2026-12-14').source, 'vam', 'sin carrera: la VAM de siempre');
  eq(raceVamNow(st, '2026-12-14').vam, vamNow(st).vam, 'sin carrera: el mismo número');
  st.history = [{ id: 'r', dayKey: '2026-11-12', startedAt: '2026-11-12T06:00:00Z', race: { key: '5k', km: 5, label: '5K', sec: 1663 }, feeling: 'hard' }];
  const r = raceVamNow(st, '2026-12-14');
  ok(r.source === 'race' && r.race?.sec === 1663, 'con una carrera reciente: manda la carrera, aunque el test sea más nuevo');
  ok(r.gain > 1 && r.gain <= 1.08, `y suma lo que han subido tus velocidades desde ella (${r.gain})`);
  ok(r.vam > r.race.vam && r.vam < 13.3, `VAM para predecir entre la de la carrera y la del test (${r.vam})`);
  const old = raceVamNow(st, '2027-02-25');
  ok(old.weight > 0 && old.weight < 1 && old.vam > r.vam, `carrera de hace 105 días: pesa menos (${old.weight}, ${old.vam})`);
  eq(raceVamNow(st, '2027-03-20').source, 'vam', 'de hace más de 120 días: ya no cuenta');
}

process.stdout.write(`\n${passes} bien · ${failures} mal\n`);
process.exit(failures ? 1 : 0);
