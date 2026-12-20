import type { Item, Resident, World } from './types.ts'

// Headless observation and controlled interventions. Never saved, copied or enabled by the UI.
export const probes = new WeakMap<World, {
  onAid?: (donor: Resident, recipient: Resident, item: 'food'|'water') => void
  onCompete?: (p: Resident, tile: number, house: boolean) => void
  onGather?: (p: Resident, tile: number, amount: number) => void
  refuse?: (donor: Resident, recipient: Resident, item: 'food'|'water') => boolean
  onTrade?:(give:Item,want:Item)=>void
  noDogWarnings?:boolean
  noDogProtection?:boolean
  freeDogFood?:boolean
  lockPantry?: boolean
  keepLast?: boolean
  doubleWater?: boolean
  doubleFood?: boolean
}>()
