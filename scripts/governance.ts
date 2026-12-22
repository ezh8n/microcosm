import { strict as check } from 'node:assert'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createWorld,step } from '../src/engine/index.ts'
import { gini,wealth } from '../src/engine/wealth.ts'
import { PUBLIC_CAP, type CivicOptions } from '../src/engine/civic.ts'
import type { World } from '../src/engine/types.ts'
import { sample,YEAR } from './experiment.ts'
import { seeds, winterEnd, winterStart } from './economy.ts'

export const variants=['old','000','100','010','001','110','101','011','111'] as const
export type Variant=typeof variants[number]
export const treatment=(v:Variant):CivicOptions=>({politics:v!=='old',leaders:v[0]==='1',reserves:v[1]==='1',collective:v[2]==='1'})
const hash=(obj:unknown)=>createHash('sha256').update(JSON.stringify(obj)).digest('hex')
const sum=(a:number[])=>a.reduce((s,v)=>s+v,0)
const live=(w:World)=>w.residents.filter(p=>p.health)
function census(w:World) {
  const c=w.civic, people=live(w),active=c.groups.filter(g=>g.ended===null)
  const members=active.flatMap(g=>g.members)
  check.equal(new Set(members).size,members.length)
  check.equal(members.length,people.filter(p=>p.group).length)
  for(const g of active){
    check(g.members.every(id=>w.residents[id-1].group===g.id && w.residents[id-1].health))
    check(!g.leader || g.members.includes(g.leader))
    check(Object.values(g.store).every(n=>Number.isSafeInteger(n)&&n>=0&&n<=PUBLIC_CAP))
  }
  const stores=active.map(g=>g.store.food+g.store.water)
  const assets=people.map(wealth)
  return {year:w.tick/YEAR,alive:people.length,founders:people.filter(p=>p.id<=w.founders).length,
    births:w.residents.length-w.founders,housed:people.filter(p=>p.home).length,
    groups:active.length,members:members.length,led:active.filter(g=>g.leader).length,rules:active.filter(g=>g.rule!=='none').length,
    stores:sum(stores),totalPrivate:sum(assets),privateGini:gini(assets),storeGini:gini(stores),
    transfers:c.withdrawn.food+c.withdrawn.water,successions:c.counts.succeed,help:c.counts.supply}
}
function trial(seed:string,v:Variant,crowded:boolean){
  const start=performance.now(),w=createWorld(seed,crowded?1000:30,{...treatment(v),language:false})
  const initial=sample(w),boundary=crowded?YEAR:100*YEAR
  const annual=[census(w)],climate=createHash('sha256')
  const initialHash=hash([w.terrain,w.resource,w.amount,w.residents,w.fauna,w.houses,w.rng,w.social.climate,w.env.rng])
  const first={found:0,elect:0,vote:0,supply:0,rally:0,withdraw:0}
  let house:number[]=[],outdoor:number[]=[],winterHouse=0,winterOutdoor=0
  let firstHalf=0,early=0,late=0,rss=0,peak=0,disasters=0,days=0
  const actors=new Set<number>()
  while(w.tick<boundary){
    const next=Math.min((Math.floor(w.tick/96)+1)*96,boundary)
    const tick=next<=YEAR && w.tick<winterStart-1 && next>winterStart-1 ? winterStart-1:
      next<=YEAR && w.tick<winterEnd && next>winterEnd ? winterEnd:next
    step(w,tick-w.tick)
    if(tick===2880)firstHalf=live(w).filter(p=>p.id<=w.founders).length
    if(tick===winterStart-1)for(const p of live(w))if(p.id<=w.founders)(p.home?house:outdoor).push(p.id)
    if(tick===winterEnd){
      const survivors=(ids:number[])=>ids.filter(i=>w.residents[i-1].health).length
      winterHouse=survivors(house);winterOutdoor=survivors(outdoor)
    }
    if(tick%96)continue
    days++
    const s=sample(w,initial)
    climate.update(JSON.stringify([w.weather,w.temperature]))
    if(w.env.next>disasters+1)for(const d of w.env.incidents)if(d.id>disasters){
      climate.update(JSON.stringify([d.id,d.start,d.kind,d.x,d.y,d.strength,d.duration]))
      disasters=d.id
    }
    for(const k of ['found','elect','vote','supply','rally'] as const)
      if(!first[k]&&w.civic.counts[k])first[k]=days
    if(!first.withdraw && (w.civic.withdrawn.food||w.civic.withdrawn.water))first.withdraw=days
    for(const g of w.civic.groups)if(g.leader)actors.add(g.leader)
    peak=Math.max(peak,s.alive)
    if(w.tick%YEAR===0)annual.push(census(w))
    if(w.tick<=10*YEAR)early+=s.alive
    if(w.tick>90*YEAR)late+=s.alive
    if(days%15===0)rss=Math.max(rss,process.memoryUsage.rss())
  }
  const people=live(w)
  const deaths={thirst:0,hunger:0,bear:0,age:0,disaster:0,unknown:0}
  for(const p of w.residents)if(!p.health)deaths[p.life.cause??'unknown']++
  check.equal(sum(Object.values(deaths))+people.length,w.residents.length)
  const last=people.length?null:Math.max(...w.residents.map(p=>p.life.died!))
  const c=w.civic,abandoned=c.groups.filter(g=>g.ended!==null)
  const hidden={food:sum(abandoned.map(g=>g.store.food)),water:sum(abandoned.map(g=>g.store.water))}
  const ticks=sum(w.residents.map(p=>(p.life.died??boundary)-(p.life.born??0)))
  const ms=performance.now()-start
  return {seed,v,initialHash,weatherHash:climate.digest('hex'),years:boundary/YEAR,n:w.founders,annual,days,
    options:w.civic.options,peak,disasters,early,late,deaths,births:w.residents.length-w.founders,
    extinction:last===null?null:last/YEAR,personYears:ticks/YEAR,firstHalf,
    winter:{pre:house.length+outdoor.length,end:winterHouse+winterOutdoor,housed:house.length,winterHouse,winterOutdoor},
    first,powerHolders:actors.size,counts:c.counts,withdrawn:c.withdrawn,deposited:c.deposited,lost:c.lost,hidden,
    supplied:c.supplied,directions:c.directions,alerts:c.alerts,delivered:c.escorts,moves:w.relief.groupMoves,relief:w.relief.counts,
    ms:Math.round(ms),tps:Math.round(1000*boundary/ms),rss:Math.round(rss/1048576)}
}
export type Trial=ReturnType<typeof trial>
export const design=()=>[
  ...variants.flatMap(v=>seeds.slice(0,3).map(seed=>({seed,v,crowded:false}))),
  ...(['101','111'] as const).flatMap(v=>seeds.map(seed=>({seed,v,crowded:true}))),
]
async function main(){
  const [dir='.civic-runs',jobs='3',one]=process.argv.slice(2)
  const all=design()
  const path=(i:number)=>join(dir,'arm-'+i+'.json')
  if(one!==undefined){
    const i=Number(one),{seed,v,crowded}=all[i]
    const r=trial(seed,v,crowded)
    writeFileSync(path(i),JSON.stringify(r))
    console.log(i,seed,v,r.extinction,r.annual.at(-1)!.alive,r.tps)
    return
  }
  mkdirSync(dir,{recursive:true})
  const queue=all.map((_,i)=>i),concurrency=Number(jobs)
  check(Number.isInteger(concurrency)&&concurrency>=0&&concurrency<=12)
  async function runner(){
    while(queue.length){
      const i=queue.shift()!
      await new Promise<void>((resolve,reject)=>{
        const sub=spawn(process.execPath,[process.argv[1],dir,'0',String(i)],{windowsHide:true,stdio:'inherit'})
        sub.on('error',reject)
        sub.on('exit',code=>code===0?resolve():reject(Error('실험 중단 '+String(i))))
      })
    }
  }
  await Promise.all(Array.from({length:concurrency},runner))
  const archive=JSON.parse(readFileSync('docs/CENTURY.json','utf8')).reports
  const rows=all.map(({seed,v,crowded},i)=>{
    const r=JSON.parse(readFileSync(path(i),'utf8')) as Trial
    check.equal(r.seed,seed);check.equal(r.v,v);check.equal(r.n,crowded?1000:30)
    if(v==='old'){
      const ref=archive.find((s:{seed:string})=>s.seed===seed)
      check.equal(r.extinction,ref.extinct.human/YEAR)
      check.equal(r.deaths.thirst,ref.population.thirst)
      for(const a of r.annual)check.equal(a.alive,ref.annual[a.year].alive)
    }
    return r
  })
  for(const n of [30,1000])for(const seed of seeds){
    const set=rows.filter(r=>r.n===n&&r.seed===seed)
    check(new Set(set.map(r=>r.initialHash)).size<=1)
    check(new Set(set.map(r=>r.weatherHash)).size<=1)
  }
  writeFileSync('docs/M5_RESULTS.json',JSON.stringify({node:process.version,rows})+'\n')
}
if(import.meta.filename===process.argv[1])await main()
