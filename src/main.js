import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { buildInside, buildAxon, buildDendrite, buildTerminal, NUCLEUS } from "./inside.js";
import { PARTS, MOL, STAGES, words, NIA, FACT } from "./parts.js";
import { unpackMolecules, buildMolecules } from "./molecules.js";
import { S as SHARED } from "./shared.js";
import { buildBrain } from "./brain.js";
import { BG, HAZE, buildNeighbours, buildAround } from "./tissue.js";
import { drawCounts } from "./graph.js";
import { buildPlaques, plaqueThreads, somaTangle, branchTangle, crossing } from "./disease.js";

const get = (f) => fetch(`./${f}`).then((r) => { if (!r.ok) throw new Error(f); return f.endsWith("json") ? r.json() : r.arrayBuffer(); });
const FIRST = Promise.all(["neuron.json", "neuron2.json", "brain.json", "brain.bin"].map(get)); // on its way while the light is set up
const $ = (id) => document.getElementById(id);
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const canvas = $("gl");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", stencil: false });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
const scene = new THREE.Scene(), root = new THREE.Group(); scene.add(root);
const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 12000);
const controls = new OrbitControls(camera, canvas);
Object.assign(controls, { enableDamping: true, dampingFactor: 0.07, enablePan: false, rotateSpeed: 0.7, zoomSpeed: 0.8 });

// ---------- light and background
const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.42;
const key = new THREE.DirectionalLight("#fff0dc", 2.5); key.position.set(-6, 12, 14); scene.add(key);
const rim = new THREE.DirectionalLight("#6fd0e6", 2.2); rim.position.set(8, 3, -12); scene.add(rim);
const fill = new THREE.HemisphereLight("#cfe9ee", "#2a1a26", 0.55); scene.add(fill);
const lamp = new THREE.PointLight("#ffe6cf", 0, 12, 2); scene.add(lamp);
const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthWrite: false, depthTest: false, uniforms: HAZE,
  vertexShader: "varying vec2 p; void main(){ p = position.xy; gl_Position = vec4(p, 0., 1.); }", fragmentShader: `${BG} varying vec2 p; void main(){ gl_FragColor = vec4(bgAt(p), 1.); }` }));
// the same colour as a veil in front of the cells: they come out of it as one dives into the brain
const veil = new THREE.Mesh(sky.geometry, sky.material.clone()); veil.material.transparent = true; veil.material.uniforms = { ...HAZE, uVeil: { value: 0 } };
veil.material.fragmentShader = `${BG} varying vec2 p; uniform float uVeil; void main(){ gl_FragColor = vec4(bgAt(p), uVeil); }`;
for (const [m, o] of [[sky, -10], [veil, -20]]) { m.renderOrder = o; m.frustumCulled = false; m.userData.noAO = true; scene.add(m); }

const U = { uPulse: { value: -100 }, uCut: { value: 0 }, uSel: { value: 0 }, uNuc: { value: V(0, 0, 0) }, uTime: SHARED.uTime, uAD: SHARED.uAD, uLost: { value: [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)] },
  uCutC: { value: V(0, 0, 0) }, uCutN: { value: V(0, 0, 1) }, uCutS: { value: new THREE.Vector4(3.4, 2.9, 0.52, 1) } }; // where the wall opens: centre, direction, (radius, start, end, grain)

// ---------- the membrane: soft edge light, fine grain, the travelling signal and the opening in the cell body
// A small repeating block of smooth noise, made once: xyz is its slope, w its value.
const NOISE_SIZE = 32, noiseTex = (() => {
  const n = NOISE_SIZE, base = new Float32Array(n ** 3), out = new Uint8Array(n ** 3 * 4), at = (x, y, z) => ((z + n) % n) * n * n + ((y + n) % n) * n + ((x + n) % n);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const [step, amp] of [[8, 0.6], [4, 0.4]]) {
    const m = n / step, g = Float32Array.from({ length: m ** 3 }, rnd), v = (x, y, z) => g[(z % m) * m * m + (y % m) * m + (x % m)], f = (t) => t * t * (3 - 2 * t), L = (a, b, t) => a + (b - a) * t;
    for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const X = Math.floor(x / step), Y = Math.floor(y / step), Z = Math.floor(z / step), a = f(x / step - X), b = f(y / step - Y), c = f(z / step - Z);
      base[at(x, y, z)] += amp * L(L(L(v(X, Y, Z), v(X + 1, Y, Z), a), L(v(X, Y + 1, Z), v(X + 1, Y + 1, Z), a), b), L(L(v(X, Y, Z + 1), v(X + 1, Y, Z + 1), a), L(v(X, Y + 1, Z + 1), v(X + 1, Y + 1, Z + 1), a), b), c);
    }
  }
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const k = at(x, y, z) * 4, d = [base[at(x + 1, y, z)] - base[at(x - 1, y, z)], base[at(x, y + 1, z)] - base[at(x, y - 1, z)], base[at(x, y, z + 1)] - base[at(x, y, z - 1)]];
    for (let q = 0; q < 3; q++) out[k + q] = Math.max(0, Math.min(255, 127.5 + d[q] * 255)); out[k + 3] = base[at(x, y, z)] * 255;
  }
  const t = new THREE.Data3DTexture(out, n, n, n); t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.needsUpdate = true; return t;
})();
U.uNoise = { value: noiseTex };
function membrane(mat, { back = false, part = 0, second = false } = {}) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nattribute float aPhase; varying float vPhase; varying vec3 vP; varying vec3 vVw; ${second ? "attribute float aThick; uniform float uAD; uniform vec3 uLost[3]; varying float vGone;" : ""}`)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPhase = aPhase; vP = position; vVw = (modelViewMatrix*vec4(position,1.)).xyz;" + (second ? "\n{ float g = 0.; for (int i=0;i<3;i++) g = max(g, smoothstep(1.95, .75, distance(position, uLost[i]))); vGone = clamp(uAD*1.05*g, 0., 1.); transformed -= normal*aThick*vGone; }" : ""));
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying float vPhase; varying vec3 vP; varying vec3 vVw; ${second ? "varying float vGone;" : ""} uniform float uPulse,uCut,uSel,uTime,uAD; uniform vec3 uNuc, uCutC, uCutN; uniform vec4 uCutS; uniform mat3 normalMatrix; uniform highp sampler3D uNoise;`)
      .replace("#include <clipping_planes_fragment>", `
        ${second ? "if (vGone > .86) discard; float edge = 1e3;" : `vec3 cq = vP - uCutC; float ch = dot(cq, uCutN); float lat = length(cq - uCutN*ch); float edge = 1e3;
        if (lat < uCutS.x && uCut > .001) { float at = mix(uCutS.y, uCutS.z, uCut) + uCutS.w*(.14*(texture(uNoise, vP*.21).w-.5) + .05*(texture(uNoise, vP*.8).w-.5)); edge = at - ch; if (edge < 0.) discard; }`}`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        vec3 gr = (texture(uNoise, vP*.45).xyz-.5)*1.1 + (texture(uNoise, vP*1.05).xyz-.5)*1.1 + (texture(uNoise, vP*2.3).xyz-.5)*.7;
        vec3 gv = normalMatrix*gr; gv -= normal*dot(gv, normal);
        normal = normalize(normal - ${back ? "-.95" : ".55"}*gv);`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        float fr = pow(1. - clamp(abs(dot(normal, normalize(vViewPosition))), 0., 1.), 2.4);
        ${back ? "" : `totalEmissiveRadiance += fr * vec3(1.,.5,.38) * .42;
        float nu = exp(-dot(vP.xy-uNuc.xy, vP.xy-uNuc.xy)*1.7) * step(length(vP), 2.9) * (1.-fr) * step(0., vP.z);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.17,.09,.45), nu*.62);`}
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.35,.5,.15)))*vec3(1.12,.98,1.), uAD*${part ? ".3" : ".5"});
        float d = vPhase - uPulse; float pl = exp(-d*d*1.1) + .35*exp(-max(-d,0.)*.9)*step(d,0.);
        pl *= 1. - uAD*${second ? ".9" : "smoothstep(8., 29., vPhase)*.92"};
        totalEmissiveRadiance += pl * vec3(1.,.66,.26) * ${back ? ".0" : part ? ".42" : "1.1"};
        float sel = ${second ? "0." : part === 1 ? "step(3.5,uSel)*step(uSel,4.5)" : "(uSel < .5 ? 0. : uSel < 1.5 ? step(vPhase,0.)*step(2.35,length(vP)) : uSel < 2.5 ? step(length(vP),2.45) : uSel < 3.5 ? step(.05,vPhase)*step(2.2,length(vP)) : uSel < 4.5 ? 0. : step(27.6,vPhase))"};
        totalEmissiveRadiance += sel * vec3(1.,.55,.3) * (.2 + .06*sin(uTime*3.));
        totalEmissiveRadiance += exp(-max(edge,0.)*mix(110., 26., uCutS.w)) * vec3(1.,.6,.45) * .55 * uCut;`);
  };
  mat.customProgramCacheKey = () => `m${back}${part}${second}`;
  return mat;
}

// ---------- load the body
const [meta, meta2, brainMeta, brainBuf] = await FIRST;
/** A surface from its packed file: position, one value per point (phase), normal, thickness. */
function unpack(meta, buf) {
  const n = meta.vertices, i16 = new Int16Array(buf, 0, n * 6), i8 = new Int8Array(buf, 0, n * 12), pos = new Float32Array(n * 3), ph = new Float32Array(n), nor = new Int8Array(n * 4), thick = new Float32Array(n), g = new THREE.BufferGeometry();
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { pos[i * 3 + k] = i16[i * 6 + k] * meta.scale; nor[i * 4 + k] = i8[i * 12 + 8 + k]; } ph[i] = i16[i * 6 + 3] * meta.phaseScale; thick[i] = i8[i * 12 + 11] * 0.02; }
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("aPhase", new THREE.BufferAttribute(ph, 1)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 4, true));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(buf, n * 12, meta.triangles * 3), 1)); return { geo: g, pos, ph, thick };
}
function unpackBrain() { const { geo, thick } = unpack(brainMeta, brainBuf); geo.setAttribute("aOnset", new THREE.BufferAttribute(thick.map((v) => v * 2.5), 1)); return geo; } // when tau reaches each point, in stages
// ---------- the whole brain comes first and can be turned at once; everything inside it is made ready behind it
const AT = V(...meta2.at), brain = buildBrain(unpackBrain(), brainMeta); scene.add(brain.group); // the two neurons lie in its hippocampus
// ---------- drifting specks, for depth
{
  const n = 420, p = new Float32Array(n * 3), s = new Float32Array(n);
  for (let i = 0; i < n; i++) { p.set([Math.random() * 110 - 32, Math.random() * 60 - 30, Math.random() * 56 - 34], i * 3); s[i] = 0.5 + Math.random() ** 3 * 2.6; }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("s", new THREE.BufferAttribute(s, 1));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime, uCut: U.uCut, uPx: { value: 1 } },
    vertexShader: "attribute float s; uniform float uTime,uPx; varying float a; void main(){ vec3 p=position; p.x+=sin(uTime*.07+position.y)*.8; p.y+=sin(uTime*.09+position.x)*.8; vec4 v=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; gl_PointSize=uPx*s*64./max(4.,-v.z); a=smoothstep(3.,12.,-v.z); }",
    fragmentShader: "varying float a; uniform float uCut; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(.32,.62,.66, smoothstep(.5,.1,d)*.16*a*(1.-uCut)); }" }));
  m.userData.noAO = true; scene.add(m); scene.userData.specks = m;
}

// ---------- post
class AO extends GTAOPass { overrideVisibility() { super.overrideVisibility(); this.scene.traverse((o) => { if (o.userData.noAO) o.visible = false; }); } }
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
const pass = new RenderPass(scene, camera); composer.addPass(pass);
const ao = new AO(scene, camera, 4, 4); ao.updateGtaoMaterial({ radius: 0.32, distanceExponent: 1.4, thickness: 0.6, scale: 1.15, samples: 9 }); ao.updatePdMaterial({ radius: 5, rings: 2, samples: 10 }); ao.blendIntensity = 0.95; ao.enabled = false; composer.addPass(ao);
const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.32, 0.55, 0.82); composer.addPass(bloom); composer.addPass(new OutputPass());

// ---------- views
const SHARP = [1, 1, 0.85, 0.72]; // slow machine: first drop the soft shade, then a little sharpness
let mode = "brain", tall = false, dpr = 1;
const views = { brain: { t: V(0, 0, 0), p: V(0, 0, 1), min: 9, max: 80 }, outside: { t: V(0, 0, 0), p: V(0, 0, 1), min: 9, max: 80 }, inside: { t: V(0, 0, 0), p: V(0, 0, 1), min: 2.6, max: 8.2 }, molecule: { t: V(0, 0, 0), p: V(0, 0, 1), min: 30, max: 500 } };
let tier = 0, built = false, live = false, asked = false;
function layout(jump) {
  const w = innerWidth, h = innerHeight; tall = h > w * 1.05;
  root.rotation.z = tall ? -Math.PI / 2 : 0; root.updateMatrixWorld(true);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  dpr = Math.min(devicePixelRatio || 1, 2) * SHARP[tier]; renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); composer.setPixelRatio(dpr); composer.setSize(w, h); ao.setSize(Math.round(w * dpr * 0.5), Math.round(h * dpr * 0.5)); // soft shade needs fewer pixels
  scene.userData.specks.material.uniforms.uPx.value = dpr * h / 800;
  aim();
  if (jump) { camera.position.copy(views[mode].p); controls.target.copy(views[mode].t); limits(); controls.update(); }
}
let sick = true;
const INTRO = {
  brain: [["A healthy brain", "The hippocampus lies deep inside and is needed for forming memories. Go in to see its nerve cells.", FACT], ["Alzheimer’s disease", "The damage appears to begin deep inside, in and around the hippocampus. Go in to see it, or move the slider to follow tau as it spreads.", FACT]],
  outside: [["Inside a healthy brain", "This is the hippocampus. A signal runs along one nerve cell and passes to the next. Choose a part to see what it does.", null], ["Inside the brain", "Plaques gather in the spaces between neurons, tangles form inside them, and connections are lost. Choose a part to see more.", NIA]] };
/** What depends on how far in the camera is: the brain fades and the cells come out of the haze. */
function depth() {
  const far = camera.position.distanceTo(controls.target), near = Math.max(0.05, far > brain.near * 1.6 ? far * 0.02 : 0.05); if (Math.abs(near - camera.near) > camera.near * 0.02) { camera.near = near; camera.updateProjectionMatrix(); } // keeps depth exact at every scale
  const k = Math.log(far / brain.near) / Math.log(brain.far / brain.near), ss = THREE.MathUtils.smoothstep; // 1 at the whole brain, 0 among the cells
  brain.U.uFade.value = ss(k, 0.17, 0.5); brain.group.visible = brain.U.uFade.value > 0.002; HAZE.uIn.value = 1 - ss(k, 0.15, 0.7);
  veil.material.uniforms.uVeil.value = ss(k, 0.2, 0.62); veil.visible = k > 0.2; root.visible = k < 0.62; scene.userData.specks.visible = k < 0.2;
}
const breathe = () => new Promise((r) => setTimeout(r, 20)); // lets the brain move between two heavy steps
// ---------- the slider: how far tau has spread in the brain
let staged = false; const stageEl = $("stage"), brainWords = () => sick && staged ? STAGES[stageEl.value - 1] : INTRO.brain[+sick];
function showStage() { stageEl.setAttribute("aria-valuetext", STAGES[stageEl.value - 1][0]); stageEl.style.setProperty("--at", `${(stageEl.value - 1) * 20}%`); }
function moveStage(dt) { const u = brain.U.uStage, d = stageEl.value - u.value; u.value = REDUCED || Math.abs(d) < 0.004 ? +stageEl.value : u.value + d * (1 - Math.exp(-dt * 0.0032)); }
stageEl.addEventListener("input", () => { staged = true; showStage(); if (live) select(null); else sayBrain(); }); stageEl.value = 2; showStage();
function sayBrain() { const [name, text, src] = brainWords(); $("stages").hidden = !sick; $("name").textContent = name; $("text").textContent = text; $("src").href = src.url; $("src").textContent = `Source: ${src.name}`; }
$("dive").addEventListener("click", () => { if (!live) { asked = true; $("dive").textContent = "One moment…"; } });
$("state").addEventListener("click", (e) => { const b = e.target.closest("button"); if (live || !b) return; sick = b.dataset.ad === "1"; U.uAD.value = +sick; for (const q of $("state").children) q.setAttribute("aria-pressed", String(q === b)); sayBrain(); });
addEventListener("resize", () => { if (!live) layout(true); });
$("dive").textContent = "Go into the brain"; U.uAD.value = 1; sayBrain(); layout(true);
let shown = 0, early0 = performance.now();
requestAnimationFrame(function early(now) { if (live) return; U.uTime.value = now / 1000; moveStage(Math.max(0, now - early0)); early0 = now; controls.update(); depth(); composer.render(); if (++shown === 2) { $("loader").classList.add("done"); window.__brain = true; } requestAnimationFrame(early); });
await breathe();
const [buf, buf2, fibrils, nearMeta, nearBuf, molMeta, molBuf] = await Promise.all(["neuron.bin", "neuron2.bin", "fibrils.json", "neighbours.json", "neighbours.bin", "molecules.json", "molecules.bin"].map(get)), ca1 = await get("ca1.json");
const { geo, pos, ph } = unpack(meta, buf);
const body = new THREE.Mesh(geo, membrane(new THREE.MeshPhysicalMaterial({ color: "#d9634f", roughness: 0.46, clearcoat: 0.45, clearcoatRoughness: 0.35 })));
const lining = new THREE.Mesh(geo, membrane(new THREE.MeshStandardMaterial({ color: "#8e3340", roughness: 0.62, side: THREE.BackSide }), { back: true }));
lining.visible = false; body.userData.noAO = lining.userData.noAO = true; root.add(body, lining);

// ---------- the next neuron: only shown. Its dendrites end just short of the first one's terminals
const n2 = unpack(meta2, buf2), contacts = meta2.contacts.map(([p]) => V(...p));
n2.geo.setAttribute("aThick", new THREE.BufferAttribute(n2.thick, 1)); U.uLost.value = [1, 2, 5].map((i) => contacts[i]); // the connections lost in the disease
const body2 = new THREE.Mesh(n2.geo, membrane(new THREE.MeshPhysicalMaterial({ color: "#c65a86", roughness: 0.46, clearcoat: 0.45, clearcoatRoughness: 0.35 }), { second: true }));
body2.position.copy(AT); body2.userData.noAO = true; root.add(body2);

// ---------- the tissue around them: real neurons of the human hippocampus
const around = buildNeighbours(nearMeta.map((m) => [unpack(m, nearBuf.slice(m.offset, m.offset + m.bytes)).geo, m.min, m.max])); root.add(around); $("graph").querySelector("svg").innerHTML = drawCounts(ca1);

// ---------- myelin: rounded sleeves along the axon, with gaps between them
const curve = new THREE.CatmullRomCurve3(meta.axon.map((p) => V(...p))), L = curve.getLength(), sleeves = new THREE.Group();
const sleeveMat = membrane(new THREE.MeshPhysicalMaterial({ color: "#efdcb8", roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.3 }), { part: 1 });
const first = 3.6, count = 6, gap = 0.42, len = (L - 1.0 - first - gap * (count - 1)) / count;
const sleeveR = (f, l) => 0.29 + 0.4 * Math.sqrt(Math.min(1, Math.max(0, 1 - (1 - Math.min(1, (Math.min(f, 1 - f) * l) / 0.62)) ** 2)));
for (let k = 0; k < count; k++) {
  const s0 = first + k * (len + gap), nu = 70, nv = 36, P = [], H = [], I = [];
  for (let i = 0; i <= nu; i++) {
    const f = (1 - Math.cos((i / nu) * Math.PI)) / 2, s = s0 + len * f, c = curve.getPointAt(s / L), t = curve.getTangentAt(s / L);
    const r = sleeveR(f, len) - (i % nu === 0 ? 0.05 : 0);
    const n = V(0, 0, 1).addScaledVector(t, -t.z).normalize(), b = t.clone().cross(n);
    for (let j = 0; j <= nv; j++) { const a = (j / nv) * Math.PI * 2, w = r * (1 + 0.012 * Math.sin(s * 5 + 2 * a)), p = c.clone().addScaledVector(n, Math.cos(a) * w).addScaledVector(b, Math.sin(a) * w); P.push(p.x, p.y, p.z); H.push(s); }
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("aPhase", new THREE.Float32BufferAttribute(H, 1)); g.setIndex(I); g.computeVertexNormals();
  sleeves.add(new THREE.Mesh(g, sleeveMat));
}
root.add(sleeves);

await breathe();
const inside = buildInside(meta.axon); U.uNuc.value.copy(NUCLEUS.c);

// ---------- the places one can go into. Each: centre c, wall opening (n, cut), contents, and the size to show
const facing = (t) => V(0, 0, 1).addScaledVector(t, -t.z).normalize(); // straight at the viewer, square to the branch
const vert = (i) => V(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
const span = (k) => [first + k * (len + gap), first + k * (len + gap) + len];
const face = (s, ks) => ({ s, c: curve.getPointAt(s / L), n: facing(curve.getTangentAt(s / L)), sleeves: ks.map(span) });
const nodeAt = face(first + 2 * (len + gap) - gap / 2, [1, 2]), sleeveAt = face(first + 3 * (len + gap) + len / 2, [3]);
await breathe();
const axonIn = buildAxon({ path: curve, L, from: nodeAt.s - 3.2, to: sleeveAt.s + 3.2, faces: [nodeAt, sleeveAt], radius: sleeveR });
const stem = meta.stems.map((st) => st.map((p) => V(...p))).sort((a, b) => b.at(-1).y - Math.abs(b.at(-1).x) - (a.at(-1).y - Math.abs(a.at(-1).x)))[0];
const denC = stem[Math.round(stem.length * 0.6)], denT = stem.at(-1).clone().sub(stem[Math.round(stem.length * 0.25)]).normalize(), denN = facing(denT);
let denR = 9; for (let i = 0; i < meta.vertices; i++) denR = Math.min(denR, vert(i).distanceTo(denC));
const dendriteIn = buildDendrite({ points: stem.slice(1), n: denN, r: denR * 0.92 });
const terC = V(...meta.bulbs.slice().sort((a, b) => a[2] - b[2])[0]), near = [], stalk = V(0, 0, 0);
for (let i = 0; i < meta.vertices; i++) { const p = vert(i), d = p.distanceTo(terC); if (d < 0.75) near.push(d); else if (d > 0.95 && d < 1.15) stalk.add(p.sub(terC)); }
const terR = near.sort((a, b) => a - b)[near.length >> 2]; stalk.normalize();
const terminalIn = buildTerminal({ c: terC, r: terR, n: V(0, 0, 1), stalk });
// ---------- plaques between the neurons, tangles inside them, and what crosses the synapse
const SPOTS = [[21.5, 9.2, -3.2, 4.4], [31, -12.6, -5, 3.4], [5, -12.5, -5, 2.9], [52, 9.5, -8, 3.8], [-12, 9, -9, 2.6], [19, -16, -17, 5.2], [38, 17, -24, 4.8], [68, -7, -22, 5.0], [-22, -9, -26, 4.6], [44, -5, -3.5, 2.4]]; // one unit is 4.5 micrometres: about 20 to 50 across
await breathe();
const plaques = buildPlaques(fibrils.amyloid, SPOTS); root.add(plaques.group);
await breathe();
const plC = V(...SPOTS[0]), plR = SPOTS[0][3], plaqueIn = plaqueThreads(fibrils.amyloid, plC, plR), beside = buildAround(plC, plR); root.add(beside.group);
const somaT = somaTangle(fibrils.tau, NUCLEUS.c, NUCLEUS.r), inAxon = (d) => axonIn.at(d), axSpan = sleeveAt.s - nodeAt.s + 6.4;
const axonT = branchTangle(fibrils.tau, axonIn.path, nodeAt.n, axonIn.r, [[inAxon(nodeAt.s + 0.05), 0.75 / axSpan], [inAxon(sleeveAt.s + 0.05), 0.75 / axSpan]], "ax_tangle", 41);
const dendT = branchTangle(fibrils.tau, dendriteIn.path, denN, dendriteIn.r, [[0.6, 0.12]], "de_tangle", 43);
inside.group.add(somaT); axonIn.group.add(axonT); dendriteIn.group.add(dendT);
const across = contacts.map((p) => p.clone().add(AT)).sort((a, b) => a.distanceTo(terC) - b.distanceTo(terC))[0], synDir = across.clone().sub(terC).normalize(), synC = terC.clone().addScaledVector(synDir, terR);
terminalIn.group.add(crossing(synC, synDir, 0.17, 0.15));
const Z = V(0, 0, 1), PLACES = {
  soma: { parts: "inside", c: V(0, 0, 0), n: Z, cut: [3.4, 2.9, 0.52, 1], in: inside, title: "Inside the cell body", go: "Go inside", short: "Cell body" },
  axon: { parts: "axon", c: nodeAt.c, n: nodeAt.n, t: curve.getTangentAt(nodeAt.s / L), cut: [1.75, 0.85, 0, 0.1], size: [2.25, 1.0], in: axonIn, title: "Inside the axon", short: "Axon", go: "Go inside the axon", hide: [], face: 0 },
  myelin: { parts: "axon", c: sleeveAt.c, n: sleeveAt.n, t: curve.getTangentAt(sleeveAt.s / L), cut: [1.3, 0.85, 0, 0.1], size: [1.95, 1.0], in: axonIn, title: "Inside the myelin", short: "Myelin", go: "Go inside the myelin", hide: ["ax_node"], face: 1 },
  dendrites: { parts: "dendrite", c: denC, n: denN, t: denT, cut: [1.15, 0.7, 0, 0.12], size: [1.25, 0.75], in: dendriteIn, title: "Inside a dendrite", go: "Go inside a dendrite", short: "Dendrite" },
  terminals: { parts: "terminal", c: terC, n: Z, cut: [0.8, 0.8, 0, 0.1], size: [0.9, 0.78], v: terC.clone().addScaledVector(synDir, terR * 0.45), t: V(1, 0, 0), in: terminalIn, title: "Inside an axon terminal", go: "Go inside a terminal", short: "Axon terminal" },
  plaque: { parts: "plaque", c: plC, n: Z, cut: [0, 0, 0, 0], size: [plR * 1.45, plR * 1.38], t: V(1, 0, 0), in: plaqueIn, title: "Close to a plaque", go: "Go close to a plaque", short: "Plaque" },
};
PLACES.synapse = { ...PLACES.terminals, go: "Go to the synapse" };
const START = "soma"; // where "Go inside" leads when nothing is chosen
// ---------- the closest view: single proteins, in a place of their own. Which of its two scenes a place leads to:
await breathe();
const mol = buildMolecules(unpackMolecules(molMeta, molBuf), molMeta, fibrils, scene.environment), MOLOF = { soma: "track", axon: "track", myelin: "track", dendrites: "track", plaque: "membrane" };
let kind = "track"; built = true;
const contents = [...new Set(Object.values(PLACES).map((p) => p.in.group))]; root.add(...contents);
let place = "soma";
function setPlace(id) {
  place = id; const p = PLACES[id]; U.uCutC.value.copy(p.c); U.uCutN.value.copy(p.n); U.uCutS.value.set(...p.cut);
  if (p.face !== undefined) axonIn.cuts.forEach((m, i) => { m.visible = i === p.face; });
}

/** Where the camera stands for the outside view and for the current place. Touches no buffers. */
function aim() {
  const w = innerWidth;
  const tv = Math.tan((camera.fov * Math.PI) / 360), th = tv * camera.aspect;
  const x0 = meta.min[0], x1 = AT.x + (tall ? 7 : 13), y0 = meta.min[1], y1 = AT.y + meta2.max[1], cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; // the far end of the second axon may leave the picture
  const [W, H] = tall ? [y1 - y0, x1 - x0] : [x1 - x0, y1 - y0], D = Math.max((W / 2) / th, (H / 2) / tv) * (tall ? 1.4 : 1.08);
  const o = views.outside; o.t.copy(tall ? V(cy, -cx - D * tv * 0.2, 0) : V(cx, cy - D * tv * 0.12, 0)); o.p.copy(o.t).add(V(-0.16, 0.14, 1).normalize().multiplyScalar(D)); o.max = D * 1.5;
  // the brain at one fixed size, its hippocampus where the cells are; only the camera travels
  const S0 = D * 11, B = views.brain, g = brain.group; g.scale.setScalar(S0); g.position.copy(o.t).addScaledVector(brain.hip, -S0); g.updateMatrixWorld();
  const db = S0 * (tall ? Math.max(1.1 / th, 1.5 / tv) : Math.max(1.12 / th, 1.2 / tv)); B.t.copy(g.position); B.t.y -= db * tv * (tall ? 0.2 : -0.045); if (!tall) B.t.x += db * th * 0.1; B.p.copy(B.t).add(V(-0.3, 0.2, 1).normalize().multiplyScalar(db)); B.min = db * 0.5; B.max = db * 1.35; brain.far = db; brain.near = D;
  if (!built) return;
  const i = views.inside, P = PLACES[place];
  if (place === "soma") {
    const R = Math.max(1.95 / th, (tall ? 2.6 : 2.12) / tv); i.t.set(tall ? 0 : w < 1180 ? 0.95 : 0.5, tall ? -0.55 : -0.12, 0); i.p.copy(i.t).add(V(0.1, 0.1, 1).normalize().multiplyScalar(R + 0.35)); i.max = R * 1.5; i.min = 1.1; i.unit = 1;
  } else { // fit the part, and lift it clear of the text
    const t = P.t.clone().transformDirection(root.matrixWorld), ex = Math.abs(t.x) * P.size[0] + (1 - Math.abs(t.x)) * P.size[1], ey = Math.abs(t.y) * P.size[0] + (1 - Math.abs(t.y)) * P.size[1];
    const R = Math.max(ex / th, (ey * (tall ? 1.45 : 1.12)) / tv); i.t.copy(P.v ?? P.c).applyMatrix4(root.matrixWorld); i.t.y -= R * tv * (tall ? 0.26 : 0.2); if (!tall) i.t.x += R * th * 0.12;
    i.p.copy(i.t).add(V(0.12, 0.12, 1).normalize().multiplyScalar(R)); i.max = R * 1.5; i.min = R * 0.3; i.unit = R / 6;
  }
  const K = mol.kinds[kind], m = views.molecule, turned = tall && K.turnTall, [ex, ey] = tall ? K.sizeTall : K.size, R = Math.max(ex / th, (ey * (tall ? 1.28 : 1.1)) / tv);
  K.group.rotation.z = turned ? -Math.PI / 2 : 0; K.group.updateMatrixWorld(true); m.t.copy(tall ? K.cTall : K.c).applyMatrix4(K.group.matrixWorld); m.t.y -= R * tv * (tall ? 0.24 : 0.1); if (!tall) m.t.x += R * th * 0.13;
  m.p.copy(m.t).add(V(0.2, 0.16, 1).normalize().multiplyScalar(R)); m.max = R * 1.45; m.min = R * 0.22; mol.scene.fog.near = R * 1.02; mol.scene.fog.far = R * 2.7;
}
function limits() {
  const v = views[mode], inn = mode === "inside";
  controls.minDistance = v.min; controls.maxDistance = v.max;
  const az = mode === "molecule" ? 1.15 : inn ? 0.75 : mode === "outside" ? 0.9 : Infinity; controls.minAzimuthAngle = -az; controls.maxAzimuthAngle = az;
  const po = mode === "molecule" ? 0.85 : inn ? 0.6 : mode === "outside" ? 0.8 : 1.3; controls.minPolarAngle = Math.PI / 2 - po; controls.maxPolarAngle = Math.PI / 2 + po;
}
let flight = null;
// ---------- parts are made ready one after another; asking for one that is not ready puts it first, and goes there as soon as it is
const warmed = new Set(), JOBOF = { myelin: "axon", synapse: "terminals" }; let waiting = null, hook = null;
function later(key, fn) { waiting = { key, fn, mode, chosen }; sayWait(); }
function sayWait() { if (!waiting) return; if (waiting.mode !== mode || waiting.chosen !== chosen) { waiting = null; return; } $(waiting.key === "track" || waiting.key === "membrane" ? "mol" : "dive").textContent = "One moment…"; }
function go(to, where = "soma") {
  if ((flight && !flight.focus) || to === mode || mode === "molecule" || busy) return;
  const need = to === "outside" ? "outside" : to === "inside" ? JOBOF[where] ?? where : null; if (need && !warmed.has(need)) return later(need, () => go(to, where));
  if (to === "inside") { setPlace(where); aim(); }
  const a = camera.position.clone().sub(controls.target), b = views[to].p.clone().sub(views[to].t), DEPTH = ["brain", "outside", "inside"];
  flight = { to, down: DEPTH.indexOf(to) > DEPTH.indexOf(mode), cell: to === "inside" || mode === "inside", t0: performance.now(), ms: REDUCED ? 1 : to === "brain" || mode === "brain" ? 5600 : 4200, ta: controls.target.clone(), tb: views[to].t.clone(), da: a.length(), db: b.length(), a: a.normalize(), b: b.normalize(), c0: U.uCut.value };
  controls.enabled = false; $("dive").disabled = $("back").disabled = true; $("labels").classList.add("off"); select(null); $("stages").hidden = true;
}
// inside: come close to one organelle, or back to the whole view (id null)
const CLOSE = { nucleus: 3.6, nucleolus: 1.9, er: 3.2, golgi: 2.5, mitochondria: 1.8, lysosomes: 1.5, microtubules: 3.0, tangle: 2.0, tau: 1.7, motors: 1.6 };
let close = false;
function focus(id) {
  if (mode !== "inside" || (!id && !close)) return;
  const v = views.inside, a = camera.position.clone().sub(controls.target), b = v.p.clone().sub(v.t); let tb = v.t.clone(), db = b.length();
  if (id) { db = place === "soma" ? CLOSE[id] * (tall ? 1.35 : 1) : db * 0.55; tb = anchorOf(id).clone().applyMatrix4(root.matrixWorld); const f = Math.tan((camera.fov * Math.PI) / 360) * db; tb.y -= f * (tall ? 0.3 : 0.08); }
  close = !!id;
  flight = { focus: true, t0: performance.now(), ms: REDUCED ? 1 : 1300, ta: controls.target.clone(), tb, da: a.length(), db, a: a.normalize(), b: id ? a.clone() : b.normalize() }; controls.enabled = false;
}
const choose = (id) => { select(id); focus(id); };
const smooth = (x) => x * x * x * (x * (6 * x - 15) + 10);
function fly(now) {
  if (!flight) return;
  const f = flight, k = THREE.MathUtils.clamp((now - f.t0) / f.ms, 0, 1), e = smooth(k), inn = f.down;
  const te0 = inn ? 1 - (1 - e) ** 2.6 : e ** 2.6, te = f.focus ? e : te0; // stay on the part while the scale changes
  controls.target.lerpVectors(f.ta, f.tb, te);
  camera.position.copy(f.a).lerp(f.b, e).normalize().multiplyScalar(Math.exp(THREE.MathUtils.lerp(Math.log(f.da), Math.log(f.db), e))).add(controls.target);
  if (f.focus) { camera.lookAt(controls.target); if (k >= 1) { flight = null; controls.enabled = true; controls.update(); } return; }
  const c = smooth(THREE.MathUtils.clamp(inn ? (k - 0.5) / 0.42 : 1 - (k - 0.04) / 0.42, 0, 1)); if (f.cell) U.uCut.value = c;
  camera.lookAt(controls.target);
  if (k >= 1) { mode = f.to; flight = null; controls.enabled = true; limits(); controls.update(); $("dive").disabled = $("back").disabled = false; close = false; buildLabels(); select(null); $("labels").classList.remove("off"); step(); }
}
// ---------- into the molecular view and back: the picture closes in on the part, fades, and opens on the proteins
let busy = false;
const wait = (ms) => new Promise((r) => setTimeout(r, REDUCED ? 0 : ms)), hold = (on) => { for (const id of ["dive", "back", "mol"]) $(id).disabled = on; $("labels").classList.toggle("off", on); controls.enabled = !on; };
const AO_CELL = { radius: 0.32, scale: 1.15 }, AO_MOL = { radius: 5.5, scale: 1.3 };
async function enterMol(k) {
  if (busy || flight || mode !== "inside" || !k) return; if (!warmed.has(k)) return later(k, () => enterMol(k)); busy = true; hold(true);
  const at = anchorOf(chosen ?? { track: place === "soma" ? "microtubules" : place === "dendrites" ? "de_microtubules" : "ax_microtubules", membrane: "pl_thread" }[k]).clone().applyMatrix4(root.matrixWorld), a = camera.position.clone().sub(controls.target);
  flight = { focus: true, t0: performance.now(), ms: 700, ta: controls.target.clone(), tb: at, da: a.length(), db: a.length() * 0.2, a: a.clone().normalize(), b: a.normalize() }; $("fade").classList.add("on"); await wait(620);
  flight = null; mode = "molecule"; kind = k; pass.scene = ao.scene = mol.scene; ao.updateGtaoMaterial(AO_MOL); mol.show(k); mol.kinds[k].p = sick ? 1 : 0; aim(); limits(); close = false; buildLabels(); select(null);
  const v = views.molecule, d = v.p.clone().sub(v.t); controls.target.copy(v.t); camera.position.copy(v.t).addScaledVector(d, 1.35); camera.near = 2; camera.updateProjectionMatrix();
  flight = { focus: true, t0: performance.now(), ms: REDUCED ? 1 : 1500, ta: v.t.clone(), tb: v.t.clone(), da: d.length() * 1.35, db: d.length(), a: d.clone().normalize(), b: d.normalize() };
  $("fade").classList.remove("on"); await wait(520); hold(false); busy = false;
}
async function leaveMol() {
  if (busy || mode !== "molecule") return; busy = true; hold(true); flight = null; $("fade").classList.add("on"); await wait(480);
  mode = "inside"; pass.scene = ao.scene = scene; ao.updateGtaoMaterial(AO_CELL); aim(); limits(); close = false; buildLabels(); select(null);
  const v = views.inside; controls.target.copy(v.t); camera.position.copy(v.p); controls.update(); $("fade").classList.remove("on"); await wait(420); hold(false); busy = false;
  if (!sick && place === "plaque") go("outside"); else step();
}
// ---------- the path at the top: where one is, and a way back up
const ORDER = ["brain", "outside", "inside", "molecule"]; let wanted = null;
function step() { if (!wanted || ORDER.indexOf(wanted) >= ORDER.indexOf(mode)) { wanted = null; return; } mode === "molecule" ? leaveMol() : go(ORDER[ORDER.indexOf(mode) - 1]); }
function showPath() {
  const names = ["Brain", "Hippocampus", PLACES[place].short, "Molecules"], n = ORDER.indexOf(mode);
  $("path").replaceChildren(...names.slice(0, n + 1).flatMap((t, i) => { const b = document.createElement("button"); b.type = "button"; b.textContent = t; if (i === n) b.setAttribute("aria-current", "true"); else b.addEventListener("click", () => { wanted = ORDER[i]; step(); }); const sep = document.createElement("span"); sep.textContent = "›"; return i ? [sep, b] : [b]; }));
  $("note").textContent = mode === "molecule" ? "Proteins from measured structures, at one scale." : mode === "inside" ? "An illustration. Small parts are drawn larger." : "An illustration.";
}
const NICE = [1, 2, 5]; let scaleKey = "";
function scaleBar() {
  const el = $("scale"), off = mode === "brain" || (flight && !flight.focus) || busy || close; /* close to a small part the drawing is larger than life */ if (off) { if (!el.hidden) { el.hidden = true; scaleKey = ""; } return; }
  const per = ((2 * camera.position.distanceTo(controls.target) * Math.tan((camera.fov * Math.PI) / 360)) / innerHeight) * (mode === "molecule" ? 1 : 4500); // nanometres in one pixel; one unit of the cells is 4.5 micrometres
  const e = 10 ** Math.floor(Math.log10(per * 120)), nm = NICE.findLast((x) => x * e <= per * 120) * e, key = `${nm}|${Math.round(nm / per)}`; if (key === scaleKey) return; scaleKey = key;
  el.hidden = false; el.firstElementChild.style.width = `${Math.round(nm / per)}px`; el.lastElementChild.textContent = nm >= 1e6 ? `${nm / 1e6} mm` : nm >= 1000 ? `${nm / 1000} µm` : `${nm} nm`;
}
$("dive").addEventListener("click", () => mode === "molecule" ? leaveMol() : mode === "brain" ? go("outside") : mode === "outside" ? go("inside", chosen ?? START) : chosen ? choose(null) : go("outside"));
$("mol").addEventListener("click", () => enterMol(MOLOF[place]));
$("credits").addEventListener("click", () => $("about").showModal());
$("about").addEventListener("click", (e) => { if (e.target === $("about")) $("about").close(); });
$("back").addEventListener("click", () => go("brain"));
canvas.addEventListener("wheel", (e) => { // scrolling on past the limit goes in, or back out
  const d = camera.position.distanceTo(controls.target), v = views[mode], inw = e.deltaY < 0 && d < v.min * 1.08, out = e.deltaY > 0 && d > v.max * 0.96;
  if (mode === "brain" && inw) go("outside"); else if (mode === "outside" && inw) go("inside", PLACES[chosen] ? chosen : START); else if (mode === "outside" && out) go("brain"); else if (mode === "inside" && out) go("outside"); else if (mode === "molecule" && out) leaveMol();
}, { passive: true });

// ---------- labels and captions
const q = (f, o) => curve.getPointAt(f).add(V(...o)), stemUp = stem.at(-1);
const top = meta.bulbs.map((p) => V(...p)).sort((a, b) => a.y - b.y)[0], hipAt = V(0, 0, 0), ctxAt = V(0, 0, 0);
const ANCH = { dendrites: stemUp, soma: V(1.15, -1.1, 1.5), axon: curve.getPointAt((first + 2 * (len + gap) - gap / 2) / L), myelin: q((first + 3 * (len + gap) + len / 2) / L, [0, 0.62, 0]), terminals: top, synapse: contacts[0].clone().add(AT), other: AT.clone().add(V(0.6, 1.2, 1.6)), plaque: plC.clone().add(V(0, plR * 0.8, 0)), neighbours: around.userData.at, hippocampus: hipAt, cortex: ctxAt, pl_axon: beside.axonAt, pl_glia: beside.spots[0], tangle: V(-0.12, -1.22, 0.45), de_tangle: dendriteIn.path.getPointAt(0.6), te_synapse: synC.clone().addScaledVector(synDir, 0.08), pl_thread: plaqueIn.tips[0], ...inside.anchors };
const S = (f, k) => f.c.clone().addScaledVector(curve.getTangentAt(f.s / L), k), up = (f) => f.n.clone().cross(curve.getTangentAt(f.s / L)).normalize();
Object.assign(ANCH, { de_microtubules: denC.clone().addScaledVector(denT, -0.45), de_mitochondria: dendriteIn.spots[1], te_vesicles: terminalIn.open[0], te_mitochondria: terminalIn.spots[0] });
const AXON = { axon: [nodeAt, 0], myelin: [sleeveAt, 2] }, AXA = {};
for (const [id, [f, m]] of Object.entries(AXON)) AXA[id] = { ax_tangle: S(f, 0.12), ax_microtubules: S(f, -0.12), ax_mitochondria: axonIn.spots[m + 1], ax_myelin: S(f, -0.75).addScaledVector(up(f), 0.48), ax_node: S(f, 0.02).addScaledVector(up(f), -0.27) };
const anchorOf = (id) => mode === "molecule" ? mol.kinds[kind].anchors[id] : AXA[place]?.[id] ?? ANCH[id];
const OFF = { mt_tubulin: [-150, 120], mt_tau: [-170, -110], mt_kinesin: [190, 10], mt_cargo: [150, -110], mt_phf: [130, 100], mm_membrane: [-20, 130], mm_app: [-150, -60], mm_bace: [-190, 60], mm_gamma: [200, -40], mm_abeta: [130, -80], mm_fibril: [60, -110], tau: [-190, -50], motors: [170, -150], cortex: [-120, -130], pl_axon: [-210, 40], pl_glia: [190, -60], synapse: [150, 60], other: [90, -120], neighbours: [120, -44], plaque: [-60, -84], hippocampus: [-120, 210], tangle: [-150, 190], ax_tangle: [230, -150], de_tangle: [230, 90], te_synapse: [90, 170], pl_thread: [150, 70], ax_microtubules: [60, -190], ax_mitochondria: [110, 190], ax_myelin: [-90, -130], ax_node: [-90, 190], de_microtubules: [-190, 60], de_mitochondria: [190, -60], te_vesicles: [-260, 40], te_mitochondria: [-230, -150], dendrites: [66, -94], soma: [190, 110], axon: [-10, 92], myelin: [0, -80], terminals: [-40, -74], nucleus: [-8, 92], nucleolus: [70, 175], er: [-190, 70], golgi: [10, 112], mitochondria: [150, -70], lysosomes: [60, 150], microtubules: [70, -110] };
const OFFT = { mt_tubulin: [-90, 60], mt_tau: [-80, -70], mt_kinesin: [70, 110], mt_cargo: [40, -130], mt_phf: [-70, 70], mm_membrane: [-20, 90], mm_app: [-70, -90], mm_bace: [-60, 110], mm_gamma: [80, 110], mm_abeta: [90, -60], mm_fibril: [40, -90], tau: [-90, -60], motors: [80, -110], cortex: [-60, -110], pl_axon: [-90, -80], pl_glia: [60, 110], synapse: [92, 40], other: [-40, 70], neighbours: [30, 56], plaque: [70, 30], hippocampus: [40, 130], tangle: [30, -112], ax_tangle: [100, -40], de_tangle: [90, 60], te_synapse: [60, -90], pl_thread: [40, -90], ax_microtubules: [-120, -60], ax_mitochondria: [110, 90], ax_myelin: [70, -120], ax_node: [-120, 70], de_microtubules: [-60, 130], de_mitochondria: [60, -130], te_vesicles: [-60, 170], te_mitochondria: [40, -170], dendrites: [24, -138], soma: [100, 104], axon: [-84, 20], myelin: [64, -10], terminals: [-62, -50], nucleus: [-60, 90], nucleolus: [30, 120], er: [-20, -150], golgi: [-70, 90], mitochondria: [50, 70], lysosomes: [-30, -110], microtubules: [80, 90] };
const box = $("labels"), svgNS = "http://www.w3.org/2000/svg"; let items = [], chosen = null;
const intro = () => mode === "molecule" ? MOL[kind][+sick] : mode === "brain" ? brainWords() : INTRO[mode]?.[+sick] ?? [PLACES[place].title, MOLOF[place] ? "Choose a part to see it up close, or go on to the molecules." : "Choose a part to see it up close.", place === "plaque" ? NIA : null];
function buildLabels() {
  const svg = document.createElementNS(svgNS, "svg"); svg.setAttribute("aria-hidden", "true"); box.replaceChildren(svg);
  showPath(); items = Object.entries(PARTS).filter(([id, p]) => (sick ? !p.well : !p.sick) && p.view === (mode === "molecule" ? `mol_${kind}` : mode !== "inside" ? mode : PLACES[place].parts) && !(mode === "inside" && PLACES[place].hide?.includes(id))).map(([id, p]) => {
    const b = document.createElement("button"); b.type = "button"; b.textContent = p.name; b.dataset.id = id; b.setAttribute("aria-pressed", "false"); b.addEventListener("click", () => choose(chosen === id ? null : id));
    const line = document.createElementNS(svgNS, "line"), dot = document.createElementNS(svgNS, "circle"); dot.setAttribute("r", "2.5"); svg.append(line, dot); box.append(b);
    return { id, b, line, dot, w: b.offsetWidth, h: b.offsetHeight };
  });
}
const tmp = V(0, 0, 0);
function placeLabels() {
  if (mode === "brain") { hipAt.copy(root.worldToLocal(brain.group.localToWorld(tmp.copy(brain.hip)))); ctxAt.copy(root.worldToLocal(brain.group.localToWorld(tmp.copy(brain.cortex)))); }
  const MW = mode === "molecule" ? mol.kinds[kind].group.matrixWorld : root.matrixWorld;
  const W = innerWidth, H = innerHeight, roof = (tall ? ($("scale").hidden ? $("path") : $("scale")).getBoundingClientRect().bottom - 6 : $("state").getBoundingClientRect().bottom) + 16, k = Math.min(1, Math.min(W, H * 1.6) / 1150), cap = $("name").getBoundingClientRect(), floor = tall ? Math.min(H - 300, cap.top - 22) : H - (W <= 1180 ? 112 : 70);
  const graphOn = !$("graph").hidden, crowded = graphOn && floor - roof < 160, placed = items.map((it) => {
    tmp.copy(anchorOf(it.id)).applyMatrix4(MW).project(camera); const x = (tmp.x * 0.5 + 0.5) * W, y = (0.5 - tmp.y * 0.5) * H, o = (tall ? OFFT : OFF)[it.id], f = tall ? 1 : Math.max(0.6, k);
    let cx = x + o[0] * f, cy = y + o[1] * f; cx = Math.min(W - it.w / 2 - 8, Math.max(it.w / 2 + 8, cx)); cy = Math.min(floor, Math.max(roof, cy));
    if (!tall && cy > cap.top - 24 && cx + it.w / 2 > cap.left - 12) cx = cap.left - 12 - it.w / 2; // stay clear of the text
    const show = !(close && it.id === chosen) && !(crowded && it.id !== chosen) && x > 0 && x < W && y > 0 && y < (tall ? (graphOn ? cap.top : H - 250) : H); // name only what is in the picture
    for (const el of [it.b, it.line, it.dot]) el.style.visibility = show ? "" : "hidden";
    return { it, x, y, cx, cy, show };
  }).filter((p) => p.show);
  for (let r = 0; r < 6; r++) for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) { // keep the names apart
    const a = placed[i], b = placed[j], ox = (a.it.w + b.it.w) / 2 + 10 - Math.abs(a.cx - b.cx), oy = 30 - Math.abs(a.cy - b.cy);
    if (ox > 0 && oy > 0) { const s = a.cy <= b.cy ? 1 : -1; a.cy = Math.max(roof, a.cy - (s * oy) / 2); b.cy = Math.min(floor, Math.max(roof, b.cy + (s * oy) / 2)); }
  }
  for (const { it, x, y, cx, cy } of placed) {
    it.b.style.transform = `translate(${(cx - it.w / 2).toFixed(1)}px, ${(cy - it.h / 2).toFixed(1)}px)`;
    const dx = x - cx, dy = y - cy, t = Math.min(1, 1 / Math.max(Math.abs(dx) / (it.w / 2 + 3), Math.abs(dy) / 13, 1e-3));
    it.line.setAttribute("x1", cx + dx * t); it.line.setAttribute("y1", cy + dy * t); it.line.setAttribute("x2", x); it.line.setAttribute("y2", y); it.dot.setAttribute("cx", x); it.dot.setAttribute("cy", y);
  }
}
const SEL = { dendrites: 1, soma: 2, axon: 3, myelin: 4, terminals: 5 };
const glowing = new Map();
function select(id) {
  chosen = id; const p = id && PARTS[id], [text, src] = p ? words(p, sick) : intro().slice(1);
  $("name").textContent = p ? p.name : intro()[0]; $("text").textContent = text; $("graph").hidden = !(id === "neighbours" && sick); $("stages").hidden = !(mode === "brain" && sick);
  $("mol").hidden = mode !== "inside" || !MOLOF[place]; $("mol").textContent = place === "plaque" ? "See where it comes from" : "See the molecules";
  $("dive").textContent = mode === "molecule" ? (place === "plaque" ? "Back to the plaque" : "Back to the cell") : mode === "brain" ? "Go into the brain" : mode === "inside" ? (id ? "Step back" : place === "plaque" ? "Back" : "Back outside") : id ? PLACES[id]?.go ?? "" : "Go inside a neuron"; $("dive").hidden = mode === "outside" && !!id && !PLACES[id]; $("back").hidden = mode !== "outside";
  $("src").href = src?.url ?? "https://geneontology.org/"; $("src").textContent = `Source: ${src?.name ?? "Gene Ontology"}`;
  sayWait(); for (const it of items) it.b.setAttribute("aria-pressed", String(it.id === id));
  U.uSel.value = SEL[id] ?? 0; brain.U.uGlow.value = id === "hippocampus" ? 1 : 0;
  for (const [m, e] of glowing) { m.emissive.copy(e.c); m.emissiveIntensity = e.i; } glowing.clear();
  const lit = id === "other" ? body2 : id === "plaque" ? plaques.group : id === "neighbours" ? around : null; if (lit) lit.traverse((o) => { if (o.isMesh && !glowing.has(o.material)) { const m = o.material; glowing.set(m, { c: m.emissive.clone(), i: m.emissiveIntensity }); m.emissive.copy(m.color); m.emissiveIntensity = lit === around ? 0.1 : 0.35; } });
  if (p && mode === "molecule") mol.kinds[kind].group.traverse((o) => { if (o.isMesh && o.userData.part === id && !glowing.has(o.material)) { const m = o.material; if (!m.emissive) return; glowing.set(m, { c: m.emissive.clone(), i: m.emissiveIntensity }); m.emissive.copy(m.color); m.emissiveIntensity = 0.3; } });
  if (p && mode === "inside") for (const g of [PLACES[place].in.group, beside.group]) g.traverse((o) => { if (o.isMesh && o.userData.part === id && !glowing.has(o.material)) { const m = o.material; glowing.set(m, { c: m.emissive.clone(), i: m.emissiveIntensity }); m.emissive.copy(m.color); m.emissiveIntensity = m.vertexColors ? 0.12 : 0.62; } });
}
// ---------- healthy or Alzheimer's disease
let from = 1, since = -1e9, ad = -1;
function setState(on) {
  if (on === sick) return; sick = on; from = U.uAD.value; since = performance.now();
  for (const b of $("state").children) b.setAttribute("aria-pressed", String((b.dataset.ad === "1") === on));
  if (!on && mode === "inside" && place === "plaque") { buildLabels(); return go("outside"); }
  const keep = chosen && !(PARTS[chosen].sick && !on) && !(PARTS[chosen].well && on) ? chosen : null; buildLabels(); if (chosen && !keep && close) choose(null); else select(keep);
}
$("state").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setState(b.dataset.ad === "1"); });
function applyState(now) {
  const k = REDUCED ? 1 : THREE.MathUtils.smoothstep((now - since) / 2400, 0, 1), v = from + ((sick ? 1 : 0) - from) * k; if (v === ad) return;
  ad = v; U.uAD.value = v; plaques.grow(v); beside.grow(v); somaT.userData.grow(v); for (const o of [somaT.children[0], axonT, dendT]) o.visible = v > 0.02;
}
applyState(performance.now());
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(); let down = null;
canvas.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY }; idle = performance.now(); });
canvas.addEventListener("pointerup", (e) => {
  idle = performance.now(); if (!down || (flight && !flight.focus) || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
  mouse.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2); ray.setFromCamera(mouse, camera);
  if (mode === "molecule") { const h = ray.intersectObject(mol.kinds[kind].group, true).find((x) => x.object.userData.part && x.object.visible); return select(h && h.object.userData.part !== chosen ? h.object.userData.part : null); }
  if (mode === "brain") { tmp.copy(brain.hip); brain.group.localToWorld(tmp).project(camera); return select(Math.hypot((tmp.x - mouse.x) * camera.aspect, tmp.y - mouse.y) < 0.16 ? "hippocampus" : null); }
  if (mode === "inside") { const h = ray.intersectObjects(place === "plaque" ? [PLACES[place].in.group, beside.group] : [PLACES[place].in.group], true).find((x) => x.object.userData.part && x.object.visible); return choose(h ? h.object.userData.part : null); }
  const h = ray.intersectObjects([body, body2, ...sleeves.children, ...plaques.all.filter((q) => q.visible).flatMap((q) => q.children), ...around.children], false).find((x) => x.instanceId === undefined || !sick || x.object.geometry.attributes.aLost.getX(x.instanceId) > 0.72); if (!h) return select(null);
  if (h.object.userData.part === "neighbours") return select("neighbours");
  if (h.object === body2) return select("other"); if (h.object.userData.part === "plaque") return select("plaque");
  if (h.object !== body) return select("myelin");
  const p = root.worldToLocal(h.point.clone()), f = ph[h.face.a]; select(p.length() < 2.45 ? "soma" : f <= 0 ? "dendrites" : f > 27.6 ? "terminals" : "axon");
});
addEventListener("keydown", (e) => { if (e.key === "Escape") choose(null); });

// ---------- frame loop; resolution drops by itself on slow machines
let flow = 0, idle = -1e9, last = performance.now(), acc = 0, n = 0, frames = 0;
addEventListener("resize", () => { if (busy) return; flight = null; close = false; controls.enabled = true; $("dive").disabled = $("back").disabled = false; U.uCut.value = mode === "inside" || mode === "molecule" ? 1 : 0; $("labels").classList.remove("off"); layout(true); buildLabels(); choose(chosen); });
layout(false); limits(); buildLabels(); select(null);
function frame(now) {
  if (hook) { hook(); hook = null; acc = n = 0; }
  const dt = now - last; last = now; U.uTime.value = now / 1000; applyState(now); moveStage(Math.min(dt, 100)); flow += (Math.min(dt, 100) / 1000) * (1 - 0.94 * ad); // in the disease, transport nearly stops
  fly(now);
  if (mode === "molecule") {
    mol.update(kind, dt / 1000, sick, REDUCED, now / 1000); if (!flight) controls.update(); ao.enabled = tier === 0; bloom.strength = 0.16;
    if (!busy) placeLabels(); scaleBar(); composer.render();
    if (dt < 1000 && document.visibilityState === "visible") { acc += dt; n++; }
    if (acc > 900) { if (n >= 2 && acc / n > 34 && tier < 3) { tier++; const p = camera.position.clone(), t = controls.target.clone(); layout(false); camera.position.copy(p); controls.target.copy(t); } acc = n = 0; }
    return requestAnimationFrame(frame);
  }
  if (!flight) { const spin = !REDUCED && mode === "outside" && !chosen && now - idle > 2500; if (spin) { const s = Math.sin(now * 0.00016) * 0.00042 * Math.min(dt, 50) / 16; camera.position.sub(controls.target).applyAxisAngle(V(0, 1, 0), s).add(controls.target); } controls.update(); }
  const cut = U.uCut.value; lining.visible = cut > 0.001; ao.enabled = cut > 0.5 && tier === 0 && place === "soma"; sleeves.visible = true;
  const u = place === "soma" ? 1 : 0.55; lamp.intensity = 9 * cut * u * u; lamp.position.copy(PLACES[place].c).applyMatrix4(root.matrixWorld).add(tmp.set(-1.2 * u, 1.8 * u, 3.6 * u)); key.intensity = 2.5 - 0.9 * cut; bloom.strength = 0.34 - 0.2 * cut;
  U.uPulse.value = REDUCED || mode === "inside" ? -100 : -15 + ((now * 0.0105) % 92);
  const here = PLACES[place].in; for (const g of contents) g.visible = cut > 0.001 && g === here.group; if (cut > 0.001) here.update(flow, REDUCED);
  depth(); if (!flight || flight.focus) placeLabels();
  scaleBar(); composer.render();
  if (dt < 1000 && document.visibilityState === "visible") { acc += dt; n++; }
  if (acc > 900) { if (n >= 2 && acc / n > 34 && tier < 3) { tier++; const p = camera.position.clone(), t = controls.target.clone(); layout(false); camera.position.copy(p); controls.target.copy(t); } acc = n = 0; }
  if (++frames === 3) window.__ready = true;
  requestAnimationFrame(frame);
}
// ---------- make every view ready behind the brain: compile its materials without blocking, then draw it once, just before a normal frame
const JOBS = {
  outside: { objects: () => [body, body2, around, sleeves, plaques.group, beside.group, veil, scene.userData.specks] }, soma: { objects: () => [lining, inside.group, ...(tier === 0 ? [shade()] : [])] }, track: { mol: true }, plaque: { objects: () => [plaqueIn.group] }, membrane: { mol: true },
  axon: { objects: () => [axonIn.group] }, dendrites: { objects: () => [dendriteIn.group] }, terminals: { objects: () => [terminalIn.group] } };
/** The soft shade has materials of its own, and one of them draws every kind of object. */
function shade() {
  const g = new THREE.Group(), q = new THREE.PlaneGeometry(1, 1), one = (c) => { const m = new THREE.InstancedMesh(q, ao.normalMaterial, 1); if (c) m.setColorAt(0, new THREE.Color()); return m; };
  for (const m of [ao.normalMaterial, ao.gtaoMaterial, ao.pdMaterial, ao.copyMaterial, ao.blendMaterial, ao.depthRenderMaterial]) if (m) g.add(new THREE.Mesh(q, m)); g.add(one(false), one(true)); return g;
}
function drawOnce(key) {
  const keep = { p: camera.position.clone(), q: camera.quaternion.clone(), near: camera.near, place, kind, cut: U.uCut.value, haze: HAZE.uIn.value, pass: pass.scene, ao: ao.enabled, root: root.visible, brain: brain.group.visible };
  const from = (v) => { camera.position.copy(v.p); camera.lookAt(v.t); camera.updateMatrixWorld(); };
  brain.group.visible = false; root.visible = true; HAZE.uIn.value = 1; ao.enabled = false;
  if (JOBS[key].mol) { kind = key; pass.scene = ao.scene = mol.scene; mol.show(key); aim(); mol.update(key, 0.016, true, true, 0); camera.near = 2; camera.updateProjectionMatrix(); from(views.molecule); }
  else if (key === "outside") { for (const g of contents) g.visible = false; lining.visible = false; from(views.outside); }
  else { setPlace(key); aim(); U.uCut.value = 1; lining.visible = true; for (const g of contents) g.visible = g === PLACES[key].in.group; PLACES[key].in.update(0, true); ao.enabled = key === "soma" && tier === 0; from(views.inside); }
  composer.render();
  pass.scene = ao.scene = keep.pass; kind = keep.kind; mol.show(kind); setPlace(keep.place); aim(); U.uCut.value = keep.cut; HAZE.uIn.value = keep.haze; ao.enabled = keep.ao; root.visible = keep.root; brain.group.visible = keep.brain;
  camera.position.copy(keep.p); camera.quaternion.copy(keep.q); camera.near = keep.near; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
}
async function prepare() {
  const queue = Object.keys(JOBS);
  while (queue.length) {
    const key = queue.splice(Math.max(0, queue.indexOf(waiting?.key)), 1)[0], job = JOBS[key];
    renderer.setRenderTarget(composer.renderTarget1); const made = (job.mol ? mol.scene.children.filter((o) => !Object.values(mol.kinds).some((k) => k.group === o && k !== mol.kinds[key])) : job.objects()).map((o) => renderer.compileAsync(o, camera, job.mol ? mol.scene : scene)); renderer.setRenderTarget(null);
    await Promise.all(made); while (renderer.info.programs.some((q) => !q.isReady())) await breathe(); /* every variant, not only the last one */ await new Promise((r) => { hook = () => { drawOnce(key); r(); }; });
    warmed.add(key); if (waiting?.key === key) { const w = waiting; waiting = null; select(chosen); if (w.mode === mode && w.chosen === chosen) w.fn(); }
  }
  window.__warm = true;
}
window.__app = { renderer, mol, enterMol, leaveMol, get kind() { return kind; }, get busy() { return busy; }, choose, setState, applyState, brain, plaques, body2, get ad() { return ad; }, PLACES, get place() { return place; }, composer, ao, bloom, scene, inside, body, lining, sleeves, go, select, camera, controls, U, renderer, views, get mode() { return mode; }, get flying() { return !!flight; }, get tier() { return tier; } };
live = true; last = performance.now(); requestAnimationFrame(frame); prepare(); if (asked) go("outside"); // from here on the page answers to everything
