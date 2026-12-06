// The frame every sport plays in: a canvas fed by a fixed 120 Hz loop (SportKit), pointer and key inputs stamped with
// the tick they happened at, an integer-scaled pixel world, a status line, one coin help and floating score pops.
const SH_FINISH_DELAY = 0.9;
const SH_NOTE_MS = 3500;
const SH_POP_MS = 1100;
const SPORTS = {};

const SH_button = {
  minHeight: 44, minWidth: 44, padding: '0 14px', borderRadius: 12, border: '1px solid var(--hairline)', background: 'var(--paper-warm)',
  color: 'var(--ink)', fontFamily: 'var(--font-body)', fontWeight: 700, fontSize: 15, cursor: 'pointer',
  touchAction: 'manipulation', userSelect: 'none', boxSizing: 'border-box', whiteSpace: 'nowrap',
};
const SH_toast = { margin: 0, padding: '8px 14px', borderRadius: 12, background: 'var(--label-bg)', color: 'var(--label-ink)', fontSize: 15, fontWeight: 600, textAlign: 'center' };
const SH_reducedMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

// Short-lived picture effects in art px; every sport pushes into view.fx and the shell draws them.
function SH_fx(view, kind, x, y, t, extra) {
  if (view.calm && kind !== 'splash' && kind !== 'smoke') return;
  view.fx.push({ kind, x, y, t0: t, ...extra });
  if (view.fx.length > 24) view.fx.shift();
}
function SH_drawFx(ctx, S, L, view, t) {
  const fx = view.fx;
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i], a = t - f.t0, X = L.ox + f.x, Y = L.oy + f.y;
    if (f.kind === 'burst') {
      if (a > 1.6) { fx.splice(i, 1); continue; }
      PW_burst(ctx, S, X, Y, a, f.scale || 1);
      continue;
    }
    if (a > 0.45) { fx.splice(i, 1); continue; }
    const set = f.kind === 'sparkle' ? S.sparkle : f.kind === 'splash' ? S.splash : f.kind === 'dust' ? S.dust : S.smoke;
    ctx.drawImage(set[Math.min(2, Math.floor((a / 0.45) * 3))], Math.round(X) - 4, Math.round(Y) - 4);
  }
}
const SH_shake = (view, t, s = 0.25) => { if (!view.calm) view.shakeUntil = t + s; };

function SH_HelpButton({ label, price, disabled, onClick }) {
  return (
    <button data-help disabled={disabled} onClick={onClick} style={{
      ...SH_button, width: '100%', minHeight: 52, padding: '4px 10px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
      color: disabled ? 'var(--ink-mute)' : 'var(--ink)', borderColor: disabled ? 'var(--hairline)' : 'var(--coin)', cursor: disabled ? 'not-allowed' : 'pointer',
    }}>
      <span style={{ fontSize: 15 }}>{label}</span>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 14, fontVariantNumeric: 'tabular-nums' }}>
        <span style={{ width: 11, height: 11, borderRadius: '50%', background: disabled ? 'var(--hairline)' : 'var(--coin)' }} />{price}
      </span>
    </button>
  );
}

function GameShell({ sport, seed, onFinish, onQuit }) {
  const core = sport.core;
  const loopRef = React.useRef(null);
  if (!loopRef.current) loopRef.current = SportKit.loop(core, sport.create(seed));
  const viewRef = React.useRef(null);
  if (!viewRef.current) viewRef.current = { ...sport.makeView(loopRef.current.state), fx: [], lastEv: 0, shakeUntil: 0, calm: SH_reducedMotion(), started: false };
  const price = CoinRules.price('sports', sport.id);
  const [hud, setHud] = React.useState(() => sport.hud(loopRef.current.state));
  const [pops, setPops] = React.useState([]);
  const [size, setSize] = React.useState({ w: 0, h: 0 });
  const [wide, setWide] = React.useState(false);
  const [spending, setSpending] = React.useState(false);
  const [note, setNote] = React.useState(null);
  const [started, setStarted] = React.useState(false);
  const spendingRef = React.useRef(false);
  const mountedRef = React.useRef(true);
  const finishRef = React.useRef(onFinish);
  finishRef.current = onFinish;
  const rootRef = React.useRef(null), areaRef = React.useRef(null), canvasRef = React.useRef(null);
  const geoRef = React.useRef({ L: null, frameAt: 0 });
  const toWorldXY = (cx, cy) => {
    const canvas = canvasRef.current, L = geoRef.current.L, r = canvas.getBoundingClientRect(), f = canvas.width / r.width / L.k;
    return [(cx - r.left) * f - L.ox, (cy - r.top) * f - L.oy];
  };
  const coins = useCoins();

  React.useEffect(() => {
    const root = rootRef.current, area = areaRef.current;
    const update = () => {
      setWide(root.clientWidth >= root.clientHeight * 1.2);
      setSize({ w: Math.floor(area.clientWidth), h: Math.floor(area.clientHeight) });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(root);
    ro.observe(area);
    return () => ro.disconnect();
  }, []);

  React.useEffect(() => {
    mountedRef.current = true;
    const canvas = canvasRef.current, ctx = canvas.getContext('2d'), S = PW_sprites(), Lp = loopRef.current, view = viewRef.current;
    const geo = geoRef.current;
    let raf, last = null, t = 0, sizeKey = '', bg = null, bgKey = null, doneAt = null, finished = false, hudKey = JSON.stringify(sport.hud(Lp.state));
    let popId = 0;
    const toCss = (wx, wy) => {
      const L = geo.L, f = canvas.clientWidth / canvas.width;
      return [(L.ox + wx) * L.k * f, (L.oy + wy) * L.k * f];
    };
    view.pop = (text, wx, wy, tone = 'gold') => {
      if (!geo.L) return;
      const [x, y] = toCss(wx, wy), id = ++popId;
      setPops(p => p.concat([{ id, text, x, y, tone }]).slice(-6));
      setTimeout(() => mountedRef.current && setPops(p => p.filter(q => q.id !== id)), SH_POP_MS);
    };
    const draw = now => {
      raf = requestAnimationFrame(draw);
      if (last === null) last = now;
      const ms = now - last;
      last = now;
      if (!document.hidden && !spendingRef.current) {
        SportKit.advance(Lp, ms);
        t += Math.min(ms, 100) / 1000;
      }
      geo.frameAt = now;
      const s = Lp.state;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const Wd = Math.round(canvas.clientWidth * dpr), Hd = Math.round(canvas.clientHeight * dpr);
      if (!Wd || !Hd) return;
      const key = Wd + 'x' + Hd;
      if (key !== sizeKey) {
        sizeKey = key;
        canvas.width = Wd;
        canvas.height = Hd;
        geo.L = PW_layout(sport.world[0], sport.world[1], Wd, Hd, sport.bias == null ? 0.5 : sport.bias);
        bgKey = null;
      }
      const L = geo.L, nk = sport.bgKey ? sport.bgKey(s) : 0;
      if (nk !== bgKey) { bgKey = nk; bg = sport.background(S, L, s); }
      sport.react(view, s, t);
      ctx.setTransform(L.k, 0, 0, L.k, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(bg, 0, 0);
      const sh = t < view.shakeUntil ? ((Math.floor(t * 40) & 1) ? 1 : -1) : 0;
      if (sh) ctx.translate(sh, 0);
      sport.draw(ctx, S, L, s, view, t);
      SH_drawFx(ctx, S, L, view, t);
      const h = sport.hud(s), hk = JSON.stringify(h);
      if (hk !== hudKey) { hudKey = hk; setHud(h); }
      if (core.done(s) && !finished) {
        if (doneAt === null) doneAt = t;
        if (t - doneAt >= SH_FINISH_DELAY) {
          finished = true;
          finishRef.current && finishRef.current({ ...core.report(s), seed, log: Lp.log });
        }
      }
    };
    raf = requestAnimationFrame(draw);
    const onVis = () => { last = null; };
    document.addEventListener('visibilitychange', onVis);
    const onKey = e => {
      if (!sport.key || e.repeat) return;
      const inp = sport.key(view, Lp.state, e);
      if (!inp) return;
      e.preventDefault();
      SportKit.push(Lp, inp, SportKit.tickAt(Lp, e.timeStamp, geo.frameAt));
      if (!view.started) { view.started = true; setStarted(true); }
    };
    window.addEventListener('keydown', onKey);
    if (window.__sportsHarness) {
      window.__loop = () => Lp;
      window.__viewState = () => view;
      window.__toClient = (wx, wy) => { const r = canvas.getBoundingClientRect(), [x, y] = toCss(wx, wy); return [r.left + x, r.top + y]; };
      window.__toWorld = (cx, cy) => toWorldXY(cx, cy);
      window.__layout = () => geo.L && { ...geo.L, css: geo.L.k * canvas.clientWidth / canvas.width, rect: canvas.getBoundingClientRect().toJSON() };
    }
    return () => {
      mountedRef.current = false;
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  // pointer: art-space coordinates of the world, primary pointer only
  const pointerRef = React.useRef(null);
  const toWorld = e => toWorldXY(e.clientX, e.clientY);
  const stamp = e => SportKit.tickAt(loopRef.current, e.timeStamp, geoRef.current.frameAt);
  const send = (inp, tick) => {
    if (!inp) return;
    SportKit.push(loopRef.current, inp, tick);
    if (!viewRef.current.started) { viewRef.current.started = true; setStarted(true); }
  };
  const onDown = e => {
    if (pointerRef.current !== null || !geoRef.current.L || spendingRef.current) return;
    e.preventDefault();
    pointerRef.current = e.pointerId;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointers cannot be captured */ }
    send(sport.down(viewRef.current, loopRef.current.state, toWorld(e)), stamp(e));
  };
  const onMove = e => {
    if (pointerRef.current !== e.pointerId) return;
    e.preventDefault();
    sport.move(viewRef.current, loopRef.current.state, toWorld(e));
  };
  const onUp = e => {
    if (pointerRef.current !== e.pointerId) return;
    pointerRef.current = null;
    send(e.type === 'pointercancel' ? null : sport.up(viewRef.current, loopRef.current.state, toWorld(e)), stamp(e));
    if (e.type === 'pointercancel') viewRef.current.aim = null;
  };

  // Spend first, then apply; the game stands still while the purchase runs, and the coins go back if the help no longer applies.
  const buyHelp = async () => {
    const Lp = loopRef.current;
    if (spendingRef.current || !core.canHelp(Lp.state)) return;
    spendingRef.current = true;
    setSpending(true);
    try {
      const { value: paid, ok } = await coinStatus(Coins.spend(price, 'sports-' + sport.id));
      if (!paid) {
        if (!ok && mountedRef.current) { setNote('코인을 쓰지 못했습니다. 잠시 후 다시 시도해 주세요.'); setTimeout(() => mountedRef.current && setNote(null), SH_NOTE_MS); }
        return;
      }
      if (mountedRef.current && core.input(Lp.state, { type: 'help' })) {
        Lp.log.push({ tick: Lp.state.tick, input: { type: 'help' } });
        sport.helped && sport.helped(viewRef.current, Lp.state);
        setHud(sport.hud(Lp.state));
      } else Coins.earn(price, 'sports-refund');
    } finally {
      spendingRef.current = false;
      if (mountedRef.current) setSpending(false);
    }
  };

  const quit = () => {
    if (window.confirm('그만하고 나갈까요? 이번 판은 기록되지 않습니다.')) onQuit && onQuit();
  };

  const helpOff = spending || !hud.canHelp || coins < price;
  const header = (
    <>
      <span data-hud="sport" style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 17, color: 'var(--ink)', whiteSpace: 'nowrap' }}>{sport.name}</span>
      <CoinPill />
      <span style={{ flex: 1 }} />
      <button style={{ ...SH_button, padding: '0 12px' }} onClick={quit}>나가기</button>
    </>
  );
  const status = (
    <div style={{ flexShrink: 0, height: wide ? 'auto' : 30, overflow: 'hidden', display: 'flex', alignItems: 'baseline', justifyContent: wide ? 'flex-start' : 'center', columnGap: 10, flexWrap: 'wrap', padding: wide ? 0 : '0 10px 4px', boxSizing: 'border-box' }}>
      <span data-hud="score" style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 800, color: 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}>{hud.score}</span>
      <span data-hud="status" aria-live="polite" style={{ fontSize: 13, color: 'var(--ink-soft)', fontVariantNumeric: 'tabular-nums' }}>{hud.status}</span>
    </div>
  );
  const hint = !started ? sport.hint : null;
  const area = (
    <div ref={areaRef} data-game-area style={{ position: 'relative', flex: 1, minHeight: 0, minWidth: 0, overflow: 'hidden', borderRadius: 12 }}>
      <canvas ref={canvasRef} data-sport-canvas={sport.id}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onContextMenu={e => e.preventDefault()}
        style={{ display: 'block', width: size.w || '100%', height: size.h || '100%', touchAction: 'none', imageRendering: 'pixelated', userSelect: 'none', WebkitUserSelect: 'none' }} />
      {pops.map(p => (
        <span key={p.id} data-pop className={viewRef.current.calm ? '' : 'sh-pop'} style={{
          position: 'absolute', left: p.x, top: p.y, transform: 'translate(-50%, -100%)', pointerEvents: 'none', whiteSpace: 'nowrap',
          padding: '2px 8px', borderRadius: 10, fontSize: 15, fontWeight: 800, fontFamily: 'var(--font-display)',
          background: p.tone === 'miss' ? 'var(--paper-warm)' : 'var(--label-bg)', color: p.tone === 'miss' ? 'var(--ink)' : 'var(--label-ink)',
          border: `2px solid ${p.tone === 'miss' ? 'var(--hairline)' : 'var(--coin)'}`,
        }}>{p.text}</span>
      ))}
      {(hint || note) && (
        <div data-hint style={{ position: 'absolute', left: 0, right: 0, bottom: 8, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '0 12px', pointerEvents: 'none' }}>
          {hint && <p style={SH_toast}>{hint}</p>}
          {note && <p data-note="coin-failed" style={{ ...SH_toast, background: 'var(--danger)', color: 'var(--paper)' }}>{note}</p>}
        </div>
      )}
    </div>
  );
  const help = <SH_HelpButton label={sport.helpLabel} price={price} disabled={helpOff} onClick={buyHelp} />;

  return (
    <div ref={rootRef} style={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', background: 'var(--paper)', fontFamily: 'var(--font-body)', overflow: 'hidden', overscrollBehavior: 'none' }}>
      {!wide && (
        <div style={{ flexShrink: 0, height: 56, width: '100%', maxWidth: 560, margin: '0 auto', boxSizing: 'border-box', padding: '8px 10px 4px', display: 'flex', alignItems: 'center', gap: 6 }}>
          {header}
        </div>
      )}
      {!wide && status}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: wide ? 'row' : 'column', gap: wide ? 16 : 8, padding: wide ? '8px 16px' : '0 12px 12px', width: '100%', maxWidth: wide ? 'none' : 560, margin: '0 auto', boxSizing: 'border-box' }}>
        {area}
        <div style={{ flexShrink: 0, width: wide ? 'min(240px, 32%)' : '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 10, minHeight: 0 }}>
          {wide && <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>{header}</div>}
          {wide && status}
          {help}
        </div>
      </div>
    </div>
  );
}

Object.assign(window, { GameShell, SPORTS, SH_fx, SH_shake, SH_button });
