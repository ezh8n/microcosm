import { test, expect, type Page } from '@playwright/test'
import { createWorld, step } from '../src/engine/index.ts'
import { advanceUntil } from '../src/engine/advance.ts'
import { gini, markets, role, skill, wealth } from '../src/engine/wealth.ts'

const tick = async (page:Page) => Number(await page.locator('#time').getAttribute('data-tick'))

test.beforeEach(async ({page})=>{
  page.on('pageerror',e=>{throw e})
  await page.goto('/')
  await expect(page.locator('#app')).toHaveClass(/loaded/)
})

test('교환이 성사되면 장부에서 제안자와 상대, 위치 및 기록을 따라간다',async ({page})=>{
  await page.locator('#pause').click()
  await expect(page.locator('#app')).toHaveClass(/paused/)
  const w = createWorld('해솔섬',30,{continuity:{}})
  step(w,await tick(page))
  const {event} = advanceUntil(w,'trade')
  const entry = w.economy.ledger.find(f=>f.event===event && f.kind==='trade')!
  const [from,to] = [entry.from,entry.to].map(id=>w.residents[id-1])
  await page.locator('[data-tab="economy"]').click()
  await page.locator('[data-until="trade"]').click()
  await expect(page.locator('#ledger')).toBeVisible()
  await expect(page.locator('#app')).toHaveClass(/paused/)
  expect(await tick(page)).toBe(w.tick)
  await page.locator(`[data-flow^="${w.tick}-trade-${from.id}-${to.id}-"]`).click()
  await expect(page.locator('.transfer b')).toHaveText([from.name,to.name])
  await expect(page.locator('#dialog')).toContainText(entry.reason)
  await expect(page.locator('#dialog')).toContainText(`(${entry.x}, ${entry.y})`)
  await page.locator(`#dialog [data-assets="${to.id}"]`).click()
  await expect(page.locator('.kin-name strong')).toHaveText(to.name)
  await expect(page.locator('#holding')).toHaveText(wealth(to)+'개')
  await page.locator(`#regulars [data-assets="${from.id}"]`).click()
  await expect(page.locator('.kin-name strong')).toHaveText(from.name)
  await page.locator('[data-tab="events"]').click()
  await page.locator('[data-filter="economy"]').click()
  await page.locator(`[data-event="${event}"]`).click()
  await expect(page.locator('#dialog')).toContainText(entry.reason)
  await page.locator('#goto').click()
  await expect(page.locator('#dialog')).toBeHidden()
})

test('겨울 첫날의 식량, 지니계수, 시장, 개인 숙련도와 장부를 저장 후 다시 확인한다',async ({page})=>{
  const w = createWorld('해솔섬',100,{continuity:{}})
  await page.locator('#create').click()
  await page.locator('#count').fill('100')
  await page.locator('#generate .primary').click()
  await expect(page.locator('#population')).toHaveText('100명')
  await page.locator('#pause').click()
  await expect(page.locator('#app')).toHaveClass(/paused/)
  step(w,await tick(page))
  await page.locator('[data-tab="economy"]').click()
  // A market lasts only while enough households have traded nearby in the past 3 days.
  for (let i=0; i<20 && !markets(w).length; i++) {
    advanceUntil(w,'trade')
    await page.locator('[data-until="trade"]').click()
    await expect.poll(()=>tick(page)).toBe(w.tick)
  }
  const market = markets(w)[0]
  expect(market).toBeDefined()
  await page.locator('.segments [data-economy="island"]').click()
  const location = page.locator(`#markets [data-place="${market.x},${market.y}"]`)
  await expect(location).toContainText(market.households+'가구')
  await expect(location).toContainText(market.trades+'회')
  await location.click()
  advanceUntil(w,'winter')
  const living = w.residents.filter(p=>p.health)
  const stock = living.reduce((sum,p)=>sum+p.account.pantry,0)
  const p = living.find(r=>r.home && r.account.pantry)!
  const latest = w.economy.ledger.findLast(f=>f.kind==='decline')!
  expect(stock).toBeGreaterThan(0)
  await page.locator('[data-until="winter"]').click()
  await expect.poll(()=>tick(page)).toBe(w.tick)
  await expect(page.locator('#app')).toHaveClass(/paused/)
  await expect(page.locator('#date')).toContainText('겨울 1일')
  await expect(page.locator('#food-stored')).toContainText(stock.toLocaleString('ko-KR')+'개')
  await expect(page.locator('#trades')).toContainText(w.economy.totals.trades+'회')
  await page.locator('#save').click()
  await page.locator('[data-slot="2"]').click()
  await expect(page.locator('#toast')).toContainText('저장했습니다')
  await page.reload()
  await page.locator('#load').click()
  await page.locator('[data-slot="2"]').click()
  await expect.poll(()=>tick(page)).toBe(w.tick)
  await page.locator('[data-tab="economy"]').click()
  await expect(page.locator('#gini')).toHaveText(gini(living.map(wealth)).toFixed(3))
  await expect(page.locator('#market-count')).toHaveText(markets(w).length+'곳')
  await page.locator('.segments [data-economy="ledger"]').click()
  await page.locator('#flow-kind').selectOption('decline')
  await page.locator('#ledger .flow').first().click()
  await expect(page.locator('#dialog')).toContainText('물품 이동 없음')
  await expect(page.locator('#dialog')).toContainText(latest.reason)
  await page.locator('#dismiss').click()
  await page.locator('#people').click()
  await page.locator(`.directory [data-person="${p.id}"]`).click()
  await page.locator('#assets-link').click()
  await expect(page.locator('#role')).toHaveText(role(p))
  await expect(page.locator('#skill-food .trained')).toHaveCount(skill(p,'food'))
  await expect(page.locator('#personal-stock')).toContainText(p.account.pantry+' /')
  const house = w.houses[p.home!-1]
  await expect(page.locator('#home-stock')).toContainText(w.residents[house.owner!-1].name)
})

test('작은 화면에서 비축과 교환을 각각 끄고 경제 탭을 읽는다',async ({page})=>{
  await page.setViewportSize({width:390,height:844})
  for (const off of ['stockpile','barter']) {
    await page.locator('#create').click()
    await expect(page.locator('#stockpile')).toBeChecked()
    await expect(page.locator('#barter')).toBeChecked()
    await page.locator('#'+off).uncheck()
    await page.locator('#new-seed').fill(off)
    await page.locator('#generate .primary').click()
    await expect(page.locator('#seed')).toHaveText(off)
    await page.locator('#reopen').click()
    await page.locator('[data-tab="economy"]').click()
    await expect(page.locator('#food-stored')).toContainText(off==='stockpile'?'비축 꺼짐':'개')
    await expect(page.locator('[data-until="trade"]')).toBeEnabled({enabled:off!=='barter'})
    for (const sub of ['island','personal','ledger']) {
      await page.locator(`.segments [data-economy="${sub}"]`).click()
      for (const selector of ['#tabs','#body','#economy-view']) {
        expect(await page.locator(selector).evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(2)
      }
    }
    await page.locator('#close').click()
  }
})
