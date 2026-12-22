import { rememberEvent } from './chronicle.ts'
import type { Item, Point, World, WorldEvent } from './types.ts'

export function createLog(w: World, kind: WorldEvent['kind'], where: Point, actors: number[],
  text: string, cause: string, result: string, resource?: Item) {
  const previous = w.events.findLast(e => actors.length ? e.actors.includes(actors[0]) : !e.actors.length)
  const id = (w.events.at(-1)?.id ?? 0) + 1
  w.events.push({ id, tick: w.tick, kind, x: where.x, y: where.y, actors, text, cause, result,
    previous: previous?.id ?? null, resource })
  rememberEvent(w,w.events.at(-1)!)
  if (w.events.length > 200) w.events.shift()
  return id
}
