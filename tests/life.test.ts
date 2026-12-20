import { describe, it, expect } from 'vitest'
import { isDeepStrictEqual } from 'node:util'
import { createWorld, step } from '../src/engine/index.ts'
import { closeKin, familyStep, teach } from '../src/engine/life.ts'
import { TICKS_PER_DAY as DAY, TICKS_PER_YEAR as YEAR, type World } from '../src/engine/types.ts'
import { indexFor } from '../src/engine/spatial.ts'
import { advanceUntil } from '../src/engine/advance.ts'
import { sample } from '../scripts/experiment.ts'
import { genealogy } from '../scripts/generations.ts'

// Keep encounters in place to isolate mutual choice from pathfinding and weather.
function household() {
  const w=createWorld('이웃',2)
  const [a,b]=w.residents
  for (const p of [a,b]) {
    Object.assign(p,{x:a.x,y:a.y,home:1,age:25,thirst:0,hunger:0,fatigue:0})
    p.inventory.water=p.inventory.food=2
    p.mind.bonds.push({other:p===a?b.id:a.id,trust:35,debt:0,lastTick:0,event:1})
  }
  w.tick=1
  return w
}
function tryBirth(w:World) {
  for (w.tick=8*DAY+1;w.tick<YEAR && w.residents.length===2;w.tick+=24) {
    familyStep(w,indexFor(w))
    if (w.residents.length>2) return
  }
}
function newFamily() {
  const w=household()
  familyStep(w,indexFor(w))
  tryBirth(w)
  expect(w.residents.length).toBe(3)
  return w
}

describe('동반자와 세대',()=>{
  it('성년, 가까운 거리와 쌍방의 신뢰를 모두 요구한다',()=>{
    const w=household()
    const [a,b]=w.residents
    b.age=17
    familyStep(w,indexFor(w))
    expect(a.life.partner).toBeNull()
    b.age=24
    b.mind.bonds[0].trust=-5
    familyStep(w,indexFor(w))
    expect(a.life.partner).toBeNull()
    b.mind.bonds[0].trust=15
    b.x+=4
    familyStep(w,indexFor(w))
    expect(a.life.partner).toBeNull()
    b.x-=4
    familyStep(w,indexFor(w))
    expect(a.life.partner).toBe(b.id)
    expect(b.life.partner).toBe(a.id)
    expect(a.life.pairedAt).toBe(b.life.pairedAt)
    expect(a.life.records.at(-1)?.kind).toBe('partner')
  })
  it('집이나 여유 물자가 없으면 시간이 흘러도 출산하지 않는다',()=>{
    for (const problem of ['home','food','water'] as const) {
      const w=household()
      const a=w.residents[0]
      familyStep(w,indexFor(w))
      if (problem==='home') a.home=null
      else a.inventory[problem]=0
      tryBirth(w)
      expect(w.residents).toHaveLength(2)
    }
  })
  it('자녀에게 전달한 물과 열매를 보존하고, 형질은 부모 평균 주변에서 변한다',()=>{
    const w=household(), initial=sample(w)
    const [a,b]=w.residents
    familyStep(w,indexFor(w))
    tryBirth(w)
    const c=w.residents[2]
    expect(sample(w,initial).inventory).toEqual(initial.inventory)
    expect(c.inventory).toEqual({water:1,food:1,wood:0,stone:0})
    expect(c.life).toMatchObject({generation:2,parents:[1,2],care:2,born:w.tick})
    expect(c.mind.memories).toEqual([])
    expect(c.spring).toBeNull()
    expect(c.mind.bonds).toEqual([])
    for (const k of ['risk','reciprocity','caution'] as const) {
      const mean=Math.round((a.mind.traits[k]+b.mind.traits[k])/2)
      expect(Math.abs(c.mind.traits[k]-mean)).toBeLessThanOrEqual(12)
    }
    for (const p of [a,b]) expect(p.life.children).toEqual([3])
    expect(closeKin(w,a,c)).toBe(true)
    expect(isDeepStrictEqual(w,newFamily())).toBe(true)
  })
  it('직계, 형제자매와 사촌 관계를 구분한다',()=>{
    const w=createWorld('나무',10)
    const list=w.residents
    list[2].life.parents=[1,2]
    list[3].life.parents=[1,2]
    list[5].life.parents=[3,5]
    list[7].life.parents=[4,7]
    list[9].life.parents=[6,9]
    expect(closeKin(w,list[0],list[9])).toBe(true)
    expect(closeKin(w,list[2],list[3])).toBe(true)
    expect(closeKin(w,list[5],list[7])).toBe(true)
    expect(closeKin(w,list[4],list[6])).toBe(false)
  })
  it('아이에게 물 긷기와 돌봄 경험을 남기고 양육자 부재 시에는 물자를 만들지 않는다',()=>{
    const w=newFamily()
    const [p,q,c]=w.residents
    const source=w.resource.indexOf(4)
    c.x+=10
    teach(w,p,source)
    expect(c.spring).toBeNull()
    c.x=p.x
    teach(w,p,source)
    expect(c.spring).toBe(source)
    expect(c.life.records.at(-1)?.kind).toBe('learn')
    p.until=q.until=w.tick+80
    c.inventory.food=0
    c.hunger=28
    const before=sample(w)
    step(w)
    expect(c.inventory.food).toBe(1)
    expect(c.life.care).toBe(3)
    sample(w,before)
    for (const r of [p,q]) Object.assign(r,{health:1,thirst:100})
    step(w)
    expect(c.life.records.filter(r=>r.kind==='loss')).toHaveLength(2)
    expect(c.life.parents).toEqual([1,2])
    const care=c.life.care
    step(w,24)
    sample(w,before)
    expect(c.life.care).toBe(care)
  })
  it('노쇠 사망은 집과 관계를 정리하고 개인 생애와 사별 기록은 남는다',()=>{
    const w=newFamily()
    const [a,b]=w.residents
    a.age=a.life.lifespan-1
    w.tick=YEAR-33
    const t=w.tick
    step(w)
    expect(a.life).toMatchObject({cause:'age',died:t+1,partner:null,pairedAt:null})
    expect(a.action).toBe('dead')
    expect(b.life.partner).toBeNull()
    expect(b.life.records.some(r=>r.kind==='loss')).toBe(true)
    expect(indexFor(w).occupants.get(1)).toBe(1)
    step(w,DAY*12)
    expect(a.life.records.at(-1)?.kind).toBe('death')
    expect(a.life.records.filter(r=>r.kind==='death')).toHaveLength(1)
  })
  it('첫 출생 탐색과 직접 실행이 일치하고 첫 생일과 시드 재현을 검증한다',()=>{
    const w=createWorld('해솔섬')
    const res=advanceUntil(w,'birth')
    expect(res.child).toBe(31)
    expect(w.events.find(e=>e.id===res.event)?.kind).toBe('birth')
    const other=createWorld('해솔섬')
    step(other,res.ticks)
    expect(isDeepStrictEqual(other,w)).toBe(true)
    const copy=structuredClone(w)
    step(w,YEAR-1)
    expect(w.residents[30].age).toBe(0)
    step(w)
    expect(w.residents[30].age).toBe(1)
    advanceUntil(copy,'year')
    expect(isDeepStrictEqual(w,copy)).toBe(true)
    expect(genealogy(w).births).toBeGreaterThan(0)
  },30000)
  it('외딴 섬의 탐색은 1년 후 멈추고 세대 비활성 상태에는 출생이 없다',()=>{
    const w=createWorld('홀로',1)
    expect(advanceUntil(w,'family')).toEqual({ticks:YEAR,event:null,child:null})
    const m2=createWorld('해솔섬',30,{generations:false})
    expect(advanceUntil(m2,'birth').child).toBeNull()
    expect(m2.residents).toHaveLength(30)
    expect(m2.residents.every(p=>!p.life.partner)).toBe(true)
  },30000)
})
