// 3D Ink-Wash Chú Tiểu (Little Zen Monk) — articulated walking, breathing, bowing & joining palms (chắp tay)
// Rendered natively through the ink.js shader pipeline so he blends seamlessly into the Tu Viện Chơn Như ink-wash world.

import * as THREE from 'three';
import { inkMaterial, shared } from './ink.js';
import { constAttr } from './flora.js';

function prepGeo(geo, objId = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('aSway')) constAttr(g, 'aSway', 0);
  constAttr(g, 'aObj', objId);
  constAttr(g, 'aPhase', 0);
  return g;
}

/** Cinnabar-tinted monastic kasaya (y cà-sa) shader outputting soft ink + warm red-ochre ink channel. */
function kasayaMaterial(id = 28) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      uId: { value: id / 32 },
    },
    vertexShader: /* glsl */ `
      attribute float aObj; attribute float aSway; attribute float aPhase;
      varying vec3 vW; varying vec3 vN;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uCam; uniform float uClipY, uId;
      varying vec3 vW; varying vec3 vN;
      void main() {
        if (vW.y < uClipY) discard;
        vec3 N = normalize(vN);
        vec3 L = normalize(vec3(0.5, 0.7, 0.45));
        float lam = dot(N, L) * 0.5 + 0.5;
        float dist = length(vW - uCam);
        float keep = exp(-pow(max(dist - 8.0, 0.0) / 250.0, 1.4));
        float dark = mix(0.32, 0.14, lam);
        float red = mix(0.62, 0.88, lam);
        gl_FragColor = vec4(dark * keep, 0.95 * keep, red * keep, uId);
      }`,
  });
}

/** Canvas2D ink-wash serene Chú Tiểu face (arched brows, gentle smiling eyes, peaceful smile, subtle cinnabar cheeks). */
function makeFaceTexture(blink = false) {
  const W = 256, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  // Use R = black ink, G = alpha/outline, B = cinnabar blush
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Gentle rosy-cinnabar cheeks (B channel)
  for (const cx of [74, 182]) {
    const g = ctx.createRadialGradient(cx, 152, 2, cx, 152, 22);
    g.addColorStop(0, 'rgba(20, 0, 210, 0.55)');
    g.addColorStop(1, 'rgba(20, 0, 210, 0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, 152, 22, 0, Math.PI * 2); ctx.fill();
  }

  // Serene arched eyebrows
  ctx.strokeStyle = 'rgba(220, 200, 0, 0.92)';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(64, 98); ctx.quadraticCurveTo(88, 84, 110, 96);
  ctx.moveTo(146, 96); ctx.quadraticCurveTo(168, 84, 192, 98);
  ctx.stroke();

  // Eyes: peaceful warm smiling arcs (or softer closed blink)
  ctx.strokeStyle = 'rgba(245, 220, 0, 0.98)';
  ctx.lineWidth = 5.5;
  if (blink) {
    ctx.beginPath();
    ctx.moveTo(70, 126); ctx.quadraticCurveTo(90, 134, 110, 126);
    ctx.moveTo(146, 126); ctx.quadraticCurveTo(166, 134, 186, 126);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(68, 128); ctx.quadraticCurveTo(90, 110, 112, 128);
    ctx.moveTo(144, 128); ctx.quadraticCurveTo(166, 110, 188, 128);
    ctx.stroke();
  }

  // Small peaceful nose mark
  ctx.strokeStyle = 'rgba(175, 140, 0, 0.72)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(126, 138); ctx.quadraticCurveTo(132, 146, 124, 150);
  ctx.stroke();

  // Gentle serene smile
  ctx.strokeStyle = 'rgba(225, 180, 75, 0.92)';
  ctx.lineWidth = 4.8;
  ctx.beginPath();
  ctx.moveTo(106, 170); ctx.quadraticCurveTo(128, 186, 150, 170);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

function faceOverlayMaterial(tex) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, map: { value: tex } },
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vW;
      void main() {
        vUv = uv;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map; uniform vec3 uCam; uniform float uClipY;
      varying vec2 vUv; varying vec3 vW;
      void main() {
        if (vW.y < uClipY) discard;
        vec4 s = texture2D(map, vUv);
        if (s.a < 0.04) discard;
        float dist = length(vW - uCam);
        float keep = exp(-pow(max(dist - 8.0, 0.0) / 250.0, 1.4));
        gl_FragColor = vec4(s.r * s.a * keep, s.g * s.a * 0.6 * keep, s.b * s.a * keep, 29.0 / 32.0);
      }`,
  });
}

function groundShadowMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vW;
      void main() {
        vUv = uv;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uClipY;
      varying vec2 vUv; varying vec3 vW;
      void main() {
        if (vW.y < uClipY) discard;
        float r = length(vUv - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.15, r) * 0.34;
        if (a < 0.01) discard;
        gl_FragColor = vec4(a, 0.0, 0.0, 0.0);
      }`,
  });
}

export function createChuTieu() {
  const root = new THREE.Group();
  root.name = 'chu_tieu';

  // Ink-wash materials tuned for a peaceful little novice monk
  const robeMat = inkMaterial({ id: 25, base: 0.44, line: 1.08, dry: 0.30, along: 1.8, across: 2.0, type: 0, under: 0.45, range: [0.18, 1.28] });
  const robeDarkMat = inkMaterial({ id: 26, base: 0.68, line: 1.05, dry: 0.25, along: 1.5, across: 1.8, type: 0, range: [0.30, 1.35] });
  const skinMat = inkMaterial({ id: 27, base: 0.13, line: 1.12, dry: 0.20, along: 1.0, across: 1.0, type: 0, under: 0.25, range: [0.05, 0.85] });
  const sashMat = kasayaMaterial(28);

  // Soft ink ground shadow
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.76).rotateX(-Math.PI / 2), groundShadowMaterial());
  shadow.position.y = 0.035;
  shadow.userData.noRefl = true;
  root.add(shadow);

  // Body root (bobs with walking & breathing, bows forward respectfully at steles)
  const body = new THREE.Group();
  root.add(body);

  // Lower flowing áo tràng skirt (flared lathe profile, y = 0.07 .. 0.68)
  const skirtProf = [
    [0.24, 0.07], [0.23, 0.20], [0.20, 0.38], [0.175, 0.56], [0.165, 0.68],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const skirt = new THREE.Mesh(prepGeo(new THREE.LatheGeometry(skirtProf, 18)), robeMat);
  body.add(skirt);

  // Upper torso (pivots slightly at waist for gentle bow)
  const torso = new THREE.Group();
  torso.position.y = 0.62;
  body.add(torso);

  // Chest/robe upper body
  const chestProf = [
    [0.168, 0.0], [0.185, 0.14], [0.195, 0.28], [0.165, 0.38], [0.095, 0.44],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const chest = new THREE.Mesh(prepGeo(new THREE.LatheGeometry(chestProf, 18)), robeMat);
  torso.add(chest);

  // Crossed monastic collar trim (dark ink)
  const collar = new THREE.Mesh(prepGeo(new THREE.TorusGeometry(0.115, 0.022, 8, 16)), robeDarkMat);
  collar.rotation.x = Math.PI * 0.44;
  collar.position.set(0, 0.39, 0.02);
  torso.add(collar);

  // Draped warm cinnabar/saffron Y Cà-Sa sash hugging snugly across chest (left shoulder -> right waist)
  const sash = new THREE.Mesh(prepGeo(new THREE.TorusGeometry(0.174, 0.020, 8, 24)), sashMat);
  sash.scale.set(0.96, 1.12, 0.98);
  sash.rotation.set(0.08, 0.0, -0.74);
  sash.position.set(0.0, 0.20, 0.024);
  torso.add(sash);

  // Waist cord tie
  const belt = new THREE.Mesh(prepGeo(new THREE.TorusGeometry(0.172, 0.015, 6, 18)), robeDarkMat);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 0.05;
  torso.add(belt);

  // Head group (cute chibi-zen proportions: ~1.36m total height for Chú Tiểu)
  const head = new THREE.Group();
  head.position.set(0, 0.57, 0.01);
  torso.add(head);

  const cranium = new THREE.Mesh(prepGeo(new THREE.SphereGeometry(0.185, 18, 14).scale(1.02, 1.0, 0.98)), skinMat);
  head.add(cranium);

  // Cute ears
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(prepGeo(new THREE.SphereGeometry(0.044, 10, 8).scale(0.55, 1.15, 0.72)), skinMat);
    ear.position.set(sx * 0.182, -0.01, -0.01);
    head.add(ear);
  }

  // Painted serene ink-wash face curved over the front (+Z) of the head (phi centered at PI/2 => +Z)
  const faceOpenTex = makeFaceTexture(false);
  const faceBlinkTex = makeFaceTexture(true);
  const faceMat = faceOverlayMaterial(faceOpenTex);
  const faceGeo = new THREE.SphereGeometry(0.189, 16, 12, Math.PI * 0.5 - Math.PI * 0.34, Math.PI * 0.68, Math.PI * 0.24, Math.PI * 0.56);
  const faceMesh = new THREE.Mesh(faceGeo, faceMat);
  faceMesh.scale.set(1.02, 1.0, 0.98);
  head.add(faceMesh);

  // Articulated Arms (wide monastic sleeves + hands)
  const makeArm = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.20, 0.34, 0.01);

    // Wide sleeve
    const sleeveGeo = new THREE.CylinderGeometry(0.062, 0.095, 0.28, 12);
    sleeveGeo.translate(0, -0.14, 0);
    const sleeve = new THREE.Mesh(prepGeo(sleeveGeo), robeMat);
    pivot.add(sleeve);

    // Forearm & hand
    const hand = new THREE.Mesh(prepGeo(new THREE.SphereGeometry(0.046, 10, 8).scale(0.85, 1.1, 0.72)), skinMat);
    hand.position.set(0, -0.29, 0.02);
    pivot.add(hand);

    // Tiny prayer beads (chuỗi hạt) on right wrist
    if (side === 1) {
      const mala = new THREE.Mesh(prepGeo(new THREE.TorusGeometry(0.044, 0.010, 6, 12)), sashMat);
      mala.rotation.x = Math.PI / 2;
      mala.position.set(0, -0.26, 0.01);
      pivot.add(mala);
    }
    return pivot;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  torso.add(leftArm, rightArm);

  // Cloth monk shoes peeking gently beneath robe hem while walking
  const makeFoot = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.085, 0.14, 0);
    const shoe = new THREE.Mesh(prepGeo(new THREE.SphereGeometry(0.055, 10, 8).scale(0.85, 0.6, 1.45)), robeDarkMat);
    shoe.position.set(0, -0.10, 0.03);
    pivot.add(shoe);
    return pivot;
  };
  const leftFoot = makeFoot(-1);
  const rightFoot = makeFoot(1);
  body.add(leftFoot, rightFoot);

  // Smooth animation controller
  const state = {
    walkPhase: 0,
    walkBlend: 0,   // 0 = standing, 1 = walking
    prayBlend: 0,   // 0 = arms relaxed/swinging, 1 = chắp tay (Anjali mudra)
    bowAmount: 0,   // 0..1 gentle respectful bow
    blinkTimer: 2.5,
  };

  /**
   * Update Chú Tiểu pose each frame.
   * @param {number} dt - delta seconds
   * @param {number} t - total elapsed seconds
   * @param {{ walking: boolean, praying: boolean, bowing: number, speed?: number }} opts
   */
  function update(dt, t, opts = {}) {
    const { walking = false, praying = false, bowing = 0, speed = 1.0 } = opts;
    const lerpRate = Math.min(1, dt * 4.5);
    state.walkBlend += ((walking ? 1 : 0) - state.walkBlend) * lerpRate;
    state.prayBlend += ((praying ? 1 : 0) - state.prayBlend) * lerpRate;
    state.bowAmount += (bowing - state.bowAmount) * Math.min(1, dt * 3.2);

    if (state.walkBlend > 0.01) {
      state.walkPhase += dt * (4.6 * speed);
    }
    const stride = Math.sin(state.walkPhase) * state.walkBlend;
    const bob = Math.abs(Math.sin(state.walkPhase)) * 0.036 * state.walkBlend;
    const breathe = Math.sin(t * 1.9) * 0.008;

    body.position.y = bob + breathe;
    body.rotation.z = stride * 0.045;

    // Legs step smoothly
    leftFoot.rotation.x = stride * 0.48;
    rightFoot.rotation.x = -stride * 0.48;
    leftFoot.position.z = stride * 0.055;
    rightFoot.position.z = -stride * 0.055;

    // Gentle bow & attentive nod while listening
    const subtleNod = praying ? Math.sin(t * 1.15) * 0.035 : 0;
    torso.rotation.x = state.bowAmount * 0.28 + state.walkBlend * 0.04;
    head.rotation.x = state.bowAmount * 0.16 + subtleNod;
    head.rotation.y = praying ? Math.sin(t * 0.65) * 0.06 : 0;

    // Arms: smoothly blend between mindful walking swing and joined palms (chắp tay) at chest
    const p = state.prayBlend;
    const wSwing = stride * 0.36;

    // Left arm
    leftArm.rotation.x = THREE.MathUtils.lerp(-wSwing, -0.92, p);
    leftArm.rotation.z = THREE.MathUtils.lerp(-0.14, 0.56, p);
    leftArm.rotation.y = THREE.MathUtils.lerp(0, 0.42, p);
    leftArm.position.x = THREE.MathUtils.lerp(-0.20, -0.145, p);
    leftArm.position.z = THREE.MathUtils.lerp(0.01, 0.075, p);

    // Right arm
    rightArm.rotation.x = THREE.MathUtils.lerp(wSwing, -0.92, p);
    rightArm.rotation.z = THREE.MathUtils.lerp(0.14, -0.56, p);
    rightArm.rotation.y = THREE.MathUtils.lerp(0, -0.42, p);
    rightArm.position.x = THREE.MathUtils.lerp(0.20, 0.145, p);
    rightArm.position.z = THREE.MathUtils.lerp(0.01, 0.075, p);

    // Periodic peaceful blink
    state.blinkTimer -= dt;
    if (state.blinkTimer <= 0) {
      state.blinkTimer = 3.2 + (Math.sin(t * 1.7) * 0.5 + 0.5) * 2.4;
    }
    const isBlink = state.blinkTimer < 0.16;
    faceMat.uniforms.map.value = isBlink ? faceBlinkTex : faceOpenTex;
  }

  return { root, update };
}
