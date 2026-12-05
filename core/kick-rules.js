// Penalty kicks seen from behind the ball. Units: metres and seconds; x across the goal (0 = centre), y up, z toward
// the goal line at z = 11. A round is 10 kicks. The swipe (art px) sets direction, height and power; its bend curls
// the ball, which fools the keeper. The keeper's read, reaction and dive speed grow with the scoring streak.
(function (root) {
  'use strict';
  const Kit = typeof module !== 'undefined' && module.exports ? require('./sport-kit.js') : root.SportKit;
  const KICKS = 10, DIST = 11, HALF = 3.66, BAR = 2.44, BALL_R = 0.11, EDGE = BALL_R + 0.06;
  const AFTER_TICKS = 150, END_TICKS = 200, G = 9.8;
  const REACH_X = 0.66, REACH_Y = 0.78;

  function create(seed) {
    return {
      tick: 0, seed: seed >>> 0, kick: 0, kicks: [], score: 0, streak: 0, best: 0, phase: 'aim', phaseAt: 0,
      helped: false, helpUsed: false, snap: null, events: [], evId: 0,
      ball: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0 }, shot: null,
      keeper: { x: 0, y: 0.9, tx: 0, ty: 0.9, pose: 'ready', dir: 0 },
    };
  }

  function emit(s, type, extra) {
    s.events.push({ id: ++s.evId, type, tick: s.tick, ...extra });
    if (s.events.length > 16) s.events.shift();
  }

  // Swipe (end minus start, art px; dy < 0 is up) and bend (signed bulge of the path, + to the right) to a shot.
  function shotFrom(dx, dy, bend) {
    const up = -dy;
    if (!(up >= 10) || !Number.isFinite(dx) || !Number.isFinite(bend)) return null;
    const power = Kit.clamp((Math.hypot(dx, dy) - 20) / 70, 0, 1);
    return {
      x: Kit.clamp(dx / up, -2, 2) * 6.2,
      y: 0.15 + power * 2.75,
      curve: Kit.clamp(bend / 18, -1, 1),
      power,
      ticks: Math.round((0.95 - 0.45 * power) * Kit.HZ),
    };
  }

  // Where the ball is at fraction u of its flight: straight to the target, bulging sideways with the curl.
  function flightAt(sh, u) {
    return { x: sh.x * u + sh.curve * 1.3 * Math.sin(Math.PI * u), y: sh.y * u * (2 - u) + BALL_R, z: DIST * u };
  }

  function keeperPlan(s, sh) {
    const r = Kit.rngFor(s.seed, s.kick + (s.helpUsed ? 100 : 0)), lv = Math.min(s.streak, 8);
    const spread = Math.max(0.25, 1.7 - 0.17 * lv), fool = 1.2 * (1 - Math.min(1, lv * 0.1));
    let tx = sh.x + sh.curve * fool + (r() * 2 - 1) * spread;
    if (r() < Math.max(0.05, 0.33 - 0.035 * lv)) tx = -tx;
    return {
      tx: Kit.clamp(tx, -HALF + 0.3, HALF - 0.3), ty: Kit.clamp(sh.y + (r() * 2 - 1) * spread * 0.5, 0.6, 1.9),
      delay: Math.round(Math.max(0.12, 0.3 - 0.025 * lv) * Kit.HZ), speed: 4.2 + 0.25 * lv,
    };
  }

  function input(s, inp) {
    if (inp.type === 'kick') {
      if (s.phase !== 'aim') return false;
      const sh = shotFrom(inp.dx, inp.dy, inp.bend || 0);
      if (!sh) return false;
      s.snap = { score: s.score, streak: s.streak };
      s.shot = { ...sh, at: s.tick, plan: keeperPlan(s, sh) };
      s.phase = 'fly';
      s.phaseAt = s.tick;
      emit(s, 'kick', { power: sh.power });
      return true;
    }
    if (inp.type === 'help') {
      if (!canHelp(s)) return false;
      s.kicks.pop();
      s.kick--;
      Object.assign(s, { score: s.snap.score, streak: s.snap.streak, helped: true, helpUsed: true });
      resetKick(s);
      emit(s, 'retake');
      return true;
    }
    return false;
  }
  const canHelp = s => (s.phase === 'after' || s.phase === 'end') && !s.helpUsed && s.kicks.length > 0 && !s.kicks[s.kicks.length - 1].goal;

  function resetKick(s) {
    s.phase = 'aim';
    s.phaseAt = s.tick;
    s.shot = null;
    s.ball = { x: 0, y: BALL_R, z: 0, vx: 0, vy: 0, vz: 0, spin: 0 };
    s.keeper = { x: 0, y: 0.9, tx: 0, ty: 0.9, pose: 'ready', dir: 0 };
  }

  // Outcome at the goal line from the ball and the keeper's hands.
  function judge(s, b) {
    const k = s.keeper, ax = Math.abs(b.x);
    if (Math.abs(ax - HALF) <= EDGE && b.y < BAR + EDGE) return { goal: ax < HALF, kind: 'post' };
    if (Math.abs(b.y - BAR) <= EDGE && ax < HALF + EDGE) return { goal: b.y < BAR, kind: 'bar' };
    if (ax > HALF) return { goal: false, kind: 'wide' };
    if (b.y > BAR) return { goal: false, kind: 'high' };
    if (Math.abs(b.x - k.x) <= REACH_X && Math.abs(b.y - k.y) <= REACH_Y) return { goal: false, kind: 'save' };
    return { goal: true, kind: 'in' };
  }

  function settle(s) {
    const sh = s.shot, b = s.ball;
    const end = flightAt(sh, 1);
    const res = judge(s, end);
    const corner = res.goal && (Math.abs(end.x) >= 2.6 || end.y >= 1.9);
    s.streak = res.goal ? s.streak + 1 : 0;
    const points = res.goal ? 100 + (corner ? 50 : 0) + (s.streak >= 2 ? 20 * (s.streak - 1) : 0) : 0;
    s.score += points;
    s.best = Math.max(s.best, s.streak);
    s.kicks.push({ goal: res.goal, kind: res.kind, corner, x: end.x, y: end.y, points, streak: s.streak });
    s.kick++;
    // what the ball does next (picture only, still deterministic)
    const vz = DIST / (sh.ticks / Kit.HZ);
    Object.assign(b, end, { vx: (end.x - flightAt(sh, 0.98).x) * 50, vy: 0, vz });
    if (res.kind === 'save') Object.assign(b, { vz: -3.5, vx: (b.x - s.keeper.x) * 4 + (b.x >= 0 ? 1.5 : -1.5), vy: 2.5 });
    else if (res.kind === 'post') Object.assign(b, { vx: (res.goal ? -1 : 1) * Math.sign(b.x) * 3, vz: res.goal ? 2 : -2, vy: 1 });
    else if (res.kind === 'bar') Object.assign(b, { vy: res.goal ? -3 : 3, vz: res.goal ? 2 : -1.5 });
    s.phase = 'after';
    s.phaseAt = s.tick;
    emit(s, res.goal ? 'goal' : 'miss', { kind: res.kind, corner, points, streak: s.streak });
  }

  function step(s) {
    const k = s.keeper;
    if (s.phase === 'fly') {
      const sh = s.shot, t = s.tick - sh.at + 1, p = sh.plan;
      if (t > p.delay) {
        if (k.pose === 'ready') { k.pose = Math.abs(p.ty - 0.9) > Math.abs(p.tx) * 0.6 ? 'jump' : 'dive'; k.dir = Math.sign(p.tx) || 1; k.tx = p.tx; k.ty = p.ty; }
        const dx = k.tx - k.x, dy = k.ty - k.y, d = Math.hypot(dx, dy), m = p.speed * Kit.DT;
        if (d > m) { k.x += (dx / d) * m; k.y += (dy / d) * m; } else { k.x = k.tx; k.y = k.ty; }
      }
      Object.assign(s.ball, flightAt(sh, Math.min(1, t / sh.ticks)));
      s.ball.spin += sh.power * 0.6 + 0.1;
      if (t >= sh.ticks) settle(s);
    } else if (s.phase === 'after' || s.phase === 'end') {
      const b = s.ball;
      b.vy -= G * Kit.DT;
      b.x += b.vx * Kit.DT; b.y += b.vy * Kit.DT; b.z += b.vz * Kit.DT;
      if (b.y < BALL_R) { b.y = BALL_R; b.vy = Math.abs(b.vy) * 0.45; b.vx *= 0.8; b.vz *= 0.8; }
      const last = s.kicks[s.kicks.length - 1];
      if (last && last.goal && b.z > DIST + 0.9) { b.z = DIST + 0.9; b.vz = 0; b.vx *= 0.5; }
      if (k.pose !== 'ready') k.y = Math.max(0.35, k.y - 1.2 * Kit.DT);
      const wait = s.phase === 'end' ? END_TICKS : AFTER_TICKS;
      if (s.tick - s.phaseAt >= wait) {
        if (s.phase === 'end') s.phase = 'done';
        else if (s.kick >= KICKS) { s.phase = 'end'; s.phaseAt = s.tick; }
        else resetKick(s);
      }
    }
    s.tick++;
  }

  const done = s => s.phase === 'done';
  const goals = s => s.kicks.filter(k => k.goal).length;
  const report = s => ({ sport: 'kick', score: s.score, goals: goals(s), kicks: s.kicks.length, best: s.best, helped: s.helped });

  const api = { KICKS, DIST, HALF, BAR, BALL_R, AFTER_TICKS, END_TICKS, REACH_X, REACH_Y, create, input, step, done, report, canHelp, shotFrom, flightAt, judge, goals };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.KickRules = api;
})(typeof window !== 'undefined' ? window : globalThis);
