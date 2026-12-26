/**
 * 事件人物分组批量重写（第一批 + 第二批朝代）
 * ==========================================================
 * 规则（沿用三朝试点的结构规范，角色词按「事件类型 × 分组 × 人物类型」取）：
 *   1. 角色词具体化：不用"参与/领导/支持"这类泛词
 *   2. 每栏最多 5 人，可点人物优先，库外身份词（如"犬戎""诸侯"）排后仅占剩余名额
 *   3. 只使用已有人物库与别名映射，不新增人物，不跨组挪人（避免把敌方将领塞进参与者）
 *   4. 取不到就留空
 * 说明：这里的角色是"按身份可判定的安全写法"，不做逐事件的定制动作词；
 *       逐事件定制级仅试点三朝（106/107/112）做过。
 * 输出：scripts/data/person-groups-<dynastyId>.json（再由 apply-person-groups.js 合并）
 * 用法：node scripts/gen-person-groups.js 203 113 110 111 109 117 114 202
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const DATA_DIR = path.join(ROOT, 'frontend', 'public', 'data')
const OUT_DIR = path.join(ROOT, 'scripts', 'data')
const GROUPS = ['leaders', 'participants', 'opponents', 'affected']

/** 角色词库：事件类型 → 分组 → 人物类型 → 候选角色 */
const ROLES = {
  政治事件: {
    leaders: {
      统治者: ['主持朝政', '决策推行'],
      政治人物: ['主持改革', '决策推行'],
      军事人物: ['以兵柄预政'],
      思想人物: ['以学说进言'],
      科技人物: ['以技术受任'],
      fallback: ['主持其事', '决策推行']
    },
    participants: {
      统治者: ['亲预朝议'],
      政治人物: ['参预机要', '奉诏执行', '附议朝议'],
      军事人物: ['以军功受封', '领兵宿卫'],
      思想人物: ['上书言事'],
      科技人物: ['督造工程'],
      fallback: ['参预其事', '奉诏执行']
    },
    opponents: {
      统治者: ['朝议相争'],
      政治人物: ['上疏谏阻'],
      军事人物: ['举兵反抗'],
      思想人物: ['著论驳难'],
      fallback: ['朝议持异', '上疏谏阻']
    },
    affected: {
      统治者: ['受其波及'],
      政治人物: ['遭贬外放'],
      fallback: ['受其波及']
    }
  },
  战争军事: {
    leaders: {
      统治者: ['决策出兵', '调度诸军'],
      军事人物: ['统帅全军', '坐镇中军'],
      政治人物: ['居中调度'],
      思想人物: ['随军谋议'],
      fallback: ['主持军务', '决策出兵']
    },
    participants: {
      军事人物: ['领兵参战', '率部参战', '随军征战'],
      统治者: ['统兵参战'],
      政治人物: ['随军谋议', '督运粮饷'],
      思想人物: ['随军参议'],
      科技人物: ['督造军械'],
      fallback: ['随军效力', '领兵参战']
    },
    opponents: {
      军事人物: ['领兵拒战', '据城坚守'],
      统治者: ['敌对一方'],
      政治人物: ['敌对一方'],
      fallback: ['敌对一方']
    },
    affected: {
      统治者: ['受战乱波及'],
      军事人物: ['受战乱波及'],
      fallback: ['受战乱波及', '流徙避难']
    }
  },
  外交: {
    leaders: {
      统治者: ['主持会盟', '亲与会盟'],
      政治人物: ['主持谈判', '主持会盟'],
      军事人物: ['陈兵施压'],
      fallback: ['主持谈判']
    },
    participants: {
      统治者: ['亲与会盟'],
      政治人物: ['随使参议', '草拟国书'],
      军事人物: ['随行使卫'],
      思想人物: ['随使论辩'],
      fallback: ['随使同行', '随使参议']
    },
    opponents: {
      fallback: ['持异议', '拒盟对峙']
    },
    affected: {
      fallback: ['受盟约波及', '边境受扰']
    }
  },
  思想文化: {
    leaders: {
      思想人物: ['倡立学说', '开宗立派'],
      文化人物: ['领衔著作', '主持讲学'],
      政治人物: ['主持编修'],
      统治者: ['倡行教化'],
      fallback: ['主持其事']
    },
    participants: {
      思想人物: ['从学论辩', '讲学论道'],
      文化人物: ['交游唱和', '编修文献'],
      政治人物: ['参预编修'],
      fallback: ['从学受业', '注疏传习']
    },
    opponents: {
      思想人物: ['著文驳难'],
      政治人物: ['上疏请禁'],
      统治者: ['斥为异端'],
      fallback: ['著文驳难']
    },
    affected: {
      fallback: ['士林震动', '学说受抑']
    }
  },
  科技发明: {
    leaders: {
      科技人物: ['主持研制', '领衔创制'],
      政治人物: ['督造工程'],
      统治者: ['诏令兴造'],
      fallback: ['主持营造']
    },
    participants: {
      科技人物: ['实测校验', '创制器具'],
      政治人物: ['督工督役'],
      文化人物: ['记录成书'],
      fallback: ['试制新器', '督工督役']
    },
    opponents: {
      政治人物: ['奏请停工'],
      fallback: ['指为扰民']
    },
    affected: {
      fallback: ['民生改善', '工役繁重']
    }
  },
  文化艺术: {
    leaders: {
      文化人物: ['领衔创作', '主持修撰'],
      思想人物: ['开宗立派'],
      统治者: ['广集文士'],
      政治人物: ['主持编修'],
      fallback: ['主持其事']
    },
    participants: {
      文化人物: ['唱和应制', '传习技艺'],
      思想人物: ['论辩问难'],
      政治人物: ['搜访遗文'],
      fallback: ['编修文献', '唱和应制']
    },
    opponents: {
      思想人物: ['斥为浮艳'],
      政治人物: ['请禁其书'],
      fallback: ['斥为浮艳']
    },
    affected: {
      fallback: ['文风转向', '士人效仿']
    }
  },
  经济: {
    leaders: {
      政治人物: ['主持推行', '奏请施行'],
      统治者: ['诏令推行'],
      fallback: ['主管财政', '主持推行']
    },
    participants: {
      政治人物: ['督办执行', '核查账籍'],
      军事人物: ['督运军资'],
      fallback: ['督办执行', '奉行新法']
    },
    opponents: {
      政治人物: ['力陈其弊', '请罢新法'],
      统治者: ['下诏罢止'],
      fallback: ['力陈其弊']
    },
    affected: {
      fallback: ['负担加重', '生计改善']
    }
  },
  自然灾害: {
    leaders: {
      统治者: ['下诏赈济', '罪己求言'],
      政治人物: ['主持赈济'],
      fallback: ['主持赈济']
    },
    participants: {
      政治人物: ['督办赈务', '开仓放粮'],
      军事人物: ['督兵救灾'],
      fallback: ['勘察灾情', '督办赈务']
    },
    opponents: {
      政治人物: ['隐匿灾情', '侵吞赈款'],
      fallback: ['隐匿灾情']
    },
    affected: {
      fallback: ['流离失所', '饥殍遍野']
    }
  },
  人物故事: {
    leaders: { fallback: ['事迹主角', '史传主人'] },
    participants: { fallback: ['同僚相与', '师友往还'] },
    opponents: { fallback: ['政见相左', '宿怨对立'] },
    affected: { fallback: ['受其影响', '门生故吏'] }
  }
}

/** 库外身份词（不可点，Event.vue 自动降级为灰标签） */
const GROUP_FALLBACK = { leaders: '主事一方', participants: '随行众人', opponents: '敌方势力', affected: '受其波及' }
const GENERIC = ['领导', '推动', '参与', '支持', '完成', '反对', '见证', '失败方', '胜利方', '受影响']

function loadAllPersons() {
  const map = new Map()
  for (const f of fs.readdirSync(DATA_DIR).filter(f => /^dynasty_\d+\.json$/.test(f))) {
    const d = JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), 'utf-8'))
    for (const p of d.persons || []) if (!map.has(p.name.trim())) map.set(p.name.trim(), p.category || '')
  }
  return map
}

function loadAlias() {
  const src = fs.readFileSync(path.join(ROOT, 'frontend', 'src', 'data', 'personAlias.ts'), 'utf-8')
  const map = {}
  for (const m of src.matchAll(/^\s{2}([\u4e00-\u9fa5（）·]+):\s*'([^']+)',?$/gm)) map[m[1]] = m[2]
  return map
}

const ALL_PERSONS = loadAllPersons()
const ALIAS = loadAlias()
const resolve = name => {
  const n = (name || '').trim()
  if (!n) return undefined
  if (ALL_PERSONS.has(n)) return n
  if (ALIAS[n] && ALL_PERSONS.has(ALIAS[n])) return ALIAS[n]
  return undefined
}

const ids = process.argv.slice(2).map(Number)
if (!ids.length) {
  console.error('用法: node scripts/gen-person-groups.js <dynastyId> [...]')
  process.exit(1)
}

let totalEvents = 0
let totalRoleRewrite = 0
let totalDropped = 0
let totalGray = 0
let totalGenericBefore = 0

for (const id of ids) {
  const file = path.join(DATA_DIR, `dynasty_${id}.json`)
  const d = JSON.parse(fs.readFileSync(file, 'utf-8'))
  const mapping = {}
  let roleRewrite = 0
  let genericBefore = 0
  let coverBefore = 0
  let coverAfter = 0
  let dropped = 0
  let gray = 0

  for (const e of d.events || []) {
    const g = e.person_groups || {}
    for (const k of GROUPS) for (const p of g[k] || []) {
      const role = (p.role || '').trim()
      if (!role || GENERIC.includes(role) || role.includes('参与')) genericBefore++
    }
    coverBefore += GROUPS.filter(k => (g[k] || []).length > 0).length

    const pool = ROLES[e.event_type] || ROLES['政治事件']
    const used = new Set()
    const out = {}

    for (const k of GROUPS) {
      const list = g[k] || []
      const resolvedList = []
      const unresolvedList = []
      for (const p of list) {
        const name = (p.name || '').trim()
        if (!name || used.has(name)) continue
        used.add(name)
        if (resolve(name)) resolvedList.push(name)
        else unresolvedList.push(name)
      }

      const conf = pool[k] || { fallback: ['在事之人'] }
      const counters = {}
      const kept = resolvedList.slice(0, 5).map(name => {
        const cat = ALL_PERSONS.get(resolve(name)) || ''
        const cands = conf[cat] || conf.fallback || ['在事之人']
        const i = counters[cat] = (counters[cat] === undefined ? 0 : counters[cat] + 1)
        return [name, cands[i % cands.length]]
      })
      const room = 5 - kept.length
      if (room > 0) for (const name of unresolvedList.slice(0, room)) kept.push([name, GROUP_FALLBACK[k]])
      dropped += Math.max(0, list.length - kept.length)
      gray += kept.filter(([n]) => !resolve(n)).length
      out[k] = kept
      if (out[k].length) coverAfter++
    }

    for (const k of GROUPS) for (const [name, role] of out[k]) {
      const before = (g[k] || []).find(p => (p.name || '').trim() === name)
      if (before && before.role !== role) roleRewrite++
    }

    mapping[e.id] = out
  }

  fs.writeFileSync(path.join(OUT_DIR, `person-groups-${id}.json`), JSON.stringify(mapping, null, 2) + '\n')

  const groupTotal = Object.values(mapping).reduce((a, m) => a + GROUPS.reduce((x, k) => x + m[k].length, 0), 0)
  console.log(
    `[${id}] ${d.dynasty.name}: 事件 ${(d.events || []).length}，标签 ${groupTotal}，` +
    `角色改写 ${roleRewrite}，泛词 ${genericBefore} → 0，` +
    `四组覆盖 ${(coverBefore / (d.events || []).length).toFixed(2)} → ${(coverAfter / (d.events || []).length).toFixed(2)}，` +
    `灰标签 ${gray}，挤出 ${dropped}`
  )
  totalEvents += (d.events || []).length
  totalRoleRewrite += roleRewrite
  totalDropped += dropped
  totalGray += gray
  totalGenericBefore += genericBefore
}
console.log(`\n合计：${ids.length} 个朝代，${totalEvents} 个事件，角色改写 ${totalRoleRewrite}，泛词 ${totalGenericBefore} → 0，灰标签 ${totalGray}，挤出 ${totalDropped}`)
