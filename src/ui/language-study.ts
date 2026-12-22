import { bindLanguage } from './language-chart.ts'
import type { LanguageData } from '../../scripts/language-data.ts'
import './politics-study.css'

declare const __MICROCOSM_M6__:LanguageData
export function openLanguageReport(modal:(title:string,html:string)=>void,dialog:HTMLDialogElement){
  modal('말을 알아듣고 전하는 일','<div class="politics-study"></div>')
  bindLanguage(dialog.querySelector('.politics-study')!,__MICROCOSM_M6__)
}
