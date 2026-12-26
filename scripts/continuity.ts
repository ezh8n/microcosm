import { strict as check } from 'node:assert'
import { createHash } from 'node:crypto'
import { mkdirSync,readFileSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createWorld,step } from '../src/engine/index.ts'
import { TICKS_PER_DAY as DAY } from '../src/engine/types.ts'
import { createContinuity,validContinuity } from '../src/engine/continuity.ts'
import { decode } from '../src/storage.ts'
import { sample,YEAR } from './experiment.ts'
import { parallel,type LongTrial } from './long.ts'

export const seeds=['해솔섬','바람골','여울','가온섬','물안개','푸른곶']
const interventions={noCare:{care:false},noHousehold:{household:false},noEmergency:{emergency:false},
  noWaterworks:{waterworks:false},noSignals:{signals:false}}
type Mode='base'|'full'|keyof typeof interventions
export const design:{seed:string;mode:Mode;years:number}[]=[
  ...seeds.flatMap(seed=>(['full','base'] as const).map(mode=>({seed,mode,years:seed==='가온섬'?1000:300}))),
  ...seeds.slice(0,3).flatMap(seed=>(Object.keys(interventions) as (keyof typeof interventions)[]).map(mode=>({seed,mode,years:100}))),
]

export function simulate({seed,mode,years}:typeof design[number]){
  const start=performance.now()
  const throughEmpty=years===1000
  const w=createWorld(seed,30,mode==='base'?{}:{continuity:mode==='full'?{}:interventions[mode]})
  const initial=sample(w)
  const init=createHash('sha256').update(JSON.stringify([w.terrain,w.resource,w.amount,w.residents,w.fauna,w.houses,w.rng,w.social.climate,w.env.rng])).digest('hex')
  const digest=createHash('sha256')
  const annual=[30],climate:string[]=[]
  let extinctTick:number|null=null,disasters=0,peak=30,highest=0,idle=0,longestIdle=0,previous=0,founders1=0
  for(let y=1;y<=years;y++){
    // With no immigration, zero is absorbing. Except in the 1,000-year pair, finish the extinction year
    // before stopping, so even the last climate hash can be compared.
    if(extinctTick!==null&&!throughEmpty){annual.push(0);continue}
    for(let j=0;j<YEAR/DAY;j++){
      step(w,DAY)
      if(extinctTick===null){
        const n=w.residents.reduce((n,p)=>n+Number(!!p.health),0)
        if(!n)extinctTick=Math.max(...w.residents.map(p=>p.life.died!))
        peak=Math.max(peak,n)
        idle=n&&previous===w.totals.steps?idle+1:0
        longestIdle=Math.max(longestIdle,idle);previous=w.totals.steps
      }
      digest.update(JSON.stringify([w.weather,w.temperature]))
      if(w.env.next-1>disasters)for(const d of w.env.incidents)if(d.id>disasters){
        check.equal(d.id,disasters+1)
        digest.update(JSON.stringify([d.id,d.start,d.kind,d.x,d.y,d.strength,d.duration]))
        disasters=d.id
      }
    }
    const s=sample(w,initial)
    check(validContinuity(w),seed+' '+mode+' '+y)
    if(throughEmpty && (y===1||y%100===0))decode({version:9,world:w,savedAt:0,selected:1,favorites:[]})
    highest=Math.max(highest,s.richest)
    annual.push(s.alive)
    if(y===1)founders1=w.residents.slice(0,30).filter(p=>p.health).length
    climate.push(digest.copy().digest('hex'))
    if(y%25===0)console.log(seed,mode,y,s.alive,w.residents.length)
  }
  const born=w.residents.slice(30)
  const {counts,works}=w.continuity??createContinuity()
  const {groundwater,rain,drawn,filtered,lost}=works
  const deaths=w.residents.filter(p=>!p.health)
  const causes={thirst:0,age:0,bear:0,hunger:0,disaster:0}
  for(const p of deaths)causes[p.life.cause as keyof typeof causes]++
  const personYears=w.residents.reduce((v,p)=>v+(p.life.died??w.tick)-(p.life.born??0),0)/YEAR
  const elapsed=Math.max(1,Math.round(performance.now()-start))
  return {seed,mode,years,init,climate,annual,extinctTick,extinct:extinctTick===null?null:extinctTick/YEAR,
    peak,highest,longestIdle,personYears,births:born.length,adult:born.filter(p=>p.age>=18).length,
    parents:born.filter(p=>p.life.children.length).length,childDeaths:born.filter(p=>!p.health&&p.age<18).length,
    infantDeaths:born.filter(p=>!p.health&&p.age<2).length,generation:Math.max(...w.residents.map(p=>p.life.generation))-1,
    founders1,disasters,thirst:causes.thirst,deaths:deaths.length,causes,counts,works:{groundwater,rain,drawn,filtered,lost},
    ticks:w.tick,elapsed,tps:Math.round(w.tick*1000/elapsed),rss:Math.round(process.memoryUsage.rss()/1048576)}
}
export type ContinuityTrial=ReturnType<typeof simulate>
export function verify(rows:ContinuityTrial[]){
  const m7:LongTrial[]=JSON.parse(readFileSync('docs/M7_RESULTS.json','utf8')).rows
  check.equal(rows.length,design.length)
  for(const [i,r] of rows.entries()){
    const {seed,mode,years}=r
    check.deepEqual({seed,mode,years},design[i])
    const ref=rows.filter(b=>b.seed===seed).sort((a,b)=>b.ticks-a.ticks)[0]
    check.equal(ref.init,r.init)
    check.deepEqual(r.climate,ref.climate.slice(0,r.ticks/YEAR))
    check.equal(r.annual.length,years+1)
    check.equal(r.annual[0],30)
    check.equal(r.climate.length,r.ticks/YEAR)
    check.equal(r.extinct,r.extinctTick===null?null:r.extinctTick/YEAR)
    check(r.annual.every((n,y)=>Number.isInteger(n)&&n>=0&&n<=1000&&
      (n===0)===(r.extinctTick!==null&&y*YEAR>=r.extinctTick)))
    const c=r.counts,b=r.works
    check(b.drawn+b.lost<=b.groundwater+b.rain&&b.filtered<=b.rain)
    check(c.recognize<=c.signal)
    if(mode==='base')check(Object.values(c).every(n=>n===0))
    if(mode==='noCare')check.equal(c.care,0)
    if(mode==='noHousehold')check.equal(c.cohabit,0)
    if(mode==='noEmergency')check.equal(c.emergency,0)
    if(mode==='noWaterworks')check.equal(c.well+b.drawn+b.rain+b.groundwater,0)
    if(mode==='noSignals')check.equal(c.signal,0)
    check.equal(r.annual.at(-1),30+r.births-r.deaths)
    check.equal(r.deaths,Object.values(r.causes).reduce((a,b)=>a+b,0))
    check.equal(r.thirst,r.causes.thirst)
    check.equal(r.extinctTick===null,r.annual.at(-1)!>0)
    check.equal(r.ticks,(years===1000||r.extinct===null?years:Math.ceil(r.extinct))*YEAR)
    check(r.adult+r.childDeaths<=r.births&&r.infantDeaths<=r.childDeaths&&r.parents<=r.adult)
    if(mode==='base'){
      const old=m7.find(a=>a.seed===seed&&a.mode==='both')
      if(old){
        check.equal(old.init,r.init)
        check.deepEqual(r.annual,old.annual)
        check.equal(r.extinctTick,old.extinct)
        check.deepEqual(r.causes,old.causes)
        check.deepEqual(r.climate,old.climate.slice(0,r.ticks/YEAR))
      }
    }
  }
}
if(import.meta.filename===process.argv[1]){
  const [dir='.continuity-runs',jobs='4',index]=process.argv.slice(2)
  mkdirSync(dir,{recursive:true})
  const path=(i:number)=>join(dir,'trial-'+i+'.json')
  if(index!==undefined){
    const i=Number(index),r=simulate(design[i])
    writeFileSync(path(i),JSON.stringify(r))
    console.log(i,r.seed,r.mode,r.extinct?.toFixed(3)??'alive',r.births,r.adult,r.tps)
  }else{
    await parallel(Number(jobs),design.map((_,i)=>i),process.argv[1],dir)
    const rows=design.map((_,i)=>JSON.parse(readFileSync(path(i),'utf8')) as ContinuityTrial)
    verify(rows)
    writeFileSync('docs/M75_RESULTS.json',JSON.stringify({node:process.version,rows})+'\n')
  }
}
