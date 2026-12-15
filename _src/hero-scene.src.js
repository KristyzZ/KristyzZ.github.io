// 3D version of the circuit-board hero. Bundled with esbuild into assets/hero-scene.js (see _src/build.sh).
import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide,
  InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, Plane, PlaneGeometry, Points,
  PointsMaterial, Quaternion, Raycaster, RingGeometry, Scene, Vector2, Vector3, WebGLRenderer,
} from 'three';

const hero = document.querySelector('.hero');
const canvas = hero.querySelector('canvas');
const probe = hero.querySelector('.probe');
const still = matchMedia('(prefers-reduced-motion: reduce)');

const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const C = {};
function readColors() {
  C.line = new Color(css('--line')); C.accent = new Color(css('--accent'));
  C.bg = new Color(css('--bg')); C.muted = new Color(css('--muted'));
  C.base = C.line.clone().lerp(C.muted, 0.2);
}
readColors();

const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
renderer.setClearColor(0x000000, 0);
const scene = new Scene();
const camera = new PerspectiveCamera(38, 1, 0.1, 300);
const BASE = new Vector3(0, -27, 33);
camera.position.copy(BASE);

// ---- Traces: only horizontal, vertical and 45-degree segments, like a routed board ----
const GRID = 1, X = 46, Y = 30, COUNT = 420;
const dirs = [[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
const traces = [];
for (let i = 0; i < COUNT; i++) {
  let x = Math.round((Math.random() * 2 - 1) * X), y = Math.round((Math.random() * 2 - 1) * Y);
  let d = Math.floor(Math.random() * 4) * 2;
  const pts = [[x, y]];
  for (let s = 0; s < 3; s++) {
    const len = GRID * (1 + Math.floor(Math.random() * 4));
    x += dirs[d][0] * len; y += dirs[d][1] * len; pts.push([x, y]);
    d = (d + (Math.random() < 0.5 ? 1 : 7)) % 8;
  }
  const seg = pts.slice(1).map((p, j) => Math.hypot(p[0] - pts[j][0], p[1] - pts[j][1]));
  traces.push({ pts, seg, total: seg.reduce((a, b) => a + b, 0), glow: 0 });
}
const segments = [];
traces.forEach((t, ti) => t.pts.slice(1).forEach((p, j) => {
  const a = t.pts[j];
  segments.push({ ti, x: (a[0] + p[0]) / 2, y: (a[1] + p[1]) / 2, len: t.seg[j], ang: Math.atan2(p[1] - a[1], p[0] - a[0]) });
}));

const tracesMesh = new InstancedMesh(new BoxGeometry(1, 0.13, 0.05), new MeshBasicMaterial(), segments.length);
const m4 = new Matrix4(), q = new Quaternion(), zAxis = new Vector3(0, 0, 1), one = new Vector3();
segments.forEach((s, i) => {
  q.setFromAxisAngle(zAxis, s.ang);
  m4.compose(new Vector3(s.x, s.y, 0.03), q, one.set(s.len + 0.13, 1, 1));
  tracesMesh.setMatrixAt(i, m4);
});
scene.add(tracesMesh);

const ends = traces.flatMap((t, ti) => [[t.pts[0], ti], [t.pts[t.pts.length - 1], ti]]);
const viasMesh = new InstancedMesh(new RingGeometry(0.2, 0.36, 18), new MeshBasicMaterial({ side: DoubleSide }), ends.length);
ends.forEach(([p], i) => { m4.makeTranslation(p[0], p[1], 0.07); viasMesh.setMatrixAt(i, m4); });
scene.add(viasMesh);

// ---- Soft glow under the pointer ----
const glowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,.9)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new CanvasTexture(c);
})();
const glow = new Mesh(new PlaneGeometry(26, 26), new MeshBasicMaterial({ map: glowTex, transparent: true, blending: AdditiveBlending, depthWrite: false, opacity: 0 }));
glow.position.z = 0.01; scene.add(glow);

// ---- Signal pulses ----
const TRAIL = 6, MAXP = 70;
const pPos = new Float32Array(MAXP * TRAIL * 3), pCol = new Float32Array(MAXP * TRAIL * 3);
const pGeo = new BufferGeometry();
pGeo.setAttribute('position', new BufferAttribute(pPos, 3)); pGeo.setAttribute('color', new BufferAttribute(pCol, 3));
const dot = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(.4, 'rgba(255,255,255,.6)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new CanvasTexture(c); })();
const pointsMesh = new Points(pGeo, new PointsMaterial({ size: 1.1, map: dot, vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false }));
pointsMesh.frustumCulled = false; scene.add(pointsMesh);
let pulses = [];

function pointAt(t, d) {
  for (let i = 0; i < t.seg.length; i++) {
    if (d <= t.seg[i]) { const a = t.pts[i], b = t.pts[i + 1], k = d / t.seg[i]; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; }
    d -= t.seg[i];
  }
  return t.pts[t.pts.length - 1];
}

// ---- Pointer ----
const ray = new Raycaster(), plane0 = new Plane(new Vector3(0, 0, 1), 0), hit = new Vector3();
const mouse = { on: false, nx: 0, ny: 0, x: 0, y: 0 };
function move(e) {
  const r = hero.getBoundingClientRect();
  mouse.nx = ((e.clientX - r.left) / r.width) * 2 - 1; mouse.ny = -(((e.clientY - r.top) / r.height) * 2 - 1);
  ray.setFromCamera(new Vector2(mouse.nx, mouse.ny), camera);
  if (ray.ray.intersectPlane(plane0, hit)) { mouse.x = hit.x; mouse.y = hit.y; }
  mouse.on = true;
  if (probe) probe.textContent = `probe x:${mouse.x.toFixed(1)} y:${mouse.y.toFixed(1)}`;
  if (still.matches) frame(0, 0);
}
function leave() { mouse.on = false; if (probe) probe.textContent = 'move to tilt the board'; if (still.matches) frame(0, 0); }
hero.addEventListener('pointermove', move);
hero.addEventListener('pointerleave', leave);
hero.addEventListener('pointercancel', leave);
hero.addEventListener('pointerdown', e => { move(e); traces.filter(t => t.glow > 0.1).forEach(t => pulses.push({ t, d: 0 })); });

// ---- Layout ----
function resize() {
  const w = hero.clientWidth, h = hero.clientHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix(); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
}

// ---- Frame ----
const tmp = new Color(), look = new Vector3();
const R = 11;
function frame(dt, time) {
  // Camera drifts with the pointer and sways slowly when idle.
  const tx = BASE.x + mouse.nx * 5 + Math.sin(time * 0.00022) * 1.6, ty = BASE.y + mouse.ny * 3.5, tz = BASE.z;
  camera.position.x += (tx - camera.position.x) * 0.06; camera.position.y += (ty - camera.position.y) * 0.06; camera.position.z = tz;
  look.set(0, 0, 0); camera.lookAt(look); camera.updateMatrixWorld();

  for (const t of traces) {
    let dmin = 1e9;
    if (mouse.on) for (const p of t.pts) dmin = Math.min(dmin, Math.hypot(p[0] - mouse.x, p[1] - mouse.y));
    t.glow = mouse.on ? Math.max(0, 1 - dmin / R) : 0;
  }
  segments.forEach((s, i) => tracesMesh.setColorAt(i, tmp.copy(C.base).lerp(C.accent, Math.min(1, traces[s.ti].glow * 1.4))));
  ends.forEach(([, ti], i) => viasMesh.setColorAt(i, tmp.copy(C.base).lerp(C.accent, Math.min(1, traces[ti].glow * 1.4))));
  tracesMesh.instanceColor.needsUpdate = viasMesh.instanceColor.needsUpdate = true;

  glow.position.x += (mouse.x - glow.position.x) * 0.25; glow.position.y += (mouse.y - glow.position.y) * 0.25;
  glow.material.color.copy(C.accent);
  glow.material.opacity += ((mouse.on ? 0.32 : 0) - glow.material.opacity) * 0.1;

  // Spawn and move pulses.
  if (dt) {
    const near = traces.filter(t => t.glow > 0.15);
    if (near.length && pulses.length < MAXP && Math.random() < 0.5) pulses.push({ t: near[Math.random() * near.length | 0], d: 0 });
    else if (Math.random() < 0.04 && pulses.length < MAXP) pulses.push({ t: traces[Math.random() * traces.length | 0], d: 0 });
    pulses = pulses.filter(p => (p.d += dt * 0.013) < p.t.total);
  }
  let n = 0;
  for (const p of pulses) for (let i = 0; i < TRAIL; i++) {
    const d = p.d - i * 0.45; if (d < 0) break;
    const [x, y] = pointAt(p.t, d), f = 1 - i / TRAIL;
    pPos.set([x, y, 0.2], n * 3); pCol.set([C.accent.r * f, C.accent.g * f, C.accent.b * f], n * 3); n++;
  }
  pGeo.setDrawRange(0, n); pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;

  renderer.render(scene, camera);
}

let raf = 0, last = 0, visible = true;
const loop = now => { frame(Math.min(now - last, 50), now); last = now; raf = requestAnimationFrame(loop); };
function run() {
  cancelAnimationFrame(raf);
  if (still.matches) { pulses = []; frame(0, 0); return; }
  if (visible) { last = performance.now(); raf = requestAnimationFrame(loop); }
}
new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }).observe(hero);
new ResizeObserver(() => { resize(); if (still.matches) frame(0, 0); }).observe(hero);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { readColors(); if (still.matches) frame(0, 0); });
still.addEventListener('change', run);
resize(); run();
