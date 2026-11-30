/**
 * vision/structured —— `format:"json"` 那条路：问模型要 JSON、解析、拼成结构化结果。
 *
 * 边界很清楚：**这里只管文本 ↔ 结构**，不碰网络、不碰缓存、不碰文件。
 *   - `buildStructuredPrompt`：把 schema 写进提示词（模型只会说人话，得明确要 JSON）；
 *   - `parseStructured`：扒 ```json 围栏、`JSON.parse`、校验形状；不合格抛 `StructuredParseError`，
 *     由上层决定「重试一次 → 还失败就 ok:false 且不写缓存」（规格 §1 A 方案）；
 *   - `assembleElements`：把模型给的框归一、算中心/格子/面积——**坐标只认根图**（规格 §3）。
 */
import { areaOf, cellOfPoint, centerOf, normalizeBox, type Box, type Grid, type ImageSize } from './geometry.js'

/** 结构化结果的版本号：进缓存键，改了这里就等于让旧缓存自然失效。 */
export const VISION_SCHEMA_VERSION = 1

export type VisionMode = 'auto' | 'ui' | 'document' | 'grounding' | 'inventory'
export type VisionDetail = 'brief' | 'standard' | 'verbose'

export const MODES: VisionMode[] = ['auto', 'ui', 'document', 'grounding', 'inventory']
export const DETAILS: VisionDetail[] = ['brief', 'standard', 'verbose']

export interface StructuredRequest {
  prompt?: string
  mode: VisionMode
  detail: VisionDetail
  grid: { rows: number; cols: number }
  maxElements: number
}

/** 模型侧的 JSON 契约（写进提示词；解析端按它校验）。 */
const SHAPE_HINT = `只输出一个 JSON 对象，不要解释、不要 Markdown 围栏：
{
  "mode": "ui|document|grounding|inventory|other",
  "caption": "一句话说这张图是什么",
  "layout": "版面/结构的一句话描述",
  "elements": [
    {
      "label": "元素名（如 关闭按钮 / 标题 / 表格第3行）",
      "text": "元素里的文字（没有就空串）",
      "confidence": 0.0-1.0,
      "box": [x1, y1, x2, y2]
    }
  ]
}
"box" 用**原图像素**、左上角为原点、半开区间；框要贴合元素本身，不要给整张图。`

/** 按 mode/detail 追加一句取向（detail 只影响描述长度，不影响坐标要求）。 */
function modeHint(mode: VisionMode): string {
  if (mode === 'ui') return '这是界面截图：优先列可交互元素（按钮、输入框、菜单项、开关、图标、标签页）。'
  if (mode === 'document') return '这是文档/表格截图：优先列标题、段落块、表头与关键单元格。'
  if (mode === 'grounding') return '只做「目标定位」：按调用方给的提示词找出对应元素，框尽量紧。'
  if (mode === 'inventory') return '这是一张素材/物品清单：逐项列出每个可见对象。'
  return '先判断这是界面、文档、还是自然场景，再按最合适的粒度列元素。'
}

function detailHint(detail: VisionDetail): string {
  if (detail === 'brief') return 'caption/layout 各一句，元素最多取最重要的几个。'
  if (detail === 'verbose') return 'caption/layout 写细一些（每项 1~3 句），元素尽量列全。'
  return 'caption/layout 各 1~2 句，元素列主要对象。'
}

/** 组提示词：schema + 取向 + 调用方的额外指令 + 网格提示。 */
export function buildStructuredPrompt(request: StructuredRequest): string {
  const lines = [
    '你在做一次「结构化读图」：把图片内容整理成可引用的元素清单。',
    SHAPE_HINT,
    modeHint(request.mode),
    detailHint(request.detail),
    `图片被划成 ${request.grid.rows} 行 × ${request.grid.cols} 列（行优先 1..${request.grid.rows * request.grid.cols}），你可以用它自查覆盖度，但 box 仍然必须给像素。`,
    `最多列 ${request.maxElements} 个元素；框必须落在图内。`,
  ]
  const extra = (request.prompt ?? '').trim()
  if (extra !== '') lines.push(`调用方的额外要求（优先满足）：${extra}`)
  return lines.join('\n')
}

export class StructuredParseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'StructuredParseError'
  }
}

export interface ParsedElement {
  label: string
  text: string
  confidence?: number
  box: unknown
}

export interface ParsedStructured {
  mode?: string
  caption: string
  layout: string
  elements: ParsedElement[]
}

/**
 * 抠出所有「花括号配平」的候选对象（按出现顺序），字符串里的 `{}` 不算。
 *
 * 为什么要扫多个候选：复合模式（网页版 + 外挂模型）的输出前面会**回显提示词**，
 * 而提示词里就有 JSON 模板——只取首尾大括号会拼出一坨解析失败的东西（真机踩过）。
 */
export function extractJsonCandidates(text: string): string[] {
  const trimmed = String(text ?? '').trim()
  if (trimmed === '') return []
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const body = fence !== null && fence[1] !== undefined ? fence[1].trim() : trimmed
  const candidates: string[] = []
  let depth = 0
  let start = -1
  let inString = false
  let escaped = false
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i]!
    if (inString) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') {
      inString = true
      continue
    }
    if (ch === '{') {
      if (depth === 0) start = i
      depth += 1
      continue
    }
    if (ch === '}' && depth > 0) {
      depth -= 1
      if (depth === 0 && start >= 0) {
        candidates.push(body.slice(start, i + 1))
        start = -1
      }
    }
  }
  return candidates
}

/** 老的「首尾大括号」版本，保留给外部/测试用；内部解析改用候选扫描。 */
export function extractJsonObject(text: string): string | undefined {
  return extractJsonCandidates(text)[0]
}

/** 解析模型输出；不合格抛 `StructuredParseError`（上层据此重试一次）。 */
export function parseStructured(text: string): ParsedStructured {
  const candidates = extractJsonCandidates(text)
  if (candidates.length === 0) throw new StructuredParseError('模型没有返回 JSON 对象（找不到成对的大括号）')
  let raw: unknown
  let lastError: unknown
  // 从后往前试：复合模式的输出里，真正答案通常在最后那个块
  for (let i = candidates.length - 1; i >= 0; i -= 1) {
    try {
      const parsed = JSON.parse(candidates[i]!)
      if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const record = parsed as Record<string, unknown>
        if (Array.isArray(record.elements) || typeof record.caption === 'string') {
          raw = parsed
          break
        }
      }
    } catch (error) {
      lastError = error
    }
  }
  if (raw === undefined) {
    throw new StructuredParseError(
      `模型返回的 JSON 不合用：${String((lastError as Error)?.message ?? lastError ?? '没有同时含 elements/caption 的对象').slice(0, 120)}`,
    )
  }
  const record = raw as Record<string, unknown>
  const elementsRaw = Array.isArray(record.elements) ? record.elements : []
  const elements: ParsedElement[] = []
  for (const item of elementsRaw) {
    if (item === null || typeof item !== 'object') continue
    const element = item as Record<string, unknown>
    elements.push({
      label: typeof element.label === 'string' ? element.label.trim() : '',
      text: typeof element.text === 'string' ? element.text : '',
      ...(typeof element.confidence === 'number' && Number.isFinite(element.confidence) ? { confidence: element.confidence } : {}),
      box: element.box,
    })
  }
  return {
    ...(typeof record.mode === 'string' ? { mode: record.mode } : {}),
    caption: typeof record.caption === 'string' ? record.caption.trim() : '',
    layout: typeof record.layout === 'string' ? record.layout.trim() : '',
    elements,
  }
}

export interface StructuredElement {
  id: string
  label: string
  text: string
  confidence?: number
  box_px: Box
  center_px: [number, number]
  cell: number
  area_px: number
  source: 'root'
  /** zoom 子图才有：放大图本地像素框（根图框另给 box_px）。 */
  box_in_view?: Box
}

export interface AssembleInput {
  parsed: ParsedStructured
  size: ImageSize
  grid: Grid
  maxElements: number
}

export interface AssembleOutput {
  elements: StructuredElement[]
  warnings: string[]
}

/**
 * 把模型给的原始框拼成元素清单：
 * 归一（夹进图内）→ 中心 → 格子（半开区间反查）→ 面积；框不合法的丢进 warnings，不静默吞。
 */
export function assembleElements(input: AssembleInput): AssembleOutput {
  const warnings: string[] = []
  const elements: StructuredElement[] = []
  let dropped = 0
  for (const raw of input.parsed.elements) {
    if (elements.length >= input.maxElements) break
    const box = normalizeBox(raw.box, input.size)
    if (box === undefined) {
      dropped += 1
      continue
    }
    const center = centerOf(box)
    elements.push({
      id: `el_${elements.length + 1}`,
      label: raw.label === '' ? '(未命名元素)' : raw.label,
      text: raw.text,
      ...(raw.confidence === undefined ? {} : { confidence: Math.max(0, Math.min(1, raw.confidence)) }),
      box_px: box,
      center_px: center,
      cell: cellOfPoint(center, input.size, input.grid),
      area_px: areaOf(box),
      source: 'root',
    })
  }
  if (dropped > 0) warnings.push(`有 ${dropped} 个元素的框不合法（越界/退化），已丢弃`)
  if (input.parsed.elements.length > input.maxElements) {
    warnings.push(`元素超过上限 ${input.maxElements}，只保留了前 ${input.maxElements} 个`)
  }
  return { elements, warnings }
}
