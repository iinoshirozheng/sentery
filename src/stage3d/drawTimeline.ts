/**
 * Pure choreography maths for the snow-globe draw. No three.js or DOM here so
 * the timing and layout rules stay unit-testable.
 *
 * All positions are in metres, Y-up, relative to an anchor exported from
 * Blender (see blender/build_snowglobe.py).
 */

export type Vec3 = [number, number, number];

export const DRAW_DURATION_MS = 4200;
export const REDUCED_MOTION_DURATION_MS = 650;
/** Capacity of the stage: every eligible name is shown, up to this many. */
export const MAX_DISPLAYED = 300;
/** Up to this many names the tags keep their full size; beyond it they shrink. */
export const FULL_SIZE_COUNT = 36;
/** Normalised draw time at which winners start leaving the vortex. */
export const CONVERGE_START = 0.68;

/** Name-tag size and reveal-grid cell, in metres at scale 1. */
export const TAG_WIDTH = 0.46;
export const TAG_HEIGHT = 0.13;
const CELL_WIDTH = 0.56;
const CELL_HEIGHT = 0.21;
/** A name hangs this far below its star; a winner's star sits in the row gap. */
export const TAG_DROP = 0.085;
export const WINNER_STAR_RISE = 0.105;
const REVEAL_MAX_WIDTH = 3.4;
const REVEAL_MAX_HEIGHT = 1.7;
const REVEAL_MAX_SCALE = 2.2;

/** Radius of the shell the names orbit on; must stay inside the 1 m glass. */
export const ORBIT_RADIUS = 0.78;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export interface DrawSample {
  /** 0..1 — how violently the globe is shaken (speed, snow, bloom, sound). */
  energy: number;
  /** 0..1 — how far winners have travelled from the vortex to the reveal grid. */
  converge: number;
}

/** State of the draw at normalised time t in [0, 1]. */
export function sampleDraw(t: number): DrawSample {
  const p = clamp01(t);
  const rise = smoothstep(0, 0.22, p);
  const fall = 1 - smoothstep(0.78, 1, p);
  return {
    energy: rise * (0.3 + 0.7 * fall),
    converge: smoothstep(CONVERGE_START, 0.96, p),
  };
}

/** Gap between tick sounds: the faster the vortex, the faster the ticks. */
export function tickIntervalMs(energy: number): number {
  return 230 - clamp01(energy) * 170;
}

/** Size of a name in the globe: the more names, the smaller (and finer) each one. */
export function tagScale(count: number): number {
  return Math.min(1, Math.max(0.36, Math.sqrt(FULL_SIZE_COUNT / Math.max(count, 1))));
}

/**
 * Chooses who is visible in the globe. Every winner (up to `max`) is always
 * shown, spread evenly through the slots so they don't orbit as one clump.
 */
export function selectRoster<T extends { id: string }>(
  eligible: T[],
  winners: T[],
  max: number = MAX_DISPLAYED,
): T[] {
  const shownWinners = winners.slice(0, max);
  const winnerIds = new Set(shownWinners.map((w) => w.id));
  const others = eligible.filter((p) => !winnerIds.has(p.id)).slice(0, max - shownWinners.length);

  const total = shownWinners.length + others.length;
  const roster = new Array<T | undefined>(total);
  shownWinners.forEach((winner, k) => {
    roster[Math.floor(((k + 0.5) * total) / shownWinners.length)] = winner;
  });
  let next = 0;
  for (let i = 0; i < total; i++) {
    if (roster[i] === undefined) roster[i] = others[next++];
  }
  return roster as T[];
}

/**
 * Position of roster slot `index` on the orbit shell, relative to the vortex
 * anchor. `angle` is the accumulated spin; `squeeze` (0..1) pulls the slot
 * toward the axis as the vortex tightens.
 */
export function orbitPosition(
  index: number,
  count: number,
  angle: number,
  squeeze: number = 0,
): Vec3 {
  const band = (index + 0.5) / Math.max(count, 1);
  // Upper band of the shell only: the village owns the bottom of the globe.
  const bob = 0.05 * Math.sin(angle * 1.3 + index * 2.1);
  const u = -0.4 + band * 1.1 + bob;
  // Neighbouring bands drift at different speeds so the swirl reads as fluid.
  const a = index * GOLDEN_ANGLE + angle * (1 + 0.3 * Math.sin(index * 1.7));
  // A crowd is spread over three nested shells so names overlap less.
  const shell = 1 - 0.3 * clamp01((count - FULL_SIZE_COUNT) / 100) * ((index % 3) / 2);
  const ring =
    Math.sqrt(Math.max(0, 1 - u * u)) * ORBIT_RADIUS * shell * (1 - 0.55 * clamp01(squeeze));
  return [Math.cos(a) * ring, u * ORBIT_RADIUS, Math.sin(a) * ring];
}

export interface RevealLayout {
  /** Uniform scale applied to each winner tag. */
  scale: number;
  /** Tag centres in the reveal plane, relative to the reveal anchor. */
  offsets: Array<[number, number]>;
  /** Winner pairs joined into one constellation: a single serpentine chain. */
  links: Array<[number, number]>;
}

/** Centred grid of winner tags, scaled to fill (and never exceed) the reveal area. */
export function revealLayout(count: number): RevealLayout {
  if (count <= 0) return { scale: 1, offsets: [], links: [] };
  const cols = count <= 2 ? count : Math.ceil(Math.sqrt(count / 1.4));
  const rows = Math.ceil(count / cols);
  const scale = Math.min(
    REVEAL_MAX_WIDTH / (cols * CELL_WIDTH),
    REVEAL_MAX_HEIGHT / (rows * CELL_HEIGHT),
    REVEAL_MAX_SCALE,
  );
  const offsets: Array<[number, number]> = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / cols);
    const inRow = row === rows - 1 ? count - row * cols : cols;
    const col = i - row * cols;
    offsets.push([
      (col - (inRow - 1) / 2) * CELL_WIDTH * scale,
      ((rows - 1) / 2 - row) * CELL_HEIGHT * scale,
    ]);
  }
  // Along each row, then down to the next row at alternating ends.
  const links: Array<[number, number]> = [];
  for (let row = 0; row < rows; row++) {
    const first = row * cols;
    const last = Math.min(first + cols, count) - 1;
    for (let i = first; i < last; i++) links.push([i, i + 1]);
    if (row === rows - 1) break;
    const nextLast = Math.min(first + 2 * cols, count) - 1;
    links.push(row % 2 === 0 ? [last, nextLast] : [first, first + cols]);
  }
  return { scale, offsets, links };
}
