// RITMUP · marcador del mundo «Lucía» (estilos en css/hud-lucia.css). Compacto: todo lo de la clase va arriba y abajo y el
// centro queda libre para la coach, que corre de frente. Sigue el patrón del marcador del box (hud-box.js):
//   luciaHudModel(estado del motor, extras) → modelo de texto puro (sin DOM)
//   mountLuciaHud(raíz) → { update(modelo), destroy() }  (crea el DOM una vez y solo toca lo que cambia)
// Arriba: clase · tramo n/N · transcurrido · restante · progreso; zona, VELOCIDAD, ritmo e inclinación; lo que queda del
// tramo (o «cambio en 3-2-1») y lo siguiente. Abajo (junto al perfil de la clase): distancia, kcal, pulso y la música.
import { ZONES } from '../training/levels.js';

const kmh = (v) => (Number(v) || 0).toFixed(1).replace('.', ',');
const clock = (sec) => { const s = Math.max(0, Math.ceil((Number(sec) || 0) - 1e-6)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const HR_COLORS = ['#64D2FF', '#30D158', '#FFD60A', '#FF9F0A', '#FF375F'];

/**
 * Modelo del marcador a partir de engine.getState().
 * x: { title, n (tramos), elapsed, remaining (textos ya formateados), total (s), zoneName, pace, incl, next ({ zone, speed,
 *      sec } | null), km, kcal, hr (ppm o 0), hrZone (1…5 o 0), hrObj («obj. 106–123» o ''), np (música que suena o '') }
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
  };
}

const TOP = `
  <div class="lx-bar"><b data-k="title"></b><span class="lx-bar__seg num" data-k="seg"></span><span class="lx-bar__el num" data-k="elapsed"></span><span class="lx-bar__rem num" data-k="remaining"></span><i class="lx-bar__prog"><i data-k="prog"></i></i></div>
  <div class="lx-row">
    <div class="lx-l">
      <div class="lx-zone"><i></i><span data-k="zone"></span></div>
      <div class="lx-spdrow"><span class="lx-spd num" data-k="speed"></span><span class="lx-u"><span class="lx-incl" data-k="incl"></span><span class="lx-pace"><b class="num" data-k="pace"></b><small>MIN/KM</small></span><b class="lx-kmh">KM/H</b></span></div>
    </div>
    <div class="lx-r">
      <div class="lx-lab" data-k="leftLabel"></div>
      <div class="lx-left num" data-k="left"></div>
      <div class="lx-next"><i data-k="arrow"></i><span data-k="next"></span></div>
    </div>
  </div>`;
const DATA = `
  <div class="lx-nums"><span><small>DIST.</small><b class="num" data-k="km"></b><small>km</small></span><span><small>KCAL</small><b class="num" data-k="kcal"></b></span><span class="lx-hr"><small>PULSO</small><b class="num" data-k="pulse"></b><em data-k="pz" hidden></em><small data-k="hrObj"></small></span></div>
  <div class="lx-np" data-k="npBox" hidden><i></i><i></i><i></i><span data-k="np"></span></div>`;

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
    const np = !!m.np;
    if (last.npOn !== np) { last.npOn = np; el.npBox.hidden = !np; }
  }
  return { update, destroy() { top.remove(); data.remove(); }, el: top, dataEl: data };
}
