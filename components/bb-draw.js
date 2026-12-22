// Canvas drawing for the match. One park geometry (metres, engine coordinates) is painted through two cameras:
// behind the catcher for pitching and batting, high behind home for a ball in play. The scenery is static, so it
// is painted once per size into an offscreen canvas; only players, ball and markers are drawn every frame.
const BD_PITCH_COL = { fast: '#ffffff', slider: '#ffd66b', curve: '#8fd3ff', change: '#b6f09c' };
const BD_SKIN = '#d8a47c';
const BD_SWING_MS = 260;

function BD_model() {
  return { cache: {}, trail: [], swingAt: null, mark: null, pcam: null, prev: [] };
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
  const dy = y - c.py, dz = (z || 0) - c.pz;
  return [x, -dy * c.fz + dz * c.fy, dy * c.fy + dz * c.fz];
}
function BD_pt(c, x, y, z) {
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
function BD_zoneFromScreen(c, sx, sy) {
  const Z = BBRules.ZONE;
  return { x: (((sx - c.cx) * 4) / c.F) / Z.halfW, y: (1.5 - ((sy - c.cy) * 4) / c.F - Z.midZ) / Z.halfH };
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
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  for (let y = -24; y < 130; y += 16) { if (BD_path(ctx, c, [[-140, y, 0], [140, y, 0], [140, y + 8, 0], [-140, y + 8, 0]])) ctx.fill(); }
}

function BD_park(ctx, c, W, H) {
  const R = BBRules, PI = Math.PI, SIDE = (100 * PI) / 180, D = R.BASES[1][0], rnd = BD_rng(11);
  const hz = c.cy - c.F * Math.tan(c.pitch), ppm = (x, y) => c.F / Math.max(c.near, BD_toCam(c, x, y, 0)[2]);
  // sky above the horizon, the street outside the park below it
  ctx.fillStyle = '#28323c';
  ctx.fillRect(0, 0, W, H);
  if (hz > 0) {
    const sky = ctx.createLinearGradient(0, 0, 0, hz);
    sky.addColorStop(0, '#4f86c4');
    sky.addColorStop(0.7, '#a9cdea');
    sky.addColorStop(1, '#dbe9f2');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, hz + 1);
    for (let i = 0; i < 5; i++) {
      const x = rnd() * W, y = hz * (0.12 + rnd() * 0.4), w = 60 + rnd() * 120, g = ctx.createRadialGradient(x, y, 0, x, y, w);
      g.addColorStop(0, 'rgba(255,255,255,0.5)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.28); ctx.translate(-x, -y);
      ctx.fillRect(x - w, y - w, 2 * w, 2 * w);
      ctx.restore();
    }
  }
  // light towers stand behind the stands
  for (const deg of [-38, -12, 12, 38]) {
    const a = (deg * PI) / 180, r = BD_edge(a) + 40, x = r * Math.sin(a), y = r * Math.cos(a);
    const p0 = BD_pt(c, x, y, 0), p1 = BD_pt(c, x, y, 44), k = c.F / p1[2];
    ctx.strokeStyle = '#59636f';
    ctx.lineWidth = Math.max(1.5, 0.9 * k);
    ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke();
    const w = 13 * k, h = 7 * k;
    ctx.fillStyle = '#3f4853';
    ctx.fillRect(p1[0] - w / 2, p1[1] - h, w, h);
    ctx.fillStyle = '#f6f3df';
    for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) ctx.fillRect(p1[0] - w / 2 + (w * (i + 0.2)) / 5, p1[1] - h + (h * (j + 0.2)) / 3, (w * 0.6) / 5, (h * 0.6) / 3);
  }
  // stands in three tiers, then a rim, then the crowd as specks
  const tiers = ['#77808d', '#68717f', '#5a6371'], TW = 10.5, TH = 5.5, N = 60;
  for (let j = 0; j < 4; j++) {
    const z0 = 3.2 + j * TH, inner = BD_ring(1 + j * TW, z0, -SIDE, SIDE, N), outer = BD_ring(1 + (j + 1) * TW, j < 3 ? z0 + TH : z0, -SIDE, SIDE, N);
    if (j === 3) { BD_fill(ctx, c, [...BD_ring(1 + j * TW, z0, -SIDE, SIDE, N), ...BD_ring(1 + j * TW, z0 + 5, -SIDE, SIDE, N).reverse()], '#39424e'); break; }
    BD_fill(ctx, c, [...inner, ...outer.reverse()], tiers[j]);
  }
  const crowd = ['#ece6d8', '#cdbba6', '#b5493e', '#3f6fb2', '#e2c05a', '#f5f5f5', '#7b4b3b', '#2f3b4a', '#d98f4e'];
  for (let i = 0; i < 3200; i++) {
    const a = (rnd() * 2 - 1) * SIDE, t = rnd(), r = BD_edge(a) + 1.5 + t * 3 * TW * 0.97;
    const p = BD_pt(c, r * Math.sin(a), r * Math.cos(a), 3.6 + t * 3 * TH), sz = BD_clamp((0.55 * c.F) / p[2], 1, 3.2);
    ctx.fillStyle = crowd[Math.floor(rnd() * crowd.length)];
    ctx.globalAlpha = 0.8;
    ctx.fillRect(p[0], p[1] - sz, sz, sz);
  }
  ctx.globalAlpha = 1;
  // outfield and side wall with its yellow cap
  const w0 = BD_ring(0, 0, -SIDE, SIDE, N), w1 = BD_ring(0, R.FENCE_H, -SIDE, SIDE, N);
  for (let i = 0; i < N; i++) BD_fill(ctx, c, [w0[i], w0[i + 1], w1[i + 1], w1[i]], i % 2 ? '#1d4a36' : '#205039');
  ctx.strokeStyle = '#e0c64a';
  ctx.lineWidth = Math.max(1, 0.22 * ppm(0, 122));
  ctx.beginPath();
  w1.forEach((p, i) => { const q = BD_pt(c, p[0], p[1], p[2]); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
  ctx.stroke();
  // the playing surface
  const outline = BD_ring(0, 0, -PI, PI, 160);
  ctx.save();
  BD_path(ctx, c, outline);
  ctx.clip();
  ctx.fillStyle = '#3c8a3f';
  ctx.fillRect(0, 0, W, H);
  BD_stripes(ctx, c);
  const clay = '#b9875c', clay2 = '#c39369';
  BD_fill(ctx, c, [...BD_ring(0, 0, -PI * 0.75, PI * 0.75, 120), ...BD_ring(-4.5, 0, -PI * 0.75, PI * 0.75, 120).reverse()], '#a97a52');
  ctx.save();
  BD_path(ctx, c, [[0, -5, 0], [-150, 145, 0], [150, 145, 0]]);
  ctx.clip();
  BD_fill(ctx, c, BD_circle(0, R.RUBBER, 29, 60), clay);
  ctx.restore();
  ctx.save();
  const q = 4.3;
  BD_path(ctx, c, [[0, q, 0], [D - q, D, 0], [0, 2 * D - q, 0], [-(D - q), D, 0]]);
  ctx.clip();
  ctx.fillStyle = '#3c8a3f';
  ctx.fillRect(0, 0, W, H);
  BD_stripes(ctx, c);
  ctx.restore();
  BD_fill(ctx, c, BD_circle(0, 0.6, 4.4), clay2);
  BD_fill(ctx, c, BD_circle(0, R.RUBBER, 2.75), clay2);
  // chalk: foul lines, batter's boxes
  const lw = c.lineW / 2;
  for (const sx of [-1, 1]) {
    BD_fill(ctx, c, [[sx * lw * 1.4, 0, 0], [sx * (70.7 + lw), 70.7 - lw, 0], [sx * (70.7 - lw), 70.7 + lw, 0], [-sx * lw * 1.4, lw * 2, 0]], 'rgba(255,255,255,0.92)');
    if (BD_path(ctx, c, [[sx * 0.4, -0.9, 0], [sx * 1.6, -0.9, 0], [sx * 1.6, 0.95, 0], [sx * 0.4, 0.95, 0]])) {
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = Math.max(1, 0.06 * ppm(0, 0));
      ctx.stroke();
    }
  }
  ctx.restore();
  // bases a little larger than life where they would shrink to a dot
  const hb = Math.max(0.3, 4.2 / ppm(0, 30));
  for (let b = 1; b <= 3; b++) { const [x, y] = R.BASES[b]; BD_fill(ctx, c, [[x, y - hb, 0], [x + hb, y, 0], [x, y + hb, 0], [x - hb, y, 0]], '#fbfaf5'); }
  const hp = Math.max(0.22, 2.2 / ppm(0, 0));
  BD_fill(ctx, c, [[-hp, hp, 0], [hp, hp, 0], [hp, 0, 0], [0, -hp, 0], [-hp, 0, 0]], '#fbfaf5');
  BD_fill(ctx, c, [[-0.3, R.RUBBER - 0.08, 0], [0.3, R.RUBBER - 0.08, 0], [0.3, R.RUBBER + 0.08, 0], [-0.3, R.RUBBER + 0.08, 0]], '#fbfaf5');
  // foul poles and distance marks
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const deg of [-45, -22.5, 0, 22.5, 45]) {
    const a = (deg * PI) / 180, r = BD_edge(a), x = r * Math.sin(a), y = r * Math.cos(a);
    if (Math.abs(deg) === 45) {
      const p0 = BD_pt(c, x, y, 0), p1 = BD_pt(c, x, y, 13);
      ctx.strokeStyle = '#ecd24e';
      ctx.lineWidth = Math.max(1.5, 0.3 * ppm(x, y));
      ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke();
    }
    const b = (deg * 0.93 * PI) / 180, rb = BD_edge(b), p = BD_pt(c, rb * Math.sin(b), rb * Math.cos(b), R.FENCE_H * 0.5), px = 2.3 * (c.F / p[2]);
    if (px < 7) continue;
    ctx.font = '700 ' + px.toFixed(1) + 'px system-ui, sans-serif';
    ctx.fillStyle = '#f1e7c4';
    ctx.fillText(String(Math.round(r)), p[0], p[1]);
  }
  // soft light: brighter in the middle, darker at the corners
  const v = ctx.createRadialGradient(W / 2, H * 0.5, Math.min(W, H) * 0.35, W / 2, H * 0.5, Math.hypot(W, H) * 0.62);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.3)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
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

// ---- people ----
// A small standing or running figure with its feet at (x, y); h is the height in pixels.
// o: { col, pants, num, run (stride phase 0..1 or null), arm (0..1 throwing arm raised), label }
function BD_figure(ctx, x, y, h, o) {
  const w = h * 0.3, st = o.run != null ? Math.sin(o.run * Math.PI * 2) * h * 0.14 : h * 0.03;
  ctx.fillStyle = 'rgba(0,0,0,0.26)';
  ctx.beginPath(); ctx.ellipse(x, y, h * 0.24, h * 0.07, 0, 0, Math.PI * 2); ctx.fill();
  ctx.lineCap = 'round';
  ctx.strokeStyle = o.pants || '#eceae4';
  ctx.lineWidth = Math.max(1.6, h * 0.11);
  ctx.beginPath();
  ctx.moveTo(x - h * 0.06, y - h * 0.46); ctx.lineTo(x - h * 0.07 - st, y - h * 0.04);
  ctx.moveTo(x + h * 0.06, y - h * 0.46); ctx.lineTo(x + h * 0.07 + st, y - h * 0.04);
  ctx.stroke();
  ctx.strokeStyle = BD_shade(o.col, -0.18);
  ctx.lineWidth = Math.max(1.4, h * 0.085);
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y - h * 0.77); ctx.lineTo(x - w / 2 - h * 0.05 + st * 0.7, y - h * 0.5);
  const up = o.arm || 0;
  ctx.moveTo(x + w / 2, y - h * 0.77); ctx.lineTo(x + w / 2 + h * (0.05 + 0.1 * up) - st * 0.7, y - h * (0.5 + 0.55 * up));
  ctx.stroke();
  ctx.fillStyle = o.col;
  BD_rr(ctx, x - w / 2, y - h * 0.83, w, h * 0.42, w * 0.28);
  ctx.fill();
  ctx.strokeStyle = 'rgba(10,16,24,0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = BD_SKIN;
  ctx.beginPath(); ctx.arc(x, y - h * 0.905, h * 0.085, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = BD_shade(o.col, -0.4);
  ctx.beginPath(); ctx.arc(x, y - h * 0.92, h * 0.092, Math.PI, Math.PI * 2); ctx.fill();
  if (o.num != null && h >= 30) {
    ctx.font = '700 ' + (h * 0.2).toFixed(1) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = BD_ink(o.col);
    ctx.fillText(String(o.num), x, y - h * 0.62);
  }
  if (o.label != null) {
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(10,16,24,0.7)';
    ctx.strokeText(String(o.label), x, y - h - 3);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(o.label), x, y - h - 3);
  }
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
  const dir = B.bats === 'L' ? -1 : 1, base = BD_pt(c, -0.98 * dir, 0, 0), k = c.F / base[2];
  const X = v => base[0] + v * dir * k, Y = v => base[1] - v * k, col = team.color || '#35517a', dark = BD_shade(col, -0.3);
  const line = (pts, wd, style) => { ctx.strokeStyle = style; ctx.lineWidth = wd * k; ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1])))); ctx.stroke(); };
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(X(0.02), Y(0.01), 0.42 * k, 0.09 * k, 0, 0, Math.PI * 2); ctx.fill();
  line([[-0.03, 0.95], [-0.12, 0.5], [-0.15, 0.07]], 0.17, BD_shade(pants, -0.12));
  line([[0.07, 0.95], [0.17, 0.5], [0.15, 0.07]], 0.17, pants);
  line([[-0.2, 0.03], [-0.1, 0.03]], 0.1, '#20242b');
  line([[0.1, 0.03], [0.22, 0.03]], 0.1, '#20242b');
  // jersey with a light edge on the side facing the sun
  const g = ctx.createLinearGradient(X(-0.22), 0, X(0.24), 0);
  g.addColorStop(dir > 0 ? 0 : 1, dark);
  g.addColorStop(dir > 0 ? 1 : 0, BD_shade(col, 0.1));
  ctx.fillStyle = g;
  ctx.strokeStyle = g;
  ctx.lineWidth = 0.07 * k;
  ctx.beginPath();
  [[-0.19, 1.47], [0.21, 1.46], [0.17, 0.96], [-0.14, 0.96]].forEach((p, i) => (i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1]))));
  ctx.closePath(); ctx.fill(); ctx.stroke();
  line([[-0.15, 0.94], [0.18, 0.94]], 0.05, '#20242b');
  ctx.font = '800 ' + (0.27 * k).toFixed(1) + 'px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = BD_ink(col);
  ctx.fillText(String(B.number != null ? B.number : ''), X(0.01), Y(1.2));
  line([[0.04, 1.5], [0.05, 1.58]], 0.1, BD_SKIN);
  ctx.fillStyle = team.color2 && team.color2 !== col ? BD_shade(team.color2, -0.2) : dark;
  ctx.beginPath(); ctx.arc(X(0.06), Y(1.7), 0.13 * k, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath(); ctx.arc(X(0.1), Y(1.75), 0.05 * k, 0, Math.PI * 2); ctx.fill();
  // arms and bat: the bat turns in a level plane, so from behind it sweeps across and wraps around
  const u = t == null ? 0 : BD_clamp(t, 0, 1), a = u < 0.5 ? u * 2 : 1, b = u < 0.5 ? 0 : (u - 0.5) * 2, rad = Math.PI / 180;
  const mix = (p, q, r) => p + (q - p) * a + (r - q) * b;
  const hx = mix(0.15, 0.46, 0.27), hy = mix(1.4, 1.03, 1.38), phi = mix(165, 0, -150) * rad, tilt = mix(72, -6, 40) * rad;
  const bx = Math.cos(tilt) * Math.cos(phi), by = Math.sin(tilt);
  line([[-0.17, 1.42], [(hx - 0.17) / 2 - 0.04, (hy + 1.42) / 2 - 0.1], [hx, hy]], 0.1, dark);
  line([[0.2, 1.42], [(hx + 0.2) / 2 + 0.05, (hy + 1.42) / 2 - 0.09], [hx, hy]], 0.1, BD_shade(col, -0.1));
  const nx = -by, ny = bx, L = 0.86, tip = [hx + bx * L, hy + by * L], mid = [hx + bx * L * 0.45, hy + by * L * 0.45];
  ctx.fillStyle = '#c8a06a';
  ctx.strokeStyle = 'rgba(40,26,12,0.7)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  [[hx + nx * 0.014, hy + ny * 0.014], [mid[0] + nx * 0.022, mid[1] + ny * 0.022], [tip[0] + nx * 0.034, tip[1] + ny * 0.034], [tip[0] - nx * 0.034, tip[1] - ny * 0.034], [mid[0] - nx * 0.022, mid[1] - ny * 0.022], [hx - nx * 0.014, hy - ny * 0.014]]
    .forEach((p, i) => (i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1]))));
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = BD_SKIN;
  ctx.beginPath(); ctx.arc(X(hx), Y(hy), 0.055 * k, 0, Math.PI * 2); ctx.fill();
}

function BD_ball(ctx, x, y, r) {
  ctx.fillStyle = '#fdfdfb';
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(30,30,40,0.55)';
  ctx.lineWidth = Math.max(0.8, r * 0.14);
  ctx.stroke();
  if (r > 5) {
    ctx.strokeStyle = 'rgba(200,50,50,0.7)';
    ctx.lineWidth = r * 0.1;
    ctx.beginPath(); ctx.arc(x - r * 0.9, y, r * 0.8, -0.9, 0.9); ctx.stroke();
    ctx.beginPath(); ctx.arc(x + r * 0.9, y, r * 0.8, Math.PI - 0.9, Math.PI + 0.9); ctx.stroke();
  }
}

const BD_pants = (s, side) => (side === 'home' ? '#f0eee8' : '#b7bbc2');
const BD_frac = s => s.tick + s.acc / 20000;

// ---- behind the catcher ----
// o.user: draw the user's aids (aim ring when batting, target and gauge when pitching)
function BD_drawPitch(ctx, c, s, m, o) {
  const R = BBRules, Z = R.ZONE, bt = s.teams[s.batSide], ft = s.teams[s.fldSide], sel = s.sel, k4 = c.F / 4, now = o.now;
  const zp = (zx, zy) => BD_pt(c, zx * Z.halfW, 0, Z.midZ + zy * Z.halfH);
  // the defence and the runners far away, at true size
  const far = [];
  s.fielders.forEach((f, n) => { if (n !== 1) far.push({ x: f.x, y: f.y, col: ft.color, pants: BD_pants(s, s.fldSide), num: n ? ft.lineup[f.i] && ft.lineup[f.i].number : null, pit: n === 0 }); });
  for (const r of s.runners) if (!r.out && !r.scored && r.from > 0) far.push({ x: r.x, y: r.y, col: bt.color, pants: BD_pants(s, s.batSide), run: r.p !== r.target ? (r.p * 9) % 1 : null });
  far.sort((a, b) => b.y - a.y);
  const wind = sel && sel.stage === 'windup' ? BD_clamp((BD_frac(s) - sel.at) / 30, 0, 1) : s.phase === 'flight' ? 0.3 : 0;
  for (const f of far) {
    const p = BD_pt(c, f.x, f.y, 0);
    if (p[0] < -60 || p[0] > c.cx * 2 + 60) continue;
    BD_figure(ctx, p[0], p[1], (1.85 * c.F) / p[2], { col: f.col || '#35517a', pants: f.pants, run: f.run, arm: f.pit ? Math.sin(wind * Math.PI) : 0 });
  }
  // strike zone
  const a = zp(-1, 1), b = zp(1, -1);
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
  const B = bt.lineup[s.batter], swing = m.swingAt == null ? null : (now - m.swingAt) / BD_SWING_MS;
  BD_batter(ctx, c, bt, B, swing, BD_pants(s, s.batSide));
  // the pitch, with a short tail so its bend can be read
  if (s.pitch && s.ball.mode === 'pitch') {
    const p = s.pitch, u = Math.min(1.12, (BD_frac(s) - p.t0) / (p.t1 - p.t0)), w = R.pitchAt(p, u);
    const q = BD_pt(c, w.x, w.y, w.z), g = BD_pt(c, w.x, w.y, 0), r = Math.max(2, (0.068 * c.F) / q[2]);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(g[0], g[1], r * 1.1, r * 0.4, 0, 0, Math.PI * 2); ctx.fill();
    m.trail.push([q[0], q[1], r]);
    if (m.trail.length > 7) m.trail.shift();
    m.trail.forEach((t, i) => { ctx.fillStyle = 'rgba(255,255,255,' + (0.05 + 0.05 * i).toFixed(2) + ')'; ctx.beginPath(); ctx.arc(t[0], t[1], t[2] * 0.9, 0, Math.PI * 2); ctx.fill(); });
    BD_ball(ctx, q[0], q[1], r);
  } else m.trail.length = 0;
  if (!o.user) return;
  if (s.userBats && s.bat && (s.phase === 'pitch' || s.phase === 'flight')) {
    const p = zp(s.bat.x, s.bat.y), rx = 0.7 * Z.halfW * k4, ry = 0.7 * Z.halfH * k4;
    ctx.fillStyle = 'rgba(255,216,77,0.14)';
    ctx.strokeStyle = s.bat.swung ? 'rgba(255,255,255,0.5)' : '#ffd84d';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(p[0], p[1], rx, ry, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(p[0], p[1], rx * 0.35, ry * 0.35, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffd84d';
    ctx.beginPath(); ctx.arc(p[0], p[1], 2.5, 0, Math.PI * 2); ctx.fill();
  }
  if (s.userFields && s.phase === 'pitch' && sel && sel.stage !== 'windup') {
    const P = ft.pitchers[s.mound[s.fldSide]], kind = R.PITCHES[sel.type], hand = P.throws === 'L' ? -1 : 1, col = BD_PITCH_COL[sel.type] || '#ffffff';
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
  const hOf = d => BD_clamp((4 * c.F) / d, 16, 46);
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
    if (b.mode === 'hit') ground(pl.tx, pl.ty, 2.2, 'rgba(255,255,255,0.9)', 2, [4, 4]);
    const n = b.mode === 'held' ? b.holder : pl.sel;
    if (n >= 0) ground(s.fielders[n].x, s.fielders[n].y, 1.9, '#ffd84d', 3);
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
    const was = m.prev[n], moving = !!was && (was[0] !== f.x || was[1] !== f.y);
    m.prev[n] = [f.x, f.y];
    const pl2 = n ? ft.lineup[f.i] : ft.pitchers[s.mound[s.fldSide]];
    figs.push({ x: f.x, y: f.y, col: ft.color, pants: BD_pants(s, s.fldSide), run: moving ? (now / 380) % 1 : null, num: pl2 && pl2.number, label: o.user && s.userFields && pl && (b.mode === 'held' ? b.holder : pl.sel) === n && pl2 ? pl2.number : null });
  });
  for (const r of s.runners) if (!r.out && !r.scored) figs.push({ x: r.x, y: r.y, col: bt.color, pants: BD_pants(s, s.batSide), run: r.p !== r.target ? (r.p * 9) % 1 : null, num: bt.lineup[r.i].number, label: o.user && s.userBats && pl ? (r.from ? r.from + '루' : '타자') : null });
  figs.sort((a, z) => z.y - a.y);
  for (const f of figs) {
    const p = BD_pt(c, f.x, f.y, 0);
    BD_figure(ctx, p[0], p[1], hOf(p[2]), { col: f.col || '#35517a', pants: f.pants, run: f.run, num: f.num, label: f.label });
  }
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
  const pitch = o.view === 'pitch', c = pitch ? BD_pitchCam(W, H, o.top, o.bottom) : BD_fieldCam(W, H, o.top, o.bottom);
  if (pitch) m.pcam = c;
  const cv = BD_layer(m, o.view, [W, H, dpr, o.top, o.bottom].join(), W, H, dpr, g => BD_park(g, c, W, H));
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(cv, 0, 0);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (pitch) BD_drawPitch(ctx, c, s, m, o);
  else BD_drawField(ctx, c, s, m, o);
}

// Engine events that drive the animations.
function BD_event(m, e, s, now) {
  if (e.type === 'windup') m.swingAt = null;
  else if (e.type === 'swing') m.swingAt = now;
  else if (e.type === 'pitch') { m.live = s.pitch; m.mark = null; }
  else if ((e.type === 'ball' || e.type === 'strike' || e.type === 'foul') && m.live) m.mark = { px: m.live.px, py: m.live.py, strike: e.type !== 'ball', at: now };
}
