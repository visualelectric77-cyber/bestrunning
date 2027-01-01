// RITMUP · LA MESA DE LUCES DE LA NAVE (1 ene 2027; Nacho: «de vez en cuando oscuridad también va bien para que parezca una discoteca»).
// Como en un concierto: la sala pasa por escenas de luz que cambian con la música (cada 16 o 32 golpes) y con lo que toca correr.
//   plena: la nave entera · club: la nave a oscuras, el foco, los haces móviles y los tubos latiendo · contra: casi todo apagado, ella recortada contra la luz · tibia: recuperar, con las lámparas cálidas
// La oscuridad es de la sala, no de ella: su luz de cara no baja de 0,5 salvo en un apagón, que dura un golpe de música y siempre acaba en luz.
// Nada de estroboscopio: un cambio fuerte cada ocho segundos como mucho y el latido de los tubos no pasa de tres por segundo. Con «reducir movimiento», ni apagones ni latido.
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), mix = (a, b, u) => a + (b - a) * u, ss = (a, b, x) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u); };
// sala: todo · lamp: lámparas cálidas · zona: tubos · fan: ventilador · cara: la principal sobre ella · foco: el cañón del techo · haces: cabezas móviles · late: cuánto laten los tubos · amb: lo que le llega de la sala
const ESC = {
  plena:  { sala: 1.25, lamp: 1.35, zona: 1.15, fan: 1.0, tub: 1.00, cara: 1.05, foco: 0.95, haces: 0.0, late: 0.00, amb: 1.0 },
  tibia:  { sala: 1.00, lamp: 2.00, zona: 0.35, fan: 0.9, tub: 0.45, cara: 0.95, foco: 0.85, haces: 0.0, late: 0.00, amb: 0.8 },
  club:   { sala: 0.75, lamp: 0.00, zona: 0.55, fan: 0.4, tub: 0.95, cara: 0.66, foco: 1.20, haces: 1.0, late: 0.55, amb: 0.5 },
  contra: { sala: 0.70, lamp: 0.00, zona: 0.05, fan: 1.7, tub: 0.05, cara: 0.50, foco: 1.50, haces: 0.0, late: 0.00, amb: 0.3 },
  fiesta: { sala: 1.30, lamp: 1.2, zona: 1.25, fan: 1.2, tub: 1.10, cara: 1.10, foco: 1.20, haces: 1.0, late: 0.35, amb: 1.0 },
};
const GUION = { warmup: ['plena', 'plena', 'contra'], walk: ['plena', 'tibia'], jog: ['tibia', 'plena', 'contra'], recovery: ['tibia', 'contra'], run: ['plena', 'club', 'plena', 'contra'], fast: ['club', 'plena', 'club', 'contra'], sprint: ['club', 'club', 'plena'], cooldown: ['tibia', 'contra', 'plena'] };
const LARGO = { warmup: 32, walk: 32, jog: 32, recovery: 32, run: 32, fast: 24, sprint: 16, cooldown: 32 };      // golpes que dura cada escena
// segs: los tramos de la clase, para saber cuál es el último esfuerzo: sus 20 segundos finales van con todo encendido
export function crear(segs = []) { const DURO = ['sprint', 'fast', 'run'], U_ = DURO.map((z) => segs.map((q) => q.zone).lastIndexOf(z)).find((i) => i >= 0) ?? -1;
  const o = { ...ESC.plena, ap: 0 }; let g = 0, ph = 0, n = 0, esc = 'plena', seg = -1, ap = 0, apT = 99, tf = -1, t0 = -99;
  return { o, get esc() { return esc; },
    // f: el fotograma · voz: está hablando · cd: 0..1 cuenta atrás · fin: segundos desde que acabó la clase (o -1)
    paso(f, { voz, cd = 0, fin = -1, burst = 0 }) { const dt = Math.min(0.1, f.dt || 0), rm = f.reducedMotion, bp = clamp(f.bpm || 120, 60, 200) / 60, p = Number.isFinite(f.beatPhase) ? f.beatPhase : (f.time * bp) % 1;
      const golpe = p < ph - 0.5; ph = p; if (golpe) g++;
      const z = f.zone, L = GUION[z] || GUION.jog, ttn = Number.isFinite(f.timeToNext) ? f.timeToNext : 99, vivo = f.status === 'running' && !f.paused;
      if ((f.segIndex ?? 0) !== seg) { seg = f.segIndex ?? 0; g = 0; n = 0; esc = z === 'sprint' || z === 'fast' || z === 'run' ? 'plena' : L[0]; t0 = f.time; }      // cada tramo entra con la luz llena: se ve el color nuevo
      else if (vivo && golpe && g >= LARGO[z] * (n ? 1 : 0.5) && !voz && ttn > 9) { g = 0; n++; const q = L[n % L.length]; if (q !== esc) { if (!rm && (z === 'sprint' || z === 'fast' || z === 'run') && f.time - t0 > 8) { ap = 1 / bp; apT = 0; t0 = f.time; } esc = q; } }
      let E = ESC[esc], tension = 0;
      if (fin >= 0) { E = fin < 1.45 ? ESC.contra : ESC.fiesta; if (fin < 1.45 && !rm) apT = 99; }
      else if (!vivo) E = ESC.plena;
      else if (voz) E = esc === 'club' || esc === 'contra' ? { ...ESC.club, cara: 0.85, amb: 0.7, haces: 0.5, late: 0.15, sala: 0.8 } : E;      // mientras habla se la ve siempre
      else if (ttn < 9 && ttn > 0 && (f.nextZone === 'sprint' || f.nextZone === 'fast')) { tension = ss(9, 1.5, ttn); }      // antes de lo fuerte la nave se va apagando… y el cambio la enciende de golpe
      const fin20 = vivo && !voz && seg === U_ && ttn < 20; if (fin20) { E = ttn < 20 && ttn > 19 && !rm ? ESC.contra : ESC.fiesta; tension = 0; } o.gas = (fin20 && ttn < 18.9) || (fin >= 1.45 && fin < 6) ? 1 : 0;
      apT += dt; const a = !rm && apT < ap ? 1 : 0; o.ap = a;      // apagón: un golpe de música
      const sube = burst > 0.3, k = a ? 26 : sube || (apT < ap + 0.25 && ap) ? 22 : fin >= 0 && fin < 1.45 ? 9 : fin >= 1.45 && fin < 2.2 ? 20 : 1.7;
      for (const c in ESC.plena) { let w = E[c]; if (tension) w = mix(w, { sala: 0.70, lamp: 0, zona: 0.10, fan: 0.8, tub: 0.14, cara: 0.62, foco: 1.35, haces: 0, late: 0, amb: 0.4 }[c], tension); if (a) w = { sala: 0.5, lamp: 0, zona: 0.02, fan: 0.3, tub: 0.02, cara: 0.16, foco: 0.8, haces: 0, late: 0, amb: 0.1 }[c]; o[c] += (w - o[c]) * (1 - Math.exp(-dt * k)); }
      const l = bp <= 3 ? 1 : 0, env = Math.pow(1 - p, 2); const la = rm || !l ? 1 : 1 - o.late + o.late * 1.9 * env; o.zonaV = o.zona * la; o.tubV = o.tub * la;
      return o; } };
}
/** Confeti del final: papelitos que salen de las vigas y caen girando, cada uno con su peso. Una sola llamada de dibujo, todo en la tarjeta. paso(segundos desde el estallido, o -1, luz) */
export function confeti(ctx, raiz, uZona, n = 1100) {
  const { THREE } = ctx, rnd = ctx.rng(11), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1.6, 0, 1, -1.6, 0, 1, 1.6, 0, -1, 1.6, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const a = new Float32Array(n * 4), b = new Float32Array(n * 4); for (let i = 0; i < n; i++) { let x, z; do { x = (rnd() * 2 - 1) * 3.6; z = 7 - rnd() * 13; } while (Math.hypot(x, z) < 0.55); a.set([x, rnd(), z, rnd()], i * 4); b.set([rnd(), rnd(), rnd(), rnd()], i * 4); }
  g.setAttribute('a0', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('a1', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = n;
  const U = { uF: { value: -1 }, uZ: uZona, uL: { value: 1 } }, m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: U, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 a0, a1; uniform float uF; varying vec3 vN; varying float vC; void main() { float t = uF - 0.15 - a0.y * 5.0, v = 1.0 + 0.7 * a1.x, y = 5.9 - (v * max(t, 0.0) + 1.1 * (1.0 - exp(-max(t, 0.0) * 2.0))), fl = abs(a0.x) < 0.55 && abs(a0.z) < 1.1 ? 0.012 : -0.20; float land = step(y, fl); y = max(y, fl); float q = land > 0.5 ? 0.0 : t; vec3 ax = normalize(vec3(a1.y - 0.5, 0.3, a1.z - 0.5)); float an = q * (3.0 + 6.0 * a1.w) + a1.x * 6.0, c = cos(an), s = sin(an);
      vec3 p = position * 0.0135, n = vec3(0.0, 0.0, 1.0); if (land > 0.5) { p = p.xzy; n = n.xzy; float w = a1.w * 6.28; p.xz = mat2(cos(w), sin(w), -sin(w), cos(w)) * p.xz; } else { p.z += 0.004 * (position.y * position.y - 1.0); p = p * c + cross(ax, p) * s + ax * dot(ax, p) * (1.0 - c); n = n * c + cross(ax, n) * s + ax * dot(ax, n) * (1.0 - c); }
      vec3 w = vec3(a0.x + 0.28 * sin(q * 1.3 + a1.y * 20.0), y, a0.z + 0.28 * cos(q * 1.1 + a1.z * 20.0)) + p; vN = n; vC = a1.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(w, 1.0); if (t < 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
    fragmentShader: `precision highp float; varying vec3 vN; varying float vC; uniform vec3 uZ; uniform float uL; void main() { vec3 c = vC < 0.30 ? uZ : vC < 0.58 ? vec3(1.0, 0.28, 0.05) : vC < 0.78 ? vec3(1.0, 0.70, 0.24) : vec3(0.92); vec3 N = normalize(vN); gl_FragColor = vec4(c * uL * (0.10 + 0.85 * pow(abs(dot(N, normalize(vec3(0.3, 0.8, 0.5)))), 1.6)), 1.0); ${ctx.shaders.OUTPUT} }` }));
  m.frustumCulled = false; m.visible = false; raiz.add(m); return { paso(t, l = 1) { m.visible = t >= 0; U.uF.value = t; U.uL.value = l; } };
}
