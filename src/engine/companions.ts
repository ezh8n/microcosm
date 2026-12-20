import { Resource,Terrain,SIZE,TICKS_PER_DAY, type Resident,type World } from './types.ts'
import type { Animal } from './fauna.ts'
import { animalBond,clamp,fleeAnimal,moveAnimal,nearbyAnimals,rememberAnimal } from './animal-tools.ts'
import { CAPACITY,RESOURCE_MAX,distance,point,tile } from './rules.ts'
import { route,type SpatialIndex } from './spatial.ts'
import { createLog } from './history.ts'
import { experience } from './social.ts'
import { record } from './life.ts'
import { probes } from './probes.ts'
import { rememberRisk } from './response.ts'
import { random } from './random.ts'

const kin=(owner:Resident,p:Resident)=>owner.id===p.id || owner.life.children.includes(p.id) ||
  owner.life.partner===p.id || owner.life.parents.some(id=>id===p.id)
const esteem=(a:Animal,p:Resident)=>a.humans.find(b=>b.id===p.id)?.trust??0
const affection=(p:Resident,a:Animal)=>p.pets.find(b=>b.id===a.id)
function connect(w:World,p:Resident,a:Animal,human:number,dog:number) {
  const old=p.pets.findIndex(b=>b.id===a.id)
  const b=old<0?{id:a.id,tick:w.tick,trust:0,contacts:0}:p.pets.splice(old,1)[0]
  b.tick=w.tick
  b.contacts++
  b.trust=Math.max(-100,Math.min(100,b.trust+human))
  p.pets.push(b)
  if (p.pets.length>12) {
    const i=p.pets.findIndex(b=>w.fauna.animals[b.id-1].owner!==p.id)
    if (i>=0) p.pets.splice(i,1)
  }
  return animalBond(w,a,p.id,dog)
}

function note(w:World,a:Animal,p:Resident,action:string,cause:string,text:string,mood:number,milestone=false) {
  const id=createLog(w,'companion',a,[p.id],a.name+' · '+action,cause,text)
  const e=w.events.at(-1)!
  e.animal=a.id
  const prev=a.memories.findLast(m=>m.human===p.id && m.event!==null)
  if (prev?.event) e.previous=prev.event
  if (p.health) {
    experience(w,p,null,id,'companion',text,mood,0)
    if (milestone) record(w,p,'companion',id,[p.id],text,cause)
  }
  rememberAnimal(w,a,text,p.id,null,id)
  return e
}

export function dogDied(w:World,a:Animal) {
  if (!a.owner) return
  const p=w.residents[a.owner-1]
  if (p.health) note(w,a,p,'작별',a.cause,p.name+'이 함께 지냈던 '+a.name+'을 떠나보냈습니다.',-27,true)
  a.former=a.owner
  a.owner=null
}

function separate(w:World,a:Animal,owner:Resident) {
  const missing=w.tick-(a.lastCare??w.tick)
  const abandoned=owner.health>0 && missing>TICKS_PER_DAY && owner.hunger>75 &&
    owner.inventory.food===0 && owner.mind.traits.reciprocity<55
  if (owner.health && !abandoned && missing<6*TICKS_PER_DAY) return false
  a.owner=null
  a.former=owner.id
  a.lastCare=w.tick
  if (!owner.health) {
    a.action='애도'
    a.reason='보호자를 잃어 익숙한 가족 곁을 맴돕니다.'
    note(w,a,owner,a.action,a.reason,owner.name+'이 돌아오지 않아 '+a.name+'이 홀로 남았습니다.',0)
    for (const id of owner.life.children) {
      const q=w.residents[id-1]
      if (!q.health || distance(a,q)>a.sense) continue
      connect(w,q,a,8,15)
      note(w,a,q,'가족',a.reason,q.name+'이 부모와 지내던 '+a.name+'에게 다가갔습니다.',3,true)
    }
  } else {
    a.action='독립'
    a.reason=abandoned?'보호자가 굶주려 돌봄을 포기했습니다.':'오랫동안 돌봄을 받지 못해 야생으로 돌아갑니다.'
    connect(w,owner,a,-30,-55)
    note(w,a,owner,a.action,a.reason,a.name+'이 '+owner.name+' 곁을 떠났습니다.',-12,true)
    w.fauna.counts.abandoned++
  }
  return true
}

function maybeBond(w:World,a:Animal,p:Resident) {
  const b=affection(p,a)!
  if (a.owner || b.contacts<3 || b.trust<26 || esteem(a,p)<38 || p.age<8 ||
      p.hunger>63 || p.thirst>63 || p.health<45 || p.pets.some(link=>w.fauna.animals[link.id-1].owner===p.id)) return
  a.owner=p.id
  a.lastCare=w.tick
  a.den={x:a.x,y:a.y}
  a.action=a.former?'재입양':'동행'
  a.reason='반복된 돌봄과 교감으로 서로를 신뢰하게 되었습니다.'
  const event=note(w,a,p,a.action,a.reason,p.name+'과 '+a.name+'이 함께 살기 시작했습니다.',15,true)
  event.bond=true
  w.fauna.counts.bonds++
  if (a.former) w.fauna.counts.adopted++
}

// The cost probe intervenes *after* the same offer has qualified. A resident
// without food never feeds a companion, even when the cost is subsidized.
function feed(w:World,a:Animal,p:Resident) {
  const water=a.thirst>=42 && a.thirst>=a.hunger-8
  const item=water?'water':'food'
  const need=water?'thirst':'hunger'
  if (a[need]<39 || p[need]>=63 || p.inventory[item]===0 || p.age<8 || p.health<36) return false
  const score=p.mind.traits.reciprocity*.5+(affection(p,a)?.trust??0)*.4+
    (a.owner===p.id?24:0)+a[need]*.42-p[need]*.6-p.mind.traits.caution*.12
  if (score<(p.inventory[item]===1?65:23)) return false
  const c=w.fauna.counts
  const subsidy=!water && a.owner && probes.get(w)?.freeDogFood
  if (subsidy) c.subsidy++
  else {
    p.inventory[item]--
    w.totals.consumed[item]++
    if (water) c.dogWater++
    else c.dogFood++
  }
  if (a.owner) {
    if (water) c.petWater++
    else c.petFood++
  }
  a[need]=clamp(a[need]-(water?55:50))
  a.action='급식'
  a.reason=p.name+'이 여유 있는 '+(water?'물을':'열매를')+' 나눠주었습니다.'
  note(w,a,p,a.action,a.reason,a.name+'이 '+p.name+'에게 '+(water?'물':'먹이')+'을 받았습니다.',3)
  connect(w,p,a,12,19)
  return true
}

function warn(w:World,a:Animal,p:Resident) {
  if (probes.get(w)?.noDogWarnings || w.tick-(a.watched??-100)<24 || distance(a,p)>6) return false
  const bear=nearbyAnimals(w,a,a.sense).find(b=>b.species==='bear' && distance(b,p)<=9)
  const hazard=w.env.incidents.find(h=>h.ended===null && distance(a,h)<=a.sense && distance(p,h)<=h.radius+4)
  const threat=bear??hazard
  if (!threat) return false
  const kind=bear?'bear':hazard!.kind
  if (p.safety.scars.some(m=>m.kind===kind && w.tick-m.tick<24 && distance(m,threat)<=4)) return false
  a.watched=w.tick
  a.action='경고'
  a.reason='근처에 '+(bear?'곰이 나타나':'재해가 닥쳐')+' 짖어 위험을 알립니다.'
  const m=rememberRisk(w,p,kind,threat,82,bear?undefined:hazard?.id)
  const e=note(w,a,p,a.action,a.reason,a.name+'의 짖는 소리에 '+p.name+'이 위험한 위치를 살핍니다.',-3)
  e.previous=m.event
  m.event=e.id
  connect(w,p,a,5,3)
  w.fauna.counts.dogWarnings++
  return true
}

// Called during a bear's decision. A dog can guard a family member or a
// neighbour by the home only if it is actually near both the person and bear.
export function dogGuard(w:World,bear:Animal,p:Resident) {
  if (!w.nature.taming || probes.get(w)?.noDogProtection) return 0
  for (const a of nearbyAnimals(w,bear,3)) {
    if (!a.owner || a.species!=='dog' || distance(a,p)>3 || a.health<42 || a.fatigue>80 ||
        a.hunger>=80 || a.thirst>=80 || a.action==='보호' && w.tick<a.until) continue
    const owner=w.residents[a.owner-1]
    if (!owner.health || !kin(owner,p) && !(p.home && p.home===owner.home && distance(a,w.houses[p.home-1])<=3)) continue
    const resolve=esteem(a,owner)+a.traits.aggression*.45-a.traits.caution*.28
    if (resolve<22) continue
    a.action='보호'
    a.reason=p.name+' 곁에 곰이 나타나 앞을 막고 짖습니다.'
    a.fatigue=clamp(a.fatigue+13)
    if (distance(a,bear)<=1) a.health-=9
    note(w,a,p,a.action,a.reason,a.name+'이 '+p.name+' 곁을 지켰습니다.',8)
    connect(w,p,a,9,5)
    animalBond(w,a,bear.id,-20,true)
    w.fauna.counts.dogGuards++
    return 21+Math.round(resolve*.12)
  }
  return 0
}

// Tracks are a proxy for small game sharing the forest's local food budget.
// Heavy rainfall washes scent away. Depleted patches cannot produce prey.
function tracks(w:World,i:number,a:Animal) {
  if (w.terrain[i]!==Terrain.Forest || w.amount[i]<2) return false
  const site=point(i)
  let trees=0
  for(let y=Math.max(0,site.y-1);y<=Math.min(SIZE-1,site.y+1);y++) {
    for(let x=Math.max(0,site.x-1);x<=Math.min(SIZE-1,site.x+1);x++) {
      if (w.terrain[y*SIZE+x]===Terrain.Forest) trees++
    }
  }
  const scent=trees*3+w.amount[i]*4+a.sense+a.traits.curiosity*.15-(w.weather==='비'?22:0)
  return trees>=5 && scent>=47
}

// A search succeeds only on a real food cell while the companion can hand the
// find to its carer. The same cell therefore cannot feed a second agent twice.
function assist(w:World,a:Animal,p:Resident,index:SpatialIndex) {
  if (p.inventory.food>=CAPACITY.food || p.hunger<24 && p.inventory.food>1 || a.fatigue>65) return false
  const i=index.nearest(w,a,Resource.Food,Math.min(4,a.sense))
  if (i<0 || index.reservations[i] || w.env.danger[i] || distance(point(i),p)>3) return false
  const game=tracks(w,i,a)
  if (tile(a)!==i) {
    const step=route(w,a,i)?.at(-1)
    if (step===undefined) return false
    a.action=game?'추적':'정찰'
    a.reason=game?'울창한 숲에서 작은 짐승이 남긴 냄새를 따라갑니다.':'보호자 근처에서 먹을 것이 있는 곳을 찾습니다.'
    return moveAnimal(w,a,point(step))
  }
  if (distance(a,p)>1 || distance(a,p) && route(w,a,tile(p))?.length!==1) return false
  if (w.amount[i]===RESOURCE_MAX[Resource.Food]) w.depleted.push(i)
  w.amount[i]--
  p.inventory.food++
  p.account.harvested.food++
  w.totals.gathered.food++
  probes.get(w)?.onGather?.(p,i,1)
  a.fatigue+=game?10:6
  a.action=game?'사냥 보조':'채집 보조'
  a.reason=game?'숲에서 작은 짐승의 흔적을 찾아 사냥을 도왔습니다.':'냄새를 따라 주변에서 열매를 찾아왔습니다.'
  note(w,a,p,a.action,a.reason,game
    ?a.name+'의 추적으로 '+p.name+'이 숲에서 사냥해 식량 한 단위를 얻었습니다.'
    :a.name+'이 찾아온 열매 하나를 '+p.name+'이 챙겼습니다.',5)
  connect(w,p,a,6,4)
  if (game) w.fauna.counts.hunts++
  return true
}

export function dogInteraction(w:World,a:Animal,index:SpatialIndex) {
  const owner=a.owner?w.residents[a.owner-1]:null
  if (owner && separate(w,a,owner)) return true
  const residents=index.neighbors(w,{x:a.x,y:a.y},Math.min(7,a.sense)).filter(p=>p.health>0)
  if (!residents.length) return false
  const family=owner??(a.former?w.residents[a.former-1]:null)
  const score=(p:Resident)=>esteem(a,p)+(family && kin(family,p)?22:0)+(p.id===a.owner?65:0)-distance(a,p)*7
  const p=residents.reduce((best,q)=>score(q)>score(best)?q:best)
  const gap=distance(a,p)
  const affinity=a.traits.friendly+esteem(a,p)+a.traits.curiosity*.3-a.traits.caution*.55
  if (!owner && affinity<10 && gap<=2 && a.hunger<70) {
    a.action='도주'
    a.reason='낯선 사람을 경계해 거리를 둡니다.'
    return fleeAnimal(w,a,p)
  }
  if (!w.nature.taming) return false
  if (owner && kin(owner,p) && warn(w,a,p)) return true
  if (gap>1) {
    if (owner || affinity<10 || a.hunger>72 || a.thirst>70 || random(a)>.68) return false
    const next=route(w,a,tile(p))?.at(-1)
    if (next===undefined) return false
    a.action='교감'
    a.reason='가까운 사람에게 조심스럽게 다가갑니다.'
    return moveAnimal(w,a,point(next))
  }
  if (gap && route(w,a,tile(p))?.length!==1) return false
  if (owner && !kin(owner,p)) return false
  if (feed(w,a,p)) {
    a.lastCare=w.tick
    maybeBond(w,a,p)
    return true
  }
  if (a.hunger>=44 || a.thirst>=42 || a.fatigue>=72 || p.hunger>60 || p.thirst>60 || p.fatigue>78) return false
  if (owner && p.id===owner.id && assist(w,a,p,index)) return true
  const last=affection(p,a)?.tick
  if (last!==undefined && w.tick-last<(owner?64:16)) return false
  const willingness=p.mind.traits.reciprocity*.45-p.mind.traits.caution*.22+affinity*.42
  if (willingness<16 || random(a)>.62) return false
  a.action='놀이'
  a.reason='여유가 생겨 '+p.name+'과 어울립니다.'
  note(w,a,p,a.action,a.reason,p.name+'이 '+a.name+'과 놀며 기분이 나아졌습니다.',7)
  connect(w,p,a,9,14)
  a.lastCare=w.tick
  a.fatigue+=4
  w.fauna.counts.play++
  maybeBond(w,a,p)
  return true
}
