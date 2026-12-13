import {regular} from './model.js'

const starters = {
  ironclad:[5,4,'BASH'],
  silent:[5,5,'NEUTRALIZE','SURVIVOR'],
  regent:[4,4,'FALLING_STAR','VENERATE'],
  necrobinder:[4,4,'BODYGUARD','UNLEASH'],
  defect:[4,4,'ZAP','DUALCAST'],
  fool:[5,4,'FOOLISH_SHOT']
}
export const characters = Object.keys(starters)
export const intensities = ['原版','低','中','高','极高','Ultra']
const tuning = [[0,1],[0.5,0.93],[1.25,0.90],[2.5,0.85],[5,0.75],[10,0.60]]
export const rewards = ['普通敌人','精英敌人','首领敌人','普通卡','罕见卡','稀有卡']
const initialOffset = Math.fround(-0.05)

export function startingDeck(hero,ascension) {
  const [strikes,defends,...extra] = starters[hero]
  if (ascension >= 5) extra.push('ASCENDERS_BANE')
  return new Map([['CARD.STRIKE_'+hero.toUpperCase(),strikes],['CARD.DEFEND_'+hero.toUpperCase(),defends],
    ...extra.map(name=>['CARD.'+name,1])])
}

export function newRun(hero,ascension) {
  return {hero,ascension,deck:startingDeck(hero,ascension),intensity:2,kind:0,size:3,offset:initialOffset,round:1}
}

export const countsForScore = c => !['Basic','Curse','Status','Token'].includes(c.rarity)

function measure(deck,byId,state) {
  const tags = new Map(state.tags.map(t=>[t.id,{...t,count:0,contributors:[]}]))
  let total = 0, valid = 0
  for (const [id,qty] of deck) {
    total += qty
    if (!countsForScore(byId.get(id))) continue
    valid += qty
    for (const key of state.links[id]) {
      const t = tags.get(key)
      t.count += qty
      t.contributors.push({id,qty})
    }
  }
  const threshold = Math.max(4,valid/4)
  for (const t of tags.values()) {
    t.limit = t.weight / 100 * (t.type==='通用'?0.1:1)
    t.score = t.limit * Math.min(1,t.count/threshold)
  }
  return {tags,total,valid,threshold}
}

function bucket(ids,tags,level) {
  const [factor,floor] = tuning[level]
  const matched = ids.map(id=>tags.get(id)).sort((a,b)=>b.score-a.score)
  const score = matched.reduce((sum,t,i)=>sum+t.score*(i===0?1:2**(-i-1)),0)
  const weight = 1 + factor*score
  const minimum = matched.every(t=>t.type==='通用') ? Math.min(1,floor*weight) : 0
  return {ids,score,weight,minimum,cards:[]}
}

// 标签集合相同的牌在任意剩余牌池中等概率，按剩余张数合并计算。
function makeGroup(cards,state,tags,level) {
  const groups = new Map()
  for (const c of cards) {
    const ids = [...state.links[c.id]].sort((a,b)=>a-b)
    const key = ids.join(',')
    if (!groups.has(key)) groups.set(key,bucket(ids,tags,level))
    groups.get(key).cards.push(c)
  }
  const bins = [...groups.values()]
  let stride = 1
  for (const b of bins) {
    b.stride = stride
    stride *= b.cards.length+1
  }
  return {bins,length:cards.length}
}

// 原版单牌概率为一个单位。每次锁定触及下限的牌，再分配剩余概率。
function distribution(bins,used,left) {
  let weight = 0, remaining = left
  const odds = new Float64Array(bins.length)
  for (let i=0;i<bins.length;i++) weight += (bins[i].cards.length-used[i])*bins[i].weight
  while (remaining>0) {
    const scale = remaining/weight
    let locked = false
    for (let i=0;i<bins.length;i++) {
      const b = bins[i], amount = b.cards.length-used[i]
      if (!amount || odds[i] || scale*b.weight >= b.minimum) continue
      odds[i] = b.minimum/left
      remaining -= amount*b.minimum
      weight -= amount*b.weight
      locked = true
    }
    if (locked) continue
    for (let i=0;i<bins.length;i++) {
      if (!odds[i]) odds[i] = scale*bins[i].weight/left
    }
    break
  }
  return odds
}

// 稀有阈值可为负。原版先加上罕见概率，随后才与随机数比较。
export function rarityOdds({kind,ascension},offset) {
  if (kind>=2) return regular.map((_,i)=>Number(i===(kind===2?2:kind-3)))
  const scarce = ascension>=7
  const f = Math.fround
  const base = kind===0 ? (scarce?0.0149:0.03) : (scarce?0.05:0.1)
  const rare = f(f(base)+offset)
  const upper = f(rare+f(kind===0?0.37:0.40))
  return [1-upper,upper-Math.max(rare,0),Math.max(rare,0)]
}

function advance(run,offset,r) {
  if (run.kind>=3) return offset
  if (r===2) return initialOffset
  const f = Math.fround
  return Math.min(f(0.4),f(offset+f(run.ascension>=7?0.005:0.01)))
}

// 稀有度变化只取决于先前的稀有度。合并各稀有度最终张数相同的路径。
function mixes(run) {
  const outcomes = new Map(), counts = [0,0,0]
  function visit(slot,offset,p) {
    if (slot===run.size) {
      const key = counts.join(',')
      if (!outcomes.has(key)) outcomes.set(key,{counts:[...counts],chance:0})
      outcomes.get(key).chance += p
      return
    }
    rarityOdds(run,offset).forEach((odds,r)=>{
      if (!odds) return
      counts[r]++
      visit(slot+1,advance(run,offset,r),p*odds)
      counts[r]--
    })
  }
  visit(0,run.offset,1)
  return [...outcomes.values()]
}

function uniform(length,hits,size) {
  const values = [0]
  for (let i=0;i<size;i++) values.push(values[i]+(1-values[i])*hits/(length-i))
  return values
}

function groupChances({bins,length},size) {
  const tags = new Map()
  for (const b of bins) {
    for (const id of b.ids) tags.set(id,(tags.get(id)||0)+b.cards.length)
  }
  const series = count=>({base:uniform(length,count,size),current:new Float64Array(size+1)})
  const cards = bins.map(()=>series(1))
  for (const [id,n] of tags) tags.set(id,series(n))
  if (bins.every(b=>b.weight===bins[0].weight)) {
    for (const row of [...cards,...tags.values()]) row.current.set(row.base)
    return {cards,tags}
  }

  // 混合进制键记录每类已抽张数。只保留本层状态，相同组合的不同顺序合并。
  let paths = new Map([[0,{used:new Uint8Array(bins.length),chance:1}]])
  for (let step=1;step<=size;step++) {
    const next = new Map()
    for (const row of cards) row.current[step]=row.current[step-1]
    for (const row of tags.values()) row.current[step]=row.current[step-1]
    for (const [key,{used,chance}] of paths) {
      const odds = distribution(bins,used,length-step+1)
      const seen = new Set()
      for (let i=0;i<bins.length;i++) if (used[i]) for (const id of bins[i].ids) seen.add(id)
      for (let i=0;i<bins.length;i++) {
        const b=bins[i], amount=b.cards.length-used[i]
        if (!amount) continue
        const p=chance*amount*odds[i]
        cards[i].current[step] += p/b.cards.length
        // 单牌不重复，标签只计这条路径上的首次命中。
        for (const id of b.ids) if (!seen.has(id)) tags.get(id).current[step] += p
        if (step===size) continue
        const after=key+b.stride
        let dest=next.get(after)
        if (!dest) {
          dest={used:used.slice(),chance:0}
          dest.used[i]++
          next.set(after,dest)
        }
        dest.chance+=p
      }
    }
    paths=next
  }
  return {cards,tags}
}

function summarize(rows,rarity,paths) {
  let current=0,base=0,first=0
  rows.forEach((row,r)=>{if (row && rarity[r]) first+=rarity[r]*row.current[1]})
  for (const {counts,chance} of paths) {
    let miss=1,vanilla=1
    rows.forEach((row,r)=>{
      if (!row) return
      miss*=1-row.current[counts[r]]
      vanilla*=1-row.base[counts[r]]
    })
    current+=chance*(1-miss)
    base+=chance*(1-vanilla)
  }
  return {current,base,first,delta:current-base}
}

export function forecast(run,{cards,byId,state}) {
  const stats = measure(run.deck,byId,state)
  const pool = cards.filter(c=>c.pool===run.hero && c.mode!=='MultiplayerOnly')
  const groups = regular.map(r=>makeGroup(pool.filter(c=>c.rarity===r),state,stats.tags,run.intensity))
  const rarity = rarityOdds(run,run.offset), paths=mixes(run)
  const chances = groups.map((group,r)=>groupChances(group,Math.max(...paths.map(path=>path.counts[r]))))
  const entries = new Map()
  for (const [r,group] of groups.entries()) {
    group.bins.forEach((b,i)=>{
      const rates=summarize(chances.map((v,j)=>j===r?v.cards[i]:null),rarity,paths)
      for (const card of b.cards) entries.set(card.id,{...rates,card,score:b.score,ids:b.ids})
    })
  }
  for (const t of stats.tags.values()) {
    Object.assign(t,summarize(chances.map(v=>v.tags.get(t.id)),rarity,paths))
  }
  return {...stats,groups,rarity,entries,links:state.links}
}

function pick(probabilities) {
  let roll = Math.random()
  for (let i=0;i<probabilities.length;i++) {
    roll -= probabilities[i]
    if (roll<0) return i
  }
  return probabilities.findLastIndex(p=>p>0)
}

export function rollReward(run,model) {
  const drawn=[], remaining=model.groups.map(g=>g.bins.map(b=>[...b.cards]))
  let offset=run.offset
  for (let slot=0;slot<run.size;slot++) {
    const r=pick(rarityOdds(run,offset))
    offset=advance(run,offset,r)
    const {bins}=model.groups[r], pool=remaining[r]
    const used=bins.map((b,i)=>b.cards.length-pool[i].length)
    const odds=distribution(bins,used,pool.reduce((n,cards)=>n+cards.length,0))
    const choices=pool[pick(odds.map((p,i)=>p*pool[i].length))]
    drawn.push(choices.splice(Math.floor(Math.random()*choices.length),1)[0])
  }
  return {drawn,offset}
}
