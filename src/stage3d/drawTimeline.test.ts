import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_DISPLAYED,
  ORBIT_RADIUS,
  TAG_HEIGHT,
  TAG_WIDTH,
  orbitPosition,
  revealLayout,
  sampleDraw,
  selectRoster,
  tagScale,
  tickIntervalMs,
} from './drawTimeline.ts';

const people = (n: number, prefix = 'p') =>
  Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}` }));

test('sampleDraw starts calm, peaks mid-draw and fully converges at the end', () => {
  assert.equal(sampleDraw(0).energy, 0);
  assert.equal(sampleDraw(0).converge, 0);
  assert.equal(sampleDraw(0.5).energy, 1);
  assert.equal(sampleDraw(0.5).converge, 0);
  assert.equal(sampleDraw(1).converge, 1);
  assert.ok(sampleDraw(1).energy < 0.5);
});

test('sampleDraw converge never moves backwards and clamps out-of-range time', () => {
  let previous = 0;
  for (let i = 0; i <= 100; i++) {
    const { energy, converge } = sampleDraw(i / 100);
    assert.ok(converge >= previous);
    assert.ok(energy >= 0 && energy <= 1);
    previous = converge;
  }
  assert.deepEqual(sampleDraw(-1), sampleDraw(0));
  assert.deepEqual(sampleDraw(2), sampleDraw(1));
});

test('tickIntervalMs speeds up with energy', () => {
  assert.ok(tickIntervalMs(1) < tickIntervalMs(0));
  assert.ok(tickIntervalMs(5) > 0);
});

test('selectRoster always shows every winner, even ones beyond the display cap', () => {
  const eligible = people(200);
  const winners = [eligible[150], eligible[3], eligible[199]];
  const roster = selectRoster(eligible, winners);
  assert.equal(roster.length, 200);
  assert.equal(new Set(roster.map((p) => p.id)).size, 200);
  for (const winner of winners) assert.ok(roster.includes(winner));
  const capped = selectRoster(people(MAX_DISPLAYED + 50), [eligible[3]]);
  assert.equal(capped.length, MAX_DISPLAYED);
});

test('tagScale keeps a small roster full size and shrinks a crowd', () => {
  assert.equal(tagScale(1), 1);
  assert.equal(tagScale(30), 1);
  assert.ok(tagScale(100) < tagScale(50));
  assert.ok(tagScale(100) > tagScale(MAX_DISPLAYED) - 1e-9);
  assert.ok(tagScale(MAX_DISPLAYED) > 0.3);
});

test('selectRoster handles small pools, no winners and more winners than slots', () => {
  assert.deepEqual(selectRoster([], []), []);
  assert.equal(selectRoster(people(5), []).length, 5);
  const eligible = people(10);
  assert.equal(selectRoster(eligible, eligible).length, 10);
  const many = people(MAX_DISPLAYED + 20);
  const roster = selectRoster(many, many);
  assert.equal(roster.length, MAX_DISPLAYED);
  assert.ok(roster.every(Boolean));
});

test('selectRoster spreads winners instead of clustering them', () => {
  const eligible = people(60);
  const roster = selectRoster(eligible, eligible.slice(0, 3), 60);
  const slots = eligible.slice(0, 3).map((w) => roster.indexOf(w));
  assert.deepEqual(slots, [10, 30, 50]);
});

test('orbitPosition keeps every slot on or inside the orbit shell', () => {
  for (const squeeze of [0, 0.5, 1]) {
    for (let i = 0; i < MAX_DISPLAYED; i++) {
      for (const angle of [0, 1.7, 42, 900]) {
        const [x, y, z] = orbitPosition(i, MAX_DISPLAYED, angle, squeeze);
        assert.ok(Math.hypot(x, y, z) <= ORBIT_RADIUS + 1e-9);
      }
    }
  }
});

test('orbitPosition squeeze pulls slots toward the vortex axis', () => {
  const loose = orbitPosition(7, 20, 3, 0);
  const tight = orbitPosition(7, 20, 3, 1);
  assert.ok(Math.hypot(tight[0], tight[2]) < Math.hypot(loose[0], loose[2]));
  assert.equal(tight[1], loose[1]);
});

test('revealLayout places every winner inside the reveal area without overlap', () => {
  for (const count of [1, 2, 3, 5, 10, 20, 37, 60, 100]) {
    const { scale, offsets } = revealLayout(count);
    assert.equal(offsets.length, count);
    const halfW = (TAG_WIDTH * scale) / 2;
    const halfH = (TAG_HEIGHT * scale) / 2;
    for (const [x, y] of offsets) {
      assert.ok(Math.abs(x) + halfW <= 1.7 + 1e-9, `count ${count} overflows width`);
      assert.ok(Math.abs(y) + halfH <= 0.85 + 1e-9, `count ${count} overflows height`);
    }
    for (let a = 0; a < count; a++) {
      for (let b = a + 1; b < count; b++) {
        const dx = Math.abs(offsets[a][0] - offsets[b][0]);
        const dy = Math.abs(offsets[a][1] - offsets[b][1]);
        assert.ok(dx >= halfW * 2 - 1e-9 || dy >= halfH * 2 - 1e-9, `count ${count} overlaps`);
      }
    }
  }
});

test('revealLayout centres the grid and gives a lone winner the largest tag', () => {
  assert.deepEqual(revealLayout(0), { scale: 1, offsets: [], links: [] });
  assert.deepEqual(revealLayout(1).offsets, [[0, 0]]);
  assert.ok(revealLayout(1).scale > revealLayout(20).scale);
  const { offsets } = revealLayout(5);
  const sumX = offsets.reduce((sum, [x]) => sum + x, 0);
  assert.ok(Math.abs(sumX) < 1e-9);
});

test('revealLayout links every winner into one connected chain', () => {
  for (const count of [1, 2, 3, 5, 10, 20, 37, 60]) {
    const { links } = revealLayout(count);
    assert.equal(links.length, count - 1);
    const reached = new Set([0]);
    for (let pass = 0; pass < count; pass++) {
      for (const [a, b] of links) {
        if (reached.has(a)) reached.add(b);
        if (reached.has(b)) reached.add(a);
      }
    }
    assert.equal(reached.size, count, `count ${count} is not one constellation`);
  }
});
