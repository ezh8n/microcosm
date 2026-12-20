import { SIZE, Terrain, type Point, type World } from './types.ts'
import type { Animal } from './fauna.ts'
import { distance, tile, walkable } from './rules.ts'
import { random } from './random.ts'

const bucket=(p:Point)=>(p.y>>3)*(SIZE>>3)+(p.x>>3)
export const maxAnimals=96, maxLineage=4096
export const clamp=(v:number)=>Math.min(100,Math.max(0,v))

// Dead animals are retained for family histories but never scanned by a turn.
class Ranges {
  readonly living=new Set<number>()
  readonly bins=new Map<number,Set<number>>()
  readonly turns=Array.from({length:8},()=>new Set<number>())
  constructor(w:World) {
    for(const a of w.fauna.animals) if(a.died===null) this.insert(a)
  }
  insert(a:Animal) {
    this.living.add(a.id)
    this.turns[a.id%8].add(a.id)
    this.enter(a)
  }
  enter(a:Animal) {
    const key=bucket(a)
    let bin=this.bins.get(key)
    if(!bin) this.bins.set(key,bin=new Set())
    bin.add(a.id)
  }
  remove(a:Animal) {
    this.living.delete(a.id)
    this.turns[a.id%8].delete(a.id)
    this.bins.get(bucket(a))?.delete(a.id)
  }
}
const indices=new WeakMap<World,Ranges>()
export function animalIndex(w:World) {
  let index=indices.get(w)
  if(!index) indices.set(w,index=new Ranges(w))
  return index
}
export function nearbyAnimals(w:World,a:Animal,radius:number) {
  const index=animalIndex(w), nearby:Animal[]=[]
  for(let y=Math.max(0,a.y-radius)>>3;y<=Math.min(SIZE-1,a.y+radius)>>3;y++) {
    for(let x=Math.max(0,a.x-radius)>>3;x<=Math.min(SIZE-1,a.x+radius)>>3;x++) {
      const bin=index.bins.get(y*(SIZE>>3)+x)
      if(!bin) continue
      for(const id of bin) {
        const b=w.fauna.animals[id-1]
        if(a.id!==id && b.health>0 && distance(a,b)<=radius) nearby.push(b)
      }
    }
  }
  return nearby.sort((a,b)=>a.id-b.id)
}

export function rememberAnimal(w:World,a:Animal,text:string,human:number|null=null,other:number|null=null,event:number|null=null) {
  const memories=a.memories
  if(memories.length>=12) memories.shift()
  memories.push({tick:w.tick,x:a.x,y:a.y,human,animal:other,text,event})
}

export function animalBond(w:World,a:Animal,id:number,delta:number,kin=false) {
  const list=kin?a.kin:a.humans
  const i=list.findIndex(r=>r.id===id)
  const old=i<0?0:list.splice(i,1)[0].trust
  const trust=Math.max(-100,Math.min(100,Math.round(old+delta)))
  list.push({id,tick:w.tick,trust})
  if(list.length>12) list.shift()
  return trust
}

const directions=[-1,1,-SIZE,SIZE,-SIZE-1,-SIZE+1,SIZE-1,SIZE+1]
function clear(w:World,i:number) {
  return i>=0 && i<SIZE*SIZE && !w.env.blocked[i] && walkable(w.terrain[i])
}
// Each step checks its two corner tiles and the locally visible danger. A
// sprint cannot cross a river or jump over a collapsed route.
function move(w:World,a:Animal,target:Point,away:boolean) {
  const index=animalIndex(w), origin=tile(a)
  let previous=-1
  for(let step=0;step<a.speed;step++) {
    const start=tile(a)
    if(!away && start===tile(target)) break
    let best=-Infinity,next=start
    for(const d of directions) {
      const i=start+d, x=i%SIZE,y=Math.floor(i/SIZE)
      if(i===previous || !clear(w,i) || Math.abs(x-a.x)>1) continue
      if(x!==a.x && y!==a.y && (!clear(w,start+x-a.x)||!clear(w,start+(y-a.y)*SIZE))) continue
      const dx=Math.abs(target.x-x),dy=Math.abs(target.y-y)
      const dist=Math.max(dx,dy)+.33*Math.min(dx,dy)
      const cover=a.species==='bear' && w.terrain[i]===Terrain.Forest ? .18 : 0
      const score=(away?dist:-dist)+cover+random(a)*.15-w.env.danger[i]*.07
      if(score>best) {best=score;next=i}
    }
    if(next===start) break
    const before=bucket(a)
    previous=start
    a.x=next%SIZE
    a.y=Math.floor(next/SIZE)
    if(before!==bucket(a)) {
      index.bins.get(before)?.delete(a.id)
      index.enter(a)
    }
  }
  return origin!==tile(a)
}

export const moveAnimal=(w:World,a:Animal,target:Point)=>move(w,a,target,false)
export const fleeAnimal=(w:World,a:Animal,target:Point)=>move(w,a,target,true)
