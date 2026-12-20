/**
 * 混合推荐引擎：人物 / 事件 / 朝代同一个候选池打分，谁高谁上。
 * 打分项：朝代兴趣 ×3、兴趣标签 ×2、内容关联 ×2、知名度 ×1.5，并叠加
 * 7 天去重、不感兴趣（30 天）、与今日一史/热门人物互斥、同类连推降权。
 * 纯前端计算，数据全部来自本地兴趣档案。
 */
import {
  DAY_MS,
  INTEREST_TAGS,
  dayIndex,
  dynastyIdOfTag,
  isDynastyTag,
  readBehaviors,
  readDislikes,
  readShown,
  readTags,
  type DomainTag,
  type ItemType
} from './interestProfile'
import { relatedDynastyRefs } from './dynastyRelations'

export interface RecEntry {
  t: 'd' | 'p' | 'e' | 'k'
  i?: number
  n: string
  s: string
  d?: number
  o?: string
  w?: number
  l?: number
}

export interface RecDynasty {
  id: number
  name: string
  duration: string
  summary: string
}

export interface RecCandidate {
  type: ItemType
  id: number
  name: string
  dynastyId: number
  dynastyName: string
  /** 二级人物需要跳故事页 */
  level?: number
  desc: string
  reason: string
  actionLabel: string
  score: number
}

const TYPE_WORD: Record<ItemType, string> = { person: '人物', event: '事件', dynasty: '朝代' }
const ACTION_LABEL: Record<ItemType, string> = {
  person: '查看人物',
  event: '查看事件',
  dynasty: '进入朝代'
}

/** 兴趣标签 → 内容关键词（名称/副标题/简介里出现即算命中） */
const TAG_RULES: Record<DomainTag, RegExp> = {
  military: /(战|役|征|伐|兵|军|将|帅|围|攻|叛|起义|武|阵|烽|戍|捷|败)/,
  culture: /(诗|词|曲|文|赋|书|画|乐|舞|典籍|文学|艺术|书院|小说|戏|印|刻)/,
  thought: /(儒|道|法家|墨|佛|禅|理学|心学|思想|学派|诸子|百家|经学|玄学|宗教|学说|礼)/,
  tech: /(发明|科技|历法|天文|算|数|医|药|水利|工程|造|冶|铸|农|织|测量|仪器|器械)/,
  politics: /(变|改革|新政|制度|官|政|律|法|赋|税|集权|外交|盟|条约|朝廷|党|治)/,
  emperor: /(皇|帝|王|君|后|太后|可汗|单于|摄政|即位|登基|禅位|统治)/
}

const mulberry32 = (seed: number) => {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 时间衰减：halflife 天权重减半 */
const decay = (at: number, now: number, halflife: number) =>
  Math.pow(0.5, Math.max(0, now - at) / DAY_MS / halflife)

const firstSentence = (text: string) => {
  const s = (text || '').split(/[。；]/)[0]
  return s ? s + '。' : ''
}

const personDesc = (s: string) => {
  const parts = (s || '').split(' · ')
  return parts.length > 1 ? parts.slice(1).join(' · ') : s || ''
}

export interface RecommendOptions {
  entries: RecEntry[]
  dynasties: RecDynasty[]
  /** 今日一史、热门人物等已占用内容，直接排除 */
  excluded?: Array<{ type: ItemType; id: number }>
  /** 已被其他卡片使用的朝代，降权但不禁用 */
  usedDynasties?: number[]
  /** 人物 id → 一句话简介（详情页引号里的定位语） */
  personIntros?: Map<number, string>
}

export function buildRecommendations(opts: RecommendOptions): RecCandidate[] {
  const now = Date.now()
  const today = dayIndex()
  const tags = readTags()
  const behaviors = readBehaviors()
  const shown = readShown()

  const domainTags = tags.filter((t): t is DomainTag => !isDynastyTag(t))
  const dynastyTags = new Set(tags.filter(isDynastyTag).map(dynastyIdOfTag))

  const blocked = new Set<string>()
  for (const x of opts.excluded || []) blocked.add(`${x.type}:${x.id}`)
  for (const d of readDislikes()) blocked.add(`${d.type}:${d.id}`)
  // 今天已展示的留在池里（否则列表前移会让卡片当场跳走），跨天后再去重
  for (const s of shown) if (s.day !== today) blocked.add(`${s.type}:${s.id}`)

  // 朝代兴趣权重：只认真实浏览过的行为（带时间戳，7 天半衰）
  const dynWeight = new Map<number, number>()
  for (const b of behaviors) {
    if (b.dynastyId) dynWeight.set(b.dynastyId, (dynWeight.get(b.dynastyId) || 0) + decay(b.at, now, 7))
  }
  let maxDyn = 0
  for (const w of dynWeight.values()) maxDyn = Math.max(maxDyn, w)
  const topDyn = [...dynWeight.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2)

  const lastSearch = behaviors.find(b => b.kind === 'search' && b.dynastyId)
  const used = new Set(opts.usedDynasties || [])
  const dynName = new Map(opts.dynasties.map(d => [d.id, d.name]))

  const out: RecCandidate[] = []

  const push = (
    type: ItemType,
    id: number,
    name: string,
    dynastyId: number,
    subtitle: string,
    desc: string,
    weight: number,
    level?: number
  ) => {
    if (!id || blocked.has(`${type}:${id}`)) return
    const text = `${name} ${subtitle} ${desc}`
    const hits = domainTags.filter(t => TAG_RULES[t].test(text))
    const dynastyHit = dynastyTags.has(dynastyId)
    const dynAffinity = maxDyn ? (dynWeight.get(dynastyId) || 0) / maxDyn : 0
    let link = 0
    for (const [rid, w] of topDyn) {
      if (rid !== dynastyId && relatedDynastyRefs(rid).some(r => r.id === dynastyId)) {
        link = Math.max(link, maxDyn ? w / maxDyn : 0)
      }
    }
    const popularity = Math.min(1, Math.max(0, weight) / 100)
    const jitter = mulberry32(today * 104729 + id)() * 0.6
    const penalty = used.has(dynastyId) ? 1.5 : 0
    const tagScore = hits.length + (dynastyHit ? 1 : 0)
    const score = 3 * dynAffinity + 2 * tagScore + 2 * link + 1.5 * popularity + jitter - penalty

    const dname = dynName.get(dynastyId) || ''
    const word = TYPE_WORD[type]
    let reason = '本周精选'
    if (lastSearch && lastSearch.dynastyId === dynastyId) {
      reason = `你搜过「${lastSearch.name}」· 同朝${word}`
    } else if (topDyn[0] && topDyn[0][0] === dynastyId) {
      reason = `你刚看过「${dname}」· 同朝${word}`
    } else if (link > 0) {
      const src = topDyn.find(([rid]) => relatedDynastyRefs(rid).some(r => r.id === dynastyId))
      reason = `你刚看过「${dynName.get(src?.[0] || 0) || ''}」· 相关${word}`
    } else if (dynastyHit) {
      reason = `你选了「${dname}」`
    } else if (hits.length) {
      const label = INTEREST_TAGS.find(t => t.id === hits[0])?.label || ''
      reason = `${label} · ${dname}`
    }

    out.push({
      type,
      id,
      name,
      dynastyId,
      dynastyName: dname,
      level,
      desc,
      reason,
      actionLabel: ACTION_LABEL[type],
      score
    })
  }

  for (const d of opts.dynasties) {
    push('dynasty', d.id, d.name, d.id, d.duration, firstSentence(d.summary), 60)
  }
  for (const e of opts.entries) {
    if (!e.i) continue
    const did = e.d || Math.floor(e.i / 1000)
    if (e.t === 'p') {
      // 优先用人物自己的定位语/简介，比「文化人物 · 712年—770年」更有代入感
      const intro = opts.personIntros?.get(e.i)
      push('person', e.i, e.n, did, e.s, intro || personDesc(e.s), e.w || 10, e.l)
    } else if (e.t === 'e') push('event', e.i, e.n, did, e.s, e.o || e.s, e.w || 10)
  }

  out.sort((a, b) => b.score - a.score || a.id - b.id)
  // 同类连推降权：同一类型连续出现第三次起分数减半，重新排序
  for (let pass = 0; pass < 2; pass++) {
    let last: ItemType | '' = ''
    let streak = 0
    for (const c of out) {
      if (c.type === last) streak += 1
      else {
        last = c.type
        streak = 1
      }
      if (streak >= 3) c.score *= 0.5
    }
    out.sort((a, b) => b.score - a.score || a.id - b.id)
  }
  return out
}
