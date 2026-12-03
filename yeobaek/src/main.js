import { installDrawing } from './drawing.js'
import '@fontsource/nanum-pen-script'
import { createClient } from '@supabase/supabase-js'
import { createBook, wrap, PAPER_W, PAPER_H, LINE, TEXT_SIZE } from './book.js'
import './style.css'

const $ = id => document.getElementById(id)
const input = $('ink')
const dialog = $('login')
const measure = document.createElement('canvas').getContext('2d')
const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } = import.meta.env
const client = url && key ? createClient(url,key) : null
let user = null
let identity = 'guest'
let state = { open:false, page:0, notes:[], editing:null }
let draft = null
let moving = false
let timer
let pending = {}
let queue = Promise.resolve()
let accessVersion = 0
let loading = false
let storageFailed = false
let book
let drawing

function read(name, fallback) {
  try { return JSON.parse(localStorage.getItem('yeobaek:'+identity+':'+name)) ?? fallback }
  catch { return fallback }
}

function saveLocal() {
  try {
    const saved = user ? {page:state.page,pending} : {page:state.page,notes:state.notes}
    saved.strokes=state.strokes
    localStorage.setItem('yeobaek:'+identity+':data',JSON.stringify(saved))
    storageFailed = false
  } catch {
    storageFailed = true
    $('status').textContent = '이 브라우저에 저장할 수 없어요'
  }
}

function sync() {
  clearTimeout(timer)
  const owner = user?.id
  if (!owner || !Object.keys(pending).length) return
  const batch = {...pending}
  const version = accessVersion
  queue = queue.catch(()=>{}).then(async ()=>{
    if (version!==accessVersion) return
    for (const [id,change] of Object.entries(batch)) {
      if (version!==accessVersion) return
      if (pending[id]!==change) continue
      const result = change.note
        ? await client.from('diary_notes').upsert({...change.note,owner_id:owner})
        : await client.from('diary_notes').delete().eq('id',id).eq('owner_id',owner)
      if (version!==accessVersion) return
      if (result.error) {
        $('status').textContent = '서버 저장 실패 · 연결 후 다시 시도해요'
        return
      }
      if (pending[id]===change) delete pending[id]
      saveLocal()
    }
    if (!Object.keys(pending).length) $('status').textContent = '계정에 저장됨'
  }).catch(()=>{
    if (version===accessVersion) $('status').textContent = '서버 저장 실패 · 연결 후 다시 시도해요'
  })
}

function resizeInput() {
  if (!draft) return
  const pose = book.position(draft)
  const width = PAPER_W*(1-draft.x)-25
  const lines = wrap(measure,input.value,width)
  const height = Math.min(Math.max(LINE,lines.length*LINE+5), PAPER_H*(1-draft.y)-60)
  Object.assign(input.style,{
    left:pose.x+'px',top:pose.y+'px',
    width:width*pose.scale+'px',height:height*pose.scale+'px',
    fontSize:TEXT_SIZE*pose.scale+'px',lineHeight:LINE*pose.scale+'px'
  })
  $('erase').style.left=Math.min(pose.x,$('desk').clientWidth-70)+'px'
  $('erase').style.top=Math.max(0,pose.y-31)+'px'
}

function refresh() {
  book.update(state)
  const shown = state.page-state.page%2
  $('folio').textContent = book.step()===1 ? String(state.page+1) : (shown+1)+' – '+(shown+2)
  for (const id of ['close','prev','folio','next']) $(id).hidden=!state.open
  $('prev').disabled=moving||state.page<book.step()
  $('next').disabled=moving
  $('close').disabled=moving
  $('open').hidden=state.open
  $('hint').textContent=state.open?'종이를 눌러 글 쓰기':'표지를 눌러 펼치기'
  resizeInput()
  drawing?.refresh()
}

function commit(note, remove=false) {
  state.notes = state.notes.filter(old=>old.id!==note.id)
  if (!remove) state.notes.push(note)
  if (user) pending[note.id]={note:remove?null:note}
  $('status').textContent=user?'저장 중…':'이 브라우저에 저장됨'
  saveLocal()
  if (user) {
    clearTimeout(timer)
    timer=setTimeout(sync,650)
  }
}

function stopWriting() {
  if (!draft) return
  const empty = !input.value.trim()
  if (empty && state.notes.some(note=>note.id===draft.id)) commit(draft,true)
  draft=null
  state.editing=null
  input.hidden=true
  $('erase').hidden=true
  refresh()
}

function writeAt(page,x,y) {
  if (moving || loading) return
  if (draft) stopWriting()
  const hit=[...state.notes].reverse().find(note=>{
    if (note.page!==page || x<note.x-.015 || y<note.y-.015) return false
    const lines=wrap(measure,note.body,PAPER_W*(1-note.x)-25)
    const row=Math.max(0,Math.floor((y-note.y)*PAPER_H/LINE))
    return row<lines.length && (x-note.x)*PAPER_W<=measure.measureText(lines[row]).width+15
  })
  const id = crypto.randomUUID()
  draft=hit ? {...hit} : {
    id,page,x:Math.max(.045,Math.min(.85,x)),
    y:Math.max(.04,Math.min(.875,y)),body:''
  }
  state.editing=draft.id
  input.value=draft.body
  input.hidden=false
  $('erase').hidden=!hit
  refresh()
  input.focus({preventScroll:true})
  input.setSelectionRange(input.value.length,input.value.length)
}

function loadLocal() {
  const saved=read('data',{})
  state={open:false,page:saved.page??0,notes:saved.notes??[],strokes:saved.strokes??[],editing:null}
  pending=saved.pending??{}
  if(user) state.notes=Object.values(pending).flatMap(change=>change.note ? [change.note] : [])
  $('status').textContent=user ? '계정 기록 불러오는 중…' : '체험 모드 · 이 브라우저에 저장'
  refresh()
}

try { book=createBook($('scene'),writeAt) }
catch (error) {
  $('open').hidden=true
  $('hint').textContent='3D 노트를 열려면 WebGL을 지원하는 브라우저가 필요해요.'
  throw error
}
drawing=installDrawing({host:$('scene'),book,readState:()=>state,blocked:()=>moving||loading,stopWriting,saveLocal,refresh})
loadLocal()

$('open').onclick=()=>{
  moving=true
  state.open=true
  refresh()
  book.animate(1,0,()=>{ moving=false; refresh() },true)
}
$('close').onclick=()=>{
  drawing.finish()
  stopWriting()
  state.open=false
  refresh()
}
function turn(direction) {
  if (moving) return
  const step=book.step()
  const current=step===1?state.page:state.page-state.page%2
  const target=current+direction*step
  if (target<0) return
  drawing.finish()
  stopWriting()
  moving=true
  refresh()
  const page=current+Number(step===2&&direction>0)
  book.animate(step===1?1:direction,page,()=>{
    state.page=target
    moving=false
    saveLocal()
    refresh()
  })
}
$('prev').onclick=()=>turn(-1)
$('next').onclick=()=>turn(1)
input.addEventListener('input',()=>{
  if (!draft) return
  draft.body=input.value
  commit({...draft})
  $('erase').hidden=!input.value
  resizeInput()
})
input.addEventListener('keydown',event=>{
  if (event.key==='Escape'&&!event.isComposing) stopWriting()
})
$('erase').addEventListener('pointerdown',event=>event.preventDefault())
$('erase').onclick=()=>{
  if (!draft) return
  commit(draft,true)
  stopWriting()
}
window.addEventListener('resize',()=>requestAnimationFrame(refresh))
window.addEventListener('online',sync)
window.addEventListener('pagehide',()=>{if(!storageFailed) saveLocal()})

$('account').onclick=()=>{
  stopWriting()
  $('authInfo').textContent=user ? user.email : client
    ? '이메일로 로그인 링크를 보내드려요.'
    : '체험 모드예요. Supabase를 연결하면 이메일로 로그인할 수 있어요.'
  $('email').hidden=$('send').hidden=$('auth').querySelector('label').hidden=Boolean(user)||!client
  $('signout').hidden=!user
  dialog.showModal()
}

document.querySelector('.dismiss').onclick=()=>dialog.close()
$('auth').onsubmit=async event=>{
  event.preventDefault()
  if (!client || user) return
  $('send').disabled=true
  try {
    const { error }=await client.auth.signInWithOtp({
      email:$('email').value,
      options:{emailRedirectTo:location.origin+location.pathname}
    })
    $('authInfo').textContent=error ? '로그인 링크를 보내지 못했어요. 다시 시도해 주세요.' : '이메일에서 로그인 링크를 열어 주세요.'
  } finally { $('send').disabled=false }
}
$('signout').onclick=async ()=>{
  sync()
  await queue
  const { error }=await client.auth.signOut()
  if (error) { $('authInfo').textContent='로그아웃에 실패했어요. 다시 시도해 주세요.'; return }
  dialog.close()
}

async function changeAccount(nextUser) {
  const nextId=nextUser?.id??'guest'
  if (identity===nextId) return
  drawing.finish()
  stopWriting()
  clearTimeout(timer)
  accessVersion++
  const version=accessVersion
  user=nextUser
  identity=nextId
  loading=Boolean(user)
  $('account').textContent=user?'내 계정':'로그인'
  loadLocal()
  if (!user) return
  const remote=[]
  for(let offset=0;;offset+=500) {
    const {data,error}=await client.from('diary_notes').select('id,page,x,y,body')
      .eq('owner_id',nextId).order('id').range(offset,offset+499)
    if(version!==accessVersion) return
    if(error) {
      loading=false
      $('status').textContent='서버 기록을 불러오지 못했어요'
      sync()
      return
    }
    remote.push(...data)
    if(data.length<500) break
  }
  const merged=new Map(remote.map(note=>[note.id,note]))
  for(const [id,change] of Object.entries(pending)) {
    if(change.note) merged.set(id,change.note)
    else merged.delete(id)
  }
  state.notes=[...merged.values()]
  loading=false
  saveLocal()
  refresh()
  if(Object.keys(pending).length) sync()
  else $('status').textContent='계정에 저장됨'
}
if(client) client.auth.onAuthStateChange((event,session)=>{
  setTimeout(()=>changeAccount(session?.user??null),0)
})

