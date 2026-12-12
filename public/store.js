import {fresh,validateWorkspace,asMap,readFiles,preview} from './model.js'
import {esc,icon,button,plain} from './view.js'

export const $ = selector => document.querySelector(selector)
export const dialog = $('#modal')
export const actions = {}
export const db = {cards:[], byId:new Map(), revision:'', pending:false, error:''}
const history = [], future = []
let timer, submit

export function notify(text) {
  const box = $('#notice')
  box.hidden = false
  box.textContent = text
  clearTimeout(timer)
  timer = setTimeout(() => {box.hidden = true}, 3300)
}

export function popup(title,body,accept,callback,large=false) {
  dialog.className = large ? 'large' : ''
  dialog.innerHTML = `<form><div class="panel-head"><h2>${esc(title)}</h2>${button('cancel','close','关闭','type="button"')}</div>
    <div class="content scroll">${body}</div>
    ${accept?`<footer><button type="button" class="line" data-do="cancel">取消</button><button class="gold" id="accept">${accept}</button></footer>`:''}</form>`
  submit = callback
  if (!dialog.open) dialog.showModal()
  dialog.querySelector('[autofocus]')?.focus()
}
actions.cancel = () => dialog.close()
dialog.addEventListener('submit', event => {
  event.preventDefault()
  try {
    if (!submit || submit(new FormData(event.target)) !== false) dialog.close()
  } catch (e) {
    let message = dialog.querySelector('[role=alert]')
    if (!message) {
      message = document.createElement('p')
      message.className = 'error form-error'
      message.setAttribute('role','alert')
      dialog.querySelector('footer').before(message)
    }
    message.textContent = e.message
  }
})

export async function api(path,body,binary=false) {
  const response = await fetch(path, body === undefined ? {} : {method:'POST',body})
  if (!response.ok) {
    const message = await response.text()
    throw new Error(message.startsWith('"') ? JSON.parse(message) : '本地服务无法完成操作')
  }
  return binary ? response.blob() : response.json()
}

export async function start() {
  const [library,saved] = await Promise.all([api('/library/cards.json'),api('/api/state')])
  const counts = {}
  const poolIndex = new Map()
  for (const c of library.cards) {
    if (!poolIndex.has(c.pool)) poolIndex.set(c.pool,poolIndex.size)
    counts[c.pool] = (counts[c.pool] || 0) + 1
    c.position = counts[c.pool] * 16 + poolIndex.get(c.pool)
    c.search = [c.id,...c.faces.flatMap(f => [f.name,plain(f.text),...f.tips.map(t => plain(t[0]))])].join(' ').toLowerCase()
    db.byId.set(c.id,c)
  }
  db.cards = library.cards
  db.state = saved.state ?? fresh(db.cards)
  db.revision = saved.revision
  validateWorkspace(db.state,db.cards)
  $('#version').textContent = library.version
  refresh()
}

function status() {
  const el = $('#save')
  el.classList.toggle('error',!!db.error)
  el.title = db.error
  el.innerHTML = db.error ? '未保存 · 重试' : db.pending ? '保存中…' : icon('check') + '已保存到本地'
}

async function persist() {
  if (db.pending) return
  db.pending = true
  db.error = ''
  status()
  try {
    // 连续标注时串行写入，合并等待中的快照。
    let snapshot
    do {
      snapshot = db.state
      const body = JSON.stringify({revision:db.revision,state:snapshot})
      const result = await api('/api/state',body)
      db.revision = result.revision
    } while (snapshot !== db.state)
  } catch (e) {
    db.error = e.message
    notify('保存失败 · ' + db.error)
  } finally {
    db.pending = false
    status()
  }
}
$('#save').onclick = () => { if (db.error) persist() }
window.addEventListener('beforeunload', e => {
  if (db.pending || db.error) {e.preventDefault(); e.returnValue = true}
})

function refresh() {
  db.tags = asMap(db.state.tags)
  db.count = new Map(db.state.tags.map(t => [t.id,0]))
  for (const ids of Object.values(db.state.links)) for (const id of ids) db.count.set(id,db.count.get(id)+1)
  $('[data-do=undo]').disabled = !history.length
  $('[data-do=redo]').disabled = !future.length
  status()
  db.render()
}

function swap(next,stack) {
  validateWorkspace(next,db.cards)
  stack.push(db.state)
  if (stack.length > 80) stack.shift()
  next.nextId = Math.max(db.state.nextId,next.nextId)
  db.state = next
  persist()
  refresh()
}
export function change(update,message) {
  const data = structuredClone(db.state)
  update(data)
  future.length = 0
  swap(data,history)
  if (message) notify(message)
}
actions.undo = () => { if (history.length) {swap(history.pop(),future); notify('已撤销')} }
actions.redo = () => { if (future.length) {swap(future.pop(),history); notify('已重做')} }

function download(blob,name) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href),10000)
}
actions.export = () => {
  const rows = [
    ['zip','stack','模组数据包','tags.json 和 card-tags.json'],
    ['xlsx','file','标签定义表','Excel · 含类别与下拉选项'],
    ['tags','tag','标签定义','JSON · ' + db.tags.size + ' 个标签'],
    ['links','cards','卡牌标注','JSON · ' + db.cards.length + ' 张卡牌']
  ]
  popup('导出文件',rows.map(([id,s,title,hint]) => `<button type="button" class="download" data-do="download" data-file="${id}">${icon(s)}<span>${title}<small>${hint}</small></span>${icon('download')}</button>`).join(''))
}
actions.download = async el => {
  const key = el.dataset.file
  const names = {zip:'RandomerSpire.zip',xlsx:'tags.xlsx',tags:'tags.json',links:'card-tags.json'}
  const blob = ['zip','xlsx'].includes(key) ? await api('/api/export/'+key,JSON.stringify(db.state),true)
    : new Blob([JSON.stringify(db.state[key],null,2)],{type:'application/json'})
  download(blob,names[key])
  dialog.close()
}

actions.import = () => $('#file').click()
$('#file').onchange = async e => {
  const files = [...e.target.files]
  e.target.value = ''
  if (!files.length) return
  try {
    const data = await readFiles(files,api)
    importPreview(data,files.map(f => f.name).join('、'))
  } catch (error) {popup('无法导入',esc(error.message))}
}

function changeLabel(value) {
  return esc(value.replace(/^CARD\.[A-Z0-9_]+/, id => {
    const card = db.byId.get(id)
    return card ? card.faces[0].name + ' (' + id + ')' : id
  }))
}

function importPreview(input,names) {
  popup('导入预览',`<p class="sub">${esc(names)}</p>
    <div class="seg wide"><label><input type="radio" name="strategy" checked>合并</label><label><input type="radio" name="strategy" value="replace">替换</label></div>
    <div id="diff"></div>`,'确认导入', () => {
    change(s => Object.assign(s,plan.data),'文件已导入')
  },true)
  let plan
  const show = () => {
    const replace = $('[value=replace]').checked
    const diff = $('#diff')
    $('#accept').disabled = true
    try {
      plan = preview(input,db.state,replace)
      const sections = [['warnings','冲突与跳过项'],['removed','移除'],['changed','修改'],['added','新增']]
      diff.innerHTML = `<p class="sub">${replace?'所选文件中的数据将替换对应的本地数据。':'保留本地数据，同一张牌的标签取并集。'}</p>` +
        sections.map(([key,label]) => `<details class="diff ${key}" ${plan[key].length && ['warnings','removed'].includes(key)?'open':''}><summary>${label} <b>${plan[key].length}</b></summary>
          ${plan[key].length?`<ul>${plan[key].map(v=>'<li>'+changeLabel(v)+'</li>').join('')}</ul>`:''}</details>`).join('')
      if (plan.warnings.length || plan.removed.length) {
        diff.insertAdjacentHTML('beforeend','<label class="consent"><input type="checkbox" required>已核对以上变更，按预览结果处理</label>')
      }
      $('#accept').disabled = false
    } catch (e) { diff.innerHTML = '<p class="error">'+esc(e.message)+'</p>' }
  }
  dialog.querySelectorAll('input[name=strategy]').forEach(el => el.onchange = show)
  show()
}
