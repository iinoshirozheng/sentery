/**
 * Pure star-graph maths: which stars are close enough to be joined by a line.
 * No three.js here; buffers are caller-owned so the frame loop never allocates.
 */

export interface LinkBuffer {
  /** Star index pairs, two entries per link. */
  pairs: Uint16Array;
  /** 0..1 per link: 1 when the stars touch, fading to 0 at the link distance. */
  strength: Float32Array;
}

/** A buffer large enough for every possible pair among `nodes` stars. */
export function createLinkBuffer(nodes: number): LinkBuffer {
  const capacity = (nodes * (nodes - 1)) / 2;
  return {
    pairs: new Uint16Array(capacity * 2),
    strength: new Float32Array(capacity),
  };
}

/**
 * Reach of a link for `count` stars spread over the same shell: sparse skies
 * reach further, so a handful of names still reads as one graph.
 */
export function linkDistance(count: number, base: number, reference: number): number {
  return base * Math.min(2.6, Math.sqrt(reference / Math.max(count, 1)));
}

/**
 * Joins every pair of stars closer than `maxDistance`. `positions` is packed
 * xyz. Strength falls off smoothly, so links fade in and out instead of popping
 * as the stars drift. Returns the number of links written to `out`.
 */
export function findLinks(
  positions: ArrayLike<number>,
  count: number,
  maxDistance: number,
  out: LinkBuffer,
): number {
  const limit = maxDistance * maxDistance;
  let links = 0;
  for (let a = 0; a < count; a++) {
    for (let b = a + 1; b < count; b++) {
      const dx = positions[a * 3] - positions[b * 3];
      const dy = positions[a * 3 + 1] - positions[b * 3 + 1];
      const dz = positions[a * 3 + 2] - positions[b * 3 + 2];
      const squared = dx * dx + dy * dy + dz * dz;
      if (squared >= limit) continue;
      const falloff = 1 - Math.sqrt(squared) / maxDistance;
      out.pairs[links * 2] = a;
      out.pairs[links * 2 + 1] = b;
      out.strength[links] = falloff * falloff * (3 - 2 * falloff);
      links++;
    }
  }
  return links;
}

/** Deterministic 0..1 noise, so the room's star map is the same on every visit. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
