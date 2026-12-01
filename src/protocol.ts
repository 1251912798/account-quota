/**
 * [INPUT]: 依赖 ./quota 的 Snapshot 类型
 * [OUTPUT]: 通过声明合并向 'orca' 注入 PluginRequests（quota.snapshot、quota.probe、quota.selectSlot、quota.saveConfig）与 PluginPanelEvents（quota.changed）
 * [POS]: src 的面板↔worker 契约，panel-view.ts 与 worker.ts 共同引用，名字与载荷两端同时受类型约束
 * [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
 */
import type { Snapshot } from './quota'

declare module 'orca' {
  interface PluginRequests {
    /** worker 手里的最新快照；worker 刚启动时 accounts 为空、updatedAt 为 null */
    'quota.snapshot': { output: Snapshot }
    /** 触发 POST /api/user/probe，完成后回答新快照 */
    'quota.probe': { output: Snapshot }
    /** POST /api/user/select-slot 设主席位，成功后再 GET /api/user/me，回答新快照 */
    'quota.selectSlot': { input: { slotId: string }; output: Snapshot }
    /** 保存主域名（settings）与 SK（加密 secrets）；sk 留空表示沿用已存的。校验失败时 error 为可直接展示的原因 */
    'quota.saveConfig': { input: { baseUrl: string; sk?: string }; output: { error: string | null } }
  }
  interface PluginPanelEvents {
    /** 快照每次变化（开始刷新、切换主席位、成功、失败）都推给所有打开的面板 */
    'quota.changed': Snapshot
  }
}
