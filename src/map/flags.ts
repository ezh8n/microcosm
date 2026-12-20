import { type Group, groupColor } from '../engine/civic.ts'
import type { Brush } from './art.ts'

export function pennant(p:Brush,group:Group,clock:number,selected:boolean){
  const g=p.ctx,ink='#432f21',gold='#ffc750',shade='#83613e',color=groupColor(group.id)
  const crest=selected?'#fff2a3':'#fff5dc'
  p.shadow(0,3,12,3)
  if(selected) {
    p.oval(0,3,12,4,ink)
    p.oval(0,3,11,3,crest)
    p.oval(0,3,9,2,gold)
  }
  p.box(-2,-30,4,34,ink)
  p.box(-1,-29,1,31,'#f7cf7c')
  p.box(0,-29,1,31,shade)
  p.box(-3,-32,6,5,ink)
  p.box(-2,-31,4,3,gold)
  p.box(-1,-31,2,1,'#fff5ae')
  for(let x=1;x<=18;x++){
    const y=-27+Math.round(Math.sin(x*.28-clock/300+group.id))
    const h=x<=12?13:13-2*(x-12)
    const top=y+Math.floor((13-h)/2)
    p.box(x,top,1,h,ink)
    if(h>=3)p.box(x,top+1,1,h-2,color)
    if(h>6)p.box(x,top+1,1,1,crest)
    if(x>=4&&x<=10){
      const r=3-Math.abs(7-x)
      p.box(x,top+6-r,1,2*r+1,crest)
    }
  }
  const {food,water}=group.store
  if(food+water){
    p.box(-10,-6,14,10,ink)
    p.box(-9,-5,12,8,'#c48949')
    for(const y of [-4,-1,2])p.box(-9,y,12,1,'#865428')
    p.box(-7,-5,1,8,'#f8bf68');p.box(0,-5,1,8,'#f8bf68')
    if(food)p.box(-8,-7,4,3,'#d8432c')
    if(water)p.box(-4,-8,4,4,'#42afd0')
  }
  if(selected){
    g.save()
    g.font='bold 9px Galmuri11, sans-serif'
    const width=Math.ceil(g.measureText(group.name).width/2)+4
    p.box(-width-1,-48,width*2+2,14,ink)
    p.box(-width,-47,width*2,12,'#fff4d3')
    g.fillStyle=ink
    g.textAlign='center'
    g.textBaseline='middle'
    g.fillText(group.name,0,-41)
    g.restore()
  }
}
