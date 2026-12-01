/**
 * [INPUT]: 依赖帧全局 orca（plugin.request/on、shell.openExternal），依赖 ./protocol 契约、./quota 的视图类型（含档位 Tier）与 sortAccounts、
 *          ./logs 的 formatTokens/logTime、./panel-style 的样式与色值
 * [OUTPUT]: 无导出；作为 ui:"html" 面板入口，Orca 为它生成页面并执行
 * [POS]: 「账号额度」面板的唯一渲染者，只渲染 worker 推来的 Snapshot；网络请求一律经 plugin.request 交给 worker（面板沙箱禁网）
 * [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
 */
import './protocol'
import { COSTLY_USD, formatTokens, logTime, type LogView } from './logs'
import { BAR_COLORS, PANEL_CSS, TIER_COLORS } from './panel-style'
import { sortAccounts, WINDOW_KEYS, type AccountView, type Snapshot, type Tier, type TierKind, type WindowKey, type WindowView } from './quota'

// probe 实测 6–30 秒，再加上 worker 内 60 秒超时，给面板请求留足余量（Orca 上限 120 秒）
const SLOW_REQUEST_MS = 110_000
const ACC_HEIGHT_KEY = 'quota-monitor.accHeight'
// 拖动分区的边界：账号区与日志区各至少留约两行
const MIN_ACC_PX = 110
const MIN_LOGS_PX = 120
const SPLIT_PX = 9

const ICON = {
  // 标题图标：Claude 星芒，用品牌橙 #D97757 自绘（12 条不等长圆头射线），不依赖外部图片
  // ⚠ Claude 标识属于 Anthropic 商标：公开上架版需评估是否保留
  claude: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#D97757" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><path d="M12.00 10.60L12.00 2.00M12.72 10.80L16.24 4.94M13.20 11.28L20.23 7.05M13.40 12.00L20.53 12.00M13.22 12.68L20.91 16.94M12.74 13.19L16.41 19.06M11.98 13.40L11.83 21.50M11.28 13.20L7.51 19.48M10.80 12.72L3.52 17.10M10.60 12.00L3.87 12.00M10.80 11.28L3.68 7.00M11.28 10.80L7.56 4.61"/></svg>',
  refresh: (spin: boolean) =>
    `<svg class="${spin ? 'spin' : ''}" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M8 16H3v5"/></svg>`,
  warn: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--orca-destructive,#ef4444)" stroke-width="2" stroke-linecap="round"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
  gear: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>',
  // 档位图标与状态栏同一套语义：Pro 星、Max 闪电、Ultra 火箭
  star: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 21 12 17.77 5.82 21 7 14.14l-5-4.87 6.91-1.01z"/></svg>',
  zap: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M13 2 3 14h9l-1 8 10-12h-9z"/></svg>',
  rocket: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/></svg>',
  external: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>'
}

const TIER_ICON: Record<TierKind, string> = { pro: ICON.star, max: ICON.zap, ultra: ICON.rocket, other: '' }
const DOT: Record<string, string> = { success: '#22a04b', warning: '#e8772e', danger: '#dc2d2d', neutral: '#737373' }

let snap: Snapshot | null = null
// 齿轮浮层状态。⚠ 表单（浮层或未配置时的内联表单）不随 worker 推送重绘，否则正在输入的内容会被清空
let popOpen = false
let accHeight: number | null = readAccHeight()

function readAccHeight(): number | null {
  // 沙箱帧里 localStorage 可能不可用；读不到就用默认高度，不值得为此申请 storage 能力
  try {
    const v = Number(localStorage.getItem(ACC_HEIGHT_KEY))
    return Number.isFinite(v) && v > 0 ? v : null
  } catch {
    return null
  }
}
function writeAccHeight(v: number): void {
  try {
    localStorage.setItem(ACC_HEIGHT_KEY, String(Math.round(v)))
  } catch {
    // 同上：持久化失败只影响下次打开的默认高度
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const $ = (id: string) => document.getElementById(id)

function ago(at: number | null): string {
  if (!at) return ''
  const s = Math.max(0, Math.round((Date.now() - at) / 1000))
  return s < 60 ? `${s} 秒前` : s < 3600 ? `${Math.floor(s / 60)} 分钟前` : `${Math.floor(s / 3600)} 小时前`
}

function tierBadge(t: Tier): string {
  return `<span class="tier ${t.kind}">${TIER_ICON[t.kind]}${esc(t.name)}${t.multiplier ? ` <small>${esc(t.multiplier)}</small>` : ''}</span>`
}

// ---------- 头部 ----------

function header(s: Snapshot | null): string {
  const busy = (s?.refreshing ?? false) || (s?.switching ?? null) !== null
  const configured = s?.configured ?? false
  return `${ICON.claude}<b>账号额度</b><span class="sp"></span>
    <span class="when" id="when">${s?.refreshing ? '刷新中…' : ago(s?.updatedAt ?? null)}</span>
    <button class="tbtn" data-act="refresh" ${busy || !configured ? 'disabled' : ''} title="POST /api/user/probe">${ICON.refresh(s?.refreshing ?? false)}刷新</button>
    <button class="tbtn icon" data-act="console" ${s?.baseUrl ? '' : 'disabled'} title="在默认浏览器打开控制台${s?.baseUrl ? `（${esc(s.baseUrl)}）` : ''}">${ICON.external}</button>
    <button class="tbtn icon" data-act="config" aria-haspopup="dialog" aria-expanded="${popOpen}" ${configured ? '' : 'disabled'} title="配置代理">${ICON.gear}</button>`
}

// ---------- 配置表单（内联与浮层共用） ----------

function configForm(id: string, s: Snapshot | null, inPopover: boolean): string {
  return `<form class="cfg" id="${id}" autocomplete="off">
    <div class="title"><b>配置代理</b>${s?.baseUrl ? `<span class="muted">当前：${esc(s.baseUrl)}</span>` : ''}</div>
    <label>主域名<input name="baseUrl" placeholder="example.com" value="${esc(s?.baseUrl ?? '')}"></label>
    <label>SK<input name="sk" type="password" placeholder="${s?.hasSk ? '已保存，留空则不修改' : 'sk-…'}"></label>
    ${inPopover ? '' : '<p class="hint">接口需与 qorz.cc 同款（/api/user/me、probe、select-slot）。SK 加密存在 Orca 插件密钥库，只在本机 worker 里使用。</p>'}
    <div class="ferr" hidden></div>
    <div class="actions">
      ${inPopover ? '<button type="button" class="ob" data-act="cancel">取消</button>' : ''}
      <button type="submit" class="pb">保存并刷新</button>
    </div>
  </form>`
}

// 保存中 / 出错只改现有元素，不重绘表单：重绘会丢掉用户正在输入的值
function setFormBusy(form: HTMLFormElement, busy: boolean): void {
  form.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input, button').forEach((el) => (el.disabled = busy))
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')
  if (submit) submit.textContent = busy ? '保存中…' : '保存并刷新'
}
function setFormError(form: HTMLFormElement, msg: string | null): void {
  const box = form.querySelector<HTMLElement>('.ferr')
  if (!box) return
  box.textContent = msg ?? ''
  box.hidden = !msg
}

async function submitConfig(form: HTMLFormElement): Promise<void> {
  const data = new FormData(form)
  setFormBusy(form, true)
  setFormError(form, null)
  try {
    const res = await orca.plugin.request('quota.saveConfig', {
      baseUrl: String(data.get('baseUrl') ?? ''),
      sk: String(data.get('sk') ?? '')
    })
    setFormBusy(form, false)
    if (res.error) {
      setFormError(form, res.error)
      return
    }
    if (form.id === 'cfgPop') setPop(false)
    // 内联表单无需手动收起：worker 推来 configured=true 的快照后 renderMain 自然切到数据视图
  } catch (e) {
    setFormBusy(form, false)
    setFormError(form, `保存失败：${e instanceof Error ? e.message : String(e)}`)
  }
}

function setPop(open: boolean): void {
  popOpen = open
  const pop = $('pop')
  if (!pop) return
  pop.hidden = !open
  pop.innerHTML = open ? configForm('cfgPop', snap, true) : ''
  document.querySelector('[data-act="config"]')?.setAttribute('aria-expanded', String(open))
  if (open) pop.querySelector<HTMLInputElement>('input')?.focus()
}

// ---------- 账号区 ----------

function meter(k: WindowKey, w: WindowView | undefined): string {
  if (!w) {
    return `<div class="m none"><div class="top"><span class="k">${k}</span><span class="k">不适用</span></div><div class="track"></div></div>`
  }
  const pct = w.pct === null ? '—' : `${w.pct}%`
  const reset = esc(w.reset)
  return `<div class="m" title="${k} ${pct}${reset ? ` · ${reset}` : ''}">
    <div class="top"><span class="k">${k}</span><span class="v${k === 'Fable' ? ' fable' : ''}">${pct}</span></div>
    <div class="track"><div class="fill" style="width:${Math.min(100, w.pct ?? 0)}%;background:${BAR_COLORS[w.tone]}"></div></div>
    ${reset ? `<span class="rs">${reset}</span>` : ''}
  </div>`
}

function seatControl(a: AccountView, switching: string | null): string {
  if (a.primary) return '<span class="badge seat">当前主席位</span>'
  if (switching === a.email) return `<button class="seatbtn" disabled>${ICON.refresh(true)}切换中…</button>`
  const disabled = switching !== null || !a.selectable
  const title = a.selectable ? '设为主席位' : '已封禁账号不可设为主席位'
  return `<button class="seatbtn" data-act="seat" data-slot="${esc(a.email)}" title="${title}" ${disabled ? 'disabled' : ''}>设主席位</button>`
}

function card(a: AccountView, switching: string | null): string {
  return `<div class="acct${a.primary ? ' primary' : ''}">
    <div class="ah">
      <span class="em" title="${esc(a.email)}">${esc(a.email)}</span>
      ${tierBadge(a.tier)}
      <span class="badge"><span class="dot" style="background:${DOT[a.statusTone]}"></span>${esc(a.status)}</span>
      ${a.inUse && !a.primary ? '<span class="badge inuse" title="主席位打满时网关自动改用此账号">使用中</span>' : ''}
      ${seatControl(a, switching)}
    </div>
    <div class="ms">${WINDOW_KEYS.map((k) => meter(k, a.windows.find((w) => w.key === k))).join('')}</div>
  </div>`
}

// ---------- 统计卡与日志区 ----------

function statCard(label: string, n: number | null, extra: string): string {
  const text = formatTokens(n)
  const m = /^(-?[\d.]+)([KMBT]?)$/.exec(text)
  const big = m ? `${m[1]}<small>${m[2]}</small>` : esc(text)
  const exact = n === null ? '—' : n.toLocaleString('en-US')
  return `<div class="stat" title="${exact}">
    <div class="lbl"><span>${label}</span><span>${extra}</span></div>
    <div class="big">${big}</div>
    <div class="exact">${exact}</div>
  </div>`
}

function logRow(l: LogView, colorOf: Map<string, string>, now: number): string {
  const cache = l.cacheHit === null ? '—' : `${l.cacheHit}%`
  // 缓存命中高是常态，只给异常上色
  const cacheCls = l.cacheHit === null || l.cacheHit >= 90 ? 'ok' : l.cacheHit >= 50 ? 'mid' : 'bad'
  const cost = l.cost === null ? '—' : `$${l.cost.toFixed(3)}`
  const who = colorOf.get(l.slotEmail) ?? TIER_COLORS.other
  return `<tr class="${l.ok ? '' : 'fail'}" title="${esc(l.detail)}">
    <td class="t"><span class="who" style="background:${who}"></span>${logTime(l.at, now)}</td>
    <td><span class="model ${esc(l.model.family)}">${esc(l.model.name)}</span></td>
    <td><span class="eff ${l.effort.level}" title="${esc(l.effort.raw)}">${esc(l.effort.label)}</span></td>
    <td class="cache ${cacheCls}">${cache}</td>
    <td class="cost${(l.cost ?? 0) >= COSTLY_USD ? ' hi' : ''}">${cost}</td>
  </tr>`
}

function dataView(s: Snapshot): string {
  // 日志行首色块用该账号的档位色，与账号卡徽章对上
  const colorOf = new Map(s.accounts.map((a) => [a.email, TIER_COLORS[a.tier.kind]]))
  const now = Date.now()
  const sum = s.logs.reduce((t, l) => t + (l.cost ?? 0), 0)
  const accs = sortAccounts(s.accounts)
  return `
    <div class="stats">
      ${statCard('今日 Token', s.todayTokens, s.dailyUsedUsd === null ? '' : `$${s.dailyUsedUsd.toFixed(2)}`)}
      ${statCard('累计 Token', s.totalTokens, '')}
    </div>
    ${s.error ? `<div class="err">${ICON.warn}<div><b>刷新失败</b> · ${esc(s.error)}${s.updatedAt ? '<br><span class="muted">下面是上次的数据</span>' : ''}</div></div>` : ''}
    <div class="sec accs" id="accSec">
      <div class="sec-hd">账号<span class="num" title="槽位 / 就绪">${s.total ?? '—'} / ${s.ready ?? '—'}</span></div>
      <div class="scroll" id="accScroll">${
        accs.length
          ? `<div class="accts">${accs.map((a) => card(a, s.switching)).join('')}</div>`
          : '<div class="center">名下暂无账号<br><span style="font-size:11px">在代理站点绑定后会自动出现</span></div>'
      }</div>
    </div>
    <div class="split" id="split" title="拖动调整账号与日志的高度"><i></i></div>
    <div class="sec logs">
      <div class="sec-hd">最近请求<span class="num">${s.logs.length} 条</span><span class="sp"></span><span class="num">合计 $${sum.toFixed(2)}</span></div>
      <div class="scroll" id="logScroll">${
        s.logs.length
          ? `<table><thead><tr><th>时间</th><th>模型</th><th>思考</th><th>缓存</th><th>折合官方价</th></tr></thead><tbody>${s.logs
              .map((l) => logRow(l, colorOf, now))
              .join('')}</tbody></table>`
          : '<div class="center">暂无请求记录</div>'
      }</div>
    </div>`
}

// ---------- 渲染 ----------

function accBounds(): { sec: HTMLElement; max: number } | null {
  const sec = $('accSec')
  const main = $('main')
  if (!sec || !main) return null
  const max = main.clientHeight - (sec.offsetTop - main.offsetTop) - SPLIT_PX - MIN_LOGS_PX
  return { sec, max: Math.max(MIN_ACC_PX, max) }
}

// 默认约占主区域的 45%；拖过的用记住的值，并按当前面板高度重新夹紧
function applyAccHeight(): void {
  const b = accBounds()
  const main = $('main')
  if (!b || !main) return
  const want = accHeight ?? Math.round(main.clientHeight * 0.45)
  b.sec.style.height = `${Math.max(MIN_ACC_PX, Math.min(b.max, want))}px`
}

function renderMain(): void {
  const main = $('main')
  const s = snap
  if (!main) return
  if (s === null || (s.configured && s.updatedAt === null && s.error === null)) {
    main.innerHTML = '<div class="sk" style="width:55%;margin-top:14px"></div><div class="sk"></div><div class="sk" style="width:80%"></div>'
    return
  }
  if (!s.configured) {
    // ⚠ 未配置时表单铺在主区域；worker 推送不重绘它，只在首次出现时画
    if (!$('cfgInline')) main.innerHTML = configForm('cfgInline', s, false)
    return
  }
  // ⚠ worker 在刷新开始/结束时都会推快照：整块重绘前记住两个列表的滚动位置，否则每次推送都跳回顶部
  const accTop = $('accScroll')?.scrollTop ?? 0
  const logTop = $('logScroll')?.scrollTop ?? 0
  main.innerHTML = dataView(s)
  applyAccHeight()
  const acc = $('accScroll')
  const log = $('logScroll')
  if (acc) acc.scrollTop = accTop
  if (log) log.scrollTop = logTop
}

function render(): void {
  const hd = $('hd')
  if (hd) hd.innerHTML = header(snap)
  // 配置被清掉（未配置）时浮层没有意义，收起
  if (popOpen && snap && !snap.configured) setPop(false)
  renderMain()
}

// ---------- 交互 ----------

function onClick(e: MouseEvent): void {
  const target = e.target as Element | null
  // 浮层外的点击关闭浮层（齿轮自身的开关在下面处理）
  if (popOpen && !target?.closest('#pop') && !target?.closest('[data-act="config"]')) setPop(false)
  const el = target?.closest<HTMLElement>('[data-act]')
  if (!el || (el as HTMLButtonElement).disabled) return
  const act = el.dataset.act
  // 结果都由 worker 的 quota.changed 推回，这里只兜住请求本身的失败
  if (act === 'refresh') {
    orca.plugin.request('quota.probe', undefined, { timeoutMs: SLOW_REQUEST_MS }).catch(() => undefined)
  } else if (act === 'seat' && el.dataset.slot) {
    orca.plugin.request('quota.selectSlot', { slotId: el.dataset.slot }, { timeoutMs: SLOW_REQUEST_MS }).catch(() => undefined)
  } else if (act === 'console' && snap?.baseUrl) {
    // shell.openExternal 必须发生在这次点击里；Orca 对未授权域名会先弹确认
    void orca.shell?.openExternal(snap.baseUrl)
  } else if (act === 'config') {
    setPop(!popOpen)
  } else if (act === 'cancel') {
    setPop(false)
  }
}

// 拖动分隔条：只改账号区高度，日志区 flex:1 吃剩余空间；松手时记住
function onPointerDown(e: PointerEvent): void {
  const split = (e.target as Element | null)?.closest<HTMLElement>('#split')
  const b = accBounds()
  if (!split || !b) return
  e.preventDefault()
  const startY = e.clientY
  const startH = b.sec.getBoundingClientRect().height
  split.classList.add('drag')
  split.setPointerCapture(e.pointerId)
  const move = (ev: PointerEvent) => {
    accHeight = Math.max(MIN_ACC_PX, Math.min(b.max, startH + ev.clientY - startY))
    b.sec.style.height = `${accHeight}px`
  }
  const up = () => {
    split.classList.remove('drag')
    split.removeEventListener('pointermove', move)
    split.removeEventListener('pointerup', up)
    if (accHeight !== null) writeAccHeight(accHeight)
  }
  split.addEventListener('pointermove', move)
  split.addEventListener('pointerup', up)
}

function boot(): void {
  const style = document.createElement('style')
  style.textContent = PANEL_CSS
  document.head.appendChild(style)
  const app = document.createElement('div')
  app.id = 'app'
  app.innerHTML =
    '<div class="hd" id="hd"></div><div id="main"></div><div class="pop" id="pop" role="dialog" aria-label="配置代理" hidden></div>'
  document.body.appendChild(app)

  document.addEventListener('click', onClick)
  document.addEventListener('pointerdown', onPointerDown)
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && popOpen) setPop(false)
  })
  document.addEventListener('submit', (e) => {
    const form = e.target as HTMLFormElement | null
    if (form?.id !== 'cfgPop' && form?.id !== 'cfgInline') return
    e.preventDefault()
    void submitConfig(form)
  })
  // 侧栏高度变化时重新夹紧账号区，避免日志区被挤没
  window.addEventListener('resize', applyAccHeight)

  orca.plugin.on('quota.changed', (s) => {
    snap = s
    render()
  })
  void orca.plugin.request('quota.snapshot').then((s) => {
    snap = s
    render()
  })
  // 「x 分钟前」只改这一处文字，不整块重绘
  setInterval(() => {
    const when = $('when')
    if (when && snap && !snap.refreshing) when.textContent = ago(snap.updatedAt)
  }, 15_000)
  render()
}

boot()
