import type { Point, Stock } from './types.ts'
import { emptyStock } from './rules.ts'

export const hazardLabels={typhoon:'태풍',flood:'홍수',quake:'지진',drought:'가뭄',fire:'산불',cold:'한파'} as const
export type Hazard = keyof typeof hazardLabels
export type Danger=Hazard|'bear'
export interface NatureOptions {
  wildlife:boolean; bears:number; dogs:number; taming:boolean; domestication:boolean; disasters:boolean; frequency:number; intensity:number; recovery:number; experiment:boolean
}
export const defaults:NatureOptions={wildlife:true,bears:6,dogs:18,taming:true,domestication:true,disasters:true,frequency:1,intensity:1,recovery:1,experiment:false}
export const M4_OPTIONS={disasters:false,wildlife:false,politics:false}
export function settings(input:Partial<NatureOptions> & {legacy?:boolean;generations?:boolean;skills?:boolean}):NatureOptions {
  const config={...defaults}
  for(const key of Object.keys(defaults) as (keyof NatureOptions)[]){
    const v=input[key]
    if(v===undefined) continue
    if(typeof v!==typeof defaults[key] || typeof v==='number' && (key==='bears'||key==='dogs' ? !Number.isInteger(v)||v<0||v>(key==='bears'?40:50) : ![0.5,1,2].includes(v)))
      throw RangeError('유효하지 않은 자연 설정 · '+key)
    Object.assign(config,{[key]:v})
  }
  if(input.legacy || input.generations===false || input.skills===false) config.wildlife=config.disasters=false
  return config
}
export interface Disaster extends Point {
  id:number; kind:Hazard; start:number; duration:number; radius:number; strength:number
  cause:string; ended:number|null; recovered:number|null
  affected:number; lost:Stock; pantry:number; damaged:number; collapsed:number
}
export interface Environment {
  rng:number; moisture:number; next:number; incidents:Disaster[]
  danger:Uint8Array; source:Uint32Array; blocked:Uint8Array; pollution:Uint8Array; scar:Uint8Array
  losses:Stock; pantryLost:number
}
export type Reaction='flee'|'rescue'|'warn'|'defend'|'repair'|'migrate'|'shelter'|'assist'
export interface RiskMemory extends Point {
  kind:Danger; tick:number; from:number|null; event:number; severity:number
  incident?:number
}
export interface Safety {
  fear:number; cold:number; injury:number; scars:RiskMemory[]
  response:Reaction|null; at:number; goal:number|null; reason:string
  fatal:Danger|null; displaced:number|null; help:number
}
export interface SafetyEvent extends Point {
  tick:number; event:number; kind:Reaction; actors:number[]; reason:string; danger:Danger
  leader?:number
}
export interface Relief {
  pending:{from:number;to:number;due:number;memory:RiskMemory}[]
  events:SafetyEvent[]; counts:Record<Reaction,number>; injuries:number; groupMoves:number
}
export const createSafety=():Safety=>({fear:0,cold:0,injury:0,scars:[],response:null,at:0,goal:null,reason:'',fatal:null,displaced:null,help:0})
export const createRelief=():Relief=>({pending:[],events:[],injuries:0,groupMoves:0,
  counts:{flee:0,rescue:0,warn:0,defend:0,repair:0,migrate:0,shelter:0,assist:0}})
export const createEnvironment=(rng:number):Environment=>({
  rng,moisture:50,next:1,incidents:[],danger:new Uint8Array(65536),source:new Uint32Array(65536),
  blocked:new Uint8Array(65536),pollution:new Uint8Array(65536),scar:new Uint8Array(65536),losses:emptyStock(),pantryLost:0,
})
