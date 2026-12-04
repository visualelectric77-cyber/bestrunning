// COPIA GENERADA por tools/costa-lab/herramientas/a-la-app.sh: no editar aquí; se trabaja en tools/costa-lab/ y se vuelve a pasar el guion.
// RITMUP · costa-lab · BICI DE PASEO hecha por código: cuadro de tubos, manillar, sillín, y aparte las ruedas (giran) y
// las bielas con sus pedales (giran con la fase del ciclista). Mira a +Z, origen en el suelo bajo el eje de pedalier.
// Medidas por defecto = las del clip `ride` de people/ (eje de pedalier a 0,29; bielas de 0,17; pedales a x = ±0,13;
// sillín en (0, 0,95, −0,22); puños en (±0,27, 1,06, 0,40); ruedas de radio 0,34 en z = +0,62 y −0,48).
import { merge } from './geo.js';

export const BIKE = { bb: [0, 0.29, 0], crank: 0.17, pedalX: 0.13, saddle: [0, 0.95, -0.22], grips: [0.27, 1.06, 0.4], wheelR: 0.34, front: 0.62, rear: -0.48 };

export function createBikeGeometries(THREE, dims = {}) {
  const d = { ...BIKE, ...dims };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const col = (g, c) => { g.userData.color = c; return g; };
  const up = V(0, 1, 0); const q = new THREE.Quaternion(); const m = new THREE.Matrix4();
  // tubo de a hasta b
  const tube = (a, b, r, n = 6) => {
    const dir = b.clone().sub(a); const len = dir.length();
    const g = new THREE.CylinderGeometry(r, r, len, n, 1, false);
    q.setFromUnitVectors(up, dir.normalize());
    m.compose(a.clone().add(b).multiplyScalar(0.5), q, V(1, 1, 1));
    return g.applyMatrix4(m);
  };
  const PAINT = [1, 1, 1]; const STEEL = [0.55, 0.56, 0.58]; const DARK = [0.04, 0.04, 0.045];
  const bb = V(...d.bb); const ar = V(0, d.wheelR, d.rear); const af = V(0, d.wheelR, d.front);
  const seatTop = V(0, d.saddle[1] - 0.05, d.saddle[2] + 0.02); const seatJ = V(0, 0.8, d.saddle[2] + 0.06);
  const headT = V(0, 0.96, d.grips[2] - 0.08); const headB = V(0, 0.7, d.grips[2] + 0.02);
  const parts = [];
  parts.push(col(tube(bb, seatJ, 0.019), PAINT), col(tube(seatJ, seatTop, 0.013), STEEL));
  parts.push(col(tube(seatJ, V(0, 0.9, headT.z), 0.017), PAINT), col(tube(bb, headB, 0.021), PAINT), col(tube(headB, headT, 0.021), PAINT));
  for (const sx of [-1, 1]) {
    parts.push(col(tube(V(sx * 0.03, bb.y, 0), V(sx * 0.065, ar.y, ar.z), 0.011, 5), PAINT));
    parts.push(col(tube(V(sx * 0.02, seatJ.y, seatJ.z), V(sx * 0.065, ar.y, ar.z), 0.009, 5), PAINT));
    parts.push(col(tube(V(sx * 0.02, headB.y, headB.z), V(sx * 0.055, af.y, af.z), 0.012, 5), PAINT));
  }
  // potencia, manillar y puños
  const barY = d.grips[1]; const barZ = d.grips[2];
  parts.push(col(tube(headT, V(0, barY, barZ - 0.06), 0.013), STEEL));
  parts.push(col(tube(V(-d.grips[0] - 0.05, barY, barZ), V(d.grips[0] + 0.05, barY, barZ), 0.011), STEEL));
  parts.push(col(tube(V(0, barY, barZ - 0.06), V(0, barY, barZ), 0.012), STEEL));
  for (const sx of [-1, 1]) parts.push(col(tube(V(sx * (d.grips[0] - 0.06), barY, barZ), V(sx * (d.grips[0] + 0.06), barY, barZ), 0.017), DARK));
  // sillín y guardabarros trasero
  parts.push(col(new THREE.SphereGeometry(0.5, 8, 5).scale(0.17, 0.07, 0.27).translate(d.saddle[0], d.saddle[1] - 0.035, d.saddle[2]), DARK));
  const mud = new THREE.TorusGeometry(d.wheelR + 0.035, 0.012, 4, 10, Math.PI * 0.62);
  mud.rotateY(Math.PI / 2).rotateX(-0.25).translate(0, ar.y, ar.z);
  parts.push(col(mud, STEEL));
  const frame = merge(THREE, parts, { name: 'color', size: 3, fill: [1, 1, 1] });

  // rueda (eje X): cubierta, llanta, buje y radios
  const wp = [];
  wp.push(col(new THREE.TorusGeometry(d.wheelR - 0.02, 0.02, 6, 22).rotateY(Math.PI / 2), DARK));
  wp.push(col(new THREE.TorusGeometry(d.wheelR - 0.045, 0.009, 4, 22).rotateY(Math.PI / 2), STEEL));
  wp.push(col(new THREE.CylinderGeometry(0.022, 0.022, 0.1, 6).rotateZ(Math.PI / 2), STEEL));
  for (let i = 0; i < 6; i++) wp.push(col(new THREE.CylinderGeometry(0.0035, 0.0035, (d.wheelR - 0.045) * 2, 3).rotateX((i * Math.PI) / 6), STEEL));
  const wheel = merge(THREE, wp, { name: 'color', size: 3, fill: [1, 1, 1] });

  // bielas, plato y pedales (eje X en el origen; pedal derecho arriba)
  const cp = [];
  cp.push(col(new THREE.CylinderGeometry(0.085, 0.085, 0.006, 14).rotateZ(Math.PI / 2).translate(0.055, 0, 0), STEEL));
  for (const sx of [-1, 1]) {
    cp.push(col(tube(V(sx * 0.075, 0, 0), V(sx * 0.075, sx * d.crank, 0), 0.011, 5), STEEL));
    cp.push(col(new THREE.CylinderGeometry(0.02, 0.02, 0.09, 6).rotateZ(Math.PI / 2).scale(1, 0.45, 2.1).translate(sx * d.pedalX, sx * d.crank, 0), DARK));
  }
  const cranks = merge(THREE, cp, { name: 'color', size: 3, fill: [1, 1, 1] });
  return { frame, wheel, cranks, dims: d };
}

export const BIKE_COLORS = [0xd9d6cf, 0x1c1d20, 0x9a2b23, 0x1f4a6e, 0x2f6b4f, 0xc98a1a, 0x6b6f76];
