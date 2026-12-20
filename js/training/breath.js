// RITMUP · guía de respiración por pasos. Al correr, respirar acompasado con la zancada ayuda a llevar el esfuerzo:
// tantos pasos cogiendo aire, tantos soltándolo. Aquí solo hay cuentas fijas: qué patrón toca en cada tramo, cuántas
// respiraciones por minuto salen con tu cadencia y en qué punto del ciclo estás (para el marcador y el escenario).
// Es técnica de carrera, no una pauta médica; el reloj no mide la respiración (solo la cadencia), así que la app guía
// pero no comprueba. Sin dependencias del navegador: se prueba con node tools/test-breath.mjs.

/**
 * Patrones: pasos cogiendo aire · pasos soltándolo. De más suave a más fuerte. Nunca se suelta en menos pasos de los que
 * se coge (Nacho, 20 dic: «iba más cómodo al revés»): con pasos impares, el de más va en la salida.
 */
export const BREATH_PATTERNS = {
  b33: { id: 'b33', in: 3, out: 3, label: '3 · 3' },
  b23: { id: 'b23', in: 2, out: 3, label: '2 · 3' },
  b22: { id: 'b22', in: 2, out: 2, label: '2 · 2' },
};

const BY_ZONE = { warmup: 'b33', walk: 'b33', cooldown: 'b33', jog: 'b33', run: 'b23', fast: 'b22', sprint: 'b22' };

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

/**
 * El círculo va con los pasos, pero no puede saber cuándo respiras: empieza en un punto cualquiera. Dos cuentas para que
 * vaya contigo. `sc` = por dónde va el ciclo, en pasos (0 … in+out); devuelven el nuevo, sin perder la fracción de paso
 * (las marcas siguen cayendo con las pisadas).
 *   breathSync(sc, p)        → has tocado al soltar el aire: empieza a soltar ya.
 *   breathCarry(sc, de, a)   → cambia el ritmo del tramo: sigues cogiendo o soltando, a la misma altura, sin volver a empezar.
 */
export function breathSync(sc, p) { return p.in + frac(sc); }
export function breathCarry(sc, from, to) {
  const i = Math.floor(sc), inh = i < from.in, n0 = inh ? from.in : from.out, n1 = inh ? to.in : to.out;
  return (inh ? 0 : to.in) + Math.min(n1 - 1, Math.floor((inh ? i : i - from.in) * n1 / n0)) + frac(sc);
}
const frac = (x) => x - Math.floor(x);

/** Texto corto para la pantalla: «Coge aire 2 · suelta 3». */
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
