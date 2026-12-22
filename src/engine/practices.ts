import { cultureLog, type Practice, type PracticeKey } from './culture.ts'
import { environmentalDraw } from './random.ts'
import { distance } from './rules.ts'
import type { SpatialIndex } from './spatial.ts'
import { Resource, TICKS_PER_DAY as DAY, type Goal, type Item, type Resident, type World } from './types.ts'

export const practiceLabels:Record<PracticeKey,string>={
  water:'물통 미리 채우기',food:'열매 미리 따기',store:'여분 집에 보관하기',
}

const records=(w:World,p:Resident)=>w.culture.speakers[p.id-1].practices
const find=(w:World,p:Resident,skill:PracticeKey)=>records(w,p).find(t=>t.skill===skill)
const trust=(p:Resident,q:Resident)=>p.mind.bonds.find(b=>b.other===q.id)?.trust??0
function start(w:World,p:Resident,skill:PracticeKey){
  const t:Practice={skill,level:0,uses:0,last:w.tick,from:null,learned:null}
  records(w,p).push(t)
  return t
}

// Called only after goods have actually moved. Observation can build familiarity
// but cannot complete learning until the observer succeeds independently.
export function practiceSuccess(w:World,p:Resident,item:Item|'store'){
  if(!w.culture.options.imitation || !p.health || item==='stone' || item==='wood')return
  const t=find(w,p,item)??start(w,p,item)
  t.last=w.tick
  t.uses++
  if(t.learned!==null){
    if(t.level<90)t.level=Math.min(90,t.level+4)
    return
  }
  const key=4*p.id+(item==='food'?1:item==='water'?2:3)
  const draw=environmentalDraw(w.culture.seed ^ 0x522b752d,w.tick,key)
  const aptitude=item==='food'?p.mind.traits.risk:p.mind.traits.caution
  const effort=(item==='store'?6:3)+Math.floor(draw*4)+Math.floor(aptitude/40)
  t.level+=effort
  if(t.level<60)return
  t.learned=w.tick
  // Only recent demonstrations count toward the source of the technique.
  const mentor=t.mentor && t.observed!==undefined && w.tick-t.observed<=DAY*4?w.residents[t.mentor-1]:null
  t.from=mentor?.id??null
  const cause=mentor?mentor.name+'의 시범을 보고 직접 해냈습니다.':'직접 '+t.uses+'차례 성공하며 요령을 찾았습니다.'
  cultureLog(w,mentor?'imitate':'discover',p,mentor,null,cause,
    '「'+practiceLabels[item]+'」 기술을 익혔습니다.',item)
}

function demonstrate(w:World,index:SpatialIndex,p:Resident,t:Practice){
  let learner:Resident|undefined,peer:Resident|undefined,best=-Infinity
  for(const q of index.neighbors(w,p,2)){
    if(!q.health || q.action==='rest' || q.life.born===w.tick)continue
    const bond=trust(q,p)
    if(bond<0)continue
    const family=q.life.parents.some(id=>id===p.id)
    const shared=q.home!==null && q.home===p.home
    const guardian=family || (q.age<18 && p.age>=18 && shared)
    if(guardian&&!w.culture.options.teaching)continue
    const other=find(w,q,t.skill)
    if(other && other.learned!==null){
      // Both have used the same technique, with a real past teaching link.
      if(!peer && t.level>=80 && t.level<100 && other.learned<w.tick &&
        w.tick-other.last<=DAY*2 && (t.from===q.id || other.from===p.id) && trust(p,q)>=0)peer=q
      continue
    }
    if(other?.observed===w.tick || (other?.mentor===p.id && w.tick-other.observed!<12))continue
    const score=(guardian?60:0)+(shared?8:0)+(p.group && q.group===p.group?6:0)+
      Math.min(30,bond)-distance(p,q)*4-(other?.seen??0)
    if(score>best){learner=q;best=score}
  }
  if(peer){
    t.level=100
    cultureLog(w,'custom',p,peer,null,'서로 가르치고 배운 두 사람이 근처에서 같은 기술을 거듭 썼습니다.',
      p.name+'에게 「'+practiceLabels[t.skill]+'」 방식이 관습으로 자리잡았습니다.',t.skill)
  }
  if(!learner)return
  const study=find(w,learner,t.skill)??start(w,learner,t.skill)
  const family=learner.life.parents.some(id=>id===p.id)
  study.mentor=p.id
  study.observed=study.last=w.tick
  study.seen=(study.seen??0)+1
  study.level=Math.min(59,study.level+(family?20:13))
}

// Observations take place after everyone has acted. A new skill cannot be
// demonstrated or copied again within the tick in which it was acquired.
export function practiceStep(w:World,index:SpatialIndex){
  if(!w.culture.options.imitation)return
  const daily=w.tick%DAY===0
  for(const p of w.residents){
    if(!p.health)continue
    const list=records(w,p)
    for(let i=list.length-1;i>=0;i--){
      const t=list[i]
      if(daily && w.tick-t.last>=30*DAY){
        t.level-=10
        if(t.learned!==null && t.level<60){
          cultureLog(w,'forget',p,null,null,'30일 이상 쓰지 않아 기억이 희미해졌습니다.',
            '「'+practiceLabels[t.skill]+'」 기술을 다시 익혀야 합니다.',t.skill)
          t.learned=t.from=null
        }
        if(t.level<=0)list.splice(i,1)
      } else if(t.last===w.tick && t.learned!==null && t.learned<w.tick){
        demonstrate(w,index,p,t)
      }
    }
  }
}

// Only reprioritize existing preparation options. Empty bottles and baskets,
// emergency consumption, navigation and stock transfers retain their own rules.
export function practiceBonus(w:World,p:Resident,goal:Goal|'eat'|'drink',target:number){
  if(!w.culture.options.imitation || !p.health || p.thirst>=70 || p.hunger>=70)return
  const item=goal==='gather'?w.resource[target]:Resource.None
  const skill=goal==='store'?'store':item===Resource.Water && p.inventory.water===1?'water':
    item===Resource.Food && p.inventory.food===1?'food':null
  if(!skill)return
  const t=find(w,p,skill)
  if(!t || t.learned===null || t.learned>=w.tick)return
  const custom=t.level===100
  const value=custom?4:t.level>=80?3:2
  return {value,reason:'「'+practiceLabels[skill]+'」 '+(custom?'관습':'기술')+'을 따릅니다.'}
}
