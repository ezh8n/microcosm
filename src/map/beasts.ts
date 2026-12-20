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
  if(a.species==='dog'){
    // A curled white-tipped tail, cream bib and dark-tipped ears remain visible at 1×.
    const outline='#3c2932',tan=a.id%2?'#cb7643':'#ad6c45',light='#f3af5c',white='#ffefc6'
    const paw=(x:number,y:number,far=false)=>{
      p.box(x,y-6,3,7,outline)
      p.box(x+1,y-5,1,4,far?'#8d5137':tan)
      p.box(x,y-1,4,2,outline)
      p.box(x+1,y-1,2,1,white)
    }
    if(!asleep){paw(-5-stride,-1,true);paw(3+stride,-1,true)}
    g.translate(0,asleep?4:-bob)
    const wag=asleep?3:(a.owner || moving)?phase%3:1
    p.box(-12,-13+wag,4,7,outline);p.box(-11,-11+wag,4,5,outline)
    p.box(-11,-12+wag,2,5,tan);p.box(-10,-9+wag,3,3,light)
    p.box(-14,-15+wag,4,4,outline);p.box(-13,-14+wag,2,3,white)
    if(!asleep){paw(-7+stride,0);paw(1-stride,0)}
    p.box(-8,-11,15,7,outline);p.box(-7,-12,14,9,outline)
    p.box(-7,-10,12,6,tan);p.box(-6,-11,11,2,light)
    p.box(-4,-5,9,1,white);p.box(3,-12,4,7,white)
    g.translate(asleep?-3:0,asleep?6:eating?5+phase%2:alarm?-1:0)
    for(const x of [1,8]){
      p.box(x,-19,2,6,outline);p.box(x,-17,4,4,outline)
      p.box(x+1,-16,2,2,'#d88c74')
    }
    p.box(1,-15,11,7,outline);p.box(2,-16,9,9,outline)
    p.box(2,-14,9,5,tan);p.box(3,-15,7,2,light)
    p.box(7,-14,2,5,white);p.box(5,-13,2,asleep?1:3,outline);p.box(10,-13,1,asleep?1:2,outline)
    if(!asleep)p.box(5,-13,1,1,'#ffffff')
    p.box(7,-11,8,4,outline);p.box(6,-10,7,2,white);p.box(12,-11,3,2,outline)
    if(!asleep && !eating){p.box(9,-8,2,3,'#ae4549');p.box(9,-8,2,2,'#ff826e')}
    if(a.owner){
      p.box(1,-9,7,3,outline);p.box(1,-9,7,2,'#158982');p.box(3,-9,3,1,'#57ece0')
      p.box(5,-7,3,3,outline);p.box(5,-7,2,2,'#ffe65f')
      if(a.action==='놀이'){p.box(5,-24,4,3,'#ed5451');p.box(6,-22,2,2,'#ed5451')}
    }
    if(alarm||/경고/.test(a.action))for(let j=0;j<3;j++)p.box(13+j*2,-16+j,2,2,'#fff39a')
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
