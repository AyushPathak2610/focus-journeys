// Several browsers in one room. Needs playwright-core and an installed Chrome, plus these two running:
//   npx firebase-tools emulators:start --only auth,database --project demo-focus
//   python -m http.server 8000 --bind 127.0.0.1
// then  node --test tests/rooms.test.js        With LIVE=1 it uses the real room service instead of the emulator.
const { describe, test, before, after } = require('node:test'), assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

const SITE = process.env.SITE || 'http://127.0.0.1:8000/', SHOTS = process.env.SHOTS;
const ROOMS = process.env.LIVE ? null : { apiKey: 'demo', projectId: 'demo-focus', databaseURL: 'https://demo-focus-default-rtdb.firebaseio.com', emulator: true };
let browser; before(async () => { browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] }); }); after(() => browser.close());

// one person: their own storage, their own sign-in and, if asked, a clock that is wrong or a slow connection
async function person(t, { skew = 0, url = SITE, phone = false, sharp = false, slow = 0 } = {}) {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', deviceScaleFactor: sharp ? 2 : 1, permissions: ['clipboard-read', 'clipboard-write'], ...(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } }) }), errors = [], asked = [];
  await ctx.addInitScript(({ ROOMS, skew }) => { if (ROOMS) window.ROOMS = ROOMS; { const D = Date, now = () => D.now() + skew + (window.jump || 0); window.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(now()); } static now() { return now(); } }; } }, { ROOMS, skew });
  const page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message)); page.on('request', r => asked.push(r.url())); page.on('dialog', d => d.dismiss()); page.setDefaultTimeout(20000);
  t.after(async () => { await ctx.close(); assert.deepEqual(errors, [], 'no script errors'); });
  if (slow) await page.routeWebSocket(/\.ws\?/, ws => { const far = ws.connectToServer(); far.onMessage(m => setTimeout(() => ws.send(m), slow)); });   // answers from the room service take this long
  await page.goto(url); return { ctx, page, asked, skew };
}
const open = async (p, name) => { await p.page.click('#with'); await p.page.fill('#fName', name); await p.page.click('#fNew'); await p.page.waitForSelector('#lobby:not([hidden])'); return p.page.textContent('#code'); };
const join = async (p, name, code) => { if (!await p.page.isVisible('#friends')) await p.page.click('#with'); await p.page.fill('#fName', name); if (code) await p.page.fill('#fCode', code); await p.page.click('#fJoin'); await p.page.waitForSelector('#friends', { state: 'hidden' }); };
const set = (p, o) => p.page.evaluate(o => { Object.assign(__focus.S.set, o); __focus.view('setup'); }, o);
const look = p => p.page.evaluate(() => { const R = __focus.R; return { view: document.body.dataset.view, name: document.querySelector('#rName').textContent, clock: document.querySelector('#clock').textContent, ...(R && { type: R.type, seed: R.seed, B: R.B, block: R.block, kind: R.kind, paused: R.paused, sid: R.sid, j: R.j, done: R.done, left: R.paused ? R.left : R.endAt - Date.now(), p: __focus.c.p }) }; });
const until = async (what, f, ms = 15000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { if (last = await f()) return last; } catch (e) { last = e.message; } await new Promise(r => setTimeout(r, 100)); } assert.fail(`waited ${ms / 1000}s for: ${what} (${JSON.stringify(last)})`); };
const running = (...all) => Promise.all(all.map(p => until('the session to be on', async () => (await look(p)).view === 'run')));
async function together(...all) {   // same scene, same phase, clocks within a second
  const s = await Promise.all(all.map(look)), a = s[0]; for (const b of s) { for (const k of ['type', 'seed', 'B', 'block', 'kind', 'paused', 'sid', 'j', 'name']) assert.equal(b[k], a[k], k); assert.ok(Math.abs(a.left - b.left) < 1000, `clocks ${a.left - b.left} ms apart`); assert.ok(Math.abs(a.p - b.p) < .01, 'same point of the journey'); } return a;
}
const skip = async p => { await p.page.click('#skip'); if (await p.page.isVisible('#sure')) await p.page.click('#endYes'); };   // the first skip of a journey asks
const shelf = p => p.page.evaluate(() => __focus.S.hist.map(h => h.part || 'whole'));   // what became of each journey
const settle = () => new Promise(r => setTimeout(r, 700));
const shot = async (p, name) => { if (SHOTS) { await p.page.waitForTimeout(900); await p.page.screenshot({ path: `${SHOTS}/${name}.png` }); } };

describe('rooms', { concurrency: 3 }, () => {
  test('the host’s start, pause, extra time, skip and end reach everyone', async t => {
    const [ann, bob] = await Promise.all([person(t), person(t, { skew: 5 * 60000 })]), code = await open(ann, 'Ann'); assert.match(code, /^[A-HJKMNP-Z2-9]{6}$/);
    await ann.page.click('#invite'); const url = await ann.page.evaluate(() => navigator.clipboard.readText()); assert.equal(url, `${SITE}?room=${code}`);
    const cat = await person(t, { url }); await Promise.all([join(bob, 'Bob', ` ${code.slice(0, 3).toLowerCase()}-${code.slice(3)}`), join(cat, 'Cat')]);
    await until('three people on every list', async () => (await Promise.all([ann, bob, cat].map(p => p.page.locator('#who li').count()))).every(n => n === 3));
    assert.equal(await bob.page.isVisible('#start'), false); assert.match(await bob.page.textContent('#wait'), /Waiting for Ann/);
    await ann.page.click('#another'); await until('guests to see the new pick', async () => { const n = await Promise.all([ann, bob, cat].map(p => p.page.textContent('#sName'))); return n[0] === n[1] && n[1] === n[2]; });
    await ann.page.click('#start'); await running(ann, bob, cat); await settle(); const a = await together(ann, bob, cat); assert.equal(a.kind, 'focus');
    for (const k of ['#pause', '#skip', '#more']) assert.equal(await bob.page.isVisible(k), false, k); await bob.page.keyboard.press(' '); await settle(); assert.equal((await look(bob)).paused, false, 'a guest can’t pause');
    await ann.page.click('#pause'); await until('pause everywhere', async () => (await Promise.all([bob, cat].map(look))).every(s => s.paused)); await together(ann, bob, cat); assert.equal(await bob.page.textContent('#paused'), 'Paused by Ann');
    await ann.page.click('#pause'); await until('going again', async () => (await Promise.all([bob, cat].map(look))).every(s => !s.paused)); await together(ann, bob, cat);
    const l = (await look(ann)).left; await ann.page.click('#more'); await until('five more minutes', async () => (await Promise.all([bob, cat].map(look))).every(s => s.left > l + 280000)); await together(ann, bob, cat);
    await skip(ann); await until('the break', async () => (await Promise.all([bob, cat].map(look))).every(s => s.kind === 'break')); await together(ann, bob, cat);
    await skip(ann); await until('block two', async () => (await Promise.all([bob, cat].map(look))).every(s => s.kind === 'focus' && s.block === 1)); await together(ann, bob, cat);
    const dan = await person(t); await join(dan, 'Dan', code); await running(dan); await settle(); await together(ann, bob, cat, dan); assert.ok((await look(dan)).done < 1000, 'a latecomer isn’t credited for what they missed');
    await ann.page.click('#end'); assert.equal(await ann.page.textContent('#endYes'), 'End for everyone'); await ann.page.click('#endYes');
    await until('the end everywhere', async () => (await Promise.all([ann, bob, cat, dan].map(look))).every(s => s.view === 'done')); assert.equal(await ann.page.isVisible('#again'), true); assert.equal(await bob.page.isVisible('#again'), false);
    const next = p => p.page.textContent('#dNext'), was = await bob.page.textContent('#dName'); await until('the same journey up next', async () => await next(ann) === await next(bob)); assert.ok(!(await next(bob)).includes(was), 'and not the one just finished');
    await ann.page.click('#again'); await running(ann, bob, cat, dan); await settle(); const b = await together(ann, bob, cat, dan); assert.notEqual(b.sid, a.sid);
  });

  test('blocks, breaks and journeys in a row change by themselves, together', async t => {
    const [ann, bob] = await Promise.all([person(t), person(t, { skew: -90000 })]), code = await open(ann, 'Ann'); await set(ann, { focus: .05, brk: .04, blocks: 2, chain: 2 }); await join(bob, 'Bob', code);
    await ann.page.click('#start'); await running(ann, bob); const seen = [[], []], types = [new Set(), new Set()];
    await until('both to finish', async () => { const s = await Promise.all([ann, bob].map(look)); s.forEach((x, i) => { if (x.view !== 'run') return; const k = `${x.j}${x.block}${x.kind}`; if (seen[i][seen[i].length - 1] !== k) seen[i].push(k); types[i].add(x.type + x.seed); }); return s.every(x => x.view === 'done'); }, 50000);
    const all = ['00focus', '00break', '01focus', '01break', '10focus', '10break', '11focus', '11break']; assert.deepEqual(seen[0], all); assert.deepEqual(seen[1], all); assert.deepEqual([...types[1]], [...types[0]]); assert.equal(types[0].size, 2);
    for (const p of [ann, bob]) assert.deepEqual(await shelf(p), ['whole', 'whole'], 'both journeys are in the collection');
  });

  test('a reload goes back to the room, and the host stays host', async t => {
    const [ann, bob] = await Promise.all([person(t), person(t)]), code = await open(ann, 'Ann'); await join(bob, 'Bob', code); await bob.page.reload(); await until('Bob back in the lobby', () => bob.page.isVisible('#lobby'));
    await ann.page.click('#start'); await running(ann, bob); await ann.page.waitForTimeout(5600); const before = await look(bob);
    await Promise.all([ann.page.reload(), bob.page.reload()]); await until('both back in step', async () => { const s = await Promise.all([ann, bob].map(look)); return s.every(x => x.view === 'run' && !x.paused && x.sid === before.sid); }); await together(ann, bob);
    assert.equal(await ann.page.isVisible('#skip'), true); assert.equal(await bob.page.isVisible('#skip'), false); await skip(ann); await until('the break after a reload', async () => (await look(bob)).kind === 'break'); await together(ann, bob);
    const done = (await look(bob)).done; assert.ok(done > 4000 && done < 40000, `focus before the reload is kept (${done})`);
  });

  test('when the host disappears the room goes on, and the longest there takes over', async t => {
    const [ann, bob, cat] = await Promise.all([person(t), person(t), person(t)]), code = await open(ann, 'Ann'); await join(bob, 'Bob', code); await join(cat, 'Cat', code); await ann.page.click('#start'); await running(ann, bob, cat);
    await ann.page.close(); await settle(); await together(bob, cat); assert.equal(await bob.page.isVisible('#skip'), false, 'not straight away'); await until('Bob to become host', () => bob.page.isVisible('#skip'), 35000); assert.equal(await cat.page.isVisible('#skip'), false);
    await bob.page.click('#pause'); await until('Cat to follow Bob', async () => (await look(cat)).paused); await together(bob, cat);
  });

  test('a host who leaves and closes the page at once still hands the room over', async t => {
    const ann = await person(t, { slow: 400 }), [bob, cat] = await Promise.all([person(t), person(t)]), code = await open(ann, 'Ann'); await join(bob, 'Bob', code); await join(cat, 'Cat', code); await ann.page.click('#start'); await running(ann, bob, cat); await settle();
    await ann.page.click('#end'); await ann.page.evaluate(() => { document.querySelector('#endMe').click(); }); await ann.page.waitForTimeout(100); await ann.page.close();   // gone before the server can answer
    await until('Bob is host at once', () => bob.page.isVisible('#skip'), 3000); assert.equal(await cat.page.isVisible('#skip'), false); assert.equal(await cat.page.locator('#crew li').count(), 1, 'Ann is off the list');
    await bob.page.click('#pause'); await until('Cat to follow Bob', async () => (await look(cat)).paused); await together(bob, cat);
  });

  test('a host who just closes the page is replaced within a few seconds', async t => {
    const [ann, bob] = await Promise.all([person(t), person(t)]), code = await open(ann, 'Ann'); await join(bob, 'Bob', code); await ann.page.click('#start'); await running(ann, bob); await settle();
    await ann.page.close(); await until('Bob to become host', () => bob.page.isVisible('#skip'), 14000); assert.equal((await look(bob)).view, 'run'); await bob.page.click('#more');
  });

  // playwright keeps its pages awake, so the browser's signals are sent by hand
  test('a host whose tab is put to sleep is replaced, and comes back as a guest', async t => {
    const [ann, bob] = await Promise.all([person(t), person(t)]), code = await open(ann, 'Ann'); await join(bob, 'Bob', code); await ann.page.click('#start'); await running(ann, bob); await settle();
    const tab = signal => ann.page.evaluate(s => { document.dispatchEvent(new Event(s)); }, signal); await tab('freeze'); await until('Bob to become host', () => bob.page.isVisible('#skip'), 14000); await bob.page.click('#pause');
    await tab('resume'); await until('Ann back, following Bob', async () => (await look(ann)).paused && !await ann.page.isVisible('#skip')); await until('both on the list', async () => await bob.page.locator('#crew li').count() === 1); await together(ann, bob);
  });

  test('a dropped connection doesn’t stop the timer, and catches up after', async t => {
    const [ann, bob] = await Promise.all([person(t), person(t)]), code = await open(ann, 'Ann'); await join(bob, 'Bob', code); await ann.page.click('#start'); await running(ann, bob); await settle();
    const cut = on => bob.page.evaluate(async on => { const d = await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js'); on ? d.goOffline(d.getDatabase()) : d.goOnline(d.getDatabase()); }, on);
    await cut(true); await until('a word about it', async () => /Connection lost/.test(await bob.page.textContent('#note'))); const l = (await look(bob)).left; await skip(ann); await skip(ann); await ann.page.click('#pause'); await settle();
    const b = await look(bob); assert.ok(b.left < l - 500 && !b.paused, 'still counting'); await cut(false); await until('Bob to catch up', async () => { const s = await look(bob); return s.paused && s.block === 1; }); await together(ann, bob);
  });

  test('a laptop that slept rejoins where the others are, and sleep isn’t focus', async t => {
    const [ann, bob] = await Promise.all([person(t), person(t)]), code = await open(ann, 'Ann'); await join(bob, 'Bob', code); await ann.page.click('#start'); await running(ann, bob); await settle();
    await bob.page.evaluate(() => { window.jump = 75 * 60000; }); await until('block two', async () => { const s = await look(bob); return s.block === 1 && s.kind === 'focus'; }); const s = await look(bob); assert.equal(s.paused, false); assert.ok(s.done < 15000, `credited ${s.done} ms`); assert.ok(Math.abs(s.left - 35 * 60000) < 15000);
  });

  test('leaving: a guest, then the host, and what a wrong code says', async t => {
    const [ann, bob, cat] = await Promise.all([person(t), person(t), person(t)]), code = await open(ann, 'Ann');
    await cat.page.click('#with'); await cat.page.fill('#fName', 'Cat'); await cat.page.fill('#fCode', 'ABC'); await cat.page.click('#fJoin'); assert.match(await cat.page.textContent('#fErr'), /six/); await cat.page.fill('#fCode', 'ZZZZZZ'); await cat.page.click('#fJoin'); await until('an answer', async () => /no open room/.test(await cat.page.textContent('#fErr')));
    await cat.page.fill('#fCode', code); await cat.page.click('#fJoin'); await until('Cat in', () => cat.page.isVisible('#lobby')); await join(bob, '<img src=x onerror=boom()>', code); await until('the odd name as plain text', async () => (await ann.page.textContent('#who')).includes('<img src=x')); assert.equal(await ann.page.locator('#who img').count(), 0);
    await ann.page.click('#start'); await running(ann, bob, cat); await cat.page.click('#end'); assert.equal(await cat.page.textContent('#endYes'), 'Leave now'); await cat.page.click('#endYes'); await until('Cat out', async () => (await look(cat)).view === 'done'); assert.equal(await cat.page.isVisible('#again'), true); await until('one fewer', async () => await ann.page.locator('#crew li').count() === 1);
    await ann.page.click('#end'); await ann.page.click('#endMe'); await until('Bob is host at once', () => bob.page.isVisible('#skip'), 6000); assert.equal((await look(bob)).view, 'run'); assert.equal((await look(ann)).view, 'done'); assert.ok(!ann.page.url().includes('room='));
  });

  test('solo is as it was, and never contacts the room service', async t => {
    const p = await person(t), v = p.page; assert.equal(await v.getAttribute('#solo', 'aria-pressed'), 'true'); assert.equal(await v.isVisible('#lobby'), false); await v.fill('#task', 'Essay'); await v.click('#start'); await running(p); assert.equal(await v.isVisible('#crew'), false); assert.equal(await v.isVisible('#hear'), false); assert.match(await v.textContent('#rTask'), /Essay/);
    const l = (await look(p)).left; await v.waitForTimeout(1500); const gone = l - (await look(p)).left; assert.ok(gone > 1200 && gone < 2500); await v.keyboard.press(' '); assert.equal((await look(p)).paused, true); await v.click('#pause'); await until('resumed', async () => !(await look(p)).paused); await v.click('#more'); assert.ok((await look(p)).left > l + 290000);
    await skip(p); assert.equal((await look(p)).kind, 'break'); await skip(p); assert.deepEqual([(await look(p)).kind, (await look(p)).block], ['focus', 1]); await v.reload(); assert.equal((await look(p)).paused, true); assert.match(await v.textContent('#paused'), /Picked up where you left off/); await v.click('#pause'); await until('resumed after a reload', async () => !(await look(p)).paused);
    await v.click('#end'); assert.equal(await v.textContent('#endYes'), 'End now'); assert.equal(await v.isVisible('#endMe'), false); await v.click('#endYes'); assert.equal((await look(p)).view, 'done'); assert.deepEqual(await shelf(p), ['early']); assert.match(await v.textContent('#dSum'), /stopped before the end/); await v.click('#again'); await running(p);
    assert.deepEqual(p.asked.filter(u => /firebase|:9000|:9099/.test(u)), []);
  });

  test('only a whole journey goes into the collection, and skipping asks first', async t => {
    const p = await person(t), v = p.page; await set(p, { focus: .08, brk: .05, blocks: 2 }); assert.match(await v.textContent('#openShelf'), /empty/); await v.click('#start'); await running(p); await until('the end', async () => (await look(p)).view === 'done', 25000);
    assert.deepEqual(await shelf(p), ['whole']); assert.match(await v.textContent('#dSum'), /It’s in your collection/); await set(p, { focus: 50, brk: 10, blocks: 1 }); assert.match(await v.textContent('#openShelf'), /1 finished/); await v.click('#start'); await running(p);
    await v.click('#skip'); assert.match(await v.textContent('#ask'), /won’t go into your collection/); assert.equal((await look(p)).kind, 'focus', 'not skipped yet'); await v.click('#endNo'); assert.equal(await v.isVisible('#skip'), true); await skip(p); assert.equal((await look(p)).kind, 'break'); assert.deepEqual(await shelf(p), ['whole', 'skipped']);
    await v.click('#skip'); assert.equal((await look(p)).view, 'done', 'nothing left to lose, so no question'); assert.match(await v.textContent('#dSum'), /skipped/); await v.click('#dShelf'); assert.equal(await v.locator('#cards .card').count(), 1);
  });

  test('the collection is an album: one card a kind, and behind it every time', async t => {
    const p = await person(t), v = p.page, one = (id, type, name, more) => ({ id, type, seed: 7 + id.length, B: 3, name, min: 150, p: 1, at: Date.now() - id.charCodeAt(0) * 36e5, ...more }); await v.evaluate(h => { __focus.S.hist = h; __focus.view('setup'); }, [one('d', 'train', 'Pell Bay to Quillon'), one('c', 'summit', 'Mount Averil'), one('b', 'summit', 'Wren Peak', { B: 1, min: 25, ultra: true }), one('a', 'summit', 'Mount Averil', { part: 'skipped' })]);
    await v.click('#openShelf'); const cards = () => v.locator('#cards .card').allInnerTexts(); assert.deepEqual((await cards()).map(s => s.replace(/\s+/g, ' ')).map(s => s.replace(/, \w+ \d+$|, \d+ \w+$/, '')), ['×2 Climb a mountain 2 times, 2 h 55 min', 'Ride the mountain railway Pell Bay to Quillon']); assert.equal(await v.isVisible('#back'), false); assert.equal(await v.isVisible('#keep'), true);
    await v.click('#cards .many'); assert.equal(await v.textContent('#shelfT'), 'Climb a mountain'); const each = await cards(); assert.equal(each.length, 2); assert.match(each[0], /Wren Peak[^]*1 block, 25 min, ultra focus/); assert.match(each[1], /Mount Averil[^]*3 blocks, 2 h 30 min$/); assert.equal(await v.isVisible('#keep'), false);
    await v.keyboard.press('Enter'); assert.equal(await v.textContent('#shelfT'), 'My collection', 'Back has the focus'); assert.equal(await v.evaluate(() => document.activeElement.dataset.type), 'summit', 'and it returns to the card'); await v.click('#cards .many'); await v.click('#shelf [data-close]'); await v.click('#openShelf'); assert.equal(await v.textContent('#shelfT'), 'My collection', 'it opens at the front again'); await v.click('#shelf [data-close]'); await v.click('#choose'); assert.equal(await v.isVisible('#back'), false); assert.equal(await v.locator('#cards .card').count(), 24);
  });

  test('ultra focus: no pause, no skip, and the clock goes on without the page', async t => {
    const p = await person(t), v = p.page; assert.equal(await v.getAttribute('#ultra', 'aria-checked'), 'false', 'off unless you ask for it'); await v.click('#ultra'); assert.equal(await v.getAttribute('#ultra', 'aria-checked'), 'true'); assert.equal(await v.textContent('#start'), 'Start ultra focus');
    await v.evaluate(() => { Object.assign(__focus.S.set, { focus: 50, brk: 10, blocks: 2 }); }); await v.click('#start'); await running(p); assert.match(await v.textContent('#phase'), /^Ultra focus 1 of 2/); for (const [k, on] of [['#pause', false], ['#skip', false], ['#more', true], ['#rMute', true], ['#end', true], ['#rInvite', false]]) assert.equal(await v.isVisible(k), on, k);
    await v.keyboard.press(' '); assert.equal((await look(p)).paused, false, 'nor with the space bar'); await v.waitForTimeout(5400); const before = (await look(p)).left; await v.reload(); await running(p); const after = await look(p); assert.equal(after.paused, false, 'a reload doesn’t pause it'); assert.ok(after.left < before && after.left > before - 8000);
    await v.evaluate(() => { window.jump = 52 * 60000; }); await until('the break', async () => (await look(p)).kind === 'break'); assert.equal((await look(p)).paused, false, 'nor does a laptop asleep'); assert.equal(await v.isVisible('#more'), false, 'no longer breaks'); await v.evaluate(() => { window.jump = 125 * 60000; }); await until('the end', async () => (await look(p)).view === 'done'); assert.deepEqual(await shelf(p), ['away'], 'but sleeping through it doesn’t earn it');
    await set(p, { focus: .05, brk: .05, blocks: 1 }); await v.click('#start'); await running(p); await until('a whole one', async () => (await look(p)).view === 'done'); assert.deepEqual(await shelf(p), ['away', 'whole']); await v.click('#dShelf'); await v.click('#cards .card'); assert.match(await v.textContent('#cards'), /ultra focus/);
  });

  test('friends can be invited while it runs, but that journey isn’t theirs', async t => {
    const [ann, bob, dan] = await Promise.all([person(t), person(t), person(t)]), code = await open(ann, 'Ann'); await join(bob, 'Bob', code); await set(ann, { focus: .12, brk: .1, blocks: 2, chain: 2 }); await ann.page.click('#start'); await running(ann, bob);
    assert.equal(await bob.page.isVisible('#rInvite'), true, 'guests can invite too'); await ann.page.click('#rInvite'); assert.equal(await ann.page.evaluate(() => navigator.clipboard.readText()), `${SITE}?room=${code}`); await dan.page.goto(`${SITE}?room=${code}`);
    await until('the first break', async () => (await look(ann)).kind === 'break'); await join(dan, 'Dan'); await running(dan); assert.match(await dan.page.textContent('#note'), /joined partway/); const [a, d] = await Promise.all([ann, dan].map(look)); assert.deepEqual([d.sid, d.name], [a.sid, a.name], 'in the same journey');
    await until('all done', async () => (await Promise.all([ann, bob, dan].map(look))).every(s => s.view === 'done'), 60000); assert.deepEqual(await shelf(ann), ['whole', 'whole']); assert.deepEqual(await shelf(bob), ['whole', 'whole']); assert.deepEqual(await shelf(dan), ['late', 'whole'], 'the next one is');
  });

  test('a skip or ultra focus by the host counts for the whole room', async t => {
    const [ann, bob] = await Promise.all([person(t), person(t)]), code = await open(ann, 'Ann'); await join(bob, 'Bob', code); assert.equal(await bob.page.isVisible('#ultra'), false); await set(ann, { focus: 50, brk: 10, blocks: 1 }); await ann.page.click('#start'); await running(ann, bob);
    await ann.page.click('#skip'); assert.match(await ann.page.textContent('#ask'), /nobody in the room/); await ann.page.click('#endYes'); await until('the break', async () => (await look(bob)).kind === 'break'); assert.match(await bob.page.textContent('#note'), /Ann skipped ahead/); await skip(ann); await until('both done', async () => (await Promise.all([ann, bob].map(look))).every(s => s.view === 'done')); assert.deepEqual(await shelf(ann), ['skipped']); assert.deepEqual(await shelf(bob), ['skipped']);
    await ann.page.click('#toSetup'); await bob.page.click('#toSetup'); await ann.page.click('#ultra'); await until('Bob to see it coming', async () => /no pausing or skipping/.test(await bob.page.textContent('#total'))); await ann.page.click('#start'); await running(ann, bob); assert.match(await bob.page.textContent('#phase'), /^Ultra focus/); assert.equal(await ann.page.isVisible('#pause'), false);
    await ann.page.click('#end'); await ann.page.click('#endMe'); await until('Bob is host', () => bob.page.isVisible('#more'), 6000); assert.equal(await bob.page.isVisible('#skip'), false, 'a new host can’t skip either'); await bob.page.click('#more'); await settle(); assert.equal((await look(bob)).paused, false);
  });

  test('the guide and the credits open from the start screen and close again', async t => {
    const p = await person(t), v = p.page; await v.click('#openHelp'); assert.equal(await v.textContent('#help h2'), 'How it works'); assert.equal(await v.isVisible('#help'), true); await v.click('#help [data-close]'); assert.equal(await v.isVisible('#help'), false); await v.click('#openHelp'); await v.keyboard.press('Escape'); assert.equal(await v.isVisible('#help'), false);
    await v.click('#openAbout'); assert.equal(await v.isVisible('#about'), true); for (const l of await v.locator('#about a').all()) { assert.match(await l.getAttribute('href'), /^(https:|privacy\.html$)/); assert.equal(await l.getAttribute('target'), '_blank'); } assert.equal(await v.locator('#about a').first().getAttribute('href'), 'https://github.com/AyushPathak2610/focus-journeys'); await v.click('#about summary'); assert.equal(await v.isVisible('#about details a'), true); await v.click('#about [data-close]'); await v.click('#start'); await running(p); assert.equal(await v.isVisible('#openAbout'), false, 'out of the way while you focus');
  });

  test('mute leaves only the bells, when a break starts and when it ends', async t => {
    const p = await person(t), v = p.page; await v.click('#mute'); assert.equal(await v.getAttribute('#mute', 'aria-pressed'), 'true'); await set(p, { focus: .1, brk: .1, blocks: 1 });
    await v.evaluate(async () => { await Snd.start(); const a = Snd.ctx.createAnalyser(), d = new Float32Array(a.fftSize = 4096); Snd.nodes.out.connect(a); window.heard = []; setInterval(() => { a.getFloatTimeDomainData(d); heard.push([Date.now(), Math.max(...d.map(Math.abs)), document.body.dataset.view + (__focus.R?.kind || '')]); }, 60); });
    const loud = (from, to = Infinity) => v.evaluate(([from, to]) => Math.max(0, ...heard.filter(h => h[0] >= from && h[0] < to).map(h => h[1])), [from, to]), first = where => v.evaluate(w => heard.find(h => h[2] === w)?.[0], where);
    await v.click('#start'); await until('the end', async () => (await look(p)).view === 'done', 25000); await v.waitForTimeout(1200); const focus = await first('runfocus'), rest = await first('runbreak'), done = await first('done');
    assert.ok(await loud(focus, rest - 80) < .001, 'quiet from the start'); assert.ok(await loud(rest, rest + 1500) > .05, 'a bell when the break starts'); assert.ok(await loud(done, done + 1100) > .05, 'a bell when it ends');
    await v.click('#again'); await running(p); await v.click('#rMute'); assert.equal(await v.textContent('#rMute'), 'Mute'); await v.waitForTimeout(2500); const now = await v.evaluate(() => Date.now()); await v.waitForTimeout(600); assert.ok(await loud(now) > .02, 'the background is back'); await v.keyboard.press('Escape'); await v.reload(); assert.equal(await v.getAttribute('#mute', 'aria-pressed'), 'false', 'remembered');
  });

  test('the ear beat starts at 15 Hz, and a 14 picked by hand stays', async t => {
    const p = await person(t), v = p.page, beat = () => v.evaluate(() => [__focus.S.set.beat, Snd.user.beat, +document.querySelector('#beat').value]); assert.deepEqual(await beat(), [15, 15, 15], 'new');
    await v.evaluate(async () => { await Snd.start(); }); await v.waitForTimeout(300); assert.equal(Math.round(await v.evaluate(() => Snd.nodes.osc[1].frequency.value - Snd.nodes.osc[0].frequency.value)), 15, 'what plays');
    await v.evaluate(() => { localStorage.setItem('focus-journeys-v1', JSON.stringify({ set: { beat: 14, vol: 30 } })); }); await v.reload(); assert.deepEqual(await beat(), [15, 15, 15], 'saved before the change'); assert.equal(await v.evaluate(() => __focus.S.set.vol), 30, 'the rest is kept');
    await v.click('#openSound'); await v.selectOption('#beat', '14'); await v.reload(); assert.deepEqual(await beat(), [14, 14, 14], 'picked by hand');
  });

  test('the marker is whole on a sharp screen', async t => {
    const p = await person(t, { sharp: true }); await p.page.evaluate(() => __focus.fake('summit', 11, .34, false)); await until('a square marker, 200 wide', async () => await p.page.evaluate(() => { const m = document.querySelector('#me'); return [m.width, m.height, m.offsetWidth, m.offsetHeight].join(); }) === '300,300,200,200', 6000);
  });

  test('looks right, wide and on a phone', { skip: !SHOTS }, async t => {
    const [ann, bob] = await Promise.all([person(t), person(t, { phone: true })]); await shot(ann, '1-solo'); await shot(bob, '1-solo-phone'); for (const [p, n] of [[ann, '1-help'], [bob, '1-help-phone']]) { await p.page.click('#openHelp'); await shot(p, n); await p.page.click('#help [data-close]'); await p.page.click('#openAbout'); await shot(p, n.replace('help', 'about')); await p.page.click('#about summary'); await p.page.evaluate(() => document.querySelector('#about summary').scrollIntoView()); await shot(p, n.replace('help', 'about-open')); await p.page.click('#about [data-close]'); } await ann.page.fill('#task', 'Finish the history essay'); await ann.page.click('#with'); await shot(ann, '2-dialog'); await ann.page.click('#friends [data-close]'); const code = await open(ann, 'Ann');
    await bob.page.goto(`${SITE}?room=${code}`); await shot(bob, '2-invite-phone'); await join(bob, 'Bob'); await settle(); await shot(ann, '3-lobby-host'); await shot(bob, '3-lobby-guest-phone'); await ann.page.click('#start'); await running(ann, bob); await shot(ann, '4-run-host'); await ann.page.click('#rSound'); await shot(ann, '4-settings'); await ann.page.click('#sound [data-close]'); await shot(bob, '4-run-guest-phone'); await ann.page.click('#end'); await shot(ann, '5-end-host'); await ann.page.click('#endYes'); await until('done', async () => (await look(bob)).view === 'done'); await shot(bob, '6-done-guest-phone');
  });
});
