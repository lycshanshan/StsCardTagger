import {pools,types,rarities,fixed,regular,matches,assign,sortCards,blankFilters} from './model.js'
import {esc,icon,button,hero,badge,meta,faceHtml,fitFaces,cost,rich,options} from './view.js'
import {$,db,actions,change,popup,notify,dialog} from './store.js'

let f = blankFilters(), result = [], current, batching = false, onlyChosen = false
let remove = false, compact = false, stage = 1, tagSearch = '', filterSearch = ''
const selected = new Set(), brush = new Set(), expanded = new Map()
const costNames = {'0':'0','1':'1','2':'2','3':'3','4+':'4+',X:'X','-1':'无'}
const starNames = {'1':'1','2':'2','3':'3','4+':'4+',X:'X','-1':'无'}
const grid = $('#grid'), inspector = $('#inspector'), catalog = $('#catalog')
const container = $('#viewport')
const cardName = id => db.byId.get(id).faces[0].name
const selectedClass = yes => yes?'active':''
const optionList = (key,values) => Object.entries(values).map(([v,label]) =>
  `<button class="${selectedClass(f[key].includes(v))}" data-do="filter" data-field="${key}" data-v="${v}">${label}</button>`).join('')

function group(key,title,values,klass='',extra='') {
  const controls = optionList(key,values)
  return `<section><h3>${title}${extra}</h3><div class="choices ${klass}">${controls}</div></section>`
}

function filters() {
  f.tags = f.tags.filter(i => db.tags.has(i))
  if (!db.state.categories.includes(f.category)) f.category=''
  const pane = $('#filter-list')
  const top = pane.scrollTop
  const heroes = Object.fromEntries(Object.entries(pools).slice(0,7).map(([key,name]) => [key,hero(key)+name]))
  const special = Object.fromEntries(Object.entries(pools).slice(7))
  const amount = Object.keys(special).some(key => f.pool.includes(key))
  const open = pane.querySelector('details')?.open || amount
  const basicTypes = Object.fromEntries(Object.entries(types).slice(0,3))
  const rare = Object.fromEntries(Object.entries(rarities).slice(0,3))
  pane.innerHTML = `<section><h3>角色与牌池</h3><div class="choices heroes">
    <button class="${selectedClass(!f.pool.length)}" data-do="pool-all">${icon('grid')}全部</button>${optionList('pool',heroes)}</div>
    <details ${open?'open':''}><summary>特殊牌池 ${icon('down')}</summary><div class="choices">${optionList('pool',special)}</div></details></section>
    ${group('type','卡牌类型',f.full?types:basicTypes,'three')}
    ${group('rarity','稀有度',f.full?rarities:rare,'three rarity')}
    ${group('cost','能量费用',costNames,'costs')}
    ${group('stars','星星费用',starNames,'costs')}
    ${group('mode','游戏人数',{solo:'单人可用',multi:'多人专属'},'two')}
    ${group('tagged','标签状态',{yes:'有标签',no:'无标签'},'two')}
    <section class="tag-filter"><h3>体系标签</h3>
    <select id="category" aria-label="标签类别"><option value="">全部类别</option>${options(db.state.categories,f.category)}</select>
    <div class="choices three">${optionList('logic',{any:'任一',all:'全部',exclude:'排除'})}</div>
    <input id="filter-search" type="search" placeholder="查找标签" value="${esc(filterSearch)}"><div id="filter-tags"></div></section>`
  $('#category').onchange = e => {f.category=e.target.value; applyFilters()}
  $('#filter-search').oninput = e => {filterSearch=e.target.value; filterTags()}
  filterTags()
  pane.scrollTop = top
}

function filterTags() {
  const tags = db.state.tags.filter(t => (f.tags.includes(t.id) || !f.category || t.type===f.category) && t.name.includes(filterSearch))
  $('#filter-tags').innerHTML = tags.map(t=>`<button class="check-row ${selectedClass(f.tags.includes(t.id))}" data-do="filter-tag" data-id="${t.id}">${mark(f.tags.includes(t.id))}${esc(t.name)}<small>${db.count.get(t.id)}</small></button>`).join('') || '<small>暂无匹配标签</small>'
}

function applyFilters() {
  onlyChosen=false
  renderCards(true)
}

actions.filter = el => {
  const {field:key,v} = el.dataset
  if (Array.isArray(f[key])) f[key] = f[key].includes(v)?f[key].filter(x=>x!==v):[...f[key],v]
  else f[key] = f[key]===v && key!=='logic'?'':v
  if (key==='pool' && Object.keys(pools).slice(7).includes(v)) f.full=true
  applyFilters()
}
actions['pool-all'] = () => {f.pool=[];applyFilters()}
actions['filter-tag'] = el => {
  const id = +el.dataset.id
  f.tags = assign(f.tags,[id],f.tags.includes(id))
  applyFilters()
}
actions.reset = () => {
  f=blankFilters()
  filterSearch=''
  $('#query').value=''
  applyFilters()
}
actions.full = () => {f.full=true;applyFilters()}
actions.regular = () => {
  f.full=false
  f.pool=f.pool.filter(v=>Object.keys(pools).slice(0,7).includes(v))
  f.rarity=f.rarity.filter(v=>regular.includes(v))
  f.type=f.type.filter(v=>['Attack','Skill','Power'].includes(v))
  applyFilters()
}
export function linked(id) {
  f={...blankFilters(),full:true,tags:[id]}
  onlyChosen=false
  filterSearch=''
  $('#query').value=''
  if (batching) toggleBatch()
  actions.cards()
  container.scrollTop=0
}
$('#query').oninput = e => {f.query=e.target.value; onlyChosen=false; draw(true)}
$('#order').onchange = e => {f.order=e.target.value; draw(true)}
actions.direction = () => {f.desc=!f.desc; draw(true)}
$('#size').oninput = e => {
  grid.style.setProperty('--size',e.target.value+'px')
  measureVisible()
}
actions['collapse-left'] = () => catalog.classList.toggle('no-left')
actions['collapse-right'] = () => catalog.classList.toggle('no-right')

function measureVisible() {
  const labels = grid.querySelectorAll('.words')
  for (const label of labels) label.style.fontSize=''
  fitFaces(grid)
}
new ResizeObserver(measureVisible).observe(grid)

// 仅为视口附近的卡牌装入插画和文字，滚动时保留每张牌原有的位置。
const observer = new IntersectionObserver(entries => {
  for (const {target,isIntersecting} of entries) {
    if (!target.isConnected) continue
    const slot = target.querySelector('.slot')
    if (isIntersecting) {
      const card = db.byId.get(target.dataset.card)
      slot.innerHTML = faceHtml(card,card.faces[0])
      fitFaces(slot)
    } else slot.replaceChildren()
  }
},{root:container,rootMargin:'380px 0px'})

function tile(c) {
  const ids = db.state.links[c.id]
  const tags = ids.slice(0,3).map(id=>badge(db.tags.get(id))).join('')
  const extra = ids.length>3?`<small>+${ids.length-3}</small>`:''
  return `<button class="tile ${selectedClass(batching?selected.has(c.id):c.id===current)}" data-do="pick" data-card="${c.id}" aria-label="${pools[c.pool]} ${esc(c.faces[0].name)}">
    <div class="slot"></div>${batching?mark(selected.has(c.id)):''}
    <div class="tile-tags">${tags+extra}</div></button>`
}
function draw(reset=false) {
  const before = reset ? 0 : container.scrollTop
  const matchesNow = db.cards.filter(c => matches(c,f,db.state,db.tags))
  result = sortCards(onlyChosen ? db.cards.filter(c=>selected.has(c.id)) : matchesNow,f,db.state.links)
  if (!result.some(c => c.id===current)) {current=result[0]?.id;stage=1}
  $('#total').textContent = result.length+' 张'
  $('#order').value=f.order
  for (const [key,yes] of Object.entries({regular:!f.full,full:f.full,direction:f.desc,batch:batching})) {
    $('[data-do='+key+']').classList.toggle('active',yes)
  }
  $('[data-do=batch] span').textContent = batching?'退出批量':'批量标注'
  observer.disconnect()
  grid.innerHTML = result.map(tile).join('') || `<div class="empty">${icon('search')}<h2>没有匹配的卡牌</h2><button class="line" data-do="reset">重置筛选</button></div>`
  for (const el of grid.querySelectorAll('[data-card]')) observer.observe(el)
  container.scrollTop=before
  selection()
  details()
}

function mark(yes) {
  return `<span class="box ${yes?'checked':''}">${yes?icon('check'):''}</span>`
}
actions.pick = el => {
  const id = el.dataset.card
  if (batching) {
    if (selected.has(id)) selected.delete(id)
    else selected.add(id)
    if (onlyChosen) {if (!selected.size) onlyChosen=false; draw();return}
    el.classList.toggle('active',selected.has(id))
    el.querySelector('.box').outerHTML = mark(selected.has(id))
    selection()
    updateBatchButton()
    return
  }
  current=id
  stage=1
  grid.querySelector('.active')?.classList.remove('active')
  el.classList.add('active')
  catalog.classList.remove('no-right')
  details(true)
}
function move(offset) {
  const target = result.findIndex(c=>c.id===current)+offset
  if (!result[target]) return
  const el = grid.children[target]
  actions.pick(el)
  el.scrollIntoView({block:'nearest'})
}
actions.prev = () => move(-1)
actions.next = () => move(1)

function selection() {
  const bar = $('#selection')
  bar.hidden = !batching
  if (!batching) return
  const hidden = [...selected].filter(id=>!matches(db.byId.get(id),f,db.state,db.tags)).length
  bar.innerHTML = `<strong>已选 ${selected.size} 张</strong><small>筛选隐藏 ${hidden}</small><span class="spacer"></span>
    <button data-do="select-all" ${onlyChosen?'disabled':''}>全选结果</button><button data-do="selected" ${selected.size?'':'disabled'}>${onlyChosen?'返回筛选':'查看已选'}</button><button data-do="clear">清空</button>`
}
function toggleBatch() {
  batching = !batching
  onlyChosen = false
  catalog.classList.remove('no-right')
  selected.clear()
  brush.clear()
  remove=false
  tagSearch=''
}
actions.batch = () => {toggleBatch();draw()}
actions['select-all'] = () => {for (const c of result) selected.add(c.id); draw()}
actions.selected = () => {onlyChosen=!onlyChosen;draw(true)}
actions.clear = () => {selected.clear();onlyChosen=false;draw()}

function batchDiff() {
  return [...selected].filter(card => [...brush].some(id => db.state.links[card].includes(id) === remove))
}
function updateBatchButton() {
  const el = $('#apply-batch')
  const count = batchDiff().length
  el.disabled = !count
  el.textContent = (remove?'移除':'添加') + '标签 · ' + count + ' 张'
}
actions.operation = el => {remove=el.dataset.v==='remove';details()}
actions.apply = () => {
  const ids = batchDiff()
  const hidden = ids.filter(id => !matches(db.byId.get(id),f,db.state,db.tags)).length
  const verb = remove?'移除':'添加'
  popup('批量'+verb+'标签',`<p>将为 <b>${ids.length}</b> 张卡牌${verb}以下标签，其中 ${hidden} 张被当前筛选隐藏。</p><div class="badges">${[...brush].map(id=>badge(db.tags.get(id))).join('')}</div>
    <details class="diff"><summary>查看受影响的卡牌</summary><ul>${ids.map(id=>`<li>${pools[db.byId.get(id).pool]} · ${esc(cardName(id))}</li>`).join('')}</ul></details>`,'确认'+verb,() => {
    change(s=>{for(const id of ids) s.links[id]=assign(s.links[id],[...brush],remove)},'已更新 '+ids.length+' 张卡牌')
  })
}

function descriptions(c) {
  const base = c.faces[0], plus = c.faces[stage]
  const tips = new Map([...base.tips,...(plus?.tips || [])])
  const stages = c.faces.length > 2 ? `<select id="level" aria-label="查看形态">${c.faces.slice(1).map(v=>`<option value="${v.level}" ${v.level===stage?'selected':''}>${esc(v.name)}</option>`).join('')}</select>`:''
  const row = (face,label) => `<div class="description ${face.level?'upgrade':''}"><div><strong>${label}</strong>${cost(c,face)}${face.level?stages:''}</div><p>${rich(face.text)}</p></div>`
  return `<div class="artwork">
    <img alt="" src="library/art/${(stages && plus?plus:base).image}">
    ${button('zoom','zoom','放大卡牌')}
    <div><h1>${esc(base.name)}</h1>${meta(c)}</div></div>
    <button class="identifier" data-do="copy" title="复制卡牌 ID">${c.id} ${icon('copy')}</button>
    <div class="comparison">${row(base,plus?'基础':'不可升级')}${plus?row(plus,c.id==='CARD.WITHER'?'形态':'升级') : ''}</div>
    ${tips.size?`<details class="tips"><summary>${icon('book')}关键词释义 <small>${tips.size}</small> ${icon('down')}</summary>${[...tips].map(([name,text])=>`<p><strong>${rich(name)}</strong> ${rich(text)}</p>`).join('')}</details>`:''}`
}
actions.copy = async () => {await navigator.clipboard.writeText(current);notify('卡牌 ID 已复制')}
actions.zoom = () => {
  const c=db.byId.get(current)
  popup(cardName(current),`<div class="compare-big">${[c.faces[0],c.faces[stage]].filter(Boolean).map(v=>`<div>${faceHtml(c,v,true)}</div>`).join('')}</div>`,null,null,true)
  fitFaces(dialog)
}

function choices() {
  const box = $('#tag-choices')
  if (!box) return
  const ids = batching ? [...brush] : db.state.links[current]
  const pool = batching?null:pools[db.byId.get(current).visual]
  const priorities = ['通用',pool]
  const tags = db.state.tags.filter(t=>[t.name,t.type,t.description].join(' ').toLowerCase().includes(tagSearch.trim().toLowerCase()))
  const names = db.state.categories.filter(g=>tags.some(t=>t.type===g))
  names.sort((a,b) => priorities.includes(b)-priorities.includes(a))
  box.innerHTML = names.map(name => {
    const list = tags.filter(t=>t.type===name)
    const open = tagSearch || (expanded.get(name) ?? (priorities.includes(name) || list.some(t=>ids.includes(t.id))))
    return `<details data-group="${esc(name)}" ${open?'open':''}><summary>${esc(name)} <small>${list.length}</small>${icon('down')}</summary>
      ${list.map(t=>`<button class="check-row" data-do="toggle-tag" data-id="${t.id}" title="${esc(t.description || t.name)}">${mark(ids.includes(t.id))}${esc(t.name)}<small>${t.weight}</small></button>`).join('')}</details>`
  }).join('') || '<small>没有匹配的标签</small>'
  box.querySelectorAll('details').forEach(el=>{
    el.querySelector('summary').onclick = () => expanded.set(el.dataset.group,!el.open)
  })
}

function editor() {
  const ids = batching ? [...brush] : db.state.links[current]
  return `<section class="editor"><div class="row"><h2>${batching?'选择标签':'体系标签'} <small>${ids.length}</small></h2>
    <button class="text" data-do="new-tag">${icon('plus')}新建标签</button></div>
    ${ids.length ? `<div class="badges">${ids.map(id=>badge(db.tags.get(id),true)).join('')}</div>` : ''}
    ${db.tags.size?`<input type="search" id="tag-search" placeholder="搜索标签、类别或说明" value="${esc(tagSearch)}"><div id="tag-choices"></div>`:
      `<div class="blank-tags">${icon('tag')}<strong>暂无标签定义</strong><button class="line" data-do="import">${icon('upload')}导入标签</button></div>`}</section>`
}

function details(reset=false) {
  const top = reset?0:inspector.querySelector('.scroll')?.scrollTop || 0
  const index = result.findIndex(c=>c.id===current)
  const head = batching?'批量标注':compact?'卡牌标注':'卡牌详情'
  const switcher = !batching && current ? `<button data-do="compact" class="text">${icon(compact?'book':'tag')}${compact?'详情':'标注'}</button>` : ''
  const arrows = !batching && current ? button('prev','prev','上一张',index===0?'disabled':'')+button('next','next','下一张',index===result.length-1?'disabled':'') : ''
  const controls = `<div class="seg wide operation"><button data-do="operation" data-v="add" class="${selectedClass(!remove)}">${icon('plus')}添加标签</button><button data-do="operation" data-v="remove" class="${selectedClass(remove)}">${icon('minus')}移除标签</button></div>`
  const card = db.byId.get(current)
  const summary = card && compact ? `<div class="summary"><h2>${esc(cardName(current))} ${cost(card,card.faces[0])}</h2>${meta(card)}<p>${rich(card.faces[0].text)}</p></div>` : ''
  inspector.innerHTML = `<div class="panel-head"><h2>${head}</h2>${switcher}${arrows}${button('collapse-right','right','收起标注')}</div><div class="scroll">
    ${batching ? controls+editor() : card?(summary || descriptions(card))+editor():'<p class="empty">暂无卡牌</p>'}</div>
    ${batching?'<footer><button class="gold" id="apply-batch" data-do="apply"></button></footer>':''}`
  if (batching) updateBatchButton()
  if ($('#tag-search')) $('#tag-search').oninput = e => {tagSearch=e.target.value;choices()}
  if ($('#level')) $('#level').onchange = e=>{stage=+e.target.value;details()}
  choices()
  inspector.querySelector('.scroll').scrollTop=top
}
actions['toggle-tag'] = el => {
  const id = +el.dataset.id
  if (batching) {
    if (brush.has(id)) brush.delete(id)
    else brush.add(id)
    details()
  } else change(s=>{s.links[current]=assign(s.links[current],[id],s.links[current].includes(id))})
}
actions.compact = () => {compact=!compact;details(true)}
actions.unassign = actions['toggle-tag']
export function renderCards(reset=false) {
  for (const id of brush) if (!db.tags.has(id)) brush.delete(id)
  filters()
  draw(reset)
}
