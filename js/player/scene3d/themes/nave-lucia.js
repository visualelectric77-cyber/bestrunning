// RITMUP · «Nave con Lucía» (id 'nave-lucia'): la clase que corre Lucía, la humana, rodada como una película dentro de la nave
// industrial: objetivos de cine, enfoque, montaje, mesa de luces con momentos casi a oscuras y un final con estallido.
// Es lucia2.js con `ctx.humana`: solo este mundo lleva a la humana, la nave nítida (nave-hd.js), el montaje (cine.js) y las
// luces (luces.js); los demás mundos de Lucía no cambian. Si la humana no llega o el móvil no puede, corre la robot en la misma
// nave; si falla la nave entera, el mundo «Lucía» de siempre. No toca el audio.
import { breathBeat } from '../../hud-lucia.js';

export const meta = { id: 'nave-lucia', name: 'Nave con Lucía', description: 'Lucía corre la clase contigo, rodada como una película.' };

// si la app se cierra de golpe antes de 10 s tres veces en un día (memoria), ese día sale la robot. Es la misma cuenta que «Respirar»
const FALLO = 'ritmup.humana', hoy = () => new Date().toDateString();
const lee = () => { try { const [d, k] = (localStorage.getItem(FALLO) || '').split('|'); return d === hoy() ? Number(k) || 0 : 0; } catch { return 0; } };
const pon = (k) => { try { if (k) localStorage.setItem(FALLO, `${hoy()}|${k}`); else localStorage.removeItem(FALLO); } catch { /* sin almacenamiento */ } };

export async function createTheme(ctx) {
  const G = globalThis, { THREE } = ctx, humana = ctx.qualityLevel > 0 && lee() < 3 && !G.__LUCIA_ROBOT;
  const g = new THREE.Group(), fondo = ctx.scene.background, c = Object.create(ctx, { root: { value: g }, humana: { value: humana } });
  const limpia = () => g.traverse((o) => { o.geometry?.dispose?.(); for (const m of [o.material].flat()) m?.dispose?.(); });
  const antes = G.__LUCIA_MODEL; let t = null, reloj = 0, tarde = false;
  G.__LUCIA_MODEL = 6;
  const p = import('./lucia2.js').then((m) => m.createTheme(c)).then((x) => { if (!tarde) return x; try { x?.dispose?.(); } catch { /* nada */ } limpia(); return null; });
  try { t = await Promise.race([p, new Promise((_, no) => { reloj = setTimeout(() => no(new Error('tarda demasiado')), 40000); })]); } catch (e) {
    tarde = true; p.catch(limpia); limpia(); ctx.scene.background = fondo; ctx.post.set({ sharp: 0, lenF: 0, cine: 0 });
    console.warn('nave-lucia: va la Lucía de siempre;', e?.message || e);
  } finally { clearTimeout(reloj); if (antes === undefined) delete G.__LUCIA_MODEL; else G.__LUCIA_MODEL = antes; }
  if (!t) return (await import('./lucia.js')).createTheme(ctx);
  ctx.root.add(g);
  // la guía de respirar del marcador (js/player/respira.js) va con las pisadas de ella, y ella respira con la guía
  let t10 = humana ? 0 : -1; const upd = t.update, fin = t.dispose;
  const aire = () => { const b = t._debug?.brg; if (!b) return; const n = b.in + b.out, sp = b.in / Math.max(1, n), inh = b.u < sp, x = inh ? b.u / sp : (b.u - sp) / Math.max(1e-3, 1 - sp), of = inh ? b.in : b.out, ph = Math.max(0, Math.min(1, x));
    breathBeat.live = b.w > 0.01 ? { inh, f: ph, lung: b.lung, step: Math.min(of - 1, Math.floor(ph * of)), of, w: b.w, per: b.per, n } : null; };
  t.update = (f) => { upd(f); aire(); if (!t10) { t10 = performance.now() + 10000; pon(lee() + 1); } else if (t10 > 0 && performance.now() > t10) { t10 = -1; pon(0); } };
  t.dispose = () => { breathBeat.live = null; if (t10 > 0) pon(0); fin?.call(t); };
  return t;
}
