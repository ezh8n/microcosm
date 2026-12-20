import { isDeepStrictEqual } from 'node:util'
import { describe, expect, it } from 'vitest'
import { CAPACITY, createWorld, RESOURCE_MAX, step } from '../src/engine/index.ts'
import { Resource, SIZE, Terrain, TICKS_PER_DAY, DAYS_PER_SEASON } from '../src/engine/types.ts'
import { tile, walkable, VISION, BEDS } from '../src/engine/rules.ts'
import { indexFor, route } from '../src/engine/spatial.ts'

describe('world and replay', () => {
  it('creates an island with every terrain and resource and distinct resident identities', () => {
    const w = createWorld('해솔섬')
    expect(w.terrain.length).toBe(256 ** 2)
    expect(w.terrain[0]).toBe(Terrain.Sea)
    expect(new Set(w.terrain)).toEqual(new Set(Object.values(Terrain)))
    expect(new Set(w.resource)).toEqual(new Set(Object.values(Resource)))
    expect(w.residents).toHaveLength(30)
    expect(new Set(w.residents.map(p => p.id)).size).toBe(30)
    expect(new Set(w.residents.map(p => p.name)).size).toBe(30)
    expect(w.residents.every(p => walkable(w.terrain[tile(p)]))).toBe(true)
    expect(w.terrain).not.toEqual(createWorld('다른 섬').terrain)
  })

  it('replays across batches and rehydrates caches from a mid-route snapshot', () => {
    const a = createWorld('여울'), b = createWorld('여울')
    step(a, 37)
    expect(a.residents.some(p => p.plan?.route.length)).toBe(true)
    const restored = structuredClone(a)
    step(a, 395)
    for (let i = 0; i < 432; i++) step(b)
    step(restored, 395)
    expect(isDeepStrictEqual(a, b)).toBe(true)
    expect(isDeepStrictEqual(a, restored)).toBe(true)
  })

  it('accepts one thousand residents and rejects malformed run lengths and populations', () => {
    const w = createWorld('밀집', 1000)
    step(w, 4)
    expect(new Set(w.residents.map(p => p.name)).size).toBe(1000)
    expect(w.residents.every(p => Number.isInteger(p.x) && Number.isInteger(p.y))).toBe(true)
    for (const count of [0, 1.5, 1001, NaN]) expect(() => createWorld('x', count)).toThrow(RangeError)
    for (const ticks of [-1, .5, Infinity]) expect(() => step(w, ticks)).toThrow(RangeError)
    step(w, 0)
    expect(w.tick).toBe(4)
  })
})

describe('local observations and actions', () => {
  it('cannot see resources outside its vision and does not walk through rivers', () => {
    const w = createWorld('시야', 1)
    const p = w.residents[0]
    p.x = 128
    p.y = 128
    w.terrain.fill(Terrain.Plain)
    w.resource.fill(Resource.None)
    const hidden = tile(p) + VISION + 1
    w.resource[hidden] = Resource.Food
    w.amount[hidden] = 1
    const index = indexFor(w)
    expect(index.nearest(w, p, Resource.Food)).toBe(-1)
    for (let y = 0; y < SIZE; y++) w.terrain[y * SIZE + 129] = Terrain.River
    const target = tile(p) + 2
    expect(route(w, p, target)).toBeNull()
    const bridge = tile(p) + 1 - 3 * SIZE
    w.terrain[bridge] = Terrain.Bridge
    const path = route(w, p, target)!
    expect(path).toContain(bridge)
    expect(path.every(i => walkable(w.terrain[i]))).toBe(true)
    expect(path[0]).toBe(target)
  })

  it.each([
    [89, 10, 5, 'eat'], [10, 90, 5, 'drink'], [8, 11, 87, 'rest'],
  ] as const)('responds to hunger %i, thirst %i and fatigue %i with %s', (hunger, thirst, fatigue, expected) => {
    const w = createWorld('의사 결정', 1)
    const p = w.residents[0]
    Object.assign(p, { hunger, thirst, fatigue })
    p.inventory.food = p.inventory.water = 2
    step(w)
    expect(p.action).toBe(expected)
    expect(p.reason.length).toBeGreaterThan(6)
    if (expected === 'eat') expect(p.hunger).toBeLessThan(hunger)
    if (expected === 'drink') expect(p.thirst).toBeLessThan(thirst)
    if (expected === 'rest') {
      step(w, 3)
      expect(p.fatigue).toBeLessThan(fatigue)
    }
  })

  it('never allocates the last unit twice, even when three residents reach the same bush', () => {
    const w = createWorld('경쟁', 3)
    w.resource.fill(Resource.None)
    w.amount.fill(0)
    const source = tile(w.residents[0])
    w.resource[source] = Resource.Food
    w.amount[source] = RESOURCE_MAX[Resource.Food]
    for (const p of w.residents) {
      p.x = source % SIZE
      p.y = Math.floor(source / SIZE)
      p.hunger = 85
      p.inventory.food = 0
    }
    step(w)
    expect(w.amount[source]).toBe(0)
    expect(w.depleted).toEqual([source])
    expect(w.residents.map(p => p.inventory.food).sort()).toEqual([1, 2, 2])
    expect(w.totals.gathered.food).toBe(5)
  })

  it('물이 남아도 피해가 먼저 적용되면 사망 기록에 남은 수량을 표시한다',()=>{
    const w=createWorld('대피',1)
    const p=w.residents[0]
    p.health=1
    p.thirst=100
    p.inventory.water=2
    step(w)
    expect(p.life.cause).toBe('thirst')
    expect(p.reason).toContain('물 2개가 남았지만')
    expect(w.events.find(e=>e.kind==='death')?.cause).toBe(p.reason)
  })

  it('records a fatal shortage once and leaves the deceased at the recorded location', () => {
    const w = createWorld('고립', 1)
    const p = w.residents[0]
    p.health = 1
    p.thirst = 100
    p.inventory.water = 0
    const before = tile(p)
    step(w, 300)
    expect(p.action).toBe('dead')
    expect(tile(p)).toBe(before)
    const deaths = w.events.filter(e => e.kind === 'death')
    expect(deaths).toHaveLength(1)
    expect(deaths[0]).toMatchObject({ tick: 1, actors: [p.id], cause: p.reason })
  })
})

describe('independent survival and settlement', () => {
  it('consumes stock, replenishes renewable resources and pays for new lodgings', () => {
    const w = createWorld('해솔섬')
    const initial = w.houses.length
    const moved = new Set<number>()
    let buildings=0
    for (let t = 0; t < 5 * TICKS_PER_DAY; t++) {
      const before = w.residents.map(tile)
      step(w)
      // A bounded event stream may drop early construction before day five.
      // Require a complete, contemporaneous event for each new dwelling.
      for(const e of w.events)if(e.tick===w.tick&&e.kind==='build'){
        expect(e.cause&&e.result&&e.actors.length).toBeTruthy()
        buildings++
      }
      w.residents.forEach((p, j) => {
        if (before[j] !== tile(p)) moved.add(p.id)
        if (!walkable(w.terrain[tile(p)])) throw new Error('Resident on water')
      })
    }
    expect(moved.size).toBe(30)
    expect(w.residents.filter(p => p.health > 0).length).toBeGreaterThan(20)
    expect(w.houses.length).toBeGreaterThan(initial)
    for (const h of w.houses) {
      expect(w.residents.filter(p => p.home === h.id && p.health > 0).length).toBeLessThanOrEqual(BEDS)
    }
    for (const item of ['food', 'water'] as const) {
      expect(w.totals.consumed[item]).toBeGreaterThan(0)
      expect(w.totals.regrown[item]).toBeGreaterThan(0)
    }
    for (const item of ['wood', 'stone'] as const) {
      expect(w.totals.consumed[item]).toBe((w.houses.length - initial) * CAPACITY[item])
    }
    expect(w.totals.regrown.stone).toBe(0)
    expect(new Set(w.depleted).size).toBe(w.depleted.length)
    expect(w.amount.every((n, i) => n <= RESOURCE_MAX[w.resource[i]])).toBe(true)
    expect(buildings).toBe(w.houses.length-initial)
  })

  it.each([false,true])('updates seasons and weather, increments age and bounds the history (legacy=%s)', legacy => {
    const w = createWorld('해솔섬',30,{legacy})
    const ages = w.residents.map(p => p.age)
    // Exchanges can evict an entire season. Check the actual events at every
    // boundary, and retain the original full-year assertion for the M1 policy.
    const span = DAYS_PER_SEASON * TICKS_PER_DAY
    let weather = false
    for (let season=1; season<=4; season++) {
      const boundary = season*span - 32
      step(w,boundary - 1 - w.tick)
      expect(w.residents.slice(0,w.founders).map(p => p.age)).toEqual(ages)
      step(w)
      expect(w.events.some(e => e.kind === 'season' && e.tick === boundary)).toBe(true)
      weather ||= w.events.some(e => e.kind === 'weather')
    }
    expect(w.residents.slice(0,w.founders).every((p, i) => p.age === ages[i] + Number(p.health > 0))).toBe(true)
    if (legacy) expect(w.events.filter(e => e.kind === 'season')).toHaveLength(4)
    expect(weather).toBe(true)
    step(w, 60 * TICKS_PER_DAY)
    expect(w.events).toHaveLength(200)
    expect(w.events.every((e, i) => i === 0 || e.id === w.events[i - 1].id + 1)).toBe(true)
  }, 30_000)
})
