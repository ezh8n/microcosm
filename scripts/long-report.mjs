import { strict as check } from 'node:assert'
import { readFileSync,writeFileSync } from 'node:fs'
import { seeds,modes,verify } from './long.ts'
import { controlKeys,verifyControls } from './long-controls.ts'
import { TICKS_PER_YEAR as YEAR } from '../src/engine/types.ts'
const read=name=>JSON.parse(readFileSync('docs/'+name+'.json','utf8'))
const {node,rows}=read('M7_RESULTS'),controls=read('M7_CONTROLS').rows
verify(rows)
verifyControls(controls,rows)
const old=read('M5_RESULTS').rows.filter(r=>r.n===30&&r.v==='111')
const first=read('M6_RESULTS').rows
const base=rows.filter(r=>seeds.slice(0,3).includes(r.seed))
const group=(mode,rs=rows)=>rs.filter(r=>r.mode===mode)
const m6=group('both',base)
const sum=(a,f)=>a.reduce((s,x)=>s+f(x),0)
const total=(a,k)=>sum(a,r=>r[k])
const avg=(a,f)=>sum(a,f)/a.length
const num=(v,n=2)=>Number.isFinite(v)?v.toLocaleString('en-US',{minimumFractionDigits:n,maximumFractionDigits:n}):'—'
const pct=(x,y)=>y?num(100*x/y,1)+'%':'—'
const sign=x=>(x>0?'+':'')+num(x)
const years=t=>t===null?'—':num(t/YEAR)
const life=(r,cap=300)=>Math.min(cap,(r.extinct??Infinity)/YEAR)
const status=(r,n=300)=>r.extinct===null||r.extinct>n*YEAR?'≥'+n:years(r.extinct)
const names={off:'둘 다 끔',words:'언어만',skills:'생활 기술만',both:'둘 다 켬'}
const rule={clearTips:'수원 제보 감쇠 해제',clearWarnings:'경보 감쇠 해제',muteWarnings:'재난 경보 차단',emergencyDrink:'긴급 음수 허용',noWaterPollution:'재해 수질 오염 제거'}
const death={age:'노쇠',thirst:'탈수',disaster:'재난 피해',hunger:'기아',bear:'곰'}
const lines=[]
const p=line=>lines.push(line,'')
function table(head,body){
  const row=a=>'| '+a.join(' | ')+' |'
  lines.push(row(head),row(head.map((_,i)=>i?'---:':'---')))
  for(const a of body){check.equal(a.length,head.length);lines.push(row(a))}
  lines.push('')
}
const counts=(a,year)=>a.filter(r=>r.annual[year]>0).length
const bySeed=(seed,mode)=>rows.find(r=>r.mode===mode&&r.seed===seed)
const milestones=[1,10,20,30,50,80,100]
const thirst=m6.flatMap(r=>r.deaths).filter(d=>d.cause==='thirst')
const cases=controls.filter(r=>r.key==='checkpoint').flatMap(r=>r.cases.map(c=>({...c,seed:r.seed})))
const linked=cases.filter(c=>c.cause==='thirst'&&c.outcomes)
const bornBy=(r,y)=>r.annual[y]-30+r.deaths.filter(d=>d.tick<=y*YEAR).length
function firstRate(mode,n){
  const a=first.filter(r=>r.n===n&&r.policy===(mode==='off'?'old':'full'))
  check.equal(a.length,3)
  return num(100*sum(a,r=>r.history[1].founders)/(a.length*n))+'%'
}
// These interpretations refer to the measured M6 cohort. Flag new trajectories
// for editorial review instead of silently attaching old stories to new numbers.
check.deepEqual(m6.map(r=>[r.births,r.adult,r.parents,r.childDeaths,r.deaths.at(-1).name]),
  [[10,4,0,6,'리아'],[13,4,2,9,'다솔'],[11,5,2,6,'봄이']])
check.deepEqual([thirst.length,thirst.filter(d=>d.water).length,thirst.filter(d=>d.water&&d.delayed).length,
  thirst.filter(d=>d.generation>1&&d.age<18).length],[91,21,17,17])
check(thirst.every(d=>d.samples===12))
check.equal(linked.length,thirst.length)
p('# M7 · 첫겨울을 넘긴 뒤 세대가 끊긴 이유')
p('처음부터 살던 사람의 첫해 생존과, 후손을 포함해 섬이 얼마나 오래 이어지는지는 다른 질문이다. 해솔섬·바람골·여울의 30명 세계를 다시 돌려 M6의 100회 연말 인구와 초기 주민 생존자, 기후·재난 기록, 누적 대화 횟수를 대조했다. M5의 세 제도를 모두 켠 조건도 연말 인구가 원자료와 일치했다.')
p('## 1. 첫해의 이득은 어디까지 이어졌나')
p('세 섬을 합산한 첫해 초기 주민 생존율은 1,000명씩 시작한 실험에서 '+firstRate('off',1000)+'에서 '+firstRate('both',1000)+'로, 30명씩 시작한 실험에서는 '+firstRate('off',30)+'에서 '+firstRate('both',30)+'로 바뀌었다. 장기 실험은 모두 30명씩 시작한다. 아래에서 인구는 후손을 포함하고 초기 생존은 첫 90명만 센다.')
table(['경과 연수','M5 초기 생존','M6 초기 생존','M5 총인구','M6 총인구','M5 누적 출생','M6 누적 출생'],
  milestones.map(y=>[y,...['founders','annual','births'].flatMap(k=>['off','both'].map(m=>sum(group(m,base),r=>k==='births'?bornBy(r,y):r[k][y])))]))
p('첫해에 M6에서는 초기 주민 3명이 더 살아남았지만 출생이 3명 적어 총인구는 각각 93명이었다. 10년에는 두 조건 모두 출생 29명으로 같았는데 30년에는 M6 인구가 M5의 절반으로 줄었다. 첫해 초기 생존율만으로 세대 교체가 가능한지는 알 수 없다.')
const my=total(m6,'personYears'),oy=total(old,'personYears')
p('100년 안에 M5에서 '+total(old,'births')+'명, M6에서 '+total(m6,'births')+'명이 태어났다. 같은 기간 생존 시간의 합은 '+num(oy)+'인년에서 '+num(my)+'인년으로 줄었다. 100인년당 출생 수는 '+num(100*total(old,'births')/oy)+'명에서 '+num(100*total(m6,'births')/my)+'명으로 비슷했다. 인구가 작아져 다음 세대를 낳고 돌볼 주민 자체가 줄었다. 이 지표는 연령을 보정하지 않은 조출생률이다.')
p('## 2. 출생 이후의 손실')
table(['섬','출생','18세 도달','부모가 된 후손','18세 전 사망','그중 탈수','가장 늦은 세대','100인년당 출생'],
  m6.map(r=>[r.seed,r.births,r.adult,r.parents,r.childDeaths,r.deaths.filter(d=>d.generation>1&&d.age<18&&d.cause==='thirst').length,r.generation,num(100*r.births/r.personYears)]))
p('M6에서 태어난 34명 중 13명만 성년이 됐고 그중 4명이 자녀를 두었다. 성년 전에 숨진 21명 중 17명은 탈수로 기록됐다. 초기 주민의 자녀 32명에서 그다음 세대가 2명으로 줄었고 이 둘도 성년이 되지 못했다. 세대는 두 부모 중 더 높은 세대에 1을 더해 계산한다.')
table(['섬','마지막 출생','마지막 동반자 점검','마지막 잠재 쌍','마지막 사망','출생 공백','마지막 주민','사망 기록'],
  m6.map(r=>{const d=r.deaths.at(-1);return [r.seed,years(r.lastBirth),years(r.lastPair),years(r.lastPotential),years(r.extinct),years(r.extinct-r.lastBirth),d.name+' #'+d.id+' · '+d.age+'세',d.cause==='disaster'?d.incident:death[d.cause]]}))
p('단위는 시작 후 경과한 연수다. 동반자 점검은 기존 동반자 둘이 모두 18~48세인 마지막 출산 결정 순번이다. 잠재 쌍은 매일 조사한 18~48세 중 자녀 4명 미만, 나이 차 18세 이내, 가까운 친족 제외 조건에 맞는 두 사람이다. 거주·거리·신뢰·기존 동반자는 무시해 실제로 가능한 수를 과대평가할 수 있다.')
table(['마지막 출생 뒤','점검','6년 간격 미달','거리 초과','건강·욕구','물 부족','식량 부족','전제 충족'],
  m6.map(r=>{const a=r.after;return [r.seed,a.checks,a.spacing,a.distance,a.health,a.water,a.food,a.eligible]}))
p('모든 조건을 동시에 검사해 실패가 겹친다. 같은 동반자 쌍의 반복 점검이 포함된다. 둘의 거리가 두 칸 이내이고 각자 집과 건강 조건을 충족하며 물과 식량이 합계 각 3개 이상이어야 한다. 직전 자녀가 태어난 뒤 6년과 동반자 결성 후 8일이 지나야 하고, 이후에도 의향 판정이 남는다.')
p('해솔섬은 마지막 출생 뒤 6,161번 중 5,932번 거리가 멀었고 네 번만 전제 조건이 맞았다. 바람골과 여울에서는 모든 점검이 6년 간격 안에 있었다. 바람골에서는 두 번째로 늦게 숨진 주민이 '+years(m6[1].deaths.at(-2).tick)+'년 만에 사라진 뒤 다솔 혼자 '+years(m6[1].extinct-m6[1].deaths.at(-2).tick)+'년을 버텼다. 한 명이라도 살아 있는 기간이 길어도 다음 세대가 이어질 기회는 이미 사라질 수 있다.')
p('## 3. 수원 접근과 탈수')
p('124건의 사망 중 탈수 91건, 재난 피해 24건, 기아 5건, 노쇠 4건이었다. 사망 판정은 한 사람당 원인 하나만 남긴다. 재해가 물과 이동, 부상에 먼저 영향을 주고 끝에 탈수로 기록될 수도 있다.')
table(['섬','수원 탐색','후보 없음','시야 밖','오염 후보만 남음','경로 시도','길 없음','이동 중 차단','도착 전후 고갈'],
  m6.map(r=>{const a=r.water;return [r.seed,a.scans,a.missed,a.noView,a.dirty,a.paths,a.noPath,a.cutOff,a.empty]}))
p('탐색은 주변의 물을 실제로 조회한 횟수다. 후보가 없을 때 시야 안에 한 곳도 없는 경우와 물이 남고 막히지 않았지만 오염된 곳이 있는 경우를 구분했다. 고갈과 봉쇄만 있는 경우도 있다. 경로 시도에는 기억과 제보를 따른 경로도 들어간다. 탐색, 길 찾기, 채집은 각각 분모가 다르다.')
table(['탈수 사망','인원','12회 모두 접근 불가','오염만 남은 표본 있음','실제 길 찾기 실패','사망 시 물 보유','물 보유·대응 지연','재난 직접 노출'],
 m6.map(r=>{const d=r.deaths.filter(a=>a.cause==='thirst');return [r.seed,d.length,...[a=>a.samples===12&&!a.reachable,a=>a.dirtyOnly,a=>a.noPath,a=>a.water,a=>a.water&&a.delayed,a=>a.danger].map(f=>d.filter(f).length)]}))
p('모든 탈수 사망자의 직전 하루를 8틱 간격으로 12회 관찰했다. 시야 13칸 안에 재고가 있고 오염·봉쇄가 없으며 실제 경로가 있는 수원이 한 번도 없었던 사람은 '+thirst.filter(d=>!d.reachable).length+'명이다. 하루 중 길 찾기를 실제로 시도했다가 실패한 주민은 '+thirst.filter(d=>d.noPath).length+'명이다. 후보 자체를 못 찾거나 이동과 행동이 늦어지는 경우도 있으므로 길 찾기 실패 건수만으로 접근성을 설명할 수 없다.')
p('21명은 물을 지닌 채 숨졌다. 그중 17명은 갈증이 50 이상이고 물이 있는데 재난이나 동물 대응을 먼저 하며 음수를 미룬 틱이 있었다. 사망 판정이 보통 음수 행동보다 먼저 일어나므로 마지막에 물을 얻어도 마시기 전에 체력이 0이 될 수 있다. 이는 지연이 단독 원인이었다는 뜻은 아니다.')
p('## 4. 경보와 실제 대피')
table(['섬','첫 경보','하루 안 대피','비율','평균 지연(틱)','탈수 전 재해 노출','대응 중 음수 지연'],
  m6.map(r=>[r.seed,r.warnings,r.fled,pct(r.fled,r.warnings),num(r.wait/r.fled),r.deaths.filter(d=>d.cause==='thirst'&&d.danger).length,r.deaths.filter(d=>d.cause==='thirst'&&d.delayed).length]))
p('경보는 이미 대피한 경우를 제외하고 주민과 재해 조합별 첫 전달만 셌다. 이후 96틱 안에 같은 재해로 대피 기록이 남아야 응답으로 세고, 지연은 이들만 평균했다. 가뭄처럼 대피 대상이 아닌 경보, 실내에 머무르는 편이 나은 상황도 있다. 대피하지 않은 비율을 실패율로 볼 수 없다.')
const incidents=['가뭄','한파','홍수','태풍','산불','지진','']
table(['탈수 전 하루의 마지막 직접 노출','사망자','그중 물 보유','그중 12회 접근 불가'],incidents.map(k=>{
  const d=thirst.filter(x=>x.incident===k)
  return [k||'노출 없음',d.length,d.filter(x=>x.water).length,d.filter(x=>!x.reachable).length]
}))
p('직접 노출은 주민이 피해 범위 안에서 재해 영향을 받은 틱이 있었음을 뜻한다. 같은 사람에게 재해가 겹치면 가장 최근 한 종류만 표시한다. 가뭄은 갈증을 가중하고 한파는 부상과 허기를 키운다. 홍수와 태풍은 물의 오염이나 길 차단도 유발할 수 있다. 노출과 사망이 가깝다는 사실만으로 원인이 확정되지는 않는다.')
p('## 5. 같은 주민을 다시 추적한 실험')
p('탈수 사망자 '+linked.length+'명 모두 사망 4일 전 상태를 복사해 한 번에 한 규칙을 바꿨다. 시작 후 4일이 안 된 경우 시작 시점에서 분기했다. 아직 태어나지 않은 사람은 비교에서 제외한다. 원래 경로는 사망 틱과 원인, 좌표가 모두 일치했다. 바뀐 조건에서는 같은 주민이 원래 사망한 시점과 3일 뒤에 살아 있는지 각각 셌다.')
table(['규칙','원래 사망 시점 생존','3일 뒤 생존','해솔섬','바람골','여울'],
  ['baseline','emergencyDrink','noWaterPollution','muteWarnings'].map(key=>{
    const get=c=>c.outcomes.find(o=>o.key===key)
    return [rule[key]??'원래 규칙',linked.filter(c=>get(c).alive).length,linked.filter(c=>get(c).after).length,
      ...seeds.slice(0,3).map(seed=>linked.filter(c=>c.seed===seed&&get(c).after).length)]
  }))
p('오른쪽 세 열은 3일 뒤 생존자 수다. 오염 제거는 물을 다시 이용할 수 있게 하고 재생 조건도 바꾼다. 긴급 음수는 갈증 95 이상일 때 대응 중이거나 다른 행동을 마치기 전이라도 생존 판정 직전에 가진 물 한 개를 소비한다. 물을 새로 지급하지 않는다. 경보 차단은 실제 재해의 전달만 막고 직접 본 위험과 과거 교육은 유지한다.')
p('오염 제거는 3일 뒤에도 차이가 가장 많이 남았다. 긴급 음수로 원래 사망 시점을 넘긴 23명 가운데 15명은 3일 안에 다시 사망했다. 단일 행동의 우선순위를 바꿔도 다음 물을 구하지 못하거나 다른 피해가 이어질 수 있다. 이미 사망한 사람을 기준으로 골랐으므로 이 비율은 전체 주민의 사망 위험 감소율이 아니다. 다른 주민이 새로 입는 피해도 이 표에는 들어가지 않는다.')
p('### 같은 섬에서 갈라진 두 사례')
const outcomes=(seed,id)=>linked.find(c=>c.seed===seed&&c.id===id).outcomes
const stories=[33,34].map(id=>m6[1].deaths.find(d=>d.id===id))
table(['바람골 주민','사망 시각(틱)','물 보유','접근 가능 표본','오염만 남은 표본','대응 지연','긴급 음수 후','오염 제거 후'],
  stories.map(d=>[d.name+' #'+d.id+' · '+d.age+'세',d.tick,d.water,d.reachable+'/12',d.dirtyOnly+'/12',d.delayed+'틱',
    ...outcomes('바람골',d.id).slice(1,3).map(o=>o.after?'생존':'사망')]))
p('마지막 두 열은 원래 사망 시점 3일 뒤의 결과다. 단비는 마실 물을 지니지 못한 채 사망했다. 오염이 생기지 않도록 한 경우에 살아남았다. 봄이는 한파에 80틱 동안 노출됐다. 물 두 개가 손에 있었고 시야 안에서 물을 구할 수 있었지만 위험 대응으로 18틱 동안 음수를 미뤘다. 이때는 긴급 음수 조건에서 살아남았다. 분기 규칙은 섬 전체에 적용해 가족이나 이웃의 행동도 달라질 수 있다.')
p('## 6. 시작부터 규칙을 바꾼 100년 비교')
table(['조건','해솔섬','바람골','여울','100년 내 평균 존속','100년 말 인구','출생','탈수 사망'],
  ['base',...controlKeys].map(key=>{
    const rs=key==='base'?m6:controls.filter(r=>r.key===key)
    return [rule[key]??'M6',...rs.map(r=>status(r,100)),num(avg(rs,r=>life(r,100))),sum(rs,r=>r.annual[100]),total(rs,'births'),sum(rs,r=>r.causes.thirst)]
  }))
p('각 섬 열은 마지막 주민이 숨질 때까지의 연수다. ≥100은 100년이 끝나도 인구가 남아 관찰이 종료됐다는 뜻이다. 해당 섬을 100년으로 잘라 평균했다. 같은 시드라도 시작부터 규칙을 바꾸면 다른 동반자가 맺어지고 다른 주민이 태어날 수 있다.')
p('수원 제보에 붙는 언어 감쇠만 없앴을 때는 세 섬의 멸종 시점이 같았다. 경보 감쇠를 없애면 낯선 낱말 때문에 위험을 추가로 낮게 평가하지 않게 된다. 이때 해솔섬과 바람골에서는 더 오래 살았고 여울에서는 오히려 짧아졌다. 바람골에 100년 말 한 명이 남았지만 이 상태로 다음 세대가 이어지지는 않는다. 감쇠를 없애는 것과 경보 자체를 전달하지 않는 것은 별개다.')
table(['경보 조건','첫 경보','하루 안 대피','비율','탈수 사망 100인년당'],
 ['base','clearWarnings','clearTips'].map(k=>{
   const rs=k==='base'?m6:controls.filter(c=>c.key===k)
   return [rule[k]??'M6',total(rs,'warnings'),total(rs,'fled'),pct(total(rs,'fled'),total(rs,'warnings')),num(sum(rs,a=>a.causes.thirst)*100/total(rs,'personYears'))]
 }))
p('두 감쇠 실험은 기존 제보·경보의 강도에만 적용한다. 경보 감쇠 해제는 이전 위험을 전달하는 교육도 포함한다. 이외에는 기존 대화, 모방과 제도를 유지했다. 긴급 음수와 오염 제거의 단기 생존 변화도 세 섬 전체의 장기 존속을 보장하지 않았다. 기본 규칙은 그대로 뒀다.')
p('## 7. 300년까지 언어와 생활 기술을 분리한 비교')
p('처음의 세 섬과 M2에서 사용한 달빛섬·솔바람을 합쳐 시드 5개에서 네 조건씩 비교했다. 기존 물 위치 제보와 물자 나눔, M4의 채집 숙련, 지도자·공동 비축·집단 대응은 모두 유지했다. 언어는 명명과 대화, 어휘 변이와 가족 전승, 제보·경보 의미의 가중치를 함께 바꾼다. 생활 기술은 선제 채집과 집 비축의 발견·모방·관습·망각 및 의사결정 점수다. 생활 기술만 켜는 조건은 새 낱말의 생성과 전송을 막되 기술 학습과 가족 시범을 유지한다.')
table(['조건',...seeds,'평균 존속','중앙값','100년 생존','300년 생존'],
 modes.map(k=>{
   const a=group(k)
   return [names[k],...a.map(r=>status(r)),num(avg(a,r=>life(r))),num(a.map(r=>life(r)).sort((x,y)=>x-y)[2]),counts(a,100)+'/5',counts(a,300)+'/5']
 }))
table(['조건','50년 생존','출생','성년 도달','부모가 된 후손','100인년당 출생','100인년당 탈수 사망','평균 인년'],
 modes.map(k=>{
   const a=group(k),py=total(a,'personYears')
   return [names[k],counts(a,50)+'/5',total(a,'births'),total(a,'adult'),total(a,'parents'),num(100*total(a,'births')/py),num(100*sum(a,r=>r.causes.thirst)/py),num(py/a.length)]
 }))
p('모든 실행에서 300년이 되기 전에 마지막 주민이 사망했다. 그래서 300년 생존 여부는 차이가 없지만, 멸종까지 버틴 기간과 생존자가 쌓은 인년은 차이가 났다. 각 섬의 조건별 마지막 사망 틱을 연수로 바꾸고 최대 300년으로 제한했다. 평균은 시드마다 같은 비중을 주었다.')
const contrasts=[['언어 추가 · 기술 끔','off','words'],['언어 추가 · 기술 켬','skills','both'],['기술 추가 · 언어 끔','off','skills'],['기술 추가 · 언어 켬','words','both'],['둘 다 추가','off','both']]
for(const [label,ids] of [['기존 세 섬',seeds.slice(0,3)],['전체 다섯 섬',seeds]]){
  p('### '+label+'의 대응 차이')
  table(['변화',...ids,'평균 차이(년)','연장된 섬'],contrasts.map(([k,from,to])=>{
    const a=ids.map(seed=>life(bySeed(seed,to))-life(bySeed(seed,from)))
    return [k,...a.map(sign),sign(avg(a,x=>x)),a.filter(x=>x>0).length+'/'+a.length]
  }))
}
p('다섯 섬 평균에서 언어가 없을 때 생활 기술을 추가하면 존속이 짧아졌지만 언어가 있는 상태에서는 길어졌다. 언어 역시 생활 기술의 유무에 따라 차이의 방향이 달랐다. 두 기능을 한꺼번에 켠 결과가 해솔섬에서는 단축되고 여울과 솔바람에서는 연장됐다. 시드별 차이가 크며, 다섯 개의 쌍으로 어느 규칙이 일반적으로 우월하다고 판단하기 어렵다.')
p('## 8. 재현과 검증')
p('Windows x64, Node.js '+node+'에서 장기 실행 최대 4개, 대조 실험 최대 3개 프로세스를 사용했다. 같은 시드의 초기 지형·자원·사람·동물·집·난수와 일별 날씨·기온, 재난 시점·종류·위치·강도·기간 해시가 관찰 구간 내내 일치했다. 실제 영향을 받은 주민과 재산은 서로 달라질 수 있다. 매년 재고와 소지량, 공동 창고와 제안 수지, 생존 인구를 검사했다.')
p('기존 세 섬의 M6는 멸종 뒤에도 300년 전부를 진행해 각 1,728,000틱과 종료된 연감 300개를 확인했다. 나머지는 인구가 처음 0이 된 실험 연말에 계산을 끝냈다. 외부 이주와 개입이 없어 주민은 다시 생기지 않으므로 남은 관찰 연도의 인구는 0으로 기록했다. 이후 환경·동물·기후를 계산했다고 해석해서는 안 된다. 연말은 시작 후 5,760틱 간격이며 화면의 봄 첫날 자정보다 32틱 늦다.')
p('주민은 활성 최대 1,000명, 누적 10,000명까지다. 20개 실행에서 일별 인구 최대 '+Math.max(...rows.map(r=>r.peak))+'명, 개인 소지량 최대 '+Math.max(...rows.map(r=>r.highest))+'개, 생존자가 있으면서 이동이 전혀 없는 최장 구간은 '+Math.max(...rows.map(r=>r.longestIdle))+'일이었다. [성능 측정](PERFORMANCE.md)은 별도 실험이다.')
p('[장기 원자료](M7_RESULTS.json) · [100년 대조 및 사망 직전 분기](M7_CONTROLS.json) · [첫해 자료](M6_RESULTS.json) · [이전 세기 관찰](M6_CENTURY.json) · [M5 비교](M5_RESULTS.json)')
p('~~~sh\npnpm long .long-runs 4\npnpm long:controls .long-runs 3\npnpm long:report\npnpm long:report --check\n~~~')
const output=lines.join('\n')
const filename='docs/M7_EXPERIMENTS.md'
if(process.argv.includes('--check')){
  check.equal(readFileSync(filename,'utf8').replaceAll('\r\n','\n'),output)
  console.log('M7 자료와 보고서 검증 통과')
}else writeFileSync(filename,output)
