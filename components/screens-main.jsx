function PrimaryButton({ children, variant = 'primary', disabled = false, onClick }) {
  const styles = {
    primary: { bg: 'var(--accent)', color: 'var(--accent-ink)', border: 'var(--accent)' },
    secondary: { bg: 'var(--paper-warm)', color: 'var(--ink)', border: 'var(--hairline)' },
    ghost: { bg: 'transparent', color: 'var(--ink-soft)', border: 'var(--hairline)' },
  };
  const s = styles[variant] || styles.primary;
  return (
    <button disabled={disabled} onClick={onClick} style={{
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      padding: '12px 14px', fontFamily: 'var(--font-body)', fontSize: 16, fontWeight: 600,
      background: s.bg, color: s.color, border: `1px solid ${s.border}`,
      borderRadius: 12, cursor: disabled ? 'not-allowed' : 'pointer',
      opacity: disabled ? 0.5 : 1, minHeight: 48, width: '100%', boxSizing: 'border-box', touchAction: 'manipulation',
    }}>
      {children}
    </button>
  );
}

function ScreenPage({ width = 360, children }) {
  return (
    <div style={{
      minHeight: '100%', display: 'flex', flexDirection: 'column', padding: 16, boxSizing: 'border-box',
      background: 'var(--paper)', fontFamily: 'var(--font-body)',
    }}>
      <div style={{ margin: 'auto', width: `min(${width}px, 100%)`, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {children}
      </div>
    </div>
  );
}

const MS_input = {
  padding: 12, minHeight: 48, borderRadius: 12, border: '1px solid var(--hairline)', fontSize: 16,
  fontFamily: 'inherit', textAlign: 'center', background: 'var(--paper-warm)', color: 'var(--ink)', boxSizing: 'border-box', width: '100%',
};
const MS_note = { fontSize: 14, color: 'var(--ink-mute)', textAlign: 'center', margin: 0 };
const MS_card = { background: 'var(--paper-warm)', border: '1px solid var(--hairline)', borderRadius: 16 };
const MS_num = v => (Number.isFinite(v) ? v.toLocaleString('ko-KR') : '-');

function useCoins() {
  const [coins, setCoins] = React.useState(Coins.balance());
  React.useEffect(() => Coins.subscribe(setCoins), []);
  return coins;
}

function CoinPill() {
  const coins = useCoins();
  return (
    <span data-coins style={{
      display: 'inline-flex', alignItems: 'center', gap: 5, flexShrink: 0, padding: '3px 8px', borderRadius: 999,
      border: '1px solid var(--hairline)', background: 'var(--paper-warm)', color: 'var(--ink)',
      fontFamily: 'var(--font-body)', fontWeight: 700, fontSize: 14, lineHeight: '20px', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap',
    }}>
      <span style={{ width: 12, height: 12, borderRadius: '50%', background: 'var(--coin)', flexShrink: 0 }} />
      코인 {coins}
    </span>
  );
}

// Coins.lastError() belongs to the operation whose promise just resolved, so read it in the first then
const coinStatus = p => p.then(value => ({ value, ok: !Coins.lastError() }));
const CN_grants = {};
// Each label is granted at most once per key (one key per finished round), whatever re-renders or remounts happen.
function grantCoins(key, label, run) {
  const g = CN_grants[key] || (CN_grants[key] = { lines: [], error: false, seen: {}, chain: Promise.resolve() });
  if (label && !g.seen[label]) {
    g.seen[label] = true;
    g.chain = g.chain.then(async () => {
      const { value, ok } = await run();
      if (!ok) g.error = true;
      else if (value > 0) g.lines.push([label, value]);
    });
  }
  return g.chain.then(() => ({ lines: [...g.lines], error: g.error }));
}
const earnCoins = (amount, reason) => () => coinStatus(Coins.earn(amount, reason)).then(r => ({ ok: r.ok, value: amount }));
const claimDailyCoins = () => coinStatus(Coins.claimDaily());

function MS_Title() {
  return (
    <div style={{ textAlign: 'center' }}>
      <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 32, fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--ink)', margin: 0 }}>마법 운동회</h1>
      <p style={{ ...MS_note, marginTop: 6 }}>골프, 승부차기, 농구, 야구 한 판씩</p>
    </div>
  );
}

// A small pixel scene drawn at the largest integer scale that fits the box width; animated at a few frames a second.
function PixelArt({ w, h, draw, label, maxScale = 4 }) {
  const boxRef = React.useRef(null), ref = React.useRef(null);
  const drawRef = React.useRef(draw);
  drawRef.current = draw;
  React.useEffect(() => {
    const canvas = ref.current, box = boxRef.current, art = PW_canvas(w, h), actx = art.getContext('2d'), ctx = canvas.getContext('2d');
    const S = PW_sprites(), calm = SH_reducedMotion();
    let raf, lastFrame = -1, k = 0;
    const fit = () => {
      const dpr = window.devicePixelRatio || 1;
      k = Math.max(1, Math.min(Math.floor(maxScale * dpr), Math.floor((box.clientWidth * dpr) / w)));
      canvas.width = w * k;
      canvas.height = h * k;
      canvas.style.width = (w * k) / dpr + 'px';
      canvas.style.height = (h * k) / dpr + 'px';
      lastFrame = -1;
    };
    const paint = t => {
      drawRef.current(actx, S, t, w, h);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(art, 0, 0, w * k, h * k);
    };
    const tick = now => {
      raf = requestAnimationFrame(tick);
      const f = Math.floor(now / 125);
      if (f === lastFrame || document.hidden) return;
      lastFrame = f;
      paint(calm ? 0.6 : now / 1000);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [w, h, maxScale]);
  return (
    <div ref={boxRef} style={{ width: '100%', display: 'flex', justifyContent: 'center' }}>
      <canvas ref={ref} role="img" aria-label={label} style={{ display: 'block', imageRendering: 'pixelated', borderRadius: 8 }} />
    </div>
  );
}

// The sports ground: school wall at dusk with bunting, a crowd of students cheering on the lawn, the cat and the owl.
function MS_drawBanner(ctx, S, t, w, h) {
  const C = S.C, tick = Math.floor(t * 5);
  PW_rect(ctx, C.sky, 0, 0, w, h);
  PW_facade(ctx, S, w, 38, w / 2, []);
  PW_lawn(ctx, C, 0, 38, w, h - 38);
  PW_rect(ctx, C.chalk, 0, h - 4, w, 1);
  PW_bunting(ctx, S, 0, 9, w, 5, 0);
  PW_crowd(ctx, S, 4, h - 6, w - 8, tick, Math.floor(t / 2.4) % 2 === 0, 3, 13);
  ctx.drawImage(S.cat[(tick >> 2) & 1], 8, 27 - 3);
  ctx.drawImage(S.owl[tick % 9 === 0 ? 1 : 0], w - 20, 18);
}

const MS_TRIM = { golf: 3, kick: 1, hoop: 2, bat: 4 };
function MS_awning(ctx, S, w, n) {
  const C = S.C;
  for (let x = 0; x < w; x += 6) PW_rect(ctx, (x / 6) & 1 ? C.chalk : C.trims[n], x, 0, 6, 5);
  for (let x = 0; x < w; x += 6) PW_rect(ctx, (x / 6) & 1 ? C.chalk : C.trims[n], x + 1, 5, 4, 1);
}

function MS_Booth({ sport, entry, onStart, disabled }) {
  const draw = React.useCallback((ctx, S, t, w, h) => {
    sport.preview(ctx, S, t, w, h);
    MS_awning(ctx, S, w, MS_TRIM[sport.id]);
  }, [sport]);
  return (
    <button data-booth={sport.id} disabled={disabled} onClick={onStart} style={{
      ...MS_card, padding: 8, display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 6, cursor: disabled ? 'not-allowed' : 'pointer',
      fontFamily: 'var(--font-body)', color: 'var(--ink)', textAlign: 'left', minWidth: 0, opacity: disabled ? 0.6 : 1, touchAction: 'manipulation',
    }}>
      <PixelArt w={64} h={42} draw={draw} label={`${sport.name} 미리 보기`} maxScale={3} />
      <span style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 700, padding: '0 4px' }}>{sport.name}</span>
      <span style={{ display: 'flex', justifyContent: 'space-between', gap: 6, padding: '0 4px 2px', fontSize: 13, color: 'var(--ink-soft)', fontVariantNumeric: 'tabular-nums' }}>
        <span data-best>최고 {sport.bestText(entry.best)}</span>
        <span>{MS_num(entry.plays)}판</span>
      </span>
    </button>
  );
}

// one how-to line per sport, next to that sport's own pixel preview drawn small
function MS_HowToRow({ sport }) {
  return (
    <div data-howto-sport={sport.id} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <div style={{ width: 128, flexShrink: 0, borderRadius: 8, overflow: 'hidden' }}>
        <PixelArt w={64} h={42} draw={sport.preview} label={`${sport.name} 그림`} maxScale={2} />
      </div>
      <p style={{ margin: 0 }}><strong style={{ color: 'var(--ink)' }}>{sport.name}</strong> {sport.howto}</p>
    </div>
  );
}

function MS_NicknameSetup({ user, onNickname, onLogout }) {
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
    <ScreenPage>
      <MS_Title />
      <p style={MS_note}>게임에서 쓸 닉네임을 정해 주세요.</p>
      <input autoFocus value={name} maxLength={12} placeholder="닉네임 (12자까지)"
        onChange={e => { setName(e.target.value); setError(''); }}
        onKeyDown={e => { if (e.key === 'Enter') submit(); }} style={MS_input} />
      {error && <p style={{ ...MS_note, color: 'var(--danger)' }}>{error}</p>}
      <PrimaryButton onClick={submit} disabled={busy}>{busy ? '확인 중' : '저장'}</PrimaryButton>
      <PrimaryButton variant="ghost" onClick={onLogout}>로그아웃</PrimaryButton>
    </ScreenPage>
  );
}

function StoreNotes({ store, offline }) {
  const danger = { ...MS_note, color: 'var(--danger)' };
  return (
    <>
      {offline && <p style={danger}>서버에 연결할 수 없어 기록은 이 탭을 닫을 때까지만 남습니다.</p>}
      {store.loading && <p style={MS_note}>기록을 불러오는 중</p>}
      {store.loadFailed && <p data-note="load-failed" style={danger}>기록을 불러오지 못해 이번 기록은 저장되지 않습니다.</p>}
      {store.saveFailed && <p data-note="save-failed" style={danger}>기록을 저장하지 못했습니다</p>}
    </>
  );
}

function MainScreen({ user, offline = false, store, onStart, onLogin, onLogout, onGuest, onNickname, howtoOpen = false }) {
  const [askName, setAskName] = React.useState(false);
  const [guestName, setGuestName] = React.useState('');
  const [howto, setHowto] = React.useState(howtoOpen);

  if (user && !user.guest && !user.name) return <MS_NicknameSetup user={user} onNickname={onNickname} onLogout={onLogout} />;

  const startGuest = async () => {
    await onGuest(guestName);
    setAskName(false);
  };
  const p = store.progress;

  return (
    <ScreenPage width={440}>
      <MS_Title />
      <div style={{ ...MS_card, overflow: 'hidden', padding: 6, background: 'var(--paper-dark)' }}>
        <PixelArt w={120} h={56} draw={MS_drawBanner} label="해 질 녘 마법 학교 운동장에서 학생들이 응원하는 모습" maxScale={3} />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--ink-soft)' }}>종목을 고르세요</span>
        <CoinPill />
      </div>
      <div data-booths style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
        {SportsProgress.SPORTS.map(id => <MS_Booth key={id} sport={SPORTS[id]} entry={p[id]} disabled={store.loading} onStart={() => onStart(id)} />)}
      </div>
      <StoreNotes store={store} offline={offline} />
      <PrimaryButton variant="ghost" onClick={() => setHowto(x => !x)}>{howto ? '하는 법 접기' : '하는 법'}</PrimaryButton>
      {howto && (
        <div data-howto style={{ ...MS_card, padding: 12, display: 'flex', flexDirection: 'column', gap: 10, fontSize: 14, lineHeight: 1.5, color: 'var(--ink-soft)', wordBreak: 'keep-all' }}>
          {SportsProgress.SPORTS.map(id => <MS_HowToRow key={id} sport={SPORTS[id]} />)}
          <p style={{ margin: 0 }}>판을 마치면 성적만큼 코인을 받아요. 도움을 쓴 판은 최고 기록에 남지 않아요.</p>
        </div>
      )}

      <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {user ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 16, fontWeight: 600, color: 'var(--ink)' }}>
              {user.name}{user.guest && <span style={{ fontSize: 13, fontWeight: 400, color: 'var(--ink-mute)', marginLeft: 6 }}>게스트</span>}
            </span>
            <div style={{ flexShrink: 0 }}>
              <PrimaryButton variant="ghost" onClick={onLogout}>{user.guest ? '나가기' : '로그아웃'}</PrimaryButton>
            </div>
          </div>
        ) : askName ? (
          <>
            <input autoFocus value={guestName} maxLength={12} placeholder="게스트 닉네임 (비우면 자동)"
              onChange={e => setGuestName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') startGuest(); }} style={MS_input} />
            <PrimaryButton variant="secondary" onClick={startGuest}>이 닉네임으로 시작</PrimaryButton>
            <PrimaryButton variant="ghost" onClick={onLogin}>로그인(구글)</PrimaryButton>
          </>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <PrimaryButton variant="ghost" onClick={onLogin} disabled={offline}>로그인(구글)</PrimaryButton>
            <PrimaryButton variant="ghost" onClick={() => setAskName(true)} disabled={offline}>게스트로 시작</PrimaryButton>
          </div>
        )}
        {(!store.persistent || !Coins.persistent()) && !store.loading && !store.loadFailed && <p data-note="login" style={MS_note}>로그인하면 기록과 코인이 저장됩니다</p>}
      </div>
      <AdSlot place="main" style={{ marginTop: 12 }} />
    </ScreenPage>
  );
}

Object.assign(window, { PixelArt, PrimaryButton, ScreenPage, MainScreen, StoreNotes, MS_num, CoinPill, useCoins, coinStatus, grantCoins, earnCoins, claimDailyCoins });
