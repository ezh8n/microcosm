import { test, expect } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

for (const standalone of [false,true]) {
  test((standalone ? '독립 보고서' : '관찰 패널')+'에서 실험 시드와 날짜를 바꿔 비교한다', async ({page})=>{
    page.on('pageerror',e=>{throw e})
    await page.goto(standalone ? pathToFileURL(resolve('dist/M2-comparison.html')).href : '/')
    if (!standalone) {
      await page.locator('#settlement').click()
      await page.locator('#compare').click()
    }
    const panel=page.locator('.comparison')
    const result=panel.locator('[data-bars]:visible')
    await expect(result).toContainText('−3.42%p')
    await panel.locator('.comparison-days:visible [data-day="1"]').click()
    await expect(result).toContainText('+12.92%p')
    await panel.getByLabel('실험 시드').selectOption({label:'해솔섬'})
    await expect(result).toContainText('874명')
    await panel.locator('.comparison-days:visible [data-day="5"]').click()
    await expect(result).toContainText('149명')
    await expect(result).toContainText('187명')
    await page.setViewportSize({width:390,height:844})
    expect(await panel.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(2)
    if (!standalone) await page.locator('#dismiss').click()
  })
}
