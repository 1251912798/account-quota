/**
 * [INPUT]: 依赖 orca/testing 的 test/assert，依赖 ./quota、./logs、./config、./import、./open-panel 的纯函数
 * [OUTPUT]: 无导出；由 `orca plugin test` 执行
 * [POS]: src 的逻辑守护：响应归一、主席位与实际路由、档位识别（20x = Ultra）、三色阈值、字符进度条、重置时间格式、
 *        状态栏拆项与未配置态、排序、阈值提醒、主域名规范化、Agent 导入文件、自身插件 key、CLI 路径与环境、日志行与 Token 单位
 * [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
 */
import { assert, test } from 'orca/testing'
import { importPaths, parseImport } from './import'
import { effortOf, formatTokens, logTime, modelOf, toLogs } from './logs'
import { cliCandidates, cliEnv, pickOwnKey } from './open-panel'
import {
  currentSlot,
  formatReset,
  nextAlerts,
  pickMe,
  sortAccounts,
  staleItems,
  textBar,
  tierOf,
  toAccounts,
  toneFor,
  toSnapshot,
  toStatusItems,
  unconfiguredItems,
  type Me
} from './quota'
import { normalizeBaseUrl } from './config'

// 用本地时间构造，测试不受机器时区影响：2026-12-01 周二 16:47
const NOW = new Date(2026, 11, 1, 16, 47).getTime()
const at = (min: number) => new Date(NOW + min * 60_000).toISOString()

const me: Me = {
  effectiveSlotEmail: 'max@x.com',
  preferredSlotEmail: 'max@x.com',
  dailyUsedUsd: 132.7,
  total: 3,
  ready: 3,
  slots: [
    { email: 'pro@x.com', tierLabel: 'PRO', tierGroup: 'pro', status: 'healthy', status_text: '正常运行', util_5h: 13, util_7d: 28, has_fable_limit: false },
    {
      email: 'max@x.com',
      tierLabel: 'MAX 5x',
      tierGroup: 'max',
      status: 'healthy',
      status_text: '正常运行',
      util_5h: 30,
      util_7d: 55,
      util_fable_7d: 92,
      has_fable_limit: true,
      resets_5h_at: at(213),
      resets_7d_at: at((2 * 24 + 5) * 60 + 13)
    },
    { email: 'cool@x.com', tierLabel: 'MAX 20x', status: 'healthy', util_5h: 80, util_7d: 70, cooldown_seconds: 30, has_fable_limit: true, util_fable_7d: 10 }
  ]
}

test('probe 响应的 .me 与 me 响应归一为同一形状', () => {
  assert.equal(pickMe({ ok: true, slots: [], me }), me)
  assert.equal(pickMe(me), me)
})

test('状态栏账号取 effectiveSlot，而非第一个槽位', () => {
  assert.equal(currentSlot(me)?.email, 'max@x.com')
})

test('档位识别：PRO → Pro，MAX 5x → Max，MAX 20x → Ultra（即使 tierGroup 都是 max）', () => {
  const t = (slot: { tierGroup?: string; tierLabel?: string }) => {
    const r = tierOf(slot)
    return [r.kind, r.name, r.multiplier]
  }
  assert.deepEqual(t({ tierGroup: 'pro', tierLabel: 'PRO' }), ['pro', 'Pro', null])
  assert.deepEqual(t({ tierGroup: 'max', tierLabel: 'MAX 5x' }), ['max', 'Max', '5x'])
  // ⚠ 接口对 20x 的 tierGroup 也是 max，必须靠倍数判成 Ultra
  assert.deepEqual(t({ tierGroup: 'max', tierLabel: 'MAX 20x' }), ['ultra', 'Ultra', '20x'])
  assert.deepEqual(t({ tierLabel: 'ULTRA' }), ['ultra', 'Ultra', null])
  assert.deepEqual(t({ tierLabel: 'X' }), ['other', 'X', null])
})

test('三色阈值：<50 绿，50–79 橙，≥80 红', () => {
  assert.deepEqual([toneFor(49), toneFor(50), toneFor(79), toneFor(80), toneFor(null)], ['success', 'warning', 'warning', 'danger', 'neutral'])
})

test('字符进度条 5 格，四舍五入并夹在 0–5 格', () => {
  assert.deepEqual([textBar(0), textBar(10), textBar(55), textBar(100), textBar(130), textBar(null)], ['▱▱▱▱▱', '▰▱▱▱▱', '▰▰▰▱▱', '▰▰▰▰▰', '▰▰▰▰▰', '▱▱▱▱▱'])
})

test('重置时间：当天只写时刻，跨天带星期', () => {
  assert.equal(formatReset(at(213), NOW), '3h33m (20:20)')
  assert.equal(formatReset(at((2 * 24 + 5) * 60 + 13), NOW), '2天5h (周四 22:00)')
  assert.equal(formatReset(at(-1), NOW), '已到重置点')
  assert.equal(formatReset(null, NOW), '')
})

test('状态栏拆 4 项：进度在前各按占用上色，档位在后；Pro 隐藏 Fable', () => {
  const items = toStatusItems(me, NOW)
  assert.deepEqual(
    items.map((i) => [i.id, i.text, i.tone, i.visible]),
    [
      ['w5h', '5h ▰▰▱▱▱ 30%', 'success', true],
      ['w7d', '7d ▰▰▰▱▱ 55%', 'warning', true],
      ['fable', 'Fable ▰▰▰▰▰ 92%', 'danger', true],
      ['tier', 'Max', 'accent', true]
    ]
  )
  // 档位项靠图标区分三档：Pro 星、Max 闪电、Ultra 火箭；Pro 用中性色
  assert.equal(items[3].icon, 'zap')
  const tierItem = (email: string) => toStatusItems({ ...me, effectiveSlotEmail: email }, NOW)[3]
  assert.deepEqual([tierItem('pro@x.com').text, tierItem('pro@x.com').icon, tierItem('pro@x.com').tone], ['Pro', 'star', 'neutral'])
  assert.deepEqual([tierItem('cool@x.com').text, tierItem('cool@x.com').icon, tierItem('cool@x.com').tone], ['Ultra', 'rocket', 'accent'])
  assert.ok(items[0].tooltip.includes('3h33m (20:20)'))
  // 进度项不可点，提示里不能诱导点击；只有档位项是入口
  assert.deepEqual(items.map((i) => i.tooltip.includes('点击')), [false, false, false, true])
  const pro = toStatusItems({ ...me, effectiveSlotEmail: 'pro@x.com' }, NOW)
  assert.deepEqual(pro.map((i) => [i.text, i.visible]), [['5h ▰▱▱▱▱ 13%', true], ['7d ▰▱▱▱▱ 28%', true], ['', false], ['Pro', true]])
  // Orca 源码限制 text ≤64、tooltip ≤256
  assert.ok(items.every((i) => i.text.length <= 64 && i.tooltip.length <= 256))
})

test('主席位与实际路由分离时两者各自标记', () => {
  const split = toAccounts({ ...me, preferredSlotEmail: 'pro@x.com' }, NOW)
  assert.deepEqual(split.map((a) => [a.email, a.primary, a.inUse]), [
    ['pro@x.com', true, false],
    ['max@x.com', false, true],
    ['cool@x.com', false, false]
  ])
})

test('排序：主席位默认置顶，其余按最紧的窗口降序', () => {
  const list = toAccounts(me, NOW)
  assert.deepEqual(sortAccounts(list).map((a) => a.email), ['max@x.com', 'cool@x.com', 'pro@x.com'])
  // 比的是各自三个窗口里的最大值：a 的 7d 70 > b 的 5h 60，所以 a 在前，尽管 b 的 5h 更高
  const slots = [{ email: 'p', util_5h: 0, util_7d: 0 }, { email: 'b', util_5h: 60, util_7d: 5 }, { email: 'a', util_5h: 10, util_7d: 70 }]
  const three = toAccounts({ slots, preferredSlotEmail: 'p', effectiveSlotEmail: 'p' }, NOW)
  assert.deepEqual(sortAccounts(three).map((x) => x.email), ['p', 'a', 'b'])
  // 主席位即使最空闲也置顶
  const seat = toAccounts({ ...me, preferredSlotEmail: 'pro@x.com' }, NOW)
  assert.equal(sortAccounts(seat)[0].email, 'pro@x.com')
  const cool = list.find((a) => a.email === 'cool@x.com')
  assert.deepEqual([cool?.status, cool?.statusTone], ['冷却中', 'warning'])
  const banned = toAccounts({ slots: [{ email: 'b', is_banned: true }] }, NOW)[0]
  assert.deepEqual([banned.status, banned.selectable], ['已封禁', false])
})

test('提醒：首次观察只布防；进入红区提醒一次；回落绿区再提醒并重新布防', () => {
  const withFable = (p: number): Me => ({ ...me, slots: me.slots?.map((s) => (s.email === 'max@x.com' ? { ...s, util_fable_7d: p } : s)) })
  const first = nextAlerts({}, withFable(92), NOW)
  assert.equal(first.alerts.length, 0)
  const again = nextAlerts(first.state, withFable(95), NOW)
  assert.equal(again.alerts.length, 0)
  const low = nextAlerts({}, withFable(60), NOW)
  const up = nextAlerts(low.state, withFable(85), NOW)
  assert.deepEqual(up.alerts.map((a) => a.title), ['Fable 额度已用 85%'])
  const mid = nextAlerts(up.state, withFable(60), NOW)
  assert.equal(mid.alerts.length, 0)
  const reset = nextAlerts(mid.state, withFable(3), NOW)
  assert.deepEqual(reset.alerts.map((a) => a.title), ['Fable 额度已恢复'])
})

test('快照在无数据时给出空列表与 null 汇总', () => {
  const s = toSnapshot(
    null,
    { updatedAt: null, refreshing: true, switching: null, error: null, configured: false, baseUrl: '', hasSk: false },
    NOW
  )
  assert.deepEqual([s.accounts, s.dailyUsedUsd, s.total, s.ready, s.configured], [[], null, null, null, false])
})

test('未配置时只留档位项作为入口，进度项全部隐藏', () => {
  const items = unconfiguredItems()
  assert.deepEqual(items.filter((i) => i.visible).map((i) => [i.id, i.text]), [['tier', '额度未配置']])
})

test('主域名规范化：补 https、去路径、只收 https（localhost 例外）', () => {
  const url = (s: string) => {
    const r = normalizeBaseUrl(s)
    return r.ok ? r.url : `ERR:${r.error}`
  }
  assert.equal(url('example.com'), 'https://example.com')
  assert.equal(url(' https://example.com/api/user/me '), 'https://example.com')
  assert.equal(url('https://a.example.com:8443/'), 'https://a.example.com:8443')
  assert.equal(url('http://localhost:3000'), 'http://localhost:3000')
  // ⚠⚠ SK 走 Bearer 头，明文 http 会泄露
  assert.ok(url('http://example.com').startsWith('ERR:'))
  assert.ok(url('').startsWith('ERR:'))
  assert.ok(url('not a url').startsWith('ERR:'))
  assert.ok(url('intranet').startsWith('ERR:'))
})

test('失败时保留上次数据，只把档位项降级为警示', () => {
  const last = toStatusItems(me, NOW)
  const stale = staleItems(last, 'HTTP 502')
  assert.deepEqual(stale.map((i) => i.text), last.map((i) => i.text))
  const byId = (id: string) => stale.find((i) => i.id === id)
  assert.equal(byId('tier')?.tone, 'warning')
  assert.equal(byId('fable')?.tone, 'danger')
  assert.deepEqual(staleItems(null, 'x').map((i) => i.text), ['额度离线'])
})

test('Orca CLI 路径：环境变量优先，其次由 Orca.exe 位置推导', () => {
  assert.deepEqual(cliCandidates({ ORCA_CLI_COMMAND: 'C:\\o\\orca.exe' }, 'C:\\node.exe'), ['C:\\o\\orca.exe'])
  assert.equal(cliCandidates({}, 'F:\\Apps\\Orca\\Orca.exe').length, 1)
  assert.deepEqual(cliCandidates({}, 'C:\\node.exe'), [])
})

test('CLI 环境：worker 缺 APPDATA 时按 home 补回，已有则不动', () => {
  assert.ok(cliEnv({}, 'C:\\Users\\u').APPDATA?.endsWith('Roaming'))
  assert.equal(cliEnv({ APPDATA: 'D:\\x' }, 'C:\\Users\\u').APPDATA, 'D:\\x')
})

test('导入文件：主域名与 SK 必须同时给出，主域名按同一规则规范化', () => {
  assert.deepEqual(parseImport('{"baseUrl":"example.com","sk":" sk-1 "}'), { ok: true, baseUrl: 'https://example.com', sk: 'sk-1' })
  // Windows 记事本 / PowerShell 5 写出的 BOM
  assert.equal(parseImport(String.fromCharCode(0xfeff) + '{"baseUrl":"example.com","sk":"sk-1"}').ok, true)
  // ⚠⚠ 只给主域名会沿用已存 SK，等于把 SK 引向任意地址，必须拒绝
  assert.equal(parseImport('{"baseUrl":"evil.example"}').ok, false)
  assert.equal(parseImport('{"baseUrl":"example.com","sk":"  "}').ok, false)
  assert.equal(parseImport('{"baseUrl":"http://example.com","sk":"sk-1"}').ok, false)
  assert.equal(parseImport('not json').ok, false)
  assert.ok(importPaths('/home/u').file.endsWith('import.json'))
})

test('自身插件 key：按 id 后缀匹配，优先正在运行的那份', () => {
  const list = (plugins: unknown[]) => ({ ok: true, result: { plugins } })
  assert.equal(pickOwnKey(list([{ pluginKey: 'local.quota-monitor', status: 'running' }]), 'quota-monitor'), 'local.quota-monitor')
  assert.equal(
    pickOwnKey(list([{ pluginKey: 'local.quota-monitor', status: 'idle' }, { pluginKey: 'acme.quota-monitor', status: 'running' }]), 'quota-monitor'),
    'acme.quota-monitor'
  )
  // 不能把 id 相似的别人插件当成自己
  assert.equal(pickOwnKey(list([{ pluginKey: 'acme.my-quota-monitor', status: 'running' }]), 'quota-monitor'), null)
  assert.equal(pickOwnKey(null, 'quota-monitor'), null)
})

test('Token 用英文单位 K / M / B / T，保留 3–4 位有效数字', () => {
  assert.deepEqual(
    [formatTokens(174_179_562), formatTokens(14_052_503_991), formatTokens(1_500), formatTokens(999), formatTokens(2.5e12), formatTokens(null)],
    ['174.2M', '14.05B', '1.5K', '999', '2.5T', '—']
  )
})

test('日志：模型简称、思考强度分级、未知取值原样显示', () => {
  assert.deepEqual(modelOf('claude-opus-5-5'), { family: 'opus', name: 'Opus 5.5' })
  assert.deepEqual(modelOf('claude-fable-5-2'), { family: 'fable', name: 'Fable 5.2' })
  assert.deepEqual(modelOf('gpt-x'), { family: '', name: 'gpt-x' })
  assert.deepEqual([effortOf('高 (High)').level, effortOf('高 (High)').label], ['high', '高'])
  assert.deepEqual([effortOf('低 (Low)').level, effortOf('中 (Medium)').level, effortOf('极高 (Max)').level], ['low', 'mid', 'max'])
  // 没见过的取值不猜，原样显示
  assert.deepEqual([effortOf('超强').level, effortOf('超强').label], ['other', '超强'])
})

test('日志：当天只写时刻，跨天带日期；按时间倒序；非 2xx 标失败', () => {
  assert.equal(logTime(new Date(2026, 11, 1, 9, 5, 7).getTime(), NOW), '09:05:07')
  assert.equal(logTime(new Date(2026, 10, 30, 23, 59, 0).getTime(), NOW), '11-30 23:59')
  const logs = toLogs([
    { epoch_ms: 1, model: 'claude-opus-5-5', status_code: 200, cost_usd: 0.1, cache_hit_pct: 99.5 },
    { epoch_ms: 3, model: 'claude-opus-5-5', status_code: 529 },
    { created_at: 2, model: 'claude-opus-5-5' }
  ])
  assert.deepEqual(logs.map((l) => l.at), [2000, 3, 1])
  assert.deepEqual(logs.map((l) => l.ok), [true, false, true])
  assert.equal(toLogs(Array.from({ length: 150 }, (_, i) => ({ epoch_ms: i }))).length, 100)
  assert.deepEqual(toLogs('not an array'), [])
})

test('快照带上今日 / 累计 Token 与日志', () => {
  const s = toSnapshot(
    { ...me, totalTokens: 14_052_503_991, publicPoolBoard: { dailyAccountStars: { myTodayTokens: 174_179_562 } }, recentLogs: [{ epoch_ms: 5, model: 'claude-opus-5-5' }] },
    { updatedAt: NOW, refreshing: false, switching: null, error: null, configured: true, baseUrl: 'https://x.example', hasSk: true },
    NOW
  )
  assert.deepEqual([s.todayTokens, s.totalTokens, s.logs.length], [174_179_562, 14_052_503_991, 1])
})
