import { Resource, SIZE, Terrain, type Resident, type World } from './types.ts'
import { RESOURCE_MAX, distance, emptyStock, point, tile } from './rules.ts'
import { random, seedOf } from './random.ts'
import { createCulture, type CultureOptions } from './culture.ts'
import { createCivic, type CivicOptions } from './civic.ts'
import { createFauna } from './fauna.ts'
import { populateAnimals } from './animals.ts'
import { createEnvironment, createRelief, createSafety, settings, type NatureOptions } from './ecology.ts'
import { createEconomy,createAccount } from './wealth.ts'
import { founderLife } from './life.ts'
import { createContinuity,type ContinuityOptions } from './continuity.ts'
import { createLog } from './history.ts'
import { createMind, createSocial } from './mind.ts'
import type { Options } from './types.ts'

const MID = SIZE / 2
const lerp = (a: number, b: number, f: number) => a + (b - a) * f * f * (3 - 2 * f)

// Smooth noise at independent scales for shoreline, elevation and vegetation.
function field(world: World, scale: number) {
  const stride = Math.ceil(SIZE / scale) + 1
  const samples = Float64Array.from({ length: stride ** 2 }, () => random(world))
  return (x: number, y: number) => {
    const u = x / scale, v = y / scale
    const i = Math.floor(u) + Math.floor(v) * stride
    const fx = u % 1
    return lerp(lerp(samples[i], samples[i + 1], fx),
      lerp(samples[i + stride], samples[i + stride + 1], fx), v % 1)
  }
}

function landscape(world: World) {
  const coast = field(world, 23), hills = field(world, 13)
  const forest = field(world, 6), detail = field(world, 3)
  const bend = field(world, 12), width = field(world, 7)
  const side = random(world) < .5 ? -1 : 1
  const phase = random(world) * 6
  const { terrain } = world
  for (let y = 0; y < SIZE; y++) {
    const dy = y - MID
    const river = MID + Math.round(4 * Math.sin(dy / 7 + phase) + (bend(0, y) - .5) * 5)
    const bridge = (dy + 5) % 13 === 0
    const half = 1 + Math.round(width(0, y))
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x
      const dx = x - MID, grain = detail(x, y)
      const shore = 86 + 27 * coast(x, y) + grain * 6 - Math.hypot(dx, dy * 1.05)
      if (shore < 0) terrain[i] = Terrain.Sea
      else if (Math.abs(x - river) <= half) {
        terrain[i] = bridge && shore > 8 ? Terrain.Bridge : Terrain.River
      } else if (shore < 3.5) terrain[i] = Terrain.Beach
      else {
        const central = Math.max(Math.abs(dx), Math.abs(dy)) <= 19
        const mountain = central
          ? Math.min(Math.hypot(dx - side * 16, dy + 9),
            Math.hypot(dx + side * 18, dy - 7)) < 2.5 + grain * 3
          : hills(x, y) * .8 + grain * .2 > .75
        terrain[i] = mountain ? Terrain.Mountain
          : forest(x, y) * .75 + grain * .25 > .62 ? Terrain.Forest : Terrain.Plain
      }
    }
  }
}

function camp(world: World) {
  for (const [dx, dy] of [[-11, -5], [12, -7], [-12, 6], [10, 4]]) {
    const x = MID + dx, y = MID + dy
    world.houses.push({ id: world.houses.length + 1, x, y, owner: null })
    for (let j = y - 2; j <= y + 1; j++) {
      for (let i = x - 1; i <= x + 1; i++) world.terrain[j * SIZE + i] = Terrain.Plain
    }
  }
}

function populateResources(w: World) {
  const { terrain, resource, amount } = w
  for (let i = 0; i < terrain.length; i++) {
    const t = terrain[i]
    if (t !== Terrain.Forest && t !== Terrain.Mountain && t !== Terrain.Plain) continue
    if (w.houses.some(h => tile(h) === i)) continue
    const draw = random(w)
    const bank = terrain[i - 1] === Terrain.River || terrain[i + 1] === Terrain.River
    const type = bank && draw < .52 ? Resource.Water
      : t === Terrain.Mountain && draw < .36 ? Resource.Stone
      : t === Terrain.Forest && draw < .33 ? Resource.Wood
      : draw > .93 ? Resource.Food : Resource.None
    resource[i] = type
    amount[i] = RESOURCE_MAX[type]
  }
}

const names = ('하람 유나 가온 산들 지호 아라 이든 윤슬 라온 소미 도윤 해나 우진 별하 다솔 다온 은결 보라 지우 시온 지안 서우 수현 누리 리아 여울 서진 준서 설하 채원').split(' ')

function spawn(w: World, count: number) {
  const spots: number[] = []
  const radius = Math.max(17, Math.ceil(Math.sqrt(count) * 1.6))
  for (let y = MID - Math.round(radius * .63); y <= MID + Math.round(radius * .63); y++) {
    for (let x = MID - radius; x <= MID + radius; x++) {
      const index = y * SIZE + x
      if (w.terrain[index] === Terrain.Plain && !w.houses.some(h => distance(h, {x,y}) <= 1)) {
        spots.push(index)
      }
    }
  }
  for (let i = 0; i < count; i++) {
    const index = Math.floor(random(w) * spots.length)
    const pos = point(spots[index])
    spots[index] = spots[spots.length - 1]
    spots.pop()
    const inventory = emptyStock()
    inventory.food = Math.floor(random(w) * 3)
    inventory.water = Math.floor(random(w) * 3)
    const p: Omit<Resident, 'life'> = {
      ...pos, group:null,pets:[], safety:createSafety(), account:createAccount(), id: i + 1, name: names[i % names.length] + (i < names.length ? '' : Math.floor(i / names.length) + 1),
      age: 16 + Math.floor(random(w) * 40), health: 100,
      hunger: Math.floor(random(w) * 56), thirst: Math.floor(random(w) * 58), fatigue: Math.floor(random(w) * 55),
      inventory, action: 'explore', reason: '주변에 먹을거리와 쉴 곳이 있는지 살펴봅니다.',
      home: null, until: 0, spring: null, plan: null, mind: createMind(w.seed, i+1),
    }
    w.residents.push({...p,life:founderLife(w.seed,p)})
  }
}

export function createWorld(seed: string, population = 30, options: Partial<Options & NatureOptions & CivicOptions & CultureOptions> & {continuity?:Partial<ContinuityOptions>} = {}): World {
  if (!Number.isInteger(population) || population < 1 || population > 1000) {
    throw new RangeError('초기 주민 수는 1~1000명이어야 합니다.')
  }
  const w: World = {
    nature:settings(options), env:createEnvironment(seedOf('environment:'+seed)), relief:createRelief(),
    culture:createCulture(seed,population,{...options,language:options.language===undefined?
      !(options.legacy||options.skills===false||options.generations===false||options.politics===false):options.language}),
    seed, tick: 0, version: 9, civic:createCivic(options), fauna:createFauna(), economy:createEconomy(), founders: population, rng: seedOf(seed), social: createSocial(seed,options),
    terrain: new Uint8Array(SIZE ** 2), resource: new Uint8Array(SIZE ** 2), amount: new Uint8Array(SIZE ** 2),
    residents: [], houses: [], depleted: [], events: [], weather: '맑음', temperature: 17,
    totals: { gathered: emptyStock(), regrown: emptyStock(), consumed: emptyStock(), steps: 0 },
  }
  if(options.continuity)w.continuity=createContinuity(options.continuity)
  landscape(w)
  camp(w)
  populateResources(w)
  spawn(w, population)
  createLog(w, 'start', {x: MID, y: MID}, [], '주민 ' + population + '명이 섬에 도착했습니다.',
    '새로운 정착지를 찾아 강가에 모였습니다.', '네 채의 오두막을 중심으로 탐색을 시작했습니다.')
  if(w.nature.wildlife) populateAnimals(w)
  return w
}
