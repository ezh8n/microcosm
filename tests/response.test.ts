import { expect, it } from 'vitest'
import { createWorld, step } from '../src/engine/index.ts'
import { TICKS_PER_YEAR, Terrain } from '../src/engine/types.ts'
import { indexFor } from '../src/engine/spatial.ts'
import { distance, tile } from '../src/engine/rules.ts'
import { ignite } from '../src/engine/disasters.ts'
import { rememberRisk, respond, responseStep, unsafe } from '../src/engine/response.ts'
import { bondTo } from '../src/engine/social.ts'

function pair(population=2) {
  const w=createWorld('피난길',population,{disasters:false,experiment:true})
  const [a,b]=w.residents
  const h={id:1,x:130,y:130,owner:a.id,integrity:100}
  w.houses=[h]
  for(const p of [a,b]) {
    p.x=h.x;p.y=h.y
    p.hunger=p.thirst=p.fatigue=p.until=0
    p.mind.traits.reciprocity=90
    p.mind.traits.risk=40
  }
  w.terrain.fill(Terrain.Plain)
  w.tick=1
  return {w,a,b,h}
}

it('근처의 경고는 한 틱 후 도착하며 듣는 사람의 위치와 위험 지역을 구분한다',()=>{
  const {w,a,b}=pair()
  b.x+=3
  const index=indexFor(w)
  ignite(w,'drought',a)
  respond(w,a,index)
  expect(w.relief.pending).toHaveLength(1)
  expect(b.safety.scars).toHaveLength(0)
  responseStep(w,index)
  expect(b.safety.scars).toHaveLength(0)
  w.tick++
  responseStep(w,index)
  expect(b.safety.scars[0]).toMatchObject({from:a.id,x:130,y:130})
  expect(b.mind.memories.at(-1)).toMatchObject({kind:'warning',source:'heard',x:133})
  expect(w.relief.counts.warn).toBe(1)
})

it('전달 사이에 주변을 떠난 주민은 경고를 듣지 못한다',()=>{
  const {w,a,b}=pair()
  const index=indexFor(w)
  ignite(w,'drought',a)
  respond(w,a,index)
  index.remove(b)
  b.x+=10
  index.add(b)
  w.tick++
  responseStep(w,index)
  expect(b.safety.scars).toHaveLength(0)
})

it('아이와 함께 안전한 칸으로 대피하며 경로와 신뢰를 갱신한다',()=>{
  const {w,a,b}=pair()
  b.age=6
  a.life.children=[b.id]
  a.plan={goal:'explore',target:tile(a)+2,route:[tile(a)+2,tile(a)+1]}
  const index=indexFor(w),before={x:a.x,y:a.y}
  const incident=ignite(w,'quake',a)
  w.env.danger.fill(0)
  w.env.blocked.fill(0)
  w.env.danger[tile(a)]=90
  w.env.source[tile(a)]=incident.id
  expect(respond(w,a,index)).toBe(true)
  expect(distance(before,a)).toBe(1)
  expect(distance(a,b)).toBe(0)
  expect(index.count(tile(a))).toBe(2)
  expect(index.reservations[tile(before)+2]).toBe(0)
  expect(w.relief.counts.rescue).toBe(1)
  expect(a.safety.injury).toBeGreaterThan(0)
  expect(bondTo(b,a.id)?.trust).toBeGreaterThan(0)
  expect(w.events.at(-1)?.incident).toBe(incident.id)
})

it('집을 잃은 주민은 잔여 비축분을 중복 인출하지 않고 새 정착 후에만 이주로 집계한다',()=>{
  const {w,a,h}=pair()
  a.home=h.id
  a.account.pantry=4
  const index=indexFor(w)
  ignite(w,'quake',a)
  h.integrity=0
  respond(w,a,index)
  expect(a.home).toBeNull()
  expect(w.env.pantryLost).toBe(4)
  expect(w.relief.counts.migrate).toBe(0)
  expect(index.occupants.get(h.id)).toBe(0)
  const newHouse={id:2,owner:a.id,x:a.x+8,y:a.y,integrity:100}
  w.houses.push(newHouse)
  a.home=2
  w.tick++
  respond(w,a,index)
  w.tick++
  respond(w,a,index)
  expect(w.relief.counts.migrate).toBe(1)
})

it.each([0,60])('부모와 자녀가 대피한 뒤 원래 집의 침수 위험 %i에 따라 수리와 이주를 선택한다',danger=>{
  const {w,a,b,h}=pair(3)
  a.life.children=[b.id]
  b.age=7
  const other=w.residents[2]
  other.life.children=[b.id]
  b.life.parents=[a.id,other.id]
  b.home=a.home=h.id
  h.integrity=0
  const next={id:2,owner:null,x:h.x+5,y:h.y,integrity:100}
  w.houses.push(next)
  w.env.danger[tile(h)]=danger
  // Begin with the family already evacuated to a safe cottage. Neither
  // resident owns it. The child cannot reserve a new bed independently.
  for(const p of [a,b]){
    p.x=next.x;p.y=next.y
    rememberRisk(w,p,'flood',h,90)
  }
  w.tick+=16
  const index=indexFor(w)
  respond(w,a,index)
  respond(w,b,index)
  expect([a.home,b.home]).toEqual([null,null])
  expect(w.relief.counts.migrate).toBe(0)
  step(w,15)
  if(!danger){
    expect(a.reason).toContain('수리')
    expect(w.relief.counts.migrate).toBe(0)
    return
  }
  expect([a.home,b.home]).toEqual([next.id,next.id])
  expect(w.relief.counts.migrate).toBe(2)
  expect(w.relief.events.some(e=>e.kind==='shelter'&&e.actors[1]===b.id)).toBe(true)
})

it('이웃의 수리는 실제 목재가 있어야 진행되며 이웃에 대한 신뢰를 높인다',()=>{
  const {w,a,b,h}=pair()
  b.home=h.id
  h.integrity=25
  const index=indexFor(w)
  rememberRisk(w,a,'typhoon',a,70)
  w.tick+=16
  a.inventory.wood=0
  respond(w,a,index)
  expect(h.integrity).toBe(25)
  if (a.plan) index.reservations[a.plan.target]--
  a.plan=null
  a.inventory.wood=1
  expect(respond(w,a,index)).toBe(true)
  expect(a.inventory.wood).toBe(0)
  expect(h.integrity).toBe(50)
  expect(w.totals.consumed.wood).toBe(1)
  expect(w.relief.counts.repair).toBe(1)
  expect(bondTo(b,a.id)?.trust).toBeGreaterThan(0)
})

it('가까이 있는 자녀에게 과거 재해 지점을 전하고 정착이 달라진다',()=>{
  const {w,a,b}=pair()
  b.age=10
  a.life.children=[b.id]
  b.mind.traits.caution=100
  const index=indexFor(w)
  rememberRisk(w,a,'flood',a,95)
  w.tick=TICKS_PER_YEAR
  expect(unsafe(w,b,tile(a))).toBe(false)
  responseStep(w,index)
  w.tick++
  responseStep(w,index)
  expect(unsafe(w,b,tile(a))).toBe(true)
  expect(b.life.records.at(-1)?.kind).toBe('learn')
  expect(b.safety.fear).toBe(0)
  w.tick+=12*TICKS_PER_YEAR
  expect(unsafe(w,b,tile(a))).toBe(false)
})

it('같은 상태를 복사해 경고 전달과 사망 원인을 재현한다',()=>{
  const w=createWorld('대피',8,{disasters:false,experiment:true})
  const p=w.residents[0]
  p.health=.5
  ignite(w,'fire',p)
  const fork=structuredClone(w)
  step(w,40)
  for(let i=0;i<40;i++) step(fork)
  expect(p.life.cause).toBe('disaster')
  expect(p.safety.fatal).toBe('fire')
  expect(w.relief).toEqual(fork.relief)
  expect(w.residents).toEqual(fork.residents)
})

it('한파를 겪는 사람에게 방을 내주고 긴급 지원은 주는 쪽의 실제 물에서 빠진다',()=>{
  const {w,a,b,h}=pair()
  a.home=h.id
  b.thirst=70
  b.inventory.water=0
  b.safety.cold=30
  a.inventory.water=2
  const index=indexFor(w)
  rememberRisk(w,a,'cold',a,70)
  w.tick+=16
  expect(respond(w,a,index)).toBe(true)
  expect(b.home).toBe(h.id)
  expect(index.occupants.get(h.id)).toBe(2)
  expect(w.relief.counts).toMatchObject({shelter:1,assist:1})
  expect([a.inventory.water,b.inventory.water]).toEqual([1,1])
  expect(bondTo(b,a.id)?.trust).toBeGreaterThan(0)
})

it('같은 한파에도 집 안에서는 추위를 덜 겪는다',()=>{
  const {w,a,b,h}=pair()
  a.home=h.id
  const index=indexFor(w)
  ignite(w,'cold',a)
  respond(w,a,index)
  respond(w,b,index)
  expect(a.safety.cold).toBeLessThan(b.safety.cold)
})

it('가족의 대피 방향을 참고한 이동을 독립 이동과 구분한다',()=>{
  const {w,a,b}=pair()
  a.life.partner=b.id
  b.life.partner=a.id
  a.safety.goal=tile(a)+1
  a.safety.at=w.tick
  const index=indexFor(w)
  ignite(w,'typhoon',a)
  w.env.danger.fill(0)
  w.env.blocked.fill(0)
  w.env.danger[tile(b)]=70
  expect(respond(w,b,index)).toBe(true)
  expect(w.relief.groupMoves).toBe(1)
  expect(w.relief.events.at(-1)).toMatchObject({kind:'flee',leader:a.id,actors:[b.id]})
})
