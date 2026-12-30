// Focusing together. A room holds who is there, what the host has picked, and one small timer record.
// The record is written only when the host changes something. Every device works out the breaks and
// blocks from it by itself, in server time, so nobody drifts and a dropped connection does no harm.
const Room = (() => {
  const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/firebase-', MIN = 60000, GRACE = 8000, WAIT = 15000;
  // A web key only names the project. What people may read and write is decided in database.rules.json.
  const CONFIG = (typeof window !== 'undefined' && window.ROOMS) || { apiKey: 'AIzaSyCA0Ga8Yt3sbpBDZ30RapFlU6BeELJi8cU', authDomain: 'focus-journeys-92a29b.firebaseapp.com', projectId: 'focus-journeys-92a29b', databaseURL: 'https://focus-journeys-92a29b-default-rtdb.asia-southeast1.firebasedatabase.app', appId: '1:863907633050:web:0bf1d74dea9a0003220c23' };
  const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';     // nothing that can be misread: no I, L, O, 0 or 1

  // ---------- the timer record: { id, journeys, j, B, focus, brk, block, kind, span, from, began, endAt, paused, left }
  function step(r) {
    const go = (kind, more) => { const n = { ...r, ...more, kind }; n.span = (kind === 'focus' ? n.focus : n.brk) * MIN; n.from = n.block / n.B; n.began = r.endAt; n.endAt = r.endAt + n.span; return n; };
    if (r.kind === 'focus') return go('break');
    if (r.block + 1 < r.B) return go('focus', { block: r.block + 1 });
    if (r.j + 1 < r.journeys.length) return go('focus', { j: r.j + 1, block: 0 });
    return { ...r, over: true };
  }
  const forward = (r, now) => { for (let i = 0; i < 200 && !r.paused && !r.ended && !r.over && r.endAt <= now; i++) r = step(r); return r; };
  const place = r => r.j * 100 + r.block * 2 + (r.kind === 'break' ? 1 : 0);   // how far along, as one number

  // ---------- codes
  const make = () => [...crypto.getRandomValues(new Uint8Array(6))].map(n => ABC[n % ABC.length]).join('');
  const clean = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const valid = s => s.length === 6 && [...s].every(ch => ABC.includes(ch));

  // ---------- the connection. Nothing is loaded until someone opens a room.
  let fb = null, on = {}, offs = [], uid = '', code = '', host = '', people = {}, me = null, offset = 0, link = false, inside = false, claim = 0, offered = '';
  const fail = (why, text) => Object.assign(new Error(text), { why });
  const soon = p => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(fail('offline', 'Couldn’t reach the room. Check your connection and try again.')), WAIT); })]).finally(() => clearTimeout(t)); };
  const at = path => fb.ref(fb.db, `rooms/${code}${path ? '/' + path : ''}`);
  async function load() {
    if (!fb) {
      const [a, u, d] = await Promise.all(['app', 'auth', 'database'].map(m => import(`${SDK}${m}.js`)));
      const app = a.initializeApp(CONFIG), auth = u.getAuth(app), db = d.getDatabase(app);
      if (CONFIG.emulator) { u.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); d.connectDatabaseEmulator(db, '127.0.0.1', 9000); }
      fb = { ...d, db, sign: async () => (await u.signInAnonymously(auth)).user.uid };
      // Say goodbye when the page closes or the browser puts it to sleep. Otherwise the others wait until the server
      // notices, which can take minutes. Waking up joins the room again.
      const bye = () => fb.goOffline(db), back = () => { if (inside) fb.goOnline(db); };
      addEventListener('pagehide', bye); addEventListener('pageshow', e => { if (e.persisted) back(); }); document.addEventListener('freeze', bye); document.addEventListener('resume', back);
    }
    fb.goOnline(fb.db); uid = await fb.sign();
  }

  const oldest = () => Object.keys(people).sort((a, b) => (people[a].at - people[b].at) || (a < b ? -1 : 1));
  // The host is gone: wait in case it was only a reload, then the person who has been here longest takes over.
  function watch() {
    clearTimeout(claim); if (!inside || !link || !host || people[host] || !people[uid]) return;
    claim = setTimeout(() => { if (inside && link && !people[host]) fb.set(at('host'), uid).catch(watch); }, GRACE + oldest().indexOf(uid) * 2000);
  }
  function lost() { if (!inside) return; shut(); on.lost?.(); }
  function shut() { inside = link = false; clearTimeout(claim); offs.forEach(f => f()); offs = []; code = host = offered = ''; people = {}; me = null; if (fb) fb.goOffline(fb.db); }
  const appear = () => { const mine = at('people/' + uid); return fb.onDisconnect(mine).remove().then(() => inside && fb.set(mine, { ...me, at: me.at || fb.serverTimestamp() })).catch(lost); };

  // Without a code this opens a new room, with one it joins. `on` hears about every change after that.
  async function enter(o, hear) {
    if (inside) await leave(); on = hear; me = { name: o.name, task: o.task || '' };
    try {
      await soon(load());
      offs.push(fb.onValue(fb.ref(fb.db, '.info/serverTimeOffset'), s => { offset = s.val() || 0; if (inside) on.clock?.(); }));
      if (o.code) {
        code = o.code; const s = await soon(fb.get(at()).catch(e => { if (/permission/i.test(e.message)) return null; throw e; })), v = s && s.val();
        if (!v || !v.created) throw fail('missing', 'There’s no open room with that code. Check it with your friend.');
        host = v.host; people = v.people || {};
      } else for (let i = 0; ; i++) {
        code = make(); try { await soon(fb.update(at(), { created: fb.serverTimestamp(), host: uid, lobby: o.lobby, ['people/' + uid]: { ...me, at: fb.serverTimestamp() } })); host = uid; offered = JSON.stringify(o.lobby); break; } catch (e) { if (e.why || i > 1) throw e; }
      }
    } catch (e) { shut(); throw e.why ? e : fail('offline', 'Couldn’t reach the room. Check your connection and try again.'); }
    inside = true;
    const hears = (path, f) => offs.push(fb.onValue(at(path), s => inside && f(s.val()), lost));
    offs.push(fb.onValue(fb.ref(fb.db, '.info/connected'), s => { if (!inside) return; link = !!s.val(); if (link) appear(); on.link?.(link); watch(); }));
    hears('host', v => { const was = host; host = v || ''; watch(); on.host?.(host, was); });
    hears('people', v => { const was = people; people = v || {}; if (people[uid]) me.at = people[uid].at; else if (link && was[uid]) appear(); watch(); on.people?.(people, was); });
    hears('lobby', v => v && on.lobby?.(v)); hears('run', v => v && on.run?.(v));
    return code;
  }
  // The host hands the room to whoever has been there longest. The last one out closes it. This goes out at once and in
  // one piece, and the server's own clean-up stays on, so closing the page right after can't leave a host who isn't there.
  async function leave() {
    if (!inside) return; const heir = oldest().find(k => k !== uid), mine = 'people/' + uid, room = at(), own = host === uid; inside = false;
    const bye = own ? heir ? fb.update(room, { host: heir, [mine]: null }) : fb.remove(room) : fb.remove(fb.child(room, mine));
    await Promise.race([bye.catch(() => { }), new Promise(r => setTimeout(r, 2500))]); shut();
  }

  return {
    forward, place, clean, valid, enter, leave, setup: { CONFIG, SDK },
    get code() { return inside ? code : ''; }, get host() { return inside && host === uid; }, get guest() { return inside && host !== uid; }, get people() { return people; }, get uid() { return uid; }, get offset() { return offset; },
    get list() { return oldest().map(k => ({ ...people[k], me: k === uid, host: k === host })); }, get leader() { return people[host]?.name || ''; },
    now: () => Date.now() + offset,
    say(run) { if (inside && host === uid) fb.set(at('run'), run).catch(() => { }); },
    offer(lobby) { const s = JSON.stringify(lobby); if (inside && host === uid && s !== offered) { offered = s; fb.set(at('lobby'), lobby).catch(() => { offered = ''; }); } },
    tell(task) { if (inside && me.task !== task) { me.task = task; if (link) fb.set(at('people/' + uid + '/task'), task).catch(() => { }); } }
  };
})();
if (typeof module !== 'undefined') module.exports = Room;
