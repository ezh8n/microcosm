import { Brush, hash, surface } from './art.ts'
import type { Action } from '../engine/types.ts'

const hair = [
  ['#412a30','#73412d','#b76736'], ['#2b2637','#43334a','#735865'],
  ['#532935','#a33a27','#f46f28'], ['#613a22','#e38c22','#ffd558'],
  ['#382534','#633d2d','#935b42'], ['#53353f','#85513e','#dd8f47'],
]
const clothes = [
  ['#932e24','#e64024','#ff9550'], ['#32477d','#2f81ce','#81daff'],
  ['#5b3875','#a356b0','#d8a1ff'], ['#215a51','#28936c','#85da75'],
  ['#993e5a','#ff6375','#ffbcb1'], ['#af571d','#ffae24','#ffe463'],
  ['#207183','#1eafb2','#9eeece'], ['#9d6544','#f1ca86','#fff5d8'],
]
const skin = [['#ed955d','#ffcc84'],['#bf6031','#de8c4e'],['#e68953','#ffcb90'],['#db713c','#ffb668']]
const outline = '#352630'
const cache = new Map<string, HTMLCanvasElement>()

// Feet at (12,25). Wider canvas leaves space for equipment.
export function person(id:number, action:Action, step:number) {
  const style=id%120
  const key=style+action+step
  const cached=cache.get(key)
  if(cached) return cached
  const p=new Brush(surface(24,28))
  const [a,b,c]=hair[hash(style,1)%hair.length]
  const [lo,mid,hi]=clothes[style%clothes.length]
  const [shade,face]=skin[hash(style,2)%skin.length]
  const pose=hash(style,6)%7
  const rest=action==='rest'
  const bob=rest?2:step===1?-1:0
  p.box(8,21,8,3,outline)
  for(const [i,x] of [8,13].entries()){
    const raise=!rest&&step===i*2 ? -1:0
    p.box(x,22+raise,4,4,outline)
    p.box(x+1,23+raise,2,2,'#82402a')
  }
  p.ctx.translate(0,bob)
  p.box(7,16,10,7,outline)
  p.box(8,16,8,6,lo)
  p.box(8,16,7,5,mid)
  p.box(8,17,2,3,hi)
  p.box(10,16,4,3,'#fff1be')
  if (pose%2) p.box(11,18,2,3,hi)
  for(const x of [5,15]) {
    p.box(x,16,4,6,outline)
    p.box(x+1,17,2,2,mid)
    p.box(x+1,19,2,2,x===5?face:shade)
  }
  // Hair, face, expression
  p.oval(11,11,7,6,outline)
  p.oval(11,10,6,5,a)
  if(pose%3===1) {
    p.box(3,11,5,6,outline)
    p.box(4,11,3,5,b)
    p.box(4,13,2,1,c)
    p.box(16,11,4,6,outline)
    p.box(17,11,2,5,b)
  }
  p.box(7,11,10,4,shade)
  p.box(8,10,9,5,face)
  p.box(9,15,7,1,shade)
  p.box(8,14,2,1,'#e7744e')
  p.box(16,14,1,1,'#e7744e')
  if(rest) {
    p.box(9,13,2,1,outline)
    p.box(14,13,2,1,outline)
  } else {
    p.box(10,12,1,2,outline)
    p.box(15,12,1,2,outline)
  }
  p.oval(11,8,5,2,b)
  p.box(6,8,3,5,b)
  p.box(9,9,2+(pose%2),2,b)
  p.box(13,10,1,1,b)
  p.box(7,8,3,1,c)
  p.box(9,7,4,1,c)
  if(pose===3||pose===4) {
    p.oval(11,5,3,2,outline)
    p.oval(11,5,2,1,b)
    p.box(10,4,2,1,c)
  }
  if (pose===0) {
    p.oval(11,8,6,4,outline)
    p.oval(11,8,5,3,'#e9a63d')
    p.box(7,6,7,1,'#ffdc6d')
    p.box(6,8,11,1,mid)
    p.box(3,9,17,3,outline)
    p.box(4,9,15,2,'#ffce58')
    p.box(5,9,8,1,'#ffec9e')
  }
  if (pose===5) {
    // Linen cap with a folded brim and a pin.
    p.oval(11,7,6,4,outline)
    p.oval(11,7,5,3,lo)
    p.box(7,5,7,4,mid)
    p.box(8,5,4,1,hi)
    p.box(6,9,14,2,outline)
    p.box(7,9,12,1,hi)
    p.box(8,7,2,2,'#fff7ce')
  }
  if(action==='eat'||action==='drink'){
    p.oval(14,17,2,2,outline)
    p.oval(14,17,2,1,action==='eat'?'#f2492d':'#54d3ff')
    p.box(13,16,1,1,'#fff3d4')
    p.box(16,17,2,2,face)
  } else if(action==='build'){
    p.box(18,13,2,8,outline)
    p.box(16,12,7,4,outline)
    p.box(17,13,5,2,'#a8aba5')
    p.box(17,18,2,2,face)
  } else if(action==='gather'){
    p.box(15,18,7,5,outline)
    p.box(16,18,5,4,'#e29939')
    p.box(15,19,7,1,'#ffdb76')
    p.box(17,16,4,2,'#599334')
    p.box(16,17,2,2,'#e73519')
  }
  cache.set(key,p.ctx.canvas)
  return p.ctx.canvas
}

export function drawCursor(p:Brush,x:number,y:number) {
  const border='#593b20'
  for(let i=0;i<=7;i++) p.box(x-8+i,y+i,17-i*2,3,border)
  for(let i=0;i<7;i++) {
    p.box(x-7+i,y+1+i,15-i*2,1,'#fffdf0')
    if(i>0 && i<6) p.box(x-6+i,y+1+i,13-i*2,1,i===1?'#fff075':'#ffb316')
  }
}

export function drawRest(p:Brush,x:number,y:number) {
  for(const [i,c] of ['#4b383c','#fff6d8'].entries()){
    p.box(x+i,y-i,5,1,c)
    p.box(x+i,y+4-i,5,1,c)
    for(let j=1;j<=3;j++) p.box(x+4-j+i,y+j-i,1,1,c)
  }
}
