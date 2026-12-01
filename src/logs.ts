/**
 * [INPUT]: 无运行时依赖；输入为 me 响应里的 recentLogs 数组与 token 计数
 * [OUTPUT]: 对外提供 formatTokens、modelOf、effortOf、logTime、toLogs，以及 LogView / ModelView / EffortView 类型
 * [POS]: src 的「最近请求」领域纯函数，与 quota.ts 平级：quota.ts 管额度与账号，这里管请求日志与 token 计数；
 *        worker 经 quota.toSnapshot 调用，panel-view.ts 只渲染结果，quota.test.ts 守护
 * [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
 */

export type RawLog = {
  epoch_ms?: number
  created_at?: number
  model?: string
  thinking_effort?: string
  cache_hit_pct?: number | null
  cost_usd?: number | null
  status_code?: number
  slot_email?: string
  input_tokens?: number
  output_tokens?: number
  cache_read_tokens?: number
  cache_write_tokens?: number
  duration_ms?: number
}

export type ModelView = { family: string; name: string }
export type EffortLevel = 'low' | 'mid' | 'high' | 'max' | 'other'
export type EffortView = { level: EffortLevel; label: string; raw: string }

/** 一行日志：面板只做排版，所有判断在这里做完 */
export type LogView = {
  at: number
  model: ModelView
  effort: EffortView
  cacheHit: number | null
  cost: number | null
  ok: boolean
  status: number | null
  slotEmail: string
  /** 悬停提示：token 明细、耗时、状态码 */
  detail: string
}

// 面板最多展示的日志条数：接口实测给 80 条；再多既看不过来，也会撑大推给面板的快照（上限 256 KiB）
export const MAX_LOGS = 100
// 单条折合官方价达到这个值就标橙：实测日常单条 $0.09–0.26，$0.5 以上值得多看一眼
export const COSTLY_USD = 0.5

// 英文计数单位 K / M / B / T；保留 3–4 位有效数字：174,179,562 → 174.2M，14,052,503,991 → 14.05B
export function formatTokens(n: number | null | undefined): string {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '—'
  const units: [number, string][] = [
    [1e12, 'T'],
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'K']
  ]
  for (const [base, unit] of units) {
    if (Math.abs(n) >= base) {
      const v = n / base
      const digits = Math.abs(v) >= 100 ? 1 : 2
      return `${Number(v.toFixed(digits))}${unit}`
    }
  }
  return String(Math.round(n))
}

// claude-opus-5-5 → { family: 'opus', name: 'Opus 5.5' }；认不出的原样显示，family 为空
export function modelOf(id: string | undefined): ModelView {
  const raw = id ?? ''
  const m = /claude-([a-z]+)-(\d+)-(\d+)/i.exec(raw)
  if (!m) return { family: '', name: raw || '未知模型' }
  const family = m[1].toLowerCase()
  return { family, name: `${family[0].toUpperCase()}${family.slice(1)} ${m[2]}.${m[3]}` }
}

// 接口形如「高 (High)」；中英文任一命中即可。没见过的取值原样显示（level=other），不猜
export function effortOf(raw: string | undefined): EffortView {
  const s = raw ?? ''
  const label = s.split(/\s*[(（]/)[0].trim() || s || '—'
  const level: EffortLevel = /max|极/i.test(s)
    ? 'max'
    : /high|高/i.test(s)
      ? 'high'
      : /med|中/i.test(s)
        ? 'mid'
        : /low|低/i.test(s)
          ? 'low'
          : 'other'
  return { level, label, raw: s }
}

const two = (n: number) => String(n).padStart(2, '0')

// 当天只写 HH:mm:ss；跨天写 MM-DD HH:mm（本机时区，给人看的挂钟时间）
export function logTime(ms: number, now: number): string {
  const d = new Date(ms)
  const hms = `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`
  if (d.toDateString() === new Date(now).toDateString()) return hms
  return `${two(d.getMonth() + 1)}-${two(d.getDate())} ${hms.slice(0, 5)}`
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

export function toLogs(raw: unknown): LogView[] {
  if (!Array.isArray(raw)) return []
  return (raw as RawLog[])
    .map((l): LogView => {
      const at = num(l.epoch_ms) ?? (num(l.created_at) ?? 0) * 1000
      const status = num(l.status_code)
      const detail = [
        l.slot_email ?? '',
        `输入 ${l.input_tokens ?? '—'} · 输出 ${l.output_tokens ?? '—'}`,
        `缓存读 ${formatTokens(l.cache_read_tokens)} · 写 ${formatTokens(l.cache_write_tokens)}`,
        `耗时 ${typeof l.duration_ms === 'number' ? (l.duration_ms / 1000).toFixed(1) : '—'}s · HTTP ${status ?? '—'}`
      ].join('\n')
      return {
        at,
        model: modelOf(l.model),
        effort: effortOf(l.thinking_effort),
        cacheHit: num(l.cache_hit_pct),
        cost: num(l.cost_usd),
        ok: status === null || (status >= 200 && status < 300),
        status,
        slotEmail: l.slot_email ?? '',
        detail
      }
    })
    .sort((a, b) => b.at - a.at)
    .slice(0, MAX_LOGS)
}
