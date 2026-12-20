import { SIZE, type Point, type House, type Resident, type World } from './types.ts'
import { tile, VISION, walkable } from './rules.ts'

// Derived data never enters a save. No iteration order of a Set or Map affects a decision.
const caches = new WeakMap<World, SpatialIndex>()
const BLOCK = 8
const COLUMNS = SIZE / BLOCK
const bucketId = (x: number, y: number) => Math.floor(x / BLOCK) + COLUMNS * Math.floor(y / BLOCK)

export class SpatialIndex {
  private readonly cells = new Map<number, Set<number>>()
  private readonly shelters = new Map<number, House[]>()
  private readonly buckets: number[][][] = Array.from({ length: COLUMNS ** 2 },
    () => [[], [], [], [], []])
  readonly occupants = new Map<number, number>()
  readonly reservations = new Uint16Array(SIZE ** 2)

  constructor(world: World) {
    for (const h of world.houses) this.register(h)
    for (let i = 0; i < world.resource.length; i++) {
      const kind = world.resource[i]
      if (kind) this.buckets[bucketId(i % SIZE, Math.floor(i / SIZE))][kind].push(i)
    }
    for (const p of world.residents) {
      if (p.action === 'dead') continue
      this.add(p)
      if (p.home !== null) this.occupants.set(p.home, (this.occupants.get(p.home) ?? 0) + 1)
      if (p.plan) this.reservations[p.plan.target]++
    }
  }

  register(h: House) {
    const id = bucketId(h.x, h.y)
    const houses = this.shelters.get(id) ?? []
    houses.push(h)
    this.shelters.set(id, houses)
  }

  nearby(p: Point): House[] {
    const houses: House[] = []
    for (let y = Math.floor((p.y - VISION) / BLOCK); y <= Math.floor((p.y + VISION) / BLOCK); y++) {
      for (let x = Math.floor((p.x - VISION) / BLOCK); x <= Math.floor((p.x + VISION) / BLOCK); x++) {
        const local = this.shelters.get(x + COLUMNS * y)
        if (local) houses.push(...local)
      }
    }
    return houses.filter(h => Math.max(Math.abs(h.x - p.x), Math.abs(h.y - p.y)) <= VISION)
  }

  add(p: Resident) {
    const i = tile(p)
    let ids = this.cells.get(i)
    if (!ids) this.cells.set(i, ids = new Set())
    ids.add(p.id)
  }

  remove(p: Resident) {
    const i = tile(p)
    const ids = this.cells.get(i)!
    ids.delete(p.id)
    if (!ids.size) this.cells.delete(i)
  }

  count(i: number) {
    return this.cells.get(i)?.size ?? 0
  }

  // Never rely on Set insertion order. A restored cache inserts in ID order
  // while the running index has been updated by movement.
  neighbors(w: World, p: Point & {id?:number}, radius: number) {
    const result: Resident[] = []
    for (let y = Math.max(0,p.y-radius); y <= Math.min(SIZE-1,p.y+radius); y++) {
      for (let x = Math.max(0,p.x-radius); x <= Math.min(SIZE-1,p.x+radius); x++) {
        const ids = this.cells.get(y * SIZE + x)
        if (ids) for (const id of ids) if (id !== p.id) result.push(w.residents[id-1])
      }
    }
    return result.sort((a,b) => a.id-b.id)
  }

  // Look only in intersecting buckets and score sources inside the local sight square.
  nearest(w: World, p: Point, kind: number, vision=VISION, avoidClaims=true) {
    let best = -1
    let cost = Infinity
    const x0 = Math.floor((p.x - vision) / BLOCK), y0 = Math.floor((p.y - vision) / BLOCK)
    const x1 = Math.floor((p.x + vision) / BLOCK), y1 = Math.floor((p.y + vision) / BLOCK)
    for (let j = Math.max(y0, 0); j <= Math.min(y1, COLUMNS - 1); j++) {
      for (let k = Math.max(x0, 0); k <= Math.min(x1, COLUMNS - 1); k++) {
        for (const i of this.buckets[k + COLUMNS * j][kind]) {
          if (!w.amount[i] || w.env.blocked[i] || w.env.pollution[i] && kind===4) continue
          const dx = Math.abs(p.x - i % SIZE), dy = Math.abs(p.y - Math.floor(i / SIZE))
          if (Math.max(dx, dy) > vision) continue
          const score = Math.max(dx, dy) + .3 * Math.min(dx, dy) + (avoidClaims ? 3 * this.reservations[i] : 0)
          if (score < cost) {
            best = i
            cost = score
          }
        }
      }
    }
    return best
  }
}

export function indexFor(world: World) {
  let index = caches.get(world)
  if (!index) caches.set(world, index = new SpatialIndex(world))
  return index
}

const directions = [-1, 1, -SIZE, SIZE, -SIZE-1, -SIZE+1, SIZE-1, SIZE+1]
const queue = new Int32Array((VISION * 2 + 1) ** 2)
const back = new Int32Array(SIZE ** 2)
const visited = new Uint32Array(SIZE ** 2)
let epoch = 0

function passable(w: World, i: number, dx: number, dy: number) {
  if (w.env.blocked[i + dx + dy * SIZE] || !walkable(w.terrain[i + dx + dy * SIZE])) return false
  return !dx || !dy || (!w.env.blocked[i+dx] && !w.env.blocked[i+dy*SIZE] && walkable(w.terrain[i + dx]) && walkable(w.terrain[i + dy * SIZE]))
}

// Try a straight walk first. A blocked route triggers a bounded BFS, never a global search.
// The route is reversed so taking a step is a constant-time pop().
export function route(w: World, p: Point, target: number): number[] | null {
  const tx = target % SIZE, ty = Math.floor(target / SIZE)
  const start = tile(p)
  const path: number[] = []
  let x = p.x, y = p.y
  while (x !== tx || y !== ty) {
    const dx = Math.sign(tx - x), dy = Math.sign(ty - y)
    if (!passable(w, x + y * SIZE, dx, dy)) break
    x += dx
    y += dy
    path.push(x + y * SIZE)
  }
  if (x === tx && y === ty) return path.reverse()
  path.length = 0
  epoch = (epoch + 1) >>> 0
  if (!epoch) {
    visited.fill(0)
    epoch = 1
  }
  queue[0] = start
  visited[start] = epoch
  let tail = 1
  for (let head = 0; head < tail; head++) {
    const i = queue[head]
    for (const delta of directions) {
      const n = i + delta
      if (visited[n] === epoch) continue
      const dx = n % SIZE - i % SIZE
      const dy = Math.floor(n / SIZE) - Math.floor(i / SIZE)
      if (Math.abs(n % SIZE - p.x) > VISION || Math.abs(Math.floor(n / SIZE) - p.y) > VISION) continue
      if (!passable(w, i, dx, dy)) continue
      back[n] = i
      if (n === target) {
        for (let a = n; a !== start; a = back[a]) path.push(a)
        return path
      }
      visited[n] = epoch
      queue[tail++] = n
    }
  }
  return null
}
