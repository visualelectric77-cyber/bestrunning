// RITMUP · guía de respiración por pasos (js/training/breath.js).
// Uso: node tools/test-breath.mjs   (sale con código ≠ 0 si algo falla)
import {
  BREATH_PATTERNS, breathPattern, breathCadence, breathPeriodSec, breathRate, breathSplit, breathPhase, breathText,
  breathShouldSpeak, breathSpoken, breathSync, breathCarry,
  breathLead, breathTap, breathFromPeriod, breathGoal, breathOwn, breathStep, breathGap, breathGroup, breathMineClean,
} from '../js/training/breath.js';

let failures = 0;
let passes = 0;
const ok = (c, msg) => { if (c) { passes++; return true; } failures++; process.stderr.write(`  ✗ ${msg}\n`); return false; };
const section = (t) => process.stdout.write(`• ${t}\n`);
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;

section('Patrón por zona');
{
  ok(breathPattern('jog').id === 'b33' && breathPattern('warmup').id === 'b33' && breathPattern('cooldown').id === 'b33' && breathPattern('walk').id === 'b33', 'suave: 3 · 3');
  ok(breathPattern('run').id === 'b23', 'correr: 2 · 3');
  ok(breathPattern('fast').id === 'b22', 'rápido: 2 · 2');
  ok(breathPattern('sprint').id === 'b22', 'sprint: 2 · 2, nunca más deprisa');
  ok(breathPattern('lo-que-sea').id === 'b33' && breathPattern(null).id === 'b33' && breathPattern().id === 'b33', 'zona desconocida: el suave, sin reventar');
  // cuanto más fuerte la zona, menos pasos por respiración
  const steps = ['jog', 'run', 'fast', 'sprint'].map((z) => { const p = breathPattern(z); return p.in + p.out; });
  ok(steps.every((s, i) => i === 0 || s <= steps[i - 1]), `ninguna zona respira más despacio que la anterior (${steps.join(' ')})`);
  ok(Object.values(BREATH_PATTERNS).every((p) => p.out >= p.in && p.in >= 1 && /^\d · \d$/.test(p.label)), 'nunca se suelta en menos pasos de los que se coge, y la etiqueta es «n · m»');
}

section('Cadencia');
{
  ok(breathCadence(168, 10) === 168, 'la del reloj manda');
  ok(breathCadence(0, 10) === 168 && breathCadence(null, 10) === 168 && breathCadence(undefined, 10) === 168, 'sin reloj: estimada por la velocidad');
  ok(breathCadence(40, 10) === 168 && breathCadence(400, 10) === 168, 'una lectura absurda no cuenta');
  ok(breathCadence(0, 5) === 120, 'andando a 5 km/h: unos 120');
  const c = [7, 9, 11, 13].map((v) => breathCadence(0, v));
  ok(c.every((x, i) => i === 0 || x > c[i - 1]) && c[0] >= 150 && c[3] <= 190, `más rápido, más cadencia, en márgenes creíbles (${c.join(' ')})`);
  ok(breathCadence(0, 0) >= 100 && breathCadence(0, 40) <= 190, 'siempre entre 100 y 190');
}

section('Ritmo');
{
  const p33 = BREATH_PATTERNS.b33, p22 = BREATH_PATTERNS.b22;
  ok(near(breathPeriodSec(p33, 180), 2), '3 · 3 a 180 pasos/min: un ciclo cada 2 s');
  ok(near(breathPeriodSec(p22, 180), 4 / 3), '2 · 2 a 180: un ciclo cada 1,33 s');
  ok(breathRate(p33, 168) === 28 && breathRate(BREATH_PATTERNS.b23, 168) === 34 && breathRate(p22, 168) === 42, 'respiraciones por minuto a 168 pasos/min: 28, 34 y 42');
  ok(breathPeriodSec(p33, 0) > 0 && breathPeriodSec(null, 170) > 0, 'sin cadencia o sin patrón no revienta');
  ok(near(breathSplit(p33), 0.5) && near(breathSplit(BREATH_PATTERNS.b23), 0.4) && near(breathSplit(p22), 0.5), 'parte del ciclo cogiendo aire');
}

section('Fase del ciclo');
{
  const p = { id: 'x', in: 3, out: 2, label: '3 · 2' }; // 5 pasos; a 150 → 2 s por ciclo: 1,2 s cogiendo, 0,8 s soltando
  let x = breathPhase(0, p, 150);
  ok(x.phase === 'in' && near(x.f, 0) && near(x.lung, 0), 'empieza cogiendo aire, pulmón vacío');
  x = breathPhase(0.6, p, 150);
  ok(x.phase === 'in' && near(x.f, 0.5) && near(x.lung, 0.5), 'a mitad de coger aire');
  x = breathPhase(1.2, p, 150);
  ok(x.phase === 'out' && near(x.f, 0, 1e-6) && near(x.lung, 1, 1e-6), 'pulmón lleno: empieza a soltar');
  x = breathPhase(1.6, p, 150);
  ok(x.phase === 'out' && near(x.f, 0.5, 1e-6) && near(x.lung, 0.5, 1e-6), 'a mitad de soltar');
  ok(breathPhase(2.3, p, 150).phase === 'in' && near(breathPhase(2.3, p, 150).f, 0.25, 1e-6), 'el ciclo se repite');
  ok(breathPhase(-0.4, p, 150).phase === 'out', 'tiempos negativos: no revienta');
  let mono = true; let prev = -1;
  for (let t = 0; t < 1.19; t += 0.05) { const l = breathPhase(t, p, 150).lung; if (l < prev) mono = false; prev = l; }
  ok(mono, 'cogiendo aire, el pulmón solo se llena');
}

section('A tu ritmo (el toque y los cambios de patrón)');
{
  const L = Object.values(BREATH_PATTERNS), frac = (x) => x - Math.floor(x);
  let a = true, b = true, c = true, d = true;
  for (const p of L) for (let s = 0.05; s < p.in + p.out; s += 0.1) {
    const y = breathSync(s, p);
    a &&= y >= p.in && y < p.in + 1 && near(frac(y), frac(s), 1e-6);
    for (const q of L) {
      const z = breathCarry(s, p, q);
      b &&= (z < q.in) === (s < p.in);
      c &&= z >= 0 && z < q.in + q.out && near(frac(z), frac(s), 1e-6);
      if (p === q) d &&= near(z, s, 1e-6);
    }
  }
  ok(a, 'al tocar, empieza a soltar en el acto y sin descuadrar la pisada');
  ok(b, 'al cambiar de patrón, quien cogía aire sigue cogiendo y quien soltaba sigue soltando');
  ok(c, 'siempre dentro del ciclo nuevo y con la misma fracción de paso');
  ok(d, 'mismo patrón: no se mueve');
}

section('El adelanto');
{
  let cerca = true, dentro = true;
  for (const p of Object.values(BREATH_PATTERNS)) for (let s = 0.05; s < 1; s += 0.1) {
    const lead = breathLead({ in: p.in, out: p.out, per: breathPeriodSec(p, 170) }), y = breathSync(s, p, lead) - p.in;
    dentro &&= y >= 0 && y < p.out && near(y - Math.floor(y), s, 1e-6);
    cerca &&= Math.abs(y - lead) <= 0.86;
  }
  ok(dentro, 'al tocar, siempre soltando y con las marcas en las pisadas');
  ok(cerca, 'el círculo va por delante lo que tardas en reaccionar, sin pasarse de una pisada');
  ok(near(breathLead({ in: 3, out: 3, per: 2 }), 0.9) && breathLead({ in: 3, out: 3, per: 0 }) === 0, '0,3 s a 180 pasos/min: 0,9 pasos');
}

section('Tu ritmo, con cuatro toques');
{
  const run = (ts) => { let r = { taps: [], per: null }; for (const t of ts) { r = breathTap(r.taps, t); if (r.per) return r.per; } return null; };
  ok(near(run([10, 12.2, 14.3, 16.6]), 2.2, 1e-6), 'cuatro toques a la par: la media');
  ok(run([10, 12.2, 14.3]) === null, 'con tres no basta');
  ok(near(run([10, 10.3, 12.2, 14.3, 16.6]), 2.2, 1e-6), 'un toque doble no cuenta');
  ok(near(run([10, 12, 30, 32, 34, 36]), 2, 1e-6), 'tras un hueco largo, desde el principio');
  ok(run([10, 12, 16.5, 18.5]) === null && near(run([10, 12, 16.5, 18.5, 20.5, 22.5]), 2, 1e-6), 'una respiración sin tocar no engaña: espera a cuatro seguidos');
  ok(run([10, 5, 7, 9]) === null, 'si el reloj vuelve atrás, no revienta');
  ok(breathTap(null, 3).taps.length === 1, 'primer toque');
  ok(breathFromPeriod(2, 180) === 6 && breathFromPeriod(2.5, 153) === 6.4 && breathFromPeriod(9, 170) === 9 && breathFromPeriod(0.5, 170) === 4 && breathFromPeriod(NaN, 0) === 4, 'de segundos a pasos, con su decimal y entre 4 y 9');
  { let e = 0; for (let per = 1.7; per <= 3.1; per += 0.05) for (const spm of [150, 160, 170]) e = Math.max(e, Math.abs(breathOwn('jog', { easy: breathFromPeriod(per, spm) }) * 60 / spm - per)); ok(e < 0.021, `el círculo va a tu ritmo exacto, no al redondeado (error ${e.toFixed(3)} s)`); }
  ok(breathOwn('jog', {}) === null && breathOwn('jog', { easy: 8.3 }) === 8.3 && breathOwn('run', { easy: 8.3 }) === null && breathOwn('fast', { easy: 8.3 }) === null, 'lo medido en suave no frena los tramos fuertes: ahí, el de serie');
  ok(breathSync(0.7, BREATH_PATTERNS.b33, 0.8, true) === 3.8 && breathSync(0.7, BREATH_PATTERNS.b22, 9, true) === 3.5, 'a tu ritmo, el adelanto es el justo');
  const g = (z, m) => { const p = breathGoal(z, m); return p.in + p.out; }, Z = ['jog', 'run', 'fast', 'sprint'];
  ok(Z.every((z) => breathGoal(z, {}) === breathPattern(z) && breathGoal(z, null) === breathPattern(z)), 'sin medir, las de serie');
  ok(Z.map((z) => g(z, { easy: 7 })).join() === '7,5,4,4' && Z.map((z) => g(z, { fast: 6 })).join() === '6,6,6,6', 'cada esfuerzo con lo suyo, y en suave nunca más deprisa que en fuerte');
  ok(Z.map((z) => g(z, { easy: 4 })).join() === '4,4,4,4', 'nunca más deprisa que 2 · 2');
  let baja = true; for (let e = 4; e <= 8; e++) { const n = Z.map((z) => g(z, { easy: e })); baja &&= n.every((x, i) => !i || x <= n[i - 1]); const f = Z.map((z) => g(z, { fast: e })); baja &&= f.every((x, i) => !i || x <= f[i - 1]); }
  ok(baja, 'a más esfuerzo, nunca más despacio');
  ok(g('run', { easy: 7, run: 5 }) === 5 && g('run', { easy: 6, fast: 6 }) === 6, 'lo medido en ese esfuerzo manda, y entre dos medidos no se sale');
  ok(JSON.stringify(breathMineClean({ easy: 6.43, run: 99, x: 5, fast: '5' })) === '{"easy":6.4,"fast":5}' && JSON.stringify(breathMineClean('roto')) === '{}', 'un dato roto no pasa');
  ok(breathGroup('sprint') === 'fast' && breathGroup('walk') === 'easy' && breathGroup('run') === 'run', 'los tres esfuerzos');
  let p = BREATH_PATTERNS.b44, n = 0; while (p !== BREATH_PATTERNS.b22 && n < 9) { p = breathStep(p, BREATH_PATTERNS.b22); n++; }
  ok(breathGap(BREATH_PATTERNS.b44, BREATH_PATTERNS.b22) * 3 <= 24 && breathGap(BREATH_PATTERNS.b22, BREATH_PATTERNS.b44) === 20, 'del suave más lento al rápido, en menos de medio minuto; al aflojar, con calma');
  ok(n === 4 && breathStep(null, BREATH_PATTERNS.b23) === BREATH_PATTERNS.b23 && breathStep(p, p) === p, 'los cambios, de paso en paso');
}

section('Texto');
{
  ok(breathText(BREATH_PATTERNS.b23) === 'Coge aire 2 · suelta 3', 'texto corto para la pantalla');
  ok(breathText(null) === 'Coge aire 3 · suelta 3', 'sin patrón: el suave');
}

section('Cuándo se dice con voz');
{
  const P = BREATH_PATTERNS;
  const at = (o) => ({ t: 100, segElapsed: 10, segSec: 180, ...o });
  ok(breathShouldSpeak(null, P.b33, at({})), 'primera vez: se dice');
  ok(!breathShouldSpeak(null, P.b33, at({ segElapsed: 3 })), 'recién empezado el tramo: espera (habla el cambio de velocidad)');
  ok(!breathShouldSpeak(null, P.b33, at({ segElapsed: 170 })), 'en la cuenta atrás del final: no');
  ok(!breathShouldSpeak(null, P.b22, at({ segSec: 30, segElapsed: 9 })), 'tramo de 30 s: no da tiempo');
  let st = breathSpoken(null, P.b33, 100);
  ok(st.last === 'b33' && st.at === 100 && st.said.b33 === 1, 'se apunta lo dicho');
  ok(!breathShouldSpeak(st, P.b33, at({ t: 400 })), 'el mismo patrón no se repite');
  ok(!breathShouldSpeak(st, P.b22, at({ t: 120 })), 'otro patrón, pero hace 20 s del último aviso: espera');
  ok(breathShouldSpeak(st, P.b22, at({ t: 150 })), 'otro patrón, pasados 45 s: se dice');
  // clase de series: rápido ↔ trote muchas veces; cada patrón, dos veces como mucho
  st = null; let n = 0;
  for (let i = 0; i < 12; i++) {
    const p = i % 2 ? P.b33 : P.b22;
    const t = 100 + i * 120;
    if (breathShouldSpeak(st, p, { t, segElapsed: 10, segSec: 120 })) { st = breathSpoken(st, p, t); n++; }
  }
  ok(n === 4, `en 12 tramos alternos se habla 4 veces (${n})`);
  ok(!breathShouldSpeak(st, null, at({})) && !breathShouldSpeak(st, {}, at({})), 'sin patrón: no');
}

if (failures) { process.stderr.write(`\n✗ ${failures} fallos · ${passes} comprobaciones\n`); process.exit(1); }
process.stdout.write(`✓ guía de respiración: ${passes} comprobaciones\n`);
