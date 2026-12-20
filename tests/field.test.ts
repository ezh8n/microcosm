import { it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { arms, type FieldRow } from '../scripts/field.ts'
import { winterEnd, winterStart, seeds } from '../scripts/economy.ts'
import { YEAR } from '../scripts/experiment.ts'
import m4 from '../docs/M4_RESULTS.json' with { type:'json' }

function study() {
  return JSON.parse(readFileSync(new URL('../docs/M4_5_RESULTS.json',import.meta.url),'utf8')) as {
    rows:FieldRow[],seeds:string[],population:number,year:number
  }
}
it('각 시드의 초기 세계와 기상 및 재해 위치를 대조하고 M4 참조값과 비교한다',()=>{
  const data=study()
  expect(data.seeds).toEqual(seeds)
  expect(data.population).toBe(1000)
  expect(data.year).toBe(YEAR)
  expect(data.rows).toHaveLength(Object.keys(arms).length*seeds.length)
  for(const seed of seeds){
    const runs=data.rows.filter(r=>r.seed===seed)
    expect(runs.map(r=>r.arm)).toEqual(Object.keys(arms))
    const base=runs[0]
    const ref=m4.bySeed.find(v=>v.seed===seed)!.both
    expect([base.day30,base.pre,base.end,base.day60]).toEqual([ref.day30,ref.pre,ref.end,ref.day60])
    const shape=(r:FieldRow)=>r.incidents.map(d=>[d.start,d.kind,d.duration,d.strength,d.radius,d.x,d.y])
    for(const r of runs){
      expect(r.startData).toBe(base.startData)
      expect(r.sky).toEqual(base.sky)
      expect(shape(r)).toEqual(r.settings.disasters?shape(runs[1]):[])
      expect({...r.settings,...r.socialOptions}).toMatchObject(arms[r.arm])
      expect(r.day30).toBeGreaterThanOrEqual(r.pre.founders)
      expect(r.pre.founders).toBeGreaterThanOrEqual(r.end.founders)
      expect(r.end.founders).toBeGreaterThanOrEqual(r.day60.founders)
      expect(r.winter.personTicks).toBeGreaterThanOrEqual((winterEnd-winterStart+1)*r.end.founders)
      expect(r.winter.hungryTicks).toBeLessThanOrEqual(r.annual.hungryTicks)
      expect(r.day60.wealthGini).toBeGreaterThanOrEqual(0)
      expect(r.day60.wealthGini).toBeLessThanOrEqual(1)
      expect(r.day60.alive+Object.values(r.deaths).reduce((s,v)=>s+v,0)).toBe(1000+r.day60.births)
      if(!r.settings.wildlife || !r.settings.dogs || !r.settings.taming)expect(r.animals.bonds).toBe(0)
      expect(r.post.every(p=>!!p.after && p.tick+192<=YEAR)).toBe(true)
    }
  }
})

it('첫 동행 뒤 각 분기의 개입 여부와 개입이 전혀 없는 경우의 상태를 대조한다',()=>{
  for(const r of study().rows){
    if(r.arm!=='G'||!r.animals.bonds){
      expect(r.paired).toHaveLength(0)
      continue
    }
    expect(r.checkpoint).toBeGreaterThan(0)
    expect(r.paired.map(s=>s.toggle)).toEqual(['W','P','K'])
    for(const s of r.paired){
      if(s.toggle==='W')expect(s.animals.dogWarnings).toBe(0)
      if(s.toggle==='P')expect(s.animals.dogGuards).toBe(0)
      if(s.toggle!=='K')expect(s.animals.subsidy).toBe(0)
      if((s.toggle==='P'&&!r.animals.dogGuards)||(s.toggle==='W'&&!r.animals.dogWarnings)){
        const {toggle,...outcome}=s
        expect(r).toMatchObject(outcome)
      }
    }
  }
})

it('100년 동안 출생, 사망 및 생존 개체 수를 매년 대조한다',()=>{
  const {reports}=JSON.parse(readFileSync(new URL('../docs/CENTURY.json',import.meta.url),'utf8'))
  expect(reports.length).toBeGreaterThanOrEqual(3)
  for(const r of reports){
    expect(r.annual).toHaveLength(101)
    for(const [year,s] of r.annual.entries()){
      expect(s.year).toBe(year)
      expect(s.alive+s.deaths).toBe(30+s.births)
      expect(s.dogs.alive+s.dogs.deaths).toBe(18+s.dogs.births)
      expect(s.bears.alive+s.bears.deaths).toBe(6+s.bears.births)
      expect(s.pets).toBeLessThanOrEqual(s.dogs.alive)
      expect(s.dogs.alive+s.bears.alive).toBeLessThanOrEqual(96)
    }
  }
})
