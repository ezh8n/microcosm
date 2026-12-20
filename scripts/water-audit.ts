import { strict as assert } from 'node:assert'
import { fork } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { createWorld, step } from '../src/engine/index.ts'
import { point, tile, distance, VISION } from '../src/engine/rules.ts'
import { route } from '../src/engine/spatial.ts'
import { probes, type WaterEvent, type WaterTransfer } from '../src/engine/probes.ts'
import { SIZE, Resource, TICKS_PER_DAY as DAY, type Resident, type World } from '../src/engine/types.ts'
import { sample, YEAR } from './experiment.ts'

type Outcome='noPath'|'cutOff'|'empty'|'polluted'|'blocked'|'full'|'interrupted'|'success'
function source(i:number) {
  return {tile:i,...point(i),ticks:Array<number>(8).fill(0),looks:Array<number>(8).fill(0),chosen:0,
    attempts:0,noPath:0,cutOff:0,empty:0,polluted:0,blocked:0,full:0,interrupted:0,success:0,units:0}
}
type Site=ReturnType<typeof source>

// One exclusive status per source, including compound states.
// bit 0 empty, bit 1 polluted, bit 2 blocked
export function mask(w:World,i:number) {
  return Number(!w.amount[i]) + (w.env.pollution[i]?2:0) + (w.env.blocked[i]?4:0)
}
export function sourceIndex(w:World) {
  const sites=new Map<number,Site>()
  const local:number[][]=[]
  w.resource.forEach((v,i)=>{
    if(v!==Resource.Water) return
    const s=source(i)
    sites.set(i,s)
    for(let y=Math.max(s.y-VISION,0);y<=Math.min(SIZE-1,s.y+VISION);y++)
      for(let x=Math.max(s.x-VISION,0);x<=Math.min(SIZE-1,s.x+VISION);x++)
        (local[y*SIZE+x]??=[]).push(i)
  })
  return {sites,local}
}

function surroundings(w:World,p:Resident,ids:number[]) {
  let usable=0,reachable=-1,exposed=0,closed=0,dry=0
  for(const i of ids) {
    const m=mask(w,i)
    if(!m) {
      usable++
      if(reachable<0 && route(w,p,i)) reachable=i
    }
    if(m===2) exposed++ // stocked, unblocked, polluted
    if(m&4) closed++
    if(m&1) dry++
  }
  const status=reachable>=0?'reachable':usable?'noRoute':!ids.length?'outOfSight':
    exposed?'polluted':closed?'blockedOrDry':'dry'
  return {status,visible:ids.length,usable,reachable,exposed,closed,dry}
}

function frame(w:World,p:Resident,ids:number[]) {
  const i=tile(p)
  return {tick:w.tick,tile:i,thirst:+p.thirst.toFixed(1),health:+p.health.toFixed(1),water:p.inventory.water,
    action:p.action,danger:w.env.danger[i],incident:w.env.source[i]||null,...surroundings(w,p,ids)}
}

type Entry={tick:number;type:string;tile:number;source?:number;from?:number;units?:number}
type Delay={tick:number;gate:'response'|'busy';action:string;reaction:string|null}
function lastAction(w:World,p:Resident) {
  return {reason:p.reason,until:p.until,goal:p.plan?.goal??null,at:p.safety.at,reaction:p.safety.response,
    hunger:+p.hunger.toFixed(1),cold:+p.safety.cold.toFixed(1),injury:+p.safety.injury.toFixed(1)}
}
function record() {
  return {pending:-1,lastDrink:null as Entry|null,lastGather:null as Entry|null,lastAttempt:null as Entry|null,
    delays:[] as Delay[],context:null as ReturnType<typeof lastAction>|null,
    lastReceived:null as Entry|null,events:[] as Entry[],samples:[] as ReturnType<typeof frame>[],
    ending:null as ReturnType<typeof frame>|null}
}
type Trace=ReturnType<typeof record>
const ageGroup=(age:number)=>age<2?0:age<12?1:age<65?2:3

export function waterObserver(w:World) {
  const {sites,local}=sourceIndex(w)
  const list=[...sites.values()]
  const records:Trace[]=[]
  const state=(p:Resident)=>records[p.id]??=record()
  const scans={total:0,found:0,outOfSight:0,stockedPolluted:0,dryOrBlocked:0}
  const transfers:Record<WaterTransfer,number>={birth:0,care:0,trade:0,inherit:0,relief:0,aid:0}
  const pendingDeaths:Resident[]=[]
  const cases:ReturnType<typeof report>[]=[]
  function entry(p:Resident,type:string,i=-1,from?:number,units?:number) {
    const s=state(p)
    const e:Entry={tick:w.tick,type,tile:tile(p),source:i>=0?i:undefined,from,units}
    s.events.push(e)
    return e
  }
  function end(p:Resident,i:number,outcome:Outcome,units=0) {
    const s=state(p)
    assert.equal(s.pending,i,w.seed+' / '+w.tick+' / '+p.id+' / '+outcome)
    const site=sites.get(i)!
    site[outcome]++
    site.units+=units
    s.pending=-1
    const e=entry(p,outcome,i,undefined,units||undefined)
    if(outcome==='success') s.lastGather=e
  }
  function onWater(p:Resident,event:WaterEvent,i:number) {
    const s=state(p)
    if(event==='scan') {
      const ids=local[tile(p)]??[]
      let exposed=false
      for(const j of ids) {
        const m=mask(w,j)
        sites.get(j)!.looks[m]++
        if(m===2) exposed=true
      }
      scans.total++
      if(i>=0) {scans.found++; sites.get(i)!.chosen++}
      else {
        const reason=!ids.length?'outOfSight':exposed?'stockedPolluted':'dryOrBlocked'
        scans[reason]++
        entry(p,reason)
      }
    } else if(event==='drink') s.lastDrink=entry(p,'drink')
    else if(event==='death') {
      s.ending=frame(w,p,local[tile(p)]??[])
      s.context=lastAction(w,p)
      pendingDeaths.push(p)
    } else if(event==='path' || event==='noPath') {
      if(s.pending>=0) end(p,s.pending,'interrupted')
      sites.get(i)!.attempts++
      s.pending=i
      s.lastAttempt=entry(p,'attempt',i)
      if(event==='noPath') end(p,i,'noPath')
    } else end(p,i,event)
  }
  function receive(p:Resident,from:Resident,kind:WaterTransfer) {
    transfers[kind]++
    state(p).lastReceived=entry(p,kind,-1,from.id,1)
  }
  probes.set(w,{onWater,onWaterTransfer:receive,
    onWaterDelay(p,gate) {
      const reaction=w.tick-p.safety.at<=3?p.safety.response:null
      state(p).delays.push({tick:w.tick,gate,action:p.action,reaction})
    },
    onGather(p,i,n){if(w.resource[i]===Resource.Water) end(p,i,'success',n)},
    onAid(a,b,item){if(item==='water') receive(b,a,'aid')},
  })
  function profile(p:Resident) {
    const s=state(p)
    return {id:p.id,name:p.name,age:p.age,history:s.samples.filter(f=>f.tick>=w.tick-DAY && f.tick<w.tick)}
  }
  function report(p:Resident) {
    const s=state(p)
    // One contemporary, age-band matched peer, selected before today's frame.
    // Peers can appear in several risk sets and can die later.
    const q=w.residents.filter(r=>r.health && ageGroup(r.age)===ageGroup(p.age))
      .sort((a,b)=>distance(p,a)-distance(p,b) || a.id-b.id)[0]
    const nearby=(local[tile(p)]??[]).map(i=>({tile:i,amount:w.amount[i],mask:mask(w,i),
      path:w.env.blocked[i]?null:route(w,p,i)?.length??null}))
    return {...profile(p),tick:w.tick,generation:p.life.generation,born:p.life.born,
      context:s.context,delays:s.delays.filter(d=>d.tick>=w.tick-DAY && d.tick<w.tick),
      ending:s.ending,nearby,lastDrink:s.lastDrink,lastGather:s.lastGather,lastAttempt:s.lastAttempt,lastReceived:s.lastReceived,
      events:s.events.filter(e=>e.tick>w.tick-DAY),peer:q?profile(q):null}
  }
  function observe() {
    for(const site of list) site.ticks[mask(w,site.tile)]++
    for(const p of w.residents) {
      if(!p.health && p.life.died!==w.tick) continue
      const s=state(p)
      if(s.pending>=0 && (p.plan?.goal!=='gather' || p.plan.target!==s.pending)) end(p,s.pending,'interrupted')
      if(w.tick%DAY===0) {
        s.events=s.events.filter(e=>e.tick>w.tick-DAY)
        s.delays=s.delays.filter(d=>d.tick>=w.tick-DAY)
      }
    }
    for(const p of pendingDeaths) if(p.life.cause==='thirst') cases.push(report(p))
    pendingDeaths.length=0
    if(w.tick%8===0) for(const p of w.residents) {
      if(!p.health) continue
      const s=state(p)
      if(s.samples.length===DAY/8) s.samples.shift()
      s.samples.push(frame(w,p,local[tile(p)]??[]))
    }
  }
  function finish() {
    const open=records.filter(s=>s.pending>=0)
    for(const s of list) {
      const closed=s.success+s.noPath+s.cutOff+s.empty+s.polluted+s.blocked+s.full+s.interrupted
      assert.equal(s.attempts,closed+open.filter(r=>r.pending===s.tile).length)
    }
    assert.equal(list.reduce((n,s)=>n+s.units,0),w.totals.gathered.water)
    assert.equal(cases.length,w.residents.filter(p=>p.life.cause==='thirst').length)
    return {scans,transfers,sites:list,cases}
  }
  return {observe,finish}
}

type Archive={seed:string;annual:{year:number;alive:number;births:number;deaths:number;map:object;inventory:object}[]
  extinct:{human:number};population:{thirst:number};resources:{totals:World['totals']}}
const archives=()=>JSON.parse(readFileSync('docs/CENTURY.json','utf8')).reports as Archive[]
function run(base:Archive,clean:boolean) {
  const flags={generations:true,politics:false}
  const w=createWorld(base.seed,30,flags)
  const started=performance.now()
  const monitor=clean?null:waterObserver(w)
  if(clean) probes.set(w,{noWaterPollution:true})
  const initial=sample(w), annual=[]
  const disasters=new Map<number,string>()
  let extinct:number|null=null
  for(let day=1;day<=6000;day++) {
    if(monitor) for(let n=0;n<DAY;n++) {step(w);monitor.observe()}
    else step(w,DAY)
    const {map,inventory,alive}=sample(w,initial)
    if(!alive) extinct??=Math.max(...w.residents.map(p=>p.life.died!))
    if(w.env.next-1!==disasters.size) for(const d of w.env.incidents) {
      if(!disasters.has(d.id)) disasters.set(d.id,[d.kind,d.start,d.x,d.y,d.strength].join('/'))
    }
    if(w.tick%YEAR===0) {
      const year=w.tick/YEAR
      const deaths=w.residents.length-alive,births=w.residents.length-w.founders
      const thirst=w.residents.filter(p=>p.life.cause==='thirst').length
      if(!clean) {
        const old=base.annual[year]
        assert.deepEqual({year,alive,births,deaths,map,inventory},
          {year:old.year,alive:old.alive,births:old.births,deaths:old.deaths,map:old.map,inventory:old.inventory})
      }
      annual.push({year,alive,births,deaths,thirst})
      if(year%20===0) console.error(w.seed,clean?'clean':'base',year,alive,thirst)
    }
  }
  if(!clean) {
    assert.equal(extinct,base.extinct.human)
    assert.equal(annual.at(-1)!.thirst,base.population.thirst)
    assert.deepEqual(w.totals,base.resources.totals)
  }
  assert.equal(disasters.size,w.env.next-1)
  return {seed:w.seed,clean,annual,extinct,disasters:[...disasters.values()],ms:Math.round(performance.now()-started),...monitor?.finish()}
}

function launch(seed:string,clean:boolean) {
  return new Promise<ReturnType<typeof run>>((resolve,reject)=>{
    const child=fork(import.meta.filename,[seed,clean?'clean':'base'])
    let report:ReturnType<typeof run>|undefined
    child.once('message',data=>{report=data as ReturnType<typeof run>})
    child.once('error',reject)
    child.once('exit',code=>code===0 && report?resolve(report):reject(Error(seed+' 실행 실패 · '+code)))
  })
}
async function batch(clean:boolean) {
  const work=archives(),results:ReturnType<typeof run>[]=[]
  for(let i=0;i<work.length;i+=2) results.push(...await Promise.all(work.slice(i,i+2).map(r=>launch(r.seed,clean))))
  return results
}
if(import.meta.filename===process.argv[1]) {
  if(process.send) process.send(run(archives().find(row=>row.seed===process.argv[2])!,process.argv[3]==='clean'))
  else {
    const observations=await batch(false)
    const reports=observations.map(({sites,...data})=>data)
    const rows=['seed,tile,x,y,'+['ticks','looks'].flatMap(k=>Array.from({length:8},(_,i)=>k+i)).join(',')+
      ',chosen,attempts,noPath,cutOff,empty,polluted,blocked,full,interrupted,success,units']
    for(const record of observations) for(const site of record.sites!) {
      const {tile,x,y,ticks,looks,chosen,attempts,noPath,cutOff,empty,polluted,blocked,full,interrupted,success,units}=site
      rows.push([record.seed,tile,x,y,...ticks,...looks,chosen,attempts,noPath,cutOff,empty,polluted,blocked,full,interrupted,success,units].join(','))
    }
    const refresh=process.argv[2]==='--refresh-baseline'
    const clean:ReturnType<typeof run>[]=refresh?JSON.parse(readFileSync('docs/WATER_CONTROL.json','utf8')):await batch(true)
    clean.forEach((c,i)=>assert.deepEqual(c.disasters,reports[i].disasters))
    if(refresh) {
      const strip=(k:string,v:unknown)=>['context','delays','ms'].includes(k)?undefined:v
      assert.equal(JSON.stringify(reports,strip),JSON.stringify(JSON.parse(readFileSync('docs/WATER_DEATHS.json','utf8')),strip))
      assert.equal(rows.join('\n'),readFileSync('docs/WATER_SOURCES.csv','utf8').trim())
    } else {
      writeFileSync('docs/WATER_SOURCES.csv',rows.join('\n')+'\n')
      writeFileSync('docs/WATER_CONTROL.json',JSON.stringify(clean)+'\n')
    }
    writeFileSync('docs/WATER_DEATHS.json',JSON.stringify(reports)+'\n')
  }
}
