import {actions,db,start,$,dialog,notify} from './store.js'
import {icon,esc} from './view.js'
import {renderCards} from './catalog.js'
import {renderManager} from './manager.js'

document.querySelectorAll('[data-icon]').forEach(el => {el.outerHTML=icon(el.dataset.icon)})
const catalog = $('#catalog')
const manager = $('#manager')

db.render = () => catalog.hidden ? renderManager() : renderCards()
function navigate(tags) {
  catalog.hidden=tags
  manager.hidden=!tags
  $('nav [data-do=cards]').classList.toggle('active',!tags)
  $('nav [data-do=tags]').classList.toggle('active',tags)
  document.title = (tags?'标签管理':'卡牌图鉴') + ' · StsCardTagger'
  db.render()
}
actions.cards = () => navigate(false)
actions.tags = () => navigate(true)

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
    if (dialog.open || e.target.matches('input,textarea,select')) return
    const key = e.key.toLowerCase()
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
