import { readFileSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { run, YEAR } from './experiment.ts'
import type { World } from '../src/engine/types.ts'

interface Snapshot {year:number;alive:number;births:number;deaths:number}
interface Archive {seed:string;history:Snapshot[]}
interface Combined {
  seed:string;annual:(Snapshot & {dogs:{alive:number};bears:{alive:number};moves:number})[]
  extinct:{human:number};population:{thirst:number}
}

// Post-hoc follow-up. Use the first whole year past every combined-arm
// extinction. The older baseline has decennial observations only.
const baseline:Archive[]=JSON.parse(readFileSync('docs/M4_CENTURY.json','utf8'))
const combined:Combined[]=JSON.parse(readFileSync('docs/CENTURY.json','utf8')).reports
const years=Math.ceil(Math.max(...combined.map(r=>r.extinct.human))/YEAR)
assert.equal(years,42)
const checkpoints=[0,1,10,20,30,40,years]

function observe(w:World,alive:number) {
  const animals=w.fauna.animals.filter(a=>a.health)
  return {year:w.tick/YEAR,alive,births:w.residents.length-w.founders,deaths:w.residents.length-alive,
    thirst:w.residents.filter(p=>p.life.cause==='thirst').length,
    dogs:animals.filter(a=>a.species==='dog').length,bears:animals.filter(a=>a.species==='bear').length,
    moves:w.relief.counts.migrate,aid:w.social.counters.food+w.social.counters.water,
    rescues:w.relief.counts.rescue,disasters:w.env.next-1}
}

function trial(seed:string,arm:'B'|'E') {
  const settings={politics:false,generations:true,wildlife:arm==='E',disasters:arm==='B'}
  const rows:ReturnType<typeof observe>[]=[]
  // run() advances one day at a time via step(), validating physical stocks
  // independently of the engine's flow counters after each day.
  const history=run(seed,30,years*YEAR,settings,(w,alive)=>{
    if(w.tick%YEAR===0 && checkpoints.includes(w.tick/YEAR)) rows.push(observe(w,alive))
  })
  const last=rows.at(-1)!
  assert.equal(last.year,years)
  assert.equal(last.thirst,history.populationHistory.thirst)
  assert.equal(last.alive,history.last.alive)
  console.error(seed,arm,last.alive+'명',last.thirst+'명 탈수사',history.timing.ticksPerSecond+'틱/초')
  return {arm,settings,rows,dailyAudits:history.ticks/96,timing:history.timing,warnings:history.warnings}
}
const results=combined.map(g=>{
  const original=baseline.find(r=>r.seed===g.seed)!
  assert.equal(original.history[0].alive,30)
  const A=original.history.filter(s=>checkpoints.includes(s.year)).map(({year,alive,births,deaths})=>({year,alive,births,deaths}))
  assert.equal(A.at(-1)!.year,40)
  const G=g.annual.filter(s=>checkpoints.includes(s.year)).map(({year,alive,births,deaths,dogs,bears,moves})=>({
    year,alive,births,deaths,dogs:dogs.alive,bears:bears.alive,moves,
    // Only the final cause tally is available. It is valid past extinction.
    thirst:year*YEAR>=g.extinct.human?g.population.thirst:null}))
  assert.equal(G.at(-1)!.alive,0)
  return {seed:g.seed,A,B:trial(g.seed,'B'),E:trial(g.seed,'E'),G}
})
writeFileSync('docs/ECOLOGY_CONTROLS.json',JSON.stringify({
  years,archiveA:'M4_CENTURY.json',archiveG:'CENTURY.json',node:process.version,results},null,2)+'\n')
