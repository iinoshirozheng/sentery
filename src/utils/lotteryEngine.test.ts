import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_BATCH_DRAW_COUNT,
  computeWheelTargetAngle,
  createWinnerRecords,
  drawWinnersFromPool,
  exportWinnersToCsv,
  getEligibleParticipants,
  getPrizeRemainingCount,
  getSectorIndexAtPointer,
  parseBatchParticipants,
  pickRandomPrize,
  resolveBatchDrawCount,
  wheelPhysicsEase,
} from './lotteryEngine';
import { Participant, Prize } from '../types/lottery';

const samplePrizes: Prize[] = [
  {
    id: 'p1',
    tier: '特等獎',
    name: '頭等艙之旅',
    subtitle: '雙人行',
    quantity: 1,
    emblem: 'grand',
    accent: 'gold',
  },
  {
    id: 'p2',
    tier: '頭獎',
    name: '旗艦筆電',
    subtitle: '太空黑',
    quantity: 2,
    emblem: 'first',
    accent: 'crimson',
  },
];

const samplePool: Participant[] = [
  { id: 'u1', ticketNo: 'VIP-001', name: '林宥辰', department: '設計部' },
  { id: 'u2', ticketNo: 'VIP-002', name: '陳思妤', department: '行銷部' },
  { id: 'u3', ticketNo: 'VIP-003', name: '張凱翔', department: '研發部' },
];

test('computeWheelTargetAngle lands accurately under the 12-o-clock pointer for every sector', () => {
  const totalSectors = 8;
  let currentAngle = 0.73;

  for (let targetIdx = 0; targetIdx < totalSectors; targetIdx++) {
    const nextAngle = computeWheelTargetAngle(
      currentAngle,
      targetIdx,
      totalSectors,
      5,
      () => 0.35
    );
    assert.ok(nextAngle > currentAngle + Math.PI * 10);
    const landed = getSectorIndexAtPointer(nextAngle, totalSectors);
    assert.equal(landed, targetIdx);
    currentAngle = nextAngle;
  }
});

test('wheelPhysicsEase is monotonic from 0 to 1 with smooth acceleration and deceleration', () => {
  assert.equal(wheelPhysicsEase(0), 0);
  assert.equal(wheelPhysicsEase(1), 1);

  let prev = -1;
  for (let i = 0; i <= 100; i++) {
    const val = wheelPhysicsEase(i / 100);
    assert.ok(val >= prev, `Expected monotonic ease at step ${i}`);
    prev = val;
  }
  // Confirm initial acceleration is gentler than cruising slope and final creep slows down
  const earlyDelta = wheelPhysicsEase(0.05) - wheelPhysicsEase(0);
  const midDelta = wheelPhysicsEase(0.25) - wheelPhysicsEase(0.2);
  const lateDelta = wheelPhysicsEase(1.0) - wheelPhysicsEase(0.95);
  assert.ok(midDelta > earlyDelta);
  assert.ok(midDelta > lateDelta);
});

test('pickRandomPrize only picks from prizes with remaining quota', () => {
  const exhaustedFirst = createWinnerRecords(
    [samplePool[0]],
    samplePrizes[0],
    'wheel'
  );
  const picked = pickRandomPrize(samplePrizes, exhaustedFirst, false, () => 0.1);
  assert.equal(picked?.id, 'p2');
});

test('getEligibleParticipants excludes prior winners unless repeat is enabled', () => {
  const winners = createWinnerRecords([samplePool[0]], samplePrizes[0], 'wheel');
  const strictPool = getEligibleParticipants(samplePool, winners, false);
  assert.equal(strictPool.length, 2);
  assert.deepEqual(
    strictPool.map((p) => p.id),
    ['u2', 'u3']
  );

  const repeatPool = getEligibleParticipants(samplePool, winners, true);
  assert.equal(repeatPool.length, 3);
});

test('getPrizeRemainingCount never drops below zero', () => {
  const winners = createWinnerRecords([samplePool[0]], samplePrizes[1], 'wheel');
  assert.equal(getPrizeRemainingCount(samplePrizes[1], winners), 1);

  const excessWinners = createWinnerRecords(samplePool, samplePrizes[1], 'reels');
  assert.equal(getPrizeRemainingCount(samplePrizes[1], excessWinners), 0);
});

test('drawWinnersFromPool respects quota, pool size, and returns unique winners', () => {
  let step = 0;
  const deterministicRng = () => {
    const seq = [0.2, 0.7, 0.4, 0.9];
    return seq[step++ % seq.length];
  };

  const picked = drawWinnersFromPool(samplePool, 5, 2, deterministicRng);
  assert.equal(picked.length, 2);
  assert.notEqual(picked[0].id, picked[1].id);

  const emptyPick = drawWinnersFromPool(samplePool, 1, 0, deterministicRng);
  assert.equal(emptyPick.length, 0);
});

test('parseBatchParticipants handles 1, 2, and 3 column formats cleanly', () => {
  const raw = `
    王小明
    李美華, 營運部
    G-088, 周杰倫，音樂總監
    
    陳大文\t研發中心
  `;
  const parsed = parseBatchParticipants(raw, 10, 'test');
  assert.equal(parsed.length, 4);
  assert.equal(parsed[0].ticketNo, 'VIP-011');
  assert.equal(parsed[0].name, '王小明');
  assert.equal(parsed[0].department, '盛典貴賓');
  assert.equal(parsed[1].department, '營運部');
  assert.equal(parsed[2].ticketNo, 'G-088');
  assert.equal(parsed[3].department, '研發中心');
});

test('exportWinnersToCsv prepends UTF-8 BOM and escapes commas and quotes', () => {
  const trickyPrize: Prize = {
    ...samplePrizes[0],
    name: '尊榮禮盒, "限定版"',
  };
  const winners = createWinnerRecords(
    [samplePool[0]],
    trickyPrize,
    'vortex',
    new Date('2026-11-30T12:30:45.000Z')
  );
  const csv = exportWinnersToCsv(winners);
  assert.equal(csv.startsWith('\uFEFF'), true);
  assert.equal(csv.includes('"尊榮禮盒, ""限定版"""'), true);
  assert.equal(csv.includes('林宥辰'), true);
});

test('resolveBatchDrawCount defaults blank or invalid optional input to 20 and clamps valid integers', () => {
  assert.equal(DEFAULT_BATCH_DRAW_COUNT, 20);
  assert.equal(resolveBatchDrawCount(''), 20);
  assert.equal(resolveBatchDrawCount('   '), 20);
  assert.equal(resolveBatchDrawCount('abc'), 20);
  assert.equal(resolveBatchDrawCount('20'), 20);
  assert.equal(resolveBatchDrawCount('12'), 12);
  assert.equal(resolveBatchDrawCount('0'), 1);
  assert.equal(resolveBatchDrawCount('-5'), 1);
  assert.equal(resolveBatchDrawCount('250'), 100);
});

test('drawWinnersFromPool draws exactly 20 unique winners at once from a 48-guest pool', () => {
  const pool48: Participant[] = Array.from({ length: 48 }, (_, i) => ({
    id: `p-${i + 1}`,
    ticketNo: `XMAS-${String(i + 1).padStart(3, '0')}`,
    name: `貴賓${i + 1}`,
    department: '聖誕村',
  }));
  const picked = drawWinnersFromPool(pool48, 20, 20);
  assert.equal(picked.length, 20);
  const uniqueIds = new Set(picked.map((p) => p.id));
  assert.equal(uniqueIds.size, 20);
});
