import { Resource, TICKS_PER_DAY, type House, type Resident, type World } from './types.ts'
import { CAPACITY, distance, point, tile, VISION } from './rules.ts'
import { route, type SpatialIndex } from './spatial.ts'
import { unsafe } from './response.ts'
import { mark } from './continuity.ts'

export const WELL_CAPACITY = 8
interface Well {
  house: number
  builder: number
  built: number
  clean: number
  raw: number
  caughtDay: number
}

export interface Works {
  wells: Well[]
  lastDay: number
  groundwater: number
  rain: number
  filtered: number
  drawn: number
  lost: number
}

export const createWorks = (): Works => ({
  wells: [], lastDay: 0, groundwater: 0, rain: 0, filtered: 0, drawn: 0, lost: 0,
})

const day = (tick: number) => Math.floor((tick + 32) / TICKS_PER_DAY)
const count = (n: number) => Number.isSafeInteger(n) && n >= 0
const usable = (h: House) => (h.integrity ?? 100) > 25
const space = (well: Well) => WELL_CAPACITY - well.clean - well.raw

export function validWorks(w: World): boolean {
  if (!w.continuity) return true
  const { works: s, options, counts } = w.continuity
  if (!s || !Array.isArray(s.wells) || s.wells.length > w.houses.length ||
      ![s.groundwater,s.rain,s.filtered,s.drawn,s.lost,s.lastDay].every(count) ||
      s.lastDay > day(w.tick) || s.filtered > s.rain || !count(s.groundwater+s.rain) ||
      s.wells.length > counts.well || s.rain < counts.rain || s.rain > 4*counts.rain ||
      s.filtered < counts.filter || s.filtered > 4*counts.filter ||
      w.totals.consumed.wood < 2*counts.well + counts.filter || w.totals.consumed.stone < counts.well ||
      s.groundwater > 3*counts.well*s.lastDay) return false
  if (!options.waterworks) return !s.wells.length && !s.lastDay && !s.groundwater &&
    !s.rain && !s.drawn && !s.lost && !counts.well
  const ids = new Set<number>()
  let raw = 0, clean = 0
  for (const well of s.wells) {
    if (!well || ![well.house,well.builder,well.built,well.clean,well.raw,well.caughtDay].every(count) ||
        !w.houses[well.house-1] || ids.has(well.house) || well.built > w.tick ||
        well.caughtDay > day(w.tick) || well.caughtDay && well.caughtDay < day(well.built) ||
        space(well) < 0) return false
    const builder = w.residents[well.builder-1]
    if (!builder || (builder.life.born ?? 0) > well.built ||
        builder.life.died !== null && builder.life.died < well.built) return false
    ids.add(well.house)
    raw += well.raw
    clean += well.clean
  }
  return raw + s.filtered <= s.rain && clean + s.drawn <= s.groundwater + s.filtered &&
    raw + clean + s.drawn + s.lost === s.groundwater + s.rain
}

// Admit only today's recharge. An old save cannot collect missed days.
export function waterDay(w: World): void {
  if (!w.continuity?.options.waterworks || (w.tick+32)%TICKS_PER_DAY) return
  const s = w.continuity.works, today = day(w.tick)
  if (s.lastDay >= today) return
  s.lastDay = today
  let kept = 0
  for (const well of s.wells) {
    const h = w.houses[well.house-1], i = tile(h)
    if (h.integrity === 0) {
      s.lost += well.clean + well.raw
      continue
    }
    s.wells[kept++] = well
    if (!usable(h) || well.built >= w.tick || w.env.blocked[i] || w.env.danger[i] >= 25 ||
        w.env.pollution[i] || w.temperature < 0 || w.env.moisture < 10) continue
    const flow = Math.min(space(well), w.env.moisture >= 65 ? 3 : w.temperature >= 27 ? 1 : 2)
    well.clean += flow
    s.groundwater += flow
  }
  s.wells.length = kept
}

// Go through the same movement, reservation and arrival checks as normal plans.
// Arriving at a house grants nothing. Stock and conditions are checked again.
function travel(w: World, p: Resident, index: SpatialIndex, target: number, reason: string,
                goal: 'gather' | 'explore' = 'explore') {
  if (target < 0 || unsafe(w,p,target)) return false
  const path = route(w,p,target)
  if (!path) return false
  p.plan = {goal,target,route:path}
  index.reservations[target]++
  p.action = 'move'
  p.reason = reason
  p.mind.influence = null
  return true
}

export function waterAction(w: World, p: Resident, index: SpatialIndex): boolean {
  if (!w.continuity?.options.waterworks || p.plan || p.action === 'dead' || p.age < 2) return false
  const s = w.continuity.works, inv = p.inventory
  if (inv.water && p.thirst >= 50 || p.hunger >= 52 && (inv.food || p.hunger > p.thirst)) return false
  const record = (kind: 'well'|'rain'|'filter'|'draw', ticks: number, cause: string, result: string) => {
    p.action = kind === 'well' ? 'build' : 'gather'
    p.until = w.tick + ticks
    p.reason = cause + ' ' + result
    p.mind.influence = null
    mark(w,kind,p,null,cause,result)
    return true
  }

  if (!inv.water && s.wells.length) {
    const wells = index.nearby(p).filter(usable).sort((a,b) => distance(p,a)-distance(p,b) || a.id-b.id)
    for (const h of wells) {
      const well = s.wells.find(q => q.house === h.id)
      const i = tile(h)
      if (!well || unsafe(w,p,i) || w.env.pollution[i]) continue
      if (well.clean) {
        if (i !== tile(p)) {
          if (p.fatigue >= 75 && p.thirst < 65) break
          const bank = index.nearest(w,p,Resource.Water)
          if (bank >= 0 && distance(p,point(bank)) < distance(p,h) && route(w,p,bank)) break
          if (travel(w,p,index,i,'물통이 비어 가까운 '+h.id+'번 오두막 우물로 갑니다.')) return true
          continue
        }
        const amount = Math.min(2,well.clean,CAPACITY.water-inv.water)
        well.clean -= amount
        s.drawn += amount
        inv.water += amount
        p.mind.firstDrinkableTick ??= w.tick
        return record('draw',4,'물통이 비었습니다.',h.id+'번 우물에서 물 '+amount+'개를 길었습니다.')
      }
      if (i === tile(p) && well.raw && inv.wood && p.age >= 12) {
        return boil(well)
      }
    }
  }

  function boil(well: Well) {
    const amount = Math.min(4,well.raw)
    inv.wood--
    w.totals.consumed.wood++
    well.raw -= amount
    well.clean += amount
    s.filtered += amount
    return record('filter',5,'우물에 마실 물이 부족합니다.','목재 한 개로 빗물 '+amount+'개를 끓였습니다.')
  }

  if (!p.home || p.age < 12 || !inv.water || p.hunger >= 47 || p.thirst >= 45 || p.fatigue >= 52) return false
  const home = w.houses[p.home-1], here = tile(home)
  if (!usable(home) || distance(p,home) > VISION || unsafe(w,p,here) || w.env.pollution[here]) return false
  const well = s.wells.find(q => q.house === home.id)
  if (well) {
    if (here === tile(p) && w.weather === '비' && space(well) && well.caughtDay < day(w.tick)) {
      const amount = Math.min(4,space(well))
      well.raw += amount
      well.caughtDay = day(w.tick)
      s.rain += amount
      return record('rain',3,'비가 내려 저장통을 펼쳤습니다.','끓여야 할 빗물 '+amount+'개를 모았습니다.')
    }
    if (!well.raw || well.clean > 3) return false
    if (inv.wood) return here === tile(p) ? boil(well) :
      travel(w,p,index,here,'마실 물을 마련하려고 집에 모은 빗물을 끓이러 갑니다.')
  }
  if (!inv.food) return false
  if (inv.wood < (well ? 1 : 2)) {
    return travel(w,p,index,index.nearest(w,p,Resource.Wood),
      well ? '빗물을 끓일 장작을 구합니다.' : '우물 덮개와 빗물통에 쓸 목재를 구합니다.','gather')
  }
  if (!inv.stone) return travel(w,p,index,index.nearest(w,p,Resource.Stone),'우물 벽을 쌓을 돌을 구합니다.','gather')
  if (here !== tile(p)) return travel(w,p,index,here,'자재가 모여 집에 우물을 파러 갑니다.')
  inv.wood -= 2
  inv.stone--
  w.totals.consumed.wood += 2
  w.totals.consumed.stone++
  s.wells.push({house:home.id,builder:p.id,built:w.tick,clean:0,raw:0,caughtDay:0})
  return record('well',8,'집 가까이에 마실 물을 마련합니다.','목재 두 개와 돌 한 개로 우물과 빗물통을 만들었습니다.')
}
