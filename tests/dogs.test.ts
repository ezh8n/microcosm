import { isDeepStrictEqual } from 'node:util'
import { describe, expect, it } from 'vitest'
import { createWorld, step } from '../src/engine/index.ts'
import { addAnimal, animalStep } from '../src/engine/animals.ts'
import { animalIndex } from '../src/engine/animal-tools.ts'
import { dogExplore, avoidBear } from '../src/engine/dogs.ts'
import { Resource, SIZE, Terrain, TICKS_PER_YEAR } from '../src/engine/types.ts'
import { point, tile } from '../src/engine/rules.ts'
import { indexFor } from '../src/engine/spatial.ts'
import { random } from '../src/engine/random.ts'
import { sample } from '../scripts/experiment.ts'

function isolated(type:number=Resource.Food) {
  const w=createWorld('고요한 섬',1,{disasters:false,wildlife:true,bears:0,dogs:0,taming:false,domestication:true})
  const i=w.resource.findIndex((k,i)=>k===type && i/SIZE<90)
  const a=addAnimal(w,'dog',point(i))!
  a.hunger=a.thirst=10
  return {w,a,i,index:indexFor(w)}
}

describe('dog ecology',()=>{
  it('initializes free-ranging animals independently of residents and bears',()=>{
    const w=createWorld('바람골',30,{wildlife:true,bears:6,dogs:50})
    const base=createWorld('바람골',30,{wildlife:true,bears:6,dogs:0})
    expect(w.fauna.animals.slice(0,6)).toEqual(base.fauna.animals)
    expect(w.rng).toBe(base.rng)
    expect(w.fauna.animals).toHaveLength(56)
    for(const a of w.fauna.animals.slice(6)){
      expect(a.species).toBe('dog')
      expect([Terrain.Forest,Terrain.Plain]).toContain(w.terrain[tile(a)])
      expect(a.owner).toBeNull()
      expect(a.humans).toEqual([])
    }
  })
  it.each([Resource.Food,Resource.Water])('accounts for map use separately from human gifts %i',kind=>{
    const {w,a,i,index}=isolated(kind)
    const initial=sample(w), before=w.amount[i]
    const need=kind===Resource.Food?'hunger':'thirst'
    const item=kind===Resource.Food?'food':'water'
    const pets=kind===Resource.Food?'petFood':'petWater'
    a[need]=80
    w.tick=1
    animalStep(w,index)
    expect(w.fauna.counts[pets]).toBe(0)
    a.owner=1
    a[need]=80
    w.tick+=8
    animalStep(w,index)
    expect(w.fauna.counts[pets]).toBe(1)
    expect(w.fauna.counts.dogFood+w.fauna.counts.dogWater).toBe(0)
    expect(w.amount[i]).toBe(before-2)
    expect(w.fauna.eaten[item]).toBe(2)
    sample(w,initial)
  })
  it('learns reciprocal pack bonds and can be wounded by a visible bear',()=>{
    const {w,a,index}=isolated()
    const b=addAnimal(w,'dog',a)!
    a.traits.aggression=b.traits.aggression=30
    dogExplore(w,a,index)
    expect(a.kin.find(k=>k.id===b.id)?.trust).toBe(4)
    expect(b.kin.find(k=>k.id===a.id)?.trust).toBe(4)
    const bear=addAnimal(w,'bear',a)!
    bear.traits.aggression=bear.hunger=100
    expect(avoidBear(w,a)).toBe(true)
    expect(a.health).toBe(88)
    expect(a.action).toBe('도주')
  })
  it('passes on parental traits only when enabled, without learned trust or ownership',()=>{
    const {w,a,index}=isolated()
    const b=addAnimal(w,'dog',a)!
    a.traits.friendly=b.traits.friendly=100
    a.sex='female'
    b.sex='male'
    a.owner=1
    let rng=0
    while(random({rng})>=.075) rng++
    a.rng=rng
    w.tick=1
    const off=structuredClone(w)
    off.nature.domestication=false
    animalStep(w,index)
    animalStep(off,indexFor(off))
    const child=w.fauna.animals[2]
    expect(child.traits.friendly).toBeGreaterThanOrEqual(91)
    expect(off.fauna.animals[2].traits.friendly).toBeLessThanOrEqual(74)
    expect(child.owner).toBeNull()
    expect(child.humans).toEqual([])
    expect(child.birthHome).toBe(1)
    expect(child.parents).toEqual([a.id,b.id])
    expect(child.generation).toBe(2)
  })
  it('ages and leaves the active index at death',()=>{
    const {w,a,index}=isolated()
    w.tick=1
    a.born=1-a.lifespan*TICKS_PER_YEAR
    animalStep(w,index)
    expect(a.health).toBe(0)
    expect(animalIndex(w).living.size).toBe(0)
    expect(a.died).toBe(1)
  })
  it('replays the same animal and human choices after restoration',()=>{
    const w=createWorld('여울',12,{wildlife:true,bears:3,dogs:12,taming:true})
    const initial=sample(w)
    step(w,137)
    const copy=structuredClone(w)
    step(w,189)
    for(let i=0;i<189;i++) step(copy)
    sample(w,initial)
    expect(isDeepStrictEqual(w,copy)).toBe(true)
  })
})
