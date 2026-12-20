import { strict as assert } from 'node:assert'
import { writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { createWorld, step } from '../src/engine/index.ts'
import { probes } from '../src/engine/probes.ts'
import { M3_OPTIONS } from '../src/engine/wealth.ts'
import { TICKS_PER_DAY, DAYS_PER_SEASON, type World, type Options } from '../src/engine/types.ts'
import { sample, YEAR } from './experiment.ts'
import { delta, entrants, exposure, flows, follow, founderAssets, observe, samePeople, snapshot } from './economy-measures.ts'
import m3 from '../docs/M3_CROWDED.json' with { type:'json' }

// All arms retain the existing help, directions and generation rules.
export const population=1000
export const seeds=m3.map(r=>r.seed)
export const winterStart=3*DAYS_PER_SEASON*TICKS_PER_DAY-32
export const winterEnd=YEAR-33
export const policies={
  none:{stockpile:false,barter:false,inheritance:true,skills:true},
  stockpile:{stockpile:true,barter:false,inheritance:true,skills:true},
  barter:{stockpile:false,barter:true,inheritance:true,skills:true},
  both:{stockpile:true,barter:true,inheritance:true,skills:true},
  noInheritance:{stockpile:true,barter:true,inheritance:false,skills:true},
  m3:M3_OPTIONS,
} as const
export const main=['none','stockpile','barter','both'] as const
type State=ReturnType<typeof sample>

function monitor(w:World,initial:State,climate:Map<number,string>) {
  const sky=w.weather+' / '+w.temperature
  if (!climate.has(w.tick)) climate.set(w.tick,sky)
  assert.equal(climate.get(w.tick),sky,`${w.seed}·${w.tick} 기상 조건 불일치`)
  const current=sample(w,initial)
  const deaths=w.residents.filter(p=>p.life.died!==null).length
  assert.equal(w.residents.length-deaths,current.alive)
}

// Additive transfer counts, including trades that leave no visible ledger entry
// by the end of the year. This probe consumes no random numbers.
function track(w:World,initial=0,lockPantry=false) {
  let foodTrades=initial
  probes.set(w,{lockPantry,onTrade:(give,want)=>{
    if (give==='food' || want==='food') foodTrades++
  }})
  return ()=>foodTrades
}

function advanceToWinter(w:World,initial:State,climate:Map<number,string>) {
  const foodTrades=track(w)
  let day30=0
  while (w.tick<winterStart-1) {
    step(w,Math.min(TICKS_PER_DAY,winterStart-1-w.tick))
    monitor(w,initial,climate)
    if (w.tick===30*TICKS_PER_DAY) day30=snapshot(w).founders
  }
  return {day30,foodTrades:foodTrades()}
}

function winter(w:World,initial:State,climate:Map<number,string>,prior:{day30:number;foodTrades:number},lock=false) {
  assert.equal(w.tick,winterStart-1)
  const foodTrades=track(w,prior.foodTrades,lock)
  const before=flows(w,foodTrades())
  const pre=snapshot(w)
  const groups=entrants(w)
  const startAssets=founderAssets(w)
  const time=exposure()
  while (w.tick<winterEnd) {
    step(w)
    observe(w,time)
    if (w.tick%TICKS_PER_DAY===0) monitor(w,initial,climate)
  }
  monitor(w,initial,climate)
  const season=delta(flows(w,foodTrades()),before)
  const end=snapshot(w)
  const cohort=follow(w,groups)
  assert.equal(cohort.housed.n+cohort.unhoused.n,pre.founders)
  assert.equal(cohort.housed.survived+cohort.unhoused.survived,end.founders)
  assert.ok(time.criticalTicks<=time.hungryTicks && time.hungryTicks<=time.personTicks)
  assert.ok(time.starvedTicks<=time.emptyTicks && time.emptyTicks<=time.personTicks)
  const deaths=w.residents.filter(p=>p.life.died!==null && p.life.died>=winterStart)
  const hungerDeaths=deaths.filter(p=>p.life.cause==='hunger').length
  const thirstDeaths=deaths.filter(p=>p.life.cause==='thirst').length
  assert.equal(deaths.length,pre.alive+(end.births-pre.births)-end.alive)
  step(w,YEAR-w.tick)
  monitor(w,initial,climate)
  const day60=snapshot(w)
  const annual=flows(w,foodTrades())
  if (!w.social.options.stockpile) assert.equal(annual.deposited+annual.withdrawn,0)
  if (!w.social.options.inheritance) assert.equal(annual.inherited,0)
  if (lock) assert.equal(annual.withdrawn,before.withdrawn)
  if (!w.social.options.barter) assert.equal(annual.trades,before.trades)
  return {
    pre, end, day60, day30:prior.day30, annual,
    winter:{...time,...season,...cohort,hungerDeaths,thirstDeaths},
    preAssets:startAssets,finalAssets:founderAssets(w),
  }
}

type Trial=ReturnType<typeof winter>

function finish(t:Trial,controls:number[][]) {
  const {preAssets,finalAssets,...stats}=t
  return {
    ...stats,
    survivors:samePeople(preAssets,finalAssets,[]),
    common:samePeople(preAssets,finalAssets,controls),
  }
}

export function study(seed:string,n=population,climate=new Map<number,string>()) {
  const initial=createWorld(seed,n,{...policies.none,disasters:false,wildlife:false,politics:false})
  const first=sample(initial)
  function start(settings:Pick<Options,'stockpile'|'barter'|'skills'|'inheritance'>) {
    const w=createWorld(seed,n,{...settings,disasters:false,wildlife:false,politics:false})
    const applied=w.social.options
    assert.deepEqual(applied,{...settings,generations:true,information:true,aid:true,legacy:false})
    w.social.options=initial.social.options
    assert.deepEqual(w,initial)
    w.social.options=applied
    return w
  }
  function run(name:keyof typeof policies) {
    const w=start(policies[name])
    const prior=advanceToWinter(w,first,climate)
    return winter(w,first,climate,prior)
  }
  function fork() {
    const bothWorld=start(policies.both)
    const prior=advanceToWinter(bothWorld,first,climate)
    const frozen=structuredClone(bothWorld)
    const stop=structuredClone(bothWorld)
    stop.social.options.barter=false
    const both=winter(bothWorld,first,climate,prior)
    const locked=winter(frozen,first,climate,prior,true)
    const noWinterBarter=winter(stop,first,climate,prior)
    assert.deepEqual(locked.pre,both.pre)
    assert.deepEqual(noWinterBarter.pre,both.pre)
    return {both,locked,noWinterBarter}
  }
  return {run,fork}
}

export function compareIsland(seed:string,n=population) {
  const {run,fork}=study(seed,n)
  return combine(seed,{...fork(),none:run('none'),stockpile:run('stockpile'),barter:run('barter'),
    noInheritance:run('noInheritance'),m3:run('m3')},n)
}

export function combine(seed:string,trials:Record<typeof labels[number],Trial>,n=population) {
  const {none,stockpile,barter,both,noInheritance,m3:legacy,locked,noWinterBarter}=trials
  const history=m3.find(r=>r.seed===seed)?.arms.find(r=>r.arm==='both')
  if (n===population && history) {
    assert.equal(legacy.day60.founders,history.foundersAlive)
    assert.equal(legacy.day60.alive,history.alive)
    assert.equal(legacy.day60.births,history.births)
  }
  const controls=[none,stockpile,barter,both].map(r=>r.finalAssets)
  return {
    seed,none:finish(none,controls),stockpile:finish(stockpile,controls),barter:finish(barter,controls),
    both:finish(both,controls),noInheritance:finish(noInheritance,controls),m3:finish(legacy,controls),
    locked:finish(locked,controls),noWinterBarter:finish(noWinterBarter,controls),
  }
}

export type Island=ReturnType<typeof compareIsland>
export const labels=[...main,'noInheritance','m3','locked','noWinterBarter'] as const

// Only the concentration ratios are averaged per island. Counts, exposures,
// and resources are added, so a survival rate always has an explicit denominator.
type Metrics = {[k:string]:number | Metrics}
function pool<T extends Metrics>(rows:T[]):T {
  const out:Metrics={}
  for (const [key,value] of Object.entries(rows[0])) {
    if (typeof value==='object') out[key]=pool(rows.map(row=>row[key] as Metrics))
    else {
      const sum=rows.reduce((n,row)=>n+Number(row[key]),0)
      out[key]=key.endsWith('Gini') || key==='topShare'?sum/rows.length:sum
    }
  }
  return out as T
}
export function makeReport(bySeed:Island[]) {
  assert.ok(bySeed.length>0)
  assert.equal(new Set(bySeed.map(r=>r.seed)).size,bySeed.length)
  const summary={} as Omit<Island,'seed'>
  for (const k of labels) summary[k]=pool(bySeed.map(row=>row[k]))
  return {population,ticks:YEAR,winterStart,winterEnd,summary,bySeed}
}

if (import.meta.filename===process.argv[1]) {
  const {values}=parseArgs({options:{
    seeds:{type:'string'},write:{type:'boolean'},json:{type:'boolean'},
  }})
  const names=values.seeds?.split(',').map(s=>s.trim()) ?? seeds
  if (names.some(n=>!seeds.includes(n)) || new Set(names).size!==names.length) {
    throw Error('등록된 시드를 한 번씩 지정하세요. '+seeds.join(', '))
  }
  if (values.write) assert.deepEqual(names,seeds,'전체 시드로만 실험 기록을 갱신할 수 있습니다.')
  const report=makeReport(names.map(seed=>{
    console.error(seed+' · 1,000명, 6가지 연간 조건과 겨울 분기 2가지 비교 중')
    return compareIsland(seed)
  }))
  const json=JSON.stringify(report,null,2)+'\n'
  if (values.write) writeFileSync('docs/M4_RESULTS.json',json)
  if (values.json) process.stdout.write(json)
  else console.table(labels.map(k=>{
    const {pre,end,day60,winter}=report.summary[k]
    return {설정:k, '겨울 전':pre.founders, '겨울 후':end.founders, '60일':day60.founders,
      '겨울 생존율(%)':(100*end.founders/pre.founders).toFixed(2),
      '겨울 허기 80 이상(%)':(100*winter.hungryTicks/winter.personTicks).toFixed(2),
      '겨울 직전 재산 지니':pre.wealthGini.toFixed(4),'60일 재산 지니':day60.wealthGini.toFixed(4)}
  }))
}
