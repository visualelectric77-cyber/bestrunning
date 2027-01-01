// RITMUP · la ayuda para respirar: la capa de datos. Se abre con un toque sobre cualquier mundo 3D, cuando notas que no
// estás respirando bien, y se cierra con otro en el mismo sitio. Lucía y el anillo son 3D (scene3d/themes/respira.js);
// aquí va lo que se lee: arriba tu velocidad y tu pulso (donde los tiene el marcador de Lucía), bajo el anillo qué toca
// hacer, y abajo la clase como una cinta que avanza (class-tape.js), con tu pulso encima de lo corrido. También se elige como
// un mundo más (player.js → respiraWorld): entonces la clase entera va aquí. Se mira a más de medio metro: letra de 24 px o más y cifras grandes. Muda: la música manda.
//   respiraPill(estado) · pulsePath(puntos, …) · blockPulse(puntos, bloques, …) → puro (tools/test-respira.mjs)
// El círculo no puede saber cuándo respiras: un toque dentro, al soltar el aire, y sigue contigo (hit + tap). Y la primera vez,
// en el calentamiento, no manda él: se calla, tocas cuatro veces al soltar y aprende a qué ritmo respiras tú (breath.js → breathTap).
//   mountRespira(raíz, { zoneColor, onFrame }) → { el, update(datos), show(on), layout(), hit(x, y), tap(), learning(), destroy() }
import { breathBeat } from './hud-lucia.js';
import { mountTape, tapeX } from './class-tape.js';
import { breathTap, BREATH_TAPS } from '../training/breath.js';

// El aviso del toque: estos segundos al empezar a correr y, si no has tocado, otra vez en cada tramo nuevo
const TIP_SEC = 30, TIP_AGAIN_SEC = 12;
// Medir tu ritmo: lo que espera el primer toque, lo que espera el siguiente y lo que se queda el resultado
const LEARN_SEC = 75, LEARN_GAP = 12, DONE_SEC = 5;
const CUE = 0.2;                     // la palabra cambia este rato antes que el anillo: da tiempo a reaccionar
const MINI_UNDER = 14;               // en la nave, sitio bajo los bloques para el pulso que se queda corto
export const SOON_SEC = 12;          // desde aquí, la fila de datos enseña la velocidad que viene
const coma = (v, d = 1) => (Number(v) || 0).toFixed(d).replace('.', ',');
const clock = (sec) => { const s = Math.max(0, Math.ceil((Number(sec) || 0) - 1e-6)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Midiendo tu ritmo: qué tocar, cuándo y cuántas veces quedan (Nacho, 21 dic: que lo diga, corriendo no se acuerda). */
export function learnText(done) {
  const n = Math.max(1, BREATH_TAPS - (Number(done) || 0));
  return `Toca el círculo al soltar\n${n === 1 ? 'Falta 1 toque' : `Faltan ${n} toques`}`;
}

/** Cómo va el pulso, en palabras (data-st del pulso grande del reproductor). */
export function respiraPill(st, race = false) {
  if (st === 'race') return { text: 'Carrera', cls: 'in' };
  if (st === 'in') return { text: race ? 'Bien' : 'En zona', cls: 'in' };
  if (st === 'high') return { text: 'Alto', cls: 'high' };
  if (st === 'low') return { text: race ? 'Con margen' : 'Bajo', cls: 'low' };
  if (st === 'rising') return { text: 'Subiendo', cls: 'move' };
  if (st === 'falling') return { text: 'Bajando', cls: 'move' };
  return { text: 'Sin pulso', cls: 'none' };
}

/**
 * Tu pulso y el rango que toca (target = { min, max }, el mismo del marcador de siempre), sobre la barra de las cinco zonas,
 * que miden todas lo mismo. Todo en % de la barra: { mark (tú), a, b (mínimo y máximo), diff (ppm que te pasas, en
 * negativo lo que te falta; 0 dentro), t0, t1 (el trozo entre tu límite y tú) }. Sin rango, a es null; sin pulso, mark.
 */
export function pulseRange(hr, target, zones) {
  const pos = (v) => {
    const i = zones.findIndex((z) => v < z.max), n = i < 0 ? zones.length - 1 : i, z = zones[n];
    return (n + clamp((v - z.min) / Math.max(1, z.max - z.min), 0, 1)) * 100 / zones.length;
  };
  const mark = hr ? clamp(pos(hr), 1, 99) : null;
  if (!target || !(target.max > target.min)) return { mark, a: null, b: null, diff: 0, t0: 0, t1: 0 };
  const a = pos(target.min), b = pos(target.max);
  const diff = !hr ? 0 : hr > target.max ? hr - target.max : hr < target.min ? hr - target.min : 0;
  return { mark, a, b, diff, t0: diff > 0 ? b : diff < 0 ? Math.min(mark, a) : 0, t1: diff > 0 ? Math.max(mark, b) : diff < 0 ? a : 0 };
}
/** Dónde va el centro de las dos cifras (px) bajo sus límites, en una barra de W px: sin pisarse ni salirse. */
export function rangeLabels(a, b, W, half = 24, gap = 62) {
  let x0 = a * W / 100, x1 = b * W / 100;
  const extra = gap - (x1 - x0);
  if (extra > 0) { x0 -= extra / 2; x1 += extra / 2; }
  const d = x0 < half ? half - x0 : x1 > W - half ? W - half - x1 : 0;
  return [Math.max(half, x0 + d), Math.min(W - half, x1 + d)];
}

/**
 * Tu pulso sobre la clase, con el criterio de la gráfica del Resumen (watch-hr.js → hrOverlaySvg): suavizado ligero,
 * escala a tus valores (30 ppm como mínimo) y la línea cortada donde no hubo señal.
 * puntos: [[segundo, ppm | 0]]. Devuelve { line, area, max: { x, y, v } } en un lienzo W × H, o null si aún no hay línea.
 */
export function pulsePath(points, total, { W = 1000, H = 100, top = 10, bottom = 94, X: toX = null } = {}) {
  const ok = points.filter((p) => p[1] > 0);
  if (ok.length < 2 || !(total > 0)) return null;
  const sm = points.map((p, i) => {
    if (!p[1]) return p;
    const near = [points[i - 1], p, points[i + 1]].filter((q) => q && q[1] && Math.abs(q[0] - p[0]) <= 30);
    return [p[0], near.reduce((a, q) => a + q[1], 0) / near.length];
  });
  let lo = Infinity, hi = -Infinity, mx = ok[0];
  for (const p of ok) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); if (p[1] > mx[1]) mx = p; }
  lo -= 6; hi += 4;
  if (hi - lo < 30) { const c = (hi + lo) / 2; lo = c - 15; hi = c + 15; }
  const X = toX || ((t) => clamp(t / total, 0, 1) * W);
  const Y = (v) => bottom - (clamp(v, lo, hi) - lo) / (hi - lo) * (bottom - top);
  const f = (v) => Math.round(v * 10) / 10;
  const runs = []; let cur = [];
  for (const p of sm) {
    if (!p[1] || (cur.length && p[0] - cur[cur.length - 1][2] > 45)) { if (cur.length > 1) runs.push(cur); cur = []; if (!p[1]) continue; }
    cur.push([X(p[0]), Y(p[1]), p[0]]);
  }
  if (cur.length > 1) runs.push(cur);
  if (!runs.length) return null;
  const line = runs.map((r) => `M${r.map((q) => `${f(q[0])} ${f(q[1])}`).join('L')}`).join('');
  const area = runs.map((r) => `M${f(r[0][0])} ${bottom}L${r.map((q) => `${f(q[0])} ${f(q[1])}`).join('L')}L${f(r[r.length - 1][0])} ${bottom}Z`).join('');
  return { line, area, max: { x: X(mx[0]) / W, y: Y(mx[1]) / H, v: Math.round(mx[1]) } };
}

/** Alto de la barra de un bloque en «Nave con Lucía» (px del lienzo); el mismo cálculo que --bar en css/respira.css. */
export const miniBar = (h) => 26 + (h - 34) * 0.82;
/**
 * Tu pulso, bloque a bloque (Nacho, 1 ene: «dentro del bloque; por fuera solo si nos salimos de la zona de ese bloque»). El
 * mínimo de la zona es el pie de la barra y el máximo, su borde de arriba: dentro de tu zona, la línea va dentro de la barra;
 * si te pasas asoma por encima y si te falta, por debajo, más cuanto más lejos. Cada bloque lleva su propia línea.
 * puntos: [[segundo, ppm | 0]] · blocks: tapeBlocks() · goalOf(i) → { min, max, open } | null (open: por abajo no hay
 * límite, como en carrera) · base: y del pie de las barras. → { in, over, under (trazos svg), end: { y, st } | null }
 */
export function blockPulse(points, blocks, goalOf, { base = 98, bar = miniBar, pad = 5, over = 1.3, under = 0.6, room = 9, top = 4 } = {}) {
  const out = { in: '', over: '', under: '', end: null }, f = (v) => Math.round(v * 10) / 10;
  const sm = points.map((p, i) => {      // la media de unos 20 s: que no tiemble en el borde
    if (!p[1]) return p;
    let a = 0, n = 0;
    for (let k = i - 2; k <= i + 2; k++) { const q = points[k]; if (q && q[1] && Math.abs(q[0] - p[0]) <= 15) { a += q[1]; n++; } }
    return [p[0], a / n];
  });
  let k = 0;
  for (const b of blocks) {
    while (k < sm.length && sm[k][0] < b.t0) k++;
    const g = goalOf(b.i), H = bar(b.h);
    let d = '', st = '', prev = null;
    const close = () => { if (st && d.includes('L')) out[st] += d; d = ''; st = ''; prev = null; };
    const state = (v) => (v > g.max ? 'over' : v < g.min && !g.open ? 'under' : 'in');
    const Y = (v, s) => (s === 'over' ? Math.max(top, base - H - 5 - (v - g.max) * over)
      : s === 'under' ? base + 4 + Math.min(room - 4, (g.min - v) * under)
        : base - pad - clamp((v - g.min) / (g.max - g.min), 0, 1) * (H - 2 * pad));
    for (; k < sm.length && sm[k][0] < b.t1; k++) {
      const [t, v] = sm[k];
      if (!v || !g || !(g.max > g.min)) { close(); if (k === sm.length - 1) out.end = null; continue; }
      if (prev && t - prev[0] > 45) close();
      const s = state(v), x = tapeX(blocks, t), y = Y(v, s);
      if (!prev) { d = `M${f(x)} ${f(y)}`; st = s; }
      else if (s === st) d += `L${f(x)} ${f(y)}`;
      else {      // cruza el límite: el trazo de dentro acaba en el borde y el de fuera sale de ahí
        const lim = s === 'over' || st === 'over' ? g.max : g.min, xc = f(prev[2] + (x - prev[2]) * clamp((lim - prev[1]) / (v - prev[1]), 0, 1)), yi = f(Y(lim, 'in'));
        d += `L${xc} ${yi}`; const from = st; out[from] += d;
        d = `M${xc} ${yi}L${f(x)} ${f(y)}`; st = s;
      }
      prev = [t, v, x]; out.end = { y: f(y), st: s };
    }
    close();
  }
  return out;
}

/**
 * Los tres datos de debajo: [[cifra, rótulo] × 3]. En una clase normal, lo que queda del tramo, tus pasos y los km; en una
 * AMRAP (amrap = getState().amrap), lo que queda de la parte en la que vas, la ronda y el tope; y al acabar el bloque
 * (result = { rounds, extraM, record }), lo que has hecho.
 */
export function respiraCells({ left, spm, km, amrap = null, result = null }) {
  if (amrap) {
    const work = amrap.phase === 'work', n = amrap.rounds;
    return [
      amrap.phaseLeftM != null ? [`${Math.max(0, Math.ceil(amrap.phaseLeftM - 1e-6))} m`, 'quedan'] : [clock(amrap.phaseLeftSec), 'quedan'],
      work ? [String(amrap.round), 'ronda'] : [String(n), n === 1 ? 'hecha' : 'hechas'],
      [clock(amrap.capLeft), 'tope'],
    ];
  }
  if (result) {
    const n = Math.max(0, Math.round(Number(result.rounds) || 0)), m = Math.max(0, Math.round(Number(result.extraM) || 0));
    return [[String(n), n === 1 ? 'ronda' : 'rondas'], result.record ? ['Récord', 'tu mejor marca'] : [String(spm), 'pasos/min'], m > 0 ? [`+${m} m`, 'de la siguiente'] : [km, 'km']];
  }
  return [[clock(left), 'quedan'], [String(spm), 'pasos/min'], [km, 'km']];
}

const cell = (k) => `<div class="rs-cell"><b data-k="${k}"></b><small data-k="${k}U"></small></div>`;
const TPL = `
  <div class="rs-top">
    <div class="rs-big rs-spd"><b data-k="speed"></b><small data-k="unit">km/h</small></div>
    <div class="rs-big rs-hr"><b data-k="hr"></b><small><svg data-k="heart" viewBox="0 0 24 22" aria-hidden="true"><path d="M12 21.4 2.6 12A6.2 6.2 0 0 1 11.3 3.2l.7.7.7-.7A6.2 6.2 0 0 1 21.4 12z"/></svg><span data-k="pill"></span></small></div>
    <div class="rs-rail" data-k="rail"><i></i><i></i><i></i><i></i><i></i><s data-k="goal"></s><s data-k="tail"></s><u data-k="mark"></u><b data-k="min"></b><b data-k="max"></b></div>
  </div>
  <div class="rs-say"><b data-k="word"></b><span data-k="pips"></span></div>
  <div class="rs-tip"><span data-k="tipT">Toca el círculo al soltar</span></div>
  <div class="rs-row">${cell('c0')}${cell('c1')}${cell('c2')}<div class="rs-next" data-k="nextBox"><i data-k="arrow"></i><b data-k="next"></b><small>km/h</small></div></div>
  <div class="rs-tape">
    <div class="rs-track" data-k="track"></div><div class="rs-veil"></div>
    <svg class="rs-pulse" aria-hidden="true">
      <defs><linearGradient id="rs-hr-a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FF3B5C" stop-opacity=".34"/><stop offset="1" stop-color="#FF3B5C" stop-opacity="0"/></linearGradient></defs>
      <g data-k="pg"><path data-k="area" fill="url(#rs-hr-a)"/><path data-k="lineS" class="rs-pulse__s"/><path data-k="line" class="rs-pulse__l"/><path data-k="over" class="rs-pulse__l is-hi"/><path data-k="under" class="rs-pulse__l is-lo"/></g>
    </svg>
    <u class="rs-line"></u><span class="rs-now" data-k="now" hidden></span>
  </div>
  <div class="rs-map"><div data-k="map"></div><u></u><b data-k="rest"></b></div>`;

/** En «Nave con Lucía» (mini): lo que queda del tramo y de la clase; en una AMRAP, lo que queda de la parte y la ronda. */
export function miniCells(m) {
  if (m.amrap || m.result) return respiraCells(m);
  return [[clock(m.left), 'quedan'], [clock(m.total - m.at), 'clase'], ['', '']];
}

/** mini = el marcador en limpio de «Nave con Lucía»: velocidad, pulso con su rango, lo que queda, la clase en bloques
 *  con tu pulso dentro de cada uno (blockPulse) y la guía de respirar en un círculo pequeño. Arriba ocupa el 24 % y abajo el 22 %: lo demás es para ella. */
// la guía de respirar, en pequeño (mini): un círculo que crece al coger aire y encoge al soltarlo, la palabra dentro y, en el borde, un
// trazo por pisada que se va encendiendo. Mismos colores que el anillo grande
const AIR = `<div class="rs-air"><svg viewBox="0 0 124 124" aria-hidden="true"><circle class="rs-air__d" data-k="airD" cx="62" cy="62" r="53"/><g data-k="airS"></g></svg><b data-k="airW"></b></div>`;
const arcs = (n, gap = 0.16) => Array.from({ length: n }, (_, i) => { const a0 = -Math.PI / 2 + (i / n) * 2 * Math.PI + gap / 2, a1 = -Math.PI / 2 + ((i + 1) / n) * 2 * Math.PI - gap / 2, p = (a) => `${(62 + 59 * Math.cos(a)).toFixed(1)} ${(62 + 59 * Math.sin(a)).toFixed(1)}`; return `<path d="M${p(a0)}A59 59 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${p(a1)}"/>`; }).join('');

export function mountRespira(root, { zoneColor = () => '#fff', onFrame = () => {}, mini = false } = {}) {
  const doc = root.ownerDocument, win = doc.defaultView;
  const wrap = doc.createElement('div');
  wrap.className = mini ? 'rs is-mini' : 'rs';
  wrap.setAttribute('aria-hidden', 'true');   // lo mismo está, con sus etiquetas, en el marcador de siempre
  wrap.innerHTML = `<div class="rs-in">${TPL}${mini ? AIR : ''}</div>`;
  root.append(wrap);
  const box = wrap.firstElementChild, el = {};
  for (const n of box.querySelectorAll('[data-k]')) el[n.dataset.k] = n;
  const railEls = [...el.rail.querySelectorAll('i')], last = {}, tape = mountTape(el.track, el.map);
  const text = (k, v) => { v = v == null ? '' : String(v); if (last[k] !== v) { last[k] = v; el[k].textContent = v; } };
  const css = (k, v) => { if (last[k] !== v) { last[k] = v; box.style.setProperty(k, v); } };
  const cls = (n, k, name, on) => { on = !!on; if (last[k] !== on) { last[k] = on; n.classList.toggle(name, on); } };
  const attr = (n, k, name, v) => { if (last[k] !== v) { last[k] = v; n.setAttribute(name, v); } };
  const goals = [];      // el rango de pulso de cada bloque, tal como era mientras lo corrías
  const pulse = [];      // [segundo de clase, ppm | 0 sin señal], desde que empieza la clase aunque la ayuda esté cerrada
  let m = null, raf = 0, on = false, beat = 0, lastNow = 0, size = '', ring = null, tipLeft = 0, tipSeg = -1, taps = [], learn = 0, learnLeft = 0, doneLeft = 0, disp = null, nowX = 110, W0 = 440, tapeH = 118;

  /** Se diseña a 440 × 956 (956 × 440 en horizontal) y se escala entero. Le dice a la escena dónde cae el anillo. */
  function layout(force = false) {
    const w = root.clientWidth || win.innerWidth, h = root.clientHeight || win.innerHeight, key = `${w}x${h}`;
    if (size === key && !force) return;
    size = key;
    const land = w > h, W = land ? 956 : 440, H = land ? 440 : 956, k = Math.min(w / W, h / H), x0 = (w - W * k) / 2, y0 = (h - H * k) / 2;
    box.classList.toggle('is-land', land);
    box.style.transform = `translate(${x0.toFixed(2)}px, ${y0.toFixed(2)}px) scale(${k.toFixed(4)})`;
    const [cx, cy, r] = mini ? (land ? [832, 376, 70] : [88, 324, 74]) : land ? [478, 168, 140] : [220, 432, 166];
    nowX = mini ? (land ? 64 : 104) : land ? 250 : 110; W0 = mini ? (land ? 256 : 388) : W; tapeH = mini ? (land ? 106 : 112) : land ? 92 : 118; css('--nx', `${nowX}px`);
    // los botones (cerrar, − y +) son de la pantalla, no de este lienzo: aquí se les dice dónde
    const at = mini ? (land ? { x: [626, 278], m: [96, 218], p: [178, 218] } : { x: [46, 546], m: [60, 698], p: [380, 698] }) : land ? { x: [626, 278], m: [96, 268], p: [174, 268] } : { x: [46, 546], m: [59, 634], p: [381, 634] };
    for (const n in at) { root.style.setProperty(`--rs-${n}x`, `${(x0 + at[n][0] * k).toFixed(1)}px`); root.style.setProperty(`--rs-${n}y`, `${(y0 + at[n][1] * k).toFixed(1)}px`); }
    root.style.setProperty('--rs-k', k.toFixed(4));
    ring = { x: x0 + cx * k, y: y0 + cy * k, r: r * k };
    if (m) m.dirty = m.pulseDirty = true;      // las cifras del rango se colocan según el ancho
    onFrame({ cx: (x0 + cx * k) / w, cy: (y0 + cy * k) / h, r: r * k / h });
  }

  /** La cinta: los bloques se deslizan bajo la raya de «ahora», fotograma a fotograma, y tu pulso va encima de lo corrido. */
  function paintTape(dt) {
    const go = m.running ? Math.min(1.2, (performance.now() - m.rx) / 1000) : 0, to = Math.min(m.total, m.at + go);
    disp = disp == null || Math.abs(to - disp) > 90 ? to : disp + (to - disp) * (1 - Math.exp(-dt * 7));
    // en la nave, la raya sale del borde y avanza hasta su sitio; a partir de ahí se mueve la clase (sin hueco vacío al empezar)
    const nx = mini ? Math.min(nowX, tape.x(disp)) : nowX, x = tape.frame(disp, m.index, nx, W0);
    if (mini) { css('--nx', `${nx.toFixed(1)}px`); cls(box, 'slid', 'is-slid', x < -1); }
    css('--done', `${(clamp(disp / Math.max(1, m.total), 0, 1) * 100).toFixed(2)}%`);
    if (mini && m.pulseDirty) {
      m.pulseDirty = false;
      const q = pulse.length && m.hr && disp > pulse[pulse.length - 1][0] ? pulse.concat([[disp, m.hr]]) : pulse;
      const p = blockPulse(q, tape.blocks(), goalOf, { base: tapeH - MINI_UNDER });
      el.line.setAttribute('d', p.in); el.over.setAttribute('d', p.over); el.under.setAttribute('d', p.under); el.lineS.setAttribute('d', p.in + p.over + p.under);
      el.now.hidden = !p.end || !m.hr; if (p.end) { el.now.style.top = `${p.end.y}px`; attr(el.now, 'nowSt', 'data-st', p.end.st); }
    }
    if (!mini) text('rest', clock(m.total - m.at));
    if (!mini && m.pulseDirty) {
      m.pulseDirty = false;
      const q = pulse.length && m.hr ? pulse.concat([[m.at + 4, m.hr]]) : pulse;      // la línea llega hasta la raya aunque la lectura tenga unos segundos
      const p = pulsePath(q, m.total, { X: tape.x, H: tapeH, top: 12, bottom: tapeH - 6 });
      for (const k of ['area', 'lineS', 'line']) el[k].setAttribute('d', p ? (k === 'area' ? p.area : p.line) : '');
      const y = p && /([\d.]+)$/.exec(p.line); el.now.hidden = !y || !m.hr; if (y) el.now.style.top = `${y[1]}px`;
    }
    if (last.px !== x) { last.px = x; el.pg.setAttribute('transform', `translate(${x.toFixed(1)} 0)`); }
  }

  /** El rango de un bloque: el que tenía al correrlo; si no se vio (clase retomada), el que le toca ahora. */
  const goalOf = (i) => goals[i] || (m.goalOf ? m.goalOf(i) : null);

  function paint() {
    const mute = !m.hr, z = m.zones[Math.max(0, m.zone - 1)], pill = respiraPill(mute ? 'none' : m.st, m.race);
    text('speed', coma(m.speed));
    text('unit', m.incline > 0 ? `km/h · ${coma(m.incline, m.incline % 1 ? 1 : 0)} %` : 'km/h');
    text('hr', mute ? '–' : m.hr);
    // dentro, tu zona; fuera, cuánto te pasas o te falta (en carrera no hay rango que cumplir: manda la meta)
    const r = pulseRange(m.hr, m.target, m.zones), d = m.race ? 0 : r.diff;
    text('pill', mute ? pill.text : d ? `${pill.text} · ${d > 0 ? '+' : '−'}${Math.abs(d)}` : `Z${m.zone} · ${pill.text}`);
    cls(box, 'ranged', 'is-ranged', r.a != null);
    cls(box, 'over', 'is-over', d > 0);
    cls(box, 'under', 'is-under', d < 0);
    if (r.a != null) {
      const [x0, x1] = rangeLabels(r.a, r.b, box.classList.contains('is-land') ? 226 : 388), p = (v) => `${v.toFixed(1)}%`, x = (v) => `${v.toFixed(1)}px`;
      css('--a', p(r.a)); css('--ab', p(r.b - r.a)); css('--t', p(r.t0)); css('--tw', p(d ? r.t1 - r.t0 : 0)); css('--x0', x(x0)); css('--x1', x(x1));
      text('min', m.race ? '' : m.target.min); text('max', m.target.max);
    }
    attr(box, 'st', 'data-st', pill.cls);
    css('--z', mute ? 'rgba(255,255,255,.45)' : z.color);
    cls(box, 'mute', 'is-mute', mute);
    if (!mute) css('--mark', `${r.mark.toFixed(1)}%`);
    railEls.forEach((n, i) => {
      if (last[`zc${i}`] !== m.zones[i].color) { last[`zc${i}`] = m.zones[i].color; n.style.setProperty('--k', m.zones[i].color); }
      cls(n, `zy${i}`, 'is-you', !mute && i + 1 === m.zone);
    });
    (mini ? miniCells(m) : respiraCells(m)).forEach(([v, u], i) => { text(`c${i}`, v); text(`c${i}U`, u); });
    const soon = !!m.next && m.left <= SOON_SEC && m.running && !m.result;
    cls(box, 'soon', 'is-soon', soon);
    if (m.next) { text('next', coma(m.next.speed)); css('--nc', m.next.color); attr(el.arrow, 'dir', 'data-up', m.next.speed >= m.speed ? '1' : '0'); }
    if (tape.set(m.list || m.segs, zoneColor)) m.pulseDirty = true;
    tape.live(m.amrap, m.index);
  }

  function frame(now) {
    raf = on ? win.requestAnimationFrame(frame) : 0;
    if (!on || !m) { lastNow = 0; return; }
    const dt = lastNow ? clamp((now - lastNow) / 1000, 0, 0.25) : 0;
    lastNow = now;
    layout();
    if (mini) airUi(); else breathUi(dt);
    if (m.hr) { beat = (beat + dt * m.hr / 60) % 1; el.heart.style.transform = `scale(${(1 + 0.14 * Math.exp(-beat * 6)).toFixed(3)})`; }
    if (m.dirty) { m.dirty = false; paint(); }
    if (!mini) tip(dt);
    paintTape(dt);
  }

  /** Lo mismo que el anillo grande, en el círculo pequeño. */
  function airUi() {
    const b = breathBeat.live, go = m.running && !!b && b.w > 0.3;
    cls(box, 'air', 'is-air', go);
    if (!go) return;
    const cue = (1 - b.f) * b.of * (b.per || 2) / (b.n || 6) < CUE, inh = cue ? !b.inh : b.inh, n = cue ? b.n - b.of : b.of, on1 = cue ? 0 : b.step + 1;
    text('airW', inh ? 'Coge' : 'Suelta');
    attr(box, 'phase', 'data-phase', inh ? 'in' : 'out');
    if (last.airN !== n) { last.airN = n; last.airOn = -1; el.airS.innerHTML = arcs(n); }
    if (last.airOn !== on1) { last.airOn = on1; [...el.airS.children].forEach((p, i) => p.classList.toggle('on', i < on1)); }
    const k = (0.56 + 0.44 * clamp(b.lung, 0, 1)).toFixed(3); if (last.airK !== k) { last.airK = k; el.airD.setAttribute('transform', `translate(62 62) scale(${k}) translate(-62 -62)`); }
  }

  /** Lo de la respiración: qué toca y un punto por pisada. */
  function breathUi(dt) {
    const b = breathBeat.live, go = m.running && b && b.w > 0.3;
    learnTick(dt);
    const mine = learn === 1 && m.running, cue = go && (1 - b.f) * b.of * (b.per || 2) / (b.n || 6) < CUE, inh = go && (cue ? !b.inh : b.inh);
    text('word', mine ? 'A tu aire' : go ? (inh ? 'Coge aire' : 'Suelta') : m.running ? '' : 'En pausa');
    attr(box, 'phase', 'data-phase', mine ? 'mine' : go ? (inh ? 'in' : 'out') : 'off');
    // un punto por pisada, como los cortes del anillo; midiendo tu ritmo, uno por toque
    const n = mine ? BREATH_TAPS : go ? (cue ? b.n - b.of : b.of) : 0, on1 = mine ? taps.length : go && !cue ? b.step + 1 : 0, pk = `${n}:${on1}`;
    if (last.pips !== pk) { last.pips = pk; el.pips.innerHTML = Array.from({ length: n }, (_, i) => `<i${i < on1 ? ' class="on"' : ''}></i>`).join(''); }
  }

  /**
   * Medir tu ritmo (learn: 0 no · 1 midiendo · 2 hecho o desistido). Lo pide el reproductor (m.learn: suave, corriendo y sin
   * medir todavía) y mientras dura el anillo está callado: si guiara, mediría su ritmo y no el tuyo. Si no tocas, no insiste.
   */
  function learnTick(dt) {
    if (!learn && m.learn && m.running && !root.classList.contains('is-cd')) { learn = 1; learnLeft = LEARN_SEC; taps = []; }
    if (learn === 1 && m.running) {
      learnLeft -= dt;
      if (learnLeft <= 0 || !m.easy || m.amrap) { learn = 2; taps = []; tipLeft = TIP_AGAIN_SEC; }
    }
    if (doneLeft > 0 && m.running) doneLeft -= dt;
  }

  /** «Toca el círculo al soltar», en el sitio de los datos. Solo cuenta corriendo (ni en la cuenta atrás ni en pausa), y cede
   *  ante lo urgente: la velocidad que viene y lo de una AMRAP. Se va al tocar y ya no vuelve. */
  function tip(dt) {
    if (tipLeft >= 0 && m.index !== tipSeg) { if (tipSeg >= 0) tipLeft = Math.max(tipLeft, TIP_AGAIN_SEC); tipSeg = m.index; }
    const ask = learn === 1 || doneLeft > 0, v = (ask || tipLeft > 0) && m.running && !m.amrap && !m.result && !last.soon && (ask || last.phase !== 'off') && !root.classList.contains('is-cd');
    if (v && !ask) tipLeft = Math.max(0, tipLeft - dt);
    if (v) text('tipT', learn === 1 ? learnText(taps.length) : doneLeft > 0 ? `Tu ritmo: ${m.rate} al minuto` : 'Toca el círculo al soltar');
    cls(box, 'ask', 'is-ask', learn === 1);
    cls(box, 'tip', 'is-tip', v);
  }

  return {
    el: wrap, layout,
    /** ¿El toque (px de la ventana) cae dentro del círculo? */
    hit(x, y) { const b = root.getBoundingClientRect(); return on && !!ring && Math.hypot(x - b.left - ring.x, y - b.top - ring.y) <= ring.r * 1.06; },
    /** ¿Está midiendo tu ritmo? (el anillo, callado) */
    learning: () => on && learn === 1,
    /**
     * Has tocado al soltar el aire (seg = segundo, de cualquier reloj): fuera el recordatorio y un pulso del nombre, para que se
     * note que te ha hecho caso. → segundos entre tus respiraciones si con este van cuatro a la par; si no, null.
     */
    tap(seg) {
      const r = breathTap(taps, seg); taps = r.taps; tipLeft = -1;
      if (learn === 1 && !r.per) learnLeft = Math.max(learnLeft, LEARN_GAP);
      if (r.per) { learn = 2; doneLeft = DONE_SEC; taps = []; }
      if (learn !== 1 && !(doneLeft > 0)) cls(box, 'tip', 'is-tip', false);
      try { (mini ? el.airW : el.word).animate([{ transform: 'scale(1.16)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'cubic-bezier(.2, .8, .2, 1)' }); } catch { /* sin animación */ }
      return r.per;
    },
    /** El pulso de antes (clase retomada): la línea no empieza de cero. list: [[segundo de clase, ppm]] */
    seed(list) { if (Array.isArray(list) && list.length) pulse.splice(0, pulse.length, ...list.map((q) => [Number(q[0]) || 0, Number(q[1]) || 0])); },
    /** datos: { list (tramos para la gráfica), segs: [{ sec, speed, zone }], total, index, at, left, running, speed, spm, hr, st,
     *  zone, target ({ min, max } | null), goal (el rango del bloque en curso para su gráfica) y goalOf(i) (el de cualquiera), zones, race, km, amrap (getState().amrap) | null, result ({ rounds, extraM, record }) | null,
     *  next: { speed, color } | null, incline (%), learn (falta medir tu ritmo), easy (esfuerzo suave), rate (respiraciones/min que marca) }. En una AMRAP, left y next son los de la parte en curso (trabajo o recupera) */
    update(d) {
      while (pulse.length && pulse[pulse.length - 1][0] > d.at) pulse.pop();      // si la clase vuelve atrás (⏮), la línea también
      const q = pulse[pulse.length - 1];
      if (!q || d.at - q[0] >= 5 || !q[1] !== !d.hr) pulse.push([d.at, d.hr || 0]);      // sin señal se corta, no se inventa
      if (d.goal) goals[d.index] = d.goal;
      m = d; m.dirty = m.pulseDirty = true; m.rx = performance.now();
    },
    show(v) {
      on = !!v; disp = null;
      tipLeft = TIP_SEC; tipSeg = -1; taps = []; doneLeft = 0; if (learn === 1) learn = 0; cls(box, 'tip', 'is-tip', false);
      if (on) { layout(true); if (m) m.dirty = true; if (!raf) raf = win.requestAnimationFrame(frame); }
    },
    destroy() { on = false; if (raf) win.cancelAnimationFrame(raf); raf = 0; m = null; wrap.remove(); },
  };
}
