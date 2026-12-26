/**
 * 只读体检：事件四维影响力分数分布 + 人物分组每栏人数
 * 用法: node scripts/audit-scores.js
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const DATA_DIR = path.join(ROOT, 'frontend', 'public', 'data')
const GROUPS = ['leaders', 'participants', 'opponents', 'affected']

const files = fs.readdirSync(DATA_DIR).filter(f => /^dynasty_\d+\.json$/.test(f))
const rows = []
const all100 = []
const fourFull = []
const over95 = []
const under80 = []
const groupOver = []

for (const f of files) {
  const d = JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), 'utf-8'))
  const id = d.dynasty?.id
  const name = d.dynasty?.name
  const events = d.events || []
  const scores = []
  let c100 = 0
  let c95 = 0
  let c90 = 0
  let c85 = 0
  let c80 = 0
  let cBelow = 0
  let cFourFull = 0

  for (const e of events) {
    const impacts = e.impacts || []
    if (impacts.length !== 4) continue
    const vals = impacts.map(i => Number(i.score))
    scores.push(...vals)
    const full = vals.filter(v => v === 100).length
    if (full === 4) {
      cFourFull++
      fourFull.push(`[${name}] ${e.name} (${e.id}) 四维全 100`)
    } else if (full >= 2) {
      all100.push(`[${name}] ${e.name} (${e.id}) ${full} 个维度 100：${impacts.map(i => `${i.name}${i.score}`).join(' ')}`)
    }
    for (const v of vals) {
      if (v === 100) c100++
      else if (v >= 95) c95++
      else if (v >= 90) c90++
      else if (v >= 85) c85++
      else if (v >= 80) c80++
      else cBelow++
    }
    if (vals.some(v => v >= 95)) over95.push(`[${name}] ${e.name} (${e.id}) ${impacts.map(i => `${i.name}${i.score}`).join(' ')}`)
    if (vals.some(v => v < 80)) under80.push(`[${name}] ${e.name} (${e.id}) ${impacts.map(i => `${i.name}${i.score}`).join(' ')}`)
  }

  const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0
  rows.push({
    id, name, events: events.length,
    dims: scores.length,
    avg: avg.toFixed(1),
    max: scores.length ? Math.max(...scores) : 0,
    min: scores.length ? Math.min(...scores) : 0,
    c100, c95, c90, c85, c80, cBelow, cFourFull
  })

  for (const e of events) {
    const g = e.person_groups || {}
    const over = GROUPS.filter(k => (g[k] || []).length > 5).map(k => `${k}:${g[k].length}`)
    if (over.length) groupOver.push(`[${name}] ${e.name} (${e.id}) ${over.join(' ')}`)
  }
}

console.log('=== 每个朝代四维分数分布（维度样本数 = 事件数 × 4）===')
console.log('朝代\t事件\t均分\t最低\t最高\t100\t95-99\t90-94\t85-89\t80-84\t<80\t四维全100')
for (const r of rows) {
  console.log(`${r.id} ${r.name}\t${r.events}\t${r.avg}\t${r.min}\t${r.max}\t${r.c100}\t${r.c95}\t${r.c90}\t${r.c85}\t${r.c80}\t${r.cBelow}\t${r.cFourFull}`)
}
const total = rows.reduce((a, r) => ({ d: a.d + r.dims, c: a.c + r.c100 }), { d: 0, c: 0 })
console.log(`\n总维度样本 ${total.d}，100 分 ${total.c} 个（${(total.c / total.d * 100).toFixed(1)}%）`)

console.log(`\n=== 四维全 100（${fourFull.length} 条）===`)
fourFull.forEach(l => console.log(l))
console.log(`\n=== 含 2-3 个 100 的条目（${all100.length} 条）===`)
all100.forEach(l => console.log(l))
console.log(`\n=== 有维度 <80（${under80.length} 条）===`)
under80.forEach(l => console.log(l))
console.log(`\n=== 人物分组某栏 >5 人（${groupOver.length} 条）===`)
groupOver.forEach(l => console.log(l))
