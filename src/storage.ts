import { validContinuity } from './engine/continuity.ts'
import { MAX_ACTIVE, MAX_RESIDENTS, SIZE, TICKS_PER_YEAR, Resource, Terrain, type Flow, type LifeKind, type Point, type Resident,
  type SocialState, type Stock, type World } from './engine/types.ts'
import { CAPACITY, ITEMS, RESOURCE_MAX, tile as tileAt } from './engine/rules.ts'
import { createMind, createSocial, MAX_BONDS, MAX_MEMORIES } from './engine/mind.ts'
import { closeKin, founderLife } from './engine/life.ts'
import { createAccount, createEconomy, MARKET_WINDOW, MAX_LEDGER, MAX_REGULARS, MAX_VISITS, PANTRY_CAP } from './engine/wealth.ts'

import { createEnvironment,createRelief,createSafety,settings,hazardLabels,type RiskMemory } from './engine/ecology.ts'
import { seedOf } from './engine/random.ts'

import { civicKeys, civicKinds, createCivic, PUBLIC_CAP } from './engine/civic.ts'
import { createCulture, cultureKeys, cultureKinds, concepts, contexts, MAX_WORDS, MAX_CULTURE_EVENTS } from './engine/culture.ts'
import { MAX_YEARS, samples, yearAt } from './engine/chronicle.ts'
import { createFauna } from './engine/fauna.ts'
export interface Save {
  version: 9
  world: World
  selected: number
  favorites: number[]
  savedAt: number
}

type OldWorld = Omit<World, 'version' | 'residents' | 'social' | 'founders' | 'economy' | 'nature' | 'relief' | 'env' | 'fauna' | 'civic' | 'culture'>
type OldResident = Omit<Resident, 'account' | 'safety' | 'pets' | 'group'>
type OldSocial = Omit<SocialState, 'options'>
type M2Options = Pick<SocialState['options'], 'information' | 'aid' | 'legacy'>
type WorldV1 = OldWorld & {
  version: 1
  residents: Omit<OldResident, 'mind' | 'life'>[]
}
type WorldV2 = OldWorld & {
  version: 2
  residents: Omit<OldResident, 'life'>[]
  social: OldSocial & { options: M2Options }
}
type WorldV3 = OldWorld & {
  version: 3
  founders: number
  residents: OldResident[]
  social: OldSocial & { options: M2Options & { generations: boolean } }
}
type WorldV4=OldWorld & Pick<World,'founders'|'economy'|'social'> & {
  version:4; residents:Omit<Resident,'safety'|'pets'|'group'>[]
}
type WorldV8=Omit<World,'version'|'culture'> & {version:8}
type WorldV7=Omit<WorldV8,'civic'|'version'|'residents'> & {version:7; residents:Omit<Resident,'group'>[]}
type WorldV5=Omit<WorldV7,'version'|'fauna'|'nature'> & {version:5; nature:Pick<World['nature'],'disasters'|'intensity'|'recovery'|'experiment'|'frequency'>}
type WorldV6=Omit<WorldV7,'version'|'residents'|'nature'> & {version:6; residents:Omit<Resident,'pets'|'group'>[]; nature:Omit<World['nature'],'dogs'|'taming'|'domestication'>}
type OldSave = Omit<Save, 'version' | 'world'> & { version: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8; world: WorldV1 | WorldV2 | WorldV3 | WorldV4 | WorldV5 | WorldV6 | WorldV7 | WorldV8 }

function addFamily(w: WorldV1 | WorldV2): WorldV3 {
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
  return { ...w, version: 3, founders: residents.length, residents, social }
}

// Upgrade a copy. Merely listing or opening an old slot must never replace it.
function addEconomy(world:WorldV1|WorldV2|WorldV3):WorldV4 {
  const w = world.version === 3 ? world : addFamily(world)
  if (!w.social?.options) throw new Error('저장된 사회 상태를 읽을 수 없습니다.')
  const { information, aid, legacy, generations } = w.social.options
  const enabled = generations && !legacy
  const options = { information, aid, legacy, generations,
    stockpile: enabled, barter: enabled, inheritance: enabled, skills: enabled }
  // Existing inventories and family ties remain. No retroactive trades or inheritance.
  const residents = w.residents.map(p => ({ ...p, account: createAccount() }))
  return { ...w, version: 4, residents, social: { ...w.social, options }, economy: createEconomy() }
}

function migrate(input: OldSave): Save {
  const { world, selected, favorites, savedAt } = structuredClone(input)
  // There is no reliable way to infer prior conversations or learning.
  const culture=createCulture(world.seed,world.residents.length,{language:false})
  if(world.version===8) return {version:9,selected,favorites,savedAt,world:{...world,version:9,culture}}
  // Pre-M5 saves also have no political institutions.
  const civic=createCivic({politics:false})
  if(world.version===7) {
    const residents=world.residents.map(p=>({...p,group:null}))
    return {version:9,selected,favorites,savedAt,world:{...world,version:9,culture,residents,civic}}
  }
  if(world.version===6 || world.version===5) {
    const residents=world.residents.map(p=>({...p,group:null,pets:[]}))
    const fauna=createFauna()
    if(world.version===6) {
      fauna.animals=world.fauna.animals
      fauna.eaten=world.fauna.eaten
      Object.assign(fauna.counts,world.fauna.counts)
    }
    const nature=settings(world.version===6?{...world.nature,dogs:0}:{...world.nature,wildlife:false})
    return {version:9,selected,favorites,savedAt,world:{...world,version:9,culture,civic,residents,nature,fauna}}
  }
  const w=world.version===4?world:addEconomy(world)
  const residents=w.residents.map(p=>({...p,group:null,pets:[],safety:createSafety()}))
  return {version:9,selected,favorites,savedAt,world:{...w,version:9,culture,civic,residents,fauna:createFauna(),
    nature:settings({disasters:false,wildlife:false}),env:createEnvironment(seedOf('environment:'+w.seed)),relief:createRelief()}}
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
const socialKinds = ['companion','danger','warning','rescue','shelter','repair','migrate', 'share', 'aid', 'repay', 'refuse', 'compete', 'meet', 'discover', 'verify']
const flowKinds = ['deposit','withdraw','redistribute','trade','decline','inherit']
const eventKinds = ['culture','politics','animal','disaster','response', 'start', 'build', 'death', 'gather', 'season', 'weather', 'other', ...socialKinds, ...flowKinds,
  'partner', 'birth', 'adult', 'care', 'learn']

function validContents(w: World | OldSave['world']) {
  const actor = (id: number) => integer(id, w.residents.length) && id > 0
  const water = (i: number) => tile(i) && w.resource[i] === Resource.Water
  if (!w.residents.length || w.residents.length > (w.version >= 3 ? MAX_RESIDENTS : MAX_ACTIVE)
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
      && (p.plan === null || (p.plan && ['explore','gather','settle','build','rest','store','withdraw'].includes(p.plan.goal)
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
  if (new Set(s.pending.map(q => w.civic?.options?.leaders ? q.kind+'-'+q.to : q.to)).size !== s.pending.length) return false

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

const lifeKinds: LifeKind[] = ['companion','arrival','partner','birth','child','care','learn','adult','loss','death','home']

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
          (cause !== 'thirst' && cause !== 'hunger' && cause !== 'age' && cause !== 'bear' && cause !== 'disaster')) return false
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

function validEconomy(w: World) {
  const e = w.economy
  const options = w.social.options
  const flags = [options.stockpile,options.barter,options.inheritance,options.skills]
  if (flags.some(flag => typeof flag !== 'boolean') || (!options.generations && flags.some(Boolean))) return false
  if (!e?.totals || !Array.isArray(e.pending) || e.pending.length>w.residents.length ||
      !Array.isArray(e.ledger) || e.ledger.length>MAX_LEDGER ||
      !Array.isArray(e.visits) || e.visits.length>MAX_VISITS) return false
  const t = e.totals
  if (![t.trades,t.offered,t.declined,t.expired,t.repeated,t.deposited,t.withdrawn,t.redistributed,t.inherited]
      .every(n=>integer(n)) || t.repeated>t.trades || t.redistributed>t.withdrawn ||
      t.offered !== t.trades+t.declined+t.expired+e.pending.length ||
      e.visits.length>t.trades || (!options.barter && t.offered) || (!options.inheritance && t.inherited) ||
      (!options.stockpile && (t.deposited || t.withdrawn))) return false
  const actor = (id:number) => integer(id,w.residents.length) && id>0
  const parties = (a:number,b:number) => actor(a) && actor(b) && a!==b
  const household = (n:number,id:number) => n===-id || (integer(n,w.houses.length) && n>0)
  const history = (rows:{tick:number}[]) => rows.every((r,i) =>
    r && integer(r.tick,w.tick) && (!i || rows[i-1].tick<=r.tick))
  if (!history(e.ledger) || !history(e.visits) ||
      e.visits.some(v=>!position(v) || !parties(v.from,v.to) || v.a===v.b || w.tick-v.tick>=MARKET_WINDOW ||
        !household(v.a,v.from) || !household(v.b,v.to))) return false

  // An offer is not a reservation. The engine checks availability again on the next tick.
  const senders = new Set<number>(), pairs = new Set<number>()
  for (const offer of e.pending) {
    if (!offer || !parties(offer.from,offer.to) || offer.due!==w.tick+1 ||
        !ITEMS.includes(offer.give) || !ITEMS.includes(offer.want) || offer.give===offer.want) return false
    const key = Math.min(offer.from,offer.to)*MAX_RESIDENTS + Math.max(offer.from,offer.to)
    if (senders.has(offer.from) || pairs.has(key)) return false
    senders.add(offer.from)
    pairs.add(key)
  }
  const lastEvent = w.events.at(-1)?.id ?? 0
  function entry(f: Flow) {
    if (!position(f) || !integer(f.tick,w.tick) || !flowKinds.includes(f.kind) ||
        (f.event!==null && (!integer(f.event,lastEvent) || !f.event)) || typeof f.reason!=='string' ||
        !actor(f.from) || !actor(f.to) || !ITEMS.includes(f.item) || !integer(f.quantity) || !f.quantity) return false
    if (f.kind==='trade' || f.kind==='decline') {
      return options.barter && f.from!==f.to && f.quantity===1 &&
        f.received!==null && ITEMS.includes(f.received) && f.received!==f.item
    }
    if (f.received!==null) return false
    if (f.kind==='inherit') {
      const max = CAPACITY[f.item] + (options.stockpile && f.item==='food' ? PANTRY_CAP : 0)
      return options.inheritance && f.from!==f.to && f.quantity<=max
    }
    if (!options.stockpile || f.item!=='food') return false
    return f.kind==='redistribute' ? f.from!==f.to && f.quantity===1 : f.from===f.to && f.quantity<=CAPACITY.food
  }
  if (!e.ledger.every(entry)) return false
  let trades=0, deposited=0, withdrawn=0, inherited=0
  for (const p of w.residents) {
    const a = p.account
    if (!a || !integer(a.pantry,PANTRY_CAP) || (a.pantry && (!options.stockpile || !p.home)) ||
        !stock(a.harvested) || ![a.deposited,a.withdrawn,a.inherited,a.trades].every(n=>integer(n)) ||
        !Array.isArray(a.regulars) || a.regulars.length>MAX_REGULARS || !history(a.regulars) ||
        a.regulars.some(r=>!parties(r.id,p.id) ||
          !integer(r.count,a.trades) || !r.count) || new Set(a.regulars.map(r=>r.id)).size!==a.regulars.length ||
        a.regulars.reduce((sum,r)=>sum+r.count,0)>a.trades ||
        (a.last!==null && (!entry(a.last) || (p.id!==a.last.from && p.id!==a.last.to)))) return false
    if ((p.plan?.goal==='store' || p.plan?.goal==='withdraw') &&
        (!options.stockpile || !p.home || p.plan.target!==tileAt(w.houses[p.home-1]))) return false
    trades+=a.trades
    deposited+=a.deposited
    withdrawn+=a.withdrawn
    inherited+=a.inherited
  }
  return trades===2*t.trades && deposited===t.deposited && withdrawn===t.withdrawn && inherited===t.inherited
}

function validFauna(w:World) {
  const {fauna:f,nature:n}=w
  if(!f || !n || typeof n.wildlife!=='boolean' || !integer(n.bears,40) || !integer(n.dogs,50) ||
     typeof n.taming!=='boolean'||typeof n.domestication!=='boolean'||
     !Array.isArray(f.animals)||f.animals.length>4096 || !stock(f.eaten) || !f.counts ||
     !Object.keys(createFauna().counts).every(k=>integer(f.counts[k as keyof typeof f.counts]))) return false
  const animal=(v:number)=>integer(v,f.animals.length)&&v>0
  const human=(v:number)=>integer(v,w.residents.length)&&v>0
  const meter=(v:number)=>Number.isFinite(v)&&v>=0&&v<=100
  if (w.events.some(e=>(e.animal!==undefined&&!animal(e.animal))||
    (e.bond!==undefined && (typeof e.bond!=='boolean'||!e.animal||e.kind!=='companion')))) return false
  for(const p of w.residents) {
    if(!Array.isArray(p.pets)||new Set(p.pets.map(v=>v.id)).size!==p.pets.length||
      p.pets.some(v=>!animal(v.id)||f.animals[v.id-1]?.species!=='dog'||!signed(v.trust)||
      !integer(v.contacts)||!integer(v.tick,w.tick))) return false
  }
  let living=0
  for(const [i,a] of f.animals.entries()) {
    if(!position(a)||!position(a.den)||a.id!==i+1||!['bear','dog'].includes(a.species)||!uint32(a.rng)||
      !['female','male'].includes(a.sex)||!integer(a.age)||!Number.isSafeInteger(a.born)||a.born>w.tick||
      !integer(a.generation)||a.generation<1||!integer(a.lifespan)||!integer(a.until)||
      !integer(a.sense,13)||!integer(a.range,SIZE)||!integer(a.speed,3)||
      (a.spring!==undefined&&(!tile(a.spring)||w.resource[a.spring]!==Resource.Water))||
      ![a.name,a.reason,a.action,a.cause].every(s=>typeof s==='string')||
      ![a.health,a.thirst,a.hunger,a.fatigue,a.traits?.friendly,a.traits?.aggression,a.traits?.caution,a.traits?.curiosity].every(meter)||
      !Array.isArray(a.diet)||!a.diet.every(d=>d==='food'||d==='water')||
      !Array.isArray(a.memories)||a.memories.some(m=>!position(m)||!integer(m.tick,w.tick)||
        typeof m.text!=='string'||m.human!==null&&!human(m.human)||m.animal!==null&&!animal(m.animal))||
      !Array.isArray(a.humans)||a.humans.some(b=>!human(b.id)||!signed(b.trust)||!integer(b.tick,w.tick))||
      !Array.isArray(a.kin)||a.kin.some(b=>!animal(b.id)||!signed(b.trust)||!integer(b.tick,w.tick))||
      !Array.isArray(a.children)||!Array.isArray(a.parents)||![0,2].includes(a.parents.length)||
      new Set(a.parents).size!==a.parents.length||new Set(a.children).size!==a.children.length||
      a.parents.some(id=>!animal(id)||id>=a.id||a.species!==f.animals[id-1]?.species||!f.animals[id-1]?.children?.includes(a.id))||
      a.children.some(id=>!animal(id)||id<=a.id||!f.animals[id-1]?.parents?.includes(a.id))||
      (a.owner!==null&&(a.species!=='dog'||!human(a.owner)))||
      [a.lastCare,a.watched].some(v=>v!==undefined&&!integer(v,w.tick))||
      [a.former,a.birthHome].some(v=>v!==undefined&&!human(v))|| (a.died!==null&&(!integer(a.died,w.tick)||a.died<a.born))||
      (a.health>0)!==(a.died===null))return false
    if(a.health&&++living>96)return false
  }
  return true
}

function validNature(w:World) {
  const {nature:n,env:e,relief:r}=w
  const finite=(v:number,max=100)=>Number.isFinite(v)&&v>=0&&v<=max
  const actor=(id:number)=>integer(id,w.residents.length)&&id>0
  const event=(id:number)=>integer(id,w.events.at(-1)?.id??0)&&id>0
  const danger=(k:string)=>k==='bear'||Object.hasOwn(hazardLabels,k)
  const memory=(m:RiskMemory)=>position(m)&&integer(m.tick,w.tick)&&danger(m.kind)&&finite(m.severity)&&event(m.event)
    &&(m.from===null||actor(m.from))
  if(!n || typeof n.disasters!=='boolean'||typeof n.experiment!=='boolean'
    || ![n.frequency,n.intensity,n.recovery].every(v=>[.5,1,2].includes(v))
    || !e || !uint32(e.rng) || !finite(e.moisture) || !integer(e.next) || e.next<1
    || !stock(e.losses) || !integer(e.pantryLost)
    || !(e.source instanceof Uint32Array) || e.source.length!==SIZE**2
    || ![e.danger,e.scar,e.blocked,e.pollution].every(a=>a instanceof Uint8Array && a.length===SIZE**2)
    || !Array.isArray(e.incidents) || !r || !r.counts || !integer(r.injuries)||!integer(r.groupMoves)
    || !Array.isArray(r.events) || !Array.isArray(r.pending)) return false
  const ids=new Set<number>()
  for(const h of e.incidents) {
    if(!position(h)||!integer(h.id,e.next-1)||!h.id||ids.has(h.id)||!Object.hasOwn(hazardLabels,h.kind)||
      !integer(h.start,w.tick)||!integer(h.duration)||!h.duration||!integer(h.radius,SIZE)||!h.radius||
      !finite(h.strength)||!stock(h.lost)||typeof h.cause!=='string'||
      ![h.affected,h.pantry,h.damaged,h.collapsed].every(v=>integer(v))||
      h.ended!==null&&(!integer(h.ended,w.tick)||h.ended<h.start)||
      h.recovered!==null&&(!integer(h.recovered,w.tick)||h.ended===null||h.recovered<h.ended))return false
    ids.add(h.id)
  }
  for(let i=0;i<SIZE**2;i++) if(e.danger[i]>100||e.blocked[i]>1||e.danger[i]&&!ids.has(e.source[i]))return false
  const reactions=createRelief().counts
  if(!Object.keys(reactions).every(k=>integer(r.counts[k as keyof typeof reactions]))||
    r.events.some(q=>!position(q)||!event(q.event)||!integer(q.tick,w.tick)||!Object.hasOwn(reactions,q.kind)||
      !Array.isArray(q.actors)||!q.actors.length||!q.actors.every(actor)||!danger(q.danger)||typeof q.reason!=='string'||
      q.leader!==undefined&&!actor(q.leader))||
    r.pending.some(q=>!actor(q.from)||!actor(q.to)||q.due!==w.tick+1||!memory(q.memory)))return false
  return w.houses.every(h=>h.integrity===undefined||finite(h.integrity))&&w.residents.every(p=>{
    const s=p.safety
    return s&&[s.fear,s.cold,s.injury].every(v=>finite(v))&&integer(s.at,w.tick)&&integer(s.help)
      &&(s.goal===null||tile(s.goal))&&(s.response===null||Object.hasOwn(reactions,s.response))
      &&typeof s.reason==='string'&&(s.fatal===null||danger(s.fatal))
      &&(s.displaced===null||integer(s.displaced,w.houses.length))
      &&Array.isArray(s.scars)&&s.scars.length<=6&&s.scars.every(memory)
  })
}

function validCivic(w:World) {
  const c=w.civic
  if(!c?.options || !c.counts || !civicKeys.every(k=>typeof c.options[k]==='boolean') ||
    !civicKinds.every(k=>integer(c.counts[k])) ||
    ![c.groups,c.events,c.ledger,c.dispatches,c.contributions,c.refusals,c.rations].every(Array.isArray) ||
    c.events.length>256 || c.ledger.length>192 || !integer(c.directions) ||
    !integer(c.alerts) || !integer(c.escorts,c.alerts))return false
  const o=c.options
  if(!o.politics && (o.leaders||o.reserves||o.collective||c.groups.length||c.events.length) ||
    o.politics && (!w.social.options.generations||!w.social.options.skills||w.social.options.legacy) ||
    !o.collective && (c.alerts||c.dispatches.length||c.counts.supply) ||
    !o.leaders && (c.directions||c.counts.elect||c.counts.succeed) ||
    !o.reserves && c.ledger.length)return false
  const actor=(id:number)=>id>0&&integer(id,w.residents.length)
  const group=(id:number)=>id>0&&integer(id,c.groups.length)
  const event=(n:number)=>n>0&&integer(n,w.events.at(-1)?.id??0)
  const members=new Set<number>()
  const unique=(a:number[])=>Array.isArray(a)&&new Set(a).size===a.length
  const items=['food','water'] as const
  for(const [index,g] of c.groups.entries()){
    if(!position(g)||g.id!==index+1||typeof g.name!=='string'||!integer(g.born,w.tick)||
      !unique(g.parents)||!g.parents.every(id=>group(id)&&id<g.id)||!unique(g.members)||
      g.members.length>24||(g.ended===null)!==!!g.members.length ||
      g.ended!==null&&(!integer(g.ended,w.tick)||g.ended<g.born)||
      g.last!==null&&!event(g.last)||!integer(g.expires)||!integer(g.term)||
      !['need','equal','none'].includes(g.rule)||!Array.isArray(g.relations)||
      g.former!==undefined&&!actor(g.former)||g.power!==undefined&&!score(g.power)||
      (g.leader!==null?(!o.leaders||!g.members.includes(g.leader)||!g.term):g.term!==0)||
      !items.every(k=>integer(g.store?.[k],PUBLIC_CAP)))return false
    for(const id of g.members) {
      if(!actor(id)||members.has(id)||w.residents[id-1].group!==g.id||!w.residents[id-1].health)return false
      members.add(id)
    }
    if(g.factions!==undefined&&(!Array.isArray(g.factions)||!g.factions.every(f=>f&&typeof f.name==='string'&&
      unique(f.members)&&f.members.every(id=>g.members.includes(id)))))return false
    if(!g.relations.every(r=>r&&group(r.other)&&r.other!==g.id&&integer(r.until)&&
      ['trade','conflict'].includes(r.status)&&c.groups[r.other-1]?.relations?.some(b=>b.other===g.id&&
        b.status===r.status&&b.until===r.until)))return false
  }
  if(w.residents.some(p=>(p.group!==null)!==members.has(p.id))||
    w.events.some(e=>e.kind==='politics'&&(e.group===undefined||!group(e.group))))return false
  for(const k of items){
    if(![c.deposited,c.withdrawn,c.lost,c.supplied].every(s=>s&&integer(s[k]))||
      !o.reserves&&c.deposited[k]!==0||!o.collective&&c.supplied[k]!==0||
      c.groups.reduce((n,g)=>n+g.store[k],0)!==c.deposited[k]-c.withdrawn[k]-c.lost[k])return false
  }
  if(![c.contributions,c.refusals].every(list=>list.every((n,id)=>actor(id)&&integer(n)))||
    !c.rations.every((a,id)=>actor(id)&&a&&integer(a.tick,w.tick)&&group(a.group)&&a.quantity===1))return false
  return c.events.every((e,i)=>position(e)&&event(e.event)&&(!i||c.events[i-1].event<e.event)&&
    integer(e.tick,w.tick)&&group(e.group)&&(e.other===null||group(e.other))&&civicKinds.includes(e.kind)&&
    (e.previous===null||event(e.previous)&&e.previous<e.event)&&
    typeof e.reason==='string'&&typeof e.result==='string'&&Array.isArray(e.actors)&&e.actors.every(actor)&&
    (e.votes===undefined||Array.isArray(e.votes)&&e.votes.every(v=>v&&actor(v.voter)&&typeof v.reason==='string'&&
      (e.kind==='elect'||e.kind==='succeed'?v.choice===0||actor(v.choice):signed(v.choice,1)))&&
      unique(e.votes.map(v=>v.voter))))&&
    c.ledger.every(f=>f&&integer(f.tick,w.tick)&&group(f.group)&&typeof f.reason==='string'&&
      items.includes(f.item)&&integer(f.quantity,PUBLIC_CAP)&&f.quantity>0&&
      ['deposit','withdraw','transfer','loss'].includes(f.kind)&&
      (f.kind==='transfer'?f.other!==null&&group(f.other)&&f.group!==f.other:f.other===null)&&
      (f.kind==='deposit'||f.kind==='withdraw'?f.actor!==null&&actor(f.actor):f.actor===null))&&
    c.dispatches.every(a=>a&&a.due===w.tick+1&&group(a.group)&&actor(a.from)&&actor(a.to)&&a.from!==a.to&&
      event(a.event)&&w.relief.pending.some(q=>q.to===a.to&&q.from===a.from&&q.due===a.due))
}

function validCulture(w:World) {
  const c=w.culture
  if (!c?.options || !c.counts || !cultureKeys.every(k=>typeof c.options[k]==='boolean') ||
    !cultureKinds.every(k=>integer(c.counts[k])) || c.seed!==seedOf('culture:'+w.seed) ||
    !Array.isArray(c.words) || c.words.length>MAX_WORDS || typeof c.full!=='boolean' ||
    c.full && c.words.length!==MAX_WORDS ||
    !Array.isArray(c.events) || c.events.length>MAX_CULTURE_EVENTS ||
    !Array.isArray(c.pending) || !Array.isArray(c.speakers) || c.speakers.length!==w.residents.length ||
    !integer(c.sent) || !integer(c.heard,c.sent) || !integer(c.expired,c.sent) ||
    c.sent!==c.heard+c.expired+c.pending.length || !integer(c.warningDelay,c.warnings*w.tick) ||
    c.warningDelay<c.warnings || c.family+c.trade+c.warnings>c.heard ||
    ![c.understood,c.family,c.cross,c.warnings,c.trade].every(n=>integer(n,c.heard)))return false
  const {language,variation,teaching,imitation}=c.options
  if (!language && (variation || teaching || imitation || c.words.length || c.sent || c.events.length ||
    cultureKinds.some(k=>c.counts[k])) || !variation && (c.counts.mutate || c.counts.shift) ||
    !teaching && (c.family || c.counts.teach) ||
    !imitation && (c.counts.discover || c.counts.imitate || c.counts.custom))return false
  const actor=(id:number)=>id>0 && integer(id,w.residents.length)
  const other=(id:number,person:number)=>actor(id) && id!==person
  const word=(id:number)=>id>0 && integer(id,c.words.length)
  const skill=(k:string)=>k==='water'||k==='food'||k==='store'

  // Birth order makes the complete word lineage acyclic even when its older
  // events and authors have disappeared from the active population.
  const origins={coin:0,mutate:0,shift:0}
  for(const [i,v] of c.words.entries()){
    if(!position(v) || v.id!==i+1 || !actor(v.creator) || !integer(v.tick,w.tick) ||
      typeof v.form!=='string' || !/^[가-힣]{2}$/.test(v.form) || !concepts.includes(v.concept) ||
      v.group!==null && !(v.group>0 && integer(v.group,w.civic.groups.length)))return false
    if(v.kind==='coin'){
      if(v.parent!==null)return false
    }else{
      if(!variation || v.parent===null || !word(v.parent) || v.parent>=v.id)return false
      const original=c.words[v.parent-1]
      if(original.tick>v.tick)return false
      if(v.kind==='mutate'){
        if(original.concept!==v.concept || original.form===v.form)return false
      }else if(v.kind!=='shift' || original.concept===v.concept || original.form!==v.form)return false
    }
    origins[v.kind]++
  }
  if(origins.coin!==c.counts.coin || origins.mutate!==c.counts.mutate || origins.shift!==c.counts.shift)return false

  let sent=0,heard=0,understood=0
  for(const [i,s] of c.speakers.entries()){
    if(!s || !Array.isArray(s.lexicon) || !Array.isArray(s.practices) ||
      !integer(s.spoken,c.sent) || !integer(s.heard,c.heard) || !integer(s.understood,s.heard) ||
      s.lastContact!==null && !integer(s.lastContact,w.tick) ||
      !language && (s.lexicon.length || s.lastContact!==null) || !imitation && s.practices.length)return false
    sent+=s.spoken
    heard+=s.heard
    understood+=s.understood
    const known=new Set<string>()
    for(const entry of s.lexicon){
      if(!entry || !word(entry.word) || c.words[entry.word-1].concept!==entry.concept ||
        known.has(entry.concept) || !score(entry.confidence) || typeof entry.verified!=='boolean' ||
        !integer(entry.uses) || !integer(entry.last,w.tick) || !integer(entry.first,entry.last) ||
        c.words[entry.word-1].tick>entry.first ||
        entry.from!==null && !other(entry.from,i+1))return false
      known.add(entry.concept)
    }
    known.clear()
    for(const p of s.practices){
      if(!p || !skill(p.skill) || known.has(p.skill) || !integer(p.level,100) || !p.level ||
        p.level>90 && p.level!==100 || !integer(p.uses) || !integer(p.last,w.tick) ||
        (p.learned===null ? p.level>=60 || p.from!==null : p.level<60 || !integer(p.learned,p.last)) ||
        p.from!==null && !other(p.from,i+1))return false
      if(p.mentor!==undefined || p.observed!==undefined || p.seen!==undefined){
        if(p.mentor===undefined || !other(p.mentor,i+1) || p.observed===undefined || !integer(p.observed,p.last) ||
          !p.seen || !integer(p.seen))return false
      }
      known.add(p.skill)
    }
  }
  if(sent!==c.sent || heard!==c.heard || understood!==c.understood)return false
  const pending=new Set<string>()
  for(const m of c.pending){
    if(!m || !actor(m.from) || !other(m.to,m.from) || !word(m.word) ||
      m.due!==w.tick+1 || !contexts.includes(m.context) || !teaching && m.context==='family' ||
      m.observed!==undefined && (m.context!=='warning' || !integer(m.observed,w.tick)))return false
    const key=[m.from,m.to,m.context].join('/')
    if(pending.has(key))return false
    pending.add(key)
  }

  const latest=w.events.at(-1)?.id??0
  const visible=new Map(w.events.map(e=>[e.id,e]))
  let previous=0
  for(const e of c.events){
    if(!position(e) || !integer(e.tick,w.tick) || !cultureKinds.includes(e.kind) ||
      !integer(e.event,latest) || e.event<=previous || !c.counts[e.kind] ||
      !Array.isArray(e.actors) || e.actors.length<1 || e.actors.length>2 || !actor(e.actors[0]) ||
      e.actors.length===2 && !other(e.actors[1],e.actors[0]) ||
      e.word!==null && (!word(e.word) || c.words[e.word-1].tick>e.tick) ||
      e.practice!==undefined && (!imitation || !skill(e.practice)) ||
      e.context!==undefined && !contexts.includes(e.context) ||
      typeof e.cause!=='string' || typeof e.result!=='string')return false
    const same=visible.get(e.event)
    if(same && (same.kind!=='culture' || same.tick!==e.tick || (same.word??null)!==e.word ||
      same.actors.length!==e.actors.length || same.actors.some((id,i)=>id!==e.actors[i])))return false
    previous=e.event
  }
  return w.events.every(e=>(language || e.kind!=='culture') &&
    (e.word===undefined || e.kind==='culture' && word(e.word) && c.words[e.word-1].tick<=e.tick))
}

// v9 slots saved before the chronicle have no archive. A later observation
// will start a new partial year. Do not rewrite or backfill the source slot.
function validChronicle(w:World){
  const archive=w.chronicle
  if(archive===undefined)return true
  if(!archive?.current || !Array.isArray(archive.past) || archive.past.length>MAX_YEARS)return false
  const latest=w.events.at(-1)?.id??0
  const live=new Map(w.events.map(e=>[e.id,e]))
  const count=w.residents.length
  const base=archive.current
  const firstYear=yearAt(w.tick)-archive.past.length
  let previous=0
  for(const [offset,row] of [...archive.past,base].entries()){
    if(!row || !integer(row.start,w.tick) || yearAt(row.start)!==firstYear+offset ||
      (offset && yearAt(row.start-1)===yearAt(row.start)) ||
      !Array.isArray(row.samples) || row.samples.length>samples.length ||
      !integer(row.births,count) || !integer(row.deaths,count) || !integer(row.adults,count) ||
      !integer(row.incidents,w.env.next-1) || !integer(row.warnings,w.relief.counts.warn) ||
      !integer(row.flights,w.relief.counts.flee) || !integer(row.words,w.culture.words.length) ||
      !integer(row.trades,w.economy.totals.trades))return false
    if(offset<archive.past.length){
      const r=archive.past[offset]
      if(!integer(r.alive,MAX_ACTIVE) || !integer(r.young,r.alive) || !integer(r.thirst,r.deaths) ||
        !integer(r.generation,count) || (!!r.alive!==!!r.generation))return false
    }
    const seen=new Set<string>()
    for(const e of row.samples){
      if(!position(e)||!integer(e.id,latest)||e.id<=previous||!integer(e.tick,w.tick)||e.tick<row.start||
        yearAt(e.tick)!==firstYear+offset || !(samples as readonly string[]).includes(e.kind) ||
        seen.has(e.kind) || !Array.isArray(e.actors) || !e.actors.every((n:number)=>integer(n,count)&&n>0) ||
        ![e.text,e.cause,e.result].every(s=>typeof s==='string') ||
        (e.previous!==null && (!integer(e.previous,e.id-1)||!e.previous)) ||
        (e.kind==='politics' ? !e.group || !integer(e.group,w.civic.groups.length) : e.group!==undefined) ||
        (e.word!==undefined && (e.kind!=='culture'||!e.word||!integer(e.word,w.culture.words.length)||w.culture.words[e.word-1].tick>e.tick)) ||
        (e.incident!==undefined && (!e.incident||!integer(e.incident,w.env.next-1))))return false
      const same=live.get(e.id)
      if(same && (same.tick!==e.tick || same.kind!==e.kind || same.x!==e.x || same.y!==e.y ||
        same.text!==e.text || same.cause!==e.cause || same.result!==e.result ||
        same.group!==e.group || same.word!==e.word || same.incident!==e.incident || same.previous!==e.previous ||
        same.actors.length!==e.actors.length || !same.actors.every((n,i)=>e.actors[i]===n)))return false
      seen.add(e.kind)
      previous=e.id
    }
    if(seen.has('birth')!==!!row.births || seen.has('death')!==!!row.deaths)return false
  }
  return true
}

export function decode(value: unknown): Save {
  const s = value as Save | OldSave
  if (!integer(s?.version,9) || s.version<1 || s.world?.version !== s.version) {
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
  const save = s.version === 9 ? s : migrate(s)
  if (!validSocial(save.world)) throw new Error('저장된 사회 상태를 읽을 수 없습니다.')
  if (!validFamily(save.world)) throw new Error('저장된 가족과 생애 기록을 읽을 수 없습니다.')
  if (!validEconomy(save.world)) throw new Error('저장된 경제 상태를 읽을 수 없습니다.')
  if (!validFauna(save.world)) throw new Error('저장된 동물과 혈통을 읽을 수 없습니다.')
  if (!validNature(save.world)) throw new Error('저장된 자연환경을 읽을 수 없습니다.')
  if (!validCivic(save.world)) throw new Error('저장된 집단과 공동 재고를 읽을 수 없습니다.')
  if (!validCulture(save.world)) throw new Error('저장된 언어와 문화 기록을 읽을 수 없습니다.')
  if (!validContinuity(save.world)) throw new Error('정착 기록과 우물·위험 신호를 읽을 수 없습니다.')
  if (!validChronicle(save.world)) throw new Error('저장된 연대기와 연도별 기록을 읽을 수 없습니다.')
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
