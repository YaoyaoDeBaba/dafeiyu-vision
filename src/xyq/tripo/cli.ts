/**
 * xyq/tripo/cli —— 定位 Tripo 官方 CLI（`tripo`，npm 包 `tripo-cli`）并把它跑成一次性命令。
 *
 * 定位顺序（固定）：环境变量 TRIPO_CLI_PATH（给测试/排障留口子）→ PATH（npm 全局 shim）。
 * 不在这里做安装：装不装由调用方（preflight 的 autoInstall）决定，与云雀/即梦同一条纪律。
 *
 * 输出口径（官方文档「AI 编码 Agent 注意事项」）：
 *   - `--json` 时大多数命令向 stdout 输出**一行最终 JSON**；
 *   - `tripo make` / `tripo task watch` 是**阻塞命令**，等它结束，别自己再实现轮询；
 *   - 退出码：0 成功 / 1 内部错 / 2 用法 / 3 认证 / 4 积分不足 / 5 内容安全 / 6 任务失败或超时 / 7 网络 / 8 资源不存在 / 9 限流。
 */
import fs from 'node:fs'
import path from 'node:path'
import type { CliRunner, CliRunResult } from '../cli.js'

export const TRIPO_INSTALL_HINT = 'npm i -g tripo-cli（需要 Node.js ≥ 20）；装好后运行 tripo login --region cn 授权'
export const TRIPO_LOGIN_HINT = '在终端跑 tripo login --region cn（国内站 developers.tripo3d.com；海外站用 --region ov），浏览器里核对验证码并点「授权」'

export interface TripoLocateDeps {
  env?: Record<string, string | undefined>
  platform?: NodeJS.Platform
  exists?: (file: string) => boolean
}

/** 纯定位：只回答「tripo 在哪」，装不装是别人的事。 */
export function locateTripoCli(deps: TripoLocateDeps = {}): string | undefined {
  const env = deps.env ?? process.env
  const platform = deps.platform ?? process.platform
  const exists =
    deps.exists ??
    ((file: string): boolean => {
      try {
        return fs.statSync(file).isFile()
      } catch {
        return false
      }
    })
  const names = platform === 'win32' ? ['tripo.cmd', 'tripo.exe', 'tripo.ps1', 'tripo'] : ['tripo']
  const candidates: string[] = []
  const fromEnv = (env.TRIPO_CLI_PATH ?? '').trim()
  if (fromEnv !== '') candidates.push(fromEnv)
  for (const dir of String(env.PATH ?? env.Path ?? '').split(path.delimiter)) {
    const one = dir.trim().replace(/^"|"$/g, '')
    if (one === '') continue
    for (const name of names) candidates.push(path.join(one, name))
  }
  for (const candidate of candidates) {
    if (candidate !== '' && exists(candidate)) return candidate
  }
  return undefined
}

/** 退出码 → 中文原因（官方退出码表逐条对应，别把 4「积分不足」说成「失败」）。 */
export function exitCodeReason(code: number): string {
  switch (code) {
    case 0: return '成功'
    case 2: return '用法或参数错误'
    case 3: return '认证错误（未登录或 Key 无效）'
    case 4: return '积分不足'
    case 5: return '内容安全策略拒绝'
    case 6: return '任务失败（冻结积分已退回）或等待超时（任务可能仍在跑）'
    case 7: return '网络错误'
    case 8: return '资源不存在（任务 id 不对，或产物已过 7 天保留期）'
    case 9: return '触发限流（应退避后重试）'
    default: return '意外或内部错误'
  }
}

/** stdout 里最后一行能解析的 JSON（`--json` 口径；进度在 stderr，不会混进来）。 */
export function lastJsonLine(stdout: string): Record<string, unknown> | undefined {
  const lines = String(stdout ?? '').split(/\r?\n/)
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = (lines[i] ?? '').trim()
    if (line.startsWith('{') || line.startsWith('[')) {
      try {
        const parsed = JSON.parse(line) as unknown
        if (parsed !== null && typeof parsed === 'object') return parsed as Record<string, unknown>
      } catch {
        /* 不是 JSON 行，继续往上找 */
      }
    }
  }
  return undefined
}

export interface TripoCmdOptions {
  timeoutMs?: number
  /** 追加进子进程的环境（例如 TRIPO_NO_UPDATE_CHECK=1，避免每次调用都查更新）。 */
  env?: Record<string, string>
}

/** 跑一条 tripo 命令：`tripo <args...>`，调用方负责带 --json --no-open。 */
export async function runTripo(
  run: CliRunner,
  cliPath: string,
  args: string[],
  options: TripoCmdOptions = {},
): Promise<CliRunResult> {
  return await run([cliPath, ...args], {
    env: { TRIPO_NO_UPDATE_CHECK: '1', ...(options.env ?? {}) },
    timeoutMs: options.timeoutMs ?? 600_000,
  })
}