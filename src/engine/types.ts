export const SIZE = 256
export const TICKS_PER_DAY = 96
export const DAYS_PER_SEASON = 15
export const Terrain = { Sea: 0, Plain: 1, Forest: 2, River: 3, Mountain: 4, Beach: 5, Bridge: 6 } as const
export const Resource = { None: 0, Food: 1, Wood: 2, Stone: 3, Water: 4 } as const
export type Action = 'explore' | 'move' | 'gather' | 'drink' | 'eat' | 'rest' | 'build' | 'dead'
export type Item = 'food' | 'water' | 'wood' | 'stone'
export type Stock = Record<Item, number>
export type Goal = 'explore' | 'gather' | 'settle' | 'build' | 'rest'
export interface Plan {
  goal: Goal
  target: number
  route: number[]
}
export interface Point { x: number; y: number }
export interface Options { information: boolean; aid: boolean; legacy: boolean; generations: boolean }
export type SocialKind = 'share' | 'aid' | 'repay' | 'refuse' | 'compete' | 'meet' | 'discover' | 'verify'
export interface Memory extends Point {
  event: number
  tick: number
  kind: SocialKind
  other: number | null
  text: string
  source: 'direct' | 'heard'
  confidence: number
  moodDelta: number
  trustDelta: number
  received?: 'water' | 'food'
}
export interface Bond {
  other: number
  trust: number
  debt: number
  lastTick: number
  event: number
}
export interface Tip {
  tile: number
  from: number
  confidence: number
  observed: number
  event: number
}
export type Exchange = { from: number; to: number; due: number } & (
  { kind: 'share'; tile: number; observed: number; confidence: number }
  | { kind: 'request'; item: 'food' | 'water' }
)
export interface Mind {
  traits: { reciprocity: number; caution: number; risk: number }
  mood: number
  memories: Memory[]
  bonds: Bond[]
  tip: Tip | null
  firstWaterTick: number | null
  firstTipTick: number | null
  firstContactTick: number | null
  firstDrinkableTick: number | null
  seenTick: number | null
  rng: number
  influence: number | null
}
export interface SocialState {
  options: Options
  pending: Exchange[]
  climate: number
  counters: {
    shared: number; verified: number; requested: number; water: number; food: number
    repaid: number; refused: number; contested: number; met: number
  }
}
export const TICKS_PER_YEAR = TICKS_PER_DAY * DAYS_PER_SEASON * 4
export const MAX_ACTIVE = 1000
export const MAX_RESIDENTS = 10000
export type LifeKind = 'arrival' | 'partner' | 'birth' | 'child' | 'care' | 'learn' | 'adult' | 'loss' | 'death' | 'home'
export interface LifeEntry extends Point {
  tick: number
  event: number | null
  kind: LifeKind
  actors: number[]
  text: string
  cause: string
}
export interface Life {
  generation: number
  parents: [] | [number, number]
  children: number[]
  partner: number | null
  pairedAt: number | null
  born: number | null
  died: number | null
  cause: 'thirst' | 'hunger' | 'age' | 'unknown' | null
  lifespan: number
  care: number
  records: LifeEntry[]
}
export interface Resident extends Point {
  life: Life
  id: number
  name: string
  age: number
  health: number
  hunger: number
  thirst: number
  fatigue: number
  inventory: Stock
  action: Action
  reason: string
  home: number | null
  until: number
  plan: Plan | null
  spring: number | null
  mind: Mind
}
export interface House extends Point { id: number; owner: number | null }
export interface WorldEvent extends Point {
  id: number
  tick: number
  kind: 'start' | 'build' | 'death' | 'gather' | 'season' | 'weather' | 'other' | SocialKind | 'partner' | 'birth' | 'adult' | 'care' | 'learn'
  actors: number[]
  text: string
  cause: string
  result: string
  previous: number | null
  resource?: Item
}
export interface World {
  version: 3
  founders: number
  social: SocialState
  seed: string
  tick: number
  terrain: Uint8Array
  resource: Uint8Array
  amount: Uint8Array
  residents: Resident[]
  houses: House[]
  events: WorldEvent[]
  weather: '맑음' | '흐림' | '비' | '눈'
  temperature: number
  rng: number
  depleted: number[]
  totals: { gathered: Stock; regrown: Stock; consumed: Stock; steps: number }
}
