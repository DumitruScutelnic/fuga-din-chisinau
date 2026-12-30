/* Fuga da Chișinău, versione 3D. Three.js disegna in WebGL; modelli e texture sono generati qui dal codice. */
import * as THREE from 'three';

const LANE = 2.5, LANES = [-LANE, 0, LANE];
const GRAVITY = 27, JUMP = 9.2, JUMP2 = 8.4;
const SPEED_START = 11, SPEED_MAX = 24;
const DASH_TIME = .4, DASH_COOLDOWN = 2.5, FILTER_TIME = 4, GOAL = 10;
const GAP_START = 7.5, GAP_MAX = 12.5;              // metri tra eroe e muso del filobus: si parte vicini, per vederlo bene
const CH = 48, CHUNKS = 5, ROAD_TILE = 26;
const RECORD_KEY = 'chisinau3d-record';
const Q_MIN = .9, PIXEL_BUDGET = 2.2e6;             // risoluzione: mai sotto Q_MIN, mai più di PIXEL_BUDGET pixel
const START_BAGS = new URLSearchParams(location.search).get('livello') === '2' ? GOAL : 0;   // solo per provare

const $ = id => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];
const clamp = THREE.MathUtils.clamp;
function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
function loadRecord() { try { return +localStorage.getItem(RECORD_KEY) || 0; } catch { return 0; } }
const suona = n => window.Suoni?.play(n);              // suoni.js può mancare: il gioco va avanti muto
function saveRecord(v) { try { localStorage.setItem(RECORD_KEY, v); } catch { /* navigazione privata */ } }

/* ---------- Motore ---------- */
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
renderer.autoClear = false;
const maxQuality = () => Math.max(Q_MIN, Math.min(devicePixelRatio || 1, 2, Math.sqrt(PIXEL_BUDGET / ($('c').clientWidth * $('c').clientHeight || 1))));
let quality = maxQuality();
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, .2, 420);
scene.fog = new THREE.Fog('#efe3d3', 38, 185);                 // foschia calda; in strada parte più vicina (vedi animate)

/* ---------- Texture disegnate su canvas ---------- */
function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
function tex(c, srgb = true) { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

const sky = tex(canvas(1024, 512, (x, w, h) => {
  const g = x.createLinearGradient(0, 0, 0, h), r = rng(5);
  for (const [k, c] of [[0, '#7fa6cb'], [.25, '#a9c4dc'], [.41, '#dbe2e6'], [.49, '#f8e4c6'], [.52, '#efe3d3'], [1, '#b9bcc2']]) g.addColorStop(k, c);
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 60; i++) {
    x.fillStyle = `rgba(255,250,240,${.04 + r() * .09})`; x.beginPath();
    x.ellipse(r() * w, 70 + r() * 140, 60 + r() * 160, 3 + r() * 9, (r() - .5) * .12, 0, 7); x.fill();
  }
}));
sky.mapping = THREE.EquirectangularReflectionMapping;
const pmrem = new THREE.PMREMGenerator(renderer);
scene.background = sky; scene.environment = pmrem.fromEquirectangular(sky).texture; scene.environmentIntensity = .85;
const sun = new THREE.DirectionalLight('#ffdcae', 2);
sun.position.set(-9, 15, -7); sun.castShadow = true; sun.shadow.mapSize.set(768, 768);
Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 14, bottom: -14, near: 1, far: 50 });
sun.shadow.bias = -.0006; sun.shadow.normalBias = .03; scene.add(sun, sun.target);

/* Asfalto: colore, rilievo e rugosità. Dove la rugosità è bassa l'acqua riflette il cielo. */
function asphalt() {
  const W = 1024, Hh = 2048, r = rng(77);
  const col = document.createElement('canvas'), bmp = document.createElement('canvas'), rgh = document.createElement('canvas');
  for (const c of [col, bmp, rgh]) { c.width = W; c.height = Hh; }
  const C = col.getContext('2d'), B = bmp.getContext('2d'), R = rgh.getContext('2d');
  C.fillStyle = '#5b5a5e'; B.fillStyle = '#808080'; R.fillStyle = '#a6a6a6';
  for (const x of [C, B, R]) x.fillRect(0, 0, W, Hh);
  const wrap = (y, m, f) => { for (const o of [-Hh, 0, Hh]) if (y + o > -m && y + o < Hh + m) f(y + o); };   // il bordo alto combacia col basso
  const blob = (x, cx, cy, rx, ry, fill, seed) => {
    x.fillStyle = fill; x.beginPath(); const q = rng(seed);
    for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283, k = .72 + q() * .42; x.lineTo(cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k); }
    x.closePath(); x.fill();
  };
  for (let i = 0; i < 90; i++) {                    // macchie umide e rappezzi
    const x = r() * W, y = r() * Hh, a = 30 + r() * 150, b = 30 + r() * 190, s = 1 + r() * 1e6 | 0, f = r() < .6 ? 'rgba(38,38,42,.17)' : 'rgba(150,148,146,.12)';
    wrap(y, b, yy => blob(C, x, yy, a, b, f, s));
  }
  for (let i = 0; i < 42000; i++) {                 // ghiaia fine
    const x = r() * W, y = r() * Hh, z = 1 + r() * 2.4, v = r();
    C.fillStyle = v < .5 ? 'rgba(32,32,36,.45)' : 'rgba(170,166,162,.22)'; C.fillRect(x, y, z, z);
    B.fillStyle = v < .5 ? '#5e5e5e' : '#a8a8a8'; B.fillRect(x, y, z, z);
  }
  C.fillStyle = 'rgba(226,224,218,.75)';            // strisce consumate
  for (const y of [120, 632, 1144, 1656]) for (const x of [226, 798]) for (let i = 0; i < 26; i++) if (r() > .2) C.fillRect(x + r() * 3, y + i * 9, 11, 8);
  const ragged = (x, cx, cy, rx, ry, seed, sharp = 1) => {      // contorno frastagliato: poche onde larghe più denti fitti
    const q = rng(seed), p = [q() * 7, q() * 7, q() * 7, q() * 7]; x.moveTo(cx, cy);
    for (let i = 0; i <= 56; i++) {
      const a = i / 56 * 6.2832, k = 1 + .2 * Math.sin(a * 2 + p[0]) + .15 * Math.sin(a * 3 + p[1]) + .09 * Math.sin(a * 7 + p[2]) * sharp + .06 * Math.sin(a * 13 + p[3]) * sharp + (q() - .5) * .14 * sharp;
      x[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k);
    }
    x.closePath();
  };
  const stones = (cx, cy, rx, ry, n, max = 4) => { for (let k = 0; k < n; k++) {      // ghiaia smossa
    const a = r() * 6.28, d = Math.sqrt(r()), px = cx + Math.cos(a) * rx * d, py = cy + Math.sin(a) * ry * d, z = 1.5 + r() * max, v = r();
    C.fillStyle = v < .4 ? 'rgba(36,32,30,.6)' : v < .75 ? 'rgba(146,134,120,.6)' : 'rgba(188,180,168,.45)'; C.fillRect(px, py, z, z * .8);
    B.fillStyle = v < .4 ? '#555' : '#b4b4b4'; B.fillRect(px, py, z, z * .8);
  } };
  for (let i = 0; i < 80; i++) {                    // fango e terra portati dalle ruote
    const x = r() * W, y = r() * Hh, a = 16 + r() * 70, b = 30 + r() * 140, s = 1 + r() * 1e6 | 0;
    wrap(y, b * 1.5, yy => { C.fillStyle = 'rgba(108,88,68,.17)'; C.beginPath(); ragged(C, x, yy, a, b, s, 1.6); C.fill(); C.beginPath(); ragged(C, x + a * .2, yy, a * .55, b * .6, s + 3, 2); C.fill(); });
  }
  for (let i = 0; i < 200; i++) { const x = r() * W, y = r() * Hh; stones(x, y, 10 + r() * 30, 14 + r() * 50, 22); }
  for (let i = 0; i < 70; i++) {                    // crepe: sottili e sbiadite
    let x = r() * W, y = r() * Hh, a = r() * 6.28; const pts = [[x, y]];
    for (let k = 0; k < 11; k++) { a += (r() - .5) * 1.7; x += Math.cos(a) * 20; y += Math.sin(a) * 25; pts.push([x, y]); }
    const lw = 1 + r() * 2;
    for (const [c, st] of [[C, 'rgba(34,32,34,.5)'], [B, '#3a3a3a']]) wrap(pts[0][1], 330, yy => {
      c.strokeStyle = st; c.lineWidth = lw; c.beginPath(); for (const p of pts) c.lineTo(p[0], p[1] - pts[0][1] + yy); c.stroke();
    });
  }
  /* pozze decorative: piatte, frastagliate, spesso unite, con il cielo e i rami dentro. Stanno ai bordi e tra le corsie;
     niente cordolo rialzato né nero, per non confonderle con le buche vere */
  for (let i = 0; i < 62; i++) {
    const big = i < 26, x = big ? (r() < .5 ? 40 + r() * 170 : W - 40 - r() * 170) : [110, 200, 414, 610, 824, 914][r() * 6 | 0] + r() * 44 - 22, y = r() * Hh;
    const a = big ? 30 + r() * 56 : 8 + r() * r() * 30, b = a * (1 + r() * 1.5), seed = 1 + r() * 1e6 | 0;
    const lobes = [[0, 0, 1]]; for (let k = r() * 3 | 0; k > 0; k--) lobes.push([(r() - .5) * a * 1.5, (r() - .5) * b * 1.8, .35 + r() * .45]);
    const path = (c, yy, g) => { c.beginPath(); lobes.forEach(([dx, dy, k], j) => ragged(c, x + dx, yy + dy, a * k * g, b * k * g, seed + j)); };
    for (const [dx, dy, k] of lobes) wrap(y + dy, b * 2, yy => stones(x + dx, yy, a * k * 1.5, b * k * 1.4, Math.round(a * k), 3.5));
    wrap(y, b * 2.6, yy => {
      path(C, yy, 1.16); C.fillStyle = 'rgba(52,44,38,.42)'; C.fill(); path(B, yy, 1.1); B.fillStyle = '#5c5c5c'; B.fill();
      const g = C.createLinearGradient(0, yy - b, 0, yy + b); g.addColorStop(0, '#77818b'); g.addColorStop(.55, '#58606a'); g.addColorStop(1, '#43454a');
      path(C, yy, 1); C.fillStyle = g; C.fill(); path(B, yy, 1); B.fillStyle = '#545454'; B.fill(); path(R, yy, 1); R.fillStyle = '#343434'; R.fill();
      C.save(); path(C, yy, 1); C.clip(); const q = rng(seed + 7); C.strokeStyle = 'rgba(46,40,38,.5)';       // rami riflessi
      for (let k = 0; k < (a > 18 ? 4 : 1); k++) {
        let px = x + (q() - .5) * a * 1.6, py = yy + b; C.lineWidth = 3; C.beginPath(); C.moveTo(px, py);
        for (let j = 0; j < 6; j++) { px += (q() - .5) * a * .45; py -= b * .34; C.lineTo(px, py); C.lineTo(px + (q() - .5) * a * .7, py - b * .2); C.moveTo(px, py); } C.stroke();
      }
      C.restore();
    });
  }
  for (let i = 0; i < 80; i++) {                    // velo d'acqua: lungo le tracce delle ruote, riflette il cielo
    const x = i % 2 ? r() * W : [150, 310, 430, 600, 720, 880][r() * 6 | 0] + r() * 36 - 18, y = r() * Hh, a = 10 + r() * 48, b = 40 + r() * 170, s = 1 + r() * 1e6 | 0;
    wrap(y, b * 1.2, yy => { blob(C, x, yy, a, b, 'rgba(40,46,56,.28)', s); blob(R, x, yy, a, b, 'rgba(72,72,72,.7)', s); });
  }
  const e = C.createLinearGradient(0, 0, W, 0);     // neve sporca ai bordi
  for (const [k, c] of [[0, 'rgba(236,240,246,.95)'], [.035, 'rgba(200,204,212,.25)'], [.07, 'rgba(200,204,212,0)'], [.93, 'rgba(200,204,212,0)'], [.965, 'rgba(200,204,212,.25)'], [1, 'rgba(236,240,246,.95)']]) e.addColorStop(k, c);
  C.fillStyle = e; C.fillRect(0, 0, W, Hh);
  return [tex(col), tex(bmp, false), tex(rgh, false)].map(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, CH * CHUNKS / ROAD_TILE); return t; });
}
const roadTex = asphalt();
const road = new THREE.Mesh(new THREE.PlaneGeometry(13, CH * CHUNKS),
  new THREE.MeshStandardMaterial({ map: roadTex[0], bumpMap: roadTex[1], bumpScale: 5, roughnessMap: roadTex[2], roughness: 1, envMapIntensity: .95 }));
road.rotation.x = -Math.PI / 2; road.receiveShadow = true; scene.add(road);
const snowGround = new THREE.Mesh(new THREE.PlaneGeometry(260, 520), new THREE.MeshLambertMaterial({ color: '#eef3fa' }));
snowGround.rotation.x = -Math.PI / 2; snowGround.position.y = -.05; scene.add(snowGround);

const facade = tex(canvas(512, 512, (x, w, h) => {  // pannello prefabbricato: 4 x 4 finestre, ognuna diversa
  x.fillStyle = '#cfc5b6'; x.fillRect(0, 0, w, h); const r = rng(3);
  for (let i = 0; i < 2600; i++) { x.fillStyle = r() < .5 ? 'rgba(90,80,70,.07)' : 'rgba(255,255,255,.08)'; x.fillRect(r() * w, r() * h, 6, 6); }
  x.fillStyle = 'rgba(80,72,66,.45)'; for (let k = 0; k < 512; k += 128) { x.fillRect(0, k, w, 3); x.fillRect(k, 0, 3, h); }
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const a = i * 128 + 30, b = j * 128 + 28, v = r();
    x.fillStyle = '#efe9df'; x.fillRect(a - 5, b - 5, 78, 80);
    x.fillStyle = v < .09 ? '#efc77c' : v < .4 ? '#495766' : v < .75 ? '#68798b' : '#8b9caa'; x.fillRect(a, b, 68, 68);
    const t = r(); if (t < .45) { x.fillStyle = ['#d8cfc0', '#b7c4c9', '#c9a58f', '#ece8df'][r() * 4 | 0]; x.fillRect(a + (r() < .5 ? 0 : 36), b, 32, 24 + r() * 44); }
    x.fillStyle = '#efe9df'; x.fillRect(a + 31, b, 5, 68); x.fillStyle = '#fff'; x.fillRect(a - 7, b + 72, 82, 6);
    if (t > .72) { x.fillStyle = ['#a9b8b4', '#c3a98c', '#9aa6b5', '#b98f80'][r() * 4 | 0]; x.fillRect(a - 12, b + 40, 92, 42); x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(a - 12, b + 82, 92, 8); }   // balcone chiuso alla meglio
    else if (t > .62) { x.fillStyle = '#e8e8e6'; x.fillRect(a + 44, b + 80, 30, 20); x.fillStyle = '#9aa0a6'; x.fillRect(a + 50, b + 84, 18, 12); }   // condizionatore
  }
}));
facade.wrapS = facade.wrapT = THREE.RepeatWrapping;
const towerTex = tex(canvas(256, 256, (x, w, h) => {  // torri lontane: chiare, finestre azzurrine velate dalla foschia
  x.fillStyle = '#f8f6f3'; x.fillRect(0, 0, w, h); const r = rng(11);
  for (let j = 0; j < 4; j++) { x.fillStyle = '#e6e2dd'; x.fillRect(0, j * 64 + 56, w, 4); for (let i = 0; i < 4; i++) { x.fillStyle = r() < .25 ? '#c3ccd8' : r() < .5 ? '#9fafc3' : '#b0bfd0'; x.fillRect(i * 64 + 14, j * 64 + 14, 36, 34); } }
  x.fillStyle = '#d9b7a6'; for (const i of [62, 190]) x.fillRect(i, 0, 5, h);
}));
towerTex.wrapS = towerTex.wrapT = THREE.RepeatWrapping;

/* ---------- Costruzione dei modelli: tanti pezzi semplici fusi in una sola mesh, così il telefono fatica meno ---------- */
const M4 = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), V2 = new THREE.Vector3(), COL = new THREE.Color();
function part(geo, color, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  if (typeof s === 'number') s = [s, s, s];
  return { geo, color, m: new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s)) };
}
function merge(parts) {
  let n = 0; const gs = parts.map(o => { const g = o.geo.index ? o.geo.toNonIndexed() : o.geo; n += g.attributes.position.count; return g; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), uv = new Float32Array(n * 2), N = new THREE.Matrix3();
  let k = 0;
  parts.forEach((o, i) => {
    const g = gs[i], P = g.attributes.position, S = g.attributes.normal, U = g.attributes.uv, K = g.attributes.color; N.getNormalMatrix(o.m); if (o.color) COL.set(o.color);
    for (let j = 0; j < P.count; j++, k++) {
      V.fromBufferAttribute(P, j).applyMatrix4(o.m).toArray(pos, k * 3); V.fromBufferAttribute(S, j).applyMatrix3(N).normalize().toArray(nor, k * 3);
      if (o.color) COL.toArray(col, k * 3); else if (K) V.fromBufferAttribute(K, j).toArray(col, k * 3); else col.fill(1, k * 3, k * 3 + 3);
      if (U) { uv[k * 2] = U.getX(j); uv[k * 2 + 1] = U.getY(j); }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}
const std = o => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
const lam = o => new THREE.MeshLambertMaterial({ vertexColors: true, ...o });   // opachi: stesso aspetto, molto meno calcolo
const MAT = { matte: lam(), cloth: lam(), gloss: std({ roughness: .22, metalness: .25 }), metal: std({ roughness: .3, metalness: .75 }),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true }), facade: lam({ map: facade }) };
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), cyl = (a, b, h, n = 10, open = false) => new THREE.CylinderGeometry(a, b, h, n, 1, open), ball = (r, n = 16) => new THREE.SphereGeometry(r, n, Math.ceil(n * .7));
const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 6, 14), tor = (R, r, n = 30, a = 6.2832) => new THREE.TorusGeometry(R, r, 6, n, a);
function mesh(parts, mat, shadow = false) { const m = new THREE.Mesh(merge(parts), mat); m.castShadow = shadow; return m; }

/* Alberi spogli con la neve sui rami */
function treeGeo(seed, depth = 4) {
  const r = rng(seed), out = [];
  const grow = (m, len, rad, d) => {
    out.push({ geo: cyl(rad * .66, rad, len, d > 2 ? 5 : 3, true), color: d > 2 ? '#857468' : '#9a8a7e', m: m.clone().multiply(M4.makeTranslation(0, len / 2, 0)) });
    if (d < 4 && d > 0) { const s = m.clone().multiply(M4.makeTranslation(0, len / 2, 0)); s.elements[13] += rad * .75; out.push({ geo: cyl(rad * .34, rad * .55, len * .9, 3, true), color: '#f3f6fb', m: s }); }
    if (!d) return;
    const n = d > 1 ? 3 : 2, a0 = r() * 6;
    for (let i = 0; i < n; i++) {
      Q.setFromEuler(E.set(.42 + r() * .4, a0 + i * 6.283 / n + r() * .5, 0, 'YXZ'));
      grow(m.clone().multiply(new THREE.Matrix4().compose(V2.set(0, len * (.8 + r() * .2), 0), Q, V.set(1, 1, 1))), len * (.64 + r() * .16), rad * .6, d - 1);
    }
  };
  grow(new THREE.Matrix4(), 2.5, .165, depth); return merge(out);
}
const TREES = [treeGeo(3), treeGeo(19), treeGeo(41)], FAR_TREES = [treeGeo(3, 3), treeGeo(19, 3), treeGeo(41, 3)];   // seconda fila: un ramo in meno

/* Auto: due profili laterali estrusi in larghezza */
function extr(pts, w) {
  const s = new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), g = new THREE.ExtrudeGeometry(s, { depth: w - .16, bevelEnabled: true, bevelSize: .08, bevelThickness: .08, bevelSegments: 3, curveSegments: 4 });
  g.translate(0, 0, -(w - .16) / 2); g.rotateY(Math.PI / 2); return g;
}
function carGeo(color, load) {
  const p = [
    part(extr([[-2.05, .4], [-2.08, .82], [-1.9, .98], [-1.3, 1], [1, .95], [1.85, .84], [2.05, .66], [2.05, .4]], 1.78), color),
    part(extr([[-1.6, .96], [-1.02, 1.42], [.3, 1.42], [1.02, .93]], 1.56), '#1b222b'),
    part(extr([[-1.06, 1.41], [-.95, 1.49], [.22, 1.49], [.36, 1.41]], 1.5), color),
    part(box(1.8, .2, .1), '#22262c', [0, .46, 2.12]), part(box(1.8, .2, .1), '#22262c', [0, .46, -2.12]),
    part(box(.52, .14, .03), '#f4f5f2', [0, .68, 2.17]), part(box(.52, .12, .03), '#f4f5f2', [0, .5, -2.18])
  ];
  for (const s of [-1, 1]) {
    p.push(part(box(.38, .15, .06), '#b3151c', [s * .66, .84, 2.13]), part(box(.36, .15, .08), '#fff6dc', [s * .64, .72, -2.1]), part(box(.12, .12, .2), color, [s * .98, 1.02, -.75]));
    for (const z of [-1.3, 1.3]) p.push(part(cyl(.34, .34, .24, 18), '#17181b', [s * .84, .34, z], [0, 0, 1.571]), part(cyl(.2, .2, .26, 12), '#b9bec6', [s * .84, .34, z], [0, 0, 1.571]));
  }
  if (load) p.push(part(box(1.2, .32, 1.1), '#7a4e30', [0, 1.68, .3]), part(box(.5, .42, .5), '#a8683d', [.2, 2.02, .4]), part(box(1.6, .06, 1.2), '#d9d9d9', [0, 1.51, .3]));   // mobili sul tetto, come da tradizione
  return merge(p);
}
const CARS = [['#1d2836', 0], ['#8d2a2a', 1], ['#cfd2d4', 0], ['#4b6a55', 1], ['#5f6266', 0]].map(a => carGeo(...a));

/* ---------- Cartelli e fumetti ---------- */
const texCache = new Map();
function textTex(lines, bg, fg, w = 512, h = 192, round = 0) {
  const key = lines.join('|') + bg + w; if (texCache.has(key)) return texCache.get(key);
  const t = tex(canvas(w, h, x => {
    x.fillStyle = bg; x.beginPath(); x.roundRect ? x.roundRect(4, 4, w - 8, h - 8, round) : x.rect(4, 4, w - 8, h - 8); x.fill(); x.lineWidth = 8; x.strokeStyle = fg; x.stroke();
    x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; const s = Math.min(62, h / lines.length * .62); x.font = `800 ${s}px "Trebuchet MS",sans-serif`;
    lines.forEach((l, i) => x.fillText(l, w / 2, h * (i + .5) / lines.length + (lines.length > 1 ? (i ? -8 : 8) : 0), w - 40));
  })); texCache.set(key, t); return t;
}
const backMat = new THREE.MeshLambertMaterial({ color: '#7d848c' }), boards = new Map(), bubbles = new Map();
function board(lines, bg, fg, w, h) {                  // il retro evita che da dietro resti solo il palo
  const key = lines.join('|') + w; let b = boards.get(key);
  if (!b) boards.set(key, b = [new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: textTex(lines, bg, fg, 512, Math.round(512 * h / w)) })]);
  const g = new THREE.Group(), m = new THREE.Mesh(...b), back = new THREE.Mesh(b[0], backMat);
  m.position.y = back.position.y = h / 2; back.rotation.y = Math.PI; back.position.z = -.01; g.add(m, back); return g;
}
function bubble(text) {
  let m = bubbles.get(text); if (!m) bubbles.set(text, m = new THREE.SpriteMaterial({ map: textTex([text], '#ffffff', '#1a2433', 640, 110, 36), depthTest: false, fog: false }));
  const s = new THREE.Sprite(m); s.scale.set(3.3, .57, 1); s.renderOrder = 5; return s;
}

/* ---------- Strada infinita: 5 tratti che si riciclano ---------- */
const chunks = [], bulbCols = ['#ffd23f', '#ff4a3d', '#58c8ff', '#7dea86'];
function uvBox(w, h, d, off = 0) {
  const g = box(w, h, d), u = g.attributes.uv, n = g.attributes.normal;
  for (let i = 0; i < u.count; i++) u.setXY(i, Math.abs(n.getY(i)) > .5 ? .005 : off + u.getX(i) * Math.round((Math.abs(n.getX(i)) > .5 ? d : w) / 5.2) / 2, Math.abs(n.getY(i)) > .5 ? .245 : off + u.getY(i) * Math.round(h / 5.6) / 2);
  return g;
}
const BOARDS = [[['REPARAȚIE CAPITALĂ', '1998 – 2048'], '#e8a92c', '#1a2433'], [['ATENȚIE!', 'ASFALT NETED: 20 m'], '#2f62a8', '#ffffff'], [['DRUM NOU', 'în curând (sau nu)'], '#2f7d4a', '#ffffff'], [['VINDEM GROAPĂ', 'vedere la lac'], '#a83a32', '#ffffff'], [['AICI A FOST', 'UN TROTUAR'], '#f2efe6', '#1a2433']];
for (let c = 0; c < CHUNKS; c++) {
  const g = new THREE.Group(), r = rng(100 + c * 37), p = [], b = [], x = [], l = [];
  for (const s of [-1, 1]) {
    p.push(part(box(.32, .2, CH), '#8b8c90', [s * 6.65, .06, -CH / 2]));
    for (let i = 0; i < 17; i++) p.push(part(ball(1, 8), i % 4 ? '#eef2f8' : '#d3d8e0', [s * (7.2 + r() * .7), -.05, -r() * CH], [0, r() * 3, 0], [.5 + r() * .6, .16 + r() * .3, .8 + r() * 1.6]));
    for (let i = 0; i < 4; i++) { const k = .85 + r() * .5; p.push({ ...part(TREES[Math.floor(r() * 3)], null, [s * (8.9 + r() * 2.4), -.1, -5 - i * 12 - r() * 4], [0, r() * 6, 0], k) }); }
    for (let i = 0; i < 2; i++) p.push(part(FAR_TREES[Math.floor(r() * 3)], null, [s * (14 + r() * 4), -.1, -12 - i * 24 - r() * 6], [0, r() * 6, 0], 1.1));
  }
  // sinistra: siepi e casette. Destra: palazzoni
  for (let i = 0; i < 6; i++) { const z = -4 - i * 8; p.push(part(box(1.1, 1, 6.6), '#6d5c4b', [-13, .5, z]), part(box(1.25, .18, 6.7), '#f4f7fb', [-13, 1.06, z])); }
  for (let i = 0; i < 3; i++) {
    const z = -8 - i * 16, w = 8 + r() * 2; p.push(part(box(8, 3.4, w), pick(['#cdb79a', '#bfa58d', '#d6cbb8']), [-23, 1.7, z]));
    for (const k of [-1, 1]) p.push(part(box(5.3, .25, w + .8), k > 0 ? '#e8edf4' : '#8c4a3a', [-23 + k * 2.15, 4.55, z], [0, 0, -k * .52]), part(box(.1, 1.3, 1.2), '#4e5a66', [-18.96, 1.9, z + k * 2.1]));
    p.push(part(box(.7, 1.6, .7), '#84503f', [-22, 5.6, z + 1.5]));
  }
  for (const [z, w, h] of [[-13, 21, 12 + 5.6 * (c % 3)], [-37, 20, 16.8 + 5.6 * ((c + 1) % 2)]]) { b.push(part(uvBox(11, h, w, c * .25 + (z < -20 ? .5 : 0)), ['#ffffff', '#e8ddd6', '#dfe3e6'][c % 3], [27, h / 2, z])); p.push(part(box(11.6, .5, w + .6), '#f3f6fb', [27, h + .2, z])); }
  // pali della luce, linea aerea e lampioni
  const wires = [];
  for (const z of [-2, -26]) {
    p.push(part(cyl(.1, .15, 7.6, 7), '#6a5b4d', [-7.9, 3.8, z]), part(box(1.9, .12, .12), '#6a5b4d', [-7.9, 7, z]));
    p.push(part(cyl(.07, .11, 6.6, 8), '#737a82', [7.7, 3.3, z - 9]), part(box(1.9, .08, .08), '#737a82', [6.85, 6.65, z - 9], [0, 0, -.12]), part(box(.7, .12, .26), '#d9dde0', [5.8, 6.76, z - 9]));
    for (const o of [-.8, 0, .8]) for (let i = 0; i < 6; i++) { const y = t => 7.1 - Math.sin(t * Math.PI) * .7; wires.push(-7.9 + o, y(i / 6), z - i * 4, -7.9 + o, y((i + 1) / 6), z - i * 4 - 4); }
  }
  for (const o of [-.35, .35]) wires.push(o, 6.3, 0, o, 6.3, -CH);
  wires.push(-7.9, 6.7, -26, 7.7, 6.5, -26);
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3)); g.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: '#33373d' })));
  const parkedZ = -20 - r() * 6;
  g.add(mesh([part(CARS[c], null, [12.6, 0, parkedZ], [0, 1.2, 0]), part(CARS[c % 2 ? 4 : 0], null, [c % 2 ? -5.55 : 5.55, 0, -40 + r() * 8], [0, c % 2 ? Math.PI : 0, 0])], MAT.gloss));
  // cartello satirico e segnale di parcheggio
  const bd = board(...BOARDS[c], 3.9, 1.7); bd.position.set(c % 2 ? -8.6 : 8.9, 1.5, -31); bd.rotation.y = c % 2 ? .3 : -.3; g.add(bd);
  const legs = mesh([part(cyl(.06, .06, 1.6, 6), '#777', [-1.3, -.75, -.05]), part(cyl(.06, .06, 1.6, 6), '#777', [1.3, -.75, -.05])], MAT.matte); bd.add(legs);
  const pk = board(['P'], '#1f5fb0', '#ffffff', .85, .85); pk.position.set(7.5, 2.2, -16); pk.add(mesh([part(cyl(.04, .04, 2.4, 6), '#80868c', [0, -1.1, -.03])], MAT.matte)); g.add(pk);
  for (const sign of [bd, pk]) {                       // retro e pali finiscono nella mesh del tratto: meno chiamate di disegno
    sign.updateMatrixWorld(true);
    for (const m of [...sign.children]) if (!m.material.map) { p.push({ geo: m.geometry, color: m.material === backMat ? '#7d848c' : null, m: m.matrixWorld.clone() }); sign.remove(m); }
  }
  g.add(mesh(p, MAT.matte), mesh(b, MAT.facade));
  // decori del livello 2
  for (const [tx, tz, k] of [[-10.3, -10, 1.15], [10.4, -34, 1.35], [-10.6, -40, .95]]) {
    const at = (geo, col, px, py, pz, rr) => part(geo, col, [tx + px * k, py * k, tz + pz * k], rr, k);
    x.push(at(cyl(.16, .2, .7, 8), '#5b3a26', 0, .3, 0));
    for (let i = 0; i < 4; i++) {
      const R0 = 1.75 - i * .38, y = .5 + i * 1.02; x.push(at(cyl(.12, R0, 1.55, 14), i % 2 ? '#1c6b43' : '#17603b', 0, y + .77, 0), at(cyl(R0 * .72, R0 * 1.01, .1, 14), '#f3f7fb', 0, y + .05, 0));
      for (let j = 0; j < 9; j++) { const a = j * .698 + i, q = R0 * .82; l.push(at(ball(.1, 7), bulbCols[(j + i) % 4], Math.cos(a) * q, y + .34, Math.sin(a) * q)); }
    }
    l.push(at(new THREE.OctahedronGeometry(.36), '#ffd84a', 0, 5.3, 0));
    x.push(at(box(.7, .55, .6), '#c62f2f', 1.6, .25, .9), at(box(.12, .57, .62), '#ffe9a8', 1.6, .25, .9), at(box(.55, .45, .55), '#2f69b8', -1.5, .2, 1.1), at(box(.1, .47, .57), '#ffe9a8', -1.5, .2, 1.1));
  }
  for (const z of [-11, -35]) {
    for (let i = 0; i <= 22; i++) { const t = i / 22; l.push(part(ball(.095, 7), bulbCols[i % 4], [-7.9 + t * 15.6, 6.4 - Math.sin(t * Math.PI) * 1.1, z])); }
    x.push(part(tor(.45, .13, 18), '#1c6b43', [7.62, 4.4, z + .15])); for (let i = 0; i < 6; i++) l.push(part(ball(.07, 6), i % 2 ? '#ffd23f' : '#ff4a3d', [7.62 + Math.cos(i * 1.047) * .45, 4.4 + Math.sin(i * 1.047) * .45, z + .28]));
  }
  g.xmas = new THREE.Group(); g.xmas.add(mesh(x, MAT.matte), mesh(l, MAT.glow)); g.xmas.visible = false; g.add(g.xmas);
  scene.add(g); chunks.push(g);
}

/* Le due torri a gradoni, porta della città: alte al centro, scendono verso l'esterno. Ombre dipinte, niente luci. */
const gates = new THREE.Group();
{
  const b = [], p = [];
  for (const s of [-1, 1]) for (let i = 0; i < 7; i++) {
    const h = i ? 56 - i * 5.6 : 62, x = s * (15 + i * 6.4), z = i * 1.6;
    b.push(part(uvBox(6.4, h, 13), '#ffffff', [x, h / 2, z]));
    p.push(part(box(6.8, 1.1, 13.4), '#c99b88', [x, h + .2, z]), part(box(6.4, .7, 13), '#ffffff', [x, h + 1.1, z]), part(box(2.8, 2.4, 5), '#e4ddd6', [x + s * 1.4, h + 2.5, z]));
  }
  const shade = g => { const n = g.attributes.normal, c = g.attributes.color;            // facciata al sole, fianco azzurrino
    for (let i = 0; i < c.count; i++) { const k = Math.abs(n.getX(i)) > .5 ? [.66, .72, .83] : [.94, .91, .88]; c.setXYZ(i, c.getX(i) * k[0], c.getY(i) * k[1], c.getZ(i) * k[2]); } return g; };
  const far = o => new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false, ...o });
  gates.add(new THREE.Mesh(shade(merge(b)), far({ map: towerTex })), new THREE.Mesh(shade(merge(p)), far()));
  scene.add(gates);
}

/* Il menu: viale visto dall'alto con il bosco innevato ai lati, come nel video. Visibile solo lì. */
const forest = new THREE.Group(); forest.rotation.y = Math.PI; scene.add(forest);
{
  const r = rng(404), leaf = new THREE.IcosahedronGeometry(1, 1), tuft = new THREE.IcosahedronGeometry(1, 0), trunk = part(cyl(.14, .2, 1.6, 5, true), '#7b6658', [0, .8, 0]);
  const round = merge([trunk, part(leaf, '#eef4fb', [0, 2.35, 0], [0, 0, 0], [1.35, 1.2, 1.35]), part(tuft, '#ffffff', [.7, 2.9, -.25], [0, 1, 0], .85), part(tuft, '#dfe9f5', [-.65, 2.1, -.5], [0, 2, 0], .8)]);
  const conifer = merge([trunk, ...[0, 1, 2].flatMap(i => [part(cyl(.05, 1.25 - i * .3, 1.35, 8, true), '#a9c1cf', [0, 1.7 + i * .8, 0]), part(cyl(.02, .9 - i * .22, .85, 8, true), '#ffffff', [0, 2.05 + i * .8, 0])])]);
  const bare = merge([part(FAR_TREES[0], null, [0, 0, 0], [0, 0, 0], .9), ...[0, 1, 2, 3, 4].map(i => part(tuft, '#f4f8fd', [Math.cos(i * 2.5) * .9, 2.9 + i * .28, Math.sin(i * 2.5) * .9], [0, i, 0], [.55, .36, .55]))]);
  const O = new THREE.Object3D();
  for (const [geo, n] of [[round, 320], [conifer, 160], [bare, 30]]) {
    const m = new THREE.InstancedMesh(geo, MAT.matte, n); m.frustumCulled = false;
    for (let i = 0; i < n; i++) {
      const z = -4 + Math.pow(r(), 1.1) * 106, x = (i % 2 ? 1 : -1) * (7.8 + Math.pow(r(), 1.4) * (10 + z * .45));
      O.position.set(x, -.1, z); O.rotation.set(0, r() * 6.28, 0); O.scale.setScalar(.65 + r() * .65); O.updateMatrix(); m.setMatrixAt(i, O.matrix);
    }
    forest.add(m);
  }
  const p = [part(box(1.7, .12, 150), '#f4f7fc', [0, 0, 62])];          // spartitraffico innevato e guard-rail
  for (const s of [-1, 1]) {
    p.push(part(box(.14, .22, 150), '#a9b4c0', [s * 6.9, .72, 62]), part(box(1.1, .2, 150), '#f4f7fc', [s * 7.3, .02, 62]));
    for (let z = -6; z < 100; z += 3.5) p.push(part(box(.12, .75, .12), '#8d98a4', [s * 6.9, .37, z]));
  }
  forest.add(mesh(p, MAT.matte));
  for (const [x, z, k] of [[-3.8, 34, 0], [3.6, 47, 2], [-3.4, 62, 4], [4, 75, 0], [2.6, 27, 4]]) { const c = new THREE.Mesh(CARS[k], MAT.gloss); c.position.set(x, 0, z); if (x > 0) c.rotation.y = Math.PI; forest.add(c); }
}

/* ---------- L'eroe: pupazzo in carrozzina, visto sempre e solo di spalle. La testa davanti è liscia: nessun volto. ---------- */
const hero = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group(); hero.add(body); scene.add(hero);
const NAVY = '#222d4c', COLLAR = '#18223c', SKIN = '#e9b48d';
const felt = (() => { const r = rng(61), t = tex(canvas(128, 128, x => { for (let j = 0; j < 128; j += 2) for (let i = 0; i < 128; i += 2) { const v = 205 + r() * 50 | 0; x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(i, j, 2, 2); } })); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); return t; })();
const suit = lam({ map: felt, bumpMap: felt, bumpScale: 1 });
/* testa: capelli corti castani a spazzola, con la chierica sulla sommità; il davanti resta pelle liscia */
const scalpTex = tex(canvas(1024, 512, (x, w, h) => {
  const r = rng(77), img = x.createImageData(w, h), d = img.data, skin = [184, 136, 110], hair = [66, 49, 39];
  const at = (u, v) => { const a = u / w * 6.2832, t = v / h * Math.PI; return [-Math.cos(a) * Math.sin(t), Math.cos(t), Math.sin(a) * Math.sin(t)]; };   // z > 0 = nuca
  const hairAt = p => {                               // 0 = pelle, 1 = capelli fitti; contorni irregolari e sfumati
    const n = Math.sin(p[0] * 19 + p[2] * 7) * Math.sin(p[1] * 23 - p[0] * 11) * .6 + Math.sin(p[0] * 47 + p[1] * 31) * Math.sin(p[2] * 53) * .4;
    const k = THREE.MathUtils.smoothstep(p[1] + n * .05, -.6, -.02) * Math.max(THREE.MathUtils.smoothstep(p[2], -.5, -.2), THREE.MathUtils.smoothstep(p[1], .6, .8));      // rasato sfumato sulla nuca e ai lati
    const bald = Math.hypot(p[0] * 1.15, p[1] - .8, p[2] - .6) + n * .13; return k * (.22 + .78 * THREE.MathUtils.smoothstep(bald, .27, .8));
  };
  for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
    const k = hairAt(at(u, v)) * .9, g = r() * 30 - 15, i = (v * w + u) * 4;
    for (let c = 0; c < 3; c++) d[i + c] = skin[c] + (hair[c] - skin[c]) * k + g * (.3 + k); d[i + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  for (let i = 0; i < 15000; i++) {                   // peli corti
    const u = r() * w, v = r() * h; if (r() > hairAt(at(u, v))) continue;
    x.strokeStyle = r() < .5 ? 'rgba(34,24,18,.55)' : r() < .6 ? 'rgba(124,100,82,.4)' : 'rgba(54,39,30,.6)'; x.lineWidth = 1.3; x.beginPath(); x.moveTo(u, v); x.lineTo(u + (r() - .5) * 3, v + 2 + r() * 4); x.stroke();
  }
}));
const headMat = new THREE.MeshLambertMaterial({ map: scalpTex, bumpMap: scalpTex, bumpScale: .3 }), skinMat = new THREE.MeshLambertMaterial({ color: '#b4846a' });
const add3 = (group, geo, mat, x = 0, y = 0, z = 0, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; group.add(m); return m; };
head.position.set(0, 1.6, 0); body.add(head);
add3(head, new THREE.SphereGeometry(.19, 40, 30), headMat).scale.set(.91, 1.13, .96);
for (const s of [-1, 1]) {                                                             // orecchie
  const ear = add3(head, ball(.037, 14), skinMat, s * .168, -.035, .012); ear.scale.set(.42, 1.2, .85); ear.rotation.set(0, s * .28, -s * .1);
  add3(head, ball(.019, 10), new THREE.MeshLambertMaterial({ color: '#94644f' }), s * .178, -.035, .026, false).scale.set(.3, 1.1, .7);
}
add3(body, cyl(.092, .1, .12, 18), skinMat, 0, 1.4, 0, false);
const hat = mesh([part(tor(.165, .048, 30), '#ffffff', [0, .12, .03], [1.83, 0, 0]), part(cyl(.09, .175, .18, 22), '#cf2525', [0, .215, .05], [.3, 0, 0]), part(cyl(.025, .09, .19, 16), '#cf2525', [.04, .35, .1], [.65, 0, -.45]), part(ball(.052, 14), '#ffffff', [.095, .43, .155])], MAT.cloth, true);
hat.scale.set(.91, 1.02, .93); head.add(hat);
/* giaccone con il colletto alto, gambe e scarpe */
body.add(mesh([
  part(cap(.2, .34), NAVY, [0, .99, .02], [0, 0, 0], [1.4, 1, .86]),
  part(cyl(.125, .175, .13, 24, true), COLLAR, [0, 1.375, .012]), part(tor(.126, .02, 26), COLLAR, [0, 1.44, .012], [1.571, 0, 0], [1, 1, .9]),
  part(box(.008, .42, .01), '#0b1122', [0, 1.06, .193]),
  part(ball(.17, 20), NAVY, [0, .62, .03], [0, 0, 0], [1.6, .65, 1.1]),
  ...[-1, 1].flatMap(s => [part(cap(.092, .34), NAVY, [s * .13, .62, -.2], [1.571, 0, 0]), part(cap(.072, .3), NAVY, [s * .13, .42, -.4], [.08, 0, 0])])
], suit, true));
body.add(mesh([-1, 1].flatMap(s => [part(ball(.1, 18), '#1c1512', [s * .135, .215, -.41], [0, 0, 0], [.98, .82, 1.3]), part(ball(.1, 14), '#3b2c22', [s * .135, .17, -.41], [0, 0, 0], [1, .28, 1.33])]), MAT.cloth, true));
const arms = [-1, 1].map(s => {                        // braccia imbottite: due ovali ritti ai lati del giaccone
  const a = new THREE.Group(); a.position.set(s * .29, 1.22, .03);
  a.add(mesh([
    part(cap(.093, .25), NAVY, [s * .075, -.16, .01], [0, 0, s * .06]), part(ball(.1, 16), NAVY, [s * .02, -.02, 0], [0, 0, 0], [1.1, .85, .9]),
    part(cap(.07, .2), NAVY, [s * .085, -.37, -.12], [1.15, 0, 0])
  ], suit, true));
  add3(a, ball(.062, 14), skinMat, s * .08, -.4, -.27, false).scale.set(1, .75, 1.15); body.add(a); return a;
});
body.add(mesh([                                      // telaio grigio, schienale scuro
  part(box(.5, .4, .05), '#2e3238', [0, .74, .27], [.05, 0, 0]), part(box(.5, .025, .056), '#454a51', [0, .94, .281], [.05, 0, 0]), part(box(.56, .05, .48), '#23262b', [0, .53, .02]),
  part(box(.56, .045, .045), '#6f757d', [0, .52, .29]), part(box(.56, .04, .04), '#6f757d', [0, .3, .22]),
  ...[-1, 1].flatMap(s => [
    part(cyl(.026, .026, .76, 10), '#6f757d', [s * .28, .6, .29]), part(cap(.031, .1), '#141518', [s * .28, .99, .33], [1.2, 0, 0]), part(cyl(.022, .022, .5, 8), '#6f757d', [s * .28, .52, .02], [1.571, 0, 0]),
    part(box(.075, .045, .4), '#17191d', [s * .34, .78, -.02]), part(cyl(.017, .017, .28, 6), '#6f757d', [s * .34, .64, .13]),
    part(cyl(.022, .022, .5, 8), '#6f757d', [s * .25, .33, -.3], [.55, 0, 0]), part(cyl(.08, .08, .05, 16), '#141518', [s * .25, .08, -.3], [0, 0, 1.571]), part(box(.16, .025, .2), '#23262b', [s * .135, .13, -.44])
  ])
], MAT.metal, true));
const wheels = [-1, 1].map(s => {
  const w = new THREE.Group(), p = [part(tor(.37, .036, 40), '#121316', [0, 0, 0], [0, 1.571, 0]), part(tor(.328, .017, 40), '#8f959d', [0, 0, 0], [0, 1.571, 0]), part(tor(.3, .012, 36), '#c3c8ce', [s * .055, 0, 0], [0, 1.571, 0]), part(cyl(.045, .045, .11, 12), '#8a9097', [0, 0, 0], [0, 0, 1.571])];
  for (let i = 0; i < 12; i++) p.push(part(cyl(.0045, .0045, .66, 4), '#a9afb7', [0, 0, 0], [i * .2618, 0, 0]));
  w.position.set(s * .41, .4, .07); w.rotation.z = s * .055; w.add(mesh(p, MAT.metal, true)); body.add(w); return w;
});
const stars = new THREE.Group(); for (let i = 0; i < 5; i++) stars.add(new THREE.Mesh(new THREE.OctahedronGeometry(.085), new THREE.MeshBasicMaterial({ color: '#ffd23f' }))); stars.visible = false; scene.add(stars);

/* ---------- Il filobus sovietico ---------- */
const bus = new THREE.Group(); scene.add(bus);
function rust(x, w, h, n, seed) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const cx = r() * w, cy = h * (r() < .7 ? .62 + r() * .4 : r()), R = 8 + r() * 46, g = x.createRadialGradient(cx, cy, 1, cx, cy, R);
    g.addColorStop(0, `rgba(${100 + r() * 50 | 0},${46 + r() * 20 | 0},20,.95)`); g.addColorStop(.6, 'rgba(142,74,36,.6)'); g.addColorStop(1, 'rgba(150,90,50,0)'); x.fillStyle = g; x.fillRect(cx - R, cy - R, R * 2, R * 2);
    if (r() < .5) { x.fillStyle = 'rgba(120,58,26,.5)'; x.fillRect(cx, cy, 3 + r() * 5, 30 + r() * 90); }
  }
}
const busFront = tex(canvas(512, 600, (x, w, h) => {
  x.fillStyle = '#ddd3b8'; x.fillRect(0, 0, w, h); x.fillStyle = '#2f6672'; x.fillRect(0, 335, w, 265); rust(x, w, h, 44, 9);
  x.fillStyle = '#15191f'; x.fillRect(110, 14, 292, 62); x.fillStyle = '#ffae2e'; x.font = '900 48px "Courier New",monospace'; x.textAlign = 'center'; x.fillText('4 GROAPA', 256, 62, 276);
  for (const a of [30, 264]) { x.fillStyle = '#22282e'; x.fillRect(a - 8, 92, 234, 224); x.fillStyle = '#7f9db0'; x.fillRect(a, 100, 218, 208); x.fillStyle = 'rgba(255,255,255,.28)'; x.beginPath(); x.moveTo(a + 30, 308); x.lineTo(a + 120, 100); x.lineTo(a + 165, 100); x.lineTo(a + 75, 308); x.fill(); }
  x.strokeStyle = '#eef3f6'; x.lineWidth = 3; x.beginPath(); for (const [a, b] of [[330, 130], [372, 180], [352, 216], [410, 262]]) x.lineTo(a, b); x.moveTo(372, 180); x.lineTo(440, 160); x.stroke();   // vetro crepato
  x.strokeStyle = '#15191f'; x.lineWidth = 8; x.beginPath(); x.moveTo(140, 318); x.lineTo(200, 200); x.moveTo(370, 318); x.lineTo(310, 210); x.stroke();
  x.lineWidth = 22; x.beginPath(); x.moveTo(36, 392); x.lineTo(168, 428); x.moveTo(476, 392); x.lineTo(344, 428); x.stroke();                      // sopracciglia arrabbiate
  x.fillStyle = '#d8d8cf'; x.fillRect(176, 440, 160, 40); x.fillStyle = '#1a2433'; x.font = '900 30px sans-serif'; x.fillText('URSS 1974', 256, 471, 150);
}));
const busSide = tex(canvas(1024, 330, (x, w, h) => {
  x.fillStyle = '#ddd3b8'; x.fillRect(0, 0, w, h); x.fillStyle = '#2f6672'; x.fillRect(0, 185, w, 145); rust(x, w, h, 70, 21);
  for (let i = 0; i < 7; i++) { x.fillStyle = '#22282e'; x.fillRect(22 + i * 143, 34, 122, 128); x.fillStyle = i === 3 ? '#a9835a' : '#7f9db0'; x.fillRect(28 + i * 143, 40, 110, 116); }
  for (const cx of [90, 934]) { x.fillStyle = '#15191f'; x.fillRect(cx - 62, 176, 124, 112); x.fillStyle = '#ffae2e'; x.font = '900 104px "Courier New",monospace'; x.textAlign = 'center'; x.fillText('4', cx, 268); }
}));
{
  const P = (t, w, h) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: .7 })), f = P(busFront, 2.5, 2.75), a = P(busSide, 9, 2.75), b = P(busSide, 9, 2.75);
  f.rotation.y = Math.PI; f.position.set(0, 1.8, -.02); a.rotation.y = -Math.PI / 2; a.position.set(-1.262, 1.8, 4.5); b.rotation.y = Math.PI / 2; b.position.set(1.262, 1.8, 4.5);
  const p = [part(box(2.5, 2.75, 8.97), '#6d5a44', [0, 1.8, 4.5]), part(box(2.3, .22, 8.6), '#e9eef4', [0, 3.25, 4.5]), part(box(2.6, .2, .22), '#8f959b', [.05, .52, -.12], [0, 0, .05]), part(box(1.2, .3, 1.8), '#8a5a3a', [0, 3.45, 5.5])];
  for (const s of [-1, 1]) for (const z of [1.7, 7]) p.push(part(cyl(.48, .48, .34, 18), '#17181b', [s * 1.08, .48, z], [0, 0, 1.571]), part(cyl(.24, .24, .36, 10), '#8a4a28', [s * 1.08, .48, z], [0, 0, 1.571]));
  for (const s of [-1, 1]) p.push(part(cyl(.035, .05, 5.6, 7), '#3a3f45', [s * .35, 4.85, 7.6], [1.02, 0, 0]));
  bus.add(f, a, b, mesh(p, MAT.matte, true), mesh([part(ball(.18, 14), '#fff3c4', [-.84, 1.02, -.06], [0, 0, 0], [1, 1, .5]), part(ball(.18, 14), '#fff3c4', [.84, 1.02, -.06], [0, 0, 0], [1, 1, .5])], MAT.glow));
}
{
  const halo = new THREE.SpriteMaterial({ map: tex(canvas(64, 64, x => { const g = x.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, 'rgba(255,250,220,1)'); g.addColorStop(.3, 'rgba(255,230,150,.55)'); g.addColorStop(1, 'rgba(255,220,120,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); })), blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  for (const s of [-1, 1]) { const h = new THREE.Sprite(halo); h.scale.set(1.15, 1.15, 1); h.position.set(s * .84, 1.02, -.3); bus.add(h); }
}
const sparks = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(36 * 3), 3)), new THREE.PointsMaterial({ color: '#ffdc7a', size: .16, fog: false })); sparks.frustumCulled = false; bus.add(sparks);

/* ---------- Ostacoli ---------- */
const water = new THREE.MeshStandardMaterial({ color: '#3b4b59', roughness: .05, metalness: .15, envMapIntensity: 1.7 });
const pitGeos = [7, 23, 58, 91].map(seed => {
  const r = rng(seed), n = 26, k = Array.from({ length: n }, () => .84 + r() * .26), rings = [[1.28, .004, '#55555a'], [1.08, .075, '#6e6d70'], [.96, .055, '#2a2a2e'], [.84, .012, '#101114']], pos = [], nor = [], col = [], wat = [];
  const pt = (ring, i) => { const a = i / n * 6.2832, q = k[i % n] * ring[0]; return [Math.cos(a) * q * 1.05, ring[1], Math.sin(a) * q]; };
  for (let j = 0; j < 3; j++) for (let i = 0; i < n; i++) {
    const A = pt(rings[j], i), B = pt(rings[j], i + 1), C = pt(rings[j + 1], i), D = pt(rings[j + 1], i + 1), ca = new THREE.Color(rings[j][2]), cb = new THREE.Color(rings[j + 1][2]);
    for (const [v, c] of [[A, ca], [C, cb], [B, ca], [B, ca], [C, cb], [D, cb]]) { pos.push(...v); col.push(c.r, c.g, c.b); nor.push(0, 1, 0); }
  }
  for (let i = 0; i < n; i++) wat.push(0, .013, 0, ...pt(rings[3], i + 1), ...pt(rings[3], i));
  const rim = new THREE.BufferGeometry(); rim.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rim.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); rim.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const parts = [{ geo: rim, color: null, m: new THREE.Matrix4() }];
  for (let i = 0; i < 34; i++) { const a = r() * 6.28, q = 1.02 + r() * .5; parts.push(part(new THREE.IcosahedronGeometry(.025 + r() * .05), r() < .5 ? '#3a3a3e' : '#7b7976', [Math.cos(a) * q, .03, Math.sin(a) * q], [r() * 3, r() * 3, 0])); }
  const w = new THREE.BufferGeometry(); w.setAttribute('position', new THREE.Float32BufferAttribute(wat, 3)); w.computeVertexNormals(); return [merge(parts), w];
});
const pinkMat = new THREE.MeshBasicMaterial({ map: textTex([T.perfect], '#ff9bd2', '#ffffff', 256, 256, 60), transparent: true });
const duckGeo = merge([part(ball(.17, 12), '#ffd02e', [0, .1, 0], [0, 0, 0], [1, .7, 1.4]), part(ball(.11, 12), '#ffd02e', [0, .29, .16]), part(cyl(.01, .05, .13, 8), '#f5801e', [0, .28, .3], [1.571, 0, 0]), part(ball(.02, 6), '#111', [.07, .33, .24]), part(ball(.02, 6), '#111', [-.07, .33, .24])]);
const firGeo = merge([part(cyl(.05, .06, .3, 6), '#5b3a26', [0, .15, 0]), part(cyl(.04, .42, .6, 10), '#1c6b43', [0, .5, 0]), part(cyl(.02, .3, .5, 10), '#1c6b43', [0, .85, 0]), part(ball(.07, 8), '#ffd23f', [0, 1.14, 0]), part(ball(.05, 6), '#ff4a3d', [.2, .5, .2]), part(ball(.05, 6), '#58c8ff', [-.12, .8, .15])]);
const sackGeo = merge([part(ball(.32, 16), '#b98a50', [0, .3, 0], [0, 0, 0], [1, .98, .9]), part(cyl(.2, .1, .14, 12), '#b98a50', [0, .68, 0]), part(tor(.1, .035, 14), '#c62f2f', [0, .61, 0], [1.571, 0, 0]), part(box(.16, .24, .015), '#7fce85', [-.06, .82, 0], [0, .3, .25]), part(box(.16, .24, .015), '#8fdc94', [.07, .82, .03], [0, -.3, -.25])]);
const rubMat = new THREE.MeshBasicMaterial({ transparent: true, map: tex(canvas(128, 128, x => { x.font = '900 112px system-ui,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#1a2433'; x.fillText('₽', 64, 70); })) }), rubGeo = new THREE.PlaneGeometry(.42, .42);
const fenceGeo = merge([part(box(2.1, .3, .07), '#e6e3dc', [0, .82, 0]), ...[-.8, -.27, .27, .8].map(x => part(box(.24, .305, .075), '#cf3a2d', [x, .82, 0], [0, 0, 0])), ...[-1, 1].flatMap(s => [part(box(.07, .95, .07), '#d9a02c', [s * .9, .47, .12], [.26, 0, 0]), part(box(.07, .95, .07), '#d9a02c', [s * .9, .47, -.12], [-.26, 0, 0]), part(ball(.09, 8), '#ff9a1f', [s * .9, 1.03, 0])])]);
const bloggerGeos = [['#b04fd0', '#22202c'], ['#ef6a48', '#d9b04a']].map(([coat, hair]) => merge([
  part(cap(.09, .45), '#20283a', [-.12, .36, 0]), part(cap(.09, .45), '#20283a', [.12, .36, 0]), part(cap(.23, .36), coat, [0, .98, 0]), part(ball(.21, 16), SKIN, [0, 1.52, 0]),
  part(new THREE.SphereGeometry(.232, 16, 10, 0, 6.2832, 0, 1.5), hair, [0, 1.55, -.02], [-.35, 0, 0]), part(box(.36, .09, .05), '#111318', [0, 1.54, .2]), part(tor(.06, .012, 10, 2.4), '#ffffff', [0, 1.44, .19], [0, 0, 3.5]),
  part(cap(.075, .4), coat, [.36, 1.28, .1], [.3, 0, -1]), part(cap(.075, .35), coat, [-.28, .95, .06], [0, 0, -.35]), part(cyl(.015, .015, .55, 6), '#444', [.62, 1.62, .15]), part(box(.16, .28, .03), '#111318', [.62, 1.96, .15])]));
const ringGeo = tor(.21, .03, 22), ringMat = new THREE.MeshBasicMaterial({ color: '#fff4cf' });

const pinkGeo = new THREE.PlaneGeometry(2.4, 1);
/* Tombino aperto: buco tondo, anello di ghisa e coperchio arrugginito lasciato lì accanto */
const holeGeo = merge([part(new THREE.CircleGeometry(.6, 20), '#07080a', [0, .018, 0], [-1.571, 0, 0]), part(tor(.63, .075, 24), '#77706a', [0, .035, 0], [1.571, 0, 0], [1, 1, .6]),
  part(tor(.47, .02, 20), '#26282c', [0, .022, 0], [1.571, 0, 0]),
  part(cyl(.56, .56, .07, 22), '#8a4f2c', [.5, .17, -.62], [.3, 0, -.18]), part(tor(.36, .03, 20), '#5e3420', [.51, .215, -.61], [1.871, -.18, 0]), part(box(.5, .02, .07), '#5e3420', [.51, .225, -.6], [.3, .5, -.18])]);
/* Pozzanghera: acqua lucida con il bordo scuro di fango */
function flatBlob(seed, k, y) {
  const r = rng(seed), n = 30, q = Array.from({ length: n }, () => .76 + r() * .36), pos = [];
  const pt = i => [Math.cos(i / n * 6.2832) * q[i % n] * k, y, Math.sin(i / n * 6.2832) * q[i % n] * k];
  for (let i = 0; i < n; i++) pos.push(0, y, 0, ...pt(i + 1), ...pt(i));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}
const puddleGeos = [13, 37].map(s => [flatBlob(s, 1.2, .012), flatBlob(s, 1.08, .02)]);
const mud = new THREE.MeshLambertMaterial({ color: '#34302d' }), puddleMat = new THREE.MeshStandardMaterial({ color: '#8ba2b8', roughness: .03, metalness: .55, envMapIntensity: 1.8 });
function pinkFor(g, len) { g.pink = new THREE.Mesh(pinkGeo, pinkMat); g.pink.scale.y = len + .5; g.pink.rotation.x = -Math.PI / 2; g.pink.position.y = .36; g.pink.visible = false; g.add(g.pink); }
function makeHole() { const g = new THREE.Group(), m = new THREE.Mesh(holeGeo, MAT.matte); m.receiveShadow = true; g.add(m); pinkFor(g, 1.2); return g; }
function makePuddle(len) {
  const g = new THREE.Group(), [a, b] = pick(puddleGeos), m = new THREE.Mesh(a, mud), w = new THREE.Mesh(b, puddleMat); m.scale.z = w.scale.z = len / 2.2; m.receiveShadow = true; g.add(m, w); return g;
}
function shadowed(geo, mat) { const m = new THREE.Mesh(geo, mat); m.castShadow = true; return m; }
function makePit(len) {
  const g = new THREE.Group(), [rim, wat] = pick(pitGeos), k = len / 2 / .95, a = new THREE.Mesh(rim, MAT.matte), b = new THREE.Mesh(wat, water); a.scale.set(1, 1, k); b.scale.set(1, 1, k); a.receiveShadow = b.receiveShadow = true; g.add(a, b);
  pinkFor(g, len); g.pink.position.y = .1;
  const e = Math.random();
  if (e < .2) { g.duck = shadowed(duckGeo, MAT.cloth); g.duck.position.set(rand(-.3, .3), .02, 0); g.duck.rotation.y = rand(0, 6); g.add(g.duck); }
  else if (e < .42) { const b2 = board([pick(PIT_SIGNS)], '#6b4026', '#ffffff', 1.7, .42); b2.position.set(0, .75, -len / 2 - .7); b2.add(mesh([part(cyl(.03, .03, .8, 6), '#6b4026', [0, -.38, -.03])], MAT.matte)); g.add(b2); }
  else if (e < .62 && g0.level === 2) g.add(shadowed(firGeo, MAT.cloth));
  return g;
}
function makeSack() { const g = new THREE.Group(), r = new THREE.Mesh(rubGeo, rubMat); r.position.set(0, .3, .31); g.add(shadowed(sackGeo, MAT.cloth), r); return g; }
function makeBlogger() { const g = new THREE.Group(), r = new THREE.Mesh(ringGeo, ringMat); r.position.set(.62, 1.96, .18); g.add(shadowed(pick(bloggerGeos), MAT.cloth), r); g.say = bubble(T.bloggerAsk); g.say.position.y = 2.65; g.add(g.say); return g; }

/* ---------- Particelle: schizzi e neve ---------- */
const N = 150, drops = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ roughness: .08, metalness: .15, envMapIntensity: 1.6, transparent: true, opacity: .75 }), N), dropData = Array.from({ length: N }, () => ({ t: 1, life: 1, p: new THREE.Vector3(), v: new THREE.Vector3(), s: 0, k: 1, c: new THREE.Color() })); let dropI = 0; drops.frustumCulled = false; scene.add(drops);
const UP = new THREE.Vector3(0, 1, 0), WATER = '#cfe2f2';
for (let i = 0; i < N; i++) drops.setColorAt(i, COL.set('#fff'));
function burst(n, x, y, z, color, up = 5, side = 2.4, size = .06, k = 1) {       // k > 1: schizzo allungato nella direzione del volo
  while (n--) { const i = dropI = (dropI + 1) % N, d = dropData[i]; d.t = 0; d.life = rand(.35, .8); d.p.set(x + rand(-.3, .3), y, z + rand(-.4, .4)); d.v.set(rand(-side, side), rand(up * .4, up), rand(-1, 3)); d.s = rand(.4, 1) * size; d.k = k * rand(.7, 1.3); d.c.set(color); }
}
const crownTex = tex(canvas(256, 256, (x, w, h) => {       // lamelle d'acqua sottili che salgono, si curvano in fuori e si sgranano in gocce
  const r = rng(9); x.lineCap = 'round';
  for (let i = 0; i < 17; i++) {
    const bx = 14 + r() * 80, dx = 50 + r() * 110 * (i % 3 ? 1 : .35), top = 12 + r() * r() * 170, end = Math.min(h - 20, top + 50 + r() * 120);      // salgono e ricadono ad arco
    const pt = t => [bx + dx * t, (1 - t) * (1 - t) * h + 2 * (1 - t) * t * Math.max(-90, 2 * top - (h + end) / 2) + t * t * end];
    for (const [col, extra] of [['rgba(92,116,138,.2)', 2.4], [`rgba(236,247,255,${.3 + r() * .4})`, 0]]) {
      x.strokeStyle = col; const w0 = 2 + (i % 5) * 1.1;
      for (let k = 0; k < 16; k++) { x.lineWidth = w0 * (1 - k / 18) + extra; x.beginPath(); x.moveTo(...pt(k / 16)); x.lineTo(...pt((k + .85) / 16)); x.stroke(); }
    }
    for (let k = 0; k < 7; k++) { const [px, py] = pt(.55 + r() * .5); x.fillStyle = `rgba(240,250,255,${.5 + r() * .45})`; x.beginPath(); x.ellipse(px + (r() - .5) * 22, py + (r() - .5) * 26, 1 + r() * 2.2, 1.5 + r() * 3.2, .5, 0, 7); x.fill(); }
  }
}));
const crownGeo = new THREE.PlaneGeometry(1, 1).translate(.3, .5, 0), crownMat = new THREE.MeshBasicMaterial({ map: crownTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, color: '#eaf3fa', opacity: .85 });
const crowns = [-1, -1, -1, 1, 1, 1].map((s, i) => { const m = new THREE.Mesh(crownGeo, crownMat); m.visible = false; m.renderOrder = 4; m.userData = { s, row: i % 3, t: 1 }; scene.add(m); return m; });
function updateCrowns(dt, roll) {
  for (const m of crowns) {
    const u = m.userData; if (!m.visible) continue; u.t += dt / .55; if (u.t >= 1) { m.visible = false; continue; }
    const k = Math.pow(Math.sin(Math.min(1, u.t * 1.1) * Math.PI), .55) * u.big; m.scale.set(u.s * (.55 + u.t * .75) * u.big * (u.row === 1 ? .7 : 1), Math.max(.01, k * [1.15, 1.6, .85][u.row]), 1); m.position.z += roll * dt * .25; m.position.x += u.s * dt * .25;
  }
}
function splash(x, big) {                              // getti d'acqua dietro e ai lati delle ruote, più goccioline
  for (const m of crowns) {
    const u = m.userData; if (!big && m.visible && u.t < .6) continue;       // nella pozzanghera non ricominciano da capo a ogni schizzo
    u.t = 0; u.big = big ? 1 : .65; m.visible = true; m.position.set(x + u.s * [.4, .3, .48][u.row], 0, [.12, .5, -.2][u.row]); m.rotation.set(0, -u.s * [.55, .12, .9][u.row], -u.s * [.1, .02, .22][u.row]);
  }
  for (const s of [-1, 1]) burst(big ? 12 : 3, x + s * .55, .08, .25, WATER, big ? 6.5 : 4, big ? 1.8 : 1, .024, 2.6);
  burst(big ? 14 : 4, x, .08, .3, WATER, big ? 4.5 : 3, 2.8, .022, 1.5);
}
const SN = 420, snowPos = new Float32Array(SN * 3); for (let i = 0; i < SN; i++) { snowPos[i * 3] = rand(-13, 13); snowPos[i * 3 + 1] = rand(0, 10); snowPos[i * 3 + 2] = rand(-28, 6); }
const snow = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(snowPos, 3)), new THREE.PointsMaterial({ size: .075, transparent: true, opacity: .9, fog: false, depthWrite: false,
  map: tex(canvas(32, 32, x => { const g = x.createRadialGradient(16, 16, 1, 16, 16, 15); g.addColorStop(0, '#fff'); g.addColorStop(1, '#fff0'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); })) })); snow.frustumCulled = false; scene.add(snow);

/* ---------- Specchietto retrovisore: la scena vista all'indietro, disegnata in piccolo ---------- */
const mirrorRT = new THREE.WebGLRenderTarget(384, 128, { type: THREE.HalfFloatType }), mirrorCam = new THREE.PerspectiveCamera(30, 3, .3, 75), hudScene = new THREE.Scene(), hudCam = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
const mirrorQuad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: mirrorRT.texture, depthTest: false, fog: false }));
mirrorQuad.geometry.attributes.uv.array.forEach((v, i, a) => { if (i % 2 === 0) a[i] = 1 - v; }); hudScene.add(mirrorQuad);
let portrait = false;
function resize() {
  const w = $('c').clientWidth, h = $('c').clientHeight; if (!w || !h) return;       // lo spazio davvero visibile, non quello nominale
  portrait = h > w; quality = Math.min(quality, maxQuality()); renderer.setPixelRatio(quality); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.fov = portrait ? 62 : 50; camera.updateProjectionMatrix(); hudCam.right = w; hudCam.top = h; hudCam.updateProjectionMatrix();
  placeMirror(document.body.className === 'intro');
}
/* in corsa lo specchietto è piccolo e alto, così nel salto non copre la testa; nell'intro diventa grande e mostra il muso del filobus che arriva */
function placeMirror(big) {
  const w = $('c').clientWidth, h = $('c').clientHeight, st = parseFloat(getComputedStyle($('hud').children[0]).top) || 10, m = $('mirror').style;
  const mw = Math.round(big ? (portrait ? Math.min(w * .84, 380) : Math.min(w * .34, h * .8)) : portrait ? Math.min(w * .45, 300) : Math.min(w * .21, h * .43)), mh = Math.round(big ? mw * .75 : mw / 3);
  const top = big ? (portrait ? st + 58 : st) : portrait ? st + 60 : st, left = big && !portrait ? w - mw - 16 : (w - mw) / 2;
  m.width = mw + 'px'; m.height = mh + 'px'; m.left = left + 'px'; m.top = top + 'px'; m.visibility = big ? 'visible' : '';
  mirrorQuad.scale.set(big ? 4 - mw : mw - 4, mh - 4, 1);      // nell'intro niente specchio: «4 GROAPA» si deve leggere
  mirrorQuad.position.set(left + mw / 2, h - top - mh / 2, 0);
  const rw = big ? 512 : 384, rh = big ? 384 : 128; if (mirrorRT.width !== rw || mirrorRT.height !== rh) mirrorRT.setSize(rw, rh);
  mirrorCam.aspect = rw / rh; mirrorCam.fov = big ? 40 : 30; mirrorCam.updateProjectionMatrix();
  $('shout').style.top = big && portrait ? top + mh + 12 + 'px' : '';
}
for (const ev of ['resize', 'orientationchange']) addEventListener(ev, resize);
for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, resize);
window.visualViewport?.addEventListener('resize', resize);
new ResizeObserver(resize).observe($('c'));

/* ---------- Stato ---------- */
let state = 'menu', time = 0, scroll = 0, intro = null, best = loadRecord(), overAt = 0, lastPhrase = '', ents = [], g0;
const LIFT = 11, cam = { a: 0, r: 3.7, h: 12.9, look: 12.65, x: 0 };      // nel menu l'eroe sta sospeso sopra il viale, come nel video
let lift = LIFT;
function reset() {
  for (const e of ents) scene.remove(e.obj); ents = [];
  g0 = { dist: 0, speed: SPEED_START, slow: 0, lane: 1, x: 0, y: 0, vy: 0, jumps: 0, dash: 0, cool: 0, safe: 0, gap: GAP_START, next: 26, rows: 0, bags: START_BAGS, level: 1, filter: 0, banner: 0,
    shake: 0, car: null, carIn: 12, hold: false, rear: 0, newsX: null, newsW: 0, bx: 0, why: '' };
  hat.visible = false; for (const c of chunks) c.xmas.visible = false; stars.visible = false;
  if (intro) { scene.remove(intro.pit); intro = null; }
  for (const m of crowns) m.visible = false;
}
reset();

/* ---------- Azioni ---------- */
function move(d) { if (state === 'play') g0.lane = clamp(g0.lane + d, 0, 2); }
function jump() {
  if (state !== 'play' || g0.jumps > 1) return;
  suona(g0.jumps ? 'doppio' : 'salto'); g0.vy = g0.jumps ? JUMP2 : JUMP; g0.jumps++; g0.y = Math.max(g0.y, .01); burst(6, g0.x, g0.y + .1, .3, '#dfe6ee', 2);
}
function dash() { if (state !== 'play' || g0.cool > 0) return; g0.dash = DASH_TIME; g0.cool = DASH_COOLDOWN; suona('scatto'); burst(10, g0.x, .2, .6, '#ffb52e', 2.5); }
function stumble(kind) {
  g0.slow = 1; g0.safe = 1.3; g0.shake = .35; g0.vy = 4.6; g0.y = .01; g0.jumps = 2; g0.dash = 0;
  suona(kind === 'pit' ? 'buca' : 'urto');
  if (kind === 'pit') { splash(g0.x, true); burst(8, g0.x, .1, 0, '#4a4a4e', 4); } else burst(18, g0.x, .8, -.4, '#d9a02c', 5, 3, .08);
}
function banner(t) { $('banner').textContent = t; $('banner').classList.add('on'); g0.banner = 2.6; }
function start() {
  reset(); hush(); state = 'play'; document.body.className = ''; $('start').hidden = $('help').hidden = $('over').hidden = true;
  if (document.activeElement) document.activeElement.blur();
}
/* ---------- Intro: l'eroe cade in una buca e il 4 gli piomba alle spalle ---------- */
const INTRO_FALL = .8, INTRO_GO = 2.45, INTRO_END = 3.2;
const introView = () => ({ a: portrait ? -.36 : -.5, r: portrait ? 5.4 : 4.3, h: portrait ? 2.5 : 1.95, look: portrait ? 1.35 : 1.05, x: portrait ? .55 : .8 });      // vicino all'eroe, di spalle: il 4 arriva sulla destra, il suo muso si vede nello specchio
const playView = x => ({ a: 0, r: portrait ? 4.15 : 3.95, h: portrait ? 2.06 : 1.98, look: portrait ? .32 : .86, x });     // come nel video: telecamera bassa, orizzonte a un terzo
function startIntro() {
  if (state !== 'menu') return;
  reset(); state = 'intro'; document.body.className = 'intro'; $('start').hidden = $('help').hidden = true; $('intro').hidden = false; $('shout').classList.remove('on');
  if (document.activeElement) document.activeElement.blur();
  const pit = makePit(2.6); while (pit.children.length > 3) pit.remove(pit.children[3]);     // niente paperelle né cartelli
  delete pit.duck; pit.position.set(0, 0, -9 * INTRO_FALL); scene.add(pit);
  intro = { t: 0, pit, v: 9, y: 0, tilt: 0, busZ: 34, busX: 2.6, born: performance.now() }; Object.assign(cam, introView()); lift = 0; placeMirror(true); $('mirror').style.visibility = 'hidden';
}
function updateIntro(dt) {
  const I = intro, t0 = I.t, t = I.t += dt, at = k => t0 < k && t >= k;
  I.v = t < INTRO_FALL ? 9 : t < INTRO_GO ? 0 : Math.min(11, (t - INTRO_GO) * 18);
  scroll += I.v * dt; I.pit.position.z = t < INTRO_FALL ? -9 * (INTRO_FALL - t) : I.pit.position.z + I.v * dt;
  if (at(INTRO_FALL)) { suona('buca'); g0.shake = .45; splash(0, true); burst(12, 0, .1, -.3, '#4a4a4e', 4.5); }
  const k = t - INTRO_FALL;                            // affonda, rimbalza, resta di traverso, poi riparte
  I.y = k < 0 ? 0 : k < .2 ? -.2 * Math.sin(k / .2 * 1.571) : k < .65 ? -.2 + Math.sin((k - .2) / .45 * Math.PI) * .55 + (k - .2) / .45 * .1 : t < INTRO_GO ? -.1 : Math.min(0, -.1 + (t - INTRO_GO) * .5);
  I.tilt = k < 0 ? 0 : k < .2 ? -.42 * k / .2 : t < INTRO_GO ? -.42 * Math.exp(-(k - .2) * 3) * Math.cos((k - .2) * 9) : 0;
  stars.visible = k > .15 && t < INTRO_GO - .1;
  const u = clamp((t - .95) / 1.05, 0, 1); I.busZ = t < INTRO_GO ? 34 - 33.6 * (1 - Math.pow(1 - u, 3)) : .4 + 9 * clamp((t - INTRO_GO) / .6, 0, 1);
  I.busX = portrait ? 2.55 : 2.9;                                        // di lato, così si vedono insieme lui e il 4
  if (at(1.1) || at(1.85)) suona('clacson');
  if (at(1.8)) g0.shake = .3;
  if (at(.95)) $('mirror').style.visibility = 'visible';
  if (at(1.55)) $('shout').classList.add('on');
  if (at(2.8)) $('shout').classList.remove('on');
  if (t >= INTRO_END) endIntro(false);
}
function endIntro(skipped) {
  if (state !== 'intro') return;
  const pit = intro.pit; intro = null; state = 'play'; document.body.className = ''; $('intro').hidden = true; stars.visible = false; g0.shake = 0;
  placeMirror(false);
  if (skipped) { scene.remove(pit); Object.assign(cam, playView(0)); } else ents.push({ type: 'decor', lane: 1, z: pit.position.z, obj: pit });
}
function gameOver(why) {
  window.Suoni?.zitto?.(); hush(); if (why === 'car') suona('urto'); suona('fine');
  state = 'over'; overAt = performance.now(); g0.why = why; g0.shake = .45; stars.visible = true; document.body.className = 'ended'; $('rear').classList.remove('on'); $('pink').classList.remove('on');
  const m = Math.floor(g0.dist), record = m > best; if (record) { best = m; saveRecord(m); }
  let t; do t = pick(PHRASES[why]); while (t === lastPhrase);
  $('phrase').textContent = lastPhrase = t; $('result').textContent = record ? T.newRecord(m) : T.result(m, best);
  $('loot').textContent = g0.bags ? T.loot(g0.bags, pick(LOOT)) : T.noLoot; $('over').hidden = false;
}
function retry() { if (state === 'over' && performance.now() - overAt > 500) start(); }

/* ---------- Input: tasti a schermo, gesti, tastiera ---------- */
for (const [id, f] of [['bLeft', () => move(-1)], ['bRight', () => move(1)], ['bJump', jump], ['bDash', dash]]) $(id).addEventListener('pointerdown', e => { e.preventDefault(); f(); });
let touch = null; const cv = $('c');
/* durante l'intro un tocco qualsiasi la salta, senza far saltare l'eroe (questo ascoltatore viene dopo quello della strada) */
cv.addEventListener('pointerdown', e => {
  e.preventDefault(); if (state !== 'play') return;
  const t = touch = { id: e.pointerId, x: e.clientX, y: e.clientY, done: false };
  setTimeout(() => { if (!t.done) { t.done = true; jump(); } }, 120);        // dito fermo: è un salto
});
cv.addEventListener('pointermove', e => {
  if (!touch || touch.done || e.pointerId !== touch.id) return; const dx = e.clientX - touch.x, dy = e.clientY - touch.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return; touch.done = true; Math.abs(dx) > Math.abs(dy) ? move(Math.sign(dx)) : dy > 0 ? dash() : jump();
});
addEventListener('pointerup', e => { if (touch && e.pointerId === touch.id) { if (!touch.done) { touch.done = true; jump(); } touch = null; } });
addEventListener('pointercancel', () => { if (touch) touch.done = true; touch = null; });
/* audio: ogni gesto lo riattiva; il tasto muto funziona anche nel menu */
const muteBtn = $('mute');
function muteLabel() { const m = !!window.Suoni?.muto; muteBtn.classList.toggle('muted', m); muteBtn.setAttribute('aria-pressed', m); }
function toggleMute() { window.Suoni?.sblocca(); window.Suoni?.alterna(); muteLabel(); }
for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(ev, () => window.Suoni?.sblocca(), true);
muteBtn.addEventListener('click', () => { toggleMute(); muteBtn.blur(); }); muteLabel();
addEventListener('pointerdown', e => { if (state === 'intro' && !muteBtn.contains(e.target) && performance.now() - intro.born > 300) endIntro(true); });
const KEYS = { ArrowLeft: () => move(-1), KeyA: () => move(-1), ArrowRight: () => move(1), KeyD: () => move(1), Space: jump, ArrowUp: jump, KeyW: jump, ArrowDown: dash, KeyS: dash };
addEventListener('keydown', e => {
  if (e.code === 'KeyM' && !e.repeat) return toggleMute();
  if (state === 'intro') { if (!e.repeat && (KEYS[e.code] || e.code === 'Enter' || e.code === 'Escape') && document.activeElement !== muteBtn) { e.preventDefault(); endIntro(true); } return; }
  if (!KEYS[e.code] || !$('help').hidden || (state !== 'play' && document.activeElement && document.activeElement.matches('button,a'))) return;
  e.preventDefault(); if (e.repeat) return; if (state === 'play') KEYS[e.code](); else if (e.code === 'Space') state === 'menu' ? startIntro() : retry();
});
$('play').addEventListener('click', startIntro); $('retry').addEventListener('click', retry);
$('how').addEventListener('click', () => { $('help').hidden = false; }); $('close').addEventListener('click', () => { $('help').hidden = true; });
for (const ev of ['gesturestart', 'dblclick', 'contextmenu']) document.addEventListener(ev, e => e.preventDefault());

/* ---------- Generazione della strada ---------- */
function add(type, lane, z, obj, extra) { obj.position.set(LANES[lane], obj.position.y, z); scene.add(obj); ents.push({ type, lane, z, obj, ...extra }); }
function sack(lane, z, y) { const o = makeSack(); o.position.y = y; add('sack', lane, z, o, { y }); }
function spawnRow() {
  const z = -118, k = Math.min(1, g0.speed / SPEED_START - .5), q = Math.random(), n = g0.rows++ < 3 ? 1 : q < .34 ? 1 : q < .76 ? 2 : 3, lanes = [0, 1, 2].sort(() => Math.random() - .5), blocked = lanes.slice(0, n), free = lanes.slice(n);
  for (const l of blocked) {                        // ogni ostacolo si salta: anche con tre corsie chiuse c'è sempre una mossa
    const what = Math.random();
    if (n < 3 && what < .22) add('fence', l, z, shadowed(fenceGeo, MAT.matte));
    else if (n < 3 && what < .34) { const len = rand(2.4, 3.4); add('puddle', l, z, makePuddle(len), { len }); }   // rallenta soltanto
    else if (what > .82) add('hole', l, z, makeHole(), { len: 1.3 });
    else { const len = rand(1.7, 2.5) + k * .7; add('pit', l, z, makePit(len), { len }); }
  }
  if (free.length && g0.rows > 3 && Math.random() < .15) add('blogger', free.pop(), z, makeBlogger());
  if (free.length && Math.random() < .55) sack(free[0], z, .05); else if (Math.random() < .55) sack(blocked[0], z, 1.45);      // sopra l'ostacolo: premio per chi salta
  if (Math.random() < .3) sack(Math.floor(Math.random() * 3), z - g0.speed * .5, .05);
  g0.next = g0.speed * rand(1.05, 1.75);
}
/* chi guida urla: voce (se suoni.js la offre) più fumetto in cielo, sopra l'auto e sopra la testa dell'eroe */
const shoutEl = $('carShout'); shoutEl.textContent = T.carShout.replace(', ', ',\n'); let shoutT = 0;
function hush() { shoutT = 0; shoutEl.classList.remove('on'); }
function placeShout(dt) {
  if (shoutT <= 0 || (shoutT -= dt) <= 0) return hush();
  const w = $('c').clientWidth, h = $('c').clientHeight, c = g0.car, px = y => (1 - y) / 2 * h;
  camera.updateMatrixWorld();
  if (c) g0.shoutX = (V.set(c.x, 1.7, Math.min(c.z, -2)).project(camera).x + 1) / 2 * w;      // auto ancora dietro la telecamera: vale la sua corsia
  const horizon = px(V.set(camera.position.x, camera.position.y, -900).project(camera).y), head = px(V.set(g0.x, g0.y + 2, 0).project(camera).y), m = $('mirror').getBoundingClientRect();
  const half = shoutEl.offsetWidth / 2, bottom = Math.max(m.bottom + shoutEl.offsetHeight + 12, Math.min(horizon, head) - 12);
  const x = clamp(g0.shoutX, half + 8, w - half - 8), hx = (V.set(g0.x, g0.y + 1.2, 0).project(camera).x + 1) / 2 * w, hw = Math.abs((V.set(g0.x + .5, g0.y + 1.2, 0).project(camera).x + 1) / 2 * w - hx);
  shoutEl.style.left = `${x}px`; shoutEl.style.top = `${bottom - shoutEl.offsetHeight}px`;
  shoutEl.style.opacity = head < bottom && Math.abs(x - hx) < half + hw ? .3 : 1;      // in salto l'eroe arriva fin lassù: il fumetto lo lascia vedere
}
const markMat = new THREE.SpriteMaterial({ map: textTex([T.honk], '#e23b30', '#ffffff', 256, 120, 30), depthTest: false, fog: false });
function updateCars(dt) {
  const c = g0.car;
  if (c) {
    c.z += (c.dir > 0 ? g0.speed + 9 : -15) * dt; c.obj.position.z = c.z;
    if (c.dir < 0) c.x += (LANES[c.lane] - c.x) * Math.min(1, dt * (c.z < g0.gap - 1.5 ? 7 : 0)); c.obj.position.x = c.x;
    c.obj.position.y = Math.abs(Math.sin(time * 22)) * .025; const warn = c.dir > 0 ? c.z < -14 : c.z > 3; c.obj.mark.visible = warn && !c.said && Math.sin(time * 22) > -.3; $('rear').classList.toggle('on', c.dir < 0 && warn);
    if (!c.said && (c.age = (c.age || 0) + dt) >= .35) {      // dopo il clacson, una volta sola: la frase (4,3 s) si sente mentre l'auto passa
      c.said = true; shoutT = 4.4; shoutEl.classList.add('on'); window.Suoni?.voce?.('masina', T.carShout);
    }
    if (Math.abs(c.z) < 2.45 && Math.abs(c.x - g0.x) < 1.2 && g0.y < 1.1) return gameOver('car');
    if (c.dir > 0 ? c.z > 4 : c.z < -5) g0.hold = false;
    if (c.z > 40 || c.z < -120) { scene.remove(c.obj); g0.car = null; g0.carIn = rand(8, 14); $('rear').classList.remove('on'); }
    return;
  }
  g0.carIn -= dt; if (g0.carIn > 0) return;
  g0.hold = true; if (ents.some(e => e.z < 1 && e.type !== 'sack')) return;     // prima la strada si libera, poi arriva l'auto
  const dir = g0.gap > 8 && Math.random() < .45 ? -1 : 1, lane = g0.lane, o = new THREE.Group(), m = shadowed(pick(CARS), MAT.gloss); if (dir > 0) m.rotation.y = Math.PI; o.add(m);
  const mark = new THREE.Sprite(markMat); mark.scale.set(1.9, .9, 1); mark.position.y = 2.6; mark.renderOrder = 6; o.add(mark); o.mark = mark;
  const side = lane === 1 ? (g0.bx > 0 ? -1 : 1) : lane === 2 ? -1 : 1;      // da dietro sorpassa dal lato lontano dal filobus
  const x = dir > 0 ? LANES[lane] : LANES[lane] + side * LANE * 1.05, z = dir > 0 ? -(g0.speed + 9) * 2.3 : 30;
  o.position.set(x, 0, z); scene.add(o); g0.car = { dir, lane, x, z, obj: o, busSide: dir < 0 ? -side : x > 0 ? -1 : 1 }; suona('clacson');
  if (dir < 0) $('rear').style.left = 50 + (lane - 1) * (portrait ? 30 : 17) + '%';
}

/* ---------- Aggiornamento ---------- */
function update(dt) {
  g0.speed = Math.min(SPEED_MAX, SPEED_START + g0.dist * .011); g0.slow = Math.max(0, g0.slow - dt / 1.1); g0.safe = Math.max(0, g0.safe - dt); g0.cool = Math.max(0, g0.cool - dt); g0.filter = Math.max(0, g0.filter - dt);
  const v = g0.speed * (1 - .62 * g0.slow) * (g0.dash > 0 ? 1.7 : 1), dx = v * dt; g0.dist += dx;
  g0.gap = Math.min(GAP_MAX, g0.gap + (-8.6 * g0.slow + .32 + (g0.dash > 0 ? 5 : 0)) * dt); g0.dash = Math.max(0, g0.dash - dt);
  if (g0.jumps) { g0.vy -= GRAVITY * dt; g0.y += g0.vy * dt; if (g0.y <= 0) { g0.y = g0.vy = g0.jumps = 0; burst(8, g0.x, .05, .1, '#dfe6ee', 2.2); } }
  const px = g0.x; g0.x += (LANES[g0.lane] - g0.x) * Math.min(1, dt * 11); g0.lean = (g0.x - px) / dt;
  if (!g0.hold && (g0.next -= dx) <= 0) spawnRow();
  for (const e of ents) {
    e.z += dx; e.obj.position.z = e.z; const near = Math.abs(LANES[e.lane] - g0.x), swept = r => e.z > -r && e.z - dx < r;
    if (e.type === 'pit' || e.type === 'hole') { const hole = e.type === 'hole'; e.obj.pink.visible = g0.filter > 0; if (e.obj.duck) e.obj.duck.position.y = .02 + Math.sin(time * 4 + e.z * .1) * .02; if (swept(e.len / 2 - .2) && near < (hole ? .85 : 1) && g0.y < .06 && !g0.safe && !g0.filter) stumble('pit'); }
    else if (e.type === 'puddle') { if (swept(e.len / 2 - .3) && near < 1.1 && g0.y < .06) { if (!e.hit) { e.hit = true; suona('buca'); splash(g0.x, false); } g0.slow = Math.max(g0.slow, .5); if (Math.random() < dt * 22) splash(g0.x, false); } }
    else if (e.type === 'fence') { if (swept(.45) && near < 1.2 && g0.y < .8 && !g0.safe) { stumble('fence'); e.fly = 1; } if (e.fly) { e.obj.position.y += 5 * dt; e.obj.rotation.x -= 9 * dt; e.obj.position.x += 3 * dt; } }
    else if (e.type === 'sack') {
      e.obj.rotation.y = Math.sin(time * 3 + e.z * .05) * .5; e.obj.position.y = e.y + Math.sin(time * 4) * .06;
      if (swept(.7) && near < 1.1 && Math.abs(e.y + .4 - (g0.y + .85)) < 1.15) { e.dead = true; g0.bags++; suona('sacco'); burst(14, LANES[e.lane], e.y + .5, -.3, Math.random() < .5 ? '#ffd23f' : '#7fce85', 5, 2.5, .055); if (g0.bags >= GOAL && g0.level === 1) { g0.level = 2; suona('livello'); banner(T.level2); } }
    } else if (e.type === 'blogger' && !e.met && swept(.6) && near < 1 && g0.y < 1.2) {
      e.met = true; let t;
      if (g0.bags > 0) { g0.bags--; g0.filter = FILTER_TIME; suona('like'); t = pick(T.bloggerPaid); banner(`${t} ${T.filter}`); } else { t = pick(T.bloggerBroke); banner(t); }
    }
    if (e.type === 'blogger' && e.z > -4) { e.obj.position.x = LANES[e.lane] + clamp((e.z + 4) / 4, 0, 1) * (e.lane ? 1.5 : -1.5); }   // si scansa: nessuno viene investito
    if (e.z > 34) e.dead = true;
  }
  ents = ents.filter(e => { if (e.dead) scene.remove(e.obj); return !e.dead; });
  if (g0.level === 2 && !hat.visible) { hat.visible = true; for (const c of chunks) c.xmas.visible = true; }
  if (START_BAGS && g0.level === 1) { g0.level = 2; banner(T.level2); }
  if (g0.banner > 0 && (g0.banner -= dt) <= 0) $('banner').classList.remove('on');
  updateCars(dt); if (state === 'play' && g0.gap <= 0) { g0.gap = 0; gameOver('bus'); }
}
let hudKey = '';
function hud(dt) {
  const key = `${Math.floor(g0.dist)}|${g0.bags}|${g0.level}|${best}`;
  if (key !== hudKey) { hudKey = key; $('dist').textContent = `${Math.floor(g0.dist)} m`; $('rec').textContent = T.record(best); $('bags').textContent = T.sacks(g0.bags, g0.level === 1 ? GOAL : 0); }
  $('gapBar').style.transform = `scaleX(${g0.gap / GAP_MAX})`; $('gapBar').style.background = g0.gap < 4.5 ? '#ff5a4d' : '#7ddc8a'; $('dashBar').style.transform = `scaleX(${1 - g0.cool / DASH_COOLDOWN})`;
  $('mirror').classList.toggle('danger', g0.gap < 4.5); $('pink').classList.toggle('on', g0.filter > 0);
  const n = $('newsText'), w = $('c').clientWidth;
  if (g0.newsX === null || g0.newsX + g0.newsW < 0) { const l = g0.level === 2 ? NEWS_XMAS.concat(NEWS) : NEWS; let t; do t = pick(l); while (t === n.textContent); g0.newsX = g0.newsX === null ? w * .35 : w; n.textContent = t; g0.newsW = n.offsetWidth; }
  g0.newsX -= 75 * dt; n.style.transform = `translateX(${g0.newsX}px)`;
}

/* ---------- Animazione e ripresa ---------- */
function animate(dt) {
  const I = intro, play = state === 'play', moving = play || (I && I.v > 1), roll = play ? g0.speed * (1 - .62 * g0.slow) : I ? I.v : 0, air = g0.jumps > 0 || !!(I && I.y > .03), push = Math.sin(time * (moving ? 9 : 1.6));
  lift += ((state === 'menu' ? LIFT : 0) - lift) * Math.min(1, dt * 3.4);
  hero.position.set(g0.x, g0.y + (I ? I.y : lift + (state === 'menu' ? Math.sin(time * 1.6) * .08 : 0)), 0); hero.rotation.y = THREE.MathUtils.lerp(hero.rotation.y, play ? -clamp((g0.lean || 0) * .05, -.4, .4) : 0, Math.min(1, dt * 12));
  body.rotation.x = I ? I.tilt : THREE.MathUtils.lerp(body.rotation.x, air ? clamp(g0.vy * .035, -.25, .3) : 0, Math.min(1, dt * 10)); body.rotation.z = Math.sin(time * 27) * (moving && !air ? .012 : 0) + (g0.slow > .3 ? Math.sin(time * 30) * .07 : 0) + (I ? I.tilt * .35 : 0); body.position.y = moving && !air ? Math.abs(Math.sin(time * 19)) * .018 : 0;
  const scared = I ? I.t > INTRO_FALL && I.t < INTRO_GO : g0.slow > .45;
  hero.visible = !(play && g0.safe > 0 && g0.safe < .9 && Math.sin(time * 40) > .55);      // prima si vede lo schizzo, poi lampeggia
  arms.forEach((a, i) => { const s = i ? 1 : -1; a.rotation.x = THREE.MathUtils.lerp(a.rotation.x, air ? .3 : (moving ? push * .42 : push * .03), Math.min(1, dt * 14)); a.rotation.z = THREE.MathUtils.lerp(a.rotation.z, air || (I && scared) ? s * (I ? 1.15 + Math.sin(time * 18) * .25 : .7) : s * .02, Math.min(1, dt * 12)); });
  for (const w of wheels) w.children[0].rotation.x -= roll * dt / .4; head.rotation.x = moving ? push * .03 : 0;      // la testa non si volta mai: il volto non c'è
  // filobus: ti segue di corsia in corsia, con calma sovietica
  let busTo = g0.x, rate = 2.2; const c = g0.car, front = g0.gap + 1;
  if (c && (c.dir > 0 ? c.z > -10 && c.z < front + 13 : c.z < front + 20 && c.z > front - 3) && (busTo - c.x) * c.busSide < 2.35) { busTo = c.x + c.busSide * 2.35; rate = 10; }   // si fa da parte: niente auto attraverso il filobus
  g0.bx += (busTo - g0.bx) * Math.min(1, dt * rate); bus.visible = I ? I.t > .95 : state !== 'menu'; bus.position.set(I ? I.busX : g0.bx, Math.abs(Math.sin(time * 15)) * (moving ? .05 : 0), I ? I.busZ : g0.gap + 1); bus.rotation.z = Math.sin(time * 7) * (play ? .012 : 0);
  bus.rotation.x = I && I.t > 1.75 && I.t < INTRO_GO ? -Math.sin((I.t - 1.75) * 14) * .045 * Math.exp(-(I.t - 1.75) * 5) : 0;           // frenata
  const sp = sparks.geometry.attributes.position; for (let i = 0; i < sp.count; i++) sp.setXYZ(i, (i % 2 ? .35 : -.35) + rand(-.3, .3), 6.3 + rand(-.5, .15), 9.95 + rand(-.4, .5)); sp.needsUpdate = true;
  // strada e scenario
  const base = 60, run = g0.dist + scroll; chunks.forEach((c, i) => { let z = i * CH - run % (CH * CHUNKS); z = ((z % (CH * CHUNKS)) + CH * CHUNKS) % (CH * CHUNKS); c.position.z = base - z; if (c.position.z > base) c.position.z -= CH * CHUNKS; });
  road.position.z = base - CH * CHUNKS / 2; for (const t of roadTex) t.offset.y = (run / ROAD_TILE) % 1; gates.position.z = state === 'menu' ? -108 : -235; gates.rotation.y = Math.PI;
  gates.scale.set(state === 'menu' ? .72 : 1, state === 'menu' ? .52 : 1, state === 'menu' ? .72 : 1); forest.visible = state === 'menu'; for (const k of chunks) k.visible = state !== 'menu';
  MAT.glow.color.setScalar(1 + Math.sin(time * 5) * .3);
  let alive = 0;
  for (let i = 0; i < N; i++) {
    const d = dropData[i]; d.t += dt; const on = d.t < d.life; if (on) { d.v.y -= 15 * dt; d.p.addScaledVector(d.v, dt); d.p.z += roll * dt * .5; }
    const s = on ? d.s * (1 - d.t / d.life * .6) : 0, w = s * (d.k > 1 ? .62 : 1); Q.setFromUnitVectors(UP, V.copy(d.v).normalize()); if (on) { drops.setMatrixAt(alive, M4.compose(d.p, Q, V2.set(w, s * d.k, w))); drops.setColorAt(alive, d.c); alive++; }
  }
  drops.count = alive; drops.instanceColor.needsUpdate = true; updateCrowns(dt, roll);
  drops.instanceMatrix.needsUpdate = true;
  for (let i = 0; i < SN; i++) { const k = i * 3; snowPos[k + 1] -= (1 + i % 5 * .22) * dt; snowPos[k + 2] += roll * .55 * dt; snowPos[k] += Math.sin(time + i) * .25 * dt; if (snowPos[k + 1] < 0) snowPos[k + 1] += 10; if (snowPos[k + 2] > 6) snowPos[k + 2] -= 34; } snow.geometry.attributes.position.needsUpdate = true; snow.position.y = lift;       // nel menu nevica all'altezza dell'eroe
  if (stars.visible) stars.children.forEach((s, i) => { const a = time * 3 + i * 1.2566; s.position.set(g0.x + Math.cos(a) * .42, g0.y + 2.05 + Math.sin(a * 2) * .05, Math.sin(a) * .42); s.rotation.y = a; });
  // telecamera: davanti nel menu, dietro in corsa, di tre quarti alla fine
  const low = !portrait && $('c').clientHeight < 520;          // telefono coricato: menu a sinistra, eroe a destra
  const view = state === 'menu' ? { a: 0, r: 3.7, h: 12.9, look: 12.65, x: low ? -1.35 : 0 } : I ? (I.t < INTRO_GO ? introView() : playView(0)) : play ? playView(g0.x * .72)
    : { a: portrait ? .95 : 1.05, r: portrait ? 9 : 6.6, h: 2.6, look: portrait ? 2.6 : 1.9, x: g0.x };          // fine: tre quarti da dietro, con il filobus o l'auto in vista
  const fov = portrait ? (I && I.t < INTRO_GO) || state === 'over' ? 72 : 62 : 50;
  if (Math.abs(camera.fov - fov) > .1) { camera.fov += (fov - camera.fov) * (I && I.t < .1 ? 1 : Math.min(1, dt * 6)); camera.updateProjectionMatrix(); }
  const f = Math.min(1, dt * (I ? 6 : 3.4)); for (const k in view) cam[k] += (view[k] - cam[k]) * (k === 'x' ? Math.min(1, dt * 9) : f);
  const follow = portrait ? .72 : .84, sh = g0.shake = Math.max(0, g0.shake - dt);      // nel salto la testa resta sotto lo specchietto
  camera.position.set(cam.x + Math.sin(cam.a) * cam.r + rand(-1, 1) * sh * .3, cam.h + g0.y * follow + rand(-1, 1) * sh * .3, Math.cos(cam.a) * cam.r + (state === 'over' ? 1.2 : 0));
  V.set(cam.x, cam.look + g0.y * follow, 0); if (play || (I && I.t >= INTRO_GO)) V.z = -3.2 * Math.max(0, Math.cos(cam.a)); else if (I) V.z = .6; else if (state === 'over') {
    V.z = 2.1; if (!portrait) { const dx = -2.1 * Math.cos(cam.a), dz = 2.1 * Math.sin(cam.a); V.x += dx; V.z += dz; camera.position.x += dx; camera.position.z += dz; }   // il pannello sta a sinistra
  }
  scene.fog.near = state === 'menu' ? 38 : 22; scene.fog.far = state === 'menu' ? 185 : 165;
  camera.lookAt(V);
  if (shoutT) placeShout(dt);
}
let frameN = 0;
function render() {
  const big = state === 'intro' && intro.t >= .95;
  if (big || (state === 'play' && frameN++ % 3 === 0)) {       // lo specchietto si aggiorna un frame ogni tre
    const hv = hero.visible, dv = drops.visible; const cv = crowns.map(m => m.visible); hero.visible = drops.visible = snow.visible = false; for (const m of crowns) m.visible = false; if (big) { const z = Math.min(.3, bus.position.z - 7.2); mirrorCam.position.set(bus.position.x * .75, 1.9, z); mirrorCam.lookAt(bus.position.x, 1.9, z + 10); }
    else { mirrorCam.position.set(g0.x, 2, .4); mirrorCam.lookAt(g0.x * .9 + g0.bx * .1, 1.75, 12); }
    renderer.setRenderTarget(mirrorRT); renderer.clear(); renderer.render(scene, mirrorCam); renderer.setRenderTarget(null); hero.visible = hv; drops.visible = dv; snow.visible = true; crowns.forEach((m, i) => { m.visible = cv[i]; });
  }
  renderer.shadowMap.needsUpdate = true; renderer.clear(); renderer.render(scene, camera);
  if (state === 'play' || big) { renderer.clearDepth(); renderer.render(hudScene, hudCam); }
}

/* ---------- Ciclo ---------- */
/* Risoluzione adattiva: scende se il dispositivo non regge e risale quando torna a farcela.
   Se dopo una risalita va di nuovo a scatti, aspetta il doppio prima di riprovare. */
let last = 0, slowT = 0, slowN = 0, good = 0, wait = 4, raised = false;
function adapt(real) {
  slowT += Math.min(real, .05); if (++slowN < 60) return;
  const avg = slowT / slowN; slowT = slowN = 0;
  if (avg > .0205) {
    if (raised) wait = Math.min(64, wait * 2);
    raised = false; good = 0;
    if (quality > Q_MIN) { quality = Math.max(Q_MIN, quality * .86); resize(); } else sun.castShadow = false;
  } else if (avg < .0178 && ++good >= wait) {
    good = 0; raised = true;
    if (!sun.castShadow) sun.castShadow = true; else if (quality < maxQuality()) { quality = Math.min(maxQuality(), quality * 1.12); resize(); } else raised = false;
  }
}
function frame(now) {
  requestAnimationFrame(frame); const real = (now - last) / 1000, dt = clamp(real, .001, 1 / 30); last = now; if (document.hidden) return;
  tick(dt); render();
  if (state !== 'over' && real < .25) adapt(real);
}
let scena;                                              // musica.js può mancare; si avvisa solo quando la scena cambia
function musica() {
  const s = state === 'over' ? null : state === 'play' ? (g0.level === 2 ? 'natale' : 'corsa') : state;
  if (s !== scena) window.Suoni?.musica?.(scena = s);
}
function tick(dt) { musica(); time += dt; if (state === 'intro') updateIntro(dt); if (state === 'play') { update(dt); hud(dt); } animate(dt); }
resize(); hero.rotation.y = 0; renderer.compile(scene, camera); $('play').disabled = false; $('play').textContent = T.play;
if (location.hash === '#debug') window.dbg = { get g() { return g0; }, get state() { return state; }, get ents() { return ents; }, get quality() { return quality; }, info: renderer.info, camera, hero, get intro() { return state === 'intro'; }, startIntro, skipIntro: () => endIntro(true), step: tick, draw: render, bus, adapt, makeHole, makePuddle, start, jump, move, dash, gameOver, stumble, add, sack, makePit, makeBlogger, LANES, shadowed, fenceGeo, MAT };
requestAnimationFrame(frame);
