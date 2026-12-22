import { existsSync,readFileSync } from 'node:fs'
import type { Result } from './long-controls.ts'
import type { LongTrial } from './long.ts'
import type { LanguageTrial } from './language.ts'

// Keep per-person traces in the research archive. The browser gets aggregate
// diagnostics and the last ten deaths of each island with both rules enabled.
function compact(row:LongTrial){
  const {seed,mode,extinct,lastPair,lastBirth,births,adult,childDeaths,
    parents,generation,personYears,warnings,fled,causes}=row
  const {paths,noPath,scans,missed}=row.water
  const thirst=row.deaths.filter(d=>d.cause==='thirst')
  const sampled=thirst.filter(d=>d.samples===12)
  const last=mode!=='both'?[]:row.deaths.slice(-10).reverse().map(d=>{
    const {id,name,generation,tick,age,cause,water,action,blocked,polluted,reachable,samples,dry,unroutable,
      delayed,busy,warnings,fled,incident,out,noPath,danger}=d
    return {id,name,generation,tick,age,cause,water,action,blocked,polluted,reachable,samples,dry,unroutable,
      delayed,busy,warnings,fled,incident,out,noPath,danger}
  })
  // No population is added after extinction in these runs.
  const annual=row.annual.slice(0,row.annual.findLastIndex(n=>n>0)+1)
  const founders=row.founders.slice(0,row.founders.findLastIndex(n=>n>0)+1)
  const young=row.young.slice(0,annual.length)
  const after=mode==='both'?row.after:null
  const cohorts=mode==='both'?row.cohorts:[]
  return {seed,mode,annual,founders,young,extinct,lastPair,after,cohorts,lastBirth,births,adult,childDeaths,parents,
    generation,personYears,warnings,fled,causes,paths,noPath,scans,missed,last,
    sampled:sampled.length,unreachable:sampled.filter(d=>d.reachable===0).length,
    carried:thirst.filter(d=>d.water>0).length,delayed:thirst.filter(d=>d.delayed>0).length,
    exposed:thirst.filter(d=>d.danger>0).length}
}
function controls(){
  if(!existsSync('docs/M7_CONTROLS.json'))return null
  const runs:Result[]=JSON.parse(readFileSync('docs/M7_CONTROLS.json','utf8')).rows
  const years=runs.flatMap(r=>r.key==='checkpoint'?[]:[{
    seed:r.seed,key:r.key,extinct:r.extinct,births:r.births,thirst:r.causes.thirst
  }])
  const checks=runs.flatMap(r=>{
    if(r.key!=='checkpoint')return []
    const source=r.cases.filter(c=>c.cause==='thirst')
    const paired=source.filter(c=>c.outcomes!==null)
    const exposed=paired.filter(c=>c.outcomes![0].hazardStart!==null)
    const changes=(['emergencyDrink','noWaterPollution','muteWarnings'] as const).map(key=>{
      const outcomes=paired.map(c=>c.outcomes!.find(o=>o.key===key)!)
      return {key,alive:outcomes.filter(o=>o.alive).length,after:outcomes.filter(o=>o.after).length}
    })
    return [{seed:r.seed,deaths:source.length,pairs:paired.length,changes,
      linked:exposed.length,underway:exposed.filter(c=>c.outcomes![0].hazardStart!<=c.start).length}]
  })
  return {years,checks}
}
export function longData(){
  if(!existsSync('docs/M7_RESULTS.json'))return null
  const rows:LongTrial[]=JSON.parse(readFileSync('docs/M7_RESULTS.json','utf8')).rows
  const m6:LanguageTrial[]=JSON.parse(readFileSync('docs/M6_RESULTS.json','utf8')).rows
  const first=m6.filter(r=>r.policy==='old'||r.policy==='full').map(r=>({
    seed:r.seed,n:r.n,mode:r.policy==='old'?'off':'both',founders:r.history[1].founders,
  }))
  return {rows:rows.map(compact),first,controls:controls()}
}
export type LongData=NonNullable<ReturnType<typeof longData>>
