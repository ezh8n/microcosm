import type { Animal } from './fauna.ts'
import type { House, Resident, World } from './types.ts'
import type { SpatialIndex } from './spatial.ts'
import { route } from './spatial.ts'
import { distance, point, tile } from './rules.ts'
import { animalBond, clamp, fleeAnimal, moveAnimal, nearbyAnimals, rememberAnimal } from './animal-tools.ts'
import { createLog } from './history.ts'
import { rememberRisk, stamp } from './response.ts'
import { bondTo, experience } from './social.ts'
import { dogGuard } from './companions.ts'

function log(w:World,a:Animal,p:Resident | undefined,title:string,reason:string,result:string) {
  const event=createLog(w,'animal',a,p?[p.id]:[],a.name+'의 '+title,reason,result)
  w.events.at(-1)!.animal=a.id
  rememberAnimal(w,a,result,p?.id??null,null,event)
  return event
}

function withdraw(w:World,a:Animal,p:Resident | House,reason:string) {
  a.action='도주'
  a.reason=reason
  fleeAnimal(w,a,p)
  return true
}

function forageAtHouse(w:World,a:Animal,h:House) {
  if (tile(a)!==tile(h)) {
    const next=route(w,a,tile(h))?.at(-1)
    if (next===undefined) return false
    a.action='먹이 탐색'
    a.reason='배가 고파 가까운 오두막에서 먹을 것을 찾습니다.'
    return moveAnimal(w,a,point(next))
  }
  // Actual contents are only inspected on site. Empty visits are remembered
  // so a hungry animal cannot waste every turn inspecting the same house.
  const p=w.residents.find(r=>r.health && r.home===h.id && r.account.pantry>0)
  if (!p) {
    rememberAnimal(w,a,h.id+'번 집에 먹을 것이 없었습니다.')
    return false
  }
  const n=Math.min(a.hunger>=95?2:1,p.account.pantry)
  p.account.pantry-=n
  w.totals.consumed.food+=n
  w.fauna.counts.raids++
  w.fauna.counts.stolen+=n
  a.hunger=clamp(a.hunger-50*n)
  a.action='비축분 약탈'
  a.reason='오두막 안에서 보관해 둔 열매를 발견했습니다.'
  const event=log(w,a,p,'식량 약탈',a.reason,p.name+'의 비축분에서 열매 '+n+'개를 먹었습니다.')
  if (distance(a,p)<=4) experience(w,p,null,event,'danger',a.name+'이 비축해 둔 열매를 먹었습니다.',-12,0)
  return true
}

function volunteer(w:World,q:Resident,p:Resident,a:Animal) {
  if (q.id===p.id || q.age<12 || q.health<50 || q.fatigue>=80 || distance(a,q)>3 ||
      distance(q,p)>2 || q.safety.response==='defend' && w.tick-q.safety.at<8) return false
  const traits=q.mind.traits
  const kin=q.life.partner===p.id || q.life.children.includes(p.id) || p.life.children.includes(q.id)
  const incentive=(kin?55:0)+(bondTo(q,p.id)?.trust??0)+(p.age<12?15:0)
  return incentive+traits.risk*.6+traits.reciprocity*.5-traits.caution*.32-q.safety.fear*.15>42
}

function defend(w:World,a:Animal,p:Resident,helpers:Resident[]) {
  let protection=0
  for (const q of helpers) {
    const m=rememberRisk(w,q,'bear',a,86)
    const reason=p.name+' 곁에서 곰을 발견해 길목을 지킵니다.'
    stamp(w,q,'defend',m,reason,q.name+'이 앞을 막아 함께 곰을 견제했습니다.',p)
    w.events.at(-1)!.animal=a.id
    protection+=12+q.mind.traits.risk*.12
    q.fatigue=clamp(q.fatigue+7)
    q.reason=reason
    q.action='explore'
    q.until=Math.max(q.until,w.tick+3)
    animalBond(w,a,q.id,-12)
    w.fauna.counts.defenses++
  }
  return protection
}

function strike(w:World,a:Animal,p:Resident,protection:number,cub:boolean) {
  const cause=cub?'새끼에게 사람이 가까이 다가왔습니다.':'굶주림과 좁혀진 거리가 경계심보다 커졌습니다.'
  w.fauna.counts.attacks++
  const harm=Math.min(p.health,Math.max(0,Math.round(18+a.traits.aggression*.3+(cub?10:0)-protection)))
  if (harm) {
    w.fauna.counts.wounds++
    p.safety.injury=clamp(p.safety.injury+harm)
    p.health=clamp(p.health-harm)
    if (!p.health) p.safety.fatal='bear'
  }
  if (protection) a.health=clamp(a.health-Math.ceil(protection*.46))
  const result=(harm?p.name+'의 체력이 '+harm+'만큼 줄었습니다.':'이웃들이 막아서 다치지 않았습니다.')+
    (protection?' 방어 중 곰도 다쳤습니다.':'')
  a.reason=cause+' '+result
  a.action='공격'
  const event=log(w,a,p,'공격',cause,result)
  animalBond(w,a,p.id,-20)
  experience(w,p,null,event,'danger',a.name+'의 공격을 받았습니다. '+result,harm?-30:-8,0)
  if (protection && a.health) withdraw(w,a,p,'사람들의 방어로 다쳐 뒤로 물러납니다.')
  return true
}

// One encounter is one active bear turn with at least one person perceived.
// Threats and contact attacks are separate. A clear adjacent step is required
// for contact, so an animal cannot strike through a blocked diagonal.
export function bearEncounter(w:World,a:Animal,index:SpatialIndex) {
  const here={x:a.x,y:a.y}
  const nearby=index.neighbors(w,here,Math.min(a.sense,7)).filter(q=>q.health>0)
  const house=index.nearby(here).filter(h=>(h.integrity??100)>25 && distance(h,a)<=a.sense &&
    !a.memories.some(m=>m.event===null && m.human===null && m.animal===null &&
      w.tick-m.tick<48 && tile(m)===tile(h))).sort((u,v)=>distance(a,u)-distance(a,v))[0]
  const t=a.traits
  const hungry=a.hunger>=64+t.caution*.18-t.curiosity*.1
  if (!nearby.length) {
    if (house && a.age>=2 && hungry) return forageAtHouse(w,a,house)
    if (house && distance(house,a)<=3 && t.caution>t.curiosity && !hungry)
      return withdraw(w,a,house,'낯선 오두막이 가까워 숲으로 돌아갑니다.')
    return false
  }
  w.fauna.counts.encounters++
  const relatives=a.children.length || a.age<2 ? nearbyAnimals(w,a,Math.min(6,a.sense)) : []
  const cub=relatives.find(b=>b.age<2 && a.children.includes(b.id))
  const closest=nearby.sort((u,v)=>distance(u,a)-distance(v,a))[0]
  const p=cub ? nearby.find(q=>distance(q,cub)<=2)??closest:closest
  const gap=distance(a,p)
  const threatened=!!cub && distance(cub,p)<=2
  const history=a.humans.find(b=>b.id===p.id)
  const prior=history?.trust??0
  const adults=nearby.filter(q=>q.age>=12 && distance(a,q)<=4).length
  const drive=t.aggression*.72+a.hunger*.38+t.curiosity*.08-t.caution*.45+
    Math.min(0,prior)*.35-(100-a.health)*.58-Math.min(50,Math.max(0,adults-1)*10)+(threatened?65:0)
  const severity=clamp(42+drive*.5-gap*6)
  for (const q of nearby) {
    if (distance(q,a)>5) continue
    const memory=rememberRisk(w,q,'bear',a,clamp(severity+(gap-distance(q,a))*6))
    if (memory.event===w.events.at(-1)?.id) w.events.at(-1)!.animal=a.id
  }
  if (!history || w.tick-history.tick>48) {
    animalBond(w,a,p.id,a.age<2?-5:-2)
    rememberAnimal(w,a,p.name+'을 '+gap+'칸 거리에서 발견했습니다.',p.id)
  }
  if (a.age<2) {
    const mother=relatives.find(b=>a.parents.includes(b.id) && distance(p,b)>gap)
    if (!mother) return withdraw(w,a,p,'사람을 피해 달아납니다.')
    a.action='도주'
    a.reason='사람이 다가와 가까운 부모에게 돌아갑니다.'
    moveAnimal(w,a,mother)
    return true
  }
  if (a.health<30 || drive<18 && gap<=3) return withdraw(w,a,p,'부상 또는 사람을 경계하는 마음 때문에 물러납니다.')
  let protection=0
  if (gap<=2 && drive>=20) {
    const helpers=nearby.filter(q=>volunteer(w,q,p,a)).slice(0,3)
    protection=defend(w,a,p,helpers)+dogGuard(w,a,p)
    if (drive-protection<18) return withdraw(w,a,p,'여러 사람이 길목을 지켜 접근을 포기했습니다.')
  }
  if (gap<=1 && drive>=60 && (gap===0 || route(w,p,tile(a))?.length===1)) return strike(w,a,p,protection,threatened)
  if (threatened) {
    a.action='새끼 보호'
    a.reason='사람이 새끼 곁에 있어 새끼 가까이 다가가 지킵니다.'
    if (distance(a,cub)>1) moveAnimal(w,a,cub)
    animalBond(w,a,cub.id,3,true)
    return true
  }
  if (house && hungry && drive>=16 && distance(a,house)<=gap+2) return forageAtHouse(w,a,house)
  if (gap<=3) {
    if (drive<36 || a.action==='경계') return withdraw(w,a,p,'가까운 사람과 충돌하지 않도록 물러납니다.')
    a.action='경계'
    a.reason='사람과 가까워져 몸을 세워 위협합니다.'
    log(w,a,p,'경계',a.reason,'걸음을 멈추고 거리를 살핍니다.')
    return true
  }
  return false
}
