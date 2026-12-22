import { strict as check } from 'node:assert'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync,readFileSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createWorld,step } from '../src/engine/index.ts'
import { TICKS_PER_DAY as DAY } from '../src/engine/types.ts'
import { sample,YEAR } from './experiment.ts'
import { audit } from './long-audit.ts'
import type { LanguageTrial } from './language.ts'
import type { Trial } from './governance.ts'

export const seeds=['해솔섬','바람골','여울','달빛섬','솔바람']
export const modes=['off','words','skills','both'] as const
export type Mode=typeof modes[number]
export const design=seeds.flatMap(seed=>modes.map(mode=>({seed,mode})))
export const switches={off:{language:false},words:{imitation:false},skills:{},both:{}}
export function run(seed:string,mode:Mode,years=300,continueEmpty=mode==='both'&&seeds.slice(0,3).includes(seed),
    interventions:{clearTips?:boolean;clearWarnings?:boolean;muteWarnings?:boolean;emergencyDrink?:boolean;noWaterPollution?:boolean}={}){
  const start=performance.now()
  const w=createWorld(seed,30,switches[mode])
  const initial=sample(w)
  const init=createHash('sha256').update(JSON.stringify([w.terrain,w.resource,w.amount,w.residents,w.fauna,w.houses,w.rng,w.social.climate,w.env.rng])).digest('hex')
  const digest=createHash('sha256')
  const auditLog=audit(w,years*YEAR,{...interventions,muteWords:mode==='skills'})
  const annual=[30],young=[0],founders=[30],climate:string[]=[]
  let extinct:number|null=null,disasters=0,peak=30,highest=0,longestIdle=0,idle=0,previous=0
  for(let y=1;y<=years;y++){
    if(extinct!==null&&!continueEmpty){annual.push(0);young.push(0);founders.push(0);continue}
    for(let j=0;j<YEAR/DAY;j++){
      if(extinct!==null)step(w,DAY)
      else{
        for(let i=0;i<DAY/8;i++){
          step(w,8)
          if(w.residents.length===auditLog.deaths.length&&extinct===null)extinct=auditLog.deaths.at(-1)!.tick
          if(extinct===null)auditLog.snapshot()
        }
        const n=w.residents.length-auditLog.deaths.length
        peak=Math.max(peak,n)
        const total=w.totals.steps
        idle=n&&previous===total?idle+1:0
        longestIdle=Math.max(longestIdle,idle);previous=total
      }
      digest.update(JSON.stringify([w.weather,w.temperature]))
      if(w.env.next-1>disasters)for(const d of w.env.incidents)if(d.id>disasters){
        check.equal(d.id,disasters+1)
        digest.update(JSON.stringify([d.id,d.start,d.kind,d.x,d.y,d.strength,d.duration]))
        disasters=d.id
      }
    }
    const s=sample(w,initial)
    highest=Math.max(highest,s.richest)
    check.equal(s.alive,w.residents.length-auditLog.deaths.length)
    annual.push(s.alive)
    young.push(w.residents.filter(p=>p.health&&p.age<18).length)
    founders.push(w.residents.slice(0,30).filter(p=>p.health).length)
    climate.push(digest.copy().digest('hex'))
  }
  const alive=w.residents.filter(p=>p.health).length
  const born=w.residents.slice(30)
  const causes={thirst:0,age:0,bear:0,hunger:0,disaster:0}
  let duration=0
  const cohorts:{generation:number;total:number;adult:number;parents:number;thirst:number;early:number}[]=[]
  for(const p of w.residents){
    const g=p.life.generation
    const row=cohorts[g-1]??={generation:g,total:0,adult:0,parents:0,thirst:0,early:0}
    row.total++
    if(p.age>=18)row.adult++
    if(p.life.children.length)row.parents++
    if(!p.health&&p.age<18)row.early++
    if(p.life.cause==='thirst')row.thirst++
    if(!p.health)causes[p.life.cause as keyof typeof causes]++
    duration+=(p.life.died??w.tick)-(p.life.born??0)
  }
  check.equal(30+born.length-auditLog.deaths.length,alive)
  const elapsed=Math.max(1,Math.round(performance.now()-start))
  const c=w.culture
  return {seed,mode,years,init,climate,annual,founders,young,extinct,peak,highest,longestIdle,cohorts,causes,
    personYears:duration/YEAR,births:born.length,firstBirth:born[0]?.life.born??null,lastBirth:born.at(-1)?.life.born??null,
    adult:born.filter(p=>p.age>=18).length,parents:born.filter(p=>p.life.children.length).length,
    childDeaths:born.filter(p=>!p.health&&p.age<18).length,generation:cohorts.length,founders1:founders[1],disasters,
    words:c.words.length,heard:c.heard,understood:c.understood,learned:c.counts.discover+c.counts.imitate,
    ...auditLog.finish(),relief:w.relief.counts,ticks:w.tick,elapsed,tps:Math.round(w.tick*1000/elapsed),
    rss:Math.round(process.memoryUsage.rss()/1048576),archive:w.chronicle?.past.length??0}
}
export type LongTrial=ReturnType<typeof run>

export function verify(rows:LongTrial[]){
  const m5:Trial[]=JSON.parse(readFileSync('docs/M5_RESULTS.json','utf8')).rows
  const m6:LanguageTrial[]=JSON.parse(readFileSync('docs/M6_CENTURY.json','utf8')).rows
  const short:LanguageTrial[]=JSON.parse(readFileSync('docs/M6_RESULTS.json','utf8')).rows
  check.equal(rows.length,design.length)
  for(const [i,r] of rows.entries()){
    check.deepEqual({seed:r.seed,mode:r.mode},design[i])
    const ref=rows.filter(b=>b.seed===r.seed).sort((a,b)=>b.ticks-a.ticks)[0]
    check.equal(ref.init,r.init)
    check.deepEqual(r.climate,ref.climate.slice(0,r.ticks/YEAR))
    check.equal(r.annual.length,301)
    check.equal(r.years,300)
    if(r.mode==='off'||r.mode==='skills')check.equal(r.words+r.heard,0)
    if(r.mode==='off'||r.mode==='words')check.equal(r.learned,0)
    check.equal(r.deaths.length,r.births+30-r.annual[300])
    check.equal(r.deaths.length,Object.values(r.causes).reduce((a,b)=>a+b,0))
    check.equal(r.deaths.filter(d=>d.cause==='thirst').length,r.causes.thirst)
    check.equal(r.adult+r.childDeaths+r.young[300],r.births)
    check.equal(r.extinct===null,r.annual[300]>0)
    if(r.extinct!==null){
      check.equal(r.extinct,r.deaths.at(-1)!.tick)
      check(r.annual.slice(Math.ceil(r.extinct/YEAR)).every(n=>!n))
    }
    check(r.fled<=r.warnings&&r.water.noPath<=r.water.paths)
    check(r.archive===r.ticks/YEAR)
    const past=m5.find(a=>a.seed===r.seed&&a.v==='111'&&a.n===30)
    if(past){
      check.equal(r.init,past.initialHash)
      if(r.mode==='off')check.deepEqual(r.annual.slice(0,101),past.annual.map(h=>h.alive))
      if(r.mode==='both'){
        const prev=m6.find(a=>a.seed===r.seed)!
        check.deepEqual(r.annual.slice(0,101),prev.history.map(h=>h.alive))
        check.deepEqual(r.founders.slice(0,101),prev.history.map(h=>h.founders))
        check.equal(r.climate[99],prev.climate)
        check.equal(r.heard,prev.heard)
      }
      if(r.mode==='words'){
        const prev=short.find(a=>a.n===30&&a.policy==='untrained'&&a.seed===r.seed)!
        check.deepEqual(r.annual.slice(0,11),prev.history.map(h=>h.alive))
      }
    }
  }
}

export async function parallel(jobs:number,indices:number[],file:string,dir:string){
  check(Number.isInteger(jobs)&&jobs>=0&&jobs<=10)
  const worker=async()=>{
    while(indices.length){
      const i=indices.shift()!
      await new Promise<void>((ok,bad)=>{
        const p=spawn(process.execPath,[file,dir,'0',String(i)],{stdio:'inherit',windowsHide:true})
        p.on('exit',code=>code===0?ok():bad(Error('실험 중단 '+i)))
        p.on('error',bad)
      })
    }
  }
  await Promise.all(Array.from({length:jobs},worker))
}
if(import.meta.filename===process.argv[1]){
  const [dir='.long-runs',jobs='3',index]=process.argv.slice(2)
  mkdirSync(dir,{recursive:true})
  const path=(i:number)=>join(dir,'long-'+i+'.json')
  if(index!==undefined){
    const i=Number(index),{seed,mode}=design[i]
    const r=run(seed,mode)
    writeFileSync(path(i),JSON.stringify(r))
    console.log(i,r.seed,r.mode,r.extinct===null?'300+':(r.extinct/YEAR).toFixed(3),r.births,r.adult,r.tps)
  }else{
    await parallel(Number(jobs),design.map((_,i)=>i),process.argv[1],dir)
    const rows=design.map((_,i)=>JSON.parse(readFileSync(path(i),'utf8')) as LongTrial)
    verify(rows)
    writeFileSync('docs/M7_RESULTS.json',JSON.stringify({node:process.version,rows})+'\n')
  }
}
