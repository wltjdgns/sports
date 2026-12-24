// Shared pieces of the club screens, the account row, club creation, the home screen and the stand-in match.
const BS_COLORS = ['#1f6feb', '#c0392b', '#1e8449', '#d68910', '#6c3483', '#0e7c86', '#34495e', '#d6336c'];
const BS_COLORS2 = ['#ffffff', '#f7dc6f', '#111a24'];
const BS_POS_SHORT = { C: '포수', '1B': '1루', '2B': '2루', '3B': '3루', SS: '유격', LF: '좌익', CF: '중견', RF: '우익', DH: '지명', P: '투수', BN: '후보' };
const BS_POS = { C: '포수', '1B': '1루수', '2B': '2루수', '3B': '3루수', SS: '유격수', LF: '좌익수', CF: '중견수', RF: '우익수', DH: '지명타자', P: '투수', BN: '후보 야수' };
const BS_STAT = { contact: '컨택', power: '파워', eye: '선구안', speed: '주루', field: '수비', arm: '어깨', velo: '구속', control: '제구', stuff: '구위', stamina: '체력' };
const BS_PITCH = { fast: '직구', slider: '슬라이더', curve: '커브', change: '체인지업', cutter: '커터', sinker: '싱커', fork: '포크볼', sweeper: '스위퍼', knuckle: '너클볼' };
const BS_HAND = { R: '우', L: '좌' };

const BS_num = v => (Number.isFinite(v) ? v.toLocaleString('ko-KR') : '-');
const BS_overall = p => {
  const stats = BBClub.upgradableStats(p);
  return Math.round(stats.reduce((a, k) => a + p[k], 0) / stats.length);
};
// Nine batters and the starter: the side that takes the field.
const BS_teamOverall = t => Math.round([...t.lineup, t.pitchers[0]].reduce((a, p) => a + BS_overall(p), 0) / 10);
const BS_team = (club, id) => (id === 'me' ? club : club.season.teams.find(t => t.id === id));
const BS_league = lg => `${BBClub.LEAGUES.length - lg}부 리그`;
const BS_topLeague = club => club.season.lg >= BBClub.LEAGUES.length - 1;
const BS_rank = club => {
  const rows = BBClub.standings(club), i = rows.findIndex(r => r.me);
  return { rank: i + 1, row: rows[i] };
};

const BS_card = { background: 'var(--paper-warm)', border: '1px solid var(--hairline)', borderRadius: 6, boxSizing: 'border-box' };
const BS_note = { fontSize: 14, lineHeight: 1.5, color: 'var(--ink-mute)', margin: 0, wordBreak: 'keep-all' };
const BS_label = { fontSize: 14, fontWeight: 700, color: 'var(--ink-soft)' };
const BS_input = {
  padding: '10px 12px', minHeight: 48, borderRadius: 6, border: '1px solid var(--hairline)', fontSize: 16, fontFamily: 'inherit',
  background: 'var(--paper)', color: 'var(--ink)', boxSizing: 'border-box', width: '100%', minWidth: 0,
};
const BS_tnum = { fontVariantNumeric: 'tabular-nums' };
// the scoreboard face: jersey numbers, ratings, scores
const BS_digits = { fontFamily: 'var(--font-num)', fontWeight: 700, fontVariantNumeric: 'tabular-nums', lineHeight: 1 };

// A heading over a list or a block, ruled the width of the page as on a scoresheet.
function BS_Sec({ title, right, style }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, paddingBottom: 6, borderBottom: '2px solid var(--ink)', ...style }}>
      <span style={{ fontSize: 17, fontWeight: 800, letterSpacing: '-0.01em' }}>{title}</span>
      {right != null && <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink-soft)', ...BS_tnum }}>{right}</span>}
    </div>
  );
}

// Under this a batter plays below his numbers, and a pitcher starts with that much less in the arm.
const BS_TIRED = 70;
const BS_energyColor = e => (e >= BS_TIRED ? 'var(--good)' : e >= 40 ? 'var(--clay)' : 'var(--danger)');
const BS_COND = [['최악', 'var(--danger)', '▼▼'], ['나쁨', 'var(--clay)', '▼'], ['보통', 'var(--ink-soft)', ''], ['좋음', 'var(--good)', '▲'], ['최상', 'var(--coin)', '▲▲']];

// Today's condition in a word, with arrows for how far from ordinary. big: on the player's own page
function BS_Cond({ club, p, big }) {
  const k = BBClub.condition(club, p) + 2, [word, color, mark] = BS_COND[k];
  return (
    <span data-cond={k - 2} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: big ? 22 : 14, fontWeight: big ? 800 : 700, color, whiteSpace: 'nowrap' }}>
      {mark && <span aria-hidden="true" style={{ fontSize: big ? 13 : 9, letterSpacing: '-0.1em' }}>{mark}</span>}{word}
    </span>
  );
}

// What is left from one game to the next: the number, and a bar under it (beside it when big).
function BS_Energy({ p, big }) {
  const e = BBClub.energy(p), color = BS_energyColor(e);
  return (
    <span data-energy={e} role="img" aria-label={'체력 ' + e} style={{ display: 'flex', flexDirection: big ? 'row' : 'column', alignItems: big ? 'center' : 'flex-end', gap: big ? 10 : 4 }}>
      <span style={{ ...BS_digits, fontSize: big ? 30 : 19, minWidth: big ? 44 : 0, color: e < BS_TIRED ? color : 'var(--ink)' }}>{e}</span>
      <span style={{ flex: big ? 1 : 'none', width: big ? 'auto' : 40, height: big ? 8 : 4, background: 'var(--hairline)' }}>
        <span style={{ display: 'block', height: '100%', width: e + '%', background: color }} />
      </span>
    </span>
  );
}

function BS_Button({ children, variant = 'primary', disabled = false, onClick, style, ...rest }) {
  const [bg, color, border] = {
    primary: ['var(--accent)', 'var(--accent-ink)', 'var(--accent)'],
    secondary: ['var(--paper-raise)', 'var(--ink)', 'var(--hairline)'],
    ghost: ['transparent', 'var(--ink-soft)', 'var(--hairline)'],
    danger: ['transparent', 'var(--danger)', 'var(--danger)'],
  }[variant];
  return (
    <button disabled={disabled} onClick={onClick} {...rest} style={{
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '10px 14px', minHeight: 48, width: '100%',
      fontFamily: 'var(--font-body)', fontSize: 16, fontWeight: 700, background: bg, color, border: `1px solid ${border}`, borderRadius: 6,
      cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.45 : 1, boxSizing: 'border-box', touchAction: 'manipulation', ...style,
    }}>
      {children}
    </button>
  );
}

function BS_Page({ width = 560, children }) {
  return (
    <div style={{ minHeight: '100%', boxSizing: 'border-box', padding: '16px 16px 32px', fontFamily: 'var(--font-body)', color: 'var(--ink)' }}>
      <div style={{ margin: '0 auto', width: `min(${width}px, 100%)`, display: 'flex', flexDirection: 'column', gap: 12 }}>{children}</div>
    </div>
  );
}

function BS_Header({ title, onBack, right }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4, minHeight: 44 }}>
      <button data-back aria-label="뒤로" onClick={onBack} style={{
        width: 40, height: 44, marginLeft: -10, flexShrink: 0, border: 0, background: 'transparent', color: 'var(--ink)',
        fontSize: 30, lineHeight: 1, cursor: 'pointer', fontFamily: 'inherit', touchAction: 'manipulation',
      }}>‹</button>
      <h1 style={{ flex: 1, minWidth: 0, margin: 0, fontSize: 22, fontWeight: 800, letterSpacing: '-0.02em' }}>{title}</h1>
      {right}
    </div>
  );
}

function BS_Tabs({ options, value, onChange, name }) {
  return (
    <div role="tablist" style={{ display: 'grid', gridTemplateColumns: `repeat(${options.length}, 1fr)`, borderBottom: '1px solid var(--hairline)' }}>
      {options.map(([v, text, alert]) => (
        <button key={v} role="tab" aria-selected={v === value} data-tab={name + ':' + v} onClick={() => onChange(v)} style={{
          minHeight: 48, padding: '0 2px', marginBottom: -1, background: 'transparent', border: 0, borderBottom: `3px solid ${v === value ? 'var(--accent)' : 'transparent'}`,
          color: v === value ? 'var(--ink)' : 'var(--ink-mute)', fontFamily: 'inherit', fontSize: 16, fontWeight: 800, whiteSpace: 'nowrap', cursor: 'pointer', touchAction: 'manipulation',
        }}>{text}{alert && <span aria-label="확인 필요" style={{ display: 'inline-block', width: 7, height: 7, marginLeft: 5, borderRadius: '50%', background: 'var(--danger)', verticalAlign: 'middle' }} />}</button>
      ))}
    </div>
  );
}

const BS_pill = { display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0, color: 'var(--ink)', fontWeight: 700, fontSize: 15, whiteSpace: 'nowrap', ...BS_tnum };

function BS_Funds({ value }) {
  return (
    <span data-funds={value} style={BS_pill}>
      <span style={{ width: 10, height: 10, background: 'var(--clay)', transform: 'rotate(45deg)', flexShrink: 0 }} />
      자금 {BS_num(value)}
    </span>
  );
}

function useCoins() {
  const [coins, setCoins] = React.useState(Coins.balance());
  React.useEffect(() => Coins.subscribe(setCoins), []);
  return coins;
}

function CoinPill() {
  const coins = useCoins();
  return (
    <span data-coins={coins} style={BS_pill}>
      <span style={{ width: 12, height: 12, borderRadius: '50%', background: 'var(--coin)', flexShrink: 0 }} />
      코인 {BS_num(coins)}
    </span>
  );
}

// Coins.lastError() belongs to the operation whose promise just resolved, so read it in the first then
const coinStatus = p => p.then(value => ({ value, ok: !Coins.lastError() }));

function BS_Badge({ team, size = 40 }) {
  const icon = typeof BS_ICONS !== 'undefined' && BS_ICONS[team.icon];
  return (
    <span aria-hidden="true" style={{
      width: size, height: size, flexShrink: 0, borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      background: team.color, color: team.color2 || '#fff', boxShadow: `inset 0 0 0 2px ${team.color2 || '#fff'}`, border: `2px solid ${team.color}`,
      fontSize: Math.round(size * 0.34), fontWeight: 800, letterSpacing: '-0.04em', boxSizing: 'border-box', overflow: 'hidden', whiteSpace: 'nowrap',
    }}>{icon ? <svg viewBox="0 0 64 64" width={Math.round(size * 0.74)} height={Math.round(size * 0.74)} dangerouslySetInnerHTML={{ __html: icon[1] }} /> : team.short}</span>
  );
}

// Logo choice: letters, or one of the icons.
function BS_IconPicker({ team, value, onChange }) {
  const cell = on => ({ minHeight: 56, borderRadius: 6, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--paper)', border: `2px solid ${on ? 'var(--accent)' : 'var(--hairline)'}`, padding: 4, touchAction: 'manipulation' });
  return (
    <div role="radiogroup" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(56px, 1fr))', gap: 6 }}>
      {[['', ['글자']], ...Object.entries(BS_ICONS)].map(([k, v]) => (
        <button key={k} role="radio" aria-checked={k === (value || '')} aria-label={v[0]} title={v[0]} data-option={'icon:' + k} onClick={() => onChange(k)} style={cell(k === (value || ''))}>
          <BS_Badge team={{ ...team, icon: k }} size={42} />
        </button>
      ))}
    </div>
  );
}

function BS_Segment({ options, value, onChange, name }) {
  return (
    <div role="radiogroup" style={{ display: 'grid', gridTemplateColumns: `repeat(${options.length}, 1fr)`, gap: 6 }}>
      {options.map(([v, text]) => (
        <button key={v} role="radio" aria-checked={v === value} data-option={name + ':' + v} onClick={() => onChange(v)} style={{
          minHeight: 44, borderRadius: 6, fontFamily: 'inherit', fontSize: 15, fontWeight: 700, cursor: 'pointer', touchAction: 'manipulation',
          border: `1px solid ${v === value ? 'var(--accent)' : 'var(--hairline)'}`,
          background: v === value ? 'var(--accent)' : 'var(--paper)', color: v === value ? 'var(--accent-ink)' : 'var(--ink-soft)',
        }}>{text}</button>
      ))}
    </div>
  );
}

function BS_Toggle({ label, hint, on, onChange, name }) {
  return (
    <button role="switch" aria-checked={on} data-toggle={name} onClick={() => onChange(!on)} style={{
      display: 'flex', alignItems: 'center', gap: 12, width: '100%', minHeight: 48, padding: '8px 12px', textAlign: 'left', cursor: 'pointer',
      borderRadius: 6, border: '1px solid var(--hairline)', background: 'var(--paper)', color: 'var(--ink)', fontFamily: 'inherit', touchAction: 'manipulation',
    }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 15, fontWeight: 700 }}>{label}</span>
        {hint && <span style={{ display: 'block', fontSize: 13, color: 'var(--ink-mute)', marginTop: 2 }}>{hint}</span>}
      </span>
      <span style={{ width: 44, height: 26, borderRadius: 13, flexShrink: 0, position: 'relative', background: on ? 'var(--accent)' : 'var(--hairline)' }}>
        <span style={{ position: 'absolute', top: 3, left: on ? 21 : 3, width: 20, height: 20, borderRadius: '50%', background: on ? 'var(--accent-ink)' : 'var(--ink-soft)' }} />
      </span>
    </button>
  );
}

function BS_Swatches({ colors, value, onChange, name }) {
  return (
    <div role="radiogroup" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
      {colors.map(c => (
        <button key={c} role="radio" aria-checked={c === value} aria-label={'색 ' + c} data-color={name + ':' + c} onClick={() => onChange(c)} style={{
          height: 44, borderRadius: 6, background: c, cursor: 'pointer', padding: 0, touchAction: 'manipulation',
          border: '3px solid var(--paper-warm)', boxShadow: `0 0 0 2px ${c === value ? 'var(--ink)' : 'var(--hairline)'}`,
        }} />
      ))}
    </div>
  );
}

// One line of the roster table. lead: batting order or the place in the rotation; pos: said in place of the position;
// note: added after the hand; resting: not due to play, so being tired is no warning
const BS_ROW = '26px 34px minmax(0, 1fr) 54px 42px 34px';
function BS_RowHead({ lead }) {
  const h = { fontSize: 12, fontWeight: 700, color: 'var(--ink-mute)', textAlign: 'right', whiteSpace: 'nowrap' };
  return (
    <div aria-hidden="true" style={{ display: 'grid', gridTemplateColumns: BS_ROW, gap: 8, padding: '8px 4px 6px' }}>
      <span style={{ ...h, textAlign: 'center' }}>{lead}</span><span style={{ ...h, textAlign: 'left' }}>위치</span><span style={{ ...h, textAlign: 'left' }}>선수</span>
      <span style={h}>컨디션</span><span style={h}>체력</span><span style={h}>종합</span>
    </div>
  );
}
function BS_PlayerRow({ club, p, lead, pos, note, resting, onClick }) {
  const Tag = onClick ? 'button' : 'div', tired = !resting && BBClub.energy(p) < BS_TIRED;
  return (
    <Tag data-player={p.id} data-tired={tired || undefined} onClick={onClick} style={{
      display: 'grid', gridTemplateColumns: BS_ROW, alignItems: 'center', gap: 8, width: '100%', padding: '8px 4px', minHeight: 58,
      background: 'transparent', border: 0, borderTop: '1px solid var(--hairline)', boxShadow: tired ? 'inset 3px 0 0 var(--danger)' : 'none', color: 'var(--ink)', fontFamily: 'inherit', textAlign: 'left',
      cursor: onClick ? 'pointer' : 'default', boxSizing: 'border-box', touchAction: 'manipulation',
    }}>
      <span style={{ ...BS_digits, fontSize: 20, color: 'var(--ink-soft)', textAlign: 'center' }}>{lead}</span>
      <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink-soft)', whiteSpace: 'nowrap' }}>{pos || BS_POS_SHORT[p.pos]}</span>
      <span style={{ minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 17, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
        <span style={{ display: 'block', fontSize: 13, color: 'var(--ink-mute)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', ...BS_tnum }}>
          {p.number}번 · {BS_HAND[p.throws]}투{BS_HAND[p.bats]}타{note && <strong style={{ color: 'var(--accent)' }}> · {note}</strong>}
        </span>
      </span>
      <span style={{ textAlign: 'right' }}><BS_Cond club={club} p={p} /></span>
      <BS_Energy p={p} />
      <span data-overall style={{ ...BS_digits, fontSize: 24, textAlign: 'right' }}>{BS_overall(p)}</span>
    </Tag>
  );
}

function BS_RosterList({ club, onPick }) {
  const R = BBClub.ROTATION;
  // [list name, heading, players, column heading, lead, position, note]
  const groups = [
    ['lineup', '타순', club.lineup, '타순', i => i + 1],
    ['bench', '후보', club.bench, '', () => ''],
    ['rotation', '선발 로테이션', club.pitchers.slice(0, R), '순서', i => i + 1, '선발', i => (i ? '' : '다음 선발')],
    ['bullpen', '불펜', club.pitchers.slice(R), '', () => '', '불펜'],
  ];
  return groups.map(([id, title, list, col, lead, pos, note]) => (
    <div key={id} data-list={id}>
      <BS_Sec title={title} right={list.length + '명'} />
      <BS_RowHead lead={col} />
      {list.map((p, i) => <BS_PlayerRow key={p.id} club={club} p={p} lead={lead(i)} pos={pos} note={note && note(i)} resting={id === 'rotation' && i > 0} onClick={onPick && (() => onPick(p.id))} />)}
    </div>
  ));
}

const BS_GOAL = {
  wins: t => `${t}승 올리기`, diff: t => `득실차 +${t} 이상`, top2: () => `${BBClub.PROMOTE_RANK}위 이내로 마치기`, streak: t => `${t}연승`, shutout: () => '무실점 승리',
  big: () => '한 경기 8득점 이상', hr: t => `팀 홈런 ${t}개`, sb: t => `팀 도루 ${t}개`, so: t => `팀 탈삼진 ${t}개`,
};
const BS_goalText = g => BS_GOAL[g.code](g.target);

// The season's three goals. A goal that was paid stays met even if its number drops again later.
function BS_Goals({ club }) {
  const rank = BS_rank(club).rank;
  return (
    <div data-goals style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <BS_Sec title="시즌 목표" right="이루면 경기 뒤 자금 지급" />
      {BBClub.goals(club).map(g => {
        const met = g.done || g.paid;
        return (
          <div key={g.code} data-goal={g.code} data-met={met || undefined}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, fontSize: 16, fontWeight: 700, ...BS_tnum }}>
              <span style={{ minWidth: 0 }}>{BS_goalText(g)}</span>
              <span style={{ flexShrink: 0, fontSize: 14, color: met ? 'var(--good)' : 'var(--ink-soft)' }}>
                {met ? '달성' : g.code === 'top2' ? `지금 ${rank}위` : `${g.value} / ${g.target}`} · +{BS_num(g.prize)}
              </span>
            </div>
            <div style={{ height: 4, marginTop: 6, background: 'var(--hairline)' }}>
              <div style={{ height: '100%', width: (met ? 1 : Math.min(1, Math.max(0, g.value / g.target))) * 100 + '%', background: met ? 'var(--good)' : 'var(--accent)' }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function StoreNotes({ store, offline }) {
  const danger = { ...BS_note, color: 'var(--danger)' };
  return (
    <>
      {offline && <p style={BS_note}>서버에 연결할 수 없어 구단은 이 기기에만 저장됩니다.</p>}
      {store.loadFailed && <p data-note="load-failed" style={danger}>구단을 불러오지 못해 지금 하는 내용은 저장되지 않습니다.</p>}
      {store.saveFailed && <p data-note="save-failed" style={danger}>구단을 저장하지 못했습니다.</p>}
    </>
  );
}

function BS_NicknameSetup({ user, onNickname, onLogout }) {
  const [name, setName] = React.useState('');
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) return setError('닉네임을 입력해 주세요.');
    setBusy(true);
    let saved = false;
    try {
      if (!(await window.checkNicknameAvailable(trimmed, user.uid))) return setError('이미 쓰는 닉네임입니다.');
      saved = await window.saveGameNickname(user.uid, trimmed);
      if (!saved) setError('닉네임을 저장하지 못했습니다.');
    } finally {
      setBusy(false);
    }
    if (saved) onNickname(trimmed);
  };

  return (
    <BS_Page width={400}>
      <BS_Title />
      <p style={{ ...BS_note, textAlign: 'center' }}>게임에서 쓸 닉네임을 정해 주세요.</p>
      <input autoFocus value={name} maxLength={12} placeholder="닉네임 (12자까지)"
        onChange={e => { setName(e.target.value); setError(''); }}
        onKeyDown={e => { if (e.key === 'Enter') submit(); }} style={{ ...BS_input, textAlign: 'center' }} />
      {error && <p style={{ ...BS_note, color: 'var(--danger)', textAlign: 'center' }}>{error}</p>}
      <BS_Button onClick={submit} disabled={busy}>{busy ? '확인 중' : '저장'}</BS_Button>
      <BS_Button variant="ghost" onClick={onLogout}>로그아웃</BS_Button>
    </BS_Page>
  );
}

// account: { user, offline, store, onLogin, onLogout, onGuest }
function BS_Account({ user, offline, store, onLogin, onLogout, onGuest }) {
  const [askName, setAskName] = React.useState(false);
  const [guestName, setGuestName] = React.useState('');
  const startGuest = async () => {
    await onGuest(guestName);
    setAskName(false);
  };
  return (
    <div data-account style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {user ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 15, fontWeight: 600 }}>
            {user.name}{user.guest && <span style={{ fontSize: 13, fontWeight: 400, color: 'var(--ink-mute)', marginLeft: 6 }}>게스트</span>}
          </span>
          <BS_Button variant="ghost" onClick={onLogout} style={{ width: 'auto' }}>{user.guest ? '나가기' : '로그아웃'}</BS_Button>
        </div>
      ) : askName ? (
        <>
          <input autoFocus value={guestName} maxLength={12} placeholder="게스트 닉네임 (비우면 자동)"
            onChange={e => setGuestName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') startGuest(); }} style={{ ...BS_input, textAlign: 'center' }} />
          <BS_Button variant="secondary" onClick={startGuest}>이 닉네임으로 시작</BS_Button>
          <BS_Button variant="ghost" onClick={onLogin}>로그인(구글)</BS_Button>
        </>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <BS_Button variant="ghost" onClick={onLogin} disabled={offline}>로그인(구글)</BS_Button>
          <BS_Button variant="ghost" onClick={() => setAskName(true)} disabled={offline}>게스트로 시작</BS_Button>
        </div>
      )}
      <StoreNotes store={store} offline={offline} />
      {!offline && (!store.persistent || !Coins.persistent()) && !store.loading && !store.loadFailed && (
        <p data-note="login" style={{ ...BS_note, textAlign: 'center' }}>로그인하면 구단과 코인이 계정에 저장됩니다. 로그인하지 않으면 구단은 이 기기에만 남습니다.</p>
      )}
    </div>
  );
}

function BS_Title() {
  return (
    <div style={{ textAlign: 'center', padding: '12px 0 4px' }}>
      <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 32, fontWeight: 800, letterSpacing: '-0.03em', margin: 0 }}>
        풀카운트 <span style={{ color: 'var(--accent)' }}>야구</span>
      </h1>
      <p style={{ ...BS_note, marginTop: 6 }}>내 구단을 만들고, 직접 뛰고, 선수를 키우는 야구</p>
    </div>
  );
}

function BS_Loading() {
  return (
    <BS_Page width={400}>
      <BS_Title />
      <p data-loading style={{ ...BS_note, textAlign: 'center' }}>구단을 불러오는 중</p>
    </BS_Page>
  );
}

// Two steps: name and colour, then the generated roster. onCancel is there only when a club already exists.
function BS_Create({ account, onCreate, onCancel }) {
  const [name, setName] = React.useState('');
  const [color, setColor] = React.useState(BS_COLORS[0]);
  const [icon, setIcon] = React.useState('');
  const [seed, setSeed] = React.useState(null);
  const [error, setError] = React.useState('');
  const roll = () => setSeed(Math.floor(Math.random() * 4294967296));
  const preview = React.useMemo(() => (seed === null ? null : BBClub.newClub(seed, { name, color, icon })), [seed]);

  const next = () => {
    const n = Array.from(name.trim()).length;
    if (n < 1 || n > 10) return setError('구단 이름은 1~10자로 적어 주세요.');
    roll();
  };

  if (preview) {
    return (
      <BS_Page>
        <BS_Header title="선수단 확인" onBack={() => setSeed(null)} />
        <div style={{ ...BS_card, padding: 14, display: 'flex', alignItems: 'center', gap: 12 }}>
          <BS_Badge team={preview} size={48} />
          <div style={{ minWidth: 0 }}>
            <div data-club-name style={{ fontSize: 20, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{preview.name}</div>
            <div style={BS_note}>타자 {9 + BBClub.BENCH}명, 투수 {BBClub.PITCHERS}명 · 전력 {BS_teamOverall(preview)} · 시작 자금 {BS_num(preview.funds)}</div>
          </div>
        </div>
        <p style={BS_note}>이름, 등번호, 타석은 나중에 선수단에서 고칠 수 있어요.</p>
        <BS_RosterList club={preview} />
        <BS_Button data-action="create" onClick={() => onCreate(preview)}>이 선수단으로 시작</BS_Button>
        <BS_Button data-action="reroll" variant="secondary" onClick={roll}>선수 다시 뽑기</BS_Button>
      </BS_Page>
    );
  }

  return (
    <BS_Page width={440}>
      <BS_Title />
      <div style={{ ...BS_card, padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <label style={BS_label} htmlFor="bs-club-name">구단 이름</label>
        <input id="bs-club-name" data-input="club-name" value={name} maxLength={10} placeholder="1~10자" autoComplete="off"
          onChange={e => { setName(e.target.value); setError(''); }} onKeyDown={e => { if (e.key === 'Enter') next(); }} style={BS_input} />
        <span style={BS_label}>유니폼 색</span>
        <BS_Swatches colors={BS_COLORS} value={color} onChange={setColor} name="main" />
        <span style={BS_label}>구단 로고</span>
        <BS_IconPicker team={{ color, color2: '#ffffff', short: (name || '구단').slice(0, 2) }} value={icon} onChange={setIcon} />
        {error && <p data-error style={{ ...BS_note, color: 'var(--danger)' }}>{error}</p>}
        <BS_Button data-action="next" onClick={next}>선수단 뽑기</BS_Button>
        {onCancel && <BS_Button variant="ghost" onClick={onCancel}>취소</BS_Button>}
      </div>
      {onCancel
        ? <p style={{ ...BS_note, textAlign: 'center' }}>새 구단으로 시작하면 지금 구단의 선수와 기록은 사라집니다.</p>
        : <BS_Account {...account} />}
    </BS_Page>
  );
}

const BS_MODES = [
  ['direct', '직접 플레이', '타격, 투구, 수비, 주루를 모두 직접'],
  ['intervene', '개입', '승부처만 직접, 나머지는 자동 진행'],
  ['sim', '시뮬레이션', '결과만 바로 확인'],
];
const BS_INNINGS = [[3, '3이닝'], [6, '6이닝'], [9, '9이닝']];

function BS_StartSheet({ club, onStart, onClose }) {
  const [mode, setMode] = React.useState('direct');
  const [innings, setInnings] = React.useState(club.settings.innings);
  const [assist, setAssist] = React.useState(club.settings.assist);
  return (
    <div data-sheet="start" onClick={e => { if (e.target === e.currentTarget) onClose(); }} style={{
      position: 'fixed', inset: 0, zIndex: 20, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
      background: 'color-mix(in srgb, var(--paper-dark) 75%, transparent)', overflowY: 'auto',
    }}>
      <div role="dialog" aria-label="경기 방식" style={{ ...BS_card, width: 'min(440px, 100%)', maxHeight: '100%', overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>어떻게 치를까요?</h2>
        <div role="radiogroup" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {BS_MODES.map(([id, title, text]) => (
            <button key={id} role="radio" aria-checked={mode === id} data-mode={id} onClick={() => setMode(id)} style={{
              display: 'flex', alignItems: 'center', gap: 12, minHeight: 56, padding: '8px 12px', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit',
              borderRadius: 6, color: 'var(--ink)', background: mode === id ? 'color-mix(in srgb, var(--accent) 14%, var(--paper))' : 'var(--paper)',
              border: `1px solid ${mode === id ? 'var(--accent)' : 'var(--hairline)'}`, touchAction: 'manipulation',
            }}>
              <span style={{ width: 18, height: 18, borderRadius: '50%', flexShrink: 0, boxSizing: 'border-box', border: `2px solid ${mode === id ? 'var(--accent)' : 'var(--ink-mute)'}`, background: mode === id ? 'var(--accent)' : 'transparent', boxShadow: 'inset 0 0 0 3px var(--paper)' }} />
              <span>
                <span style={{ display: 'block', fontSize: 16, fontWeight: 700 }}>{title}</span>
                <span style={{ display: 'block', fontSize: 13, color: 'var(--ink-mute)', marginTop: 2 }}>{text}</span>
              </span>
            </button>
          ))}
        </div>
        <span style={BS_label}>이닝</span>
        <BS_Segment options={BS_INNINGS} value={innings} onChange={setInnings} name="innings" />
        <span style={BS_label}>보조</span>
        <BS_Toggle name="field" label="수비 보조" hint="야수가 알아서 공을 쫓아요" on={assist.field} onChange={v => setAssist(a => ({ ...a, field: v }))} />
        <BS_Toggle name="run" label="주루 보조" hint="주자가 알아서 뛰어요" on={assist.run} onChange={v => setAssist(a => ({ ...a, run: v }))} />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 8, marginTop: 4 }}>
          <BS_Button variant="ghost" onClick={onClose}>취소</BS_Button>
          <BS_Button data-action="play" onClick={() => onStart(mode, innings, assist)}>경기 시작</BS_Button>
        </div>
      </div>
    </div>
  );
}

// A still from the 3D ground; nothing is shown where WebGL is not available.
function BS_Shot({ kind, team, number, pitcher, left, who, w, h, style }) {
  const src = React.useMemo(() => { try { return window.BD3 ? BD3.shot(kind, { team: { color: team.color, color2: team.color2 }, number, pitcher, left, who }, w, h) : null; } catch (e) { return null; } }, [kind, team.color, team.color2, number, pitcher, left, who && who.height, who && who.build, who && who.batForm, who && who.pitchForm, who && who.name, w, h]);
  return src ? <img data-shot={kind} src={src} alt="" width={w} height={h} style={{ display: 'block', width: '100%', height: 'auto', objectFit: 'cover', ...style }} /> : null;
}

function BS_Versus({ away, home, score }) {
  const side = (t, where) => (
    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, textAlign: 'center' }}>
      <BS_Badge team={t} size={52} />
      <span style={{ fontSize: 15, fontWeight: 700, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.name}</span>
      <span style={{ fontSize: 12, color: 'var(--ink-mute)' }}>{where}{score ? '' : ' · 전력 ' + BS_teamOverall(t)}</span>
    </div>
  );
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      {side(away, '원정')}
      {score
        ? <span data-score style={{ fontSize: 36, fontWeight: 800, whiteSpace: 'nowrap', ...BS_tnum }}>{score.away} : {score.home}</span>
        : <span style={{ fontSize: 15, fontWeight: 800, color: 'var(--ink-mute)' }}>VS</span>}
      {side(home, '홈')}
    </div>
  );
}

// The first screen: which way to play. club may be null (none made yet).
const BS_RIVAL = { color: '#c0392b', color2: '#fff' };
function BS_Main({ club, account, go, onCreate }) {
  const team = club || { color: BS_COLORS[0], color2: '#fff' };
  const bat = club ? club.lineup[3] : { number: 7 }, pit = club ? club.pitchers[0] : { number: 1 };
  const next = club && BBClub.nextGame(club);
  const shot = { height: '100%' };
  const modes = [
    ['club', '구단 육성', 'PvE', `선수단 ${BBClub.BENCH + BBClub.PITCHERS + 9}명을 운영해 ${BS_league(0)}에서 ${BS_league(BBClub.LEAGUES.length - 1)}까지 올라갑니다.`,
      !club ? '아직 구단이 없어요' : `${club.name} · ${BS_league(club.season.lg)} ${BS_rank(club).rank}위 · ${next ? `다음 경기 ${next.day}/${BBClub.GAME_DAYS}일차` : '시즌 종료'}`,
      club ? '이어하기' : '구단 만들기', () => (club ? go('home') : onCreate()),
      <BS_Shot kind="park" team={team} w={520} h={220} style={shot} />],
    ['solo', '선수 육성', 'PvE', '선수 한 명을 만들어 신인부터 키웁니다.', '준비 중인 모드예요', '준비 중', null,
      <BS_Shot kind="player" team={team} number={bat.number} who={bat} w={520} h={220} style={shot} />],
    ['pvp', '친구 대결', 'PvP', '방 코드로 만나는 1:1 실시간 경기 · 1~3이닝', `${club ? '내 구단 또는 ' : ''}이벤트 팀(전력 ${BBClub.EVENT_TIERS.join(' · ')})`, '방 만들기', () => go('pvp'),
      <span style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', height: '100%' }}>
        <BS_Shot kind="player" team={team} number={pit.number} pitcher who={pit} w={240} h={220} style={shot} />
        <BS_Shot kind="player" team={BS_RIVAL} number={27} left w={240} h={220} style={shot} />
      </span>],
  ];
  const head = (title, sub) => (
    <BS_Sec title={title} right={sub} style={{ marginTop: 10 }} />
  );
  // the banners keep their night colours in both themes: the picture behind them is always the lit ground
  const banner = ([id, title, kind, text, state, cta, run, pic]) => (
    <button key={id} data-mode={id} disabled={!run} onClick={run || undefined} style={{
      position: 'relative', display: 'block', width: '100%', minHeight: id === 'club' ? 150 : 130, padding: 0, borderRadius: 6, overflow: 'hidden', textAlign: 'left',
      background: '#090F17', color: '#EEF2F6', border: `1px solid ${id === 'club' ? 'var(--grass)' : 'var(--hairline)'}`, fontFamily: 'inherit', cursor: run ? 'pointer' : 'default', touchAction: 'manipulation',
    }}>
      <span style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: '58%', opacity: run ? 1 : 0.45 }}>{pic}</span>
      <span style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, #090F17 0%, #090F17 42%, rgba(9,15,23,0.6) 60%, rgba(9,15,23,0) 82%)' }} />
      <span style={{ position: 'relative', boxSizing: 'border-box', padding: '14px 16px', width: 'min(60%, 400px)', display: 'flex', flexDirection: 'column', gap: 5 }}>
        <span style={{ fontSize: 26, fontWeight: 800, letterSpacing: '-0.02em' }}>{title}</span>
        <span style={{ fontSize: 15, color: '#DDE4EC', wordBreak: 'keep-all' }}>{text}</span>
        <span data-mode-state style={{ fontSize: 14, fontWeight: 600, color: '#AEBBC9', wordBreak: 'keep-all', ...BS_tnum }}>{state}</span>
        <span style={{
          alignSelf: 'flex-start', marginTop: 8, padding: '10px 18px', borderRadius: 6, fontSize: 16, fontWeight: 800, whiteSpace: 'nowrap', opacity: run ? 1 : 0.6,
          background: id === 'club' ? 'var(--accent)' : '#20303F', color: id === 'club' ? 'var(--accent-ink)' : '#EEF2F6', border: '1px solid ' + (id === 'club' ? 'var(--accent)' : '#2E3F52'),
        }}>{cta}{run ? ' ›' : ''}</span>
      </span>
    </button>
  );
  return (
    <BS_Page width={760}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <h1 style={{ flex: 1, margin: 0, fontSize: 26, fontWeight: 800, letterSpacing: '-0.03em', whiteSpace: 'nowrap' }}>풀카운트 <span style={{ color: 'var(--accent)' }}>야구</span></h1>
        <CoinPill />
      </div>
      {head('싱글 플레이', 'PvE · 컴퓨터 상대')}
      {modes.slice(0, 2).map(banner)}
      {head('멀티 플레이', 'PvP · 친구와 1:1')}
      {banner(modes[2])}
      <div style={{ marginTop: 8 }}><BS_Account {...account} /></div>
    </BS_Page>
  );
}

function BS_Home({ club, go, onStart, onNextSeason }) {
  const [sheet, setSheet] = React.useState(false);
  const coins = useCoins();
  const next = BBClub.nextGame(club);
  const { rank, row } = BS_rank(club);
  const done = BBClub.seasonResult(club);
  const top = BS_topLeague(club), league = BS_league(club.season.lg), up = BS_league(club.season.lg + 1);
  const sp = club.pitchers[0], spTired = BBClub.energy(sp) < BS_TIRED, spDown = BBClub.condition(club, sp) < 0;
  const tired = club.lineup.filter(p => BBClub.energy(p) < BS_TIRED).length;
  const menu = [['roster', '선수단', tired ? `지친 주전 ${tired}명` : '육성, 타순, 교체', tired > 0], ['standings', '순위표', `${league} ${rank}위`], ['schedule', '일정', `${club.season.day} / ${BBClub.GAME_DAYS} 경기`],
    ['records', '기록실', '개인 순위, 역대 시즌'], ['settings', '설정', '구단, 코인 교환']];
  const cells = [['순위', `${rank}위`, { 'data-rank': rank }], ['전적', `${row.wins}승 ${row.losses}패${row.draws ? ` ${row.draws}무` : ''}`], ['자금', BS_num(club.funds), { 'data-funds': club.funds }], ['코인', BS_num(coins), { 'data-coins': coins }]];
  return (
    <BS_Page width={920}>
      <BS_Header title="구단 육성" onBack={() => go('main')} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <BS_Badge team={club} size={52} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 data-club-name style={{ margin: 0, fontSize: 24, fontWeight: 800, letterSpacing: '-0.02em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{club.name}</h2>
          <div data-season style={{ fontSize: 15, color: 'var(--ink-soft)', ...BS_tnum }}>시즌 {club.season.number} · <span data-league={club.season.lg}>{league}</span></div>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', borderTop: '2px solid var(--ink)', borderBottom: '1px solid var(--hairline)' }}>
        {cells.map(([label, value, data], i) => (
          <div key={label} {...data} style={{ padding: '8px 0 10px 10px', borderLeft: i ? '1px solid var(--hairline)' : 0, minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-mute)' }}>{label}</div>
            <div style={{ ...BS_digits, fontSize: 24, marginTop: 5, whiteSpace: 'nowrap', color: i ? 'var(--ink)' : 'var(--accent)' }}>{value}</div>
          </div>
        ))}
      </div>
      <div data-promote style={{ fontSize: 14, color: 'var(--ink-soft)' }}>{top ? '가장 높은 리그입니다' : `${BBClub.PROMOTE_RANK}위 이내로 마치면 ${up} 승격`}</div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: '20px 28px', alignItems: 'start', marginTop: 8 }}>
        <div data-next style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {next ? (
            <>
              <BS_Sec title="다음 경기" right={<span data-day={next.day}>{next.day} / {BBClub.GAME_DAYS}일차 · {next.home ? '홈' : '원정'}</span>} />
              <BS_Versus away={next.home ? next.opponent : club} home={next.home ? club : next.opponent} />
              <button data-starter={sp.id} onClick={() => go('roster')} style={{
                display: 'flex', alignItems: 'center', gap: 12, width: '100%', minHeight: 52, padding: '6px 4px', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left', background: 'transparent', color: 'var(--ink)',
                border: 0, borderTop: '1px solid var(--hairline)', borderBottom: '1px solid var(--hairline)', boxShadow: spTired || spDown ? 'inset 3px 0 0 var(--danger)' : 'none', boxSizing: 'border-box', touchAction: 'manipulation',
              }}>
                <span style={{ ...BS_label, paddingLeft: spTired || spDown ? 8 : 0 }}>선발</span>
                <span style={{ flex: 1, minWidth: 0, fontSize: 17, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sp.name}</span>
                <BS_Cond club={club} p={sp} />
                <BS_Energy p={sp} />
              </button>
              {(spTired || spDown) && <p data-warn="starter" style={{ ...BS_note, color: 'var(--danger)' }}>선발 투수가 {spTired ? '아직 덜 쉬었어요' : '오늘 컨디션이 나빠요'}. 선수단에서 다른 투수를 올리거나 쿠폰을 쓸 수 있어요.</p>}
              <BS_Button data-action="start" onClick={() => setSheet(true)} style={{ minHeight: 56, fontSize: 19, fontWeight: 800 }}>경기 시작</BS_Button>
            </>
          ) : (
            <>
              <BS_Sec title={`시즌 ${club.season.number} 종료`} right={`최종 ${done.rank}위`} />
              <p data-season-end style={{ ...BS_note, color: 'var(--ink-soft)' }}>순위 보너스 {BS_num(done.bonus)}은 이미 자금에 들어갔어요. {done.promoted ? `다음 시즌은 ${up}에서 뜁니다.` : top ? '다음 시즌도 가장 높은 리그에서 뜁니다.' : `${BBClub.PROMOTE_RANK}위 안에 들지 못해 다음 시즌도 ${league}입니다.`}</p>
              <BS_Button data-action="next-season" onClick={onNextSeason} style={{ minHeight: 56, fontSize: 19, fontWeight: 800 }}>다음 시즌 시작</BS_Button>
            </>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div style={{ borderTop: '2px solid var(--ink)' }}>
            {menu.map(([id, title, text, warn]) => (
              <button key={id} data-go={id} onClick={() => go(id)} style={{
                display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 56, padding: '0 4px', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit',
                background: 'transparent', color: 'var(--ink)', border: 0, borderBottom: '1px solid var(--hairline)', touchAction: 'manipulation',
              }}>
                <span style={{ fontSize: 18, fontWeight: 800 }}>{title}</span>
                <span data-warn={warn ? 'tired' : undefined} style={{ flex: 1, minWidth: 0, textAlign: 'right', fontSize: 14, fontWeight: warn ? 700 : 400, color: warn ? 'var(--clay)' : 'var(--ink-soft)', ...BS_tnum }}>{text}</span>
                <span aria-hidden="true" style={{ fontSize: 22, lineHeight: 1, color: 'var(--ink-mute)' }}>›</span>
              </button>
            ))}
          </div>
          <BS_Goals club={club} />
        </div>
      </div>

      <AdSlot place="main" style={{ marginTop: 8 }} />
      {sheet && <BS_StartSheet club={club} onClose={() => setSheet(false)} onStart={onStart} />}
    </BS_Page>
  );
}

// Stands in until the match screen is loaded: same props as BBMatch, finishes the game by simulation.
function BS_MatchPlaceholder({ home, away, innings, seed, control, onFinish, onExit }) {
  return (
    <BS_Page width={400}>
      <div data-match-placeholder style={{ ...BS_card, padding: 20, display: 'flex', flexDirection: 'column', gap: 14, marginTop: 24 }}>
        <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800, textAlign: 'center' }}>경기 화면 준비 중</h1>
        <BS_Versus away={away} home={home} />
        <p style={{ ...BS_note, textAlign: 'center' }}>{innings}이닝 · {BS_MODES.find(m => m[0] === control)[1]}</p>
        <BS_Button data-action="finish" onClick={() => onFinish(BBRules.simulate(home, away, innings, seed))}>시뮬레이션으로 끝내기</BS_Button>
        <BS_Button variant="ghost" onClick={onExit}>나가기</BS_Button>
      </div>
    </BS_Page>
  );
}

Object.assign(window, { CoinPill, useCoins, coinStatus, StoreNotes });
