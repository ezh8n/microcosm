import { expect, test } from 'vitest'
import { calendar } from '../src/engine/clock.ts'

test('15분 간격과 자정 경계', () => {
  expect(calendar(0)).toEqual({ year: 1, season: '봄', day: 1, time: '08:00' })
  expect(calendar(63).time).toBe('23:45')
  expect(calendar(64)).toMatchObject({ day: 2, time: '00:00' })
})

test('계절과 해가 자정에 교체된다', () => {
  expect(calendar(96 * 15 - 32)).toMatchObject({ season: '여름', day: 1 })
  expect(calendar(96 * 60 - 33)).toMatchObject({ season: '겨울', day: 15 })
  expect(calendar(96 * 60 - 32)).toMatchObject({ year: 2, season: '봄', day: 1 })
})
