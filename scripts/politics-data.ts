import { readFileSync,existsSync } from 'node:fs'
import type { Trial } from './governance.ts'
import type { waterObserver } from './water-audit.ts'

type Audit=ReturnType<ReturnType<typeof waterObserver>['finish']>
type Measured={seed:string;extinct:number|null;annual:{thirst:number;alive:number}[]}
type WaterRow=Measured & Pick<Audit,'scans'|'cases'>
type History=WaterRow['cases'][number]['history'][number]

function trial(r:Trial){
  const last=r.annual.at(-1)!
  const {privateGini,storeGini,stores,groups,founders}=last
  const {seed,v,n,personYears,extinction,births,winter,firstHalf,deaths,withdrawn,supplied,directions,alerts,delivered}=r
  return {seed,v,n,personYears,extinction,births,winter,firstHalf,deaths,withdrawn,supplied,directions,alerts,delivered,
    privateGini,storeGini,stores,groups,founders,succession:r.counts.succeed,alive:r.annual.map(row=>row.alive)}
}

const sample=(v:History)=>[v.tick,v.thirst,v.water,v.action,v.status,v.tile,v.health] as const
function water(r:WaterRow,controls:Measured[]){
  const summarize=(a:Measured)=>({extinct:a.extinct,...a.annual.at(-1)!})
  const other=controls.find(row=>row.seed===r.seed)!
  return {seed:r.seed,base:summarize(r),control:summarize(other),scans:r.scans,cases:r.cases.map(c=>{
    const {tick,id,name,age,generation,ending,context}=c
    return {tick,id,name,age,generation,ending,context,delays:c.delays.length,history:c.history.map(sample),
      drink:c.lastDrink?.tick,attempt:c.lastAttempt?.tick,received:c.lastReceived?.tick,gather:c.lastGather?.tick,
      source:c.lastAttempt?.source??c.lastGather?.source??c.nearby[0]?.tile,
      peer:c.peer?{name:c.peer.name,age:c.peer.age,history:c.peer.history.map(f=>[f.tick,f.thirst] as const)}:null}
  })}
}
// Build once for the app and the standalone HTML. Keep full traces in docs only.
export function politicsData(){
  const read=(name:string)=>readFileSync('docs/'+name,'utf8')
  if(!['M5_RESULTS.json','WATER_DEATHS.json','WATER_CONTROL.json','WATER_SOURCES.csv'].every(name=>existsSync('docs/'+name)))return null
  const rows:Trial[]=JSON.parse(read('M5_RESULTS.json')).rows
  const wet:WaterRow[]=JSON.parse(read('WATER_DEATHS.json'))
  const dry:Measured[]=JSON.parse(read('WATER_CONTROL.json'))
  return {rows:rows.map(trial),water:wet.map(r=>water(r,dry)),sources:read('WATER_SOURCES.csv')}
}
export type PoliticsData=NonNullable<ReturnType<typeof politicsData>>
