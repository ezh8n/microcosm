import { existsSync,readFileSync } from 'node:fs'
import type { ContinuityTrial } from './continuity.ts'

function compact(row:ContinuityTrial){
  const {seed,mode,years,founders1,extinct,annual}=row
  // The study has no immigration. Keep the horizon even when dropping trailing zeros.
  const timeline={seed,mode,years,founders1,extinct,annual:annual.slice(0,annual.findLastIndex(n=>n>0)+1)}
  if(mode!=='base'&&mode!=='full')return {...timeline,totals:null}
  const {births,adult,parents,childDeaths,infantDeaths,generation,personYears,causes,deaths,counts,works}=row
  return {...timeline,totals:{births,adult,parents,childDeaths,infantDeaths,generation,personYears,causes,deaths,counts,works}}
}

export function continuityData(){
  const file='docs/M75_RESULTS.json'
  if(!existsSync(file))return null
  const rows:ContinuityTrial[]=JSON.parse(readFileSync(file,'utf8')).rows
  return {rows:rows.map(compact)}
}
export type ContinuityData=NonNullable<ReturnType<typeof continuityData>>
