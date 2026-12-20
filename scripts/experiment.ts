import { parseArgs } from 'node:util'
import { createWorld, step } from '../src/engine/index.ts'
import { CAPACITY, ITEMS, RESOURCE_MAX, emptyStock } from '../src/engine/rules.ts'
import { SpatialIndex } from '../src/engine/spatial.ts'
import {
  DAYS_PER_SEASON, Resource, SIZE, TICKS_PER_DAY, type Stock, type World,
} from '../src/engine/types.ts'

const YEAR = TICKS_PER_DAY * DAYS_PER_SEASON * 4
const resources = {
  food: Resource.Food, water: Resource.Water, wood: Resource.Wood, stone: Resource.Stone,
}

function positive(value: string | number) {
  const n = Number(value)
  if (!Number.isSafeInteger(n) || n <= 0) throw Error(`양의 정수가 필요합니다 (${value})`)
  return n
}

export function options(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      seeds: { type: 'string', default: '해솔섬,바람골,여울' },
      population: { type: 'string', default: '30' },
      years: { type: 'string' },
      ticks: { type: 'string' },
      json: { type: 'boolean' },
    },
  })
  if (values.years !== undefined && values.ticks !== undefined) {
    throw Error('--years와 --ticks 중 하나를 지정하세요.')
  }
  const seeds = values.seeds.split(',').map(s => s.trim())
  if (seeds.some(s => !s)) throw Error('빈 시드를 사용할 수 없습니다.')
  const population = positive(values.population)
  if (population > 1000) throw Error('주민 수 범위는 1~1000명입니다.')
  const ticks = positive(values.ticks ?? positive(values.years ?? 10) * YEAR)
  return { seeds, population, ticks, json: values.json }
}

// Inspect the physical stocks independently of the counters maintained by the engine.
export function sample(world: World, initial?: { map: Stock; inventory: Stock }) {
  function fail(message: string): never {
    throw Error(`${world.seed} / ${world.tick}틱 · ${message}`)
  }
  const map = emptyStock()
  const inventory = emptyStock()
  const byType = new Uint32Array(RESOURCE_MAX.length)
  for (let i = 0; i < SIZE * SIZE; i++) {
    const type = world.resource[i]
    const quantity = world.amount[i]
    if (!(quantity <= RESOURCE_MAX[type])) fail(`자원 상한 또는 종류 오류 (타일 ${i})`)
    byType[type] += quantity
  }
  let alive = 0
  let richest = 0
  let dehydratedAtDeath = 0
  for (const r of world.residents) {
    if (r.health > 0) alive++
    else if (r.thirst >= 100) dehydratedAtDeath++
    for (const v of [r.hunger, r.thirst, r.fatigue, r.health]) {
      if (!(v >= 0 && v <= 100)) fail(`주민 #${r.id} 생존 지표 오류`)
    }
    let load = 0
    for (const item of ITEMS) {
      const n = r.inventory[item]
      if (!Number.isInteger(n) || n < 0 || n > CAPACITY[item]) fail(`주민 #${r.id} ${item} 소지량 오류`)
      inventory[item] += n
      load += n
    }
    richest = Math.max(richest, load)
  }
  const { gathered, regrown, consumed } = world.totals
  for (const item of ITEMS) {
    map[item] = byType[resources[item]]
    if (!initial) continue
    if (map[item] !== initial.map[item] + regrown[item] - gathered[item]) fail(`${item} 지도 수지 불일치`)
    if (inventory[item] !== initial.inventory[item] + gathered[item] - consumed[item]) fail(`${item} 소지품 수지 불일치`)
  }
  return { map, inventory, alive, richest, dehydratedAtDeath }
}

export function run(seed: string, population: number, ticks: number) {
  const started = performance.now()
  const world = createWorld(seed, population)
  const setupMs = performance.now() - started
  const initial = sample(world)
  // Measure access at spawn without populating the engine's cache before the timed step.
  const atStart = new SpatialIndex(world)
  const sawWater = world.residents.filter(r => atStart.nearest(world, r, Resource.Water) >= 0)
  let last = initial
  let peakInventory = initial.richest
  let firstLossSample: number | null = null
  let extinctionSample: number | null = null
  let elapsed = 0
  const warnings = new Set<string>()
  for (let t = 0; t < ticks; t += TICKS_PER_DAY) {
    const moves = world.totals.steps
    const delta = Math.min(TICKS_PER_DAY, ticks - t)
    const before = performance.now()
    step(world, delta)
    elapsed += performance.now() - before
    if (world.tick !== t + delta) throw Error(`${seed} / ${t}틱 · 시계 오류`)
    const current = sample(world, initial)
    if (world.residents.length !== population || current.alive > last.alive) {
      throw Error(`${seed} / ${world.tick}틱 · M1에서 예상하지 않은 인구 변화`)
    }
    if (current.alive < population) firstLossSample ??= world.tick
    if (current.alive === 0) {
      extinctionSample ??= world.tick
      warnings.add('멸종')
    }
    if (world.tick <= YEAR && current.alive <= population / 2) warnings.add('첫해 인구 절반 이상 감소')
    if (current.alive && delta === TICKS_PER_DAY && moves === world.totals.steps) warnings.add('하루 동안 이동 없음')
    peakInventory = Math.max(peakInventory, current.richest)
    last = current
  }
  return {
    seed, population, ticks, initial, last, peakInventory, houses: world.houses.length,
    waterInSightAtStart: { count: sawWater.length, survived: sawWater.filter(r => r.health > 0).length },
    totals: world.totals, firstLossSample, extinctionSample, warnings: [...warnings],
    timing: {
      setupMs: +setupMs.toFixed(2), stepMs: +elapsed.toFixed(2),
      ticksPerSecond: Math.round(1000 * ticks / elapsed),
    },
  }
}

if (import.meta.filename === process.argv[1]) {
  const config = options(process.argv.slice(2))
  const results = config.seeds.map(seed => run(seed, config.population, config.ticks))
  if (config.json) console.log(JSON.stringify(results, null, 2))
  else console.table(results.map(r => ({
    시드: r.seed, 틱: r.ticks, 시작: r.population, 생존: r.last.alive, 주택: r.houses,
    이동: r.totals.steps, '식량 채집': r.totals.gathered.food, '식량 소비': r.totals.consumed.food,
    '최대 소지량': r.peakInventory, '틱/초': r.timing.ticksPerSecond, 경고: r.warnings.join(', ') || '없음',
  })))
}
