import { strict as assert } from 'node:assert'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createWorld, step } from '../src/engine/index.ts'
import { wealth } from '../src/engine/wealth.ts'
import { probes } from '../src/engine/probes.ts'
import type { Resident, World } from '../src/engine/types.ts'
import { snapshot, exposure, observe, splitByRank } from './economy-measures.ts'
import { sample, YEAR } from './experiment.ts'
import { seeds, winterStart, winterEnd } from './economy.ts'
import m4 from '../docs/M4_RESULTS.json' with {type:'json'}

export const arms={
  A:{wildlife:false,disasters:false}, B:{wildlife:false},
  C:{dogs:0,disasters:false},D:{disasters:false,taming:false}, E:{disasters:false},
  F:{dogs:0},G:{},
  H:{wildlife:false,stockpile:false,barter:false},
  I:{wildlife:false,barter:false},J:{wildlife:false,stockpile:false},
} as const
type Arm=keyof typeof arms
const switches={W:{noDogWarnings:true},P:{noDogProtection:true},K:{freeDogFood:true}} as const
type Toggle=keyof typeof switches
const main=Object.keys(arms) as Arm[], forks=Object.keys(switches) as Toggle[]
const chars=(n:number)=>Math.round(n*1000)/1000
const living=(w:World)=>w.residents.filter(p=>p.health>0)
const owners=(w:World)=>new Set(w.fauna.animals.flatMap(a=>a.health && a.owner && w.residents[a.owner-1].health?[a.owner]:[]))
export function groups(w:World) {
  const keepers=owners(w),list=living(w)
  const founders=list.filter(p=>p.id<=w.founders && p.age>=18)
  const kids=list.filter(p=>p.age<12 && p.life.parents.length)
  const dog=(p:Resident)=>keepers.has(p.id)
  const family=(p:Resident)=>p.life.parents.some(id=>keepers.has(id))
  const cohort=(set:Resident[])=>({
    ids:set.map(p=>p.id),assets:set.reduce((s,p)=>s+wealth(p),0),
    housed:set.filter(p=>p.home!==null).length,health:set.reduce((s,p)=>s+p.health,0),
  })
  return {owner:cohort(founders.filter(dog)),other:cohort(founders.filter(p=>!dog(p))),
    childDog:cohort(kids.filter(family)),childOther:cohort(kids.filter(p=>!family(p)))}
}
type Groups=ReturnType<typeof groups>
function count(w:World,ids:number[]){
  return {n:ids.length,alive:ids.filter(i=>w.residents[i-1].health>0).length}
}
function outcome(w:World,g:Groups){
  const get=({ids,...start}:Groups['owner'])=>({...start,...count(w,ids)})
  return {owner:get(g.owner),other:get(g.other),childDog:get(g.childDog),childOther:get(g.childOther)}
}
function settlement(w:World){
  const ppl=living(w),homes=new Map<number,number>()
  let trust=0,edges=0
  for(const p of ppl){
    if(p.home!==null) homes.set(p.home,(homes.get(p.home)??0)+1)
    for(const b of p.mind.bonds)if(w.residents[b.other-1].health){trust+=b.trust;edges++}
  }
  const shared=[...homes.values()].filter(v=>v>=2)
  return {houses:w.houses.length,occupied:homes.size,shared:shared.length,
    sharing:shared.reduce((s,v)=>s+v,0),edges,trust}
}
function watch(){
  const seen=new Set<number>(),atRisk=new Map<number,{rich:number[],poor:number[]}>()
  const poor={n:0,alive:0},rich={n:0,alive:0}
  // Sample immediately before each onset. The measurement uses positions from
  // the previous tick, before any injury, evacuation or inventory loss.
  let before:{id:number,x:number,y:number,assets:number}[]=[]
  function prepare(w:World){
    if(w.nature.disasters && (w.tick+1)%24===0 && w.tick+193<=YEAR)
      before=w.residents.slice(0,w.founders).filter(p=>p.health>0).map(p=>({id:p.id,x:p.x,y:p.y,assets:wealth(p)}))
  }
  function update(w:World){
    if(w.tick%24!==0)return
    if(w.tick+192<=YEAR)for(const d of w.env.incidents)if(d.start===w.tick){
      const ranks=splitByRank(before.map(p=>p.assets))
      const entry=atRisk.get(w.tick+192)??{rich:[],poor:[]}
      before.forEach((p,i)=>{
        if(seen.has(p.id)||(d.x-p.x)**2+(d.y-p.y)**2>d.radius**2)return
        seen.add(p.id)
        if(ranks[i]) entry[ranks[i]<0?'poor':'rich'].push(p.id)
      })
      atRisk.set(w.tick+192,entry)
    }
    const e=atRisk.get(w.tick)
    if(e) for(const key of ['poor','rich'] as const){
      const g=count(w,e[key]),pool=key==='poor'?poor:rich
      pool.n+=g.n;pool.alive+=g.alive
    }
  }
  return {prepare,update,poor,rich}
}
function status(w:World){
  const {founders,alive,food,storedFood,housed,wealthGini}=snapshot(w)
  return {founders,alive,food,storedFood,housed,wealthGini,trades:w.economy.totals.trades}
}
function predict(w:World){
  const seasons=w.env.incidents.map(({kind,start,x,y,strength,duration})=>({kind,start,x,y,strength,duration}))
  return JSON.stringify(seasons)
}
function tally(w:World) {
  const deaths:Record<string,number>={thirst:0,hunger:0,age:0,bear:0,disaster:0,unknown:0}
  for(const p of w.residents) if(!p.health) deaths[p.life.cause??'unknown']++
  const animals=w.fauna.animals
  const dogs=animals.filter(a=>a.species==='dog'),bears=animals.filter(a=>a.species==='bear')
  const fauna=(list:typeof dogs)=>({born:list.filter(a=>a.parents.length).length,alive:list.filter(a=>a.health).length,
    maxGeneration:Math.max(0,...list.map(a=>a.generation))})
  return {deaths,totals:w.economy.totals,social:w.social.counters,relief:w.relief.counts,
    groupMoves:w.relief.groupMoves,injuries:w.relief.injuries,animals:w.fauna.counts,bears:fauna(bears),dogs:fauna(dogs),
    keepers:owners(w).size,settlement:settlement(w),consumed:w.totals.consumed,eaten:w.fauna.eaten,
    lost:w.env.losses,pantryLost:w.env.pantryLost}
}

// Non-intervened runs continue without reloading. Each toggle starts from
// the same serialized post-bond world. Random streams remain inside the world.
function run(seed:string,arm:Arm){
  const t=performance.now(),w=createWorld(seed,1000,{...arms[arm],politics:false})
  const initial=sample(w),winter=exposure(),annual=exposure(),risk=watch()
  const sky:string[]=[]
  let heap=0,rss=0,checkpoint:World|undefined
  let day30=0,pre=snapshot(w),end=snapshot(w),first=groups(w),middle=first
  let childDog:number[]=[],childOther:number[]=[]
  const post:{id:number;tick:number;before:ReturnType<typeof status>;after?:ReturnType<typeof status>;period:ReturnType<typeof exposure>}[]=[]
  const startData=createHash('sha256').update(w.terrain).update(w.amount).update(w.resource)
    .update(JSON.stringify([w.residents,w.houses,w.rng])).digest('hex')
  while(w.tick<YEAR){
    risk.prepare(w)
    const prev=w.residents.length
    step(w)
    risk.update(w)
    if(arm==='G' && w.fauna.counts.bonds && !checkpoint)checkpoint=structuredClone(w)
    if(w.residents.length>prev){
      const carers=owners(w)
      for(const p of w.residents.slice(prev)){
        const has=p.life.parents.some(id=>carers.has(id))
        ;(has?childDog:childOther).push(p.id)
      }
    }
    observe(w,annual)
    if(w.tick>=winterStart && w.tick<=winterEnd)observe(w,winter)
    if(w.tick===480)first=groups(w)
    if(w.tick===2880){middle=groups(w);day30=snapshot(w).founders}
    if(w.tick===winterStart-1)pre=snapshot(w)
    if(w.tick===winterEnd)end=snapshot(w)
    if(w.tick%4===0)for(const d of w.env.incidents)if(d.ended===w.tick && w.tick+192<=YEAR){
      post.push({id:d.id,tick:w.tick,before:status(w),period:exposure()})
    }
    for(const r of post)if(w.tick>r.tick && !r.after){
      observe(w,r.period)
      if(w.tick===r.tick+192) r.after=status(w)
    }
    if(w.tick%96===0){
      sample(w,initial)
      const mem=process.memoryUsage()
      heap=Math.max(heap,mem.heapUsed)
      rss=Math.max(rss,mem.rss)
      sky.push(w.weather+w.temperature)
    }
  }
  const day60=snapshot(w),stats=tally(w)
  const ms=performance.now()-t
  assert.equal(Object.values(stats.deaths).reduce((s,n)=>s+n,0)+day60.alive,w.residents.length)
  if(arm==='A'){
    const ref=m4.bySeed.find(v=>v.seed===seed)!.both
    assert.equal(day30,ref.day30)
    for(const [k,v] of Object.entries({day60,pre,end}) as ['day60'|'pre'|'end',typeof pre][]) assert.deepEqual(v,ref[k])
  }
  const paired=checkpoint?forks.map(toggle=>{
    const v=structuredClone(checkpoint!)
    probes.set(v,switches[toggle])
    while(v.tick<YEAR){
      step(v,Math.min(96,YEAR-v.tick))
      sample(v,initial)
    }
    assert.equal(predict(w),predict(v))
    return {toggle,day60:snapshot(v),...tally(v)}
  }):[]
  return {seed,arm,startData,sky,settings:w.nature,socialOptions:w.social.options,
    day30,pre,end,day60,winter,annual,...stats,
    byAssets:{poor:risk.poor,rich:risk.rich},day5:outcome(w,first),middle:outcome(w,middle),
    atBirth:{dog:count(w,childDog),other:count(w,childOther)},
    incidents:w.env.incidents,post,checkpoint:checkpoint?.tick??null,paired,
    perf:{ms:chars(ms),tps:chars(YEAR*1000/ms),heapMiB:chars(heap/2**20),rssMiB:chars(rss/2**20)}}
}
export type FieldRow=ReturnType<typeof run>

async function study(){
  const [dir='.field-runs',threads='4',one,tag]=process.argv.slice(2)
  const file=(i:number,k:Arm)=>join(dir,i+'-'+k+'.json')
  if(one!==undefined && tag!==undefined){
    const i=Number(one),k=tag as Arm
    const r=run(seeds[i],k)
    writeFileSync(file(i,k),JSON.stringify(r))
    console.log(i,k,r.day60.founders,r.perf.ms,r.checkpoint)
    return
  }
  const jobs=Number(threads)
  assert(Number.isInteger(jobs)&&jobs>=0&&jobs<=16)
  mkdirSync(dir,{recursive:true})
  const queue=seeds.flatMap((_,i)=>main.map(k=>({i,k})))
  const pending=queue.toSorted((a,b)=>Number(b.k==='G')-Number(a.k==='G'))
  async function worker(){
    while(pending.length){
      const {i,k}=pending.shift()!
      await new Promise<void>((resolve,reject)=>{
        const child=spawn(process.execPath,[process.argv[1],dir,'0',String(i),k],{stdio:'inherit',windowsHide:true})
        child.on('error',reject)
        child.on('close',code=>code===0?resolve():reject(Error(i+' '+k+' stopped with '+code)))
      })
    }
  }
  await Promise.all(Array.from({length:jobs},worker))
  const rows=queue.map(({i,k})=>{
    const r=JSON.parse(readFileSync(file(i,k),'utf8')) as FieldRow
    assert.equal(r.seed,seeds[i]);assert.equal(r.arm,k)
    return r
  })
  for(const seed of seeds){
    const bySeed=rows.filter(r=>r.seed===seed)
    assert.equal(new Set(bySeed.map(r=>r.startData)).size,1)
    assert.equal(new Set(bySeed.map(r=>JSON.stringify(r.sky))).size,1)
    const weather=bySeed.filter(r=>r.settings.disasters).map(r=>JSON.stringify(
      r.incidents.map(({kind,x,y,start,duration,strength})=>[kind,x,y,start,duration,strength])))
    assert.equal(new Set(weather).size,1)
  }
  writeFileSync('docs/M4_5_RESULTS.json',JSON.stringify({population:1000,year:YEAR,seeds,rows})+'\n')
}
if(process.argv[1] && fileURLToPath(import.meta.url)===process.argv[1])await study()
