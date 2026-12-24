// Friend match: pick a team (my club or an event team), set up the event team's players, make or join a room, wait, play.
const BP_KEY = 'baseball-event';
const BP_readSaved = () => { try { const v = JSON.parse(localStorage.getItem(BP_KEY)); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } };
// what goes over the wire: the team as the engine needs it, nothing about funds or the season
const BP_wire = (t, id) => ({ id, name: t.name, short: t.short, color: t.color, color2: t.color2, icon: t.icon || '', lineup: t.lineup, bench: t.bench || [], pitchers: BBClub.staffOrder(t.pitchers, 0) });

function BP_EventTeam({ team, edit, onBack }) {
  const all = BBClub.roster(team);
  const [pid, setPid] = React.useState(all[0].id);
  const p = all.find(x => x.id === pid) || all[0], pit = p.pos === 'P';
  const row = { display: 'grid', gridTemplateColumns: '64px minmax(0, 1fr)', gap: 8, alignItems: 'center' };
  const look = v => edit(t => BBClub.setLook(t, p.id, v));
  return (
    <BS_Page>
      <BS_Header title={team.name + ' 선수 설정'} onBack={onBack} />
      <p style={BS_note}>능력치는 모두 {pit ? p.velo : p.contact}으로 같고, 체형·키·폼·구종·좌우만 바꿀 수 있어요. 이 기기에 저장됩니다.</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(104px, 1fr))', gap: 6 }}>
        {all.map(x => (
          <button key={x.id} data-ev-player={x.id} aria-pressed={x.id === p.id} onClick={() => setPid(x.id)} style={{ minHeight: 48, borderRadius: 10, padding: '4px 6px', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left', border: `2px solid ${x.id === p.id ? 'var(--accent)' : 'var(--hairline)'}`, background: 'var(--paper-warm)', color: 'var(--ink)' }}>
            <span style={{ display: 'block', fontSize: 14, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.number} {x.name}</span>
            <span style={{ display: 'block', fontSize: 12, color: 'var(--ink-mute)' }}>{BS_POS[x.pos]}</span>
          </button>
        ))}
      </div>
      <div style={{ borderRadius: 14, overflow: 'hidden', border: '1px solid var(--hairline)' }}><BS_Shot kind="player" team={team} number={p.number} pitcher={pit} left={(pit ? p.throws : p.bats) === 'L'} who={p} w={560} h={230} style={{ aspectRatio: '560 / 230' }} /></div>
      <div style={{ ...BS_card, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontSize: 18, fontWeight: 800 }}>{p.number} {p.name} <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink-mute)' }}>{BS_POS[p.pos]}</span></div>
        <div style={row}>
          <span style={BS_label}>{pit ? '던지는 손' : '타석'}</span>
          {pit
            ? <BS_Segment name="throws" options={[['R', '우투'], ['L', '좌투']]} value={p.throws} onChange={v => edit(t => BBClub.setThrows(t, p.id, v))} />
            : <BS_Segment name="bats" options={[['R', '우타'], ['L', '좌타']]} value={p.bats} onChange={v => edit(t => BBClub.setBats(t, p.id, v))} />}
        </div>
        <div style={{ ...row, gridTemplateColumns: '64px minmax(0, 1fr) 64px' }}>
          <label style={BS_label} htmlFor="bp-height">키</label>
          <input id="bp-height" data-input="height" type="range" min={BBClub.MIN_HEIGHT} max={BBClub.MAX_HEIGHT} value={p.height} onChange={e => look({ height: +e.target.value })} style={{ width: '100%', minHeight: 44, accentColor: 'var(--accent)' }} />
          <span style={{ fontSize: 15, fontWeight: 700, textAlign: 'right', ...BS_tnum }}>{p.height}cm</span>
        </div>
        <div style={row}>
          <span style={BS_label}>체형</span>
          <BS_Segment name="build" options={[['slim', '날쌘돌이'], ['normal', '근육'], ['big', '거포']]} value={p.build} onChange={v => look({ build: v })} />
        </div>
        <div style={row}>
          <span style={BS_label}>{pit ? '투구폼' : '타격폼'}</span>
          {pit
            ? <BS_Segment name="pitch-form" options={[[0, '오버핸드'], [1, '사이드암'], [2, '언더핸드'], [3, '하이킥']]} value={p.pitchForm} onChange={v => look({ pitchForm: v })} />
            : <BS_Segment name="bat-form" options={[[0, '기본'], [1, '오픈'], [2, '웅크림'], [3, '레그킥']]} value={p.batForm} onChange={v => look({ batForm: v })} />}
        </div>
        {pit && (
          <div style={{ ...row, alignItems: 'start' }}>
            <span style={{ ...BS_label, paddingTop: 12 }}>구종</span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(92px, 1fr))', gap: 6 }}>
              {BBClub.ALL_PITCHES.map(k => {
                const on = p.pitches.includes(k), fixed = k === 'fast';
                return <button key={k} data-option={'pitch:' + k} aria-pressed={on} disabled={fixed} onClick={() => edit(t => BBClub.setPitches(t, p.id, on ? p.pitches.filter(x => x !== k) : [...p.pitches, k]))} style={{ minHeight: 44, borderRadius: 10, fontFamily: 'inherit', fontSize: 15, fontWeight: 700, cursor: fixed ? 'default' : 'pointer', border: `1px solid ${on ? 'var(--accent)' : 'var(--hairline)'}`, background: on ? 'var(--accent)' : 'var(--paper)', color: on ? 'var(--accent-ink)' : 'var(--ink-soft)' }}>{BS_PITCH[k]}</button>;
              })}
            </div>
          </div>
        )}
        {pit && <p style={BS_note}>직구는 빠지지 않고, 하나는 더 있어야 해요.</p>}
      </div>
    </BS_Page>
  );
}

// onPlay({ roomId, host, home, away, innings, seed, userSide, net })
function BS_Pvp({ club, user, onBack, onPlay }) {
  const [saved, setSaved] = React.useState(BP_readSaved);
  const [choice, setChoice] = React.useState(club ? 'me' : BBClub.EVENT_TIERS[0]);
  const [editing, setEditing] = React.useState(false);
  const [innings, setInnings] = React.useState(1);
  const [code, setCode] = React.useState('');
  const [roomId, setRoomId] = React.useState(null);
  const [room, setRoom] = React.useState(null);
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const started = React.useRef(false);
  const team = React.useMemo(() => (choice === 'me' ? club : BBClub.eventTeam(choice, saved[choice])), [choice, saved, club]);
  const edit = fn => {
    const t = BBClub.eventTeam(choice, saved[choice]);
    if (!fn(t)) return false;
    const next = { ...saved, [choice]: BBClub.eventLook(t) };
    try { localStorage.setItem(BP_KEY, JSON.stringify(next)); } catch (e) { /* kept for this visit only */ }
    setSaved(next);
    return true;
  };
  const me = user && { uid: user.uid, name: user.name };
  const host = !!(room && me && room.meta.host === me.uid);

  React.useEffect(() => {
    if (!roomId) return;
    const stop = BBNet.watch(roomId, r => {
      setRoom(r);
      if (!r) { if (!started.current) { setRoomId(null); setError('방이 닫혔습니다.'); } return; }
      const ps = Object.entries(r.players || {});
      if (r.meta.status === 'play' && ps.length === 2 && !started.current && me && r.players[me.uid]) {
        const same = JSON.parse(ps[0][1].team).name === JSON.parse(ps[1][1].team).name;
        started.current = true;
        // the same club on both sides: say which is which
        const by = side => { const [, p] = ps.find(([, x]) => x.side === side), tm = JSON.parse(p.team), tag = side === 'home' ? '홈' : '원정'; return same ? { ...tm, name: tm.name + ' ' + tag, short: tag } : tm; };
        onPlay({ roomId, host: r.meta.host === me.uid, home: by('home'), away: by('away'), innings: r.meta.innings, seed: r.meta.seed, userSide: r.players[me.uid].side, net: BBNet.line(roomId), name: me.name });
      }
    });
    return stop;
  }, [roomId]);

  const run = async fn => {
    setError(''); setBusy(true);
    try { setRoomId(await fn()); } catch (e) { setError(e.said ? e.message : '문제가 생겼습니다.'); }
    setBusy(false);
  };
  const leave = () => { BBNet.leave(roomId, me.uid, host); setRoomId(null); setRoom(null); };

  if (editing && choice !== 'me') return <BP_EventTeam team={team} edit={edit} onBack={() => setEditing(false)} />;
  if (!me) {
    return (
      <BS_Page width={440}>
        <BS_Header title="친구 대결" onBack={onBack} />
        <div style={{ ...BS_card, padding: 16 }}><p style={BS_note}>친구 대결은 로그인하거나 게스트로 시작한 뒤에 할 수 있어요. 메인 화면 아래에서 고를 수 있습니다.</p></div>
      </BS_Page>
    );
  }
  if (roomId) {
    const ps = Object.entries((room && room.players) || {});
    return (
      <BS_Page width={440}>
        <BS_Header title="대기실" onBack={leave} />
        <div style={{ ...BS_card, padding: 16, display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}>
          <span style={BS_label}>방 코드</span>
          <div data-room-code style={{ fontSize: 40, fontWeight: 800, letterSpacing: '0.12em', ...BS_tnum }}>{roomId}</div>
          <p style={{ ...BS_note, textAlign: 'center' }}>친구에게 이 코드를 알려 주세요. {room ? room.meta.innings : innings}이닝 경기입니다.</p>
        </div>
        <div style={{ ...BS_card, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {['home', 'away'].map(side => {
            const hit = ps.find(([, p]) => p.side === side), t = hit && JSON.parse(hit[1].team);
            return (
              <div key={side} data-seat={side} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 48 }}>
                {t ? <BS_Badge team={t} size={40} /> : <span style={{ width: 40, height: 40, borderRadius: '50%', border: '2px dashed var(--hairline)', flexShrink: 0 }} />}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 16, fontWeight: 800 }}>{hit ? hit[1].name : '기다리는 중'}{hit && hit[1].online === false ? ' (끊김)' : ''}</div>
                  <div style={{ fontSize: 13, color: 'var(--ink-mute)' }}>{side === 'home' ? '홈 · 말 공격' : '원정 · 초 공격'}{t ? ` · ${t.name} · 전력 ${BS_teamOverall(t)}` : ''}</div>
                </div>
              </div>
            );
          })}
        </div>
        {host
          ? <BS_Button data-action="pvp-start" disabled={ps.length < 2} onClick={() => BBNet.start(roomId).catch(e => setError(e.message))} style={{ minHeight: 54, fontSize: 18 }}>{ps.length < 2 ? '친구를 기다리는 중' : '경기 시작'}</BS_Button>
          : <p style={{ ...BS_note, textAlign: 'center' }}>방장이 시작하기를 기다리는 중</p>}
        <div style={{ ...BS_card, padding: 14 }}><BM_Chat roomId={roomId} name={me.name} style={{ alignItems: 'stretch' }} /></div>
        {error && <p data-error style={{ ...BS_note, color: 'var(--danger)' }}>{error}</p>}
      </BS_Page>
    );
  }
  const options = [...(club ? [['me', club]] : []), ...BBClub.EVENT_TIERS.map(t => [t, BBClub.eventTeam(t, saved[t])])];
  return (
    <BS_Page width={560}>
      <BS_Header title="친구 대결" onBack={onBack} />
      <span style={BS_label}>어느 팀으로 할까요</span>
      <div role="radiogroup" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))', gap: 8 }}>
        {options.map(([k, t]) => (
          <button key={k} role="radio" aria-checked={k === choice} data-option={'team:' + k} onClick={() => setChoice(k)} style={{ ...BS_card, padding: 12, display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontFamily: 'inherit', color: 'var(--ink)', textAlign: 'left', borderWidth: 2, borderColor: k === choice ? 'var(--accent)' : 'var(--hairline)' }}>
            <BS_Badge team={t} size={44} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 16, fontWeight: 800 }}>{k === 'me' ? '내 구단' : t.name}</span>
              <span style={{ display: 'block', fontSize: 13, color: 'var(--ink-mute)' }}>{k === 'me' ? t.name + ' · ' : ''}전력 {BS_teamOverall(t)}</span>
            </span>
          </button>
        ))}
      </div>
      {choice !== 'me' && <BS_Button variant="secondary" data-action="edit-event" onClick={() => setEditing(true)}>이 팀 선수 설정 (체형·키·폼·구종·좌우)</BS_Button>}
      <div style={{ ...BS_card, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <span style={BS_label}>방 만들기</span>
        <BS_Segment name="innings" options={[[1, '1이닝'], [2, '2이닝'], [3, '3이닝']]} value={innings} onChange={setInnings} />
        <BS_Button data-action="pvp-create" disabled={busy} onClick={() => run(() => BBNet.create(me, BP_wire(team, 'home'), innings))}>방 만들기</BS_Button>
      </div>
      <div style={{ ...BS_card, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <label style={BS_label} htmlFor="bp-code">코드로 들어가기</label>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 96px', gap: 8 }}>
          <input id="bp-code" data-input="room-code" value={code} maxLength={6} autoComplete="off" autoCapitalize="characters" placeholder="6자 코드" onChange={e => setCode(e.target.value.toUpperCase())} style={{ ...BS_input, letterSpacing: '0.1em', fontWeight: 700 }} />
          <BS_Button variant="secondary" data-action="pvp-join" disabled={busy || code.length !== 6} onClick={() => run(() => BBNet.join(code, me, BP_wire(team, 'away')))}>들어가기</BS_Button>
        </div>
      </div>
      {error && <p data-error style={{ ...BS_note, color: 'var(--danger)' }}>{error}</p>}
      <p style={BS_note}>투구와 타격만 직접 하고, 수비와 주루는 자동입니다. 경기 보상과 리그 기록은 없습니다.</p>
    </BS_Page>
  );
}
