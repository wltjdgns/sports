// Canvas drawing for the match. One park geometry (metres, engine coordinates) is painted through two cameras:
// behind the catcher for pitching and batting, high behind home for a ball in play. The scenery is static, so it
// is painted once per size into an offscreen canvas; only players, ball and markers are drawn every frame.
const BD_PITCH_COL = { fast: '#ffffff', slider: '#ffd66b', curve: '#8fd3ff', change: '#b6f09c', cutter: '#ffb38a', sinker: '#c9a8ff', fork: '#ff8ad0', sweeper: '#7ef0ff', knuckle: '#d8dee6' };
const BD_SKIN = '#d8a47c';
const BD_SWING_MS = 170;
// The picture runs the pitch this far past the plate by the moment of contact, so the ball is met when it looks like it has arrived.
const BD_PAST = 1;

function BD_model() {
  return { tips: 0, cache: {}, trail: [], swingAt: null, mark: null, pcam: null, prev: [] };
}

const BD_clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const BD_rgb = hex => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); return m ? [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16)] : null; };
// f < 0 darkens, f > 0 lightens
function BD_shade(hex, f) {
  const c = BD_rgb(hex);
  if (!c) return hex || '#888888';
  return 'rgb(' + c.map(v => Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f)).join(',') + ')';
}
const BD_ink = hex => { const c = BD_rgb(hex); return c && c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114 > 150 ? '#1b2430' : '#ffffff'; };

// ---- cameras: at x = 0, looking toward centre field, pitched down by `pitch` ----
function BD_cam(py, pz, pitch, F, cx, cy) {
  return { py, pz, pitch, fy: Math.cos(pitch), fz: -Math.sin(pitch), F, cx, cy, near: 0.7, lineW: 0.1 };
}
function BD_toCam(c, x, y, z) {
  const f = c.flip || 1, dy = y * f - c.py, dz = (z || 0) - c.pz;
  return [x * f, -dy * c.fz + dz * c.fy, dy * c.fy + dz * c.fz];
}
function BD_pt(c, x, y, z) {
  if (c.pt) return c.pt(x, y, z);
  const p = BD_toCam(c, x, y, z), d = Math.max(c.near, p[2]);
  return [c.cx + (c.F * p[0]) / d, c.cy - (c.F * p[1]) / d, d];
}
// A closed polygon of [x, y, z] points, cut at the near plane so ground under the camera does not fold over.
function BD_path(ctx, c, pts) {
  const cs = pts.map(p => BD_toCam(c, p[0], p[1], p[2])), out = [];
  for (let i = 0; i < cs.length; i++) {
    const a = cs[i], b = cs[(i + 1) % cs.length], ain = a[2] >= c.near;
    if (ain) out.push(a);
    if (ain !== b[2] >= c.near) { const t = (c.near - a[2]) / (b[2] - a[2]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, c.near]); }
  }
  ctx.beginPath();
  out.forEach((p, i) => { const x = c.cx + (c.F * p[0]) / p[2], y = c.cy - (c.F * p[1]) / p[2]; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
  ctx.closePath();
  return out.length > 2;
}
function BD_fill(ctx, c, pts, style) {
  if (!BD_path(ctx, c, pts)) return;
  ctx.fillStyle = style;
  ctx.fill();
}

// The plate is 4 m in front of the lens; the picture is sized so the strike zone stays a comfortable touch target.
function BD_pitchCam(W, H, top, bottom) {
  const avail = Math.max(120, H - top - bottom), F = Math.min(W * 1.76, avail * 1.5);
  return BD_cam(-4, 1.5, 0, F, W / 2, top + avail * 0.38);
}
function BD_zoneFromScreen(c, sx, sy, zone) {
  const Z = zone || BBRules.ZONE, a = BD_pt(c, -Z.halfW, 0, Z.midZ + Z.halfH), b = BD_pt(c, Z.halfW, 0, Z.midZ - Z.halfH);
  return { x: -1 + (2 * (sx - a[0])) / (b[0] - a[0]), y: 1 - (2 * (sy - a[1])) / (b[1] - a[1]) };
}
// Behind the pitcher through a long lens: the world is turned half round so the same camera maths looks at home.
function BD_moundCam(W, H, top, bottom) {
  const back = BBRules.RUBBER + 45, hgt = 6, c = BD_cam(-back, hgt, Math.atan((hgt - BBRules.ZONE.midZ) / back), BD_pitchCam(W, H, top, bottom).F * (back / 4) * 0.8, W / 2, top + Math.max(120, H - top - bottom) * 0.3);
  c.flip = -1;
  return c;
}
// Fits fair territory (plus a slice of wall and stands) into the free rectangle; steeper on tall screens.
function BD_fieldCam(W, H, top, bottom) {
  const avail = Math.max(120, H - top - bottom), el = ((W / avail > 1.25 ? 40 : 58) * Math.PI) / 180, D = 240, ty = 55;
  const c = BD_cam(ty - D * Math.cos(el), D * Math.sin(el), el, 1, 0, 0);
  const pts = [[7, -6, 0], [-7, -6, 0], ...BD_ring(0, 0, -Math.PI / 4, Math.PI / 4, 16), ...BD_ring(22, 15, -0.6, 0.6, 8)];
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const p of pts) { const q = BD_pt(c, p[0], p[1], p[2]); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  const pad = 6;
  c.F = Math.min((W - 2 * pad) / (x1 - x0), (avail - 2 * pad) / (y1 - y0));
  c.cx = W / 2 - (c.F * (x0 + x1)) / 2;
  c.cy = top + avail / 2 - (c.F * (y0 + y1)) / 2;
  c.lineW = Math.max(0.1, (1.5 * BD_toCam(c, 0, 40, 0)[2]) / c.F);
  return c;
}

// ---- the park ----
// Distance from home to the edge of the playing surface, by angle from the centre-field line.
function BD_edge(a) {
  const t = Math.abs(a), q = Math.PI / 4;
  if (t <= q) return BBRules.fenceAt(Math.sin(t), Math.cos(t));
  return Math.min(100, 16 / Math.max(0.01, Math.sin(Math.min(t - q, Math.PI / 2))));
}
function BD_ring(off, z, a0, a1, n) {
  const out = [];
  for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n, r = BD_edge(a) + off; out.push([r * Math.sin(a), r * Math.cos(a), z]); }
  return out;
}
function BD_circle(x, y, r, n) {
  const out = [];
  for (let i = 0; i < (n || 40); i++) { const a = (i / (n || 40)) * Math.PI * 2; out.push([x + r * Math.cos(a), y + r * Math.sin(a), 0]); }
  return out;
}
function BD_rng(seed) {
  let t = seed >>> 0;
  return () => { t = (t + 0x6d2b79f5) | 0; let r = Math.imul(t ^ (t >>> 15), t | 1); r ^= r + Math.imul(r ^ (r >>> 7), r | 61); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
}
function BD_stripes(ctx, c) {
  ctx.fillStyle = 'rgba(255,255,255,0.13)';
  for (let y = -24; y < 130; y += 16) { if (BD_path(ctx, c, [[-140, y, 0], [140, y, 0], [140, y + 8, 0], [-140, y + 8, 0]])) ctx.fill(); }
}

function BD_cloud(ctx, x, y, s) {
  const puffs = [[-1.1, 0.1, 0.55], [-0.45, -0.25, 0.75], [0.35, -0.15, 0.65], [1.05, 0.12, 0.5]];
  ctx.save();
  ctx.beginPath(); ctx.rect(x - 2 * s, y - 2 * s, 4 * s, 2.42 * s); ctx.clip();
  for (const [dy, col] of [[0.1, '#cfe6f7'], [0, '#ffffff']]) {
    ctx.fillStyle = col;
    ctx.beginPath();
    for (const [px, py, r] of puffs) { ctx.moveTo(x + px * s + r * s, y + (py + dy) * s); ctx.arc(x + px * s, y + (py + dy) * s, r * s, 0, Math.PI * 2); }
    ctx.fill();
  }
  ctx.restore();
}

// Sticker look: flat bright colours, dark outlines, a crowd in rows.
function BD_park(ctx, c, W, H) {
  const R = BBRules, PI = Math.PI, all = c.flip < 0, SIDE = all ? PI : (100 * PI) / 180, D = R.BASES[1][0], rnd = BD_rng(11);
  const hz = c.cy - c.F * Math.tan(c.pitch), ppm = (x, y) => c.F / Math.max(c.near, BD_toCam(c, x, y, 0)[2]);
  const edge = (pts, wd, col) => { if (BD_path(ctx, c, pts)) { ctx.strokeStyle = col || BD_OUT; ctx.lineWidth = wd; ctx.lineJoin = 'round'; ctx.stroke(); } };
  const wy = all ? -16 : 122;
  const front = p => BD_toCam(c, p[0], p[1], p[2])[2] > 1;
  const poly = (pts, wd, col) => { let pen = false; ctx.strokeStyle = col || BD_OUT; ctx.lineWidth = wd; ctx.lineJoin = 'round'; ctx.beginPath(); pts.forEach(p => { if (!front(p)) { pen = false; return; } const q = BD_pt(c, p[0], p[1], p[2]); if (pen) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); pen = true; }); ctx.stroke(); };
  ctx.fillStyle = '#2b3558';
  ctx.fillRect(0, 0, W, H);
  if (hz > 0) {
    const sky = ctx.createLinearGradient(0, 0, 0, hz);
    sky.addColorStop(0, '#2f8fe8');
    sky.addColorStop(0.65, '#7cc6fb');
    sky.addColorStop(1, '#d4f0ff');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, hz + 1);
    for (let i = 0; i < 6; i++) BD_cloud(ctx, ((i + 0.2 + rnd() * 0.6) / 6) * W, hz * (0.12 + rnd() * 0.45), 16 + rnd() * 26);
  }
  // light towers behind the stands
  for (const deg of [-38, -12, 12, 38]) {
    const a = (deg * PI) / 180, r = BD_edge(a) + 40, x = r * Math.sin(a), y = r * Math.cos(a);
    if (!front([x, y, 0])) continue;
    const p0 = BD_pt(c, x, y, 0), p1 = BD_pt(c, x, y, 44), k = c.F / p1[2], w = 14 * k, h = 8 * k;
    ctx.strokeStyle = BD_OUT;
    ctx.lineWidth = Math.max(3, 1.5 * k);
    ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke();
    ctx.strokeStyle = '#8b96b8';
    ctx.lineWidth = Math.max(1.2, 0.7 * k);
    ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke();
    ctx.fillStyle = '#3a4470';
    BD_rr(ctx, p1[0] - w / 2, p1[1] - h, w, h, h * 0.18); ctx.fill();
    ctx.strokeStyle = BD_OUT; ctx.lineWidth = Math.max(1.5, 0.35 * k); ctx.stroke();
    ctx.fillStyle = '#fff6c2';
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { ctx.beginPath(); ctx.arc(p1[0] - w / 2 + (w * (i + 0.5)) / 4, p1[1] - h + (h * (j + 0.5)) / 2, Math.min(w / 11, h / 5.5), 0, PI * 2); ctx.fill(); }
  }
  // stands: three tiers of seat blocks, a roof band, people in rows
  const seats = [['#4a8be0', '#4380d2'], ['#3c74c4', '#366ab6'], ['#3160a8', '#2b579a']], TW = 10.5, TH = 5.5, N = 60;
  for (let j = 0; j < 3; j++) {
    const z0 = 3.2 + j * TH, inner = BD_ring(1 + j * TW, z0, -SIDE, SIDE, N), outer = BD_ring(1 + (j + 1) * TW, z0 + TH, -SIDE, SIDE, N);
    for (let i = 0; i < N; i++) {
      if (!BD_path(ctx, c, [inner[i], inner[i + 1], outer[i + 1], outer[i]])) continue;
      ctx.fillStyle = ctx.strokeStyle = i % 5 === 0 ? '#c9d6ee' : seats[j][Math.floor(i / 5) % 2];
      ctx.lineWidth = 0.6;
      ctx.fill(); ctx.stroke();
    }
    poly(inner, Math.max(1.2, 0.2 * ppm(0, wy)));
  }
  const roof0 = BD_ring(1 + 3 * TW, 3.2 + 3 * TH, -SIDE, SIDE, N), roof1 = BD_ring(1 + 3 * TW, 3.2 + 3 * TH + 5.5, -SIDE, SIDE, N);
  BD_fill(ctx, c, [...roof0, ...roof1.slice().reverse()], '#39437a');
  poly(roof0, Math.max(1.5, 0.25 * ppm(0, wy)));
  poly(roof1, Math.max(2, 0.4 * ppm(0, wy)));
  const shirts = ['#ff6b5e', '#ffd23f', '#ffffff', '#58d17a', '#ff9a3d', '#ff8ad0', '#7ef0ff', '#f4f0e6'], skins = ['#f3c9a2', '#d8a47c', '#b07850'];
  for (let j = 0; j < 3; j++) for (let q = 0; q < 4; q++) {
    const t = (j + (q + 0.5) / 4) / 3;
    for (let i = 0; i < 330; i++) {
      const a = ((i + 0.5 + (q % 2) * 0.5) / 330) * 2 * SIDE - SIDE, pick = rnd(), tone = rnd();
      if (pick < 0.12) continue;
      const r = BD_edge(a) + 1.5 + t * 3 * TW * 0.97, p = BD_pt(c, r * Math.sin(a), r * Math.cos(a), 3.5 + t * 3 * TH);
      if (!front([r * Math.sin(a), r * Math.cos(a), 0]) || p[0] < -8 || p[0] > W + 8) continue;
      const sz = BD_clamp((0.62 * c.F) / p[2], 1.4, 5);
      ctx.fillStyle = shirts[Math.floor(pick * 97) % shirts.length];
      ctx.fillRect(p[0] - sz / 2, p[1] - sz, sz, sz);
      if (sz >= 2.2) { ctx.fillStyle = skins[Math.floor(tone * 3)]; ctx.beginPath(); ctx.arc(p[0], p[1] - sz * 1.3, sz * 0.42, 0, PI * 2); ctx.fill(); }
    }
  }
  // wall with colour panels and a yellow cap
  const w0 = BD_ring(0, 0, -SIDE, SIDE, N), w1 = BD_ring(0, R.FENCE_H, -SIDE, SIDE, N), ads = ['#ff7a45', '#3aa0ff', '#ffd23f', '#ff5d8a', '#62d67a'];
  const lift = (p, z) => [p[0], p[1], z];
  for (let i = 0; i < N; i++) {
    BD_fill(ctx, c, [w0[i], w0[i + 1], w1[i + 1], w1[i]], i % 2 ? '#1f7a52' : '#23855a');
    if ((all || (i > 16 && i < 43)) && i % 3 === 1 && front(w0[i]) && front(w0[i + 1])) {
      const quad = [lift(w0[i], 0.5), lift(w0[i + 1], 0.5), lift(w0[i + 1], R.FENCE_H - 0.5), lift(w0[i], R.FENCE_H - 0.5)];
      BD_fill(ctx, c, quad, ads[Math.floor(i / 3) % ads.length]);
      edge(quad, Math.max(1, 0.1 * ppm(0, wy)));
      const m = BD_pt(c, (w0[i][0] + w0[i + 1][0]) / 2, (w0[i][1] + w0[i + 1][1]) / 2, R.FENCE_H / 2);
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath(); ctx.arc(m[0], m[1], (0.7 * c.F) / m[2], 0, PI * 2); ctx.fill();
    }
  }
  poly(w0, Math.max(1.5, 0.22 * ppm(0, wy)));
  poly(w1, Math.max(3, 0.5 * ppm(0, wy)));
  poly(w1, Math.max(1.4, 0.26 * ppm(0, wy)), '#ffd23f');
  // the playing surface
  const outline = BD_ring(0, 0, -PI, PI, 160), GRASS = '#4cb648', clay = '#dba463', clay2 = '#e6b577', rim = 'rgba(122,72,30,0.55)', rw = Math.max(1.5, 0.12 * ppm(0, 30));
  ctx.save();
  BD_path(ctx, c, outline);
  ctx.clip();
  ctx.fillStyle = GRASS;
  ctx.fillRect(0, 0, W, H);
  BD_stripes(ctx, c);
  BD_fill(ctx, c, [...BD_ring(0, 0, -PI * 0.75, PI * 0.75, 120), ...BD_ring(-4.5, 0, -PI * 0.75, PI * 0.75, 120).reverse()], '#c98d52');
  ctx.save();
  BD_path(ctx, c, [[0, -5, 0], [-150, 145, 0], [150, 145, 0]]);
  ctx.clip();
  BD_fill(ctx, c, BD_circle(0, R.RUBBER, 29, 60), clay);
  edge(BD_circle(0, R.RUBBER, 29, 60), rw, rim);
  ctx.restore();
  ctx.save();
  const q = 4.3, diamond = [[0, q, 0], [D - q, D, 0], [0, 2 * D - q, 0], [-(D - q), D, 0]];
  BD_path(ctx, c, diamond);
  ctx.clip();
  ctx.fillStyle = GRASS;
  ctx.fillRect(0, 0, W, H);
  BD_stripes(ctx, c);
  ctx.restore();
  edge(diamond, rw, rim);
  BD_fill(ctx, c, BD_circle(0, 0.6, 4.4), clay2);
  edge(BD_circle(0, 0.6, 4.4), rw, rim);
  BD_fill(ctx, c, BD_circle(0, R.RUBBER, 2.75), clay2);
  edge(BD_circle(0, R.RUBBER, 2.75), rw, rim);
  // chalk: foul lines, batter's boxes
  const lw = c.lineW / 2;
  for (const sx of [-1, 1]) {
    BD_fill(ctx, c, [[sx * lw * 1.4, 0, 0], [sx * (70.7 + lw), 70.7 - lw, 0], [sx * (70.7 - lw), 70.7 + lw, 0], [-sx * lw * 1.4, lw * 2, 0]], '#ffffff');
    if (BD_path(ctx, c, [[sx * 0.4, -0.9, 0], [sx * 1.6, -0.9, 0], [sx * 1.6, 0.95, 0], [sx * 0.4, 0.95, 0]])) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = Math.max(1, 0.07 * ppm(0, 0));
      ctx.stroke();
    }
  }
  ctx.restore();
  // bases a little larger than life where they would shrink to a dot
  const hb = Math.max(0.3, 4.2 / ppm(0, 30)), bw = Math.max(1.2, 0.05 * ppm(0, 20));
  for (let b = 1; b <= 3; b++) { const [x, y] = R.BASES[b], sq = [[x, y - hb, 0], [x + hb, y, 0], [x, y + hb, 0], [x - hb, y, 0]]; BD_fill(ctx, c, sq, '#ffffff'); edge(sq, bw); }
  const hp = Math.max(0.22, 2.2 / ppm(0, 0)), plate = [[-hp, hp, 0], [hp, hp, 0], [hp, 0, 0], [0, -hp, 0], [-hp, 0, 0]];
  BD_fill(ctx, c, plate, '#ffffff');
  edge(plate, Math.max(1.2, 0.03 * ppm(0, 0)));
  BD_fill(ctx, c, [[-0.3, R.RUBBER - 0.08, 0], [0.3, R.RUBBER - 0.08, 0], [0.3, R.RUBBER + 0.08, 0], [-0.3, R.RUBBER + 0.08, 0]], '#ffffff');
  // foul poles and distance marks
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const deg of [-45, -22.5, 0, 22.5, 45]) {
    const a = (deg * PI) / 180, r = BD_edge(a), x = r * Math.sin(a), y = r * Math.cos(a);
    if (!front([x, y, 0])) continue;
    if (Math.abs(deg) === 45) {
      const p0 = BD_pt(c, x, y, 0), p1 = BD_pt(c, x, y, 13), pw = Math.max(1.5, 0.3 * ppm(x, y));
      for (const [wd, col] of [[pw + 3, BD_OUT], [pw, '#ffd23f']]) { ctx.strokeStyle = col; ctx.lineWidth = wd; ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke(); }
    }
    const b = (deg * 0.93 * PI) / 180, rb = BD_edge(b), p = BD_pt(c, rb * Math.sin(b), rb * Math.cos(b), R.FENCE_H * 0.5), px = 2.3 * (c.F / p[2]);
    if (px < 7) continue;
    ctx.font = '800 ' + px.toFixed(1) + 'px system-ui, sans-serif';
    ctx.lineWidth = px * 0.28;
    ctx.strokeStyle = BD_OUT;
    ctx.strokeText(String(Math.round(r)), p[0], p[1]);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(Math.round(r)), p[0], p[1]);
  }
}

function BD_layer(m, name, key, W, H, dpr, paint) {
  let L = m.cache[name];
  if (!L || L.key !== key) {
    const cv = (L && L.cv) || document.createElement('canvas');
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    paint(g);
    L = m.cache[name] = { key, cv };
  }
  return L.cv;
}

// ---- people: sticker figures, every part a flat colour inside a dark outline ----
const BD_OUT = '#1c2340';
function BD_limb(ctx, pts, w, ow, col) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [wd, style] of ow ? [[w + 2 * ow, BD_OUT], [w, col]] : [[w, col]]) {
    ctx.strokeStyle = style;
    ctx.lineWidth = wd;
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.stroke();
  }
}
function BD_dot(ctx, p, r, ow, col) {
  ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
  ctx.fillStyle = col; ctx.fill();
  if (ow) { ctx.strokeStyle = BD_OUT; ctx.lineWidth = ow; ctx.stroke(); }
}
function BD_text(ctx, str, x, y, px, col, ow) {
  ctx.font = '800 ' + px.toFixed(1) + 'px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (ow) { ctx.lineJoin = 'round'; ctx.lineWidth = ow; ctx.strokeStyle = BD_OUT; ctx.strokeText(str, x, y); }
  ctx.fillStyle = col;
  ctx.fillText(str, x, y);
}
const BD_mid = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

// time, drop, lean, left knee, left foot, right knee, right foot, glove elbow, glove, throwing elbow, throwing hand
const BD_DELIV = [
  [0, 0, 0, [-0.08, 0.16], [-0.09, 0.03], [0.08, 0.16], [0.09, 0.03], [-0.2, 0.42], [-0.03, 0.46], [0.2, 0.42], [0.04, 0.46]],
  [0.3, 0, 0.04, [-0.12, 0.4], [-0.03, 0.26], [0.08, 0.16], [0.09, 0.03], [-0.2, 0.5], [-0.03, 0.58], [0.2, 0.5], [0.04, 0.58]],
  [0.55, 0.07, -0.02, [-0.2, 0.15], [-0.27, 0.03], [0.1, 0.14], [0.13, 0.03], [-0.27, 0.52], [-0.36, 0.52], [0.3, 0.5], [0.4, 0.4]],
  [0.7, 0.09, -0.06, [-0.2, 0.15], [-0.27, 0.03], [0.1, 0.14], [0.13, 0.03], [-0.24, 0.46], [-0.17, 0.38], [0.28, 0.68], [0.33, 0.93]],
  [0.8, 0.11, -0.1, [-0.2, 0.15], [-0.27, 0.03], [0.11, 0.15], [0.15, 0.04], [-0.23, 0.44], [-0.17, 0.36], [0.2, 0.66], [0.1, 0.88]],
  [1, 0.15, -0.14, [-0.2, 0.14], [-0.27, 0.03], [0.16, 0.22], [0.24, 0.14], [-0.23, 0.44], [-0.18, 0.36], [0.0, 0.42], [-0.17, 0.22]],
];
// A big-headed player with feet at (x, y); h is the height in pixels.
const BD_POS = ['투수', '포수', '1루수', '2루수', '3루수', '유격수', '좌익수', '중견수', '우익수'];
// o: { col, cap, pants, num, pose: 'stand' | 'ready' | 'run' | 'throw' | 'pitch', t (stride phase, or delivery 0..1), left, label }
function BD_figure(ctx, x, y, h, o) {
  const sg = o.left ? -1 : 1, ow = Math.max(1, h * 0.032), col = o.col, pose = o.pose || 'stand', t = o.t || 0, s = Math.sin(t * Math.PI * 2);
  let drop = 0, lean = 0, kL = [-0.08, 0.16], fL = [-0.09, 0.03], kR = [0.08, 0.16], fR = [0.09, 0.03];
  let eL = [-0.21, 0.42], hL = [-0.2, 0.3], eR = [0.21, 0.42], hR = [0.2, 0.3], ball = false;
  if (pose === 'ready') {
    drop = 0.05; kL = [-0.15, 0.15]; fL = [-0.17, 0.03]; kR = [0.15, 0.15]; fR = [0.17, 0.03];
    eL = [-0.24, 0.45]; hL = [-0.17, 0.31]; eR = [0.24, 0.45]; hR = [0.16, 0.31];
  } else if (pose === 'run') {
    const a = Math.max(0, s), b = Math.max(0, -s);
    drop = -0.025 * Math.abs(s);
    kL = [-0.09, 0.17 + 0.07 * a]; fL = [-0.1, 0.03 + 0.15 * a]; kR = [0.09, 0.17 + 0.07 * b]; fR = [0.1, 0.03 + 0.15 * b];
    eL = [-0.23, 0.42]; hL = [-0.21, 0.36 - 0.13 * s]; eR = [0.23, 0.42]; hR = [0.21, 0.36 + 0.13 * s];
  } else if (pose === 'throw') {
    eR = [0.26, 0.62]; hR = [0.31, 0.84]; eL = [-0.24, 0.5]; hL = [-0.29, 0.46]; fL = [-0.15, 0.03]; kL = [-0.13, 0.15]; ball = true;
  } else if (pose === 'crouch') {
    drop = 0.2; kL = [-0.21, 0.15]; fL = [-0.17, 0.03]; kR = [0.21, 0.15]; fR = [0.17, 0.03];
    eL = [-0.2, 0.52]; hL = [-0.03, 0.6]; eR = [0.22, 0.46]; hR = [0.2, 0.36];
  } else if (pose === 'bat') {
    kL = [-0.12, 0.15]; fL = [-0.14, 0.03]; kR = [0.12, 0.15]; fR = [0.14, 0.03]; drop = 0.02;
    const u = BD_clamp(t, 0, 1), hx = 0.2 - 0.36 * u;
    eL = [-0.08, 0.5]; hL = [hx - 0.02, 0.58 - 0.1 * u]; eR = [0.24, 0.48]; hR = [hx, 0.62 - 0.1 * u];
  } else if (pose === 'pitch') {
    // the delivery, eased between key poses: set, leg lift, stride with the arm back, arm up, release, follow through
    const K = BD_DELIV, u = BD_clamp(t, 0, 1);
    let i = 1;
    while (i < K.length - 1 && K[i][0] < u) i++;
    const A = K[i - 1], B = K[i], w0 = (u - A[0]) / (B[0] - A[0]), w = w0 * w0 * (3 - 2 * w0), mx = j => BD_mid(A[j], B[j], w);
    drop = A[1] + (B[1] - A[1]) * w; lean = A[2] + (B[2] - A[2]) * w;
    kL = mx(3); fL = mx(4); kR = mx(5); fR = mx(6); eL = mx(7); hL = mx(8); eR = mx(9); hR = mx(10);
    ball = u > 0.02 && u < 0.8;
  }
  const P = p => [x + p[0] * sg * h, y - p[1] * h], U = p => [x + (p[0] + lean) * sg * h, y - (p[1] - drop) * h];
  ctx.fillStyle = 'rgba(20,30,60,0.28)';
  ctx.beginPath(); ctx.ellipse(x, y, h * 0.27, h * 0.075, 0, 0, Math.PI * 2); ctx.fill();
  for (const [hip, k, f] of [[[-0.07, 0.3], kL, fL], [[0.07, 0.3], kR, fR]]) {
    BD_limb(ctx, [U(hip), P(k), P(f)], h * 0.11, ow, o.pants || '#f4f1ea');
    BD_limb(ctx, [P(BD_mid(k, f, 0.45)), P(f)], h * 0.11, 0, col);
    BD_limb(ctx, [P(f), P([f[0] + (f[0] < 0 ? -0.035 : 0.035), f[1] - 0.005])], h * 0.075, ow * 0.8, '#262b3a');
  }
  BD_rr(ctx, x + (lean * sg - 0.155) * h, y - (0.61 - drop) * h, 0.31 * h, 0.35 * h, 0.085 * h);
  ctx.fillStyle = col; ctx.fill();
  ctx.strokeStyle = BD_OUT; ctx.lineWidth = ow; ctx.stroke();
  if (h >= 38) BD_limb(ctx, [U([-0.125, 0.3]), U([0.125, 0.3])], h * 0.035, 0, '#262b3a');
  if (o.num != null && h >= 30) BD_text(ctx, String(o.num), x + lean * sg * h, y - (0.46 - drop) * h, h * 0.19, BD_ink(col), 0);
  // head and cap
  const hc = U([0, 0.79]), hr = 0.19 * h, cap = o.cap || BD_shade(col, -0.35);
  BD_dot(ctx, hc, hr, ow, o.skin || '#f3c9a2');
  ctx.beginPath(); ctx.arc(hc[0], hc[1], hr, Math.PI * 1.04, Math.PI * 1.96); ctx.closePath();
  ctx.fillStyle = cap; ctx.fill();
  ctx.strokeStyle = BD_OUT; ctx.lineWidth = ow; ctx.lineJoin = 'round'; ctx.stroke();
  if (!o.back) BD_limb(ctx, [[hc[0] - hr * 0.62, hc[1] - hr * 0.1], [hc[0] + hr * 0.62, hc[1] - hr * 0.1]], hr * 0.26, ow * 0.8, BD_shade(cap, -0.25));
  if (o.back) { ctx.beginPath(); ctx.arc(hc[0], hc[1], hr, Math.PI * 0.82, Math.PI * 2.18); ctx.closePath(); ctx.fillStyle = cap; ctx.fill(); ctx.strokeStyle = BD_OUT; ctx.lineWidth = ow; ctx.stroke(); }
  else if (h >= 22) { BD_dot(ctx, [hc[0] - hr * 0.38, hc[1] + hr * 0.36], hr * 0.13, 0, BD_OUT); BD_dot(ctx, [hc[0] + hr * 0.38, hc[1] + hr * 0.36], hr * 0.13, 0, BD_OUT); }
  // arms, glove on the off hand
  BD_limb(ctx, [U([-0.15, 0.55]), U(eL), U(hL)], h * 0.085, ow, col);
  BD_limb(ctx, [U([0.15, 0.55]), U(eR), U(hR)], h * 0.085, ow, col);
  if (pose === 'bat') {
    const ang = ((100 - 215 * BD_clamp(t, 0, 1)) * Math.PI) / 180, g = U(hR), tip = [g[0] + Math.cos(ang) * sg * h * 0.62, g[1] - Math.sin(ang) * h * 0.62];
    BD_limb(ctx, [g, tip], h * 0.05, ow, '#e8b86a');
    BD_dot(ctx, U(hL), h * 0.05, ow * 0.8, '#ffffff');
  } else BD_dot(ctx, U(hL), h * 0.075, ow, '#b06a2c');
  BD_dot(ctx, U(hR), h * 0.048, ow * 0.8, o.skin || '#f3c9a2');
  if (ball) BD_dot(ctx, U([hR[0] + 0.03, hR[1] + 0.05]), h * 0.035, ow * 0.6, '#ffffff');
  if (o.label != null) BD_text(ctx, String(o.label), x, y - h * 1.02 - 9, 12, '#ffffff', 3.5);
}
function BD_rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// The batter up close, seen from behind the catcher. t: swing progress 0..1, or null in the stance.
function BD_batter(ctx, c, team, B, t, pants) {
  const dir = B.bats === 'L' ? -1 : 1, base = BD_pt(c, -0.98 * dir, 0, 0), k = c.F / base[2], ow = 0.022 * k;
  const X = v => base[0] + v * dir * k, Y = v => base[1] - v * k, Q = p => [X(p[0]), Y(p[1])], M = pts => pts.map(Q);
  const col = team.color || '#35517a', dark = BD_shade(col, -0.28), trim = team.color2 && team.color2 !== col ? team.color2 : '#ffffff', ink = BD_ink(col);
  ctx.fillStyle = 'rgba(20,30,60,0.3)';
  ctx.beginPath(); ctx.ellipse(X(0.02), Y(0.02), 0.5 * k, 0.1 * k, 0, 0, Math.PI * 2); ctx.fill();
  // legs with knees bent, socks in the team colour
  for (const [hip, knee, foot] of [[[-0.11, 0.84], [-0.2, 0.47], [-0.22, 0.1]], [[0.12, 0.84], [0.23, 0.47], [0.22, 0.1]]]) {
    BD_limb(ctx, M([hip, knee, foot]), 0.21 * k, ow, pants);
    BD_limb(ctx, M([BD_mid(knee, foot, 0.5), foot]), 0.2 * k, 0, col);
    BD_limb(ctx, M([[foot[0] - 0.05, 0.05], [foot[0] + 0.07, 0.05]]), 0.12 * k, ow, '#262b3a');
  }
  // jersey
  ctx.beginPath();
  ctx.moveTo(X(-0.2), Y(1.44));
  ctx.quadraticCurveTo(X(0.02), Y(1.52), X(0.24), Y(1.44));
  ctx.quadraticCurveTo(X(0.31), Y(1.2), X(0.22), Y(0.86));
  ctx.lineTo(X(-0.2), Y(0.86));
  ctx.quadraticCurveTo(X(-0.29), Y(1.2), X(-0.2), Y(1.44));
  ctx.closePath();
  ctx.fillStyle = col; ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = dark;
  ctx.fillRect(Math.min(X(-0.32), X(-0.14)), Y(1.55), 0.18 * k, 0.8 * k);
  ctx.restore();
  ctx.lineJoin = 'round'; ctx.strokeStyle = BD_OUT; ctx.lineWidth = ow; ctx.stroke();
  BD_limb(ctx, M([[-0.17, 0.87], [0.19, 0.87]]), 0.07 * k, ow, '#262b3a');
  if (B.name) BD_text(ctx, String(B.name), X(0.02), Y(1.36), 0.085 * k, ink, 0);
  BD_text(ctx, String(B.number != null ? B.number : ''), X(0.02), Y(1.13), 0.3 * k, ink === '#ffffff' ? '#ffffff' : trim, ow * 1.6);
  // neck, helmet with an ear flap and a shine
  BD_limb(ctx, M([[0.03, 1.47], [0.03, 1.55]]), 0.11 * k, ow, '#f3c9a2');
  const hc = Q([0.03, 1.71]), hr = 0.215 * k, helm = trim === '#ffffff' ? dark : trim;
  BD_dot(ctx, hc, hr, ow, helm);
  BD_dot(ctx, [hc[0] + dir * hr * 0.72, hc[1] + hr * 0.55], hr * 0.38, ow, helm);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = hr * 0.13;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(hc[0], hc[1], hr * 0.68, Math.PI * 1.1, Math.PI * 1.45); ctx.stroke();
  // arms and bat: the bat turns in a level plane, so from behind it sweeps across and wraps around
  const u = t == null ? 0 : BD_clamp(t, 0, 1), a = u < 0.5 ? u * 2 : 1, b = u < 0.5 ? 0 : (u - 0.5) * 2, rad = Math.PI / 180;
  const mix = (p, q, r) => p + (q - p) * a + (r - q) * b;
  const hx = mix(0.17, 0.5, 0.29), hy = mix(1.42, 1.05, 1.4), phi = mix(165, 0, -150) * rad, tilt = mix(72, -6, 40) * rad;
  const bx = Math.cos(tilt) * Math.cos(phi), by = Math.sin(tilt), nx = -by, ny = bx, L = 0.9;
  const at = (f, wd) => [[hx + bx * L * f + nx * wd, hy + by * L * f + ny * wd], [hx + bx * L * f - nx * wd, hy + by * L * f - ny * wd]];
  BD_limb(ctx, M([[-0.2, 1.38], [(hx - 0.2) / 2 - 0.05, (hy + 1.38) / 2 - 0.11], [hx, hy]]), 0.12 * k, ow, dark);
  const k0 = at(-0.08, 0.016), k1 = at(0.45, 0.026), k2 = at(0.92, 0.042), k3 = at(1, 0.03);
  ctx.beginPath();
  [k0[0], k1[0], k2[0], k3[0], k3[1], k2[1], k1[1], k0[1]].forEach((p, i) => (i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1]))));
  ctx.closePath();
  ctx.fillStyle = '#e8b86a'; ctx.fill();
  ctx.lineJoin = 'round'; ctx.strokeStyle = BD_OUT; ctx.lineWidth = ow; ctx.stroke();
  BD_limb(ctx, M([[hx + bx * L * 0.12, hy + by * L * 0.12], [hx + bx * L * 0.2, hy + by * L * 0.2]]), 0.03 * k, 0, '#262b3a');
  BD_dot(ctx, Q([hx - bx * L * 0.1, hy - by * L * 0.1]), 0.03 * k, ow * 0.8, '#e8b86a');
  BD_limb(ctx, M([[0.23, 1.38], [(hx + 0.23) / 2 + 0.06, (hy + 1.38) / 2 - 0.1], [hx, hy]]), 0.12 * k, ow, col);
  BD_dot(ctx, Q([hx, hy]), 0.07 * k, ow, trim);
}

function BD_ball(ctx, x, y, r) {
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = BD_OUT;
  ctx.lineWidth = Math.max(1, r * 0.2);
  ctx.stroke();
  if (r > 5) {
    ctx.strokeStyle = '#e5484d';
    ctx.lineWidth = r * 0.12;
    ctx.beginPath(); ctx.arc(x - r * 0.9, y, r * 0.8, -0.8, 0.8); ctx.stroke();
    ctx.beginPath(); ctx.arc(x + r * 0.9, y, r * 0.8, Math.PI - 0.8, Math.PI + 0.8); ctx.stroke();
  }
}

const BD_pants = (s, side) => (side === 'home' ? '#f0eee8' : '#b7bbc2');
const BD_frac = s => s.tick + s.acc / 20000;

// ---- behind the catcher ----
// o.user: draw the user's aids (aim ring when batting, target and gauge when pitching)
function BD_drawPitch(ctx, c, s, m, o) {
  const R = BBRules, Z = s.zone || R.ZONE, bt = s.teams[s.batSide], ft = s.teams[s.fldSide], sel = s.sel, k4 = c.F / BD_pt(c, 0, 0, Z.midZ)[2], now = o.now;
  const zp = (zx, zy) => BD_pt(c, zx * Z.halfW, 0, Z.midZ + zy * Z.halfH);
  // the defence and the runners far away, at true size
  const far = [];
  const mound = c.flip < 0, tall = mound ? 1.6 : 2.3, cz = (x, y) => BD_toCam(c, x, y, 0)[2];
  if (mound) far.push({ x: 0, y: -1.3, col: ft.color, cap: ft.color2, pants: BD_pants(s, s.fldSide), crouch: true });
  s.fielders.forEach((f, n) => { if (n !== 1 && !(mound && n === 0)) far.push({ x: f.x, y: f.y, col: ft.color, pants: BD_pants(s, s.fldSide), cap: ft.color2, num: n ? ft.lineup[f.i] && ft.lineup[f.i].number : null, pit: n === 0, fld: true, left: n === 0 && ft.pitchers[s.mound[s.fldSide]].throws === 'L' }); });
  for (const r of s.runners) if (!r.out && !r.scored && r.from > 0) far.push({ x: r.x, y: r.y, col: bt.color, cap: bt.color2, pants: BD_pants(s, s.batSide), run: r.p !== r.target ? (r.p * 9) % 1 : null });
  far.sort((a, b) => cz(b.x, b.y) - cz(a.x, a.y));
  const wind = s.phase === 'flight' && s.pitch ? 0.75 + 0.25 * BD_clamp((BD_frac(s) - s.pitch.t0) / 12, 0, 1) : sel && sel.stage === 'windup' ? BD_clamp((BD_frac(s) - sel.at) / 30, 0, 1) * 0.75 : 0;
  for (const f of c.gl ? [] : far) {
    const p = BD_pt(c, f.x, f.y, 0);
    if (cz(f.x, f.y) < 1 || p[0] < -60 || p[0] > c.cx * 2 + 60) continue;
    BD_figure(ctx, p[0], p[1], (tall * c.F) / p[2], { col: f.col || '#35517a', cap: f.cap, pants: f.pants, num: f.num, left: f.left, pose: f.crouch ? 'crouch' : f.pit ? 'pitch' : f.run != null ? 'run' : f.fld ? 'ready' : 'stand', t: f.pit ? wind : f.run });
  }
  // strike zone: gone from the batter's eyes while the pitch is on its way, so balls and strikes have to be read off the ball
  // The box is the zone itself; a ball that so much as touches it is a strike, so the ball's centre may be a radius outside.
  const zkx = 1 - R.BALL_R / Z.halfW, zky = 1 - R.BALL_R / Z.halfH, a = zp(-zkx, zky), b = zp(zkx, -zky);
  if (!(o.user && s.userBats && s.phase === 'flight' && s.pitch)) {
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < 3; i++) {
      const x = a[0] + ((b[0] - a[0]) * i) / 3, y = a[1] + ((b[1] - a[1]) * i) / 3;
      ctx.moveTo(x, a[1]); ctx.lineTo(x, b[1]); ctx.moveTo(a[0], y); ctx.lineTo(b[0], y);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
  }
  // where the last pitch crossed
  if (m.mark && now - m.mark.at < 1400 && s.phase !== 'flight') {
    const p = zp(m.mark.px, m.mark.py), al = 1 - (now - m.mark.at) / 1400;
    ctx.globalAlpha = Math.min(1, al * 1.6);
    ctx.fillStyle = m.mark.strike ? 'rgba(255,107,94,0.55)' : 'rgba(111,195,255,0.55)';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(p[0], p[1], 0.07 * k4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // speed of the last pitch, large, beside the zone
  if (m.speed && now - m.speed.at < 2600) {
    const col = BD_PITCH_COL[m.speed.type] || '#ffffff', px = Math.max(24, 0.14 * k4), lefty = bt.lineup[s.batter].bats === 'L', flipSide = mound ? !lefty : lefty, x = flipSide ? Math.min(a[0], b[0]) - px * 0.5 : Math.max(a[0], b[0]) + px * 0.5, y = a[1] + px * 0.6;
    ctx.globalAlpha = BD_clamp((2600 - (now - m.speed.at)) / 400, 0, 1);
    ctx.textAlign = flipSide ? 'right' : 'left';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = BD_OUT;
    for (const [str, size, dy, fill] of [[String(m.speed.kmh), px, 0, '#ffffff'], ['km/h', px * 0.42, px * 0.72, '#ffffff'], [(typeof BM_PITCH !== 'undefined' && BM_PITCH[m.speed.type]) || '', px * 0.5, px * 1.32, col], [m.speed.call || '', px * 0.5, px * 1.95, m.speed.call === '볼' ? '#7ee08a' : '#ffd84a']]) {
      ctx.font = '800 ' + size.toFixed(1) + 'px system-ui, sans-serif';
      ctx.lineWidth = size * 0.26;
      ctx.strokeText(str, x, y + dy);
      ctx.fillStyle = fill;
      ctx.fillText(str, x, y + dy);
    }
    ctx.globalAlpha = 1;
  }
  const B = bt.lineup[s.batter], swing = s.bat && s.bat.bunt ? 0.5 : m.swingAt == null ? null : (now - m.swingAt) / BD_SWING_MS;
  if (c.gl) {
  } else if (mound) {
    const bp = BD_pt(c, -0.98 * (B.bats === 'L' ? -1 : 1), 0, 0), pp = BD_pt(c, 0, R.RUBBER, 0), P = ft.pitchers[s.mound[s.fldSide]];
    BD_figure(ctx, bp[0], bp[1], (tall * c.F) / bp[2], { col: bt.color, cap: bt.color2, pants: BD_pants(s, s.batSide), num: B.number, pose: 'bat', t: swing == null ? 0 : swing, left: B.bats !== 'L' });
    BD_figure(ctx, pp[0], pp[1], (tall * c.F) / pp[2], { col: ft.color, cap: ft.color2, pants: BD_pants(s, s.fldSide), num: P.number, pose: 'pitch', t: wind, left: P.throws === 'L', back: true });
  } else BD_batter(ctx, c, bt, B, swing, BD_pants(s, s.batSide));
  // the pitch, with a short tail so its bend can be read
  if (s.pitch && s.ball.mode === 'pitch') {
    const p = s.pitch, u0 = (BD_frac(s) - p.t0) / (p.t1 - p.t0), u = Math.min(1.12, BD_PAST * u0), w = R.pitchAt(p, u);
    const q = BD_pt(c, w.x, w.y, w.z), g = BD_pt(c, w.x, w.y, 0), r = Math.max(2, (0.068 * c.F) / q[2]);
    if (!c.gl) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(g[0], g[1], r * 1.1, r * 0.4, 0, 0, Math.PI * 2); ctx.fill();
    m.trail.push([q[0], q[1], r]);
    if (m.trail.length > 7) m.trail.shift();
    m.trail.forEach((t, i) => { ctx.fillStyle = 'rgba(255,255,255,' + (0.05 + 0.05 * i).toFixed(2) + ')'; ctx.beginPath(); ctx.arc(t[0], t[1], t[2] * 0.9, 0, Math.PI * 2); ctx.fill(); });
    BD_ball(ctx, q[0], q[1], r);
    }
    // timing guide, fixed where the pitch will cross the plate: the gold ring closes on the white one as the ball arrives
    if (o.user && s.userBats && !s.bat.swung && u0 < 1.05) {
      const e = R.pitchAt(p, (p.tc - p.t0) / (p.t1 - p.t0)), q = BD_pt(c, e.x, e.y, e.z), R0 = ((0.068 * c.F) / q[2]) * 1.3, near = Math.abs(BD_frac(s) - p.tp) * 20 <= 45, uP = (BD_frac(s) - p.t0) / (p.tp - p.t0);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath(); ctx.arc(q[0], q[1], R0, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 4;
      ctx.strokeStyle = near ? '#58d17a' : '#ffd23f';
      ctx.beginPath(); ctx.arc(q[0], q[1], R0 * (1 + 3 * Math.max(0, 1 - uP)), 0, Math.PI * 2); ctx.stroke();
    }
  } else m.trail.length = 0;
  if (o.user && s.userBats) {
    const zb = zp(0, -1), tip = m.tips < 12 && (s.phase === 'pitch' || s.phase === 'flight');
    if (tip && !(m.fb && now - m.fb.at < BD_FB_MS)) BD_text(ctx, '노란 원이 흰 원까지 줄어들면 스윙!', zb[0], zb[1] + 24, 16, '#ffffff', 4.5);
  }
  if (!o.user) return;
  if (s.userFields && s.phase === 'pitch' && sel && sel.stage !== 'windup') {
    const P = ft.pitchers[s.mound[s.fldSide]], kind = R.breakOf(P, sel.type), hand = P.throws === 'L' ? -1 : 1, col = BD_PITCH_COL[sel.type] || '#ffffff';
    const p = zp(sel.x, sel.y), from = BD_pt(c, sel.x * Z.halfW - kind.bx * hand * 1.6, 0, Z.midZ + sel.y * Z.halfH - kind.bz * 1.6), rr = 0.09 * k4;
    // dashed lead-in: the side the pitch bends in from
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath(); ctx.moveTo(from[0], from[1]); ctx.lineTo(p[0], p[1]); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(10,16,24,0.35)';
    ctx.beginPath(); ctx.arc(p[0], p[1], rr, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.beginPath(); ctx.moveTo(p[0] - rr * 1.5, p[1]); ctx.lineTo(p[0] + rr * 1.5, p[1]); ctx.moveTo(p[0], p[1] - rr * 1.5); ctx.lineTo(p[0], p[1] + rr * 1.5); ctx.stroke();
    // accuracy gauge under the zone: stop the marker inside the bright band
    const gw = Math.min(c.cx * 2 - 40, 1.3 * k4), gh = 16, gx = c.cx - gw / 2, gy = zp(0, -1.6)[1] + 14;
    ctx.fillStyle = 'rgba(10,16,24,0.8)';
    BD_rr(ctx, gx - 3, gy - 3, gw + 6, gh + 6, 6); ctx.fill();
    const band = ctx.createLinearGradient(gx, 0, gx + gw, 0);
    band.addColorStop(0, '#39424e');
    band.addColorStop(Math.max(0, sel.sweet - 0.22), '#39424e');
    band.addColorStop(sel.sweet, '#58d17a');
    band.addColorStop(Math.min(1, sel.sweet + 0.22), '#39424e');
    band.addColorStop(1, '#39424e');
    ctx.fillStyle = band;
    BD_rr(ctx, gx, gy, gw, gh, 4); ctx.fill();
    if (sel.stage === 'gauge') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(gx + sel.gauge * gw - 2.5, gy - 4, 5, gh + 8);
    }
  }
}

// ---- the whole park ----
function BD_drawField(ctx, c, s, m, o) {
  const R = BBRules, pl = s.play, b = s.ball, bt = s.teams[s.batSide], ft = s.teams[s.fldSide], now = o.now;
  const hOf = d => BD_clamp((6.5 * c.F) / d, 28, 66);
  const ground = (x, y, r, style, wd, dash) => {
    const p = BD_pt(c, x, y, 0), k = c.F / p[2], squash = Math.sin(c.pitch);
    ctx.strokeStyle = style;
    ctx.lineWidth = wd;
    ctx.setLineDash(dash || []);
    ctx.beginPath(); ctx.ellipse(p[0], p[1], Math.max(7, r * k), Math.max(7, r * k) * squash, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  };
  if (b.mode === 'throw') {
    const p0 = BD_pt(c, b.fx, b.fy, 0), p1 = BD_pt(c, R.BASES[b.to][0], R.BASES[b.to][1], 0);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 5]);
    ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke();
    ctx.setLineDash([]);
  }
  if (o.user && s.userFields && pl) {
    // where the ball can be met, and the fielder who is going for it
    if (!c.gl && b.mode === 'hit') ground(pl.tx, pl.ty, 2.2, 'rgba(255,255,255,0.9)', 2, [4, 4]);
    const n = b.mode === 'held' ? b.holder : pl.sel;
    if (!c.gl && n >= 0) ground(s.fielders[n].x, s.fielders[n].y, 1.9, '#ffd84d', 3);
    if (s.prompt) {
      ctx.font = '800 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 1; i <= 4; i++) {
        const p = BD_pt(c, R.BASES[i][0], R.BASES[i][1], 0), y = p[1] + (i === 4 ? 16 : -16);
        ctx.fillStyle = 'rgba(10,16,24,0.8)';
        ctx.beginPath(); ctx.arc(p[0], y, 10, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffd84d';
        ctx.fillText(String(i), p[0], y + 0.5);
      }
    }
  }
  const figs = [];
  s.fielders.forEach((f, n) => {
    const was = m.prev[n], mv = m.mv2 || (m.mv2 = []);
    if (was && (was[0] !== f.x || was[1] !== f.y)) mv[n] = now;
    const moving = now - mv[n] < 120;
    m.prev[n] = [f.x, f.y];
    const pl2 = n ? ft.lineup[f.i] : ft.pitchers[s.mound[s.fldSide]];
    figs.push({ x: f.x, y: f.y, col: ft.color, cap: ft.color2, fld: n > 0, pants: BD_pants(s, s.fldSide), run: moving ? (now / 380) % 1 : null, num: pl2 && pl2.number, label: o.user && s.userFields && pl && (b.mode === 'held' ? b.holder : pl.sel) === n ? BD_POS[n] : null });
  });
  for (const r of s.runners) if (!r.out && !r.scored) figs.push({ x: r.x, y: r.y, col: bt.color, cap: bt.color2, pants: BD_pants(s, s.batSide), run: r.p !== r.target ? (r.p * 9) % 1 : null, num: bt.lineup[r.i].number, label: o.user && s.userBats && pl ? (r.from ? r.from + '루' : '타자') : null });
  figs.sort((a, z) => z.y - a.y);
  for (const f of figs) {
    const p = BD_pt(c, f.x, f.y, 0);
    if (!c.gl) BD_figure(ctx, p[0], p[1], hOf(p[2]), { col: f.col || '#35517a', cap: f.cap, pants: f.pants, num: f.num, label: f.label, pose: f.run != null ? 'run' : f.fld ? 'ready' : 'stand', t: f.run });
    else if (f.label != null) { const h = BD_pt(c, f.x, f.y, 6.2); BD_text(ctx, String(f.label), h[0], h[1], 13, '#ffffff', 4); }
  }
  if (c.gl) return;
  // ball: carried a little past the last tick so 60 Hz frames stay smooth
  let x = b.x, y = b.y, z = b.z;
  if (b.mode === 'pitch' && s.pitch) { const w = R.pitchAt(s.pitch, Math.min(1, (BD_frac(s) - s.pitch.t0) / (s.pitch.t1 - s.pitch.t0))); x = w.x; y = w.y; z = w.z; }
  else if (b.mode === 'hit' && s.phase === 'play') { const f = s.acc / 1e6; x += b.vx * f; y += b.vy * f; z = Math.max(0, z + b.vz * f); }
  if (b.mode === 'dead' || (b.mode === 'held' && b.holder < 0)) return;
  const g = BD_pt(c, x, y, 0), q = BD_pt(c, x, y, z), r = BD_clamp((0.55 * c.F) / q[2], 2.6, 6), fade = BD_clamp(1 - z / 60, 0.25, 1);
  ctx.fillStyle = 'rgba(0,0,0,' + (0.38 * fade).toFixed(2) + ')';
  ctx.beginPath(); ctx.ellipse(g[0], g[1], r * (1.2 + z * 0.03), r * (0.55 + z * 0.012), 0, 0, Math.PI * 2); ctx.fill();
  if (z > 1.5) {
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(g[0], g[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
  }
  BD_ball(ctx, q[0], q[1], r);
}

// o: { view: 'pitch' | 'field', top, bottom (pixels kept free of the action), now (ms), user (draw the user's aids) }
function BD_draw(ctx, W, H, dpr, s, m, o) {
  const pitch = o.view === 'pitch', mound = pitch && o.user && s.userFields, gl = o.host && window.BD3 ? BD3.render(o.host, W, H, dpr, s, m, o) : null;
  const c = gl || (mound ? BD_moundCam(W, H, o.top, o.bottom) : pitch ? BD_pitchCam(W, H, o.top, o.bottom) : BD_fieldCam(W, H, o.top, o.bottom));
  if (pitch) m.pcam = c;
  m.mound = mound;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // (a frame that is only cleared, or that repeats the one before, can leave an older picture standing: seen in headless
  // Chrome. A speck that changes with every frame keeps the layer fresh.)
  if (gl) { ctx.clearRect(0, 0, W * dpr, H * dpr); ctx.fillStyle = (m.odd = !m.odd) ? 'rgba(0,0,0,0.02)' : 'rgba(0,0,0,0.03)'; ctx.fillRect(0, 0, 2, 2); }
  else ctx.drawImage(BD_layer(m, mound ? 'mound' : o.view, [W, H, dpr, o.top, o.bottom].join(), W, H, dpr, g => BD_park(g, c, W, H)), 0, 0);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (pitch) BD_drawPitch(ctx, c, s, m, o);
  else BD_drawField(ctx, c, s, m, o);
  BD_fx(ctx, c, m, o.now, W, H);
  BD_feedback(ctx, m, o, W, H);
}
// What the user's swing did, for a moment after it: how far off the timing was, where the bat passed the ball, and how the
// ball came off the bat, or why it was missed. A strip under the score on the right, over the stands in either view.
const BD_FB_MS = 1800;
function BD_feedback(ctx, m, o, W, H) {
  const f = m.fb, t = f ? o.now - f.at : BD_FB_MS;
  if (!o.user || t >= BD_FB_MS) return;
  const w = Math.min(W - 20, 340), h = 50, x = W - w - 10, y = o.top + 6, ok = Math.abs(f.ms) <= 55, col = ok ? '#58d17a' : f.ms < 0 ? '#7ef0ff' : '#ff8a5c';
  const line = (str, ty, px, fill) => { ctx.font = '800 ' + px + 'px system-ui, sans-serif'; ctx.fillStyle = fill; ctx.fillText(str, x + 52, ty, w - 62); };
  ctx.save();
  ctx.globalAlpha = BD_clamp(t / 120, 0, 1) * BD_clamp((BD_FB_MS - t) / 300, 0, 1);
  ctx.fillStyle = 'rgba(12,20,32,0.84)';
  BD_rr(ctx, x, y, w, h, 12); ctx.fill();
  // where the bat went past, with the ball in the middle
  const cx = x + 27, cy = y + 25, px = cx + BD_clamp(f.ex, -1.2, 1.2) * 11, py = cy - BD_clamp(f.ey, -1.2, 1.2) * 11;
  ctx.strokeStyle = 'rgba(255,255,255,0.2)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(cx - 18, cy); ctx.lineTo(cx + 18, cy); ctx.moveTo(cx, cy - 18); ctx.lineTo(cx, cy + 18); ctx.stroke();
  BD_limb(ctx, [[px - 8, py], [px + 8, py]], 4.5, 1.5, '#e8b86a');
  BD_dot(ctx, [cx, cy], 5, 1.5, '#ffffff');
  // the timing bar: early to the left, late to the right, the middle is square on
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  line(ok ? '타이밍 정확' : f.ms < 0 ? '빠름 ' + -f.ms + 'ms' : '늦음 ' + f.ms + 'ms', y + 16, 14, col);
  const bx = x + 150, bw = w - 162, by = y + 13, half = bw / 2 - 4;
  ctx.fillStyle = '#39424e';
  BD_rr(ctx, bx, by, bw, 6, 3); ctx.fill();
  ctx.fillStyle = '#58d17a';
  ctx.fillRect(bx + bw / 2 - (55 / 160) * half, by, (110 / 160) * half, 6);
  BD_dot(ctx, [bx + bw / 2 + BD_clamp(f.ms / 160, -1, 1) * half, by + 3], 5.5, 2, col);
  const up = Math.abs(f.ey) >= Math.abs(f.ex), far = f.ex > 0 !== f.lefty;
  if (f.hit) line('타구 속도 ' + f.kmh + 'km/h · 발사각 ' + f.la + '°', y + 36, 13, '#ffffff');
  else line((f.ball ? '볼에 헛스윙 · ' : '헛스윙 · ') + (f.time && f.spot ? '타이밍과 위치 모두 빗나감' : f.time ? (f.ms < 0 ? '타이밍이 빨랐어요' : '타이밍이 늦었어요') : '배트가 ' + (up ? (f.ey > 0 ? '공 위로' : '공 아래로') : far ? '바깥쪽으로' : '안쪽으로') + ' 지나감'), y + 36, 13, '#ffd0c2');
  ctx.restore();
}
// Flash where bat met ball, and paper falling after a home run.
function BD_fx(ctx, c, m, now, W, H) {
  if (m.fx && now - m.fx.at < 230) {
    const u = (now - m.fx.at) / 230, p = m.fx.sp || (m.fx.sp = BD_pt(c, m.fx.p[0], m.fx.p[1], m.fx.p[2])), r = 16 + 70 * u;
    ctx.globalAlpha = 1 - u;
    ctx.strokeStyle = '#fff6c2';
    ctx.lineCap = 'round';
    ctx.lineWidth = 5 * (1 - u) + 1;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + 0.3; ctx.moveTo(p[0] + Math.cos(a) * r * 0.45, p[1] + Math.sin(a) * r * 0.45); ctx.lineTo(p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r); }
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(p[0], p[1], 14 * (1 - u), 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
  if (m.hrAt && now - m.hrAt < 3200) {
    const u = (now - m.hrAt) / 3200, cols = ['#ffd23f', '#ff6b5e', '#58d17a', '#6fc3ff', '#ffffff', '#ff8ad0'];
    ctx.globalAlpha = Math.min(1, (1 - u) * 3);
    for (let i = 0; i < 90; i++) {
      const x = ((i * 137.5) % 100) / 100 * W + Math.sin(u * 9 + i) * 18, y = -40 + (u * 1.5 + ((i * 61) % 100) / 100 * 0.9 - 0.5) * H, a = u * 12 + i;
      ctx.fillStyle = cols[i % cols.length];
      ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillRect(-5, -3 * Math.abs(Math.cos(a * 1.7)) - 1, 10, 6 * Math.abs(Math.cos(a * 1.7)) + 2); ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
  // how far the home run went, under the call
  if (m.hrAt && m.hrDist && now - m.hrAt < 2800) {
    const t = now - m.hrAt, k = 1 + 0.3 * (1 - BD_clamp(t / 240, 0, 1)) ** 2;
    ctx.globalAlpha = BD_clamp(t / 100, 0, 1) * BD_clamp((2800 - t) / 400, 0, 1);
    BD_text(ctx, '비거리 ' + m.hrDist + 'm', W / 2, H * 0.3 + 104, 40 * k, '#ffd23f', 9);
    ctx.globalAlpha = 1;
  }
}

// A home run is plain from the bat when the ball will clear the wall by this much (metres above its top).
const BD_SURE = 5;
// Engine events that drive the animations.
function BD_event(m, e, s, now) {
  const quick = s.auto && s.fast;
  if (e.type === 'contact') {
    m.fx = { at: now, p: [s.ball.x, s.ball.y, s.ball.z] };
    // the engine has not called it yet, so the play is run ahead on a copy to see whether it leaves the park and how high
    const hr = !quick && window.BD3 && e.ev > 30 && e.la > 12 ? BD3.ahead(s, 500, 'hr') : null, rad = (e.spray * Math.PI) / 180;
    m.hrCam = hr && hr.z >= BBRules.FENCE_H + BD_SURE ? { at: now, dx: Math.sin(rad), dy: Math.cos(rad) } : null;
  }
  else if (e.type === 'hr') { m.hrAt = now; m.hrDist = quick ? 0 : e.dist; }
  // the user's own swing (a bunt has no timing to show). err is in engine time, the pitch is shown FLIGHT_SLOW times slower.
  if ((e.type === 'contact' || e.type === 'miss') && s.userBats && e.err != null) m.fb = { at: now, hit: e.type === 'contact', ms: Math.round((e.err * BBRules.FLIGHT_SLOW) / 5) * 5, ex: e.ex, ey: e.ey, time: e.time, spot: e.spot, kmh: Math.round(e.ev * 3.6), la: Math.round(e.la), ball: !!(s.pitch || m.live) && !(s.pitch || m.live).strike, lefty: s.teams[s.batSide].lineup[s.batter].bats === 'L' };
  if (e.type === 'windup') m.swingAt = null;
  else if (e.type === 'swing') m.swingAt = now;
  else if (e.type === 'pitch') { m.hrCam = null; m.live = s.pitch; m.mark = null; m.speed = null; m.thrown = { kmh: e.kmh, type: e.pitch }; if (s.userBats) m.tips = (m.tips || 0) + 1; }
  else if ((e.type === 'ball' || e.type === 'strike' || e.type === 'foul') && m.live) m.mark = { px: m.live.px, py: m.live.py, strike: e.type !== 'ball', at: now };
  // how fast and what it was come up once the pitch is over, with the call: not while it is still on its way
  if ((e.type === 'ball' || e.type === 'strike' || e.type === 'contact') && m.thrown) { m.speed = { ...m.thrown, at: now, call: e.type === 'ball' ? '볼' : e.type === 'strike' ? '스트라이크' : '' }; m.thrown = null; }
}
