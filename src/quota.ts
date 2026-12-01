/**
 * [INPUT]: 依赖 ./logs 的 toLogs；输入为代理网关 /api/user/me 或 /api/user/probe 的 JSON 响应体（qorz.cc 同款接口）
 * [OUTPUT]: 对外提供 pickMe、currentSlot、tierOf、toneFor、textBar、formatReset、toAccounts、sortAccounts、
 *           toSnapshot、toStatusItems、staleItems、nextAlerts 及其类型
 * [POS]: src 的领域层纯函数，把网关响应折叠成状态栏项、面板快照与提醒；worker.ts 与 panel-view.ts 消费，quota.test.ts 守护
 * [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
 */

import { toLogs, type LogView } from './logs'

export type Slot = {
  email?: string
  tierLabel?: string
  tierGroup?: string
  status?: string
  status_text?: string
  is_banned?: boolean
  cooldown_seconds?: number
  util_5h?: number | null
  util_7d?: number | null
  util_fable_7d?: number | null
  has_fable_limit?: boolean
  resets_5h_at?: string | null
  resets_7d_at?: string | null
  resets_fable_7d_at?: string | null
}

export type Me = {
  slots?: Slot[]
  effectiveSlot?: string
  effectiveSlotEmail?: string
  preferredSlot?: string
  preferredSlotEmail?: string
  dailyUsedUsd?: number
  total?: number
  ready?: number
  totalTokens?: number
  publicPoolBoard?: { dailyAccountStars?: { myTodayTokens?: number } }
  recentLogs?: unknown
}

export type Tone = 'neutral' | 'success' | 'warning' | 'danger'
export type WindowKey = '5h' | '7d' | 'Fable'
export const WINDOW_KEYS: readonly WindowKey[] = ['5h', '7d', 'Fable']

export type WindowView = { key: WindowKey; pct: number | null; tone: Tone; reset: string }

export type TierKind = 'pro' | 'max' | 'ultra' | 'other'
/** name：展示名（Pro / Max / Ultra）；multiplier：倍数小字（5x / 20x），PRO 为 null */
export type Tier = { kind: TierKind; name: string; multiplier: string | null }

export type AccountView = {
  email: string
  tier: Tier
  status: string
  statusTone: Tone
  /** 主席位：用户在 select-slot 里选定的 preferredSlot */
  primary: boolean
  /** 网关此刻实际路由到的 effectiveSlot；主席位打满时会与 primary 分离 */
  inUse: boolean
  selectable: boolean
  /** 只含该档位真实存在的窗口：PRO 没有 Fable */
  windows: WindowView[]
}

/** 面板快照：worker 持有、经 quota.snapshot / quota.changed 交给面板；必须是纯 JSON */
export type Snapshot = {
  accounts: AccountView[]
  dailyUsedUsd: number | null
  total: number | null
  ready: number | null
  updatedAt: number | null
  refreshing: boolean
  /** 正在切换为主席位的账号邮箱；切换期间面板禁用其它「设主席位」按钮 */
  switching: string | null
  error: string | null
  /** 主域名与 SK 都已配置；否则面板显示配置表单、状态栏显示「未配置」 */
  configured: boolean
  /** 已规范化的主域名（源站），未配置时为空串；同时是「控制台」打开的地址 */
  baseUrl: string
  /** ⚠⚠ 只告诉面板「SK 是否已存」，SK 本身永不出 worker */
  hasSk: boolean
  /** 今日 token：publicPoolBoard.dailyAccountStars.myTodayTokens */
  todayTokens: number | null
  /** 累计 token：totalTokens */
  totalTokens: number | null
  /** 最近请求，新到旧，最多 MAX_LOGS 条 */
  logs: LogView[]
}

export type StatusItemId = 'tier' | 'w5h' | 'w7d' | 'fable'
export type StatusItem = {
  id: StatusItemId
  text: string
  /** 进度项用三色 Tone；档位项额外可用 accent 区分 Max/Ultra（绿黄红已被额度占用，档位不能借用） */
  tone: Tone | 'accent'
  tooltip: string
  icon?: 'gauge' | 'warning' | 'refresh' | 'star' | 'zap' | 'rocket'
  visible: boolean
}

// ⚠⚠ 三色阈值是状态栏、面板进度条与提醒的唯一来源：<50 绿、50–79 橙(warning)、≥80 红
export const WARN_PCT = 50
export const DANGER_PCT = 80
const BAR_CELLS = 5
// Orca 源码限制：状态栏 text ≤64 字符、tooltip ≤256 字符，超出会被拒
const TOOLTIP_MAX = 256

const ITEM_OF: Record<WindowKey, StatusItemId> = { '5h': 'w5h', '7d': 'w7d', Fable: 'fable' }

// ⚠ probe 响应把用户对象包在 .me 里，me 响应直接就是用户对象；两条路径必须汇成同一形状
export function pickMe(body: unknown): Me {
  const root = (body ?? {}) as { me?: Me } & Me
  return root.me && typeof root.me === 'object' ? root.me : root
}

function findSlot(me: Me, key: string | undefined): Slot | undefined {
  return key ? (me.slots ?? []).find((s) => s.email === key) : undefined
}

// 「当前账号」以网关路由结果 effectiveSlot 为准，而非 preferredSlot——后者只是偏好，打满时会被切走
export function currentSlot(me: Me): Slot | undefined {
  return findSlot(me, me.effectiveSlotEmail ?? me.effectiveSlot) ?? me.slots?.[0]
}

function primarySlot(me: Me): Slot | undefined {
  return findSlot(me, me.preferredSlotEmail ?? me.preferredSlot) ?? currentSlot(me)
}

// 档位三类：PRO → Pro；MAX 5x → Max；MAX 20x → Ultra（用户口径，2026-12-01 确认）。
// ⚠ 接口的 tierGroup 对 5x 与 20x 都是 "max"，所以必须先看 tierLabel 里的倍数，再看 tierGroup
export function tierOf(slot: Pick<Slot, 'tierGroup' | 'tierLabel'>): Tier {
  const label = slot.tierLabel ?? ''
  const n = /(\d+)\s*x/i.exec(label)?.[1]
  const multiplier = n ? `${n}x` : null
  const raw = `${slot.tierGroup ?? ''} ${label}`
  if (/ultra/i.test(raw) || n === '20') return { kind: 'ultra', name: 'Ultra', multiplier }
  if (/max/i.test(raw)) return { kind: 'max', name: 'Max', multiplier }
  if (/pro/i.test(raw)) return { kind: 'pro', name: 'Pro', multiplier: null }
  return { kind: 'other', name: label || '未知档位', multiplier }
}

const TIER_ICON: Record<TierKind, StatusItem['icon']> = { pro: 'star', max: 'zap', ultra: 'rocket', other: 'gauge' }

export function toneFor(pct: number | null): Tone {
  if (pct === null) return 'neutral'
  return pct >= DANGER_PCT ? 'danger' : pct >= WARN_PCT ? 'warning' : 'success'
}

// 状态栏只能放文字，进度条用字符拼；每格 20%，四舍五入
export function textBar(pct: number | null): string {
  const filled = pct === null ? 0 : Math.min(BAR_CELLS, Math.max(0, Math.round((pct / 100) * BAR_CELLS)))
  return '▰'.repeat(filled) + '▱'.repeat(BAR_CELLS - filled)
}

function num(v: number | null | undefined): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

// 「剩余时长 (重置时刻)」：当天只写时刻，跨天带星期，如 3h33m (20:20)、2天5h (周四 22:00)
// ⚠ 用本机时区：重置时刻是给人看的挂钟时间
export function formatReset(iso: string | null | undefined, now: number): string {
  if (!iso) return ''
  const at = Date.parse(iso)
  if (!Number.isFinite(at)) return ''
  const ms = at - now
  if (ms <= 0) return '已到重置点'
  const total = Math.round(ms / 60_000)
  const d = Math.floor(total / 1440)
  const h = Math.floor((total % 1440) / 60)
  const m = total % 60
  const left = d > 0 ? `${d}天${h}h` : h > 0 ? `${h}h${m}m` : `${m}m`
  const date = new Date(at)
  const sameDay = date.toDateString() === new Date(now).toDateString()
  return `${left} (${sameDay ? '' : `${WEEKDAYS[date.getDay()]} `}${hhmm(date)})`
}

function windowsOf(slot: Slot, now: number): WindowView[] {
  const win = (key: WindowKey, v: number | null | undefined, at: string | null | undefined): WindowView => {
    const pct = num(v)
    return { key, pct, tone: toneFor(pct), reset: formatReset(at, now) }
  }
  const list = [win('5h', slot.util_5h, slot.resets_5h_at), win('7d', slot.util_7d, slot.resets_7d_at)]
  // Fable 只对有独立限额的档位有意义，PRO 档的 util_fable_7d 恒为 null
  if (slot.has_fable_limit === true) list.push(win('Fable', slot.util_fable_7d, slot.resets_fable_7d_at))
  return list
}

function statusOf(slot: Slot): { status: string; statusTone: Tone } {
  if (slot.is_banned) return { status: '已封禁', statusTone: 'danger' }
  if ((slot.cooldown_seconds ?? 0) > 0) return { status: '冷却中', statusTone: 'warning' }
  return { status: slot.status_text || slot.status || '未知', statusTone: slot.status === 'healthy' ? 'success' : 'warning' }
}

export function toAccounts(me: Me, now: number): AccountView[] {
  const primary = primarySlot(me)
  const inUse = currentSlot(me)
  return (me.slots ?? []).map((slot) => ({
    email: slot.email ?? '未知账号',
    tier: tierOf(slot),
    ...statusOf(slot),
    primary: slot === primary,
    inUse: slot === inUse,
    selectable: !slot.is_banned,
    windows: windowsOf(slot, now)
  }))
}

// 主席位默认置顶；其余按「最紧的窗口」（三个窗口里占用最高的那个）降序，快用完的号排前面。
// 去掉排序页签后这是唯一排法（2026-12-01 用户确认）
export function sortAccounts(accounts: readonly AccountView[]): AccountView[] {
  const worst = (a: AccountView) => Math.max(-1, ...a.windows.map((w) => w.pct ?? -1))
  return [...accounts].sort((a, b) => Number(b.primary) - Number(a.primary) || worst(b) - worst(a))
}

const finite = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

export function toSnapshot(
  me: Me | null,
  state: Pick<Snapshot, 'updatedAt' | 'refreshing' | 'switching' | 'error' | 'configured' | 'baseUrl' | 'hasSk'>,
  now: number
): Snapshot {
  return {
    accounts: me ? toAccounts(me, now) : [],
    dailyUsedUsd: typeof me?.dailyUsedUsd === 'number' ? me.dailyUsedUsd : null,
    total: me?.total ?? null,
    ready: me?.ready ?? null,
    todayTokens: finite(me?.publicPoolBoard?.dailyAccountStars?.myTodayTokens),
    totalTokens: finite(me?.totalTokens),
    logs: me ? toLogs(me.recentLogs) : [],
    ...state
  }
}

function clip(s: string): string {
  return s.length <= TOOLTIP_MAX ? s : `${s.slice(0, TOOLTIP_MAX - 1)}…`
}

const CLICK_HINT = '点击查看全部账号'

// 未配置主域名或 SK：只留档位项作为入口，点开面板即是配置表单
export function unconfiguredItems(): StatusItem[] {
  return [
    ...WINDOW_KEYS.map((k) => ({ id: ITEM_OF[k], text: '', tone: 'neutral' as Tone, tooltip: '', visible: false })),
    { id: 'tier', text: '额度未配置', tone: 'warning', icon: 'warning', tooltip: '点击配置代理主域名和 SK', visible: true }
  ]
}

// 状态栏拆成 4 个相邻项：一个状态栏项只能整体一种颜色，拆开后每个窗口才能按自己的占用上色。
// 三个进度项只展示、不可点（清单里不挂 command），唯一入口是排在最后的档位项，故只有它的提示写「点击」
export function toStatusItems(me: Me, now: number): StatusItem[] {
  const slot = currentSlot(me)
  if (!slot) {
    return [
      ...WINDOW_KEYS.map((k) => ({ id: ITEM_OF[k], text: '', tone: 'neutral' as Tone, tooltip: '', visible: false })),
      { id: 'tier', text: '无账号', tone: 'warning', icon: 'warning', tooltip: '名下没有可用槽位', visible: true }
    ]
  }
  const windows = windowsOf(slot, now)
  const { status } = statusOf(slot)
  const t = tierOf(slot)
  // 档位项靠「图标 + 文字」区分三档；颜色只有中性与强调两种可用：Pro 中性，Max / Ultra 强调
  const tier: StatusItem = {
    id: 'tier',
    text: t.name,
    tone: slot.is_banned ? 'danger' : t.kind === 'max' || t.kind === 'ultra' ? 'accent' : 'neutral',
    icon: slot.is_banned ? 'warning' : TIER_ICON[t.kind],
    tooltip: clip(`${slot.email ?? '未知账号'} · ${slot.tierLabel ?? ''} · ${status}\n${CLICK_HINT}`),
    visible: true
  }
  // 返回顺序与清单里的显示顺序一致（进度在前、档位在后），日志拼接也按此顺序
  return [
    ...WINDOW_KEYS.map((key): StatusItem => {
      const w = windows.find((x) => x.key === key)
      if (!w) return { id: ITEM_OF[key], text: '', tone: 'neutral', tooltip: '', visible: false }
      return {
        id: ITEM_OF[key],
        text: `${key} ${textBar(w.pct)} ${w.pct === null ? '—' : `${w.pct}%`}`,
        tone: w.tone,
        tooltip: clip(`${key} 窗口 ${w.pct ?? '—'}%${w.reset ? ` · ${w.reset} 后重置` : ''}`),
        visible: true
      }
    }),
    tier
  ]
}

// 网络抖动时保留上一份数据，只把档位项换成警示并在其提示里写明原因——比整条清空更有信息量
export function staleItems(last: StatusItem[] | null, error: string): StatusItem[] {
  const warn: StatusItem = { id: 'tier', text: '额度离线', tone: 'warning', icon: 'warning', tooltip: clip(error), visible: true }
  if (!last) return [warn]
  return last.map((item) =>
    item.id === 'tier' ? { ...item, tone: 'warning', icon: 'warning', tooltip: clip(`⚠ ${error}\n—— 以下为上次数据 ——\n${item.tooltip}`) } : item
  )
}

/** key = `${email}:${window}`，值为「已在红区提醒过」；未出现的 key 视为首次观察 */
export type AlertState = Record<string, boolean>

// 手机唯一可达的通道是插件通知（Orca 转发为手机推送），只在跨越阈值的那一刻发，避免每轮轮询刷屏：
// 进入红区（≥80）提醒一次；回落到绿区（<50，通常是窗口重置）再提醒一次并重新布防。
// ⚠ 首次观察只布防不提醒：worker 每次重启都会「首次」看到数据，否则重启即误报
export function nextAlerts(state: AlertState, me: Me, now: number): { state: AlertState; alerts: { title: string; body: string }[] } {
  const slot = currentSlot(me)
  if (!slot?.email) return { state, alerts: [] }
  const next: AlertState = { ...state }
  const alerts: { title: string; body: string }[] = []
  for (const w of windowsOf(slot, now)) {
    if (w.pct === null) continue
    const key = `${slot.email}:${w.key}`
    const seen = key in state
    if (!seen) {
      next[key] = w.pct >= DANGER_PCT
      continue
    }
    if (w.pct >= DANGER_PCT && !state[key]) {
      next[key] = true
      alerts.push({ title: `${w.key} 额度已用 ${w.pct}%`, body: `${slot.email}${w.reset ? ` · ${w.reset} 后重置` : ''}` })
    } else if (w.pct < WARN_PCT && state[key]) {
      next[key] = false
      alerts.push({ title: `${w.key} 额度已恢复`, body: `${slot.email} 当前 ${w.pct}%` })
    }
  }
  return { state: next, alerts }
}
