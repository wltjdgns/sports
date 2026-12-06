function App() {
  const [screen, setScreen] = React.useState('main');
  const [result, setResult] = React.useState(null);
  const [run, setRun] = React.useState(null);
  const [user, setUser] = React.useState(null);
  const [store, setStore] = React.useState(ProgressStore.get);
  const finishedRef = React.useRef(new Set());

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

  const playing = screen === 'game';
  React.useEffect(() => { GameHub.setPlaying(playing); }, [playing]);
  React.useEffect(() => {
    if (!playing) return;
    const confirmLeave = e => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', confirmLeave);
    return () => window.removeEventListener('beforeunload', confirmLeave);
  }, [playing]);

  const startGame = sport => {
    const seed = window.__sportsSeed != null ? window.__sportsSeed : Math.floor(Math.random() * 4294967296);
    setRun(r => ({ key: (r ? r.key : 0) + 1, id: Date.now() + ':' + Math.random().toString(36).slice(2, 8), sport, seed }));
    setScreen('game');
  };
  const toMain = () => setScreen('main');

  // One grant per finished round: the run id keys both the record and the coin grants.
  const handleFinish = report => {
    const id = run.id;
    if (finishedRef.current.has(id)) return;
    finishedRef.current.add(id);
    const newBest = SportsProgress.isNewBest(ProgressStore.get().progress, report);
    ProgressStore.commit(p => SportsProgress.applyResult(p, report));
    if (window.__sportsHarness) window.__lastReport = report;
    setResult({ id, report, earned: null, newBest });
    setScreen('result');
    const coins = CoinRules.reward('sports', { sport: report.sport, score: report.score, par: report.par });
    grantCoins(id, SPORTS[report.sport].name + ' 성적', earnCoins(coins, 'sports-' + report.sport));
    grantCoins(id, '오늘의 첫 판', claimDailyCoins).then(earned => setResult(x => (x && x.id === id ? { ...x, earned } : x)));
  };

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

  let content;
  if (screen === 'game' && run) {
    content = <GameShell key={run.key} sport={SPORTS[run.sport]} seed={run.seed} onFinish={handleFinish} onQuit={toMain} />;
  } else if (screen === 'result' && result) {
    content = (
      <ResultScreen result={result} store={store} offline={!FIREBASE_READY}
        onAgain={() => startGame(result.report.sport)} onSport={startGame} onMain={toMain} />
    );
  } else {
    content = (
      <MainScreen
        user={user}
        offline={!FIREBASE_READY}
        store={store}
        onStart={startGame}
        onLogin={() => window.login()}
        onLogout={handleLogout}
        onGuest={handleGuest}
        onNickname={name => setUser(u => ({ ...u, name }))}
      />
    );
  }

  return (
    <div style={{
      height: '100%', overflowX: 'hidden', overflowY: playing ? 'hidden' : 'auto',
      background: 'var(--paper)', color: 'var(--ink)', fontFamily: 'var(--font-body)',
    }}>
      {content}
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<App />);
