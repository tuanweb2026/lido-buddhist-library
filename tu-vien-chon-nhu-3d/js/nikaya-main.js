// 3D Ink-Wash Nikāya Guided Tour — 3D Chú Tiểu walking stele-by-stele synced with Thiền Tâm Đức narration & scrolling scroll panel.
import * as THREE from 'three';
import { InkPost, shared, setObj, flushObj } from './ink.js';
import { buildNikayaScene, objects } from './nikaya-scene.js';
import { NIKAYA_STELES } from './nikaya-data.js';
import { Music } from './audio.js';

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
const camera = new THREE.PerspectiveCamera(44, 1, 0.1, 1400);
camera.rotation.order = 'YXZ';
const post = new InkPost(renderer);

const world = buildNikayaScene();
const { scene, cards, sun, geese, gooseMats, monk } = world;
post.water = { material: world.wmat, y: 0 };

// Reveal all scene objects immediately cleanly
for (const o of objects) {
  o.p = 1;
  setObj(o.id, 1, o.y0, o.y1, o.order);
}
flushObj();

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

// ---------- Ambient Zen Music (soft bed beneath Thiền Tâm Đức voice) ----------
const bgMusic = new Music();
let bgMusicOn = true;
let voiceOn = true;

function startBgMusicSoft() {
  if (!bgMusicOn) return;
  bgMusic.start();
  if (bgMusic.master && bgMusic.ctx) {
    try {
      bgMusic.master.gain.setTargetAtTime(0.16, bgMusic.ctx.currentTime, 0.8);
    } catch {}
  }
}

// ---------- UI Elements ----------
const startOverlay = document.getElementById('startOverlay');
const startBtn = document.getElementById('startBtn');
const scrollPanel = document.getElementById('scrollPanel');
const scrollBadge = document.getElementById('scrollBadge');
const scrollTitle = document.getElementById('scrollTitle');
const scrollSub = document.getElementById('scrollSub');
const scrollViewport = document.getElementById('scrollViewport');
const scrollContent = document.getElementById('scrollContent');
const scrollFill = document.getElementById('scrollFill');
const scrollProgressBar = document.getElementById('scrollProgressBar');
const sourceLink = document.getElementById('sourceLink');
const teaFinaleCard = document.getElementById('teaFinaleCard');
const statusPill = document.getElementById('statusPill');
const playPauseBtn = document.getElementById('playPauseBtn');
const prevBtn = document.getElementById('prevBtn');
const nextBtn = document.getElementById('nextBtn');
const voiceBtn = document.getElementById('voiceBtn');
const musicBtn = document.getElementById('musicBtn');
const replayBtn = document.getElementById('replayBtn');
const chapterDotsWrap = document.getElementById('chapterDots');
const loadingEl = document.getElementById('loading');

// Build clickable chapter pills in the bottom dock
const chapterButtons = NIKAYA_STELES.map((st, idx) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'chap-pill';
  b.innerHTML = `<span class="chap-num">${st.index}</span><span class="chap-name">${st.title.replace('Kinh ', '').replace('Đại Tạng ', '').replace('Trọn Mạch Nikāya & Tách Trà An Lạc', 'Viên Mãn')}</span>`;
  b.title = `${st.index}. ${st.title} (${st.levelBadge})`;
  b.addEventListener('click', () => goToChapter(idx, true));
  chapterDotsWrap.appendChild(b);
  return b;
});

function updateChapterPills(activeIdx) {
  chapterButtons.forEach((b, i) => {
    b.classList.toggle('active', i === activeIdx);
    b.classList.toggle('done', i < activeIdx);
  });
}

// Render the top-to-bottom scrolling summary for a stele
let currentBlockEls = [];
function renderScrollChapter(st) {
  scrollBadge.textContent = st.levelBadge;
  scrollTitle.textContent = st.scrollHeading;
  scrollSub.textContent = st.scrollSub;
  sourceLink.href = st.sourceUrl;
  scrollContent.innerHTML = '';
  currentBlockEls = [];

  st.scrollBlocks.forEach((blk, idx) => {
    const div = document.createElement('div');
    div.className = 'scroll-block';
    div.dataset.idx = String(idx);
    let html = `<h4>${blk.heading}</h4>`;
    if (blk.body) html += `<p>${blk.body}</p>`;
    if (blk.items && blk.items.length) {
      html += '<ul>' + blk.items.map((it) => `<li>${it}</li>`).join('') + '</ul>';
    }
    div.innerHTML = html;
    scrollContent.appendChild(div);
    currentBlockEls.push(div);
  });

  // Reset scroll to top & unroll animation
  scrollViewport.scrollTop = 0;
  scrollProgressBar.style.width = '0%';
  scrollPanel.classList.remove('unrolled');
  requestAnimationFrame(() => scrollPanel.classList.add('unrolled'));
}

// Smoothly scroll the summary from top to bottom synced with narration progress u in [0, 1]
let userManualScrollUntil = 0;
scrollViewport.addEventListener('wheel', () => { userManualScrollUntil = performance.now() + 5000; }, { passive: true });
scrollViewport.addEventListener('touchstart', () => { userManualScrollUntil = performance.now() + 5000; }, { passive: true });

function syncScrollSummary(u) {
  const clamped = Math.max(0, Math.min(1, u));
  scrollProgressBar.style.width = `${(clamped * 100).toFixed(1)}%`;

  // Highlight active block smoothly from top to bottom
  if (currentBlockEls.length) {
    const activeIdx = Math.min(currentBlockEls.length - 1, Math.floor(clamped * currentBlockEls.length));
    currentBlockEls.forEach((el, i) => {
      el.classList.toggle('is-active', i === activeIdx);
      el.classList.toggle('is-read', i < activeIdx);
    });
  }

  // Smooth auto-scroll top -> bottom (gives a short initial hold at top so headline is easy to read)
  if (performance.now() > userManualScrollUntil) {
    const maxScroll = Math.max(0, scrollViewport.scrollHeight - scrollViewport.clientHeight);
    if (maxScroll > 2) {
      const scrollU = Math.max(0, Math.min(1, (clamped - 0.08) / 0.82));
      const targetTop = maxScroll * scrollU;
      scrollViewport.scrollTop += (targetTop - scrollViewport.scrollTop) * 0.08;
    }
  }
}

// ---------- Narration Audio Engine ----------
const voiceAudio = new Audio();
voiceAudio.preload = 'auto';
voiceAudio.crossOrigin = 'anonymous';
let voiceFallbackTimer = 0;
let voiceFallbackDuration = 28;
let audioPlayingChapter = -1;

// ---------- Tour State Machine ----------
// Phases: 'intro' | 'walking' | 'narrating' | 'pause_after' | 'finished'
const tour = {
  started: false,
  paused: false,
  phase: 'intro',
  chapterIdx: 0,
  phaseTime: 0,
  walkDuration: 3.4,
  monkStartPos: new THREE.Vector3(-8.0, 0.04, 26.8),
  monkPos: new THREE.Vector3(-8.0, 0.04, 26.8),
  monkYaw: Math.PI,
  camStartPos: new THREE.Vector3(-8.0, 2.05, 31.2),
  camStartLook: new THREE.Vector3(-8.0, 1.35, 19.0),
  camPos: new THREE.Vector3(-8.0, 2.05, 31.2),
  camLook: new THREE.Vector3(-8.0, 1.35, 19.0),
};

function shortestAngleDiff(from, to) {
  let d = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function stopVoice() {
  try {
    voiceAudio.pause();
    voiceAudio.currentTime = 0;
  } catch {}
  audioPlayingChapter = -1;
}

function startChapterNarration(idx) {
  const st = NIKAYA_STELES[idx];
  tour.phase = 'narrating';
  tour.phaseTime = 0;
  voiceFallbackTimer = 0;
  voiceFallbackDuration = Math.max(18, Math.round(st.ttsScript.length / 16));
  audioPlayingChapter = idx;
  statusPill.textContent = `🎙️ Thiền Tâm Đức đang giới thiệu Bia ${st.index}/7: ${st.title}`;
  scrollPanel.classList.add('visible');

  voiceAudio.src = st.audioUrl;
  voiceAudio.muted = !voiceOn;
  voiceAudio.volume = 1.0;
  voiceAudio.play().catch((err) => {
    console.warn('Voice autoplay fallback:', err);
  });
}

voiceAudio.addEventListener('ended', () => {
  if (tour.phase === 'narrating' && audioPlayingChapter === tour.chapterIdx) {
    syncScrollSummary(1);
    if (tour.chapterIdx >= NIKAYA_STELES.length - 1) {
      enterFinale();
    } else {
      tour.phase = 'pause_after';
      tour.phaseTime = 0;
      statusPill.textContent = '🪷 Chú Tiểu kính lễ và chuẩn bị bước sang Bia Đá tiếp theo…';
    }
  }
});

function enterFinale() {
  tour.phase = 'finished';
  tour.phaseTime = 0;
  statusPill.textContent = '🍵 Hành trình Kinh Nikāya viên mãn — Kính chúc quý vị thân tâm an lạc';
  teaFinaleCard.classList.add('visible');
}

function goToChapter(idx, instantWalk = false) {
  if (idx < 0 || idx >= NIKAYA_STELES.length) return;
  stopVoice();
  teaFinaleCard.classList.remove('visible');
  tour.started = true;
  tour.paused = false;
  playPauseBtn.textContent = '⏸️ Tạm dừng';
  startOverlay.classList.add('hidden');

  const st = NIKAYA_STELES[idx];
  tour.chapterIdx = idx;
  tour.phase = 'walking';
  tour.phaseTime = 0;
  tour.monkStartPos.copy(tour.monkPos);
  tour.camStartPos.copy(tour.camPos);
  tour.camStartLook.copy(tour.camLook);

  const dist = Math.hypot(st.monkStop[0] - tour.monkStartPos.x, st.monkStop[1] - tour.monkStartPos.z);
  tour.walkDuration = instantWalk
    ? Math.max(2.2, Math.min(4.2, dist / 1.85))
    : Math.max(2.8, Math.min(4.8, dist / 1.35));

  updateChapterPills(idx);
  renderScrollChapter(st);
  scrollPanel.classList.add('visible');
  statusPill.textContent = `🚶 Chú Tiểu đang bước tới Bia ${st.index}/7: ${st.title}…`;
  startBgMusicSoft();
}

// Button bindings
startBtn.addEventListener('click', () => {
  goToChapter(0, false);
});

playPauseBtn.addEventListener('click', () => {
  if (!tour.started) { goToChapter(0, false); return; }
  tour.paused = !tour.paused;
  if (tour.paused) {
    playPauseBtn.textContent = '▶️ Tiếp tục';
    try { voiceAudio.pause(); } catch {}
    statusPill.textContent = '⏸️ Đang tạm dừng — Bạn có thể đọc kỹ nội dung cuộn kinh';
  } else {
    playPauseBtn.textContent = '⏸️ Tạm dừng';
    if (tour.phase === 'narrating' && voiceAudio.src) {
      voiceAudio.play().catch(() => {});
      const st = NIKAYA_STELES[tour.chapterIdx];
      statusPill.textContent = `🎙️ Thiền Tâm Đức đang giới thiệu Bia ${st.index}/7: ${st.title}`;
    }
  }
});

prevBtn.addEventListener('click', () => {
  const prev = Math.max(0, tour.chapterIdx - 1);
  goToChapter(prev, true);
});
nextBtn.addEventListener('click', () => {
  const next = Math.min(NIKAYA_STELES.length - 1, tour.chapterIdx + 1);
  goToChapter(next, true);
});
replayBtn.addEventListener('click', () => {
  tour.monkPos.set(-8.0, 0.04, 26.8);
  tour.monkYaw = Math.PI;
  tour.camPos.set(-8.0, 2.05, 31.2);
  tour.camLook.set(-8.0, 1.35, 19.0);
  goToChapter(0, false);
});

voiceBtn.addEventListener('click', () => {
  voiceOn = !voiceOn;
  voiceAudio.muted = !voiceOn;
  voiceBtn.textContent = voiceOn ? '🎙️ Giọng đọc: Bật' : '🔇 Giọng đọc: Tắt';
});

musicBtn.addEventListener('click', () => {
  bgMusicOn = !bgMusicOn;
  if (bgMusicOn) {
    startBgMusicSoft();
    if (bgMusic.master && bgMusic.ctx) bgMusic.master.gain.setTargetAtTime(0.16, bgMusic.ctx.currentTime, 0.4);
  } else if (bgMusic.master && bgMusic.ctx) {
    bgMusic.master.gain.setTargetAtTime(0.0, bgMusic.ctx.currentTime, 0.4);
  }
  musicBtn.textContent = bgMusicOn ? '🎵 Nhạc thiền: Bật' : '🎵 Nhạc thiền: Tắt';
});

addEventListener('keydown', (e) => {
  if (e.code === 'Space') { e.preventDefault(); playPauseBtn.click(); }
  if (e.code === 'ArrowRight') nextBtn.click();
  if (e.code === 'ArrowLeft') prevBtn.click();
});

// ---------- Flying Geese & Atmospheric Life ----------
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

// ---------- Main Render & Choreography Loop ----------
let prevT = performance.now() / 1000;
let simT = 0;

function tick() {
  requestAnimationFrame(tick);
  const now = performance.now() / 1000;
  const dt = Math.min(0.08, Math.max(0.001, now - prevT));
  prevT = now;
  simT += dt;

  let monkWalking = false;
  let monkPraying = false;
  let monkBowing = 0;

  const st = NIKAYA_STELES[tour.chapterIdx];

  if (tour.phase === 'intro') {
    // Gentle serene idle sway at avenue entrance
    monkPraying = true;
    monkBowing = 0.12 + Math.sin(simT * 0.8) * 0.06;
    tour.camPos.set(-8.0 + Math.sin(simT * 0.25) * 0.65, 2.02 + Math.sin(simT * 0.4) * 0.06, 30.8);
    tour.camLook.set(-8.0, 1.32, 18.0);
  } else if (!tour.paused) {
    tour.phaseTime += dt;

    if (tour.phase === 'walking') {
      const u = Math.min(1, tour.phaseTime / tour.walkDuration);
      const e = easeInOutCubic(u);

      // Walk Chú Tiểu smoothly along avenue centerline arc toward stele stop
      const startX = tour.monkStartPos.x, startZ = tour.monkStartPos.z;
      const endX = st.monkStop[0], endZ = st.monkStop[1];
      const midX = -8.0; // stay centered along paved avenue during mid-stride
      const midZ = (startZ + endZ) * 0.5;
      const inv = 1 - e;
      const nx = inv * inv * startX + 2 * inv * e * midX + e * e * endX;
      const nz = inv * inv * startZ + 2 * inv * e * midZ + e * e * endZ;
      const dx = nx - tour.monkPos.x, dz = nz - tour.monkPos.z;
      if (Math.hypot(dx, dz) > 0.002) {
        const moveYaw = Math.atan2(dx, dz);
        tour.monkYaw += shortestAngleDiff(tour.monkYaw, moveYaw) * Math.min(1, dt * 6.5);
      }
      tour.monkPos.set(nx, 0.04, nz);
      monkWalking = u < 0.94;
      monkPraying = u >= 0.90;

      // Smoothly glide camera from previous framing to target stele framing
      const targetCam = new THREE.Vector3(...st.camPos);
      const targetLook = new THREE.Vector3(...st.camLook);
      tour.camPos.lerpVectors(tour.camStartPos, targetCam, e);
      tour.camLook.lerpVectors(tour.camStartLook, targetLook, e);

      if (u >= 1) {
        startChapterNarration(tour.chapterIdx);
      }
    } else if (tour.phase === 'narrating') {
      // First 2.1s: bow respectfully toward the stele; then smoothly turn 3/4 toward the viewer with joined palms!
      const facePt = (tour.phaseTime < 2.1 || !st.monkNarrateFace) ? st.monkFace : st.monkNarrateFace;
      const targetYaw = Math.atan2(facePt[0] - tour.monkPos.x, facePt[1] - tour.monkPos.z);
      tour.monkYaw += shortestAngleDiff(tour.monkYaw, targetYaw) * Math.min(1, dt * 3.6);
      monkWalking = false;
      monkPraying = true;

      // Respectful opening bow toward the Bia Đá during first 2.0s, then warm serene welcome bow
      if (tour.phaseTime < 2.0) {
        monkBowing = Math.sin((tour.phaseTime / 2.0) * Math.PI) * 0.85;
      } else {
        monkBowing = 0.06;
      }

      // Subtle cinematic breathing camera drift around stele framing
      const drift = Math.sin(tour.phaseTime * 0.22) * 0.16;
      const push = Math.min(0.28, tour.phaseTime * 0.012);
      const targetCam = new THREE.Vector3(st.camPos[0] + drift, st.camPos[1] + Math.sin(tour.phaseTime * 0.35) * 0.03, st.camPos[2] - push);
      tour.camPos.lerp(targetCam, Math.min(1, dt * 2.2));
      tour.camLook.lerp(new THREE.Vector3(...st.camLook), Math.min(1, dt * 2.2));

      // Sync scrolling summary with exact Thiền Tâm Đức audio progress
      let prog = 0;
      if (voiceAudio.duration && Number.isFinite(voiceAudio.duration) && voiceAudio.duration > 1 && !voiceAudio.paused) {
        prog = voiceAudio.currentTime / voiceAudio.duration;
      } else {
        voiceFallbackTimer += dt;
        prog = Math.min(1, voiceFallbackTimer / voiceFallbackDuration);
        if (voiceFallbackTimer >= voiceFallbackDuration) {
          if (tour.chapterIdx >= NIKAYA_STELES.length - 1) enterFinale();
          else { tour.phase = 'pause_after'; tour.phaseTime = 0; }
        }
      }
      syncScrollSummary(prog);
    } else if (tour.phase === 'pause_after') {
      monkPraying = true;
      monkBowing = Math.sin(Math.min(1, tour.phaseTime / 1.5) * Math.PI) * 0.72;
      if (tour.phaseTime >= 1.65) {
        goToChapter(tour.chapterIdx + 1, false);
      }
    } else if (tour.phase === 'finished') {
      // Gentle slow sanctuary panorama facing Chú Tiểu + Seated Statue + Bodhi Tree
      monkPraying = true;
      monkBowing = 0.18 + Math.sin(simT * 0.7) * 0.06;
      const ang = Math.sin(tour.phaseTime * 0.14) * 0.28;
      const targetCam = new THREE.Vector3(-5.6 + Math.sin(ang) * 1.4, 1.85, 3.8 + (1 - Math.cos(ang)) * 0.8);
      tour.camPos.lerp(targetCam, Math.min(1, dt * 1.5));
      tour.camLook.lerp(new THREE.Vector3(-8.2, 1.56, -1.6), Math.min(1, dt * 1.5));
    }
  } else {
    // Paused state: keep gentle living breath & breeze
    monkPraying = tour.phase !== 'walking';
  }

  // Apply monk transform & pose
  monk.root.position.copy(tour.monkPos);
  monk.root.rotation.y = tour.monkYaw;
  monk.update(dt, simT, { walking: monkWalking, praying: monkPraying, bowing: monkBowing, speed: 0.92 });

  // Apply camera transform
  camera.position.copy(tour.camPos);
  camera.lookAt(tour.camLook);

  // Update ink-wash uniforms & cards
  shared.uTime.value = simT;
  shared.uWind.value = 0.85;
  shared.uDrift.value.set(simT * 0.24, simT * 0.11);
  shared.uCam.value.copy(camera.position);
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  shared.uCamFwd.value.set(fwd.x, fwd.z).normalize();

  for (const m of cards) m.rotation.y = Math.atan2(camera.position.x - m.position.x, camera.position.z - m.position.z);
  sun.quaternion.copy(camera.quaternion);
  updateLife(simT);

  post.render(scene, camera);
}

// Expose debug helper for visual verification
window.__nikayaTour = {
  goToChapter,
  start: () => goToChapter(0, false),
  getState: () => ({ phase: tour.phase, chapterIdx: tour.chapterIdx, monkPos: tour.monkPos.toArray() }),
};

loadingEl.remove();
updateChapterPills(0);
renderScrollChapter(NIKAYA_STELES[0]);
tick();
