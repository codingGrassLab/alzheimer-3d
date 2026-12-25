// Plaques and tangles. The cross-sections of the threads are real: C-alpha positions from
// PDB 5O3L (tau, Alzheimer's disease brain) and 7Q4B (beta-amyloid 42, human brain).
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { S, growing } from "./shared.js";
import { haze } from "./tissue.js";

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const rngFrom = (seed) => { let a = seed; return () => ((a = (a * 16807) % 2147483647) / 2147483647); };
const thread = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, side: THREE.DoubleSide, ...o });
export const TAU = "#8c93d8", AMYLOID = "#c7a24c";

/** Frames along a path, without sudden turns. */
function frames(path, n) { const f = path.computeFrenetFrames(n, false); return { P: path.getSpacedPoints(n), N: f.normals, B: f.binormals, T: f.tangents }; }

/** The filament as one swept surface: its real outline, turned along the path. For threads seen from afar. */
export function sweep({ chains }, path, width, turns, steps, keep = 13) {
  const flat = chains.flat(), w = Math.max(...flat.map((p) => Math.hypot(p[0], p[1]))) * 2, k = width / w, F = frames(path, steps), P = [], U2 = [], I = [];
  for (const ch of chains) {
    const pts = Array.from({ length: keep }, (_, i) => ch[Math.round((i * (ch.length - 1)) / (keep - 1))]), off = 0.36, loop = [];
    const nrm = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(keep - 1, i + 1)], x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1; return [-y / l, x / l]; });
    pts.forEach((p, i) => loop.push([p[0] + nrm[i][0] * off, p[1] + nrm[i][1] * off])); for (let i = keep - 1; i >= 0; i--) loop.push([pts[i][0] - nrm[i][0] * off, pts[i][1] - nrm[i][1] * off]);
    const m = loop.length, base = P.length / 3;
    for (let s = 0; s <= steps; s++) { const a = (s / steps) * turns * 6.2832, c = Math.cos(a), q = Math.sin(a), e = k * Math.min(1, 0.35 + 8 * Math.min(s, steps - s) / steps); for (const [x, y] of loop) { const X = (x * c - y * q) * e, Y = (x * q + y * c) * e, p = F.P[s], N = F.N[s], B = F.B[s]; P.push(p.x + N.x * X + B.x * Y, p.y + N.y * X + B.y * Y, p.z + N.z * X + B.z * Y); U2.push(s / steps, 0); } }
    for (let s = 0; s < steps; s++) for (let j = 0; j < m; j++) { const a = base + s * m + j, b = base + s * m + ((j + 1) % m); I.push(a, b, a + m, b, b + m, a + m); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(U2, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}

/** The filament rung by rung, at true proportions: every layer is one copy of the measured backbone. */
export function rungs(data, path, width, colors) {
  const flat = data.chains.flat(), w = Math.max(...flat.map((p) => Math.hypot(p[0], p[1]))) * 2, k = width / w, n = Math.floor(path.getLength() / (data.rise * k)), F = frames(path, n), g = new THREE.Group();
  const M = new THREE.Matrix4(), R = new THREE.Matrix4(), K = new THREE.Matrix4().makeScale(k, k, k);
  data.chains.forEach((ch, i) => {
    const c = new THREE.CatmullRomCurve3(ch.map((p) => V(...p))), tube = new THREE.TubeGeometry(c, Math.round(ch.length * 1.3), 0.2, 4), m = new THREE.InstancedMesh(tube, thread(colors[i], { roughness: 0.35 }), n + 1);
    for (let s = 0; s <= n; s++) { M.makeBasis(F.N[s], F.B[s], F.T[s]).setPosition(F.P[s]).multiply(R.makeRotationZ((s * data.turn * Math.PI) / 180)).multiply(K); m.setMatrixAt(s, M); }
    m.computeBoundingSphere(); m.userData.full = n + 1; g.add(m);
  });
  g.userData.grow = (a) => g.children.forEach((m) => { m.count = Math.max(1, Math.round(m.userData.full * a)); m.visible = a > 0.02; });
  return g;
}

const tag = (o, part) => { o.traverse((x) => { x.userData.part = part; }); return o; };

/** A flame-shaped bundle of threads around the underside of the nucleus. Each thread has the outline of the measured filament, far larger than life. */
export function somaTangle(tau, C, R) {
  const rnd = rngFrom(77), gs = [];
  for (let i = 0; i < 38; i++) {
    const r = R + 0.13 + 0.52 * rnd() ** 1.4, a0 = 3.72 + rnd() * 0.6, a1 = 5.78 - rnd() * 0.75, z = 0.42 - rnd() * 0.52, ph = rnd() * 6, pts = [];
    for (let j = 0; j <= 9; j++) { const f = j / 9, a = a0 + (a1 - a0) * f, q = r + 0.06 * Math.sin(f * 7 + ph) + (f - 0.5) ** 2 * 0.3 * (rnd() - 0.2); pts.push(V(C.x + Math.cos(a) * q, C.y + Math.sin(a) * q * 0.97, z + 0.07 * Math.sin(f * 5 + ph))); }
    gs.push(sweep(tau, new THREE.CatmullRomCurve3(pts), 0.05 + 0.035 * rnd(), 3 + 2.5 * rnd(), 56, 7));
  }
  const g = new THREE.Group(); g.add(new THREE.Mesh(mergeGeometries(gs), growing(thread(TAU)))); g.userData.grow = () => {}; return tag(g, "tangle");
}

/** Threads lying along a branch, in the way of the transport. path: curve, spots: [middle, half length] as fractions. */
export function branchTangle(tau, path, n, r, spots, part, seed) {
  const rnd = rngFrom(seed), gs = [];
  for (const [mid, half] of spots) for (let i = 0; i < 13; i++) {
    const side = (rnd() - 0.5) * 1.15 * r, deep = r * (0.1 - 0.45 * rnd()), ph = rnd() * 6, h = half * (0.6 + 0.5 * rnd()), m = mid + (rnd() - 0.5) * half * 0.5, pts = [];
    for (let j = 0; j <= 8; j++) { const f = m - h + (2 * h * j) / 8, t = path.getTangentAt(f), b = n.clone().cross(t).normalize(); pts.push(path.getPointAt(f).addScaledVector(b, side + r * 0.26 * Math.sin(j * 1.1 + ph)).addScaledVector(n, deep + r * 0.1 * Math.cos(j * 1.4 + ph))); }
    gs.push(sweep(tau, new THREE.CatmullRomCurve3(pts), r * 0.115, 4, 60, 9));
  }
  return tag(new THREE.Mesh(mergeGeometries(gs), growing(thread(TAU))), part);
}

const smoothBall = (r, d) => { const g = new THREE.IcosahedronGeometry(r, d); g.deleteAttribute("uv"); g.deleteAttribute("normal"); return mergeVertices(g); };

/** Plaques: a dense core, a tangled coat of threads, and a loose halo of small clumps around it. */
export function buildPlaques(amyloid, spots) {
  const rnd = rngFrom(31), core = smoothBall(0.46, 18), p = core.attributes.position, dir = () => V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
  for (let i = 0; i < p.count; i++) { const v = V(p.getX(i), p.getY(i), p.getZ(i)); v.multiplyScalar(1 + 0.15 * Math.sin(v.x * 9 + 1) * Math.sin(v.y * 8) + 0.1 * Math.sin(v.z * 15 + v.x * 11) + 0.05 * Math.sin(v.x * 31) * Math.sin(v.y * 27) * Math.sin(v.z * 29)); p.setXYZ(i, v.x, v.y, v.z); }
  core.computeVertexNormals();
  const coat = (n, sides, seg) => {
    const geos = [];
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996, d = V(Math.sqrt(1 - y * y) * Math.cos(a), y, Math.sqrt(1 - y * y) * Math.sin(a)).add(dir().multiplyScalar(0.3)).normalize(), s = dir().cross(d).normalize(), q = d.clone().cross(s), l = 0.5 + 0.34 * rnd() ** 2.2, lean = 0.3 + 0.5 * rnd(), w = rnd() * 6;
      const pts = [0, 0.3, 0.62, 1].map((f) => d.clone().multiplyScalar(0.36 + (l - 0.36) * f).addScaledVector(s, lean * f * f + 0.06 * Math.sin(f * 7 + w)).addScaledVector(q, 0.09 * Math.sin(f * 6 + w * 2) * f));
      const t = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, 0.006 + 0.007 * rnd() ** 2, sides); t.deleteAttribute("uv"); geos.push(t);
    }
    return mergeGeometries(geos);
  };
  const halo = (n, fineness) => { const geos = []; for (let i = 0; i < n; i++) { const t = new THREE.OctahedronGeometry(0.008 + 0.03 * rnd() ** 3, fineness), d = dir().multiplyScalar(0.55 + 0.6 * rnd() ** 1.4); t.translate(d.x, d.y, d.z); t.deleteAttribute("uv"); geos.push(t); } return mergeGeometries(geos); };
  const warp = (g) => { // real plaques are uneven patches, not balls: pull every part along the same slow waves
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.24 * Math.sin(x * 3.1 + 1.3 * Math.sin(y * 2.3 + 0.7)) + 0.17 * Math.sin(y * 4.3 + z * 2.2 + 2) + 0.09 * Math.sin(z * 7.1 + x * 5); p.setXYZ(i, x * k, y * k, z * k); }
    g.computeVertexNormals(); return g;
  }, fine = [coat(1000, 5, 10), halo(900, 1)].map(warp), plain = [coat(260, 4, 5), halo(240, 0)].map(warp), g = new THREE.Group(), all = [];
  warp(core); const m1 = haze(thread("#8a4f1e", { side: THREE.FrontSide, roughness: 0.8 })), m2 = haze(thread("#cf8f3a", { side: THREE.FrontSide, roughness: 0.6 })), m3 = haze(thread("#d8a558", { side: THREE.FrontSide, roughness: 0.7 }));
  spots.forEach(([x, y, z, r], i) => { const q = new THREE.Group(), [f, h] = i < 1 ? fine : plain; q.add(new THREE.Mesh(core, m1), new THREE.Mesh(f, m2), new THREE.Mesh(h, m3)); q.position.set(x, y, z); q.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6); q.userData.s = i ? V(1, 0.78 + 0.3 * rnd(), 0.85 + 0.3 * rnd()) : V(1, 1, 1); q.userData.r = r; g.add(q); all.push(q); });
  tag(g, "plaque"); g.traverse((o) => { o.userData.noAO = true; });
  const grow = (a) => all.forEach((q, i) => { const k = THREE.MathUtils.smoothstep(a, i * 0.05, 0.6 + i * 0.05); q.visible = k > 0.01; q.scale.copy(q.userData.s).multiplyScalar(Math.max(0.001, q.userData.r * k)); });
  return { group: g, all, grow };
}
/** What the close view of a plaque adds: threads at true proportions, coming out of it. */
export function plaqueThreads(amyloid, c, r) {
  const g = new THREE.Group(), tips = [], col = ["#f3d489", "#cf9f45"];
  for (const [a, tilt, len] of [[0.5, 0.35, 1.5], [2.45, 0.3, 1.45], [-0.75, 0.42, 1.25], [3.9, 0.35, 1.3]]) {
    const d = V(Math.cos(a) * Math.cos(tilt), Math.sin(a) * Math.cos(tilt), Math.sin(tilt)), s = V(-Math.sin(a), Math.cos(a), 0), at = (l, o) => c.clone().addScaledVector(d, l * r).addScaledVector(s, o * r);
    g.add(rungs(amyloid, new THREE.CatmullRomCurve3([at(0.42, 0), at(0.42 + (len - 0.42) * 0.5, 0.05), at(len, -0.03)]), 0.21 * r, col)); tips.push(at(len * 0.8, 0));
  }
  tag(g, "pl_thread"); return { group: g, tips, update() {} };
}

/** Neurotransmitter crossing the gap. It stops as uAD rises. */
export function crossing(from, dir, gap, spread) {
  const n = 70, rnd = rngFrom(9), g = new THREE.IcosahedronGeometry(0.011, 1), m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: "#ffd257", emissive: "#a86a00", emissiveIntensity: 0.8, roughness: 0.4 }), n), seed = new Float32Array(n), M = new THREE.Matrix4(), a = V(0, 0, 1).cross(dir).normalize(), b = dir.clone().cross(a);
  for (let i = 0; i < n; i++) { const q = rnd() * 6.283, r = spread * Math.sqrt(rnd()), p = from.clone().addScaledVector(a, Math.cos(q) * r).addScaledVector(b, Math.sin(q) * r); m.setMatrixAt(i, M.makeTranslation(p.x, p.y, p.z)); seed[i] = rnd(); }
  g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seed, 1));
  m.material.onBeforeCompile = (s) => { Object.assign(s.uniforms, S, { uDir: { value: dir.clone().multiplyScalar(gap) } }); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aSeed; uniform float uTime, uAD; uniform vec3 uDir;").replace("#include <begin_vertex>", "#include <begin_vertex>\n{ float f = fract(uTime*.35 + aSeed); transformed *= step(uAD*.9, aSeed + .001)*smoothstep(0., .12, f)*smoothstep(1., .85, f); transformed += uDir*f; }"); };
  m.frustumCulled = false; return tag(m, "te_synapse");
}
