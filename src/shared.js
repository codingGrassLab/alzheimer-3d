// Values every material can read. uAD goes from 0 (healthy) to 1 (Alzheimer's disease).
import * as THREE from "three";
export const S = { uAD: { value: 1 }, uTime: { value: 0 } };

const frac = (x) => x - Math.floor(x);
/** What is left of tube `id` at disease level ad, as [start, end] along its length: some tubes go altogether, the others get shorter. */
export const tubeLeft = (id, ad) => { const loss = ad * (frac(id * 0.6180339 + 0.37) < 0.4 ? 1 : 0.15 + 0.45 * frac(id * 0.754877 + 0.11)); return [loss * 0.25, 1 - loss * 0.75]; };
/** A tube material for that: fewer tubes and shorter ones as uAD rises, never loose pieces. Needs a per-tube attribute aId. */
export function thinning(mat) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, S);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aId; varying vec2 vL;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvL = vec2(uv.x, fract(aId*.6180339 + .37) < .4 ? 1. : .15 + .45*fract(aId*.754877 + .11));");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uAD; varying vec2 vL;")
      .replace("#include <clipping_planes_fragment>", "{ float loss = uAD*vL.y; if (vL.x < loss*.25 || vL.x > 1. - loss*.75) discard; }");
  };
  mat.defines = { ...mat.defines, USE_UV: "" }; mat.customProgramCacheKey = () => "thin";
  return mat;
}
/** Small things that sit on the tubes and leave them as uAD rises: each drifts to its own point aTo and shrinks away there. */
export function leaving(mat) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, S);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 aTo; attribute float aSeed; uniform float uAD;")
      .replace("#include <project_vertex>", `vec4 mvPosition = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
          { float k = smoothstep(aSeed*.45, aSeed*.45 + .5, uAD); vec3 home = instanceMatrix[3].xyz, way = aTo - home;
            mvPosition.xyz = mix(home, aTo, k*k) + way.yzx*.16*sin(k*3.14159) + (mvPosition.xyz - home)*(1. - smoothstep(.72, 1., k)); }
        #endif
        mvPosition = modelViewMatrix * mvPosition; gl_Position = projectionMatrix * mvPosition;`);
  };
  mat.customProgramCacheKey = () => "leave"; return mat;
}
/** A material that grows along uv.x as uAD rises. */
export function growing(mat, soft = 0) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, S);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying float vG;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvG = uv.x;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uAD; varying float vG;").replace("#include <clipping_planes_fragment>", "if (abs(vG - .5)*2. > uAD*1.02 || uAD < .01) discard;");
  };
  mat.defines = { ...mat.defines, USE_UV: "" }; mat.customProgramCacheKey = () => "grow";
  return mat;
}
export const withId = (g, id) => { g.setAttribute("aId", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(id), 1)); return g; };
