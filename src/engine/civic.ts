import type { Options, Point, World } from './types.ts'
import { createLog } from './history.ts'

export interface CivicOptions {politics:boolean;leaders:boolean;reserves:boolean;collective:boolean}
export const civicKeys=['politics','leaders','reserves','collective'] as const
export const civicKinds=['found','join','reject','leave','elect','succeed','resign','vote','split','merge','conflict','treaty','dissolve','rally','supply','expire'] as const
export type CivicKind=typeof civicKinds[number]
export interface Ballot {voter:number;choice:number;reason:string}
export type Provision='food'|'water'
export interface Group extends Point {
  id:number; name:string; born:number; ended:number|null
  parents:number[]; members:number[]; leader:number|null; term:number
  store:Record<Provision,number>; rule:'need'|'equal'|'none'; expires:number
  relations:{other:number;status:'trade'|'conflict';until:number}[]
  last:number|null
  power?:number;former?:number;factions?:{name:string;members:number[]}[]
}
export interface CivicEvent extends Point {
  event:number; tick:number; group:number; other:number|null; kind:CivicKind
  actors:number[]; reason:string; result:string; votes?:Ballot[]; previous:number|null
}
export interface PublicFlow {
  tick:number;group:number;other:number|null;actor:number|null;item:Provision
  quantity:number;kind:'deposit'|'withdraw'|'transfer'|'loss';reason:string
}
export interface Civic {
  options:CivicOptions;groups:Group[];events:CivicEvent[];ledger:PublicFlow[]
  counts:Record<CivicKind,number>; contributions:number[];refusals:number[]
  deposited:Record<Provision,number>;withdrawn:Record<Provision,number>;lost:Record<Provision,number>
  dispatches:{from:number;to:number;due:number;group:number;event:number}[]
  rations:{tick:number;group:number;quantity:number}[]
  alerts:number;escorts:number;directions:number;supplied:Record<Provision,number>
}
export const PUBLIC_CAP=48
export const groupColor=(id:number)=>['#b53c33','#246ba3','#665075','#27765b','#b45d14','#992d67'][(id-1)%6]
const stock=()=>({food:0,water:0})
export function createCivic(input:Partial<Options & CivicOptions>={}):Civic{
  const options={politics:true,leaders:true,reserves:true,collective:true}
  for(const k of civicKeys){
    if(input[k]===undefined)continue
    if(typeof input[k]!=='boolean')throw RangeError('유효하지 않은 공동체 설정 · '+k)
    options[k]=input[k]
  }
  if(input.legacy || input.generations===false || input.skills===false)options.politics=false
  if(!options.politics)options.leaders=options.reserves=options.collective=false
  return {options,groups:[],events:[],ledger:[],contributions:[],refusals:[],deposited:stock(),withdrawn:stock(),lost:stock(),
    counts:Object.fromEntries(civicKinds.map(k=>[k,0])) as Record<CivicKind,number>,
    dispatches:[],rations:[],alerts:0,escorts:0,directions:0,supplied:stock()}
}

export const civicLabels:Record<CivicKind,string>={found:'결성',join:'가입',reject:'거절',leave:'탈퇴',elect:'지도자 선출',
  succeed:'지도자 승계',resign:'지도자 공석',vote:'규칙 표결',split:'분열',merge:'통합',conflict:'갈등',
  treaty:'협정',dissolve:'해산',rally:'공동 대피',supply:'물자 지원',expire:'규칙 만료'}
export function civicEvent(w:World,g:Group,kind:CivicKind,actors:number[],reason:string,result:string,
  other?:number|null,votes?:Ballot[]):CivicEvent {
  const event=createLog(w,'politics',g,actors,g.name+' · '+civicLabels[kind],reason,result)
  const entry=w.events.at(-1)!
  entry.group=g.id
  entry.previous=g.last
  const data:CivicEvent={event,tick:w.tick,kind,group:g.id,other:other??null,x:g.x,y:g.y,actors,reason,result,previous:g.last}
  if(votes)data.votes=votes
  g.last=event
  const c=w.civic
  c.events.push(data)
  if(c.events.length>256)c.events.shift()
  c.counts[kind]++
  return data
}
export function publicFlow(w:World,g:Group,item:Provision,quantity:number,kind:PublicFlow['kind'],actor:number|null,reason:string,other:number|null=null){
  const c=w.civic
  c.ledger.push({tick:w.tick,group:g.id,other,actor,item,quantity,kind,reason})
  if(c.ledger.length>192)c.ledger.shift()
  if(kind!=='transfer') c[kind==='deposit'?'deposited':kind==='loss'?'lost':'withdrawn'][item]+=quantity
}
export function transfer(w:World,from:Group,to:Group,item:Provision,qty:number){
  if(!Number.isInteger(qty)||qty<0||from===to||qty>from.store[item]||qty+to.store[item]>PUBLIC_CAP)
    throw RangeError('공동 재고 이전 오류')
  if(!qty)return
  from.store[item]-=qty
  to.store[item]+=qty
  publicFlow(w,from,item,qty,'transfer',null,'집단 구성 변화에 따른 재고 이전',to.id)
}
