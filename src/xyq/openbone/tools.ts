/**
 * xyq/openbone/tools —— 2D 骨骼动画工具组（`openbone_*`），与 tripo_* 并列。
 *
 * 为什么单开一组：产物是 .obone / 精灵图 / 图集（2D），Tripo 出的是 GLB/FBX（3D）。
 * 混在一组里模型分不清。
 *
 * 纪律：失败抛带中文原因的错；成功把本地绝对路径放进输出。
 */
import type { OpenBoneService } from './service.js'

const OUT = {
  schema: { type: 'string' },
  render: (_args: unknown, value: unknown) => [{ type: 'text', text: String(value) }],
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function num(value: unknown): number | undefined {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

function resultText(title: string, result: { ok: boolean; message?: string; files?: string[]; text?: string }): string {
  if (!result.ok) return `${title}失败：${result.message ?? '未知原因'}`
  const out = [title + '完成']
  if (result.text !== undefined && result.text !== '') out.push(result.text)
  const files = result.files ?? []
  if (files.length > 0) {
    out.push(`${files.length} 个文件：`)
    for (const file of files) out.push('- ' + file)
  }
  return out.join('\n')
}

export interface OpenBoneToolsDeps {
  channel?: OpenBoneService
}

export function openboneTools(deps: OpenBoneToolsDeps = {}): Array<Record<string, unknown>> {
  const channelOf = (): OpenBoneService => {
    if (deps.channel === undefined) throw new Error('OpenBone 通道没接上（插件启动时没挂到 openbone 服务）')
    return deps.channel
  }
  const ensureReady = async (channel: OpenBoneService): Promise<void> => {
    const state = await channel.probe()
    if (state.available !== true) throw new Error(`${state.reason ?? 'OpenBone 不可用'}。安装：${state.hint ?? 'npm i -g @openbone/cli'}`)
  }
  const target = {
    input: { type: 'string', description: '.obone 文件路径（或目录/glob）。绝对路径最稳。' },
  }
  return [
    {
      name: 'openbone_validate',
      description: '校验 .obone 文件：检查坏引用、格式问题。失败会把具体问题列出来，适合当作改完后的自检。',
      parameters: { type: 'object', properties: target, required: ['input'] },
      output: OUT,
      timeoutMs: 120_000,
      async execute(args: unknown): Promise<string> {
        const input = (args ?? {}) as Record<string, unknown>
        if (str(input.input) === '') throw new Error('input 不能为空')
        const channel = channelOf()
        await ensureReady(channel)
        return resultText('校验', await channel.validate(str(input.input)))
      },
    },
    {
      name: 'openbone_summary',
      description: '打印 .obone 的结构摘要：骨骼树、槽位、图片、动画列表、状态机（含输入/状态/转移）。动那个文件之前先跑它认路。',
      parameters: { type: 'object', properties: target, required: ['input'] },
      output: OUT,
      timeoutMs: 120_000,
      async execute(args: unknown): Promise<string> {
        const input = (args ?? {}) as Record<string, unknown>
        if (str(input.input) === '') throw new Error('input 不能为空')
        const channel = channelOf()
        await ensureReady(channel)
        return resultText('摘要', await channel.summary(str(input.input)))
      },
    },
    {
      name: 'openbone_render',
      description: '把某一条动画的某一时刻渲染成 PNG，返回图片绝对路径。检查姿势最直接的手段；加 bones=true 会把骨架画在上面。',
      parameters: {
        type: 'object',
        properties: {
          ...target,
          animation: { type: 'string', description: '动画名；不给就渲染默认姿势。' },
          time: { type: 'number', description: '取哪一刻（秒），默认 0。' },
          scale: { type: 'number', description: '缩放，默认 1。' },
          bones: { type: 'boolean', description: '画出骨架（调姿势时很有用）。' },
          boundingBoxes: { type: 'boolean', description: '画出点击/命中判定框。' },
          outName: { type: 'string', description: '输出文件名，默认 frame.png。' },
        },
        required: ['input'],
      },
      output: OUT,
      timeoutMs: 300_000,
      async execute(args: unknown): Promise<string> {
        const input = (args ?? {}) as Record<string, unknown>
        if (str(input.input) === '') throw new Error('input 不能为空')
        const channel = channelOf()
        await ensureReady(channel)
        return resultText(
          '渲染',
          await channel.render({
            input: str(input.input),
            ...(str(input.animation) === '' ? {} : { animation: str(input.animation) }),
            ...(num(input.time) === undefined ? {} : { time: num(input.time) }),
            ...(num(input.scale) === undefined ? {} : { scale: num(input.scale) }),
            ...(input.bones === true ? { bones: true } : {}),
            ...(input.boundingBoxes === true ? { boundingBoxes: true } : {}),
            ...(str(input.outName) === '' ? {} : { outName: str(input.outName) }),
          }),
        )
      },
    },
    {
      name: 'openbone_export',
      description:
        '导出 .obone 到其它格式。常用 format：spritesheet（游戏引擎序列帧图集，配 engine=unity|godot|flutter|generic）、json（骨架数据）、web（网页单文件）、gif/mp4（预览）、png（逐帧 ZIP，配 --sequence）。产物落盘并回绝对路径。',
      parameters: {
        type: 'object',
        properties: {
          ...target,
          format: {
            type: 'string',
            description: 'obone | json | obonb | atlas | png | jpeg | apng | gif | psd | avi | mov | mp4 | webm | spritesheet | web',
          },
          animation: { type: 'string', description: '只导这一条动画。' },
          animations: { type: 'string', description: '多条动画，逗号分隔（spritesheet/json/obonb 有效）。' },
          engine: { type: 'string', description: 'spritesheet 用：unity | godot | flutter | generic。' },
          scale: { type: 'number', description: '缩放。' },
          fps: { type: 'number', description: '帧率。' },
          duration: { type: 'number', description: '时长（秒）。' },
          transparent: { type: 'boolean', description: '透明底。' },
          outName: { type: 'string', description: '输出子目录名，默认按时间戳。' },
        },
        required: ['input', 'format'],
      },
      output: OUT,
      timeoutMs: 600_000,
      async execute(args: unknown): Promise<string> {
        const input = (args ?? {}) as Record<string, unknown>
        if (str(input.input) === '') throw new Error('input 不能为空')
        if (str(input.format) === '') throw new Error('format 不能为空（如 spritesheet / json / web / gif）')
        const channel = channelOf()
        await ensureReady(channel)
        return resultText(
          '导出',
          await channel.export({
            input: str(input.input),
            format: str(input.format),
            ...(str(input.animation) === '' ? {} : { animation: str(input.animation) }),
            ...(str(input.animations) === '' ? {} : { animations: str(input.animations) }),
            ...(str(input.engine) === '' ? {} : { engine: str(input.engine) }),
            ...(num(input.scale) === undefined ? {} : { scale: num(input.scale) }),
            ...(num(input.fps) === undefined ? {} : { fps: num(input.fps) }),
            ...(num(input.duration) === undefined ? {} : { duration: num(input.duration) }),
            ...(input.transparent === true ? { transparent: true } : {}),
            ...(str(input.outName) === '' ? {} : { outName: str(input.outName) }),
          }),
        )
      },
    },
    {
      name: 'openbone_import',
      description:
        '导入 Spine 骨架 JSON（3.8–4.2 layout）或 DragonBones 5.x，产出 .obone。这是「把已有 Spine 工程搬过来」的入口；图片会被内嵌。',
      parameters: {
        type: 'object',
        properties: {
          ...target,
          atlas: { type: 'string', description: 'Spine 的 .atlas 文件路径。' },
          images: { type: 'string', description: '图片目录（没有 atlas 时用）。' },
          outName: { type: 'string', description: '输出文件名，默认沿用源文件名。' },
        },
        required: ['input'],
      },
      output: OUT,
      timeoutMs: 600_000,
      async execute(args: unknown): Promise<string> {
        const input = (args ?? {}) as Record<string, unknown>
        if (str(input.input) === '') throw new Error('input 不能为空')
        const channel = channelOf()
        await ensureReady(channel)
        return resultText(
          '导入',
          await channel.importFile({
            input: str(input.input),
            ...(str(input.atlas) === '' ? {} : { atlas: str(input.atlas) }),
            ...(str(input.images) === '' ? {} : { images: str(input.images) }),
            ...(str(input.outName) === '' ? {} : { outName: str(input.outName) }),
          }),
        )
      },
    },
    {
      name: 'openbone_autorig',
      description:
        '自动绑骨：把一堆分散的图片部件（头、躯干、上臂、大腿…）装成带骨骼和腿部 IK 的角色。dryRun=true 只报会建哪些骨、不写文件。',
      parameters: {
        type: 'object',
        properties: {
          ...target,
          slots: { type: 'string', description: '部件槽位名，逗号分隔（head,torso,…）；不给按默认规则猜。' },
          noIk: { type: 'boolean', description: '不生成腿部 IK。' },
          dryRun: { type: 'boolean', description: '只报告不写文件。' },
          outName: { type: 'string', description: '输出文件名，默认 rigged.obone。' },
        },
        required: ['input'],
      },
      output: OUT,
      timeoutMs: 600_000,
      async execute(args: unknown): Promise<string> {
        const input = (args ?? {}) as Record<string, unknown>
        if (str(input.input) === '') throw new Error('input 不能为空')
        const channel = channelOf()
        await ensureReady(channel)
        return resultText(
          '自动绑骨',
          await channel.autorig({
            input: str(input.input),
            ...(str(input.slots) === '' ? {} : { slots: str(input.slots) }),
            ...(input.noIk === true ? { noIk: true } : {}),
            ...(input.dryRun === true ? { dryRun: true } : {}),
            ...(str(input.outName) === '' ? {} : { outName: str(input.outName) }),
          }),
        )
      },
    },
  ]
}
