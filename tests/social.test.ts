import { describe, expect, it } from 'vitest'
import { createWorld, step } from '../src/engine/index.ts'
import { decide } from '../src/engine/decide.ts'
import { MAX_BONDS, MAX_MEMORIES } from '../src/engine/mind.ts'
import { aidScore, bondTo, compete, observe, socialStep } from '../src/engine/social.ts'
import { indexFor } from '../src/engine/spatial.ts'
import { Resource, SIZE, Terrain, type World } from '../src/engine/types.ts'

function plain(n = 2, language=true) {
  const w = createWorld('작은 들', n,{language})
  w.houses = []
  w.terrain.fill(Terrain.Plain)
  w.resource.fill(0)
  w.amount.fill(0)
  for (const [i,p] of w.residents.entries()) {
    Object.assign(p, { x: 100+i, y: 100, hunger: 0, thirst: 0, fatigue: 0, until: 1000 })
    p.inventory.water = p.inventory.food = 2
    p.mind.traits = { reciprocity: 100, caution: 0, risk: 70 }
  }
  return w
}
function tick(w: World, t: number) {
  w.tick=t
  socialStep(w,indexFor(w))
}

describe('물자와 신뢰', () => {
  it.each(['water','food'] as const)('%s 한 단위를 전달하고 신뢰와 보답 근거를 비대칭으로 기록한다', item => {
    const w=plain(), [r,a]=w.residents
    const need = item==='water'?'thirst':'hunger'
    r.inventory[item]=0
    r[need]=88
    step(w)
    expect(w.social.pending).toMatchObject([{kind:'request',due:2,from:a.id,to:r.id,item}])
    expect(r.inventory[item]).toBe(0)
    step(w)
    expect(r.inventory[item]).toBe(1)
    expect(a.inventory[item]).toBe(1)
    expect(bondTo(r,a.id)).toMatchObject({trust:15,debt:1})
    expect(bondTo(a,r.id)).toMatchObject({trust:3,debt:0})
    expect(r.mind.mood).toBeGreaterThan(0)
    const aid = r.mind.memories.at(-1)!
    expect(aid).toMatchObject({kind:'aid',source:'direct',received:item,trustDelta:15})
    r[need]=0
    r.inventory[item]=2
    a.inventory[item]=0
    a[need]=90
    tick(w,10)
    tick(w,11)
    expect(w.social.counters.repaid).toBe(1)
    expect(bondTo(r,a.id)?.debt).toBe(0)
    expect(w.events.at(-1)).toMatchObject({kind:'repay',previous:aid.event})
    expect(r.inventory[item]+a.inventory[item]).toBe(2)
  })

  it('거절은 신뢰를 낮추고 긴급한 기증자의 마지막 물을 보호한다', () => {
    const w=plain(), [r,d]=w.residents
    r.thirst=88
    r.inventory.water=0
    d.inventory.water=1
    d.thirst=96
    d.mind.traits={reciprocity:0,risk:0,caution:100}
    step(w,2)
    expect(w.social.counters.refused).toBe(1)
    expect(d.inventory.water).toBe(1)
    expect(r.inventory.water).toBe(0)
    expect(bondTo(r,d.id)?.trust).toBeLessThan(0)
    expect(r.mind.mood).toBeLessThan(0)
  })

  it('같은 소지량에서 경험과 감정이 지원 결정을 바꾼다', () => {
    const w=plain(), [r,d]=w.residents
    r.thirst=60
    d.inventory.water=1
    d.mind.traits = { risk:0,reciprocity:70,caution:30 }
    const before=aidScore(d,r,'water')
    expect(before).toBeLessThan(0)
    d.mind.bonds.push({other:r.id,trust:30,debt:1,lastTick:0,event:1})
    expect(aidScore(d,r,'water')).toBeGreaterThan(0)
    d.mind.bonds[0].debt=0
    d.mind.mood=-90
    expect(aidScore(d,r,'water')).toBeLessThan(0)
    d.mind.mood=90
    expect(aidScore(d,r,'water')).toBeGreaterThan(0)
  })

  it.each(['distance','death','stock','recipient','disabled'])('전달 직전 %s 변화로 지원이 무효가 된다', reason => {
    const w=plain(), [r,d]=w.residents
    r.thirst=80
    r.inventory.water=0
    step(w)
    if (reason==='distance') d.x+=5
    if (reason==='death') d.health=0
    if (reason==='stock') d.inventory.water=0
    if (reason==='recipient') r.inventory.water=1
    if (reason==='disabled') w.social.options.aid=false
    tick(w,2)
    expect(w.social.counters.water).toBe(0)
    expect(w.social.pending).toEqual([])
    expect(r.mind.memories.some(m=>m.kind==='aid')).toBe(false)
  })

  it('경쟁을 직접 볼 수 있는 경우에만 상대를 기억한다', () => {
    const w=plain(), [r,d]=w.residents
    const index=indexFor(w)
    d.action='gather'
    compete(w,r,100*SIZE+106,index)
    expect(w.social.counters.contested).toBe(0)
    compete(w,r,100*SIZE+101,index)
    expect(bondTo(r,d.id)?.trust).toBe(-8)
    expect(w.social.counters.contested).toBe(1)
  })
})

describe('시야와 지식', () => {
  it.each([true,false])('두 번 전해 들으면 확신도가 감소한다. 시야 밖 재고는 판단에 영향을 주지 않는다 (언어 %s)', language => {
    const w=plain(3,language), [r,b,a]=w.residents
    b.x=104
    a.x=108
    const source=SIZE*100+121
    w.resource[source]=Resource.Water
    w.amount[source]=12
    observe(w,a,source)
    tick(w,2)
    expect(b.mind.tip).toBeNull()
    tick(w,3)
    expect(b.mind.tip).toMatchObject({tile:source,confidence:language?73:91,from:a.id})
    expect(r.mind.tip).toBeNull()
    tick(w,9)
    expect(r.mind.tip).toBeNull()
    tick(w,10)
    expect(r.spring).toBeNull()
    expect(r.mind.tip).toMatchObject({from:b.id,confidence:language?64:82,observed:0})
    expect(r.mind.memories.at(-1)?.source).toBe('heard')
    r.thirst=90
    r.inventory.water=0
    const choice = decide(w,r,indexFor(w))
    expect(choice.influence).toBe(r.mind.tip!.event)
    expect(choice.target).toBe(100*SIZE+107)
    w.amount[source]=0
    expect(decide(w,r,indexFor(w))).toEqual(choice)
    r.x=108
    observe(w,r,-1)
    expect(r.mind.tip).toBeNull()
    expect(r.mind.memories.at(-1)).toMatchObject({kind:'verify',trustDelta:-3})
    expect(w.social.counters.verified).toBe(0)
  })

  it('멀리 떨어져 대화할 수 없거나 제보가 만료되면 공유하지 않는다', () => {
    const w=plain(), [r,d]=w.residents
    d.x=105
    const i=100*SIZE+118
    w.resource[i]=Resource.Water
    w.amount[i]=6
    observe(w,d,i)
    tick(w,1)
    expect(w.social.pending).toEqual([])
    r.x=101
    tick(w,201)
    expect(w.social.pending).toEqual([])
  })

  it('여러 날을 지나도 신뢰, 기분, 기억, 관계 수는 상한 안에 있다', () => {
    const w=createWorld('해솔섬',100)
    step(w,1200)
    expect(w.social.counters.shared).toBeGreaterThan(0)
    expect(w.social.counters.verified).toBeGreaterThan(0)
    expect(w.residents.some(p=>p.mind.memories.length===MAX_MEMORIES)).toBe(true)
    for(const {mind:m} of w.residents) {
      expect(m.memories.length).toBeLessThanOrEqual(MAX_MEMORIES)
      expect(m.bonds.length).toBeLessThanOrEqual(MAX_BONDS)
      expect(Math.abs(m.mood)).toBeLessThanOrEqual(100)
      expect(m.bonds.every(b=>Math.abs(b.trust)<=100 && b.debt>=0)).toBe(true)
    }
  })
})
