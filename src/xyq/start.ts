/**
 * xyq/start — 宿主接线：挂四条设置页路由、注册四个工具、注入使用提示。
 *
 * 与识图/记忆同一条纪律：软探测 `webServer` / `tools` / `systemPrompt`，
 * 任何一块挂不上都只少那一块，远控主链路不受影响；`stop()` 幂等。
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import { createXyqService, type XyqService } from './service.js'
import { resolveXyqConfigFile, readXyqConfig } from './config.js'
import {
  XYQ_BALANCE_ROUTE,
  XYQ_CANVAS_ROUTE,
  XYQ_CONFIG_ROUTE,
  XYQ_DESCRIBE_ROUTE,
  XYQ_FILE_ROUTE,
  XYQ_GENERATE_ROUTE,
  XYQ_MODELS_ROUTE,
  XYQ_RESULT_ROUTE,
  XYQ_STATUS_ROUTE,
  XYQ_TRIPO_GENERATE_ROUTE,
  XYQ_TRIPO_ROUTE,
  XYQ_OPENBONE_ROUTE,
  xyqConfigHandler,
  xyqDescribeHandler,
  xyqFileHandler,
  xyqCanvasHandler,
  xyqGenerateHandler,
  xyqQueryHandler,
  xyqResultHandler,
  xyqTripoGenerateHandler,
  xyqTripoQueryHandler,
  xyqTripoRouter,
  xyqOpenBoneRouter,
  type XyqRouteDeps,
} from './routes.js'
import { xyqTools } from './tools.js'
import { defaultCliRunner, locateXyqCli, resolveCliPath, type CliRunner } from './cli.js'
import { createJimengService } from './jimeng/service.js'
import type { LocateDeps } from './jimeng/cli.js'
import type { GenerationChannel } from './channel.js'
import { readXyqSkillBody, XYQ_SKILL_NAME } from './skill.js'
import { createCanvasCli } from './canvas/cli.js'
import { createCanvasService } from './canvas/service.js'
import { canvasTools } from './canvas/tools.js'
import { createTripoService } from './tripo/service.js'
import { tripoTools } from './tripo/tools.js'
import { defaultTripoOutDir } from './tripo/service.js'
import { createOpenBoneService, defaultOpenBoneOutDir } from './openbone/service.js'
import { openboneTools } from './openbone/tools.js'
import { fileURLToPath } from 'node:url'

interface LooseContext {
  get?<T>(name: string, optional: true): T | undefined
  inject?(names: string[], callback: (scoped: unknown) => void): unknown
  effect?(execute: () => (() => unknown) | void): unknown
}

interface Registerable {
  register(route: {
    kind: 'exact'
    path: string
    /**
     * DSH 0.3.0 起路由准入默认 `required`（没有准入 peer 就 401/503）：肥鱼做梦的
     * 设置页分栏在浏览器里直取这些回环路由，所以**每条都要显式 anonymous**。
     * 防线在 handler 里（xyq/routes.ts 的 rejected()：hostIsLoopback + origin 检查）。
     */
    auth?: 'anonymous' | 'required' | 'deny'
    handler: (request: IncomingMessage, response: ServerResponse) => unknown
  }): () => void
}

export interface XyqHandle {
  stop(): void
  readonly probe: Record<string, string>
  readonly service: XyqService
}

// 提示文本的唯一一份（推送按钮也复用）。
import { xyqGuidance as guidanceText } from './guidance.js'

export function startXyq(
  ctx: LooseContext,
  deps: {
    dshHome: string
    log: (message: string, fields?: Record<string, string | number | boolean | undefined>) => void
    run?: CliRunner
    resolveCli?: () => Promise<string | undefined>
    /** 测试注入：换掉即梦通道实现（不传就按本机现状探测）。 */
    jimengChannel?: GenerationChannel
    /** 测试注入：即梦 CLI 的定位依赖（假 exists/listDir 等）。 */
    jimengLocateDeps?: LocateDeps
    /** 即梦产物落盘目录；默认 <dshHome>/storages/dsh-remote-dafeiyu/jimeng-output。 */
    jimengOutDir?: string
    /** OpenBone 产物落盘目录；默认 <dshHome>/storages/dsh-remote-dafeiyu/openbone-output。 */
    openboneOutDir?: string
    /**
     * 等 `tools` 服务（晚到服务）的轮询间隔，默认 500ms。
     * 测试注入用：让它更快跑到「晚到」的那一刻。
     */
    toolsPollMs?: number
    /** 等 `tools` 服务的最长时间，默认 30 秒（超时就 no-tools 并留日志）。 */
    toolsWaitMs?: number
  },
): XyqHandle {
  const probe: Record<string, string> = {}
  // 插件包根目录（dist/bundle/index.js → 上两级），用来找 assets/skills/<skill>/SKILL.md
  const packageRoot = ((): string => {
    try {
      return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
    } catch {
      return process.cwd()
    }
  })()
  const skillAssetsRoot = path.join(packageRoot, 'assets', 'skills', XYQ_SKILL_NAME)
  const run = deps.run ?? defaultCliRunner
  const resolveCli =
    deps.resolveCli ??
    (() => resolveCliPath(run, { log: (message, fields) => deps.log(message, fields) }))
  const configFile = resolveXyqConfigFile(deps.dshHome)
  // 产物目录（绝对路径）：路由的 file 白名单与服务默认 outDir 共用同一个
  const outDir = path.join(deps.dshHome, 'storages', 'dsh-remote-dafeiyu', 'xyq-output')
  // 即梦通道：二进制按绝对路径 spawn（安装器不进 PATH），产物落 storages 里与云雀同层。
  const jimengChannel =
    deps.jimengChannel ??
    createJimengService({
      run,
      log: deps.log,
      outDir: deps.jimengOutDir ?? path.join(deps.dshHome, 'storages', 'dsh-remote-dafeiyu', 'jimeng-output'),
      ...(deps.jimengLocateDeps === undefined ? {} : { locateDeps: deps.jimengLocateDeps }),
    })
  // Tripo 3D 通道（0.12.0）：独立的一组工具，产物落 tripo-output；不可用只影响这组，云雀/即梦一行不动。
  const tripoChannel = createTripoService({
    run,
    log: deps.log,
    outDir: defaultTripoOutDir(deps.dshHome),
  })
  // OpenBone 2D 骨骼动画（0.17.0）：MIT 免费，无需授权；产物落 openbone-output。
  // 与 Tripo 并列：Tripo 出 3D 网格，OpenBone 出 2D 骨骼/精灵图。
  const openboneChannel = createOpenBoneService({
    run,
    log: deps.log,
    outDir: deps.openboneOutDir ?? defaultOpenBoneOutDir(deps.dshHome),
  })
  // 即梦画布（只读起步）：**独立的 flag（--format json）与信封（{ok,data,error}）**，见 canvas/cli.ts
  const canvasCli = createCanvasCli({ run })
  const canvasService = createCanvasService({ cli: canvasCli, log: deps.log })
  // `locateCli` 是**纯定位**（不装）：云雀自愈默认只报错，装不装由调用方的 autoInstall 决定；
  // `resolveCli` 仍留在 call() 里（真正跑命令时的兜底）。
  const service = createXyqService({
    configFile,
    run,
    resolveCli,
    locateCli: () => locateXyqCli(),
    log: deps.log,
    // 0.12.0：产物目录显式给（绝对路径），工具回到的 files 就不再是相对 `xyq_output\xxx.png`
    outDir,
    channels: { jimeng: jimengChannel },
  })

  const disposers: Array<() => void> = []
  let unregister: (() => void) | undefined
  let started = false
  let stopped = false
  /** 工具是否已注册（轮询等晚到的 tools 服务，避免重复注册）。 */
  let toolsRegistered = false
  /** 等 tools 服务的定时器（stop() 要清掉）。 */
  let toolPoll: NodeJS.Timeout | undefined

  // 0.16.0：canvas 早就在了但一直没进 routeDeps（/xyq/canvas 路由从来注册不上），这次一并补上。
  /**
   * 设置页「装/登录」两条动作要跑真命令（npm i -g / tripo login）。
   * 复用同一个 `run`（CliRunner）：Windows 下 .cmd 要 shell 解析，runner 里已处理。
   */
  const tripoRunCommand = async (
    args: string[],
    timeoutMs: number,
  ): Promise<{ code: number | null; stdout: string; stderr: string }> => {
    try {
      const result = await run(args, { timeoutMs, env: { ...process.env } as Record<string, string> })
      return { code: typeof result?.code === 'number' ? result.code : 0, stdout: String(result?.stdout ?? ''), stderr: String(result?.stderr ?? '') }
    } catch (error) {
      return { code: 1, stdout: '', stderr: String((error as Error)?.message ?? error) }
    }
  }
  const routeDeps: XyqRouteDeps = { service, outDir, log: deps.log, canvas: canvasService, tripo: tripoChannel, openbone: openboneChannel }
  const tryStart = (): void => {
    if (started || stopped) return
    started = true
    try {
      const registers: Array<[string, (request: IncomingMessage, response: ServerResponse) => unknown]> = [
        [XYQ_CONFIG_ROUTE, xyqConfigHandler(routeDeps)],
        [XYQ_STATUS_ROUTE, xyqQueryHandler('status', routeDeps)],
        [XYQ_BALANCE_ROUTE, xyqQueryHandler('balance', routeDeps)],
        [XYQ_MODELS_ROUTE, xyqQueryHandler('models', routeDeps)],
        [XYQ_DESCRIBE_ROUTE, xyqDescribeHandler(routeDeps)],
        [XYQ_GENERATE_ROUTE, xyqGenerateHandler(routeDeps)],
        [XYQ_RESULT_ROUTE, xyqResultHandler(routeDeps)],
        [XYQ_FILE_ROUTE, xyqFileHandler(routeDeps)],
        // 0.16.0 Tripo 3D：GET=状态/余额，POST=装/登录动作（同一路径按方法分发，不能注册两次）
        [XYQ_TRIPO_ROUTE, xyqTripoRouter(routeDeps, tripoRunCommand)],
        [XYQ_TRIPO_GENERATE_ROUTE, xyqTripoGenerateHandler(routeDeps)],
        // 0.17.0 OpenBone 2D 骨骼动画
        [XYQ_OPENBONE_ROUTE, xyqOpenBoneRouter(routeDeps)],
      ]
      for (const [path, handler] of registers) {
        disposers.push(web!.register({ kind: 'exact', path, auth: 'anonymous', handler }))
      }
      unregister = () => {
        for (const dispose of disposers.splice(0)) dispose()
      }
      probe.routes = 'registered'
    } catch (error) {
      probe.routes = `register threw: ${String((error as Error)?.message ?? error).slice(0, 80)}`
      started = false
      if (disposers.length > 0) {
        const registered = disposers.splice(0)
        unregister = () => {
          for (const dispose of registered) dispose()
        }
      }
    }
  }

  let web: Registerable | undefined
  const acceptWeb = (value: unknown, via: string): boolean => {
    if (!value || typeof value !== 'object') return false
    if (typeof (value as Registerable).register !== 'function') {
      probe.webServer = 'object without register()'
      return false
    }
    web = value as Registerable
    probe.webServer = via
    tryStart()
    return true
  }
  const pickFrom = (source: unknown): unknown => {
    if (!source || typeof source !== 'object') return undefined
    const asContext = source as { get?: (n: string, optional: true) => unknown }
    if (typeof asContext.get === 'function') {
      try {
        const got = asContext.get('webServer', true)
        if (got) return got
      } catch {
        /* 这个候选没有该服务 */
      }
    }
    try {
      return (source as Record<string, unknown>)['webServer']
    } catch {
      return undefined
    }
  }
  try {
    const found = ctx.get?.('webServer', true)
    if (found) acceptWeb(found, 'via get')
    else probe.webServer = 'none'
  } catch (error) {
    probe.webServer = `get threw: ${String((error as Error)?.message ?? error).slice(0, 80)}`
  }
  try {
    ctx.inject?.(['webServer'], ((...args: unknown[]) => {
      try {
        for (const candidate of [args[0], ...args, ctx]) if (acceptWeb(pickFrom(candidate), 'via inject')) return
        probe.webServer = `${probe.webServer ?? 'none'} (inject fired, empty)`
      } catch (error) {
        probe['injectThrew:webServer'] = String((error as Error)?.message ?? error).slice(0, 160)
      }
    }) as never)
  } catch (error) {
    probe['injectThrew:webServer'] = String((error as Error)?.message ?? error).slice(0, 160)
  }

  // 工具：配置里关掉就不注册（改开关要重启，与识图同一条）
  const config = readXyqConfig(configFile)
  if (!config.enabled) {
    probe.tools = 'disabled-by-config'
  } else {
    /*
     * `tools` 是**晚到服务**（与识图同一条纪律，2026-11-27 真机暴露）：
     * `apply` 期间 `ctx.get('tools')` 可能还没有——取一次没有就 `no-tools` 会**永久**丢掉工具。
     * 所以这里轮询等它（最多 30 秒、500ms 一次），拿到就注册；stop() 会清掉定时器。
     */
    const attachTools = (host: { register?: (definition: Record<string, unknown>) => unknown } | undefined): boolean => {
      if (toolsRegistered || host === undefined || typeof host.register !== 'function') return false
      try {
        // `xyq_guide` 读的就是 skill 那份 SKILL.md —— 单一真源（同识图的做法）。
        const definitions = [
          ...xyqTools(service, { guideBody: () => readXyqSkillBody(skillAssetsRoot), canvas: canvasService }),
          ...canvasTools(canvasService, { maxCredits: config.canvasMaxCredits }),
          // 0.12.0（2026-12-14）：Tripo 3D 工具组——与生图/生视频并列的第二组工具，产物是网格资产。
          ...tripoTools({ channel: tripoChannel }),
          ...openboneTools({ channel: openboneChannel }),
        ]
        for (const tool of definitions) host.register(tool)
        toolsRegistered = true
        probe.tools = `registered(${definitions.length})`
        return true
      } catch (error) {
        probe.tools = `threw: ${String((error as Error)?.message ?? error).slice(0, 80)}`
        return false
      }
    }
    if (!attachTools(ctx.get?.('tools', true) as { register?: (definition: Record<string, unknown>) => unknown } | undefined)) {
      probe.tools = probe.tools ?? 'pending'
      const pollMs = deps.toolsPollMs ?? 500
      const waitLimit = deps.toolsWaitMs ?? 30_000
      let waited = 0
      toolPoll = setInterval(() => {
        waited += pollMs
        if (stopped || toolsRegistered) {
          if (toolPoll !== undefined) clearInterval(toolPoll)
          toolPoll = undefined
          return
        }
        if (attachTools(ctx.get?.('tools', true) as { register?: (definition: Record<string, unknown>) => unknown } | undefined)) {
          if (toolPoll !== undefined) clearInterval(toolPoll)
          toolPoll = undefined
          deps.log('肥鱼做梦工具已注册（tools 服务晚到）', { waitedMs: waited })
          return
        }
        if (waited >= waitLimit) {
          if (toolPoll !== undefined) clearInterval(toolPoll)
          toolPoll = undefined
          probe.tools = 'no-tools（等了 30 秒）'
          deps.log('没拿到 tools 服务，生成工具没注册（路由与设置页不受影响）')
        }
      }, deps.toolsPollMs ?? 500)
      toolPoll.unref?.()
    }
    try {
      const systemPrompt = ctx.get?.('systemPrompt', true) as
        | { section?: (definition: { name: string; order: number; text: string }) => unknown }
        | undefined
      if (systemPrompt && typeof systemPrompt.section === 'function') {
        systemPrompt.section({ name: 'dafeiyu:xyq', order: 10095, text: guidanceText(config.freedom) })
        probe.section = 'registered'
      } else {
        probe.section = 'no-systemPrompt'
      }
    } catch (error) {
      probe.section = `threw: ${String((error as Error)?.message ?? error).slice(0, 80)}`
    }
  }

  // 即梦通道：只探一次（只看装没装）；不可用只标这一条通道 + 一行日志，云雀完全不受影响。
  void (async () => {
    try {
      const status = await jimengChannel.probe()
      if (status.available) {
        probe.jimeng = `available:${status.cliPath}`
      } else {
        probe.jimeng = `unavailable:${status.reason}`
        deps.log('即梦通道不可用（小云雀不受影响）', { reason: status.reason })
      }
    } catch (error) {
      probe.jimeng = `probe threw:${String((error as Error)?.message ?? error).slice(0, 80)}`
      deps.log('即梦通道探测抛错（小云雀不受影响）', {
        message: String((error as Error)?.message ?? error).slice(0, 200),
      })
    }
    // 画布是**另一条 CLI**（dreamina-canvas）：各探各的，缺一个不影响另一个。
    // 放在即梦之后：它要多跑一次 `auth status`（子进程），别把 probe.jimeng 拖晚。
    try {
      const canvasPath = canvasCli.path()
      probe.canvas = canvasPath === undefined ? 'unavailable:没找到 dreamina-canvas' : `available:${canvasPath}`
      if (canvasPath === undefined) {
        deps.log('即梦画布不可用（短剧/云雀不受影响）', { hint: 'irm https://jimeng.jianying.com/canvas-cli/install.ps1 | iex' })
      } else {
        const canvasStatus = await canvasService.status()
        probe['canvas.auth'] =
          canvasStatus.ok === true
            ? canvasStatus.data?.loggedIn === true
              ? 'logged-in'
              : 'not-logged-in'
            : `unknown:${String(canvasStatus.message ?? '').slice(0, 110)}`
      }
    } catch (error) {
      probe.canvas = `probe threw:${String((error as Error)?.message ?? error).slice(0, 80)}`
    }
  })()

  return {
    probe,
    service,
    stop(): void {
      if (stopped) return
      stopped = true
      try {
        unregister?.()
      } catch {
        /* 停机不许抛 */
      }
      unregister = undefined
      // 还在等 tools 服务就停掉轮询（否则定时器会拖住进程）
      if (toolPoll !== undefined) {
        clearInterval(toolPoll)
        toolPoll = undefined
      }
    },
  }
}
