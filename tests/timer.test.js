// The shared timer record, without a browser or a connection.  node --test tests/timer.test.js
const test = require('node:test'), assert = require('node:assert/strict');
const { forward, place, clean, valid } = require('../room.js');

const MIN = 60000, T0 = 1_800_000_000_000;
const run = more => ({ id: 'x', journeys: [{ type: 'summit', seed: 1 }], j: 0, B: 3, focus: 50, brk: 10, block: 0, kind: 'focus', span: 50 * MIN, from: 0, began: T0, endAt: T0 + 50 * MIN, paused: false, left: 0, ...more });
const after = (r, min) => forward(r, T0 + min * MIN);

test('stays put until the block is over', () => { const r = run(); assert.equal(after(r, 49.99), r); });
test('focus turns into a break exactly at the end time', () => { const r = after(run(), 50); assert.equal(r.kind, 'break'); assert.equal(r.block, 0); assert.equal(r.endAt, T0 + 60 * MIN); });
test('joining late lands in the right block, with no drift', () => { const r = after(run(), 137); assert.deepEqual([r.kind, r.block, r.began, r.endAt], ['focus', 2, T0 + 120 * MIN, T0 + 170 * MIN]); assert.equal(r.from, 2 / 3); });
test('is over after the last break', () => { assert.equal(after(run(), 179.9).over, undefined); assert.equal(after(run(), 180).over, true); });
test('goes on to the next journey in a row', () => { const r = after(run({ journeys: [{ type: 'summit', seed: 1 }, { type: 'rose', seed: 2 }] }), 185); assert.deepEqual([r.j, r.block, r.kind, r.over], [1, 0, 'focus', undefined]); assert.equal(r.began, T0 + 180 * MIN); });
test('the longest session there is can be worked out in one go', () => { const j = Array.from({ length: 6 }, (_, i) => ({ type: 'rose', seed: i })), r = run({ journeys: j, B: 12, focus: 5, brk: 1, span: 5 * MIN, endAt: T0 + 5 * MIN }); assert.equal(after(r, 6 * 12 * 6).over, true); const last = after(r, 6 * 12 * 6 - .5); assert.deepEqual([last.j, last.block, last.kind], [5, 11, 'break']); });
test('a pause stops everything', () => { const r = run({ paused: true, left: 12 * MIN }); assert.equal(after(r, 5000), r); });
test('five more minutes move every later block', () => { const r = after(run({ endAt: T0 + 55 * MIN }), 66); assert.deepEqual([r.kind, r.block, r.began], ['focus', 1, T0 + 65 * MIN]); });
test('an ended session stays ended', () => { const r = run({ ended: true }); assert.equal(after(r, 5000), r); });
test('two devices looking at different moments agree', () => { const early = after(run(), 61); assert.deepEqual(after(early, 125), after(run(), 125)); });
test('does not change the record it is given', () => { const r = Object.freeze(run()); after(r, 100); assert.equal(r.block, 0); });
test('place only ever goes up', () => { let was = -1; const r = run({ journeys: [{ type: 'summit', seed: 1 }, { type: 'rose', seed: 2 }] }); for (let m = 0; m < 360; m += 5) { const p = place(after(r, m)); assert.ok(p >= was); was = p; } });
test('codes can be typed any way', () => { assert.equal(clean(' k7m-2qx '), 'K7M2QX'); assert.ok(valid('K7M2QX')); assert.ok(!valid('K7M2Q')); assert.ok(!valid('K7M2Q0')); });
