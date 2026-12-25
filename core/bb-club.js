(function (root) {
  const VERSION = 2;
  const POSITIONS = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'];
  // stamina: how slowly a batter tires over a run of games and how fast he comes back (for a pitcher, how long the arm lasts)
  const BAT6 = ['contact', 'power', 'eye', 'speed', 'field', 'arm'], BAT_STATS = BAT6.concat('stamina');
  // Squad: nine in the order, BENCH more on the bench (pos 'BN'), ROTATION starters and the rest of the pitchers in the bullpen.
  // club.pitchers[0] starts the next game, [1..ROTATION-1] follow in turn, everyone after that is a reliever.
  const BENCH = 4, ROTATION = 4, PITCHERS = 8;
  // Five leagues, 0 the lowest. Opponents sit at a fixed level in each, and every payment is multiplied so that one season
  // buys the regulars about two or three points at that level.
  const LEAGUES = [38, 50, 63, 77, 91], LEAGUE_PAY = [6, 10, 17, 26, 38], PROMOTE_RANK = 2;
  const COUPON_COINS = 1;
  const PITCH_STATS = ['velo', 'control', 'stuff', 'stamina'];
  const PITCH_TYPES = ['fast', 'slider', 'curve', 'change'];
  // Learned with funds only; new players never start with these.
  const EXTRA_PITCHES = ['cutter', 'sinker', 'fork', 'sweeper', 'knuckle'], ALL_PITCHES = PITCH_TYPES.concat(EXTRA_PITCHES);
  const INNINGS = [3, 6, 9];
  const MAX_FUNDS = 9999999, MAX_STAT = 150;
  const COIN_VALUE = 50;
  const START_FUNDS = 300;
  const GAME_DAYS = 12;
  const RANK_BONUS = [600, 400, 300, 200, 120, 80, 50];
  const REWARD = { base: 80, win: 140, draw: 60, loss: 20, hit: 8, homeRun: 25, strikeout: 6, walk: 4 };
  const DEFAULT_NAME = '우리 구단';
  const DEFAULT_COLORS = ['#1f6feb', '#ffffff'];

  const SURNAMES = ['김', '이', '박', '최', '정', '강', '조', '윤', '장', '임', '한', '오', '서', '신', '권', '황', '안', '송', '전', '홍'];
  const GIVEN = ['한결', '로운', '가람', '나루', '다온', '해찬', '하람', '태오', '이든', '라온', '누리', '마루', '솔찬', '단우', '시온', '예찬',
    '은솔', '도담', '미르', '아람', '한울', '찬솔', '슬찬', '다솔', '이안', '유찬', '서율', '지율', '도하', '태이', '은호', '재하',
    '윤슬', '하진', '도율', '해솔', '가온', '늘찬'];
  // Full names shared with real professional players, kept as hashes so this file names no real person.
  const BLOCKED = new Set([2535647772, 1627655835, 1019687439]);
  const PLACES = ['달빛골', '솔내', '구름재', '별마루', '은여울', '바람목', '새벽터', '물안개', '노을말', '꽃누리'];
  const NICKS = ['수달', '올빼미', '두루미', '반딧불', '도깨비', '고슴도치', '해오라기', '청설모', '산양', '딱따구리'];
  const AI_COLORS = [['#c0392b', '#fdf2e9'], ['#1e8449', '#fef9e7'], ['#6c3483', '#f4ecf7'], ['#d68910', '#1b2631'], ['#117a65', '#e8f8f5'],
    ['#2e4053', '#f7dc6f'], ['#a04000', '#fbeee6'], ['#1a5276', '#eaf2f8']];

  // Offsets from the team average, in BAT_STATS order, so positions feel different.
  const PROFILE = {
    C: [-3, 0, 2, -8, 4, 8], '1B': [0, 9, 0, -7, -2, -3], '2B': [3, -6, 2, 4, 5, -3], '3B': [0, 4, 0, -3, 0, 5], SS: [0, -5, 0, 6, 6, 3],
    LF: [2, 3, 0, 1, -3, -3], CF: [2, -4, 0, 9, 5, 0], RF: [0, 4, 0, 1, -2, 6], DH: [3, 10, 3, -6, -10, -6],
  };
  // In PITCH_STATS order: starters built to last, relievers who throw harder for less time. Index = the number in the id - 1.
  const SP = [0, 0, 0, 8], RP = [4, 0, 4, -12];
  const PITCHER_PROFILE = [SP, SP, RP, SP, SP, RP, RP, RP], PITCHER_ORDER = [0, 1, 3, 4, 2, 5, 6, 7];
  const RIGHT_ARM_ONLY = ['C', '2B', '3B', 'SS'];

  function hash(s) {
    let x = 2166136261;
    for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); }
    return x >>> 0;
  }
  const mix = (seed, tag) => hash(seed + ':' + tag);
  function prng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const pick = (rnd, arr) => arr[Math.floor(rnd() * arr.length)];
  function shuffle(rnd, arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const int = (v, lo, hi, dflt) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.floor(v))) : dflt);
  const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const isColor = (c) => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c);
  // Trimmed text of 1..max characters, or null.
  function text(v, max) {
    if (typeof v !== 'string') return null;
    const t = v.trim();
    const n = Array.from(t).length;
    return n >= 1 && n <= max ? t : null;
  }
  const shortOf = (name) => Array.from(name).slice(0, 2).join('');
  const isBlockedName = (name) => BLOCKED.has(hash(name));

  const rollStat = (rnd, mean) => int(Math.round(mean + (rnd() * 2 - 1) * 8), 1, 99, 1);

  // Looks only: height in cm, build, and which batting and pitching form the player uses. A player without them
  // (an older save, a computer team) gets values worked out from the id, so they stay the same every time.
  const BUILDS = ['slim', 'normal', 'big'], FORMS = 4, MIN_HEIGHT = 165, MAX_HEIGHT = 200;
  function withLook(p, raw) {
    let h = 7;
    for (const ch of p.id) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0;
    const r = raw || {};
    p.height = int(r.height, MIN_HEIGHT, MAX_HEIGHT, 172 + (h % 20));
    p.build = BUILDS.includes(r.build) ? r.build : BUILDS[(h >>> 5) % 3];
    p.batForm = int(r.batForm, 0, FORMS - 1, (h >>> 8) % FORMS);
    p.pitchForm = int(r.pitchForm, 0, FORMS - 1, (h >>> 11) % FORMS);
    return p;
  }
  function setLook(club, playerId, look) {
    const p = findPlayer(club, playerId);
    if (!p || !isObj(look)) return false;
    withLook(p, { ...p, ...look });
    return true;
  }

  // Makes players one at a time from rnd, with names and numbers nobody in `used` / outside `numbers` has.
  function maker(rnd, teamId, used, numbers) {
    const person = (id, pos) => {
      let name;
      do name = pick(rnd, SURNAMES) + pick(rnd, GIVEN); while (used.has(name) || isBlockedName(name));
      used.add(name);
      const leftArm = !RIGHT_ARM_ONLY.includes(pos) && rnd() < (pos === 'P' ? 0.25 : 0.2);
      return withLook({ id: teamId + '-' + id, name, number: numbers.pop(), bats: rnd() < 0.3 ? 'L' : 'R', throws: leftArm ? 'L' : 'R', pos, en: 100, up: 0 });
    };
    return {
      // n: the number in the id (1..9 the order, 10.. the bench); profile: offsets in BAT6 order
      batter(n, pos, base, profile) {
        const p = person('b' + n, pos);
        BAT6.forEach((s, k) => { p[s] = rollStat(rnd, base + (profile ? profile[k] : 0)); });
        PITCH_STATS.forEach((s) => { p[s] = 1; });
        // from the id, not from rnd, so the players a seed has always given stay exactly as they were
        p.stamina = rollStat(prng(hash(p.id + ':sta:' + base)), base);
        // through the loader, so a new player and a saved one are the same thing down to the order of the fields
        return loadPlayer(p, pos === 'BN' ? 'BN' : '');
      },
      pitcher(n, base) {
        const p = person('p' + n, 'P'), profile = PITCHER_PROFILE[n - 1];
        // Pitchers bat poorly whatever the team's level.
        BAT6.forEach((s) => { p[s] = rollStat(rnd, 15); });
        PITCH_STATS.forEach((s, k) => { p[s] = rollStat(rnd, base + profile[k]); });
        const extra = shuffle(rnd, PITCH_TYPES.slice(1)).slice(0, 1 + Math.floor(rnd() * 3));
        p.pitches = PITCH_TYPES.filter((t) => t === 'fast' || extra.includes(t));
        return loadPlayer(p, 'P');
      },
    };
  }
  function makePlayers(rnd, teamId, base) {
    const mk = maker(rnd, teamId, new Set(), shuffle(rnd, Array.from({ length: 99 }, (_, i) => i + 1)));
    const lineup = shuffle(rnd, POSITIONS).map((pos, i) => mk.batter(i + 1, pos, base, PROFILE[pos]));
    // the first three as they have always been, then the rest of the staff and the bench
    const arms = [1, 2, 3].map((n) => mk.pitcher(n, base));
    for (let n = 4; n <= PITCHERS; n++) arms.push(mk.pitcher(n, base));
    const bench = Array.from({ length: BENCH }, (_, i) => mk.batter(10 + i, 'BN', base - 3));
    return { lineup, bench, pitchers: PITCHER_ORDER.map((i) => arms[i]) };
  }
  // An older save has nine batters and three pitchers: the missing ones join at about the level of those already there.
  function fillRoster(t, seed) {
    const all = t.lineup.concat(t.pitchers, t.bench), rnd = prng(mix(seed, 'fill'));
    const taken = new Set(all.map((p) => p.number)), has = new Set(all.map((p) => p.id));
    const mk = maker(rnd, 'me', new Set(all.map((p) => p.name)), shuffle(rnd, Array.from({ length: 99 }, (_, i) => i + 1).filter((n) => !taken.has(n))));
    const level = (list, stats) => Math.round(list.reduce((a, p) => a + stats.reduce((b, s) => b + p[s], 0) / stats.length, 0) / list.length);
    const bb = Math.min(91, Math.max(20, level(t.lineup, BAT6) - 4)), pb = Math.min(91, Math.max(20, level(t.pitchers, ['velo', 'control', 'stuff']) - 2));
    const old = t.pitchers.length === 3;
    for (let n = 4; n <= PITCHERS && t.pitchers.length < PITCHERS; n++) if (!has.has('me-p' + n)) t.pitchers.push(mk.pitcher(n, pb));
    // two starters and a reliever become four and four, the old starter still first
    if (old && t.pitchers.length === PITCHERS) t.pitchers = PITCHER_ORDER.map((i) => t.pitchers[i]);
    for (let n = 10; t.bench.length < BENCH; n++) if (!has.has('me-b' + n)) t.bench.push(mk.batter(n, 'BN', bb));
  }

  // Logo: one of these icons, or '' for the short name in letters.
  const ICONS = ['dolphin', 'lion', 'tiger', 'dragon', 'mecha', 'mushroom', 'dino', 'bear', 'eagle', 'shark', 'wolf', 'rocket'];
  function setIcon(club, icon) {
    if (icon !== '' && !ICONS.includes(icon)) return false;
    club.icon = icon;
    return true;
  }

  function buildAi(seed, base, id, place, nick) {
    const rnd = prng(seed);
    const [color, color2] = pick(rnd, AI_COLORS);
    return { id, name: place + ' ' + nick, short: shortOf(place), color, color2, icon: ICONS[mix(seed, 'icon') % ICONS.length], ...makePlayers(rnd, id, base) };
  }
  // Event teams for friend matches: every player's own stats are exactly the tier. Only looks, hands and the pitch
  // list can be changed, and those changes (saved = { playerId: { bats, throws, height, build, batForm, pitchForm, pitches } })
  // are applied on top of the same generated roster every time.
  const EVENT_TIERS = [50, 80, 120];
  const EVENT_LOOK = { 50: ['#1e8449', 'mushroom'], 80: ['#1f6feb', 'dolphin'], 120: ['#c0392b', 'dragon'] };
  const pitchList = (list) => ['fast', ...ALL_PITCHES.slice(1).filter((x) => Array.isArray(list) && list.includes(x))];
  function eventTeam(tier, saved) {
    const t = EVENT_TIERS.includes(tier) ? tier : EVENT_TIERS[0], id = 'ev' + t, sv = isObj(saved) ? saved : {};
    const team = { id, name: '이벤트 ' + t, short: 'E' + t, color: EVENT_LOOK[t][0], color2: '#ffffff', icon: EVENT_LOOK[t][1], ...makePlayers(prng(mix(t, 'event')), id, 50) };
    for (const p of roster(team)) {
      (p.pos === 'P' ? PITCH_STATS : BAT_STATS).forEach((s) => { p[s] = t; });
      const o = sv[p.id];
      if (!isObj(o)) continue;
      if (o.bats === 'L' || o.bats === 'R') p.bats = o.bats;
      if (p.pos === 'P' && (o.throws === 'L' || o.throws === 'R')) p.throws = o.throws;
      withLook(p, { ...p, ...o });
      if (p.pos === 'P' && pitchList(o.pitches).length >= 2) p.pitches = pitchList(o.pitches);
    }
    return team;
  }
  const eventLook = (team) => Object.fromEntries(roster(team).map((p) => [p.id, { bats: p.bats, throws: p.throws, height: p.height, build: p.build, batForm: p.batForm, pitchForm: p.pitchForm, pitches: p.pitches.slice() }]));
  // Free choice of pitches (event teams): the fastball stays and there must be one more.
  function setPitches(team, playerId, list) {
    const p = findPlayer(team, playerId), next = pitchList(list);
    if (!p || p.pos !== 'P' || next.length < 2) return false;
    p.pitches = next;
    return true;
  }
  function setThrows(team, playerId, hand) {
    const p = findPlayer(team, playerId);
    if (!p || p.pos !== 'P' || (hand !== 'L' && hand !== 'R')) return false;
    p.throws = hand;
    return true;
  }

  function aiTeam(seed, tier) {
    const rnd = prng(mix(seed, 'name'));
    // Base is capped so the +-8 roll still fits under 99.
    return buildAi(seed, Math.min(38 + 2 * int(tier, 0, 99, 0), 91), 't' + (seed >>> 0), pick(rnd, PLACES), pick(rnd, NICKS));
  }

  // Double round robin of 7 teams by the circle method (the 8th slot is a bye). A round without my game is
  // folded into the next game day, so every team ends on 12 games while I play on each of the 12 days.
  function buildDays(rnd) {
    const order = shuffle(rnd, ['me', 'ai1', 'ai2', 'ai3', 'ai4', 'ai5', 'ai6', null]);
    const rest = order.slice(1);
    const days = [];
    let pending = [];
    for (let half = 0; half < 2; half++) {
      for (let r = 0; r < 7; r++) {
        const slots = [order[0], ...rest.slice(r), ...rest.slice(0, r)];
        const games = [];
        for (let i = 0; i < 4; i++) {
          const a = slots[i];
          const b = slots[7 - i];
          if (a === null || b === null) continue;
          // The second half mirrors the first with home and away swapped.
          const flip = ((r + i) % 2 === 1) !== (half === 1);
          games.push({ home: flip ? b : a, away: flip ? a : b, score: null });
        }
        const mine = games.find((g) => g.home === 'me' || g.away === 'me');
        if (!mine) { pending = pending.concat(games); continue; }
        days.push({ games: [mine, ...games.filter((g) => g !== mine), ...pending] });
        pending = [];
      }
    }
    days[days.length - 1].games.push(...pending);
    return days;
  }

  // lg: the league, 0..4. stats: every player's season line by id (see STAT_KEYS). paid: which of the three goals have been paid.
  function buildSeason(clubSeed, number, lg) {
    const seed = mix(clubSeed, 'season' + number);
    const rnd = prng(seed);
    const places = shuffle(rnd, PLACES);
    const nicks = shuffle(rnd, NICKS);
    const teams = [];
    for (let k = 0; k < 6; k++) teams.push(buildAi(mix(seed, 'team' + k), LEAGUES[lg], 'ai' + (k + 1), places[k], nicks[k]));
    return { number, lg, seed, day: 0, teams, days: buildDays(rnd), stats: {}, paid: [false, false, false] };
  }

  function newClub(seed, opts) {
    const o = isObj(opts) ? opts : {};
    const s = int(seed, 0, 4294967295, 0);
    const name = text(o.name, 10) || DEFAULT_NAME;
    return {
      id: 'me', seed: s, name, short: shortOf(name),
      color: isColor(o.color) ? o.color : DEFAULT_COLORS[0], color2: DEFAULT_COLORS[1], icon: ICONS.includes(o.icon) ? o.icon : '',
      ...makePlayers(prng(mix(s, 'club')), 'me', 40),
      funds: START_FUNDS,
      settings: { innings: 6, assist: { field: true, run: true } },
      season: buildSeason(s, 1, 0), history: [],
    };
  }

  const roster = (club) => club.lineup.concat(club.bench || [], club.pitchers);
  const findPlayer = (club, playerId) => roster(club).find((p) => p.id === playerId) || null;
  const upgradableStats = (player) => (player.pos === 'P' ? PITCH_STATS : BAT_STATS);

  // 124 at 40, 730 at 90: a 6-inning season pays about 3400, so roughly 18 points for a starting player.
  function upgradeCost(player, stat) {
    if (!isObj(player) || !upgradableStats(player).includes(stat)) return null;
    const v = player[stat];
    return v >= MAX_STAT ? null : v + Math.round((v * v * Math.sqrt(v)) / 120);
  }
  function upgrade(club, playerId, stat) {
    const p = findPlayer(club, playerId);
    const cost = p && upgradeCost(p, stat);
    if (!cost || club.funds < cost) return false;
    club.funds -= cost;
    p[stat] += 1;
    return true;
  }

  const learnablePitches = (player) => (isObj(player) && player.pos === 'P' ? ALL_PITCHES.filter((t) => !player.pitches.includes(t)) : []);
  // 2000 for the third pitch, 4500 for the fourth, up to 32000 for the ninth.
  const pitchCost = (player) => (learnablePitches(player).length ? 500 * player.pitches.length * player.pitches.length : null);
  function learnPitch(club, playerId, type) {
    const p = findPlayer(club, playerId), cost = p && pitchCost(p);
    if (!cost || !learnablePitches(p).includes(type) || club.funds < cost) return false;
    club.funds -= cost;
    p.pitches.push(type);
    return true;
  }
  // ponytail: developer code in plain sight, remove before PvP opens
  function cheat(club, code) {
    if (code !== 'FULLCOUNT-DEV') return false;
    club.funds = MAX_FUNDS;
    return true;
  }

  function rename(club, playerId, name) {
    const p = findPlayer(club, playerId);
    const t = text(name, 8);
    if (!p || !t) return false;
    p.name = t;
    return true;
  }
  function setNumber(club, playerId, number) {
    const p = findPlayer(club, playerId);
    if (!p || !Number.isInteger(number) || number < 0 || number > 99) return false;
    if (roster(club).some((q) => q !== p && q.number === number)) return false;
    p.number = number;
    return true;
  }
  function setBats(club, playerId, bats) {
    const p = findPlayer(club, playerId);
    if (!p || (bats !== 'L' && bats !== 'R')) return false;
    p.bats = bats;
    return true;
  }
  function setClubName(club, name) {
    const t = text(name, 10);
    if (!t) return false;
    club.name = t;
    club.short = shortOf(t);
    return true;
  }
  function setColors(club, color, color2) {
    if (!isColor(color) || !isColor(color2)) return false;
    club.color = color;
    club.color2 = color2;
    return true;
  }
  function swapLineup(club, i, j) {
    const ok = (k) => Number.isInteger(k) && k >= 0 && k < 9;
    if (!ok(i) || !ok(j)) return false;
    [club.lineup[i], club.lineup[j]] = [club.lineup[j], club.lineup[i]];
    return true;
  }
  // The next starter is whoever stands first in pitchers: he changes places with the one who stood there.
  function setStarter(club, playerId) {
    const i = club.pitchers.findIndex((p) => p.id === playerId);
    return i === 0 || movePitcher(club, playerId, -i);
  }
  // d places up (-) or down (+) the staff: across the line at ROTATION a starter becomes a reliever and the other way round.
  function movePitcher(club, playerId, d) {
    const i = club.pitchers.findIndex((p) => p.id === playerId), j = i + d;
    if (i < 0 || !Number.isInteger(d) || d === 0 || j < 0 || j >= club.pitchers.length) return false;
    [club.pitchers[i], club.pitchers[j]] = [club.pitchers[j], club.pitchers[i]];
    return true;
  }
  // A bench player takes a place in the order, and the position that goes with it; the other one sits down.
  function swapBench(club, lineupId, benchId) {
    const i = club.lineup.findIndex((p) => p.id === lineupId), j = club.bench.findIndex((p) => p.id === benchId);
    if (i < 0 || j < 0) return false;
    const out = club.lineup[i], inn = club.bench[j];
    inn.pos = out.pos;
    out.pos = 'BN';
    club.lineup[i] = inn;
    club.bench[j] = out;
    return true;
  }

  // The nine who would do best today, counting tiredness and condition: bench players change places with those in the
  // order for as long as a change helps. Returns how many changes it made.
  function bestLineup(club) {
    const worth = (p) => (BAT_STATS.reduce((a, s) => a + p[s], 0) / BAT_STATS.length) * formOf(club, p);
    for (let n = 0; ; n++) {
      let best = null;
      for (const a of club.lineup) for (const b of club.bench) { const gain = worth(b) - worth(a); if (gain > (best ? best.gain : 0.5)) best = { a, b, gain }; }
      if (!best || n >= 36) return n;
      swapBench(club, best.a.id, best.b.id);
    }
  }
  // the order the pitchers are used in: the starter, the bullpen, then the other starters
  const staffOrder = (list, k) => [list[k], ...list.slice(ROTATION), ...list.slice(0, ROTATION).filter((_, i) => i !== k)].filter(Boolean);

  // ---- energy and condition ----
  // p.en: 0..100, what is left in the legs or the arm from one game to the next. Condition: how he feels today, -2..2,
  // new every game day and the same however often it is asked (p.up: the day a coupon made it the best).
  const dayKey = (club) => club.season.number * 100 + club.season.day;
  const energy = (p) => (Number.isFinite(p.en) ? p.en : 100);
  function condition(club, p) {
    if (p.up === dayKey(club)) return 2;
    const r = mix(club.seed, 'cond' + dayKey(club) + p.id) % 100;
    return r < 10 ? -2 : r < 30 ? -1 : r < 70 ? 0 : r < 90 ? 1 : 2;
  }
  // What the engine multiplies every stat by: 5% a step of condition, and a batter under 70 energy loses up to 40%.
  // (A pitcher's energy is the arm he starts the game with, see matchTeam.)
  function formOf(club, p) {
    const e = energy(p);
    return (1 + 0.05 * condition(club, p)) * (p.pos === 'P' || e >= 70 ? 1 : 1 - (0.4 * (70 - e)) / 70);
  }
  // The side as it takes the field today. Mine: the first pitcher starts, then the bullpen with the freshest first (that is the
  // order the computer brings them in), then the other starters. Theirs: the starters take turns by game day.
  function matchTeam(club, team) {
    const mine = team.id === 'me', k = mine ? 0 : club.season.day % ROTATION;
    // line: his season so far, for the card shown as he comes up
    const f = (p) => ({ ...p, form: formOf(club, p), fresh: mine && p.pos === 'P' ? energy(p) / 100 : 1, line: lineOf(club, p.id) });
    const rot = team.pitchers.slice(0, ROTATION), pen = team.pitchers.slice(ROTATION);
    if (mine) pen.sort((a, b) => energy(b) - energy(a));
    const arms = [rot[k], ...pen, ...rot.filter((_, i) => i !== k)].filter(Boolean);
    return { ...team, lineup: team.lineup.map(f), bench: (team.bench || []).map(f), pitchers: arms.map(f) };
  }
  // Coupons, paid for in hub coins by whoever calls: all the energy back at once / the best condition for today.
  function restNow(club, playerId) {
    const p = findPlayer(club, playerId);
    if (!p || energy(p) >= 100) return false;
    p.en = 100;
    return true;
  }
  function pepUp(club, playerId) {
    const p = findPlayer(club, playerId);
    if (!p || condition(club, p) >= 2) return false;
    p.up = dayKey(club);
    return true;
  }
  // What a game day does to the squad. played: { id: 1 (the whole game) | 0.5 (came in or went out part way) } for batters,
  // spent: { id: share of a rested arm used } for pitchers. A stronger stamina tires less and comes back faster.
  const POS_COST = { C: 10, '2B': 7, SS: 7, CF: 7, '1B': 6, '3B': 6, LF: 6, RF: 6, DH: 4, BN: 6 };
  function tire(club, played, spent) {
    for (const p of roster(club)) {
      const e = energy(p);
      if (p.pos === 'P') p.en = spent[p.id] > 0 ? Math.max(0, Math.round(e - 100 * spent[p.id])) : Math.min(100, Math.round(e + 20 + p.stamina * 0.2));
      else p.en = played[p.id] ? Math.max(0, Math.round(e - POS_COST[p.pos] * played[p.id] * Math.max(0.3, 1.4 - p.stamina * 0.008))) : Math.min(100, Math.round(e + 25 + p.stamina * 0.1));
    }
  }
  function setSettings(club, patch) {
    if (!isObj(patch)) return false;
    const next = { innings: club.settings.innings, assist: { ...club.settings.assist } };
    if ('innings' in patch) {
      if (!INNINGS.includes(patch.innings)) return false;
      next.innings = patch.innings;
    }
    if ('assist' in patch) {
      if (!isObj(patch.assist)) return false;
      for (const k of ['field', 'run']) {
        if (!(k in patch.assist)) continue;
        if (typeof patch.assist[k] !== 'boolean') return false;
        next.assist[k] = patch.assist[k];
      }
    }
    club.settings = next;
    return true;
  }

  function addFunds(club, amount) {
    club.funds = Math.min(MAX_FUNDS, club.funds + amount);
  }
  function addCoins(club, coins) {
    if (!Number.isInteger(coins) || coins <= 0) return false;
    addFunds(club, coins * COIN_VALUE);
    return true;
  }

  // Reads only: summary.score.home, summary.score.away, and under summary.teams[userSide]:
  // hits, homeRuns, strikeoutsPitched, walksDrawn. Anything missing counts as 0.
  function reward(summary, userSide, pay) {
    const s = isObj(summary) ? summary : {}, k = pay > 0 ? pay : 1;
    const side = userSide === 'away' ? 'away' : 'home';
    const score = isObj(s.score) ? s.score : {};
    const mine = int(score[side], 0, 999, 0);
    const theirs = int(score[side === 'home' ? 'away' : 'home'], 0, 999, 0);
    const totals = isObj(s.teams) && isObj(s.teams[side]) ? s.teams[side] : {};
    const outcome = mine > theirs ? 'win' : mine === theirs ? 'draw' : 'loss';
    const lines = [{ code: 'base', amount: REWARD.base * k }, { code: outcome, amount: REWARD[outcome] * k }];
    const counted = [['hits', 'hits', REWARD.hit], ['homeRuns', 'homeRuns', REWARD.homeRun],
      ['strikeouts', 'strikeoutsPitched', REWARD.strikeout], ['walks', 'walksDrawn', REWARD.walk]];
    for (const [code, field, each] of counted) {
      const count = int(totals[field], 0, 999, 0);
      if (count > 0) lines.push({ code, count, amount: count * each * k });
    }
    return { total: lines.reduce((sum, l) => sum + l.amount, 0), lines };
  }

  const teamById = (club, id) => (id === 'me' ? club : club.season.teams.find((t) => t.id === id));
  const seasonDone = (club) => club.season.day >= club.season.days.length;

  function nextGame(club) {
    if (seasonDone(club)) return null;
    const g = club.season.days[club.season.day].games[0];
    const home = g.home === 'me';
    return { day: club.season.day + 1, home, opponent: teamById(club, home ? g.away : g.home) };
  }

  function standings(club) {
    const rows = [club, ...club.season.teams].map((t) => ({
      id: t.id, name: t.name, short: t.short, color: t.color, me: t.id === 'me',
      games: 0, wins: 0, losses: 0, draws: 0, runsFor: 0, runsAgainst: 0, diff: 0,
    }));
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    const tally = (row, scored, allowed) => {
      row.games += 1;
      row.runsFor += scored;
      row.runsAgainst += allowed;
      row.diff += scored - allowed;
      row[scored > allowed ? 'wins' : scored < allowed ? 'losses' : 'draws'] += 1;
    };
    for (const d of club.season.days) {
      for (const g of d.games) {
        if (!g.score) continue;
        tally(byId[g.home], g.score.home, g.score.away);
        tally(byId[g.away], g.score.away, g.score.home);
      }
    }
    return rows.sort((a, b) => b.wins - a.wins || b.diff - a.diff || b.runsFor - a.runsFor);
  }

  const payOf = (club) => LEAGUE_PAY[club.season.lg];
  function seasonResult(club) {
    if (!seasonDone(club)) return null;
    const rank = standings(club).findIndex((r) => r.me) + 1;
    return { rank, bonus: RANK_BONUS[rank - 1] * payOf(club), promoted: rank <= PROMOTE_RANK && club.season.lg < LEAGUES.length - 1 };
  }

  // ---- season lines, leaders, titles, goals ----
  // season.stats[id] = [g, pa, ab, h, hr, rbi, sb, outs, runs allowed, strikeouts thrown] for every player in the league who played
  const STAT_KEYS = ['g', 'pa', 'ab', 'h', 'hr', 'rbi', 'sb', 'outs', 'ra', 'so'];
  const lineOf = (club, id) => Object.fromEntries(STAT_KEYS.map((k, i) => [k, (club.season.stats[id] || [])[i] || 0]));
  function addLines(stats, sum) {
    const add = (id, vals) => { const row = stats[id] || (stats[id] = STAT_KEYS.map(() => 0)); vals.forEach((v, i) => { row[i] += int(v, 0, 9999, 0); }); };
    for (const side of ['home', 'away']) {
      for (const r of (isObj(sum.batting) && sum.batting[side]) || []) if (r.pa > 0) add(r.id, [1, r.pa, r.ab, r.h, r.hr, r.rbi, r.sb, 0, 0, 0]);
      for (const r of (isObj(sum.pitching) && sum.pitching[side]) || []) if (r.np > 0) add(r.id, [1, 0, 0, 0, 0, 0, 0, r.outs, r.r, r.k]);
    }
  }
  // avg and era need a fair share of the playing time: 60% of the busiest batter's plate appearances / pitcher's outs
  const TITLES = ['avg', 'hr', 'rbi', 'sb', 'so', 'era'];
  function leaders(club, code, n) {
    const rows = [];
    for (const t of [club, ...club.season.teams]) for (const p of roster(t)) rows.push({ id: p.id, name: p.name, team: t.id, short: t.short, me: t.id === 'me', ...lineOf(club, p.id) });
    const most = (k) => Math.max(1, ...rows.map((r) => r[k]));
    const value = { avg: (r) => r.h / r.ab, era: (r) => (r.ra * 27) / r.outs }[code] || ((r) => r[code]);
    const fit = code === 'avg' ? rows.filter((r) => r.ab > 0 && r.pa >= 0.6 * most('pa')) : code === 'era' ? rows.filter((r) => r.outs > 0 && r.outs >= 0.6 * most('outs')) : rows.filter((r) => r[code] > 0);
    return fit.map((r) => ({ ...r, value: value(r) })).sort((a, b) => (code === 'era' ? a.value - b.value : b.value - a.value)).slice(0, n || 5);
  }
  // Three goals a season, drawn from the pool by the season's seed. value: where it stands now.
  const GOALS = {
    wins: [7, (c, row) => row.wins], diff: [10, (c, row) => row.diff], top2: [1, (c) => (seasonDone(c) && standings(c).findIndex((r) => r.me) < 2 ? 1 : 0)],
    streak: [3, (c) => myGames(c).reduce((a, g) => (g.won ? [a[0] + 1, Math.max(a[1], a[0] + 1)] : [0, a[1]]), [0, 0])[1]],
    shutout: [1, (c) => myGames(c).filter((g) => g.won && g.against === 0).length], big: [1, (c) => myGames(c).filter((g) => g.runs >= 8).length],
    // (no goal for steals: at the lower levels nobody is fast enough to steal at all)
    hr: [6, (c) => mySum(c, 'hr')], so: [40, (c) => mySum(c, 'so')],
  };
  const GOAL_PRIZE = 300;
  const myGames = (club) => club.season.days.map((d) => d.games[0]).filter((g) => g.score).map((g) => {
    const runs = g.home === 'me' ? g.score.home : g.score.away, against = g.home === 'me' ? g.score.away : g.score.home;
    return { runs, against, won: runs > against };
  });
  const mySum = (club, k) => roster(club).reduce((a, p) => a + lineOf(club, p.id)[k], 0);
  function goals(club) {
    const row = standings(club).find((r) => r.me);
    return shuffle(prng(mix(club.season.seed, 'goals')), Object.keys(GOALS)).slice(0, 3).map((code, i) => {
      const [target, read] = GOALS[code], value = read(club, row);
      return { code, target, value, done: value >= target, paid: !!club.season.paid[i], prize: GOAL_PRIZE * payOf(club) };
    });
  }
  const TITLE_PRIZE = 500;

  // Records my game from its summary, pays its reward, and plays out the day's other games with
  // simulate(home, away, innings, seed). The last day also pays the bonus for the final rank.
  function playDay(club, summary, simulate) {
    const score = isObj(summary) && isObj(summary.score) ? summary.score : {};
    const valid = (n) => Number.isInteger(n) && n >= 0 && n <= 99;
    if (seasonDone(club) || typeof simulate !== 'function' || !valid(score.home) || !valid(score.away)) return false;
    const season = club.season;
    const games = season.days[season.day].games;
    // Simulate everything before touching the club, so a throwing simulate leaves it unchanged.
    const sims = [];
    const scores = games.map((g, j) => {
      if (j === 0) return { home: score.home, away: score.away };
      const r = simulate(matchTeam(club, teamById(club, g.home)), matchTeam(club, teamById(club, g.away)), club.settings.innings, mix(season.seed, 'game' + season.day + '-' + j));
      const s = isObj(r) && isObj(r.score) ? r.score : {};
      if (isObj(r)) sims.push(r);
      return { home: int(s.home, 0, 99, 0), away: int(s.away, 0, 99, 0) };
    });
    games.forEach((g, j) => { g.score = scores[j]; });
    for (const r of [summary, ...sims]) addLines(season.stats, r);
    // my own squad: who played tires, who sat rests, and the starter goes to the back of the rotation
    const side = games[0].home === 'me' ? 'home' : 'away', played = {}, spent = {};
    for (const r of (isObj(summary.batting) && summary.batting[side]) || []) played[r.id] = r.sub || r.left ? 0.5 : 1;
    for (const r of (isObj(summary.pitching) && summary.pitching[side]) || []) if (r.np > 0) spent[r.id] = Number.isFinite(r.spent) ? r.spent : r.np / 100;
    tire(club, played, spent);
    club.pitchers.splice(ROTATION - 1, 0, club.pitchers.shift());
    const paid = reward(summary, side, payOf(club));
    addFunds(club, paid.total);
    season.day += 1;
    const met = [];
    goals(club).forEach((g, i) => { if (g.done && !g.paid) { season.paid[i] = true; addFunds(club, g.prize); met.push(g); } });
    const seasonEnd = seasonResult(club);
    if (seasonEnd) {
      addFunds(club, seasonEnd.bonus);
      // titles go to the league's best in each line; mine are paid and kept in the club's history
      seasonEnd.titles = TITLES.map((code) => ({ code, ...leaders(club, code, 1)[0] })).filter((t) => t.id);
      const won = seasonEnd.titles.filter((t) => t.me);
      seasonEnd.prize = won.length * TITLE_PRIZE * payOf(club);
      addFunds(club, seasonEnd.prize);
      const row = standings(club).find((r) => r.me);
      club.history.push({ n: season.number, lg: season.lg, rank: seasonEnd.rank, w: row.wins, d: row.draws, l: row.losses, titles: won.map((t) => ({ code: t.code, id: t.id, name: t.name, value: t.value })) });
      if (club.history.length > 60) club.history.shift();
      for (const p of roster(club)) { const now = club.season.stats[p.id]; if (now) p.car = STAT_KEYS.map((k, i) => ((p.car || [])[i] || 0) + now[i]); }
    }
    return { day: season.day, reward: paid, goals: met, games: games.map((g) => ({ home: g.home, away: g.away, score: g.score })), seasonEnd };
  }

  // Second place or better goes up a league; nobody goes down. Everyone starts the new season rested.
  function startNextSeason(club) {
    const end = seasonResult(club);
    if (!end) return false;
    club.season = buildSeason(club.seed, club.season.number + 1, club.season.lg + (end.promoted ? 1 : 0));
    for (const p of roster(club)) { p.en = 100; p.up = 0; }
    return true;
  }

  const copyPlayer = (p) => ({ ...p, pitches: p.pitches.slice() });
  // Opponents and the schedule are rebuilt from the seed on load, so a save holds only my side and the scores.
  function serialize(club) {
    const s = club.season;
    return {
      v: VERSION, seed: club.seed, name: club.name, color: club.color, color2: club.color2, icon: club.icon || '',
      lineup: club.lineup.map(copyPlayer), bench: club.bench.map(copyPlayer), pitchers: club.pitchers.map(copyPlayer), funds: club.funds,
      settings: { innings: club.settings.innings, assist: { ...club.settings.assist } },
      season: {
        number: s.number, lg: s.lg, day: s.day, scores: s.days.slice(0, s.day).map((d) => d.games.map((g) => [g.score.home, g.score.away])),
        stats: Object.fromEntries(Object.entries(s.stats).map(([id, row]) => [id, row.slice()])), paid: s.paid.slice(),
      },
      history: club.history.map((h) => ({ ...h, titles: h.titles.map((t) => ({ ...t })) })),
    };
  }

  // kind: 'P' a pitcher, 'BN' the bench, anything else the batting order
  function loadPlayer(raw, kind) {
    if (!isObj(raw) || typeof raw.id !== 'string' || !raw.id) return null;
    const name = typeof raw.name === 'string' ? text(Array.from(raw.name.trim()).slice(0, 8).join(''), 8) : null;
    const pitcher = kind === 'P', pos = pitcher ? 'P' : kind === 'BN' ? 'BN' : raw.pos;
    if (!name || (!pitcher && pos !== 'BN' && !POSITIONS.includes(pos))) return null;
    const p = withLook({ id: raw.id, name, number: int(raw.number, 0, 99, 0), bats: raw.bats === 'L' ? 'L' : 'R', throws: raw.throws === 'L' ? 'L' : 'R', pos }, raw);
    for (const s of BAT_STATS.concat(PITCH_STATS)) p[s] = int(raw[s], 1, MAX_STAT, 1);
    // a batter from before batters had stamina: about what the rest of him is worth
    if (!pitcher && !(raw.stamina > 1)) p.stamina = Math.round(BAT6.reduce((a, s) => a + p[s], 0) / 6);
    p.en = int(raw.en, 0, 100, 100);
    p.up = int(raw.up, 0, 99999999, 0);
    if (Array.isArray(raw.car)) p.car = STAT_KEYS.map((k, i) => int(raw.car[i], 0, 9999999, 0));
    p.pitches = [];
    if (pitcher) {
      const known = Array.isArray(raw.pitches) ? raw.pitches : [];
      const extra = ALL_PITCHES.slice(1);
      // Keep the saved pitches, then top up so a pitcher always has the fastball and one more.
      p.pitches = ['fast', ...extra.filter((t) => known.includes(t))];
      if (p.pitches.length < 2) p.pitches.push(extra[0]);
    }
    return p;
  }

  function deserialize(obj) {
    // v 1: nine batters, three pitchers, opponents a step stronger every season. Read as it is and brought up to date.
    if (!isObj(obj) || (obj.v !== VERSION && obj.v !== 1) || !Array.isArray(obj.lineup) || !Array.isArray(obj.pitchers)) return null;
    const rawBench = Array.isArray(obj.bench) ? obj.bench : [];
    if (obj.lineup.length !== 9 || obj.pitchers.length < 3 || obj.pitchers.length > PITCHERS || rawBench.length > BENCH) return null;
    const seed = int(obj.seed, 0, 4294967295, null);
    if (seed === null) return null;
    const lineup = obj.lineup.map((p) => loadPlayer(p));
    const squad = { lineup, pitchers: obj.pitchers.map((p) => loadPlayer(p, 'P')), bench: rawBench.map((p) => loadPlayer(p, 'BN')) };
    if (lineup.concat(squad.pitchers, squad.bench).includes(null)) return null;
    fillRoster(squad, seed);
    const { pitchers, bench } = squad, all = lineup.concat(bench, pitchers);
    if (new Set(all.map((p) => p.id)).size !== 9 + BENCH + PITCHERS) return null;
    if (new Set(lineup.map((p) => p.pos)).size !== 9) return null;
    const taken = new Set();
    for (const p of all) {
      while (taken.has(p.number)) p.number = (p.number + 1) % 100;
      taken.add(p.number);
    }

    const name = text(typeof obj.name === 'string' ? Array.from(obj.name.trim()).slice(0, 10).join('') : null, 10) || DEFAULT_NAME;
    const st = isObj(obj.settings) ? obj.settings : {};
    const assist = isObj(st.assist) ? st.assist : {};
    const sv = isObj(obj.season) ? obj.season : {};
    // an old save's opponents stood at 38 + 2 a season: it joins the highest league that is no stronger than they were
    const oldBase = 38 + 2 * int(sv.tier, 0, 99, 0), lg = obj.v === 1 ? Math.max(0, LEAGUES.filter((b) => b <= oldBase).length - 1) : int(sv.lg, 0, LEAGUES.length - 1, 0);
    const season = buildSeason(seed, int(sv.number, 1, 9999, 1), lg);
    if (isObj(sv.stats)) for (const [id, row] of Object.entries(sv.stats)) if (Array.isArray(row)) season.stats[id] = STAT_KEYS.map((k, i) => int(row[i], 0, 99999, 0));
    if (Array.isArray(sv.paid)) season.paid = [0, 1, 2].map((i) => sv.paid[i] === true);
    const history = (Array.isArray(obj.history) ? obj.history : []).filter(isObj).slice(-60).map((h) => ({
      n: int(h.n, 1, 9999, 1), lg: int(h.lg, 0, LEAGUES.length - 1, 0), rank: int(h.rank, 1, 7, 7), w: int(h.w, 0, 99, 0), d: int(h.d, 0, 99, 0), l: int(h.l, 0, 99, 0),
      titles: (Array.isArray(h.titles) ? h.titles : []).filter((t) => isObj(t) && TITLES.includes(t.code)).map((t) => ({ code: t.code, id: String(t.id), name: String(t.name).slice(0, 8), value: Number.isFinite(t.value) ? t.value : 0 })),
    }));
    const scores = Array.isArray(sv.scores) ? sv.scores : [];
    const played = int(sv.day, 0, GAME_DAYS, 0);
    // A day counts as played only if its scores are all there; anything after the first gap is dropped.
    while (season.day < played) {
      const games = season.days[season.day].games;
      const row = scores[season.day];
      if (!Array.isArray(row) || row.length !== games.length || !row.every((s) => Array.isArray(s) && s.length === 2)) break;
      games.forEach((g, j) => { g.score = { home: int(row[j][0], 0, 99, 0), away: int(row[j][1], 0, 99, 0) }; });
      season.day += 1;
    }
    return {
      id: 'me', seed, name, short: shortOf(name),
      color: isColor(obj.color) ? obj.color : DEFAULT_COLORS[0], color2: isColor(obj.color2) ? obj.color2 : DEFAULT_COLORS[1], icon: ICONS.includes(obj.icon) ? obj.icon : '',
      lineup, bench, pitchers, funds: int(obj.funds, 0, MAX_FUNDS, 0),
      settings: { innings: INNINGS.includes(st.innings) ? st.innings : 6, assist: { field: assist.field !== false, run: assist.run !== false } },
      season, history,
    };
  }

  const api = {
    MAX_STAT, VERSION, POSITIONS, BAT_STATS, PITCH_STATS, PITCH_TYPES, SURNAMES, GIVEN, GAME_DAYS, COIN_VALUE, RANK_BONUS, REWARD,
    newClub, aiTeam, isBlockedName, findPlayer, upgradableStats, upgradeCost, upgrade, EXTRA_PITCHES, ALL_PITCHES, learnablePitches, pitchCost, learnPitch, cheat,
    rename, setNumber, setBats, setLook, MIN_HEIGHT, MAX_HEIGHT, setClubName, setColors, setIcon, ICONS, EVENT_TIERS, eventTeam, eventLook, setPitches, setThrows, swapLineup, setStarter, setSettings,
    addCoins, reward, nextGame, playDay, standings, seasonResult, startNextSeason, serialize, deserialize,
    BENCH, ROTATION, PITCHERS, LEAGUES, LEAGUE_PAY, PROMOTE_RANK, COUPON_COINS, roster, movePitcher, swapBench, energy, condition, formOf, matchTeam, restNow, pepUp,
    STAT_KEYS, TITLES, lineOf, leaders, goals, bestLineup, staffOrder,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BBClub = api;
})(typeof window !== 'undefined' ? window : globalThis);
