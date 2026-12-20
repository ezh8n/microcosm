import { strict as assert } from 'node:assert'
import { step } from '../src/engine/index.ts'
import { point, RESOURCE_MAX, VISION } from '../src/engine/rules.ts'
import { Resource, SIZE, type World } from '../src/engine/types.ts'
import { probes } from '../src/engine/probes.ts'
import { checkBaseline, day, island, living, population, winter, winterTest, year } from './pressure-policies.ts'

function counter() {
  return {waterSeekerTicks:0,crowdedTicks:0,emptyTicks:0,peak:0,foodStock:0,foodCap:0,
    waterConflicts:0,users:0,gathered:0}
}
function siteCounters() {
  return { whole: counter(), early:counter(), late:counter(), winter:counter() }
}
function stats() {
  return { ...counter(),personTicks:0,foodConflicts:0,otherConflicts:0,
    hungerDeaths:0,thirstDeaths:0,activeSources:0,foodSeekerTicks:0,emptyFoodTicks:0 }
}
function records() {
  return { whole:stats(),early:stats(),late:stats(),winter:stats() }
}

type Period = keyof ReturnType<typeof records>
const periods = Object.keys(records()) as Period[]
const windows: Period[][] = [['whole','early'],['whole','late'],['whole','late','winter']]
const limits = (tick:number) => windows[tick <= 30*day ? 0 : tick < winter || tick >= year-32 ? 1 : 2]
const counters = Object.keys(counter()) as (keyof ReturnType<typeof counter>)[]

function sites(w:World) {
  const byTile = new Map<number, {
    x:number; y:number; food:number[]; targetCount:number
    stats:ReturnType<typeof siteCounters>
    collectors:Record<Period,Set<number>>
  }>()
  w.resource.forEach((kind,id)=>{
    if (kind!==Resource.Water) return
    const {x,y} = point(id)
    const food:number[]=[]
    for (let j=Math.max(0,y-VISION); j<=Math.min(SIZE-1,y+VISION); j++)
      for (let i=Math.max(0,x-VISION); i<=Math.min(SIZE-1,x+VISION); i++)
        if (w.resource[j*SIZE+i]===Resource.Food) food.push(j*SIZE+i)
    byTile.set(id,{ x,y,food,targetCount:0,stats:siteCounters(),
      collectors:{whole:new Set(),early:new Set(),late:new Set(),winter:new Set()} })
  })
  return byTile
}

// Observe the end of each tick: a resident with a water-gathering plan contributes
// to just one target. A queued gather action is distinct from a successful visit.
export function pressure(seed:string,enabled:boolean) {
  const w=island(seed,enabled)
  const byTile=sites(w)
  const totals=records()
  const dead=new Uint8Array(population+1)
  let frames:Period[]=windows[0]
  let at30=0,preWinter=0
  let boost:ReturnType<typeof winterTest> | undefined
  probes.set(w,{
    onGather(p,id,units) {
      const s=byTile.get(id)
      if (!s) return
      for (const k of frames) {
        s.collectors[k].add(p.id)
        s.stats[k].gathered+=units
      }
    },
    onCompete(_,id,house) {
      for (const k of frames) {
        if (!house && w.resource[id]===Resource.Water) byTile.get(id)!.stats[k].waterConflicts++
        else if (!house && w.resource[id]===Resource.Food) totals[k].foodConflicts++
        else totals[k].otherConflicts++
      }
    },
  })
  const queue:number[]=[]
  while (w.tick<year) {
    frames=limits(w.tick+1)
    step(w)
    if (w.tick===day*30) at30=living(w)
    if (w.tick===winter-1) {
      preWinter=living(w)
      boost=winterTest(w)
    }
    let alive=0, food=0, empty=0
    for (const p of w.residents) {
      if (!p.health) {
        if (!dead[p.id]) {
          dead[p.id]=1
          for (const k of frames) {
            if (p.thirst>=100) totals[k].thirstDeaths++
            else totals[k].hungerDeaths++
          }
        }
        continue
      }
      alive++
      if (p.plan?.goal!=='gather') continue
      const id=p.plan.target
      if (w.resource[id]===Resource.Food) {
        food++
        if (!w.amount[id]) empty++
      } else if (w.resource[id]===Resource.Water) {
        const s=byTile.get(id)!
        if (s.targetCount===0) queue.push(id)
        s.targetCount++
      }
    }
    for (const k of frames) {
      totals[k].personTicks+=alive
      totals[k].foodSeekerTicks+=food
      totals[k].emptyFoodTicks+=empty
    }
    for (const id of queue) {
      const s=byTile.get(id)!
      const n=s.targetCount
      let stock=0
      for (const j of s.food) stock+=w.amount[j]
      for (const k of frames) {
        const row=s.stats[k]
        row.waterSeekerTicks+=n
        if (n>=2) row.crowdedTicks+=n
        if (!w.amount[id]) row.emptyTicks+=n
        row.peak=Math.max(row.peak,n)
        row.foodStock+=n*stock
        row.foodCap+=n*s.food.length*RESOURCE_MAX[Resource.Food]
      }
      s.targetCount=0
    }
    queue.length=0
  }
  const sources=Array.from(byTile.values(),s=>{
    for (const k of periods) {
      const item=s.stats[k]
      item.users=s.collectors[k].size
      if (item.users) totals[k].activeSources++
      for (const field of counters) {
        if (field==='peak') totals[k].peak=Math.max(totals[k].peak,item.peak)
        else totals[k][field]+=item[field]
      }
    }
    return { x:s.x,y:s.y,...s.stats }
  })
  assert.ok(boost)
  checkBaseline(w,enabled)
  const all=totals.whole
  assert.equal(all.thirstDeaths+all.hungerDeaths+living(w),population)
  assert.equal(all.gathered,w.totals.gathered.water)
  assert.equal(all.waterConflicts+all.foodConflicts+all.otherConflicts,w.social.counters.contested)
  return { arm:{at30,preWinter,at60:living(w),boost,...totals}, sources }
}

export type Observations = ReturnType<typeof pressure>

export function csv(rows:{ seed:string; none:Observations; both:Observations }[]) {
  const lines=[['seed','mode','period','x','y',...counters].join(',')]
  for (const row of rows) for (const mode of ['none','both'] as const) {
    for (const s of row[mode].sources) for (const k of periods)
      lines.push([row.seed,mode,k,s.x,s.y,...counters.map(c=>s[k][c])].join(','))
  }
  return lines.join('\n')+'\n'
}
