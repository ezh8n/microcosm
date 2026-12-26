import { expect, test, type Page } from '@playwright/test'
import { createWorld,step } from '../src/engine/index.ts'
import { advanceUntil } from '../src/engine/advance.ts'

const animals=async(page:Page)=>{
  await page.locator('[data-tab="nature"]').click()
  await page.locator('[data-nature="animals"]').click()
}
test.beforeEach(async({page})=>{
  page.on('pageerror',e=>{throw e})
  await page.goto('/')
  await expect(page.locator('#app')).toHaveClass(/loaded/)
})

test('반려 관계가 형성되면 개와 보호자의 신뢰와 생애 기록을 양쪽에서 확인한다',async({page})=>{
  await page.locator('#pause').click()
  await expect(page.locator('#app')).toHaveClass(/paused/)
  const w=createWorld('해솔섬',30,{continuity:{}})
  step(w,Number(await page.locator('#time').getAttribute('data-tick')))
  await animals(page)
  await page.locator('[data-until="bond"]').click()
  const {event}=advanceUntil(w,'bond')
  const e=w.events.find(e=>e.id===event)!
  expect(e?.bond).toBeTruthy()
  const dog=w.fauna.animals[e.animal!-1]
  const owner=w.residents[dog.owner!-1]
  await expect(page.locator('#time')).toHaveAttribute('data-tick',String(w.tick),{timeout:30000})
  await expect(page.locator('#animal-name')).toHaveText(dog.name)
  await expect(page.locator('#animal-age')).toContainText('반려견')
  const trust='주민의 신뢰 '+Math.round(owner.pets.find(p=>p.id===dog.id)!.trust)+' · 개의 신뢰 '+Math.round(dog.humans.find(p=>p.id===owner.id)!.trust)
  await expect(page.locator('#animal-owner')).toContainText(trust)
  await page.locator(`#animal-owner [data-person="${owner.id}"]`).click()
  await expect(page.locator('#name')).toHaveText(owner.name)
  const link=page.locator(`#person-pets [data-animal="${dog.id}"]`)
  await expect(link).toContainText(trust)
  await page.locator('#person-pets [data-life]').click()
  await expect(page.locator('#dialog')).toContainText(dog.name)
  await page.keyboard.press('Escape')
  await link.click()
  await expect(page.locator('#animal-name')).toHaveText(dog.name)
  await page.locator('#animal-list').click()
  await page.locator('#animal-filter').selectOption('pet')
  await expect(page.locator('#animal-directory [data-animal]')).toHaveCount(w.fauna.animals.filter(a=>a.owner).length)
  await expect(page.locator('#pet-traits')).toContainText('1세대')
})

test('길들이기와 유전을 끈 실험에 들개를 추가한다',async({page})=>{
  await page.locator('#create').click()
  await page.locator('#count').fill('25')
  await page.locator('#wildlife').uncheck()
  for(const key of ['dogs','bears','taming','domestication']) await expect(page.locator('#'+key)).toBeDisabled()
  await page.locator('#wildlife').check()
  await page.locator('#bears').fill('0')
  await page.locator('#dogs').fill('0')
  await page.locator('#taming').uncheck()
  await expect(page.locator('#domestication')).toBeEnabled()
  await page.locator('#domestication').uncheck()
  await page.locator('#experiment').check()
  await page.locator('#generate .primary').click()
  await expect(page.locator('#population')).toHaveText('25명')
  await animals(page)
  await page.locator('#pick-dog').click()
  await page.locator('#map').click({position:{x:450,y:450}})
  await expect(page.locator('#animal-name')).toHaveText('개 1')
  await expect(page.locator('#animal-owner')).toContainText('길들이기를 껐습니다')
  await page.locator('#animal-list').click()
  await expect(page.locator('#animal-count')).toContainText('들개 1마리')
  await expect(page.locator('[data-until="bond"]')).toBeDisabled()
  await expect(page.locator('#nature-content')).toContainText('유전 꺼짐')
  await page.setViewportSize({width:390,height:844})
  await page.locator('#reopen').click()
  expect(await page.locator('#nature-view').evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(2)
})
