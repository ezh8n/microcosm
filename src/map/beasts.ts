import type { Animal } from '../engine/fauna.ts'
import type { Brush } from './art.ts'

// Sprites face right. Far legs are drawn first and follow the opposite phase.
export function drawAnimal(p:Brush,a:Animal,clock:number,moving:boolean,left:boolean) {
  const g=p.ctx
  const asleep=/휴식|잠/.test(a.action)
  const alarm=/위협|경계|공격|보호/.test(a.action)
  const eating=/약탈|마시기|먹기/.test(a.action)
  const phase=Math.floor(clock/148)%4
  const stride=moving?[0,2,0,-2][phase]:0
  const young=a.age<2
  const bob=moving ? Math.abs(stride)*.5 : Math.sin(clock/340+a.id)>.55?1:0
  const ink='#382626',fur='#96502a',sun='#bf7341',dark='#5c3327',chest='#d69454'
  g.save()
  if(left)g.scale(-1,1)
  if(young)g.scale(.71,.71)
  if(!a.health) {
    p.box(-5,-5,11,5,'#504744');p.box(-4,-7,8,6,'#bbb29b')
    p.box(-2,-4,5,2,'#584942')
    for(let j=0;j<3;j++)p.box(-3+j*3,-6,2,2,'#584942')
    g.restore()
    return
  }
  const foot=(x:number,far:boolean,sign:number)=>{
    const y=far?-2:0
    x+=sign*stride
    p.box(x,y-8,5,9,ink)
    p.box(x+1,y-7,3,6,far?dark:fur)
    p.box(x,y-1,6,2,ink)
    p.box(x+1,y-1,3,1,dark)
    p.box(x+4,y-1,1,1,'#edbd81')
  }
  if(!asleep){foot(-7,true,-1);foot(4,true,1)}
  g.translate(0,asleep?5:-bob)
  if(asleep)g.scale(1,.78)
  p.box(-13,-14,4,5,ink)
  p.box(-12,-13,3,3,fur)
  p.oval(-2,-11,10,8,ink)
  p.box(-10,-15,17,11,ink)
  p.oval(-2,-11,9,7,fur)
  p.oval(2,-14,6,6,ink)
  p.oval(2,-13,6,6,fur)
  p.box(-8,-14,8,9,fur)
  p.box(-8,-16,6,2,sun)
  p.box(-3,-17,6,2,sun)
  p.box(-7,-7,15,3,dark)
  p.box(3,-13,4,7,chest)
  p.box(-9,-12,2,3,sun)
  if(!asleep){foot(-10,false,1);foot(1,false,-1)}
  g.translate(asleep?-1:0,asleep?6:eating?5+(phase%2):alarm?-2:0)
  for(const dx of [3,10]){
    p.oval(dx,-19,3,3,ink)
    p.oval(dx,-19,2,2,sun)
    p.box(dx-1,-20,2,3,dark)
  }
  p.oval(7,-14,7,6,ink)
  p.oval(7,-14,6,5,fur)
  p.box(3,-17,8,2,sun)
  p.box(4,-18,6,1,sun)
  p.box(6,-14,2,asleep?1:3,ink)
  p.box(11,-14,1,asleep?1:2,ink)
  if(!asleep)p.box(6,-14,1,1,'#fff9ce')
  p.box(8,-12,8,5,ink)
  p.box(8,-12,7,4,'#edb36c')
  p.box(12,-13,4,3,ink)
  p.box(13,-13,2,1,'#775756')
  p.box(9,-9,4,1,ink)
  if(alarm){p.box(9,-8,5,3,ink);p.box(10,-8,1,2,'#fff6db');p.box(11,-6,2,1,'#f48371')}
  g.restore()
}
