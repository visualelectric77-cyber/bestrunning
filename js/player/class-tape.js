// RITMUP · la clase como una cinta que avanza: la raya de «ahora» está quieta y los bloques pasan por ella, así que en una
// clase de 20 minutos o de 60 se leen igual de grandes. Cada bloque lleva su velocidad encima y lo que dura dentro.
// Nacho, 20 dic 2026: «es muy pequeña cuando la clase es larga, debería irse desplazando y siempre poder ver los próximos
// bloques con las velocidades». El ancho no es proporcional al tiempo: uno corto cabe con su cifra y uno largo no tapa lo
// que viene (dentro de cada bloque, el avance sí es exacto). Debajo, la clase entera en una raya, para saber por dónde vas.
//   tapeBlocks(tramos) · tapeX(bloques, seg) → puro (tools/test-respira.mjs)
//   mountTape(caja) → { set(tramos, colorDeZona), live(amrap, índice), frame(segundo, índice, ancho), x(seg), blocks() }

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v) => (Number(v) || 0).toFixed(1).replace('.', ',');
const clock = (s) => { const n = Math.max(0, Math.round(Number(s) || 0)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
export const TAPE = { min: 70, max: 160, amrap: 158, gap: 4, h: 84, low: 34 };   // px del lienzo de 440

/** Los tramos → [{ i, t0, t1, x, w, h, label, time, incline, zone }], uno detrás de otro desde x = 0. */
export function tapeBlocks(list) {
  const segs = (Array.isArray(list) ? list : []).map((s, i) => ({ s, i })).filter(({ s }) => s && Number(s.sec) > 0);
  const top = (s) => (s.amrap ? Number(s.amrap.workSpeed) : 0) || Number(s.speed) || 0;
  const v = segs.map(({ s }) => top(s)).filter((x) => x > 0), hi = Math.max(1, ...v), lo = (v.length ? Math.min(...v) : 0) * 0.8;
  let t = 0, x = 0;
  return segs.map(({ s, i }) => {
    const sec = Number(s.sec), w = s.amrap ? TAPE.amrap : clamp(40 + 5.2 * Math.sqrt(sec), TAPE.min, TAPE.max);
    const b = {
      i, t0: t, t1: t + sec, x, w, h: Math.round(TAPE.low + (TAPE.h - TAPE.low) * clamp((top(s) - lo) / Math.max(0.1, hi - lo), 0, 1)),
      label: s.amrap && Number(s.amrap.restSpeed) > 0 ? `${num(top(s))} / ${num(s.amrap.restSpeed)}` : num(top(s)),
      time: clock(sec), incline: Number(s.incline) > 0 ? `${String(Math.round(s.incline * 10) / 10).replace('.', ',')} %` : '', zone: s.zone,
    };
    t += sec; x += w;
    return b;
  });
}

/** Dónde cae un segundo de la clase en la cinta (px). Exacto dentro de cada bloque; antes del primero y tras el último, el borde. */
export function tapeX(blocks, sec) {
  if (!blocks.length) return 0;
  const b = blocks.find((q) => sec < q.t1) || blocks[blocks.length - 1];
  return b.x + b.w * clamp((sec - b.t0) / (b.t1 - b.t0), 0, 1);
}

const esc = (s) => String(s).replace(/[<>&"]/g, '');
export function mountTape(track, map) {
  let blocks = [], nodes = [], key = '', shape = '', color = () => '#fff', now = -1, shift = null, seen = '', slid = '';
  function set(list, zoneColor) {
    color = zoneColor;
    const k = list.map((s) => `${s.sec}:${s.speed}:${s.zone}:${s.incline || 0}:${s.amrap ? `${s.amrap.workSpeed}/${s.amrap.restSpeed}` : ''}`).join();
    if (k === key) return false;
    key = k; blocks = tapeBlocks(list);
    const sh = blocks.map((b) => `${b.t1}:${b.w}`).join();
    if (sh !== shape) {      // clase nueva (o tramos distintos); si solo cambian las velocidades, las barras suben y bajan
      shape = sh; now = -1; seen = '';
      track.innerHTML = blocks.map((b) => `<div class="rs-blk" style="left:${b.x.toFixed(1)}px;width:${(b.w - TAPE.gap).toFixed(1)}px"><b></b><i><em></em><small>${esc(b.time)}</small></i></div>`).join('')
        + `<span class="rs-fin" style="left:${(blocks.length ? blocks[blocks.length - 1].x + blocks[blocks.length - 1].w : 0) + 8}px">Fin</span>`;
      nodes = [...track.querySelectorAll('.rs-blk')].map((el) => ({ el, b: el.firstChild, i: el.children[1], em: el.querySelector('em') }));
      const total = blocks.length ? blocks[blocks.length - 1].t1 : 1;
      map.innerHTML = blocks.map((b) => `<i style="width:${((b.t1 - b.t0) / total * 100).toFixed(3)}%;background:${color(b.zone)}"></i>`).join('');
    }
    blocks.forEach((b, n) => {
      const d = nodes[n]; if (!d) return;
      d.b.textContent = b.label; d.em.textContent = b.incline; d.em.hidden = !b.incline || b.h < 62;
      d.el.style.setProperty('--h', `${b.h}px`); d.el.style.setProperty('--c', color(b.zone));
      if (map.children[n]) map.children[n].style.background = color(b.zone);
    });
    return true;
  }
  return {
    set,
    /** En una AMRAP la velocidad la va moviendo tu pulso: la cifra de su bloque es la de ahora, no la del plan. */
    live(am, index) {
      const n = blocks.findIndex((b) => b.i === index); if (!am || n < 0) return;
      const w = am.phase === 'work' ? am.speed : am.nextSpeed, r = am.phase === 'work' ? am.nextSpeed : am.speed, t = r > 0 && r !== w ? `${num(w)} / ${num(r)}` : num(w);
      if (nodes[n].b.textContent !== t) nodes[n].b.textContent = t;
    },
    /** Coloca la cinta: `sec` cae en la raya (nowX) y solo se pintan los bloques que se ven. */
    frame(sec, index, nowX, W) {
      const x = nowX - tapeX(blocks, sec), q = Math.round(x * 4) / 4;
      if (q !== shift) { shift = q; track.style.transform = `translate3d(${q}px, 0, 0)`; }
      const vis = blocks.map((b) => (b.x + x < W + 40 && b.x + b.w + x > -40 ? 1 : 0)).join('');
      if (vis !== seen) { seen = vis; nodes.forEach((d, n) => { d.el.hidden = vis[n] !== '1'; }); }
      const n = blocks.findIndex((b) => b.i === index), c = blocks[n];
      if (c) {      // la cifra del bloque en curso se queda en lo que falta de él: la raya nunca la pisa; si ya no cabe, se va
        const w = c.w - TAPE.gap, rem = clamp(c.x + x + w - nowX, 0, w), el = nodes[n].el, sx = `${((w - rem) / 2).toFixed(1)}px`;
        if (sx !== slid) { slid = sx; el.style.setProperty('--sx', sx); el.style.setProperty('--go', `${(w - rem).toFixed(1)}px`); }
        el.classList.toggle('no-v', rem < (c.label.length > 6 ? 142 : 64)); el.classList.toggle('no-t', rem < (c.time.length > 4 ? 72 : 58));
      }
      if (n !== now) { now = n; slid = ''; nodes.forEach((d, k) => { d.el.classList.toggle('is-now', k === n); d.el.classList.toggle('is-past', k < n); }); }
      return x;
    },
    x: (sec) => tapeX(blocks, sec),
    blocks: () => blocks,
  };
}
