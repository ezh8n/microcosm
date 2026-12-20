import { fork } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { run, sample, YEAR } from './experiment.ts'
import { maxAnimals, maxLineage } from '../src/engine/animal-tools.ts'
import { wealth, gini, PANTRY_CAP } from '../src/engine/wealth.ts'
import { CAPACITY, distance } from '../src/engine/rules.ts'
import type { Animal, Traits } from '../src/engine/fauna.ts'
import type { Disaster } from '../src/engine/ecology.ts'
import { TICKS_PER_DAY, type World, type Resident } from '../src/engine/types.ts'

const round=(v:number)=>Math.round(v*100)/100
function means(group:Animal[]):Traits|null {
  if(!group.length) return null
  const mean=(trait:keyof Traits)=>group.reduce((s,a)=>s+a.traits[trait],0)/group.length
  return {friendly:mean('friendly'),aggression:mean('aggression'),caution:mean('caution'),curiosity:mean('curiosity')}
}
const show=(m:Traits|null)=>m && Object.fromEntries(Object.entries(m).map(([k,v])=>[k,round(v)]))

// Compare unrounded means. A single exceptionally friendly household is not
// enough to classify a population. Short studies may have no eligible cohort.
export function domestication(dogs:Animal[],founders:Traits) {
  const group=dogs.filter(a=>a.health>0 && a.generation>=3 && a.age>=2)
  const mean=means(group)
  const eligible=group.length>=4
  const pets=group.filter(a=>a.owner!==null).length
  const pass=eligible && !!mean && mean.friendly>=founders.friendly+10 &&
    mean.aggression<founders.aggression && mean.caution<founders.caution && pets>0
  return {n:group.length,pets,eligible,pass,mean:show(mean),generation:Math.max(0,...group.map(a=>a.generation))}
}

function population(all:Animal[]) {
  const live=all.filter(a=>a.health>0)
  return {alive:live.length,births:all.filter(a=>a.generation>1).length,deaths:all.length-live.length,
    generation:Math.max(0,...all.map(a=>a.generation)),traits:show(means(live))}
}
function home(w:World,p:Resident) {
  return p.home && (w.houses[p.home-1].integrity??100)>25 ? p.home : null
}
function settlement(w:World) {
  const homes=w.residents.filter(p=>p.health>0 && home(w,p)).map(p=>w.houses[p.home!-1])
  if(!homes.length) return {housed:0,homes:0,x:null,y:null}
  return {housed:homes.length,homes:new Set(homes).size,
    x:round(homes.reduce((s,h)=>s+h.x,0)/homes.length),y:round(homes.reduce((s,h)=>s+h.y,0)/homes.length)}
}
function observations() {
  const old=new Map<number,number>(), movers=new Set<number>()
  const displaced=new Map<number,{tick:number;house:number;done?:boolean}>()
  const housing={moves:0,distance:0,episodes:0,returned:0,relocated:0,died:0,unresolved:0}
  // Daily snapshots miss absences ending on the same day. Record one outcome
  // seven days after each observed displacement. Do not censor deaths.
  function update(w:World) {
    for(const p of w.residents) {
      const h=p.health?home(w,p):null
      if(h) {
        const last=old.get(p.id)
        if(last && h!==last) {
          housing.moves++
          housing.distance+=distance(w.houses[h-1],w.houses[last-1])
          movers.add(p.id)
        }
        old.set(p.id,h)
      }
      const loss=displaced.get(p.id)
      if(!loss && p.health && !h && p.safety.displaced) {
        housing.episodes++
        displaced.set(p.id,{tick:w.tick,house:p.safety.displaced})
      }
      if(loss && w.tick-loss.tick>=7*TICKS_PER_DAY && !loss.done) {
        if(!p.health) housing.died++
        else if(!h) housing.unresolved++
        else if(loss.house===h) housing.returned++
        else housing.relocated++
        loss.done=true
      }
      if(loss?.done && (h || !p.health)) displaced.delete(p.id)
    }
  }
  return {update,summary:()=>({...housing,movers:movers.size,pending:[...displaced.values()].filter(l=>!l.done).length})}
}

export function century(seed:string,years:number) {
  const started=performance.now(), homes=observations()
  const incidents:Disaster[]=[]
  const checks=new Set<string>()
  const extinct:{human:number|null;dog:number|null;bear:number|null}={human:null,dog:null,bear:null}
  let peakDogs=0,peakBears=0,peakAssets=0,staticDays=0,longestStatic=0,steps=0
  let streak=0,longest=0,candidateYears=0,passingYears=0,prior=started
  let first:{year:number;generation:number}|null=null
  let founders:Traits
  let end:World
  const annual:ReturnType<typeof capture>[]=[]
  function capture(w:World,alive:number) {
    const year=w.tick/YEAR
    const dogs=w.fauna.animals.filter(a=>a.species==='dog')
    const bears=w.fauna.animals.filter(a=>a.species==='bear')
    if(!year) founders=means(dogs)!
    const proxy=domestication(dogs,founders)
    if(proxy.eligible) candidateYears++
    if(proxy.pass) passingYears++
    streak=proxy.pass?streak+1:0
    longest=Math.max(longest,streak)
    if(streak>=3) first??={year,generation:proxy.generation}
    const live=w.residents.filter(p=>p.health)
    const assets=live.map(wealth)
    const {map,inventory}=sample(w)
    const now=performance.now()
    const rate=year?Math.round(YEAR*1000/(now-prior)):null
    prior=now
    return {year,alive,births:w.residents.length-w.founders,deaths:w.residents.length-alive,
      dogs:population(dogs),bears:population(bears),pets:dogs.filter(a=>a.health&&a.owner).length,
      bonds:w.fauna.counts.bonds,abandoned:w.fauna.counts.abandoned,adopted:w.fauna.counts.adopted,proxy,
      map,inventory,gini:round(gini(assets)),settlement:settlement(w),moves:w.relief.counts.migrate,
      disasters:w.env.next-1,repairs:w.relief.counts.repair,rate,heapMiB:round(process.memoryUsage().heapUsed/1048576)}
  }
  const history=run(seed,30,years*YEAR,{politics:false},(w,alive)=>{
    end=w
    homes.update(w)
    if(w.env.next-1!==incidents.length) {
      for(const d of w.env.incidents) if(d.id>incidents.length) incidents.push(d)
    }
    if(incidents.length!==w.env.next-1) throw Error(seed+' 재해 기록 누락')
    if(alive && steps===w.totals.steps && w.tick) staticDays++
    else staticDays=0
    longestStatic=Math.max(longestStatic,staticDays)
    steps=w.totals.steps
    if(!alive) extinct.human??=Math.max(...w.residents.map(p=>p.life.died!))
    for(const p of w.residents) if(p.health) peakAssets=Math.max(peakAssets,wealth(p))
    let dogs=0,bears=0
    for(const a of w.fauna.animals) {
      if((a.died===null)!==(a.health>0) || !(a.health>=0 && a.health<=100)) throw Error(seed+' 동물 건강 수지 오류')
      if(a.died===null) a.species==='dog'?dogs++:bears++
    }
    if(!dogs) extinct.dog??=Math.max(...w.fauna.animals.filter(a=>a.species==='dog').map(a=>a.died!))
    if(!bears) extinct.bear??=Math.max(...w.fauna.animals.filter(a=>a.species==='bear').map(a=>a.died!))
    peakDogs=Math.max(peakDogs,dogs)
    peakBears=Math.max(peakBears,bears)
    if(w.fauna.animals.length!==w.nature.dogs+w.nature.bears+w.fauna.counts.births ||
      w.fauna.animals.length-w.fauna.counts.deaths!==dogs+bears || dogs+bears>maxAnimals ||
      w.fauna.animals.length>maxLineage) throw Error(seed+' 동물 개체 수 오류')
    if(dogs+bears===maxAnimals || w.fauna.animals.length===maxLineage) checks.add('동물 수 제한 도달')
    if(w.tick%YEAR===0) {
      annual.push(capture(w,alive))
      if(w.tick && w.tick%(10*YEAR)===0) console.error(seed,w.tick/YEAR+'년',alive+'명',dogs+'마리 개',bears+'마리 곰')
    }
  })
  const w=end!
  const maxAssets=PANTRY_CAP+Object.values(CAPACITY).reduce((a,b)=>a+b,0)
  if(peakAssets>maxAssets) throw Error(seed+' 개인 재산 상한 초과')
  if(longestStatic>=3) checks.add('주민 이동 정지 3일 이상')
  const rates=annual.slice(1).map(r=>r.rate!)
  const average=(v:number[])=>round(v.reduce((s,r)=>s+r,0)/v.length)
  const early=average(rates.slice(0,10)),late=average(rates.slice(-10))
  if(years>=20 && late<early/2) checks.add('마지막 10년 처리량 절반 미만')
  const recovered=incidents.filter(d=>d.recovered!==null)
  return {seed,years,options:w.nature,annual,extinct,peakDogs,peakBears,peakAssets,maxAssets,longestStatic,
    population:history.populationHistory,counts:w.fauna.counts,relief:w.relief.counts,groupMoves:w.relief.groupMoves,
    housing:homes.summary(),environment:{incidents:incidents.length,recovered:recovered.length,
      meanRecoveryAfterEnd:recovered.length?average(recovered.map(d=>d.recovered!-d.ended!)):null,
      damaged:incidents.reduce((s,d)=>s+d.damaged,0),collapsed:incidents.reduce((s,d)=>s+d.collapsed,0)},
    resources:{initial:history.initial,final:history.last,totals:w.totals,lost:w.env.losses,pantryLost:w.env.pantryLost,
      eaten:w.fauna.eaten,dailyAudits:history.ticks/TICKS_PER_DAY},
    selection:{founders:show(founders!),candidateYears,passingYears,longest,first},
    alerts:[...history.warnings,...checks],timing:{...history.timing,elapsedMs:round(performance.now()-started),
      early,late,maxRssMiB:round(process.resourceUsage().maxRSS/1024)}}
}

// Separate OS processes isolate memory readings. Preserve the requested seed
// order in the report even if shorter runs finish first.
function launch(seed:string,years:number) {
  return new Promise<ReturnType<typeof century>>((resolve,reject)=>{
    const child=fork(import.meta.filename,['--child','--seeds',seed,'--years',String(years)])
    let report:ReturnType<typeof century>|undefined
    child.once('message',data=>{report=data as ReturnType<typeof century>})
    child.once('error',reject)
    child.once('exit',code=>code===0 && report?resolve(report):reject(Error(seed+' 실행 실패 · '+code)))
  })
}

if(import.meta.filename===process.argv[1]) {
  const {values}=parseArgs({options:{seeds:{type:'string',default:'해솔섬,바람골,여울'},years:{type:'string',default:'100'},
    out:{type:'string'},child:{type:'boolean'}}})
  const years=Number(values.years),seeds=values.seeds.split(',').map(s=>s.trim())
  if(!Number.isSafeInteger(years)||years<1 || seeds.some(s=>!s)) throw Error('연도 또는 시드 오류')
  if(values.child) process.send!(century(seeds[0],years))
  else {
    const reports=[]
    for(let i=0;i<seeds.length;i+=3) reports.push(...await Promise.all(seeds.slice(i,i+3).map(s=>launch(s,years))))
    const json=JSON.stringify({version:1,node:process.version,reports})+'\n'
    if(values.out) writeFileSync(values.out,json)
    else console.log(json)
  }
}
