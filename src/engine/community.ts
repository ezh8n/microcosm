import type { World } from './types.ts'
import type { SafetyEvent } from './ecology.ts'

// M5 can distinguish a public action, a witness' private assessment and
// actually being followed. This projection never feeds global knowledge
// into agent decisions. An expired record is missing evidence, not zero.
export function cooperation(w:World,e:SafetyEvent){
  const [first,second]=e.actors
  const incident=w.events.findLast(x=>x.id===e.event)
  const witness=second?w.residents[second-1]:null
  const memory=witness?.mind.memories.findLast(m=>m.event===e.event && m.other===first)
  return {
    event:e.event,at:e.tick,kind:e.kind,source:first,recipient:second??null,guide:e.leader??null,
    danger:e.danger,incident:incident?.incident??null,previous:incident?.previous??null,
    effect:incident?.result??memory?.text??null,
    trustChange:memory?.trustDelta??null,moodChange:memory?.moodDelta??null,
  }
}

export function communityHistory(w:World,id:number){
  const followers=new Set<number>(),helped=new Set<number>()
  let directed=0,received=0
  const linked:SafetyEvent[]=[]
  for(const e of w.relief.events){
    const [source,target]=e.actors
    if(e.leader===id)followers.add(source)
    if(target && source===id){helped.add(target);directed++}
    if(target===id)received++
    if(e.leader===id || source===id || target===id)linked.push(e)
  }
  return {followers:followers.size,helped:helped.size,directed,received,linked}
}
