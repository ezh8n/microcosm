import { yearAt } from '../engine/chronicle.ts'
import { civicLabels } from '../engine/civic.ts'
import { conceptLabels,cultureLabels } from '../engine/culture.ts'
import { hazardLabels } from '../engine/ecology.ts'
import type { Point,World,WorldEvent } from '../engine/types.ts'

const sections={
  family:['birth','death','adult','partner','care','learn'],
  water:['share','verify','discover'],
  group:['politics'],
  words:['culture'],
  danger:['disaster','response','danger','warning','rescue','shelter','repair','migrate'],
  goods:['trade','inherit','deposit','withdraw','redistribute','aid','repay','refuse','decline'],
  island:[],
}
export type Section=keyof typeof sections
export const category:Record<Section,string>={
  family:'가족',water:'수원',group:'집단',words:'언어·문화',danger:'재난·대응',goods:'물자',island:'섬과 정착',
}
const byKind=new Map<string,Section>()
for(const key of Object.keys(sections) as Section[])for(const k of sections[key])byKind.set(k,key)

interface Entry extends Point{
  tick:number; actors:number[]; text:string; cause:string; result:string
  word?:number; group?:number; incident?:number; previous?:number|null
}
export interface Story extends Entry {
  id?:number; section:Section; source:string; terms:string; year:number
}

// Build on demand while the modal is open. Multiple views of a real event
// are joined by event ID. A word can survive the event that introduced it.
export function chronicleIndex(w:World){
  const stories:Story[]=[]
  const events=new Map<number,Story>()
  const disasters=new Set<string>()
  const words=new Set<number>()
  const found=new Set<number>()
  function add(entry:Entry,section:Section,source:string,id?:number){
    if(id&&events.has(id))return
    const e=entry
    const actors=e.actors.map(i=>w.residents[i-1].name+' #'+i)
    const group=e.group?w.civic.groups[e.group-1]:null
    const word=e.word?w.culture.words[e.word-1]:null
    const terms=[e.text,e.cause,e.result,...actors,
      group?group.name+' 집단 #'+group.id:'',
      word?word.form+' '+conceptLabels[word.concept]+' 낱말 #'+word.id:'',
      e.incident?'재난 #'+e.incident:'',
      category[section],source].join(' ').toLowerCase()
    const item={...e,id,source,section,terms,year:yearAt(e.tick)}
    stories.push(item)
    if(id)events.set(id,item)
    if(e.incident&&!e.actors.length)disasters.add(e.incident+'/'+e.tick)
    if(word&&word.tick===e.tick&&word.creator===e.actors[0])words.add(word.id)
    if(group&&group.born===e.tick)found.add(group.id)
  }
  const event=(e:WorldEvent,source:string)=>add(e,byKind.get(e.kind)??'island',source,e.id)
  if(w.chronicle)for(const y of [...w.chronicle.past,w.chronicle.current]){
    for(const e of y.samples)event(e,'연감')
  }
  for(const e of w.events)event(e,'최근 사건')
  for(const p of w.residents){
    for(const r of p.life.records){
      if(r.event===null || events.has(r.event))continue
      const result=r.kind==='birth'?p.life.generation+'세대 주민이 태어났습니다.':
        r.kind==='death'?'섬의 주민이 한 명 줄었습니다.':
        r.kind==='adult'?'동반자를 선택할 수 있게 됐습니다.':
        r.kind==='partner'?'두 사람이 동반자가 됐습니다.':null
      if(result)add({...r,result},'family','생애',r.event)
    }
  }
  for(const e of w.civic.events){
    const g=w.civic.groups[e.group-1]
    add({...e,text:g.name+' · '+civicLabels[e.kind],cause:e.reason},'group','집단 기록',e.event)
  }
  for(const g of w.civic.groups)if(!found.has(g.id)){
    add({tick:g.born,x:g.x,y:g.y,actors:[],group:g.id,text:g.name+' 결성',
      cause:g.parents.length?'이전 집단에서 이어졌습니다.':'새 집단이 생겼습니다.',
      result:'거점 위치와 결성 시점이 남아 있습니다.'},'group','집단 계보')
  }
  for(const e of w.culture.events){
    add({...e,word:e.word??undefined,text:w.residents[e.actors[0]-1].name+' · '+cultureLabels[e.kind]},
      'words','문화 기록',e.event)
  }
  for(const word of w.culture.words){
    if(words.has(word.id))continue
    const parent=word.parent?w.culture.words[word.parent-1]:null
    const cause=parent?'「'+parent.form+'」에서 파생됐습니다.':'처음 이름을 붙였습니다.'
    add({tick:word.tick,x:word.x,y:word.y,actors:[word.creator],word:word.id,group:word.group??undefined,
      text:cultureLabels[word.kind]+' · 「'+word.form+'」',cause,
      result:conceptLabels[word.concept]+'에 붙인 표현입니다.'},'words','낱말 계보')
  }
  for(const d of w.env.incidents){
    if(disasters.has(d.id+'/'+d.start))continue
    add({tick:d.start,x:d.x,y:d.y,incident:d.id,actors:[],text:hazardLabels[d.kind]+' 발생',cause:d.cause,
      result:'강도 '+d.strength+' · 훼손된 주택 '+d.damaged+'채 · 무너진 주택 '+d.collapsed+'채'},'danger','재난 기록')
  }
  stories.sort((a,b)=>b.tick-a.tick||(b.id??0)-(a.id??0))
  return {stories,events}
}

// Children have greater IDs than parents, so one scan follows a family line
// even if members have died. Do not expose this index to the resident AI.
export function descendants(w:World,id:number){
  const family=new Set([id])
  for(const p of w.residents)if(p.life.parents.some(parent=>family.has(parent)))family.add(p.id)
  return family
}

export interface Query {year?:number;section?:Section;actors?:Set<number>;text?:string}
export function searchChronicle(stories:Story[],q:Query){
  const words=(q.text??'').trim().toLowerCase().split(/\s+/).filter(Boolean)
  return stories.filter(e=>(!q.year||q.year===e.year) && (!q.section||q.section===e.section) &&
    (!q.actors||e.actors.some(i=>q.actors!.has(i))) && words.every(phrase=>e.terms.includes(phrase)))
}
