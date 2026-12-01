import {
  DrawMode,
  LotteryStateSnapshot,
  Participant,
  Prize,
  WinnerRecord,
} from '../types/lottery';

export const STORAGE_KEY = 'pixar_snowglobe_xmas_v2';
export const DEFAULT_BATCH_DRAW_COUNT = 20;

/**
 * Resolves an optional user-provided batch draw count string.
 * Blank or non-numeric input gracefully defaults to `fallback` (20),
 * while valid numbers are clamped cleanly to [1, maxCount].
 */
export function resolveBatchDrawCount(
  rawInput: string,
  fallback: number = DEFAULT_BATCH_DRAW_COUNT,
  maxCount: number = 100
): number {
  const trimmed = rawInput.trim();
  if (!trimmed) return fallback;
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(parsed) || Number.isNaN(parsed)) {
    return fallback;
  }
  return Math.max(1, Math.min(maxCount, parsed));
}

/**
 * Computes how many slots remain for a given prize based on recorded winners.
 */
export function getPrizeRemainingCount(
  prize: Prize,
  winners: WinnerRecord[]
): number {
  const wonCount = winners.filter((w) => w.prizeId === prize.id).length;
  return Math.max(0, prize.quantity - wonCount);
}

/**
 * Returns prizes that still have at least 1 remaining unit.
 */
export function getAvailablePrizes(
  prizes: Prize[],
  winners: WinnerRecord[]
): Prize[] {
  return prizes.filter((prize) => getPrizeRemainingCount(prize, winners) > 0);
}

/**
 * Picks a random prize from prizes with remaining quota, weighted by remaining quantity
 * or uniform across available sectors when weighted=false.
 */
export function pickRandomPrize(
  prizes: Prize[],
  winners: WinnerRecord[],
  weighted: boolean = false,
  rng: () => number = Math.random
): Prize | null {
  const available = getAvailablePrizes(prizes, winners);
  if (available.length === 0) return null;

  const raw = rng();
  const clamped = Number.isFinite(raw)
    ? Math.min(0.999999999, Math.max(0, raw))
    : 0;

  if (!weighted) {
    const idx = Math.floor(clamped * available.length);
    return available[idx];
  }

  const weights = available.map((p) => getPrizeRemainingCount(p, winners));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);
  let cursor = clamped * totalWeight;
  for (let i = 0; i < available.length; i++) {
    cursor -= weights[i];
    if (cursor < 0) {
      return available[i];
    }
  }
  return available[available.length - 1];
}

/**
 * Computes the exact clockwise target wheel rotation (in radians) so that
 * sector `targetIndex` of `totalSectors` lands cleanly under the 12-o'clock pointer (-PI/2).
 * Adds `extraSpins` full turns and a safe inner-sector jitter so it never lands ambiguously on a divider.
 */
export function computeWheelTargetAngle(
  currentAngle: number,
  targetIndex: number,
  totalSectors: number,
  extraSpins: number = 6,
  rng: () => number = Math.random
): number {
  if (totalSectors <= 0) return currentAngle;
  const twoPi = Math.PI * 2;
  const sliceArc = twoPi / totalSectors;

  // Sector i spans [i * sliceArc, (i + 1) * sliceArc] at wheel rotation 0.
  // With rotation R, sector center sits at R + (i + 0.5) * sliceArc.
  // We want R + (i + 0.5) * sliceArc + jitter === -PI/2 (mod 2*PI).
  const raw = rng();
  const safeJitter =
    (Number.isFinite(raw) ? raw - 0.5 : 0) * sliceArc * 0.56;
  const desiredMod =
    ((-Math.PI / 2 - (targetIndex + 0.5) * sliceArc + safeJitter) % twoPi +
      twoPi) %
    twoPi;

  const currentMod = ((currentAngle % twoPi) + twoPi) % twoPi;
  let delta = desiredMod - currentMod;
  if (delta <= 0) {
    delta += twoPi;
  }

  return currentAngle + Math.max(3, Math.floor(extraSpins)) * twoPi + delta;
}

/**
 * Given a wheel rotation angle (in radians) and sector count, returns which sector index
 * currently sits under the 12-o'clock pointer (-PI/2).
 */
export function getSectorIndexAtPointer(
  wheelAngle: number,
  totalSectors: number
): number {
  if (totalSectors <= 0) return -1;
  const twoPi = Math.PI * 2;
  const sliceArc = twoPi / totalSectors;
  const localAngle = (((-Math.PI / 2 - wheelAngle) % twoPi) + twoPi) % twoPi;
  return Math.floor(localAngle / sliceArc) % totalSectors;
}

/**
 * Smooth physics-inspired wheel easing curve:
 * Quick, weighty mechanical acceleration (first 14% of duration),
 * followed by long, suspenseful quartic friction deceleration to rest.
 */
export function wheelPhysicsEase(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  if (x < 0.14) {
    // Smooth acceleration ramp matching slope at x = 0.14
    const p = x / 0.14;
    return 0.11 * p * p;
  }
  const u = (x - 0.14) / 0.86;
  // Quartic ease-out from 0.11 to 1.0 with crisp final creep
  return 0.11 + 0.89 * (1 - Math.pow(1 - u, 4));
}

/**
 * Returns participants eligible for the next draw.
 * When allowRepeatWinners is false, excludes anyone who has already won any prize.
 */
export function getEligibleParticipants(
  participants: Participant[],
  winners: WinnerRecord[],
  allowRepeatWinners: boolean
): Participant[] {
  if (allowRepeatWinners) {
    return [...participants];
  }
  const wonIds = new Set(winners.map((w) => w.participantId));
  return participants.filter((p) => !wonIds.has(p.id));
}

/**
 * Performs an unbiased Fisher-Yates selection of unique winners for a single draw batch.
 * Safely caps count by both remaining prize quota and eligible pool size.
 */
export function drawWinnersFromPool(
  eligible: Participant[],
  requestedCount: number,
  remainingQuota: number,
  rng: () => number = Math.random
): Participant[] {
  const actualCount = Math.max(
    0,
    Math.min(Math.floor(requestedCount), remainingQuota, eligible.length)
  );
  if (actualCount === 0) {
    return [];
  }

  const pool = [...eligible];
  for (let i = pool.length - 1; i > 0; i--) {
    const raw = rng();
    const clamped = Number.isFinite(raw)
      ? Math.min(0.999999999, Math.max(0, raw))
      : 0;
    const j = Math.floor(clamped * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  return pool.slice(0, actualCount);
}

/**
 * Builds WinnerRecord objects from selected participants and prize metadata.
 */
export function createWinnerRecords(
  selected: Participant[],
  prize: Prize,
  mode: DrawMode,
  now: Date = new Date()
): WinnerRecord[] {
  const timestamp = now.toISOString();
  return selected.map((participant, idx) => ({
    id: `win-${now.getTime()}-${idx}-${participant.id}`,
    prizeId: prize.id,
    prizeTier: prize.tier,
    prizeName: prize.name,
    prizeEmblem: prize.emblem,
    participantId: participant.id,
    ticketNo: participant.ticketNo,
    participantName: participant.name,
    department: participant.department,
    drawnAt: timestamp,
    mode,
  }));
}

/**
 * Parses multi-line participant text into Participant objects.
 * Supports:
 * - "姓名"
 * - "姓名, 部門" or "姓名\t部門"
 * - "編號, 姓名, 部門"
 */
export function parseBatchParticipants(
  rawText: string,
  existingCount: number,
  idPrefix: string = 'imp'
): Participant[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const results: Participant[] = [];
  let seq = existingCount + 1;

  for (const line of lines) {
    const parts = line
      .split(/[,，\t|]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    if (parts.length === 0) continue;

    let ticketNo = `VIP-${String(seq).padStart(3, '0')}`;
    let name = '';
    let department = '盛典貴賓';

    if (parts.length === 1) {
      name = parts[0];
    } else if (parts.length === 2) {
      name = parts[0];
      department = parts[1];
    } else {
      ticketNo = parts[0];
      name = parts[1];
      department = parts.slice(2).join(' ');
    }

    if (!name) continue;

    results.push({
      id: `${idPrefix}-${seq}-${Math.random().toString(36).slice(2, 7)}`,
      ticketNo,
      name,
      department,
    });
    seq += 1;
  }

  return results;
}

/**
 * Generates an Excel-friendly UTF-8 BOM CSV string for winner records.
 */
export function exportWinnersToCsv(winners: WinnerRecord[]): string {
  const escapeCell = (value: string): string => {
    const str = String(value ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headers = [
    '序號',
    '獎項等級',
    '獎品名稱',
    '貴賓編號',
    '中獎人',
    '所屬部門',
    '開獎時間',
  ];
  const rows = winners.map((w, index) => [
    String(index + 1),
    w.prizeTier,
    w.prizeName,
    w.ticketNo,
    w.participantName,
    w.department,
    formatDrawTimestamp(w.drawnAt),
  ]);

  const csvLines = [headers, ...rows].map((row) =>
    row.map(escapeCell).join(',')
  );
  return '\uFEFF' + csvLines.join('\r\n');
}

export function formatDrawTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(
    date.getDate()
  )} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(
    date.getSeconds()
  )}`;
}

export function loadPersistedState(): Partial<LotteryStateSnapshot> | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LotteryStateSnapshot>;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function savePersistedState(snapshot: LotteryStateSnapshot): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors cleanly
  }
}
