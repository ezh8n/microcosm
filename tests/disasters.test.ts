import { isDeepStrictEqual } from 'node:util'
import { describe, expect, it } from 'vitest'
import { createWorld, step } from '../src/engine/index.ts'
import { hazardLabels, type Hazard } from '../src/engine/ecology.ts'
import { disasterStep, growthFactor, ignite } from '../src/engine/disasters.ts'
import { point, tile } from '../src/engine/rules.ts'
import { Resource, SIZE, Terrain, type World } from '../src/engine/types.ts'
import { sample } from '../scripts/experiment.ts'

// Observe the disaster in isolation. No household action or weather change.
function advance(w:World,ticks:number) {
  for(let j=0;j<ticks;j++) { w.tick++; disasterStep(w) }
}
describe('local environmental damage',()=>{
  it.each(Object.keys(hazardLabels) as Hazard[])('%s expands and recedes without changing unrelated tiles',kind=>{
    const w=createWorld('해솔섬',2,{disasters:false,experiment:true})
    const i=w.terrain.findIndex((t,j)=>t===(kind==='fire'?Terrain.Forest:kind==='flood'?Terrain.River:Terrain.Plain)
      && j%SIZE>100 && j%SIZE<155 && Math.floor(j/SIZE)>100)
    const incident=ignite(w,kind,point(i))
    const opening=incident.affected
    expect(w.env.danger[i]).toBe(incident.strength)
    expect(w.env.source[i]).toBe(incident.id)
    expect(incident.cause).toBeTruthy()
    advance(w,Math.ceil(incident.duration*.65))
    expect(incident.affected).toBeGreaterThan(opening)
    expect(w.env.danger[0]).toBe(0)
    expect(w.env.blocked[0]).toBe(0)
    advance(w,incident.duration)
    expect(incident.ended).toBe(incident.duration)
    expect(w.env.danger.some(Boolean)).toBe(false)
    advance(w,600)
    expect(incident.recovered).toBeGreaterThan(incident.ended!)
    expect(w.env.source.some(Boolean)).toBe(false)
    expect(w.env.blocked.some(Boolean)).toBe(false)
    expect(w.env.scar.some(Boolean)).toBe(false)
    expect(w.env.pollution.some(Boolean)).toBe(false)
    expect(w.events.at(-1)?.incident).toBe(incident.id)
    expect(w.events.at(-1)?.previous).toBeTruthy()
  })
  it('contaminates a flooded source, temporarily closes the path and honours slower recovery',()=>{
    const wet=createWorld('강변',1,{disasters:false,intensity:2,recovery:.5})
    const i=wet.resource.indexOf(Resource.Water)
    const fast=structuredClone(wet)
    fast.nature.recovery=2
    for (const w of [wet,fast]) {
      const d=ignite(w,'flood',point(i))
      expect(w.env.blocked[i]).toBe(1)
      expect(w.env.pollution[i]).toBeGreaterThan(0)
      expect(w.amount[i]).toBe(0)
      expect(d.lost.water).toBeGreaterThanOrEqual(12)
      expect(growthFactor(w,i)).toBe(0)
      advance(w,d.duration+100)
      expect(w.env.blocked[i]).toBe(0)
    }
    expect(growthFactor(wet,i)).toBe(0)
    expect(growthFactor(fast,i)).toBe(2)
  })
  it('destroys existing forestry stock once, including on overlapping fronts and after reload',()=>{
    const w=createWorld('산불',1,{disasters:false,intensity:2})
    const i=w.resource.indexOf(Resource.Wood)
    const initial=sample(w)
    ignite(w,'fire',point(i))
    expect(w.amount[i]).toBe(0)
    expect(w.env.scar[i]).toBeGreaterThan(0)
    ignite(w,'typhoon',point(i))
    expect(w.depleted.filter(n=>n===i)).toHaveLength(1)
    advance(w,19)
    const copy=structuredClone(w)
    advance(w,190)
    advance(copy,190)
    sample(w,initial)
    expect(isDeepStrictEqual(w,copy)).toBe(true)
  })
  it('leaves damaged structures for actual repair and accounts for lost stores',()=>{
    const w=createWorld('균열',2,{disasters:false,intensity:2})
    const p=w.residents[0],home=w.houses[0]
    p.home=home.id
    p.account.pantry=16
    home.integrity=65
    const initial=sample(w)
    const event=ignite(w,'quake',home)
    expect(home.integrity).toBe(0)
    expect(event.collapsed).toBe(1)
    expect(event.pantry).toBe(16)
    expect(w.env.pantryLost).toBe(16)
    expect(p.account.pantry).toBe(0)
    advance(w,500)
    expect(home.integrity).toBe(0)
    expect(w.env.danger[tile(home)]).toBe(0)
    sample(w,initial)
  })
  it('isolates disaster randomness from resident actions and preserves the sequence across saves',()=>{
    const w=createWorld('해솔섬',3,{disasters:true})
    const alt=createWorld(w.seed,10,{disasters:true})
    const disabled=createWorld(w.seed,1,{disasters:false})
    const initial=sample(w)
    step(w,520)
    const replay=structuredClone(w)
    step(w,280)
    step(replay,280)
    step(alt,800)
    step(disabled,800)
    expect(disabled.env.incidents).toHaveLength(0)
    expect(w.env.incidents.length).toBeGreaterThan(0)
    const events=(state:World)=>state.env.incidents.map(d=>[d.start,d.kind,d.x,d.y,d.strength,d.duration])
    expect(events(w)).toEqual(events(alt))
    expect(isDeepStrictEqual(w,replay)).toBe(true)
    sample(w,initial)
  },30_000)
  it('rejects invalid locations and keeps a corner intervention within the map',()=>{
    const w=createWorld('가장자리',1,{disasters:false})
    expect(()=>ignite(w,'quake',{x:-1,y:0})).toThrow()
    expect(()=>ignite(w,'flood',{x:0,y:SIZE})).toThrow()
    ignite(w,'quake',{x:0,y:0})
    advance(w,8)
    expect(w.env.danger[SIZE-1]).toBe(0)
  })
})
