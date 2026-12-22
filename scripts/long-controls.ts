import { strict as check } from 'node:assert'
import { readFileSync,writeFileSync,mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createWorld,step } from '../src/engine/index.ts'
import { TICKS_PER_DAY as DAY,TICKS_PER_YEAR as YEAR } from '../src/engine/types.ts'
import { probes } from '../src/engine/probes.ts'
import { parallel,run,seeds,type LongTrial } from './long.ts'

export const controlKeys=['clearTips','clearWarnings','muteWarnings','emergencyDrink','noWaterPollution'] as const
const keys=[...controlKeys,'checkpoint'] as const
const tasks=keys.flatMap(key=>seeds.slice(0,3).map(seed=>({key,seed})))

export function checkpoint(r:LongTrial){
  // Replay the same person from a common state. Only include residents already
  // born at the branch point. A new child in a divergent world is not a match.
  const world=createWorld(r.seed)
  const probeKeys=['baseline','emergencyDrink','noWaterPollution','muteWarnings'] as const
  const cases=r.deaths.map(d=>{
    const start=Math.max(0,d.tick-4*DAY)
    step(world,start-world.tick)
    const subject=world.residents[d.id-1]
    if(!subject?.health)return {id:d.id,start,tick:d.tick,cause:d.cause,outcomes:null}
    const outcomes=probeKeys.map(key=>{
      const w=structuredClone(world)
      if(key!=='baseline')probes.set(w,{[key]:true})
      const p=w.residents[d.id-1]
      step(w,d.tick-start)
      const alive=!!p.health
      if(key==='baseline'){
        check.equal(p.life.died,d.tick)
        check.equal(p.life.cause,d.cause)
        check.deepEqual([p.x,p.y],[d.x,d.y])
      }
      step(w,3*DAY)
      const exposure=d.incidentId?w.env.incidents.find(i=>i.id===d.incidentId):null
      return {key,alive,after:!!p.health,cause:p.life.cause,died:p.life.died,
        hazardStart:exposure?.start??null}
    })
    return {id:d.id,start,tick:d.tick,cause:d.cause,outcomes}
  })
  return {seed:r.seed,key:'checkpoint' as const,cases}
}
function control(seed:string,key:typeof controlKeys[number]){
  const r=run(seed,'both',100,false,{[key]:true})
  const {init,annual,climate,extinct,causes,adult,births,parents,warnings,fled,water,personYears,elapsed}=r
  return {key,seed,init,annual,climate,extinct,causes,adult,births,parents,warnings,fled,water,personYears,elapsed}
}
export type Result=ReturnType<typeof control>|ReturnType<typeof checkpoint>
export function verifyControls(rows:Result[],full:LongTrial[]){
  check.equal(rows.length,tasks.length)
  rows.forEach((r,i)=>{
    check.deepEqual({seed:r.seed,key:r.key},tasks[i])
    const ref=full.find(a=>a.seed===r.seed&&a.mode==='both')!
    if(r.key==='checkpoint'){
      check.equal(r.cases.length,ref.deaths.length)
      for(const [j,d] of r.cases.entries()){
        const orig=ref.deaths[j]
        check.deepEqual([d.id,d.tick,d.cause],[orig.id,orig.tick,orig.cause])
        if(!d.outcomes)continue
        check.deepEqual(d.outcomes.map(a=>a.key),['baseline','emergencyDrink','noWaterPollution','muteWarnings'])
        check.equal(d.outcomes[0].died,d.tick)
        check.equal(d.outcomes[0].cause,d.cause)
        for(const o of d.outcomes){
          check.equal(o.alive,o.died===null||o.died>d.tick)
          check.equal(o.after,o.died===null)
          check.equal(o.hazardStart,d.outcomes[0].hazardStart)
        }
      }
    }else{
      check.equal(r.init,ref.init)
      check.deepEqual(r.climate,ref.climate.slice(0,r.climate.length))
      check.equal(r.annual.length,101)
      check.equal(r.extinct===null,r.annual[100]>0)
      check.equal(r.annual[100],30+r.births-Object.values(r.causes).reduce((a,b)=>a+b,0))
      if(r.key==='muteWarnings')check.equal(r.warnings,0)
    }
  })
}
if(import.meta.filename===process.argv[1]){
  const [dir='.long-runs',jobs='3',index]=process.argv.slice(2)
  mkdirSync(dir,{recursive:true})
  const path=(i:number)=>join(dir,'control-'+i+'.json')
  if(index!==undefined){
    const i=Number(index),{key,seed}=tasks[i]
    const result=key==='checkpoint'?checkpoint(JSON.parse(readFileSync('docs/M7_RESULTS.json','utf8')).rows.find((a:LongTrial)=>a.seed===seed&&a.mode==='both')):control(seed,key)
    writeFileSync(path(i),JSON.stringify(result))
    console.log(i,seed,key,result.key==='checkpoint'?result.cases.length:result.extinct===null?'100+':(result.extinct/YEAR).toFixed(2))
  }else{
    await parallel(Number(jobs),tasks.map((_,i)=>i),process.argv[1],dir)
    const rows=tasks.map((_,i)=>JSON.parse(readFileSync(path(i),'utf8')) as Result)
    verifyControls(rows,JSON.parse(readFileSync('docs/M7_RESULTS.json','utf8')).rows)
    writeFileSync('docs/M7_CONTROLS.json',JSON.stringify({node:process.version,rows})+'\n')
  }
}
