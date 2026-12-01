/**
 * [INPUT]: 依赖 orca/worker 的 OrcaWorkerApi（statusBar.update、notifications.show、commands、panels、settings、secrets），
 *          依赖 node:fs/promises 与 node:os（导入文件），依赖 ./http、./quota、./config、./import、./open-panel
 * [OUTPUT]: 默认导出 activate(orca)；导出 deactivate()
 * [POS]: 插件唯一状态持有者与副作用边界：读写配置（主域名→settings，SK→加密 secrets）、轮询 me、按需 probe、切换主席位、轮询 Agent 导入文件，
 *        把结果推给状态栏、面板与手机通知
 * [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
 */
import type { OrcaWorkerApi } from 'orca/worker'
import './protocol'
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { normalizeBaseUrl } from './config'
import { requestJson } from './http'
import { importPaths, parseImport, type ImportResult } from './import'
import { openPanel } from './open-panel'
import {
  nextAlerts,
  pickMe,
  staleItems,
  toSnapshot,
  toStatusItems,
  unconfiguredItems,
  type AlertState,
  type Me,
  type Snapshot,
  type StatusItem
} from './quota'

// ⚠ 实测代理（qorz.cc）响应常在 6–30 秒之间，超时给足，否则慢网下永远显示离线
const REQUEST_TIMEOUT_MS = 60_000
const SK_SECRET = 'sk'
// 导入文件只需「几秒内生效」：Agent 写完就等回执，3 秒一查足够，stat 级开销可忽略
const IMPORT_POLL_MS = 3_000

type Kind = 'me' | 'probe'
type Config = { baseUrl: string; sk: string; interval: number; notify: boolean }

let timer: ReturnType<typeof setTimeout> | undefined
let stopped = false
let importTimer: ReturnType<typeof setInterval> | undefined

export default function activate(orca: OrcaWorkerApi): void {
  stopped = false
  // 状态只此一份：状态栏、面板、通知都从这里派生，杜绝几处显示不一致
  let me: Me | null = null
  let updatedAt: number | null = null
  let error: string | null = null
  let switching: string | null = null
  let lastItems: StatusItem[] | null = null
  let alertState: AlertState = {}
  // 最近一次读到的配置摘要，只供快照使用；SK 本身不进快照
  let baseUrl = ''
  let hasSk = false
  // 后发请求优先：响应慢时轮询、probe、切换可能交错，只让最新一次落地
  let seq = 0
  let inflight = 0

  const snapshot = (): Snapshot =>
    toSnapshot(
      me,
      { updatedAt, refreshing: inflight > 0, switching, error, configured: baseUrl !== '' && hasSk, baseUrl, hasSk },
      Date.now()
    )

  // 面板每次都推；状态栏在首次拿到数据前没有可显示的项，保持清单里的占位
  async function publish(items: StatusItem[] | null): Promise<void> {
    orca.panels.post('quota.changed', snapshot())
    if (!items) return
    await Promise.all(
      items.map((item) =>
        orca.host.call('statusBar.update', item).catch((e) => orca.log(`statusBar.update(${item.id}) 失败：${String(e)}`))
      )
    )
  }

  const refreshingItems = () => lastItems && lastItems.map((i) => (i.id === 'tier' ? { ...i, icon: 'refresh' as const } : i))

  async function config(): Promise<Config> {
    const s = await orca.settings.get()
    const url = normalizeBaseUrl(String(s.baseUrl ?? ''))
    const sk = (await orca.secrets.get(SK_SECRET)) ?? ''
    baseUrl = url.ok ? url.url : ''
    hasSk = sk !== ''
    return { baseUrl, sk, interval: Math.max(15, Number(s.intervalSeconds) || 60), notify: s.notify !== false }
  }

  // 换了代理就是换了一批账号：旧数据、旧提醒布防都作废
  function forgetAccounts(): void {
    me = null
    updatedAt = null
    error = null
    lastItems = null
    alertState = {}
  }

  async function call(cfg: Config, path: string, method: 'GET' | 'POST', body?: unknown): Promise<unknown> {
    const res = await requestJson(`${cfg.baseUrl}${path}`, {
      method,
      headers: { Authorization: `Bearer ${cfg.sk}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      timeoutMs: REQUEST_TIMEOUT_MS
    })
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`HTTP ${res.status}：${(res.body as { error?: string } | null)?.error ?? '无响应体'}`)
    }
    return res.body
  }

  function describe(e: unknown): string {
    // node:https 的网络错误把 errno 放在 code 上（ENOTFOUND、ECONNRESET…），拼进来便于断案
    const code = (e as { code?: string })?.code
    return (e instanceof Error ? e.message : String(e)) + (code ? `（${code}）` : '')
  }

  async function notify(cfg: Config, next: Me): Promise<void> {
    const result = nextAlerts(alertState, next, Date.now())
    alertState = result.state
    if (!cfg.notify) return
    for (const a of result.alerts) {
      await orca.host.call('notifications.show', a).catch((e) => orca.log(`notifications.show 失败：${String(e)}`))
    }
  }

  // 一次「请求 → 落地」的完整生命周期；op 用当前配置取回新的 me
  async function run(label: string, op: (cfg: Config) => Promise<Me>): Promise<Snapshot> {
    const cfg = await config()
    if (!cfg.baseUrl || !cfg.sk) {
      forgetAccounts()
      await publish(unconfiguredItems())
      return snapshot()
    }
    const mine = ++seq
    inflight++
    try {
      await publish(refreshingItems())
      const next = await op(cfg)
      if (mine === seq) {
        me = next
        updatedAt = Date.now()
        error = null
        const items = toStatusItems(me, updatedAt)
        const text = (list: StatusItem[] | null) => list?.filter((i) => i.visible).map((i) => i.text).join(' | ')
        // 只在显示变化时记一行：`orca plugin logs` 可追溯，又不随轮询刷屏
        if (text(items) !== text(lastItems)) orca.log(`${label}: ${text(items)}`)
        lastItems = items
        await notify(cfg, me)
      }
    } catch (e) {
      const message = describe(e)
      orca.log(`${label} 失败：${message}`)
      if (mine === seq) error = message
    } finally {
      inflight--
    }
    // ⚠ 必须在 inflight-- 之后发布，否则面板收到的最后一帧仍是 refreshing=true，按钮永久禁用
    if (mine === seq) await publish(error ? staleItems(lastItems, error) : lastItems)
    return snapshot()
  }

  const refresh = (kind: Kind) =>
    run(kind, async (cfg) =>
      pickMe(await call(cfg, `/api/user/${kind}`, kind === 'probe' ? 'POST' : 'GET', kind === 'probe' ? {} : undefined))
    )

  async function selectSlot(slotId: string): Promise<Snapshot> {
    if (switching) return snapshot()
    switching = slotId
    try {
      // 切换接口的响应不含完整用户对象，按约定再拉一次 me 作为唯一真相
      return await run('select-slot', async (cfg) => {
        await call(cfg, '/api/user/select-slot', 'POST', { slotId })
        return pickMe(await call(cfg, '/api/user/me', 'GET'))
      })
    } finally {
      switching = null
      orca.panels.post('quota.changed', snapshot())
    }
  }

  // 配置只由 worker 写：主域名进 settings（设置页也能看），SK 进加密 secrets，面板拿不到也存不了明文
  async function saveConfig(input: { baseUrl: string; sk?: string }): Promise<{ error: string | null }> {
    const url = normalizeBaseUrl(input.baseUrl)
    if (!url.ok) return { error: url.error }
    const sk = input.sk?.trim() ?? ''
    const before = await config()
    if (!sk && !before.sk) return { error: '请填写 SK' }
    if (sk) await orca.secrets.set(SK_SECRET, sk)
    if (url.url !== before.baseUrl) forgetAccounts()
    await orca.settings.set('baseUrl', url.url)
    // 只改 SK 时 settings 不会变、onDidChange 不触发，所以这里主动重启一次
    restart()
    return { error: null }
  }

  // setTimeout 链而非 setInterval：上一轮没回来就不叠加新请求
  // ⚠ 改设置会重启循环；用代号作废旧链，否则旧链 await 回来后会再挂一个定时器，形成双轮询
  let generation = 0
  async function loop(gen: number) {
    if (stopped || gen !== generation) return
    if (inflight === 0) await refresh('me')
    const { interval } = await config()
    if (stopped || gen !== generation) return
    timer = setTimeout(() => void loop(gen), interval * 1000)
  }
  function restart() {
    if (timer) clearTimeout(timer)
    void loop(++generation)
  }

  orca.panels.handle('quota.snapshot', async () => {
    await config()
    return snapshot()
  })
  orca.panels.handle('quota.probe', () => refresh('probe'))
  orca.panels.handle('quota.selectSlot', ({ slotId }) => selectSlot(slotId))
  orca.panels.handle('quota.saveConfig', (input) => saveConfig(input))
  // 点档位项：先开面板（毫秒级）再 probe（十几秒）；未配置时面板即是配置表单，run 会直接返回
  orca.commands.register('quota.refresh', async () => {
    void openPanel((m) => orca.log(m))
    const s = await refresh('probe')
    return !s.configured ? '请在面板里配置主域名和 SK' : s.error ? `刷新失败：${s.error}` : '已刷新'
  })
  // Agent 配置通道：读到 import.json 立即删除（缩短 SK 明文落盘时间），再入库、刷新，最后写不含 SK 的回执
  const paths = importPaths(homedir())
  let importing = false
  async function checkImport(): Promise<void> {
    if (importing || stopped) return
    let text: string
    try {
      text = await readFile(paths.file, 'utf8')
    } catch {
      return // 没有导入文件是常态
    }
    importing = true
    try {
      await unlink(paths.file).catch((e) => orca.log(`删除 import.json 失败：${String(e)}`))
      const parsed = parseImport(text)
      let result: ImportResult
      if (!parsed.ok) {
        result = { ok: false, at: new Date().toISOString(), baseUrl: null, error: parsed.error, accountCount: null }
      } else {
        const saved = await saveConfig({ baseUrl: parsed.baseUrl, sk: parsed.sk })
        // 回执要回答「配好了能不能用」，所以等第一次拉取完成；saveConfig 触发的轮询可能并发，seq 保证新结果落地
        const s = saved.error ? null : await refresh('me')
        const error = saved.error ?? s?.error ?? null
        result = { ok: error === null, at: new Date().toISOString(), baseUrl: parsed.baseUrl, error, accountCount: s ? s.accounts.length : null }
      }
      await writeFile(paths.result, JSON.stringify(result, null, 2), 'utf8')
      orca.log(`导入配置${result.ok ? '成功' : `失败：${result.error}`}`)
    } catch (e) {
      orca.log(`导入配置异常：${describe(e)}`)
    } finally {
      importing = false
    }
  }
  // 预先建好目录，Agent 直接写文件即可；建不了也不影响插件其余功能
  void mkdir(paths.dir, { recursive: true }).catch(() => undefined)
  importTimer = setInterval(() => void checkImport(), IMPORT_POLL_MS)
  void checkImport()

  orca.settings.onDidChange(restart)
  restart()
}

export function deactivate(): void {
  stopped = true
  if (timer) clearTimeout(timer)
  if (importTimer) clearInterval(importTimer)
}
