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
export interface Resident extends Point {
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
}
export interface House extends Point { id: number; owner: number | null }
export interface WorldEvent extends Point {
  id: number
  tick: number
  kind: 'start' | 'build' | 'death' | 'gather' | 'season' | 'weather' | 'other'
  actors: number[]
  text: string
  cause: string
  result: string
  previous: number | null
  resource?: Item
}
export interface World {
  version: 1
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
