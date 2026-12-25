// Match screen: steps the engine from a requestAnimationFrame loop, draws through bb-draw.js and lays the
// scoreboard, the controls for whatever the user is doing right now, the menu and the final box score on top.
const BM_KEYMAP = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd' };
const BM_PITCH = { fast: '직구', slider: '슬라이더', curve: '커브', change: '체인지업', cutter: '커터', sinker: '싱커', fork: '포크볼', sweeper: '스위퍼', knuckle: '너클볼' };
const BM_KEYTEXT = { clutch: '마지막 공격, 동점·역전 기회', jam: '경기 후반 실점 위기', loaded: '만루', risp: '득점권 찬스' };
const BM_FAST_TICKS = 16;
const BM_TOAST_MS = 1000;
const BM_UI = {
  bg: 'rgba(12,20,32,0.88)', ink: '#f4f6f8', mute: '#a9b4c2', gold: '#ffd84d', edge: 'rgba(255,255,255,0.24)', pad: 'rgba(12,20,32,0.72)',
  font: "var(--font-body, 'Pretendard Variable', Pretendard, system-ui, sans-serif)",
};
const BM_base = b => (b >= 4 ? '홈' : b + '루');
const BM_ip = outs => Math.floor(outs / 3) + (outs % 3 ? ' ' + (outs % 3) + '/3' : '');

// [play-by-play text or null, big call or null] for one engine event
function BM_say(G, e) {
  const s = G.s;
  switch (e.type) {
    case 'inning': return [`${e.inning}회${e.top ? '초' : '말'}, ${s.teams[s.batSide].name} 공격`];
    case 'batter': return [`${e.i + 1}번 타자 ${s.teams[e.side].lineup[e.i].name}`];
    case 'sub': return [`투수 교체: ${s.teams[e.side].pitchers[e.pitcher].name}`];
    case 'swap': return [`선수 교체: ${e.out} → ${e.name}`];
    case 'key': return [`승부처: ${BM_KEYTEXT[e.code] || ''}`];
    case 'ball': return [e.balls >= 4 ? null : '볼', '볼'];
    case 'strike': return [e.strikes >= 3 ? null : e.looking ? '스트라이크' : e.chase ? '볼에 헛스윙' : '헛스윙', e.looking ? '스트라이크!' : '헛스윙!'];
    case 'foul': return ['파울', '파울'];
    case 'walk': return ['볼넷으로 출루', '볼넷'];
    case 'contact': return [e.la > 28 ? '높이 뜬 타구' : e.la < 6 ? '땅볼 타구' : '잘 맞은 타구'];
    case 'catch': return ['뜬공을 잡았습니다'];
    case 'throw': return [`${BM_base(e.base)}${e.base >= 4 ? '으로' : '로'} 송구`];
    case 'out': { const b = BM_base(e.base), t = { k: ['삼진 아웃', '삼진!'], fly: ['뜬공 아웃', '아웃!'], force: e.batter ? [`타자 ${b}에서 아웃`, '아웃!'] : [`${b} 포스 아웃`, '포스 아웃!'], tag: [`${b} 태그 아웃`, '태그 아웃!'], appeal: [`${b} 귀루 전에 공이 먼저, 아웃`, '아웃!'] }[e.kind]; return [t[0] + (e.outs >= 3 ? ', 공수 교대' : ''), t[1]]; }
    case 'hr': G.hrTick = e.tick; return ['홈런! 담장을 넘어갑니다', '홈런!'];
    case 'hit': {
      if (e.bases >= 4) return G.hrTick === e.tick ? null : ['그라운드 홈런!', '홈런!'];
      const t = ['', '안타!', '2루타!', '3루타!'][e.bases];
      return [t, t];
    }
    case 'fc': return ['야수 선택으로 출루'];
    case 'run': return [`${s.teams[e.side].short} 득점 (${s.score.away} : ${s.score.home})`];
    case 'steal': return e.base >= 4 ? [e.ok ? '홈스틸 성공' : '홈스틸 실패', e.ok ? '홈스틸 성공!' : null] : [e.ok ? `${BM_base(e.base)} 도루 성공` : '도루 실패', e.ok ? '도루 성공!' : null];
    case 'final': return ['경기 종료'];
    default: return null;
  }
}

// ---- PvP ----
// Both players run the same engine and feed it the same numbered commands (props.net carries them): the side in the field
// sends each pitch, the side at bat answers it. Fielding and running are the engine's. What is drawn is a view on top of
// the engine state, so nothing the screen needs ever changes the state the two players share.
function BM_pvpView(G, base) {
  const P = G.pvp, v = Object.create(base);
  v.userBats = base.batSide === P.side; v.userFields = base.fldSide === P.side; v.auto = false; v.user = P.side;
  if (P.pv && base.sel && base.wait === 'pitch') v.sel = { ...base.sel, type: P.pv.type, x: P.pv.x, y: P.pv.y, gauge: P.pv.gauge, stage: P.pv.stage === 'choose' ? 'choose' : 'gauge' };
  if (base.bat && v.userBats && (P.bunt || (P.prev && P.swung))) v.bat = { ...base.bat, bunt: base.bat.bunt || P.bunt, swung: base.bat.swung || (!!P.prev && P.swung) };
  return v;
}
// Commands: { kind: 'pitch' | 'bat' | 'steal' | 'sub', by: side, data }. Each numbered slot is written once by whoever gets
// there first, so a command that loses its slot (a steal landing just before the pitch) is sent again in the next one.
function BM_pvpStep(G, dt, now) {
  const P = G.pvp, R = BBRules, real = P.real;
  const send = cmd => { cmd.by = P.side; P.pending = { n: P.applied, cmd }; P.net.send(P.applied, cmd); };
  let retry = null;
  // commands that have arrived, strictly in order
  while (real.wait && P.log[P.applied]) {
    const c = P.log[P.applied], k = c.kind, d = c.data || null, turn = k === 'pitch' || k === 'bat';
    if (k === 'pitch' && real.wait === 'pitch') R.pitchCommand(real, d);
    else if (k === 'bat' && real.wait === 'bat') R.batCommand(real, d);
    else if (k === 'steal' && real.wait === 'pitch') R.stealCommand(real, d && d.which != null ? d.which : true);
    else if (k === 'sub' && real.wait === 'pitch') { if (R.changePitcher(real, d && d.id)) P.pv = null; }
    else if (k === 'swap' && real.wait === 'pitch') { if (d && R.substitute(real, c.by, d.slot, d.id)) P.pv = null; }
    // anything else is a command for a moment that has already gone: both sides pass over it alike
    if (P.pending && P.pending.n === P.applied) { if (!(c.by === P.side && k === P.pending.cmd.kind)) retry = P.pending.cmd; P.pending = null; }
    P.applied++;
    if (turn) { P.sent = false; P.pv = null; }
    if (k === 'bat') {
      P.bunt = false;
      if (P.prev) {
        // I have already watched this pitch on my copy: bring the real game up to the same moment
        if (P.evAt != null) G.evId = P.evAt;
        const keep = P.swung ? G.model.swingAt : null, target = P.prev.tick;
        P.prev = null; P.swung = false;
        while (real.tick < target && !real.wait && real.phase !== 'final') { R.step(real, null, R.DT_MS); G.s = BM_pvpView(G, real); BM_events(G, now); }
        if (keep != null) G.model.swingAt = keep;
      }
    }
  }
  if (real.wait !== P.lastWait) { P.lastWait = real.wait; P.waitAt = now; }
  const fielding = real.fldSide === P.side, mine = real.wait === 'pitch' ? fielding : real.wait === 'bat' ? !fielding : false;
  // a command of mine that lost its slot goes out again while it still makes sense
  if (retry && !P.pending && ((retry.kind === 'bat' && real.wait === 'bat' && !fielding) || (retry.kind !== 'bat' && real.wait === 'pitch' && (retry.kind === 'swap' || (retry.kind === 'steal') !== fielding)))) send(retry);
  if (!fielding && G.cmd.bunt && (real.wait === 'pitch' || real.phase === 'pitch')) P.bunt = !P.bunt;
  if (!real.wait) R.step(real, null, dt);
  else if (real.wait === 'pitch' && !P.pending) {
    if (P.wantSwap) { send({ kind: 'swap', data: P.wantSwap }); P.wantSwap = null; }
    else if (!fielding) { if (G.cmd.steal) send({ kind: 'steal', data: { which: G.cmd.steal === 3 ? 3 : true } }); }
    else if (P.wantSub) { send({ kind: 'sub', data: { id: P.wantSub } }); P.wantSub = null; }
    else if (!P.sent) {
      const pit = real.teams[real.fldSide].pitchers[real.mound[real.fldSide]], pv = P.pv || (P.pv = { type: real.sel.type, x: 0, y: 0, stage: 'choose', gauge: 0, at: now });
      const inp = BM_input(G), m = R.ZONE.aimMax, cl = v => Math.max(-m, Math.min(m, v));
      if (pv.stage === 'choose') {
        if (G.cmd.pitch && pit.pitches.includes(G.cmd.pitch)) pv.type = G.cmd.pitch;
        if (inp.aim) { pv.x = cl(inp.aim.x); pv.y = cl(inp.aim.y); } else { pv.x = cl(pv.x + (inp.dx * 3 * dt) / 1000); pv.y = cl(pv.y + (inp.dy * 3 * dt) / 1000); }
        // the batter gets a moment to call a bunt or a steal before the pitcher can start
        if (G.cmd.press && now - P.waitAt > 2000) { pv.stage = 'gauge'; pv.at = now; }
      } else if (pv.stage === 'gauge') {
        const ph = (((now - pv.at) / R.DT_MS) * 0.04) % 2;
        pv.gauge = ph < 1 ? ph : 2 - ph;
        if (G.cmd.press) { pv.stage = 'sent'; P.sent = true; send({ kind: 'pitch', data: { type: pv.type, x: pv.x, y: pv.y, gauge: Math.min(1, Math.abs(pv.gauge - real.sel.sweet) * 2) } }); }
      }
    }
  } else if (mine && real.wait === 'bat') {
    // watch the pitch on a copy and swing there; the answer goes out as the tick of the swing. A bunt is settled as the
    // pitch leaves the hand, so the copy can play it out exactly as the real game will.
    if (!P.prev) {
      P.prev = R.restore(R.snapshot(real)); P.evAt = null; P.swung = false;
      if (P.bunt) { R.batCommand(P.prev, { bunt: true }); P.sent = true; send({ kind: 'bat', data: { bunt: true } }); } else R.batCommand(P.prev, null);
    }
    const C = P.prev;
    if (!P.sent && G.cmd.press && C.pitch && C.phase === 'flight') {
      const g = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 0.87, [ax, ay] = R.aimFor(C, g(), g(), 1);
      P.sent = P.swung = true; P.evAt = G.evId; G.model.swingAt = now;
      send({ kind: 'bat', data: { swingTick: Math.max(1, C.tick - C.pitch.t0), x: ax, y: ay } });
    }
    R.step(C, null, dt);
    if (!P.sent && C.phase !== 'flight') { P.sent = true; send({ kind: 'bat', data: null }); }
  } else if (real.wait === 'bat') {
    // the other player is at bat: watch the pitch come in on a copy at the same moment they do, and hold it just short of
    // the plate until their answer arrives (a swing or a take), so the field side never sits on a frozen ball
    if (!P.prev) { P.prev = R.restore(R.snapshot(real)); R.batCommand(P.prev, null); P.evAt = null; P.swung = false; P.hold = 0; }
    const C = P.prev;
    for (P.hold += dt; P.hold >= R.DT_MS && C.phase === 'flight' && C.tick < C.pitch.t1 - 1; P.hold -= R.DT_MS) R.step(C, null, R.DT_MS);
    if (C.tick >= C.pitch.t1 - 1) P.hold = 0;
  }
  // the other player has gone quiet: put the default in for them (a fastball down the middle / no swing)
  if (real.wait && !mine && !P.pending && now - P.waitAt > 45000) send({ kind: real.wait, data: null });
  G.cmd = {};
  G.s = BM_pvpView(G, P.prev || real);
  if (!(P.prev && P.swung)) BM_events(G, now);
}

function BM_newGame(p) {
  if (p.control === 'pvp') {
    const s = BBRules.create({ home: p.home, away: p.away, innings: p.innings, userSide: p.userSide, seed: p.seed, mode: 'pvp' });
    const G = { s, mode: 'direct', taken: false, fastPref: false, skip: false, keys: {}, stick: { dx: 0, dy: 0 }, aim: null, cmd: {}, evId: 0, msg: '', msgTick: -1, toast: null, pitchInfo: '', keyCard: null, lastRole: 'watch', hrTick: -1, model: BD_model() };
    G.pvp = { net: p.net, side: p.userSide === 'away' ? 'away' : 'home', real: s, log: [], applied: 0, sent: false, pending: null, hold: 0, bunt: false, wantSub: null, pv: null, prev: null, swung: false, evAt: null, lastWait: null, waitAt: 0, broken: false };
    p.net.onCommand((n, c) => { G.pvp.log[n] = c; });
    G.s = BM_pvpView(G, s);
    return G;
  }
  const mode = BM_MODES.includes(p.control) ? p.control : 'direct';
  const s = BBRules.create({ home: p.home, away: p.away, innings: p.innings, userSide: p.userSide, seed: p.seed, assist: p.assist, auto: BM_AUTO(mode), only: BM_ONLY(mode) });
  const G = { s, mode, taken: false, fastPref: mode !== 'direct', skip: false, keys: {}, stick: { dx: 0, dy: 0 }, aim: null, cmd: {}, evId: 0, msg: '', msgTick: -1, toast: null, pitchInfo: '', keyCard: null, lastRole: 'watch', hrTick: -1, model: BD_model() };
  BM_apply(G);
  return G;
}
// 'bat' and 'pitch': only that half is played by hand, the computer has the other one.
const BM_MODES = ['direct', 'bat', 'pitch', 'intervene', 'sim'], BM_AUTO = m => m === 'intervene' || m === 'sim', BM_ONLY = m => (m === 'bat' || m === 'pitch' ? m : null);
// Is the computer playing the user's side in this half?
const BM_cpu = s => s.auto || (s.only === 'bat' ? s.fldSide === s.user : s.only === 'pitch' && s.batSide === s.user);
// The engine's fast flag only makes sense while the computer plays the user's side.
function BM_apply(G) {
  G.s.fast = BM_cpu(G.s) && G.fastPref;
}
function BM_setMode(G, mode) {
  // handing the game to the computer starts with fast-forward on; the toggle can still turn it off
  if (mode !== 'direct' && G.mode === 'direct') G.fastPref = true;
  G.mode = mode;
  G.taken = false;
  G.skip = false;
  BBRules.setControl(G.s, BM_AUTO(mode) ? 'auto' : 'manual', BM_ONLY(mode));
  BM_apply(G);
}

function BM_events(G, now) {
  const s = G.s;
  for (const e of s.events) {
    if (e.id <= G.evId) continue;
    G.evId = e.id;
    BD_event(G.model, e, s, now);
    // a new half: with only one of the two jobs in hand, the other half runs fast and a skip ends with it
    if (e.type === 'inning' && s.only) { G.skip = false; BM_apply(G); }
    if (e.type === 'batter') G.cardAt = now;
    if (e.type === 'pitch') { G.pitchInfo = ''; G.thrown = `${BM_PITCH[e.pitch] || e.pitch} ${e.kmh}km/h`; }
    else if ((e.type === 'ball' || e.type === 'strike' || e.type === 'contact') && G.thrown) { G.pitchInfo = G.thrown; G.thrown = ''; }
    // a takeover in "intervene" lasts one plate appearance and the play that follows it
    if ((e.type === 'batter' || e.type === 'final') && G.taken) { G.taken = false; BBRules.setControl(s, 'auto'); BM_apply(G); }
    if (e.type === 'key' && G.mode === 'intervene' && !G.taken) { G.keyCard = e.code; G.skip = false; }
    const t = BM_say(G, e);
    if (!t) continue;
    if (t[0]) { G.msg = G.msgTick === e.tick && G.msg ? G.msg + ' · ' + t[0] : t[0]; G.msgTick = e.tick; }
    if (t[1] && !s.fast) G.toast = { text: t[1], until: now + BM_TOAST_MS };
  }
}

function BM_role(G) {
  const s = G.s;
  let r = 'watch';
  if (s.phase === 'final') r = 'final';
  else if (G.pvp && s.phase === 'play') r = 'watch';
  else if (s.phase === 'dead') r = G.lastRole;
  else if (s.userBats) r = s.phase === 'play' ? 'run' : 'bat';
  else if (s.userFields) r = s.phase === 'play' ? 'field' : s.phase === 'pitch' ? 'pitch' : 'wait';
  G.lastRole = r === 'final' ? 'watch' : r;
  return r;
}
// Fast auto play is watched from above; otherwise the camera follows the phase.
function BM_view(G) {
  const s = G.s;
  if (s.auto && s.fast) return 'field';
  if (s.phase === 'pitch' || s.phase === 'flight') return (G.view = 'pitch');
  if (s.phase === 'play') return (G.view = 'field');
  return G.view || 'pitch';
}

function BM_input(G) {
  const k = G.keys, c = v => Math.max(-1, Math.min(1, v));
  return { ...G.cmd, dx: c((k.r ? 1 : 0) - (k.l ? 1 : 0) + G.stick.dx) * (G.model.mound ? -1 : 1), dy: c((k.u ? 1 : 0) - (k.d ? 1 : 0) + G.stick.dy), aim: G.aim };
}

// how a player is today (condition and tiredness together), as a mark after the name
// The card shown before the first pitch to a batter: who is up and who is throwing, each with his season and his ratings.
const BM_ARM = ['오버핸드', '사이드암', '언더핸드', '하이킥'];
function BM_who(p, pit, order) {
  const l = p.line, v = k => Math.round(+p[k] || 0);
  return pit ? {
    name: p.name + BM_form(p.form), sub: `${p.throws === 'L' ? '좌투' : '우투'} · ${BM_ARM[p.pitchForm] || BM_ARM[0]}`,
    line: !l ? '' : l.outs ? `평균자책점 ${((l.ra * 27) / l.outs).toFixed(2)} · ${Math.floor(l.outs / 3)}${l.outs % 3 ? ' ' + (l.outs % 3) + '/3' : ''}이닝 · 탈삼진 ${l.so}` : '이번 시즌 첫 등판',
    stats: `구속 ${v('velo')} · 제구 ${v('control')} · 구위 ${v('stuff')}`, more: (p.pitches || []).map(t => BM_PITCH[t] || t).join(' · '),
  } : {
    name: `${order}번 ${p.name}${BM_form(p.form)}`, sub: `${p.bats === 'L' ? '좌타' : '우타'}${BM_POS[p.pos] ? ' · ' + BM_POS[p.pos] : ''}`,
    line: !l ? '' : l.ab ? `타율 ${(l.h / l.ab).toFixed(3).replace(/^0/, '')} · ${l.hr}홈런 · ${l.rbi}타점 · ${l.sb}도루` : '이번 시즌 첫 타석',
    stats: `컨택 ${v('contact')} · 파워 ${v('power')} · 선구안 ${v('eye')} · 주루 ${v('speed')}`, more: '',
  };
}
const BM_form = f => (!(f > 0) ? '' : f >= 1.08 ? ' ▲▲' : f >= 1.03 ? ' ▲' : f <= 0.92 ? ' ▼▼' : f <= 0.97 ? ' ▼' : '');
const BM_POS = { C: '포수', '1B': '1루수', '2B': '2루수', '3B': '3루수', SS: '유격수', LF: '좌익수', CF: '중견수', RF: '우익수', DH: '지명타자' };
// Everything the DOM shows; compared as a string so React re-renders only when something changed.
function BM_hud(G, now) {
  const s = G.s, role = BM_role(G), bt = s.teams[s.batSide], ft = s.teams[s.fldSide], B = bt.lineup[s.batter], P = ft.pitchers[s.mound[s.fldSide]];
  const bl = s.box && s.box[s.batSide].bat[s.batter], pl = s.box && s.box[s.fldSide].pit[s.mound[s.fldSide]];
  const free = b => !s.runners.some(r => r.from === b), choosing = s.phase === 'pitch' && s.sel && s.sel.stage !== 'windup';
  return {
    pvp: !!G.pvp, note: G.pvp ? (G.pvp.broken ? '상대와 경기 내용이 어긋났습니다' : s.wait && !s[s.wait === 'pitch' ? 'userFields' : 'userBats'] ? (s.wait === 'pitch' ? '상대가 공을 고르는 중' : '상대 타격을 기다리는 중') : G.pvp.pv && G.pvp.pv.stage === 'sent' ? '보내는 중' : '') : '',
    role, view: BM_view(G), final: s.phase === 'final', inning: s.inning, top: s.top, outs: s.outs, balls: s.balls, strikes: s.strikes,
    home: s.score.home, away: s.score.away, bases: s.bases.map(b => b != null), batSide: s.batSide,
    batter: `${s.batter + 1}번 ${B.name}${BM_form(B.form)}`, batLine: bl ? `${bl.ab}타수 ${bl.h}안타` : '', pitcher: P.name + BM_form(P.form),
    pitLine: pl ? `투구 ${pl.np} · 체력 ${Math.round(BBRules.stamina(s) * 100)}%` : '',
    stage: s.sel ? s.sel.stage : '', selType: s.sel ? s.sel.type : '', pitches: P.pitches || [], auto: BM_cpu(s), fast: G.fastPref, mode: G.mode, taken: G.taken,
    aField: s.assist.field, aRun: s.assist.run, msg: G.msg, pitchInfo: G.pitchInfo, toast: G.toast && now < G.toast.until ? G.toast.text : '', keyCard: G.keyCard,
    runners: role === 'run' ? s.runners.filter(r => !r.out && !r.scored).map(r => r.from) : [],
    bunt: !!(s.bat && s.bat.bunt), canSteal: role === 'bat' && choosing && !(G.pvp && !G.pvp.real.wait) && s.runners.some(r => r.from < 3 && r.from > 0 && free(r.from + 1)), stealing: s.runners.some(r => r.steal && r.from < 3),
    canHome: role === 'bat' && choosing && !(G.pvp && !G.pvp.real.wait) && s.runners.some(r => r.from === 3), homing: s.runners.some(r => r.steal && r.from === 3), prep: Math.ceil(BBRules.prepLeft(s)),
    canThrow: role === 'field' && !!s.prompt,
    card: (role === 'bat' || role === 'pitch') && choosing && s.balls + s.strikes === 0 && !s.fast && now - (G.cardAt || 0) < 5000 ? { mine: role, bat: BM_who(B, false, s.batter + 1), pit: BM_who(P, true) } : null,
    relief: s.fldSide === s.user && (G.pvp ? choosing && G.pvp.real.wait === 'pitch' && !G.pvp.sent : s.phase === 'dead' || choosing) ? s.teams[s.user].pitchers.map((p, i) => ({ id: p.id, name: p.name + BM_form(p.form), i, arm: Math.round((p.fresh >= 0 ? p.fresh : 1) * 100) })).filter(p => !s.used[s.user].includes(p.i)) : null,
    // bench players may come in between pitches: for the batter, for a runner, or into the field
    swap: (G.pvp ? G.pvp.real.wait === 'pitch' && !G.pvp.sent : s.phase === 'dead' || choosing) ? {
      bench: (s.teams[s.user].bench || []).map(p => ({ id: p.id, name: p.name + BM_form(p.form) })),
      lineup: s.teams[s.user].lineup.map((p, i) => ({ i, name: p.name + BM_form(p.form), pos: BM_POS[p.pos] || '', on: s.batSide === s.user && (i === s.batter || s.runners.some(r => r.i === i && !r.out && !r.scored)) })),
    } : null,
  };
}

// ---- small DOM pieces ----
// Game buttons act on pointer down: no focus (so Space never re-triggers them) and no tap delay.
function BM_Btn({ id, label, sub, onPress, disabled, round, tone, style }) {
  return (
    <button data-bm={id} disabled={disabled} onPointerDown={e => { e.preventDefault(); if (!disabled) onPress(); }} onContextMenu={e => e.preventDefault()}
      style={{
        minWidth: 48, minHeight: 48, padding: round ? 0 : '6px 12px', borderRadius: round ? '50%' : 12, border: `1.5px solid ${tone === 'gold' ? BM_UI.gold : BM_UI.edge}`,
        background: tone === 'gold' ? 'rgba(255,216,77,0.92)' : BM_UI.pad, color: tone === 'gold' ? '#1b2430' : BM_UI.ink, opacity: disabled ? 0.45 : 1,
        fontFamily: BM_UI.font, fontWeight: 800, fontSize: 15, lineHeight: 1.15, cursor: disabled ? 'default' : 'pointer', touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none',
        WebkitTapHighlightColor: 'transparent', boxSizing: 'border-box', whiteSpace: 'nowrap', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(3px)', ...style,
      }}>
      <span>{label}</span>
      {sub && <span style={{ fontSize: 11, fontWeight: 600, opacity: 0.75 }}>{sub}</span>}
    </button>
  );
}

// Thumb stick: writes -1..1 into G.stick (+dy is up the screen, toward the outfield).
function BM_Stick({ G, size }) {
  const [knob, setKnob] = React.useState([0, 0]);
  const set = (dx, dy) => { G.stick.dx = dx; G.stick.dy = dy; setKnob([dx, dy]); };
  const move = e => {
    const r = e.currentTarget.getBoundingClientRect(), R = r.width / 2;
    let dx = (e.clientX - r.left - R) / (R * 0.7), dy = -(e.clientY - r.top - R) / (R * 0.7);
    const len = Math.hypot(dx, dy);
    if (len < 0.18) return set(0, 0);
    if (len > 1) { dx /= len; dy /= len; }
    set(dx, dy);
  };
  React.useEffect(() => () => { G.stick.dx = G.stick.dy = 0; }, []);
  return (
    <div data-bm="stick" aria-label="방향 스틱" onPointerDown={e => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); move(e); }}
      onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e); }} onPointerUp={() => set(0, 0)} onPointerCancel={() => set(0, 0)} onLostPointerCapture={() => set(0, 0)}
      style={{ width: size, height: size, borderRadius: '50%', background: BM_UI.pad, border: `1.5px solid ${BM_UI.edge}`, position: 'relative', touchAction: 'none', backdropFilter: 'blur(3px)' }}>
      <div style={{ position: 'absolute', left: '50%', top: '50%', width: size * 0.42, height: size * 0.42, marginLeft: -size * 0.21, marginTop: -size * 0.21, borderRadius: '50%', background: 'rgba(244,246,248,0.85)', transform: `translate(${knob[0] * size * 0.26}px, ${-knob[1] * size * 0.26}px)`, pointerEvents: 'none' }} />
    </div>
  );
}

function BM_Dots({ label, n, max, col }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
      <span style={{ width: 11, fontSize: 11, fontWeight: 800, color: BM_UI.mute }}>{label}</span>
      {Array.from({ length: max }, (_, i) => <span key={i} style={{ width: 9, height: 9, borderRadius: '50%', background: i < n ? col : 'rgba(255,255,255,0.16)' }} />)}
    </div>
  );
}

function BM_Score({ h, teams, narrow, onMenu, innerRef }) {
  const row = side => (
    <React.Fragment>
      <span style={{ fontSize: 9, color: BM_UI.gold, visibility: h.batSide === side && !h.final ? 'visible' : 'hidden' }}>▶</span>
      <span style={{ width: 10, height: 10, borderRadius: 3, background: teams[side].color || '#888', border: '1px solid rgba(255,255,255,0.5)' }} />
      <span style={{ fontWeight: 800, letterSpacing: 0.5 }}>{teams[side].short}</span>
      <span data-bm={'score-' + side} style={{ fontWeight: 800, fontSize: 20, fontVariantNumeric: 'tabular-nums', textAlign: 'right', minWidth: 22 }}>{h[side]}</span>
    </React.Fragment>
  );
  const base = (x, y, on) => <rect x={x - 6} y={y - 6} width="12" height="12" transform={`rotate(45 ${x} ${y})`} fill={on ? BM_UI.gold : 'rgba(255,255,255,0.16)'} stroke="rgba(255,255,255,0.5)" strokeWidth="1" />;
  return (
    <div ref={innerRef} data-bm="scoreboard" style={{
      position: 'absolute', left: 0, right: 0, top: 0, boxSizing: 'border-box', background: `linear-gradient(${BM_UI.bg}, rgba(12,20,32,0.74))`, color: BM_UI.ink, fontFamily: BM_UI.font, fontSize: 14,
      padding: 'max(6px, env(safe-area-inset-top)) max(10px, env(safe-area-inset-right)) 6px max(10px, env(safe-area-inset-left))', display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: narrow ? 10 : 18, rowGap: 4,
    }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'auto auto auto auto', columnGap: 6, rowGap: 1, alignItems: 'center' }}>{row('away')}{row('home')}</div>
      <div style={{ textAlign: 'center', fontWeight: 800, lineHeight: 1.1 }}>
        <div style={{ fontSize: 10, color: h.top ? BM_UI.gold : 'rgba(255,255,255,0.25)' }}>▲</div>
        <div data-bm="inning">{h.inning}회{h.top ? '초' : '말'}</div>
        <div style={{ fontSize: 10, color: h.top ? 'rgba(255,255,255,0.25)' : BM_UI.gold }}>▼</div>
      </div>
      <svg width="46" height="40" viewBox="0 0 46 40" aria-label="주자">{base(23, 10, h.bases[1])}{base(9, 24, h.bases[2])}{base(37, 24, h.bases[0])}</svg>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <BM_Dots label="B" n={h.balls} max={3} col="#58c26b" />
        <BM_Dots label="S" n={h.strikes} max={2} col={BM_UI.gold} />
        <BM_Dots label="O" n={h.outs} max={2} col="#ff6b5e" />
      </div>
      <div style={{ flex: '1 1 150px', minWidth: 0, fontSize: 13, lineHeight: 1.35, order: narrow ? 5 : 0 }}>
        <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><span style={{ color: BM_UI.mute }}>타 </span><b>{h.batter}</b> <span style={{ color: BM_UI.mute }}>{h.batLine}</span></div>
        <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><span style={{ color: BM_UI.mute }}>투 </span><b>{h.pitcher}</b> <span style={{ color: BM_UI.mute }}>{h.pitLine}</span></div>
      </div>
      <button data-bm="menu" onClick={e => { e.currentTarget.blur(); onMenu(); }} style={{ marginLeft: 'auto', minWidth: 56, minHeight: 44, borderRadius: 10, border: `1.5px solid ${BM_UI.edge}`, background: 'rgba(255,255,255,0.08)', color: BM_UI.ink, fontFamily: BM_UI.font, fontWeight: 800, fontSize: 14, cursor: 'pointer' }}>메뉴</button>
      <div style={{ flex: '1 1 100%', order: 6, display: 'flex', gap: 10, alignItems: 'baseline', fontSize: 13, minHeight: 18 }}>
        <span data-bm="line" style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>{h.msg}</span>
        <span data-bm="pitchinfo" style={{ color: BM_UI.gold, fontWeight: 700, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{h.pitchInfo}</span>
      </div>
    </div>
  );
}

function BM_Controls({ G, h, touch }) {
  const cmd = o => Object.assign(G.cmd, o), edge = 'calc(12px + env(safe-area-inset-bottom))';
  const left = { position: 'absolute', left: 'calc(12px + env(safe-area-inset-left))', bottom: edge }, right = { position: 'absolute', right: 'calc(12px + env(safe-area-inset-right))', bottom: edge };
  const hint = t => !touch && <div style={{ ...left, color: BM_UI.ink, background: BM_UI.pad, borderRadius: 10, padding: '6px 10px', fontFamily: BM_UI.font, fontSize: 13, fontWeight: 600 }}>{t}</div>;
  const stick = touch && <div style={left}><BM_Stick G={G} size={132} /></div>;
  if (h.role === 'bat') return (
    <React.Fragment>
      {hint('Space: 스윙 · V: 번트 · R: 도루 · H: 홈스틸')}
      <div style={{ ...right, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 10 }}>
        {h.prep > 0 && <div data-prep={h.prep} style={{ color: BM_UI.ink, background: BM_UI.pad, borderRadius: 10, padding: '6px 10px', fontFamily: BM_UI.font, fontSize: 13, fontWeight: 600 }}>투구까지 {h.prep}초 · {touch ? '스윙' : 'Space'}: 바로 진행</div>}
        {(h.canHome || h.homing) && <BM_Btn id="steal-home" label={h.homing ? '홈스틸 준비' : '홈스틸'} disabled={h.homing} onPress={() => cmd({ steal: 3 })} />}
        {(h.canSteal || h.stealing) && <BM_Btn id="steal" label={h.stealing ? '도루 준비' : '도루'} disabled={h.stealing} onPress={() => cmd({ steal: true })} />}
        <BM_Btn id="bunt" label={h.bunt ? '번트 풀기' : '번트'} tone={h.bunt ? 'gold' : null} onPress={() => cmd({ bunt: true })} />
        <BM_Btn id="swing" label="스윙" round tone="gold" onPress={() => cmd({ press: true })} style={{ width: 104, height: 104, fontSize: 22 }} />
      </div>
    </React.Fragment>
  );
  if (h.role === 'pitch') return (
    <React.Fragment>
      {stick}{hint('숫자: 구종 · 방향키: 코스 · Space: 투구, 한 번 더 눌러 게이지 멈춤')}
      <div style={{ ...right, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 10 }}>
        <div style={{ display: 'grid', gridTemplateColumns: h.pitches.length > 4 ? 'auto auto auto' : 'auto auto', gap: 6 }}>
          {h.pitches.map((p, i) => <BM_Btn key={p} id={'pitch-' + p} label={`${i + 1} ${BM_PITCH[p] || p}`} tone={h.selType === p ? 'gold' : null} disabled={h.stage !== 'choose'} onPress={() => cmd({ pitch: p })} style={{ fontSize: 14, minHeight: 44 }} />)}
        </div>
        <BM_Btn id="throw-pitch" label={h.stage === 'gauge' ? '멈춤!' : '투구'} round tone="gold" disabled={h.stage === 'windup'} onPress={() => cmd({ press: true })} style={{ width: 96, height: 96, fontSize: 21 }} />
      </div>
    </React.Fragment>
  );
  if (h.role === 'field') {
    const tb = (n, st) => <BM_Btn id={'throw-' + n} label={BM_base(n)} sub={touch ? null : String(n)} tone={h.canThrow ? 'gold' : null} onPress={() => cmd({ throw: n })} style={{ position: 'absolute', width: 58, height: 58, ...st }} />;
    return (
      <React.Fragment>
        {!h.aField && stick}{hint(h.aField ? '숫자 1~4: 송구할 곳 (수비 보조 켜짐)' : '방향키: 야수 이동 · 숫자 1~4: 1루/2루/3루/홈 송구')}
        <div style={{ ...right, width: 176, height: 176 }}>{tb(2, { left: 59, top: 0 })}{tb(3, { left: 0, top: 59 })}{tb(1, { left: 118, top: 59 })}{tb(4, { left: 59, top: 118 })}</div>
      </React.Fragment>
    );
  }
  if (h.role === 'run') return h.aRun ? hint('주루 보조 켜짐: 주자가 알아서 뜁니다') : (
    <React.Fragment>
      {hint('F: 모두 진루 · B: 모두 귀루')}
      <div style={{ ...left, bottom: touch ? edge : 'calc(56px + env(safe-area-inset-bottom))', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {h.runners.slice().sort((a, b) => b - a).map(f => (
          <div key={f} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <span style={{ width: 44, color: BM_UI.ink, fontFamily: BM_UI.font, fontWeight: 800, fontSize: 13, textShadow: '0 1px 3px #000' }}>{f ? f + '루' : '타자'}</span>
            <BM_Btn id={'back-' + f} label="귀루" onPress={() => cmd({ back: f })} style={{ minHeight: 44, fontSize: 13 }} />
            <BM_Btn id={'go-' + f} label="진루" onPress={() => cmd({ go: f })} style={{ minHeight: 44, fontSize: 13 }} />
          </div>
        ))}
      </div>
      <div style={{ ...right, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <BM_Btn id="run-go" label="모두 진루" tone="gold" onPress={() => cmd({ run: 'go' })} style={{ width: 128, minHeight: 58, fontSize: 17 }} />
        <BM_Btn id="run-back" label="모두 귀루" onPress={() => cmd({ run: 'back' })} style={{ width: 128, minHeight: 58, fontSize: 17 }} />
      </div>
    </React.Fragment>
  );
  return null;
}

function BM_Toggle({ id, label, note, on, onChange }) {
  return (
    <button data-bm={id} role="switch" aria-checked={on} onClick={() => onChange(!on)} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 48, padding: '6px 12px', borderRadius: 10, border: `1px solid ${BM_UI.edge}`, background: 'rgba(255,255,255,0.05)', color: BM_UI.ink, fontFamily: BM_UI.font, fontSize: 15, fontWeight: 700, textAlign: 'left', cursor: 'pointer' }}>
      <span style={{ flex: 1 }}>{label}{note && <span style={{ display: 'block', fontSize: 12, fontWeight: 500, color: BM_UI.mute }}>{note}</span>}</span>
      <span style={{ width: 44, height: 26, borderRadius: 13, background: on ? '#58c26b' : 'rgba(255,255,255,0.2)', position: 'relative', flex: 'none' }}>
        <span style={{ position: 'absolute', top: 3, left: on ? 21 : 3, width: 20, height: 20, borderRadius: '50%', background: '#fff', transition: 'left .12s' }} />
      </span>
    </button>
  );
}

const BM_panel = { background: '#111c2b', color: BM_UI.ink, fontFamily: BM_UI.font, borderRadius: 16, border: `1px solid ${BM_UI.edge}`, boxShadow: '0 12px 40px rgba(0,0,0,0.5)', boxSizing: 'border-box' };
const BM_shade = { position: 'absolute', inset: 0, background: 'rgba(5,10,18,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 'max(12px, env(safe-area-inset-top)) 12px max(12px, env(safe-area-inset-bottom))', boxSizing: 'border-box' };
const BM_plain = { minHeight: 48, padding: '8px 14px', borderRadius: 10, border: `1px solid ${BM_UI.edge}`, background: 'rgba(255,255,255,0.08)', color: BM_UI.ink, fontFamily: BM_UI.font, fontSize: 15, fontWeight: 800, cursor: 'pointer' };
const BM_primary = { ...BM_plain, background: BM_UI.gold, color: '#1b2430', border: `1px solid ${BM_UI.gold}` };

function BM_Menu({ G, h, onClose, onQuit, refresh }) {
  const [ask, setAsk] = React.useState(false), [pick, setPick] = React.useState(null);
  const modes = [['direct', '직접 하기'], ['bat', '타자만 직접'], ['pitch', '투수만 직접'], ['intervene', '승부처만 직접'], ['sim', '컴퓨터에 맡기기']];
  return (
    <div data-bm="menu-panel" style={BM_shade}>
      <div data-bb-scroll style={{ ...BM_panel, width: 'min(420px, 100%)', maxHeight: '100%', overflowY: 'auto', touchAction: 'pan-y', padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontSize: 18, fontWeight: 800 }}>경기 메뉴</div>
        {!h.pvp && (<>
        <div style={{ fontSize: 12, color: BM_UI.mute, fontWeight: 700 }}>조작</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {modes.map(([m, t]) => <button key={m} data-bm={'mode-' + m} aria-pressed={h.mode === m} onClick={() => { BM_setMode(G, m); refresh(); }} style={{ ...(h.mode === m ? BM_primary : BM_plain), flex: '1 1 30%', padding: '8px 4px', fontSize: 14 }}>{t}</button>)}
        </div>
        <BM_Toggle id="fast" label="빠르게 넘기기" note="컴퓨터가 대신 하는 동안 쉬는 시간 없이 진행" on={h.fast} onChange={v => { G.fastPref = v; BM_apply(G); refresh(); }} />
        <BM_Toggle id="assist-field" label="수비 보조" note="야수가 알아서 공을 쫓고, 던질 곳만 고릅니다" on={h.aField} onChange={v => { G.s.assist.field = v; refresh(); }} />
        <BM_Toggle id="assist-run" label="주루 보조" note="주자가 알아서 뜁니다 (도루는 직접)" on={h.aRun} onChange={v => { G.s.assist.run = v; refresh(); }} />
        </>)}
        <div style={{ fontSize: 12, color: BM_UI.mute, fontWeight: 700 }}>투수 교체</div>
        {h.relief && h.relief.length ? (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {h.relief.map(p => <button key={p.i} data-bm={'relief-' + p.i} onClick={() => { if (G.pvp) G.pvp.wantSub = p.id; else BBRules.changePitcher(G.s, p.id); refresh(); if (G.pvp) onClose(); }} style={{ ...BM_plain, flex: '1 1 120px' }}>{p.name}<span style={{ display: 'block', fontSize: 12, fontWeight: 600, color: p.arm < 50 ? '#ff9a8a' : BM_UI.mute }}>체력 {p.arm}%</span></button>)}
          </div>
        ) : <div style={{ fontSize: 13, color: BM_UI.mute }}>{h.relief ? '남은 투수가 없습니다.' : '우리 팀 수비 중, 투구 전에만 바꿀 수 있습니다.'}</div>}
        <div style={{ fontSize: 12, color: BM_UI.mute, fontWeight: 700 }}>선수 교체 (대타 · 대주자 · 대수비)</div>
        {!h.swap ? <div style={{ fontSize: 13, color: BM_UI.mute }}>투구 전에만 바꿀 수 있습니다.</div>
          : !h.swap.bench.length ? <div style={{ fontSize: 13, color: BM_UI.mute }}>남은 후보가 없습니다.</div>
          : (<>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {h.swap.bench.map(p => <button key={p.id} data-bm={'bench-' + p.id} aria-pressed={pick === p.id} onClick={() => setPick(pick === p.id ? null : p.id)} style={{ ...(pick === p.id ? BM_primary : BM_plain), flex: '1 1 120px' }}>{p.name}</button>)}
            </div>
            {pick && h.swap.bench.some(p => p.id === pick) && (<>
              <div style={{ fontSize: 13, color: BM_UI.mute }}>누구 자리에 넣을까요? 나간 선수는 이 경기에 다시 나오지 못합니다.</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 6 }}>
                {h.swap.lineup.map(p => <button key={p.i} data-bm={'slot-' + p.i} onClick={() => { if (G.pvp) G.pvp.wantSwap = { slot: p.i, id: pick }; else BBRules.substitute(G.s, G.s.user, p.i, pick); setPick(null); refresh(); if (G.pvp) onClose(); }} style={{ ...BM_plain, minHeight: 44, padding: '6px 8px', fontSize: 14, textAlign: 'left', border: `1px solid ${p.on ? BM_UI.gold : BM_UI.edge}` }}>{p.i + 1}번 {p.name}<span style={{ display: 'block', fontSize: 12, fontWeight: 600, color: BM_UI.mute }}>{p.pos}{p.on ? ' · 타석/주자' : ''}</span></button>)}
              </div>
            </>)}
          </>)}
        {h.pvp && <div style={{ fontSize: 13, color: BM_UI.mute }}>친구 대결은 멈추지 않습니다. 나가면 경기가 끝납니다.</div>}
        <button data-bm="resume" onClick={onClose} style={{ ...BM_primary, marginTop: 6 }}>계속하기</button>
        {ask ? (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ flex: '1 1 160px', fontSize: 14 }}>정말 그만둘까요? 이 경기 결과는 남지 않습니다.</span>
            <button data-bm="quit-yes" onClick={onQuit} style={{ ...BM_plain, background: '#b5342c', border: '1px solid #b5342c' }}>그만두기</button>
            <button data-bm="quit-no" onClick={() => setAsk(false)} style={BM_plain}>취소</button>
          </div>
        ) : <button data-bm="quit" onClick={() => setAsk(true)} style={{ ...BM_plain, color: '#ff9b90' }}>경기 그만두기</button>}
      </div>
    </div>
  );
}

function BM_Final({ sum, teams, onOk }) {
  const u = sum.userSide, n = Math.max(sum.lines.home.length, sum.lines.away.length), won = sum.winner === u, draw = sum.winner === 'draw';
  const th = { padding: '4px 6px', fontWeight: 700, color: BM_UI.mute, fontSize: 12, textAlign: 'right', whiteSpace: 'nowrap' }, td = { padding: '4px 6px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };
  const name = { ...td, textAlign: 'left', fontWeight: 700 }, table = { borderCollapse: 'collapse', width: '100%', fontSize: 14 }, wrap = { overflowX: 'auto', touchAction: 'pan-x pan-y' };
  const pit = sum.pitching[u].filter((p, i) => p.np > 0 || i === 0);
  return (
    <div data-bm="final" style={{ ...BM_shade, background: 'rgba(5,10,18,0.78)' }}>
      <div data-bb-scroll style={{ ...BM_panel, width: 'min(640px, 100%)', maxHeight: '100%', overflowY: 'auto', touchAction: 'pan-y', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
          <span data-bm="result" style={{ fontSize: 24, fontWeight: 800, color: won ? BM_UI.gold : BM_UI.ink }}>{draw ? '무승부' : won ? '승리!' : '패배'}</span>
          <span data-bm="final-score" style={{ fontSize: 18, fontWeight: 700 }}>{teams.away.name} {sum.score.away} : {sum.score.home} {teams.home.name}</span>
        </div>
        <div data-bb-scroll style={wrap}>
          <table style={table}>
            <thead><tr><th style={{ ...th, textAlign: 'left' }}>팀</th>{Array.from({ length: n }, (_, i) => <th key={i} style={th}>{i + 1}</th>)}<th style={{ ...th, color: BM_UI.ink }}>R</th><th style={{ ...th, color: BM_UI.ink }}>H</th></tr></thead>
            <tbody>
              {['away', 'home'].map(side => (
                <tr key={side} style={{ borderTop: `1px solid ${BM_UI.edge}`, background: side === u ? 'rgba(255,216,77,0.08)' : 'none' }}>
                  <td style={name}>{teams[side].short}</td>
                  {Array.from({ length: n }, (_, i) => <td key={i} style={td}>{sum.lines[side][i] != null ? sum.lines[side][i] : 'x'}</td>)}
                  <td style={{ ...td, fontWeight: 800 }}>{sum.score[side]}</td><td style={{ ...td, fontWeight: 800 }}>{sum.teams[side].hits}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ fontSize: 13, fontWeight: 800, color: BM_UI.mute }}>{teams[u].name} 타자</div>
        <div data-bb-scroll style={wrap}>
          <table style={table}>
            <thead><tr><th style={{ ...th, textAlign: 'left' }}>타자</th>{['타수', '안타', '홈런', '타점', '득점', '볼넷', '삼진'].map(t => <th key={t} style={th}>{t}</th>)}</tr></thead>
            <tbody>{sum.batting[u].map((b, i) => <tr key={i} style={{ borderTop: `1px solid ${BM_UI.edge}` }}><td style={name}>{i + 1}. {b.name}</td>{[b.ab, b.h, b.hr, b.rbi, b.r, b.bb, b.k].map((v, j) => <td key={j} style={td}>{v}</td>)}</tr>)}</tbody>
          </table>
        </div>
        <div style={{ fontSize: 13, fontWeight: 800, color: BM_UI.mute }}>{teams[u].name} 투수</div>
        <div data-bb-scroll style={wrap}>
          <table style={table}>
            <thead><tr><th style={{ ...th, textAlign: 'left' }}>투수</th>{['이닝', '투구', '피안타', '실점', '삼진', '볼넷'].map(t => <th key={t} style={th}>{t}</th>)}</tr></thead>
            <tbody>{pit.map((p, i) => <tr key={i} style={{ borderTop: `1px solid ${BM_UI.edge}` }}><td style={name}>{p.name}</td>{[BM_ip(p.outs), p.np, p.h, p.r, p.k, p.bb].map((v, j) => <td key={j} style={td}>{v}</td>)}</tr>)}</tbody>
          </table>
        </div>
        <button data-bm="finish" onClick={onOk} style={BM_primary}>확인</button>
      </div>
    </div>
  );
}

// Room chat for friend matches and the waiting room. New lines show for a few seconds; the button opens the list and the box.
// dark: on top of the game picture (otherwise it sits in a page as a card).
function BM_Chat({ roomId, name, dark, style }) {
  const [lines, setLines] = React.useState([]);
  const [open, setOpen] = React.useState(!dark);
  const [text, setText] = React.useState('');
  const [, tick] = React.useState(0);
  const chat = React.useMemo(() => BBNet.chat(roomId), [roomId]);
  React.useEffect(() => chat.on(m => { setLines(l => (l.some(x => x.key === m.key) ? l : [...l, { ...m, got: Date.now() }].slice(-12))); setTimeout(() => tick(n => n + 1), 7100); }), [chat]);
  const send = () => { chat.say(name, text); setText(''); };
  const shown = open ? lines : lines.filter(m => Date.now() - m.got < 7000).slice(-3);
  const ink = dark ? '#f2f5f9' : 'var(--ink)', pane = dark ? 'rgba(12,20,32,0.82)' : 'var(--paper-warm)', edge = dark ? 'rgba(255,255,255,0.22)' : 'var(--hairline)';
  return (
    <div data-chat style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start', fontFamily: 'system-ui, sans-serif', pointerEvents: 'none', ...style }}>
      {dark && <button data-chat-toggle onClick={() => setOpen(v => !v)} style={{ pointerEvents: 'auto', minHeight: 36, padding: '4px 12px', borderRadius: 10, border: `1.5px solid ${edge}`, background: pane, color: ink, fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>{open ? '채팅 닫기' : '채팅'}</button>}
      {shown.length > 0 && (
        <div data-bb-scroll style={{ pointerEvents: open ? 'auto' : 'none', maxHeight: 150, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 3, width: '100%' }}>
          {shown.map(m => <div key={m.key} style={{ padding: '3px 9px', borderRadius: 8, background: pane, color: ink, fontSize: 14, lineHeight: 1.35, wordBreak: 'break-word', alignSelf: 'flex-start', maxWidth: '100%' }}><b style={{ opacity: 0.75 }}>{m.name}</b> {m.text}</div>)}
        </div>
      )}
      {open && (
        <div style={{ pointerEvents: 'auto', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 64px', gap: 6, width: '100%' }}>
          <input data-chat-input value={text} maxLength={80} placeholder="메시지" autoComplete="off" onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') send(); }} style={{ minHeight: 40, padding: '6px 10px', borderRadius: 10, border: `1.5px solid ${edge}`, background: dark ? 'rgba(12,20,32,0.9)' : 'var(--paper)', color: ink, fontSize: 16, fontFamily: 'inherit', boxSizing: 'border-box', minWidth: 0, userSelect: 'text', WebkitUserSelect: 'text' }} />
          <button data-chat-send onClick={send} style={{ minHeight: 40, borderRadius: 10, border: `1.5px solid ${edge}`, background: pane, color: ink, fontWeight: 800, fontSize: 14, cursor: 'pointer' }}>보내기</button>
        </div>
      )}
    </div>
  );
}

function BBMatch(props) {
  const rootRef = React.useRef(null), canvasRef = React.useRef(null), glRef = React.useRef(null), scoreRef = React.useRef(null), gRef = React.useRef(null), doneRef = React.useRef(false);
  if (!gRef.current) BBMatch.last = gRef.current = BM_newGame(props);
  const G = gRef.current;
  const [h, setH] = React.useState(() => BM_hud(G, 0));
  const [menu, setMenu] = React.useState(false);
  const [size, setSize] = React.useState([0, 0]);
  const menuRef = React.useRef(false);
  menuRef.current = menu;
  const sigRef = React.useRef('');
  const refresh = () => { const n = BM_hud(G, performance.now()); sigRef.current = JSON.stringify(n); setH(n); };
  const touch = (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) || (size[0] > 0 && size[0] < 820);
  const touchRef = React.useRef(touch);
  touchRef.current = touch;

  React.useEffect(() => {
    const root = rootRef.current, cv = canvasRef.current, ctx = cv.getContext('2d');
    let raf = 0, last = performance.now(), W = 0, H = 0, dpr = 1;
    const fit = () => {
      W = root.clientWidth; H = root.clientHeight; dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.max(1, Math.round(W * dpr)); cv.height = Math.max(1, Math.round(H * dpr));
      setSize([W, H]);
    };
    const frame = now => {
      raf = requestAnimationFrame(frame);
      const s = G.s, dt = Math.min(100, now - last);
      last = now;
      // nothing moves under the menu, a key-moment card, the final screen or a hidden tab
      if (G.pvp) { if (G.pvp.real.phase !== 'final') BM_pvpStep(G, dt, now); }
      else if (!menuRef.current && !G.keyCard && !document.hidden && s.phase !== 'final') {
        if (BM_cpu(s) && s.fast) {
          for (let n = G.skip ? 400000 : BM_FAST_TICKS; n > 0 && s.phase !== 'final' && !G.keyCard && BM_cpu(s); n--) { BBRules.step(s, null, BBRules.DT_MS); BM_events(G, now); }
        } else {
          BBRules.step(s, BM_input(G), dt);
          G.cmd = {};
          BM_events(G, now);
        }
        if (s.phase === 'final') G.skip = false;
      }
      const hud = BM_hud(G, now), sig = JSON.stringify(hud);
      if (sig !== sigRef.current) { sigRef.current = sig; setH(hud); }
      if (!W || !H) return;
      const top = scoreRef.current ? scoreRef.current.offsetHeight : 0, bottom = touchRef.current && H > W ? 204 : 12;
      BD_draw(ctx, W, H, dpr, G.s, G.model, { view: hud.view, top, bottom, now, user: !s.auto, host: glRef.current });
    };
    const ro = new ResizeObserver(fit);
    ro.observe(root);
    fit();
    raf = requestAnimationFrame(frame);

    const down = e => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.code === 'Escape') { if (G.s.phase !== 'final') setMenu(v => !v); return; }
      if (menuRef.current || G.keyCard || G.s.phase === 'final' || (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))) return;
      const dir = BM_KEYMAP[e.code], s = G.s, role = G.lastRole, digit = /^(Digit|Numpad)[1-9]$/.test(e.code) ? +e.code.slice(-1) : 0;
      if (dir) G.keys[dir] = true;
      else if (e.code === 'Space') { if (!e.repeat) G.cmd.press = true; }
      else if (digit && role === 'pitch') { const P = s.teams[s.fldSide].pitchers[s.mound[s.fldSide]]; if (P.pitches[digit - 1]) G.cmd.pitch = P.pitches[digit - 1]; }
      else if (digit && role === 'field') G.cmd.throw = digit;
      else if (e.code === 'KeyF') G.cmd.run = 'go';
      else if (e.code === 'KeyB') G.cmd.run = 'back';
      else if (e.code === 'KeyR') G.cmd.steal = true;
      else if (e.code === 'KeyH') G.cmd.steal = 3;
      else if (e.code === 'KeyV') { if (!e.repeat) G.cmd.bunt = true; }
      else return;
      e.preventDefault();
    };
    const up = e => { const dir = BM_KEYMAP[e.code]; if (dir) G.keys[dir] = false; };
    const clear = () => { G.keys = {}; G.aim = null; };
    // the page must not scroll or zoom under the game; lists inside panels still scroll
    const still = e => { if (!(e.target.closest && e.target.closest('[data-bb-scroll]'))) e.preventDefault(); };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', clear);
    root.addEventListener('touchmove', still, { passive: false });
    root.addEventListener('gesturestart', still);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', clear);
      root.removeEventListener('touchmove', still);
      root.removeEventListener('gesturestart', still);
    };
  }, []);

  // dragging on the picture puts the aim point or the pitch target under the finger
  const aimAt = e => {
    const c = G.model.pcam, r = e.currentTarget.getBoundingClientRect();
    if (!c || h.view !== 'pitch' || (h.role !== 'bat' && h.role !== 'pitch')) return;
    G.aim = BD_zoneFromScreen(c, e.clientX - r.left, e.clientY - r.top, G.s.zone);
  };
  const endAim = () => { G.aim = null; };
  const card = (code, take) => {
    G.keyCard = null;
    if (take) { G.taken = true; BBRules.setControl(G.s, 'manual'); BM_apply(G); }
    refresh();
  };
  const finish = () => { if (doneRef.current) return; doneRef.current = true; if (props.onFinish) props.onFinish(BBRules.summary(G.s)); };
  const wide = { position: 'absolute', left: 0, right: 0, display: 'flex', justifyContent: 'center', pointerEvents: 'none' };

  return (
    <div ref={rootRef} data-bm="root" style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', background: '#101820', touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', overscrollBehavior: 'none' }}>
      <div ref={glRef} style={{ position: 'absolute', inset: 0 }} />
      <canvas ref={canvasRef} data-bm="canvas" onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); aimAt(e); }} onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) aimAt(e); }}
        onPointerUp={endAim} onPointerCancel={endAim} onLostPointerCapture={endAim} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', touchAction: 'none' }} />
      <BM_Score h={h} teams={G.s.teams} narrow={size[0] < 640} onMenu={() => setMenu(true)} innerRef={scoreRef} />
      {h.toast && !h.final && (
        <div style={{ ...wide, top: '30%' }}>
          <div data-bm="toast" style={{ padding: '8px 22px', borderRadius: 14, background: 'rgba(12,20,32,0.82)', color: BM_UI.gold, fontFamily: BM_UI.font, fontWeight: 800, fontSize: 30, letterSpacing: 1, textShadow: '0 2px 6px rgba(0,0,0,0.5)' }}>{h.toast}</div>
        </div>
      )}
      {!h.final && !menu && !h.keyCard && (h.auto ? (
        <div style={{ ...wide, bottom: 'calc(12px + env(safe-area-inset-bottom))', gap: 8, flexWrap: 'wrap', pointerEvents: 'auto', padding: '0 10px' }}>
          <BM_Btn id="fast-toggle" label={h.fast ? '빠르게: 켬' : '빠르게: 끔'} onPress={() => { G.fastPref = !G.fastPref; BM_apply(G); }} />
          {h.fast && <BM_Btn id="skip" label={h.mode === 'intervene' ? '다음 승부처까지' : h.mode === 'sim' ? '끝까지 넘기기' : '이번 공수 넘기기'} onPress={() => { G.skip = true; }} />}
          <BM_Btn id="take" label="직접 하기" tone="gold" onPress={() => BM_setMode(G, 'direct')} />
        </div>
      ) : <BM_Controls G={G} h={h} touch={touch} />)}
      {h.card && !h.final && !menu && !h.keyCard && (
        <div data-bm="matchup" style={{ ...wide, top: (scoreRef.current ? scoreRef.current.offsetHeight : 90) + (h.note ? 40 : 8), gap: 8, padding: '0 10px', boxSizing: 'border-box', alignItems: 'stretch' }}>
          {[['bat', '타자'], ['pit', '투수']].map(([k, t]) => { const c = h.card[k], me = (k === 'bat') === (h.card.mine === 'bat'); return (
            <div key={k} data-bm={'matchup-' + k} style={{ flex: '0 1 280px', minWidth: 0, padding: '8px 12px', borderRadius: 8, background: 'rgba(12,20,32,0.86)', borderTop: `3px solid ${me ? BM_UI.gold : 'rgba(255,255,255,0.28)'}`, color: BM_UI.ink, fontFamily: BM_UI.font, fontSize: 13, lineHeight: 1.45 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}><b style={{ fontSize: 15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.name}</b><span style={{ color: BM_UI.mute, fontSize: 12, whiteSpace: 'nowrap' }}>{me ? '우리 ' : '상대 '}{t} · {c.sub}</span></div>
              {c.line && <div style={{ color: BM_UI.gold, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{c.line}</div>}
              <div style={{ fontVariantNumeric: 'tabular-nums' }}>{c.stats}</div>
              {c.more && <div style={{ color: BM_UI.mute, fontSize: 12 }}>{c.more}</div>}
            </div>
          ); })}
        </div>
      )}
      {h.note && !h.final && <div style={{ ...wide, top: (scoreRef.current ? scoreRef.current.offsetHeight : 90) + 6 }}><span data-bm="note" style={{ padding: '4px 12px', borderRadius: 10, background: 'rgba(12,20,32,0.82)', color: BM_UI.ink, fontFamily: BM_UI.font, fontSize: 13, fontWeight: 800 }}>{h.note}</span></div>}
      {h.pvp && props.roomId && !h.final && <BM_Chat roomId={props.roomId} name={props.name} dark style={{ position: 'absolute', left: 10, top: (scoreRef.current ? scoreRef.current.offsetHeight : 90) + 40, width: 'min(300px, 62vw)' }} />}
      {h.taken && !h.final && <div style={{ ...wide, top: (scoreRef.current ? scoreRef.current.offsetHeight : 90) + 6 }}><span style={{ padding: '3px 10px', borderRadius: 10, background: 'rgba(255,216,77,0.9)', color: '#1b2430', fontFamily: BM_UI.font, fontSize: 12, fontWeight: 800 }}>승부처 직접 조작 중</span></div>}
      {h.keyCard && !h.final && (
        <div data-bm="key-card" style={BM_shade}>
          <div style={{ ...BM_panel, width: 'min(360px, 100%)', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: BM_UI.gold }}>승부처</div>
            <div style={{ fontSize: 20, fontWeight: 800 }}>{BM_KEYTEXT[h.keyCard] || h.keyCard}</div>
            <div style={{ fontSize: 14, color: BM_UI.mute }}>{h.inning}회{h.top ? '초' : '말'} · {h.outs}아웃 · {G.s.teams.away.short} {h.away} : {h.home} {G.s.teams.home.short}<br />{G.s.batSide === G.s.user ? '우리 공격' : '우리 수비'}: {h.batter} 타석</div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button data-bm="key-take" onClick={() => card(h.keyCard, true)} style={{ ...BM_primary, flex: 1 }}>직접 하기</button>
              <button data-bm="key-pass" onClick={() => card(h.keyCard, false)} style={{ ...BM_plain, flex: 1 }}>계속 맡기기</button>
            </div>
          </div>
        </div>
      )}
      {menu && !h.final && <BM_Menu G={G} h={h} refresh={refresh} onClose={() => setMenu(false)} onQuit={() => { setMenu(false); if (props.onExit) props.onExit(); }} />}
      {h.final && <BM_Final sum={BBRules.summary(G.s)} teams={G.s.teams} onOk={finish} />}
    </div>
  );
}

Object.assign(window, { BBMatch, BM_Chat });
