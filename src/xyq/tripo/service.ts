/**
 * xyq/tripo/service —— Tripo 3D 通道的实现（`GenerationChannel3D` 的 tripo 那一份）。
 *
 * 与生图/生视频通道的差别（也是为什么另起一组接口的原因）：产物是**网格资产**（GLB/FBX/OBJ/STL…），
 * 一次生成往往几分钟；CLI 的 `make` / `task watch` 自带「提交→等待→下载」，
 * 所以这里**不自己实现轮询**（官方文档明确要求），一条命令跑完就是结果。
 *
 * 输出纪律：
 *   - 一律带 `--json --no-open`；stdout 取最后一行 JSON；
 *   - 失败按**官方退出码表**翻译成人话（3 认证 / 4 积分不足 / 6 任务失败或超时 / 9 限流…），
 *     不许把「积分不足」说成「生成失败」——用户要做的动作完全不同；
 *   - 产物路径收成**绝对路径**再回给调用方。
 */
import fs from 'node:fs'
import path from 'node:path'
import type { CliRunner } from '../cli.js'
import type {
  Channel3DInput,
  Channel3DResult,
  ChannelBalanceResult,
  ChannelPreflight,
  ChannelPreflightOptions,
  ChannelProbe,
  GenerationChannel3D,
  TripoChannelId,
} from '../channel.js'
import { exitCodeReason, lastJsonLine, locateTripoCli, runTripo, TRIPO_INSTALL_HINT, TRIPO_LOGIN_HINT } from './cli.js'

export interface TripoServiceDeps {
  run: CliRunner
  log?: (message: string, fields?: Record<string, string | number | boolean | undefined>) => void
  /** 产物目录（绝对路径）：不传就用 <dshHome>/storages/.../tripo-output。 */
  outDir?: string
  /** 定位函数（测试注入）。 */
  locate?: () => string | undefined
  /** 单条命令的墙钟上限（生成类默认 20 分钟：Tripo 实测常 3~6 分钟，高精度更久）。 */
  generateTimeoutMs?: number
}

const MEDIA_EXT = /\.(glb|gltf|fbx|obj|usdz|stl|3mf|splat|ply|png|jpe?g|webp)$/i

/** 从任意 JSON 里捞出像产物的路径（CLI 各命令字段名不统一，别赌某个键）。 */
export function collectFiles(node: unknown, acc: string[] = [], depth = 0): string[] {
  if (depth > 8 || node === null || node === undefined) return acc
  if (typeof node === 'string') {
    if (MEDIA_EXT.test(node) && !acc.includes(node)) acc.push(node)
    return acc
  }
  if (Array.isArray(node)) {
    for (const item of node) collectFiles(item, acc, depth + 1)
    return acc
  }
  if (typeof node === 'object') {
    for (const value of Object.values(node as Record<string, unknown>)) collectFiles(value, acc, depth + 1)
  }
  return acc
}

function pickString(node: unknown, keys: string[], depth = 0): string | undefined {
  if (depth > 6 || node === null || typeof node !== 'object') return undefined
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = pickString(item, keys, depth + 1)
      if (found !== undefined) return found
    }
    return undefined
  }
  const record = node as Record<string, unknown>
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
    // 2026-12-15 现场：tripo balance 回的 `balance` 是**数字** 360（不是 "360"），
    // 原来只认 string，于是 ok:true 但 totalRemain=null，界面显示「剩余积分：未知」。
    if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  }
  for (const value of Object.values(record)) {
    if (value !== null && typeof value === 'object') {
      const found = pickString(value, keys, depth + 1)
      if (found !== undefined) return found
    }
  }
  return undefined
}

export function createTripoService(deps: TripoServiceDeps): GenerationChannel3D {
  const locate = deps.locate ?? ((): string | undefined => locateTripoCli())
  const outDir = deps.outDir ?? path.join(process.env.USERPROFILE ?? process.env.HOME ?? '.', '.dsh', 'storages', 'dsh-remote-dafeiyu', 'tripo-output')
  const generateTimeoutMs = deps.generateTimeoutMs ?? 20 * 60_000

  const absolute = (file: string): string => (path.isAbsolute(file) ? file : path.resolve(file))

  /** 一次调用的统一收口：退出码 → 人话；成功就从 JSON 里捞产物。 */
  async function call(args: string[], timeoutMs: number): Promise<Channel3DResult> {
    const cli = locate()
    if (cli === undefined) return { ok: false, message: `没找到 tripo 命令。安装：${TRIPO_INSTALL_HINT}` }
    const result = await runTripo(deps.run, cli, args, { timeoutMs })
    const json = lastJsonLine(result.stdout) ?? lastJsonLine(result.stderr)
    if (result.code !== 0 || result.timedOut) {
      const code = result.timedOut ? '超时' : exitCodeReason(result.code)
      const detail =
        (json !== undefined && typeof json.error === 'string' ? json.error : '') ||
        (json !== undefined && typeof json.suggestion === 'string' ? json.suggestion : '') ||
        (result.stderr || result.stdout).trim().split(/\r?\n/).slice(-3).join(' ').slice(0, 300)
      const login = result.code === 3 ? `。下一步：${TRIPO_LOGIN_HINT}` : ''
      return { ok: false, message: `Tripo 命令失败（${code}）：${detail}${login}`, raw: json ?? undefined }
    }
    const files = collectFiles(json ?? {}).map(absolute)
    const taskId = pickString(json, ['task_id', 'taskId', 'id'])
    const preview = pickString(json, ['preview_image', 'previewImage', 'preview'])
    return {
      ok: true,
      files,
      ...(taskId === undefined ? {} : { taskId }),
      ...(preview === undefined ? {} : { previewImage: absolute(preview) }),
      ...(json === undefined ? {} : { raw: json }),
    }
  }

  function commonArgs(input: Channel3DInput): string[] {
    const out = path.isAbsolute(outDir) ? outDir : path.resolve(outDir)
    const params = (input.params ?? []).map((row) => `--param ${row.key}=${row.value}`)
    return [
      ...(input.model === undefined || input.model.trim() === '' ? [] : ['--model', input.model.trim()]),
      ...(input.then === undefined || input.then.trim() === '' ? [] : ['--then', input.then.trim()]),
      ...(input.preset === undefined || input.preset.trim() === '' ? [] : ['--for', input.preset.trim()]),
      ...params,
      '--json',
      '--no-open',
      '--yes',
      '-o',
      out,
    ]
  }

  return {
    id: 'tripo' as TripoChannelId,
    label: 'Tripo 3D',

    async probe(): Promise<ChannelProbe> {
      const cli = locate()
      if (cli === undefined) {
        return { id: 'tripo', label: 'Tripo 3D', available: false, reason: '没安装 tripo 命令', hint: TRIPO_INSTALL_HINT }
      }
      return { id: 'tripo', label: 'Tripo 3D', available: true, cliPath: cli }
    },

    /** 自愈：CLI 在不在 → 登录态在不在。**不偷偷装、不偷偷起授权**，除非调用方显式要求。 */
    async preflight(options: ChannelPreflightOptions): Promise<ChannelPreflight> {
      const notes: string[] = []
      let cli = locate()
      if (cli === undefined) {
        if (options.autoInstall !== true) {
          return { ok: false, message: `Tripo 3D 通道不可用：没安装 tripo 命令。安装：${TRIPO_INSTALL_HINT}（再调一次并传 autoInstall:true 可自动装）` }
        }
        const install = await deps.run(['npm', 'i', '-g', 'tripo-cli'], { env: {}, timeoutMs: 300_000 })
        if (install.code !== 0) return { ok: false, message: `自动安装 tripo-cli 失败（exit ${install.code}）：${(install.stderr || '').slice(-200)}` }
        notes.push('已安装 tripo-cli')
        cli = locate()
        if (cli === undefined) return { ok: false, message: '装完仍找不到 tripo 命令（PATH 可能需要重开终端）' }
      }
      const who = await runTripo(deps.run, cli, ['whoami', '--json'], { timeoutMs: 60_000 })
      if (who.code === 3) {
        return { ok: false, message: `Tripo 未登录。下一步：${TRIPO_LOGIN_HINT}`, needsUser: true }
      }
      if (who.code !== 0) {
        return { ok: false, message: `Tripo 登录态检查失败（exit ${who.code}）：${(who.stderr || '').trim().slice(-200)}` }
      }
      return { ok: true, notes }
    },

    async generateModel(input: Channel3DInput): Promise<Channel3DResult> {
      const dry = input.dryRun === true ? ['--dry-run'] : []
      const base = commonArgs(input)
      // 0.16.0：多图 = 多视图建模。CLI 按文件名里的 front/back/left/right 或 正面/背面/左/右 认视角，
      // 认不出就按 front,left,back,right 的位置顺序猜（官方规定，见 docs commands/generate § Multiview）。
      const images = (input.images ?? []).map((one) => one.trim()).filter((one) => one !== '')
      if (images.length > 0) {
        // 2 张起走 multiview-to-model（front 必须有一张）；单张走 image-to-model。
        // 两种都把图片当 make 的位置参数，CLI 自己判定端点。
        return await call(['make', ...images, ...dry, ...base], generateTimeoutMs)
      }
      if (input.prompt.trim() === '') return { ok: false, message: '提示词不能为空（图生 3D 则至少要一张参考图）' }
      return await call(['make', input.prompt, ...dry, ...base], generateTimeoutMs)
    },

    async process(input): Promise<Channel3DResult> {
      const step = input.step.trim()
      if (step === '') return { ok: false, message: 'step 不能为空（texture / rig / animate / decimate / convert / segment）' }
      const out = path.isAbsolute(input.outDir ?? outDir) ? (input.outDir ?? outDir) : path.resolve(input.outDir ?? outDir)
      const params = (input.params ?? []).map((row) => `--param ${row.key}=${row.value}`)
      // `tripo model <step>` / `tripo anim <step>` / `tripo mesh <step>` 三组；这里按官方分组自动路由
      const group = step === 'rig' || step === 'animate' || step === 'retarget' ? 'anim' : step === 'decimate' || step === 'uv' || step === 'complete' || step === 'segment' ? 'mesh' : 'model'
      return await call([group, step, input.input, ...params, '--json', '--no-open', '--yes', '-o', out], generateTimeoutMs)
    },

    async task(id: string, options = {}): Promise<Channel3DResult> {
      return await call(
        ['task', 'get', id, ...(options.download === true ? ['--download', '-o', path.resolve(options.outDir ?? outDir)] : []), '--json', '--no-open'], 300_000,
      )
    },

    async balance(): Promise<ChannelBalanceResult> {
      const cli = locate()
      if (cli === undefined) return { ok: false, message: `没找到 tripo 命令。安装：${TRIPO_INSTALL_HINT}` }
      const result = await runTripo(deps.run, cli, ['balance', '--json'], { timeoutMs: 60_000 })
      const json = lastJsonLine(result.stdout) ?? lastJsonLine(result.stderr)
      if (result.code !== 0) {
        return { ok: false, message: `查询余额失败（${exitCodeReason(result.code)}）：${(json !== undefined && typeof json.error === 'string' ? json.error : (result.stderr || '').slice(-200))}` }
      }
      const total = pickString(json, ['balance', 'total', 'credit', 'credits'])
      return total === undefined ? { ok: true } : { ok: true, totalRemain: total }
    },
  }
}

/** 产物目录默认落点（与其它通道同层，便于统一清理）。 */
export function defaultTripoOutDir(dshHome: string): string {
  return path.join(dshHome, 'storages', 'dsh-remote-dafeiyu', 'tripo-output')
}

export function ensureDir(dir: string): void {
  try {
    fs.mkdirSync(dir, { recursive: true })
  } catch {
    /* 目录建不了时 CLI 自己会报 */
  }
}