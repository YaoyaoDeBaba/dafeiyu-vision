/**
 * xyq/openbone/service —— OpenBone 2D 骨骼动画通道。
 *
 * 为什么单独一条通道：Tripo 出 3D 网格（GLB/FBX），OpenBone 出 2D 骨骼动画（.obone + 图集/精灵图），
 * 两者产物格式、参数、用途都不同，硬塞进一个接口只会让两边都别扭。
 *
 * 输出纪律：
 *   - 一律断言退出码；成功的一条命令打印 `wrote <path>`，从这里捞产物路径；
 *   - 失败把 `error: ...` 原样回给调用方（CLI 的报错本来就人话，别二次加工）；
 *   - 产物路径收成绝对路径。
 */
import fs from 'node:fs'
import path from 'node:path'
import type { CliRunner, CliRunResult } from '../cli.js'
import { locateOpenBoneCli, openboneError, runOpenBone, wrotePaths, OPENBONE_INSTALL_HINT } from './cli.js'

export interface OpenBoneServiceDeps {
  run: CliRunner
  log?: (message: string, fields?: Record<string, string | number | boolean | undefined>) => void
  /** 产物目录（绝对路径）。 */
  outDir: string
  /** 定位函数（测试注入）。 */
  locate?: () => string | undefined
  /** 单条命令上限：export/render 批量时可能久，默认 10 分钟。 */
  timeoutMs?: number
}

export interface OpenBoneResult {
  ok: boolean
  message?: string
  /** 产物绝对路径（wrote 行捞出来的）。 */
  files?: string[]
  /** summary / validate 这类命令的文本输出。 */
  text?: string
}

export interface OpenBoneExportInput {
  /** 源 .obone 文件（绝对路径），或目录/glob —— 原样交给 CLI。 */
  input: string
  /** obone | json | obonb | atlas | png | jpeg | apng | gif | psd | avi | mov | mp4 | webm | spritesheet | web */
  format: string
  /** 动画名筛选（spritesheet/json/obonb 有效）。 */
  animation?: string
  /** 多动画逗号分隔（spritesheet/json/obonb 有效）。 */
  animations?: string
  /** spritesheet 引擎预设：unity|godot|flutter|generic。 */
  engine?: string
  scale?: number
  fps?: number
  duration?: number
  transparent?: boolean
  /** 输出子目录名（默认按时间戳）。 */
  outName?: string
}

export interface OpenBoneRenderInput {
  input: string
  animation?: string
  /** 取哪一刻（秒）。 */
  time?: number
  scale?: number
  /** 画出骨架。 */
  bones?: boolean
  /** 画出点击/命中区域。 */
  boundingBoxes?: boolean
  /** 输出文件名（默认 frame.png）。 */
  outName?: string
}

const ALLOWED_FORMATS = new Set([
  'obone', 'json', 'obonb', 'atlas', 'png', 'jpeg', 'apng', 'gif',
  'psd', 'avi', 'mov', 'mp4', 'webm', 'spritesheet', 'web',
])

/** 只允许处理这几个扩展名，别把任意路径交给 CLI。 */
const INPUT_EXT = /\.(obone|json|skel|atlas|png|jpe?g|webp)$/i

export function createOpenBoneService(deps: OpenBoneServiceDeps) {
  const outDir = path.isAbsolute(deps.outDir) ? deps.outDir : path.resolve(deps.outDir)
  const timeoutMs = deps.timeoutMs ?? 600_000
  const locate = deps.locate ?? (() => locateOpenBoneCli())

  const abs = (p: string): string => (path.isAbsolute(p) ? p : path.resolve(p))

  async function call(args: string[], ms = timeoutMs, cwd?: string): Promise<OpenBoneResult> {
    const cli = locate()
    if (cli === undefined) return { ok: false, message: `没找到 openbone 命令。安装：${OPENBONE_INSTALL_HINT}` }
    const result = await runOpenBone(deps.run, cli, args, { timeoutMs: ms })
    return toResult(result)
  }

  function toResult(result: CliRunResult): OpenBoneResult {
    if (result.code !== 0) return { ok: false, message: openboneError(result) }
    const files = wrotePaths(result.stdout).map((one) => (path.isAbsolute(one) ? one : path.resolve(one)))
    const text = String(result.stdout ?? '').trim()
    return { ok: true, ...(files.length === 0 ? {} : { files }), ...(text === '' ? {} : { text }) }
  }

  /**
   * 输入路径只做形状校验：必须存在、扩展名在白名单里。
   * 注意：调用方必须**先**确认 CLI 装没装——没装的时候报「找不到文件」会把人带偏。
   */
  function checkInput(input: string): string | undefined {
    const one = String(input ?? '').trim()
    if (one === '') return '输入路径不能为空'
    const target = abs(one)
    if (!INPUT_EXT.test(target)) return `只接受 .obone/.json/.skel/.atlas/图片，收到的是「${path.basename(target)}」`
    // glob 里带 * 的不做存在性检查（交给 CLI）
    if (!/[*?[]/.test(target) && !fs.existsSync(target)) return `找不到文件：${target}`
    return undefined
  }

  const needDir = (name?: string): string => {
    const sub = String(name ?? '').trim() === '' ? `ob-${Date.now().toString(36)}` : String(name).trim().replace(/[\\/:*?"<>|]/g, '_')
    const target = path.join(outDir, sub)
    fs.mkdirSync(target, { recursive: true })
    return target
  }

  return {
    id: 'openbone' as const,
    label: 'OpenBone',

    /** 装没装。OpenBone 免费，没有登录这一步。 */
    async probe(): Promise<{ available: boolean; cliPath?: string; reason?: string; hint?: string }> {
      const cli = locate()
      return cli === undefined
        ? { available: false, reason: '没安装 openbone 命令', hint: OPENBONE_INSTALL_HINT }
        : { available: true, cliPath: cli }
    },

    /** 校验：CI 用，出错退出码非 0，原因在 message。 */
    async validate(input: string): Promise<OpenBoneResult> {
      const missing = locate() === undefined ? `没找到 openbone 命令。安装：${OPENBONE_INSTALL_HINT}` : undefined
      if (missing !== undefined) return { ok: false, message: missing }
      const bad = checkInput(input)
      if (bad !== undefined) return { ok: false, message: bad }
      return await call(['validate', abs(input)], 60_000)
    },

    /** 结构摘要：骨骼/槽位/图片/动画/状态机，纯文本。 */
    async summary(input: string): Promise<OpenBoneResult> {
      const missing = locate() === undefined ? `没找到 openbone 命令。安装：${OPENBONE_INSTALL_HINT}` : undefined
      if (missing !== undefined) return { ok: false, message: missing }
      const bad = checkInput(input)
      if (bad !== undefined) return { ok: false, message: bad }
      return await call(['summary', abs(input)], 60_000)
    },

    /** 渲染单帧到 PNG。 */
    async render(input: OpenBoneRenderInput): Promise<OpenBoneResult> {
      const bad = checkInput(input.input)
      if (bad !== undefined) return { ok: false, message: bad }
      const dir = needDir()
      const outFile = path.join(dir, String(input.outName ?? 'frame.png').replace(/[\\/:*?"<>|]/g, '_'))
      const args = ['render', abs(input.input)]
      if (input.animation !== undefined && input.animation.trim() !== '') args.push('--animation', input.animation.trim())
      if (input.time !== undefined && Number.isFinite(input.time)) args.push('--time', String(input.time))
      if (input.scale !== undefined && Number.isFinite(input.scale)) args.push('--scale', String(input.scale))
      if (input.bones === true) args.push('--bones')
      if (input.boundingBoxes === true) args.push('--bounding-boxes')
      args.push('--out', outFile)
      const result = await call(args, timeoutMs)
      // CLI 打印的是相对路径（wrote frame.png），产物实际在 outFile
      if (result.ok === true) return { ...result, files: fs.existsSync(outFile) ? [outFile] : result.files }
      return result
    },

    /** 导出（15 种格式）。 */
    async export(input: OpenBoneExportInput): Promise<OpenBoneResult> {
      const missing = locate() === undefined ? `没找到 openbone 命令。安装：${OPENBONE_INSTALL_HINT}` : undefined
      if (missing !== undefined) return { ok: false, message: missing }
      // 格式先判：格式不对时，文件在不在都没意义
      const format = String(input.format ?? '').trim().toLowerCase()
      if (!ALLOWED_FORMATS.has(format)) return { ok: false, message: `不支持的格式「${format}」，可选：${[...ALLOWED_FORMATS].join(' / ')}` }
      const bad = checkInput(input.input)
      if (bad !== undefined) return { ok: false, message: bad }
      const dir = needDir(input.outName)
      const args = ['export', abs(input.input), '--format', format, '--out', dir]
      if (input.animation !== undefined && input.animation.trim() !== '') args.push('--animation', input.animation.trim())
      if (input.animations !== undefined && input.animations.trim() !== '') args.push('--animations', input.animations.trim())
      if (input.engine !== undefined && input.engine.trim() !== '') args.push('--engine', input.engine.trim())
      if (input.scale !== undefined && Number.isFinite(input.scale)) args.push('--scale', String(input.scale))
      if (input.fps !== undefined && Number.isFinite(input.fps)) args.push('--fps', String(input.fps))
      if (input.duration !== undefined && Number.isFinite(input.duration)) args.push('--duration', String(input.duration))
      if (input.transparent === true) args.push('--transparent')
      const result = await call(args, timeoutMs)
      if (result.ok !== true) return result
      // export 打印的是相对路径，统一换成目录里的真实文件
      const files = collectFiles(dir)
      return { ok: true, ...(result.message === undefined ? {} : { message: result.message }), files }
    },

    /** 导入 Spine JSON / DragonBones，产出 .obone。 */
    async importFile(input: { input: string; atlas?: string; images?: string; outName?: string }): Promise<OpenBoneResult> {
      const bad = checkInput(input.input)
      if (bad !== undefined) return { ok: false, message: bad }
      const dir = needDir()
      const base = path.basename(input.input, path.extname(input.input))
      const outFile = path.join(dir, String(input.outName ?? `${base}.obone`).replace(/[\\/:*?"<>|]/g, '_'))
      const args = ['import', abs(input.input), '--out', outFile]
      if (input.atlas !== undefined && input.atlas.trim() !== '') args.push('--atlas', abs(input.atlas.trim()))
      if (input.images !== undefined && input.images.trim() !== '') args.push('--images', abs(input.images.trim()))
      const result = await call(args, timeoutMs)
      if (result.ok === true) return { ...result, files: fs.existsSync(outFile) ? [outFile] : result.files }
      return result
    },

    /** 自动绑骨：把分散的图片部件装成带骨骼的角色。 */
    async autorig(input: { input: string; slots?: string; noIk?: boolean; outName?: string; dryRun?: boolean }): Promise<OpenBoneResult> {
      const bad = checkInput(input.input)
      if (bad !== undefined) return { ok: false, message: bad }
      const dir = needDir()
      const outFile = path.join(dir, String(input.outName ?? 'rigged.obone').replace(/[\\/:*?"<>|]/g, '_'))
      const args = ['autorig', abs(input.input), '--out', outFile]
      if (input.slots !== undefined && input.slots.trim() !== '') args.push('--slots', input.slots.trim())
      if (input.noIk === true) args.push('--no-ik')
      if (input.dryRun === true) args.push('--dry-run')
      const result = await call(args, timeoutMs)
      if (result.ok === true && fs.existsSync(outFile)) return { ...result, files: [outFile] }
      return result
    },
  }
}

/** 递归收集目录下的文件（export 的产物可能在子目录里）。 */
function collectFiles(dir: string, acc: string[] = [], depth = 0): string[] {
  if (depth > 3) return acc
  let rows: fs.Dirent[] = []
  try {
    rows = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return acc
  }
  for (const row of rows) {
    const full = path.join(dir, row.name)
    if (row.isDirectory()) collectFiles(full, acc, depth + 1)
    else if (row.isFile()) acc.push(full)
  }
  return acc
}

export type OpenBoneService = ReturnType<typeof createOpenBoneService>

/** 产物目录默认落点（与其它通道同层，便于统一清理）。 */
export function defaultOpenBoneOutDir(dshHome: string): string {
  return path.join(dshHome, 'storages', 'dsh-remote-dafeiyu', 'openbone-output')
}