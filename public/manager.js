import {fixed,validateTag,unique} from './model.js'
import {esc,icon,button,options,groupIcon,badge} from './view.js'
import {actions,db,change,popup,$} from './store.js'
import {linked} from './catalog.js'

let category='', query=''
const panel = $('#manager')
const field = (name,label,value,attrs='') => `<label class="field">${label}<input name="${name}" value="${esc(value)}" required ${attrs}></label>`
const groupName = el => db.state.categories[+el.dataset.index]
const rowId = el => +el.dataset.id
const selectType = (groups,selected) => `<select name="type" required>${options(groups,selected)}</select>`

function table() {
  const shown = db.state.tags.filter(t => (!category || t.type===category) &&
    [t.name,t.id,t.description,t.type].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  $('#matched').textContent = shown.length+' 个标签'
  $('#tag-table').innerHTML = shown.length ? `<table><thead><tr><th>编号</th><th>标签名称</th><th>类别</th><th>权重</th><th>关联卡牌</th><th>说明</th><th>操作</th></tr></thead>
    <tbody>${shown.map(t=>`<tr><td>#${t.id}</td><td>${badge(t)}</td><td>${esc(t.type)}</td><td>${t.weight}</td>
      <td><button data-do="linked" class="text" data-id="${t.id}">${db.count.get(t.id)} 张 ${icon('next')}</button></td>
      <td>${esc(t.description || '—')}</td><td>${button('edit-tag','edit','编辑标签','data-id="'+t.id+'"')}${button('delete-tag','trash','删除标签','data-id="'+t.id+'"')}</td>
    </tr>`).join('')}</tbody></table>` :
    `<div class="empty">${icon('tag')}<h2>${db.tags.size?'没有匹配的标签':'暂无标签定义'}</h2>
      <div class="row"><button data-do="import" class="line">${icon('upload')}导入标签</button><button class="gold" data-do="new-tag">${icon('plus')}新建标签</button></div></div>`
}
export function renderManager() {
  if (!db.state.categories.includes(category)) category=''
  const top = $('#tag-table')?.scrollTop || 0
  const groupTop = $('#groups')?.scrollTop || 0
  panel.innerHTML = `<aside><div class="panel-head"><h2>标签类别</h2>${button('new-group','plus','新增类别')}</div>
    <div id="groups" class="scroll">
    ${['',...db.state.categories].map((name,i)=>`<div class="group ${category===name?'active':''}">
      <button data-do="group" data-index="${i-1}">${name?groupIcon(name):icon('grid')}${esc(name || '全部标签')}<small>${db.state.tags.filter(t=>!name||t.type===name).length}</small></button>
      ${name && !fixed.includes(name)?button('edit-group','edit','重命名类别','data-index="'+(i-1)+'"')+button('delete-group','trash','删除类别','data-index="'+(i-1)+'"'):''}</div>`).join('')}
    <button class="line" data-do="new-group">${icon('plus')}新增类别</button></div></aside>
    <section class="management"><div class="row"><h1>${esc(category||'全部标签')}</h1><span id="matched"></span>
      <div class="spacer"></div><label class="search">${icon('search')}<input type="search" id="manager-query" placeholder="搜索标签、编号或说明" value="${esc(query)}"></label>
      <button class="gold" data-do="new-tag">${icon('plus')}新建标签</button></div>
      <div id="tag-table" class="scroll"></div></section>`
  $('#manager-query').oninput = e=>{query=e.target.value;table()}
  table()
  $('#tag-table').scrollTop=top
  $('#groups').scrollTop=groupTop
}
actions.group = el => {category=groupName(el)||'';renderManager()}
actions.linked = el => linked(rowId(el))

function tagForm(old) {
  const id = old?.id ?? db.state.nextId
  const label = old?'编辑标签':'新建标签'
  const type = old?.type ?? (panel.hidden?'通用':category || '通用')
  popup(label+'  #'+id,`${field('name','标签名称',old?.name||'','autofocus maxlength="128"')}
    <div class="pair"><label class="field">标签类别${selectType(db.state.categories,type)}</label>
    ${field('weight','权重（1–100）',old?.weight??1,'type="number" min="1" max="100" step="1"')}</div>
    <label class="field">说明（选填）<textarea name="description" rows="3" maxlength="32767">${esc(old?.description||'')}</textarea></label>`,
    old?'保存':'创建',data=>{
      const tag = validateTag({id,...Object.fromEntries(data),weight:+data.get('weight')})
      if (db.state.tags.some(t => t.id!==id && t.name===tag.name)) throw new Error('标签名称已存在')
      change(s=>{
        if (old) s.tags[s.tags.findIndex(t=>t.id===id)] = tag
        else {s.tags.push(tag);s.nextId++}
      },old?'标签已更新':'已创建「'+tag.name+'」')
    })
}
actions['new-tag'] = () => tagForm()
actions['edit-tag'] = el => tagForm(db.tags.get(rowId(el)))
actions['delete-tag'] = el => {
  const id = rowId(el), name = db.tags.get(id).name
  const cards = db.cards.filter(c=>db.state.links[c.id].includes(id))
  const transfer = cards.length ? `<details class="diff"><summary>查看 ${cards.length} 张关联卡牌</summary><ul>
    ${cards.map(c=>`<li>${esc(c.faces[0].name)} · ${c.id}</li>`).join('')}</ul></details>
    <label class="field">关联处理<select name="replacement"><option value="">移除全部关联</option>
    ${db.state.tags.filter(t=>t.id!==id).map(t=>`<option value="${t.id}">替换为「${esc(t.name)}」</option>`).join('')}</select></label>` : ''
  popup('删除标签',`<p>删除「${esc(name)}」及其定义？</p>${transfer}`,'确认删除',data=>{
    const target = +data.get('replacement')
    change(s=>{
      s.tags=s.tags.filter(t=>t.id!==id)
      for(const c of cards) s.links[c.id] = unique(s.links[c.id].map(i=>i===id?target:i).filter(Boolean))
    },'标签已删除')
  })
}
function groupForm(old) {
  popup(old?'重命名类别':'新增类别',field('name','类别名称',old||'','autofocus maxlength="128"'),'保存',data=>{
    const name = data.get('name').trim()
    if (!name) throw new Error('请输入类别名称')
    if (old===name) return
    if (db.state.categories.includes(name)) throw new Error('类别名称已存在')
    category=name
    change(s=>{
      if (!old) s.categories.push(name)
      else {
        s.categories[s.categories.indexOf(old)] = name
        for(const t of s.tags) if (t.type===old) t.type=name
      }
    },'类别已保存')
  })
}
actions['new-group'] = () => groupForm()
actions['edit-group'] = el => groupForm(groupName(el))
actions['delete-group'] = el => {
  const name = groupName(el)
  const count = db.state.tags.filter(t=>t.type===name).length
  popup('删除类别',`<p>删除类别「${esc(name)}」？</p>${count?`<label class="field">将 ${count} 个标签转移至${selectType(db.state.categories.filter(c=>c!==name),'通用')}</label>`:''}`,
    '确认删除',data=>change(s=>{
      s.categories=s.categories.filter(n=>n!==name)
      for(const t of s.tags) if(t.type===name) t.type=data.get('type')
    },'类别已删除'))
}
