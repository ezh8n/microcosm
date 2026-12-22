import { MAX_ACTIVE, MAX_RESIDENTS, TICKS_PER_DAY, TICKS_PER_YEAR,
  type Life, type LifeEntry, type Resident, type World } from './types.ts'
import { distance, emptyStock, tile } from './rules.ts'
import { environmentalDraw, seedOf } from './random.ts'
import { probes } from './probes.ts'
import { createSafety } from './ecology.ts'
import { createAccount } from './wealth.ts'
import { createMind } from './mind.ts'
import { newSpeaker } from './culture.ts'
import { createLog } from './history.ts'
import { route, type SpatialIndex } from './spatial.ts'

const DAY = TICKS_PER_DAY, YEAR = TICKS_PER_YEAR
const clamp = (n:number,min:number,max:number) => Math.max(min,Math.min(n,max))
const who = (w:World,id:number) => w.residents[id-1]
const names = '새봄 별빛 단비 봄이 온유 한결 해온 도담 시우 나래 나린 은하 해든 서율 여름 소담 지율 솔비 슬기 하늘 단우 윤호 정우 연우 채은 새별 가람 가을 시아 누리빛'.split(' ')

// Founders entered the simulation at a known age. Do not invent their birth dates.
export function founderLife(seed:string,p:Pick<Resident,'id'|'health'|'age'|'x'|'y'|'name'|'reason'>,tick=0):Life {
  return {
    generation:1, parents:[], children:[], partner:null, pairedAt:null, born:null, died:null,
    cause:p.health ? null : 'unknown', care:0,
    lifespan:Math.max(p.age+1, 66 + Math.floor(environmentalDraw(seedOf(seed+'/life'),0,p.id)*25)),
    records:[{tick,event:null,kind:'arrival',x:p.x,y:p.y,actors:[p.id],
      text:tick ? p.name+'의 이전 기록을 이어받았습니다.' : p.name+'의 섬 생활이 시작되었습니다.',
      cause:tick ? '이전 저장본의 상태에서 가족 기록을 시작합니다.' : p.age+'세에 섬에 도착했습니다.'}],
  }
}

export function record(w:World,p:Resident,kind:LifeEntry['kind'],event:number|null,
  actors:number[],text:string,cause:string) {
  p.life.records.push({kind,event,tick:w.tick,x:p.x,y:p.y,actors,text,cause})
}

function ancestors(w:World,start:Resident,match:number) {
  const seen = new Set<number>()
  const stack = [...start.life.parents]
  while (stack.length) {
    const id = stack.pop()!
    if (id === match) return true
    if (seen.has(id)) continue
    seen.add(id)
    stack.push(...who(w,id).life.parents)
  }
  return false
}

// Do not pair direct ancestors or people with a parent or grandparent in common.
export function closeKin(w:World,a:Resident,b:Resident) {
  if (a.id === b.id) return true
  if (ancestors(w,a,b.id) || ancestors(w,b,a.id)) return true
  const near = (p:Resident) => [...p.life.parents,...p.life.parents.flatMap(id=>who(w,id).life.parents)]
  const relatives = near(a)
  return near(b).some(id=>relatives.includes(id))
}

export function endLife(w:World,p:Resident,id:number,cause:'age'|'hunger'|'thirst'|'disaster'|'bear') {
  const life = p.life
  life.died = w.tick
  life.cause = cause
  record(w,p,'death',id,[p.id],p.name+'의 삶이 '+p.age+'세에 끝났습니다.',p.reason)
  const kin = [...life.parents,...life.children]
  if (life.partner) {
    const partner = who(w,life.partner)
    kin.push(partner.id)
    partner.life.partner = partner.life.pairedAt = null
    life.partner = life.pairedAt = null
  }
  for (const n of kin) {
    const r = who(w,n)
    if (!r.health) continue
    r.mind.mood = Math.max(-100,r.mind.mood-35)
    const role = life.children.includes(n) ? '부모' : life.parents.some(k=>k===n) ? '자녀' : '동반자'
    record(w,r,'loss',id,[p.id,n],role+' '+p.name+'의 죽음을 애도했습니다.',p.reason)
  }
}

export function birthday(w:World,p:Resident) {
  p.age++
  if (p.age !== 18 || !w.social.options.generations) return
  const cause = '18세가 되어 독립한 성인으로 살아갑니다.'
  const event = createLog(w,'adult',p,[p.id],p.name+'의 성년',cause,'이제 동반자를 선택할 수 있습니다.')
  record(w,p,'adult',event,[p.id],p.name+'의 성년',cause)
}

function trust(p:Resident,id:number) {
  return p.mind.bonds.find(b=>b.other===id)?.trust ?? 0
}
function free(w:World,p:Resident) {
  if (p.age<18 || p.life.partner || p.health<60 || p.hunger>=70 || p.thirst>=70 || p.mind.mood<=-35) return false
  const loss = p.life.records.findLast(r=>r.kind==='loss')
  return !loss || w.tick-loss.tick>=3*DAY
}

// Only consider previously known contacts who are present, willing and mutually trusted.
function court(w:World,a:Resident) {
  if (!free(w,a)) return
  let best = 0, partner: Resident | undefined
  for (const bond of a.mind.bonds) {
    if (bond.trust<5) continue
    const b = who(w,bond.other)
    if (!free(w,b) || distance(a,b)>2 || Math.abs(a.age-b.age)>18) continue
    const back = trust(b,a.id)
    if (back<5) continue
    const affinity = Math.min(bond.trust,back) + (a.home && a.home===b.home ? 3 : 0)
      - (a.mind.traits.caution+b.mind.traits.caution)*.02 - Math.abs(a.age-b.age)*.18
    if (affinity>best && !closeKin(w,a,b)) {
      best = affinity
      partner = b
    }
  }
  if (!partner) return
  const b = partner
  const pair = [a.id,b.id]
  const text = a.name+' · '+b.name+'의 동반자 약속'
  const cause = `가까이에서 서로를 다시 만났습니다. 두 사람의 신뢰는 각각 ${trust(a,b.id)}, ${trust(b,a.id)}입니다.`
  const event = createLog(w,'partner',a,pair,text,cause,'두 사람이 동반자가 됐습니다.')
  for (const [p,q] of [[a,b],[b,a]]) {
    p.life.partner=q.id
    p.life.pairedAt=w.tick
    p.mind.mood=Math.min(100,p.mind.mood+18)
    record(w,p,'partner',event,pair,text,cause)
  }
}

function ready(w:World,p:Resident) {
  const last = p.life.children.at(-1)
  return p.age>=18 && p.age<=48 && p.health>=80 && p.hunger<55 && p.thirst<55 && p.fatigue<75 &&
    p.home && p.life.children.length<4 && (!last || w.tick-who(w,last).life.born! >= 6*YEAR)
}

function welcome(w:World,a:Resident,b:Resident,index:SpatialIndex) {
  const parents = [a.id,b.id] as [number,number]
  const id = w.residents.length + 1, n = id-w.founders-1
  const mind = createMind(w.seed,id)
  const gene = seedOf(w.seed+'/birth/'+parents.join('/')+'/'+id)
  let k = 0
  const inherited = (x:number,y:number,spread:number) =>
    Math.round((x+y)/2)+Math.floor(environmentalDraw(gene,w.tick,k++)*(2*spread+1))-spread
  for (const key of ['risk','caution','reciprocity'] as const) {
    mind.traits[key] = clamp(inherited(a.mind.traits[key],b.mind.traits[key],12),0,100)
  }
  const life:Life = {
    generation:1+Math.max(a.life.generation,b.life.generation),parents,children:[],
    partner:null,pairedAt:null, born:w.tick,died:null,cause:null,care:2,records:[],
    lifespan:clamp(inherited(a.life.lifespan,b.life.lifespan,8),62,96),
  }
  const child:Resident = {
    group:null,pets:[],safety:createSafety(),account:createAccount(),id,name:names[n%names.length]+(n<names.length?'':Math.floor(n/names.length)+1),
    age:0,health:100,hunger:0,thirst:0,fatigue:0,inventory:emptyStock(),x:a.x,y:a.y,
    mind,life,home:null,plan:null,until:w.tick+1,action:'rest',spring:null,
    reason:'가족 곁에서 첫날을 보냅니다.',
  }
  // A newborn receives real provisions. No initial inventory comes from outside the world.
  for (const item of ['food','water'] as const) {
    const source = a.inventory[item]>=b.inventory[item] ? a : b
    source.inventory[item]--
    child.inventory[item]++
    if (item==='water') probes.get(w)?.onWaterTransfer?.(child,source,'birth')
  }
  w.residents.push(child)
  w.culture.speakers.push(newSpeaker())
  index.add(child)
  const actors=[id,...parents]
  const text=child.name+'의 탄생'
  const cause=a.name+' · '+b.name+' 두 사람이 집과 여분의 물, 열매를 마련했습니다.'
  const event=createLog(w,'birth',child,actors,text,cause,life.generation+'세대 주민이 태어났습니다.')
  record(w,child,'birth',event,actors,text,cause)
  for (const p of [a,b]) {
    p.life.children.push(id)
    p.mind.mood = Math.min(100,p.mind.mood+20)
    record(w,p,'child',event,actors,child.name+'의 부모가 되었습니다.',cause)
  }
}

// One household decision every 24 ticks, staggered by ID. Scarcity can postpone it indefinitely.
export function familyStep(w:World,index:SpatialIndex) {
  const list = w.residents
  for (let i=(w.tick-1)%24;i<list.length;i+=24) {
    const a=list[i]
    if (!a.health || a.age<18) continue
    if (!a.life.partner) {
      court(w,a)
      continue
    }
    if (a.id>a.life.partner) continue
    const b=who(w,a.life.partner)
    probes.get(w)?.onHousehold?.(a,b)
    if (w.tick-a.life.pairedAt!<8*DAY || !ready(w,a)) continue
    if (!ready(w,b) || distance(a,b)>2 || trust(a,b.id)<0 || trust(b,a.id)<0) continue
    if (a.inventory.food+b.inventory.food<3 || a.inventory.water+b.inventory.water<3) continue
    const willingness = .06 + (a.mind.traits.reciprocity+b.mind.traits.reciprocity)*.0007
    if (environmentalDraw(w.social.climate,w.tick,-3-a.id)>=willingness) continue
    if (list.length>=MAX_RESIDENTS || (list.length>=MAX_ACTIVE && list.filter(p=>p.health).length>=MAX_ACTIVE)) continue
    welcome(w,a,b,index)
  }
}

// A nearby parent can spend surplus stock on a dependent even when public sharing is off.
export function tend(w:World,p:Resident,index:SpatialIndex) {
  const young = p.age < 2
  for (const id of p.life.parents) {
    const q = who(w,id)
    if (!q.health || distance(p,q)>2) continue
    if (young && distance(p,q)>0) {
      // A carried child can rejoin a guardian only across one passable step.
      if (distance(p,q)>1 || route(w,p,tile(q))?.length!==1) continue
      index.remove(p)
      p.x=q.x
      p.y=q.y
      index.add(p)
    }
    for (const item of ['water','food'] as const) {
      const need = item==='water'?'thirst':'hunger'
      if (p.inventory[item] || p[need]<25 || q.inventory[item]<1 || (q.inventory[item]===1 && q[need]>=35)) continue
      p.inventory[item]++
      q.inventory[item]--
      if (item==='water') probes.get(w)?.onWaterTransfer?.(p,q,'care')
      if (++p.life.care===3) {
        const text=q.name+'의 첫 돌봄'
        const cause=p.name+'의 '+(item==='water'?'물이':'열매가')+' 떨어져 한 단위를 건넸습니다.'
        const actors=[p.id,q.id]
        const event=createLog(w,'care',p,actors,text,cause,'가족의 소지품을 나누었습니다.')
        for (const r of [p,q]) record(w,r,'care',event,actors,text,cause)
      }
    }
    if (young) return true
  }
  return false
}

// Observational learning requires the parent to be physically collecting water nearby.
export function teach(w:World,p:Resident,source:number) {
  for (const id of p.life.children) {
    const c=who(w,id)
    if (c.age>=18 || !c.health || distance(c,p)>2 || c.life.records.some(r=>r.kind==='learn')) continue
    c.spring=source
    c.mind.seenTick=w.tick
    c.mind.firstWaterTick ??= w.tick
    const text=p.name+'에게 배운 물 긷기'
    const cause=`${c.name}의 눈앞에서 부모가 (${p.x}, ${p.y})에 있는 물을 길었습니다.`
    const actors=[id,p.id]
    const event=createLog(w,'learn',c,actors,text,cause,'직접 본 수원의 위치를 기억합니다.')
    record(w,c,'learn',event,actors,text,cause)
    record(w,p,'learn',event,actors,c.name+'에게 물 긷기를 보여 줬습니다.',cause)
  }
}
