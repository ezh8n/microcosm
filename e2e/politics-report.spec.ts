import { expect,test,type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Trial } from '../scripts/governance.ts'

async function verify(page:Page){
  const rows:Trial[]=JSON.parse(readFileSync('docs/M5_RESULTS.json','utf8')).rows
  const deaths=JSON.parse(readFileSync('docs/WATER_DEATHS.json','utf8'))[0]
  const control=JSON.parse(readFileSync('docs/WATER_CONTROL.json','utf8')).find((r:{seed:string})=>r.seed===deaths.seed)
  const sites=readFileSync('docs/WATER_SOURCES.csv','utf8').trim().split(/\r?\n/).slice(1)
    .map(s=>s.split(',')).filter(a=>a[0]===deaths.seed).sort((a,b)=>Number(b[21])-Number(a[21])||Number(a[1])-Number(b[1]))
  const fmt=(x:number)=>x.toLocaleString('ko-KR',{maximumFractionDigits:1})
  const report=page.locator('.politics-study')
  const result=report.locator('.gov-results')
  const fits=async()=>{
    await expect(result).not.toContainText(/NaN|undefined|Infinity/)
    expect(await report.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1)
  }
  const tab=async(id:string)=>report.locator(`[data-study-page="${id}"]`).click()
  const seed=report.locator('#study-seed')
  const all=rows.filter(r=>r.n===30&&r.v==='111')
  await expect(report.locator('.gov-graph polyline')).toHaveCount(2)
  await expect(result.locator('.gov-cards')).toContainText(fmt(all.reduce((s,r)=>s+r.personYears,0))+'인년')
  await fits()
  await seed.selectOption({label:deaths.seed})
  await report.locator('#study-combination').selectOption({index:0})
  const selected=rows.find(r=>r.seed===deaths.seed&&r.v==='000'&&r.n===30)!
  await expect(result.locator('table').first().locator('tbody tr').last().locator('td').nth(1)).toHaveText(fmt(selected.annual[30].alive)+'명')
  await tab('effects')
  await report.locator('#study-effect').selectOption({label:'공동 창고'})
  await expect(result).toContainText('4쌍')
  await expect(result.locator('table').last().locator('tbody tr')).toHaveCount(4)
  await fits()
  await tab('winter')
  const crowded=rows.find(r=>r.seed===deaths.seed&&r.v==='111'&&r.n===1000)!
  await expect(result.locator('table').first().locator('tbody tr').last().locator('td').nth(1)).toHaveText((crowded.annual[1].founders/10).toFixed(2)+'%')
  await expect(result.locator('table').last()).toContainText(crowded.annual[1].privateGini.toFixed(4))
  await fits()
  await tab('water')
  const cases=report.locator('#study-case')
  await expect(cases.locator('option')).toHaveCount(deaths.cases.length)
  await report.locator('#study-last').click()
  const last=deaths.cases.at(-1)
  expect(last.tick).toBe(deaths.extinct)
  await expect(result).toContainText('이 섬의 마지막 주민입니다.')
  await expect(result).toContainText(last.name)
  await cases.selectOption({index:1})
  const c=deaths.cases[1]
  await expect(result).toContainText(c.name)
  await expect(result).toContainText(fmt(c.tick)+'틱 사망')
  await expect(result.locator('tbody tr')).toHaveCount(c.history.length+1)
  await fits()
  await report.locator('[data-audit="1"]').click()
  await report.locator('#study-source').selectOption({index:1})
  await expect(result.locator('.gov-cards')).toContainText(fmt(Number(sites[1][21]))+'회')
  await expect(result.locator('.gov-cards')).toContainText(fmt(Number(sites[1][30]))+'개')
  await fits()
  await report.locator('[data-audit="2"]').click()
  await expect(result.locator('table').first().locator('tbody tr').last().locator('td').first()).toHaveText(fmt(control.annual.at(-1).thirst))
  await fits()
}

for(const file of ['','Microcosm.html','Microcosm-Politics.html']){
  test('집단·탈수 실험을 섬별 원자료와 대조한다 '+(file||'웹'),async({page})=>{
    page.on('pageerror',e=>{throw e})
    const requests:string[]=[]
    if(file){
      await page.setViewportSize({width:390,height:844})
      page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
    }
    await page.goto(file?pathToFileURL(resolve('dist',file)).href:'/')
    if(file!=='Microcosm-Politics.html'){
      await expect(page.locator('#app')).toHaveClass(/loaded/)
      if(await page.locator('#reopen').isVisible())await page.locator('#reopen').click()
      await page.locator('[data-tab="politics"]').click()
      await page.locator('#politics-report').click()
    }
    await verify(page)
    expect(requests).toEqual([])
  })
}
