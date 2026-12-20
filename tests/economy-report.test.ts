import { describe, expect, it } from 'vitest'
import { createWorld } from '../src/engine/index.ts'
import { emptyStock } from '../src/engine/rules.ts'
import { TICKS_PER_DAY as day } from '../src/engine/types.ts'
import { compareIsland, labels, main, makeReport, seeds, winterStart, winterEnd } from '../scripts/economy.ts'
import report from '../docs/M4_RESULTS.json' with { type:'json' }
import { entrants, exposure, follow, observe, samePeople, snapshot, splitByRank, topShare } from '../scripts/economy-measures.ts'

describe('겨울 경제 비교',()=>{
  it('기록의 섬별 원자료에서 합계와 섬별 평균을 재현하고 생존율 분모를 검증한다',()=>{
    expect(report.bySeed.map(r=>r.seed)).toEqual(seeds)
    expect(makeReport(report.bySeed)).toEqual(report)
    for (const row of report.bySeed) {
      expect(row.both.pre).toEqual(row.locked.pre)
      expect(row.both.pre).toEqual(row.noWinterBarter.pre)
      expect(row.locked.winter.withdrawn).toBe(0)
      expect(row.noWinterBarter.winter.trades).toBe(0)
      for (const k of labels) {
        const {pre,end,winter:w,day60:d,survivors}=row[k]
        expect(w.stored.n+w.noStore.n).toBe(pre.founders)
        expect(w.stored.survived+w.noStore.survived).toBe(end.founders)
        expect(w.housed.n+w.unhoused.n).toBe(pre.founders)
        expect(w.poor.n+w.rich.n).toBeLessThanOrEqual(pre.founders)
        expect(w.hungerDeaths+w.thirstDeaths).toBe(pre.alive+end.births-pre.births-end.alive)
        expect(survivors.n).toBe(d.founders)
        expect(w.foodTrades).toBeLessThanOrEqual(w.trades)
        expect(d.alive-d.founders).toBeLessThanOrEqual(d.births)
      }
    }
  })
  it('살아 있는 주민만 세고 사적 비축분을 재산과 식량에 각각 한 번 반영한다',()=>{
    const w=createWorld('보관',3)
    const [a,b,c]=w.residents
    for (const p of [a,b,c]) p.inventory=emptyStock()
    a.inventory.water=2
    b.account.pantry=2
    b.home=1
    c.inventory.food=4
    c.health=0
    expect(snapshot(w)).toMatchObject({alive:2,founders:2,wealth:4,wealthGini:0,pocketGini:.5,
      food:2,storedFood:2,foodGini:.5,foodless:1,housed:1})
  })
  it('맨 위 10%는 인구의 소수 부분까지 가중하고 순위 경계의 동점은 ID로 자르지 않는다',()=>{
    expect(topShare([2,2,6])).toBeCloseTo(.18)
    expect(topShare(Array(11).fill(1))).toBeCloseTo(.1)
    expect(topShare([0,0])).toBe(0)
    expect(splitByRank([1,2,1,0,7,8,7,4])).toEqual([-1,0,-1,-1,1,1,1,0])
    expect(splitByRank([1,1,1,1])).toEqual([0,0,0,0])
  })
  it('겨울 직전의 소유와 거주 상태로 집단을 고정해 겨울 뒤 생존자를 센다',()=>{
    const w=createWorld('계절',4)
    for (const p of w.residents) p.inventory=emptyStock()
    w.residents.forEach((p,i)=>{p.inventory.water=i})
    const [a,b,c,d]=w.residents
    d.home=c.home=1
    d.account.pantry=1
    const groups=entrants(w)
    b.home=1
    d.health=0
    a.inventory.water=4
    expect(follow(w,groups)).toMatchObject({
      poor:{n:1,survived:1},rich:{n:1,survived:0},
      housed:{n:2,survived:1},unhoused:{n:2,survived:2},
      stored:{n:1,survived:0},noStore:{n:3,survived:3},
    })
  })
  it('빈 주머니와 장기 식량 부족, 허기 한계, 관찰 시간 및 사망자를 구분한다',()=>{
    const w=createWorld('겨울',2)
    const [p,q]=w.residents
    p.hunger=100
    p.inventory.food=0
    p.account.pantry=3
    q.hunger=79
    q.inventory.food=1
    const e=exposure()
    observe(w,e)
    q.health=0
    p.hunger=80
    p.account.pantry=0
    observe(w,e)
    expect(e).toMatchObject({personTicks:3,hungryTicks:2,criticalTicks:1,emptyTicks:2,starvedTicks:1})
  })
  it('공통 생존자 비교에서 대상자의 재산이 0이어도 사망자와 구분한다',()=>{
    expect(samePeople([1,1,1,2],[0,4,1,-1],[[2,3,-1,4]])).toEqual({n:2,preGini:0,finalGini:.5})
  })
  it('겨울 15일과 후속 봄 32틱을 구분하고 분기 전 상태와 전달 차단을 확인한다',()=>{
    expect(winterEnd-winterStart+1).toBe(15*day)
    const r=compareIsland('해솔섬',3)
    expect(r.both.pre).toEqual(r.locked.pre)
    expect(r.both.pre).toEqual(r.noWinterBarter.pre)
    expect(r.locked.winter.withdrawn).toBe(0)
    expect(r.noWinterBarter.winter.trades).toBe(0)
    for (const k of main) {
      const arm=r[k]
      expect(arm.day60.founders).toBeLessThanOrEqual(arm.end.founders)
      expect(arm.end.founders).toBeLessThanOrEqual(arm.pre.founders)
      expect(arm.common.n).toBe(r.none.common.n)
      expect(arm.winter.personTicks).toBeGreaterThanOrEqual(arm.end.founders*15*day)
    }
  },45_000)
})
