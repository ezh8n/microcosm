import { Resource, Terrain, SIZE, type Goal, type House, type Resident, type World } from './types.ts'
import { BEDS, CAPACITY, VISION, distance, point, tile, walkable } from './rules.ts'
import { random } from './random.ts'
import { route, type SpatialIndex } from './spatial.ts'
import { unsafe } from './response.ts'
import { winter } from './economy.ts'
import { PANTRY_CAP, specialty } from './wealth.ts'
import { practiceBonus } from './practices.ts'
import { visitGoal } from './provisions.ts'
import { probes } from './probes.ts'
import { bondTo, observe } from './social.ts'

interface Option {
  goal: Goal | 'eat' | 'drink'
  target: number
  utility: number
  reason: string
  influence?: number
}

export type Policy = (w: World, p: Resident, index: SpatialIndex) => Option & { route: number[] }

export function buildable(w: World, i: number, nearby: House[]) {
  if (w.env.blocked[i] || w.terrain[i] !== Terrain.Plain || w.resource[i]) return false
  if (nearby.some(h => distance(h, point(i)) < 6)) return false
  for (let j = -2; j <= 1; j++) {
    for (let k = -1; k <= 1; k++) {
      const terrain = w.terrain[i + j * SIZE + k]
      if (terrain !== Terrain.Plain && terrain !== Terrain.Forest) return false
    }
  }
  return true
}

function findSite(w: World, p: Resident, index: SpatialIndex, houses: House[]) {
  const stream = w.social.options.legacy ? w : p.mind
  const spring = index.nearest(w, p, Resource.Water)
  if (spring === -1) return -1
  for (let i = 0; i < 18; i++) {
    const id = tile(p) + Math.floor(random(stream) * 13) - 6 + (Math.floor(random(stream) * 13) - 6) * SIZE
    if (!index.reservations[id] && distance(point(id), point(spring)) <= 12 && !unsafe(w,p,id) && buildable(w, id, houses)) return id
  }
  return -1
}

function explore(w: World, p: Resident, index: SpatialIndex) {
  const stream = w.social.options.legacy ? w : p.mind
  const home = p.home === null ? null : w.houses[p.home - 1]
  const lost = p.inventory.water === 0 && p.thirst > 52
  const hungry = p.inventory.food === 0 && p.hunger > 50
  const anchor = lost && p.spring !== null ? point(p.spring) : home
    ?? index.nearby(p).sort((a, b) => distance(a, p) - distance(b, p))[0]
  let score = -Infinity, best = tile(p)
  for (let i = 0; i < 6; i++) {
    const dx = Math.floor(random(stream) * 15) - 7, dy = Math.floor(random(stream) * 15) - 7
    const candidate = tile(p) + dx + dy * SIZE
    if (!walkable(w.terrain[candidate]) || index.count(candidate) || index.reservations[candidate]) continue
    const pull = anchor && (!hungry || lost) ? Math.max(0, distance(anchor, point(candidate)) - (lost ? 1 : 8)) : 0
    const rank = random(stream) * 4 + Math.max(Math.abs(dx), Math.abs(dy)) * .35 - pull
    if (rank > score) {
      best = candidate
      score = rank
    }
  }
  return {
    goal: 'explore' as const, target: best, utility: 18,
    reason: lost ? '물통이 비어 마실 물을 찾습니다.' : hungry ? '먹을 것이 떨어져 새로운 채집지를 찾습니다.'
      : !home ? '물과 건축 자재가 가까운 정착지를 찾습니다.' : '여유가 있어 집 근처의 숲과 들을 둘러봅니다.',
  }
}

// Weigh current needs against the cost of travel and the value of future provisions.
// Candidates are local observations except for the agent's own home and remembered water.
export const decide: Policy = (w, p, index) => {
  const here = tile(p), inv = p.inventory
  const options: Option[] = []
  const add = (goal: Option['goal'], target: number, score: number, reason: string, influence?: number) => {
    if (target === -1) return
    const d = distance(p, point(target))
    const skill = practiceBonus(w,p,goal,target)
    const utility = score - d * .65 + (skill?.value??0)
    if(skill)reason+=' '+skill.reason
    if (utility > 18 && d <= VISION) options.push({ goal, target, utility, reason, influence })
  }
  if (inv.food && p.hunger >= 52) add('eat', here, 30 + p.hunger * 1.5, '허기가 져서 챙겨 둔 열매를 먹습니다.')
  if (inv.water && p.thirst >= 50) add('drink', here, 30 + p.thirst * 1.5, '갈증을 달래려고 물통을 꺼냈습니다.')
  if (p.fatigue >= 52) {
    const home = p.home && w.houses[p.home - 1]
    if (home && distance(p, home) <= VISION && p.fatigue < 82) {
      add('rest', tile(home), 15 + p.fatigue, '피곤해져서 편히 쉴 수 있는 집으로 돌아갑니다.')
    }
    add('rest', here, p.fatigue, '기운이 떨어져 잠시 걸음을 멈추고 쉽니다.')
  }
  if (inv.water <= 1) {
    const spring = index.nearest(w, p, Resource.Water)
    probes.get(w)?.onWater?.(p,'scan',spring)
    if (w.social.options.legacy) {
      if (spring !== -1) p.spring = spring
    } else observe(w,p,spring)
    add('gather', spring, inv.water ? 24 : 42 + p.thirst * 1.25,
      inv.water ? '다음 이동을 앞두고 물을 채웁니다.' : '마실 물이 떨어져 강가로 갑니다.')
    const { tip, traits } = p.mind
    if (w.social.options.information && spring < 0 && tip && w.tick-tip.observed<=192) {
      // Aim toward a reported point in short local legs. Never query its distant stock.
      const q = point(tip.tile), d = distance(p,q)
      const trust = bondTo(p,tip.from)?.trust ?? 0
      const value = 12 + p.thirst*.8 + tip.confidence*.32 + trust*.32 + (traits.risk-traits.caution)*.18
      for (let stride=7; stride>=1; stride--) {
        const waypoint = tile({x: p.x+Math.round((q.x-p.x)*stride/d), y: p.y+Math.round((q.y-p.y)*stride/d)})
        if (!walkable(w.terrain[waypoint])) continue
        const name = w.residents[tip.from-1].name
        add('explore',waypoint,value,name+'에게 들은 수원 쪽으로 갑니다. 확신도 '+tip.confidence+'%',tip.event)
        break
      }
    }
  }
  if (inv.food <= 1) {
    add('gather', index.nearest(w, p, Resource.Food), inv.food ? 24 : 42 + p.hunger * 1.25,
      inv.food ? '끼니를 미리 마련하려고 열매를 땁니다.' : '먹을 것이 떨어져 열매를 찾았습니다.')
  }
  const policy=w.social.options
  const job=policy.skills ? specialty(p) : null
  if (p.home && p.age>=12) {
    const house=tile(w.houses[p.home-1]), cold=winter(w.tick)
    if (policy.stockpile && p.account.pantry && !probes.get(w)?.lockPantry && inv.food<=1 &&
        (cold || (!inv.food && p.hunger>=65))) {
      add('withdraw',house,inv.food ? 32 : 63+1.25*p.hunger,'집에 보관한 열매를 꺼내러 갑니다.')
    }
    if (policy.stockpile && !cold && p.account.pantry<PANTRY_CAP && p.hunger<60) {
      // Set aside surplus while local food is available. A free meal is not created at home.
      if (inv.food>=3) add('store',house,37,'겨울을 앞두고 여분의 열매를 집에 보관합니다.')
      if (inv.food===2 && p.thirst<65 && inv.water) {
        const harvest=index.nearest(w,p,Resource.Food)
        if (harvest>=0 && w.amount[harvest]>=2) {
          add('gather',harvest,26+p.mind.traits.caution*.04,'비축할 몫을 마련하려고 열매가 넉넉한 곳을 찾았습니다.')
        }
      }
    }
    if (policy.barter && job && (job==='food' || job==='water') && inv[job]===2 &&
        p.hunger<55 && p.thirst<55 && inv.food && inv.water) {
      const source=index.nearest(w,p,job==='food'?Resource.Food:Resource.Water)
      if (source>=0 && w.amount[source]>=3 && distance(p,point(source))<=5)
        add('gather',source,23,'익숙한 채집지에서 이웃과 바꿀 여분을 마련합니다.')
    }
  }
  if (p.home === null && p.age>=12) {
    const nearby = index.nearby(p)
    for (const h of nearby) {
      if ((h.integrity??100)<=25 || unsafe(w,p,tile(h))) continue
      if ((index.occupants.get(h.id) ?? 0) + index.reservations[tile(h)] < BEDS) {
        add('settle', tile(h), 46, '쉴 자리가 남아 있는 오두막을 발견했습니다.')
      }
    }
    if (inv.wood < CAPACITY.wood) {
      add('gather', index.nearest(w, p, Resource.Wood), 35, '집의 기둥과 지붕을 만들 나무가 필요합니다.')
    }
    if (inv.stone < CAPACITY.stone) {
      add('gather', index.nearest(w, p, Resource.Stone), 35, '집의 기초를 놓을 돌을 구합니다.')
    }
    if (inv.wood >= CAPACITY.wood && inv.stone >= CAPACITY.stone) {
      add('build', findSite(w, p, index, nearby), 40, '자재가 모여 물이 가까운 평지에 집을 짓습니다.')
    }
  }
  if(p.group) {
    const stop=visitGoal(w,p)
    if(stop)add('explore',stop.target,stop.value,stop.reason)
  }
  options.sort((a, b) => b.utility - a.utility)
  for (const choice of options) {
    const path = route(w, p, choice.target)
    if (choice.goal==='gather' && w.resource[choice.target]===Resource.Water)
      probes.get(w)?.onWater?.(p,path?'path':'noPath',choice.target)
    if (path) return { ...choice, route: path }
  }
  const fallback = explore(w, p, index)
  return { ...fallback, route: route(w, p, fallback.target) ?? [] }
}
