// RITMUP · tests de «Nave con Lucía» (1 ene 2027): el mundo existe y se puede elegir, las frases grabadas están en el pack
// y solo suenan en ese mundo, sin pisarse ni repetirse. Datos inventados. Uso: node tools/test-nave.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { buildWorkout } from '../js/training/generator.js';
import { buildCueSchedule } from '../js/audio/coach.js';
import { SCENE_IDS, SCENE_NAMES } from '../js/player/scene-pick.js';

let failures = 0, passes = 0;
const ok = (c, m) => { if (c) { passes++; return true; } failures++; process.stderr.write(`  ✗ ${m}\n`); return false; };
const section = (t) => process.stdout.write(`• ${t}\n`);
const root = new URL('..', import.meta.url), lee = (p) => readFileSync(new URL(p, root), 'utf8');
const LV = { jog: 9.0, run: 10.4, fast: 11.8, sprint: 13.0 }, TM = { maxSpeed: 16 };

section('El mundo');
{
  ok(SCENE_IDS.includes('nave-lucia'), 'está en la lista de escenarios');
  ok(!!SCENE_NAMES['nave-lucia'], 'tiene nombre');
  ok(/nave-lucia/.test(lee('js/player/scene3d/themes/index.js')), 'está registrado en los temas 3D');
  for (const f of ['assets/scenes/nave-lucia.jpg', 'assets/scenes/nave-lucia-poster.jpg']) ok(existsSync(new URL(f, root)), `existe ${f}`);
  ok(readFileSync(new URL('assets/scenes/nave-lucia.jpg', root)).compare(readFileSync(new URL('assets/scenes/respira.jpg', root))) !== 0, 'la miniatura es suya, no la de «Respirar»');
}

section('Lucía no se cambia por la robot a mitad de clase (2 ene 2027, segundo 29)');
{
  const h = lee('js/player/scene3d/themes/respira-humana.js'), i = h.indexOf('const paso = ('), p = h.slice(i, h.indexOf('return { ver, paso', i));
  ok(i > 0 && !/ver\(false\)|lucia\.robot/.test(p), 'si el móvil va lento se dibuja con menos detalle, pero sigue siendo ella');
  ok(/LIG\.eco\+\+/.test(p) && /eco = lite = e/.test(lee('js/player/scene3d/themes/lucia2.js')), 'y la sala también se aligera');
  ok(existsSync(new URL('assets/world/lucia-humana-3/ligera.bin', root)), 'existe la malla ligera');
}

section('Las frases');
const idx = JSON.parse(lee('audio/packs/lucia/index.json')), clips = idx.clips || idx, sobres = lee('assets/world/lucia/voz2.json');
const suyas = (Array.isArray(clips) ? clips.map((c) => c.id || c) : Object.keys(clips)).map((k) => k.replace(/\.mp3$/, '')).filter((k) => /^nave/.test(k));
{
  ok(suyas.length === 24, `24 frases en el pack (${suyas.length})`);
  for (const k of suyas) { const f = new URL(`audio/packs/lucia/${k}.mp3`, root); ok(existsSync(f) && statSync(f).size > 4000, `${k}: el audio existe`); }
  ok(suyas.every((k) => sobres.includes(k)), 'todas tienen su movimiento de boca');
}

section('En clase');
const clave = (c) => JSON.stringify(c).match(/nave[a-z]+(?:_\d)?/g) || [];
for (const id of ['ladder-up', 'tempo-waves', 'pyramid', 'easy-fartlek']) for (const chattiness of ['minimal', 'normal', 'coach']) {
  const w = buildWorkout(id, { minutes: 30, seed: 3, levels: LV, treadmill: TM }), n = `${id} · ${chattiness}`, L = (o) => { const r = buildCueSchedule(w, { chattiness, pack: { available: clips }, seed: 3, ...o }); return Array.isArray(r) ? r : r.cues || r.events || []; };
  const con = L({ nave: true }).filter((c) => clave(c).length), sin = L({});
  ok(!sin.some((c) => clave(c).length), `${n}: en los demás mundos no suena ninguna`);
  ok(chattiness === 'minimal' ? con.length <= 1 : con.length >= 2, `${n}: suenan las suyas (${con.length})`);
  const v = con.map((c) => clave(c)[0]); ok(new Set(v.filter((x) => /_\d/.test(x))).size === v.filter((x) => /_\d/.test(x)).length, `${n}: ninguna se repite`);
}
process.stdout.write(`\n${failures ? '✗' : '✓'} ${passes} bien, ${failures} mal\n`); process.exit(failures ? 1 : 0);
