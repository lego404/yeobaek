export function installDrawing({host,book,readState,blocked,stopWriting,saveLocal,refresh}) {
  const mode=document.getElementById('writing-mode')
  const typing=document.getElementById('typing-mode')
  const drawing=document.getElementById('drawing-mode')
  const undo=document.getElementById('undo-stroke')
  let active=null
  let frame=null

  function visible(stroke) {
    const {page}=readState()
    return book.step()===1 ? stroke.page===page : Math.floor(stroke.page/2)===Math.floor(page/2)
  }

  function finish() {
    if (!active) return
    const {pointerId}=active
    active=null
    if (host.hasPointerCapture(pointerId)) host.releasePointerCapture(pointerId)
    saveLocal()
    refresh()
  }

  function setMode(enabled) {
    finish()
    stopWriting()
    readState().drawMode=enabled
    refresh()
  }

  typing.onclick=()=>setMode(false)
  drawing.onclick=()=>setMode(true)
  undo.onclick=()=>{
    const {strokes}=readState()
    const index=strokes.findLastIndex(visible)
    if (index<0) return
    strokes.splice(index,1)
    saveLocal()
    refresh()
  }

  function coordinates({x,y}) {
    return [Math.round(x*4096)/4096,Math.round(y*4096)/4096]
  }

  host.addEventListener('pointerdown',event=>{
    const state=readState()
    if (!state.drawMode||blocked()||active||!event.isPrimary||event.button!==0) return
    const point=book.paperPoint(event)
    if (!point) return
    event.preventDefault()
    host.setPointerCapture(event.pointerId)
    const stroke={page:point.page,points:[coordinates(point)]}
    state.strokes.push(stroke)
    active={pointerId:event.pointerId,stroke}
    refresh()
  })

  host.addEventListener('pointermove',event=>{
    if (active?.pointerId!==event.pointerId) return
    const {stroke}=active
    const samples=event.getCoalescedEvents?.()
    for (const sample of samples?.length ? samples : [event]) {
      const point=book.paperPoint(sample)
      if (point?.page!==stroke.page) {
        finish()
        return
      }
      const next=coordinates(point)
      const last=stroke.points.at(-1)
      if (Math.hypot(next[0]-last[0],next[1]-last[1])>=1/1024) stroke.points.push(next)
    }
    if (frame===null) frame=requestAnimationFrame(()=>{
      frame=null
      book.update(readState())
    })
  })

  for (const type of ['pointerup','pointercancel','lostpointercapture']) {
    host.addEventListener(type,event=>{
      if (active?.pointerId===event.pointerId) finish()
    })
  }

  return {
    finish,
    refresh() {
      const state=readState()
      const enabled=Boolean(state.drawMode)
      host.classList.toggle('drawing',state.open&&enabled)
      mode.hidden=!state.open
      typing.setAttribute('aria-pressed',String(!enabled))
      drawing.setAttribute('aria-pressed',String(enabled))
      undo.hidden=!enabled
      undo.disabled=blocked()||Boolean(active)||!state.strokes.some(visible)
      if (state.open&&enabled) document.getElementById('hint').textContent='종이 위에 손가락이나 펜으로 쓰기'
    }
  }
}
