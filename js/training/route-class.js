// RITMUP · «Ruta real» como CLASE (sin DOM). La app del iPhone (native/BestRunning/RealRoute/) deja elegir una ruta por
// calles reales y manda a la página `realroute.class` = { id, name, km, profile: [[km, altitud_m], …] }. Aquí esa ruta
// se convierte en una clase normal del reproductor (voz, música, pulso, ± …): calentamiento plano, la ruta medida en
// KILÓMETROS con tramos de inclinación según la pendiente real, y vuelta a la calma. Mientras corres, el reproductor
// le dice al iPhone por qué km de la ruta vas y el mapa satélite 3D (detrás de la página, que se pone transparente)
// avanza contigo.
//
// Los tramos de la ruta llevan `race: true`: el motor (js/player/engine.js) los hace avanzar por METROS y no por
// segundos, así el km de la clase y el del mapa son siempre el mismo aunque subas o bajes la velocidad.
//
// La cinta no baja de 0 %: las bajadas van planas. Sin «Mi cinta tiene inclinación» (Ajustes) la ruta entera va plana.
//
// Id estable (como el resto de clases): route-<id de la ruta>~<minutos>~<décimas de km/h en base 36>~100
import { round1, clamp } from '../core/utils.js';
import { speedForZone, zoneForSpeed } from './levels.js';
import { summarizeSegments } from './generator.js';

export const ROUTE_PREFIX = 'route-';
const STORE_KEY = 'ritmup.realroute.routes';
const KEEP = 6;              // rutas guardadas (las últimas)
const BLOCK_KM = 0.3;        // tramo mínimo de inclinación (~1:40 min a 11 km/h): la cinta no cambia a cada esquina
const SMOOTH_KM = 0.15;      // media móvil de la altitud (el relieve de 90 m tiene ruido)
const INCLINE_SLOW = 0.3;    // km/h menos por cada 1 % de cuesta (el esfuerzo se parece al del llano)
const WARM_SEC = 3 * 60 + 2 * 60;
const COOL_SEC = 4 * 60 + 2 * 60;

const ID_RE = /^[a-z0-9]{1,24}$/;
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : NaN);

/** Ruta limpia (o null): id, nombre corto, km y perfil de altitud ordenado. */
export function normalizeRoute(r) {
  if (!r || typeof r !== 'object') return null;
  const id = String(r.id || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24);
  const km = num(r.km);
  if (!ID_RE.test(id) || !(km >= 0.3 && km <= 50)) return null;
  const name = String(r.name || 'Ruta real').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Ruta real';
  const profile = (Array.isArray(r.profile) ? r.profile : [])
    .map((p) => (Array.isArray(p) ? [num(p[0]), num(p[1])] : [NaN, NaN]))
    .filter(([k, e]) => Number.isFinite(k) && Number.isFinite(e) && k >= 0 && k <= km + 0.05 && e > -500 && e < 9000)
    .sort((a, b) => a[0] - b[0]);
  return { id, name, km: Math.round(km * 1000) / 1000, profile };
}

const storage = (s) => s ?? globalThis.localStorage;

/** Guarda la ruta (las últimas KEEP). Devuelve la ruta limpia o null. Nunca lanza. */
export function saveRoute(r, st) {
  const route = normalizeRoute(r);
  if (!route) return null;
  try {
    const all = readAll(st).filter((x) => x.id !== route.id);
    all.unshift(route);
    storage(st)?.setItem(STORE_KEY, JSON.stringify(all.slice(0, KEEP)));
  } catch { /* sin almacenamiento: la clase se abre igual en esta sesión */ }
  return route;
}

function readAll(st) {
  try {
    const v = JSON.parse(storage(st)?.getItem(STORE_KEY) || '[]');
    return Array.isArray(v) ? v.map(normalizeRoute).filter(Boolean) : [];
  } catch { return []; }
}

/** Ruta guardada por id (o null): primero el catálogo del iPhone, luego las últimas elegidas. */
export function loadRoute(id, st) {
  const k = String(id || '');
  return loadCatalog(st).find((x) => x.id === k) || readAll(st).find((x) => x.id === k) || null;
}

/* ── Catálogo (iPhone → página, `realroute.catalog`): las rutas que ofrece la app (finales de maratón, vía verde…),
   que salen como MUNDOS en Preparación y en el menú de cada día del plan. Se guarda entero; el último manda. ── */
const CATALOG_KEY = 'ritmup.realroute.catalog';
const CATALOG_MAX = 40;

/** Guarda el catálogo. → las rutas válidas guardadas. Nunca lanza. */
export function saveCatalog(routes, st) {
  const seen = new Set();
  const list = (Array.isArray(routes) ? routes : []).map(normalizeRoute)
    .filter((r) => r && !seen.has(r.id) && seen.add(r.id)).slice(0, CATALOG_MAX);
  try { storage(st)?.setItem(CATALOG_KEY, JSON.stringify(list)); } catch { /* sin almacenamiento */ }
  return list;
}

/** Rutas del catálogo (o []). */
export function loadCatalog(st) {
  try {
    const v = JSON.parse(storage(st)?.getItem(CATALOG_KEY) || '[]');
    return Array.isArray(v) ? v.map(normalizeRoute).filter(Boolean) : [];
  } catch { return []; }
}

/** ¿Es una plantilla de «Ruta real»? ('route-<id>') */
export const isRouteTemplate = (templateId) => typeof templateId === 'string' && templateId.startsWith(ROUTE_PREFIX)
  && ID_RE.test(templateId.slice(ROUTE_PREFIX.length));

/** Altitud (m) en el km x del perfil, interpolada; null sin perfil. */
function eleAt(profile, x) {
  if (!profile.length) return null;
  if (x <= profile[0][0]) return profile[0][1];
  const last = profile[profile.length - 1];
  if (x >= last[0]) return last[1];
  let lo = 0, hi = profile.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (profile[m][0] <= x) lo = m; else hi = m; }
  const [k0, e0] = profile[lo], [k1, e1] = profile[hi];
  return k1 > k0 ? e0 + ((e1 - e0) * (x - k0)) / (k1 - k0) : e0;
}

/** Altitud suavizada (media de la ventana SMOOTH_KM alrededor de x). */
function smoothEle(profile, x, km) {
  const n = 7;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const xi = clamp(x - SMOOTH_KM / 2 + (SMOOTH_KM * i) / (n - 1), 0, km);
    s += eleAt(profile, xi);
  }
  return s / n;
}

/**
 * Tramos de inclinación de la ruta: [{ fromKm, toKm, incline, grade }] que cubren de 0 a km.
 * `incline`: % entero para la cinta (0…maxIncline, las bajadas a 0); `grade`: pendiente real media (%, con signo).
 */
export function inclineBlocks(route, { maxIncline = 12 } = {}) {
  const km = Number(route?.km) || 0;
  const profile = Array.isArray(route?.profile) ? route.profile : [];
  if (!(km > 0)) return [];
  const n = Math.max(1, Math.round(km / BLOCK_KM));
  const len = km / n;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const a = i * len, b = i === n - 1 ? km : (i + 1) * len;
    let grade = 0;
    if (profile.length >= 2) grade = ((smoothEle(profile, b, km) - smoothEle(profile, a, km)) / ((b - a) * 1000)) * 100;
    const incline = clamp(Math.round(grade), 0, Math.max(0, Math.round(Number(maxIncline) || 12)));
    raw.push({ fromKm: a, toKm: b, incline, grade: Math.round(grade * 10) / 10 });
  }
  // tramos seguidos con la misma inclinación, en uno
  const out = [];
  for (const r of raw) {
    const prev = out[out.length - 1];
    if (prev && prev.incline === r.incline) {
      const la = prev.toKm - prev.fromKm, lb = r.toKm - r.fromKm;
      prev.grade = Math.round(((prev.grade * la + r.grade * lb) / (la + lb)) * 10) / 10;
      prev.toKm = r.toKm;
    } else out.push({ ...r });
  }
  for (const o of out) { o.fromKm = Math.round(o.fromKm * 1000) / 1000; o.toKm = Math.round(o.toKm * 1000) / 1000; }
  return out;
}

/** Desnivel positivo de la ruta (m, con la altitud suavizada). */
export function routeGain(route) {
  const km = Number(route?.km) || 0;
  const p = Array.isArray(route?.profile) ? route.profile : [];
  if (p.length < 2 || !(km > 0)) return 0;
  let gain = 0, prev = smoothEle(p, 0, km);
  for (let x = 0.05; x <= km + 1e-9; x += 0.05) {
    const e = smoothEle(p, Math.min(x, km), km);
    if (e > prev) gain += e - prev;
    prev = e;
  }
  return Math.round(gain);
}

const kmText = (k) => (Math.round(k * 10) / 10).toFixed(1).replace('.', ',').replace(',0', '');

/**
 * Clase de «Ruta real» (o null).
 * @param {object} route  la de saveRoute/loadRoute
 * @param {{ speed?: number, levels?: object, treadmill?: object, weightKg?: number }} opts
 *   speed: velocidad del llano (km/h); sin ella, la de tu nivel «correr».
 */
export function buildRouteWorkout(route0, { speed, levels, treadmill, weightKg = 78 } = {}) {
  const route = normalizeRoute(route0);
  if (!route) return null;
  const lv = levels && Number(levels.jog) > 0 ? levels : { jog: 8.3, run: 10.1, fast: 11.5, sprint: 13 };
  const minS = Number(treadmill?.minSpeed) || 1, maxS = Number(treadmill?.maxSpeed) || 18;
  const v = round1(clamp(Number(speed) > 0 ? Number(speed) : Number(lv.run) || 10, Math.max(5, minS), maxS));
  const hasInc = !!treadmill?.hasIncline;
  const blocks = inclineBlocks(route, { maxIncline: Number(treadmill?.maxIncline) || 12 });
  const jog = round1(Math.max(5, Math.min(lv.jog, v - 0.5)));
  const segs = [
    { zone: 'warmup', speed: speedForZone('warmup', lv), incline: 0, sec: 180, label: 'Calentamiento', block: 'Calentamiento',
      cue: `Hoy corremos por ${route.name}. Calienta suave, que la ruta empieza enseguida` },
    { zone: 'jog', speed: jog, incline: 0, sec: 120, label: 'Trote', block: 'Calentamiento', cue: '' },
  ];
  let first = true;
  for (const b of blocks) {
    const inc = hasInc ? b.incline : 0;
    const sv = round1(Math.max(jog, v - INCLINE_SLOW * inc));
    const lenKm = b.toKm - b.fromKm;
    segs.push({
      zone: zoneForSpeed(sv, lv), speed: sv, incline: inc,
      sec: Math.max(5, Math.ceil(((lenKm / sv) * 3600) / 5) * 5),
      label: inc > 0 ? `Cuesta · km ${kmText(b.fromKm)}` : `Ruta · km ${kmText(b.fromKm)}`,
      block: 'Ruta', race: true, routeKm: [b.fromKm, b.toKm], grade: b.grade,
      cue: first ? `¡Salimos! ${kmText(route.km)} kilómetros por calles de verdad` : '',
    });
    first = false;
  }
  segs.push(
    { zone: 'cooldown', speed: speedForZone('cooldown', lv), incline: 0, sec: 240, label: 'Vuelta a la calma', block: 'Vuelta a la calma',
      cue: '¡Ruta terminada! Ahora suelta piernas muy suave' },
    { zone: 'walk', speed: 4.5, incline: 0, sec: 120, label: 'Paseo final', block: 'Vuelta a la calma', cue: '' },
  );
  const start = WARM_SEC;
  const routeSec = segs.filter((s) => s.race).reduce((a, s) => a + s.sec, 0);
  const sum = summarizeSegments(segs, weightKg);
  const tenths = Math.round(v * 10);
  const minutes = Math.max(1, Math.round(sum.totalSec / 60));
  const gain = routeGain(route);
  const climbs = blocks.filter((b) => b.incline > 0).length;
  return {
    id: `${ROUTE_PREFIX}${route.id}~${minutes}~${tenths.toString(36)}~100`,
    templateId: `${ROUTE_PREFIX}${route.id}`,
    title: `Ruta real · ${route.name}`,
    subtitle: `${kmText(route.km)} km por calles reales${gain > 0 ? ` · ${gain} m de desnivel` : ''}`,
    category: 'endurance',
    focus: 'Ruta real',
    description: `Corres ${kmText(route.km)} km por ${route.name} con el mapa satélite en 3D avanzando a tu velocidad.${hasInc && climbs ? ' Donde la calle sube, la coach te dice la inclinación que poner en la cinta.' : hasInc ? '' : ' Activa «Mi cinta tiene inclinación» en Perfil para correr también las cuestas.'}`,
    coachNotes: ['En las cuestas, pasos cortos y brazos activos.', 'Mira la calle, no el reloj: la ruta marca el ritmo.'],
    minutes,
    totalSec: sum.totalSec,
    segments: segs,
    estDistanceKm: sum.estDistanceKm,
    estKcal: sum.estKcal,
    maxSpeed: sum.maxSpeed,
    timeInZone: sum.timeInZone,
    load: sum.load,
    intensity: 3,
    isTest: false,
    seed: tenths,
    loadFactor: 1,
    realroute: { id: route.id, name: route.name, km: route.km, start, end: start + routeSec, gain },
  };
}

/* ═════════════ Ruta como MUNDO de una clase normal ═════════════
   Cualquier clase (la del plan, una de Clases…) puede ir por una ruta del catálogo: el mapa avanza con lo que corres y
   la ruta empieza donde hace falta para que acabes JUSTO en su final (los últimos km de un maratón). Si la clase es más
   larga que la ruta, el mapa espera en la salida al principio y la ruta entera se corre al final de la clase.
   El desnivel se pone encima de la clase solo donde tiene sentido: tramos de caminar, trotar o correr de 2 min o más
   sin cuesta propia.
   Calentamiento, vuelta a la calma, tramos rápidos y sprints, AMRAP, test y carreras se quedan como estaban. Un tramo
   largo se parte por los cambios de pendiente (trozos de ≥45 s) para que la coach avise de cada cuesta.
   Id estable: rw-<id de la ruta>-<plantilla>~<minutos>~<semilla>~<carga>; el resto de la app la reconstruye igual. */
export const WORLD_PREFIX = 'rw-';
const WORLD_RE = /^rw-([a-z0-9]{1,24})-([a-z0-9-]+)$/;
const WORLD_ZONES = new Set(['walk', 'jog', 'run']);
const MIN_PIECE_SEC = 45;
const MIN_WORLD_SEG_SEC = 120; // las recuperaciones cortas entre series van planas: tocar la cinta cada minuto no

/** 'rw-<ruta>-<plantilla>' → { routeId, templateId } (o null). */
export function parseWorldTemplate(templateId) {
  const m = WORLD_RE.exec(String(templateId || ''));
  return m ? { routeId: m[1], templateId: m[2] } : null;
}

/** Id de la clase `workout` en el mundo ruta `routeId` (o null si la clase no admite mundo ruta). */
export function worldWorkoutId(workout, routeId) {
  if (!worldEligible(workout) || !ID_RE.test(String(routeId || ''))) return null;
  const parts = String(workout.id).split('~');
  if (parts.length !== 4) return null;
  return `${WORLD_PREFIX}${routeId}-${parts[0]}~${parts.slice(1).join('~')}`;
}

/**
 * Mundo ruta: km de la ruta que corresponde al punto de la CLASE en el que estás (tramo `segIndex`, `segElapsed`
 * segundos dentro de él). Es la meta menos los km de clase que quedan por delante, así que el mapa acaba siempre en la
 * meta, avanza al ritmo previsto de cada tramo y salta con la clase si pasas de tramo a mano (por distancia corrida se
 * quedaba quieto al saltar: saltar no suma metros). Clase más larga que la ruta: 0 (en la salida) hasta que quepa.
 */
export function worldRouteKm(workout, segIndex, segElapsed) {
  const r = workout?.realroute;
  const segs = workout?.segments;
  const total = Number(r?.km) || 0;
  if (!r || !(total > 0) || !Array.isArray(segs) || !segs.length) return 0;
  const kmOf = (s) => (Math.max(0, Number(s?.speed) || 0) * Math.max(0, Number(s?.sec) || 0)) / 3600;
  const i = clamp(Math.floor(Number(segIndex) || 0), 0, segs.length - 1);
  const sec = Number(segs[i]?.sec) || 0;
  const f = sec > 0 ? clamp((Number(segElapsed) || 0) / sec, 0, 1) : 1;
  let left = kmOf(segs[i]) * (1 - f);
  for (let k = i + 1; k < segs.length; k++) left += kmOf(segs[k]);
  return clamp(total - left, 0, total);
}

/** ¿Esta clase puede ir en una ruta? (no las de ruta, carrera, test ni ya en un mundo ruta) */
export function worldEligible(w) {
  const tid = String(w?.templateId || String(w?.id || '').split('~')[0] || '');
  return !!w && Array.isArray(w.segments) && w.segments.length > 0 && !w.isTest && !w.race && !w.realroute
    && !tid.startsWith(ROUTE_PREFIX) && !tid.startsWith(WORLD_PREFIX) && !tid.startsWith('race-');
}

/**
 * La clase `workout` en la ruta `route`: mismos tramos (partidos por las cuestas) con la inclinación y el ajuste de
 * velocidad de la ruta, y `realroute` = { id, name, km, offset, world: true } para el mapa. Determinista: con la misma
 * clase y la misma ruta sale siempre lo mismo (la clase a medias se retoma con el mismo número de tramos).
 */
export function applyRouteWorld(workout, route0, { treadmill } = {}) {
  const route = normalizeRoute(route0);
  if (!route || !worldEligible(workout)) return null;
  const hasInc = !!treadmill?.hasIncline;
  const blocks = inclineBlocks(route, { maxIncline: Number(treadmill?.maxIncline) || 12 });
  const planKm = workout.segments.reduce((a, s) => a + ((Number(s.speed) || 0) * (Number(s.sec) || 0)) / 3600, 0);
  // salida: donde hay que empezar para cruzar la meta al acabar. Negativa si la clase es más larga que la ruta: el
  // mapa espera en la línea de salida (calentamiento) y la ruta entera se corre en la parte final de la clase
  const offset = Math.round((route.km - planKm) * 1000) / 1000;
  const incAt = (x) => {
    if (x >= route.km) return 0;
    for (const b of blocks) if (x >= b.fromKm - 1e-9 && x < b.toKm) return b.incline;
    return 0;
  };
  const segs = [];
  let d = 0;
  for (const s of workout.segments) {
    const v = Number(s.speed) || 0;
    const sec = Number(s.sec) || 0;
    const segKm = (v * sec) / 3600;
    const a = offset + d, b = offset + d + segKm;
    d += segKm;
    if (!hasInc || !WORLD_ZONES.has(s.zone) || (Number(s.incline) || 0) > 0 || s.amrap || s.race || s.stage || !(v > 0) || sec < MIN_WORLD_SEG_SEC) {
      segs.push({ ...s });
      continue;
    }
    // cortes por cambios de inclinación dentro de [a, b]
    const cuts = [a];
    for (const bl of blocks) if (bl.fromKm > a + 1e-9 && bl.fromKm < b - 1e-9) cuts.push(bl.fromKm);
    if (route.km > a + 1e-9 && route.km < b - 1e-9) cuts.push(route.km);
    cuts.push(b);
    let pieces = [];
    for (let i = 0; i < cuts.length - 1; i++) {
      const x0 = cuts[i], x1 = cuts[i + 1];
      pieces.push({ km: x1 - x0, inc: incAt((x0 + x1) / 2) });
    }
    // trozos cortos: al vecino con más km (la cinta no cambia cada pocos segundos)
    const minKm = (v * MIN_PIECE_SEC) / 3600;
    let changed = true;
    while (changed && pieces.length > 1) {
      changed = false;
      const i = pieces.findIndex((p) => p.km < minKm);
      if (i >= 0) {
        const j = i === 0 ? 1 : i === pieces.length - 1 ? i - 1 : pieces[i - 1].km >= pieces[i + 1].km ? i - 1 : i + 1;
        pieces[j].km += pieces[i].km;
        pieces.splice(i, 1);
        changed = true;
      }
      for (let k = pieces.length - 1; k > 0; k--) if (pieces[k].inc === pieces[k - 1].inc) { pieces[k - 1].km += pieces[k].km; pieces.splice(k, 1); changed = true; }
    }
    // segundos: proporcionales a los km, que sumen exactamente los del tramo (múltiplos de 5 menos el último)
    let left = sec;
    pieces = pieces.map((p, i) => {
      const t = i === pieces.length - 1 ? left : Math.max(5, Math.min(left - 5 * (pieces.length - 1 - i), Math.round(((p.km / segKm) * sec) / 5) * 5));
      left -= t;
      return { ...p, sec: t };
    });
    pieces.forEach((p, i) => {
      const sv = p.inc > 0 ? round1(Math.max(Math.min(v, 5), v - INCLINE_SLOW * p.inc)) : v;
      segs.push({
        ...s, sec: p.sec, incline: p.inc, speed: sv,
        ...(i > 0 ? { cue: p.inc > 0 ? 'La calle sube: pasos cortos y brazos activos' : '' } : {}),
        ...(p.inc > 0 && i > 0 ? { label: `${s.label || 'Tramo'} · cuesta` } : {}),
      });
    });
  }
  const sum = summarizeSegments(segs);
  const parts = String(workout.id).split('~');
  return {
    ...workout,
    id: `${WORLD_PREFIX}${route.id}-${parts[0]}~${parts.slice(1).join('~')}`,
    templateId: `${WORLD_PREFIX}${route.id}-${workout.templateId || parts[0]}`,
    segments: segs,
    totalSec: sum.totalSec,
    estDistanceKm: sum.estDistanceKm,
    estKcal: sum.estKcal,
    maxSpeed: sum.maxSpeed,
    timeInZone: sum.timeInZone,
    realroute: { id: route.id, name: route.name, km: route.km, offset, world: true, start: 0, end: sum.totalSec },
  };
}
