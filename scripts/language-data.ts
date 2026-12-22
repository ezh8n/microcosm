import { readFileSync } from 'node:fs'
import type { LanguageTrial } from './language.ts'
import type { Trial } from './governance.ts'

export function languageData(){
  const read=(file:string)=>JSON.parse(readFileSync('docs/'+file+'.json','utf8')).rows
  const rows:LanguageTrial[]=read('M6_RESULTS')
  const centuries:LanguageTrial[]=read('M6_CENTURY')
  const old:Trial[]=read('M5_RESULTS')
  const century=centuries.map(r=>{
    const baseline=old.find(a=>a.n===30&&a.v==='111'&&a.seed===r.seed)!
    return {seed:r.seed,m5:baseline.annual.map(h=>h.alive),m6:r.history.map(h=>h.alive)}
  })
  return {rows,century}
}
export type LanguageData=ReturnType<typeof languageData>
