// BestRunning · «Hoy»: saludo, tira semanal, clase del día, velocidades, semana, ciclo y consejo del coach.
import { getState, setState, subscribe } from '../core/store.js';
import { navigate } from '../core/router.js';
import { haptic } from '../core/haptics.js';
import {
  icon, navBar, enableCollapsingHeader, intensityDots, profileChart, ring, openSheet, sectionHeader, emptyState, stat,
  photo, categoryPhotoName,
} from '../ui/components.js';
import { planWeek, planDay, cycleInfo, nextTestDate, CYCLE_WEEKS } from '../training/planner.js';
import { weekShape } from '../training/week-shape.js';
import { CATEGORIES, templatesFor, getTemplate } from '../training/templates.js';
import { buildWorkout } from '../training/generator.js';
import * as progression from '../training/progression.js';
import * as stats from '../training/stats.js';
import { ZONES, LEVEL_KEYS, levelReference, levelReferenceLabel, raceVamNow } from '../training/levels.js';
import {
  todayKey, addDays, mondayOf, parseKey, daysBetween, weekdayOf, fmt, esc, capitalize, hashStr, round1,
} from '../core/utils.js';
import {
  openSwapSheet, seasonOf, seasonLine, seasonChips, sessionsOn, sessionRow, ensureSeasonStyles, eventIntro, altItem, chooseDuration, chooseMoreTime,
} from './plan.js';
import { eventOn } from '../training/season.js';
import { goalStatus, fmtGoalTime, paceText } from '../training/goal.js';
import { raceSpeedFor, raceWorkoutId } from '../training/race.js';
import { readiness } from '../training/readiness.js';
import { dayState, planFix, applyFix, undoFix, fixOn } from '../training/day-fix.js';
import { BONUS_MINUTES, bonusOffer, bonusPick } from '../training/bonus.js';
import { diagMark } from '../core/diag.js';
import { syncFocus } from '../training/focus-sync.js';
import { durationChoices, canMoreTime } from '../training/duration-choices.js';
import { cachedHealthMetrics, fetchHealthMetrics, syncPlanDays } from '../integrations/ai.js';

const INSTALL_KEY = 'br.td.installDismissed';

/* ───────────── Utilidades privadas ───────────── */

function safe(fn, fallback) {
  try {
    const v = fn();
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

const catName = (c) => CATEGORIES[c]?.name || 'Clase';
const enc = (id) => encodeURIComponent(id);
/** Minutos nominales (en el test VAM totalSec es el máximo teórico hasta la velocidad tope de la cinta). */
const mins = (w) => w?.minutes || Math.round((w?.totalSec || 0) / 60);

function greeting(name, d = new Date()) {
  const h = d.getHours();
  const g = h >= 5 && h < 13 ? 'Buenos días' : h >= 13 && h < 21 ? 'Buenas tardes' : 'Buenas noches';
  const n = String(name || '').trim().split(/\s+/)[0];
  return n ? `${g}, ${n}` : g;
}

function isStandalone() {
  try {
    return (
      navigator.standalone === true ||
      matchMedia('(display-mode: standalone)').matches ||
      document.documentElement.classList.contains('is-standalone')
    );
  } catch {
    return false;
  }
}

function installDismissed() {
  try {
    return localStorage.getItem(INSTALL_KEY) === '1';
  } catch {
    return false;
  }
}

function dismissInstall() {
  try {
    localStorage.setItem(INSTALL_KEY, '1');
  } catch {
    /* almacenamiento no disponible: se ocultará solo en esta visita */
  }
}

function fallbackWeek(days) {
  const train = days.filter((d) => d.workout && d.kind !== 'rest');
  const done = days.filter((d) => d.status === 'done' && d.session);
  return {
    doneSessions: done.length,
    plannedSessions: train.length,
    minutes: Math.round(done.reduce((a, d) => a + (d.session.elapsedSec || 0), 0) / 60),
    plannedMinutes: Math.round(train.reduce((a, d) => a + (d.workout.totalSec || 0), 0) / 60),
    km: done.reduce((a, d) => a + (d.session.distanceKm || 0), 0),
  };
}

const REST_LINES = [
  'El cuerpo mejora mientras descansa. Estira 10 minutos, hidrátate y duerme bien.',
  'Hoy no se corre: se asimila. Mañana volverás con las piernas frescas.',
  'Descansar también es entrenar. Un paseo suave y a dormir pronto.',
  'Tus músculos se están reconstruyendo más fuertes. Dales el día.',
  'Recargar pilas es parte del plan. Movilidad suave y mucha agua.',
];

const DONE_LINES = ['¡Así se hace!', 'Otro paso más en tu forma.', 'Cumplido y con nota.', 'Hoy has sumado. Disfrútalo.'];

/* ───────────── Bloques ───────────── */

/** Estado para pintar: los días anteriores a empezar a usar la app no cuentan como «no realizados». */
function viewStatus(day, state) {
  const st = day.status || (day.kind === 'rest' ? 'rest' : 'upcoming');
  if (st !== 'missed' || !state.createdAt) return st;
  const c = new Date(state.createdAt);
  return !Number.isNaN(c.getTime()) && day.date < todayKey(c) ? 'before' : st;
}

function weekStrip(days, today, selected, state) {
  const cells = days.map((d) => {
    const isToday = d.date === today;
    const st = viewStatus(d, state);
    const train = !!(d.workout && d.kind !== 'rest');
    const num = parseKey(d.date).getDate();
    const wd = d.weekday || weekdayOf(d.date);
    const what = train ? d.workout.title : d.race ? `tu carrera de ${d.race.label}` : 'descanso';
    const stLabel = { done: 'hecho', missed: 'no realizado', today: 'hoy', upcoming: 'pendiente', rest: '', before: '' }[st] || '';
    const label = `${capitalize(fmt.weekdayName(wd))} ${num}: ${what}${stLabel ? ', ' + stLabel : ''}`;
    return `<button type="button" class="td-day st-${st}${train ? ' has-train' : ''}${d.race ? ' is-race' : ''}${isToday ? ' is-today' : ''}${d.date === selected ? ' is-selected' : ''}"
        data-day="${d.date}" aria-pressed="${d.date === selected}" aria-label="${esc(label)}">
      <span class="td-day__wd">${fmt.weekdayShort(wd)}</span>
      <span class="td-day__mark num">${num}</span>
      <span class="td-day__dot" aria-hidden="true"></span>
    </button>`;
  });
  return `<div class="td-strip" role="group" aria-label="Tu semana">${cells.join('')}</div>`;
}

/** Cifra blanca + unidad gris (fila meta de la tarjeta de hoy). */
const metaNum = (v, u) => `<span class="td-meta__item"><b class="num">${v}</b> ${u}</span>`;

function trainHero(day, state, today, animate) {
  const w = day.workout;
  const rel = fmt.relativeDay(day.date, today);
  const missed = viewStatus(day, state) === 'missed';
  const isTest = day.kind === 'test' || w.isTest;
  const status = missed
    ? '<span class="td-hero__status is-missed">No realizada</span>'
    : isTest
      ? '<span class="td-hero__status">Test VAM</span>'
      : day.isOverride
        ? `<span class="td-hero__status">${day.auto ? 'Ajustada' : 'Editada'}</span>`
        : day.event
          ? `<span class="td-hero__status is-event">${icon('star', 12)} ${esc(day.event.name || 'Especial')}</span>`
          : day.surprise
            ? '<span class="td-hero__status">Sorpresa</span>'
            : day.focus
              ? '<span class="td-hero__status is-event">Tu enfoque</span>'
              : '';
  const intro = day.intro || w.intro || '';
  const play = `#/play/${enc(w.id)}?date=${day.date}`;
  const detail = `#/workout/${enc(w.id)}?date=${day.date}&from=today`;
  // Los minutos se tocan: si la clase admite otra duración, abren «¿Cuánto tiempo tienes?» (de 5 en 5 min)
  const canDur = !isTest && safe(() => durationChoices(day.templateId, mins(w)).length > 1, false);
  const meta = [
    canDur
      ? `<button type="button" class="td-meta__item td-meta__dur" data-dur="${day.date}" aria-label="${esc(`Duración: ${mins(w)} minutos. Cambiar`)}"><b class="num">${mins(w)}</b> min${icon('chevron-down', 13)}</button>`
      : metaNum(mins(w), 'min'),
    w.estDistanceKm ? metaNum(`~${fmt.dec1(w.estDistanceKm)}`, 'km') : '',
    w.estKcal ? metaNum(fmt.int(w.estKcal), 'kcal') : '',
  ].filter(Boolean).join('<span class="td-meta__sep" aria-hidden="true">·</span>');
  const goLabel = missed ? 'Hacerla ahora' : 'Empezar';
  // «Tengo más tiempo» (festivos…): hoy o cualquier día que venga, siempre hasta 60 min aunque tu clase no llegue
  const canMore = day.date >= today && safe(() => canMoreTime(day), false);
  // Cabecera con la foto de su categoría (cada tipo de clase la suya), que se acerca muy despacio, y velo inferior:
  // el título blanco siempre legible; el perfil, debajo. Sin vídeo: no debe tocar la sesión de audio del iPhone.
  return `<article class="card td-hero td-hero--photo${animate ? ' td-hero--in' : ''}">
    <div class="td-hero__media">
      ${photo(categoryPhotoName(w.category), { cls: 'td-hero__img td-hero__live', eager: true })}
      <div class="td-hero__top">
        <span class="eyebrow">${esc(rel)} · ${esc(catName(w.category))}</span>
        ${status}
      </div>
      <h2 class="td-hero__title">${esc(w.title)}</h2>
      ${w.subtitle || w.focus ? `<p class="td-hero__sub">${esc(w.subtitle || w.focus)}</p>` : ''}
    </div>
    ${intro ? `<p class="td-hero__intro">${esc(intro)}</p>` : ''}
    <div class="td-meta">${meta}<span class="spacer"></span><span class="td-meta__dots">${intensityDots(w.intensity || 1)}</span></div>
    <button type="button" class="td-hero__chart" data-href="${detail}" aria-label="Ver la estructura de la clase">${profileChart(w.segments || [], { height: 64, levels: state.levels })}</button>
    <div class="td-hero__actions">
      <button type="button" class="btn btn--primary btn--lg td-go" data-href="${play}" aria-label="${esc(`${goLabel}: ${w.title}`)}">${icon('play', 18)}<span>${goLabel}</span></button>
      <button type="button" class="btn btn--secondary btn--lg td-view" data-href="${detail}">Ver clase</button>
      <button type="button" class="btn-icon td-swap" data-swap="${day.date}" aria-label="Cambiar clase o moverla a otro día">${icon('shuffle', 20)}</button>
    </div>
    ${canMore ? `<button type="button" class="btn btn--secondary btn--block td-more-time" data-more-time="${day.date}">${icon('timer', 18)}<span>Tengo más tiempo</span></button>` : ''}
  </article>`;
}

function doneHero(day, today, animate) {
  const s = day.session;
  const rel = fmt.relativeDay(day.date, today);
  const line = DONE_LINES[hashStr(s.id || day.date) % DONE_LINES.length];
  return `<article class="card td-hero td-hero--done${animate ? ' td-hero--in' : ''}">
    <div class="td-hero__top">
      <span class="eyebrow td-done__eyebrow">${icon('check', 13)} ${esc(rel)} · Completado</span>
    </div>
    <h2 class="td-hero__title">${esc(s.title || 'Entrenamiento')}</h2>
    <p class="td-hero__sub">${esc(line)}</p>
    <div class="stat-grid stat-grid--2 td-done__grid">
      ${stat({ label: 'Distancia', value: fmt.dec1(s.distanceKm || 0), unit: 'km' })}
      ${stat({ label: 'Tiempo', value: fmt.clock(s.elapsedSec || 0) })}
      ${stat({ label: 'Velocidad media', value: fmt.speed(s.avgSpeed || 0), unit: 'km/h' })}
      ${stat({ label: stats.kcalOf(s).label, value: fmt.int(stats.kcalOf(s).value) })}
    </div>
    <div class="td-hero__actions">
      ${s.id ? `<button type="button" class="btn btn--primary btn--lg" data-href="#/summary/${enc(s.id)}">Ver resumen</button>` : ''}
      <button type="button" class="btn btn--secondary btn--lg td-more" data-href="#/library">${icon('plus', 18)}<span>Otra sesión</span></button>
    </div>
  </article>`;
}

function nextTraining(state, fromKey) {
  for (let i = 1; i <= 7; i++) {
    const key = addDays(fromKey, i);
    const d = safe(() => planDay(state, key), null);
    if (d?.workout && d.kind !== 'rest') return d;
  }
  return null;
}

function restHero(day, state, today, animate) {
  const rel = fmt.relativeDay(day.date, today);
  const line = REST_LINES[hashStr(day.date) % REST_LINES.length];
  // Víspera de la carrera: nada de «entrenar igualmente»
  const eve = safe(() => planDay(state, addDays(day.date, 1)), null);
  if (eve?.race && !day.isOverride) {
    return `<article class="card td-hero td-hero--rest${animate ? ' td-hero--in' : ''}">
    <div class="td-hero__top"><span class="eyebrow">${esc(rel)} · Descanso</span></div>
    <h2 class="td-hero__title">Mañana, tu ${esc(eve.race.label)}</h2>
    <p class="td-hero__sub">Piernas en alto, mucha agua y cena de siempre. Deja preparados la ropa y el dorsal, y a dormir pronto.</p>
  </article>`;
  }
  // Semana completa y hoy descansas: en vez de adelantar la clase de mañana, un entreno sorpresa del tiempo que elijas
  if (day.date === today && safe(() => bonusOffer(state, day.date), false)) {
    return `<article class="card td-hero td-hero--rest td-hero--bonus${animate ? ' td-hero--in' : ''}">
    <div class="td-hero__top"><span class="eyebrow">${esc(rel)} · Bonus</span></div>
    <h2 class="td-hero__title">Semana completa. ¿Un extra?</h2>
    <p class="td-hero__sub">Elige cuánto tiempo tienes y te preparo algo distinto a lo de siempre. Es un extra: tu plan de la semana que viene no cambia.</p>
    <div class="td-bonus" role="group" aria-label="Duración del bonus">
      ${BONUS_MINUTES.map((m) => `<button type="button" class="td-bonus__b" data-bonus="${m}" aria-label="Bonus de ${m} minutos"><b class="num">${m}</b><span>min</span></button>`).join('')}
    </div>
    <div class="td-hero__actions">
      <button type="button" class="btn btn--secondary btn--lg btn--block" data-train-anyway="${day.date}">Prefiero algo suave</button>
    </div>
  </article>`;
  }
  // Un descanso que aún no ha llegado, con la semana ya completa: se avisa de que ese día habrá bonus
  const bonusSoon = day.date > today && safe(() => bonusOffer(state, day.date), false);
  const next = nextTraining(state, day.date);
  const nextHtml = next
    ? `<button type="button" class="td-rest__next" data-href="#/workout/${enc(next.workout.id)}?date=${next.date}&from=today">
        <span class="td-rest__nextbody">
          <span class="eyebrow">${esc(fmt.relativeDay(next.date, today))} · ${esc(catName(next.workout.category))}</span>
          <b>${esc(next.workout.title)}</b>
          <span class="td-rest__nextmeta">${mins(next.workout)} min${next.workout.estDistanceKm ? ` · ~${fmt.dec1(next.workout.estDistanceKm)} km` : ''}</span>
        </span>
        <span class="td-rest__chart" aria-hidden="true">${profileChart(next.workout.segments || [], { height: 84, compact: true, tone: 'soft' })}</span>
        <span class="list__chev" aria-hidden="true">${icon('chevron-right', 14)}</span>
      </button>`
    : '';
  return `<article class="card td-hero td-hero--rest${animate ? ' td-hero--in' : ''}">
    <div class="td-hero__top">
      <span class="eyebrow">${esc(rel)} · Descanso</span>
    </div>
    <h2 class="td-hero__title">Toca recargar</h2>
    <p class="td-hero__sub">${esc(line)}</p>
    ${bonusSoon ? `<p class="td-hero__intro td-bonus__soon">${icon('star', 13)} Semana completa: ${rel === 'Mañana' ? 'mañana' : 'ese día'} tendrás aquí un bonus, un entreno sorpresa del tiempo que elijas.</p>` : ''}
    ${nextHtml}
    <div class="td-hero__actions">
      <button type="button" class="btn btn--secondary btn--lg btn--block" data-train-anyway="${day.date}">Entrenar igualmente</button>
    </div>
  </article>`;
}

/** El día de la carrera: sin clase en la cinta; ritmo y objetivo a mano. */
function raceHero(day, state, today, animate) {
  const r = day.race;
  const n = daysBetween(today, day.date);
  const rel = fmt.relativeDay(day.date, today);
  const onBelt = r.where === 'cinta';
  const title = n === 0 ? `Hoy es tu ${r.label}` : n === 1 ? `Mañana, tu ${r.label}` : `Tu ${r.label}`;
  const sub = onBelt
    ? n === 0
      ? `Tu ${r.label} en la cinta, como una carrera de verdad: línea de salida, un arco en cada kilómetro y la meta con tu tiempo.`
      : 'El día de tu carrera en la cinta. Llega descansado: la semana es suave y la víspera, descanso.'
    : n === 0
      ? 'Calienta 10–15 minutos muy suave, sal contenido el primer kilómetro y guarda fuerzas para el final. ¡A disfrutarla!'
      : 'El día de tu carrera. Llega descansado: la semana es suave y la víspera, descanso.';
  // En la cinta: la clase de carrera al ritmo del objetivo (o al de tu marca prevista)
  const beltKmh = onBelt ? raceSpeedFor(r.distance, { targetSec: r.targetSec, levels: state.levels, vam: safe(() => raceVamNow(state).vam, null) }) : null;
  const beltId = beltKmh ? raceWorkoutId(r.distance, beltKmh) : null;
  const pace = r.targetSec ? Math.round(r.targetSec / r.km) : null;
  const grid = pace
    ? `<div class="stat-grid td-race__grid">
      ${stat({ label: 'Objetivo', value: fmtGoalTime(r.targetSec) })}
      ${stat({ label: 'Ritmo', value: paceText(pace), unit: '/km' })}
      ${stat({ label: 'En la cinta', value: fmt.speed(3600 / pace), unit: 'km/h' })}
    </div>`
    : beltKmh
      ? `<div class="stat-grid td-race__grid">
      ${stat({ label: 'Distancia', value: r.label })}
      ${stat({ label: 'Ritmo', value: paceText(3600 / beltKmh), unit: '/km' })}
      ${stat({ label: 'En la cinta', value: fmt.speed(beltKmh), unit: 'km/h' })}
    </div>`
      : '';
  const action = beltId && n === 0
    ? `<button type="button" class="btn btn--primary btn--lg btn--block" data-href="#/workout/${enc(beltId)}?date=${day.date}&from=today">${icon('flag', 16)} Empezar mi ${esc(r.label)}</button>`
    : '<button type="button" class="btn btn--secondary btn--lg btn--block" data-href="#/plan">Ver mi plan</button>';
  return `<article class="card td-hero td-hero--race${animate ? ' td-hero--in' : ''}">
    <div class="td-hero__top"><span class="eyebrow td-race__eyebrow">${icon('flag', 12)} ${esc(rel)} · ${onBelt ? 'Carrera en la cinta' : 'Carrera'}</span></div>
    <h2 class="td-hero__title">${esc(title)}</h2>
    <p class="td-hero__sub">${esc(sub)}</p>
    ${grid}
    <div class="td-hero__actions">
      ${action}
    </div>
  </article>`;
}

/** Cuenta atrás del objetivo: «Faltan 6 semanas» y debajo «10K del 15 de marzo», ritmo necesario y marca prevista. */
function goalCard(state, today) {
  const gs = safe(() => goalStatus(state, today, { keepDays: 3 }), null);
  if (!gs || gs.daysLeft === 0 || gs.daysLeft === 1) return ''; // hoy y la víspera ya lo cuenta la tarjeta del día
  const past = gs.daysLeft < 0;
  const gw = gs.week;
  const sub = past
    ? 'Cuando quieras, fija tu próxima carrera en Mi plan.'
    : !gw ? `Tu plan específico empieza el ${fmt.dateShort(gs.block.start)}. Hasta entonces, temporada de siempre.`
      : gw.stage === 'build' ? `Semana ${gw.weekOfBlock} de ${gw.blockWeeks} de tu plan · Construcción`
        : gw.stage === 'taper' ? 'Puesta a punto: menos volumen para llegar con las piernas frescas'
          : 'Semana de carrera: todo suave y la víspera, descanso';
  const head = past ? `<b>¿Qué tal tu ${esc(gs.dist.label)}?</b>` : `<b>${esc(gs.countdown)}</b><br><span class="td-goal__nb">${esc(gs.title)}</span>`;
  const stats = !past && gs.paceSec
    ? `<div class="td-goal__stats">
        <span><small>Objetivo</small><b class="num">${fmtGoalTime(gs.targetSec)}</b></span>
        <span><small>Ritmo</small><b class="num">${paceText(gs.paceSec)}<i>/km</i></b></span>
        <span><small>En la cinta</small><b class="num">${fmt.speed(gs.speedKmh)}<i>km/h</i></b></span>
      </div>`
    : '';
  const p = gs.predicted;
  const v = gs.verdict;
  const pred = !past && p
    ? `<div class="td-goal__pred${v ? ` td-goal__pred--${v.level}` : ''}">
        ${v ? '<span class="td-goal__dot" aria-hidden="true"></span>' : ''}
        <span>Previsión hoy <b class="num">${fmtGoalTime(p.fastSec)}–${fmtGoalTime(p.slowSec)}</b>${v ? ` · ${esc(v.text)}` : ''}</span>
      </div>`
    : '';
  const aria = past ? `¿Qué tal tu ${gs.dist.label}? Ver mi plan` : `${gs.countdown} para tu ${gs.title}. Ver mi plan`;
  return `<button type="button" class="card card--pressable td-goal" data-href="#/plan" aria-label="${esc(aria)}">
    <span class="td-goal__top"><span class="eyebrow td-goal__eyebrow">${icon('flag', 12)} Tu objetivo</span><span class="td-goal__chev" aria-hidden="true">${icon('chevron-right', 14)}</span></span>
    <span class="td-goal__title">${head}</span>
    <span class="td-goal__sub">${esc(sub)}</span>
    ${stats}${pred}
  </button>`;
}

function heroBlock(day, state, today, animate) {
  if (!day) {
    return emptyState({
      icon: 'calendar',
      title: 'No hemos podido preparar tu día',
      text: 'Revisa tu semana en Perfil o elige una clase de la biblioteca.',
      action: '<button type="button" class="btn btn--primary" data-href="#/library">Ver clases</button>',
    });
  }
  if (day.status === 'done' && day.session) return doneHero(day, today, animate);
  if (day.race && !day.isOverride) return raceHero(day, state, today, animate);
  if (day.kind === 'rest' || !day.workout) return restHero(day, state, today, animate);
  return trainHero(day, state, today, animate);
}

function speedsBlock(state, today) {
  const lv = state.levels || {};
  // Con qué se compara y de cuándo es: el rótulo dice ese periodo, no siempre «4 semanas»
  const period = levelReference(state.levelHistory, today);
  const ref = period?.levels || null;
  let moved = false;
  const rows = LEVEL_KEYS.map((k) => {
    const v = lv[k] ?? 0;
    let trend = '';
    let trendLabel = '';
    if (ref && typeof ref[k] === 'number') {
      const d = round1(v - ref[k]);
      if (d) moved = true;
      if (d > 0) {
        trend = `<span class="td-trend is-up">+${fmt.speed(d)}</span>`;
        trendLabel = `, sube ${fmt.speed(d)}`;
      } else if (d < 0) {
        trend = `<span class="td-trend is-down">−${fmt.speed(-d)}</span>`;
        trendLabel = `, baja ${fmt.speed(-d)}`;
      }
    }
    return `<button type="button" class="list__row td-speed" data-href="#/settings/speeds" aria-label="${esc(ZONES[k].name)}: ${fmt.speed(v)} km/h, ${fmt.pace(v)} por kilómetro${trendLabel}">
      <span class="zdot" style="--zc:var(--z-${k})" aria-hidden="true"></span>
      <span class="td-speed__name"><span class="td-speed__title">${esc(ZONES[k].name)}</span><span class="td-speed__pace">${fmt.pace(v)} /km</span></span>
      ${trend}
      <span class="td-speed__val"><b class="num">${fmt.speed(v)}</b><span class="unit">km/h</span></span>
      <span class="list__chev" aria-hidden="true">${icon('chevron-right', 14)}</span>
    </button>`;
  });
  return `<section class="td-section td-speedsec">
    ${sectionHeader('Tus velocidades', moved ? `<span class="td-aside">${esc(levelReferenceLabel(period))}</span>` : '')}
    <div class="list td-speeds">${rows.join('')}</div>
  </section>`;
}

function weekCard(state, days, today) {
  const monday = mondayOf(today);
  let wp = typeof stats.weekProgress === 'function' ? safe(() => stats.weekProgress(state, monday), null) : null;
  if (!wp) wp = fallbackWeek(days);
  const planned = wp.plannedMinutes || 0;
  const value = planned ? Math.min(1, (wp.minutes || 0) / planned) : 0;
  const inner = `<span class="td-ring"><span class="td-ring__val num">${fmt.int(wp.minutes || 0)}</span><span class="td-ring__of">de ${fmt.int(planned)} min</span></span>`;
  return `<button type="button" class="card card--pressable td-mini td-weekcard" data-href="#/progress" aria-label="Esta semana: ${fmt.int(wp.minutes || 0)} de ${fmt.int(planned)} minutos">
    <span class="eyebrow">Esta semana</span>
    <div class="td-weekcard__ring">${ring({ value, size: 96, stroke: 8, color: 'var(--accent)', track: 'var(--surface-3)', inner })}</div>
    <div class="td-weekcard__stats">
      <span><b class="num">${wp.doneSessions || 0}<span class="td-of">/${wp.plannedSessions || 0}</span></b><small>sesiones</small></span>
      <span><b class="num">${fmt.dec1(wp.km || 0)}</b><small>km</small></span>
    </div>
  </button>`;
}

function cycleCard(state, today) {
  const ci = safe(() => cycleInfo(state, today), null);
  if (!ci) return '';
  const w = ci.weekInCycle || 1;
  const segs = [1, 2, 3, 4]
    .map((n) => `<span class="td-cycle__seg${n < w ? ' is-past' : ''}${n === w ? ' is-current' : ''}"></span>`)
    .join('');
  const nt = safe(() => nextTestDate(state, today), null);
  let testLine = '';
  if (nt) {
    const dd = daysBetween(today, nt);
    testLine = dd <= 0
      ? 'Test VAM hoy'
      : dd < 7
        ? `Test el ${esc(fmt.weekdayName(weekdayOf(nt)))}`
        : `Test: ${esc(fmt.dateShort(nt))}`;
  }
  const blk = ci.mesoNumber ? `Bloque ${ci.mesoNumber}/13` : `Ciclo ${ci.cycleIndex + 1}`;
  return `<button type="button" class="card card--pressable td-mini td-cycle${ci.isDeload ? ' is-deload' : ''}" data-href="#/plan" aria-label="${blk}, semana ${w} de 4: ${esc(ci.weekName || '')}">
    <span class="eyebrow">${blk}</span>
    <div class="td-cycle__week"><span class="num">${w}</span><span class="td-cycle__of">/4</span></div>
    <div class="td-cycle__name">${esc(ci.weekName || CYCLE_WEEKS[w - 1] || '')}</div>
    <div class="td-cycle__bar" aria-hidden="true">${segs}</div>
    ${testLine ? `<div class="td-cycle__test">${testLine}</div>` : ''}
  </button>`;
}

/* Quien se dio de alta cuando la bienvenida traía datos de ejemplo y no los cambió: una sola vez, a revisarlos. */
function sampleDataCard(state) {
  const p = state.profile || {};
  if (state.ui?.sampleOk || !(p.age === 46 && p.weightKg === 78 && p.hrMax === 176)) return '';
  return `<section class="card td-sample">
    <b>Pon tus datos en el plan</b>
    <p>Tu edad, tu peso, tus velocidades y tus días venían de ejemplo. Con los tuyos, las zonas de pulso y las clases serán de verdad para ti.</p>
    <div class="td-sample__row">
      <button type="button" class="btn btn--primary" data-href="#/settings"><span>Revisarlos</span></button>
      <button type="button" class="btn btn--ghost" data-sample-ok><span>Ya son los míos</span></button>
    </div>
  </section>`;
}

function coachCard(state) {
  let text = typeof progression.coachInsight === 'function' ? safe(() => progression.coachInsight(state), '') : '';
  if (!text) text = 'La constancia gana a la intensidad. Cumple tus sesiones de la semana, aunque algún día sean cortas.';
  return `<section class="td-section td-coachsec">
    ${sectionHeader('Consejo del coach')}
    <div class="card td-coach"><p class="td-coach__text">${esc(text)}</p></div>
  </section>`;
}

function installBanner() {
  if (isStandalone() || installDismissed()) return '';
  return `<div class="card td-install" role="note">
    <span class="td-install__logo" aria-hidden="true"></span>
    <div class="td-install__body">
      <b>Instala RITMUP</b>
      <p>Toca <span class="td-install__share">${icon('share', 15)}</span> <b>Compartir</b> y luego <b>«Añadir a pantalla de inicio»</b>. Se abrirá a pantalla completa y funciona sin conexión.</p>
    </div>
    <button type="button" class="btn-icon td-install__close" data-dismiss-install aria-label="Ocultar">${icon('close', 16)}</button>
  </div>`;
}

/** Cabecera de la tira semanal: «Semana 6 de 52 · Construcción» + chips; abre Mi plan. */
function seasonBar(si) {
  if (!si) return '';
  return `<button type="button" class="td-season" data-href="#/plan" aria-label="${esc(`${seasonLine(si)}. Ver mi plan`)}">
    <span class="td-season__line">${si.goal ? (si.goal.stage === 'recovery' ? `Tras tu ${esc(si.goal.label)} · Recuperación` : `Plan ${esc(si.goal.label)} · semana ${si.goal.weekOfBlock} de ${si.goal.blockWeeks}`) : `Semana ${si.seasonWeek} de 52 · ${esc(si.phase.name)}`}</span>
    ${seasonChips(si)}
    <span class="td-season__go">Mi plan${icon('chevron-right', 13)}</span>
  </button>`;
}

/** Banner del evento de temporada (Navidad, Verano, Aniversario) de esta semana. */
function eventBanner(si, today) {
  const ev = si?.event;
  if (!ev) return '';
  const wd = fmt.weekdayName(weekdayOf(ev.date));
  let text = eventIntro(ev.key);
  if (ev.date === today) text = 'Hoy toca tu clase especial. ¡A disfrutarla!';
  else if (ev.date > today) text += ` Tu clase especial: el ${wd}.`;
  else if (ev.date < today) {
    if (eventOn(today)?.key !== ev.key) return '';
    text = `Seguimos de celebración. Tu clase especial de esta semana fue el ${wd}.`;
  }
  return `<div class="card br-event" role="note"><span class="eyebrow br-event__eyebrow">${icon('star', 12)} Especial ${esc(ev.name)}</span><p>${esc(text)}</p></div>`;
}

/** Todas las sesiones hechas el día elegido (planificada y extra), cada una con su resumen. */
/** Semáforo de fatiga (pulso en reposo y VFC de Salud, js/training/readiness.js). Solo con datos suficientes. */
function readinessBlock(today) {
  const r = safe(() => readiness(cachedHealthMetrics(), today), null);
  if (!r) return '';
  const bits = [];
  if (r.resting) bits.push(`Reposo <b class="num">${r.resting.now}</b> ppm${r.resting.delta ? ` <span class="td-ready__d">(${r.resting.delta > 0 ? '+' : ''}${r.resting.delta})</span>` : ''}`);
  if (r.hrv) bits.push(`VFC <b class="num">${r.hrv.now}</b> ms${r.hrv.pct ? ` <span class="td-ready__d">(${r.hrv.pct > 0 ? '+' : ''}${r.hrv.pct} %)</span>` : ''}`);
  if (r.temp != null && Math.abs(r.temp) >= 0.2) bits.push(`Temp. muñeca <b class="num">${r.temp > 0 ? '+' : ''}${fmt.dec1(r.temp)}</b> °C`);
  return `<section class="card td-ready td-ready--${r.level}" aria-label="Cómo está tu cuerpo hoy">
    <span class="td-ready__dot" aria-hidden="true"></span>
    <div class="td-ready__txt"><b>${esc(r.title)}</b><span>${esc(r.text)}</span><small>${bits.join(' · ')} · frente a tus 4&nbsp;semanas</small></div>
  </section>`;
}

/**
 * Corrección automática del plan (js/training/day-fix.js): qué ha cambiado hoy y por qué, con «Deshacer». Sale en el
 * día en que se decidió y en el día al que se movió la sesión fuerte.
 */
function fixBlock(state, dateKey, today) {
  const f = safe(() => fixOn(state, dateKey, today), null);
  if (!f) return '';
  const title = f.kind === 'move' ? (dateKey === today ? 'He movido tu sesión fuerte' : 'Sesión fuerte movida a este día')
    : f.kind === 'trim' ? 'Hoy, la sesión más corta'
      : f.kind === 'soft' ? 'Hoy, suave'
        : 'He recolocado la sesión que te saltaste';
  return `<section class="card td-ready td-fix td-ready--${f.kind === 'relocate' ? 'green' : f.level === 'red' ? 'red' : 'amber'}" aria-label="Cambio en tu plan">
    <span class="td-ready__dot" aria-hidden="true"></span>
    <div class="td-ready__txt"><b>${esc(title)}</b><span>${esc(f.text)}</span>
      ${f.canUndo ? `<button type="button" class="td-fix__undo" data-undo-fix="${esc(f.id)}">Deshacer</button>` : ''}
    </div>
  </section>`;
}

function sessionsBlock(state, day, dateKey, today) {
  const list = sessionsOn(state, dateKey);
  if (!list.length) return '';
  const heroId = day?.status === 'done' ? day.session?.id : null;
  if (list.length === 1 && list[0].id === heroId) return '';
  const min = Math.round(list.reduce((a, s) => a + (Number(s.elapsedSec) || 0), 0) / 60);
  const km = list.reduce((a, s) => a + (Number(s.distanceKm) || 0), 0);
  const title = dateKey === today ? 'Hoy has hecho' : `Hecho el ${fmt.weekdayName(weekdayOf(dateKey))}`;
  // Las clases que no cuentan como sesión (stats.sessionCounts) se rotulan «empezada», igual que la semana
  const n = list.filter((s) => safe(() => stats.sessionCounts(s), true)).length;
  const part = list.length - n;
  const bits = [n ? `${n} ${n === 1 ? 'sesión' : 'sesiones'}` : '', part ? `${part} ${part === 1 ? 'empezada' : 'empezadas'}` : '', `${min} min`, `${fmt.dec1(km)} km`].filter(Boolean);
  // Cada dato con su «·» detrás en un bloque que no se parte: si no cabe en una línea, el punto queda al final
  const aside = bits.map((b, i) => `<span class="td-aside__g">${b}${i < bits.length - 1 ? ' ·' : ''}</span>`).join(' ');
  return `<section class="td-section br-sessions" aria-label="${esc(title)}">
    ${sectionHeader(title, `<span class="td-aside">${aside}</span>`)}
    <div class="list br-seslist">${list.map((s) => sessionRow(s, { planned: !!s.planDate })).join('')}</div>
  </section>`;
}

/* ───────────── Hoja «Entrenar igualmente» ───────────── */

function openTrainAnyway(dateKey) {
  const state = getState();
  const minutes = weekShape(state.schedule).shortMinutes;
  const hasIncline = !!state.treadmill?.hasIncline;
  const seed = hashStr(`easy-${dateKey}`);
  const opts = { minutes, levels: state.levels, seed, loadFactor: 0.9, hasIncline, treadmill: state.treadmill, weightKg: state.profile?.weightKg };
  const list = [];
  const pool = [
    ...safe(() => templatesFor({ category: 'recovery', minutes, hasIncline }), []),
    safe(() => getTemplate('aerobic-base'), null),
  ].filter(Boolean);
  const seen = new Set();
  for (const t of pool) {
    if (seen.has(t.id) || list.length >= 3) continue;
    seen.add(t.id);
    const w = safe(() => buildWorkout(t.id, opts), null);
    if (w) list.push(w);
  }
  const rows = list.map((w, i) => altItem(w, `data-easy="${i}"`)).join('');
  openSheet({
    title: 'Entrenar igualmente',
    html: `<p class="pn-sheet__lead">Si te apetece moverte, que sea suave: trote cómodo y piernas sueltas. El día fuerte llegará.</p>
      <div class="pn-alts">${rows || '<p class="muted">No hay clases suaves disponibles.</p>'}</div>`,
    onMount(sheetEl, close) {
      sheetEl.addEventListener('click', (e) => {
        const b = e.target.closest('[data-easy]');
        if (!b) return;
        const w = list[Number(b.dataset.easy)];
        if (!w) return;
        haptic('light');
        close();
        navigate(`#/workout/${enc(w.id)}?date=${dateKey}&from=today`);
      });
    },
    actions: [
      {
        label: 'Elegir otra clase para este día',
        kind: 'secondary',
        onClick: (close) => {
          close();
          openSwapSheet(dateKey);
        },
      },
    ],
  });
}

/* ───────────── Pantalla ───────────── */

export function mount(el) {
  syncFocus();
  const s0 = getState();
  let today = todayKey();
  let selected = today;
  let first = true;
  let heroAnim = false;
  const initial = String(s0.profile?.name || '').trim().charAt(0).toUpperCase();

  el.innerHTML = `${navBar({
    title: greeting(s0.profile?.name),
    large: true,
    right: `<button type="button" class="navbar__btn td-avatar" data-href="#/settings" aria-label="Perfil">${initial ? `<span>${esc(initial)}</span>` : icon('person', 18)}</button>`,
  })}<div class="container td"></div>`;
  const root = el.querySelector('.td');
  const cleanupHeader = enableCollapsingHeader(el);
  ensureSeasonStyles();

  function render() {
    const state = getState();
    const days = safe(() => planWeek(state, mondayOf(today)), null);
    const list = Array.isArray(days) && days.length === 7 ? days : null;
    let day = list?.find((d) => d.date === selected) || null;
    if (!day) day = safe(() => planDay(state, selected), null);
    const streak = typeof stats.streakWeeks === 'function' ? safe(() => stats.streakWeeks(state, new Date()), 0) : 0;
    const si = seasonOf(state, today);

    // Avisos de la mañana: el iPhone necesita saber qué toca los próximos días (solo manda si ha cambiado)
    safe(() => { const nx = planWeek(state, addDays(mondayOf(today), 7)) || []; syncPlanDays([...(list || []).filter((d) => d.date >= today), ...nx]); }, null);

    const blocks = [
      `<div class="td-head">
        <span class="td-date">${esc(capitalize(fmt.dateLong(today)))}</span>
        ${streak > 0 ? `<span class="td-streak">${icon('flame', 13)}<b class="num">${streak}</b> ${streak === 1 ? 'semana' : 'semanas'}</span>` : ''}
      </div>`,
      sampleDataCard(state),
      list ? `<section class="td-week">${seasonBar(si)}${weekStrip(list, today, selected, state)}</section>` : seasonBar(si),
      eventBanner(si, today),
      selected === today ? readinessBlock(today) : '',
      fixBlock(state, selected, today),
      heroBlock(day, state, today, heroAnim),
      safe(() => sessionsBlock(state, day, selected, today), ''),
      goalCard(state, today),
      speedsBlock(state, today),
      `<div class="td-duo">${weekCard(state, list || [], today)}${cycleCard(state, today)}</div>`,
      coachCard(state),
      installBanner(),
    ].filter(Boolean);

    root.classList.toggle('stagger', first);
    root.innerHTML = blocks.map((b, i) => `<div class="td-block" style="--i:${i}">${b}</div>`).join('');
    first = false;
    heroAnim = false;
  }

  const onClick = (e) => {
    if (e.target.closest('[data-sample-ok]')) {
      setState((d) => { d.ui = { ...(d.ui || {}), sampleOk: true }; });
      render();
      return;
    }
    const dayBtn = e.target.closest('[data-day]');
    if (dayBtn) {
      const key = dayBtn.dataset.day;
      if (key === selected) return;
      selected = key;
      heroAnim = true;
      haptic('selection');
      render();
      return;
    }
    const undo = e.target.closest('[data-undo-fix]');
    if (undo) {
      let ok = false;
      setState((d) => { ok = undoFix(d, undo.dataset.undoFix); });
      if (ok) { diagMark('plan.deshecho', { id: undo.dataset.undoFix }); haptic('light'); }
      render();
      return;
    }
    const dur = e.target.closest('[data-dur]');
    if (dur) {
      haptic('light');
      const d = safe(() => planDay(getState(), dur.dataset.dur), null);
      if (d?.workout) chooseDuration(d);
      return;
    }
    const more = e.target.closest('[data-more-time]');
    if (more) {
      haptic('light');
      const d = safe(() => planDay(getState(), more.dataset.moreTime), null);
      if (d?.workout) chooseMoreTime(d);
      return;
    }
    const swap = e.target.closest('[data-swap]');
    if (swap) {
      haptic('light');
      openSwapSheet(swap.dataset.swap);
      return;
    }
    const bonus = e.target.closest('[data-bonus]');
    if (bonus) {
      const w = safe(() => bonusPick(getState(), today, Number(bonus.dataset.bonus)), null);
      if (!w) return;
      haptic('light');
      diagMark('bonus.elegido', { min: Number(bonus.dataset.bonus), clase: w.templateId });
      navigate(`#/workout/${enc(w.id)}?from=today`);
      return;
    }
    const easy = e.target.closest('[data-train-anyway]');
    if (easy) {
      haptic('light');
      openTrainAnyway(easy.dataset.trainAnyway);
      return;
    }
    if (e.target.closest('[data-dismiss-install]')) {
      dismissInstall();
      haptic('light');
      render();
    }
  };
  root.addEventListener('click', onClick);

  // Semáforo de fatiga: pide las métricas de Salud al iPhone (si las ofrece) y repinta si han cambiado.
  // Con ellas recién llegadas se corrige el día (js/training/day-fix.js): si hoy tocaba fuerte y llegas mal, se
  // recorta o se mueve; y si te saltaste la sesión fuerte, se recoloca. Una vez al día; se explica en Hoy y se deshace.
  let gone = false;
  const fixDay = (m) => {
    if (gone) return;
    const st = getState();
    const fix = safe(() => planFix(st, today, safe(() => dayState(m, today, st.history), null)), null);
    if (!fix) return;
    let ok = false;
    setState((d) => { ok = applyFix(d, fix); });
    if (ok) diagMark('plan.corrige', { tipo: fix.kind, nivel: fix.level, de: fix.from, a: fix.to || '-' });
  };
  const refreshHealth = () => fetchHealthMetrics().then((m) => { if (gone) return; fixDay(m); if (m) render(); }).catch(() => {});
  refreshHealth();

  // Si la app sigue abierta al cambiar de día (o vuelve de segundo plano), se actualiza sola.
  const checkDay = () => {
    const k = todayKey();
    if (k === today) return;
    if (selected === today) selected = k;
    today = k;
    render();
    refreshHealth();
  };
  const onVis = () => document.visibilityState === 'visible' && checkDay();
  const timer = setInterval(checkDay, 60000);
  document.addEventListener('visibilitychange', onVis);

  render();
  const unsub = subscribe(() => render());

  return () => {
    gone = true;
    unsub?.();
    cleanupHeader?.();
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVis);
    root.removeEventListener('click', onClick);
  };
}
