import { SIZE, Terrain, type Point, type World } from './types.ts'
import type { Animal } from './fauna.ts'
import { animalBond, clamp, fleeAnimal, moveAnimal, nearbyAnimals, rememberAnimal } from './animal-tools.ts'
import { distance, point, tile } from './rules.ts'
import { route, type SpatialIndex } from './spatial.ts'
import { random, seedOf } from './random.ts'

// The initial group uses the edges of the river basin and can see settled
// land, but nobody starts with a human bond, knowledge of a home or a full bowl.
export function dogDens(w:World) {
  const stream={rng:seedOf(w.seed+'|dog dens')}
  const occupied=new Set([...w.houses,...w.fauna.animals].map(tile))
  const sites:Point[]=[]
  const valid=(p:Point)=>!occupied.has(tile(p)) && (w.terrain[tile(p)]===Terrain.Plain || w.terrain[tile(p)]===Terrain.Forest)
  for(let j=0;j<w.nature.dogs;j++) {
    const side=j%2 ? 1 : -1
    let site:Point|undefined
    for(let k=0;k<64;k++) {
      const p={x:SIZE/2+side*(4+Math.floor(random(stream)*16)),y:SIZE/2+Math.floor(random(stream)*45)-22}
      if(valid(p)) {site=p;break}
    }
    if(!site) {
      const start=Math.floor(random(stream)*w.terrain.length)
      for(let k=0;k<w.terrain.length;k++) {
        const p=point((start+k)%w.terrain.length)
        if(valid(p)) {site=p;break}
      }
    }
    if(site) {
      occupied.add(tile(site))
      sites.push(site)
    }
  }
  return sites
}

function approach(w:World,a:Animal,target:Point) {
  if(distance(a,target)>a.sense) return moveAnimal(w,a,target)
  const path=route(w,a,tile(target))
  if(!path?.length) return false
  return moveAnimal(w,a,point(path[Math.max(0,path.length-a.speed)]))
}

// A bear at close quarters may wound a wild dog before it can flee. A pet
// defending its household is handled by the companion interaction instead.
export function avoidBear(w:World,a:Animal) {
  if(a.owner!==null) return false
  const threat=nearbyAnimals(w,a,4).find(b=>b.species==='bear' && b.age>=2 && b.action!=='겨울잠')
  if (!threat) return false
  const gap=distance(a,threat)
  const drive=threat.traits.aggression+threat.hunger-a.traits.caution
  if(gap<=1 && drive>77 && (gap===0 || route(w,a,tile(threat))?.length===1)) {
    a.health=clamp(a.health-12)
    animalBond(w,a,threat.id,-20,true)
    rememberAnimal(w,a,'곰을 너무 늦게 알아채 상처를 입었습니다.',null,threat.id)
    if(!a.health) return true
  }
  a.action='도주'
  a.reason='가까이 있는 곰을 피해 거리를 벌립니다.'
  fleeAnimal(w,a,threat)
  return true
}

function follow(w:World,a:Animal) {
  const owner=a.owner!==null ? w.residents[a.owner-1] : undefined
  if (!owner?.health) return false
  if (distance(a,owner)<=a.sense) {
    // A home becomes the dog's own reference point only after an actual visit.
    const h=owner.home?w.houses[owner.home-1]:undefined
    if(h && distance(a,h)<=1 && distance(owner,h)<=2 && (h.integrity??100)>25 && tile(a.den)!==tile(h)) {
      a.den={x:h.x,y:h.y}
      rememberAnimal(w,a,owner.name+'와 집을 찾아 보금자리로 익혔습니다.',owner.id)
    }
    a.action='동행'
    if(distance(a,owner)<=1) {
      a.reason=owner.name+' 곁에서 주변을 살핍니다.'
      return true
    }
    a.reason='친밀해진 '+owner.name+'의 움직임을 따라갑니다.'
    return approach(w,a,owner)
  }
  const seen=a.memories.findLast(m=>m.human===owner.id && w.tick-m.tick<=192)
  const target=seen && distance(a,seen)>1 ? seen:a.den
  if(distance(a,target)<=1) return false
  a.action='동행'
  a.reason=target===seen?'보호자와 마지막으로 함께 있던 곳으로 갑니다.':'보호자가 보이지 않아 익숙한 보금자리로 돌아갑니다.'
  return approach(w,a,target)
}

export function dogExplore(w:World,a:Animal,index:SpatialIndex) {
  if(a.thirst>=55 || a.hunger>=60) return false
  if(a.owner!==null && follow(w,a)) return true
  const others=nearbyAnimals(w,a,Math.min(7,a.sense))
  let friend:Animal|undefined,best=-Infinity
  for(const b of others) {
    if(b.species!=='dog') continue
    const bond=a.kin.find(k=>k.id===b.id)
    const gap=distance(a,b)
    if(gap<=1 && (!bond || w.tick-bond.tick>=48)) {
      // Both animals are present. Calm contact and prior encounters increase
      // the chance of moving together on subsequent turns.
      const delta=a.traits.aggression+b.traits.aggression>105 ? -4:4
      animalBond(w,a,b.id,delta,true)
      animalBond(w,b,a.id,delta,true)
      if(!bond) rememberAnimal(w,a,b.name+'의 냄새와 모습을 익혔습니다.',null,b.id)
    }
    if(gap<=1) continue
    const score=(bond?.trust??0)+a.traits.curiosity*.15-gap
    if(score>best) {friend=b;best=score}
  }
  if(friend && best>0 && random(a)<Math.min(.8,.23+best/90)) {
    a.action='무리 이동'
    a.reason=friend.name+'와 가까이 움직이며 주변을 살핍니다.'
    if(approach(w,a,friend)) return true
  }
  // No visibility into the actual reserves. The dog can investigate the
  // perimeter of a shelter, but only a voluntary human transfer can feed it.
  if(a.owner===null && a.traits.curiosity+a.traits.friendly+a.hunger>a.traits.caution+50) {
    const h=index.nearby(a).filter(h=>(h.integrity??100)>25 && distance(h,a)<=a.sense)
      .sort((u,v)=>distance(a,u)-distance(a,v))[0]
    if(h && distance(a,h)>2 && random(a)<.38) {
      a.action='먹이 탐색'
      a.reason='근처 오두막에서 먹을거리 냄새가 나는지 살핍니다.'
      if(approach(w,a,h)) return true
    }
  }
  return false
}
