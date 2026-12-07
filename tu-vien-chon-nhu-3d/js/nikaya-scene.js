// 3D Ink-Wash Tu Viện Chơn Như scene tailored for the Nikāya Guided Tour with 3D Chú Tiểu & 7 Nikāya Steles.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  OBJ_N, inkMaterial, steleFaceMaterial, cardMaterial,
  leafMaterial, strokeMaterial, dotMaterial, petalMaterial, waterMaterial, sunMaterial, shoreX,
} from './ink.js';
import { constAttr, QuadBuf, DotBuf, StrokeBuf, shadeTree, bambooClump, tuft } from './flora.js';
import { rng, drawSteleFace, drawCanopyAtlas, drawLeafAtlas, drawBladeAtlas, drawStrokeAtlas, drawWashBlot, drawGroundMarks, drawMist, drawGooseAtlas, drawShrub } from './brush.js';
import { NIKAYA_STELES } from './nikaya-data.js';
import { createChuTieu } from './monk.js';

function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  return hash(ix, iy) + (hash(ix + 1, iy) - hash(ix, iy)) * ux + (hash(ix, iy + 1) - hash(ix, iy)) * uy
    + (hash(ix, iy) - hash(ix + 1, iy) - hash(ix, iy + 1) + hash(ix + 1, iy + 1)) * ux * uy;
}
function fbm(x, y, o = 4) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < o; i++) { s += a * vnoise(x, y); n += a; x = x * 2.03 + 1.7; y = y * 2.03 + 9.2; a *= 0.5; }
  return s / n;
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const PAV = { x: 8.5, z: -0.5, half: 5.8, h: 0.78 };
export const AREA = { x: -1.5, z: 9.0, r: 24.5 };

export function groundY(x, z) {
  const dx = Math.abs(x - PAV.x), dz = z - PAV.z;
  if (dx < PAV.half - 0.1 && Math.abs(dz) < PAV.half - 0.1) return PAV.h;
  if (dx < 2.45 && dz >= PAV.half - 0.1 && dz <= PAV.half + 1.45) {
    const t = Math.max(0, Math.min(1, (PAV.half + 1.45 - dz) / 1.55));
    return Math.ceil(t * 4) * (PAV.h / 4);
  }
  return 0;
}

export function onLand(x, z) { return x < shoreX(z) - 0.8; }

function roofY(u, v, o) {
  const ax = Math.max(0, (Math.abs(u) - o.ridge) / (1 - o.ridge)), az = Math.abs(v);
  const t = Math.max(ax, az), corner = Math.min(ax, az);
  return o.H * Math.pow(1 - t, o.p) + o.L * o.H * sstep(o.t0, 1, t) * (o.base + (1 - o.base) * Math.pow(corner, o.q));
}
function roofGeometry(w, d, o, n = 36, thick = 0.12) {
  const pos = [], idx = (i, j) => j * (n + 1) + i;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const u = (i / n) * 2 - 1, v = (j / n) * 2 - 1;
    pos.push([(u * w) / 2, roofY(u, v, o), (v * d) / 2]);
  }
  const tri = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = idx(i, j), b = idx(i + 1, j), c = idx(i, j + 1), e = idx(i + 1, j + 1);
    const uc = ((i + 0.5) / n) * 2 - 1, vc = ((j + 0.5) / n) * 2 - 1;
    if (uc * vc > 0) tri.push([a, c, e], [a, e, b]); else tri.push([a, c, b], [b, c, e]);
  }
  const make = (flip, dy) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos.flatMap((p) => [p[0], p[1] + dy, p[2]]), 3));
    g.setIndex(tri.flatMap((t) => (flip ? [t[0], t[2], t[1]] : t)));
    g.computeVertexNormals();
    return g.toNonIndexed();
  };
  const top = make(false, 0), bot = make(true, -thick);
  const ring = [];
  for (let i = 0; i < n; i++) ring.push(idx(i, 0));
  for (let j = 0; j < n; j++) ring.push(idx(n, j));
  for (let i = n; i > 0; i--) ring.push(idx(i, n));
  for (let j = n; j > 0; j--) ring.push(idx(0, j));
  const f = [];
  for (let k = 0; k < ring.length; k++) {
    const p = pos[ring[k]], q = pos[ring[(k + 1) % ring.length]];
    const P = [p[0], p[1], p[2]], Q = [q[0], q[1], q[2]], Pb = [p[0], p[1] - thick, p[2]], Qb = [q[0], q[1] - thick, q[2]];
    f.push(...P, ...Pb, ...Q, ...Q, ...Pb, ...Qb, ...P, ...Q, ...Pb, ...Q, ...Qb, ...Pb);
  }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.Float32BufferAttribute(f, 3));
  fg.computeVertexNormals();
  return mergeGeometries([top, bot, fg]);
}
function hipCurves(w, d, o, s0) {
  const out = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const pts = [];
    for (let k = 0; k <= 14; k++) {
      const s = s0 + ((1 - s0) * k) / 14;
      pts.push(new THREE.Vector3((sx * s * w) / 2, roofY(s, s, o) + 0.04, (sz * s * d) / 2));
    }
    pts.push(new THREE.Vector3((sx * 1.03 * w) / 2, roofY(1, 1, o) + 0.14, (sz * 1.03 * d) / 2));
    out.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.055, 6, false));
  }
  return out;
}
function hillsGeometry(W, D, n, Hmin, Hmax, seed) {
  const r = rng(seed);
  const humps = [];
  for (let i = 0; i < n; i++) humps.push({ x: (r() - 0.5) * W * 0.9, z: (r() - 0.5) * D * 0.5, r: W / n * (0.8 + r() * 0.8), H: Hmin + r() * (Hmax - Hmin) });
  const g = new THREE.PlaneGeometry(W, D, Math.round(W / 3.5), Math.round(D / 3.5));
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    let h = 0;
    for (const k of humps) {
      const d = Math.hypot((x - k.x) / k.r, (z - k.z) / (k.r * 0.7));
      h = Math.max(h, k.H * Math.exp(-d * d * 1.6) * (0.9 + 0.2 * fbm(x * 0.02 + seed, z * 0.02, 3)));
    }
    p.setY(i, h - 2.5);
  }
  g.computeVertexNormals();
  return g;
}

export const objects = [];
export function newObj(name, kind, cx, cz, order = 1) {
  const o = { id: objects.length, name, kind, cx, cz, y0: 1e9, y1: -1e9, order, p: 1, target: 1, start: 0 };
  objects.push(o);
  return o;
}
newObj('always', 'always', 0, 0);
objects[0].y0 = -100; objects[0].y1 = 1000;

export function buildNikayaScene() {
  const scene = new THREE.Scene();
  const parts = new Map();
  let cur = objects[0];
  const grow = (o, geo) => { geo.computeBoundingBox(); const b = geo.boundingBox; o.y0 = Math.min(o.y0, b.min.y); o.y1 = Math.max(o.y1, b.max.y); };
  const add = (key, g, obj = cur, phase = 0) => {
    if (typeof obj === 'number') obj = objects[obj];
    let geo = g.index ? g.toNonIndexed() : g;
    if (geo.getAttribute('uv')) geo.deleteAttribute('uv');
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    if (!geo.getAttribute('aSway')) constAttr(geo, 'aSway', 0);
    constAttr(geo, 'aObj', obj.id);
    constAttr(geo, 'aPhase', phase);
    grow(obj, geo);
    if (!parts.has(key)) parts.set(key, []);
    parts.get(key).push(geo);
  };
  const box = (key, w, h, d, x, y, z, ry = 0, obj = cur) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    add(key, g, obj);
  };
  const cyl = (key, r0, r1, h, x, y, z, seg = 10, obj = cur) => {
    const g = new THREE.CylinderGeometry(r1, r0, h, seg);
    g.translate(x, y + h / 2, z);
    add(key, g, obj);
  };

  const rnd = rng(2027);
  const colliders = [];
  const texLoader = new THREE.TextureLoader();
  const loadInkTex = (url) => { const t = texLoader.load(url); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return t; };
  const cards = [];

  const addPlaque = (spec, w, h, x, y, z, ry, obj) => {
    const tex = new THREE.CanvasTexture(drawSteleFace(spec));
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = 4;
    const g = new THREE.PlaneGeometry(w, h);
    g.rotateY(ry);
    g.translate(x, y, z);
    constAttr(g, 'aSway', 0);
    constAttr(g, 'aObj', obj.id);
    constAttr(g, 'aPhase', 0);
    grow(obj, g);
    scene.add(new THREE.Mesh(g, steleFaceMaterial(tex)));
  };

  // =========================================================================
  // 1. KHU MỘ TRƯỞNG LÃO (MEMORIAL PAVILION)
  // =========================================================================
  const pavObj = newObj('pavilion', 'near', PAV.x, PAV.z, -1);
  cur = pavObj;
  {
    const px = PAV.x, pz = PAV.z, H = PAV.half, py = PAV.h;
    box('stoneBase', H * 2, py - 0.08, H * 2, px, (py - 0.08) / 2, pz);
    box('terraceTile', H * 2 + 0.12, 0.1, H * 2 + 0.12, px, py - 0.04, pz);
    box('terraceTile', 11.4, 0.05, 8.6, px, 0.025, pz + H + 4.3);
    for (let i = 0; i < 4; i++) {
      const sh = (py / 4) * (4 - i);
      box('terraceTile', 4.7, sh, 0.42, px, sh / 2, pz + H + 0.21 + i * 0.36);
    }
    const R = H - 0.22;
    const balProf = [
      [0.065, 0], [0.065, 0.07], [0.04, 0.12], [0.058, 0.23],
      [0.036, 0.36], [0.052, 0.44], [0.062, 0.50],
    ].map(([a, b]) => new THREE.Vector2(a, b));
    const balGeoBase = new THREE.LatheGeometry(balProf, 8);
    const addBaluster = (bx, bz) => { add('wallWhite', balGeoBase.clone().translate(bx, py + 0.1, bz)); };
    const addPost = (bx, bz) => {
      box('stoneBase', 0.22, 0.68, 0.22, bx, py + 0.34, bz);
      box('granite', 0.26, 0.08, 0.26, bx, py + 0.71, bz);
    };
    box('stoneBase', R * 2 + 0.2, 0.12, 0.2, px, py + 0.06, pz - R);
    box('wallWhite', R * 2 + 0.2, 0.09, 0.22, px, py + 0.63, pz - R);
    for (const sx of [-1, 1]) {
      box('stoneBase', 0.2, 0.12, R * 2 + 0.2, px + sx * R, py + 0.06, pz);
      box('wallWhite', 0.22, 0.09, R * 2 + 0.2, px + sx * R, py + 0.63, pz);
      const len = R - 2.38;
      box('stoneBase', len, 0.12, 0.2, px + sx * (2.38 + len / 2), py + 0.06, pz + R);
      box('wallWhite', len, 0.09, 0.22, px + sx * (2.38 + len / 2), py + 0.63, pz + R);
      addPost(px + sx * 2.38, pz + R);
      addPost(px + sx * R, pz + R);
      addPost(px + sx * R, pz - R);
      addPost(px + sx * R, pz);
    }
    addPost(px, pz - R);
    for (let t = -R + 0.42; t <= R - 0.4; t += 0.42) {
      addBaluster(px + t, pz - R);
      addBaluster(px - R, pz + t);
      addBaluster(px + R, pz + t);
      if (Math.abs(t) > 2.6 && Math.abs(t) < R - 0.3) addBaluster(px + t, pz + R);
    }
    const colD = 2.65, colH = 3.55;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const cx = px + sx * colD, cz = pz + sz * colD;
      box('granite', 0.56, 0.72, 0.56, cx, py + 0.36, cz);
      box('granite', 0.64, 0.1, 0.64, cx, py + 0.05, cz);
      cyl('wallWhite', 0.21, 0.18, colH - 0.72, cx, py + 0.72, cz, 12);
      cyl('wallWhite', 0.22, 0.26, 0.18, cx, py + colH - 0.14, cz, 12);
    }
    const beamY = py + colH + 0.08;
    box('wallWhite', colD * 2 + 0.45, 0.28, 0.3, px, beamY, pz + colD);
    box('wallWhite', colD * 2 + 0.45, 0.28, 0.3, px, beamY, pz - colD);
    box('wallWhite', 0.3, 0.28, colD * 2 + 0.45, px + colD, beamY, pz);
    box('wallWhite', 0.3, 0.28, colD * 2 + 0.45, px - colD, beamY, pz);
    const roofSpec = { H: 1.85, p: 1.45, L: 0.22, t0: 0.68, q: 3.5, base: 0.15, ridge: 0.02 };
    const eaveY = beamY + 0.16;
    add('roof', roofGeometry(7.9, 7.9, roofSpec, 36, 0.13).translate(px, eaveY, pz));
    hipCurves(7.9, 7.9, roofSpec, 0.04).forEach((g) => add('hip', g.translate(px, eaveY, pz)));
    const apexY = eaveY + roofSpec.H;
    cyl('wallWhite', 0.18, 0.12, 0.28, px, apexY - 0.08, pz, 8);
    cyl('wallWhite', 0.14, 0.02, 0.22, px, apexY + 0.2, pz, 8);

    box('granite', 3.05, 0.18, 1.72, px, py + 0.09, pz);
    box('granite', 2.75, 0.18, 1.44, px, py + 0.27, pz);
    box('granite', 2.48, 0.72, 1.18, px, py + 0.72, pz);
    const ty = py + 1.08;
    const recMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 0.62), cardMaterial(loadInkTex('./assets/statue_reclining.png'), 0.82, 0.70, 0, 0));
    recMesh.position.set(px, ty + 0.30, pz);
    constAttr(recMesh.geometry, 'aObj', pavObj.id);
    constAttr(recMesh.geometry, 'aSway', 0);
    constAttr(recMesh.geometry, 'aPhase', 0);
    scene.add(recMesh);
  }

  // =========================================================================
  // 2. MONASTIC HALL (NHÀ TU VIỆN) IN BACKGROUND
  // =========================================================================
  {
    const mx = PAV.x, mz = -19.5;
    const o = newObj('hall', 'far', mx, mz, -1);
    cur = o;
    box('stoneBase', 18.5, 0.35, 6.2, mx, 0.175, mz);
    box('wallWhite', 17.8, 3.2, 5.4, mx, 1.95, mz);
    for (let wx = -6.8; wx <= 6.81; wx += 2.7) box('granite', 1.15, 1.55, 0.1, mx + wx, 2.05, mz + 2.72);
    box('granite', 2.0, 2.2, 0.14, mx, 1.45, mz + 2.72);
    const rHall = { H: 1.75, p: 1.15, L: 0.06, t0: 0.8, q: 2, base: 0.2, ridge: 0.58 };
    add('roof', roofGeometry(19.6, 7.2, rHall, 24, 0.12).translate(mx, 3.55, mz), o);
  }

  // =========================================================================
  // 3. SACRED NIKĀYA STELE AVENUE (CON ĐƯỜNG BIA ĐÁ KINH NIKĀYA)
  // =========================================================================
  const pathsObj = newObj('paths', 'far', -8, 12, 1);
  cur = pathsObj;
  box('terraceTile', 5.2, 0.04, 34.0, -8.0, 0.02, 13.5);
  box('terraceTile', 16.5, 0.04, 4.2, -0.5, 0.02, 11.2);

  // Carved Stone Guardian Lions at avenue entrance
  const addLion = (name, lx, lz, ry) => {
    const o = newObj(name, 'near', lx, lz, -1);
    cur = o;
    box('stoneBase', 1.05, 0.26, 1.38, lx, 0.13, lz, ry, o);
    const mk = (geo, tx, ty, tz) => {
      const c = geo.clone();
      c.translate(tx, ty, tz); c.rotateY(ry); c.translate(lx, 0.26, lz);
      add('statueStone', c, o);
    };
    mk(new THREE.SphereGeometry(0.32, 12, 10).scale(0.95, 0.85, 1.35), 0, 0.30, -0.15);
    mk(new THREE.SphereGeometry(0.30, 12, 10).scale(0.95, 1.15, 0.95), 0, 0.66, 0.18);
    mk(new THREE.SphereGeometry(0.24, 12, 10).scale(1.0, 0.96, 1.05), 0, 0.96, 0.26);
    mk(new THREE.SphereGeometry(0.16, 10, 8).scale(1.0, 0.72, 0.85), 0, 0.90, 0.42);
    mk(new THREE.TorusGeometry(0.22, 0.075, 8, 14), 0, 0.95, 0.20);
    for (const sx of [-0.18, 0.18]) {
      mk(new THREE.CylinderGeometry(0.08, 0.09, 0.56, 8), sx, 0.34, 0.36);
      mk(new THREE.SphereGeometry(0.11, 8, 6).scale(1, 0.6, 1.3), sx, 0.07, 0.44);
    }
  };
  addLion('lion_left', -10.6, 24.4, Math.PI * 0.5);
  addLion('lion_right', -5.4, 24.4, -Math.PI * 0.5);

  // 7 Engraved Nikāya Stone Steles along the Avenue (ordered from foundational to advanced)
  const dots = new DotBuf();
  NIKAYA_STELES.forEach((st, idx) => {
    const [sx, sz] = st.pos;
    const ry = st.ry;
    const o = newObj(`nikaya_stele_${idx}`, 'near', sx, sz, -1);
    cur = o;
    box('stoneBase', 1.62, 0.22, 0.92, sx, 0.11, sz, ry);
    box('stoneBase', 1.34, 0.42, 0.68, sx, 0.43, sz, ry);
    box('marbleFrame', 1.26, 1.62, 0.22, sx, 1.44, sz, ry);
    const nx = Math.sin(ry) * 0.125, nz = Math.cos(ry) * 0.125;
    addPlaque({
      title: st.steleTitle,
      subtitle: st.steleSub,
      lines: st.steleLines,
      sig: `Bia ${st.index}/7 · Đại Tạng Nikāya`,
      width: 768, height: 1024, seed: 300 + idx * 17,
    }, 1.08, 1.40, sx + nx, 1.44, sz + nz, ry, o);
    // Subtle cinnabar lotus blossom beside each stele pedestal
    const lx = sx + Math.sin(ry) * 0.62 + Math.cos(ry) * (st.side < 0 ? 0.56 : -0.56);
    const lz = sz + Math.cos(ry) * 0.62 - Math.sin(ry) * (st.side < 0 ? 0.56 : -0.56);
    cyl('granite', 0.14, 0.16, 0.28, lx, 0.02, lz, 10, o);
    dots.add(new THREE.Vector3(lx, 0.36, lz), 0.16, 0.92, 0.02, o.id, 0.05, idx * 1.4, 0.95, 1);
  });

  // =========================================================================
  // 4. SEATED MEDITATION STATUE under the Bodhi Tree at (-8, 0, -2.5)
  // =========================================================================
  {
    const sx = -8.0, sz = -2.5;
    const o = newObj('seated_statue', 'near', sx, sz, -1);
    cur = o;
    box('stoneBase', 2.25, 0.34, 2.25, sx, 0.17, sz);
    box('terraceTile', 2.30, 0.06, 2.30, sx, 0.36, sz);
    box('stoneBase', 1.68, 0.96, 1.68, sx, 0.87, sz);
    box('terraceTile', 1.74, 0.06, 1.74, sx, 1.37, sz);
    const seatMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.68, 1.55), cardMaterial(loadInkTex('./assets/statue_seated.png'), 0.82, 0.70, 0, 0));
    seatMesh.position.set(sx, 1.40 + 1.55 / 2 - 0.04, sz);
    constAttr(seatMesh.geometry, 'aObj', o.id);
    constAttr(seatMesh.geometry, 'aSway', 0);
    constAttr(seatMesh.geometry, 'aPhase', 0);
    o.y0 = 0; o.y1 = 3.0;
    scene.add(seatMesh);
    cards.push(seatMesh);
  }

  // =========================================================================
  // 5. STANDING ALMS-BOWL STATUE at (-16.2, 0, 7.5)
  // =========================================================================
  {
    const sx = -16.2, sz = 7.5, ry = Math.PI * 0.42;
    const o = newObj('standing_statue', 'near', sx, sz, -1);
    cur = o;
    box('stoneBase', 1.85, 0.52, 1.85, sx, 0.26, sz, ry);
    box('terraceTile', 1.92, 0.06, 1.92, sx, 0.54, sz, ry);
    const standMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 2.16), cardMaterial(loadInkTex('./assets/statue_standing.png'), 0.82, 0.70, 0, 0));
    standMesh.position.set(sx, 0.57 + 2.16 / 2 - 0.04, sz);
    constAttr(standMesh.geometry, 'aObj', o.id);
    constAttr(standMesh.geometry, 'aSway', 0);
    constAttr(standMesh.geometry, 'aPhase', 0);
    o.y0 = 0; o.y1 = 2.8;
    scene.add(standMesh);
    cards.push(standMesh);
  }

  // =========================================================================
  // 6. TREES, BODHI CANOPY, BAMBOO, GRASS & EASTERN LOTUS POND
  // =========================================================================
  const leaves = new QuadBuf(), canopy = new QuadBuf(), blades = new QuadBuf(), washes = new QuadBuf(), strokes = new StrokeBuf(), petals = [];
  const groundWash = (name, x, z, w) => {
    const o = newObj(name, 'ground', x, z, 1);
    const y = 0.04;
    washes.strip([[new THREE.Vector3(x, y, z - w * 0.4), 0, 0], [new THREE.Vector3(x, y, z + w * 0.4), 1, 0]], new THREE.Vector3(1, 0, 0), w * 0.5, 0, 1, 0.85, o.id, 0, 0, 1);
    o.y0 = y - 0.1; o.y1 = y + 0.1;
  };

  // Bodhi Tree sheltering the Seated Meditation Statue
  {
    const o = newObj('bodhi_tree', 'near', -8.0, -5.4, 1);
    shadeTree(-8.0, -5.4, 0, 777, strokes, canopy, dots, o.id, { height: 7.6, spread: 3.5, r0: 0.24, bodhi: true });
    groundWash('bodhi_wash', -8.0, -5.4, 5.2);
    o.y0 = 0; o.y1 = 9;
  }

  // Garden Shade Trees placed clear of all 7 Nikāya stele sightlines
  const TREES = [
    [-14.2, 23.0, 8.6, 2.5], [-1.8, 23.0, 8.4, 2.4],
    [-14.2, 15.2, 9.0, 2.6], [-1.8, 14.8, 8.8, 2.5],
    [-14.2, 7.2, 8.5, 2.5],  [-1.8, 6.2, 8.2, 2.4],
    [-14.5, -1.2, 8.6, 2.6], [-19.0, 11.5, 9.0, 2.9], [-19.0, 3.0, 8.4, 2.7],
    [1.6, 18.8, 8.6, 2.6],   [17.6, 8.5, 8.8, 2.6],   [17.5, 1.5, 8.6, 2.6],
    [17.2, -5.8, 8.5, 2.7],  [1.5, -7.2, 8.6, 2.7],   [-14.2, -7.8, 8.8, 2.9],
  ];
  TREES.forEach(([x, z, h, sp], i) => {
    const o = newObj(`tree_${i}`, 'near', x, z, 1);
    shadeTree(x, z, 0, 300 + i * 29, strokes, canopy, dots, o.id, { height: h, spread: sp, r0: 0.16, bodhi: i % 4 === 0 });
    groundWash(`tree_wash_${i}`, x, z, 3.8);
    o.y0 = 0; o.y1 = h + 1;
    for (let k = 0; k < 5; k++) petals.push(x + (rnd() - 0.5) * sp, 3.5 + rnd() * 3.5, z + (rnd() - 0.5) * sp, o.id);
  });

  // Bamboo clumps framing the avenue & rear garden
  [{ x: 16.2, z: -10.5, n: 4 }, { x: -1.2, z: -11.5, n: 4 }, { x: -18.5, z: -3.5, n: 3 }, { x: -13.6, z: 18.5, n: 3 }, { x: -2.2, z: 10.8, n: 3 }].forEach((cl, i) => {
    const o = newObj(`bamboo_${i}`, 'near', cl.x, cl.z, 1);
    bambooClump(cl.x, cl.z, () => 0, cl.n, 500 + i * 19, add, leaves, o.id);
    o.y0 = 0; o.y1 = 9;
  });

  // Grass tufts & reeds
  for (let i = 0; i < 32; i++) {
    const x = -20 + rnd() * 38, z = -12 + rnd() * 38;
    if (!onLand(x, z) || (Math.abs(x - PAV.x) < PAV.half + 1 && Math.abs(z - PAV.z) < PAV.half + 1)) continue;
    if (Math.abs(x + 8) < 3.6 && z > -2 && z < 28) continue;
    const o = newObj(`grass_${i}`, 'near', x, z, 1);
    tuft(x, z, 0, 600 + i, blades, o.id, { n: 6, h: 0.32, hVar: 0.25 });
    o.y0 = 0; o.y1 = 0.7;
  }
  for (let z = -14; z < 26; z += 1.8) {
    const sx = shoreX(z);
    const o = newObj(`reed_${z}`, 'near', sx, z, 1);
    tuft(sx - 0.2, z, 0, 900 + Math.round(z * 10), blades, o.id, { n: 8, h: 0.85, hVar: 0.7, spread: 0.45, sway: 0.45, width: 0.032 });
    o.y0 = 0; o.y1 = 1.6;
  }

  // Eastern Lotus Pond
  const waterObj = newObj('water', 'far', 40, 6, 1);
  const wmat = waterMaterial(waterObj.id);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(180, 180, 1, 1).rotateX(-Math.PI / 2).translate(105, 0, 12), wmat);
  constAttr(water.geometry, 'aObj', waterObj.id); constAttr(water.geometry, 'aSway', 0); constAttr(water.geometry, 'aPhase', 0);
  waterObj.y0 = -0.1; waterObj.y1 = 0.1;
  scene.add(water);
  const lotusObj = newObj('lotus', 'near', 25, 2, 1);
  cur = lotusObj;
  for (let i = 0; i < 18; i++) {
    const lz = -6 + rnd() * 20, lx = shoreX(lz) + 1.4 + rnd() * 5.2;
    cyl('lotusPad', 0.26, 0.28, 0.02, lx, 0.01, lz, 12, lotusObj);
    if (i % 3 === 0) dots.add(new THREE.Vector3(lx, 0.24, lz), 0.18, 0.92, 0.02, lotusObj.id, 0.08, i * 1.3, 0.95, 1);
  }
  lotusObj.y0 = 0; lotusObj.y1 = 0.5;

  // Ground plane
  add('ground', new THREE.PlaneGeometry(900, 900, 1, 1).rotateX(-Math.PI / 2).translate(0, -0.02, 0), objects[0]);

  // Sun & Far Misty Mountains
  const sunObj = newObj('sun', 'far', 72, -165, 1);
  const sun = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), sunMaterial(sunObj.id));
  sun.position.set(72, 23, -165);
  constAttr(sun.geometry, 'aObj', sunObj.id); constAttr(sun.geometry, 'aSway', 0); constAttr(sun.geometry, 'aPhase', 0);
  sunObj.y0 = 11; sunObj.y1 = 35;
  scene.add(sun);

  [
    { name: 'hills_n', W: 280, D: 100, n: 6, H0: 14, H1: 32, x: -35, z: -135, seed: 14, base: 0.26, yfade: [-2, 18] },
    { name: 'hills_e', W: 260, D: 95, n: 5, H0: 12, H1: 28, x: 115, z: -105, seed: 27, base: 0.22, yfade: [-2, 16] },
    { name: 'hills_w', W: 220, D: 90, n: 5, H0: 10, H1: 24, x: -120, z: -75, seed: 39, base: 0.25, yfade: [-2, 15] },
  ].forEach((h) => {
    const o = newObj(h.name, 'far', h.x, h.z, 1);
    const g = hillsGeometry(h.W, h.D, h.n, h.H0, h.H1, h.seed).translate(h.x, 0, h.z);
    constAttr(g, 'aObj', o.id); constAttr(g, 'aSway', 0); constAttr(g, 'aPhase', 0);
    grow(o, g);
    scene.add(new THREE.Mesh(g, inkMaterial({
      id: 24, base: h.base, line: 0.25, dry: 0.65, along: 0.05, across: 0.04, type: 2,
      under: 0, mist: 1.0, ridge: 0.45, dissolve: 0.75, lost: 0.9, yfade: h.yfade, range: [0.2, 1.3],
    })));
  });

  const tex2d = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t; };
  const shrubTex = [0, 1, 2].map((i) => tex2d(drawShrub(60 + i)));
  const markTex = [0, 1, 2].map((i) => tex2d(drawGroundMarks(90 + i)));
  const mistTex = tex2d(drawMist(120));

  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, rad = 26 + (i % 3) * 6;
    const x = AREA.x + Math.cos(a) * rad, z = AREA.z + Math.sin(a) * rad;
    if (!onLand(x - 1.5, z)) continue;
    const o = newObj(`shrub_${i}`, 'ground', x, z, 1);
    const mat = cardMaterial(shrubTex[i % 3], 0.52 + (i % 2) * 0.14, 0.85, 0.18, 0.08);
    mat.uniforms.uNearFade.value = 1;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.8).translate(0, 0.9, 0), mat);
    mesh.position.set(x, 0, z);
    constAttr(mesh.geometry, 'aObj', o.id); constAttr(mesh.geometry, 'aSway', 0); constAttr(mesh.geometry, 'aPhase', 0);
    o.y0 = 0; o.y1 = 1.8;
    scene.add(mesh); cards.push(mesh);
  }
  for (let i = 0; i < 6; i++) {
    const x = -12 + rnd() * 34, z = -12 + rnd() * 34;
    if (Math.abs(x + 8) < 4.0 || Math.abs(x - PAV.x) < 7) continue;
    const o = newObj(`mark_${i}`, 'ground', x, z, 1);
    const mat = cardMaterial(markTex[i % 3], 0.45, 0.7, 0);
    mat.uniforms.uNearFade.value = 1;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2).translate(x, 0.03, z), mat);
    constAttr(mesh.geometry, 'aObj', o.id); constAttr(mesh.geometry, 'aSway', 0); constAttr(mesh.geometry, 'aPhase', 0);
    o.y0 = 0; o.y1 = 0.1;
    scene.add(mesh);
  }
  [[-25, 3, -95, 58, 13], [45, 3, -100, 66, 14], [12, 4, -75, 48, 10]].forEach(([x, y, z, w, h], i) => {
    const o = newObj(`mist_${i}`, 'far', x, z, 1);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), cardMaterial(mistTex, 0, 0, 0, 0.4));
    mesh.position.set(x, y, z);
    mesh.userData.noRefl = true;
    constAttr(mesh.geometry, 'aObj', o.id); constAttr(mesh.geometry, 'aSway', 0); constAttr(mesh.geometry, 'aPhase', 0);
    o.y0 = y - h / 2; o.y1 = y + h / 2;
    scene.add(mesh); cards.push(mesh);
  });

  // Geese gliding calmly in the sky
  const gooseAtlas = drawGooseAtlas(55);
  const gooseMats = [0, 1, 2].map((i) => {
    const t = tex2d(gooseAtlas);
    t.repeat.set(1 / 3, 1); t.offset.set(i / 3, 0);
    return cardMaterial(t, 0.92, 0.55, 0, 0);
  });
  const geese = Array.from({ length: 7 }, () => {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.75), gooseMats[0]);
    g.userData.noRefl = true;
    constAttr(g.geometry, 'aObj', 0); constAttr(g.geometry, 'aSway', 0); constAttr(g.geometry, 'aPhase', 0);
    scene.add(g);
    return g;
  });

  const MATS = {
    stoneBase:   inkMaterial({ id: 2,  base: 0.58, line: 1.05, dry: 0.42, along: 1.6, across: 2.2, type: 2, cun: 0.45, range: [0.22, 1.45] }),
    terraceTile: inkMaterial({ id: 3,  base: 0.16, line: 0.65, dry: 0.35, along: 0.9, across: 0.9, type: 1, under: 0.1, range: [0.06, 1.1] }),
    wallWhite:   inkMaterial({ id: 4,  base: 0.22, line: 1.0,  dry: 0.42, along: 0.7, across: 2.8, type: 0, under: 0.75, range: [0.05, 1.05] }),
    granite:     inkMaterial({ id: 5,  base: 0.80, line: 1.0,  dry: 0.25, along: 1.2, across: 2.0, type: 2, range: [0.40, 1.45] }),
    marbleFrame: inkMaterial({ id: 6,  base: 0.54, line: 0.95, dry: 0.35, along: 1.8, across: 1.8, type: 2, range: [0.25, 1.35] }),
    roof:        inkMaterial({ id: 7,  base: 0.66, line: 1.05, dry: 0.35, along: 2.2, across: 7.0, type: 3, under: 0.88, pool: [PAV.x, PAV.z, 1, 0], range: [0.22, 1.48] }),
    hip:         inkMaterial({ id: 8,  base: 0.82, line: 1.05, dry: 0.22, along: 1.5, across: 5.0, type: 0, range: [0.35, 1.4] }),
    statueStone: inkMaterial({ id: 9,  base: 0.42, line: 1.1,  dry: 0.28, along: 1.4, across: 1.8, type: 2, post: 0.38, range: [0.14, 1.38] }),
    lotusPad:    inkMaterial({ id: 11, base: 0.65, line: 0.7,  dry: 0.3,  type: 1, under: 0 }),
    bamboo:      inkMaterial({ id: 12, base: 0.88, line: 0.9,  dry: 0.25, along: 0.5, across: 14, range: [0.4, 1.3] }),
    node:        inkMaterial({ id: 13, base: 1.0,  line: 0.6,  dry: 0 }),
    twig:        inkMaterial({ id: 14, base: 0.92, line: 0.6,  dry: 0.2 }),
    ground:      inkMaterial({ id: 15, base: 0.08, line: 0.0,  dry: 0.7,  along: 0.08, across: 0.08, type: 1, blank: 0.78, under: 0 }),
  };

  for (const [k, geos] of parts) {
    const merged = mergeGeometries(geos, false);
    const m = new THREE.Mesh(merged, MATS[k]);
    m.name = k;
    scene.add(m);
  }

  const addBuf = (name, buf, mat, noRefl = false) => {
    if ((buf.pos && !buf.pos.length) || (buf.c && !buf.c.length)) return;
    const m = new THREE.Mesh(buf.geometry(), mat);
    m.name = name;
    if (noRefl) m.userData.noRefl = true;
    scene.add(m);
  };
  addBuf('strokes', strokes, strokeMaterial(tex2d(drawStrokeAtlas(71))));
  addBuf('canopy', canopy, leafMaterial(tex2d(drawCanopyAtlas(82)), 0.92, 0.022));
  addBuf('leaves', leaves, leafMaterial(tex2d(drawLeafAtlas(43)), 0.92, 0.026));
  addBuf('blades', blades, leafMaterial(tex2d(drawBladeAtlas(64)), 0.9, 0.018));
  {
    const wm = leafMaterial(tex2d(drawWashBlot(91)), 0.85, 0);
    wm.uniforms.uNearFade.value = 1;
    addBuf('washes', washes, wm, true);
  }
  {
    const pts = new THREE.Points(dots.geometry(), dotMaterial());
    pts.name = 'dots';
    scene.add(pts);
  }
  if (petals.length) {
    const pg = new THREE.BufferGeometry();
    const pos = [], obj = [], sw = [], ph = [], sd = [];
    for (let i = 0; i < petals.length; i += 4) {
      pos.push(petals[i], petals[i + 1], petals[i + 2]);
      obj.push(petals[i + 3]); sw.push(0); ph.push(i); sd.push(rnd());
    }
    pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    pg.setAttribute('aObj', new THREE.Float32BufferAttribute(obj, 1));
    pg.setAttribute('aSway', new THREE.Float32BufferAttribute(sw, 1));
    pg.setAttribute('aPhase', new THREE.Float32BufferAttribute(ph, 1));
    pg.setAttribute('aSeed', new THREE.Float32BufferAttribute(sd, 1));
    scene.add(new THREE.Points(pg, petalMaterial(0)));
  }

  // Spawn 3D Ink-Wash Chú Tiểu at the Avenue Entrance
  const monk = createChuTieu();
  monk.root.position.set(-8.0, 0.04, 26.8);
  monk.root.rotation.y = Math.PI; // Facing North (-Z) into the sacred avenue
  scene.add(monk.root);

  if (objects.length > OBJ_N) throw new Error(`objects (${objects.length}) > OBJ_N (${OBJ_N})`);
  return { scene, cards, colliders, sun, wmat, geese, gooseMats, monk };
}
