// One stream per world. Keep all state in the snapshot, including mid-plan.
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
