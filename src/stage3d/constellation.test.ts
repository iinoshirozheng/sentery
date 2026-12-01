import test from 'node:test';
import assert from 'node:assert/strict';
import { createLinkBuffer, findLinks, linkDistance, seeded } from './constellation.ts';

test('findLinks joins only stars within reach, strongest when closest', () => {
  const positions = [0, 0, 0, 0.1, 0, 0, 0.9, 0, 0, 5, 5, 5];
  const out = createLinkBuffer(4);
  const links = findLinks(positions, 4, 1, out);
  const pairs = Array.from({ length: links }, (_, i) => [out.pairs[i * 2], out.pairs[i * 2 + 1]]);
  assert.deepEqual(pairs, [
    [0, 1],
    [0, 2],
    [1, 2],
  ]);
  assert.ok(out.strength[0] > out.strength[2] && out.strength[2] > out.strength[1]);
  for (let i = 0; i < links; i++) assert.ok(out.strength[i] > 0 && out.strength[i] <= 1);
});

test('findLinks never overflows its buffer and ignores stars beyond count', () => {
  const nodes = 12;
  const positions = new Float32Array(nodes * 3);
  const out = createLinkBuffer(nodes);
  assert.equal(findLinks(positions, nodes, 1, out), (nodes * (nodes - 1)) / 2);
  assert.equal(findLinks(positions, 3, 1, out), 3);
  assert.equal(findLinks(positions, 0, 1, out), 0);
});

test('linkDistance reaches further in a sparse sky, within a bound', () => {
  assert.equal(linkDistance(40, 0.36, 40), 0.36);
  assert.ok(linkDistance(8, 0.36, 40) > linkDistance(40, 0.36, 40));
  assert.equal(linkDistance(0, 0.36, 40), linkDistance(1, 0.36, 40));
  assert.ok(linkDistance(1, 0.36, 40) <= 0.36 * 2.6);
});

test('seeded noise is repeatable and stays in [0, 1)', () => {
  const a = seeded(9);
  const b = seeded(9);
  for (let i = 0; i < 200; i++) {
    const value = a();
    assert.equal(value, b());
    assert.ok(value >= 0 && value < 1);
  }
});
