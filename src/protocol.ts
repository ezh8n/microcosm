import type { World, Options } from './engine/types.ts'

export const speeds = [1, 2, 5, 10, 50] as const
export type Speed = (typeof speeds)[number]
export type Command =
  | { type: 'create'; seed: string; population: number; options?: Pick<Options, 'information' | 'aid'> }
  | { type: 'restore'; world: World }
  | { type: 'play'; speed: Speed | 0 }
  | { type: 'step' }

export interface Snapshot {
  world: World
  speed: Speed | 0
  reset: boolean
}
export const tickDuration = (speed: number) => speed ? 250 / speed : 0
