import {actions,db,start,$,notify} from './store.js'
import {icon,esc} from './view.js'
import {renderCards} from './catalog.js'
import {renderManager} from './manager.js'
import {renderSimulator} from './simulator.js'

document.querySelectorAll('[data-icon]').forEach(el => {el.outerHTML=icon(el.dataset.icon)})
const catalog = $('#catalog')
const manager = $('#manager')
const simulator = $('#simulator')

const tabs = {cards:[catalog,renderCards],tags:[manager,renderManager],simulate:[simulator,renderSimulator]}
db.render = renderCards
for (const [key,[page,render]] of Object.entries(tabs)) {
  actions[key] = () => {
    for (const [other] of Object.values(tabs)) other.hidden = other!==page
    for (const item of document.querySelectorAll('nav button')) {
      item.classList.toggle('active',item.dataset.do===key)
      if (item.dataset.do===key) document.title=item.textContent+' · StsCardTagger'
    }
    $('#sim-nav').hidden=simulator.hidden
    db.render = render
    db.render()
  }
}

async function init() {
  try {
    await start()
  } catch (error) {
    catalog.innerHTML = `<div class="empty"><h2>载入失败</h2>${esc(error.message)}<a href="/">重新载入</a></div>`
    $('#save').textContent = '未载入'
    console.error(error)
    return
  }
  document.addEventListener('click',async event => {
    const el = event.target.closest('[data-do]')
    if (!el || el.disabled) return
    try {await actions[el.dataset.do](el)}
    catch (error) {notify(error.message);console.error(error)}
  })
  document.addEventListener('keydown',e=>{
    if (document.querySelector('dialog[open]') || e.target.matches('input,textarea,select')) return
    const key = e.key.toLowerCase()
    if (!simulator.hidden) {
      if (key==='/' && $('#sim-add:not(:disabled)')) {
        e.preventDefault()
        actions.simAdd()
      }
      return
    }
    if ((e.ctrlKey || e.metaKey) && ['z','y'].includes(key)) {
      e.preventDefault()
      if (key==='y' || e.shiftKey) actions.redo()
      else actions.undo()
    } else if (key==='/') {
      e.preventDefault()
      $(catalog.hidden?'#manager-query':'#query').focus()
    } else if (!catalog.hidden && !$('#selection').hidden && key==='escape') actions.batch()
    else if (!catalog.hidden && $('#selection').hidden && ['arrowleft','arrowright'].includes(key)) {
      if (key==='arrowleft') actions.prev()
      else actions.next()
    }
  })
}
init()
