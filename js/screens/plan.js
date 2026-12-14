// BestRunning · «Mi plan»: semana del ciclo, reordenar arrastrando (mantener pulsado) y acciones por día.
import { getState, setState, subscribe } from '../core/store.js';
import { weekShape } from '../training/week-shape.js';
import { navigate } from '../core/router.js';
import { haptic } from '../core/haptics.js';
import {
  icon, navBar, enableCollapsingHeader, intensityDots, profileChart, openSheet, toast, actionSheet, emptyState, segmented,
  confirmDialog,
} from '../ui/components.js';
import {
  planWeek, planDay, cycleInfo, alternativesFor, swapDays, setDayOverride, clearDayOverride, nextTestDate, CYCLE_WEEKS,
  seasonInfo, seasonCalendar,
} from '../training/planner.js';
import { EVENTS } from '../training/season.js';
import { CATEGORIES, templatesFor, getTemplate } from '../training/templates.js';
import { buildWorkout } from '../training/generator.js';
import { exportPlanToCalendar } from '../integrations/ics.js';
import { aiAvailable, aiRequest } from '../integrations/ai.js';
import { planChanges } from '../training/plan-intent.js';
import {
  goalStatus, goalOf, goalIntro, goalBlock, makeGoal, setGoal, clearGoal, GOAL_DISTANCES, GOAL_STAGES, goalDistance,
  parseGoalTime, typedGoalTime, fmtGoalTime, paceText, predictedFor, goalDateRange, raceDateText,
} from '../training/goal.js';
import { raceVamNow } from '../training/levels.js';
import {
  todayKey, addDays, mondayOf, parseKey, daysBetween, weekdayOf, fmt, esc, capitalize, hashStr, makeRng,
} from '../core/utils.js';
import { focusView } from '../training/focus.js';
import { durationChoices, setDayMinutes, canMoreTime, moreTimeOptions, applyMoreTime } from '../training/duration-choices.js';
import { loadCatalog, worldEligible } from '../training/route-class.js';

const MORE_SVG =
  '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>';
const MAX_WEEKS_AHEAD = 12;

/* ───────────── Utilidades privadas ───────────── */

function safe(fn, fallback) {
  try {
    const v = fn();
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

const reducedMotion = () => {
  try {
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

const catName = (c) => CATEGORIES[c]?.name || 'Clase';
const dayName = (key) => fmt.weekdayName(weekdayOf(key));
const idHref = (id) => encodeURIComponent(id);
/** Minutos nominales (en el test VAM totalSec es el máximo teórico hasta la velocidad tope de la cinta). */
const mins = (w) => w?.minutes || Math.round((w?.totalSec || 0) / 60);

/* ───────────── Temporada (compartido con «Hoy») ───────────── */

const THEME_MONTH = {
  ritmo: 'Mes de ritmo constante', tecnica: 'Mes de técnica y cadencia', resistencia: 'Mes de resistencia larga',
  cuestas: 'Mes de cuestas', escaleras: 'Mes de escaleras y pirámides', fartlek: 'Mes de fartlek', velocidad: 'Mes de velocidad',
  musica: 'Mes de música y BPM', explosividad: 'Mes de explosividad', fantasma: 'Mes del desafío fantasma', records: 'Mes de récords',
  mixto: 'Mes mixto', juego: 'Mes de juego libre',
};
const ADAPT_LABEL = { return: 'Vuelta suave', tired: 'Semana más ligera', fresh: 'Vas sobrado' };

export const themeMonth = (t) => (t ? THEME_MONTH[t.key] || `Bloque «${t.name}»` : '');
export const eventIntro = (key) => EVENTS.find((e) => e.key === key)?.intro || '';

/** Info de temporada de la semana de `dateKey` (null antes de empezar o si falla). */
export function seasonOf(state, dateKey) {
  const si = safe(() => seasonInfo(state, dateKey), null);
  return si && si.weeksSinceStart >= 0 && si.phase && si.theme ? si : null;
}

/** «Semana 6 de 52 · Construcción · Mes de cuestas» */
export function seasonLine(si) {
  if (!si) return '';
  const season = si.seasonIndex > 0 ? ` (temporada ${si.seasonIndex + 1})` : '';
  return `Semana ${si.seasonWeek} de 52${season} · ${si.phase.name} · ${themeMonth(si.theme)}`;
}

/** Chips de la semana: descarga, test, evento y adaptación. */
export function seasonChips(si) {
  if (!si) return '';
  const out = [];
  if (si.isDeload && (!si.goal || si.goal.stage === 'build')) out.push('<span class="br-chip br-chip--deload">Descarga</span>');
  if (si.isTestWeek) out.push('<span class="br-chip br-chip--test">Test VAM</span>');
  if (si.event) out.push(`<span class="br-chip br-chip--event">${esc(si.event.name)}</span>`);
  const ad = ADAPT_LABEL[si.adapt?.mode];
  if (ad) out.push(`<span class="br-chip br-chip--adapt">${ad}</span>`);
  return out.join('');
}

/** Sesiones del historial hechas ese día (planificadas y extra), en orden. */
export function sessionsOn(state, dateKey) {
  const list = Array.isArray(state?.history) ? state.history : [];
  return list
    .filter((s) => s && s.id && (s.dayKey === dateKey || (!s.dayKey && String(s.startedAt || '').slice(0, 10) === dateKey)))
    .sort((a, b) => String(a.startedAt || '').localeCompare(String(b.startedAt || '')));
}

/**
 * Heredado: los estilos de temporada, sesiones del día y calendario viven ahora en css/screens-main.css (v2).
 * Se mantiene la función para no romper a quien la llame.
 */
export function ensureSeasonStyles() {}

/** Tarjeta de sesión hecha (planificada o extra) que abre su resumen. */
export function sessionRow(s, { planned = false } = {}) {
  const t = s.startedAt ? new Date(s.startedAt) : null;
  const at = t && !Number.isNaN(t.getTime()) ? `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}` : '';
  const pct = Math.round((Number(s.completionPct) || 0) * 100);
  const meta = [at, fmt.clock(s.elapsedSec || 0), `${fmt.dec1(s.distanceKm || 0)} km`, s.kcal ? `${fmt.int(s.kcal)} kcal` : '', pct && pct < 90 ? `${pct} %` : '']
    .filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('');
  return `<button type="button" class="list__row br-ses" data-href="#/summary/${idHref(s.id)}" aria-label="${esc(`Ver resumen: ${s.title || 'Entrenamiento'}${planned ? '' : ' (extra)'}`)}">
    <span class="br-ses__check" aria-hidden="true">${icon('check', 16)}</span>
    <span class="br-ses__body"><span class="br-ses__title">${esc(s.title || 'Entrenamiento')}</span><span class="br-ses__meta">${meta}</span></span>
    <span class="br-ses__tag">${planned ? 'Plan' : 'Extra'}</span>
    <span class="list__chev" aria-hidden="true">${icon('chevron-right', 14)}</span>
  </button>`;
}

/** 9300 → '2 h 35′' · 2700 → '45 min' */
function hm(sec) {
  const min = Math.round(sec / 60);
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${String(m).padStart(2, '0')}′` : `${h} h`;
}

function rangeLabel(monday) {
  const a = parseKey(monday);
  const b = parseKey(addDays(monday, 6));
  if (a.getMonth() === b.getMonth()) return `${a.getDate()} – ${b.getDate()} ${fmt.monthAbbr(b.getMonth())}`;
  return `${a.getDate()} ${fmt.monthAbbr(a.getMonth())} – ${b.getDate()} ${fmt.monthAbbr(b.getMonth())}`;
}

function safePlanDay(state, key) {
  return safe(() => planDay(state, key), null) || {
    date: key, weekday: weekdayOf(key), kind: 'rest', slot: null, templateId: null, minutes: 0,
    workout: null, status: 'rest', session: null, isOverride: false,
  };
}

/** Alternativas de reserva si el planificador no devuelve ninguna (p. ej. en un día de descanso). */
function fallbackAlternatives(state, dateKey, day, n = 6) {
  const minutes = day?.minutes || weekShape(state.schedule).shortMinutes;
  const hasIncline = !!state.treadmill?.hasIncline;
  const list = safe(() => templatesFor({ category: 'all', minutes, hasIncline }), []).filter(
    (t) => t.category !== 'test' && t.id !== day?.templateId
  );
  const rng = makeRng(hashStr(`alt-${dateKey}`));
  const loadFactor = safe(() => cycleInfo(state, dateKey).loadFactor, 1) || 1;
  const out = [];
  for (const t of rng.shuffle(list)) {
    if (out.length >= n) break;
    const w = safe(
      () => buildWorkout(t.id, {
        minutes, levels: state.levels, seed: hashStr(dateKey), loadFactor, hasIncline,
        treadmill: state.treadmill, weightKg: state.profile?.weightKg,
      }),
      null
    );
    if (w) out.push(w);
  }
  return out;
}

/** Fila de clase alternativa (hojas «Cambiar clase» y «Entrenar igualmente»). Compartida con Hoy. */
export function altItem(w, attrs) {
  const km = w.estDistanceKm ? ` · ~${fmt.dec1(w.estDistanceKm)} km` : '';
  return `<button type="button" class="pn-alt" ${attrs}>
    <span class="pn-alt__body">
      <span class="pn-alt__eyebrow">${esc(catName(w.category))}</span>
      <span class="pn-alt__title">${esc(w.title)}</span>
      <span class="pn-alt__meta">${Math.round(w.totalSec / 60)} min${km} ${intensityDots(w.intensity || 1)}</span>
    </span>
    <span class="pn-alt__chart" aria-hidden="true">${profileChart(w.segments || [], { height: 84, compact: true, tone: 'soft' })}</span>
    <span class="list__chev" aria-hidden="true">${icon('chevron-right', 14)}</span>
  </button>`;
}

const altRow = (w, i) => altItem(w, `data-alt="${i}"`);

/**
 * Hoja «Cambiar clase» con alternativas para un día del plan. Compartida con la pantalla Hoy.
 * Al elegir guarda un override del día (plantilla + minutos).
 */
export function openSwapSheet(dateKey, { onDone = null } = {}) {
  const state = getState();
  const day = safePlanDay(state, dateKey);
  let alts = safe(() => alternativesFor(state, dateKey, 6), []);
  if (!Array.isArray(alts) || !alts.length) alts = fallbackAlternatives(state, dateKey, day);
  const isRest = day.kind === 'rest';
  const when = fmt.relativeDay(dateKey);
  const lead = isRest
    ? `Elige qué te apetece entrenar ${when === 'Hoy' || when === 'Mañana' ? when.toLowerCase() : 'el ' + fmt.dateShort(dateKey)}.`
    : `Misma duración, otro estímulo. Cambia la clase del ${esc(dayName(dateKey))} sin romper tu semana.`;
  const html = alts.length
    ? `<p class="pn-sheet__lead">${lead}</p><div class="pn-alts stagger">${alts.map(altRow).join('')}</div>`
    : emptyState({ icon: 'grid', title: 'Sin alternativas', text: 'No hemos encontrado otras clases para este día.' });

  openSheet({
    title: isRest ? 'Entrenar este día' : 'Cambiar clase',
    html,
    large: alts.length > 3,
    onMount(sheetEl, close) {
      sheetEl.querySelectorAll('.pn-alts > *').forEach((n, i) => n.style.setProperty('--i', i));
      sheetEl.addEventListener('click', (e) => {
        const b = e.target.closest('[data-alt]');
        if (!b) return;
        const w = alts[Number(b.dataset.alt)];
        if (!w) return;
        setState((d) => {
          setDayOverride(d, dateKey, { templateId: w.templateId, minutes: w.minutes || Math.round(w.totalSec / 60) });
        });
        haptic('success');
        close();
        toast(`${capitalize(dayName(dateKey))}: ${w.title}`, { icon: 'shuffle', kind: 'success' });
        onDone?.(w);
      });
    },
    actions: [
      // Mover la sesión entera a otro día de la semana (lo mismo que arrastrar un día en Mi plan). Lo que mueves tú
      // manda: la corrección automática del plan no vuelve a tocar esos días.
      ...(isRest || day.status === 'done' || day.race ? [] : [{
        label: 'Mover a otro día',
        kind: 'secondary',
        onClick: (close) => {
          close();
          chooseMoveTarget(day, (a, b) => {
            setState((d) => { swapDays(d, a, b); });
            haptic('success');
            toast(`Intercambiado: ${dayName(a)} ⇄ ${dayName(b)}`, { icon: 'shuffle', kind: 'success' });
            onDone?.(null);
          });
        },
      }]),
      {
        label: 'Ver todas las clases',
        kind: 'secondary',
        onClick: (close) => {
          close();
          navigate('#/library');
        },
      },
    ],
  });
}

/* ───────────── Pintado ───────────── */

function weekHeader(monday, ci, canPrev, canNext, isCurrent) {
  const wk = !ci ? '' : ci.goal && ci.goal.stage !== 'build' ? esc(ci.weekName || '')
    : `Semana ${ci.weekInCycle} de 4 · ${esc(ci.weekName || CYCLE_WEEKS[ci.weekInCycle - 1] || '')}`;
  return `<div class="pn-week">
    <button type="button" class="btn-icon pn-week__nav" data-week="-1" aria-label="Semana anterior" ${canPrev ? '' : 'disabled'}>${icon('chevron-left', 20)}</button>
    <div class="pn-week__label" aria-live="polite">
      <div class="pn-week__range num">${rangeLabel(monday)}</div>
      <div class="pn-week__name">${wk}</div>
    </div>
    <button type="button" class="btn-icon pn-week__nav" data-week="1" aria-label="Semana siguiente" ${canNext ? '' : 'disabled'}>${icon('chevron-right', 20)}</button>
  </div>
  ${isCurrent ? '' : `<div class="pn-week__back"><button type="button" class="pn-link" data-week="0">Volver a esta semana</button></div>`}`;
}

function cycleBar(ci) {
  if (!ci) return '';
  // Al afinar, en la semana de carrera y al recuperar no hay ciclo de 4 semanas: lo cuenta la tarjeta del objetivo
  if (ci.goal && ci.goal.stage !== 'build') return '';
  const w = ci.weekInCycle || 1;
  const segs = CYCLE_WEEKS.map((name, i) => {
    const n = i + 1;
    const cls = [n < w ? 'is-past' : '', n === w ? 'is-current' : '', n === 4 ? 'is-test' : ''].join(' ');
    return `<div class="pn-cycle__seg ${cls}"><span class="pn-cycle__track"><span class="pn-cycle__fill"></span></span><span class="pn-cycle__name">${esc(name)}</span></div>`;
  }).join('');
  const blk = ci.goal ? `Ciclo hacia tu ${ci.goal.label}` : ci.mesoNumber ? `Bloque ${ci.mesoNumber} de 13` : `Ciclo ${ci.cycleIndex + 1}`;
  return `<div class="pn-cycle" role="img" aria-label="${blk}, semana ${w} de 4: ${esc(ci.weekName || '')}">
    <div class="pn-cycle__head"><span class="eyebrow">${blk}</span><span class="pn-cycle__load">Carga <b class="num">${Math.round((ci.loadFactor || 1) * 100)}</b> %</span></div>
    <div class="pn-cycle__bar">${segs}</div>
  </div>`;
}

function seasonBlock(si) {
  if (!si) return '';
  if (si.goal) {
    const gw = si.goal;
    const top = gw.stage === 'recovery' ? `Después de tu ${gw.label}` : `Plan ${gw.label}`;
    const title = gw.stage === 'build' ? `${GOAL_STAGES.build} · ${CYCLE_WEEKS[(si.weekInCycle || 1) - 1]}` : GOAL_STAGES[gw.stage];
    const text = si.event ? eventIntro(si.event.key) : goalIntro(gw, gw.stage === 'build' ? si.weekLine : '');
    return `<div class="br-season" role="group" aria-label="${esc(`${top}. ${title}`)}">
    <div class="br-season__top"><span class="eyebrow">${esc(top)}</span>${seasonChips(si)}</div>
    <h2 class="br-season__title">${esc(title)}</h2>
    <p class="br-season__intro">${esc(text.trim())}</p>
  </div>`;
  }
  const intro = si.event ? eventIntro(si.event.key) : `${si.themeIntro} ${si.weekLine || ''}`;
  const season = si.seasonIndex > 0 ? ` (temporada ${si.seasonIndex + 1})` : '';
  return `<div class="br-season" role="group" aria-label="${esc(seasonLine(si))}">
    <div class="br-season__top"><span class="eyebrow">Semana ${si.seasonWeek} de 52${season} · ${esc(si.phase.name)}</span>${seasonChips(si)}</div>
    <h2 class="br-season__title">${esc(themeMonth(si.theme))}</h2>
    <p class="br-season__intro">${esc(intro.trim())}</p>
  </div>`;
}

function seasonCal(state, monday) {
  const cal = safe(() => seasonCalendar(state, monday), null);
  if (!Array.isArray(cal) || cal.length !== 13) return '';
  const cur = cal.find((m) => m.current);
  const strip = cal.map((m, i) => {
    const cls = m.current ? ' is-current' : cur && m.cycleIndex < cur.cycleIndex ? ' is-past' : '';
    const start = i > 0 && cal[i - 1].phase.key !== m.phase.key ? ' is-phase-start' : '';
    return `<span class="br-cal__seg${cls}${start}" title="${esc(`${m.mesoNumber}. ${m.theme.name}`)}"></span>`;
  }).join('');
  const seen = new Set();
  const legend = cal.filter((m) => !seen.has(m.phase.key) && seen.add(m.phase.key))
    .map((m) => `<span class="${cur && cur.phase.key === m.phase.key ? 'is-current' : ''}">${esc(m.phase.name)}</span>`)
    .join('<i aria-hidden="true">›</i>');
  const rows = cal.map((m) => `<li class="${m.current ? 'is-current' : ''}"><span class="br-cal__n num">${m.mesoNumber}</span>
      <span class="br-cal__name"><b>${esc(m.theme.name)}</b><span>${esc(m.phase.name)}</span></span><small>${esc(fmt.dateShort(m.start))}</small></li>`).join('');
  return `<section class="pn-sec" aria-label="Tu temporada de 52 semanas">
    <h2 class="list-header">Tu temporada</h2>
    <div class="card br-cal">
      <div class="br-cal__head"><b>13 bloques de 4 semanas</b>${cur ? `<span>Bloque <b class="num">${cur.mesoNumber}</b> de 13</span>` : ''}</div>
      <div class="br-cal__strip" aria-hidden="true">${strip}</div>
      <div class="br-cal__legend">${legend}</div>
      <details><summary><span>Ver los 13 bloques</span>${icon('chevron-down', 14)}</summary><ol>${rows}</ol></details>
    </div>
  </section>`;
}

function weekSummary(days) {
  const train = days.filter((d) => d.workout && d.kind !== 'rest');
  const done = train.filter((d) => d.status === 'done').length;   // solo los días con clase del plan, como Hoy y Progreso
  const sec = train.reduce((a, d) => a + mins(d.workout) * 60, 0);
  const km = train.reduce((a, d) => a + (d.workout.estDistanceKm || 0), 0);
  const min = Math.round(sec / 60);
  const h = Math.floor(min / 60);
  const m = min % 60;
  const time = h ? (m ? `${h}:${String(m).padStart(2, '0')}` : `${h}`) : `${m}`;
  const cell = (label, value, unit) => `<div class="stat"><div class="stat__label"><span>${label}</span></div><div class="stat__value">${value}${unit ? `<span class="stat__unit">${unit}</span>` : ''}</div></div>`;
  return `<div class="card pn-summary" role="group" aria-label="Resumen de la semana: ${done} de ${train.length} sesiones, ${esc(hm(sec))}, unos ${fmt.dec1(km)} km">
    <div class="stat-grid">
      ${cell('Sesiones', `${done}<span class="pn-of">/${train.length}</span>`, '')}
      ${cell('Tiempo', time, h ? 'h' : 'min')}
      ${cell('Distancia', `~${fmt.dec1(km)}`, 'km')}
    </div>
  </div>`;
}

/** Clave del día en que empezó a usar la app: lo anterior no cuenta como «no realizado». */
function createdKeyOf(state) {
  const d = state.createdAt ? new Date(state.createdAt) : null;
  return d && !Number.isNaN(d.getTime()) ? todayKey(d) : null;
}

function dayRow(day, today, i, createdKey, state) {
  const w = day.workout;
  const isToday = day.date === today;
  const wd = day.weekday || weekdayOf(day.date);
  const dnum = parseKey(day.date).getDate();
  const locked = day.status === 'done';
  const past = daysBetween(today, day.date) < 0;
  const rail = `<div class="pn-day__rail" aria-hidden="true">
      <span class="pn-day__wd">${isToday ? 'Hoy' : fmt.weekdayAbbr(wd)}</span>
      <span class="pn-day__num num">${dnum}</span>
    </div>`;
  const more = `<button type="button" class="pn-card__more" data-more="${day.date}" aria-label="Opciones del ${fmt.weekdayName(wd)}">${MORE_SVG}</button>`;
  const liCls = `pn-day${isToday ? ' is-today' : ''}${past ? ' is-past' : ''}`;
  // Sesiones de ese día que no son la del plan (extra): cada una abre su resumen
  const mainId = w && day.kind !== 'rest' && day.status === 'done' ? day.session?.id : null;
  const others = sessionsOn(state, day.date).filter((s) => s.id !== mainId);
  const extras = others.length
    ? `<div class="br-extras">${others.map((s) => `<button type="button" class="br-extra" data-href="#/summary/${idHref(s.id)}" aria-label="${esc(`Ver resumen de ${s.title || 'entrenamiento'} (extra)`)}">
        ${icon('plus', 14)}<span>Extra</span><b>${esc(s.title || 'Entrenamiento')}</b><span class="num">${fmt.dec1(s.distanceKm || 0)} km</span><span class="br-extra__go">${icon('chevron-right', 13)}</span></button>`).join('')}</div>`
    : '';

  if (day.race && day.status !== 'done') return raceRow(day, today, i, liCls, rail, extras);

  if (!w || day.kind === 'rest') {
    const extra = day.status === 'done' && day.session;
    const sub = extra
      ? `Extra: ${esc(day.session.title || 'entrenamiento')} · ${fmt.dec1(day.session.distanceKm || 0)} km`
      : day.isOverride ? 'Descanso elegido por ti'
        : safe(() => planDay(state, addDays(day.date, 1)).race, null) ? 'Víspera de tu carrera: piernas en alto' : 'Recupera y vuelve más fuerte';
    const label = `${capitalize(fmt.weekdayName(wd))} ${dnum}: descanso.${locked ? '' : ' Mantén pulsado para moverlo.'}`;
    return `<li class="${liCls}" style="--i:${i}">${rail}
      <div class="pn-card pn-card--rest${locked ? ' is-locked' : ''}" data-date="${day.date}" data-kind="rest" role="button" tabindex="0" aria-label="${esc(label)}">
        <span class="pn-card__icon" aria-hidden="true">${icon('moon', 18)}</span>
        <div class="pn-card__body">
          <div class="pn-card__title">Descanso</div>
          <div class="pn-card__meta"><span>${sub}</span></div>
        </div>
        ${day.isOverride ? `<span class="pn-badge">${day.auto ? 'Ajustado' : 'Editado'}</span>` : ''}
        ${more}
      </div>${extras}</li>`;
  }

  let status = day.status || 'upcoming';
  if (status === 'missed' && createdKey && day.date < createdKey) status = 'before';
  const ses = day.session;
  let meta = `<span>${mins(w) || day.minutes} min</span>`;
  if (status === 'done' && ses) {
    // El check verde ya dice «hecho» (y la etiqueta accesible también): sin la palabra la meta cabe en una línea
    meta = `<span class="pn-ok">${icon('check', 13)} ${fmt.dec1(ses.distanceKm || 0)} km</span><span>${fmt.clock(ses.elapsedSec || 0)}</span>`;
  } else {
    if (w.estDistanceKm) meta += `<span>~${fmt.dec1(w.estDistanceKm)} km</span>`;
    if (status === 'missed') meta += '<span class="pn-missed">No realizada</span>';
    else meta += intensityDots(w.intensity || 1);
  }
  const badges = `${day.kind === 'test' || w.isTest ? '<span class="pn-badge">Test</span>' : ''}${
    day.event && !day.isOverride ? `<span class="br-chip br-chip--event">${esc(day.event.name || 'Especial')}</span>` : ''}${
    day.surprise && !day.event && !day.isOverride ? '<span class="br-chip br-chip--surprise">Sorpresa</span>' : ''}${
    day.focus && !day.event ? '<span class="br-chip br-chip--focus">Tu enfoque</span>' : ''}${
    day.isOverride ? `<span class="pn-badge">${day.auto ? 'Ajustado' : 'Editado'}</span>` : ''}${routeChip(day)}`;
  const label = `${capitalize(fmt.weekdayName(wd))} ${dnum}: ${w.title}, ${catName(w.category)}, ${mins(w)} minutos.${
    status === 'done' ? ' Hecho.' : status === 'missed' ? ' No realizada.' : ''
  }${locked ? '' : ' Mantén pulsado para moverlo.'}`;

  return `<li class="${liCls}" style="--i:${i}">${rail}
    <div class="pn-card st-${status}${locked ? ' is-locked' : ''}" data-date="${day.date}" data-id="${esc(w.id)}" role="button" tabindex="0" aria-label="${esc(label)}">
      <div class="pn-card__body">
        <div class="pn-card__eyebrow"><span>${esc(catName(w.category))}</span>${badges}</div>
        <div class="pn-card__title">${esc(status === 'done' && ses?.title ? ses.title : w.title)}</div>
        <div class="pn-card__meta">${meta}</div>
      </div>
      <div class="pn-card__chart" aria-hidden="true">${profileChart(w.segments || [], { height: 84, compact: true, tone: isToday ? 'full' : 'soft' })}</div>
      ${more}
    </div>${extras}</li>`;
}

/* ───────────── Objetivo con fecha de carrera (js/training/goal.js) ───────────── */

const timeText = (sec) => (sec ? fmtGoalTime(sec) : '');
/** «5:00 /km · 12,0 km/h» */
const paceLine = (paceSec) => `${paceText(paceSec)} /km · ${fmt.speed(3600 / paceSec)} km/h`;

/** Día de la carrera en la semana: no es una clase; abre el objetivo. No se arrastra ni se intercambia. */
function raceRow(day, today, i, liCls, rail, extras) {
  const r = day.race;
  const wd = day.weekday || weekdayOf(day.date);
  const pace = r.targetSec ? Math.round(r.targetSec / r.km) : null;
  const when = day.date === today ? '¡Hoy!' : daysBetween(today, day.date) === 1 ? 'Mañana' : '';
  const meta = [when, r.targetSec ? `Objetivo ${timeText(r.targetSec)}` : '', pace ? `${paceText(pace)} /km` : ''].filter(Boolean);
  const label = `${capitalize(fmt.weekdayName(wd))} ${parseKey(day.date).getDate()}: tu carrera de ${r.label}${r.targetSec ? `, objetivo ${timeText(r.targetSec)}` : ''}. Toca para editar el objetivo.`;
  return `<li class="${liCls}" style="--i:${i}">${rail}
    <div class="pn-card pn-card--rest pn-card--race is-locked" data-date="${day.date}" data-kind="race" role="button" tabindex="0" aria-label="${esc(label)}">
      <span class="pn-card__icon" aria-hidden="true">${icon('flag', 18)}</span>
      <div class="pn-card__body">
        <div class="pn-card__eyebrow"><span>Carrera</span></div>
        <div class="pn-card__title">Tu ${esc(r.label)}</div>
        ${meta.length ? `<div class="pn-card__meta">${meta.map((m) => `<span>${esc(m)}</span>`).join('')}</div>` : ''}
      </div>
      <button type="button" class="pn-card__more" data-more="${day.date}" aria-label="Opciones del ${fmt.weekdayName(wd)}">${MORE_SVG}</button>
    </div>${extras}</li>`;
}

/** Barra del bloque específico: una marca por semana y la bandera de meta al final. */
function goalBar(gs) {
  const b = gs.block;
  const cur = gs.week ? Math.min(gs.week.weekOfBlock, b.weeks + 1) : gs.daysLeft < 0 ? b.weeks + 1 : 0;
  const segs = Array.from({ length: b.weeks }, (_, i) => {
    const n = i + 1;
    const cls = [n < cur ? 'is-past' : '', n === cur ? 'is-current' : '', n > b.weeks - 1 - b.taper && n < b.weeks ? 'is-taper' : '', n === b.weeks ? 'is-race' : '']
      .filter(Boolean).join(' ');
    return `<span class="pn-goal__seg${cls ? ` ${cls}` : ''}"></span>`;
  }).join('');
  return `<div class="pn-goal__bar" aria-hidden="true"><span class="pn-goal__segs" style="--n:${b.weeks}">${segs}</span><span class="pn-goal__flag${cur >= b.weeks ? ' is-on' : ''}">${icon('flag', 14)}</span></div>`;
}

/** Pie de la barra: dónde estás del bloque y qué viene. */
function goalCaption(gs) {
  const b = gs.block;
  const gw = gs.week;
  if (gs.daysLeft < 0) return [`Fue el ${fmt.dateLong(gs.raceDate)}`, ''];
  if (!gw) return [`Tu plan específico empieza el ${fmt.dateShort(b.start)}`, `${b.weeks} semanas`];
  if (gw.stage === 'recovery') return ['Semana de recuperación', ''];
  const left = `Semana ${gw.weekOfBlock} de ${gw.blockWeeks} · ${GOAL_STAGES[gw.stage]}`;
  const taperStart = addDays(b.raceMonday, -b.taper * 7);
  const right = gw.stage === 'build' && b.taper ? `Afinas el ${fmt.dateShort(taperStart)}` : gw.stage === 'taper' ? `Carrera el ${fmt.weekdayName(weekdayOf(gs.raceDate))}` : '';
  return [left, right];
}

/** Fila «Tu enfoque»: lo que el plan está trabajando contigo estas semanas (el detalle y el porqué, en Progreso › Análisis). */
function focusRowHtml(state) {
  const f = safe(() => focusView(state), null);
  if (!f || !f.actionable || f.state === 'declined') return '';
  const when = f.state === 'next' ? ' · desde el lunes' : f.state === 'hold' ? ' · en pausa' : f.state === 'idle' ? ' · esta semana no' : '';
  return `<div class="list pn-next"><button type="button" class="list__row" data-focus-open aria-label="${esc(`Tu enfoque: ${f.title}${when}. Ver por qué.`)}">${icon('bolt', 20)}<span class="list__title">Tu enfoque</span><span class="list__value">${esc(f.title)}${when}</span><span class="list__chev" aria-hidden="true">${icon('chevron-right', 14)}</span></button></div>`;
}

/** Tarjeta del objetivo en Mi plan (o una fila discreta para añadirlo). */
function goalCardHtml(state, today) {
  const gs = safe(() => goalStatus(state, today), null);
  if (!gs) {
    return `<div class="list pn-next pn-goal-add"><button type="button" class="list__row" data-goal-edit>${icon('flag', 20)}<span class="list__title">Objetivo de carrera</span><span class="list__value">5K · 10K · 21K</span><span class="list__chev" aria-hidden="true">${icon('chevron-right', 14)}</span></button></div>`;
  }
  const past = gs.daysLeft < 0;
  const title = past ? `¿Qué tal tu ${gs.dist.label}?` : gs.countdown;
  const sub = past ? 'Cuando quieras, prepara la siguiente.' : capitalize(fmt.dateLong(gs.raceDate));
  const sub2 = !past && gs.targetSec ? `Objetivo ${timeText(gs.targetSec)} · ${paceLine(gs.paceSec)}` : '';
  const [capL, capR] = goalCaption(gs);
  return `<button type="button" class="card card--pressable pn-goal" data-goal-edit aria-label="${esc(`Objetivo: ${gs.title}. ${title}. Toca para editarlo.`)}">
    <span class="pn-goal__top"><span class="eyebrow pn-goal__eyebrow">${icon('flag', 12)} Objetivo · ${esc(gs.dist.label)}</span><span class="pn-goal__edit">${past ? 'Nueva carrera' : 'Editar'}</span></span>
    <span class="pn-goal__title">${esc(title)}</span>
    <span class="pn-goal__sub">${esc(sub)}</span>
    ${sub2 ? `<span class="pn-goal__sub">${esc(sub2)}</span>` : ''}
    ${goalBar(gs)}
    <span class="pn-goal__cap"><span>${esc(capL)}</span>${capR ? `<span>${esc(capR)}</span>` : ''}</span>
  </button>`;
}

/** Explicación de cómo quedará el plan con esa carrera (en la hoja). */
function goalPlanText(state, g, today) {
  if (!g) return '';
  const planStart = state.plan?.startDate ? mondayOf(state.plan.startDate) : null;
  const b = safe(() => goalBlock(g, planStart), null);
  if (!b) return '';
  const d = goalDistance(g.distance);
  const n = daysBetween(today, g.date);
  const left = n < 14 ? `Faltan ${n} ${n === 1 ? 'día' : 'días'}` : `Faltan ${Math.floor(n / 7)} semanas`;
  const parts = [];
  if (b.build) parts.push(`${b.build} ${b.build === 1 ? 'semana' : 'semanas'} de construcción`);
  if (b.taper) parts.push(`${b.taper === 1 ? 'una' : 'dos'} de puesta a punto`);
  parts.push('la semana de carrera');
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}` : parts[0];
  const start = b.start > mondayOf(today) ? ` Hasta el ${fmt.dateShort(b.start)} sigues con tu temporada.` : '';
  const lm = weekShape(state.schedule).longMinutes;
  const long = d.longMax && lm && lm < d.longMax && b.build >= 2 ? ` Tu tirada larga sube hasta ${d.longMax} min.` : '';
  return `${left}: ${list}.${start}${long}`;
}

/** Hoja para fijar, cambiar o quitar el objetivo. */
export function openGoalSheet() {
  const state = getState();
  const today = todayKey();
  const cur = goalOf(state);
  const live = cur && cur.date >= today ? cur : null;
  const { min: minNew, max } = goalDateRange(today);
  // El día de la carrera aún puedes cambiar el tiempo objetivo: la fecha que ya tenías vale aunque sea hoy
  const keep = live?.date || null;
  const min = keep && keep < minNew ? keep : minNew;
  let dist = live?.distance || cur?.distance || '10k';
  let date = live?.date || addDays(mondayOf(addDays(today, 56)), 6);
  let timeRaw = live?.targetSec ? fmtGoalTime(live.targetSec) : '';
  let where = live?.where || cur?.where || 'calle';
  let sheetEl = null;

  const placeholder = (k) => ({ '5k': '25:00', '10k': '50:00', '15k': '1:15:00', '21k': '1:50:00' }[k] || '50:00');
  const hint = () => {
    const pred = safe(() => predictedFor(dist, state.levels, raceVamNow(state).vam), null);
    const sec = parseGoalTime(timeRaw, dist);
    const out = [];
    if (timeRaw && !sec) out.push(`<span class="pn-gsheet__err">Escribe el tiempo como ${placeholder(dist)}${dist === '21k' || dist === '15k' ? '' : ' (minutos y segundos)'}.</span>`);
    else if (sec) out.push(`Ritmo de carrera <b class="num">${esc(paceLine(Math.round(sec / goalDistance(dist).km)))}</b>.`);
    if (pred) out.push(`Previsión hoy: <b class="num">${fmtGoalTime(pred.fastSec)}–${fmtGoalTime(pred.slowSec)}</b>.`);
    return out.join(' ');
  };
  const planText = () => esc(goalPlanText(state, makeGoal({ distance: dist, date }, today, { keep }), today));
  const refresh = () => {
    if (!sheetEl) return;
    const h = sheetEl.querySelector('[data-goal-hint]');
    if (h) h.innerHTML = hint();
    const p = sheetEl.querySelector('[data-goal-plan]');
    if (p) p.textContent = goalPlanText(state, makeGoal({ distance: dist, date }, today, { keep }), today);
    const t = sheetEl.querySelector('#pn-goal-time');
    if (t) t.placeholder = `Opcional · ${placeholder(dist)}`;
  };

  const actions = [
    {
      label: live ? 'Guardar cambios' : 'Adaptar mi plan',
      kind: 'primary',
      onClick(close) {
        const sec = timeRaw ? parseGoalTime(timeRaw, dist) : null;
        if (timeRaw && !sec) {
          haptic('warning');
          toast(`Revisa el tiempo objetivo (por ejemplo, ${placeholder(dist)})`, { icon: 'info', kind: 'warning' });
          return;
        }
        if (!makeGoal({ distance: dist, date, targetSec: sec, where }, today, { keep })) {
          haptic('warning');
          toast('Elige una fecha entre mañana y dentro de un año', { icon: 'calendar', kind: 'warning' });
          return;
        }
        setState((d) => { setGoal(d, { distance: dist, date, targetSec: sec, where }, today); });
        haptic('success');
        close();
        toast(`Plan adaptado a tu ${goalDistance(dist).label}${where === 'cinta' ? ' en la cinta' : ''} del ${raceDateText(date)}`, { icon: 'flag', kind: 'success' });
      },
    },
  ];
  if (cur) {
    actions.push({
      label: 'Quitar objetivo',
      kind: 'destructive',
      async onClick(close) {
        const okd = await confirmDialog({ title: '¿Quitar el objetivo?', message: 'Tu plan vuelve a la temporada de siempre. Las sesiones hechas no cambian.', confirmText: 'Quitar', destructive: true });
        if (!okd) return;
        setState((d) => { clearGoal(d); });
        haptic('light');
        close();
        toast('Objetivo quitado', { icon: 'refresh' });
      },
    });
  }

  openSheet({
    title: live ? 'Tu objetivo' : 'Objetivo de carrera',
    cls: 'pn-gsheet',
    html: `<p class="pn-sheet__lead">Elige tu carrera y adaptamos las semanas que quedan: más ritmo de carrera, una puesta a punto al final y una semana suave antes del gran día. Tus horarios no cambian.</p>
      <div class="st-group">
        <div class="st-group__title">Distancia</div>
        ${segmented({ name: 'pn-goal-dist', options: GOAL_DISTANCES.map((d) => ({ value: d.key, label: d.label })), value: dist })}
      </div>
      <div class="st-group">
        <div class="st-group__title">Dónde la corres</div>
        ${segmented({ name: 'pn-goal-where', options: [{ value: 'calle', label: 'En la calle' }, { value: 'cinta', label: 'En la cinta' }], value: where })}
        <p class="st-note">En la cinta, el día de la carrera es una clase especial: salida, un arco en cada kilómetro y la meta con tu tiempo.</p>
      </div>
      <div class="st-group pn-gsheet__fields">
        <div class="list">
          <label class="list__row st-row"><span class="st-row__label"><span class="list__title">Fecha</span></span><input id="pn-goal-date" class="st-input st-time" type="date" min="${min}" max="${max}" value="${esc(date)}"></label>
          <label class="list__row st-row"><span class="st-row__label"><span class="list__title">Tiempo objetivo</span></span><input id="pn-goal-time" class="st-input" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="done" maxlength="8" placeholder="Opcional · ${placeholder(dist)}" value="${esc(timeRaw)}"></label>
        </div>
        <p class="st-note" data-goal-hint>${hint()}</p>
      </div>
      <p class="pn-gsheet__plan" data-goal-plan>${planText()}</p>`,
    actions,
    onMount(el) {
      sheetEl = el;
      el.addEventListener('change', (e) => {
        if (e.detail?.name === 'pn-goal-dist') { dist = String(e.detail.value); refresh(); return; }
        if (e.detail?.name === 'pn-goal-where') { where = e.detail.value === 'cinta' ? 'cinta' : 'calle'; return; }
        if (e.target?.id === 'pn-goal-date' && e.target.value) { date = e.target.value; refresh(); }
      });
      el.addEventListener('input', (e) => {
        if (e.target?.id === 'pn-goal-time') {
          // el teclado numérico del iPhone no tiene «:»: se teclean las cifras y los dos puntos se ponen solos
          const typed = typedGoalTime(e.target.value);
          if (e.target.value !== typed) e.target.value = typed;
          timeRaw = typed;
          refresh();
        }
        if (e.target?.id === 'pn-goal-date' && e.target.value) { date = e.target.value; refresh(); }
      });
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target?.id === 'pn-goal-time') { e.preventDefault(); e.target.blur(); }
      });
    },
  });
}

/* ── Plan hablado: «Cuéntale a tu coach» (IA del iPhone → js/training/plan-intent.js → confirmar) ── */
function askCoachHtml() {
  return `<form class="card pn-ask" data-ask-coach autocomplete="off">
    <label class="pn-ask__lbl" for="pn-ask-in">Cuéntale a tu coach</label>
    <div class="pn-ask__row">
      <input id="pn-ask-in" class="field pn-ask__in" type="text" maxlength="160" enterkeyhint="send"
        placeholder="Dime qué necesitas…">
      <button type="submit" class="btn btn--primary pn-ask__go" aria-label="Enviar">${icon('chevron-right', 18)}</button>
    </div>
    <p class="pn-ask__hint">Por ejemplo: «esta semana tengo poco tiempo» o «mueve lo del jueves al viernes». La IA de tu iPhone lo entiende y tú confirmas antes de cambiar nada.</p>
  </form>`;
}

function view(state, monday, today, first) {
  const ci = safe(() => cycleInfo(state, monday), null);
  const days = safe(() => planWeek(state, monday), null);
  const startMonday = state.plan?.startDate ? mondayOf(state.plan.startDate) : mondayOf(today);
  const curMonday = mondayOf(today);
  const minMonday = daysBetween(startMonday, curMonday) >= 0 ? startMonday : curMonday;
  const canPrev = daysBetween(minMonday, monday) > 0;
  const canNext = daysBetween(curMonday, monday) < MAX_WEEKS_AHEAD * 7;

  if (!Array.isArray(days) || days.length !== 7) {
    return `${weekHeader(monday, ci, canPrev, canNext, monday === curMonday)}
      ${emptyState({ icon: 'calendar', title: 'No hemos podido preparar la semana', text: 'Revisa tus ajustes de semana en Perfil e inténtalo de nuevo.', action: '<button type="button" class="btn btn--secondary" data-href="#/settings/week">Ajustes de semana</button>' })}`;
  }

  const si = seasonOf(state, monday);
  let testNote = '';
  const testDay = days.find((d) => d.kind === 'test' || d.workout?.isTest);
  if (testDay) {
    testNote = `<div class="card pn-note">${icon('gauge', 20)}<p><b>Semana de test.</b> Test VAM el ${esc(dayName(testDay.date))} ${parseKey(testDay.date).getDate()}: recalcula tus cuatro velocidades. Los días de alrededor son suaves.</p></div>`;
  } else if (ci?.isDeload && (!ci.goal || ci.goal.stage === 'build')) {
    testNote = `<div class="card pn-note">${icon('leaf', 20)}<p><b>Semana de descarga.</b> Menos carga (sobre un 65 %) para asimilar el trabajo del bloque y llegar fresco al siguiente.</p></div>`;
  } else if (monday === curMonday) {
    const nt = safe(() => nextTestDate(state, today), null);
    if (nt) {
      const inDays = daysBetween(today, nt);
      if (inDays > 0) testNote = `<div class="list pn-next"><div class="list__row">${icon('target', 20)}<span class="list__title">Próximo test VAM</span><span class="list__value">${esc(fmt.dateShort(nt))} · <span class="num">${inDays}</span> ${inDays === 1 ? 'día' : 'días'}</span></div></div>`;
    }
  }

  const block = si || ci ? `<div class="card pn-block">${seasonBlock(si)}${cycleBar(ci)}</div>` : '';
  return `
    ${weekHeader(monday, ci, canPrev, canNext, monday === curMonday)}
    ${monday === curMonday && aiAvailable() ? askCoachHtml() : ''}
    ${goalCardHtml(state, today)}
    ${block}
    ${weekSummary(days)}
    ${monday === curMonday ? focusRowHtml(state) : ''}
    ${testNote}
    <p class="pn-hint">${icon('drag', 15)}<span>Mantén pulsado un día y arrástralo sobre otro para intercambiarlos.</span></p>
    <ol class="pn-days${first ? ' stagger' : ''}" aria-label="Días de la semana">${days.map((d, i) => dayRow(d, today, i, createdKeyOf(state), state)).join('')}</ol>
    ${seasonCal(state, monday)}
    <div class="pn-actions">
      <button type="button" class="btn btn--secondary btn--block btn--lg" data-ics>${icon('calendar', 20)} Añadir al calendario</button>
      <p class="pn-foot">Exporta las próximas 4 semanas a las ${esc(state.schedule?.reminderTime || '07:00')}, con aviso 10 minutos antes.</p>
    </div>`;
}

/* ───────────── Arrastrar para intercambiar ───────────── */

function scrollerOf(el) {
  let n = el;
  while (n && n !== document.body) {
    const oy = getComputedStyle(n).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight) return n;
    n = n.parentElement;
  }
  return document.scrollingElement || document.documentElement;
}

function createDrag(root, { onSwap }) {
  const LONG_MS = 380;
  const SLOP = 9;
  let pending = null;
  let drag = null;
  let raf = 0;
  let lastY = 0;
  let scroller = null;
  let suppress = false; // bloquea el click que sigue a un arrastre o pulsación larga

  const isDoc = () => scroller === document.scrollingElement || scroller === document.documentElement;
  const scrollTop = () => (isDoc() ? window.scrollY : scroller.scrollTop);
  const scrollBy = (v) => (isDoc() ? window.scrollBy(0, v) : (scroller.scrollTop += v));

  function cancelPending() {
    if (!pending) return;
    clearTimeout(pending.timer);
    pending.card.classList.remove('is-pressing');
    pending = null;
  }

  function onDown(e) {
    if (drag || pending) return;
    suppress = false;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const card = e.target.closest('.pn-card[data-date]');
    if (!card || e.target.closest('.pn-card__more')) return;
    pending = { card, id: e.pointerId, x: e.clientX, y: e.clientY, timer: setTimeout(lift, LONG_MS) };
    card.classList.add('is-pressing');
  }

  function lift() {
    const p = pending;
    pending = null;
    if (!p || !p.card.isConnected) return;
    p.card.classList.remove('is-pressing');
    suppress = true;
    if (p.card.classList.contains('is-locked')) {
      haptic('warning');
      p.card.classList.add('is-shake');
      setTimeout(() => p.card.classList.remove('is-shake'), 420);
      return;
    }
    scroller = scrollerOf(root);
    const list = [...root.querySelectorAll('.pn-card[data-date]')].map((el) => ({
      el, date: el.dataset.date, locked: el.classList.contains('is-locked'), rect: el.getBoundingClientRect(),
    }));
    const self = list.find((c) => c.el === p.card);
    drag = { card: p.card, date: p.card.dataset.date, id: p.id, startY: p.y, startScroll: scrollTop(), list, self, target: null };
    try {
      p.card.setPointerCapture(p.id);
    } catch {
      /* el puntero ya no está activo */
    }
    p.card.classList.add('is-lifted');
    p.card.closest('.pn-day')?.classList.add('is-active');
    root.classList.add('is-dragging');
    haptic('medium');
    move(p.y);
    raf = requestAnimationFrame(tick);
  }

  function move(y) {
    lastY = y;
    const dy = y - drag.startY + (scrollTop() - drag.startScroll);
    drag.card.style.transform = `translate3d(0, ${dy}px, 0) scale(1.035)`;
    const center = drag.self.rect.top + drag.self.rect.height / 2 + dy;
    let target = null;
    for (const c of drag.list) {
      if (c === drag.self) continue;
      if (center >= c.rect.top - 6 && center <= c.rect.bottom + 6) {
        target = c;
        break;
      }
    }
    if (target !== drag.target) {
      drag.target?.el.classList.remove('is-drop-target', 'is-drop-blocked');
      if (target) {
        target.el.classList.add(target.locked ? 'is-drop-blocked' : 'is-drop-target');
        haptic('selection');
      }
      drag.target = target;
    }
  }

  // Desplazamiento automático cerca de los bordes (bajo la cabecera / sobre la tab bar).
  // Bordes medidos de la ventana real (navbar y tab bar), y solo tras mover el dedo: en horizontal
  // (440 px de alto) una tarjeta levantada cerca del borde ya no se desplaza sola.
  function edges() {
    const vh = window.innerHeight;
    const scr = root.closest('.screen');
    // La barra compacta es la parte fija (sticky) de la cabecera; .navbar puede medir 0
    const bars = [scr?.querySelector('.navbar__compact'), scr?.querySelector('.navbar')].filter(Boolean);
    const navB = Math.max(0, ...bars.map((b) => b.getBoundingClientRect().bottom));
    const tab = document.getElementById('tabbar');
    const tabR = tab && getComputedStyle(tab).display !== 'none' ? tab.getBoundingClientRect() : null;
    const tabT = tabR && tabR.height > 0 && tabR.top < vh ? tabR.top : vh;
    const zone = Math.min(56, Math.max(28, (tabT - navB) * 0.14));
    return { top: navB + zone, bottom: tabT - zone };
  }

  function tick() {
    if (!drag) return;
    if (!drag.moved && Math.abs(lastY - drag.startY) > SLOP) drag.moved = true;
    if (!drag.edges) drag.edges = edges();
    const { top: topEdge, bottom: bottomEdge } = drag.edges;
    let v = 0;
    if (drag.moved) {
      if (lastY < topEdge) v = -Math.min(18, (topEdge - lastY) / 5 + 2);
      else if (lastY > bottomEdge) v = Math.min(18, (lastY - bottomEdge) / 5 + 2);
    }
    if (v) {
      const before = scrollTop();
      scrollBy(v);
      if (scrollTop() !== before) move(lastY);
    }
    raf = requestAnimationFrame(tick);
  }

  function onMove(e) {
    if (pending && e.pointerId === pending.id) {
      if (Math.hypot(e.clientX - pending.x, e.clientY - pending.y) > SLOP) cancelPending();
      return;
    }
    if (drag && e.pointerId === drag.id) {
      e.preventDefault();
      move(e.clientY);
    }
  }

  function onUp(e) {
    if (pending && e.pointerId === pending.id) {
      cancelPending();
      return;
    }
    if (drag && e.pointerId === drag.id) {
      suppress = true;
      drop(e.type === 'pointerup');
    }
  }

  function drop(ok) {
    cancelAnimationFrame(raf);
    const d = drag;
    drag = null;
    root.classList.remove('is-dragging');
    d.target?.el.classList.remove('is-drop-target', 'is-drop-blocked');
    try {
      d.card.releasePointerCapture(d.id);
    } catch {
      /* nada */
    }
    const t = d.target;
    if (ok && t && !t.locked) {
      haptic('success');
      const commit = () => onSwap(d.date, t.date);
      if (reducedMotion()) {
        commit();
        return;
      }
      const delta = t.rect.top - d.self.rect.top;
      d.card.classList.add('is-settling');
      t.el.classList.add('is-settling', 'is-swapping');
      d.card.style.transform = `translate3d(0, ${delta}px, 0) scale(1)`;
      t.el.style.transform = `translate3d(0, ${-delta}px, 0)`;
      setTimeout(commit, 330);
      return;
    }
    if (ok && t && t.locked) {
      haptic('warning');
      toast(t.el.dataset.kind === 'race' ? 'El día de la carrera no se mueve' : 'Ese día ya está hecho: no se puede cambiar', { icon: t.el.dataset.kind === 'race' ? 'flag' : 'lock' });
    }
    d.card.classList.add('is-settling');
    d.card.style.transform = '';
    setTimeout(() => {
      d.card.classList.remove('is-lifted', 'is-settling');
      d.card.closest('.pn-day')?.classList.remove('is-active');
    }, 340);
  }

  const onTouchMove = (e) => {
    if (drag) e.preventDefault();
  };
  const onContext = (e) => {
    if (e.target.closest('.pn-card')) e.preventDefault();
  };

  root.addEventListener('pointerdown', onDown);
  root.addEventListener('pointermove', onMove, { passive: false });
  root.addEventListener('pointerup', onUp);
  root.addEventListener('pointercancel', onUp);
  root.addEventListener('touchmove', onTouchMove, { passive: false });
  root.addEventListener('contextmenu', onContext);

  return {
    get active() {
      return !!drag || !!pending;
    },
    shouldSuppressClick() {
      const s = suppress;
      suppress = false;
      return s;
    },
    destroy() {
      cancelPending();
      cancelAnimationFrame(raf);
      drag = null;
      root.removeEventListener('pointerdown', onDown);
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerup', onUp);
      root.removeEventListener('pointercancel', onUp);
      root.removeEventListener('touchmove', onTouchMove);
      root.removeEventListener('contextmenu', onContext);
    },
  };
}

/* ───────────── Menú ⋯ ───────────── */

/** Duración a mano de una clase del plan: de 5 en 5 min (js/training/duration-choices.js). La usan Plan y Hoy. */
export async function chooseDuration(day) {
  const cur = mins(day.workout) || day.minutes;
  const opts = safe(() => durationChoices(day.templateId, cur), []);
  if (opts.length < 2) {
    toast('Esta clase tiene duración fija. Prueba «Cambiar clase».', { icon: 'info' });
    return;
  }
  const v = await actionSheet({
    title: '¿Cuánto tiempo tienes?',
    options: opts.map((m) => ({ label: `${m} min${m === cur ? ' · actual' : ''}`, value: m, icon: m === cur ? 'check' : 'timer' })),
  });
  if (v == null || Number(v) === cur) return;
  setState((d) => {
    setDayMinutes(d, day, Number(v));
  });
  haptic('success');
  toast(`${capitalize(dayName(day.date))}: ${v} min`, { icon: 'timer' });
}

/** «Tengo más tiempo»: hasta 60 min siempre, cualquier día; si tu clase no llega, dice por cuál la cambia. La usan Plan y Hoy. */
export async function chooseMoreTime(day) {
  const opts = safe(() => moreTimeOptions(getState(), day), []);
  if (!opts.length) return;
  const i = await actionSheet({
    title: `¿Cuánto tiempo tienes ${dayWhen(day.date)}?`,
    options: opts.map((o, n) => ({ label: o.same ? `${o.minutes} min` : `${o.minutes} min · ${o.title}`, value: String(n), icon: o.same ? 'timer' : 'shuffle' })),
  });
  const o = i == null ? null : opts[Number(i)];
  if (!o) return;
  setState((d) => {
    applyMoreTime(d, day, o);
  });
  haptic('success');
  toast(`${capitalize(dayName(day.date))}: ${o.same ? '' : `${o.title}, `}${o.minutes} min`, { icon: 'timer', kind: 'success' });
}

/** «hoy», «mañana» o «el jueves» */
function dayWhen(key) {
  const rel = fmt.relativeDay(key);
  return rel === 'Hoy' || rel === 'Mañana' ? rel.toLowerCase() : `el ${fmt.weekdayName(weekdayOf(key))}`;
}

async function chooseMoveTarget(day, onSwap) {
  const state = getState();
  const monday = mondayOf(day.date);
  const opts = [];
  for (let i = 0; i < 7; i++) {
    const key = addDays(monday, i);
    if (key === day.date) continue;
    const other = safePlanDay(state, key);
    if (other.status === 'done') continue;
    const what = other.workout && other.kind !== 'rest' ? other.workout.title : 'Descanso';
    opts.push({
      label: `${capitalize(fmt.weekdayName(weekdayOf(key)))} ${parseKey(key).getDate()} · ${what}`,
      value: key,
      icon: other.kind === 'rest' ? 'moon' : 'calendar',
    });
  }
  if (!opts.length) {
    toast('No quedan días libres esta semana', { icon: 'info' });
    return;
  }
  const v = await actionSheet({ title: `Intercambiar el ${dayName(day.date)} con…`, options: opts });
  if (v) onSwap(day.date, v);
}

/* ───────────── Mundo ruta de un día (js/training/route-class.js) ─────────────
   Las rutas reales que ofrece el iPhone (finales de maratón…) se pueden poner en un día: esa clase se corre por la
   ruta, con su mapa y su desnivel. Se guarda en plan.routeDays[fecha] = id; el reproductor lo lee con ?date=. */
const routeOfDay = (state, date) => {
  const id = state?.plan?.routeDays?.[date];
  return id ? loadCatalog().find((r) => r.id === id) || null : null;
};

function routeChip(day) {
  const r = day.status === 'done' ? null : routeOfDay(getState(), day.date);
  return r ? `<span class="br-chip br-chip--route" title="${esc(r.name)}">${icon('route', 11)} ${esc(r.name.split(' · ')[0])}</span>` : '';
}

async function chooseDayRoute(date) {
  const routes = loadCatalog();
  const cur = getState().plan?.routeDays?.[date] || '';
  const opts = routes.map((r) => ({ label: `${r.name} · ${fmt.dec1(r.km)} km`, value: r.id, icon: cur === r.id ? 'check' : 'route' }));
  if (cur) opts.push({ label: 'Sin ruta (mundo de siempre)', value: '__none', icon: 'close' });
  const v = await actionSheet({ title: 'Correr este día por una ruta', options: opts });
  if (!v) return;
  setState((d) => {
    if (!d.plan || typeof d.plan !== 'object') d.plan = { startDate: null, overrides: {} };
    const rd = d.plan.routeDays && typeof d.plan.routeDays === 'object' ? d.plan.routeDays : {};
    if (v === '__none') delete rd[date];
    else rd[date] = v;
    // fuera las de días pasados (no crecen sin fin)
    const today = todayKey();
    for (const k of Object.keys(rd)) if (k < today) delete rd[k];
    d.plan.routeDays = rd;
  });
  haptic('light');
  const r = routes.find((x) => x.id === v);
  toast(v === '__none' ? `${capitalize(dayName(date))}: sin ruta` : `${capitalize(dayName(date))}: por ${r?.name || 'la ruta'}`, { icon: 'route' });
}

async function openDayMenu(date, onSwap) {
  const state = getState();
  const day = safePlanDay(state, date);
  const w = day.workout;
  const opts = [];
  if (day.race && day.status !== 'done') {
    openGoalSheet();
    return;
  }
  if (day.status === 'done') {
    if (day.session?.id) opts.push({ label: 'Ver resumen', value: 'summary', icon: 'chart' });
    if (w) opts.push({ label: 'Ver clase', value: 'view', icon: 'eye' });
  } else {
    if (w && day.kind !== 'rest') opts.push({ label: 'Ver clase', value: 'view', icon: 'eye' });
    opts.push({ label: day.kind === 'rest' ? 'Entrenar este día' : 'Cambiar clase', value: 'change', icon: 'shuffle' });
    if (date >= todayKey() && safe(() => canMoreTime(day), false)) opts.push({ label: 'Tengo más tiempo', value: 'more', icon: 'plus' });
    if (w && day.kind !== 'rest' && !w.isTest) opts.push({ label: 'Duración…', value: 'duration', icon: 'timer' });
    if (w && day.kind !== 'rest' && worldEligible(w) && loadCatalog().length) {
      const r = routeOfDay(state, date);
      opts.push({ label: r ? `Ruta: ${r.name}…` : 'Correr por una ruta real…', value: 'route', icon: 'route' });
    }
    opts.push({ label: 'Mover a…', value: 'move', icon: 'drag' });
    if (day.kind === 'rest') {
      if (day.isOverride) opts.push({ label: 'Quitar descanso', value: 'unrest', icon: 'bolt' });
    } else {
      opts.push({ label: 'Marcar descanso', value: 'rest', icon: 'moon' });
    }
    if (day.isOverride) opts.push({ label: 'Restablecer día', value: 'reset', icon: 'refresh', destructive: true });
  }
  if (!opts.length) return;
  const v = await actionSheet({ title: capitalize(fmt.dateLong(date)), options: opts });
  switch (v) {
    case 'summary':
      navigate(`#/summary/${encodeURIComponent(day.session.id)}`);
      break;
    case 'view':
      navigate(`#/workout/${idHref(w.id)}?date=${date}&from=plan`);
      break;
    case 'change':
      openSwapSheet(date);
      break;
    case 'more':
      chooseMoreTime(day);
      break;
    case 'duration':
      chooseDuration(day);
      break;
    case 'route':
      chooseDayRoute(date);
      break;
    case 'move':
      chooseMoveTarget(day, onSwap);
      break;
    case 'rest':
      setState((d) => {
        setDayOverride(d, date, { rest: true });
      });
      haptic('light');
      toast(`${capitalize(dayName(date))}: descanso`, { icon: 'moon' });
      break;
    case 'unrest':
    case 'reset':
      setState((d) => {
        clearDayOverride(d, date);
      });
      haptic('light');
      toast(v === 'reset' ? 'Día restablecido' : 'Descanso quitado', { icon: 'refresh' });
      break;
    default:
      break;
  }
}

/* ───────────── Pantalla ───────────── */

export function mount(el, { query } = {}) {
  const today0 = todayKey();
  const qd = query?.date && /^\d{4}-\d{2}-\d{2}$/.test(query.date) ? query.date : null;
  let monday = mondayOf(qd || today0);
  let first = true;
  let dirty = false;

  el.innerHTML = `${navBar({
    title: 'Mi plan',
    large: true,
    right: `<button type="button" class="btn-icon" data-ics aria-label="Añadir al calendario">${icon('calendar', 22)}</button>`,
  })}<div class="container pn"></div>`;
  const root = el.querySelector('.pn');
  const cleanupHeader = enableCollapsingHeader(el);
  ensureSeasonStyles();

  const onSwap = (a, b) => {
    setState((d) => {
      swapDays(d, a, b);
    });
    toast(`Intercambiado: ${dayName(a)} ⇄ ${dayName(b)}`, { icon: 'shuffle', kind: 'success' });
  };
  const drag = createDrag(root, { onSwap });

  function render() {
    if (drag.active) {
      dirty = true;
      return;
    }
    dirty = false;
    const state = getState();
    root.innerHTML = view(state, monday, todayKey(), first);
    first = false;
  }

  function changeWeek(delta) {
    const cur = mondayOf(todayKey());
    monday = delta === 0 ? cur : addDays(monday, delta * 7);
    haptic('selection');
    render();
  }

  async function exportIcs(btn) {
    if (btn) btn.disabled = true;
    try {
      const res = await exportPlanToCalendar(getState());
      if (res?.cancelled) return;
      if (res?.ok) {
        haptic('success');
        toast(res.method === 'share' ? `${res.events} entrenamientos listos para tu Calendario` : 'Calendario descargado · ábrelo para añadirlo', { icon: 'calendar', kind: 'success' });
      } else {
        toast('No se pudo exportar el calendario', { icon: 'info', kind: 'error' });
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function openCard(card) {
    const date = card.dataset.date;
    const id = card.dataset.id;
    if (card.dataset.kind === 'race') {
      haptic('light');
      openGoalSheet();
      return;
    }
    if (id && card.dataset.kind !== 'rest') {
      haptic('light');
      navigate(`#/workout/${idHref(id)}?date=${date}&from=plan`);
    } else {
      openDayMenu(date, onSwap);
    }
  }

  const onClick = (e) => {
    if (e.target.closest('.pn-card') && drag.shouldSuppressClick()) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const wk = e.target.closest('[data-week]');
    if (wk && !wk.disabled) return changeWeek(Number(wk.dataset.week));
    const ics = e.target.closest('[data-ics]');
    if (ics) return exportIcs(ics);
    if (e.target.closest('[data-focus-open]')) {
      e.preventDefault();
      haptic('light');
      setState((d) => { d.ui = d.ui || {}; d.ui.progressTab = 'review'; });
      navigate('#/progress');
      return;
    }
    if (e.target.closest('[data-goal-edit]')) {
      haptic('light');
      return openGoalSheet();
    }
    const more = e.target.closest('[data-more]');
    if (more) {
      haptic('light');
      return openDayMenu(more.dataset.more, onSwap);
    }
    const card = e.target.closest('.pn-card[data-date]');
    if (card) openCard(card);
  };
  const onKey = (e) => {
    const card = e.target.closest?.('.pn-card[data-date]');
    if (!card || e.target !== card) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openCard(card);
    }
  };
  // Tras soltar, repinta si hubo cambios del store durante el arrastre.
  const onPointerEnd = () => setTimeout(() => dirty && render(), 400);

  // Plan hablado
  const onAsk = async (e) => {
    const form = e.target.closest?.('[data-ask-coach]');
    if (!form) return;
    e.preventDefault();
    const input = form.querySelector('input');
    const text = String(input?.value || '').trim();
    if (!text || form.dataset.busy) return;
    form.dataset.busy = '1';
    form.classList.add('is-busy');
    haptic('light');
    const today = todayKey();
    const week = safe(() => planWeek(getState(), mondayOf(today)), []).filter((d) => d.date >= today);
    const next = safe(() => planWeek(getState(), addDays(mondayOf(today), 7)), []);
    const days = [...week, ...next].slice(0, 10);
    const out = await aiRequest('planIntent', {
      text, today,
      week: days.map((d) => ({ dayKey: d.date, weekday: dayName(d.date), status: d.status, title: d.workout?.title || (d.kind === 'rest' ? 'Descanso' : ''), minutes: d.minutes || 0 })),
    });
    delete form.dataset.busy;
    form.classList.remove('is-busy');
    if (!out) { toast('Tu coach no ha podido responder ahora. Prueba de nuevo o cambia el día a mano.', { icon: 'info' }); return; }
    const changes = safe(() => planChanges(getState(), out, today, days, { alternativesFor, getTemplate, setDayOverride, swapDays }), []);
    const reply = String(out.reply || '').slice(0, 240);
    if (!changes.length) { toast(reply || 'No hay nada que cambiar en tu plan con eso.', { icon: 'info', duration: 4200 }); return; }
    openSheet({
      title: 'Propuesta de tu coach',
      html: `${reply ? `<p class="pn-ask__reply">${esc(reply)}</p>` : ''}<div class="list">${changes.map((c) => `<div class="list__row"><span class="list__title">${esc(capitalize(c.text)).replace(/(\S+ → \S+(?: min)?)$/, '<span class="nowrap">$1</span>')}</span></div>`).join('')}</div>`,
      actions: [
        { label: 'Cancelar', kind: 'secondary', onClick: (close) => close?.() },
        { label: 'Aplicar', kind: 'primary', onClick: (close) => {
          setState((d) => { for (const c of changes) c.apply(d); });
          haptic('success');
          if (input) input.value = '';
          close?.();
          toast('Plan actualizado', { icon: 'check' });
        } },
      ],
    });
  };
  el.addEventListener('submit', onAsk, true);
  el.addEventListener('click', onClick, true);
  el.addEventListener('keydown', onKey);
  root.addEventListener('pointerup', onPointerEnd);

  render();
  const unsub = subscribe(render);

  return () => {
    unsub?.();
    drag.destroy();
    cleanupHeader?.();
    el.removeEventListener('click', onClick, true);
    el.removeEventListener('submit', onAsk, true);
    el.removeEventListener('keydown', onKey);
    root.removeEventListener('pointerup', onPointerEnd);
  };
}
