import type { Culture } from './culture.ts'
import type { Civic } from './civic.ts'
import type { Fauna } from './fauna.ts'
import type { NatureOptions, Environment, Relief, Safety } from './ecology.ts'
export const SIZE = 256
export const TICKS_PER_DAY = 96
export const DAYS_PER_SEASON = 15
export const Terrain = { Sea: 0, Plain: 1, Forest: 2, River: 3, Mountain: 4, Beach: 5, Bridge: 6 } as const
export const Resource = { None: 0, Food: 1, Wood: 2, Stone: 3, Water: 4 } as const
export type Action = 'explore' | 'move' | 'gather' | 'drink' | 'eat' | 'rest' | 'build' | 'dead'
export type Item = 'food' | 'water' | 'wood' | 'stone'
export type Stock = Record<Item, number>
export type Goal = 'explore' | 'gather' | 'settle' | 'build' | 'rest' | 'store' | 'withdraw'
export interface Plan {
  goal: Goal
  target: number
  route: number[]
}
export interface Point { x: number; y: number }
export interface Options { information: boolean; aid: boolean; legacy: boolean; generations: boolean
  stockpile: boolean; barter: boolean; inheritance: boolean; skills: boolean
}
export type SocialKind = 'companion' | 'share' | 'aid' | 'repay' | 'refuse' | 'compete' | 'meet' | 'discover' | 'verify' | 'danger' | 'warning' | 'rescue' | 'shelter' | 'repair' | 'migrate'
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
export type LifeKind = 'companion' | 'arrival' | 'partner' | 'birth' | 'child' | 'care' | 'learn' | 'adult' | 'loss' | 'death' | 'home'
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
  cause: 'thirst' | 'hunger' | 'age' | 'disaster' | 'bear' | 'unknown' | null
  lifespan: number
  care: number
  records: LifeEntry[]
}
export type FlowKind = 'deposit'|'withdraw'|'redistribute'|'trade'|'decline'|'inherit'
export interface Flow extends Point {
  tick:number
  event:number | null
  kind:FlowKind
  from:number
  to:number
  item:Item
  quantity:number
  received:Item|null
  reason:string
}
export interface Offer { from:number; to:number; give:Item; want:Item; due:number }
export interface Account {
  pantry:number
  harvested: Stock
  deposited:number
  withdrawn:number
  inherited:number
  trades:number
  regulars:{id:number;count:number;tick:number}[]
  last: Flow | null
}
export interface MarketVisit extends Point { tick:number; from:number; to:number; a:number; b:number }
export interface Economy {
  pending:Offer[]
  ledger:Flow[]
  visits:MarketVisit[]
  totals: { trades:number; offered:number; declined:number; expired:number; repeated:number;
    deposited:number; withdrawn:number; redistributed:number; inherited:number }
}
export interface Resident extends Point {
  group:number|null
  pets:{id:number;trust:number;tick:number;contacts:number}[]
  safety: Safety
  account: Account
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
export interface House extends Point { id: number; owner: number | null; integrity?: number }
export interface WorldEvent extends Point {
  id: number
  tick: number
  kind: 'start' | 'build' | 'death' | 'gather' | 'season' | 'weather' | 'other' | SocialKind | 'partner' | 'birth' | 'adult' | 'care' | 'learn' | FlowKind | 'disaster' | 'response' | 'animal' | 'politics' | 'culture'
  word?:number
  group?:number
  animal?:number
  bond?:boolean
  incident?:number
  actors: number[]
  text: string
  cause: string
  result: string
  previous: number | null
  resource?: Item
}
export interface World {
  continuity?:import('./continuity.ts').Continuity
  chronicle?:import('./chronicle.ts').Chronicle
  version: 9
  culture:Culture
  civic:Civic
  fauna:Fauna
  nature: NatureOptions
  env: Environment
  relief: Relief
  economy: Economy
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
