import {pools,types,rarities,fixed} from './model.js'

const paths = {
  dice:'M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Z M7.5 7.5h.2m8.6 0h.2m-4.6 4.5h.2m-4.6 4.5h.2m8.6 0h.2',
  chart:'M3 20h18M6 16v-5m6 5V4m6 12V8',
  cards:'M7 5 3 7l3 14 4-1 M9 3h11v16H9z M12 11l2.5-3 2.5 3-2.5 3z',
  tag:'M3 4v7l10 10 8-8L11 3H4Z M8 7a1 1 0 1 0 .1 0',
  filter:'M3 6h6m4 0h8M3 12h11m4 0h3M3 18h3m4 0h11M9 4v4m6 2v4m-7 2v4',
  outline:'M5 3h14v18l-7-5-7 5Z', close:'M6 6l12 12M6 18 18 6', check:'M4 12l5 5L20 6',
  left:'M3 4h18v16H3zM9 4v16m7-11-3 3 3 3',right:'M3 4h18v16H3zM15 4v16M8 9l3 3-3 3',
  prev:'m15 6-6 6 6 6',next:'m9 6 6 6-6 6',down:'m6 9 6 6 6-6',
  undo:'M3 10h11a6 6 0 0 1 0 12M3 10l6-6M3 10l6 6', redo:'M21 10H10a6 6 0 0 0 0 12M21 10l-6-6m6 6-6 6',
  upload:'M12 15V3m-5 5 5-5 5 5M4 14v6h16v-6',download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  sort:'M4 6h10M4 12h7M4 18h4M18 4v16m-4-4 4 4 4-4',
  grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
  batch:'M18 12v8H3V5h11m-6 6 4 4 9-11', reset:'M3 10a9 9 0 1 1 2 8M3 4v6h6',
  plus:'M12 4v16M4 12h16',minus:'M4 12h16',copy:'M8 8h12v13H8zM4 16V3h12',
  trash:'M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3m-5 4v7m4-7v7',
  edit:'M4 16 17 3l4 4L8 20l-5 1ZM14 6l4 4',
  book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  zoom:'M4 9V4h5m6 0h5v5m0 6v5h-5M4 15v5h5', star:'m12 2 3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1Z',
  stack:'M2 7l10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',
  user:'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21a8 7 0 0 1 16 0',
  folder:'M3 5h7l2 3h9v12H3Z', file:'M5 3h9l5 5v13H5Z M14 3v6h5M9 13h6M9 17h6',
  spark:'M12 2c0 6 4 10 10 10-6 0-10 4-10 10 0-6-4-10-10-10 6 0 10-4 10-10Z'
}
export const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]}"/></svg>`
export const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
export const button = (action,symbol,title,extra='') => `<button data-do="${action}" title="${esc(title)}" aria-label="${esc(title)}" ${extra}>${icon(symbol)}</button>`
export const options = (list,selected) => list.map(name => `<option ${name===selected?'selected':''} value="${esc(name)}">${esc(name)}</option>`).join('')
export const hero = id => fixed.includes(pools[id]) ? `<img class="hero" alt="" src="library/ui/${id}.png">` : icon(id==='colorless'?'spark':'stack')
export const groupIcon = group => hero(Object.keys(pools).find(id => pools[id] === group) || (group==='通用'?'colorless':''))
export const ui = name => `library/ui/${name}.png`
const imgExp = /\[img\]res:\/\/images\/packed\/sprite_fonts\/([a-z_]+)_icon\.png\[\/img\]/g
export const plain = value => value.replace(imgExp, (_,name) => name==='star'?'星星':'能量').replace(/\[\/?\w+\]/g,'')
export const rich = value => esc(value).replace(imgExp, (_,name) => {
  const key = name==='star' ? 'star' : 'energy_' + name.replace('_energy','')
  return `<img class="inline" src="${ui(key)}" alt="${name==='star'?'星星':'能量'}">`
}).replace(/\[(gold|blue|purple|green)\]/g,'<em class="ink-$1">').replace(/\[\/(gold|blue|purple|green)\]/g,'</em>')
const color = c => fixed.includes(pools[c.visual]) ? c.visual : 'colorless'
export function cost(c,face) {
  const orb = (item,text) => `<span class="orb" style="background-image:url(${ui(item)})">${text}</span>`
  return (face.cost==='-1'?'':orb('energy_'+color(c),face.cost)) + (face.stars==='-1'?'':orb('star',face.stars))
}

export function faceHtml(c,face,large=false) {
  const ancient = c.rarity==='Ancient'
  const type = c.type.toLowerCase()
  const form = ['attack','skill','power'].includes(type) ? type : 'skill'
  const picture = `<img class="picture" alt="" decoding="async" src="library/${large?'art':'thumb'}/${face.image}">`
  const frame = (key,klass) => `<img class="${klass}" alt="" src="${ui(key)}">`
  const size = Math.min(9.7,71 / Math.max(1,face.name.length))
  const layers = ancient ? picture + frame('ancient_'+form,'anc-bg') + frame('ancient','outer') :
    frame(type==='quest'?type:form,'outer') + picture + frame('border_'+form,'rim')
  return `<div class="face ${form} ${ancient?'anc':''} ${c.visual} ${c.rarity}">
    ${layers}${frame(ancient?'ancient_banner':'banner','banner')}
    <b class="face-title ${face.level?'up':''}" style="font-size:${size}cqw">${esc(face.name)}</b>
    <span class="plaque">${types[c.type]}</span>
    <div class="price">${cost(c,face)}</div>
    <div class="words"><span>${rich(face.text)}</span></div>
  </div>`
}

export function fitFaces(root) {
  const words = [...root.querySelectorAll('.words')]
  for (let size=7.6; size>=3.6; size-=0.25) {
    const overflow = words.filter(el => el.scrollHeight > el.clientHeight + 1)
    if (!overflow.length) break
    for (const el of overflow) el.style.fontSize = size + 'cqw'
  }
}

export function badge(tag, removable=false) {
  return `<span class="badge g${fixed.indexOf(tag.type)}" title="${esc(tag.type + ' · ' + tag.weight + '  ' + tag.description)}">${esc(tag.name)}${removable?button('unassign','close','移除 '+tag.name,'data-id="'+tag.id+'"'):''}</span>`
}
export const meta = c => `<div class="meta">${hero(c.pool)}${pools[c.pool]}<b>·</b>${types[c.type]}<b>·</b><span class="${c.rarity}">${rarities[c.rarity]}</span>${c.mode==='MultiplayerOnly'?'<b>·</b>多人专属':''}</div>`
