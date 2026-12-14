/**
 * xyq/tripo/tools —— 3D 工具组（`tripo_*`），与生图/生视频那组工具**并列**。
 *
 * 为什么单开一组而不是塞进 xyq_generate_image：产物是网格资产、耗时几分钟、计费按次，
 * 混进去只会让模型分不清「生图」和「生 3D」。
 *
 * 纪律（与 xyq 域一致）：失败抛**带中文原因**的错；成功把**本地绝对路径**放进输出。
 */
import type { Channel3DInput, GenerationChannel3D } from '../channel.js'

const OUT = {
  schema: { type: 'string' },
  render: (_args: unknown, value: unknown) => [{ type: 'text', text: String(value) }],
}

function resultText(title: string, result: { ok: boolean; message?: string; files?: string[]; taskId?: string; previewImage?: string }): string {
  if (!result.ok) return `${title}失败：${result.message ?? '未知原因'}`
  const out = [title + '完成']
  const files = result.files ?? []
  if (files.length > 0) {
    out.push(`${files.length} 个文件：`)
    for (const file of files) out.push('- ' + file)
  }
  if (result.previewImage !== undefined) out.push('预览图：' + result.previewImage)
  if (result.taskId !== undefined) out.push('任务：' + result.taskId + '（可喂 tripo_task 查状态，@last 也可）')
  return out.join('\n')
}

function paramList(raw: unknown): Array<{ key: string; value: string }> {
  if (!Array.isArray(raw)) return []
  const out: Array<{ key: string; value: string }> = []
  for (const row of raw) {
    if (typeof row === 'string') {
      const at = row.indexOf('=')
      if (at > 0) out.push({ key: row.slice(0, at).trim(), value: row.slice(at + 1).trim() })
      continue
    }
    if (row !== null && typeof row === 'object') {
      const record = row as Record<string, unknown>
      const key = typeof record.key === 'string' ? record.key.trim() : ''
      const value = record.value === undefined ? '' : String(record.value)
      if (key !== '') out.push({ key, value })
    }
  }
  return out
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

export interface TripoToolsDeps {
  channel?: GenerationChannel3D
}

function toInput(args: Record<string, unknown>, dryRun: boolean): Channel3DInput {
  const images = Array.isArray(args.images) ? args.images.map((one) => String(one).trim()).filter((one) => one !== '') : []
  return {
    prompt: str(args.prompt),
    ...(images.length === 0 ? {} : { images }),
    ...(str(args.model) === '' ? {} : { model: str(args.model) }),
    ...(str(args.then) === '' ? {} : { then: str(args.then) }),
    ...(str(args.preset) === '' ? {} : { preset: str(args.preset) }),
    ...(str(args.outDir) === '' ? {} : { outDir: str(args.outDir) }),
    params: paramList(args.params),
    dryRun: dryRun || args.dryRun === true,
  }
}

export function tripoTools(deps: TripoToolsDeps = {}): Array<Record<string, unknown>> {
  const channelOf = (): GenerationChannel3D => {
    if (deps.channel === undefined) throw new Error('Tripo 3D 通道没接上（插件启动时没挂到 tripo 服务）')
    return deps.channel
  }
  const ensureReady = async (channel: GenerationChannel3D): Promise<void> => {
    const state = await channel.preflight?.({ autoInstall: false, autoLogin: false })
    if (state !== undefined && state.ok !== true) throw new Error(state.message)
  }
  const generationParams = {
    prompt: { type: 'string', description: '想要的东西（中文即可）。图生 3D 时也可以只填 images。' },
    images: { type: 'array', items: { type: 'string' }, description: '参考图本地路径（给了就走图生 3D）。目前只用第一张。' },
    model: { type: 'string', description: '模型别名：P2（默认）/ H3.5 / H3.1 / P1；原样交给 CLI 的 --model。' },
    then: { type: 'string', description: '后处理链，例如 texture,rig,convert:fbx（对应 --then）。' },
    preset: { type: 'string', description: '场景预设：game-mobile / game-pc / film / print / ar-web / anim / toy。' },
    params: { type: 'array', items: { type: 'string' }, description: '额外 API 参数，写法 key=value（例如 pbr=true、quad=true）；可传多条。' },
    dryRun: { type: 'boolean', description: '只做计划不扣积分（--dry-run）。先用它看要跑什么。' },
    outDir: { type: 'string', description: '产物目录（绝对路径）；不给就落插件的 tripo-output 目录。' },
  }
  return [
    {
      name: 'tripo_plan',
      description:
        '先用 dry-run 看计划：给同样的 prompt/images/model，返回 CLI 打算用什么模型、跑哪些步骤，**不扣积分**。正式生成前建议先调它一次。',
      parameters: { type: 'object', properties: generationParams, required: ['prompt'] },
      output: OUT,
      timeoutMs: 120_000,
      async execute(args: unknown): Promise<string> {
        const input = (args ?? {}) as Record<string, unknown>
        const channel = channelOf()
        await ensureReady(channel)
        const result = await channel.generateModel(toInput(input, true))
        if (!result.ok) throw new Error(result.message ?? '计划失败')
        return '计划（未扣积分）：\n' + JSON.stringify(result.raw ?? {}, null, 2).slice(0, 4000)
      },
    },
    {
      name: 'tripo_text_to_3d',
      description:
        '一句话生成 3D 模型（文生 3D）：默认 P2 模型带贴图，产物默认 GLB 落盘，返回本地绝对路径。耗时通常 3~6 分钟、按次扣积分。',
      parameters: { type: 'object', properties: generationParams, required: ['prompt'] },
      output: OUT,
      timeoutMs: 1_500_000,
      async execute(args: unknown): Promise<string> {
        const input = (args ?? {}) as Record<string, unknown>
        if (str(input.prompt) === '') throw new Error('prompt 不能为空')
        const channel = channelOf()
        await ensureReady(channel)
        return resultText('生成 3D 模型', await channel.generateModel(toInput(input, false)))
      },
    },
    {
      name: 'tripo_image_to_3d',
      description: '拿一张图片生成 3D 模型（图生 3D）：images 传本地图片绝对路径（只用第一张）。产物 GLB 落盘并回绝对路径。',
      parameters: { type: 'object', properties: generationParams, required: ['images'] },
      output: OUT,
      timeoutMs: 1_500_000,
      async execute(args: unknown): Promise<string> {
        const input = (args ?? {}) as Record<string, unknown>
        const images = Array.isArray(input.images) ? input.images.map((one) => String(one)) : []
        if (images.length === 0) throw new Error('images 至少给一张本地图片路径')
        const channel = channelOf()
        await ensureReady(channel)
        return resultText('图生 3D', await channel.generateModel(toInput(input, false)))
      },
    },
    {
      name: 'tripo_process',
      description:
        '对已有模型再加工一步：step=texture（AI 贴图）/ rig（绑骨）/ animate（动画）/ decimate（减面）/ convert（转格式）/ segment（部件拆分）/ uv（展 UV）。input 传本地 GLB 路径或任务 id（可用 @last / @name）。',
      parameters: {
        type: 'object',
        properties: {
          step: { type: 'string', enum: ['texture', 'rig', 'animate', 'decimate', 'convert', 'segment', 'uv'] },
          input: { type: 'string', description: '本地模型路径或任务 id（@last / @name 都行）。' },
          params: { type: 'array', items: { type: 'string' }, description: '额外参数 key=value，例如 format=fbx、face_limit=5000。' },
          outDir: { type: 'string', description: '产物目录（绝对路径）。' },
        },
        required: ['step', 'input'],
      },
      output: OUT,
      timeoutMs: 1_500_000,
      async execute(args: unknown): Promise<string> {
        const input = (args ?? {}) as Record<string, unknown>
        const channel = channelOf()
        await ensureReady(channel)
        return resultText('3D 后处理（' + str(input.step) + '）', await channel.process({
          step: str(input.step),
          input: str(input.input),
          params: paramList(input.params),
          ...(str(input.outDir) === '' ? {} : { outDir: str(input.outDir) }),
        }))
      },
    },
    {
      name: 'tripo_task',
      description: '查一个 3D 任务的状态：传任务 id 或 @last / @name；download:true 时把产物下载回来并回本地绝对路径。',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: '任务 id，或 @last / @name。' },
          download: { type: 'boolean', description: '为 true 时下载产物到本地。' },
          outDir: { type: 'string', description: '下载目录（绝对路径）。' },
        },
        required: ['id'],
      },
      output: OUT,
      timeoutMs: 600_000,
      async execute(args: unknown): Promise<string> {
        const input = (args ?? {}) as Record<string, unknown>
        const channel = channelOf()
        const result = await channel.task(str(input.id), {
          download: input.download === true,
          ...(str(input.outDir) === '' ? {} : { outDir: str(input.outDir) }),
        })
        if (!result.ok) throw new Error(result.message ?? '查询失败')
        return '任务状态：\n' + JSON.stringify(result.raw ?? {}, null, 2).slice(0, 4000)
      },
    },
    {
      name: 'tripo_balance',
      description: '查 Tripo 账号剩余积分（不扣积分）。生成前想知道够不够就用它。',
      parameters: { type: 'object', properties: {} },
      output: OUT,
      timeoutMs: 60_000,
      async execute(): Promise<string> {
        const result = await channelOf().balance()
        if (!result.ok) throw new Error(result.message ?? '查询余额失败')
        return result.totalRemain === undefined ? 'Tripo 余额查询成功（返回里没带数值）' : 'Tripo 剩余积分：' + result.totalRemain
      },
    },
  ]
}