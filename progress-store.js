// The club save of whoever is playing: Google users in Firestore users/{uid}.baseball (that field only, merged; kept as
// JSON text, because the season's results are arrays inside arrays and Firestore refuses those),
// everyone else (signed out or guest) in localStorage 'baseball-club'.
const PST_KEY = 'baseball-club';
const PST_TIMEOUT_MS = 10000;

const ProgressStore = (() => {
  const readLocal = () => { try { return SportsProgress.normalize(JSON.parse(localStorage.getItem(PST_KEY))); } catch (e) { return null; } };
  const writeLocal = v => { try { localStorage.setItem(PST_KEY, JSON.stringify(v)); } catch (e) { /* storage full or blocked: memory still holds it */ } };
  const state = { owner: 'local', save: readLocal(), persistent: false, loading: false, loadFailed: false, saveFailed: false };
  const listeners = new Set();
  let gen = 0, queue = Promise.resolve();
  const pending = new Map();

  const emit = () => { const snap = { ...state }; listeners.forEach(f => f(snap)); };
  const ref = uid => db.collection('users').doc(uid);
  const timed = p => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), PST_TIMEOUT_MS))]);

  async function load(uid, my) {
    try {
      const remote = await timed(db.runTransaction(async tx => {
        const snap = await tx.get(ref(uid));
        const raw = ((snap.exists && snap.data()) || {}).baseball;
        return SportsProgress.normalize(typeof raw === 'string' ? JSON.parse(raw) : raw);
      }));
      if (my !== gen) return;
      // A first sign-in keeps the club made on this device before.
      const local = remote ? null : readLocal();
      Object.assign(state, { save: remote || local, persistent: true, loading: false });
      if (local) save(uid, local, my);
    } catch (e) {
      if (my !== gen) return;
      console.error('구단 불러오기 실패:', e);
      Object.assign(state, { loading: false, loadFailed: true });
    }
    emit();
  }

  // id: null (signed out) | { uid, guest }
  function setIdentity(id) {
    const owner = id && !id.guest ? 'user:' + id.uid : 'local';
    if (owner === state.owner) return;
    const my = ++gen;
    const remote = owner !== 'local';
    Object.assign(state, { owner, save: remote ? null : readLocal(), persistent: false, loading: remote, loadFailed: false, saveFailed: false });
    emit();
    if (remote) load(id.uid, my);
  }

  // Writes go out one at a time and each sends the latest value, so a burst of changes costs one or two writes.
  // Pending values are kept per uid, so a later identity never receives (or drops) an earlier one's save.
  function save(uid, value, my) {
    pending.set(uid, { value, my });
    queue = queue.then(async () => {
      for (const [id, p] of [...pending]) {
        pending.delete(id);
        try {
          await timed(db.runTransaction(async tx => { tx.set(ref(id), { baseball: JSON.stringify(p.value) }, { merge: true }); }));
          if (p.my === gen && state.saveFailed) { state.saveFailed = false; emit(); }
        } catch (e) {
          console.error('구단 저장 실패:', e);
          if (p.my === gen) { state.saveFailed = true; emit(); }
        }
      }
    });
    return queue;
  }

  // Replaces the active save at once; a remote write follows and only flags failure.
  function commit(next) {
    if (state.loading || !next) return null;
    state.save = next;
    if (state.persistent) save(state.owner.slice('user:'.length), next, gen);
    else if (state.owner === 'local') writeLocal(next);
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
