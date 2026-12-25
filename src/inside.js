// Everything inside the cell body. An illustration: shapes and sizes are simplified.
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { S, thinning, leaving, tubeLeft, withId } from "./shared.js";

export const NUCLEUS = { c: new THREE.Vector3(-0.2, 0.12, -0.12), r: 0.86 };
const CUT = 0.62; // half-angle of the window in the nucleus, radians from the viewer's direction

function rngFrom(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const flesh = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.4, ...o });

function tag(obj, part) { obj.traverse((o) => { o.userData.part = part; }); return obj; }

/** A closed, thin, curved sheet around the nucleus. at(a, b, off) gives a point on it. */
function sheet(R, a0, a1, b0, b1, half, wob) {
  const na = 96, nb = 40, pos = [], idx = [];
  const at = (a, b, off) => {
    const r = R + off + 0.035 * Math.sin(5 * a + wob) * Math.cos(3.4 * b + wob * 2) + 0.02 * Math.sin(11 * a + wob * 3);
    return V(Math.cos(b) * Math.cos(a) * r, Math.cos(b) * Math.sin(a) * r, Math.sin(b) * r).add(NUCLEUS.c);
  };
  for (const side of [1, -1]) for (let i = 0; i <= na; i++) for (let j = 0; j <= nb; j++) {
    const u = (i / na) * 2 - 1, v = (j / nb) * 2 - 1;
    const t = half * Math.sqrt(Math.max(0, 1 - u ** 24)) * Math.sqrt(Math.max(0, 1 - v ** 24));
    const a = a0 + (a1 - a0) * (i / na), edge = 0.09 * Math.sin(a * 6 + wob * 1.7);
    const p = at(a, b0 + (b1 + edge * (j / nb) - b0) * (j / nb), side * t);
    pos.push(p.x, p.y, p.z);
  }
  const n1 = (na + 1) * (nb + 1);
  for (let s = 0; s < 2; s++) for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) {
    const k = s * n1 + i * (nb + 1) + j, l = k + nb + 1;
    s === 0 ? idx.push(k, l, k + 1, l, l + 1, k + 1) : idx.push(k, k + 1, l, l, k + 1, l + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return { g, at };
}

function dots(points, r, material) {
  const ball = new THREE.IcosahedronGeometry(r, r > 0.03 ? 2 : r > 0.012 ? 1 : 0); ball.setAttribute("normal", ball.attributes.position.clone()); ball.normalizeNormals(); // small ones: few faces, round shading
  const m = new THREE.InstancedMesh(ball, material, points.length), M = new THREE.Matrix4();
  points.forEach((p, i) => m.setMatrixAt(i, M.makeTranslation(p.x, p.y, p.z)));
  m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); m.userData.noAO = r < 0.03;
  return m;
}

const ss = THREE.MathUtils.smoothstep;
/** A motor protein under its cargo, far larger than life: a stem and two feet on the tube. R cargo radius, H cargo centre above the tube's axis, T tube radius. */
function motorGeo(R, H, T) {
  const foot = R * 0.3, y = -(H - T - foot * 0.7), stem = new THREE.CylinderGeometry(R * 0.13, R * 0.13, -y - R * 0.85, 6); stem.translate(0, (y - R * 0.85) / 2, 0);
  return mergeGeometries([stem, ...[1, -1].map((d) => { const f = new THREE.SphereGeometry(foot, 10, 8); f.translate(d * foot * 1.15, y, 0); return f; })]);
}
/** Tau on the tubes: short flecks along each path. sink(p, rnd) says where a fleck ends up in the disease. */
function tauFlecks(paths, tubeR, size, per, sink, seed, want) {
  const rnd = rngFrom(seed), n = paths.length * per, g = new THREE.CapsuleGeometry(size * 0.2, size, 2, 6), to = new Float32Array(n * 3), sd = new Float32Array(n);
  const m = new THREE.InstancedMesh(g, leaving(flesh("#aaa3f0", { roughness: 0.5 })), n), M = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = V(0, 1, 0), one = V(1, 1, 1); let first = null, best = Infinity;
  paths.forEach((c, k) => { for (let i = 0; i < per; i++) {
    const f = 0.06 + (0.88 * (i + rnd())) / per, t = c.getTangentAt(f), side = V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(t).normalize(), p = c.getPointAt(f).addScaledVector(side, tubeR + size * 0.2), j = k * per + i;
    m.setMatrixAt(j, M.compose(p, q.setFromUnitVectors(Y, t), one)); sink(p, rnd).toArray(to, j * 3); sd[j] = rnd(); const far = want ? p.distanceTo(want) : j; if (far < best) { best = far; first = p.clone(); }
  } });
  g.setAttribute("aTo", new THREE.InstancedBufferAttribute(to, 3)); g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(sd, 1)); m.frustumCulled = false; m.userData.noAO = true; m.userData.first = first; return m;
}

function mitochondrion(len, rad, mats) {
  const g = new THREE.Group(), prof = [], N = 14;
  const cap = (r, h) => { const o = []; for (let i = 0; i <= N; i++) { const t = -Math.PI / 2 + (i / N) * (Math.PI / 2); o.push([Math.cos(t) * r, -h + Math.sin(t) * r]); } for (let i = 0; i <= N; i++) { const t = (i / N) * (Math.PI / 2); o.push([Math.cos(t) * r, h + Math.sin(t) * r]); } return o; };
  const outer = cap(rad, len / 2), inner = cap(rad * 0.86, len / 2).reverse();
  for (const p of [...outer, ...inner]) prof.push(new THREE.Vector2(Math.max(p[0], 0.0001), p[1]));
  prof.push(prof[0].clone());
  const open = 1.02;
  g.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 40, open, Math.PI * 2 - 2 * open), mats.shell));
  for (const s of [1, -1]) { const c = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(prof.slice(0, -1))), mats.lip); c.rotation.y = s * open - Math.PI / 2; g.add(c); }
  const discs = [], n = Math.round((len + rad) / 0.062);
  for (let i = 0; i < n; i++) {
    const y = -len / 2 - rad * 0.45 + ((len + rad * 0.9) * i) / (n - 1), over = Math.max(0, Math.abs(y) - len / 2), r = Math.sqrt(Math.max(0.0001, (rad * 0.86) ** 2 - over * over)) * 0.93;
    const e = new THREE.SphereGeometry(r, 20, 8); e.scale(0.86, 0.016 / r, 0.9); e.rotateZ(0.16 * Math.sin(i * 2.1)); e.translate((i % 2 ? 1 : -1) * r * 0.13, y, -r * 0.06); discs.push(e);
  }
  g.add(new THREE.Mesh(mergeGeometries(discs), mats.fold));
  return g;
}

export function buildInside(axon) {
  const rnd = rngFrom(5), group = new THREE.Group(), anchors = {}, C = NUCLEUS.c, R = NUCLEUS.r;

  // ---- nucleus: a double wall with a window, pores, chromatin and the nucleolus
  const nuc = new THREE.Group(); nuc.position.copy(C);
  const wall = flesh("#6d5bd0", { side: THREE.DoubleSide, roughness: 0.5 });
  for (const r of [R, R * 0.945]) { const s = new THREE.SphereGeometry(r, 72, 48, 0, Math.PI * 2, CUT, Math.PI - CUT); s.rotateX(Math.PI / 2); nuc.add(new THREE.Mesh(s, r === R ? wall : flesh("#4a3aa6", { side: THREE.DoubleSide, roughness: 0.6 }))); }
  const lip = new THREE.Mesh(new THREE.TorusGeometry(R * 0.972 * Math.sin(CUT), 0.027, 14, 90), flesh("#a89af0")); lip.position.z = R * 0.972 * Math.cos(CUT); nuc.add(lip);
  const poreG = new THREE.TorusGeometry(0.03, 0.0115, 6, 12), poreM = flesh("#b9adf7"), poreP = [];
  const N = 230; for (let i = 0; i < N; i++) { const y = 1 - (2 * (i + 0.5)) / N, a = i * 2.39996; const p = V(Math.sqrt(1 - y * y) * Math.cos(a), y, Math.sqrt(1 - y * y) * Math.sin(a)); if (p.z < Math.cos(CUT) - 0.09) poreP.push(p); }
  const pores = new THREE.InstancedMesh(poreG, poreM, poreP.length), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion();
  poreP.forEach((p, i) => pores.setMatrixAt(i, M4.compose(p.clone().multiplyScalar(R * 1.002), Q.setFromUnitVectors(V(0, 0, 1), p), V(1, 1, 1)))); nuc.add(pores);
  const chrom = [];
  for (let k = 0; k < 15; k++) {
    let p = V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.7).multiplyScalar(0.9), d = V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(); const pts = [];
    for (let i = 0; i < 46; i++) { d.add(V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.95)); if (p.length() > R * 0.72) d.addScaledVector(p, -0.9); if (p.z > 0.4) d.z -= 0.7; d.normalize(); p = p.clone().addScaledVector(d, 0.075); if (p.length() > R * 0.86) p.setLength(R * 0.86); pts.push(p); }
    chrom.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 130, 0.0155, 6));
  }
  nuc.add(new THREE.Mesh(mergeGeometries(chrom), flesh("#d9a4e8", { roughness: 0.55 })));
  tag(nuc, "nucleus");
  let nlG = new THREE.IcosahedronGeometry(0.235, 10); nlG.deleteAttribute("uv"); nlG.deleteAttribute("normal"); nlG = mergeVertices(nlG); const np = nlG.attributes.position;
  for (let i = 0; i < np.count; i++) { const p = V(np.getX(i), np.getY(i), np.getZ(i)); p.multiplyScalar(1 + 0.05 * Math.sin(p.x * 31) * Math.sin(p.y * 27 + 1) + 0.04 * Math.sin(p.z * 38 + p.x * 19)); np.setXYZ(i, p.x, p.y, p.z); }
  nlG.computeVertexNormals();
  const nucleolus = tag(new THREE.Mesh(nlG, flesh("#f0508c", { emissive: "#7a1240", emissiveIntensity: 0.5 })), "nucleolus"); nucleolus.position.set(0.12, -0.05, 0.3); nuc.add(nucleolus);
  group.add(nuc);
  anchors.nucleus = C.clone().add(V(-R * 0.45, -R * 0.68, R * 0.55)); anchors.nucleolus = C.clone().add(V(0.14, -0.06, 0.52));

  // ---- rough ER: nested sheets on one side of the nucleus, with ribosomes
  const er = new THREE.Group(), ribo = [], erM = [flesh("#2f9fb3", { side: THREE.DoubleSide }), flesh("#3bb0be", { side: THREE.DoubleSide })];
  for (let k = 0; k < 6; k++) {
    const r = R + 0.13 + k * 0.105, a0 = 1.75 + k * 0.035, a1 = 4.1 - k * 0.07, b1 = 0.52 - k * 0.075, s = sheet(r, a0, a1, -0.95, b1, 0.024, k * 1.3);
    er.add(new THREE.Mesh(s.g, erM[k % 2]));
    for (let i = 0; i < 300; i++) { const a = a0 + (a1 - a0) * (0.03 + 0.94 * rnd()), f = Math.pow(rnd(), 0.5) * 0.97; ribo.push(s.at(a, -0.95 + (b1 + 0.95) * f, (rnd() < 0.5 ? -1 : 1) * 0.034)); }
  }
  er.add(dots(ribo, 0.0145, flesh("#ffe3b0", { roughness: 0.6 })));
  group.add(tag(er, "er")); anchors.er = C.clone().add(V(-1.16, -0.52, 0.42));

  // ---- Golgi: a stack of curved discs with vesicles around the rims
  const golgi = new THREE.Group();
  for (let k = 0; k < 6; k++) {
    const rad = 0.47 - 0.028 * Math.abs(k - 2.2) - 0.012 * k, prof = [], n = 22, bowl = 0.34;
    const h = (t) => 0.017 + 0.021 * THREE.MathUtils.smoothstep(t, 0.72, 0.97);
    for (let i = 0; i <= n; i++) { const t = i / n; prof.push(new THREE.Vector2(Math.max(0.0001, rad * t), bowl * rad * t * t - h(t))); }
    for (let i = 1; i < 8; i++) { const q = -Math.PI / 2 + (i / 8) * Math.PI; prof.push(new THREE.Vector2(rad + Math.cos(q) * 0.038, bowl * rad + Math.sin(q) * 0.038)); }
    for (let i = n; i >= 0; i--) { const t = i / n; prof.push(new THREE.Vector2(Math.max(0.0001, rad * t), bowl * rad * t * t + h(t))); }
    const g = new THREE.LatheGeometry(prof, 60), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), f = 1 + 0.07 * Math.sin(3 * a + k) + 0.035 * Math.sin(7 * a + 2 * k); p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * f * 0.8); p.setY(i, p.getY(i) + 0.02 * Math.sin(2 * a + k * 0.6)); }
    g.computeVertexNormals(); const m = new THREE.Mesh(g, flesh(["#f2a93b", "#f0a02f", "#eb9429", "#e58726", "#dd7a25", "#d56d26"][k], { side: THREE.DoubleSide })); m.position.y = k * 0.094 - 0.2; golgi.add(m);
  }
  const gv = []; for (let i = 0; i < 26; i++) { const a = rnd() * 6.283, q = 0.52 + rnd() * 0.13; gv.push(V(Math.cos(a) * q, -0.22 + rnd() * 0.62, Math.sin(a) * q * 0.8)); }
  golgi.add(dots(gv, 0.036, flesh("#ffc766")));
  golgi.position.set(1.17, -0.72, 0.12); golgi.rotation.set(0.42, 0.1, -0.62); group.add(tag(golgi, "golgi")); anchors.golgi = V(1.2, -0.62, 0.5);

  // ---- mitochondria
  const mm = { shell: flesh("#e2553b", { side: THREE.DoubleSide }), lip: flesh("#ffab8a", { side: THREE.DoubleSide }), fold: flesh("#ffb45e", { side: THREE.DoubleSide }) };
  const mito = new THREE.Group(), floaters = [];
  for (const [x, y, z, rot, len, rad] of [[0.98, 0.98, 0.22, -0.95, 0.44, 0.155], [-0.62, 1.5, 0.12, 1.25, 0.4, 0.14], [0.05, -1.36, 0.3, 1.38, 0.5, 0.15], [1.52, 0.42, -0.28, 0.5, 0.34, 0.125], [0.3, 1.56, -0.45, 1.9, 0.36, 0.125], [-0.95, -1.4, -0.12, 0.85, 0.34, 0.13], [0.72, -1.52, -0.6, 2.2, 0.32, 0.12]]) {
    const m = mitochondrion(len, rad, mm); m.position.set(x, y, z); m.rotation.set(0.12, (rnd() - 0.5) * 0.3, rot); mito.add(m); floaters.push({ o: m, p: m.position.clone(), s: rnd() * 6 });
  }
  group.add(tag(mito, "mitochondria")); anchors.mitochondria = V(0.98, 1.0, 0.4);

  // ---- lysosomes
  const lys = new THREE.Group(), lm = flesh("#7fbf4d", { roughness: 0.3 }), spotM = flesh("#4d8a34"), lg = [];
  for (const [x, y, z, r] of [[0.62, -1.0, 0.55, 0.125], [0.93, 0.42, 0.5, 0.105], [-0.32, -1.62, 0.05, 0.11], [-1.25, 1.12, 0.12, 0.12], [1.55, -0.1, 0.1, 0.09], [0.42, 1.18, 0.35, 0.085]]) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 24), lm); m.position.set(x, y, z); lys.add(m); floaters.push({ o: m, p: m.position.clone(), s: rnd() * 6 });
    const spots = []; for (let i = 0; i < 16; i++) { const d = V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().multiplyScalar(r * 0.985); const s = new THREE.SphereGeometry(r * (0.1 + rnd() * 0.12), 10, 8); s.translate(d.x, d.y, d.z); spots.push(s); }
    m.add(new THREE.Mesh(mergeGeometries(spots), spotM));
  }
  group.add(tag(lys, "lysosomes")); anchors.lysosomes = V(0.62, -1.0, 0.68);

  // ---- microtubules: from the cell body into the axon, with cargo moving along them
  const tubes = [], paths = [], ax = axon.map((p) => V(...p));
  for (let k = 0; k < 11; k++) {
    const a = (k / 11) * 6.283, o = V(0, Math.cos(a), Math.sin(a)), q = 0.3 + 0.55 * rnd(), pts = [V(-0.1 + rnd() * 0.3, 0.12 + o.y * (R + 0.16) + (rnd() - 0.5) * 0.2, -0.35 + o.z * (R * 0.62))];
    pts.push(V(0.85, o.y * 0.74 + 0.05, o.z * 0.55 - 0.16), V(1.5, o.y * 0.42 * (0.6 + q), o.z * 0.4 - 0.05));
    for (const i of [5, 8, 11]) pts.push(ax[i].clone().addScaledVector(o, 0.17 * (0.4 + q)));
    let round = new THREE.CatmullRomCurve3(pts, false, "centripetal").getSpacedPoints(80);
    round = round.slice(round.findLastIndex((p) => p.distanceTo(C) < R + 0.07) + 1); // microtubules begin outside the nucleus
    const c = new THREE.CatmullRomCurve3(round, false, "centripetal"); paths.push(c); tubes.push(withId(new THREE.TubeGeometry(c, 120, 0.0135, 8), k));
  }
  const mt = new THREE.Mesh(mergeGeometries(tubes), thinning(flesh("#d8e6ee", { roughness: 0.5 })));
  const mtg = new THREE.Group(), CR = 0.045, CH = 0.105, cargoG = new THREE.SphereGeometry(CR, 20, 16), cargoM = flesh("#ffc766"), motorG = motorGeo(CR, CH, 0.0135), motorM = flesh("#e0752a", { roughness: 0.5 });
  // plain objects, not an instanced mesh: rewriting an instance buffer made some graphics drivers stop for seconds
  const cargo = Array.from({ length: 18 }, () => new THREE.Mesh(cargoG, cargoM)), motors = tag(new THREE.Group(), "motors"); mtg.add(mt); group.add(tag(mtg, "microtubules"));
  for (const c of cargo) { c.add(new THREE.Mesh(motorG, motorM)); motors.add(c); } tag(motors, "motors"); group.add(motors); anchors.microtubules = V(1.62, 0.18, 0.28); anchors.motors = V(0, 0, 0);
  // tau sits on the tubes; in the disease it leaves them for the tangle under the nucleus
  const tangleAt = V(C.x + 0.05, C.y - R - 0.42, 0.18), tau = tag(tauFlecks(paths, 0.0135, 0.062, 13, (p, r) => tangleAt.clone().add(V((r() - 0.5) * 1.1, (r() - 0.5) * 0.34, (r() - 0.5) * 0.4)), 61, V(1.15, 0.62, 0.3)), "tau"); group.add(tau); anchors.tau = tau.userData.first;

  // ---- free ribosomes, scattered through the cytoplasm
  const free = []; while (free.length < 420) { const p = V(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 1.5 - 1).multiplyScalar(1.95); if (p.length() < 1.95 && p.distanceTo(C) > R + 0.1) free.push(p); }
  const fr = dots(free, 0.0135, flesh("#ffe3b0")); fr.userData.part = null; group.add(fr);

  const tmp = V(0, 0, 0);
  function update(t, still) {
    let shown = false;
    for (let i = 0; i < 18; i++) { // cargo rides only where its tube still is
      const id = i % paths.length, u = (i * 0.137 + (still ? 0 : t * 0.022 * (1 + (i % 4) * 0.18))) % 1, [a, b] = tubeLeft(id, S.uAD.value), k = ss(u, a, a + 0.03) * (1 - ss(u, b - 0.03, b)), o = cargo[i];
      paths[id].getPointAt(u, tmp); o.position.set(tmp.x, tmp.y + CH, tmp.z); o.visible = k > 0.02; o.scale.setScalar(Math.max(0.001, k)); if (!shown && k > 0.9 && u > 0.15 && u < 0.7) { shown = true; anchors.motors.set(tmp.x, tmp.y + CH * 0.45, tmp.z); }
    }
    if (still) return;
    for (const f of floaters) { f.o.position.set(f.p.x + 0.018 * Math.sin(t * 0.6 + f.s), f.p.y + 0.022 * Math.sin(t * 0.5 + f.s * 2), f.p.z); }
  }
  return { group, anchors, update };
}

// ---------- the insides of the thin parts
const mitoMats = () => ({ shell: flesh("#e2553b", { side: THREE.DoubleSide }), lip: flesh("#ffab8a", { side: THREE.DoubleSide }), fold: flesh("#ffb45e", { side: THREE.DoubleSide }) });
/** Tubes along a path, cargo that moves on them, and mitochondria opened towards the viewer (n). */
function transport({ path, n, r, tubes, cargoCount, mitos, ids, seed, sinks }) {
  const rnd = rngFrom(seed), g = new THREE.Group(), paths = [], geos = [], N = 40;
  const frame = (f) => { const c = path.getPointAt(f), t = path.getTangentAt(f), b = n.clone().cross(t).normalize(); return { c, t, b }; };
  for (let k = 0; k < tubes; k++) {
    const side = (((k + 0.5) / tubes) * 2 - 1) * r * 0.74, deep = -r * (0.12 + 0.5 * rnd()), w = rnd() * 6, pts = [];
    for (let i = 0; i <= N; i++) { const { c, b } = frame(i / N); pts.push(c.addScaledVector(b, side + r * 0.05 * Math.sin(i * 0.5 + w)).addScaledVector(n, deep)); }
    const c = new THREE.CatmullRomCurve3(pts); paths.push(c); geos.push(withId(new THREE.TubeGeometry(c, 160, r * 0.028, 8), k));
  }
  const CR = r * 0.1, CH = r * 0.21, ball = new THREE.SphereGeometry(CR, 20, 14), mat = flesh("#ffc766"), motorG = motorGeo(CR, CH, r * 0.028), motorM = flesh("#e0752a", { roughness: 0.5 }), up = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), n), mt = new THREE.Group();
  const cargo = Array.from({ length: cargoCount }, () => { const c = new THREE.Mesh(ball, mat), m = new THREE.Mesh(motorG, motorM); m.quaternion.copy(up); c.add(m); return c; });
  const near = (p) => sinks.map((f) => path.getPointAt(f)).sort((a, b) => a.distanceTo(p) - b.distanceTo(p))[0];
  mt.add(new THREE.Mesh(mergeGeometries(geos), thinning(flesh("#d8e6ee", { roughness: 0.5 }))), ...cargo, tauFlecks(paths, r * 0.028, r * 0.12, 9, (p, q) => near(p).add(V(q() - 0.5, q() - 0.5, q() - 0.5).multiplyScalar(r * 0.7)), seed + 1)); g.add(tag(mt, ids.mt));
  const mats = mitoMats(), mg = new THREE.Group(), spots = [], B = new THREE.Matrix4();
  for (const [f, side, size] of mitos) {
    const { c, t, b } = frame(f), m = mitochondrion(0.44, 0.15, mats), z = n.clone().addScaledVector(t, -n.dot(t)).normalize();
    m.quaternion.setFromRotationMatrix(B.makeBasis(t.clone().cross(z), t, z)); m.scale.setScalar(size * r); m.position.copy(c).addScaledVector(b, side * r).addScaledVector(n, r * 0.02); mg.add(m); spots.push(m.position.clone());
  }
  g.add(tag(mg, ids.mito));
  const p = V(0, 0, 0);
  const update = (time, still) => cargo.forEach((o, i) => {
    const id = (i * 3) % paths.length, u = (i * 0.618 + (still ? 0 : time * 0.012 * (1 + (i % 3) * 0.3))) % 1, [a, b] = tubeLeft(id, S.uAD.value), k = ss(u, a, a + 0.02) * (1 - ss(u, b - 0.02, b));
    paths[id].getPointAt(u, p); o.position.copy(p).addScaledVector(n, CH); o.visible = k > 0.02; o.scale.setScalar(Math.max(0.001, k));
  });
  return { group: g, spots, path, r, update };
}

/** Cut face of the myelin: bands from the axon out to the edge of each sleeve. */
function myelinFace({ path, L, n, c0, sleeves, radius }) {
  const P = [], K = [], I = [], bands = 9, nu = 60, A = new THREE.Color("#f7e8c8"), B = new THREE.Color("#c79a62");
  for (const [s0, s1] of sleeves) for (const sg of [1, -1]) for (let k = 0; k < bands; k++) {
    const base = P.length / 3, col = k % 2 ? B : A;
    for (let i = 0; i <= nu; i++) {
      const f = (1 - Math.cos((i / nu) * Math.PI)) / 2, s = s0 + (s1 - s0) * f, c = path.getPointAt(s / L), t = path.getTangentAt(s / L), b = n.clone().cross(t).normalize(), R = Math.max(0.29, radius(f, s1 - s0) - 0.008);
      c.addScaledVector(n, -c.clone().sub(c0).dot(n) - 0.004);
      for (const e of [k, k + 1]) { const r = 0.283 + (R - 0.283) * (e / bands); P.push(c.x + b.x * sg * r, c.y + b.y * sg * r, c.z + b.z * sg * r); K.push(col.r, col.g, col.b); }
    }
    for (let i = 0; i < nu; i++) { const a = base + i * 2; sg > 0 ? I.push(a, a + 2, a + 1, a + 2, a + 3, a + 1) : I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(K, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(P.map((_, i) => n.getComponent(i % 3)), 3)); g.setIndex(I);
  return tag(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.75 })), "ax_myelin");
}

export function buildAxon({ path, L, from, to, faces, radius }) {
  const pts = []; for (let i = 0; i <= 40; i++) pts.push(path.getPointAt((from + ((to - from) * i) / 40) / L));
  const n0 = faces[0].n, at = (s) => (s - from) / (to - from);
  const T = transport({ path: new THREE.CatmullRomCurve3(pts), n: n0, r: 0.255, tubes: 7, cargoCount: 34, seed: 21, sinks: faces.map((f) => at(f.s + 0.05)), ids: { mt: "ax_microtubules", mito: "ax_mitochondria" }, mitos: faces.flatMap((f) => [[at(f.s - 0.98), 0.28, 2.1], [at(f.s + 0.82), -0.26, 2.1]]) });
  const cuts = faces.map((f) => { const m = myelinFace({ path, L, n: f.n, c0: f.c, sleeves: f.sleeves, radius }); T.group.add(m); return m; });
  return { ...T, cuts, at };
}
export function buildDendrite({ points, n, r }) {
  return transport({ path: new THREE.CatmullRomCurve3(points), n, r, tubes: 8, cargoCount: 12, seed: 8, sinks: [0.6], ids: { mt: "de_microtubules", mito: "de_mitochondria" }, mitos: [[0.5, 0.3, 1.7], [0.74, -0.3, 1.6]] });
}
/** The swollen end of the axon: vesicles, some opened to show the neurotransmitter in them. */
export function buildTerminal({ c, r, n, stalk }) {
  const rnd = rngFrom(4), g = new THREE.Group(), whole = [], open = [], all = [], R = r * 0.86, v = r * 0.105, mitoAt = c.clone().addScaledVector(stalk, r * 0.42).addScaledVector(n, -r * 0.02);
  const side = n.clone().cross(stalk).normalize(), far = (p, d) => all.every((q) => q.distanceTo(p) > d);
  for (let i = 0; i < 9000 && all.length < 110; i++) {
    const d = V(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1); if (d.length() > 1) continue;
    const p = c.clone().addScaledVector(d, R - v); const h = p.clone().sub(c).dot(n);
    if (h > r * 0.04 || p.distanceTo(mitoAt) < r * 0.4 || !far(p, v * 2.05)) continue;
    all.push(p); (h > -r * 0.24 && open.length < 16 ? open : whole).push(p);
  }
  const vg = new THREE.Group(), skin = flesh("#58b9d6", { side: THREE.DoubleSide }), Q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), n), M = new THREE.Matrix4(), one = V(1, 1, 1);
  vg.add(dots(whole, v, flesh("#58b9d6")));
  const cup = new THREE.SphereGeometry(v, 26, 14, 0, Math.PI * 2, Math.PI * 0.42, Math.PI); cup.rotateX(Math.PI / 2);
  const cups = new THREE.InstancedMesh(cup, skin, open.length), lips = new THREE.InstancedMesh(new THREE.TorusGeometry(v * 0.968, v * 0.07, 8, 28).translate(0, 0, v * 0.25), flesh("#b9e8f4"), open.length), nt = [];
  open.forEach((p, i) => { cups.setMatrixAt(i, M.compose(p, Q, one)); lips.setMatrixAt(i, M); for (let k = 0; k < 13; k++) { const d = V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().multiplyScalar(v * 0.7 * Math.cbrt(rnd())); d.addScaledVector(n, -Math.max(0, d.dot(n) - v * 0.2)); nt.push(d.add(p)); } });
  cups.computeBoundingSphere(); lips.computeBoundingSphere(); vg.add(cups, lips, dots(nt, v * 0.17, flesh("#ffd257", { emissive: "#7a4a00", emissiveIntensity: 0.5 }))); g.add(tag(vg, "te_vesicles"));
  const m = mitochondrion(0.44, 0.15, mitoMats()), t = side, z = n.clone(); m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(t.clone().cross(z), t, z)); m.scale.setScalar(r * 1.15); m.position.copy(mitoAt); g.add(tag(m, "te_mitochondria"));
  return { group: g, spots: [mitoAt, open[0] ?? c], open, update() {} };
}
