// Keeping a collection in a Google account. Needs the same as rooms.test.js: the web server, the emulators and playwright-core.
// The auth emulator stands in for Google's window.
const { describe, test, before, after } = require('node:test'), assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

const SITE = process.env.SITE || 'http://127.0.0.1:8000/', ROOMS = { apiKey: 'demo', projectId: 'demo-focus', authDomain: 'demo-focus.firebaseapp.com', databaseURL: 'https://demo-focus-default-rtdb.firebaseio.com', emulator: true };
let browser; before(async () => { browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] }); }); after(() => browser.close());
const until = async (what, f, ms = 15000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { if (last = await f()) return last; } catch (e) { last = e.message; } await new Promise(r => setTimeout(r, 100)); } assert.fail(`waited ${ms / 1000}s for: ${what} (${JSON.stringify(last)})`); };

const journey = (id, name, more) => ({ id, type: 'summit', seed: 7, B: 3, name, min: 150, p: 1, at: Date.now(), ...more });
async function device(t, hist = []) {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 800 } }), errors = [], asked = [];
  await ctx.addInitScript(({ ROOMS, hist }) => { window.ROOMS = ROOMS; if (location.port === '8000' && !localStorage.getItem('focus-journeys-v1')) localStorage.setItem('focus-journeys-v1', JSON.stringify({ hist })); }, { ROOMS, hist });
  const page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message)); page.on('request', r => asked.push(r.url())); page.setDefaultTimeout(20000);
  t.after(async () => { await ctx.close(); assert.deepEqual(errors, [], 'no script errors'); }); await page.goto(SITE); return { ctx, page, asked };
}
const email = () => `test${Math.random().toString(36).slice(2, 9)}@example.com`, names = d => d.page.evaluate(() => __focus.S.hist.map(h => h.name).sort()), says = d => d.page.textContent('#keepSay');
const shelf = async d => { if (!await d.page.isVisible('#shelf')) await d.page.click('#openShelf'); };
async function signIn(d, who) {
  await shelf(d); await d.page.waitForTimeout(1200); const [w] = await Promise.all([d.page.waitForEvent('popup'), d.page.click('#google')]); await w.waitForLoadState();
  const known = w.locator('.js-reuse-account', { hasText: who }); if (await known.count()) await known.first().click(); else { await w.click('#add-account-button'); await w.fill('#email-input', who); await w.click('#sign-in'); }
  await until('signed in', async () => (await says(d)).includes(who));
}

describe('account', { concurrency: 2 }, () => {
  test('two devices end up with the same collection, and signing out leaves it in the account', async t => {
    const who = email(), a = await device(t, [journey('aaa111aaa', 'Mount One'), journey('aaa222aaa', 'Half a mountain', { part: 'early', p: .4 })]), b = await device(t, [journey('bbb111bbb', 'Mount Two', { ultra: true })]);
    await shelf(a); assert.match(await says(a), /only in this browser/); await signIn(a, who); await signIn(b, who); await until('both on the second', async () => (await names(b)).join() === 'Half a mountain,Mount One,Mount Two'); assert.match(await b.page.textContent('#cards .card'), /×2[^]*2 times/, 'the unfinished one only counts as time');
    await a.page.reload(); await until('both on the first after a reload', async () => (await names(a)).length === 3);
    await a.page.evaluate(() => { Object.assign(__focus.S.set, { focus: .05, brk: .05, blocks: 1 }); __focus.view('setup'); }); await a.page.click('#start'); await until('a new one here', async () => (await names(a)).length === 4, 30000); await b.page.click('#shelf [data-close]'); await b.page.click('#openShelf'); await until('and there', async () => (await names(b)).length === 4);
    await b.page.click('#keepOut'); await until('signed out', async () => /Signed out/.test(await says(b))); assert.deepEqual(await names(b), [], 'gone from this browser'); await b.page.reload(); await shelf(b); assert.equal(await b.page.isVisible('#google'), true); await signIn(b, who); await until('all back', async () => (await names(b)).length === 4);
  });

  test('deleting takes it out of the account and leaves this browser’s copy', async t => {
    const who = email(), a = await device(t, [journey('ccc111ccc', 'Mount Three')]), other = await device(t); await signIn(a, who); await signIn(other, who); await until('on both', async () => (await names(other)).length === 1); await a.page.click('#keepDel'); assert.match(await says(a), /Delete your saved collection/); await a.page.click('#keepNo'); assert.match(await says(a), /Saved in/); await a.page.click('#keepDel'); await a.page.click('#keepYes');
    await until('deleted', async () => /^Deleted/.test(await says(a))); assert.deepEqual(await names(a), ['Mount Three']); await other.page.click('#shelf [data-close]'); await shelf(other); await until('the other one to notice', async () => /signed out/.test(await says(other))); assert.deepEqual(await names(other), ['Mount Three'], 'with its own copy'); const b = await device(t); await signIn(b, who); await b.page.waitForTimeout(800); assert.deepEqual(await names(b), [], 'a fresh start with the same address');
  });

  test('nothing is loaded unless asked, and closing Google’s window or losing the connection does no harm', async t => {
    const a = await device(t, [journey('ddd111ddd', 'Mount Four')]), v = a.page; await v.waitForTimeout(2600); assert.deepEqual(a.asked.filter(u => /firebasejs|:9000|:9099/.test(u)), []);
    await shelf(a); await v.waitForTimeout(1200); const [w] = await Promise.all([v.waitForEvent('popup'), v.click('#google')]); await w.close(); await until('back to the offer', async () => await v.isEnabled('#google') && /only in this browser/.test(await says(a)), 20000);
    const who = email(); await signIn(a, who); await a.ctx.route('**/collections/**', r => r.abort()); await v.click('#keepOut'); await until('it to say no', async () => /didn’t work/.test(await says(a))); assert.deepEqual(await names(a), ['Mount Four'], 'never removed before it is saved'); await v.evaluate(() => { __focus.S.hist.push({ ...__focus.S.hist[0], id: 'ddd222ddd', name: 'Mount Five' }); });
    await a.ctx.unroute('**/collections/**'); await v.evaluate(() => { dispatchEvent(new Event('online')); }); await until('saved after all', async () => /Saved in/.test(await says(a))); const b = await device(t); await signIn(b, who); await until('all of it', async () => (await names(b)).join() === 'Mount Five,Mount Four');
  });

  test('rooms stay nameless when you are signed in', async t => {
    const a = await device(t, [journey('eee111eee', 'Mount Six')]), who = email(); await signIn(a, who); await a.page.click('#shelf [data-close]'); await a.page.click('#with'); await a.page.fill('#fName', 'Ann'); await a.page.click('#fNew'); await a.page.waitForSelector('#lobby:not([hidden])');
    assert.ok(!JSON.stringify(await a.page.evaluate(() => Room.people)).includes(who)); await a.page.evaluate(() => Room.leave()); await a.page.reload(); await shelf(a); await a.page.waitForTimeout(3500); assert.ok((await says(a)).includes(who), 'still signed in once it has looked'); assert.equal(await a.page.evaluate(() => __focus.S.account), who);
  });
});
