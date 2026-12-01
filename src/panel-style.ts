/**
 * [INPUT]: 无依赖；颜色取 Orca 注入 HTML 面板的 --orca-* 主题变量（带深色兜底值）
 * [OUTPUT]: 对外提供 PANEL_CSS（字符串）、BAR_COLORS（三色进度条色值）、TIER_COLORS（档位色，日志账号色块共用）
 * [POS]: src 的面板样式表，被 panel-view.ts 注入 <style>；视觉规格对齐设计稿 v5（统计卡 + 账号/日志可拖分区 + 齿轮浮层）
 * [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
 */

// 三色进度条是实色填充：Orca 组件的 tone 背景是半透明淡色，这正是改用 HTML 面板的原因
export const BAR_COLORS = { success: '#22a04b', warning: '#e8772e', danger: '#dc2d2d', neutral: 'var(--orca-muted-foreground, #737373)' } as const
// 档位徽章与日志行首账号色块同一套颜色，一眼对上是哪个号
export const TIER_COLORS = { pro: '#64748b', max: '#8b5cf6', ultra: '#e8a33d', other: '#737373' } as const

export const PANEL_CSS = `
:root { color-scheme: light dark; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; height: 100%; overflow: hidden; }
body {
  font-family: var(--orca-font-sans, system-ui, sans-serif);
  font-size: 13px; line-height: 1.5;
  color: var(--orca-foreground, #e5e5e5);
  background: var(--orca-background, #141414);
}
button { font: inherit; color: inherit; }
svg { flex: none; }
.muted { color: var(--orca-muted-foreground, #a3a3a3); }
.spin { animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

/* 整体：面板撑满侧栏，头部固定，主区域内部再分段 */
#app { position: relative; height: 100%; display: flex; flex-direction: column; }
#main { flex: 1; min-height: 0; display: flex; flex-direction: column; }

.hd { flex: none; display: flex; align-items: center; gap: 6px; padding: 10px 12px; border-bottom: 1px solid var(--orca-border, #2a2a2a); }
.hd b { font-weight: 600; }
.hd .sp { flex: 1; }
.hd .when { font-size: 11px; color: var(--orca-muted-foreground, #a3a3a3); white-space: nowrap; margin-right: 2px; }
.tbtn { border: 0; background: none; font-weight: 600; cursor: pointer; padding: 3px 6px; border-radius: 6px; display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
.tbtn.icon { padding: 4px; }
.tbtn:hover:not([disabled]), .tbtn[aria-expanded="true"] { background: var(--orca-accent, #2a2a2a); color: var(--orca-accent-foreground, #fafafa); }
.tbtn[disabled] { opacity: .5; cursor: default; }

/* 顶部统计卡 */
.stats { flex: none; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 10px 12px 2px; }
.stat { border: 1px solid var(--orca-border, #2a2a2a); border-radius: 10px; padding: 8px 12px; background: var(--orca-card, #161616); min-width: 0; }
.stat .lbl { font-size: 11px; color: var(--orca-muted-foreground, #a3a3a3); display: flex; justify-content: space-between; gap: 6px; }
.stat .big { font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums; line-height: 1.25; letter-spacing: -.01em; }
.stat .big small { font-size: 12px; font-weight: 600; margin-left: 2px; color: var(--orca-muted-foreground, #a3a3a3); }
.stat .exact { font-size: 11px; color: var(--orca-muted-foreground, #a3a3a3); font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.err { margin: 8px 12px 0; border: 1px solid #ef444455; background: #ef44440d; border-radius: 8px; padding: 6px 10px; font-size: 12px; display: flex; gap: 8px; align-items: flex-start; overflow-wrap: anywhere; flex: none; }
.err b { color: var(--orca-destructive, #ef4444); }

/* 分区：账号区高度可拖，日志区吃剩余空间 */
.sec { display: flex; flex-direction: column; min-height: 0; }
.sec.accs { flex: none; }
.sec.logs { flex: 1; }
.sec-hd { flex: none; display: flex; align-items: baseline; gap: 8px; padding: 8px 12px 6px; font-size: 11.5px; font-weight: 600; color: var(--orca-muted-foreground, #a3a3a3); }
.sec-hd .sp { flex: 1; }
.sec-hd .num { font-weight: 500; font-variant-numeric: tabular-nums; }
/* ⚠ 滚动条常驻占位：内容变多出现滚动条时卡片宽度不变，避免布局抖动 */
.scroll { flex: 1; min-height: 0; overflow-y: auto; scrollbar-gutter: stable; }

.split { flex: none; height: 9px; cursor: row-resize; display: grid; place-items: center; border-top: 1px solid var(--orca-border, #2a2a2a); border-bottom: 1px solid var(--orca-border, #2a2a2a); background: var(--orca-card, #161616); touch-action: none; }
.split i { width: 36px; height: 3px; border-radius: 2px; background: var(--orca-muted-foreground, #666); opacity: .5; }
.split:hover i, .split.drag i { opacity: 1; background: var(--orca-primary, #60a5fa); }

/* 账号卡 */
.accts { padding: 0 12px 10px; display: flex; flex-direction: column; gap: 8px; }
.acct { container-type: inline-size; border: 1px solid var(--orca-border, #2a2a2a); border-radius: 10px; padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; background: var(--orca-card, #161616); color: var(--orca-card-foreground, inherit); }
.acct.primary { border-color: #e8772e88; }
.ah { display: flex; align-items: center; gap: 6px; min-width: 0; flex-wrap: wrap; }
.em { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; flex: 1 1 140px; }
.badge { font-size: 11px; height: 20px; padding: 0 8px; display: inline-flex; align-items: center; gap: 5px; border-radius: 999px; background: var(--orca-secondary, #262626); color: var(--orca-secondary-foreground, #e5e5e5); white-space: nowrap; flex: none; }
.badge.seat { background: #e8772e26; color: #e8772e; font-weight: 700; }
.badge.inuse { background: var(--orca-primary, #e5e5e5); color: var(--orca-primary-foreground, #171717); }
.dot { width: 6px; height: 6px; border-radius: 50%; }
.tier { display: inline-flex; align-items: center; gap: 4px; height: 20px; padding: 0 8px; border-radius: 999px; font-size: 11px; font-weight: 700; letter-spacing: .02em; white-space: nowrap; flex: none; }
.tier small { font-weight: 600; opacity: .8; font-size: 10.5px; }
/* 三档三种质感：Pro 灰描边、Max 紫、Ultra 金色渐变实心（最显眼） */
.tier.pro { color: #64748b; background: #64748b1f; box-shadow: inset 0 0 0 1px #64748b55; }
.tier.max { color: #8b5cf6; background: #8b5cf61f; box-shadow: inset 0 0 0 1px #8b5cf666; }
.tier.ultra { color: #1a1206; background: linear-gradient(135deg, #f5d27a, #e8a33d 55%, #f0c35a); box-shadow: 0 0 0 1px #e8a33d99, 0 1px 6px #e8a33d55; }
.tier.other { background: var(--orca-secondary, #262626); color: var(--orca-secondary-foreground, #e5e5e5); }
.seatbtn { flex: none; border: 1px solid var(--orca-border, #3a3a3a); background: var(--orca-card, #161616); font-size: 11.5px; font-weight: 600; height: 24px; padding: 0 10px; border-radius: 7px; cursor: pointer; display: inline-flex; align-items: center; gap: 5px; }
.seatbtn:hover:not([disabled]) { background: var(--orca-accent, #2a2a2a); color: var(--orca-accent-foreground, #fafafa); }
.seatbtn[disabled] { opacity: .45; cursor: default; }

/* 三个窗口横排：每列 = 标签 + 百分比 / 进度条 / 剩余时长(重置时刻) */
.ms { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.m { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.m .top { display: flex; align-items: baseline; gap: 6px; white-space: nowrap; overflow: hidden; }
.m .k { font-size: 11px; color: var(--orca-muted-foreground, #8a8a8a); }
.m .v { font-weight: 700; font-size: 13px; font-variant-numeric: tabular-nums; }
.m .v.fable { color: #a855f7; }
.m .rs { font-size: 10.5px; color: var(--orca-muted-foreground, #a3a3a3); line-height: 1.35; }
.track { height: 8px; border-radius: 999px; background: var(--orca-muted, #2a2a2a); overflow: hidden; }
.fill { height: 100%; border-radius: 999px; transition: width .4s ease, background-color .4s; }
.m.none .track { opacity: .35; }

/* 日志表：表头吸顶 */
table { width: 100%; border-collapse: collapse; font-size: 12px; font-variant-numeric: tabular-nums; }
thead th { position: sticky; top: 0; z-index: 1; background: var(--orca-background, #141414); text-align: left; font-weight: 600; font-size: 11px; color: var(--orca-muted-foreground, #8a8a8a); padding: 4px 6px; border-bottom: 1px solid var(--orca-border, #2a2a2a); white-space: nowrap; }
td { padding: 5px 6px; border-bottom: 1px solid color-mix(in srgb, var(--orca-border, #2a2a2a) 60%, transparent); white-space: nowrap; }
th:first-child, td:first-child { padding-left: 12px; }
th:last-child, td:last-child { padding-right: 8px; text-align: right; }
tbody tr:hover { background: var(--orca-accent, #222); }
.t { font-family: var(--orca-font-mono, ui-monospace, monospace); font-size: 11.5px; color: var(--orca-muted-foreground, #a3a3a3); }
.who { display: inline-block; width: 8px; height: 8px; border-radius: 2px; margin-right: 6px; vertical-align: middle; }
.model { font-weight: 600; }
.model.opus { color: #d97757; } .model.fable { color: #a855f7; } .model.sonnet { color: #3b82f6; } .model.haiku { color: #10b981; }
.eff { display: inline-block; min-width: 22px; text-align: center; font-size: 11px; font-weight: 700; border-radius: 4px; padding: 0 4px; }
.eff.low { color: #64748b; background: #64748b1f; } .eff.mid { color: #3b82f6; background: #3b82f61f; }
.eff.high { color: #8b5cf6; background: #8b5cf61f; } .eff.max { color: #e8772e; background: #e8772e1f; }
.eff.other { color: var(--orca-muted-foreground, #a3a3a3); background: var(--orca-muted, #2a2a2a); }
/* 缓存命中高是常态：≥90 灰色不打扰，异常才上色 */
.cache.ok { color: var(--orca-muted-foreground, #a3a3a3); } .cache.mid { color: #e8772e; font-weight: 600; } .cache.bad { color: #dc2d2d; font-weight: 700; }
.cost { font-weight: 600; } .cost.hi { color: #e8772e; }
tr.fail td { color: #dc2d2d; }

/* 配置表单：未配置时铺在主区域（.inline），已配置时在齿轮浮层里 */
.cfg { padding: 12px; display: flex; flex-direction: column; gap: 10px; }
.cfg .title { display: flex; flex-direction: column; gap: 2px; }
.cfg .title .muted { font-size: 11px; overflow-wrap: anywhere; }
.cfg label { display: flex; flex-direction: column; gap: 5px; font-size: 12px; font-weight: 600; }
.cfg input { font: inherit; font-weight: 400; color: var(--orca-foreground, #e5e5e5); background: var(--orca-background, #141414); border: 1px solid var(--orca-input, #333); border-radius: var(--orca-radius, 8px); padding: 6px 10px; outline: none; }
.cfg input:focus { border-color: var(--orca-ring, #737373); box-shadow: 0 0 0 2px color-mix(in srgb, var(--orca-ring, #737373) 30%, transparent); }
.cfg .hint { margin: 0; font-size: 11.5px; color: var(--orca-muted-foreground, #a3a3a3); }
.cfg .ferr { border: 1px solid #ef444455; background: #ef44440d; border-radius: 8px; padding: 6px 10px; font-size: 12px; color: #ef4444; overflow-wrap: anywhere; }
.cfg .actions { display: flex; justify-content: flex-end; gap: 8px; }
.ob { border: 1px solid var(--orca-border, #333); background: var(--orca-card, #161616); font-size: 12px; font-weight: 600; padding: 5px 12px; border-radius: 8px; cursor: pointer; }
.ob:hover:not([disabled]) { background: var(--orca-accent, #2a2a2a); color: var(--orca-accent-foreground, #fafafa); }
.pb { border: 0; background: var(--orca-primary, #e5e5e5); color: var(--orca-primary-foreground, #171717); font-size: 12px; font-weight: 600; padding: 5px 12px; border-radius: 8px; cursor: pointer; }
.pb[disabled], .ob[disabled] { opacity: .5; cursor: default; }

.pop { position: absolute; top: 44px; right: 8px; width: min(300px, calc(100% - 16px)); z-index: 20; background: var(--orca-popover, #0f0f0f); color: var(--orca-popover-foreground, #e5e5e5); border: 1px solid var(--orca-border, #333); border-radius: 12px; box-shadow: 0 12px 32px rgba(0,0,0,.35); animation: popIn .12s ease-out; }
.pop[hidden] { display: none; }
.pop::before { content: ""; position: absolute; top: -6px; right: 12px; width: 10px; height: 10px; background: inherit; border-left: 1px solid var(--orca-border, #333); border-top: 1px solid var(--orca-border, #333); transform: rotate(45deg); }
@keyframes popIn { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }

.center { padding: 40px 12px; text-align: center; color: var(--orca-muted-foreground, #a3a3a3); font-size: 12px; }
.sk { height: 10px; border-radius: 5px; background: var(--orca-muted, #262626); margin: 8px 12px; animation: pulse 1.2s ease-in-out infinite; }
@keyframes pulse { 50% { opacity: .5; } }
`
