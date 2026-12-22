import { concepts, conceptLabels, contextLabels, cultureLog, MAX_WORDS,
  type Context, type Concept, type Message, type Word, type Sense } from './culture.ts'
import { probes } from './probes.ts'
import { environmentalDraw } from './random.ts'
import { distance } from './rules.ts'
import type { SpatialIndex } from './spatial.ts'
import type { Resident, World } from './types.ts'

const syllables='나누노다두도라루로마무모바비보사수소아유오이여해솔온별단하라리세미림가고태한결들새'
const speech=(w:World,p:Resident)=>w.culture.speakers[p.id-1]
const draw=(w:World,p:Resident,key:number)=>environmentalDraw(w.culture.seed,w.tick,p.id*100003+key)
const score=(p:Resident,q:Resident)=>p.mind.bonds.find(a=>a.other===q.id)?.trust??0
const sense=(w:World,p:Resident,k:Concept)=>speech(w,p).lexicon.find(s=>s.concept===k)
const pronunciation=(w:World,id:number)=>w.culture.words[id-1].form
const related=(p:Resident,q:Resident)=>q.life.parents.some(id=>id===p.id) ||
  (p.age>=18 && q.age<12 && p.home!==null && q.home===p.home)
const canSpeak=(w:World,p:Resident,q:Resident)=>p.health>0 && q.health>0 && p!==q && p.age>=2 &&
  w.social.options.information && w.culture.options.language

// Draws are addressable by speaker, time and stimulus. Neither survival RNG
// streams nor a learner's access to locations are affected by naming an object.
function derive(w:World,p:Resident,k:Concept,parent:Word|null) {
  const c=w.culture
  if(c.words.length>=MAX_WORDS){c.full=true;return}
  const n=concepts.indexOf(k)
  const syllable=(i:number)=>syllables[Math.floor(draw(w,p,i)*syllables.length)]
  const kind=!parent?'coin':parent.concept===k?'mutate':'shift'
  let form=parent?.form??(syllable(300+n)+syllable(400+n))
  if(kind==='mutate'){
    const i=draw(w,p,510)<.5?0:1
    let sound=syllable(600+n)
    if(form[i]===sound)sound=sound==='가'?'나':'가'
    form=i===0?sound+form[1]:form[0]+sound
  }
  const word:Word={id:c.words.length+1,form,concept:k,parent:parent?.id??null,creator:p.id,
    group:p.group,tick:w.tick,x:p.x,y:p.y,kind}
  c.words.push(word)
  return word
}

export function nameObservation(w:World,p:Resident,k:Concept) {
  if(!w.culture.options.language||!p.health||p.age<2||probes.get(w)?.muteWords)return
  const known=sense(w,p,k)
  if(known){
    if(!known.verified){
      known.verified=true
      cultureLog(w,'confirm',p,known.from?w.residents[known.from-1]:null,known.word,
        '현장에서 뜻을 확인했습니다. 대상은 '+conceptLabels[k]+'입니다.','들은 말을 경험과 연결해 확신이 커졌습니다.')
    }
    if(known.last!==w.tick)known.confidence=Math.min(100,known.confidence+7)
    known.last=w.tick
    return known
  }
  const word=derive(w,p,k,null)
  if(!word)return
  const first:Sense={word:word.id,concept:k,confidence:68,verified:true,from:null,first:w.tick,last:w.tick,uses:0}
  speech(w,p).lexicon.push(first)
  cultureLog(w,'coin',p,null,word.id,'직접 관찰했지만 아직 부를 말이 없었습니다.',
    '새 이름을 붙였습니다. '+conceptLabels[k]+' → 「'+word.form+'」')
  return first
}

// A word is transmitted, never another resident's inventory or world knowledge.
export function say(w:World,p:Resident,q:Resident,k:Concept,context:Context,observed?:number){
  if(!canSpeak(w,p,q)||distance(p,q)>(context==='warning'?7:4))return false
  const s=sense(w,p,k)
  if(!s||s.confidence<25)return false
  const c=w.culture
  if(context==='warning' && c.pending.some(m=>m.due===w.tick+1&&m.from===p.id&&m.to===q.id&&m.context===context))return false
  c.pending.push({from:p.id,to:q.id,word:s.word,due:w.tick+1,context,observed})
  s.uses++
  speech(w,p).spoken++
  c.sent++
  return true
}

// Familiar speech reinforces a report. An unfamiliar signal is still a
// usable cue but has less weight. Visual evidence always takes priority.
export function clarity(w:World,p:Resident,q:Resident,k:Concept){
  if(!w.culture.options.language)return 1
  const test=probes.get(w)
  if(test?.muteWords||k==='water'&&test?.clearTips||k==='danger'&&test?.clearWarnings)return 1
  const a=sense(w,p,k),b=sense(w,q,k)
  if(!a)return 1
  if(!b)return .8
  const form=pronunciation(w,a.word),other=pronunciation(w,b.word)
  const common=form===other?1:form[0]===other[0]||form[1]===other[1] ? .88:.72
  return common*(.8+.002*Math.min(b.confidence,a.confidence))
}

function hear(w:World,m:Message) {
  const c=w.culture,p=w.residents[m.from-1],q=w.residents[m.to-1],context=m.context
  if(!canSpeak(w,p,q)||distance(p,q)>(context==='warning'?7:4)){
    c.expired++
    return
  }
  const entry=c.words[m.word-1], k=entry.concept
  const listener=speech(w,q)
  const old=sense(w,q,k)
  const cross=!!p.group&&!!q.group&&p.group!==q.group
  const teacher=context==='family'
  const link=score(q,p)
  const salt=p.id*100+concepts.indexOf(k)*7
  const chance=(i:number)=>draw(w,q,10000+salt+i)
  const reason=contextLabels[context]+' 중 '+p.name+'의 말을 들었습니다. 「'+entry.form+'」'
  const same=old && pronunciation(w,old.word)===entry.form
  const grounded=context==='trade'||teacher
  c.heard++;listener.heard++
  if(cross)c.cross++
  if(context==='trade')c.trade++
  if(context==='warning'){
    c.warnings++
    c.warningDelay+=w.tick-(m.observed??m.due-1)
  }
  if(teacher)c.family++
  speech(w,p).lastContact=listener.lastContact=w.tick
  // Count comprehension before learning. A shared referent (visible trade
  // goods or instruction) aids understanding, but doesn't guarantee it.
  const understood=same?old.verified||old.confidence>=50:
    chance(0)<(grounded?.86:context==='contact'?.28:.49)+Math.max(-.17,Math.min(.15,link/150))
  if(understood){c.understood++;listener.understood++}
  probes.get(w)?.onLanguage?.(p,q,context,understood)
  if(same){
    old.confidence=Math.min(100,old.confidence+(understood?8:2))
    old.last=w.tick
    return
  }
  // When context is missing, an existing local association can attract a
  // foreign sound. Its new meaning is tentative until observed first hand.
  const alternatives=listener.lexicon.filter(s=>s.verified&&s.concept!==k)
  const shift=!understood && c.options.variation && alternatives.length>0 && chance(1)<.035
  if(!understood&&!shift&&old){
    if(chance(2)<.04) cultureLog(w,'miss',q,p,entry.id,reason,
      '원래 쓰던 말과 달라 뜻을 알아듣지 못했습니다. 기존 표현은 「'+pronunciation(w,old.word)+'」입니다.',undefined,context)
    return
  }
  const alt=shift?alternatives[Math.floor(chance(3)*alternatives.length)]:old
  const concept=alt?.concept??k
  const certainty=alt?.confidence??0
  const adopt=teacher?.88:.26+(grounded?.15:0)+Math.min(.23,Math.max(-.25,link/160))-.002*certainty
  if(alt && !shift && chance(4)>adopt)return
  const change=!!(c.options.variation && !shift && chance(5)<(teacher?.04:.018))
  const word=(shift||change)?derive(w,q,concept,entry):entry
  if(!word)return
  const kind=shift?'shift':change?'mutate':teacher?'teach':cross?'borrow':'learn'
  const meaning=conceptLabels[concept]
  const prior=alt?'이전에 쓰던 「'+pronunciation(w,alt.word)+'」 대신 ':''
  const result=shift?'뜻을 다르게 받아들였습니다. '+conceptLabels[k]+' → '+meaning:
    prior+meaning+'의 이름을 '+(understood?'익혔습니다. ':context==='trade'?
      '처음에는 몰랐지만 교환한 물건을 보고 확인했습니다. ':'짐작했습니다. 아직 직접 확인하지 못했습니다. ')+'「'+word.form+'」'
  const learned:Sense={word:word.id,concept,confidence:understood?(grounded?72:53):28,first:w.tick,
    last:w.tick,from:p.id,uses:0,verified:context==='trade'&&!shift}
  if(alt)listener.lexicon[listener.lexicon.indexOf(alt)]=learned
  else listener.lexicon.push(learned)
  cultureLog(w,kind,q,p,word.id,reason,result,undefined,context)
}

// Each resident gets a staggered chance to speak. Look for a present child
// first. The speaker chooses from their own vocabulary, not the listener's.
export function languageStep(w:World,index:SpatialIndex) {
  const c=w.culture
  if(!c.options.language||probes.get(w)?.muteWords)return
  const queue=c.pending
  let left=0
  for(const m of queue){
    if(m.due<=w.tick)hear(w,m)
    else queue[left++]=m
  }
  queue.length=left
  if(!w.social.options.information||w.tick===0)return
  for(let i=(w.tick-1)%24;i<w.residents.length;i+=24){
    const p=w.residents[i]
    if(!p.health||p.age<2||p.thirst>88||p.hunger>88)continue
    const list=speech(w,p).lexicon
    if(!list.length)continue
    const peers=index.neighbors(w,p,3)
    const child=c.options.teaching?peers.find(q=>q.age<16&&related(p,q)):undefined
    const q=child??peers[Math.floor(draw(w,p,1001)*peers.length)]
    if(!q||score(p,q)<-15)continue
    const s=list[Math.floor(draw(w,p,1002)*list.length)]
    say(w,p,q,s.concept,child?'family':'contact')
  }
}
