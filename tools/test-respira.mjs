#!/usr/bin/env node
// RITMUP · pruebas de «El círculo» (js/player/respira.js): pasos y respiración continuos, huecos por turnos y etiquetas.
import { respiraSlots, respiraPill, createSteps, SOON_SEC } from '../js/player/respira.js';
import { BREATH_PATTERNS as P } from '../js/training/breath.js';

let passes = 0, failures = 0;
const ok = (c, msg) => { if (c) passes++; else { failures++; process.stderr.write(`✗ ${msg}\n`); } };

// Pasos: a 180 pasos/min, 3 · 2 → ciclo de 5 pasos, 5/3 s; la respiración sube solo al coger y baja solo al soltar
{
  const st = createSteps(); let c, prev = null, inh = 0, n = 0, jump = 0;
  for (let i = 0; i < 6000; i++) { c = st.tick(1 / 60, 180, P.b32); n++; if (c.inh) inh++; if (prev && Math.abs(c.lung - prev.lung) > 0.12) jump++; prev = c; }
  ok(Math.abs(inh / n - 0.6) < 0.02, `coge aire 3 de cada 5 pasos (${(inh / n).toFixed(3)})`);
  ok(jump === 0, `el círculo no da saltos (${jump})`);
}
{ // la cadencia baila: ningún salto, y los pasos siguen casados con la respiración
  const st = createSteps(); let prev = null, jump = 0, odd = 0;
  for (let i = 0; i < 9000; i++) {
    const c = st.tick(1 / 60, 165 + 12 * Math.sin(i / 40) + (i % 700 < 5 ? 20 : 0), P.b22);
    if (prev && Math.abs(c.lung - prev.lung) > 0.12) jump++;
    if (Math.min(Math.abs((c.gait % 1) - c.step), 1 - Math.abs((c.gait % 1) - c.step)) > 1e-6) odd++;
    prev = c;
  }
  ok(jump === 0, `cadencia que baila: sin saltos (${jump})`);
  ok(odd === 0, 'cada muesca cae en una pisada');
}
{ // cambio de tramo a mitad de respiración: el patrón nuevo entra al acabar la que llevas
  const st = createSteps(); let c = st.tick(0, 180, P.b33);
  for (let i = 0; i < 30; i++) c = st.tick(1 / 60, 180, P.b33);
  c = st.tick(1 / 60, 180, P.b21); ok(c.pattern.id === 'b33', 'no corta la respiración');
  let cut = 0, prev = c; for (let i = 0; i < 200; i++) { c = st.tick(1 / 60, 180, P.b21); if (c.pattern.id === 'b21' && prev.pattern.id === 'b33' && prev.lung > 0.1) cut++; prev = c; }
  ok(c.pattern.id === 'b21' && cut === 0, 'y entra vacía, al empezar la siguiente');
}
// Huecos
const M = { km: '2,43', pace: '6:18', kcal: '177', incline: 1, prevIncline: 1, left: 100, elapsed: 50, next: { speed: 11.5, incline: 1 } };
const u = (m, t, land) => respiraSlots({ ...M, ...m }, t, land).map((s) => `${s.v} ${s.u}`).join(' | ');
ok(u({}, 0) === '2,43 km | 6:18 min/km', u({}, 0));
ok(u({}, 9) === '177 kcal | 1 % cuesta', u({}, 9));
ok(u({}, 17) === u({}, 0), 'y vuelta a empezar');
ok(u({}, 6, true).startsWith('6:18'), 'en horizontal, de uno en uno');
ok(!/cuesta/.test([0, 9, 17, 25, 33].map((t) => u({ incline: null }, t)).join()), 'cinta sin inclinación: nada de cuesta');
ok(u({ left: SOON_SEC }, 0) === '11,5 luego | 6:18 min/km', 'antes del cambio, la velocidad que viene');
ok(u({ left: 5, next: { speed: 11.5, incline: 4 } }, 0) === '11,5 luego | 4 % cuesta', 'y la cuesta, si cambia');
{ const s = new Set([11, 8, 5, 2].map((left) => respiraSlots({ ...M, left, next: { speed: 11.5, incline: 4 } }, 0, true)[0].u)); ok(s.has('luego') && s.has('cuesta'), 'en horizontal se turnan las dos'); }
ok(u({ left: 5, next: null }, 0) === '2,43 km | 6:18 min/km', 'último tramo: los turnos de siempre');
ok(u({ incline: 4, elapsed: 2 }, 0).startsWith('4 % cuesta'), 'recién cambiada la cuesta, se ve');
ok(respiraSlots({ ...M, incline: 2.5 }, 9)[1].v === '2,5 %', 'cuesta con decimal');
// Etiquetas
ok(['in', 'high', 'low', 'rising', 'falling', 'wait', undefined].map((s) => respiraPill(s).text).join() === 'En zona,Alto,Bajo,Subiendo,Bajando,Sin señal,Sin señal', 'etiquetas del pulso');
ok(respiraPill('low', true).text === 'Margen', 'en carrera, por debajo es margen');

if (failures) { process.stderr.write(`\n✗ ${failures} fallos · ${passes} comprobaciones\n`); process.exit(1); }
process.stdout.write(`✓ pantalla de respiración: ${passes} comprobaciones\n`);
