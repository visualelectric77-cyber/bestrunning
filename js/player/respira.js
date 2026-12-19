// RITMUP · pantalla de respiración («El círculo»): para controlar tres cosas corriendo, zonas de pulso, respiración y
// técnica. Lucía corre de frente, como un espejo, a tu cadencia, dentro de un anillo que hace de pulmón: se llena al
// coger aire y se vacía al soltarlo, al ritmo de js/training/breath.js. El reloj no mide la respiración: esto guía.
// Se mira a más de medio metro y sin tiempo de leer: pocos datos y enormes; lo que pide la app lo dice la voz.
// Es muda (la música manda) y no usa WebGL. Estilos en css/respira.css; laboratorio en tools/respira-lab/.
//   respiraSlots(datos, t, horizontal) → los dos huecos que van por turnos (puro; se prueba en tools/test-respira.mjs)
//   createSteps() → { tick(dt, spm, patrón) }: pasos y respiración continuos aunque cambien la cadencia o el tramo (puro)
//   mountRespira(raíz, { visible }) → { update(datos), destroy() }: crea el DOM y anima solo mientras se ve

const SPRITE = './assets/respira/lucia.webp';
const COLS = 6, FRAMES = 24;         // 24 fotogramas = dos pasos
const FRAME0 = 22;                   // fotograma en el que pisa al empezar un paso
export const SOON_SEC = 12;          // desde aquí, uno de los huecos enseña la velocidad que viene
const FRESH_SEC = 6;                 // tras cambiar la cuesta, se ve la nueva este rato

const coma = (v, d = 1) => (Number(v) || 0).toFixed(d).replace('.', ',');
const clock = (sec) => { const s = Math.max(0, Math.ceil((Number(sec) || 0) - 1e-6)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const pct = (v) => `${coma(v).replace(',0', '')} %`;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (u) => u * u * (3 - 2 * u);
const mix = (a, b, k) => { const n = (h, i) => parseInt(h.slice(i, i + 2), 16); return [1, 3, 5].map((i) => Math.round(n(a, i) + (n(b, i) - n(a, i)) * k)).join(','); };

/**
 * Los dos huecos por turnos: [{ v, u, hot? }, { v, u, hot? }]. Cada 8 s en vertical (de dos en dos) y 5 s en horizontal
 * (solo cabe el primero). Lo que hay que tocar en la cinta manda sobre el turno: antes de cambiar de tramo, la velocidad
 * que viene (y la cuesta si cambia); recién cambiada la cuesta, la nueva.
 */
export function respiraSlots(m, t = 0, land = false) {
  const every = land ? 5 : 8;
  const n = Math.floor(Math.max(0, t) / every) * (land ? 1 : 2);
  const all = [
    { v: m.km, u: 'km' }, { v: m.pace, u: 'min/km' }, { v: m.kcal, u: 'kcal' },
    ...(m.incline == null ? [] : [{ v: pct(m.incline), u: 'cuesta' }]),   // (solo si la cinta tiene inclinación)
  ];
  const a = all[n % all.length], b = all[(n + 1) % all.length];
  const nx = m.next;
  if (nx && m.left <= SOON_SEC) {
    const sp = { v: coma(nx.speed), u: 'luego', hot: true };
    const inc = m.incline != null && (Number(nx.incline) || 0) !== (Number(m.incline) || 0) ? { v: pct(nx.incline), u: 'cuesta', hot: true } : null;
    if (land) return [inc && Math.floor(Math.max(0, m.left) / 3) % 2 ? inc : sp, b];
    return [sp, inc || { v: m.pace, u: 'min/km' }];
  }
  if (m.incline != null && m.prevIncline != null && m.elapsed < FRESH_SEC && Number(m.prevIncline) !== (Number(m.incline) || 0)) {
    return [{ v: pct(m.incline), u: 'cuesta', hot: true }, { v: m.km, u: 'km' }];
  }
  return [a, b];
}

/** Etiqueta del pulso a partir del estado que ya calcula el reproductor (data-st del pulso grande). */
export function respiraPill(st, race = false) {
  if (st === 'in') return { text: race ? 'Bien' : 'En zona', cls: 'in' };
  if (st === 'high') return { text: 'Alto', cls: 'high' };
  if (st === 'low') return { text: race ? 'Margen' : 'Bajo', cls: 'low' };
  if (st === 'rising') return { text: 'Subiendo', cls: 'move' };
  if (st === 'falling') return { text: 'Bajando', cls: 'move' };
  return { text: 'Sin señal', cls: 'none' };
}

/**
 * Pasos y respiración, sumando a cada fotograma: si la cadencia del reloj baila, el círculo no salta; y si cambia el
 * tramo, el patrón nuevo entra al acabar la respiración en curso.
 */
export function createSteps() {
  let gait = 0, at = 0, p = null, rate = 0;
  return {
    tick(dt, spm, next) {
      if (!p) p = next;
      rate = rate ? rate + (spm - rate) * Math.min(1, dt * 1.5) : spm;
      const d = dt * rate / 60;
      gait = (gait + d) % 2;
      at += d;
      const n = p.in + p.out;
      if (at >= n) { at = (at - n) % (next.in + next.out); p = next; }
      const inh = at < p.in;
      const of = inh ? p.in : p.out;
      const f = (inh ? at : at - p.in) / of;
      return { gait, pattern: p, inh, of, f, lung: inh ? f : 1 - f, step: at % 1 };
    },
  };
}

const cell = (k, unit = '') => `<div data-k="${k}Box"><b data-k="${k}"></b><small data-k="${k}U">${unit}</small></div>`;
const TPL = `
  <canvas class="rs-ring" data-k="ring"></canvas>
  <div class="rs-hr">
    <div class="rs-hr__row"><b class="rs-hr__n" data-k="hr"></b><svg class="rs-heart" data-k="heart" viewBox="0 0 24 22"><path d="M12 21.4 2.6 12A6.2 6.2 0 0 1 11.3 3.2l.7.7.7-.7A6.2 6.2 0 0 1 21.4 12z"/></svg><div class="rs-hr__z"><b data-k="zone"></b><em data-k="pill"></em></div></div>
    <div class="rs-bar" data-k="bar"><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><u data-k="mark"></u></div>
  </div>
  <div class="rs-top">${cell('speed', 'km/h')}${cell('spm', 'pasos')}</div>
  <div class="rs-word"><b data-k="word"></b></div>
  <div class="rs-tot">${cell('left', 'quedan')}${cell('a')}${cell('b')}</div>
  <canvas class="rs-graph" data-k="graph"></canvas>`;

export function mountRespira(root, { before = null, visible = () => true } = {}) {
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const box = doc.createElement('div');
  box.className = 'rs';
  box.hidden = true;
  box.setAttribute('aria-hidden', 'true');   // lo mismo está, con sus etiquetas, en el marcador de siempre
  box.innerHTML = TPL;
  root.insertBefore(box, before);
  const el = {};
  for (const n of box.querySelectorAll('[data-k]')) el[n.dataset.k] = n;
  const zoneEls = [...el.bar.querySelectorAll('i')];
  const last = {};
  const text = (k, v) => { v = v == null ? '' : String(v); if (last[k] !== v) { last[k] = v; el[k].textContent = v; } };
  const css = (k, v) => { if (last[k] !== v) { last[k] = v; box.style.setProperty(k, v); } };
  const cls = (n, k, name, on) => { on = !!on; if (last[k] !== on) { last[k] = on; n.classList.toggle(name, on); } };
  const img = new win.Image();
  img.decoding = 'async';
  img.src = SPRITE;

  const steps = createSteps();
  const pulse = [];      // [segundo de clase, ppm | 0 sin señal]: la línea de la gráfica
  let m = null, raf = 0, t = 0, beat = 0, lastNow = 0, graphKey = '', land = false, k = 1, size = '';

  /** Se diseña a 440 × 956 (956 × 440 en horizontal) y se escala entero: mismas proporciones en cualquier iPhone. */
  function fit() {
    const w = root.clientWidth || win.innerWidth, h = root.clientHeight || win.innerHeight;
    const key = `${w}x${h}`;
    if (size === key) return;
    size = key;
    land = w > h;
    const W = land ? 956 : 440, H = land ? 440 : 956;
    k = Math.min(w / W, h / H);
    box.classList.toggle('is-land', land);
    box.style.transform = `translate(${((w - W * k) / 2).toFixed(2)}px, ${((h - H * k) / 2).toFixed(2)}px) scale(${k.toFixed(4)})`;
    graphKey = '';
  }
  /** Lienzo con la resolución justa (la del anillo se limita: se repinta a cada fotograma). */
  function canvas(cv, max) {
    const r = clamp((win.devicePixelRatio || 1) * k, 1, max), w = cv.clientWidth, h = cv.clientHeight;
    const W = Math.round(w * r), H = Math.round(h * r);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const x = cv.getContext('2d');
    x.setTransform(r, 0, 0, r, 0, 0);
    x.clearRect(0, 0, w, h);
    return { x, w, h, r };
  }

  function ring(c) {
    const { x, w, h, r } = canvas(el.ring, 2.5);
    const cx = w / 2, cy = h / 2, ez = smooth(c.lung), gr = 32, R0 = land ? 160 : 130, R = R0 + 14 * ez, Ri = R - gr / 2;
    const hot = c.inh ? 0 : smooth(Math.min(1, c.f / 0.12));     // 0 hielo (coger) · 1 brasa (soltar)
    // dentro: el aire llena el círculo de abajo arriba, a la misma altura que el anillo
    x.save();
    x.beginPath(); x.arc(cx, cy, Ri, 0, 7); x.clip();
    if (ez > 0.01) {
      const top = cy + Ri * Math.cos(Math.PI * ez) - 26, rgb = mix('#96D7FF', '#FF5A1F', hot);
      const g = x.createLinearGradient(0, top, 0, cy + Ri);
      g.addColorStop(0, `rgba(${rgb},0)`);
      g.addColorStop(Math.min(0.9, 40 / Math.max(45, cy + Ri - top)), `rgba(${rgb},.17)`);
      g.addColorStop(1, `rgba(${rgb},.36)`);
      x.fillStyle = g;
      x.fillRect(cx - Ri, top, 2 * Ri, cy + Ri - top);
    }
    // suelo: una luz bajo sus pies que se enciende con cada pisada
    const H = R0 * 1.9;
    x.save();
    x.translate(cx, cy + H * 0.452); x.scale(1, 0.17);
    const s = x.createRadialGradient(0, 0, 0, 0, 0, 84);
    s.addColorStop(0, `rgba(255,255,255,${(0.2 + 0.4 * Math.exp(-c.step * 3.2)).toFixed(3)})`);
    s.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = s; x.fillRect(-84, -84, 168, 168);
    x.restore();
    // Lucía, a tu cadencia
    if (img.complete && img.naturalWidth) {
      const fw = img.naturalWidth / COLS, fh = img.naturalHeight / (FRAMES / COLS), W = fw * H / fh;
      const i = (Math.floor(c.gait / 2 * FRAMES) + FRAME0) % FRAMES;
      x.drawImage(img, (i % COLS) * fw, Math.floor(i / COLS) * fh, fw, fh, cx - W / 2, cy - H / 2 + H * 0.032, W, H);
    }
    x.restore();
    // anillo: la pista apagada y, encima, lo lleno que estás (sube por los dos lados a la vez)
    x.lineWidth = gr;
    x.strokeStyle = `rgb(${mix('#1B2930', '#381407', hot)})`;
    x.beginPath(); x.arc(cx, cy, R, 0, 2 * Math.PI); x.stroke();
    const a = Math.PI * ez;
    if (a > 0.004) {
      const g = x.createLinearGradient(0, cy + R, 0, cy - R);
      g.addColorStop(0, `rgb(${mix('#8CCBEE', '#D93A08', hot)})`);
      g.addColorStop(1, `rgb(${mix('#F2FBFF', '#FF7A3D', hot)})`);
      x.lineCap = ez > 0.995 ? 'round' : 'butt';
      x.strokeStyle = g;
      x.shadowColor = `rgb(${mix('#D9F2FF', '#FF5A1F', hot)})`;
      x.shadowBlur = (4 + 9 * ez) * r;
      x.beginPath(); x.arc(cx, cy, R, Math.PI / 2 - a, Math.PI / 2 + a); x.stroke();
      x.shadowBlur = 0;
    }
    // una muesca por paso: de muesca a muesca, una pisada
    x.lineCap = 'butt'; x.strokeStyle = '#000'; x.lineWidth = 6;
    for (let q = 1; q < c.of; q++) {
      for (const side of [-1, 1]) {
        const b = Math.PI / 2 + side * Math.PI * smooth(q / c.of), r0 = R - gr / 2 - 1, r1 = R + gr / 2 + 1;
        x.beginPath(); x.moveTo(cx + Math.cos(b) * r0, cy + Math.sin(b) * r0); x.lineTo(cx + Math.cos(b) * r1, cy + Math.sin(b) * r1); x.stroke();
      }
    }
  }

  /** Tu pulso sobre la carrera: la línea, del color de la zona por la que ibas; detrás, en gris, los tramos. */
  function graph() {
    const { x, w, h } = canvas(el.graph, 3);
    const total = Math.max(1, m.total), zones = m.zones, top = zones[4].max, low = zones[0].min - 12;
    const vmax = Math.max(8, ...m.segs.map((g) => g.speed));
    const X = (s) => 2 + (w - 4) * clamp(s / total, 0, 1);
    const Y = (v) => h - h * 0.5 * v / vmax;
    const YH = (b) => h - 5 - (h - 18) * clamp((b - low) / Math.max(1, top - low), 0, 1);
    x.fillStyle = '#fff';
    m.segs.forEach((g, i) => {
      const x0 = X(g.t0), sw = X(g.t0 + g.sec) - x0, gap = sw > 6 ? 2 : sw > 3 ? 1 : 0, y = Y(g.speed);
      x.globalAlpha = i === m.index ? 0.5 : i < m.index ? 0.13 : 0.24;
      x.beginPath(); x.roundRect(x0 + gap / 2, y, Math.max(1, sw - gap), h - y, Math.min(4, sw / 3)); x.fill();
    });
    x.globalAlpha = 1;
    if (!pulse.some((q) => q[1])) return;
    const grad = x.createLinearGradient(0, h, 0, 0);
    zones.forEach((z, i) => {
      const y0 = i ? YH(z.min) : h, y1 = i < 4 ? YH(zones[i + 1].min) : 0;
      for (const y of [y0, y1]) grad.addColorStop(clamp(1 - y / h, 0, 1), z.color);
    });
    const path = () => {
      x.beginPath();
      let on = false;
      for (const [s, b] of pulse) {
        if (!b) { on = false; continue; }
        if (on) x.lineTo(X(s), YH(b)); else x.moveTo(X(s), YH(b));
        on = true;
      }
    };
    x.lineJoin = x.lineCap = 'round';
    for (const [c, l] of [['#000', 12], [grad, 6.5]]) { x.strokeStyle = c; x.lineWidth = l; path(); x.stroke(); }
    if (!m.hr) return;
    const px = clamp(X(m.at), 13, w - 13), py = clamp(YH(m.hr), 13, h - 13);
    x.fillStyle = '#fff'; x.strokeStyle = '#000'; x.lineWidth = 4;
    x.beginPath(); x.arc(px, py, 11, 0, 7); x.stroke(); x.fill();
    x.fillStyle = zones[m.zone - 1].color;
    x.beginPath(); x.arc(px, py, 6, 0, 7); x.fill();
  }

  function paintData() {
    const mute = !m.hr, z = m.zones[Math.max(0, m.zone - 1)], pill = respiraPill(mute ? 'none' : m.st, m.race);
    cls(box, 'mute', 'is-mute', mute);
    text('hr', mute ? '– –' : m.hr);
    text('zone', mute ? 'Pulso' : `Zona ${m.zone}`);
    text('pill', pill.text);
    if (last.pillCls !== pill.cls) { last.pillCls = pill.cls; el.pill.className = `is-${pill.cls}`; }
    css('--z', mute ? 'rgba(255,255,255,.7)' : z.color);
    if (!mute) css('--mark', `${clamp((m.zone - 1 + clamp((m.hr - z.min) / Math.max(1, z.max - z.min), 0, 1)) * 20, 3, 97).toFixed(1)}%`);
    zoneEls.forEach((n, i) => {
      if (last[`zc${i}`] !== m.zones[i].color) { last[`zc${i}`] = m.zones[i].color; n.style.setProperty('--k', m.zones[i].color); }
      cls(n, `zy${i}`, 'is-you', !mute && i + 1 === m.zone);
      cls(n, `zt${i}`, 'is-goal', i + 1 === m.goal);
    });
    text('speed', coma(m.speed));
    text('spm', m.spm);
    text('left', clock(m.left));
    css('--nc', m.next?.color || '#fff');
    const [a, b] = respiraSlots(m, t, land);
    for (const [key, d] of [['a', a], ['b', b]]) {
      if (last[`${key}U`] !== d.u && last[`${key}U`] != null && typeof el[`${key}Box`].animate === 'function') {
        try { el[`${key}Box`].animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' }); } catch { /* sin fundido */ }
      }
      text(key, d.v); text(`${key}U`, d.u);
      cls(el[`${key}Box`], `${key}Hot`, 'is-hot', d.hot);
    }
    const gk = `${Math.floor(m.at / 2)}|${m.index}|${m.hr}|${m.segs.length}|${m.total}`;
    if (graphKey !== gk) { graphKey = gk; graph(); }
  }

  function frame(now) {
    raf = win.requestAnimationFrame(frame);
    const on = !!m && visible();
    if (box.hidden === on) { box.hidden = !on; lastNow = 0; }
    if (!on) return;
    const dt = lastNow ? clamp((now - lastNow) / 1000, 0, 0.25) : 0;
    lastNow = now;
    t += dt;
    fit();
    const c = steps.tick(dt, m.spm, m.pattern);
    text('word', c.inh ? (land ? 'Coge' : 'Coge aire') : 'Suelta');
    css('--c', c.inh ? '#D9F2FF' : '#FF5A1F');
    if (m.hr) { beat = (beat + dt * m.hr / 60) % 1; el.heart.style.transform = `scale(${(1 + 0.16 * Math.exp(-beat * 6)).toFixed(3)})`; }
    ring(c);
    if (m.dirty) { m.dirty = false; paintData(); }
  }

  return {
    el: box,
    /** datos: { segs: [{ t0, sec, speed }], total, index, at, left, elapsed, speed, spm, pattern, hr, st, zone, goal, zones,
     *  race, km, pace, kcal, incline, prevIncline, next: { speed, incline, color } | null } */
    update(d) {
      // si la clase vuelve atrás (⏮), la línea también; sin señal se corta, no se inventa
      while (pulse.length && pulse[pulse.length - 1][0] > d.at) pulse.pop();
      const q = pulse[pulse.length - 1];
      if (!q || d.at - q[0] >= 3 || !q[1] !== !d.hr) pulse.push([d.at, d.hr || 0]);
      m = d;
      m.dirty = true;
      if (!raf) raf = win.requestAnimationFrame(frame);
    },
    destroy() {
      if (raf) win.cancelAnimationFrame(raf);
      raf = 0; m = null;
      box.remove();
    },
  };
}
