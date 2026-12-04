// COPIA GENERADA por tools/costa-lab/herramientas/a-la-app.sh: no editar aquí; se trabaja en tools/costa-lab/ y se vuelve a pasar el guion.
// RITMUP · costa-lab · utilidades de geometría del paseo (perfiles barridos sin cantos vivos, unión de mallas, ruido
// que se repite, hileras sin fin). Lo de los perfiles viene del Costa de la app (js/player/scene3d/themes/costa.js).

/** Une varias BufferGeometry (posición, normal, uv y, si se pide, un atributo más) en una no indexada. */
export function merge(THREE, geos, extra = null) {
  const parts = geos.map((x) => (x.index ? x.toNonIndexed() : x));
  let n = 0;
  for (const x of parts) n += x.attributes.position.count;
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  const ex = extra ? new Float32Array(n * extra.size) : null;
  let o = 0;
  parts.forEach((x, gi) => {
    const c = x.attributes.position.count;
    pos.set(x.attributes.position.array, o * 3);
    nor.set(x.attributes.normal.array, o * 3);
    if (x.attributes.uv) uv.set(x.attributes.uv.array, o * 2);
    if (ex) {
      const src = x.attributes[extra.name];
      if (src) ex.set(src.array, o * extra.size);
      else { const v = geos[gi].userData?.[extra.name] ?? extra.fill ?? 0; for (let i = 0; i < c * extra.size; i++) ex[o * extra.size + i] = Array.isArray(v) ? v[i % extra.size] : v; }
    }
    o += c;
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (ex) out.setAttribute(extra.name, new THREE.BufferAttribute(ex, extra.size));
  return out;
}

// Trozos de perfil (plano x-y) para barrer a lo largo del paseo. La normal queda a la izquierda del avance.
export const line = (x0, y0, x1, y1) => {
  const dx = x1 - x0; const dy = y1 - y0; const l = Math.hypot(dx, dy);
  return [{ x: x0, y: y0, nx: -dy / l, ny: dx / l }, { x: x1, y: y1, nx: -dy / l, ny: dx / l }];
};
export const arc = (cx, cy, r, a0, a1, n = 5) => Array.from({ length: n + 1 }, (_, i) => {
  const a = a0 + ((a1 - a0) * i) / n;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), nx: Math.cos(a), ny: Math.sin(a) };
});
/** Bordillo de esquinas redondeadas: cara x0 (de y0 a h), lomo, cara x1 (hasta y1). */
export const kerbProfile = (x0, x1, h, r, y0, y1) => [
  line(x0, y0, x0, h - r), arc(x0 + r, h - r, r, Math.PI, Math.PI / 2, 3), line(x0 + r, h, x1 - r, h),
  arc(x1 - r, h - r, r, Math.PI / 2, 0, 3), line(x1, h - r, x1, y1),
];

/** Barre un perfil a lo largo de z (de z0 a z0 − len, nseg tramos). uv: u = metros de perfil / uDiv, v = 0..1. */
export function sweep(THREE, pieces, uDiv, { z0, len, nseg }) {
  let nv = 0;
  for (const p of pieces) nv += p.length;
  const rings = nseg + 1;
  const pos = new Float32Array(nv * rings * 3);
  const nor = new Float32Array(nv * rings * 3);
  const uv = new Float32Array(nv * rings * 2);
  const idx = [];
  let base = 0;
  let ulen = 0;
  for (const p of pieces) {
    for (let j = 0; j < p.length; j++) {
      if (j > 0) ulen += Math.hypot(p[j].x - p[j - 1].x, p[j].y - p[j - 1].y);
      for (let i = 0; i < rings; i++) {
        const k = (base + j) * rings + i;
        pos[k * 3] = p[j].x; pos[k * 3 + 1] = p[j].y; pos[k * 3 + 2] = z0 - (i / nseg) * len;
        nor[k * 3] = p[j].nx; nor[k * 3 + 1] = p[j].ny;
        uv[k * 2] = ulen / uDiv; uv[k * 2 + 1] = i / nseg;
      }
    }
    for (let j = 0; j < p.length - 1; j++) {
      for (let i = 0; i < nseg; i++) {
        const a = (base + j) * rings + i;
        const c = a + rings;
        idx.push(a, c, a + 1, a + 1, c, c + 1);
      }
    }
    base += p.length;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(idx);
  return out;
}

/** Ruido suave que se repite (dos canales distintos, R y G). */
export function tileNoise(ctx, n = 128, seed = 9137) {
  const { THREE } = ctx;
  const r = ctx.rng(seed);
  const layer = (cells) => {
    const v = new Float32Array(cells * cells);
    for (let i = 0; i < v.length; i++) v[i] = r();
    return (x, y) => {
      const fx = x * cells; const fy = y * cells;
      const x0 = Math.floor(fx); const y0 = Math.floor(fy);
      const tx = fx - x0; const ty = fy - y0;
      const sx = tx * tx * (3 - 2 * tx); const sy = ty * ty * (3 - 2 * ty);
      const at = (i, j) => v[(((j % cells) + cells) % cells) * cells + (((i % cells) + cells) % cells)];
      return (at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx) * (1 - sy) + (at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx) * sy;
    };
  };
  const chan = () => { const a = layer(4); const b = layer(8); const c = layer(16); const d = layer(32); return (x, y) => a(x, y) * 0.5 + b(x, y) * 0.27 + c(x, y) * 0.15 + d(x, y) * 0.08; };
  const R = chan(); const G = chan();
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const k = (y * n + x) * 4;
      data[k] = Math.round(255 * R(x / n, y / n));
      data[k + 1] = Math.round(255 * G(x / n, y / n));
      data[k + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** Número fijo en [0,1) para el elemento k del mundo (y una sal): mismo paseo siempre, sin Math.random. */
export function hash(k, s = 0) {
  let x = Math.imul((k | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((s | 0) + 1, 0xc2b2ae35);
  x ^= x >>> 15; x = Math.imul(x, 0x2c1b3c6d); x ^= x >>> 12; x = Math.imul(x, 0x297a2d39); x ^= x >>> 15;
  return (x >>> 0) / 4294967296;
}

/**
 * HILERA SIN FIN que no se repite: n huecos cada D metros (el hueco i está a (back − i)·D de ti, más lo que llevas
 * avanzado dentro del hueco). Cada hueco enseña el elemento k del mundo (k = base − back + i) y, cuando pasas un
 * hueco entero, todos enseñan el siguiente: layout(base) reescribe las instancias (matrices, colores…) con k. Como el
 * hueco i siempre está a la misma distancia, los primeros pueden llevar la malla detallada y el resto la sencilla.
 */
export function makeRow(THREE, parent, { D, n, back = 1, layout }) {
  const group = new THREE.Group();
  parent.add(group);
  let base = null;
  const row = {
    group, D, n, back,
    /** z local (dentro del grupo) del hueco i. */
    zOf: (i) => (back - i) * D,
    /** índice de mundo del hueco i con la base actual. */
    kOf: (i) => (base ?? 0) - back + i,
    update(S) {
      const b = Math.floor(S / D);
      group.position.z = S - b * D;
      if (b !== base) { base = b; layout(b, row); }
    },
  };
  return row;
}
