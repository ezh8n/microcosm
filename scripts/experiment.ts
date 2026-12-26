import type { CivicOptions } from '../src/engine/civic.ts'
import type { NatureOptions } from '../src/engine/ecology.ts'
import { parseArgs } from 'node:util'
import { M3_OPTIONS, PANTRY_CAP } from '../src/engine/wealth.ts'
import { createWorld, step } from '../src/engine/index.ts'
import { CAPACITY, ITEMS, RESOURCE_MAX, emptyStock } from '../src/engine/rules.ts'
import { SpatialIndex } from '../src/engine/spatial.ts'
import {
  DAYS_PER_SEASON, MAX_ACTIVE, MAX_RESIDENTS, Resource, SIZE, TICKS_PER_DAY, type Options, type Stock, type World,
} from '../src/engine/types.ts'

export const YEAR = TICKS_PER_DAY * DAYS_PER_SEASON * 4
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
      legacy: { type: 'boolean' },
      m2: { type: 'boolean' },
      m3: { type: 'boolean' },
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
  return { seeds, population, ticks, json: values.json, legacy: !!values.legacy, m2: !!values.m2, m3: !!values.m3 }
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
    const pantry=r.account.pantry
    if (!Number.isSafeInteger(pantry) || pantry<0 || pantry>PANTRY_CAP || (pantry && !r.home)) fail('비축 상한 또는 소유권 오류')
    inventory.food += pantry
    let load = 0
    for (const item of ITEMS) {
      const n = r.inventory[item]
      if (!Number.isInteger(n) || n < 0 || n > CAPACITY[item]) fail(`주민 #${r.id} ${item} 소지량 오류`)
      inventory[item] += n
      load += n
    }
    richest = Math.max(richest, load)
  }
  for(const item of ['food','water'] as const) {
    const c=world.civic
    const stored=c.groups.reduce((n,g)=>n+g.store[item],0)
    if(stored!==c.deposited[item]-c.withdrawn[item]-c.lost[item])fail('공동 창고 수지 오류')
    inventory[item]+=stored
  }
  const entries=world.economy.totals
  if (entries.trades+entries.declined+entries.expired+world.economy.pending.length!==entries.offered) fail('교환 제안 수지 불일치')
  const { gathered, regrown, consumed } = world.totals
  const c = world.social.counters
  if (!Object.values(c).every(v => Number.isSafeInteger(v) && v >= 0)) fail('사회 활동 누계 오류')
  if (c.verified > c.shared || c.repaid > c.food + c.water ||
      c.food + c.water + c.refused > c.requested) fail('사회 활동 수지 불일치')
  for (const item of ITEMS) {
    map[item] = byType[resources[item]]
    if (!initial) continue
    if (map[item] !== initial.map[item] + regrown[item] - gathered[item] - world.env.losses[item] - world.fauna.eaten[item]) fail(`${item} 지도 수지 불일치`)
    if (inventory[item] !== initial.inventory[item] + gathered[item] + (item==='water'?world.continuity?.works.drawn??0:0) - consumed[item] - (item==='food'||item==='water'?world.civic.lost[item]:0) - (item==='food'?world.env.pantryLost:0)) fail(`${item} 소지품 수지 불일치`)
  }
  return { map, inventory, alive, richest, dehydratedAtDeath }
}

export function socialMeasures(w: World) {
  function first(field: 'firstWaterTick' | 'firstDrinkableTick') {
    const times = w.residents.map(p => p.mind[field]).filter(t => t !== null).sort((a, b) => a-b)
    const n = times.length
    return {
      count: n,
      byDayOne: times.filter(t => t <= TICKS_PER_DAY).length,
      medianTick: n ? (times[Math.floor((n-1)/2)] + times[Math.floor(n/2)]) / 2 : null,
    }
  }
  return {
    firstSight: first('firstWaterTick'),
    firstCollection: first('firstDrinkableTick'),
    tipRecipients: w.residents.filter(p => p.mind.firstTipTick !== null).length,
    tipBeforeSight: w.residents.filter(({ mind: m }) => m.firstTipTick !== null &&
      (m.firstWaterTick === null || m.firstTipTick < m.firstWaterTick)).length,
    noContact: w.residents.filter(p => p.mind.firstContactTick === null).length,
    ...w.social.counters,
  }
}

export function run(seed: string, population: number, ticks: number,
  settings: Partial<Options & NatureOptions & CivicOptions> = {}, observe?: (world: World, alive: number) => void) {
  const started = performance.now()
  const world = createWorld(seed, population, settings)
  const setupMs = performance.now() - started
  const initial = sample(world)
  observe?.(world, initial.alive)
  // Measure access at spawn without populating the engine's cache before the timed step.
  const atStart = new SpatialIndex(world)
  const sawWater = world.residents.filter(r => atStart.nearest(world, r, Resource.Water) >= 0)
  let last = initial
  let peakAlive = population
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
    if (!world.social.options.generations && (world.residents.length !== population || current.alive > last.alive)) {
      throw Error(`${seed} / ${world.tick}틱 · 출산이 없는 세계에서 예상하지 않은 인구 변화`)
    }
    const deaths = world.residents.filter(r=>r.life.died!==null).length
    const births = world.residents.length - world.founders
    if (population+births-deaths!==current.alive || current.alive>MAX_ACTIVE || world.residents.length>MAX_RESIDENTS) {
      throw Error(`${seed} / ${world.tick}틱 · 인구 수지 불일치`)
    }
    if (world.residents.length===MAX_RESIDENTS || current.alive===MAX_ACTIVE && world.tick>YEAR) warnings.add('인구 제한 도달')
    if (current.alive>population*5) warnings.add('초기 인구의 5배 초과')
    peakAlive = Math.max(peakAlive,current.alive)
    observe?.(world, current.alive)
    if (deaths) firstLossSample ??= world.tick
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
    social: world.social.options.legacy ? null : socialMeasures(world),
    populationHistory: {
      births: world.residents.length - population, deaths: world.residents.length - last.alive,
      foundersAlive: world.residents.slice(0,population).filter(r=>r.health).length,
      descendantsAlive: world.residents.slice(population).filter(r=>r.health).length,
      peakAlive, generation: Math.max(...world.residents.map(r=>r.life.generation)),
      aged: world.residents.filter(r=>r.life.cause==='age').length,
      thirst: world.residents.filter(r=>r.life.cause==='thirst').length,
      hunger: world.residents.filter(r=>r.life.cause==='hunger').length,
    },
    totals: world.totals, firstLossSample, extinctionSample, warnings: [...warnings],
    timing: {
      setupMs: +setupMs.toFixed(2), stepMs: +elapsed.toFixed(2),
      ticksPerSecond: Math.round(1000 * ticks / elapsed),
    },
  }
}

if (import.meta.filename === process.argv[1]) {
  const config = options(process.argv.slice(2))
  const results = config.seeds.map(seed => run(seed, config.population, config.ticks, { legacy: config.legacy, generations: !config.m2, ...(config.m3 ? M3_OPTIONS : {}) }))
  if (config.json) console.log(JSON.stringify(results, null, 2))
  else console.table(results.map(r => ({
    시드: r.seed, 틱: r.ticks, 시작: r.population, 생존: r.last.alive, 출생:r.populationHistory.births, 사망:r.populationHistory.deaths, 세대:r.populationHistory.generation, 주택: r.houses,
    이동: r.totals.steps, '식량 채집': r.totals.gathered.food, '식량 소비': r.totals.consumed.food,
    '수원 정보': r.social?.shared, '물 지원': r.social?.water, '식량 지원': r.social?.food,
    '최대 소지량': r.peakInventory, '틱/초': r.timing.ticksPerSecond, 경고: r.warnings.join(', ') || '없음',
  })))
}
