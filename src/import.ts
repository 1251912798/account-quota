/**
 * [INPUT]: 依赖 node:path 的 join（类型见 node-shim.d.ts），依赖 ./config 的 normalizeBaseUrl
 * [OUTPUT]: 对外提供 importPaths(home)、parseImport(text)、ImportResult 类型
 * [POS]: src 的「Agent 导入配置」协议纯函数；worker.ts 轮询导入文件时调用，quota.test.ts 守护
 * [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
 */
import { join } from 'node:path'
import { normalizeBaseUrl } from './config'

// 为什么要有导入文件：Orca CLI 不能给「从市场安装的插件」写设置或调命令（`plugin dev request` 明确拒绝已安装插件，
// 也没有 settings/command 子命令），SK 所在的加密 secrets 更只有插件自己能写。
// 所以由插件约定一个固定路径，Agent 写文件、worker 读取后入库并立即删除。
export function importPaths(home: string): { dir: string; file: string; result: string } {
  const dir = join(home, '.quota-monitor')
  return { dir, file: join(dir, 'import.json'), result: join(dir, 'import.result.json') }
}

/** 回执：写给 Agent 看配置是否生效；⚠⚠ 永不包含 SK */
export type ImportResult = {
  ok: boolean
  at: string
  baseUrl: string | null
  error: string | null
  accountCount: number | null
}

const BOM = String.fromCharCode(0xfeff)

export type ParsedImport = { ok: true; baseUrl: string; sk: string } | { ok: false; error: string }

// ⚠⚠ 主域名与 SK 必须同时给出：只给主域名会沿用已存的 SK，
// 任何能写这个文件的程序都能借此把用户的 SK 引到它指定的地址。面板保存可以留空 SK，导入不行。
export function parseImport(text: string): ParsedImport {
  let data: unknown
  try {
    // Windows 记事本 / PowerShell 5 的 Out-File 默认带 BOM，JSON.parse 会因此失败
    data = JSON.parse(text.startsWith(BOM) ? text.slice(1) : text)
  } catch {
    return { ok: false, error: 'import.json 不是合法 JSON，应为 {"baseUrl":"example.com","sk":"sk-..."}' }
  }
  const { baseUrl, sk } = (data ?? {}) as { baseUrl?: unknown; sk?: unknown }
  if (typeof baseUrl !== 'string' || typeof sk !== 'string' || !sk.trim()) {
    return { ok: false, error: 'import.json 必须同时包含字符串字段 baseUrl 与 sk' }
  }
  const url = normalizeBaseUrl(baseUrl)
  if (!url.ok) return { ok: false, error: url.error }
  return { ok: true, baseUrl: url.url, sk: sk.trim() }
}
