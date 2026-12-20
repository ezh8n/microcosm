import { strict as assert } from 'node:assert'
import { gini, wealth } from '../src/engine/wealth.ts'
import type { Resident, World } from '../src/engine/types.ts'

// Exactly a tenth of the population by mass. A tied boundary contributes the
// same asset units regardless of which person or fraction of a person is used.
export function topShare(values:number[]) {
  const sorted=values.toSorted((a,b)=>b-a)
  const total=values.reduce((a,b)=>a+b,0)
  if (!total) return 0
  const n=Math.floor(sorted.length/10)
  return (sorted.slice(0,n).reduce((a,b)=>a+b,0)+sorted[n]*(sorted.length%10)/10)/total
}

export function snapshot(w:World) {
  const people=w.residents.filter(p=>p.health>0)
  const assets=people.map(wealth)
  const food=people.map(p=>p.inventory.food+p.account.pantry)
  const sum=(a:number[])=>a.reduce((n,v)=>n+v,0)
  return {
    founders:people.filter(p=>p.id<=w.founders).length,
    alive:people.length, births:w.residents.length-w.founders,
    wealthGini:gini(assets),foodGini:gini(food),topShare:topShare(assets),
    pocketGini:gini(people.map((p,i)=>assets[i]-p.account.pantry)),
    storedFood:sum(people.map(p=>p.account.pantry)),
    storers:people.filter(p=>p.account.pantry>0).length,
    foodless:food.filter(v=>!v).length,
    housed:people.filter(p=>p.home!==null).length,
    wealth:sum(assets), food:sum(food),
  }
}

// No sorting of identical wealth by ID. The boundary tie is included in full,
// so sizes may be larger than 25%. If the cuts coincide omit the tied middle.
export function splitByRank(values:number[]) {
  const sorted=values.toSorted((a,b)=>a-b)
  const index=Math.ceil(values.length/4)-1
  const low=sorted[index], high=sorted[sorted.length-1-index]
  return values.map(v=>v<low || (low<high && v===low) ? -1 :
    v>high || (low<high && v===high) ? 1 : 0)
}

export function entrants(w:World) {
  const alive=w.residents.slice(0,w.founders).filter(p=>p.health>0)
  const ranks=splitByRank(alive.map(wealth))
  const ids=(keep:(p:Resident,i:number)=>boolean)=>alive.filter(keep).map(p=>p.id)
  return {
    housed:ids(p=>p.home!==null),unhoused:ids(p=>p.home===null),
    stored:ids(p=>p.account.pantry>0),noStore:ids(p=>p.account.pantry===0),
    poor:ids((_,i)=>ranks[i]<0),rich:ids((_,i)=>ranks[i]>0),
  }
}

export function follow(w:World,groups:ReturnType<typeof entrants>) {
  const result=(ids:number[])=>({n:ids.length,survived:ids.filter(id=>w.residents[id-1].health>0).length})
  return {
    housed:result(groups.housed),unhoused:result(groups.unhoused),
    stored:result(groups.stored),noStore:result(groups.noStore),
    poor:result(groups.poor),rich:result(groups.rich),
  }
}

// Exposure is measured at every tick end among the residents still alive,
// including births. Hunger and empty carried rations are distinct here.
export function exposure() {
  return {personTicks:0,hungryTicks:0,criticalTicks:0,emptyTicks:0,starvedTicks:0,thirstTicks:0}
}
export function observe(w:World,t:ReturnType<typeof exposure>) {
  for (const p of w.residents) {
    if (!p.health) continue
    t.personTicks++
    if (p.hunger>=80) {
      t.hungryTicks++
      if (p.hunger>=100) t.criticalTicks++
    }
    if (!p.inventory.food) {
      t.emptyTicks++
      if (p.hunger>=80 && !p.account.pantry) t.starvedTicks++
    }
    if (p.thirst>=100) t.thirstTicks++
  }
}

export function flows(w:World,foodTrades:number) {
  const {trades,offered,declined,expired,repeated,deposited,withdrawn,redistributed,inherited}=w.economy.totals
  assert.equal(offered,trades+declined+expired+w.economy.pending.length)
  assert.ok(foodTrades<=trades && repeated<=trades && redistributed<=withdrawn)
  return {
    trades,foodTrades,offered,declined,expired,repeated,deposited,withdrawn,redistributed,inherited,
    gathered:w.totals.gathered.food, consumed:w.totals.consumed.food, donated:w.social.counters.food,
    unclaimed:w.residents.filter(p=>!p.health).reduce((n,p)=>n+wealth(p),0),
  }
}
export type Flows = ReturnType<typeof flows>
export function delta(end:Flows,before:Flows) {
  const out={...end}
  for (const k of Object.keys(out) as (keyof Flows)[]) out[k]-=before[k]
  return out
}

export function founderAssets(w:World) {
  return w.residents.slice(0,w.founders).map(p=>p.health?wealth(p):-1)
}

export function samePeople(before:number[], after:number[], controls:number[][]) {
  assert.ok(controls.every(row=>row.length===before.length))
  const included=after.map((v,i)=>v>=0 && controls.every(row=>row[i]>=0))
  const pre=before.filter((_,i)=>included[i])
  const final=after.filter((_,i)=>included[i])
  assert.ok(pre.every(v=>v>=0))
  return {n:pre.length, preGini:gini(pre),finalGini:gini(final)}
}
