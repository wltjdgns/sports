// Screens: 'main' picks the way to play, 'home' is the club's own front page.
// start (test harness only): { screen, player } opens directly on a screen; 'result' plays the next game out first, 'create' opens club creation.
function App({ start }) {
  const [screen, setScreen] = React.useState((start && !['result', 'create'].includes(start.screen) && start.screen) || 'main');
  const [playerId, setPlayerId] = React.useState((start && start.player) || null);
  const [match, setMatch] = React.useState(null);
  const [result, setResult] = React.useState(null);
  const [creating, setCreating] = React.useState(!!start && start.screen === 'create');
  const [user, setUser] = React.useState((start && start.user) || null);
  const [store, setStore] = React.useState(ProgressStore.get);
  const finishedRef = React.useRef(null);
  const bootedRef = React.useRef(false);
  const scrollRef = React.useRef(null);

  // The store holds the serialized club; the live club is rebuilt whenever that changes.
  const club = React.useMemo(() => (store.save ? BBClub.deserialize(store.save) : null), [store.save]);
  const clubRef = React.useRef(club);
  clubRef.current = club;

  React.useEffect(() => ProgressStore.subscribe(setStore), []);
  React.useEffect(() => {
    if (!FIREBASE_READY) { Coins.refresh(); return; }
    return auth.onAuthStateChanged(async u => {
      Coins.refresh();
      if (u && !u.isAnonymous) {
        const name = await window.fetchUserNickname(u.uid);
        setUser({ uid: u.uid, name, guest: false });
      } else {
        setUser(isGuest && currentUser ? { uid: currentUser.uid, name: currentUser.displayName, guest: true } : null);
      }
    });
  }, []);
  React.useEffect(() => {
    ProgressStore.setIdentity(user && { uid: user.uid, guest: user.guest });
    Coins.refresh();
  }, [user && user.uid, user && user.guest]);

  const playing = screen === 'match' && !!match;
  // Each screen starts at its top, not where the last one was scrolled to.
  React.useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = 0; }, [screen, creating]);
  React.useEffect(() => { GameHub.setPlaying(playing); }, [playing]);
  React.useEffect(() => {
    if (!playing) return;
    const confirmLeave = e => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', confirmLeave);
    return () => window.removeEventListener('beforeunload', confirmLeave);
  }, [playing]);

  // Every change to the club goes through here: BBClub functions change the club in place and return
  // false when they refuse, so a truthy result is what gets saved.
  const act = fn => {
    const c = clubRef.current;
    if (!c || ProgressStore.get().loading) return false;
    const out = fn(c);
    if (out) ProgressStore.commit(BBClub.serialize(c));
    return out;
  };

  const startMatch = (control, innings, assist) => {
    const c = clubRef.current, next = c && BBClub.nextGame(c);
    if (!next) return;
    act(k => BBClub.setSettings(k, { innings, assist }));
    // both sides as they take the field today: condition and energy counted in, the pitchers in the order they come out
    const mine = BBClub.matchTeam(c, c), theirs = BBClub.matchTeam(c, next.opponent);
    const m = {
      key: Date.now() + ':' + Math.random().toString(36).slice(2, 8), control, innings: c.settings.innings, assist: { ...c.settings.assist },
      userSide: next.home ? 'home' : 'away', home: next.home ? mine : theirs, away: next.home ? theirs : mine, opponent: next.opponent,
      seed: Math.floor(Math.random() * 4294967296),
    };
    setMatch(m);
    setScreen('match');
    return m;
  };

  // One result per started match: playDay pays the reward and the season bonus itself.
  const finishMatch = (m, summary) => {
    if (finishedRef.current === m.key) return;
    finishedRef.current = m.key;
    if (m.pvp) { endPvp(m); setMatch(null); return setScreen('main'); }
    const before = clubRef.current ? clubRef.current.funds : 0;
    const out = act(c => BBClub.playDay(c, summary, BBRules.simulate));
    setMatch(null);
    if (!out) return setScreen('home');
    setResult({ key: m.key, summary, out, home: m.userSide === 'home', opponent: m.opponent, before, after: clubRef.current.funds, daily: 0 });
    setScreen('result');
    coinStatus(Coins.claimDaily()).then(({ value }) => {
      if (value > 0) setResult(r => (r && r.key === m.key ? { ...r, daily: value } : r));
    });
  };
  const exitMatch = () => { const pvp = match && match.pvp; if (pvp) endPvp(match); setMatch(null); setScreen(pvp ? 'main' : 'home'); };
  const endPvp = m => { m.net.close(); if (user) BBNet.leave(m.roomId, user.uid, m.host); };
  const startPvp = m => { setMatch({ ...m, key: 'pvp:' + m.roomId, control: 'pvp', pvp: true, assist: { field: true, run: true } }); setScreen('match'); };

  React.useEffect(() => {
    if (!start || !club || bootedRef.current) return;
    bootedRef.current = true;
    if (start.screen !== 'result') return;
    const m = startMatch('sim', club.settings.innings, club.settings.assist);
    if (m) finishMatch(m, BBRules.simulate(m.home, m.away, m.innings, m.seed));
  }, [club]);

  const handleGuest = async name => {
    const nickname = name?.trim() || '게스트' + Math.floor(Math.random() * 9000 + 1000);
    window.resetGuestSession();
    isGuest = true;
    let uid = 'guest-' + Math.random().toString(36).slice(2, 10);
    try {
      uid = (await auth.signInAnonymously()).user.uid;
    } catch (e) {
      console.warn('익명 로그인 실패:', e.code || e.message);
    }
    currentUser = { uid, displayName: nickname };
    Coins.refresh();
    setUser({ uid, name: nickname, guest: true });
  };

  const handleLogout = async () => {
    await window.logout();
    Coins.refresh();
    setUser(null);
    setScreen('main');
  };

  const offline = !FIREBASE_READY;
  const account = { user, offline, store, onLogin: () => window.login(), onLogout: handleLogout, onGuest: handleGuest };
  const go = setScreen;
  const nextSeason = () => { act(c => BBClub.startNextSeason(c)); setScreen('home'); };
  const createClub = fresh => {
    if (!ProgressStore.commit(BBClub.serialize(fresh))) return;
    setCreating(false);
    setScreen('home');
  };
  const player = club && playerId && BBClub.findPlayer(club, playerId);

  let content;
  if (user && !user.guest && !user.name) {
    content = <BS_NicknameSetup user={user} onNickname={name => setUser(u => ({ ...u, name }))} onLogout={handleLogout} />;
  } else if (store.loading) {
    content = <BS_Loading />;
  } else if (creating) {
    content = <BS_Create account={account} onCreate={createClub} onCancel={() => setCreating(false)} />;
  } else if (playing) {
    const Match = window.BBMatch || BS_MatchPlaceholder;
    content = (
      <Match key={match.key} home={match.home} away={match.away} innings={match.innings} userSide={match.userSide} seed={match.seed}
        assist={match.assist} control={match.control} net={match.net} roomId={match.roomId} name={match.name} onFinish={summary => finishMatch(match, summary)} onExit={exitMatch} />
    );
  } else if (screen === 'result' && result) {
    content = <BS_Result club={club} result={result} store={store} onHome={() => setScreen('home')} onNextSeason={nextSeason} />;
  } else if (screen === 'roster') {
    content = <BS_Roster club={club} go={go} act={act} onPick={id => { setPlayerId(id); setScreen('player'); }} />;
  } else if (screen === 'player' && player) {
    content = <BS_Player key={player.id} club={club} player={player} act={act} onBack={() => setScreen('roster')} />;
  } else if (screen === 'standings') {
    content = <BS_Standings club={club} go={go} />;
  } else if (screen === 'records') {
    content = <BS_Records club={club} go={go} />;
  } else if (screen === 'schedule') {
    content = <BS_Schedule club={club} go={go} />;
  } else if (screen === 'pvp') {
    content = <BS_Pvp club={club} user={user} onBack={() => setScreen('main')} onPlay={startPvp} />;
  } else if (!club || screen === 'main') {
    content = <BS_Main club={club} account={account} go={go} onCreate={() => setCreating(true)} />;
  } else if (screen === 'settings') {
    content = <BS_Settings club={club} act={act} go={go} onReset={() => setCreating(true)} />;
  } else {
    content = <BS_Home club={club} go={go} onStart={startMatch} onNextSeason={nextSeason} />;
  }

  return (
    <div ref={scrollRef} style={{
      height: '100%', overflowX: 'hidden', overflowY: playing ? 'hidden' : 'auto',
      background: 'var(--paper)', color: 'var(--ink)', fontFamily: 'var(--font-body)',
    }}>
      {content}
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<App start={window.__bbStart} />);
