(function (root) {
  const VERSION = 1;
  const POSITIONS = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'];
  const BAT_STATS = ['contact', 'power', 'eye', 'speed', 'field', 'arm'];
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
  // In PITCH_STATS order: two starters built to last, one reliever who throws harder for less time.
  const PITCHER_PROFILE = [[0, 0, 0, 8], [0, 0, 0, 8], [4, 0, 4, -12]];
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

  function makePlayers(rnd, teamId, base) {
    const used = new Set();
    const numbers = shuffle(rnd, Array.from({ length: 99 }, (_, i) => i + 1));
    const person = (id, pos) => {
      let name;
      do name = pick(rnd, SURNAMES) + pick(rnd, GIVEN); while (used.has(name) || isBlockedName(name));
      used.add(name);
      const leftArm = !RIGHT_ARM_ONLY.includes(pos) && rnd() < (pos === 'P' ? 0.25 : 0.2);
      return withLook({ id: teamId + '-' + id, name, number: numbers.pop(), bats: rnd() < 0.3 ? 'L' : 'R', throws: leftArm ? 'L' : 'R', pos });
    };
    const lineup = shuffle(rnd, POSITIONS).map((pos, i) => {
      const p = person('b' + (i + 1), pos);
      BAT_STATS.forEach((s, k) => { p[s] = rollStat(rnd, base + PROFILE[pos][k]); });
      PITCH_STATS.forEach((s) => { p[s] = 1; });
      p.pitches = [];
      return p;
    });
    const pitchers = PITCHER_PROFILE.map((profile, i) => {
      const p = person('p' + (i + 1), 'P');
      // Pitchers bat poorly whatever the team's level.
      BAT_STATS.forEach((s) => { p[s] = rollStat(rnd, 15); });
      PITCH_STATS.forEach((s, k) => { p[s] = rollStat(rnd, base + profile[k]); });
      const extra = shuffle(rnd, PITCH_TYPES.slice(1)).slice(0, 1 + Math.floor(rnd() * 3));
      p.pitches = PITCH_TYPES.filter((t) => t === 'fast' || extra.includes(t));
      return p;
    });
    return { lineup, pitchers };
  }

  // Logo: one of these icons, or '' for the short name in letters.
  const ICONS = ['dolphin', 'lion', 'tiger', 'dragon', 'mecha', 'mushroom', 'dino', 'bear', 'eagle', 'shark', 'wolf', 'rocket'];
  function setIcon(club, icon) {
    if (icon !== '' && !ICONS.includes(icon)) return false;
    club.icon = icon;
    return true;
  }

  function buildAi(seed, tier, id, place, nick) {
    const rnd = prng(seed);
    const [color, color2] = pick(rnd, AI_COLORS);
    // Base is capped so the +-8 roll still fits under 99.
    const base = Math.min(38 + 2 * int(tier, 0, 99, 0), 91);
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
    for (const p of [...team.lineup, ...team.pitchers]) {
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
  const eventLook = (team) => Object.fromEntries([...team.lineup, ...team.pitchers].map((p) => [p.id, { bats: p.bats, throws: p.throws, height: p.height, build: p.build, batForm: p.batForm, pitchForm: p.pitchForm, pitches: p.pitches.slice() }]));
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
    return buildAi(seed, tier, 't' + (seed >>> 0), pick(rnd, PLACES), pick(rnd, NICKS));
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

  function buildSeason(clubSeed, number, tier) {
    const seed = mix(clubSeed, 'season' + number);
    const rnd = prng(seed);
    const places = shuffle(rnd, PLACES);
    const nicks = shuffle(rnd, NICKS);
    const teams = [];
    for (let k = 0; k < 6; k++) teams.push(buildAi(mix(seed, 'team' + k), tier, 'ai' + (k + 1), places[k], nicks[k]));
    return { number, tier, seed, day: 0, teams, days: buildDays(rnd) };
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
      season: buildSeason(s, 1, 0),
    };
  }

  const roster = (club) => club.lineup.concat(club.pitchers);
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
  // The starter is whoever stands first in pitchers, which is where the match engine looks.
  function setStarter(club, playerId) {
    const i = club.pitchers.findIndex((p) => p.id === playerId);
    if (i < 0) return false;
    club.pitchers.unshift(club.pitchers.splice(i, 1)[0]);
    return true;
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
  function reward(summary, userSide) {
    const s = isObj(summary) ? summary : {};
    const side = userSide === 'away' ? 'away' : 'home';
    const score = isObj(s.score) ? s.score : {};
    const mine = int(score[side], 0, 999, 0);
    const theirs = int(score[side === 'home' ? 'away' : 'home'], 0, 999, 0);
    const totals = isObj(s.teams) && isObj(s.teams[side]) ? s.teams[side] : {};
    const outcome = mine > theirs ? 'win' : mine === theirs ? 'draw' : 'loss';
    const lines = [{ code: 'base', amount: REWARD.base }, { code: outcome, amount: REWARD[outcome] }];
    const counted = [['hits', 'hits', REWARD.hit], ['homeRuns', 'homeRuns', REWARD.homeRun],
      ['strikeouts', 'strikeoutsPitched', REWARD.strikeout], ['walks', 'walksDrawn', REWARD.walk]];
    for (const [code, field, each] of counted) {
      const count = int(totals[field], 0, 999, 0);
      if (count > 0) lines.push({ code, count, amount: count * each });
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

  function seasonResult(club) {
    if (!seasonDone(club)) return null;
    const rank = standings(club).findIndex((r) => r.me) + 1;
    return { rank, bonus: RANK_BONUS[rank - 1] };
  }

  // Records my game from its summary, pays its reward, and plays out the day's other games with
  // simulate(home, away, innings, seed). The last day also pays the bonus for the final rank.
  function playDay(club, summary, simulate) {
    const score = isObj(summary) && isObj(summary.score) ? summary.score : {};
    const valid = (n) => Number.isInteger(n) && n >= 0 && n <= 99;
    if (seasonDone(club) || typeof simulate !== 'function' || !valid(score.home) || !valid(score.away)) return false;
    const season = club.season;
    const games = season.days[season.day].games;
    // Simulate everything before touching the club, so a throwing simulate leaves it unchanged.
    const scores = games.map((g, j) => {
      if (j === 0) return { home: score.home, away: score.away };
      const r = simulate(teamById(club, g.home), teamById(club, g.away), club.settings.innings, mix(season.seed, 'game' + season.day + '-' + j));
      const s = isObj(r) && isObj(r.score) ? r.score : {};
      return { home: int(s.home, 0, 99, 0), away: int(s.away, 0, 99, 0) };
    });
    games.forEach((g, j) => { g.score = scores[j]; });
    const paid = reward(summary, games[0].home === 'me' ? 'home' : 'away');
    addFunds(club, paid.total);
    season.day += 1;
    const seasonEnd = seasonResult(club);
    if (seasonEnd) addFunds(club, seasonEnd.bonus);
    return { day: season.day, reward: paid, games: games.map((g) => ({ home: g.home, away: g.away, score: g.score })), seasonEnd };
  }

  function startNextSeason(club) {
    if (!seasonDone(club)) return false;
    club.season = buildSeason(club.seed, club.season.number + 1, club.season.tier + 1);
    return true;
  }

  const copyPlayer = (p) => ({ ...p, pitches: p.pitches.slice() });
  // Opponents and the schedule are rebuilt from the seed on load, so a save holds only my side and the scores.
  function serialize(club) {
    const s = club.season;
    return {
      v: VERSION, seed: club.seed, name: club.name, color: club.color, color2: club.color2, icon: club.icon || '',
      lineup: club.lineup.map(copyPlayer), pitchers: club.pitchers.map(copyPlayer), funds: club.funds,
      settings: { innings: club.settings.innings, assist: { ...club.settings.assist } },
      season: { number: s.number, tier: s.tier, day: s.day, scores: s.days.slice(0, s.day).map((d) => d.games.map((g) => [g.score.home, g.score.away])) },
    };
  }

  function loadPlayer(raw, pitcher) {
    if (!isObj(raw) || typeof raw.id !== 'string' || !raw.id) return null;
    const name = typeof raw.name === 'string' ? text(Array.from(raw.name.trim()).slice(0, 8).join(''), 8) : null;
    const pos = pitcher ? 'P' : raw.pos;
    if (!name || (!pitcher && !POSITIONS.includes(pos))) return null;
    const p = withLook({ id: raw.id, name, number: int(raw.number, 0, 99, 0), bats: raw.bats === 'L' ? 'L' : 'R', throws: raw.throws === 'L' ? 'L' : 'R', pos }, raw);
    for (const s of BAT_STATS.concat(PITCH_STATS)) p[s] = int(raw[s], 1, MAX_STAT, 1);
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
    if (!isObj(obj) || obj.v !== VERSION || !Array.isArray(obj.lineup) || !Array.isArray(obj.pitchers)) return null;
    if (obj.lineup.length !== 9 || obj.pitchers.length !== 3) return null;
    const seed = int(obj.seed, 0, 4294967295, null);
    if (seed === null) return null;
    const lineup = obj.lineup.map((p) => loadPlayer(p, false));
    const pitchers = obj.pitchers.map((p) => loadPlayer(p, true));
    const all = lineup.concat(pitchers);
    if (all.includes(null) || new Set(all.map((p) => p.id)).size !== 12) return null;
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
    const season = buildSeason(seed, int(sv.number, 1, 9999, 1), int(sv.tier, 0, 99, 0));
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
      lineup, pitchers, funds: int(obj.funds, 0, MAX_FUNDS, 0),
      settings: { innings: INNINGS.includes(st.innings) ? st.innings : 6, assist: { field: assist.field !== false, run: assist.run !== false } },
      season,
    };
  }

  const api = {
    MAX_STAT, VERSION, POSITIONS, BAT_STATS, PITCH_STATS, PITCH_TYPES, SURNAMES, GIVEN, GAME_DAYS, COIN_VALUE, RANK_BONUS, REWARD,
    newClub, aiTeam, isBlockedName, findPlayer, upgradableStats, upgradeCost, upgrade, EXTRA_PITCHES, ALL_PITCHES, learnablePitches, pitchCost, learnPitch, cheat,
    rename, setNumber, setBats, setLook, MIN_HEIGHT, MAX_HEIGHT, setClubName, setColors, setIcon, ICONS, EVENT_TIERS, eventTeam, eventLook, setPitches, setThrows, swapLineup, setStarter, setSettings,
    addCoins, reward, nextGame, playDay, standings, seasonResult, startNextSeason, serialize, deserialize,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BBClub = api;
})(typeof window !== 'undefined' ? window : globalThis);
