/**
 * xyq/routes — 设置页用的只读/配置路由（仅回环，写要 `x-drc-pair`）。
 *
 * 只暴露“设置页需要的”：配置（密钥脱敏）、登录状态、余额、模型列表。
 * 生成本身走工具调用，不在这里开第二条收费入口。
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
// 拆包说明（2026-11-16）：原来 import 的是本体 `src/pill/routes.ts` 那四个守卫，
// 现在用本包 `../http/guards.js` 里逐字照抄的那一份（独立包不能引本体代码）。
import { applyCors, preflight, hostIsLoopback, originIsLoopbackOrAbsent } from '../http/guards.js'
import type { XyqService } from './service.js'
import type { CanvasService } from './canvas/service.js'
import { channelParamError, normalizeChannelId, type ChannelId, type GenerationChannel3D } from './channel.js'

/**
 * 路由上的 channel 解析：**没传就用设置里的默认通道**（默认 xyq）。
 * 传了不认识的 → 400 中文原因（不静默回落，免得"以为在跑即梦、其实在跑云雀"）。
 */
function channelFrom(value: string | null, deps: { service: XyqService }): { channel: ChannelId; error?: string } {
  const fallback = deps.service.config().defaultChannel
  if (value === null || value.trim() === '') return { channel: fallback }
  const id = normalizeChannelId(value)
  return id === undefined ? { channel: fallback, error: channelParamError(value) } : { channel: id }
}

export const XYQ_CONFIG_ROUTE = '/api/dsh-remote-dafeiyu/xyq/config'
export const XYQ_STATUS_ROUTE = '/api/dsh-remote-dafeiyu/xyq/status'
export const XYQ_BALANCE_ROUTE = '/api/dsh-remote-dafeiyu/xyq/balance'
export const XYQ_MODELS_ROUTE = '/api/dsh-remote-dafeiyu/xyq/models'
export const XYQ_DESCRIBE_ROUTE = '/api/dsh-remote-dafeiyu/xyq/describe'
export const XYQ_GENERATE_ROUTE = '/api/dsh-remote-dafeiyu/xyq/generate'
export const XYQ_RESULT_ROUTE = '/api/dsh-remote-dafeiyu/xyq/result'
export const XYQ_FILE_ROUTE = '/api/dsh-remote-dafeiyu/xyq/file'
/** 即梦画布只读（设置页面板用）：?what=status|canvases|current|nodes */
export const XYQ_CANVAS_ROUTE = '/api/dsh-remote-dafeiyu/xyq/canvas'
/**
 * Tripo 3D 通道（0.16.0，2026-12-15）：
 *   GET  ?what=status|balance  → 装没装 / 登没登 / 多少积分
 *   POST {action:'install'|'login'} → 自动装 CLI、发起设备码登录
 * 设置页卡片与悬浮面板的 3D 页签共用这两条。
 */
export const XYQ_TRIPO_ROUTE = '/api/dsh-remote-dafeiyu/xyq/tripo'
/** 3D 生成（长任务，3~6 分钟）：POST {prompt, model, format, images?} */
export const XYQ_TRIPO_GENERATE_ROUTE = '/api/dsh-remote-dafeiyu/xyq/tripo/generate'
/**
 * OpenBone 2D 骨骼动画（0.17.0，2026-12-15）：MIT 免费，无需授权。
 *   GET  ?what=status        → 装没装 / 路径
 *   POST {action:'export',input,format,...} → 导出（长任务）
 */
export const XYQ_OPENBONE_ROUTE = '/api/dsh-remote-dafeiyu/xyq/openbone'

export interface XyqRouteDeps {
  service: XyqService
  /** 生成的产物目录（file 路由只允许读这下面）。 */
  outDir: string
  /** 即梦画布只读服务（0.9.0）；没装画布 CLI 时为 undefined，路由如实回 unavailable。 */
  canvas?: CanvasService
  /** Tripo 3D 通道（0.16.0）；没挂上时三条 tripo 路由如实回 unavailable。 */
  tripo?: GenerationChannel3D
  /** OpenBone 2D 骨骼动画通道（0.17.0）。 */
  openbone?: { probe(): Promise<{ available: boolean; cliPath?: string; reason?: string; hint?: string }>; export(input: { input: string; format: string; animation?: string; animations?: string; engine?: string; scale?: number; fps?: number; outName?: string; transparent?: boolean }): Promise<{ ok: boolean; message?: string; files?: string[] }>; summary(input: string): Promise<{ ok: boolean; message?: string; text?: string }>; render(input: { input: string; animation?: string; time?: number; bones?: boolean }): Promise<{ ok: boolean; message?: string; files?: string[] }> }
  log: (message: string, fields?: Record<string, string | number | boolean | undefined>) => void
}

function json(response: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  response.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) })
  response.end(payload)
}

function rejected(request: IncomingMessage): string | undefined {
  if (!hostIsLoopback(request.headers.host)) return 'host-not-loopback'
  if (!originIsLoopbackOrAbsent(request.headers.origin)) return 'origin-not-trusted'
  return undefined
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    request.on('data', (chunk: Buffer) => {
      size += chunk.byteLength
      if (size > 16 * 1024) {
        reject(new Error('请求体太大'))
        request.destroy()
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    request.on('error', reject)
  })
}

export function xyqConfigHandler(deps: XyqRouteDeps) {
  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    applyCors(request, response)
    if (preflight(request, response)) return
    const denied = rejected(request)
    if (denied) {
      json(response, 403, { ok: false, error: denied })
      return
    }
    if (request.method === 'GET' || request.method === 'HEAD') {
      json(response, 200, { ok: true, config: deps.service.view() })
      return
    }
    if (request.method !== 'POST') {
      json(response, 405, { ok: false, error: '只支持 GET / POST' })
      return
    }
    if (String(request.headers['x-drc-pair'] ?? '') === '') {
      json(response, 403, { ok: false, error: 'missing x-drc-pair' })
      return
    }
    try {
      const body = JSON.parse(await readBody(request)) as unknown
      json(response, 200, { ok: true, config: deps.service.update(body) })
    } catch (error) {
      json(response, 400, { ok: false, error: String((error as Error)?.message ?? error).slice(0, 200) })
    }
  }
}

/** status / balance / models 三条只读路由。 */
export function xyqQueryHandler(kind: 'status' | 'balance' | 'models', deps: XyqRouteDeps) {
  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    applyCors(request, response)
    if (preflight(request, response)) return
    const denied = rejected(request)
    if (denied) {
      json(response, 403, { ok: false, error: denied })
      return
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      json(response, 405, { ok: false, error: '只支持 GET' })
      return
    }
    try {
      if (kind === 'status') {
        json(response, 200, await deps.service.status())
        return
      }
      if (kind === 'balance') {
        const picked = channelFrom(new URL(request.url ?? '/', 'http://localhost').searchParams.get('channel'), deps)
        if (picked.error !== undefined) {
          json(response, 400, { ok: false, error: picked.error })
          return
        }
        json(response, 200, { ...(await deps.service.balance(picked.channel)), channel: picked.channel })
        return
      }
      const url = new URL(request.url ?? '/', 'http://localhost')
      const type = url.searchParams.get('type') === 'image' ? 'image' : 'video'
      const picked = channelFrom(url.searchParams.get('channel'), deps)
      if (picked.error !== undefined) {
        json(response, 400, { ok: false, error: picked.error })
        return
      }
      const models = await deps.service.models(type, picked.channel, { autoInstall: url.searchParams.get('autoInstall') === 'true' })
      json(response, 200, { ...models, channel: picked.channel })
    } catch (error) {
      deps.log('小云雀查询路由失败', { kind, message: String((error as Error)?.message ?? error).slice(0, 160) })
      json(response, 500, { ok: false, error: String((error as Error)?.message ?? error).slice(0, 200) })
    }
  }
}

/** `GET /xyq/describe?name=&type=`：模型的比例/分辨率/时长等选项。 */
export function xyqDescribeHandler(deps: XyqRouteDeps) {
  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    applyCors(request, response)
    if (preflight(request, response)) return
    const denied = rejected(request)
    if (denied) return json(response, 403, { ok: false, error: denied })
    if (request.method !== 'GET' && request.method !== 'HEAD') return json(response, 405, { ok: false, error: '只支持 GET' })
    const url = new URL(request.url ?? '/', 'http://localhost')
    const name = (url.searchParams.get('name') ?? '').trim()
    const type = url.searchParams.get('type') === 'video' ? 'video' : 'image'
    if (name === '') return json(response, 400, { ok: false, error: '缺少 name' })
    const picked = channelFrom(url.searchParams.get('channel'), deps)
    if (picked.error !== undefined) return json(response, 400, { ok: false, error: picked.error })
    try {
      json(response, 200, { ...(await deps.service.describe(name, type, picked.channel)), channel: picked.channel })
    } catch (error) {
      json(response, 500, { ok: false, error: String((error as Error)?.message ?? error).slice(0, 200) })
    }
  }
}

/** `POST /xyq/generate`：提交生图/生视频任务（不等待完成）。 */
export function xyqGenerateHandler(deps: XyqRouteDeps) {
  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    applyCors(request, response)
    if (preflight(request, response)) return
    const denied = rejected(request)
    if (denied) return json(response, 403, { ok: false, error: denied })
    if (request.method !== 'POST') return json(response, 405, { ok: false, error: '只支持 POST' })
    if (String(request.headers['x-drc-pair'] ?? '') === '') return json(response, 403, { ok: false, error: 'missing x-drc-pair' })
    try {
      const body = JSON.parse(await readBody(request)) as Record<string, unknown>
      const type = body.type === 'video' ? 'video' : 'image'
      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
      const model = typeof body.model === 'string' ? body.model.trim() : ''
      if (prompt === '' || model === '') return json(response, 400, { ok: false, error: 'prompt 与 model 必填' })
      try {
        const { mkdirSync } = await import('node:fs')
        mkdirSync(deps.outDir, { recursive: true })
      } catch {
        /* 目录删了就删了，下载时会报错 */
      }
      const sessionKey = typeof body.sessionKey === 'string' && body.sessionKey !== '' ? body.sessionKey : 'xyq-panel'
      const picked = channelFrom(typeof body.channel === 'string' ? body.channel : null, deps)
      if (picked.error !== undefined) return json(response, 400, { ok: false, error: picked.error })
      /*
       * 即梦通道没有「提交→再轮询」两段：它的一次性命令自带 `--wait`，所以这里**同步**跑完再回文件。
       * 返回形状多带 `mode:'sync'` 与 `files`，面板/手机按这个分支处理（云雀那条仍然是 threadId）。
       */
      if (picked.channel !== 'xyq') {
        const images = Array.isArray(body.images) ? body.images.filter((value): value is string => typeof value === 'string' && value !== '') : []
        const result =
          type === 'video'
            ? await deps.service.generateVideo({
                prompt,
                model,
                channel: picked.channel,
                images,
                outDir: deps.outDir,
                ...(typeof body.duration === 'number' ? { duration: body.duration } : {}),
                ...(typeof body.ratio === 'string' ? { ratio: body.ratio } : {}),
                autoInstall: body.autoInstall === true,
              })
            : await deps.service.generateImage({
                prompt,
                model,
                channel: picked.channel,
                images,
                outDir: deps.outDir,
                ...(typeof body.ratio === 'string' ? { ratio: body.ratio } : {}),
                ...(typeof body.count === 'number' ? { count: body.count } : {}),
                autoInstall: body.autoInstall === true,
              })
        json(response, result.ok ? 200 : 502, { ...result, channel: picked.channel, mode: 'sync' })
        return
      }
      const result =
        type === 'video'
          ? await deps.service.startVideo({
              prompt,
              model,
              sessionKey,
              ...(typeof body.duration === 'number' ? { duration: body.duration } : {}),
              ...(typeof body.ratio === 'string' ? { ratio: body.ratio } : {}),
              ...(typeof body.resolution === 'string' ? { resolution: body.resolution } : {}),
            })
          : await deps.service.startImage({
              prompt,
              model,
              sessionKey,
              ...(typeof body.ratio === 'string' ? { ratio: body.ratio } : {}),
              ...(typeof body.resolution === 'string' ? { resolution: body.resolution } : {}),
              ...(typeof body.count === 'number' ? { count: body.count } : {}),
            })
      json(response, result.ok ? 200 : 502, result)
    } catch (error) {
      json(response, 400, { ok: false, error: String((error as Error)?.message ?? error).slice(0, 200) })
    }
  }
}

/** `GET /xyq/result?threadId=&runId=`：查一次任务状态。 */
export function xyqResultHandler(deps: XyqRouteDeps) {
  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    applyCors(request, response)
    if (preflight(request, response)) return
    const denied = rejected(request)
    if (denied) return json(response, 403, { ok: false, error: denied })
    if (request.method !== 'GET' && request.method !== 'HEAD') return json(response, 405, { ok: false, error: '只支持 GET' })
    const url = new URL(request.url ?? '/', 'http://localhost')
    const threadId = (url.searchParams.get('threadId') ?? '').trim()
    const runId = (url.searchParams.get('runId') ?? '').trim()
    if (threadId === '' || runId === '') return json(response, 400, { ok: false, error: '缺少 threadId / runId' })
    try {
      json(response, 200, await deps.service.queryOnce(threadId, runId, deps.outDir))
    } catch (error) {
      json(response, 500, { ok: false, error: String((error as Error)?.message ?? error).slice(0, 200) })
    }
  }
}

/** `GET /xyq/file?path=`：把生成的文件读给面板预览（只允许 outDir 下的文件）。 */
export function xyqFileHandler(deps: XyqRouteDeps) {
  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    applyCors(request, response)
    if (preflight(request, response)) return
    const denied = rejected(request)
    if (denied) return json(response, 403, { ok: false, error: denied })
    if (request.method !== 'GET' && request.method !== 'HEAD') return json(response, 405, { ok: false, error: '只支持 GET' })
    const url = new URL(request.url ?? '/', 'http://localhost')
    const target = (url.searchParams.get('path') ?? '').trim()
    if (target === '') return json(response, 400, { ok: false, error: '缺少 path' })
    const path = await import('node:path')
    const fs = await import('node:fs')
    const resolved = path.resolve(target)
    const root = path.resolve(deps.outDir)
    if (!resolved.startsWith(root + path.sep)) return json(response, 403, { ok: false, error: 'path-escape' })
    try {
      const data = fs.readFileSync(resolved)
      const ext = path.extname(resolved).toLowerCase()
      const mime = ext === '.mp4' ? 'video/mp4' : ext === '.png' ? 'image/png' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'application/octet-stream'
      response.writeHead(200, { 'Content-Type': mime, 'Content-Length': data.byteLength })
      if (request.method === 'HEAD') response.end()
      else response.end(data)
    } catch {
      json(response, 404, { ok: false, error: '文件不存在' })
    }
  }
}

/**
 * `GET /xyq/canvas?what=status|canvases|current|nodes[&canvasId=&type=&status=&query=&limit=&offset=]`
 *
 * 设置页面板用，**只读**：写操作（建画布/建节点/跑/删）不在这里开，避免面板成为收费入口。
 */
export function xyqCanvasHandler(deps: XyqRouteDeps) {
  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    applyCors(request, response)
    if (preflight(request, response)) return
    const denied = rejected(request)
    if (denied !== undefined) {
      json(response, 403, { ok: false, error: denied })
      return
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      json(response, 405, { ok: false, error: '只支持 GET（画布只读）' })
      return
    }
    const canvas = deps.canvas
    if (canvas === undefined) {
      json(response, 200, { ok: false, unavailable: true, error: '没装即梦画布 CLI（dreamina-canvas），画布面板不可用' })
      return
    }
    const url = new URL(request.url ?? '/', 'http://localhost')
    const what = (url.searchParams.get('what') ?? 'status').trim()
    try {
      if (what === 'status') {
        const result = await canvas.status()
        json(response, 200, result)
        return
      }
      if (what === 'canvases') {
        json(response, 200, await canvas.canvases())
        return
      }
      if (what === 'current') {
        json(response, 200, await canvas.current())
        return
      }
      if (what === 'nodes') {
        const limitParam = Number.parseInt(url.searchParams.get('limit') ?? '', 10)
        const offsetParam = Number.parseInt(url.searchParams.get('offset') ?? '', 10)
        const result = await canvas.nodes({
          ...(url.searchParams.get('canvasId') === null ? {} : { canvasId: String(url.searchParams.get('canvasId')) }),
          ...(url.searchParams.get('type') === null ? {} : { type: String(url.searchParams.get('type')) }),
          ...(url.searchParams.get('status') === null ? {} : { status: String(url.searchParams.get('status')) }),
          ...(url.searchParams.get('query') === null ? {} : { query: String(url.searchParams.get('query')) }),
          ...(Number.isFinite(limitParam) ? { limit: limitParam } : {}),
          ...(Number.isFinite(offsetParam) ? { offset: offsetParam } : {}),
        })
        json(response, 200, result)
        return
      }
      json(response, 400, { ok: false, error: `what 只能是 status / canvases / current / nodes，收到的是「${what}」` })
    } catch (error) {
      deps.log('画布只读路由失败', { what, message: String((error as Error)?.message ?? error).slice(0, 160) })
      json(response, 500, { ok: false, error: String((error as Error)?.message ?? error).slice(0, 200) })
    }
  }
}
/* ── Tripo 3D（0.16.0，2026-12-15）────────────────────────────────── */

/**
 * GET /xyq/tripo?what=status|balance
 *
 * status：装没装 CLI、登没登（preflight 探一次登录态）、多少积分——设置页卡片与悬浮面板共用。
 * balance：只查余额（便宜，不探登录态）。
 * 没挂 tripo 通道时如实回 unavailable，不假装成功。
 */
export function xyqTripoQueryHandler(deps: XyqRouteDeps) {
  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    applyCors(request, response)
    if (preflight(request, response)) return
    const denied = rejected(request)
    if (denied) {
      json(response, 403, { ok: false, error: denied })
      return
    }
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    const what = (url.searchParams.get('what') ?? 'status').trim()
    const tripo = deps.tripo
    if (tripo === undefined) {
      json(response, 200, { ok: false, available: false, message: 'Tripo 3D 通道没接上（插件启动时没挂到 tripo 服务）' })
      return
    }
    try {
      if (what === 'balance') {
        const result = await tripo.balance()
        json(response, 200, { ok: result.ok, totalRemain: result.totalRemain ?? null, message: result.message ?? '' })
        return
      }
      if (what === 'status') {
        const probe = await tripo.probe()
        const pre = tripo.preflight === undefined ? undefined : await tripo.preflight({ autoInstall: false, autoLogin: false })
        const loggedIn = pre === undefined ? null : pre.ok === true
        let remaining: string | null = null
        if (loggedIn === true) {
          const bal = await tripo.balance().catch(() => ({ ok: false }) as { ok: boolean; totalRemain?: string })
          remaining = bal.ok === true ? (bal.totalRemain ?? null) : null
        }
        json(response, 200, {
          ok: true,
          available: probe.available === true,
          version: '',
          exe: probe.available === true ? String((probe as { cliPath?: string }).cliPath ?? '') : '',
          loggedIn,
          balance: remaining,
          message: probe.available === true ? (pre !== undefined && pre.ok !== true ? pre.message : '') : probe.reason,
        })
        return
      }
      json(response, 400, { ok: false, error: `what 只能是 status / balance，收到的是「${what}」` })
    } catch (error) {
      deps.log('Tripo 查询路由失败', { what, message: String((error as Error)?.message ?? error).slice(0, 160) })
      json(response, 500, { ok: false, error: String((error as Error)?.message ?? error).slice(0, 200) })
    }
  }
}

/**
 * POST /xyq/tripo  {action:'install'|'login'}
 *
 * install：跑 npm i -g tripo-cli（会改全局环境，只在用户点按钮时走）。
 * login：发起设备码登录并把授权网址 + 验证码回给页面，**不阻塞等待**（用户去浏览器点）。
 * 回应里 url/code 是给人看的两条：打开网址、把验证码填进去。
 */
export function xyqTripoActionHandler(deps: XyqRouteDeps & { runCommand?: (args: string[], timeoutMs: number) => Promise<{ code: number | null; stdout: string; stderr: string }> }) {
  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    applyCors(request, response)
    if (preflight(request, response)) return
    const denied = rejected(request)
    if (denied) {
      json(response, 403, { ok: false, error: denied })
      return
    }
    if ((request.headers['x-drc-pair'] ?? '') !== '1') {
      json(response, 403, { ok: false, error: '写操作要带 x-drc-pair: 1（本机回环）' })
      return
    }
    try {
      const body = JSON.parse((await readBody(request)) || '{}') as { action?: unknown }
      const action = String(body.action ?? '').trim()
      const run = deps.runCommand
      if (run === undefined) {
        json(response, 500, { ok: false, message: '命令执行器没接上，装/登录都跑不了' })
        return
      }
      if (action === 'install') {
        const result = await run(['npm', 'i', '-g', 'tripo-cli'], 300_000)
        json(response, 200, {
          ok: result.code === 0,
          message: result.code === 0 ? '已安装 tripo-cli' : `安装失败（exit ${result.code}）：${(result.stderr || '').slice(-300)}`,
        })
        return
      }
      if (action === 'login') {
        // --no-wait：CLI 立刻打印网址+验证码就退出，用户去浏览器点；点完再调 status 看 loggedIn
        const result = await run(['tripo', 'login', '--region', 'cn', '--no-wait'], 60_000)
        const text = `${result.stdout}\n${result.stderr}`
        const urlMatch = text.match(/https:\/\/\S+cli-auth\S*/)
        const codeMatch = text.match(/code[=:\s]+([A-Z0-9-]{6,12})/i) ?? text.match(/\b([A-Z0-9]{4}-[A-Z0-9]{4})\b/)
        json(response, 200, {
          ok: result.code === 0,
          message: result.code === 0 ? '已发起登录：打开下面的网址、填入验证码并授权' : `发起登录失败（exit ${result.code}）：${text.slice(-300)}`,
          url: urlMatch === null ? '' : urlMatch[0],
          code: codeMatch === null ? '' : codeMatch[1],
        })
        return
      }
      json(response, 400, { ok: false, error: `action 只能是 install / login，收到的是「${action}」` })
    } catch (error) {
      deps.log('Tripo 动作路由失败', { message: String((error as Error)?.message ?? error).slice(0, 160) })
      json(response, 500, { ok: false, error: String((error as Error)?.message ?? error).slice(0, 200) })
    }
  }
}

/**
 * POST /xyq/tripo/generate  {prompt, model?, format?, images?, then?}
 *
 * 3D 生成本身是**长任务**（3~6 分钟），这里同步等到完成再回（前端按钮期间禁用）。
 * 不在这里做轮询：CLI 的 make 自带提交→等待→下载，文档明确要求不要自己再实现轮询。
 */
export function xyqTripoGenerateHandler(deps: XyqRouteDeps) {
  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    applyCors(request, response)
    if (preflight(request, response)) return
    const denied = rejected(request)
    if (denied) {
      json(response, 403, { ok: false, error: denied })
      return
    }
    if ((request.headers['x-drc-pair'] ?? '') !== '1') {
      json(response, 403, { ok: false, error: '写操作要带 x-drc-pair: 1（本机回环）' })
      return
    }
    const tripo = deps.tripo
    if (tripo === undefined) {
      json(response, 200, { ok: false, message: 'Tripo 3D 通道没接上' })
      return
    }
    try {
      const body = JSON.parse((await readBody(request)) || '{}') as {
        prompt?: unknown; model?: unknown; format?: unknown; images?: unknown; then?: unknown
      }
      const prompt = String(body.prompt ?? '').trim()
      // 0.16.0：图生 3D 允许空提示词（CLI 的 image-to-model / multiview-to-model 都不吃 prompt）。
      // 1 张=image-to-model，2~4 张=multiview-to-model（视角靠文件名认，见 service.generateModel）。
      const images = (Array.isArray(body.images) ? body.images : [])
        .map((one) => String(one).trim())
        .filter((one) => one !== '')
      if (prompt === '' && images.length === 0) {
        json(response, 400, { ok: false, message: '要么给提示词（文生 3D），要么给至少一张参考图（图生 3D）' })
        return
      }
      if (images.length > 4) {
        json(response, 400, { ok: false, message: `多视图最多 4 张（front/left/back/right），收到 ${images.length} 张` })
        return
      }
      const ready = await tripo.preflight?.({ autoInstall: false, autoLogin: false })
      if (ready !== undefined && ready.ok !== true) {
        json(response, 200, { ok: false, message: ready.message })
        return
      }
      const format = String(body.format ?? '').trim()
      const then = String(body.then ?? '').trim()
      const result = await tripo.generateModel({
        prompt,
        ...(images.length === 0 ? {} : { images }),
        ...(String(body.model ?? '').trim() === '' ? {} : { model: String(body.model).trim() }),
        ...(format === '' || format.toUpperCase() === 'GLB' ? {} : { then: `convert:${format.toLowerCase()}` }),
        ...(then === '' ? {} : { then }),
      })
      json(response, 200, {
        ok: result.ok,
        message: result.message ?? '',
        files: result.files ?? [],
        taskId: result.taskId ?? '',
      })
    } catch (error) {
      deps.log('Tripo 生成路由失败', { message: String((error as Error)?.message ?? error).slice(0, 160) })
      json(response, 500, { ok: false, message: String((error as Error)?.message ?? error).slice(0, 300) })
    }
  }
}


/**
 * GET / POST 共用一个路径：GET=查询（status/balance），POST=动作（install/login）。
 * 分开放两条 webServer.register 会被后注册的覆盖，所以必须在一个 handler 里按 method 分流。
 */
export function xyqTripoRouter(
  deps: XyqRouteDeps,
  runCommand: (args: string[], timeoutMs: number) => Promise<{ code: number | null; stdout: string; stderr: string }>,
) {
  const query = xyqTripoQueryHandler(deps)
  const action = xyqTripoActionHandler({ ...deps, runCommand })
  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    if (request.method === 'POST') return action(request, response)
    return query(request, response)
  }
}


/* ── OpenBone 2D 骨骼动画（0.17.0，2026-12-15）────────────────────── */

/**
 * GET /xyq/openbone?what=status   → 装没装、在哪
 * POST /xyq/openbone              → {action:'export'|'render'|'summary', ...}
 *
 * OpenBone 是 MIT 免费软件，没有登录/授权这一步，所以 status 只报 availability。
 */
export function xyqOpenBoneRouter(deps: XyqRouteDeps) {
  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    applyCors(request, response)
    if (preflight(request, response)) return
    const denied = rejected(request)
    if (denied) {
      json(response, 403, { ok: false, error: denied })
      return
    }
    const openbone = deps.openbone
    if (openbone === undefined) {
      json(response, 200, { ok: false, available: false, message: 'OpenBone 通道没接上（插件启动时没挂到 openbone 服务）' })
      return
    }
    try {
      if (request.method !== 'POST') {
        const probe = await openbone.probe()
        json(response, 200, {
          ok: true,
          available: probe.available,
          exe: probe.cliPath ?? '',
          message: probe.available ? '' : `${probe.reason ?? '不可用'}；安装：${probe.hint ?? 'npm i -g @openbone/cli'}`,
        })
        return
      }
      if ((request.headers['x-drc-pair'] ?? '') !== '1') {
        json(response, 403, { ok: false, error: '写操作要带 x-drc-pair: 1（本机回环）' })
        return
      }
      const body = JSON.parse((await readBody(request)) || '{}') as Record<string, unknown>
      const action = String(body.action ?? '').trim()
      const input = String(body.input ?? '').trim()
      if (input === '') {
        json(response, 400, { ok: false, message: 'input 不能为空（.obone 文件路径）' })
        return
      }
      if (action === 'summary') {
        const out = await openbone.summary(input)
        json(response, 200, { ok: out.ok, message: out.message ?? '', text: out.text ?? '' })
        return
      }
      if (action === 'render') {
        const out = await openbone.render({
          input,
          ...(typeof body.animation === 'string' && body.animation !== '' ? { animation: body.animation } : {}),
          ...(typeof body.time === 'number' ? { time: body.time } : {}),
          ...(body.bones === true ? { bones: true } : {}),
        })
        json(response, 200, { ok: out.ok, message: out.message ?? '', files: out.files ?? [] })
        return
      }
      if (action === 'export') {
        const format = String(body.format ?? '').trim()
        if (format === '') {
          json(response, 400, { ok: false, message: 'export 要给 format（spritesheet / json / web / gif / mp4 …）' })
          return
        }
        const out = await openbone.export({
          input,
          format,
          ...(typeof body.animation === 'string' && body.animation !== '' ? { animation: body.animation } : {}),
          ...(typeof body.animations === 'string' && body.animations !== '' ? { animations: body.animations } : {}),
          ...(typeof body.engine === 'string' && body.engine !== '' ? { engine: body.engine } : {}),
          ...(typeof body.scale === 'number' ? { scale: body.scale } : {}),
          ...(typeof body.fps === 'number' ? { fps: body.fps } : {}),
          ...(typeof body.outName === 'string' && body.outName !== '' ? { outName: body.outName } : {}),
          ...(body.transparent === true ? { transparent: true } : {}),
        })
        json(response, 200, { ok: out.ok, message: out.message ?? '', files: out.files ?? [] })
        return
      }
      json(response, 400, { ok: false, error: `action 只能是 export / render / summary，收到的是「${action}」` })
    } catch (error) {
      deps.log('OpenBone 路由失败', { message: String((error as Error)?.message ?? error).slice(0, 160) })
      json(response, 500, { ok: false, message: String((error as Error)?.message ?? error).slice(0, 300) })
    }
  }
}

