import {
  createElement, type IconNode, CircleHelp, ChevronDown, Users, Earth, BookOpen, Save, FolderOpen, Crosshair,
  Plus, Minus, Scan, Pause, Play, StepForward, Star, X, MapPin, PanelRightOpen, Footprints, Backpack, List, Clock3,
  Eye, Dices, ChevronRight, LocateFixed, House, Sprout, History, ArrowLeft, Check, Network, FastForward, Baby, ScrollText,
  Store, ArrowRightLeft, Snowflake, ChartNoAxesCombined, Trees, Layers3, TriangleAlert, FlaskConical,
  Wind, Waves, Flame, Sun, Mountain, Shield, Flag, Crown, Vote, Warehouse, Handshake, MessagesSquare, Hammer, BookMarked,
} from 'lucide'
import { speeds } from '../protocol.ts'
import { sprite } from './art.ts'

const icons = { CircleHelp, ChevronDown, Users, Earth, BookOpen, Save, FolderOpen, Crosshair,
  Plus, Minus, Scan, Pause, Play, StepForward, Star, X, MapPin, PanelRightOpen, Footprints, Backpack, List, Clock3,
  Eye, Dices, ChevronRight, LocateFixed, House, Sprout, History, ArrowLeft, Check, Network, FastForward, Baby, ScrollText,
  Store, ArrowRightLeft, Snowflake, ChartNoAxesCombined, Trees, Layers3, TriangleAlert, FlaskConical,
  Wind, Waves, Flame, Sun, Mountain, Shield, Flag, Crown, Vote, Warehouse, Handshake, MessagesSquare, Hammer, BookMarked }
type Icon = keyof typeof icons

export function icon(name: Icon, width = 19) {
  const node: IconNode = icons[name]
  return createElement(node, { width, height: width, 'aria-hidden': 'true', 'stroke-width': 2.4 }).outerHTML
}
export const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export function button(id: string, label: string, glyph: Icon, text = '') {
  return `<button id="${id}" aria-label="${label}" title="${label}">${icon(glyph)}${text}</button>`
}
export function safe(value: string) {
  return value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
}

export function mount() {
  byId('app').innerHTML = `
    <canvas id="map" aria-label="섬 지도. 주민, 동물, 집단 깃발을 눌러 관찰하세요."></canvas>
    <header>
      <div class="panel brand">
        <div class="title">${sprite('island', 43)}<h1>Microcosm</h1></div>
        <i></i><button id="create" title="새 세계 만들기" aria-label="새 세계 만들기"><b id="seed"></b>${icon('ChevronDown',17)}</button>
      </div>
      <div class="panel calendar">
        <span id="sky"></span><div id="date"></div><i></i>
        <span id="time"></span><i></i><span id="temperature"></span>
      </div>
      <nav class="panel tools" aria-label="세계 관리">
        ${button('save','저장','Save','<span>저장</span>')}
        ${button('load','불러오기','FolderOpen','<span>불러오기</span>')}
        <i></i>${button('help','관찰 안내','CircleHelp')}
      </nav>
    </header>
    <div class="counter panel">
      <button id="people" title="주민 목록" aria-label="주민 목록">${icon('Users',18)}<span id="population"></span></button>
      <i></i><button id="settlement" title="정착 현황" aria-label="정착 현황">${sprite('house',21)}<span id="houses"></span></button>
    </div>
    <button id="weather-alert" hidden></button>
    <button class="panel" id="reopen" aria-label="관찰 패널 열기">${icon('PanelRightOpen')}</button>
    <button id="follow-label" aria-label="추적하는 주민 보기"></button>
    <aside class="panel" id="inspector" aria-label="관찰 패널">
      <nav id="tabs" aria-label="관찰 대상">
        <button data-tab="person">${icon('Eye',17)}주민</button>
        <button data-tab="social">${icon('Users',17)}관계</button>
        <button data-tab="family">${icon('Network',16)}가족</button>
        <button data-tab="economy">${icon('Store',17)}경제</button>
        <button data-tab="politics">${icon('Flag',17)}집단</button>
        <button data-tab="language">${icon('MessagesSquare',17)}언어</button>
        <button data-tab="nature">${icon('Trees',17)}자연</button>
        <button data-tab="world">${icon('Earth',17)}세계</button>
        <button data-tab="events">${icon('BookOpen',17)}기록</button>
        ${button('close','관찰 패널 닫기','X')}
      </nav>
      <div id="body"></div>
    </aside>
    <div class="navigation">
      <div class="panel mini-frame">
        <canvas id="mini" width="256" height="256" aria-label="전체 지도. 누른 위치로 이동합니다."></canvas>
        <span id="viewport"></span>
      </div>
      <div class="panel zoom">
        ${button('plus','확대 (+)','Plus')}
        ${button('minus','축소 (-)','Minus')}
        <i></i>${button('reset','처음 위치로 (H)','Scan')}
      </div>
    </div>
    <div class="panel controls" aria-label="시간 제어">
      ${button('pause','일시정지 (Space)','Pause')}
      ${button('step','한 틱 진행 (.)','StepForward')}
      <i></i>
      ${speeds.map(n => `<button data-speed="${n}" aria-label="${n}배속">${n}×</button>`).join('')}
    </div>
    <button id="cancel-pick" hidden><span></span>${icon('X',16)}취소</button>
    <output id="toast" aria-live="polite" hidden></output>
    <dialog id="dialog" aria-labelledby="modal-title"></dialog>
  `
}
