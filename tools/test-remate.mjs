// RITMUP · tests del remate de los días suaves (14 dic 2026): con entreno exigente, los días suaves acaban con unos
// minutos a tope (rectas, cierre o escalera) para que una clase de 20′ también merezca la pena.
// Datos inventados (no son de nadie). Uso: node tools/test-remate.mjs   (sale con código ≠ 0 si algo falla)
import { readFileSync } from 'node:fs';
import { defaultState } from '../js/core/store.js';
import { planDay, setPlannerToday } from '../js/training/planner.js';
import { buildWorkout, workoutFromId, remateBase, REMATE_PREFIX } from '../js/training/generator.js';
import { buildCueSchedule } from '../js/audio/coach.js';
import { PACK_SCRIPT } from '../js/audio/voice-pack.js';
import { classAnalysis } from '../js/training/class-analysis.js';
import { addDays } from '../js/core/utils.js';

let failures = 0;
let passes = 0;
const ok = (cond, msg) => { if (cond) { passes++; return true; } failures++; process.stderr.write(`  ✗ ${msg}\n`); return false; };
const eq = (a, b, msg) => ok(a === b, `${msg}: esperado «${b}», obtenido «${a}»`);
const section = (t) => process.stdout.write(`• ${t}\n`);

const LV = { jog: 9.0, run: 10.4, fast: 11.8, sprint: 13.0 };
const TM = { maxSpeed: 16 };
const HARD = new Set(['fast', 'sprint']);
const remSegs = (w) => w.segments.filter((s) => s.block === 'Remate');

/* ───────────── 1 · La clase ───────────── */
section('La clase con remate');
{
  eq(remateBase('remate-easy-fartlek'), 'easy-fartlek', 'prefijo + plantilla que existe: la plantilla');
  eq(remateBase('easy-fartlek'), null, 'sin prefijo: null');
  eq(remateBase('remate-no-existe'), null, 'plantilla que no existe: null');
  const kinds = new Set();
  for (let seed = 1; seed <= 6; seed++) {
    const w = buildWorkout(`${REMATE_PREFIX}easy-fartlek`, { minutes: 20, seed, levels: LV, treadmill: TM });
    const plain = buildWorkout('easy-fartlek', { minutes: 20, seed, levels: LV, treadmill: TM });
    ok(w && w.remate && w.id.startsWith(REMATE_PREFIX), `semilla ${seed}: trae remate (${w?.id})`);
    eq(w.totalSec, plain.totalSec, `semilla ${seed}: dura lo mismo que sin remate`);
    eq(w.templateId, 'easy-fartlek', `semilla ${seed}: la plantilla sigue siendo la de base`);
    ok(!plain.remate && !plain.segments.some((s) => HARD.has(s.zone)), `semilla ${seed}: sin remate no hay nada fuerte`);
    const r = remSegs(w);
    ok(r.some((s) => HARD.has(s.zone)), `semilla ${seed}: el remate tiene tramos a tope`);
    const cd = w.segments.findIndex((s) => s.zone === 'cooldown');
    const last = w.segments.lastIndexOf(r[r.length - 1]);
    ok(cd > last, `semilla ${seed}: el remate va antes de la vuelta a la calma`);
    eq(w.segments[0].zone, plain.segments[0].zone, `semilla ${seed}: el calentamiento no se toca`);
    ok(r.every((s) => s.speed <= TM.maxSpeed), `semilla ${seed}: nada por encima del tope de la cinta`);
    ok(/remate/i.test(w.coachNotes?.[0] || ''), `semilla ${seed}: la nota de la clase avisa del remate`);
    const back = workoutFromId(w.id, { levels: LV, treadmill: TM });
    ok(back && JSON.stringify(back.segments) === JSON.stringify(w.segments), `semilla ${seed}: se rehace igual desde su id`);
    kinds.add(w.remate.kind);
  }
  eq(kinds.size, 3, 'salen los tres tipos de remate');
  // el cierre dura 4 minutos subiendo (la frase grabada lo dice)
  for (let seed = 1; seed <= 6; seed++) {
    const w = buildWorkout(`${REMATE_PREFIX}easy-fartlek`, { minutes: 20, seed, levels: LV, treadmill: TM });
    if (w.remate.kind !== 'cierre') continue;
    eq(remSegs(w).filter((s) => s.zone !== 'jog').reduce((a, s) => a + s.sec, 0), 240, 'cierre: cuatro minutos subiendo');
    break;
  }
}

/* ───────────── 2 · En el plan ───────────── */
section('Solo con entreno exigente, en días suaves y fuera de la descarga');
{
  const T = '2026-12-14';
  setPlannerToday(T);
  const now = new Date(`${T}T12:00:00Z`);
  const mk = (effort) => {
    const st = defaultState();
    st.onboarded = true;
    st.plan.startDate = '2026-11-16';
    st.profile.effort = effort;
    st.levels = { ...st.levels, ...LV };
    return st;
  };
  const days = (st) => Array.from({ length: 28 }, (_, i) => addDays(T, i)).map((d) => ({ d, p: planDay(st, d, now) }));
  const hard = days(mk('hard'));
  const soft = days(mk(null));
  const withR = hard.filter((x) => x.p.workout?.remate);
  ok(withR.length >= 2, `exigente: días con remate en 4 semanas (${withR.length})`);
  ok(withR.every((x) => x.d >= '2026-12-15'), 'nunca antes del 15 dic (no cambia la clase de hoy)');
  ok(withR.every((x) => x.p.role === 'easy' && x.p.slot === 'easy'), 'solo en días suaves (no en el de evento)');
  const testWeek = hard.find((x) => x.p.kind === 'test');
  ok(testWeek && !withR.some((x) => x.d >= addDays(testWeek.d, -3) && x.d <= addDays(testWeek.d, 3)), 'la semana del test VAM, sin remate');
  ok(!withR.some((x) => x.d >= '2027-01-04' && x.d <= '2027-01-10'), 'la semana de descarga, sin remate');
  ok(!soft.some((x) => x.p.workout?.remate), 'entreno normal: nunca remate');
  ok(withR.every((x) => {
    const back = workoutFromId(x.p.workout.id, mk('hard'));
    return back && back.remate && back.totalSec === x.p.workout.totalSec;
  }), 'el id del plan se rehace con su remate');
}

/* ───────────── 3 · La voz ───────────── */
section('Lucía lo dice');
{
  const ids = ['remrectas_1', 'remcierre_1', 'remescalera_1', 'remdone_1'];
  ok(ids.every((id) => PACK_SCRIPT.some((c) => c.id === id)), 'las cuatro frases están en el guion del pack');
  const idx = JSON.parse(readFileSync(new URL('../audio/packs/lucia/index.json', import.meta.url), 'utf8')).clips;
  ok(ids.every((id) => idx.includes(id)), 'y en el pack de Lucía');
  for (let seed = 1; seed <= 6; seed++) {
    const w = buildWorkout(`${REMATE_PREFIX}easy-fartlek`, { minutes: 20, seed, levels: LV, treadmill: TM });
    const first = w.segments.findIndex((s) => s.block === 'Remate');
    const T = w.segments.slice(0, first).reduce((a, s) => a + s.sec, 0);
    for (const pack of [null, { available: idx }]) {
      const cues = buildCueSchedule(w, { chattiness: 'normal', pack, seed: 3 });
      const a = cues.find((c) => c.kind === 'remate');
      const b = cues.find((c) => c.kind === 'remateDone');
      const pre = cues.find((c) => c.kind === 'pre' && c.at > T - 15 && c.at < T);
      const tag = `${w.remate.kind} ${pack ? 'pack' : 'sistema'}`;
      ok(a && a.at < T && (!pre || a.at + 1 < pre.at), `${tag}: «Llega el remate» antes del pre-aviso de su primer tramo`);
      if (pack) ok(a?.clips?.[0] === `rem${w.remate.kind}_1` && b?.clips?.[0] === 'remdone_1', `${tag}: con las frases grabadas`);
      ok(b && b.at > T, `${tag}: «¡Remate hecho!» al acabar`);
      ok(!cues.some((c) => c.kind === 'lastBlock'), `${tag}: sin «último bloque» encima`);
    }
  }
  const plain = buildWorkout('easy-fartlek', { minutes: 20, seed: 1, levels: LV, treadmill: TM });
  ok(!buildCueSchedule(plain, { chattiness: 'normal', seed: 3 }).some((c) => /^remate/.test(c.kind)), 'sin remate, no se habla de él');
}

/* ───────────── 4 · En el análisis ───────────── */
section('En el análisis de la clase');
{
  const w = buildWorkout(`${REMATE_PREFIX}easy-fartlek`, { minutes: 20, seed: 3, levels: LV, treadmill: TM });
  let t = 0;
  const hr = [];
  const sp = [];
  for (const s of w.segments) {
    sp.push([t, s.speed]);
    for (let k = 0; k < s.sec; k += 5) hr.push([t + k, s.block === 'Remate' && HARD.has(s.zone) ? 168 : 132]);
    t += s.sec;
  }
  const session = { id: 's1', workoutId: w.id, title: w.title, category: w.category, elapsedSec: t, plannedSec: t, completionPct: 1, completed: true, hrSeries: hr, speedTrace: sp, hrAvg: 138, maxSpeed: LV.sprint, levelsAtStart: LV };
  const a = classAnalysis(session, { state: { levels: LV, treadmill: TM, history: [session], profile: {} }, segments: w.segments });
  const m = a?.moments?.find((x) => x.key === 'remate');
  ok(m && /pico 168 ppm/.test(m.note), `ficha «Remate» con su pico (${JSON.stringify(m)})`);
  const p = buildWorkout('easy-fartlek', { minutes: 20, seed: 3, levels: LV, treadmill: TM });
  const a2 = classAnalysis({ ...session, workoutId: p.id }, { state: { levels: LV, history: [], profile: {} }, segments: p.segments });
  ok(!a2?.moments?.some((x) => x.key === 'remate'), 'sin remate, sin ficha');
  for (let seed = 1; seed <= 6; seed++) {
    const ws = buildWorkout(`${REMATE_PREFIX}easy-fartlek`, { minutes: 20, seed, levels: LV, treadmill: TM });
    const ms = classAnalysis({ ...session, workoutId: ws.id, hrSeries: [] }, { state: { levels: LV, history: [], profile: {} }, segments: ws.segments })?.moments?.find((x) => x.key === 'remate');
    const want = { rectas: /^5 rectas$/, escalera: /^4 escalones$/, cierre: /^Cierre a tope$/ }[ws.remate.kind];
    ok(ms && want.test(ms.note), `${ws.remate.kind}: la ficha lo cuenta bien («${ms?.note}»)`);
  }
}

process.stdout.write(`\n${passes} bien · ${failures} mal\n`);
process.exit(failures ? 1 : 0);
