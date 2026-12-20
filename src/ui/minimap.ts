import { SIZE, type World, type Point } from '../engine/types.ts'
import type { WorldMap } from '../map/index.ts'
import { byId } from './shell.ts'

const colors = ['#5dbcd0','#a9ce66','#48814c','#3f9ec7','#989578','#fce398','#ad7442']

export class Minimap {
  map: WorldMap
  canvas = byId<HTMLCanvasElement>('mini')
  box = byId('viewport')
  terrain = document.createElement('canvas')
  constructor(map: WorldMap, onPan: () => void) {
    this.map = map
    this.terrain.width = this.terrain.height = SIZE
    this.canvas.onclick = e => {
      onPan()
      map.center(e.offsetX / this.canvas.clientWidth * SIZE, e.offsetY / this.canvas.clientHeight * SIZE)
    }
    let previous = ''
    const refresh = () => {
      const {x, y, width, height} = map.view
      const s = this.canvas.clientWidth / SIZE
      const css = `width:${width*s}px;height:${height*s}px;left:${(x-width/2)*s+this.canvas.offsetLeft}px;top:${(y-height/2)*s+this.canvas.offsetTop}px`
      if (previous !== css) this.box.style.cssText = previous = css
      requestAnimationFrame(refresh)
    }
    requestAnimationFrame(refresh)
  }
  draw(world: World, selected: number, reset: boolean, animal?:Point) {
    if (reset) {
      const g = this.terrain.getContext('2d')!
      world.terrain.forEach((kind, i) => {
        g.fillStyle = colors[kind]
        g.fillRect(i % SIZE, Math.floor(i / SIZE), 1, 1)
      })
    }
    const g = this.canvas.getContext('2d')!
    g.drawImage(this.terrain, 0, 0)
    for (const p of world.residents) {
      if (!p.health) continue
      g.fillStyle = '#552e28'
      g.fillRect(p.x - 1,p.y - 1,3,3)
    }
    for (const a of world.fauna.animals) {
      if (!a.health) continue
      g.fillStyle=a.species==='bear'?'#983e1b':a.owner?'#ba172e':'#05656b'
      g.fillRect(a.x-2,a.y-2,4,4)
    }
    const focus = animal ?? world.residents[selected-1]
    g.fillStyle = '#fff7a8'
    g.fillRect(focus.x - 3,focus.y - 3,6,6)
  }
}
