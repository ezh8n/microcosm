import { it, expect } from 'vitest'
import { createWorld } from '../src/engine/index.ts'
import { Resource, Terrain,TICKS_PER_DAY } from '../src/engine/types.ts'
import { tile } from '../src/engine/rules.ts'
import { indexFor } from '../src/engine/spatial.ts'
import { addAnimal,killAnimal } from '../src/engine/animals.ts'
import { dogInteraction } from '../src/engine/companions.ts'
import { bearEncounter } from '../src/engine/encounters.ts'
import { probes } from '../src/engine/probes.ts'
import { ignite } from '../src/engine/disasters.ts'

function pair() {
  const w=createWorld('산책',2,{wildlife:false,experiment:true,disasters:false,dogs:0})
  const [p,q]=w.residents
  w.terrain.fill(Terrain.Plain)
  w.houses=[]
  const a=addAnimal(w,'dog',{x:110,y:120})!
  Object.assign(a.traits,{friendly:80,aggression:70,caution:12})
  for (const r of [p,q]) {
    r.age=25
    r.x=a.x
    r.y=a.y
    r.hunger=r.thirst=r.fatigue=0
    r.inventory.food=r.inventory.water=4
    r.mind.traits.reciprocity=100
    r.mind.traits.caution=10
  }
  const feed=()=>{
    w.tick+=16
    a.thirst=0
    a.hunger=65
    return dogInteraction(w,a,indexFor(w))
  }
  return {w,a,p,q,feed}
}

function bonded() {
  const s=pair()
  for(let i=0;i<3;i++) s.feed()
  return s
}

it('반복된 접촉 후 양쪽이 신뢰할 때만 동행한다',()=>{
  const {w,a,p,feed}=pair()
  feed()
  feed()
  expect(a.owner).toBeNull()
  feed()
  expect(a.owner).toBe(p.id)
  expect(p.pets[0]).toMatchObject({contacts:3,id:a.id,trust:36})
  expect(a.humans[0].trust).toBe(57)
  expect(p.inventory.food).toBe(1)
  expect(w.fauna.counts).toMatchObject({bonds:1,dogFood:3,petFood:0})
  expect(p.life.records.at(-1)?.kind).toBe('companion')
  expect(w.events.filter(e=>e.bond)).toHaveLength(1)
  expect(w.events.at(-1)?.animal).toBe(a.id)
})

it('길들이기를 끄면 상호작용이 반복되어도 비축물과 소유 상태가 유지된다',()=>{
  const {w,a,p,feed}=pair()
  w.nature.taming=false
  for(let i=0;i<8;i++) feed()
  expect(a.owner).toBeNull()
  expect(p.inventory.food).toBe(4)
  expect(p.pets).toHaveLength(0)
})

it('자신이 굶주린 주민은 개에게 마지막 식량을 주지 않는다',()=>{
  const {p,w,feed}=bonded()
  p.hunger=92
  expect(feed()).toBe(false)
  expect(p.inventory.food).toBe(1)
  expect(w.fauna.counts.petFood).toBe(0)
})

it('식량비 대조 실험은 이미 동행 중일 때 사람의 식량비만 지원한다',()=>{
  const {p,w,a,feed}=pair()
  probes.set(w,{freeDogFood:true})
  for(let i=0;i<4;i++) feed()
  expect(w.fauna.counts).toMatchObject({dogFood:3,petFood:1,subsidy:1})
  expect(w.totals.consumed.food).toBe(3)
  expect(p.inventory.food).toBe(1)
  a.thirst=70
  dogInteraction(w,a,indexFor(w))
  expect(w.totals.consumed.water).toBe(1)
  expect(p.inventory.water).toBe(3)
  expect(w.fauna.counts).toMatchObject({petWater:1,dogWater:1})
})

it('보호자 사망 뒤 근처 자녀와 교감하고 반복된 돌봄으로 다시 입양된다',()=>{
  const {p,w,a,q,feed}=bonded()
  p.health=0
  p.life.children=[q.id]
  feed()
  expect(a.owner).toBeNull()
  expect(a.action).toBe('애도')
  expect(q.pets[0].trust).toBeGreaterThan(0)
  feed()
  feed()
  expect(a.owner).toBe(q.id)
  expect(w.fauna.counts.adopted).toBe(1)
  killAnimal(w,a,'수명을 다했습니다.')
  expect(q.life.records.at(-1)?.text).toContain('떠나보냈습니다')
  expect(a.owner).toBeNull()
})

it('돌봄이 오래 끊기면 야생으로 돌아간다',()=>{
  const {p,w,a,feed}=bonded()
  w.tick+=6*TICKS_PER_DAY
  feed()
  expect(a.former).toBe(p.id)
  expect(a.owner).toBeNull()
  expect(w.fauna.counts.abandoned).toBe(1)
})

it('경고를 받은 주민에게만 곰의 위치를 알린다',()=>{
  const {p,w,a}=bonded()
  addAnimal(w,'bear',{x:a.x+6,y:a.y})
  probes.set(w,{noDogWarnings:true})
  dogInteraction(w,a,indexFor(w))
  expect(p.safety.scars).toHaveLength(0)
  probes.delete(w)
  dogInteraction(w,a,indexFor(w))
  expect(p.safety.scars[0].kind).toBe('bear')
  expect(w.fauna.counts.dogWarnings).toBe(1)
})

it('근처 재해를 감지한 개의 경고는 재해 ID와 함께 저장된다',()=>{
  const {p,w,a}=bonded()
  const h=ignite(w,'fire',{x:a.x+4,y:a.y})
  dogInteraction(w,a,indexFor(w))
  expect(p.safety.scars[0]).toMatchObject({kind:'fire',incident:h.id})
  expect(w.fauna.counts.dogWarnings).toBe(1)
})

it('같은 체크포인트에서 방어만 끄면 아이가 더 큰 피해를 받는다',()=>{
  function run(disabled:boolean) {
    const {p,w,a,q}=bonded()
    p.x+=6
    q.age=5
    p.life.children=[q.id]
    const bear=addAnimal(w,'bear',{x:a.x+1,y:a.y})!
    Object.assign(bear.traits,{aggression:98,caution:0})
    bear.hunger=95
    probes.set(w,{noDogProtection:disabled})
    bearEncounter(w,bear,indexFor(w))
    return {hp:q.health,count:w.fauna.counts.dogGuards}
  }
  const guarded=run(false),alone=run(true)
  expect(guarded.count).toBe(1)
  expect(alone.count).toBe(0)
  expect(guarded.hp).toBeGreaterThan(alone.hp)
})

it('채집 보조는 실제 자원에서 한 단위만 전달한다',()=>{
  const {p,w,a}=pair()
  const i=tile(a)
  w.resource[i]=Resource.Food
  w.amount[i]=5
  a.owner=p.id
  a.thirst=a.hunger=0
  p.inventory.food=0
  dogInteraction(w,a,indexFor(w))
  expect(w.amount[i]).toBe(4)
  expect(p.inventory.food).toBe(1)
  expect(w.totals.gathered.food).toBe(1)
  expect(w.fauna.counts.hunts).toBe(0)
  expect(a.action).toBe('채집 보조')
})

it('울창한 숲에서는 짐승을 추적해 같은 식량 한도 안에서 사냥을 돕는다',()=>{
  const {p,w,a}=pair()
  const i=tile(a)
  w.terrain.fill(Terrain.Forest)
  w.weather='맑음'
  w.resource[i]=Resource.Food
  w.amount[i]=5
  a.owner=p.id
  a.thirst=a.hunger=0
  p.inventory.food=0
  dogInteraction(w,a,indexFor(w))
  expect(w.amount[i]).toBe(4)
  expect(w.totals.gathered.food).toBe(1)
  expect(w.fauna.counts.hunts).toBe(1)
  expect(a.action).toBe('사냥 보조')
})
