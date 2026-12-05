// Mini golf, top-down on a tile map (8 art px per tile). Units: art pixels and seconds.
// '#' hedge and ' ' off-course are solid, 's' sand slows, 'w' water resets the ball (+1 stroke), '<>^v' slopes bend
// the path, 'B' start, 'H' cup. Gates are bars that slide while a ball rolls (their clock only runs during motion),
// so a putt's outcome depends on nothing but the putt.
(function (root) {
  'use strict';
  const Kit = typeof module !== 'undefined' && module.exports ? require('./sport-kit.js') : root.SportKit;
  const TILE = 8, R = 2, VMAX = 220, SUB = 2, MAX_STROKES = 8, HOLED_TICKS = 110, MAX_ROLL_TICKS = 40 * Kit.HZ;
  const FRICTION = { grass: [38, 0.9], sand: [230, 4] };
  const SLOPE = 28, BOUNCE = 0.72, CUP_R = 3.2, CUP_MAX_SPEED = 130, STOP_SPEED = 2.5;
  const ANGLES = 720, P_MIN = 5, MAX_DRAG = 48;
  const DIRS = { '>': [1, 0], '<': [-1, 0], '^': [0, -1], 'v': [0, 1] };

  const tileAt = (hole, x, y) => {
    const c = Math.floor(x / TILE), r = Math.floor(y / TILE);
    if (r < 0 || r >= hole.map.length || c < 0 || c >= hole.map[0].length) return ' ';
    return hole.map[r][c];
  };
  const solid = ch => ch === '#' || ch === ' ';
  const find = (hole, ch) => {
    for (let r = 0; r < hole.map.length; r++) {
      const c = hole.map[r].indexOf(ch);
      if (c >= 0) return [c * TILE + TILE / 2, r * TILE + TILE / 2];
    }
    throw new Error('missing ' + ch);
  };
  const tri = u => { const f = u - Math.floor(u); return f < 0.5 ? f * 2 : 2 - f * 2; };
  function gateRect(g, t) {
    const u = tri(t / g.period + (g.phase || 0));
    return [g.x + g.dx * u, g.y + g.dy * u, g.w, g.h];
  }
  const overlaps = (x, y, r) => x - R < r[0] + r[2] && x + R > r[0] && y - R < r[1] + r[3] && y + R > r[1];

  function hitsWall(hole, x, y) {
    return solid(tileAt(hole, x - R, y - R)) || solid(tileAt(hole, x + R - 1e-6, y - R)) ||
      solid(tileAt(hole, x - R, y + R - 1e-6)) || solid(tileAt(hole, x + R - 1e-6, y + R - 1e-6));
  }
  function hitsGate(s, x, y) {
    const gates = s.hole.gates || [];
    for (let i = 0; i < gates.length; i++) if (!s.ghost[i] && overlaps(x, y, gateRect(gates[i], s.gateT))) return true;
    return false;
  }

  function startHole(s, index) {
    const hole = s.holes[index];
    const [x, y] = find(hole, 'B');
    const [cx, cy] = find(hole, 'H');
    Object.assign(s, {
      holeIndex: index, hole, x, y, vx: 0, vy: 0, cx, cy, strokes: 0, phase: 'aim', phaseAt: s.tick,
      gateT: 0, ghost: (hole.gates || []).map(() => false), from: null, rollTicks: 0,
    });
  }

  function create(holes, opts = {}) {
    const s = { tick: 0, holes, cards: [], helped: false, helpUsed: false, events: [], evId: 0, par: holes.reduce((a, h) => a + h.par, 0) };
    startHole(s, opts.start || 0);
    return s;
  }

  function emit(s, type, extra) {
    s.events.push({ id: ++s.evId, type, tick: s.tick, x: s.x, y: s.y, ...extra });
    if (s.events.length > 24) s.events.shift();
  }

  function input(s, inp) {
    if (inp.type === 'shot') {
      if (s.phase !== 'aim' || !Number.isInteger(inp.a) || !Number.isInteger(inp.p) || inp.p < P_MIN || inp.p > 100) return false;
      const p = inp.p / 100, v = p * VMAX, ang = (inp.a % ANGLES) * Math.PI * 2 / ANGLES;
      s.from = { x: s.x, y: s.y, strokes: s.strokes, gateT: s.gateT, ghost: s.ghost.slice() };
      s.vx = Math.cos(ang) * v;
      s.vy = Math.sin(ang) * v;
      s.strokes++;
      s.phase = 'roll';
      s.phaseAt = s.tick;
      s.rollTicks = 0;
      emit(s, 'putt', { power: p });
      return true;
    }
    if (inp.type === 'help') {
      if (!canHelp(s)) return false;
      const f = s.from;
      Object.assign(s, { x: f.x, y: f.y, strokes: f.strokes, gateT: f.gateT, ghost: f.ghost, vx: 0, vy: 0, from: null, helpUsed: true, helped: true });
      emit(s, 'undo');
      return true;
    }
    return false;
  }
  const canHelp = s => s.phase === 'aim' && !s.helpUsed && !!s.from;

  function endStroke(s) {
    s.vx = 0; s.vy = 0;
    if (s.strokes >= MAX_STROKES) return finishHole(s, false);
    s.phase = 'aim';
    s.phaseAt = s.tick;
  }
  function finishHole(s, holed) {
    s.cards.push(Math.min(s.strokes, MAX_STROKES));
    s.phase = 'holed';
    s.phaseAt = s.tick;
    s.from = null;
    emit(s, holed ? 'holed' : 'pickup', { strokes: s.strokes, par: s.hole.par });
  }

  function moveAxis(s, dx, dy) {
    const nx = s.x + dx, ny = s.y + dy;
    if (hitsWall(s.hole, nx, ny) || hitsGate(s, nx, ny)) {
      if (dx) s.vx = -s.vx * BOUNCE; else s.vy = -s.vy * BOUNCE;
      const sp = Math.abs(dx ? s.vx : s.vy);
      if (sp > 25) emit(s, 'bounce', { speed: sp });
      return;
    }
    s.x = nx; s.y = ny;
  }

  function roll(s) {
    const h = Kit.DT / SUB, gates = s.hole.gates || [];
    for (let k = 0; k < SUB; k++) {
      s.gateT += h;
      // a gate that slid onto the ball lets it pass until they separate (the ball itself never moves into a solid gate)
      for (let i = 0; i < gates.length; i++) s.ghost[i] = overlaps(s.x, s.y, gateRect(gates[i], s.gateT));
      const ch = tileAt(s.hole, s.x, s.y);
      const dir = DIRS[ch];
      if (dir) { s.vx += dir[0] * SLOPE * h; s.vy += dir[1] * SLOPE * h; }
      const sp = Math.hypot(s.vx, s.vy);
      if (sp > 0) {
        const [a, b] = ch === 's' ? FRICTION.sand : FRICTION.grass;
        const k2 = Math.max(0, sp - (a + b * sp) * h) / sp;
        s.vx *= k2; s.vy *= k2;
      }
      moveAxis(s, s.vx * h, 0);
      moveAxis(s, 0, s.vy * h);
      const speed = Math.hypot(s.vx, s.vy);
      if (Math.hypot(s.x - s.cx, s.y - s.cy) < CUP_R && speed < CUP_MAX_SPEED) {
        s.x = s.cx; s.y = s.cy;
        s.vx = 0; s.vy = 0;
        return finishHole(s, true);
      }
      if (tileAt(s.hole, s.x, s.y) === 'w') {
        emit(s, 'splash');
        const f = s.from;
        Object.assign(s, { x: f.x, y: f.y, vx: 0, vy: 0, strokes: s.strokes + 1 });
        return endStroke(s);
      }
      if (speed < STOP_SPEED) return endStroke(s);
    }
    if (++s.rollTicks >= MAX_ROLL_TICKS) endStroke(s);
  }

  function step(s) {
    if (s.phase === 'roll') roll(s);
    else if (s.phase === 'holed' && s.tick - s.phaseAt >= HOLED_TICKS) {
      if (s.holeIndex + 1 < s.holes.length) startHole(s, s.holeIndex + 1);
      else { s.phase = 'done'; s.phaseAt = s.tick; }
    }
    s.tick++;
  }

  // Pull-back drag (art px, ball minus finger) to a putt on the 0.5 degree / 1 percent grid; null if too short to mean a putt.
  function shotFromDrag(dx, dy) {
    const len = Math.hypot(dx, dy), p = Math.min(100, Math.round((len / MAX_DRAG) * 100));
    if (p < P_MIN) return null;
    const a = ((Math.round((Math.atan2(dy, dx) * ANGLES) / (Math.PI * 2)) % ANGLES) + ANGLES) % ANGLES;
    return { type: 'shot', a, p };
  }

  const done = s => s.phase === 'done';
  const total = s => s.cards.reduce((a, b) => a + b, 0);
  const report = s => ({ sport: 'golf', score: total(s), par: s.par, cards: s.cards.slice(), helped: s.helped });

  // Plays one putt to rest (or to the cup) from the current state; used by tests and the solution finder.
  function simulate(s, shot) {
    if (!input(s, { type: 'shot', ...shot })) return s;
    while (s.phase === 'roll') step(s);
    return s;
  }

  const api = { ANGLES, P_MIN, MAX_DRAG, shotFromDrag, TILE, R, VMAX, MAX_STROKES, HOLED_TICKS, CUP_R, tileAt, solid, find, gateRect, hitsWall, create, input, step, done, total, report, canHelp, simulate, startHole };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GolfPhysics = api;
})(typeof window !== 'undefined' ? window : globalThis);
