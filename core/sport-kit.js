// Shared by the four sports: fixed 120 Hz steps fed from wall-clock frames, inputs stamped with the tick they happened at,
// and a seeded random source. Same inputs at the same ticks give the same game however the frames are chunked.
(function (root) {
  'use strict';
  const HZ = 120, DT = 1 / HZ, DT_MS = 1000 / HZ, MAX_FRAME_MS = 250;

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // A fresh source per event (kick n, pitch n), so what one event draws never shifts another.
  const rngFor = (seed, n) => rng((Math.imul(seed >>> 0, 2654435761) ^ Math.imul(n + 1, 40503)) >>> 0);

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  function loop(core, state) {
    return { core, state, acc: 0, queue: [], log: [] };
  }
  function push(L, input, tick) {
    const at = Math.max(L.state.tick, tick == null ? L.state.tick : tick);
    let i = L.queue.length;
    while (i > 0 && L.queue[i - 1].tick > at) i--;
    L.queue.splice(i, 0, { tick: at, input });
  }
  function stepOnce(L) {
    const s = L.state;
    if (L.core.done(s)) return;
    while (L.queue.length && L.queue[0].tick <= s.tick) {
      const q = L.queue.shift();
      if (L.core.input(s, q.input)) L.log.push({ tick: s.tick, input: q.input });
    }
    L.core.step(s);
  }
  // Feeds one frame of wall time; long frames (a busy or hidden tab) are capped so the game never races ahead.
  function advance(L, ms) {
    L.acc += clamp(ms, 0, MAX_FRAME_MS);
    let n = 0;
    while (L.acc >= DT_MS - 1e-6) { L.acc -= DT_MS; stepOnce(L); n++; }
    return n;
  }
  // The tick an event at wall time `at` belongs to, given the wall time of the frame that last advanced the loop.
  const tickAt = (L, at, frameAt) => L.state.tick + Math.max(0, Math.floor((at - frameAt + L.acc) / DT_MS));

  // Applies a logged input list to a fresh state step by step (the reference the page must match).
  function replay(core, state, log, maxTicks) {
    let k = 0;
    for (let n = 0; n < maxTicks && !core.done(state); n++) {
      while (k < log.length && log[k].tick <= state.tick) core.input(state, log[k++].input);
      core.step(state);
    }
    return state;
  }

  const api = { HZ, DT, DT_MS, MAX_FRAME_MS, rng, rngFor, clamp, loop, push, advance, tickAt, replay };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SportKit = api;
})(typeof window !== 'undefined' ? window : globalThis);
