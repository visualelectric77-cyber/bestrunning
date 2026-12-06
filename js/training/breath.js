// RITMUP · guía de respiración por pasos. Al correr, respirar acompasado con la zancada ayuda a llevar el esfuerzo:
// tantos pasos cogiendo aire, tantos soltándolo. Aquí solo hay cuentas fijas: qué patrón toca en cada tramo, cuántas
// respiraciones por minuto salen con tu cadencia y en qué punto del ciclo estás (para el marcador y el escenario).
// Es técnica de carrera, no una pauta médica; el reloj no mide la respiración (solo la cadencia), así que la app guía
// pero no comprueba. Sin dependencias del navegador: se prueba con node tools/test-breath.mjs.

/** Patrones: pasos cogiendo aire · pasos soltándolo. De más suave a más fuerte. */
export const BREATH_PATTERNS = {
  b33: { id: 'b33', in: 3, out: 3, label: '3 · 3' },
  b32: { id: 'b32', in: 3, out: 2, label: '3 · 2' },
  b22: { id: 'b22', in: 2, out: 2, label: '2 · 2' },
  b21: { id: 'b21', in: 2, out: 1, label: '2 · 1' },
};

const BY_ZONE = { warmup: 'b33', walk: 'b33', cooldown: 'b33', jog: 'b33', run: 'b32', fast: 'b22', sprint: 'b21' };

/** Patrón del tramo según su zona (una zona desconocida va con el suave). Nunca lanza. */
export function breathPattern(zone) {
  return BREATH_PATTERNS[BY_ZONE[String(zone || '')] || 'b33'];
}

/**
 * Cadencia (pasos/min) con la que se calcula el ritmo: la del reloj si llega y es creíble; si no, una estimación por la
 * velocidad (andando ~115–125, trotando ~160, rápido ~175–180).
 */
export function breathCadence(liveSpm, speedKmh) {
  const live = Number(liveSpm);
  if (live >= 90 && live <= 220) return Math.round(live);
  const v = Math.max(0, Number(speedKmh) || 0);
  const est = v < 6.5 ? 95 + 5 * v : 118 + 5 * v;
  return Math.round(Math.min(190, Math.max(100, est)));
}

/** Segundos que dura un ciclo entero (coger aire + soltarlo) con esa cadencia. */
export function breathPeriodSec(pattern, spm) {
  const p = pattern || BREATH_PATTERNS.b33;
  const c = Number(spm) > 0 ? Number(spm) : 165;
  return ((p.in + p.out) * 60) / c;
}

/** Respiraciones por minuto con esa cadencia (redondeado). */
export function breathRate(pattern, spm) {
  return Math.round(60 / breathPeriodSec(pattern, spm));
}

/** Parte del ciclo que es coger aire (0..1). */
export function breathSplit(pattern) {
  const p = pattern || BREATH_PATTERNS.b33;
  return p.in / (p.in + p.out);
}

/** En qué punto del ciclo estás a los `tSec` segundos: { phase: 'in' | 'out', f: avance de esa fase 0..1, lung: 0..1 }. */
export function breathPhase(tSec, pattern, spm) {
  const per = breathPeriodSec(pattern, spm);
  const split = breathSplit(pattern);
  const u = (((Number(tSec) || 0) % per) + per) % per / per;
  if (u < split) { const f = u / split; return { phase: 'in', f, lung: f }; }
  const f = (u - split) / (1 - split);
  return { phase: 'out', f, lung: 1 - f };
}

/** Texto corto para la pantalla: «Coge aire 3 · suelta 2». */
export function breathText(pattern) {
  const p = pattern || BREATH_PATTERNS.b33;
  return `Coge aire ${p.in} · suelta ${p.out}`;
}

/**
 * ¿Se dice ahora el patrón con voz? Solo cuando cambia, con el tramo ya empezado, sin pisar la cuenta atrás del final y
 * sin repetirse: cada patrón, como mucho `maxPer` veces por clase, y con `gapSec` entre dos avisos de respiración.
 * state = { last: id del último dicho, at: segundo del último aviso, said: { id: veces } }.
 */
export function breathShouldSpeak(state, pattern, { t = 0, segElapsed = 0, segSec = 0, gapSec = 45, maxPer = 2, leadSec = 8, tailSec = 14 } = {}) {
  const st = state || {};
  const id = pattern?.id;
  if (!id) return false;
  if (st.last === id) return false;
  if (segElapsed < leadSec) return false;
  if (segSec > 0 && segSec - segElapsed < tailSec) return false;
  if (segSec > 0 && segSec < 40) return false;
  if (st.at != null && t - st.at < gapSec) return false;
  if (((st.said || {})[id] || 0) >= maxPer) return false;
  return true;
}

/** Apunta que se ha dicho el patrón. → estado nuevo. */
export function breathSpoken(state, pattern, t = 0) {
  const st = state || {};
  const said = { ...(st.said || {}) };
  said[pattern.id] = (said[pattern.id] || 0) + 1;
  return { last: pattern.id, at: t, said };
}
