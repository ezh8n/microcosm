import { TICKS_PER_YEAR, DAYS_PER_SEASON, TICKS_PER_DAY, type World } from './types.ts'
import { step } from './simulation.ts'

// The worker advances the same fixed ticks used for normal playback, with a strict
// upper bound even on uninhabited islands. No family event is created by seeking.
export function advanceUntil(w:World,until:'year'|'birth'|'family'|'winter'|'trade'|'disaster'|'encounter'|'bond'|'group'|'vote'|'dialogue'|'innovation') {
  const from=w.tick
  if (until==='year') step(w,TICKS_PER_YEAR)
  else if (until==='winter') {
    const winter=3*DAYS_PER_SEASON*TICKS_PER_DAY - TICKS_PER_DAY/3
    step(w,(winter-w.tick%TICKS_PER_YEAR+TICKS_PER_YEAR)%TICKS_PER_YEAR || TICKS_PER_YEAR)
  } else {
    const language=until==='dialogue'||until==='innovation'
    const seek=until==='dialogue'?['learn','borrow','mutate','shift','miss','teach']:['discover','imitate','custom','mutate','shift']
    const kinds = language?['culture']:until==='group'||until==='vote'?['politics']: until==='bond' ? ['companion'] : until==='encounter' ? ['animal','response'] : until==='disaster' ? ['disaster'] : until==='trade' ? ['trade'] : until==='birth' ? ['birth'] : ['partner','birth','adult','death']
    for (let i=0;i<TICKS_PER_YEAR;i++) {
      step(w)
      const last=w.events.at(-1)
      if (last?.tick!==w.tick) continue
      for (let j=w.events.length-1;j>=0 && w.events[j].tick===w.tick;j--) {
        const e=w.events[j]
        if (language && (e.kind!=='culture'||!w.culture.events.some(m=>m.event===e.id && seek.includes(m.kind))))continue
        if ((until==='group'||until==='vote') && !w.civic.events.some(v=>v.event===e.id && (until==='group'?v.kind==='found':v.kind==='vote'))) continue
        if (until==='bond' && !e.bond) continue
        if (until==='encounter' && (!e.animal || w.fauna.animals[e.animal-1].species!=='bear' || !e.actors.length)) continue
        if (until==='disaster' && !w.env.incidents.some(d=>d.id===e.incident && d.start===w.tick)) continue
        if (kinds.includes(e.kind)) return {ticks:w.tick-from,event:e.id,child:e.kind==='birth'?e.actors[0]:null}
      }
    }
  }
  return {ticks:w.tick-from,event:null,child:null}
}
