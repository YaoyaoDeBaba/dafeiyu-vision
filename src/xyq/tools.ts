/**
 * xyq/tools — 给模型的三个工具：生图 / 生视频 / 查余额（外加查模型）。
 *
 * 纪律：
 * - 失败一律抛出带中文原因的错（模型会把这句话转述给用户），不静默；
 * - 成功时把**本地文件绝对路径**放进输出，模型能直接引用/展示；
 * - 额度/Key 的判定在 service 里，工具层只负责形状与文案。
 */
import type { XyqService } from './service.js'
import { channelParamError, normalizeChannelId, XYQ_CHANNEL_IDS } from './channel.js'
import { XYQ_GUIDE_FALLBACK } from './skill.js'
import type { CanvasService } from './canvas/service.js'

const CHANNEL_ENUM = [...XYQ_CHANNEL_IDS]

export interface XyqToolsDeps {
  /** 指南正文（读 skill 的 SKILL.md，单一真源）；不传就用内置短版。 */
  guideBody?: () => string
  /** 即梦画布服务（0.10.0 起给 xyq_estimate 报「画布节点」价用）。 */
  canvas?: CanvasService
}

/** 认不出的参数键要显形（契约：不许静默吞掉）。 */
function ignoredKeys(args: Record<string, unknown>, known: string[]): string[] {
  return Object.keys(args ?? {}).filter((key) => !known.includes(key))
}

/** 把「忽略未知参数」补到结果末尾（没有就原样返回）。 */
function withIgnored(text: string, ignored: string[]): string {
  return ignored.length === 0 ? text : `${text}\n（忽略未知参数：${ignored.join(', ')}）`
}

/**
 * 工具入参里的 channel → ChannelId。
 * - **没传 / 空串** ⇒ 用 `fallback`（= 设置页里那颗「默认通道」，默认 `xyq`，老行为不变）；
 * - 传了不认识的 ⇒ 当场抛中文（不静默回落到默认）。
 */
function channelOf(args: Record<string, unknown>, fallback: 'xyq' | 'jimeng' = 'xyq'): 'xyq' | 'jimeng' {
  const raw = args.channel
  if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) return fallback
  const channel = normalizeChannelId(raw)
  if (channel === undefined) throw new Error(channelParamError(raw))
  return channel
}

/**
 * 自愈开关：**自动安装默认关（opt-in）**、**自动发起授权默认开**。
 *
 * 为什么装默认关（2026-11-25 定）：自动安装 = 在用户机器上下载并执行远端 PowerShell 脚本，
 * 一句「画只鲸鱼」不该顺带装软件；缺 CLI 时报错里会明确写「再调一次并传 autoInstall:true」。
 * 自动授权只是发一个 device-code 链接给用户点，没有执行副作用，所以默认开（传 false 可关）。
 */
function selfHealOf(args: Record<string, unknown>): { autoInstall: boolean; autoLogin: boolean } {
  const off = (value: unknown): boolean => value === false || value === 'false'
  const on = (value: unknown): boolean => value === true || value === 'true'
  return { autoInstall: on(args.autoInstall), autoLogin: !off(args.autoLogin) }
}

const SELF_HEAL_PARAMS = {
  autoInstall: { type: 'boolean', description: '缺 CLI 时自动安装（默认 false）' },
  autoLogin: { type: 'boolean', description: '未登录时自动发起授权（默认 true）' },
}

function sessionKeyOf(exec: unknown): string {
  const record = exec && typeof exec === 'object' ? (exec as Record<string, unknown>) : undefined
  const agent = record?.agent && typeof record.agent === 'object' ? (record.agent as Record<string, unknown>) : undefined
  const session = agent?.session && typeof agent.session === 'object' ? (agent.session as Record<string, unknown>) : undefined
  const id = session?.id ?? record?.sessionId ?? record?.session
  return typeof id === 'string' && id !== '' ? id : 'default'
}

function resultText(result: { ok: boolean; files?: string[]; webLink?: string; message?: string; threadId?: string; runId?: string }): string {
  if (!result.ok) return `生成失败：${result.message ?? '未知原因'}`
  const files = result.files ?? []
  const lines = [`生成完成，${files.length} 个文件：`, ...files.map((file) => `- ${file}`)]
  if (result.webLink !== undefined) lines.push(`在线查看：${result.webLink}`)
  // 0.12.0：这两个 id 原样回给调用方，能直接喂 /xyq/result?threadId=&runId= 逐笔对账
  if (result.threadId !== undefined && result.threadId !== '') {
    const runPart = result.runId !== undefined && result.runId !== '' ? ` / runId=${result.runId}` : ''
    lines.push(`任务：threadId=${result.threadId}${runPart}（可喂 /xyq/result?threadId=&runId= 查状态与对账）`)
  }
  return lines.join('\n')
}

export function xyqTools(service: XyqService, deps: XyqToolsDeps = {}): Array<Record<string, unknown>> {
  return [
    {
      name: 'generate_image',
      description: '生成/编辑图片（按张计积分）。详见 skill dafeiyu-xyq。',
      parameters: {
        type: 'object',
        properties: {
          prompt: { type: 'string' },
          model: { type: 'string', description: '模型 key：先 xyq_models({type:"image",channel}) 查，再原样传 key（即梦图片如 gpt_image_2_6_sunburst；显示名如“图片模型 2.6 Pro”不能当 key）。不给用默认模型。' },
          images: { type: 'array', items: { type: 'string' } },
          ratio: { type: 'string' },
          count: { type: 'number' },
          outDir: { type: 'string' },
          channel: { type: 'string', enum: CHANNEL_ENUM },
          ...SELF_HEAL_PARAMS,
        },
        required: ['prompt'],
      },
      output: { schema: { type: 'string' }, render: (_args: unknown, value: unknown) => [{ type: 'text', text: String(value) }] },
      timeoutMs: 15 * 60_000,
      async execute(args: Record<string, unknown>, exec: unknown): Promise<string> {
        const prompt = typeof args.prompt === 'string' ? args.prompt.trim() : ''
        if (prompt === '') throw new Error('需要 prompt（用户原始描述）')
        const channel = channelOf(args, service.config().defaultChannel)
        const ignored = ignoredKeys(args, ['prompt', 'model', 'images', 'ratio', 'count', 'outDir', 'channel', 'autoInstall', 'autoLogin'])
        const heal = selfHealOf(args)
        const images = Array.isArray(args.images) ? args.images.filter((value): value is string => typeof value === 'string' && value !== '') : []
        const result = await service.generateImage({
          prompt,
          channel,
          autoInstall: heal.autoInstall,
          autoLogin: heal.autoLogin,
          ...(typeof args.model === 'string' && args.model !== '' ? { model: args.model } : {}),
          images,
          ...(typeof args.ratio === 'string' && args.ratio !== '' ? { ratio: args.ratio } : {}),
          ...(typeof args.count === 'number' ? { count: args.count } : {}),
          ...(typeof args.outDir === 'string' && args.outDir !== '' ? { outDir: args.outDir } : {}),
          sessionKey: sessionKeyOf(exec),
        })
        if (!result.ok) throw new Error(result.message ?? '生成失败')
        return withIgnored(resultText(result), ignored)
      },
    },
    {
      name: 'generate_video',
      description: '生成视频（按秒计积分，先 xyq_estimate）。详见 skill dafeiyu-xyq。',
      parameters: {
        type: 'object',
        properties: {
          prompt: { type: 'string' },
          model: { type: 'string', description: '模型 key：先 xyq_models({type:"video",channel}) 查，再原样传 key（两条通道不通用）。不给用默认模型。' },
          duration: { type: 'number' },
          ratio: { type: 'string' },
          images: { type: 'array', items: { type: 'string' } },
          outDir: { type: 'string' },
          channel: { type: 'string', enum: CHANNEL_ENUM },
          ...SELF_HEAL_PARAMS,
        },
        required: ['prompt'],
      },
      output: { schema: { type: 'string' }, render: (_args: unknown, value: unknown) => [{ type: 'text', text: String(value) }] },
      timeoutMs: 25 * 60_000,
      async execute(args: Record<string, unknown>, exec: unknown): Promise<string> {
        const prompt = typeof args.prompt === 'string' ? args.prompt.trim() : ''
        if (prompt === '') throw new Error('需要 prompt（用户原始描述）')
        const ignored = ignoredKeys(args, ['prompt', 'model', 'duration', 'ratio', 'images', 'outDir', 'channel', 'autoInstall', 'autoLogin'])
        const heal = selfHealOf(args)
        const images = Array.isArray(args.images) ? args.images.filter((value): value is string => typeof value === 'string' && value !== '') : []
        const result = await service.generateVideo({
          prompt,
          channel: channelOf(args, service.config().defaultChannel),
          autoInstall: heal.autoInstall,
          autoLogin: heal.autoLogin,
          ...(typeof args.model === 'string' && args.model !== '' ? { model: args.model } : {}),
          ...(typeof args.duration === 'number' ? { duration: args.duration } : {}),
          ...(typeof args.ratio === 'string' && args.ratio !== '' ? { ratio: args.ratio } : {}),
          images,
          ...(typeof args.outDir === 'string' && args.outDir !== '' ? { outDir: args.outDir } : {}),
          sessionKey: sessionKeyOf(exec),
        })
        if (!result.ok) throw new Error(result.message ?? '生成失败')
        return withIgnored(resultText(result), ignored)
      },
    },
    {
      name: 'xyq_balance',
      description: '查额度：两条通道各报一段（不可用只影响自己）。',
      parameters: { type: 'object', properties: { ...SELF_HEAL_PARAMS } },
      output: { schema: { type: 'string' }, render: (_args: unknown, value: unknown) => [{ type: 'text', text: String(value) }] },
      timeoutMs: 180_000,
      async execute(args: Record<string, unknown>): Promise<string> {
        const rows = await service.balanceAll(selfHealOf(args))
        const lines = rows.map((row) =>
          row.ok ? `- ${row.label}：剩余 ${row.totalRemain ?? '未知'}` : `- ${row.label}：${row.message ?? '查询失败'}`,
        )
        return ['生成额度（按通道）：', ...lines].join('\n')
      },
    },
    {
      name: 'xyq_models',
      description: '查可用模型（先定通道，两边模型名不通用）。返回的 key 才是 generate 的 model；name 只是显示名。',
      parameters: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['video', 'image'], description: '类型' },
          channel: { type: 'string', enum: CHANNEL_ENUM },
          ...SELF_HEAL_PARAMS,
        },
        required: ['type'],
      },
      output: { schema: { type: 'string' }, render: (_args: unknown, value: unknown) => [{ type: 'text', text: String(value) }] },
      timeoutMs: 90_000,
      async execute(args: Record<string, unknown>): Promise<string> {
        const kind = args.type === 'image' ? 'image' : 'video'
        const ignored = ignoredKeys(args, ['type', 'channel', 'autoInstall', 'autoLogin'])
        const result = await service.models(kind, channelOf(args, service.config().defaultChannel), selfHealOf(args))
        if (!result.ok) throw new Error(result.message ?? '查询模型失败')
        const list = result.models ?? []
        const body = list.length === 0 ? '（没有查到模型）' : list.map((model) => `- ${model.name}（${model.key}）`).join('\n')
        return withIgnored(body, ignored)
      },
    },
{
      /**
       * 事前报价（0.10.0）：跑之前先问"要花多少积分"。
       * 短剧通道包 `jimeng-novel credit estimate`；画布通道传 `nodeIds` 复用 `node quote`。
       */
      name: 'xyq_estimate',
      description: '事前报价（积分）；云雀无报价接口会拒绝。详见 skill dafeiyu-xyq。',
      parameters: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['image', 'video'], description: '图或视频' },
          model: { type: 'string' },
          duration: { type: 'number' },
          channel: { type: 'string', enum: CHANNEL_ENUM },
          canvasId: { type: 'string' },
          nodeIds: { type: 'array', items: { type: 'string' } },
        },
        required: ['type', 'model'],
      },
      output: { schema: { type: 'string' }, render: (_args: unknown, value: unknown) => [{ type: 'text', text: String(value) }] },
      timeoutMs: 90_000,
      async execute(args: Record<string, unknown>): Promise<string> {
        const type = args.type === 'video' ? 'video' : args.type === 'image' ? 'image' : ''
        if (type === '') throw new Error('type 只能是 image / video')
        const model = typeof args.model === 'string' ? args.model.trim() : ''
        const channel = channelOf(args, service.config().defaultChannel)
        const ignored = ignoredKeys(args, ['type', 'model', 'duration', 'channel', 'canvasId', 'nodeIds'])
        const tailOf = (text: string): string => (ignored.length === 0 ? text : `${text}\n（忽略未知参数：${ignored.join(', ')}）`)

        if (channel === 'xyq') {
          throw new Error('小云雀通道没有事前报价接口（它只回余额与预算上限）。要事前报价请用 channel="jimeng"，或先 xyq_balance 看余额。')
        }

        const nodeIds = Array.isArray(args.nodeIds) ? args.nodeIds.filter((v): v is string => typeof v === 'string' && v !== '') : []
        if (nodeIds.length > 0) {
          if (deps.canvas === undefined) throw new Error('画布报价需要画布服务，但本机没接上（没装 dreamina-canvas？）')
          const canvasId = typeof args.canvasId === 'string' ? args.canvasId : ''
          const quote = await deps.canvas.quote({ canvasId, nodeIds })
          if (quote.ok !== true || quote.data === undefined) throw new Error(quote.message ?? '画布报价失败')
          return tailOf(`预计消耗：${quote.data.credits} 积分（画布节点 ${nodeIds.length} 个｜通道 jimeng/画布）`)
        }

        const result = await service.estimate({
          channel,
          type,
          model,
          ...(typeof args.duration === 'number' ? { duration: args.duration } : {}),
        })
        if (result.ok !== true || result.credits === undefined) throw new Error(result.message ?? '报价失败')
        const billed =
          result.billedAmount === undefined || result.billedUnit === undefined
            ? ''
            : `（按 ${result.billedAmount} ${result.billedUnit} 计）`
        return tailOf(`预计消耗：${result.credits} 积分${billed}｜通道 jimeng（即梦）｜模型 ${result.modelId ?? model}`)
      },
    },
    {
      /**
       * 指南兜底（契约要求每个域留一个 `<域>_guide`）：与 skill `dafeiyu-xyq` 同一份正文。
       * 模型没加载到 skill 时，一次工具调用就能拿到「什么时候选哪条通道」的口径。
       */
      name: 'xyq_guide',
      description:
        '返回「生成通道」使用指南（与 skill `dafeiyu-xyq` 同一份正文）：两条通道（xyq 小云雀 / jimeng 即梦）怎么选、' +
        '计费与登录差异、不可用时怎么读错误、模型名为什么不通用。上下文里没有该 skill 时用它兜底。',
      parameters: { type: 'object', properties: {} },
      output: { schema: { type: 'string' }, render: (_args: unknown, value: unknown) => [{ type: 'text', text: String(value) }] },
      timeoutMs: 15_000,
      async execute(): Promise<string> {
        return deps.guideBody ? deps.guideBody() : XYQ_GUIDE_FALLBACK
      },
    },
  ]
}
