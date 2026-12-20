import { SIZE, Terrain, Resource, TICKS_PER_YEAR, type Point, type World } from './types.ts'
import { random, seedOf } from './random.ts'
import { distance, point, tile, walkable, RESOURCE_MAX } from './rules.ts'
import { winter } from './economy.ts'
import { createLog } from './history.ts'
import { animalBond, animalIndex, clamp, fleeAnimal, maxAnimals, maxLineage, moveAnimal, nearbyAnimals, rememberAnimal } from './animal-tools.ts'
import { bearEncounter } from './encounters.ts'
import { dogDens, dogExplore, avoidBear } from './dogs.ts'
import { dogInteraction, dogDied } from './companions.ts'
import type { Animal, Species, Traits } from './fauna.ts'
import { route, type SpatialIndex } from './spatial.ts'

interface Profile {
  name:string; habitat:number[]; maturity:number; years:number; speed:number; sense:number; range:number
  hunger:number; thirst:number; diet:Animal['diet']; hibernates:boolean; spacing:number; litterLimit:number
  traits:Traits
}
export const profiles:Record<Species,Profile>={
  bear:{name:'곰',habitat:[Terrain.Forest,Terrain.Mountain],maturity:3,years:19,speed:1,sense:11,range:32,
    hunger:3.9,thirst:1.65,diet:['food','water'],hibernates:true,spacing:2,litterLimit:7,
    traits:{friendly:15,aggression:42,caution:64,curiosity:45}},
  dog:{name:'개',habitat:[Terrain.Plain,Terrain.Forest],maturity:2,years:12,speed:1,sense:11,range:18,
    hunger:2.7,thirst:2.15,diet:['food','water'],hibernates:false,spacing:1,litterLimit:10,
    traits:{friendly:43,aggression:34,caution:55,curiosity:58}},
}

function note(w:World,a:Animal,verb:string,reason:string,result:string,relative:number|null=null) {
  const prev=w.events.findLast(e=>e.animal===a.id)
  const event=createLog(w,'animal',a,[],a.name+' · '+verb,reason,result)
  const e=w.events.at(-1)!
  e.animal=a.id
  if(prev) e.previous=prev.id
  rememberAnimal(w,a,result,null,relative,event)
  return event
}

// Founders and offspring use private streams. Generating another species never
// advances the weather, disaster, human or existing animal generators.
function generate(w:World,species:Species,at:Point,parents?:[Animal,Animal]) {
  const pop=w.fauna.animals
  const index=animalIndex(w)
  if(index.living.size>=maxAnimals || pop.length>=maxLineage) return null
  if(!Number.isInteger(at.x)||!Number.isInteger(at.y)||at.x<0||at.x>=SIZE||at.y<0||at.y>=SIZE||
      !walkable(w.terrain[tile(at)]) || w.env.blocked[tile(at)]) return null
  const id=pop.length+1,profile=profiles[species]
  const stream={rng:seedOf(w.seed+'|'+species+'|'+id+'|'+w.tick)}
  const between=(spread:number)=>Math.floor(random(stream)*(2*spread+1))-spread
  // Learned trust is absent at birth. Disable selection by drawing the same
  // trait distribution for every new dog, irrespective of its parents.
  const gene=(trait:keyof Traits)=>parents && (species!=='dog' || w.nature.domestication)?
    clamp(Math.round((parents[0].traits[trait]+parents[1].traits[trait])/2)+between(9)):
    clamp(profile.traits[trait]+between(31))
  const age=parents?0:profile.maturity+3+between(3)
  const a:Animal={
    id,species,name:profile.name+' '+id,sex:random(stream)<.5?'female':'male',
    x:at.x,y:at.y,born:w.tick-age*TICKS_PER_YEAR,age,lifespan:profile.years+between(4),died:null,cause:'',
    health:100,hunger:24+between(20),thirst:14+between(12),fatigue:15+between(15),
    speed:profile.speed+Number(random(stream)<.38),sense:profile.sense+between(1),
    traits:{friendly:gene('friendly'),aggression:gene('aggression'),caution:gene('caution'),curiosity:gene('curiosity')},
    diet:[...profile.diet],den:{x:at.x,y:at.y},range:profile.range+between(6),memories:[],humans:[],kin:[],
    generation:parents ? 1+Math.max(parents[0].generation,parents[1].generation):1,
    parents:parents?.map(p=>p.id)??[],children:[],lastBirth:null,
    action:'경계',reason:parents?'가까운 부모의 움직임을 살핍니다.':'주변의 먹이와 숨을 곳을 살핍니다.',
    rng:stream.rng,until:w.tick+1,owner:null,
  }
  if(species==='dog' && parents && parents[0].owner!==null) a.birthHome=parents[0].owner
  pop.push(a)
  index.insert(a)
  return a
}

export function addAnimal(w:World,species:Species,at:Point) {
  const a=generate(w,species,at)
  if(a) note(w,a,'등장','실험 모드에서 이 위치에 추가했습니다.','새 활동 영역을 살피기 시작했습니다.')
  return a
}

export function populateAnimals(w:World) {
  if(!w.nature.wildlife) return
  const stream={rng:seedOf(w.seed+'|wild dens')}
  for(let j=0;j<w.nature.bears;j++) {
    const side=j%2?1:-1
    let best=-Infinity,den:Point|null=null
    for(let k=0;k<80;k++) {
      const at={x:SIZE/2+side*(5+Math.floor(random(stream)*26)),y:SIZE/2+Math.floor(random(stream)*56)-28}
      const terrain=w.terrain[tile(at)]
      if(!profiles.bear.habitat.includes(terrain)) continue
      // Unoccupied forested slopes beside the river basin take priority.
      if(w.houses.some(h=>distance(h,at)<4)||w.fauna.animals.some(a=>distance(a,at)<3)) continue
      const score=random(stream)+(terrain===Terrain.Forest ? .24 : 0)-Math.abs(at.x-SIZE/2-14*side)*.03
      if(score>best) {best=score;den=at}
    }
    // Large initial groups can fill the basin. Expand the search over real
    // habitat rather than silently dropping the requested animals.
    if(!den) {
      const start=Math.floor(random(stream)*w.terrain.length)
      for(let k=0;k<w.terrain.length;k++) {
        const i=(start+k)%w.terrain.length
        if(!profiles.bear.habitat.includes(w.terrain[i])) continue
        const at=point(i)
        if(w.houses.some(h=>distance(h,at)<4)||w.fauna.animals.some(a=>distance(a,at)<3)) continue
        den=at
        break
      }
    }
    if(den) generate(w,'bear',den)
  }
  for(const at of dogDens(w)) generate(w,'dog',at)
}

export function killAnimal(w:World,a:Animal,reason:string) {
  if(a.died!==null) return
  a.health=0
  a.died=w.tick
  a.cause=a.reason=reason
  a.action='사망'
  w.fauna.counts.deaths++
  animalIndex(w).remove(a)
  note(w,a,'죽음',reason,a.name+'의 삶이 끝났습니다.')
  if(a.species==='dog') dogDied(w,a)
}

function related(a:Animal,b:Animal) {
  return a.parents.includes(b.id) || b.parents.includes(a.id) || a.parents.some(id=>b.parents.includes(id))
}
function breed(w:World,a:Animal,index:SpatialIndex) {
  const pr=profiles[a.species]
  if(a.sex!=='female' || a.age<pr.maturity || (a.lastBirth!==null && w.tick-a.lastBirth<pr.spacing*TICKS_PER_YEAR)
    || a.hunger>44 || a.thirst>44 || a.health<72 || a.fatigue>65) return false
  const day=Math.floor((w.tick+32)/96)%60
  if(day>=30 || random(a)>=.075) return false
  const others=nearbyAnimals(w,a,a.sense)
  if(others.filter(b=>b.species===a.species).length>=pr.litterLimit) return false
  const mate=others.filter(b=>b.species===a.species && b.sex==='male' && b.age>=pr.maturity && b.health>=70 &&
    b.hunger<65 && b.thirst<65 && !related(a,b)).sort((l,r)=>distance(a,l)-distance(a,r))[0]
  if(!mate) return false
  const food=index.nearest(w,a,Resource.Food,a.sense,false)
  if(food<0 || w.amount[food]<2) return false
  if(distance(a,mate)>2) {
    a.action='이동'
    a.reason='먹이가 넉넉해 가까운 짝에게 다가갑니다.'
    moveAnimal(w,a,mate)
    return true
  }
  const child=generate(w,a.species,a,[a,mate])
  if(!child) return false
  a.lastBirth=w.tick
  a.hunger+=26
  a.fatigue+=30
  for (const parent of [a,mate]) {
    parent.children.push(child.id)
    animalBond(w,parent,child.id,55,true)
    animalBond(w,child,parent.id,60,true)
    animalBond(w,parent,parent===a?mate.id:a.id,15,true)
  }
  w.fauna.counts.births++
  a.action='번식'
  a.reason='건강하고 주변 먹이가 충분해 '+mate.name+'와 새끼를 낳았습니다.'
  const event=note(w,child,'탄생',a.reason,a.name+'와 '+mate.name+'의 새끼로 태어났습니다.',a.id)
  for(const parent of [a,mate]) rememberAnimal(w,parent,child.name+'이 태어났습니다.',null,child.id,event)
  return true
}

function forage(w:World,a:Animal,index:SpatialIndex,water:boolean) {
  const item=water?'water':'food'
  const resource=water?Resource.Water:Resource.Food
  if(!a.diet.includes(item) || (water?a.thirst<42:a.hunger<45)) return false
  const i=tile(a)
  if(w.resource[i]===resource && w.amount[i] && !w.env.blocked[i] && !(water&&w.env.pollution[i])) {
    if(w.amount[i]===RESOURCE_MAX[resource]) w.depleted.push(i)
    w.amount[i]--
    w.fauna.eaten[item]++
    if(a.species==='dog' && a.owner!==null) w.fauna.counts[water?'petWater':'petFood']++
    if(water) {
      a.thirst=clamp(a.thirst-55)
      if(!a.spring) rememberAnimal(w,a,'마실 수 있는 수원의 위치를 익혔습니다.')
      a.spring=i
    } else a.hunger=clamp(a.hunger-50)
    a.action=water?'물 마시기':'먹기'
    a.reason=water?'강가에서 물을 마셨습니다.':'근처에서 찾은 열매를 먹었습니다.'
    return true
  }
  let target=index.nearest(w,a,resource,a.sense,false)
  if(water && target<0 && a.spring!==undefined) {
    if(distance(a,point(a.spring))>a.sense) target=a.spring
    else a.spring=undefined
  }
  if(target<0) return false
  if(distance(a,point(target))<=a.sense) {
    const path=route(w,a,target)
    if(!path?.length) return false
    target=path[Math.max(0,path.length-a.speed)]
  }
  a.action=water?'물 찾기':'먹이 탐색'
  a.reason=water?'갈증이 나서 알고 있는 수원으로 갑니다.':'허기를 달래기 위해 근처 열매를 찾아갑니다.'
  moveAnimal(w,a,point(target))
  return true
}

function explore(w:World,a:Animal) {
  const profile=profiles[a.species]
  const home=distance(a,a.den)
  if(home>a.range && a.thirst<60 && a.hunger<60) {
    a.action='이동'
    a.reason='활동 영역에서 멀어져 보금자리로 돌아갑니다.'
    moveAnimal(w,a,a.den)
    return
  }
  const thirsty=a.thirst>=42
  let best=-Infinity,target:Point=a
  for(let j=0;j<7;j++) {
    const dx=Math.round((2*random(a)-1)*a.sense),dy=Math.round((2*random(a)-1)*a.sense)
    const x=a.x+dx,y=a.y+dy
    if(x<0||x>=SIZE||y<0||y>=SIZE) continue
    const p={x,y},i=tile(p)
    if(!walkable(w.terrain[i])||w.env.blocked[i]) continue
    const habitat=profile.habitat.includes(w.terrain[i])?1:0
    const score=habitat+random(a)*(1+a.traits.curiosity/45)-w.env.danger[i]/10
      -Math.max(0,distance(p,a.den)-a.range)/4
      // Follow the slope toward the river valley if no spring is known.
      -(thirsty?Math.abs(x-SIZE/2)*.32:0)
    if(score>best){best=score;target=p}
  }
  a.action=thirsty?'물 찾기':'이동'
  a.reason=thirsty?'마실 물을 찾아 강이 흐르는 골짜기로 내려갑니다.':'활동 영역 안에서 가려진 길과 먹이를 찾습니다.'
  moveAnimal(w,a,target)
}

function takeTurn(w:World,a:Animal,index:SpatialIndex) {
  const profile=profiles[a.species]
  a.age=Math.floor((w.tick-a.born)/TICKS_PER_YEAR)
  if(a.age>=a.lifespan) return killAnimal(w,a,'수명을 다했습니다.')
  const i=tile(a), danger=w.env.danger[i]
  const den=distance(a,a.den)
  const hibernate=profile.hibernates && winter(w.tick) && !danger && a.hunger<78 && a.thirst<78
  const asleep=hibernate && den<=2
  const metabolism=(asleep ? .035 : 1)*(a.age<2 ? .76 : 1)
  a.hunger=clamp(a.hunger+profile.hunger*metabolism)
  a.thirst=clamp(a.thirst+profile.thirst*metabolism)
  a.fatigue=clamp(a.fatigue+(asleep?-5:2))
  if(a.hunger>=100 || a.thirst>=100) a.health=clamp(a.health-7)
  else if(danger>=40) a.health=clamp(a.health-danger*.07)
  else if(a.hunger<60 && a.thirst<60) a.health=clamp(a.health+.6)
  if(!a.health) return killAnimal(w,a,a.thirst>=100?'탈수로 숨졌습니다.':a.hunger>=100?'굶주림으로 숨졌습니다.':'재해로 입은 상처가 깊었습니다.')
  if(danger>=35 || w.env.blocked[i]) {
    const incident=w.env.incidents.find(e=>e.id===w.env.source[i])
    a.action='도주'
    a.reason='재해를 피해 안전한 곳을 찾습니다.'
    if(incident) fleeAnimal(w,a,incident)
    else explore(w,a)
    return
  }
  if(asleep) {
    if(a.action!=='겨울잠') rememberAnimal(w,a,'겨울이 되어 보금자리에서 몸을 웅크렸습니다.')
    a.action='겨울잠'
    a.reason='겨울철에는 활동을 줄여 에너지를 아낍니다.'
    return
  }
  if(a.species==='bear' && bearEncounter(w,a,index)) {
    if(!a.health) killAnimal(w,a,'주민의 집단 방어로 입은 상처가 깊었습니다.')
    return
  }
  if(a.species==='dog') {
    if(dogInteraction(w,a,index)) {
      if(!a.health) killAnimal(w,a,'곁을 지키던 중 입은 부상으로 숨졌습니다.')
      return
    }
    if(avoidBear(w,a)) {
      if(!a.health) killAnimal(w,a,'곰을 피하다 입은 부상으로 숨졌습니다.')
      return
    }
  }
  if(a.fatigue>=85 && a.hunger<76 && a.thirst<76) {
    a.fatigue-=50
    a.action='휴식'
    a.reason='피로가 쌓여 몸을 쉬게 합니다.'
    a.until=w.tick+24
    return
  }
  const waterFirst=a.thirst>=a.hunger-12 && !(a.hunger>=75 && w.resource[i]===Resource.Food)
  if(forage(w,a,index,waterFirst) || forage(w,a,index,!waterFirst)) return
  if(hibernate) {
    a.action='이동'
    a.reason='겨울잠을 준비하며 보금자리를 향합니다.'
    moveAnimal(w,a,a.den)
    return
  }
  if(a.age<2 && a.parents.length) {
    const parent=w.fauna.animals[a.parents[0]-1]
    if(parent.health && distance(a,parent)>1 && distance(a,parent)<=a.sense) {
      a.action='이동'
      a.reason='보이는 어미를 따라 안전한 곳으로 갑니다.'
      moveAnimal(w,a,parent)
      return
    }
  }
  if(breed(w,a,index)) return
  if(a.species==='dog' && dogExplore(w,a,index)) return
  explore(w,a)
}

export function animalStep(w:World,index:SpatialIndex) {
  if(!w.fauna.animals.length) return
  const group=animalIndex(w).turns[w.tick%8]
  for (const id of group) {
    const a=w.fauna.animals[id-1]
    if(w.tick<a.until) continue
    a.until=w.tick+8
    takeTurn(w,a,index)
  }
}
