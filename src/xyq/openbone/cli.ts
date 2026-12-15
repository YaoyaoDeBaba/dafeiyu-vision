/**
 * xyq/openbone/cli —— 定位 OpenBone CLI（npm 包 @openbone/cli）并把它跑成一次性命令。
 *
 * 与 Tripo 同一套纪律：定位 → 跑 → 读退出码。差别：
 *   - OpenBone 是 **MIT 免费**，不需要授权，所以 preflight 只看「装没装」；
 *   - 输出不是 JSON：`validate` 成功打印 OK、失败打印 `error: ...`；`render/export` 打印 `wrote <path>`。
 *     所以解析按行前缀，不按 JSON。
 */
import fs from 'node:fs'
import path from 'node:path'
import type { CliRunner, CliRunResult } from '../cli.js'

export const OPENBONE_INSTALL_HINT = 'npm i -g @openbone/cli（需要 Node.js ≥ 20）'

export interface OpenBoneLocateDeps {
  env?: Record<string, string | undefined>
  platform?: NodeJS.Platform
  exists?: (file: string) => boolean
}

/** 纯定位：只回答「openbone 在哪」。Windows 上 npm 全局装的是 openbone.cmd。 */
export function locateOpenBoneCli(deps: OpenBoneLocateDeps = {}): string | undefined {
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
  const names = platform === 'win32' ? ['openbone.cmd', 'openbone.exe', 'openbone.ps1', 'openbone'] : ['openbone']
  const candidates: string[] = []
  const fromEnv = (env.OPENBONE_CLI_PATH ?? '').trim()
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

export interface OpenBoneCmdOptions {
  timeoutMs?: number
  env?: Record<string, string>
}

/** 跑一条 openbone 命令。`--json` 这类开关不存在，输出全是文本。 */
export async function runOpenBone(
  run: CliRunner,
  cliPath: string,
  args: string[],
  options: OpenBoneCmdOptions = {},
): Promise<CliRunResult> {
  return await run([cliPath, ...args], {
    env: { NO_COLOR: '1', ...(options.env ?? {}) },
    timeoutMs: options.timeoutMs ?? 300_000,
  })
}

/** 从 stdout 里捞出 `wrote <path>` 那几行（render/export 的成功凭据）。 */
export function wrotePaths(stdout: string): string[] {
  const out: string[] = []
  for (const line of String(stdout ?? '').split(/\r?\n/)) {
    const hit = /^\s*wrote\s+(.+?)\s*$/.exec(line)
    if (hit !== null && hit[1] !== undefined && hit[1] !== '') out.push(hit[1])
  }
  return out
}

/** 失败原因：优先 stdout/stderr 里 `error: ...` 那一行，没有就退回末尾文本。 */
export function openboneError(result: CliRunResult): string {
  const all = `${result.stdout ?? ''}\n${result.stderr ?? ''}`
  for (const line of all.split(/\r?\n/)) {
    const hit = /^\s*error:\s*(.+?)\s*$/.exec(line)
    if (hit !== null && hit[1] !== undefined) return hit[1]
  }
  const tail = all.trim().slice(-200)
  return tail === '' ? `退出码 ${String(result.code)}` : tail
}
