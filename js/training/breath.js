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
  // más despacio que las de serie: solo salen si son las tuyas (breathFromPeriod)
  b34: { id: 'b34', in: 3, out: 4, label: '3 · 4' },
  b44: { id: 'b44', in: 4, out: 4, label: '4 · 4' },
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

/* ── Tu ritmo ──
 * Las de arriba son las de serie. Si tocas cuatro veces seguidas, una cada vez que sueltas el aire, la app mide a qué ritmo
 * respiras TÚ y parte de ahí. Se guarda por esfuerzo: { easy, run, fast } = pasos por respiración, con su decimal: el patrón
 * (2 · 3, 3 · 3…) es el más parecido, pero el círculo va a tu ritmo exacto (breathOwn), no al redondeado. */
const STEPS = { 4: 'b22', 5: 'b23', 6: 'b33', 7: 'b34', 8: 'b44' };
const DEF = { easy: 6, run: 5, fast: 4 }, GROUPS = ['easy', 'run', 'fast'];
export const BREATH_TAPS = 4;
const total = (p) => p.in + p.out, tenth = (n) => Math.round(n * 10) / 10;
const near = (n) => BREATH_PATTERNS[STEPS[Math.max(4, Math.min(8, Math.round(n)))]];
/** Esfuerzo de una zona: 'easy' (andar, trotar, calentar), 'run' o 'fast' (rápido y sprint). */
export function breathGroup(zone) {
  const id = breathPattern(zone).id;
  return id === 'b22' ? 'fast' : id === 'b23' ? 'run' : 'easy';
}
/** Lo guardado, limpio: solo esfuerzos conocidos y pasos posibles. Nunca lanza. */
export function breathMineClean(raw) {
  const o = {};
  for (const g of GROUPS) { const n = Number(raw?.[g]); if (n >= 4 && n <= 9) o[g] = tenth(n); }
  return o;
}
/**
 * Apunta un toque (segundo `t`). taps = los anteriores. → { taps, per }: per = segundos entre respiraciones si los cuatro
 * últimos van a la par; si no, null. Un toque doble no cuenta; tras un hueco largo se empieza de nuevo.
 */
export function breathTap(taps, t) {
  const l = Array.isArray(taps) ? taps : [], gap = l.length ? t - l[l.length - 1] : 0;
  if (l.length && gap >= 0 && gap < 0.9) return { taps: l, per: null, extra: true };
  if (l.length && (gap < 0 || gap > 7)) return { taps: [t], per: null };
  const n = [...l, t].slice(-BREATH_TAPS);
  if (n.length < BREATH_TAPS) return { taps: n, per: null };
  const g = n.slice(1).map((x, i) => x - n[i]);
  return { taps: n, per: Math.max(...g) / Math.min(...g) <= 1.4 ? (n[n.length - 1] - n[0]) / g.length : null };
}
/** Tus pasos por respiración (de 4 a 9, con un decimal) con ese periodo y esa cadencia. */
export function breathFromPeriod(per, spm) {
  return Math.max(4, Math.min(9, tenth((Number(per) || 0) * (Number(spm) || 165) / 60)));
}
/**
 * Tus pasos por respiración en una zona, sin redondear; null si ahí va el de serie. Lo medido vale SOLO para ese esfuerzo:
 * respirar despacio al trotar no dice cuánto aire pides corriendo fuerte (22 dic: 18/min en suave le daba 28/min a 12,4 km/h,
 * en vez de 44). Lo único que pasa de uno a otro: a más esfuerzo, nunca más despacio.
 */
export function breathOwn(zone, mine) {
  const m = breathMineClean(mine), g = breathGroup(zone), at = GROUPS.indexOf(g);
  if (m[g]) return m[g];
  let n = DEF[g];
  GROUPS.forEach((k, i) => { if (m[k]) n = i < at ? Math.min(n, m[k]) : Math.max(n, m[k]); });
  return n === DEF[g] ? null : n;
}
/** Patrón que toca en una zona contando con lo tuyo. */
export function breathGoal(zone, mine) {
  const n = breathOwn(zone, mine);
  return n ? near(n) : breathPattern(zone);
}
/** De un patrón al que toca, de paso en paso: el siguiente (o el mismo, si ya está). */
export function breathStep(cur, goal) {
  if (!cur || total(cur) === total(goal)) return goal;
  return BREATH_PATTERNS[STEPS[total(cur) + Math.sign(total(goal) - total(cur))]];
}
/** Segundos entre paso y paso: al apretar, deprisa (en un tramo de 1 min tiene que dar tiempo); al aflojar, con calma. */
export function breathGap(cur, goal) { return cur && goal && total(goal) < total(cur) ? 8 : 20; }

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
 *   breathSync(sc, p, lead)  → has tocado al soltar el aire: suelta ya, `lead` pasos por delante (redondeado a la pisada), que
 *                              es lo que tardas en ver el círculo y hacerle caso. A tu ritmo exacto (own) no hay pisada que cuadrar.
 *   breathCarry(sc, de, a)   → cambia el ritmo del tramo: sigues cogiendo o soltando, a la misma altura, sin volver a empezar.
 */
export function breathSync(sc, p, lead = 0, own = false) {
  if (own) return p.in + Math.max(0, Math.min((p.out || 1) - 0.5, lead));
  const x = frac(sc);
  return p.in + x + Math.max(0, Math.min(Math.max(0, (p.out || 1) - 1), Math.round(lead - x)));
}
/** Lo que tardas en reaccionar a lo que ves, en pasos (per = segundos por respiración). */
export function breathLead(p, sec = 0.3) { return p.per > 0 ? sec * (p.in + p.out) / p.per : 0; }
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
