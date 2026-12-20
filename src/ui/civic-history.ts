import type { World } from '../engine/types.ts'
import { civicLabels, groupColor, type CivicEvent, type Group, type PublicFlow } from '../engine/civic.ts'
import { calendar } from '../engine/clock.ts'
import { safe, icon } from './shell.ts'
import { portrait, sprite } from './art.ts'

export const personName=(w:World,id:number)=>safe(w.residents[id-1].name)
export const community=(w:World,id:number)=>w.civic.groups[id-1]
export const stamp=(tick:number)=>{
  const d=calendar(tick)
  return `${d.year}년 ${d.season} ${d.day}일 · ${d.time}`
}
export const arrow=icon('ChevronRight',14)
const place=`<button id="goto" class="primary">${icon('MapPin',16)}위치 보기</button>`
const personButton=(w:World,id:number)=>`<button data-person="${id}">${icon('Eye',15)}${personName(w,id)} 관찰</button>`
const empty=(text:string)=>`<p class="civic-muted">${text}</p>`
const election=(event:CivicEvent)=>event.kind==='elect'||event.kind==='succeed'

// Carry the map flag into the inspector. Each flag has a second mark so nearby
// groups with similar colors can still be distinguished in the list.
export function banner(id:number,size=30){
  const shapes=['M7 5h4v1H7zM8 4h2v3H8z','M7 4h1v3H7zM10 4h1v3h-1z','M7 4h4v1H7zM7 6h4v1H7z']
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 17 17" shape-rendering="crispEdges">
    <path fill="#473628" d="M3 1h3v1h7v1h3v8h-4v-1H5v4h2v2H1v-2h2z"/>
    <path fill="#ecc56a" d="M4 2h1v12H4zM2 14h4v1H2z"/>
    <path fill="${groupColor(id)}" d="M5 3h7v1h3v6h-2V9H5z"/>
    <path fill="#fff" fill-opacity=".24" d="M5 3h7v1H5z"/><path fill="#29170b" fill-opacity=".22" d="M5 8h8v1H5zM12 4h1v4h-1z"/>
    <path fill="#fff6cd" d="${shapes[(id-1)%shapes.length]}"/></svg>`
}

export function groupLink(w:World,id:number,event?:number) {
  const g=community(w,id)
  if(!g) return ''
  const record=event?w.civic.events.find(e=>e.event===event):null
  return `<button data-group="${id}">${banner(id,22)}${safe(g.name)} 보기</button>`+
    (record ? `<button data-civic-event="${record.event}">${icon(record.votes?'Vote':'ScrollText',16)}${record.votes?'개인별 표결 근거':'집단의 사건 기록'}</button>`:'')
}

function tally(w:World,event:CivicEvent){
  const votes=event.votes
  if(!votes?.length) return ''
  const counts=new Map<number,number>()
  for(const v of votes) counts.set(v.choice,(counts.get(v.choice)??0)+1)
  const label=(id:number)=>!id?'기권':election(event)?personName(w,id):id>0?'찬성':'반대'
  return `<h3>${icon('Vote',16)}표결 결과 · ${votes.length}명</h3>
    <div class="civic-counts">${[...counts].sort((a,b)=>b[1]-a[1]).map(([id,n])=>
      `<div><span>${label(id)}</span><div class="track"><div style="width:${n*100/votes.length}%"></div></div><b>${n}표</b></div>`).join('')}</div>
    <h3>주민별 선택과 이유</h3>
    <div id="civic-voters">${votes.map(v=>`<button data-person="${v.voter}" class="civic-row">${portrait(v.voter)}
      <span>${personName(w,v.voter)} · ${label(v.choice)}<small>${safe(v.reason)}</small></span>${arrow}</button>`).join('')}</div>`
}

export function civicDetail(w:World,id:number){
  const e=w.civic.events.find(item=>item.event===id)
  if(!e) return
  const g=community(w,e.group)
  const previous=e.previous && w.civic.events.some(row=>row.event===e.previous)
  const earlier=e.previous && w.events.some(row=>row.id===e.previous)
  return {title:g.name+' · '+civicLabels[e.kind],point:e,html:`<div class="civic-detail">
    <p class="when">${stamp(e.tick)} · (${e.x}, ${e.y})</p>
    <h3>배경</h3><p>${safe(e.reason)}</p><h3>결과</h3><p>${safe(e.result)}</p>
    ${tally(w,e)}
    <div class="event-actions">
      ${groupLink(w,e.group)}${e.other?groupLink(w,e.other):''}
      ${[...new Set(e.actors)].map(id=>personButton(w,id)).join('')}
      ${previous || earlier?`<button data-${previous?'civic-event':'event'}="${e.previous}">${icon('History',16)}이전 관련 사건</button>`:''}
      ${place}
    </div></div>`}
}

export function eventsList(events:CivicEvent[],message:string,w?:World){
  if(!events.length) return empty(message)
  return events.slice().reverse().map(e=>`<button class="civic-row civic-event" data-civic-event="${e.event}">
    <span><small>${stamp(e.tick)}</small><b>${w?safe(community(w,e.group).name)+' · ':''}${civicLabels[e.kind]}${e.votes?.length?' · '+e.votes.length+'표':''}</b>
    <small>${safe(e.result)}</small></span>${arrow}</button>`).join('')
}

const itemName={food:'열매',water:'물'}
const flowKinds={deposit:'기여',withdraw:'수령',transfer:'이전',loss:'유실'}
// Structural key, not ledger position. The oldest entry can expire while a user reads.
export const flowId=(f:PublicFlow)=>[f.tick,f.group,f.other,f.actor,f.item,f.quantity,f.kind].join('-')
export function flowList(w:World,g:Group,rows:PublicFlow[]) {
  if(!rows.length) return empty('보관 중인 장부에 입출고 기록이 없습니다.')
  return rows.slice().reverse().map(f=>{
    const incoming=f.kind==='deposit'||f.other===g.id
    const peer=f.group===g.id?f.other:f.group
    const source=f.actor?personName(w,f.actor):peer?safe(community(w,peer).name):''
    return `<button class="civic-row" data-reserve="${flowId(f)}">${sprite(f.item,20)}
      <span>${source} ${flowKinds[f.kind]}<small>${stamp(f.tick)}</small></span>
      <b class="${incoming?'positive':'negative'}">${incoming?'+':'−'}${f.quantity}</b>${arrow}</button>`
  }).join('')
}
export function reserveDetail(w:World,id:string){
  const f=w.civic.ledger.find(row=>flowId(row)===id)
  if(!f) return
  const g=community(w,f.group)
  const into=f.kind==='deposit'
  const target=f.actor?personName(w,f.actor):f.other?safe(community(w,f.other).name):'유실'
  const source=safe(g.name)+' 창고'
  return {point:g,html:`<div class="civic-detail"><p class="when">${stamp(f.tick)} · ${flowKinds[f.kind]}</p>
    <h3>${sprite(f.item,19)}${itemName[f.item]} ${f.quantity}개</h3>
    <p>${into?target:source} → ${into?source:target}</p>
    <h3>근거</h3><p>${safe(f.reason)}</p>
    <div class="event-actions">${f.actor?personButton(w,f.actor):''}${groupLink(w,g.id)}
      ${f.other?groupLink(w,f.other):''}${place}</div></div>`}
}
