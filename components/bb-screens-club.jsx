// Club management screens: roster, player card, standings, records, schedule, result, settings.
// act(fn) runs fn(club) on the live club and saves when fn returns something truthy; it returns fn's result.

// Feedback for the last edit; the element stays in the page so screen readers hear the change.
// float: stays in view at the top of a long screen
function BS_Msg({ msg, float }) {
  const pin = float ? { position: 'sticky', top: 8, zIndex: 2, padding: '8px 12px', borderRadius: 6, background: 'var(--paper-raise)', border: '1px solid var(--hairline)' } : null;
  return (
    <p data-msg={msg ? (msg.bad ? 'bad' : 'ok') : 'none'} role="status" style={{ ...BS_note, ...pin, fontWeight: 600, display: msg ? 'block' : 'none', color: msg && msg.bad ? 'var(--danger)' : 'var(--good)' }}>
      {msg ? msg.text : ''}
    </p>
  );
}

// One player as a small plate: on the field picture, in the rotation, on the bench.
// top: what stands over the name (batting order and position, or the turn in the rotation)
function BS_Chip({ club, p, top, resting, onClick }) {
  const e = BBClub.energy(p), tired = !resting && e < BS_TIRED, [word, color, mark] = BS_COND[BBClub.condition(club, p) + 2];
  return (
    <button data-player={p.id} data-tired={tired || undefined} onClick={onClick} aria-label={`${p.name}, 종합 ${BS_overall(p)}, 체력 ${e}, 컨디션 ${word}`} style={{
      display: 'flex', flexDirection: 'column', gap: 3, width: '100%', minWidth: 0, padding: '6px 7px 7px', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', boxSizing: 'border-box',
      background: 'var(--paper-warm)', color: 'var(--ink)', border: '1px solid var(--hairline)', borderTop: `3px solid ${tired ? 'var(--danger)' : club.color}`, borderRadius: 4, touchAction: 'manipulation',
    }}>
      <span style={{ display: 'flex', alignItems: 'baseline', gap: 4, fontSize: 12, fontWeight: 700, color: 'var(--ink-mute)', whiteSpace: 'nowrap' }}>{top}</span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 3, minWidth: 0 }}>
        <span style={{ fontSize: 15, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
        {mark && <span aria-hidden="true" style={{ fontSize: 9, letterSpacing: '-0.1em', color, flexShrink: 0 }}>{mark}</span>}
      </span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
        <span data-overall style={{ ...BS_digits, fontSize: 20 }}>{BS_overall(p)}</span>
        <span style={{ flex: 1, height: 4, background: 'var(--hairline)' }}><span style={{ display: 'block', height: '100%', width: e + '%', background: BS_energyColor(e) }} /></span>
        <span data-energy={e} style={{ ...BS_digits, fontSize: 14, color: e < BS_TIRED ? BS_energyColor(e) : 'var(--ink-soft)' }}>{e}</span>
      </span>
    </button>
  );
}

// Where each of the nine stands, in % of the field picture (DH waits beside the plate, the next starter is on the mound).
const BS_SPOT = { LF: [17, 21], CF: [50, 11], RF: [83, 21], SS: [33, 41], '2B': [67, 41], '3B': [15, 62], '1B': [85, 62], P: [50, 60], C: [50, 89], DH: [85, 90] };

function BS_Field({ club, onPick }) {
  const plate = (p, top, resting) => {
    const [x, y] = BS_SPOT[p.pos];
    return <div key={p.id} style={{ position: 'absolute', left: x + '%', top: y + '%', width: '27.5%', transform: 'translate(-50%, -50%)' }}><BS_Chip club={club} p={p} top={top} resting={resting} onClick={() => onPick(p.id)} /></div>;
  };
  const order = i => <span style={{ ...BS_digits, fontSize: 15, color: 'var(--accent)' }}>{i + 1}</span>;
  return (
    <div data-list="lineup" style={{ position: 'relative', aspectRatio: '100 / 111', borderRadius: 6, overflow: 'hidden', background: 'var(--paper-dark)' }}>
      <svg viewBox="0 0 100 108" preserveAspectRatio="none" aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0.6 }}>
        <path d="M50 102 L2 49 Q50 -24 98 49 Z" fill="var(--grass-dark)" />
        <path d="M50 100 L24 72 L50 44 L76 72 Z" fill="var(--clay-dark)" />
        <path d="M50 92 L32 72 L50 52 L68 72 Z" fill="var(--grass-dark)" />
        <circle cx="50" cy="72" r="4.5" fill="var(--clay-dark)" />
        <path d="M50 100 L3 48 M50 100 L97 48" stroke="var(--chalk)" strokeWidth="0.5" fill="none" />
        {[[50, 100], [70.5, 72], [50, 46.5], [29.5, 72]].map(([x, y]) => <rect key={x + ':' + y} x={x - 1.3} y={y - 1.3} width="2.6" height="2.6" fill="var(--chalk)" transform={`rotate(45 ${x} ${y})`} />)}
      </svg>
      {club.lineup.map((p, i) => plate(p, <>{order(i)}{BS_POS_SHORT[p.pos]}</>))}
      {plate(club.pitchers[0], <span style={{ color: 'var(--accent)' }}>다음 선발</span>, true)}
    </div>
  );
}

let BS_rosterTab = 'bat';
function BS_Roster({ club, go, onPick, act }) {
  const [msg, setMsg] = React.useState(null);
  const [tab, setTabState] = React.useState(BS_rosterTab);
  const setTab = t => { BS_rosterTab = t; setTabState(t); setMsg(null); };
  const best = () => { const n = act(c => BBClub.bestLineup(c)); setMsg({ text: n ? `타자 ${n}명을 바꿨어요. 지친 선수는 쉬고 오늘 상태가 좋은 선수가 나갑니다.` : '지금 타순이 오늘 가장 좋은 구성이에요.' }); };
  const R = BBClub.ROTATION, low = p => BBClub.energy(p) < BS_TIRED;
  const four = { display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 };
  const order = i => <span style={{ ...BS_digits, fontSize: 15, color: 'var(--accent)' }}>{i + 1}</span>;
  return (
    <BS_Page>
      <BS_Header title="선수단" onBack={() => go('home')} right={<BS_Funds value={club.funds} />} />
      <BS_Tabs name="roster" value={tab} onChange={setTab} options={[['bat', `타자 ${club.lineup.length + club.bench.length}`, club.lineup.some(low)], ['pit', `투수 ${club.pitchers.length}`, low(club.pitchers[0])]]} />
      <BS_Msg msg={msg} />
      {tab === 'bat' ? (
        <>
          <BS_Field club={club} onPick={onPick} />
          <p style={{ ...BS_note, fontSize: 13 }}>큰 숫자는 종합, 막대와 작은 숫자는 체력({BS_TIRED} 아래면 능력이 떨어집니다), ▲▼는 오늘 컨디션. 선수를 누르면 육성, 휴식, 교체를 할 수 있어요.</p>
          {act && <BS_Button variant="secondary" data-action="best-lineup" onClick={best}>추천 라인업으로 바꾸기</BS_Button>}
          <div data-list="bench" style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
            <BS_Sec title="후보" right={club.bench.length + '명 · 쉬는 동안 체력 회복'} />
            <div style={four}>{club.bench.map(p => <BS_Chip key={p.id} club={club} p={p} top="후보" resting onClick={() => onPick(p.id)} />)}</div>
          </div>
          <div data-list="order" style={{ display: 'flex', flexDirection: 'column', marginTop: 12 }}>
            <BS_Sec title="타순" right="수비 위치" />
            {club.lineup.map((p, i) => (
              <button key={p.id} onClick={() => onPick(p.id)} style={{
                display: 'grid', gridTemplateColumns: '26px minmax(0, 1fr) auto 34px', alignItems: 'center', gap: 8, minHeight: 44, padding: '0 4px', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit',
                background: 'transparent', color: 'var(--ink)', border: 0, borderBottom: '1px solid var(--hairline)', touchAction: 'manipulation',
              }}>
                <span style={{ ...BS_digits, fontSize: 20, color: 'var(--accent)', textAlign: 'center' }}>{i + 1}</span>
                <span style={{ fontSize: 16, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                <span style={{ fontSize: 14, color: 'var(--ink-soft)' }}>{BS_POS[p.pos]}</span>
                <span style={{ ...BS_digits, fontSize: 20, textAlign: 'right' }}>{BS_overall(p)}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <div data-list="rotation" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <BS_Sec title="선발 로테이션" right="던진 투수는 맨 뒤로 갑니다" />
            <div style={four}>
              {club.pitchers.slice(0, R).map((p, i) => (
                <div key={p.id} style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                  <span style={{ fontSize: 13, fontWeight: 800, color: i ? 'var(--ink-soft)' : 'var(--accent)', whiteSpace: 'nowrap' }}>{i ? `${i + 1}번째` : '다음 경기'}</span>
                  <span aria-hidden="true" style={{ position: 'relative', height: 10 }}>
                    <span style={{ position: 'absolute', left: 0, right: i < R - 1 ? -6 : 0, top: 4, height: 2, background: 'var(--hairline)' }} />
                    <span style={{ position: 'absolute', left: 0, top: 0, width: 10, height: 10, borderRadius: '50%', background: i ? 'var(--ink-mute)' : 'var(--accent)' }} />
                  </span>
                  <BS_Chip club={club} p={p} top={<>{order(i)}선발</>} resting={i > 0} onClick={() => onPick(p.id)} />
                </div>
              ))}
            </div>
          </div>
          <div data-list="bullpen" style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 16 }}>
            <BS_Sec title="불펜" right="체력이 많이 남은 투수부터 나옵니다" />
            <div style={four}>{club.pitchers.slice(R).map(p => <BS_Chip key={p.id} club={club} p={p} top="불펜" onClick={() => onPick(p.id)} />)}</div>
          </div>
          <p style={{ ...BS_note, fontSize: 13 }}>큰 숫자는 종합, 막대와 작은 숫자는 체력입니다. 투수는 체력만큼만 찬 팔로 나오고, 선발은 던진 뒤 세 경기를 쉬면 회복합니다. 투수를 누르면 순서를 바꾸거나 쿠폰을 쓸 수 있어요.</p>
        </>
      )}
    </BS_Page>
  );
}

function BS_StatRow({ player, stat, funds, onUp }) {
  const value = player[stat], cost = BBClub.upgradeCost(player, stat);
  return (
    <div data-stat={stat} style={{ display: 'grid', gridTemplateColumns: '48px minmax(0, 1fr) 36px 96px 50px', alignItems: 'center', gap: 8, minHeight: 54, borderTop: '1px solid var(--hairline)' }}>
      <span style={{ fontSize: 16, fontWeight: 700 }}>{BS_STAT[stat]}</span>
      <span role="img" aria-label={`${BS_STAT[stat]} ${value}`} style={{ height: 8, background: 'var(--hairline)' }}>
        <span style={{ display: 'block', height: '100%', width: (value / BBClub.MAX_STAT) * 100 + '%', background: value >= 100 ? 'var(--coin)' : 'var(--accent)' }} />
      </span>
      <span data-value style={{ ...BS_digits, fontSize: 26, textAlign: 'right' }}>{value}</span>
      <BS_Button variant="secondary" data-up={stat} disabled={!cost || funds < cost} onClick={() => onUp(1)} aria-label={cost ? `${BS_STAT[stat]} 올리기, 자금 ${cost}` : `${BS_STAT[stat]} 최대`}
        style={{ minHeight: 40, padding: '6px 8px', fontSize: 15, ...BS_tnum }}>
        {cost ? <><span style={{ color: 'var(--accent)', fontWeight: 800 }}>+1</span><span data-cost={cost} style={{ fontWeight: 600 }}>{BS_num(cost)}</span></> : '최대'}
      </BS_Button>
      <BS_Button variant="secondary" data-up10={stat} disabled={!cost || funds < cost} onClick={() => onUp(10)} aria-label={BS_STAT[stat] + ' 열 번 올리기'} style={{ minHeight: 40, padding: '6px 4px', fontSize: 15, fontWeight: 800, color: 'var(--accent)', ...BS_tnum }}>+10</BS_Button>
    </div>
  );
}

const BS_TITLE = { avg: '타율', hr: '홈런', rbi: '타점', sb: '도루', so: '탈삼진', era: '평균자책점' };
const BS_avg = (h, ab) => (ab > 0 ? (h / ab).toFixed(3).replace(/^0/, '') : '-');
const BS_era = (ra, outs) => (outs > 0 ? ((ra * 27) / outs).toFixed(2) : '-');
const BS_titleValue = t => (t.code === 'avg' ? BS_avg(t.value, 1) : t.code === 'era' ? t.value.toFixed(2) : t.value);
// l: a line as BBClub.lineOf gives it
const BS_lineText = (l, pitcher) => (pitcher
  ? `${l.g}경기 · ${Math.floor(l.outs / 3)}${l.outs % 3 ? ' ' + (l.outs % 3) + '/3' : ''}이닝 · 평균자책점 ${BS_era(l.ra, l.outs)} · 탈삼진 ${l.so}`
  : `${l.g}경기 · 타율 ${BS_avg(l.h, l.ab)} · ${l.h}안타 · ${l.hr}홈런 · ${l.rbi}타점 · ${l.sb}도루`);
const BS_coin = <span style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--coin)', flexShrink: 0 }} />;

function BS_Player({ club, player, act, onBack }) {
  const [name, setName] = React.useState(player.name);
  const [number, setNumber] = React.useState(String(player.number));
  const [msg, setMsg] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const busyRef = React.useRef(false), mounted = React.useRef(true);
  React.useEffect(() => () => { mounted.current = false; }, []);
  const say = (text, bad) => { if (mounted.current) setMsg({ text, bad }); };
  const pitcher = player.pos === 'P', R = BBClub.ROTATION;
  const order = club.lineup.findIndex(p => p.id === player.id), bench = !pitcher && order < 0;
  const staff = club.pitchers.findIndex(p => p.id === player.id);
  const role = pitcher ? (staff === 0 ? '다음 선발' : staff < R ? `선발 ${staff + 1}번째` : '불펜') : bench ? '' : `${order + 1}번 타자`;
  const energy = BBClub.energy(player), form = Math.round((BBClub.formOf(club, player) - 1) * 100);
  const season = BBClub.lineOf(club, player.id), live = BBClub.seasonResult(club) ? 0 : 1;
  // a finished season is already in the career line
  const career = Object.fromEntries(BBClub.STAT_KEYS.map((k, i) => [k, ((player.car || [])[i] || 0) + live * season[k]]));

  const saveName = () => {
    if (act(c => BBClub.rename(c, player.id, name))) { setName(name.trim()); say('이름을 바꿨어요.'); }
    else say('이름은 1~8자로 적어 주세요.', true);
  };
  const saveNumber = () => {
    const n = /^\d{1,2}$/.test(number.trim()) ? Number(number.trim()) : NaN;
    if (Number.isNaN(n)) return say('등번호는 0~99 사이 숫자로 적어 주세요.', true);
    if (act(c => BBClub.setNumber(c, player.id, n))) say('등번호를 바꿨어요.');
    else say(`${n}번은 다른 선수가 쓰고 있어요.`, true);
  };
  // as many of the n steps as the funds allow
  const up = (stat, n) => {
    if (act(c => { let k = 0; while (k < n && BBClub.upgrade(c, player.id, stat)) k++; return k > 0; })) setMsg(null);
    else say('자금이 모자라요.', true);
  };
  const upAll = n => {
    if (act(c => { let k = 0; for (let i = 0; i < n; i++) for (const st of BBClub.upgradableStats(player)) if (BBClub.upgrade(c, player.id, st)) k++; return k > 0; })) setMsg(null);
    else say('자금이 모자라요.', true);
  };
  const move = d => { if (act(c => BBClub.swapLineup(c, order, order + d))) say(`${order + d + 1}번 타자로 옮겼어요.`); };
  const swap = other => {
    if (act(c => (bench ? BBClub.swapBench(c, other.id, player.id) : BBClub.swapBench(c, player.id, other.id)))) say(bench ? `${other.name} 선수 대신 주전으로 나갑니다.` : `${other.name} 선수와 바꿔 후보로 내렸어요.`);
  };
  // d places along the staff; the one who stood there comes the other way
  const shift = d => {
    const j = staff + d, other = club.pitchers[j];
    if (!act(c => BBClub.movePitcher(c, player.id, d))) return;
    say(j === 0 ? '다음 경기 선발로 올렸어요.' : j < R ? (staff < R ? `선발 ${j + 1}번째로 옮겼어요.` : `선발 ${j + 1}번째로 올렸어요. ${other.name} 선수는 불펜으로 갑니다.`) : `불펜으로 내렸어요. ${other.name} 선수가 선발 ${staff + 1}번째로 들어옵니다.`);
  };
  const toStarter = () => {
    const was = club.pitchers[0];
    if (act(c => BBClub.setStarter(c, player.id))) say(`다음 경기 선발로 정했어요. ${was.name} 선수는 ${staff < R ? `선발 ${staff + 1}번째로` : '불펜으로'} 갑니다.`);
  };
  // Spend the hub coin first, then use the coupon; if there was nothing to change the coin goes back.
  const coupon = async (reason, use, done) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const n = BBClub.COUPON_COINS, { value: paid, ok } = await coinStatus(Coins.spend(n, reason));
      if (!paid) return say(ok ? '코인이 모자라요.' : '코인을 쓰지 못했습니다. 잠시 후 다시 시도해 주세요.', true);
      if (!act(c => use(c, player.id))) { Coins.earn(n, 'baseball-refund'); return say('쿠폰을 쓰지 못해 코인을 돌려 드렸어요.', true); }
      say(done);
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  const [tab, setTab] = React.useState('grow');
  const cond = BBClub.condition(club, player);
  const edit = { display: 'grid', gridTemplateColumns: '64px minmax(0, 1fr) 76px', alignItems: 'center', gap: 8 };
  const state = { display: 'grid', gridTemplateColumns: '56px minmax(0, 1fr) 108px', alignItems: 'center', gap: 10, minHeight: 60, borderTop: '1px solid var(--hairline)' };
  const couponButton = (id, text, off, run) => (
    <BS_Button variant="secondary" data-coupon={id} disabled={busy || off} aria-label={`${text}, 코인 ${BBClub.COUPON_COINS}개`} onClick={run} style={{ minHeight: 44, padding: '6px 8px', fontSize: 15, ...BS_tnum }}>
      {text} {BS_coin}{BBClub.COUPON_COINS}
    </BS_Button>
  );
  const block = { display: 'flex', flexDirection: 'column' };

  return (
    <BS_Page>
      <BS_Header title="선수" onBack={onBack} right={<BS_Funds value={club.funds} />} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <span style={{
          width: 64, height: 64, borderRadius: 6, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: club.color, color: club.color2, ...BS_digits, fontSize: 40,
        }}>{player.number}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div data-player-name style={{ fontSize: 24, fontWeight: 800, letterSpacing: '-0.02em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{player.name}</div>
          <div data-role={pitcher ? (staff < R ? 'rotation' : 'bullpen') : bench ? 'bench' : 'lineup'} style={{ fontSize: 15, color: 'var(--ink-soft)', wordBreak: 'keep-all' }}>
            {[BS_POS[player.pos], `${BS_HAND[player.throws]}투${BS_HAND[player.bats]}타`, role].filter(Boolean).join(' · ')}
          </div>
        </div>
        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-mute)' }}>종합</div>
          <div data-overall style={{ ...BS_digits, fontSize: 46, marginTop: 2 }}>{BS_overall(player)}</div>
        </div>
      </div>
      <BS_Tabs name="player" value={tab} onChange={setTab} options={[['custom', '커스터마이징'], ['grow', '육성'], ['care', '컨디션·체력', energy < BS_TIRED || cond < 0]]} />
      <BS_Msg msg={msg} float />

      {tab === 'grow' && (
        <>
          <div data-stats style={block}>
            <BS_Sec title="능력치" right="자금으로 올립니다" style={{ borderBottom: 0 }} />
            {BBClub.upgradableStats(player).map(stat => <BS_StatRow key={stat} player={player} stat={stat} funds={club.funds} onUp={n => up(stat, n)} />)}
            <BS_Button variant="secondary" data-up-all onClick={() => upAll(5)} style={{ marginTop: 8 }}>모든 능력치 +5</BS_Button>
          </div>
          {pitcher && (
            <div data-learn style={{ ...block, gap: 10, marginTop: 12 }}>
              <BS_Sec title="구종" right={BBClub.learnablePitches(player).length ? `새 구종 · 자금 ${BS_num(BBClub.pitchCost(player))}` : '모두 배웠어요'} />
              <div style={{ fontSize: 16, fontWeight: 700, wordBreak: 'keep-all' }}>{player.pitches.map(t => BS_PITCH[t]).join(' · ')}</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {BBClub.learnablePitches(player).map(t => (
                  <BS_Button key={t} variant="secondary" data-learn-pitch={t} disabled={club.funds < BBClub.pitchCost(player)} onClick={() => { if (act(c => BBClub.learnPitch(c, player.id, t))) say(BS_PITCH[t] + '을(를) 배웠어요.'); else say('자금이 모자라요.', true); }}>+ {BS_PITCH[t]}</BS_Button>
                ))}
              </div>
            </div>
          )}
          <div data-lines style={{ ...block, gap: 8, marginTop: 12 }}>
            <BS_Sec title="기록" />
            <div style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', gap: '6px 14px', fontSize: 15, lineHeight: 1.5, ...BS_tnum }}>
              <span style={BS_label}>이번 시즌</span><span data-line="season" style={{ wordBreak: 'keep-all' }}>{BS_lineText(season, pitcher)}</span>
              <span style={BS_label}>통산</span><span data-line="career" style={{ wordBreak: 'keep-all', color: 'var(--ink-soft)' }}>{BS_lineText(career, pitcher)}</span>
            </div>
          </div>
        </>
      )}

      {tab === 'care' && (
        <>
          <div data-state style={block}>
            <BS_Sec title="오늘 상태" right={<span data-form={form} style={{ fontWeight: 800, color: form < 0 ? 'var(--danger)' : form > 0 ? 'var(--good)' : 'var(--ink-soft)' }}>능력 {form > 0 ? '+' : ''}{form}%</span>} style={{ borderBottom: 0 }} />
            <div style={state}>
              <span style={{ fontSize: 16, fontWeight: 700 }}>체력</span>
              <BS_Energy p={player} big />
              {couponButton('rest', '회복', energy >= 100, () => coupon('baseball-rest', BBClub.restNow, '체력을 모두 회복했어요.'))}
            </div>
            <div style={state}>
              <span style={{ fontSize: 16, fontWeight: 700 }}>컨디션</span>
              <BS_Cond club={club} p={player} big />
              {couponButton('pep', '최상으로', cond >= 2, () => coupon('baseball-pep', BBClub.pepUp, '오늘 컨디션을 최상으로 올렸어요.'))}
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, paddingTop: 10, borderTop: '1px solid var(--hairline)' }}>
              <p style={{ ...BS_note, flex: 1 }}>
                {pitcher ? '투수는 체력만큼만 찬 팔로 마운드에 오르고, 던지지 않은 날에 회복합니다.' : `체력이 ${BS_TIRED} 아래면 능력이 떨어집니다. 경기에 나가면 줄고 후보로 쉬면 회복합니다.`} 컨디션은 경기일마다 바뀌고 한 단계에 능력 5%입니다.
              </p>
              <CoinPill />
            </div>
          </div>

          {pitcher ? (
            <div data-staff={staff} style={{ ...block, gap: 10, marginTop: 12 }}>
              <BS_Sec title="보직" right={`${staff < R ? `선발 로테이션 ${staff + 1}번째` : '불펜'}${staff === 0 ? ' · 다음 경기 선발' : ''}`} />
              <div style={{ display: 'grid', gridTemplateColumns: staff < R ? '1fr 1fr 1fr' : '1fr 1fr', gap: 8 }}>
                {staff < R
                  ? <>
                    <BS_Button variant="secondary" data-action="staff-up" disabled={staff === 0} onClick={() => shift(-1)} style={{ padding: '10px 4px' }}>▲ 앞으로</BS_Button>
                    <BS_Button variant="secondary" data-action="staff-down" onClick={() => shift(1)} style={{ padding: '10px 4px' }}>{staff === R - 1 ? '▼ 불펜으로' : '▼ 뒤로'}</BS_Button>
                  </>
                  : <BS_Button variant="secondary" data-action="staff-up" onClick={() => shift(R - 1 - staff)} style={{ padding: '10px 4px' }}>▲ 선발진으로</BS_Button>}
                <BS_Button variant="secondary" data-action="starter" disabled={staff === 0} onClick={toStarter} style={{ padding: '10px 4px' }}>다음 선발로</BS_Button>
              </div>
              <p style={BS_note}>앞의 {R}명이 차례로 선발로 나가고, 던진 선발은 맨 뒤로 갑니다. 불펜은 체력이 많이 남은 투수부터 나와요.</p>
            </div>
          ) : (
            <div data-swap={bench ? 'bench' : 'lineup'} style={{ ...block, marginTop: 12 }}>
              {!bench && (
                <>
                  <BS_Sec title="타순" right={`지금 ${order + 1}번`} />
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, margin: '10px 0 24px' }}>
                    <BS_Button variant="secondary" data-action="order-up" disabled={order === 0} onClick={() => move(-1)}>▲ 앞으로</BS_Button>
                    <BS_Button variant="secondary" data-action="order-down" disabled={order === 8} onClick={() => move(1)}>▼ 뒤로</BS_Button>
                  </div>
                </>
              )}
              <BS_Sec title={bench ? '주전으로 올리기' : '쉬게 하기'} right={bench ? '누른 선수의 자리와 수비 위치를 이어받아요' : '누른 후보와 자리를 바꿉니다'} />
              <BS_RowHead lead={bench ? '타순' : ''} />
              {(bench ? club.lineup : club.bench).map((p, i) => <BS_PlayerRow key={p.id} club={club} p={p} lead={bench ? i + 1 : ''} onClick={() => swap(p)} />)}
            </div>
          )}
        </>
      )}

      {tab === 'custom' && (
        <>
          <div style={{ borderRadius: 6, overflow: 'hidden' }}><BS_Shot kind="player" team={club} number={player.number} pitcher={pitcher} left={(pitcher ? player.throws : player.bats) === 'L'} who={player} w={560} h={230} style={{ aspectRatio: '560 / 230' }} /></div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={edit}>
              <label style={BS_label} htmlFor="bs-name">이름</label>
              <input id="bs-name" data-input="name" value={name} maxLength={8} autoComplete="off" onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') saveName(); }} style={BS_input} />
              <BS_Button variant="secondary" data-action="save-name" onClick={saveName}>저장</BS_Button>
            </div>
            <div style={edit}>
              <label style={BS_label} htmlFor="bs-number">등번호</label>
              <input id="bs-number" data-input="number" value={number} maxLength={2} inputMode="numeric" autoComplete="off" onChange={e => setNumber(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') saveNumber(); }} style={BS_input} />
              <BS_Button variant="secondary" data-action="save-number" onClick={saveNumber}>저장</BS_Button>
            </div>
            <div style={{ ...edit, gridTemplateColumns: '64px minmax(0, 1fr)' }}>
              <span style={BS_label}>타석</span>
              <BS_Segment name="bats" options={[['R', '우타'], ['L', '좌타']]} value={player.bats} onChange={v => act(c => BBClub.setBats(c, player.id, v))} />
            </div>
            <div style={{ ...edit, gridTemplateColumns: '64px minmax(0, 1fr) 64px' }}>
              <label style={BS_label} htmlFor="bs-height">키</label>
              <input id="bs-height" data-input="height" type="range" min={BBClub.MIN_HEIGHT} max={BBClub.MAX_HEIGHT} value={player.height} onChange={e => act(c => BBClub.setLook(c, player.id, { height: +e.target.value }))} style={{ width: '100%', minHeight: 44, accentColor: 'var(--accent)' }} />
              <span style={{ fontSize: 16, fontWeight: 700, textAlign: 'right', ...BS_tnum }}>{player.height}cm</span>
            </div>
            <div style={{ ...edit, gridTemplateColumns: '64px minmax(0, 1fr)' }}>
              <span style={BS_label}>체형</span>
              <BS_Segment name="build" options={[['slim', '날쌘돌이'], ['normal', '근육'], ['big', '거포']]} value={player.build} onChange={v => act(c => BBClub.setLook(c, player.id, { build: v }))} />
            </div>
            <div style={{ ...edit, gridTemplateColumns: '64px minmax(0, 1fr)' }}>
              <span style={BS_label}>{pitcher ? '투구폼' : '타격폼'}</span>
              {pitcher
                ? <BS_Segment name="pitch-form" options={[[0, '오버핸드'], [1, '사이드암'], [2, '언더핸드'], [3, '하이킥']]} value={player.pitchForm} onChange={v => act(c => BBClub.setLook(c, player.id, { pitchForm: v }))} />
                : <BS_Segment name="bat-form" options={[[0, '기본'], [1, '오픈'], [2, '웅크림'], [3, '레그킥']]} value={player.batForm} onChange={v => act(c => BBClub.setLook(c, player.id, { batForm: v }))} />}
            </div>
          </div>
        </>
      )}
    </BS_Page>
  );
}

const BS_th = { padding: '8px 4px', fontSize: 12, fontWeight: 700, color: 'var(--ink-mute)', textAlign: 'right', whiteSpace: 'nowrap' };
const BS_td = { padding: '10px 4px', fontSize: 15, textAlign: 'right', borderTop: '1px solid var(--hairline)', whiteSpace: 'nowrap', ...BS_tnum };

function BS_Standings({ club, go }) {
  const rows = BBClub.standings(club);
  const cols = [['games', '경기'], ['wins', '승'], ['losses', '패'], ['draws', '무'], ['runsFor', '득점'], ['runsAgainst', '실점']];
  const top = BS_topLeague(club), up = i => !top && i < BBClub.PROMOTE_RANK;
  return (
    <BS_Page width={640}>
      <BS_Header title={`${BS_league(club.season.lg)} 순위표`} onBack={() => go('home')} right={<span style={BS_pill}>시즌 {club.season.number}</span>} />
      <div style={{ ...BS_card, padding: '4px 8px', overflowX: 'auto' }}>
        <table data-standings style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={{ ...BS_th, textAlign: 'center' }}>순위</th>
              <th style={{ ...BS_th, textAlign: 'left' }}>팀</th>
              {cols.map(([k, t]) => <th key={k} style={BS_th}>{t}</th>)}
              <th style={BS_th}>득실</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id} data-team={r.id} data-me={r.me || undefined} data-promote={up(i) || undefined} style={r.me ? { background: 'color-mix(in srgb, var(--accent) 16%, transparent)' } : null}>
                <td style={{ ...BS_td, textAlign: 'center', fontWeight: 800, color: r.me ? 'var(--accent)' : 'var(--ink)', boxShadow: up(i) ? 'inset 3px 0 0 var(--coin)' : 'none' }}>
                  {i + 1}{up(i) && <span style={{ display: 'block', fontSize: 10, lineHeight: 1, color: 'var(--coin)' }}>승격</span>}
                </td>
                <td style={{ ...BS_td, textAlign: 'left', fontWeight: r.me ? 800 : 600, maxWidth: 0, width: '40%' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <span style={{ width: 10, height: 10, borderRadius: '50%', background: r.color, flexShrink: 0, boxShadow: '0 0 0 1px var(--hairline)' }} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name}</span>
                  </span>
                </td>
                {cols.map(([k]) => <td key={k} data-col={k} style={BS_td}>{r[k]}</td>)}
                <td data-col="diff" style={{ ...BS_td, fontWeight: 700, color: r.diff > 0 ? 'var(--good)' : r.diff < 0 ? 'var(--danger)' : 'var(--ink-mute)' }}>{r.diff > 0 ? '+' + r.diff : r.diff}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p data-promote-note style={BS_note}>{top ? '가장 높은 리그입니다.' : `시즌을 ${BBClub.PROMOTE_RANK}위 이내로 마치면 ${BS_league(club.season.lg + 1)}로 승격합니다. 강등은 없어요.`} 승수가 같으면 득실, 그다음 득점 순서이고, 시즌이 끝나면 순위에 따라 보너스 자금을 받아요.</p>
    </BS_Page>
  );
}

function BS_Records({ club, go }) {
  const row = { display: 'grid', gridTemplateColumns: '20px minmax(0, 1fr) auto', alignItems: 'center', gap: 8, padding: '7px 12px', fontSize: 15, borderTop: '1px solid var(--hairline)', ...BS_tnum };
  const mine = { background: 'color-mix(in srgb, var(--accent) 16%, transparent)', fontWeight: 800 };
  return (
    <BS_Page width={920}>
      <BS_Header title="기록실" onBack={() => go('home')} right={<span style={BS_pill}>시즌 {club.season.number} · {BS_league(club.season.lg)}</span>} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(250px, 100%), 1fr))', gap: 12, alignItems: 'start' }}>
        {BBClub.TITLES.map(code => {
          const list = BBClub.leaders(club, code, 5);
          return (
            <div key={code} data-leaders={code} style={BS_card}>
              <div style={{ ...BS_label, padding: '10px 12px 8px' }}>{BS_TITLE[code]}</div>
              {list.map((r, i) => (
                <div key={r.id} data-me={r.me || undefined} style={{ ...row, ...(r.me ? mine : null) }}>
                  <span style={{ fontWeight: 800, textAlign: 'center', color: r.me ? 'var(--accent)' : 'var(--ink-mute)' }}>{i + 1}</span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name} <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--ink-mute)' }}>{r.short}</span></span>
                  <span style={{ fontWeight: 800 }}>{BS_titleValue({ code, value: r.value })}</span>
                </div>
              ))}
              {!list.length && <p style={{ ...BS_note, padding: '8px 12px 12px', borderTop: '1px solid var(--hairline)' }}>아직 기록이 없어요.</p>}
            </div>
          );
        })}
      </div>
      <p style={BS_note}>리그 일곱 팀 선수 모두의 이번 시즌 순위입니다. 타율과 평균자책점은 많이 나온 선수만 들어가요. 시즌이 끝날 때 1위인 내 선수는 타이틀 상금을 받습니다.</p>
      <BS_Goals club={club} />
      <div data-history style={BS_card}>
        <div style={{ ...BS_label, padding: '10px 12px 8px' }}>역대 시즌</div>
        {club.history.slice().reverse().map(h => (
          <div key={h.n} data-season={h.n} style={{ padding: '8px 12px', borderTop: '1px solid var(--hairline)', fontSize: 15, ...BS_tnum }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 10px', alignItems: 'baseline' }}>
              <strong>시즌 {h.n}</strong>
              <span style={{ color: 'var(--ink-soft)' }}>{BS_league(h.lg)}</span>
              <strong style={{ color: h.rank <= BBClub.PROMOTE_RANK ? 'var(--coin)' : 'var(--ink)' }}>{h.rank}위</strong>
              <span style={{ color: 'var(--ink-soft)' }}>{h.w}승 {h.d}무 {h.l}패</span>
            </div>
            {h.titles.length > 0 && <div data-titles style={{ fontSize: 13, color: 'var(--coin)', marginTop: 2, wordBreak: 'keep-all' }}>{h.titles.map(t => `${BS_TITLE[t.code]} ${t.name} ${BS_titleValue(t)}`).join(' · ')}</div>}
          </div>
        ))}
        {!club.history.length && <p style={{ ...BS_note, padding: '8px 12px 12px', borderTop: '1px solid var(--hairline)' }}>아직 끝난 시즌이 없어요.</p>}
      </div>
    </BS_Page>
  );
}

// mine/theirs from a game's score, seen from my side
const BS_outcome = (score, home) => {
  const mine = home ? score.home : score.away, theirs = home ? score.away : score.home;
  return { mine, theirs, code: mine > theirs ? 'win' : mine < theirs ? 'loss' : 'draw' };
};
const BS_OUTCOME = { win: ['승', '승리', 'var(--good)'], draw: ['무', '무승부', 'var(--ink-soft)'], loss: ['패', '패배', 'var(--danger)'] };

function BS_Schedule({ club, go }) {
  return (
    <BS_Page>
      <BS_Header title={`시즌 ${club.season.number} 일정`} onBack={() => go('home')} />
      <div data-schedule style={BS_card}>
        {club.season.days.map((d, i) => {
          const g = d.games[0], home = g.home === 'me', opp = BS_team(club, home ? g.away : g.home);
          const o = g.score && BS_outcome(g.score, home), next = i === club.season.day;
          return (
            <div key={i} data-day={i + 1} style={{
              display: 'grid', gridTemplateColumns: '30px 40px minmax(0, 1fr) auto', alignItems: 'center', gap: 10, padding: '10px 12px', minHeight: 48, boxSizing: 'border-box',
              borderTop: i ? '1px solid var(--hairline)' : 0, background: next ? 'color-mix(in srgb, var(--accent) 14%, transparent)' : 'transparent',
            }}>
              <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink-mute)', textAlign: 'center', ...BS_tnum }}>{i + 1}</span>
              <span style={{ fontSize: 12, fontWeight: 700, textAlign: 'center', padding: '2px 0', borderRadius: 6, border: '1px solid var(--hairline)', color: home ? 'var(--accent)' : 'var(--clay)' }}>{home ? '홈' : '원정'}</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: opp.color, flexShrink: 0, boxShadow: '0 0 0 1px var(--hairline)' }} />
                <span style={{ fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{opp.name}</span>
              </span>
              {o
                ? <span data-result={o.code} style={{ fontSize: 15, fontWeight: 800, color: BS_OUTCOME[o.code][2], ...BS_tnum }}>{BS_OUTCOME[o.code][0]} {o.mine} : {o.theirs}</span>
                : <span style={{ fontSize: 13, fontWeight: next ? 800 : 400, color: next ? 'var(--accent)' : 'var(--ink-mute)' }}>{next ? '다음 경기' : '예정'}</span>}
            </div>
          );
        })}
      </div>
    </BS_Page>
  );
}

const BS_REWARD = { base: '기본', win: '승리', draw: '무승부', loss: '패배', hits: '안타', homeRuns: '홈런', strikeouts: '삼진', walks: '볼넷' };

function BS_LineScore({ summary, away, home }) {
  const lines = summary.lines;
  if (!lines || !Array.isArray(lines.home) || !Array.isArray(lines.away)) return null;
  const n = Math.max(lines.home.length, lines.away.length);
  const cell = { padding: '6px 4px', fontSize: 14, textAlign: 'center', minWidth: 20, ...BS_tnum };
  const row = (team, list, total) => (
    <tr>
      <td style={{ ...cell, textAlign: 'left', fontWeight: 700, maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{team.name}</td>
      {Array.from({ length: n }, (_, i) => <td key={i} style={{ ...cell, color: 'var(--ink-soft)' }}>{i < list.length ? list[i] : '-'}</td>)}
      <td style={{ ...cell, fontWeight: 800 }}>{total}</td>
    </tr>
  );
  return (
    <div style={{ overflowX: 'auto' }}>
      <table data-linescore style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ color: 'var(--ink-mute)' }}>
            <th style={{ ...cell, textAlign: 'left', fontWeight: 600 }}>이닝</th>
            {Array.from({ length: n }, (_, i) => <th key={i} style={{ ...cell, fontWeight: 600 }}>{i + 1}</th>)}
            <th style={{ ...cell, fontWeight: 600 }}>계</th>
          </tr>
        </thead>
        <tbody>{row(away, lines.away, summary.score.away)}{row(home, lines.home, summary.score.home)}</tbody>
      </table>
    </div>
  );
}

// result: { summary, home (bool), opponent, out (what playDay returned), before, after, daily }
function BS_Result({ club, result, store, offline, onHome, onNextSeason }) {
  const { summary, out, opponent } = result;
  const o = BS_outcome(summary.score, result.home), [, word, color] = BS_OUTCOME[o.code];
  const away = result.home ? opponent : club, home = result.home ? club : opponent;
  const line = { display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 15, padding: '5px 0', ...BS_tnum };
  const end = out.seasonEnd;
  return (
    <BS_Page>
      <div style={{ textAlign: 'center', padding: '8px 0 0' }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink-mute)', ...BS_tnum }}>시즌 {club.season.number} · {out.day}일차</div>
        <h1 data-outcome={o.code} style={{ margin: '2px 0 0', fontSize: 30, fontWeight: 800, color }}>{word}</h1>
      </div>
      <div style={{ ...BS_card, padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <BS_Versus away={away} home={home} score={summary.score} />
        <BS_LineScore summary={summary} away={away} home={home} />
      </div>

      <div data-reward={out.reward.total} style={{ ...BS_card, padding: '12px 16px' }}>
        <div style={{ ...BS_label, marginBottom: 4 }}>경기 보상</div>
        {out.reward.lines.map(l => (
          <div key={l.code} data-line={l.code} style={line}>
            <span style={{ color: 'var(--ink-soft)' }}>{BS_REWARD[l.code]}{l.count ? ` ×${l.count}` : ''}</span>
            <span>+{BS_num(l.amount)}</span>
          </div>
        ))}
        <div style={{ ...line, borderTop: '1px solid var(--hairline)', marginTop: 4, paddingTop: 9, fontSize: 17, fontWeight: 800 }}>
          <span>받은 자금</span>
          <span style={{ color: 'var(--good)' }}>+{BS_num(out.reward.total)}</span>
        </div>
        {(out.goals || []).map(g => (
          <div key={g.code} data-line="goal" data-goal={g.code} style={{ ...line, fontWeight: 700 }}>
            <span>목표 달성 · {BS_goalText(g)}</span>
            <span style={{ color: 'var(--good)' }}>+{BS_num(g.prize)}</span>
          </div>
        ))}
        {end && (
          <div data-line="bonus" style={{ ...line, fontWeight: 700 }}>
            <span>시즌 {end.rank}위 보너스</span>
            <span style={{ color: 'var(--good)' }}>+{BS_num(end.bonus)}</span>
          </div>
        )}
        {end && end.prize > 0 && (
          <div data-line="titles" style={{ ...line, fontWeight: 700 }}>
            <span>개인 타이틀 ×{end.titles.filter(t => t.me).length}</span>
            <span style={{ color: 'var(--good)' }}>+{BS_num(end.prize)}</span>
          </div>
        )}
        <div data-funds-change style={{ ...line, color: 'var(--ink-mute)', fontSize: 14 }}>
          <span>구단 자금</span>
          <span><span data-before>{BS_num(result.before)}</span> → <strong data-after style={{ color: 'var(--ink)' }}>{BS_num(result.after)}</strong></span>
        </div>
        {result.daily > 0 && (
          <div data-line="daily" style={{ ...line, color: 'var(--coin)', fontWeight: 700 }}>
            <span>오늘의 첫 경기</span>
            <span>코인 +{result.daily}</span>
          </div>
        )}
      </div>

      {end && (
        <div data-season-end style={{ ...BS_card, padding: 16, display: 'flex', flexDirection: 'column', gap: 10, borderTop: '3px solid var(--coin)' }}>
          <div style={{ fontSize: 18, fontWeight: 800 }}>시즌 {club.season.number} 종료 · 최종 <span data-final-rank={end.rank} style={{ color: 'var(--coin)' }}>{end.rank}위</span></div>
          <p data-promoted={end.promoted} style={{ ...BS_note, color: end.promoted ? 'var(--coin)' : 'var(--ink-mute)', fontWeight: end.promoted ? 800 : 400, fontSize: end.promoted ? 16 : 14 }}>
            {end.promoted ? `${BS_league(club.season.lg + 1)}로 승격했습니다!` : BS_topLeague(club) ? '다음 시즌도 가장 높은 리그에서 뜁니다.' : `${BBClub.PROMOTE_RANK}위 안에 들지 못해 다음 시즌도 ${BS_league(club.season.lg)}에서 뜁니다.`}
          </p>
          {end.titles.length > 0 && (
            <div data-titles>
              <div style={BS_label}>개인 타이틀{end.prize > 0 ? ` · 내 선수 상금 ${BS_num(end.prize)}` : ''}</div>
              {end.titles.map(t => (
                <div key={t.code} data-title={t.code} data-me={t.me || undefined} style={{ ...line, padding: '5px 8px', margin: '2px -8px 0', borderRadius: 8, fontWeight: t.me ? 800 : 400, background: t.me ? 'color-mix(in srgb, var(--coin) 18%, transparent)' : 'transparent' }}>
                  <span style={{ color: 'var(--ink-mute)', flexShrink: 0, width: 76 }}>{BS_TITLE[t.code]}</span>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.name} <span style={{ fontSize: 12, color: 'var(--ink-mute)' }}>{t.short}</span></span>
                  <span>{BS_titleValue(t)}</span>
                </div>
              ))}
            </div>
          )}
          <BS_Button data-action="next-season" onClick={onNextSeason}>다음 시즌</BS_Button>
        </div>
      )}

      {out.games.length > 1 && (
        <div data-others style={{ ...BS_card, padding: '12px 16px' }}>
          <div style={{ ...BS_label, marginBottom: 4 }}>같은 날 다른 경기</div>
          {out.games.slice(1).map((g, i) => {
            const a = BS_team(club, g.away), h = BS_team(club, g.home);
            const name = { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
            return (
              <div key={i} style={{ ...line, alignItems: 'center', color: 'var(--ink-soft)' }}>
                <span style={{ ...name, textAlign: 'right', fontWeight: g.score.away > g.score.home ? 800 : 400 }}>{a ? a.name : '-'}</span>
                <span style={{ fontWeight: 800, color: 'var(--ink)', flexShrink: 0 }}>{g.score.away} : {g.score.home}</span>
                <span style={{ ...name, fontWeight: g.score.home > g.score.away ? 800 : 400 }}>{h ? h.name : '-'}</span>
              </div>
            );
          })}
        </div>
      )}

      <StoreNotes store={store} offline={false} />
      <BS_Button data-action="home" variant={end ? 'secondary' : 'primary'} onClick={onHome}>홈으로</BS_Button>
      <AdSlot place="result" style={{ marginTop: 8 }} />
    </BS_Page>
  );
}

const BS_EXCHANGE = [1, 10];

function BS_Settings({ club, act, go, onReset }) {
  const coins = useCoins();
  const [name, setName] = React.useState(club.name);
  const [msg, setMsg] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [confirm, setConfirm] = React.useState(false);
  const busyRef = React.useRef(false), mounted = React.useRef(true);
  React.useEffect(() => () => { mounted.current = false; }, []);
  const say = (text, bad) => { if (mounted.current) setMsg({ text, bad }); };

  const saveName = () => {
    if (act(c => BBClub.setClubName(c, name))) { setName(name.trim()); say('구단 이름을 바꿨어요.'); }
    else say('구단 이름은 1~10자로 적어 주세요.', true);
  };
  // Spend the hub coins first, then add the funds; if the funds cannot be added the coins go back.
  const exchange = async n => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const { value: paid, ok } = await coinStatus(Coins.spend(n, 'baseball-funds'));
      if (!paid) return say(ok ? '코인이 모자라요.' : '코인을 쓰지 못했습니다. 잠시 후 다시 시도해 주세요.', true);
      if (!act(c => BBClub.addCoins(c, n))) { Coins.earn(n, 'baseball-refund'); return say('자금으로 바꾸지 못해 코인을 돌려 드렸어요.', true); }
      say(`코인 ${n}개를 자금 ${BS_num(n * BBClub.COIN_VALUE)}으로 바꿨어요.`);
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  const box = { ...BS_card, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 };
  const [code, setCode] = React.useState('');
  const useCode = () => { if (act(c => BBClub.cheat(c, code.trim()))) { setCode(''); say('자금을 가득 채웠어요.'); } else say('맞지 않는 코드예요.', true); };

  return (
    <BS_Page>
      <BS_Header title="설정" onBack={() => go('home')} right={<BS_Funds value={club.funds} />} />
      <BS_Msg msg={msg} />

      <div style={box}>
        <label style={BS_label} htmlFor="bs-club">구단 이름</label>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 76px', gap: 8 }}>
          <input id="bs-club" data-input="club-name" value={name} maxLength={10} autoComplete="off" onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') saveName(); }} style={BS_input} />
          <BS_Button variant="secondary" data-action="save-club" onClick={saveName}>저장</BS_Button>
        </div>
        <span style={BS_label}>유니폼 색</span>
        <BS_Swatches name="main" colors={BS_COLORS} value={club.color} onChange={v => act(c => BBClub.setColors(c, v, c.color2))} />
        <span style={BS_label}>글자 색</span>
        <BS_Swatches name="second" colors={BS_COLORS2} value={club.color2} onChange={v => act(c => BBClub.setColors(c, c.color, v))} />
        <span style={BS_label}>구단 로고</span>
        <BS_IconPicker team={club} value={club.icon} onChange={v => act(c => BBClub.setIcon(c, v))} />
      </div>

      <div style={box}>
        <span style={BS_label}>기본 이닝</span>
        <BS_Segment name="innings" options={BS_INNINGS} value={club.settings.innings} onChange={v => act(c => BBClub.setSettings(c, { innings: v }))} />
        <p style={BS_note}>리그의 다른 경기도 같은 이닝으로 치러집니다.</p>
        <BS_Toggle name="field" label="수비 보조" hint="야수가 알아서 공을 쫓고, 던질 곳만 골라요" on={club.settings.assist.field} onChange={v => act(c => BBClub.setSettings(c, { assist: { field: v } }))} />
        <BS_Toggle name="run" label="주루 보조" hint="주자가 알아서 뛰어요" on={club.settings.assist.run} onChange={v => act(c => BBClub.setSettings(c, { assist: { run: v } }))} />
      </div>

      <div data-exchange style={box}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span style={BS_label}>코인을 자금으로</span>
          <CoinPill />
        </div>
        <p style={BS_note}>게임 허브 코인 1개를 구단 자금 {BBClub.COIN_VALUE}으로 바꿉니다. 되돌릴 수 없어요.</p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {BS_EXCHANGE.map(n => (
            <BS_Button key={n} variant="secondary" data-exchange-coins={n} disabled={busy || coins < n} onClick={() => exchange(n)} style={BS_tnum}>
              {n}개 → 자금 {BS_num(n * BBClub.COIN_VALUE)}
            </BS_Button>
          ))}
        </div>
      </div>

      <div data-code style={box}>
        <label style={BS_label} htmlFor="bs-code">코드 입력</label>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 76px', gap: 8 }}>
          <input id="bs-code" data-input="code" value={code} maxLength={20} autoComplete="off" onChange={e => setCode(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') useCode(); }} style={BS_input} />
          <BS_Button variant="secondary" data-action="use-code" onClick={useCode}>확인</BS_Button>
        </div>
      </div>

      <div style={box}>
        {confirm ? (
          <>
            <p data-confirm style={{ ...BS_note, color: 'var(--ink)' }}>구단을 새로 만들까요? 새 구단을 확정하면 지금 선수, 자금, 시즌 기록이 모두 사라집니다.</p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <BS_Button variant="ghost" onClick={() => setConfirm(false)}>취소</BS_Button>
              <BS_Button variant="danger" data-action="reset-yes" onClick={onReset}>새로 만들기</BS_Button>
            </div>
          </>
        ) : (
          <BS_Button variant="danger" data-action="reset" onClick={() => setConfirm(true)}>구단 새로 만들기</BS_Button>
        )}
      </div>
    </BS_Page>
  );
}
