import { isDeepStrictEqual } from 'node:util'
import { expect, it } from 'vitest'
import { createWorld, step } from '../src/engine/index.ts'
import { familyAction, familyCare } from '../src/engine/kinship.ts'
import { familyStep } from '../src/engine/life.ts'
import { probes } from '../src/engine/probes.ts'
import { BEDS, distance, tile, VISION } from '../src/engine/rules.ts'
import { indexFor, SpatialIndex } from '../src/engine/spatial.ts'
import { Terrain, TICKS_PER_DAY, TICKS_PER_YEAR } from '../src/engine/types.ts'
import { decode } from '../src/storage.ts'

function couple(size=2) {
  const w=createWorld('돌봄',size,{continuity:{care:true,household:true},wildlife:false,disasters:false})
  const [a,b]=w.residents, house=w.houses[0]
  house.owner=a.id
  for (const p of [a,b]) {
    Object.assign(p,{x:house.x,y:house.y,home:house.id,age:25,hunger:0,thirst:0,fatigue:0})
    p.inventory.water=p.inventory.food=3
    p.mind.bonds.push({other:p===a?b.id:a.id,trust:40,debt:0,lastTick:0,event:1})
  }
  w.tick=1
  familyStep(w,new SpatialIndex(w))
  expect(a.life.partner).toBe(b.id)
  return {w,a,b,house}
}

function family(size=2) {
  const pair=couple(size), {w}=pair
  const idx=new SpatialIndex(w)
  for (w.tick=8*TICKS_PER_DAY+1;w.tick<TICKS_PER_YEAR;w.tick+=24) {
    familyStep(w,idx)
    if (w.residents.length>size) break
  }
  const child=w.residents[size]
  expect(child.life.parents).toEqual([1,2])
  child.inventory.water=child.inventory.food=0
  child.thirst=child.hunger=15
  return {...pair,child}
}

it('한 칸 안에서 영아를 안고 부모가 가진 여분만 건넨다',()=>{
  const {w,a,b,child}=family()
  child.x++
  const source=tile(child), idx=indexFor(w), rng=w.rng
  const transfers:number[][]=[]
  probes.set(w,{onWaterTransfer:(to,from,kind)=>{
    expect(kind).toBe('care')
    transfers.push([to.id,from.id])
  }})
  const sums=()=>[a,b,child].reduce(([water,food],p)=>[water+p.inventory.water,food+p.inventory.food],[0,0])
  const before=sums()
  expect(familyCare(w,child,idx)).toBe(true)
  expect(child.inventory).toMatchObject({water:1,food:1})
  expect(sums()).toEqual(before)
  expect(transfers).toEqual([[child.id,a.id]])
  expect(idx.count(source)).toBe(0)
  expect(idx.count(tile(a))).toBe(3)
  expect(child.life.care).toBe(4)
  expect(child.life.records.filter(r=>r.kind==='care')).toHaveLength(1)
  expect(familyCare(w,child,idx)).toBe(false)
  expect(w.continuity!.counts.care).toBe(2)
  expect(w.rng).toBe(rng)
})

it('강 모서리 너머나 마지막 한 단위만 남은 부모에게서 새 돌봄을 받을 수 없다',()=>{
  const {w,a,b,child}=family()
  child.x++
  child.y++
  const idx=indexFor(w)
  w.terrain[tile(a)+1]=Terrain.River
  expect(familyCare(w,child,idx)).toBe(false)
  w.terrain[tile(a)+1]=Terrain.Plain
  for (const p of [a,b]) p.inventory.water=p.inventory.food=1
  expect(familyCare(w,child,idx)).toBe(false)
  expect(child.life.care).toBe(2)
  expect(child.inventory).toMatchObject({water:0,food:0})
})

it('두 살부터는 기준이 25로 바뀌고 아이가 다니던 길과 예약을 보존한다',()=>{
  const {w,child}=family()
  child.age=2
  child.x++
  const before=tile(child)
  child.plan={goal:'rest',target:before-1,route:[before-1]}
  const idx=indexFor(w)
  expect(familyCare(w,child,idx)).toBe(false)
  expect(child.life.care).toBe(2)
  child.thirst=25
  expect(familyCare(w,child,idx)).toBe(false)
  expect(child.inventory.water).toBe(1)
  expect(tile(child)).toBe(before)
  expect(child.plan.route).toEqual([before-1])
  expect(idx.reservations[before-1]).toBe(1)
  child.age=12
  child.hunger=70
  expect(familyCare(w,child,idx)).toBe(false)
  expect(child.inventory.food).toBe(0)
})

it('영아가 새로 받은 물을 같은 틱에 한 단위만 마시고 첫 돌봄 사건을 남긴다',()=>{
  const {w,a,b,child}=family()
  a.until=b.until=w.tick+3
  child.thirst=50
  child.hunger=0
  w.continuity!.counts.care=5
  const before=a.inventory.water+b.inventory.water
  step(w)
  expect(child.action).toBe('drink')
  expect(child.inventory.water).toBe(0)
  expect(w.totals.consumed.water).toBe(1)
  expect(a.inventory.water+b.inventory.water).toBe(before-1)
  expect(w.continuity!.counts.care).toBe(6)
  const event=child.life.records.find(r=>r.kind==='care')!.event
  expect(w.events.some(e=>e.id===event && e.actors.includes(child.id))).toBe(true)
})

it('나눔을 허용하면 동의한 이웃이 보급할 수 있지만 아이를 데려가지는 않는다',()=>{
  const {w,a,b,child}=family(3)
  const neighbor=w.residents[2]
  a.x-=6
  b.x-=7
  Object.assign(neighbor,{x:child.x+1,y:child.y,age:25,thirst:0,hunger:0})
  neighbor.mind.traits.reciprocity=100
  neighbor.inventory.food=neighbor.inventory.water=2
  const idx=indexFor(w), before=tile(child)
  w.social.options.aid=false
  expect(familyCare(w,child,idx)).toBe(false)
  expect(child.life.care).toBe(2)
  w.social.options.aid=true
  expect(familyCare(w,child,idx)).toBe(false)
  expect(tile(child)).toBe(before)
  expect(child.life.care).toBe(4)
  expect(neighbor.inventory).toMatchObject({water:1,food:1})
})

it('떨어진 자녀의 보호자가 시야와 이동 비용을 지키며 한 걸음씩 다가간다',()=>{
  const {w,a,b,child}=family()
  w.continuity!.options.household=false
  w.terrain.fill(Terrain.Plain)
  a.x-=2
  b.x-=VISION+1
  const idx=indexFor(w), start=tile(a)
  expect(familyAction(w,b,idx)).toBe(false)
  w.env.danger[start+1]=30
  expect(familyAction(w,a,idx)).toBe(false)
  w.env.danger[start+1]=0
  w.terrain[start+1]=Terrain.Mountain
  expect(familyAction(w,a,idx)).toBe(true)
  expect(a.until).toBe(w.tick+3)
  expect(distance(a,child)).toBe(1)
  expect(idx.count(start)).toBe(0)
  expect(idx.count(start+1)).toBe(1)
  expect(w.totals.steps).toBe(1)
  expect(w.continuity!.counts.reunion).toBe(1)
  expect(familyAction(w,a,idx)).toBe(false)
})

it('신뢰를 잃거나 생존 행동이 급하면 재회 이동을 미룬다',()=>{
  const {w,a,b}=couple()
  w.terrain.fill(Terrain.Plain)
  b.x+=3
  const idx=indexFor(w)
  b.mind.bonds[0].trust=-1
  expect(familyAction(w,a,idx)).toBe(false)
  b.mind.bonds[0].trust=0
  a.thirst=50
  expect(familyAction(w,a,idx)).toBe(false)
  a.thirst=0
  a.plan={goal:'rest',route:[],target:tile(a)}
  expect(familyAction(w,a,idx)).toBe(false)
  a.plan=null
  expect(familyAction(w,a,idx)).toBe(true)
  expect(distance(a,b)).toBe(2)
  expect(w.continuity!.counts.reunion).toBe(1)
  expect(w.residents).toHaveLength(2)
})

it('동거는 직접 도착한 뒤 확정하고 이전 주인의 침상과 소유권을 정리한다',()=>{
  const {w,a,b,house}=couple()
  const old=w.houses[1]
  old.owner=b.id
  b.home=old.id
  b.x++
  const idx=indexFor(w)
  b.account.pantry=1
  expect(familyAction(w,b,idx)).toBe(false)
  expect(b.account.pantry).toBe(1)
  b.account.pantry=0
  expect(familyAction(w,b,idx)).toBe(true)
  expect(b.home).toBe(old.id)
  expect(tile(b)).toBe(tile(house))
  w.tick=b.until
  idx.reservations[tile(house)]=BEDS-1
  expect(familyAction(w,b,idx)).toBe(false)
  idx.reservations[tile(house)]=0
  house.integrity=25
  expect(familyAction(w,b,idx)).toBe(false)
  house.integrity=100
  expect(familyAction(w,b,idx)).toBe(true)
  expect(b.home).toBe(a.home)
  expect(idx.occupants.get(house.id)).toBe(2)
  expect(idx.occupants.get(old.id)).toBe(0)
  expect(old.owner).toBeNull()
  expect(house.owner).toBe(a.id)
  expect(w.continuity!.counts.cohabit).toBe(1)
  expect(familyAction(w,b,idx)).toBe(false)
})

it('두 옵션을 꺼도 기존 부모의 양육은 유지한다',()=>{
  const {w,a,b,child}=family()
  Object.assign(w.continuity!.options,{care:false,household:false})
  b.home=null
  a.until=b.until=w.tick+3
  child.thirst=26
  const old=structuredClone(w),idx=indexFor(w)
  expect(familyCare(w,child,idx)).toBe(false)
  expect(familyAction(w,b,idx)).toBe(false)
  expect(isDeepStrictEqual(w,old)).toBe(true)
  step(w)
  expect(child.inventory.water).toBe(1)
  expect(child.life.care).toBe(3)
  expect(w.continuity!.counts.care).toBe(0)
})

it('한 집으로 옮긴 뒤 저장한 세계와 연속 실행의 행동이 같다',()=>{
  const {w,b}=couple()
  b.home=null
  step(w)
  expect(w.continuity!.counts.cohabit).toBe(1)
  const copy=decode({version:w.version,world:structuredClone(w),selected:b.id,favorites:[b.id],savedAt:0}).world
  step(w,TICKS_PER_DAY)
  step(copy,TICKS_PER_DAY)
  expect(isDeepStrictEqual(w,copy)).toBe(true)
})
