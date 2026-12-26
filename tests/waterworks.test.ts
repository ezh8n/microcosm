import { isDeepStrictEqual } from 'node:util'
import { expect, it } from 'vitest'
import { createWorld, step } from '../src/engine/index.ts'
import { Resource, TICKS_PER_DAY, type World } from '../src/engine/types.ts'
import { indexFor } from '../src/engine/spatial.ts'
import { tile } from '../src/engine/rules.ts'
import { createWorks, validWorks, waterAction, waterDay, WELL_CAPACITY } from '../src/engine/waterworks.ts'
import { decode } from '../src/storage.ts'

const config = {
  continuity: {waterworks:true,care:false,household:false,emergency:false,signals:false},
  wildlife:false, disasters:false,
}

function setup() {
  const w = createWorld('빗물통',2,config)
  const [p,q] = w.residents, h = w.houses[0]
  h.owner = p.id
  for (const r of [p,q]) {
    Object.assign(r,{x:h.x,y:h.y,home:h.id,hunger:0,thirst:0,fatigue:0,age:25})
    r.inventory = {food:1,water:1,wood:2,stone:1}
  }
  w.tick = 1
  const s = w.continuity!.works
  const act = (r=p) => waterAction(w,r,indexFor(w))
  return {w,p,q,h,s,act}
}

function midnight(w:World, n=1) {
  w.tick = n*TICKS_PER_DAY-32
  waterDay(w)
}

it('집에서만 자재를 차감해 빈 우물을 짓고 다른 거주자의 이중 건설을 막는다',()=>{
  const {w,p,q,h,s,act} = setup()
  w.env.blocked[tile(h)] = 1
  expect(act()).toBe(false)
  w.env.blocked[tile(h)] = 0
  p.age = 11
  expect(act()).toBe(false)
  p.age = 12
  expect(act()).toBe(true)
  expect(act(q)).toBe(false)
  expect(s.wells).toEqual([{house:h.id,builder:p.id,built:1,clean:0,raw:0,caughtDay:0}])
  expect(p.inventory).toMatchObject({wood:0,stone:0})
  expect(q.inventory).toMatchObject({wood:2,stone:1})
  expect(w.totals.consumed).toMatchObject({wood:2,stone:1})
  expect(validWorks(w)).toBe(true)
})

it('자재가 부족하면 실제 채집 경로만 예약하고 도착 전에 대금을 내거나 돌을 만들지 않는다',()=>{
  const {w,p,h,s,act} = setup()
  p.inventory.stone = 0
  const i = tile(h)+1
  w.resource[i] = Resource.Stone
  w.amount[i] = 2
  expect(act()).toBe(true)
  expect(p.plan).toEqual({goal:'gather',target:i,route:[i]})
  expect(indexFor(w).reservations[i]).toBe(1)
  expect(act()).toBe(false)
  expect(s.wells).toHaveLength(0)
  expect(p.inventory.stone).toBe(0)
  expect(w.totals.consumed.wood).toBe(0)
  step(w,3)
  expect(p.inventory.stone).toBe(2)
  expect(w.amount[i]).toBe(0)
  expect(w.totals.gathered.stone).toBe(2)
  expect(indexFor(w).reservations[i]).toBe(0)
})

it('기후·위험·저장 한도를 반영하고 자정 중복과 지난 날짜의 소급 충전을 막는다',()=>{
  const {w,h,s,act} = setup()
  act()
  const well = s.wells[0]
  w.env.moisture = 0
  midnight(w)
  w.env.moisture = 50
  w.temperature = -1
  midnight(w,2)
  w.temperature = 27
  w.env.danger[tile(h)] = 25
  midnight(w,3)
  expect(s.groundwater).toBe(0)
  w.env.danger[tile(h)] = 0
  midnight(w,7)
  waterDay(w)
  expect(s.groundwater).toBe(1)
  w.env.moisture = 80
  midnight(w,8)
  expect(well.clean).toBe(4)
  midnight(w,9)
  midnight(w,10)
  expect(well.clean).toBe(WELL_CAPACITY)
  expect(s.groundwater).toBe(WELL_CAPACITY)
  h.integrity = 0
  midnight(w,11)
  expect(s.wells).toHaveLength(0)
  expect(s.lost).toBe(WELL_CAPACITY)
  expect(validWorks(w)).toBe(true)
})

it('한 우물에서 하루 한 번만 집수하고 끓인 뒤에만 물통으로 옮긴다',()=>{
  const {w,p,q,s,act} = setup()
  act()
  w.env.moisture = 0
  w.weather = '비'
  midnight(w)
  expect(act()).toBe(true)
  const well = s.wells[0]
  expect(well).toMatchObject({clean:0,raw:4})
  p.inventory.water = 0
  w.tick += 4
  expect(act()).toBe(false)
  expect(act(q)).toBe(true)
  expect(well).toMatchObject({clean:4,raw:0})
  expect(s.rain).toBe(4)
  expect(s.filtered).toBe(4)
  expect(q.inventory.wood).toBe(1)
  expect(w.totals.consumed.wood).toBe(3)
  expect(act()).toBe(true)
  expect(well.clean).toBe(2)
  expect(s.drawn).toBe(2)
  expect(p.inventory.water).toBe(2)
  expect(p.mind.firstDrinkableTick).toBe(w.tick)
  expect(w.totals.gathered.water).toBe(0)
  expect(w.totals.consumed.water).toBe(0)
  expect(validWorks(w)).toBe(true)
})

it('방문객도 직접 걸어가며 도착 전 재고가 바뀌면 빈 통을 채우지 못한다',()=>{
  const {w,q,h,s,act} = setup()
  q.home = null
  q.x++
  q.inventory.water = 0
  act()
  midnight(w)
  w.env.blocked[tile(h)] = 1
  expect(act(q)).toBe(false)
  w.env.blocked[tile(h)] = 0
  expect(act(q)).toBe(true)
  expect(q.plan?.target).toBe(tile(h))
  expect(q.inventory.water).toBe(0)
  expect(s.drawn).toBe(0)
  w.residents[0].inventory.water = 0
  expect(act()).toBe(true)
  step(w,3)
  expect(tile(q)).toBe(tile(h))
  expect(q.plan).toBeNull()
  expect(act(q)).toBe(false)
  expect(s.drawn).toBe(2)
  expect(q.inventory.water).toBe(0)
})

it('참조와 물 수지를 검사하고 기능을 끈 세계에서는 우물이 생기지 않는다',()=>{
  const {w,s,act} = setup()
  w.continuity!.options.waterworks = false
  expect(act()).toBe(false)
  midnight(w)
  expect(s).toEqual(createWorks())
  expect(validWorks(w)).toBe(true)
  w.continuity!.options.waterworks = true
  act()
  midnight(w,2)
  expect(validWorks(w)).toBe(true)
  const well = s.wells[0]
  s.wells.push({...well})
  expect(validWorks(w)).toBe(false)
  s.wells.pop()
  well.house = 999
  expect(validWorks(w)).toBe(false)
  well.house = 1
  well.builder = 999
  expect(validWorks(w)).toBe(false)
  well.builder = 1
  well.raw++
  well.clean--
  expect(validWorks(w)).toBe(false)
  well.raw--
  well.clean++
  s.drawn++
  expect(validWorks(w)).toBe(false)
})

it('자율 주거지에서 우물이 생기고 저장 복원 후에도 주민의 이동과 물 수지가 일치한다',()=>{
  const w = createWorld('해솔섬',30,config)
  step(w,10*TICKS_PER_DAY)
  const s = w.continuity!.works
  expect(s.wells.length).toBeGreaterThan(0)
  expect(s.drawn).toBeGreaterThan(0)
  expect(s.rain).toBeGreaterThan(0)
  expect(s.filtered).toBeGreaterThan(0)
  const stored = s.wells.reduce((n,q)=>n+q.clean+q.raw,0)
  expect(s.groundwater+s.rain).toBe(stored+s.drawn+s.lost)
  expect(validWorks(w)).toBe(true)
  const load = (world:World) => decode({version:9,world,selected:1,favorites:[],savedAt:1}).world
  const bad = structuredClone(w)
  bad.continuity!.works.wells[0].raw++
  expect(()=>load(bad)).toThrow(/우물/)
  const copy = load(structuredClone(w))
  step(w,2*TICKS_PER_DAY)
  step(copy,2*TICKS_PER_DAY)
  expect(isDeepStrictEqual(w,copy)).toBe(true)
})
