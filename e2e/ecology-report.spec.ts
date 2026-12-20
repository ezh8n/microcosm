import { test,expect,type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { EcologyData } from '../src/ui/ecology-study.ts'

async function verify(page:Page){
  const data:EcologyData=JSON.parse(readFileSync('docs/M4_5_RESULTS.json','utf8'))
  const box=page.locator('.ecology-study')
  const view=box.locator('.eco-result')
  const g=data.rows.filter(r=>r.arm==='G')
  const pct=(x:number,n:number)=>(100*x/n).toFixed(2)+'%'
  const value=view.locator('[data-series="G"] > b')
  const fits=async()=>{
    expect(await box.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1)
    await expect(view).not.toContainText(/NaN|undefined|Infinity/)
  }
  await expect(view.locator('.eco-bar')).toHaveCount(7)
  await expect(value).toHaveText(pct(g.reduce((s,r)=>s+r.day60.founders,0),data.population*g.length))
  await fits()
  await box.locator('[data-period="day30"]').click()
  await expect(value).toHaveText(pct(g.reduce((s,r)=>s+r.day30,0),data.population*g.length))
  await box.locator('[data-period="winter"]').click()
  await expect(value).toHaveText(pct(g.reduce((s,r)=>s+r.end.founders,0),g.reduce((s,r)=>s+r.pre.founders,0)))
  const row=g.find(r=>r.checkpoint!==null)!
  await box.locator('select').selectOption({label:row.seed})
  await expect(value).toHaveText(pct(row.end.founders,row.pre.founders))
  await box.locator('[data-field="community"]').click()
  await expect(view.locator('table').first().locator('tbody tr').last().locator('td').last()).toHaveText(pct(row.settlement.sharing,row.day60.alive))
  await fits()
  await box.locator('[data-field="economy"]').click()
  const h=data.rows.find(r=>r.seed===row.seed&&r.arm==='H')!
  await expect(view.locator('table').nth(1).locator('tbody tr').first().locator('td').last()).toHaveText(h.day60.wealthGini.toFixed(4))
  await fits()
  await box.locator('[data-field="pets"]').click()
  const k=row.paired.find(r=>r.toggle==='K')!
  await expect(view.locator('table').first().locator('tbody tr').last().locator('td').first()).toHaveText(pct(k.day60.founders,data.population))
  await expect(view).toContainText('선택 편향')
  await fits()
  await box.locator('[data-field="survival"]').click()
  await expect(value).toHaveText(pct(row.end.founders,row.pre.founders))
}
for(const file of ['','Microcosm.html','Microcosm-Ecology.html']){
  test('생태계 보고서에서 시드와 조건을 바꾸며 원자료와 대조한다 '+(file||'웹'),async({page})=>{
    page.on('pageerror',e=>{throw e})
    const external:string[]=[]
    if(file){
      await page.setViewportSize({width:390,height:844})
      page.on('request',r=>{if(/^https?:/.test(r.url())) external.push(r.url())})
    }
    await page.goto(file?pathToFileURL(resolve('dist',file)).href:'/')
    if(file!=='Microcosm-Ecology.html'){
      await expect(page.locator('#app')).toHaveClass(/loaded/)
      if(await page.locator('#reopen').isVisible()) await page.locator('#reopen').click()
      await page.locator('[data-tab="nature"]').click()
      await page.locator('#ecology-report').click()
    }
    await verify(page)
    expect(external).toEqual([])
  })
}
