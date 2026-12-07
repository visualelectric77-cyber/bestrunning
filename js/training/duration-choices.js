// RITMUP · duraciones que puedes elegir a mano para una clase del plan (sin DOM).
// Las plantillas declaran pocas duraciones (las largas, 45 y 60), pero todas se construyen bien con cualquier número
// de minutos: aquí sale la lista que se ofrece, de 5 en 5, para el día que no sabes si tendrás 45, 50, 60 o menos.
// No cambia qué clases elige el plan (eso sigue saliendo de `durations`): solo lo que TÚ puedes pedir.
import { getTemplate } from './templates.js';
import { alternativesFor, setDayOverride } from './planner.js';
import { parseWorkoutId } from './generator.js';

export const DURATION_STEP = 5;
/** Una clase larga (de 45 min en adelante) se puede acortar hasta aquí. */
export const LONG_FLOOR = 30;

/**
 * Minutos que se pueden elegir para una clase: de 5 en 5 entre la más corta y la más larga de su plantilla (las
 * largas bajan hasta 30), más las suyas y la actual. → [] si la clase no admite cambio (test VAM, carrera, duración
 * única).
 */
export function durationChoices(templateId, current = 0) {
  let t = null;
  try { t = getTemplate(templateId); } catch { t = null; }
  const ds = (Array.isArray(t?.durations) ? t.durations : []).map(Number).filter((m) => m > 0);
  if (!t || t.category === 'test' || ds.length < 2) return [];
  const hi = Math.max(...ds);
  const lo = Math.min(Math.min(...ds), LONG_FLOOR);
  const out = new Set(ds);
  for (let m = Math.ceil(lo / DURATION_STEP) * DURATION_STEP; m <= hi; m += DURATION_STEP) out.add(m);
  const cur = Math.round(Number(current) || 0);
  if (cur > 0) out.add(cur);
  return [...out].sort((a, b) => a - b);
}

/** «Tengo más tiempo» llega siempre hasta aquí. */
export const MORE_MAX = 60;

/**
 * «Tengo más tiempo»: de 5 en 5 min por encima de lo que toca y siempre hasta 60. Mientras tu clase dé para ello es la
 * misma; si no llega (hay clases de 30 o 45 como mucho), la más parecida que sí: mismo tipo y la intensidad más cercana.
 * → [{ minutes, templateId, title, same }] · [] en descanso, test, carrera o clase hecha, y si ya dura 60.
 */
export function moreTimeOptions(state, day) {
  if (!canMoreTime(day)) return [];
  const w = day.workout;
  const tpl = getTemplate(day.templateId);
  const cur = minutesNow(day);
  const own = new Set(durationChoices(day.templateId, cur));
  const out = [];
  let other = null;
  for (let m = Math.max(30, Math.floor(cur / DURATION_STEP) * DURATION_STEP + DURATION_STEP); m <= MORE_MAX; m += DURATION_STEP) {
    if (own.has(m)) {
      out.push({ minutes: m, templateId: day.templateId, title: w.title, same: true });
      continue;
    }
    // La misma sustituta para todos los minutos que falten: se busca una que llegue a 60
    if (!other) other = closestLong(state, day, tpl);
    if (other) out.push({ minutes: m, templateId: other.templateId, title: other.title, same: false });
  }
  return out;
}

const minutesNow = (day) => Math.round(Number(day.workout?.minutes) || Number(day.workout?.totalSec) / 60 || Number(day.minutes) || 0);

/** ¿Se puede alargar este día? (sin construir clases: lo pregunta Hoy cada vez que se pinta) */
export function canMoreTime(day) {
  const w = day?.workout;
  if (!w || !day.date || day.kind === 'rest' || day.kind === 'test' || w.isTest || day.race || day.status === 'done') return false;
  const cur = minutesNow(day);
  return !!getTemplate(day.templateId) && cur > 0 && cur <= MORE_MAX - DURATION_STEP;
}

const rank = (t) => ({ easy: 1, moderate: 2, hard: 3 })[t?.intensity] || 2;

function closestLong(state, day, tpl) {
  const plan = { ...(state.plan || {}) };
  plan.overrides = { ...(plan.overrides || {}), [day.date]: { templateId: day.templateId, minutes: MORE_MAX } };
  const alts = alternativesFor({ ...state, plan }, day.date, 200);
  const cost = (a) => (a.category === tpl.category ? 0 : 10) + 3 * Math.abs(rank(getTemplate(a.templateId)) - rank(tpl));
  return alts.filter((a) => durationChoices(a.templateId).includes(MORE_MAX)).reduce((best, a) => (!best || cost(a) < cost(best) ? a : best), null);
}

/** Aplica una opción de moreTimeOptions al día. */
export function applyMoreTime(draft, day, opt) {
  if (!opt || !(opt.minutes > 0)) return false;
  if (opt.same) return setDayMinutes(draft, day, opt.minutes);
  setDayOverride(draft, day.date, { templateId: opt.templateId, minutes: opt.minutes });
  return true;
}

/**
 * Cambia a mano los minutos de un día del plan sin cambiar de clase. `day` es lo que da planDay (date, templateId,
 * workout). La semilla de la clase (va en su id) viaja con el cambio: sin ella, una clase «Ritmo de carrera»
 * perdería su velocidad objetivo (va en la semilla) y saldría la versión genérica.
 */
export function setDayMinutes(draft, day, minutes) {
  const m = Math.round(Number(minutes) || 0);
  if (!day?.date || !day.templateId || !(m > 0)) return false;
  setDayOverride(draft, day.date, { templateId: day.templateId, minutes: m });
  const ov = draft?.plan?.overrides?.[day.date];
  let seed = Number(day.seed);
  if (!Number.isFinite(seed)) {
    let p = null;
    try { p = parseWorkoutId(day.workout?.id); } catch { p = null; }
    seed = p && p.templateId === day.templateId ? Number(p.seed) : NaN;
  }
  if (ov && ov.templateId === day.templateId && Number.isFinite(seed) && (ov.seed == null || ov.seed === '')) ov.seed = seed;
  return true;
}
