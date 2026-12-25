// WebGL picture of the match. Engine coordinates (x right of home seen from the catcher, y toward centre field, z up, metres)
// map to three.js as (x, z, -y). window.BD3.render draws one frame and returns the camera as a projector for the 2D overlay
// (zone, timing ring, labels), which bb-draw.js keeps painting on its own canvas above this one.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.188.0/build/three.module.min.js';

const R = window.BBRules, D = Math.PI / 180;
const E = (x, y, z) => new THREE.Vector3(x, z || 0, -y);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lam = (color, o) => new THREE.MeshLambertMaterial({ color, ...o });
function tex(w, h, paint, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function rng(seed) {
  let t = seed >>> 0;
  return () => { t = (t + 0x6d2b79f5) | 0; let r = Math.imul(t ^ (t >>> 15), t | 1); r ^= r + Math.imul(r ^ (r >>> 7), r | 61); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
}

// ---- the park ----
// Distance from home to the edge of the playing surface, by angle from the centre-field line.
function edge(a) {
  const t = Math.abs(a > Math.PI ? a - 2 * Math.PI : a), q = Math.PI / 4;
  if (t <= q) return R.fenceAt(Math.sin(t), Math.cos(t));
  return Math.min(100, 16 / Math.max(0.01, Math.sin(Math.min(t - q, Math.PI / 2))));
}
const arc = (a0, a1, n, off, z) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n, r = edge(a) + off; return E(r * Math.sin(a), r * Math.cos(a), typeof z === 'function' ? z(a) : z); });
// The wall drops to a low backstop behind home so the seats there can be seen.
const wallH = a => { const t = Math.abs(a > Math.PI ? a - 2 * Math.PI : a); return R.FENCE_H - 2 * clamp((t - 1.9) / 0.25, 0, 1); };
// A strip between two rows of points; u runs along the first row in units of uLen metres.
function ribbon(pa, pb, uLen, vRep) {
  const pos = [], uv = [], idx = [];
  let u = 0;
  for (let i = 0; i < pa.length; i++) {
    if (i) u += pa[i].distanceTo(pa[i - 1]) / (uLen || 1);
    pos.push(pa[i].x, pa[i].y, pa[i].z, pb[i].x, pb[i].y, pb[i].z);
    uv.push(u, 0, u, vRep || 1);
    if (i) { const a = 2 * i - 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// A flat patch on the ground from [x, y] engine points; higher layers win where patches overlap.
function flat(pts, mat, layer, holes) {
  const sh = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
  for (const h of holes || []) sh.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1]))));
  const g = new THREE.ShapeGeometry(sh);
  g.rotateX(-Math.PI / 2);
  return ground(g, mat, layer);
}
function ground(g, mat, layer) {
  const m = new THREE.Mesh(g, mat);
  m.position.y = layer * 0.006;
  m.receiveShadow = true;
  m.renderOrder = layer;
  return m;
}
const decal = (color, layer, o) => lam(color, { polygonOffset: true, polygonOffsetFactor: -layer, polygonOffsetUnits: -layer * 4, ...o });
const circle = (x, y, r, n) => Array.from({ length: n || 48 }, (_, i) => { const a = (i / (n || 48)) * Math.PI * 2; return [x + r * Math.cos(a), y + r * Math.sin(a)]; });
const quad = (x0, y0, x1, y1, w) => { const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), nx = (-dy / l) * w * 0.5, ny = (dx / l) * w * 0.5; return [[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]]; };

// Rows of empty seats: a back and a cushion per seat, an aisle every few metres.
function crowdTex(seat) {
  return tex(512, 256, (g, w, h) => {
    const rows = 4, rh = h / rows, n = 10, pw = w / n, c = new THREE.Color(seat), sh = k => '#' + c.clone().multiplyScalar(k).getHexString();
    g.fillStyle = sh(0.45); g.fillRect(0, 0, w, h);
    for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
      if (i === 0) continue;
      const x = i * pw + 4, y = j * rh;
      g.fillStyle = sh(1); g.fillRect(x, y + rh * 0.16, pw - 8, rh * 0.5);
      g.fillStyle = sh(1.25); g.fillRect(x, y + rh * 0.16, pw - 8, rh * 0.1);
      g.fillStyle = sh(0.72); g.fillRect(x, y + rh * 0.66, pw - 8, rh * 0.22);
    }
    g.fillStyle = '#aab3bf'; g.fillRect(0, 0, pw * 0.8, h);
  }, true);
}

function buildPark(scene) {
  const P = new THREE.Group(), PI = Math.PI, B = R.BASES, q = PI / 4;
  // sky
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1400, 24, 12), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, map: tex(4, 256, (g, w, h) => { const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, '#1f63c4'); l.addColorStop(0.36, '#4d97e6'); l.addColorStop(0.5, '#cfe7fb'); l.addColorStop(1, '#cfe7fb'); g.fillStyle = l; g.fillRect(0, 0, w, h); }) }));
  P.add(sky);
  const puff = tex(256, 128, (g, w, h) => { const r = rng(5); for (let i = 0; i < 9; i++) { const x = 50 + r() * 156, y = 60 + r() * 30, rad = 22 + r() * 26, gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); } });
  const cr = rng(9);
  for (let i = 0; i < 14; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, fog: false, transparent: true, opacity: 0.9, depthWrite: false })), a = cr() * PI * 2, el = (9 + cr() * 22) * D, k = 220 + cr() * 220;
    sp.position.set(1200 * Math.cos(el) * Math.sin(a), 1200 * Math.sin(el), -1200 * Math.cos(el) * Math.cos(a));
    sp.scale.set(k, k * 0.5, 1);
    P.add(sp);
  }
  // grass with mowing bands
  const grassT = tex(64, 256, (g, w, h) => { g.fillStyle = '#3f9a47'; g.fillRect(0, 0, w, h); g.fillStyle = '#4bab52'; g.fillRect(0, 0, w, h / 2); }, true);
  grassT.repeat.set(1, 700 / 13);
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), lam('#ffffff', { map: grassT }));
  grass.rotation.x = -PI / 2; grass.position.set(0, -0.01, -60); grass.receiveShadow = true;
  P.add(grass);
  // dirt
  const dirt = decal('#c58a55', 1), dirt2 = decal('#b97f4c', 2), white = decal('#f6f4ee', 3), mc = [0, R.RUBBER], sk = [];
  for (let i = 0; i <= 48; i++) { const a = (11.5 + (157 * i) / 48) * D; sk.push([mc[0] + 29 * Math.cos(a), mc[1] + 29 * Math.sin(a)]); }
  sk.push([0, -4.2]);
  const hd = B[1][0] - 3.4;
  P.add(flat(sk, dirt, 1, [[[0, 3.4], [hd, B[1][1]], [0, 2 * B[1][1] - 3.4], [-hd, B[1][1]]]]));
  P.add(flat(circle(0, R.RUBBER, 2.75), dirt2, 2), flat(circle(0, 0, 4), dirt, 2));
  P.add(ground(ribbon(arc(-PI, PI, 180, 0, 0), arc(-PI, PI, 180, -4.5, 0)), decal('#b98152', 1, { side: THREE.DoubleSide }), 1));
  // lines, boxes, plate, rubber: a thin set for the close cameras and a fat one that survives the far camera
  const thin = new THREE.Group(), fat = new THREE.Group();
  for (const [grp, w, k] of [[thin, 0.1, 1], [fat, 0.5, 2.4]]) {
    for (const sx of [-1, 1]) grp.add(flat(quad(sx * 0.4, 0.4, sx * 70.6, 70.6, w), white, 3));
    for (let i = 1; i <= 3; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.4 * k, 0.09, 0.4 * k), lam('#fbfaf5'));
      b.position.copy(E(B[i][0], B[i][1], 0.045)); b.rotation.y = q; b.castShadow = b.receiveShadow = true;
      grp.add(b);
    }
    // home plate: its back point is where the foul lines meet
    grp.add(flat([[-0.216 * k, 0.432 * k], [0.216 * k, 0.432 * k], [0.216 * k, 0.216 * k], [0, 0], [-0.216 * k, 0.216 * k]], white, 4));
    grp.add(flat(quad(-0.31 * k, R.RUBBER, 0.31 * k, R.RUBBER, 0.16 * k), white, 4));
  }
  for (const sx of [-1, 1]) {
    const x0 = sx * 0.37, x1 = sx * 1.59, y0 = -0.7, y1 = 1.13;
    for (const [a, b, c, d] of [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]]) thin.add(flat(quad(a, b, c, d, 0.07), white, 4));
  }
  P.add(thin, fat);
  // wall with advert panels, padding cap, foul poles
  const wallT = tex(2048, 128, (g, w, h) => {
    g.fillStyle = '#1d5a3c'; g.fillRect(0, 0, w, h);
    const cols = ['#f2c14e', '#e8eef5', '#e24b4b', '#3f8fe0', '#ff8a3a', '#e8eef5', '#58c27d', '#f2c14e'], words = ['FULL COUNT', 'JIKEHO', 'HOME RUN', 'PLAY BALL', 'STRIKE', 'JIKEHO', 'DIAMOND', 'SLUGGER'];
    cols.forEach((c, i) => { const x = i * 256 + 28; g.fillStyle = c; g.fillRect(x, 26, 200, 80); g.fillStyle = '#16233a'; g.font = '900 34px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(words[i], x + 100, 68, 180); });
  }, true);
  P.add(new THREE.Mesh(ribbon(arc(-q, q, 80, 0, 0), arc(-q, q, 80, 0, wallH), 110), lam('#ffffff', { map: wallT, side: THREE.DoubleSide })));
  const backT = tex(1024, 192, (g, w, h) => {
    g.fillStyle = '#17452f'; g.fillRect(0, 0, w, h);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 78px system-ui, sans-serif';
    [['FULL COUNT', '#f2c14e', '#12382a'], ['JIKEHO', '#e8eef5', '#1d3f73']].forEach(([s, ink, bg], i) => { g.fillStyle = bg; g.fillRect(i * 512 + 14, 30, 484, 138); g.strokeStyle = ink; g.lineWidth = 5; g.strokeRect(i * 512 + 14, 30, 484, 138); g.fillStyle = ink; g.fillText(s, i * 512 + 256, 102, 440); });
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(0, 0, w, 6);
  }, true);
  P.add(new THREE.Mesh(ribbon(arc(q, 2 * PI - q, 140, 0, 0), arc(q, 2 * PI - q, 140, 0, wallH), 5.2), lam('#ffffff', { map: backT, side: THREE.DoubleSide })));
  for (const sx of [-1, 1]) {
    const dug = new THREE.Group(), roof = new THREE.Mesh(new THREE.BoxGeometry(16, 0.3, 4), lam('#22304a')), pit = new THREE.Mesh(new THREE.BoxGeometry(15.6, 2.2, 3.4), lam('#0e1524')), bench = new THREE.Mesh(new THREE.BoxGeometry(14, 0.5, 0.6), lam('#c9d3de'));
    roof.position.y = 2.4; pit.position.y = 1.1; bench.position.set(0, 0.45, 1.2);
    dug.add(roof, pit, bench);
    dug.position.copy(E(sx * 26.2, 3.6, 0)); dug.rotation.y = sx * q;
    P.add(dug);
  }
  P.add(new THREE.Mesh(ribbon(arc(-PI, PI, 180, -0.15, wallH), arc(-PI, PI, 180, 1.6, a => wallH(a) + 0.3)), lam('#f2c14e', { side: THREE.DoubleSide })));
  for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 16, 8), lam('#ffd23f')); p.position.copy(E(sx * 71, 71, 8)); P.add(p); }
  // stands: lower bowl, a dark facade, upper bowl, rim. Centre field is left open for the batter's eye and the scoreboard.
  const A0 = 0, A1 = 2 * PI, N = 180, st = (off, z) => arc(A0, A1, N, off, z);
  P.add(new THREE.Mesh(ribbon(st(1.6, a => wallH(a) + 0.3), st(34, 18), 5.6, 8), lam('#ffffff', { map: crowdTex('#274a80'), side: THREE.DoubleSide })));
  P.add(new THREE.Mesh(ribbon(st(34, 18), st(34, 24)), lam('#1b2a45', { side: THREE.DoubleSide })));
  P.add(new THREE.Mesh(ribbon(st(34, 24), st(62, 44), 5.6, 8), lam('#ffffff', { map: crowdTex('#8a2f3a'), side: THREE.DoubleSide })));
  P.add(new THREE.Mesh(ribbon(st(62, 44), st(62, 50)), lam('#dfe6ee', { side: THREE.DoubleSide })));
  P.add(new THREE.Mesh(ribbon(st(62, 50), st(48, 53)), lam('#c9d3de', { side: THREE.DoubleSide })));
  P.add(new THREE.Mesh(ribbon(st(62, 0), st(62, 50)), lam('#9aa7b6', { side: THREE.DoubleSide })));
  const eye = new THREE.Mesh(new THREE.BoxGeometry(46, 15, 6), lam('#133d2a'));
  eye.position.copy(E(0, 127, 10.5));
  P.add(eye);
  const boardT = tex(1024, 384, (g, w, h) => {
    g.fillStyle = '#0c1422'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffd23f'; g.font = '900 120px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('FULL COUNT', w / 2, 120);
    g.strokeStyle = '#2b3d5c'; g.lineWidth = 4;
    for (let i = 0; i < 11; i++) g.strokeRect(62 + i * 82, 230, 82, 100);
    g.fillStyle = '#58d17a'; g.font = '800 54px system-ui, sans-serif';
    for (let i = 0; i < 9; i++) g.fillText(String(i + 1), 103 + i * 82, 282);
  });
  const board = new THREE.Mesh(new THREE.BoxGeometry(40, 13, 3), [lam('#1b2a45'), lam('#1b2a45'), lam('#1b2a45'), lam('#1b2a45'), new THREE.MeshBasicMaterial({ map: boardT }), lam('#1b2a45')]);
  board.position.copy(E(52, 142, 25.5)); board.rotation.y = -0.35;
  P.add(board);
  // floodlights
  const lampT = tex(128, 64, (g, w, h) => { g.fillStyle = '#28323f'; g.fillRect(0, 0, w, h); g.fillStyle = '#fffbe0'; for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(12 + i * 21, 12 + j * 20, 7.5, 0, 7); g.fill(); } });
  for (const a of [0.75, -0.75, 1.6, -1.6, 2.25, -2.25]) {
    const r = edge(a) + 64, pole = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.2, 74, 8), lam('#8d99a8')), lamp = new THREE.Mesh(new THREE.BoxGeometry(20, 10, 1.2), new THREE.MeshBasicMaterial({ map: lampT }));
    pole.position.copy(E(r * Math.sin(a), r * Math.cos(a), 37));
    lamp.position.copy(E(r * Math.sin(a), r * Math.cos(a), 76));
    lamp.lookAt(E(0, 40, 0));
    P.add(pole, lamp);
  }
  scene.add(P);
  return { thin, fat };
}

// ---- people ----
// Three builds of the same player: quick and lean, muscular, heavy slugger. Sizes are in metres before the figure is
// brought to a standard height. hs head, ls legs, ts trunk, as arms, th overall thickness, cw chest, waist, belly, leg, arm, neck.
const SPEC = {
  slim: { hs: 1, ls: 1.08, ts: 0.97, as: 1.03, th: 1, cw: 1.1, waist: 0.9, belly: 0, leg: 0.93, arm: 0.9, neck: 0.92, splay: 3 },
  normal: { hs: 0.98, ls: 1.04, ts: 1.02, as: 1.02, th: 1.22, cw: 1.2, waist: 1, belly: 0, leg: 1.02, arm: 1.06, neck: 1.05, splay: 6 },
  big: { hs: 1.02, ls: 0.97, ts: 1.05, as: 1, th: 1.32, cw: 1.12, waist: 1.26, belly: 0.04, leg: 1.1, arm: 1.12, neck: 1.2, splay: 12 },
};
// The cartoon cut of all three: a bigger head, hands and feet on a shorter body (about five heads tall), and a longer bat to match.
const CUT = { hs: 1.5, ls: 0.84, ts: 0.9, th: 1.1 }, EXT = 1.22, BAT = 1.25;
for (const k in SPEC) for (const m in CUT) SPEC[k][m] *= CUT[m];
let GRAD = null, LINE = null;
// cartoon shading in three steps, and a dark outline made by pushing a back-facing copy out along its normals
function toon(color, o) {
  if (!GRAD) { GRAD = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.RedFormat); GRAD.minFilter = GRAD.magFilter = THREE.NearestFilter; GRAD.needsUpdate = true; }
  return new THREE.MeshToonMaterial({ color, gradientMap: GRAD, ...o });
}
function lineMat() {
  if (!LINE) {
    LINE = new THREE.MeshBasicMaterial({ color: '#1c2340', side: THREE.BackSide });
    LINE.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed += normalize(normal) * 0.014;'); };
  }
  return LINE;
}
// A body part lofted through cross-sections [y, half width, half depth, z offset]: slightly squared ovals, so the chest is
// flat across the front and the shoulders run out from the neck in one surface.
function loft(rings, n, pw) {
  const pos = [], idx = [], e = 2 / (pw || 2.5), sg = v => (v < 0 ? -1 : 1);
  rings.forEach(([y, hw, hd, zo]) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); pos.push(hw * sg(c) * Math.pow(Math.abs(c), e), y, (zo || 0) + hd * sg(s) * Math.pow(Math.abs(s), e)); } });
  for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < n; i++) { const a = r * n + i, b = r * n + ((i + 1) % n), c = a + n, d = b + n; idx.push(a, c, b, b, c, d); }
  const cap = (r, up) => { const k = pos.length / 3, [y, , , zo] = rings[r]; pos.push(0, y, zo || 0); for (let i = 0; i < n; i++) { const a = r * n + i, b = r * n + ((i + 1) % n); if (up) idx.push(k, b, a); else idx.push(k, a, b); } };
  cap(0, false); cap(rings.length - 1, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const ringAt = (rings, y, k) => { for (let i = 0; i < rings.length - 1; i++) { const a = rings[i], b = rings[i + 1]; if (y <= b[0]) { const u = Math.max(0, (y - a[0]) / (b[0] - a[0])); return a[k] + (b[k] - a[k]) * u; } } return rings[rings.length - 1][k]; };
const lathe = pts => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(Math.max(0.0005, p[0]), p[1])), 16);
// a limb hanging down from its joint: radii at the top, the belly and the bottom
const limb = (len, a, b, c, bellyAt) => lathe([[0, -len - c * 0.5], [c * 0.8, -len - c * 0.25], [c, -len], [b, -len * (bellyAt || 0.4)], [a, -len * 0.06], [a * 0.8, 0.02], [0, 0.05]]);
const ball = r => new THREE.SphereGeometry(r, 14, 10);
// several pieces as one mesh: [geometry, x, y, z, sx, sy, sz, rotX, rotZ]
function merge(parts) {
  const pos = [], nor = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (const [g0, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0.clone();
    g.applyMatrix4(m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(rx, 0, rz)), new THREE.Vector3(sx, sy, sz)));
    for (const v of g.attributes.position.array) pos.push(v);
    for (const v of g.attributes.normal.array) nor.push(v);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return out;
}
const MAT = {};
// road: the visitors' grey shirt with the club colour kept on the cap, trim and socks, worn when both clubs would
// otherwise look alike
function looks(team, pants, road) {
  const key = team.color + '|' + team.color2 + '|' + pants + (road ? '|road' : '');
  if (!MAT[key]) {
    const c = new THREE.Color(team.color || '#35517a'), c2 = team.color2 && team.color2 !== team.color ? team.color2 : '#f1f1f1', j = road ? new THREE.Color('#8e97a3') : c;
    MAT[key] = { jersey: toon(j), cap: toon(c.clone().multiplyScalar(0.8)), pants: toon(pants), sock: toon(c.clone().multiplyScalar(0.7)), trim: toon(road ? c : c2), ink: j.r * 0.299 + j.g * 0.587 + j.b * 0.114 > 0.45 ? '#1b2430' : '#ffffff' };
  }
  return MAT[key];
}
// two club colours too close to tell apart on the field
function alike(a, b) {
  const x = new THREE.Color(a.color || '#35517a'), y = new THREE.Color(b.color || '#35517a');
  return Math.hypot(x.r - y.r, x.g - y.g, x.b - y.b) < 0.22;
}
const BASEMAT = {};
function baseMats() {
  if (!BASEMAT.skin) Object.assign(BASEMAT, { skin: toon('#eab890'), dark: toon('#22283a'), glove: toon('#a8632a'), bat: toon('#e3b168'), hair: toon('#2a1c14'), white: toon('#ffffff') });
  return BASEMAT;
}
const NUMT = {};
// the back of the shirt: name over number. Without a name, just the number (the small one on the chest).
function numMat(n, ink, name) {
  const key = n + ink + '|' + (name || '');
  if (!NUMT[key]) {
    NUMT[key] = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: tex(256, 256, (g, w, h) => {
      const other = ink === '#ffffff' ? '#1b2430' : '#ffffff';
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.strokeStyle = other; g.fillStyle = ink;
      if (name) { g.font = '900 46px system-ui, sans-serif'; g.lineWidth = 5; g.strokeText(name, w / 2, 40, 236); g.fillText(name, w / 2, 40, 236); }
      g.font = '900 ' + (name ? 168 : 210) + 'px system-ui, sans-serif'; g.lineWidth = 12;
      g.strokeText(String(n), w / 2, name ? 160 : 136, 240); g.fillText(String(n), w / 2, name ? 160 : 136, 240);
    }) });
  }
  return NUMT[key];
}

const GB = {};
function mkRig(build) {
  const S = SPEC[build], M = baseMats(), cache = GB[build] || (GB[build] = {}), geo = (name, make) => cache[name] || (cache[name] = make());
  const T = S.th, ts = S.ts, W = T * S.cw, wf = S.waist, bl = S.belly, A = T * S.arm, L = T * S.leg, th = 0.44 * S.ls, sh = 0.43 * S.ls, ua = 0.28 * S.as, fa = 0.25 * S.as, R = 0.108 * S.hs, hipY = th + sh + 0.07;
  const inner = new THREE.Group(), J = {}, tagged = { jersey: [], cap: [], pants: [], sock: [], trim: [] }, lines = [];
  // opt: tag (team material), line (outlined), flat (no shadow)
  const add = (parent, g, mat, opt) => {
    const me = new THREE.Mesh(g, mat || M.skin), o = opt || {};
    me.castShadow = !o.flat; parent.add(me);
    if (o.tag) tagged[o.tag].push(me);
    if (o.line) { const l = new THREE.Mesh(g, lineMat()); me.add(l); lines.push(l); }
    return me;
  };
  const joint = (parent, name, x, y, z) => { const j = new THREE.Group(); j.position.set(x, y, z); parent.add(j); J[name] = j; return j; };
  const hips = joint(inner, 'hips', 0, hipY, 0);
  add(hips, geo('pelvis', () => loft([[-0.14, 0.06 * T, 0.07 * T, 0], [-0.09, 0.15 * T * wf, 0.112 * T * wf, -0.008], [-0.02, 0.172 * T * wf, 0.124 * T * wf, -0.01], [0.06, 0.166 * T * wf, 0.118 * T * wf + bl * 0.3, -0.004 + bl * 0.3], [0.12, 0.158 * T * wf, 0.112 * T * wf + bl * 0.5, bl * 0.5]], 20, 2.6)), null, { tag: 'pants', line: true });
  add(hips, geo('belt', () => loft([[0.085, 0.164 * T * wf, 0.118 * T * wf + bl * 0.45, bl * 0.45], [0.13, 0.162 * T * wf, 0.116 * T * wf + bl * 0.5, bl * 0.5]], 20, 2.6)), M.dark, { flat: true });
  // trunk in one piece: waist, ribs, chest, then the shoulder line sloping up to the neck
  const sp = joint(hips, 'sp', 0, 0.12, 0), Wm = (W + T * wf) / 2;
  const TR = [[0, 0.158 * T * wf, 0.112 * T * wf + bl * 0.5, bl * 0.5], [0.1 * ts, 0.15 * T * wf, 0.108 * T * wf + bl, bl], [0.22 * ts, 0.17 * Wm, (0.118 * T * (wf + 1)) / 2 + bl * 0.6, 0.004 + bl * 0.6], [0.33 * ts, 0.192 * W, 0.126 * T, 0.01], [0.41 * ts, 0.204 * W, 0.12 * T, 0.008], [0.465 * ts, 0.2 * W, 0.104 * T, 0.002], [0.505 * ts, 0.15 * W, 0.086 * T, -0.004], [0.535 * ts, 0.085 * T, 0.07 * T, -0.006], [0.555 * ts, 0.058 * T, 0.058 * T, -0.004]];
  const fz = y => ringAt(TR, y, 3) + ringAt(TR, y, 2), bz = y => ringAt(TR, y, 3) - ringAt(TR, y, 2);
  add(sp, geo('torso', () => loft(TR, 22, 2.6)), null, { tag: 'jersey', line: true });
  add(sp, geo('placket', () => merge(Array.from({ length: 6 }, (_, i) => { const y0 = (0.03 + i * 0.075) * ts, y1 = y0 + 0.075 * ts; return [new THREE.BoxGeometry(0.03, Math.hypot(y1 - y0, fz(y1) - fz(y0)) + 0.002, 0.008), 0, (y0 + y1) / 2, (fz(y0) + fz(y1)) / 2 + 0.005, 1, 1, 1, -Math.atan2(fz(y1) - fz(y0), y1 - y0)]; }))), null, { tag: 'trim', flat: true });
  const num = add(sp, geo('back', () => new THREE.PlaneGeometry(0.27 * W, 0.27 * W)), null, { flat: true });
  num.position.set(0, 0.3 * ts, Math.min(bz(0.17 * ts), bz(0.3 * ts), bz(0.43 * ts)) - 0.008); num.rotation.y = Math.PI;
  const numF = add(sp, geo('front', () => new THREE.PlaneGeometry(0.1 * W, 0.1 * W)), null, { flat: true });
  numF.position.set(0.085 * W, 0.35 * ts, Math.max(fz(0.31 * ts), fz(0.39 * ts)) + 0.004);
  const neckY = 0.555 * ts;
  add(sp, geo('neck', () => new THREE.CylinderGeometry(0.05 * T * S.neck, 0.058 * T * S.neck, 0.1, 12)), null, { flat: true }).position.set(0, neckY + 0.03, -0.004);
  // head: the joint is at the top of the neck
  const hd = joint(sp, 'hd', 0, neckY + 0.05, 0), hy = R * 1.05;
  add(hd, geo('head', () => merge([[ball(R), 0, hy, 0, 0.9, 1.1, 0.98], [ball(R * 0.78), 0, hy - R * 0.42, R * 0.1, 0.86, 0.78, 0.9], [ball(R * 0.2), R * 0.88, hy - R * 0.05, -R * 0.02, 0.45, 1, 0.7], [ball(R * 0.2), -R * 0.88, hy - R * 0.05, -R * 0.02, 0.45, 1, 0.7], [ball(R * 0.13), 0, hy - R * 0.2, R * 0.94, 0.8, 1.1, 1]])), null, { line: true });
  const e = R * 0.157;
  add(hd, geo('eyes', () => merge([-1, 1].map(sx => [ball(e), sx * R * 0.34, hy + R * 0.04, R * 0.82, 1.5, 0.8, 0.4]))), M.white, { flat: true });
  add(hd, geo('pupils', () => merge([...[-1, 1].map(sx => [ball(e * 0.62), sx * R * 0.34, hy + R * 0.04, R * 0.85, 1, 1, 0.4]), [new THREE.BoxGeometry(R * 0.34, R * 0.045, R * 0.04), 0, hy - R * 0.52, R * 0.8]])), M.dark, { flat: true });
  add(hd, geo('hair', () => merge([[ball(R), 0, hy - R * 0.1, -R * 0.16, 0.93, 0.95, 0.92], ...[-1, 1].map(sx => [new THREE.BoxGeometry(R * 0.34, R * 0.06, R * 0.05), sx * R * 0.36, hy + R * 0.2, R * 0.84, 1, 1, 1, 0, -sx * 0.12])])), M.hair, { flat: true });
  add(hd, geo('cap', () => merge([[new THREE.SphereGeometry(R * 1.04, 18, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), 0, hy + R * 0.2, 0, 0.94, 1.02, 1], [new THREE.CylinderGeometry(R * 0.86, R * 0.86, R * 0.07, 18), 0, hy + R * 0.22, R * 0.62, 0.92, 1, 0.95], [ball(R * 0.09), 0, hy + R * 1.26, 0, 1, 0.6, 1]])), null, { tag: 'cap', line: true });
  const helmet = add(hd, geo('flap', () => merge([[ball(R * 0.5), R * 0.86, hy - R * 0.02, R * 0.02, 0.4, 1.05, 0.95]])), null, { tag: 'cap', line: true });
  // arms: sleeve to the middle of the upper arm, bare forearm, hands with thumbs
  const shY = 0.418 * ts + Math.min(0, 0.057 * ts - 0.06 * T);
  for (const [s, sx] of [['L', 1], ['R', -1]]) {
    const sj = joint(sp, 's' + s, sx * (0.2 * W - 0.018 * T), shY, 0);
    add(sj, geo('sleeve', () => merge([[ball(0.06 * T), 0, 0, 0, 1, 1, 1.02], [limb(ua * 0.6, 0.061 * T, 0.065 * A, 0.069 * A)]])), null, { tag: 'jersey', line: true });
    add(sj, geo('cuff', () => new THREE.CylinderGeometry(0.068 * A, 0.068 * A, 0.016, 14)), null, { tag: 'trim', flat: true }).position.y = -ua * 0.6;
    add(sj, geo('upper', () => limb(ua, 0.056 * A, 0.058 * A, 0.044 * A, 0.45)), null, { line: true });
    const el = joint(sj, 'e' + s, 0, -ua, 0);
    add(el, geo('fore', () => limb(fa, 0.046 * A, 0.05 * A, 0.033 * A, 0.3)), null, { line: true });
    const h = J['hand' + s] = joint(el, 'w' + s, 0, -fa - 0.045 * T, 0);
    add(h, geo('hand' + s, () => merge([[ball(0.05 * T * EXT), 0, 0, 0, 0.8, 1.15, 0.6], [ball(0.02 * T), -sx * 0.035 * T, 0.01, 0.025 * T, 0.8, 1.4, 0.8]])), null, { line: true });
  }
  const glove = add(J.handL, geo('glove', () => merge([[ball(0.1 * T), 0, -0.03, 0.01, 0.95, 1.15, 0.5], [ball(0.045 * T), -0.06 * T, 0.02, 0.01, 0.7, 1.2, 0.5]])), M.glove, { line: true });
  const bat = joint(J.handR, 'bat', 0, 0, 0);
  bat.scale.setScalar(BAT);
  add(bat, geo('bat', () => merge([[new THREE.CylinderGeometry(0.034, 0.014, 0.86, 10), 0, 0.27, 0], [ball(0.024), 0, -0.16, 0]])), M.bat, { line: true });
  // legs: knee-length trousers, long socks with a stripe, shoes
  for (const [s, sx] of [['L', 1], ['R', -1]]) {
    const hj = joint(hips, 'h' + s, sx * 0.092 * T * (1 + (wf - 1) * 0.6), -0.05, 0);
    add(hj, geo('thigh', () => limb(th, 0.1 * L, 0.104 * L, 0.068 * L, 0.38)), null, { tag: 'pants', line: true });
    const kj = joint(hj, 'k' + s, 0, -th, 0);
    add(kj, geo('knee', () => limb(sh * 0.42, 0.07 * L, 0.074 * L, 0.066 * L, 0.5)), null, { tag: 'pants', line: true });
    add(kj, geo('sock', () => limb(sh, 0.06 * L, 0.072 * L, 0.04 * T, 0.32)), null, { tag: 'sock', line: true });
    add(kj, geo('stripe', () => new THREE.CylinderGeometry(0.066 * L, 0.066 * L, 0.02, 14)), null, { tag: 'trim', flat: true }).position.y = -sh * 0.45;
    J['foot' + s] = add(kj, geo('shoe', () => merge([[ball(0.062 * T * EXT), 0, 0, 0, 0.95, 0.72, 2.1]])), M.dark, { line: true });
    J['foot' + s].position.set(0, -sh - 0.025, 0.05 * T);
  }
  // every build stands 1.84 m at a height of 180
  const norm = 1.84 / (hipY + 0.12 + neckY + 0.05 + R * 2.32);
  inner.scale.setScalar(norm);
  return { inner, J, tagged, lines, num, numF, glove, bat, helmet, hipY, norm, foot: 0.045 * T * EXT, ua, fb: fa + 0.045 * T, splay: S.splay, look: null, numKey: null, far: false };
}
// A place in the cast: one player at a time, in whichever build that player has.
function mkFigure() {
  return { root: new THREE.Group(), rigs: {}, cur: null, want: null, yaw: 0, key: null, last: null };
}
function dress(f, team, pants, number, name, road) {
  f.want = { L: looks(team, pants, road), number, name: name || '' };
}

// Poses are joint angles in degrees. tw: hips yaw, sp/hd: spine and head, s/e: shoulder and elbow, h/k: hip and knee,
// bat: the bat in the right hand, fw: metres the body has moved forward, sd: metres it has moved to its left,
// lean: the whole body tipped forward about the hips (negative: back), up: metres it is off the ground.
const ZERO = { tw: 0, fw: 0, sd: 0, lean: 0, up: 0, sp: [0, 0, 0], hd: [0, 0, 0], sL: [4, 0, 7], eL: [-12, 0, 0], sR: [4, 0, -7], eR: [-12, 0, 0], hL: [0, 0, 4], kL: 0, hR: [0, 0, -4], kR: 0, bat: [0, 0, 0] };
const pose = p => ({ ...ZERO, ...p });
const POSE = {
  stand: pose({}),
  ready: pose({ sp: [34, 0, 0], hd: [-24, 0, 0], sL: [-50, 0, 8], eL: [-28, 0, 0], sR: [-50, 0, -8], eR: [-28, 0, 0], hL: [-58, 0, 20], kL: 66, hR: [-58, 0, -20], kR: 66 }),
  crouch: pose({ sp: [20, 0, 0], hd: [-10, 0, 0], sL: [-78, 0, -12], eL: [-28, 0, 0], sR: [-15, 0, -12], eR: [-105, 0, 0], hL: [-112, 0, 38], kL: 142, hR: [-112, 0, -38], kR: 142 }),
  bunt: pose({ tw: 62, sp: [26, 18, 0], hd: [-10, 0, 0], sL: [-62, 0, 14], eL: [-38, 0, 0], sR: [-56, 0, -12], eR: [-48, 0, 0], hL: [-34, 0, 14], kL: 48, hR: [-34, 0, -14], kR: 48, bat: [0, 0, 96] }),
};
// A delivery, right-handed. The arms are given as directions in the trunk's own frame (x to his left, y up the spine,
// z out of the chest): aL/aR the upper arms, bL/bR the forearms. The stages are the ones a real delivery goes through:
// set, leg lift, the hands break as the stride starts, foot strike with the elbows level and the forearm up, the chest
// square to the plate with the forearm laid back, release with the trunk bent forward and tipped to the glove side,
// the arm carried on long and low across the body to outside the front knee with the chest down over the thigh,
// and the back leg landing. The ball leaves at 0.76.
const leg = (dx, dy, dz) => { const l = Math.hypot(dx, dy, dz); return [Math.atan2(-dz, -dy) / D, 0, Math.asin(dx / l) / D]; };
const PITCH = [
  [0, pose({ d: 1, tw: -90, hd: [0, 80, 0], sp: [3, 0, 0], aL: [0.15, -0.95, 0.25], bL: [-0.75, 0.35, 0.55], aR: [-0.15, -0.95, 0.25], bR: [0.75, 0.35, 0.55], hL: leg(0.07, -1, 0.04), kL: 5, hR: leg(-0.07, -1, 0.04), kR: 5 })],
  [0.26, pose({ d: 1, tw: -106, hd: [2, 92, 0], sp: [-4, -6, 6], aL: [0.2, -0.85, 0.48], bL: [-0.62, 0.62, 0.48], aR: [-0.2, -0.85, 0.48], bR: [0.62, 0.62, 0.48], hL: leg(-0.1, -0.12, 1), kL: 118, hR: leg(-0.05, -1, 0.06), kR: 14 })],
  [0.43, pose({ d: 1, tw: -92, fw: 0.3, hd: [0, 84, 0], sp: [4, -4, 2], aL: [0.5, -0.8, 0.33], bL: [0.72, -0.5, 0.48], aR: [-0.5, -0.86, -0.1], bR: [-0.68, -0.72, -0.15], hL: leg(0.62, -0.7, 0.36), kL: 62, hR: leg(-0.2, -0.95, 0.24), kR: 46 })],
  [0.58, pose({ d: 1, tw: -60, fw: 0.95, hd: [0, 78, 4], sp: [0, -26, 6], aL: [0.9, 0.08, 0.42], bL: [0.5, -0.25, 0.83], aR: [-0.95, 0.04, -0.3], bR: [-0.2, 0.94, -0.28], hL: leg(0.75, -0.55, 0.36), kL: 44, hR: leg(-0.72, -0.66, -0.2), kR: 18 })],
  [0.68, pose({ d: 1, tw: 0, fw: 1.15, hd: [4, 8, 0], sp: [-15, -12, -3], aL: [0.38, -0.88, 0.28], bL: [-0.25, 0.6, 0.76], aR: [-0.96, 0.12, -0.24], bR: [-0.12, 0.22, -0.97], hL: leg(0.12, -0.7, 0.7), kL: 52, hR: leg(-0.14, -0.84, -0.52), kR: 52 })],
  [0.76, pose({ d: 1, tw: 14, fw: 1.26, hd: [-22, -16, 12], sp: [26, 16, -14], aL: [0.32, -0.9, 0.3], bL: [-0.22, 0.68, 0.7], aR: [-0.72, 0.66, 0.2], bR: [-0.62, 0.7, 0.36], hL: leg(0.08, -0.84, 0.54), kL: 26, hR: leg(-0.2, -0.76, -0.62), kR: 70 })],
  [0.87, pose({ d: 1, tw: 34, fw: 1.3, hd: [-44, -34, 8], sp: [60, 38, -10], aL: [0.32, -0.85, -0.3], bL: [0, 0.62, 0.78], aR: [0.42, -0.3, 0.86], bR: [0.5, -0.42, 0.76], hL: leg(0.05, -0.8, 0.6), kL: 34, hR: leg(-0.55, -0.6, -0.58), kR: 90 })],
  [1, pose({ d: 1, tw: 52, fw: 1.3, hd: [-34, -44, 0], sp: [48, 26, -4], aL: [0.22, -0.9, 0.38], bL: [-0.1, 0.1, 0.99], aR: [0.5, -0.5, 0.7], bR: [0.42, -0.68, 0.6], hL: leg(0.18, -0.82, 0.54), kL: 50, hR: leg(-0.5, -0.8, 0.34), kR: 46 })],
];
// Other arms: the foot-strike, laid-back, release and finish keys changed.
const vary = (keys, ch) => keys.map((k, i) => [k[0], ch[i] ? { ...k[1], ...ch[i] } : k[1]]);
const PITCHES = [PITCH,
  // sidearm: the arm stays level with the shoulders all the way round, the trunk upright and turning rather than bending
  vary(PITCH, { 3: { aR: [-0.96, -0.05, -0.28], bR: [-0.7, 0.45, -0.55] }, 4: { sp: [-8, -12, 4], aR: [-0.97, 0, -0.25], bR: [-0.3, 0.05, -0.95] }, 5: { sp: [14, 22, 4], hd: [-12, -20, -4], aR: [-0.92, 0.12, 0.36], bR: [-0.8, 0.1, 0.59], kL: 40 }, 6: { sp: [36, 44, 4], aR: [0.35, -0.25, 0.9], bR: [0.7, -0.2, 0.68] } }),
  // submarine: he folds over the back leg as the hands break, the arm swings up behind him at foot strike, then the whole
  // trunk goes down flat and to the arm side on a deep front knee while the hand sweeps past just above the dirt, and
  // the arm whips up in front as the back leg swings wide around
  vary(PITCH, {
    1: { sp: [10, -6, 4], hd: [-6, 92, 0] },
    2: { fw: 0.3, sp: [34, -6, 10], hd: [-24, 80, 0], aL: [0.7, -0.5, 0.5], bL: [0.85, -0.3, 0.42], aR: [-0.3, -0.9, -0.3], bR: [-0.35, -0.85, -0.4], hL: leg(0.72, -0.6, 0.34), kL: 50, hR: leg(-0.2, -0.9, 0.36), kR: 72 },
    3: { fw: 1.1, tw: -55, sp: [40, -28, 30], hd: [-30, 70, -10], aL: [0.9, -0.2, 0.38], bL: [0.6, -0.5, 0.62], aR: [-0.75, 0.35, -0.56], bR: [-0.6, 0.6, -0.53], hL: leg(0.8, -0.45, 0.4), kL: 60, hR: leg(-0.75, -0.6, -0.25), kR: 30 },
    4: { fw: 1.3, tw: -5, sp: [55, -8, 40], hd: [-46, 4, -30], aL: [0.4, -0.85, 0.3], bL: [-0.2, 0.5, 0.84], aR: [-0.6, -0.75, -0.28], bR: [-0.45, -0.82, -0.35], hL: leg(0.12, -0.6, 0.79), kL: 82, hR: leg(-0.15, -0.7, -0.7), kR: 96 },
    5: { fw: 1.4, tw: 15, sp: [66, 26, 20], hd: [-58, -24, -16], aL: [0.36, -0.86, 0.36], bL: [-0.2, 0.6, 0.78], aR: [-0.66, -0.1, 0.74], bR: [-0.54, -0.05, 0.84], hL: leg(0.08, -0.58, 0.81), kL: 100, hR: leg(-0.25, -0.6, -0.76), kR: 90 },
    6: { fw: 1.45, tw: 40, sp: [45, 48, 10], hd: [-36, -40, 0], aL: [0.32, -0.85, -0.3], bL: [0, 0.62, 0.78], aR: [0.1, 0.2, 0.97], bR: [0.35, 0.5, 0.8], hL: leg(0.05, -0.72, 0.69), kL: 52, hR: leg(-0.8, -0.35, -0.5), kR: 72 },
    7: { fw: 1.45, tw: 70, sp: [30, 30, 0], hd: [-20, -70, 0], aR: [-0.1, -0.7, 0.7], bR: [0.3, -0.1, 0.95], hL: leg(0.16, -0.84, 0.52), kL: 40, hR: leg(-0.5, -0.78, 0.38), kR: 40 },
  }),
  // high kick: hands overhead and the knee to the chest, the leg swung out high, a longer stride, the arm coming
  // straight over the top with the trunk tipped hard to the glove side, and the back leg flying up after it
  vary(PITCH, {
    1: { sp: [-12, -6, 9], aL: [0.25, 0.85, 0.45], bL: [-0.55, 0.75, 0.35], aR: [-0.25, 0.85, 0.45], bR: [0.55, 0.75, 0.35], hL: leg(-0.12, 0.2, 1), kL: 126 },
    2: { fw: 0.36, sp: [-4, -4, 8], aL: [0.55, -0.6, 0.55], bL: [0.8, -0.2, 0.55], aR: [-0.55, -0.8, -0.2], bR: [-0.7, -0.68, -0.22], hL: leg(0.72, -0.3, 0.62), kL: 28, hR: leg(-0.22, -0.94, 0.24), kR: 52 },
    3: { fw: 1.12, sp: [-2, -28, 10], hL: leg(0.8, -0.48, 0.36), kL: 42, hR: leg(-0.76, -0.6, -0.24), kR: 14, aR: [-0.92, 0.2, -0.32], bR: [-0.25, 0.95, -0.2] },
    4: { fw: 1.34, sp: [-18, -12, -6] },
    5: { fw: 1.44, sp: [28, 14, -22], hd: [-24, -14, 20], aR: [-0.6, 0.77, 0.2], bR: [-0.5, 0.82, 0.28], kL: 22, hR: leg(-0.22, -0.66, -0.72), kR: 82 },
    6: { fw: 1.48, sp: [52, 40, -14], hR: leg(-0.5, -0.42, -0.76), kR: 98 },
    7: { fw: 1.48 },
  }),
];
// Batting, right-handed. Four ways to stand in: bent over the plate from the hips with the knees soft, the hands up by the
// back shoulder and the bat laid back over it (its angles come from tests/harness/poses.html?set=try, which turns a
// direction for the barrel into them). Each has its own load (the weight goes back and the hands with it while the
// pitch is on its way), then one swing: the hips fire first with the hands still back, contact with the front leg braced
// and the back knee driven in, the arms long through the ball, and the bat carried round over the front shoulder.
const STANCE = [
  pose({ lean: 10, sp: [12, -14, 0], hd: [-10, 72, 0], sR: [-48, 20, -40], eR: [-135, 0, 0], hL: [-30, 14, 16], kL: 38, hR: [-30, -14, -16], kR: 38, bat: [102, -11, 86] }),
  pose({ lean: 10, tw: 30, sp: [12, -34, 0], hd: [-10, 46, 0], sR: [-48, 20, -40], eR: [-135, 0, 0], hL: [-22, 14, 26], kL: 26, hR: [-32, -14, -12], kR: 40, bat: [104, -13, 80] }),
  pose({ lean: 8, sp: [24, -16, 0], hd: [-22, 72, 0], sR: [-48, 20, -40], eR: [-135, 0, 0], hL: [-50, 14, 22], kL: 66, hR: [-50, -14, -22], kR: 66, bat: [89, -27, 81] }),
  pose({ lean: 5, sp: [5, -12, 0], hd: [-4, 72, 0], sR: [-66, 20, -36], eR: [-138, 0, 0], hL: [-12, 14, 8], kL: 14, hR: [-12, -14, -8], kR: 14, bat: [101, 24, 103] }),
];
const LOAD = [
  pose({ lean: 10, tw: -14, sd: -0.07, sp: [12, -30, 4], hd: [-10, 98, 0], sR: [-50, 34, -46], eR: [-138, 0, 0], hL: [-44, 10, 8], kL: 60, hR: [-34, -14, -16], kR: 46, bat: [97, -19, 95] }),
  pose({ lean: 10, tw: -6, sd: -0.07, sp: [12, -30, 4], hd: [-10, 90, 0], sR: [-50, 34, -46], eR: [-138, 0, 0], hL: [-38, 10, 12], kL: 50, hR: [-34, -14, -16], kR: 46, bat: [102, -18, 91] }),
  pose({ lean: 8, tw: -10, sd: -0.05, sp: [24, -32, 4], hd: [-22, 94, 0], sR: [-50, 34, -46], eR: [-138, 0, 0], hL: [-58, 10, 14], kL: 78, hR: [-54, -14, -22], kR: 72, bat: [88, -35, 86] }),
  pose({ lean: 5, tw: -20, sd: -0.11, sp: [8, -36, 6], hd: [-4, 104, 0], sR: [-58, 34, -42], eR: [-138, 0, 0], hL: [-96, 0, 2], kL: 106, hR: [-24, -14, -12], kR: 34, bat: [109, -1, 113] }),
];
const SWING = [
  [0.12, pose({ lean: 8, tw: 30, sd: 0.06, sp: [12, -26, 6], hd: [4, 44, 0], sR: [-40, 0, -30], eR: [-124, 0, 0], hL: [-22, 0, 28], kL: 22, hR: [-10, 0, -18], kR: 46, bat: [108, 0, 62] })],
  [0.26, pose({ lean: 6, tw: 78, sd: 0.16, sp: [16, 22, 10], hd: [18, -56, 0], sR: [-66, 0, 20], eR: [-28, 0, 0], hL: leg(0.12, -0.88, 0.46), kL: 6, hR: leg(-0.08, -0.95, -0.3), kR: 34, bat: [0, 0, 94] })],
  [0.42, pose({ lean: 3, tw: 98, sd: 0.2, sp: [10, 46, 6], hd: [8, -90, 0], sR: [-88, 0, 34], eR: [-8, 0, 0], hL: leg(-0.05, -0.88, 0.47), kL: 4, hR: leg(0.04, -0.94, -0.33), kR: 32, bat: [-30, 0, 70] })],
  [0.7, pose({ tw: 110, sd: 0.2, sp: [2, 72, -6], hd: [0, -108, 0], sR: [-112, 0, 58], eR: [-84, 0, 0], hL: leg(-0.14, -0.88, 0.44), kL: 6, hR: leg(0.1, -0.93, -0.35), kR: 30, bat: [-140, 0, 44] })],
  [1, pose({ tw: 114, sd: 0.18, sp: [-4, 80, -8], hd: [0, -112, 0], sR: [-124, 0, 62], eR: [-110, 0, 0], hL: leg(-0.16, -0.89, 0.42), kL: 8, hR: leg(0.12, -0.93, -0.34), kR: 30, bat: [-178, 0, 30] })],
];
// Fielding and baserunning, right-handed (the glove is on the left hand), written like the delivery with the arms as directions.
const FIELD = {
  // the glove goes to the ball: over the head for a fly, in front of the chest for a throw, down in the dirt for a grounder
  hi: pose({ d: 1, sp: [-8, 0, 0], hd: [-26, 0, 0], aL: [0.2, 0.8, 0.56], bL: [0.05, 0.95, 0.3], aR: [-0.35, 0.3, 0.88], bR: [0.1, 0.9, 0.42], hL: leg(0.14, -1, 0.14), kL: 16, hR: leg(-0.14, -1, -0.12), kR: 20 }),
  mid: pose({ d: 1, sp: [12, 0, 0], hd: [-8, 0, 0], aL: [0.2, -0.45, 0.87], bL: [-0.12, 0.4, 0.9], aR: [-0.22, -0.55, 0.8], bR: [0.2, 0.3, 0.93], hL: leg(0.22, -1, 0.28), kL: 32, hR: leg(-0.22, -1, 0.22), kR: 32 }),
  lo: pose({ d: 1, sp: [68, 0, 0], hd: [-44, 0, 0], aL: [0.12, -0.3, 0.95], bL: [-0.06, -0.5, 0.86], aR: [-0.14, -0.3, 0.94], bR: [0.08, -0.5, 0.86], hL: leg(0.45, -0.5, 0.75), kL: 96, hR: leg(-0.45, -0.5, 0.75), kR: 96 }),
  // the ball brought in to the chest
  hold: pose({ d: 1, sp: [8, 0, 0], aL: [0.25, -0.82, 0.5], bL: [-0.6, 0.3, 0.74], aR: [-0.25, -0.82, 0.5], bR: [0.6, 0.3, 0.74], hL: leg(0.14, -1, 0.1), kL: 16, hR: leg(-0.14, -1, 0.04), kR: 14 }),
  // a dive: stretched out in the air, flat on the ground, up on one knee
  fly: pose({ d: 1, lean: 76, up: 0.4, sp: [4, 0, 0], hd: [-52, 0, 0], aL: [0.16, 0.96, 0.22], bL: [0.08, 0.99, 0.1], aR: [-0.5, 0.45, 0.74], bR: [-0.15, 0.9, 0.4], hL: leg(0.12, -1, -0.24), kL: 22, hR: leg(-0.16, -1, -0.06), kR: 48 }),
  prone: pose({ d: 1, lean: 87, sp: [0, 0, 0], hd: [-46, 0, 0], aL: [0.18, 0.97, 0.14], bL: [0.1, 0.99, 0.06], aR: [-0.62, 0.4, 0.68], bR: [-0.1, 0.92, 0.38], hL: leg(0.14, -1, -0.04), kL: 6, hR: leg(-0.2, -1, -0.02), kR: 24 }),
  rise: pose({ d: 1, lean: 14, sp: [26, 0, 0], hd: [-18, 0, 0], aL: [0.25, -0.75, 0.6], bL: [-0.55, 0.3, 0.78], aR: [-0.25, -0.75, 0.6], bR: [0.55, 0.3, 0.78], hL: leg(0.16, -0.22, 0.96), kL: 98, hR: leg(-0.12, -1, -0.16), kR: 100 }),
  // feet first into the bag: sitting back on one bent leg with the other out in front
  slide: pose({ d: 1, lean: -78, sp: [58, 0, 0], hd: [8, 0, 0], aL: [0.85, 0.3, 0.42], bL: [0.45, 0.85, 0.28], aR: [-0.85, 0.3, 0.42], bR: [-0.45, 0.85, 0.28], hL: [-14, 80, 0], kL: 116, hR: leg(-0.08, -1, 0.16), kR: 8 }),
};
const smooth = t => t * t * (3 - 2 * t);
const ARM = ['aL', 'bL', 'aR', 'bR'], unit = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
function slerp(a, b, t) {
  a = unit(a); b = unit(b);
  const d = clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1), w = Math.acos(d), s = Math.sin(w);
  if (s < 1e-3) return unit(a.map((v, i) => v + (b[i] - v) * t));
  const ka = Math.sin((1 - t) * w) / s, kb = Math.sin(t * w) / s;
  return a.map((v, i) => v * ka + b[i] * kb);
}
// The same pose with its arms as directions, so that it can be blended with one written that way.
function dirs(p) {
  if (p.d) return p;
  if (p.dd) return p.dd;
  const o = { ...p, d: 1 };
  for (const [s, z] of [['L', 6], ['R', -6]]) {
    const sh = p['s' + s], el = p['e' + s];
    o['b' + s] = VT.set(0, -1, 0).applyEuler(EU.set(el[0] * D, el[1] * D, el[2] * D)).applyEuler(EU.set(sh[0] * D, sh[1] * D, (sh[2] + z) * D)).toArray();
    o['a' + s] = VT.set(0, -1, 0).applyEuler(EU).toArray();
  }
  return (p.dd = o);
}
function mix(a, b, t) {
  const o = {};
  if (!a.d !== !b.d) { a = dirs(a); b = dirs(b); }
  for (const k in ZERO) o[k] = Array.isArray(ZERO[k]) ? a[k].map((v, i) => v + (b[k][i] - v) * t) : a[k] + (b[k] - a[k]) * t;
  if (a.d && b.d) { o.d = 1; for (const k of ARM) o[k] = slerp(a[k], b[k], t); }
  return o;
}
function keyed(keys, t) {
  t = clamp(t, 0, 1);
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  return mix(keys[i][1], keys[i + 1][1], smooth(clamp((t - keys[i][0]) / (keys[i + 1][0] - keys[i][0]), 0, 1)));
}
// The batter: form 0..3, load 0..1 (how far into the load while waiting), sw the swing 0..1, or 0 before it.
function batPose(form, load, sw) {
  const f = STANCE[form] ? form : 0, loaded = mix(STANCE[f], LOAD[f], smooth(clamp(load, 0, 1)));
  return sw > 0 ? keyed([[0, loaded], ...SWING], sw) : loaded;
}
function runPose(t) {
  const a = t * Math.PI * 2, s = Math.sin(a);
  return pose({ sp: [14, 0, 0], hd: [-10, 0, 0], sL: [42 * s, 0, 6], eL: [-86, 0, 0], sR: [-42 * s, 0, -6], eR: [-86, 0, 0], hL: [-12 - 42 * s, 0, 2], kL: 12 + 66 * Math.max(0, Math.cos(a)), hR: [-12 + 42 * s, 0, -2], kR: 12 + 66 * Math.max(0, -Math.cos(a)) });
}
// After the pitch: down in a fielding stance facing the plate, and the short steps back to the rubber (t in steps, fw metres still to go).
const GUARD = pose({ sp: [26, 0, 0], hd: [-18, 0, 0], sL: [-42, 0, -10], eL: [-84, 0, 0], sR: [-38, 0, 10], eR: [-80, 0, 0], hL: [-44, 0, 9], kL: 62, hR: [-44, 0, -9], kR: 62 });
function backStep(t, fw) {
  const a = t * Math.PI * 2, c = Math.sin(a);
  return pose({ fw, sp: [8, 0, 0], hd: [-6, 0, 0], sL: [-10 + 8 * c, 0, 7], eL: [-40, 0, 0], sR: [-10 - 8 * c, 0, -7], eR: [-40, 0, 0], hL: [-10 + 16 * c, 0, 4], kL: 10 + 34 * Math.max(0, Math.cos(a)), hR: [-10 - 16 * c, 0, -4], kR: 10 + 34 * Math.max(0, -Math.cos(a)) });
}
// A fielder's throw is the second half of the delivery made on the spot: 0.5 the arm back, 0.76 the ball away, 1 the finish.
const throwPose = u => { const p = keyed(PITCH, u); p.fw = 0; return p; };
const reach = z => (z < 1.2 ? mix(FIELD.lo, FIELD.mid, smooth(clamp((z - 0.3) / 0.8, 0, 1))) : mix(FIELD.mid, FIELD.hi, smooth(clamp((z - 1.3) / 1, 0, 1))));
const DIVE = [[0.22, FIELD.fly], [0.32, FIELD.prone], [0.56, FIELD.prone], [0.82, FIELD.rise], [1, FIELD.hold]];
// up from a slide: through a squat over the feet
const RISE = [[0, FIELD.slide], [0.5, POSE.crouch], [1, POSE.stand]];
const VT = new THREE.Vector3(), VU = new THREE.Vector3(), DOWN = new THREE.Vector3(0, -1, 0), QI = new THREE.Quaternion(), EU = new THREE.Euler();
// the parts that can be the lowest when the body is not upright, with their thickness
const LIE = [['hips', 0.14], ['sL', 0.1], ['sR', 0.1], ['handL', 0.05], ['handR', 0.05], ['hd', 0.02]];
// Puts a figure at engine (x, y), turned to face (dx, dy), in the given pose.
// o: { left, scale, bat, bare (no glove: a runner), who (the player: height, build), far, turn (0..1: how much of the way round to the new facing this frame) }
function place(f, x, y, dx, dy, p, o) {
  const who = o.who || {}, b = SPEC[who.build] ? who.build : 'normal';
  let g = f.rigs[b];
  if (!g) { g = f.rigs[b] = mkRig(b); f.root.add(g.inner); }
  if (f.cur !== g) { if (f.cur) f.cur.inner.visible = false; g.inner.visible = true; f.cur = g; }
  const w = f.want;
  if (w) {
    if (g.look !== w.L) { g.look = w.L; for (const tag in g.tagged) for (const m of g.tagged[tag]) m.material = w.L[tag]; }
    const key = w.number == null ? '' : w.number + w.L.ink + w.name;
    if (g.numKey !== key) { g.numKey = key; g.num.visible = g.numF.visible = w.number != null; if (w.number != null) { g.num.material = numMat(w.number, w.L.ink, w.name); g.numF.material = numMat(w.number, w.L.ink); } }
  }
  const J = g.J, left = !!o.left, k = (o.scale || 1) * (clamp(+who.height || 180, 160, 205) / 180), kk = k * g.norm, sp = g.splay;
  const r = (j, a, z) => j.rotation.set(a[0] * D, a[1] * D, (a[2] + (z || 0)) * D);
  f.root.visible = true;
  if (dx || dy) { const ya = Math.atan2(dx, -dy); f.yaw = o.turn ? f.yaw + Math.atan2(Math.sin(ya - f.yaw), Math.cos(ya - f.yaw)) * o.turn : ya; }
  f.root.rotation.y = f.yaw;
  f.root.scale.set(left ? -k : k, k, k);
  g.num.scale.x = g.numF.scale.x = left ? -1 : 1;
  const sd = p.sd * (left ? -1 : 1);
  f.root.position.set(x + Math.sin(f.yaw) * p.fw + Math.cos(f.yaw) * sd, 0, -y + Math.cos(f.yaw) * p.fw - Math.sin(f.yaw) * sd);
  J.hips.rotation.set(p.lean * D, p.tw * D, 0);
  r(J.sp, p.sp); r(J.hd, p.hd); r(J.hL, p.hL); r(J.hR, p.hR); r(J.bat, p.bat);
  if (p.d) {
    for (const s of ['L', 'R']) {
      const a = VT.fromArray(unit(p['a' + s])), q = J['s' + s].quaternion.setFromUnitVectors(DOWN, a);
      J['e' + s].quaternion.setFromUnitVectors(DOWN, VU.fromArray(unit(p['b' + s])).applyQuaternion(QI.copy(q).invert()));
    }
  } else { r(J.sL, p.sL, sp); r(J.eL, p.eL); r(J.sR, p.sR, -sp); r(J.eR, p.eR); }
  J.kL.rotation.x = p.kL * D; J.kR.rotation.x = p.kR * D;
  g.bat.visible = g.helmet.visible = !!o.bat; g.glove.visible = !o.bat && !o.bare;
  // outlines are too thin to see from the far camera
  if (g.far !== !!o.far) { g.far = !!o.far; for (const l of g.lines) l.visible = !g.far; }
  // stand the lower foot on the ground, or whatever is lowest when he is down
  J.hips.position.y = g.hipY;
  f.root.updateMatrixWorld(true);
  let low = Math.min(J.footL.getWorldPosition(VT).y, J.footR.getWorldPosition(VT).y) - g.foot * kk;
  if (p.lean) for (const [j, r] of LIE) low = Math.min(low, J[j].getWorldPosition(VT).y - r * kk);
  J.hips.position.y = g.hipY - low / kk;
  f.root.position.y = p.up * k;
  if (!o.bat) return;
  // the lower hand takes the handle just under the upper one: turn the shoulder and bend the elbow until it reaches
  // (short arms across a broad chest: the top arm first gives, a few degrees at a time and whichever way helps most, until the other hand can get there)
  const A = g.ua, B = g.fb, d = VT, far = () => { f.root.updateMatrixWorld(true); return J.sp.worldToLocal(J.bat.localToWorld(d.set(0, -0.1 / BAT, 0))).sub(J.sL.position).length(); };
  for (let n = 0, now = far(); n < 16 && now > A + B - 0.005; n++) {
    let best = null;
    for (const [j, ax] of [[J.sR, 'x'], [J.sR, 'y'], [J.sR, 'z'], [J.eR, 'x']]) for (const sg of [-1, 1]) {
      j.rotation[ax] += sg * 4 * D; const l = far(); j.rotation[ax] -= sg * 4 * D;
      if (!best || l < best[0]) best = [l, j, ax, sg];
    }
    if (best[0] >= now) break;
    best[1].rotation[best[2]] += best[3] * 4 * D; now = best[0];
  }
  far();
  const len = clamp(d.length(), 0.08, A + B - 0.005);
  const bend = Math.PI - Math.acos(clamp((A * A + B * B - len * len) / (2 * A * B), -1, 1));
  J.eL.rotation.set(-bend, 0, 0);
  J.sL.quaternion.setFromUnitVectors(VU.set(0, -A - B * Math.cos(bend), B * Math.sin(bend)).normalize(), d.normalize());
}

// ---- the scene ----
const S = { ok: null };
function init() {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#cfe7fb', 260, 1500);
  scene.add(new THREE.HemisphereLight('#dcecff', '#5d7a4c', 1.5));
  const sun = new THREE.DirectionalLight('#fff3de', 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  scene.add(sun, sun.target);
  const park = buildPark(scene), cam = new THREE.PerspectiveCamera(40, 1, 0.3, 3000);
  const figs = Array.from({ length: 15 }, () => { const f = mkFigure(); scene.add(f.root); return f; });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), lam('#ffffff', { emissive: '#55524a' }));
  ball.castShadow = true;
  const blob = new THREE.Mesh(new THREE.CircleGeometry(1, 20), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.32, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; blob.renderOrder = 6;
  const ring = (a, b, col) => { const m = new THREE.Mesh(new THREE.RingGeometry(a, b, 40), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; m.position.y = 0.06; m.renderOrder = 7; scene.add(m); return m; };
  scene.add(ball, blob);
  const sg = new THREE.BufferGeometry(), si = [];
  sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(10 * 2 * 3), 3));
  for (let i = 0; i < 9; i++) si.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  sg.setIndex(si);
  const sweep = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false }));
  sweep.frustumCulled = false; sweep.visible = false;
  scene.add(sweep);
  Object.assign(S, { ok: true, canvas, renderer, scene, sun, park, cam, figs, ball, blob, sweep, ringSel: ring(2.1, 2.8, '#ffd84d'), ringLand: ring(2.3, 2.9, '#ffffff'), size: '', fc: null, mode: '' });
}

function shadowFor(mode) {
  if (S.mode === mode) return;
  S.mode = mode;
  const far = mode === 'field', h = far ? 140 : 30, t = far ? E(0, 62, 0) : E(0, 9, 0), c = S.sun.shadow.camera;
  S.sun.target.position.copy(t);
  S.sun.position.copy(t).add(new THREE.Vector3(-150, 260, 110));
  c.left = -h; c.right = h; c.top = h; c.bottom = -h; c.near = 50; c.far = 700;
  c.updateProjectionMatrix();
  S.sun.shadow.normalBias = far ? 0.25 : 0.03;
  S.park.thin.visible = !far; S.park.fat.visible = far;
}
function aim(pos, look, F, W, H, cy, near, jx, jy) {
  const c = S.cam;
  c.fov = (2 * Math.atan(H / 2 / F)) / D; c.aspect = W / H; c.near = near; c.far = 3200;
  c.position.copy(pos); c.lookAt(look);
  c.setViewOffset(W, H, jx || 0, H / 2 - cy + (jy || 0), W, H);
  c.updateProjectionMatrix(); c.updateMatrixWorld(true);
  return F;
}
const frac = s => s.tick + s.acc / 20000;
const SWING_MS = 340;
const pantsOf = side => (side === 'home' ? '#f3f1ea' : '#aeb4bd');

// What the engine is about to do, found by running a copy of the game ahead: the first event of this type within n ticks
// of this play, with the height of the ball at that moment. (A PvP picture is a view laid over the real state.)
function ahead(s, n, type) {
  const c = R.restore(R.snapshot(Object.getPrototypeOf(s) === Object.prototype ? s : Object.getPrototypeOf(s)));
  for (let id = c.evId; n > 0 && c.phase === 'play'; n--, id = c.evId) {
    R.step(c, null, R.DT_MS);
    const e = c.events.find(q => q.id > id && q.type === type);
    if (e) return { ...e, z: c.ball.z };
  }
  return null;
}

// o: { view, top, bottom, now, user }. Returns the projector { gl, F, cx, pt(x, y, z) -> [sx, sy, depth], mound }.
function render(host, W, H, dpr, s, m, o) {
  if (S.ok === null) { try { init(); } catch (e) { S.ok = false; console.warn('3D off', e); } }
  if (!S.ok) return null;
  if (S.canvas.parentNode !== host) host.appendChild(S.canvas);
  const sz = [W, H, dpr].join();
  if (S.size !== sz) { S.size = sz; S.renderer.setPixelRatio(dpr); S.renderer.setSize(W, H, false); }
  const pitchView = o.view === 'pitch', mound = pitchView && o.user && s.userFields, avail = Math.max(120, H - o.top - o.bottom), Z = R.ZONE;
  const bt = s.teams[s.batSide], ft = s.teams[s.fldSide], now = o.now, b = s.ball, pl = s.play;
  // a short shake of the picture when bat meets ball
  const sh = m.fx && now - m.fx.at < 240 ? (1 - (now - m.fx.at) / 240) * 9 : 0, jx = sh * Math.sin(now * 0.09), jy = sh * Math.cos(now * 0.13);
  // The camera: where each view wants it (T), eased moves inside a view, and a flight from one view to the next.
  const dtc = clamp(now - (S.camAt || now), 0, 400), ease = r => 1 - Math.pow(1 - r, dtc / 16.7), dyn = S.dyn || (S.dyn = { push: 0 });
  const windK = sel0 => (sel0 && sel0.stage === 'windup' ? clamp((frac(s) - sel0.at) / 30, 0, 1) : 0), fl = s.phase === 'flight' && s.pitch ? clamp((frac(s) - s.pitch.t0) / (s.pitch.t1 - s.pitch.t0), 0, 1) : 0;
  // closing in on the duel: a little through the wind-up, more as the ball comes
  dyn.push += ((fl ? 0.45 + 0.55 * fl : 0.45 * smooth(windK(s.sel))) - dyn.push) * ease(fl ? 0.3 : 0.1);
  const sway = [Math.sin(now / 1700) * 0.03, Math.sin(now / 1300) * 0.015], k = dyn.push;
  let T, bigT = 1, vmode = pitchView ? 'pitch' : 'field';
  // a ball in play is carried a little past the last tick, so 60 Hz frames stay smooth
  const carry = b.mode === 'hit' && (s.phase === 'play' || s.phase === 'dead') ? s.acc / 1e6 : 0, bx = b.x + b.vx * carry, by = b.y + b.vy * carry, bz = Math.max(0, b.z + b.vz * carry);
  const hc = m.hrCam, sure = !pitchView && !!hc && b.mode === 'hit' && now - hc.at < 12000;
  const open = bt.lineup[s.batter] && bt.lineup[s.batter].bats === 'L' ? -1 : 1;
  if (mound) T = { p: E(-4 + sway[0] * 8, R.RUBBER + 60 - 9 * k, 6 - 1.2 * k + sway[1] * 8), l: E(0, 0, Z.midZ), F: Math.min(avail * 19, W * 13) * (1 + 0.1 * k), cy: o.top + avail * 0.36, near: 2 };
  else if (pitchView) T = { p: E(sway[0] + open * 0.28 * clamp((W / avail - 0.8) / 0.8, 0, 1), -4.4 + 0.55 * k, 1.5 - 0.1 * k + sway[1]), l: E(0, 14, 0.98), F: Math.min(W * 1.9, avail * 1.62) * (1 + 0.07 * k), cy: o.top + avail * 0.4, near: 0.25 };
  else if (sure) {
    // a ball that is plainly gone is followed from low behind it: the camera sets off from behind the plate along the ball's
    // line and climbs slowly, looking half way up to the ball so that the wall and the stands it is heading for stay in the
    // picture, and closing in as the ball comes down toward them
    const u = Math.hypot(bx, by), g = 0.35 * u - 10, cz = 2.4 + 0.05 * u, F0 = Math.max(W, H) * 0.8, cy = o.top + avail * 0.5;
    const up = Math.atan2(bz - cz, Math.max(1, u - g)) / 2, lz = Math.max(R.FENCE_H + 2, cz + (u - g) * Math.tan(up));
    T = { p: E(hc.dx * g + hc.dy * 4, hc.dy * g - hc.dx * 4, cz), l: E(bx, by, lz), F: clamp((0.7 * (cy - o.top)) / Math.max(0.01, Math.tan(up)), F0 * 0.8, F0 * 2.2), cy, near: 1 };
    bigT = 1.5;
  } else {
    // fit fair territory into the free rectangle; while the ball is live the camera comes down and in and goes with it
    const el0 = (W / avail > 1.25 ? 36 : 56) * D, dist0 = 250, tgt = [0, 56], c = S.cam, key = sz + o.top + o.bottom;
    if (!S.fc || S.fc.key !== key) {
      aim(E(0, tgt[1] - dist0 * Math.cos(el0), dist0 * Math.sin(el0)), E(0, tgt[1], 0), 1000, W, H, H / 2, 5);
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const p of [E(8, -7, 0), E(-8, -7, 0), ...arc(-Math.PI / 4, Math.PI / 4, 16, 0, 0), ...arc(-0.6, 0.6, 8, 20, 16)]) { p.applyMatrix4(c.matrixWorldInverse); const tx = p.x / -p.z, ty = p.y / -p.z; x0 = Math.min(x0, tx); x1 = Math.max(x1, tx); y0 = Math.min(y0, ty); y1 = Math.max(y1, ty); }
      const f = Math.min((W - 12) / (x1 - x0), (avail - 12) / (y1 - y0));
      S.fc = { key, F: f, cy: o.top + avail / 2 + (f * (y0 + y1)) / 2, lx: 0, ly: tgt[1], lz: 0, zoom: 1, go: 0 };
    }
    const fc = S.fc, liveBall = s.phase === 'play' && b.mode !== 'dead', hr = !!m.hrAt && now - m.hrAt < 3200, air = liveBall && b.mode === 'hit' && pl && Number.isFinite(pl.tx);
    // look between the ball and where it comes down, so the fielder going for it is in the picture too
    const fx = air ? (b.x + pl.tx) / 2 : b.x, fy = air ? (b.y + pl.ty) / 2 : b.y, lean = hr ? 0.85 : 0.55, deep = clamp((Math.hypot(fx, fy) - 35) / 60, 0, 1);
    // the closer the picture, the further it may wander: never so far that the outside of the bowl comes into it
    const room = 1 - 1 / fc.zoom, wx = liveBall ? clamp(fx * lean, -70 * room - 4, 70 * room + 4) : 0, wy = liveBall ? Math.max(tgt[1] + (fy - tgt[1]) * lean, 63 / fc.zoom - 7) : tgt[1], a = ease(0.07);
    fc.lx += (wx - fc.lx) * a; fc.ly += (wy - fc.ly) * a; fc.lz += ((hr ? b.z * 0.45 : 0) - fc.lz) * a;
    fc.zoom += ((hr ? 1.6 : liveBall ? 1.22 + 0.2 * deep : 1) - fc.zoom) * ease(0.05); fc.go += ((liveBall ? 1 : 0) - fc.go) * ease(0.05);
    const el = el0, dist = dist0 - 70 * fc.go, look = E(fc.lx, fc.ly, fc.lz);
    T = { p: E(fc.lx * 0.8, fc.ly - dist * Math.cos(el), dist * Math.sin(el)), l: look, F: ((fc.F * dist) / dist0) * fc.zoom, cy: fc.cy, near: 5 };
    bigT = clamp(3600 / T.F, 2.8, 5);
  }
  // from one view to the next the camera flies instead of cutting (unless the picture has been away for a while)
  const vk = mound ? 'mound' : sure ? 'sure' : o.view, cv = S.cv;
  // (not to or from the centre-field camera: that would be a trip across the whole park with the ball already in play)
  if (cv && cv.key !== vk) S.tr = dtc > 0 && dtc < 400 && !(s.auto && s.fast) && vk !== 'mound' && cv.key !== 'mound' ? { at: now, ms: vk === 'field' ? 850 : 600, p: cv.p.clone(), l: cv.l.clone(), F: cv.F, cy: cv.cy, near: cv.near, big: cv.big, mode: S.mode } : null;
  let big = bigT;
  if (S.tr) {
    const tr = S.tr, u = smooth(clamp((now - tr.at) / tr.ms, 0, 1)), lg = (x, y) => Math.exp(Math.log(x) + (Math.log(y) - Math.log(x)) * u);
    if (u >= 1) S.tr = null;
    else {
      if (u < 0.45) vmode = tr.mode; T = { p: tr.p.clone().lerp(T.p, u), l: tr.l.clone().lerp(T.l, u), F: lg(tr.F, T.F), cy: tr.cy + (T.cy - tr.cy) * u, near: lg(tr.near, T.near) }; big = tr.big + (bigT - tr.big) * (bigT > tr.big ? u * u * u : 1 - (1 - u) ** 3); }
  }
  shadowFor(vmode);
  S.cv = { key: vk, p: T.p, l: T.l, F: T.F, cy: T.cy, near: T.near, big }; S.camAt = now;
  const F = aim(T.p, T.l, T.F, W, H, T.cy, T.near, jx, jy);
  // people
  const road = alike(s.teams.home, s.teams.away);
  const figs = S.figs;
  let n = 0;
  for (const f of figs) f.root.visible = false;
  const put = (key, team, side, who, x, y, face, p, opt) => {
    const f = figs[n++];
    if (!f) return;
    dress(f, team, pantsOf(side), who && who.number, who && who.name, road && side === 'away');
    let dx = face[0] - x, dy = face[1] - y;
    if (f.key === key && f.last && opt.run) { const mx = x - f.last[0], my = y - f.last[1]; if (mx * mx + my * my > 1e-6) { dx = mx; dy = my; } else { dx = 0; dy = 0; } }
    // soft: the pose and the facing follow what is asked for instead of jumping to it, so one move runs into the next
    // (a pose that has been asked for long enough has been reached, and is used as it is)
    if (opt.soft) {
      const same = f.key === key && f.sp && now - f.sAt < 250;
      if (f.tg !== p) { f.tg = p; f.tgAt = now; }
      if (same && now - f.tgAt < 300) p = mix(f.sp, p, ease(0.4));
      f.sp = p; f.sAt = now; opt.turn = same ? ease(0.35) : 0;
    }
    f.key = key; f.last = [x, y];
    place(f, x, y, dx, dy, p, { ...opt, scale: big, who, far: !pitchView });
  };
  // the ball in the air comes first: the computer's choice stays at 'windup' all through the flight, and the arm has to come through
  const sel = s.sel, wind = s.phase === 'flight' && s.pitch ? 0.76 + 0.24 * clamp((frac(s) - s.pitch.t0) / 16, 0, 1) : sel && sel.stage === 'windup' ? clamp((frac(s) - sel.at) / 30, 0, 1) * 0.76 : 0;
  // Fielding and running moves, read off what has changed since the last frame: who has just got the ball, who has just let it go.
  // A.f[i]: fielder i's move { dive, got (when, ms), z (how high the ball was), thr (the throw to come: tick, base), rel (released, ms), to, u }
  // A.r[i]: the slide of the runner with lineup index i { to (the base), end (when he reached it, ms) }, A.ms[i]: when fielder i last stood still
  const A = m.an || (m.an = { f: [], r: [], ms: [], mode: '', holder: -1, z: 0 }), tk = frac(s);
  if (s.phase !== 'play' && s.phase !== 'dead') A.f.length = A.r.length = 0;
  else if (b.mode === 'held' && b.holder >= 0 && s.phase === 'play' && !(A.mode === 'held' && A.holder === b.holder)) {
    const q = A.f[b.holder], a = q && q.dive && !q.got ? q : (A.f[b.holder] = {}), e = s.auto && s.fast ? null : ahead(s, 60, 'throw');
    a.got = now; a.z = A.z; a.thr = e && { tick: e.tick + 1, base: e.base };
  } else if (b.mode === 'throw' && A.mode === 'held' && A.holder >= 0) { const a = A.f[A.holder] || (A.f[A.holder] = {}); a.rel = now; a.to = b.to; a.u0 = a.u || 0.66; }
  A.mode = b.mode; A.holder = b.holder; A.z = b.mode === 'hit' ? b.z : 1.4;
  s.fielders.forEach((f, i) => {
    const P = i ? ft.lineup[f.i] : ft.pitchers[s.mound[s.fldSide]], was = m.was && m.was[i], mv = m.mv || (m.mv = []);
    // the engine steps 50 times a second and the screen draws more often: a frame with no step in it is not a fielder standing still
    if (was && (was[0] !== f.x || was[1] !== f.y)) mv[i] = now;
    const moving = now - mv[i] < 120;
    (m.was || (m.was = []))[i] = [f.x, f.y];
    if (pitchView && i === 1) { if (mound) put('c', ft, s.fldSide, null, 0, -1.3, [0, 10], POSE.crouch, {}); return; }
    if (pitchView && i === 0) {
      // the delivery; then he comes down square to the plate ready to field, and once the pitch is dead steps back up to the rubber
      const K = PITCHES[P.pitchForm] || PITCH, since = s.phase === 'flight' && s.pitch ? frac(s) - s.pitch.t0 : 0, back = m.pd ? (now - m.pd.at) / 950 : 1;
      let pp = keyed(K, wind);
      if (wind) { if (since > 20) pp = mix(pp, { ...GUARD, fw: pp.fw }, smooth(clamp((since - 20) / 14, 0, 1))); m.pd = { at: now, p: pp }; }
      else if (back < 1) {
        const step = backStep(now / 460, m.pd.p.fw * (1 - smooth(clamp((back - 0.1) / 0.7, 0, 1))));
        pp = back < 0.22 ? mix(m.pd.p, step, smooth(back / 0.22)) : back < 0.72 ? step : mix(step, pp, smooth((back - 0.72) / 0.28));
      } else { m.pd = null; pp.sp[0] += Math.sin(now / 700) * 1.4; }
      // a taller man strides further: the engine lets the ball go from where this hand is (BBRules.RELEASE), scaled by height the same way
      pp.fw *= clamp(+(P && P.height) || 180, 160, 205) / 180;
      return put('f0', ft, s.fldSide, P, f.x, f.y, [0, 0], pp, { left: P && P.throws === 'L' });
    }
    const left = P && P.throws === 'L', idle = moving ? runPose((now / 420) % 1) : i === 1 ? POSE.crouch : POSE.ready;
    if (pitchView) return put('f' + i, ft, s.fldSide, P, f.x, f.y, [0, 0], idle, { run: moving, left });
    if (!moving || A.ms[i] == null) A.ms[i] = now;
    let p = idle, face = live(s) ? [b.x, b.y] : [0, 0], run = moving;
    const a = A.f[i];
    if (a) {
      face = [f.x, f.y];
      if (a.rel) {
        // the ball is away: the arm comes through and across
        const t = now - a.rel;
        if (t > 520) A.f[i] = null;
        else { p = throwPose(a.u0 + (1 - a.u0) * clamp(t / 300, 0, 1)); face = R.BASES[a.to]; run = false; }
      } else if (a.got && !(b.mode === 'held' && b.holder === i)) A.f[i] = null;
      else {
        // the glove closes on the ball and brings it in; a dive plays through to getting up; then the arm goes back for the throw to come
        if (a.got && !(moving && now - a.got > 300)) p = mix(reach(a.z), FIELD.hold, smooth(clamp((now - a.got) / 260, 0, 1)));
        if (a.dive) { const t = (now - a.dive) / 900; if (t < 1) p = keyed([[0, idle], ...DIVE], t); else if (!a.got) A.f[i] = null; }
        const w = a.thr ? 1 - (a.thr.tick - tk) / 16 : 0;
        if (w > 1.25) a.thr = null;
        else if (w > 0) { a.u = 0.5 + 0.26 * Math.min(1, w); p = mix(p, throwPose(a.u), smooth(clamp(w * 3, 0, 1))); face = R.BASES[a.thr.base]; run = false; }
      }
    } else if (pl && s.phase === 'play' && b.mode === 'hit' && i === pl.chaser) {
      // the glove goes out as the ball arrives
      const tta = pl.eta - tk;
      if (tta < 14) p = mix(idle, reach(b.z), smooth(clamp(1 - tta / 14, 0, 1)));
      // at full stretch: still running when the ball gets there, and it is a fly that will be down near the grass by then
      // or a hard grounder an infielder has had to go a long way for
      const t = tta * 0.02, low = b.z + b.vz * t - 4.9 * t * t < 1.6, ran = now - A.ms[i];
      if (tta < 10 && tta > 2 && moving && (pl.fly ? low && ran > 200 : i <= 5 && ran > 640 && Math.hypot(b.vx, b.vy) > 20)) A.f[i] = { dive: now };
    } else if (pl && b.mode === 'throw' && i === pl.cover[b.to]) {
      const w = smooth(clamp(1 - (b.t1 - tk) / 12, 0, 1));
      p = mix(idle, FIELD.mid, w);
      if (w > 0.3) run = false;
    }
    // a tag: the glove goes down to a runner coming in who is not forced (a force only needs the foot on the bag)
    if (b.mode === 'held' && b.holder === i && !(a && (a.rel || a.thr))) for (const r of s.runners) {
      const d = r.out || r.scored || r.forceTo != null || Number.isInteger(r.p) ? 9 : Math.hypot(r.x - f.x, r.y - f.y);
      if (d < 4) { p = mix(p, FIELD.lo, smooth(clamp(1 - (d - 1) / 3, 0, 1))); face = [r.x, r.y]; run = false; }
    }
    put('f' + i, ft, s.fldSide, P, f.x, f.y, face, p, { run, left, soft: true });
  });
  for (const r of s.runners) {
    if (r.out || r.scored || (pitchView && r.from <= 0)) continue;
    const run = r.p !== r.target, gap = (r.target - r.p) * R.BASE, to = r.target;
    let p = run ? runPose((r.p * 9) % 1) : POSE.stand, q = pitchView ? null : A.r[r.i];
    // a close play at second, third or home (the ball on its way there or in a glove nearby), and every steal: he goes in feet first
    if (!pitchView && !q && run && gap > 0 && gap < 3.4 && to >= 2 && Number.isInteger(to) && (r.steal || (b.mode === 'throw' && b.to === to) || (b.mode === 'held' && b.holder >= 0 && Math.hypot(s.fielders[b.holder].x - R.BASES[to][0], s.fielders[b.holder].y - R.BASES[to][1]) < 12))) q = A.r[r.i] = { to, end: 0 };
    // (if he has gone straight on for the next base, he is simply running again)
    if (q && run && to !== q.to) q = A.r[r.i] = null;
    if (q) {
      // he stays down for a moment on the bag, then gets up
      if (!run && !q.end) q.end = now;
      const up = q.end ? (now - q.end - 250) / 450 : 0;
      if (up >= 1) A.r[r.i] = null; else p = up > 0 ? keyed(RISE, up) : FIELD.slide;
    }
    put('r' + r.i, bt, s.batSide, bt.lineup[r.i], r.x, r.y, q ? [r.x, r.y] : [0, R.RUBBER], p, { run, bare: true, soft: !pitchView });
  }
  if (pitchView) {
    const B = bt.lineup[s.batter], dir = B.bats === 'L' ? -1 : 1, bunt = s.bat && s.bat.bunt, since = m.swingAt == null ? -1 : now - m.swingAt;
    const sw = since < 0 ? 0 : clamp(since / SWING_MS, 0.001, 1), back = since < 0 ? 0 : clamp((since - SWING_MS - 450) / 420, 0, 1);
    // the load follows the pitch in, and eases back if it is taken
    const want = sw ? 1 : s.phase === 'flight' && s.pitch ? clamp(((frac(s) - s.pitch.t0) / (s.pitch.t1 - s.pitch.t0)) * 1.7, 0, 1) : wind * 0.35;
    m.load = (m.load || 0) + (want - (m.load || 0)) * 0.25;
    let bp = bunt ? POSE.bunt : batPose(B.batForm, m.load, sw);
    // once the swing is over he comes back to the stance, instead of holding the finish until the next pitch
    if (back > 0 && !bunt) { bp = mix(bp, batPose(B.batForm, 0, 0), smooth(back)); if (back >= 1) { m.swingAt = null; m.load = 0; } }
    // waiting: the barrel circles a little, the knees give and the shoulders rock with them
    if (!bunt && !sw) {
      const idle = 1 - m.load, a = now / 330, bob = (Math.sin(now / 560) + 1) * 2.5 * idle;
      bp.bat = [bp.bat[0] + Math.sin(a) * 4 * idle, bp.bat[1], bp.bat[2] + Math.cos(a) * 6 * idle];
      bp.sp = [bp.sp[0] + Math.sin(now / 560) * 1.5 * idle, bp.sp[1] + Math.sin(now / 1120) * 2.5 * idle, bp.sp[2]];
      bp.kL += bob; bp.kR += bob;
      bp.hL = [bp.hL[0] - bob / 2, bp.hL[1], bp.hL[2]]; bp.hR = [bp.hR[0] - bob / 2, bp.hR[1], bp.hR[2]];
    }
    put('b', bt, s.batSide, B, -0.98 * dir, 0.2, [-0.98 * dir + dir, 0.2], bp, { left: B.bats === 'L', bat: true });
    const bj = figs[n - 1] && figs[n - 1].cur.J.bat, tr = m.sweep || (m.sweep = []);
    if (!bunt && sw > 0 && sw < 0.62 && bj) { bj.updateWorldMatrix(true, false); tr.push([bj.localToWorld(new THREE.Vector3(0, 0.18, 0)), bj.localToWorld(new THREE.Vector3(0, 0.7, 0))]); if (tr.length > 9) tr.shift(); } else if (tr.length) tr.shift();
  }
  const tr3 = m.sweep || [], sweep = S.sweep, pa = sweep.geometry.attributes.position;
  sweep.visible = pitchView && tr3.length > 1;
  if (sweep.visible) { tr3.forEach((q, i) => { pa.setXYZ(i * 2, q[0].x, q[0].y, q[0].z); pa.setXYZ(i * 2 + 1, q[1].x, q[1].y, q[1].z); }); pa.needsUpdate = true; sweep.geometry.setDrawRange(0, (tr3.length - 1) * 6); }
  // ball
  let x = b.x, y = b.y, z = b.z, show = !(b.mode === 'dead' || (b.mode === 'held' && b.holder < 0));
  if (b.mode === 'pitch' && s.pitch) { const w = R.pitchAt(s.pitch, Math.min(1.12, (frac(s) - s.pitch.t0) / (s.pitch.t1 - s.pitch.t0))); x = w.x; y = w.y; z = w.z; }
  else if (pitchView) show = false;
  else if (carry) { x = bx; y = by; z = bz; }
  S.ball.visible = S.blob.visible = show;
  if (show) {
    const p = E(x, y, Math.max(z, 0.04)), d = p.distanceTo(S.cam.position), r = Math.max(0.045, ((pitchView ? 2.2 : sure ? 4.6 : 3.4) * d) / F);
    S.ball.position.copy(p); S.ball.scale.setScalar(r);
    S.blob.position.set(x, 0.05, -y); S.blob.scale.setScalar(r * (1.15 + Math.min(1.5, z * 0.03)));
    S.blob.material.opacity = 0.34 * clamp(1 - z / 70, 0.3, 1);
  }
  // the fielder being steered and the spot where the ball comes down
  const steer = !pitchView && o.user && s.userFields && pl, who = steer ? (b.mode === 'held' ? b.holder : pl.sel) : -1;
  S.ringSel.visible = who >= 0; S.ringLand.visible = !!steer && b.mode === 'hit';
  if (who >= 0) S.ringSel.position.set(s.fielders[who].x, 0.06, -s.fielders[who].y);
  if (S.ringLand.visible) S.ringLand.position.set(pl.tx, 0.07, -pl.ty);
  S.renderer.render(S.scene, S.cam);
  const cam = S.cam, v = new THREE.Vector3();
  return {
    gl: true, F, cx: W / 2, mound, flip: mound ? -1 : 1,
    pt(px, py, pz) {
      v.set(px, pz || 0, -py).applyMatrix4(cam.matrixWorldInverse);
      const d = Math.max(0.1, -v.z);
      v.applyMatrix4(cam.projectionMatrix);
      return [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H, d];
    },
  };
}
const live = s => s.phase === 'play' && s.ball.mode !== 'dead';

// A still picture for the menus, as a data URL. kind 'park': the ground from the upper deck with the club in the field.
// kind 'player': one player close up. o: { team, number, pitcher, left }
const SHOTS = new Map();
function shot(kind, o, w, h) {
  const who = o.who || {}, key = JSON.stringify([kind, o.team.color, o.team.color2, o.number, o.pitcher, o.left, who.height, who.build, who.batForm, who.pitchForm, who.name, w, h]);
  if (SHOTS.has(key)) return SHOTS.get(key);
  if (S.ok === null) { try { init(); } catch (e) { S.ok = false; console.warn('3D off', e); } }
  if (!S.ok) return null;
  S.size = '';
  S.renderer.setPixelRatio(1); S.renderer.setSize(w, h, false);
  for (const f of S.figs) f.root.visible = false;
  S.ball.visible = S.blob.visible = S.ringSel.visible = S.ringLand.visible = S.sweep.visible = false;
  if (kind === 'park') {
    shadowFor('field');
    R.HOME_POS.forEach((p, i) => { const f = S.figs[i]; dress(f, o.team, '#f3f1ea', null); place(f, p[0], p[1], -p[0], -p[1], i === 1 ? POSE.crouch : POSE.ready, { scale: 2.4, far: true, who: { build: ['normal', 'big', 'slim'][i % 3] } }); });
    aim(E(-20, -54, 38), E(4, 60, 0), w * 0.6, w, h, h * 0.5, 2);
  } else {
    shadowFor('pitch');
    const f = S.figs[0];
    dress(f, o.team, '#f3f1ea', o.number, who.name);
    const sx = o.left ? 1 : -1;
    if (o.pitcher) place(f, 0, R.RUBBER, 0, -1, keyed(PITCHES[who.pitchForm] || PITCH, 0.62), { left: o.left, who });
    else place(f, 0, R.RUBBER, sx, 0, batPose(who.batForm, 0, 0), { left: o.left, bat: true, who });
    aim(E(sx * 2.4, R.RUBBER - 4.6, 1.45), E(0, R.RUBBER - (o.pitcher ? 0.45 : 0), 1.0), h * 1.9, w, h, h * 0.5, 0.3);
  }
  S.renderer.render(S.scene, S.cam);
  const url = S.canvas.toDataURL('image/jpeg', 0.86);
  SHOTS.set(key, url);
  return url;
}

window.BD3 = { render, shot, ahead, THREE, mkFigure, place, dress, POSE, FIELD, DIVE, RISE, PITCH, PITCHES, GUARD, backStep, batPose, throwPose, keyed, mix, runPose, state: S, init };
