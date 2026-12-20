import './pressure.css'
import centuryRows from '../../docs/M3_CENTURY.json' with {type:'json'}
import crowdedRows from '../../docs/M3_CROWDED.json' with {type:'json'}
import sourceURL from '../../docs/PRESSURE_SOURCES.csv?url'
import summary from '../../docs/PRESSURE.json' with {type:'json'}
import { bindAnalysis } from './analysis.ts'

// Static hosting serves the site rows on demand. The offline build embeds them in the HTML.
let sources = document.getElementById('pressure-sources')?.textContent
export async function openPressure(modal:(title:string, html:string)=>void, dialog:HTMLDialogElement) {
  modal('수원 혼잡과 나눔 분석','<div class="analysis">수원별 기록을 읽고 있습니다.</div>')
  const box=dialog.querySelector<HTMLElement>('.analysis')!
  try {
    if (!sources) {
      const response=await fetch(sourceURL)
      if (!response.ok) throw Error()
      const text=await response.text()
      if (!text.startsWith('seed,mode,period,x,y,')) throw Error()
      sources=text
    }
    bindAnalysis(box,summary,sources,centuryRows,crowdedRows)
  } catch {
    box.textContent='수원별 기록을 불러오지 못했습니다. 다시 열어 주세요.'
  }
}
