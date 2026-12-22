import { bindLong } from './long-chart.ts'
import type { LongData } from '../../scripts/long-data.ts'
import './politics-study.css'
import './long-study.css'

declare const __MICROCOSM_M7__:LongData|null
export function openLongReport(modal:(title:string,html:string)=>void,dialog:HTMLDialogElement){
  const data=__MICROCOSM_M7__
  if(!data){
    modal('300년 관찰','<p>이 빌드에 장기 실험 자료가 없습니다.</p>')
    return
  }
  modal('세대가 이어진 시간 · 300년 관찰','<div class="politics-study"></div>')
  bindLong(dialog.querySelector('.politics-study')!,data)
}
