import { advanceUntil } from './engine/advance.ts'
import { createWorld, step } from './engine/index.ts'
import type { World } from './engine/types.ts'
import { tickDuration, type Command, type Snapshot, type Speed } from './protocol.ts'

let world: World
let speed: Speed | 0 = 0
let last = 0
let remainder = 0
let timer: ReturnType<typeof setInterval> | undefined

function send(reset = false,advanced?:Snapshot['advanced']) {
  self.postMessage({ world, speed, reset, advanced } satisfies Snapshot)
}

function advance() {
  const now = performance.now()
  // Discard long background stalls instead of simulating hours on tab resume.
  remainder += Math.min(250, now - last)
  last = now
  const dt = tickDuration(speed)
  if (!dt || remainder < dt) return
  const n = Math.floor(remainder / dt)
  remainder -= n * dt
  step(world, n)
  send()
}

self.onmessage = ({ data }: MessageEvent<Command>) => {
  clearInterval(timer)
  remainder = 0
  switch (data.type) {
    case 'create':
      world = createWorld(data.seed, data.population, data.options)
      speed = 1
      break
    case 'restore':
      world = data.world
      speed = 0
      break
    case 'play':
      speed = data.speed
      break
    case 'advance':
      speed = 0
      send(false,advanceUntil(world,data.until))
      return
    case 'step':
      speed = 0
      step(world, 1)
      break
  }
  send(data.type === 'create' || data.type === 'restore')
  last = performance.now()
  if (speed) timer = setInterval(advance, Math.min(50, tickDuration(speed)))
}
