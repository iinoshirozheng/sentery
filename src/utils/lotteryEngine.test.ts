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
  uniqueByTicketNo,
  wheelPhysicsEase,
} from './lotteryEngine';
import { Participant, Prize, WinnerRecord } from '../types/lottery';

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

test('parseBatchParticipants requires an employee number on every line', () => {
  const raw = `
    王小明
    E-101, 李美華
    G-088, 周杰倫，音樂總監

    E-102\t陳大文\t研發中心
    E-101, 李美華, 營運部
  `;
  const { participants, skipped } = parseBatchParticipants(raw, 'test');
  assert.deepEqual(skipped, ['王小明']);
  assert.deepEqual(
    participants.map((p) => [p.ticketNo, p.name, p.department]),
    [
      ['E-101', '李美華', '盛典貴賓'],
      ['G-088', '周杰倫', '音樂總監'],
      ['E-102', '陳大文', '研發中心'],
      // The same employee number again is that person's second ticket.
      ['E-101', '李美華', '營運部'],
    ],
  );
  assert.equal(new Set(participants.map((p) => p.id)).size, 4);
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
  assert.equal(csv.includes('未領獎'), true);

  const claimed = exportWinnersToCsv([{ ...winners[0], claimedAt: '2026-11-30T13:00:00.000Z' }]);
  assert.equal(claimed.includes('未領獎'), false);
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

test('getEligibleParticipants leaves out guests marked absent, even with repeats allowed', () => {
  const pool = samplePool.map((p, i) => (i === 1 ? { ...p, absent: true } : p));
  assert.deepEqual(
    getEligibleParticipants(pool, [], false).map((p) => p.id),
    ['u1', 'u3']
  );
  assert.deepEqual(
    getEligibleParticipants(pool, [], true).map((p) => p.id),
    ['u1', 'u3']
  );
});

test('holding several tickets raises the odds but shows and wins as one person', () => {
  const ticket = (id: string, ticketNo: string): Participant => ({
    id,
    ticketNo,
    name: ticketNo,
    department: 'D',
  });
  const tickets = [
    ticket('a1', 'A'),
    ticket('b1', 'B'),
    ticket('a2', 'A'),
    ticket('a3', 'A'),
    ticket('c1', 'C'),
  ];

  assert.deepEqual(uniqueByTicketNo(tickets).map((p) => p.id), ['a1', 'b1', 'c1']);

  // Asking for more winners than there are people yields each person exactly once.
  const all = drawWinnersFromPool(tickets, 5, 5);
  assert.deepEqual(all.map((p) => p.id).sort(), ['a1', 'b1', 'c1']);

  // Three of five tickets belong to A, so A is first out about 60% of the time.
  let seed = 42;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  let aWins = 0;
  for (let i = 0; i < 4000; i++) {
    if (drawWinnersFromPool(tickets, 1, 1, rng)[0].ticketNo === 'A') aWins++;
  }
  assert.ok(aWins > 2200 && aWins < 2600, `A won ${aWins} of 4000`);

  // Once A has won, every one of A's tickets leaves the pool.
  const winners = [{ participantId: 'a1', ticketNo: 'A' }] as WinnerRecord[];
  assert.deepEqual(
    getEligibleParticipants(tickets, winners, false).map((p) => p.id),
    ['b1', 'c1'],
  );
});
