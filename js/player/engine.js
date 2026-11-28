// BestRunning · motor del reproductor (SIN DOM: importable desde Node para tests).
// Reloj acumulado con now() inyectable: inmune al throttling y a la suspensión del JS en iOS.
//
// Convenciones (ampliaciones compatibles con SPEC §8):
// - getState().totalElapsed es la POSICIÓN en la línea de tiempo de la clase (inicio del segmento + segElapsed);
//   es lo que necesitan el coach (cues por segundo desde el inicio) y el cursor del perfil. El tiempo realmente
//   corrido sin pausas va en getState().activeSec (→ Session.elapsedSec).
// - Opciones extra de createEngine: treadmill (recorte de velocidades), weightKg (kcal), autoTick (false en tests),
//   tickMs. Métodos extra: tick() (procesa el reloj ya) y getSegments() (segmentos con velocidades efectivas).
// - onSegment(state, info) con info = { index, prevIndex, reason:'start'|'auto'|'skip'|'restart'|'test', silent }.
// - Tramo de CARRERA (segment.race, js/training/race.js): su final es una DISTANCIA, no un tiempo. Si la velocidad
//   cambia a mitad (tú o la guía de pulso), la posición en la clase avanza en proporción a los metros corridos
//   (velocidad / velocidad del plan), así que el tramo termina justo al pasar su distancia y el resto de la clase
//   (voz, música, escena 3D, reloj) sigue la misma línea de tiempo de siempre. El tiempo real va en segRealSec.
// - Tramo AMRAP (segment.amrap, js/training/amrap.js): su duración es el TOPE y la posición avanza con el reloj como en
//   cualquier tramo. Dentro, una pequeña máquina de estados: fase 'work' (acaba por metros) y 'rest' (por tiempo o por
//   metros), ronda y velocidad de la fase. Los metros son velocidad × tiempo, como en la carrera: si cambias la velocidad
//   con + / −, la fase acaba antes o después. getState().amrap da la ronda y lo que queda; getState().segment lleva la
//   zona y la velocidad de la fase en curso (capZone, la del bloque). Eventos 'amrapPhase' y 'amrapEnd'; los
//   resultados, en getState().amrapDone y en buildSession → session.amrap.
import { round1, clamp, uid, todayKey } from '../core/utils.js';
import { ZONES, kcalPerMinute, clampSpeed } from '../training/levels.js';
import { normAmrap, secForM } from '../training/amrap.js';

const TICK_MS = 250;
const EPS = 1e-6;
const ZONE_KEYS = Object.keys(ZONES);

const round2 = (v) => Math.round(v * 100) / 100;
const round3 = (v) => Math.round(v * 1000) / 1000;
const emptyZones = () => Object.fromEntries(ZONE_KEYS.map((z) => [z, 0]));

function paceStr(sec) {
  if (!(sec > 0)) return '–:––';
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Normaliza los segmentos (copia) descartando los de duración nula. */
function normalizeSegments(workout) {
  return (Array.isArray(workout?.segments) ? workout.segments : [])
    .map((s) => ({
      ...s,
      zone: ZONES[s?.zone] ? s.zone : 'jog',
      speed: round1(Number(s?.speed) || 0),
      incline: Number(s?.incline) || 0,
      sec: Math.max(0, Number(s?.sec) || 0),
      ...(s?.race ? { planSpeed: round1(Number(s?.speed) || 0) } : {}),
      ...(s?.amrap ? { amrap: normAmrap(s.amrap, s) || undefined } : {}),
    }))
    .map((s) => { if (s.amrap === undefined) delete s.amrap; return s; })
    .filter((s) => s.sec > 0);
}

export function createEngine(workout, options = {}) {
  return makeEngine(workout, options || {}, null);
}

export function restoreEngine(snapshot, workout, callbacks = {}) {
  return makeEngine(workout, callbacks || {}, snapshot && typeof snapshot === 'object' ? snapshot : null);
}

function makeEngine(workout, opts, snap) {
  const {
    onTick = null,
    onSegment = null,
    onEvent = null,
    now = () => Date.now(),
    treadmill = null,
    weightKg = 78,
    autoTick = true,
    tickMs = TICK_MS,
  } = opts;

  const segs = normalizeSegments(workout);
  const n = segs.length;
  const starts = [];
  let totalSec = 0;
  for (const s of segs) { starts.push(totalSec); totalSec += s.sec; }

  const isTest = !!workout?.isTest;
  // Escalones del test: stage > 0; si el generador numerase desde 0, cualquier segmento con stage fuera de calentar/calma.
  const positiveStages = segs.some((s) => Number(s.stage) > 0);
  const isStage = (s) => {
    if (!isTest || !s) return false;
    if (positiveStages) return Number(s.stage) > 0;
    return Number.isFinite(Number(s.stage)) && s.stage !== null && s.stage !== undefined
      && s.zone !== 'warmup' && s.zone !== 'cooldown';
  };

  let cb = { onTick, onSegment, onEvent };
  let status = 'ready';
  let segIndex = 0;
  let segElapsed = 0;
  let segReal = 0;      // segundos reales corridos en el tramo actual (≠ segElapsed solo en un tramo de carrera retocado)
  let segKm = 0;        // km corridos en el tramo actual
  let prevSegReal = 0;  // lo mismo del último tramo que se dejó atrás (el tiempo de la carrera al cruzar la meta)
  let prevSegKm = 0;
  let activeSec = 0;
  let distanceKm = 0;
  let kcal = 0;
  let timeInZone = emptyZones();
  let speedTrace = [];
  let adjustments = {};
  let kmNotified = 0;
  let kmSplits = [];
  let halfwayDone = false;
  let lastSegDone = false;
  let maxSpeed = 0;
  let startedAt = null;
  let testResult = null;
  let skippedSec = 0;
  let testSkippedSec = 0;
  let finishedEarly = false;
  let lastNow = null;
  let timer = null;
  let destroyed = false;
  let queue = [];
  // AMRAP en curso (solo el del tramo actual) y resultados de los bloques ya cerrados
  let amr = null;
  let amrapDone = [];

  /* ───────── Restauración ───────── */
  if (snap) {
    const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
    if (Array.isArray(snap.speeds) && snap.speeds.length === n) {
      snap.speeds.forEach((v, i) => { if (Number.isFinite(Number(v))) segs[i].speed = round1(Number(v)); });
    }
    segIndex = clamp(Math.floor(num(snap.segIndex)), 0, Math.max(0, n - 1));
    segElapsed = clamp(num(snap.segElapsed), 0, segs[segIndex]?.sec ?? 0);
    segReal = Math.max(0, num(snap.segReal, segElapsed));
    segKm = Math.max(0, num(snap.segKm, ((segs[segIndex]?.speed || 0) * segElapsed) / 3600));
    prevSegReal = Math.max(0, num(snap.prevSegReal));
    prevSegKm = Math.max(0, num(snap.prevSegKm));
    activeSec = Math.max(0, num(snap.activeSec));
    distanceKm = Math.max(0, num(snap.distanceKm));
    kcal = Math.max(0, num(snap.kcal));
    timeInZone = { ...emptyZones() };
    if (snap.timeInZone && typeof snap.timeInZone === 'object') {
      for (const z of ZONE_KEYS) timeInZone[z] = Math.max(0, num(snap.timeInZone[z]));
    }
    speedTrace = Array.isArray(snap.speedTrace)
      ? snap.speedTrace.filter((p) => Array.isArray(p) && p.length >= 2).map((p) => [num(p[0]), num(p[1])])
      : [];
    adjustments = snap.adjustments && typeof snap.adjustments === 'object' ? { ...snap.adjustments } : {};
    kmNotified = Math.max(0, Math.floor(num(snap.kmNotified)));
    kmSplits = Array.isArray(snap.kmSplits) ? snap.kmSplits.map((x) => num(x)) : [];
    halfwayDone = !!snap.halfwayDone;
    lastSegDone = !!snap.lastSegDone;
    maxSpeed = Math.max(0, num(snap.maxSpeed));
    startedAt = typeof snap.startedAt === 'string' ? snap.startedAt : null;
    testResult = snap.testResult && typeof snap.testResult === 'object' ? { ...snap.testResult } : null;
    skippedSec = Math.max(0, num(snap.skippedSec));
    testSkippedSec = Math.max(0, num(snap.testSkippedSec));
    finishedEarly = !!snap.finishedEarly;
    amrapDone = Array.isArray(snap.amrapDone)
      ? snap.amrapDone.filter((r) => r && typeof r === 'object' && Number.isFinite(Number(r.index))).map((r) => ({ ...r }))
      : [];
    const sa = snap.amrap;
    if (segs[segIndex]?.amrap) {
      if (sa && typeof sa === 'object' && Math.floor(num(sa.idx, -1)) === segIndex && (sa.phase === 'work' || sa.phase === 'rest')) {
        amr = {
          idx: segIndex, phase: sa.phase, phaseM: Math.max(0, num(sa.phaseM)), phaseSec: Math.max(0, num(sa.phaseSec)),
          rounds: Math.max(0, Math.floor(num(sa.rounds))), work: round1(num(sa.work, segs[segIndex].amrap.workSpeed)),
          rest: round1(num(sa.rest, segs[segIndex].amrap.restSpeed)), workKm: Math.max(0, num(sa.workKm)), workSec: Math.max(0, num(sa.workSec)),
        };
      } else {
        amrapEnter(segIndex);
      }
    }
    const st = snap.status;
    // Si estaba en marcha, no sabemos qué pasó mientras la app estaba cerrada: se reanuda en pausa.
    status = st === 'finished' ? 'finished' : st === 'ready' ? 'ready' : 'paused';
    if (n === 0) status = 'finished';
  }

  /* ───────── Utilidades internas ───────── */
  const position = () => (n ? starts[segIndex] + segElapsed : 0);
  const emit = (type, data = {}) => queue.push({ type, data });

  function traceAt(t, speed) {
    t = Math.round(t * 10) / 10;
    while (speedTrace.length && speedTrace[speedTrace.length - 1][0] > t) speedTrace.pop();
    const last = speedTrace[speedTrace.length - 1];
    if (!last) { speedTrace.push([t, speed]); return; }
    if (last[1] === speed) return;
    if (last[0] !== t) speedTrace.push([t, last[1]]);
    speedTrace.push([t, speed]);
  }

  function closeTrace() {
    const t = Math.round(position() * 10) / 10;
    const last = speedTrace[speedTrace.length - 1];
    if (last && last[0] < t) speedTrace.push([t, last[1]]);
  }

  /** Segundos de clase que avanza la posición por cada segundo real: 1, salvo en un tramo de carrera retocado. */
  const rateOf = (seg) => (seg && seg.race && seg.planSpeed > 0 && seg.speed > 0 ? seg.speed / seg.planSpeed : 1);

  /* ───────── AMRAP ───────── */
  const amrOn = () => !!(amr && amr.idx === segIndex && segs[segIndex]?.amrap);
  const amrSpeed = () => (amr.phase === 'work' ? amr.work : amr.rest);
  const amrZone = () => (amr.phase === 'work' ? segs[amr.idx].amrap.workZone : segs[amr.idx].amrap.restZone);
  /** Lo que mide la fase en curso: metros (trabajo, o recuperación por metros) o segundos. */
  function amrLen() {
    const a = segs[amr.idx].amrap;
    if (amr.phase === 'work') return { m: a.workM };
    if (a.restSec > 0) return { sec: a.restSec };
    if (a.restM > 0) return { m: a.restM };
    return { sec: 0 };
  }
  /** Segundos REALES que le quedan a la fase a la velocidad de ahora. */
  function amrLeftSec() {
    const L = amrLen();
    if (L.m != null) return Math.max(0, secForM(L.m - amr.phaseM, amrSpeed()));
    return Math.max(0, L.sec - amr.phaseSec);
  }

  function amrapEnter(i) {
    const a = segs[i]?.amrap;
    if (!a) { amr = null; return; }
    amr = { idx: i, phase: 'work', phaseM: 0, phaseSec: 0, rounds: 0, work: clampSpeed(a.workSpeed, treadmill), rest: clampSpeed(a.restSpeed, treadmill), workKm: 0, workSec: 0 };
    amrapDone = amrapDone.filter((r) => r.index !== i);
  }

  /** Cierra el bloque en curso y guarda su resultado (al pasar al tramo siguiente o al terminar). */
  function amrapClose(reason) {
    if (!amr) return;
    const a = segs[amr.idx]?.amrap;
    const seg = segs[amr.idx];
    if (a && seg) {
      const done = amr.idx === segIndex ? segElapsed : seg.sec;
      const r = {
        index: amr.idx, cap: Math.round(seg.sec), rounds: amr.rounds,
        extraM: amr.phase === 'work' ? Math.floor(amr.phaseM + 1e-6) : 0,
        workM: a.workM, ...(a.restSec > 0 ? { restSec: a.restSec } : a.restM > 0 ? { restM: a.restM } : {}),
        // velocidad media de tus partes de trabajo (con tus + / −): lo que de verdad hizo subir o bajar las rondas
        workAvg: amr.workSec > 0 ? round1((amr.workKm * 3600) / amr.workSec) : amr.work,
        ...(reason === 'skip' && seg.sec - done > 5 ? { skipped: true, doneSec: Math.round(done) } : {}),
        ...(reason === 'early' && seg.sec - done > 5 ? { early: true, doneSec: Math.round(done) } : {}),
      };
      amrapDone = amrapDone.filter((x) => x.index !== r.index).concat([r]).sort((x, y) => x.index - y.index);
      emit('amrapEnd', { ...r });
    }
    amr = null;
  }

  /** Fin de la fase en curso: trabajo → recuperación (ronda hecha) · recuperación → trabajo de la ronda siguiente. */
  function amrapSwitch() {
    const a = segs[amr.idx].amrap;
    const prev = amrSpeed();
    if (amr.phase === 'work') {
      amr.rounds++;
      const hasRest = a.restSec > 0 || a.restM > 0;
      if (hasRest) amr.phase = 'rest';
      else amr.work = clampSpeed(amr.work + (a.step || 0), treadmill);
    } else {
      amr.phase = 'work';
      amr.work = clampSpeed(amr.work + (a.step || 0), treadmill);
    }
    amr.phaseM = 0;
    amr.phaseSec = 0;
    const v = amrSpeed();
    traceAt(position(), v);
    emit('amrapPhase', { index: amr.idx, phase: amr.phase, round: amr.rounds + 1, rounds: amr.rounds, speed: v, prevSpeed: prev, zone: amrZone() });
  }

  /** Corre `dt` segundos dentro del bloque AMRAP (sin pasar de la fase ni del tope: lo decide advance). */
  function amrapRun(seg, dt) {
    if (!(dt > 0)) return;
    const v = amrSpeed();
    integrate({ speed: v, incline: seg.incline, zone: amrZone() }, dt);
    segElapsed += dt;
    amr.phaseSec += dt;
    amr.phaseM += (v * dt) / 3.6;
    if (amr.phase === 'work') { amr.workKm += (v * dt) / 3600; amr.workSec += dt; }
  }

  function integrate(seg, dt) {
    if (!(dt > 0)) return;
    const before = distanceKm;
    const beforeActive = activeSec;
    activeSec += dt;
    segReal += dt;
    segKm += (seg.speed * dt) / 3600;
    distanceKm += (seg.speed * dt) / 3600;
    kcal += (kcalPerMinute(seg.speed, seg.incline, weightKg) * dt) / 60;
    timeInZone[seg.zone] = (timeInZone[seg.zone] || 0) + dt;
    if (seg.speed > maxSpeed) maxSpeed = seg.speed;
    // Instante exacto de cada km cruzado (para el ritmo del último km)
    for (let k = Math.floor(before + EPS) + 1; k <= Math.floor(distanceKm + EPS); k++) {
      if (seg.speed > 0) kmSplits.push(beforeActive + ((k - before) / seg.speed) * 3600);
    }
  }

  function computeTest(stageIdx, secInStage) {
    const seg = segs[stageIdx];
    if (!seg) return null;
    let prev = null;
    for (let i = stageIdx - 1; i >= 0; i--) if (isStage(segs[i])) { prev = segs[i]; break; }
    if (secInStage >= seg.sec - 0.5) {
      return { lastStageSpeed: seg.speed, secondsInLastStage: 0, vam: round2(seg.speed), stage: Number(seg.stage) || null };
    }
    const lastSpeed = prev ? prev.speed : round1(seg.speed - 0.5);
    const inc = seg.speed - lastSpeed > 0 ? seg.speed - lastSpeed : 0.5;
    const secs = Math.max(0, Math.round(secInStage));
    // Kuipers: último escalón completo + incremento × fracción del escalón en curso
    const vam = round2(lastSpeed + inc * Math.min(1, secInStage / seg.sec));
    return { lastStageSpeed: lastSpeed, secondsInLastStage: secs, vam, stage: Number(seg.stage) || null };
  }

  function moveTo(i, reason) {
    const prevIdx = segIndex;
    const prevSeg = segs[prevIdx];
    if (isTest && !testResult && isStage(prevSeg) && i > prevIdx && !isStage(segs[i])) {
      testResult = computeTest(prevIdx, segElapsed);
    }
    prevSegReal = segReal;
    prevSegKm = segKm;
    if (amr) {
      if (i > prevIdx && amr.idx === prevIdx) amrapClose(reason === 'skip' ? 'skip' : 'auto');
      else amr = null;
    }
    segIndex = i;
    segElapsed = 0;
    segReal = 0;
    segKm = 0;
    if (segs[i].amrap) amrapEnter(i);
    traceAt(position(), amrOn() ? amrSpeed() : segs[i].speed);
    emit('segment', { index: i, prevIndex: prevIdx, reason, segment: { ...segs[i] } });
    if (i === n - 1 && !lastSegDone) {
      lastSegDone = true;
      emit('lastSegment', { index: i });
    }
  }

  function finalize(early) {
    if (isTest && !testResult && isStage(segs[segIndex])) testResult = computeTest(segIndex, segElapsed);
    if (amrOn()) amrapClose(early ? 'early' : 'auto');
    closeTrace();
    status = 'finished';
    finishedEarly = !!early;
    stopTimer();
    emit('finish', {});
  }

  /** Avanza el reloj dt segundos procesando todos los cambios de segmento cruzados. */
  function advance(dt) {
    let guard = 0;
    while (dt > EPS && status === 'running' && guard++ < 100000) {
      const seg = segs[segIndex];
      if (amrOn()) {
        const segLeft = Math.max(0, seg.sec - segElapsed);
        const phLeft = amrLeftSec();
        if (dt < segLeft - EPS && dt < phLeft - EPS) { amrapRun(seg, dt); dt = 0; break; }
        if (phLeft <= segLeft) {
          amrapRun(seg, phLeft);
          dt -= phLeft;
          amrapSwitch();
          continue;
        }
        amrapRun(seg, segLeft);
        segElapsed = seg.sec;
        dt -= segLeft;
        if (segIndex >= n - 1) { finalize(false); break; }
        moveTo(segIndex + 1, 'auto');
        continue;
      }
      const rate = rateOf(seg);
      const left = (seg.sec - segElapsed) / rate;   // segundos REALES que le quedan al tramo
      if (dt < left - EPS) {
        integrate(seg, dt);
        segElapsed += dt * rate;
        dt = 0;
      } else {
        integrate(seg, left);
        segElapsed = seg.sec;
        dt -= left;
        if (segIndex >= n - 1) { finalize(false); break; }
        moveTo(segIndex + 1, 'auto');
      }
    }
  }

  function milestones() {
    const kmNow = Math.floor(distanceKm + EPS);
    while (kmNotified < kmNow) {
      kmNotified++;
      const t1 = kmSplits[kmNotified - 1] ?? activeSec;
      const t0 = kmNotified >= 2 ? kmSplits[kmNotified - 2] ?? 0 : 0;
      emit('km', { km: kmNotified, paceSec: Math.round(t1 - t0), pace: paceStr(t1 - t0) });
    }
    if (!halfwayDone && totalSec > 0 && position() >= totalSec / 2 - EPS && status !== 'ready') {
      halfwayDone = true;
      emit('halfway', { totalElapsed: position() });
    }
  }

  /** Vacía la cola de eventos: los 'segment' y 'km' intermedios salen silenciosos; sólo el último avisa. */
  function flush() {
    if (destroyed) { queue = []; return; }
    const events = queue;
    queue = [];
    let lastSeg = -1;
    let lastKm = -1;
    let lastPh = -1;
    events.forEach((e, i) => {
      if (e.type === 'segment') lastSeg = i;
      if (e.type === 'km') lastKm = i;
      if (e.type === 'amrapPhase') lastPh = i;
    });
    let finishEvt = null;
    let state = null;
    events.forEach((e, i) => {
      if (e.type === 'finish') { finishEvt = e; return; }
      if (e.type === 'segment' || e.type === 'km') e.data.silent = i !== (e.type === 'segment' ? lastSeg : lastKm);
      // (cambios de fase de una AMRAP: solo avisa el último, y ninguno si detrás llega un cambio de tramo)
      if (e.type === 'amrapPhase') e.data.silent = i !== lastPh || lastSeg > i;
      try { cb.onEvent?.(e.type, e.data); } catch { /* el reproductor no debe caerse por un callback */ }
      if (e.type === 'segment' && i === lastSeg) {
        state = getState();
        try { cb.onSegment?.(state, e.data); } catch { /* idem */ }
      }
    });
    state = getState();
    try { cb.onTick?.(state); } catch { /* idem */ }
    if (finishEvt) {
      try { cb.onEvent?.('finish', state); } catch { /* idem */ }
    }
  }

  /** Procesa el tiempo transcurrido desde el último tick (sin vaciar la cola). */
  function catchUp() {
    if (status !== 'running') return;
    const t = Number(now());
    if (lastNow == null || !Number.isFinite(t)) { lastNow = t; return; }
    const dt = (t - lastNow) / 1000;
    lastNow = t;
    if (dt > 0) advance(dt);
    milestones();
  }

  function startTimer() {
    stopTimer();
    if (autoTick && typeof setInterval === 'function') timer = setInterval(tick, tickMs);
  }

  function stopTimer() {
    if (timer != null) { clearInterval(timer); timer = null; }
  }

  /* ───────── API pública ───────── */
  function tick() {
    if (destroyed || status !== 'running') return;
    catchUp();
    flush();
  }

  function start() {
    if (destroyed || status !== 'ready') return false;
    startedAt = new Date(Number(now()) || Date.now()).toISOString();
    if (n === 0) {
      status = 'running';
      finalize(false);
      flush();
      return true;
    }
    status = 'running';
    lastNow = Number(now());
    if (segs[segIndex].amrap && !amrOn()) amrapEnter(segIndex);
    traceAt(position(), amrOn() ? amrSpeed() : segs[segIndex].speed);
    startTimer();
    emit('start', { index: segIndex });
    emit('segment', { index: segIndex, prevIndex: -1, reason: 'start', segment: { ...segs[segIndex] } });
    if (n === 1 && !lastSegDone) { lastSegDone = true; emit('lastSegment', { index: 0 }); }
    flush();
    return true;
  }

  function pause() {
    if (destroyed || status !== 'running') return false;
    catchUp();
    if (status !== 'running') { flush(); return false; }
    status = 'paused';
    lastNow = null;
    stopTimer();
    emit('pause', {});
    flush();
    return true;
  }

  function resume() {
    if (destroyed || status !== 'paused') return false;
    status = 'running';
    lastNow = Number(now());
    if (!startedAt) startedAt = new Date(lastNow || Date.now()).toISOString();
    if (!speedTrace.length && segs[segIndex]) traceAt(position(), amrOn() ? amrSpeed() : segs[segIndex].speed);
    startTimer();
    emit('resume', {});
    flush();
    return true;
  }

  function togglePause() {
    if (status === 'running') return pause();
    if (status === 'paused') return resume();
    if (status === 'ready') return start();
    return false;
  }

  function skip(dir = 1) {
    if (destroyed || (status !== 'running' && status !== 'paused')) return false;
    catchUp();
    if (status === 'finished') { flush(); return false; }
    if (dir > 0) {
      if (segIndex >= n - 1) {
        skippedSec += segs[segIndex].sec - segElapsed;
        finalize(true);
        flush();
        return true;
      }
      skippedSec += segs[segIndex].sec - segElapsed;
      moveTo(segIndex + 1, 'skip');
    } else if (segElapsed > 3 || segIndex === 0) {
      // Reinicia el segmento actual (una AMRAP vuelve a la ronda 1)
      segElapsed = 0;
      segReal = 0;
      segKm = 0;
      if (segs[segIndex].amrap) amrapEnter(segIndex);
      traceAt(position(), amrOn() ? amrSpeed() : segs[segIndex].speed);
      emit('segment', { index: segIndex, prevIndex: segIndex, reason: 'restart', segment: { ...segs[segIndex] } });
    } else {
      moveTo(segIndex - 1, 'skip');
      // Al retroceder un segmento ya no es el último
      if (segIndex < n - 1) lastSegDone = false;
    }
    if (status === 'running') lastNow = Number(now());
    milestones();
    flush();
    return true;
  }

  function adjustSpeed(delta) {
    if (destroyed || (status !== 'running' && status !== 'paused')) return false;
    const d = Number(delta);
    if (!Number.isFinite(d) || d === 0) return false;
    catchUp();
    if (status === 'finished') { flush(); return false; }
    const seg = segs[segIndex];
    if (amrOn()) {
      // AMRAP: cambia la velocidad de la fase en curso y la de esa fase en las rondas que vienen (no la de otros tramos)
      const zone = amrZone();
      const o = amrSpeed();
      const nv = clampSpeed(o + d, treadmill);
      const ap = round1(nv - o);
      if (!ap) { flush(); return false; }
      if (amr.phase === 'work') amr.work = nv; else amr.rest = nv;
      adjustments[zone] = round1((adjustments[zone] || 0) + ap);
      if (adjustments[zone] === 0) delete adjustments[zone];
      traceAt(position(), nv);
      emit('adjust', { zone, speed: nv, delta: ap, total: adjustments[zone] || 0, index: segIndex, amrap: amr.phase });
      flush();
      return true;
    }
    const old = seg.speed;
    const next = clampSpeed(old + d, treadmill);
    const applied = round1(next - old);
    if (!applied) { flush(); return false; }
    seg.speed = next;
    for (let i = segIndex + 1; i < n; i++) {
      if (segs[i].zone === seg.zone) segs[i].speed = clampSpeed(segs[i].speed + applied, treadmill);
    }
    adjustments[seg.zone] = round1((adjustments[seg.zone] || 0) + applied);
    if (adjustments[seg.zone] === 0) delete adjustments[seg.zone];
    traceAt(position(), next);
    emit('adjust', { zone: seg.zone, speed: next, delta: applied, total: adjustments[seg.zone] || 0, index: segIndex });
    flush();
    return true;
  }

  /**
   * AMRAP: velocidad de TRABAJO de la ronda que viene, decidida por la app (modo pulso), mientras recuperas. No cuenta
   * como ajuste tuyo (no toca `adjustments`) ni cambia la recuperación. → true si cambió.
   */
  function setAmrapWork(speed) {
    if (destroyed || (status !== 'running' && status !== 'paused')) return false;
    catchUp();
    if (!amrOn() || amr.phase !== 'rest') { flush(); return false; }
    const v = clampSpeed(Number(speed), treadmill);
    if (!Number.isFinite(v) || Math.abs(v - amr.work) < 0.05) { flush(); return false; }
    amr.work = v;
    flush();
    return true;
  }

  /**
   * Velocidad de UN tramo que aún no ha empezado (la recuperación que viene), sin tocar los demás de su zona ni los
   * ajustes de la clase: lo usa el modo pulso para que la recuperación sea de verdad más suave cuando llegas pasado.
   */
  function setSegmentSpeed(index, speed) {
    if (destroyed || (status !== 'running' && status !== 'paused')) return false;
    const i = Math.floor(Number(index));
    if (!(i > segIndex && i < n)) return false;
    if (segs[i].amrap) return false; // una AMRAP la manda quien corre: nadie le cambia la velocidad por delante
    const v = clampSpeed(Number(speed), treadmill);
    if (!Number.isFinite(v) || Math.abs(v - segs[i].speed) < 0.05) return false;
    segs[i].speed = v;
    flush();
    return true;
  }

  function endTest() {
    if (destroyed || !isTest || (status !== 'running' && status !== 'paused')) return false;
    catchUp();
    if (status === 'finished' || !isStage(segs[segIndex])) { flush(); return false; }
    testResult = computeTest(segIndex, segElapsed);
    let lastStage = segIndex;
    for (let i = segIndex; i < n; i++) if (isStage(segs[i])) lastStage = i;
    let target = -1;
    for (let i = segIndex + 1; i < n; i++) if (segs[i].zone === 'cooldown') { target = i; break; }
    if (target === -1 && lastStage + 1 < n) target = lastStage + 1;
    let skipped = segs[segIndex].sec - segElapsed;
    const until = target === -1 ? n : target;
    for (let i = segIndex + 1; i < until; i++) skipped += segs[i].sec;
    testSkippedSec += skipped;
    emit('testEnd', { test: { ...testResult } });
    if (target === -1) {
      finalize(false);
    } else {
      moveTo(target, 'test');
      if (status === 'running') lastNow = Number(now());
    }
    flush();
    return true;
  }

  function finish() {
    if (destroyed || status === 'finished') return false;
    if (status === 'ready') {
      startedAt = startedAt || new Date(Number(now()) || Date.now()).toISOString();
      status = 'paused';
    }
    catchUp();
    if (status !== 'finished') finalize(true);
    flush();
    return true;
  }

  /** Estado de la AMRAP en curso para el reproductor (o null fuera de un bloque AMRAP). */
  function amrapState(segLeft) {
    if (!amrOn() || status === 'finished') return null;
    const a = segs[amr.idx].amrap;
    const L = amrLen();
    const hasRest = a.restSec > 0 || a.restM > 0;
    const nextPhase = amr.phase === 'work' && hasRest ? 'rest' : 'work';
    const nextSpeed = nextPhase === 'rest' ? amr.rest : clampSpeed(amr.work + (a.step || 0), treadmill);
    return {
      index: amr.idx,
      round: amr.rounds + 1,
      rounds: amr.rounds,
      phase: amr.phase,
      ...(L.m != null ? { phaseLeftM: Math.max(0, L.m - amr.phaseM), phaseM: L.m } : { phaseSecTotal: L.sec }),
      phaseLeftSec: amrLeftSec(),
      phaseDoneM: amr.phaseM,
      extraM: amr.phase === 'work' ? Math.floor(amr.phaseM + 1e-6) : 0,
      workM: a.workM,
      ...(a.restSec > 0 ? { restSec: a.restSec } : a.restM > 0 ? { restM: a.restM } : {}),
      speed: amrSpeed(),
      zone: amrZone(),
      nextPhase,
      nextSpeed,
      nextZone: nextPhase === 'rest' ? a.restZone : a.workZone,
      cap: segs[amr.idx].sec,
      capLeft: segLeft,
    };
  }
  function getState() {
    const seg = segs[segIndex] || null;
    const next = segs[segIndex + 1] || null;
    const pos = position();
    const rate = rateOf(seg);
    const segLeft = seg ? Math.max(0, seg.sec - segElapsed) : 0;
    const am = seg ? amrapState(segLeft) : null;
    return {
      status,
      segIndex,
      // en una AMRAP, la zona y la velocidad de la fase en curso (capZone: la del bloque entero)
      segment: seg ? (am ? { ...seg, zone: am.zone, speed: am.speed, capZone: seg.zone } : { ...seg }) : null,
      nextSegment: next ? { ...next } : null,
      segElapsed,
      segRemaining: segLeft,
      totalElapsed: pos,
      totalRemaining: Math.max(0, totalSec - pos),
      // En segundos de reloj (iguales a los de arriba salvo en un tramo de carrera con la velocidad retocada)
      rate,
      segRemainingReal: segLeft / rate,
      totalRemainingReal: Math.max(0, totalSec - pos - segLeft + segLeft / rate),
      segRealSec: segReal,
      segKm,
      prevSegRealSec: prevSegReal,
      prevSegKm,
      distanceKm,
      kcal,
      currentSpeed: status === 'finished' || !seg ? 0 : am ? am.speed : seg.speed,
      avgSpeed: activeSec > 0 ? distanceKm / (activeSec / 3600) : 0,
      progress: totalSec > 0 ? clamp(pos / totalSec, 0, 1) : status === 'finished' ? 1 : 0,
      // Extras
      totalSec,
      activeSec,
      segCount: n,
      segStart: n ? starts[segIndex] : 0,
      isTest,
      inTestStage: status !== 'finished' && isStage(seg),
      adjustments: { ...adjustments },
      timeInZone: { ...timeInZone },
      speedTrace: speedTrace.map((p) => [p[0], p[1]]),
      maxSpeed,
      kmSplits: kmSplits.slice(),
      startedAt,
      test: testResult ? { ...testResult } : null,
      skippedSec,
      testSkippedSec,
      finishedEarly,
      amrap: am,
      amrapDone: amrapDone.map((r) => ({ ...r })),
    };
  }

  function getSegments() {
    return segs.map((s) => ({ ...s }));
  }

  function snapshot() {
    return {
      v: 1,
      workoutId: workout?.id ?? null,
      status,
      segIndex,
      segElapsed,
      segReal,
      segKm,
      prevSegReal,
      prevSegKm,
      activeSec,
      distanceKm,
      kcal,
      timeInZone: { ...timeInZone },
      speedTrace: speedTrace.map((p) => [p[0], p[1]]),
      adjustments: { ...adjustments },
      speeds: segs.map((s) => s.speed),
      kmNotified,
      kmSplits: kmSplits.slice(),
      halfwayDone,
      lastSegDone,
      maxSpeed,
      startedAt,
      testResult: testResult ? { ...testResult } : null,
      skippedSec,
      testSkippedSec,
      finishedEarly,
      amrap: amr ? { ...amr } : null,
      amrapDone: amrapDone.map((r) => ({ ...r })),
      savedAt: Number(now()) || Date.now(),
    };
  }

  function destroy() {
    stopTimer();
    destroyed = true;
    queue = [];
    cb = { onTick: null, onSegment: null, onEvent: null };
  }

  return {
    start, pause, resume, togglePause, skip, adjustSpeed, setSegmentSpeed, setAmrapWork, endTest, finish,
    getState, snapshot, destroy, tick, getSegments,
  };
}

/** Crea el registro Session (SPEC §3) a partir del estado final del motor. */
export function buildSession(workout, engineState, { levels = null, planDate = null, startedAt = null } = {}) {
  const es = engineState || {};
  const totalSec = Number(workout?.totalSec) || Number(es.totalSec) || 0;
  const plannedEffective = Math.max(1, (Number(es.totalSec) || totalSec) - (Number(es.testSkippedSec) || 0));
  const elapsed = Math.max(0, Number(es.activeSec ?? es.totalElapsed) || 0);
  // Lo completado se mide en segundos de CLASE recorridos: en una carrera más rápida que el plan se corre menos tiempo
  // del previsto y la clase está igual de completa (fuera de la carrera, coincide con lo corrido).
  const covered = Math.max(0, (Number(es.totalElapsed) || 0) - (Number(es.skippedSec) || 0) - (Number(es.testSkippedSec) || 0));
  const pct = clamp(Math.max(elapsed, Number.isFinite(Number(es.activeSec)) ? covered : 0) / plannedEffective, 0, 1);
  const start = startedAt || es.startedAt || new Date().toISOString();
  let startDate = new Date(start);
  if (Number.isNaN(startDate.getTime())) startDate = new Date();

  const tiz = emptyZones();
  for (const z of ZONE_KEYS) tiz[z] = Math.round(Number(es.timeInZone?.[z]) || 0);

  const adjustments = {};
  for (const [z, v] of Object.entries(es.adjustments || {})) {
    const r = round1(Number(v) || 0);
    if (r) adjustments[z] = r;
  }

  const isTest = !!workout?.isTest;
  const test = isTest && es.test
    ? {
      lastStageSpeed: round1(Number(es.test.lastStageSpeed) || 0),
      secondsInLastStage: Math.round(Number(es.test.secondsInLastStage) || 0),
      vam: round2(Number(es.test.vam) || 0),
      // el escalón en el que acabó: sin él, la comprobación con el pulso (vam-assist.js) no sabe dónde mirar
      ...(Number(es.test.stage) > 0 ? { stage: Math.round(Number(es.test.stage)) } : {}),
    }
    : null;

  const distanceKm = round2(Number(es.distanceKm) || 0);
  // AMRAP: resultado de cada bloque ({ index, cap, rounds, extraM, workM, restSec|restM, workAvg, skipped? })
  const amrap = (Array.isArray(es.amrapDone) ? es.amrapDone : [])
    .filter((r) => r && Number.isFinite(Number(r.rounds)))
    .map((r) => ({ ...r, rounds: Math.max(0, Math.round(Number(r.rounds))), extraM: Math.max(0, Math.round(Number(r.extraM) || 0)) }));
  return {
    id: uid('ses'),
    workoutId: workout?.id ?? null,
    gen: Number(workout?.gen) || null,                    // versión de la forma de la clase (generator.js GEN)
    templateId: workout?.templateId ?? null,
    title: workout?.title || 'Entrenamiento',
    category: workout?.category ?? null,
    startedAt: startDate.toISOString(),
    dayKey: todayKey(startDate),
    planDate: planDate || null,
    plannedSec: Math.round(totalSec),
    elapsedSec: Math.round(elapsed),
    completed: pct >= 0.9,
    completionPct: round3(pct),
    distanceKm,
    avgSpeed: elapsed > 0 ? round1(distanceKm / (elapsed / 3600)) : 0,
    maxSpeed: round1(Number(es.maxSpeed) || 0),
    kcal: Math.round(Number(es.kcal) || 0),
    timeInZone: tiz,
    speedTrace: (Array.isArray(es.speedTrace) ? es.speedTrace : []).map((p) => [Math.round(p[0] * 10) / 10, round1(p[1])]),
    adjustments,
    levelsAtStart: levels ? { ...levels } : null,
    feeling: null,
    rpe: null,
    hrAvg: null,
    hrMax: null,
    notes: '',
    isTest,
    test,
    levelChanges: [],
    ...(amrap.length ? { amrap } : {}),
  };
}
