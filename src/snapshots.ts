import type { Chronicle } from './engine/chronicle.ts'
import type { World } from './engine/types.ts'
import type { Snapshot } from './protocol.ts'

type Layers='danger'|'blocked'|'pollution'|'scar'|'source'
type DeltaWorld=Omit<World,'terrain'|'resource'|'env'|'chronicle'> & {
  chronicle?:Pick<Chronicle,'current'> | Chronicle
  env:Omit<World['env'],Layers> | World['env']
}
type Full=Snapshot & {serial:number}
type Delta=Omit<Snapshot,'world'> & {serial:number;baseTick:number;world:DeltaWorld}
export type WireSnapshot=Full|Delta

// A dedicated worker delivers postMessage calls in order. Track the last
// frame actually sent, never a suppressed frame or a mutable copy of it.
// Every command starts with an independent world, including a same-tick load.
export function snapshotEncoder(){
  let serial=0,last:World|undefined,tick=0,words=0,quietAfter=-1,yearStart:number|undefined
  return (frame:Snapshot,periodic=false):WireSnapshot=>{
    const w=frame.world
    const delta=periodic&&!frame.reset&&last===w&&tick<w.tick
    const baseTick=tick,baseWords=words
    const quiet=w.env.incidents.every(d=>d.recovered!==null)
    const sameLayers=quiet&&quietAfter===w.env.next
    quietAfter=quiet?w.env.next:-1
    const closed=w.chronicle?.past.at(-1)?.start
    const sameYears=closed!==undefined&&closed===yearStart
    yearStart=closed
    last=w
    tick=w.tick
    words=w.culture.words.length
    serial++
    if(!delta)return {...frame,serial}

    // Resource *types* and terrain are fixed for an island. Quantities,
    // group membership, the ledger, alerts and living people stay live.
    const {terrain,resource,env,culture,fauna,chronicle,...state}=w
    const {danger,blocked,pollution,scar,source,...weather}=env
    const residents=w.residents.filter(p=>p.life.died===null||p.life.died>baseTick)
    const speakers=residents.map(p=>culture.speakers[p.id-1])
    const animals=fauna.animals.filter(a=>a.died===null||a.died>baseTick)
    return {...frame,serial,baseTick,world:{
      ...state,residents,env:sameLayers?weather:env,
      ...(chronicle?{chronicle:sameYears?{current:chronicle.current}:chronicle}:{}),
      culture:{...culture,speakers,words:culture.words.slice(baseWords)},
      fauna:{...fauna,animals},
    }}
  }
}

// A serial belongs to the received view only. Never write it to a save.
// Preserve previous snapshots held for interpolation or an in-flight save.
const received=new WeakMap<World,number>()
export function unpackSnapshot(message:WireSnapshot,previous?:World):Snapshot{
  if(!('baseTick' in message)){
    const {serial,...frame}=message
    received.set(frame.world,serial)
    return frame
  }
  const {serial,baseTick,world:w,...meta}=message
  if(!previous||received.get(previous)!==serial-1||previous.tick!==baseTick)
    throw new Error('전송 순서가 맞지 않아 이전 세계와 연결할 수 없습니다.')
  const residents=previous.residents.slice()
  const speakers=previous.culture.speakers.slice()
  const animals=previous.fauna.animals.slice()
  for(const [i,p] of w.residents.entries()){
    residents[p.id-1]=p
    speakers[p.id-1]=w.culture.speakers[i]
  }
  for(const a of w.fauna.animals)animals[a.id-1]=a
  const {chronicle,...rest}=w
  const world:World={
    ...rest,residents,terrain:previous.terrain,resource:previous.resource,
    ...(chronicle?{chronicle:{...chronicle,past:'past' in chronicle?chronicle.past:previous.chronicle!.past}}:{}),
    env:{...previous.env,...w.env},
    culture:{...w.culture,speakers,words:previous.culture.words.concat(w.culture.words)},
    fauna:{...w.fauna,animals},
  }
  received.set(world,serial)
  return {...meta,world}
}
