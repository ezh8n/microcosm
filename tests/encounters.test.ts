import { it,expect } from 'vitest'
import { createWorld,step } from '../src/engine/index.ts'
import { Resource,Terrain } from '../src/engine/types.ts'
import { distance,tile } from '../src/engine/rules.ts'
import { indexFor } from '../src/engine/spatial.ts'
import { addAnimal } from '../src/engine/animals.ts'
import { bearEncounter } from '../src/engine/encounters.ts'
import { rememberRisk,respond } from '../src/engine/response.ts'

function encounter(n=1) {
  const w=createWorld('숲가',n,{wildlife:false,dogs:0,disasters:false,experiment:true})
  w.terrain.fill(Terrain.Forest)
  w.houses=[]
  w.tick=0
  const a=addAnimal(w,'bear',{x:120,y:120})!
  const [p,q]=w.residents
  Object.assign(a.traits,{aggression:95,caution:10,curiosity:70})
  a.hunger=85
  for (const r of w.residents) {
    r.x=a.x+1
    r.y=a.y
    r.thirst=r.hunger=r.fatigue=r.until=0
  }
  return {w,a,p,q}
}

it('사람과 곰의 ID가 같아도 가까운 사람을 알아보고, 경계심이 강한 곰은 도망친다',()=>{
  const {w,a,p}=encounter()
  Object.assign(a.traits,{aggression:0,caution:100})
  a.hunger=10
  expect(a.id).toBe(p.id)
  expect(bearEncounter(w,a,indexFor(w))).toBe(true)
  expect(w.fauna.counts).toMatchObject({encounters:1,attacks:0})
  expect(distance(a,p)).toBeGreaterThan(1)
  expect(a.action).toBe('도주')
  expect(p.safety.scars.at(-1)?.kind).toBe('bear')
  expect(w.events.at(-1)?.animal).toBe(a.id)
  expect(a.memories.at(-1)?.human).toBe(p.id)
})

it('감각 밖의 주민은 곰과 서로를 알 수 없다',()=>{
  const {w,a,p}=encounter()
  p.x+=40
  expect(bearEncounter(w,a,indexFor(w))).toBe(false)
  expect(p.safety.scars).toHaveLength(0)
  expect(w.fauna.counts.encounters).toBe(0)
})

it('강 모서리를 가로질러 공격할 수 없다',()=>{
  const {w,a,p}=encounter()
  p.y++
  w.terrain[tile(a)+1]=Terrain.River
  bearEncounter(w,a,indexFor(w))
  expect(w.fauna.counts.attacks).toBe(0)
  expect(p.health).toBe(100)
})

it('더는 도망칠 수 없는 주민의 사인을 곰으로 분류한다',()=>{
  const {w,a,p}=encounter()
  p.health=3
  step(w)
  expect(w.fauna.counts).toMatchObject({attacks:1,wounds:1})
  expect(p.life.cause).toBe('bear')
  expect(p.action).toBe('dead')
  expect(p.safety.fatal).toBe('bear')
  expect(w.events.some(e=>e.kind==='animal' && e.animal===a.id && e.actors.includes(p.id))).toBe(true)
})

it('가까운 어른의 방어는 아이의 부상을 줄이고 지킨 사람에 대한 신뢰를 높인다',()=>{
  const solo=encounter()
  const {w,a,p,q}=encounter(2)
  p.age=7
  q.life.children=[p.id]
  Object.assign(q.mind.traits,{reciprocity:90,risk:90,caution:5})
  bearEncounter(solo.w,solo.a,indexFor(solo.w))
  bearEncounter(w,a,indexFor(w))
  expect(w.fauna.counts.defenses).toBe(1)
  expect(p.health).toBeGreaterThan(solo.p.health)
  expect(p.mind.bonds.find(b=>b.other===q.id)?.trust).toBeGreaterThan(0)
  expect(a.health).toBeLessThan(100)
  expect(a.action).toBe('도주')
})

it('사람 곁의 어린 자손을 확인한 성체는 새끼 가까이 다가간다',()=>{
  const {w,a,p}=encounter()
  p.x+=3
  const cub=addAnimal(w,'bear',{x:p.x-1,y:p.y})!
  cub.age=1
  a.children=[cub.id]
  a.hunger=10
  const before=distance(a,cub)
  bearEncounter(w,a,indexFor(w))
  expect(a.action).toBe('새끼 보호')
  expect(distance(a,cub)).toBeLessThan(before)
  expect(a.kin[0].id).toBe(cub.id)
})

it('배고픈 곰은 입구에서만 개인 비축분을 먹고 중복 소비하지 않는다',()=>{
  const {w,a,p}=encounter()
  p.x+=25
  p.home=1
  p.account.pantry=1
  w.houses=[{id:1,x:a.x+2,y:a.y,owner:p.id}]
  a.speed=1
  const index=indexFor(w)
  bearEncounter(w,a,index)
  bearEncounter(w,a,index)
  expect(p.account.pantry).toBe(1)
  bearEncounter(w,a,index)
  expect(a.action).toBe('비축분 약탈')
  expect(a.hunger).toBe(35)
  expect(p.account.pantry).toBe(0)
  expect(w.fauna.counts).toMatchObject({raids:1,stolen:1})
  expect(w.totals.consumed.food).toBe(1)
  expect(w.fauna.eaten.food).toBe(0)
  expect(p.mind.memories).toHaveLength(0)
  a.hunger=100
  bearEncounter(w,a,index)
  expect(w.totals.consumed.food).toBe(1)
})

it('건널 수 없는 강 너머 오두막을 포기하고 일반 먹이 탐색으로 돌아간다',()=>{
  const {w,a,p}=encounter()
  p.x+=25
  w.houses=[{id:1,x:a.x+2,y:a.y,owner:p.id}]
  for(let y=0;y<256;y++) w.terrain[tile({x:a.x+1,y})]=Terrain.River
  expect(bearEncounter(w,a,indexFor(w))).toBe(false)
  expect(a.x).toBe(120)
})

it('곰을 겪은 주민은 보이는 곳의 여유 있는 식량 채집에 동행한다',()=>{
  const {w,p,q}=encounter(2)
  w.tick=10
  p.mind.traits.reciprocity=98
  p.inventory.food=0
  const target=tile(q)+3
  w.resource[target]=Resource.Food
  w.amount[target]=4
  q.plan={goal:'gather',target,route:[target,target-1,target-2]}
  rememberRisk(w,p,'bear',{x:p.x-6,y:p.y},80)
  const index=indexFor(w)
  respond(w,p,index)
  expect(p.plan?.target).toBe(q.plan.target)
  expect(index.reservations[target]).toBe(2)
  expect(w.fauna.counts.escorted).toBe(1)
  expect(w.amount[target]).toBe(4)
})
