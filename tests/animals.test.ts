import { isDeepStrictEqual } from 'node:util'
import { describe, expect, it } from 'vitest'
import { createWorld, step } from '../src/engine/index.ts'
import { addAnimal, animalStep, killAnimal } from '../src/engine/animals.ts'
import { animalIndex, maxAnimals, moveAnimal, nearbyAnimals } from '../src/engine/animal-tools.ts'
import { Resource, SIZE, Terrain, TICKS_PER_YEAR } from '../src/engine/types.ts'
import { point, tile } from '../src/engine/rules.ts'
import { indexFor } from '../src/engine/spatial.ts'
import { random } from '../src/engine/random.ts'
import { sample } from '../scripts/experiment.ts'

function isolated(type:number=Resource.Food) {
  const w=createWorld('고요한 섬',1,{disasters:false,wildlife:true,bears:0,dogs:0,experiment:true})
  const i=w.resource.findIndex((k,i)=>k===type && i/SIZE<90)
  const a=addAnimal(w,'bear',point(i))!
  return {w,a,i,index:indexFor(w)}
}

describe('wildlife',()=>{
  it('starts in forest or mountain habitat without consuming resident randomness',()=>{
    const w=createWorld('해솔섬',30,{wildlife:true,bears:40,dogs:0})
    const other=createWorld('해솔섬',30,{wildlife:false})
    expect(w.rng).toBe(other.rng)
    expect(w.residents).toEqual(other.residents)
    expect(w.fauna.animals).toHaveLength(40)
    expect(other.fauna.animals).toHaveLength(0)
    for(const a of w.fauna.animals) {
      expect([Terrain.Forest,Terrain.Mountain]).toContain(w.terrain[tile(a)])
      expect(a.owner).toBeNull()
    }
  })
  it.each([Resource.Water,Resource.Food])('subtracts a real resource and queues regeneration for %i',kind=>{
    const {w,a,i,index}=isolated(kind)
    const init=sample(w), before=w.amount[i]
    a.hunger=kind===Resource.Food?70:0
    a.thirst=kind===Resource.Water?70:0
    w.tick=1
    animalStep(w,index)
    expect(w.amount[i]).toBe(before-1)
    expect(w.depleted).toContain(i)
    expect(w.fauna.eaten[kind===Resource.Food?'food':'water']).toBe(1)
    sample(w,init)
  })
  it('does not drink contaminated water even while standing on a water tile',()=>{
    const {w,a,i,index}=isolated(Resource.Water)
    w.env.pollution[i]=100
    a.thirst=89
    w.tick=1
    animalStep(w,index)
    expect(w.fauna.eaten.water).toBe(0)
  })
  it('sleeps in its den in winter, ages and leaves its history after death',()=>{
    const {w,a,index}=isolated()
    w.tick=4289
    const before=a.hunger
    animalStep(w,index)
    expect(a.action).toBe('겨울잠')
    expect(a.hunger-before).toBeLessThan(1)
    a.born=1-a.lifespan*TICKS_PER_YEAR
    w.tick+=8
    animalStep(w,index)
    expect(a.health).toBe(0)
    expect(w.fauna.animals[0]).toBe(a)
    expect(animalIndex(w).living.size).toBe(0)
    killAnimal(w,a,'중복')
    expect(w.fauna.counts.deaths).toBe(1)
  })
  it('breeding requires viable nearby partners and abundant food and preserves lineage',()=>{
    const {w,a,index,i}=isolated()
    const b=addAnimal(w,'bear',a)!
    a.sex='female'
    b.sex='male'
    a.hunger=a.thirst=10
    let rng=0
    while(random({rng})>=.075) rng++
    a.rng=rng
    w.tick=1
    const lean=structuredClone(w)
    lean.amount[i]=1
    animalStep(lean,indexFor(lean))
    expect(lean.fauna.animals).toHaveLength(2)
    animalStep(w,index)
    expect(w.fauna.animals).toHaveLength(3)
    const child=w.fauna.animals[2]
    expect(child.parents).toEqual([a.id,b.id])
    expect(b.children).toEqual([child.id])
    expect(a.children).toEqual([child.id])
    expect(child.generation).toBe(2)
    expect(Math.abs(child.traits.friendly-(a.traits.friendly+b.traits.friendly)/2)).toBeLessThanOrEqual(10)
    expect(w.fauna.counts.births).toBe(1)
  })
  it('checks every movement step, retains unique IDs and bounds the active population',()=>{
    const {w,a,i}=isolated()
    a.speed=2
    for(const d of [-1,1,SIZE,-SIZE,-SIZE-1,-SIZE+1,SIZE-1,SIZE+1]) w.env.blocked[i+d]=1
    expect(moveAnimal(w,a,point(i+2))).toBe(false)
    const b=addAnimal(w,'bear',a)!
    expect(nearbyAnimals(w,a,1)).toEqual([b])
    killAnimal(w,b,'검사용')
    expect(nearbyAnimals(w,a,1)).toHaveLength(0)
    for(let j=1;j<maxAnimals;j++) addAnimal(w,'bear',a)
    expect(addAnimal(w,'bear',a)).toBeNull()
    expect(w.fauna.animals.at(-1)?.id).toBe(maxAnimals+1)
  })
  it('replays resource consumption and staggered actions including a reconstructed index',()=>{
    const w=createWorld('산골',12,{wildlife:true,bears:6,dogs:0,disasters:false})
    const init=sample(w)
    step(w,137)
    const copy=structuredClone(w)
    step(w,210)
    for(let i=0;i<210;i++) step(copy)
    sample(w,init)
    expect(isDeepStrictEqual(w,copy)).toBe(true)
  })
})
