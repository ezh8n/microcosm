import { unpackSnapshot, type WireSnapshot } from '../src/snapshots.ts'
import { expect, test, vi } from 'vitest'
import type { Command, Snapshot } from '../src/protocol.ts'
import { createWorld, step } from '../src/engine/index.ts'
import { isDeepStrictEqual } from 'node:util'

test('a slow observer skips redundant copies, never simulation ticks or control responses',async()=>{
  const frames:Snapshot[]=[]
  const port={
    postMessage:(s:WireSnapshot)=>frames.push(unpackSnapshot(structuredClone(s),frames.at(-1)?.world)),
    onmessage:undefined as undefined | ((msg:{data:Command})=>void),
  }
  vi.useFakeTimers({toFake:['setInterval','clearInterval','performance']})
  vi.stubGlobal('self',port)
  try {
    await import('../src/simulation.worker.ts')
    const send=(data:Command)=>port.onmessage!({data})
    const ack=()=>send({type:'received'})
    send({type:'create',seed:'해솔섬',population:30})
    ack()
    send({type:'play',speed:50})
    ack()
    vi.advanceTimersByTime(1000)
    expect(frames.map(s=>s.world.tick)).toEqual([0,0,10])
    // An acknowledgement neither resets the clock nor advances the world.
    ack()
    vi.advanceTimersByTime(50)
    expect(frames.at(-1)?.world.tick).toBe(210)
    vi.advanceTimersByTime(1000)
    expect(frames).toHaveLength(4)
    send({type:'play',speed:0})
    expect(frames.at(-1)?.speed).toBe(0)
    const direct=createWorld('해솔섬')
    step(direct,410)
    expect(isDeepStrictEqual(frames.at(-1)!.world,direct)).toBe(true)
    ack()
    ack()
    vi.advanceTimersByTime(500)
    expect(frames).toHaveLength(5)
    send({type:'step'})
    expect(frames.at(-1)?.world.tick).toBe(411)
  } finally {
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})
