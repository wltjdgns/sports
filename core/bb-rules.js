// Baseball match engine: pure logic, fixed 20 ms ticks, seeded randomness kept in the state.
//
// API
//   create({ home, away, innings, userSide, seed, assist: { field, run }, auto }) -> state
//       home/away: team = { name, short, color, lineup: [9 players in batting order, 8 field positions + DH],
//       pitchers: [player...] }. pitchers[0] starts, the others are relievers. Missing stats count as 50.
//       auto: the AI also plays the user's side.
//   step(state, input, dtMs)   advances by whole ticks (dt is accumulated, at most 1000 ms per call; call it in a
//                              loop to fast-forward, a whole game is a few tens of ms)
//   setControl(state, 'auto' | 'manual', only)   who plays the user's side from now on; safe between any two steps.
//     only (optional): null both halves by hand, 'bat' only the batting (the computer pitches and fields for him),
//     'pitch' only the pitching (the computer bats for him and fields behind him). Also create({ only }).
//       Three ways to play a game: sim = 'auto' all the way, direct = 'manual', intervene = 'auto' until a 'key'
//       event, then 'manual' for as long as the user likes. state.fast = true (writable) skips the pauses
//       between pitches and plays while nobody is watching.
//   keyMoment(state) -> null | 'clutch' | 'jam' | 'loaded' | 'risp' for the current plate appearance, from the
//       user's side: clutch = user bats in the last inning or later with the tying or go-ahead run on base or at
//       bat; jam = user pitches in the last third of the game with the tying or go-ahead run in scoring position;
//       loaded = bases full (either side); risp = user bats with a runner on second or third.
//   changePitcher(state, playerId) -> bool   the user's side brings in a pitcher who has not pitched yet; only
//       while the user's team is in the field and no pitch is on its way (phase 'pitch' before the windup, or
//       'dead'). The AI (opponent, and the user's side under 'auto') brings in the next reliever by itself when
//       the pitcher tires.
//   PvP (create({ ..., mode: 'pvp' }), innings 1..3 by convention): lockstep on a command log. Fielding and
//       baserunning are done by the engine for both sides and step() ignores its input; the only decisions are
//       the commands below. Two engines created alike and given the same commands in the same order, each
//       stepped until state.wait is set again, are identical (compare snapshots).
//       state.wait: 'pitch' = waiting for pitchCommand, 'bat' = the pitch has just been released and the engine
//       waits for batCommand, null = running. Time stands still while waiting; only state.waited counts ticks
//       and after WAIT_TICKS (30 s) the default is applied: a fastball down the middle with the worst gauge /
//       no swing. For exact sync let one side decide a timeout and send the default as a normal command.
//     pitchCommand(state, { type, x, y, gauge }) -> bool   type from the pitcher's list, x, y the target in zone
//         units, gauge the accuracy error 0 (perfect) .. 1 the pitcher's client measured
//     batCommand(state, { swingTick, x, y } | { bunt: true } | null) -> bool   bunt, or swing at tick pitch.t0 + swingTick (>= 1; the ball
//         crosses the plate at pitch.t1) with the aim point x, y; null or swingTick null = take the pitch.
//         The batter's client can play the flight on a restore(snapshot(state)) copy to find its swing.
//     stealCommand(state, true | 1 | 2 | 3) -> bool   while state.wait is 'pitch' (3: the runner on third goes home)
//     changePitcher(state, playerId)   for the side in the field, while state.wait is 'pitch'
//   substitute(state, side, slot, benchPlayerId) -> bool   a player from team.bench takes lineup[slot] and its position
//       (pinch hitter, pinch runner, fresh glove); between pitches only. PvP: command kind 'swap', while state.wait is 'pitch'.
//   Players may carry form (every stat is multiplied by it) and, pitchers, fresh (0..1, the share of the arm they start with).
//   stamina(state, side?) -> 0..1 left in that side's pitcher; fatigue(state) -> 0..1 once the last stretch is reached.
//       Pitches and innings both cost, and a game shorter than nine innings uses the arm up in proportion.
//   snapshot(state) -> plain JSON-safe copy, restore(obj) -> state (reconnects, comparing two clients)
//   summary(state)             box score, see the function
//   simulate(home, away, innings, seed) -> summary of a full AI-vs-AI game (same engine, no waiting)
//   pitchAt(pitch, u)          position of a pitch at fraction u of its flight (0 release, 1 plate)
//   runnerXY(p) -> [x, y], fenceAt(x, y) -> fence distance in that direction, fatigue(state) -> 0..1 of the pitcher,
//   constants DT_MS, BASES, BASE, RUBBER, FENCE_H, ZONE, PITCHES, HOME_POS, POS
//
// Coordinates: metres, home plate at the origin, +y to centre field, +x to first base / right field, z up.
// Zone units (aim and pitch location, seen from behind the catcher): the strike zone is x, y in [-1, 1],
// +x toward first base, +y up; in metres x * ZONE.halfW across and ZONE.midZ + y * ZONE.halfH high.
//
// input (all fields optional; pass null for nothing)
//   held, used on every tick of this call:
//     dx, dy   -1..1. batting: moves the aim point. pitching ('choose' stage): moves the target.
//              fielding without assist.field: runs the selected fielder (+dx right field, +dy outfield).
//     aim      { x, y } in zone units, sets the aim point / pitch target directly (pointer, touch)
//   one-shot commands, kept until the next tick consumes them (so step(state, cmd, 0) is fine):
//     press    batting, phase 'flight': swing (one per pitch).
//              pitching, phase 'pitch': first press locks type and target and starts the gauge,
//              second press stops the gauge and throws.
//     pitch    a pitch type (a key of PITCHES), pitching in the 'choose' stage (must be in the pitcher's list)
//     relief   true: bring in the next unused reliever (pitching, before the windup)
//     throw    1 | 2 | 3 | 4 (home): fielding, the fielder holding the ball throws to that base
//     run      'go' | 'back': baserunning, every runner advances one base / returns to the previous one
//     go, back a runner's `from` (0 batter, 1..3): the same for one runner
//     steal    true (lead runner of first and second) | 1 | 2 | 3 (runner on that base; 3 is a steal of home): phase 'pitch' before the windup
//   Who does what: state.userBats / state.userFields say whether the user controls offence / defence in this
//   half inning. With assist.field the fielder runs to the ball alone and the AI throws if the user has not
//   chosen within state.prompt.until. With assist.run the engine runs the bases (steals stay manual).
//   Without assist.run forced runners and returns after a caught fly are still automatic.
//   The game waits for the user only while choosing a pitch.
//
// state fields for rendering
//   tick, phase: 'pitch' | 'flight' | 'play' | 'dead' | 'final'
//   inning (1..), top (bool), outs, balls, strikes, innings, score { home, away }, lines { home: [], away: [] }
//   batSide, fldSide ('home' | 'away'), userBats, userFields, user, auto, assist
//   batter (index into teams[batSide].lineup), mound { home, away } (index into pitchers), order { home, away }
//   used { home, away } (pitcher indexes that have appeared), key (= keyMoment), fast, pvp, wait, waited
//   teams { home, away }, zone (ZONE fitted to the batter's height), result ({ winner: 'home' | 'away' | 'draw' } when final)
//   bases [i | null x3]: lineup index of the runner standing on first, second, third (valid between plays)
//   runners [{ i, from, p, target, x, y, spd, forceTo, ret, steal, out, scored }]: p is the position along the
//       base path (0 home, 1 first .. 4 home again; runners lead off a little before the pitch), from the base
//       held when the pitch was thrown (0 = batter),
//       ret = must retouch `from` after a caught fly
//   fielders [9 x { pos, i, x, y, spd, reach, thr }] in POS order (P C 1B 2B 3B SS LF CF RF), i = lineup index
//       (-1 for the pitcher)
//   ball { mode: 'held' | 'pitch' | 'hit' | 'throw' | 'dead', x, y, z, vx, vy, vz, landed, holder, to, t0, t1 }
//       holder = fielder index or -1; a throw travels from tick t0 to t1 toward base `to`
//   sel { type, x, y, stage: 'choose' | 'gauge' | 'windup', gauge (0..1), sweet, err, at }: pitch being set up;
//       the gauge error is |gauge - sweet|
//   pitch { type, kmh, t0, t1, from {x,y,z}, to {x,z}, brk {x,z}, px, py, strike } while in flight, else null
//       (px, py = where it crosses the plate in zone units; hide them from a batting user if you like)
//   bat { x, y, swung }: aim point of the batter
//   play (phase 'play') { kind: 'hit' | 'steal', t0, sel (selected fielder index, -1 during a throw), chaser,
//       tx, ty, eta (tick): where and when the chaser meets the ball, fly (would be caught in the air),
//       land { x, y } | null (first bounce), cover [_, f1, f2, f3, f4] fielder covering each base, fair, caught }
//   prompt null | { kind: 'throw', until: tick | null }: the user's fielder has the ball
//   deadUntil (tick), events [{ id, tick, type, ... }] (last 64, ids increase)
//
// events
//   inning { inning, top }            batter { side, i }                sub { side, pitcher }
//   key { code }  (once, at the start of a plate appearance that is a key moment)
//   windup {}                         pitch { pitch, kmh }              swing {}
//   ball { balls }                    strike { looking, strikes }       foul { strikes }
//   walk { batter }                   contact { ev, la, spray }         catch { fielder }  (fly caught)
//   field { fielder }  (ball picked up or throw received)               throw { fielder, base }
//   out { kind: 'k' | 'fly' | 'force' | 'tag' | 'appeal', runner, base, outs }
//   hit { bases, batter }             hr { batter }                     fc { batter }
//   run { side, runner, score }       steal { runner, base, ok }        final { home, away, winner }
(function (root) {
  'use strict';
  const DT = 0.02, TICK_US = 20000, G = 9.8;
  const BASE = 27.4, DIAG = BASE / Math.SQRT2, RUBBER = 18.4, FENCE_LINE = 100, FENCE_MID = 122, FENCE_H = 3;
  const BASES = [[0, 0], [DIAG, DIAG], [0, 2 * DIAG], [-DIAG, DIAG], [0, 0]];
  // The strike zone as the KBO's automated system calls it (2026): from 27.04 % to 55.75 % of the batter's height, and the
  // plate (43.18 cm) plus 2 cm on each side. Any part of the ball in it counts, so the limits for the ball's centre are a
  // ball's radius wider. Width is judged at the plate's middle plane, height at both the middle plane and the end plane.
  // The plate's back point is the origin: end plane y = 0, middle plane y = PLATE / 2, front edge y = PLATE.
  const PLATE = 0.4318, BALL_R = 0.0365;
  const zoneOf = h => ({ halfW: PLATE / 2 + 0.02 + BALL_R, midZ: ((0.5575 + 0.2704) / 2) * h, halfH: ((0.5575 - 0.2704) / 2) * h + BALL_R, aimMax: 1.6 });
  const ZONE = zoneOf(1.8);
  // The bat meets the ball out in front: a quarter of a metre ahead of the plate's front edge.
  const CONTACT_Y = PLATE + 0.25;
  const POS = ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
  const HOME_POS = [[0, RUBBER], [0, -1.2], [18, 25], [10, 40], [-18, 25], [-10, 40], [-39, 76], [0, 92], [39, 76]];
  // v: speed against the fastball; bx, bz: break in metres for a right-hander (+x toward first base)
  const PITCHES = {
    fast: { v: 1, bx: -0.06, bz: 0.06, dec: 0 },
    slider: { v: 0.88, bx: 0.26, bz: -0.1, dec: 5 },
    curve: { v: 0.78, bx: 0.1, bz: -0.42, dec: 7 },
    change: { v: 0.85, bx: -0.12, bz: -0.2, dec: 6 },
    cutter: { v: 0.95, bx: 0.14, bz: -0.02, dec: 3 },
    sinker: { v: 0.94, bx: -0.2, bz: -0.16, dec: 4 },
    fork: { v: 0.87, bx: -0.02, bz: -0.36, dec: 8 },
    sweeper: { v: 0.84, bx: 0.4, bz: -0.06, dec: 7 },
    // no spin: slow, the break is drawn fresh on every throw and the ball flutters on the way (see release)
    knuckle: { v: 0.6, bx: 0, bz: -0.14, dec: 10 },
  };
  const DRAG = 0.0035, BOUNCE = 0.42, SKID = 0.86, ROLL_DEC = 5.5, CATCH_H = 2.7;
  // FLIGHT_SLOW stretches the pitch's time in the air so it can be read; BRK_VIS makes the bend show (the path bows by brk * BRK_VIS * 0.385)
  // A swing takes SWING_T ticks from the press to the bat meeting the ball, and they meet CONTACT_Y in front of the plate's back
  // point. pitch.tc is the moment the ball is there, and the right moment to press is pitch.tp = tc - SWING_T (neither is whole).
  const BAT_AIM = 7, FLIGHT_SLOW = 1.6, BRK_VIS = 3, BUNT_R = 0.95, SWING_T = 4;
  const AIM_SPD = 3, GAUGE_STEP = 0.04, SWEET = 0.75, AI_PITCH = 50, PREP = 90, PREP_1 = 150, HOME_AT = 3.96, WINDUP = 30, LATE = 4;
  const XFER = 32, XFER_OF = 50, POP = 12, POP_VAR = 10, WAIT_TICKS = 1500, PROMPT = 35, STILL = 40, PLAY_CAP = 1500, BOX_WAIT = 12, START = 3, LEAD = 0.12;
  const DEAD_PA = 60, DEAD_FOUL = 25, THR_AVG = 32, RUN_MARGIN = 0.05, TAG_R = 1.2, TAG_T = 4, FOUL_Q = 0.45;
  const EV_LAND = 1, EV_OVER = 2, EV_WALL = 3;
  const CMDS = ['press', 'pitch', 'relief', 'throw', 'run', 'go', 'back', 'steal', 'bunt'];

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  // form: how the player is today (condition and tiredness), 1 when not given
  const stat = (p, k) => clamp((Number.isFinite(p[k]) ? p[k] : 50) * (p.form > 0 ? p.form : 1), 1, 150);
  const dist = (a, b) => Math.hypot(a.x - b[0], a.y - b[1]);
  const other = side => (side === 'home' ? 'away' : 'home');
  const live = r => !r.out && !r.scored;

  function rnd(s) {
    let t = (s.rng = (s.rng + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const gauss = s => Math.sqrt(-2 * Math.log(1 - rnd(s))) * Math.cos(2 * Math.PI * rnd(s));

  function emit(s, type, extra) {
    s.events.push({ id: ++s.evId, tick: s.tick, type, ...extra });
    if (s.events.length > 64) s.events.shift();
  }

  const batterOf = s => s.teams[s.batSide].lineup[s.batter];
  const pitcherOf = s => s.teams[s.fldSide].pitchers[s.mound[s.fldSide]];
  const pitLine = s => s.box[s.fldSide].pit[s.mound[s.fldSide]];
  const batLine = (s, i) => s.box[s.batSide].bat[i];

  // A game shorter than nine innings is a nine-inning game squeezed, so the arm lasts in proportion (never less than a third).
  const staK = s => clamp(s.innings, 3, 9) / 9;
  // what a rested pitcher has in him until nothing is left, in pitches
  const fullArm = (s, P) => (80 + stat(P, 'stamina')) * staK(s);
  // what an outing has cost so far: every pitch, and every inning on the mound as much as INNING_LOAD pitches
  const INNING_LOAD = 6;
  const armUse = line => line.np + (line.outs / 3) * INNING_LOAD;
  // Stamina of a side's pitcher: 1 = a rested arm before the first pitch, 0 = nothing left. P.fresh (0..1) is how rested he came in.
  function stamina(s, side) {
    const sd = side || s.fldSide, n = s.mound[sd], P = s.teams[sd].pitchers[n], full = fullArm(s, P);
    return clamp((full * (P.fresh >= 0 ? P.fresh : 1) - armUse(s.box[sd].pit[n])) / full, 0, 1);
  }
  // 0 until the last stretch of the arm, then up to 1: control and speed go with it
  function fatigue(s) {
    return clamp(1 - (stamina(s) * fullArm(s, pitcherOf(s))) / (35 * staK(s)), 0, 1);
  }

  function fenceAt(x, y) {
    const a = Math.min(Math.atan2(Math.abs(x), y), Math.PI / 4);
    return FENCE_LINE + (FENCE_MID - FENCE_LINE) * Math.cos(2 * a);
  }
  // long throws lose speed, so time grows faster than distance
  const throwTime = (d, v) => (d / v) * (1 + d / 300);

  function runnerXY(p) {
    const k = clamp(Math.floor(p), 0, 3), f = p - k, a = BASES[k], b = BASES[k + 1];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  }
  function place(r) {
    const xy = runnerXY(r.p);
    r.x = xy[0];
    r.y = xy[1];
  }
  function newRunner(s, i, base) {
    const r = { i, from: base, p: base, target: base, x: 0, y: 0, spd: 6.6 + stat(s.teams[s.batSide].lineup[i], 'speed') * 0.028, wait: 0, reached: base, forceTo: null, ret: false, steal: false, out: false, scored: false };
    place(r);
    return r;
  }
  function syncBases(s) {
    s.bases = [1, 2, 3].map(b => { const r = s.runners.find(q => live(q) && q.from === b); return r ? r.i : null; });
  }

  function setFielders(s) {
    const T = s.teams[s.fldSide], used = new Set();
    s.fielders = POS.map((pos, n) => {
      let i = -1, p = pitcherOf(s);
      if (n > 0) {
        i = T.lineup.findIndex((q, j) => q.pos === pos && !used.has(j));
        if (i < 0) i = T.lineup.findIndex((q, j) => !used.has(j));
        used.add(i);
        p = T.lineup[i];
      }
      const field = stat(p, 'field');
      // a pitcher is still finishing the delivery, so comebackers mostly get past
      return { pos, i, x: HOME_POS[n][0], y: HOME_POS[n][1], spd: (n >= 6 ? 5.9 : 4.6) + stat(p, 'speed') * 0.03, reach: (0.8 + field * 0.01) * (n ? 1 : 0.6), thr: 24 + stat(p, 'arm') * 0.16, react: Math.round(26 - field * 0.12) };
    });
  }

  const newBat = () => ({ pa: 0, ab: 0, h: 0, d: 0, t: 0, hr: 0, rbi: 0, r: 0, bb: 0, k: 0, sb: 0 });
  function create(o) {
    const side = t => ({ bat: t.lineup.map(newBat), gone: [], subIn: [], pit: t.pitchers.map(() => ({ np: 0, outs: 0, h: 0, r: 0, k: 0, bb: 0, hr: 0 })) });
    // substitutions change the lineup and the bench, so the game keeps its own lists
    const own = t => ({ ...t, lineup: t.lineup.slice(), bench: (t.bench || []).slice() });
    const s = {
      tick: 0, acc: 0, rng: o.seed >>> 0, teams: { home: own(o.home), away: own(o.away) }, innings: o.innings || 9,
      user: o.userSide === 'away' ? 'away' : 'home', auto: !!o.auto, only: o.only === 'bat' || o.only === 'pitch' ? o.only : null, fast: !!o.fast, pvp: o.mode === 'pvp', wait: null, waited: 0,
      assist: { field: !!(o.assist && o.assist.field), run: !!(o.assist && o.assist.run) },
      inning: 1, top: true, outs: 0, balls: 0, strikes: 0, score: { home: 0, away: 0 }, lines: { home: [], away: [] },
      order: { home: 0, away: 0 }, mound: { home: 0, away: 0 }, used: { home: [0], away: [0] }, key: null, box: { home: side(o.home), away: side(o.away) },
      batSide: 'away', fldSide: 'home', userBats: false, userFields: false, batter: 0, paDone: false,
      runners: [], bases: [null, null, null], fielders: [], zone: ZONE,
      ball: { mode: 'held', x: 0, y: RUBBER, z: 1.2, vx: 0, vy: 0, vz: 0, landed: false, roll: false, gone: false, holder: 0, to: 0, fx: 0, fy: 0, t0: 0, t1: 0 },
      phase: 'pitch', sel: null, pitch: null, bat: null, play: null, prompt: null, deadUntil: 0, result: null,
      events: [], evId: 0, cmd: {}, ax: { dx: 0, dy: 0, aim: null },
    };
    startHalf(s);
    return s;
  }

  function startHalf(s) {
    s.batSide = s.top ? 'away' : 'home';
    s.fldSide = other(s.batSide);
    roles(s);
    s.outs = 0;
    s.runners = [];
    s.lines[s.batSide].push(0);
    setFielders(s);
    emit(s, 'inning', { inning: s.inning, top: s.top });
    startPA(s);
  }

  // Which of the user's two jobs are in his hands right now.
  function roles(s) {
    const mine = !s.auto && !s.pvp;
    s.userBats = mine && s.batSide === s.user && s.only !== 'pitch';
    s.userFields = mine && s.fldSide === s.user && s.only !== 'bat' && !(s.only === 'pitch' && s.phase === 'play');
  }
  function setControl(s, mode, only) {
    if (s.pvp) return s;
    s.auto = mode !== 'manual';
    if (only !== undefined) s.only = only === 'bat' || only === 'pitch' ? only : null;
    roles(s);
    const held = s.userFields && s.phase === 'play' && s.ball.mode === 'held';
    s.prompt = held ? { kind: 'throw', until: s.assist.field ? s.tick + PROMPT : null } : null;
    return s;
  }

  // A pitcher who has left the game cannot come back, so only unused ones qualify.
  function relieve(s, idx) {
    const side = s.fldSide, list = s.teams[side].pitchers;
    const n = idx == null ? list.findIndex((p, i) => !s.used[side].includes(i)) : idx;
    if (n < 0 || n >= list.length || s.used[side].includes(n)) return false;
    s.mound[side] = n;
    s.used[side].push(n);
    const at = s.fielders.map(f => [f.x, f.y]);
    setFielders(s);
    s.fielders.forEach((f, i) => { f.x = at[i][0]; f.y = at[i][1]; });
    if (s.sel) s.sel.type = list[n].pitches[0];
    emit(s, 'sub', { side, pitcher: n });
    return true;
  }
  function changePitcher(s, id) {
    const ok = s.pvp ? s.wait === 'pitch' : s.fldSide === s.user && (s.phase === 'dead' || (s.phase === 'pitch' && s.sel.stage !== 'windup'));
    return ok && relieve(s, s.teams[s.fldSide].pitchers.findIndex(p => p.id === id));
  }

  // A player from the bench takes over a place in the batting order and the position that goes with it: a pinch hitter,
  // a pinch runner or a fresh glove. The one who leaves is out of the game. Only between pitches, for the user's own
  // side (PvP: either side, while the engine waits for the pitch).
  function substitute(s, side, slot, id) {
    const T = s.teams[side], n = T ? T.bench.findIndex(p => p.id === id) : -1, old = T && T.lineup[slot];
    const ok = s.pvp ? s.wait === 'pitch' : side === s.user && (s.phase === 'dead' || (s.phase === 'pitch' && s.sel.stage !== 'windup'));
    if (!ok || n < 0 || !old) return false;
    const inn = { ...T.bench[n], pos: old.pos };
    T.bench.splice(n, 1);
    T.lineup[slot] = inn;
    s.box[side].gone.push({ id: old.id, name: old.name, ...s.box[side].bat[slot] });
    s.box[side].subIn.push(inn.id);
    s.box[side].bat[slot] = newBat();
    if (side === s.batSide) { for (const r of s.runners) if (r.i === slot) r.spd = 6.6 + stat(inn, 'speed') * 0.028; }
    else {
      const at = s.fielders.map(f => [f.x, f.y]);
      setFielders(s);
      s.fielders.forEach((f, i) => { f.x = at[i][0]; f.y = at[i][1]; });
    }
    emit(s, 'swap', { side, slot, name: inn.name, out: old.name, bats: side === s.batSide });
    return true;
  }

  function findKey(s) {
    const on = [1, 2, 3].map(b => s.runners.some(r => r.from === b)), men = on.filter(Boolean).length, risp = +on[1] + +on[2];
    const lead = s.score[s.fldSide] - s.score[s.batSide];
    if (s.batSide === s.user && s.inning >= s.innings && lead >= 0 && lead <= men + 1) return 'clutch';
    if (s.fldSide === s.user && s.inning * 3 > s.innings * 2 && lead >= 0 && risp && lead <= risp) return 'jam';
    if (men === 3) return 'loaded';
    return s.batSide === s.user && risp ? 'risp' : null;
  }

  function startPA(s) {
    s.balls = s.strikes = 0;
    s.paDone = false;
    s.batter = s.order[s.batSide];
    // the zone goes with the batter: a taller one has a higher and taller zone, the width is the plate's
    s.zone = zoneOf(clamp(+batterOf(s).height || 180, 160, 205) / 100);
    if (!s.userFields && !s.pvp && fatigue(s) >= 0.6) relieve(s);
    emit(s, 'batter', { side: s.batSide, i: s.batter });
    s.key = findKey(s);
    if (s.key) emit(s, 'key', { code: s.key });
    startPitch(s);
  }

  function startPitch(s) {
    s.phase = 'pitch';
    s.sel = { type: pitcherOf(s).pitches[0], x: 0, y: 0, stage: 'choose', gauge: 0, sweet: SWEET, err: 0, at: s.tick };
    s.bat = { x: 0, y: 0, swung: false, done: false, at: -1, err: 0 };
    s.pitch = s.play = s.prompt = null;
    s.fielders.forEach((f, n) => { f.x = HOME_POS[n][0]; f.y = HOME_POS[n][1]; });
    Object.assign(s.ball, { mode: 'held', holder: 0, x: 0, y: RUBBER, z: 1.2, vx: 0, vy: 0, vz: 0, landed: false, roll: false, gone: false });
    // every runner stands a few steps off his base
    for (const r of s.runners) { r.p = r.target = r.from + LEAD; r.steal = false; r.h0 = null; place(r); }
    syncBases(s);
    if (s.pvp) s.wait = 'pitch';
  }

  function aimMove(o, ax, spd) {
    const m = ZONE.aimMax;
    o.x = clamp(ax.aim ? ax.aim.x : o.x + ax.dx * (spd || AIM_SPD) * DT, -m, m);
    o.y = clamp(ax.aim ? ax.aim.y : o.y + ax.dy * (spd || AIM_SPD) * DT, -m, m);
  }

  // ---- pitching ----
  function askSteal(s, which) {
    const free = b => !s.runners.some(q => q.from === b);
    const r = which === true ? [2, 1].map(b => s.runners.find(q => q.from === b && free(b + 1))).find(Boolean) : s.runners.find(q => q.from === which && (which === 3 || (which < 3 && free(which + 1))));
    if (r) r.steal = true;
    return !!r;
  }
  // Ticks the computer's pitcher stands on the rubber before he starts. With the user at the plate that is the time to
  // call a bunt or a steal: longer before the first pitch to a batter.
  const aiWait = s => (s.fast ? 1 : s.userBats ? (s.balls + s.strikes ? PREP : PREP_1) : AI_PITCH);
  const prepLeft = s => (s.phase === 'pitch' && s.sel && s.sel.stage === 'choose' && s.userBats && !s.pvp ? Math.max(0, s.sel.at + aiWait(s) - s.tick) * DT : 0);
  function aiPitch(s) {
    const sel = s.sel, list = pitcherOf(s).pitches, u = () => rnd(s) * 2 - 1;
    sel.type = rnd(s) < 0.5 ? list[0] : list[Math.floor(rnd(s) * list.length)];
    // behind in the count: over the plate; ahead: make the batter chase
    const spread = s.balls === 3 ? 0.7 : s.strikes === 2 && s.balls < 2 ? 1.6 : 1.4;
    sel.x = u() * spread;
    sel.y = u() * spread;
    sel.err = rnd(s) * 0.6;
  }
  function windup(s) {
    const sel = s.sel;
    sel.stage = 'windup';
    sel.at = s.tick;
    if (!s.userBats && !s.pvp && !s.runners.some(q => q.from === 2)) {
      const r = s.runners.find(q => q.from === 1);
      if (r && rnd(s) < (stat(s.teams[s.batSide].lineup[r.i], 'speed') - 55) * 0.006) r.steal = true;
    }
    for (const r of s.runners) if (r.steal) r.target = r.from + 1;
    emit(s, 'windup');
  }
  function release(s) {
    const sel = s.sel, P = pitcherOf(s), k = breakOf(P, sel.type), f = fatigue(s), hand = P.throws === 'L' ? -1 : 1;
    const kn = sel.type === 'knuckle', sigma = (0.78 - stat(P, 'control') * 0.004) * (1 + 0.7 * f) * (0.35 + 1.3 * sel.err) * (kn ? 1.35 : 1);
    const px = sel.x + sigma * gauss(s), py = sel.y + sigma * gauss(s);
    // 154 km/h at 100, then steeper: a 150 arm throws a 180 km/h fastball
    const ve = stat(P, 'velo'), kmh = Math.round((ve <= 100 ? 118 + ve * 0.36 : 154 + (ve - 100) * 0.52) * k.v * (1 - 0.06 * f));
    const move = 0.6 + stat(P, 'stuff') * 0.008;
    const t1 = s.tick + Math.max(15, Math.round(((RUBBER - 1.6) / ((kmh / 3.6) * 0.94) / DT) * FLIGHT_SLOW));
    // where the hand lets go: by throwing form and build, scaled by the pitcher's height
    const forms = RELEASE[P.pitchForm] || RELEASE[0], rel = (forms[P.build] || forms.normal).map(v => (v * clamp(+P.height || 180, 160, 205)) / 180);
    const tc = s.tick + (t1 - s.tick) * (1 - CONTACT_Y / (RUBBER - rel[1]));
    s.pitch = { type: sel.type, kmh, t0: s.tick, t1, tc, tp: tc - SWING_T, from: { x: -rel[0] * hand, y: RUBBER - rel[1], z: rel[2] }, to: { x: px * s.zone.halfW, z: s.zone.midZ + py * s.zone.halfH }, brk: { x: k.bx * hand * move, z: k.bz * move }, dec: k.dec, px, py, strike: false };
    if (kn) {
      s.pitch.brk = { x: 0.26 * move * gauss(s), z: (k.bz + 0.16 * gauss(s)) * move };
      s.pitch.wob = { n: 4 + 3 * rnd(s), ph: 6.283 * rnd(s), x: 0.085, z: 0.055 };
    }
    s.pitch.strike = inZone(s.pitch, s.zone);
    pitLine(s).np++;
    for (const r of s.runners) if (r.steal && r.from === 3) r.h0 = r.p;
    s.phase = 'flight';
    s.ball.mode = 'pitch';
    s.ball.holder = -1;
    emit(s, 'pitch', { pitch: sel.type, kmh });
    if (s.pvp) s.wait = 'bat';
    else if (!s.userBats) aiBat(s);
  }
  // Strike or ball, off the path the ball takes: across at the middle plane, up and down at the middle and the end plane.
  function inZone(p, z) {
    const m = pitchAt(p, 1 - PLATE / 2 / p.from.y), e = pitchAt(p, 1), lo = z.midZ - z.halfH, hi = z.midZ + z.halfH;
    return Math.abs(m.x) <= z.halfW && m.z >= lo && m.z <= hi && e.z >= lo && e.z <= hi;
  }
  // The ball heads for where it would go without spin and bends in late.
  function pitchAt(p, u) {
    const k = BRK_VIS * (u * u * u - u), w = p.wob, e = w ? Math.sin(Math.PI * u) : 0, a = w ? w.n * Math.PI * u + w.ph : 0;
    return { x: p.from.x + (p.to.x - p.from.x) * u + p.brk.x * k + (w ? w.x * e * Math.sin(a) : 0), y: p.from.y * (1 - u), z: p.from.z + (p.to.z - p.from.z) * u + p.brk.z * k + (w ? w.z * e * Math.cos(a * 1.3) : 0) };
  }

  // ---- PvP commands ----
  function resume(s) {
    s.wait = null;
    s.waited = s.acc = 0;
    return true;
  }
  function pitchCommand(s, o) {
    if (s.wait !== 'pitch') return false;
    const sel = s.sel, m = ZONE.aimMax, n = v => (Number.isFinite(v) ? v : 0), c = o || {};
    sel.type = pitcherOf(s).pitches.includes(c.type) ? c.type : pitcherOf(s).pitches[0];
    sel.x = clamp(n(c.x), -m, m);
    sel.y = clamp(n(c.y), -m, m);
    sel.err = Number.isFinite(c.gauge) ? clamp(c.gauge, 0, 1) : 1;
    windup(s);
    return resume(s);
  }
  function batCommand(s, o) {
    if (s.wait !== 'bat') return false;
    const p = s.pitch, m = ZONE.aimMax;
    if (o && o.bunt) s.bat.bunt = true;
    else if (o && Number.isInteger(o.swingTick) && Number.isFinite(o.x) && Number.isFinite(o.y)) {
      s.bat.x = clamp(o.x, -m, m);
      s.bat.y = clamp(o.y, -m, m);
      // swingTick is the tick of the press, counted from the release
      s.bat.at = p.t0 + Math.max(1, o.swingTick) + SWING_T;
      // the pitch is in slow motion, so the timing error is judged on the same scale as for a player against the computer
      s.bat.err = ((s.bat.at - p.tc) * DT * 1000) / FLIGHT_SLOW;
    }
    return resume(s);
  }
  const stealCommand = (s, which) => s.wait === 'pitch' && askSteal(s, which);

  function tPitch(s, c) {
    const sel = s.sel;
    if (s.userBats) { aimMove(s.bat, s.ax, BAT_AIM); if (c.bunt) s.bat.bunt = !s.bat.bunt; }
    if (sel.stage === 'windup') {
      moveRunners(s);
      if (s.tick >= sel.at + WINDUP) release(s);
      return;
    }
    if (s.userBats && c.steal) askSteal(s, c.steal);
    if (!s.userFields) {
      // a press at the plate says the batter is ready
      if (s.userBats && c.press) sel.at = Math.min(sel.at, s.tick - aiWait(s) + 12);
      if (s.tick - sel.at >= aiWait(s)) { aiPitch(s); windup(s); }
      return;
    }
    if (c.relief) relieve(s);
    if (sel.stage === 'choose') {
      if (pitcherOf(s).pitches.includes(c.pitch)) sel.type = c.pitch;
      aimMove(sel, s.ax);
      if (c.press) { sel.stage = 'gauge'; sel.at = s.tick; }
      return;
    }
    const ph = ((s.tick - sel.at) * GAUGE_STEP) % 2;
    sel.gauge = ph < 1 ? ph : 2 - ph;
    if (c.press) { sel.err = Math.min(1, Math.abs(sel.gauge - SWEET) * 2); windup(s); }
  }

  // Each throwing form has its own pitches. [bx, bz] per type: bx + is toward the glove side, bz - is down.
  // From the side the ball runs and sweeps more and drops less; from below the fastball and the breaking balls hold or gain height.
  // Lower arms throw a little slower and are a little harder to time (v, dec).
  const FORM_PITCH = [
    null,
    { v: 0.97, dec: 1, fast: [-0.16, -0.02], slider: [0.36, -0.02], curve: [0.34, -0.16], change: [-0.24, -0.18], cutter: [0.16, 0], sinker: [-0.3, -0.2], fork: [-0.08, -0.28], sweeper: [0.48, 0.02], knuckle: [0, -0.12] },
    { v: 0.92, dec: 2, fast: [-0.14, 0.12], slider: [0.3, 0.08], curve: [0.36, 0.06], change: [-0.22, -0.22], cutter: [0.14, 0.06], sinker: [-0.26, -0.26], fork: [-0.06, -0.24], sweeper: [0.46, 0.1], knuckle: [0, -0.1] },
    null,
  ];
  // The pitch as this pitcher throws it: { v, bx, bz, dec }
  function breakOf(P, type) {
    const k = PITCHES[type], f = FORM_PITCH[P && P.pitchForm];
    return f ? { v: k.v * f.v, bx: f[type][0], bz: f[type][1], dec: k.dec + f.dec } : { v: k.v, bx: k.bx, bz: k.bz, dec: k.dec };
  }
  // The hand at the moment of release for a man of 180 cm, by throwing form (over, side, under, high kick) and build:
  // [off to the arm side, in front of the rubber, up]. Read off the drawn figure (bb-3d.js, the delivery at 0.76) so the
  // ball leaves from the hand; measure again if the figure or a delivery changes.
  const RELEASE = [
    { slim: [0.19, 1.94, 1.6], normal: [0.25, 2, 1.61], big: [0.25, 2, 1.59] },
    { slim: [0.42, 1.99, 1.17], normal: [0.48, 2.04, 1.16], big: [0.49, 2.05, 1.14] },
    { slim: [0.26, 1.84, 0.18], normal: [0.33, 1.86, 0.14], big: [0.33, 1.87, 0.12] },
    { slim: [0.01, 2.06, 1.68], normal: [0.06, 2.12, 1.71], big: [0.06, 2.12, 1.68] },
  ];

  // ---- batting ----
  // how hard a pitcher is to time: movement and speed together
  const deception = P => stat(P, 'stuff') * 0.6 + stat(P, 'velo') * 0.4;
  function aiBat(s) {
    const B = batterOf(s), P = pitcherOf(s), p = s.pitch, bat = s.bat;
    const off = Math.max(0, Math.abs(p.px) - 1, Math.abs(p.py) - 1), two = s.strikes === 2 ? 1 : 0;
    const want = p.strike ? 0.64 + 0.22 * two : clamp(0.4 + (stat(P, 'stuff') - stat(B, 'eye')) * 0.003 + 0.12 * two + p.dec * 0.012 - off * 0.45, 0.03, 0.9);
    if (rnd(s) >= want) return;
    const sa = 0.38 + (stat(P, 'stuff') - stat(B, 'contact')) * 0.0017;
    bat.err = gauss(s) * (37 + (deception(P) - stat(B, 'contact')) * 0.13 + p.dec);
    bat.at = Math.max(s.tick + 1, Math.round(p.tc + bat.err / (DT * 1000)));
    bat.x = p.px + gauss(s) * sa;
    bat.y = p.py + gauss(s) * sa;
  }

  // The user only times the swing: the bat goes to the pitch as well as the batter's contact allows, and cannot reach far off the plate.
  // (gx, gy) is the random part. On a strike the bat is never out of reach: good timing always gets a piece of it, at worst a foul.
  // Off the plate it may miss however good the timing.
  function aimFor(s, gx, gy, k) {
    const p = s.pitch, sa = (0.38 + (stat(pitcherOf(s), 'stuff') - stat(batterOf(s), 'contact')) * 0.0017) * k, lim = reach(s) * 0.97;
    let ex = gx * sa, ey = gy * sa;
    const d = Math.hypot(ex, ey);
    if (p.strike && d > lim) { ex *= lim / d; ey *= lim / d; }
    return [clamp(p.px, -1.15, 1.15) + ex, clamp(p.py, -1.15, 1.15) + ey];
  }
  function autoAim(s, k) { const gx = gauss(s), gy = gauss(s); [s.bat.x, s.bat.y] = aimFor(s, gx, gy, k); }
  // how far from the middle of the bat the ball may be and still be touched (zone units)
  const reach = s => 0.7 + (stat(batterOf(s), 'contact') - stat(pitcherOf(s), 'stuff')) * 0.003;

  // Timing error (ms, + late) and aim offset (zone units) to a batted ball, or null for a miss.
  function contact(s, errMs) {
    const B = batterOf(s), P = pitcherOf(s), ex = s.bat.x - s.pitch.px, ey = s.bat.y - s.pitch.py;
    const tw = 67.5 + (stat(B, 'contact') - deception(P)) * 0.2, ra = reach(s);
    const d = Math.hypot(ex, ey);
    // for the batter's own feedback: how far off in time (ms, + late) and where the bat was against the ball (zone units)
    s.bat.fb = { err: errMs, ex, ey, time: Math.abs(errMs) > tw, spot: d > ra };
    if (Math.abs(errMs) > tw || d > ra) return null;
    const q = (1 - (errMs / tw) ** 2) * (1 - (d / ra) ** 2), rad = Math.PI / 180;
    let ev, la, spray;
    if (q < FOUL_Q) {
      // barely touched: it goes off to the side or back
      ev = 18 + rnd(s) * 14;
      la = 5 + rnd(s) * 55;
      spray = (rnd(s) < 0.5 ? -1 : 1) * (50 + rnd(s) * 70);
    } else {
      ev = 20 + q ** 0.6 * (23 + stat(B, 'power') * 0.08) + gauss(s) * 1.5;
      la = 12 - (ey / ra) * 40 + gauss(s) * 7;
      // early pulls the ball, late pushes it the other way
      spray = (B.bats === 'L' ? -1 : 1) * (errMs / tw) * 48 + gauss(s) * 9;
    }
    const h = ev * Math.cos(la * rad);
    return { ev, la, spray, vx: h * Math.sin(spray * rad), vy: h * Math.cos(spray * rad), vz: ev * Math.sin(la * rad) };
  }

  // bat.at is the tick the bat meets the ball (or misses it); the swing starts SWING_T ticks before
  function swing(s) {
    const bat = s.bat, t = s.tick;
    if (!bat.swung && bat.at > 0 && t >= bat.at - SWING_T) { bat.swung = true; emit(s, 'swing'); }
    if (bat.swung && !bat.done && t >= bat.at) {
      bat.done = true;
      const hit = contact(s, bat.err);
      if (hit) startPlay(s, hit);
      else emit(s, 'miss', s.bat.fb);
    }
  }

  // The bat is held out: a near miss goes foul, a square one rolls slowly into the infield.
  function bunt(s) {
    s.bat.swung = true;
    emit(s, 'bunt');
    const d = Math.hypot(s.bat.x - s.pitch.px, s.bat.y - s.pitch.py), rad = Math.PI / 180;
    if (d > BUNT_R) return;
    const foul = d > BUNT_R * 0.65, ev = foul ? 14 + rnd(s) * 6 : 8 + rnd(s) * 4, la = foul ? 30 + rnd(s) * 30 : -14 + rnd(s) * 10;
    const spray = foul ? (rnd(s) < 0.5 ? -1 : 1) * (55 + rnd(s) * 60) : (rnd(s) * 2 - 1) * 36, h = ev * Math.cos(la * rad);
    startPlay(s, { ev, la, spray, vx: h * Math.sin(spray * rad), vy: h * Math.cos(spray * rad), vz: ev * Math.sin(la * rad) });
  }

  function strikeout(s) {
    batLine(s, s.batter).k++;
    batLine(s, s.batter).ab++;
    batLine(s, s.batter).pa++;
    pitLine(s).k++;
    pitLine(s).outs++;
    s.outs++;
    s.paDone = true;
    emit(s, 'out', { kind: 'k', runner: s.batter, base: 0, outs: s.outs });
  }
  function score(s, i) {
    s.score[s.batSide]++;
    s.lines[s.batSide][s.lines[s.batSide].length - 1]++;
    batLine(s, i).r++;
    pitLine(s).r++;
    emit(s, 'run', { side: s.batSide, runner: i, score: s.score[s.batSide] });
  }
  function walk(s) {
    const st = batLine(s, s.batter);
    st.bb++;
    st.pa++;
    pitLine(s).bb++;
    s.paDone = true;
    emit(s, 'walk', { batter: s.batter });
    // push the chain of runners that the batter forces
    const on = [1, 2, 3].map(b => s.runners.find(q => q.from === b));
    for (let b = 3; b >= 1; b--) if (on.slice(0, b).every(Boolean)) Object.assign(on[b - 1], { from: b + 1, p: b + 1, target: b + 1, steal: false });
    s.runners = s.runners.filter(r => {
      if (r.p < 4) return true;
      score(s, r.i);
      st.rbi++;
      return false;
    });
    s.runners.push(newRunner(s, s.batter, 1));
    s.runners.forEach(place);
  }

  // A pitch that was not put in play.
  function called(s) {
    if (s.bat.swung || s.pitch.strike) {
      s.strikes++;
      emit(s, 'strike', { looking: !s.bat.swung, chase: s.bat.swung && !s.pitch.strike, strikes: s.strikes });
      if (s.strikes >= 3) strikeout(s);
    } else {
      s.balls++;
      emit(s, 'ball', { balls: s.balls });
      if (s.balls >= 4) walk(s);
    }
    if (s.outs >= 3) return toDead(s, DEAD_PA);
    if (s.runners.some(r => r.steal)) return startSteal(s);
    if (s.paDone) toDead(s, DEAD_PA);
    else startPitch(s);
  }

  function tFlight(s, c) {
    const p = s.pitch, t = s.tick;
    Object.assign(s.ball, pitchAt(p, (t - p.t0) / (p.t1 - p.t0)));
    // the pitch is in slow motion, so the runners are too
    if (Math.floor((t - p.t0 + 1) / FLIGHT_SLOW) > Math.floor((t - p.t0) / FLIGHT_SLOW)) moveRunners(s);
    // the middle infielder breaks for the bag as soon as a runner goes
    for (const r of s.runners) {
      if (!r.steal) continue;
      if (r.from < 3) moveTo(s.fielders[r.from === 1 ? 5 : 4], BASES[r.from + 1][0], BASES[r.from + 1][1]);
      // a steal of home is a race with the pitch itself: he is at the plate as it gets there
      else { r.p = Math.max(r.p, Math.min(HOME_AT, r.h0 + (HOME_AT - r.h0) * ((t - p.t0) / (p.t1 - p.t0)))); place(r); }
    }
    if (s.userBats) {
      aimMove(s.bat, s.ax, BAT_AIM);
      if (c.bunt && !s.bat.swung) s.bat.bunt = !s.bat.bunt;
      if (!s.bat.bunt && c.press && !s.bat.swung) { autoAim(s, 1); s.bat.at = t + SWING_T; s.bat.err = ((s.bat.at - p.tc) * DT * 1000) / FLIGHT_SLOW; }
    }
    if (s.bat.bunt) { if (t >= p.t1 && !s.bat.swung) { autoAim(s, 0.7); s.bat.done = true; bunt(s); } }
    else swing(s);
    if (s.phase === 'flight' && t >= p.t1 + LATE && (s.bat.done || !s.bat.swung)) called(s);
  }

  // ---- ball in play ----
  function ballStep(b) {
    let ev = 0;
    if (b.roll) {
      const v = Math.hypot(b.vx, b.vy), k = v > ROLL_DEC * DT ? (v - ROLL_DEC * DT) / v : 0;
      b.vx *= k;
      b.vy *= k;
    } else {
      const k = 1 - DRAG * Math.hypot(b.vx, b.vy, b.vz) * DT;
      b.vx *= k;
      b.vy *= k;
      b.vz = b.vz * k - G * DT;
      b.z += b.vz * DT;
      if (b.z <= 0) {
        b.z = 0;
        if (!b.landed) { b.landed = true; ev = EV_LAND; }
        b.vx *= SKID;
        b.vy *= SKID;
        b.vz *= -BOUNCE;
        if (b.vz < 1.2) { b.vz = 0; b.roll = true; }
      }
    }
    b.x += b.vx * DT;
    b.y += b.vy * DT;
    const r = Math.hypot(b.x, b.y), wall = fenceAt(b.x, b.y);
    if (r >= wall && !b.gone) {
      if (!b.landed && b.z > FENCE_H) return EV_OVER;
      const nx = b.x / r, ny = b.y / r, vn = b.vx * nx + b.vy * ny;
      if (vn > 0) { b.vx -= 1.35 * vn * nx; b.vy -= 1.35 * vn * ny; }
      b.x = nx * wall;
      b.y = ny * wall;
      b.landed = true;
      ev = EV_WALL;
    }
    return ev;
  }

  // Force plays, as the rule book has them (5.09(b)(6)): a runner has to leave his base when the batter becomes a runner and
  // every base behind him is taken. He is out when the ball is held on the base he is forced to before he touches it. The
  // force is off once a runner behind him is put out (or the ball is caught), and once he has touched that base; it is on
  // again if he then goes back off it toward the base he left. Everybody else has to be tagged, and so has he after that.
  function setForces(s) {
    let chain = !s.play.caught;
    for (let b = 0; b <= 3; b++) {
      const r = s.runners.find(q => q.from === b && !q.out);
      if (!r) { chain = false; continue; }
      if (!r.ret) r.forceTo = chain && r.p < b + 1 ? b + 1 : null;
    }
  }

  function newPlay(s, kind) {
    s.phase = 'play';
    roles(s);
    s.play = { kind, t0: s.tick, still: 0, sel: -1, chaser: 1, tx: 0, ty: 0, eta: s.tick, fly: false, land: null, cover: [null, null, null, null, null], fair: kind !== 'hit', caught: false, fc: false, lastOut: null, outsMade: 0, runs: [], xfer: 0, runTo: 0, want: 0 };
  }
  function startPlay(s, hit) {
    newPlay(s, 'hit');
    Object.assign(s.ball, { mode: 'hit', holder: -1, x: 0, y: CONTACT_Y, z: 0.9, vx: hit.vx, vy: hit.vy, vz: hit.vz, landed: false, roll: false });
    for (const r of s.runners) r.steal = false;
    const b = newRunner(s, s.batter, 0);
    b.target = 1;
    b.wait = BOX_WAIT;
    s.runners.push(b);
    setForces(s);
    emit(s, 'contact', { ev: hit.ev, la: hit.la, spray: hit.spray, ...s.bat.fb });
    plan(s);
  }
  function startSteal(s) {
    newPlay(s, 'steal');
    s.play.t0 -= 26;
    const c = s.fielders[1];
    Object.assign(s.ball, { mode: 'held', holder: 1, x: c.x, y: c.y, z: 1.2, landed: true });
    // how cleanly the catcher gets rid of it decides the close ones
    s.play.xfer = s.tick + POP + Math.floor(rnd(s) * POP_VAR);
    s.play.sel = 1;
    assign(s);
    // home: the catcher has the pitch and the runner is on top of him. Safe or out by the runner's legs, a left-hander's
    // back being turned to third, and luck; never better than even.
    const h = s.runners.find(r => r.steal && r.from === 3);
    if (h) {
      const P = pitcherOf(s), ok = rnd(s) < clamp(0.1 + (stat(s.teams[s.batSide].lineup[h.i], 'speed') - 50) * 0.004 + (P.throws === 'L' ? 0.06 : 0), 0.05, 0.5);
      if (ok) { h.p = h.target = h.reached = 4; h.scored = true; place(h); s.play.runs.push(h.i); } else putOut(s, h, 'tag');
    }
    if (s.userFields && s.runners.some(r => r.steal && live(r))) s.prompt = { kind: 'throw', until: s.assist.field ? s.tick + PROMPT : null };
  }

  // Who covers which base, given who is going for the ball.
  function assign(s) {
    const pl = s.play, taken = new Set([pl.chaser]);
    const pref = { 4: [1, 0, 2], 1: [2, 3, 0], 3: [4, 5, 0], 2: pl.tx < 0 ? [3, 5] : [5, 3] };
    for (const b of [4, 1, 3, 2]) {
      const n = pref[b].find(k => !taken.has(k));
      pl.cover[b] = n === undefined ? null : n;
      taken.add(n);
    }
  }

  // Runs the ball ahead of time and finds where each fielder could first meet it; the earliest one chases.
  function plan(s) {
    const pl = s.play, t = s.tick, b = { ...s.ball }, meet = s.fielders.map(() => null);
    let k = 0, open = meet.length, fair = pl.fair;
    pl.land = null;
    for (; k < 700 && open; k++) {
      if (b.z <= CATCH_H && t + k >= pl.t0 + 5) {
        s.fielders.forEach((f, n) => {
          if (meet[n]) return;
          const free = Math.max(0, t + k - Math.max(t, pl.t0 + f.react));
          if (Math.hypot(f.x - b.x, f.y - b.y) - f.reach <= f.spd * DT * free) { meet[n] = { k, x: b.x, y: b.y, fly: !b.landed }; open--; }
        });
      }
      const ev = ballStep(b);
      if (ev === EV_LAND) pl.land = { x: b.x, y: b.y };
      // over the fence or foul: nothing left to field
      if (ev === EV_OVER || (ev && !fair && Math.abs(b.x) > b.y) || (b.roll && !b.vx && !b.vy)) break;
      if (ev) fair = true;
    }
    s.fielders.forEach((f, n) => {
      if (!meet[n]) meet[n] = { k: k + Math.round(Math.hypot(f.x - b.x, f.y - b.y) / f.spd / DT), x: b.x, y: b.y, fly: false };
    });
    let best = 0;
    meet.forEach((m, n) => { if (m.k < meet[best].k) best = n; });
    // keep the current chaser unless somebody is clearly quicker, so two fielders do not swap back and forth
    const first = t === pl.t0, keep = !first && meet[pl.chaser].k <= meet[best].k + 15;
    if (!keep) pl.chaser = best;
    const m = meet[pl.chaser];
    Object.assign(pl, { tx: m.x, ty: m.y, eta: t + m.k, fly: m.fly, sel: pl.chaser });
    if (!keep) assign(s);
  }

  function moveTo(f, x, y) {
    const dx = x - f.x, dy = y - f.y, d = Math.hypot(dx, dy), stepLen = f.spd * DT;
    if (d <= stepLen) { f.x = x; f.y = y; } else { f.x += (dx / d) * stepLen; f.y += (dy / d) * stepLen; }
  }
  function moveFielders(s) {
    const pl = s.play, b = s.ball, manual = s.userFields && !s.assist.field, ax = s.ax;
    s.fielders.forEach((f, n) => {
      const mine = b.mode === 'held' ? n === b.holder : b.mode === 'hit' && n === pl.chaser;
      if (mine && manual) {
        const len = Math.max(1, Math.hypot(ax.dx, ax.dy));
        if (ax.dx || ax.dy) pl.runTo = 0;
        f.x += (ax.dx / len) * f.spd * DT;
        f.y += (ax.dy / len) * f.spd * DT;
      }
      if (n === b.holder) { if (pl.runTo) moveTo(f, BASES[pl.runTo][0], BASES[pl.runTo][1]); return; }
      if (s.tick < pl.t0 + f.react || (mine && manual)) return;
      const base = pl.cover.indexOf(n);
      if (mine) moveTo(f, pl.tx, pl.ty);
      else if (base > 0) moveTo(f, BASES[base][0], BASES[base][1]);
      else if (n >= 6 && Math.hypot(f.x - pl.tx, f.y - pl.ty) > 8) moveTo(f, pl.tx, pl.ty);
    });
  }

  function putOut(s, r, kind) {
    const pl = s.play;
    r.out = true;
    s.outs++;
    pitLine(s).outs++;
    pl.lastOut = kind;
    pl.outsMade++;
    if (kind === 'force' && r.from !== 0) pl.fc = true;
    emit(s, 'out', { kind, runner: r.i, batter: r.from === 0, base: kind === 'fly' ? 0 : r.forceTo != null ? r.forceTo : Math.round(r.target), outs: s.outs });
    setForces(s);
  }

  function take(s, n) {
    const pl = s.play, b = s.ball, fly = b.mode === 'hit' && !b.landed, f = s.fielders[n];
    Object.assign(b, { mode: 'held', holder: n, x: f.x, y: f.y, z: 1.2, vx: 0, vy: 0, vz: 0, landed: true, roll: false });
    Object.assign(pl, { xfer: s.tick + (n >= 6 ? XFER_OF : XFER), tagAt: s.tick + TAG_T, runTo: 0, want: 0, sel: n });
    emit(s, fly ? 'catch' : 'field', { fielder: n });
    if (fly) {
      pl.caught = true;
      for (const r of s.runners) {
        if (!live(r)) continue;
        if (r.from === 0) { putOut(s, r, 'fly'); continue; }
        r.forceTo = null;
        if (r.p !== r.from) Object.assign(r, { ret: true, forceTo: r.from, target: r.from, wait: 0 });
      }
    }
    if (s.userFields) s.prompt = { kind: 'throw', until: s.assist.field ? s.tick + PROMPT : null };
  }

  function throwTo(s, base) {
    const b = s.ball, h = s.fielders[b.holder], d = dist(h, BASES[base]);
    emit(s, 'throw', { fielder: b.holder, base });
    Object.assign(b, { mode: 'throw', holder: -1, to: base, fx: h.x, fy: h.y, t0: s.tick, t1: s.tick + Math.max(1, Math.ceil(throwTime(d, h.thr) / DT)) });
    s.play.sel = -1;
    s.prompt = null;
  }

  // Seconds until the ball could be at a base, as a runner would judge it (he does not know the arm).
  function ballEta(s, base) {
    const pl = s.play, b = s.ball, at = BASES[base], wait = XFER * DT;
    if (b.mode === 'held') {
      const d = dist(s.fielders[b.holder], at);
      return d <= 1 ? 0 : Math.max(0, pl.xfer - s.tick) * DT + throwTime(d, THR_AVG);
    }
    if (b.mode === 'throw') {
      const rem = (b.t1 - s.tick) * DT;
      return b.to === base ? rem : rem + wait + throwTime(Math.hypot(BASES[b.to][0] - at[0], BASES[b.to][1] - at[1]), THR_AVG);
    }
    return Math.max(0, pl.eta - s.tick) * DT + (pl.chaser >= 6 ? XFER_OF : XFER) * DT + throwTime(Math.hypot(pl.tx - at[0], pl.ty - at[1]), THR_AVG);
  }

  // Where the fielder with the ball should go with it: { base, run } or null to hold.
  function fieldChoice(s) {
    const pl = s.play, n = s.ball.holder, h = s.fielders[n];
    let best = null, trail = 9;
    for (const r of s.runners) {
      if (!live(r)) continue;
      const base = r.forceTo != null ? r.forceTo : r.target;
      if (base === r.p) continue;
      trail = Math.min(trail, Math.round(r.target));
      const d = dist(h, BASES[base]), c = pl.cover[base];
      const tRun = d / h.spd, tThr = c == null ? Infinity : Math.max(throwTime(d, h.thr), dist(s.fielders[c], BASES[base]) / s.fielders[c].spd);
      const margin = Math.abs(base - r.p) * BASE / r.spd + r.wait * DT - Math.min(tRun, tThr);
      // a man stealing is always worth a throw, anything else only when the out is there
      if (margin < (r.steal ? -0.5 : 0.06)) continue;
      const cand = { base, run: tRun <= tThr, margin };
      // lead runner first unless it is too close to call; with two out just take the surest one
      const better = !best || (s.outs < 2 && margin > 0.2 && best.margin > 0.2 ? base > best.base : margin > best.margin);
      if (better) best = cand;
    }
    if (best) return best;
    // nobody to get: from the outfield, throw ahead of the last runner so he cannot take another base
    const ahead = Math.min(4, trail + 1);
    return trail < 9 && pl.cover[ahead] != null && dist(h, BASES[ahead]) > 30 ? { base: ahead, run: false } : null;
  }

  function holderAct(s, c) {
    const pl = s.play, b = s.ball, h = s.fielders[b.holder];
    Object.assign(b, { x: h.x, y: h.y });
    if (s.userFields && Number.isInteger(c.throw) && c.throw >= 1 && c.throw <= 4) pl.want = c.throw;
    if (s.tick < pl.xfer) return;
    const ai = !s.userFields || (s.assist.field && (!s.prompt || s.tick >= s.prompt.until));
    if (!pl.want && !ai) return;
    const ch = pl.want ? { base: pl.want, run: pl.cover[pl.want] == null } : fieldChoice(s);
    pl.want = 0;
    pl.runTo = ch && ch.run ? ch.base : 0;
    if (ch && !ch.run && dist(h, BASES[ch.base]) > 1) throwTo(s, ch.base);
  }

  function ballAct(s) {
    const pl = s.play, b = s.ball, t = s.tick;
    if (b.mode === 'hit') {
      const ev = ballStep(b), fair = Math.abs(b.x) <= b.y;
      if (ev === EV_OVER) return fair ? homeRun(s) : foul(s);
      if (ev && !pl.fair) { if (!fair) return foul(s); pl.fair = true; }
      if (!b.landed && (b.y < -12 || Math.abs(b.x) > b.y + 45)) return foul(s);
      if ((t - pl.t0) % 10 === 0) plan(s);
    } else if (b.mode === 'throw') {
      const u = (t - b.t0) / (b.t1 - b.t0), at = BASES[b.to];
      Object.assign(b, { x: b.fx + (at[0] - b.fx) * u, y: b.fy + (at[1] - b.fy) * u, z: 1.4 + 6 * u * (1 - u) });
      if (t < b.t1) return;
      const n = pl.cover[b.to], f = s.fielders[n];
      if (f && dist(f, at) <= 5) { f.x = at[0]; f.y = at[1]; take(s, n); } else {
        // nobody home: the throw dies at the bag and somebody has to fetch it
        Object.assign(b, { mode: 'hit', x: at[0], y: at[1], z: 0, vx: 0, vy: 0, vz: 0, landed: true, roll: true });
        plan(s);
      }
    }
  }

  function pickup(s) {
    const pl = s.play, b = s.ball;
    if (b.mode !== 'hit' || s.tick < pl.t0 + 5 || b.z > CATCH_H) return;
    const near = n => Math.hypot(s.fielders[n].x - b.x, s.fielders[n].y - b.y) <= s.fielders[n].reach;
    const n = near(pl.chaser) ? pl.chaser : s.fielders.findIndex((f, k) => near(k));
    if (n >= 0) take(s, n);
  }

  // ---- baserunning ----
  const flyPending = s => s.ball.mode === 'hit' && !s.ball.landed && s.play.fly && s.outs < 2;
  const blocked = (s, r, base) => base < 4 && s.runners.some(q => q !== r && live(q) && Math.floor(q.target) === base);
  function send(r, base) {
    if (r.p === r.target) r.wait = Math.max(r.wait, START);
    r.target = base;
  }
  function userRun(s, c, hold) {
    for (const r of s.runners) {
      if (!live(r)) continue;
      const next = Math.floor(r.target) + 1;
      if ((c.run === 'go' || c.go === r.from) && r.target <= r.p && !r.ret && next <= 4 && !blocked(s, r, next)) send(r, next);
      else if ((c.run === 'back' || c.back === r.from) && r.target > r.p && (r.forceTo == null || hold) && r.target - 1 >= Math.max(1, r.from) && !blocked(s, r, r.target - 1)) r.target--;
    }
  }
  function runnerAuto(s, r, full, hold) {
    if (!live(r) || r.ret) return;
    // off the base with a lead, standing or drifting back: free to break either way
    const base = Math.floor(r.p), next = base + 1, lead = r.p !== base && r.target <= r.p && base === r.from;
    if (r.p !== r.target && !lead) return;
    if (r.forceTo != null && r.forceTo > r.p) {
      if (!hold || r.from === 0) return send(r, r.forceTo);
    } else if (full && !hold && base >= 1 && next <= 4 && s.play.kind !== 'steal' && !blocked(s, r, next)) {
      if (((next - r.p) * BASE) / r.spd + START * DT + RUN_MARGIN < ballEta(s, next)) return send(r, next);
    }
    if (lead) r.target = base;
  }
  function moveRunners(s) {
    for (const r of s.runners) {
      if (!live(r) || r.p === r.target) continue;
      if (r.wait > 0) { r.wait--; continue; }
      const stepLen = (r.spd * DT) / BASE, gap = r.target - r.p;
      if (Math.abs(gap) > stepLen) { r.p += Math.sign(gap) * stepLen; place(r); continue; }
      // the man who broke for home with the pitch stops a step short until it is caught, or while it is in the air off the bat
      if (r.target === 4 && r.h0 != null && (!s.play || (s.ball.mode === 'hit' && !s.ball.landed))) continue;
      r.p = r.target;
      place(r);
      r.reached = Math.max(r.reached, r.p);
      if (r.forceTo === r.p) { r.forceTo = null; r.ret = false; }
      if (r.p === 4) { r.scored = true; s.play.runs.push(r.i); }
    }
  }

  // A force (and a runner who left early on a caught fly) only needs the ball on the base. A tag is on the runner himself,
  // off his base, and the glove takes a moment to get there after the catch.
  function tagOuts(s) {
    const h = s.fielders[s.ball.holder];
    setForces(s);
    for (const r of s.runners) {
      if (!live(r) || s.outs >= 3) continue;
      if (r.forceTo != null && dist(h, BASES[r.forceTo]) <= 1) putOut(s, r, r.ret ? 'appeal' : 'force');
      else if (!Number.isInteger(r.p) && s.tick >= (s.play.tagAt || 0) && Math.hypot(h.x - r.x, h.y - r.y) <= TAG_R) putOut(s, r, 'tag');
    }
  }

  function tPlay(s, c) {
    const pl = s.play, b = s.ball;
    ballAct(s);
    if (s.phase !== 'play') return;
    moveFielders(s);
    pickup(s);
    if (b.mode === 'held' && s.outs < 3) holderAct(s, c);
    const hold = flyPending(s), full = !s.userBats || s.assist.run;
    if (!full) userRun(s, c, hold);
    for (const r of [...s.runners].sort((a, z) => z.p - a.p)) runnerAuto(s, r, full, hold);
    moveRunners(s);
    if (b.mode === 'held') tagOuts(s);
    if (s.outs >= 3) return endPlay(s);
    const busy = b.mode === 'throw' || (b.mode === 'hit' && !b.landed) || s.runners.some(r => live(r) && r.p !== r.target);
    pl.still = busy ? 0 : pl.still + 1;
    if (s.tick - pl.t0 > PLAY_CAP) {
      // safety net: whoever is still between bases gets where he was going
      for (const r of s.runners) if (live(r) && r.p !== r.target) { r.p = r.target; r.reached = Math.max(r.reached, r.p); if (r.p === 4) { r.scored = true; pl.runs.push(r.i); } }
      return endPlay(s);
    }
    if (pl.still >= (s.fast ? 2 : STILL)) endPlay(s);
  }

  function homeRun(s) {
    for (const r of s.runners) if (live(r)) { r.scored = true; r.reached = 4; s.play.runs.push(r.i); }
    s.ball.gone = true;
    // where it would have come down, drag left out: a few metres generous, as these numbers are
    const b = s.ball, tf = (b.vz + Math.sqrt(b.vz * b.vz + 2 * G * Math.max(0, b.z))) / G;
    emit(s, 'hr', { batter: s.batter, dist: Math.round(Math.hypot(b.x + b.vx * tf * 0.9, b.y + b.vy * tf * 0.9)) });
    endPlay(s);
  }

  function foul(s) {
    if (s.strikes < 2) s.strikes++;
    emit(s, 'foul', { strikes: s.strikes });
    s.runners = s.runners.filter(r => r.from !== 0);
    for (const r of s.runners) { Object.assign(r, { p: r.from, target: r.from, wait: 0, reached: r.from, forceTo: null, ret: false, steal: false }); place(r); }
    s.ball.mode = 'dead';
    toDead(s, DEAD_FOUL);
  }

  function endPlay(s) {
    const pl = s.play, pit = pitLine(s), b = s.runners.find(r => r.from === 0);
    // nothing scores when the third out is the batter before first, a caught fly or a force
    const runs = s.outs >= 3 && (pl.lastOut === 'fly' || pl.lastOut === 'force') ? [] : pl.runs;
    for (const i of runs) score(s, i);
    if (b) {
      const st = batLine(s, b.i), sacFly = pl.caught && runs.length > 0;
      st.pa++;
      if (!sacFly) st.ab++;
      if (pl.outsMade < 2) st.rbi += runs.length;
      // a high fly can be caught after the batter has rounded first
      const bases = pl.caught ? 0 : b.reached;
      if (bases && pl.fc) emit(s, 'fc', { batter: b.i });
      else if (bases) {
        st.h++;
        pit.h++;
        const key = [null, null, 'd', 't', 'hr'][b.reached];
        if (key) st[key]++;
        if (b.reached === 4) pit.hr++;
        emit(s, 'hit', { bases: b.reached, batter: b.i });
      }
      s.paDone = true;
    }
    for (const r of s.runners) {
      if (!r.steal) continue;
      const ok = !r.out && r.p === r.from + 1;
      if (ok) batLine(s, r.i).sb++;
      emit(s, 'steal', { runner: r.i, base: r.from + 1, ok });
    }
    s.runners = s.runners.filter(live).map(r => newRunner(s, r.i, Math.round(r.p)));
    syncBases(s);
    s.prompt = null;
    toDead(s, DEAD_PA);
  }

  // ---- between plays ----
  function toDead(s, ticks) {
    s.phase = 'dead';
    roles(s);
    s.deadUntil = s.tick + (s.fast ? 1 : ticks);
  }
  function finish(s) {
    const h = s.score.home, a = s.score.away, winner = h > a ? 'home' : a > h ? 'away' : 'draw';
    s.phase = 'final';
    s.result = { winner };
    s.acc = 0;
    s.wait = null;
    emit(s, 'final', { home: h, away: a, winner });
  }
  function endHalf(s) {
    const last = s.inning >= s.innings, h = s.score.home, a = s.score.away;
    if (s.top) {
      if (last && h > a) return finish(s);
      s.top = false;
    } else {
      // tied after regulation: at most two extra innings, then a draw
      if (last && (h !== a || s.inning >= s.innings + 2)) return finish(s);
      s.top = true;
      s.inning++;
    }
    startHalf(s);
  }
  function tDead(s) {
    if (s.ball.mode === 'hit') ballStep(s.ball);
    if (s.tick < s.deadUntil) return;
    if (s.paDone) s.order[s.batSide] = (s.order[s.batSide] + 1) % s.teams[s.batSide].lineup.length;
    if (!s.top && s.inning >= s.innings && s.score.home > s.score.away) return finish(s);
    if (s.outs >= 3) return endHalf(s);
    if (s.paDone) startPA(s);
    else startPitch(s);
  }

  function tick(s) {
    const c = s.cmd;
    s.cmd = {};
    if (s.phase === 'pitch') tPitch(s, c);
    else if (s.phase === 'flight') tFlight(s, c);
    else if (s.phase === 'play') tPlay(s, c);
    else tDead(s);
    s.tick++;
  }

  function step(s, input, dtMs) {
    const num = v => (Number.isFinite(v) ? clamp(v, -1, 1) : 0), inp = input || {};
    if (s.phase === 'final') return s;
    if (!s.pvp) {
      for (const k of CMDS) if (inp[k] != null && inp[k] !== false) s.cmd[k] = inp[k];
      const aim = inp.aim && Number.isFinite(inp.aim.x) && Number.isFinite(inp.aim.y) ? { x: inp.aim.x, y: inp.aim.y } : null;
      s.ax = { dx: num(inp.dx), dy: num(inp.dy), aim };
    }
    s.acc += Math.round(clamp(dtMs || 0, 0, 1000) * 1000);
    while (s.acc >= TICK_US && s.phase !== 'final') {
      s.acc -= TICK_US;
      if (!s.wait) tick(s);
      else if (++s.waited >= WAIT_TICKS) (s.wait === 'pitch' ? pitchCommand : batCommand)(s, null);
    }
    // a finished game is the same state however the time was fed in
    if (s.phase === 'final') s.acc = 0;
    return s;
  }

  // { final, winner, innings (played), score, lines, userSide,
  //   batting: { home: [{ id, name, pa, ab, h, d, t, hr, rbi, r, bb, k, sb }], away },
  //   pitching: { home: [{ id, name, np, outs, h, r, k, bb, hr }], away },
  //   teams: { home: { runs, hits, homeRuns, walksDrawn, strikeouts, steals, atBats, strikeoutsPitched,
  //                    walksAllowed, pitches }, away } }
  function summary(s) {
    const rows = (side, key, list) => list.map((p, i) => ({ id: p.id, name: p.name, ...s.box[side][key][i] }));
    // spent: how much of a rested arm the outing used up (1 = all of it)
    const arms = side => rows(side, 'pit', s.teams[side].pitchers).map((r, i) => ({ ...r, spent: armUse(r) / fullArm(s, s.teams[side].pitchers[i]) }));
    const sum = (list, k) => list.reduce((a, x) => a + x[k], 0);
    const out = { final: s.phase === 'final', winner: s.result ? s.result.winner : null, innings: s.inning, score: { ...s.score }, lines: { home: [...s.lines.home], away: [...s.lines.away] }, userSide: s.user, batting: {}, pitching: {}, teams: {} };
    for (const side of ['home', 'away']) {
      // those who came off the bench are marked sub, those who left the game come after the nine
      out.batting[side] = rows(side, 'bat', s.teams[side].lineup).map(r => (s.box[side].subIn.includes(r.id) ? { ...r, sub: true } : r)).concat(s.box[side].gone.map(g => ({ ...g, left: true })));
      out.pitching[side] = arms(side);
    }
    for (const side of ['home', 'away']) {
      const b = out.batting[side], p = out.pitching[side];
      out.teams[side] = { runs: s.score[side], hits: sum(b, 'h'), homeRuns: sum(b, 'hr'), walksDrawn: sum(b, 'bb'), strikeouts: sum(b, 'k'), steals: sum(b, 'sb'), atBats: sum(b, 'ab'), strikeoutsPitched: sum(p, 'k'), walksAllowed: sum(p, 'bb'), pitches: sum(p, 'np') };
    }
    return out;
  }

  // ponytail: league games run the full engine without waits (same scoring by construction, a few ms each);
  // swap in a stat-only model if a season ever needs thousands of games at once.
  function simulate(home, away, innings, seed) {
    const s = create({ home, away, innings, seed, auto: true, fast: true });
    while (s.phase !== 'final') tick(s);
    return summary(s);
  }

  const snapshot = s => JSON.parse(JSON.stringify(s));

  const api = { FLIGHT_SLOW, DT_MS: DT * 1000, BASES, ZONE, PLATE, BALL_R, RELEASE, PITCHES, POS, HOME_POS, BASE, RUBBER, FENCE_H, WAIT_TICKS, prepLeft, create, step, setControl, keyMoment: s => s.key, changePitcher, pitchCommand, batCommand, stealCommand, snapshot, restore: snapshot, summary, simulate, pitchAt, aimFor, substitute, stamina, runnerXY, fenceAt, fatigue, breakOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BBRules = api;
})(typeof window !== 'undefined' ? window : globalThis);
