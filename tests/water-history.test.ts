import { expect,it } from 'vitest'
import { createWorld,step } from '../src/engine/index.ts'
import { waterHistory } from '../src/ui/water-history.ts'

it('100명 세계에서 최근 사건 밖의 제보는 주민의 기억으로만 열고 중복하지 않는다',()=>{
  const w=createWorld('해솔섬',100)
  step(w,76)
  const before=structuredClone(w)
  const rows=waterHistory(w)
  expect(new Set(rows.map(e=>e.id)).size).toBe(rows.length)
  const tip=rows.find(e=>e.kind==='share'&&e.id<w.events[0].id)!
  expect(tip.text).toContain('기억')
  expect(tip.actors.length).toBe(2)
  expect(w).toEqual(before)
  for(const p of w.residents)p.mind.memories=p.mind.memories.filter(m=>m.event!==tip.id)
  expect(waterHistory(w).some(e=>e.id===tip.id)).toBe(false)
})
