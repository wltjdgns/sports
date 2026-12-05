// Active progress for whoever is playing: Google users in Firestore users/{uid}.sports,
// everyone else in memory + sessionStorage (one entry per identity, gone when the tab closes).
const PST_KEY = 'sports-progress';
const PST_TIMEOUT_MS = 10000;

const ProgressStore = (() => {
  const readSession = () => { try { return JSON.parse(sessionStorage.getItem(PST_KEY)) || {}; } catch (e) { return {}; } };
  const state = { owner: 'out', progress: SportsProgress.normalize(readSession().out), persistent: false, loading: false, loadFailed: false, saveFailed: false };
  const listeners = new Set();
  let gen = 0, queue = Promise.resolve();

  const emit = () => { const snap = { ...state }; listeners.forEach(f => f(snap)); };
  const writeSession = () => {
    try {
      const all = readSession();
      all[state.owner] = state.progress;
      sessionStorage.setItem(PST_KEY, JSON.stringify(all));
    } catch (e) { /* storage full or blocked: memory still holds it */ }
  };
  const ref = uid => db.collection('users').doc(uid);
  const timed = p => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), PST_TIMEOUT_MS))]);

  async function load(uid, my) {
    try {
      const progress = await timed(db.runTransaction(async tx => {
        const snap = await tx.get(ref(uid));
        const data = (snap.exists && snap.data()) || {};
        if (data.sports) return SportsProgress.normalize(data.sports);
        const seeded = SportsProgress.fresh();
        tx.set(ref(uid), { sports: seeded }, { merge: true });
        return seeded;
      }));
      if (my !== gen) return;
      Object.assign(state, { progress, persistent: true, loading: false });
    } catch (e) {
      if (my !== gen) return;
      console.error('진행 불러오기 실패:', e);
      Object.assign(state, { loading: false, loadFailed: true });
    }
    emit();
  }

  // id: null (signed out) | { uid, guest }
  function setIdentity(id) {
    const owner = !id ? 'out' : id.guest ? 'guest:' + id.uid : 'user:' + id.uid;
    if (owner === state.owner) return;
    const my = ++gen;
    Object.assign(state, { owner, persistent: false, loadFailed: false, saveFailed: false });
    const remote = id && !id.guest && window.FIREBASE_READY;
    state.progress = remote ? SportsProgress.fresh() : SportsProgress.normalize(readSession()[owner]);
    state.loading = !!remote;
    emit();
    if (remote) load(id.uid, my);
  }

  // Writes are queued in order and carry their own uid and value, so a later identity never receives them.
  function save(uid, value, my) {
    queue = queue.then(async () => {
      try {
        await timed(db.runTransaction(async tx => { tx.set(ref(uid), { sports: value }, { merge: true }); }));
        if (my === gen && state.saveFailed) { state.saveFailed = false; emit(); }
      } catch (e) {
        console.error('진행 저장 실패:', e);
        if (my === gen) { state.saveFailed = true; emit(); }
      }
    });
    return queue;
  }

  // Applies fn to the active progress at once; a remote save follows and only flags failure.
  function commit(fn) {
    if (state.loading) return null;
    const next = fn(state.progress);
    if (!next) return null;
    state.progress = next;
    if (state.persistent) save(state.owner.slice('user:'.length), next, gen);
    else if (!state.owner.startsWith('user:')) writeSession();
    emit();
    return next;
  }

  return {
    get: () => ({ ...state }),
    subscribe: f => { listeners.add(f); return () => listeners.delete(f); },
    setIdentity,
    commit,
    flush: () => queue,
  };
})();

window.ProgressStore = ProgressStore;
