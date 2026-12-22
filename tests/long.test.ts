import { expect,it } from 'vitest'
import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { createWorld,step } from '../src/engine/index.ts'
import { probes } from '../src/engine/probes.ts'
import { clarity,nameObservation } from '../src/engine/language.ts'
import { audit } from '../scripts/long-audit.ts'
import { verify,run,type LongTrial } from '../scripts/long.ts'
import { verifyControls } from '../scripts/long-controls.ts'
import { TICKS_PER_DAY as DAY } from '../src/engine/types.ts'

const load=(name:string)=>JSON.parse(readFileSync('docs/M7_'+name+'.json','utf8')).rows

it('모든 장기 관찰과 사망 전 분기가 이전 연말 자료, 기후와 정산에 일치한다',()=>{
  const rows:LongTrial[]=load('RESULTS')
  verify(rows)
  verifyControls(load('CONTROLS'),rows)
  for(const r of rows){
    expect(r.after.eligible).toBeLessThanOrEqual(r.after.checks)
    expect(r.parents).toBeLessThanOrEqual(r.adult)
    expect(r.deaths.every(d=>d.samples<=12&&d.reachable<=d.samples&&d.delayed<=DAY)).toBe(true)
    expect(r.deaths.every((d,i,a)=>!i||a[i-1].tick<=d.tick)).toBe(true)
    expect(r.deaths.filter(d=>d.age<18&&d.generation>1).length).toBe(r.childDeaths)
    expect(new Set(r.deaths.map(d=>d.id)).size).toBe(r.deaths.length)
  }
})

it('수원·가족·재난 관찰은 무작위 상태나 다음 선택을 바꾸지 않는다',()=>{
  const a=createWorld('바람골'),b=structuredClone(a)
  const monitor=audit(b,DAY*5)
  step(a,DAY*5)
  for(let i=0;i<DAY*5;i+=8){step(b,8);monitor.snapshot()}
  const s=monitor.finish()
  expect(s.water.paths).toBeGreaterThan(0)
  expect(isDeepStrictEqual(a,b)).toBe(true)
})

it('재해와 수원 제보의 언어 가중치를 독립적으로 바꾼다',()=>{
  const w=createWorld('제보')
  const [a,b]=w.residents
  nameObservation(w,a,'water');nameObservation(w,a,'danger')
  expect(clarity(w,a,b,'water')).toBe(.8)
  probes.set(w,{clearTips:true})
  expect(clarity(w,a,b,'water')).toBe(1)
  expect(clarity(w,a,b,'danger')).toBe(.8)
  probes.set(w,{clearWarnings:true})
  expect(clarity(w,a,b,'water')).toBe(.8)
  expect(clarity(w,a,b,'danger')).toBe(1)
})

it('대조 실험의 긴급 음수는 실제 소지품만 사용하며 기본 세계의 바쁜 주민은 기다린다',()=>{
  const w=createWorld('한 모금',1,{disasters:false,wildlife:false})
  Object.assign(w.residents[0],{until:20,thirst:98})
  w.residents[0].inventory.water=1
  const other=structuredClone(w)
  probes.set(other,{emergencyDrink:true})
  step(w);step(other)
  expect(w.totals.consumed.water).toBe(0)
  expect(other.residents[0].inventory.water).toBe(0)
  expect(other.totals.consumed.water).toBe(1)
  expect(w.residents[0].thirst-other.residents[0].thirst).toBeCloseTo(50)
  other.residents[0].thirst=98
  step(other)
  expect(other.totals.consumed.water).toBe(1)
})

it('낱말을 끈 실험에서도 생활 기술만 습득할 수 있다',()=>{
  const r=run('해솔섬','skills',1)
  expect(r.words+r.heard).toBe(0)
  expect(r.learned).toBeGreaterThan(0)
  const previous:LongTrial=load('RESULTS').find((a:LongTrial)=>a.seed===r.seed&&a.mode===r.mode)
  expect([r.annual[1],r.founders1,r.climate[0]]).toEqual([previous.annual[1],previous.founders1,previous.climate[0]])
})
