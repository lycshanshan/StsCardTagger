export const pools = {
  ironclad:'铁甲战士', silent:'静默猎手', regent:'储君', necrobinder:'亡灵契约师',
  defect:'故障机器人', fool:'愚者', colorless:'无色', event:'事件', quest:'任务', curse:'诅咒', status:'状态', token:'衍生'
}
export const fixed = ['通用', ...Object.values(pools).slice(0, 6)]
export const types = {Attack:'攻击', Skill:'技能', Power:'能力', Curse:'诅咒', Status:'状态', Quest:'任务'}
export const rarities = {
  Common:'普通', Uncommon:'罕见', Rare:'稀有', Basic:'初始', Ancient:'先古', Event:'事件',
  Quest:'任务', Curse:'诅咒', Status:'状态', Token:'衍生'
}
export const regular = ['Common', 'Uncommon', 'Rare']
export const unique = list => [...new Set(list)]
export const asMap = tags => new Map(tags.map(tag => [tag.id, tag]))
export const fresh = cards => ({
  categories: [...fixed], tags: [], nextId: 1,
  links: Object.fromEntries(cards.map(c => [c.id, []]))
})
export const blankFilters = () => ({
  query:'', full:false, pool:[], type:[], rarity:[], cost:[], stars:[], mode:'',
  tagged:'', category:'', tags:[], logic:'any', order:'default', desc:false
})

export function matches(card, f, state, byId) {
  if (!f.full && !regular.includes(card.rarity)) return false
  if (!f.query.toLowerCase().trim().split(/\s+/).every(part => card.search.includes(part))) return false
  for (const key of ['pool','type','rarity']) {
    if (f[key].length && !f[key].includes(card[key])) return false
  }
  if (f.mode === 'solo' && card.mode === 'MultiplayerOnly') return false
  if (f.mode === 'multi' && card.mode !== 'MultiplayerOnly') return false
  const face = card.faces[0]
  for (const key of ['cost','stars']) {
    const value = face[key]
    if (f[key].length && !f[key].includes(+value >= 4 ? '4+' : value)) return false
  }
  const tags = state.links[card.id]
  if (f.tagged && (f.tagged === 'yes') !== !!tags.length) return false
  if (f.category && !tags.some(id => byId.get(id).type === f.category)) return false
  if (!f.tags.length) return true
  const has = id => tags.includes(id)
  if (f.logic === 'all') return f.tags.every(has)
  if (f.logic === 'exclude') return !f.tags.some(has)
  return f.tags.some(has)
}

const rank = val => val === 'X' ? 90 : val === '-1' ? 100 : +val
const rarityOrder = Object.keys(rarities)
const chinese = new Intl.Collator('zh-CN', {numeric:true})
export function sortCards(cards, f, links) {
  const compare = {
    name:(a,b) => chinese.compare(a.faces[0].name, b.faces[0].name),
    cost:(a,b) => rank(a.faces[0].cost) - rank(b.faces[0].cost),
    rarity:(a,b) => rarityOrder.indexOf(a.rarity) - rarityOrder.indexOf(b.rarity),
    count:(a,b) => links[a.id].length - links[b.id].length,
    default:(a,b) => a.position - b.position
  }[f.order]
  return cards.sort((a,b) => (f.desc ? -1 : 1) * compare(a,b))
}

export function assign(current, ids, remove) {
  return remove ? current.filter(id => !ids.includes(id)) : unique([...current, ...ids])
}

function checkedText(value, label, optional = false) {
  if (typeof value !== 'string' || (!optional && !value.trim()) || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value) || value.length > 32767) {
    throw new Error(label + '无效')
  }
  return optional ? value : value.trim()
}

function tagId(id) {
  if (!Number.isSafeInteger(id) || id < 1 || id >= Number.MAX_SAFE_INTEGER) throw new Error('编号须为正整数')
  return id
}
export function validateTag(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('标签格式有误')
  const name = checkedText(raw.name,'标签名')
  const type = checkedText(raw.type, name + ' 的类别')
  const weight = raw.weight
  if (!Number.isInteger(weight) || weight < 1 || weight > 100) throw new Error(name + ' 的权重须为 1–100 的整数')
  return {id:raw.id == null ? null : tagId(raw.id), name, type, weight,
    description:checkedText(raw.description ?? '', name + ' 的说明', true)}
}

export function validateWorkspace(state, cards) {
  const ids = asMap(state.tags)
  if (ids.size !== state.tags.length || new Set(state.tags.map(t => t.name)).size !== ids.size ||
      !fixed.every(name => state.categories.includes(name)) || !Number.isSafeInteger(state.nextId)) {
    throw new Error('本地标签或类别数据异常')
  }
  for (const tag of state.tags) {
    if (!validateTag(tag).id || tag.id >= state.nextId || !state.categories.includes(tag.type)) throw new Error('本地标签编号或类别异常')
  }
  if (Object.keys(state.links).length !== cards.length || cards.some(({id}) =>
    !Array.isArray(state.links[id]) || state.links[id].some(i => !ids.has(i)))) throw new Error('本地标注与卡库不匹配')
}

export async function readFiles(files, api) {
  const input = {}
  for (const file of files) {
    const ext = file.name.split('.').pop().toLowerCase()
    if (!['xlsx','json','zip'].includes(ext)) throw new Error('请选择 .xlsx、.json 或 .zip 文件')
    const parsed = await api('/api/' + ext, file)
    const data = ext === 'json' ? (Array.isArray(parsed) ? {tags:parsed} : {links:parsed}) : parsed
    for (const key of Object.keys(data)) {
      if (key in input) throw new Error('请一次只导入一份标签定义和一份卡牌标注')
      input[key] = data[key]
    }
  }
  if ('tags' in input && !Array.isArray(input.tags)) throw new Error('标签定义须为列表')
  if ('links' in input && (!input.links || typeof input.links !== 'object' || Array.isArray(input.links))) {
    throw new Error('卡牌标注须为卡牌 ID 与编号列表组成的字典')
  }
  return input
}

function definitions(input, state, replace, plan) {
  const incoming = input.tags.map((raw,i) => {
    try { return validateTag(raw) }
    catch (error) { throw new Error('标签第 ' + (i+1) + ' 项 · ' + error.message) }
  })
  const names = new Map(state.tags.map(t => [t.name,t]))
  const ids = asMap(state.tags)
  const combined = replace ? new Map() : asMap(state.tags)
  const seenNames = new Set(), seenIds = new Set()
  let next = state.nextId
  for (const t of incoming) {
    if (seenNames.has(t.name)) throw new Error('重复标签名「' + t.name + '」')
    seenNames.add(t.name)
    if (t.id) next = Math.max(next,t.id+1)
  }

  // 同名异号时，合并沿用本地编号，替换沿用文件编号。卡牌关联随标签一起迁移。
  for (const t of incoming) {
    const same = names.get(t.name)
    const original = t.id
    if (original && plan.map.has(original)) throw new Error('文件中的编号重复 #' + original)
    if (same && original && same.id !== original) {
      plan.warnings.push('「' + t.name + '」本地 #' + same.id + '，文件 #' + original + '，将使用 #' + (replace ? original : same.id))
      if (!replace) t.id = same.id
    }
    t.id ??= same?.id ?? next++
    if (seenIds.has(t.id)) throw new Error('编号冲突 #' + t.id + '，请检查标签名称和编号')
    seenIds.add(t.id)
    if (original) plan.map.set(original, t.id)
    const prev = ids.get(t.id)
    if (prev && prev.name !== t.name) plan.warnings.push('#' + t.id + '「' + prev.name + '」将改名为「' + t.name + '」')
    combined.set(t.id,t)
  }
  plan.data.tags = [...combined.values()]
  plan.data.nextId = next
  const groups = (input.categories || []).map(c => checkedText(c,'类别名'))
  plan.data.categories = unique([...(replace && input.categories ? fixed : state.categories),
    ...groups, ...plan.data.tags.map(t => t.type)])
}

function cardLinks(input, state, replace, plan) {
  const ids = asMap(plan.data.tags)
  const byName = new Map(plan.data.tags.map(t => [t.name,t.id]))
  const previous = asMap(state.tags)
  const claimed = new Set(state.tags.map(t => byName.get(t.name)).filter(Boolean))
  const localMap = new Map(state.tags.map(t => {
    const renamed = ids.has(t.id) && !claimed.has(t.id)
    return [t.id, byName.get(t.name) ?? (renamed ? t.id : null)]
  }))

  // 仅替换标签定义时保留原有卡牌标注。替换卡牌文件时，文件外的卡牌恢复为空。
  for (const [card, before] of Object.entries(state.links)) {
    plan.data.links[card] = replace && input.links ? [] : unique(before.map(i => localMap.get(i)).filter(Boolean))
  }
  for (const [card, values] of Object.entries(input.links || {})) {
    if (!Object.hasOwn(state.links, card)) {
      plan.warnings.push('跳过未知卡牌 ' + card)
      continue
    }
    if (!Array.isArray(values)) throw new Error(card + ' 的标签须为编号列表')
    const valid = []
    for (const value of values) {
      const id = plan.map.get(tagId(value)) ?? value
      if (ids.has(id)) valid.push(id)
      else plan.warnings.push(card + ' 将跳过未知标签 #' + value)
    }
    plan.data.links[card] = unique([...plan.data.links[card], ...valid])
  }

  // 按卡牌列出新增与移除的关联，以便替换前检查范围。
  for (const [card, before] of Object.entries(state.links)) {
    const now = plan.data.links[card]
    const removed = before.filter(i => !now.includes(localMap.get(i))).map(i => previous.get(i).name)
    const added = now.filter(i => !before.some(b => localMap.get(b) === i)).map(i => ids.get(i).name)
    if (removed.length) plan.removed.push(card + ' · ' + removed.join('、'))
    if (added.length) plan.added.push(card + ' · ' + added.join('、'))
  }
}

export function preview(input, state, replace) {
  const plan = {data:structuredClone(state), map:new Map(), added:[], changed:[], removed:[], warnings:[]}
  if (input.tags) definitions(input,state,replace,plan)
  const before = asMap(state.tags), after = asMap(plan.data.tags)
  for (const t of plan.data.tags) {
    const prev = before.get(t.id)
    if (!prev) plan.added.push('标签 #' + t.id + ' ' + t.name)
    else if (JSON.stringify(t) !== JSON.stringify(prev)) {
      const delta = Object.entries({name:'名称',type:'类别',weight:'权重',description:'说明'})
        .filter(([key]) => prev[key] !== t[key]).map(([key,label]) => label + ' ' + (prev[key] || '空') + ' → ' + (t[key] || '空'))
      if (delta.length) plan.changed.push('#' + t.id + ' ' + t.name + ' · ' + delta.join('，'))
    }
  }
  for (const t of state.tags) if (!after.has(t.id)) plan.removed.push('标签 #' + t.id + ' ' + t.name)
  for (const c of state.categories) if (!plan.data.categories.includes(c)) plan.removed.push('类别 ' + c)
  for (const c of plan.data.categories) if (!state.categories.includes(c)) plan.added.push('类别 ' + c)
  cardLinks(input,state,replace,plan)
  return plan
}
