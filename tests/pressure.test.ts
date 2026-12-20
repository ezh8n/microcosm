import { describe, it, expect } from 'vitest'
import { isDeepStrictEqual } from 'node:util'
import { readFileSync } from 'node:fs'
import report from '../docs/PRESSURE.json' with { type:'json' }
import trials from '../docs/PRESSURE_PAIRS.json' with { type:'json' }
import baseline from '../docs/M2_COMPARISON.json' with { type:'json' }
import { createWorld, step } from '../src/engine/index.ts'
import { probes } from '../src/engine/probes.ts'
import { day, island, oneChoice, sample, year, type Gift } from '../scripts/pressure-policies.ts'
import { snapshot } from '../scripts/pressure-donors.ts'
import { paired } from '../scripts/pressure.ts'

const gift = (donor:number,tick:number,last:boolean):Gift => ({donor,tick,last,item:'water',recipient:99})

describe('M2 협력 기전 측정', () => {
  it('수원별 원자료와 첫 결정별 기록이 시드별 집계와 일치한다',()=>{
    const [header,...lines]=readFileSync('docs/PRESSURE_SOURCES.csv','utf8').trim().split(/\r?\n/)
    const columns=header.split(',')
    const rows=lines.map(line=>line.split(','))
    expect(report.bySeed.map(r=>r.seed)).toEqual(baseline.runs.map(r=>r.seed))
    for (const [i,run] of report.bySeed.entries()) {
      expect(trials[i].seed).toBe(run.seed)
      expect(paired(trials[i].pairs as Parameters<typeof paired>[0])).toEqual(run.donors.pairs)
      for (const mode of ['none','both'] as const) {
        expect(run[mode].at60).toBe(baseline.runs[i].results[mode].alive)
        for (const period of ['early','late','whole','winter'] as const) {
          const sites=rows.filter(row=>row[0]===run.seed && row[1]===mode && row[2]===period)
          const totals=run[mode][period]
          expect(sites.filter(r=>+r[columns.indexOf('users')]>0).length).toBe(totals.activeSources)
          for (const key of ['gathered','waterSeekerTicks','crowdedTicks','foodStock','foodCap','waterConflicts','users','emptyTicks'] as const)
            expect(sites.reduce((n,row)=>n+Number(row[columns.indexOf(key)]),0)).toBe(totals[key])
          expect(Math.max(...sites.map(row=>+row[columns.indexOf('peak')]))).toBe(totals.peak)
        }
      }
    }
  })
  it('지원일부터 관찰 기간 전체를 볼 수 있는 주민만 각 시점의 분모에 넣는다',()=>{
    const deaths = new Uint32Array([0,2*day,year+1,year+1,year+1])
    const gifts=[gift(1,day,true),gift(2,year-7*day,true),gift(3,year-day,false),gift(4,year,false)]
    expect(snapshot(gifts,deaths)).toEqual({n:4,after1:{n:3,alive:2},after7:{n:2,alive:1},at60:3})
    expect(sample('해솔섬',gifts)).toEqual(gifts.slice(0,2))
  })
  it('같은 주민의 같은 첫 결정 한 건만 거절로 바꾸고 원래 시점과 상태는 유지한다',()=>{
    const w=createWorld('해솔섬',100,{generations:false})
    const baseline=structuredClone(w)
    const log:Gift[]=[]
    probes.set(w,{onAid:(a,b,item)=>log.push({donor:a.id,recipient:b.id,item,last:a.inventory[item]===1,tick:w.tick})})
    step(w,day)
    step(baseline,day)
    expect(isDeepStrictEqual(w,baseline)).toBe(true)
    expect(log.length).toBeGreaterThan(0)
    const start=createWorld('해솔섬',100,{generations:false})
    step(start,log[0].tick-1)
    const copy=structuredClone(start)
    const outcome=oneChoice(start,log[0])
    expect(outcome).toEqual(oneChoice(start,log[0]))
    expect(isDeepStrictEqual(start,copy)).toBe(true)
    expect(probes.has(start)).toBe(false)
  })
  it('서로 바뀐 생존자를 포함한 쌍별 차이를 집계하고 빈 부분집합도 처리한다',()=>{
    const given={after1:{donor:1,recipient:1},after7:{donor:0,recipient:1}}
    const refused={after1:{donor:1,recipient:1},after7:{donor:1,recipient:0}}
    const p=paired([{...gift(1,day,true),given,refused},{...gift(2,day,true),given:refused,refused:given}])
    expect(p.all.donor7).toEqual({onlyGiven:1,onlyRefused:1})
    expect(p.last.n).toBe(2)
    expect(p.spare.n).toBe(0)
    expect(p.all.given.after7.donor).toBe(p.all.refused.after7.donor)
  })
  it('세대 규칙 없이 두 옵션만 바꾸며 개입 설정을 세계에 저장하지 않는다',()=>{
    const a=island('해솔섬',false), b=island('해솔섬',true)
    expect(a.social.options.generations).toBe(false)
    expect(b.social.options.generations).toBe(false)
    a.social.options={...b.social.options}
    probes.set(a,{keepLast:true,doubleFood:true})
    expect(isDeepStrictEqual(a,b)).toBe(true)
    expect(probes.has(b)).toBe(false)
  })
})
