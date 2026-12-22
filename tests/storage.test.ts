import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { gunzipSync } from 'node:zlib'
import { beforeAll, describe, expect, it } from 'vitest'
import { createWorld, step } from '../src/engine/index.ts'
import { SIZE, TICKS_PER_DAY, TICKS_PER_YEAR, Resource, type World } from '../src/engine/types.ts'
import { createAccount, createEconomy, PANTRY_CAP } from '../src/engine/wealth.ts'
import { decode, type Save } from '../src/storage.ts'

// M1 commit 80a5ab7, createWorld('해솔섬', 30) after 137 ticks.
// M2 commit 53ff287, createWorld('해솔섬', 100) after 5 ticks with two requests and one tip pending.
// M3 commit 552c775, createWorld('해솔섬', 30) after 5000 ticks with three newborns.
// Only the three typed arrays were converted to lists for compressed JSON.
function legacySlot(version: 1 | 2 | 3 | 4 = 1): unknown {
  const path = './fixtures/m' + version + '-v' + version + '.json.gz'
  const bytes = readFileSync(new URL(path, import.meta.url))
  return JSON.parse(gunzipSync(bytes).toString(), (key, value) =>
    ['terrain','resource','amount'].includes(key) && Array.isArray(value) ? Uint8Array.from(value) : value)
}

const enabled = { stockpile:true, barter:true, skills:true, inheritance:true }

it('M4 원본의 비축과 미결 거래를 보존하고 이전 관찰 조건을 유지한다',()=>{
  const original=legacySlot(4) as {world:{events:World['events']}}
  // JSON omits the explicit undefined property left by createLog in v4.
  for(const event of original.world.events) event.resource ??= undefined
  const save=decode(original)
  const {nature,env,relief,fauna,civic,culture,residents,...w}=save.world
  expect(nature.disasters).toBe(false)
  expect(w.economy.pending).toHaveLength(1)
  expect(isDeepStrictEqual({...save,version:4,world:{...w,version:4,
    residents:residents.map(({safety,pets,group,...p})=>p)}},original)).toBe(true)
  const baseline=createWorld('해솔섬',30,{disasters:false,wildlife:false,politics:false,language:false})
  step(baseline,w.tick+96)
  step(save.world,96)
  // Only the resumed window has a chronicle in the older save.
  const {chronicle:partial,...state}=save.world
  const {chronicle:complete,...replay}=baseline
  expect(partial!.current.start).toBeGreaterThan(w.tick-96)
  expect(complete!.current.start).toBe(0)
  expect(isDeepStrictEqual(state,replay)).toBe(true)
})

it('재해 도중 저장한 v5의 침수, 위험 기억과 다음 하루를 재현한다',()=>{
  const bytes=readFileSync(new URL('./fixtures/stage-a-v5.json.gz',import.meta.url))
  const input=JSON.parse(gunzipSync(bytes).toString(),(k,v)=>Array.isArray(v)&&k==='source'?Uint32Array.from(v):
    Array.isArray(v)&&['amount','terrain','resource','danger','blocked','pollution','scar'].includes(k)?Uint8Array.from(v):v)
  const {world}=decode(input)
  const direct=createWorld('해솔섬',30,{wildlife:false,politics:false,language:false})
  expect(world.env.danger.some(Boolean)).toBe(true)
  step(direct,world.tick+96)
  step(world,96)
  expect(isDeepStrictEqual(JSON.parse(JSON.stringify(world.residents)),JSON.parse(JSON.stringify(direct.residents)))).toBe(true)
  expect(isDeepStrictEqual(world.env,direct.env)).toBe(true)
})

it('실제 v6의 곰과 재해를 유지하고 개와 보호자를 소급 생성하지 않는다',()=>{
  const bytes=readFileSync(new URL('./fixtures/stage-b-v6.json.gz',import.meta.url))
  const input=JSON.parse(gunzipSync(bytes).toString(),(k,v)=>Array.isArray(v)&&k==='source'?Uint32Array.from(v):
    Array.isArray(v)&&['amount','terrain','resource','danger','blocked','pollution','scar'].includes(k)?Uint8Array.from(v):v)
  const {world}=decode(input)
  const direct=createWorld('해솔섬',30,{dogs:0,politics:false,language:false})
  expect(input.world.nature.dogs).toBeUndefined()
  expect(world.nature.dogs).toBe(0)
  step(direct,world.tick+96)
  step(world,96)
  expect(isDeepStrictEqual(JSON.parse(JSON.stringify(world.residents)),JSON.parse(JSON.stringify(direct.residents)))).toBe(true)
  expect(world.fauna).toEqual(direct.fauna)
})

it('동물의 경로와 기억을 이어 가고 잘못된 동물 참조를 거부한다',()=>{
  const world=createWorld('해솔섬')
  step(world,859)
  const slot={version:world.version,world,selected:2,favorites:[],savedAt:100}
  const loaded=decode(structuredClone(slot))
  step(world,800)
  step(loaded.world,800)
  expect(isDeepStrictEqual(loaded.world,world)).toBe(true)
  const a=world.fauna.animals[0]
  a.parents=[a.id,a.id]
  expect(()=>decode(slot)).toThrow(/동물/)
  a.parents=[]
  a.spring=SIZE**2
  expect(()=>decode(slot)).toThrow(/동물/)
})

describe('M1 저장본 변환', () => {
  it('실제 v1 상태와 경로를 유지하고 사회 상태를 시드에서 초기화한다', () => {
    const previous = legacySlot()
    const before = structuredClone(previous)
    const save = decode(previous)
    expect(save.version).toBe(9)
    const { social, residents, founders, economy, env, nature, relief, fauna, civic, culture, ...rest } = save.world
    expect(founders).toBe(30)
    expect(rest).toMatchObject({ version: 9, tick: 137, rng: 729349418 })
    expect(social.options).toEqual({ information: true, aid: true, legacy: false, generations: true, ...enabled })
    expect(economy).toEqual(createEconomy())
    expect(social.pending).toEqual([])
    expect(residents.some(p => p.plan?.route.length)).toBe(true)
    expect(residents.every(p => p.mind.seenTick === 137 && p.mind.firstWaterTick === null)).toBe(true)
    const originalResidents = residents.map(({ mind, life, account, safety, pets, group, ...p }) => p)
    const original = { ...save, version: 1, world: { ...rest, version: 1, residents: originalResidents } }
    expect(isDeepStrictEqual(original, before)).toBe(true)

    const resumed = decode(structuredClone(save))
    const secondRead = decode(previous)
    step(resumed.world, TICKS_PER_DAY)
    step(secondRead.world, TICKS_PER_DAY)
    expect(isDeepStrictEqual(resumed, secondRead)).toBe(true)
    expect(isDeepStrictEqual(previous, before)).toBe(true)
  })

  it('v1에 없는 수원 지식을 추측하지 않고 잘못된 저장본을 거부한다', () => {
    const old = legacySlot() as { world: { residents: { spring: number | null }[] } }
    old.world.residents[0].spring = null
    expect(decode(old).world.residents[0].mind.seenTick).toBeNull()
    old.world.residents[0].spring = SIZE ** 2
    expect(() => decode(old)).toThrow()
  })
})

describe('M2 저장본 변환', () => {
  it('실제 v2의 시야, 경로, 개인 기억과 대기 중인 제보를 보존하고 가족 관계를 새로 시작한다', () => {
    const input = legacySlot(2)
    const before = structuredClone(input)
    const save = decode(input)
    const { founders, residents, social, economy, env, nature, relief, fauna, civic, culture, ...rest } = save.world
    const { generations, stockpile, barter, skills, inheritance, ...options } = social.options
    expect({ stockpile, barter, skills, inheritance }).toEqual(enabled)
    expect(economy).toEqual(createEconomy())
    expect(generations).toBe(true)
    expect(founders).toBe(100)
    expect(residents.every(({life:l}) => l.generation === 1 && !l.parents.length &&
      !l.children.length && l.partner === null && l.born === null)).toBe(true)
    const original = { ...save, version: 2, world: { ...rest, version: 2, social: { ...social, options },
      residents: residents.map(({ life, account, safety, pets, group, ...p }) => p) } }
    expect(isDeepStrictEqual(original,before)).toBe(true)
    expect(social.pending).toHaveLength(3)
    expect(residents[97].mind.tip).toMatchObject({ from: 28, confidence: 91 })
    const resumed = decode(structuredClone(save))
    step(resumed.world)
    expect(resumed.world.residents[84].mind.tip).toMatchObject({ from: 98, confidence: 82, observed: 1 })
    expect(resumed.world.social.counters).toMatchObject({ shared: 2, food: 2, refused: 5 })
    step(resumed.world,TICKS_PER_DAY-1)
    step(save.world,TICKS_PER_DAY)
    expect(isDeepStrictEqual(save,resumed)).toBe(true)
    expect(isDeepStrictEqual(input,before)).toBe(true)
  })

  it('기록에 남은 사망만 복원하고 수명을 이미 넘긴 생존자에게 유예를 준다', () => {
    const old = legacySlot(2) as { world: World }
    const w = old.world
    const [a,b,c] = w.residents
    for (const p of [a,b]) Object.assign(p,{ health: 0, thirst: 100, action: 'dead', plan: null })
    c.age = 142
    w.events.push({ id: w.events.at(-1)!.id + 1, actors: [a.id], x: a.x, y: a.y, tick: 4, kind: 'death',
      text: '삶이 끝났습니다.', cause: '탈수', result: '인구 감소', previous: null })
    const loaded = decode(old)
    const [known,unknown,elder] = loaded.world.residents
    expect(known.life).toMatchObject({ died: 4, cause: 'thirst', records: [{ kind: 'death', tick: 4 }] })
    expect(unknown.life).toMatchObject({ died: null, cause: 'unknown' })
    expect(elder.life.lifespan).toBeGreaterThan(elder.age)
    expect(isDeepStrictEqual(decode(structuredClone(loaded)),loaded)).toBe(true)
  })

  it('기존 설정을 보존하고 손상된 대기열을 거부한다', () => {
    const old = legacySlot(2) as { world: World }
    const social = old.world.social
    social.options.aid = false
    expect(() => decode(old)).toThrow(/사회/)
    social.pending = []
    expect(decode(old).world.social.options).toMatchObject({ information:true, aid:false, generations:true })
  })
})

describe('M3 저장본 변환', () => {
  it('가족과 소지품을 보존하고 경제 기록은 빈 상태에서 시작한다', () => {
    const input = legacySlot(3)
    const before = structuredClone(input)
    const save = decode(input)
    const { residents, social, economy, env, nature, relief, fauna, civic, culture, ...rest } = save.world
    const { stockpile, barter, skills, inheritance, ...options } = social.options
    expect({ stockpile, barter, skills, inheritance }).toEqual(enabled)
    expect(economy).toEqual(createEconomy())
    expect(residents.every(p => isDeepStrictEqual(p.account,createAccount()))).toBe(true)
    expect(new Set(residents.map(p=>p.account)).size).toBe(33)
    expect(residents[30].life).toMatchObject({parents:[1,12],born:2593,generation:2,care:27})
    const original = { ...save, version: 3, world: { ...rest, version: 3, social: { ...social, options },
      residents: residents.map(({ account, safety, pets, group, ...p }) => p) } }
    expect(isDeepStrictEqual(original,before)).toBe(true)
    const again = decode(input)
    step(save.world,TICKS_PER_DAY)
    step(again.world)
    const saved = decode(structuredClone(again))
    step(saved.world,TICKS_PER_DAY-1)
    expect(isDeepStrictEqual(saved,save)).toBe(true)
    expect(isDeepStrictEqual(input,before)).toBe(true)
  })

  it('세대 규칙이 비활성인 옛 실험에 경제 활동을 추가하지 않는다', () => {
    const options = { stockpile:false, barter:false, skills:false, inheritance:false }
    const old = legacySlot(2) as {world:World}
    old.world.social.options = { ...old.world.social.options, information:false, aid:false, legacy:true }
    old.world.social.pending = []
    expect(decode(old).world.social.options).toMatchObject({legacy:true,generations:false,...options})
  })
})

describe('세대와 생애 기록', () => {
  let save: Save
  beforeAll(() => {
    const world = createWorld('해솔섬')
    while (world.residents.length === world.founders && world.tick < 10*TICKS_PER_YEAR) step(world,TICKS_PER_DAY)
    const child = world.residents[world.founders]
    expect(child).toBeDefined()
    expect(child.life.parents).toHaveLength(2)
    save = { version: 9, world, selected: child.id, favorites: [...child.life.parents], savedAt: 1_800_000_000_000 }
  }, 15_000)

  it('실제 출생 후 저장한 혈통과 즐겨찾기를 불러와 첫돌을 지나도 같은 결과가 나온다', () => {
    const direct = structuredClone(save)
    const resumed = decode(structuredClone(save))
    expect(isDeepStrictEqual(direct,resumed)).toBe(true)
    step(direct.world,TICKS_PER_YEAR)
    step(resumed.world,TICKS_PER_DAY)
    step(resumed.world,TICKS_PER_YEAR-TICKS_PER_DAY)
    expect(isDeepStrictEqual(direct,decode(resumed))).toBe(true)
    const child = resumed.world.residents[save.selected-1]
    expect(child.life.records.some(r => r.kind === 'birth')).toBe(true)
    expect(child.life.parents).toEqual(resumed.favorites)
    expect(child.age).toBe(1)
  }, 15_000)

  it('부모 사망 후에도 자녀와 부모의 연결을 보존하고 남은 동반자의 기록을 복원한다', () => {
    const copy = structuredClone(save)
    const [a,b] = copy.favorites.map(id=>copy.world.residents[id-1])
    expect(a.life.partner).toBe(b.id)
    a.health = 0.1
    a.thirst = 100
    step(copy.world)
    const loaded = decode(structuredClone(copy))
    expect(isDeepStrictEqual(loaded,copy)).toBe(true)
    expect(a.life).toMatchObject({ cause: 'thirst', died: copy.world.tick, partner: null })
    expect(b.life.partner).not.toBe(a.id)
    expect(a.life.children).toContain(copy.selected)
    expect(b.life.records.some(r=>r.kind==='loss' && r.actors.includes(a.id))).toBe(true)
  })

  it('서로 가리키는 동반자라도 직계혈족이면 거부한다', () => {
    const copy = structuredClone(save)
    const { world } = copy
    world.tick += 18*TICKS_PER_YEAR
    world.social.pending = []
    for (const p of world.residents) {
      if (p.life.born !== null) p.age = Math.floor((world.tick-p.life.born)/TICKS_PER_YEAR)
    }
    const [a,b] = copy.favorites.map(id=>world.residents[id-1])
    const child = world.residents[copy.selected-1]
    b.life.partner = b.life.pairedAt = null
    a.life.partner = child.id
    child.life.partner = a.id
    child.life.pairedAt = a.life.pairedAt = world.tick
    expect(() => decode(copy)).toThrow(/가족/)
  })

  it('가족의 순환·중복·단방향 연결과 손상된 생애 기록을 거부한다', () => {
    const [a,b] = save.favorites
    const changes: ((w:World) => void)[] = [
      w => { w.founders++ },
      w => { w.residents[w.founders].life.parents = [a,save.selected] },
      w => { w.residents[w.founders].life.parents = [a,a] },
      w => { w.residents[w.founders].life.generation++ },
      w => { w.residents[a-1].life.children.push(save.selected) },
      w => { w.residents[b-1].life.children.length = 0 },
      w => { w.residents[a-1].life.partner = null },
      w => { w.residents[a-1].life.pairedAt = w.tick+1 },
      w => { w.residents[w.founders].life.born = w.tick+1 },
      w => { w.residents[w.founders].life.died = w.tick },
      w => { w.residents[w.founders].life.records[0].actors = [w.residents.length+1] },
      w => { w.residents[w.founders].life.records[0].tick = w.tick+1 },
      w => { w.residents[w.founders].life.records = [] },
      w => { w.residents[w.founders].life.records[0].event = w.events.at(-1)!.id+1 },
      w => { w.residents[w.founders].life.care = -1 },
    ]
    for (const change of changes) {
      const copy = structuredClone(save)
      change(copy.world)
      expect(() => decode(copy)).toThrow(/가족/)
    }
  })
})

describe('저장 형식 v9', () => {
  const world = createWorld('저장과 재개')
  step(world, 37)
  const save: Save = {
    version: 9, world, selected: 7, favorites: [2, 7], savedAt: 1_800_000_000_000,
  }

  it('구조화 복제로 관찰 상태와 세계를 보존하고 같은 결과로 재개한다', () => {
    const loaded = decode(structuredClone(save))
    expect(isDeepStrictEqual(loaded, save)).toBe(true)
    expect(loaded.world.amount.buffer).not.toBe(world.amount.buffer)
    expect(loaded.world.residents[0]).not.toBe(world.residents[0])
    const uninterrupted = createWorld(world.seed)
    step(uninterrupted, world.tick + TICKS_PER_DAY)
    step(loaded.world, TICKS_PER_DAY)
    expect(isDeepStrictEqual(loaded.world, uninterrupted)).toBe(true)
    expect(world.tick).toBe(37)
  })

  it('저장본과 세계의 버전을 각각 확인한다', () => {
    for (const invalid of [null, {}, { ...save, version: 0 }, { ...save, version: 1 },
      { ...save, version: 2 }, { ...save, world: { ...world, version: 1 } },
      { ...save, version: 3 }, { ...save, version: 10, world: { ...world, version: 10 } }]) {
      expect(() => decode(invalid)).toThrow(/버전/)
    }
  })

  it('지도 배열이 손실되거나 크기 또는 형식이 다르면 거부한다', () => {
    for (const invalid of [
      { amount: undefined }, { terrain: new Uint8Array(SIZE ** 2 - 1) },
      { resource: new Uint16Array(SIZE ** 2) },
    ]) {
      expect(() => decode({ ...save, world: { ...world, ...invalid } })).toThrow()
    }
  })

  it('잘못된 시계·난수 상태와 누락된 필수 목록을 거부한다', () => {
    for (const invalid of [
      { tick: -1 }, { tick: 1.5 }, { rng: NaN }, { totals: null },
      { residents: [] }, { events: null }, { houses: {} }, { depleted: undefined },
    ]) {
      expect(() => decode({ ...save, world: { ...world, ...invalid } })).toThrow()
    }
  })

  it('선택한 주민이 없거나 즐겨찾기 목록이 손상되면 거부한다', () => {
    expect(() => decode({ ...save, selected: 999 })).toThrow()
    expect(() => decode({ ...save, favorites: null })).toThrow()
    expect(() => decode({ ...save, favorites: [999] })).toThrow()
  })

  it('잘못된 재고, 주민 상태, 위치와 사건 데이터는 실행 전에 거부한다', () => {
    const changes = [
      (s: Save) => { s.world.amount[0] = 255 },
      (s: Save) => { s.world.totals.consumed.stone = -1 },
      (s: Save) => { s.world.residents[0].inventory.food = 100 },
      (s: Save) => { s.world.residents[0].thirst = NaN },
      (s: Save) => { s.world.residents[1].x = SIZE },
      (s: Save) => { s.world.events[0].actors.push(999) },
    ]
    for (const change of changes) {
      const copy = structuredClone(save)
      change(copy)
      expect(() => decode(copy)).toThrow()
    }
  })

  it('대기 중인 전달을 정확히 한 번 이어서 처리하고 기억과 신뢰도까지 재현한다', () => {
    const active = createWorld('해솔섬', 100)
    while (active.tick < 256 && !active.social.pending.length) step(active)
    expect(active.social.pending.length).toBeGreaterThan(0)
    const restored = decode(structuredClone({ ...save, world: active }))
    expect(isDeepStrictEqual(restored.world, active)).toBe(true)
    step(active, TICKS_PER_DAY)
    step(restored.world)
    step(restored.world, TICKS_PER_DAY - 1)
    expect(active.residents.some(p => p.mind.bonds.length && p.mind.memories.length)).toBe(true)
    expect(isDeepStrictEqual(restored.world, active)).toBe(true)
  })

  it('기록 보관 기간이 끝나도 기분과 이전 행동에 영향을 준 사건 번호를 유지한다', () => {
    const copy = structuredClone(save)
    const mind = copy.world.residents[0].mind
    copy.world.events = copy.world.events.slice(-1)
    expect(copy.world.events[0].id).toBeGreaterThan(1)
    mind.influence = 1
    mind.memories = []
    mind.mood = -14
    const restored = decode(structuredClone(copy))
    expect(restored.world.residents[0].mind).toMatchObject({ influence: 1, mood: -14, memories: [] })
  })

  it('경제 옵션을 조합해도 저장본을 읽을 때 기본값으로 덮어쓰지 않는다', () => {
    for (const stockpile of [false,true]) for (const barter of [false,true]) {
      const settings={ stockpile,barter,skills:false,inheritance:false }
      const world=createWorld('선택',30,settings)
      step(world,2 * TICKS_PER_DAY)
      const loaded=decode(structuredClone({...save,world}))
      expect(loaded.world.social.options).toMatchObject(settings)
      expect(isDeepStrictEqual(loaded.world,world)).toBe(true)
      step(world,TICKS_PER_DAY)
      step(loaded.world,TICKS_PER_DAY)
      expect(isDeepStrictEqual(loaded.world,world)).toBe(true)
    }
  })

  it('비축분과 거래 상대를 복원하고 대기 중인 제안을 정확히 한 번만 정산한다', () => {
    const world=createWorld('해솔섬',100)
    for (let i=0; i<3*TICKS_PER_DAY; i++) {
      const { pending, totals, visits }=world.economy
      if (!pending.length || !visits.length || !world.residents.some(p=>p.account.pantry)) {
        step(world)
        continue
      }
      const loaded=decode(structuredClone({...save,world})).world
      expect(isDeepStrictEqual(loaded,world)).toBe(true)
      const offers=pending.length
      const { trades,declined,expired }=totals
      step(world)
      if (totals.trades===trades) continue
      expect(totals.trades-trades + totals.declined-declined + totals.expired-expired).toBe(offers)
      step(loaded)
      expect(isDeepStrictEqual(loaded,world)).toBe(true)
      step(loaded,TICKS_PER_DAY)
      step(world,TICKS_PER_DAY)
      expect(isDeepStrictEqual(loaded,world)).toBe(true)
      return
    }
    throw new Error('비축과 거래가 함께 일어나는 상태를 찾지 못했습니다.')
  })

  it('한 주민의 중복 제안, 중복 거래 쌍 및 손상된 제안을 거부한다', () => {
    const w=createWorld('제안',3)
    const offer={from:1,to:2,give:'food',want:'water',due:1} as const
    const invalid = [
      [{...offer, from:4}],
      [{...offer, to:1}],
      [{...offer, want:'food'}],
      [{...offer, give:'grain'}],
      [{...offer, due:0}],
      [offer, {...offer,to:3}],
      [offer, {...offer,from:2,to:1}],
    ]
    for (const list of invalid) {
      const copy = structuredClone({ ...save, world:w,selected:1,favorites:[] })
      Object.assign(copy.world.economy,{pending:list})
      copy.world.economy.totals.offered=list.length
      expect(()=>decode(copy)).toThrow(/경제/)
    }
  })

  it('잘못된 비축량, 집과 무관한 목표, 손상된 정산과 시장 기록을 거부한다', () => {
    const changes: ((w:World) => void)[] = [
      w=>{ w.social.options.skills=1 as unknown as boolean },
      w=>{ w.economy.totals.offered++ },
      w=>{ w.economy.totals.inherited++ },
      w=>{ w.economy.totals.trades++ },
      w=>{ w.economy.visits.push({x:1,y:2,tick:w.tick,from:1,to:2,a:1,b:1}) },
      w=>{ w.economy.visits.push({x:1,y:2,tick:w.tick+1,from:1,to:2,a:-1,b:-2}) },
      w=>{ w.economy.ledger.push({x:1,y:2,tick:w.tick,from:1,to:2,event:null,kind:'trade',item:'food',
          quantity:1,received:'food',reason:''}) },
      w=>{ w.residents[0].account.pantry=PANTRY_CAP+1 },
      w=>{ w.residents[0].account.pantry=.5 },
      w=>{ w.residents[0].home=null;w.residents[0].account.pantry=1 },
      w=>{ w.residents[0].account.harvested.stone=-1 },
      w=>{ w.residents[0].account.trades++ },
      w=>{ w.residents[0].account.withdrawn++ },
      w=>{ w.residents[0].account.regulars.push({id:1,tick:w.tick,count:1}) },
      w=>{ w.residents[0].account.last={x:1,y:2,tick:w.tick,from:2,to:3,event:null,kind:'trade',item:'water',
          quantity:1,received:'food',reason:''} },
      w=>{ w.residents[0].plan={goal:'withdraw',target:0,route:[]} },
    ]
    for (const mutate of changes) {
      const copy=structuredClone(save)
      mutate(copy.world)
      expect(()=>decode(copy)).toThrow(/경제/)
    }
  })

  it('잘못된 사회 상태, 관계, 수원 정보와 전달 대기열을 거부한다', () => {
    const changes: ((w: World) => void)[] = [
      w => { w.social.climate = NaN },
      w => { w.social.options.legacy = true },
      w => { w.social.counters.water = -1 },
      w => { w.residents[0].mind.rng = 2 ** 32 },
      w => { w.residents[0].mind.mood = -101 },
      w => { w.residents[0].mind.influence = w.events.at(-1)!.id + 1 },
      w => { w.residents[0].mind.traits.caution = 101 },
      w => { w.residents[0].mind.bonds.push({ other: 1, debt: 0, trust: 0, lastTick: 1, event: 2 }) },
      w => { w.residents[0].mind.memories.push({
        event: 1, tick: w.tick + 1, kind: 'share', other: 2, x: 128, y: 128, text: '아직 오지 않은 기억',
        source: 'heard', confidence: 80, moodDelta: 4, trustDelta: 1,
      }) },
      w => { w.residents[0].mind.tip = {
        tile: w.resource.indexOf(Resource.None), from: 2, confidence: 70, observed: 0, event: 2,
      } },
      w => { w.social.pending.push({ kind: 'request', from: 3, to: 1, due: w.tick, item: 'water' }) },
      w => { w.social.pending.push({
        kind: 'share', from: 2, to: 999, due: w.tick + 1, tile: w.resource.indexOf(Resource.Water),
        observed: 0, confidence: 85,
      }) },
    ]
    for (const change of changes) {
      const copy = structuredClone(save)
      change(copy.world)
      expect(() => decode(copy)).toThrow(/사회/)
    }
  })
})
