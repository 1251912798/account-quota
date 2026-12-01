/**
 * [INPUT]: 依赖 node:https 的 request（类型见 node-shim.d.ts）
 * [OUTPUT]: 对外提供 requestJson(url, { method, headers, body, timeoutMs }) → { status, body }
 * [POS]: src 的最小 HTTP 客户端，被 worker.ts 用于访问网关；替代全局 fetch
 * [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
 */
import { request } from 'node:https'

export type JsonResponse = { status: number; body: unknown }

// ⚠⚠ 不用全局 fetch：undici 的连接超时固定 10 秒且把 DNS 解析计入其中。
// 本机走代理 fake-ip DNS，缓存未命中时解析就要 11 秒，fetch 必然 UND_ERR_CONNECT_TIMEOUT（2026-12-01 实测）。
// node:https 没有这条硬上限，整体时限交给下面的 timeoutMs。
export function requestJson(
  url: string,
  opts: { method: 'GET' | 'POST'; headers: Record<string, string>; body?: string; timeoutMs: number }
): Promise<JsonResponse> {
  return new Promise((resolve, reject) => {
    const req = request(url, { method: opts.method, headers: opts.headers }, (res) => {
      let raw = ''
      res.setEncoding('utf8')
      res.on('data', (chunk: string) => (raw += chunk))
      res.on('end', () => {
        let body: unknown = null
        try {
          body = JSON.parse(raw)
        } catch {
          // 非 JSON（如 nginx 502 页面）保持 null，由调用方按状态码报错
        }
        resolve({ status: res.statusCode ?? 0, body })
      })
      res.on('error', reject)
    })
    const timer = setTimeout(() => req.destroy(new Error(`请求超时（${opts.timeoutMs / 1000} 秒）`)), opts.timeoutMs)
    req.on('close', () => clearTimeout(timer))
    req.on('error', reject)
    req.end(opts.body)
  })
}
