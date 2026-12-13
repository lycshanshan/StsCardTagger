import {regular,rarities,pools} from './model.js'
import {icon,esc,badge,faceHtml,fitFaces,rich,hero,meta} from './view.js'
import {popup,db,$,dialog} from './store.js'
import {rewards,intensities} from './reward-model.js'

export const pct = p => p>1e-12 && p<0.00005 ? '&lt;0.01%' : (100*Math.max(0,Math.min(1,p))).toFixed(2)+'%'
export const scoreText = n => Number(n.toFixed(5)).toString()
export function changeText(value) {
  const delta = 100*value
  const size = Math.abs(delta)
  if (size<1e-8) return '<span class="sub">持平</span>'
  return `<span class="${delta>0?'rise':'fall'}">${delta>0?'+':'−'}${size<0.005?'&lt;0.01':size.toFixed(2)}</span>`
}
export const thumbnail = card => `<img alt="" src="library/thumb/${card.faces[0].image}" loading="lazy">`
export const chips = (model,ids) => ids.map(id=>badge(model.tags.get(id))).join('') || '<small>无标签</small>'

// 独立的卡面弹窗保留底层概率表或加牌窗口的筛选与滚动位置。
const viewer=document.createElement('dialog')
viewer.className='large sim-viewer'
document.body.append(viewer)
export function showCard(card,model) {
  viewer.innerHTML=`<div class="panel-head"><h2>${esc(card.faces[0].name)}</h2>${meta(card)}
    <button type="button" aria-label="关闭">${icon('close')}</button></div>
    <div class="scroll"><div class="compare-big">${card.faces.map(face=>`<div>${faceHtml(card,face,true)}</div>`).join('')}</div>
    <div class="badges">${chips(model,model.links[card.id])}<small>${card.id}</small></div>
    <div class="tips">${[...new Map(card.faces.flatMap(f=>f.tips))].map(([name,desc])=>
      `<p><strong>${rich(name)}</strong> ${rich(desc)}</p>`).join('')}</div></div>`
  viewer.querySelector('button').onclick=()=>viewer.close()
  viewer.showModal()
  fitFaces(viewer)
}

function context(run) {
  return `${hero(run.hero)}${pools[run.hero]} · ${rewards[run.kind]}奖励 · ${run.size} 选 1 · ${intensities[run.intensity]}`
}

export function showTag(run,model,t) {
  const list=t.contributors.map(({id,qty})=>{
    const c=db.byId.get(id)
    return `<button type="button" class="sim-contributor" data-do="simView" data-card="${id}">${thumbnail(c)}${esc(c.faces[0].name)}<small>${pools[c.pool]}</small><b>× ${qty}</b></button>`
  }).join('')
  popup('标签得分 · '+t.name,`<div class="sim-tag-info">
    <div class="row">${badge(t)}<small>${esc(t.type)} · 权重 ${t.weight}</small></div>
    ${t.description?`<p class="sub">${esc(t.description)}</p>`:''}
    <div class="sim-facts"><div>有效牌组<b>${model.valid} 张</b></div><div>命中张数<b>${t.count} 张</b></div>
      <div>当前得分<b>${scoreText(t.score)}</b></div></div>
    <p class="sub">满分需至少 ${Math.ceil(model.threshold)} 张。得分上限 ${scoreText(t.limit)}${t.type==='通用'?'，已计入通用标签的 0.1 倍系数':''}。</p>
    <h3>贡献卡牌</h3>${list||'<small>当前有效牌组中暂无该标签</small>'}
    <h3>奖励概率</h3><div class="row sub">${context(run)}</div>
    <div class="sim-facts"><div>整组至少一次<b>${pct(t.current)}</b></div><div>原版整组<b>${pct(t.base)}</b></div><div>当前首位<b>${pct(t.first)}</b></div></div>
    <button class="line" data-do="simOdds" data-id="${t.id}" type="button">查看相关卡牌${icon('next')}</button>
  </div>`)
}

const columns = [['name','名称'],['score','得分'],['current','整组出现率'],['base','原版整组'],['delta','变化（百分点）'],['first','当前首位']]
function oddsTable(list,byCard,sort,desc,model) {
  const head=columns.map(([key,title])=>`<th><button type="button" data-order="${key}">
    ${key==='name'?(byCard?'卡牌与标签':'标签与类别'):key==='score'?(byCard?'匹配得分':'标签得分'):title}
    ${sort===key?(desc?'↓':'↑'):''}</button></th>`).join('')
  const rows=list.map(row=>{
    const card=row.card
    const label=byCard?`<button type="button" data-do="simView" data-card="${card.id}">
      ${thumbnail(card)}<span><strong class="${card.rarity}">${esc(card.faces[0].name)}</strong> <small>${rarities[card.rarity]}</small>
      <span class="badges">${chips(model,row.ids)}</span></span></button>`:
      `<button type="button" data-filter="${row.id}">${badge(row)}<small>${esc(row.type)}</small>${icon('next')}</button>`
    return `<tr><td>${label}</td><td>${scoreText(row.score)}</td><td><strong>${pct(row.current)}</strong></td>
      <td>${pct(row.base)}</td><td>${changeText(row.delta)}</td><td>${pct(row.first)}</td></tr>`
  }).join('')
  return `<table class="sim-table"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>${rows?'':'<div class="empty">暂无匹配结果</div>'}`
}

export function showOdds(run,model,filter) {
  const tags=[...model.tags.values()]
  const choices=regular.map(r=>`<option value="${r}">${rarities[r]}</option>`).join('')
  const tagList=tags.map(t=>`<option value="${t.id}">${esc(t.name)}</option>`).join('')
  popup('概率详情',`<div class="row sub">${context(run)}</div>
    <div class="sim-table-tools row">
      <div class="seg"><button type="button" data-list="tags">按标签</button><button type="button" data-list="cards">按卡牌</button></div>
      <label class="search">${icon('search')}<input type="search" id="prob-q" placeholder="搜索"></label>
      <select aria-label="稀有度" id="prob-rarity"><option value="">全部稀有度</option>${choices}</select>
      <select aria-label="按标签筛选" id="prob-tag"><option value="">全部标签</option><option value="none">无标签</option>${tagList}</select>
    </div>
    <div class="scroll" id="prob-results"></div>
    <p class="sub">整组出现率指本轮至少出现一次的概率。当前首位只统计第一个位置。不同标签可以同时命中。</p>`)
  dialog.className='sim-odds'
  const q=$('#prob-q'), rarity=$('#prob-rarity'), tag=$('#prob-tag'), results=$('#prob-results')
  q.onkeydown=e=>{if (e.key==='Enter' && !e.isComposing) e.preventDefault()}
  let byCard,sort='current',desc=true
  function update() {
    const query=q.value.trim().toLowerCase()
    const list=byCard?[...model.entries.values()].filter(row=>
      (!rarity.value||row.card.rarity===rarity.value) && row.card.search.includes(query)
      && (!tag.value || (tag.value==='none'?!row.ids.length:row.ids.includes(+tag.value)))):
      tags.filter(t=>(t.name+' '+t.type).toLowerCase().includes(query))
    const name=row=>byCard?row.card.faces[0].name:row.name
    list.sort((a,b)=>(desc?-1:1)*(sort==='name'?name(a).localeCompare(name(b),'zh-CN'):a[sort]-b[sort]))
    results.innerHTML=oddsTable(list,byCard,sort,desc,model)
    results.scrollTop=0
  }
  function switchTable(cards,id='') {
    byCard=cards
    tag.hidden=rarity.hidden=!byCard
    tag.value=id
    q.value=rarity.value=''
    q.placeholder=byCard?'搜卡名、效果、关键词或 ID':'搜标签或类别'
    dialog.querySelectorAll('[data-list]').forEach(el=>el.classList.toggle('active',(el.dataset.list==='cards')===cards))
    update()
  }
  q.oninput=rarity.onchange=tag.onchange=update
  dialog.querySelector('.sim-table-tools').onclick=e=>{
    const tab=e.target.closest('[data-list]')
    if (tab) switchTable(tab.dataset.list==='cards')
  }
  results.onclick=e=>{
    const el=e.target.closest('[data-order],[data-filter]')
    if (!el) return
    if (el.dataset.filter) return switchTable(true,el.dataset.filter)
    desc=sort===el.dataset.order?!desc:el.dataset.order!=='name'
    sort=el.dataset.order
    update()
  }
  switchTable(!!filter,filter==='all'?'':filter)
}
