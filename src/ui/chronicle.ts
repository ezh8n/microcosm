import { calendar } from '../engine/clock.ts'
import { summarize,yearAt,type Year } from '../engine/chronicle.ts'
import { TICKS_PER_DAY,TICKS_PER_YEAR,type Point,type World } from '../engine/types.ts'
import { byId,icon,safe } from './shell.ts'
import { category,chronicleIndex,descendants,searchChronicle,type Section,type Story } from './chronicle-query.ts'
import './chronicle.css'

type Modal=(title:string,html:string)=>void
const count=(n:number)=>n.toLocaleString('ko-KR')
const date=(tick:number)=>{
  const d=calendar(tick)
  return d.year+'년 '+d.season+' '+d.day+'일'
}
const stamp=(tick:number)=>date(tick)+' '+calendar(tick).time
const pageSize=16
const options=(items:[number|string,string][])=>items.map(([id,name])=>
  `<option value="${id}">${safe(name)}</option>`).join('')

function summary(rows:Year[],chosen:number,now:number,tracked:boolean){
  const current=rows.at(-1)!
  const row=chosen?rows.find(r=>yearAt(r.start)===chosen):current
  if(!row)return '<p>이 연도에는 연감이 없습니다. 남아 있는 생애와 낱말 기록을 검색할 수 있습니다.</p>'
  const label=yearAt(row.start)+'년 '+(row===current?'현재':'연말')
  const complete=row.start===0||(row.start+TICKS_PER_DAY/3)%TICKS_PER_YEAR===0
  const metrics=[['생존',row.alive],['출생',row.births],['사망',row.deaths],['탈수 사망',row.thirst]]
  const note=!tracked?'이전 저장본에 연감이 없어 다음 사건부터 기록합니다.':complete?'':stamp(row.start)+'부터 이어진 부분 기록입니다.'
  return `<div class="book-summary">
    <div class="book-head"><strong>${label}</strong><span>${row.generation?'가장 늦은 세대 '+row.generation+'세대 · 미성년 '+row.young+'명':'생존 주민 없음'}</span></div>
    <div class="book-metrics">${metrics.map(([k,v])=>`<div>${k}<b>${count(Number(v))}명</b></div>`).join('')}</div>
    ${rows.length>1?curve(rows,row):''}
    <details><summary>연간 활동 · 재해 ${row.incidents}건</summary>
      <p>성년 ${count(row.adults)}명 · 경보 ${count(row.warnings)}회 · 대피 ${count(row.flights)}회<br>
      물물교환 ${count(row.trades)}회 · 새 낱말과 변형 ${count(row.words)}개</p>
      <p>${stamp(row.start)}부터 ${row===current?stamp(now):'겨울 마지막 날'}까지의 기록입니다. 경보와 대피는 같은 주민의 반복 행동을 포함합니다.</p>
    </details>
    ${note?'<small>'+note+'</small>':''}
  </div>`
}

function curve(rows:Year[],row:Year){
  const top=Math.max(1,...rows.map(a=>a.alive))
  const x=(i:number)=>18+i*444/(rows.length-1)
  const y=(a:Year)=>53-43*a.alive/top
  const index=rows.indexOf(row)
  const last=yearAt(rows.at(-1)!.start)
  return `<div class="book-curve">
    <svg viewBox="0 0 480 64" role="img" aria-label="연말 인구 변화 · 최근 연도는 현재 인구">
      <path d="M18 10H462 M18 53H462" stroke="#aebb93" stroke-dasharray="4 4" fill="none"/>
      <path d="M18 53 ${rows.map((r,i)=>'L'+x(i)+' '+y(r)).join(' ')} L462 53Z" fill="#d4e1ba"/>
      <polyline fill="none" stroke="#377551" stroke-width="2.5" points="${rows.map((r,i)=>x(i)+','+y(r)).join(' ')}"/>
      <path d="M${x(index)} 6 V57" stroke="#ab531a" stroke-width="1.5"/>
      <circle cx="${x(index)}" cy="${y(row)}" r="4.5" fill="#e98c2c" stroke="#86411b" stroke-width="1.5"/>
    </svg>
    <div><span>${yearAt(rows[0].start)}년</span><span>연말과 현재 인구 · 최대 ${top}명</span><span>${last}년</span></div>
  </div>`
}

export function openChronicle(w:World,modal:Modal,dialog:HTMLDialogElement,linkPlace:(p:Point)=>void){
  const rows=[...w.chronicle?.past??[],summarize(w)]
  const {stories,events}=chronicleIndex(w)
  const years=[...new Set([...rows.map(r=>yearAt(r.start)),...stories.map(r=>r.year)])].sort((a,b)=>b-a)
  modal('섬의 연대기',`<div id="book">
    <div id="book-list">
      <div class="book-select">
        <select id="book-year" aria-label="기록 연도"><option value="">모든 연도</option>${options(years.map(y=>[y,y+'년']))}</select>
        <strong>${safe(w.seed)}</strong><button id="book-reset">초기화</button>
      </div>
      <div id="book-summary"></div>
      <div class="book-options">
        <input type="search" id="book-search" placeholder="주민, 집단, 낱말, 사건 검색" aria-label="연대기 검색" maxlength="80" autocomplete="off">
        <select id="book-category" aria-label="기록 종류"><option value="">모든 주제</option>${options(Object.entries(category))}</select>
        <select id="book-person" aria-label="기록 속 주민"><option value="">모든 주민</option>${options(w.residents.map(p=>[p.id,p.name+' #'+p.id]))}</select>
        <label><input type="checkbox" id="book-line" disabled>후손 포함</label>
      </div>
      <div class="book-nav"><b id="book-count" aria-live="polite"></b>
        <button id="book-newer">최근</button><button id="book-older">과거</button></div>
      <div id="book-results"></div>
      <small>연감은 최근 400년의 연도별 집계와 주요 종류별 첫 사건을 보존합니다. 생애·낱말·집단·재난 기록과 최근 사건도 함께 검색합니다.</small>
    </div>
    <div id="book-detail" hidden></div>
  </div>`)
  const year=byId<HTMLSelectElement>('book-year')
  const section=byId<HTMLSelectElement>('book-category')
  const person=byId<HTMLSelectElement>('book-person')
  const line=byId<HTMLInputElement>('book-line')
  const query=byId<HTMLInputElement>('book-search')
  const results=byId('book-results')
  const list=byId('book-list')
  const detail=byId('book-detail')
  const scroll=dialog.querySelector<HTMLElement>('.modal-body')!
  const newer=byId<HTMLButtonElement>('book-newer')
  const older=byId<HTMLButtonElement>('book-older')
  let filtered:Story[]=[],page=0,offset=0
  function render(){
    const first=page*pageSize
    byId('book-count').textContent=count(filtered.length)+'건'+(filtered.length?' · '+count(first+1)+'~'+count(Math.min(first+pageSize,filtered.length)):'')
    newer.disabled=!page
    older.disabled=first+pageSize>=filtered.length
    results.innerHTML=filtered.slice(first,first+pageSize).map((e,i)=>
      `<button data-story="${first+i}"><span>${date(e.tick)} <em>${category[e.section]}</em></span>
        <b>${safe(e.text)}</b>${icon('ChevronRight',15)}</button>`).join('')||
      '<p>조건에 맞는 사건이 없습니다. 연도나 검색어를 바꿔 보세요.</p>'
  }
  function search(){
    const id=Number(person.value)
    line.disabled=!id
    filtered=searchChronicle(stories,{year:Number(year.value),section:section.value as Section,text:query.value,
      actors:id?(line.checked?descendants(w,id):new Set([id])):undefined})
    page=0
    render()
  }
  function update(){
    byId('book-summary').innerHTML=summary(rows,Number(year.value),w.tick,!!w.chronicle)
    search()
  }
  function show(e:Story){
    const earlier=e.previous&&events.get(e.previous)
    const word=e.word&&w.culture.words[e.word-1]
    const group=e.group&&w.civic.groups[e.group-1]
    const incident=e.incident&&w.env.incidents.find(d=>d.id===e.incident)
    list.hidden=true
    detail.hidden=false
    detail.innerHTML=`<button id="book-back">${icon('ArrowLeft',15)}검색 결과로</button>
      <p>${stamp(e.tick)} · (${e.x}, ${e.y})</p>
      <strong>${safe(e.text)}</strong>
      <small>${category[e.section]} · ${e.source}${e.id?' · 사건 #'+e.id:''}</small>
      <h3>원인</h3><p>${safe(e.cause)}</p><h3>결과</h3><p>${safe(e.result)}</p>
      <div class="event-actions">
        ${e.actors.map(i=>`<button data-kin="${i}">${icon('Network',16)}${safe(w.residents[i-1].name)} · 가계도</button>`).join('')}
        ${word?`<button data-word="${word.id}">${icon('MessagesSquare',16)}낱말 계보 · ${safe(word.form)}</button>`:''}
        ${group?`<button data-group="${group.id}">${icon('Flag',16)}${safe(group.name)} · 집단 보기</button>`:''}
        ${incident?`<button data-incident="${incident.id}">${icon('TriangleAlert',16)}재난 #${incident.id} · 피해 보기</button>`:''}
        ${earlier?'<button id="book-previous">이전 관련 사건</button>':''}
        <button id="goto" class="primary">${icon('MapPin')}사건 위치 보기</button>
      </div>`
    byId('book-back').onclick=()=>{
      list.hidden=false
      detail.hidden=true
      detail.replaceChildren()
      scroll.scrollTop=offset
    }
    if(earlier)byId('book-previous').onclick=()=>show(earlier)
    linkPlace(e)
    scroll.scrollTop=0
  }
  results.onclick=ev=>{
    const hit=(ev.target as Element).closest<HTMLButtonElement>('[data-story]')
    if(hit){offset=scroll.scrollTop;show(filtered[Number(hit.dataset.story)])}
  }
  newer.onclick=()=>{page--;render()}
  older.onclick=()=>{page++;render()}
  year.onchange=update
  person.onchange=section.onchange=line.onchange=search
  query.oninput=search
  byId('book-reset').onclick=()=>{
    year.value=person.value=section.value=query.value=''
    line.checked=false
    update()
  }
  update()
}
