import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { gunzipSync } from 'node:zlib'
import { expect, it } from 'vitest'
import { createWorld, step } from '../src/engine/index.ts'
import { type World } from '../src/engine/types.ts'
import { decode } from '../src/storage.ts'

it('M4.5 원본의 보호자와 침수 상태를 보존하고 제도를 소급하지 않는다',()=>{
  // v7 at revision 9d69236, after 1512 ticks with default options.
  const bytes=readFileSync(new URL('./fixtures/m45-v7.json.gz',import.meta.url))
  const input=JSON.parse(gunzipSync(bytes).toString(),(k,v)=>Array.isArray(v)&&k==='source'?Uint32Array.from(v):
    Array.isArray(v)&&['amount','terrain','resource','danger','blocked','pollution','scar'].includes(k)?Uint8Array.from(v):v)
  const save=decode(input)
  expect(save.version).toBe(9)
  const w=save.world
  expect(w.civic.options.politics).toBe(false)
  expect(w.residents.every(p=>p.group===null)).toBe(true)
  expect(w.residents.some(p=>p.pets.length)).toBe(true)
  expect(input.world.civic).toBeUndefined()
  const baseline=createWorld('해솔섬',30,{politics:false,language:false})
  step(baseline,w.tick+96)
  step(w,96)
  expect(w.chronicle!.current.start).toBeGreaterThan(1512)
  const normalized=({chronicle,...v}:World)=>JSON.parse(JSON.stringify(v))
  expect(isDeepStrictEqual(normalized(w),normalized(baseline))).toBe(true)
})

it('v9 표결 직후 재개하고 중복 회원, 가짜 지도자, 재고 증가와 가짜 표를 거부한다',()=>{
  const world=createWorld('해솔섬')
  step(world,192)
  const save={world,version:world.version,selected:1,favorites:[1,2],savedAt:10}
  const loaded=decode(structuredClone(save))
  expect(world.civic.counts.vote).toBeGreaterThan(0)
  expect(world.civic.ledger.length).toBeGreaterThan(0)
  const corrupt:((w:World)=>void)[]=[
    w=>{w.civic.groups[0].leader=999},
    w=>{const g=w.civic.groups[0];g.members.push(g.members[0])},
    w=>{w.residents.find(p=>p.group)!.group=null},
    w=>{w.civic.groups[0].store.food++},
    w=>{w.civic.events.find(e=>e.votes?.length)!.votes![0].choice=888},
    w=>{w.civic.ledger[0].quantity=0},
    w=>{w.civic.events[0].previous=w.civic.events[0].event},
  ]
  for(const change of corrupt){
    const copy=structuredClone(save)
    change(copy.world)
    expect(()=>decode(copy)).toThrow(/집단/)
  }
  step(world,1512)
  step(loaded.world,1512)
  expect(isDeepStrictEqual(world,decode(loaded).world)).toBe(true)
})
