import { random, seedOf } from './random.ts'
import type { Mind, Options, SocialState } from './types.ts'

export const MAX_BONDS = 12
export const MAX_MEMORIES = 12

export function createMind(seed: string, id: number): Mind {
  // Neither personality nor the private decision stream advances island generation.
  const traits = { rng: seedOf(`${seed}/traits/${id}`) }
  const score = () => Math.floor(random(traits) * 101)
  return {
    rng: seedOf(`${seed}/walk/${id}`),
    traits: { reciprocity: score(), caution: score(), risk: score() },
    mood: 0, memories: [], bonds: [], tip: null, influence: null,
    firstWaterTick: null, firstDrinkableTick: null, firstTipTick: null, firstContactTick: null, seenTick: null,
  }
}

export function createSocial(seed: string, options: Partial<Options> = {}): SocialState {
  const legacy = options.legacy ?? false
  const generations = !legacy && (options.generations ?? true)
  return {
    options: { legacy, generations, information: !legacy && (options.information ?? true), aid: !legacy && (options.aid ?? true),
      stockpile:generations && (options.stockpile ?? true),barter:generations && (options.barter ?? true),
      inheritance:generations && (options.inheritance ?? true),skills:generations && (options.skills ?? true),
    },
    climate: seedOf(seed + '/climate'), pending: [],
    counters: { shared: 0, verified: 0, requested: 0, water: 0, food: 0, repaid: 0, refused: 0, contested: 0, met: 0 },
  }
}
