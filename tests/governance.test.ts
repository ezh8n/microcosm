import { readFileSync } from 'node:fs'
import { expect,it } from 'vitest'
import { design,treatment,type Trial } from '../scripts/governance.ts'
import { YEAR } from '../scripts/experiment.ts'
const load=(name:string)=>JSON.parse(readFileSync(new URL('../docs/'+name+'.json',import.meta.url),'utf8'))
const rows:Trial[]=load('M5_RESULTS').rows
const old=load('CENTURY').reports
it('100년 실험은 세 섬에 동일한 초기 상태와 기후를 적용하고 M4.5 303개 연도별 인구를 재현한다',()=>{
  expect(rows.map(r=>({seed:r.seed,v:r.v,crowded:r.n===1000}))).toEqual(design())
  expect(rows).toHaveLength(37)
  for(const r of rows){
    const set=rows.filter(b=>b.seed===r.seed&&b.n===r.n)
    expect(set.length).toBe(r.n===30?9:2)
    expect(set.every(b=>b.weatherHash===r.weatherHash&&b.initialHash===r.initialHash)).toBe(true)
    expect(r.options).toEqual(treatment(r.v))
    if(r.v==='old'){
      const past=old.find((p:{seed:string})=>p.seed===r.seed)
      expect(r.extinction).toBe(past.extinct.human/YEAR)
      expect(r.deaths.thirst).toBe(past.population.thirst)
      expect(r.annual.map(a=>a.alive)).toEqual(past.annual.map((a:{alive:number})=>a.alive))
    }
  }
})
it('연간 인구와 총 사망, 공동 재고, 경보 도달 수 및 기능별 실험 조건이 일치한다',()=>{
  for(const r of rows){
    const end=r.annual.at(-1)!
    expect(r.days).toBe(r.n===30?6000:60)
    expect(r.annual.length).toBe(r.years+1)
    expect(end.alive+Object.values(r.deaths).reduce((n,x)=>n+x,0)).toBe(r.n+r.births)
    expect(end.alive===0).toBe(r.extinction!==null)
    expect(r.personYears).toBeGreaterThan(0)
    expect(r.personYears).toBeLessThanOrEqual((r.n+r.births)*r.years)
    expect(r.tps).toBeGreaterThan(0)
    expect(r.delivered).toBeLessThanOrEqual(r.alerts)
    const balance=(['water','food'] as const).reduce((s,k)=>s+r.deposited[k]-r.withdrawn[k]-r.lost[k]-r.hidden[k],0)
    expect(end.stores).toBe(balance)
    expect(r.winter.winterHouse+r.winter.winterOutdoor).toBe(r.winter.end)
    expect(r.winter.end).toBeLessThanOrEqual(r.winter.pre)
    if(!r.options.leaders)expect(r.powerHolders+r.counts.succeed+r.counts.elect+r.directions).toBe(0)
    if(!r.options.reserves)expect(r.deposited.food+r.deposited.water+end.transfers).toBe(0)
    if(!r.options.collective)expect(r.alerts+r.counts.supply+r.counts.rally).toBe(0)
    if(!r.options.politics)expect(r.counts.found).toBe(0)
  }
})
