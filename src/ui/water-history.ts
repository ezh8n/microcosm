import type { World, WorldEvent } from '../engine/types.ts'

const causes={
  discover:'주변을 살피다 물이 시야에 들어왔습니다.',
  share:'최근에 확인한 수원이 없는 이웃에게 위치를 전했습니다.',
  verify:'제보받은 위치를 직접 볼 수 있게 됐습니다.',
}
const names={discover:'수원 발견',share:'수원 제보',verify:'수원 확인'}

// The live event takes precedence. Older events can only be shown while a
// participant remembers them. Never backfill the world log or infer a spring
// location from a witness's coordinates.
export function waterHistory(w:World):WorldEvent[]{
  const records=new Map<number,WorldEvent>()
  for(const e of w.events)if(Object.hasOwn(names,e.kind))records.set(e.id,e)
  const first=w.events[0]?.id??Infinity
  for(const p of w.residents)for(const m of p.mind.memories){
    if(m.event>=first||records.has(m.event))continue
    const k=m.kind
    if(k!=='share'&&k!=='discover'&&k!=='verify')continue
    records.set(m.event,{
      id:m.event,tick:m.tick,x:m.x,y:m.y,kind:k,previous:null,
      actors:m.other?[p.id,m.other]:[p.id],
      text:names[k]+' · '+p.name+'의 기억',cause:causes[k],
      result:m.text+' (기억한 사람의 위치를 표시합니다.)',
    })
  }
  return [...records.values()].sort((a,b)=>a.id-b.id).slice(-200)
}
