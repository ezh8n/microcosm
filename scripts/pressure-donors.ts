import { strict as assert } from 'node:assert'
import { step } from '../src/engine/index.ts'
import { probes } from '../src/engine/probes.ts'
import { checkBaseline, day, island, oneChoice, population, sample, year, type Gift } from './pressure-policies.ts'

export function snapshot(gifts:Gift[], deaths:Uint32Array) {
  const after = (days:number) => {
    const eligible=gifts.filter(g=>g.tick+days*day<=year)
    return { n:eligible.length, alive:eligible.filter(g=>deaths[g.donor]>g.tick+days*day).length }
  }
  return { n:gifts.length, after1:after(1), after7:after(7),
    at60:gifts.filter(g=>deaths[g.donor]>year).length }
}

// Track the first time a resident actually gave away a unit, including repayments.
// Death at an observation tick counts as dead. Those too late for follow-up are censored.
export function donors(seed:string,perStratum=16) {
  const full=island(seed,true)
  const deaths = new Uint32Array(population+1).fill(year+1)
  const first = new Map<number,Gift>()
  probes.set(full,{ onAid(donor,recipient,item){
    if (!first.has(donor.id)) first.set(donor.id,{ donor:donor.id,recipient:recipient.id,item,
      last:donor.inventory[item]===1,tick:full.tick })
  }})
  while (full.tick<year) {
    step(full)
    for (const p of full.residents) if (!p.health && deaths[p.id]>year) deaths[p.id]=full.tick
  }
  checkBaseline(full,true)
  const gifts=[...first.values()]
  const replay=island(seed,true)
  const pairs=sample(seed,gifts,perStratum).map(g=>{
    step(replay,g.tick-1-replay.tick)
    const alive=(d:number)=>({
      donor:Number(deaths[g.donor]>g.tick+d*day),
      recipient:Number(deaths[g.recipient]>g.tick+d*day),
    })
    const refused=oneChoice(replay,g)
    return {...g,given:{after1:alive(1),after7:alive(7)},refused}
  })
  assert.ok(pairs.length>0 && pairs.length<=2*perStratum)
  return { all:snapshot(gifts,deaths),
    last:snapshot(gifts.filter(g=>g.last),deaths),
    spare:snapshot(gifts.filter(g=>!g.last),deaths),
    water:snapshot(gifts.filter(g=>g.item==='water'),deaths),
    food:snapshot(gifts.filter(g=>g.item==='food'),deaths),
    pairs }
}
