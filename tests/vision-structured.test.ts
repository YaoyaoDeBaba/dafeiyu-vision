/**
 * vision-structured.test —— 识图 v2（`format:"json"`）的五条判据（规格 §5）。
 *
 * 判据全部用**假上游**跑：计调用次数、造 JSON/非 JSON 回复，不碰网络也不花钱。
 *   1. 同图同 prompt 连调两次：第一次 miss + 上游 1 次，第二次 hit + 上游仍是 1 次
 *   2. 坐标自洽：center 落在自己的 box 内、box 不越界、cell 与中心点反查一致
 *   3. zoom 换算：scale=3 的子图框换算回根图逐像素相等（纯算术，无容差）
 *   4. 兼容：不传 format 时与老行为逐字一致（纯文本 + 忽略未知参数那行）
 *   5. 失败不缓存：上游两次都给非 JSON ⇒ ok:false 且缓存目录无新文件
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync, readdirSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { buildVisionTools } from '../src/vision/tools.js'
import { computeGrid, cellOfPoint, viewBoxToRoot, rootBoxToView } from '../src/vision/geometry.js'
import type { VisionService } from '../src/vision/service.js'

// ── 造一张最小 PNG（8x6 RGB），测试要真读得出尺寸 ──────────────────────
function crc32(buffer: Buffer): number {
  let table = (crc32 as unknown as { table?: number[] }).table
  if (table === undefined) {
    table = []
    for (let n = 0; n < 256; n += 1) {
      let c = n
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      table[n] = c >>> 0
    }
    ;(crc32 as unknown as { table?: number[] }).table = table
  }
  let crc = 0xffffffff
  for (const byte of buffer) crc = (table[(crc ^ byte) & 0xff]! ^ (crc >>> 8)) >>> 0
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type: string, body: Buffer): Buffer {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(body.length, 0)
  const typeBytes = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBytes, body])), 0)
  return Buffer.concat([length, typeBytes, body, crc])
}

function makePng(width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // color type: RGB
  const raws: Buffer[] = []
  for (let y = 0; y < height; y += 1) {
    const row = Buffer.alloc(1 + width * 3)
    row[0] = 0
    for (let x = 0; x < width; x += 1) {
      row[1 + x * 3] = (x * 32) % 256
      row[2 + x * 3] = (y * 32) % 256
      row[3 + x * 3] = 200
    }
    raws.push(row)
  }
  const idat = zlib.deflateSync(Buffer.concat(raws))
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

/** 假视觉服务：按队列回文本，并记调用次数。 */
function fakeService(replies: string[]) {
  const calls: string[] = []
  const service = {
    dir: 'C:/tmp/vision-dir',
    recognize: async (input: { prompt?: string }) => {
      calls.push(input.prompt ?? '')
      const next = replies.shift()
      if (next === undefined) throw new Error('假上游没有更多回复了')
      return next
    },
    current: () => ({ model: 'fake-model', protocol: 'openai', apiBase: 'https://x.test/v1', webSite: 'none' }),
  }
  return { service: service as unknown as VisionService, calls }
}

const GOOD_JSON = JSON.stringify({
  mode: 'ui',
  caption: '一个对话框',
  layout: '居中的卡片',
  elements: [
    { label: '关闭按钮', text: '×', confidence: 0.9, box: [6, 0, 8, 2] },
    { label: '标题', text: '你好', confidence: 0.8, box: [1, 1, 6, 3] },
  ],
})

function setup(replies: string[]) {
  const dir = mkdtempSync(path.join(tmpdir(), 'drc-v2-'))
  const png = makePng(8, 6)
  const file = path.join(dir, 'shot.png')
  writeFileSync(file, png)
  const cacheDir = path.join(dir, 'vision-cache')
  const { service, calls } = fakeService(replies)
  const tools = buildVisionTools(service, { guideBody: () => 'GUIDE', cacheDir })
  const tool = tools.find((item) => item.name === 'recognize_image') as {
    execute: (args: Record<string, unknown>) => Promise<string>
  }
  return { dir, file, cacheDir, calls, tool, cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

test('判据1：同图同 prompt 连调两次 —— 第二次 cache.hit=true 且上游只调 1 次', async () => {
  const h = setup([GOOD_JSON])
  try {
    const first = JSON.parse(await h.tool.execute({ image_path: h.file, prompt: '看看这个对话框', format: 'json' })) as {
      cache: { hit: boolean }
      elements: unknown[]
    }
    assert.equal(first.cache.hit, false)
    assert.equal(h.calls.length, 1)

    const second = JSON.parse(await h.tool.execute({ image_path: h.file, prompt: '看看这个对话框', format: 'json' })) as {
      cache: { hit: boolean; age_ms: number }
    }
    assert.equal(second.cache.hit, true, '第二次必须命中缓存')
    assert.equal(h.calls.length, 1, '命中缓存时不许再打上游（那是钱）')
    assert.ok(second.cache.age_ms >= 0)
  } finally {
    h.cleanup()
  }
})

test('判据2：center 落在自己的 box 内、box 不越界、cell 与中心点反查一致', async () => {
  const h = setup([GOOD_JSON])
  try {
    const result = JSON.parse(await h.tool.execute({ image_path: h.file, format: 'json', grid: { rows: 4, cols: 4 } })) as {
      image: { width: number; height: number }
      grid: { rows: number; cols: number; cell_size: [number, number] }
      elements: Array<{ box_px: [number, number, number, number]; center_px: [number, number]; cell: number; area_px: number }>
    }
    const grid = computeGrid(result.image, result.grid.rows, result.grid.cols)
    assert.ok(result.elements.length >= 1)
    for (const element of result.elements) {
      const [x1, y1, x2, y2] = element.box_px
      assert.ok(x1 >= 0 && y1 >= 0 && x2 <= result.image.width && y2 <= result.image.height, `box 越界：${element.box_px}`)
      const [cx, cy] = element.center_px
      assert.ok(cx >= x1 && cx <= x2 && cy >= y1 && cy <= y2, `center 不在自己的 box 内：${element.center_px} vs ${element.box_px}`)
      assert.equal(element.cell, cellOfPoint([cx, cy], result.image, grid), 'cell 必须由中心点反查')
      assert.equal(element.area_px, (x2 - x1) * (y2 - y1))
    }
  } finally {
    h.cleanup()
  }
})

test('判据3：zoom 换算（scale=3）逐像素相等、无容差', () => {
  const origin: [number, number] = [10, 20]
  const viewBox: [number, number, number, number] = [3, 6, 33, 36]
  const root = viewBoxToRoot(viewBox, origin, 3)
  assert.deepEqual(root, [11, 22, 21, 32], '子图 px ÷ scale + 父图原点')
  // 反向再回来必须一模一样（无容差）
  assert.deepEqual(rootBoxToView(root, origin, 3), viewBox)
  // 端点逐像素
  assert.equal(root[0], 10 + 3 / 3)
  assert.equal(root[2], 10 + 33 / 3)
  assert.equal(root[1], 20 + 6 / 3)
  assert.equal(root[3], 20 + 36 / 3)
})

test('判据4：默认返回结构化 JSON；显式 format:"text" 才与老行为逐字一致', async () => {
  const h = setup([GOOD_JSON, '一段普通描述', '一段普通描述', '一段普通描述'])
  try {
    // 0.14.0：不传 format = 结构化
    const raw = await h.tool.execute({ image_path: h.file })
    const parsed = JSON.parse(raw) as { ok: boolean; elements?: unknown[]; grid?: { rows: number }; cache?: { hit: boolean } }
    assert.equal(parsed.ok, true)
    assert.ok(Array.isArray(parsed.elements) && parsed.elements.length > 0, '默认档必须有 elements')
    assert.equal(parsed.grid?.rows, 4, '默认档必须有 grid')
    assert.equal(typeof parsed.cache?.hit, 'boolean', '默认档必须有 cache 字段')

    // 显式 text 才回老式纯文本（逐字不变）
    const plain = await h.tool.execute({ image_path: h.file, format: 'text' })
    assert.equal(plain, '一段普通描述', 'format:text 时只回纯文本，一个字都不能多')

    const withUnknown = await h.tool.execute({ image_path: h.file, format: 'text', weird: 1 })
    assert.equal(withUnknown, '一段普通描述\n\n（忽略未知参数：weird）', '老的那行提示要保持原样')
  } finally {
    h.cleanup()
  }
})

test('判据5：上游两次都非 JSON ⇒ ok:false 且缓存目录不产生文件', async () => {
  const h = setup(['这不是 JSON', '随便说说'])
  try {
    const raw = await h.tool.execute({ image_path: h.file, format: 'json' })
    const result = JSON.parse(raw) as { ok: boolean; error?: string }
    assert.equal(result.ok, false)
    assert.match(String(result.error), /结构化识图失败/)
    assert.equal(h.calls.length, 2, '非 JSON 只重试一次，总共两次')
    const hasFiles = existsSync(h.cacheDir) && readdirSync(h.cacheDir).length > 0
    assert.equal(hasFiles, false, '失败结果绝不许写缓存')
  } finally {
    h.cleanup()
  }
})
