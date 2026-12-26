import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { bindAnalysis } from '../src/ui/analysis.ts'
import { bindEconomy } from '../src/ui/economy-study.ts'
import { bindEcology } from '../src/ui/ecology-study.ts'
import { continuityData } from './continuity-data.ts'
import { bindContinuity } from '../src/ui/continuity-chart.ts'
import { longData } from './long-data.ts'
import { bindLong } from '../src/ui/long-chart.ts'
import { languageData } from './language-data.ts'
import { bindLanguage } from '../src/ui/language-chart.ts'
import { bindPolitics } from '../src/ui/politics-chart.ts'
import { politicsData } from './politics-data.ts'
import { join } from 'node:path'
import { bindComparison, comparisonMarkup } from '../src/ui/comparison.ts'

// Vite inlines the dedicated worker. Embed the remaining bundle and fonts for file:// use.
const read = path => readFileSync(path,'utf8')
const notices = ['galmuri/dist/LICENSE.txt', '@fontsource/pixelify-sans/LICENSE','lucide/LICENSE']
  .map(path => path + '\n\n' + read(join('node_modules',path))).join('\n\n')
const file = (dir, url) => join('dist',dir,url)
const html = read('dist/index.html')
  .replace('</body>', () => `<script type="text/csv" id="pressure-sources">${read('docs/PRESSURE_SOURCES.csv').replaceAll('<','&lt;')}</script></body>`)
  .replace(/<link rel="stylesheet"[^>]*href="([^"]+)">/, (_, css) => {
    const style = read(file('.',css)).replace(/url\(["']?([./\w-]+\.woff2)["']?\)/g, (_, path) =>
      'url(data:font/woff2;base64,' + readFileSync(file('assets',path)).toString('base64') + ')')
    return '<style>' + style + '</style>'
  })
  .replace(/<script type="module"[^>]*src="([^"]+)"><\/script>/, (_, js) =>
    '<script type="module">' + read(file('.',js)).replaceAll('</script','<\\/script') + '</script>')
  .replace('</body>', () => '<!--\n' + notices.replaceAll('-->', '-- >') + '\n-->\n</body>')
if (html.includes('src="./assets/') || html.includes('href="./assets/') ||
    (html.match(/data:font\/woff2/g) ?? []).length !== 3) throw Error('Missing inline assets')
writeFileSync('dist/THIRD_PARTY_NOTICES.txt', notices)
writeFileSync('dist/Microcosm.html',html)
console.log('Created dist/Microcosm.html')

// Use the same display and seed/day controls in the standalone research note.
const report = `<!doctype html><html lang="ko"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Microcosm · 1,000명 실험 결과</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f1e9d3;font:16px/1.5 "Malgun Gothic",sans-serif;color:#3c3126}
main{max-width:620px;margin:4vh auto;padding:26px 32px;border:3px solid #493724;background:#fff8e5;border-radius:14px;box-shadow:0 5px #493724}
h1{font-size:22px;line-height:1.4;margin:6px 0 14px}aside{color:#466d43;font-size:13px;font-weight:700}
@media(max-width:620px){main{margin:8px;padding:14px}}
${read('src/ui/comparison.css')}
</style>
<main><aside>Microcosm &nbsp; / &nbsp; M2</aside><h1>수원 정보와 물자를 나누면 몇 명이 더 살아남을까?</h1>
${comparisonMarkup()}</main>
<script>(${bindComparison.toString()})(document.querySelector('.comparison'))</script></html>`
writeFileSync('dist/M2-comparison.html',report)

// The data is static. Inline it so comparing sources and decision pairs works on file://.
const inline = path => JSON.stringify(read(path)).replaceAll('<','\\u003c')
const study = report.slice(0,report.indexOf('<style>'))
  .replace('1,000명 실험 결과','수원과 협력 실험') + report.slice(report.indexOf('<style>'),report.indexOf('</style>')) + `
${read('src/ui/pressure.css')}
</style>
<main><aside>Microcosm &nbsp; / &nbsp; M2 재실험 · M3 세대 교체</aside>
<h1>협력과 첫겨울 생존율</h1>
<div class="analysis"></div></main>
<script>(${bindAnalysis.toString()})(document.querySelector('.analysis'),JSON.parse(${inline('docs/PRESSURE.json')}),${inline('docs/PRESSURE_SOURCES.csv')},JSON.parse(${inline('docs/M3_CENTURY.json')}),JSON.parse(${inline('docs/M3_CROWDED.json')}))</script></html>`
writeFileSync('dist/M3-analysis.html',study)

const economy = report.slice(0,report.indexOf('<style>'))
  .replace('1,000명 실험 결과','비축과 교환 · 첫겨울 실험') +
  report.slice(report.indexOf('<style>'),report.indexOf('</style>')) + `
${read('src/ui/economy-report.css')}
</style>
<main><aside>Microcosm &nbsp; / &nbsp; M4 경제 · 1,000명 실험</aside>
<h1>비축과 교환이 바꾼 첫겨울</h1>
<div class="winter-study"></div></main>
<script>(${bindEconomy.toString()})(document.querySelector('.winter-study'),JSON.parse(${inline('docs/M4_RESULTS.json')}))</script></html>`
writeFileSync('dist/M4-economy.html',economy)

const ecologyFile='docs/M4_5_RESULTS.json'
if(existsSync(ecologyFile)){
  const ecology=`<!doctype html><html lang="ko"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Microcosm · 1,000명이 맞은 첫해</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#eceddc;font:16px/1.5 "Malgun Gothic",sans-serif;color:#3d3327}
main{max-width:674px;margin:4vh auto;padding:24px 32px;border:3px solid #443728;background:#fff8e5;border-radius:14px;box-shadow:0 5px #443728}
header{font-size:13px;font-weight:700;color:#496b46;letter-spacing:.06em;display:flex;align-items:center;gap:8px}
header:before{content:"";width:10px;height:10px;background:#5f8145;box-shadow:inset -3px -3px #436338}
h1{font-size:23px;margin:4px 0 18px;padding:0 0 15px;border-bottom:2px dashed #d2ba86}
@media(max-width:674px){main{margin:8px;padding:15px 11px}h1{font-size:20px}}
${read('src/ui/ecology-study.css')}
</style>
<main><header>Microcosm · M4.5</header><h1>1,000명이 맞은 첫해</h1><div class="ecology-study"></div></main>
<script>(${bindEcology.toString()})(document.querySelector('.ecology-study'),JSON.parse(${inline(ecologyFile)}))</script></html>`
  writeFileSync('dist/Microcosm-Ecology.html',ecology)
}

function writeStudy(filename,milestone,title,binder,data){
  if(!data)return
  const payload=JSON.stringify(data).replaceAll('<','\\u003c')
  const document=`<!doctype html><html lang="ko"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Microcosm · ${title}</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#edefdc;color:#3d3327;font:16px/1.5 "Malgun Gothic",sans-serif}
main{max-width:690px;margin:4vh auto;padding:26px 32px;border:3px solid #483c2b;border-radius:14px;background:#fff8e5;box-shadow:0 5px #483c2b}
header{font-size:13px;font-weight:bold;color:#416140;letter-spacing:.06em}
h1{font-size:23px;margin:5px 0 15px;padding-bottom:12px;border-bottom:2px dashed #ceb57f}
@media(max-width:690px){main{padding:13px 11px;margin:8px}h1{font-size:20px}}
${read('src/ui/politics-study.css')}
${milestone==='M7'?read('src/ui/long-study.css'):''}
${milestone==='M7.5'?read('src/ui/continuity-study.css'):''}
</style><main><header>Microcosm · ${milestone}</header><h1>${title}</h1><div class="politics-study"></div></main>
<script>(${binder.toString()})(document.querySelector('.politics-study'),${payload})</script></html>`
  writeFileSync('dist/Microcosm-'+filename+'.html',document)
}
writeStudy('Politics','M5','집단이 바꾼 섬의 생존',bindPolitics,politicsData())
writeStudy('Continuity','M7.5','물 저장과 돌봄이 바꾼 세대 교체',bindContinuity,continuityData())
writeStudy('Long','M7','세대가 이어진 시간 · 300년 관찰',bindLong,longData())
writeStudy('Language','M6','말을 알아듣고 전하는 일',bindLanguage,languageData())
