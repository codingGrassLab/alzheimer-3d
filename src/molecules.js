// The closest view: single proteins. One unit is one nanometre. The surfaces come from Protein Data Bank
// entries (see scripts/make_molecules.py) and keep their true sizes relative to each other.
// Drawn freely, and said so on the page: the loose ends of tau, kinesin's stalk, the vesicle, the outer part of APP.
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { rungs } from "./disease.js";

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const rngFrom = (seed) => { let a = seed; return () => ((a = (a * 16807) % 2147483647) / 2147483647); };
const ss = THREE.MathUtils.smoothstep, lerp = THREE.MathUtils.lerp, ease = (x) => x * x * (3 - 2 * x);
const tag = (o, part) => { o.traverse((x) => { x.userData.part = part; }); return o; };

/** Surfaces from the packed file: position, normal, and how deep each point lies in a groove. */
export function unpackMolecules(meta, buf) {
  const out = {};
  for (const [name, m] of Object.entries(meta.meshes)) {
    const q = new Uint16Array(buf, m.off, m.v * 3), pos = new Float32Array(m.v * 3), g = new THREE.BufferGeometry();
    for (let i = 0; i < pos.length; i++) pos[i] = q[i] * m.scale + m.min[i % 3];
    const ib = new THREE.InterleavedBuffer(new Int8Array(buf, m.off + Math.ceil((m.v * 6) / 4) * 4, m.v * 4), 4);
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.InterleavedBufferAttribute(ib, 3, 0, true)); g.setAttribute("aO", new THREE.InterleavedBufferAttribute(ib, 1, 3, true));
    g.setIndex(new THREE.BufferAttribute(m.small ? new Uint16Array(buf, m.idx, m.t * 3) : new Uint32Array(buf, m.idx, m.t * 3), 1)); g.computeBoundingSphere(); out[name] = g;
  }
  return out;
}

const RIM = "#include <emissivemap_fragment>\n{ float fr = pow(1. - clamp(abs(dot(normal, normalize(vViewPosition))), 0., 1.), 2.6); totalEmissiveRadiance += fr*diffuseColor.rgb*.42; }";
/** A protein surface: matt, darker in its grooves, with a soft light on its edges. */
function skin(color, o = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aO; varying float vO;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvO = aO;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vO;").replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= mix(1.12, .34, vO*vO);").replace("#include <emissivemap_fragment>", RIM);
  };
  m.customProgramCacheKey = () => "skin"; return m;
}
/** The same look for shapes without measured grooves: chains, lipids, the vesicle. */
function plain(color, o = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace("#include <emissivemap_fragment>", RIM); }; m.customProgramCacheKey = () => "plain"; return m;
}
const ball = (r, d = 0) => { const g = new THREE.IcosahedronGeometry(r, d); g.setAttribute("normal", g.attributes.position.clone()); g.normalizeNormals(); g.deleteAttribute("uv"); return g; };
function beads(points, r, material, d = 0) {
  const m = new THREE.InstancedMesh(ball(r, d), material, points.length), M = new THREE.Matrix4();
  points.forEach((p, i) => m.setMatrixAt(i, M.makeTranslation(p.x, p.y, p.z))); m.computeBoundingSphere(); return m;
}
const chain = (pts, r, sides = 6) => { const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, "centripetal"), pts.length * 5, r, sides); g.deleteAttribute("uv"); return g.toNonIndexed(); };
/** A loosely folded chain of a given length, as free peptides and unbound ends are drawn. */
function crumple(seed, steps, stride, reach) {
  const r = rngFrom(seed), pts = [V(0, 0, 0)]; let d = V(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
  for (let i = 1; i < steps; i++) { d.add(V(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(1.5)).addScaledVector(pts[i - 1], -0.5 / reach).normalize(); pts.push(pts[i - 1].clone().addScaledVector(d, stride)); }
  const c = pts.reduce((a, p) => a.add(p), V(0, 0, 0)).multiplyScalar(1 / steps); return pts.map((p) => p.sub(c));
}
const UP = V(0, 1, 0);
function stick(o, a, b) { o.position.copy(a).add(b).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize()); o.scale.set(1, a.distanceTo(b), 1); }
const filamentWidth = (d) => Math.max(...d.chains.flat().map((p) => Math.hypot(p[0], p[1]))) * 2;

// ------------------------------------------------------------------ the transport track
function buildTrack(G, meta, fibrils) {
  const L = meta.lattice, ROWS = 17, N = L.count, Z0 = (-ROWS * L.repeat) / 2 - 4, rnd = rngFrom(12);
  // lat: the coordinates of the structures, z along the tube towards its plus end, x out from the axis at row 0
  const group = new THREE.Group(), lat = new THREE.Group(); lat.rotation.set(0, Math.PI / 2, 2.2, "YXZ"); group.add(lat); group.updateMatrixWorld(true);
  const toGroup = lat.matrix.clone(), toLat = toGroup.clone().invert(), site = (i, j) => new THREE.Matrix4().makeRotationZ(THREE.MathUtils.degToRad(L.turn * i)).setPosition(0, 0, Z0 + i * L.rise + j * L.repeat);

  // the tube: one pair of tubulins, repeated row by row. In the disease its far end is gone.
  const col = new THREE.Color(), tub = ["alpha", "beta"].map((k, q) => {
    const m = new THREE.InstancedMesh(G[k], skin(q ? "#3f86a6" : "#69b7c1"), ROWS * N);
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < N; i++) { m.setMatrixAt(j * N + i, site(i, j)); m.setColorAt(j * N + i, col.setScalar(0.88 + 0.22 * rnd())); }
    m.computeBoundingSphere(); return m;
  });
  const tube = tag(new THREE.Group().add(...tub), "mt_tubulin"); lat.add(tube);

  // tau: four repeats in a row along one line of tubulins, as measured for one repeat (PDB 6CVN); loose ends drawn freely
  const R2 = meta.tau.ca.map((p) => V(...p)), tauM = plain("#c3b5ff", { roughness: 0.5, emissive: "#3a2f8a", emissiveIntensity: 0.35 }), phosM = plain("#ff8a3d", { emissive: "#c2410c", emissiveIntensity: 0.6 }), taus = [];
  const tauShape = [3, 8, 14].map((seed) => {
    const r = rngFrom(seed), a = R2[0], pts = [];
    for (let k = 7; k >= 1; k--) pts.push(V(a.x + 1.5 * k + 1.2 * Math.sin(k * 1.7 + seed), a.y + 1.6 * Math.sin(k * 1.1 + seed * 2) + (r() - 0.5), a.z + 0.9 * k + 1.3 * Math.cos(k * 1.4 + seed)));
    for (let rep = 0; rep < 4; rep++) for (let i = 0; i < R2.length; i += 2) pts.push(V(R2[i].x, R2[i].y, R2[i].z - rep * L.repeat));
    const b = pts.at(-1); pts.push(V(b.x + 0.9, b.y + 0.6, b.z - 1.3), V(b.x + 2.4, b.y - 0.5, b.z - 2.4));
    const c = pts.reduce((s, p) => s.add(p), V(0, 0, 0)).multiplyScalar(1 / pts.length), path = new THREE.CatmullRomCurve3(pts.map((p) => p.clone().sub(c)), false, "centripetal");
    const g = new THREE.TubeGeometry(path, 260, 0.52, 7); g.deleteAttribute("uv");
    const ph = mergeGeometries([0.05, 0.11, 0.3, 0.42, 0.55, 0.68, 0.8, 0.9, 0.97].map((f) => { const s = ball(0.8, 1), p = path.getPointAt(f); s.translate(p.x + 0.5, p.y, p.z); return s; }));
    return { g, ph, c };
  });
  const sink = V(-40, -33, 14).applyMatrix4(toLat); // where the filament grows
  for (const [i, j, d] of [[1, 3, 0.1], [2, 10, 0.55], [12, 6, 0.3], [11, 12, 0.8], [3, 15, 0.0], [10, 1.6, 0.65], [9, 9, 0.2], [4, 7, 0.9], [8, 14.5, 0.45], [5, 12, 0.7], [7, 4, 0.35]]) {
    const s = tauShape[taus.length % 3], o = new THREE.Group(), M = site(i, j), ph = new THREE.Mesh(s.ph, phosM); o.add(new THREE.Mesh(s.g, tauM), ph);
    const home = s.c.clone().applyMatrix4(M), q0 = new THREE.Quaternion().setFromRotationMatrix(M), q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6));
    const free = sink.clone().add(V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(taus.length % 4 === 3 ? 30 : 14)).add(taus.length % 4 === 3 ? V(0, 0, 14) : V(0, 0, 0)), away = home.clone().multiplyScalar(1.9).setZ(home.z).lerp(free, 0.35);
    lat.add(o); taus.push({ o, ph, home, q0, q1, free, away, d, joins: taus.length % 4 !== 3, w: rnd() * 6 });
  }
  taus.forEach((t) => tag(t.o, "mt_tau"));

  // the filament the loose tau ends up in: PDB 5O3L, from an Alzheimer's disease brain, layer by layer
  const phf = tag(rungs(fibrils.tau, new THREE.CatmullRomCurve3([V(-78, -39, 10), V(-54, -35, 15), V(-30, -33, 17), V(-8, -35, 13)]), filamentWidth(fibrils.tau), ["#b9b4f7", "#7f7fd8"]), "mt_phf"); group.add(phf);

  // kinesin: two heads as measured on the tube (PDB 3J8Y); the links between them, the stalk and the vesicle are drawn freely
  const K = meta.kinesin, neck0 = V(...K.neck), headM = skin("#f2b441"), linkM = plain("#f6cf7a"), kin = tag(new THREE.Group(), "mt_kinesin"), heads = [0, 1].map(() => new THREE.Mesh(G.kinesin, headM));
  const links = [0, 1].map(() => new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1, 8), linkM));
  const coil = (() => { const gs = []; for (const ph of [0, Math.PI]) { const pts = []; for (let i = 0; i <= 40; i++) { const f = i / 40, a = f * 9 + ph; pts.push(V(Math.cos(a) * 0.55, f * 15, Math.sin(a) * 0.55)); } gs.push(chain(pts, 0.5)); } return new THREE.Mesh(mergeGeometries(gs), linkM); })();
  kin.add(...heads, ...links, coil); lat.add(tag(kin, "mt_kinesin"));
  const RV = 16, lipid = []; for (let i = 0; i < 1900; i++) { const y = 1 - (2 * (i + 0.5)) / 1900, a = i * 2.39996; lipid.push(V(Math.sqrt(1 - y * y) * Math.cos(a), y, Math.sqrt(1 - y * y) * Math.sin(a)).multiplyScalar(RV)); }
  const cargo = tag(new THREE.Group().add(new THREE.Mesh(new THREE.SphereGeometry(RV - 0.45, 40, 28), plain("#a8492f", { roughness: 0.8 })), beads(lipid, 0.72, plain("#ec8a6e"))), "mt_cargo"); lat.add(cargo);

  const anchors = { mt_tubulin: V(0, 0, 0), mt_tau: V(0, 0, 0), mt_kinesin: V(0, 0, 0), mt_cargo: V(0, 0, 0), mt_phf: V(-40, -33, 14) };
  const a = V(0, 0, 0), b = V(0, 0, 0), j = V(0, 0, 0), c = V(0, 0, 0), q = new THREE.Quaternion(); let walk = 2.2, rows = ROWS;
  function update(dt, p, still, time) {
    // the tube loses its far end
    const keep = Math.round(ROWS - 5 * ss(p, 0.45, 1)); if (keep !== rows) { rows = keep; for (const m of tub) m.count = rows * N; }
    // tau: phosphates appear, it lets go, and most of it ends in the filament
    for (const t of taus) {
      const k = ease(ss(p, 0.2 + 0.24 * t.d, 0.56 + 0.3 * t.d)), into = t.joins ? ss(p, 0.62 + 0.2 * t.d, 0.86 + 0.14 * t.d) : 0, wob = still ? 0 : time * 0.4 + t.w;
      t.ph.scale.setScalar(ss(p, 0.03 + 0.14 * t.d, 0.12 + 0.14 * t.d)); t.ph.visible = t.ph.scale.x > 0.01;
      t.o.position.copy(t.home).lerp(t.away, Math.sin(k * Math.PI) * 0.8).lerp(t.free, k * k); if (k > 0) t.o.position.add(c.set(Math.sin(wob), Math.cos(wob * 0.8), Math.sin(wob * 0.6)).multiplyScalar(1.6 * k));
      t.o.quaternion.copy(t.q0).slerp(q.copy(t.q1), k); t.o.scale.setScalar(1 - 0.97 * into); t.o.visible = into < 0.995;
    }
    phf.userData.grow(ss(p, 0.55, 1));
    // kinesin walks hand over hand: the rear head passes the front one, 16 nm, so the pair moves on by 8 nm (Yildiz et al. 2004)
    if (!still) walk += dt * 0.85 * (1 - 0.95 * ss(p, 0.25, 0.8));
    const span = 6, w = walk % span, n = Math.floor(w), e = ease(ss(w - n, 0.38, 1)), s0 = 3, even = n % 2 === 0, sA = s0 + (even ? n + 2 * e : n + 1), sB = s0 + (even ? n + 1 : n + 2 * e), lift = 2.6 * Math.sin(e * Math.PI);
    heads[0].position.set(even ? lift : 0, 0, Z0 + sA * L.repeat); heads[1].position.set(even ? 0 : lift, 0, Z0 + sB * L.repeat);
    a.copy(neck0).add(heads[0].position); b.copy(neck0).add(heads[1].position); j.copy(a).add(b).multiplyScalar(0.5); j.x = neck0.x + 3.4 + lift * 0.3; j.z += 0.8;
    stick(links[0], a, j); stick(links[1], b, j); coil.position.copy(j); coil.quaternion.setFromUnitVectors(UP, c.set(1, 0.06 * Math.sin(time * 0.9), 0.1 * Math.sin(time * 0.7)).normalize());
    cargo.position.copy(j).addScaledVector(c, 15 + RV - 0.6); if (!still) cargo.rotation.x = time * 0.07;
    const fade = Math.min(1, w / 0.5, (span - w) / 0.5); kin.visible = cargo.visible = fade > 0.02; cargo.scale.setScalar(Math.max(0.001, ease(Math.max(0, fade))));
    for (const h of [...heads, ...links, coil]) h.visible = fade > 0.5;
    anchors.mt_kinesin.copy(heads[even ? 1 : 0].position).add(V(K.centre[0] + 1.5, K.centre[1], K.centre[2])).applyMatrix4(toGroup); anchors.mt_cargo.copy(cargo.position).applyMatrix4(toGroup);
    anchors.mt_tau.copy(taus[0].o.position).applyMatrix4(toGroup);
  }
  anchors.mt_tubulin.set(L.radius + 1.5, 0, Z0 + 0.9 * L.repeat).applyMatrix4(new THREE.Matrix4().makeRotationZ(THREE.MathUtils.degToRad(L.turn * 2))).applyMatrix4(toGroup);
  return { group, anchors, update, c: V(-2, 12, 0), size: [86, 65], cTall: V(0, 2, 0), sizeTall: [70, 92], turnTall: true };
}

// ------------------------------------------------------------------ where beta-amyloid comes from
function buildMembrane(G, meta, fibrils) {
  const W = 104, D = 46, HZ = 2.05, FRONT = -D / 2, rnd = rngFrom(5);
  // mem: membrane coordinates. z points out of the cell, and the nearest edge (y = FRONT) is cut open
  const group = new THREE.Group(), mem = new THREE.Group(); mem.rotation.x = -Math.PI / 2; group.add(mem); group.updateMatrixWorld(true); const toGroup = mem.matrix.clone();
  const GX = 17, BX = -20, gPos = V(GX, FRONT + 2.2, 0), S = meta.secretase, app0 = S.app.map((p) => V(...p)), sub = app0.reduce((a, p) => a.add(p), V(0, 0, 0)).multiplyScalar(1 / app0.length);
  const gRot = Math.atan2(-1, -0.45) - Math.atan2(sub.y, sub.x), dock = V(sub.x, sub.y, 0).applyAxisAngle(V(0, 0, 1), gRot).add(gPos);

  // lipids: head groups on both faces, tails on the cut edge
  const heads = [], tails = [], lipM = plain("#e3856b"), blocked = (x, y) => Math.hypot(x - gPos.x, y - gPos.y) < 3.9 || Math.hypot(x - BX - 2.2, y - FRONT - 0.6) < 0.9;
  for (let iy = 0; iy * 0.76 < D; iy++) for (let ix = 0; ix * 0.88 < W; ix++) {
    const x = -W / 2 + ix * 0.88 + (iy % 2) * 0.44 + (rnd() - 0.5) * 0.25, y = FRONT + 0.4 + iy * 0.76 + (rnd() - 0.5) * 0.2;
    if (iy === 0 && Math.abs(x - gPos.x) < 3.9 && Math.abs(x - gPos.x) > 2.5) for (const s of [1, -1]) for (const o of [-0.17, 0.17]) tails.push([x + o, s]);
    if (blocked(x, y)) { rnd(); continue; }
    for (const s of [1, -1]) heads.push(V(x, y, s * (HZ + (rnd() - 0.5) * 0.3)));
    if (iy === 0) for (const s of [1, -1]) for (const o of [-0.17, 0.17]) tails.push([x + o, s]);
  }
  const tailG = new THREE.CylinderGeometry(0.13, 0.11, 1.55, 5); tailG.rotateX(Math.PI / 2); const tailM = new THREE.InstancedMesh(tailG, plain("#f1d9a3", { roughness: 0.8 }), tails.length), M = new THREE.Matrix4();
  tails.forEach(([x, s], i) => tailM.setMatrixAt(i, M.makeRotationY(0.16 * Math.sin(x * 9 + s)).setPosition(x, FRONT + 0.05, s * (HZ - 1.15)))); tailM.computeBoundingSphere();
  const core = new THREE.Mesh(new THREE.BoxGeometry(W, D, 2 * HZ - 1.1), plain("#d9bd86", { roughness: 0.9 })); core.position.y = 0.4;
  mem.add(tag(new THREE.Group().add(beads(heads, 0.5, lipM), tailM, core), "mm_membrane"));

  // gamma-secretase, as measured (PDB 6IYC), turned so that the side where the stub enters faces us
  const gam = tag(new THREE.Group(), "mm_gamma"); for (const [k, c] of [["nicastrin", "#5d93dc"], ["presenilin", "#4468b6"], ["aph1", "#6fa9dc"], ["pen2", "#8ec6ea"]]) gam.add(new THREE.Mesh(G[k], skin(c)));
  gam.position.copy(gPos); gam.rotation.z = gRot; mem.add(gam);
  // beta-secretase: its measured outer part (PDB 1W50) on a drawn anchor
  const bace = tag(new THREE.Group(), "mm_bace"), baceM = skin("#b683d4"), bd = new THREE.Mesh(G.bace, baceM); bd.position.set(0, 0, HZ + 3.6); bd.rotation.set(0.2, 0, 0.5);
  const anchor = new THREE.Mesh(chain([V(2.2, 0.6, -HZ - 1.6), V(2.2, 0.6, -HZ), V(2.2, 0.6, HZ), V(1.6, 0.3, HZ + 1.3), V(0.8, 0, HZ + 2.2)], 0.5, 8), plain("#9a68ba")); bace.add(bd, anchor); bace.position.set(BX, FRONT, 0); mem.add(bace);

  // APP, drawn in a simplified way: the outer part, the stretch that becomes beta-amyloid (gold), and the rest
  const gold = plain("#f6c443", { emissive: "#7a4a00", emissiveIntensity: 0.35 }), teal = plain("#4fb3a1"), pale = plain("#8fd0c0");
  const helix = (z0, z1, r = 0.34) => { const pts = [], n = Math.round(Math.abs(z1 - z0) / 0.09); for (let i = 0; i <= n; i++) { const z = lerp(z0, z1, i / n), a = (z / 0.54) * 6.2832; pts.push(V(Math.cos(a) * r, Math.sin(a) * r, z)); } return chain(pts, 0.3, 6); };
  const CUT = HZ + 3.0, wig = (z0, z1, n, seed, amp = 0.7) => Array.from({ length: n + 1 }, (_, i) => V(amp * Math.sin(i * 1.9 + seed) * Math.sin((i / n) * Math.PI), amp * Math.cos(i * 1.3 + seed * 2) * Math.sin((i / n) * Math.PI), lerp(z0, z1, i / n)));
  const ectoG = (() => { const r = rngFrom(9), gs = [chain(wig(CUT + 0.2, CUT + 4.2, 8, 1, 0.6), 0.32)]; for (const [z, n, R] of [[CUT + 6.6, 26, 2.3], [CUT + 12.4, 34, 2.9]]) for (let i = 0; i < n; i++) { const s = ball(0.95 + 0.5 * r(), 1), d = V(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiplyScalar(R * Math.cbrt(r())); s.translate(d.x * 0.85, d.y * 0.85, z + d.z * 1.15); gs.push(s); } gs.push(chain(wig(CUT + 8.6, CUT + 10.2, 4, 4, 0.4), 0.32)); return mergeGeometries(gs); })();
  const abG = mergeGeometries([chain(wig(HZ - 0.1, CUT, 9, 2, 0.55), 0.32), helix(-0.1, HZ)]), tailG2 = mergeGeometries([helix(-HZ, -0.3), chain(wig(-HZ - 5.2, -HZ + 0.1, 9, 6, 0.9), 0.3)]);
  const app = tag(new THREE.Group(), "mm_app"), ecto = new THREE.Mesh(ectoG, teal), ab = tag(new THREE.Mesh(abG, gold), "mm_abeta"), tail = new THREE.Mesh(tailG2, pale); app.add(ecto, ab, tail); mem.add(app);
  const spark = new THREE.Mesh(ball(1, 2), new THREE.MeshBasicMaterial({ color: "#fff3c4", transparent: true, opacity: 0, depthWrite: false })); spark.userData.noAO = true; mem.add(spark);

  // beta-amyloid once it is free, and the filament it can build (PDB 7Q4B, from human brain)
  const freeG = [21, 22, 23, 24].map((s) => chain(crumple(s, 22, 0.64, 1.9), 0.27)), free = tag(new THREE.Mesh(freeG[0], gold), "mm_abeta"); mem.add(free);
  const fibril = tag(rungs(fibrils.amyloid, new THREE.CatmullRomCurve3([V(-14, 19, 4), V(6, 21, 6), V(26, 20, 3), V(44, 23, 5)]), filamentWidth(fibrils.amyloid), ["#f6d98f", "#d2a245"]), "mm_fibril"); group.add(fibril);
  const tip = V(-15, -4, 19.2); // in membrane coordinates: the end of the filament where new copies join
  const loose = Array.from({ length: 11 }, (_, i) => { const m = tag(new THREE.Mesh(freeG[1 + (i % 3)], gold), "mm_abeta"); m.userData.at = V(-30 + rnd() * 74, FRONT + 3 + rnd() * 26, 8 + rnd() * 17); m.userData.w = rnd() * 6; m.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6); mem.add(m); return m; });

  const anchors = { mm_app: V(0, 0, 0), mm_abeta: V(0, 0, 0), mm_bace: V(BX, HZ + 6.5, -FRONT), mm_gamma: V(GX + 1, S.top - 0.5, -gPos.y), mm_fibril: V(18, 21.5, 4), mm_membrane: V(-W / 2 + 9, HZ, -FRONT - 3) };
  const X0 = -40, XB = BX + 5.2, yLane = FRONT - 0.15, p3 = V(0, 0, 0); let u = 0.02, round = 0;
  function update(dt, p, still, time) {
    if (!still) u += dt / 13; if (u >= 1) { u -= 1; round++; free.geometry = freeG[round % 4]; }
    if (still) u = 0.2;
    // 1 to the first cut, 2 the outer part leaves, 3 the stub goes to gamma-secretase, 4 the second cut, 5 beta-amyloid leaves the cell
    const x = u < 0.34 ? lerp(X0, XB, ease(ss(u, 0.02, 0.18))) : lerp(XB, dock.x, ease(ss(u, 0.36, 0.54))), y = lerp(yLane, dock.y, ease(ss(u, 0.36, 0.54)));
    app.position.set(x, y, 0); app.scale.setScalar(Math.max(0.001, ss(u, 0, 0.05)));
    const gone = ss(u, 0.25, 0.46); ecto.position.set(-9 * gone, 2 * gone, 20 * gone * gone + 3 * gone); ecto.rotation.y = -0.7 * gone; ecto.scale.setScalar(Math.max(0.001, 1 - ss(u, 0.36, 0.48))); ecto.visible = u < 0.48;
    const out = ss(u, 0.62, 0.74); ab.position.z = (HZ + 2.5) * ease(out); ab.visible = u < 0.74; ab.scale.setScalar(1 - 0.35 * out);
    const drop = ss(u, 0.62, 0.78); tail.position.z = -7 * drop; tail.scale.setScalar(Math.max(0.001, 1 - ss(u, 0.68, 0.8))); tail.visible = u < 0.8;
    const cutB = Math.exp(-(((u - 0.245) / 0.02) ** 2)), cutG = Math.exp(-(((u - 0.62) / 0.02) ** 2)); spark.material.opacity = 0.9 * Math.max(cutB, cutG); spark.visible = spark.material.opacity > 0.02;
    spark.position.set(x, y - 0.5, cutB > cutG ? CUT : -0.1); spark.scale.setScalar(0.5 + 1.6 * Math.max(cutB, cutG));
    // free beta-amyloid: cleared away when healthy; in the disease it stays and joins the filament
    const f = ss(u, 0.72, 1), from = p3.set(dock.x, dock.y, 2 * HZ + 5.5), sickness = ss(p, 0.1, 0.5); free.visible = u >= 0.74;
    free.position.copy(from).lerp(tip, ease(f) * sickness); free.position.z += (1 - sickness) * 26 * f * f; free.position.x += (1 - sickness) * 10 * f;
    free.scale.setScalar(Math.max(0.001, ss(u, 0.72, 0.78) * (1 - ss(f, sickness > 0.5 ? 0.9 : 0.45, 1)))); free.rotation.set(time * 0.5, time * 0.3, 0);
    loose.forEach((m, i) => { const k = ss(p, 0.08 + i * 0.05, 0.3 + i * 0.05); m.visible = k > 0.01; m.scale.setScalar(Math.max(0.001, k)); const w = still ? 0 : time * 0.35 + m.userData.w; m.position.copy(m.userData.at).add(p3.set(Math.sin(w), Math.cos(w * 0.8), Math.sin(w * 0.6)).multiplyScalar(1.4)); if (!still) m.rotation.x += dt * 0.2; });
    fibril.userData.grow(ss(p, 0.25, 1));
    // what the names point at, in the coordinates of the page (x, up, towards the viewer)
    if (u < 0.44) anchors.mm_app.set(x + ecto.position.x, CUT + 9 + ecto.position.z, -(y + ecto.position.y)); else if (u < 0.72) anchors.mm_app.set(x, -HZ - 2.5, -y + 0.4); else anchors.mm_app.set(1e5, 1e5, 0); // between rounds there is none
    if (u < 0.74) anchors.mm_abeta.set(x, HZ + 1.4 + ab.position.z, -y + 0.5); else anchors.mm_abeta.set(free.position.x, free.position.z, -free.position.y);
  }
  return { group, anchors, update, c: V(0, 9, 0), size: [58, 31], cTall: V(1, 9, 0), sizeTall: [31, 44], turnTall: false, toGroup };
}

// ------------------------------------------------------------------ the two scenes, in one place of their own
export function buildMolecules(G, meta, fibrils, env) {
  const scene = new THREE.Scene(); scene.environment = env; scene.environmentIntensity = 0.5; scene.fog = new THREE.Fog(new THREE.Color().setRGB(0.028, 0.105, 0.132), 200, 600);
  const key = new THREE.DirectionalLight("#fff1dd", 2.7); key.position.set(-0.5, 1, 0.9); const rim = new THREE.DirectionalLight("#74d4ea", 1.7); rim.position.set(0.8, 0.1, -1);
  scene.add(key, rim, new THREE.HemisphereLight("#cfeaf0", "#241a2a", 0.55));
  const back = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthWrite: false, depthTest: false, fog: false,
    vertexShader: "varying vec2 p; void main(){ p = position.xy; gl_Position = vec4(p, 0., 1.); }",
    fragmentShader: "varying vec2 p; void main(){ float d = length(p*vec2(.85, 1.) - vec2(-.15, .1)); gl_FragColor = vec4(mix(vec3(.034, .125, .155), vec3(.006, .02, .028), smoothstep(0., 1.35, d)), 1.); }" }));
  back.renderOrder = -10; back.frustumCulled = false; back.userData.noAO = true; scene.add(back);
  // other proteins of the crowded surroundings, out of focus: drawn freely, only for depth
  const rnd = rngFrom(3); let bg = new THREE.IcosahedronGeometry(1, 4); bg.deleteAttribute("uv"); bg.deleteAttribute("normal"); bg = mergeVertices(bg); const bp = bg.attributes.position; for (let i = 0; i < bp.count; i++) { const v = V(bp.getX(i), bp.getY(i), bp.getZ(i)); v.multiplyScalar(1 + 0.2 * Math.sin(v.x * 4 + 1) * Math.sin(v.y * 5) + 0.14 * Math.sin(v.z * 7 + v.x * 3)); bp.setXYZ(i, v.x, v.y, v.z); } bg.computeVertexNormals();
  const crowd = new THREE.InstancedMesh(bg, new THREE.MeshStandardMaterial({ color: "#5d9aa6", roughness: 0.95 }), 170), M = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
  for (let i = 0; i < 170; i++) { const s = 3 + 6 * rnd() ** 2; M.compose(V((rnd() - 0.5) * 700, (rnd() - 0.5) * 420, -90 - rnd() * 360), q.setFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, 0)), V(s, s * (0.7 + 0.6 * rnd()), s)); crowd.setMatrixAt(i, M); crowd.setColorAt(i, col.setHSL(0.5 + 0.1 * rnd(), 0.3, 0.42 + 0.16 * rnd())); }
  crowd.userData.noAO = true; crowd.frustumCulled = false; scene.add(crowd);
  const kinds = { track: buildTrack(G, meta, fibrils), membrane: buildMembrane(G, meta, fibrils) };
  for (const k of Object.values(kinds)) { k.p = 1; k.group.visible = false; scene.add(k.group); }
  return {
    scene, kinds, crowd,
    show(kind) { for (const [n, k] of Object.entries(kinds)) k.group.visible = n === kind; crowd.visible = true; },
    /** Moves a scene on. Its own clock p follows the chosen state slowly, so that the steps can be seen one after another. */
    update(kind, dt, sick, still, time) { const k = kinds[kind], to = sick ? 1 : 0; k.p = still ? to : k.p + THREE.MathUtils.clamp(to - k.p, -dt / 6.5, dt / 6.5); k.update(Math.min(dt, 0.1), k.p, still, time); },
  };
}
