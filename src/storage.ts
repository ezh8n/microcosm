import { SIZE, type World } from './engine/types.ts'

export interface Save {
  version: 1
  world: World
  selected: number
  favorites: number[]
  savedAt: number
}

export function decode(value: unknown): Save {
  const s = value as Save
  if (s?.version !== 1 || s.world?.version !== 1) throw new Error('지원하지 않는 저장 버전입니다.')
  const w = s.world
  if (![w.amount, w.terrain, w.resource].every(a => a instanceof Uint8Array && a.length === SIZE ** 2)
    || !Array.isArray(w.residents) || !Array.isArray(w.events) || !Array.isArray(w.houses)
    || !Array.isArray(w.depleted) || !Array.isArray(s.favorites) || !w.totals || !Number.isInteger(w.rng)
    || !w.residents.some(r => r.id === s.selected) || !Number.isSafeInteger(w.tick) || w.tick < 0) {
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
