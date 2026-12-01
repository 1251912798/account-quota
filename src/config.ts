/**
 * [INPUT]: 无依赖
 * [OUTPUT]: 对外提供 normalizeBaseUrl(input) → { ok, url } | { ok:false, error }
 * [POS]: src 的配置校验纯函数；worker.ts 保存配置前调用，quota.test.ts 守护
 * [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
 */

export type UrlResult = { ok: true; url: string } | { ok: false; error: string }

// 插件不绑定任何一家代理：主域名由用户填写，这里把「example.com」「https://example.com/」「https://example.com/api」统一成源站 https://example.com。
// ⚠⚠ 只收 https（localhost 例外）：SK 会随每个请求以 Bearer 发出，明文 http 等于把 SK 交给链路上的任何人
export function normalizeBaseUrl(input: string): UrlResult {
  const raw = input.trim()
  if (!raw) return { ok: false, error: '请填写主域名' }
  let url: URL
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`)
  } catch {
    return { ok: false, error: '主域名格式不对，例如 example.com 或 https://example.com' }
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) {
    return { ok: false, error: '只支持 https 地址（本机 localhost 除外）' }
  }
  if (!url.hostname.includes('.') && !local) return { ok: false, error: '主域名格式不对，例如 example.com' }
  return { ok: true, url: url.origin }
}
