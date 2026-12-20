import { SIZE, Terrain, type Point, type Stock, type World } from './engine/types.ts'
import { CAPACITY, ITEMS, RESOURCE_MAX } from './engine/rules.ts'

export interface Save {
  version: 1
  world: World
  selected: number
  favorites: number[]
  savedAt: number
}

function integer(n: number, max = Number.MAX_SAFE_INTEGER) {
  return Number.isSafeInteger(n) && n >= 0 && n <= max
}

const position = (p: Point) => integer(p.x,SIZE-1) && integer(p.y,SIZE-1)
const tile = (i: number) => integer(i,SIZE**2-1)
const stock = (s: Stock) => s && ITEMS.every(key=>integer(s[key]))

function validContents(w: World) {
  if (!w.residents.length || w.residents.length > 1000 || !integer(w.totals.steps)
      || !stock(w.totals.consumed) || !stock(w.totals.regrown) || !stock(w.totals.gathered)
      || typeof w.seed !== 'string' || !Number.isFinite(w.temperature)
      || !['맑음','흐림','비','눈'].includes(w.weather)) return false
  for (let i=0; i<w.terrain.length; i++) {
    if (w.terrain[i] > Terrain.Bridge || w.resource[i] >= RESOURCE_MAX.length ||
        w.amount[i] > RESOURCE_MAX[w.resource[i]]) return false
  }
  return w.houses.every((h,i)=> h.id === i+1 && position(h))
    && w.depleted.every(tile)
    && w.residents.every((p,i) => p.id === i+1 && position(p)
      && typeof p.name === 'string' && typeof p.reason === 'string' && integer(p.age) && integer(p.until)
      && ['eat','drink','gather','move','rest','build','explore','dead'].includes(p.action)
      && [p.health,p.hunger,p.thirst,p.fatigue].every(v => Number.isFinite(v) && v>=0 && v<=100)
      && (p.home === null || (integer(p.home,w.houses.length) && p.home>0))
      && (p.spring === null || tile(p.spring))
      && (p.plan === null || (p.plan && tile(p.plan.target) && Array.isArray(p.plan.route) && p.plan.route.every(tile)))
      && stock(p.inventory) && ITEMS.every(key => p.inventory[key]<=CAPACITY[key]))
    && w.events.every(e => integer(e.id) && integer(e.tick,w.tick) && position(e)
      && [e.text,e.cause,e.result].every(v => typeof v==='string') && Array.isArray(e.actors)
      && e.actors.every(id => integer(id,w.residents.length) && id>0))
}

export function decode(value: unknown): Save {
  const s = value as Save
  if (s?.version !== 1 || s.world?.version !== 1) throw new Error('지원하지 않는 저장 버전입니다.')
  const w = s.world
  if (![w.amount, w.terrain, w.resource].every(a => a instanceof Uint8Array && a.length === SIZE ** 2)
    || !Array.isArray(w.residents) || !Array.isArray(w.events) || !Array.isArray(w.houses)
    || !Array.isArray(w.depleted) || !Array.isArray(s.favorites) || !w.totals || !integer(w.rng,0xffffffff)
    || !integer(w.tick) || !integer(s.savedAt) || !validContents(w)
    || ![s.selected,...s.favorites].every(id=> integer(id,w.residents.length) && id>0)) {
    throw new Error('저장된 세계를 읽을 수 없습니다.')
  }
  return s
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
