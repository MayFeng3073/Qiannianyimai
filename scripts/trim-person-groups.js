/**
 * 人物分组限流：每栏最多 5 人（保留与事件直接关联、影响更重大者）
 * 用法: node scripts/trim-person-groups.js [--dry]
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const DATA_DIR = path.join(ROOT, 'frontend', 'public', 'data')
const GROUPS = ['leaders', 'participants', 'opponents', 'affected']
const dry = process.argv.includes('--dry')

// 事件 id -> 各组需要【保留】的姓名（未列出的组不动）
const KEEP = {
  106320: { affected: ['秦二世（胡亥）', '李斯', '蒙恬', '冯去疾', '子婴'] },
  107301: { participants: ['张良', '萧何', '陈平', '彭越', '英布'] },
  107302: { participants: ['萧何', '张良', '曹参', '周勃', '卢绾'] },
  107334: { participants: ['邓禹', '冯异', '耿弇', '寇恂', '吴汉'] },
  107335: { participants: ['邓禹', '冯异', '耿弇', '吴汉', '岑彭'] },
  109302: { participants: ['张辽', '曹仁', '徐晃', '吕范', '朱然'] },
  109305: { participants: ['赵云', '魏延', '马谡', '张郃', '曹真'] },
  109312: { participants: ['邓艾', '陈泰', '王经', '郭淮', '夏侯霸'] },
  109338: { participants: ['山涛', '向秀', '刘伶', '阮咸', '王戎'] },
  110343: { participants: ['山涛', '向秀', '刘伶', '阮咸', '王戎'] },
  112301: { participants: ['李世民', '刘文静', '裴寂', '李建成', '李孝恭'] },
  112302: { participants: ['李靖', '李孝恭', '李勣', '李建成', '秦琼'] },
  112305: { participants: ['房玄龄', '杜如晦', '魏征', '长孙无忌', '马周'] },
  112327: { participants: ['裴度', '李绛', '李吉甫', '武元衡', '李愬'] },
  112358: { participants: ['王维', '白居易', '孟浩然', '李商隐', '杜牧'] },
  113317: { participants: ['黄庭坚', '秦观', '晁补之', '张耒', '苏辙'] },
  113323: { leaders: ['赵构', '岳飞', '韩世忠', '吴玠', '刘锜'] },
  114306: { leaders: ['伯颜', '阿术', '刘整', '贾似道', '张世杰'] },
  114332: { leaders: ['刘福通', '徐寿辉', '张士诚', '陈友谅', '方国珍'] },
  117307: { participants: ['朱德', '彭德怀', '李宗仁', '张自忠', '薛岳'] },
  203301: { leaders: ['魏文侯', '齐威王', '秦孝公', '楚悼王', '赵武灵王'] },
  203332: { participants: ['孟子', '庄子', '墨子', '荀子', '韩非'] },
  203345: { participants: ['孟子', '淳于髡', '慎到', '邹衍', '田骈'] }
}

const files = fs.readdirSync(DATA_DIR).filter(f => /^dynasty_\d+\.json$/.test(f))
let changed = 0
for (const f of files) {
  const file = path.join(DATA_DIR, f)
  const d = JSON.parse(fs.readFileSync(file, 'utf-8'))
  let touched = false
  for (const e of d.events || []) {
    const keep = KEEP[e.id]
    if (!keep) continue
    for (const k of GROUPS) {
      if (!keep[k]) continue
      const before = (e.person_groups[k] || []).map(p => p.name)
      const missing = keep[k].filter(n => !before.includes(n))
      if (missing.length) console.log(`  ! ${e.id} ${e.name} ${k} 保留名单不在原数据中：${missing.join('、')}`)
      const next = before.filter(n => keep[k].includes(n))
      const dropped = before.filter(n => !keep[k].includes(n))
      e.person_groups[k] = (e.person_groups[k] || []).filter(p => keep[k].includes(p.name))
      console.log(`${e.id} ${e.name} ${k}: ${before.length} → ${next.length}（移除 ${dropped.join('、')}）`)
      touched = true
      changed++
    }
  }
  if (touched && !dry) fs.writeFileSync(file, JSON.stringify(d, null, 2) + '\n')
}
console.log(`\n共处理 ${changed} 栏${dry ? '（dry-run，未写回）' : ''}`)
