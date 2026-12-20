/**
 * 本地兴趣档案 —— 兴趣标签、行为记录、负反馈、7 天展示记录、当日批次。
 * 全部只存在浏览器 localStorage，不上传、不跨设备同步；清空浏览器数据即视为重置。
 */
export type DomainTag = 'military' | 'culture' | 'thought' | 'tech' | 'politics' | 'emperor'
/** 朝代标签：dyn:112 表示「唐」 */
export type DynastyTag = `dyn:${number}`
export type InterestTag = DomainTag | DynastyTag
export type ItemType = 'person' | 'event' | 'dynasty'
export type BehaviorKind = ItemType | 'search'

/** 领域标签 + 大众辨识度最高的四个朝代，共 10 个 */
export const INTEREST_TAGS: Array<{ id: InterestTag; label: string }> = [
  { id: 'military', label: '军事' },
  { id: 'culture', label: '文化' },
  { id: 'thought', label: '思想' },
  { id: 'tech', label: '科技' },
  { id: 'politics', label: '政治' },
  { id: 'emperor', label: '帝王' },
  { id: 'dyn:112', label: '唐' },
  { id: 'dyn:113', label: '宋' },
  { id: 'dyn:115', label: '明' },
  { id: 'dyn:116', label: '清' }
]

export const isDynastyTag = (tag: InterestTag): tag is DynastyTag => tag.startsWith('dyn:')

export const dynastyIdOfTag = (tag: DynastyTag) => Number(tag.slice(4))

/** 行为记录：浏览人物/事件/朝代、搜索词，都带时间戳用于半衰 */
export interface BehaviorRecord {
  kind: BehaviorKind
  /** 搜索词没有内容 id */
  id?: number
  name: string
  dynastyId?: number
  at: number
}

export interface DislikeRecord {
  type: ItemType
  id: number
  at: number
}

export interface ShownRecord {
  type: ItemType
  id: number
  /** 本地日期序号，用于 7 天去重 */
  day: number
}

const KEYS = {
  profile: 'qny.profile',
  behaviors: 'qny.behaviors',
  dislikes: 'qny.dislikes',
  shown: 'qny.shown',
  batch: 'qny.batch'
} as const

const MAX_BEHAVIORS = 120
const MAX_SHOWN = 200
const DISLIKE_DAYS = 30
const SHOWN_DAYS = 7
const DEDUPE_MS = 10 * 60 * 1000

export const DAY_MS = 86400000
export const MAX_BATCH = 5

/** 本地日期序号：同一天固定、跨天变化 */
export const dayIndex = (d = new Date()) =>
  Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS)

const readJson = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

const writeJson = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* 隐私模式等不可写场景忽略 */
  }
}

/* ---------------- 兴趣标签 ---------------- */

interface ProfileState {
  tags: InterestTag[]
  skipped: boolean
  updatedAt: number
}

const readProfile = (): ProfileState => {
  const p = readJson<ProfileState>(KEYS.profile, { tags: [], skipped: false, updatedAt: 0 })
  const tags = Array.isArray(p?.tags)
    ? p.tags.filter(t => INTEREST_TAGS.some(x => x.id === t))
    : []
  return { tags, skipped: !!p?.skipped, updatedAt: Number(p?.updatedAt) || 0 }
}

export const readTags = (): InterestTag[] => readProfile().tags

/** 选过标签或明确「先随便逛逛」都算完成冷启动 */
export const hasProfile = (): boolean => {
  const p = readProfile()
  return p.skipped || p.tags.length > 0
}

export const saveTags = (tags: InterestTag[]) =>
  writeJson(KEYS.profile, { tags, skipped: false, updatedAt: Date.now() })

export const skipOnboarding = () =>
  writeJson(KEYS.profile, { tags: [], skipped: true, updatedAt: Date.now() })

/* ---------------- 行为记录 ---------------- */

export const readBehaviors = (): BehaviorRecord[] => {
  const arr = readJson<BehaviorRecord[]>(KEYS.behaviors, [])
  if (!Array.isArray(arr)) return []
  return arr.filter(b => b && typeof b.at === 'number' && typeof b.kind === 'string').slice(0, MAX_BEHAVIORS)
}

export function recordBehavior(rec: Omit<BehaviorRecord, 'at'>) {
  const now = Date.now()
  const list = readBehaviors().filter(
    b => !(b.kind === rec.kind && b.id === rec.id && b.name === rec.name && now - b.at < DEDUPE_MS)
  )
  list.unshift({ ...rec, at: now })
  writeJson(KEYS.behaviors, list.slice(0, MAX_BEHAVIORS))
}

/** 详情页访问：由路由统一记录，id 前三位即朝代 id（106001 → 106） */
export function recordVisit(kind: ItemType, id: number) {
  if (!Number.isFinite(id) || id <= 0) return
  recordBehavior({
    kind,
    id,
    name: '',
    dynastyId: kind === 'dynasty' ? id : Math.floor(id / 1000)
  })
}

/* ---------------- 负反馈（30 天衰减） ---------------- */

export const readDislikes = (): DislikeRecord[] => {
  const arr = readJson<DislikeRecord[]>(KEYS.dislikes, [])
  if (!Array.isArray(arr)) return []
  const cutoff = Date.now() - DISLIKE_DAYS * DAY_MS
  return arr.filter(d => d && typeof d.at === 'number' && d.at >= cutoff)
}

export function addDislike(type: ItemType, id: number) {
  const list = readDislikes().filter(d => !(d.type === type && d.id === id))
  list.unshift({ type, id, at: Date.now() })
  writeJson(KEYS.dislikes, list)
}

export function removeDislike(type: ItemType, id: number) {
  writeJson(
    KEYS.dislikes,
    readDislikes().filter(d => !(d.type === type && d.id === id))
  )
}

/* ---------------- 7 天展示记录 ---------------- */

export const readShown = (): ShownRecord[] => {
  const today = dayIndex()
  const arr = readJson<ShownRecord[]>(KEYS.shown, [])
  if (!Array.isArray(arr)) return []
  return arr.filter(s => s && typeof s.day === 'number' && s.day > today - SHOWN_DAYS && s.day <= today)
}

export function markShown(type: ItemType, id: number) {
  const today = dayIndex()
  const list = readShown().filter(s => !(s.type === type && s.id === id))
  list.unshift({ type, id, day: today })
  writeJson(KEYS.shown, list.slice(0, MAX_SHOWN))
}

/* ---------------- 当日「换一批」批次 ---------------- */

export function readBatchIndex(): number {
  const o = readJson<{ day?: number; index?: number }>(KEYS.batch, {})
  if (o?.day !== dayIndex()) return 0
  const i = Number(o.index)
  return Number.isFinite(i) ? Math.max(0, Math.min(MAX_BATCH - 1, i)) : 0
}

export function writeBatchIndex(index: number) {
  writeJson(KEYS.batch, { day: dayIndex(), index })
}

/** 测试用：清空全部本地兴趣档案，回到冷启动状态 */
export function resetInterestProfile() {
  for (const key of Object.values(KEYS)) {
    try {
      localStorage.removeItem(key)
    } catch {
      /* 忽略不可写场景 */
    }
  }
}
