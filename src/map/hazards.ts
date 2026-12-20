import { SIZE, type World, type House } from '../engine/types.ts'
import type { Hazard } from '../engine/ecology.ts'
import { hash, type Brush } from './art.ts'
import { TILE } from './land.ts'
export type Layer='danger'|'flood'|'memory'|'escape'|'habitat'

export function terrainEffects(p:Brush,w:World,clock:number,layers:Set<Layer>,bounds:number[],detail:boolean) {
  if(!w.env.incidents.length) return
  const kinds=new Map<number,Hazard>()
  for(const h of w.env.incidents) if(h.ended===null) kinds.set(h.id,h.kind)
  const {danger,source,blocked,pollution,scar}=w.env
  const [left,top,right,bottom]=bounds
  const frame=Math.floor(clock/140)
  for(let j=top;j<bottom;j++) for(let i=left;i<right;i++){
    const t=j*SIZE+i,l=danger[t]
    if(!l&&!pollution[t]&&!scar[t]) continue
    const h=kinds.get(source[t]),r=hash(i,j),x=i*TILE,y=j*TILE
    if(scar[t]>25){
      p.box(x,y,16,16,'#613d284c')
      p.box(x+3,y+9,10,4,'#694029')
      p.box(x+3,y+9,9,1,'#c48348')
      p.box(x+10,y+10,3,2,'#efc379')
    }
    if(pollution[t]) {
      p.box(x,y,16,16,'#879026b0')
      for(let k=0;k<3;k++)p.box(x+2+k*4,y+10-(frame+k*2)%8,2,2,'#eef576')
    }
    if(!l) continue
    if(h==='flood'){
      p.box(x,y,16,16,l>48?'#2582b9cf':'#3cabe390')
      p.box(x+(r+frame)%10,y+4+r%8,5,1,'#aff4ed')
    } else if(h==='fire') {
      p.box(x,y,16,16,'#b33f206e')
      if(detail&&r%4!==0) {
        const v=(frame+r)%4
        p.box(x+2,y+1,11,10,'#b9321b')
        p.box(x+4,y-6-v,5,11,'#f25216')
        p.box(x+6+v,y-10-v,2,6,'#ff9d22')
        p.box(x+3,y+2-v,9,8,'#ff9d22')
        p.box(x+5,y-v,4,8,'#ffed73')
        const s=(r+frame)%16
        p.oval(x+6+s,y-12-s,3+(s>>2),4,'#45383977')
      }
    } else if(h==='quake'){
      if(r%4===0||blocked[t]){
        for(let k=0;k<8;k++) p.box(x+3+(k<4?k:8-k),y+k*2,blocked[t]?4:2,2,'#49392b')
        if(blocked[t]){p.oval(x+8,y+8,6,4,'#5b5046');p.oval(x+6,y+6,4,2,'#bab3a2')}
      }
    } else if(h==='typhoon'){
      p.box(x,y,16,16,'#2038474c')
      if(r%6===0){
        const a=(r+Math.floor(clock/25))%36-16
        p.box(x+a,y-6,23,1,'#c5f4f6c7')
        p.box(x+a+8,y-9,8,1,'#ffffffcb')
        p.box(x+a+19,y-8,4,3,'#c5f4f699')
      }
    } else if(h==='drought') {
      p.box(x,y,16,16,'#da942b66')
      if(r%7===0){p.box(x+4,y+6,7,1,'#915327');p.box(x+9,y+7,2,3,'#915327')}
    } else {
      p.box(x,y,16,16,'#cbebff80')
      p.box(x+(r%15),y+(r+frame)%15,2,2,'#ffffff')
    }
    if(layers.has('danger'))p.box(x,y,16,16, l>60?'#ed253197':l>30?'#f06d1686':'#ffd42960')
    if(layers.has('flood')&&h==='flood')p.box(x,y,16,16,'#009beec9')
    if(blocked[t]&&detail&&layers.has('danger')){
      p.box(x+1,y+4,14,7,'#622d25')
      p.box(x+3,y+6,10,3,'#ffde84')
    }
  }
}

export function damagedHouse(p:Brush,house:House,x:number,y:number) {
  const v=house.integrity??100
  if(v>=100)return
  if(v<=25) {
    p.shadow(x,y,22,6)
    for(let i=0;i<9;i++){
      const dx=x-20+5*i, dy=y-(hash(i,house.id)%9)
      p.box(dx,dy-6,7,7,'#69422d')
      p.box(dx+1,dy-5,5,4,i%2?'#be6942':'#9e8b76')
    }
    p.box(x-16,y-22,4,19,'#78482e')
    p.box(x+12,y-15,4,12,'#78482e')
  }
  p.box(x-14,y-32,28,5,'#412c26')
  p.box(x-13,y-31,26,3,'#9f4335')
  p.box(x-13,y-31,26*v/100,3,'#a8d484')
}
export function riskTraces(p:Brush,w:World,layers:Set<Layer>,selected:number|null) {
  if(!layers.has('memory')&&!layers.has('escape'))return
  const g=p.ctx
  g.save()
  for(const a of w.residents) {
    if(!a.health)continue
    if(layers.has('memory')) for(const m of a.safety.scars) {
      const x=m.x*TILE+8,y=m.y*TILE+8
      p.oval(x,y,10,10,a.id===selected?'#dc322dcd':'#ad284440')
      p.box(x-1,y-6,3,6,'#ffe5ab')
      p.box(x-1,y+2,3,2,'#ffe5ab')
    }
    if(layers.has('escape')&&a.safety.goal!==null&&w.tick-a.safety.at<96){
      const t=a.safety.goal,x=(t%SIZE)*TILE+8,y=Math.floor(t/SIZE)*TILE+8
      g.strokeStyle='#194740';g.setLineDash([4,3]);g.lineWidth=2
      g.beginPath();g.moveTo(a.x*TILE+8,a.y*TILE+8);g.lineTo(x,y);g.stroke()
      p.oval(x,y,6,6,'#155749');p.box(x-1,y-4,3,9,'#d7ff98');p.box(x-4,y-1,9,3,'#d7ff98')
    }
  }
  g.restore()
}
