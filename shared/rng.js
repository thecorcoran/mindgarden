/**
 * Deterministic Mulberry32 seeded PRNG.
 * Pure JavaScript — zero DOM/browser dependencies so headless Node tests
 * and browser sessions produce identical sequences for the same seed.
 */

/**
 * Converts a number or string seed into an unsigned 32-bit integer.
 * @param {number|string} [seed=1]
 * @returns {number}
 */
export function normalizeSeed(seed = 1) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return (Math.trunc(seed) >>> 0) || 1;
  }
  const str = String(seed ?? '1');
  // FNV-1a 32-bit hash for deterministic string seeds
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) || 1;
}

/**
 * Creates a deterministic Mulberry32 PRNG instance.
 * @param {number|string} [seed=1]
 */
export function createRng(seed = 1) {
  const initialSeed = normalizeSeed(seed);
  let state = initialSeed;

  /**
   * Returns a floating-point number in [0, 1).
   * @returns {number}
   */
  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /**
   * Returns an integer in [min, max] inclusive.
   * @param {number} min
   * @param {number} max
   * @returns {number}
   */
  function int(min, max) {
    const low = Math.ceil(Math.min(min, max));
    const high = Math.floor(Math.max(min, max));
    return Math.floor(next() * (high - low + 1)) + low;
  }

  /**
   * Picks one element from a non-empty array.
   * @template T
   * @param {readonly T[]} items
   * @returns {T}
   */
  function pick(items) {
    if (!Array.isArray(items) || items.length === 0) {
      throw new Error('rng.pick() requires a non-empty array.');
    }
    return items[int(0, items.length - 1)];
  }

  /**
   * Returns a new Fisher-Yates shuffled copy of an array.
   * @template T
   * @param {readonly T[]} items
   * @returns {T[]}
   */
  function shuffle(items) {
    const copy = Array.from(items);
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = int(0, i);
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  /**
   * Returns current internal 32-bit state for diagnostics.
   * @returns {number}
   */
  function getState() {
    return state >>> 0;
  }

  return {
    seed: initialSeed,
    next,
    int,
    pick,
    shuffle,
    getState
  };
}
