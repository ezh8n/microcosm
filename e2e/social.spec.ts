import { test, expect, type Page } from '@playwright/test'
import { createWorld, step } from '../src/engine/index.ts'

const tick = async (page:Page) => Number(await page.locator('#time').getAttribute('data-tick'))

test.beforeEach(async ({page}) => {
  page.on('pageerror', error => { throw error })
  await page.goto('/')
  await expect(page.locator('#app')).toHaveClass(/loaded/, { timeout:15_000 })
})

test('성격, 기분, 방향별 신뢰와 개인 기억은 같은 시드의 엔진 결과와 일치한다', async ({page}) => {
  await page.locator('[data-speed="50"]').click()
  await expect.poll(()=>tick(page)).toBeGreaterThan(200)
  await page.locator('#pause').click()
  await expect(page.locator('#app')).toHaveClass(/paused/)
  const w = createWorld('해솔섬',30,{continuity:{}})
  step(w,await tick(page))
  const p = w.residents.find(p=>p.mind.bonds.length && p.mind.memories.some(m=>m.other))!
  expect(p).toBeTruthy()
  const bond = p.mind.bonds.at(-1)!
  const peer = w.residents[bond.other-1]
  const incoming = peer.mind.bonds.find(b=>b.other===p.id)
  await page.locator('#people').click()
  await page.locator(`.directory [data-person="${p.id}"]`).click()
  await expect(page.locator('#name')).toHaveText(p.name)
  await expect(page.locator('#mood')).not.toBeEmpty()
  await page.locator('.person-links [data-social="trust"]').click()
  await expect(page.locator('#mood-score')).toContainText(String(p.mind.mood))
  await expect(page.locator('.trait-strip b').first()).toHaveText(String(p.mind.traits.reciprocity))
  await expect(page.locator('.contact')).toHaveCount(Math.min(4,p.mind.bonds.length))
  const relation = page.locator(`[data-bond="${peer.id}"]`)
  await expect(relation.locator('span').nth(1)).toContainText(String(bond.trust))
  await expect(relation.locator('span').nth(2)).toContainText(incoming ? String(incoming.trust) : '—')
  await relation.click()
  await expect(page.locator('#dialog')).toContainText(p.name+' → '+peer.name)
  await page.locator('#dismiss').click()
  await page.locator('[data-social="memories"]').click()
  await expect(page.locator('.memory')).toHaveCount(p.mind.memories.length)
  const m = p.mind.memories.findLast(m=>m.other)!
  await page.locator(`.memory[data-memory="${m.event}"]`).click()
  await expect(page.locator('#dialog')).toContainText(m.text)
  await expect(page.locator('#dialog')).toContainText(m.source==='direct' ? '직접 경험' : '전해 들음')
  await expect(page.locator('#dialog')).toContainText('기분 변화')
  await page.locator('#goto').click()
  await expect(page.locator('#dialog')).toBeHidden()
  await page.locator('[data-social="trust"]').click()
  await page.locator(`.contact[data-person="${peer.id}"]`).click()
  await expect(page.locator('#name')).toHaveText(peer.name)
})

test('수원 공유와 물자 지원을 독립적으로 끄고 저장한 설정을 복원한다', async ({page}) => {
  for (const off of ['share','aid']) {
    await page.locator('#create').click()
    await expect(page.locator('#share')).toBeChecked()
    await expect(page.locator('#aid')).toBeChecked()
    await page.locator('#'+off).uncheck()
    await page.locator('#new-seed').fill(off)
    await page.locator('#generate .primary').click()
    await expect(page.locator('#seed')).toHaveText(off)
    await page.locator('[data-tab="world"]').click()
    await expect(page.locator('#reports')).toContainText(off==='share'?'공유 꺼짐':'회')
    await expect(page.locator('#requests')).toContainText(off==='aid'?'나눔 꺼짐':'회')
  }
  await page.locator('#save').click()
  await page.locator('[data-slot="1"]').click()
  await expect(page.locator('#toast')).toContainText('저장했습니다')
  await page.reload()
  await page.locator('#load').click()
  await page.locator('[data-slot="1"]').click()
  await expect(page.locator('#seed')).toHaveText('aid')
  await page.locator('[data-tab="world"]').click()
  await expect(page.locator('#requests')).toContainText('나눔 꺼짐')
  await expect(page.locator('#reports')).toContainText('회')
})

test('작은 화면에서도 관계와 기억을 관찰하고 지도로 복귀한다', async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await page.locator('#reopen').click()
  await page.locator('.person-links [data-social="memories"]').click()
  await expect(page.locator('#social-view')).toHaveAttribute('data-page','memories')
  await page.locator('[data-social="trust"]').click()
  await expect(page.locator('#social-view')).toHaveAttribute('data-page','trust')
  await expect(page.locator('#close')).toBeInViewport()
  await page.locator('#close').click()
  await expect(page.locator('#inspector')).toBeHidden()
})

test('100명 예시에서 전해 들은 수원 위치의 출처와 신뢰 변화를 확인한다', async ({page}) => {
  await page.locator('#create').click()
  await page.locator('#example').click()
  await expect(page.locator('#count')).toHaveValue('100')
  await page.locator('#generate .primary').click()
  await expect(page.locator('#population')).toHaveText('100명')
  await expect(page.locator('.person .name')).toBeVisible()
  expect(await page.locator('.person .name').evaluate(el => el.getBoundingClientRect().height)).toBeLessThan(35)
  await page.locator('[data-speed="5"]').click()
  await expect.poll(()=>tick(page)).toBeGreaterThan(64)
  await page.locator('#pause').click()
  await expect(page.locator('#app')).toHaveClass(/paused/)
  await page.locator('[data-tab="world"]').click()
  await expect(page.locator('#reports')).toHaveText(/^[1-9]/)
  await page.locator('#tip-link').click()
  await page.locator('.memory').filter({hasText:'수원 공유 · 전해 들음'}).first().click()
  await expect(page.locator('#dialog')).toContainText('수원 공유')
  await expect(page.locator('#dialog')).toContainText('확신')
  await expect(page.locator('#dialog')).toContainText('신뢰 변화')
  await page.locator('#dialog [data-person]').click()
  await expect(page.locator('#name')).not.toBeEmpty()
  await page.locator('[data-tab="events"]').click()
  await page.locator('[data-filter="water"]').click()
  await expect(page.locator('#timeline')).toHaveAttribute('data-filter','water')
  await expect(page.locator('#timeline')).toContainText('수원')
  await page.locator('#timeline [data-event]').first().click()
  await expect(page.locator('#dialog')).toContainText('원인')
})

test('같은 시드와 틱의 다른 저장본을 연 뒤 새 위치에서 주민을 선택한다', async ({page}) => {
  const worlds = [true, false].map(on => {
    const world = createWorld('해솔섬',100,{information:on,aid:on})
    step(world,137)
    return world
  })
  const [first, second] = worlds
  // Find a resident who is alone here in the second world, with nobody here in the first.
  const target = second.residents.find(p => p.health &&
    first.residents.every(q => Math.hypot(p.x-q.x,p.y-q.y)>2) &&
    second.residents.every(q => p===q || Math.hypot(p.x-q.x,p.y-q.y)>2) &&
    second.residents.some(q => p!==q && Math.hypot(p.x-q.x,p.y-q.y)<9))!
  const center = second.residents.find(q => q!==target && Math.hypot(target.x-q.x,target.y-q.y)<9)!
  const slots = JSON.stringify(worlds, (_,v) => v instanceof Uint8Array || v instanceof Uint32Array ? Array.from(v) : v)
  await page.evaluate(({slots,selected}) => new Promise<void>((resolve,reject) => {
    const open = indexedDB.open('microcosm',1)
    open.onupgradeneeded = () => open.result.createObjectStore('saves')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const tx = open.result.transaction('saves','readwrite')
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
      // The test's JSON bridge fills sparse resident-indexed arrays with null.
      // Restore holes to match the browser's native structured clone.
      const worlds = JSON.parse(slots,(k,v)=>{
        if(!Array.isArray(v))return v
        if(['rations','refusals','contributions'].includes(k))
          v.forEach((value,index)=>{if(value===null)delete v[index]})
        if(k==='source')return Uint32Array.from(v)
        return ['amount','terrain','resource','danger','scar','blocked','pollution'].includes(k)?Uint8Array.from(v):v
      })
      worlds.forEach((world:unknown,i:number) => tx.objectStore('saves').put({
        version:9,world,selected,favorites:[],savedAt:Date.now(),
      },i+1))
      open.result.close()
    }
  }),{slots,selected:center.id})
  for (const i of [0,1]) {
    await page.locator('#load').click()
    await expect(page.locator(`[data-slot="${i}"]`)).toBeEnabled()
    await page.locator(`[data-slot="${i}"]`).click()
    await expect(page.locator('#app')).toHaveClass(/paused/)
    await expect(page.locator('#name')).toHaveText(center.name)
    await page.locator('[data-tab="world"]').click()
    await expect(page.locator('#reports')).toContainText(i ? '공유 꺼짐':'회')
  }
  const scale = Math.max(1440/750,900/460)
  await page.mouse.click(600+(target.x-center.x)*16*scale,450+((target.y-center.y)*16-6)*scale)
  await expect(page.locator('#name')).toHaveText(target.name)
})
