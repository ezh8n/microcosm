import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { expect,it,vi } from 'vitest'
import { measure,verifyMeasurements } from '../scripts/performance.ts'
import { createWorld,step } from '../src/engine/index.ts'
import { TICKS_PER_YEAR as YEAR, type World } from '../src/engine/types.ts'
import { killAnimal } from '../src/engine/animals.ts'
import { closeYear,MAX_YEARS } from '../src/engine/chronicle.ts'
import { ignite } from '../src/engine/disasters.ts'
import type { Command } from '../src/protocol.ts'
import { snapshotEncoder,unpackSnapshot,type WireSnapshot } from '../src/snapshots.ts'

const frame=(world:World)=>({world,reset:false,speed:50 as const})
function channel(w:World){
  const encode=snapshotEncoder()
  const reset=unpackSnapshot(structuredClone(encode({...frame(w),reset:true}))).world
  let seen=reset
  const flush=()=>{
    const wire=structuredClone(encode(frame(w),true))
    seen=unpackSnapshot(wire,seen).world
    expect(isDeepStrictEqual(w,seen)).toBe(true)
    return {seen,wire}
  }
  return {reset,flush}
}

it('첫날 12회 전송과 저장 후 재개가 전체 상태와 같다',()=>{
  const row=measure(createWorld('해솔섬',30))
  expect(row.frames).toBe(12)
  expect(row.deltaBytes).toBeLessThan(row.fullBytes)
  expect(row.resumedTicks).toBe(12)
})

it('같은 시드와 시각에 다른 상태를 불러오면 이전 화면과 결합하지 않는다',()=>{
  const encode=snapshotEncoder()
  const a=createWorld('하나'),b=createWorld('하나')
  b.residents[0].name='아라'
  const previous=unpackSnapshot(structuredClone(encode(frame(a)))).world
  const loaded=unpackSnapshot(structuredClone(encode({...frame(b),reset:true})),previous).world
  expect(loaded.terrain).not.toBe(previous.terrain)
  step(b,7)
  const periodic=structuredClone(encode(frame(b),true))
  expect(()=>unpackSnapshot(periodic,previous)).toThrow('전송 순서')
  expect(()=>unpackSnapshot(periodic)).toThrow('전송 순서')
  expect(isDeepStrictEqual(unpackSnapshot(periodic,loaded).world,b)).toBe(true)
  expect(previous.residents[0].name).not.toBe('아라')
})

it('확인 응답을 미룬 상태로 다른 섬을 불러와도 새 화면의 변화만 적용한다',async()=>{
  const queue:WireSnapshot[]=[]
  const worker={
    postMessage:(s:WireSnapshot)=>queue.push(structuredClone(s)),
    onmessage:undefined as undefined|((event:{data:Command})=>void),
  }
  vi.useFakeTimers({toFake:['setInterval','clearInterval','performance']})
  vi.stubGlobal('self',worker)
  try{
    await import('../src/simulation.worker.ts')
    const send=(data:Command)=>worker.onmessage!({data})
    send({type:'create',seed:'해솔섬',population:30})
    send({type:'play',speed:50})
    send({type:'received'})
    send({type:'received'})
    vi.advanceTimersByTime(50)
    const loaded=createWorld('해솔섬',30,{information:false})
    step(loaded,10)
    send({type:'restore',world:structuredClone(loaded)})
    send({type:'play',speed:50})
    vi.advanceTimersByTime(50)
    expect(queue).toHaveLength(5)
    for(let i=0;i<3;i++)send({type:'received'})
    vi.advanceTimersByTime(50)
    expect(queue.map(f=>f.world.tick)).toEqual([0,0,10,10,10,30])
    expect(queue.map(f=>'baseTick' in f)).toEqual([false,false,true,false,false,true])
    let seen:World|undefined
    for(const packet of queue)seen=unpackSnapshot(packet,seen).world
    step(loaded,20)
    expect(isDeepStrictEqual(seen,loaded)).toBe(true)
  }finally{
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})

it('가족과 동물의 사망 당시 변화는 보내고 이후의 고정 기록만 재사용한다',()=>{
  const w=createWorld('해솔섬',30)
  const [a,b]=w.residents
  a.life.partner=b.id
  b.life.partner=a.id
  a.life.pairedAt=b.life.pairedAt=0
  a.thirst=100
  a.health=1
  a.inventory.water=1
  b.inventory.water=0
  const {reset,flush}=channel(w)
  const frozen=structuredClone(reset)
  step(w)
  killAnimal(w,w.fauna.animals[0],'실험')
  const {seen}=flush()
  expect(seen.residents[0].life.died).toBe(1)
  expect(seen.residents[1].life.partner).toBeNull()
  expect(seen.residents[1].life.records.some(r=>r.kind==='loss')).toBe(true)
  expect(seen.fauna.animals[0].died).toBe(1)
  step(w,32)
  const next=flush()
  expect(next.wire.world.residents.some(p=>p.id===1)).toBe(false)
  expect(next.wire.world.fauna.animals.some(a=>a.id===1)).toBe(false)
  expect(next.seen.residents[0]).toBe(seen.residents[0])
  expect(isDeepStrictEqual(frozen,reset)).toBe(true)
})

it('재해 중에는 오염과 통행 제한을 갱신하고 회복 후에만 재사용한다',()=>{
  const w=createWorld('해솔섬',30,{disasters:false})
  const {flush}=channel(w)
  step(w)
  expect('danger' in flush().wire.world.env).toBe(false)
  ignite(w,'flood',{x:126,y:128})
  step(w,8)
  const hit=flush()
  expect('danger' in hit.wire.world.env).toBe(true)
  expect(hit.seen.env.danger.some(x=>x>0)).toBe(true)
  step(w,480)
  const clean=flush()
  expect(clean.seen.env.danger.some(x=>x>0)).toBe(false)
  step(w,4)
  expect('danger' in flush().wire.world.env).toBe(false)
})

it('연말 자료를 재사용하되 연도 전환과 보관 한도 초과에는 갱신한다',()=>{
  const w=createWorld('기록',5)
  const {flush}=channel(w)
  w.tick=YEAR-32
  closeYear(w)
  const first=flush()
  expect(first.seen.chronicle!.past).toHaveLength(1)
  w.tick++
  expect(flush().seen.chronicle!.past).toBe(first.seen.chronicle!.past)
  for(let i=2;i<=MAX_YEARS;i++){
    w.tick=i*YEAR-32
    closeYear(w)
  }
  const prior=flush()
  w.tick+=YEAR
  closeYear(w)
  const shifted=flush()
  expect(shifted.seen.chronicle!.past).toHaveLength(MAX_YEARS)
  expect(shifted.seen.chronicle!.past[0].start).toBe(prior.seen.chronicle!.past[1].start)
})

it('측정 자료는 인구별 첫날, 첫해 이후, 장기 보관 구간을 구분한다',()=>{
  verifyMeasurements(JSON.parse(readFileSync('docs/M7_PERFORMANCE.json','utf8')))
})
