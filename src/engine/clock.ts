import { DAYS_PER_SEASON, TICKS_PER_DAY } from './types.ts'

const seasons = ['봄', '여름', '가을', '겨울'] as const
const pad = (n: number) => String(n).padStart(2, '0')

export function calendar(tick: number) {
  const elapsed = tick + TICKS_PER_DAY / 3
  const days = Math.floor(elapsed / TICKS_PER_DAY)
  const minutes = (elapsed % TICKS_PER_DAY) * 1440 / TICKS_PER_DAY
  return {
    year: Math.floor(days / (DAYS_PER_SEASON * seasons.length)) + 1,
    season: seasons[Math.floor(days / DAYS_PER_SEASON) % seasons.length],
    day: (days % DAYS_PER_SEASON) + 1,
    time: pad(Math.floor(minutes / 60)) + ':' + pad(minutes % 60),
  }
}
