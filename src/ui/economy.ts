import { calendar } from '../engine/clock.ts'
import { PANTRY_CAP, MAX_LEDGER, wealth, gini, skill, role, markets } from '../engine/wealth.ts'
import type { Flow, FlowKind, Item, Resident, World } from '../engine/types.ts'
import { byId, icon, safe } from './shell.ts'
import { portrait, sprite } from './art.ts'
import { dateLabel, labels } from './inspector.ts'

const pages = { island:'섬 전체', personal:'개인', ledger:'장부' }
export type EconomyPage = keyof typeof pages
const kinds:Record<FlowKind,string> = {
  trade:'물물교환', decline:'교환 거절', deposit:'비축', withdraw:'꺼냄', redistribute:'비축분 나눔', inherit:'상속',
}
const items = Object.keys(labels) as Item[]
const number = new Intl.NumberFormat('ko-KR')
const amount = (value:number) => number.format(value)+'개'
const count = (value:number) => number.format(value)+'회'
const name = (w:World,id:number) => safe(w.residents[id-1].name)
const stamp = (tick:number) => dateLabel(tick)+' '+calendar(tick).time

function put(id:string,value:string) {
  const el = byId(id)
  if (el.textContent!==value) el.textContent = value
}

// Keep focused links and controls intact between ticks.
function refresh(id:string,key:string,markup:()=>string) {
  const el = byId(id)
  if (el.dataset.key===key) return
  el.dataset.key = key
  el.innerHTML = markup()
}

function seek(w:World) {
  return `<div class="leap">
    <button data-until="trade" class="primary" title="다음 물물교환까지 최대 1년 진행" ${w.social.options.barter ? '' : 'disabled'}>
      ${icon('ArrowRightLeft',16)}다음 교환</button>
    <button data-until="winter" title="다음 겨울 첫날까지 진행">${icon('Snowflake',16)}겨울 첫날</button>
  </div>`
}

function island(w:World) {
  const { stockpile, barter, inheritance } = w.social.options
  return `<div class="food-summary">
    <div class="crate" aria-hidden="true">${sprite('food',22)}${sprite('food',22)}${sprite('food',22)}</div>
    <div><h3>주민 식량 <strong id="food-total"></strong></h3>
      <div>휴대 <b id="food-carried"></b> · <span id="food-stored"></span></div>
    </div>
  </div>
  ${seek(w)}
  <div class="stat"><span>현재 허기 100</span><b id="starving"></b></div>
  <div class="stat"><span>누적 인출 · 그중 나눔</span><b id="food-used"></b></div>
  <h3>${icon('ChartNoAxesCombined',17)}재산 분포</h3>
  <div class="demography">
    <span>전체<b id="wealth-total"></b></span>
    <span>1인 평균<b id="wealth-mean"></b></span>
    <span>지니계수<b id="gini"></b></span>
  </div>
  <small>생존자의 소지품과 비축분을 개수로 셉니다. 지니계수가 0에 가까울수록 고릅니다.</small>
  <button id="economy-report">${icon('Snowflake',16)}1,000명 실험 · 겨울 식량난 ${icon('ChevronRight',15)}</button>
  <h3>${icon('Store',17)}누적 거래
    <button data-economy="ledger">장부 열기 ${icon('ChevronRight',14)}</button></h3>
  ${barter ? `<div class="stat"><span>교환 · 그중 재거래</span><b id="trades"></b></div>
    <div class="stat"><span>거절 · 만료</span><b id="declines"></b></div>` :
    '<p class="quiet">물물교환 꺼짐</p>'}
  ${inheritance ? '<div class="stat"><span>상속한 물품</span><b id="inheritances"></b></div>' : ''}
  ${barter ? `<h3>${icon('MapPin',17)}시장 후보 <b id="market-count"></b></h3>
    <small>최근 3일간 한 구역(8×8칸)에서 3가구 이상이 3번 이상 거래하면 지도에 붉은 천막이 나타납니다.</small>
    <div id="markets"></div>` : ''}
  ${!stockpile && !barter ? '<p class="quiet">새 세계를 만들 때 비축과 교환을 켤 수 있습니다.</p>' : ''}`
}

function showIsland(w:World) {
  const living = w.residents.filter(p=>p.health)
  const stored = living.reduce((sum,p)=>sum+p.account.pantry,0)
  const carried = living.reduce((sum,p)=>sum+p.inventory.food,0)
  const { stockpile, barter, inheritance } = w.social.options
  const totals = w.economy.totals
  put('food-total',amount(stored+carried))
  put('food-carried',amount(carried))
  put('food-stored',stockpile ? '비축 '+amount(stored) : '비축 꺼짐')
  put('food-used',stockpile ? amount(totals.withdrawn)+' · '+amount(totals.redistributed) : '비축 꺼짐')
  put('starving',living.filter(p=>p.hunger>=100).length+' / '+living.length+'명')
  const holdings = living.map(wealth)
  const sum = holdings.reduce((a,b)=>a+b,0)
  put('wealth-total',amount(sum))
  put('wealth-mean',living.length ? (sum/living.length).toFixed(1)+'개' : '—')
  put('gini',living.length ? gini(holdings).toFixed(3) : '—')
  if (inheritance) put('inheritances',amount(totals.inherited))
  if (!barter) return
  put('trades',count(totals.trades)+' · '+count(totals.repeated))
  put('declines',count(totals.declined)+' · '+count(totals.expired))
  const places = markets(w)
  put('market-count',places.length+'곳')
  refresh('markets',JSON.stringify(places),()=>places.map(z=>
    `<button data-place="${z.x},${z.y}" title="${stamp(z.tick)} 마지막 거래 위치">
      ${icon('MapPin',15)}${z.x}, ${z.y} <span>${z.households}가구 · ${count(z.trades)}</span>${icon('ChevronRight',14)}
    </button>`).join(''))
}

function personal(w:World,p:Resident) {
  return `<div class="profile">
    <button class="family-avatar" data-person="${p.id}" title="주민 관찰">${portrait(p.id)}</button>
    <div class="kin-name"><strong>${safe(p.name)}</strong><small id="role"></small></div>
    <button id="list">${icon('List',17)}주민 목록</button>
  </div>
  <div class="stat"><span id="holding-label"></span><b id="holding"></b></div>
  <table class="skills">
    <thead><tr><th>물품</th><th>휴대</th><th>총 채집</th><th>숙련도</th></tr></thead>
    <tbody>${items.map(k=>`<tr><td>${sprite(k,17)}${labels[k]}</td>
      <td id="carried-${k}"></td><td id="gathered-${k}"></td><td id="skill-${k}"></td></tr>`).join('')}</tbody>
  </table>
  <small>${w.social.options.skills ? '채집량이 8 · 24 · 60개에 이르면 숙련도가 한 단계씩 오릅니다.' : '이 세계에서는 숙련도가 오르지 않습니다.'}</small>
  <h3>${sprite('house',18)}오두막과 보관함</h3>
  <div id="home-stock"></div>
  <div class="stat"><span>누적 비축 · 인출</span><b id="pantry-moved"></b></div>
  <div class="stat"><span>상속받은 물품</span><b id="inherited-items"></b></div>
  <h3>${icon('ScrollText',17)}최근 활동 <button data-economy="ledger">섬의 장부 ${icon('ChevronRight',14)}</button></h3>
  <div id="last-flow"></div>
  <div class="stat"><span>교환 횟수</span><b id="personal-trades"></b></div>
  <div id="regulars"></div>`
}

function showPersonal(w:World,p:Resident) {
  const { skills, inheritance, stockpile, barter } = w.social.options
  const account = p.account
  put('role',p.health ? (skills ? role(p) : '숙련도 꺼짐') : '사망')
  put('holding-label',p.health ? '재산 · 소지품과 비축분' : '남겨진 물품')
  put('holding',amount(wealth(p)))
  for (const k of items) {
    put('carried-'+k,String(p.inventory[k]))
    put('gathered-'+k,skills ? number.format(account.harvested[k]) : '—')
    const level = skill(p,k)
    refresh('skill-'+k,String(level),()=>skills ?
      `<div class="skill-steps" role="img" aria-label="숙련도 ${level}단계" title="${level} / 3단계">
      ${[1,2,3].map(i=>`<span class="${level>=i?'trained':''}"></span>`).join('')}</div>` : '—')
  }
  const home = p.home ? w.houses[p.home-1] : null
  const household = home ? w.residents.filter(q=>q.health && q.home===p.home) : []
  const stock = household.reduce((n,q)=>n+q.account.pantry,0)
  refresh('home-stock',[home?.id,home?.owner,p.health>0,account.pantry,stock,...household.map(q=>q.id)].join(':'),
    ()=> home ? `<button data-place="${home.x},${home.y}">
        ${icon('MapPin',15)}${p.health ? '' : '옛집 '}${home.x}, ${home.y}
        <span>주인 · ${home.owner ? name(w,home.owner) : '없음'}</span>${icon('ChevronRight',14)}
      </button>
      ${stockpile ? `<div class="stat"><span>${p.health ? '개인 비축량' : '남은 비축분'}</span>
        <b id="personal-stock">${account.pantry} / ${PANTRY_CAP}개</b></div>
        <small>현재 이 집의 주민 ${household.length}명이 보관하는 열매는 총 ${amount(stock)}입니다.</small>` : ''}` :
      '<p class="quiet">집이 없어 보관함을 쓸 수 없습니다.</p>')
  put('pantry-moved',stockpile ? amount(account.deposited)+' · '+amount(account.withdrawn) : '비축 꺼짐')
  put('inherited-items',inheritance ? amount(account.inherited) : '상속 꺼짐')
  put('personal-trades',barter ? count(account.trades) : '교환 꺼짐')
  const last = account.last
  refresh('last-flow',last ? flowKey(last) : '',()=>last ? row(w,last) : '<p class="quiet">아직 장부 기록이 없습니다.</p>')
  refresh('regulars',String(account.trades),()=>account.regulars.slice().reverse().map(q=>
    `<button data-assets="${q.id}">${portrait(q.id)}${name(w,q.id)}
      <span>${q.count>1?'재거래':'첫 거래'} · 총 ${count(q.count)}</span>${icon('ChevronRight',14)}</button>`).join(''))
}

// Not every pantry visit has a WorldEvent. Bind buttons to a transaction, never
// to a shifting ledger index while someone is reading it at high speed.
function flowKey(f:Flow) {
  return [f.tick,f.kind,f.from,f.to,f.item,f.received,f.quantity].join('-')
}

export function findFlow(w:World,p:Resident,key:string) {
  if (p.account.last && flowKey(p.account.last)===key) return p.account.last
  return w.economy.ledger.find(f=>flowKey(f)===key)
}

function row(w:World,f:Flow) {
  const pair = f.from!==f.to
  const who = name(w,f.from)+(pair?' · '+name(w,f.to):'')
  const goods = f.received ? labels[f.item]+' ↔ '+labels[f.received] : labels[f.item]+' '+amount(f.quantity)
  return `<button class="flow" data-flow="${flowKey(f)}">
    <span class="flow-icon">${sprite(f.item,18)}${f.received ? sprite(f.received,18) : ''}</span>
    <span><small>${stamp(f.tick)}</small><b>${who}</b>
    <span><strong class="${f.kind==='decline'?'negative':'positive'}">${kinds[f.kind]}</strong> · ${goods}</span></span>
    ${icon('ChevronRight',15)}</button>`
}

export function flowDetail(w:World,f:Flow) {
  const pair = f.from!==f.to
  const declined = f.kind==='decline'
  return `<p class="when">${stamp(f.tick)} · (${f.x}, ${f.y})</p>
    <h3>${kinds[f.kind]}${declined ? ' · 물품 이동 없음' : ''}</h3>
    <div class="transfer">
      <div>${portrait(f.from)}<b>${name(w,f.from)}</b>
        ${declined ? '제안' : pair ? '건넴' : ''} ${sprite(f.item,17)}${labels[f.item]} ${amount(f.quantity)}</div>
      ${pair ? `<div>${portrait(f.to)}<b>${name(w,f.to)}</b>
        ${f.received ? (declined?'요청받음':'건넴')+sprite(f.received,17)+labels[f.received]+' 1개' : '받은 주민'}</div>` : ''}
    </div>
    <h3>${declined ? '거절 이유' : '경위'}</h3><p>${safe(f.reason)}</p>
    <div class="event-actions">
    ${(pair ? [f.from,f.to] : [f.from]).map(id=>
      `<button data-assets="${id}">${icon('Backpack',16)}${name(w,id)}의 재산 보기</button>`).join('')}
    <button class="primary" id="goto">${icon('MapPin',16)}기록 위치 보기</button></div>`
}

function ledger(w:World) {
  return `<div class="ledger-filter">
    <label for="flow-kind">최근 ${MAX_LEDGER}건</label>
    <select id="flow-kind"><option value="">전체</option>
    ${Object.entries(kinds).map(([k,label])=>`<option value="${k}">${label}</option>`).join('')}</select>
  </div>
  ${seek(w)}
  <div id="ledger"></div>
  <p class="quiet" id="empty-ledger">이 조건에 맞는 장부 기록이 없습니다.</p>`
}

function showLedger(w:World) {
  const filter = byId<HTMLSelectElement>('flow-kind')
  filter.onchange = ()=>showLedger(w)
  const flows = w.economy.ledger
  const box = byId('ledger')
  const newest = flows.at(-1)
  const key = filter.value+':'+(newest ? flowKey(newest) : '')
  if (box.dataset.key===key) return
  box.dataset.key = key
  const keep = new Set<string>()
  const buttons:string[] = []
  const existing = new Set(Array.from(box.children,el=>el.getAttribute('data-flow')))
  for (let i=flows.length-1;i>=0;i--) {
    const f = flows[i]
    if (filter.value && f.kind!==filter.value) continue
    const k = flowKey(f)
    keep.add(k)
    if (!existing.has(k)) buttons.push(row(w,f))
  }
  for (const el of Array.from(box.children)) if (!keep.has(el.getAttribute('data-flow')!)) el.remove()
  if (buttons.length) box.insertAdjacentHTML('afterbegin',buttons.join(''))
  byId('empty-ledger').hidden = !!keep.size
}

export function showEconomy(w:World,p:Resident,page:EconomyPage) {
  const box = byId('body')
  if (!byId('economy-view')) box.innerHTML = `<section class="economy">
    <nav class="segments" aria-label="경제 활동">${Object.entries(pages).map(([k,title])=>
      `<button data-economy="${k}">${title}</button>`).join('')}</nav>
    <div id="economy-view"></div>
  </section>`
  const view = byId('economy-view')
  if (view.dataset.page!==page) {
    view.dataset.page = page
    box.querySelectorAll<HTMLButtonElement>('.segments [data-economy]').forEach(el=>
      el.setAttribute('aria-pressed',String(el.dataset.economy===page)))
    view.innerHTML = page==='island' ? island(w) : page==='personal' ? personal(w,p) : ledger(w)
    box.scrollTop = 0
  }
  if (page==='island') showIsland(w)
  else if (page==='personal') showPersonal(w,p)
  else showLedger(w)
}
