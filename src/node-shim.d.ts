/**
 * [INPUT]: 无
 * [OUTPUT]: 为 node:fs/promises、node:os、node:path、node:https、node:child_process 与 process 提供最小类型声明
 * [POS]: src 的类型垫片；Orca 生成的 tsconfig 不含 @types/node，且插件约定不提交 node_modules
 * [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
 */
declare module 'node:fs/promises' {
  export function readFile(path: string, encoding: 'utf8'): Promise<string>
  export function writeFile(path: string, data: string, encoding: 'utf8'): Promise<void>
  export function unlink(path: string): Promise<void>
  export function mkdir(path: string, options: { recursive: boolean }): Promise<string | undefined>
}
declare module 'node:os' {
  export function homedir(): string
}
declare module 'node:path' {
  export function join(...parts: string[]): string
  export function dirname(path: string): string
}
declare module 'node:child_process' {
  type Readable = { on(event: 'data', fn: (chunk: unknown) => void): void }
  type ChildProcess = {
    stdout: Readable
    stderr: Readable
    on(event: 'error', fn: (e: Error) => void): void
    on(event: 'exit', fn: (code: number | null) => void): void
  }
  export function spawn(command: string, args: string[], options: { windowsHide?: boolean; env?: Record<string, string | undefined> }): ChildProcess
}
declare module 'node:https' {
  type Incoming = {
    statusCode?: number
    setEncoding(enc: 'utf8'): void
    on(event: 'data', fn: (chunk: string) => void): void
    on(event: 'end', fn: () => void): void
    on(event: 'error', fn: (e: Error) => void): void
  }
  type ClientRequest = {
    on(event: 'error', fn: (e: Error) => void): void
    on(event: 'close', fn: () => void): void
    destroy(error?: Error): void
    end(body?: string): void
  }
  export function request(
    url: string,
    options: { method: string; headers: Record<string, string> },
    callback: (res: Incoming) => void
  ): ClientRequest
}
declare const process: { env: Record<string, string | undefined>; execPath: string }
