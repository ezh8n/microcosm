import { it,expect } from 'vitest'
import { isDeepStrictEqual } from 'node:util'
import { createWorld,step } from '../src/engine/index.ts'
import { TICKS_PER_YEAR as YEAR,type World } from '../src/engine/types.ts'
import { confirmSignal,riskClarity,validContinuity } from '../src/engine/continuity.ts'
import { responseStep,rememberRisk } from '../src/engine/response.ts'
import { indexFor } from '../src/engine/spatial.ts'
import { decode } from '../src/storage.ts'
import { sample } from '../scripts/experiment.ts'

const save=(world:World)=>decode({world,version:9,selected:1,favorites:[],savedAt:0}).world

it('M7 세계는 종전 규칙을 유지하며 모든 기능을 끈 경우 같은 경로를 밟는다',()=>{
  const old=createWorld('같은 시드')
  const off=createWorld(old.seed,30,{continuity:{care:false,household:false,signals:false,emergency:false,waterworks:false}})
  step(old,384); step(off,384)
  const {continuity,...same}=off
  expect(continuity?.events).toHaveLength(0)
  expect(isDeepStrictEqual(save(old),same)).toBe(true)
})

it('바쁜 주민은 치명적 탈수 직전에 가진 물 하나만 소비한다',()=>{
  for(const emergency of [true,false])for(const water of [1,0]){
    const w=createWorld('급수',1,{continuity:{emergency},disasters:false,wildlife:false})
    const p=w.residents[0]
    p.thirst=100;p.health=1;p.until=5;p.inventory.water=water
    step(w)
    const rescued=emergency&&!!water
    expect(p.health>0).toBe(rescued)
    expect(w.totals.consumed.water).toBe(+rescued)
    expect(p.inventory.water).toBe(water-Number(rescued))
    expect(w.continuity!.counts.emergency).toBe(+rescued)
  }
})

it('위험의 현장 확인 뒤에만 같은 몸짓이 낯선 말의 불확실성을 줄인다',()=>{
  const w=createWorld('몸짓',2,{continuity:{}})
  const [p,q]=w.residents
  const m=rememberRisk(w,p,'fire',p,85,1)
  expect(riskClarity(w,p,q,m,.72)).toBe(.72)
  confirmSignal(w,q,2)
  expect(riskClarity(w,p,q,m,.72)).toBe(.72)
  w.tick+=25
  confirmSignal(w,q,1)
  expect(riskClarity(w,p,q,{...m,tick:w.tick},.72)).toBe(.72)
  rememberRisk(w,q,'fire',p,85,1)
  expect(riskClarity(w,p,q,{...m,tick:w.tick,incident:2},.72)).toBe(1)
  expect(w.continuity!.counts.recognize).toBe(1)
  expect(riskClarity(w,p,q,{...m,tick:w.tick,from:q.id},.72)).toBe(.72)
  expect(riskClarity(w,p,q,m,.72)).toBe(.72)
  expect(w.continuity!.counts.signal).toBe(4)
})

it('전달 전, 범위를 벗어나거나 공유를 끈 주민에게는 몸짓도 전해지지 않는다',()=>{
  for(const [information,signals,d] of [[true,true,2],[true,true,8],[false,true,1],[true,false,1]] as const){
    const w=createWorld('불씨',2,{information,continuity:{signals}})
    const [p,q]=w.residents
    q.x=p.x+d;q.y=p.y
    const memory=rememberRisk(w,p,'fire',p,70,1)
    w.relief.pending.push({from:p.id,to:q.id,memory,due:1})
    responseStep(w,indexFor(w))
    expect(w.continuity!.counts.signal).toBe(0)
    w.tick++
    responseStep(w,indexFor(w))
    expect(w.continuity!.counts.signal).toBe(Number(signals&&information&&d<=4))
    expect(q.safety.scars.length).toBe(Number(information&&d<=4))
  }
})

it('1년 후 수지, 정착 사건과 학습 상태를 저장하고 동일한 경로로 재개한다',()=>{
  const w=createWorld('해솔섬',30,{continuity:{}})
  const init=sample(w)
  step(w,YEAR)
  sample(w,init)
  const c=w.continuity!
  expect(c.counts.well).toBeGreaterThan(0)
  expect(c.counts.signal).toBeGreaterThan(0)
  expect(c.counts.care).toBeGreaterThan(0)
  expect(validContinuity(w)).toBe(true)
  const copy=save(structuredClone(w))
  step(copy,200);step(w,200)
  expect(isDeepStrictEqual(w,copy)).toBe(true)
  for(const damage of [
    (a:typeof c)=>a.version=2 as 1,
    (a:typeof c)=>a.events.at(-1)!.actors=[0],
    (a:typeof c)=>a.events.at(-1)!.cause='원인 변조',
    (a:typeof c)=>a.counts.emergency=99999999,
    (a:typeof c)=>Object.values(a.signs)[0].scores[0]=a.counts.signal+1,
    (a:typeof c)=>a.signs[0]={scores:[0,0,0,0],pending:null},
    (a:typeof c)=>a.works.drawn++,
  ]){
    const bad=structuredClone(w)
    damage(bad.continuity!)
    expect(()=>save(bad)).toThrow(/정착/)
  }
})
