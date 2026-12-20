import { deepEqual, equal } from 'node:assert/strict'
import { parseArgs } from 'node:util'
import { M4_OPTIONS } from '../src/engine/ecology.ts'
import { M3_OPTIONS } from '../src/engine/wealth.ts'
import { run, YEAR } from './experiment.ts'
import { closeKin } from '../src/engine/life.ts'
import type { World } from '../src/engine/types.ts'
import baseline from '../docs/M2_COMPARISON.json' with { type: 'json' }

const labels=['none','information','aid','both'] as const
type Arm=typeof labels[number]

export function genealogy(w:World) {
  const list=w.residents
  for (const [i,p] of list.entries()) {
    const l=p.life
    equal(i+1,p.id)
    equal(p.health>0,l.died===null)
    equal(l.parents.length,i<w.founders ? 0:2)
    if (l.parents.length) {
      const parents=l.parents.map(id=>list[id-1])
      equal(parents.every(q=>q.id<p.id && q.life.children.includes(p.id)),true)
      equal(closeKin(w,parents[0],parents[1]),false)
      equal(l.generation,Math.max(...parents.map(q=>q.life.generation))+1)
      equal(p.age,Math.floor(((l.died??w.tick)-l.born!)/YEAR))
    }
    if (l.partner) {
      equal(list[l.partner-1].life.partner,p.id)
      equal(closeKin(w,p,list[l.partner-1]),false)
    }
    equal(new Set(l.children).size,l.children.length)
    for (const id of l.children) equal(list[id-1].life.parents.some(n=>n===p.id),true)
  }
  const living=list.filter(r=>r.health)
  return {year:w.tick/YEAR,alive:living.length,births:list.length-w.founders,
    deaths:list.length-living.length, generation:Math.max(...list.map(r=>r.life.generation)),
    pairs:living.filter(r=>r.life.partner).length/2, children:living.filter(r=>r.age<18).length,
    learned:list.filter(r=>r.life.records.some(e=>e.kind==='learn' && e.actors[0]===r.id)).length,
    orphaned:living.filter(r=>r.age<18 && r.life.parents.length && r.life.parents.every(id=>!list[id-1].health)).length}
}

export function century(seed:string,years=100,m3=false) {
  const history: ReturnType<typeof genealogy>[]=[]
  const r=run(seed,30,years*YEAR,m3 ? M3_OPTIONS : M4_OPTIONS,w=>{
    if (w.tick%YEAR===0) {
      const row=genealogy(w)
      if (row.year%10===0 || row.year===1 || row.year===years) history.push(row)
    }
  })
  return {seed, history, ...r.populationHistory, warnings:r.warnings,ticksPerSecond:r.timing.ticksPerSecond}
}

export function crowded(seed:string,m3=false) {
  const arms=labels.map(arm=>{
    const r=run(seed,1000,YEAR,{...(m3?M3_OPTIONS:M4_OPTIONS),information:arm==='both'||arm==='information', aid:arm==='both'||arm==='aid'},w=>{
      if (w.tick===YEAR) genealogy(w)
    })
    const m2=baseline.runs.find(x=>x.seed===seed)?.results[arm].alive
    const {foundersAlive, descendantsAlive,births,deaths,aged}=r.populationHistory
    equal(foundersAlive+descendantsAlive,r.last.alive)
    equal(births-deaths,r.last.alive-1000)
    return {arm,foundersAlive,descendantsAlive,births,deaths,aged,m2,alive:r.last.alive,warnings:r.warnings}
  })
  deepEqual(arms.map(a=>a.arm),labels)
  return {seed,arms}
}

if (import.meta.filename===process.argv[1]) {
  const { values } = parseArgs({options:{seeds:{type:'string'},m3:{type:'boolean'},crowded:{type:'boolean'}}})
  const seeds=values.seeds?.split(',') ?? baseline.runs.slice(0,values.crowded?5:3).map(row=>row.seed)
  console.log(JSON.stringify(seeds.map(s=>values.crowded?crowded(s,values.m3):century(s,100,values.m3)),null,2))
}
