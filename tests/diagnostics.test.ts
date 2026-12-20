import { describe, expect, it } from 'vitest'
import { options, run, sample } from '../scripts/experiment.ts'
import { createWorld } from '../src/engine/index.ts'
import { CAPACITY } from '../src/engine/rules.ts'
import { DAYS_PER_SEASON, TICKS_PER_DAY } from '../src/engine/types.ts'

describe('장기 실험', () => {
  it('여러 시드와 연 단위를 해석하고 모호한 입력을 거부한다', () => {
    expect(options(['--seeds', '가, 나', '--years', '3'])).toMatchObject({
      seeds: ['가', '나'], population: 30, ticks: 3 * 4 * DAYS_PER_SEASON * TICKS_PER_DAY,
    })
    expect(() => options(['--years', '1', '--ticks', '1'])).toThrow()
    expect(() => options(['--population', '1001'])).toThrow()
    expect(() => options(['--ticks', '0'])).toThrow()
  })

  it('마지막 부분 일자까지 같은 시드의 결과를 재현한다', () => {
    const ticks = TICKS_PER_DAY * 2 + 1
    const { timing, ...result } = run('모래', 30, ticks)
    expect(result.ticks).toBe(ticks)
    expect(result.totals.steps).toBeGreaterThan(0)
    expect(result.waterInSightAtStart.count).toBeGreaterThan(0)
    expect(result.waterInSightAtStart.survived).toBeLessThanOrEqual(result.last.alive)
    expect(timing.stepMs).toBeGreaterThan(0)
    expect(run('모래', 30, ticks)).toMatchObject(result)
  })

  it('사망자의 소지품을 포함하고 자원 수지와 소지 한도를 확인한다', () => {
    const world = createWorld('검사')
    const initial = sample(world)
    const i = world.amount.findIndex(n => n > 0)
    world.amount[i]--
    expect(() => sample(world, initial)).toThrow('지도 수지 불일치')
    world.amount[i]++
    Object.assign(world.residents[0], { health: 0, thirst: 100, action: 'dead' })
    expect(sample(world, initial)).toMatchObject({ alive: 29, dehydratedAtDeath: 1 })
    world.residents[0].inventory.food = CAPACITY.food + 1
    expect(() => sample(world, initial)).toThrow('소지량 오류')
  })
})
