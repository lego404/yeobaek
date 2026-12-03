import * as THREE from 'three'

const WIDTH = 3.4
const HEIGHT = 4.65
export const PAPER_W = 680
export const PAPER_H = 930
export const TEXT_SIZE = 42
export const LINE = 48
const font = TEXT_SIZE + 'px "Nanum Pen Script"'
const ink = '#303425'

export function wrap(ctx, body, width) {
  ctx.font = font
  const lines = []
  for (const paragraph of body.split('\n')) {
    let line = ''
    for (const char of paragraph) {
      if (line && ctx.measureText(line + char).width > width) {
        lines.push(line)
        line = ''
      }
      line += char
    }
    lines.push(line)
  }
  return lines
}

function sheetTexture(cover) {
  const surface = document.createElement('canvas')
  surface.width = PAPER_W
  surface.height = PAPER_H
  const ctx = surface.getContext('2d')
  const data = ctx.createImageData(PAPER_W, PAPER_H)
  const base = cover ? [56, 57, 49] : [245, 237, 209]
  for (let i = 0; i < data.data.length; i += 4) {
    const x = i / 4 % PAPER_W
    const grain = (Math.random() - .5) * (cover ? 26 : 16)
    const light = 8 * Math.sin(Math.PI * x / PAPER_W) - 9
    for (let c = 0; c < 3; c++) data.data[i + c] = base[c] + grain + light
    data.data[i + 3] = 255
  }
  ctx.putImageData(data, 0, 0)
  return surface
}

export function createBook(host, click) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(2, devicePixelRatio))
  host.append(renderer.domElement)
  const scene = new THREE.Scene()
  const camera = new THREE.OrthographicCamera()
  camera.position.z = 12
  const group = new THREE.Group()
  scene.add(group)
  const paper = sheetTexture(false)
  const cover = sheetTexture(true)
  const coverCtx = cover.getContext('2d')
  coverCtx.fillStyle = '#d5c9a5'
  coverCtx.font = '58px Georgia, serif'
  coverCtx.fillText('여 백', 110, 325)
  coverCtx.font = '17px Georgia, serif'
  coverCtx.fillText('Y E O B A E K', 113, 363)
  coverCtx.strokeStyle = '#b9a77c77'
  coverCtx.strokeRect(45, 42, 590, 845)
  const coverTex = new THREE.CanvasTexture(cover)
  coverTex.colorSpace = THREE.SRGBColorSpace

  function makeSurface(side) {
    const geometry = new THREE.PlaneGeometry(WIDTH, HEIGHT, 36, 1)
    const plane = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
    const canvas = document.createElement('canvas')
    canvas.width = PAPER_W
    canvas.height = PAPER_H
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    plane.material.map = texture
    group.add(plane)
    return { side, plane, texture, ctx: canvas.getContext('2d') }
  }

  const left = makeSurface(-1)
  const right = makeSurface(1)
  const turning = makeSurface(1)
  const jacket = new THREE.Mesh(new THREE.BoxGeometry(WIDTH+.13, HEIGHT+.12, .095),
    new THREE.MeshBasicMaterial({ map: coverTex }))
  group.add(jacket)
  const back = new THREE.Mesh(new THREE.BoxGeometry(WIDTH*2+.16, HEIGHT+.16, .1),
    new THREE.MeshBasicMaterial({color:0x414139}))
  group.add(back)
  const tabs = [0xd9c9a5,0x9e987c].map((color,index)=>{
    const shape = new THREE.Shape()
    shape.moveTo(0,0)
    shape.lineTo(.27,.1)
    shape.lineTo(.27,.68)
    shape.lineTo(0,.68)
    shape.closePath()
    const tab = new THREE.Mesh(new THREE.ShapeGeometry(shape),new THREE.MeshBasicMaterial({color}))
    tab.position.set(0,-.68-index*.78,-.03)
    group.add(tab)
    return tab
  })
  const edges = []
  for (const side of [-1, 1]) {
    for (let layer = 0; layer < 8; layer++) {
      const edge = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH-.015, HEIGHT-.008),
        new THREE.MeshBasicMaterial({color: layer % 2 ? 0xc3b591 : 0xe0d3ae}))
      edge.userData.side = side
      edge.userData.layer = layer
      group.add(edge)
      edges.push(edge)
    }
  }
  const shade = document.createElement('canvas')
  shade.width = shade.height = 128
  const shadowCtx = shade.getContext('2d')
  const gradient = shadowCtx.createRadialGradient(64,64,24,64,64,64)
  gradient.addColorStop(0,'#000c')
  gradient.addColorStop(1,'#0000')
  shadowCtx.fillStyle = gradient
  shadowCtx.fillRect(0,0,128,128)
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({
    map:new THREE.CanvasTexture(shade), transparent:true, depthWrite:false
  }))
  shadow.position.set(.11,-.15,-.9)
  scene.add(shadow)

  let state, mobile, scale, animation = null
  const narrow = matchMedia('(max-width: 680px)')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const ray = new THREE.Raycaster()

  function draw(surface, page) {
    const { ctx, side } = surface
    ctx.drawImage(paper,0,0)
    const binding = ctx.createLinearGradient(0,0,PAPER_W,0)
    binding.addColorStop(side === 1 ? 0 : 1,'#51452665')
    binding.addColorStop(side === 1 ? .12 : .88,'#51452600')
    ctx.fillStyle = binding
    ctx.fillRect(0,0,PAPER_W,PAPER_H)
    ctx.fillStyle = '#665e47'
    ctx.font = '19px Georgia'
    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = side === 1 ? 'right' : 'left'
    ctx.fillText(String(page+1).padStart(2,'0'),side===1 ? 630 : 50,896)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillStyle = ink
    for (const note of state.notes) {
      if (note.page !== page || note.id === state.editing) continue
      const x = note.x*PAPER_W
      const y = note.y*PAPER_H
      const lines = wrap(ctx,note.body,PAPER_W-x-25)
      ctx.save()
      ctx.beginPath()
      ctx.rect(0,0,PAPER_W-20,PAPER_H-62)
      ctx.clip()
      lines.forEach((line,i)=>ctx.fillText(line,x,y+i*LINE))
      ctx.restore()
    }
    for (const stroke of state.strokes ?? []) {
      if (stroke.page !== page) continue
      const [first, ...rest] = stroke.points
      ctx.beginPath()
      ctx.moveTo(first[0]*PAPER_W,first[1]*PAPER_H)
      if (!rest.length) ctx.lineTo(first[0]*PAPER_W+.01,first[1]*PAPER_H)
      for (const [x,y] of rest) ctx.lineTo(x*PAPER_W,y*PAPER_H)
      ctx.strokeStyle=ink
      ctx.lineWidth=3.5
      ctx.lineCap='round'
      ctx.lineJoin='round'
      ctx.stroke()
    }
    surface.texture.needsUpdate = true
  }

  function curve(surface, phase=0, flip=false) {
    const positions = surface.plane.geometry.attributes.position
    const uvs = surface.plane.geometry.attributes.uv
    for(let i=0;i<positions.count;i++) {
      const u=uvs.getX(i)
      const v=uvs.getY(i)
      const d=surface.side===1 ? u : 1-u
      const angle = flip ? phase + Math.sin(Math.PI*phase)*.15*d : 0
      const hinge = mobile ? -surface.side*WIDTH/2 : 0
      const x=hinge+surface.side*d*WIDTH*Math.cos(Math.PI*angle)
      const curl=d*WIDTH*Math.sin(Math.PI*angle)
      const z=.1*Math.sin(Math.PI*d)+.22*Math.exp(-d*8)+curl
      positions.setXYZ(i,x,(v-.5)*HEIGHT-(1-v)*.045*Math.sin(Math.PI*d),z)
    }
    positions.needsUpdate=true
    surface.plane.geometry.computeBoundingSphere()
  }

  function render() { renderer.render(scene,camera) }

  function layout() {
    const {clientWidth:w, clientHeight:h}=host
    if (!w || !h || !state) return
    mobile=narrow.matches
    const wide=state.open&&!mobile
    scale=Math.min(w*(wide?.86:.82)/(wide?WIDTH*2:WIDTH), h*.87/HEIGHT)
    camera.left=-w/(2*scale)
    camera.right=w/(2*scale)
    camera.top=h/(2*scale)
    camera.bottom=-h/(2*scale)
    camera.near=.01
    camera.far=50
    camera.updateProjectionMatrix()
    renderer.setSize(w,h)
    refresh()
  }

  function refresh() {
    if (!state) return
    const first=mobile ? state.page : state.page-state.page%2
    const open=state.open
    left.plane.visible=open&&!mobile
    right.plane.visible=open
    jacket.visible=!open
    back.visible=open
    back.scale.x=mobile ? .51 : 1
    back.position.z=-.15
    for (const tab of tabs) tab.position.x=(open&&!mobile ? WIDTH : WIDTH/2)-.025
    jacket.position.set(0,0,.01)
    jacket.rotation.set(0,0,.022)
    shadow.scale.set(open&&!mobile ? 9.1 : 5,6.5,1)
    for (const edge of edges) {
      const {side,layer}=edge.userData
      edge.visible=open&&(!mobile||side===1)
      edge.position.set((mobile?0:side*WIDTH/2)+side*(7-layer)*.008,-(7-layer)*.009,-.09+layer*.01)
    }
    if (open) {
      curve(left)
      curve(right)
      if (!mobile) draw(left,first)
      draw(right,mobile ? first : first+1)
    }
    render()
  }

  function animate(direction, page, finish, coverFlip=false) {
    if (animation) return
    if (reduced.matches) { finish(); return }
    turning.side=direction
    if (coverFlip) turning.plane.material.map=coverTex
    else { turning.plane.material.map=turning.texture; draw(turning,page) }
    turning.plane.visible=true
    const start=performance.now()
    animation=requestAnimationFrame(function frame(now) {
      const t=Math.min(1,(now-start)/540)
      if (t===1) {
        animation=null
        turning.plane.visible=false
        turning.plane.material.map=turning.texture
        finish()
        return
      }
      curve(turning,t*t*(3-2*t),true)
      turning.plane.position.z=.065
      render()
      animation=requestAnimationFrame(frame)
    })
  }
  turning.plane.visible=false

  function paperPoint(event) {
    if (!state.open||animation) return null
    const rect=host.getBoundingClientRect()
    ray.setFromCamera(new THREE.Vector2(
      (event.clientX-rect.left)/rect.width*2-1,
      1-(event.clientY-rect.top)/rect.height*2
    ),camera)
    const hit=ray.intersectObjects(mobile?[right.plane]:[left.plane,right.plane])[0]
    if (!hit) return
    const first=mobile?state.page:state.page-state.page%2
    return {page:first+Number(!mobile&&hit.object===right.plane),x:hit.uv.x,y:1-hit.uv.y}
  }
  host.addEventListener('pointerup',event=>{
    if (event.button!==0 || state.drawMode) return
    const point=paperPoint(event)
    if (point) click(point.page,point.x,point.y)
  })
  new ResizeObserver(layout).observe(host)
  document.fonts.ready.then(refresh)
  return {
    update(next) {
      const resize=state?.open!==next.open || !scale
      state=next
      if (resize) layout()
      else refresh()
    },
    animate,
    paperPoint,
    step:()=>mobile?1:2,
    position(note) {
      const rightPage=mobile||note.page%2===1
      const x=mobile?(note.x-.5)*WIDTH:(note.x+(rightPage?0:-1))*WIDTH
      return {
        x:host.clientWidth/2+x*scale,
        y:host.clientHeight/2+(note.y-.5)*HEIGHT*scale,
        scale:WIDTH*scale/PAPER_W
      }
    }
  }
}
