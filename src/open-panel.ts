/**
 * [INPUT]: 依赖 node:child_process 的 spawn、node:os 的 homedir、node:path 的 dirname/join（类型见 node-shim.d.ts）
 * [OUTPUT]: 对外提供 openPanel(log)、cliCandidates(env, execPath)、cliEnv(env, home)、pickOwnKey(listJson, id)
 * [POS]: src 的面板唤起器，被 worker.ts 的 quota.refresh 命令调用
 * [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
 */
import { spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

// 与 orca-plugin.json 的 id 一致；完整 key 是 <publisher>.<id>
const PLUGIN_ID = 'quota-monitor'
const PANEL_ID = 'accounts'

// ⚠⚠ Orca 插件 API 没有「打开面板」能力（host 方法里无此项，commands.run 只能切换整个右侧栏），
// 只能借 CLI 的 `orca plugin open`。CLI 路径优先取 Orca 注入的 ORCA_CLI_COMMAND，
// 取不到时按安装布局 <Orca.exe 所在目录>/resources/bin/orca.exe 推导。
export function cliCandidates(env: Record<string, string | undefined>, execPath: string): string[] {
  const list: string[] = []
  if (env.ORCA_CLI_COMMAND) list.push(env.ORCA_CLI_COMMAND)
  if (/orca(\.exe)?$/i.test(execPath)) list.push(join(dirname(execPath), 'resources', 'bin', 'orca.exe'))
  return list
}

// ⚠⚠ Orca ≤1.4.278 启动 worker 时会裁掉 APPDATA，CLI 靠它定位 runtime 元数据，缺了就报
// runtime_unavailable（2026-12-01 实测；更新版已把 APPDATA 加入 worker 环境白名单）。按 Windows 默认布局补回。
export function cliEnv(env: Record<string, string | undefined>, home: string): Record<string, string | undefined> {
  return env.APPDATA ? env : { ...env, APPDATA: join(home, 'AppData', 'Roaming') }
}

// ⚠⚠ 插件 key 随安装来源变化：开发目录是 local.<id>，市场 / Git 安装是 <仓库 owner>.<id>，
// worker 环境里也没有自身 key。所以从 `orca plugin list --json` 里找自己：优先正在运行的那份。
export function pickOwnKey(listJson: unknown, id: string): string | null {
  // 形状（1.4.278 实测）：{ ok, result: { plugins: [{ pluginKey, status, isDev, ... }] } }
  const plugins = (listJson as { result?: { plugins?: unknown } } | null)?.result?.plugins
  const list = Array.isArray(plugins) ? (plugins as { pluginKey?: unknown; status?: unknown }[]) : []
  const mine = list.filter(
    (p) => typeof p.pluginKey === 'string' && p.pluginKey.endsWith(`.${id}`)
  )
  const running = mine.find((p) => p.status === 'running')
  return ((running ?? mine[0])?.pluginKey as string | undefined) ?? null
}

function runCli(cli: string, args: string[]): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve) => {
    const child = spawn(cli, args, { windowsHide: true, env: cliEnv(process.env, homedir()) })
    // 失败原因只在 CLI 输出里（--json 的 error.code / message），收集起来交给调用方
    let out = ''
    child.stdout.on('data', (d) => (out += String(d)))
    child.stderr.on('data', (d) => (out += String(d)))
    child.on('error', (e) => resolve({ code: -1, out: e.message }))
    child.on('exit', (code) => resolve({ code, out }))
  })
}

// key 在一次 worker 生命周期内不变，查到一次即缓存；查不到不缓存，下次点击再试
let ownKey: string | null = null

export async function openPanel(log: (message: string) => void): Promise<void> {
  const [cli] = cliCandidates(process.env, process.execPath)
  if (!cli) {
    log(`找不到 Orca CLI（execPath=${process.execPath}），无法自动打开面板`)
    return
  }
  if (!ownKey) {
    const listed = await runCli(cli, ['plugin', 'list', '--json'])
    try {
      ownKey = pickOwnKey(JSON.parse(listed.out), PLUGIN_ID)
    } catch {
      ownKey = null
    }
    if (!ownKey) {
      log(`orca plugin list 里找不到 *.${PLUGIN_ID}（退出码 ${listed.code}）：${listed.out.trim().slice(0, 300)}`)
      return
    }
  }
  const opened = await runCli(cli, ['plugin', 'open', ownKey, '--panel', PANEL_ID, '--json'])
  if (opened.code !== 0) log(`orca plugin open ${ownKey} 退出码 ${opened.code}：${opened.out.trim().slice(0, 600)}`)
}
