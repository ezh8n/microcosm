import { strict as assert } from 'node:assert'
import { readFileSync, writeFileSync } from 'node:fs'
import { createWorld, step } from '../src/engine/index.ts'
import { closeKin } from '../src/engine/life.ts'
import { probes } from '../src/engine/probes.ts'
import { distance } from '../src/engine/rules.ts'
import { TICKS_PER_DAY as DAY, type Resident } from '../src/engine/types.ts'
import { decode } from '../src/storage.ts'
import { sample, YEAR } from './experiment.ts'
import type { ContinuityTrial } from './continuity.ts'

const path = 'docs/M75_HAESOL.json'
const rows: ContinuityTrial[] = JSON.parse(readFileSync('docs/M75_RESULTS.json','utf8')).rows
const ref = rows.find(r=>r.seed==='해솔섬' && r.mode==='full')
assert(ref && ref.extinctTick !== null && ref.ticks===Math.ceil(ref.extinctTick/YEAR)*YEAR)
const w = createWorld(ref.seed,30,{continuity:{}})
const initial = sample(w)
const annual = [initial.alive]
const adult = (p:Resident) => !!p.health && p.age>=18
const trust = (a:Resident,b:Resident) => a.mind.bonds.find(bond=>bond.other===b.id)?.trust ?? 0
const pool = () => ({adultPairTicks:0,withinAgeGap:0,unrelated:0,withinBirthAges:0,underChildLimit:0})
const pools = {founder:pool(),descendant:pool()}
const partners = (p:Resident) => p.life.records.filter(r=>r.kind==='partner')
  .map(r=>({tick:r.tick,other:r.actors.find(id=>id!==p.id)}))

function pair(low:number,high:number) {
  return {ids:[low,high],ticks:0,days:0,unpairedTicks:0,closest:Infinity,closestAt:0,
    nearDays:0,nearTicks:0,mutualTrustTicks:0,
    turns:[] as {tick:number;actor:number;distance:number;trust:number[]}[]}
}
const pairs = new Map<string,ReturnType<typeof pair>>()
let householdChecks = 0
probes.set(w,{onHousehold(a,b) {
  if (a.id>w.founders || b.id>w.founders) householdChecks++
}})

// Position and relationship at tick end. Family step follows all movement.
// A potential couple is an upper bound, not evidence of intent or readiness.
function inspect() {
  const atDay = w.tick%DAY===0
  for (let i=w.founders;i<w.residents.length;i++) {
    const b = w.residents[i]
    if (!adult(b)) continue
    for (let j=0;j<i;j++) {
      const a = w.residents[j]
      if (!adult(a)) continue
      const group = j<w.founders ? pools.founder : pools.descendant
      group.adultPairTicks++
      if (Math.abs(a.age-b.age)>18) continue
      group.withinAgeGap++
      if (closeKin(w,a,b)) continue
      group.unrelated++
      if (a.age>48 || b.age>48) continue
      group.withinBirthAges++
      if (a.life.children.length>=4 || b.life.children.length>=4) continue
      group.underChildLimit++
      const key = a.id+'-'+b.id
      let row = pairs.get(key)
      if (!row) pairs.set(key,row=pair(a.id,b.id))
      const d = distance(a,b)
      row.ticks++
      if (atDay) row.days++
      if (!a.life.partner && !b.life.partner) row.unpairedTicks++
      if (d<row.closest) {row.closest=d;row.closestAt=w.tick}
      if (d>2) continue
      row.nearTicks++
      if (atDay) row.nearDays++
      const scores = [trust(a,b),trust(b,a)]
      if (scores.every(v=>v>=5)) row.mutualTrustTicks++
      // Match the 24-tick ID schedule in familyStep. This is a slot,
      // not proof court() got past the personal readiness check.
      for (const p of [a,b]) if (!p.life.partner && (w.tick-p.id)%24===0) {
        // Provisioning follows the family step and can change bonds.
        assert(!w.civic.events.some(e=>e.tick===w.tick && e.kind==='supply' &&
          (e.actors.includes(a.id) || e.actors.includes(b.id))))
        row.turns.push({tick:w.tick,actor:p.id,distance:d,trust:scores})
      }
    }
  }
}

while (w.tick<ref.ticks) {
  // No island-born adult can exist before 18 years.
  if (w.tick<18*YEAR) step(w,DAY)
  else {step(w);inspect()}
  if (w.tick%YEAR) continue
  annual.push(sample(w,initial).alive)
  decode({version:9,world:w,selected:1,favorites:[],savedAt:0})
}
const descendants = w.residents.slice(w.founders)
const cohort = descendants.map(p=>{
  const {id,name,age,life} = p
  return {id,name,parents:life.parents,born:life.born,age,died:life.died,cause:life.cause,
    partners:partners(p),children:life.children}
})
const extinctTick = Math.max(...w.residents.map(p=>p.life.died??0))
const {counts,works} = w.continuity!
assert.equal(extinctTick,ref.extinctTick)
assert.deepEqual(annual,ref.annual.slice(0,annual.length))
assert(ref.annual.slice(annual.length).every(n=>n===0))
assert.deepEqual(counts,ref.counts)
for (const key of Object.keys(ref.works) as (keyof ContinuityTrial['works'])[]) assert.equal(works[key],ref.works[key])
assert.equal(cohort.length,ref.births)
assert.equal(cohort.filter(p=>p.age>=18).length,ref.adult)
assert.equal(cohort.filter(p=>p.children.length).length,ref.parents)
assert.equal(cohort.filter(p=>p.age<18 && p.died!==null).length,ref.childDeaths)
assert.equal(cohort.filter(p=>p.age<2 && p.died!==null).length,ref.infantDeaths)
for (const [cause,n] of Object.entries(ref.causes)) assert.equal(w.residents.filter(p=>p.life.cause===cause).length,n)

const result = {seed:ref.seed,mode:ref.mode,founders:w.founders,annual,extinctTick,cohort,
  householdChecks,pools,pairs:[...pairs.values()]}
if (process.argv.includes('--check')) assert.deepEqual(result,JSON.parse(readFileSync(path,'utf8')))
else writeFileSync(path,JSON.stringify(result,null,2)+'\n')
console.log(path,cohort.length,'births,',pairs.size,'potential pairs,',householdChecks,'household checks')
