import { calendar } from '../engine/clock.ts'
import { SIZE, type Bond, type Memory, type Resident, type SocialKind, type World } from '../engine/types.ts'
import { byId, icon, safe } from './shell.ts'
import { portrait, sprite } from './art.ts'

export type SocialPage = 'trust' | 'memories'
const kinds: Record<SocialKind, string> = {
  danger:'위험 감지', warning:'경고', rescue:'구조', shelter:'피난처 제공', repair:'복구', migrate:'이주',
  companion:'반려 동물',
  share:'수원 공유', aid:'도움', repay:'보답', refuse:'거절', compete:'경쟁', meet:'만남', discover:'수원 발견', verify:'수원 확인',
}
const signed = (value:number) => value > 0 ? '+' + value : String(value)
const tone = (value:number) => value > 0 ? 'positive' : value < 0 ? 'negative' : 'neutral'
const stamp = (tick:number) => {
  const {year, season, day, time} = calendar(tick)
  return `${year}년 ${season} ${day}일 · ${time}`
}
const person = (w:World, id:number) => w.residents[id-1]
const reverse = (r:Resident, id:number) => r.mind.bonds.find(b => b.other === id)
const source = (m:Memory) => m.source === 'heard' ? '전해 들음' : '직접 경험'
const score = (value:number | undefined) => value === undefined ? '—' : `<b class="${tone(value)}">${signed(value)}</b>`

export function mood(p:Resident) {
  const value = p.mind.mood
  const label = !p.health ? '사망' : value >= 30 ? '기쁨' : value >= 5 ? '흐뭇함'
    : value <= -30 ? '침울함' : value <= -5 ? '불안' : '차분함'
  const el = byId('mood')
  el.textContent = label
  el.className = 'mood ' + tone(p.health ? value : 0)
  el.title = '기분 ' + signed(value)
}

function traits(p:Resident) {
  const { reciprocity, caution, risk } = p.mind.traits
  return `<div class="trait-strip" aria-label="성격 점수, 100점 만점">
    <span>호혜성<b>${reciprocity}</b></span><span>경계심<b>${caution}</b></span><span>위험 선호<b>${risk}</b></span>
  </div>`
}

// Two arrows on each branch show independent, directed trust. An absent reverse
// edge is omitted rather than confused with a known score of zero.
function branch(x:number, outgoing:number, incoming:number|undefined) {
  const dx = x - 50, dy = 60
  const len = Math.hypot(dx * 2.6, dy)
  const arrow = (trust:number, back:boolean) => {
    const color = trust > 0 ? '#467846' : trust < 0 ? '#b24d36' : '#9d855c'
    const reverse = back ? 'rotate(180)' : ''
    const half = (len - 38) / 2
    return `<g transform="${reverse}" stroke="${color}" stroke-width="2" fill="${color}">
      <path d="M-4 ${-half}V${half}"/>
      <path d="M-7 ${half-5}l3 5 3-5Z" stroke-linejoin="round"/>
    </g>`
  }
  const angle = -Math.atan2(dx*2.6, dy)*180/Math.PI
  return `<g transform="translate(${130 + dx * 1.3} 58) rotate(${angle})">
    ${arrow(outgoing,false)}${incoming === undefined ? '' : arrow(incoming,true)}
  </g>`
}

function graph(w:World, p:Resident, friends:Bond[]) {
  const contacts = friends.slice(0,4).map((b, i) => {
    const other = person(w,b.other)
    const x = (i + .5) * 100 / Math.min(friends.length,4)
    return {other,x,edge:branch(x,b.trust,reverse(other,p.id)?.trust)}
  })
  return `<div class="bond-graph" aria-label="최근 관계 최대 네 명">
    <svg viewBox="0 0 260 130" preserveAspectRatio="none" aria-hidden="true">${contacts.map(c=>c.edge).join('')}</svg>
    <button class="origin" data-person="${p.id}" aria-label="${safe(p.name)} 주민 정보">${portrait(p.id)}</button>
    ${contacts.map(({other,x})=>`<button class="contact" style="left:${x}%" data-person="${other.id}"
      aria-label="${safe(other.name)} 관찰">${portrait(other.id)}<span>${safe(other.name)}</span></button>`).join('')}
  </div>`
}

function relationships(w:World, p:Resident, suggestion?:Resident) {
  const bonds = [...p.mind.bonds].reverse()
  if (!bonds.length) return `<p class="quiet">아직 맺은 관계가 없습니다. 가까운 주민과 만나면 두 사람의 신뢰가 표시됩니다.</p>
    ${suggestion ? `<button data-network="${suggestion.id}">${portrait(suggestion.id)}${safe(suggestion.name)}의 관계 보기 ${icon('ChevronRight',15)}</button>` : ''}`
  return `${graph(w,p,bonds)}
    <small class="bond-key">최근 만난 주민 · <b class="positive">신뢰</b> / <b class="negative">불신</b></small>
    <div class="trust-row headings"><span>상대</span><span>보낸 신뢰</span><span>받은 신뢰</span></div>
    ${bonds.map(b=>{
      const r = person(w,b.other)
      return `<button data-bond="${b.other}" class="trust-row">
        <span>${portrait(r.id)}${safe(r.name)}</span><span>${score(b.trust)}</span>
        <span>${score(reverse(r,p.id)?.trust)}</span>${icon('ChevronRight',15)}
      </button>`
    }).join('')}
    <small class="quiet">신뢰는 −100부터 +100까지입니다. 관계 기록이 없으면 —로 표시합니다.</small>`
}

function memories(p:Resident) {
  const { tip, memories } = p.mind
  const water = tip ? `<div class="water-tip">${sprite('water',16)}
    들은 수원 (${tip.tile % SIZE}, ${Math.floor(tip.tile/SIZE)}) · 확신 ${tip.confidence}%</div>` : ''
  if (!memories.length) return water + '<p class="quiet">아직 기억이 없습니다. 주민이 수원을 발견하거나 이웃을 만나면 이곳에 경험이 쌓입니다.</p>'
  return water + [...memories].reverse().map(m=>`
    <button class="memory" data-memory="${m.event}">
      <span>${stamp(m.tick)}</span>
      <span><b>${kinds[m.kind]}</b> · ${source(m)}${m.event===p.mind.influence?' · 행동 근거':''}</span>
      <span>${safe(m.text)}</span>${icon('ChevronRight',16)}
    </button>`).join('')
}

export function showSocial(w:World, p:Resident, page:SocialPage) {
  const box = byId('body')
  const { bonds, memories: log } = p.mind
  if (!byId('social-view')) {
    box.innerHTML = `<section class="social">
      <div class="profile social-profile">
        <button data-person="${p.id}" title="주민 정보 보기">${portrait(p.id)}</button>
        <div>
          <div class="name"><strong>${safe(p.name)}</strong><span class="mood" id="mood"></span></div>
          <small>기분 <b id="mood-score"></b></small>
        </div>
        <button id="locate" aria-label="주민 위치로 이동">${icon('LocateFixed',21)}</button>
      </div>
      ${traits(p)}
      <nav class="segments" aria-label="관계 및 기억">
        <button data-social="trust">신뢰 <b id="bond-count"></b></button>
        <button data-social="memories">기억 <b id="memory-count"></b></button>
      </nav>
      <div id="social-view"></div>
    </section>`
  }
  mood(p)
  byId('mood-score').textContent = signed(p.mind.mood)
  byId('bond-count').textContent = String(bonds.length)
  byId('memory-count').textContent = String(log.length)
  const content = byId('social-view')
  const suggestion = !bonds.length ? w.residents.find(r=>r.health && r.mind.bonds.length) : undefined
  const key = page === 'trust' ? suggestion?.id.toString() ?? bonds.map(b=>[b.other,b.trust,reverse(person(w,b.other),p.id)?.trust]).join('/')
    : [log.at(-1)?.event,p.mind.tip?.event,p.mind.influence].join('/')
  if (content.dataset.page === page && content.dataset.key === key) return
  const scroll = content.dataset.page === page ? box.scrollTop : 0
  content.dataset.page = page
  content.dataset.key = key
  box.querySelectorAll<HTMLButtonElement>('[data-social]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.social===page)))
  content.innerHTML = page === 'trust' ? relationships(w,p,suggestion) : memories(p)
  box.scrollTop = scroll
}

export function bondDetail(w:World,p:Resident,b:Bond) {
  const other = person(w,b.other)
  const otherBond = reverse(other,p.id)
  const name = safe(p.name), peer = safe(other.name)
  const memory = p.mind.memories.find(m=>m.event===b.event)
  const trace = memory ? `<button data-memory="${memory.event}">${icon('BookOpen')}관련 기억 보기</button>`
    : w.events.some(e=>e.id===b.event) ? `<button data-event="${b.event}">${icon('History')}관련 사건 보기</button>` : ''
  return `<p class="when">마지막 만남 · ${stamp(b.lastTick)}</p>
    <div class="stat">${name} → ${peer}${score(b.trust)}</div>
    <div class="stat">${peer} → ${name}${score(otherBond?.trust)}</div>
    ${b.debt ? `<p>${name}의 남은 보답 · ${b.debt}단위</p>` : ''}
    ${otherBond?.debt ? `<p>${peer}의 남은 보답 · ${otherBond.debt}단위</p>` : ''}
    ${memory ? `<p>${safe(memory.text)}</p>` : ''}
    <div class="event-actions">${trace}
      <button class="primary" data-person="${other.id}">${icon('Eye')}${peer} 관찰</button>
    </div>`
}

export function memoryDetail(w:World,p:Resident,m:Memory) {
  const event = w.events.find(e=>e.id===m.event)
  const other = m.other && person(w,m.other)
  return `<p class="when">${stamp(m.tick)} · (${m.x}, ${m.y})</p>
    <h3>${kinds[m.kind]} · ${source(m)} · 확신 ${m.confidence}%</h3>
    <p>${safe(m.text)}</p>
    ${p.mind.influence===m.event ? `<h3>현재 행동에 준 영향</h3><p>${safe(p.reason)}</p>`:''}
    ${event ? `<h3>원인</h3><p>${safe(event.cause)}</p><h3>결과</h3><p>${safe(event.result)}</p>`:''}
    <div class="stat">기분 변화 ${score(m.moodDelta)}</div>
    ${other ? `<div class="stat">${safe(other.name)}에 대한 신뢰 변화 ${score(m.trustDelta)}</div>` : ''}
    <div class="event-actions">
      ${other ? `<button data-person="${other.id}">${icon('Eye')}${safe(other.name)} 관찰</button>` : ''}
      ${event ? `<button data-event="${m.event}">${icon('History')}섬의 기록 보기</button>` : ''}
      <button class="primary" id="goto">${icon('MapPin')}기억의 장소 보기</button>
    </div>`
}
