// Ink materials and the painting post pass (adapted from scenewright Demo 12 for Khu Di Tích Tu Viện Chơn Như).
//
// The scene pass writes ink data into a half-float render target:
//   R = black ink density (0 paper, 1 black), faded by distance fog and mist
//   G = outline strength
//   B = red ink density (cinnabar sun, lotus/blossom accents)
//   A = part id (k/32)
// The post pass renders hand wobble, wet edges, bleeding, world-anchored brush outlines, paper grain, black ink & cinnabar.

import * as THREE from 'three';

export const OBJ_N = 512;
const objData = new Float32Array(OBJ_N * 4);
export const objTex = new THREE.DataTexture(objData, OBJ_N, 1, THREE.RGBAFormat, THREE.FloatType);
objTex.minFilter = objTex.magFilter = THREE.NearestFilter;
objTex.needsUpdate = true;
export function setObj(id, p, y0, y1, order) {
  objData[id * 4] = p;
  objData[id * 4 + 1] = y0;
  objData[id * 4 + 2] = y1;
  objData[id * 4 + 3] = order;
}
export function flushObj() { objTex.needsUpdate = true; }

export const shared = {
  uCam: { value: new THREE.Vector3() },
  uTime: { value: 0 },
  uWind: { value: 0 },
  uWindDir: { value: new THREE.Vector2(0.86, 0.5) },
  uDrift: { value: new THREE.Vector2() },
  uClipY: { value: -1e4 },
  uObjTex: { value: objTex },
  uPxScale: { value: 540 },
  uCamFwd: { value: new THREE.Vector2(0, -1) },
  uMistOn: { value: 1 },
  uViewport: { value: new THREE.Vector2(1920, 1080) },
};

const NOISE = /* glsl */ `
float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise3(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float vnoise2(vec2 x) {
  vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1,0)), f.x), mix(hash2(i + vec2(0,1)), hash2(i + vec2(1,1)), f.x), f.y);
}
float fbm2(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vnoise2(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s / 0.9375; }
float fbm3(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { s += a * vnoise3(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return s / 0.875; }
`;

const FOG = /* glsl */ `
uniform vec3 uCam; uniform vec2 uDrift; uniform float uMistOn;
float keepInk(vec3 w, float mistAmt) {
  mistAmt *= uMistOn;
  float dist = length(w - uCam);
  float fog = 1.0 - exp(-pow(max(dist - 8.0, 0.0) / 250.0, 1.4));
  vec2 dr = uDrift;
  float mist = (1.0 - smoothstep(0.0, 1.4, w.y)) * smoothstep(6.0, 18.0, dist) * (0.6 + 0.4 * fbm2((w.xz - dr) * 0.14));
  float belt = smoothstep(0.4, 1.0, w.y) * (1.0 - smoothstep(1.5, 2.3, w.y)) * smoothstep(14.0, 26.0, dist)
             * smoothstep(0.42, 0.68, fbm2((w.xz - dr) * 0.11 + vec2(w.y * 0.3, 2.0)));
  float belt2 = smoothstep(9.0, 16.0, w.y) * (1.0 - smoothstep(24.0, 36.0, w.y)) * smoothstep(55.0, 95.0, dist)
              * smoothstep(0.38, 0.62, fbm2((w.xz - dr * 2.0) * 0.018 + vec2(w.y * 0.04, 5.0)));
  float belt3 = smoothstep(1.0, 5.0, w.y) * (1.0 - smoothstep(16.0, 28.0, w.y)) * smoothstep(85.0, 145.0, dist)
              * smoothstep(0.35, 0.6, fbm2((w.xz - dr * 2.0) * 0.012 + vec2(3.0, w.y * 0.05)));
  mist = max(mist, max(max(belt * 0.82, belt2 * 0.9), belt3 * 0.9));
  return (1.0 - fog) * (1.0 - mist * mistAmt);
}
`;

const REVEAL = /* glsl */ `
uniform float uClipY;
float orderH(vec4 o, float y) { float h = clamp((y - o.y) / max(o.z - o.y, 0.01), 0.0, 1.0); return o.w < 0.0 ? 1.0 - h : h; }
vec3 revealMask(float p, float h, vec3 w) {
  if (p > 0.999) return vec3(1.0, 1.0, 0.0);
  float s = clamp(h * 0.7 + fbm3(w * 1.6) * 0.4 - 0.1, 0.0, 1.0);
  float q = p * 2.0;
  float line = smoothstep(s, s + 0.05, q);
  float wash = smoothstep(s, s + 0.2, q - 0.8);
  float head = line * (1.0 - smoothstep(0.0, 0.18, q - s)) * step(q, 1.98);
  return vec3(wash, line, head);
}
`;

const VS_COMMON = /* glsl */ `
attribute float aObj; attribute float aSway; attribute float aPhase;
uniform sampler2D uObjTex; uniform float uTime, uWind; uniform vec2 uWindDir;
vec4 objAt(float id) { return texture2D(uObjTex, vec2((id + 0.5) / 512.0, 0.5)); }
vec3 windOffset(float sway, float phase) {
  float g = 0.62 + 0.26 * sin(uTime * 1.4 + phase) + 0.12 * sin(uTime * 3.3 + phase * 1.7);
  g *= 0.75 + 0.4 * sin(uTime * 0.37 + phase * 0.05);
  return vec3(uWindDir.x, 0.0, uWindDir.y) * sway * uWind * g;
}
`;

const MESH_VS = /* glsl */ `
${VS_COMMON}
varying vec3 vW; varying vec3 vN; varying vec4 vObj; varying vec2 vUv;
void main() {
  vObj = objAt(aObj);
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  w.xyz += windOffset(aSway, aPhase);
  vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const MESH_FS = /* glsl */ `
uniform float uBase, uLine, uId, uDry, uAlong, uAcross, uType, uBlank, uUnder, uMist, uSide, uDissolve, uLost, uCun, uPost, uRidge;
uniform vec2 uYFade, uRange; uniform vec4 uPool;
varying vec3 vW; varying vec3 vN; varying vec4 vObj; varying vec2 vUv;
${NOISE}
${FOG}
${REVEAL}
float softPost(float x) { float s = x * 4.0; float f = fract(s); return (floor(s) + smoothstep(0.3, 0.7, f)) / 4.0; }
void main() {
  if (vW.y < uClipY) discard;
  vec3 rv = revealMask(vObj.x, orderH(vObj, vW.y), vW);
  if (rv.x + rv.y < 0.01) discard;
  vec3 N = normalize(vN);
  vec3 L = normalize(vec3(0.5, 0.7, 0.45));
  float lam = dot(N, L) * 0.5 + 0.5;
  float d = uBase * mix(uRange.x, uRange.y, pow(1.0 - lam, 1.2));
  vec3 D = uType < 0.5 ? vec3(0.0, -1.0, 0.0) + N * N.y : cross(N, vec3(0.0, 1.0, 0.0));
  if (length(D) < 0.15) D = cross(N, vec3(0.0, 0.0, 1.0));
  D = normalize(D);
  vec3 B = normalize(cross(N, D));
  float n;
  if (uType > 2.5) {
    vec2 lp = vW.xz - uPool.xy;
    float acr = abs(lp.x) > abs(lp.y) ? lp.y : lp.x;
    n = fbm2(vec2(max(abs(lp.x), abs(lp.y)) * uAlong, acr * uAcross));
  } else if (uType > 1.5) {
    vec3 an = abs(N); an /= an.x + an.y + an.z;
    n = an.x * fbm2(vec2(vW.z * uAcross, vW.y * uAlong)) + an.z * fbm2(vec2(vW.x * uAcross, vW.y * uAlong))
      + an.y * fbm2(vW.xz * uAcross * 0.5);
  } else {
    n = fbm2(vec2(dot(vW, D) * uAlong, dot(vW, B) * uAcross));
  }
  float dry = smoothstep(0.36, 0.64, n);
  d *= mix(1.0, dry, uDry * lam * lam);
  d += (n - 0.5) * 0.1 * uBase;
  d += uSide * smoothstep(0.6, 0.2, abs(N.y));
  d += uCun * smoothstep(0.55, 0.75, n) * (1.0 - 0.5 * lam);
  float under = smoothstep(-0.2, -0.7, N.y) * uUnder;
  d = mix(d, 0.86 + (n - 0.5) * 0.3, under);
  float bn = fbm2(vW.xz * 0.22 + 3.1);
  d *= mix(1.0, smoothstep(0.3, 0.62, bn), uBlank);
  if (uType < 2.5) d += uPool.w * (1.0 - smoothstep(uPool.z * 0.5, uPool.z, length(vW.xz - uPool.xy))) * smoothstep(6.0, 16.0, length(vW - uCam));
  d = clamp(d, 0.0, 1.0); d = mix(d, softPost(d), uPost);
  d *= smoothstep(uYFade.x, uYFade.y, vW.y);
  d *= 1.0 + uRidge * (smoothstep(uYFade.y * 0.6, uYFade.y * 1.1, vW.y) * 0.45 - 0.2);
  float dis = mix(1.0, smoothstep(0.3, 0.6, fbm3(vW * 0.2 + 4.0)), uDissolve);
  d *= dis;
  float line = uLine * dis * mix(1.0, smoothstep(0.28, 0.55, fbm3(vW * 0.35 + 9.0)), uLost)
             * (0.3 + 0.7 * smoothstep(0.08, 0.45, d));
  d = max(d * rv.x, rv.z * 0.3);
  line *= rv.y * (1.0 + rv.z);
  float k = keepInk(vW, uMist);
  gl_FragColor = vec4(d * k, line * k, 0.0, uId);
}`;

// Engraved stone stele face: dark stone wash with crisp pale-paper Vietnamese inscription & border
const STELE_FS = /* glsl */ `
uniform sampler2D map; uniform float uId, uLine, uMist;
varying vec3 vW; varying vec3 vN; varying vec4 vObj; varying vec2 vUv;
${NOISE}
${FOG}
${REVEAL}
void main() {
  if (vW.y < uClipY) discard;
  vec3 rv = revealMask(vObj.x, orderH(vObj, vW.y), vW);
  if (rv.x + rv.y < 0.01) discard;
  vec3 N = normalize(vN);
  vec3 L = normalize(vec3(0.5, 0.7, 0.45));
  float lam = dot(N, L) * 0.5 + 0.5;
  float d = texture2D(map, vUv).r;
  d *= mix(0.86, 1.12, 1.0 - lam);
  d = max(d * rv.x, rv.z * 0.25);
  float line = uLine * rv.y * (1.0 + rv.z);
  float k = keepInk(vW, uMist);
  gl_FragColor = vec4(clamp(d, 0.0, 1.0) * k, line * k, 0.0, uId);
}`;

const CARD_BLEND = {
  transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
};

const CARD_VS = /* glsl */ `
${VS_COMMON}
uniform float uSwayAmp;
varying vec3 vW; varying vec2 vUv; varying vec4 vObj;
void main() {
  vUv = uv; vObj = objAt(aObj);
  vec4 w = modelMatrix * vec4(position, 1.0);
  float ph = modelMatrix[3].x * 0.37 + modelMatrix[3].z * 0.23;
  w.xyz += windOffset(uSwayAmp * uv.y * uv.y, ph);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const CARD_FS = /* glsl */ `
uniform sampler2D map; uniform float uTone, uMist, uFadeB, uRed, uNearFade;
varying vec3 vW; varying vec2 vUv; varying vec4 vObj;
${NOISE}
${FOG}
${REVEAL}
void main() {
  if (vW.y < uClipY) discard;
  vec4 tx = texture2D(map, vUv);
  vec3 rv = revealMask(vObj.x, vObj.w < 0.0 ? 1.0 - vUv.y : vUv.y, vW);
  float a = tx.a * max(rv.x, rv.y * 0.35) * smoothstep(0.0, uFadeB + 1e-4, vUv.y);
  a *= mix(1.0, smoothstep(4.0, 8.0, length(vW - uCam)), uNearFade);
  if (a < 0.01) discard;
  float k = keepInk(vW, uMist);
  gl_FragColor = vec4(tx.r * uTone * k, 0.0, uRed * tx.g * k, a);
}`;

const LEAF_VS = /* glsl */ `
${VS_COMMON}
attribute float aTone;
uniform float uFlutter;
varying vec3 vW; varying vec2 vUv; varying float vTone; varying vec4 vObj;
void main() {
  vUv = uv; vTone = aTone; vObj = objAt(aObj);
  vec4 w = modelMatrix * vec4(position, 1.0);
  w.xyz += windOffset(aSway, aPhase);
  w.xyz += vec3(sin(uTime * 7.0 + aPhase * 3.0), cos(uTime * 5.3 + aPhase * 2.0), sin(uTime * 6.1 + aPhase)) * uFlutter * uWind * uv.y;
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const LEAF_FS = /* glsl */ `
uniform sampler2D map; uniform float uMist, uNearFade;
varying vec3 vW; varying vec2 vUv; varying float vTone; varying vec4 vObj;
${NOISE}
${FOG}
${REVEAL}
void main() {
  if (vW.y < uClipY) discard;
  vec4 tx = texture2D(map, vUv);
  vec3 rv = revealMask(vObj.x, orderH(vObj, vW.y), vW);
  float a = tx.a * max(rv.x, rv.y * 0.4) * mix(1.0, smoothstep(4.0, 8.0, length(vW - uCam)), uNearFade);
  if (a < 0.01) discard;
  gl_FragColor = vec4(tx.r * vTone * keepInk(vW, uMist), 0.0, 0.0, a);
}`;

const STROKE_VS = /* glsl */ `
${VS_COMMON}
attribute vec3 aTangent; attribute float aSide; attribute float aWidth; attribute float aTone;
uniform vec3 uCam; uniform float uPxScale; uniform vec2 uViewport;
varying vec3 vW; varying vec2 vUv; varying float vTone; varying vec4 vObj;
void main() {
  vUv = uv; vTone = aTone; vObj = objAt(aObj);
  vec4 c = modelMatrix * vec4(position, 1.0);
  c.xyz += windOffset(aSway, aPhase);
  vW = c.xyz;
  vec3 T = normalize(mat3(modelMatrix) * aTangent);
  vec4 mv = viewMatrix * c;
  vec4 A = projectionMatrix * mv, B = projectionMatrix * viewMatrix * vec4(c.xyz + T * 0.1, 1.0);
  vec2 d = (B.xy / max(B.w, 1e-4) - A.xy / max(A.w, 1e-4)) * uViewport;
  vec2 n = length(d) > 1e-4 ? normalize(vec2(-d.y, d.x)) : vec2(1.0, 0.0);
  float px = max(aWidth * uPxScale / max(-mv.z, 1e-3), 2.2);
  A.xy += n * aSide * px / uViewport * A.w;
  gl_Position = A;
}`;
const STROKE_FS = /* glsl */ `
uniform sampler2D map;
varying vec3 vW; varying vec2 vUv; varying float vTone; varying vec4 vObj;
${NOISE}
${FOG}
${REVEAL}
void main() {
  if (vW.y < uClipY) discard;
  vec4 tx = texture2D(map, vUv);
  vec3 rv = revealMask(vObj.x, orderH(vObj, vW.y), vW);
  float a = tx.a * rv.y;
  if (a < 0.2) discard;
  float d = tx.r * vTone * mix(0.55, 1.0, rv.x) * (1.0 + rv.z * 0.3);
  gl_FragColor = vec4(d * keepInk(vW, 0.9), 0.0, 0.0, a);
}`;

const DOT_VS = /* glsl */ `
${VS_COMMON}
attribute float aSize; attribute float aRed; attribute float aDark; attribute float aAlpha; attribute float aKind;
uniform float uPxScale;
varying vec3 vW; varying vec4 vObj; varying float vRed, vDark, vSeed, vAlpha, vKind;
void main() {
  vObj = objAt(aObj); vRed = aRed; vDark = aDark; vSeed = aPhase; vAlpha = aAlpha; vKind = aKind;
  vec4 w = modelMatrix * vec4(position, 1.0);
  w.xyz += windOffset(aSway, aPhase);
  vW = w.xyz;
  vec4 mv = viewMatrix * w;
  gl_Position = projectionMatrix * mv;
  gl_PointSize = max(1.5, aSize * uPxScale / -mv.z);
}`;
const DOT_FS = /* glsl */ `
varying vec3 vW; varying vec4 vObj; varying float vRed, vDark, vSeed, vAlpha, vKind;
${NOISE}
${FOG}
${REVEAL}
void main() {
  if (vW.y < uClipY) discard;
  vec2 c = gl_PointCoord - 0.5;
  float th = atan(c.y, c.x), L = length(c) * 2.0;
  float r, rim, heart = 0.0;
  if (vKind > 2.5) {
    r = L * (1.0 + 0.35 * (vnoise2(vec2(th * 2.0, vSeed * 9.0)) - 0.5)) + (vnoise2(c * 9.0 + vSeed) - 0.5) * 0.2;
    rim = smoothstep(0.6, 0.95, r);
  } else if (vKind > 1.5) {
    r = L + (vnoise2(c * 5.0 + vSeed * 17.0) - 0.5) * 0.3;
    rim = 0.0;
  } else if (vKind > 0.5) {
    float petal = pow(abs(cos(2.5 * th + vSeed * 6.0)), 0.35);
    r = L / (0.38 + 0.62 * petal) + (vnoise2(c * 8.0 + vSeed * 5.0) - 0.5) * 0.06;
    rim = smoothstep(0.55, 0.95, r) * 0.55 + (1.0 - smoothstep(0.0, 0.25, petal)) * 0.35;
    heart = (1.0 - smoothstep(0.07, 0.14, L)) * step(0.25, vRed);
  } else {
    r = L * (1.0 + 0.4 * (vnoise2(vec2(th * 1.6 + vSeed * 3.0, vSeed * 7.0)) - 0.5)) + (vnoise2(c * 7.0 + vSeed * 13.0) - 0.5) * 0.3;
    rim = smoothstep(0.5, 0.92, r);
  }
  float a = 1.0 - smoothstep(vKind > 2.5 && vKind < 3.5 ? 0.78 : 0.88, 1.0, r);
  vec3 rv = revealMask(vObj.x, orderH(vObj, vW.y), vW);
  a *= max(rv.x, rv.y * 0.5) * vAlpha;
  if (a < 0.01) discard;
  float k = keepInk(vW, 0.6);
  float red = vRed * (0.72 + 0.5 * rim);
  gl_FragColor = vec4((vDark + heart * 0.75) * k, 0.0, red * (1.0 - heart * 0.6) * k, a);
}`;

const PETAL_VS = /* glsl */ `
${VS_COMMON}
attribute float aSeed;
uniform float uPxScale, uGround;
varying vec3 vW; varying float vA, vSeed;
void main() {
  float L = 8.0;
  float age = fract(uTime / L + aSeed) * L;
  vec3 p = position;
  vec3 wd = vec3(uWindDir.x, 0.0, uWindDir.y);
  p += wd * age * (0.65 + aSeed * 0.55);
  p.y -= age * (0.24 + 0.14 * fract(aSeed * 7.0));
  p += vec3(sin(age * 2.4 + aSeed * 40.0), 0.0, cos(age * 1.9 + aSeed * 30.0)) * 0.14;
  p.y = max(p.y, uGround + 0.02);
  vA = uWind * smoothstep(0.0, 0.6, age) * (1.0 - smoothstep(L - 1.2, L, age)) * objAt(aObj).x;
  vSeed = aSeed;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vW = p;
  gl_Position = projectionMatrix * mv;
  float big = aSeed > 0.72 ? 1.8 : 1.0;
  gl_PointSize = clamp(0.055 * big * uPxScale / -mv.z, 1.5, 0.009 * uPxScale);
}`;
const PETAL_FS = /* glsl */ `
varying vec3 vW; varying float vA, vSeed;
${NOISE}
${FOG}
uniform float uClipY;
void main() {
  if (vW.y < uClipY || vA < 0.01) discard;
  vec2 c = gl_PointCoord - 0.5;
  float ang = vSeed * 40.0 + vW.y * 3.0;
  c = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * c;
  c.x *= 1.8;
  float a = (1.0 - smoothstep(0.32, 0.5, length(c))) * vA;
  if (a < 0.01) discard;
  gl_FragColor = vec4(0.38 * keepInk(vW, 0.5), 0.0, 0.35 * keepInk(vW, 0.5), a);
}`;

let nextId = 1;
export function inkMaterial(o) {
  const id = o.id ?? nextId++;
  return new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      uBase: { value: o.base ?? 0.5 }, uLine: { value: o.line ?? 1 }, uId: { value: id / 32 },
      uDry: { value: o.dry ?? 0.5 }, uAlong: { value: o.along ?? 0.8 }, uAcross: { value: o.across ?? 8 },
      uType: { value: o.type ?? 0 }, uBlank: { value: o.blank ?? 0 }, uUnder: { value: o.under ?? 0.5 },
      uSide: { value: o.side ?? 0 }, uCun: { value: o.cun ?? 0 }, uPost: { value: o.post ?? 0.3 }, uRidge: { value: o.ridge ?? 0 }, uDissolve: { value: o.dissolve ?? 0 }, uLost: { value: o.lost ?? 0.6 },
      uMist: { value: o.mist ?? 0.95 }, uYFade: { value: new THREE.Vector2(...(o.yfade ?? [-1e4, -1e4 + 1])) },
      uPool: { value: new THREE.Vector4(...(o.pool ?? [0, 0, 1, 0])) },
      uRange: { value: new THREE.Vector2(...(o.range ?? [0.12, 1.55])) },
    },
    vertexShader: MESH_VS,
    fragmentShader: MESH_FS,
  });
}

export function steleFaceMaterial(tex, id = nextId++) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, map: { value: tex }, uId: { value: id / 32 }, uLine: { value: 0.75 }, uMist: { value: 0.6 } },
    vertexShader: MESH_VS,
    fragmentShader: STELE_FS,
  });
}

export function cardMaterial(tex, tone = 1, mist = 0.95, fadeB = 0, sway = 0, red = 0) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, map: { value: tex }, uTone: { value: tone }, uMist: { value: mist }, uFadeB: { value: fadeB }, uSwayAmp: { value: sway }, uRed: { value: red }, uNearFade: { value: 0 } },
    vertexShader: CARD_VS, fragmentShader: CARD_FS, side: THREE.DoubleSide, ...CARD_BLEND,
  });
}

export function leafMaterial(tex, mist = 0.95, flutter = 0.025) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, map: { value: tex }, uMist: { value: mist }, uFlutter: { value: flutter }, uNearFade: { value: 0 } },
    vertexShader: LEAF_VS, fragmentShader: LEAF_FS, side: THREE.DoubleSide, ...CARD_BLEND,
  });
}

export function strokeMaterial(tex) {
  return new THREE.ShaderMaterial({ uniforms: { ...shared, map: { value: tex } }, vertexShader: STROKE_VS, fragmentShader: STROKE_FS, side: THREE.DoubleSide, ...CARD_BLEND, depthWrite: true });
}

export function dotMaterial() {
  return new THREE.ShaderMaterial({ uniforms: { ...shared }, vertexShader: DOT_VS, fragmentShader: DOT_FS, ...CARD_BLEND });
}

export function petalMaterial(ground = 0) {
  return new THREE.ShaderMaterial({ uniforms: { ...shared, uGround: { value: ground } }, vertexShader: PETAL_VS, fragmentShader: PETAL_FS, ...CARD_BLEND });
}

/** Eastern lotus pond shoreline: water lies east of shoreX(z). */
export const SHORE_GLSL = /* glsl */ `
float shoreX(float z) { return 21.5 + 2.8 * sin(z * 0.14 + 1.0) + 1.2 * sin(z * 0.31) - pow(max(0.0, z - 28.0), 1.25) * 1.1; }
`;
export function shoreX(z) {
  return 21.5 + 2.8 * Math.sin(z * 0.14 + 1) + 1.2 * Math.sin(z * 0.31) - Math.pow(Math.max(0, z - 28), 1.25) * 1.1;
}

const WATER_VS = /* glsl */ `
${VS_COMMON}
varying vec3 vW; varying vec4 vObj;
void main() {
  vObj = objAt(aObj);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const WATER_FS = /* glsl */ `
uniform sampler2D tRefl; uniform mat4 uReflVP; uniform float uId, uWind, uTime; uniform vec2 uCamFwd;
varying vec3 vW; varying vec4 vObj;
${NOISE}
${FOG}
${REVEAL}
${SHORE_GLSL}
void main() {
  float sd = vW.x - shoreX(vW.z);
  if (sd < 0.0 || vW.z > 120.0) discard;
  vec3 rv = revealMask(vObj.x, 0.5, vW);
  if (rv.x + rv.y < 0.01) discard;
  vec2 dr = uDrift * 1.6;
  float rp = fbm2(vec2((vW.x - dr.x) * 0.3, (vW.z - dr.y) * 2.4)) - 0.5;
  vec4 rc = uReflVP * vec4(vW.x, 0.0, vW.z, 1.0);
  vec2 ruv = rc.xy / rc.w * 0.5 + 0.5;
  ruv += vec2(rp * 0.004, rp * 0.012) * (0.15 + 1.6 * uWind);
  vec4 R = texture2D(tRefl, ruv);
  vec2 side = vec2(-uCamFwd.y, uCamFwd.x);
  float band = smoothstep(0.32, 0.55, fbm2(vec2(dot(vW.xz - dr, side) * 0.12, dot(vW.xz, uCamFwd) * 2.2)));
  R *= 0.4 + 0.6 * band;
  float dens = R.r * 0.5;
  float red = R.b * 0.6;
  float st = fbm2(vec2((vW.x - dr.x * 1.5) * 0.7, (vW.z - dr.y) * 2.6) + 4.0);
  float strokes = smoothstep(0.71 - 0.02 * uWind, 0.75, st) * (0.05 + 0.09 * uWind) * smoothstep(60.0, 20.0, length(vW - uCam));
  float bw = 0.4 + 1.4 * fbm2(vW.xz * 0.18 + 3.0);
  float near = 1.0 - smoothstep(0.0, bw, sd);
  float bank = near * smoothstep(0.5, 0.68, fbm2(vW.xz * 0.3 + vec2(sd * 1.5, 7.0))) * 0.35 * (1.0 - smoothstep(25.0, 60.0, length(vW - uCam)));
  dens = max(dens, strokes) + bank;
  float k = keepInk(vW + vec3(0.0, 1.2, 0.0), 0.6);
  gl_FragColor = vec4(dens * k * rv.x, 0.0, red * k * rv.x, uId);
}`;
export function waterMaterial(id) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, tRefl: { value: null }, uReflVP: { value: new THREE.Matrix4() }, uId: { value: id / 32 } },
    vertexShader: WATER_VS, fragmentShader: WATER_FS,
  });
}

const FALL_VS = /* glsl */ `
${VS_COMMON}
varying vec3 vW; varying vec2 vUv; varying vec4 vObj;
void main() { vUv = uv; vObj = objAt(aObj); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

const SUN_FS = /* glsl */ `
uniform float uId;
varying vec3 vW; varying vec2 vUv; varying vec4 vObj;
${NOISE}
${FOG}
${REVEAL}
void main() {
  vec2 c = (vUv - 0.5) * 1.7;
  float r = length(c) * 2.0;
  float rim = r + (fbm2(c * 9.0) - 0.5) * 0.08;
  float a = 1.0 - smoothstep(0.78, 1.0, rim);
  a = max(a, (1.0 - smoothstep(0.9, 1.25, rim)) * 0.18);
  vec3 rv = revealMask(vObj.x, 1.0 - vUv.y, vW);
  a *= rv.x;
  if (a < 0.01) discard;
  float mott = 0.78 + 0.22 * fbm2(c * 5.0 + 3.0) - 0.1 * smoothstep(0.6, 0.95, rim);
  gl_FragColor = vec4(0.0, 0.0, mott * 0.92, a);
}`;
export function sunMaterial(id) {
  return new THREE.ShaderMaterial({ uniforms: { ...shared, uId: { value: id / 32 } }, vertexShader: FALL_VS, fragmentShader: SUN_FS, ...CARD_BLEND });
}

const SMOKE_VS = /* glsl */ `
${VS_COMMON}
varying vec3 vW; varying vec2 vUv; varying vec4 vObj;
void main() {
  vUv = uv; vObj = objAt(aObj);
  vec4 w = modelMatrix * vec4(position, 1.0);
  float h = uv.y;
  w.x += sin(h * 5.0 - uTime * 0.8) * 0.06 * h;
  w.xyz += vec3(uWindDir.x, 0.0, uWindDir.y) * uWind * (h * h) * 1.4;
  w.y -= uWind * h * h * 0.5;
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const SMOKE_FS = /* glsl */ `
varying vec3 vW; varying vec2 vUv; varying vec4 vObj;
${NOISE}
${FOG}
${REVEAL}
void main() {
  if (vW.y < uClipY) discard;
  float x = abs(vUv.x - 0.5) * 2.0;
  float body = 1.0 - smoothstep(0.2, 1.0, x + (fbm2(vec2(vUv.y * 6.0, 1.0)) - 0.5) * 0.6);
  float a = body * (1.0 - smoothstep(0.55, 1.0, vUv.y)) * smoothstep(0.0, 0.05, vUv.y) * vObj.x;
  if (a < 0.01) discard;
  gl_FragColor = vec4(0.32 * keepInk(vW, 0.3), 0.0, 0.0, a * 0.8);
}`;
export function smokeMaterial() {
  return new THREE.ShaderMaterial({ uniforms: { ...shared }, vertexShader: SMOKE_VS, fragmentShader: SMOKE_FS, side: THREE.DoubleSide, ...CARD_BLEND });
}

const FSQ_VS = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const BLUR_FS = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uDir; uniform float uFirst; varying vec2 vUv;
vec2 pick(vec4 c) { return uFirst > 0.5 ? c.rb : c.rg; }
void main() {
  float w[5]; w[0] = 0.227; w[1] = 0.194; w[2] = 0.122; w[3] = 0.054; w[4] = 0.016;
  vec2 s = pick(texture2D(tSrc, vUv)) * w[0];
  for (int i = 1; i < 5; i++) {
    s += (pick(texture2D(tSrc, vUv + uDir * float(i))) + pick(texture2D(tSrc, vUv - uDir * float(i)))) * w[i];
  }
  gl_FragColor = vec4(s, 0.0, 1.0);
}`;

const COMP_FS = /* glsl */ `
uniform sampler2D tScene, tDepth, tBlur;
uniform vec2 uRes; uniform float uNear, uFar, uLineW, uRaw, uWet, uBleed, uWarp, uGhost;
uniform mat4 uInvProj, uCamWorld;
varying vec2 vUv;
${NOISE}
float linZ(float d) { float z = d * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
vec3 worldAt(vec2 uv, float dep) {
  vec4 v = uInvProj * vec4(uv * 2.0 - 1.0, dep * 2.0 - 1.0, 1.0); v /= v.w;
  return (uCamWorld * v).xyz;
}
float edgeAt(vec2 p, float w, float zc, float idc) {
  float e = 0.0;
  for (int k = 0; k < 8; k++) {
    float a = float(k) * 0.785398 + 0.39;
    vec2 dir = vec2(cos(a), sin(a));
    for (int r = 1; r <= 2; r++) {
      vec2 o = dir * w * (float(r) * 0.5) / uRes;
      float zn = linZ(texture2D(tDepth, p + o).x);
      float idn = texture2D(tScene, p + o).a;
      float dz = zn - zc;
      float e1 = smoothstep(0.03 * zc + 0.02, 0.06 * zc + 0.05, dz);
      float e2 = step(0.01, abs(idn - idc)) * step(-0.015 * zc - 0.02, dz);
      e = max(e, max(e1, e2));
    }
  }
  return e;
}
void main() {
  vec2 uv = vUv, px = uv * uRes;
  float fib = fbm2(vec2(px.x * 0.9 + px.y * 0.15, px.y * 0.08)) * 0.6 + fbm2(vec2(px.x * 0.07, px.y * 0.85 - px.x * 0.2)) * 0.4;
  float stain = fbm2(px * 0.0025 + 7.0);
  vec3 paper = vec3(0.949, 0.933, 0.898) * (1.0 + (fib - 0.5) * 0.05 - (stain - 0.5) * 0.045);
  vec3 inkC = vec3(0.085, 0.08, 0.075);
  vec3 rd = normalize(worldAt(uv, 0.5) - uCamWorld[3].xyz);
  vec2 wob = (vec2(fbm3(rd * 7.0), fbm3(rd * 7.0 + 5.3)) - 0.5) * 2.0 * uWarp
           + (vec2(fbm3(rd * 38.0 + 1.0), fbm3(rd * 38.0 + 7.0)) - 0.5) * 0.7 * uWarp;
  vec2 uv2 = uv + wob / uRes;
  vec4 S = texture2D(tScene, uv2);
  float d = S.r, red = S.b;
  float dep = texture2D(tDepth, uv2).x;
  if (uRaw > 0.5) {
    vec4 S0 = texture2D(tScene, uv);
    vec3 c0 = mix(paper, inkC, S0.r) * mix(vec3(1.0), vec3(1.0, 0.29, 0.33), clamp(S0.b, 0.0, 1.0));
    gl_FragColor = vec4(c0, 1.0); return;
  }
  vec2 b = texture2D(tBlur, uv2).rg;
  float redMask = 1.0 - smoothstep(0.06, 0.25, S.b);
  d += max(d - b.x, 0.0) * uWet;
  d += max(b.x - d, 0.0) * smoothstep(0.25, 0.75, fib) * uBleed * redMask;
  red += max(red - b.y, 0.0) * uWet * 0.4 + max(b.y - red, 0.0) * smoothstep(0.3, 0.7, fib) * uBleed * 0.35;
  float bm = smoothstep(0.45, 0.72, fbm3(rd * 4.0 + 2.0));
  d = mix(d, max(d, b.x * 1.1), bm * 0.75 * redMask);
  float mid = smoothstep(0.05, 0.4, d) * (1.0 - smoothstep(0.7, 0.95, d));
  d *= 1.0 - mid * (fib - 0.4) * 0.2;
  float lc = S.g;
  if (lc > 0.02 && dep < 1.0) {
    float zc = linZ(dep);
    vec3 wp = worldAt(uv2, dep);
    float n1 = fbm3(wp * 1.1), n2 = fbm3(wp * 0.45 + 11.0), n3 = fbm3(wp * 0.7 + 3.0);
    float near = clamp(9.0 / zc, 0.35, 1.25);
    float w = uLineW * (0.25 + 2.2 * n1 * n1) * near * smoothstep(0.28, 0.42, n2);
    float idc = S.a;
    if (w > 0.3) {
      float e = edgeAt(uv2, w, zc, idc);
      float tone = mix(0.5, 1.0, smoothstep(0.3, 0.7, n3)) * mix(0.8, 1.0, smoothstep(0.3, 0.6, fib));
      d = max(d, e * lc * tone * redMask);
      float halo = edgeAt(uv2, w * 1.9, zc, idc) * (1.0 - e);
      d = max(d, halo * lc * tone * 0.3 * smoothstep(0.3, 0.7, fib));
    }
    float gm = smoothstep(0.6, 0.72, fbm3(wp * 0.8 + 23.0)) * uGhost;
    if (gm > 0.01) {
      float ga = fbm3(wp * 0.3 + 31.0) * 12.0;
      vec2 gp = uv2 + vec2(cos(ga), sin(ga)) * uLineW * (1.5 + 2.0 * n1) * near / uRes;
      float zg = linZ(texture2D(tDepth, gp).x);
      float eg = edgeAt(gp, uLineW * 0.6 * near, zg, texture2D(tScene, gp).a) * texture2D(tScene, gp).g;
      d = max(d, eg * gm * 0.5);
    }
  }
  d = clamp(d, 0.0, 1.0);
  vec3 col = mix(paper, inkC, d);
  col *= mix(vec3(1.0), vec3(1.0, 0.29, 0.33), clamp(red, 0.0, 1.0) * (1.0 - 0.5 * d));
  col *= 1.0 - 0.05 * pow(length(uv - 0.5) * 1.4, 3.0);
  col += (hash2(px) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}`;

export class InkPost {
  constructor(renderer) {
    this.renderer = renderer;
    const near = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, type: THREE.HalfFloatType };
    this.rt = new THREE.WebGLRenderTarget(1, 1, { ...near, depthBuffer: true, depthTexture: new THREE.DepthTexture(1, 1) });
    const lin = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: THREE.HalfFloatType };
    this.rtA = new THREE.WebGLRenderTarget(1, 1, { ...lin, depthBuffer: false });
    this.rtB = new THREE.WebGLRenderTarget(1, 1, { ...lin, depthBuffer: false });
    this.rtRefl = new THREE.WebGLRenderTarget(1, 1, { ...lin, depthBuffer: true });
    this.reflCam = new THREE.PerspectiveCamera();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.blur = new THREE.ShaderMaterial({ uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() }, uFirst: { value: 1 } }, vertexShader: FSQ_VS, fragmentShader: BLUR_FS, depthTest: false, depthWrite: false });
    this.comp = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: this.rt.texture }, tDepth: { value: this.rt.depthTexture }, tBlur: { value: this.rtB.texture },
        uRes: { value: new THREE.Vector2() }, uNear: { value: 0.1 }, uFar: { value: 1000 }, uLineW: { value: 2.3 },
        uRaw: { value: 0 }, uWet: { value: 0.72 }, uBleed: { value: 0.95 }, uWarp: { value: 2.4 }, uGhost: { value: 0.95 },
        uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() },
      },
      vertexShader: FSQ_VS, fragmentShader: COMP_FS, depthTest: false, depthWrite: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.comp);
    this.quad.frustumCulled = false;
    this.fsScene = new THREE.Scene();
    this.fsScene.add(this.quad);
    this.lineW = 2.2;
    this.info = { calls: 0, triangles: 0, programs: 0 };
    this.water = null;
    this._dir = new THREE.Vector3();
  }

  setSize(w, h) {
    this.rt.setSize(w, h);
    const hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1);
    this.rtA.setSize(hw, hh);
    this.rtB.setSize(hw, hh);
    this.rtRefl.setSize(hw, hh);
    this.comp.uniforms.uRes.value.set(w, h);
    this.comp.uniforms.uLineW.value = this.lineW * (h / 1080);
    this.comp.uniforms.uWarp.value = 2.2 * (h / 1080);
    this.half = [hw, hh];
  }

  reflect(scene, camera) {
    const W = this.water;
    if (!W) return;
    const R = this.renderer, rc = this.reflCam, y = W.y;
    rc.copy(camera);
    rc.position.set(camera.position.x, 2 * y - camera.position.y, camera.position.z);
    camera.getWorldDirection(this._dir);
    this._dir.y = -this._dir.y;
    rc.up.set(0, 1, 0);
    rc.lookAt(rc.position.clone().add(this._dir));
    rc.updateMatrixWorld();
    W.material.uniforms.uReflVP.value.multiplyMatrices(rc.projectionMatrix, rc.matrixWorldInverse);
    const hidden = [];
    scene.traverse((o) => { if ((o.userData.noRefl || o.material === W.material) && o.visible) { o.visible = false; hidden.push(o); } });
    shared.uClipY.value = y + 0.01;
    R.setRenderTarget(this.rtRefl);
    R.setClearColor(0x000000, 0);
    R.clear();
    R.render(scene, rc);
    shared.uClipY.value = -1e4;
    hidden.forEach((o) => (o.visible = true));
    W.material.uniforms.tRefl.value = this.rtRefl.texture;
  }

  render(scene, camera, raw = false) {
    const R = this.renderer;
    R.info.autoReset = false;
    this.reflect(scene, camera);
    R.info.reset();
    R.setRenderTarget(this.rt);
    R.setClearColor(0x000000, 0);
    R.clear();
    R.render(scene, camera);
    this.info = { calls: R.info.render.calls, triangles: R.info.render.triangles, programs: R.info.programs?.length ?? 0 };
    this.quad.material = this.blur;
    this.blur.uniforms.tSrc.value = this.rt.texture;
    this.blur.uniforms.uFirst.value = 1;
    this.blur.uniforms.uDir.value.set(2 / this.rt.width, 0);
    R.setRenderTarget(this.rtA);
    R.render(this.fsScene, this.cam);
    this.blur.uniforms.tSrc.value = this.rtA.texture;
    this.blur.uniforms.uFirst.value = 0;
    this.blur.uniforms.uDir.value.set(0, 1 / this.half[1]);
    R.setRenderTarget(this.rtB);
    R.render(this.fsScene, this.cam);
    const u = this.comp.uniforms;
    u.uNear.value = camera.near;
    u.uFar.value = camera.far;
    u.uInvProj.value.copy(camera.projectionMatrixInverse);
    u.uCamWorld.value.copy(camera.matrixWorld);
    u.uRaw.value = raw ? 1 : 0;
    this.quad.material = this.comp;
    R.setRenderTarget(null);
    R.render(this.fsScene, this.cam);
  }
}
