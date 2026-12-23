// Friend-match rooms in the realtime database: baseball-rooms/{code} = { meta { host, innings, seed, status }, players { uid:
// { name, side, team (JSON text), online } }, log { 0: cmd, 1: cmd, ... } }. The log is the match: numbered commands, each
// slot written once by whoever gets there first. chat { pushId: { name, text, at } } beside it.
const BBNet = (() => {
  const ROOT = 'baseball-rooms', CH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const ready = () => typeof FIREBASE_READY !== 'undefined' && FIREBASE_READY && typeof firebase.database === 'function';
  const ref = p => firebase.database().ref(ROOT + '/' + p);
  const said = msg => { const e = new Error(msg); e.said = true; return e; };
  // what to tell the player
  function fail(e) {
    if (e && e.said) return e;
    console.error('친구 대결 서버 오류:', e);
    return said(/permission/i.test((e && (e.code || e.message)) || '') ? '서버에서 친구 대결 방이 아직 열려 있지 않습니다.' : '서버에 연결하지 못했습니다.');
  }
  const player = (me, side, team) => ({ name: String(me.name || '선수').slice(0, 12), side, team: JSON.stringify(team), online: true });
  const present = (id, uid) => ref(id + '/players/' + uid + '/online').onDisconnect().set(false);

  async function create(me, team, innings) {
    if (!ready()) throw said('서버에 연결할 수 없습니다.');
    const id = Array.from({ length: 6 }, () => CH[Math.floor(Math.random() * CH.length)]).join('');
    try {
      await ref(id).set({ meta: { host: me.uid, innings, seed: Math.floor(Math.random() * 4294967296), status: 'lobby', at: firebase.database.ServerValue.TIMESTAMP }, players: { [me.uid]: player(me, 'home', team) } });
      present(id, me.uid);
    } catch (e) { throw fail(e); }
    return id;
  }
  // ponytail: two people joining the last seat in the same instant both get in; a transaction on the room fixes it if it ever matters
  async function join(code, me, team) {
    if (!ready()) throw said('서버에 연결할 수 없습니다.');
    const id = String(code || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(id)) throw said('방 코드는 6자입니다.');
    try {
      const room = (await ref(id).once('value')).val(), ps = (room && room.players) || {};
      if (!room || !room.meta) throw said('그 코드의 방이 없습니다.');
      if (!ps[me.uid] && Object.keys(ps).length >= 2) throw said('방이 가득 찼습니다.');
      if (!ps[me.uid] && room.meta.status !== 'lobby') throw said('이미 시작한 방입니다.');
      await ref(id + '/players/' + me.uid).set(player(me, ps[me.uid] ? ps[me.uid].side : 'away', team));
      present(id, me.uid);
    } catch (e) { throw fail(e); }
    return id;
  }
  // cb(room | null) on every change of the room outside the log
  function watch(id, cb) {
    let meta = null, players = null;
    const out = () => cb(meta ? { meta, players: players || {} } : null);
    const m = ref(id + '/meta'), p = ref(id + '/players');
    const onM = m.on('value', s => { meta = s.val(); out(); }), onP = p.on('value', s => { players = s.val(); out(); });
    return () => { m.off('value', onM); p.off('value', onP); };
  }
  const start = id => ref(id + '/meta/status').set('play').catch(e => { throw fail(e); });
  function leave(id, uid, host) {
    if (!ready() || !id) return;
    (host ? ref(id) : ref(id + '/players/' + uid)).remove().catch(() => {});
  }
  // the line a match plays over
  function line(id) {
    const log = ref(id + '/log'), subs = [];
    const on = log.on('child_added', s => subs.forEach(f => f(+s.key, s.val())));
    return {
      send(n, c) { ref(id + '/log/' + n).transaction(cur => (cur === null ? c : undefined)).catch(e => console.error('명령 전송 실패:', e)); },
      onCommand(f) { subs.push(f); },
      close() { log.off('child_added', on); },
    };
  }
  // room chat: say(name, text), on(f({ name, text })) -> stop. The last few lines are replayed to whoever starts listening.
  function chat(id) {
    const r = ref(id + '/chat');
    return {
      say(name, text) { const t = String(text || '').trim().slice(0, 80); if (t) r.push({ name: String(name || '선수').slice(0, 12), text: t, at: firebase.database.ServerValue.TIMESTAMP }).catch(e => console.error('채팅 전송 실패:', e)); },
      on(f) { const q = r.limitToLast(12), h = q.on('child_added', s => { const v = s.val(); if (v && typeof v.text === 'string') f({ key: s.key, name: String(v.name || ''), text: v.text }); }); return () => q.off('child_added', h); },
    };
  }
  return { ready, create, join, watch, start, leave, line, chat };
})();
