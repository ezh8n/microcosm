import type { Point, Stock } from './types.ts'
import { emptyStock } from './rules.ts'

export type Species='bear'|'dog'
export interface Traits {
  friendly:number; aggression:number; caution:number; curiosity:number
}
export interface AnimalMemory extends Point {
  tick:number; text:string; human:number|null; animal:number|null; event:number|null
}
export interface Animal extends Point {
  id:number; species:Species; name:string; sex:'female'|'male'
  born:number; age:number; lifespan:number; died:number|null; cause:string
  health:number; hunger:number; thirst:number; fatigue:number
  speed:number; sense:number; traits:Traits; diet:('food'|'water')[]
  den:Point; range:number; memories:AnimalMemory[]
  humans:{id:number;trust:number;tick:number}[]; kin:{id:number;trust:number;tick:number}[]
  generation:number; parents:number[]; children:number[]; lastBirth:number|null
  action:string; reason:string; rng:number; until:number
  owner:number|null
  spring?:number
  lastCare?:number; former?:number; watched?:number; birthHome?:number
}
export interface Fauna {
  animals:Animal[]
  eaten:Stock
  counts:{
    dogWarnings:number; dogGuards:number; dogFood:number; dogWater:number; subsidy:number; bonds:number
    abandoned:number; adopted:number; play:number; hunts:number; petFood:number; petWater:number
    encounters:number; attacks:number; wounds:number; raids:number; stolen:number
    defenses:number; escorted:number; births:number; deaths:number
  }
}
export const createFauna=():Fauna=>({animals:[],eaten:emptyStock(),counts:{
  dogWarnings:0,dogGuards:0,dogFood:0,dogWater:0,subsidy:0,bonds:0,abandoned:0,adopted:0,play:0,hunts:0,petFood:0,petWater:0,
  encounters:0,attacks:0,wounds:0,raids:0,stolen:0,defenses:0,escorted:0,births:0,deaths:0
}})
