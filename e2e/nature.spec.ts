import { test, expect } from '@playwright/test'
import { createWorld } from '../src/engine/index.ts'
import { advanceUntil } from '../src/engine/advance.ts'
import { hazardLabels } from '../src/engine/ecology.ts'

test.beforeEach(async ({page})=>{
  page.on('pageerror',e=>{throw e})
  await page.goto('/')
  await expect(page.locator('#app')).toHaveClass(/loaded/)
})

test('관찰 모드는 자율 재해까지만 진행하고 피해 기록과 지도를 연결한다',async({page})=>{
  const w=createWorld('해솔섬',30,{continuity:{}})
  const {event}=advanceUntil(w,'disaster')
  const incident=w.env.incidents.find(d=>d.id===w.events.find(e=>e.id===event)?.incident)!
  expect(incident).toBeDefined()
  await page.locator('[data-tab="nature"]').click()
  await expect(page.locator('#pick-incident')).toHaveCount(0)
  await page.locator('[data-until="disaster"]').click()
  await expect(page.locator('#time')).toHaveAttribute('data-tick',String(w.tick),{timeout:30_000})
  await expect(page.locator('#app')).toHaveClass(/paused/)
  const first=page.locator('#incidents [data-incident]').first()
  await expect(first).toContainText(hazardLabels[incident.kind])
  await first.click()
  await expect(page.locator('#dialog')).toContainText(incident.cause)
  await expect(page.locator('#dialog')).toContainText(incident.x+', '+incident.y)
  await page.locator('#goto').click()
  await expect(page.locator('#dialog')).toBeHidden()
  await page.setViewportSize({width:390,height:844})
  await page.locator('#reopen').click()
  await page.locator('#nature-view [data-nature="memory"]').click()
  for(const selector of ['#tabs','#nature-view']) {
    expect(await page.locator(selector).evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(2)
  }
})

test('경고와 도움의 상대를 확인하고 사건에 참여한 사람으로 이동한다',async({page})=>{
  await page.locator('[data-tab="nature"]').click()
  await page.locator('[data-until="disaster"]').click()
  await expect(page.locator('#app')).toHaveClass(/paused/)
  await page.locator('[data-nature="memory"]').click()
  await expect(page.locator('#joint-actions')).toContainText('뒤따른 주민')
  const response=page.locator('#response-list [data-response]').filter({hasText:'경고'}).first()
  await response.click()
  const dialog=page.locator('#dialog')
  await expect(dialog.locator('[data-person]')).toHaveCount(2)
  await expect(dialog).toContainText('신뢰')
  await dialog.locator('[data-person]').last().click()
  await expect(dialog).toBeHidden()
  await expect(page.locator('#name')).toBeVisible()
})

test('실험에서는 자연 발생을 끄고 지진 위치를 고르거나 취소할 수 있다',async({page})=>{
  await page.locator('#create').click()
  await page.locator('#new-seed').fill('수동 지진')
  await page.locator('#disasters').uncheck()
  await page.locator('#experiment').check()
  await page.locator('#intensity').selectOption('2')
  await page.locator('#recovery').selectOption('0.5')
  await page.locator('#generate .primary').click()
  await expect(page.locator('#seed')).toHaveText('수동 지진')
  await page.locator('[data-tab="nature"]').click()
  await expect(page.locator('[data-until="disaster"]')).toBeDisabled()
  await expect(page.locator('#nature-view')).toContainText('강도 2배 · 회복 0.5배')
  await expect(page.locator('#incident-kind option')).toHaveCount(6)
  await page.locator('#incident-kind').selectOption('quake')
  await page.locator('#pick-incident').click()
  await page.keyboard.press('Escape')
  await expect(page.locator('#cancel-pick')).toBeHidden()
  await expect(page.locator('#incidents [data-incident]')).toHaveCount(0)
  await page.locator('#pick-incident').click()
  await page.locator('#map').click({position:{x:600,y:450}})
  await expect(page.locator('#incidents')).toContainText('지진 · 진행 중')
  await expect(page.locator('#app')).toHaveClass(/paused/)
  await page.locator('#step').click()
  for(const key of ['danger','flood','memory','escape']){
    const layer=page.locator('[data-layer="'+key+'"]')
    await layer.click()
    await expect(layer).toHaveAttribute('aria-pressed','true')
  }
  await page.locator('#weather-alert').click()
  await expect(page.locator('#dialog')).toContainText('실험 모드')
  await page.locator('#dismiss').click()
  await page.locator('[data-tab="events"]').click()
  await page.locator('[data-filter="nature"]').click()
  await page.locator('[data-event]').filter({hasText:'지진 발생'}).first().click()
  await expect(page.locator('#dialog')).toContainText('실험 모드')
})
