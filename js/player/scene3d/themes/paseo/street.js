// COPIA GENERADA por tools/costa-lab/herramientas/a-la-app.sh: no editar aquí; se trabaja en tools/costa-lab/ y se vuelve a pasar el guion.
// RITMUP · costa-lab · MOBILIARIO del paseo: bancos de listones de madera con costados de fundición (miran al mar) y los
// alcorques de las palmeras (aro de piedra y tierra). Piezas con perfiles redondeados, sin cajas de canto vivo.
import { merge } from './geo.js';

/** Banco de paseo: 1,8 m, asiento y respaldo de listones redondeados, dos costados de fundición con reposabrazos. */
export function benchGeometry(THREE) {
  const L = 1.8;
  const col = (g, c) => { g.userData.color = c; return g; };
  const WOOD = [0.42, 0.25, 0.13]; const IRON = [0.05, 0.055, 0.06];
  const slatShape = (w, h, r) => {
    const s = new THREE.Shape();
    s.moveTo(-w / 2 + r, -h / 2); s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
    s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); s.lineTo(-w / 2 + r, h / 2);
    s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    return s;
  };
  const slat = (x, y, tilt) => {
    // listón a lo largo de z; sección en el plano x-y
    const g = new THREE.ExtrudeGeometry(slatShape(0.085, 0.032, 0.012), { depth: L, bevelEnabled: false, curveSegments: 3 });
    g.translate(0, 0, -L / 2);
    g.rotateZ(tilt);
    g.translate(x, y, 0);
    return col(g, WOOD);
  };
  const parts = [];
  // asiento (5 listones, cae 4° hacia atrás) y respaldo (4 listones, 16° tumbado). El banco mira a −x.
  for (let i = 0; i < 5; i++) parts.push(slat(-0.2 + i * 0.1, 0.45 - i * 0.007, -0.07));
  for (let i = 0; i < 4; i++) parts.push(slat(0.275 + i * 0.03, 0.56 + i * 0.105, Math.PI / 2 - 0.28));
  // costado de fundición: pata delantera, pata trasera que sube a sostener el respaldo, y reposabrazos curvo
  const side = new THREE.Shape();
  side.moveTo(-0.27, 0); side.lineTo(-0.21, 0); side.quadraticCurveTo(-0.2, 0.3, -0.24, 0.41); side.lineTo(0.26, 0.375);
  side.quadraticCurveTo(0.27, 0.2, 0.34, 0); side.lineTo(0.4, 0); side.quadraticCurveTo(0.33, 0.3, 0.36, 0.55);
  side.lineTo(0.43, 0.93); side.lineTo(0.385, 0.94); side.lineTo(0.32, 0.62); side.quadraticCurveTo(0.1, 0.7, -0.22, 0.64);
  side.quadraticCurveTo(-0.3, 0.63, -0.29, 0.57); side.quadraticCurveTo(-0.1, 0.62, 0.3, 0.56); side.lineTo(0.29, 0.44);
  side.lineTo(-0.27, 0.47); side.quadraticCurveTo(-0.25, 0.3, -0.27, 0);
  for (const z of [-L / 2 + 0.12, L / 2 - 0.17]) {
    const g = new THREE.ExtrudeGeometry(side, { depth: 0.05, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 6 });
    g.translate(0, 0, z);
    parts.push(col(g, IRON));
  }
  const out = merge(THREE, parts, { name: 'color', size: 3 });
  out.computeBoundingSphere();
  return out;
}

/** Alcorque: tierra oscura y aro de piedra de canto romo. */
export function pitGeometry(THREE) {
  const V = (x, y) => new THREE.Vector2(x, y);
  const soil = new THREE.LatheGeometry([V(0.0, 0.012), V(0.66, 0.012)], 28);
  soil.userData.color = [0.16, 0.11, 0.07];
  const ring = new THREE.LatheGeometry([V(0.66, 0.012), V(0.665, 0.04), V(0.69, 0.052), V(0.8, 0.052), V(0.825, 0.04), V(0.83, 0.0)], 28);
  ring.userData.color = [0.6, 0.57, 0.52];
  return merge(THREE, [soil, ring], { name: 'color', size: 3 });
}

/** Papelera de paseo: cubo de chapa perforada con aro y tapa abombada, sobre un pie. Todo de revolución. */
export function binGeometry(THREE) {
  const V = (x, y) => new THREE.Vector2(x, y);
  const body = new THREE.LatheGeometry([V(0.0, 0.2), V(0.17, 0.2), V(0.185, 0.22), V(0.2, 0.82), V(0.215, 0.84), V(0.215, 0.87), V(0.2, 0.89)], 14);
  body.userData.color = [0.2, 0.22, 0.23];
  const lid = new THREE.LatheGeometry([V(0.2, 0.89), V(0.215, 0.93), V(0.16, 1.0), V(0.0, 1.03)], 14);
  lid.userData.color = [0.13, 0.14, 0.15];
  const mouth = new THREE.LatheGeometry([V(0.0, 0.885), V(0.198, 0.885)], 14);
  mouth.userData.color = [0.02, 0.02, 0.02];
  const foot = new THREE.LatheGeometry([V(0.0, 0.0), V(0.13, 0.0), V(0.13, 0.02), V(0.035, 0.035), V(0.035, 0.2)], 10);
  foot.userData.color = [0.13, 0.14, 0.15];
  return merge(THREE, [body, lid, mouth, foot], { name: 'color', size: 3 });
}
