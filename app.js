// Jugendstil München · virtual gallery
// One exhibition hall built with three.js from data/works.json. Every work keeps its
// provenance and licence; the catalogue view offers the same content without WebGL.
import * as THREE from 'three';

const ROOM = { w: 24, d: 14, h: 5 };
const EYE = 1.6;
const $ = (s) => document.querySelector(s);

const state = { data: null, works: [], rooms: {}, items: [], current: -1, ready: false };

// ---------- data + HTML views ----------
async function main() {
  state.data = await (await fetch('data/works.json')).json();
  state.works = state.data.works;
  state.data.rooms.forEach((r) => (state.rooms[r.id] = r));
  buildCatalog();
  bindUI();
  const view = viewFromHash();
  const startId = workFromHash();
  if (!webglAvailable()) {
    document.body.classList.add('no-webgl');
    setView(view === 'room' ? 'catalog' : view);
    return;
  }
  setView(view);
  await initScene();
  if (startId && view === 'room') select(state.works.findIndex((w) => w.id === startId), { fly: true });
}

// Images are served by their holders (AIC IIIF, Wikimedia Commons), not copied.
function img(w) { return w.image; }
function lic(w) { return state.data.licenses[w.license]; }
function esc(s) { return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

function buildCatalog() {
  const host = $('#catalog-list');
  host.innerHTML = state.data.rooms.map((r) => {
    const works = state.works.filter((w) => w.room === r.id);
    return `<section class="cat-room"><h2>${esc(r.title)}</h2><p>${esc(r.text)}</p><div class="cards">${works.map((w) => `
      <button class="card" data-id="${w.id}">
        <img src="${img(w)}" alt="${esc(w.title)} – ${esc(w.artist)}" loading="lazy">
        <span class="meta"><span class="t">${esc(w.title)}</span><span class="a">${esc(w.artist)}, ${esc(w.date)}</span><span class="lic">${esc(lic(w).label)}</span></span>
      </button>`).join('')}</div></section>`;
  }).join('');
  host.addEventListener('click', (e) => {
    const card = e.target.closest('.card');
    if (card) select(state.works.findIndex((w) => w.id === card.dataset.id), { fly: false });
  });
}

function infoHTML(w) {
  const l = lic(w);
  const room = state.rooms[w.room];
  const life = w.life ? ` (${esc(w.life)})` : '';
  return `
    <a href="${img(w)}" target="_blank" rel="noopener"><img src="${img(w)}" alt="${esc(w.title)}"></a>
    <p class="room-name">${esc(room ? room.title : '')}</p>
    <h2>${esc(w.title)}</h2>
    <p class="en">${esc(w.title_en)}</p>
    <dl>
      <dt>Künstler</dt><dd>${esc(w.artist)}${life}</dd>
      <dt>Datierung</dt><dd>${esc(w.date)}</dd>
      <dt>Technik</dt><dd>${esc(w.medium)}</dd>
      <dt>Institution</dt><dd>${esc(w.holder)}</dd>
      <dt>Lizenz</dt><dd><a class="lic" href="${l.url}" target="_blank" rel="noopener">${esc(l.label)}</a></dd>
    </dl>
    ${w.note ? `<p class="note">${esc(w.note)}</p>` : ''}
    <div class="links">
      <a href="${w.source_url}" target="_blank" rel="noopener">Quelle / Institution ↗</a>
      ${w.file_page && w.file_page !== w.source_url ? `<a href="${w.file_page}" target="_blank" rel="noopener">Datei bei Wikimedia Commons ↗</a>` : ''}
      ${state.ready && document.body.dataset.view !== 'room' ? `<a href="#werk/${w.id}" data-show="${w.id}">Im 3D-Raum zeigen →</a>` : ''}
    </div>`;
}

function select(i, { fly }) {
  if (i < 0 || i >= state.works.length) return;
  state.current = i;
  const w = state.works[i];
  $('#info-body').innerHTML = infoHTML(w);
  showInfo(true);
  $('#tour-label').textContent = `${i + 1} / ${state.works.length} · ${w.title}`;
  if (document.body.dataset.view === 'room') history.replaceState(null, '', `#werk/${w.id}`);
  if (fly && state.ready) flyTo(i);
}

function setView(v) {
  document.body.dataset.view = v;
  document.querySelectorAll('.views button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
  if (v !== 'room') showInfo(false);
  const hash = v === 'catalog' ? '#katalog' : v === 'sources' ? '#quellen' : '';
  history.replaceState(null, '', hash || location.pathname);
  if (v === 'room' && renderer) resize();
}

function viewFromHash() {
  if (location.hash === '#katalog') return 'catalog';
  if (location.hash === '#quellen') return 'sources';
  return 'room';
}
function workFromHash() { const m = location.hash.match(/^#werk\/(.+)$/); return m ? m[1] : null; }

function bindUI() {
  document.querySelectorAll('.views button').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
  $('.brand').addEventListener('click', (e) => { e.preventDefault(); setView(document.body.classList.contains('no-webgl') ? 'catalog' : 'room'); });
  $('#info-close').addEventListener('click', () => showInfo(false));
  $('#prev').addEventListener('click', () => select(state.current <= 0 ? state.works.length - 1 : state.current - 1, { fly: true }));
  $('#next').addEventListener('click', () => select((state.current + 1) % state.works.length, { fly: true }));
  $('#info').addEventListener('click', (e) => {
    const a = e.target.closest('[data-show]');
    if (!a) return;
    e.preventDefault();
    setView('room');
    select(state.works.findIndex((w) => w.id === a.dataset.show), { fly: true });
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') showInfo(false); });
}

function webglAvailable() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); }
  catch { return false; }
}

// ---------- 3D scene ----------
let renderer, scene, camera, clock;
const look = { yaw: 0, pitch: 0 };
const keys = new Set();
const pickables = [];
let tween = null;
let billboard = null;

const WALLS = {
  north: { c: new THREE.Vector3(0, 0, -ROOM.d / 2), right: new THREE.Vector3(1, 0, 0), n: new THREE.Vector3(0, 0, 1), rot: 0, len: ROOM.w },
  south: { c: new THREE.Vector3(0, 0, ROOM.d / 2), right: new THREE.Vector3(-1, 0, 0), n: new THREE.Vector3(0, 0, -1), rot: Math.PI, len: ROOM.w },
  east: { c: new THREE.Vector3(ROOM.w / 2, 0, 0), right: new THREE.Vector3(0, 0, 1), n: new THREE.Vector3(-1, 0, 0), rot: -Math.PI / 2, len: ROOM.d },
  west: { c: new THREE.Vector3(-ROOM.w / 2, 0, 0), right: new THREE.Vector3(0, 0, -1), n: new THREE.Vector3(1, 0, 0), rot: Math.PI / 2, len: ROOM.d },
};

async function initScene() {
  const host = $('#stage');
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = new THREE.Color('#e9e3d6');
  camera = new THREE.PerspectiveCamera(62, 1, 0.05, 100);
  camera.rotation.order = 'YXZ';
  camera.position.set(0, EYE, 3.5);
  clock = new THREE.Clock();

  scene.add(new THREE.HemisphereLight(0xfff8ec, 0x7a6a50, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 0.9);
  sun.position.set(4, 9, 6);
  scene.add(sun);

  await document.fonts.load('500 64px Newsreader').catch(() => {});
  buildRoom();
  const textures = await loadTextures();
  hangWorks(textures);

  resize();
  addEventListener('resize', resize);
  bindInput();
  state.ready = true;
  $('#loading').classList.add('done');
  setTimeout(() => $('#hint').classList.add('gone'), 7000);
  renderer.setAnimationLoop(frame);
}

function resize() {
  const host = $('#stage');
  const w = host.clientWidth, h = host.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h);
  camera.fov = w < 640 ? 74 : 62;
  // The detail panel covers the right side (wide screens) or the bottom (narrow screens):
  // shift the picture centre into the free part of the view.
  const open = !$('#info').hidden;
  const sx = open && w > 900 ? 420 : 0;
  const sy = open && w <= 900 ? Math.round($('#info').offsetHeight + 60) : 0;
  camera.aspect = (w + sx) / (h + sy);
  if (sx || sy) camera.setViewOffset(w + sx, h + sy, sx, sy, w, h);
  else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}

function showInfo(on) {
  $('#info').hidden = !on;
  if (renderer) resize();
}

function mat(color, rough = 0.85) { return new THREE.MeshStandardMaterial({ color, roughness: rough }); }

function parquet() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = 'hsl(30, 30%, 38%)';
  g.fillRect(0, 0, 512, 512);
  // herringbone-free plank floor: 16 rows of staggered planks with slight tone shifts
  for (let y = 0; y < 16; y++) for (let x = -1; x < 4; x++) {
    const l = 50 + ((x * 7 + y * 13 + 20) % 7);
    g.fillStyle = `hsl(31, 33%, ${l}%)`;
    const off = ((y * 37) % 4) * 32;
    g.fillRect(x * 128 + off + 1, y * 32 + 1, 126, 30);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(ROOM.w / 4, ROOM.d / 4);
  return t;
}

function buildRoom() {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.d), new THREE.MeshStandardMaterial({ map: parquet(), roughness: 0.7 }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.d), new THREE.MeshBasicMaterial({ color: '#d9d0bd' }));
  ceil.rotation.x = Math.PI / 2; ceil.position.y = ROOM.h;
  scene.add(ceil);
  // skylight with a gilded frame
  const skyFrame = new THREE.Mesh(new THREE.PlaneGeometry(14.4, 6.4), new THREE.MeshBasicMaterial({ color: '#b9974b' }));
  skyFrame.rotation.x = Math.PI / 2; skyFrame.position.y = ROOM.h - 0.01;
  scene.add(skyFrame);
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(14, 6), new THREE.MeshBasicMaterial({ color: '#fbf8ef' }));
  sky.rotation.x = Math.PI / 2; sky.position.y = ROOM.h - 0.02;
  scene.add(sky);

  for (const wall of Object.values(WALLS)) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(wall.len, ROOM.h), mat('#466253'));
    m.position.copy(wall.c).setY(ROOM.h / 2);
    m.rotation.y = wall.rot;
    scene.add(m);
    // frieze and skirting
    const frieze = new THREE.Mesh(new THREE.BoxGeometry(wall.len, 0.06, 0.04), mat('#b9974b', 0.5));
    frieze.position.copy(wall.c).addScaledVector(wall.n, 0.02).setY(3.9);
    frieze.rotation.y = wall.rot;
    scene.add(frieze);
    const band = new THREE.Mesh(new THREE.PlaneGeometry(wall.len, ROOM.h - 3.93), mat('#e9e0c9'));
    band.position.copy(wall.c).addScaledVector(wall.n, 0.005).setY((ROOM.h + 3.93) / 2);
    band.rotation.y = wall.rot;
    scene.add(band);
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(wall.len, 0.14, 0.04), mat('#2a2119'));
    skirt.position.copy(wall.c).addScaledVector(wall.n, 0.02).setY(0.07);
    skirt.rotation.y = wall.rot;
    scene.add(skirt);
  }
  // bench
  const bench = new THREE.Mesh(new THREE.BoxGeometry(3, 0.45, 0.6), mat('#3b2a1e', 0.6));
  bench.position.set(-2, 0.225, 0.5);
  scene.add(bench);
}

async function loadTextures() {
  const loader = new THREE.TextureLoader();
  loader.setCrossOrigin('anonymous');
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  let done = 0;
  const count = $('#load-count');
  return Promise.all(state.works.map((w) => new Promise((resolve) => {
    loader.load(img(w), (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = maxAniso;
      count.textContent = `${++done} / ${state.works.length}`;
      resolve(t);
    }, undefined, () => { count.textContent = `${++done} / ${state.works.length}`; resolve(null); });
  })));
}

function textTexture(lines, { w = 1024, h = 512, bg = null, color = '#f3ecd9', pad = 48 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
  let y = pad;
  for (const { text, font, size, col, gap = 10, maxLines = 99 } of lines) {
    g.font = `${font} ${size}px Newsreader, Georgia, serif`;
    g.fillStyle = col || color;
    const words = String(text).split(' ');
    let line = '', n = 0;
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (g.measureText(test).width > w - pad * 2 && line) {
        g.fillText(line, pad, y + size); y += size * 1.3; line = word;
        if (++n >= maxLines) { line = ''; break; }
      } else line = test;
    }
    if (line) { g.fillText(line, pad, y + size); y += size * 1.3; }
    y += gap;
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function placeOnWall(obj, wall, s, y, depth) {
  obj.position.copy(wall.c).addScaledVector(wall.right, s).addScaledVector(wall.n, depth).setY(y);
  obj.rotation.y = wall.rot;
}

function artworkSize(w, tex) {
  const ar = tex ? tex.image.width / tex.image.height : 0.75;
  const isPrint = /Radierung|Holzschnitt/.test(w.medium);
  let h = w.room === 'plakat' ? 1.95 : w.room === 'jugend' ? 1.6 : isPrint ? 1.05 : 1.7;
  if (w.id === 'eckmann-fuenf-schwaene') h = 3.0;
  let width = h * ar;
  if (width > 2.6) { width = 2.6; h = width / ar; }
  return { width, height: h, mat: isPrint ? 0.16 : 0 };
}

function hangWorks(textures) {
  const byWall = { north: [], east: [], south: [], west: [] };
  for (const r of state.data.rooms) byWall[r.wall].push({ kind: 'text', room: r, width: 2.0 });
  state.works.forEach((w, i) => {
    if (w.kind === 'sculpture') return;
    const size = artworkSize(w, textures[i]);
    const wallId = state.rooms[w.room].wall;
    // keep each room's works right after its wall text
    const list = byWall[wallId];
    let at = list.length;
    for (let k = list.length - 1; k >= 0; k--) { if (list[k].room?.id === w.room || list[k].work?.room === w.room) { at = k + 1; break; } }
    list.splice(at, 0, { kind: 'work', work: w, index: i, tex: textures[i], ...size, width: size.width + size.mat * 2 });
  });

  for (const [wallId, list] of Object.entries(byWall)) {
    const wall = WALLS[wallId];
    const total = list.reduce((a, it) => a + it.width, 0);
    const gap = (wall.len - total) / (list.length + 1);
    let s = -wall.len / 2 + gap;
    for (const it of list) {
      const center = s + it.width / 2;
      if (it.kind === 'text') addWallText(it.room, wall, center);
      else addArtwork(it, wall, center);
      s += it.width + gap;
    }
  }

  const amazon = state.works.findIndex((w) => w.kind === 'sculpture');
  if (amazon >= 0) addSculpture(amazon, textures[amazon]);
}

function addWallText(room, wall, s) {
  const tex = textTexture([
    { text: room.title, font: '500', size: 64, col: '#f3ecd9', gap: 18 },
    { text: room.text, font: '400', size: 34, col: '#d8d0bb' },
  ], { w: 1024, h: 760 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.48), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  placeOnWall(m, wall, s, 2.0, 0.012);
  scene.add(m);
}

function addArtwork(it, wall, s) {
  const { work: w, index, tex, height, mat: margin } = it;
  const artW = it.width - margin * 2;
  const cy = w.id === 'eckmann-fuenf-schwaene' ? 2.15 : 1.75;
  const group = new THREE.Group();
  const fw = artW + margin * 2 + 0.1, fh = height + margin * 2 + 0.1;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, 0.05), mat(/^Fotografie/.test(w.medium) ? '#c8b07a' : '#2b1f16', 0.5));
  frame.position.z = 0.025;
  group.add(frame);
  if (margin) {
    const passe = new THREE.Mesh(new THREE.PlaneGeometry(artW + margin * 2, height + margin * 2), mat('#f4efe2'));
    passe.position.z = 0.051;
    group.add(passe);
  }
  const art = new THREE.Mesh(new THREE.PlaneGeometry(artW, height), tex ? new THREE.MeshBasicMaterial({ map: tex }) : mat('#888'));
  art.position.z = 0.053;
  art.userData.index = index;
  group.add(art);
  pickables.push(art);

  // label
  const label = textTexture([
    { text: w.artist.split(';')[0], font: '600', size: 30, col: '#20262b', gap: 2 },
    { text: w.title, font: '500', size: 34, col: '#20262b', gap: 2, maxLines: 2 },
    { text: `${w.date} · ${state.data.licenses[w.license].label}`, font: '400', size: 24, col: '#5b6470' },
  ], { w: 640, h: 300, bg: '#f4efe2', pad: 28 });
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.225), new THREE.MeshBasicMaterial({ map: label }));
  plaque.position.set(fw / 2 + 0.32, -Math.min(fh / 2, 0.9) + 0.12, 0.01);
  plaque.userData.index = index;
  group.add(plaque);
  pickables.push(plaque);

  placeOnWall(group, wall, s, cy, 0.01);
  scene.add(group);
  state.items[index] = { pos: group.position.clone(), n: wall.n.clone(), w: fw, h: fh };
}

function addSculpture(index, tex) {
  const w = state.works[index];
  const g = new THREE.Group();
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.95, 0.9), mat('#ece5d3', 0.9));
  plinth.position.y = 0.475;
  g.add(plinth);
  const ar = tex ? tex.image.width / tex.image.height : 0.8;
  const h = 1.45, wd = h * ar;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(wd, h), tex ? new THREE.MeshBasicMaterial({ map: tex }) : mat('#888'));
  panel.position.y = 0.95 + h / 2 + 0.02;
  panel.userData.index = index;
  g.add(panel);
  pickables.push(panel);
  g.position.set(7.4, 0, 0);
  scene.add(g);
  billboard = g;
  state.items[index] = { pos: new THREE.Vector3(7.4, 0.95 + h / 2, 0), n: new THREE.Vector3(-1, 0, 0), w: wd, h, free: true };
}

// ---------- navigation ----------
function flyTo(i) {
  const it = state.items[i];
  if (!it) return;
  // Step back until the whole work fits into the visible part of the view (panel excluded).
  const host = $('#stage');
  const v = camera.view && camera.view.enabled ? camera.view : null;
  const fullH = v ? v.fullHeight : host.clientHeight;
  const t = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  const tanV = t * host.clientHeight / fullH;   // visible half-height per metre
  const tanH = t * host.clientWidth / fullH;    // visible half-width per metre
  const dist = Math.max(2.1, (it.h * 0.62) / tanV, (it.w * 0.62) / tanH);
  const to = it.pos.clone().addScaledVector(it.n, dist).setY(EYE);
  to.x = THREE.MathUtils.clamp(to.x, -ROOM.w / 2 + 0.6, ROOM.w / 2 - 0.6);
  to.z = THREE.MathUtils.clamp(to.z, -ROOM.d / 2 + 0.6, ROOM.d / 2 - 0.6);
  const dir = it.pos.clone().sub(to);
  const yaw = Math.atan2(-dir.x, -dir.z);
  const pitch = Math.atan2(it.pos.y - EYE, Math.hypot(dir.x, dir.z));
  let dy = yaw - look.yaw;
  dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  tween = { t: 0, dur: 1.3, from: camera.position.clone(), to, yaw0: look.yaw, dyaw: dy, p0: look.pitch, p1: pitch };
}

function bindInput() {
  const el = renderer.domElement;
  let down = null;
  el.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, moved: 0 }; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', (e) => {
    if (down) {
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      down.moved += Math.abs(dx) + Math.abs(dy);
      down.x = e.clientX; down.y = e.clientY;
      look.yaw += dx * 0.0042; look.pitch = THREE.MathUtils.clamp(look.pitch + dy * 0.0042, -1.1, 1.1);
      tween = null;
      $('#hint').classList.add('gone');
    } else if (e.pointerType === 'mouse') {
      el.style.cursor = pick(e) >= 0 ? 'pointer' : 'grab';
    }
  });
  el.addEventListener('pointerup', (e) => {
    if (down && down.moved < 8) { const i = pick(e); if (i >= 0) select(i, { fly: true }); }
    down = null;
  });
  el.addEventListener('wheel', (e) => { e.preventDefault(); tween = null; step(-Math.sign(e.deltaY) * 0.6, 0); }, { passive: false });
  addEventListener('keydown', (e) => {
    if (document.body.dataset.view !== 'room' || e.target.closest('input,textarea')) return;
    const k = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { keys.add(k); tween = null; e.preventDefault(); }
  });
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  addEventListener('blur', () => keys.clear());
}

const ray = new THREE.Raycaster();
function pick(e) {
  const r = renderer.domElement.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  const hit = ray.intersectObjects(pickables, false)[0];
  return hit && hit.distance < 14 ? hit.object.userData.index : -1;
}

function step(fwd, side) {
  const f = new THREE.Vector3(-Math.sin(look.yaw), 0, -Math.cos(look.yaw));
  const r = new THREE.Vector3(Math.cos(look.yaw), 0, -Math.sin(look.yaw));
  camera.position.addScaledVector(f, fwd).addScaledVector(r, side);
  camera.position.x = THREE.MathUtils.clamp(camera.position.x, -ROOM.w / 2 + 0.6, ROOM.w / 2 - 0.6);
  camera.position.z = THREE.MathUtils.clamp(camera.position.z, -ROOM.d / 2 + 0.6, ROOM.d / 2 - 0.6);
}

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (tween) {
    tween.t = Math.min(1, tween.t + dt / tween.dur);
    const k = ease(tween.t);
    camera.position.lerpVectors(tween.from, tween.to, k);
    look.yaw = tween.yaw0 + tween.dyaw * k;
    look.pitch = tween.p0 + (tween.p1 - tween.p0) * k;
    if (tween.t >= 1) tween = null;
  }
  if (keys.size) {
    const v = 3.2 * dt;
    if (keys.has('w') || keys.has('arrowup')) step(v, 0);
    if (keys.has('s') || keys.has('arrowdown')) step(-v, 0);
    if (keys.has('a')) step(0, -v);
    if (keys.has('d')) step(0, v);
    if (keys.has('arrowleft')) look.yaw += 1.6 * dt;
    if (keys.has('arrowright')) look.yaw -= 1.6 * dt;
  }
  camera.rotation.y = look.yaw;
  camera.rotation.x = look.pitch;
  if (billboard) billboard.rotation.y = Math.atan2(camera.position.x - billboard.position.x, camera.position.z - billboard.position.z);
  renderer.render(scene, camera);
}

main().catch((err) => {
  console.error(err);
  $('#loading .loading-text').textContent = 'Die Galerie konnte nicht geladen werden.';
});
