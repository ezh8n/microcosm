import { expect,test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { LanguageTrial } from '../scripts/language.ts'

const data:LanguageTrial[]=JSON.parse(readFileSync('docs/M6_RESULTS.json','utf8')).rows
const fmt=(n:number,d:number)=>(100*n/d).toFixed(1)+'%'
for(const file of ['','Microcosm.html','Microcosm-Language.html']){
  test('언어 실험 시드와 비교 규칙을 바꾸고 원자료와 대조한다 · '+(file||'웹'),async({page})=>{
    const requests:string[]=[]
    page.on('pageerror',e=>{throw e})
    if(file){
      await page.setViewportSize({width:390,height:844})
      page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
    }
    await page.goto(file?pathToFileURL(resolve('dist',file)).href:'/')
    if(file!=='Microcosm-Language.html'){
      await expect(page.locator('#app')).toHaveClass(/loaded/)
      if(await page.locator('#reopen').isVisible())await page.locator('#reopen').click()
      await page.locator('[data-tab="language"]').click()
      await page.locator('#language-report').click()
    }
    const report=page.locator('.lang-results')
    const fits=async()=>{
      await expect(report).not.toContainText(/NaN|undefined|Infinity/)
      expect(await report.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1)
    }
    const all=data.filter(r=>r.n===30&&r.policy==='full')
    const sample=all[0],last=sample.history.at(-1)!
    await expect(report.locator('.gov-cards')).toContainText(fmt(all.reduce((s,r)=>s+r.understood,0),all.reduce((s,r)=>s+r.heard,0)))
    await fits()
    await page.locator('#lang-seed').selectOption({label:sample.seed})
    await page.locator('#lang-policy').selectOption('untaught')
    const untaught=data.find(r=>r.seed===sample.seed&&r.policy==='untaught')!
    await expect(report.locator('.gov-legend')).toContainText(fmt(untaught.understood,untaught.heard))
    await expect(report.locator('circle')).toHaveCount(20)
    await page.locator('[data-lab=forms]').click()
    await expect(report.locator('.gov-cards')).toContainText(fmt(last.inside.same,last.inside.total))
    await fits()
    await page.locator('[data-lab=skills]').click()
    await page.locator('#lang-policy').selectOption('untrained')
    await expect(report.locator('tbody td').last()).toHaveText(String(last.passed))
    await fits()
    await page.locator('[data-lab=crowd]').click()
    const crowd=data.find(r=>r.seed===sample.seed&&r.n===1000&&r.policy==='full')!
    await expect(page.locator('#lang-policy')).toBeHidden()
    await expect(report.locator('table').first()).toContainText(fmt(crowd.history[1].founders,1000))
    const noSkills=data.find(r=>r.seed===sample.seed&&r.n===1000&&r.policy==='untrained')!
    await expect(report.locator('table').nth(1)).toContainText(fmt(noSkills.history[1].founders,1000))
    await expect(report.locator('table').last()).toContainText(fmt(crowd.fled,crowd.warned))
    await fits()
    await page.locator('[data-lab=century]').click()
    await expect(report.locator('polyline')).toHaveCount(2)
    const long:LanguageTrial[]=JSON.parse(readFileSync('docs/M6_CENTURY.json','utf8')).rows
    await expect(report.locator('tbody td').last()).toHaveText(long.find(r=>r.seed===sample.seed)!.history.findIndex(a=>!a.alive)+'년')
    await fits()
    expect(requests).toEqual([])
  })
}
