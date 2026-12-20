import { strict as assert } from 'node:assert'
import { createWorld, step } from '../src/engine/index.ts'
import { TICKS_PER_DAY, DAYS_PER_SEASON, type World } from '../src/engine/types.ts'
import { probes } from '../src/engine/probes.ts'
import { seedOf, environmentalDraw } from '../src/engine/random.ts'
import report from '../docs/M2_COMPARISON.json' with { type: 'json' }

export const day = TICKS_PER_DAY
export const year = 4 * DAYS_PER_SEASON * day
// Tick zero is 08:00 on day 1. The first winter starts at midnight on day 46.
export const winter = 3 * DAYS_PER_SEASON * day - 32
export const seeds = report.runs.map(r=>r.seed)
export const population = report.population

export const living = (w: World) => w.residents.reduce((n,p)=>n+Number(p.health > 0),0)
export function island(seed:string, enabled:boolean) {
  return createWorld(seed,population,{generations:false,information:enabled,aid:enabled})
}

export function checkBaseline(w:World,enabled:boolean) {
  const recorded = report.runs.find(r=>r.seed === w.seed)!.results[enabled?'both':'none']
  assert.equal(w.tick,year)
  assert.equal(w.residents.length,population)
  assert.equal(living(w),recorded.alive)
  for (const k of ['water','food','shared','verified','contested','requested','refused','repaid','met'] as const)
    assert.equal(w.social.counters[k],recorded[k])
}

function finish(w:World) {
  step(w,year-w.tick)
  return living(w)
}

export function preserve(seed:string) {
  const w = island(seed,true)
  probes.set(w,{ keepLast:true, onAid: (p,_,item) => assert.ok(p.inventory[item] > 1) })
  step(w,day*30)
  const at30 = living(w)
  return { at30, at60:finish(w), water:w.social.counters.water, food:w.social.counters.food }
}

export function winterTest(w:World) {
  assert.equal(w.tick,winter-1)
  const end = (doubleFood:boolean,doubleWater:boolean) => {
    const fork = structuredClone(w)
    probes.set(fork,{doubleFood,doubleWater})
    return finish(fork)
  }
  return { water:end(false,true), food:end(true,false), both:end(true,true) }
}

type Gift = { donor:number; recipient:number; item:'water'|'food'; last:boolean; tick:number }
export type { Gift }

export function sample(seed:string,gifts:Gift[],perStratum=16) {
  return [true,false].flatMap(last=>gifts.filter(g=>g.last===last && g.tick<=year-7*day)
    .map(g=>({g,rank:environmentalDraw(seedOf(seed+'/first-gift'),g.donor,0)}))
    .sort((a,b)=>a.rank-b.rank||a.g.donor-b.g.donor)
    .slice(0,perStratum).map(({g})=>g)).sort((a,b)=>a.tick-b.tick)
}

export function oneChoice(w:World,g:Gift) {
  assert.equal(w.tick,g.tick-1)
  const fork=structuredClone(w)
  let blocked=0
  probes.set(fork,{ refuse:(a,b,item)=>{
    if (fork.tick!==g.tick || a.id!==g.donor || b.id!==g.recipient || item!==g.item) return false
    assert.equal(g.last,a.inventory[item]===1)
    blocked++
    return true
  }})
  const survival = (d:number) => {
    step(fork,g.tick+day*d-fork.tick)
    return { donor:Number(fork.residents[g.donor-1].health>0),
      recipient:Number(fork.residents[g.recipient-1].health>0) }
  }
  const after1=survival(1), after7=survival(7)
  assert.equal(blocked,1)
  return { after1, after7 }
}
