import { addAnimal } from './engine/animals.ts'
import { ignite } from './engine/disasters.ts'
import { hazardLabels } from './engine/ecology.ts'
import { advanceUntil } from './engine/advance.ts'
import { createWorld, step } from './engine/index.ts'
import type { World } from './engine/types.ts'
import { tickDuration, type Command, type Snapshot, type Speed } from './protocol.ts'

let world: World
let speed: Speed | 0 = 0
let last = 0
let remainder = 0
let timer: ReturnType<typeof setInterval> | undefined
let outstanding = 0

function send(reset = false,advanced?:Snapshot['advanced'],added?:number|null) {
  outstanding++
  self.postMessage({ world, speed, reset, advanced, added } satisfies Snapshot)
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
  // At 50× we simulate 200 ticks/s. Never queue the next periodic world
  // copy while the observer is still processing a previous one.
  if (!outstanding) send()
}

self.onmessage = ({ data }: MessageEvent<Command>) => {
  if (data.type === 'received') {
    outstanding = Math.max(0, outstanding - 1)
    return
  }
  // Control commands always reply, even with an unacknowledged snapshot.
  clearInterval(timer)
  remainder = 0
  switch (data.type) {
    case 'create':
      world = createWorld(data.seed, data.population, data.options)
      speed = 1
      break
    case 'animal':
      if (world.nature.experiment && (data.species==='bear'||data.species==='dog') &&
        [data.x,data.y].every(v=>Number.isInteger(v) && v>=0 && v<256)) {
        speed=0
        const a=addAnimal(world,data.species,{x:data.x,y:data.y})
        send(false,undefined,a?.id??null)
        return
      }
      break
    case 'disaster':
      if (world.nature.experiment && Object.hasOwn(hazardLabels,data.kind) &&
        [data.x,data.y].every(v=>Number.isInteger(v) && v>=0 && v<256)) {
        speed=0
        ignite(world,data.kind,{x:data.x,y:data.y})
      }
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
  if (speed) timer = setInterval(advance, speed === 10 ? 25 : 50)
}
