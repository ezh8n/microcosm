import { isDeepStrictEqual, parseArgs } from 'node:util'
import { TICKS_PER_DAY, type Options, type World } from '../src/engine/types.ts'
import { M3_OPTIONS } from '../src/engine/wealth.ts'
import { run, YEAR } from './experiment.ts'

const arms = {
  none: { information: false, aid: false },
  information: { information: true, aid: false },
  aid: { information: false, aid: true },
  both: { information: true, aid: true },
} as const

export function comparisonOptions(args: string[]) {
  const { values } = parseArgs({
    args, options: {
      seeds: { type: 'string', default: '해솔섬,바람골,여울,달빛섬,솔바람' },
      json: { type: 'boolean' },
    },
  })
  const seeds = values.seeds.split(',').map(s => s.trim())
  if (seeds.some(s => !s) || new Set(seeds).size !== seeds.length) {
    throw Error('중복 없이 비어 있지 않은 시드를 지정하세요.')
  }
  return { seeds, json: !!values.json }
}

type Counts = Record<keyof typeof arms, number>

// Use unrounded counts and a common denominator. All differences are percentage points.
export function differences({ none, information, aid, both }: Counts, population: number) {
  const pp = (n: number) => +(100 * n / population).toFixed(4)
  return {
    informationVsNone: pp(information-none),
    aidVsNone: pp(aid-none),
    bothVsNone: pp(both-none),
    addAidToInformation: pp(both-information),
    addInformationToAid: pp(both-aid),
    interaction: pp((both-information) - (aid-none)),
  }
}

// Reject any accidental treatment-dependent spawning or environmental drift.
// Check every day's weather, including the final partial day in short test runs.
export function compare(seed: string, population = 1000, ticks = YEAR) {
  let initial: World | undefined
  const climate: string[] = []
  const snapshots = new Set([1, 2, 7, 15, 30, 60])
  function trial(settings: Pick<Options, 'information' | 'aid'>) {
    const checkpoints: Record<number, number> = {}
    const result = run(seed, population, ticks, { ...settings, generations: false }, (world, alive) => {
      if (world.tick === 0) {
        const copy = structuredClone(world)
        const { information, aid, legacy } = copy.social.options
        if (legacy || information !== settings.information || aid !== settings.aid) {
          throw Error(seed + ' · 실험 조건 적용 실패')
        }
        copy.social.options = { ...arms.none, ...M3_OPTIONS, legacy: false, generations: false }
        initial ??= copy
        if (!isDeepStrictEqual(copy, initial)) throw Error(seed + ' · 초기 조건 불일치')
      }
      const day = world.tick / TICKS_PER_DAY
      if (snapshots.has(day)) checkpoints[day] = alive
      const weather = world.weather + ':' + world.temperature
      const index = Math.ceil(day)
      climate[index] ??= weather
      if (climate[index] !== weather) throw Error(seed + ' · 기상 조건 불일치 (' + world.tick + '틱)')
    })
    const m = result.social
    if (!m || (!settings.information && (m.shared || m.tipRecipients || m.verified)) ||
      (!settings.aid && (m.water || m.food || m.repaid || m.requested || m.refused))) {
      throw Error(seed + ' · 비활성화한 행동이 관측됨')
    }
    return {
      alive: result.last.alive,
      checkpoints,
      dehydratedAtDeath: result.last.dehydratedAtDeath,
      visibleWater: result.waterInSightAtStart,
      firstLossSample: result.firstLossSample,
      warnings: result.warnings,
      ...m,
    }
  }
  const results = {
    none: trial(arms.none),
    information: trial(arms.information),
    aid: trial(arms.aid),
    both: trial(arms.both),
  }
  const changePP = differences(counts(results), population)
  return { seed, results, changePP }
}

function counts(results: Record<keyof typeof arms, { alive: number }>): Counts {
  const { none, information, aid, both } = results
  return { none: none.alive, information: information.alive, aid: aid.alive, both: both.alive }
}

export function summarize(runs: ReturnType<typeof compare>[], population: number) {
  const totals = { none: 0, information: 0, aid: 0, both: 0 }
  for (const { results } of runs) {
    for (const arm of Object.keys(arms) as (keyof typeof arms)[]) totals[arm] += results[arm].alive
  }
  const perArm = runs.length * population
  return { perArm, survivors: totals, changePP: differences(totals, perArm) }
}

if (import.meta.filename === process.argv[1]) {
  const { seeds, json } = comparisonOptions(process.argv.slice(2))
  const population = 1000
  const runs = seeds.map(seed => {
    const report = compare(seed, population)
    if (process.stderr.isTTY) console.error(seed, counts(report.results))
    return report
  })
  const summary = summarize(runs, population)
  if (json) console.log(JSON.stringify({ population, ticks: YEAR, runs, summary }, null, 2))
  else {
    console.table(runs.map(({ seed, results, changePP }) => ({
      시드: seed, '둘 다 끔': results.none.alive, '수원 정보': results.information.alive,
      '물자 지원': results.aid.alive, '둘 다 켬': results.both.alive,
      '생존율 차이(%p)': changePP.bothVsNone, 경고: [...new Set(Object.values(results).flatMap(r => r.warnings))].join(', ') || '없음',
    })))
    const p = summary.changePP
    console.log('조건별 ' + summary.perArm + '명 기준 생존율 차이(%p)')
    console.table({
      '수원 정보만': p.informationVsNone, '물자 지원만': p.aidVsNone, '두 가지 모두': p.bothVsNone,
      '정보 공유에 물자 지원 추가': p.addAidToInformation, '물자 지원에 정보 공유 추가': p.addInformationToAid,
    })
  }
}
