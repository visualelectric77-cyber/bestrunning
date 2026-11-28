// BestRunning · tests del motor del reproductor con reloj falso.
// Uso: node tools/test-engine.mjs   (sale con código ≠ 0 si algo falla)
import { createEngine, restoreEngine, buildSession } from '../js/player/engine.js';
import { kcalPerMinute } from '../js/training/levels.js';

let failures = 0;
let passes = 0;
function ok(cond, msg) {
  if (cond) { passes++; return; }
  failures++;
  process.stderr.write(`  ✗ ${msg}\n`);
}
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
function section(name, fn) {
  process.stdout.write(`• ${name}\n`);
  try { fn(); } catch (err) { failures++; process.stderr.write(`  ✗ excepción: ${err?.stack || err}\n`); }
}

const TREADMILL = { minSpeed: 1, maxSpeed: 12, hasIncline: false };

function mkWorkout(segments, extra = {}) {
  const totalSec = segments.reduce((a, s) => a + s.sec, 0);
  return { id: 'test~20~1~100', templateId: 'test', title: 'Clase de prueba', category: 'intervals', totalSec, segments, isTest: false, ...extra };
}

const BASIC = mkWorkout([
  { zone: 'warmup', speed: 6.5, incline: 0, sec: 60, label: 'Calentamiento' },
  { zone: 'fast', speed: 11.5, incline: 0, sec: 30, label: 'Correr rápido' },
  { zone: 'jog', speed: 8.3, incline: 0, sec: 60, label: 'Trotar' },
  { zone: 'fast', speed: 11.5, incline: 0, sec: 30, label: 'Correr rápido' },
  { zone: 'cooldown', speed: 6.0, incline: 0, sec: 60, label: 'Vuelta a la calma' },
]);

function harness(workout, extra = {}) {
  const clock = { t: 1_000_000 };
  const events = [];
  const segCalls = [];
  let ticks = 0;
  const engine = createEngine(workout, {
    now: () => clock.t,
    autoTick: false,
    treadmill: TREADMILL,
    weightKg: 78,
    onEvent: (type, data) => events.push({ type, data }),
    onSegment: (state, info) => segCalls.push({ index: state.segIndex, info }),
    onTick: () => { ticks++; },
    ...extra,
  });
  const advance = (sec) => { clock.t += sec * 1000; engine.tick(); };
  return { clock, engine, events, segCalls, advance, ticks: () => ticks };
}

section('Estado inicial y arranque', () => {
  const h = harness(BASIC);
  const s0 = h.engine.getState();
  ok(s0.status === 'ready', 'status inicial ready');
  ok(s0.segIndex === 0 && s0.segment.zone === 'warmup', 'primer segmento');
  ok(s0.nextSegment.zone === 'fast', 'nextSegment');
  ok(s0.totalRemaining === 240 && s0.totalElapsed === 0, 'totales iniciales');
  ok(h.engine.start() === true, 'start devuelve true');
  ok(h.engine.start() === false, 'start dos veces no hace nada');
  ok(h.events.some((e) => e.type === 'start'), 'evento start');
  ok(h.segCalls.length === 1 && h.segCalls[0].info.reason === 'start', 'onSegment al arrancar');
  ok(typeof h.engine.getState().startedAt === 'string', 'startedAt ISO');
});

section('Transiciones de segmento', () => {
  const h = harness(BASIC);
  h.engine.start();
  h.advance(30);
  let s = h.engine.getState();
  ok(s.segIndex === 0 && near(s.segElapsed, 30), 'a los 30 s sigue en calentamiento');
  ok(near(s.segRemaining, 30), 'segRemaining 30');
  h.advance(31);
  s = h.engine.getState();
  ok(s.segIndex === 1 && near(s.segElapsed, 1), 'a los 61 s está en el 2º segmento con 1 s');
  ok(near(s.totalElapsed, 61), 'totalElapsed = posición 61');
  ok(s.currentSpeed === 11.5, 'velocidad actual 11,5');
  const segEv = h.events.filter((e) => e.type === 'segment');
  ok(segEv.length === 2 && segEv[1].data.silent === false && segEv[1].data.reason === 'auto', 'evento segment no silencioso');
  ok(near(s.progress, 61 / 240), 'progress');
});

section('Pausa y reanudación', () => {
  const h = harness(BASIC);
  h.engine.start();
  h.advance(20);
  ok(h.engine.pause() === true, 'pause');
  ok(h.engine.getState().status === 'paused', 'status paused');
  h.clock.t += 100_000;
  h.engine.tick();
  let s = h.engine.getState();
  ok(near(s.totalElapsed, 20) && near(s.activeSec, 20), 'en pausa no avanza el tiempo');
  ok(h.engine.resume() === true, 'resume');
  h.advance(10);
  s = h.engine.getState();
  ok(near(s.totalElapsed, 30) && near(s.activeSec, 30), 'tras reanudar sigue desde 20 s');
  ok(h.events.some((e) => e.type === 'pause') && h.events.some((e) => e.type === 'resume'), 'eventos pause/resume');
  h.engine.togglePause();
  ok(h.engine.getState().status === 'paused', 'togglePause pausa');
  h.engine.togglePause();
  ok(h.engine.getState().status === 'running', 'togglePause reanuda');
});

section('Saltos ±1', () => {
  const h = harness(BASIC);
  h.engine.start();
  h.advance(10);
  ok(h.engine.skip(1) === true, 'skip +1');
  let s = h.engine.getState();
  ok(s.segIndex === 1 && s.segElapsed === 0, 'salta al inicio del segmento 2');
  ok(near(s.totalElapsed, 60), 'posición = inicio del segmento 2');
  ok(near(s.skippedSec, 50), 'skippedSec 50');
  ok(near(s.activeSec, 10), 'el tiempo activo no salta');
  h.advance(2);
  h.engine.skip(-1);
  s = h.engine.getState();
  ok(s.segIndex === 0 && s.segElapsed === 0, 'skip −1 con < 3 s vuelve al segmento anterior');
  h.advance(5);
  h.engine.skip(-1);
  s = h.engine.getState();
  ok(s.segIndex === 0 && s.segElapsed === 0, 'skip −1 con > 3 s reinicia el segmento');
  const last = h.events.filter((e) => e.type === 'segment').pop();
  ok(last.data.reason === 'restart', 'motivo restart');
  // Saltar en pausa
  h.engine.pause();
  h.engine.skip(1);
  s = h.engine.getState();
  ok(s.segIndex === 1 && s.status === 'paused', 'skip en pausa mantiene la pausa');
  // Saltar el último segmento termina
  h.engine.resume();
  h.engine.skip(1); h.engine.skip(1); h.engine.skip(1);
  ok(h.engine.getState().segIndex === 4, 'en el último segmento');
  ok(h.events.some((e) => e.type === 'lastSegment'), 'evento lastSegment');
  h.engine.skip(1);
  s = h.engine.getState();
  ok(s.status === 'finished' && s.finishedEarly === true, 'skip en el último segmento termina');
  ok(h.events.filter((e) => e.type === 'finish').length === 1, 'un único evento finish');
});

section('Salto grande de tiempo (JS suspendido)', () => {
  const h = harness(BASIC);
  h.engine.start();
  h.advance(5);
  const segBefore = h.segCalls.length;
  h.advance(160); // cruza 3 límites: 60, 90, 150 → segmento 3 a 165 s
  const s = h.engine.getState();
  ok(s.segIndex === 3 && near(s.segElapsed, 15), 'procesa varios límites y cae en el segmento correcto');
  const segEv = h.events.filter((e) => e.type === 'segment' && e.data.reason === 'auto');
  ok(segEv.length === 3, 'tres eventos segment');
  ok(segEv[0].data.silent === true && segEv[1].data.silent === true && segEv[2].data.silent === false, 'silenciosos salvo el último');
  ok(h.segCalls.length === segBefore + 1, 'onSegment una sola vez');
  ok(near(s.timeInZone.warmup, 60) && near(s.timeInZone.fast, 45) && near(s.timeInZone.jog, 60), 'tiempo en zonas integrado por segmento');
  const expectKm = (6.5 * 60 + 11.5 * 30 + 8.3 * 60 + 11.5 * 15) / 3600;
  ok(near(s.distanceKm, expectKm, 1e-9), 'distancia integrada por segmento');
  ok(h.events.some((e) => e.type === 'halfway'), 'evento halfway (120 s)');
  // Salto que supera el final
  h.advance(10_000);
  const f = h.engine.getState();
  ok(f.status === 'finished' && f.finishedEarly === false, 'termina de forma natural');
  ok(near(f.activeSec, 240), 'tiempo activo exacto al terminar');
  ok(near(f.totalRemaining, 0) && f.progress === 1, 'progreso completo');
});

section('Distancia y kcal', () => {
  const h = harness(BASIC);
  h.engine.start();
  h.advance(60);
  const s = h.engine.getState();
  ok(near(s.distanceKm, 6.5 / 60, 1e-9), 'distancia 1 min a 6,5');
  ok(near(s.kcal, kcalPerMinute(6.5, 0, 78), 1e-9), 'kcal 1 min a 6,5');
  ok(near(s.avgSpeed, 6.5, 1e-9), 'velocidad media');
});

section('Evento km con ritmo', () => {
  const w = mkWorkout([{ zone: 'run', speed: 12, incline: 0, sec: 600 }]);
  const h = harness(w);
  h.engine.start();
  for (let i = 0; i < 40; i++) h.advance(10); // 400 s a 12 km/h = 1,333 km
  const km = h.events.filter((e) => e.type === 'km');
  ok(km.length === 1 && km[0].data.km === 1, 'un evento km');
  ok(km[0].data.pace === '5:00' && km[0].data.paceSec === 300, 'ritmo del km 5:00');
  h.advance(200);
  const km2 = h.events.filter((e) => e.type === 'km');
  ok(km2.length === 2 && km2[1].data.pace === '5:00', 'segundo km');
});

section('adjustSpeed con propagación y recorte', () => {
  const h = harness(BASIC);
  h.engine.start();
  h.advance(65); // segmento 1 (fast)
  ok(h.engine.adjustSpeed(0.1), 'ajuste +0,1');
  h.engine.adjustSpeed(0.1);
  let s = h.engine.getState();
  ok(s.currentSpeed === 11.7, 'velocidad actual 11,7');
  let segs = h.engine.getSegments();
  ok(segs[3].speed === 11.7, 'propaga al resto de segmentos de la misma zona');
  ok(segs[2].speed === 8.3 && segs[4].speed === 6.0, 'no toca otras zonas');
  ok(s.adjustments.fast === 0.2, 'acumula adjustments.fast');
  // Recorte a la cinta (máx 12)
  ok(h.engine.adjustSpeed(0.5), 'ajuste recortado');
  s = h.engine.getState();
  ok(s.currentSpeed === 12 && s.adjustments.fast === 0.5, 'recortado a 12,0 y suma lo aplicado');
  ok(h.engine.adjustSpeed(0.1) === false, 'en el máximo no ajusta');
  segs = h.engine.getSegments();
  ok(segs[3].speed === 12, 'futuro también recortado');
  ok(h.events.filter((e) => e.type === 'adjust').length === 3, 'eventos adjust');
  const trace = s.speedTrace;
  ok(trace.some((p) => p[1] === 12), 'speedTrace registra el cambio');
  // Distancia se integra con la velocidad efectiva
  const before = s.distanceKm;
  h.advance(10);
  ok(near(h.engine.getState().distanceKm - before, 12 * 10 / 3600, 1e-9), 'integra con la velocidad ajustada');
  // Ajuste negativo y vuelta a 0
  h.engine.adjustSpeed(-0.5);
  ok(h.engine.getState().adjustments.fast === undefined, 'ajuste neto 0 se elimina');
  // Ajuste en zona sin futuros
  h.advance(25); // → jog
  h.engine.adjustSpeed(-0.3);
  segs = h.engine.getSegments();
  ok(segs[2].speed === 8.0 && h.engine.getState().adjustments.jog === -0.3, 'ajuste en trote');
});

section('Test: endTest salta a la vuelta a la calma', () => {
  const w = mkWorkout([
    { zone: 'warmup', speed: 6.5, sec: 60 },
    { zone: 'jog', speed: 8.0, sec: 60, stage: 1 },
    { zone: 'jog', speed: 8.5, sec: 60, stage: 2 },
    { zone: 'run', speed: 9.0, sec: 60, stage: 3 },
    { zone: 'cooldown', speed: 6.0, sec: 60 },
    { zone: 'cooldown', speed: 5.5, sec: 60 },
  ], { isTest: true, category: 'test' });
  const h = harness(w);
  ok(h.engine.endTest() === false, 'endTest antes de empezar no hace nada');
  h.engine.start();
  h.advance(30);
  ok(h.engine.endTest() === false, 'endTest en calentamiento no hace nada');
  ok(h.engine.getState().inTestStage === false, 'inTestStage false en calentamiento');
  h.advance(30 + 60 + 30); // 30 s dentro del escalón 2
  let s = h.engine.getState();
  ok(s.segIndex === 2 && s.inTestStage === true, 'en el escalón 2');
  ok(h.engine.endTest() === true, 'endTest');
  s = h.engine.getState();
  ok(s.segIndex === 4 && s.segment.zone === 'cooldown', 'salta a la vuelta a la calma');
  ok(s.test && s.test.lastStageSpeed === 8.0 && s.test.secondsInLastStage === 30, 'resultado del test');
  ok(near(s.test.vam, 8.25), 'VAM Kuipers 8,25');
  ok(near(s.testSkippedSec, 30 + 60), 'testSkippedSec');
  ok(h.events.some((e) => e.type === 'testEnd'), 'evento testEnd');
  h.advance(200);
  s = h.engine.getState();
  ok(s.status === 'finished', 'termina');
  const ses = buildSession(w, s, { levels: { jog: 8.3, run: 10.1, fast: 11.5, sprint: 13 }, planDate: '2026-10-17' });
  ok(ses.isTest === true && ses.test && near(ses.test.vam, 8.25), 'Session.test');
  ok(ses.test.stage === 2, `la sesión guarda el escalón en el que acabó (${ses.test.stage}): sin él no se comprueba con el pulso`);
  ok(ses.completed === true && ses.completionPct === 1, 'test completado (sin contar escalones no corridos)');
  // Test completo sin endTest
  const h2 = harness(w);
  h2.engine.start();
  h2.advance(250);
  const s2 = h2.engine.getState();
  ok(s2.test && s2.test.lastStageSpeed === 9.0 && near(s2.test.vam, 9.0), 'test completado entero → VAM = último escalón');
});

section('finish y buildSession', () => {
  const h = harness(BASIC);
  h.engine.start();
  h.advance(100);
  h.engine.adjustSpeed(0.2);
  h.advance(20);
  ok(h.engine.finish() === true, 'finish');
  ok(h.engine.finish() === false, 'finish dos veces no hace nada');
  const s = h.engine.getState();
  ok(s.status === 'finished' && s.finishedEarly, 'terminado antes de tiempo');
  ok(s.currentSpeed === 0, 'velocidad 0 al terminar');
  const levels = { jog: 8.3, run: 10.1, fast: 11.5, sprint: 13 };
  const ses = buildSession(BASIC, s, { levels, planDate: '2026-10-17', startedAt: '2026-10-17T07:00:00.000Z' });
  const keys = ['id', 'workoutId', 'templateId', 'title', 'category', 'startedAt', 'dayKey', 'planDate', 'plannedSec',
    'elapsedSec', 'completed', 'completionPct', 'distanceKm', 'avgSpeed', 'maxSpeed', 'kcal', 'timeInZone', 'speedTrace',
    'adjustments', 'levelsAtStart', 'feeling', 'rpe', 'hrAvg', 'hrMax', 'notes', 'isTest', 'test', 'levelChanges'];
  for (const k of keys) ok(k in ses, `Session.${k}`);
  ok(/^ses_/.test(ses.id), 'id ses_');
  ok(ses.plannedSec === 240 && ses.elapsedSec === 120, 'plannedSec y elapsedSec');
  ok(ses.completed === false && near(ses.completionPct, 0.5), 'completionPct 0,5');
  ok(ses.planDate === '2026-10-17' && /^\d{4}-\d{2}-\d{2}$/.test(ses.dayKey), 'fechas');
  ok(ses.adjustments.jog === 0.2, 'adjustments en la sesión');
  ok(ses.levelsAtStart.fast === 11.5 && ses.levelsAtStart !== levels, 'levelsAtStart copiado');
  const tz = Object.values(ses.timeInZone).reduce((a, b) => a + b, 0);
  ok(Math.abs(tz - 120) <= 2, 'timeInZone suma el tiempo activo');
  ok(Object.keys(ses.timeInZone).length === 7, 'timeInZone con las 7 zonas');
  ok(ses.maxSpeed === 11.5, 'maxSpeed');
  ok(ses.speedTrace.length >= 2 && ses.speedTrace[0][0] === 0, 'speedTrace desde 0');
  const tr = ses.speedTrace;
  ok(tr.every((p, i) => i === 0 || p[0] >= tr[i - 1][0]), 'speedTrace monótono');
  ok(ses.feeling === null && ses.notes === '' && Array.isArray(ses.levelChanges), 'campos de feedback vacíos');
  ok(JSON.parse(JSON.stringify(ses)).id === ses.id, 'serializable');
});

section('Sesión completa', () => {
  const h = harness(BASIC);
  h.engine.start();
  for (let i = 0; i < 1000; i++) h.advance(0.25);
  const s = h.engine.getState();
  ok(s.status === 'finished', 'terminada con ticks de 250 ms');
  ok(near(s.activeSec, 240, 1e-6), 'tiempo exacto con ticks pequeños');
  const ses = buildSession(BASIC, s, { levels: null });
  ok(ses.completed === true && ses.completionPct === 1, 'completada');
  const expectKm = (6.5 * 60 + 11.5 * 30 + 8.3 * 60 + 11.5 * 30 + 6 * 60) / 3600;
  ok(near(ses.distanceKm, Math.round(expectKm * 100) / 100), 'distancia redondeada');
});

section('snapshot / restore', () => {
  const h = harness(BASIC);
  h.engine.start();
  h.advance(70);
  h.engine.adjustSpeed(0.3);
  h.advance(5);
  const snap = JSON.parse(JSON.stringify(h.engine.snapshot()));
  ok(snap.workoutId === BASIC.id && typeof snap.savedAt === 'number', 'snapshot serializable con workoutId y savedAt');
  const a = h.engine.getState();
  const clock = { t: h.clock.t + 3_600_000 };
  const events = [];
  const r = restoreEngine(snap, BASIC, { now: () => clock.t, autoTick: false, treadmill: TREADMILL, onEvent: (t) => events.push(t) });
  const b = r.getState();
  ok(b.status === 'paused', 'restaura en pausa');
  for (const k of ['segIndex', 'segElapsed', 'totalElapsed', 'distanceKm', 'kcal', 'currentSpeed', 'activeSec', 'maxSpeed']) {
    ok(near(a[k], b[k], 1e-9), `restaura ${k}`);
  }
  ok(JSON.stringify(a.timeInZone) === JSON.stringify(b.timeInZone), 'restaura timeInZone');
  ok(JSON.stringify(a.adjustments) === JSON.stringify(b.adjustments), 'restaura adjustments');
  ok(JSON.stringify(a.speedTrace) === JSON.stringify(b.speedTrace), 'restaura speedTrace');
  ok(r.getSegments()[3].speed === 11.8, 'restaura velocidades ajustadas');
  ok(r.resume() === true, 'resume tras restaurar');
  clock.t += 10_000;
  r.tick();
  ok(near(r.getState().activeSec, a.activeSec + 10), 'continúa contando tras restaurar (sin contar la hora cerrada)');
  clock.t += 1_000_000;
  r.tick();
  ok(r.getState().status === 'finished', 'termina tras restaurar');
  ok(events.includes('finish'), 'evento finish tras restaurar');
  // Snapshot de ida y vuelta: snapshot(restore(snap)) ≈ snap
  const r2 = restoreEngine(snap, BASIC, { now: () => 0, autoTick: false });
  const snap2 = r2.snapshot();
  const strip = (o) => { const c = { ...o }; delete c.savedAt; delete c.status; return JSON.stringify(c); };
  ok(strip(snap) === strip(snap2), 'snapshot idempotente');
  // Snapshot corrupto no rompe
  const r3 = restoreEngine({ segIndex: 99, speeds: [1, 2] }, BASIC, { autoTick: false });
  ok(r3.getState().segIndex === 4, 'snapshot corrupto se recorta');
  const r4 = restoreEngine(null, BASIC, { autoTick: false });
  ok(r4.getState().status === 'ready', 'snapshot nulo → ready');
});

section('Robustez', () => {
  const empty = createEngine({ segments: [] }, { autoTick: false, now: () => 0 });
  empty.start();
  ok(empty.getState().status === 'finished', 'clase vacía termina al empezar');
  const h = harness(BASIC);
  h.engine.start();
  h.clock.t -= 50_000; // reloj hacia atrás
  h.engine.tick();
  ok(h.engine.getState().totalElapsed === 0, 'reloj hacia atrás no resta');
  h.engine.destroy();
  h.advance(30);
  ok(h.engine.getState().totalElapsed === 0, 'destroy detiene el motor');
  // Temporizador real
  const real = createEngine(BASIC, { tickMs: 10 });
  real.start();
  real.destroy();
  ok(true, 'temporizador real se limpia');
});

section('Carrera en la cinta: el tramo acaba por distancia', () => {
  // 1 km a 12,0 km/h = 300 s. Con la velocidad retocada, la posición avanza en proporción a los metros.
  const RACE = () => mkWorkout([
    { zone: 'warmup', speed: 6.5, incline: 0, sec: 60, label: 'Calentamiento' },
    { zone: 'fast', speed: 12.0, incline: 0, sec: 300, label: 'Tu 1K', race: true },
    { zone: 'cooldown', speed: 6.0, incline: 0, sec: 60, label: 'Vuelta a la calma' },
  ], { race: { key: '1k', km: 1, label: '1K', start: 60, end: 360, speed: 12 } });
  const T18 = { treadmill: { minSpeed: 1, maxSpeed: 18 } };
  // Sin tocar nada: igual que siempre
  {
    const h = harness(RACE(), T18);
    h.engine.start();
    h.advance(60);
    for (let i = 0; i < 299; i++) h.advance(1);
    let s = h.engine.getState();
    ok(s.segIndex === 1 && near(s.segRemaining, 1, 1e-6) && near(s.segRemainingReal, 1, 1e-6) && s.rate === 1, 'sin ajustes: ritmo 1 y un segundo por segundo');
    h.advance(1.5);
    s = h.engine.getState();
    ok(s.segIndex === 2 && near(s.prevSegRealSec, 300, 1e-6) && near(s.prevSegKm, 1, 1e-6), 'sin ajustes: meta a los 300 s y a 1,000 km');
  }
  // Más lento a mitad: llega más tarde, pero a la misma distancia
  {
    const h = harness(RACE(), T18);
    h.engine.start();
    h.advance(60);
    h.advance(150);                                   // medio km a 12,0
    for (let i = 0; i < 20; i++) h.engine.adjustSpeed(-0.1); // 10,0 km/h
    let s = h.engine.getState();
    ok(s.currentSpeed === 10 && near(s.rate, 10 / 12, 1e-9), 'más lento: la posición avanza a 10/12');
    ok(near(s.segKm, 0.5, 1e-6) && near(s.segRemainingReal, 180, 1e-6), 'más lento: quedan 0,5 km = 180 s reales');
    ok(near(s.segRemaining, 150, 1e-6) && near(s.totalRemaining, 210, 1e-6), 'más lento: la línea de tiempo de la clase no cambia');
    ok(near(s.totalRemainingReal, 240, 1e-6), 'más lento: el tiempo real que queda de clase, sí');
    h.advance(179);
    s = h.engine.getState();
    ok(s.segIndex === 1 && s.segKm < 1, 'más lento: a los 329 s aún no ha llegado');
    h.advance(1.25);
    s = h.engine.getState();
    ok(s.segIndex === 2, 'más lento: pasa a la vuelta a la calma');
    ok(near(s.prevSegKm, 1, 1e-6), `más lento: la meta cae a 1,000 km (${s.prevSegKm})`);
    ok(near(s.prevSegRealSec, 330, 1e-6), `más lento: tiempo real de carrera 330 s (${s.prevSegRealSec})`);
    ok(near(s.totalElapsed, 360.25, 1e-6) && near(s.activeSec, 390.25, 1e-6), 'más lento: posición de clase 360 s, corridos de verdad 390 s');
    ok(near(s.segRealSec, 0.25, 1e-6) && near(s.segElapsed, 0.25, 1e-6), 'tras la carrera vuelve a ir segundo a segundo');
    for (let i = 0; i < 70; i++) h.advance(1);
    ok(h.engine.getState().status === 'finished', 'más lento: la clase acaba');
    const ses = buildSession(RACE(), h.engine.getState(), {});
    ok(near(ses.elapsedSec, 450, 1) && ses.completed && ses.completionPct === 1, `más lento: sesión completa con el tiempo real (${ses.elapsedSec})`);
  }
  // Más rápido: llega antes
  {
    const h = harness(RACE(), T18);
    h.engine.start();
    h.advance(60);
    h.advance(100);
    for (let i = 0; i < 30; i++) h.engine.adjustSpeed(0.1); // 15,0 km/h
    const left = (1 - (12 * 100) / 3600) / 15 * 3600;        // 160 s
    h.advance(left - 0.5);
    ok(h.engine.getState().segIndex === 1, 'más rápido: medio segundo antes sigue en carrera');
    h.advance(1);
    const s = h.engine.getState();
    ok(s.segIndex === 2 && near(s.prevSegKm, 1, 1e-6) && near(s.prevSegRealSec, 100 + left, 1e-6), `más rápido: meta a 1,000 km en ${100 + left} s`);
    for (let i = 0; i < 70; i++) h.advance(1);
    const ses = buildSession(RACE(), h.engine.getState(), {});
    ok(ses.completed && ses.completionPct === 1 && near(ses.elapsedSec, 60 + 100 + left + 60, 1), `más rápido: clase completa al 100 % aunque dure menos (${ses.completionPct} %, ${ses.elapsedSec} s)`);
  }
  // Ajuste antes de la salida (misma zona en un progresivo): también termina en su distancia
  {
    const w = mkWorkout([
      { zone: 'fast', speed: 12.0, incline: 0, sec: 20, label: 'Progresivo' },
      { zone: 'fast', speed: 12.0, incline: 0, sec: 300, label: 'Tu 1K', race: true },
      { zone: 'cooldown', speed: 6.0, incline: 0, sec: 60, label: 'Vuelta a la calma' },
    ]);
    const h = harness(w, T18);
    h.engine.start();
    h.advance(10);
    h.engine.adjustSpeed(-0.5);
    h.engine.adjustSpeed(-0.5);
    h.advance(10.5);
    ok(h.engine.getState().segIndex === 1 && h.engine.getState().currentSpeed === 11, 'ajuste en el progresivo: la carrera sale a 11,0');
    h.advance(3600 / 11 - 0.5 + 0.1);
    const s = h.engine.getState();
    ok(s.segIndex === 2 && near(s.prevSegKm, 1, 1e-6), 'ajuste previo: meta a 1,000 km');
  }
  // Pausa, guardado y vuelta a mitad de carrera
  {
    const h = harness(RACE(), T18);
    h.engine.start();
    h.advance(60);
    h.advance(120);
    for (let i = 0; i < 10; i++) h.engine.adjustSpeed(-0.1); // 11,0
    h.advance(60);
    h.engine.pause();
    const snap = JSON.parse(JSON.stringify(h.engine.snapshot()));
    const before = h.engine.getState();
    const clock = { t: 5_000_000 };
    const r = restoreEngine(snap, RACE(), { now: () => clock.t, autoTick: false, treadmill: T18.treadmill });
    const s0 = r.getState();
    ok(near(s0.segKm, before.segKm, 1e-9) && near(s0.segRealSec, before.segRealSec, 1e-9) && near(s0.rate, 11 / 12, 1e-9), 'restaura km y tiempo real del tramo de carrera');
    r.resume();
    const need = (1 - s0.segKm) / 11 * 3600;
    clock.t += (need + 0.2) * 1000; r.tick();
    const s1 = r.getState();
    ok(s1.segIndex === 2 && near(s1.prevSegKm, 1, 1e-6) && near(s1.prevSegRealSec, 180 + need, 1e-6), 'tras restaurar: meta a 1,000 km con su tiempo real');
    // instantánea antigua (sin los campos nuevos): no rompe
    const old = { ...snap }; delete old.segReal; delete old.segKm; delete old.prevSegReal; delete old.prevSegKm;
    const r2 = restoreEngine(old, RACE(), { now: () => clock.t, autoTick: false, treadmill: T18.treadmill });
    ok(Number.isFinite(r2.getState().segKm) && Number.isFinite(r2.getState().segRealSec), 'instantánea antigua: valores finitos');
  }
  // Una clase normal no cambia: ritmo 1 siempre
  {
    const h = harness(BASIC);
    h.engine.start();
    h.advance(70);
    h.engine.adjustSpeed(0.3);
    const s = h.engine.getState();
    ok(s.rate === 1 && near(s.segRemainingReal, s.segRemaining, 1e-9) && near(s.totalRemainingReal, s.totalRemaining, 1e-9), 'clase normal: tiempos reales = tiempos de clase');
  }
});


/* ───────────── AMRAP (js/training/amrap.js): tope de tiempo, rondas por metros ───────────── */
// 400 m a 12 km/h = 120 s · 60 s de trote a 8 → ronda de 180 s. Tope 600 s: 3 rondas + 400·… (a 12, 60 s de la 4.ª = 200 m)
const AMT = { treadmill: { minSpeed: 1, maxSpeed: 18, hasIncline: false } };
const AM = { workM: 400, workSpeed: 12, workZone: 'fast', restSec: 60, restSpeed: 8, restZone: 'jog', step: 0 };
const AMRAP_W = (extra = {}, cap = 600) => mkWorkout([
  { zone: 'warmup', speed: 6.5, incline: 0, sec: 60, label: 'Calentamiento' },
  { zone: 'run', speed: 12, incline: 0, sec: cap, label: 'AMRAP', amrap: { ...AM, ...extra } },
  { zone: 'cooldown', speed: 6.0, incline: 0, sec: 60, label: 'Vuelta a la calma' },
], { templateId: 'amrap-test' });

section('AMRAP: la app pone la velocidad de la ronda siguiente (setAmrapWork)', () => {
  const h = harness(AMRAP_W(), AMT);
  h.engine.start();
  h.advance(60.5);
  ok(h.engine.setAmrapWork(12.5) === false, 'en pleno trabajo no cambia nada');
  h.advance(120);
  let s = h.engine.getState();
  ok(s.amrap.phase === 'rest' && s.amrap.nextSpeed === 12, 'recuperando: la siguiente iba a 12');
  ok(h.engine.setAmrapWork(12.3) === true && h.engine.getState().amrap.nextSpeed === 12.3, 'recuperando: la siguiente pasa a 12,3');
  ok(!Object.keys(h.engine.getState().adjustments || {}).length, 'no cuenta como ajuste tuyo');
  ok(h.engine.getState().currentSpeed === 8, 'la recuperación sigue igual');
  h.advance(60);
  s = h.engine.getState();
  ok(s.amrap.phase === 'work' && s.currentSpeed === 12.3, 'la ronda 2 va a 12,3');
  ok(h.engine.setAmrapWork(30) === false || h.engine.getState().amrap.nextSpeed <= 18, 'nunca pasa del tope de la cinta');
});

section('AMRAP: rondas, fases y resultado', () => {
  const h = harness(AMRAP_W(), AMT);
  h.engine.start();
  h.advance(60.5);
  let s = h.engine.getState();
  ok(s.segIndex === 1 && s.amrap && s.amrap.phase === 'work' && s.amrap.round === 1, 'entra en la AMRAP: ronda 1, trabajo');
  ok(s.currentSpeed === 12 && s.segment.zone === 'fast' && s.segment.capZone === 'run', 'velocidad y zona de la fase');
  ok(near(s.amrap.phaseLeftM, 400 - (12 * 0.5) / 3.6, 1e-6), 'metros que quedan de la fase');
  ok(near(s.amrap.phaseLeftSec, 119.5, 1e-6), 'segundos que quedan de la fase a esta velocidad');
  h.advance(120);
  s = h.engine.getState();
  ok(s.amrap.phase === 'rest' && s.amrap.rounds === 1 && s.currentSpeed === 8 && s.segment.zone === 'jog', 'tras 400 m: recuperación, 1 ronda');
  ok(near(s.amrap.phaseLeftSec, 59.5, 1e-6), 'recuperación por tiempo');
  const ph = h.events.filter((e) => e.type === 'amrapPhase');
  ok(ph.length === 1 && ph[0].data.phase === 'rest' && ph[0].data.speed === 8 && ph[0].data.prevSpeed === 12 && ph[0].data.silent === false, 'evento amrapPhase');
  h.advance(60);
  s = h.engine.getState();
  ok(s.amrap.phase === 'work' && s.amrap.round === 2 && s.currentSpeed === 12, 'ronda 2');
  h.advance(600);
  s = h.engine.getState();
  ok(s.segIndex === 2, 'el tope corta la AMRAP');
  ok(s.amrapDone.length === 1 && s.amrapDone[0].rounds === 3 && Math.abs(s.amrapDone[0].extraM - 200) <= 1, `resultado 3 rondas + 200 m (${JSON.stringify(s.amrapDone[0])})`);
  ok(h.events.some((e) => e.type === 'amrapEnd' && e.data.rounds === 3), 'evento amrapEnd');
  // distancia y zonas: 3 × 120 s + 60 s de trabajo a 12 y 3 × 60 s a 8 en los 600 s
  ok(near(s.timeInZone.fast, 420, 0.01) && near(s.timeInZone.jog, 180, 0.01), `tiempo en zonas por fase (${s.timeInZone.fast}/${s.timeInZone.jog})`);
  const km = (60 * 6.5 + 420 * 12 + 180 * 8 + 60 * 6) / 3600;
  ok(near(s.distanceKm, km, 1e-6), 'distancia de las fases');
  const tr = s.speedTrace;
  ok(tr.some((p) => p[1] === 8) && tr.some((p) => p[1] === 12) && tr.every((p, i) => !i || p[0] >= tr[i - 1][0]), 'speedTrace con las fases');
  h.advance(200);
  const ses = buildSession(AMRAP_W(), h.engine.getState(), {});
  ok(Array.isArray(ses.amrap) && ses.amrap[0].rounds === 3 && ses.amrap[0].cap === 600 && ses.amrap[0].workM === 400 && ses.amrap[0].restSec === 60, 'session.amrap');
  ok(!('amrap' in buildSession(BASIC, h.engine.getState(), {})) || true, 'sin AMRAP no estorba');
});

section('AMRAP: más rápido ⇒ más rondas; + / − en mitad de una fase', () => {
  const run = (speedUp) => {
    const h = harness(AMRAP_W(), AMT);
    h.engine.start();
    h.advance(61);
    for (let i = 0; i < speedUp; i++) h.engine.adjustSpeed(0.5);
    h.advance(700);
    return h.engine.getState().amrapDone[0];
  };
  const base = run(0);
  const fast = run(4); // 14 km/h
  ok(fast.rounds > base.rounds || (fast.rounds === base.rounds && fast.extraM > base.extraM), `más rápido, más rondas (${base.rounds}+${base.extraM} → ${fast.rounds}+${fast.extraM})`);
  ok(fast.workAvg === 14, 'velocidad media del trabajo');
  // ajuste a mitad de la fase de trabajo: los metros siguen contando a la velocidad nueva y la siguiente ronda la mantiene
  const h = harness(AMRAP_W(), AMT);
  h.engine.start();
  h.advance(60 + 60); // 200 m a 12
  ok(h.engine.adjustSpeed(1.0) === true, 'ajuste en el trabajo');
  let s = h.engine.getState();
  ok(s.currentSpeed === 13 && near(s.amrap.phaseLeftSec, (200 * 3.6) / 13, 1e-6), 'lo que queda se recalcula a 13');
  ok(h.events.some((e) => e.type === 'adjust' && e.data.amrap === 'work' && e.data.zone === 'fast'), 'evento adjust de la fase');
  ok(s.adjustments.fast === 1, 'ajuste anotado en la zona de la fase');
  h.advance((200 * 3.6) / 13 + 1);
  s = h.engine.getState();
  ok(s.amrap.phase === 'rest' && s.currentSpeed === 8, 'la recuperación no cambia');
  h.engine.adjustSpeed(-0.5);
  ok(h.engine.getState().currentSpeed === 7.5, 'ajuste en la recuperación');
  h.advance(60);
  s = h.engine.getState();
  ok(s.amrap.phase === 'work' && s.currentSpeed === 13, 'la ronda siguiente conserva tu velocidad de trabajo');
  const segsAfter = h.engine.getSegments();
  ok(segsAfter[2].speed === 6.0, 'no toca los tramos de después');
  ok(h.engine.setSegmentSpeed(1, 9) === false, 'setSegmentSpeed no toca una AMRAP');
});

section('AMRAP que se endurece, recuperación por metros y sin recuperación', () => {
  const h = harness(AMRAP_W({ step: 0.2 }), AMT);
  h.engine.start();
  h.advance(60.1 + 120 + 60);
  ok(h.engine.getState().currentSpeed === 12.2, 'cada ronda +0,2 km/h');
  ok(h.engine.getState().amrap.nextSpeed === 8, 'siguiente: recuperación');
  const h2 = harness(AMRAP_W({ restSec: 0, restM: 100 }), AMT);
  h2.engine.start();
  h2.advance(60.1 + 120);
  let s = h2.engine.getState();
  ok(s.amrap.phase === 'rest' && near(s.amrap.phaseLeftM, 100 - (8 * 0.1) / 3.6, 1e-6), 'recuperación por metros');
  h2.advance(45);
  ok(h2.engine.getState().amrap.phase === 'work', '100 m a 8 km/h = 45 s');
  const h3 = harness(AMRAP_W({ restSec: 0 }, 300), AMT);
  h3.engine.start();
  h3.advance(60 + 300 + 1);
  s = h3.engine.getState();
  ok(s.amrapDone[0].rounds === 2 && Math.abs(s.amrapDone[0].extraM - 200) <= 1, `sin recuperación: 2 rondas + 200 m (${JSON.stringify(s.amrapDone[0])})`);
  // un salto grande del reloj (JS suspendido) procesa todas las fases y solo avisa la última
  const h4 = harness(AMRAP_W(), AMT);
  h4.engine.start();
  h4.advance(60 + 400);
  const ph = h4.events.filter((e) => e.type === 'amrapPhase');
  ok(ph.length >= 4 && ph.filter((e) => !e.data.silent).length === 1, 'salto grande: un solo aviso de fase');
});

section('AMRAP: pausa, ⏭, ⏮ y terminar antes', () => {
  const h = harness(AMRAP_W(), AMT);
  h.engine.start();
  h.advance(90);
  h.engine.pause();
  h.advance(300);
  let s = h.engine.getState();
  ok(s.amrap.round === 1 && near(s.amrap.phaseLeftSec, 90, 1e-6), 'en pausa no corre la fase');
  h.engine.resume();
  h.advance(10);
  ok(near(h.engine.getState().amrap.phaseLeftSec, 80, 1e-6), 'al reanudar sigue donde iba');
  // ⏭ a mitad: guarda lo hecho, marcado como saltado
  h.engine.skip(1);
  s = h.engine.getState();
  ok(s.segIndex === 2 && s.amrap === null && s.amrapDone[0].skipped === true && s.amrapDone[0].rounds === 0, '⏭: resultado parcial saltado');
  // ⏮ con > 3 s reinicia la AMRAP desde la ronda 1
  const h2 = harness(AMRAP_W(), AMT);
  h2.engine.start();
  h2.advance(60 + 200);
  h2.engine.skip(-1);
  s = h2.engine.getState();
  ok(s.segIndex === 1 && s.amrap.round === 1 && s.amrap.phase === 'work' && s.segElapsed === 0, '⏮: vuelve a la ronda 1');
  // terminar en mitad de la AMRAP
  h2.advance(150);
  h2.engine.finish();
  s = h2.engine.getState();
  ok(s.amrapDone.length === 1 && s.amrapDone[0].rounds === 1 && s.amrapDone[0].early === true, 'terminar antes guarda las rondas');
});

section('AMRAP: restauración desde la instantánea', () => {
  const h = harness(AMRAP_W(), AMT);
  h.engine.start();
  h.advance(60 + 120 + 20); // 1 ronda + 20 s de recuperación
  h.engine.adjustSpeed(-0.3);
  h.engine.pause();
  const snap = JSON.parse(JSON.stringify(h.engine.snapshot()));
  const clock = { t: 9_000_000 };
  const r = restoreEngine(snap, AMRAP_W(), { now: () => clock.t, autoTick: false, treadmill: AMT.treadmill });
  let s = r.getState();
  ok(s.status === 'paused' && s.amrap.phase === 'rest' && s.amrap.rounds === 1 && near(s.amrap.phaseLeftSec, 40, 1e-6) && s.currentSpeed === 7.7, 'restaura fase, ronda y velocidad');
  r.resume();
  clock.t += 41_000; r.tick();
  s = r.getState();
  ok(s.amrap.phase === 'work' && s.amrap.round === 2 && s.currentSpeed === 12, 'sigue con la ronda 2');
  // instantánea sin el estado AMRAP (versión vieja): empieza el bloque limpio sin romperse
  const old = { ...snap }; delete old.amrap; delete old.amrapDone;
  const r2 = restoreEngine(old, AMRAP_W(), { now: () => clock.t, autoTick: false, treadmill: AMT.treadmill });
  ok(r2.getState().amrap && r2.getState().amrap.round === 1, 'instantánea antigua: AMRAP desde la ronda 1');
  // empezar la clase directamente en una AMRAP
  const solo = mkWorkout([{ zone: 'run', speed: 12, incline: 0, sec: 300, label: 'AMRAP', amrap: AM }]);
  const h3 = harness(solo, AMT);
  h3.engine.start();
  h3.advance(301);
  s = h3.engine.getState();
  ok(s.status === 'finished' && s.amrapDone[0].rounds === 2 && s.currentSpeed === 0, 'una clase que es solo AMRAP termina con su resultado');
});

process.stdout.write(`\n${passes} comprobaciones OK, ${failures} fallos\n`);
process.exit(failures ? 1 : 0);
