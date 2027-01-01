#!/usr/bin/env node
// RITMUP · pruebas de la ayuda para respirar (js/player/respira.js): etiquetas del pulso y su línea sobre la clase.
import { respiraPill, respiraCells, pulsePath, pulseRange, rangeLabels, learnText, blockPulse, miniBar } from '../js/player/respira.js';
import { tapeBlocks, tapeX, TAPE } from '../js/player/class-tape.js';
import { readFileSync } from 'node:fs';

let passes = 0, failures = 0;
const ok = (c, msg) => { if (c) passes++; else { failures++; process.stderr.write(`✗ ${msg}\n`); } };
const pts = (d) => [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);

ok(['in', 'high', 'low', 'rising', 'falling', 'wait', undefined].map((s) => respiraPill(s).text).join() === 'En zona,Alto,Bajo,Subiendo,Bajando,Sin pulso,Sin pulso', 'etiquetas del pulso');
ok(respiraPill('low', true).text === 'Con margen', 'en carrera, por debajo es margen');
ok(respiraPill('race', true).text === 'Carrera' && respiraPill('race', true).cls === 'in', 'en carrera y sin previsión todavía, ni alto ni bajo');

ok([0, 1, 2, 3].map((n) => learnText(n).split('\n')[1]).join() === 'Faltan 4 toques,Faltan 3 toques,Faltan 2 toques,Falta 1 toque' && learnText(0).startsWith('Toca el círculo al soltar'), 'midiendo tu ritmo: qué tocar y cuántas veces quedan');

// Los tres datos: clase normal, AMRAP (por metros y por tiempo) y resultado
const cells = (m) => respiraCells({ left: 100, spm: 170, km: '2,43', ...m }).map((c) => c.join(' ')).join(' | ');
ok(cells({}) === '1:40 quedan | 170 pasos/min | 2,43 km', cells({}));
const A = { phase: 'work', round: 3, rounds: 2, phaseLeftM: 239.2, phaseLeftSec: 70, capLeft: 500 };
ok(cells({ amrap: A }) === '240 m quedan | 3 ronda | 8:20 tope', cells({ amrap: A }));
const B = { ...A, phase: 'rest', phaseLeftM: null, phaseLeftSec: 40 };
ok(cells({ amrap: B }) === '0:40 quedan | 2 hechas | 8:20 tope', cells({ amrap: B }));
ok(cells({ amrap: { ...B, rounds: 1 } }).includes('1 hecha |'), 'una ronda, en singular');
ok(cells({ result: { rounds: 5, extraM: 120, record: true } }) === '5 rondas | Récord tu mejor marca | +120 m de la siguiente', 'el resultado');
ok(cells({ result: { rounds: 5, extraM: 0, record: false } }) === '5 rondas | 170 pasos/min | 2,43 km', 'resultado redondo y sin récord: ningún hueco vacío');

// Tu rango de pulso: mínimo, máximo y cuánto te pasas (Nacho, 20 dic: «no veo el mínimo y máximo de la zona ni cuánto me paso»)
{
  const Z = [[100, 110], [110, 120], [120, 130], [130, 140], [140, 150]].map(([min, max]) => ({ min, max })), T = { min: 130, max: 145 };
  const r = (hr, t = T) => pulseRange(hr, t, Z);
  ok(r(135).a === 60 && r(135).b === 90 && r(135).mark === 70 && r(135).diff === 0 && r(135).t1 === 0, 'la raya va del mínimo al máximo de verdad, aunque pase de zona');
  ok(r(130).diff === 0 && r(145).diff === 0, 'justo en el límite, dentro');
  ok(r(148).diff === 3 && r(148).t0 === 90 && Math.abs(r(148).t1 - 96) < 1e-9, 'te pasas 3: del máximo a ti');
  ok(r(121).diff === -9 && Math.abs(r(121).t0 - 42) < 1e-9 && r(121).t1 === 60, 'te faltan 9: de ti al mínimo');
  ok(r(190).mark === 99 && r(60).mark === 1 && r(190).diff === 45, 'fuera de la barra, en el borde y con su cifra');
  ok(r(0).mark === null && r(0).diff === 0 && r(0).a === 60, 'sin pulso se ve igual el rango');
  ok(r(135, null).a === null, 'sin rango, nada que pintar');
  for (const W of [388, 226]) for (let a = 0; a < 100; a += 4) for (let b = a + 2; b <= 100; b += 7) {
    const [x, y] = rangeLabels(a, b, W);
    if (y - x < 61.9 || x < 24 || y > W - 24) ok(false, `cifras del rango montadas o fuera: ${[W, a, b, x, y]}`);
  }
}

// La línea
ok(pulsePath([], 600) === null && pulsePath([[0, 120]], 600) === null && pulsePath([[0, 0], [5, 0]], 600) === null, 'sin dos lecturas no hay línea');
{
  const p = Array.from({ length: 61 }, (_, i) => [i * 5, 120 + i]), r = pulsePath(p, 600), q = pts(r.line);
  ok(q[0][0] === 0 && Math.abs(q[q.length - 1][0] - 500) < 0.2, 'acaba en lo corrido: media clase, media gráfica');
  ok(q.every((v, i) => !i || v[1] <= q[i - 1][1] + 0.05), 'si el pulso sube, la línea sube');
  ok(q.every((v) => v[1] >= 0 && v[1] <= 100), 'no se sale de la gráfica');
  ok(r.max.v === 180 && Math.abs(r.max.x - 0.5) < 1e-9, 'el pico, con su valor y en su sitio');
  ok(r.area.endsWith('Z'), 'el relleno se cierra');
}
{ // sin señal un rato: la línea se corta, no se inventa
  const p = [[0, 130], [5, 131], [10, 0], [60, 0], [65, 140], [70, 141]];
  ok((pulsePath(p, 100).line.match(/M/g) || []).length === 2, 'un hueco de señal parte la línea');
  ok((pulsePath([[0, 130], [10, 131], [200, 140], [210, 141]], 300).line.match(/M/g) || []).length === 2, 'y un salto largo también');
}
{ // pulso casi plano: no se exagera
  const q = pts(pulsePath([[0, 140], [5, 141], [10, 140], [15, 141]], 60).line).map((v) => v[1]);
  ok(Math.max(...q) - Math.min(...q) < 6, 'un pulso plano se ve plano');
}
// «Nave con Lucía»: el pulso va DENTRO de cada bloque y solo sale si te sales de su zona (Nacho, 1 ene)
{
  const L = [{ sec: 300, speed: 8.3, zone: 'jog' }, { sec: 765, speed: 10.9, zone: 'run' }, { sec: 180, speed: 8.3, zone: 'jog' }], B = tapeBlocks(L), G = [{ min: 120, max: 144 }, { min: 144, max: 169 }, { min: 120, max: 144 }];
  const go = (fn, from = 0, to = 1245, o) => blockPulse(Array.from({ length: Math.floor((to - from) / 5) }, (_, i) => [from + i * 5, fn(from + i * 5)]), B, (i) => G[i], o);
  const dentro = (d, n) => pts(d).filter(([x]) => x > B[n].x + 0.2 && x < B[n].x + B[n].w - 0.2).every(([, y]) => y <= 98 && y >= 98 - miniBar(B[n].h));
  const bien = go((t) => (t < 300 ? 130 : t < 1065 ? 158 : 130));
  ok(bien.in && !bien.over && !bien.under && [0, 1, 2].every((n) => dentro(bien.in, n)) && bien.end.st === 'in', 'en tu zona en los tres bloques: toda la línea dentro');
  ok((bien.in.match(/M/g) || []).length === 3, 'cada bloque, su propia línea');
  const baja = pts(go(() => 146, 300, 1065).in)[5][1], sube = pts(go(() => 167, 300, 1065).in)[5][1];
  ok(baja > sube && sube > 98 - miniBar(B[1].h) && baja < 98, 'si sube o baja dentro de la zona, sube o baja dentro del bloque');
  const pasa = go((t) => (t < 700 ? 160 : 175), 300, 1065);
  ok(pasa.over && pts(pasa.over).slice(1).every(([, y]) => y < 98 - miniBar(B[1].h)) && pasa.end.st === 'over', 'si te pasas, sale por arriba');
  ok(pts(go(() => 190, 300, 1065).over)[3][1] < pts(go(() => 173, 300, 1065).over)[3][1], 'más lejos, más fuera');
  const corto = go((t) => (t < 400 ? 130 : 150), 300, 1065);
  ok(corto.under && corto.in && pts(corto.under).slice(0, -1).every(([, y]) => y > 98 && y < 112) && corto.end.st === 'in', 'si te quedas corto, sale por abajo; y al llegar a la zona, entra');
  ok([144, 169].every((v) => { const r = go(() => v, 300, 1065); return !r.over && !r.under; }), 'justo en el límite, dentro');
  ok([40, 230].every((v) => { const r = go(() => v); return pts(r.over + r.under).every(([, y]) => y >= 4 && y <= 112); }), 'ni con un pulso imposible se sale de la gráfica');
  ok((go((t) => (t > 500 && t < 600 ? 0 : 155), 300, 1065).in.match(/M/g) || []).length === 2, 'sin señal, la línea se corta');
  const libre = blockPulse([[300, 110], [305, 112], [310, 111]], B, () => ({ min: 130, max: 178, open: true })); ok(libre.in && !libre.under, 'en carrera no hay mínimo del que salirse');
  const nada = blockPulse([], B, (i) => G[i]); ok(!nada.in && !nada.end && !blockPulse([[1, 130], [6, 130]], B, () => null).in, 'sin pulso o sin rango no revienta');
}
// La cinta de la clase: bloques legibles duren lo que duren, y siempre se ve lo que viene
{
  const S = (sec, speed, x = {}) => ({ sec, speed, zone: 'run', ...x });
  const L = [S(300, 8), S(20, 13), S(40, 8.5), S(2400, 10), S(540, 12.4, { amrap: { workSpeed: 12.4, restSpeed: 8.8 } }), S(120, 7, { incline: 2.5 })];
  const B = tapeBlocks(L), end = B[B.length - 1];
  ok(B.every((b) => b.w >= TAPE.min && b.w <= TAPE.max), 'ni un bloque tan estrecho que no quepa su velocidad, ni tan ancho que tape lo que viene');
  ok(B.every((b, i) => !i || (b.x === B[i - 1].x + B[i - 1].w && b.t0 === B[i - 1].t1)), 'uno detrás de otro, sin huecos');
  ok(B[1].h > B[0].h && B[3].h > B[2].h && B.every((b) => b.h >= TAPE.low && b.h <= TAPE.h), 'más rápido, más alto');
  ok(B[0].label === '8,0' && B[0].time === '5:00' && B[3].time === '40:00', 'su velocidad y lo que dura');
  ok(B[4].label === '12,4 / 8,8' && B[5].incline === '2,5 %', 'la AMRAP, con las dos velocidades; la cuesta, con su tanto por ciento');
  let up = true, last = -1; for (let t = 0; t <= end.t1; t += 3) { const x = tapeX(B, t); up &&= x > last; last = x; }
  ok(up && tapeX(B, 0) === 0 && tapeX(B, end.t1) === end.x + end.w && tapeX(B, 1e6) === end.x + end.w, 'avanza siempre, del principio al final');
  ok(tapeX(B, 150) === B[0].w / 2, 'a mitad de un bloque, a mitad de su ancho');
  // con la raya a 110 de 440 px, en cualquier momento se ve entera la cifra del bloque siguiente
  let ve = true; for (let t = 0; t < B[4].t1; t += 5) { const i = B.findIndex((b) => t < b.t1), n = B[i + 1]; ve &&= 110 - tapeX(B, t) + n.x + n.w <= 440; }
  ok(ve, 'en cualquier momento se ve entero, por lo menos, el bloque siguiente');
  ok(tapeBlocks([]).length === 0 && tapeBlocks(null).length === 0 && tapeX([], 5) === 0, 'sin tramos no revienta');
}
// Nacho, 20 dic: nada de recortes (Lucía es 3D) y la clase no pierde su mundo
const src = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
ok(!/\.webp|\.png|drawImage/.test(src('js/player/respira.js') + src('js/player/scene3d/themes/respira.js')), 'sin recortes de Lucía');
ok(!/if \(respiraOn\) visuals\.quality/.test(src('js/screens/player.js')), 'la ayuda no apaga el 3D');
ok(/setAside/.test(src('js/player/scene3d.js')) && /respiraSet\(false, \{ now: true \}\)/.test(src('js/screens/player.js')), 'se cierra sola antes del final');

if (failures) { process.stderr.write(`\n✗ ${failures} fallos · ${passes} comprobaciones\n`); process.exit(1); }
process.stdout.write(`✓ ayuda para respirar: ${passes} comprobaciones\n`);
