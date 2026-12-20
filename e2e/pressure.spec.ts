import { test, expect } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

for (const mode of ['웹','단일 HTML','분석 보고서']) {
  test(mode+' · 겨울 재생량, 같은 수원 두 조건과 지원자의 생존을 비교한다', async ({page})=>{
    const standalone=mode==='분석 보고서'
    const requests:string[]=[]
    page.on('pageerror',e=>{ throw e })
    page.on('request',r=>{ if (r.url().startsWith('http')) requests.push(r.url()) })
    if (standalone) await page.setViewportSize({width:390,height:844})
    const file=standalone?'M3-analysis.html':'Microcosm.html'
    await page.goto(mode==='웹'?'/':pathToFileURL(resolve('dist',file)).href)
    if (!standalone) {
      await page.locator('[data-tab="world"]').click()
      await page.locator('#pressure').click()
    }
    const report=page.locator('.analysis')
    await expect(report).toContainText('−3.42%p')
    await expect(report).toContainText('+3.76%p')
    await report.getByText('수원별 혼잡').click()
    const period=report.getByLabel('분석 기간')
    await period.selectOption('3')
    await expect(report).toContainText('65.93')
    await expect(report).toContainText('2.69%')
    await period.selectOption('0')
    await report.getByLabel('분석 시드').selectOption({label:'여울'})
    const source=report.getByLabel('개별 수원')
    const option=source.locator('option').filter({hasText:'(131, 128)'})
    await source.selectOption((await option.getAttribute('value'))!)
    await expect(report).toContainText('최대 46명')
    await report.getByLabel('수원 실험 조건').selectOption('0')
    await expect(report).toContainText('최대 5명')
    await report.getByLabel('분석 시드').selectOption('0')
    await report.getByText('지원자 생존').click()
    await expect(report).toContainText('4,124')
    await expect(report).toContainText('53.13%')
    await expect(report).toContainText('59.38%')
    expect(await report.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true)
    await report.getByText('M3 세대').click()
    await expect(report).toContainText('−3.20%p')
    await expect(report.locator('.century polyline')).toHaveCount(3)
    await report.getByLabel('분석 시드').selectOption({label:'바람골'})
    await expect(report.locator('.century polyline')).toHaveCount(1)
    await expect(report).toContainText('112')
    expect(await report.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true)
    if (mode!=='웹') expect(requests).toEqual([])
  })
}
