// Keeping a collection in a Google account, for anyone who asks for it. Nothing here is loaded before that, and nothing
// but the collection uses it: rooms have their own, nameless sign-in. Each journey is stored once, under
// collections/<account>/<its id>, and never changes, so two devices are brought together by adding what the other lacks.
const Account = (() => {
  const { CONFIG, SDK } = Room.setup, FIELDS = ['type', 'seed', 'B', 'name', 'min', 'p', 'at', 'part', 'ultra'];
  let ready = null, u = null, auth = null;
  // the name keeps this sign-in apart from the rooms' one, and finds it again after a reload
  const load = () => ready ||= (async () => {
    const [a, m] = await Promise.all(['app', 'auth'].map(x => import(`${SDK}${x}.js`))), mine = m.getAuth(a.initializeApp(CONFIG, 'collection'));
    if (CONFIG.emulator) m.connectAuthEmulator(mine, 'http://127.0.0.1:9099', { disableWarnings: true });
    await mine.authStateReady(); u = m; auth = mine;
  })().catch(e => { ready = null; throw e; });
  // Plain requests, not an open connection: those are few, and rooms need them.
  async function call(method, body) {
    const me = auth.currentUser, where = CONFIG.emulator ? `http://127.0.0.1:9000/collections/${me.uid}.json?ns=${new URL(CONFIG.databaseURL).host.split('.')[0]}&` : `${CONFIG.databaseURL}/collections/${me.uid}.json?`;
    const r = await fetch(`${where}auth=${await me.getIdToken()}`, { method, body: body && JSON.stringify(body) }); if (!r.ok) throw new Error(`The collection could not be ${method === 'GET' ? 'read' : 'saved'} (${r.status})`); return r.json();
  }
  const pack = h => Object.fromEntries(FIELDS.filter(k => h[k] !== undefined).map(k => [k, h[k]])), fine = h => /^[a-z0-9]{6,24}$/.test(h.id);
  const window_ = () => { const g = new u.GoogleAuthProvider(); g.setCustomParameters({ prompt: 'select_account' }); return g; };   // always ask which account: computers are shared

  return {
    load,
    async signIn() { await load(); return (await u.signInWithPopup(auth, window_())).user.email || 'your Google account'; },
    // Sends what the account lacks and returns what this browser lacks, or null if nobody is signed in any more.
    async sync(list) {
      await load(); if (!auth.currentUser) return null;
      const got = await call('GET');
      // Nothing there: a new account, or one just deleted on another device. Then this one mustn't send it all back.
      if (!got) try { await auth.currentUser.reload(); } catch (e) { if (auth.currentUser) throw e; return null; }
      const there = got || {}, here = new Set(list.map(h => h.id)), add = list.filter(h => fine(h) && !there[h.id]);
      if (add.length) await call('PATCH', Object.fromEntries(add.map(h => [h.id, pack(h)])));
      return Object.entries(there).filter(([id]) => !here.has(id)).map(([id, h]) => ({ ...h, id }));
    },
    async signOut() { await load(); await u.signOut(auth); },
    // The collection first, then the account itself. Google wants a recent sign-in for that, so ask before anything is gone.
    async remove() {
      await load(); const me = auth.currentUser; if (!me) return;
      if (Date.now() - Date.parse(me.metadata.lastSignInTime) > 4 * 60000) await u.reauthenticateWithPopup(me, window_());
      await call('DELETE'); await u.deleteUser(me);
    }
  };
})();
