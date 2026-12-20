// 生成首页「为你推荐」用的人物一句话简介：frontend/public/data/person-intro.json
// ================================================================
// 一级人物取详情页双引号定位语（achievement → historical_position → 简介首句），
// 二级人物取故事页引号里的一句话简介（summary）。
// 输出 id → 文本的紧凑映射，供推荐卡展示，避免首页为一个人物去加载整份朝代 JSON。
//
// 用法：node scripts/build-person-intro.js
const fs = require('fs')
const path = require('path')

const root = path.join(__dirname, '..')
const dataDir = path.join(root, 'frontend', 'public', 'data')
const outFile = path.join(dataDir, 'person-intro.json')

/** 取首句并截断到 max 字（超出补省略号） */
function firstSentence(text, max) {
  const s = (text || '').trim()
  if (!s) return ''
  const first = s.split(/[。；!?！？]/)[0].trim() || s
  return first.length > max ? first.slice(0, max) + '…' : first
}

const files = fs
  .readdirSync(dataDir)
  .filter(f => /^dynasty_\d+\.json$/.test(f))

const out = {}
for (const file of files) {
  const json = JSON.parse(fs.readFileSync(path.join(dataDir, file), 'utf8'))
  for (const p of json.persons || []) {
    if (!p.id) continue
    let text = ''
    if (p.level === 1) {
      const ach = (p.achievement || '').trim()
      if (ach && ach !== p.name && ach.length >= 4) text = ach
      else if ((p.historical_position || '').trim().length > 2) text = p.historical_position.trim()
    }
    if (!text) text = firstSentence(p.summary, p.level === 1 ? 36 : 60)
    if (!text) continue
    // 称号里的分号统一成顿号，读起来更像标签
    out[p.id] = text.replace(/[；;]/g, '、')
  }
}

fs.writeFileSync(outFile, JSON.stringify(out))
console.log(`person-intro: ${Object.keys(out).length} 条 → ${outFile}`)
