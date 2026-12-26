import { test, expect, type Page } from '@playwright/test'
import { createWorld, step } from '../src/engine/index.ts'
import { advanceUntil } from '../src/engine/advance.ts'
import { concepts } from '../src/engine/culture.ts'
import { practiceLabels } from '../src/engine/practices.ts'
import type { World } from '../src/engine/types.ts'

const tick=async(page:Page)=>Number(await page.locator('#time').getAttribute('data-tick'))
const language=(page:Page)=>page.locator('[data-tab="language"]').click()
async function seek(page:Page,w:World,target:'dialogue'|'innovation'){
  const {event}=advanceUntil(w,target)
  await page.locator(`[data-until="${target}"]`).click()
  await expect.poll(()=>tick(page),{timeout:30000}).toBe(w.tick)
  const e=w.culture.events.find(v=>v.event===event)!
  expect(e).toBeDefined()
  await expect(page.locator(`#latest-speech [data-utterance="${event}"]`)).toContainText(e.result)
  return e
}

test.beforeEach(async({page})=>{
  page.on('pageerror',e=>{throw e})
  await page.goto('/')
  await expect(page.locator('#app')).toHaveClass(/loaded/)
  await page.locator('#pause').click()
  await expect(page.locator('#app')).toHaveClass(/paused/)
})

test('대화에서 개인 어휘, 변화한 말과 그 조상, 사건 위치까지 추적한다',async({page})=>{
  const w=createWorld('해솔섬',30,{continuity:{}})
  step(w,await tick(page))
  await language(page)
  const speech=await seek(page,w,'dialogue')
  await page.locator('#latest-speech .language-result').click()
  await expect(page.locator('#speech-record')).toContainText(speech.cause)
  await expect(page.locator('#speech-record')).toContainText(speech.result)
  const [to,from]=speech.actors
  await page.locator(`#speech-record [data-speaker="${from}"]`).click()
  await expect(page.locator('#speaker-select')).toHaveValue(String(from))
  await expect(page.locator('#speaker-words [data-word]')).toHaveCount(w.culture.speakers[from-1].lexicon.length)
  await page.locator('#speaker-select').selectOption(String(to))
  await page.locator('#speaker-person').click()
  await expect(page.locator('#name')).toHaveText(w.residents[to-1].name)
  await page.locator('#person-language').click()
  await expect(page.locator('#speaker-select')).toHaveValue(String(to))
  const changed=await seek(page,w,'innovation')
  expect(['shift','mutate']).toContain(changed.kind)
  const word=w.culture.words[changed.word!-1]
  const parent=w.culture.words[word.parent!-1]
  await page.locator('#latest-speech [data-word]').click()
  await expect(page.locator('#word-tree .language-title')).toContainText(word.form)
  await page.locator(`.language-ancestry [data-word="${parent.id}"]`).click()
  await expect(page.locator('#word-tree .language-title')).toContainText('낱말 #'+parent.id+' ·')
  await page.locator(`.language-branches [data-word="${word.id}"]`).click()
  await expect(page.locator('#word-tree .language-title')).toContainText('낱말 #'+word.id+' ·')
  await page.locator('#goto').click()
  await expect(page.locator('#dialog')).toBeHidden()
  await page.locator('[data-tab="events"]').click()
  await page.locator('[data-filter="language"]').click()
  await page.locator(`#timeline [data-event="${changed.event}"]`).click()
  await page.locator('#dialog [data-utterance]').click()
  await expect(page.locator('#speech-record')).toContainText(changed.cause)
})

test('기술 습득과 방언별 생존 화자 수를 좁은 화면에서도 확인한다',async({page})=>{
  await page.locator('#create').click()
  await page.locator('#count').fill('29')
  await page.locator('#variation').uncheck()
  await page.locator('#generate .primary').click()
  await expect(page.locator('#population')).toHaveText('29명')
  const w=createWorld('해솔섬',29,{variation:false,continuity:{}})
  await page.locator('#pause').click()
  await expect(page.locator('#app')).toHaveClass(/paused/)
  step(w,await tick(page))
  await language(page)
  const e=await seek(page,w,'innovation')
  expect(e.practice).toBeDefined()
  await page.locator('#latest-speech .language-result').click()
  await page.locator(`#speech-record [data-speaker="${e.actors[0]}"]`).click()
  await expect(page.locator('[data-language="practices"]')).toHaveAttribute('aria-pressed','true')
  await expect(page.locator('#speaker-select')).toHaveValue(String(e.actors[0]))
  await expect(page.locator('#speaker-skills')).toContainText(practiceLabels[e.practice!])
  await expect(page.locator('#speaker-skills')).toContainText('습득')
  await expect(page.locator(`#practice-history [data-utterance="${e.event}"]`)).toBeVisible()
  await page.setViewportSize({width:390,height:844})
  await page.locator('#reopen').click()
  for(const tab of ['practices','dialogue','lexicon','dialects']){
    await page.locator(`[data-language="${tab}"]`).click()
    for(const area of ['#tabs','#language-view'])
      expect(await page.locator(area).evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(2)
  }
  await expect(page.locator('#language-overlay')).toHaveAttribute('aria-pressed','true')
  await page.locator('#language-overlay').click()
  await expect(page.locator('#language-overlay')).toHaveAttribute('aria-pressed','false')
  for(const concept of concepts){
    await page.locator(`[data-concept="${concept}"]`).click()
    const words=w.residents.filter(p=>p.health).flatMap(p=>w.culture.speakers[p.id-1].lexicon
      .filter(a=>a.concept===concept).map(a=>a.word))
    await expect(page.locator('#dialect-words')).toContainText(`${words.length}명이 표현`)
    await expect(page.locator('#dialect-words [data-word]')).toHaveCount(new Set(words).size)
  }
})

test('언어 설정을 끄면 대화 탐색과 어휘 링크가 사라지고 다른 활동은 유지된다',async({page})=>{
  await page.locator('#create').click()
  await page.locator('#count').fill('26')
  for(const k of ['language','variation','teaching','imitation'])await expect(page.locator('#'+k)).toBeChecked()
  await page.locator('#language').uncheck()
  for(const k of ['variation','teaching','imitation'])await expect(page.locator('#'+k)).toBeDisabled()
  for(const k of ['share','aid','barter','politics'])await expect(page.locator('#'+k)).toBeChecked()
  await page.locator('#generate .primary').click()
  await expect(page.locator('#population')).toHaveText('26명')
  await expect(page.locator('#person-language')).toBeHidden()
  await language(page)
  await expect(page.locator('#language-view')).toContainText('언어와 문화 꺼짐')
  await expect(page.locator('[data-until="dialogue"]')).toHaveCount(0)
  await expect(page.locator('#language-report')).toBeVisible()
})

test('수원 공유를 끄면 개인의 낱말과 기술은 남아도 대화는 기다리지 않는다',async({page})=>{
  await page.locator('#create').click()
  await page.locator('#count').fill('25')
  await page.locator('#share').uncheck()
  await page.locator('#generate .primary').click()
  await expect(page.locator('#population')).toHaveText('25명')
  await language(page)
  await expect(page.locator('[data-until="dialogue"]')).toBeDisabled()
  await expect(page.locator('[data-until="innovation"]')).toBeEnabled()
  await expect(page.locator('#language-view')).toContainText('수원 위치 공유가 꺼져')
  await expect(page.locator('#latest-speech [data-word]')).toBeVisible()
})
