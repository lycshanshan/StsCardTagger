import {pools,rarities,regular} from './model.js'
import {esc,icon,button,hero,badge,faceHtml,fitFaces} from './view.js'
import {$,db,actions,popup,dialog,notify} from './store.js'
import {characters,startingDeck,countsForScore,intensities,rewards,newRun,forecast,rollReward} from './reward-model.js'
import {pct,scoreText,changeText,thumbnail,chips,showOdds,showTag,showCard} from './reward-details.js'

const page=$('#simulator')
const portraits=['DEMON_FORM','AFTERIMAGE','VENERATE','REAPER_FORM','ECHO_FORM','FOOLISH_SHOT']
let run,model,offer,showZero=false
const locked=()=>offer?'disabled':''
const chosen=yes=>yes?'active':''

function setup() {
  const heroes=characters.map((key,i)=>`<button data-do="simHero" data-hero="${key}" aria-pressed="${i===0}">
    <img alt="" src="library/art/${portraits[i]}.webp">
    <span>${hero(key)}${pools[key]}${icon('check')}</span></button>`).join('')
  const levels=Array.from({length:11},(_,i)=>`<option value="${i}">进阶 ${i}</option>`).join('')
  return `<div class="sim-setup scroll"><section><h1>选择角色</h1>
    <p class="sub">单人标准模式 · 全解锁牌池</p><div class="sim-heroes">${heroes}</div>
    <div class="row"><select id="sim-level" aria-label="进阶等级">${levels}</select>
    <span id="sim-start-info" class="sub"></span><button class="gold" data-do="simStart">开始模拟${icon('next')}</button></div></section></div>`
}

function setupHint() {
  const asc=+$('#sim-level').value
  const deck=startingDeck($('.sim-heroes [aria-pressed=true]').dataset.hero,asc)
  const count=[...deck.values()].reduce((n,m)=>n+m,0)
  $('#sim-start-info').textContent=`初始 ${count} 张${asc>=5?' · 进阶之灾':''}${asc>=7?' · 稀有率降低':''}`
}
actions.simHero = el=>{
  for (const item of page.querySelectorAll('[data-hero]')) item.setAttribute('aria-pressed',item===el)
  setupHint()
}
actions.simStart = ()=>{
  run=newRun($('.sim-heroes [aria-pressed=true]').dataset.hero,+$('#sim-level').value)
  showZero=false
  renderSimulator()
}
actions.restartSim = ()=>popup('新开一局','<p>结束本局并返回角色选择？当前牌组和奖励将清空。</p>','结束本局',()=>{
  run=model=offer=null
  renderSimulator()
})

function deckRow(id,n) {
  const c=db.byId.get(id)
  const item=(action,symbol,caption)=>button(action,symbol,caption,`data-card="${id}" ${locked()}`)
  return `<div class="sim-deck-row">
    <button data-do="simView" data-card="${id}" class="sim-name" title="${pools[c.pool]} · ${id}">
    ${thumbnail(c)}<span class="${c.rarity}">${esc(c.faces[0].name)}
    ${c.pool!==run.hero||!countsForScore(c)?`<small>${c.pool!==run.hero?pools[c.pool]+' ':''}${countsForScore(c)?'':'不计分'}</small>`:''}</span></button>
    ${item('simLess','minus','减少一张')}<span>${n}</span>${item('simMore','plus','增加一张')}${item('simRemove','trash','移除此牌')}</div>`
}

function deckPanel() {
  return `<aside class="sim-deck"><div class="panel-head">${hero(run.hero)}<h2>${pools[run.hero]}</h2><small>进阶 ${run.ascension}</small></div>
    <div class="row"><h3>当前牌组 <small>${model.total} 张</small></h3>
      <button class="text" id="sim-add" data-do="simAdd" ${locked()} title="手动加牌 /">${icon('plus')}加牌</button></div>
    <div id="deck-list" class="scroll">${[...run.deck].map(([id,n])=>deckRow(id,n)).join('')||'<div class="empty">暂无卡牌</div>'}</div>
    <footer><button data-do="simEmpty" ${locked()||(!model.total?'disabled':'')}>清空</button>
      <button data-do="simRestore" ${locked()}>${icon('reset')}恢复初始牌组</button></footer></aside>`
}

function scoreRow(t) {
  return `<button class="sim-score" data-do="simScore" data-id="${t.id}">
    ${badge(t)}<small>${t.count} 张</small><strong>${scoreText(t.score)}</strong>
    <span class="sim-meter"><span style="width:${100*t.score}%"></span></span></button>`
}
function scoresPanel() {
  const all=[...model.tags.values()].sort((a,b)=>b.score-a.score)
  const positive=all.filter(t=>t.score>0),zero=all.slice(positive.length)
  return `<aside class="sim-scores">
    <div class="panel-head">${icon('chart')}<h2>标签得分</h2><small>有效 ${model.valid} / ${model.total} 张</small></div>
    <div class="scroll" id="score-list">
      ${positive.map(scoreRow).join('')||`<div class="sim-zero">${icon('tag')}<strong>${all.length?'暂无生效标签':'尚未定义标签'}</strong>
      <small>${all.length?'基础牌、诅咒、状态和衍生牌不计分':'可在「标签管理」中添加或导入标签'}</small></div>`}
      ${zero.length?`<details id="zero-list" ${showZero?'open':''}><summary>零分标签 · ${zero.length}${icon('down')}</summary>${zero.map(scoreRow).join('')}</details>`:''}
    </div>
    <footer><button class="line" data-do="simOdds">${icon('chart')}概率详情${icon('next')}</button></footer>
    </aside>`
}

function switches(field,labels,first=0) {
  return labels.map((label,i)=>`<button data-do="simSet" data-field="${field}" data-number="${i+first}"
    class="${chosen(run[field]===i+first)}" aria-pressed="${run[field]===i+first}">${label}</button>`).join('')
}
function settings() {
  return `<div class="sim-settings">
    <div class="sim-config"><span>敌人奖励</span><div class="choices three">${switches('kind',rewards.slice(0,3))}</div>
      <span>指定稀有度</span><div class="choices three">${switches('kind',rewards.slice(3),3)}</div>
      <span>候选数量</span><div class="choices">${switches('size',[1,2,3,4,5],1)}</div>
      <span>调整强度</span><div class="choices">${switches('intensity',intensities)}</div>
    </div></div>`
}

function probabilities() {
  const offset=Math.round(run.offset*1000)/10
  const hint=run.kind>=3?'指定稀有度不改变修正':run.kind===2?'首领固定稀有，抽取后修正重置':'稀有率按每个位置更新'
  return `<div class="sim-rarity"><span>首位概率</span>${regular.map((r,i)=>
    `<span class="${r}">${rarities[r]} <b>${pct(model.rarity[i])}</b></span>`).join('')}
    <span title="${hint}">稀有修正 ${offset>0?'+':''}${offset}%</span></div>`
}

function preview() {
  const best=[...model.entries.values()].sort((a,b)=>b.current-a.current||a.card.position-b.card.position).slice(0,5)
  return `<div class="sim-preview">
    <div class="row"><h2>高概率卡牌</h2><button class="text" data-do="simOdds" data-id="all">全部概率${icon('next')}</button></div>
    <div class="sim-prospect labels"><span>卡牌</span><span>整组出现率</span><span>变化（百分点）</span></div>
    ${best.map(({card,ids,current,delta})=>`<button class="sim-prospect" data-do="simView" data-card="${card.id}">
      <span>${thumbnail(card)}<strong class="${card.rarity}">${esc(card.faces[0].name)}</strong>
        <span class="badges">${chips(model,ids)}</span></span>
      <strong>${pct(current)}</strong>${changeText(delta)}</button>`).join('')}
  </div>`
}

function candidates() {
  const list=offer.drawn.map(c=>{
    const row=model.entries.get(c.id)
    return `<button class="sim-take" data-do="simTake" data-card="${c.id}" aria-label="拿取${esc(c.faces[0].name)}">
      ${faceHtml(c,c.faces[0],true)}
      <span class="card-rate" title="整组出现率">整组出现率 <b>${pct(row.current)}</b></span><span class="badges">${chips(model,row.ids)}</span></button>`
  }).join('')
  return `<div class="sim-reward"><h1>选择一张牌</h1><p class="sub">左键拿取 · 右键查看详情</p>
    <div class="sim-offer count-${run.size}">${list}</div>
    <button class="line sim-skip" data-do="simSkip">跳过奖励</button></div>`
}
function centerPanel() {
  return `<section class="sim-stage" data-size="${run.size}"><div class="panel-head">
    <h2>第 ${run.round} 轮 <span>${offer?rewards[run.kind]+'奖励':'奖励模拟'}</span></h2>
    <small>${offer?`${intensities[run.intensity]} · ${run.size} 选 1`:'全解锁 · 单人标准'}</small></div>
    <div class="scroll sim-center">${offer?'':settings()}${probabilities()}
    ${offer?candidates():`<button class="gold sim-generate" data-do="simRoll">${icon('dice')}生成奖励</button>${preview()}`}</div></section>`
}

export function renderSimulator() {
  $('[data-do=restartSim]').hidden=!run
  if (!run) {
    if (!$('#sim-level')) {
      page.innerHTML=setup()
      $('#sim-level').onchange=setupHint
      setupHint()
    }
    return
  }
  const deckTop=$('#deck-list')?.scrollTop||0
  const scoreTop=$('#score-list')?.scrollTop||0
  showZero=$('#zero-list')?.open??showZero
  // 工作区编辑采用新对象。本轮保留生成时的模型，结算后再读取最新标注。
  if (!offer) model=forecast(run,db)
  page.innerHTML=deckPanel()+centerPanel()+scoresPanel()
  $('#deck-list').scrollTop=deckTop
  $('#score-list').scrollTop=scoreTop
  if (offer) fitFaces(page)
}
actions.simSet = el=>{
  run[el.dataset.field]=+el.dataset.number
  renderSimulator()
}
actions.simRoll = ()=>{
  $('#notice').hidden=true
  offer=rollReward(run,model)
  renderSimulator()
}
function conclude(card) {
  if (card) run.deck.set(card.id,(run.deck.get(card.id)||0)+1)
  run.offset=offer.offset
  run.round++
  offer=null
  renderSimulator()
  notify(card?'已加入牌组 · '+card.faces[0].name:'已跳过奖励')
}
actions.simTake = el=>conclude(db.byId.get(el.dataset.card))
actions.simSkip = ()=>conclude()
actions.simView = el=>showCard(db.byId.get(el.dataset.card),model)
page.oncontextmenu=e=>{
  const target=e.target.closest('[data-do=simTake]')
  if (target) {
    e.preventDefault()
    actions.simView(target)
  }
}
actions.simOdds = el=>showOdds(run,model,el.dataset.id)
actions.simScore = el=>showTag(run,model,model.tags.get(+el.dataset.id))

function adjust(id,n) {
  if (n>0) run.deck.set(id,n)
  else run.deck.delete(id)
  renderSimulator()
}
actions.simLess = el=>adjust(el.dataset.card,run.deck.get(el.dataset.card)-1)
actions.simMore = el=>adjust(el.dataset.card,run.deck.get(el.dataset.card)+1)
actions.simRemove = el=>adjust(el.dataset.card,0)
function resetDeck(restore) {
  const label=restore?'恢复初始牌组':'清空牌组'
  popup(label,`<p>确认${label}？本局轮次和稀有率修正将保留。</p>`,'确认',()=>{
    run.deck=restore?startingDeck(run.hero,run.ascension):new Map()
    renderSimulator()
  })
}
actions.simRestore=()=>resetDeck(true)
actions.simEmpty=()=>resetDeck(false)

actions.simAdd = ()=>{
  popup('手动加牌',`<div class="row">
    <label class="search">${icon('search')}<input type="search" id="sim-query" placeholder="搜卡名、效果、标签或 ID" autofocus></label>
    <select id="sim-pool" aria-label="加牌范围"><option value="hero">${pools[run.hero]}</option><option value="all">完整图鉴</option></select></div>
    <div id="sim-results" class="scroll"></div>`,null,null,true)
  dialog.classList.add('sim-add-modal')
  const list=$('#sim-results'),search=$('#sim-query')
  search.onkeydown=e=>{if (e.key==='Enter' && !e.isComposing) e.preventDefault()}
  const update=()=>{
    const q=search.value.trim().toLowerCase()
    list.scrollTop=0
    const matches=db.cards.filter(c=>($('#sim-pool').value==='all'||c.pool===run.hero)
      && (c.search.includes(q)||model.links[c.id].some(id=>model.tags.get(id).name.toLowerCase().includes(q))))
    list.innerHTML=matches.map(c=>`<div class="sim-result">
      <button type="button" data-do="simView" data-card="${c.id}">${thumbnail(c)}<span>
      <strong class="${c.rarity}">${esc(c.faces[0].name)}</strong><small>${pools[c.pool]} · ${rarities[c.rarity]}</small></span></button>
      <div class="badges">${chips(model,model.links[c.id])}</div><small>已有 ${run.deck.get(c.id)||0}</small>
      <button class="line" type="button" data-do="simInsert" data-card="${c.id}">${icon('plus')}添加</button>
      </div>`).join('')||'<div class="empty">未找到符合条件的卡牌</div>'
  }
  $('#sim-pool').onchange=search.oninput=update
  update()
}
actions.simInsert = el=>{
  const id=el.dataset.card
  const n=(run.deck.get(id)||0)+1
  adjust(id,n)
  el.previousElementSibling.textContent='已有 '+n
}
