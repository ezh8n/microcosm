import { strict as assert } from 'node:assert'
import { readFileSync, writeFileSync } from 'node:fs'
import { islands, verify } from './language.ts'
import { TICKS_PER_DAY as DAY } from '../src/engine/types.ts'
import { MAX_WORDS, concepts, contexts, contextLabels } from '../src/engine/culture.ts'

const titles = { old:'M5 기준', full:'M6 전체', fixed:'변이 끔', untaught:'가족 교육 끔', untrained:'기술 학습 끔' }
const sum = (rs, f) => rs.reduce((a, r) => a + f(r), 0)
const total = (rs, k) => sum(rs, r => r[k])
const ratio = (a, b) => b ? a / b : NaN
const num = (x, d=0) => Number.isFinite(x) ?
  x.toLocaleString('en-US', { minimumFractionDigits:d, maximumFractionDigits:d }) : '—'
const pct = x => Number.isFinite(x) ? num(x * 100, 2) + '%' : '—'
const change = x => (x > 0 ? '+' : '') + num(x)
const delta = x => Number.isFinite(x) ? (x > 0 ? '+' : '') + num(x * 100, 2) + '%p' : '—'
const fraction = (a,b) => b ? num(a) + '/' + num(b) + ' (' + pct(a/b) + ')' : '—'
const rate = (rs, a, b) => fraction(total(rs, a), total(rs, b))
const share = (rs, a, b) => ratio(total(rs, a), total(rs, b))
const pairs = (rs, k) => rate(rs.map(r => r[k]), 'same', 'total')
const match = (rs, k) => share(rs.map(r => r[k]), 'same', 'total')
const census = (rs, year=-1) => rs.map(r => r.history.at(year))
const survival = (rs, year=-1) => ratio(total(census(rs, year),'founders'), total(rs,'n'))
const condition = r => num(r.n) + '명 · ' + r.years + '년 · ' + titles[r.policy]
const nonnegative = x => assert(Number.isSafeInteger(x) && x >= 0)

function checks(rows) {
  verify(rows)
  for (const r of rows) {
    const { policy, history, counts, heard, understood, sent, pending, expired, contact, stranger } = r
    const enabled = policy !== 'old'
    assert.equal(r.years, r.n === 30 ? 10 : 1)
    assert.deepEqual(r.options, {
      language:enabled, variation:enabled && policy !== 'fixed',
      teaching:enabled && policy !== 'untaught', imitation:enabled && policy !== 'untrained'
    })
    const checkPair = p => {
      nonnegative(p.same)
      nonnegative(p.total)
      assert(p.same <= p.total)
    }
    for (const x of [sent, heard, understood, expired, pending, r.observed, r.isolated, r.longest,
      r.warned, r.fled, r.wait, ...Object.values(counts)]) nonnegative(x)
    assert.equal(sent, heard + expired + pending)
    for (const k of contexts) checkPair(r.exchanges[k])
    checkPair(contact)
    checkPair(stranger)
    const other = { same:understood-contact.same-stranger.same, total:heard-contact.total-stranger.total }
    checkPair(other)
    assert(counts.borrow <= stranger.total && counts.teach <= r.exchanges.family.total)
    if (!enabled) assert.equal(sent + sum(Object.values(counts), x => x), 0)
    if (!r.options.variation) assert.equal(counts.mutate + counts.shift, 0)
    if (!r.options.teaching) assert.equal(r.exchanges.family.total, 0)
    if (!r.options.imitation) assert.equal(counts.discover + counts.imitate + counts.custom + counts.forget, 0)
    assert.equal(history[0].founders, r.n)
    assert.equal(history[0].heard + history[0].understood + history[0].words + history[0].descendants, 0)
    for (const [i, a] of history.entries()) {
      assert.equal(a.year, i)
      for (const k of ['alive','founders','descendants','active','senses','words','students','passed',
        'learned','customs','understood','heard']) nonnegative(a[k])
      for (const k of ['inside','outside','parent']) checkPair(a[k])
      assert.equal(a.alive, a.founders + a.descendants)
      assert(a.words <= MAX_WORDS && a.active <= a.words && a.active <= a.senses && a.senses <= a.alive * concepts.length)
      assert(a.students <= a.alive && a.students <= a.learned && a.learned <= 3 * a.students)
      assert(a.passed <= a.learned && a.customs <= a.learned)
      if (!r.options.imitation) assert.equal(a.learned, 0)
      if (!enabled) assert.equal(a.words + a.senses + a.parent.total + a.inside.total + a.outside.total, 0)
      if (i) {
        const b = history[i - 1]
        assert(a.founders <= b.founders && a.words >= b.words)
        checkPair({ same:a.understood - b.understood, total:a.heard - b.heard })
      }
    }
    assert.equal(history.at(-1).heard, heard)
    assert.equal(history.at(-1).understood, understood)
    assert.equal(history.at(-1).words, counts.coin + counts.mutate + counts.shift)
  }
}

export function report({ node, rows }) {
  checks(rows)
  const groups = n => Object.keys(titles).map(policy => {
    const rs = rows.filter(r => r.policy === policy && r.n === n)
    assert.deepEqual(rs.map(r => r.seed), islands)
    return rs
  })
  const small = groups(30), large = groups(1000)
  const all = [...small, ...large]
  const [old, full, fixed, untaught] = small
  const [baseline, crowd, stable, noLessons, noSkills] = large
  const speech = all.filter(rs => rs[0].policy !== 'old')
  const snapshots = [[full, 1], ...speech.map(rs => [rs, rs[0].years])]
  const lines = []
  const p = s => lines.push(s, '')
  const table = (header, data) => {
    const line = cells => {
      assert.equal(cells.length, header.length)
      lines.push('| ' + cells.join(' | ') + ' |')
    }
    line(header)
    line(header.map((_,i) => i ? '---:' : '---'))
    data.forEach(line)
    lines.push('')
  }
  const compare = (a,b,t=-1) => pct(survival(a,t)) + ' → ' + pct(survival(b,t)) + ' (' + delta(survival(b,t)-survival(a,t)) + ')'
  const firstYear = rs => pct(share(census(rs,1),'understood','heard'))

  p('# M6 실험 · 집단의 말과 생활 기술은 어떻게 퍼졌나')
  p('**초기 주민의 생존율**은 M5에서 M6으로 바꾸자 첫해에 30명 섬에서 ' + compare(old,full,1) +
    ', 1,000명 섬에서 ' + compare(baseline,crowd) + '로 나타났다. 30명 섬의 10년 결과는 ' + compare(old,full) + '였다.')
  p('**첫해에 알아들은 말의 비율**은 30명 섬에서 ' + firstYear(full) + ', 1,000명 섬에서 ' + firstYear(crowd) +
    '였다. 30명 섬의 10년 말에는 같은 집단에서 같은 개념을 같은 소리로 부른 비율이 ' + pct(match(census(full),'inside')) +
    ', 집단 사이에서는 ' + pct(match(census(full),'outside')) + '였다. 실제 대화의 이해도와 어휘 조사에서의 일치율은 따로 측정했다.')

  p('## 비교 설계')
  p(islands.join(' · ') + '의 세 시드로 ' + rows.length + '개 세계를 관찰했다. 30명은 10년, 1,000명은 1년을 실행했다. 한 해는 60일이고 하루는 ' + DAY + '틱이다. 같은 인구와 시드에서 초기 상태, 일별 날씨·기온과 재난 발생 기록의 해시가 조건마다 일치했다.')
  p('M5 기준은 지도자·공동 비축·공동 대응을 켠 기존 111 조건이다. 같은 시드와 규모의 [M5 원자료](M5_RESULTS.json)에서 관찰 기간이 겹치는 모든 연말의 총인구와 초기 주민 생존자 수를 대조했다. 두 규모 모두 M6의 기능을 하나씩 끄고 같은 시드의 전체 조건과 비교했다.')
  table(['조건','설정','작동 범위'], [
    [titles.old, '`old`', '언어와 생활 기술을 모두 끄고 기존 수원 제보와 재난 대응을 유지'],
    [titles.full, '`full`', '이름 짓기, 말 전파·변이, 가족 교육, 생활 기술을 모두 사용'],
    [titles.fixed, '`fixed`', '발음과 의미 변화를 끔. 새 이름과 차용은 허용'],
    [titles.untaught, '`untaught`', '가족 교육 대화와 보호자의 기술 시범을 끔. 일반 대화는 허용'],
    [titles.untrained, '`untrained`', '생활 기술의 독학·모방·관습과 준비 행동 가산점을 모두 끔']
  ])
  p('비율은 세 시드의 분자와 분모를 각각 합쳐 계산했다. 대화가 많은 세계나 비교할 어휘 쌍이 많은 세계의 비중이 커진다. 표의 —는 해당 표본이 없는 경우다. %p는 반올림 전 비율의 차이다.')

  p('## 시드별 생존과 인구')
  p('생존율은 시작할 때 살던 주민 중 관찰 시점에도 생존한 비율이다. 각 시드 열은 그중 살아남은 인원이다. 후손은 그 시점에 생존한 2세대 이상 주민을 합쳤다.')
  table(['조건', ...islands, '초기 주민 생존율', 'M5 대비', '후손', '총인구'], all.map(rs => {
    const a = census(rs)
    const base = rs[0].n === 30 ? old : baseline
    return [condition(rs[0]), ...a.map(x => num(x.founders)), fraction(total(a,'founders'), total(rs,'n')),
      rs === base ? '기준' : delta(survival(rs) - survival(base)), num(total(a,'descendants')), num(total(a,'alive'))]
  }))
  p('### 기능을 하나씩 바꿨을 때의 차이')
  p('표의 각 값은 같은 시드와 시점에서 **M6 전체 − 비교 조건**으로 계산했다. 시드 열과 합계 열은 초기 주민 생존자 수의 차이(명)다. 생존율 차이는 합계를 세 섬의 초기 인원으로 나눴다. 양수는 해당 기능을 켰을 때 더 많이 살아남았다는 뜻이다.')
  const differences = ([m5,on,...off], year) => {
    const end = census(on,year)
    return [m5,...off].map(rs => {
      const diffs = census(rs,year).map((a,i) => end[i].founders - a.founders)
      const difference = sum(diffs, x => x)
      const label = num(rs[0].n) + '명 · ' + year + '년'
      return [label, titles[rs[0].policy], ...diffs.map(change), change(difference),
        delta(difference / total(rs,'n'))]
    })
  }
  table(['시점','비교 조건',...islands,'합계','생존율 차이'], [
    ...differences(small,1), ...differences(large,1), ...differences(small,10)
  ])
  p('1,000명 세계의 첫해에 나머지 기능을 켜 둔 채 발음·의미 변이를 켠 경우의 생존율 차이는 ' +
    delta(survival(crowd)-survival(stable)) + ', 가족 교육은 ' + delta(survival(crowd)-survival(noLessons)) +
    ', 생활 기술 학습은 ' + delta(survival(crowd)-survival(noSkills)) +
    '다. 기술 학습에는 독학과 모방이 모두 포함된다. 각 비교에서 대화 상대와 생존자 구성이 달라질 수 있어 세 값을 합쳐 M5와의 차이를 설명할 수는 없다.')

  p('### 30명 세계의 연말 변화')
  p('연간 이해율은 해당 연도에 도착한 말 중 알아들은 비율이다. 나머지 열은 연말에 측정했다. M5 열은 초기 주민 생존자 수이고 나머지는 M6 전체 조건이다. 주민 나이별 분포는 따로 수집하지 않았다.')
  table(['연말','M5 초기 생존','M6 초기 생존','후손','총인구','활성 낱말','집단 안 일치','집단 간 일치','연간 이해율','기술 보유자'], full[0].history.slice(1).map(({year:t}) => {
    const a = census(full,t), b = census(full,t-1)
    return [t + '년',num(total(census(old,t),'founders')),num(total(a,'founders')),num(total(a,'descendants')),
      num(total(a,'alive')),num(total(a,'active')),pct(match(a,'inside')),pct(match(a,'outside')),
      pct(ratio(total(a,'understood')-total(b,'understood'),total(a,'heard')-total(b,'heard'))),num(total(a,'students'))]
  }))

  p('## 어휘·방언과 가족 전승')
  p('물·열매·목재·돌·위험·집의 여섯 개념을 조사했다. 두 주민이 모두 아는 개념 하나당 한 쌍으로 세고, 발음 두 글자가 같으면 일치로 보았다. 어원이 달라도 소리가 같을 수 있다. 집단 비교는 소속이 있는 생존자 사이의 중복 없는 쌍을 쓴다. 부모 비교는 살아 있는 후손의 어휘를 부모별로 대조하며 사망한 부모의 마지막 어휘도 포함한다.')
  const at = (rs,t) => num(rs[0].n) + '명 · ' + t + '년 · ' + titles[rs[0].policy]
  table(['시점','집단 안 일치','집단 간 일치','안 − 간','부모·자녀 일치'], snapshots.map(([rs,t]) => {
    const a = census(rs,t)
    return [at(rs,t), pairs(a,'inside'), pairs(a,'outside'), delta(match(a,'inside')-match(a,'outside')), pairs(a,'parent')]
  }))
  p('가족 교육을 켠 조건과 끈 조건의 부모·자녀 일치율 차이는 30명 세계의 10년 말에 ' +
    delta(match(census(full),'parent') - match(census(untaught),'parent')) + ', 1,000명 세계의 첫해 말에 ' +
    delta(match(census(crowd),'parent') - match(census(noLessons),'parent')) + '다. 가족 교육은 자녀 외에 동거하는 어린이도 대상으로 삼는다. 부모와의 어휘 일치는 일상 대화나 공통 이웃을 통해서도 생길 수 있다.')
  p('새 이름·발음 변화·의미 변화는 각각 새 낱말 ID를 만든다. 활성 낱말은 연말에 한 사람 이상 아는 고유 ID 수를 시드별로 센 뒤 합친 값이다. 차용과 가족 전승은 기존 낱말을 받아들인 누적 사건 수다. 변이가 생긴 습득은 변이 열에만 넣었다.')
  table(['조건','새 이름','발음 변화','의미 변화','활성/누적 낱말','집단 간 차용','가족 전승'],speech.map(rs => {
    const counts = rs.map(r => r.counts)
    return [condition(rs[0]), ...['coin','mutate','shift'].map(k => num(total(counts,k))),
      rate(census(rs),'active','words'), num(total(counts,'borrow')), num(total(counts,'teach'))]
  }))
  p('변이를 켰을 때와 껐을 때의 누적 이해율 차이는 30명 세계에서 ' +
    delta(share(full,'understood','heard') - share(fixed,'understood','heard')) + ', 1,000명 세계에서 ' +
    delta(share(crowd,'understood','heard') - share(stable,'understood','heard')) +
    '다. 변이를 꺼도 직접 관찰하며 각자 붙인 이름이 달라 방언 차이가 남을 수 있다.')

  p('## 실제로 주고받은 말')
  p('한 번 도착한 말을 한 건으로 세고, 새 표현을 배우기 전에 뜻을 알아들었는지 판정했다. 발음이 달라도 교환하는 물건, 교육 상황이나 신뢰가 이해를 도울 수 있다. 발신 수는 도착·만료·마지막 틱의 대기 건수를 합한 값이다.')
  table(['조건','발신','만료','대기','이해/도착','집단 안 이해','집단 간 이해'],speech.map(rs =>
    [condition(rs[0]), num(total(rs,'sent')), num(total(rs,'expired')), num(total(rs,'pending')),
      rate(rs,'understood','heard'), pairs(rs,'contact'), pairs(rs,'stranger')]))
  p('전체 이해율에는 소속 없는 주민과의 대화도 포함한다. 두 집단 열에서는 대화 양쪽의 소속을 확인할 수 있는 경우만 센다. 아래 표는 상황별로 알아들은 횟수를 그 상황에서 도착한 횟수로 나눴다.')
  table(['조건',...contexts.map(k => contextLabels[k])], speech.map(rs =>
    [condition(rs[0]), ...contexts.map(k => pairs(rs.map(r => r.exchanges),k))]))
  p('### 다른 집단과의 접촉')
  table(['조건','집단 간 수신/전체 수신','3일 이상 무접촉/집단 관찰일','최장 무접촉 일수'],speech.map(rs =>
    [condition(rs[0]), fraction(sum(rs,r => r.stranger.total),total(rs,'heard')), rate(rs,'isolated','observed'),
      num(Math.max(...rs.map(r => r.longest))/DAY,2)]))
  p('각 날의 끝에 존속 중인 집단을 한 번씩 관찰했다. 마지막으로 다른 집단과 말을 주고받은 시점부터, 접촉이 없었다면 창설부터 3일 이상 지난 관찰을 셌다. 상대의 말을 이해하지 못해도 접촉으로 센다. 인구 밀도, 집단 구성과 지리적 거리가 함께 달라져 이 표만으로 고립이 방언 차이를 일으켰다고 볼 수는 없다.')

  p('## 생활 기술의 확산과 소실')
  p('물통 미리 채우기, 열매 미리 따기, 여분 집에 보관하기를 관찰했다. 시범을 본 뒤 4일 안에 스스로 성공해 숙련 기준에 이르면 모방으로 집계한다. 가르치고 배운 두 사람이 같은 기술을 거듭 쓰면 관습으로 자리 잡을 수 있다. 오랫동안 쓰지 않아 숙련도가 기준 아래로 내려가면 망각으로 기록한다.')
  table(['시점','기술 보유자/생존자','모방으로 습득/보유 기술','관습/보유 기술'], snapshots.map(([rs,t]) => {
    const a = census(rs,t)
    return [at(rs,t),rate(a,'students','alive'),rate(a,'passed','learned'),rate(a,'customs','learned')]
  }))
  p('보유자는 적어도 한 기술을 습득한 생존자다. 보유 기술은 주민별로 최대 세 건이며 모방과 관습이 겹칠 수 있다. 아래 사건 수에는 이미 사망한 사람의 학습, 망각한 뒤 다시 익힌 사례도 포함한다.')
  table(['조건','독학','모방','관습 형성','망각'],speech.map(rs =>
    [condition(rs[0]), ...['discover','imitate','custom','forget'].map(k => num(sum(rs,r => r.counts[k])))]))

  p('## 재난 경보 후 대피')
  p('주민과 재난 번호가 같은 경보 중 첫 대피 전에 받은 첫 경보만 세었다. 과거 재난에 대한 교육과 실험 종료까지 하루가 남지 않은 경보는 제외했다. 반응률은 이 가운데 같은 재난으로 1일 이내에 대피를 시작한 비율이다. 평균 시간은 그 안에 대피한 경우만 계산했다.')
  table(['조건','하루 안에 대피/경보','평균 대기 시간'],all.map(rs =>
    [condition(rs[0]),rate(rs,'fled','warned'),num(24*share(rs,'wait','fled')/DAY,2) + '시간']))
  const response = rs => share(rs,'fled','warned')
  p('M5 대비 대피 반응률 차이는 30명 세계에서 ' + delta(response(full)-response(old)) +
    ', 1,000명 세계에서 ' + delta(response(crowd)-response(baseline)) +
    '다. 위험을 알릴 때 두 사람의 기존 어휘와 확신도가 위험의 전달 강도에 영향을 준다. 경보 낱말은 별도로 다음 틱에 도착을 시도한다. 따라서 경보 횟수와 경보 낱말 수신 횟수가 다르다. 직접 위험을 본 뒤 대피할 수도 있어 경보 덕분에 구조된 인원은 알 수 없다.')

  p('## 한계와 재현')
  p('시드 세 개에서 관찰한 차이로 일반적인 생존 효과를 추정하기 어렵다. 같은 주민과 집단이 여러 대화와 비교 쌍에 반복해서 등장한다. 생존한 사람만 연말 어휘와 기술 조사에 남는 점도 해석에 영향을 준다. 1,000명 세계의 관찰은 첫해에 끝난다. 30명 기본 설정의 추가 추적은 [100년 관찰](EXPERIMENTS.md#M6-100년-관찰)을 참조한다.')
  table(['조건','평균 실행 초','평균 틱/초','최대 RSS (MiB)'],all.map(rs =>
    [condition(rs[0]),num(total(rs,'ms')/rs.length/1000,2),num(total(rs,'tps')/rs.length),num(Math.max(...rs.map(r => r.rss)))]))
  p('Node.js ' + node + '에서 세계 생성, 매일의 검사, 연말 조사와 저장 형식 검증을 포함해 측정했다. 속도는 각 실행의 초당 틱 수를 산술평균했다. 최대 RSS는 프로세스별로 15일마다 측정한 값 중 최댓값이다. 실행 기기와 동시 실행 수에 따라 달라진다.')
  p('[원자료](M6_RESULTS.json) · [실험 실행기](../scripts/language.ts) · [보고서 생성기](../scripts/language-report.mjs) · [M5 비교](M5_EXPERIMENTS.md)')
  p('저장소 루트에서 실행한다. 기존 원자료로 문서만 생성할 때는 두 번째 명령을 쓴다. 마지막 명령은 파일을 덮어쓰지 않고 초기 상태와 기후 대조, 인구·낱말·발신 수지, 집계 범위와 문서 일치를 확인한다.')
  lines.push('~~~sh','node scripts/language.ts .language-runs 3','node scripts/language-report.mjs','node scripts/language-report.mjs --check','~~~','')
  return lines.join('\n')
}

if (import.meta.filename === process.argv[1]) {
  const path = 'docs/M6_EXPERIMENTS.md'
  const output = report(JSON.parse(readFileSync('docs/M6_RESULTS.json','utf8')))
  if (process.argv.includes('--check')) {
    assert.equal(readFileSync(path,'utf8').replace(/\r\n/g,'\n'), output)
  } else writeFileSync(path, output)
}
