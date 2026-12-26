import { Resource, TICKS_PER_YEAR, DAYS_PER_SEASON, SIZE, Terrain, TICKS_PER_DAY,
  type House, type Item, type Resident, type World } from './types.ts'
import { CAPACITY, ITEMS, ITEM_LABELS, RESOURCE_MAX, BEDS, tile } from './rules.ts'
import { nameObservation, languageStep } from './language.ts'
import { practiceStep, practiceSuccess } from './practices.ts'
import { leaveOnDeath, politicsStep } from './politics.ts'
import { provisionStep } from './provisions.ts'
import { decide, buildable } from './decide.ts'
import { environmentalDraw, random } from './random.ts'
import { closeYear } from './chronicle.ts'
import { mark } from './continuity.ts'
import { familyCare,familyAction } from './kinship.ts'
import { waterDay,waterAction } from './waterworks.ts'
import { createLog } from './history.ts'
import { compete, observe, socialStep } from './social.ts'
import { indexFor, type SpatialIndex } from './spatial.ts'
import { birthday, endLife, familyStep, record, teach, tend } from './life.ts'
import { economyStep, harvestDelay, inherit, visitPantry } from './economy.ts'
import { animalStep } from './animals.ts'
import { disasterStep,growthFactor } from './disasters.ts'
import { respond,responseStep,unsafe } from './response.ts'
import { hazardLabels } from './ecology.ts'
import { skill } from './wealth.ts'
import { probes } from './probes.ts'

const dayOf = (tick: number) => Math.floor((tick + 32) / TICKS_PER_DAY)
const season = (tick: number) => Math.floor(dayOf(tick) / DAYS_PER_SEASON) % 4

function environment(w: World, key: number) {
  return w.social.options.legacy ? random(w) : environmentalDraw(w.social.climate,w.tick,key)
}

function midnight(w: World) {
  const current = season(w.tick), day = dayOf(w.tick)
  const centre = { x: SIZE / 2, y: SIZE / 2 }
  if (day % (DAYS_PER_SEASON * 4) === 0) {
    for (const p of w.residents) if (p.health > 0 && p.life.born===null) birthday(w,p)
  }
  const old = w.weather, sky = environment(w,-1)
  w.weather = sky < .55 ? '맑음' : sky < .8 ? '흐림' : current === 3 ? '눈' : '비'
  w.temperature = [17, 27, 14, 1][current] + Math.floor(environment(w,-2) * 9) - 4 - (sky >= .8 ? 3 : 0)
  if (day % DAYS_PER_SEASON === 0) {
    createLog(w, 'season', centre, [], ['봄이', '여름이', '가을이', '겨울이'][current] + ' 찾아왔습니다.',
      '열다섯 날이 지나 계절이 바뀌었습니다.', '기온과 열매가 자라는 속도가 바뀌었습니다.')
  } else if (old !== w.weather && sky >= .8) {
    createLog(w, 'weather', centre, [], current === 3 ? '섬에 눈이 내립니다.' : '섬에 비가 내립니다.',
      '오늘의 기온은 ' + w.temperature + '°C입니다.', '강가의 물이 더 빨리 차오릅니다.')
  }
}

// Only revisit partially consumed sources. A finite deposit is never put on the queue.
function regrow(w: World) {
  const wet = w.weather === '비' || w.weather === '눈'
  const growth = [.3, .27, .38, .1][season(w.tick)] + (wet ? .08 : 0)
  const probe = probes.get(w)
  let remaining = 0
  for (const i of w.depleted) {
    const kind = w.resource[i]
    const factor=growthFactor(w,i)
    const rate=(kind===Resource.Water ? (wet?6:3) : kind===Resource.Food ? growth : .06)*factor
    const delta=Math.floor(rate)+Number(rate%1>0 && environment(w,i)<rate%1)
    const extra = kind === Resource.Water ? probe?.doubleWater : kind === Resource.Food && probe?.doubleFood
    const restored = Math.min(extra ? 2*delta : delta, RESOURCE_MAX[kind] - w.amount[i])
    w.amount[i] += restored
    w.totals.regrown[ITEMS[kind - 1]] += restored
    if (w.amount[i] < RESOURCE_MAX[kind]) w.depleted[remaining++] = i
  }
  w.depleted.length = remaining
}

function cancelPlan(p: Resident, index: SpatialIndex) {
  if (p.plan) index.reservations[p.plan.target]--
  p.plan = null
}

function survive(w: World, p: Resident, index: SpatialIndex) {
  const generations = w.social.options.generations
  if (generations && p.life.born!==null && (w.tick-p.life.born)%TICKS_PER_YEAR===0) birthday(w,p)
  const old = generations && p.age>=p.life.lifespan
  const factor = !generations ? 1 : p.age<2 ? .4 : p.age<12 ? .72 : p.age>=65 ? 1.08 : 1
  const resting = p.action === 'rest'
  p.hunger = Math.min(100, p.hunger + factor * (resting ? .55 : .85) + (w.temperature < 5 && !p.home ? .2 : 0))
  p.thirst = Math.min(100, p.thirst + factor * (resting ? .72 : 1.06) + (w.temperature >= 27 ? .2 : 0))
  p.fatigue = Math.min(100, Math.max(0, p.fatigue + (resting ? -6 : .86)))
  if (p.hunger >= 100 || p.thirst >= 100) {
    p.health = Math.max(0, p.health - (p.thirst >= 100 ? 1.6 : 1))
  } else if (p.hunger < 65 && p.thirst < 65) {
    p.health = Math.min(100, p.health + (resting ? .45 : .08))
  }
  const fatal=p.safety.fatal
  if (old || fatal) p.health=0
  if (p.health > 0) return true
  probes.get(w)?.onWater?.(p,'death',-1)
  p.action = 'dead'
  p.reason = old ? '노쇠로 삶을 마쳤습니다.' : p.thirst >= 100 ? '물을 구하지 못해 탈수로 숨졌습니다.' : '먹을 것을 구하지 못해 굶주림으로 숨졌습니다.'
  if(w.civic.options.politics && !old && p.thirst>=100 && p.inventory.water>0)
    p.reason='물 '+p.inventory.water+'개가 남았지만 마시기 전에 탈수로 숨졌습니다.'
  if(fatal) p.reason=(fatal==='bear'?'곰의 공격':hazardLabels[fatal])+'으로 입은 피해로 숨졌습니다.'
  cancelPlan(p, index)
  index.remove(p)
  if (p.home) {
    index.occupants.set(p.home, index.occupants.get(p.home)! - 1)
    const home = w.houses[p.home - 1]
    if (home.owner === p.id) home.owner = null
  }
  const event=createLog(w, 'death', p, [p.id], p.name + '의 삶이 끝났습니다.', p.reason, '섬의 주민이 한 명 줄었습니다.')
  inherit(w,p)
  endLife(w,p,event,fatal ? fatal==='bear'?'bear':'disaster' : old ? 'age' : p.thirst>=100 ? 'thirst':'hunger')
  if(p.group)leaveOnDeath(w,p)
  return false
}

function firstHarvest(w: World, item: Item) {
  const day = dayOf(w.tick)
  for (let j = w.events.length - 1; j >= 0; j--) {
    const e = w.events[j]
    if (dayOf(e.tick) !== day) break
    if (e.resource === item) return false
  }
  return true
}

function gather(w: World, p: Resident) {
  const i = tile(p), kind = w.resource[i], item = ITEMS[kind - 1]
  if (w.env.blocked[i] || kind===Resource.Water && w.env.pollution[i]) {
    if (kind===Resource.Water) probes.get(w)?.onWater?.(p,w.env.blocked[i]?'blocked':'polluted',i)
    p.reason='재해로 채집하기 어려워 다른 곳을 찾습니다.'
    return
  }
  const count = Math.min(w.amount[i], CAPACITY[item] - p.inventory[item], 2)
  if (!count) {
    if (kind===Resource.Water) probes.get(w)?.onWater?.(p,w.amount[i]?'full':'empty',i)
    p.reason = '다른 주민이 먼저 채집해 새 장소를 찾습니다.'
    p.action = 'explore'
    return
  }
  if (kind !== Resource.Stone && w.amount[i] === RESOURCE_MAX[kind]) w.depleted.push(i)
  probes.get(w)?.onGather?.(p,i,count)
  w.amount[i] -= count
  p.inventory[item] += count
  p.action = 'gather'
  if (w.social.options.skills) {
    p.account.harvested[item]+=count
    p.until+=harvestDelay(p,item,skill(p,item))
  } else p.until+=4
  if (kind === Resource.Water) {
    p.spring = i
    p.mind.firstDrinkableTick ??= w.tick
    if (!w.social.options.legacy) observe(w,p,i)
    if (p.life.children.length) teach(w,p,i)
  }
  // Retain the first harvest of each material per day, not every pick.
  const label = ITEM_LABELS[kind - 1]
  if (firstHarvest(w, item)) {
    createLog(w, 'gather', p, [p.id], p.name + '의 ' + label + ' 채집', p.reason,
      label + ' ' + count + '단위를 챙겼습니다.', item)
  }
  w.totals.gathered[item] += count
  nameObservation(w,p,item)
  practiceSuccess(w,p,item)
}

function settle(p: Resident, h: House, index: SpatialIndex) {
  p.home = h.id
  h.owner ??= p.id
  index.occupants.set(h.id, (index.occupants.get(h.id) ?? 0) + 1)
}

function arrive(w: World, p: Resident, index: SpatialIndex) {
  const { goal, target } = p.plan!
  cancelPlan(p, index)
  p.action = 'explore'
  if (goal === 'store' || goal==='withdraw') {
    const ok=visitPantry(w,p,index)
    p.reason=ok ? p.account.last!.reason : '이동 중 비축 조건이 달라져 다음 행동을 고릅니다.'
    p.until++
  }
  if (goal === 'gather') gather(w, p)
  if (goal === 'rest') {
    p.action = 'rest'
    p.until += Math.ceil(p.fatigue / 6)
    if (p.home && tile(w.houses[p.home - 1]) === target) {
      p.reason = '집에 돌아와 기운을 회복합니다.'
      visitPantry(w,p,index)
    }
  }
  if (goal === 'settle') {
    const h = index.nearby(p).find(h => tile(h) === target)
    if (!h || (h.integrity??100)<=25 || unsafe(w,p,target) || (index.occupants.get(h.id) ?? 0) >= BEDS) {
      compete(w,p,target,index,true)
      return
    }
    settle(p, h, index)
    nameObservation(w,p,'home')
    p.reason = '빈자리를 찾아 이곳에 짐을 풀었습니다.'
    const reason = '강가에서 쉴 자리가 남은 오두막을 찾았습니다.'
    const event = h.owner === p.id ? createLog(w,'other',p,[p.id],p.name+'의 첫 보금자리',
      reason,'이제 피곤할 때 집에 돌아와 쉴 수 있습니다.') : null
    record(w,p,'home',event,[p.id],h.id+'번 오두막에 정착했습니다.',reason)
  }
  if (goal === 'build') {
    // A pending barter or a changed stock can invalidate an old construction plan.
    if (p.inventory.wood<CAPACITY.wood || p.inventory.stone<CAPACITY.stone ||
        unsafe(w,p,target) || !buildable(w, target, index.nearby(p))) return
    for (const item of ['wood', 'stone'] as const) {
      p.inventory[item] -= CAPACITY[item]
      w.totals.consumed[item] += CAPACITY[item]
    }
    const h = { id: w.houses.length + 1, owner: p.id, x: p.x, y: p.y }
    w.houses.push(h)
    index.register(h)
    settle(p, h, index)
    nameObservation(w,p,'home')
    p.action = 'build'
    p.until += 7
    const event=createLog(w, 'build', p, [p.id], p.name + '의 새 오두막이 세워졌습니다.', p.reason,
      '목재 4단위와 돌 2단위로 세 명이 쉴 공간을 마련했습니다.')
    record(w,p,'home',event,[p.id],h.id+'번 오두막을 지었습니다.',p.reason)
  }
}

function act(w: World, p: Resident, index: SpatialIndex) {
  if (p.action === 'dead') return
  const responding=(w.env.next>1 || w.fauna.animals.length>0) && respond(w,p,index)
  // In continuity mode or a headless counterfactual, consume a real
  // unit before the survival check on an otherwise occupied tick.
  if ((responding || w.tick<p.until) && p.thirst>=95 && p.inventory.water && !p.safety.fatal &&
      (w.continuity?.options.emergency||probes.get(w)?.emergencyDrink)) {
    if(w.continuity?.options.emergency)mark(w,'emergency',p,null,
      (responding?'위험 대응':'다른 행동')+' 중 갈증이 95 이상입니다.','휴대한 물 한 개를 마시고 갈증을 50 낮췄습니다.')
    probes.get(w)?.onWater?.(p,'drink',-1)
    p.inventory.water--
    p.thirst-=50
    w.totals.consumed.water++
  }
  if (!survive(w,p,index)) return
  if (responding) {
    if (p.inventory.water && p.thirst>=50) probes.get(w)?.onWaterDelay?.(p,'response')
    return
  }
  const carried = p.age<12 && p.life.parents.length && (familyCare(w,p,index)||tend(w,p,index))
  if (p.age<2 && p.life.parents.length) {
    cancelPlan(p,index)
    if (p.inventory.water && p.thirst>=50 || p.inventory.food && p.hunger>=52) {
      const water=p.inventory.water && p.thirst>=50
      const need=water?'thirst':'hunger', item=water?'water':'food'
      if (water) probes.get(w)?.onWater?.(p,'drink',-1)
      p.inventory[item]--
      p[need]-=50
      w.totals.consumed[item]++
      p.action=water?'drink':'eat'
      p.reason=water?'챙겨 준 물을 마십니다.':'가족 곁에서 열매를 먹습니다.'
    } else {
      p.action='rest'
      p.reason=carried ? '아직 어려서 가까운 부모의 품에서 쉽니다.' : '아직 어려서 가까운 이웃의 도움을 기다립니다.'
    }
    return
  }
  if (w.tick < p.until) {
    if (p.inventory.water && p.thirst>=50) probes.get(w)?.onWaterDelay?.(p,'busy')
    return
  }
  if (p.plan?.goal === 'gather' && !w.amount[p.plan.target]) {
    if (w.resource[p.plan.target]===Resource.Water) probes.get(w)?.onWater?.(p,'empty',p.plan.target)
    compete(w,p,p.plan.target,index)
    cancelPlan(p,index)
  }
  if (p.plan && ((p.thirst > 80 && p.inventory.water) || (p.hunger > 80 && p.inventory.food))) cancelPlan(p,index)
  p.until = w.tick + 1
  if (!p.plan) {
    if(w.continuity && (waterAction(w,p,index)||familyAction(w,p,index)))return
    const choice = decide(w, p, index)
    p.reason = choice.reason
    p.mind.influence = choice.influence ?? null
    if (choice.goal === 'eat' || choice.goal === 'drink') {
      const item = choice.goal === 'eat' ? 'food' : 'water'
      if (item==='water') probes.get(w)?.onWater?.(p,'drink',-1)
      const need = choice.goal === 'eat' ? 'hunger' : 'thirst'
      p[need] = Math.max(0, p[need] - 50)
      p.inventory[item]--
      w.totals.consumed[item]++
      p.action = choice.goal
      p.until += 3
      return
    }
    p.plan = { goal: choice.goal, target: choice.target, route: choice.route }
    index.reservations[choice.target]++
  }
  const next = p.plan.route.pop()
  if (next === undefined) return arrive(w, p, index)
  if (w.env.blocked[next] || (next%SIZE!==p.x && Math.floor(next/SIZE)!==p.y &&
      (w.env.blocked[p.y*SIZE+next%SIZE] || w.env.blocked[Math.floor(next/SIZE)*SIZE+p.x]))) {
    if (p.plan.goal==='gather' && w.resource[p.plan.target]===Resource.Water)
      probes.get(w)?.onWater?.(p,'cutOff',p.plan.target)
    cancelPlan(p,index)
    p.reason='길이 막혀 돌아갈 곳을 찾습니다.'
    p.action='explore'
    return
  }
  index.remove(p)
  p.x = next % SIZE
  p.y = Math.floor(next / SIZE)
  index.add(p)
  p.action = p.plan.goal === 'explore' ? 'explore' : 'move'
  p.until += w.terrain[next] === Terrain.Mountain ? 2 : 1
  w.totals.steps++
}

export function step(w: World, ticks = 1): void {
  if (!Number.isSafeInteger(ticks) || ticks < 0) throw new RangeError('진행할 틱 수는 0 이상의 정수여야 합니다.')
  const index = indexFor(w)
  for (let t = 0; t < ticks; t++) {
    w.tick++
    if ((w.tick + 32) % TICKS_PER_YEAR === 0) closeYear(w)
    if ((w.tick + 32) % TICKS_PER_DAY === 0) midnight(w)
    if(w.nature.disasters || w.env.next>1) disasterStep(w)
    if(w.continuity && (w.tick+32)%TICKS_PER_DAY===0)waterDay(w)
    if (w.tick % 24 === 0 && w.depleted.length) regrow(w)
    if(w.fauna.animals.length) animalStep(w,index)
    if(w.env.next>1 || w.fauna.animals.length) responseStep(w,index)
    // Rotate who acts first so contested resources do not always go to low IDs.
    for (let j = 0; j < w.residents.length; j++) {
      act(w, w.residents[(w.tick + j) % w.residents.length], index)
    }
    if (w.social.options.barter || w.economy.pending.length || w.economy.visits.length) economyStep(w,index)
    if (!w.social.options.legacy) socialStep(w,index)
    if (w.social.options.generations) familyStep(w,index)
    if(w.civic.options.politics){
      politicsStep(w,index)
      provisionStep(w)
    }
    if(w.culture.options.language){
      languageStep(w,index)
      practiceStep(w,index)
    }
  }
}
