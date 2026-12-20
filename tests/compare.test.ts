import { describe, expect, it } from 'vitest'
import { createWorld } from '../src/engine/index.ts'
import { TICKS_PER_DAY } from '../src/engine/types.ts'
import { compare, comparisonOptions, differences, summarize } from '../scripts/compare.ts'
import { options, sample, socialMeasures } from '../scripts/experiment.ts'

describe('정보 공유 × 물자 지원 대조 실험', () => {
  it('중복 시드로 한 지형이 과대 반영되지 않게 한다', () => {
    expect(comparisonOptions([]).seeds).toHaveLength(5)
    expect(comparisonOptions(['--seeds', '해솔섬, 바람골']).seeds).toEqual(['해솔섬', '바람골'])
    expect(() => comparisonOptions(['--seeds', '해솔섬, 해솔섬'])).toThrow()
    expect(() => comparisonOptions(['--seeds', '해솔섬,'])).toThrow()
    expect(options(['--legacy']).legacy).toBe(true)
  })

  it('공동 변화와 추가 변화를 반올림 전 인원으로 계산한다', () => {
    expect(differences({ none: 150, information: 210, aid: 163, both: 201 }, 1000)).toEqual({
      informationVsNone: 6, aidVsNone: 1.3, bothVsNone: 5.1, addAidToInformation: -0.9,
      addInformationToAid: 3.8, interaction: -2.2,
    })
  })

  it('간접 정보, 직접 발견, 직접 채집을 분리하고 미발견과 사망을 누락하지 않는다', () => {
    const world = createWorld('시각', 3)
    const [a, b, c] = world.residents
    Object.assign(a.mind, { firstTipTick: 8, firstWaterTick: null, firstContactTick: 7, firstDrinkableTick: null })
    Object.assign(b.mind, { firstTipTick: 9, firstWaterTick: 9, firstContactTick: 8, firstDrinkableTick: 11 })
    Object.assign(c.mind, { firstTipTick: null, firstWaterTick: 128, firstContactTick: null, firstDrinkableTick: null })
    c.health = 0
    expect(socialMeasures(world)).toMatchObject({
      firstSight: { count: 2, byDayOne: 1, medianTick: 68.5 },
      firstCollection: { count: 1, byDayOne: 1, medianTick: 11 },
      tipRecipients: 2, tipBeforeSight: 1, noContact: 1,
    })
  })

  it('보답을 지원량에 중복 합산하지 않고 요청 취소와 전달 지연을 허용한다', () => {
    const world = createWorld('거래', 2)
    const c = world.social.counters
    Object.assign(c, { requested: 5, food: 1, water: 1, repaid: 2, refused: 1, shared: 2, verified: 1 })
    expect(() => sample(world)).not.toThrow()
    c.repaid++
    expect(() => sample(world)).toThrow('사회 활동 수지')
    c.repaid = 0
    c.verified = 3
    expect(() => sample(world)).toThrow('사회 활동 수지')
  })

  it('같은 세계로 4조건을 반복하고 시드마다 같은 가중치를 준다', () => {
    const population = 35
    const trial = compare('봄비', population, TICKS_PER_DAY * 2 + 1)
    const { none, aid, information, both } = trial.results
    expect(none.shared + none.food + none.water + information.requested + aid.shared).toBe(0)
    expect(information.visibleWater.count).toBe(none.visibleWater.count)
    expect(aid.visibleWater.count).toBe(both.visibleWater.count)
    expect(none.checkpoints[2]).toBeGreaterThanOrEqual(none.alive)
    expect(compare('봄비', population, TICKS_PER_DAY * 2 + 1)).toEqual(trial)
    const other = compare('봄볕', population, TICKS_PER_DAY * 2 + 1)
    const totals = summarize([trial, other], population)
    expect(totals.perArm).toBe(70)
    expect(totals.survivors.both).toBe(both.alive + other.results.both.alive)
  })
})
