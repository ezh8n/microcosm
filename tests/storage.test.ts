import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { gunzipSync } from 'node:zlib'
import { beforeAll, describe, expect, it } from 'vitest'
import { createWorld, step } from '../src/engine/index.ts'
import { SIZE, TICKS_PER_DAY, TICKS_PER_YEAR, Resource, type World } from '../src/engine/types.ts'
import { decode, type Save } from '../src/storage.ts'

// M1 commit 80a5ab7, createWorld('해솔섬', 30) after 137 ticks.
// M2 commit 53ff287, createWorld('해솔섬', 100) after 5 ticks with two requests and one tip pending.
// Only the three typed arrays were converted to lists for compressed JSON.
function legacySlot(version: 1 | 2 = 1): unknown {
  const path = version === 1 ? './fixtures/m1-v1.json.gz' : './fixtures/m2-v2.json.gz'
  const bytes = readFileSync(new URL(path, import.meta.url))
  return JSON.parse(gunzipSync(bytes).toString(), (key, value) =>
    ['terrain','resource','amount'].includes(key) && Array.isArray(value) ? Uint8Array.from(value) : value)
}

describe('M1 저장본 변환', () => {
  it('실제 v1 상태와 경로를 유지하고 사회 상태를 시드에서 초기화한다', () => {
    const previous = legacySlot()
    const before = structuredClone(previous)
    const save = decode(previous)
    expect(save.version).toBe(3)
    const { social, residents, founders, ...rest } = save.world
    expect(founders).toBe(30)
    expect(rest).toMatchObject({ version: 3, tick: 137, rng: 729349418 })
    expect(social.options).toEqual({ information: true, aid: true, legacy: false, generations: true })
    expect(social.pending).toEqual([])
    expect(residents.some(p => p.plan?.route.length)).toBe(true)
    expect(residents.every(p => p.mind.seenTick === 137 && p.mind.firstWaterTick === null)).toBe(true)
    const originalResidents = residents.map(({ mind, life, ...p }) => p)
    const original = { ...save, version: 1, world: { ...rest, version: 1, residents: originalResidents } }
    expect(isDeepStrictEqual(original, before)).toBe(true)

    const resumed = decode(structuredClone(save))
    const secondRead = decode(previous)
    step(resumed.world, TICKS_PER_DAY)
    step(secondRead.world, TICKS_PER_DAY)
    expect(isDeepStrictEqual(resumed, secondRead)).toBe(true)
    expect(isDeepStrictEqual(previous, before)).toBe(true)
  })

  it('v1에 없는 수원 지식을 추측하지 않고 잘못된 저장본을 거부한다', () => {
    const old = legacySlot() as { world: { residents: { spring: number | null }[] } }
    old.world.residents[0].spring = null
    expect(decode(old).world.residents[0].mind.seenTick).toBeNull()
    old.world.residents[0].spring = SIZE ** 2
    expect(() => decode(old)).toThrow()
  })
})

describe('M2 저장본 변환', () => {
  it('실제 v2의 시야, 경로, 개인 기억과 대기 중인 제보를 보존하고 가족 관계를 새로 시작한다', () => {
    const input = legacySlot(2)
    const before = structuredClone(input)
    const save = decode(input)
    const { founders, residents, social, ...rest } = save.world
    const { generations, ...options } = social.options
    expect(generations).toBe(true)
    expect(founders).toBe(100)
    expect(residents.every(({life:l}) => l.generation === 1 && !l.parents.length &&
      !l.children.length && l.partner === null && l.born === null)).toBe(true)
    const original = { ...save, version: 2, world: { ...rest, version: 2, social: { ...social, options },
      residents: residents.map(({ life, ...p }) => p) } }
    expect(isDeepStrictEqual(original,before)).toBe(true)
    expect(social.pending).toHaveLength(3)
    expect(residents[97].mind.tip).toMatchObject({ from: 28, confidence: 91 })
    const resumed = decode(structuredClone(save))
    step(resumed.world)
    expect(resumed.world.residents[84].mind.tip).toMatchObject({ from: 98, confidence: 82, observed: 1 })
    expect(resumed.world.social.counters).toMatchObject({ shared: 2, food: 2, refused: 5 })
    step(resumed.world,TICKS_PER_DAY-1)
    step(save.world,TICKS_PER_DAY)
    expect(isDeepStrictEqual(save,resumed)).toBe(true)
    expect(isDeepStrictEqual(input,before)).toBe(true)
  })

  it('기록에 남은 사망만 복원하고 수명을 이미 넘긴 생존자에게 유예를 준다', () => {
    const old = legacySlot(2) as { world: World }
    const w = old.world
    const [a,b,c] = w.residents
    for (const p of [a,b]) Object.assign(p,{ health: 0, thirst: 100, action: 'dead', plan: null })
    c.age = 142
    w.events.push({ id: w.events.at(-1)!.id + 1, actors: [a.id], x: a.x, y: a.y, tick: 4, kind: 'death',
      text: '삶이 끝났습니다.', cause: '탈수', result: '인구 감소', previous: null })
    const loaded = decode(old)
    const [known,unknown,elder] = loaded.world.residents
    expect(known.life).toMatchObject({ died: 4, cause: 'thirst', records: [{ kind: 'death', tick: 4 }] })
    expect(unknown.life).toMatchObject({ died: null, cause: 'unknown' })
    expect(elder.life.lifespan).toBeGreaterThan(elder.age)
    expect(isDeepStrictEqual(decode(structuredClone(loaded)),loaded)).toBe(true)
  })

  it('기존 설정을 보존하고 손상된 대기열을 거부한다', () => {
    const old = legacySlot(2) as { world: World }
    const social = old.world.social
    social.options.aid = false
    expect(() => decode(old)).toThrow(/사회/)
    social.pending = []
    expect(decode(old).world.social.options).toMatchObject({ information:true, aid:false, generations:true })
  })
})

describe('세대와 생애 기록', () => {
  let save: Save
  beforeAll(() => {
    const world = createWorld('해솔섬')
    while (world.residents.length === world.founders && world.tick < 10*TICKS_PER_YEAR) step(world,TICKS_PER_DAY)
    const child = world.residents[world.founders]
    expect(child).toBeDefined()
    expect(child.life.parents).toHaveLength(2)
    save = { version: 3, world, selected: child.id, favorites: [...child.life.parents], savedAt: 1_800_000_000_000 }
  }, 15_000)

  it('실제 출생 후 저장한 혈통과 즐겨찾기를 불러와 첫돌을 지나도 같은 결과가 나온다', () => {
    const direct = structuredClone(save)
    const resumed = decode(structuredClone(save))
    expect(isDeepStrictEqual(direct,resumed)).toBe(true)
    step(direct.world,TICKS_PER_YEAR)
    step(resumed.world,TICKS_PER_DAY)
    step(resumed.world,TICKS_PER_YEAR-TICKS_PER_DAY)
    expect(isDeepStrictEqual(direct,decode(resumed))).toBe(true)
    const child = resumed.world.residents[save.selected-1]
    expect(child.life.records.some(r => r.kind === 'birth')).toBe(true)
    expect(child.life.parents).toEqual(resumed.favorites)
    expect(child.age).toBe(1)
  }, 15_000)

  it('부모 사망 후에도 자녀와 부모의 연결을 보존하고 남은 동반자의 기록을 복원한다', () => {
    const copy = structuredClone(save)
    const [a,b] = copy.favorites.map(id=>copy.world.residents[id-1])
    expect(a.life.partner).toBe(b.id)
    a.health = 0.1
    a.thirst = 100
    step(copy.world)
    const loaded = decode(structuredClone(copy))
    expect(isDeepStrictEqual(loaded,copy)).toBe(true)
    expect(a.life).toMatchObject({ cause: 'thirst', died: copy.world.tick, partner: null })
    expect(b.life.partner).not.toBe(a.id)
    expect(a.life.children).toContain(copy.selected)
    expect(b.life.records.some(r=>r.kind==='loss' && r.actors.includes(a.id))).toBe(true)
  })

  it('서로 가리키는 동반자라도 직계혈족이면 거부한다', () => {
    const copy = structuredClone(save)
    const { world } = copy
    world.tick += 18*TICKS_PER_YEAR
    world.social.pending = []
    for (const p of world.residents) {
      if (p.life.born !== null) p.age = Math.floor((world.tick-p.life.born)/TICKS_PER_YEAR)
    }
    const [a,b] = copy.favorites.map(id=>world.residents[id-1])
    const child = world.residents[copy.selected-1]
    b.life.partner = b.life.pairedAt = null
    a.life.partner = child.id
    child.life.partner = a.id
    child.life.pairedAt = a.life.pairedAt = world.tick
    expect(() => decode(copy)).toThrow(/가족/)
  })

  it('가족의 순환·중복·단방향 연결과 손상된 생애 기록을 거부한다', () => {
    const [a,b] = save.favorites
    const changes: ((w:World) => void)[] = [
      w => { w.founders++ },
      w => { w.residents[w.founders].life.parents = [a,save.selected] },
      w => { w.residents[w.founders].life.parents = [a,a] },
      w => { w.residents[w.founders].life.generation++ },
      w => { w.residents[a-1].life.children.push(save.selected) },
      w => { w.residents[b-1].life.children.length = 0 },
      w => { w.residents[a-1].life.partner = null },
      w => { w.residents[a-1].life.pairedAt = w.tick+1 },
      w => { w.residents[w.founders].life.born = w.tick+1 },
      w => { w.residents[w.founders].life.died = w.tick },
      w => { w.residents[w.founders].life.records[0].actors = [w.residents.length+1] },
      w => { w.residents[w.founders].life.records[0].tick = w.tick+1 },
      w => { w.residents[w.founders].life.records = [] },
      w => { w.residents[w.founders].life.records[0].event = w.events.at(-1)!.id+1 },
      w => { w.residents[w.founders].life.care = -1 },
    ]
    for (const change of changes) {
      const copy = structuredClone(save)
      change(copy.world)
      expect(() => decode(copy)).toThrow(/가족/)
    }
  })
})

describe('저장 형식 v3', () => {
  const world = createWorld('저장과 재개')
  step(world, 37)
  const save: Save = {
    version: 3, world, selected: 7, favorites: [2, 7], savedAt: 1_800_000_000_000,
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
    for (const invalid of [null, {}, { ...save, version: 0 }, { ...save, version: 1 },
      { ...save, version: 2 }, { ...save, world: { ...world, version: 1 } },
      { ...save, version: 4, world: { ...world, version: 4 } }]) {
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

  it('대기 중인 전달을 정확히 한 번 이어서 처리하고 기억과 신뢰도까지 재현한다', () => {
    const active = createWorld('해솔섬', 100)
    while (active.tick < 256 && !active.social.pending.length) step(active)
    expect(active.social.pending.length).toBeGreaterThan(0)
    const restored = decode(structuredClone({ ...save, world: active }))
    expect(isDeepStrictEqual(restored.world, active)).toBe(true)
    step(active, TICKS_PER_DAY)
    step(restored.world)
    step(restored.world, TICKS_PER_DAY - 1)
    expect(active.residents.some(p => p.mind.bonds.length && p.mind.memories.length)).toBe(true)
    expect(isDeepStrictEqual(restored.world, active)).toBe(true)
  })

  it('기록 보관 기간이 끝나도 기분과 이전 행동에 영향을 준 사건 번호를 유지한다', () => {
    const copy = structuredClone(save)
    const mind = copy.world.residents[0].mind
    copy.world.events = copy.world.events.slice(-1)
    expect(copy.world.events[0].id).toBeGreaterThan(1)
    mind.influence = 1
    mind.memories = []
    mind.mood = -14
    const restored = decode(structuredClone(copy))
    expect(restored.world.residents[0].mind).toMatchObject({ influence: 1, mood: -14, memories: [] })
  })

  it('잘못된 사회 상태, 관계, 수원 정보와 전달 대기열을 거부한다', () => {
    const changes: ((w: World) => void)[] = [
      w => { w.social.climate = NaN },
      w => { w.social.options.legacy = true },
      w => { w.social.counters.water = -1 },
      w => { w.residents[0].mind.rng = 2 ** 32 },
      w => { w.residents[0].mind.mood = -101 },
      w => { w.residents[0].mind.influence = w.events.at(-1)!.id + 1 },
      w => { w.residents[0].mind.traits.caution = 101 },
      w => { w.residents[0].mind.bonds.push({ other: 1, debt: 0, trust: 0, lastTick: 1, event: 2 }) },
      w => { w.residents[0].mind.memories.push({
        event: 1, tick: w.tick + 1, kind: 'share', other: 2, x: 128, y: 128, text: '아직 오지 않은 기억',
        source: 'heard', confidence: 80, moodDelta: 4, trustDelta: 1,
      }) },
      w => { w.residents[0].mind.tip = {
        tile: w.resource.indexOf(Resource.None), from: 2, confidence: 70, observed: 0, event: 2,
      } },
      w => { w.social.pending.push({ kind: 'request', from: 3, to: 1, due: w.tick, item: 'water' }) },
      w => { w.social.pending.push({
        kind: 'share', from: 2, to: 999, due: w.tick + 1, tile: w.resource.indexOf(Resource.Water),
        observed: 0, confidence: 85,
      }) },
    ]
    for (const change of changes) {
      const copy = structuredClone(save)
      change(copy.world)
      expect(() => decode(copy)).toThrow(/사회/)
    }
  })
})
