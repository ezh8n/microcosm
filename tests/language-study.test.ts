import { readFileSync } from 'node:fs'
import { expect,it } from 'vitest'
import { run,policies,verify,type LanguageTrial } from '../scripts/language.ts'
import { createCulture } from '../src/engine/culture.ts'
import { verifyCentury } from '../scripts/language-century.ts'

it('100년 관찰 기록은 첫 10년 실험과 일치하며 멸종 다음에 인구가 생기지 않는다',()=>{
  verifyCentury(JSON.parse(readFileSync('docs/M6_CENTURY.json','utf8')).rows)
})

const rows:LanguageTrial[]=JSON.parse(readFileSync('docs/M6_RESULTS.json','utf8')).rows
it('30개 언어 실험은 같은 환경에서 시작하고 M5 대조군 및 발신 수지가 일치한다',()=>{
  verify(rows)
  for(const r of rows){
    expect(r.options).toEqual(createCulture(r.seed,r.n,policies[r.policy]).options)
    expect(r.heard+r.pending+r.expired).toEqual(r.sent)
    expect(r.understood).toBeLessThanOrEqual(r.heard)
    expect(r.years).toBe(r.n===30?10:1)
    if(!r.options.variation)expect(r.counts.shift+r.counts.mutate).toBe(0)
    if(!r.options.teaching)expect(r.exchanges.family.total).toBe(0)
    if(!r.options.imitation)expect(r.counts.discover+r.counts.imitate).toBe(0)
    for(const h of r.history){
      expect(h.founders+h.descendants).toBe(h.alive)
      expect(h.active).toBeLessThanOrEqual(h.words)
      expect(h.students).toBeLessThanOrEqual(h.alive)
      for(const pair of [h.inside,h.outside,h.parent])expect(pair.same).toBeLessThanOrEqual(pair.total)
    }
  }
})
it('새로 실행한 해솔섬 첫해의 언어 조사와 10년 자료의 첫해가 같다',()=>{
  const measured=rows.find(r=>r.seed==='해솔섬'&&r.n===30&&r.policy==='full')!
  const r=run(measured,1)
  expect(r.history).toEqual(measured.history.slice(0,2))
})
