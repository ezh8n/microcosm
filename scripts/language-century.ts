import { strict as check } from 'node:assert'
import { readFileSync,writeFileSync } from 'node:fs'
import { islands,run,type LanguageTrial } from './language.ts'
import type { Trial } from './governance.ts'

export function verifyCentury(rows:LanguageTrial[]){
  const first:LanguageTrial[]=JSON.parse(readFileSync('docs/M6_RESULTS.json','utf8')).rows
  const old:Trial[]=JSON.parse(readFileSync('docs/M5_RESULTS.json','utf8')).rows
  check.deepEqual(rows.map(r=>r.seed),islands)
  for(const r of rows){
    const previous=old.find(a=>a.n===30&&a.v==='111'&&a.seed===r.seed)!
    const early=first.find(a=>a.n===30&&a.policy==='full'&&a.seed===r.seed)!
    check.equal(r.policy,'full')
    check.equal(r.n,30)
    check.equal(r.init,previous.initialHash)
    check.equal(r.history.length,101)
    check.deepEqual(r.history.slice(0,11),early.history)
    check.equal(r.heard+r.pending+r.expired,r.sent)
    let extinct=false
    for(const [year,s] of r.history.entries()){
      check.equal(year,s.year)
      check.equal(s.alive,s.descendants+s.founders)
      if(extinct)check.equal(s.alive,0)
      if(!s.alive)extinct=true
    }
  }
}

if(import.meta.filename===process.argv[1]){
  const path='docs/M6_CENTURY.json'
  const rows=islands.map(seed=>run({policy:'full',seed,n:30},100))
  verifyCentury(rows)
  writeFileSync(path,JSON.stringify({node:process.version,rows})+'\n')
}
