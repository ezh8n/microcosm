import { mark } from './continuity.ts'
import { nameObservation } from './language.ts'
import { record } from './life.ts'
import { probes } from './probes.ts'
import { unsafe } from './response.ts'
import { BEDS, distance, tile, VISION } from './rules.ts'
import { aidScore, bondTo } from './social.ts'
import { route, type SpatialIndex } from './spatial.ts'
import { SIZE, Terrain, type Point, type Resident, type World } from './types.ts'

// An extra hand nearby can supply a child before the regular parental check.
// Even a willing helper keeps the last unit. Only a parent can carry an
// infant. Without that intervention the caller still runs the old tend().
export function familyCare(w:World,p:Resident,index:SpatialIndex):boolean {
  if (!w.continuity?.options.care || !w.social.options.generations || !p.health ||
      p.age>=12 || !p.life.parents.length) return false
  const threshold=p.age<2 ? 12 : 25
  if ((p.inventory.water || p.thirst<threshold) && (p.inventory.food || p.hunger<threshold)) return false
  const parents:number[]=p.life.parents
  const helpers=index.neighbors(w,p,1).filter(q=>q.health>=50 && q.age>=18 &&
    (parents.includes(q.id) || w.social.options.aid) &&
    (tile(q)===tile(p) || route(w,p,tile(q))?.length===1))
  helpers.sort((a,b)=>Number(parents.includes(b.id))-Number(parents.includes(a.id)))
  let carrier:Resident|undefined
  for (const item of ['water','food'] as const) {
    const need=item==='water'?'thirst':'hunger'
    if (p.inventory[item] || p[need]<threshold) continue
    const donor=helpers.find(q=>q.inventory[item]>=2 && q[need]<65 &&
      (parents.includes(q.id) || aidScore(q,p,item)>0))
    if (!donor) continue
    donor.inventory[item]--
    p.inventory[item]++
    if (item==='water') probes.get(w)?.onWaterTransfer?.(p,donor,'care')
    if (p.age<2 && parents.includes(donor.id) && !unsafe(w,p,tile(donor))) carrier??=donor
    const cause=p.name+'에게 '+(item==='water'?'물이':'열매가')+' 없고 '+(item==='water'?'갈증이 ':'허기가 ')+Math.floor(p[need])+'입니다.'
    const result=donor.name+'에게서 '+(item==='water'?'물':'열매')+' 한 단위를 받았습니다.'
    const event=mark(w,'care',p,donor,cause,result)
    if (++p.life.care===3) {
      for (const member of [p,donor]) record(w,member,'care',event,[p.id,donor.id],result,cause)
    }
  }
  if (!carrier) return false
  if (tile(p)!==tile(carrier)) {
    index.remove(p)
    p.x=carrier.x
    p.y=carrier.y
    index.add(p)
  }
  return true
}

// Re-evaluate moving targets after each step. Never reserve a moving person
// or follow one beyond sight. No running plan is interrupted.
function approach(w:World,p:Resident,index:SpatialIndex,target:Point,reason:string) {
  if (distance(p,target)>VISION || unsafe(w,p,tile(target))) return false
  const next=route(w,p,tile(target))?.pop()
  if (next===undefined || unsafe(w,p,next)) return false
  index.remove(p)
  p.x=next%SIZE
  p.y=Math.floor(next/SIZE)
  index.add(p)
  p.action='move'
  p.until=w.tick+(w.terrain[next]===Terrain.Mountain ? 3 : 2)
  p.reason=reason
  p.mind.influence=null
  w.totals.steps++
  return true
}

function reunite(w:World,p:Resident,index:SpatialIndex,q:Resident,reach:number,reason:string) {
  if (distance(p,q)<=reach || !approach(w,p,index,q,reason)) return false
  if (distance(p,q)<=reach) mark(w,'reunion',p,q,reason,q.name+' 곁으로 돌아왔습니다.')
  return true
}

function moveIn(w:World,p:Resident,index:SpatialIndex,q:Resident) {
  if (!q.home || q.home===p.home || p.account.pantry) return false
  const h=w.houses[q.home-1]
  if (distance(p,h)>VISION || unsafe(w,p,tile(h)) || (h.integrity??100)<=25) return false
  const occupied=index.occupants.get(h.id)??0
  if (occupied+index.reservations[tile(h)]>=BEDS) return false
  // If either partner could move, agree on one destination instead of
  // swapping beds. Food already stored at the old address cannot migrate.
  if (p.home && !q.account.pantry && p.home<q.home) return false
  const reason='동반자 '+q.name+'의 집에 빈자리가 있어 함께 살러 갑니다.'
  if (tile(p)!==tile(h)) return approach(w,p,index,h,reason)
  if (p.home) {
    const old=w.houses[p.home-1]
    if (old.owner===p.id) old.owner=null
    index.occupants.set(old.id,index.occupants.get(old.id)!-1)
  }
  p.home=h.id
  h.owner??=p.id
  index.occupants.set(h.id,occupied+1)
  p.action='rest'
  p.until=w.tick+1
  p.reason=q.name+'과 함께 '+h.id+'번 집에 살기로 했습니다.'
  p.mind.influence=null
  nameObservation(w,p,'home')
  const event=mark(w,'cohabit',p,q,reason,p.reason)
  for (const member of [p,q]) record(w,member,'home',event,[p.id,q.id],p.reason,reason)
  return true
}

export function familyAction(w:World,p:Resident,index:SpatialIndex):boolean {
  const options=w.continuity?.options
  if (!options || !w.social.options.generations || p.plan || p.age<18 || p.health<60 ||
      p.thirst>=50 || p.hunger>=52 || p.fatigue>=52 || !p.inventory.water || !p.inventory.food) return false
  if (options.care) {
    for (const id of p.life.children) {
      const child=w.residents[id-1]
      const d=distance(p,child)
      if (d<=1 || d>VISION || !child.health || child.age>=12) continue
      const needsWater=!child.inventory.water && child.thirst>=25 && p.inventory.water>=2
      const needsFood=!child.inventory.food && child.hunger>=25 && p.inventory.food>=2
      if (!needsWater && !needsFood) {
        if (child.age>=2 || child.life.parents.some(id=>{
          const other=w.residents[id-1]
          return other.health && distance(p,other)<=VISION && distance(other,child)<=1
        })) continue
      }
      const why=child.name+(needsWater?'에게 물을 가져갑니다.':needsFood?'에게 열매를 가져갑니다.':'을 돌보러 갑니다.')
      if (reunite(w,p,index,child,1,why)) return true
    }
  }
  if (!options.household || !p.life.partner) return false
  const q=w.residents[p.life.partner-1]
  if (distance(p,q)>VISION || !q.health || q.life.partner!==p.id ||
      (bondTo(p,q.id)?.trust??0)<0 || (bondTo(q,p.id)?.trust??0)<0) return false
  if (moveIn(w,p,index,q)) return true
  if (!p.home || p.inventory.water<2 || p.inventory.food<2) return false
  return reunite(w,p,index,q,2,'먹을 것과 물을 챙겨 동반자 '+q.name+' 곁으로 갑니다.')
}
