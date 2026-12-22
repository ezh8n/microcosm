import { probes } from '../src/engine/probes.ts'
import { TICKS_PER_DAY as DAY,TICKS_PER_YEAR as YEAR,Resource,type World,type Resident } from '../src/engine/types.ts'
import { tile,distance } from '../src/engine/rules.ts'
import { sourceIndex,mask } from './water-audit.ts'
import { route } from '../src/engine/spatial.ts'
import { hazardLabels } from '../src/engine/ecology.ts'
import { closeKin } from '../src/engine/life.ts'

function barriers(){
  return {checks:0,newPair:0,spacing:0,limit:0,health:0,home:0,distance:0,trust:0,food:0,water:0,eligible:0}
}
function checkPair(w:World,a:Resident,b:Resident,out:ReturnType<typeof barriers>){
  out.checks++
  const last=(p:Resident)=>w.residents[(p.life.children.at(-1)??0)-1]?.life.born
  const recent=(p:Resident)=>w.tick-(last(p)??-Infinity)<6*YEAR
  const weak=(p:Resident)=>p.health<80||p.hunger>=55||p.thirst>=55||p.fatigue>=75
  const trust=(p:Resident,q:Resident)=>(p.mind.bonds.find(x=>x.other===q.id)?.trust??0)>=0
  // Independent failed prerequisites. Do not treat these as exclusive reasons.
  const reasons={
    newPair:w.tick-a.life.pairedAt!<8*DAY,spacing:recent(a)||recent(b),
    limit:a.life.children.length>=4||b.life.children.length>=4,
    health:weak(a)||weak(b),home:!a.home||!b.home,distance:distance(a,b)>2,
    trust:!trust(a,b)||!trust(b,a),food:a.inventory.food+b.inventory.food<3,
    water:a.inventory.water+b.inventory.water<3,
  }
  let eligible=true
  for(const k of Object.keys(reasons) as (keyof typeof reasons)[])if(reasons[k]){out[k]++;eligible=false}
  if(eligible)out.eligible++
}
type Frame=ReturnType<typeof frame>
function frame(w:World,p:Resident,ids:number[]){
  let blocked=false,polluted=false,reachable=false,clean=false,dry=false
  for(const i of ids){
    const m=mask(w,i)
    if(m&4)blocked=true
    if(m&1)dry=true
    if(m===2)polluted=true
    if(!m){
      clean=true
      if(!reachable && route(w,p,i))reachable=true
    }
  }
  return {blocked,polluted,reachable,dry,out:ids.length===0,clean}
}

function log(){
  return {frames:[] as Frame[],delay:[] as number[],busy:[] as number[],failed:[] as number[],
    drink:null as number|null,danger:[] as number[],incident:0,warn:[] as number[],flee:[] as number[]}
}
export function audit(w:World,end:number,flags:NonNullable<ReturnType<typeof probes.get>>={}){
  const local=sourceIndex(w).local
  const records:ReturnType<typeof log>[]=[]
  const state=(p:Resident)=>records[p.id]??=log()
  const water={paths:0,noPath:0,blocked:0,polluted:0,empty:0,cutOff:0,scans:0,missed:0,noView:0,dirty:0,gathers:0}
  const names=new Map<number,string>()
  const starts=new Map<string,number>(),responses=new Set<string>()
  let warnings=0,fled=0,wait=0,lastPair:number|null=null,lastPotential:number|null=null
  let after=barriers(),length=w.residents.length
  const overall=barriers()
  function reset(){
    if(length!==w.residents.length){length=w.residents.length;after=barriers()}
  }
  const fresh=(t:number)=>t>w.tick-DAY
  const count=(ts:number[])=>ts.filter(fresh).length
  function ending(p:Resident){
    const s=state(p),f=s.frames
    return {id:p.id,name:p.name,age:p.age,generation:p.life.generation,tick:w.tick,x:p.x,y:p.y,
      cause:'',action:String(p.action),water:p.inventory.water,samples:f.length,thirst:Math.round(p.thirst),
      reachable:f.filter(x=>x.reachable).length,blocked:f.filter(x=>x.blocked).length,out:f.filter(x=>x.out).length,
      polluted:f.filter(x=>x.polluted).length,dry:f.filter(x=>x.dry).length,
      dirtyOnly:f.filter(x=>!x.clean&&x.polluted).length,unroutable:f.filter(x=>x.clean&&!x.reachable).length,
      delayed:count(s.delay),busy:count(s.busy),noPath:count(s.failed),drink:s.drink,
      danger:count(s.danger),incident:count(s.danger)?names.get(s.incident)??'':'',incidentId:count(s.danger)?s.incident:null,
      warnings:count(s.warn),fled:count(s.flee),reaction:w.tick-p.safety.at<=DAY?p.safety.response:null}
  }
  const deaths:ReturnType<typeof ending>[]=[]
  function push(a:number[]){a.push(w.tick);if(a.length>DAY*2)a.splice(0,DAY)}
  probes.set(w,{...flags,
    onWater(p,e,i){
      if(e==='scan'){
        water.scans++
        if(i<0){
          water.missed++
          const ids=local[tile(p)]??[]
          if(!ids.length)water.noView++
          else if(ids.some(j=>mask(w,j)===2))water.dirty++
        }
      }
      if(e==='path'||e==='noPath')water.paths++
      if(e==='noPath')push(state(p).failed)
      if(e==='noPath'||e==='cutOff'||e==='polluted'||e==='blocked'||e==='empty')water[e]++
      if(e==='drink')state(p).drink=w.tick
      if(e==='death'){
        if(!names.has(state(p).incident))updateNames()
        deaths.push(ending(p))
      }
    },
    onWaterDelay(p,gate){push(gate==='busy'?state(p).busy:state(p).delay)},
    onGather(_,i){if(w.resource[i]===Resource.Water)water.gathers++},
    onExposure(p,id){
      const s=state(p)
      push(s.danger)
      s.incident=id
    },
    onRiskSignal(p,event,id){
      const key=p.id+'/'+id
      push(event==='warn'?state(p).warn:state(p).flee)
      if(responses.has(key))return
      const start=starts.get(key)
      if(event==='warn'){
        if(start===undefined&&w.tick+DAY<=end){starts.set(key,w.tick);warnings++}
      }else{
        responses.add(key)
        if(start!==undefined&&w.tick-start<=DAY){fled++;wait+=w.tick-start}
      }
    },
    onHousehold(a,b){
      reset()
      if(a.age>48||b.age>48||a.age<18||b.age<18)return
      lastPair=w.tick
      checkPair(w,a,b,overall)
      checkPair(w,a,b,after)
    }
  })
  function updateNames(){
    for(const d of w.env.incidents)if(!names.has(d.id))names.set(d.id,hazardLabels[d.kind])
  }
  function snapshot(){
    // End-of-tick samples are strictly earlier than a death processed by survive().
    for(const p of w.residents)if(p.health){
      const s=state(p)
      if(s.frames.length===DAY/8)s.frames.shift()
      s.frames.push(frame(w,p,local[tile(p)]??[]))
    }
    if(w.tick%DAY)return
    reset()
    updateNames()
    // Upper bound only: ignore availability, trust, distance and resources.
    const pool=w.residents.filter(p=>p.health&&p.age>=18&&p.age<=48&&p.life.children.length<4)
    if(pool.some((a,i)=>pool.some((b,j)=>j>i&&Math.abs(a.age-b.age)<=18&&!closeKin(w,a,b))))lastPotential=w.tick
  }
  function finish(){
    reset()
    for(const d of deaths)d.cause=w.residents[d.id-1].life.cause!
    return {deaths,water,warnings,fled,wait,overall,after,lastPair,lastPotential}
  }
  return {snapshot,deaths,finish}
}
