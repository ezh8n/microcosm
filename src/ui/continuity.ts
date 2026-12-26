import { calendar } from '../engine/clock.ts'
import type { World,Point } from '../engine/types.ts'
import { labels,type ContinuityOptions } from '../engine/continuity.ts'
import { sprite } from './art.ts'
import { byId,icon,safe } from './shell.ts'
import './continuity.css'

const switches={care:'아이에게 물과 열매 가져다주기',household:'가족 재회와 공동 거주',
  emergency:'행동 중 긴급 음수',waterworks:'우물과 빗물 정수',signals:'위험을 알리는 몸짓 학습'}
const keys=Object.keys(switches) as (keyof ContinuityOptions)[]
const checkbox=(k:string)=>byId<HTMLInputElement>('settle-'+k)

export function settlementSettings(){
  return `<fieldset class="social-options" id="settle-settings">
    <legend>생존과 정착 · M7.5</legend>
    <label><input type="checkbox" id="settle-all" checked>새 규칙 사용</label>
    <div>${keys.map(k=>`<label><input type="checkbox" id="settle-${k}" checked>${switches[k]}</label>`).join('')}</div>
    <small>새 규칙을 끄면 M7 조건으로 시작합니다. 위험 몸짓은 수원 위치 공유와 함께 켜야 전달됩니다.</small>
  </fieldset>`
}
export function bindSettlement(){
  const share=byId<HTMLInputElement>('share')
  function sync(){
    for(const k of keys)checkbox(k).disabled=!checkbox('all').checked||(k==='signals'&&!share.checked)
  }
  checkbox('all').onchange=sync
  share.onchange=sync
  sync()
}
export function settlementOptions(){
  if(!checkbox('all').checked)return undefined
  const options={} as ContinuityOptions
  for(const k of keys)options[k]=checkbox(k).checked&&!checkbox(k).disabled
  return keys.some(k=>options[k])?options:undefined
}

export function settlementSummary(){
  return `<button id="settle-open">${sprite('house',27)}<span><strong>정착 기록</strong>
    <small id="settle-summary"></small></span>${icon('ChevronRight',17)}</button>
    <button id="continuity-report">${icon('ChartNoAxesCombined',16)}1,000년 실험 · 생존과 정착</button>`
}
export function updateSettlement(w:World){
  const s=w.continuity
  byId('settle-open').hidden=!s
  if(s)byId('settle-summary').textContent='우물 '+s.works.wells.length+'곳 · 돌봄 '+s.counts.care.toLocaleString('ko-KR')+'회'
}
const date=(tick:number)=>{
  const c=calendar(tick)
  return c.year+'년 '+c.season+' '+c.day+'일 '+c.time
}

export function openSettlement(w:World,modal:(name:string,html:string)=>void,locate:(p:Point)=>void){
  const s=w.continuity
  if(!s)return
  const {counts:c,works:b}=s
  const active=keys.filter(k=>s.options[k]).map(k=>switches[k])
  const entries=s.events.slice().reverse()
  const people=(ids:number[])=>ids.map(id=>`<button data-person="${id}">${icon('Users',15)}${safe(w.residents[id-1].name)}</button>`).join('')
  const title='정착 기록 · '+w.seed
  const tabs=['생활','우물','사건']
  const stats=(pairs:[string,number][])=>`<div class="settle-stats">${pairs.map(([k,v])=>`<div>${k}<b>${v.toLocaleString('ko-KR')}</b></div>`).join('')}</div>`
  const summary=()=>`${stats([['아이에게 전달',c.care],['가족 재회',c.reunion],['입주',c.cohabit],
    ['긴급 음수',c.emergency],['몸짓 전달',c.signal],['다시 인식',c.recognize]])}
    <p>부모와 이웃이 아이에게 물이나 열매를 하나 건넬 때마다 셉니다. 가족이 가까이 돌아온 횟수와 동반자의 집에 입주한 횟수는 따로 기록합니다.</p>
    <p>갈증이 95 이상이면 바쁜 중에도 가진 물을 마십니다. 경고를 들은 뒤 같은 위험을 직접 확인하면 다음에 그 몸짓을 알아봅니다.</p>
    <details><summary>이 섬의 정착 규칙 · ${active.length}개</summary><p>${active.join(' · ')}</p></details>`
  const water=()=>`${stats([['지하수',b.groundwater],['모은 빗물',b.rain],['끓인 빗물',b.filtered],
    ['길어 간 물',b.drawn],['유실',b.lost],['남은 물',b.rain+b.groundwater-b.drawn-b.lost]])}
    <p>우물 한 곳에 깨끗한 물과 빗물을 합쳐 8개까지 담습니다. 빗물은 장작으로 끓여야 마실 수 있습니다.</p>
    ${b.wells.map(a=>`<button class="settle-item" data-house="${a.house}">
      <span>${sprite('water',16)} ${a.house}번 우물</span>
      <span>식수 ${a.clean} · 빗물 ${a.raw}</span>${icon('ChevronRight',15)}</button>`).join('')||
    '<small>아직 우물이 없습니다. 집과 목재 두 개, 돌 한 개가 필요합니다.</small>'}`
  const events=()=>`<p>최근 기록을 96건까지 보관합니다. 잦은 돌봄·재회·취수·몸짓 전달은 일부만 표시합니다.</p>
    <select id="settle-filter" aria-label="정착 사건 종류"><option value="">모든 사건</option>
    ${Object.entries(labels).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select><div id="settle-log"></div>`
  function render(tab:number){
    modal(title,`<div id="settle"><nav>${tabs.map((label,i)=>`<button data-section="${i}" aria-pressed="${i===tab}">${label}</button>`).join('')}</nav>
      ${[summary,water,events][tab]()}</div>`)
    const node=byId('settle')
    node.querySelectorAll<HTMLButtonElement>('[data-section]').forEach((btn,i)=>btn.onclick=()=>render(i))
    node.querySelectorAll<HTMLButtonElement>('[data-house]').forEach((btn,i)=>btn.onclick=()=>{
      const a=b.wells[i],h=w.houses[a.house-1]
      details(a.house+'번 우물',a.built,h,[a.builder],
        `건설한 주민이 목재 두 개와 돌 한 개를 썼습니다. 현재 식수 ${a.clean}개와 빗물 ${a.raw}개가 있습니다.`,1)
    })
    if(tab!==2)return
    const filter=byId<HTMLSelectElement>('settle-filter')
    function update(){
      const items=entries.filter(e=>!filter.value||filter.value===e.kind)
      byId('settle-log').innerHTML=items.map(e=>`<button class="settle-item" data-settle-id="${e.id}">
        <span><small>${date(e.tick)} · ${labels[e.kind]}</small>${safe(e.result)}</span>${icon('ChevronRight',15)}</button>`).join('')||
        '<p>아직 해당하는 기록이 없습니다.</p>'
      node.querySelectorAll<HTMLButtonElement>('[data-settle-id]').forEach((btn,i)=>btn.onclick=()=>{
        const e=items[i]
        details(labels[e.kind],e.tick,e,e.actors,safe(e.cause)+'<br>'+safe(e.result),2)
      })
    }
    filter.onchange=update
    update()
  }
  function details(name:string,tick:number,point:Point,actors:number[],text:string,tab:number){
    modal(name,`<div id="settle"><small>${date(tick)} · (${point.x}, ${point.y})</small><p>${text}</p>
      <div class="row">${people(actors)}</div><button id="goto" class="primary">${icon('MapPin')}지도에서 보기</button>
      <button id="settle-back">${icon('ArrowLeft',16)}정착 기록</button></div>`)
    locate(point)
    byId('settle-back').onclick=()=>render(tab)
  }
  render(0)
}
