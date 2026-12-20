import { isDeepStrictEqual } from 'node:util'
import { describe, expect, it } from 'vitest'
import { createWorld, step } from '../src/engine/index.ts'
import { SIZE, TICKS_PER_DAY } from '../src/engine/types.ts'
import { decode, type Save } from '../src/storage.ts'

describe('저장 형식 v1', () => {
  const world = createWorld('저장과 재개')
  step(world, 37)
  const save: Save = {
    version: 1, world, selected: 7, favorites: [2, 7], savedAt: 1_800_000_000_000,
  }

  it('구조화 복제로 관찰 상태와 세계를 보존하고 같은 결과로 재개한다', () => {
    const loaded = decode(structuredClone(save))
    expect(isDeepStrictEqual(loaded, save)).toBe(true)
    expect(loaded.world.amount.buffer).not.toBe(world.amount.buffer)
    expect(loaded.world.residents[0]).not.toBe(world.residents[0])
    const uninterrupted = createWorld(world.seed)
    step(uninterrupted, world.tick + TICKS_PER_DAY)
    step(loaded.world, TICKS_PER_DAY)
    expect(isDeepStrictEqual(loaded.world, uninterrupted)).toBe(true)
    expect(world.tick).toBe(37)
  })

  it('저장본과 세계의 버전을 각각 확인한다', () => {
    for (const invalid of [null, {}, { ...save, version: 0 }, { ...save, world: { ...world, version: 2 } }]) {
      expect(() => decode(invalid)).toThrow(/버전/)
    }
  })

  it('지도 배열이 손실되거나 크기 또는 형식이 다르면 거부한다', () => {
    for (const invalid of [
      { amount: undefined }, { terrain: new Uint8Array(SIZE ** 2 - 1) },
      { resource: new Uint16Array(SIZE ** 2) },
    ]) {
      expect(() => decode({ ...save, world: { ...world, ...invalid } })).toThrow()
    }
  })

  it('잘못된 시계·난수 상태와 누락된 필수 목록을 거부한다', () => {
    for (const invalid of [
      { tick: -1 }, { tick: 1.5 }, { rng: NaN }, { totals: null },
      { residents: [] }, { events: null }, { houses: {} }, { depleted: undefined },
    ]) {
      expect(() => decode({ ...save, world: { ...world, ...invalid } })).toThrow()
    }
  })

  it('선택한 주민이 없거나 즐겨찾기 목록이 손상되면 거부한다', () => {
    expect(() => decode({ ...save, selected: 999 })).toThrow()
    expect(() => decode({ ...save, favorites: null })).toThrow()
    expect(() => decode({ ...save, favorites: [999] })).toThrow()
  })

  it('잘못된 재고, 주민 상태, 위치와 사건 데이터는 실행 전에 거부한다', () => {
    const changes = [
      (s: Save) => { s.world.amount[0] = 255 },
      (s: Save) => { s.world.totals.consumed.stone = -1 },
      (s: Save) => { s.world.residents[0].inventory.food = 100 },
      (s: Save) => { s.world.residents[0].thirst = NaN },
      (s: Save) => { s.world.residents[1].x = SIZE },
      (s: Save) => { s.world.events[0].actors.push(999) },
    ]
    for (const change of changes) {
      const copy = structuredClone(save)
      change(copy)
      expect(() => decode(copy)).toThrow()
    }
  })
})
