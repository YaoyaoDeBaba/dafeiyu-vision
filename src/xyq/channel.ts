/**
 * xyq/channel —— 「生成通道」抽象：同一批工具底下可以挂多条后端。
 *
 * 为什么要这一层（2026-11-25）：小云雀之外又接了即梦（画布 CLI + 短剧 CLI），
 * 两条链路**参数形状相近、能力与计费完全不同**。如果直接在 service 里 if/else，
 * 以后再来第三条（或换个名字）就得再动一遍工具层；所以先把「通道」这个形状钉死：
 *
 *   - 通道只认三类输入：生图 / 生视频 / 查额度（外加查模型）；
 *   - 每个通道自己回答「我现在能不能用」（probe），不可用时给**中文原因 + 下一步命令**；
 *   - 通道寻址一律用 `ChannelId`，默认 `'xyq'`——老调用不带 channel 时行为与改动前逐字一致。
 *
 * 纪律：
 * 1. **通道名不许写死在后端实现里**：即梦的实现只认 `'jimeng'`，域名叫什么由调用方决定；
 * 2. `probe()` 永远不抛（找不到 CLI 是「不可用」，不是异常）——上层拿到的是给人看的中文；
 * 3. 不可用**只影响这一条通道**，另一条照常工作（软探测，见 start.ts）。
 */

/** 生图 / 生视频通道（老集合；生图生视频的工具 enum 只认这两个）。 */
export const XYQ_CHANNEL_IDS = ['xyq', 'jimeng'] as const

/** 通道 id。业务默认值永远是 `'xyq'`（保持老行为）。 */
export type ChannelId = (typeof XYQ_CHANNEL_IDS)[number]

export const XYQ_CHANNEL_LABELS: Record<ChannelId, string> = {
  xyq: '小云雀',
  jimeng: '即梦',
}

/**
 * 3D 通道 id（与生图/生视频通道**分开**，0.12.0 / 2026-12-14）：
 * Tripo 的产物是 GLB/FBX/STL 这类网格资产，硬塞进 generateImage 会变成「产出一个 .glb 冒充图片」。
 * 为什么不用同一个 ChannelId：生图/生视频工具的 channel enum 直接来自 XYQ_CHANNEL_IDS，
 * 合并进来的话模型会拿 `channel:"tripo"` 去调 generate-image，然后在服务层撞一句「通道不支持」。
 */
export const TRIO_CHANNEL_IDS = ['tripo'] as const
export type TripoChannelId = (typeof TRIO_CHANNEL_IDS)[number]
export const TRIO_CHANNEL_LABELS: Record<TripoChannelId, string> = { tripo: 'Tripo 3D' }

/** 生图入参：两条通道共用的那一份形状（谁多了什么由各自实现自己吃）。 */
export interface ChannelImageInput {
  prompt: string
  model?: string
  images?: string[]
  ratio?: string
  count?: number
  outDir?: string
  sessionKey?: string
}

/** 生视频入参。 */
export interface ChannelVideoInput {
  prompt: string
  model?: string
  duration?: number
  ratio?: string
  images?: string[]
  outDir?: string
  sessionKey?: string
}

export interface ChannelGenerateResult {
  ok: boolean
  message?: string
  files?: string[]
  webLink?: string
  /** 任务 id（云雀是 thread/run，即梦是 thread_id/run_id 或 nodeId）。 */
  taskId?: string
}

export interface ChannelBalanceResult {
  ok: boolean
  totalRemain?: string
  message?: string
}

export interface ChannelModelsResult {
  ok: boolean
  models?: Array<{ key: string; name: string }>
  message?: string
}

/**
 * 探测结果：可用就报**绝对路径**（插件要 spawn，不能赌 PATH）；不可用就报中文原因。
 * `id` 收全部通道（含 3D 的 tripo）：这只是「哪条通道的自述」，与生图/生视频的 ChannelId 不是一个集合。
 */
export type AnyChannelId = ChannelId | TripoChannelId
export type ChannelProbe =
  | { id: AnyChannelId; label: string; available: true; cliPath: string }
  | { id: AnyChannelId; label: string; available: false; reason: string; hint?: string }

/** 「调用前自愈」的开关（用户 2026-11-25 要求：自动动作必须能关掉）。 */
export interface ChannelPreflightOptions {
  /** 缺 CLI 时自动装（默认 true）。false = 只报告 + 给手工命令。 */
  autoInstall?: boolean
  /** 未登录时自动发起浏览器授权（默认 true）。false = 只报告 + 给手工命令。 */
  autoLogin?: boolean
}

/**
 * 自愈结果：
 * - ok=true  → 可以用（notes 是做过的事，给日志/回包用）；
 * - ok=false → 本次调用不能继续，message 是**给人看的中文**（含下一步命令/链接）。
 */
export type ChannelPreflight =
  | { ok: true; notes?: string[] }
  | { ok: false; message: string; needsUser?: boolean }

/** 事前报价的输入/输出（0.10.0）。 */
export interface ChannelEstimateInput {
  type: 'image' | 'video'
  model: string
  duration?: number
}

export interface ChannelEstimateResult {
  ok: boolean
  credits?: number
  unit?: string
  billedAmount?: number
  billedUnit?: string
  modelId?: string
  message?: string
}

export interface GenerationChannel {
  readonly id: ChannelId
  readonly label: string
  /** 永远不抛：装没装、能不能跑，都落成一个 ChannelProbe。 */
  probe(): Promise<ChannelProbe>
  /**
   * 调用前自愈（可选实现）：顺序固定——CLI 在不在 → 账号/授权在不在 → 凭据在不在。
   * 不实现就等于「没这层」，老通道行为不变。
   */
  preflight?(options: ChannelPreflightOptions): Promise<ChannelPreflight>
  generateImage(input: ChannelImageInput): Promise<ChannelGenerateResult>
  generateVideo(input: ChannelVideoInput): Promise<ChannelGenerateResult>
  balance(): Promise<ChannelBalanceResult>
  models(kind: 'video' | 'image'): Promise<ChannelModelsResult>
  /** 模型参数（可选）：面板按模型 key 拉比例/分辨率/时长等下拉项；缺了就只报错不填。 */
  describe?(name: string, kind: 'image' | 'video'): Promise<{ ok: boolean; model?: Record<string, unknown>; message?: string }>
  /** 事前报价（可选）：有就说明这条通道能「先看要花多少积分再决定跑不跑」。 */
  estimate?(input: ChannelEstimateInput): Promise<ChannelEstimateResult>
}

/** 3D 生成入参（Tripo 通道专用；生图/生视频那两套形状不适用）。 */
export interface Channel3DInput {
  /** 文生 3D 的提示词，或图生 3D 时的本地/网络图片路径。 */
  prompt: string
  /** 参考图（本地路径），有它就走图生 3D。 */
  images?: string[]
  /** 模型别名：P2（默认）/ H3.5 / H3.1 / P1，原样交给 CLI 的 --model。 */
  model?: string
  /** 产物目录（绝对路径）。 */
  outDir?: string
  /** 后处理链：texture,rig,convert:fbx … （对应 CLI 的 --then）。 */
  then?: string
  /** 额外 API 参数（--param key=value，可重复）。 */
  params?: Array<{ key: string; value: string }>
  /** 场景预设：game-mobile / game-pc / film / print / ar-web / anim / toy。 */
  preset?: string
  /** 只做计划不扣积分（对应 --dry-run）。 */
  dryRun?: boolean
}

/** 3D 产物：文件路径 + 任务 id + 官方预览图（有就带，便于先看再决定要不要重来）。 */
export interface Channel3DResult {
  ok: boolean
  message?: string
  files?: string[]
  taskId?: string
  previewImage?: string
  raw?: unknown
}

/**
 * 3D 通道（0.12.0）：**只认 3D 相关的几类动作**，与 GenerationChannel 并列而不是内嵌。
 * 现有两条生图/生视频通道的接口一个字节都不用动。
 */
export interface GenerationChannel3D {
  readonly id: TripoChannelId
  readonly label: string
  probe(): Promise<ChannelProbe>
  preflight?(options: ChannelPreflightOptions): Promise<ChannelPreflight>
  /** 文生 3D / 图生 3D（有 images 就走图生）。 */
  generateModel(input: Channel3DInput): Promise<Channel3DResult>
  /** 对已有模型做一步处理：texture / rig / animate / decimate / convert / segment / complete。 */
  process(input: { step: string; input: string; outDir?: string; params?: Array<{ key: string; value: string }> }): Promise<Channel3DResult>
  /** 查任务（@last / @name 或任务 id）。 */
  task(id: string, options?: { download?: boolean; outDir?: string }): Promise<Channel3DResult>
  balance(): Promise<ChannelBalanceResult>
}

export function isTripoChannelId(value: unknown): value is TripoChannelId {
  return typeof value === 'string' && (TRIO_CHANNEL_IDS as readonly string[]).includes(value)
}
export function isChannelId(value: unknown): value is ChannelId {
  return typeof value === 'string' && (XYQ_CHANNEL_IDS as readonly string[]).includes(value)
}

/**
 * 把工具入参里的 channel 归一成 ChannelId。
 * - 没传 / 空串 → `'xyq'`（老调用原样工作）
 * - 传了不认识的 → undefined（由调用方给中文报错，别静默回落到云雀）
 */
export function normalizeChannelId(value: unknown): ChannelId | undefined {
  if (value === undefined || value === null) return 'xyq'
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (trimmed === '') return 'xyq'
  return isChannelId(trimmed) ? trimmed : undefined
}

/** channel 传错时的统一中文文案（工具层直接 throw 这句）。 */
export function channelParamError(value: unknown): string {
  return `channel 只能是 ${XYQ_CHANNEL_IDS.join(' / ')}（默认 xyq），收到的是「${String(value)}」`
}

/** 不可用通道 → 一句用户能照着做的中文（带**绝对路径**与命令）。 */
export function unavailableMessage(probe: ChannelProbe): string {
  if (probe.available) return ''
  const hint = probe.hint !== undefined && probe.hint !== '' ? ` 下一步：${probe.hint}` : ''
  return `${probe.label}通道不可用：${probe.reason}${hint}`
}

/** 纯展示用：`小云雀（xyq）`。 */
export function channelTitle(id: ChannelId): string {
  return `${XYQ_CHANNEL_LABELS[id]}（${id}）`
}
