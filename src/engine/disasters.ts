import { damageStores } from './provisions.ts'
import { Resource, SIZE, Terrain, TICKS_PER_DAY, type Point, type World } from './types.ts'
import { hazardLabels, type Disaster, type Hazard } from './ecology.ts'
import { ITEMS, RESOURCE_MAX, emptyStock, point, tile } from './rules.ts'
import { environmentalDraw as draw } from './random.ts'
import { createLog } from './history.ts'
import { probes } from './probes.ts'

// Radius, active ticks, recovery ticks, and damage sensitivity of a wooden house.
// Recovery is local environmental recovery. Structural repairs need resident labour.
const profiles = {
  typhoon: {radius:24, duration:112, recovery:144, structure:.85},
  flood:   {radius:23, duration:148, recovery:180, structure:.96},
  quake:   {radius:18, duration:24, recovery:128, structure:1.38},
  drought: {radius:33, duration:242, recovery:192, structure:0},
  fire:    {radius:16, duration:108, recovery:480, structure:1.48},
  cold:    {radius:31, duration:156, recovery:80, structure:.12},
} as const
const kinds = Object.keys(profiles) as Hazard[]
const clamp = (x:number)=>Math.max(0,Math.min(100,Math.round(x)))
const maximumHistory=96

// Immutable terrain-derived maps are rebuilt on first use after loading. Height is
// a relative topographic index inferred from terrain and local river distance.
const topography = new WeakMap<World,{height:Uint8Array,bank:Uint8Array}>()
function geography(w:World) {
  const cached=topography.get(w)
  if (cached) return cached
  const bank=new Uint8Array(SIZE*SIZE).fill(255)
  const height=new Uint8Array(bank.length)
  for (let i=0;i<bank.length;i++) {
    if (w.terrain[i]===Terrain.River || w.terrain[i]===Terrain.Bridge) bank[i]=0
    else {
      if (i%SIZE) bank[i]=Math.min(bank[i],bank[i-1]+1)
      if (i>=SIZE) bank[i]=Math.min(bank[i],bank[i-SIZE]+1)
    }
  }
  for (let i=bank.length-1;i>=0;i--) {
    if (i%SIZE!==SIZE-1) bank[i]=Math.min(bank[i],bank[i+1]+1)
    if (i<bank.length-SIZE) bank[i]=Math.min(bank[i],bank[i+SIZE]+1)
    const t=w.terrain[i]
    height[i]=t===Terrain.Mountain ? 88 : t===Terrain.Beach ? 5 :
      Math.min(63,bank[i]*2)+(t===Terrain.Forest?9:0)
  }
  const data={height,bank}
  topography.set(w,data)
  return data
}

function origin(w:World,kind:Hazard,key:number):Point {
  const {bank,height}=geography(w)
  const sample=(i:number)=>draw(w.env.rng,w.tick,key+i)
  // Sample both the river basin and the wider island, independently of homes.
  const span=sample(1)<.78?36:98
  let best=-Infinity,chosen=tile({x:SIZE/2,y:SIZE/2})
  for (let j=0;j<64;j++) {
    const x=SIZE/2+Math.round(span*(2*sample(2+3*j)-1))
    const y=SIZE/2+Math.round(span*(2*sample(3+3*j)-1))
    const i=tile({x,y}),t=w.terrain[i]
    if (t===Terrain.Sea) continue
    const bias=kind==='flood' ? (t===Terrain.River?2:-.25*bank[i]) :
      kind==='fire' ? (t===Terrain.Forest?1.6:0)-w.env.scar[i]/50 :
      kind==='quake' ? height[i]/115 :
      kind==='drought' ? -.02*bank[i] :
      kind==='cold' ? height[i]/250 : 0
    const score=bias+sample(4+3*j)
    if (score>best) {chosen=i;best=score}
  }
  return point(chosen)
}

function likelihoods(w:World):Record<Hazard,number> {
  const wet=w.weather==='비'||w.weather==='눈'
  const summer=Math.floor((w.tick+32)/(15*TICKS_PER_DAY))%4===1
  const dry=Math.max(0,1-w.env.moisture/60)
  return {
    typhoon:w.weather==='비' && w.temperature>=11 ? (summer ? .29 : .095) : 0,
    flood:w.weather==='비' ? .21*w.env.moisture/100 : 0,
    quake:.019,
    drought:!wet && w.temperature>=18 ? .145*dry : 0,
    fire:!wet && w.temperature>=12 ? .085*dry : 0,
    cold:w.temperature<=3 ? (wet ? .19 : .105) : 0,
  }
}

function reason(w:World,k:Hazard) {
  const humidity=w.env.moisture+'%'
  return {
    typhoon:'따뜻한 비구름에 강풍이 겹쳐 저지대로 폭풍이 들어왔습니다.',
    flood:'강우로 토양 수분이 '+humidity+'에 이르러 강물이 낮은 둑을 넘었습니다.',
    quake:'지반의 응력이 풀리면서 진동이 일어나 비탈에서 돌이 굴러내립니다.',
    drought:'기온 '+w.temperature+'°C, 토양 수분 '+humidity+'에서 빗물이 부족해 물줄기가 마릅니다.',
    fire:'토양 수분 '+humidity+'의 마른 식생에 불씨가 붙어 숲으로 번집니다.',
    cold:'기온이 '+w.temperature+'°C로 내려가며 높은 지대부터 서리가 내립니다.',
  }[k]
}

function report(w:World,d:Disaster,text:string,cause:string,outcome:string) {
  const earlier=w.events.findLast(e=>e.incident===d.id)
  createLog(w,'disaster',d,[],hazardLabels[d.kind]+' '+text,cause,outcome)
  const e=w.events.at(-1)!
  e.incident=d.id
  if (earlier) e.previous=earlier.id
}

function start(w:World,kind:Hazard,at:Point,manual=false) {
  const e=w.env, profile=profiles[kind]
  const u=draw(e.rng,w.tick,10000+kinds.indexOf(kind))
  const strength=Math.max(1,clamp((65+35*u)*w.nature.intensity))
  const radius=Math.max(2,Math.round(profile.radius*(.55+strength/200)))
  const duration=Math.ceil(profile.duration*(.55+strength/180)/4)*4
  const cause=manual?'실험 모드에서 이 지점에 재해를 발생시켰습니다.':reason(w,kind)
  const d:Disaster={kind,x:at.x,y:at.y,start:w.tick,id:e.next++,strength,radius,duration,cause,
    ended:null,recovered:null,affected:0,lost:emptyStock(),pantry:0,damaged:0,collapsed:0}
  e.incidents.push(d)
  if(e.incidents.length>maximumHistory){
    const idx=e.incidents.findIndex(old=>old.recovered!==null)
    if(idx>=0) e.incidents.splice(idx,1)
  }
  report(w,d,'발생',cause,'강도 '+strength+'로 반경 최대 '+radius+'칸까지 번질 수 있습니다.')
  return d
}

interface Cell {
  i:number
  reach:number
  severity:number
  blocked:boolean
  forest:boolean
}
// Terrain, incident location, time and intensity fully determine the order of
// arrival. Damage is applied once as the front reaches each tile, even on replay.
const footprints=new WeakMap<Disaster,Cell[]>()
function footprint(w:World,d:Disaster) {
  const cached=footprints.get(d)
  if (cached) return cached
  const {kind:k,radius:r}=d
  const {height,bank}=geography(w)
  const wind=draw(w.env.rng,d.start,391)<.5?-1:1
  const center=tile(d)
  const reachLimit=d.duration*(k==='quake' ? .24 : .52)
  const queue=[center],cells:Cell[]=[]
  const seen=new Uint8Array(SIZE*SIZE)
  seen[center]=1
  for(let j=0;j<queue.length;j++) {
    const i=queue[j], x=i%SIZE,y=Math.floor(i/SIZE)
    const t=w.terrain[i],forest=t===Terrain.Forest
    const dx=x-d.x,dy=y-d.y
    const noise=draw(w.env.rng,d.start,i)
    const along=(dx*wind+dy*.35)/r
    let dist=Math.sqrt(dx*dx+dy*dy)/r
    if (dist>1) continue
    if(i!==center) {
      if (t===Terrain.Sea && k!=='typhoon' && k!=='quake') continue
      if (k==='flood') {
        // Follow the contiguous river network first. Higher banks are reached later.
        if (height[i]>8+d.strength*.32 && bank[i]>bank[center]+2) continue
        dist+=Math.min(Math.abs(dx)+Math.abs(dy),bank[i])*.034+height[i]/240
      } else if (k==='fire') {
        if(t===Terrain.River || t===Terrain.Bridge || t===Terrain.Beach) continue
        if(!forest && noise>(t===Terrain.Mountain ? .16 : .41)) continue
        dist+=.21*(dist-along)+(forest?0:.09)
      } else if (k==='typhoon') dist+=.26*(dist-along)
      if (dist>1) continue
    }
    for (const n of [i-1,i+1,i-SIZE,i+SIZE]) {
      if (n>=0 && n<seen.length && !seen[n] && Math.abs(n%SIZE-x)<=1) {
        seen[n]=1
        queue.push(n)
      }
    }
    const exposure=k==='fire' && forest ? 1.22 : k==='cold' || k==='quake' ? 1+height[i]/300 :
      k==='typhoon' ? 1-height[i]/220 : k==='flood' ? 1-height[i]/200 : 1
    const severity=i===center?d.strength:clamp(d.strength*exposure*(1-.52*dist)*(.88+.22*noise))
    const blocked=k==='flood' ? severity>=46 :
      k==='fire' ? severity>=48 :
      k==='quake' ? severity>=38 && (noise<.15 || t===Terrain.Mountain && noise<.7) :
      k==='typhoon' ? forest && severity>=46 && noise<.42 : false
    const reach=dist*r<1.5?0:Math.floor(reachLimit*dist)
    cells.push({i,reach,severity,blocked,forest})
  }
  cells.sort((a,b)=>a.reach-b.reach || a.i-b.i)
  footprints.set(d,cells)
  return cells
}

function hitSource(w:World,d:Disaster,{i,severity}:Cell) {
  const resource=w.resource[i],qty=w.amount[i]
  if (!qty || resource===Resource.Stone) return
  const k=d.kind
  const factor=resource===Resource.Water ? (k==='fire' ? .25 : 1.5) :
    resource===Resource.Wood ? (k==='fire'?2:k==='typhoon'?1:k==='quake' ? .36 : 0) :
    k==='quake' ? .26 : k==='fire'?2:1
  const loss=Math.min(qty,Math.round(qty*severity*factor/100))
  if (!loss) return
  if (qty===RESOURCE_MAX[resource]) w.depleted.push(i)
  w.amount[i]-=loss
  const item=ITEMS[resource-1]
  d.lost[item]+=loss
  w.env.losses[item]+=loss
}

function hitHouse(w:World,d:Disaster,damage:Map<number,number>) {
  for (const h of w.houses) {
    const severity=damage.get(tile(h))
    if (!severity || h.integrity===0) continue
    const loss=Math.round(severity*profiles[d.kind].structure*(.65+draw(w.env.rng,d.start,tile(h)+100000)*.68))
    if(!loss) continue
    h.integrity=Math.max(0,(h.integrity??100)-loss)
    d.damaged++
    if(!h.integrity) d.collapsed++
    const actors:number[]=[]
    let lost=0
    for(const p of w.residents) {
      if(p.home!==h.id || !p.health) continue
      actors.push(p.id)
      const before=p.account.pantry
      const gone=!h.integrity ? before:Math.min(before,Math.round(before*loss/140))
      p.account.pantry-=gone
      lost+=gone
    }
    d.pantry+=lost
    w.env.pantryLost+=lost
    createLog(w,'disaster',h,actors,h.id+'번 오두막 '+(h.integrity?'파손':'붕괴'),
      hazardLabels[d.kind]+' 피해가 집에 닿았습니다.','내구도 '+h.integrity+', 비축 열매 '+lost+'개 유실.')
    w.events.at(-1)!.incident=d.id
  }
}

function spread(w:World) {
  const e=w.env
  let cleared=false
  for(const d of e.incidents) {
    if(d.recovered!==null) continue
    if(!cleared) {
      e.danger.fill(0)
      e.blocked.fill(0)
      e.pollution.fill(0)
      e.scar.fill(0)
      e.source.fill(0)
      cleared=true
    }
    const age=w.tick-d.start, k=d.kind
    const residual=1-Math.max(0,age-d.duration)*w.nature.recovery/profiles[k].recovery
    if(age>=d.duration && d.ended===null) {
      d.ended=w.tick
      report(w,d,'진정',d.cause,'피해 '+d.affected+'칸, 파손 '+d.damaged+'채, 비축 열매 '+d.pantry+'개 유실. 환경이 회복되기 시작합니다.')
    }
    if(residual<=0) {
      d.recovered=w.tick
      footprints.delete(d)
      report(w,d,'피해지 회복','재해 이후 '+(w.tick-d.ended!)+'틱이 지났습니다.',
        '토양과 수원의 재생 제한이 풀렸습니다. 파손된 집은 별도 수리가 필요합니다.')
      continue
    }
    const active=d.ended===null
    const recession=Math.min(1,(d.duration-age)/(d.duration*.3))
    const contaminates=(k==='typhoon' || k==='flood' || k==='quake') && !probes.get(w)?.noWaterPollution
    const damage=new Map<number,number>()
    const footprintCells=footprint(w,d)
    for(let j=0;j<footprintCells.length;j++) {
      const c=footprintCells[j],{i,severity}=c
      if(c.reach>age) break
      if(j>=d.affected) {
        d.affected++
        hitSource(w,d,c)
        if(profiles[k].structure) damage.set(i,severity)
      }
      if (active) {
        const level=Math.ceil(severity*recession)
        if (level>e.danger[i]) {e.danger[i]=level;e.source[i]=d.id}
        if (c.blocked && level>=25) e.blocked[i]=1
      }
      if (contaminates && w.resource[i]===Resource.Water)
        e.pollution[i]=Math.max(e.pollution[i],Math.ceil(severity*residual))
      if(c.forest && (k==='fire'||k==='typhoon'))
        e.scar[i]=Math.max(e.scar[i],Math.ceil(severity*residual))
      if((k==='cold'||k==='drought') && (w.resource[i]===Resource.Food || w.resource[i]===Resource.Water))
        e.scar[i]=Math.max(e.scar[i],Math.ceil(severity*residual*.75))
    }
    if (damage.size) { hitHouse(w,d,damage); damageStores(w,damage) }
  }
}

export function ignite(w:World,kind:Hazard,at:Point):Disaster {
  if(!Object.hasOwn(profiles,kind) || !Number.isInteger(at.x) || !Number.isInteger(at.y) ||
      at.x<0 || at.x>=SIZE || at.y<0 || at.y>=SIZE) throw RangeError('재해 위치나 종류가 올바르지 않습니다.')
  const d=start(w,kind,at,true)
  spread(w)
  return d
}

export function disasterStep(w:World) {
  if(w.tick%4) return
  const e=w.env
  if((w.tick+32)%TICKS_PER_DAY===0) {
    const rain=w.weather==='비'?32:w.weather==='눈'?13:w.weather==='흐림'?1:0
    e.moisture=clamp(e.moisture+rain-3-Math.max(w.temperature,0)*.25)
  }
  if(w.nature.disasters && w.nature.frequency>0 && w.tick%24===0) {
    const rates=likelihoods(w)
    for(let j=0;j<kinds.length;j++) {
      const kind=kinds[j]
      if(draw(e.rng,w.tick,4000+j)>=rates[kind]*w.nature.frequency/4) continue
      if(e.incidents.some(d=>d.kind===kind && d.ended===null)) continue
      start(w,kind,origin(w,kind,5000+j*512))
    }
  }
  if(e.incidents.length) spread(w)
}

export function growthFactor(w:World,i:number):number {
  const {danger,pollution,scar}=w.env
  if (pollution[i] || (w.resource[i]===Resource.Water && danger[i]>=30)) return 0
  return w.nature.recovery*(100-Math.max(scar[i],danger[i]))/100
}
