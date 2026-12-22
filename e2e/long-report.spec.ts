import { expect,test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Result } from '../scripts/long-controls.ts'
import type { LongTrial } from '../scripts/long.ts'

const rows:LongTrial[]=JSON.parse(readFileSync('docs/M7_RESULTS.json','utf8')).rows
const fmt=(n:number)=>n.toLocaleString('ko-KR')
const duration=(r:LongTrial)=>(r.extinct??300*5760)/5760
const year=(n:number|null)=>n===null?'없음':(n/5760).toFixed(2)+'년'
const pct=(n:number,d:number)=>d?(100*n/d).toFixed(2)+'%':'—'
for(const file of ['','Microcosm.html','Microcosm-Long.html']){
  test('300년 보고서의 인구·존속·출생·사망을 직접 측정한 기록과 대조한다 · '+(file||'웹'),async({page})=>{
    const external:string[]=[]
    page.on('pageerror',e=>{throw e})
    if(file){
      await page.setViewportSize({width:390,height:844})
      page.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url())})
    }
    await page.goto(file?pathToFileURL(resolve('dist',file)).href:'/')
    if(file!=='Microcosm-Long.html'){
      await expect(page.locator('#app')).toHaveClass(/loaded/)
      if(await page.locator('#reopen').isVisible())await page.locator('#reopen').click()
      await page.locator('[data-tab="world"]').click()
      await page.locator('#long-report').click()
    }
    const results=page.locator('.long-results')
    const tab=(key:string)=>page.locator(`[data-long-tab="${key}"]`).click()
    const fits=async()=>{
      await expect(results).not.toContainText(/NaN|Infinity|undefined/)
      expect(await results.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1)
    }
    const full=rows.filter(r=>r.mode==='both')
    const original=full.filter(r=>['해솔섬','바람골','여울'].includes(r.seed))
    const overall=original.reduce((s,r)=>s+duration(r),0)/original.length
    const sample=original[0]
    const skills=rows.find(r=>r.mode==='skills'&&r.seed===sample.seed)!
    const slider=page.locator('#long-year')
    const seed=page.locator('#long-seed')
    const lastRow=page.locator('#long-detail tbody tr').last()
    await expect(page.locator('#long-graph polyline')).toHaveCount(4)
    await expect(lastRow.locator('td').last()).toHaveText(overall.toFixed(2)+'년')
    await fits()
    await seed.selectOption('all')
    await slider.fill('100')
    await expect(lastRow.locator('td').first()).toHaveText(fmt(full.reduce((s,r)=>s+r.annual[100],0))+'명')
    await seed.selectOption({label:sample.seed})
    await page.locator('#long-limit').selectOption('10')
    await expect(slider).toHaveValue('10')
    await page.locator('#long-metric').selectOption('descendants')
    await expect(lastRow.locator('td').first()).toHaveText(fmt(sample.annual[10]-sample.founders[10])+'명')
    await page.locator('#long-metric').selectOption('young')
    await slider.press('ArrowLeft')
    await expect(lastRow.locator('td').first()).toHaveText(fmt(sample.young[9])+'명')
    await fits()
    await tab('effect')
    await page.locator('#long-compare').selectOption('1')
    const diff=duration(sample)-duration(skills)
    await expect(results.locator('.gov-cards strong').last()).toHaveText((diff>0?'+':'')+diff.toFixed(2)+'년')
    await fits()
    await tab('family')
    await expect(results.locator('.gov-cards strong').first()).toHaveText(fmt(sample.births)+'명')
    await results.locator('summary').click()
    await expect(results.locator('details tbody tr')).toHaveCount(sample.generation)
    await expect(results.locator('table').nth(2)).toContainText(year(sample.lastBirth))
    await expect(results.locator('table').last()).toContainText(pct(sample.parents,sample.births))
    await fits()
    await tab('risk')
    const latest=sample.deaths.at(-1)!,previous=sample.deaths.at(-2)!
    await expect(results.locator('.gov-cards strong').first()).toHaveText(fmt(sample.causes.thirst)+'명')
    await expect(page.locator('#long-record')).toContainText(fmt(latest.tick)+'틱')
    await page.locator('#long-death').selectOption('1')
    await expect(page.locator('#long-record')).toContainText(previous.name)
    await expect(page.locator('#long-record')).toContainText(fmt(previous.tick)+'틱')
    await expect(results.locator('table').last()).toContainText(pct(sample.fled,sample.warnings))
    await fits()
    await tab('controls')
    const changes:Result[]=JSON.parse(readFileSync('docs/M7_CONTROLS.json','utf8')).rows
    const point=changes.find(r=>r.seed===sample.seed&&r.key==='checkpoint')
    if(point?.key!=='checkpoint')throw Error('사망 전 비교 누락')
    const matched=point.cases.filter(c=>c.cause==='thirst'&&c.outcomes)
    const later=matched.filter(c=>c.outcomes!.some(v=>v.key==='emergencyDrink'&&v.after))
    await expect(results.locator('table').last().locator('tbody tr').first().locator('td').nth(1))
      .toHaveText(fmt(later.length)+'/'+fmt(matched.length))
    await fits()
    expect(external).toEqual([])
  })
}
