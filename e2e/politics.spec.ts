import { test,expect,type Page } from '@playwright/test'
import { createWorld, step } from '../src/engine/index.ts'
import { advanceUntil } from '../src/engine/advance.ts'
import type { World } from '../src/engine/types.ts'

const tick=async(page:Page)=>Number(await page.locator('#time').getAttribute('data-tick'))
const politics=async(page:Page)=>page.locator('[data-tab="politics"]').click()
async function seek(page:Page,w:World,target:'group'|'vote'){
  const {event}=advanceUntil(w,target)
  await page.locator(`[data-until="${target}"]`).click()
  await expect.poll(()=>tick(page),{timeout:30000}).toBe(w.tick)
  return w.civic.events.find(e=>e.event===event)!
}

test.beforeEach(async({page})=>{
  page.on('pageerror',e=>{throw e})
  await page.goto('/')
  await expect(page.locator('#app')).toHaveClass(/loaded/)
  await page.locator('#pause').click()
  await expect(page.locator('#app')).toHaveClass(/paused/)
})

test('집단 깃발과 주민을 오가며 지도자와 분배 규칙 표결의 근거를 확인한다',async({page})=>{
  const w=createWorld('해솔섬',30,{continuity:{}})
  step(w,await tick(page))
  await politics(page)
  await expect(page.locator('#group-layer')).toHaveAttribute('aria-pressed','true')
  await page.locator('#group-layer').click()
  await expect(page.locator('#group-layer')).toHaveAttribute('aria-pressed','false')
  const formed=await seek(page,w,'group')
  expect(formed.kind).toBe('found')
  const g=w.civic.groups[formed.group-1]
  await expect(page.locator('#group-name')).toHaveText(g.name)
  await expect(page.locator('#group-members [data-person]')).toHaveCount(g.members.length)
  await page.locator('#group-location').click()
  await expect(page.locator('#group-layer')).toHaveAttribute('aria-pressed','true')
  await page.locator('#group-return').click()
  await page.locator('#map').click({position:{x:600,y:432}})
  await expect(page.locator('#group-name')).toHaveText(g.name)
  const vote=await seek(page,w,'vote')
  expect(vote.kind).toBe('vote')
  const current=w.civic.groups[vote.group-1]
  await expect(page.locator('#group-name')).toHaveText(current.name)
  await expect(page.locator('[data-civic="votes"]')).toHaveAttribute('aria-pressed','true')
  await page.locator(`#group-votes [data-civic-event="${vote.event}"]`).click()
  await expect(page.locator('#dialog')).toContainText(vote.reason)
  await expect(page.locator('#dialog')).toContainText(vote.result)
  await expect(page.locator('#civic-voters [data-person]')).toHaveCount(vote.votes!.length)
  const ballot=vote.votes![0]
  const voter=page.locator(`#civic-voters [data-person="${ballot.voter}"]`)
  await expect(voter).toContainText(ballot.reason)
  await voter.click()
  await expect(page.locator('#name')).toHaveText(w.residents[ballot.voter-1].name)
  await page.locator('#person-group [data-group]').click()
  await expect(page.locator('#group-name')).toHaveText(current.name)
  if(current.leader) await expect(page.locator('#group-leader')).toContainText(w.residents[current.leader-1].name)
  await page.setViewportSize({width:390,height:844})
  await page.locator('#reopen').click()
  for(const tab of ['votes','members','store','relations']){
    await page.locator(`[data-civic="${tab}"]`).click()
    for(const area of ['#tabs','#civic-view'])
      expect(await page.locator(area).evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(2)
  }
})

test('공동 창고의 실제 입출고량과 근거를 추적한다',async({page})=>{
  const w=createWorld('해솔섬',30,{continuity:{}})
  step(w,await tick(page))
  await politics(page)
  for(let n=0;n<8&&!w.civic.ledger.length;n++){
    await seek(page,w,'vote')
    await page.locator('#group-return').click()
  }
  const last=w.civic.ledger.at(-1)!
  expect(last).toBeDefined()
  const g=w.civic.groups[last.group-1]
  await page.locator(`#groups [data-group="${last.group}"]`).click()
  await page.locator('[data-civic="store"]').click()
  await expect(page.locator('#public-stock')).toContainText(g.store[last.item]+' /')
  await page.locator('#group-ledger [data-reserve]').first().click()
  await expect(page.locator('#dialog')).toContainText(last.reason)
  await expect(page.locator('#dialog')).toContainText(last.quantity+'개')
  await page.locator('#goto').click()
  await expect(page.locator('#dialog')).toBeHidden()
  await page.locator('[data-tab="events"]').click()
  await page.locator('[data-filter="politics"]').click()
  await page.locator('#timeline [data-event]').first().click()
  await page.locator('#dialog [data-group]').first().click()
  await expect(page.locator('#group-name')).toBeVisible()
})

test('집단과 정치 설정은 개별 조절되며 집단이 꺼진 세계는 다음 표결을 기다리지 않는다',async({page})=>{
  await politics(page)
  await page.locator('#create').click()
  await page.locator('#count').fill('26')
  for(const key of ['leaders','reserves','collective','politics']){
    const input=page.locator('#'+key)
    await expect(input).toBeChecked()
    await input.uncheck()
  }
  await expect(page.locator('#stockpile')).toBeChecked()
  await expect(page.locator('#barter')).toBeChecked()
  await page.locator('#generate .primary').click()
  await expect(page.locator('#population')).toHaveText('26명')
  await politics(page)
  await expect(page.locator('#group-count')).toContainText('꺼짐')
  await expect(page.locator('[data-until="vote"]')).toHaveCount(0)
})
