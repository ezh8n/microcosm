import { expect,test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { ContinuityTrial as Trial } from '../scripts/continuity.ts'

const rows:Trial[]=JSON.parse(readFileSync('docs/M75_RESULTS.json','utf8')).rows
const fmt=(n:number)=>n.toLocaleString('ko-KR')
const pct=(n:number,d:number)=>d?(100*n/d).toFixed(2)+'%':'—'
const sum=(a:Trial[],f:(r:Trial)=>number)=>a.reduce((s,r)=>s+f(r),0)
const mean=(a:Trial[],limit:number)=>sum(a,r=>Math.min(limit,(r.extinctTick??limit*5760)/5760))/a.length
const full=rows.filter(r=>r.mode==='full')
const original=full.filter(r=>['해솔섬','바람골','여울'].includes(r.seed))
const extended=full.find(r=>r.years===1000)!

for(const file of ['','Microcosm.html','Microcosm-Continuity.html']){
  test('돌봄과 식수 비교를 같은 섬·같은 기간의 기록과 대조한다 · '+(file||'웹'),async({page})=>{
    const external:string[]=[]
    page.on('pageerror',e=>{throw e})
    if(file){
      await page.setViewportSize({width:file==='Microcosm.html'?390:320,height:844})
      page.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url())})
    }
    await page.goto(file?pathToFileURL(resolve('dist',file)).href:'/')
    if(file!=='Microcosm-Continuity.html'){
      await expect(page.locator('#app')).toHaveClass(/loaded/)
      if(await page.locator('#reopen').isVisible())await page.locator('#reopen').click()
      await page.locator('[data-tab="world"]').click()
      await page.locator('#continuity-report').click()
    }
    const results=page.locator('.continuity-results')
    const seed=page.locator('#continuity-seed')
    const slider=page.locator('#continuity-year')
    const last=page.locator('#continuity-detail tbody tr').last()
    const cards=results.locator('.gov-cards strong')
    const tab=(name:string)=>page.locator(`[data-continuity-tab="${name}"]`).click()
    const row=(name:string)=>results.getByRole('rowheader',{name,exact:true}).locator('..').locator('td').last()
    const fits=async()=>{
      await expect(results).not.toContainText(/NaN|Infinity|undefined/)
      expect(await results.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1)
    }
    await expect(page.locator('#continuity-graph polyline')).toHaveCount(2)
    await expect(last.locator('td').first()).toHaveText(fmt(sum(full,r=>r.annual[100]))+'명')
    await expect(last.locator('td').last()).toHaveText(mean(full,300).toFixed(2)+'년')
    await expect(cards.first()).toHaveText(full.filter(r=>r.annual[100]>0).length+'/'+full.length+'섬')
    await fits()
    await seed.selectOption(extended.seed)
    await expect(slider).toHaveAttribute('max','1000')
    await slider.fill('1000')
    await expect(last.locator('td').first()).toHaveText(fmt(extended.annual[1000])+'명')
    await page.locator('#continuity-limit').selectOption('10')
    await expect(slider).toHaveValue('10')
    await page.locator('#continuity-metric').selectOption('islands')
    await slider.press('ArrowLeft')
    await expect(last.locator('td').first()).toHaveText(fmt(extended.annual[9])+'명')
    await expect(last.locator('td').nth(1)).toHaveText(Number(extended.annual[9]>0)+'/1')
    await fits()
    await tab('effect')
    await expect(results).toContainText('개별 규칙을 끈 실험이 없습니다')
    await seed.selectOption('')
    for(const mode of ['noWaterworks','noCare','noHousehold','noSignals','noEmergency']){
      const off=rows.filter(r=>r.mode===mode)
      const horizon=Math.min(...off.map(r=>r.years))
      const diff=mean(original,horizon)-mean(off,horizon)
      await page.locator('#continuity-rule').selectOption(mode)
      await expect(results.locator('.continuity-bar')).toHaveCount(original.length)
      await expect(cards.last()).toHaveText((diff>0?'+':'')+diff.toFixed(2)+'년')
      await expect(row('모두 켬')).toHaveText(pct(original.filter(r=>r.annual[horizon]>0).length,original.length))
    }
    await fits()
    await seed.selectOption('original')
    await tab('family')
    await expect(cards.first()).toHaveText(fmt(sum(original,r=>r.births))+'명')
    await expect(row('18세 도달 비율')).toHaveText(pct(sum(original,r=>r.adult),sum(original,r=>r.births)))
    const sample=original[0]
    await seed.selectOption(sample.seed)
    await expect(row('2세 전 사망')).toHaveText(fmt(sample.infantDeaths))
    await expect(row('부모가 됨')).toHaveText(fmt(sample.parents))
    await expect(row('아이에게 물과 열매 건네기')).toHaveText(fmt(sample.counts.care)+'개')
    await fits()
    await tab('water')
    await expect(cards.first()).toHaveText(fmt(sample.thirst)+'명')
    await expect(row('물통에 긷기')).toHaveText(fmt(sample.works.drawn))
    await expect(row('우물에 남은 물')).toHaveText(fmt(sample.works.groundwater+sample.works.rain-sample.works.drawn-sample.works.lost))
    await expect(row('익힌 몸짓을 다시 알아봄')).toHaveText(fmt(sample.counts.recognize)+'회')
    await seed.selectOption('extra')
    const extra=full.filter(r=>!original.includes(r))
    await expect(row('100인년당 탈수 사망')).toHaveText((100*sum(extra,r=>r.thirst)/sum(extra,r=>r.personYears)).toFixed(2)+'명')
    await fits()
    expect(external).toEqual([])
  })
}
