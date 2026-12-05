// Batting from behind the batter. A round is 20 pitches (fast, slow, curve) with a visible tell during the windup.
// One swing per pitch; the swing tick against the ball's arrival tick decides contact and direction (early pulls to
// the left). Outcomes: whiff, foul, single, double, home run with a distance in metres.
(function (root) {
  'use strict';
  const Kit = typeof module !== 'undefined' && module.exports ? require('./sport-kit.js') : root.SportKit;
  const PITCHES = 20, BONUS = 3, GAP_TICKS = 70, HIT_TICKS = 150, LOOK_MS = 110;
  const TYPES = {
    fast: { name: '직구', flight: 0.5, scale: 1 },
    slow: { name: '느린 공', flight: 0.9, scale: 1 },
    curve: { name: '커브', flight: 0.7, scale: 0.85 },
  };
  // |timing error| upper bounds in ms (scaled per pitch type); beyond foul is a whiff
  const WINDOW = { homer: 18, double: 38, single: 65, foul: 100 };
  const POINTS = { single: 10, double: 20, homer: 40 };

  function create(seed) {
    const s = { tick: 0, seed: seed >>> 0, total: PITCHES, n: 0, score: 0, streak: 0, bestStreak: 0, results: [], phase: 'gap', phaseAt: 0, pitch: null, helped: false, helpUsed: false, events: [], evId: 0 };
    return s;
  }
  function emit(s, type, extra) {
    s.events.push({ id: ++s.evId, type, tick: s.tick, ...extra });
    if (s.events.length > 16) s.events.shift();
  }

  // Pitch n of the round: type, windup length and the curve's direction, all from the seed.
  function plan(seed, n) {
    const r = Kit.rngFor(seed, n);
    const u = r();
    const type = n < 3 ? (u < 0.6 ? 'fast' : 'slow') : u < 0.45 ? 'fast' : u < 0.7 ? 'slow' : 'curve';
    const windup = Math.round((0.8 + r() * 0.6) * Kit.HZ);
    const speed = type === 'fast' ? 0.92 + r() * 0.16 : 1;
    return { type, windup, flight: Math.round((TYPES[type].flight / speed) * Kit.HZ), bend: r() < 0.5 ? -1 : 1, kmh: Math.round((type === 'fast' ? 128 : type === 'slow' ? 92 : 108) * speed) };
  }

  function startPitch(s) {
    const p = plan(s.seed, s.n);
    s.pitch = { ...p, start: s.tick, release: s.tick + p.windup, arrive: s.tick + p.windup + p.flight, swing: null, hit: null };
    s.phase = 'windup';
    s.phaseAt = s.tick;
    emit(s, 'windup', { type: p.type });
  }

  // Timing error (ms, + late) to an outcome; r draws the distance jitter.
  function outcome(type, errMs, r) {
    const a = Math.abs(errMs) / TYPES[type].scale;
    const angle = Kit.clamp(errMs * 0.6, -70, 70);
    if (a <= WINDOW.homer) return { kind: 'homer', angle, dist: Math.round(100 + (WINDOW.homer - a) * 1.4 + r * 12) };
    if (a <= WINDOW.double) return { kind: 'double', angle, dist: Math.round(Math.min(98, 72 + (WINDOW.double - a) * 0.9 + r * 8)) };
    if (a <= WINDOW.single) return { kind: 'single', angle, dist: Math.round(30 + (WINDOW.single - a) * 0.9 + r * 10) };
    if (a <= WINDOW.foul) return { kind: 'foul', angle: Math.sign(errMs || 1) * Math.max(Math.abs(angle), 48), dist: Math.round(25 + r * 30) };
    return { kind: 'whiff', angle: 0, dist: 0 };
  }

  function settle(s, res) {
    const p = s.pitch;
    p.hit = res;
    const hit = res.kind === 'single' || res.kind === 'double' || res.kind === 'homer';
    if (hit) s.streak++;
    else if (res.kind !== 'foul') s.streak = 0;
    const points = hit ? POINTS[res.kind] + (res.kind === 'homer' ? Math.floor((res.dist - 100) / 3) : 0) + 5 * Math.min(5, s.streak - 1) : 0;
    s.score += points;
    s.bestStreak = Math.max(s.bestStreak, s.streak);
    s.results.push({ kind: res.kind, dist: res.dist, angle: res.angle, points, type: p.type, err: p.swing == null ? null : Math.round((p.swing - p.arrive) * Kit.DT_MS) });
    s.n++;
    s.phase = 'hit';
    s.phaseAt = s.tick;
    emit(s, res.kind, { points, dist: res.dist, streak: s.streak });
  }

  function input(s, inp) {
    if (inp.type === 'swing') {
      const p = s.pitch;
      if (!p || p.swing != null || (s.phase !== 'windup' && s.phase !== 'pitch')) return false;
      p.swing = s.tick;
      emit(s, 'swing');
      const err = (s.tick - p.arrive) * Kit.DT_MS;
      if (s.phase === 'pitch' && Math.abs(err) <= WINDOW.foul * TYPES[p.type].scale) settle(s, outcome(p.type, err, Kit.rngFor(s.seed ^ 0x5bd1, s.n)()));
      return true;
    }
    if (inp.type === 'help') {
      if (!canHelp(s)) return false;
      s.total += BONUS;
      s.helped = true;
      s.helpUsed = true;
      emit(s, 'more');
      return true;
    }
    return false;
  }
  const canHelp = s => s.phase !== 'done' && !s.helpUsed;

  function step(s) {
    if (s.phase === 'gap' && s.tick - s.phaseAt >= GAP_TICKS) startPitch(s);
    else if (s.phase === 'windup' && s.tick >= s.pitch.release) { s.phase = 'pitch'; s.phaseAt = s.tick; emit(s, 'release', { type: s.pitch.type }); }
    else if (s.phase === 'pitch' && (s.tick - s.pitch.arrive) * Kit.DT_MS > LOOK_MS) settle(s, { kind: s.pitch.swing == null ? 'looking' : 'whiff', angle: 0, dist: 0 });
    else if (s.phase === 'hit' && s.tick - s.phaseAt >= HIT_TICKS) {
      if (s.n >= s.total) s.phase = 'done';
      else { s.phase = 'gap'; s.phaseAt = s.tick; }
    }
    if (s.phase !== 'done') s.tick++;
  }

  const done = s => s.phase === 'done';
  const count = (s, k) => s.results.filter(r => r.kind === k).length;
  const report = s => ({ sport: 'bat', score: s.score, pitches: s.results.length, hits: count(s, 'single') + count(s, 'double') + count(s, 'homer'), homers: count(s, 'homer'), longest: s.results.reduce((m, r) => (r.kind === 'homer' ? Math.max(m, r.dist) : m), 0), best: s.bestStreak, helped: s.helped });

  const api = { PITCHES, BONUS, GAP_TICKS, HIT_TICKS, LOOK_MS, TYPES, WINDOW, POINTS, create, input, step, done, report, canHelp, plan, outcome };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BatRules = api;
})(typeof window !== 'undefined' ? window : globalThis);
