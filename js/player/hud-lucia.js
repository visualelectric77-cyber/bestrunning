// RITMUP · marcador del mundo «Lucía» (estilos en css/hud-lucia.css). Compacto: todo lo de la clase va arriba y abajo y el
// centro queda libre para la coach, que corre de frente. Sigue el patrón del marcador del box (hud-box.js):
//   luciaHudModel(estado del motor, extras) → modelo de texto puro (sin DOM)
//   mountLuciaHud(raíz) → { update(modelo), destroy() }  (crea el DOM una vez y solo toca lo que cambia)
// Arriba: clase · tramo n/N · transcurrido · restante · progreso; zona, VELOCIDAD, ritmo e inclinación; lo que queda del
// tramo (o «cambio en 3-2-1») y lo siguiente. Abajo (junto al perfil de la clase): distancia, kcal, pulso y la música.
// CON PULSO (reloj): el pulso sube arriba, a la derecha de la velocidad y tan grande como ella — cifra en el color de tu
// zona, «EN ZONA / ALTO +5 / BAJO −3» en una placa de color y la barra con la franja objetivo y dónde vas; lo que queda
// del tramo y lo siguiente pasan a una línea debajo. Sin pulso se queda como estaba (objetivo abajo, en pequeño).
import { ZONES } from '../training/levels.js';

const kmh = (v) => (Number(v) || 0).toFixed(1).replace('.', ',');
const clock = (sec) => { const s = Math.max(0, Math.ceil((Number(sec) || 0) - 1e-6)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const HR_COLORS = ['#64D2FF', '#30D158', '#FFD60A', '#FF9F0A', '#FF375F'];

/**
 * Modelo del marcador a partir de engine.getState().
 * x: { title, n (tramos), elapsed, remaining (textos ya formateados), total (s), zoneName, pace, incl, next ({ zone, speed,
 *      sec } | null), km, kcal, hr (ppm o 0), hrZone (1…5 o 0), hrObj («obj. 106–123» o ''), np (música que suena o ''),
 *      breath: null | { label: «3 · 2» } (guía de respiración encendida: Lucía respira a ese ritmo y aquí va el patrón),
 *      pulse: null | { st ('wait' | 'in' | 'high' | 'low' | 'rising' | 'falling'), text («En zona», «Alto · +5»…),
 *      obj («Z3 · 138–152»), b0, bw, m (posiciones CSS de la franja objetivo y de la marca), tz (color de la franja) } }
 *   (x.pulse es lo que pinta el pulso grande del HUD de siempre: mismo criterio, también en test VAM y en carrera)
 */
export function luciaHudModel(s, x = {}) {
  const seg = s?.segment || {};
  const z = ZONES[seg.zone] || {};
  const nx = x.next && ZONES[x.next.zone] ? x.next : null;
  const left = Math.max(0, Math.ceil((Number(s?.segRemaining) || 0) - 1e-6));
  const cd = !!nx && s?.status === 'running' && left >= 1 && left <= 3;
  const hr = Math.round(Number(x.hr) || 0);
  const hz = hr > 0 && x.hrZone >= 1 && x.hrZone <= 5 ? x.hrZone : 0;
  return {
    title: String(x.title || '').toUpperCase(),
    seg: x.n ? `${(s?.segIndex || 0) + 1}/${x.n}` : '',
    elapsed: x.elapsed || '', remaining: x.remaining || '',
    prog: Math.min(1, Math.max(0, (Number(s?.totalElapsed) || 0) / Math.max(1, Number(x.total) || 1))),
    zc: z.color || '#FFFFFF', zone: String(x.zoneName || z.name || '').toUpperCase(),
    speed: kmh(s?.currentSpeed), pace: x.pace || '–:––', incl: x.incl ? String(x.incl).toUpperCase() : '',
    leftLabel: s?.status === 'paused' ? 'EN PAUSA' : cd ? 'CAMBIO EN' : 'QUEDA',
    left: cd ? String(left) : clock(s?.segRemaining), cd,
    nc: nx ? ZONES[nx.zone].color : '', up: nx ? Number(nx.speed) >= Number(s?.currentSpeed) : true,
    next: nx ? `${ZONES[nx.zone].short || ZONES[nx.zone].name} ${kmh(nx.speed)} · ${clock(nx.sec)}` : 'Último tramo', hasNext: !!nx,
    km: x.km || '0,00', kcal: x.kcal || '0',
    pulse: hr > 0 ? String(hr) : '—', pulseColor: hz ? HR_COLORS[hz - 1] : '', pulseZone: hz ? `Z${hz}` : '', hrObj: x.hrObj || '',
    np: x.np || '',
    breath: x.breath && x.breath.label ? String(x.breath.label) : '',       // guía de respiración: «3 · 2» (pasos cogiendo aire · soltándolo)
    hrOn: !!x.pulse, hrSt: x.pulse?.st || 'wait', hrText: String(x.pulse?.text || '').toUpperCase(), hrGoal: x.pulse?.obj || '',
    b0: x.pulse?.b0 || '0%', bw: x.pulse?.bw || '0%', hm: x.pulse?.m || '0%', tz: x.pulse?.tz || '#fff',
  };
}

const TOP = `
  <div class="lx-bar"><b data-k="title"></b><span class="lx-bar__seg num" data-k="seg"></span><span class="lx-bar__el num" data-k="elapsed"></span><span class="lx-bar__rem num" data-k="remaining"></span><i class="lx-bar__prog"><i data-k="prog"></i></i></div>
  <div class="lx-head">
    <div class="lx-zone"><i></i><span data-k="zone"></span></div>
    <div class="lx-goal" data-k="goalBox" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5C5.5 15.6 2.5 12.4 2.5 8.8 2.5 6.1 4.6 4 7.2 4c1.9 0 3.6 1 4.8 2.7C13.2 5 14.9 4 16.8 4c2.6 0 4.7 2.1 4.7 4.8 0 3.6-3 6.8-9.5 11.7z"/></svg><em data-k="hrGoal"></em></div>
  </div>
  <div class="lx-row">
    <div class="lx-l">
      <div class="lx-spdrow"><span class="lx-spd num" data-k="speed"></span><span class="lx-u"><span class="lx-incl" data-k="incl"></span><span class="lx-pace"><b class="num" data-k="pace"></b><small>MIN/KM</small></span><b class="lx-kmh">KM/H</b></span></div>
    </div>
    <div class="lx-p" data-k="hrBox" data-st="wait" hidden>
      <div class="lx-p__main"><b class="num" data-k="pulseBig"></b><span class="lx-p__st" data-k="hrText"></span></div>
      <div class="lx-p__bar"><i class="lx-p__band"></i><i class="lx-p__mark"></i></div>
    </div>
    <div class="lx-r">
      <div class="lx-lab" data-k="leftLabel"></div>
      <div class="lx-left num" data-k="left"></div>
      <div class="lx-next"><i data-k="arrow"></i><span data-k="next"></span></div>
    </div>
  </div>`;
const DATA = `
  <div class="lx-nums"><span><small>DIST.</small><b class="num" data-k="km"></b><small>km</small></span><span><small>KCAL</small><b class="num" data-k="kcal"></b></span><span class="lx-hr"><small>PULSO</small><b class="num" data-k="pulse"></b><em data-k="pz" hidden></em><small data-k="hrObj"></small></span><span class="lx-br" data-k="brBox" hidden><small>RESPIRA</small><i class="lx-bm" data-k="brMarks"></i><b class="num" data-k="breath"></b></span></div>
  <div class="lx-np" data-k="npBox" hidden><i></i><i></i><i></i><span data-k="np"></span></div>`;

/** Respiración POR PASOS: el escenario de Lucía (scene3d/themes/lucia.js) llama a `breathBeat.step(i, cogiendo, soltando)` en
 *  cada pisada (i = paso del ciclo, 0…cogiendo+soltando−1) y el marcador enciende una marca por paso: altas al coger aire,
 *  bajas al soltarlo. Mientras nadie llama (otro escenario, «reducir movimiento»), se queda la cifra «3 · 2». */
export const breathBeat = {
  step: null,
  /** Por dónde va la respiración que se ve en la ayuda (themes/respira.js): { inh, f, lung, step, of, w }. La lee js/player/respira.js. */
  live: null,
};

/** Monta el marcador dentro de `root` (el contenedor del HUD de la pantalla de clase). */
export function mountLuciaHud(root) {
  const doc = root.ownerDocument;
  const top = doc.createElement('div'); top.className = 'lx'; top.innerHTML = TOP;
  const data = doc.createElement('div'); data.className = 'lx-data'; data.innerHTML = DATA;
  root.append(top, data);
  const el = {};
  for (const e of [...top.querySelectorAll('[data-k]'), ...data.querySelectorAll('[data-k]')]) el[e.dataset.k] = e;
  const last = {};
  const text = (k, v) => { v = v == null ? '' : String(v); if (last[k] !== v) { last[k] = v; el[k].textContent = v; } };
  const css = (k, node, name, v) => { v = String(v); if (last[k] !== v) { last[k] = v; node.style.setProperty(name, v); } };
  const attr = (k, node, name, v) => { v = String(v); if (last[k] !== v) { last[k] = v; node.setAttribute(name, v); } };
  function update(m) {
    if (!m) return;
    for (const k of ['title', 'seg', 'elapsed', 'remaining', 'zone', 'speed', 'pace', 'incl', 'leftLabel', 'left', 'next', 'km', 'kcal', 'pulse', 'hrObj', 'np']) text(k, m[k]);
    css('zc', top, '--zc', m.zc); css('nc', top, '--nc', m.nc || m.zc); css('zc2', data, '--zc', m.zc);
    attr('cd', top, 'data-cd', m.cd ? '1' : '0'); attr('up', el.arrow, 'data-up', m.up ? '1' : '0'); attr('nx', top, 'data-next', m.hasNext ? '1' : '0');
    css('prog', el.prog, 'transform', `scaleX(${m.prog.toFixed(4)})`);
    const pz = !!m.pulseZone;
    if (last.pzOn !== pz) { last.pzOn = pz; el.pz.hidden = !pz; }
    if (pz) { text('pz', m.pulseZone); css('pzc', el.pz, 'background', m.pulseColor); }
    css('hrc', el.pulse, 'color', m.pulseColor || '#fff');
    // pulso grande (con reloj): arriba, junto a la velocidad
    if (last.hrOn !== m.hrOn) { last.hrOn = m.hrOn; el.hrBox.hidden = !m.hrOn; el.goalBox.hidden = !m.hrOn; top.setAttribute('data-hr', m.hrOn ? '1' : '0'); data.setAttribute('data-hr', m.hrOn ? '1' : '0'); }
    if (m.hrOn) {
      text('pulseBig', m.pulse); text('hrText', m.hrText); text('hrGoal', m.hrGoal);
      attr('hrSt', el.hrBox, 'data-st', m.hrSt);
      css('hz', top, '--hz', m.pulseColor || '#fff'); attr('hrSt2', top, 'data-st', m.hrSt); css('tz', el.hrBox, '--tz', m.tz);
      css('b0', el.hrBox, '--b0', m.b0); css('bw', el.hrBox, '--bw', m.bw); css('hm', el.hrBox, '--m', m.hm);
      const bpm = Number(m.pulse) || 0;
      css('beat', top, '--beat', bpm ? `${(60 / bpm).toFixed(2)}s` : '1s');
    }
    const br = !!m.breath;
    if (last.brOn !== br) { last.brOn = br; el.brBox.hidden = !br; data.setAttribute('data-br', br ? '1' : '0'); if (!br) { bmKey = ''; el.brBox.removeAttribute('data-bm'); } }
    if (br) text('breath', m.breath);
    const np = !!m.np;
    if (last.npOn !== np) { last.npOn = np; el.npBox.hidden = !np; }
  }
  // marcas de respiración: una por paso; las pinta el escenario en cada pisada (unas 3 por segundo, no en cada fotograma)
  let bmKey = '';
  const beat = (i, nin, nout) => {
    if (!last.brOn || !(nin > 0) || !(nout > 0)) return;
    const key = nin + ':' + nout, cls = (k) => (k >= nin ? 'o' : '') + (k === nin ? ' g' : '');
    if (key !== bmKey) { bmKey = key; el.brMarks.innerHTML = Array.from({ length: nin + nout }, (_, k) => `<i class="${cls(k)}"></i>`).join(''); el.brBox.setAttribute('data-bm', '1'); }
    const inh = i < nin, ks = el.brMarks.children;
    for (let k = 0; k < ks.length; k++) { const c = cls(k) + ((k >= nin) !== inh && k <= i ? ' on' : '') + (k === i ? ' now' : ''); if (ks[k].className !== c) ks[k].className = c; }
  };
  breathBeat.step = beat;
  return { update, destroy() { if (breathBeat.step === beat) breathBeat.step = null; top.remove(); data.remove(); }, el: top, dataEl: data };
}
