import type { Resident, World } from '../engine/types.ts'
import { PUBLIC_CAP, type Group } from '../engine/civic.ts'
import { portrait, sprite } from './art.ts'
import { byId, icon, safe } from './shell.ts'
import { arrow, banner, community, eventsList, flowId, flowList, personName, stamp } from './civic-history.ts'
export { civicDetail, groupLink, reserveDetail } from './civic-history.ts'

const pages={members:'구성원',votes:'표결',store:'창고',relations:'외교'}
export type CivicPage=keyof typeof pages
const rule={need:'필요 우선',equal:'균등 분배',none:'규칙 없음'}
const switches={politics:'집단 형성과 정치',leaders:'지도자 선출과 승계',reserves:'공동 창고 운영',collective:'공동 대피와 긴급 지원'}
export function civicSettings(){
  return `<fieldset class="social-options terrain-options"><legend>집단과 정치</legend>
    ${Object.entries(switches).map(([id,label])=>`<label><input type="checkbox" id="${id}" checked>${label}</label>`).join('')}
    <small>집단 형성을 끄면 이 섬에서는 선출과 공동 활동도 멈춥니다. 개인 비축과 물물교환은 따로 설정합니다.</small>
  </fieldset>`
}
export function civicOptions(){
  const checked=(id:string)=>byId<HTMLInputElement>(id).checked
  return {politics:checked('politics'),leaders:checked('leaders'),reserves:checked('reserves'),collective:checked('collective')}
}

function put(id:string,text:string){
  const el=byId(id)
  if(el.textContent!==text)el.textContent=text
}
// Keep active controls and nested scroll positions intact while the clock advances.
function refresh(id:string,key:string,html:()=>string){
  const el=byId(id)
  if(el.dataset.key===key)return
  el.dataset.key=key
  el.innerHTML=html()
}
const note=(text:string)=>`<p class="civic-muted">${text}</p>`
const heading=(text:string)=>`<h3>${text}</h3>`
const badge=(g:Group)=>g.ended===null?g.members.length+'명':'활동 종료'
const residentButton=(w:World,id:number,detail:string)=>`<button class="civic-row" data-person="${id}">${portrait(id)}
  <span>${personName(w,id)}${w.residents[id-1].health?'':' · 사망'}<small>${detail}</small></span>${arrow}</button>`
const groupButton=(g:Group,detail:string)=>`<button class="civic-row" data-group="${g.id}">${banner(g.id)}
  <span>${safe(g.name)}<small>${detail}</small></span><b>${badge(g)}</b>${arrow}</button>`
const counts=(...cells:[string,number][])=>`<div class="civic-summary">${cells.map(([text,n])=>`<span>${text}<b>${n.toLocaleString('ko-KR')}</b></span>`).join('')}</div>`

export function membership(w:World,p:Resident){
  const box=byId('person-group')
  box.hidden=!p.group
  if(!p.group)return
  const g=community(w,p.group)
  refresh('person-group',p.id+'-'+g.id+'-'+g.leader,()=>`<button data-group="${g.id}">${banner(g.id,23)}${safe(g.name)}
    <span>${p.id===g.leader?'지도자':'구성원'}</span>${arrow}</button>`)
}

function setup(w:World,g:Group|undefined){
  const on=w.civic.options.politics
  const controls=on?`<div class="civic-seek">
    <button data-until="group" class="primary" title="섬 전체에서 다음 집단 결성까지 최대 1년">${icon('FastForward',14)}다음 집단</button>
    <button data-until="vote" class="primary" title="섬 전체에서 다음 분배 규칙 표결까지 최대 1년">${icon('Vote',15)}다음 표결</button>
    <button id="group-layer" title="지도에 집단 깃발 표시" aria-label="지도에 집단 깃발 표시">${icon('Flag',15)}</button>
  </div><small class="civic-caption">섬 전체에서 다음 사건까지 최대 1년 진행</small>`:''
  const dashboard=`<div class="civic-overview">${banner(4,42)}<div><b id="group-count"></b><small id="affiliation"></small></div></div>
    ${controls}
    <button id="politics-report">${icon('ChartNoAxesCombined',16)}100년 실험 · 집단과 생존 ${arrow}</button>
    <div id="local-group"></div>
    <h3>${icon('Flag',16)}활동 중인 집단</h3><div id="groups" class="civic-scroll"></div>
    <div id="inactive-groups"></div>
    <h3>${icon('Shield',16)}섬의 공동 대응</h3>
    <div id="civic-effects"></div>
    <h3>${icon('BookOpen',16)}최근 집단 사건</h3><div id="civic-recent"></div>`
  const detail=g?`<div class="civic-top">
      <button id="group-return">${icon('ArrowLeft',15)}집단 목록</button>
      <button id="group-location" title="거점으로 이동">${icon('MapPin',15)}거점 ${g.x}, ${g.y}</button></div>
    <div class="civic-overview">${banner(g.id,43)}<div><b id="group-name">${safe(g.name)}</b><small id="group-status"></small></div></div>
    ${controls}
    <nav id="civic-pages" class="segments" aria-label="집단 정보">${Object.entries(pages).map(([k,n])=>`<button data-civic="${k}">${n}</button>`).join('')}</nav>
    <div id="civic-content"></div>`:''
  byId('body').innerHTML=`<section id="civic-view" data-active="${g?.id??0}">${g?detail:dashboard}</section>`
}

function directory(w:World,p:Resident){
  const c=w.civic
  const active=c.groups.filter(g=>g.ended===null)
  const archived=c.groups.filter(g=>g.ended!==null)
  const n=active.reduce((count,g)=>count+g.members.length,0)
  const independent=w.residents.filter(p=>p.health&&!p.group).length
  put('group-count',c.options.politics?'집단 '+active.length+'곳 · 소속 '+n+'명':'집단 형성 꺼짐')
  put('affiliation','무소속 '+independent+'명 · 활동 종료 '+archived.length+'곳')
  refresh('local-group',p.id+'-'+p.group,()=>p.group?`<button data-group="${p.group}">${icon('Eye',15)}${safe(p.name)} · ${safe(community(w,p.group).name)} ${arrow}</button>`:'')
  refresh('groups',active.map(g=>[g.id,g.leader,g.members.length,g.rule].join(':')).join('/'),()=>{
    if(!c.options.politics) return note('새 세계에서 집단 형성과 정치를 켜면 주민이 직접 집단을 만들 수 있습니다.')
    if(!active.length)return note('서로 알고 지내는 이웃이 제안을 받아들이면 집단이 생깁니다. 다음 집단을 눌러 결성 순간을 기다려 보세요.')
    return active.map(g=>groupButton(g,(g.leader?personName(w,g.leader):'지도자 없음')+' · '+rule[g.rule])).join('')
  })
  refresh('inactive-groups',String(archived.length),()=>archived.length?
    heading('활동을 마친 집단')+`<div class="civic-scroll">${archived.reverse().map(g=>groupButton(g,stamp(g.ended!))).join('')}</div>`:'')
  const {counts:k}=c
  refresh('civic-effects',[c.alerts,c.escorts,c.supplied.food,c.supplied.water,k.split,k.merge,k.succeed,c.directions].join('-'),()=>
    counts(['경보',c.alerts],['동행',c.escorts],['물자 지원',c.supplied.food+c.supplied.water])+
    counts(['분열',k.split],['통합',k.merge],['승계',k.succeed])+
    note('지도자가 보낸 수원 정보 '+c.directions+'건. 섬 전체에서 누적한 기록이며 물자 지원은 전달한 열매와 물의 합계입니다.'))
  refresh('civic-recent',String(c.events.at(-1)?.event),()=>eventsList(c.events.slice(-12),'아직 기록된 사건이 없습니다.',w))
}

function members(w:World,g:Group){
  const c=w.civic
  const past=c.events.filter(e=>e.group===g.id&&['elect','succeed','resign'].includes(e.kind))
  const people=c.events.filter(e=>e.group===g.id&&['found','join','reject','leave','dissolve','rally','supply'].includes(e.kind))
  refresh('group-leader',[g.leader,g.former,g.term,g.power,g.former&&!!w.residents[g.former-1].health].join('-'),()=>{
    const leader=g.leader?`<button data-person="${g.leader}" class="leader-card civic-row">${portrait(g.leader)}
      <span>${personName(w,g.leader)} · 지도자<small>${stamp(g.term)} 임기 종료</small></span><b>${g.power??0}%<small>득표율</small></b>${arrow}</button>`:
      note(!c.options.leaders?'지도자 선출을 껐습니다.':g.ended!==null?'활동을 마친 집단입니다.':'현재 지도자가 없습니다. 회의에 모인 주민들이 후보를 선택합니다.')
    return leader+(g.former && g.former!==g.leader?residentButton(w,g.former,'이전 지도자'):'')
  })
  refresh('group-members',g.members.map(id=>[id,w.residents[id-1].age,c.contributions[id]].join('-')).join('/'),()=>
    g.members.map(id=>residentButton(w,id,`${w.residents[id-1].age}세 · 누적 기여 ${c.contributions[id]??0}개`)).join('')||note('남은 구성원이 없습니다.'))
  refresh('leadership',past.map(e=>e.event).join('-'),()=>eventsList(past,'선출과 승계 기록이 없습니다.'))
  refresh('member-events',people.map(e=>e.event).join('-'),()=>eventsList(people,'최근에 기록된 활동이 없습니다.'))
}

function votePanel(w:World,g:Group){
  const ballots=w.civic.events.filter(e=>(e.group===g.id||e.other===g.id)&&(e.votes || e.kind==='expire'))
  refresh('policy',g.rule+'-'+g.expires,()=>`<div class="policy">
    ${icon('Vote',22)}<div><b>${rule[g.rule]}</b><small>${g.rule==='none'?'현재 유효한 분배 규칙이 없습니다.':stamp(g.expires)+'까지'}</small></div></div>`)
  refresh('group-factions',JSON.stringify(g.factions??[]),()=>g.factions?.length?
    g.factions.map(f=>`<div class="faction"><b>${safe(f.name)} · ${f.members.length}명</b><div>${f.members.map(id=>
      `<button data-person="${id}">${personName(w,id)}</button>`).join('')}</div></div>`).join('')+
      note('최근 회의에서 밝힌 분배 선호입니다. 지도자에 대한 신뢰로 다른 표를 던질 수도 있습니다.'):
    note('아직 기록된 분배 선호가 없습니다.'))
  refresh('group-votes',ballots.map(e=>e.event).join('-'),()=>eventsList(ballots,'최근 표결이 없습니다.'))
}

function warehouse(w:World,g:Group){
  const c=w.civic
  const rows=c.ledger.filter(f=>f.group===g.id||f.other===g.id)
  const aid=c.events.filter(e=>e.group===g.id&&(e.kind==='supply'||e.kind==='rally'))
  refresh('public-stock',[g.rule,g.store.food,g.store.water].join('-'),()=>`<div class="public-stock">
    <b>${icon('Warehouse',17)}공동 창고 · ${rule[g.rule]}</b>
    ${(['food','water'] as const).map(item=>`<div>${sprite(item,19)}${item==='food'?'열매':'물'}
      <div class="track"><div class="stock-${item}" style="width:${100*g.store[item]/PUBLIC_CAP}%"></div></div>
      <strong>${g.store[item]} / ${PUBLIC_CAP}</strong></div>`).join('')}</div>`+
    note(c.options.reserves?'개인 비축과 구분합니다. 장부에서 물자를 낸 사람과 받은 사람, 이동 이유를 확인하세요.':'이 세계에서는 공동 창고를 껐습니다.'))
  refresh('group-ledger',rows.map(flowId).join('/'),()=>flowList(w,g,rows))
  refresh('group-aid',aid.map(e=>e.event).join('-'),()=>eventsList(aid,'보관된 공동 대응 기록이 없습니다.'))
}

function relations(w:World,g:Group){
  const active=g.relations.filter(r=>r.until>w.tick && community(w,r.other).ended===null)
  const lineage=w.civic.groups.filter(q=>q.parents.includes(g.id))
  const diplomatic=w.civic.events.filter(e=>(e.group===g.id||e.other===g.id)&&['treaty','conflict','split','merge','dissolve'].includes(e.kind))
  refresh('diplomacy',active.map(r=>[r.other,r.status,r.until,community(w,r.other).members.length].join('-')).join('/'),()=>
    active.map(r=>groupButton(community(w,r.other),(r.status==='trade'?'교역 협정':'갈등')+' · '+stamp(r.until)+'까지')).join('')||
    note('현재 교역 협정이나 갈등이 없습니다.'))
  const kin=[...g.parents.map(id=>community(w,id)),...lineage]
  refresh('group-kin',kin.map(q=>q.id+'-'+badge(q)).join('/'),()=>
    kin.map(q=>groupButton(q,(g.parents.includes(q.id)?'이전 집단':'이어진 집단')+' · '+stamp(q.born))).join('')||
    note('분열이나 통합으로 이어진 집단이 없습니다.'))
  refresh('diplomatic-history',diplomatic.map(e=>e.event).join('-'),()=>eventsList(diplomatic,'최근 외교 기록이 없습니다.'))
}

const pageMarkup={
  members:`<div id="group-leader"></div><h3>${icon('Users',16)}구성원</h3><div class="civic-scroll" id="group-members"></div>
    <h3>${icon('Crown',16)}지도자 선출과 승계</h3><div id="leadership"></div>
    <h3>${icon('History',16)}가입과 공동 활동</h3><div id="member-events"></div>`,
  votes:`<div id="policy"></div><h3>${icon('Users',16)}의견을 같이한 주민</h3><div id="group-factions"></div>
    <h3>${icon('ScrollText',16)}표결과 규칙 변경</h3><div id="group-votes"></div>`,
  store:`<div id="public-stock"></div><h3>${icon('BookOpen',16)}입출고 장부</h3><div class="civic-scroll" id="group-ledger"></div>
    <h3>${icon('Shield',16)}공동 대응과 지원</h3><div id="group-aid"></div>`,
  relations:`<h3>${icon('Handshake',16)}현재 관계</h3><div id="diplomacy"></div>
    <h3>${icon('Network',16)}집단 계보</h3><div id="group-kin"></div>
    <h3>${icon('History',16)}외교와 집단 변화</h3><div id="diplomatic-history"></div>`,
}
const paint={members,votes:votePanel,store:warehouse,relations}
export function showPolitics(w:World,p:Resident,id:number|null,page:CivicPage,show:boolean){
  const g=id===null?undefined:community(w,id)
  if(byId('civic-view')?.dataset.active!==String(g?.id??0)) setup(w,g)
  byId('group-layer')?.setAttribute('aria-pressed',String(show))
  if(!g)return directory(w,p)
  put('group-status',badge(g)+' · '+stamp(g.born)+' 결성')
  const view=byId('civic-content')
  if(view.dataset.page!==page){
    view.dataset.page=page
    view.innerHTML=pageMarkup[page]
    byId('civic-pages').querySelectorAll<HTMLButtonElement>('[data-civic]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.civic===page)))
  }
  paint[page](w,g)
}
