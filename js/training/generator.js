// BestRunning · generador de clases (sin DOM).
// Convierte una plantilla + contexto en un Workout completo, con id reversible
// 'plantilla~minutos~semilla(base36)~carga×100' para poder reconstruirlo desde la URL.
import { shapeForHr } from './hr-shape.js';
import { isRaceTemplate, buildRaceWorkout, RACE_PREFIX } from './race.js';
import { isRouteTemplate, buildRouteWorkout, loadRoute, ROUTE_PREFIX, parseWorldTemplate, applyRouteWorld } from './route-class.js';
import { round1, roundTo, clamp, hashStr, makeRng, fmt } from '../core/utils.js';
import { ZONES, LEVEL_KEYS, DEFAULT_LEVELS, enforceLevelOrder, kcalPerMinute, clampSpeed, vamFromLevels } from './levels.js';
import { getTemplate } from './templates.js';
import { normAmrap, amrapExpected } from './amrap.js';

const DEFAULT_TREADMILL = { hasIncline: false, maxIncline: 12, minSpeed: 1.0, maxSpeed: 18.0, announceLead: 10 };
const ZONE_KEYS = Object.keys(ZONES);
const EASY = new Set(['jog', 'walk', 'warmup', 'cooldown']);
const round2 = (v) => Math.round(v * 100) / 100;

/** Niveles válidos y ordenados (rellena con los de serie si faltan). */
function normLevels(levels) {
  const out = {};
  for (const k of LEVEL_KEYS) {
    const v = Number(levels?.[k]);
    out[k] = Number.isFinite(v) && v > 0 ? round1(v) : DEFAULT_LEVELS[k];
  }
  return enforceLevelOrder(out);
}

/** Semilla entera sin signo de 32 bits (acepta números o texto). */
function normSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) return Math.floor(Math.abs(seed)) % 4294967296;
  if (typeof seed === 'string' && /^\d+$/.test(seed)) return Number(seed) % 4294967296;
  return hashStr(String(seed ?? 1));
}

function normalizeSegments(segs, tm, hasIncline) {
  const maxInc = Number(tm.maxIncline) || 12;
  return segs
    .filter((s) => s && Number(s.sec) > 0)
    .map((s) => {
      const zone = ZONES[s.zone] ? s.zone : 'jog';
      const out = {
        zone,
        speed: clampSpeed(Number(s.speed) || 0, tm),
        incline: hasIncline ? clamp(Math.round((Number(s.incline) || 0) * 2) / 2, 0, maxInc) : 0,
        sec: Math.max(5, roundTo(Number(s.sec), 5)),
        label: typeof s.label === 'string' && s.label ? s.label : ZONES[zone].name,
        cue: typeof s.cue === 'string' ? s.cue : '',
      };
      if (s.block) out.block = String(s.block);
      if (s.rep && s.rep.n > 0 && s.rep.i >= 1) out.rep = { i: Math.round(s.rep.i), n: Math.round(s.rep.n) };
      if (Number.isFinite(s.stage)) out.stage = s.stage;
      // AMRAP (js/training/amrap.js): velocidades de sus fases dentro de la cinta; el tramo lleva la de trabajo
      if (s.amrap) {
        const a = normAmrap(s.amrap, s);
        if (a) {
          a.workSpeed = clampSpeed(a.workSpeed, tm);
          a.restSpeed = clampSpeed(a.restSpeed, tm);
          out.amrap = a;
          out.speed = a.workSpeed;
        }
      }
      return out;
    });
}

/** Red de seguridad: garantiza totalSec === target tocando primero los tramos suaves. */
function fitToDuration(segs, target) {
  if (!segs.length) return segs;
  let diff = target - segs.reduce((a, s) => a + s.sec, 0);
  if (diff === 0) return segs;
  if (diff > 0) {
    // al tramo suave más largo del bloque central (ni el primero ni el último si se puede)
    const inner = segs.slice(1, -1).filter((s) => EASY.has(s.zone));
    const pool = inner.length ? inner : segs.filter((s) => EASY.has(s.zone));
    const t = (pool.length ? pool : segs).reduce((a, b) => (b.sec > a.sec ? b : a));
    t.sec += diff;
    return segs;
  }
  let need = -diff;
  // (el tope de una AMRAP no se recorta: es parte del formato)
  const order = [...segs.filter((s) => EASY.has(s.zone)), ...segs.filter((s) => !EASY.has(s.zone) && !s.amrap)];
  for (const s of order.sort((a, b) => b.sec - a.sec)) {
    if (need <= 0) break;
    const take = Math.min(need, Math.max(0, s.sec - 30));
    s.sec -= take;
    need -= take;
  }
  if (need > 0) {
    // caso extremo (duración diminuta): escala proporcional y corrige el redondeo en el más largo
    const sumNow = segs.reduce((a, s) => a + s.sec, 0);
    for (const s of segs) s.sec = Math.max(5, roundTo((s.sec * target) / Math.max(1, sumNow), 5));
    const rest = target - segs.reduce((a, s) => a + s.sec, 0);
    segs.reduce((a, b) => (b.sec > a.sec ? b : a)).sec += rest;
  }
  return segs;
}

/** Fusiona tramos contiguos idénticos (zona, velocidad, inclinación y etiqueta; sin series) para no anunciar cambios falsos. */
function mergeAdjacent(segs) {
  const out = [];
  for (const s of segs) {
    const p = out[out.length - 1];
    if (p && p.zone === s.zone && p.speed === s.speed && p.incline === s.incline && p.label === s.label && !p.rep && !s.rep && p.stage === s.stage && !p.amrap && !s.amrap) {
      p.sec += s.sec;
      if (!p.cue && s.cue) p.cue = s.cue;
      continue;
    }
    out.push({ ...s });
  }
  return out;
}

/** Resumen de una lista de segmentos. */
export function summarizeSegments(segments, weightKg = 78) {
  const timeInZone = Object.fromEntries(ZONE_KEYS.map((z) => [z, 0]));
  let totalSec = 0;
  let km = 0;
  let kcal = 0;
  let maxSpeed = 0;
  let weighted = 0;
  for (const s of segments || []) {
    const sec = Number(s.sec) || 0;
    const zone = ZONES[s.zone] ? s.zone : 'jog';
    if (s.amrap && sec > 0) {
      // AMRAP: lo previsto si se corre tal como viene (tiempo de trabajo y de recuperación, en segundos enteros)
      const e = amrapExpected(s);
      const work = Math.min(sec, Math.round(e.workSec));
      const parts = [[s.amrap.workZone, s.amrap.workSpeed, work], [s.amrap.restZone, s.amrap.restSpeed, sec - work]];
      totalSec += sec;
      for (const [z0, v, t] of parts) {
        const z = ZONES[z0] ? z0 : 'jog';
        km += (v * t) / 3600;
        kcal += (kcalPerMinute(v, Number(s.incline) || 0, weightKg || 78) * t) / 60;
        timeInZone[z] += t;
        weighted += t * ZONES[z].weight;
      }
      if (s.speed > maxSpeed) maxSpeed = s.speed;
      continue;
    }
    totalSec += sec;
    km += ((Number(s.speed) || 0) * sec) / 3600;
    kcal += (kcalPerMinute(Number(s.speed) || 0, Number(s.incline) || 0, weightKg || 78) * sec) / 60;
    if (s.speed > maxSpeed) maxSpeed = s.speed;
    timeInZone[zone] += sec;
    weighted += sec * ZONES[zone].weight;
  }
  const perSec = totalSec ? weighted / totalSec : 0;
  return {
    totalSec,
    estDistanceKm: round2(km),
    estKcal: Math.round(kcal),
    maxSpeed: round1(maxSpeed),
    timeInZone,
    load: Math.round(weighted / 60),
    intensity: perSec < 1.6 ? 1 : perSec < 2.3 ? 2 : 3,
  };
}

/**
 * Versión de la forma de las clases. Una clase guardada se reconstruye con la versión con la que se corrió
 * (session.gen; las de antes no la llevan y son la 1), para que su análisis siga cuadrando con lo que se hizo.
 *   2 (14 nov 2026): final más corto: el trote de antes de la vuelta a la calma tiene tope y el tiempo sobrante va
 *     al principio del bloque; la vuelta a la calma de las clases largas pasa de 4–5 a 3–4 min.
 */
export const GEN = 2;
const normGen = (g) => (Number(g) >= 1 ? Math.min(GEN, Math.floor(Number(g))) : GEN);

export function workoutId({ templateId, minutes, seed, loadFactor }) {
  const lf = Math.round((Number(loadFactor) || 1) * 100);
  return `${templateId}~${Math.round(Number(minutes) || 0)}~${normSeed(seed).toString(36)}~${lf}`;
}

export function parseWorkoutId(id) {
  if (typeof id !== 'string' || !id) return null;
  let s = id;
  try { s = decodeURIComponent(id); } catch { s = id; }
  const parts = s.split('~');
  if (parts.length !== 4) return null;
  const [templateId, m, sd, lf] = parts;
  if (!/^[a-z0-9-]+$/.test(templateId) || !/^\d+$/.test(m) || !/^[0-9a-z]+$/.test(sd) || !/^\d+$/.test(lf)) return null;
  const minutes = Number(m);
  const seed = parseInt(sd, 36);
  const load = Number(lf);
  if (minutes <= 0 || !Number.isFinite(seed) || load <= 0) return null;
  return { templateId, minutes, seed, loadFactor: load / 100 };
}

/** Los tramos de un test VAM que es razonable prever: sin los escalones por encima de tu VAM esperada + 2 km/h. */
function expectedTestPart(segs, levels) {
  const top = Math.max(levels.fast + 1, vamFromLevels(levels) + 2);
  return segs.filter((s) => !(Number(s.stage) > 0 && s.speed > top + 1e-9));
}

/* ── Remate (entreno exigente, planner.js) ──
   Los días suaves de quien entrena en exigente acaban con unos minutos a tope antes de la vuelta a la calma: rectas,
   cierre fuerte o escalera. Lo de antes sigue siendo suave (para recuperar del día duro) y el remate es corto (≤ 5:20,
   pocas décimas de carga), pero la clase deja huella. Va en el id como prefijo de la plantilla
   ('remate-form-focus~20~semilla~100'): la clase se reconstruye igual y `templateId` sigue siendo la plantilla de base
   (análisis, récords y familias no cambian). Si la clase no tiene sitio o ya trae trabajo rápido, se queda como era. */
export const REMATE_PREFIX = 'remate-';
/** Nivel del remate: 0 (el de partida) a REMATE_MAX. Sube un punto cada vez que acabas uno bien (planner.js). */
export const REMATE_MAX = 6;
const REMATE_KINDS = ['rectas', 'cierre', 'escalera'];
export const REMATE_NAMES = { rectas: 'Rectas a tope', cierre: 'Cierre a tope', escalera: 'Escalera final' };
const REMATE_RE = /^remate([1-9])?-(.+)$/;
/** Prefijo de id de un remate de nivel `level` ('remate-' para el 0, 'remate3-' para el 3). */
export const rematePrefix = (level = 0) => `remate${Math.max(0, Math.min(REMATE_MAX, Math.round(Number(level) || 0))) || ''}-`;
/** Plantilla de base y nivel de un id de plantilla con remate ('remate3-form-focus' → { base: 'form-focus', level: 3 }), o null. */
export function remateOf(templateId) {
  const id = String(templateId || '');
  const m = id.match(REMATE_RE);
  if (!m || getTemplate(id) || !getTemplate(m[2])) return null;
  return { base: m[2], level: Math.min(REMATE_MAX, Number(m[1]) || 0) };
}
/** Plantilla de base de un id de plantilla con remate ('remate-form-focus' → 'form-focus'; si no lo es, null). */
export function remateBase(templateId) {
  return remateOf(templateId)?.base || null;
}
/** Nivel del remate de una clase hecha (por su workoutId), o null si no llevaba remate. */
export function remateLevelOfId(workoutIdText) {
  const r = remateOf(String(workoutIdText || '').split('~')[0]);
  return r ? r.level : null;
}
/* Cómo crece cada remate con el nivel (las frases grabadas no cambian: «veinte segundos cada una», «cuatro minutos
   subiendo y el último medio minuto a tope», «cuatro escalones… el último a tope»):
   · rectas: más rectas (5 → 8) y, cada dos niveles, +0,1 km/h
   · cierre: el último medio minuto más cerca de tu sprint y los minutos de antes, algo más rápidos
   · escalera: escalones más largos (40 → 70 s) y el último, por encima de tu sprint (+0,1 por nivel, hasta +0,3) */
function remateSegs(kind, lv, tm, mins, level = 0) {
  const L = Math.max(0, Math.min(REMATE_MAX, Math.round(Number(level) || 0)));
  const sp = (v) => clampSpeed(round1(v), tm);
  const soft = sp(lv.jog - 0.6);
  const top = sp(lv.fast + (lv.sprint - lv.fast) * Math.min(1, 0.5 + 0.08 * L));
  const seg = (zone, speed, sec, label, cue = '', rep = null) => ({ zone, speed, incline: 0, sec, label, cue, block: 'Remate', ...(rep ? { rep } : {}) });
  const out = [];
  if (kind === 'rectas') {
    const n = Math.min(8, Math.max(mins >= 30 ? 6 : 5, 5 + Math.floor((L + 1) / 2)));
    const v = sp(lv.sprint + 0.1 * Math.floor(L / 2));
    for (let i = 1; i <= n; i++) {
      out.push(seg('sprint', v, 20, 'Recta a tope', i === 1 ? 'Remate: veinte segundos a tope, brazos rápidos' : i === n ? '¡Última! Vacía el depósito' : '', { i, n }));
      out.push(seg('jog', soft, 40, 'Trote suave', i === 1 ? 'Suelta y respira: viene otra' : ''));
    }
  } else if (kind === 'cierre') {
    const up = 0.1 * Math.floor(L / 2);
    out.push(seg('run', sp(lv.run + up), 120, 'Cierre · ritmo', 'Remate: cuatro minutos y cierras fuerte'));
    out.push(seg('fast', sp(lv.fast + up), 90, 'Cierre · rápido', 'Más rápido: aguanta la técnica'));
    out.push(seg('fast', top, 30, 'A tope', 'Treinta segundos a tope: lo que te quede'));
    out.push(seg('jog', soft, 60, 'Suelta', 'Hecho. Suelta el cuerpo'));
  } else {
    const sec = 40 + 5 * L;
    const v = [lv.run, lv.fast, top, lv.sprint - 0.2 + Math.min(0.5, 0.1 * L)];
    v.forEach((x, i) => {
      out.push(seg(i === 3 ? 'sprint' : i === 0 ? 'run' : 'fast', sp(x), sec, `Escalón ${i + 1} · remate`, i === 0 ? 'Remate: cuatro escalones, cada uno más rápido' : i === 3 ? 'Último escalón: a tope' : '', { i: i + 1, n: 4 }));
      out.push(seg('jog', soft, 40, 'Trote suave'));
    });
  }
  return out;
}
/** Mete el remate antes de la vuelta a la calma quitando ese tiempo al trote del final. → { segs, kind } o null. */
function addRemate(segs, lv, tm, seed, mins, level = 0) {
  // si el de tu nivel no cabe en la clase, el más alto que quepa
  for (let L = Math.max(0, Math.min(REMATE_MAX, Math.round(Number(level) || 0))); L >= 0; L--) {
    const r = addRemateAt(segs, lv, tm, seed, mins, L);
    if (r) return r;
  }
  return null;
}
function addRemateAt(segs, lv, tm, seed, mins, level) {
  if (segs.some((s) => s.zone === 'fast' || s.zone === 'sprint' || s.zone === 'walk' || s.amrap || Number(s.stage) > 0)) return null;
  const cdAt = segs.findIndex((s) => s.zone === 'cooldown');
  if (cdAt < 2) return null;
  const kind = REMATE_KINDS[seed % REMATE_KINDS.length];
  const add = remateSegs(kind, lv, tm, mins, level);
  let need = add.reduce((a, s) => a + s.sec, 0);
  const out = segs.map((s) => ({ ...s }));
  // de atrás adelante, el trote de antes de la vuelta a la calma (nunca el calentamiento) cede su tiempo; ≥ 60 s por tramo
  for (let i = cdAt - 1; i >= 0 && need > 0; i--) {
    const s = out[i];
    if (s.zone !== 'jog' || s.block === 'Calentamiento') continue;
    const take = Math.min(need, Math.max(0, s.sec - 60));
    s.sec -= take;
    need -= take;
  }
  if (need > 0) return null;
  out.splice(cdAt, 0, ...add);
  return { segs: out, kind, level };
}

function remateNote(rem) {
  const name = REMATE_NAMES[rem.kind].toLowerCase();
  if (!rem.level) return `Hoy acaba con remate: ${name}. Lo suave de antes es para llegar con piernas.`;
  const lvl = rem.level >= REMATE_MAX ? `nivel ${rem.level}, el máximo` : `nivel ${rem.level} de ${REMATE_MAX}`;
  return `Hoy acaba con remate (${lvl}): ${name}. Sube porque acabaste bien el último. Lo suave de antes es para llegar con piernas.`;
}

/** Construye la clase completa. Devuelve null si la plantilla no existe. */
export function buildWorkout(templateId, {
  minutes, levels, seed = 1, loadFactor = 1, hasIncline = false, treadmill, weightKg = 78, weekInCycle = 1, cycleIndex = 0,
  gen = GEN, remate = false, remateLevel = 0,
} = {}) {
  const ro = remateOf(templateId);
  if (ro) { templateId = ro.base; remate = true; remateLevel = ro.level; }
  const t = getTemplate(templateId);
  if (!t) return null;
  const tm = { ...DEFAULT_TREADMILL, ...(treadmill || {}) };
  const lv = normLevels(levels);
  const mins = clamp(Math.round(Number(minutes) || t.durations[0]), 10, 120);
  const sd = normSeed(seed);
  const load = round2(clamp(Number(loadFactor) || 1, 0.3, 2));
  const isTest = t.category === 'test';
  const ctx = {
    minutes: mins, levels: lv, load, seed: sd, rng: makeRng(hashStr(`${templateId}|${sd}|${mins}`)),
    hasIncline: !!hasIncline, treadmill: tm, weekInCycle, cycleIndex, gen: normGen(gen),
  };
  let segs = normalizeSegments(t.build(ctx) || [], tm, !!hasIncline);
  if (!segs.length) segs = [{ zone: 'jog', speed: clampSpeed(lv.jog, tm), incline: 0, sec: mins * 60, label: ZONES.jog.name, cue: '' }];
  if (!isTest) segs = fitToDuration(segs, mins * 60);
  const rem = remate && !isTest && !t.event && t.category !== 'challenge' ? addRemate(segs, lv, tm, sd, mins, remateLevel) : null;
  if (rem) segs = rem.segs;
  segs = mergeAdjacent(segs);
  // A tu pulso: trote más suave al final de las clases largas y en las recuperaciones entre arreones (hr-shape.js)
  segs = shapeForHr(segs, { isTest, minSpeed: tm.minSpeed ?? 1, jog: lv.jog });
  // Test VAM: los escalones siguen hasta el tope de la cinta (nadie te corta el test), pero lo previsto (duración,
  // distancia, energía, carga, velocidad máxima) se calcula hasta tu VAM esperada + 2 km/h, que es hasta donde es
  // razonable llegar: así el plan cuenta el test igual que antes. `maxSec` es el máximo teórico: lo que duraría si
  // aguantases todos los escalones (el reproductor cuenta siempre con los tramos, no con `totalSec`).
  const sum = summarizeSegments(isTest ? expectedTestPart(segs, lv) : segs, weightKg);
  return {
    id: (rem ? rematePrefix(rem.level) : '') + workoutId({ templateId, minutes: mins, seed: sd, loadFactor: load }),
    templateId,
    ...(rem ? { remate: { kind: rem.kind, name: REMATE_NAMES[rem.kind], level: rem.level } } : {}),
    title: t.title,
    subtitle: t.subtitle,
    category: t.category,
    focus: t.focus,
    description: t.description,
    coachNotes: rem ? [remateNote(rem), ...t.coachNotes] : [...t.coachNotes],
    minutes: mins,
    totalSec: sum.totalSec,
    segments: segs,
    estDistanceKm: sum.estDistanceKm,
    estKcal: sum.estKcal,
    maxSpeed: sum.maxSpeed,
    timeInZone: sum.timeInZone,
    load: sum.load,
    intensity: sum.intensity,
    isTest,
    ...(isTest ? { maxSec: segs.reduce((a, g) => a + g.sec, 0) } : {}),
    seed: sd,
    loadFactor: load,
    gen: ctx.gen,
    ...(t.event ? { event: t.event } : {}),
  };
}

export function workoutFromId(id, state, { gen = GEN } = {}) {
  const p = parseWorkoutId(id);
  // Carrera en la cinta (js/training/race.js): la «semilla» son las décimas de km/h del ritmo de carrera
  if (p && isRaceTemplate(p.templateId)) {
    return buildRaceWorkout(p.templateId.slice(RACE_PREFIX.length), {
      speed: p.seed / 10, levels: state?.levels, weightKg: Number(state?.profile?.weightKg) || 78,
    });
  }
  // «Ruta real» (js/training/route-class.js): la ruta la guardó la página al recibirla del iPhone; semilla = décimas de km/h
  if (p && isRouteTemplate(p.templateId)) {
    const route = loadRoute(p.templateId.slice(ROUTE_PREFIX.length));
    return route ? buildRouteWorkout(route, {
      speed: p.seed / 10, levels: state?.levels, treadmill: state?.treadmill, weightKg: Number(state?.profile?.weightKg) || 78,
    }) : null;
  }
  // Clase normal por una ruta (mundo ruta, js/training/route-class.js): la misma clase con el desnivel de la ruta
  const rw = p ? parseWorldTemplate(p.templateId) : null;
  if (rw) {
    const base = workoutFromId(`${rw.templateId}~${p.minutes}~${p.seed.toString(36)}~${Math.round(p.loadFactor * 100)}`, state, { gen });
    const route = base ? loadRoute(rw.routeId) : null;
    // (si la ruta ya no está en el catálogo, la clase de siempre: el historial y la clase a medias no se rompen)
    return base && route ? applyRouteWorld(base, route, { treadmill: state?.treadmill }) || base : base;
  }
  if (!p || !getTemplate(remateBase(p.templateId) || p.templateId)) return null;
  return buildWorkout(p.templateId, {
    minutes: p.minutes,
    seed: p.seed,
    loadFactor: p.loadFactor,
    levels: state?.levels,
    hasIncline: !!state?.treadmill?.hasIncline,
    treadmill: state?.treadmill,
    weightKg: Number(state?.profile?.weightKg) || 78,
    gen,
  });
}

/* ───────────── Agrupación para mostrar la estructura ───────────── */

const sig = (s) => `${s.zone}|${s.speed}|${s.sec}|${s.incline || 0}`;
const part = (s, useLabel) => {
  const inc = s.incline ? ` · ${fmt.dec1(s.incline).replace(',0', '')} %` : '';
  return `${fmt.clock(s.sec)} ${useLabel ? s.label : ZONES[s.zone]?.short || s.label} ${fmt.speed(s.speed)}${inc}`;
};

/** Agrupa repeticiones consecutivas: "8 × (0:30 Sprint 13,0 · 1:00 Trotar 8,3)". */
export function groupSegments(segments) {
  const segs = segments || [];
  const out = [];
  let i = 0;
  while (i < segs.length) {
    let best = null;
    for (let len = 1; len <= 4 && i + len * 2 <= segs.length; len++) {
      const unit = segs.slice(i, i + len).map(sig).join('#');
      let times = 1;
      while (i + (times + 1) * len <= segs.length
        && segs.slice(i + times * len, i + (times + 1) * len).map(sig).join('#') === unit) times++;
      if (times >= 2 && (!best || times * len > best.times * best.len)) best = { len, times };
    }
    if (best) {
      const unitSegs = segs.slice(i, i + best.len);
      out.push({
        kind: 'repeat',
        times: best.times,
        segments: unitSegs,
        label: `${best.times} × (${unitSegs.map((s) => part(s, false)).join(' · ')})`,
      });
      i += best.len * best.times;
    } else {
      out.push({ kind: 'single', times: 1, segments: [segs[i]], label: part(segs[i], true) });
      i++;
    }
  }
  return out;
}
