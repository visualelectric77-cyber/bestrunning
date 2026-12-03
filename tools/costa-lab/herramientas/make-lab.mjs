// node tools/costa-lab/herramientas/make-lab.mjs → genera tools/costa-lab/lab.html a partir de tools/scene-lab.html
// (el laboratorio de siempre, con el motor real) añadiendo el mundo «paseo» de esta carpeta al registro EN MEMORIA.
// No toca la app: js/player/scene3d/themes/index.js queda como está.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
const LAB = resolve(HERE, '..');
let h = readFileSync(join(LAB, '..', 'scene-lab.html'), 'utf8');
h = h.replaceAll("'../js/", "'../../js/").replace('href="../css/', 'href="../../css/').replace('import(`./hud-mock.js', 'import(`../hud-mock.js');
const hook = "import { fmt } from '../../js/core/utils.js';";
if (!h.includes(hook)) throw new Error('scene-lab.html ha cambiado: no encuentro el punto de enganche');
h = h.replace(hook, `${hook}
// ── costa-lab: el mundo nuevo se registra aquí, solo en esta página ──
{
  const q = new URLSearchParams(location.search);
  const look = q.get('look') || 'a';
  window.PASEO = { look, opts: Object.fromEntries(q) };
  THEMES.unshift({ id: 'paseo', name: 'Paseo (laboratorio)', description: 'Paseo marítimo a la hora dorada, con gente y coches.', loader: () => import('./paseo.js?v=' + Date.now()) });
}`);
h = h.replace("let themeId = P.get('theme') || DEFAULT_THEME;", "let themeId = P.get('theme') || 'paseo';");
// ── marcador compacto de Lucía (maqueta de tools/lucia-lab/hud-compacto.js, solo lectura): window.PASEO.hud = 'lucia' ──
h = h.replace(hook, `${hook}
import { drawCompact as luciaDraw, hudData as luciaData, hudRects as luciaRects } from '../lucia-lab/hud-compacto.js';`);
const DRAW = 'hudMod.drawHud(ctx, o.w, o.h, data, orientation)';
if (h.split(DRAW).length !== 3) throw new Error('scene-lab.html ha cambiado: drawHud');
h = h.replaceAll(DRAW, `(window.PASEO.hud === 'lucia' ? luciaDraw(ctx, o.w, o.h, luciaData(wk, Math.min(data.elapsed ?? 0, wk.totalSec - 0.01), window.PASEO.hr || null)) : ${DRAW})`);
const RECTS = 'function hudRectsFor(w, h, data, orientation) {';
if (!h.includes(RECTS)) throw new Error('scene-lab.html ha cambiado: hudRectsFor');
h = h.replace(RECTS, `${RECTS}\n  if (window.PASEO?.hud === 'lucia') return luciaRects(w, h);`);
writeFileSync(join(LAB, 'lab.html'), h);
console.log('lab.html', h.length);
