// The whole human brain, seen first: BodyParts3D, (c) The Database Center for Life Science, CC BY 4.0.
import * as THREE from "three";
import { S } from "./shared.js";

const VERT = `attribute float aPhase, aOnset; uniform float uAD, uStage; uniform vec3 uHip; varying vec3 vN, vW; varying float vO, vD, vT;
  void main(){ vec3 q = position; vD = distance(vec3(q.xy, abs(q.z)), uHip); vO = aPhase; vT = aOnset;
    float late = uAD*smoothstep(2., 6., uStage); q -= normal*late*.004*aPhase; q *= 1. - .055*late; // brain tissue shrinks, most in the last stages
    vec4 v = modelViewMatrix*vec4(q,1.); vN = normalMatrix*normal; vW = v.xyz; gl_Position = projectionMatrix*v; }`;
export function buildBrain(mesh, meta) {
  const g = new THREE.Group(), hip = new THREE.Vector3(...meta.hippocampus), U = { ...S, uHip: { value: hip }, uFade: { value: 1 }, uGlow: { value: 0 }, uStage: { value: 2 } };
  const mat = (frag, o) => new THREE.ShaderMaterial({ transparent: true, uniforms: U, vertexShader: VERT, fragmentShader: `uniform float uAD,uFade,uGlow,uTime,uStage; varying vec3 vN,vW; varying float vO,vD,vT; void main(){
    float late = uAD*smoothstep(2., 6., uStage), tau = uAD*smoothstep(vT, vT + .3, uStage)*(.6 + .4*clamp((uStage - vT)/2.5, 0., 1.)); /* tau here, stronger the longer it is there */ ${frag} }`, ...o });
  const part = (a, b, m, order) => { const q = mesh.clone(); q.setDrawRange(a, b); const o = new THREE.Mesh(q, m); o.renderOrder = order; o.frustumCulled = false; o.userData.noAO = true; g.add(o); return o; };
  const n = meta.surface * 3, h = meta.inner * 3, all = meta.triangles * 3;
  // dark tissue first, then the hippocampus, then the lit surface over both: so the hippocampus shines through
  part(n + h, all - n - h, mat("float f = abs(dot(normalize(vN), normalize(vW))); gl_FragColor = vec4(vec3(1.,.25,.05)*tau*(.05 + .34*f*f)*mix(2.6, 1., smoothstep(1., 2.6, uStage))*mix(1., .4, smoothstep(4., 5.4, uStage))*uFade, 1.);", { blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }), -8); // deep regions reached by tau
  part(n, h, mat("float f = abs(dot(normalize(vN), normalize(vW))); vec3 c = mix(vec3(.10,.42,.46), vec3(1.,.25,.05), min(1., tau*1.5)); gl_FragColor = vec4(c*(.10 + .62*f*f)*(1. + uGlow*(1.2+.5*sin(uTime*3.)))*uFade, 1.);", { blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }), -8);
  part(0, n, mat("gl_FragColor = vec4(.012,.010,.013, .86*uFade);", {}), -9); // dark tissue under the light
  part(0, n, mat(`vec3 N = normalize(vN), E = -normalize(vW); float nv = clamp(dot(N,E),0.,1.), f = 1. - nv; float l = max(0., dot(N, normalize(vec3(-.5,.8,.45)))), bk = max(0., dot(N, normalize(vec3(.8,.1,-.35))));
    float open = mix(vO, vO*vO, late); vec3 c = mix(vec3(1.05,.56,.50), vec3(.74,.55,.47), late);
    vec3 k = c*(.09 + .92*l*l + .16*l)*(.10 + .90*open) + vec3(.38,.60,.72)*(.20*pow(f,2.6) + .20*bk*bk)*(.3 + .7*open);
    float s = pow(max(0., dot(N, normalize(E + vec3(-.5,.8,.45)))), 38.); k += vec3(1.,.92,.85)*s*.16*open;
    k *= 1. - .45*smoothstep(.42,.1,vD); k = mix(k, vec3(1.,.33,.09)*(.07 + 1.25*l*l + .32*l + .34*pow(f,1.5))*(.12 + .88*open), tau*.80);
    gl_FragColor = vec4(k*uFade, 1.);`, { blending: THREE.AdditiveBlending, depthWrite: false, depthFunc: THREE.LessEqualDepth }), -7);
  const P = mesh.attributes.position, cortex = new THREE.Vector3(), q = new THREE.Vector3(), at = new THREE.Vector3(-0.35, 0.5, 0.55); let best = 9;
  for (let i = 0; i < P.count; i += 3) { q.fromBufferAttribute(P, i); const d = q.distanceTo(at) - 0.3 * mesh.attributes.aPhase.getX(i); if (d < best) { best = d; cortex.copy(q); } }
  return { group: g, U, hip, cortex };
}
