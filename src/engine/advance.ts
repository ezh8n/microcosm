import { TICKS_PER_YEAR, type World } from './types.ts'
import { step } from './simulation.ts'

// The worker advances the same fixed ticks used for normal playback, with a strict
// upper bound even on uninhabited islands. No family event is created by seeking.
export function advanceUntil(w:World,until:'year'|'birth'|'family') {
  const from=w.tick
  if (until==='year') step(w,TICKS_PER_YEAR)
  else {
    const kinds = until==='birth' ? ['birth'] : ['partner','birth','adult','death']
    for (let i=0;i<TICKS_PER_YEAR;i++) {
      step(w)
      const last=w.events.at(-1)
      if (last?.tick!==w.tick) continue
      for (let j=w.events.length-1;j>=0 && w.events[j].tick===w.tick;j--) {
        const e=w.events[j]
        if (kinds.includes(e.kind)) return {ticks:w.tick-from,event:e.id,child:e.kind==='birth'?e.actors[0]:null}
      }
    }
  }
  return {ticks:w.tick-from,event:null,child:null}
}
