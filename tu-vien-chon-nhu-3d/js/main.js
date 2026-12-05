// Khu Di Tích Lăng Mộ Trưởng Lão Thích Thông Lạc — Interactive 3D Ink-Wash Scene & Scripted 3D Video Tour.
import * as THREE from 'three';
import { InkPost, shared, setObj, flushObj, shoreX } from './ink.js';
import { buildScene, groundY, objects, AREA, PAV, onLand } from './scene.js';
import { Music, renderOfflineWav } from './audio.js';

const Q = new URLSearchParams(location.search);
const errors = [];
const logErr = (where, e) => { errors.push(`${where}: ${e?.message ?? e}`); console.error(where, e); };
window.addEventListener('error', (e) => logErr('window', e.error ?? e.message));

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const q = Q.get('q') ?? 'med';
const dpr = q === 'high' ? Math.min(devicePixelRatio, 2) : q === 'med' ? Math.min(devicePixelRatio, 1.5) : 1;
renderer.setPixelRatio(dpr);
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1400);
camera.rotation.order = 'YXZ';
const post = new InkPost(renderer);
if (Q.has('lw')) post.lineW = Number(Q.get('lw'));
const world = buildScene();
const { scene, cards, colliders, sun, geese, gooseMats } = world;
post.water = { material: world.wmat, y: 0 };

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const v = renderer.getDrawingBufferSize(new THREE.Vector2());
  post.setSize(v.x, v.y);
  shared.uPxScale.value = camera.projectionMatrix.elements[5] * v.y * 0.5;
  shared.uViewport.value.set(v.x, v.y);
}
addEventListener('resize', resize);
resize();

// ---------- viewer & named presets ----------
const EYE = 1.65;
const me = { x: -8.0, z: 27.5, yaw: 0, pitch: 0.04, eye: groundY(-8.0, 27.5) + EYE };
const VIEWS = {
  avenue:   { p: [-8.0, null, 28.0], t: [-8.0, 1.5, 2.0] },
  pavilion: { p: [8.5, null, 13.8],  t: [8.5, 2.4, -0.5] },
  seated:   { p: [-5.8, null, 2.5],  t: [-8.0, 2.1, -2.5] },
  standing: { p: [-11.5, null, 8.8], t: [-16.2, 1.8, 7.5] },
  verse:    { p: [-3.5, null, 19.2], t: [2.2, 1.2, 12.8] },
  pond:     { p: [16.5, null, 10.5], t: [42.0, 4.0, -18.0] },
  overview: { p: [18.5, 8.5, 23.5],  t: [1.0, 1.8, 3.0] },
};
function aim(p, t) {
  me.x = p[0]; me.z = p[2];
  const y = p[1] ?? groundY(p[0], p[2]) + EYE;
  me.eye = y;
  const dx = t[0] - p[0], dy = t[1] - y, dz = t[2] - p[2];
  me.yaw = Math.atan2(-dx, -dz);
  me.pitch = Math.atan2(dy, Math.hypot(dx, dz));
}
const view = Q.get('view') ?? 'avenue';
const orbit = Q.get('orbit') === '1' || view === 'orbit';
const reel = Q.get('reel');
aim(VIEWS[view]?.p ?? VIEWS.avenue.p, VIEWS[view]?.t ?? VIEWS.avenue.t);

// ---------- wind: still air (0) or light breeze (1) ----------
const windOn = Q.get('wind') !== '0';
const wind = { target: windOn ? 1 : 0, current: windOn ? 1 : 0 };
function setWind(v) { wind.target = v; }

// ---------- input ----------
const keys = new Set();
let raw = Q.get('raw') === '1';
const music = new Music();
addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'KeyH') hud.hidden = !hud.hidden;
  if (e.code === 'KeyR') raw = !raw;
  if (e.code === 'KeyB') setWind(wind.target ? 0 : 1);
  if (e.code === 'KeyM') music.toggle(); else if (!reel) music.start();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
let drag = null;
addEventListener('pointerdown', () => { if (!reel) music.start(); });
canvas.addEventListener('click', () => { if (!orbit && !reel && !matchMedia('(pointer: coarse)').matches) canvas.requestPointerLock?.(); });
const look = (dx, dy, k = 0.0022) => { me.yaw -= dx * k; me.pitch = Math.max(-1.2, Math.min(1.2, me.pitch - dy * k)); };
addEventListener('mousemove', (e) => { if (document.pointerLockElement === canvas) look(e.movementX, e.movementY); });
canvas.addEventListener('pointerdown', (e) => { if (document.pointerLockElement !== canvas) drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; });
addEventListener('pointermove', (e) => {
  if (drag && e.pointerId === drag.id) {
    look(e.clientX - drag.x, e.clientY - drag.y, (Math.PI * 2) / Math.max(400, innerWidth));
    drag.x = e.clientX; drag.y = e.clientY;
  }
});
addEventListener('pointerup', () => { drag = null; });

function walkTo(x, z) {
  const od = Math.hypot(x - AREA.x, z - AREA.z);
  if (od > AREA.r) { x = AREA.x + ((x - AREA.x) / od) * AREA.r; z = AREA.z + ((z - AREA.z) / od) * AREA.r; }
  for (const c of colliders) {
    // Allow walking up onto pavilion terrace via front stairs
    if (c.r > 4 && Math.abs(x - PAV.x) < 2.2 && z > PAV.z + 2.5 && z < PAV.z + PAV.half + 2.0) continue;
    const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz);
    if (d < c.r && d > 1e-4) { x = c.x + (dx / d) * c.r; z = c.z + (dz / d) * c.r; }
  }
  const sx = shoreX(z) - 0.8;
  if (x > sx) x = sx;
  return [x, z];
}

function move(dt) {
  const f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  const s = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  if (keys.has('ArrowLeft') || keys.has('KeyQ')) me.yaw += 1.6 * dt;
  if (keys.has('ArrowRight') || keys.has('KeyE')) me.yaw -= 1.6 * dt;
  let vx = 0, vz = 0;
  if (f || s) {
    const sp = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 5.0 : 2.5;
    const l = Math.hypot(f, s), sin = Math.sin(me.yaw), cos = Math.cos(me.yaw);
    vx = ((-sin * f + cos * s) / l) * sp;
    vz = ((-cos * f - sin * s) / l) * sp;
  }
  [me.x, me.z] = walkTo(me.x + vx * dt, me.z + vz * dt);
  me.eye += (groundY(me.x, me.z) + EYE - me.eye) * Math.min(1, dt * 10);
}

// ---------- 72-second slow, readable 3D video tour (?reel=tour) ----------
export const TOUR_DURATION = 72.0;
const TOUR_KEYS = [
  { t: 0.0,  p: [-8.0, 2.35, 32.5],  k: [-8.0, 1.40, 16.0] },  // Opening reveal: Guardian Lions + Stele Avenue
  { t: 6.5,  p: [-8.0, 1.85, 27.5],  k: [-8.0, 1.45, 12.0] },  // Framing Guardian Lions + Avenue
  { t: 9.5,  p: [-10.0, 1.42, 23.4], k: [-11.5, 1.38, 20.5] }, // Bia 1: NGŨ CĂN (close & slow)
  { t: 12.5, p: [-10.0, 1.42, 23.0], k: [-11.5, 1.38, 20.5] }, // Hold NGŨ CĂN so viewers can read
  { t: 15.5, p: [-10.0, 1.42, 18.9], k: [-11.5, 1.38, 16.0] }, // Bia 2: TỨ NIỆM XỨ
  { t: 18.5, p: [-10.0, 1.42, 18.5], k: [-11.5, 1.38, 16.0] }, // Hold TỨ NIỆM XỨ
  { t: 21.5, p: [-10.0, 1.42, 14.4], k: [-11.5, 1.38, 11.5] }, // Bia 3: TRƯỞNG LÃO
  { t: 24.5, p: [-10.0, 1.42, 14.0], k: [-11.5, 1.38, 11.5] }, // Hold TRƯỞNG LÃO
  { t: 27.5, p: [-10.0, 1.42, 9.9],  k: [-11.5, 1.38, 7.0] },  // Bia 4: GIỚI HẠNH
  { t: 30.5, p: [-10.0, 1.42, 9.5],  k: [-11.5, 1.38, 7.0] },  // Hold GIỚI HẠNH
  { t: 33.5, p: [-6.0, 1.42, 5.4],   k: [-4.5, 1.38, 2.5] },   // Bia 5: LỜI DI CHÚC
  { t: 36.5, p: [-6.0, 1.42, 5.0],   k: [-4.5, 1.38, 2.5] },   // Hold LỜI DI CHÚC
  { t: 40.5, p: [-6.4, 1.88, 2.4],   k: [-8.0, 2.05, -2.5] },  // Tượng Ngồi Thiền dưới cội Bồ Đề
  { t: 45.0, p: [-11.2, 1.80, 9.5],  k: [-16.2, 1.75, 7.5] },  // Tượng Đứng Ôm Bình Bát
  { t: 49.5, p: [-3.4, 1.25, 18.4],  k: [-1.6, 1.05, 16.2] },  // Bia Bài Kệ 1: BUÔNG XUỐNG ĐI!
  { t: 52.5, p: [-1.4, 1.25, 16.5],  k: [0.4, 1.05, 14.3] },   // Bia Bài Kệ 2: KHÉO NHIẾP TÂM
  { t: 57.0, p: [8.5, 2.00, 12.2],   k: [8.5, 2.55, -0.5] },   // Khu Mộ Trưởng Lão (front)
  { t: 61.5, p: [8.5, 2.30, 3.6],    k: [8.5, 1.92, -0.5] },   // Tượng Nằm Nhập Niết Bàn & Văn Bia
  { t: 66.0, p: [13.2, 1.65, 10.6],  k: [13.2, 1.50, 7.6] },   // Bia Tóm Tắt Tiểu Sử
  { t: 72.0, p: [18.5, 8.80, 22.5],  k: [1.0, 1.80, 4.5] },    // Toàn cảnh Khu Di Tích
];

const CHAPTERS = [
  [0.4,  6.2,  'Khu Di Tích Trưởng Lão Thích Thông Lạc', 'Tu Viện Chơn Như — Trảng Bàng, Tây Ninh'],
  [9.0,  13.2, 'Bia Đá: Ngũ Căn', 'Tín · Tấn · Niệm · Định · Tuệ'],
  [15.0, 19.2, 'Bia Đá: Tứ Niệm Xứ', 'Quán Thân · Thọ · Tâm · Pháp'],
  [21.0, 25.2, 'Bia Đá: Trưởng Lão', 'Nếu rõ pháp như thật · Vô hại đối quần sanh'],
  [27.0, 31.2, 'Bia Đá: Giới Hạnh', 'Đạo đức Nhân bản — Nhân quả'],
  [33.0, 37.2, 'Bia Đá: Lời Di Chúc', 'Giữ gìn Chánh pháp thanh tịnh nguyên thủy'],
  [39.5, 42.5, 'Tượng Trưởng Lão Ngồi Thiền', 'An trú thanh tịnh dưới cội Bồ Đề'],
  [43.8, 46.8, 'Tượng Đứng Ôm Bình Bát', 'Hạnh khất thực thanh bần giữa khu vườn thiền'],
  [48.5, 53.5, 'Lối Đi Bia Đá Bài Kệ', 'Buông xuống đi · Khéo nhiếp tâm'],
  [55.5, 63.0, 'Khu Mộ Trưởng Lão', 'Lầu tứ trụ mái ngói cong & tượng nhập Niết Bàn'],
  [64.5, 67.5, 'Bia Tóm Tắt Tiểu Sử', 'Cuộc đời hành đạo của Đức Trưởng Lão'],
  [68.5, 71.8, 'Tâm Bất Động · Thanh Thản · An Lạc · Vô Sự', 'Toàn cảnh khuôn viên thủy mặc 3D'],
];

const capEl = document.getElementById('caption');
const capTitle = capEl.querySelector('.cap-title');
const capSub = capEl.querySelector('.cap-sub');
function updateCaption(t) {
  if (reel !== 'tour') { capEl.style.opacity = 0; return; }
  const cur = CHAPTERS.find(([a, b]) => t >= a && t <= b);
  if (cur) {
    capTitle.textContent = cur[2];
    capSub.textContent = cur[3];
    const fade = Math.min(1, (t - cur[0]) / 0.7) * Math.min(1, (cur[1] - t) / 0.7);
    capEl.style.opacity = fade.toFixed(3);
  } else {
    capEl.style.opacity = 0;
  }
}

/** Smooth Centripetal-like Catmull-Rom directly in time t so keyframes hit their exact timestamps. */
function evalKeys(field, t) {
  const n = TOUR_KEYS.length;
  let i = 0;
  while (i < n - 2 && t > TOUR_KEYS[i + 1].t) i++;
  const k0 = TOUR_KEYS[Math.max(0, i - 1)][field];
  const k1 = TOUR_KEYS[i][field];
  const k2 = TOUR_KEYS[Math.min(n - 1, i + 1)][field];
  const k3 = TOUR_KEYS[Math.min(n - 1, i + 2)][field];
  const a = TOUR_KEYS[i].t, b = TOUR_KEYS[Math.min(n - 1, i + 1)].t;
  const u = Math.max(0, Math.min(1, (t - a) / Math.max(0.01, b - a)));
  const u2 = u * u, u3 = u2 * u;
  const out = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    out[c] = 0.5 * (
      (2 * k1[c]) +
      (-k0[c] + k2[c]) * u +
      (2 * k0[c] - 5 * k1[c] + 4 * k2[c] - k3[c]) * u2 +
      (-k0[c] + 3 * k1[c] - 3 * k2[c] + k3[c]) * u3
    );
  }
  return out;
}

function tourAt(t) {
  const tc = Math.max(0, Math.min(TOUR_DURATION, t));
  const p = evalKeys('p', tc);
  const k = evalKeys('k', tc);
  me.x = p[0]; me.eye = p[1]; me.z = p[2];
  const dx = k[0] - p[0], dy = k[1] - p[1], dz = k[2] - p[2];
  me.yaw = Math.atan2(-dx, -dz);
  me.pitch = Math.atan2(dy, Math.hypot(dx, dz));
  updateCaption(tc);
}

// ---------- reveal: the invisible brush ----------
const INTRO = 6.2;
const introOn = (Q.get('intro') !== '0' && !Q.has('view')) || Q.get('intro') === '1';
function planIntro(px, pz) {
  const by = (k) => objects.filter((o) => o.kind === k).map((o) => [o, Math.hypot(o.cx - px, o.cz - pz)]).sort((a, b) => b[1] - a[1]);
  const sched = (list, t0, t1) => list.forEach(([o], i) => (o.start = t0 + ((t1 - t0) * i) / Math.max(1, list.length - 1)));
  sched(by('far'), 0.2, 2.6);
  sched(by('near'), 2.0, 4.8);
  sched(by('ground'), 4.4, 5.6);
  objects[0].start = 0;
}
function resetReveal(px, pz) {
  for (const o of objects) o.p = introOn ? (o.kind === 'always' ? 1 : 0) : 1;
  if (introOn) planIntro(px, pz); else objects.forEach((o) => (o.start = 0));
}
let revealDone = false;
function updateReveal(dt, t) {
  if (revealDone) return;
  let all = true;
  for (const o of objects) {
    const w = o.kind === 'always' ? 1 : (t >= o.start ? 1 : 0);
    if (w > o.p) o.p = Math.min(w, o.p + dt / 1.5);
    setObj(o.id, o.p, o.y0, o.y1, o.order);
    if (o.p < 1) all = false;
  }
  flushObj();
  revealDone = all;
}

// ---------- creatures ----------
const G0 = new THREE.Vector3(-135, 36, -120), G1 = new THREE.Vector3(175, 48, -45);
function updateLife(t) {
  const cyc = 44, fly = 36, k = ((t - 3) % cyc + cyc) % cyc, u = k / fly;
  const dir = G1.clone().sub(G0).normalize(), side = new THREE.Vector3(-dir.z, 0, dir.x);
  geese.forEach((g, i) => {
    g.visible = u > 0 && u < 1 && t > 3;
    if (!g.visible) return;
    const rank = Math.ceil(i / 2), s = i % 2 ? 1 : -1;
    g.position.copy(G0).lerp(G1, u).addScaledVector(dir, -rank * 3.2).addScaledVector(side, s * rank * 2.4);
    g.position.y += Math.sin(t * 0.7 + i) * 0.35;
    g.scale.setScalar(1.45);
    g.quaternion.copy(camera.quaternion);
    const ph = (t * 2.4 + i * 0.37) % 1;
    g.material = gooseMats[ph < 0.33 ? 0 : ph < 0.5 ? 1 : ph < 0.83 ? 2 : 1];
  });
}

function placeCamera(t) {
  if (orbit) {
    const a = Q.has('a') ? (Number(Q.get('a')) * Math.PI) / 180 : (t * Math.PI * 2) / 50;
    camera.position.set(PAV.x + Math.sin(a) * 16, 4.2, PAV.z + Math.cos(a) * 16);
    camera.lookAt(PAV.x, 2.2, PAV.z);
  } else {
    camera.position.set(me.x, me.eye, me.z);
    camera.rotation.set(me.pitch, me.yaw, 0);
  }
  camera.updateMatrixWorld();
  shared.uCam.value.copy(camera.position);
  { const f = new THREE.Vector3(); camera.getWorldDirection(f); f.y = 0; if (f.lengthSq() > 1e-6) { f.normalize(); shared.uCamFwd.value.set(f.x, f.z); } }
  for (const c of cards) c.rotation.y = Math.atan2(camera.position.x - c.position.x, camera.position.z - c.position.z);
  sun.quaternion.copy(camera.quaternion);
}

let simT = 0;
function step(dt) {
  simT += dt;
  if (reel === 'tour') tourAt(simT);
  else if (!orbit) move(dt);
  wind.current += (wind.target - wind.current) * (1 - Math.exp(-dt * 1.3));
  if (Math.abs(wind.current - wind.target) < 1e-3) wind.current = wind.target;
  shared.uWind.value = wind.current * wind.current * (3 - 2 * wind.current);
  shared.uDrift.value.addScaledVector(shared.uWindDir.value, wind.current * dt * 0.8);
  shared.uTime.value = simT;
  music.update(wind.current);
  updateReveal(dt, simT);
}
function frame() {
  try {
    placeCamera(simT);
    updateLife(simT);
    post.render(scene, camera, raw);
  } catch (e) { logErr('frame', e); }
}

const hud = document.getElementById('hud');
hud.hidden = Q.get('hud') !== '1';
const times = [];
function drawHud(dt) {
  times.push(dt * 1000);
  if (times.length > 120) times.shift();
  if (hud.hidden) return;
  const s = [...times].sort((a, b) => a - b), avg = times.reduce((a, b) => a + b, 0) / times.length;
  const v = renderer.getDrawingBufferSize(new THREE.Vector2());
  const drawn = objects.filter((o) => o.p > 0.99).length;
  hud.textContent = `fps ${(1000 / avg).toFixed(0)}  p95 ${s[Math.floor(s.length * 0.95)]?.toFixed(1)} ms\n` +
    `${v.x}x${v.y} dpr ${dpr}  calls ${post.info.calls}  tris ${(post.info.triangles / 1000).toFixed(1)}k\n` +
    `pos ${me.x.toFixed(1)} ${me.eye.toFixed(1)} ${me.z.toFixed(1)}  painted ${drawn}/${objects.length}  t ${simT.toFixed(1)}s`;
}

resetReveal(me.x, me.z);
let last = performance.now();
function tick(now) {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
  last = now;
  try { step(dt); } catch (e) { logErr('step', e); }
  frame();
  drawHud(dt);
  requestAnimationFrame(tick);
}
document.getElementById('loading').remove();
if (Q.get('manual') === '1') { step(0); frame(); } else requestAnimationFrame(tick);
const hint = document.getElementById('hint');
if (!orbit && !Q.has('view') && !reel) { hint.style.opacity = 1; setTimeout(() => (hint.style.opacity = 0), 8000); }

window.__renderAt = async (t) => {
  if (t < simT) {
    simT = 0; shared.uDrift.value.set(0, 0);
    aim(VIEWS[view]?.p ?? VIEWS.avenue.p, VIEWS[view]?.t ?? VIEWS.avenue.t);
    revealDone = false;
    resetReveal(me.x, me.z);
    wind.current = windOn ? 1 : 0;
  }
  while (simT < t - 1e-6) step(Math.min(1 / 30, t - simT));
  frame();
};
window.__exportAudioWav = async (dur = TOUR_DURATION) => {
  const bytes = await renderOfflineWav(dur);
  return Array.from(bytes);
};
window.__ctx = { scene, camera, THREE, renderer };
window.__ready = true;
window.__setWind = (v) => setWind(v ? 1 : 0);
window.__check = () => ({
  errors,
  info: { render: post.info },
  view: orbit ? 'orbit' : reel ? `reel:${reel}` : view,
  t: +simT.toFixed(2),
  camera: { pos: camera.position.toArray().map((v) => +v.toFixed(2)), onLand: onLand(me.x, me.z) },
  objects: objects.length,
  painted: objects.filter((o) => o.p > 0.999).length,
});
