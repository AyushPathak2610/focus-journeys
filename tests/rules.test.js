// Who may read and write what, against the local emulator:
//   npx firebase-tools emulators:exec --only auth,database --project demo-focus "node --test tests/rules.test.js"
const test = require('node:test'), assert = require('node:assert/strict');

const BASE = 'http://127.0.0.1:9000', NS = 'demo-focus-default-rtdb', DAY = 86400000, NOW = { '.sv': 'timestamp' };
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = (uid, by = uid.startsWith('g-') ? 'google.com' : 'anonymous') => { const t = Math.floor(Date.now() / 1000); return `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ iss: 'https://securetoken.google.com/demo-focus', aud: 'demo-focus', sub: uid, user_id: uid, uid, iat: t, auth_time: t, exp: t + 3600, ...(by === 'anonymous' && { provider_id: by }), firebase: { sign_in_provider: by, identities: {} } })}.`; };
async function call(who, method, path, body) {
  const r = await fetch(`${BASE}/${path}.json?ns=${NS}${who && who !== 'owner' ? '&auth=' + token(who) : ''}`, { method, headers: who === 'owner' ? { Authorization: 'Bearer owner' } : {}, body: body === undefined ? undefined : JSON.stringify(body) });
  return { ok: r.ok, body: await r.json() };
}
const yes = async p => { const r = await p; assert.ok(r.ok, 'should be allowed: ' + JSON.stringify(r.body)); return r.body; };
const no = async p => { const r = await p; assert.ok(!r.ok, 'should be refused'); assert.match(JSON.stringify(r.body), /permission|denied/i); };

const lobby = { type: 'summit', seed: 1, blocks: 3, focus: 50, brk: 10, chain: 1 };
const run = { id: 'x', journeys: [{ type: 'summit', seed: 1 }], j: 0, B: 3, focus: 50, brk: 10, block: 0, kind: 'focus', span: 3000000, from: 0, began: 1, endAt: 2, paused: false, left: 0 };
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', fresh = () => Array.from({ length: 6 }, () => ABC[Math.random() * 31 | 0]).join('');
const person = name => ({ name, task: '', at: NOW });
const open = async (host = 'ann') => { const c = 'rooms/' + fresh(); await yes(call(host, 'PATCH', c, { created: NOW, host, lobby, ['people/' + host]: person('Ann') })); return c; };
const full = async () => { const c = await open(); await yes(call('bob', 'PUT', c + '/people/bob', person('Bob'))); return c; };

test('anyone signed in can open a room and read it by code', async () => { const c = await open(); assert.equal((await yes(call('bob', 'GET', c))).host, 'ann'); });
test('nobody can list the rooms, or read without signing in', async () => { const c = await open(); await no(call('bob', 'GET', 'rooms')); await no(call(null, 'GET', c)); });
test('a room that does not exist reads as empty', async () => assert.equal(await yes(call('bob', 'GET', 'rooms/' + fresh())), null));
test('an open room cannot be opened again by someone else', async () => { const c = await open(); await no(call('bob', 'PATCH', c, { created: NOW, host: 'bob', lobby, 'people/bob': person('Bob') })); });
test('odd codes are refused', async () => { for (const c of ['ABC', 'ABCDE0', 'abcdef']) await no(call('ann', 'PATCH', 'rooms/' + c, { created: NOW, host: 'ann', lobby, 'people/ann': person('Ann') })); });
test('only the host changes the timer and the lobby', async () => { const c = await full(); await yes(call('ann', 'PUT', c + '/run', run)); await yes(call('ann', 'PUT', c + '/lobby', { ...lobby, blocks: 4 })); await no(call('bob', 'PUT', c + '/run', { ...run, paused: true })); await no(call('bob', 'PUT', c + '/run/paused', true)); await no(call('bob', 'DELETE', c + '/run')); await no(call('bob', 'PUT', c + '/lobby', lobby)); });
test('ultra focus and skips can be told, as yes or no', async () => { const c = await open(); await yes(call('ann', 'PUT', c + '/run', { ...run, ultra: true, skipped: false })); await yes(call('ann', 'PUT', c + '/lobby', { ...lobby, ultra: true })); await no(call('ann', 'PUT', c + '/run', { ...run, ultra: 'x' })); await no(call('ann', 'PUT', c + '/run', { ...run, skipped: 1 })); await no(call('ann', 'PUT', c + '/lobby', { ...lobby, ultra: 1 })); });
test('people can only write themselves', async () => { const c = await full(); await no(call('bob', 'PUT', c + '/people/ann', person('Mean'))); await no(call('bob', 'DELETE', c + '/people/ann')); await yes(call('bob', 'PUT', c + '/people/bob/task', 'Essay')); await yes(call('bob', 'DELETE', c + '/people/bob')); });
test('names and tasks have limits', async () => { const c = await open(), p = c + '/people/bob'; await no(call('bob', 'PUT', p, person(''))); await no(call('bob', 'PUT', p, person('x'.repeat(25)))); await no(call('bob', 'PUT', p, { ...person('Bob'), task: 'x'.repeat(81) })); await no(call('bob', 'PUT', p, { ...person('Bob'), extra: 1 })); await no(call('bob', 'PUT', p, { ...person('Bob'), at: Date.now() + DAY })); });
test('nobody can join a room that is not there', async () => no(call('bob', 'PUT', `rooms/${fresh()}/people/bob`, person('Bob'))));
test('nobody takes over while the host is there', async () => { const c = await full(); await no(call('bob', 'PUT', c + '/host', 'bob')); await no(call('bob', 'PATCH', c, { host: 'bob', run })); });
test('someone in the room takes over once the host is gone', async () => { const c = await full(); await yes(call('ann', 'DELETE', c + '/people/ann')); await no(call('eve', 'PUT', c + '/host', 'eve')); await no(call('bob', 'PUT', c + '/host', 'eve')); await yes(call('bob', 'PUT', c + '/host', 'bob')); await yes(call('bob', 'PUT', c + '/run', run)); await no(call('ann', 'PUT', c + '/run', run)); });
test('a leaving host hands the room to someone who is in it', async () => { const c = await full(); await no(call('ann', 'PATCH', c, { host: 'eve', 'people/ann': null })); await yes(call('ann', 'PATCH', c, { host: 'bob', 'people/ann': null })); });
test('only the host closes the room', async () => { const c = await full(); await no(call('bob', 'DELETE', c)); await yes(call('ann', 'DELETE', c)); assert.equal(await yes(call('bob', 'GET', c)), null); });
test('timer values are checked', async () => { const c = await open(); for (const bad of [{ kind: 'party' }, { B: 99 }, { focus: 9999 }, { paused: 'yes' }, { extra: 1 }, { journeys: Array(7).fill({ type: 'rose', seed: 1 }) }, { journeys: [{ type: 'x'.repeat(30), seed: 1 }] }]) await no(call('ann', 'PUT', c + '/run', { ...run, ...bad })); });
test('a code stops working after a day', async () => { const c = await full(); await yes(call('owner', 'PUT', c + '/created', Date.now() - DAY - 1000)).catch(() => { }); const r = await call('owner', 'GET', c + '/created'); assert.ok(r.body < Date.now() - DAY, 'the emulator let us age the room'); await no(call('bob', 'GET', c)); await no(call('eve', 'PUT', c + '/people/eve', person('Eve'))); });
const got = { type: 'summit', seed: 1, B: 3, name: 'Mount Averil', min: 150, p: 1, at: 1 };
test('a collection is its owner’s alone, and needs a Google account', async () => { const u = 'g-' + fresh(), c = 'collections/' + u; await yes(call(u, 'PATCH', c, { abc123xyz: got, abc124xyz: { ...got, part: 'skipped', ultra: true } })); assert.deepEqual(Object.keys(await yes(call(u, 'GET', c))), ['abc123xyz', 'abc124xyz']); for (const who of ['bob', 'g-eve', null]) { await no(call(who, 'GET', c)); await no(call(who, 'PATCH', c, { abc125xyz: got })); await no(call(who, 'DELETE', c)); } await no(call(u, 'GET', 'collections')); await no(call('bob', 'PATCH', 'collections/bob', { abc123xyz: got })); await yes(call(u, 'DELETE', c)); assert.equal(await yes(call(u, 'GET', c)), null); });
test('only journeys fit in a collection', async () => { const u = 'g-' + fresh(), c = 'collections/' + u; for (const bad of [{ extra: 1 }, { name: 'x'.repeat(81) }, { p: 2 }, { min: -1 }, { ultra: 'x' }, { type: null }]) await no(call(u, 'PATCH', c, { abc123xyz: { ...got, ...bad } })); await no(call(u, 'PATCH', c, { 'Odd Key': got })); await no(call(u, 'PUT', c, 'text')); });
