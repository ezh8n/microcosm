import { settlementSummary,updateSettlement } from './continuity.ts'
import { waterHistory } from './water-history.ts'
import { calendar } from '../engine/clock.ts'
import type { Action, Item, Resident, World, WorldEvent } from '../engine/types.ts'
import { byId, icon, button, safe } from './shell.ts'
import { portrait, sprite } from './art.ts'
import { mood } from './social.ts'
import { personPets, animalGlyph } from './pets.ts'
import { groupLink, membership } from './politics.ts'
import { languageLink, languageSummary } from './language.ts'

const states = [
  ['health', '체력', 'heart'], ['hunger', '허기', 'food'],
  ['thirst', '갈증', 'water'], ['fatigue', '피로', 'moon'],
] as const
export const labels: Record<Item,string> = { food:'열매', water:'물', wood:'목재', stone:'돌' }
const items = Object.keys(labels) as Item[]
const actions: Record<Action,string> = {
  explore:'탐색 중', move:'이동 중', gather:'채집 중', drink:'물 마시는 중', eat:'식사 중',
  rest:'휴식 중', build:'건축 중', dead:'사망',
}
export const dateLabel = (tick: number) => {
  const { year, season, day } = calendar(tick)
  return `${year}년 ${season} ${day}일`
}

export type Tab = 'person' | 'social' | 'family' | 'economy' | 'politics' | 'language' | 'nature' | 'world' | 'events'
export function setupPerson() {
  byId('body').innerHTML = `<section class="person">
    <div class="profile">
      <div id="avatar"></div>
      <div><div class="name"><strong id="name"></strong><span id="age"></span><span class="mood" id="mood"></span></div>
      <button id="locate" title="주민 위치로 이동">${icon('MapPin',14)}<span id="coordinates"></span></button></div>
      ${button('star','즐겨찾기','Star')}
    </div>
    <div class="doing">
      <div>${icon('Footprints',17)}<b id="action"></b></div>
      <p id="reason"></p>
      <button id="basis" hidden>관련 기억 ${icon('ChevronRight',14)}</button>
    </div>
    <div class="meters">
    ${states.map(([key,label,glyph])=> `<div class="meter ${key}">${sprite(glyph,19)}
      ${label}<div class="track"><div id="bar-${key}"></div></div><b id="${key}"></b></div>`).join('')}
    </div>
    <h3>${icon('Backpack',17)}소지품<button id="assets-link" data-economy="personal">재산과 비축량 ${icon('ChevronRight',14)}</button></h3>
    <div class="inventory">
    ${items.map(key => `<div title="${labels[key]}" aria-label="${labels[key]}">${sprite(key,22)}<b id="${key}"></b></div>`).join('')}
    </div>
    <div class="person-links">
      <button data-social="trust">${icon('Users',16)}관계 <b id="bond-count"></b></button><i></i>
      <button data-social="memories">${icon('BookOpen',16)}기억 <b id="memory-count"></b></button>
    </div>
    <button id="pedigree-link" data-family="tree">${icon('Network',16)}가계도 · 생애 <span id="kin-summary"></span>${icon('ChevronRight',15)}</button>
    <button id="danger-link" data-nature="memory" hidden>${icon('Shield',16)}위험 기억 <span></span>${icon('ChevronRight',15)}</button>
    <div id="person-group" hidden></div>
    <button id="person-language" data-language="lexicon" hidden>${icon('MessagesSquare',16)}어휘와 문화<span></span>${icon('ChevronRight',15)}</button>
    <div id="person-pets" class="companions" hidden></div>
    <div class="row actions">
      <button id="follow" class="primary">${icon('LocateFixed',18)}<span id="tracking"></span></button>
      ${button('list','다른 주민 보기','List','목록')}
    </div>
  </section>`
}

export function showPerson(w: World, p: Resident, follow: boolean, favorite: boolean) {
  if (!byId('name')) setupPerson()
  personPets(w,p)
  membership(w,p)
  languageSummary(w,p)
  if (byId('avatar').dataset.id !== String(p.id)) {
    byId('avatar').dataset.id = String(p.id)
    byId('avatar').innerHTML = portrait(p.id)
    byId('name').textContent = p.name
  }
  byId('age').textContent = p.age+'세'
  mood(p)
  byId('bond-count').textContent = String(p.mind.bonds.length)
  byId('memory-count').textContent = String(p.mind.memories.length)
  const basis = byId('basis')
  basis.hidden = !p.mind.memories.some(m=>m.event===p.mind.influence)
  basis.dataset.memory = p.mind.influence ? String(p.mind.influence) : ''
  byId('coordinates').textContent = p.x+', '+p.y
  byId('star').setAttribute('aria-pressed', String(favorite))
  byId('action').textContent = actions[p.action]
  byId('reason').textContent = p.reason
  for (const [key] of states) {
    const value = Math.round(p[key])
    byId('bar-'+key).style.width = value+'%'
    byId(key).textContent = String(value)
  }
  for (const key of items) byId(key).textContent = String(p.inventory[key])
  byId('kin-summary').textContent = `${p.life.generation}세대 · 자녀 ${p.life.children.length}명`
  const risk=byId('danger-link')
  risk.hidden=!(p.safety.scars.length || p.safety.response || p.safety.injury)
  if(!risk.hidden) risk.querySelector('span')!.textContent=p.safety.scars.length+'건 · 부상 '+Math.round(p.safety.injury)
  byId<HTMLButtonElement>('follow').disabled = !p.health
  byId('tracking').textContent = follow ? '추적 중' : '주민 추적'
  byId('follow').setAttribute('aria-pressed',String(follow))
}

export function directory(w: World, favorites: Set<number>) {
  return `${favorites.size ? `<button class="starred" data-line="0">${icon('Star',17)}즐겨찾기와 후손 ${icon('ChevronRight',16)}</button>` : ''}
  <div class="directory">${[...w.residents]
    .sort((a,b) => +favorites.has(b.id) - +favorites.has(a.id))
    .map(p => `<button data-person="${p.id}">
      ${portrait(p.id)}<b>${safe(p.name)} ${favorites.has(p.id) ? '★':''}</b>
      <small>${p.age}세</small><span>${actions[p.action]}</span>${icon('ChevronRight',15)}
    </button>`).join('')}</div>`
}

export function showWorld(w: World) {
  const alive = w.residents.filter(p => p.health)
  const settled = alive.filter(p => p.home)
  const stock = w.totals
  const {counters,options} = w.social
  const box = byId('body')
  if (!byId('ticks')) box.innerHTML = `<section class="stats">
    <h2>${sprite('island',34)}${safe(w.seed)}</h2>
    ${settlementSummary()}
    <button id="long-report">${icon('ChartNoAxesCombined',16)}300년 실험 · 세대와 생존</button>
    <button id="run-years">${icon('FastForward',16)}장기 진행 · 최대 300년</button>
    <div class="stat"><span>생존 주민</span><b id="alive"></b></div>
    <div class="stat"><span>정착한 주민</span><b id="settled"></b></div>
    <div class="stat"><span>오두막</span><b id="cottages"></b></div>
    <div class="stat"><span>날씨</span><b id="weather"></b></div>
    <div class="demography">
      <span>출생<b id="births"></b></span><span>사망<b id="deaths"></b></span><span>미성년<b id="minors"></b></span>
    </div>
    <button id="recent-born" hidden></button>
    <button data-until="family" title="다음 출생, 동반자, 성인 또는 사망까지 최대 1년 진행">${icon('FastForward',16)}다음 가족 사건 · 최대 1년</button>
    <h3>${icon('Users')}주민 간 교류</h3>
    <div class="stat"><span>수원 공유 · 확인</span><b id="reports"></b></div>
    <small id="tip-note">최근 수원 정보가 없는 주민이 근처 이웃에게 위치를 묻습니다.</small>
    <button id="tip-link" hidden></button>
    <div class="stat"><span>도움 요청 · 거절</span><b id="requests"></b></div>
    <div class="stat"><span>나눈 물 · 열매</span><b id="gifts"></b></div>
    <div class="stat"><span>보답 · 경쟁</span><b id="reciprocity"></b></div>
    <button id="compare">1,000명 실험 결과</button>
    <button id="pressure">수원 혼잡과 나눔 분석</button>
    <h3>${icon('Sprout')}자원 변화</h3>
    <table><thead><tr><th>자원</th><th>채집</th><th>소비</th><th>재생</th></tr></thead>
    <tbody>${items.map(key=>`<tr><td>${sprite(key,16)}${labels[key]}</td>
      <td id="g-${key}"></td><td id="c-${key}"></td><td id="r-${key}"></td></tr>`).join('')}</tbody></table>
    <small>채집은 지도 자원만 셉니다. 우물에서 길어 온 물은 정착 기록에 따로 표시합니다.</small>
    <div class="stat"><span>경과 틱</span><b id="ticks"></b></div>
    <button id="new" class="primary">${icon('Plus')}새 세계 만들기</button>
  </section>`
  updateSettlement(w)
  byId('alive').textContent = alive.length+' / '+w.residents.length+'명'
  byId('births').textContent = w.residents.length - w.founders + '명'
  byId('deaths').textContent = w.residents.length - alive.length + '명'
  byId('minors').textContent = alive.filter(q=>q.age<18).length+'명'
  const latest = w.residents.at(-1)!
  const jump = byId('recent-born')
  jump.hidden = latest.life.born === null
  if (!jump.hidden) {
    jump.dataset.kin = String(latest.id)
    jump.textContent = `최근 출생 · ${latest.name}의 가계도`
  }
  byId('settled').textContent = settled.length+'명'
  byId('cottages').textContent = w.houses.length+'채'
  byId('weather').textContent = w.weather+' · '+w.temperature+'°C'
  const counts = (a:number,b:number) => a+'회 · '+b+'회'
  byId('reports').textContent = options.information ? counts(counters.shared,counters.verified) : '공유 꺼짐'
  byId('tip-note').hidden = !options.information || counters.shared > 0
  const witness = w.residents.find(p=>p.mind.memories.some(m=>m.kind==='share'&&m.source==='heard'))
  const link = byId('tip-link')
  link.hidden = !witness
  if (witness) {
    link.dataset.tips = String(witness.id)
    link.textContent = witness.name+'의 수원 제보 기억 보기'
  }
  byId('requests').textContent = options.aid ? counts(counters.requested,counters.refused) : '나눔 꺼짐'
  byId('gifts').textContent = counters.water+'개 · '+counters.food+'개'
  byId('reciprocity').textContent = counts(counters.repaid,counters.contested)
  byId('ticks').textContent = w.tick.toLocaleString('ko-KR')
  for (const key of items) {
    byId('g-'+key).textContent = String(stock.gathered[key])
    byId('c-'+key).textContent = String(stock.consumed[key])
    byId('r-'+key).textContent = String(stock.regrown[key])
  }
}

const filters = {
  all: { label:'전체', kinds:[] },
  water: { label:'수원', kinds:['discover','share','verify'] },
  aid: { label:'나눔', kinds:['aid','refuse','repay'] },
  compete: { label:'경쟁', kinds:['compete'] },
  family: { label:'가족', kinds:['partner','birth','adult','care','learn','death'] },
  economy: { label:'경제', kinds:['deposit','withdraw','redistribute','trade','decline','inherit'] },
  politics: { label:'집단', kinds:['politics'] },
  language: { label:'언어', kinds:['culture'] },
  nature: { label:'자연', kinds:['disaster','response','danger','warning','rescue','shelter','repair','migrate','animal','companion'] },
}
export type HistoryFilter = keyof typeof filters

export function showHistory(w: World, filter: HistoryFilter) {
  const box = byId('body')
  if (!byId('timeline')) box.innerHTML = `<section class="history">
    <h2>섬의 기록</h2>
    <button id="open-chronicle">${icon('ScrollText',16)}연대기 검색 · 연도별 기록${icon('ChevronRight',16)}</button>
    <small id="history-limit"></small>
    <nav class="segments" aria-label="사건 종류">${Object.entries(filters).map(([key,v])=>
      `<button data-filter="${key}">${v.label}</button>`).join('')}</nav>
    <div id="timeline"></div>
    <p class="quiet" id="no-record">최근 기록에 해당 사건이 없습니다.</p>
  </section>`
  const timeline = byId('timeline')
  if (timeline.dataset.filter !== filter) {
    byId('history-limit').textContent=filter==='water'?'주민이 기억하는 수원 기록을 포함해 최근 200건까지 표시합니다.':'최근 주요 사건 200건까지 표시합니다.'
    timeline.dataset.filter = filter
    box.querySelectorAll<HTMLButtonElement>('button[data-filter]').forEach(b=>b.setAttribute('aria-pressed', String(b.dataset.filter===filter)))
    timeline.replaceChildren()
    timeline.dataset.last = '0'
    box.scrollTop = 0
  }
  // Retain the buttons the observer may be reading, even at high speed.
  const previous = Number(timeline.dataset.last)
  const newest = w.events.at(-1)?.id ?? 0
  if (newest === previous) return
  const events=filter==='water'?waterHistory(w):w.events
  // A memory can also disappear from the middle of the list.
  if(filter==='water'){
    const ids=events.map(e=>e.id+(e.id<(w.events[0]?.id??0)?'m':'')).join(',')
    if(previous && timeline.dataset.sources===ids){timeline.dataset.last=String(newest);return}
    timeline.dataset.sources=ids
    timeline.replaceChildren()
  }
  const first = events[0]?.id ?? 0
  while (timeline.lastElementChild && Number(timeline.lastElementChild.getAttribute('data-event')) < first) {
    timeline.lastElementChild.remove()
  }
  const kinds:string[] = filters[filter].kinds
  const rows:string[] = []
  for (let i=events.length-1; i>=0 && (filter==='water'||events[i].id>previous); i--) {
    const e = events[i]
    if (filter!=='all' && !kinds.includes(e.kind)) continue
    rows.push(`<button data-event="${e.id}">
      <span>${dateLabel(e.tick)} · ${calendar(e.tick).time}</span>
      <b>${safe(e.text)}</b>${icon('MapPin',16)}</button>`)
  }
  if (rows.length) timeline.insertAdjacentHTML('afterbegin',rows.join(''))
  timeline.dataset.last = String(newest)
  byId('no-record').hidden = !!timeline.childElementCount
}

export function detail(e: WorldEvent, w: World) {
  return `<p class="when">${dateLabel(e.tick)} ${calendar(e.tick).time} · (${e.x}, ${e.y})</p>
  <h3>원인</h3><p>${safe(e.cause)}</p><h3>결과</h3><p>${safe(e.result)}</p>
  <div class="event-actions">${e.actors.map(id => `<button data-person="${id}">${icon('Eye')}${safe(w.residents.find(p=>p.id===id)!.name)} 관찰</button>`).join('')}
  ${e.group ? groupLink(w,e.group,e.id):''}
  ${e.kind==='culture'?languageLink(w,e):''}
  ${e.animal?`<button data-animal="${e.animal}">${sprite(animalGlyph(w.fauna.animals[e.animal-1]),18)}${safe(w.fauna.animals[e.animal-1].name)} 관찰</button>`:''}
  ${e.incident && w.env.incidents.some(d=>d.id===e.incident)?`<button data-incident="${e.incident}">${icon('TriangleAlert')}재해 상세 보기</button>`:''}
  ${w.events.some(item=> item.id === e.previous) ? `<button data-event="${e.previous}">${icon('History')}이전 관련 사건</button>` : ''}
  <button class="primary" id="goto">${icon('MapPin')}사건 위치 보기</button></div>`
}
