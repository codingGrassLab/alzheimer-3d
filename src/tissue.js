// The brain tissue around the two neurons. Things further away sink into its colour.
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { S } from "./shared.js";

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const rngFrom = (seed) => { let a = seed; return () => ((a = (a * 16807) % 2147483647) / 2147483647); };

/** Background colour at a place on the screen. uIn: 0 around the whole brain, 1 inside its tissue. */
export const BG = `uniform float uIn; vec3 bgAt(vec2 p){ float d = smoothstep(0.,1.35,length((p-vec2(-.15,.15))*vec2(.75,.9)));
  return mix(mix(vec3(.022,.088,.104), vec3(.0035,.0125,.017), d), mix(vec3(.052,.043,.118), vec3(.010,.009,.030), d), uIn); }`;
export const HAZE = { uIn: { value: 0 }, uNear: { value: 9 }, uFar: { value: 34 } };

/** Let a material fade into the tissue with depth. lost: some copies (attribute aLost) disappear in the disease. */
export function haze(mat, { lost = false, glow = false } = {}) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, HAZE, S);
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nvarying float vZ; varying vec4 vC; ${lost ? "attribute float aLost; varying float vLost;" : ""} ${glow ? "attribute float aPhase; varying float vPh;" : ""}`)
      .replace("#include <project_vertex>", `#include <project_vertex>\n{ vec4 q = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\nq = instanceMatrix*q;\n#endif\nvZ = (modelMatrix*q).z; vC = gl_Position; ${lost ? "vLost = aLost;" : ""} ${glow ? "vPh = aPhase;" : ""} }`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\n${BG} uniform float uNear, uFar, uAD, uTime; varying float vZ; varying vec4 vC; ${lost ? "varying float vLost;" : ""} ${glow ? "varying float vPh;" : ""}`)
      .replace("#include <opaque_fragment>", `{ float vis = exp(-max(0., -uNear - vZ)/uFar);
        ${glow ? "float d = vPh - 130. + mod(uTime*16. + vLost*400., 330.); outgoingLight += exp(-d*d*.02)*vec3(.9,.55,.35)*.5*(1.-uAD*.85);" : ""}
        ${lost ? "vis *= 1. - step(vLost, .72)*smoothstep(vLost, vLost + .28, uAD)*.93; outgoingLight = mix(outgoingLight, vec3(dot(outgoingLight, vec3(.34)))*vec3(1.,.95,1.02), uAD*.45);" : ""}
        outgoingLight = mix(bgAt(vC.xy/vC.w), outgoingLight, vis); }\n#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `haze${lost}${glow}`; return mat;
}

/** Real neurons of the human hippocampus, in rows behind the two in front. shapes: [geometry, box min, box max] */
export function buildNeighbours(shapes) {
  const g = new THREE.Group(), mat = haze(new THREE.MeshLambertMaterial({ color: "#ffffff" }), { lost: true, glow: true }), col = ["#c08aa6", "#a98cc4", "#cf8f8c", "#9a93c9"].map((c) => new THREE.Color(c));
  // [shape, x, y, depth of its nearest point, turned round, when it is lost]. Those up to .72 go, one after another: 12 of the 17 (71 %), after the 69 % of West et al. 1994
  const AT = [[0, 4, 13, -13, 0, 0.9], [2, 44, -9, -14, 1, 0.8], [1, 24, 17, -18, 1, 0.2], [3, -18, -10, -17, 0, 0.7], [1, 64, 10, -22, 0, 0.1], [2, -34, 10, -24, 0, 0.6], [3, 14, -16, -26, 1, 0.3], [0, 52, 22, -32, 1, 0.75],
    [0, -8, 24, -38, 1, 0.15], [1, 34, -22, -40, 0, 0.55], [2, 82, -14, -36, 0, 0.35], [3, -46, -20, -40, 1, 0.95], [2, 18, 30, -54, 0, 0.5], [3, 70, 34, -56, 1, 0.25], [0, -28, 34, -58, 0, 0.65], [1, 0, -30, -60, 1, 0.05], [0, 48, -34, -62, 0, 0.85]];
  shapes.forEach(([geo, lo, hi], k) => {
    const own = AT.filter((a) => a[0] === k), m = new THREE.InstancedMesh(geo, mat, own.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), lost = new Float32Array(own.length);
    own.forEach(([, x, y, z, turn, l], i) => { E.set(0, turn ? Math.PI : 0, Math.sin(i * 2.7 + k) * 0.22); M.compose(V(x, y, z - (turn ? -lo[2] : hi[2])), Q.setFromEuler(E), V(1, 1, 1)); m.setMatrixAt(i, M); m.setColorAt(i, col[(i + k) % 4]); lost[i] = l; });
    geo.setAttribute("aLost", new THREE.InstancedBufferAttribute(lost, 1)); m.frustumCulled = false; g.add(m);
  });
  g.userData.at = V(AT[0][1], AT[0][2], AT[0][3] - shapes[0][2][2]); // the cell body of one that stays, for its label
  g.traverse((o) => { o.userData.part = "neighbours"; o.userData.noAO = true; }); return g;
}

/** Around one plaque: axons that swell where they pass it, and microglia that gather there. */
export function buildAround(c, r) {
  const rnd = rngFrom(83), g = new THREE.Group(), axons = [], N = 220, SIDE = 12;
  for (let k = 0; k < 9; k++) {
    const a = k * 2.4 + 0.5, near = r * (0.62 + 0.38 * rnd()), d = V(Math.cos(a), Math.sin(a), 0.15 + 0.6 * rnd()).normalize(), t = V(-Math.sin(a), Math.cos(a), (rnd() - 0.5) * 0.9).normalize(), len = r * (2.7 + 0.9 * rnd()), pts = [];
    for (let i = 0; i <= 8; i++) { const f = i / 4 - 1; pts.push(c.clone().addScaledVector(d, near + r * 0.55 * f * f * (0.4 + rnd() * 0.3) + 0.12 * r * Math.sin(f * 5 + k)).addScaledVector(t, len * f)); }
    const path = new THREE.CatmullRomCurve3(pts), tube = new THREE.TubeGeometry(path, N, 0.024 * r, SIDE), sw = new Float32Array(tube.attributes.position.count), beads = Array.from({ length: 5 }, (_, i) => [0.5 + (i - 2) * 0.055 + (rnd() - 0.5) * 0.03, (0.05 + 0.075 * rnd()) * r, 0.013 + 0.009 * rnd()]);
    for (let i = 0; i <= N; i++) { let s = 0; for (const [m, h, w] of beads) s += h * Math.exp(-(Math.abs((i / N - m) / w) ** 2.6)); for (let j = 0; j <= SIDE; j++) sw[i * (SIDE + 1) + j] = s; }
    const tp = tube.attributes.position; for (let i = 0; i <= N; i++) { const f = Math.min(i, N - i) / N, w = THREE.MathUtils.smoothstep(f, 0, 0.3), o = path.getPointAt(i / N); for (let j = 0; j <= SIDE; j++) { const n = i * (SIDE + 1) + j; tp.setXYZ(n, o.x + (tp.getX(n) - o.x) * w, o.y + (tp.getY(n) - o.y) * w, o.z + (tp.getZ(n) - o.z) * w); } } // the ends thin out into the tissue
    tube.setAttribute("aSw", new THREE.BufferAttribute(sw, 1)); axons.push(tube);
  }
  const skin = haze(new THREE.MeshStandardMaterial({ color: "#d27a86", roughness: 0.45 })), base = skin.onBeforeCompile;
  skin.onBeforeCompile = (s) => { base(s); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aSw; uniform float uAD;").replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed += objectNormal*aSw*uAD;"); }; skin.customProgramCacheKey = () => "swell";
  const ax = new THREE.Mesh(mergeGeometries(axons), skin); ax.userData.part = "pl_axon"; g.add(ax);

  // one microglial cell: a small body with thin, branching arms
  const parts = [], arm = (p, d, l, w, depth) => {
    const s = V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(d).normalize(), q = p.clone().addScaledVector(d, l * 0.5).addScaledVector(s, l * 0.16), e = p.clone().addScaledVector(d, l).addScaledVector(s, l * 0.1 * (rnd() - 0.5)), T = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([p, q, e]), 12, 1, 7), P = T.attributes.position, cu = new THREE.CatmullRomCurve3([p, q, e]);
    for (let i = 0; i <= 12; i++) { const o = cu.getPointAt(i / 12), rr = w * (1 - 0.72 * (i / 12)) + (depth === 0 ? 0.3 * Math.exp(-i / 2.2) : 0); for (let j = 0; j <= 7; j++) { const n = i * 8 + j; P.setXYZ(n, o.x + (P.getX(n) - o.x) * rr, o.y + (P.getY(n) - o.y) * rr, o.z + (P.getZ(n) - o.z) * rr); } }
    T.deleteAttribute("uv"); parts.push(T); if (depth < 2) for (let k = 0; k < 2; k++) arm(e, d.clone().add(V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(1.5)).normalize(), l * (0.5 + 0.25 * rnd()), w * 0.36, depth + 1);
  };
  for (let k = 0; k < 8; k++) { const y = 1 - (2 * (k + 0.5)) / 8, a = k * 2.4, d = V(Math.sqrt(1 - y * y) * Math.cos(a), y, Math.sqrt(1 - y * y) * Math.sin(a)); arm(d.clone().multiplyScalar(0.42), d, 1.05 + 0.4 * rnd(), 0.13, 0); }
  let ball = new THREE.IcosahedronGeometry(0.68, 8); ball.deleteAttribute("uv"); ball.deleteAttribute("normal"); ball = mergeVertices(ball); const bp = ball.attributes.position; for (let i = 0; i < bp.count; i++) { const v = V(bp.getX(i), bp.getY(i), bp.getZ(i)); v.multiplyScalar(1 + 0.08 * Math.sin(v.x * 6) * Math.sin(v.y * 5 + 1)); bp.setXYZ(i, v.x, v.y, v.z * 0.85); } ball.computeVertexNormals(); parts.push(ball);
  const geo = mergeGeometries(parts), mat = haze(new THREE.MeshStandardMaterial({ color: "#4fae8c", roughness: 0.5 })), cells = [], spots = [];
  for (const [a, z] of [[0.95, 0.45], [2.75, 0.5], [4.15, 0.35], [5.75, 0.6]]) { const d = V(Math.cos(a), Math.sin(a), z).normalize(), m = new THREE.Mesh(geo, mat); m.rotation.set(a, a * 2, a * 3); m.scale.setScalar(0.2 * r); m.userData.part = "pl_glia"; m.userData.d = d; g.add(m); cells.push(m); spots.push(c.clone().addScaledVector(d, r * 1.12)); }
  g.traverse((o) => { o.userData.noAO = true; });
  const grow = (ad) => cells.forEach((m) => m.position.copy(c).addScaledVector(m.userData.d, r * (1.12 + 0.75 * (1 - ad))));
  const mid = axons.length && new THREE.Vector3().fromBufferAttribute(axons[1].attributes.position, 110 * (SIDE + 1));
  return { group: g, grow, spots, axonAt: mid };
}
