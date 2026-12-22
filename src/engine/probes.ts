import type { Item, Resident, World } from './types.ts'

export type WaterEvent='scan'|'path'|'noPath'|'cutOff'|'blocked'|'polluted'|'empty'|'full'|'drink'|'death'
export type WaterTransfer='birth'|'care'|'inherit'|'trade'|'relief'|'aid'

// Headless observation and controlled interventions. Never saved, copied or enabled by the UI.
export const probes = new WeakMap<World, {
  muteWords?:boolean
  clearTips?:boolean
  clearWarnings?:boolean
  muteWarnings?:boolean
  emergencyDrink?:boolean
  onExposure?:(p:Resident,incident:number)=>void
  onHousehold?:(a:Resident,b:Resident)=>void
  onLanguage?:(from:Resident,to:Resident,context:import('./culture.ts').Context,understood:boolean)=>void
  onRiskSignal?:(p:Resident,kind:'warn'|'flee',incident:number)=>void
  onWater?:(person:Resident,event:WaterEvent,source:number)=>void
  onWaterDelay?:(person:Resident,gate:'response'|'busy')=>void
  onWaterTransfer?:(person:Resident,from:Resident,kind:WaterTransfer)=>void
  noWaterPollution?:boolean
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
