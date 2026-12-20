// World generation and individual streams keep their complete state in the snapshot.
export function seedOf(seed: string) {
  let hash = 2166136261
  for (const char of seed) hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619)
  return hash >>> 0
}

export function random(state: { rng: number }) {
  // Mulberry32, including a wrap at every addition to keep long runs reproducible.
  let n = state.rng = (state.rng + 0x6d2b79f5) >>> 0
  n = Math.imul(n ^ n >>> 15, n | 1)
  n ^= n + Math.imul(n ^ n >>> 7, n | 61)
  return ((n ^ n >>> 14) >>> 0) / 4294967296
}

// A weather day or a regrowth attempt at one tile must give the same draw under
// every social policy, even if the other policies deplete entirely different tiles.
export function environmentalDraw(seed: number, tick: number, key: number) {
  let n = seed ^ Math.imul(tick, 0x9e3779b1) ^ Math.imul(key, 0x85ebca6b)
  n = Math.imul(n ^ n >>> 16, 0x7feb352d)
  n = Math.imul(n ^ n >>> 15, 0x846ca68b)
  return ((n ^ n >>> 16) >>> 0) / 4294967296
}
