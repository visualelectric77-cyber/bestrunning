// BestRunning · reproductor (#/play/:id y #/play/resume). La joya de la app.
// El DOM "en marcha" se construye una vez; cada tick sólo toca nodos de texto y transformaciones.
// Música DJ (fase 2): los módulos de música se cargan en dinámico; si fallan, el entrenamiento sigue en silencio.
// Escena 3D (§14, §15): <canvas> a pantalla completa DETRÁS del HUD. Se carga en dinámico; sin WebGL, con calidad
// 'off', si se pierde el contexto o si falla, queda el fondo 2D oscuro con el MISMO HUD.
// HUD de retransmisión (§16): la escena es la imagen de televisión; el HUD son rótulos pequeños y nítidos sobre una
// rejilla estricta — barra superior fina, velocidad gigante sin rótulo, lower third único (cuenta atrás + barra de zona
// + siguiente + mini perfil), una línea de métricas y «Sonando», «bugs» de momento arriba a la derecha y controles
// que se ocultan mientras corres. Sin máscaras, sin desenfoques, sin destellos (§15, §15.3).
import { fmt, esc, clamp, hashStr, todayKey } from '../core/utils.js';
import { ZONES, hrTargetForZone, fmtPaceKmh, hrZones, hrMaxFromAge, isHardEffort, vamNow } from '../training/levels.js';
import { getState, setState, saveActiveSession, loadActiveSession } from '../core/store.js';
import { navigate, back } from '../core/router.js';
import { icon, profileChart, openSheet, toast, confirmDialog, actionSheet } from '../ui/components.js';
import { haptic } from '../core/haptics.js';
import { workoutFromId, parseWorkoutId } from '../training/generator.js';
import { createEngine, restoreEngine, buildSession } from '../player/engine.js';
import { requestWakeLock, releaseWakeLock, isWakeLockSupported } from '../player/wakelock.js';
import { setNowPlaying, bindMediaControls, clearNowPlaying, setPlaybackState, setPosition } from '../player/media-session.js';
import { logoDataUrl } from '../integrations/share-card.js';
import { attachPlayer, isNative, post as nativePost, nativeStatus } from '../integrations/native-bridge.js';
import { aiTaskAvailable, aiRequest, numbersAreGrounded, cachedHealthMetrics } from '../integrations/ai.js';
import { readiness } from '../training/readiness.js';
import { readinessTarget, recoverySpeed, loadCuts, loadReasons, WORK_ZONES } from '../training/hr-shape.js';
import { effortTolerance, withEffortMargin } from '../training/effort-learn.js';
import { shouldAsk, checkEffect, CHECK_ANSWERS, CHECK_TIMEOUT_SEC } from '../training/checkin.js';
import {
  calibrateClass, nextSpeed, seriesSpeed, liveSpeed, pulseTrend, dynModelFrom, effectiveSpeed, REAL_HOLD_DEV,
  CALM_ZONES, jogFloor, calmCaps, REC_MAX_SEC, amrapRoundSpeed,
} from '../training/hr-control.js';
import { createVamAssist, vamPreCheck, VAM_TEXT } from '../training/vam-assist.js';
import { createVamProjection, vamProjectionText } from '../training/vam-projection.js';
import { createTracker, hrAfter } from '../training/hr-dynamics.js';
import { briefingInput, briefingTextOk } from '../training/briefing.js';
import { hrZoneOf } from '../integrations/watch-hr.js';
import { resolveTheme, AUTO_THEME, SCENE_IDS, SCENE_NAMES, SPECIAL_SCENES } from '../player/scene-pick.js';
import { diagMark, diagWatch } from '../core/diag.js';
import { wordmarkSvg } from '../ui/wordmark.js';
import { createHrCoach, HR_COACH_ZONES } from '../player/hr-coach.js';
import { buildHrModel } from '../training/hr-model.js';
import { createRaceGuide } from '../training/race-guide.js';
import { createSpeedTracker, createSpeedSim } from '../training/watch-speed.js';
import { amrapResultText, amrapCompare } from '../training/amrap.js';
import { boxHudModel, mountBoxHud } from '../player/hud-box.js';
import { luciaHudModel, mountLuciaHud } from '../player/hud-lucia.js';
import { mountRespira } from '../player/respira.js';
import { loadRoute, loadCatalog, applyRouteWorld, worldEligible, worldRouteKm } from '../training/route-class.js';
import { breathGoal, breathOwn, breathStep, breathGap, breathGroup, breathMineClean, breathFromPeriod, breathCadence, breathPeriodSec, breathSplit, breathText, breathShouldSpeak, breathSpoken } from '../training/breath.js';

/** Hápticas que marca el reloj de la clase (cuenta atrás, cambio de tramo, final): en la app nativa las da el
 *  Apple Watch en la muñeca, así que el iPhone no vibra; en Safari se mantienen. */
const timerHaptic = (kind) => {
  if (!isNative()) haptic(kind);
};

const CAT_NAMES = {
  intervals: 'Intervalos', tempo: 'Tempo', endurance: 'Resistencia', fartlek: 'Fartlek',
  hills: 'Cuestas', recovery: 'Recuperación', challenge: 'Retos', test: 'Test',
};
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MIN_SAVE_SEC = 60;
const DEBUG_HR = /[?&]debug=hr(?:&|$)/.test(globalThis.location?.search || '');
// Con ?debug=speed (o localStorage 'br.debug.speed' dentro de la app nativa, donde no hay barra de direcciones) se simula
// lo que manda el Apple Watch, para ver sin correr el chip de cadencia («172 p/min») y la tarjeta «Cadencia y zancada»
// del Resumen (la sesión se guarda marcada como simulada). Se puede juntar con el pulso simulado: ?debug=hr&debug=speed.
// Con &cinta=parado (o 'br.debug.speed' = 'parado') el reloj simulado hace de alguien quieto moviendo la mano: manda
// cadencia de braceo y el chip debe quedarse en espera («–»). (&cinta=-2.5 ponía la cinta simulada a otra velocidad
// para ver el aviso de desvío; desde el 15 nov ese aviso ya no existe: la velocidad del reloj no se enseña.)
const DEBUG_SPEED = (() => {
  try {
    const q = globalThis.location?.search || '';
    const ls = globalThis.localStorage?.getItem('br.debug.speed') || '';
    if (!/[?&]debug=speed(?:&|$)/.test(q) && !ls) return null;
    if (/[?&]cinta=parado(?:&|$)/.test(q) || ls === 'parado') return { offset: 0, still: true };
    const m = /[?&]cinta=(-?\d+(?:[.,]\d+)?)/.exec(q);
    const off = Number(String(m ? m[1] : ls === '1' ? '0' : ls).replace(',', '.'));
    return { offset: Number.isFinite(off) && Math.abs(off) <= 5 ? off : 0, still: false };
  } catch { return null; }
})();
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const zoneColor = (z) => ZONES[z]?.color || '#ff6a1a';
const zoneName = (z) => ZONES[z]?.name || 'Correr';
const VISUAL_DEFAULTS = { quality: 'auto', tvMode: false, strideBob: true, ghost: true, theme: AUTO_THEME };
const FINISH_MS = 3200;       // plano final sobrio de la escena antes del resumen (un toque lo salta)
const FINISH_LUCIA_MS = 7000; // con Lucía el final es de cine: contrapicado, giro y grúa (un toque lo salta igual)
const FINISH_2D_MS = 2800;
const CTL_MS = 4000;          // un toque muestra los controles 4 s mientras corres
const BUG_MS = 3000;          // «bugs» de retransmisión (KM, MITAD, SERIE, RÉCORD): 3 s y salen
const GOLD = '#FFD60A';
// Bloques del HUD cuyo rectángulo recibe la escena: solo información de composición (§15.3: nunca máscaras)
const HUD_SEL = '.hud-top, .hud-speed__core, .hud-lt, .hud-info, .hud-test, .hud-check, .hud-bug.is-on, .hud-note.is-on, .hud-lockbar, .mo-deck.is-on, .mo-cap.is-on, .bc, .bc-prof, .bx, .bx-res';
// Subtítulos del coach: solo frases (motivación, mitad, km, final); nunca avisos de tramo ni cifras deletreadas
const CAP_SKIP = new Set(['pre', 'change', 'tick', 'countdown', 'intro', 'adjust', 'resume', 'testStage', 'finishStats']);
// Laboratorio YouTube: en iPhone/iPad el volumen del vídeo no se puede bajar desde la página (iOS lo ignora), así que los
// avisos de cambio de tramo (velocidad, inclinación) paran el vídeo mientras se dicen (youtube.js · holdForVoice).
const YT_HOLD_KINDS = new Set(['pre', 'change', 'testStage']);
const YT_NO_VOLUME = (() => {
  try {
    const n = globalThis.navigator;
    return /iPad|iPhone|iPod/.test(n?.userAgent || '') || (n?.platform === 'MacIntel' && n?.maxTouchPoints > 1);
  } catch { return false; }
})();
const CAP_NUM = /\b(coma|cero|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieci\w+|veinte|veinti\w+|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien|ciento|segundos?|minutos?)\b/i;
const CTL_SEL = '.hud-ctl, .hud-tools';
/** Icono de tele (modo TV / AirPlay); propio para no tocar el set de iconos compartido. */
// «Sigue tu cabeza»: una cabeza con dos flechas a los lados (botón de la clase para apagarlo o encenderlo al momento)
const headIcon = (size = 20) => `<svg class="icon icon--head" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="9" r="3.6"/><path d="M6 20c.8-3.300 3.200-5 6-5s5.200 1.700 6 5"/><path d="M4.600 7 2.800 9l1.800 2M19.400 7l1.800 2-1.800 2"/></svg>`;
const tvIcon = (size = 20) => `<svg class="icon icon--tv" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="2.8" y="4.5" width="18.4" height="12.4" rx="2.6"/><path d="M8.2 20.2h7.6M12 17v3.2"/></svg>`;
const visuals0Quality = () => {
  try { return getState().visuals?.quality || 'auto'; } catch { return 'auto'; }
};
const NP_TEXT = {
  loading: 'Preparando la mezcla…',
  ready: 'Mezcla lista · arranca con el «¡ya!»',
  off: 'Música apagada',
  none: 'Música no disponible ahora',
};
const WAKE_WARN_KEY = 'br:wake-warned';
const WAKE_WARN_EVERY_MS = 30 * 86400e3; // el aviso del bloqueo automático: una vez (y un recordatorio al mes)
const SESSION_HOLD_MS = 7000;            // 'playback' se mantiene hasta que acaba la frase final del coach
const STORAGE_RETRY_MS = 60000;          // almacenamiento lleno: la instantánea se reintenta cada minuto, no cada 5 s
const SND_HOLD_MS = 450;                 // mantener ♪ abre la hoja «Sonido» (música y voz del coach, en vivo)
const SND_IDLE_MS = 8000;                // corriendo, la hoja se recoge sola tras 8 s sin tocarla (vuelven los datos)
const SND_SAVE_MS = 350;                 // mientras arrastras se guarda con retardo (aplicar es inmediato)
const SND_STEP = 5;                      // − / +: 5 puntos por toque
const SND_HINT_KEY = 'br:snd-hint';      // aviso «Mantén pulsado ♪…»: en las 2 primeras clases (o hasta usar la hoja)
const SND_HINT_CLASSES = 2;
let sessionGen = 0;                      // montajes del reproductor (un reajuste diferido de la sesión no pisa al siguiente)
/** Volumen guardado (0..1) → % entero de la hoja «Sonido», recortado a [min, 100]. */
const sndPct = (v, d, min) => clamp(Math.round((Number.isFinite(Number(v)) ? Number(v) : d) * 100), min, 100);

/** Ejecuta fn y devuelve false si el store avisó de un fallo de almacenamiento (persist() se lo traga y emite
 *  'br:storage-error' de forma síncrona) o si fn lanzó. */
function storageOk(fn) {
  let failed = false;
  const onErr = () => { failed = true; };
  try { window.addEventListener('br:storage-error', onErr); } catch { /* sin DOM */ }
  try { fn(); } catch { failed = true; }
  try { window.removeEventListener('br:storage-error', onErr); } catch { /* sin DOM */ }
  return !failed;
}

/** Quita el número de bloque cuando la clase solo tiene uno con ese nombre («Pirámide 1» → «Pirámide»). */
function blockLabeler(segments) {
  const bases = new Map();
  for (const s of Array.isArray(segments) ? segments : []) {
    const b = typeof s?.block === 'string' ? s.block : '';
    const m = /^(.*\S)\s+\d+$/.exec(b);
    if (!m) continue;
    if (!bases.has(m[1])) bases.set(m[1], new Set());
    bases.get(m[1]).add(b);
  }
  return (block) => {
    const b = typeof block === 'string' ? block : '';
    const m = /^(.*\S)\s+\d+$/.exec(b);
    return m && (bases.get(m[1])?.size || 0) <= 1 ? m[1] : b;
  };
}
const sameText = (a, b) => String(a || '').trim().localeCompare(String(b || '').trim(), 'es', { sensitivity: 'base' }) === 0;

/** Fija navigator.audioSession.type sin depender de audio-engine (respaldo si aún no exporta setAudioSessionType). */
function setSessionFallback(type) {
  try {
    const s = globalThis.navigator?.audioSession;
    if (s && s.type !== type) s.type = type;
  } catch { /* API no disponible */ }
}

/** Índice de pistas que vale como Map y como objeto ({ id: track }), para no depender de la forma que espere el motor. */
function tracksIndex(tracks) {
  const m = new Map();
  for (const t of tracks) {
    if (!t || !t.id) continue;
    m.set(t.id, t);
    m[t.id] = t;
  }
  return m;
}

/**
 * Mini perfil de la clase para el lower third (tira de ~34 px): barras planas del color de su zona (sin brillo), las
 * futuras apagadas, las ya corridas a media luz (clip que crece con el tiempo) y el tramo en curso, el más brillante.
 * viewBox 1000×H estirado al ancho del rótulo.
 */
function stripSvg(segments, uid) {
  const all = Array.isArray(segments) ? segments : [];
  const segs = all.filter((s) => s && Number(s.sec) > 0);
  const W = 1000;
  const H = 36;
  const total = segs.reduce((a, s) => a + Number(s.sec), 0) || 1;
  const speeds = segs.map((s) => Number(s.speed) || 0).filter((v) => v > 0);
  const maxS = Math.max(1, ...speeds);
  const minS = speeds.length ? Math.min(...speeds) : 0;
  const base = Math.max(0, minS * 0.62);
  let t = 0;
  let bars = '';
  let now = '';
  all.forEach((s, i) => {
    if (!s || !(Number(s.sec) > 0)) return;
    const x0 = (t / total) * W;
    const w0 = (Number(s.sec) / total) * W;
    t += Number(s.sec);
    const gap = Math.min(3, w0 * 0.3);
    const n = clamp(((Number(s.speed) || 0) - base) / Math.max(0.1, maxS - base), 0.12, 1);
    const h = 4 + (H - 4) * n;
    const rect = `x="${(x0 + gap / 2).toFixed(1)}" y="${(H - h).toFixed(1)}" width="${Math.max(0.6, w0 - gap).toFixed(1)}" height="${h.toFixed(1)}" fill="${zoneColor(s.zone)}"`;
    bars += `<rect ${rect}/>`;
    now += `<rect data-strip-i="${i}" ${rect} opacity="0"/>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true" focusable="false">
<g class="hud-strip__future" opacity="0.9">${bars}</g>
<clipPath id="${uid}"><rect data-strip-clip x="0" y="0" width="0" height="${H}"/></clipPath>
<g class="hud-strip__past" clip-path="url(#${uid})">${bars}</g>
<g class="hud-strip__now">${now}</g>
</svg><i class="hud-strip__cur" data-strip-cur></i>`;
}

export function mount(el, { params = {}, query = {} } = {}) {
  el.classList.add('screen--fullscreen', 'pl-screen');

  const disposers = [];
  const timers = new Set();
  let disposed = false;
  let audioMod = null;
  let coachMod = null;
  const modsReady = Promise.all([
    import('../audio/audio-engine.js').then((m) => { audioMod = m; }).catch(() => {}),
    import('../audio/coach.js').then((m) => { coachMod = m; }).catch(() => {}),
  ]);
  // Música: módulos y biblioteca se piden ya, para que el plan esté listo al pulsar Empezar
  const musicPrefs0 = getState().music || {};
  const appMusic = musicPrefs0.mode !== 'own';
  let musicMods = null;
  const musicModsP = appMusic
    ? Promise.all([
      import('../audio/music.js').catch(() => null),
      import('../audio/music-plan.js').catch(() => null),
      import('../audio/music-library.js').catch(() => null),
    ]).then(([engineMod, planMod, libMod]) => { musicMods = { engineMod, planMod, libMod }; return musicMods; })
    : Promise.resolve(null);
  // Con ?debug=music (o localStorage 'br.debug.music' = '1' dentro de la app nativa, donde no hay barra de direcciones):
  // panel con el estado del motor DJ y del audio de iOS (para capturas en el móvil). Apagado por defecto.
  const nativeMusicDebug = (() => {
    try { return globalThis.localStorage?.getItem('br.debug.music') === '1'; } catch { return false; }
  })();
  if (/[?&]debug=music(?:&|$)/.test(globalThis.location?.search || '') || nativeMusicDebug) {
    import('../player/music-debug.js')
      .then((m) => { if (!disposed) disposers.push(m.mountMusicDebug(globalThis.document?.body, { getMusic: () => music, getScene: () => scene })); })
      .catch(() => {});
  }
  // Escena 3D: el módulo (three.js) se descarga ya en la preparación para que esté listo al empezar
  const scene3dModP = visuals0Quality() !== 'off'
    ? import('../player/scene3d.js').catch(() => null)
    : Promise.resolve(null);
  // Laboratorio «Clase con vídeo de YouTube» (beta, js/player/youtube.js): SOLO con localStorage
  // 'ritmup.lab.youtube' === 'on'. Sin el interruptor no se carga nada de esto y el reproductor es el de siempre.
  const labYt = (() => {
    try { return globalThis.localStorage?.getItem('ritmup.lab.youtube') === 'on'; } catch { return false; }
  })();
  let ytMod = null;
  if (labYt) {
    import('../player/youtube.js').then((m) => {
      ytMod = m;
      if (disposed) return;
      try { m.ensureYtCss(); } catch { /* sin estilos: el laboratorio no se ofrece */ }
      const slot = root?.querySelector?.('[data-slot="yt"]');
      if (slot && !engine) slot.outerHTML = readyYtHtml();
    }).catch(() => {});
  }
  // Motion graphics del HUD (js/player/motion.js): opcional; sin el módulo el HUD funciona igual
  let motionMod = null;
  let motion = null;
  import('../player/motion.js').then((m) => {
    motionMod = m;
    // Al restaurar (#/play/resume) el HUD puede montarse antes de que llegue el módulo: se engancha ahora
    try {
      if (!motion && !disposed && liveMounted() && workout) {
        motion = m.createMotion?.(root, refs, { captions: visuals.captions !== false, isTest: !!workout.isTest, onLayout: () => scheduleHudRects() }) || null;
      }
    } catch { motion = null; }
  }).catch(() => {});
  /** Llama a motion[fn] aislado; devuelve su resultado (undefined si no hay módulo o si falla). */
  const mo = (fn, ...args) => {
    try { return motion?.[fn]?.(...args); } catch { return undefined; }
  };
  const libP = musicModsP
    .then((m) => (m?.libMod?.loadLibrary ? m.libMod.loadLibrary(getState().music || {}) : []))
    .then((list) => (Array.isArray(list) ? list.filter((t) => t && t.id) : []))
    .catch(() => []);

  const later = (fn, ms) => {
    const id = setTimeout(() => { timers.delete(id); if (!disposed) fn(); }, ms);
    timers.add(id);
    return id;
  };
  const cancel = (id) => {
    if (id == null) return;
    clearTimeout(id);
    timers.delete(id);
  };
  const listen = (target, type, fn, opts) => {
    target.addEventListener(type, fn, opts);
    disposers.push(() => target.removeEventListener(type, fn, opts));
  };

  /* ───────── Estado del reproductor (declarado antes de cualquier return) ───────── */
  const state = getState();
  let workout = null;
  let snap = null;
  let planDate = DATE_RE.test(query?.date || '') ? query.date : null;
  let engine = null;
  // Briefing del coach en la Preparación (ver initBrief): aquí arriba, antes del primer renderReady() (no después del
  // return de mount: con `let` ahí, la Preparación lanzaba ReferenceError)
  const BRIEF_KEY = 'ritmup.briefing';
  let brief = null;            // null | { loading: true, data } | { note }
  let briefAsked = false;
  let coach = null;
  let root = null;
  let refs = {};
  // Lo que ha movido el modo pulso en esta clase, por zona (se guarda como hrCoachAdj: no cuenta como ajuste tuyo)
  const hrCoachAdj = {};
  // Tus cambios de velocidad a mano en esta clase: cuándo fue el último y cuántos llevas (ver doAdjust y dynTick)
  const manualAdj = { at: 0, n: 0 };
  // Lo que manda el Apple Watch mientras corres (js/training/watch-speed.js). Desde el 15 nov solo se enseña y se
  // guarda la CADENCIA (y la zancada, con la velocidad de la clase): la velocidad que calcula el reloj no es fiable y
  // ya no se enseña, no avisa y no se aprende. Se crea al cargar la clase (más abajo).
  let speedTrack = null;
  const speedSim = DEBUG_SPEED ? createSpeedSim({ offset: DEBUG_SPEED.offset, still: DEBUG_SPEED.still }) : null;
  let vamView = null;         // test VAM: { st, pct } para el bloque de pulso
  let raceView = null;         // guía de carrera: { pred, hrMax } mientras corres el tramo de carrera (pulso previsto en meta)
  let vamDayHigh = false;
  // «¿Cómo vas?» (js/training/checkin.js): preguntas hechas en esta clase ({ t, seg, zone, a?, bpm? }) y la abierta
  const checkLog = [];
  let checkOpen = null;
  // AMRAP (js/training/amrap.js): avisos ya dados en esta clase y el resultado del último bloque en pantalla
  const amrapUi = { go: new Set(), pre: '', beep: '', appSaid: false, adjN: 0, result: null, resultUntil: 0, peak: 0, reads: 0, lastAt: 0, alarmRound: false, alarmCut: 0, adjRound: 0, prevPeak: null, workAt: 0, say: null, raw: [] };
  const cache = {};
  let muted = false;
  let locked = false;
  let finishedHandled = false;
  let discarded = false;
  let lastCoachPos = null;
  let suppressCoach = false;
  let quietPause = false;
  let needsCountdown = false;
  let countingDown = false;
  let lastUiTick = 0;
  let adjustTimer = null;
  let snapTimer = null;
  let unbindMedia = () => {};
  /** Diagnóstico: quién pausa o reanuda la clase (lo enseña el panel de la música). */
  const notePause = (src, st) => {
    try {
      const log = (globalThis.__brPauses = globalThis.__brPauses || []);
      log.push(`${src} ${st?.status || '-'} ${Math.round(Number(st?.totalElapsed) || 0)} s`);
      if (log.length > 6) log.shift();
    } catch { /* nada */ }
  };
  let wakeWarned = false;
  let artwork = null;
  let leaving = false;
  let confirmOpen = false;    // «¿Terminar ya?» abierto (⏭ en el último tramo)
  let strip = null;           // { clip, cur, total } del mini perfil del lower third
  let stripSeq = 0;
  // Controles: ocultos mientras corres, un toque los muestra CTL_MS; siempre visibles en pausa
  let ctlUntil = 0;
  let ctlT = null;
  // Bugs de retransmisión
  const bugQ = [];
  let bugBusy = false;
  let bugCur = null;          // { kind, end } el bug en pantalla (un bug nuevo del mismo tipo lo despide ya)
  let blockLabel = (b) => b;  // «Pirámide 1» → «Pirámide» si es el único bloque con ese nombre
  // Sesión de audio y almacenamiento
  const myGen = ++sessionGen;
  let sessionHoldUntil = 0;   // performance.now() hasta el que se mantiene 'playback' tras terminar
  let sessionCheckAt = 0;
  let storageBadAt = -1e9;    // último fallo al guardar la instantánea (reintento espaciado)
  let tvHintPending = false;  // aviso del modo TV: se enseña cuando los controles se recogen
  let preT = null;            // la escena creada en la preparación se para tras calentar sus shaders
  let tickErr = false;        // primer fallo del tick ya registrado en consola
  // Para el resumen y el pulso del Watch: tramos saltados [[desde, hasta]] y línea de tiempo
  // [[wallMs, classSec, corriendo 1|0], …] (inicio, pausas, reanudaciones, saltos, restauración y final)
  const skips = [];
  const timeline = [];
  let ghostSide = 0;          // -1 detrás · 0 desconocido · +1 delante (histéresis ±5 m) → bug RÉCORD
  let lastRecordBug = -1e9;
  let ghostBeaten = false;    // ya has superado la distancia de tu mejor marca (aviso único al reloj)
  // App nativa (iPhone + Apple Watch, js/integrations/native-bridge.js): en Safari, un adaptador vacío
  let nb = attachPlayer(null);
  let autoStarted = false;    // ?autostart=1 (orden «Empezar» del reloj): solo una vez
  // Música DJ
  let music = null;           // motor (js/audio/music.js)
  let musicUnlocked = false;
  let musicPlan = null;
  let musicPrepP = null;
  let musicStarted = false;
  let musicPending = false;   // arrancar en cuanto el plan esté listo
  let musicOn = musicPrefs0.enabled !== false;
  let musicFailed = false;    // sin módulos, sin pistas o sin plan: se entrena sin música
  let lastMusicPos = null;
  let lastKeepAlive = 0;
  let npKey = '';
  let npT = null;
  let beatRaf = 0;
  let lastPulse = -1;
  const musicTracks = [];     // ids que han sonado (→ session.music.tracks)
  let npBpm = 0;              // BPM efectivo de lo que suena (setBeat de la escena)
  // Hoja «Sonido» (mantener ♪): volumen de la música y de la voz del coach sin salir de la clase
  let snd = null;             // { el, close } abierta
  let sndPend = null;         // { music?, voice? } aplicado pero aún sin guardar en Perfil
  let sndSaveT = null;
  let sndIdleT = null;
  let sndHeldAt = -1e9;       // la pulsación larga acaba de abrirla: el clic al soltar no apaga la música
  let sndHintOff = null;      // retira el aviso «Mantén pulsado ♪…» si la abres mientras se ve
  // Escena 3D
  const visuals = { ...VISUAL_DEFAULTS, ...(state.visuals || {}) };
  let sessionTheme = null;    // escenario elegido en Preparación SOLO para esta clase ('auto' o un id; null = el de Perfil)
  // diagnóstico (?debug=music&escena=nieve): fuerza un escenario, también los especiales (Navidad, Carrera), para medirlo
  {
    const q = globalThis.location?.search || '';
    const m = /[?&]debug=music(?:&|$)/.test(q) && /[?&]escena=([a-z]+)/.exec(q);
    if (m) sessionTheme = m[1];
  }
  // ?mundo=<id>: el mundo elegido en Preparación al volver de una ruta (rrReopen)
  if (!sessionTheme && (SCENE_IDS.includes(String(query?.mundo || '')) || query?.mundo === AUTO_THEME)) sessionTheme = String(query.mundo);
  let sceneThemeId = null;    // escenario con el que se creó (o al que se cambió) la escena
  let scene = null;           // controlador de createScene3D (null = fondo 2D)
  let head = null;            // seguimiento de cabeza (js/player/headtrack.js), solo con Ajustes › «Sigue tu cabeza»
  let headWarned = false;
  let sceneP = null;          // creación en curso
  let sceneCanvas = null;
  let sceneOn = false;        // primer fotograma pintado y lienzo visible
  let sceneAttached = false;  // la escena ya está en el HUD en marcha (setupScene hecho)
  let sceneDead = false;      // falló: no se reintenta en esta sesión
  let sceneRaf = 0;
  let sceneFeed = null;       // { s, at } último estado del motor enviado (para interpolar en cada fotograma)
  let sceneLite = false;
  let sceneInfoAt = 0;
  let lastAnalyser;           // undefined = aún no enviado
  let analyserAt = 0;
  const cdFired = new Set();  // cuentas atrás 3-2-1 ya enviadas ("segIndex:n")
  let dropTimes = [];         // instantes (s de clase) en que la música cae en un drop al empezar un tramo
  let dropIdx = -1;
  let lastPred = -1;
  let hudRO = null;
  let hudRaf = 0;
  let ghost = null;           // { trace, label, km, times, cum } mejor marca en esta clase (§14.1-1)
  let tvOn = visuals.tvMode === true;
  // Modo retransmisión (beta, Perfil › Laboratorio): marcador de televisión arriba y Estadio de noche (un solo interruptor)
  const bcast = bcastOn();
  // Mundo box (beta, Perfil › Laboratorio): las clases con AMRAP van en el box de CrossFit con su marcador (hud-box.js)
  const boxLab = boxLabOn();
  let boxHud = null;          // { update, destroy } del marcador del box, mientras la clase va en ese mundo
  let luciaHud = false;       // mundo Lucía: la coach corre en el centro de la pantalla y la clase lleva su marcador compacto
  let luciaMk = null;         // { update, destroy } del marcador de Lucía (hud-lucia.js)
  let boxRes = null;          // resultado del último bloque AMRAP (dato del motor + récord) para el marcador y la pizarra
  // Guía de respiración (js/training/breath.js): el patrón del tramo en pasos, con voz al cambiar y un punto que late
  const breathOn = breathGuideOn();
  let breathSt = null;        // lo ya dicho con voz (breathSpoken)
  let breathMine = breathMineLoad();   // tu ritmo medido con cuatro toques: { easy, run, fast } en pasos por respiración
  let breathCur = null;       // { p, goal, at }: el patrón de ahora, camino del que toca
  let breathAnims = [];       // animaciones del punto (Web Animations), para pararlas al cambiar de ritmo
  let tvHintT = null;
  let finale = false;         // plano final en curso
  let vpTimer = null;
  let testEndAt = -1e9;       // «No puedo más»: el salto a la calma no celebra la MITAD
  let tint = 0;               // capa activa del tinte 2D (fundido cruzado entre dos capas)
  // Laboratorio YouTube (todo inerte con ytBg = 'world', el valor por defecto)
  let ytBg = 'world';         // fondo elegido en Preparación SOLO para esta clase: 'world' | 'youtube'
  let ytPick = null;          // vídeo o lista elegido (parseYouTubeUrl + title)
  let ytDraft = '';           // lo escrito en el campo
  let ytErr = '';
  let ytLive = false;         // la clase va con el vídeo (desde Empezar hasta que el vídeo falle)
  let ytSession = false;      // la clase empezó con el vídeo: sesión de audio 'playback' (también en «Mi música»)
  let yt = null;              // controlador de createYouTubeBackground
  // «Ruta real» (js/training/route-class.js): con la app del iPhone que lo entiende (cap 'realroute.class'), el mapa
  // satélite 3D va DETRÁS de la página, que se pone transparente; aquí no se crea el mundo 3D y rrTick le dice al
  // iPhone por qué km de la ruta vas. Sin ese iPhone (o en Safari) la clase va con su mundo 3D de siempre.
  let rrShown = false;
  let rrLastAt = 0;
  let rrLegalSent = -1;       // último legalBottom mandado al iPhone (pt desde abajo)
  const treadmill = state.treadmill || {};
  const weightKg = Number(state.profile?.weightKg) || 78;
  const mqLand = typeof matchMedia === 'function' ? matchMedia('(orientation: landscape)') : null;
  const callbacks = {
    onTick: (s) => onTick(s),
    onSegment: (s, info) => onSegment(s, info),
    onEvent: (type, data) => onEvent(type, data),
    treadmill,
    weightKg,
  };

  /* ───────── Carga de la clase ───────── */
  let rawId = String(params.id || '');
  try { rawId = decodeURIComponent(rawId); } catch { /* id tal cual */ }

  if (rawId === 'resume') {
    snap = loadActiveSession();
    if (!snap || !snap.workoutId) {
      renderError('No hay ningún entrenamiento a medias', 'Parece que ya lo terminaste o lo descartaste. ¡Vamos a por el de hoy!');
      return cleanup;
    }
    try { workout = workoutFromId(snap.workoutId, state); } catch { workout = null; }
    planDate = DATE_RE.test(snap.planDate || '') ? snap.planDate : null;
    if (!workout) {
      saveActiveSession(null);
      renderError('No pudimos recuperar la sesión', 'La clase guardada ya no existe. Empieza una nueva desde Hoy.');
      return cleanup;
    }
  } else {
    try { workout = workoutFromId(rawId, state); } catch { workout = null; }
    if (!workout || !Array.isArray(workout.segments) || !workout.segments.length) {
      renderError('No encontramos esta clase', 'Puede que el enlace esté incompleto. Elige otra en la biblioteca.');
      return cleanup;
    }
    // Mundo ruta (js/training/route-class.js): la clase por una ruta del iPhone, elegida en Preparación (?ruta=<id>,
    // ?ruta=0 para quitarla) o puesta para este día en el plan (plan.routeDays). Solo con el iPhone que pinta el mapa.
    try {
      const qr = String(query?.ruta || '');
      const rid = qr === '0' ? '' : qr || (planDate ? String(state.plan?.routeDays?.[planDate] || '') : '');
      if (rid && rrCapable() && worldEligible(workout)) {
        const route = loadRoute(rid);
        const w2 = route ? applyRouteWorld(workout, route, { treadmill: state.treadmill }) : null;
        if (w2) workout = w2;
      }
    } catch { /* la clase de siempre */ }
  }

  /* ── A tu pulso (js/training/hr-control.js): con el modelo de tus clases con pulso (cuánto te sube cada km/h, cuánto
     tarda en subir y bajar y cuánto te carga lo que llevas), los tramos largos de trabajo de una clase nueva se ajustan
     para caer en su zona; en directo, el mismo modelo decide la velocidad de cada tramo antes de que llegue. ── */
  let dynModel = null;
  let dynChanges = [];
  let dynLoad = []; // los tramos que hoy van más suaves solo porque llegas cargado (semáforo de Salud)
  if (!workout.isTest) {
    try {
      dynModel = dynModelFrom(state.history, (h) => workoutFromId(h.workoutId, { ...state, levels: h.levelsAtStart || state.levels }, { gen: Number(h.gen) || 1 })?.segments, { profile: state.profile });
    } catch { dynModel = null; }
  }
  // Test VAM: el modelo solo sirve para detectar en el calentamiento si hoy tu pulso va alto; nunca toca una velocidad
  let vamModel = null;
  if (workout.isTest) {
    try {
      vamModel = dynModelFrom(state.history, (h) => workoutFromId(h.workoutId, { ...state, levels: h.levelsAtStart || state.levels }, { gen: Number(h.gen) || 1 })?.segments);
    } catch { vamModel = null; }
  }
  if (dynModel && !dynModel.starter && !snap && !workout.race) {
    try {
      const lims = { minSpeed: state.treadmill?.minSpeed ?? 1, maxSpeed: state.treadmill?.maxSpeed ?? 20 };
      const res = calibrateClass(dynModel, dynModel.aTypical, workout.segments, (x) => segHrTarget(x), lims);
      if (cache.dayLevel === 'amber' || cache.dayLevel === 'red') {
        const fresh = calibrateClass(dynModel, dynModel.aTypical, workout.segments, (x) => segHrTarget(x, { rested: true }), lims);
        dynLoad = loadCuts(workout.segments, res.segments, fresh.segments);
      }
      if (res.changes.length) {
        // (distancia y velocidad máxima, las de la clase ya ajustada: Preparación enseñaba las de antes)
        const km = (list) => list.reduce((x, g) => x + (Number(g.speed) || 0) * (Number(g.sec) || 0) / 3600, 0);
        workout = {
          ...workout,
          segments: res.segments,
          maxSpeed: Math.max(...res.segments.map((g) => Number(g.speed) || 0)),
          estDistanceKm: (Number(workout.estDistanceKm) || 0) + km(res.segments) - km(workout.segments),
        };
        dynChanges = res.changes;
      }
    } catch { dynChanges = []; dynLoad = []; }
  }

  // Ayuda para respirar (js/player/respira.js + scene3d/themes/respira.js): una pantalla con Lucía en 3D que se abre y se
  // cierra con un toque sobre el mundo de la clase, el que sea. Necesita la escena 3D: ni con YouTube ni en «Ruta real».
  // También se elige como un mundo más (Nacho, 20 dic: «como una pantalla más, no buscarla en la ayuda»): respiraWorld.
  const respiraFits = !workout.realroute && !workout.isTest;
  const respiraOn = breathOn && respiraFits;
  let respiraWorld = false;   // esta clase va entera en la pantalla de respirar (se sabe al empezar)
  // «Nave con Lucía» lleva esos mismos datos, en limpio, y la guía de respirar en un círculo pequeño (Nacho, 1 ene: «el de la pantalla de respiración, más minimalista»)
  const NAVE = 'nave-lucia';
  let respiraMini = false;
  let respira = null;         // { update, show, layout, destroy } de la capa de datos (guarda tu pulso aunque esté cerrada)
  let respiraOpen = false;
  let respiraBusy = false;

  /* ── Carrera en la cinta (workout.race, js/training/race.js): los km cuentan desde la SALIDA, no desde el
     calentamiento; avisos de salida, mitad, último km y meta con el tiempo de carrera. ── */
  const race = workout.race && Number(workout.race.km) > 0 ? workout.race : null;
  const raceIdx = race ? workout.segments.findIndex((x) => x.race) : -1;
  const raceRun = race ? {
    startKm: null, startT: null, nextKm: 1, half: false, last: false, done: false, said: false,
    v: 0, markAt: 0, guide: null, guideSaid: false,
  } : null;
  // Tiempo real de carrera para el reloj de los arcos y de la meta del escenario (carrera.js lo lee de aquí): si subes
  // o bajas la velocidad, la carrera dura lo que tardes de verdad en hacer la distancia, no lo que decía el plan.
  if (race) race.realSec = null;
  let raceResult = null;
  const planKmBefore = (i) => workout.segments.slice(0, i).reduce((a, x) => a + (x.speed * x.sec) / 3600, 0);
  // Sin corrección de velocidad (state.watchCal se queda guardado sin usar): solo interesa la cadencia.
  try {
    speedTrack = createSpeedTracker({ restore: snap?.watchSpeed });
  } catch { speedTrack = createSpeedTracker(); }
  // Reloj: estado de la clase en directo, sus órdenes (cmd) y su pulso. Inerte fuera de la app nativa.
  nb = attachPlayer({
    workout,
    planDate,
    getState,
    getEngine: () => engine,
    extras: () => ({
      muted, musicOn, appMusic, countingDown, finale, finished: finishedHandled,
      np: musicStarted ? mcall('nowPlaying') : null, vol: sndPend?.music, sub: refs.sub?.textContent || '',
      ghost, ghostSide, canSkip: typeof music?.skipTrack === 'function',
      // ¿Sonó ya el audio en esta página? Con el iPhone bloqueado solo se reanuda así (tras una recarga, no arrancaría)
      audioLive: !!audioMod?.isUnlocked?.(),
      // (Hasta el 15 nov aquí iba `speedFactor`, la corrección reloj → cinta para la pantalla Ritmo del reloj. Ya no
      // se manda: la velocidad del reloj no se corrige ni se enseña.)
    }),
    commands: {
      start: () => onStartTap(),
      toggle: () => { notePause('reloj', engine?.getState()); onToggle(); },
      skip: (dir) => doSkip(dir, true),
      endTest: () => doEndTest(),
      finish: () => { engine?.finish(); },
      discard: () => discard(),
      voice: () => toggleMute(null),
      nextSong: () => mcall('skipTrack'),
      adjust: (dir) => doAdjust(dir),
      // Corona del reloj: solo para esta clase (no se guarda) y nunca por debajo del 15 % (un roce de la muñeca
      // dejaba la música muda para siempre; para quitarla está «Música» en el iPhone).
      volume: (v) => { mcall('setVolume', Math.max(0.15, clamp(Number(v) || 0, 0, 1))); },
    },
    onHr: () => { if (liveMounted()) renderHr(); },
    onSpeed: (smp) => { if (!speedSim) onWatchSpeed(smp); },
  });
  disposers.push(() => nb.detach());
  let healthListening = false;
  // audio-engine.js no consigue despertar el audio (3 intentos): que se sepa, y el siguiente toque lo reintenta
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    listen(window, 'br:audio-stuck', () => {
      if (!disposed && engine) notify('Sin sonido: toca la pantalla para recuperarlo', { icon: 'speaker', duration: 6000 });
    });
  }

  if (snap) {
    if (Array.isArray(snap.musicTracks)) musicTracks.push(...snap.musicTracks.filter((x) => typeof x === 'string'));
    if (Array.isArray(snap.skips)) skips.push(...snap.skips.filter((g) => Array.isArray(g) && g.length >= 2));
    if (Array.isArray(snap.timeline)) timeline.push(...snap.timeline.filter((e) => Array.isArray(e) && e.length >= 2));
    if (typeof snap.sceneTheme === 'string') sessionTheme = snap.sceneTheme;
    engine = restoreEngine(snap, workout, callbacks);
    nb.restore(snap.hrLive);
    const st = engine.getState();
    // Desde la última instantánea hasta que se reanude, nada corre (el pulso de ese hueco no cuenta)
    if (st.status !== 'finished') mark(false, st.totalElapsed, Number(snap.savedAt) || Date.now());
    if (st.status === 'finished') {
      // Terminada pero sin guardar (cierre justo al final): la guardamos ahora
      renderLive();
      onFinished(st);
      return cleanup;
    }
    needsCountdown = true;
    renderLive();
    applySegment(st, { reason: 'restore', silent: true });
    update(st);
    nb.resumed(st);
    notify('Retomamos donde lo dejaste · pulsa ▶ cuando estés listo', { icon: 'refresh', duration: 3600 });
    // «Empezar» desde el reloj con la clase a medias: se reanuda sola (con su cuenta 3-2-1)
    if (query?.autostart === '1' && isNative() && !autoStarted) {
      autoStarted = true;
      dropAutostart();
      later(() => { if (canAutostart()) onToggle(); }, 600);
    }
  } else {
    renderReady();
  }

  listen(document, 'visibilitychange', onVisibility);
  listen(window, 'pagehide', () => persist(true));
  if (mqLand) listen(mqLand, 'change', onViewport);
  listen(window, 'resize', onViewport);
  listen(window, 'orientationchange', onViewport);
  // Si los módulos de música llegan tarde (tras el gesto), se intenta igualmente (iOS puede negarlo: sin música)
  Promise.all([musicModsP, modsReady]).then(([m]) => {
    if (appMusic && typeof m?.engineMod?.createMusicEngine !== 'function') {
      musicFailed = true;
      if (!disposed && !musicStarted) refreshNowPlaying();
      return;
    }
    if (disposed || !engine || music || !musicOn) return;
    if (engine.getState().status !== 'finished') initMusic(false);
  });

  return cleanup;

  /* ═════════════════ Render: error ═════════════════ */
  function renderError(title, text) {
    el.innerHTML = `
      <div class="pl pl--error">
        <div class="pl-bg" aria-hidden="true"></div>
        <div class="pl-error fade-in">
          <div class="pl-error__icon">${icon('info', 44)}</div>
          <h1 class="pl-error__title">${esc(title)}</h1>
          <p class="pl-error__text">${esc(text)}</p>
          <button class="btn btn--primary btn--lg btn--block" data-href="#/today">Volver a Hoy</button>
          <button class="btn btn--ghost btn--block" data-href="#/library">Ver clases</button>
        </div>
      </div>`;
  }

  /* ═════════════════ Render: preparación ═════════════════ */
  /* ───────── Briefing del coach (IA del iPhone) en la Preparación ─────────
     Dos frases sobre la clase de hoy según cómo llegas (Salud) y tus últimas sesiones. Solo en la app nativa con
     Apple Intelligence; se guarda el del día (misma clase y mismo semáforo). Al pulsar Empezar el iPhone corta lo que
     se esté generando (la IA nunca durante la clase) y la tarjeta simplemente no llega: nada toca el audio. */
  function initBrief(st) {
    if (brief || workout?.isTest) return;
    let data = null;
    try { data = briefingInput(st, workout, { today: todayKey(), metrics: cachedHealthMetrics() }); } catch { data = null; }
    if (!data) return;
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(BRIEF_KEY) || 'null'); } catch { saved = null; }
    if (saved?.key === data.key && saved.note?.body) brief = { note: saved.note };
    else if (aiTaskAvailable('classBriefing')) brief = { loading: true, data };
  }
  function briefHtml() {
    if (!brief) return '<div data-slot="brief" hidden></div>';
    const eyebrow = `<div class="pl-brief__eyebrow"><span class="pl-brief__mark" aria-hidden="true">${icon('sparkles', 13)}</span>Tu coach<span class="pl-brief__src">IA en tu iPhone</span></div>`;
    if (brief.note) {
      return `<section class="pl-brief" data-slot="brief" style="--i:3">${eyebrow}
        ${brief.note.headline ? `<p class="pl-brief__head">${esc(brief.note.headline)}</p>` : ''}
        <p class="pl-brief__body">${esc(brief.note.body)}</p>
      </section>`;
    }
    return `<section class="pl-brief is-loading" data-slot="brief" style="--i:3" aria-busy="true">${eyebrow}
        <p class="pl-brief__wait"><span class="sm-coach__bar" aria-hidden="true"><i></i></span>Preparando tu clase…</p>
      </section>`;
  }
  function paintBrief() {
    const slot = root?.querySelector?.('[data-slot="brief"]');
    if (slot && !engine && !disposed) slot.outerHTML = briefHtml();
  }
  async function askBrief() {
    if (briefAsked || !brief?.loading) return;
    briefAsked = true;
    const { data } = brief;
    // El modelo pequeño del iPhone a veces se olvida de la cifra o se va por las ramas: hasta 3 intentos (2-3 s cada
    // uno, mientras se lee la Preparación); si ninguno vale, la tarjeta se va sin decir nada
    let note = null;
    for (let i = 0; i < 3 && !note; i++) {
      let out = null;
      try { out = await aiRequest('classBriefing', data.input); } catch { out = null; }
      if (disposed || engine) return;
      if (!out) break; // sin IA, clase empezada o tiempo agotado: no se insiste
      const n = { headline: String(out.headline || '').slice(0, 70), body: String(out.body || '').slice(0, 280) };
      // Titular que solo repite el principio del texto: fuera el titular (queda el texto)
      const h = n.headline.trim().toLowerCase().replace(/[.!¡¿?]+/g, '');
      if (h && n.body.trim().toLowerCase().replace(/[.!¡¿?]+/g, '').startsWith(h)) n.headline = '';
      if (n.body && briefingTextOk(`${n.headline} ${n.body}`, data.allowed, numbersAreGrounded)) note = n;
    }
    if (!note) {
      brief = null;
      paintBrief();
      return;
    }
    try { localStorage.setItem(BRIEF_KEY, JSON.stringify({ key: data.key, note, at: Date.now() })); } catch { /* sin almacenamiento */ }
    brief = { note };
    paintBrief();
  }

  function renderReady() {
    const st = getState();
    initBrief(st);
    const segs = workout.segments;
    const first = segs[0];
    const firstSpeed = fmt.speed(first?.speed || 0);
    const cat = workout.category || 'intervals';
    const minutes = workout.minutes || Math.round((workout.totalSec || 0) / 60);
    const lead = Number(st.treadmill?.announceLead) || 10;
    // App nativa con el reloj instalado: el entreno del Watch lo abre la propia app al empezar
    const watchAuto = nb.watchManaged();
    const checks = [
      { ic: 'gauge', html: `Sube a la cinta y ponla a <b class="num">${firstSpeed}&nbsp;km/h</b>` },
      watchAuto
        ? { ic: 'watch', html: 'El reloj se abre solo al empezar y te manda el pulso en directo' }
        : isNative()
          ? { ic: 'watch', html: 'RITMUP en tu Apple Watch se conecta solo y manda tu pulso en directo' }
          : st.integrations?.watchReminder !== false
            ? { ic: 'watch', html: 'Inicia <b>Cinta de correr</b> en tu Apple Watch' } : null,
      // Con «Mi música» la sesión de audio debe mezclarse con Spotify (Ambient en iOS): la voz obedece al modo
      // silencio, también en la app nativa (WebKit lleva la sesión de la página; la app no la toca)
      appMusic
        ? { ic: 'speaker', html: `Sube el volumen: te aviso <b>${lead} s</b> antes de cada cambio` }
        : { ic: 'speaker', html: `Sube el volumen y <b>quita el modo silencio</b>: con tu música, la voz del coach lo respeta` },
      workout.isTest
        ? { ic: 'target', html: 'Aguanta cada escalón y pulsa <b>No puedo más</b> cuando llegues al límite' } : null,
      workout.isTest
        ? { ic: 'heart', html: 'Para si notas <b>dolor en el pecho, mareo o palpitaciones</b>, marque lo que marque el pulso' } : null,
      workout.isTest && vamPreCheck(st.history, todayKey()).hardYesterday
        ? { ic: 'info', html: 'Ayer entrenaste fuerte: <b>hoy el test puede salir peor</b>. Mejor si llegas descansado' } : null,
    ].filter(Boolean);

    el.innerHTML = `
      <div class="pl pl--ready" style="--zc:${zoneColor(first?.zone)}">
        <div class="pl-bg" aria-hidden="true"></div>
        <div class="pl-world" data-pre-world aria-hidden="true"></div>
        <header class="pl-top">
          <button class="pl-iconbtn" data-act="close" aria-label="Cerrar">${icon('close', 17)}</button>
          <div class="pl-top__center"><div class="pl-top__title">Preparación</div></div>
          <span class="pl-top__spacer"></span>
        </header>
        <div class="pl-ready">
          <div class="pl-ready__body">
            <div class="pl-ready__col pl-ready__col--a stagger">
            <header class="pl-ready__head" style="--i:0">
              <div class="pl-ready__eyebrow">${esc(CAT_NAMES[cat] || 'Entrenamiento')}${workout.isTest ? '' : ` · ${minutes} min`}</div>
              <h1 class="pl-ready__title">${esc(workout.title || 'Entrenamiento')}</h1>
              ${workout.subtitle ? `<p class="pl-ready__sub">${esc(workout.subtitle)}</p>` : ''}
              ${dynNoteHtml()}
            </header>
            <div class="pl-ready__chart" style="--i:1">
              ${profileChart(segs, { height: 150, showLevels: true, levels: st.levels })}
            </div>
            </div>
            <div class="pl-ready__col pl-ready__col--b stagger">
            <div class="pl-ready__stats" style="--i:2">
              ${workout.isTest
    ? readyStat('Duración máx.', String(Math.round((workout.maxSec || workout.totalSec || 0) / 60)), 'min')
    : readyStat('Duración', String(minutes), 'min')}
              ${readyStat('Distancia', fmt.dec1(workout.estDistanceKm || 0), 'km')}
              ${readyStat('Kcal', fmt.int(workout.estKcal || 0), '')}
              ${readyStat('Vel. máx.', fmt.speed(workout.maxSpeed || 0), 'km/h')}
            </div>
            ${briefHtml()}
            ${labYt ? readyYtHtml() : ''}
            ${ytBg === 'youtube' ? '<div data-slot="scene" hidden></div>' : readySceneHtml()}
            <section class="pl-ready__group" style="--i:3">
              <h2 class="list-header">Antes de empezar</h2>
              <ul class="pl-check">
                ${checks.map((c) => `
                  <li><button class="pl-check__item" data-act="check" aria-pressed="false">
                    <span class="pl-check__ic">${icon(c.ic, 22)}</span>
                    <span class="pl-check__txt">${c.html}</span>
                    <span class="pl-check__box">${icon('check', 14)}</span>
                  </button></li>`).join('')}
              </ul>
            </section>
            <section class="pl-ready__group" style="--i:4">
              <h2 class="list-header">Sonido</h2>
              ${readyMusicHtml()}
            </section>
            ${readyHealthHtml()}
            </div>
          </div>
          <div class="pl-ready__cta">
            <button class="btn btn--primary btn--lg btn--block pl-start" data-act="start">
              ${icon('play', 20)}<span>Empezar</span>
            </button>
          </div>
        </div>
      </div>`;

    root = el.querySelector('.pl');
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const act = b.dataset.act;
      if (act === 'close') { haptic('light'); back('#/today'); }
      else if (act === 'check') {
        const on = b.getAttribute('aria-pressed') !== 'true';
        b.setAttribute('aria-pressed', String(on));
        haptic(on ? 'selection' : 'light');
      } else if (act === 'start') onStartTap();
      else if (act === 'health') {
        // La hoja de Salud si aún sale; si ya se dijo que no, el iPhone abre Ajustes (lo decide la app nativa)
        haptic('medium');
        if (!nativePost('health.authorize', {})) toast('No se ha podido abrir el permiso de Salud', { kind: 'error' });
      } else if (act === 'route') {
        // Mundo ruta: la Preparación se vuelve a montar con la clase por esa ruta (mismo tramo a tramo, con su desnivel)
        const id = b.dataset.route;
        if (!id || b.getAttribute('aria-checked') === 'true') return;
        haptic('selection');
        rrReopen({ ruta: id });
      } else if (act === 'scene' && workout.realroute?.world) {
        // de una ruta a un mundo 3D: la clase de siempre, ya con ese mundo elegido
        const id = b.dataset.scene;
        if (!id) return;
        haptic('selection');
        rrReopen({ ruta: '0', mundo: id });
      } else if (act === 'scene') {
        const id = b.dataset.scene;
        if (!id || b.getAttribute('aria-checked') === 'true') return;
        sessionTheme = id;
        haptic('selection');
        const slot = root.querySelector('[data-slot="scene"]');
        if (slot) slot.outerHTML = readySceneHtml();
        applySceneTheme();
      } else if (act === 'music-ready') {
        // Solo para este entreno (Perfil → Música guarda la preferencia): nunca se apaga «para siempre» sin avisar
        musicOn = !musicOn;
        haptic('selection');
        b.outerHTML = readyMusicHtml();
      } else if (labYt && act.startsWith('yt-')) onYtReadyAct(act, b);
    });
    if (labYt) {
      // Campo del enlace de YouTube (solo existe con el laboratorio y «Vídeo de YouTube» elegido)
      const onYtInput = (e) => {
        const inp = e.target?.closest?.('[data-yt-input]');
        if (!inp) return;
        ytDraft = inp.value;
        if (e.type === 'input' && !ytMod?.parseYouTubeUrl?.(ytDraft)) { if (ytErr) { ytErr = ''; paintYtReady(); } return; }
        ytChoose(ytDraft, e.type !== 'input');
      };
      root.addEventListener('input', onYtInput);
      root.addEventListener('change', onYtInput);
    }
    // Borde de desplazamiento iOS (separador bajo «Preparación» en cuanto el contenido sube)
    const rbody = root.querySelector('.pl-ready__body');
    if (rbody) {
      const onScroll = () => root.classList.toggle('is-scrolled', rbody.scrollTop > 2);
      rbody.addEventListener('scroll', onScroll, { passive: true });
    }
    // La escena 3D (renderer, escenario, shaders) se crea YA, oculta, mientras lees la preparación: así el trabajo
    // pesado del hilo principal no cae en la cuenta 3-2-1 ni en los primeros segundos de carrera
    later(initScene, 450);
    if (brief?.loading) later(askBrief, 350);
    nb.ready();
    if (!healthListening && isNative()) {
      // El permiso de Salud cambia (hoja respondida, vuelta de Ajustes): se repinta solo ese aviso
      healthListening = true;
      listen(window, 'br:native-status', () => {
        const slot = root?.querySelector?.('[data-slot="health"]');
        if (slot && !engine && !disposed) slot.outerHTML = readyHealthHtml();
      });
    }
    // «Empezar» desde el reloj (app nativa): la clase arranca sola, una vez
    if (query?.autostart === '1' && isNative() && !autoStarted) {
      autoStarted = true;
      dropAutostart();
      later(() => { if (canAutostart()) onStartTap(); }, 600);
    }
  }

  /**
   * El autoarranque del reloj solo con la página a la vista: con el iPhone bloqueado (o BestRunning detrás) iOS no deja
   * arrancar el audio y la clase saldría muda. El puente ya rechaza «Empezar» así; esto cubre bloquearlo justo después.
   */
  function canAutostart() {
    return !disposed && document.visibilityState !== 'hidden';
  }

  /** Quita ?autostart=1 de la URL (una recarga no debe volver a arrancar la clase). */
  function dropAutostart() {
    try {
      const h = String(location.hash || '');
      const clean = h.replace(/([?&])autostart=1(&|$)/, (m, a, b) => (b ? a : '')).replace(/[?&]$/, '');
      if (clean !== h) history.replaceState(history.state, '', clean || '#/today');
    } catch { /* sin historial */ }
  }

  /** App nativa con el reloj: si falta el permiso de Salud, el pulso del reloj no llegará; aquí se dice y se arregla. */
  function readyHealthHtml() {
    const miss = nb.healthMissing?.();
    if (!miss) return '<div data-slot="health" hidden></div>';
    const small = miss === 'prompt'
      ? 'Toca para dar permiso: sin él, el reloj no lee tu pulso'
      : 'Toca para abrir Ajustes y luego: Apps › Salud › Acceso a datos y dispositivos › RITMUP › Activar todo';
    return `<div data-slot="health"><button type="button" class="mu-ready mu-ready--health" data-act="health" style="--i:7">
        <span class="mu-ready__ic">${icon('heart', 22)}</span>
        <span class="mu-ready__txt"><b>Permite el pulso en Salud</b><small>${esc(small)}</small></span>
        <span class="mu-ready__chev" aria-hidden="true">${icon('chevron-right', 14)}</span>
      </button></div>`;
  }

  /**
   * Escenario de esta clase: «Automático» (el mundo que toca por el tipo de clase) y los cuatro mundos, en miniatura.
   * Lo elegido aquí vale solo para esta clase; el predeterminado está en Perfil › Pantalla de entreno.
   */
  function readySceneHtml() {
    // (clase de «Ruta real» con el mapa del iPhone: no hay mundo que elegir; en un mundo ruta sí, para cambiarlo)
    const rw = workout.realroute?.world ? workout.realroute : null;
    if ((visuals.quality === 'off' && !rw) || (rrMapOn() && !rw)) return '<div data-slot="scene" hidden></div>';
    const pick = rw ? { id: '', auto: false, reason: '' } : themePick();
    const auto0 = resolveTheme(AUTO_THEME, workout);
    // (modo retransmisión: en «Auto» la clase irá en el Estadio de noche; la miniatura lo dice)
    // (mundo box: la clase con AMRAP irá en el box)
    // (Costa nuevo: en «Auto» la clase irá en la Costa)
    const auto = boxWanted() ? { ...auto0, id: 'box' } : bcast && auto0.id === 'vision' ? { ...auto0, id: 'estadio' }
      : costaLabOn() && auto0.id === 'vision' && !headWindowWanted() ? { ...auto0, id: 'costa' } : auto0;
    const name = (id) => SCENE_NAMES[id] || SPECIAL_SCENES[id] || id;
    const thumb = (id) => `<img src="./assets/scenes/${encodeURIComponent(id)}.jpg" width="240" height="428" alt="" decoding="async">`;
    const opt = (id, label, inner, on) => `<button type="button" class="pl-scn__opt${id === AUTO_THEME ? ' pl-scn__opt--auto' : ''}" role="radio" aria-checked="${on}" data-act="scene" data-scene="${id}">
        <span class="pl-scn__thumb">${inner}</span>
        <span class="pl-scn__name">${esc(label)}</span>
      </button>`;
    const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
    const other = auto.id !== pick.id ? ` Con Automático, hoy tocaría ${esc(name(auto.id))}.` : '';
    const note = rw
      ? `<b>${esc(rw.name)}</b> · el mapa avanza con lo que corres y acabas en su final.${treadmill.hasIncline ? ' Donde la calle sube, la coach te dice la inclinación.' : ' Activa «Mi cinta tiene inclinación» en Perfil para correr también sus cuestas.'}`
      : pick.auto
        ? `<b>${esc(name(pick.id))}</b> · ${esc(cap(pick.reason))}`
        : sessionTheme
          ? `<b>${esc(name(pick.id))}</b> solo en esta clase.${other}`
          : `<b>${esc(name(pick.id))}</b> · el de tu perfil.${other}`;
    return `<section class="pl-ready__group pl-scn" data-slot="scene" style="--i:3">
        <h2 class="list-header">Escenario</h2>
        <div class="pl-scn__row" role="radiogroup" aria-label="Escenario de esta clase">
          ${opt(AUTO_THEME, 'Auto', `${thumb(auto.id)}<span class="pl-scn__auto" aria-hidden="true">Auto</span>`, pick.auto)}
          ${SCENE_IDS.map((id) => opt(id, name(id), thumb(id), !pick.auto && pick.id === id)).join('')}
        </div>
        ${rrRoutesHtml(rw)}
        <p class="pl-scn__note" aria-live="polite">${note}</p>
      </section>`;
  }

  function readyMusicHtml() {
    if (!appMusic) {
      // En el iPhone: atajos para abrir Spotify o Música sin salir a buscarlas (la clase aún no ha empezado)
      const iphone = isNative() || /iPhone|iPod/.test(globalThis.navigator?.userAgent || '');
      return `<div class="mu-ready mu-ready--own" style="--i:6">
        <span class="mu-ready__ic">${icon('music', 22)}</span>
        <span class="mu-ready__txt"><b>Mi música</b><small>${iphone
    ? 'Tu música sigue sonando y el coach habla encima. Quita el modo silencio'
    : 'Pon tu Spotify o Apple Music: el coach hablará por encima'}</small></span>
      </div>${iphone ? `<div class="mu-apps" style="--i:6">
        <a class="btn btn--secondary btn--sm mu-apps__btn" href="spotify:" rel="noopener">${icon('external', 15)}<span>Abrir Spotify</span></a>
        <a class="btn btn--secondary btn--sm mu-apps__btn" href="music://" rel="noopener">${icon('external', 15)}<span>Abrir Música</span></a>
      </div>` : ''}`;
    }
    // Laboratorio YouTube: con el vídeo de fondo la DJ no suena en esta clase (vuelve sola si el vídeo falla)
    if (ytBg === 'youtube') {
      return `<div class="mu-ready" data-act="music-yt" style="--i:6">
        <span class="mu-ready__ic">${icon('music', 22)}</span>
        <span class="mu-ready__txt"><b>Música DJ RITMUP</b><small>En esta clase suena el vídeo. Si no se puede ver, vuelve la DJ</small></span>
      </div>`;
    }
    return `<button type="button" class="mu-ready${musicOn ? ' is-on' : ''}" data-act="music-ready" aria-pressed="${musicOn}" style="--i:6">
      <span class="mu-ready__ic">${icon('music', 22)}</span>
      <span class="mu-ready__txt"><b>Música DJ RITMUP</b><small>${musicOn ? 'Electrónica a tu ritmo, mezclada en cada cambio' : 'Apagada en este entreno · toca para activarla'}</small></span>
      <span class="mu-switch" aria-hidden="true"><span></span></span>
    </button>`;
  }

  /* ───────── Laboratorio YouTube · Preparación: «Fondo» (solo con labYt) ───────── */
  function readyYtHtml() {
    if (!labYt) return '';
    if (typeof ytMod?.readyHtml !== 'function') return '<div data-slot="yt" hidden></div>';
    try {
      return ytMod.readyHtml({
        bg: ytBg, pick: ytPick, draft: ytDraft, err: ytErr, recents: ytMod.loadRecent(), own: !appMusic,
      });
    } catch { return '<div data-slot="yt" hidden></div>'; }
  }

  function paintYtReady() {
    const slot = root?.querySelector?.('[data-slot="yt"]');
    if (slot && !engine) slot.outerHTML = readyYtHtml();
  }

  /** Lee un enlace pegado; showErr: avisar si no vale (al confirmar el campo, no a cada tecla). */
  function ytChoose(text, showErr = true) {
    const p = ytMod?.parseYouTubeUrl?.(text);
    if (!p) {
      if (!showErr || !String(text || '').trim()) return false;
      ytErr = 'Ese enlace no es de un vídeo ni de una lista de YouTube';
      haptic('warning');
      paintYtReady();
      return false;
    }
    const known = ytMod.loadRecent().find((r) => ytMod.ytKey(r) === ytMod.ytKey(p));
    ytPick = { ...p, title: known?.title || ytMod.defaultTitle(p) };
    ytDraft = '';
    ytErr = '';
    haptic('selection');
    paintYtReady();
    // el script de YouTube se pide ya (al empezar, el reproductor está listo antes del «¡Ya!»)
    try { ytMod.loadYouTubeApi().catch(() => {}); } catch { /* sin red */ }
    return true;
  }

  /** Fondo de esta clase: con YouTube no hay mundo 3D (ni GPU ni batería); al volver a «Mundo 3D», se crea de nuevo. */
  function setYtBg(v) {
    const next = v === 'youtube' ? 'youtube' : 'world';
    if (next === ytBg) return;
    ytBg = next;
    haptic('selection');
    paintYtReady();
    const slot = root?.querySelector?.('[data-slot="scene"]');
    if (slot) slot.outerHTML = ytBg === 'youtube' ? '<div data-slot="scene" hidden></div>' : readySceneHtml();
    if (appMusic) root?.querySelector('[data-act="music-ready"], [data-act="music-yt"]')?.replaceWith(htmlNode(readyMusicHtml()));
    if (ytBg === 'youtube') {
      cancel(preT);
      preT = null;
      // a medio crear, la propia creación la suelta al terminar (initScene); si ya existe, fuera ahora
      if (!sceneP) destroyScene();
    } else {
      later(initScene, 120);
    }
  }

  function onYtReadyAct(act, b) {
    if (act === 'yt-bg') setYtBg(b.dataset.value);
    else if (act === 'yt-clear') { ytPick = null; haptic('light'); paintYtReady(); }
    else if (act === 'yt-recent') {
      const r = ytMod?.loadRecent?.()[Number(b.dataset.i)];
      if (r) ytChoose(ytMod.watchUrl(r));
    } else if (act === 'yt-paste') {
      const inp = () => root?.querySelector('[data-yt-input]');
      const rd = globalThis.navigator?.clipboard?.readText;
      if (typeof rd !== 'function') { inp()?.focus(); return; }
      Promise.resolve(globalThis.navigator.clipboard.readText())
        .then((t) => { if (!ytChoose(t)) inp()?.focus(); })
        .catch(() => inp()?.focus());
    }
  }

  function htmlNode(html) {
    const t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild || document.createTextNode('');
  }

  /** ¿Empieza esta clase con el vídeo? (laboratorio activo, «Vídeo de YouTube» y un enlace válido) */
  function ytWanted() {
    return labYt && ytBg === 'youtube' && !!ytPick && typeof ytMod?.createYouTubeBackground === 'function';
  }

  /* ───────── Laboratorio YouTube · en marcha (todo esto solo corre con ytLive) ───────── */
  function ytLiveHtml() {
    try { return ytMod.liveHtml(ytPick); } catch { return ''; }
  }

  /** Crea el reproductor en su recuadro (nunca lanza: si falla, la clase sigue como siempre con su DJ). */
  function mountYt() {
    if (yt || !ytLive || !refs.ytHost) return;
    try { ytMod.rememberRecent(ytPick, { title: ytPick.title === ytMod.defaultTitle(ytPick) ? '' : ytPick.title }); } catch { /* sin almacenamiento */ }
    try {
      yt = ytMod.createYouTubeBackground(refs.ytHost, ytPick, {
        onFail: (why) => ytFail(why),
        onTitle: (t) => {
          if (refs.ytTitle) refs.ytTitle.textContent = t;
          try { ytMod.setRecentTitle(ytPick, t); } catch { /* idem */ }
        },
        onNeedsTap: (on) => {
          if (refs.ytHint) refs.ytHint.hidden = !on;
          if (refs.ytTitle) refs.ytTitle.hidden = !!on;
        },
        // El vídeo empieza a sonar: puede cambiar la sesión de audio de WebKit → se reafirma y se despierta la voz
        onPlaying: () => ytReassert('yt-play'),
      });
    } catch { yt = null; }
    if (!yt) { ytFail('crear'); return; }
    ytBoost(true);
    // Restaurada a medias o empezada antes de que llegue el reproductor: arranca con la clase
    if (engine?.getState().status === 'running') ytCall('play');
  }

  function ytCall(fn, ...args) {
    try { return yt?.[fn]?.(...args); } catch { return undefined; }
  }

  function ytTeardown() {
    const c = yt;
    yt = null;
    if (!c) return;
    try { c.stop?.(); } catch { /* nada */ }
    try { c.destroy?.(); } catch { /* nada */ }
    ytBoost(false);
    ytReassert('yt-end', false); // ya: la sesión (y la marca para que la próxima clase despierte la salida al empezar)
    later(() => ytReassert('yt-end'), 300);
  }

  /**
   * Audio sagrado con YouTube: el iframe es otro reproductor dentro de la página y puede dejar la sesión de audio de
   * WebKit distinta de la que pide la clase sin que navigator.audioSession lo diga (la voz de Lucía dejó de oírse con
   * el vídeo sonando). Se vuelve a pedir la sesión y se despierta la salida del coach (audio-engine.reassertAudio).
   */
  function ytReassert(why, wake = true) {
    if (why === 'yt-play') ytBoost(true);
    try { audioMod?.reassertAudio?.(why, { wake }); } catch { /* sin audio */ }
  }

  /** Con el vídeo, la voz sube ~4 dB (en iPhone el vídeo no se deja bajar desde la página); sin él, como siempre. */
  function ytBoost(on) {
    try { audioMod?.setVoiceBoost?.(on ? 1.6 : 1); } catch { /* sin audio */ }
  }

  /**
   * El vídeo no se puede ver (error, no se deja incrustar, sin red para la API): aviso discreto y la clase sigue con
   * su DJ como siempre (el reproductor normal, con fondo 2D: el mundo 3D no se crea a mitad de clase). Nunca bloquea.
   */
  function ytFail(why) {
    if (!ytLive || disposed) return;
    try { console.warn('[player] YouTube:', why); } catch { /* nada */ }
    ytTeardown();
    ytLive = false;
    if (root) {
      root.classList.remove('pl--yt');
      refs.ytBox?.remove();
      refs.ytBar?.remove();
      delete refs.ytBox; delete refs.ytBar; delete refs.ytHost; delete refs.ytTitle; delete refs.ytHint;
    }
    if (finishedHandled) return;
    notify('Este vídeo no se puede ver aquí', { icon: 'info', duration: 3600 });
    if (appMusic && musicPrefs0.enabled !== false) {
      musicOn = true;
      applyMusicButton();
      coachCall('updateSettings', { music: true });
      // El AudioContext ya suena (el coach lo desbloqueó en Empezar): la DJ puede desbloquearse ya; si no, al tocar
      initMusic(!!audioMod?.isUnlocked?.());
      if (engine?.getState().status === 'running') startMusic();
      refreshNowPlaying();
    }
    syncSession();
    syncCtl();
  }

  function ytBarAct(act, b) {
    haptic('selection');
    if (act === 'yt-next') ytCall('next');
    else {
      const on = !!ytCall('setShuffle', b.getAttribute('aria-checked') !== 'true');
      b.setAttribute('aria-checked', String(on));
      notify(on ? 'Aleatorio activado' : 'Aleatorio desactivado', { icon: 'shuffle', duration: 1400 });
    }
  }

  function readyStat(label, value, unit) {
    return `<div class="pl-rstat">
      <span class="pl-rstat__lbl">${esc(label)}</span>
      <span class="pl-rstat__val num">${esc(value)}${unit ? `<small>${esc(unit)}</small>` : ''}</span>
    </div>`;
  }

  /* ═════════════════ Render: en marcha (HUD de retransmisión §16) ═════════════════ */
  function renderLive() {
    luciaHud = luciaHudOn();
    const first = engine ? engine.getState().segment : workout.segments[0];
    const zc = zoneColor(first?.zone);
    const musicLbl = !appMusic ? 'Modo Mi música' : musicOn ? 'Apagar música' : 'Encender música';
    el.innerHTML = `
      <div class="pl pl--live${ytLive ? ' pl--yt' : ''}${appMusic ? '' : ' is-own-music'}${appMusic && !musicOn ? ' is-music-off' : ''}${tvOn ? ' is-tv' : ''}${(bcast || boxHudOn() || luciaHud) && !ytLive ? ' is-bcast' : ''}${boxHudOn() ? ' is-box' : ''}${luciaHud && !boxHudOn() ? ' is-lucia' : ''}${rrMapOn() ? ' is-rr' : ''}" data-status="ready" data-zone="${esc(first?.zone || 'jog')}" style="--zc:${zc};--nc:${zc}">
        <div class="pl-bg pl-bg--live" aria-hidden="true">
          <i class="pl-bg__tint is-on" data-ref="tint0" style="--tc:${zc}"></i>
          <i class="pl-bg__tint" data-ref="tint1" style="--tc:${zc}"></i>
          <i class="pl-bg__floor"></i>
          <i class="pl-bg__vignette"></i>
        </div>
        <div class="pl-world" data-ref="world" aria-hidden="true"></div>
        ${ytLive ? ytLiveHtml() : ''}
        <div class="hud" data-ref="hud">
          ${bcast || boxHudOn() || luciaHud ? bcastHtml() : ''}
          <header class="hud-top hud-plate">
            <div class="hud-top__l">
              <span class="hud-top__title">${esc(workout.title || 'Entrenamiento')}</span>
              <span class="hud-top__sub num" data-ref="sub"></span>
            </div>
            <div class="hud-top__r num">
              <span class="hud-top__el" data-ref="elapsed" aria-label="Tiempo corrido de la clase">0:00</span>
              <i class="hud-top__div" aria-hidden="true"></i>
              <span class="hud-top__rem" data-ref="remaining" aria-label="Restante">−0:00</span>
            </div>
            <span class="hud-top__bar" aria-hidden="true"><i data-ref="topFill"></i></span>
          </header>
          <div class="hud-tools">
            <button class="hud-btn" data-act="exit" aria-label="Terminar entrenamiento">${icon('close', 18)}</button>
            <span class="hud-tools__sp"></span>
            <button class="hud-btn hud-tvbtn hud-headbtn" data-act="head" aria-pressed="false" aria-label="Seguir tu cabeza" hidden>${headIcon(18)}</button>
            <button class="hud-btn hud-tvbtn" data-act="tv" aria-pressed="${tvOn}" aria-label="${tvOn ? 'Salir del modo TV' : 'Modo TV (AirPlay)'}">${tvIcon(18)}</button>
            <button class="hud-btn" data-act="list" aria-label="Ver estructura de la clase">${icon('list', 18)}</button>
          </div>
          <div class="hud-bugs">
            <div class="hud-bugs__slot" data-ref="bugs" aria-live="polite"></div>
            <div class="hud-notes" data-ref="notes" role="status" aria-live="polite"></div>
          </div>
          ${breathOn ? `<div class="hud-breath hud-breath--side" data-ref="breath2" hidden><i class="hud-breath__dot" aria-hidden="true"></i><b class="hud-breath__pat num"></b><span class="hud-breath__lbl">Respira</span></div>` : ''}
          <section class="hud-speed" data-ref="hero">
            <div class="hud-speed__core">
              <div class="hud-state">${icon('pause', 11)}<span>En pausa</span></div>
              <div class="hud-zone" data-ref="zoneBox"><i class="hud-zone__dot"></i><span data-ref="zoneName"></span></div>
              <div class="hud-incl" data-ref="incl" hidden><span class="hud-incl__ic" aria-hidden="true">${icon('incline', 22, { stroke: 2.4 })}</span><span class="hud-incl__txt" data-ref="inclTxt"></span><span class="hud-incl__cd num" data-ref="inclCd"></span></div>
              <div class="hud-speed__row">
                <button class="hud-adj hud-adj--minus" data-adj="-1" aria-label="Bajar 0,1 km/h">${icon('minus', 22, { stroke: 2.6 })}</button>
                <span class="hud-speed__fig">
                  <span class="hud-speed__glow num" data-ref="speedGlow" aria-hidden="true">0,0</span>
                  <span class="hud-speed__num num" data-ref="speed">0,0</span>
                </span>
                <button class="hud-adj hud-adj--plus" data-adj="1" aria-label="Subir 0,1 km/h">${icon('plus', 22, { stroke: 2.6 })}</button>
              </div>
              <div class="hud-pace">
                <span class="hud-u">km/h</span><i class="hud-dot" aria-hidden="true"></i>
                <span class="num" data-ref="pace">–:––</span><span class="hud-u">min/km</span>
                <span class="hud-pace__inc num" data-ref="incline"></span>
                <span class="hud-adjbadge num" data-ref="adjBadge"></span>
                <button class="hud-est num" data-act="est" data-ref="est" hidden><span class="hud-est__ic" aria-hidden="true">${icon('watch', 14, { stroke: 2.2 })}</span><span data-ref="estV">≈–</span></button>
              </div>
              <div class="hud-pulse" data-ref="pulse" hidden>
                <div class="hud-pulse__row">
                  <span class="hud-pulse__heart" aria-hidden="true">${icon('heart', 30)}</span>
                  <span class="hud-pulse__num num" data-ref="pulseNum">–</span>
                  <span class="hud-u hud-pulse__u">ppm</span>
                </div>
                <div class="hud-pulse__gauge" aria-hidden="true"><i class="hud-pulse__band" data-ref="pulseBand"></i><i class="hud-pulse__mark" data-ref="pulseMark"></i></div>
                <div class="hud-pulse__meta"><span class="hud-pulse__st" data-ref="pulseSt"></span><span class="num" data-ref="pulseObj"></span></div>
              </div>
              <div class="hud-ghost num" data-ref="ghost" hidden></div>
              ${breathOn ? `<div class="hud-breath" data-ref="breath" hidden><i class="hud-breath__dot" aria-hidden="true"></i><span class="hud-breath__lbl">Respira</span><b class="hud-breath__pat num"></b></div>` : ''}
            </div>
          </section>
          <div class="hud-ctl" data-ref="ctl">
            <button class="hud-btn" data-act="lock" aria-label="Bloquear pantalla">${icon('lock', 20)}</button>
            <button class="hud-btn" data-act="prev" aria-label="Tramo anterior">${icon('skip-back', 22)}</button>
            <button class="hud-play" data-act="toggle" aria-label="Empezar" data-ref="toggle">
              <span class="hud-play__ic hud-play__ic--play">${icon('play', 28)}</span>
              <span class="hud-play__ic hud-play__ic--pause">${icon('pause', 28)}</span>
            </button>
            <button class="hud-btn" data-act="next" aria-label="Tramo siguiente">${icon('skip-forward', 22)}</button>
            <div class="mu-duo hud-duo" role="group" aria-label="Sonido">
              <button class="mu-duo__btn" data-act="mute" aria-label="Silenciar coach" aria-pressed="false">
                <span class="pl-ctl__on">${icon('speaker', 20)}</span><span class="pl-ctl__off">${icon('speaker-off', 20)}</span>
              </button>
              <button class="mu-duo__btn mu-duo__btn--music" data-act="music" data-ref="musicBtn" aria-label="${musicLbl}" aria-pressed="${appMusic && musicOn}" aria-describedby="pl-snd-desc">
                ${icon('music', 19)}<span class="mu-duo__slash" aria-hidden="true"></span><i class="mu-duo__hold" aria-hidden="true"></i>
              </button>
              <span class="sr-only" id="pl-snd-desc">Mantén pulsado para ajustar el volumen de la música y de la voz</span>
            </div>
          </div>
          <div class="hud-lockbar">
            <button class="pl-lock__btn" data-ref="unlockBtn" aria-label="Mantén pulsado para desbloquear">
              <svg class="pl-lock__ring" viewBox="0 0 88 88" aria-hidden="true">
                <circle class="pl-lock__track" cx="44" cy="44" r="40"></circle>
                <circle class="pl-lock__prog" cx="44" cy="44" r="40" pathLength="100"></circle>
              </svg>
              <span class="pl-lock__ic">${icon('unlock', 24)}</span>
            </button>
            <div class="hud-lockbar__hint hud-plate" data-ref="lockHint"><b>${icon('lock', 13)}Pantalla bloqueada</b><span>Mantén pulsado el candado</span></div>
          </div>
          <button class="hud-test" data-act="endtest" hidden>${icon('flame', 20)}<span>No puedo más</span></button>
          <div class="hud-check hud-plate" data-ref="check" role="group" aria-label="¿Cómo vas?" hidden>
            <span class="hud-check__q">¿Cómo vas?</span>
            <button class="hud-check__b is-up" data-act="check" data-a="up">Sobrado</button>
            <button class="hud-check__b" data-act="check" data-a="ok">Bien</button>
            <button class="hud-check__b is-down" data-act="check" data-a="down">Voy mal</button>
          </div>
          <div class="hud-amrap hud-plate" data-ref="amrap" role="status" aria-live="polite" hidden>
            <div class="hud-amrap__row">
              <span class="hud-amrap__k" data-ref="amKicker">AMRAP</span>
              <span class="hud-amrap__done num" data-ref="amDone"></span>
            </div>
            <div class="hud-amrap__row hud-amrap__row--main">
              <b class="hud-amrap__r num" data-ref="amRound">Ronda 1</b>
              <span class="hud-amrap__left num" data-ref="amLeft"></span>
            </div>
            <div class="hud-amrap__bar" aria-hidden="true"><i data-ref="amFill"></i></div>
            <div class="hud-amrap__hint" data-ref="amHint"></div>
          </div>
          <section class="hud-lt hud-plate" data-ref="lt">
            <i class="hud-lt__sweep" data-ref="sweep" aria-hidden="true"></i>
            <div class="hud-lt__head">
              <div class="hud-lt__cd">
                <span class="hud-lbl">Queda</span>
                <span class="hud-lt__time num" data-ref="segLeft">0:00</span>
              </div>
              <div class="hud-lt__next" data-ref="next">
                <span class="hud-lbl" data-ref="nextLbl">Siguiente</span>
                <span class="hud-lt__nv"><span class="hud-lt__arrow" data-ref="nextArrow"></span><span class="hud-lt__nt num" data-ref="nextTxt"></span></span>
              </div>
            </div>
            <div class="hud-lt__go" aria-live="assertive">
              <div class="hud-lt__cd">
                <span class="hud-lbl" data-ref="goLbl">Empezamos</span>
                <span class="hud-lt__time num" data-ref="goNum">3</span>
              </div>
              <div class="hud-lt__next">
                <span class="hud-lbl" data-ref="goHint">Pon la cinta a</span>
                <span class="hud-lt__nv"><span class="hud-lt__nt num" data-ref="goSpeed"></span></span>
              </div>
            </div>
            <div class="hud-lt__bar" aria-hidden="true"><i data-ref="segFill"></i></div>
            <div class="hud-strip" data-ref="profile" aria-hidden="true"></div>
          </section>
          <section class="hud-info hud-plate">
            <div class="hud-metrics">
              <span class="hud-m"><span class="hud-lbl">Dist.</span><b class="num" data-ref="km">0,00</b><small>km</small></span>
              <i class="hud-vsep" aria-hidden="true"></i>
              <span class="hud-m"><span class="hud-lbl">Kcal</span><b class="num" data-ref="kcal">0</b></span>
              <i class="hud-vsep" aria-hidden="true"></i>
              <span class="hud-m hud-m--hr"><span class="hud-lbl">FC</span><b class="hud-hrz" data-ref="hrZone"></b><b class="num" data-ref="hr">–</b></span>
            </div>
            ${appMusic ? `<div class="hud-np is-dim" data-ref="np">
              <span class="mu-np__eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
              <span class="hud-np__txt" data-ref="npTxt"></span>
            </div>` : ''}
          </section>
          <div class="hud-done" data-ref="done" hidden></div>
        </div>
        <div class="hud-tvhint" data-ref="tvHint">Toca la pantalla para ver los controles</div>
        <div class="pl-lock" data-ref="lock" hidden></div>
      </div>`;

    root = el.querySelector('.pl');
    refs = {};
    root.querySelectorAll('[data-ref]').forEach((n) => { refs[n.dataset.ref] = n; });
    for (const k of Object.keys(cache)) delete cache[k];
    npKey = '';
    lastPulse = -1;
    tint = 0;
    bugQ.length = 0;
    bugCur = null;
    bugBusy = false;
    blockLabel = blockLabeler(engine ? engine.getSegments() : workout.segments);
    boxHud = null;
    if (boxHudOn() && refs.hud) {
      try { boxHud = mountBoxHud(refs.hud, { logoHtml: wordmarkSvg({ cls: 'bx-logo', label: '' }) }); } catch (err) { boxHud = null; reportOnce(err); }
    }
    luciaMk = null;
    try { respira?.destroy(); } catch { /* ya no está */ }
    respira = null;
    respiraOpen = false;
    respiraMini = themePick().id === NAVE;
    respiraWorld = respiraFits && !ytLive && visuals.quality !== 'off' && (respiraMini || themePick().id === 'respira');
    if ((respiraOn || respiraWorld) && !ytLive && !rrMapOn() && refs.hud) {
      try {
        respira = mountRespira(root, { zoneColor, mini: respiraMini, onFrame: (f) => { if (!respiraMini) sceneEvent('frame', f); } });
        root.insertAdjacentHTML('beforeend', respiraBtnHtml());
        root.classList.add('has-rs');
        root.classList.toggle('is-rs-world', respiraWorld);
        root.classList.toggle('is-rs-mini', respiraWorld && respiraMini);
        root.querySelectorAll('.rs-adj').forEach((b) => bindHold(b, () => doAdjust(Number(b.dataset.dir))));
      } catch (err) { respira = null; reportOnce(err); }
    }
    if (luciaHud && !boxHud && refs.hud) {
      try { luciaMk = mountLuciaHud(refs.hud); } catch (err) { luciaMk = null; reportOnce(err); }
    }
    mo('destroy');
    try {
      motion = motionMod?.createMotion?.(root, refs, { captions: visuals.captions !== false, isTest: !!workout.isTest, onLayout: () => scheduleHudRects() }) || null;
    } catch { motion = null; }
    renderProfile();
    if (appMusic) refreshNowPlaying();
    ghost = visuals.ghost !== false ? findGhost() : null;
    applyTv();
    observeHud();
    initScene();
    syncCtl();

    root.addEventListener('click', onLiveClick);
    // Cualquier toque sirve de gesto para desbloquear la música si no se pudo al empezar
    root.addEventListener('click', () => { if (engine && !musicUnlocked && musicOn) initMusic(); }, { capture: true });
    // VoiceOver/teclado: llevar el foco a un control lo muestra
    root.addEventListener('focusin', (e) => {
      if (e.target.closest?.('.hud-ctl, .hud-tools, .hud-adj') && cache.status === 'running') showCtl();
    });
    root.querySelectorAll('.hud-adj').forEach((b) => bindHold(b, () => doAdjust(Number(b.dataset.adj))));
    bindUnlock();
    bindSoundHold();
    // Evita el menú contextual / lupa en pulsaciones largas
    root.addEventListener('contextmenu', (e) => e.preventDefault());

    artwork = artwork || (() => { const src = logoDataUrl(512); return src ? [{ src, sizes: '512x512', type: 'image/png' }] : null; })();
    unbindMedia = bindMediaControls({
      // Tras retomar (#/play/resume) el coach aún no existe si se reanuda desde los auriculares o el Centro de control
      onPlay: () => { if (engine?.getState().status === 'paused' && !countingDown) { ensureCoach(); engine.resume(); } },
      // Al arrancar, iOS puede mandar un «pausa» de sistema (interrupción del audio, el reloj tomando el
      // «Ahora suena»…) que dejaba la clase pausada nada más empezar en la app nativa: los 10 primeros
      // segundos se ignora. Queda anotado para el diagnóstico (globalThis.__brPauses).
      onPause: () => {
        const st = engine?.getState();
        if (st?.status !== 'running') return;
        const early = Number(st.totalElapsed) < 10;
        notePause(early ? 'sistema (ignorada)' : 'sistema', st);
        if (!early) engine.pause();
      },
      onNext: () => doSkip(1),
      onPrev: () => doSkip(-1),
    });
    disposers.push(() => unbindMedia());

    if (!snapTimer) {
      snapTimer = setInterval(persist, 5000);
      disposers.push(() => clearInterval(snapTimer));
    }
    if (ytLive) mountYt();
  }

  /** Pinta el mini perfil una sola vez (y tras ajustar velocidades); cada tick sólo mueve el clip y el cursor. */
  function renderProfile() {
    if (!refs.profile || !engine) return;
    const s = engine.getState();
    refs.profile.innerHTML = stripSvg(engine.getSegments(), `hud-strip-${++stripSeq}`);
    strip = {
      clip: refs.profile.querySelector('[data-strip-clip]'),
      cur: refs.profile.querySelector('[data-strip-cur]'),
      total: s.totalSec || 1,
      idx: -1,
    };
    delete cache.stripPx;
    updateProfile(s);
    scheduleHudRects();
  }

  function updateProfile(s) {
    if (!strip?.clip) return;
    // El tramo en curso, a plena luz (el resto, en su color apagado)
    const si = Number.isFinite(s.segIndex) ? s.segIndex : -1;
    if (si !== strip.idx) {
      refs.profile.querySelector(`[data-strip-i="${strip.idx}"]`)?.setAttribute('opacity', '0');
      refs.profile.querySelector(`[data-strip-i="${si}"]`)?.setAttribute('opacity', '1');
      strip.idx = si;
    }
    const f = clamp(s.totalElapsed / strip.total, 0, 1);
    const px = Math.round(f * 10000) / 10; // 0..1000 (viewBox) con 0,1 de resolución
    if (cache.stripPx === px) return;
    cache.stripPx = px;
    strip.clip.setAttribute('width', String(px));
    if (strip.cur) strip.cur.style.left = `${(px / 10).toFixed(2)}%`;
  }

  /* ═════════════════ Arranque ═════════════════ */
  // Red de seguridad: un <video> en marcha (aunque mudo) puede dejar la sesión de audio de iOS en «ambient» (calla con
  // el modo silencio). Antes de desbloquear el audio se paran y se sueltan todos los de la página.
  // Laboratorio YouTube: esto NO toca el vídeo de YouTube. Su <video> vive dentro del iframe del reproductor, que es
  // otro documento (youtube.com, otro origen): document.querySelectorAll('video') solo ve los del documento de la
  // app, y el del iframe ni se ve ni se podría tocar (mismo origen obligatorio). Además, al empezar, el iframe aún no
  // existe (se crea en renderLive, después de unlockAudioNow); al reanudar ya existe y sigue intacto. Comprobado en
  // Chrome sin pantalla con el reproductor cargado: 0 <video> en el documento, el del iframe sigue sonando.
  function releaseVideos() {
    try {
      document.querySelectorAll('video').forEach((v) => {
        try {
          v.pause();
          v.removeAttribute('src');
          v.querySelectorAll('source').forEach((s) => s.remove());
          v.load();
        } catch { /* nada */ }
      });
    } catch { /* sin DOM */ }
  }

  function unlockAudioNow() {
    // Debe ocurrir dentro del gesto del usuario (iOS). La sesión se fija ANTES de crear/reanudar el AudioContext:
    // así nace ya en la categoría buena (con 'playback' el modo silencio no calla al coach)
    releaseVideos();
    try { audioMod?.applyAudioSettings?.(getState().audio); } catch { /* sin audio */ }
    syncSession();
    try { audioMod?.unlockAudio?.()?.catch?.(() => {}); } catch { /* idem */ }
    syncSession();
  }

  /* ═════════════════ Música DJ ═════════════════ */
  // Sesión de audio de iOS (WebKit): 'transient', 'ambient' y 'auto' (con Web Audio) acaban en la categoría Ambient,
  // que OBEDECE al modo silencio y al bloqueo ⇒ el coach enmudecería. En modo «música de la app» la app es la fuente:
  // 'playback' durante TODO el entreno, con la música sonando, apagada o aún cargando, y hasta que acaba la frase
  // final. Con «Mi música» hay que mezclarse con Spotify/Apple Music (solo Ambient lo permite): la preparación pide
  // quitar el modo silencio.
  function desiredSession() {
    // (laboratorio YouTube: el vídeo suena, no va mudo ⇒ también 'playback', aunque el modo sea «Mi música»)
    if (appMusic || ytSession) return 'playback';
    return getState().audio?.duckMusic === false ? 'ambient' : 'transient';
  }

  function syncSession(type = desiredSession()) {
    try {
      if (typeof audioMod?.setAudioSessionType === 'function') audioMod.setAudioSessionType(type);
      else setSessionFallback(type === 'auto' ? 'auto' : type);
    } catch { /* sin API */ }
  }

  /** ¿Debe seguir la sesión en 'playback'? (entreno en marcha o frase final aún sonando, y sin otro reproductor). */
  function holdPlayback() {
    if (!(appMusic || ytSession) || myGen !== sessionGen) return false;
    if (!disposed && engine && !finishedHandled) return true;
    return performance.now() < sessionHoldUntil;
  }

  /** El motor DJ devuelve la sesión a 'auto' al parar/apagarse/acabar su plan: aquí se reafirma (barato, 1 Hz). */
  function guardSession(force = false) {
    if (!holdPlayback()) return;
    const now = performance.now();
    if (!force && now - sessionCheckAt < 1000) return;
    sessionCheckAt = now;
    const as = globalThis.navigator?.audioSession;
    if (force || (as && as.type !== 'playback')) syncSession('playback');
  }

  /** Al salir: 'auto' — pero si la frase final del coach aún suena (modo música de la app), cuando acabe. */
  function releaseSession() {
    const wait = (appMusic || ytSession) && finishedHandled ? sessionHoldUntil - performance.now() : 0;
    if (wait <= 0) { syncSession('auto'); return; }
    setTimeout(() => { if (myGen === sessionGen) syncSession('auto'); }, wait);
  }

  function mcall(fn, ...args) {
    if (!music || typeof music[fn] !== 'function') return undefined;
    try {
      const r = music[fn](...args);
      if (r && typeof r.catch === 'function') r.catch(() => {});
      return r;
    } catch {
      return undefined;
    }
  }

  /**
   * Crea el motor DJ y, si se llama DENTRO de un gesto, desbloquea sus <audio> (iOS). Fuera de un gesto solo prepara
   * el motor y el plan: el desbloqueo queda para el siguiente toque. Nunca lanza.
   */
  function initMusic(inGesture = true) {
    if (!appMusic || !musicOn || disposed) return;
    if (!music) {
      const mod = musicMods?.engineMod;
      if (typeof mod?.createMusicEngine !== 'function') return; // aún cargando: se reintenta en el próximo toque
      try {
        const getAudioContext = typeof audioMod?.getAudioContext === 'function' ? audioMod.getAudioContext : undefined;
        music = mod.createMusicEngine({ getAudioContext, keepSession: true }) || null;
      } catch {
        music = null;
      }
      if (!music) { musicFailed = true; return; }
      const m = getState().music || {};
      let vol = clamp(Number(m.volume ?? 0.8), 0, 1);
      // Música a 0 % guardada (un giro sin querer de la Corona del reloj la dejaba muda en todas las clases):
      // se recupera el 80 % y se avisa. Para no oír música está el interruptor «Música», no el volumen.
      if (!(vol >= 0.1)) {
        vol = 0.8;
        storageOk(() => setState((d) => {
          if (!d.music || typeof d.music !== 'object') d.music = {};
          d.music.volume = vol;
        }));
        later(() => toast('La música estaba a 0 %: la he subido al 80 %', { icon: 'music', duration: 4500 }), 1200);
      }
      mcall('setVolume', vol);
      mcall('setEffects', m.effects !== false);
      // AMRAP en directo: versión sencilla con movimiento reducido o la escena en Ahorro; el riser no pisa el pre-aviso
      mcall('setAmrapOptions', { lite: reducedMotion() || sceneLite, lead: Number(getState().treadmill?.announceLead) || 10 });
      mcall('setEnabled', true);
    }
    // 'playback' antes de desbloquear: los <audio> toman ya la sesión de la app
    syncSession();
    if (!musicUnlocked && inGesture) {
      musicUnlocked = true;
      mcall('unlock');
    }
    prepareMusic();
  }

  function musicSeed() {
    return hashStr(`${workout.id || workout.templateId || 'br'}|${planDate || todayKey()}`);
  }

  /** Construye el plan musical y pre-carga la primera pista. Devuelve una promesa que nunca rechaza. */
  function prepareMusic() {
    if (musicPrepP || !music) return musicPrepP;
    musicPrepP = (async () => {
      const tracks = await libP;
      const planMod = musicMods?.planMod;
      if (!tracks.length || typeof planMod?.buildMusicPlan !== 'function' || disposed) return null;
      const st = getState();
      const segs = engine ? engine.getSegments() : workout.segments;
      const plan = planMod.buildMusicPlan({ ...workout, segments: segs }, tracks, {
        seed: musicSeed(),
        announceLead: Number(st.treadmill?.announceLead) || 10,
        prefs: st.music || {},
      });
      if (!plan || !Array.isArray(plan.cues) || !plan.cues.length) return null;
      await music.load(plan, tracksIndex(tracks));
      return plan;
    })()
      .catch(() => null)
      .then((plan) => {
        if (disposed) return null;
        musicPlan = plan;
        computeDrops();
        if (!plan) {
          musicFailed = true;
          setNp('none');
          return null;
        }
        if (!musicStarted) setNp(musicOn ? 'ready' : 'off');
        if (musicPending) startMusicNow();
        return plan;
      });
    return musicPrepP;
  }

  /** Arranca la música en la posición actual de la clase (o la deja pendiente si el plan aún no está). */
  function startMusic() {
    if (!appMusic || !musicOn || musicStarted || disposed) return;
    if (!music) { initMusic(false); if (!music) return; }
    if (!musicPlan) {
      musicPending = true;
      prepareMusic();
      return;
    }
    startMusicNow();
  }

  function startMusicNow() {
    musicPending = false;
    if (!music || musicStarted || !musicPlan || !musicOn || disposed || !engine) return;
    const s = engine.getState();
    if (s.status !== 'running') {
      musicPending = s.status === 'paused' || s.status === 'ready';
      return;
    }
    musicStarted = true;
    mcall('start', s.totalElapsed);
    lastMusicPos = s.totalElapsed;
    syncSession();
    refreshNowPlaying();
    startBeat();
  }

  function stopMusic(fadeSec = 2) {
    stopBeat();
    musicPending = false;
    npBpm = 0;
    if (!music) return;
    const m = music;
    const p = mcall('stop', { fadeSec });
    music = null;
    // music.js vuelve a 'auto' al acabar el fundido: con la frase final sonando se reafirma 'playback'
    Promise.resolve(p).then(() => guardSession(true), () => guardSession(true));
    // Deja terminar el fundido antes de liberar los <audio>
    setTimeout(() => { try { m.destroy?.(); } catch { /* nada */ } }, Math.max(300, fadeSec * 1000 + 400));
  }

  function musicTick(s) {
    if (!music || !musicStarted) return;
    const pos = s.totalElapsed;
    // Salto grande hacia delante = el JS estuvo dormido: reubica la mezcla en lugar de "ponerse al día"
    if (lastMusicPos != null && pos - lastMusicPos > 4) mcall('seek', pos);
    else mcall('update', pos, s);
    lastMusicPos = pos;
    if (musicOn && Date.now() - lastKeepAlive > 1000) {
      // Mantiene vivo el AudioContext compartido (en modo 'transient' audio-engine lo suspende en reposo)
      lastKeepAlive = Date.now();
      try { audioMod?.ensureAudioRunning?.()?.catch?.(() => {}); } catch { /* nada */ }
    }
    refreshNowPlaying();
  }

  function musicSeek(s) {
    if (!music || !musicStarted) return;
    mcall('seek', s.totalElapsed);
    lastMusicPos = s.totalElapsed;
  }

  function noteTrack(id) {
    if (id && typeof id === 'string' && !musicTracks.includes(id)) musicTracks.push(id);
  }

  /** Pistas que han sonado: lo registrado en directo o, si el motor no da ids, lo que dice el plan hasta ahora. */
  function playedTracks(upToSec) {
    if (!musicTracks.length && musicStarted && musicPlan?.cues) {
      for (const c of musicPlan.cues) if ((Number(c.atSec) || 0) <= upToSec + 0.5) noteTrack(c.trackId);
    }
    return musicTracks.slice();
  }

  /* ───────── «Sonando»: UNA sola línea; al cambiar de pista sale el texto y después entra el nuevo (§15.3) ───────── */
  function setNp(kind) {
    root?.classList.toggle('is-music-na', kind === 'none');
    showNp(`#${kind}`, NP_TEXT[kind] || '', true);
  }

  function showNp(key, text, dim = false) {
    const box = refs.np;
    const txt = refs.npTxt;
    if (!box || !txt) return;
    box.classList.toggle('is-dim', dim);
    if (key === npKey) {
      // Misma pista: actualiza el texto en sitio (p. ej. el BPM) salvo que esté a mitad de un relevo
      if (!npT && txt.textContent !== text) txt.textContent = text;
      return;
    }
    npKey = key;
    cancel(npT);
    npT = null;
    if (reducedMotion() || !txt.textContent) {
      txt.classList.remove('is-out');
      txt.textContent = text;
      return;
    }
    // Relevo limpio: nunca hay dos títulos a la vez (fuera 180 ms → cambio → dentro)
    txt.classList.add('is-out');
    npT = later(() => {
      npT = null;
      txt.textContent = text;
      txt.classList.remove('is-out');
    }, 200);
  }

  function refreshNowPlaying() {
    if (!refs.np) return;
    if (!musicOn) { setNp('off'); return; }
    if (!musicStarted) { setNp(musicPlan ? 'ready' : musicFailed ? 'none' : 'loading'); return; }
    const np = mcall('nowPlaying');
    if (!np || !np.title) return;
    root?.classList.remove('is-music-na');
    noteTrack(np.trackId);
    npBpm = Number(np.bpm) || 0;
    const bpm = Math.round(npBpm);
    const text = `${np.title}${np.artist ? ` · ${np.artist}` : ''}${bpm ? ` · ${bpm} BPM` : ''}`;
    showNp(np.trackId || np.title, text);
  }

  /* ───────── Pulso a ritmo: el halo de la cifra respira con beatPhase (la cifra en sí nunca se escala: nítida) ───────── */
  function startBeat() {
    if (beatRaf || reducedMotion() || !musicOn || !musicStarted || !music || !root) return;
    root.classList.add('mu-beat');
    const frame = () => {
      beatRaf = 0;
      if (disposed || !music || !musicOn || !musicStarted) { stopBeat(); return; }
      let p = 0;
      if (cache.status === 'running' && document.visibilityState !== 'hidden') {
        const ph = Number(mcall('beatPhase'));
        // Envolvente de "golpe": máximo en el tiempo y caída rápida (0 exacto = el motor no tiene ritmo ahora)
        if (Number.isFinite(ph) && ph > 0) p = Math.exp(-clamp(ph, 0, 1) * 5.5);
      }
      const q = Math.round(p * 40) / 40;
      if (q !== lastPulse) {
        lastPulse = q;
        if (refs.speedGlow) refs.speedGlow.style.opacity = (0.26 + q * 0.3).toFixed(3);
        refs.np?.style.setProperty('--mu-pulse', String(q));
      }
      beatRaf = requestAnimationFrame(frame);
    };
    beatRaf = requestAnimationFrame(frame);
  }

  function stopBeat() {
    if (beatRaf) cancelAnimationFrame(beatRaf);
    beatRaf = 0;
    lastPulse = -1;
    root?.classList.remove('mu-beat');
    if (refs.speedGlow) refs.speedGlow.style.opacity = '';
    refs.np?.style.setProperty('--mu-pulse', '0');
  }

  /* ═════════════════ Escena 3D (§14, §14.1, §15) ═════════════════ */
  // Todo es opcional y está blindado: la API se comprueba método a método (typeof) para funcionar con la escena
  // actual y con versiones nuevas (setTheme, setGhost, setAnalyser…). Si algo falla, se vuelve al fondo 2D.
  function scall(fn, ...args) {
    if (!scene || typeof scene[fn] !== 'function') return undefined;
    try { return scene[fn](...args); } catch { return undefined; }
  }

  function sceneEvent(type, data = {}) {
    if (scene) scall('event', type, data || {});
  }

  function liveMounted() { return !!root && root.classList.contains('pl--live') && !!refs.world; }

  /**
   * Crea la escena en segundo plano; mientras carga (o si no puede) se ve el fondo 2D. Nunca lanza.
   * Desde la preparación se crea oculta (lienzo en un hueco invisible); al empezar, el lienzo se pasa al HUD.
   */
  function initScene() {
    // Laboratorio YouTube: con el vídeo de fondo no se crea el mundo 3D (ahorra GPU y batería); «Ruta real», igual
    if (ytBg === 'youtube' || rrMapOn()) return;
    if (scene) { attachScene(); return; }
    if (sceneP || sceneDead || disposed || visuals.quality === 'off') return;
    const host0 = liveMounted() ? refs.world : root?.querySelector('[data-pre-world]');
    if (!host0) return;
    sceneP = scene3dModP
      .then((mod) => {
        if (disposed || ytBg === 'youtube' || typeof mod?.createScene3D !== 'function') return null;
        if (typeof mod.isWebGLAvailable === 'function' && !mod.isWebGLAvailable()) return null;
        const canvas = document.createElement('canvas');
        canvas.className = 'pl-3d';
        canvas.setAttribute('aria-hidden', 'true');
        // Si mientras se descargaba three.js ya se pulsó Empezar, va directo al HUD
        const host = liveMounted() ? refs.world : host0;
        host.replaceChildren(canvas);
        sceneCanvas = canvas;
        canvas.addEventListener('webglcontextlost', onContextLost);
        canvas.addEventListener('webglcontextrestored', onContextRestored);
        const segs = engine ? engine.getSegments() : workout.segments;
        return mod.createScene3D(canvas, {
          // (test VAM: tu VAM de ahora — la misma que enseña la app —, para la línea dorada «tu VAM» del Estadio)
          workout: { ...workout, segments: segs, vamRef: workout.isTest ? vamNow(getState()).vam : 0 },
          levels: getState().levels,
          quality: visuals.quality,
          reducedMotion: reducedMotion(),
          tvMode: tvOn,
          theme: (sceneThemeId = themePick().id),
          strideBob: visuals.strideBob !== false && sceneThemeId !== 'lucia' && sceneThemeId !== 'respira' && sceneThemeId !== NAVE,   // Lucía te mira de frente: cámara en trípode
          treadmill: getState().treadmill || null,
          onError: () => sceneFail(),
          onMoment: (type, data) => onSceneMoment(type, data),
        });
      })
      .then((ctl) => {
        sceneP = null;
        // (se eligió «Vídeo de YouTube» mientras se creaba: ni se marca como fallida ni se engancha)
        if (ytBg === 'youtube') {
          try { ctl?.destroy?.({ releaseContext: true }); } catch { /* nada */ }
          dropCanvas();
          return;
        }
        if (!ctl || typeof ctl !== 'object') { sceneDead = true; dropCanvas(); return; }
        if (disposed || sceneDead) {
          try { ctl.destroy?.({ releaseContext: true }); } catch { /* nada */ }
          return;
        }
        scene = ctl;
        debugScene();
        // Se eligió otro escenario en Preparación mientras se creaba la escena: se cambia ya, aún oculta
        applySceneTheme();
        attachScene();
      })
      .catch(() => { sceneP = null; sceneFail(); });
  }

  /** Escena lista: en la preparación pinta ~1 s oculta (calienta el postproceso) y se para; en marcha, al HUD. */
  function attachScene() {
    if (!scene || disposed) return;
    cancel(preT);
    preT = null;
    if (!liveMounted()) {
      preT = later(() => { preT = null; if (!liveMounted()) scall('setRunning', false); respiraPrepare(); }, 1200);
      return;
    }
    if (sceneCanvas && sceneCanvas.parentNode !== refs.world) refs.world.replaceChildren(sceneCanvas);
    if (sceneAttached) return;
    sceneAttached = true;
    scall('setRunning', true);
    scall('setTvMode', tvOn);
    scall('resize');
    setupScene();
  }

  /** Solo con ?debug3d=1: registra las llamadas a la escena en window.__brScene (verificación en el navegador). */
  function debugScene() {
    try {
      if (!/[?&]debug3d=1(?:&|$)/.test(globalThis.location?.search || '')) return;
      const log = { calls: [], counts: {}, scene, hudRects: () => collectHudRects() };
      for (const fn of ['setState', 'setBeat', 'event', 'setGhost', 'setAnalyser', 'setHudRects', 'setTvMode', 'setStrideBob', 'setTheme', 'setLayout', 'setRunning', 'resize', 'destroy']) {
        const orig = scene[fn];
        if (typeof orig !== 'function') continue;
        scene[fn] = (...args) => {
          log.counts[fn] = (log.counts[fn] || 0) + 1;
          if (fn !== 'setState' && fn !== 'setBeat') {
            log.calls.push({ fn, args: fn === 'setHudRects' ? [`${args[0]?.length} rects`] : args, t: Math.round(performance.now()), pos: sceneFeed?.s?.totalElapsed });
            if (log.calls.length > 300) log.calls.shift();
          }
          return orig.apply(scene, args);
        };
      }
      globalThis.__brScene = log;
    } catch { /* depuración opcional */ }
  }

  /** La ayuda para respirar se deja montada (Lucía y su anillo) mientras te preparas: luego se abre al instante. */
  function respiraPrepare() {
    if (respiraOn && themePick().id !== 'respira' && themePick().id !== NAVE && scene && !disposed && ytBg !== 'youtube') { try { scene.prepareAside?.('respira')?.catch?.(() => {}); } catch { /* se intentará al abrirla */ } }
  }

  function setupScene() {
    // (el escenario ya llega en createScene3D({ theme }); si falló y el núcleo cayó a 'blank', no se reintenta aquí)
    // §15.3: nada de máscaras que recorten el fondo — los rectángulos del HUD son solo información de composición
    scall('setLayout', { dim: 0 });
    scall('setStrideBob', visuals.strideBob !== false && sceneThemeId !== 'lucia' && sceneThemeId !== 'respira' && sceneThemeId !== NAVE);
    if (ghost) scall('setGhost', { trace: ghost.trace, label: ghost.label });
    if (engine) feedScene(engine.getState());
    lastAnalyser = undefined;
    syncAnalyser();
    computeDrops();
    pushHudRects();
    startSceneLoop();
    later(respiraPrepare, 1500);
    // ventana 3D (laboratorio): se enciende con la escena, sin depender de la cámara ni de «Sigue tu cabeza»
    scall('setHeadWindow', headWindowWanted(), headWindowGainPref());
    startHead();
    // Fundido de entrada cuando la escena ya pinta (dos fotogramas): el 2D queda debajo como respaldo
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!scene || disposed || !root) return;
      sceneOn = true;
      if (!sceneCanvas?.dataset.lost) root.classList.add('has-3d');
      scheduleHudRects();
    }));
  }

  /**
   * Perspectiva acoplada a la cabeza (beta): con «Sigue tu cabeza» activado en Ajustes, la escena 3D se recoloca con tu
   * cabeza (ARKit en la app nativa; la web no abre cámara ni <video>). Solo con la clase en marcha; se para en pausa y
   * al final.
   */
  function startHead() {
    if (!scene || disposed || reducedMotion()) return;
    if (engine && engine.getState().status !== 'running') return;
    import('../player/headtrack.js').then((m) => {
      syncHeadBtn(m);
      // con la Ventana 3D activada la cabeza se sigue sola: no hace falta activar además «Sigue tu cabeza»
      if (!scene || disposed || !(m.headTrackOn() || m.headWindowOn())) return;
      const onlyWindow = !m.headTrackOn();
      if (!head) {
        head = m.createHeadTracker({
          onState: (st, why) => {
            // solo con la ventana y sin app nativa no hay aviso: la ventana se ve igual, quieta
            if (st === 'error' && !headWarned && !(onlyWindow && why === 'unsupported')) {
              headWarned = true;
              const msg = why === 'unsupported'
                ? (isNative() ? 'Para seguir tu cabeza, actualiza la app de RITMUP' : '«Sigue tu cabeza» solo funciona en la app de RITMUP')
                : why === 'audio' ? 'He apagado «Sigue tu cabeza» para que suenen la música y el coach'
                  : why === 'denied' ? 'Sin permiso de cámara: actívalo en Ajustes › RITMUP para seguir tu cabeza'
                    : 'No he podido seguir tu cabeza en esta clase';
              toast(msg, { icon: 'info', duration: 4500 });
            }
          },
        });
      }
      scall('setHead', (now) => head?.pose(now) ?? null);
      scall('setHeadWindow', m.headWindowOn(), m.headWindowGain());   // ventana 3D (laboratorio): solo actúa en Modo visión
      head.start();
    }).catch(() => {});
  }

  function stopHead() {
    try { head?.stop(); } catch { /* nada */ }
  }

  /**
   * Fluidez del escenario, para el diagnóstico (Perfil › Acerca de › Diagnóstico › Copiar). Cada 3 s con la clase en marcha
   * se lee lo que mide el núcleo 3D (imágenes por segundo reales y peldaño de calidad) y al acabar queda UNA línea:
   * mundo, media, mínimo, qué parte de la clase fue por debajo de 45, calidad final y cuántas veces cambió. Solo en
   * este dispositivo; no pinta nada en la clase ni toca el audio.
   */
  function sceneFpsSample(s) {
    if (!scene || !s || s.status !== 'running') return;
    const now = Date.now();
    const st = cache.fpsSt || (cache.fpsSt = { at: 0, n: 0, sum: 0, min: 999, low: 0, q: '', changes: 0, dpr: 0, theme: '' });
    if (now - st.at < 3000) return;
    st.at = now;
    const i = scene.getInfo?.();
    const fps = Number(i?.fps) || 0;
    if (!(fps > 0)) return;
    st.n++; st.sum += fps;
    if (fps < st.min) st.min = fps;
    if (fps < 45) st.low++;
    const q = i.rung || i.quality;      // el peldaño distingue las resoluciones de un mismo nivel («nitido·26», «high»…)
    if (q && q !== st.q) { if (st.q) st.changes++; st.q = q; }
    st.dpr = Number(i.dpr) || 0; st.out = Number(i.outDpr) || st.dpr; st.theme = i.theme || '';
  }
  function sceneFpsReport() {
    const st = cache.fpsSt;
    if (!st || st.n < 5 || st.done) return;
    st.done = true;
    diagMark('escena', {
      mundo: st.theme || '?', fps: Math.round(st.sum / st.n), min: Math.round(st.min), bajo45: `${Math.round((st.low / st.n) * 100)}%`,
      calidad: st.q || '?', cambios: st.changes, dpr: st.dpr, salida: st.out,
    });
  }

  /** Pose filtrada de tu cabeza para quien la quiera además del núcleo (Lucía: te acercas ⇒ la cámara se acerca). */
  function headPoseNow(ms) {
    return head ? head.pose(ms) : null;
  }

  /** Botón de la clase: solo donde la app puede seguir la cabeza; marcado si está encendido. */
  function syncHeadBtn(m) {
    const b = root?.querySelector('[data-act="head"]');
    if (!b) return;
    const ok = !!m.headSource() && !!scene && !reducedMotion();
    const on = m.headTrackOn();
    b.hidden = !ok;
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', on ? 'Dejar de seguir tu cabeza' : 'Seguir tu cabeza');
  }

  /** Apaga o enciende «Sigue tu cabeza» en mitad de la clase (hay veces que marea): es el mismo ajuste de Perfil. */
  function toggleHead() {
    import('../player/headtrack.js').then((m) => {
      if (!root || disposed) return;
      const on = !m.headTrackOn();
      m.setHeadTrackOn(on);
      if (on) { headWarned = false; startHead(); }
      else if (!m.headWindowOn()) stopHead();      // la Ventana 3D sigue necesitando la cabeza
      syncHeadBtn(m);
      toast(on ? 'Sigo tu cabeza' : 'Ya no sigo tu cabeza', { icon: 'info', duration: 2200 });
    }).catch(() => {});
  }

  /** Escenario de esta clase: elección de Preparación › preferencia de Perfil ('auto' = según el tipo de clase). */
  function themePick() {
    const r = resolveTheme(visuals.theme, workout, sessionTheme);
    // Mundo box (laboratorio): la clase con AMRAP va en el box, salvo que elijas otro mundo a mano para esta clase
    if (boxWanted() && r.id !== 'box') return { id: 'box', auto: true, reason: 'AMRAP' };
    // La pantalla de respirar no lleva ni el test VAM (manda en subir el escalón) ni «Ruta real»: con Lucía
    if (r.id === 'respira' || r.id === NAVE) return respiraFits ? r : { ...r, id: 'lucia' };
    // El Plató 360 elegido (en Perfil o en Preparación) manda sobre los interruptores del laboratorio que vienen debajo
    if (r.id === 'plato') return r;
    // Ventana 3D activada (laboratorio): la clase va en Modo visión, que es donde existe, aunque en Perfil tengas otro
    // mundo. Se respeta el mundo propio de la clase (test, carrera, especiales) y el que elijas a mano para esta clase
    // Modo retransmisión: la clase va en el Estadio (de noche), salvo mundo propio de la clase o elección a mano
    // (el Estadio con Lucía elegido en Perfil también es un estadio: se queda)
    if (bcast && r.id !== 'estadio' && r.id !== 'estadio-lucia' && (sessionTheme == null || sessionTheme === AUTO_THEME)
      && resolveTheme(AUTO_THEME, workout).id === 'vision') return { id: 'estadio', auto: true, reason: 'Retransmisión' };
    if (r.id !== 'vision' && headWindowWanted() && (sessionTheme == null || sessionTheme === AUTO_THEME)
      && resolveTheme(AUTO_THEME, workout).id === 'vision') return { id: 'vision', auto: true, reason: 'Ventana 3D' };
    // Costa nuevo (laboratorio): la clase va en la Costa (con el interruptor es el paseo a la hora dorada), salvo mundo
    // propio de la clase (test, carrera, especiales) o elección a mano para esta clase
    // Lucía nueva (laboratorio): la clase va con Lucía (con el interruptor, su cuerpo nuevo), salvo mundo propio de la
    // clase o elección a mano para esta clase. Va antes que el Costa nuevo: con los dos activados, manda Lucía
    if (luciaLabOn() && r.id !== 'lucia' && (sessionTheme == null || sessionTheme === AUTO_THEME)
      && resolveTheme(AUTO_THEME, workout).id === 'vision') return { id: 'lucia', auto: true, reason: 'Lucía nueva' };
    if (r.id === 'lucia' && luciaLabOn()) return r;
    if (costaLabOn() && r.id !== 'costa' && (sessionTheme == null || sessionTheme === AUTO_THEME)
      && resolveTheme(AUTO_THEME, workout).id === 'vision') return { id: 'costa', auto: true, reason: 'Costa nuevo' };
    return r;
  }

  /** Lucía nueva (Perfil › Pantalla de entreno › Laboratorio): misma clave que settings.js y themes/lucia.js. */
  function luciaLabOn() {
    try { return localStorage.getItem('ritmup.lucia.modelo') === '6'; } catch { return false; }
  }

  /** Costa nuevo (Perfil › Pantalla de entreno › Laboratorio): misma clave que settings.js y themes/costa.js. */
  function costaLabOn() {
    try { return localStorage.getItem('ritmup.costa2') === 'on'; } catch { return false; }
  }

  /** Modo retransmisión (Perfil › Pantalla de entreno › Laboratorio): misma clave que themes/estadio/noche.js. */
  function bcastOn() {
    try { return localStorage.getItem('ritmup.retransmision') === 'on'; } catch { return false; }
  }

  /** ¿Lucía corre en esta escena? (su mundo, o el Estadio con Lucía): recibe la voz y su final es de cine. */
  function luciaInScene() {
    return sceneThemeId === 'lucia' || sceneThemeId === 'estadio-lucia' || sceneThemeId === 'plato' || sceneThemeId === 'respira' || sceneThemeId === NAVE;
  }

  /** Mundo box de las AMRAP (Perfil › Pantalla de entreno › Laboratorio; misma clave que ../screens/settings.js). */
  function boxLabOn() {
    try { return localStorage.getItem('ritmup.box') === 'on'; } catch { return false; }
  }
  /** ¿Esta clase va en el box? Interruptor activado, la clase tiene un bloque AMRAP y no se ha elegido otro mundo a mano. */
  function boxWanted() {
    return boxLab && (sessionTheme == null || sessionTheme === AUTO_THEME) && !!workout?.segments?.some((g) => g && g.amrap);
  }
  /** Guía de respiración (Perfil › Pantalla de entreno › Laboratorio): misma clave que ../screens/settings.js. */
  function breathGuideOn() {
    try { return localStorage.getItem('ritmup.breath') === 'on'; } catch { return false; }
  }
  /** Tu ritmo de respirar, guardado en el móvil: se mide una vez y vale para todas las clases (js/training/breath.js). */
  function breathMineLoad() {
    try { return breathMineClean(JSON.parse(localStorage.getItem('ritmup.breath.mine') || '{}')); } catch { return {}; }
  }
  /**
   * El patrón de ahora. Parte del tuyo (o del de serie, si no se ha medido) y, con la pantalla de respirar, al cambiar el
   * esfuerzo no salta: va de paso en paso, uno al cambiar y otro cada poco (breathGap), para que te dé tiempo a seguirlo.
   */
  function breathNow(seg, t) {
    const goal = breathGoal(seg.zone, breathMine);
    if (!respira || !breathCur) { if (breathCur?.p !== goal) breathCur = { p: goal, goal, at: t }; return goal; }
    const turn = breathCur.goal !== goal;
    if (breathCur.p !== goal && (turn || Math.abs(t - breathCur.at) >= breathGap(breathCur.p, goal))) breathCur = { p: breathStep(breathCur.p, goal), goal, at: t };
    else if (turn) breathCur.goal = goal;
    return breathCur.p;
  }
  /** El mismo, con lo que dura: con tu ritmo medido, el tuyo exacto (own); en serie o de camino a otro, el de las pisadas. */
  function breathPace(seg, t, spm) {
    const p = breathNow(seg, t), n = p === breathGoal(seg.zone, breathMine) ? breathOwn(seg.zone, breathMine) : null;
    return { p, own: !!n, per: n ? n * 60 / spm : breathPeriodSec(p, spm) };
  }
  /** Cuatro toques a la par: este es tu ritmo en este esfuerzo. Desde ya, y para las próximas clases. */
  function breathLearn(per) {
    const s = engine?.getState(), seg = s?.segment;
    if (!seg) return;
    const live = speedTrack ? Number(speedTrack.view(Date.now())?.cadence) || 0 : 0;
    breathMine = { ...breathMine, [breathGroup(seg.zone)]: breathFromPeriod(per, breathCadence(live, s.currentSpeed || seg.speed)) };
    try { localStorage.setItem('ritmup.breath.mine', JSON.stringify(breathMine)); } catch { /* vale para esta clase */ }
    breathCur = null; cache.rsEv = '';
    respiraSync(s);
  }
  /** Para el latido del punto (cambio de ritmo, pausa o fin). */
  function breathStop() {
    for (const a of breathAnims) { try { a.cancel(); } catch { /* ya parada */ } }
    breathAnims = [];
  }
  /**
   * Guía de respiración, en cada tic: el patrón del tramo («2 · 3» = coge aire en dos pasos, suéltalo en tres), un punto
   * que se hincha al coger aire y se encoge al soltarlo al ritmo de tu cadencia (la del reloj; si no llega, estimada por
   * la velocidad), y la voz de la coach cuando el patrón cambia. El reloj no mide la respiración: esto guía, no comprueba.
   */
  function breathTick(s) {
    const els = [refs.breath, refs.breath2].filter(Boolean);
    const seg = s?.segment;
    if (s?.status !== 'running' || !seg || workout.isTest) {
      if (cache.brKey) { cache.brKey = ''; cache.brPat = null; breathStop(); for (const el of els) el.hidden = true; }
      return;
    }
    const p = breathNow(seg, Number(s.totalElapsed) || 0);
    cache.brPat = p;   // lo lee también el marcador de Lucía (luciaSync)
    const spm = breathCadence(speedTrack ? Number(speedTrack.view(Date.now())?.cadence) || 0 : 0, s.currentSpeed);
    const per = breathPeriodSec(p, spm);
    // (el ritmo se rehace solo si cambia de verdad: la cadencia del reloj baila un par de pasos)
    const key = `${p.id}:${Math.round(per * 10)}`;
    if (cache.brKey !== key) {
      cache.brKey = key;
      breathStop();
      const split = breathSplit(p);
      for (const el of els) {
        el.hidden = false;
        el.setAttribute('aria-label', breathText(p));
        const pat = el.querySelector('.hud-breath__pat');
        if (pat && pat.textContent !== p.label) pat.textContent = p.label;
        const dot = el.querySelector('.hud-breath__dot');
        if (dot && !reducedMotion() && typeof dot.animate === 'function') {
          try {
            breathAnims.push(dot.animate(
              [{ transform: 'scale(.45)', opacity: 0.55 }, { transform: 'scale(1)', opacity: 1, offset: split }, { transform: 'scale(.45)', opacity: 0.55 }],
              { duration: Math.max(600, per * 1000), iterations: Infinity, easing: 'ease-in-out' },
            ));
          } catch { /* sin animación: queda el patrón escrito */ }
        }
      }
      if (!respiraOpen) sceneEvent('breath', { id: p.id, in: p.in, out: p.out, per: Math.round(per * 100) / 100 });      // (abierta la de respirar, se lo manda respiraSync)
    }
    const t = Number(s.totalElapsed) || 0;
    // (con la ayuda a un toque no se dice: se ve, y Nacho no quiere la respiración por encima de la música)
    if (!respira && breathShouldSpeak(breathSt, p, { t, segElapsed: Number(s.segElapsed) || 0, segSec: Number(seg.sec) || 0 })) {
      breathSt = breathSpoken(breathSt, p, t);
      coachCall('say', 'breath', { id: p.id });
    }
  }
  function respiraBtnHtml() {
    return `<button class="rs-btn" data-act="respira" aria-pressed="false" aria-label="Ayuda para respirar">
      <svg class="rs-btn__l" viewBox="0 0 34 34" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 4.5v10.2M17 14.7l-3.4 2.9M17 14.7l3.4 2.9"/><path d="M13.6 10.4c0-1.7-2.4-2.3-3.7-.6C6.700 14 4.500 19.500 4.500 24.600c0 3.600 2.200 4.900 5 4 3-.9 4.100-2 4.100-4.700z"/><path d="M20.400 10.400c0-1.700 2.400-2.300 3.700-.6 3.200 4.200 5.400 9.700 5.400 14.800 0 3.600-2.200 4.900-5 4-3-.9-4.100-2-4.100-4.700z"/></svg>
      <svg class="rs-btn__x" viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M6 6l14 14M20 6L6 20"/></svg>
    </button>
    <button class="rs-adj" data-dir="-1" aria-label="Bajar 0,1 km/h">${icon('minus', 34, { stroke: 2.6 })}</button>
    <button class="rs-adj rs-adj--plus" data-dir="1" aria-label="Subir 0,1 km/h">${icon('plus', 34, { stroke: 2.6 })}</button>`;
  }
  /**
   * Elegida como mundo: se abre en cuanto la escena está y se queda toda la clase. Si el 3D se cae (el núcleo pasa a
   * Grafito), vuelve el marcador de siempre: nunca una pantalla a medias.
   */
  function respiraWorldSync() {
    if (!respiraWorld || !respira || !root || finale) return;
    const on = !!scene && sceneAttached && scene.getTheme?.() === (respiraMini ? NAVE : 'respira');
    if (on === respiraOpen) return;
    respiraOpen = on;
    root.classList.toggle('is-respira', on);
    respira.show(on);
    cache.rsEv = cache.brKey = '';
    scheduleHudRects();
  }
  /** Abre o cierra la ayuda para respirar. El mundo se aparca y vuelve tal cual; la clase, la voz y la música siguen igual. */
  async function respiraSet(open, { now = false } = {}) {
    if (respiraWorld) {      // no hay otro mundo debajo: solo se aparta lo que se lee, para el final
      if (!open && respira && root) { respiraOpen = false; root.classList.remove('is-respira'); respira.show(false); }
      return;
    }
    if (!respira || !scene || !root || typeof scene.setAside !== 'function') return;
    if (open === respiraOpen || (respiraBusy && !now)) return;
    respiraBusy = true;
    respiraOpen = open;
    const r0 = root;
    root.querySelector('.rs-btn')?.setAttribute('aria-pressed', String(open));
    root.querySelector('.rs-btn')?.setAttribute('aria-label', open ? 'Cerrar la ayuda para respirar' : 'Ayuda para respirar');
    try {
      if (!now) { r0.classList.add('is-rs-swap'); await new Promise((ok) => { later(ok, reducedMotion() ? 10 : 200); }); }
      if (disposed || root !== r0) return;
      const ok = await scene.setAside(open ? 'respira' : null);
      if (disposed || root !== r0) return;
      const on = open && ok && respiraOpen;      // (si la clase acabó mientras se abría, manda el final)
      if (open && !on) respiraOpen = false;
      r0.classList.toggle('is-respira', on);
      respira?.show(on);
      cache.rsEv = cache.brKey = '';
      if (engine) respiraSync(engine.getState());
      scheduleHudRects();
    } catch (err) { respiraOpen = false; r0.classList.remove('is-respira'); respira?.show(false); reportOnce(err); } finally {
      respiraBusy = false;
      r0.classList.remove('is-rs-swap');
    }
  }
  /** Lo mismo que calcula el marcador de siempre (pulso, estado, distancia…), para la ayuda. También cerrada: va guardando tu pulso. */
  function respiraSync(s) {
    const seg = s.segment;
    if (!seg || !respira) return;
    respiraWorldSync();
    const p = getState().profile || {};
    const pb = refs.pulse;
    const bpm = pb && !pb.hidden ? Number(refs.pulseNum?.textContent) || 0 : 0;
    const at = Number(s.totalElapsed) || 0;
    if (!respiraOpen && cache.rsAt != null && Math.abs(at - cache.rsAt) < 2) return;
    cache.rsAt = at;
    if (!cache.rsSeed) {      // al retomar una clase, su línea de pulso sigue donde iba
      cache.rsSeed = 1;
      try { if (at > 30) respira.seed(nb.hrFields({ startedAt: s.startedAt, endedAt: Date.now(), skips, timeline }, p)?.hrSeries); } catch { /* empieza ahora */ }
    }
    const list = engine.getSegments();   // con las velocidades de ahora (lo que hayas tocado o corregido el pulso)
    const zones = hrZones(p.hrMax || hrMaxFromAge(p.age || 46), p.hrRest);
    // el rango que toca: el mismo mínimo y máximo del marcador de siempre. En carrera, de tu máxima − 8 a tu máxima
    // (y hasta que la guía sabe con qué pulso llegarías a la meta, ni alto ni bajo: «Carrera»)
    const racing = !!(race && seg.race), top = p.hrMax || hrMaxFromAge(p.age || 46);
    let target = null;
    try { target = racing ? { min: top - 8, max: top } : segHrTarget(seg); } catch { target = null; }
    // el rango de cada bloque, para su gráfica: en carrera no hay mínimo que cumplir (de tu zona 2 a tu máxima)
    const goalOf = (i) => { const g = list[i]; if (!g) return null; try { return race && g.race ? { min: zones[1].min, max: top, open: true } : segHrTarget(g); } catch { return null; } };
    const st = racing && (!raceView || pb?.dataset.st === 'wait') ? 'race' : pb?.dataset.st || 'wait';
    // AMRAP: «lo que queda» y «lo que viene» son los de la parte en curso (trabajo o recupera), no los del bloque
    const am = s.status !== 'finished' ? s.amrap : null;
    const nx = am && am.capLeft > am.phaseLeftSec ? { speed: am.nextSpeed, zone: am.nextZone } : s.nextSegment;
    const res = !am && boxRes && performance.now() < boxRes.until ? { rounds: boxRes.data.rounds, extraM: boxRes.data.extraM, record: boxRes.isRecord } : null;
    const speed = s.currentSpeed || seg.speed;
    const live = speedTrack ? Number(speedTrack.view(Date.now())?.cadence) || 0 : 0;
    const zone = bpm ? clamp(hrZoneOf(bpm, p) || 1, 1, 5) : 0;
    // tu ritmo se mide en suave, corriendo y con tramo por delante; nunca en mitad de lo fuerte, que es cuando abres la ayuda
    const easy = breathGroup(seg.zone) === 'easy' && speed >= 6 && !racing;
    const spm = breathCadence(live, speed), pace = breathPace(seg, at, spm), pat = pace.p;
    respira.update({
      easy, learn: !respiraMini && easy && !am && !breathMine.easy && (Number(s.segRemaining) || 0) > 30, rate: Math.round(60 / pace.per),
      list, segs: list, total: list.reduce((a, g) => a + (Number(g.sec) || 0), 0), index: s.segIndex, at,
      left: am ? Math.min(am.phaseLeftSec, am.capLeft) : s.segRemainingReal ?? s.segRemaining, amrap: am, result: res, running: s.status === 'running',
      speed, spm,
      hr: bpm, st, zone, target, goal: goalOf(s.segIndex), goalOf, zones, race: racing,
      km: refs.km?.textContent || fmt.km(s.distanceKm),
      next: nx ? { speed: nx.speed, color: zoneColor(nx.zone) } : null, incline: Number(seg.incline) || 0,
    });
    cache.rsHigh = bpm > 0 && st === 'high';
    if (respiraMini && respiraWorld) naveCalm(s, seg, bpm);
    if (!respiraOpen) return;
    // a la Lucía de la ayuda: el patrón del tramo, tu pulso y tu cadencia (en los mundos sin Lucía nadie más se lo manda)
    const mute = respira.learning();
    const key = `${mute ? 'mide' : pat.id}:${bpm}:${zone}:${live}`;
    cache.rsN = (cache.rsN || 0) + 1;
    if (cache.rsEv === key && cache.rsN % 16) return;
    cache.rsEv = key;
    if (respiraMini) {      // los cambios de plano, como en los demás mundos de Lucía ('ritmup.lucia.shots' = 'off' deja la cámara fija)
      let off = false;
      try { off = globalThis.localStorage?.getItem('ritmup.lucia.shots') === 'off'; } catch { off = false; }
      sceneEvent('shots', { on: !off });
    }
    sceneEvent('breath', mute ? { per: 0 } : { id: pat.id, in: pat.in, out: pat.out, own: pace.own, per: Math.round(pace.per * 100) / 100 });
    sceneEvent('hr', { bpm, zone, hrMax: Number(p.hrMax) || 0, st: bpm ? pb?.dataset.st || '' : '' });
    sceneEvent('cadence', { spm });
  }
  /** «Mira cómo baja el pulso»: solo si baja de verdad (12 ppm o más desde el pico del tramo fuerte), una vez por clase. */
  function naveCalm(s, seg, bpm) {
    if (cache.nvDone || !bpm || s.status !== 'running') return;
    const at = Number(s.totalElapsed) || 0, hard = seg.zone === 'fast' || seg.zone === 'sprint';
    if (hard) { cache.nvTop = Math.max(cache.nvTop || 0, bpm); cache.nvAt = at; return; }
    if (!cache.nvTop || seg.zone === 'run') return;
    if (at - cache.nvAt < 2) cache.nvTop = Math.max(cache.nvTop, bpm);
    if (at - cache.nvAt > 100) { cache.nvTop = 0; return; }
    if (at > 480 && at - cache.nvAt > 25 && cache.nvTop - bpm >= 12 && (Number(s.segRemaining) || 0) > 22) { cache.nvDone = true; coachCall('say', 'hrNote', { cue: 'navepulso' }); }
  }
  /** Mundo Lucía: la coach (una robot) corre de frente en el centro de la pantalla, así que la clase lleva un marcador
   *  compacto que deja libre el centro. Con YouTube o sin 3D no hay mundo: el marcador de siempre.
   *  El Costa nuevo (laboratorio) lleva el mismo marcador: el paseo se ve entero, con la gente y los coches. */
  function luciaHudOn() {
    try {
      const id = themePick().id;
      // (y el Estadio con Lucía: corre en el centro, así que lleva SIEMPRE el de Lucía, también con el Modo retransmisión;
      // Nacho, 10 dic: «quiero el marcador de la nave industrial», no el de televisión)
      return (id === 'lucia' || (id === 'costa' && costaLabOn()) || id === 'estadio-lucia' || id === 'plato') && !ytLive && visuals.quality !== 'off';
    } catch { return false; }
  }
  /** Marcador de Lucía: lo mismo que ve el HUD de siempre (se leen sus textos), y tu pulso para la robot (su avatar). */
  function luciaSync(s) {
    if (!luciaMk) return;
    const seg = s.segment;
    if (!seg) return;
    const segs = engine ? engine.getSegments() : (workout.segments || []);
    const nx = segs[s.segIndex + 1] || null;
    const pb = refs.pulse;
    const bpm = pb && !pb.hidden ? Number(refs.pulseNum?.textContent) || 0 : 0;
    let z = 0;
    if (bpm > 0) {
      if (cache.lxZb !== bpm) { cache.lxZb = bpm; try { cache.lxZ = hrZoneOf(bpm, getState().profile || {}); } catch { cache.lxZ = 0; } }
      z = cache.lxZ || 0;
    }
    let obj = '';
    try { const t = hrTargetForZone(seg.zone, getState().profile || {}); if (t && t.min > 0 && t.max > 0) obj = `obj. ${t.min}–${t.max}`; } catch { /* sin objetivo */ }
    const name = seg.stage > 0 ? `Escalón ${seg.stage}` : (seg.label || zoneName(seg.zone));
    // el pulso grande del HUD de siempre ya sabe si vas en zona, alto o bajo (y lo del test VAM y la carrera): se lee tal cual
    const shown = !!pb && !pb.hidden;
    const pulse = shown ? {
      st: pb.dataset.st || 'wait', text: refs.pulseSt?.textContent || '', obj: refs.pulseObj?.textContent || '',
      b0: pb.style.getPropertyValue('--b0'), bw: pb.style.getPropertyValue('--bw'), m: pb.style.getPropertyValue('--m'), tz: pb.style.getPropertyValue('--tz'),
    } : null;
    luciaMk.update(luciaHudModel(s, {
      title: workout.title || '', n: segs.length, elapsed: refs.elapsed?.textContent || '', remaining: refs.remaining?.textContent || '',
      total: s.totalSec || workout.totalSec || 1, zoneName: name, pace: refs.pace?.textContent || '–:––',
      incl: (refs.incline?.textContent || '').replace(/^[·\s]+/, '').trim(),
      next: nx ? { zone: nx.zone, speed: nx.speed, sec: nx.sec } : null,
      km: refs.km?.textContent || fmt.km(s.distanceKm), kcal: refs.kcal?.textContent || '0',
      hr: bpm, hrZone: z, hrObj: obj, np: appMusic && musicOn ? (refs.npTxt?.textContent || '') : '', pulse,
      // guía de respiración: el patrón del tramo va en su marcador (y ella respira a ese ritmo con el evento 'breath')
      breath: breathOn && cache.brPat ? { label: cache.brPat.label, in: cache.brPat.in, out: cache.brPat.out } : null,
    }));
    // tu pulso, a la escena: Lucía lo lleva en el pecho, respira y se cansa contigo (se reenvía cada pocos segundos).
    // Va con `zone` y `hrMax`: el pulso grande manda otro 'hr' { bpm, min, max } (franja objetivo) y no deben pisarse.
    cache.lxN = (cache.lxN || 0) + 1;
    const st = pulse && bpm > 0 ? pulse.st : '';
    const key = `${bpm}:${z}:${st}`;
    if (cache.lxHr !== key || cache.lxN % 12 === 0) { cache.lxHr = key; sceneEvent('hr', { bpm, zone: z, hrMax: Number(getState().profile?.hrMax) || 0, st }); }
    // … y tu cabeza, si la app la sigue: en este mundo, acercarte a la pantalla acerca la cámara a Lucía
    if (cache.lxN % 12 === 1) {
      sceneEvent('head', { pose: headPoseNow });
      // cambios de plano (perfil, pies, tres cuartos): encendidos de serie; 'ritmup.lucia.shots' = 'off' deja la cámara fija
      let shotsOff = false;
      try { shotsOff = globalThis.localStorage?.getItem('ritmup.lucia.shots') === 'off'; } catch { shotsOff = false; }
      sceneEvent('shots', { on: !shotsOff });
    }
    // … y tu cadencia, si el Watch la mide (la misma del chip «172 p/min»): Lucía pisa a tu ritmo, no al de una fórmula
    const spm = speedTrack ? Number(speedTrack.view(Date.now())?.cadence) || 0 : 0;
    if (spm > 0 && (cache.lxCad !== spm || cache.lxN % 4 === 0)) { cache.lxCad = spm; sceneEvent('cadence', { spm }); }
  }
  /** ¿Lleva el marcador del box? (con vídeo de YouTube o sin 3D no hay mundo: el marcador de siempre). */
  function boxHudOn() {
    return boxWanted() && !ytLive && visuals.quality !== 'off';
  }
  /** Marcador del box: lo mismo que ve el motor, más el pulso del HUD de siempre y el resultado del último bloque. */
  function boxSync(s) {
    if (!boxHud) return;
    const pb = refs.pulse;
    const bpm = pb && !pb.hidden ? Number(refs.pulseNum?.textContent) || 0 : 0;
    let z = 0;
    if (bpm > 0) {
      if (cache.bxZb !== bpm) { cache.bxZb = bpm; try { cache.bxZ = hrZoneOf(bpm, getState().profile || {}); } catch { cache.bxZ = 0; } }
      z = cache.bxZ || 0;
    }
    const res = !s.amrap && boxRes && performance.now() < boxRes.until ? boxRes : null;
    const m = boxHudModel(s, { title: workout.title || '', hr: bpm || null, hrZone: z || null, result: res ? res.data : null, record: res && res.isRecord ? 'new' : null, recordText: res ? res.bestText : '', first: !!res?.first });
    if (s.status === 'paused' && m.mode !== 'result') m.live = 'EN PAUSA';
    boxHud.update(m);
    const resOn = m.mode === 'result';
    if (cache.bxRes !== resOn) { cache.bxRes = resOn; root.classList.toggle('is-box-res', resOn); scheduleHudRects(); }
    // dónde acaba la placa (para colocar los avisos de momento debajo y para que el mundo sepa qué queda tapado)
    const bot = Math.round(boxHud.el.offsetTop + boxHud.el.offsetHeight);
    if (bot > 0 && cache.bxBot !== bot) { cache.bxBot = bot; root.style.setProperty('--bx-bottom', `${bot}px`); scheduleHudRects(); }
  }

  /** Marcador de retransmisión (arriba a la izquierda) y perfil de la clase (abajo), como en televisión. */
  function bcastHtml() {
    const segs = workout.segments || [];
    const total = segs.reduce((a, x) => a + (x.sec || 0), 0) || 1;
    const sp = segs.map((x) => x.speed || 0);
    const lo = Math.min(...sp, 99); const hi = Math.max(...sp, 0);
    let acc = 0;
    const bars = segs.map((x) => {
      const l = (100 * acc) / total; const w = (100 * (x.sec || 0)) / total; acc += x.sec || 0;
      const h = hi > lo ? 22 + (78 * ((x.speed || 0) - lo)) / (hi - lo) : 60;
      return `<i style="left:${l.toFixed(3)}%;width:calc(${w.toFixed(3)}% - 1.5px);height:${h.toFixed(1)}%;background:var(--z-${esc(x.zone || 'jog')})"></i>`;
    }).join('');
    return `<section class="bc">
            <div class="bc-adj"><button class="hud-adj bc-adjbtn" data-adj="1" aria-label="Subir 0,1 km/h">${icon('plus', 22, { stroke: 2.6 })}</button><button class="hud-adj bc-adjbtn" data-adj="-1" aria-label="Bajar 0,1 km/h">${icon('minus', 22, { stroke: 2.6 })}</button></div>
            <div class="bc-head"><span class="bc-acc"></span>${wordmarkSvg({ cls: 'bc-logo', label: '' })}<span class="bc-live"><i></i><span class="bc-live__on">EN DIRECTO</span><span class="bc-live__off">EN PAUSA</span></span><span class="bc-clock num" data-ref="bcClock"></span></div>
            <div class="bc-main">
              <div class="bc-row"><span class="bc-spd num" data-ref="bcSpd">0,0</span><span class="bc-unit"><span class="bc-zone" data-ref="bcZone"></span><b>KM/H<span class="bc-incl" data-ref="bcIncl"></span></b></span></div>
              <div class="bc-grid">
                <div class="bc-cell"><div class="bc-lab">RITMO</div><div class="bc-val num"><span data-ref="bcPace">–:––</span><small>/KM</small></div></div>
                <div class="bc-cell"><div class="bc-lab">PULSO</div><div class="bc-val num"><span data-ref="bcHr">–</span><span class="bc-hrz" data-ref="bcHrZ"></span></div></div>
                <div class="bc-cell"><div class="bc-lab">DISTANCIA</div><div class="bc-val num"><span data-ref="bcKm">0,00</span><small>KM</small></div></div>
              </div>
              <div class="bc-hr" data-ref="bcHrLine" data-st="off">
                <div class="bc-hr__top"><i class="bc-hr__dot"></i><b data-ref="bcHrSt">SIN PULSO</b><span class="bc-hr__obj num" data-ref="bcHrObj"></span></div>
                <div class="bc-hr__gauge"><i class="bc-hr__band"></i><i class="bc-hr__mark"></i></div>
                <div class="bc-hr__avg num" data-ref="bcHrAvg"></div>
              </div>
            </div>
            <div class="bc-foot"><span class="bc-seg" data-ref="bcSeg"></span><span class="bc-left num" data-ref="bcLeft"></span><span class="bc-prog"><i data-ref="bcFill"></i></span></div>
            <div class="bc-next"><span>SIGUIENTE</span><i></i><b data-ref="bcNext">—</b></div>
            <div class="bc-tags"><span class="bc-tag bc-tag--incl" data-ref="bcInclTag" hidden></span><span class="bc-tag bc-tag--ghost" data-ref="bcGhost" hidden></span></div>
          </section>
          <section class="bc-prof" aria-hidden="true">
            <div class="bc-prof__head"><span class="bc-acc"></span><b>PERFIL DE LA CLASE</b><span data-ref="bcProfSeg"></span></div>
            <div class="bc-prof__body"><div class="bc-prof__bars">${bars}<span class="bc-prof__done" data-ref="bcDone"></span><span class="bc-prof__cur" data-ref="bcCur"></span></div>
              <div class="bc-prof__ax num"><span>0:00</span><span data-ref="bcProfNow">0:00</span><span>${fmt.clock(Math.round(total))}</span></div></div>
          </section>`;
  }

  /** Lleva al marcador de retransmisión los mismos datos que el HUD (sin duplicar cálculos). */
  function bcSync(s) {
    const seg = s.segment;
    if (!refs.bcSpd || !seg) return;
    setText('bcSpd', fmt.speed(s.currentSpeed));
    const name = seg.stage > 0 ? `Escalón ${seg.stage}` : (seg.label || zoneName(seg.zone));
    setText('bcZone', String(name).toUpperCase());
    setText('bcPace', refs.pace?.textContent || '–:––');
    bcPulse();
    // inclinación actual (junto a km/h) y aviso de cambio de inclinación (el mismo texto del HUD de siempre)
    const inc = (refs.incline?.textContent || '').replace(/^[·\s]+/, '').trim();
    setText('bcIncl', inc ? ` · ${inc.toUpperCase()}` : '');
    const ib = refs.incl;
    const incOn = !!ib && !ib.hidden && !!(refs.inclTxt?.textContent);
    if (refs.bcInclTag) {
      if (refs.bcInclTag.hidden === incOn) refs.bcInclTag.hidden = !incOn;
      if (incOn) setText('bcInclTag', `${refs.inclTxt.textContent} ${refs.inclCd?.textContent || ''}`.trim().toUpperCase());
    }
    // fantasma (tu mejor marca): «+35 m» → chip
    const gh = refs.ghost;
    const ghOn = !!gh && !gh.hidden && !!gh.textContent;
    if (refs.bcGhost) {
      if (refs.bcGhost.hidden === ghOn) refs.bcGhost.hidden = !ghOn;
      if (ghOn) setText('bcGhost', `RÉCORD ${gh.textContent}`.toUpperCase());
    }
    setText('bcKm', fmt.km(s.distanceKm));
    const n = workout.segments?.length || 0;
    const segTxt = `${workout.isTest && seg.stage > 0 ? 'TEST VAM' : `TRAMO ${s.segIndex + 1}/${n}`} · ${String(name).toUpperCase()}`;
    setText('bcSeg', segTxt);
    setText('bcProfSeg', `TRAMO ${s.segIndex + 1}/${n}`);
    const am = s.status !== 'finished' ? s.amrap : null;
    if (am) {
      // AMRAP: el marcador lleva la ronda, la fase, lo que queda de ella y el tope (la placa de abajo se recoge)
      const work = am.phase === 'work';
      setText('bcZone', work ? `RONDA ${am.round}` : 'RECUPERA');
      setText('bcSeg', `AMRAP · ${am.rounds} ${am.rounds === 1 ? 'HECHA' : 'HECHAS'} · TOPE ${fmt.clock(Math.max(0, Math.ceil(am.capLeft - 1e-6)))}`);
      setText('bcLeft', amrapLeftText(am).replace(/^quedan /, '').toUpperCase());
      setScale('bcFill', am.phaseLeftM != null ? 1 - am.phaseLeftM / Math.max(1, am.phaseM) : 1 - am.phaseLeftSec / Math.max(1, am.phaseSecTotal));
    } else {
      setText('bcLeft', refs.segLeft?.textContent || '');
      setScale('bcFill', seg.sec ? s.segElapsed / seg.sec : 0);
    }
    setText('bcNext', (refs.nextTxt?.textContent || '').toUpperCase() || '—');
    const d = new Date();
    setText('bcClock', `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
    const pr = clamp(Number(s.progress) || 0, 0, 1);
    const pk = Math.round(pr * 1000) / 10;
    if (cache.bcPk !== pk) {
      cache.bcPk = pk;
      if (refs.bcCur) refs.bcCur.style.left = `${pk}%`;
      if (refs.bcDone) refs.bcDone.style.width = `${pk}%`;
    }
    const ran = Number.isFinite(s.activeSec) ? s.activeSec : s.totalElapsed;
    setText('bcProfNow', fmt.clock(Math.floor(ran + 1e-6)));
  }

  /**
   * Pulso del marcador: el ACTUAL (el del bloque de pulso del HUD, no la media), su zona, el rango objetivo con la barra
   * (banda y marca, mismas variables CSS) y si vas dentro, alto o bajo; la media de la clase aparte. Sin reloj: «SIN PULSO»
   * y el objetivo del tramo.
   */
  function bcPulse() {
    const pb = refs.pulse;
    const line = refs.bcHrLine;
    if (!line) return;
    const live = !!pb && !pb.hidden;
    const bpmTxt = live ? (refs.pulseNum?.textContent || '–') : '–';
    setText('bcHr', bpmTxt);
    const bpm = Number(bpmTxt);
    let z = 0;
    if (bpm > 0) {
      if (cache.bcZb !== bpm) { cache.bcZb = bpm; try { cache.bcZ = hrZoneOf(bpm, getState().profile || {}); } catch { cache.bcZ = 0; } }
      z = cache.bcZ || 0;
    }
    setText('bcHrZ', z ? `Z${z}` : '');
    refs.bcHrZ?.classList.toggle('is-on', !!z);
    const st = live ? (pb.dataset.st || 'wait') : 'off';
    if (line.dataset.st !== st) line.dataset.st = st;
    const stTxt = live ? (refs.pulseSt?.textContent || '') : 'Sin pulso';
    setText('bcHrSt', stTxt.toUpperCase());
    // objetivo: el del bloque de pulso; sin reloj, el del tramo (que el HUD de siempre enseña en «FC»)
    const obj = live ? (refs.pulseObj?.textContent || '') : (refs.hrZone?.textContent && refs.hrZone.textContent !== 'Media' ? `${refs.hrZone.textContent} · ${refs.hr?.textContent || ''}` : '');
    setText('bcHrObj', obj ? `OBJETIVO ${obj}`.toUpperCase() : '');
    // media de la clase (el HUD de siempre la enseña en «FC · Media»)
    setText('bcHrAvg', refs.hrZone?.textContent === 'Media' ? `MEDIA ${refs.hr?.textContent || '–'}` : '');
    if (live) {
      for (const v of ['--b0', '--bw', '--m', '--tz']) {
        const val = pb.style.getPropertyValue(v);
        if (cache[`bcv${v}`] !== val) { cache[`bcv${v}`] = val; line.style.setProperty(v, val); }
      }
    }
  }

  /** Ventana 3D (Perfil › Pantalla de entreno › Laboratorio): mismas claves que js/player/headtrack.js. */
  function headWindowWanted() {
    try { return localStorage.getItem('ritmup.headwindow') === 'on'; } catch { return false; }
  }
  function headWindowGainPref() {
    try {
      const g = Number(localStorage.getItem('ritmup.headwindow.gain'));
      return Number.isFinite(g) && g > 0 ? g : undefined;
    } catch { return undefined; }
  }

  /** Lleva la escena (si existe) al escenario elegido; la API setTheme es asíncrona y nunca lanza aquí. */
  function applySceneTheme() {
    const id = themePick().id;
    if (!scene || id === sceneThemeId) return;
    sceneThemeId = id;
    try { Promise.resolve(scall('setTheme', id)).catch(() => {}); } catch { /* escena sin setTheme */ }
  }

  function sceneFail() {
    sceneDead = true;
    destroyScene();
  }

  /** Momentos de la escena: solo el aura de RÉCORD (halo dorado de la cifra). Nada de "golpes" ni destellos (§15). */
  function onSceneMoment(type, data) {
    if (disposed || !root) return;
    if (type === 'record') root.classList.toggle('is-record', !!data?.on);
  }

  function destroyScene() {
    stopHead();
    stopSceneLoop();
    if (hudRaf) cancelAnimationFrame(hudRaf);
    hudRaf = 0;
    sceneOn = false;
    sceneAttached = false;
    root?.classList.remove('has-3d', 'is-lite');
    const s = scene;
    scene = null;
    if (s) { try { s.destroy({ releaseContext: true }); } catch { /* nada */ } }
    dropCanvas();
  }

  function dropCanvas() {
    const c = sceneCanvas;
    sceneCanvas = null;
    if (!c) return;
    c.removeEventListener('webglcontextlost', onContextLost);
    c.removeEventListener('webglcontextrestored', onContextRestored);
    c.remove();
  }

  // Contexto WebGL perdido (iOS lo hace con poca memoria): fondo 2D al instante; vuelve si se restaura
  function onContextLost() {
    if (sceneCanvas) sceneCanvas.dataset.lost = '1';
    root?.classList.remove('has-3d');
  }

  function onContextRestored() {
    if (sceneCanvas) delete sceneCanvas.dataset.lost;
    if (!scene || !sceneOn || !root) return;
    requestAnimationFrame(() => { if (scene && root && !disposed) root.classList.add('has-3d'); });
    scheduleHudRects();
  }

  /** Estado del motor → escena (cada tick, 4 Hz); se guarda también para interpolar en cada fotograma. */
  function feedScene(s) {
    sceneFeed = { s, at: performance.now() };
    if (!scene) return;
    scall('setState', {
      status: s.status,
      totalElapsed: s.totalElapsed,
      segIndex: s.segIndex,
      segElapsed: s.segElapsed,
      segRemaining: s.segRemaining,
      currentSpeed: s.currentSpeed,
      distanceKm: s.distanceKm,
      rate: Number(s.rate) > 0 ? Number(s.rate) : 1,
    });
    // El box integra él la distancia con la velocidad de la fase: recibe el estado de la AMRAP en cada tick ({} fuera)
    if (sceneThemeId === 'box') scall('event', 'amrap', s.status !== 'finished' && s.amrap ? s.amrap : {});
  }

  function startSceneLoop() {
    if (sceneRaf || !scene || disposed) return;
    sceneRaf = requestAnimationFrame(sceneLoop);
  }

  function stopSceneLoop() {
    if (sceneRaf) cancelAnimationFrame(sceneRaf);
    sceneRaf = 0;
  }

  /** Bucle por fotograma: beat de la música, cuentas atrás 3-2-1, drops, analizador y calidad. */
  function sceneLoop() {
    sceneRaf = 0;
    if (disposed || !scene) return;
    const t = performance.now();
    const f = sceneFeed;
    const running = f?.s?.status === 'running' && !countingDown && !finale;
    if (running) {
      const dt = Math.max(0, (t - f.at) / 1000);
      if (dt < 1.5) { // con datos viejos (JS suspendido) no se dispara nada
        momentCountdown(f.s, dt);
        checkDrops(f.s.totalElapsed + dt);
      }
      if (musicStarted && musicOn && music && npBpm > 0) {
        const ph = Number(mcall('beatPhase'));
        if (Number.isFinite(ph) && ph > 0) scall('setBeat', ph, npBpm);
      }
    }
    if (t - analyserAt > 1000) { analyserAt = t; syncAnalyser(); }
    if (t - sceneInfoAt > 2500) { sceneInfoAt = t; checkLite(); }
    sceneRaf = requestAnimationFrame(sceneLoop);
  }

  /** 'countdown' {n} a 3, 2 y 1 s de cada cambio de tramo (una vez por tramo y número). */
  function momentCountdown(s, dt) {
    if (!s.nextSegment) return;
    const n = Math.ceil(s.segRemaining - dt - 1e-3);
    if (n < 1 || n > 3) return;
    const k = `${s.segIndex}:${n}`;
    if (cdFired.has(k)) return;
    cdFired.add(k);
    sceneEvent('countdown', { n });
  }

  /** Instantes en que la mezcla cae en un drop justo al empezar un tramo (riser-drop o entrada en drop). */
  function computeDrops() {
    const out = [];
    for (const c of musicPlan?.cues || []) {
      if (!c || c.kind === 'intra' || c.change === 'none' || c.change === 'tempo') continue;
      if (c.transition !== 'riser-drop' && c.entry !== 'drop') continue;
      const at = Number(c.atSec);
      if (Number.isFinite(at) && at > 0.5) out.push(at);
    }
    dropTimes = [...new Set(out)].sort((a, b) => a - b);
    dropIdx = -1;
  }

  function checkDrops(pos) {
    if (!dropTimes.length || !musicStarted || !musicOn) { lastPred = pos; return; }
    // Tras un salto (⏭, reanudar tras suspensión) se reubica sin disparar el drop del punto de llegada
    if (dropIdx < 0 || Math.abs(pos - lastPred) > 2) {
      const i = dropTimes.findIndex((x) => x > pos + 0.05);
      dropIdx = i < 0 ? dropTimes.length : i;
    }
    while (dropIdx < dropTimes.length && pos >= dropTimes[dropIdx]) {
      if (pos - dropTimes[dropIdx] < 0.6) sceneEvent('drop');
      dropIdx++;
    }
    lastPred = pos;
  }

  /** Espectro real de la mezcla (§14.1-2): el AnalyserNode del motor DJ, o null sin música. */
  function syncAnalyser() {
    if (!scene || typeof scene.setAnalyser !== 'function') return;
    const a = musicOn && musicStarted && music ? mcall('getAnalyser') || null : null;
    if (a === lastAnalyser) return;
    lastAnalyser = a;
    scall('setAnalyser', a);
  }

  /** Calidad Ahorro (elegida o bajada automática): marca informativa para el CSS. */
  function checkLite() {
    const info = scall('getInfo');
    const lite = visuals.quality === 'eco' || info?.quality === 'eco';
    if (lite === sceneLite) return;
    sceneLite = lite;
    root?.classList.toggle('is-lite', lite);
    mcall('setAmrapOptions', { lite: lite || reducedMotion() });
  }

  /* ───────── Fantasma de tu mejor marca (§14.1-1) ───────── */
  /** Sesión completada de la misma plantilla y duración con más distancia y con speedTrace. */
  function findGhost() {
    try {
      const st = getState();
      if (st.visuals?.ghost === false || !workout?.templateId) return null;
      const mins = Number(workout.minutes) || parseWorkoutId(String(workout.id || ''))?.minutes || 0;
      let best = null;
      for (const h of Array.isArray(st.history) ? st.history : []) {
        if (!h || h.templateId !== workout.templateId || !h.completed) continue;
        const m = parseWorkoutId(String(h.workoutId || ''))?.minutes || Math.round((Number(h.plannedSec) || 0) / 60);
        if (mins && m !== mins) continue;
        if (!Array.isArray(h.speedTrace) || h.speedTrace.length < 2 || !(Number(h.distanceKm) > 0)) continue;
        if (!best || Number(h.distanceKm) > Number(best.distanceKm)) best = h;
      }
      if (!best) return null;
      const trace = [];
      for (const p of best.speedTrace) {
        const t = Number(p?.[0]);
        const v = Number(p?.[1]);
        if (Number.isFinite(t) && Number.isFinite(v) && t >= 0 && v >= 0) trace.push([t, v]);
      }
      if (trace.length < 2) return null;
      return {
        trace, base: trace, label: `Tu mejor marca · ${fmt.km(Number(best.distanceKm))} km`, km: Number(best.distanceKm), ...ghostCurve(trace),
      };
    } catch {
      return null;
    }
  }

  /** Distancia acumulada del fantasma en cada punto (velocidad constante hasta el siguiente cambio). */
  function ghostCurve(trace) {
    const times = [];
    const cum = [];
    let acc = 0;
    for (let i = 0; i < trace.length; i++) {
      if (i > 0) acc += (trace[i - 1][1] * Math.max(0, trace[i][0] - trace[i - 1][0])) / 3600;
      times.push(trace[i][0]);
      cum.push(acc);
    }
    return { times, cum };
  }

  /**
   * Tras saltar tramos (⏮/⏭, «No puedo más») el fantasma solo cuenta lo que tú corres de verdad: su distancia se
   * congela durante el salto. Se rehace su trace (hasta el punto de llegada a velocidad constante con la distancia que
   * llevaba, y desde ahí el suyo original) para que el chip del HUD y el holograma de la escena sigan siendo justos.
   */
  function rebaseGhost(pos0, pos1) {
    if (!ghost || !Number.isFinite(pos0) || !Number.isFinite(pos1) || Math.abs(pos1 - pos0) < 0.5) return;
    const ref = ghostKmAt(pos0);
    const base = ghost.base;
    let vAt = base[0][1];
    for (const p of base) { if (p[0] <= pos1) vAt = p[1]; else break; }
    const trace = pos1 > 0.5 ? [[0, (ref * 3600) / pos1], [pos1, vAt]] : [[0, vAt]];
    for (const p of base) if (p[0] > pos1) trace.push(p);
    if (trace.length < 2) trace.push([pos1 + 1, vAt]);
    ghost = { ...ghost, trace, ...ghostCurve(trace) };
    delete cache.ghostTxt;
    scall('setGhost', { trace, label: ghost.label });
  }

  function ghostKmAt(t) {
    const g = ghost;
    if (!g) return 0;
    const n = g.times.length;
    if (t >= g.times[n - 1]) return g.cum[n - 1];
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) { // último punto con time <= t
      const mid = (lo + hi + 1) >> 1;
      if (g.times[mid] <= t) lo = mid; else hi = mid - 1;
    }
    if (t < g.times[0]) return 0;
    return g.cum[lo] + (g.trace[lo][1] * (t - g.times[lo])) / 3600;
  }

  /** Chip «Récord ±m» bajo el ritmo; al pasar de ir detrás a ir delante, bug «RÉCORD +m» (máx. 1 cada 45 s). */
  function updateGhost(s) {
    const node = refs.ghost;
    if (!node) return;
    const show = !!ghost && (s.status === 'running' || s.status === 'paused') && s.totalElapsed >= 3;
    if (!show) {
      if (!node.hidden) { node.hidden = true; cache.ghostTxt = ''; scheduleHudRects(); }
      return;
    }
    const d = Math.round((s.distanceKm - ghostKmAt(s.totalElapsed)) * 1000);
    // «= tu récord» cuando vais a la par (nada de «RÉCORD +0 m», que parece un récord de 0 m)
    const even = Math.abs(d) < 3;
    const txt = even ? '=' : `${d > 0 ? '+' : '−'}${Math.abs(d)} m`;
    if (node.hidden) { node.hidden = false; scheduleHudRects(); }
    if (s.status === 'running') {
      if (d <= -5) ghostSide = -1;
      else if (d >= 5) {
        if (ghostSide === -1 && performance.now() - lastRecordBug > 45000) {
          lastRecordBug = performance.now();
          showBug({ lbl: 'Récord', val: `+${d} m`, color: GOLD, kind: 'record' });
          nb.record('overtake', d);
        }
        ghostSide = 1;
      }
      // Superas la distancia total de tu mejor marca (una vez): el reloj enseña «¡Récord!»
      if (!ghostBeaten && s.distanceKm > ghost.km) {
        ghostBeaten = true;
        nb.record('beaten', d);
      }
    }
    if (cache.ghostTxt === txt) return;
    cache.ghostTxt = txt;
    node.innerHTML = even
      ? `${icon('trophy', 12)}<b>=</b> <span class="hud-ghost__lbl">tu récord</span>`
      : `${icon('trophy', 12)}<b>${esc(txt)}</b> <span class="hud-ghost__lbl">vs récord</span>`;
    node.classList.toggle('is-ahead', d >= 3);
    node.classList.toggle('is-even', even);
  }

  /* ───────── Rectángulos del HUD para la escena (composición, §15.3) ───────── */
  function hudKind(n) {
    if (n.matches('.hud-bug, .hud-note, .mo-deck, .mo-cap')) return 'transient'; // aparecen y se van: no mueven la escena
    if (n.matches('.hud-speed__core')) return 'speed';
    if (n.matches('.hud-lt')) return 'segment';
    if (n.matches('.hud-ctl, .hud-tools, .hud-lockbar')) return 'controls';
    if (n.matches('.hud-top')) return 'top';
    return 'panel';
  }

  /** Rectángulos (px CSS, relativos al lienzo) de cada bloque visible del HUD: { x, y, w, h, r (radio), kind }
   *  (+ alias left/top/width/height/right/bottom). kind: 'top' | 'speed' | 'segment' | 'controls' | 'transient' | 'panel'. */
  function collectHudRects() {
    if (!root) return [];
    const base = (sceneCanvas || root).getBoundingClientRect();
    const sel = finale ? '.hud-done' : root.classList.contains('is-ctl') ? `${HUD_SEL}, ${CTL_SEL}` : HUD_SEL;
    const out = [];
    for (const n of root.querySelectorAll(sel)) {
      if (n.hidden || n.closest('[hidden]')) continue;
      const r = n.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      const x = Math.round(r.left - base.left);
      const y = Math.round(r.top - base.top);
      const w = Math.round(r.width);
      const h = Math.round(r.height);
      let rad = 0;
      try { rad = Math.min(w / 2, h / 2, parseFloat(getComputedStyle(n).borderTopLeftRadius) || 0); } catch { /* sin estilos */ }
      out.push({ x, y, w, h, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, r: Math.round(rad), kind: hudKind(n) });
    }
    return out;
  }

  function pushHudRects() {
    hudRaf = 0;
    if (!scene || disposed || typeof scene.setHudRects !== 'function') return;
    scall('setHudRects', collectHudRects());
  }

  function scheduleHudRects() {
    if (hudRaf || !scene || disposed) return;
    hudRaf = requestAnimationFrame(pushHudRects);
  }

  function observeHud() {
    if (typeof ResizeObserver !== 'function' || !root) return;
    try { hudRO?.disconnect(); } catch { /* nada */ }
    hudRO = new ResizeObserver(() => scheduleHudRects());
    for (const n of root.querySelectorAll(`.hud, ${HUD_SEL}, ${CTL_SEL}, .hud-speed`)) hudRO.observe(n);
    disposers.push(() => { try { hudRO?.disconnect(); } catch { /* nada */ } hudRO = null; });
  }

  function onViewport() {
    scall('resize');
    scheduleHudRects();
    // iOS asienta la rotación unos cientos de ms después: segunda medida
    cancel(vpTimer);
    vpTimer = later(() => { vpTimer = null; scall('resize'); scheduleHudRects(); }, 450);
  }

  /* ───────── Controles: ocultos mientras corres; un toque los muestra 4 s; siempre visibles en pausa (§16) ───────── */
  function ctlWanted() {
    // Con la hoja «Sonido» abierta los controles se recogen (no asoman cortados por encima de la hoja)
    if (!root || countingDown || finale || locked || cache.cdShow || snd) return false;
    if (cache.status !== 'running') return true;
    // Laboratorio YouTube: el HUD tiene su propio espacio bajo el vídeo; los controles se quedan siempre a la vista
    if (ytLive) return true;
    return Date.now() < ctlUntil;
  }

  function syncCtl() {
    if (!root) return;
    const on = ctlWanted();
    if (cache.ctl === on) return;
    const was = cache.ctl;
    cache.ctl = on;
    root.classList.toggle('is-ctl', on);
    // Modo TV recién activado: el aviso «toca para ver los controles» llega cuando se recogen (no encima de ellos)
    if (!on && was && tvHintPending && tvOn && cache.status === 'running') {
      tvHintPending = false;
      flashTvHint();
    }
    scheduleHudRects();
  }

  function showCtl(ms = CTL_MS) {
    ctlUntil = Date.now() + ms;
    syncCtl();
    cancel(ctlT);
    ctlT = later(() => { ctlT = null; syncCtl(); }, ms + 30);
  }

  function hideCtl() {
    ctlUntil = 0;
    cancel(ctlT);
    ctlT = null;
    syncCtl();
  }

  /* ───────── Bugs de retransmisión: entran deslizando arriba a la derecha 3 s y salen (§16) ───────── */
  // kind: 'rep' | 'stage' | 'km' | 'halfway' | 'record' | 'vam'. Un bug nuevo de un tipo sustituye a los de ese
  // tipo que esperaban y despide ya el que está en pantalla (tras ⏭ rápidos no se ven series que ya pasaron).
  /* Carrera en la cinta: estado en la carga de la clase (race, raceIdx, raceRun, raceResult, planKmBefore) */
  function raceSegment(s, info) {
    if (!raceRun || info?.reason === 'restart') return;
    if (s.segIndex === raceIdx - 1 && !raceRun.said) { raceRun.said = true; coachCall('say', 'raceLine', {}); }
    if (s.segIndex === raceIdx && raceRun.startKm == null) {
      raceRun.startKm = s.distanceKm;
      // lo que tocaste en el calentamiento no cuenta contra la guía de carrera
      manualAdj.n = 0;
      manualAdj.at = 0;
      raceRun.startT = s.totalElapsed;
      coachCall('say', 'raceStart', {});
      showBug({ lbl: 'Salida', val: race.label, kind: 'race' });
    }
  }
  function raceTick(s) {
    if (!raceRun || raceRun.done || s.segIndex < raceIdx) return;
    if (raceRun.startKm == null) { // sesión recuperada a mitad de carrera: la salida del plan
      raceRun.startKm = planKmBefore(raceIdx);
      raceRun.startT = race.start;
      raceRun.said = true;
    }
    if (s.segIndex > raceIdx) {
      raceRun.done = true;
      // Solo es una carrera si cruzaste la meta: saltarse el tramo con ⏭ no deja marca
      const km = s.segIndex === raceIdx + 1 ? Number(s.prevSegKm) : NaN;
      if (!(km >= race.km - 0.02)) { race.realSec = null; return; }
      // Tiempo REAL hasta la distancia exacta (el tramo acaba unos metros después: se descuentan a la velocidad final)
      const over = raceRun.v > 0 ? (Math.max(0, km - race.km) / raceRun.v) * 3600 : 0;
      const sec = Math.max(0, Math.round((Number(s.prevSegRealSec) || 0) - over));
      race.realSec = sec;
      raceResult = { key: race.key, km: race.km, label: race.label, sec };
      coachCall('say', 'raceFinish', {});
      showBug({ lbl: 'Meta', val: fmt.clock(sec), sub: race.label, color: '#ffd60a', kind: 'race' });
      return;
    }
    const d = Number.isFinite(s.segKm) ? s.segKm : s.distanceKm - raceRun.startKm;
    raceRun.v = s.currentSpeed || raceRun.v;
    if (Number.isFinite(s.segRealSec)) race.realSec = s.segRealSec;
    // Con la velocidad retocada la clase no avanza segundo a segundo: se anota a menudo para alinear luego el pulso
    if (s.status === 'running' && Number(s.rate) !== 1 && Date.now() - raceRun.markAt >= 15000) {
      raceRun.markAt = Date.now();
      mark(true, s.totalElapsed);
    }
    if (!raceRun.last && d >= race.km - 1) {
      raceRun.last = true;
      raceRun.nextKm = Math.max(raceRun.nextKm, Math.ceil(race.km - 1) + 1);
      coachCall('say', 'raceLastKm', {});
      showBug({ lbl: 'Último km', val: race.label, kind: 'race' });
      return;
    }
    if (!raceRun.half && race.km >= 5 && d >= race.km / 2) {
      raceRun.half = true;
      if (Math.abs(race.km / 2 - Math.round(race.km / 2)) < 0.01) raceRun.nextKm = Math.max(raceRun.nextKm, Math.round(race.km / 2) + 1);
      coachCall('say', 'raceHalf', {});
      showBug({ lbl: 'Mitad', val: `${fmt.dec1(race.km / 2)} km`, color: '#ffffff', kind: 'halfway' });
      return;
    }
    if (d >= raceRun.nextKm && raceRun.nextKm < race.km - 1 + 1e-6) {
      const k = raceRun.nextKm++;
      coachCall('say', 'km', { km: k });
      showBug({ lbl: 'KM', val: k, sub: race.label, kind: 'km' });
    }
  }

  function showBug({ lbl, val, sub = '', color = '', kind = '' }) {
    if (!refs.bugs || finale) return;
    if (kind) for (let i = bugQ.length - 1; i >= 0; i--) if (bugQ[i].kind === kind) bugQ.splice(i, 1);
    if (bugQ.length >= 3) bugQ.shift();
    bugQ.push({ lbl, val, sub, color, kind });
    if (!bugBusy) nextBug();
    else if (kind && bugCur?.kind === kind) bugCur.end();
  }

  /** Tras un salto: fuera los bugs (en cola o en pantalla) que hablan de un tramo que ya no es el actual. */
  function dropBugs(kinds) {
    for (let i = bugQ.length - 1; i >= 0; i--) if (kinds.includes(bugQ[i].kind)) bugQ.splice(i, 1);
    if (bugCur && kinds.includes(bugCur.kind)) bugCur.end();
  }

  function nextBug() {
    const b = bugQ.shift();
    bugCur = null;
    if (!b || !refs.bugs || disposed) { bugBusy = false; return; }
    bugBusy = true;
    const node = document.createElement('div');
    node.className = 'hud-bug';
    if (b.color) node.style.setProperty('--bc', b.color);
    // espacios entre los trozos: VoiceOver lee «Pirámide 1/7», no «Pirámide1/7» (en flex no se ven)
    node.innerHTML = `<i class="hud-bug__bar" aria-hidden="true"></i><span class="hud-bug__lbl">${esc(b.lbl)}</span> <b class="hud-bug__val num">${esc(String(b.val))}</b>${b.sub ? ` <span class="hud-bug__sub num">${esc(b.sub)}</span>` : ''}`;
    refs.bugs.replaceChildren(node);
    void node.offsetWidth;
    node.classList.add('is-on');
    scheduleHudRects();
    let ended = false;
    let holdT = null;
    const cur = {
      kind: b.kind,
      end() {
        if (ended) return;
        ended = true;
        cancel(holdT);
        if (bugCur === cur) bugCur = null;
        node.classList.remove('is-on');
        node.classList.add('is-off');
        later(() => {
          node.remove();
          scheduleHudRects();
          nextBug();
        }, reducedMotion() ? 0 : 380);
      },
    };
    bugCur = cur;
    holdT = later(() => cur.end(), BUG_MS);
  }

  /**
   * Avisos del reproductor en marcha: rótulo pequeño bajo los bugs (arriba a la derecha), sin desenfoque y sin tapar
   * nunca la barra superior ni la cifra (§15.3, §16). Fuera del HUD en marcha, el toast de siempre.
   * Devuelve una función que lo retira antes de tiempo.
   */
  function notify(message, { icon: ic = 'info', duration = 2600 } = {}) {
    const host = refs.notes;
    if (!host || !liveMounted() || finale || disposed) {
      const t = toast(message, { icon: ic, duration });
      return () => { try { t?.close?.(); } catch { /* nada */ } };
    }
    const node = document.createElement('div');
    node.className = 'hud-note';
    node.innerHTML = `<span class="hud-note__ic" aria-hidden="true">${icon(ic, 15, { stroke: 2.3 })}</span><span class="hud-note__msg">${esc(message)}</span>`;
    while (host.children.length >= 2) host.firstElementChild.remove();
    host.appendChild(node);
    void node.offsetWidth;
    node.classList.add('is-on');
    scheduleHudRects();
    let gone = false;
    const dismiss = () => {
      if (gone) return;
      gone = true;
      node.classList.remove('is-on');
      node.classList.add('is-off');
      later(() => { node.remove(); scheduleHudRects(); }, reducedMotion() ? 0 : 320);
    };
    later(dismiss, duration);
    return dismiss;
  }

  /** Línea fina que barre el lower third una vez (cambio de tramo): sustituye a cualquier destello (§15). */
  function sweep() {
    const n = refs.sweep;
    if (!n || reducedMotion()) return;
    n.classList.remove('is-on');
    void n.offsetWidth;
    n.classList.add('is-on');
  }

  /** Fondo 2D: fundido cruzado del tinte de zona entre dos capas (sin transiciones de propiedades personalizadas). */
  function setTint(color) {
    const a = refs[`tint${tint}`];
    if (!a || a.style.getPropertyValue('--tc') === color) return;
    const b = refs[`tint${1 - tint}`];
    if (!b) return;
    b.style.setProperty('--tc', color);
    b.classList.add('is-on');
    a.classList.remove('is-on');
    tint = 1 - tint;
  }

  /* ───────── Modo TV (§14, §16): aún más mínimo — velocidad, zona, cuenta atrás y siguiente ───────── */
  function applyTv() {
    if (!root) return;
    root.classList.toggle('is-tv', tvOn);
    for (const b of root.querySelectorAll('[data-act="tv"]')) {
      b.setAttribute('aria-pressed', String(tvOn));
      b.setAttribute('aria-label', tvOn ? 'Salir del modo TV' : 'Modo TV (AirPlay)');
    }
    scall('setTvMode', tvOn);
    scheduleHudRects();
  }

  // Solo para esta sesión: «Modo TV por defecto» de Ajustes no se toca desde el entreno
  function toggleTv() {
    tvOn = !tvOn;
    haptic('selection');
    applyTv();
    if (tvOn) {
      tvHintPending = true;
      if (!cache.ctl && cache.status === 'running') { tvHintPending = false; flashTvHint(); }
    } else {
      tvHintPending = false;
      hideTvHint();
      notify('Modo TV desactivado', { icon: 'info', duration: 1500 });
    }
  }

  function flashTvHint() {
    const h = refs.tvHint;
    if (!h) return;
    h.classList.add('is-on');
    cancel(tvHintT);
    tvHintT = later(() => { tvHintT = null; h.classList.remove('is-on'); }, 3600);
  }

  function hideTvHint() {
    cancel(tvHintT);
    tvHintT = null;
    refs.tvHint?.classList.remove('is-on');
  }

  function applyMusicButton() {
    const b = refs.musicBtn;
    root?.classList.toggle('is-music-off', appMusic && !musicOn);
    if (!b) return;
    b.setAttribute('aria-pressed', String(appMusic && musicOn));
    b.setAttribute('aria-label', !appMusic ? 'Modo Mi música' : musicOn ? 'Apagar música' : 'Encender música');
  }

  function toggleMusic() {
    haptic('selection');
    if (ytLive) {
      notify('Suena el vídeo de YouTube. Para la música DJ, elige «Mundo 3D» al preparar la clase', { icon: 'music', duration: 4200 });
      return;
    }
    if (!appMusic) {
      notify('Modo «Mi música»: suena tu Spotify o Apple Music y el coach habla encima. Cámbialo en Perfil → Música', { icon: 'music', duration: 4200 });
      return;
    }
    musicOn = !musicOn; // solo este entreno (la preferencia vive en Perfil → Música)
    if (musicOn) {
      initMusic();
      try { audioMod?.ensureAudioRunning?.()?.catch?.(() => {}); } catch { /* sin audio */ }
      mcall('setEnabled', true);
      const st = engine?.getState().status;
      if (musicStarted) startBeat();
      else if (st === 'running') startMusic();
    } else {
      mcall('setEnabled', false);
      stopBeat();
    }
    applyMusicButton();
    coachCall('updateSettings', { music: musicOn });
    // con la música de la app apagada la sesión SIGUE en 'playback' (si no, el modo silencio callaría al coach)
    syncSession();
    refreshNowPlaying();
    notify(musicOn ? 'Música DJ activada' : 'Música apagada', { icon: 'music', duration: 1500 });
  }

  function keepAwake() {
    requestWakeLock().then((ok) => {
      // Reanudar desde la pantalla de bloqueo (página oculta) siempre falla: lo pedirá wakelock.js al volver a verse
      // En la app nativa la pantalla la mantiene encendida el iPhone (sin aviso)
      if (ok || wakeWarned || disposed || isNative() || document.visibilityState === 'hidden') return;
      wakeWarned = true;
      // Sin la API (p. ej. abierta por http en la red local, sin HTTPS): en CADA clase, porque con la pantalla
      // bloqueada iOS congela la app y la música se queda repitiendo frase o se corta
      const unsupported = !isWakeLockSupported();
      if (!unsupported) {
        // Con la API pero denegado: una vez por instalación (y un recordatorio al mes)
        let last = 0;
        try { last = Number(localStorage.getItem(WAKE_WARN_KEY)) || 0; } catch { /* sin almacenamiento */ }
        if (Date.now() - last < WAKE_WARN_EVERY_MS) return;
        try { localStorage.setItem(WAKE_WARN_KEY, String(Date.now())); } catch { /* idem */ }
      }
      const msg = unsupported
        ? 'Sin HTTPS la pantalla puede apagarse y cortar la música: abre RITMUP desde su web o pon el bloqueo automático en «Nunca»'
        : 'Tu iPhone podría apagar la pantalla: pon el bloqueo automático en «Nunca» mientras entrenas';
      later(() => notify(msg, { icon: 'info', duration: unsupported ? 6500 : 5200 }), countingDown ? 3600 : 0);
    }).catch(() => {});
  }

  function onStartTap() {
    if (engine) return;
    // Laboratorio YouTube: se decide ANTES del desbloqueo (la sesión nace ya en 'playback') y de initMusic (la DJ ni
    // se carga). El modo TV no aplica: el reproductor necesita su recuadro y nuestros datos completos.
    if (ytWanted()) {
      ytLive = true; ytSession = true; musicOn = false; tvOn = false; root?.classList.remove('is-bcast', 'is-box', 'is-lucia');
      if (boxHud) { try { boxHud.destroy(); } catch { /* ya no está */ } boxHud = null; }
      if (luciaMk) { try { luciaMk.destroy(); } catch { /* ya no está */ } luciaMk = null; }
      if (respira) { try { respira.destroy(); } catch { /* ya no está */ } respira = null; respiraOpen = respiraWorld = false; root?.classList.remove('is-respira', 'has-rs', 'is-rs-world', 'is-rs-mini'); root?.querySelectorAll('.rs-btn, .rs-adj').forEach((b) => b.remove()); }
    }
    else if (ytBg === 'youtube') ytBg = 'world'; // «Vídeo de YouTube» sin enlace: la clase de siempre
    unlockAudioNow();
    const packId = getState().audio?.packId;
    if (packId) { try { audioMod?.loadPack?.(packId)?.catch?.(() => {}); } catch { /* sin pack */ } }
    keepAwake();
    haptic('medium');
    // La cuenta se marca ANTES de montar el HUD: así los controles nunca asoman (y se desvanecen) en el «3»
    countingDown = true;
    try {
      engine = createEngine(workout, callbacks);
      nb.prepare();
      initMusic();
      renderLive();
      cache.cdShow = true;
      applySegment(engine.getState(), { reason: 'ready', silent: true });
      update(engine.getState());
      ensureCoach();
      runCountdown(() => { engine.start(); startHead(); });
      // Cabecera de apertura durante el 3-2-1 (un toque la salta); el lower third con la cuenta sigue visible.
      // Con Lucía no sale: caía justo encima de su cara mientras cuenta 3-2-1 con los dedos, y el nombre de la clase, la
      // duración y el perfil ya están en su marcador (arriba) y en el panel de abajo.
      if (!luciaMk) mo('intro', {
        title: workout.title || 'Entrenamiento',
        kicker: CAT_NAMES[workout.category] || 'Clase',
        meta: `${engine.getState().segCount} tramos · ${fmt.clock(engine.getState().totalSec || workout.totalSec || 0)}`,
        segments: engine.getSegments(),
      });
    } catch {
      // Nunca un «Empezar» muerto: se deshace el arranque y se vuelve a la preparación
      countingDown = false;
      try { engine?.destroy(); } catch { /* nada */ }
      engine = null;
      try { stopMusic(0); } catch { /* nada */ }
      musicPrepP = null;
      musicPlan = null;
      musicUnlocked = false;
      destroyScene();
      sceneDead = false;
      if (ytLive) { ytTeardown(); ytLive = false; ytSession = false; musicOn = musicPrefs0.enabled !== false; tvOn = visuals.tvMode === true; }
      renderReady();
      toast('No se pudo empezar: vuelve a pulsar «Empezar»', { icon: 'warning', kind: 'warning' });
    }
  }

  function ensureCoach() {
    if (coach || !engine) return;
    const make = () => {
      if (coach || disposed || !engine) return;
      coach = makeCoach();
      // createCoach aplica los ajustes de audio y puede reescribir la sesión de audio: se restaura
      syncSession();
      const s = engine.getState();
      if (!coach) return;
      if (s.status === 'ready') lastCoachPos = 0;
      else { coachCall('seek', s.totalElapsed); lastCoachPos = s.totalElapsed; }
    };
    if (coachMod) make();
    else modsReady.then(make);
  }

  function makeCoach() {
    if (!coachMod?.createCoach || !engine) return null;
    try {
      const st = getState();
      // (una AMRAP se anuncia con la zona de su trabajo: «¡Ahora! Correr rápido…»; sus fases las avisa amrapTick)
      const w = { ...workout, segments: engine.getSegments().map((g) => (g.amrap ? { ...g, zone: g.amrap.workZone } : g)) };
      const c = coachMod.createCoach(w, {
        ...(st.audio || {}),
        name: st.profile?.name || '',
        announceLead: Number(st.treadmill?.announceLead) || 10,
        watchReminder: st.integrations?.watchReminder !== false && !nb.watchManaged(),
        // Comentarios de música (flow/energía) solo mientras suena la mezcla de la app
        music: appMusic && musicOn,
        // Subtítulos de retransmisión (motion.js): la frase que dice el coach, en una línea sobre el lower third
        // las frases que Lucía grabó para su clase en la nave solo se dicen allí
        nave: respiraWorld && respiraMini, overHigh: () => cache.rsHigh === true,
        onCue: (cue) => {
          if (cue?.text && !CAP_SKIP.has(cue.kind) && !CAP_NUM.test(cue.text)) mo('caption', cue.text);
          // Mundo Lucía: la robot habla (ondas en la máscara) y gesticula con lo que dice la coach. Solo se le avisa: no toca el audio
          if (luciaInScene() && cue && cue.kind !== 'tick' && (cue.clips || cue.text)) sceneEvent('voice', { clips: cue.clips || null, text: cue.text || '', kind: cue.kind });
          // Vídeo de YouTube en iPhone (no se deja bajar): el aviso de cambio para el vídeo mientras se dice
          if (yt && !muted && YT_HOLD_KINDS.has(cue?.kind) && YT_NO_VOLUME) ytCall('holdForVoice');
        },
      });
      try { c?.setMuted?.(muted); } catch { /* idem */ }
      return c || null;
    } catch {
      return null;
    }
  }

  function coachCall(fn, ...args) {
    try { return coach?.[fn]?.(...args); } catch { return undefined; }
  }

  function doBeep(kind) {
    if (muted || getState().audio?.beeps === false) return;
    try { audioMod?.beep?.(kind); } catch { /* sin audio */ }
  }

  /** Cuenta de salida 3-2-1-¡Ya! DENTRO del lower third: cifras con corte limpio, sin capas a pantalla completa (§16). */
  function runCountdown(onDone, from = 3) {
    if (!refs.goNum || !root) { countingDown = false; onDone(); return; }
    countingDown = true;
    cache.cdShow = true;
    const s = engine.getState();
    const speed = fmt.speed(s.segment?.speed || 0);
    const phase = s.status === 'ready' ? 'start' : 'resume';
    refs.goLbl.textContent = s.status === 'ready' ? 'Empezamos' : 'Seguimos';
    refs.goHint.textContent = s.status === 'ready' ? 'Pon la cinta a' : 'Vuelve a poner la cinta a';
    refs.goSpeed.textContent = `${speed} km/h`;
    root.classList.add('is-cd');
    hideTvHint();
    syncCtl();
    // Un solo origen t0 (el mismo instante en que el coach programa su «3, 2, 1» en el reloj de audio): cada cifra y
    // su pitido caen en t0 + k s aunque una tarea larga retrase un temporizador (sin deriva acumulada)
    const t0 = performance.now();
    coachCall('say', 'countdown', { n: from, speed });
    let n = from;
    let k = 0;
    const step = () => {
      if (disposed || !root) return;
      const go = refs.goNum;
      go.textContent = n > 0 ? String(n) : '¡Ya!';
      go.classList.toggle('is-go', n <= 0);
      // Reloj: 3-2-1 con el instante del «¡Ya!» (el primero lo fija)
      try { nb.countdown(n, phase, k === 0 ? Date.now() + n * 1000 : null); } catch { /* sin puente */ }
      if (n > 0) {
        sceneEvent('countdown', { n });
        doBeep('tick');
        timerHaptic('light');
        n--;
        k++;
        later(step, Math.max(0, t0 + k * 1000 - performance.now()));
      } else {
        doBeep('go');
        timerHaptic('heavy');
        countingDown = false;
        onDone();
        later(() => {
          cache.cdShow = false;
          root?.classList.remove('is-cd');
          syncCtl();
          scheduleHudRects();
        }, reducedMotion() ? 300 : 800);
      }
    };
    step();
  }

  /** Línea de tiempo reloj → clase (watch-hr.js la usa para alinear el pulso y descartar las pausas). */
  function mark(running, classSec, at = Date.now()) {
    const pos = Number.isFinite(classSec) ? classSec : engine ? engine.getState().totalElapsed : 0;
    timeline.push([Math.round(at), Math.round(pos * 10) / 10, running ? 1 : 0]);
    if (timeline.length > 800) timeline.splice(1, timeline.length - 800);
  }

  /** Tramo saltado hacia delante (⏭, «No puedo más») en tiempo de clase. */
  function noteSkip(from, to) {
    if (!(to - from >= 1)) return;
    skips.push([Math.round(from * 10) / 10, Math.round(to * 10) / 10]);
    if (skips.length > 200) skips.shift();
  }

  /* ═════════════════ Callbacks del motor ═════════════════ */
  function onTick(s) {
    if (disposed) return;
    lastUiTick = Date.now();
    // Un fallo de la UI nunca deja mudos al coach ni al DJ (cada parte va aislada)
    try { update(s); } catch (err) { reportOnce(err); }
    try { sceneFpsSample(s); } catch { /* el diagnóstico nunca molesta a la clase */ }
    if (s.status === 'running' && !suppressCoach) {
      try { coachTick(s); } catch (err) { reportOnce(err); }
      try { calmCap(s); } catch (err) { reportOnce(err); }
      try { hrCoachTick(s); } catch (err) { reportOnce(err); }
      try { checkTick(s); } catch (err) { reportOnce(err); }
      // Durante un salto (skip / «No puedo más») la música se reubica después con musicSeek
      try { musicTick(s); } catch (err) { reportOnce(err); }
      try { raceTick(s); } catch (err) { reportOnce(err); }
      try { amrapTick(s); } catch (err) { reportOnce(err); }
      guardSession();
    }
    try { nb.tick(s); } catch (err) { reportOnce(err); }
  }

  function reportOnce(err) {
    if (tickErr) return;
    tickErr = true;
    try { console.error('[player] tick', err); } catch { /* nada */ }
  }

  function coachTick(s) {
    if (!coach) return;
    const pos = s.totalElapsed;
    const d = lastCoachPos == null ? 0 : pos - lastCoachPos;
    if (d < -0.75) {
      coachCall('seek', pos);
    } else {
      // update() del coach tolera saltos grandes (JS suspendido): sólo dice el último cambio si sigue vigente
      coachCall('update', pos);
      if (d > 6 && s.segment) {
        notify(`Ahora: ${zoneName(s.segment.zone)} · ${fmt.speed(s.currentSpeed)} km/h`, { icon: 'bolt' });
      }
    }
    lastCoachPos = pos;
  }

  function onSegment(s, info) {
    if (disposed) return;
    const prevRep = cache.repKey;
    const relay = !info?.silent && info?.reason !== 'adjust';
    if (relay) mo('beforeSegment');
    applySegment(s, info);
    if (relay) mo('afterSegment', info || {});
    if (!info?.silent) {
      try { raceSegment(s, info); } catch (err) { reportOnce(err); }
      sweep();
      const prev = cache.segSpeed;
      const up = prev != null && s.currentSpeed > prev;
      timerHaptic(s.segment?.zone === 'sprint' || (up && s.currentSpeed - prev >= 1.5) ? 'heavy' : 'medium');
      // Bug «SERIE 3/8» al empezar cada repetición (no en el arranque ni al restaurar)
      const rep = s.segment?.rep;
      if (rep?.n > 1 && info?.reason !== 'restart' && cache.repKey !== prevRep && !(workout.isTest && s.inTestStage)) {
        const b = blockLabel(s.segment.block);
        showBug({ lbl: b && b !== 'Serie' ? b : 'Serie', val: `${rep.i}/${rep.n}`, kind: 'rep' });
      }
    }
    cache.segSpeed = s.currentSpeed;
    try { nb.segment(s, info || {}); } catch (err) { reportOnce(err); }
    persist();
  }

  function onEvent(type, data) {
    if (disposed) return;
    forwardToScene(type, data);
    try { nb.event(type, data || {}); } catch (err) { reportOnce(err); }
    if (type === 'km' && race) {
      // carrera: el motor cuenta desde el calentamiento; los km de carrera los avisa raceTick
    } else if (type === 'km' && !data?.silent) {
      coachCall('say', 'km', { km: data.km, pace: data.pace });
      showBug({ lbl: 'KM', val: data.km, sub: data.pace ? `${data.pace} /km` : '', kind: 'km' });
    } else if (type === 'halfway') {
      // (en el test VAM no hay «mitad»: nadie sabe cuánto va a durar)
      if (!race && !workout.isTest && performance.now() - testEndAt > 2500) {
        // la mitad de la clase (no la posición de llegada tras un ⏭) y la distancia que llevas de verdad
        const s = engine?.getState();
        const half = Math.round((s?.totalSec || workout.totalSec || 0) / 2);
        showBug({ lbl: 'Mitad', val: fmt.clock(half), sub: s ? `${fmt.km(s.distanceKm)} km` : '', color: '#ffffff', kind: 'halfway' });
      }
    } else if (type === 'pause') {
      mark(false);
      setPlaybackState('paused');
      syncPosition();
      if (!quietPause) coachCall('say', 'pause', {});
      if (musicStarted) { mcall('pause'); stopBeat(); }
      if (yt) ytCall('pause');
      if (snd) armSoundIdle(); // en pausa la hoja «Sonido» no se recoge sola
      persist();
    } else if (type === 'resume') {
      mark(true);
      setPlaybackState('playing');
      syncPosition();
      const s = engine.getState();
      if (coach) {
        coachCall('seek', s.totalElapsed);
        lastCoachPos = s.totalElapsed;
        if (!quietPause) coachCall('say', 'resume', { speed: fmt.speed(s.currentSpeed) });
      }
      if (musicStarted) {
        mcall('resume');
        lastMusicPos = s.totalElapsed;
        startBeat();
      } else startMusic();
      if (yt) ytCall('play');
      if (snd) armSoundIdle();
      keepAwake();
    } else if (type === 'start') {
      mark(true);
      setPlaybackState('playing');
      syncPosition();
      startMusic();
      if (yt) ytCall('play');
      later(maybeSoundHint, 2600);
    } else if (type === 'amrapPhase' || type === 'amrapEnd') {
      try { amrapEvent(type, data || {}); } catch (err) { reportOnce(err); }
    } else if (type === 'finish') {
      onFinished(data && data.status ? data : engine.getState());
    }
  }

  /** Eventos del motor → momentos de la escena 3D (tramos, KM, MITAD, test, pausa…). */
  function forwardToScene(type, data) {
    const d = data || {};
    if (type === 'segment') {
      const idx = Number(d.index);
      for (let n = 1; n <= 3; n++) cdFired.delete(`${idx}:${n}`);
      if (d.silent) return;
      const stage = Number(d.segment?.stage);
      const testStage = workout.isTest && stage > 0 && d.reason !== 'restart';
      // (con la proyección en directo, si ya la hay: «Escalón 9 · VAM ≈ 13,0–14,0»)
      if (testStage) showBug({ lbl: 'Escalón', val: stage, sub: vamProjLabel(), kind: 'stage' });
      if (!scene) return;
      sceneEvent('segment', { index: idx, reason: d.reason || 'auto' });
      if (testStage) sceneEvent('testStage', { stage });
    } else if (type === 'km') {
      if (!d.silent && !race) sceneEvent('km', { km: d.km });
    } else if (type === 'halfway') {
      if (!workout.isTest && performance.now() - testEndAt > 2500) sceneEvent('halfway');
    } else if (type === 'pause' || type === 'resume') {
      sceneEvent(type);
      if (type === 'pause') stopHead(); else startHead();
    } else if (type === 'testEnd') {
      testEndAt = performance.now();
      sceneEvent('testEnd', { test: d.test || null });
    } else if (type === 'adjust') {
      // En el tramo de carrera el mundo ya avanza por metros (el motor mueve la posición a velocidad / plan): si además
      // se le cambiase la velocidad al escenario, contaría el cambio dos veces y los arcos de km no caerían en su sitio.
      if (race && d.index === raceIdx) { raceRun.markAt = Date.now(); mark(engine?.getState().status === 'running'); }
      else sceneEvent('adjust', { speed: d.speed, delta: d.delta });
    }
  }

  /* ═════════════════ Actualización de la UI ═════════════════ */
  function setText(key, value) {
    if (cache[key] === value || !refs[key]) return;
    cache[key] = value;
    refs[key].textContent = value;
  }

  function setHtml(key, value) {
    if (cache[`h:${key}`] === value || !refs[key]) return;
    cache[`h:${key}`] = value;
    refs[key].innerHTML = value;
  }

  function setVar(name, value) {
    if (cache[name] === value || !root) return;
    cache[name] = value;
    root.style.setProperty(name, value);
  }

  /** Barras (scaleX) con caché: solo se escriben cuando cambian (compositor, sin layout). */
  function setScale(key, v) {
    const n = refs[key];
    const q = Math.round(clamp(v, 0, 1) * 1000) / 1000;
    if (!n || cache[`s:${key}`] === q) return;
    cache[`s:${key}`] = q;
    n.style.transform = `scaleX(${q})`;
  }

  function applySegment(s, info = {}) {
    if (!root || !s.segment) return;
    const seg = s.segment;
    const next = s.nextSegment;
    const zc = zoneColor(seg.zone);
    root.dataset.zone = seg.zone;
    setVar('--zc', zc);
    setVar('--nc', zoneColor(next?.zone || seg.zone));
    // §15.3: la etiqueta de zona lleva SIEMPRE el color exacto de su zona (también escrito en el propio nodo)
    if (refs.zoneBox && cache.zoneColor !== zc) { cache.zoneColor = zc; refs.zoneBox.style.color = zc; }
    setTint(zc);

    // Reinicia la barra del tramo sin animarla hacia atrás
    const fill = refs.segFill;
    if (fill && info.reason !== 'adjust') {
      fill.classList.add('is-reset');
      cache['s:segFill'] = -1;
      setScale('segFill', s.segment.sec ? clamp(s.segElapsed / s.segment.sec, 0, 1) : 0);
      void fill.offsetWidth;
      requestAnimationFrame(() => fill.classList.remove('is-reset'));
    }

    setText('zoneName', (seg.label || zoneName(seg.zone)).toUpperCase());
    const pos = `${s.segIndex + 1}/${s.segCount}`;
    // «Tramo 6/18» · «Serie 3/8 · 6/18» · «Escalera 2 · 9/18» (el paso dentro del bloque lo cuenta su bug) · test.
    // El bloque no repite el título de la clase («PIRÁMIDE · Pirámide 1» → «PIRÁMIDE · Serie 1/7 · 4/18»).
    let sub = `Tramo ${pos}`;
    const blk = blockLabel(seg.block);
    // Test VAM: sin «11/25» (no hay un final conocido que contar): «Escalón 8», y fuera de los escalones, el bloque
    if (workout.isTest) sub = seg.stage ? `Escalón ${seg.stage}` : blk || '';
    else if (seg.rep?.n) {
      sub = blk && blk !== 'Serie' && !sameText(blk, workout.title)
        ? `${blk} · ${pos}`
        : `Serie ${seg.rep.i}/${seg.rep.n} · ${pos}`;
    }
    setText('sub', sub);
    cache.repKey = seg.rep?.n ? `${seg.block || ''}:${seg.rep.i}/${seg.rep.n}` : '';
    setText('incline', seg.incline > 0 ? `${fmt.dec1(seg.incline)} %` : '');

    renderHr(seg);

    renderNext(s);

    const inStage = !!s.inTestStage;
    root.classList.toggle('is-test-stage', inStage);
    const tb = root.querySelector('.hud-test');
    if (tb && tb.hidden !== !inStage) { tb.hidden = !inStage; scheduleHudRects(); }

    syncNowPlaying(seg);
    syncPosition();
  }

  /** Pantalla de bloqueo / Centro de control / «Ahora suena» del Watch: zona y velocidad del tramo en curso. */
  function syncNowPlaying(seg) {
    if (!seg) return;
    setNowPlaying({
      title: workout.title || 'RITMUP',
      subtitle: `${zoneName(seg.zone)} · ${fmt.speed(seg.speed)} km/h`,
      artwork,
    });
  }

  /** Zona de pulso objetivo del tramo; en los de trabajo, ajustada a tu recuperación de hoy (semáforo de
   *  Salud). Con `rested`, como si llegaras descansado: sirve para saber qué baja solo por el cansancio. */
  function segHrTarget(seg, { rested = false } = {}) {
    const prof = getState().profile || {};
    const t = hrTargetForZone(seg.zone, prof);
    if (!WORK_ZONES.includes(seg.zone)) return t;
    if (cache.dayLevel === undefined) {
      try { cache.dayReady = readiness(cachedHealthMetrics(), todayKey()) || null; } catch { cache.dayReady = null; }
      cache.dayLevel = cache.dayReady?.level || null;
    }
    const rt = readinessTarget(t, rested ? null : cache.dayLevel);
    // Margen aprendido de tu sensación y por la deriva del pulso en las clases largas (js/training/effort-learn.js):
    // en los tramos de calidad, el techo sube si tus clases duras por pulso las sueles marcar «Cómodo»
    if (cache.effortTol === undefined) {
      try { cache.effortTol = effortTolerance(getState().history || []); } catch { cache.effortTol = null; }
    }
    try {
      const el = Number(engine?.getState?.().totalElapsed) || 0;
      return withEffortMargin(rt, seg, {
        tol: cache.effortTol, elapsedSec: el, hrMax: prof.hrMax || hrMaxFromAge(prof.age || 46),
        baseMax: t.max, hrMaxKnown: Number(prof.hrMax) > 0, pushy: isHardEffort(prof),
      });
    } catch { return rt; }
  }

  /** Preparación: qué tramos se han ajustado a tu pulso («Trotar 9,2 (+0,3) · Trotar 8,2 (−0,6)»), hasta 4. */
  function dynNoteHtml() {
    const byLoad = new Set(dynLoad.map((c) => c.i)); // estos van en su propia línea, con el motivo
    const byZone = new Map();
    for (const ch of dynChanges) {
      if (byLoad.has(ch.i)) continue;
      const z = workout.segments[ch.i]?.zone;
      const k = `${z}|${ch.to}`;
      if (z && !byZone.has(k) && byZone.size < 4) byZone.set(k, ch);
    }
    const parts = [...byZone.entries()].map(([k, ch]) => {
      const z = k.split('|')[0];
      const d = Math.round((ch.to - ch.from) * 10) / 10;
      return `${esc(ZONES[z]?.name || z)} ${esc(fmt.speed(ch.to))} (${d > 0 ? '+' : '−'}${esc(fmt.speed(Math.abs(d)))})`;
    });
    return dynLoadHtml()
      + (parts.length ? `<p class="pl-ready__hr">${icon('heart', 14)}<span>Ajustada a tu pulso: ${parts.join(' · ')}</span></p>` : '');
  }

  /** Preparación: «Hoy llegas cargado (pulso en reposo +7, variabilidad −52 %). Por eso va más suave: Cierre a 10,1 km/h
   *  en vez de 10,6». Solo lo que baja por el cansancio; si nada baja, no se dice nada. */
  function dynLoadHtml() {
    if (!dynLoad.length) return '';
    const seen = new Map();
    for (const c of dynLoad) {
      const name = c.label || ZONES[c.zone]?.name || c.zone;
      const k = `${name}|${c.to}`;
      if (!seen.has(k) && seen.size < 3) seen.set(k, `<b>${esc(name)}</b> a ${esc(fmt.speed(c.to))}&nbsp;km/h en vez de ${esc(fmt.speed(c.from))}`);
    }
    const why = loadReasons(cache.dayReady);
    const how = cache.dayLevel === 'red' ? 'cargado' : 'algo cargado';
    return `<p class="pl-ready__hr pl-ready__load">${icon('info', 14)}<span>Hoy llegas ${how}${why.length ? ` (${esc(why.join(', '))})` : ''}. Por eso va más suave: ${[...seen.values()].join('; ')}.</span></p>`;
  }

  /** Pulso en directo del reloj. Con ?debug=hr en la URL se simula (oscila alrededor de la zona del tramo) para probar
   *  la pantalla y el modo pulso en el navegador. */
  function liveHr() {
    const v = nb.liveHr?.();
    if (v || !DEBUG_HR || !engine) return v || null;
    // Solo con ?debug=hr: una prueba puede poner su propio pulso (window.__brDebugHr(estado) → { bpm, at }), por ejemplo
    // el de un test VAM realista; el de serie baila alrededor de la zona y no sirve para probar la proyección
    if (typeof globalThis.__brDebugHr === 'function') {
      try { const r = globalThis.__brDebugHr(engine.getState()); if (r && Number(r.bpm) > 0) return r; } catch { /* sigue el de serie */ }
    }
    const seg = engine.getState().segment;
    if (!seg) return null;
    let t;
    try { t = hrTargetForZone(seg.zone, getState().profile || {}); } catch { return null; }
    const now = Date.now();
    const at = now - (now % 5000);
    return { bpm: Math.round((t.min + t.max) / 2 + 11 * Math.sin(at / 30000)), at };
  }

  /* ───────── Cadencia que mide el Apple Watch: chip junto al ritmo (sin velocidad del reloj ni avisos) ───────── */
  function speedCtx(s) {
    return {
      t: Date.now(), appKmh: Number(s?.currentSpeed) || 0, appKm: Number(s?.distanceKm) || 0,
      running: s?.status === 'running' && !countingDown,
      elapsed: Number(s?.totalElapsed) || 0,   // s de clase: para la serie del reloj que se guarda en la sesión
    };
  }

  /** Cada tick: sigue los cambios de velocidad de la clase, alimenta el reloj simulado (?debug=speed) y pinta el chip. */
  function speedTick(s) {
    if (!speedTrack) return;
    const ctx = speedCtx(s);
    speedTrack.tick(ctx);
    if (speedSim) {
      const smp = speedSim.next(ctx);
      if (smp) onWatchSpeed(smp);
    }
    renderEst();
  }

  /**
   * Lectura nueva del reloj (o del simulado): se apunta para la cadencia y la serie de la sesión. Nada más: el aviso
   * de «¿has cambiado la cinta?» y su voz se quitaron el 15 nov (la velocidad del reloj no distingue tus velocidades).
   */
  function onWatchSpeed(smp) {
    if (disposed || !engine || !speedTrack || finishedHandled) return;
    if (!speedTrack.add(smp, speedCtx(engine.getState()))) return;
    renderEst();
  }

  /**
   * Chip «⌚ 172 p/min» en la línea del ritmo, junto a la velocidad de la clase: tu cadencia (pasos por minuto), que es
   * lo que el Watch mide bien. Sin fila nueva. Sale desde el principio de la clase si la app nativa puede mandarla
   * (reloj en la app y build 24 o posterior), en espera («–», apagado) hasta que el reloj te ve andar o correr.
   * «p/min» y no «ppm», para que no se confunda con el pulso.
   */
  function renderEst() {
    const box = refs.est;
    if (!box || !speedTrack) return;
    const v = speedTrack.view(Date.now());
    const show = !!v || speedExpected();
    if (box.hidden === show) { box.hidden = !show; scheduleHudRects(); }
    if (!show) return;
    const cad = v?.cadence ?? null;
    setText('estV', cad != null ? `${cad} p/min` : '–');
    const st = cad == null ? 'wait' : '';
    if (cache.estSt !== st) { cache.estSt = st; box.dataset.st = st; }
    const lbl = cad != null
      ? `Cadencia medida por el Watch: ${cad} pasos por minuto`
      : 'Cadencia del Watch: esperando a que andes o corras';
    if (cache.estLbl !== lbl) { cache.estLbl = lbl; box.setAttribute('aria-label', lbl); }
  }

  /** ¿Puede llegar la cadencia del Watch en esta clase? El reloj simulado, o la app nativa con el reloj y la build 24+. */
  function speedExpected() {
    if (speedSim) return true;
    if (!isNative()) return false;
    try {
      return !!nb.watchManaged?.() && (nativeStatus()?.caps || []).includes('live-speed');
    } catch { return false; }
  }

  /** Toque en el chip: el detalle (cadencia y zancada), unos segundos. Sin ninguna velocidad del reloj. */
  function showEstDetail() {
    const v = speedTrack?.view(Date.now());
    if (!v || v.cadence == null) {
      notify('El Watch mide tu cadencia (pasos por minuto): sale a los pocos segundos de ponerte a andar o correr.', { icon: 'watch', duration: 6000 });
      return;
    }
    const stride = v.stride != null ? ` · zancada ${v.stride.toFixed(2).replace('.', ',')} m` : '';
    notify(`Cadencia: ${v.cadence} pasos por minuto${stride}. La cadencia la mide el Watch; la zancada sale de la velocidad de la clase.`, { icon: 'watch', duration: 6000 });
  }

  /**
   * FC del HUD: con la app nativa y el reloj, tu pulso en directo (lectura de hace ≤ 15 s) y su zona de FC; si no,
   * el rango objetivo del tramo (lo de siempre en Safari).
   */
  function renderHr(seg = engine?.getState().segment) {
    if (!root || !refs.hr) return;
    const live = liveHr();
    const p = getState().profile || {};
    let target = null;
    try { target = seg ? segHrTarget(seg) : null; } catch { target = null; }
    if (live) {
      let z = 0;
      try { z = hrZoneOf(live.bpm, p); } catch { z = 0; }
      // abajo, con la cifra grande arriba: la media de la clase
      if (cache.hrAt !== live.at && engine?.getState().status === 'running') {
        cache.hrAt = live.at;
        cache.hrSum = (cache.hrSum || 0) + Number(live.bpm);
        cache.hrN = (cache.hrN || 0) + 1;
      }
      setText('hrZone', cache.hrN ? 'Media' : '');
      setText('hr', cache.hrN ? String(Math.round(cache.hrSum / cache.hrN)) : '–');
      let color = '';
      try { color = hrZones(p.hrMax || hrMaxFromAge(p.age || 46), p.hrRest)[z - 1]?.color || ''; } catch { color = ''; }
      if (cache.hrColor !== color) { cache.hrColor = color; refs.pulse?.style.setProperty('--hz', color || '#fff'); }
      cache.hrZoneKey = '';
    } else if (seg && (cache.hrLive || cache.hrZoneKey !== seg.zone)) {
      if (target) { setText('hrZone', `Z${target.zone}`); setText('hr', `${target.min}–${target.max}`); } else { setText('hrZone', ''); setText('hr', '–'); }
      cache.hrZoneKey = seg.zone;
    }
    renderPulse(live, target, p);
    const on = !!live;
    if (cache.hrLive !== on) {
      cache.hrLive = on;
      refs.hr.closest('.hud-m--hr')?.classList.toggle('is-live', on);
    }
  }

  /**
   * Pulso grande bajo la velocidad (tan importante como ella): la cifra en el color de tu zona de FC, una barra con la
   * zona objetivo del tramo y una marca donde vas, y «En zona / Alto / Bajo». Con el reloj en la app y aún sin lectura,
   * espera con la zona objetivo; en Safari, sin reloj, no sale (abajo queda el objetivo de siempre).
   */
  function renderPulse(live, target, p) {
    const box = refs.pulse;
    if (!box) return;
    const show = !!live || nb.watchManaged?.() || DEBUG_HR;
    if (box.hidden === show) box.hidden = !show;
    if (!show) return;
    const hrMax = p.hrMax || hrMaxFromAge(p.age || 46);
    const zones = hrZones(hrMax, p.hrRest);
    const lo = zones[0].min;
    const pos = (v) => `${Math.max(0, Math.min(100, ((v - lo) / Math.max(1, hrMax - lo)) * 100)).toFixed(1)}%`;
    const bpm = live ? Math.round(Number(live.bpm)) : 0;
    let st = 'wait';
    let pred = null;
    if (bpm && target) {
      st = bpm > target.max ? 'high' : bpm < target.min ? 'low' : 'in';
      // con el modelo: por debajo pero llegando a la zona antes de acabar el tramo → «Subiendo», no «Bajo» (el pulso
      // tarda ~1,5 min en llegar); por encima pero ya bajando a la zona → «Bajando»
      const tr = hrCoachTick.st?.tracker;
      const es = engine?.getState?.();
      if (dynModel && tr && es?.segment && st !== 'in') {
        try {
          const t = pulseTrend(dynModel, tr.a, {
            hrNow: bpm, remaining: es.segRemaining, speed: es.currentSpeed || es.segment.speed,
            incline: Number(es.segment.incline) || 0, load: hrCoachTick.st.load || 0, target,
          });
          if (t.st === 'rising' || t.st === 'falling') { st = t.st; pred = t.predicted; }
        } catch { /* sin predicción */ }
      }
    } else if (bpm) st = 'in';
    const key = `${bpm}|${target?.min}|${target?.max}|${st}|${pred}|${vamView?.st || ''}|${vamView ? Math.round((vamView.pct || 0) * 100) : ''}|${vamView?.proj || ''}|${raceView? `${raceView.pred}/${raceView.hrMax}` : ''}`;
    if (cache.pulseKey === key) return;
    cache.pulseKey = key;
    // el escenario (Modo visión) late con tu pulso y se tiñe de la zona si vas en ella
    try { scene?.event?.('hr', { bpm, min: target?.min || 0, max: target?.max || 0 }); } catch { /* sin escena */ }
    box.dataset.st = st;
    setText('pulseNum', bpm ? String(bpm) : '–');
    box.style.setProperty('--beat', bpm ? `${(60 / bpm).toFixed(3)}s` : '1s');
    if (target) {
      const zc = zones[target.zone - 1]?.color || '#fff';
      box.style.setProperty('--tz', zc);
      box.style.setProperty('--b0', pos(target.min));
      box.style.setProperty('--bw', `calc(${pos(target.max)} - ${pos(target.min)})`);
      setText('pulseObj', `${target.capped ? 'Hoy suave · ' : ''}Z${target.zone} · ${target.min}–${target.max}`);
    } else setText('pulseObj', '');
    if (bpm) box.style.setProperty('--m', pos(bpm));
    const d = target && bpm ? (st === 'high' ? bpm - target.max : st === 'low' ? target.min - bpm : 0) : 0;
    setText('pulseSt', st === 'wait' ? 'Esperando al reloj' : st === 'rising' ? `Subiendo · ~${pred}` : st === 'falling' ? `Bajando · ~${pred}`
      : st === 'high' ? `Alto · +${d}` : st === 'low' ? `Bajo · −${d}` : 'En zona');
    // Test VAM: durante los escalones no hay zona objetivo; se ve cuánto te queda hasta tu máximo
    if (vamView) {
      box.dataset.st = vamView.st === 'margin' ? 'in' : vamView.st === 'wait' ? 'wait' : 'high';
      // … y, desde el quinto escalón, entre qué velocidades saldrá tu VAM a este paso (js/training/vam-projection.js)
      const pctTxt = vamView.pct ? `${Math.round(vamView.pct * 100)} %` : '';
      // (espacios duros y «word joiner» tras la raya: el rango «13,0–14,0» no se parte entre dos líneas)
      setText('pulseObj', vamView.proj ? `${pctTxt ? `${pctTxt} · ` : ''}VAM\u00a0≈\u00a0${vamView.proj.replace('–', '–\u2060')}` : pctTxt ? `${pctTxt} de tu FC máx.` : '');
      setText('pulseSt', VAM_TEXT[vamView.st] || '');
    }
    // Carrera: no hay zona que cumplir. La barra enseña con qué pulso cruzarías la meta a este ritmo frente a tu máxima
    // (la franja buena va de máxima − 8 a máxima) y si te pasas, vas bien o te queda margen.
    if (raceView && raceView.hrMax) {
      const rp = Number.isFinite(raceView.pred) ? raceView.pred : null;
      const rs = rp == null ? 'wait' : rp > raceView.hrMax ? 'high' : rp < raceView.hrMax - 8 ? 'low' : 'in';
      box.dataset.st = rs;
      box.style.setProperty('--tz', zones[4]?.color || '#fff');
      box.style.setProperty('--b0', pos(raceView.hrMax - 8));
      box.style.setProperty('--bw', `calc(${pos(raceView.hrMax)} - ${pos(raceView.hrMax - 8)})`);
      if (rp != null) box.style.setProperty('--m', pos(rp));
      setText('pulseObj', `Tu máxima · ${raceView.hrMax}`);
      setText('pulseSt', rp == null ? 'Carrera' : rs === 'high' ? `Te pasas · meta ~${rp}` : rs === 'low' ? `Con margen · meta ~${rp}` : `Vas bien · meta ~${rp}`);
    }
  }

  /** «Siguiente» del lower third (también tras un ajuste de velocidad, que puede cambiar el tramo siguiente). */
  /**
   * Inclinación, solo cuando hay que tocarla (con la cinta en cuesta casi no se notaba): antes de cada cambio, «Sube a
   * 4 %» con la cuenta atrás (desde el pre-aviso de la voz) y, al cambiar, «Inclinación 4 %» destacado 6 s con
   * vibración. El resto del tiempo no ocupa pantalla (queda el «· 4 %» pequeño junto al ritmo).
   */
  function renderIncline(s) {
    const box = refs.incl;
    if (!box) return;
    const seg = s.segment;
    const cur = Number(seg?.incline) || 0;
    const nx = s.nextSegment;
    const now = Date.now();
    if (cache.inclIdx !== s.segIndex) {
      const prev = cache.inclIdx == null ? 0 : cache.inclCur || 0;
      if (cache.inclIdx != null && Math.abs(cur - prev) >= 0.25 && s.status === 'running') {
        cache.inclFlashUntil = now + 6000;
        timerHaptic('warning');
      }
      cache.inclIdx = s.segIndex;
      cache.inclCur = cur;
    }
    const lead = clamp(Number(getState().treadmill?.announceLead) || 10, 3, 30);
    const left = Math.ceil((s.segRemainingReal ?? s.segRemaining) - 1e-6);
    const nInc = Number(nx?.incline) || 0;
    let st = 'off';
    let txt = '';
    let cd = '';
    if (nx && Math.abs(nInc - cur) >= 0.25 && left <= lead && s.status === 'running') {
      st = 'pre';
      txt = nInc === 0 ? 'Inclinación a 0' : `${nInc > cur ? 'Sube' : 'Baja'} a ${fmt.dec1(nInc).replace(',0', '')} %`;
      cd = `en ${left} s`;
    } else if (now < (cache.inclFlashUntil || 0)) {
      st = 'now';
      txt = cur === 0 ? 'Cinta plana' : `Inclinación ${fmt.dec1(cur).replace(',0', '')} %`;
    }
    const key = `${st}|${txt}|${cd}`;
    if (cache.inclKey === key) return;
    cache.inclKey = key;
    box.hidden = st === 'off';
    box.dataset.st = st;
    box.dataset.dir = st === 'pre' ? (nInc > cur ? 'up' : 'down') : '';
    setText('inclTxt', txt);
    setText('inclCd', cd);
  }

  function renderNext(s) {
    if (!refs.next || !s.segment) return;
    const seg = s.segment;
    const next = s.nextSegment;
    let arrowHtml;
    let lbl;
    let txt;
    let diff = 0;
    const am = s.amrap;
    // AMRAP: «Luego · 1:00 · Trotar 8,3» es la fase siguiente (salvo que el tope llegue antes)
    if (am && !(am.capLeft <= am.phaseLeftSec + 1)) {
      diff = am.nextSpeed - am.speed;
      const arrow = diff > 0.05 ? 'arrow-up' : diff < -0.05 ? 'arrow-down' : null;
      arrowHtml = arrow ? icon(arrow, 14, { stroke: 2.8 }) : '<span class="hud-lt__eq">=</span>';
      const len = am.nextPhase === 'rest' ? (am.restSec ? fmt.clock(am.restSec) : `${am.restM} m`) : `${am.workM} m`;
      lbl = `Luego · ${len}`;
      txt = `<span class="hud-lt__nn">${esc(ZONES[am.nextZone]?.short || zoneName(am.nextZone))}</span> <b class="hud-lt__ns">${esc(fmt.speed(am.nextSpeed))}</b>`;
    } else if (next) {
      diff = next.speed - seg.speed;
      const arrow = diff > 0.05 ? 'arrow-up' : diff < -0.05 ? 'arrow-down' : null;
      arrowHtml = arrow ? icon(arrow, 14, { stroke: 2.8 }) : '<span class="hud-lt__eq">=</span>';
      lbl = `Siguiente · ${fmt.clock(next.sec)}`;
      // nombre y velocidad por separado: si no cabe, se recorta el nombre, nunca la cifra que pones en la cinta
      // Test VAM: el siguiente escalón se nombra como tal («Escalón 5 · 9,5»), no por su zona
      const nm = workout.isTest && Number(next.stage) > 0 ? `Escalón ${next.stage}` : ZONES[next.zone]?.short || zoneName(next.zone);
      txt = `<span class="hud-lt__nn">${esc(nm)}</span> <b class="hud-lt__ns">${esc(fmt.speed(next.speed))}</b>`;
    } else {
      arrowHtml = icon('flag', 13, { stroke: 2.4 });
      lbl = 'Último tramo';
      txt = '<span class="hud-lt__nn">¡A por el final!</span>';
    }
    setHtml('nextArrow', arrowHtml);
    setText('nextLbl', lbl);
    setHtml('nextTxt', txt);
    refs.next.classList.toggle('is-up', diff > 0.05);
    refs.next.classList.toggle('is-down', diff < -0.05);
    refs.next.classList.toggle('is-last', !next);
  }

  function update(s) {
    if (!root) return;
    // «Ruta real»: el mapa sale con el HUD (también al retomar en pausa) y sigue el km en cada tic
    try { rrTick(s); } catch (err) { reportOnce(err); }
    if (breathOn) { try { breathTick(s); } catch (err) { reportOnce(err); } }
    if (cache.status !== s.status) {
      cache.status = s.status;
      root.dataset.status = s.status;
      const label = s.status === 'running' ? 'Pausar' : s.status === 'paused' ? 'Reanudar' : 'Empezar';
      refs.toggle?.setAttribute('aria-label', label);
      // Al arrancar o reanudar, los controles se recogen; en pausa se quedan
      if (s.status === 'running') ctlUntil = 0;
      // En pausa el aviso «Mantén pulsado ♪…» (solo tiene sentido corriendo) taparía el rótulo «En pausa»
      if (s.status === 'paused' && sndHintOff) { sndHintOff(); sndHintOff = null; }
      syncCtl();
    }
    feedScene(s);
    // «Transcurrido» = lo que has corrido de verdad (activeSec): ⏭ y «No puedo más» no lo inflan. «Restante» = lo que
    // queda de clase desde aquí. La posición en la clase sigue en la línea de progreso y en el cursor del perfil.
    const ran = Number.isFinite(s.activeSec) ? s.activeSec : s.totalElapsed;
    setText('elapsed', fmt.clock(Math.floor(ran + 1e-6)));
    // Test VAM: acaba cuando no puedas más, así que no hay cuenta atrás ni línea de progreso hasta que termina; en la
    // vuelta a la calma, que sí tiene duración, vuelven (css: .pl.is-open-end)
    const openEnd = !!workout.isTest && !s.test && s.status !== 'finished';
    if (cache.openEnd !== openEnd) { cache.openEnd = openEnd; root.classList.toggle('is-open-end', openEnd); }
    setText('remaining', openEnd ? '' : `−${fmt.clock(Math.ceil((s.totalRemainingReal ?? s.totalRemaining) - 1e-6))}`);
    setScale('topFill', openEnd ? 0 : s.progress);
    const seg = s.segment;
    if (seg) {
      setScale('segFill', seg.sec ? s.segElapsed / seg.sec : 0);
      const left = Math.ceil((s.segRemainingReal ?? s.segRemaining) - 1e-6);
      setRoll('segLeft', fmt.clock(left));
      const final = s.status === 'running' && left <= 3 && !!s.nextSegment;
      const soon = s.status === 'running' && left <= 10 && !!s.nextSegment;
      if (cache.final !== final) {
        cache.final = final;
        refs.segLeft?.classList.toggle('is-final', final);
      }
      if (cache.soon !== soon) {
        cache.soon = soon;
        refs.next?.classList.toggle('is-soon', soon);
      }
      const sp = fmt.speed(s.currentSpeed);
      if (cache.speed !== sp) {
        setRoll('speed', sp);
        if (refs.speedGlow) refs.speedGlow.textContent = sp;
      }
      setText('pace', fmtPaceKmh(s.currentSpeed || seg.speed));
      renderIncline(s);
      const a = s.adjustments?.[seg.zone];
      setText('adjBadge', a ? `${a > 0 ? '+' : '−'}${fmt.speed(Math.abs(a))}` : '');
    }
    setText('km', fmt.km(s.distanceKm));
    setText('kcal', fmt.int(s.kcal));
    if (seg) renderHr(seg);
    try { amrapHud(s); } catch (err) { reportOnce(err); }
    try { speedTick(s); } catch (err) { reportOnce(err); }
    updateGhost(s);
    updateProfile(s);
    if (bcast || boxHud || luciaMk) { try { bcSync(s); } catch (err) { reportOnce(err); } }
    if (boxHud) { try { boxSync(s); } catch (err) { reportOnce(err); } }
    if (luciaMk) { try { luciaSync(s); } catch (err) { reportOnce(err); } }
    if (respira) { try { respiraSync(s); } catch (err) { reportOnce(err); } }
    mo('tick', s);
  }

  /** Como setText, pero con cifras rodantes (motion.js) si el módulo está; el texto del nodo es siempre el valor. */
  function setRoll(key, value) {
    if (cache[key] === value || !refs[key]) return;
    cache[key] = value;
    if (mo('roll', refs[key], value) !== true) refs[key].textContent = value;
  }

  /** Pantalla de bloqueo / Centro de control: en pausa la barra se detiene (playbackRate 0). */
  function syncPosition() {
    if (!engine) return;
    const s = engine.getState();
    setPosition(s.totalElapsed, s.totalSec, s.status === 'running' ? 1 : 0);
  }

  /* ═════════════════ Interacción ═════════════════ */
  function onLiveClick(e) {
    if (locked || countingDown || finale) return;
    const b = e.target.closest('[data-act]');
    if (!b) {
      // Ayuda para respirar: un toque en el círculo al soltar el aire y el círculo sigue contigo (los controles, fuera de él)
      if (respiraOpen && cache.status === 'running' && !e.target.closest('input, .hud-check') && respira?.hit(e.clientX, e.clientY)) {
        const per = respira.tap(performance.now() / 1000);
        haptic(per ? 'success' : 'light');
        if (per) breathLearn(per);      // antes de colocar el círculo: que arranque ya con tu patrón
        sceneEvent('breathsync'); if (cache.ctl) hideCtl();
        return;
      }
      // Toque en cualquier hueco: muestra/oculta los controles mientras corres
      if (cache.status === 'running' && !e.target.closest('button, a, input, .pl-lock, .hud-done')) {
        if (cache.ctl) hideCtl();
        else { showCtl(); haptic('light'); }
      }
      return;
    }
    const act = b.dataset.act;
    // Soltar el dedo tras la pulsación larga de ♪ (que ya abrió «Sonido») no apaga la música
    if (act === 'music' && performance.now() - sndHeldAt < 1200) { sndHeldAt = -1e9; return; }
    if (act === 'est') { showEstDetail(); return; }
    if (act === 'respira') { haptic('light'); respiraSet(!respiraOpen); return; }
    if (cache.status === 'running' && act !== 'toggle') showCtl();
    if (act === 'toggle') onToggle();
    else if (act === 'tv') toggleTv();
    else if (act === 'head') toggleHead();
    else if (act === 'prev') doSkip(-1);
    else if (act === 'next') doSkip(1);
    else if (act === 'exit') onExit();
    else if (act === 'lock') setLocked(true);
    else if (act === 'mute') toggleMute(b);
    else if (act === 'music') toggleMusic();
    else if (act === 'list') openStructure();
    else if (act === 'endtest') doEndTest();
    else if (act === 'check') answerCheck(b.dataset.a);
    else if (yt && (act === 'yt-next' || act === 'yt-shuffle')) ytBarAct(act, b);
  }

  function onToggle() {
    if (!engine) return;
    const s = engine.getState();
    if (s.status === 'running') {
      engine.pause();
      haptic('medium');
      return;
    }
    if (s.status === 'finished') return;
    unlockAudioNow();
    initMusic();
    keepAwake();
    ensureCoach();
    haptic('medium');
    if (s.status === 'ready') {
      runCountdown(() => { engine.start(); startHead(); });
    } else if (needsCountdown) {
      needsCountdown = false;
      runCountdown(() => engine.resume());
    } else {
      engine.resume();
    }
  }

  /** ⏮ / ⏭. fromCmd (orden del reloj): sin diálogos ni avisos; devuelve false si no se pudo saltar. */
  function doSkip(dir, fromCmd = false) {
    if (!engine || countingDown) return false;
    const s0 = engine.getState();
    if (s0.status !== 'running' && s0.status !== 'paused') return false;
    if (s0.inTestStage) {
      if (!fromCmd) notify('Durante el test, aguanta o pulsa «No puedo más»', { icon: 'gauge' });
      return false;
    }
    if (dir > 0 && s0.segIndex >= s0.segCount - 1) {
      if (fromCmd) return false; // el reloj pregunta él («¿Terminar ya?») y manda end
      if (confirmOpen) return false; // un solo diálogo aunque se pulse ⏭ varias veces
      confirmOpen = true;
      confirmDialog({
        title: '¿Terminar ya?',
        message: 'Es el último tramo. Guardaremos lo que llevas hecho.',
        confirmText: 'Terminar',
        cancelText: 'Seguir',
      }).then((yes) => { confirmOpen = false; if (yes && engine && !disposed) engine.finish(); }, () => { confirmOpen = false; });
      return false;
    }
    // Los bugs de la serie que dejas atrás ya no son actuales (el del tramo nuevo, si lo hay, llega con el salto)
    dropBugs(['rep', 'stage']);
    suppressCoach = true;
    const done = engine.skip(dir);
    suppressCoach = false;
    if (!done) return false;
    const s = engine.getState();
    if (s.status === 'finished') return true;
    if (dir > 0) noteSkip(s0.totalElapsed, s.totalElapsed);
    mark(s.status === 'running', s.totalElapsed);
    rebaseGhost(s0.totalElapsed, s.totalElapsed);
    // Reposiciona y anuncia el tramo nuevo ("¡Ahora! Correr rápido, 11,5…")
    coachCall('seek', s.totalElapsed, { announce: s.status === 'running' });
    lastCoachPos = s.totalElapsed;
    musicSeek(s);
    doBeep('go');
    haptic('light');
    return true;
  }

  function doEndTest() {
    if (!engine) return false;
    const pos0 = engine.getState().totalElapsed;
    suppressCoach = true;
    const done = engine.endTest();
    suppressCoach = false;
    if (!done) return false;
    const s = engine.getState();
    noteSkip(pos0, s.totalElapsed);
    mark(s.status === 'running', s.totalElapsed);
    rebaseGhost(pos0, s.totalElapsed);
    coachCall('seek', s.totalElapsed);
    lastCoachPos = s.totalElapsed;
    musicSeek(s);
    const vam = s.test?.vam;
    coachCall('say', 'testEnd', { vam: vam ? fmt.speed(vam) : '', speed: s.test?.lastStageSpeed ?? '', stage: s.test?.stage ?? '' });
    timerHaptic('heavy');
    doBeep('done');
    dropBugs(['stage']);
    if (vam) showBug({ lbl: 'VAM', val: fmt.speed(vam), sub: 'km/h', color: '#7D7AFF', kind: 'vam' });
    notify('¡Test terminado! Ahora, vuelta a la calma', { icon: 'gauge', duration: 4200 });
    return true;
  }

  /* ═════════════════ Modo pulso (js/player/hr-coach.js) ═════════════════ */
  // Con pulso en directo del reloj: si vas fuera de la zona del tramo un buen rato, ajusta ±0,2 km/h con el mismo
  // camino que los botones − / + (el coach confirma la velocidad nueva). Sin pulso no hace nada. Se apaga con
  // localStorage 'ritmup.hrcoach' = 'off'.
  // (estado colgado de la propia función: las declaraciones de aquí abajo están después del return de mount)
  /** Día «cargado»: a esta velocidad, ya estabilizado, el pulso va ≥ 8 ppm sobre tu normal (js/training/hr-model.js)
   *  durante 2 min. Se avisa una vez por clase; el modo pulso ya se encarga de la velocidad. */
  function fatigueCheck(st, s, now) {
    if (st.warned) return;
    const live = liveHr();
    if (live && Number(live.bpm) > 0) st.buf.push([now, Number(live.bpm)]);
    st.buf = st.buf.filter((p) => now - p[0] <= 60000);
    const seg = s.segment;
    if (!seg || !['jog', 'run', 'fast'].includes(seg.zone) || s.segElapsed < 150 || st.buf.length < 6) { st.highSince = 0; return; }
    if (st.model === undefined) st.model = buildHrModel(getState().history || []);
    if (!st.model) return;
    const avg = st.buf.reduce((a, p) => a + p[1], 0) / st.buf.length;
    const over = Math.round(avg - st.model.at(Number(s.currentSpeed) || seg.speed));
    if (over < 8) { st.highSince = 0; return; }
    if (!st.highSince) st.highSince = now;
    if (now - st.highSince < 120000) return;
    st.warned = true;
    diagMark('pulso.cargado', { ppm: over });
    coachCall('say', 'hrNote', { cue: 'day' }); // corriendo no da tiempo a leerlo: también con la voz
    notify(`Hoy tu pulso va ${over} ppm más alto de lo normal a esta velocidad. Si no te encuentras bien, baja el ritmo: hoy cuenta igual.`, { icon: 'heart', duration: 8000 });
  }

  /**
   * Vuelta a la calma a tu velocidad de verdad: unos segundos antes de entrar (y entre sus escalones), si lo que
   * vienes corriendo va ya por debajo de lo que marca la vuelta a la calma (porque el pulso o tú habéis bajado el
   * tramo), sus escalones se rebajan para que la clase nunca «suba» para enfriar. Vale con pulso y sin él. La voz y
   * «Siguiente» se rehacen con la velocidad buena.
   */
  function calmCap(s) {
    if (!engine || countingDown || workout?.isTest || s.status !== 'running') return;
    const seg = s.segment;
    const nx = s.nextSegment;
    if (!seg || !nx || nx.zone !== 'cooldown' || seg.zone === 'walk' || seg.zone === 'warmup') return;
    if (calmCap.seg === s.segIndex) return;
    const lead = clamp(Number(getState().treadmill?.announceLead) || 10, 3, 30);
    if (s.segRemaining > lead + 8 || s.segRemaining < 1.5) return;
    calmCap.seg = s.segIndex;
    const cur = Number(s.currentSpeed) || Number(seg.speed) || 0;
    const caps = calmCaps(engine.getSegments?.() || [], s.segIndex + 1, cur);
    let changed = 0;
    for (const c of caps) if (engine.setSegmentSpeed?.(c.index, c.speed)) changed++;
    if (!changed) return;
    diagMark('calma.tope', { vas: cur, era: nx.speed, queda: caps[0].speed });
    renderNext(engine.getState());
    renderProfile();
    if (coach) {
      const s2 = engine.getState();
      coachCall('destroy');
      coach = makeCoach();
      coachCall('seek', s2.totalElapsed);
      lastCoachPos = s2.totalElapsed;
    }
  }

  /**
   * Pulso perdido: llegaba del reloj y lleva 90 s sin llegar con la clase en marcha. Sin pulso, ni el modo pulso ni la
   * guía de carrera pueden corregir nada, así que se dice (voz y rótulo), como mucho dos veces por clase.
   */
  function hrLostCheck(st, s, now) {
    if (!engine || countingDown) return;
    const live = liveHr();
    const at = Number(live?.at) || 0;
    if (live && Number(live.bpm) >= 40 && now - at <= 15000) {
      if (at !== st.hrOkAt) st.hrOkN = (st.hrOkN || 0) + 1;
      st.hrOkAt = at;
      st.hrSeenAt = now;
      st.hrLostSaid = false;
      return;
    }
    if (s.status !== 'running') { if (st.hrSeenAt) st.hrSeenAt = now; return; } // parado no cuenta
    if ((st.hrOkN || 0) < 6 || !st.hrSeenAt || st.hrLostSaid || (st.hrLostN || 0) >= 2) return;
    if (now - st.hrSeenAt < 90000) return;
    st.hrLostSaid = true;
    st.hrLostN = (st.hrLostN || 0) + 1;
    diagMark('pulso.perdido', { s: Math.round((now - st.hrSeenAt) / 1000) });
    coachCall('say', 'hrNote', { cue: 'lost' });
    notify('No llega tu pulso del reloj. Mira que el entreno siga en marcha en el Watch', { icon: 'heart', duration: 7000 });
  }

  /**
   * Recuperación a tu pulso: unos segundos antes del pre-aviso de la voz, si el tramo que viene es más suave y llegas
   * pasado de su zona (o el modo pulso ya te bajó en este), la recuperación baja (hr-shape.js recoverySpeed). Así la
   * voz anuncia ya la velocidad buena y la recuperación nunca queda casi igual que lo que te acaba de bajar.
   */
  function recoveryCheck(st, s, now) {
    const live = liveHr();
    st.rbuf = (st.rbuf || []).filter((p) => now - p[0] <= 20000);
    if (live && Number(live.bpm) > 0 && now - (Number(live.at) || now) <= 15000) st.rbuf.push([now, Number(live.bpm)]);
    const seg = s.segment;
    const nx = s.nextSegment;
    if (!seg || !nx || s.status !== 'running' || st.recSeg === s.segIndex) return;
    // calentar, vuelta a la calma y caminar siguen el plan: el pulso no las baja (la vuelta a la calma ya lleva su tope)
    if (CALM_ZONES.has(nx.zone)) return;
    const lead = clamp(Number(getState().treadmill?.announceLead) || 10, 3, 30);
    if (s.segRemaining > lead + 5 || s.segRemaining < 1.5) return;
    if (st.rbuf.length < 3) return;
    st.recSeg = s.segIndex;
    const hr = st.rbuf.reduce((a, p) => a + p[1], 0) / st.rbuf.length;
    let nextTarget = null;
    try { nextTarget = segHrTarget(nx); } catch { nextTarget = null; }
    let v = recoverySpeed({
      cur: seg, next: nx, hr, nextTarget, curSpeed: s.currentSpeed, coachLowered: (hrCoachAdj[seg.zone] || 0) < 0,
    });
    // el trote nunca baja de tu suelo (medido contra tu velocidad de trote, no contra lo ya rebajado)
    if (v != null && nx.zone === 'jog') {
      const st0 = getState();
      v = Math.max(v, jogFloor(st0.levels, { pushy: isHardEffort(st0.profile), minSpeed: st0.treadmill?.minSpeed ?? 1, recovery: Number(nx.sec) <= REC_MAX_SEC }));
      if (v > nx.speed - 0.2 + 1e-9) v = null;
    }
    if (v == null || !engine.setSegmentSpeed?.(s.segIndex + 1, v)) return;
    diagMark('pulso.recupera', { ppm: Math.round(hr), kmh: v, era: nx.speed });
    renderNext(engine.getState());
    renderProfile();
    // la voz se rehace con la velocidad nueva (el pre-aviso y el cambio ya la dicen)
    if (coach) {
      const s2 = engine.getState();
      coachCall('destroy');
      coach = makeCoach();
      coachCall('seek', s2.totalElapsed);
      lastCoachPos = s2.totalElapsed;
    }
    coachCall('say', 'hrNote', { cue: 'rec' }); // el porqué, con la voz; la velocidad la dice el pre-aviso
    notify(`Pulso alto (${Math.round(hr)}): la recuperación, más suave · ${fmt.speed(v)} km/h`, { icon: 'heart', duration: 5000 });
  }

  /**
   * Modo pulso con el modelo de tu pulso (hr-control.js). Cada segundo: lleva la cuenta de tu pulso de hoy (tracker),
   * y decide con predicción, no a toro pasado:
   * · antes de cada tramo (unos segundos antes del pre-aviso), su velocidad con el pulso con el que vas a llegar
   *   (recuperaciones más suaves si no te dejarían bajar; tramos largos a su zona);
   * · durante un tramo de trabajo, si con esta velocidad vas a acabar fuera de la zona, la que te deja dentro
   *   (cada ≥ 45 s, ±0,5 como mucho, 10 por clase; los arreones cortos nunca suben).
   */
  /** Seguidor de tu pulso de hoy (lo comparten el modo pulso de las clases y la guía de carrera). → tracker o null */
  function dynTrack(st, s, now) {
    const seg = s.segment;
    // Parado: al volver, el pulso real ya no es el que seguía el modelo (ver más abajo)
    if (!seg || s.status !== 'running') { st.dynPos = s.totalElapsed; if (st.tracker) st.dynResync = true; return null; }
    const live = liveHr();
    if (!st.tracker) { st.tracker = createTracker(dynModel); st.load = 0; st.dynPos = s.totalElapsed; st.dynN = 0; st.dynLast = -Infinity; }
    // segundos de reloj: en el tramo de carrera con la velocidad retocada la posición no va segundo a segundo
    let dt = Math.max(0, (s.totalElapsed || 0) - (st.dynPos ?? s.totalElapsed)) / (Number(s.rate) > 0 ? Number(s.rate) : 1);
    // Salto de tramo (⏭) o de posición: esos segundos no se han corrido; ni cargan ni mueven el modelo
    if (dt > 6) { dt = 0; st.dynResync = true; }
    st.dynPos = s.totalElapsed;
    st.dynClock = (st.dynClock ?? s.totalElapsed) + dt;
    // La velocidad a la que corres de verdad: la del reloj si se puede decidir con ella (calibrada, clase asentada) y
    // se aparta de la clase; si no, la de la clase. Con ella se lleva la carga y la cuenta de tu pulso de hoy.
    let realNow = null;
    try { realNow = speedTrack?.real?.(now) || null; } catch { realNow = null; }
    const eff = effectiveSpeed(s.currentSpeed || seg.speed, realNow);
    st.dev = eff.dev;
    if (eff.real && !st.realSaid) { st.realSaid = true; diagMark('pulso.velreal', { clase: s.currentSpeed || seg.speed, real: eff.v }); }
    st.load += (Math.max(0, eff.v - 8.5) * dt) / 60;
    const fresh = live && Number(live.bpm) >= 40 && now - (Number(live.at) || 0) <= 15000 && live.at !== st.dynAt;
    let bpm = null;
    if (fresh) {
      st.dynAt = live.at;
      const v = Number(live.bpm);
      if (st.dynResync) {
        // Tras una pausa o un salto: reengancharse a la lectura sin tocar lo aprendido del día, y 90 s sin decidir
        // nada (una parada de 2 min hacía creer que «ibas sobrado» y subía la velocidad)
        st.tracker.resync(st.dynClock, v);
        st.dynResync = false;
        st.dynQuietUntil = now + 90000;
        st.dynSeen = now;
      } else if (dynModel.starter || st.tracker.plausible(v)) {
        bpm = v;
        st.dynSeen = now;
        st.dynOdd = 0;
      } else {
        // Lectura imposible para esta velocidad (el reloj se queda en 80 corriendo o se engancha a la cadencia): no
        // entra al seguidor ni mueve ninguna velocidad. Antes subió la cinta 3 km/h en tres minutos.
        st.dynOdd = (st.dynOdd || 0) + 1;
        if (st.dynOdd === 3) diagMark('pulso.raro', { ppm: Math.round(v) });
      }
    }
    const incl = Number(seg.incline) || 0;
    st.tracker.step(st.dynClock, eff.v, incl, st.load, bpm);
    return st.tracker.hr == null ? null : st.tracker;
  }

  /** ¿Se puede decidir ahora con el pulso? Hace falta una lectura creíble de hace ≤ 15 s y no venir de una pausa. */
  // OJO: tiene que ser `function` (se iza). Esto va después del `return` de mount: un `const` aquí no se inicializa
  // nunca y usarlo lanza un error en cada tic. Pasó en la 1.30.0 y 1.30.1: el modo pulso con tu modelo y la guía de
  // carrera se quedaron mudos sin que ninguna prueba lo viera (tools/test-player-scope.mjs lo vigila ahora).
  function dynReady(st, now) {
    return now - (st.dynSeen || 0) <= 15000 && !(now < (st.dynQuietUntil || 0)) && !st.dynResync;
  }

  /**
   * Guía de carrera (js/training/race-guide.js): en el tramo de carrera no se busca una zona, sino llegar a la meta
   * lo antes posible sin pasarte de tu pulso máximo. Con el modelo de tu pulso calcula cómo cruzarías la meta a este
   * ritmo y baja o sube la velocidad lo justo. Si la corriges tú dos veces, deja de tocarla y solo te avisa.
   */
  function raceGuideTick(st, s, now) {
    const tr = dynTrack(st, s, now);
    if (!tr || !dynReady(st, now)) return;
    const pf = getState().profile || {};
    if (!raceRun.guide) raceRun.guide = createRaceGuide({ hrMax: pf.hrMax || hrMaxFromAge(pf.age || 40) });
    const tm = getState().treadmill || {};
    const done = Number(s.segKm) || 0;
    const r = raceRun.guide.step({
      nowMs: now, raceSec: Number(s.segRealSec) || 0, doneKm: done, remKm: Math.max(0, race.km - done),
      speed: s.currentSpeed || s.segment.speed, hr: tr.hr, model: dynModel, a: tr.a, load: st.load,
      starter: !!dynModel.starter, minSpeed: tm.minSpeed ?? 1, maxSpeed: tm.maxSpeed ?? 20, manualAtMs: manualAdj.at,
    });
    raceView = { pred: raceRun.guide.predicted, hrMax: pf.hrMax || hrMaxFromAge(pf.age || 40) };
    // «Vas bien para tu meta»: unos segundos después de pasar cada kilómetro (menos el último), si con este ritmo
    // llegas dentro de tu margen y la guía no ha tenido que tocar nada en el último minuto y medio. Lo bueno también se dice.
    const kmDone = Math.floor(done + 1e-6);
    if (!r && kmDone >= 1 && raceRun.okKm !== kmDone && done - kmDone >= 0.03 && done - kmDone <= 0.15 && race.km - done > 1.05) {
      raceRun.okKm = kmDone;
      const p = raceView.pred;
      if (Number.isFinite(p) && p <= raceView.hrMax && p >= raceView.hrMax - 8 && now - (raceRun.movedAt || 0) > 90000) {
        diagMark('carrera.bien', { km: kmDone, meta: p });
        coachCall('say', 'hrNote', { cue: 'raceok' });
      }
    }
    if (!r) return;
    const delta = fmt.speed(r.tenths / 10);
    const adviseOnly = manualAdj.n >= 2 && r.reason !== 'alarm';
    if (adviseOnly) {
      diagMark('carrera.aviso', { dir: r.dir, ppm: r.hr, meta: r.predicted });
      const cur = Number(s.currentSpeed) || s.segment.speed;
      coachCall('say', 'advise', { cue: r.dir < 0 ? 'racedown' : 'raceup', speed: fmt.speed(Math.round((cur + r.dir * r.tenths / 10) * 10) / 10) });
      notify(r.dir < 0
        ? `A este ritmo cruzarías la meta a ${r.predicted} ppm y tu máxima es ${r.hrMax}. Para llegar, baja ${delta} km/h`
        : `Vas con margen: cruzarías la meta a ${r.predicted} ppm. Puedes subir ${delta} km/h`, { icon: 'heart', duration: 7000 });
      return;
    }
    let applied = 0;
    for (let i = 0; i < r.tenths; i++) if (doAdjust(r.dir, 'hrAdjust', { dir: r.dir, alarm: r.reason === 'alarm', race: true })) applied++;
    if (!applied) return;
    raceRun.movedAt = now;
    const zone = s.segment.zone;
    hrCoachAdj[zone] = Math.round(((hrCoachAdj[zone] || 0) + r.dir * applied / 10) * 10) / 10;
    diagMark('carrera.guia', { dir: r.dir, kmh: applied / 10, ppm: r.hr, meta: r.predicted, motivo: r.reason });
    const got = fmt.speed(applied / 10);
    notify(r.reason === 'alarm'
      ? `Pulso muy alto (${r.hr}, tu máxima es ${r.hrMax}): bajamos ${got} km/h`
      : r.dir < 0
        ? `A este ritmo cruzarías la meta a ${r.predicted} ppm y tu máxima es ${r.hrMax}: bajamos ${got} km/h para llegar`
        : `Vas con margen (cruzarías la meta a ${r.predicted} ppm): subimos ${got} km/h`, { icon: 'heart', duration: 6500 });
  }

  function dynTick(st, s, now) {
    const seg = s.segment;
    const tr = dynTrack(st, s, now);
    if (!tr) return;
    // la velocidad con la que empezó este tramo: el control en directo no se aparta de ella más de −0,8 / +0,5
    if (st.baseSeg !== s.segIndex) { st.baseSeg = s.segIndex; st.baseSpeed = s.currentSpeed || seg.speed; }
    // Pico de pulso de cada serie de trabajo, por zona: la siguiente serie no sube si en la anterior ya rozaste el techo
    if (st.peakSeg !== s.segIndex) {
      if (st.peakZone && st.peakHr) (st.zonePeak || (st.zonePeak = {}))[st.peakZone] = st.peakHr;
      st.peakSeg = s.segIndex;
      st.peakZone = seg.zone === 'run' || seg.zone === 'fast' ? seg.zone : null;
      st.peakHr = 0;
    }
    if (st.peakZone && Number.isFinite(tr.hr)) st.peakHr = Math.max(st.peakHr, tr.hr);
    // Sin una lectura creíble y reciente (reloj mudo, lectura imposible, recién vuelto de una pausa) no se decide nada
    if (!dynReady(st, now)) return;
    // Si ya has corregido la velocidad dos veces en esta clase, mandas tú: la app deja de tocarla y solo avisa
    const hands = manualAdj.n >= 2;
    // Entreno exigente: un día de pulso alto no convierte la sesión en suave por adelantado. Se decide con tu pulso
    // real de hoy (sin exagerarlo) y los techos de la zona siguen mandando: si los pasas, baja igual.
    const pushy = isHardEffort(getState().profile);
    const aDay = pushy ? tr.a : tr.forecastA;
    const highDay = pushy ? false : tr.highDay;
    const incl = Number(seg.incline) || 0;
    const tm = getState().treadmill || {};
    const lims = { minSpeed: tm.minSpeed ?? 1, maxSpeed: tm.maxSpeed ?? 20 };
    // El trote tiene suelo: nunca más de 1,0 km/h (0,6 con exigente) por debajo de TU velocidad de trote, sumando
    // todas las bajadas. Nunca sirve para subir un trote que la clase ya traía más lento.
    // Una recuperación corta entre esfuerzos (trote de hasta 3 min) puede bajar más, hasta 1,2: con el suelo del
    // rodaje quedaba igual de rápida que el trote final y que la vuelta a la calma.
    const floorJog = jogFloor(getState().levels, { pushy, minSpeed: lims.minSpeed });
    const floorRec = jogFloor(getState().levels, { pushy, minSpeed: lims.minSpeed, recovery: true });
    const limsFor = (g, speed) => {
      if (g?.zone !== 'jog') return lims;
      const f = Number(g.sec) <= REC_MAX_SEC ? floorRec : floorJog;
      return { ...lims, minSpeed: Math.min(f, Number(speed) || f) };
    };
    const lead = clamp(Number(tm.announceLead) || 10, 3, 30);
    // 1 · el tramo que viene
    const nx = s.nextSegment;
    // (el tramo de carrera sale a tu ritmo objetivo: no se ajusta a una zona de pulso)
    // (ni calentar, vuelta a la calma o caminar: siguen el plan; la vuelta a la calma lleva su propio tope, calmCap)
    if (nx && !nx.race && !nx.amrap && !CALM_ZONES.has(nx.zone) && !hands && st.recSeg !== s.segIndex && s.segRemaining <= lead + 5 && s.segRemaining >= 1.5) {
      st.recSeg = s.segIndex;
      let target = null;
      try { target = segHrTarget(nx); } catch { target = null; }
      const hrEnd = hrAfter(dynModel, tr.a, tr.hr, s.segRemaining, (s.currentSpeed || seg.speed) + (st.dev || 0), incl, st.load);
      let v = nextSpeed(dynModel, aDay, { cur: seg, next: nx, hrEnd, load: st.load, target, highDay, ...limsFor(nx, nx.speed) });
      // Entreno exigente, series cortas: si esa serie se te queda corta para tu pulso de hoy, sube (hr-control.js
      // seriesSpeed). Hace falta llevar ya unos minutos de pulso creíble hoy; como mucho 8 veces por clase.
      let series = false;
      if (v == null && pushy && (tr.seen || 0) >= 24 && (st.seriesN || 0) < 8 && !(manualAdj.at && now - manualAdj.at < 120000)
        && Math.abs(st.dev || 0) < REAL_HOLD_DEV) {
        v = seriesSpeed(dynModel, tr.a, { next: nx, hrEnd, load: st.load, target, lastPeak: st.zonePeak?.[nx.zone] ?? null, ...lims });
        series = v != null;
      }
      // Con el modelo inicial (tu primera clase con pulso) solo se baja: aún no sabemos lo bastante para pedirte más
      if (v != null && !(dynModel.starter && v > nx.speed) && engine.setSegmentSpeed?.(s.segIndex + 1, v)) {
        if (series) st.seriesN = (st.seriesN || 0) + 1;
        diagMark('pulso.siguiente', { ppm: Math.round(hrEnd), kmh: v, era: nx.speed, a: Math.round(tr.a), alto: highDay ? 1 : 0, ...(series ? { serie: 1 } : {}) });
        renderNext(engine.getState());
        renderProfile();
        if (coach) {
          const s2 = engine.getState();
          coachCall('destroy');
          coach = makeCoach();
          coachCall('seek', s2.totalElapsed);
          lastCoachPos = s2.totalElapsed;
        }
        // el porqué, con la voz (la velocidad nueva la dice el pre-aviso que viene justo después)
        // (en las series, el porqué solo la primera vez: después basta con el pre-aviso)
        if (!series || !st.seriesSaid) coachCall('say', 'hrNote', { cue: v < nx.speed ? (highDay && target && hrEnd <= target.max ? 'nextdownday' : 'nextdown') : 'nextup' });
        if (series) st.seriesSaid = true;
        notify(series
          ? `Esta serie se te queda corta para tu pulso de hoy: la siguiente, a ${fmt.speed(v)} km/h`
          : v < nx.speed
          ? (highDay && target && hrEnd <= target.max
            ? `Hoy tu pulso va alto: el siguiente tramo, más suave · ${fmt.speed(v)} km/h`
            : `Llegas a ${Math.round(hrEnd)} ppm: el siguiente tramo, más suave · ${fmt.speed(v)} km/h`)
          : `Vas sobrado: el siguiente tramo, a ${fmt.speed(v)} km/h para ir en tu zona`, { icon: 'heart', duration: 5000 });
      }
      return;
    }
    // 2 · el tramo de ahora
    if ((st.dynN || 0) >= 10 || now - st.dynLast < 45000 || s.segElapsed < 30 || s.segRemaining < lead + 8) return;
    if (!HR_COACH_ZONES.has(seg.zone) || seg.sec < 120) return;
    // No vas a la velocidad de la clase (lo dice el reloj, ya calibrado): tu pulso responde a otra velocidad, así que
    // cambiar la de la clase no arregla nada. Primero la cinta: el aviso del reloj ya te dice a cuál ponerla.
    if (Math.abs(st.dev || 0) >= REAL_HOLD_DEV) {
      if (st.holdSeg !== s.segIndex) { st.holdSeg = s.segIndex; diagMark('pulso.espera', { desvio: st.dev }); }
      return;
    }
    // Acabas de cambiar tú la velocidad: 2 min sin tocarla (antes la app volvía a corregirte cada 45 s, hasta 10 veces)
    if (manualAdj.at && now - manualAdj.at < 120000) return;
    let target = null;
    try { target = segHrTarget(seg); } catch { target = null; }
    const r = liveSpeed(dynModel, aDay, {
      seg, hrNow: tr.hr, remaining: s.segRemaining, speed: s.currentSpeed || seg.speed, load: st.load, target,
      ...limsFor(seg, s.currentSpeed || seg.speed),
      base: hands ? null : st.baseSpeed,
    });
    if (!r || (dynModel.starter && r.speed > (s.currentSpeed || seg.speed))) return;
    st.dynLast = now;
    const cur = s.currentSpeed || seg.speed;
    const dir = r.speed < cur ? -1 : 1;
    const tenths = Math.round(Math.abs(r.speed - cur) * 10);
    if (hands) {
      st.dynN = (st.dynN || 0) + 1;
      diagMark('pulso.aviso', { dir, ppm: Math.round(tr.hr), prev: r.predicted });
      // mandas tú: la app no toca la velocidad, pero te lo dice (antes solo salía escrito)
      coachCall('say', 'advise', { cue: dir < 0 ? 'hrdown' : 'hrup', speed: fmt.speed(r.speed) });
      notify(dir < 0
        ? `Vas a acabar a ${r.predicted} ppm, por encima de tu zona. Si quieres, baja ${fmt.speed(tenths / 10)} km/h`
        : `Vas a acabar a ${r.predicted} ppm, por debajo de tu zona. Puedes subir ${fmt.speed(tenths / 10)} km/h`, { icon: 'heart', duration: 6000 });
      return;
    }
    let applied = 0;
    for (let i = 0; i < tenths; i++) if (doAdjust(dir, 'hrAdjust', { dir, alarm: false })) applied++;
    if (!applied) return;
    st.dynN = (st.dynN || 0) + 1;
    hrCoachAdj[seg.zone] = Math.round(((hrCoachAdj[seg.zone] || 0) + dir * applied / 10) * 10) / 10;
    diagMark('pulso.ajuste', { dir, kmh: applied / 10, ppm: Math.round(tr.hr), prev: r.predicted, a: Math.round(tr.a) });
    notify(dir < 0
      ? `Vas a acabar a ${r.predicted} ppm, por encima de tu zona: bajamos ${fmt.speed(applied / 10)} km/h`
      : `Vas a acabar a ${r.predicted} ppm, por debajo de tu zona: subimos ${fmt.speed(applied / 10)} km/h`, { icon: 'heart', duration: 4500 });
  }

  /** Test VAM: aviso de seguridad al empezar, día alto al acabar el calentamiento y cómo vas en cada escalón. */
  function vamTick(st, s, now) {
    if (s.status !== 'running') return;
    const live = liveHr();
    const fresh = live && Number(live.bpm) >= 40 && now - (Number(live.at) || 0) <= 15000 && live.at !== st.vamAt;
    if (fresh) st.vamAt = live.at;
    const bpm = fresh ? Number(live.bpm) : null;
    const seg = s.segment;
    if (!st.vamAssist) {
      const p = getState().profile || {};
      st.vamAssist = createVamAssist({ hrMax: p.hrMax || hrMaxFromAge(p.age || 46) });
    }
    if (!st.vamSafe && s.totalElapsed >= 40) { st.vamSafe = true; coachCall('say', 'vamAssist', { cue: 'safe' }); }
    // Proyección en directo (solo informa: no cambia velocidades, avisos ni resultado). Se alimenta desde el calentamiento
    if (!st.vamProj) {
      const p = getState().profile || {};
      st.vamProj = createVamProjection({ hrMax: p.hrMax || hrMaxFromAge(p.age || 46), segments: workout.segments, model: vamModel });
    }
    if (bpm) st.vamProj.add(s.totalElapsed, bpm);
    if (!s.inTestStage) {
      if (vamView) { vamView = null; cache.pulseKey = ''; }
      if (vamModel && seg) {
        if (!st.vamTr) { st.vamTr = createTracker(vamModel); st.vamLoad = 0; st.vamPos = s.totalElapsed; }
        const dt = Math.max(0, s.totalElapsed - st.vamPos);
        st.vamPos = s.totalElapsed;
        st.vamLoad += (Math.max(0, (s.currentSpeed || 0) - 8.5) * dt) / 60;
        st.vamTr.step(s.totalElapsed, s.currentSpeed || seg.speed, Number(seg.incline) || 0, st.vamLoad, bpm);
        if (!st.vamHighSaid && st.vamTr.highDay && Number(s.nextSegment?.stage) === 1 && s.segRemaining <= 25) {
          st.vamHighSaid = true;
          vamDayHigh = true;
          diagMark('vam.diaalto', { ppm: Math.round(st.vamTr.bias) });
          coachCall('say', 'vamAssist', { cue: 'high' });
          notify('Hoy tu pulso va alto: el test puede salir peor. Puedes dejarlo para otro día', { icon: 'heart', duration: 8000 });
        }
      }
      return;
    }
    const r = st.vamAssist.step(s.totalElapsed, bpm, Number(seg?.stage) || 0);
    const pj = st.vamProj.at(s.totalElapsed);
    const proj = vamProjectionText(pj);
    if (proj !== (st.vamProjTxt || '')) {
      st.vamProjTxt = proj;
      if (pj) {
        diagMark('vam.proyeccion', { e: pj.stage, lo: pj.lo, hi: pj.hi, base: pj.basis });
        sceneEvent('testProjection', { lo: pj.lo, hi: pj.hi, stage: pj.stage });
      }
    }
    vamView = { st: r.st, pct: r.pct, proj };
    if (r.cue) {
      diagMark('vam.aviso', { cue: r.cue, pct: Math.round((r.pct || 0) * 100) });
      coachCall('say', 'vamAssist', { cue: r.cue });
      if (r.cue === 'over' || r.cue === 'odd') timerHaptic('warning');
    }
  }

  /** «¿Cómo vas?»: abre la pregunta cuando toca (checkin.js) y la cierra al cambiar de tramo o a los 15 s sin respuesta. */
  function checkTick(s) {
    if (checkOpen) {
      if (s.segIndex !== checkOpen.seg || (Number(s.totalElapsed) || 0) - checkOpen.t > CHECK_TIMEOUT_SEC) closeCheck();
      return;
    }
    if (countingDown || finale) return;
    const ask = shouldAsk(s, engine?.getSegments?.() || workout.segments, checkLog, { isTest: !!workout.isTest, race: !!race, locked });
    if (!ask) return;
    checkOpen = { t: Number(s.totalElapsed) || 0, seg: s.segIndex, zone: ask.zone };
    checkLog.push(checkOpen);
    const p = refs.check;
    if (p) {
      p.hidden = false;
      if (!reducedMotion()) { p.classList.remove('is-in'); void p.offsetWidth; p.classList.add('is-in'); }
      scheduleHudRects();
    }
    haptic('light');
    coachCall('say', 'checkin', {});
    diagMark('sensacion.pregunta', { z: checkOpen.zone });
  }

  function closeCheck() {
    checkOpen = null;
    if (refs.check && !refs.check.hidden) { refs.check.hidden = true; scheduleHudRects(); }
  }

  /** Respuesta a «¿Cómo vas?»: Sobrado → +0,3 en los siguientes tramos de esa zona y más margen; Bien → nada;
   *  Voy mal → −0,3 en esos tramos y sin margen. Ni el trote de ahora ni la vuelta a la calma cambian. */
  function answerCheck(a) {
    if (!checkOpen || !CHECK_ANSWERS.includes(a)) return;
    const q = checkOpen;
    q.a = a;
    try { const live = liveHr(); if (live && Number(live.bpm) >= 40) q.bpm = Math.round(Number(live.bpm)); } catch { /* sin pulso */ }
    closeCheck();
    const eff = checkEffect(a, cache.effortTol?.ppm || 0);
    if (eff.tolPpm != null) cache.effortTol = { ...(cache.effortTol || { n: 0, score: 0 }), ppm: eff.tolPpm };
    let n = 0;
    if (eff.dir && engine) {
      const s0 = engine.getState();
      const segsNow = engine.getSegments?.() || [];
      for (let i = s0.segIndex + 1; i < segsNow.length; i++) {
        const g = segsNow[i];
        if (!g || g.zone !== q.zone || g.race || g.amrap) continue;
        if (engine.setSegmentSpeed?.(i, Math.round((g.speed + eff.dir * eff.steps / 10) * 10) / 10)) n++;
      }
      if (n) {
        renderNext(engine.getState());
        renderProfile();
        if (coach) {
          const s2 = engine.getState();
          coachCall('destroy');
          coach = makeCoach();
          coachCall('seek', s2.totalElapsed);
          lastCoachPos = s2.totalElapsed;
        }
      }
    }
    diagMark('sensacion.respuesta', { a, ppm: eff.tolPpm ?? '', tramos: n });
    haptic(a === 'down' ? 'warning' : 'success');
    if (a === 'ok' || !n) coachCall('say', 'checkok', {});
    else notify(a === 'up' ? `A por más: los siguientes tramos, +${fmt.speed(eff.steps / 10)} km/h` : `Aflojamos: los siguientes tramos, −${fmt.speed(eff.steps / 10)} km/h`, { icon: 'heart', duration: 4500 });
  }

  /** Test VAM: la proyección en directo para el rótulo del escalón («VAM ≈ 13,0–14,0») o '' si aún no la hay. Nunca lanza. */
  function vamProjLabel() {
    try {
      const pj = hrCoachTick.st?.vamProj;
      const t = Number(engine?.getState?.().totalElapsed);
      // (+1 s: el rótulo sale justo al cambiar de escalón y el que acaba de terminar ya tiene que contar)
      const txt = pj && Number.isFinite(t) ? vamProjectionText(pj.at(t + 1)) : '';
      return txt ? `VAM ≈ ${txt}` : '';
    } catch { return ''; }
  }

  /** Test VAM: lo que fue diciendo la proyección ([[escalones terminados, mín, máx], …]) para guardarlo con la sesión. */
  function vamProjLog() {
    try { return hrCoachTick.st?.vamProj?.log?.() || []; } catch { return []; }
  }

  function hrCoachTick(s) {
    const st = hrCoachTick.st || (hrCoachTick.st = { coach: createHrCoach(), last: 0, model: undefined, buf: [], highSince: 0, warned: false });
    const now = Date.now();
    if (now - st.last < 1000) return;
    st.last = now;
    try { fatigueCheck(st, s, now); } catch { /* nada */ }
    try { hrLostCheck(st, s, now); } catch { /* nada */ }
    let off = false;
    try { off = localStorage.getItem('ritmup.hrcoach') === 'off'; } catch { off = false; }
    // Test VAM: asistencia por pulso, pero ninguna velocidad cambia (ni en el calentamiento)
    if (workout.isTest) { if (engine && !countingDown) { try { vamTick(st, s, now); } catch (err) { reportOnce(err); } } return; }
    if (off || !engine || countingDown || s.inTestStage) return;
    // Tramo de carrera: ni zona ni modo pulso de clase; la guía de carrera (o nada, si aún no hay modelo de tu pulso)
    if (race && s.segIndex === raceIdx) {
      if (dynModel) { try { raceGuideTick(st, s, now); } catch (err) { reportOnce(err); } }
      return;
    }
    if (raceView) { raceView = null; cache.pulseKey = ''; }
    // Antes de la salida solo se calienta: el modo pulso sigue tu pulso (lo necesita la guía de carrera) pero no toca
    // ninguna velocidad. En su 5K subió el trote de calentamiento de 8,9 a 9,9 porque «iba sobrado».
    if (race && s.segIndex < raceIdx) {
      if (dynModel) { try { dynTrack(st, s, now); } catch (err) { reportOnce(err); } }
      return;
    }
    // AMRAP: dentro de la ronda el modo pulso no toca la velocidad (solo la alarma de pulso muy alto puede bajarla); al
    // acabar cada ronda, amrapAutoRound decide por tu pulso la velocidad de la siguiente.
    if (s.amrap) {
      if (dynModel) {
        try {
          // pico de la ronda de trabajo con las lecturas FILTRADAS del modo pulso (las mismas que st.zonePeak)
          const at0 = st.dynAt;
          const tr = dynTrack(st, s, now);
          if (s.amrap.phase === 'work' && tr && Number.isFinite(tr.hr)) {
            amrapUi.peak = Math.max(amrapUi.peak, Math.round(tr.hr));
            if (st.dynAt !== at0) amrapUi.reads++;
          }
        } catch (err) { reportOnce(err); }
      }
      try { amrapHrAlarm(st, s, now); } catch (err) { reportOnce(err); }
      return;
    }
    if (dynModel) { try { dynTick(st, s, now); } catch (err) { reportOnce(err); } } else {
      try { recoveryCheck(st, s, now); } catch (err) { reportOnce(err); }
    }
    const live = liveHr();
    const seg = s.segment;
    if (!seg) return;
    let target = null;
    try { target = segHrTarget(seg); } catch { target = null; }
    const r = st.coach.step({
      nowMs: now, running: true, segIndex: s.segIndex, zone: seg.zone, segSec: seg.sec,
      segElapsed: s.segElapsed, segRemaining: s.segRemaining, classElapsed: s.totalElapsed,
      hr: live ? { bpm: Number(live.bpm), atMs: Number(live.at) || now } : null, target,
    });
    // «Hoy te guío por tu pulso»: una vez por clase, cuando ya llega el pulso del reloj y la clase tiene tramos que el
    // modo pulso puede ajustar (en un momento tranquilo: prioridad baja, se calla si hay otro aviso cerca)
    const fresh = live && now - (Number(live.at) || 0) <= 15000 && Number(live.bpm) >= 40;
    if (!st.onSaid && fresh && (s.totalElapsed || 0) >= 25 && hrModeUseful()) {
      st.onSaid = true;
      coachCall('say', 'hrOn', {});
      diagMark('pulso.guia');
    }
    // con el modelo de tu pulso decide dynTick; el coach de siempre solo queda para el «vas en tu zona»
    if (!r || dynModel) {
      const k = st.coach.okCheck?.(now);
      if (k) { coachCall('say', 'hrOk', {}); diagMark('pulso.enzona', { ppm: k.avg }); }
      return;
    }
    // Tus cambios mandan: 2 min sin tocar tras uno tuyo y, desde el segundo, nada (salvo la alarma de pulso muy alto)
    if (r.reason !== 'alarm' && (manualAdj.n >= 2 || (manualAdj.at && now - manualAdj.at < 120000))) return;
    let applied = 0;
    for (let i = 0; i < r.tenths; i++) if (doAdjust(r.dir, 'hrAdjust', { dir: r.dir, alarm: r.reason === 'alarm' })) applied++;
    if (!applied) return;
    // Lo que mueve el modo pulso no cuenta como «subiste tú» para la progresión (ver hrCoachAdj al guardar)
    hrCoachAdj[seg.zone] = Math.round(((hrCoachAdj[seg.zone] || 0) + r.dir * applied / 10) * 10) / 10;
    const delta = fmt.speed(applied / 10);
    diagMark('pulso.ajuste', { dir: r.dir, kmh: applied / 10, ppm: r.avg });
    notify(r.dir < 0
      ? `Pulso ${r.reason === 'alarm' ? 'muy alto' : 'alto'} (${r.avg}): bajamos ${delta} km/h`
      : `Vas sobrado (${r.avg} ppm): subimos ${delta} km/h`, { icon: 'heart', duration: 4200 });
  }

  /* ═════════════════ AMRAP (js/training/amrap.js) ═════════════════
     La app no sabe a qué velocidad va tu cinta: los metros de cada parte son la velocidad de la app × tiempo. Por eso el
     HUD y la voz insisten en que marques con − / + la velocidad que lleves; con eso cuentan las rondas. */

  /** Placa de la AMRAP: «Ronda 3 · quedan 240 m», barra de la fase y el tope; al acabar, el resultado unos segundos. */
  function amrapHud(s) {
    const box = refs.amrap;
    if (!box || !root) return;
    const a = s.status !== 'finished' ? s.amrap : null;
    const res = !a && amrapUi.result && performance.now() < amrapUi.resultUntil ? amrapUi.result : null;
    const show = !!a || !!res;
    if (box.hidden === show) { box.hidden = !show; scheduleHudRects(); }
    if (cache.amrapOn !== !!a) { cache.amrapOn = !!a; root.classList.toggle('is-amrap', !!a); }
    const ltLbl = refs.lt?.querySelector('.hud-lt__head .hud-lbl');
    const want = a ? 'Tope' : 'Queda';
    if (ltLbl && ltLbl.textContent !== want) ltLbl.textContent = want;
    if (a) {
      const work = a.phase === 'work';
      box.classList.toggle('is-rest', !work);
      box.classList.remove('is-result');
      // dos líneas: arriba el rótulo y las rondas hechas; abajo, grandes, la ronda (o «Recupera») y lo que queda de la
      // fase, que es el dato que más importa y nunca se corta. El tope ya sale grande en el lower third.
      setText('amKicker', work ? `AMRAP · ${a.workM} m por ronda` : 'AMRAP · recupera');
      setText('amDone', a.rounds > 0 ? `${a.rounds} ${a.rounds === 1 ? 'hecha' : 'hechas'}` : '');
      setText('amRound', work ? `Ronda ${a.round}` : 'Recupera');
      setText('amLeft', amrapLeftText(a));
      setScale('amFill', a.phaseLeftM != null ? 1 - a.phaseLeftM / Math.max(1, a.phaseM) : 1 - a.phaseLeftSec / Math.max(1, a.phaseSecTotal));
      setText('amHint', '');
      setText('zoneName', work ? `TRABAJO · ${a.workM} M` : 'RECUPERA');
    } else if (res) {
      box.classList.remove('is-rest');
      box.classList.add('is-result');
      setText('amKicker', 'AMRAP · resultado');
      setText('amDone', '');
      setText('amRound', res.text);
      setText('amLeft', res.sub);
      setScale('amFill', 1);
      setText('amHint', res.hint);
    }
  }

  /** Lo que queda de la fase de la AMRAP: «quedan 272 m» (por metros) o «quedan 0:40» (recuperación por tiempo). */
  function amrapLeftText(a) {
    return a.phaseLeftM != null ? `quedan ${Math.max(0, Math.ceil(a.phaseLeftM - 1e-6))} m` : `quedan ${fmt.clock(Math.max(0, Math.ceil(a.phaseLeftSec - 1e-6)))}`;
  }

  /** Avisos de la AMRAP en marcha: al empezar el bloque, el pre-aviso de cada cambio de fase y los pitidos 3-2-1. */
  function amrapTick(s) {
    const a = s.amrap;
    if (!a || countingDown || s.status !== 'running') return;
    if (!amrapUi.go.has(a.index)) {
      amrapUi.go.add(a.index);
      amrapUi.adjN = manualAdj.n;
      amrapRoundReset(true);
      // Corriendo no se puede pensar ni pulsar: la app manda la velocidad de cada ronda (por pulso, amrapAutoRound) y
      // Lucía la dice en cada cambio. Sin aviso en pantalla; la frase de arranque grabada sigue hasta tener la nueva.
      coachCall('say', 'amrapGo', {});
      diagMark('amrap.inicio', { i: a.index, tope: a.cap, m: a.workM });
    }
    // pico de pulso de la ronda de trabajo en curso (decide la velocidad de la siguiente, amrapAutoRound)
    if (a.phase === 'work' && !dynModel) {
      // sin modelo de pulso (no debería pasar: dynModelFrom da el inicial), las lecturas tal cual
      const h = liveHr();
      const at = Number(h?.at) || 0;
      if (h && Number(h.bpm) > 0 && Date.now() - (at || Date.now()) < 10000 && at !== amrapUi.lastAt) {
        // lecturas crudas: el pico es el máximo de la MEDIANA de las 3 últimas (una lectura suelta no baja la ronda)
        amrapUi.lastAt = at;
        amrapUi.reads++;
        amrapUi.raw = amrapUi.raw.concat(Number(h.bpm)).slice(-3);
        if (amrapUi.raw.length === 3) amrapUi.peak = Math.max(amrapUi.peak, [...amrapUi.raw].sort((x, y) => x - y)[1]);
      }
    }
    // si el tope llega antes que el cambio de fase, ya avisa el cambio de tramo de siempre
    if (a.capLeft <= a.phaseLeftSec + 1) return;
    const key = `${a.index}:${a.rounds}:${a.phase}`;
    const lead = clamp(Number(getState().treadmill?.announceLead) || 10, 3, 30);
    const total = a.phaseLeftM != null ? (a.phaseM * 3.6) / Math.max(0.1, a.speed) : a.phaseSecTotal;
    if (amrapUi.pre !== key && total >= lead + 4 && a.phaseLeftSec <= lead && a.phaseLeftSec >= 2.5) {
      amrapUi.pre = key;
      if (Math.abs(a.nextSpeed - a.speed) >= 0.05) {
        const dir = a.nextSpeed < a.speed ? 'down' : 'up';
        coachCall('say', 'amrapPre', { dir, speed: a.nextSpeed, zone: a.nextZone, fromHard: a.zone === 'fast' || a.zone === 'sprint', lead: Math.round(a.phaseLeftSec) });
        notify(`En ${Math.round(a.phaseLeftSec)} s: ${zoneName(a.nextZone)} a ${fmt.speed(a.nextSpeed)} km/h`, { icon: dir === 'down' ? 'arrow-down' : 'arrow-up', duration: 4000 });
      }
    }
    const k = Math.ceil(a.phaseLeftSec - 1e-6);
    if (k >= 1 && k <= 3 && amrapUi.beep !== `${key}:${k}`) { amrapUi.beep = `${key}:${k}`; doBeep('tick'); }
  }

  /** Eventos del motor de la AMRAP: cambio de fase (voz, colores, «Ronda hecha») y final del bloque con su resultado. */
  function amrapEvent(type, d) {
    if (!engine) return;
    const s = engine.getState();
    // la música reacciona al momento: se retira en la recuperación, se abre en el trabajo, golpea al acabar el tope
    mcall('amrapEvent', type, d, s.amrap);
    if (type === 'amrapPhase') {
      if (d.silent || !s.amrap) return;
      applySegment(s, { reason: 'adjust' });
      const toRest = d.phase === 'rest';
      if (!toRest) boxRes = null;
      // ronda hecha: la app decide por pulso la velocidad de la siguiente (el preaviso y el «Ahora» ya la dicen)
      if (toRest) { try { amrapAutoRound(s); } catch (err) { reportOnce(err); } } else amrapRoundReset();
      sceneEvent('amrapPhase', { phase: d.phase, round: d.round, rounds: d.rounds, speed: d.speed, zone: d.zone });
      doBeep('go');
      timerHaptic(toRest ? 'medium' : 'heavy');
      const a = s.amrap;
      coachCall('say', 'amrapNow', {
        zone: d.zone, speed: d.speed, dir: d.speed < d.prevSpeed ? 'down' : 'up', fromHard: toRest,
        dur: toRest ? (a.restSec || `${a.restM} metros`) : `${a.workM} metros`,
      });
      if (amrapUi.say) { coachCall('say', amrapUi.say, {}); amrapUi.say = null; }
      // «Ronda hecha» ya lo dicen Lucía y la placa (2 hechas): sin rótulo flotante, que caía encima de la velocidad.
      // Sin recordatorios de marcar la velocidad: la app manda (ver amrapTick).
      persist();
      return;
    }
    // amrapEnd
    const text = amrapResultText(d);
    let sub = '';
    let record = false;
    let best = null;
    if (!d.skipped) {
      try {
        const [c] = amrapCompare({ id: '_ahora', templateId: workout.templateId, startedAt: new Date().toISOString(), amrap: [d] }, getState().history);
        if (c?.best) { best = c.best; record = !!c.isRecord; sub = record ? `¡Récord! Antes ${amrapResultText(c.best)}` : `Récord: ${amrapResultText(c.best)}`; }
        else sub = 'Primera vez: esta es tu marca';
      } catch { sub = ''; }
    }
    amrapUi.result = { text, sub, hint: d.skipped ? 'Bloque saltado: cuenta lo que hiciste' : `Tope ${fmt.clock(d.cap)} · ${d.workM} m por ronda` };
    amrapUi.resultUntil = performance.now() + 12000;
    // el box enseña el resultado en su pizarra (palotes, récord) y el marcador del box lo lleva en su placa de abajo
    boxRes = { data: { ...d }, isRecord: record, bestText: best ? amrapResultText(best) : '', first: !best && !d.skipped, until: amrapUi.resultUntil };
    sceneEvent('amrapEnd', { ...d, best: best ? { rounds: best.rounds, extraM: best.extraM } : null, isRecord: record });
    if (!boxHud) showBug({ lbl: 'AMRAP', val: String(d.rounds), sub: text, color: record ? '#ffd60a' : '', kind: 'amrap' });
    if (!d.skipped && !d.early) {
      const n = Math.round(Number(d.rounds) || 0);
      const m = Math.round(Number(d.extraM) || 0);
      coachCall('say', 'amrapEnd', { result: `${n} ${n === 1 ? 'ronda' : 'rondas'}${m > 0 ? ` y ${m} metros` : ''}` });
      if (record) coachCall('say', 'amrapRecord', {});
    }
    diagMark('amrap.fin', { rondas: d.rounds, m: d.extraM, tope: d.cap, rec: record ? 1 : 0, ...(d.skipped ? { saltado: 1 } : {}) });
    amrapHud(s);
  }

  /** Empieza una ronda de trabajo: pico de pulso a cero, sin alarma y sin toques tuyos todavía. */
  function amrapRoundReset(newBlock = false) {
    amrapUi.peak = 0;
    amrapUi.reads = 0;
    amrapUi.lastAt = 0;
    amrapUi.alarmRound = false;
    amrapUi.alarmCut = 0;
    amrapUi.raw = [];
    amrapUi.adjRound = manualAdj.n;
    amrapUi.workAt = Number(engine?.getState?.().totalElapsed) || 0;
    if (newBlock) amrapUi.prevPeak = null;
  }

  /**
   * Al acabar una ronda (pasa a recuperar): la velocidad de trabajo de la siguiente la decide tu pulso de esta
   * (amrapRoundSpeed, js/training/hr-control.js). Así sigue siendo «tantas rondas como puedas» sin que tengas que tocar
   * nada: el preaviso y el «Ahora» ya dicen la velocidad nueva. Si tocaste − / + en la ronda, manda lo tuyo. Sin pulso
   * fiable o con el modo pulso apagado, no cambia nada.
   */
  function amrapAutoRound(s) {
    const a = s.amrap;
    let off = false;
    try { off = localStorage.getItem('ritmup.hrcoach') === 'off'; } catch { off = false; }
    const peak = amrapUi.peak || null;
    const finish = () => { if (peak) amrapUi.prevPeak = peak; amrapRoundReset(); };
    if (!a || a.phase !== 'rest' || off || manualAdj.n !== amrapUi.adjRound) { finish(); return; }
    const segs = engine.getSegments?.() || workout.segments || [];
    const am = segs[a.index]?.amrap;
    const step = Number(am?.step) || 0;
    const nx = Number(engine.getState().amrap?.nextSpeed);
    const cur = Number.isFinite(nx) ? Math.round((nx - step) * 10) / 10 : Number(am?.workSpeed);
    if (!am || !(cur > 0)) { finish(); return; }
    const prof = getState().profile || {};
    let target = null;
    const sec = Math.max(0, (Number(s.totalElapsed) || 0) - amrapUi.workAt);
    try { target = segHrTarget({ ...s.segment, zone: a.nextZone || am.workZone, sec }); } catch { target = null; }
    const tm = getState().treadmill || {};
    let hrMax = Number(prof.hrMax) || 0;
    if (!hrMax) { try { hrMax = Number(hrMaxFromAge(prof.age)) || 0; } catch { hrMax = 0; } }
    const r = amrapRoundSpeed(dynModel, {
      round: { speed: cur, sec, peak, readings: amrapUi.reads, prevPeak: amrapUi.prevPeak, alarm: amrapUi.alarmRound, cut: amrapUi.alarmCut },
      target, hrMax, base: Number(am.workSpeed) || null, step, restSpeed: Number(a.speed) || Number(am.restSpeed) || 0,
      pushy: isHardEffort(prof), minSpeed: Number(tm.minSpeed) || 1, maxSpeed: Number(tm.maxSpeed) || 20,
    });
    diagMark('amrap.ronda', { kmh: r?.speed, era: cur, pico: peak || 0, lect: amrapUi.reads, prev: r?.next, por: r?.why });
    // r.speed es la velocidad FINAL de la ronda siguiente (con su step dentro); el motor suma step al empezarla, así que
    // se le pasa sin él (mismo resultado que fijarla «sin sumar step»)
    const want = Number(r?.speed) - step;
    if (r && Number.isFinite(want) && Math.abs(want - cur) >= 0.05 && engine.setAmrapWork(want)) {
      applySegment(engine.getState(), { reason: 'adjust' });
      persist();
      // Lucía lo dice justo después del «Trote. Recupera…» (la cifra, en el pre-aviso de siempre)
      if (r.dir > 0 && r.why === 'margen') amrapUi.say = 'amrapUp';
      else if (r.dir < 0 && (r.why === 'techo' || r.why === 'alarma')) amrapUi.say = 'amrapDown';
    }
    finish();
  }

  /** Dentro de una AMRAP, del modo pulso solo actúa la alarma de pulso muy alto (baja la velocidad y lo dice). */
  function amrapHrAlarm(st, s, now) {
    const seg = s.segment;
    if (!seg || !st.coach) return;
    const live = liveHr();
    let target = null;
    try { target = segHrTarget(seg); } catch { target = null; }
    const r = st.coach.step({
      nowMs: now, running: true, segIndex: s.segIndex, zone: seg.zone, segSec: seg.sec,
      segElapsed: s.segElapsed, segRemaining: s.segRemaining, classElapsed: s.totalElapsed,
      hr: live ? { bpm: Number(live.bpm), atMs: Number(live.at) || now } : null, target,
    });
    if (!r || r.reason !== 'alarm' || !(r.dir < 0)) return;
    let applied = 0;
    for (let i = 0; i < r.tenths; i++) if (doAdjust(r.dir, 'hrAdjust', { dir: r.dir, alarm: true })) applied++;
    if (!applied) return;
    amrapUi.alarmRound = true;
    amrapUi.alarmCut = Math.round((amrapUi.alarmCut + applied / 10) * 10) / 10; // lo que ya bajó dentro de la ronda
    hrCoachAdj[seg.zone] = Math.round(((hrCoachAdj[seg.zone] || 0) + r.dir * applied / 10) * 10) / 10;
    diagMark('pulso.ajuste', { dir: r.dir, kmh: applied / 10, ppm: r.avg, amrap: 1 });
    notify(`Pulso muy alto (${r.avg}): bajamos ${fmt.speed(applied / 10)} km/h`, { icon: 'heart', duration: 4200 });
  }

  /** ¿La clase tiene algún tramo que el modo pulso pueda ajustar (trote, carrera o rápido de ≥ 3 min)? */
  function hrModeUseful() {
    try { return (workout?.segments || []).some((g) => HR_COACH_ZONES.has(g.zone) && Number(g.sec) >= 180); } catch { return false; }
  }

  function doAdjust(dir, sayKind = 'adjust', sayVars = {}) {
    if (!engine || countingDown) return false;
    const s0 = engine.getState();
    if (s0.inTestStage || (s0.status !== 'running' && s0.status !== 'paused')) return false;
    // − / + están siempre a la vista: tocarlos ya no saca el resto de controles (en retransmisión y en el box eso
    // movía el marcador justo debajo del dedo)
    const changed = engine.adjustSpeed(dir * 0.1);
    // Has tocado la velocidad a mano: de esta clase no se aprende la corrección reloj → cinta
    if (changed && sayKind === 'adjust') speedTrack?.touch();
    if (changed && sayKind === 'adjust') {
      // Un cambio TUYO manda sobre el modo pulso y sobre la guía de carrera: 2 min sin tocar la velocidad y, a la
      // segunda corrección, solo avisos. Varios toques seguidos (0,3) cuentan como un solo cambio.
      if (!manualAdj.at || Date.now() - manualAdj.at > 20000) manualAdj.n++;
      manualAdj.at = Date.now();
    }
    if (!changed) {
      haptic('warning');
      const n = refs.speed;
      if (n && !reducedMotion()) { n.classList.remove('is-shake'); void n.offsetWidth; n.classList.add('is-shake'); }
      return false;
    }
    haptic('selection');
    renderProfile();
    renderNext(engine.getState());
    syncNowPlaying(engine.getState().segment);
    cancel(adjustTimer);
    adjustTimer = later(() => {
      // Reconstruye el coach con las velocidades nuevas para que los pre-avisos digan la cifra correcta
      const s = engine.getState();
      if (coach) {
        coachCall('destroy');
        coach = makeCoach();
        coachCall('seek', s.totalElapsed);
        lastCoachPos = s.totalElapsed;
      }
      coachCall('say', sayKind, { ...sayVars, speed: fmt.speed(s.currentSpeed) });
      persist();
    }, 1300);
    return true;
  }

  function bindHold(btn, fn) {
    let delayT = null;
    let repeatT = null;
    let pressed = false;
    const stop = () => {
      pressed = false;
      clearTimeout(delayT);
      clearInterval(repeatT);
      delayT = repeatT = null;
      btn.classList.remove('is-pressed');
    };
    btn.addEventListener('pointerdown', (e) => {
      if (locked || countingDown || e.button > 0) return;
      e.preventDefault();
      try { btn.setPointerCapture(e.pointerId); } catch { /* sin captura */ }
      pressed = true;
      btn.classList.add('is-pressed');
      if (!fn()) return;
      delayT = setTimeout(() => {
        let count = 0;
        repeatT = setInterval(() => {
          if (!pressed || !fn()) { stop(); return; }
          count++;
          // Acelera tras unos cuantos pasos
          if (count === 6) { clearInterval(repeatT); repeatT = setInterval(() => { if (!pressed || !fn()) stop(); }, 80); }
        }, 150);
      }, 420);
    });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) btn.addEventListener(ev, stop);
    // Teclado / VoiceOver (click sin puntero)
    btn.addEventListener('click', (e) => { if (e.detail === 0) fn(); });
    disposers.push(stop);
  }

  /** Coach en silencio / activo. b = el botón (null desde el reloj: se busca el del HUD). */
  function toggleMute(b) {
    muted = !muted;
    coachCall('setMuted', muted);
    // En la app nativa la clase nunca usa la voz del sistema (coach.js): ni se toca, que suena en el proceso de la app
    if (muted && !isNative()) { try { window.speechSynthesis?.cancel?.(); } catch { /* nada */ } }
    root?.classList.toggle('is-muted', muted);
    const btn = b || root?.querySelector('[data-act="mute"]');
    btn?.setAttribute('aria-pressed', String(muted));
    btn?.setAttribute('aria-label', muted ? 'Activar coach' : 'Silenciar coach');
    haptic('selection');
    notify(muted ? 'Coach en silencio' : 'Coach activado', { icon: muted ? 'speaker-off' : 'speaker', duration: 1600 });
  }

  /* ───────── Hoja «Sonido»: mantener ♪ → música y voz del coach en vivo (se guarda en Perfil) ───────── */
  // Un toque en ♪ sigue encendiendo/apagando la música; mantenerlo SND_HOLD_MS (anillo que se llena + tic) abre una
  // hoja compacta y opaca (sin desenfoque, §15.3) con dos barras grandes. Se aplica al instante (music.setVolume y el
  // volumen de la voz/pitidos) y se guarda en los mismos ajustes que Perfil → Música y Perfil → Voz y audio.
  function bindSoundHold() {
    const btn = refs.musicBtn;
    if (!btn) return;
    let holdT = null;
    let pid = null;
    let x0 = 0;
    let y0 = 0;
    let fired = false;
    const stop = () => {
      clearTimeout(holdT);
      holdT = null;
      pid = null;
      btn.classList.remove('is-holding');
    };
    btn.addEventListener('pointerdown', (e) => {
      if (locked || countingDown || finale || e.button > 0 || e.isPrimary === false) return;
      stop();
      fired = false;
      pid = e.pointerId;
      x0 = e.clientX;
      y0 = e.clientY;
      btn.classList.add('is-holding');
      holdT = setTimeout(() => {
        holdT = null;
        btn.classList.remove('is-holding');
        if (locked || countingDown || finale || disposed) return;
        fired = true;
        sndHeldAt = performance.now();
        haptic('medium');
        openSound();
      }, SND_HOLD_MS);
    });
    btn.addEventListener('pointermove', (e) => {
      if (holdT && e.pointerId === pid && Math.hypot(e.clientX - x0, e.clientY - y0) > 12) stop();
    });
    for (const ev of ['pointerup', 'pointercancel']) {
      btn.addEventListener(ev, (e) => {
        if (e.pointerId !== pid) return;
        // la ventana que ignora el clic de soltar cuenta desde que levantas el dedo (aunque mantengas varios segundos)
        if (fired) sndHeldAt = performance.now();
        stop();
      });
    }
    // iOS: el clic sintético al levantar el dedo caería en el fondo de la hoja recién abierta (y la cerraría)
    btn.addEventListener('touchend', (e) => { if (fired) { fired = false; if (e.cancelable) e.preventDefault(); } }, { passive: false });
    // Ratón y teclado: botón derecho o tecla de menú contextual → la misma hoja
    btn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!locked && !countingDown && !finale) openSound();
    });
    disposers.push(stop);
  }

  function soundRowHtml(kind, label, ic, pct, min, tag) {
    const id = `pl-snd-${kind}`;
    const low = label.toLowerCase();
    return `<div class="mu-snd__row" data-snd="${kind}">
      <div class="mu-snd__head">
        <span class="mu-snd__lbl" id="${id}-l">${icon(ic, 17)}<span>${esc(label)}</span>${tag ? `<em class="mu-snd__tag">${esc(tag)}</em>` : ''}</span>
        <b class="mu-snd__val num" data-snd-val aria-hidden="true">${pct} %</b>
      </div>
      <div class="mu-snd__ctl no-drag">
        <button type="button" class="mu-snd__step" data-snd-step="-1" aria-label="Bajar ${esc(low)}">${icon('minus', 20, { stroke: 2.6 })}</button>
        <input class="mu-snd__bar" id="${id}" type="range" min="${min}" max="100" step="1" value="${pct}" style="--f:${((pct - min) / (100 - min)).toFixed(3)}" aria-labelledby="${id}-l" aria-valuetext="${pct} %">
        <button type="button" class="mu-snd__step" data-snd-step="1" aria-label="Subir ${esc(low)}">${icon('plus', 20, { stroke: 2.6 })}</button>
      </div>
    </div>`;
  }

  function openSound() {
    if (snd || disposed || finale || !root) return;
    soundHintDone();
    if (sndHintOff) { sndHintOff(); sndHintOff = null; }
    refs.musicBtn?.classList.remove('is-hint');
    const st = getState();
    const a = st.audio || {};
    const rows = [];
    if (appMusic) rows.push(soundRowHtml('music', 'Música', 'music', sndPct(st.music?.volume, 0.8, 0), 0, musicOn ? '' : 'Apagada'));
    rows.push(soundRowHtml('voice', 'Voz del coach', 'speaker', sndPct(a.volume, 1, 10), 10,
      muted ? 'En silencio' : a.voiceEnabled === false ? 'Solo pitidos' : ''));
    const note = appMusic ? 'Se guarda para tus próximas clases' : 'Con «Mi música», su volumen va con los botones del iPhone';
    snd = openSheet({
      title: 'Sonido',
      cls: 'mu-snd',
      html: `<div class="mu-snd__rows">${rows.join('')}</div><p class="mu-snd__note">${esc(note)}</p>`,
      onMount: (el) => {
        el.querySelectorAll('.mu-snd__row').forEach((row) => bindSoundRow(row));
        // Cualquier toque o tecla en la hoja aplaza su cierre automático
        el.addEventListener('pointerdown', () => armSoundIdle(), true);
        el.addEventListener('keydown', () => armSoundIdle(), true);
      },
      onClose: () => {
        snd = null;
        cancel(sndIdleT);
        sndIdleT = null;
        flushSound();
        syncCtl();
      },
    });
    if (!snd?.el) { snd = null; return; }
    syncCtl();
    armSoundIdle();
  }

  function closeSound() {
    const s = snd;
    if (!s) return;
    try { s.close(); } catch { snd = null; }
  }

  /** Corriendo, la hoja se recoge sola tras SND_IDLE_MS sin tocarla (vuelven los datos); en pausa se queda. */
  function armSoundIdle() {
    cancel(sndIdleT);
    sndIdleT = null;
    if (!snd || engine?.getState().status !== 'running') return;
    sndIdleT = later(() => {
      sndIdleT = null;
      if (snd?.el?.querySelector('.mu-snd__row.is-active, .mu-snd__step.is-pressed')) armSoundIdle();
      else closeSound();
    }, SND_IDLE_MS);
  }

  function bindSoundRow(row) {
    const kind = row.dataset.snd;
    const bar = row.querySelector('.mu-snd__bar');
    const val = row.querySelector('[data-snd-val]');
    if (!bar || (kind !== 'music' && kind !== 'voice')) return;
    const min = Number(bar.min) || 0;
    const max = Number(bar.max) || 100;
    let cur = clamp(Number(bar.value) || 0, min, max);
    const paint = () => {
      bar.value = String(cur);
      bar.style.setProperty('--f', ((cur - min) / (max - min)).toFixed(3));
      bar.setAttribute('aria-valuetext', `${cur} %`);
      if (val) val.textContent = `${cur} %`;
      row.classList.toggle('is-min', cur <= min);
      row.classList.toggle('is-max', cur >= max);
    };
    /** Fija el valor (0..100), lo aplica ya y lo guarda (con retardo mientras arrastras). Devuelve si cambió. */
    const set = (v, commit = false) => {
      const n = clamp(Math.round(Number(v) || 0), min, max);
      const changed = n !== cur;
      if (changed) {
        // tic al cruzar cada 10 % y al tocar un extremo
        if (Math.floor(n / 10) !== Math.floor(cur / 10) || n === min || n === max) haptic('selection');
        cur = n;
        paint();
        applySound(kind, n);
        armSoundIdle(); // también con VoiceOver (deslizar arriba/abajo no pasa por pointerdown ni keydown)
      }
      if (commit) flushSound();
      else if (changed) scheduleSoundSave();
      return changed;
    };
    paint();
    // Arrastre RELATIVO en toda la barra (como el Centro de control): tocar no salta de valor, deslizar sube o baja.
    // Sin arrastre nativo (iOS solo deja coger el pulgar) ni desplazamiento ni cierre de la hoja.
    let pid = null;
    let x0 = 0;
    let v0 = 0;
    let w = 1;
    let moved = false;
    bar.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    bar.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || pid != null) return;
      e.preventDefault();
      pid = e.pointerId;
      x0 = e.clientX;
      v0 = cur;
      moved = false;
      w = Math.max(1, bar.getBoundingClientRect().width);
      try { bar.setPointerCapture(pid); } catch { /* sin captura */ }
      row.classList.add('is-active');
    });
    bar.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pid) return;
      const dx = e.clientX - x0;
      if (!moved && Math.abs(dx) < 4) return;
      moved = true;
      set(v0 + (dx / w) * (max - min));
    });
    const end = (e) => {
      if (e.pointerId !== pid) return;
      pid = null;
      row.classList.remove('is-active');
      flushSound();
    };
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) bar.addEventListener(ev, end);
    // Teclado y VoiceOver (deslizar arriba/abajo): el control nativo cambia el valor
    bar.addEventListener('input', () => set(bar.value));
    bar.addEventListener('change', () => set(bar.value, true));
    // − / +: de 5 en 5 (al múltiplo de 5 más cercano), con repetición al mantener
    row.querySelectorAll('[data-snd-step]').forEach((b) => {
      const dir = Number(b.dataset.sndStep) > 0 ? 1 : -1;
      bindHold(b, () => {
        const next = dir > 0 ? Math.floor(cur / SND_STEP) * SND_STEP + SND_STEP : Math.ceil(cur / SND_STEP) * SND_STEP - SND_STEP;
        return set(next);
      });
      b.addEventListener('pointerup', () => flushSound());
    });
  }

  /** Aplica al momento: la música por el motor DJ (curva de volGain, §11.4); la voz y los pitidos por el coach. */
  function applySound(kind, pct) {
    sndPend = sndPend || {};
    if (kind === 'music') {
      const v = clamp(pct, 0, 100) / 100;
      sndPend.music = v;
      mcall('setVolume', v);
    } else {
      const v = clamp(pct, 10, 100) / 100;
      sndPend.voice = v;
      if (coach) coachCall('updateSettings', { volume: v });
      else { try { audioMod?.applyAudioSettings?.({ volume: v }); } catch { /* sin audio */ } }
    }
  }

  function scheduleSoundSave() {
    cancel(sndSaveT);
    sndSaveT = later(() => { sndSaveT = null; flushSound(); }, SND_SAVE_MS);
  }

  /** Guarda en Perfil (state.music.volume y state.audio.volume) lo aplicado desde la hoja. */
  function flushSound() {
    cancel(sndSaveT);
    sndSaveT = null;
    const p = sndPend;
    sndPend = null;
    if (!p) return;
    storageOk(() => setState((d) => {
      if (p.music != null) {
        if (!d.music || typeof d.music !== 'object') d.music = {};
        d.music.volume = Math.round(p.music * 100) / 100;
      }
      if (p.voice != null) {
        if (!d.audio || typeof d.audio !== 'object') d.audio = {};
        d.audio.volume = Math.round(p.voice * 100) / 100;
      }
    }));
  }

  /* Descubrimiento: en las SND_HINT_CLASSES primeras clases, al arrancar, un aviso señala ♪ (controles a la vista y
     ♪ que late); deja de salir en cuanto se usa la hoja. */
  function soundHintDone() {
    try { localStorage.setItem(SND_HINT_KEY, String(SND_HINT_CLASSES)); } catch { /* sin almacenamiento */ }
  }

  function maybeSoundHint() {
    if (!appMusic || !musicOn || musicFailed || locked || finale || snd || !liveMounted()) return;
    if (engine?.getState().status !== 'running') return;
    let n = 0;
    try { n = Number(localStorage.getItem(SND_HINT_KEY)) || 0; } catch { return; }
    if (n >= SND_HINT_CLASSES) return;
    try { localStorage.setItem(SND_HINT_KEY, String(n + 1)); } catch { return; }
    const ms = 5200;
    showCtl(ms);
    const b = refs.musicBtn;
    if (b && !reducedMotion()) {
      b.classList.remove('is-hint');
      void b.offsetWidth;
      b.classList.add('is-hint');
      later(() => b.classList.remove('is-hint'), ms);
    }
    // En horizontal el aviso caería sobre la fila ⏮ ⏯ ⏭: basta con el ♪ que late
    const land = typeof matchMedia === 'function' && matchMedia('(orientation: landscape) and (max-height: 620px)').matches;
    if (!land) sndHintOff = notify('Mantén pulsado ♪ para subir la música', { icon: 'music', duration: ms });
  }

  /* ───────── Bloqueo de pantalla: el candado ocupa el sitio de los controles; el resto del HUD sigue visible ───────── */
  function setLocked(on) {
    locked = on;
    if (on) closeSound();
    const ov = refs.lock;
    if (!ov || !root) return;
    ov.hidden = !on;
    root.classList.toggle('is-locked', on);
    if (!on && cache.status === 'running') showCtl(1600);
    else syncCtl();
    scheduleHudRects();
    haptic(on ? 'medium' : 'success');
  }

  function bindUnlock() {
    const ov = refs.lock;
    const btn = refs.unlockBtn;
    if (!ov || !btn) return;
    let holdT = null;
    const stopHold = () => {
      clearTimeout(holdT);
      holdT = null;
      btn.classList.remove('is-holding');
    };
    btn.addEventListener('pointerdown', (e) => {
      if (!locked) return;
      e.preventDefault();
      e.stopPropagation();
      try { btn.setPointerCapture(e.pointerId); } catch { /* sin captura */ }
      btn.classList.add('is-holding');
      haptic('light');
      holdT = setTimeout(() => { stopHold(); setLocked(false); }, 1000);
    });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) btn.addEventListener(ev, stopHold);
    btn.addEventListener('click', (e) => { e.stopPropagation(); if (e.detail === 0 && locked) setLocked(false); });
    // Cualquier otro toque mientras está bloqueado: aviso suave
    ov.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const h = refs.lockHint;
      if (h && !reducedMotion()) { h.classList.remove('is-nudge'); void h.offsetWidth; h.classList.add('is-nudge'); }
      haptic('light');
    });
    disposers.push(stopHold);
  }

  /* ───────── Estructura ───────── */
  function openStructure() {
    const segs = engine ? engine.getSegments() : workout.segments;
    const cur = engine ? engine.getState().segIndex : 0;
    let t = 0;
    const rows = segs.map((sg, i) => {
      const start = t;
      t += sg.sec;
      const cls = i === cur ? 'is-current' : i < cur ? 'is-done' : '';
      const rep = sg.rep?.n > 1 ? ` <small>${sg.rep.i}/${sg.rep.n}</small>` : '';
      return `<li class="pl-struct__row ${cls}" style="--zc:${zoneColor(sg.zone)}">
        <span class="pl-struct__bar"></span>
        <span class="pl-struct__time num">${fmt.clock(start)}</span>
        <span class="pl-struct__lbl">${esc(sg.label || zoneName(sg.zone))}${rep}</span>
        <span class="pl-struct__speed num">${fmt.speed(sg.speed)}</span>
        <span class="pl-struct__dur num">${fmt.clock(sg.sec)}</span>
      </li>`;
    }).join('');
    openSheet({
      title: 'Estructura de la clase',
      large: true,
      html: `<ol class="pl-struct">${rows}</ol>`,
      onMount: (sheetEl) => {
        try { sheetEl.querySelector('.pl-struct__row.is-current')?.scrollIntoView({ block: 'center' }); } catch { /* nada */ }
      },
    });
  }

  /* ───────── Salir ───────── */
  async function onExit() {
    if (!engine) { back('#/today'); return; }
    const s = engine.getState();
    if (s.status === 'ready') {
      engine.destroy();
      engine = null;
      back('#/today');
      return;
    }
    if (s.status === 'finished') return;
    const wasRunning = s.status === 'running';
    quietPause = true;
    if (wasRunning) engine.pause();
    quietPause = false;
    haptic('light');
    let choice = null;
    try {
      choice = await actionSheet({
        title: '¿Terminar entrenamiento?',
        options: [
          { label: 'Guardar y salir', value: 'save', icon: 'check' },
          { label: 'Descartar', value: 'discard', icon: 'trash', destructive: true },
          { label: 'Seguir entrenando', value: 'continue', icon: 'play' },
        ],
      });
    } catch { choice = 'continue'; }
    if (disposed || !engine) return;
    if (choice === 'save') {
      engine.finish();
      return;
    }
    if (choice === 'discard') {
      let sure = false;
      try {
        sure = await confirmDialog({
          title: '¿Descartar la sesión?',
          message: 'No se guardará nada de este entrenamiento.',
          confirmText: 'Descartar',
          cancelText: 'Cancelar',
          destructive: true,
        });
      } catch { sure = false; }
      if (disposed || !engine) return;
      if (sure) { discard(); return; }
    }
    if (wasRunning && engine.getState().status === 'paused') {
      quietPause = true;
      engine.resume();
      quietPause = false;
    }
  }

  function discard() {
    discarded = true;
    nb.discard('user');
    saveActiveSession(null);
    teardownRuntime();
    haptic('warning');
    navigate('#/today', { replace: true });
  }

  /* ───────── Final ───────── */
  function onFinished(s) {
    if (finishedHandled) return;
    finishedHandled = true;
    diagMark('clase.fin', { activa_s: s?.activeSec || 0, total_s: s?.totalElapsed || 0 });
    try { rrHide(); } catch { /* sin mapa */ }
    sceneFpsReport();
    diagWatch('fin de clase');
    closeSound();
    clearInterval(snapTimer);
    const st = getState();
    if ((s.activeSec || 0) < MIN_SAVE_SEC) {
      nb.discard('short');
      saveActiveSession(null);
      stopMusic(1);
      teardownRuntime();
      toast('Sesión demasiado corta: esta vez no la guardamos', { icon: 'info' });
      navigate('#/today', { replace: true });
      return;
    }
    const session = buildSession(workout, s, { levels: st.levels, planDate, startedAt: s.startedAt });
    // Campos de la fase 2 (§12, §13): el pulso lo añade luego el resumen con el Atajo del Watch
    for (const k of ['hrMin', 'hrSeries', 'hrZones']) if (session[k] === undefined) session[k] = null;
    session.music = { tracks: playedTracks(s.totalElapsed) };
    const coachAdj = Object.fromEntries(Object.entries(hrCoachAdj).filter(([, v]) => v));
    if (Object.keys(coachAdj).length) session.hrCoachAdj = coachAdj;
    // El margen de pulso que te dio tu sensación en esta clase (para ver luego si acertó)
    if (cache.effortTol?.ppm > 0) session.hrTol = cache.effortTol.ppm;
    // «¿Cómo vas?»: lo que contestaste en clase ([segundo, zona, respuesta, pulso]); las preguntas sin respuesta no
    const answered = checkLog.filter((q) => q.a);
    if (answered.length) session.checkins = answered.map((q) => [Math.round(q.t), q.zone, q.a, q.bpm ?? null]);
    if (workout.isTest) {
      let stageStart = 0;
      for (const g of workout.segments) { if (Number(g.stage) > 0) break; stageStart += Number(g.sec) || 0; }
      session.vamAssist = { stageStart, dayHigh: vamDayHigh };
      // Lo que fue diciendo la proyección en directo, para contrastarlo luego con el resultado
      const projLog = vamProjLog();
      if (projLog.length) session.vamAssist.proj = projLog;
    }
    // Carrera en la cinta: tu tiempo oficial (de la salida a la meta) para el resumen y tu historial
    if (raceResult) session.race = { ...raceResult };
    // Fin anticipado, tiempo saltado, rangos saltados y línea de tiempo (progresión, perfil «Real» y pulso del Watch)
    mark(false, s.totalElapsed);
    session.finishedEarly = !!s.finishedEarly;
    session.skippedSec = Math.round(Number(s.skippedSec) || 0);
    session.skips = skips.map((g) => [g[0], g[1]]);
    session.timeline = timeline.map((e) => [e[0], e[1], e[2]]);
    // Fin real y tiempo en pausa: el Atajo del Watch busca el pulso en esa ventana (watch-hr.js)
    const endMs = Date.now();
    const startMs = Date.parse(session.startedAt || '');
    session.endedAt = new Date(endMs).toISOString();
    session.pausedSec = Number.isFinite(startMs)
      ? Math.max(0, Math.round((endMs - startMs) / 1000 - (Number(session.elapsedSec) || 0)))
      : 0;
    // App nativa: el pulso que el reloj ha mandado en directo (mismo cálculo que el Atajo); en Safari, nada
    try { Object.assign(session, nb.hrFields(session, st.profile || {})); } catch { /* sin pulso */ }
    // Lo que el Watch ha medido: la cadencia media y la zancada (con la velocidad de la clase), por franjas de
    // velocidad, y la serie compacta (reloj, cadencia y clase cada 10 s). La distancia y la velocidad de la sesión son
    // las de la clase, como siempre. Desde el 15 nov no se aprende ninguna corrección de velocidad (watchCal no se
    // toca). Con el reloj simulado (?debug=speed) se guarda marcado.
    try {
      const ws = speedTrack?.summary();
      if (ws) {
        session.watchSpeed = speedSim ? { ...ws, sim: true } : ws;
        const series = speedTrack.series();
        if (series.length) session.watchSeries = series;
      }
    } catch { /* sin datos del reloj */ }
    // 'playback' hasta que acabe la frase final (el fundido de la música devolvería la sesión a 'auto')
    sessionHoldUntil = performance.now() + SESSION_HOLD_MS;
    stopMusic(3);
    ytTeardown();
    // Una sesión ya guardada (reapertura tras un fallo de almacenamiento que luego se recuperó) no se duplica
    const dup = (Array.isArray(st.history) ? st.history : [])
      .some((h) => h && h.workoutId === session.workoutId && h.startedAt === session.startedAt);
    const saved = dup || storageOk(() => setState((d) => {
      if (!Array.isArray(d.history)) d.history = [];
      d.history.push(session);
    }));
    if (saved) saveActiveSession(null);
    else {
      // Sin espacio: la instantánea (ya terminada) se conserva para guardarla al volver a abrir la app
      try {
        saveActiveSession({
          ...engine?.snapshot?.(), workoutId: workout.id, planDate, musicTracks: musicTracks.slice(),
          skips: skips.slice(), timeline: timeline.slice(), hrLive: nb.samples(),
          watchSpeed: speedSim ? null : speedTrack?.snapshot() ?? null,
          title: workout.title || '', savedAt: Date.now(), updatedAt: new Date().toISOString(),
        });
      } catch { /* queda la última instantánea */ }
      toast('No hay espacio para guardar este entreno. Lo guardaremos al volver a abrir la app: libera espacio en el iPhone', { icon: 'warning', kind: 'warning', duration: 9000 });
    }
    nb.finish(session, { saved });
    coachCall('say', 'finish', { km: fmt.km(session.distanceKm), min: Math.round(session.elapsedSec / 60), completed: !!session.completed });
    doBeep('done');
    timerHaptic('success');
    releaseWakeLock();
    clearNowPlaying();
    // Plano final sobrio de la escena (~3 s) mientras el rótulo final resume la sesión
    respiraSet(false, { now: true });      // el final de la clase es el de su mundo
    sceneEvent('finish', { durationMs: luciaInScene() ? FINISH_LUCIA_MS : FINISH_MS });
    stopHead();
    showDone(session);
  }

  /** Rótulo final (mismo lenguaje que el lower third); un toque en cualquier sitio salta al resumen. */
  function showDone(session) {
    const ov = refs.done;
    const go = () => {
      if (disposed || leaving) return;
      leaving = true;
      const t0 = performance.now();
      teardownRuntime({ keepCoach: true });
      diagMark('escena.soltada', { ms: performance.now() - t0 });
      navigate(`#/summary/${encodeURIComponent(session.id)}`, { replace: true });
    };
    if (!ov || !root) { go(); return; }
    root.dataset.status = 'finished';
    cache.status = 'finished';
    finale = true;
    bugQ.length = 0;
    root.classList.add('is-finale');
    syncCtl();
    const scenic = !!scene && sceneOn && root.classList.contains('has-3d');
    const title = session.completed ? '¡Entrenamiento completado!' : '¡Buen trabajo!';
    ov.innerHTML = `
      <div class="hud-done__ring" aria-hidden="true">
        <svg class="hud-done__circ" viewBox="0 0 48 48"><circle class="hud-done__track" cx="24" cy="24" r="21"></circle><circle class="hud-done__prog" cx="24" cy="24" r="21" pathLength="100"></circle></svg>
        ${icon('check', 22, { stroke: 3 })}
      </div>
      <div class="hud-done__txt">
        <span class="hud-lbl">${esc(workout.title || 'Entrenamiento')}</span>
        <b class="hud-done__title">${esc(title)}</b>
        <span class="hud-done__stats num"><span class="hud-done__g">${fmt.km(session.distanceKm)} km ·</span> <span class="hud-done__g">${fmt.clock(session.elapsedSec)} ·</span> <span class="hud-done__g">${fmt.int(session.kcal)} kcal</span></span>
        ${recordHtml(session)}
      </div>
      <button class="hud-done__btn" data-done-go>Ver resumen</button>
      <span class="hud-done__skip">Toca la pantalla para saltar</span>`;
    ov.hidden = false;
    // Cierre (motion.js): recuento de distancia/tiempo/kcal y el perfil que se llena en los colores de zona
    mo('outro', ov, {
      km: session.distanceKm, sec: session.elapsedSec, kcal: session.kcal,
      final: { km: fmt.km(session.distanceKm), sec: fmt.clock(session.elapsedSec), kcal: fmt.int(session.kcal) },
      segments: engine?.getSegments?.() || workout.segments || [],
    });
    scheduleHudRects();
    // El listener llega tarde a propósito: el toque que terminó la sesión no lo salta
    later(() => root?.addEventListener('click', go, { once: true }), 300);
    ov.querySelector('[data-done-go]')?.addEventListener('click', go, { once: true });
    later(go, scenic ? (luciaInScene() ? FINISH_LUCIA_MS : FINISH_MS) : FINISH_2D_MS);
  }

  /** «¡Nuevo récord en esta clase!» si superas la distancia de tu mejor marca (el fantasma). */
  function recordHtml(session) {
    if (!ghost || !(Number(session?.distanceKm) > ghost.km)) return '';
    const m = Math.round((Number(session.distanceKm) - ghost.km) * 1000);
    if (m < 1) return '';
    return `<span class="hud-done__rec">${icon('trophy', 13)}<span>Nuevo récord en esta clase · <b class="num">+${m} m</b></span></span>`;
  }

  /* ───────── Persistencia y ciclo de vida ───────── */
  /** Instantánea para retomar. force (pagehide / segundo plano): se intenta aunque el almacenamiento fallara hace poco. */
  function persist(force = false) {
    if (!engine || discarded || finishedHandled || disposed) return;
    const s = engine.getState();
    if (s.status !== 'running' && s.status !== 'paused') return;
    // Almacenamiento lleno: se reintenta cada minuto (no un aviso cada 5 s durante todo el entreno)
    if (force !== true && Date.now() - storageBadAt < STORAGE_RETRY_MS) return;
    const ok = storageOk(() => saveActiveSession({
      ...engine.snapshot(),
      workoutId: workout.id,
      planDate,
      musicTracks: musicTracks.slice(),
      skips: skips.slice(),
      timeline: timeline.slice(),
      sceneTheme: sessionTheme,
      hrLive: nb.samples(),
      watchSpeed: speedSim ? null : speedTrack?.snapshot() ?? null,
      title: workout.title || '',
      savedAt: Date.now(),
      updatedAt: new Date().toISOString(),
    }));
    storageBadAt = ok ? -1e9 : Date.now();
  }

  function onVisibility() {
    if (!engine) return;
    if (document.visibilityState === 'hidden') {
      persist(true);
    } else if (engine.getState().status === 'running') {
      // Al volver, el motor recupera el tiempo perdido y procesa los cambios cruzados
      engine.tick();
      if (Date.now() - lastUiTick > 1500) update(engine.getState());
    }
  }

  function teardownRuntime({ keepCoach = false } = {}) {
    clearInterval(snapTimer);
    cancel(adjustTimer);
    stopMusic(1);
    ytTeardown();
    releaseSession();
    try { engine?.destroy(); } catch { /* nada */ }
    if (!keepCoach) { coachCall('destroy'); coach = null; }
    releaseWakeLock();
    clearNowPlaying();
    try { unbindMedia(); } catch { /* nada */ }
  }

  function cleanup() {
    if (disposed) return;
    try { sceneFpsReport(); } catch { /* nada */ }      // si sales a medias, la línea de fluidez queda igual
    persist();
    closeSound();
    flushSound();
    disposed = true;
    destroyScene();
    try { respira?.destroy(); respira = null; } catch { /* ya no está, o la clase no llegó a existir */ }
    try { rrHide(); } catch { /* sin mapa */ }
    mo('destroy');
    motion = null;
    for (const id of timers) clearTimeout(id);
    timers.clear();
    clearInterval(snapTimer);
    for (const d of disposers.splice(0)) { try { d(); } catch { /* nada */ } }
    try { engine?.destroy(); } catch { /* nada */ }
    if (beatRaf) cancelAnimationFrame(beatRaf);
    beatRaf = 0;
    stopMusic(0.6);
    ytTeardown();
    releaseSession();
    // Deja terminar la frase final del coach antes de destruirlo
    const c = coach;
    coach = null;
    if (c) {
      if (finishedHandled) setTimeout(() => { try { c.destroy?.(); } catch { /* nada */ } }, 6000);
      else { try { c.destroy?.(); } catch { /* nada */ } }
    }
    releaseWakeLock();
    clearNowPlaying();
  }

  /* ── «Ruta real» (js/training/route-class.js): el mapa satélite del iPhone detrás de la página ── */

  /** ?debug=route (solo para probar en el navegador): fondo de prueba en vez del mapa, sin mensajes al iPhone. */
  function rrDebugBg() {
    return /[?&]debug=route(?:&|$)/.test(globalThis.location?.search || '');
  }

  /** ¿La app del iPhone pinta el mapa de «Ruta real»? (anuncia 'realroute.class'; ?debug=route para probar) */
  function rrCapable() {
    if (rrDebugBg()) return true;
    try {
      const caps = isNative() ? nativeStatus()?.caps : null;
      return Array.isArray(caps) && caps.includes('realroute.class');
    } catch { return false; }
  }

  /** ¿Esta clase va con el mapa de «Ruta real» detrás? */
  function rrMapOn() {
    return !!workout?.realroute && rrCapable();
  }

  /**
   * Km de la ruta por los que vas. Clase de ruta: 0 en el calentamiento, la ruta entera al acabarla, continuo dentro de
   * cada tramo. Mundo ruta (clase normal): el punto de la clase en el que estás (worldRouteKm), no los km corridos:
   * así el mapa también avanza al pasar de tramo a mano y acaba siempre en la meta.
   */
  function rrKm(s) {
    const r = workout.realroute;
    if (r.world) return s?.status === 'finished' ? r.km : worldRouteKm(workout, s?.segIndex, s?.segElapsed);
    const seg = s?.segment;
    if (seg && Array.isArray(seg.routeKm)) {
      const [a, b] = seg.routeKm;
      const planKm = ((Number(seg.planSpeed) || Number(seg.speed) || 0) * (Number(seg.sec) || 0)) / 3600;
      const f = planKm > 0 ? Math.min(1, Math.max(0, (Number(s.segKm) || 0) / planKm)) : 0;
      return a + (b - a) * f;
    }
    return (Number(s?.totalElapsed) || 0) >= r.end - 1e-6 ? r.km : 0;
  }

  /** Cada tic (4 por segundo): enseña el mapa la primera vez y le dice al iPhone el km y la velocidad. */
  function rrTick(s) {
    if (!rrMapOn() || disposed) return;
    const dbg = rrDebugBg();
    const legal = rrLegalCap();
    if (!rrShown) {
      rrShown = true;
      document.documentElement.classList.add('is-rr');
      if (legal) document.documentElement.classList.add('is-rr-legal');
      if (dbg) document.documentElement.classList.add('is-rr-debug');
      else nativePost('realroute.show', { on: true, id: workout.realroute.id, ...(legal ? { legalBottom: rrLegalBottom() } : {}) });
      diagMark('ruta.mapa', { id: workout.realroute.id, km: workout.realroute.km });
    }
    const now = Date.now();
    if (now - rrLastAt < 230) return;
    rrLastAt = now;
    // El aviso legal de Mapas (lo pinta el iPhone) va justo encima de la fila de mandos: si esta se mueve (giro,
    // cambio de tamaño), se le vuelve a decir dónde
    if (legal && !dbg) {
      const lb = rrLegalBottom();
      if (Math.abs(lb - rrLegalSent) > 2) nativePost('realroute.show', { on: true, id: workout.realroute.id, legalBottom: lb });
    }
    const km = Math.round(rrKm(s) * 10000) / 10000;
    const running = s?.status === 'running';
    if (dbg) { document.documentElement.dataset.rrKm = km.toFixed(3); return; }
    // (mundo ruta: la velocidad prevista del tramo, que es a la que avanza su km; el iPhone la usa entre mensajes)
    const kmh = !running ? 0 : workout.realroute.world
      ? Number(workout.segments?.[s.segIndex]?.speed) || Number(s.currentSpeed) || 0
      : Number(s.currentSpeed) || 0;
    nativePost('realroute.progress', { km, kmh, running });
  }

  /** Fila «Rutas reales» del Escenario de la Preparación (catálogo del iPhone), o '' si no hay o la clase no admite. */
  function rrRoutesHtml(rw) {
    if (!rrCapable()) return '';
    if (!rw && !worldEligible(workout)) return '';
    const routes = loadCatalog();
    if (!routes.length) return '';
    const spark = (r) => {
      const p = r.profile;
      if (!p || p.length < 2) return '';
      const es = p.map((x) => x[1]);
      const lo = Math.min(...es), hi = Math.max(...es), span = Math.max(8, hi - lo);
      const pts = p.map(([k, e]) => `${((k / r.km) * 100).toFixed(1)},${(38 - ((e - lo) / span) * 30).toFixed(1)}`).join(' ');
      return `<svg class="pl-scn__spark" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><polyline points="0,40 ${pts} 100,40" /></svg>`;
    };
    const kmTxt = (k) => (Math.round(k * 10) / 10).toFixed(1).replace('.', ',').replace(',0', '');
    return `<h3 class="pl-scn__sub">Rutas reales</h3>
      <div class="pl-scn__row pl-scn__row--routes" role="radiogroup" aria-label="Correr por una ruta real">
        ${routes.map((r) => `<button type="button" class="pl-scn__opt pl-scn__opt--route" role="radio" aria-checked="${rw?.id === r.id}" data-act="route" data-route="${esc(r.id)}">
          <span class="pl-scn__thumb pl-scn__thumb--route">${spark(r)}<span class="pl-scn__km">${kmTxt(r.km)} km</span></span>
          <span class="pl-scn__name">${esc(r.name)}</span>
        </button>`).join('')}
      </div>`;
  }

  /** Vuelve a montar la Preparación con otra ruta (o sin ruta y con otro mundo), sin perder el día del plan. */
  function rrReopen(set) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(query || {})) if (!['ruta', 'mundo', 'autostart'].includes(k) && v != null) q.set(k, String(v));
    for (const [k, v] of Object.entries(set)) q.set(k, v);
    navigate(`#/play/${encodeURIComponent(rawId)}?${q.toString()}`, { replace: true });
  }

  /** ¿El iPhone pone el aviso legal de Mapas donde le diga la página? (build 31: cap 'realroute.legal') */
  function rrLegalCap() {
    try {
      const caps = isNative() ? nativeStatus()?.caps : null;
      return Array.isArray(caps) && caps.includes('realroute.legal');
    } catch { return false; }
  }

  /**
   * Dónde va el aviso legal de Mapas: su borde de abajo, en pt desde el borde inferior de la pantalla, 6 pt por encima
   * de la fila de mandos (candado, ⏮, ▶…). La fila ocupa su sitio aunque esté oculta, así que el aviso nunca la pisa.
   */
  function rrLegalBottom() {
    const H = globalThis.innerHeight || 0;
    const W = globalThis.innerWidth || 0;
    const row = root?.querySelector('.hud-ctl');
    const rect = row ? row.getBoundingClientRect() : null;
    const top = rect ? rect.top : 0;
    // (en horizontal los mandos van arriba a la derecha y la esquina de abajo a la izquierda, bajo la velocidad, está
    // libre: el aviso va ahí, por encima de la barra de inicio)
    // (tope 440: más arriba, MapKit centra el mapa en el hueco y la cámara se aleja. Solo se llega con el «¿Cómo
    // vas?» a la vista, que sube la fila mientras corres, y entonces la fila está oculta)
    const lb = rect && W > 0 && rect.left > W * 0.4 ? 30
      : top > 0 && H > 0 ? Math.min(440, Math.round(H - top + 6)) : Math.round(H * 0.4);
    rrLegalSent = lb;
    return lb;
  }

  /** Quita el mapa (fin de clase o salida). */
  function rrHide() {
    if (!rrShown) return;
    rrShown = false;
    document.documentElement.classList.remove('is-rr', 'is-rr-debug', 'is-rr-legal');
    rrLegalSent = -1;
    if (!rrDebugBg()) nativePost('realroute.show', { on: false });
  }
}
