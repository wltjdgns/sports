// Basketball shots, side view. Units: art pixels (y down) and seconds. Pull back and release: the ball leaves the
// student's hands with velocity opposite to the pull. Rim ends and the backboard bounce; the hoop's bracket slides to a
// new height and distance every few baskets (only between shots, so a shot depends on nothing but the pull).
(function (root) {
  'use strict';
  const Kit = typeof module !== 'undefined' && module.exports ? require('./sport-kit.js') : root.SportKit;
  const W = 120, GROUND = 160, TOWER = 112, R = 4, GRAV = 300, SUB = 4;
  const HAND = [26, 124], PULL = 4, MAX_PULL = 64, MIN_PULL = 6;
  const RIM_HALF = 9, RIM_R = 1, BOARD = [11, -24, 2, 28];
  const ROUND_TICKS = 60 * Kit.HZ, BONUS_TICKS = 10 * Kit.HZ, SLIDE_TICKS = 60, READY_GAP = 18, MAX_AGE = 3.5 * Kit.HZ;
  const START = [92, 84], MOVE_EVERY = 3;

  function create(seed) {
    return {
      tick: 0, seed: seed >>> 0, limit: ROUND_TICKS, score: 0, makes: 0, shots: 0, swishes: 0, streak: 0, bestStreak: 0,
      hoop: { x: START[0], y: START[1], fx: START[0], fy: START[1], at: -SLIDE_TICKS, level: 0 },
      ball: null, spent: [], readyAt: 0, phase: 'play', helped: false, helpUsed: false, events: [], evId: 0,
    };
  }
  function emit(s, type, extra) {
    s.events.push({ id: ++s.evId, type, tick: s.tick, ...extra });
    if (s.events.length > 16) s.events.shift();
  }

  const sliding = s => s.tick - s.hoop.at < SLIDE_TICKS;
  const ready = s => s.phase === 'play' && !s.ball && s.tick >= s.readyAt && !sliding(s) && s.tick < s.limit;
  const timeLeft = s => Math.max(0, s.limit - s.tick);
  function hoopAt(s) {
    const h = s.hoop, u = Kit.clamp((s.tick - h.at) / SLIDE_TICKS, 0, 1), e = u * u * (3 - 2 * u);
    return [h.fx + (h.x - h.fx) * e, h.fy + (h.y - h.fy) * e];
  }

  // Pull (finger minus press point, art px) to launch velocity; null if too short.
  function velocityFrom(dx, dy) {
    const len = Math.hypot(dx, dy);
    if (!(len >= MIN_PULL)) return null;
    const k = Math.min(len, MAX_PULL) / len;
    return [-dx * k * PULL, -dy * k * PULL];
  }

  function input(s, inp) {
    if (inp.type === 'shot') {
      if (!ready(s)) return false;
      const v = velocityFrom(inp.dx, inp.dy);
      if (!v) return false;
      s.ball = { x: HAND[0], y: HAND[1], vx: v[0], vy: v[1], rim: 0, board: false, age: 0, spin: 0 };
      s.shots++;
      emit(s, 'shoot');
      return true;
    }
    if (inp.type === 'help') {
      if (!canHelp(s)) return false;
      s.limit += BONUS_TICKS;
      s.helped = true;
      s.helpUsed = true;
      emit(s, 'time');
      return true;
    }
    return false;
  }
  const canHelp = s => s.phase === 'play' && !s.helpUsed;

  function collidePoint(b, px, py, e) {
    const dx = b.x - px, dy = b.y - py, d = Math.hypot(dx, dy), min = R + RIM_R;
    if (d >= min || d === 0) return false;
    const nx = dx / d, ny = dy / d, vn = b.vx * nx + b.vy * ny;
    b.x = px + nx * min; b.y = py + ny * min;
    if (vn < 0) {
      const tx = -ny, ty = nx, vt = (b.vx * tx + b.vy * ty) * 0.9;
      b.vx = tx * vt - nx * vn * e; b.vy = ty * vt - ny * vn * e;
    }
    return true;
  }
  function collideRect(b, x, y, w, h, e) {
    const cx = Kit.clamp(b.x, x, x + w), cy = Kit.clamp(b.y, y, y + h);
    const dx = b.x - cx, dy = b.y - cy, d = Math.hypot(dx, dy);
    if (d >= R) return false;
    let nx, ny;
    if (d > 0) { nx = dx / d; ny = dy / d; } else { nx = b.x < x + w / 2 ? -1 : 1; ny = 0; }
    b.x = cx + nx * R; b.y = cy + ny * R;
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) { b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny; }
    return true;
  }

  // One sub-step of a ball; `live` balls bounce on the hoop, spent ones only on the ground and the tower.
  function move(s, b, h, live, hx, hy) {
    b.vy += GRAV * h;
    b.x += b.vx * h; b.y += b.vy * h;
    b.spin += b.vx * h * 0.25;
    let hit = null;
    if (live) {
      if (collidePoint(b, hx - RIM_HALF, hy, 0.55) || collidePoint(b, hx + RIM_HALF, hy, 0.55)) hit = 'rim';
      if (collideRect(b, hx + BOARD[0], hy + BOARD[1], BOARD[2], BOARD[3], 0.6)) hit = 'board';
    }
    if (b.x + R > TOWER) { b.x = TOWER - R; b.vx = -Math.abs(b.vx) * 0.5; }
    if (b.y + R > GROUND) { b.y = GROUND - R; b.vy = -Math.abs(b.vy) * 0.5; b.vx *= 0.8; if (Math.abs(b.vy) < 20) b.vy = 0; hit = hit || 'ground'; }
    return hit;
  }

  function resolve(s, made) {
    const b = s.ball;
    if (made) {
      const swish = b.rim === 0 && !b.board;
      s.streak++;
      s.makes++;
      if (swish) s.swishes++;
      const mult = Math.min(3, 1 + Math.floor(s.streak / 4));
      const points = (2 + (swish ? 1 : 0)) * mult;
      s.score += points;
      s.bestStreak = Math.max(s.bestStreak, s.streak);
      emit(s, 'score', { points, swish, mult, streak: s.streak, x: b.x, y: b.y });
      if (s.makes % MOVE_EVERY === 0) {
        const r = Kit.rngFor(s.seed, s.makes), lv = s.makes / MOVE_EVERY;
        const [fx, fy] = hoopAt(s);
        const span = Math.min(1, 0.35 + lv * 0.16);
        s.hoop = { fx, fy, x: Math.round(92 - span * 14 + r() * span * 22), y: Math.round(84 - span * 22 + r() * span * 40), at: s.tick + 30, level: lv };
        emit(s, 'move');
      }
    } else {
      s.streak = 0;
      emit(s, 'miss', { x: b.x, y: b.y, near: b.rim > 0 });
    }
    b.done = true;
    s.spent.push(b);
    if (s.spent.length > 3) s.spent.shift();
    s.ball = null;
    s.readyAt = s.tick + READY_GAP;
  }

  function step(s) {
    if (s.phase === 'done') return;
    const h = Kit.DT / SUB, [hx, hy] = hoopAt(s);
    const b = s.ball;
    if (b) {
      let made = false, missed = false;
      for (let k = 0; k < SUB && !made && !missed; k++) {
        const py = b.y;
        const hit = move(s, b, h, true, hx, hy);
        if (hit === 'rim') { if (b.rim++ % 4 === 0) emit(s, 'rim', { x: b.x, y: b.y }); }
        else if (hit === 'board') { if (!b.board) emit(s, 'board', { x: b.x, y: b.y }); b.board = true; }
        if (py < hy && b.y >= hy && b.vy > 0 && b.x > hx - RIM_HALF + RIM_R && b.x < hx + RIM_HALF - RIM_R) made = true;
        else if (hit === 'ground' || (b.y > hy + 26 && b.vy > 0) || b.x < -12) missed = true;
      }
      if (!made && !missed && ++b.age >= MAX_AGE) missed = true;
      if (made || missed) resolve(s, made);
    }
    for (let i = 0; i < s.spent.length; i++) {
      const o = s.spent[i];
      for (let k = 0; k < SUB; k++) move(s, o, h, false, hx, hy);
      o.age++;
    }
    while (s.spent.length && s.spent[0].age > MAX_AGE + 2 * Kit.HZ) s.spent.shift();
    s.tick++;
    if (s.tick >= s.limit && !s.ball) { s.phase = 'done'; emit(s, 'buzzer'); }
  }

  // The first stretch of the flight, for the dotted aim guide.
  function preview(dx, dy, seconds = 0.22, n = 6) {
    const v = velocityFrom(dx, dy);
    if (!v) return [];
    const out = [];
    for (let i = 1; i <= n; i++) {
      const t = (seconds * i) / n;
      out.push([HAND[0] + v[0] * t, HAND[1] + v[1] * t + 0.5 * GRAV * t * t]);
    }
    return out;
  }

  const done = s => s.phase === 'done';
  const report = s => ({ sport: 'hoop', score: s.score, makes: s.makes, shots: s.shots, swishes: s.swishes, best: s.bestStreak, helped: s.helped });

  const api = { W, GROUND, TOWER, R, GRAV, HAND, PULL, MAX_PULL, MIN_PULL, RIM_HALF, BOARD, ROUND_TICKS, BONUS_TICKS, SLIDE_TICKS, MOVE_EVERY, create, input, step, done, report, canHelp, ready, sliding, timeLeft, hoopAt, velocityFrom, preview };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HoopPhysics = api;
})(typeof window !== 'undefined' ? window : globalThis);
