// RITMUP · AMRAP por pulso: la velocidad de la ronda siguiente (js/training/hr-control.js · amrapRoundSpeed).
// Uso: node tools/test-amrap-pulso.mjs   (sale con código ≠ 0 si algo falla)
import { amrapRoundSpeed } from '../js/training/hr-control.js';

let failures = 0;
let passes = 0;
const ok = (c, msg) => { if (c) { passes++; return true; } failures++; process.stderr.write(`  ✗ ${msg}\n`); return false; };
const section = (t) => process.stdout.write(`• ${t}\n`);

// zona de «rápido» de un perfil cualquiera (FC máx. 180): 155–175
const T = { min: 155, max: 175 };
const M = { b: 9, c: 2, d: 0.4, tauUp: 70, tauDown: 70, aTypical: 50 };
const base = { target: T, hrMax: 180, base: 11.5, restSpeed: 8.1, minSpeed: 1, maxSpeed: 18 };
const r = (o) => ({ speed: 11.5, sec: 125, peak: 160, readings: 20, prevPeak: null, alarm: false, ...o });
const run = (round, extra = {}, model = M) => amrapRoundSpeed(model, { ...base, ...extra, round: r(round) });

section('Sin pulso no se toca nada');
{
  let v = run({ peak: null });
  ok(v.speed === 11.5 && v.dir === 0 && v.why === 'sin-pulso', 'sin lecturas: se queda');
  v = run({ peak: 150, readings: 3 });
  ok(v.speed === 11.5 && v.why === 'sin-pulso', 'tres lecturas no bastan');
  v = amrapRoundSpeed(M, { ...base, target: null, round: r({}) });
  ok(v.speed === 11.5 && v.why === 'sin-pulso', 'sin zona objetivo: se queda');
  v = amrapRoundSpeed(null, {});
  ok(v.dir === 0 && v.why === 'sin-pulso', 'sin nada: no revienta');
}

section('Con margen, sube');
{
  // pico 160, deriva 2 → 162 previsto; techo útil 175 − 2 = 173; sobran 11 ppm; +0,2 cuesta 1,8
  let v = run({ peak: 160 });
  ok(v.speed === 11.7 && v.dir === 1 && v.why === 'margen', `margen: +0,2 (${v.speed})`);
  ok(v.next === 164, `pico previsto de la siguiente (${v.next})`);
  v = run({ peak: 160 }, { pushy: true });
  ok(v.speed === 11.8 && v.why === 'margen', `con exigente: +0,3 (${v.speed})`);
  // con exigente pero el margen solo da para +0,2 (hacen falta 2,7 ppm para +0,3)
  v = run({ peak: 168.5 }, { pushy: true });
  ok(v.speed === 11.7, `exigente con poco margen: +0,2 (${v.speed})`);
  // sin modelo propio usa 9 ppm por km/h
  v = run({ peak: 160 }, {}, null);
  ok(v.speed === 11.7, 'sin modelo: mismo paso con 9 ppm/km/h');
  v = run({ peak: 160 }, {}, { ...M, starter: true, b: 30 });
  ok(v.speed === 11.7, 'modelo inicial: no se fía de su b');
}

section('Justo: se queda');
{
  // pico 170 + 2 = 172; sobra 1 ppm (< 1,8)
  let v = run({ peak: 170 });
  ok(v.speed === 11.5 && v.dir === 0 && v.why === 'justo', `a 5 del techo: se queda (${v.speed})`);
  // la deriva real entre rondas manda sobre la de serie: 164 tras 160 → +4 → 168 previsto; sobran 5 → sube
  v = run({ peak: 164, prevPeak: 160 });
  ok(v.speed === 11.7, 'deriva de 4 ppm con margen: aún sube');
  // deriva alta: 169 tras 163 (se limita a 5) → 174 previsto → justo
  v = run({ peak: 169, prevPeak: 163 });
  ok(v.speed === 11.5 && v.why === 'justo', 'deriva alta: se queda');
  // ronda corta (< 1 min): 3 ppm de prudencia. 168 + 2 + 3 = 173 → justo; con ronda larga subiría
  v = run({ peak: 168, sec: 45 });
  ok(v.speed === 11.5 && v.why === 'justo', 'ronda corta: más prudente');
  ok(run({ peak: 168, sec: 125 }).speed === 11.7, '…la misma ronda larga sí sube');
}

section('Al techo, baja');
{
  let v = run({ peak: 175 });
  ok(v.speed === 11.3 && v.dir === -1 && v.why === 'techo', `en el techo: −0,2 (${v.speed})`);
  v = run({ peak: 179.5 });
  ok(v.speed === 11.2 && v.why === 'techo', `muy por encima: −0,3 (${v.speed})`);
  v = run({ peak: 165, alarm: true });
  ok(v.speed === 11.2 && v.why === 'alarma', 'saltó la alarma: −0,3 aunque el pico no llegue');
  // la alarma ya bajó 0,3 dentro de la ronda (11,7 → 11,4): la siguiente se queda en 11,4, sin segundo recorte
  v = run({ speed: 11.4, peak: 178, alarm: true, cut: 0.3 });
  ok(v.speed === 11.4 && v.dir === 0 && v.why === 'alarma', `alarma con recorte ya hecho: se queda (${v.speed})`);
  v = run({ speed: 11.4, peak: 178, alarm: true, cut: 0 });
  ok(v.speed === 11.1 && v.why === 'alarma', 'alarma sin recorte en la ronda: baja 0,3');
  // la FC máxima manda sobre un techo de zona demasiado alto: techo 180 con FC máx. 180 → corte a 177
  v = amrapRoundSpeed(M, { ...base, target: { min: 160, max: 180 }, round: r({ peak: 177 }) });
  ok(v.dir === -1 && v.why === 'techo', 'a 3 ppm de la FC máxima: baja');
}

section('Frenos');
{
  // ya va 1,5 por encima de lo planeado: no sube más
  let v = run({ speed: 13.0, peak: 160 });
  ok(v.speed === 13.0 && v.dir === 0 && v.why === 'tope', `+1,5 sobre lo planeado: tope (${v.speed}, ${v.why})`);
  // límite de la cinta
  v = run({ speed: 12.0, peak: 160 }, { maxSpeed: 12.0 });
  ok(v.speed === 12.0 && v.why === 'tope', 'límite de la cinta');
  // nunca baja de recuperación + 1
  v = run({ speed: 9.2, peak: 176 }, { base: 9.2, restSpeed: 8.3 });
  ok(v.speed === 9.3 && v.why === 'tope', `suelo: recuperación + 1 (${v.speed})`);
  // −1,5 bajo lo planeado
  v = run({ speed: 10.0, peak: 176 });
  ok(v.speed === 10.0 && v.why === 'tope', '−1,5 bajo lo planeado: tope');
  // todo va en décimas
  for (const p of [150, 158.4, 163.7, 171.2, 176.9]) { const x = run({ peak: p }, { pushy: true }); ok(Math.abs(x.speed * 10 - Math.round(x.speed * 10)) < 1e-9, `décimas (${x.speed})`); }
}

section('AMRAP que ya sube sola (cada ronda, +0,2)');
{
  let v = run({ peak: 160 }, { step: 0.2 });
  ok(v.speed === 11.7 && v.why === 'margen', 'con margen: la subida de la clase, ni más ni menos');
  v = run({ peak: 160 }, { step: 0.2, pushy: true });
  ok(v.speed === 11.7, 'con exigente tampoco añade');
  v = run({ peak: 171 }, { step: 0.2 });
  ok(v.speed === 11.5 && v.dir === 0 && v.why === 'justo', 'justo: frena la subida');
  v = run({ peak: 176 }, { step: 0.2 });
  ok(v.speed === 11.3 && v.dir === -1, 'al techo: baja');
  v = run({ peak: null }, { step: 0.2 });
  ok(v.speed === 11.7 && v.dir === 1 && v.why === 'sin-pulso', 'sin pulso: la subida de la clase sigue');
}

section('Una AMRAP entera: sube mientras hay margen y se asienta');
{
  // simulación simple: el pico de cada ronda = 150 + 9 × (v − 11,5) + 2,5 × ronda
  let v = 11.5; let prev = null; const speeds = []; const peaks = [];
  for (let n = 1; n <= 8; n++) {
    const peak = 150 + 9 * (v - 11.5) + 2.5 * n;
    peaks.push(Math.round(peak));
    const d = run({ speed: v, peak, prevPeak: prev }, { pushy: true });
    prev = peak; v = d.speed; speeds.push(v);
  }
  ok(speeds[0] > 11.5, `la primera con margen sube (${speeds.join(' ')})`);
  ok(Math.max(...peaks) <= 177, `ningún pico por encima de 177 (${peaks.join(' ')})`);
  ok(Math.max(...speeds) <= 13.0 + 1e-9, 'nunca más de +1,5');
  ok(speeds.some((s, i) => i > 0 && s <= speeds[i - 1]), 'en algún momento deja de subir');
}

if (failures) { process.stderr.write(`\n✗ ${failures} fallos · ${passes} comprobaciones\n`); process.exit(1); }
process.stdout.write(`✓ AMRAP por pulso: ${passes} comprobaciones\n`);
