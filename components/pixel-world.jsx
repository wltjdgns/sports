// The magic-school world in pixel art, shared with the sibling games: every sprite is a small character matrix painted
// once into an offscreen canvas; frames only blit them at an integer scale. Colours come from CSS variables.

// ---- students, 14 x 18: front, back and side (facing left; right is the mirror) ----
const PW_FRONT = [
  '..............',
  '..............',
  '..............',
  '..............',
  '....oooooo....',
  '...ohhhhhho...',
  '..ohhhhhhhho..',
  '..ohhsssshho..',
  '..ohsessesho..',
  '..ohsessesho..',
  '..osbsmmsbso..',
  '...osssssso...',
  '..occcccccco..',
  '.orRRRccCCRRo.',
  '.orRRRccCCRRo.',
  '.osRRRccRRRso.',
  '.occcccccccco.',
  '..offo..offo..',
];
const PW_BACK = [
  '..............',
  '..............',
  '..............',
  '..............',
  '....oooooo....',
  '...ohhhhhho...',
  '..ohhhhhhhho..',
  '..ohhhhhhhho..',
  '..ohhhhhhhho..',
  '..ohhhhhhhho..',
  '..ohHhhhhHho..',
  '...ohhhhhho...',
  '..occcccccco..',
  '.orRCCRRRRRRo.',
  '.orRCCRRRRRRo.',
  '.osRRRRRRRRso.',
  '.occcccccccco.',
  '..offo..offo..',
];
const PW_SIDE = [
  '..............',
  '..............',
  '..............',
  '..............',
  '....oooooo....',
  '...ohhhhhho...',
  '..ohhhhhhhho..',
  '..ossshhhhho..',
  '..osesshhhho..',
  '..osesshhhho..',
  '..osbsshhhho..',
  '...ossshhho...',
  '...occcccco...',
  '...ocRRRRCo...',
  '...ocRRRRCo...',
  '...ocRsRRRo...',
  '...occcccco...',
  '...offoffo....',
];
const PW_FEET = { front: ['..offo...oo...', '...oo...offo..'], side: ['..offo.offo...', '....offffo....'] };
const PW_HOP = [
  's.occcccccco.s',
  'coRRRRccCCRRoc',
  '.orRRRccCCRRo.',
  '.oRRRRccRRRRo.',
  '.occcccccccco.',
  '...oo....oo...',
];
// What each colour wears, so colours differ by outline too. rows overlay the head from row y; back defaults to the
// mirrored front, side to the front; icon = overlay rows shown on the carriage plaque.
const PW_HOOD_TOP = ['......y.......', '.....yYy......', '......y.......', '......oo......', '....ooRRoo....', '...orRRRRRo...', '..orRRRRRRRo..'];
const PW_GEAR = [
  null,
  { y: 0, icon: [0, 6], rows: ['.........oo...', '........oRRo..', '.......oRRo...', '.....orRRo....', '....orRRRo....', '...occcccco...', '.oRRRRRRRRRRo.', '..oooooooooo..'] },
  { y: 2, icon: [0, 6], rows: ['....oooooo....', '...orRRRRRo...', '...occcccco...', '.oorRRRRRRRoo.', 'orRRRRRRRRRRRo', 'oRooooooooooRo', 'oo..........oo'] },
  {
    y: 0, icon: [0, 6],
    rows: PW_HOOD_TOP.concat(['.oRRccccccRRo.', '.oRc......cRo.', '.oRc......cRo.', '.oRc......cRo.', 'oRRo......oRRo']),
    back: PW_HOOD_TOP.concat(['.oRRRRRRRRRRo.', '.oRRRRRRRRRRo.', '.oRRRRRRRRRRo.', '.oRRRRRRRRRRo.', 'oRRccccccccRRo']),
    side: PW_HOOD_TOP.concat(['..occRRRRRRo..', '..oc...RRRRRo.', '..oc...RRRRRo.', '..oc...RRRRRo.', '...o..oRRRRRRo']),
  },
  { y: 0, icon: [0, 6], rows: ['.oo...........', 'oLco..........', 'oLco..........', '.oLcooooooo...', '..ocrRRRRRRo..', '.orRRRRRRRRRo.', '..occcccccco..'] },
  {
    y: 0, icon: [0, 5],
    rows: ['...oo....oo...', '...oOooooOo...', '...oWWOOWWo...', '...oWkOOkWo...', '...oOOyyOOo...', '...ooOOOOoo...', '..occcccccco..'],
    back: ['...oo....oo...', '...oOooooOo...', '...oOOOOOOo...', '...oOOOOOOo...', '...oOOOOOOo...', '...ooOOOOoo...', '..occcccccco..'],
  },
  {
    y: 5, icon: [0, 6],
    rows: ['...yy......oo.', '...y......occo', '...yy.....ohho', '...........oho', '...........oho', '...........oho', '............oo'],
    side: ['...........oo.', '..........occo', '..........ohho', '...........oho', '...........oho', '...........oho', '............oo'],
  },
];
// ---- effects ----
const PW_SPARKLE = [
  ['.........', '.........', '.........', '....y....', '...yWy...', '....y....', '.........', '.........', '.........'],
  ['....y....', '....y....', '....W....', '...yWy...', 'yyWWWWWyy', '...yWy...', '....W....', '....y....', '....y....'],
  ['W.......W', '.........', '..y...y..', '.........', '.........', '.........', '..y...y..', '.........', 'W.......W'],
];
const PW_SMOKE = [
  ['.........', '.........', '...ww....', '..wwww...', '..wwwww..', '...www...', '.........', '.........', '.........'],
  ['..ww.ww..', '.wwx.xww.', '.wx...xw.', '.........', '.........', '.wx...xw.', '.wwx.xww.', '..ww.ww..', '.........'],
  ['w.......w', '.........', '..w...w..', '.........', '.........', '.........', '..w...w..', '.........', 'w.......w'],
];
const PW_STAR = ['.y.', 'yWy', '.y.'];
const PW_DOT = ['...', '.W.', '...'];
const PW_LANTERN_FLY = ['..o..', '.ooo.', 'oyyyo', 'oyYyo', 'oYWYo', 'oyYyo', 'oyyyo', '.ooo.', '..y..'];
const PW_STAR_BIG = ['..y..', '.yWy.', 'yWWWy', '.yWy.', '..y..'];
const PW_BUSH = ['....oooooo....', '..ooGGgGGgoo..', '.oGgGGGGGggGo.', 'oGGGyGGGGgGGGo', 'oGgGGGGgGGGGgo', 'oGGGGgGGGGyGGo', '.oggGGGGGGggo.', '..oooooooooo..'];
const PW_SHADOW = ['..zzzzzz..', '.zzzzzzzz.', '..zzzzzz..'];
// ---- props ----
const PW_CAULDRON = [
  '................', '......b....b....', '...b.....b......', '..oooooooooooo..', '.oiBBbBBBBBbBIo.', '.oiiIIIIIIIIIIo.',
  '..oiIIIIIIIIIo..', '.oiIIIIIIIIIIIo.', '.oiIIIIIIIIIIIo.', '.oiIIIIIIIIIIIo.', '.oiIIIIIIIIIIIo.', '..oiIIIIIIIIIo..',
  '...oIIIIIIIIo...', '...oIo....oIo...', '...oo......oo...', '................',
];
const PW_BOOKS = [
  '................', '........y.......', '.......yWy......', '.......oWo......', '.......oWo......', '..ooooooooooooo.',
  '..o111111111PPo.', '.oooooooooooooo.', '.oPP2222222222o.', '.ooooooooooooooo', '..o3333333333PPo', '..o3y333333y3PPo',
  '..o3333333333PPo', '..oooooooooooooo', '................', '................',
];
const PW_LAMP = ['....o....', '...oIo...', '..ooooo..', '.oIIIIIo.', '.oyYYYyo.', '.oyYWYyo.', '.oyYYYyo.', '.ooooooo.']
  .concat(Array(15).fill('...oIo...'), ['..oIIIo..', '..ooooo..']);
const PW_BANNERS = [
  ['ooooooo', 'oGGGGGo', 'oBBBBBo', 'oBBGBBo', 'oBGGGBo', 'oBBGBBo', 'oBBBBBo', 'oBBBBBo', 'oBBBBBo', 'oBBoBBo', 'oBo.oBo', 'oo...oo'],
  ['ooooooo', 'oGGGGGo', 'oBBBBBo', 'oBBGGBo', 'oBGBBBo', 'oBGBBBo', 'oBBGGBo', 'oBBBBBo', 'oBBBBBo', 'oBBoBBo', 'oBo.oBo', 'oo...oo'],
];
const PW_WALL_LANTERN = ['..o..', '.ooo.', 'oyYyo', 'oYWYo', 'oyYyo', '.ooo.', '..o..'];
const PW_WINDOW = ['.ooo.', 'oyyyo', 'oyYyo', 'oyyyo', 'oyyyo', 'ooooo'];

// ---- colours and painting ----
let PW_cache = null;

function PW_canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function PW_rgb(ctx, str) {
  ctx.fillStyle = str;
  const v = ctx.fillStyle;
  if (v[0] === '#') return [1, 3, 5].map(k => parseInt(v.slice(k, k + 2), 16));
  return v.match(/[\d.]+/g).slice(0, 3).map(Number);
}
function PW_mix(ctx, a, b, t) {
  const x = PW_rgb(ctx, a), y = PW_rgb(ctx, b);
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(',')})`;
}

const PW_COLOR_NAMES = ['outline', 'white', 'sparkle', 'shadow', 'sky', 'sky-mid', 'sky-low', 'star', 'moon', 'stone', 'stone-dark',
  'stone-light', 'stone-deep', 'roof', 'banner', 'gold', 'gold-dark', 'lantern', 'glow', 'cobble', 'cobble-dark', 'cobble-light', 'walk',
  'walk-line', 'moss', 'rune', 'rune-dark', 'rune-glow', 'lawn', 'lawn-dark', 'lawn-light', 'fairway', 'fairway-light', 'flower', 'hedge',
  'hedge-dark', 'hedge-light', 'wood', 'wood-dark', 'wood-light', 'iron', 'iron-light', 'brew', 'brew-dark', 'book-1', 'book-2', 'book-3', 'page',
  'puff', 'puff-dark', 'skin', 'blush', 'mouth', 'hair', 'hair-light', 'robe', 'robe-light', 'shoe', 'owl', 'owl-light', 'keeper-robe',
  'keeper-robe-light', 'cat', 'cat-light', 'sand', 'sand-dark', 'water', 'water-dark', 'water-light', 'dirt', 'dirt-dark', 'chalk', 'net',
  'hoop-ball', 'hoop-ball-dark', 'hoop-ball-light', 'stitch', 'bat-wood', 'bat-dark'];

function PW_readColors() {
  const css = getComputedStyle(document.documentElement);
  const get = n => css.getPropertyValue('--' + n).trim();
  const c = {};
  for (const n of PW_COLOR_NAMES) c[n] = get(n);
  c.trims = [null];
  for (let i = 1; i <= 6; i++) c.trims.push(get('trim-' + i));
  return c;
}

function PW_paint(ctx, rows, pal, x0 = 0, y0 = 0) {
  for (let y = 0; y < rows.length; y++) {
    const r = rows[y];
    for (let x = 0; x < r.length; x++) {
      const col = pal[r[x]];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(x0 + x, y0 + y, 1, 1);
    }
  }
}
function PW_sprite(rows, pal) {
  const c = PW_canvas(rows[0].length, rows.length);
  PW_paint(c.getContext('2d'), rows, pal);
  return c;
}
function PW_flip(img) {
  const c = PW_canvas(img.width, img.height), x = c.getContext('2d');
  x.scale(-1, 1);
  x.drawImage(img, -img.width, 0);
  return c;
}
const PW_rect = (ctx, col, x, y, w, h) => { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); };
function PW_line(ctx, col, x0, y0, x1, y1) {
  ctx.fillStyle = col;
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= n; i++) ctx.fillRect(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), 1, 1);
}

// ---- students ----
function PW_overlay(base, rows, y0, flip) {
  const g = base.map(r => r.split(''));
  rows.forEach((r, y) => {
    const s = flip ? r.split('').reverse().join('') : r;
    for (let x = 0; x < s.length; x++) if (s[x] !== '.') g[y0 + y][x] = s[x];
  });
  return g.map(r => r.join(''));
}

function PW_walkSet(rows, feet, pal) {
  const stand = PW_sprite(rows, pal);
  return [PW_sprite(rows.slice(0, 17).concat([feet[0]]), pal), stand, PW_sprite(rows.slice(0, 17).concat([feet[1]]), pal), stand];
}

// Rotates a sprite matrix a quarter turn (cw: clockwise), so a student can lie down for a dive without blurring.
function PW_rot(rows, cw) {
  const h = rows.length, w = rows[0].length, out = [];
  for (let x = 0; x < w; x++) {
    let r = '';
    for (let y = 0; y < h; y++) r += cw ? rows[h - 1 - y][x] : rows[y][w - 1 - x];
    out.push(r);
  }
  return out;
}

// Student n (1..6: colour and gear). robe overrides the robe colours (the keeper wears a different one).
function PW_student(C, ctx, n, robe) {
  const trim = C.trims[n], gear = PW_GEAR[n];
  const dark = PW_mix(ctx, trim, C.outline, 0.3), light = PW_mix(ctx, trim, C.white, 0.45);
  const pal = {
    o: C.outline, e: C.outline, h: C.hair, H: C['hair-light'], s: C.skin, b: C.blush, m: C.mouth, R: robe ? robe[0] : C.robe, r: robe ? robe[1] : C['robe-light'],
    f: C.shoe, c: trim, C: dark, L: light, y: C.gold, Y: C.sparkle, O: C.owl, W: C['owl-light'], k: C.outline,
  };
  const front = PW_overlay(PW_FRONT, gear.rows, gear.y, false);
  const back = PW_overlay(PW_BACK, gear.back || gear.rows, gear.y, !gear.back);
  const side = PW_overlay(PW_SIDE, gear.side || gear.rows, gear.y, false);
  const hopRows = front.slice(0, 12).concat(PW_HOP);
  const left = PW_walkSet(side, PW_FEET.side, pal);
  return {
    idle: [PW_sprite(front, pal), PW_sprite(['.'.repeat(14)].concat(front.slice(0, 15), front.slice(16)), pal)],
    walk: { front: PW_walkSet(front, PW_FEET.front, pal), back: PW_walkSet(back, PW_FEET.front, pal), left, right: left.map(PW_flip) },
    back: PW_sprite(back, pal), side: left[1], sideRight: PW_flip(left[1]),
    hop: PW_sprite(hopRows, pal),
    dive: { left: PW_sprite(PW_rot(hopRows, false), pal), right: PW_sprite(PW_rot(hopRows, true), pal) },
    pal, dark, light,
  };
}

function PW_ellipse(w, h, ring, fill) {
  const rows = [];
  for (let y = 0; y < h; y++) {
    let r = '';
    for (let x = 0; x < w; x++) {
      const dx = (x + 0.5 - w / 2) / (w / 2), dy = (y + 0.5 - h / 2) / (h / 2), d = dx * dx + dy * dy;
      r += d > 1 ? '.' : d > 0.55 ? ring : fill;
    }
    rows.push(r);
  }
  return rows;
}

// ---- static ground ----
const PW_hash = (a, b) => (Math.imul(a + 1, 73856093) ^ Math.imul(b + 7, 19349663)) >>> 0;

function PW_lawn(ctx, C, x0, y0, w, h) {
  PW_rect(ctx, C.lawn, x0, y0, w, h);
  for (let y = y0; y < y0 + h - 2; y += 5) {
    for (let x = x0; x < x0 + w - 4; x += 6) {
      const v = PW_hash(x, y) % 9;
      if (v > 2) continue;
      const tx = x + (PW_hash(y, x) % 3);
      if (v === 2) { if (PW_hash(x + 3, y) % 3 === 0) PW_rect(ctx, C.flower, tx + 1, y + 1, 1, 1); continue; }
      PW_rect(ctx, C['lawn-dark'], tx, y + 1, 1, 2);
      PW_rect(ctx, C['lawn-dark'], tx + 2, y, 1, 3);
      PW_rect(ctx, v ? C['lawn-dark'] : C['lawn-light'], tx + 4, y + 1, 1, 2);
    }
  }
}

// Paved walkway with joints (platform and the side column).
function PW_walk(ctx, C, x0, y0, w, h) {
  PW_rect(ctx, C.walk, x0, y0, w, h);
  for (let y = y0; y < y0 + h; y += 8) {
    PW_rect(ctx, C['walk-line'], x0, y, w, 1);
    for (let x = x0 + ((y / 8) & 1) * 6; x < x0 + w; x += 12) PW_rect(ctx, C['walk-line'], x, y, 1, Math.min(8, y0 + h - y));
  }
}

function PW_cobbles(ctx, C, x0, y0, w, h) {
  PW_rect(ctx, C.cobble, x0, y0, w, h);
  for (let y = y0, r = 0; y < y0 + h; y += 4, r++) {
    for (let x = x0 - (r & 1) * 3; x < x0 + w; x += 6) {
      const L = Math.max(x, x0), R = Math.min(x + 6, x0 + w);
      if (R <= L) continue;
      PW_rect(ctx, C['cobble-dark'], L, y + 3, R - L, 1);
      if (x + 5 < x0 + w && x + 5 >= x0) PW_rect(ctx, C['cobble-dark'], x + 5, y, 1, 3);
      if (x + 1 >= x0 && x + 3 <= x0 + w) PW_rect(ctx, C['cobble-light'], x + 1, y, 2, 1);
    }
  }
}

function PW_glow(ctx, C, cx, cy, r) {
  ctx.fillStyle = C.glow;
  ctx.fillRect(cx - r, cy - r + 2, 2 * r + 1, 2 * r - 3);
  ctx.fillRect(cx - r + 2, cy - r, 2 * r - 3, 2 * r + 1);
}

// Dusk sky and the school wall (crenellations, lit windows, banners, wall lanterns, a gate) in the band 0..top.
function PW_facade(ctx, S, W, top, gateX, stars) {
  const C = S.C, F = S.furniture, wallH = Math.min(top, 30), wy = top - wallH;
  PW_rect(ctx, C.sky, 0, 0, W, wy);
  if (wy > 0) {
    PW_rect(ctx, C['sky-mid'], 0, Math.max(0, wy - 14), W, Math.min(14, wy));
    PW_rect(ctx, C['sky-low'], 0, Math.max(0, wy - 6), W, Math.min(6, wy));
    for (let x = 0; x < W; x += 2) {
      if (wy >= 15) PW_rect(ctx, C.sky, x + ((wy >> 1) & 1), wy - 15, 1, 1);
      if (wy >= 7) PW_rect(ctx, C['sky-mid'], x + 1, wy - 7, 1, 1);
    }
  }
  // stars (twinkled per frame) and a crescent moon
  for (let y = 1; y < wy - 9; y += 3) {
    for (let x = 2; x < W - 2; x += 7) {
      const v = PW_hash(x, y) % 23;
      if (v > 1) continue;
      const sx = x + (PW_hash(y, x) % 5);
      PW_rect(ctx, v ? C['sky-low'] : C.star, sx, y, 1, 1);
      if (!v) stars.push(sx, y);
    }
  }
  if (wy >= 16) {
    const mx = W - 26, my = 3;
    PW_rect(ctx, C.moon, mx + 1, my, 4, 7);
    PW_rect(ctx, C.moon, mx, my + 1, 6, 5);
    PW_rect(ctx, C.sky, mx + 3, my, 4, 5);
    PW_rect(ctx, C.sky, mx + 4, my + 5, 2, 1);
  }
  // the school's skyline behind the wall: a hall with lit windows between two towers
  if (wy >= 18) {
    const hw = Math.min(Math.round(W * 0.36), 84), hh = Math.min(wy - 12, 34), hx = Math.round(gateX - hw / 2);
    PW_rect(ctx, C['stone-deep'], hx, wy - hh, hw, hh);
    for (let r = 0; r < 8; r++) PW_rect(ctx, C.roof, hx - 2 + 8 - r, wy - hh - 8 + r, hw + 4 - 2 * (8 - r), 1);
    for (let y = wy - hh + 4; y < wy - 5; y += 10) for (let x = hx + 5; x < hx + hw - 5; x += 9) PW_rect(ctx, C.lantern, x, y, 2, 3);
    for (const tx of [hx - 13, hx + hw + 1]) {
      const th = Math.min(wy - 6, hh + 14), top = wy - th;
      PW_rect(ctx, C['stone-deep'], tx, top, 12, th);
      for (let r = 0; r < 12; r++) { const half = Math.round(r * 0.55); PW_rect(ctx, C.roof, tx + 5 - half, top - 12 + r, 2 + 2 * half, 1); }
      PW_rect(ctx, C.gold, tx + 5, top - 14, 2, 2);
      PW_rect(ctx, C.lantern, tx + 5, top + 5, 2, 3);
    }
  }
  // the wall
  PW_rect(ctx, C.stone, 0, wy, W, wallH);
  for (let y = wy + 4, r = 0; y < top; y += 5, r++) {
    PW_rect(ctx, C['stone-dark'], 0, y, W, 1);
    for (let x = (r & 1) * 5; x < W; x += 10) {
      PW_rect(ctx, C['stone-dark'], x, y - 4, 1, 4);
      PW_rect(ctx, C['stone-light'], x + 1, y - 4, 3, 1);
    }
  }
  for (let x = -2; x < W; x += 10) {
    PW_rect(ctx, C.outline, x, wy - 5, 7, 1);
    PW_rect(ctx, C.stone, x, wy - 4, 7, 4);
    PW_rect(ctx, C['stone-light'], x, wy - 4, 7, 1);
    PW_rect(ctx, C['stone-dark'], x + 6, wy - 4, 1, 4);
  }
  PW_rect(ctx, C['stone-light'], 0, wy, W, 1);
  PW_rect(ctx, C['stone-deep'], 0, top - 2, W, 2);
  if (wallH >= 20) {
    const gw = 22, gh = Math.min(wallH - 3, 22), gx = Math.round(gateX - gw / 2), gy = top - gh;
    PW_rect(ctx, C['stone-light'], gx - 2, gy - 2, gw + 4, gh + 2);
    PW_rect(ctx, C.outline, gx - 1, gy - 1, gw + 2, gh + 1);
    PW_rect(ctx, C['wood-dark'], gx, gy + 2, gw, gh - 2);
    PW_rect(ctx, C['wood-dark'], gx + 3, gy, gw - 6, 2);
    for (let x = gx + 2; x < gx + gw; x += 4) PW_rect(ctx, C.wood, x, gy + 3, 2, gh - 3);
    PW_rect(ctx, C.outline, gx + gw / 2, gy, 1, gh);
    for (const yy of [gy + 6, gy + gh - 5]) PW_rect(ctx, C.iron, gx, yy, gw, 1);
    PW_rect(ctx, C.gold, gx + gw / 2 - 2, gy + gh / 2, 1, 2);
    PW_rect(ctx, C.gold, gx + gw / 2 + 2, gy + gh / 2, 1, 2);
  }
  for (let x = 14, k = 0; x < W - 6; x += 26, k++) {
    if (wallH >= 20 && Math.abs(x + 3 - gateX) < 20) continue;
    if (k % 2 === 0 && wallH >= 16) ctx.drawImage(F.banners[(k >> 1) & 1], x, wy + 1);
    else if (k % 2 === 1 && wallH >= 12) {
      PW_glow(ctx, C, x + 2, wy + 6, 5);
      ctx.drawImage(F.wallLantern, x, wy + 3);
      if (wallH >= 24) ctx.drawImage(F.window, x, wy + 13);
    }
  }
}

function PW_lampAt(ctx, S, x, y) {
  PW_glow(ctx, S.C, x + 4, y + 5, 6);
  ctx.drawImage(S.furniture.lamp, x, y);
}

// ---- per-frame drawing ----
const PW_BURST = (() => {
  const n = 40, a = new Float32Array(n * 4);
  let s = 12345;
  const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296);
  for (let i = 0; i < n; i++) {
    const ang = rnd() * Math.PI * 2, sp = 50 + rnd() * 90;
    a[i * 4] = Math.cos(ang) * sp; a[i * 4 + 1] = Math.sin(ang) * sp - 30; a[i * 4 + 2] = Math.floor(rnd() * 8); a[i * 4 + 3] = rnd() < 0.5 ? 1 : 0;
  }
  return a;
})();

function PW_person(ctx, S, img, X, Y, lit) {
  if (lit) ctx.drawImage(S.ready, X - 6, Y + 3);
  else ctx.drawImage(S.shadow, X - 5, Y + 4);
  ctx.drawImage(img, X - 7, Y - 12);
}


// ---- sports day additions: mascots, balls, bunting ----
const PW_PLAYER = 2;
const PW_CAT = [
  ['.o...o.....', 'oKo.oKo....', 'oKKoKKo....', 'oKyKyKo....', 'oKKbKKo....', '.oKKKo.....', '.oKKKKo..o.', 'oKKKKKKooKo', 'oKKKKKKKKo.', 'oKkKKKkKo..', '.ooooooo...'],
  ['.o...o.....', 'oKo.oKo....', 'oKKoKKo....', 'oKyKyKo....', 'oKKbKKo..o.', '.oKKKo..oKo', '.oKKKKo.oKo', 'oKKKKKKooKo', 'oKKKKKKKKo.', 'oKkKKKkKo..', '.ooooooo...'],
];
const PW_OWL = [
  ['.oo....oo.', '.oOooooOo.', '.oWWOOWWo.', '.oWkOOkWo.', '.oOOyyOOo.', '.ooOOOOoo.', '..oOWWOo..', '..oOWWOo..', '...oyoyo..'],
  ['.oo....oo.', '.oOooooOo.', '.oOOOOOOo.', '.oWWOOWWo.', '.oOOyyOOo.', '.ooOOOOoo.', '..oOWWOo..', '..oOWWOo..', '...oyoyo..'],
];
const PW_HOOPBALL = ['..ooooo..', '.oBBdBBo.', 'oLdBdBdBo', 'oBBBdBBBo', 'odddddddo', 'oBBBdBBBo', 'oBdBdBdBo', '.oBBdBBo.', '..ooooo..'];
const PW_HOOPBALL_SQUASH = ['.ooooooo.', 'oLBBdBBBo', 'odddddddo', 'oBdBdBdBo', '.ooooooo.'];
const PW_FLAG = ['oPPPPo', 'oPPPo.', 'oPPo..', 'oPo...', 'oo....', 'o.....', 'o.....', 'o.....', 'o.....', 'o.....'];

// A round ball of diameter d: kind 'kick' (white with dark patches) or 'base' (white with red stitches); f turns the pattern.
function PW_ballRows(d, kind, f) {
  const rows = [], r = d / 2;
  for (let y = 0; y < d; y++) {
    let row = '';
    for (let x = 0; x < d; x++) {
      const dx = (x + 0.5 - r) / r, dy = (y + 0.5 - r) / r, q = dx * dx + dy * dy;
      if (q > 1) { row += '.'; continue; }
      if (q > (d <= 4 ? 0.9 : 0.62) && d > 2) { row += 'o'; continue; }
      let ch = dx + dy > 0.7 ? 'g' : 'w';
      if (kind === 'kick' && d >= 5) {
        const spots = [[0, 0]];
        for (let k = 0; k < 5; k++) { const a = f + (k * Math.PI * 2) / 5; spots.push([Math.cos(a) * 0.78, Math.sin(a) * 0.78]); }
        for (const [sx, sy] of spots) if ((dx - sx) ** 2 + (dy - sy) ** 2 < (d >= 9 ? 0.07 : 0.1)) ch = 'p';
      } else if (kind === 'base' && d >= 4) {
        const w = Math.cos(f) * 0.25;
        if (Math.abs(Math.abs(dx - w) - (0.55 - 0.3 * dy * dy)) < (d >= 8 ? 0.1 : 0.16)) ch = 'r';
      }
      row += ch;
    }
    rows.push(row);
  }
  return rows;
}

function PW_build() {
  const C = PW_readColors();
  const tmp = PW_canvas(1, 1).getContext('2d');
  const students = [null];
  for (let n = 1; n <= 6; n++) students.push(PW_student(C, tmp, n));
  const lit = { o: C.outline, y: C.lantern, Y: C.sparkle, W: C.white, I: C.iron };
  const star = c => PW_sprite(PW_STAR, { y: c, W: C.white });
  const ballPal = { o: C.outline, w: C.white, g: C.puff, p: C.robe, r: C.stitch };
  const balls = kind => {
    const out = [];
    for (let d = 2; d <= 18; d++) out[d] = [0, 1].map(f => PW_sprite(PW_ballRows(d, kind, f * 0.6), ballPal));
    return out;
  };
  const hoopPal = { o: C.outline, B: C['hoop-ball'], d: C['hoop-ball-dark'], L: C['hoop-ball-light'] };
  return {
    C, students, player: students[PW_PLAYER],
    keeper: PW_student(C, tmp, 4, [C['keeper-robe'], C['keeper-robe-light']]),
    cat: PW_CAT.map(r => PW_sprite(r, { o: C.outline, K: C.cat, k: C['cat-light'], y: C.lantern, b: C.blush })),
    owl: PW_OWL.map(r => PW_sprite(r, { o: C.outline, O: C.owl, W: C['owl-light'], k: C.outline, y: C.gold })),
    kickBall: balls('kick'), baseBall: balls('base'),
    hoopBall: PW_sprite(PW_HOOPBALL, hoopPal), hoopBallSquash: PW_sprite(PW_HOOPBALL_SQUASH, hoopPal),
    golfBall: PW_sprite(['.oo.', 'owwo', 'owgo', '.oo.'], ballPal),
    flags: [null].concat(C.trims.slice(1).map(t => PW_sprite(PW_FLAG, { o: C.outline, P: t }))),
    sparkle: PW_SPARKLE.map(r => PW_sprite(r, { y: C.gold, W: C.sparkle })),
    smoke: PW_SMOKE.map(r => PW_sprite(r, { w: C.puff, x: C['puff-dark'] })),
    splash: PW_SMOKE.map(r => PW_sprite(r, { w: C['water-light'], x: C.white })),
    dust: PW_SMOKE.map(r => PW_sprite(r, { w: C['dirt'], x: C['sand-dark'] })),
    marker: [star(C.gold), PW_sprite(PW_DOT, { W: C.sparkle })],
    stars: [C.gold, C.sparkle].concat(C.trims.slice(1)).map(star),
    bigStars: [C.gold, C.sparkle].concat(C.trims.slice(1)).map(c => PW_sprite(PW_STAR_BIG, { y: c, W: C.white })),
    bush: PW_sprite(PW_BUSH, { o: C.outline, G: C.hedge, g: C['hedge-dark'], y: C.lantern }),
    lanternFly: PW_sprite(PW_LANTERN_FLY, lit),
    shadow: PW_sprite(PW_SHADOW, { z: C.shadow }),
    furniture: {
      cauldron: PW_sprite(PW_CAULDRON, { o: C.outline, i: C['iron-light'], I: C.iron, B: C['brew-dark'], b: C.brew }),
      books: PW_sprite(PW_BOOKS, { o: C.outline, 1: C['book-1'], 2: C['book-2'], 3: C['book-3'], P: C.page, y: C.lantern, W: C.white }),
      lamp: PW_sprite(PW_LAMP, lit),
      banners: PW_BANNERS.map(r => PW_sprite(r, { o: C.outline, B: C.banner, G: C.moon })),
      wallLantern: PW_sprite(PW_WALL_LANTERN, lit),
      window: PW_sprite(PW_WINDOW, lit),
    },
  };
}
const PW_sprites = () => PW_cache || (PW_cache = PW_build());

// Pennant string from (x0, y0) to (x1, y0) sagging by `sag` px, pennants in the six student colours.
function PW_bunting(ctx, S, x0, y0, x1, sag, phase = 0) {
  const C = S.C, n = Math.max(1, Math.floor((x1 - x0) / 7));
  const yAt = x => y0 + Math.round(sag * (1 - ((2 * (x - x0)) / (x1 - x0) - 1) ** 2));
  for (let x = x0; x <= x1; x++) PW_rect(ctx, C.outline, x, yAt(x), 1, 1);
  for (let i = 0; i < n; i++) {
    const px = x0 + 3 + i * 7, py = yAt(px) + 1, col = C.trims[1 + ((i + phase) % 6)];
    PW_rect(ctx, C.outline, px - 2, py, 5, 1);
    for (let r = 1; r < 4; r++) PW_rect(ctx, col, px - 3 + r, py + r, 7 - 2 * r, 1);
    PW_rect(ctx, C.outline, px, py + 4, 1, 1);
  }
}

// A row of student spectators centred on (x, baseline y); cheering ones hop. k picks the mix of colours.
function PW_crowd(ctx, S, x0, y, w, tick, cheer, k = 0, gap = 12, calm = false) {
  const n = Math.max(1, Math.floor(w / gap));
  for (let i = 0; i < n; i++) {
    const v = 1 + (PW_hash(i, k) % 6), P = S.students[v], x = x0 + Math.round(((i + 0.5) * w) / n) - 7;
    const up = cheer && !calm && ((tick + i) & 1) === 0;
    ctx.drawImage(up ? P.hop : P.idle[calm ? 0 : ((tick >> 1) + i) & 1], x, y - 18 - (up ? 2 : 0));
  }
}

// Star burst and rising lanterns around (cx, cy), t seconds after it started.
function PW_burst(ctx, S, cx, cy, t, scale = 1) {
  for (let i = 0; i < PW_BURST.length; i += 4) {
    const px = cx + PW_BURST[i] * t * scale, py = cy + PW_BURST[i + 1] * t * scale + 40 * t * t;
    if (PW_BURST[i + 3]) ctx.drawImage((i & 4 ? S.bigStars : S.stars)[PW_BURST[i + 2]], Math.round(px) - 2, Math.round(py) - 2);
    else PW_rect(ctx, S.C.sparkle, Math.round(px), Math.round(py), 1, 1);
  }
}

// Integer scale for a world of w x h art px in Wd x Hd device px; the background canvas covers the whole area.
function PW_layout(w, h, Wd, Hd, bias = 0.5) {
  const k = Math.max(1, Math.floor(Math.min(Wd / w, Hd / h)));
  const bgW = Math.ceil(Wd / k), bgH = Math.ceil(Hd / k);
  return { k, bgW, bgH, ox: Math.floor((bgW - w) / 2), oy: Math.floor((bgH - h) * bias), w, h };
}

Object.assign(window, {
  PW_sprites, PW_canvas, PW_rect, PW_line, PW_mix, PW_hash, PW_lawn, PW_walk, PW_cobbles, PW_glow, PW_facade, PW_lampAt, PW_person, PW_bunting,
  PW_crowd, PW_burst, PW_layout, PW_ellipse, PW_sprite, PW_flip, PW_PLAYER,
});
