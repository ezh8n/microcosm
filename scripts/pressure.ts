import { strict as assert } from 'node:assert'
import { writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { csv, pressure, type Observations } from './pressure-sources.ts'
import { donors } from './pressure-donors.ts'
import { day, population, preserve, seeds, winter, year } from './pressure-policies.ts'

type Cohort = ReturnType<typeof donors>
type Pair = Cohort['pairs'][number]
type Observation = {seed:string;none:Observations;both:Observations;keepLast:ReturnType<typeof preserve>;donors:Cohort}

// All leaves are counts or weights, except "peak" which is the largest observed queue.
type Counts = { [field:string]:number | Counts }
function combine<T extends Counts>(rows:T[]):T {
  assert.ok(rows.length)
  const result:Counts={}
  for (const [key,value] of Object.entries(rows[0])) {
    if (typeof value==='object') result[key]=combine(rows.map(row=>row[key] as Counts))
    else result[key]=key==='peak'?Math.max(...rows.map(row=>Number(row[key]))):rows.reduce((s,row)=>s+Number(row[key]),0)
  }
  return result as T
}

export function paired(pairs:Pair[]) {
  const sample=(rows:Pair[])=>{
    const zeros = {after1:{donor:0,recipient:0},after7:{donor:0,recipient:0}}
    const changes=(recipient:boolean) => {
      const person=recipient?'recipient':'donor'
      const delta=(p:Pair)=>p.given.after7[person]-p.refused.after7[person]
      return { onlyGiven:rows.filter(p=>delta(p)===1).length, onlyRefused:rows.filter(p=>delta(p)===-1).length }
    }
    return { n:rows.length, given:combine([zeros,...rows.map(r=>r.given)]),
      refused:combine([zeros,...rows.map(r=>r.refused)]), donor7:changes(false),recipient7:changes(true) }
  }
  return {all:sample(pairs),last:sample(pairs.filter(p=>p.last)),spare:sample(pairs.filter(p=>!p.last))}
}

export function pool(rows:Observation[]) {
  const counts=rows.map(({none,both,keepLast,donors})=>{
    const {pairs,...cohorts}=donors
    return {none:none.arm,both:both.arm,keepLast,donors:cohorts}
  })
  const summary=combine(counts)
  return { ...summary,donors:{...summary.donors,pairs:paired(rows.flatMap(r=>r.donors.pairs))} }
}

export function makeReport(rows:Observation[]) {
  return {
    population, day, year, winter,
    summary:pool(rows),
    bySeed:rows.map(r=>({seed:r.seed,...pool([r])})),
  }
}

export function writeReport(rows:Observation[]) {
  assert.deepEqual(rows.map(r=>r.seed),seeds)
  writeFileSync('docs/PRESSURE.json',JSON.stringify(makeReport(rows),null,2)+'\n')
  writeFileSync('docs/PRESSURE_SOURCES.csv',csv(rows))
  writeFileSync('docs/PRESSURE_PAIRS.json',JSON.stringify(rows.map(r=>({seed:r.seed,pairs:r.donors.pairs})))+'\n')
}

if (import.meta.filename===process.argv[1]) {
  const {values} = parseArgs({options:{write:{type:'boolean'},seed:{type:'string'}}})
  if (values.seed && !seeds.includes(values.seed)) throw Error('시드를 선택하세요. '+seeds.join(', '))
  if (values.seed && values.write) throw Error('전체 다섯 섬을 실행할 때만 실험 기록을 갱신할 수 있습니다.')
  const rows=seeds.filter(seed=>!values.seed || seed===values.seed).map(seed=>{
    console.error(seed+' · 두 기준 세계, 겨울 재생과 비축 조건, 첫 지원 결정 비교 중')
    return {seed,none:pressure(seed,false),both:pressure(seed,true),keepLast:preserve(seed),donors:donors(seed)}
  })
  if (values.write) writeReport(rows)
  console.log(JSON.stringify(makeReport(rows),null,2))
}
