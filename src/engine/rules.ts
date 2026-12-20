import { SIZE, Terrain, type Point, type Stock } from './types.ts'

export const CAPACITY: Stock = { food: 4, water: 4, wood: 4, stone: 2 }
export const RESOURCE_MAX = [0, 5, 8, 6, 12] as const
export const ITEMS = ['food', 'wood', 'stone', 'water'] as const
export const ITEM_LABELS = ['열매', '목재', '돌', '물'] as const
export const emptyStock = (): Stock => ({ food: 0, water: 0, wood: 0, stone: 0 })
export const tile = (p: Point) => p.y * SIZE + p.x
export const point = (i: number): Point => ({ x: i % SIZE, y: Math.floor(i / SIZE) })
export const walkable = (terrain: number) => terrain !== Terrain.Sea && terrain !== Terrain.River
export const distance = (a: Point, b: Point) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
export const VISION = 13
export const BEDS = 3
