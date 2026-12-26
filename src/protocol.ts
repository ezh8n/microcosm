import type { CultureOptions } from './engine/culture.ts'
import type { CivicOptions } from './engine/civic.ts'
import type { Species } from './engine/fauna.ts'
import type { NatureOptions, Hazard } from './engine/ecology.ts'
import type { World, Options } from './engine/types.ts'

export const speeds = [1, 2, 5, 10, 50] as const
export type Speed = (typeof speeds)[number]
export type Command =
  | { type: 'received' }
  | { type: 'create'; seed: string; population: number; options?: Partial<Pick<Options, 'information' | 'aid' | 'stockpile' | 'barter'> & NatureOptions & CivicOptions & CultureOptions> & {continuity?:Partial<import('./engine/continuity.ts').ContinuityOptions>} }
  | {type:'animal'; species:Species; x:number; y:number}
  | {type:'disaster'; kind:Hazard; x:number; y:number}
  | { type: 'restore'; world: World }
  | { type: 'play'; speed: Speed | 0 }
  | { type: 'step' }
  | { type: 'years'; years:number }
  | { type: 'stopYears' }
  | { type: 'advance'; until: 'birth' | 'family' | 'year' | 'winter' | 'trade' | 'disaster' | 'encounter' | 'bond' | 'group' | 'vote' | 'dialogue' | 'innovation' }

export interface Progress {
  type:'progress'
  ticks:number
  total:number
  alive:number
  births:number
  deaths:number
}
export interface Snapshot {
  advancedYears?:Progress
  world: World
  speed: Speed | 0
  reset: boolean
  added?:number|null
  advanced?: { ticks: number; event: number | null; child: number | null }
}
export const tickDuration = (speed: number) => speed ? 250 / speed : 0
