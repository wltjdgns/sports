(function (root) {
  const SPORTS = ['golf', 'kick', 'hoop', 'bat'];
  const LOWER_IS_BETTER = { golf: true };
  const fresh = () => ({ golf: { best: null, plays: 0 }, kick: { best: null, plays: 0 }, hoop: { best: null, plays: 0 }, bat: { best: null, plays: 0 } });

  const better = (sport, a, b) => b === null || (LOWER_IS_BETTER[sport] ? a < b : a > b);

  // Every finished round counts as a play; the best only moves for rounds played without a help.
  function applyResult(p, r) {
    const cur = p[r.sport];
    if (!cur) return p;
    const best = !r.helped && better(r.sport, r.score, cur.best) ? r.score : cur.best;
    return { ...p, [r.sport]: { best, plays: cur.plays + 1 } };
  }
  const isNewBest = (p, r) => !r.helped && !!p[r.sport] && better(r.sport, r.score, p[r.sport].best);

  const int = (v, lo, hi, dflt) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.floor(v))) : dflt);
  function normalize(x) {
    const o = x && typeof x === 'object' && !Array.isArray(x) ? x : {};
    const out = {};
    for (const k of SPORTS) {
      const e = o[k] && typeof o[k] === 'object' ? o[k] : {};
      out[k] = { best: int(e.best, 0, 1e7, null), plays: int(e.plays, 0, Number.MAX_SAFE_INTEGER, 0) };
    }
    return out;
  }

  const api = { SPORTS, fresh, applyResult, isNewBest, normalize };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SportsProgress = api;
})(typeof window !== 'undefined' ? window : globalThis);
