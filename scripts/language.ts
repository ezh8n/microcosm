import { strict as check } from 'node:assert'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync,readFileSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createWorld,step } from '../src/engine/index.ts'
import { TICKS_PER_DAY as DAY, type World } from '../src/engine/types.ts'
import { concepts,contexts,type Context } from '../src/engine/culture.ts'
import { probes } from '../src/engine/probes.ts'
import { decode } from '../src/storage.ts'
import { sample,YEAR } from './experiment.ts'
import type { Trial } from './governance.ts'

export const islands=['해솔섬','바람골','여울']
export const policies={old:{language:false},full:{},fixed:{variation:false},untaught:{teaching:false},untrained:{imitation:false}}
export type Policy=keyof typeof policies
export const design=(Object.keys(policies) as Policy[]).flatMap(policy=>
  islands.flatMap(seed=>[30,1000].map(n=>({policy,seed,n}))))

const pair=()=>({same:0,total:0})
function comparePairs(forms:string[]){
  const counts=new Map<string,number>()
  const result=pair()
  for(const f of forms){
    const earlier=counts.get(f)??0
    result.same+=earlier
    counts.set(f,earlier+1)
  }
  result.total=forms.length*(forms.length-1)/2
  return result
}
function census(w:World){
  const c=w.culture,people=w.residents.filter(p=>p.health)
  const active=new Set<number>(),inside=pair(),outside=pair(),parent=pair()
  let senses=0,descendants=0,learned=0,customs=0,students=0,passed=0
  const get=(id:number)=>c.speakers[id-1]
  for(const p of people){
    const s=get(p.id)
    senses+=s.lexicon.length
    if(p.life.generation>1)descendants++
    for(const v of s.lexicon){
      active.add(v.word)
      if(p.life.generation>1)for(const id of p.life.parents){
        const old=get(id).lexicon.find(a=>a.concept===v.concept)
        if(!old)continue
        parent.total++
        if(c.words[old.word-1].form===c.words[v.word-1].form)parent.same++
      }
    }
    for(const t of s.practices)if(t.learned!==null){
      learned++
      if(t.from)passed++
      if(t.level===100)customs++
    }
    if(s.practices.some(t=>t.learned!==null))students++
  }
  // Sum choose(n,2) by group, and subtract from all to get cross-group
  // matches. Only pairs who both have a form for a concept are compared.
  for(const concept of concepts){
    const groups=new Map<number,string[]>()
    const forms:string[]=[]
    for(const p of people){
      if(!p.group)continue
      const s=get(p.id).lexicon.find(a=>a.concept===concept)
      if(!s)continue
      const f=c.words[s.word-1].form
      const list=groups.get(p.group)??[]
      list.push(f)
      groups.set(p.group,list)
      forms.push(f)
    }
    const all=comparePairs(forms)
    outside.total+=all.total;outside.same+=all.same
    for(const list of groups.values()){
      const local=comparePairs(list)
      inside.total+=local.total;inside.same+=local.same
      outside.total-=local.total;outside.same-=local.same
    }
  }
  return {year:w.tick/YEAR,alive:people.length,descendants,founders:people.length-descendants,words:c.words.length,
    active:active.size,senses,inside,outside,parent,students,learned,passed,customs,heard:c.heard,understood:c.understood}
}

export function run({policy,seed,n}:typeof design[number],years=n===30?10:1){
  const begin=performance.now()
  const w=createWorld(seed,n,policies[policy])
  const initial=sample(w)
  const init=createHash('sha256').update(JSON.stringify([w.terrain,w.resource,w.amount,w.residents,w.fauna,w.houses,w.rng,w.social.climate,w.env.rng])).digest('hex')
  const digest=createHash('sha256')
  const history=[census(w)]
  const exchanges=Object.fromEntries(contexts.map(k=>[k,pair()])) as Record<Context,ReturnType<typeof pair>>
  const warnings=new Map<string,number>(),responded=new Set<string>()
  let warned=0,fled=0,wait=0,isolated=0,observed=0,longest=0,disasters=0,rss=0
  const inContact=new Map<number,number>()
  const contact=pair(),stranger=pair()
  probes.set(w,{
    onLanguage(p,q,k,ok){
      exchanges[k].total++
      if(ok)exchanges[k].same++
      if(!p.group||!q.group)return
      if(p.group===q.group){
        contact.total++
        if(ok)contact.same++
      }else{
        stranger.total++
        if(ok)stranger.same++
        inContact.set(p.group,w.tick);inContact.set(q.group,w.tick)
      }
    },
    onRiskSignal(p,k,incident){
      const key=p.id+'/'+incident
      if(responded.has(key))return
      const start=warnings.get(key)
      if(k==='warn'){
        if(start===undefined&&w.tick+DAY<=years*YEAR){warnings.set(key,w.tick);warned++}
      }else{
        responded.add(key)
        if(start!==undefined&&w.tick-start<=DAY){fled++;wait+=w.tick-start}
      }
    }
  })
  while(w.tick<years*YEAR){
    step(w,DAY)
    sample(w,initial)
    const c=w.culture
    check.equal(c.sent,c.heard+c.expired+c.pending.length)
    check.equal(c.speakers.length,w.residents.length)
    for(const g of w.civic.groups)if(g.ended===null){
      const time=w.tick-(inContact.get(g.id)??g.born)
      observed++
      if(time>=DAY*3)isolated++
      longest=Math.max(longest,time)
    }
    digest.update(JSON.stringify([w.weather,w.temperature]))
    for(const d of w.env.incidents)if(d.id>disasters){
      digest.update(JSON.stringify([d.id,d.start,d.kind,d.x,d.y,d.strength,d.duration]))
      disasters=d.id
    }
    if(w.tick%YEAR===0){
      history.push(census(w))
      decode({version:9,world:w,selected:1,favorites:[],savedAt:0})
    }
    if(w.tick%(DAY*15)===0)rss=Math.max(rss,process.memoryUsage.rss())
  }
  const c=w.culture
  const ms=Math.round(performance.now()-begin)
  return {policy,seed,n,years,init,climate:digest.digest('hex'),disasters,options:c.options,exchanges,history,
    counts:c.counts,heard:c.heard,understood:c.understood,sent:c.sent,expired:c.expired,pending:c.pending.length,
    contact,stranger,warned,fled,wait,isolated,observed,longest,full:c.full,ms,tps:Math.round(w.tick*1000/ms),rss:Math.round(rss/1048576)}
}
export type LanguageTrial=ReturnType<typeof run>
export function verify(rows:LanguageTrial[]){
  const m5:Trial[]=JSON.parse(readFileSync('docs/M5_RESULTS.json','utf8')).rows
  check.equal(rows.length,design.length)
  rows.forEach((r,i)=>{
    const {policy,n,seed}=design[i]
    check.deepEqual({policy,n,seed},{policy:r.policy,n:r.n,seed:r.seed})
    const previous=m5.find(a=>a.v==='111'&&a.n===n&&a.seed===seed)!
    check.equal(previous.initialHash,r.init)
    if(policy==='old')for(const a of r.history){
      check.equal(a.alive,previous.annual[a.year].alive)
      check.equal(a.founders,previous.annual[a.year].founders)
    }
    check.equal(r.climate,rows.find(b=>b.n===n&&b.seed===seed)!.climate)
    check.equal(r.history.length,r.years+1)
    check.equal(r.heard,Object.values(r.exchanges).reduce((s,a)=>s+a.total,0))
    check.equal(r.understood,Object.values(r.exchanges).reduce((s,a)=>s+a.same,0))
    check(r.fled<=r.warned&&r.wait<=r.fled*DAY&&r.isolated<=r.observed)
    check(!r.full)
  })
}

async function main(){
  const [dir='.language-runs',jobs='3',index]=process.argv.slice(2)
  mkdirSync(dir,{recursive:true})
  const path=(i:number)=>join(dir,'trial-'+i+'.json')
  if(index!==undefined){
    const r=run(design[Number(index)])
    writeFileSync(path(Number(index)),JSON.stringify(r))
    console.log(index,r.seed,r.n,r.policy,r.history.at(-1)!.alive,r.tps)
    return
  }
  const queue=design.map((_,i)=>i)
  const worker=async()=>{
    while(queue.length){
      const i=queue.shift()!
      await new Promise<void>((resolve,reject)=>{
        const child=spawn(process.execPath,[process.argv[1],dir,'0',String(i)],{windowsHide:true,stdio:'inherit'})
        child.on('error',reject)
        child.on('exit',code=>code===0?resolve():reject(Error('실험 중단 '+i)))
      })
    }
  }
  check(Number.isInteger(Number(jobs))&&Number(jobs)>=0&&Number(jobs)<=10)
  await Promise.all(Array.from({length:Number(jobs)},worker))
  const rows=design.map((_,i)=>JSON.parse(readFileSync(path(i),'utf8')) as LanguageTrial)
  verify(rows)
  writeFileSync('docs/M6_RESULTS.json',JSON.stringify({node:process.version,rows})+'\n')
}
if(import.meta.filename===process.argv[1])await main()
