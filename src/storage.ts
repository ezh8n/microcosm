import { MAX_ACTIVE, MAX_RESIDENTS, SIZE, TICKS_PER_YEAR, Resource, Terrain, type LifeKind, type Point, type Resident,
  type SocialState, type Stock, type World } from './engine/types.ts'
import { CAPACITY, ITEMS, RESOURCE_MAX } from './engine/rules.ts'
import { createMind, createSocial, MAX_BONDS, MAX_MEMORIES } from './engine/mind.ts'
import { closeKin, founderLife } from './engine/life.ts'

export interface Save {
  version: 3
  world: World
  selected: number
  favorites: number[]
  savedAt: number
}

type OldWorld = Omit<World, 'version' | 'residents' | 'social' | 'founders'>
type WorldV1 = OldWorld & {
  version: 1
  residents: Omit<Resident, 'mind' | 'life'>[]
}
type WorldV2 = OldWorld & {
  version: 2
  residents: Omit<Resident, 'life'>[]
  social: Omit<SocialState, 'options'> & { options: Omit<SocialState['options'], 'generations'> }
}
type OldSave = Omit<Save, 'version' | 'world'> & { version: 1 | 2; world: WorldV1 | WorldV2 }

// Upgrade a copy. Merely listing or opening an old slot must never replace it.
function migrate(input: OldSave): Save {
  const { world: w, selected, favorites, savedAt } = structuredClone(input)
  if (w.version === 2 && !w.social?.options) throw new Error('저장된 사회 상태를 읽을 수 없습니다.')
  const social = w.version === 1 ? createSocial(w.seed)
    : { ...w.social, options: { ...w.social.options, generations: !w.social.options.legacy } }
  const people = w.version === 2 ? w.residents : w.residents.map(p => {
    const mind = createMind(w.seed, p.id)
    // The last source is known, but v1 never recorded when it was first seen.
    if (p.spring !== null) mind.seenTick = w.tick
    return { ...p, mind }
  })
  const deaths = new Map(w.events.filter(e => e.kind === 'death').map(e => [e.actors[0], e]))
  const residents = people.map(p => {
    const life = founderLife(w.seed, p, w.tick)
    const death = deaths.get(p.id)
    // A death may have fallen out of the last 200 events. Leave its date unknown in that case.
    if (!p.health && death) {
      life.died = death.tick
      life.cause = p.thirst >= 100 ? 'thirst' : 'hunger'
      life.records = [{ kind: 'death', tick: death.tick, x: death.x, y: death.y, event: death.id,
        actors: [p.id], text: death.text, cause: death.cause }]
    }
    return { ...p, life }
  })
  return {
    version: 3, selected, favorites, savedAt,
    world: { ...w, version: 3, founders: residents.length, residents, social },
  }
}

function integer(n: number, max = Number.MAX_SAFE_INTEGER) {
  return Number.isSafeInteger(n) && n >= 0 && n <= max
}

const position = (p: Point) => p != null && integer(p.x,SIZE-1) && integer(p.y,SIZE-1)
const tile = (i: number) => integer(i,SIZE**2-1)
const stock = (s: Stock) => s && ITEMS.every(key=>integer(s[key]))
const uint32 = (n: number) => integer(n, 0xffffffff)
const score = (n: number) => integer(n, 100)
const signed = (n: number, bound=100) => Number.isInteger(n) && Math.abs(n) <= bound
const socialKinds = ['share', 'aid', 'repay', 'refuse', 'compete', 'meet', 'discover', 'verify']
const eventKinds = ['start', 'build', 'death', 'gather', 'season', 'weather', 'other', ...socialKinds,
  'partner', 'birth', 'adult', 'care', 'learn']

function validContents(w: World | WorldV1 | WorldV2) {
  const actor = (id: number) => integer(id, w.residents.length) && id > 0
  const water = (i: number) => tile(i) && w.resource[i] === Resource.Water
  if (!w.residents.length || w.residents.length > (w.version === 3 ? MAX_RESIDENTS : MAX_ACTIVE)
      || !integer(w.totals.steps)
      || !stock(w.totals.consumed) || !stock(w.totals.regrown) || !stock(w.totals.gathered)
      || typeof w.seed !== 'string' || !Number.isFinite(w.temperature)
      || !['맑음','흐림','비','눈'].includes(w.weather)) return false
  for (let i=0; i<w.terrain.length; i++) {
    if (w.terrain[i] > Terrain.Bridge || w.resource[i] >= RESOURCE_MAX.length ||
        w.amount[i] > RESOURCE_MAX[w.resource[i]]) return false
  }
  return w.houses.every((h,i)=> position(h) && h.id === i+1 && (h.owner === null || actor(h.owner)))
    && w.depleted.every(tile)
    && w.residents.every((p,i) => position(p) && p.id === i+1
      && typeof p.name === 'string' && typeof p.reason === 'string' && integer(p.age) && integer(p.until)
      && ['eat','drink','gather','move','rest','build','explore','dead'].includes(p.action)
      && [p.health,p.hunger,p.thirst,p.fatigue].every(v => Number.isFinite(v) && v>=0 && v<=100)
      && (p.home === null || (integer(p.home,w.houses.length) && p.home>0))
      && (p.spring === null || water(p.spring))
      && (p.plan === null || (p.plan && ['explore','gather','settle','build','rest'].includes(p.plan.goal)
        && tile(p.plan.target) && Array.isArray(p.plan.route) && p.plan.route.every(tile)))
      && stock(p.inventory) && ITEMS.every(key => p.inventory[key]<=CAPACITY[key]))
    && w.events.every(e => position(e) && integer(e.id) && e.id > 0 && integer(e.tick,w.tick)
      && eventKinds.includes(e.kind) && (e.previous === null || (integer(e.previous,e.id-1) && e.previous>0))
      && [e.text,e.cause,e.result].every(v => typeof v==='string') && Array.isArray(e.actors)
      && e.actors.every(actor))
}

function validSocial(w: World) {
  const s = w.social
  if (!s?.options || !s.counters || !uint32(s.climate) || !Array.isArray(s.pending)) return false
  const { options: o, counters: c } = s
  if (![o.information,o.aid,o.legacy,o.generations].every(flag => typeof flag === 'boolean')
    || (o.legacy && (o.information || o.aid || o.generations))
    || ![c.shared,c.verified,c.requested,c.water,c.food,c.repaid,c.refused,c.contested,c.met]
      .every(n => integer(n))) return false

  const actor = (id: number) => integer(id, w.residents.length) && id > 0
  const occurred = (tick: number) => integer(tick, w.tick)
  // Older referenced events can legitimately fall outside the global history window.
  const lastEvent = w.events.at(-1)?.id ?? 0
  const event = (id: number) => integer(id, lastEvent) && id > 0
  const water = (i: number) => tile(i) && w.resource[i] === Resource.Water
  // A transfer records intent. Distance, survival and inventory are checked at delivery.
  if (!s.pending.every(q => q && actor(q.from) && actor(q.to) && q.from !== q.to
    && integer(q.due) && q.due === w.tick + 1
    && (q.kind === 'share' ? o.information && water(q.tile) && occurred(q.observed) && score(q.confidence)
      : q.kind === 'request' && o.aid && (q.item === 'food' || q.item === 'water')))) return false
  if (new Set(s.pending.map(q => q.to)).size !== s.pending.length) return false

  return w.residents.every(({ id, mind: m }) => {
    const other = (n: number) => actor(n) && id !== n
    if (!m?.traits || !uint32(m.rng) || !signed(m.mood)
      || ![m.traits.caution,m.traits.risk,m.traits.reciprocity].every(score)
      || ![m.seenTick,m.firstWaterTick,m.firstTipTick,m.firstContactTick,m.firstDrinkableTick]
        .every(t => t === null || occurred(t))
      || (m.influence !== null && !event(m.influence))) return false
    const tip = m.tip
    if (tip !== null && !(tip && water(tip.tile) && other(tip.from) && event(tip.event)
      && score(tip.confidence) && occurred(tip.observed))) return false
    return Array.isArray(m.bonds) && m.bonds.length <= MAX_BONDS
      && m.bonds.every(b => b && other(b.other) && signed(b.trust) && score(b.debt)
        && occurred(b.lastTick) && event(b.event))
      && new Set(m.bonds.map(b => b.other)).size === m.bonds.length
      && Array.isArray(m.memories) && m.memories.length <= MAX_MEMORIES
      && m.memories.every(a => position(a) && event(a.event) && occurred(a.tick) && socialKinds.includes(a.kind)
        && (a.other === null || other(a.other)) && typeof a.text === 'string'
        && (a.source === 'direct' || a.source === 'heard') && score(a.confidence)
        && (a.received === undefined || ((a.kind==='aid' || a.kind==='repay') && (a.received==='water' || a.received==='food')))
        && signed(a.moodDelta,200) && signed(a.trustDelta,200))
  })
}

const lifeKinds: LifeKind[] = ['arrival','partner','birth','child','care','learn','adult','loss','death','home']

function validFamily(w: World) {
  const people = w.residents
  const actor = (id: number) => integer(id, people.length) && id > 0
  const lastEvent = w.events.at(-1)?.id ?? 0
  if (!actor(w.founders) || w.founders > MAX_ACTIVE ||
      (!w.social.options.generations && w.founders !== people.length)) return false
  let alive = 0
  for (const p of people) {
    const life = p?.life
    if (!life || !Array.isArray(life.parents) || !Array.isArray(life.children) ||
        !integer(life.care) || !integer(life.lifespan) || life.lifespan < 1) return false
    const { born, died, cause, parents, partner, pairedAt } = life
    const founder = p.id <= w.founders
    if (p.health) {
      if (++alive > MAX_ACTIVE || p.action === 'dead' || died !== null || cause !== null) return false
    } else {
      if (p.action !== 'dead' || partner !== null) return false
      if (cause === 'unknown') {
        if (!founder || died !== null) return false
      } else if (died === null || !integer(died,w.tick) ||
          (cause !== 'thirst' && cause !== 'hunger' && cause !== 'age')) return false
    }
    if (founder) {
      if (parents.length || born !== null || life.generation !== 1) return false
    } else {
      // IDs are assigned in birth order. Requiring earlier parents rules out all ancestry cycles.
      if (parents.length !== 2 || parents[0] === parents[1] || born === null || !integer(born,died ?? w.tick)
          || !parents.every(id => actor(id) && id < p.id)
          || p.age !== Math.floor(((died ?? w.tick)-born)/TICKS_PER_YEAR)) return false
      const a = people[parents[0]-1]?.life, b = people[parents[1]-1]?.life
      if (!a || !b || life.generation !== Math.max(a.generation,b.generation)+1 ||
          [a,b].some(l => (l.born ?? 0) >= born || (l.died ?? Infinity) < born || l.cause === 'unknown')) return false
    }
    if (partner === null) {
      if (pairedAt !== null) return false
    } else if (!actor(partner) || p.id === partner || p.age < 18 || pairedAt === null ||
        !integer(pairedAt,w.tick) || (born !== null && pairedAt-born < 18*TICKS_PER_YEAR)) return false
    let last = born ?? 0
    if (!Array.isArray(life.records) || !life.records.length) return false
    for (const r of life.records) {
      if (!position(r) || !integer(r.tick,died ?? w.tick) || r.tick < last || !lifeKinds.includes(r.kind)
          || (r.event !== null && (!integer(r.event,lastEvent) || !r.event))
          || !Array.isArray(r.actors) || !r.actors.every(actor) || !r.actors.includes(p.id) || typeof r.text !== 'string'
          || typeof r.cause !== 'string') return false
      last = r.tick
    }
    const first = life.records[0], final = life.records.at(-1)!
    if (born !== null && (first.kind !== 'birth' || first.tick !== born)) return false
    if (died !== null && (final.kind !== 'death' || final.tick !== died)) return false
  }

  // Check reciprocal links only after every resident and ancestry path is safe to traverse.
  let links = 0
  for (const p of people) {
    const { partner, pairedAt, children } = p.life
    if (partner !== null) {
      const q = people[partner-1]
      if (q.life.partner !== p.id || q.life.pairedAt !== pairedAt ||
          (partner > p.id && closeKin(w,p,q))) return false
    }
    let last = p.id
    for (const id of children) {
      if (!actor(id) || id <= last || !people[id-1].life.parents.some(parent => parent === p.id)) return false
      last = id
      links++
    }
  }
  return links === 2 * (people.length - w.founders)
}

export function decode(value: unknown): Save {
  const s = value as Save | OldSave
  if ((s?.version !== 1 && s?.version !== 2 && s?.version !== 3) || s.world?.version !== s.version) {
    throw new Error('지원하지 않는 저장 버전입니다.')
  }
  const w = s.world
  if (![w.amount, w.terrain, w.resource].every(a => a instanceof Uint8Array && a.length === SIZE ** 2)
    || !Array.isArray(w.residents) || !Array.isArray(w.events) || !Array.isArray(w.houses)
    || !Array.isArray(w.depleted) || !Array.isArray(s.favorites) || !w.totals || !uint32(w.rng)
    || !integer(w.tick) || !integer(s.savedAt) || !validContents(w)
    || ![s.selected,...s.favorites].every(id=> integer(id,w.residents.length) && id>0)) {
    throw new Error('저장된 세계를 읽을 수 없습니다.')
  }
  const save = s.version === 3 ? s : migrate(s)
  if (!validSocial(save.world)) throw new Error('저장된 사회 상태를 읽을 수 없습니다.')
  if (!validFamily(save.world)) throw new Error('저장된 가족과 생애 기록을 읽을 수 없습니다.')
  return save
}

// Resolve writes only after transaction commit (including quota checks).
function access<T>(mode: IDBTransactionMode, request: (s: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open('microcosm', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('saves')
    open.onerror = () => reject(open.error)
    open.onblocked = () => reject(new Error('다른 탭을 닫고 다시 시도해 주세요.'))
    open.onsuccess = () => {
      const db = open.result
      try {
        const tx = db.transaction('saves', mode)
        const op = request(tx.objectStore('saves'))
        tx.oncomplete = () => resolve(op.result)
        tx.onabort = () => reject(tx.error)
      } catch (err) {
        reject(err)
      } finally {
        db.close()
      }
    }
  })
}

export const writeSave = (slot: number, s: Save) => access('readwrite', store => store.put(s, slot))
export async function readSave(slot: number) {
  const saved: unknown = await access('readonly', store => store.get(slot))
  return saved === undefined ? undefined : decode(saved)
}
