import { isDeepStrictEqual } from 'node:util'
import { describe, expect, it } from 'vitest'
import { mask, waterObserver } from '../scripts/water-audit.ts'
import { ignite } from '../src/engine/disasters.ts'
import { createWorld, step } from '../src/engine/index.ts'
import { point, RESOURCE_MAX, tile } from '../src/engine/rules.ts'
import { Resource, Terrain, SIZE } from '../src/engine/types.ts'
import { probes } from '../src/engine/probes.ts'

const base={generations:true,politics:false}
function fixture(offset=2) {
  const w=createWorld('수원 검증',1,{...base,wildlife:false,disasters:false})
  const p=w.residents[0]
  w.resource.fill(0)
  w.amount.fill(0)
  w.terrain.fill(Terrain.Plain)
  w.houses.length=0
  Object.assign(p,{x:120,y:120,age:30,hunger:15,thirst:70,fatigue:10})
  p.inventory.water=0
  const id=tile(p)+offset
  w.resource[id]=Resource.Water
  w.amount[id]=RESOURCE_MAX[Resource.Water]
  const audit=waterObserver(w)
  function tick() {step(w);audit.observe()}
  return {w,p,id,tick,audit}
}

describe('water audit',()=>{
  it('preserves the unobserved trajectory, including RNG streams',()=>{
    const w=createWorld('해솔섬',30,base)
    const other=structuredClone(w)
    const audit=waterObserver(w)
    step(other,360)
    for(let i=0;i<360;i++){step(w);audit.observe()}
    const {sites}=audit.finish()
    expect(sites.reduce((sum,s)=>sum+s.success,0)).toBeGreaterThan(0)
    expect(sites.every(s=>s.ticks.reduce((a,b)=>a+b,0)===360)).toBe(true)
    expect(isDeepStrictEqual(w,other)).toBe(true)
  },30000)
  it.each([0,1,2,3,4,5,6,7])('assigns exactly one status to combinations of barriers %i',code=>{
    const {w,id,audit,tick}=fixture()
    if(code&1) w.amount[id]=0
    if(code&2) w.env.pollution[id]=40
    if(code&4) w.env.blocked[id]=1
    expect(mask(w,id)).toBe(code)
    tick()
    const {sites,scans}=audit.finish()
    expect(sites[0].ticks[code]).toBe(1)
    expect(sites[0].looks[code]).toBe(1)
    expect(sites[0].attempts).toBe(code===0?1:0)
    expect(scans.stockedPolluted).toBe(code===2?1:0)
    expect(scans.total).toBe(1)
  })
  it.each(['empty','cutOff','polluted','success'] as const)('ends a water trip exactly once on %s',outcome=>{
    const {w,p,id,audit,tick}=fixture()
    tick()
    if(outcome==='empty') w.amount[id]=0
    if(outcome==='cutOff') w.env.blocked[id]=1
    const second=p.until
    while(w.tick<second) tick()
    if(outcome==='polluted') w.env.pollution[id]=100
    const arrival=p.until
    if(outcome==='success'||outcome==='polluted') while(w.tick<arrival) tick()
    const [s]=audit.finish().sites
    expect(s.attempts).toBe(1)
    expect(s[outcome]).toBe(1)
    expect(s.units).toBe(outcome==='success'?2:0)
  })
  it('distinguishes an actual path rejection from a visually absent source',()=>{
    const {w,id,audit,tick}=fixture()
    for(const d of [1,-1,-SIZE,SIZE,-SIZE+1,-SIZE-1,SIZE-1,SIZE+1]) w.terrain[id+d]=Terrain.River
    tick()
    const {scans,sites}=audit.finish()
    expect(scans.found).toBe(1)
    expect(sites[0].noPath).toBe(1)
    expect(sites[0].empty).toBe(0)
  })
  it('retains last drink before death and does not confuse held water with a harvest',()=>{
    const {p,audit,tick}=fixture()
    p.inventory.water=1
    tick()
    p.health=1
    p.thirst=100
    tick()
    const [c]=audit.finish().cases
    expect(c.tick).toBe(2)
    expect(c.name).toBe(p.name)
    expect(c.lastDrink?.tick).toBe(1)
    expect(c.lastGather).toBeNull()
    expect(c.ending?.thirst).toBe(100)
    expect(c.peer).toBeNull()
  })
  it('suppresses pollution on the control alone while preserving the same initial shock',()=>{
    const w=createWorld('겨울강',5,{...base,disasters:false})
    const other=structuredClone(w)
    probes.set(other,{noWaterPollution:true})
    const i=w.resource.indexOf(Resource.Water)
    for(const v of [w,other]) ignite(v,'flood',point(i))
    expect(w.env.pollution[i]).toBeGreaterThan(0)
    expect(other.env.pollution[i]).toBe(0)
    w.env.pollution.fill(0)
    expect(isDeepStrictEqual(w,other)).toBe(true)
  })
  it('retains inventory and the earlier action delay before a fatal tick',()=>{
    const {p,tick,audit}=fixture()
    p.health=3
    p.thirst=100
    p.inventory.water=1
    p.until=10
    p.action='gather'
    tick()
    tick()
    const [c]=audit.finish().cases
    expect(c.ending?.water).toBe(1)
    expect(c.context?.until).toBe(10)
    expect(c.delays).toEqual([{tick:1,gate:'busy',action:'gather',reaction:null}])
    expect(c.lastDrink).toBeNull()
  })
})
