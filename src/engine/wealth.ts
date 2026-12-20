import { emptyStock, ITEMS } from './rules.ts'
import { TICKS_PER_DAY, type Account, type Economy, type Item, type Resident, type World } from './types.ts'

export const PANTRY_CAP=16
export const MAX_LEDGER=120
export const MAX_REGULARS=8
export const MAX_VISITS=2048
export const M3_OPTIONS = { stockpile:false, barter:false, skills:false, inheritance:false } as const
export const MARKET_WINDOW=3*TICKS_PER_DAY

export function createAccount():Account {
  return {pantry:0,harvested:emptyStock(),deposited:0,withdrawn:0,inherited:0,trades:0,regulars:[],last:null}
}
export function createEconomy():Economy {
  return {pending:[],ledger:[],visits:[],totals:{
    trades:0,offered:0,declined:0,expired:0,repeated:0,deposited:0,withdrawn:0,redistributed:0,inherited:0,
  }}
}

// Physical units, not currency. A resident's share in the cottage is counted only once.
export function wealth(p:Resident) {
  const s=p.inventory
  return s.food+s.water+s.wood+s.stone+p.account.pantry
}
export function gini(values:readonly number[]) {
  let weighted=0,total=0
  const sorted=[...values].sort((a,b)=>a-b)
  for (let i=0;i<sorted.length;i++) {
    const v=sorted[i]
    if (v<0 || !Number.isFinite(v)) throw RangeError('재산은 유한한 음이 아닌 수여야 합니다.')
    weighted+=(2*i+1-sorted.length)*v
    total+=v
  }
  return total ? weighted/(total*sorted.length) : 0
}

export function skill(p:Resident,item:Item) {
  const units=p.account.harvested[item]
  return units>=60 ? 3 : units>=24 ? 2 : units>=8 ? 1 : 0
}

export function specialty(p:Resident):Item|null {
  // Compare experience to typical demand. An equal score leaves the resident unspecialised.
  const s=p.account.harvested
  let best=7, chosen:Item|null=null
  for (const item of ITEMS) {
    const score=item==='water' ? s[item]*.8:s[item]
    if (score>best) {best=score;chosen=item}
    else if (score===best) chosen=null
  }
  return chosen
}

export function role(p:Resident) {
  if (p.age<12) return '성장 중'
  const type=specialty(p)
  return type ? {food:'열매 채집가',water:'물지게꾼',wood:'나무꾼',stone:'채석공'}[type] : '자급 생활'
}

export const household=(p:Resident)=>p.home ?? -p.id

// A market is an observation of repeated trade among distinct households in one area.
// Group by 8-tile spatial bucket and retain an actual transaction coordinate.
export function markets(w:World) {
  const zones=new Map<number,{x:number;y:number;trades:number;tick:number;homes:Set<number>}>()
  for (const v of w.economy.visits) {
    if (w.tick-v.tick>=MARKET_WINDOW || v.a===v.b) continue
    const k=(v.y>>3)*32+(v.x>>3)
    let z=zones.get(k)
    if (!z) zones.set(k,z={x:v.x,y:v.y,trades:0,tick:v.tick,homes:new Set()})
    z.trades++
    z.homes.add(v.a).add(v.b)
    z.x=v.x
    z.y=v.y
    z.tick=v.tick
  }
  return Array.from(zones.values()).filter(z=>z.trades>=3 && z.homes.size>=3)
    .map(({homes,...z})=>({...z,households:homes.size}))
    .sort((a,b)=>b.trades-a.trades || b.tick-a.tick)
}
