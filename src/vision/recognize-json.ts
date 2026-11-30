/**
 * vision/recognize-json —— `recognize_image({format:"json"})` 的实现（规格 §2/§3/§4）。
 *
 * 流程：文件字节 → sha256 身份 → 图片尺寸 → 缓存键 → 命中即返；未命中才问模型：
 *   1. 用 `buildStructuredPrompt` 要 JSON；解析失败**重试一次**（规格 §1 A 方案）；
 *   2. 仍失败 ⇒ `ok:false` 且**不写缓存**；
 *   3. 成功 ⇒ 归一框/中心/格子，写缓存，回字符串（`output.schema` 仍是 string）。
 * zoom：按 `zoom.box`/`zoom.cell` + `scale` 裁 PNG 子图再问一次，子元素同时给
 *   `box_in_view`（放大图本地像素）与 `box_px`（换算回根图，规格 §3）。
 */
import path from 'node:path'
import { cropPng, imageSize } from './image.js'
import { computeGrid, cellBox, viewBoxToRoot, type Box, type Grid } from './geometry.js'
import { createVisionCache, sha256 } from './cache.js'
import {
  assembleElements,
  buildStructuredPrompt,
  parseStructured,
  MODES,
  DETAILS,
  VISION_SCHEMA_VERSION,
  StructuredParseError,
  type VisionDetail,
  type VisionMode,
} from './structured.js'
import type { VisionService } from './service.js'

export interface StructuredToolInput {
  file: string
  bytes: Buffer
  prompt?: string
  mode: VisionMode
  detail: VisionDetail
  grid: { rows: number; cols: number }
  zoom?: { cell?: number; box?: Box; scale?: number }
  maxElements: number
  refresh: boolean
}

export interface StructuredToolDeps {
  service: VisionService
  /** 缓存根目录（绝对路径）；不传就 `<service.dir>/../vision-cache`。 */
  cacheDir?: string
  log?: (message: string, fields?: Record<string, string | number | boolean | undefined>) => void
  /** 测试注入：换掉缓存实例（默认按 cacheDir 建）。 */
  cacheTtlMs?: number
}

const MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
}

function mimeOfPath(file: string): string {
  const ext = String(file).split('.').pop()?.toLowerCase() ?? ''
  return MIME_BY_EXT[ext] ?? 'image/png'
}

function engineLabel(service: VisionService): string {
  try {
    const config = service.current() as unknown as Record<string, unknown>
    const model = typeof config.model === 'string' ? config.model : ''
    const protocol = typeof config.protocol === 'string' ? config.protocol : ''
    const apiBase = typeof config.apiBase === 'string' ? config.apiBase : ''
    const webSite = typeof config.webSite === 'string' ? config.webSite : ''
    return `${protocol}|${model}|${apiBase}|web:${webSite}`
  } catch {
    return 'unknown'
  }
}

/** 缓存键：文件 sha + 引擎/模型 + mode + detail + prompt sha + schema 版本 + grid + zoom。 */
export function structuredCacheKey(input: {
  fileSha: string
  engine: string
  mode: string
  detail: string
  prompt: string
  grid: { rows: number; cols: number }
  zoom?: { cell?: number; box?: Box; scale?: number }
}): string {
  const parts = [
    `img:${input.fileSha}`,
    `engine:${input.engine}`,
    `mode:${input.mode}`,
    `detail:${input.detail}`,
    `prompt:${sha256(input.prompt)}`,
    `schema:${VISION_SCHEMA_VERSION}`,
    `grid:${input.grid.rows}x${input.grid.cols}`,
    `zoom:${input.zoom === undefined ? 'none' : JSON.stringify(input.zoom)}`,
  ]
  return parts.join('|')
}

/** 问一次模型并向 JSON 解析；解析失败重试一次（规格 §1「格式不合格重试一次」）。 */
async function askJson(
  service: VisionService,
  image: { base64: string; mime: string },
  promptText: string,
): Promise<{ parsed: ReturnType<typeof parseStructured>; attempts: number }> {
  let lastError: unknown
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const text = await service.recognize({ base64: image.base64, mime: image.mime, prompt: promptText })
      return { parsed: parseStructured(text), attempts: attempt }
    } catch (error) {
      lastError = error
      if (!(error instanceof StructuredParseError)) throw error
    }
  }
  throw lastError instanceof Error ? lastError : new StructuredParseError('模型两次都没给出可解析的 JSON')
}

export async function runStructuredRecognition(
  deps: StructuredToolDeps,
  input: StructuredToolInput,
): Promise<Record<string, unknown>> {
  const size = imageSize(input.bytes)
  if (size === undefined) {
    return { ok: false, error: `认不出图片尺寸（可能不是 png/jpeg/gif/webp/bmp）：${input.file}` }
  }
  const fileSha = sha256(input.bytes)
  const grid = computeGrid(size, input.grid.rows, input.grid.cols)
  const engine = engineLabel(deps.service)
  const cacheDir = deps.cacheDir ?? path.resolve(deps.service.dir, '..', 'vision-cache')
  const cache = createVisionCache({ dir: cacheDir, ...(deps.cacheTtlMs === undefined ? {} : { ttlMs: deps.cacheTtlMs }) })
  const key = structuredCacheKey({
    fileSha,
    engine,
    mode: input.mode,
    detail: input.detail,
    prompt: input.prompt ?? '',
    grid: input.grid,
    ...(input.zoom === undefined ? {} : { zoom: input.zoom }),
  })

  const warnings: string[] = []
  const hit = input.refresh ? undefined : await cache.get<Record<string, unknown>>(key)
  if (hit !== undefined) {
    return { ...hit.value, cache: { hit: true, key, age_ms: hit.ageMs } }
  }

  // 未命中：问模型（带重试），失败即 ok:false 且不写缓存
  const promptText = buildStructuredPrompt({
    ...(input.prompt === undefined ? {} : { prompt: input.prompt }),
    mode: input.mode,
    detail: input.detail,
    grid: input.grid,
    maxElements: input.maxElements,
  })
  let parsed: ReturnType<typeof parseStructured>
  try {
    const asked = await askJson(deps.service, { base64: input.bytes.toString('base64'), mime: mimeOfPath(input.file) }, promptText)
    parsed = asked.parsed
    if (asked.attempts > 1) warnings.push('模型第一次返回的不是合法 JSON，已重试一次')
  } catch (error) {
    deps.log?.('识图结构化失败（不写缓存）', { message: String((error as Error)?.message ?? error).slice(0, 160) })
    return { ok: false, error: `结构化识图失败：${String((error as Error)?.message ?? error).slice(0, 200)}` }
  }

  const assembled = assembleElements({ parsed, size, grid, maxElements: input.maxElements })
  warnings.push(...assembled.warnings)
  const modeValue = parsed.mode !== undefined && (MODES as string[]).includes(parsed.mode) ? (parsed.mode as VisionMode) : input.mode

  const result: Record<string, unknown> = {
    ok: true,
    image: { path: input.file, sha256: fileSha, width: size.width, height: size.height },
    mode: modeValue,
    mode_source: input.mode === 'auto' ? 'auto' : 'explicit',
    detail: input.detail,
    caption: parsed.caption,
    layout: parsed.layout,
    grid: { rows: grid.rows, cols: grid.cols, cell_size: grid.cell_size },
    elements: assembled.elements,
    warnings,
  }

  const zoomResult = await runZoom(deps, input, size, grid, fileSha, cache, key)
  if (zoomResult !== undefined) {
    result.zoom = zoomResult.zoom
    warnings.push(...zoomResult.warnings)
    result.warnings = warnings
  }

  await cache.set(key, result)
  return { ...result, cache: { hit: false, key, age_ms: 0 } }
}

/** zoom：裁 PNG 子图 → 再问一次 → 子元素给 box_in_view + 换算回根图的 box_px。 */
async function runZoom(
  deps: StructuredToolDeps,
  input: StructuredToolInput,
  size: { width: number; height: number },
  grid: Grid,
  fileSha: string,
  cache: ReturnType<typeof createVisionCache>,
  parentKey: string,
): Promise<{ zoom: Record<string, unknown>; warnings: string[] } | undefined> {
  const zoom = input.zoom
  if (zoom === undefined) return undefined
  const warnings: string[] = []
  const scale = typeof zoom.scale === 'number' && zoom.scale > 0 ? zoom.scale : 3
  let rootBox: Box | undefined = zoom.box
  if (rootBox === undefined && typeof zoom.cell === 'number') {
    rootBox = cellBox(size, grid, zoom.cell).box
  }
  if (rootBox === undefined) {
    warnings.push('zoom 既没给 box 也没给 cell，已跳过放大复核')
    return { zoom: { src_box: null, scale, children: [] }, warnings }
  }
  const origin: [number, number] = [rootBox[0], rootBox[1]]
  let cropped: Buffer
  try {
    cropped = cropPng(input.bytes, rootBox)
  } catch (error) {
    warnings.push(`zoom 未能裁图（${String((error as Error)?.message ?? error)}）`)
    return { zoom: { src_box: rootBox, scale, children: [] }, warnings }
  }
  const childSize = imageSize(cropped) ?? size
  const childPrompt = buildStructuredPrompt({
    ...(input.prompt === undefined ? {} : { prompt: input.prompt }),
    mode: 'grounding',
    detail: input.detail,
    grid: input.grid,
    maxElements: input.maxElements,
  })
  const childKey = structuredCacheKey({
    fileSha,
    engine: engineLabel(deps.service),
    mode: 'grounding',
    detail: input.detail,
    prompt: `${childPrompt}|zoom:${JSON.stringify(rootBox)}@${scale}`,
    grid: input.grid,
    zoom: { box: rootBox, scale },
  })
  const cached = await cache.get<Array<Record<string, unknown>>>(childKey)
  if (cached !== undefined) {
    return { zoom: { src_box: rootBox, scale, children: cached.value }, warnings }
  }
  try {
    const asked = await askJson(deps.service, { base64: cropped.toString('base64'), mime: 'image/png' }, childPrompt)
    const childGrid = computeGrid(childSize, input.grid.rows, input.grid.cols)
    const assembled = assembleElements({ parsed: asked.parsed, size: childSize, grid: childGrid, maxElements: input.maxElements })
    const children = assembled.elements.map((element) => ({
      id: element.id,
      label: element.label,
      text: element.text,
      ...(element.confidence === undefined ? {} : { confidence: element.confidence }),
      box_in_view: element.box_px,
      box_px: viewBoxToRoot(element.box_px as Box, origin, scale).map((value) => Math.round(value)) as Box,
    }))
    await cache.set(childKey, children)
    return { zoom: { src_box: rootBox, scale, children }, warnings }
  } catch (error) {
    warnings.push(`zoom 复核失败：${String((error as Error)?.message ?? error).slice(0, 120)}`)
    void parentKey
    return { zoom: { src_box: rootBox, scale, children: [] }, warnings }
  }
}

export { MODES, DETAILS }
