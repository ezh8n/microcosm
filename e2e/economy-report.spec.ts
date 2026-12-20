import { test, expect, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import data from '../docs/M4_RESULTS.json' with {type:'json'}

async function verify(page:Page) {
  const box=page.locator('.winter-study')
  const view=box.locator('.ws-results')
  const rate=(n:number,d:number)=>(n/d*100).toFixed(2)+'%'
  const count=(n:number)=>n.toLocaleString('ko-KR')
  const all=data.summary.both
  await expect(view).toContainText(rate(all.day60.founders,data.bySeed.length*data.population))
  await expect(view).toContainText(rate(all.winter.hungryTicks,all.winter.personTicks))
  for (const tab of [1,2,0]) {
    await box.locator('[data-study="'+tab+'"]').click()
    expect(await box.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1)
    if(tab===1) await expect(view).toContainText(all.day60.wealthGini.toFixed(4))
    if(tab===2) await expect(view).toContainText(count(data.summary.locked.end.founders))
  }
  await box.locator('select').selectOption({label:data.bySeed[1].seed})
  const one=data.bySeed[1].both
  await expect(view).toContainText(rate(one.day60.founders,data.population))
  await box.locator('[data-study="2"]').click()
  await expect(view).toContainText(count(one.winter.foodTrades))
}
for (const file of ['','Microcosm.html','M4-economy.html']) {
  test('경제 실험의 시드·조건·겨울 분기를 원자료와 대조한다 '+(file||'웹'), async ({page})=>{
    page.on('pageerror',e=>{throw e})
    const external:string[]=[]
    if(file) {
      await page.setViewportSize({width:390,height:844})
      page.on('request',r=>{if(/^https?:/.test(r.url())) external.push(r.url())})
    }
    await page.goto(file ? pathToFileURL(resolve('dist',file)).href : '/')
    if (file!=='M4-economy.html') {
      await expect(page.locator('#app')).toHaveClass(/loaded/)
      if (await page.locator('#reopen').isVisible()) await page.locator('#reopen').click()
      await page.locator('[data-tab="economy"]').click()
      await page.locator('#economy-report').click()
    }
    await verify(page)
    expect(external).toEqual([])
  })
}
