// COPIA GENERADA por tools/costa-lab/herramientas/a-la-app.sh: no editar aquí; se trabaja en tools/costa-lab/ y se vuelve a pasar el guion.
// RITMUP · costa-lab · LA PLAYA Y EL MAR con vida: zonas de hamacas con sombrillas de brezo, torres de socorrista,
// veleros a contraluz y gaviotas. Todo hecho por código (sin modelos de nadie), en hileras sin fin que no se repiten.
// Las sombras de lo que hay en la arena caen sobre la arena (cota de la playa) y se cortan antes del murete.
import { hash, makeRow, merge } from './geo.js';

const SET_D = 4.6;          // una sombrilla cada 4,6 m dentro de su zona
const ZONE = 26;            // huecos por tramo de playa (120 m): los 10 primeros llevan hamacas
const TOWER_D = 120;
const BOAT_D = 170;
const FLOCK_D = 260;
const BIRDS = 7;

export function createBeach(ctx, o) {
  const { THREE, root } = ctx;
  const { bend, shadows, std, look, SEA_X, BEACH_Y, clipX } = o;
  const col = (g, c) => { g.userData.color = c; return g; };
  const rrect = (w, h, r) => {
    const s = new THREE.Shape();
    s.moveTo(-w / 2 + r, -h / 2); s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
    s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); s.lineTo(-w / 2 + r, h / 2);
    s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    return s;
  };
  // tabla de cantos redondos: larga en z (len), sección w × h
  const board = (w, h, len, r = 0.012) => { const g = new THREE.ExtrudeGeometry(rrect(w, h, Math.min(r, h * 0.45)), { depth: len, bevelEnabled: false, curveSegments: 1 }); g.translate(0, 0, -len / 2); return g; };
  const tube = (r, len, seg = 6) => new THREE.CylinderGeometry(r, r, len, seg, 1, false);

  // ── sombrilla de brezo con dos hamacas ──
  const STRAW = [0.5, 0.38, 0.2]; const STRAW_D = [0.3, 0.22, 0.11]; const POLE = [0.34, 0.24, 0.14];
  const BED = [0.78, 0.77, 0.74]; const PAD = [[0.1, 0.27, 0.42], [0.72, 0.7, 0.62], [0.55, 0.2, 0.12]];
  function setGeometry(pad, far = false) {
    const parts = [];
    const seg = far ? 8 : 12;
    parts.push(col(tube(0.038, 2.3, far ? 4 : 6).translate(0, 1.15, 0), POLE));
    const V2 = (x, y) => new THREE.Vector2(x, y);
    // la falda de brezo: capa de arriba y, por debajo, el interior en sombra
    if (far) parts.push(col(new THREE.LatheGeometry([V2(0.0, 2.62), V2(0.6, 2.32), V2(1.36, 1.88)], seg), STRAW));
    else {
      // de cerca: más gajos, mechones de distinto tono, dos cercos más oscuros donde monta cada capa y el borde desigual
      const prof = [V2(0.0, 2.66), V2(0.1, 2.6), V2(0.42, 2.42), V2(0.62, 2.32), V2(0.82, 2.2), V2(1.02, 2.1), V2(1.2, 1.99), V2(1.38, 1.87)];
      const SEGN = 18; const np = prof.length;
      const th = new THREE.LatheGeometry(prof, SEGN);
      const P = th.attributes.position; const cl = new Float32Array(P.count * 3);
      for (let i = 0; i <= SEGN; i++) for (let j = 0; j < np; j++) {
        const v = i * np + j; const ii = i % SEGN;
        if (j === np - 1) {
          const k = 1 + 0.08 * (hash(ii * 7 + j, 311) - 0.5);
          P.setXYZ(v, P.getX(v) * k, P.getY(v) - 0.07 * hash(ii * 5 + j, 317), P.getZ(v) * k);
        }
        const f = 0.8 + 0.3 * hash(ii, 331) + 0.16 * hash(ii * 13 + j, 337) - (j === 3 || j === 5 ? 0.24 : 0);
        cl[v * 3] = STRAW[0] * f; cl[v * 3 + 1] = STRAW[1] * f; cl[v * 3 + 2] = STRAW[2] * f;
      }
      th.setAttribute('color', new THREE.BufferAttribute(cl, 3));
      parts.push(th);
    }
    parts.push(col(new THREE.LatheGeometry(far ? [V2(1.36, 1.88), V2(0.04, 2.3)] : [V2(1.34, 1.87), V2(1.2, 1.94), V2(0.6, 2.18), V2(0.04, 2.28)], far ? seg : 18), STRAW_D));
    for (const dz of [-0.78, 0.78]) {
      if (far) {      // de lejos, cada hamaca es su colchoneta
        parts.push(col(new THREE.BoxGeometry(1.26, 0.07, 0.58).translate(-0.3, 0.34, dz), pad), col(new THREE.BoxGeometry(0.7, 0.07, 0.58).rotateZ(0.62).translate(0.6, 0.53, dz), pad));
        continue;
      }
      // hamaca: asiento, respaldo levantado y patas; mira al mar (pies hacia −x)
      const seat = board(0.62, 0.05, 1.28).rotateY(Math.PI / 2).translate(-0.3, 0.3, dz);
      const back = board(0.62, 0.05, 0.72).rotateY(Math.PI / 2).rotateZ(0.62).translate(0.62, 0.5, dz);
      const padS = board(0.56, 0.06, 1.22, 0.025).rotateY(Math.PI / 2).translate(-0.3, 0.355, dz);
      const padB = board(0.56, 0.06, 0.66, 0.025).rotateY(Math.PI / 2).rotateZ(0.62).translate(0.6, 0.545, dz);
      parts.push(col(seat, BED), col(back, BED), col(padS, pad), col(padB, pad));
      for (const lx of [-0.8, 0.2]) for (const lz of [-0.26, 0.26]) parts.push(col(tube(0.022, 0.3, 4).translate(lx, 0.15, dz + lz), BED));
    }
    return merge(THREE, parts, { name: 'color', size: 3, fill: [1, 1, 1] });
  }

  // ── torre de socorrista: plataforma sobre cuatro patas abiertas, caseta con tejado a dos aguas, rampa y bandera ──
  function towerGeometry() {
    const W = [0.8, 0.79, 0.75]; const T = [0.62, 0.14, 0.1]; const R = [0.16, 0.3, 0.44]; const FLAG = [0.12, 0.5, 0.2];
    const parts = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(col(tube(0.06, 2.5, 6).rotateZ(-sx * 0.1).rotateX(sz * 0.1).translate(sx * 0.95, 1.2, sz * 0.95), W));
    parts.push(col(new THREE.ExtrudeGeometry(rrect(2.6, 2.6, 0.08), { depth: 0.12, bevelEnabled: false, curveSegments: 2 }).rotateX(-Math.PI / 2).translate(0, 2.34, 0), W));
    parts.push(col(new THREE.ExtrudeGeometry(rrect(1.7, 1.7, 0.06), { depth: 1.7, bevelEnabled: false, curveSegments: 2 }).rotateX(-Math.PI / 2).translate(0.3, 2.46, 0), W));
    // franja de color y hueco de la ventana que mira al mar
    parts.push(col(new THREE.ExtrudeGeometry(rrect(1.74, 1.74, 0.06), { depth: 0.26, bevelEnabled: false, curveSegments: 2 }).rotateX(-Math.PI / 2).translate(0.3, 2.46, 0), T));
    parts.push(col(board(1.1, 0.02, 0.6, 0.008).rotateX(Math.PI / 2).rotateY(Math.PI / 2).translate(-0.56, 3.45, 0), [0.06, 0.08, 0.1]));
    const roof = new THREE.Shape(); roof.moveTo(-1.15, 0); roof.lineTo(0, 0.62); roof.lineTo(1.15, 0); roof.lineTo(-1.15, 0);
    parts.push(col(new THREE.ExtrudeGeometry(roof, { depth: 2.1, bevelEnabled: false }).translate(0, 4.16, -1.05).rotateY(Math.PI / 2).translate(0.3, 0, 0), R));
    // rampa hacia tierra y barandilla de la plataforma
    parts.push(col(board(0.8, 0.06, 3.2).rotateY(Math.PI / 2).rotateZ(-0.82).translate(2.35, 1.2, 0.7), W));
    for (const sz of [-1.24, 1.24]) parts.push(col(tube(0.025, 2.5, 5).rotateZ(Math.PI / 2).translate(0, 3.3, sz), W));
    parts.push(col(tube(0.025, 2.5, 5).rotateX(Math.PI / 2).translate(-1.24, 3.3, 0), W));
    for (const sx of [-1.24, 0, 1.24]) for (const sz of [-1.24, 1.24]) parts.push(col(tube(0.025, 0.9, 5).translate(sx, 2.88, sz), W));
    parts.push(col(tube(0.022, 2.4, 5).translate(-0.5, 5.6, 0.8), W));
    parts.push(col(new THREE.PlaneGeometry(0.9, 0.55).translate(-0.5 + 0.47, 6.45, 0.8), FLAG));
    return merge(THREE, parts, { name: 'color', size: 3, fill: [1, 1, 1] });
  }

  // ── velero: casco afilado, palo, mayor y foque ──
  function boatGeometry() {
    const hull = new THREE.Shape();
    hull.moveTo(-4.2, 0); hull.quadraticCurveTo(-3.6, 1.25, 0.2, 1.3); hull.quadraticCurveTo(3.2, 1.0, 4.6, 0);
    hull.quadraticCurveTo(3.2, -1.0, 0.2, -1.3); hull.quadraticCurveTo(-3.6, -1.25, -4.2, 0);
    const h = new THREE.ExtrudeGeometry(hull, { depth: 0.85, bevelEnabled: true, bevelThickness: 0.25, bevelSize: 0.22, bevelSegments: 2, curveSegments: 6 });
    h.rotateX(-Math.PI / 2).translate(0, -0.2, 0);
    const cabin = new THREE.ExtrudeGeometry(rrect(2.6, 1.3, 0.3), { depth: 0.45, bevelEnabled: false, curveSegments: 3 }).rotateX(-Math.PI / 2).translate(-0.6, 0.85, 0);
    const mast = tube(0.07, 10.5, 6).translate(0.6, 6.1, 0);
    const boom = tube(0.05, 4.2, 5).rotateZ(Math.PI / 2).translate(-1.5, 1.9, 0);
    return merge(THREE, [col(h, [0.82, 0.82, 0.8]), col(cabin, [0.7, 0.7, 0.68]), col(mast, [0.55, 0.55, 0.55]), col(boom, [0.55, 0.55, 0.55])], { name: 'color', size: 3, fill: [1, 1, 1] });
  }
  function sailGeometry() {
    const tri = (a, b, c) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([...a, ...b, ...c]), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(6), 2)); g.computeVertexNormals(); return g; };
    // la mayor embolsa un poco (tres paños) y el foque va a proa
    const m = [];
    const top = [0.55, 11.1, 0]; const tack = [0.5, 2.0, 0]; const clew = [-3.5, 2.0, 0.5];
    const mid = [-1.3, 5.6, 0.55];
    m.push(tri(top, tack, mid), tri(tack, clew, mid), tri(top, mid, clew));
    m.push(tri([0.7, 10.2, 0], [4.3, 0.95, 0], [1.0, 1.6, 0.6]));
    return merge(THREE, m);
  }

  const paint = std(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 }));
  const sunC = new THREE.Color().setRGB(...look.sunLight);
  const sailMat = std(new THREE.MeshStandardMaterial({ color: 0xe9e6de, roughness: 0.9, metalness: 0, side: THREE.DoubleSide, emissive: sunC.clone().multiplyScalar(0.34) }));
  const birdMat = std(new THREE.MeshStandardMaterial({ color: 0xcfd0d2, roughness: 0.9, metalness: 0, side: THREE.DoubleSide }));

  // sombra sobre la arena: como la del paseo pero a la cota de la playa y sin pasar de `clipX` (detrás queda el murete)
  const beachSh = new THREE.ShaderMaterial({
    uniforms: { ...shadows.shU, uBeach: { value: new THREE.Vector2(clipX, BEACH_Y + 0.03) } },
    vertexShader: /* glsl */ `
${bend.glsl}
uniform vec4 uShSun;
uniform vec2 uBeach;
void main() {
  vec4 p = vec4(position, 1.0);
  #ifdef USE_INSTANCING
  p = instanceMatrix * p;
  #endif
  vec3 w = (modelMatrix * p).xyz;
  float tn = bendTurn(w.z);
  float c = cos(tn), s = sin(tn);
  vec3 L = vec3(uShSun.x * c + uShSun.z * s, uShSun.y, -uShSun.x * s + uShSun.z * c);
  float k = max(w.y - uBeach.y, 0.0) / max(L.y, 0.02);
  float dx = -L.x * k;
  if (dx > 0.0) k *= min(1.0, max(uBeach.x - w.x, 0.0) / dx);
  w -= L * k;
  w.y = uBeach.y;
  w.x += bendX(w.z);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`,
    fragmentShader: 'void main() { gl_FragColor = vec4(1.0, 0.0, 1.0, 1.0); }',      // canal verde: solo la arena lo lee
    depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
  });

  const dummy = new THREE.Object3D();
  const inst = (geo, mat, n, parent) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.count = 0; parent.add(m); return m; };

  // zonas de hamacas: dos filas paralelas a la orilla
  const nSet = Math.ceil(240 / SET_D) + 4;
  const sets = []; const setsFar = [];
  const NEAR_SETS = 3 + Math.ceil(70 / SET_D);       // huecos con la pieza detallada (hasta unos 70 m)
  const setRow = makeRow(THREE, root, {
    D: SET_D, n: nSet, back: 3,
    layout(_b, row) {
      const cnt = PAD.map(() => 0); const cntF = PAD.map(() => 0);
      for (let i = 0; i < nSet; i++) {
        const k = row.kOf(i);
        const zone = Math.floor(k / ZONE);
        if (k - zone * ZONE >= 10 || hash(zone, 5) > 0.8) continue;
        const pad = Math.floor(hash(zone, 7) * PAD.length) % PAD.length;
        for (let r = 0; r < 2; r++) {
          if (hash(k * 2 + r, 11) > 0.9) continue;
          dummy.position.set(SEA_X + 11.6 + r * 3.5 + 0.3 * (hash(k * 2 + r, 13) - 0.5), BEACH_Y, row.zOf(i) + (r ? SET_D * 0.5 : 0) + 0.4 * (hash(k * 2 + r, 17) - 0.5));
          dummy.rotation.set(0, 0.25 * (hash(k * 2 + r, 19) - 0.5), 0);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          if (i < NEAR_SETS) sets[pad].setMatrixAt(cnt[pad]++, dummy.matrix); else setsFar[pad].setMatrixAt(cntF[pad]++, dummy.matrix);
        }
      }
      sets.forEach((m, j) => { m.count = cnt[j]; m.visible = cnt[j] > 0; m.instanceMatrix.needsUpdate = true; });
      setsFar.forEach((m, j) => { m.count = cntF[j]; m.visible = cntF[j] > 0; m.instanceMatrix.needsUpdate = true; });
    },
  });
  PAD.forEach((pad) => {
    const m = inst(setGeometry(pad), paint, NEAR_SETS * 2, setRow.group); sets.push(m); shadows.cast(m, beachSh);
    const mf = inst(setGeometry(pad, true), paint, nSet * 2, setRow.group); setsFar.push(mf); shadows.cast(mf, beachSh);
  });

  // torres de socorrista, en el claro entre dos zonas
  const nTow = Math.ceil(420 / TOWER_D) + 2;
  let towers;
  const towRow = makeRow(THREE, root, {
    D: TOWER_D, n: nTow, back: 1,
    layout(_b, row) {
      let c = 0;
      for (let i = 0; i < nTow; i++) {
        const k = row.kOf(i);
        if (hash(k, 23) > 0.62) continue;
        dummy.position.set(SEA_X + 10.5, BEACH_Y, row.zOf(i) - 84 - 10 * hash(k, 29));
        dummy.rotation.set(0, 0.2 * (hash(k, 31) - 0.5), 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        towers.setMatrixAt(c++, dummy.matrix);
      }
      towers.count = c; towers.visible = c > 0; towers.instanceMatrix.needsUpdate = true;
    },
  });
  towers = inst(towerGeometry(), paint, nTow, towRow.group);
  shadows.cast(towers, beachSh);

  // veleros: lejos, cada uno a su distancia y con su rumbo; cabecean despacio
  const nBoat = Math.ceil(900 / BOAT_D) + 2;
  let hulls; let sails;
  const BO = [];
  const boatRow = makeRow(THREE, root, {
    D: BOAT_D, n: nBoat, back: 1,
    layout(_b, row) {
      BO.length = 0;
      for (let i = 0; i < nBoat; i++) {
        const k = row.kOf(i);
        if (hash(k, 41) > 0.7) continue;
        BO.push({ x: SEA_X - 55 - 330 * hash(k, 43) * hash(k, 44), z: row.zOf(i) + BOAT_D * (hash(k, 47) - 0.5), h: Math.PI * 2 * hash(k, 53), s: 0.85 + 0.7 * hash(k, 59), ph: 6.28 * hash(k, 61) });
      }
    },
  });
  hulls = inst(boatGeometry(), paint, nBoat, boatRow.group);
  sails = inst(sailGeometry(), sailMat, nBoat, boatRow.group);

  // gaviotas: cuerpo y dos alas que baten; cada bandada da vueltas sobre un punto de la playa
  const body = new THREE.SphereGeometry(0.5, 6, 4).scale(0.16, 0.14, 0.62);
  const wing = (side) => {
    const g = new THREE.BufferGeometry();
    const s = side;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0.14, s * 0.34, 0.02, 0.12, s * 0.34, 0.02, -0.1, 0, 0, 0.14, s * 0.34, 0.02, -0.1, 0, 0, -0.12,
      s * 0.34, 0.02, 0.12, s * 0.74, 0, -0.02, s * 0.34, 0.02, -0.1]), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(18), 2));
    g.computeVertexNormals();
    return g;
  };
  const NB = BIRDS * 2;
  const bBody = inst(body, birdMat, NB, root); const bL = inst(wing(1), birdMat, NB, root); const bR = inst(wing(-1), birdMat, NB, root);
  const wq = new THREE.Quaternion(); const zAxis = new THREE.Vector3(0, 0, 1); const m4 = new THREE.Matrix4();

  return {
    update(f, S) {
      const time = f.time ?? 0;
      setRow.update(S); towRow.update(S); boatRow.update(S);
      // veleros
      BO.forEach((b, i) => {
        dummy.position.set(b.x, BEACH_Y - 0.05 + 0.08 * Math.sin(time * 0.7 + b.ph), b.z);
        dummy.rotation.set(0.03 * Math.sin(time * 0.6 + b.ph), b.h, 0.07 + 0.04 * Math.sin(time * 0.45 + b.ph));
        dummy.scale.setScalar(b.s);
        dummy.updateMatrix();
        hulls.setMatrixAt(i, dummy.matrix); sails.setMatrixAt(i, dummy.matrix);
      });
      hulls.count = sails.count = BO.length;
      hulls.visible = sails.visible = BO.length > 0;
      hulls.instanceMatrix.needsUpdate = true; sails.instanceMatrix.needsUpdate = true;
      // gaviotas: las dos bandadas más cercanas por delante
      const k0 = Math.floor((S - 60) / FLOCK_D);
      let n = 0;
      for (let fk = k0; fk <= k0 + 1; fk++) {
        const cs = fk * FLOCK_D + 130 + 80 * hash(fk, 71);
        const cx = SEA_X + 6 + 10 * hash(fk, 73);
        const few = 3 + Math.floor(hash(fk, 79) * (BIRDS - 2));
        for (let i = 0; i < few; i++) {
          const id = fk * 16 + i;
          const w = (0.22 + 0.2 * hash(id, 83)) * (hash(id, 85) < 0.5 ? 1 : -1);
          const a = time * w + 6.28 * hash(id, 87);
          const r = 7 + 16 * hash(id, 89);
          const x = cx + r * Math.cos(a);
          const z = -(cs - S) + r * 1.5 * Math.sin(a);
          const y = 7 + 13 * hash(id, 91) + 1.6 * Math.sin(time * 0.31 + id);
          dummy.position.set(x, y, z);
          // mira hacia donde vuela y se inclina hacia dentro del giro
          dummy.rotation.set(0, Math.atan2(-Math.sin(a) * w, 1.5 * Math.cos(a) * w), 0);
          dummy.rotateZ(-0.35 * Math.sign(w));
          dummy.scale.setScalar(1.25);
          dummy.updateMatrix();
          bBody.setMatrixAt(n, dummy.matrix);
          // aleteo a ratos; el resto del tiempo planea con las alas algo levantadas
          const flap = Math.sin(time * 0.5 + id * 1.3) > 0.1 ? Math.sin(time * 8.5 + id) * 0.6 : 0.16;
          wq.setFromAxisAngle(zAxis, flap); m4.makeRotationFromQuaternion(wq); m4.premultiply(dummy.matrix); bL.setMatrixAt(n, m4);
          wq.setFromAxisAngle(zAxis, -flap); m4.makeRotationFromQuaternion(wq); m4.premultiply(dummy.matrix); bR.setMatrixAt(n, m4);
          n++;
        }
      }
      for (const m of [bBody, bL, bR]) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; }
    },
    dispose() {
      for (const m of [...sets, ...setsFar, towers, hulls, sails, bBody, bL, bR]) m.geometry.dispose();
      paint.dispose(); sailMat.dispose(); birdMat.dispose(); beachSh.dispose();
    },
  };
}
