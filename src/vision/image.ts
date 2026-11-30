/**
 * vision/image —— 图片字节的纯函数工具：认尺寸（多格式）、裁 PNG。
 *
 * 为什么单独一层：`src/vision/tools.ts` 那一套要接 DSH 工具与文件系统，
 * 这里只吃 Buffer、只吐 Buffer，不碰磁盘也不碰网络，方便单测把格式细节钉死。
 *
 * 裁切只支持「8 位、非隔行」的 PNG：这两条覆盖了截图 / 相机图 / 网页下载图的绝大多数，
 * 16 位与 Adam7 隔行的实现成本高、实际用处少，遇到就直接用中文报错说清楚。
 */
import { deflateSync, inflateSync } from 'node:zlib'

export interface ImageBox {
  width: number
  height: number
}

/** PNG 文件签名：89 50 4E 47 0D 0A 1A 0A */
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** PNG 颜色类型 → 每像素通道数（0 灰度 / 2 RGB / 3 调色板 / 4 灰度+alpha / 6 RGBA） */
const PNG_CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }

// ---------------------------------------------------------------------------
// 尺寸识别
// ---------------------------------------------------------------------------

/** 只认「宽高都是正整数」，其余一律当认不出。 */
function toBox(width: number, height: number): ImageBox | undefined {
  if (!Number.isInteger(width) || !Number.isInteger(height)) return undefined
  if (width <= 0 || height <= 0) return undefined
  return { width, height }
}

/** 按头部签名判断格式；认不出返回 'unknown'。 */
function detectFormat(bytes: Buffer): 'png' | 'jpeg' | 'gif' | 'webp' | 'bmp' | 'unknown' {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return 'png'
  if (bytes.length >= 2 && bytes.readUInt8(0) === 0xff && bytes.readUInt8(1) === 0xd8) return 'jpeg'
  if (bytes.length >= 6) {
    const magic = bytes.toString('latin1', 0, 6)
    if (magic === 'GIF87a' || magic === 'GIF89a') return 'gif'
  }
  if (bytes.length >= 12 && bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return 'webp'
  if (bytes.length >= 2 && bytes.readUInt8(0) === 0x42 && bytes.readUInt8(1) === 0x4d) return 'bmp'
  return 'unknown'
}

/**
 * PNG：签名（0..8）之后第一个 chunk 必须是 IHDR；
 * 宽高是 IHDR 数据区开头的两个大端 uint32，落在文件 offset 16..24。
 */
function pngSize(bytes: Buffer): ImageBox | undefined {
  if (bytes.length < 24) return undefined
  if (!bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return undefined
  if (bytes.toString('latin1', 12, 16) !== 'IHDR') return undefined
  return toBox(bytes.readUInt32BE(16), bytes.readUInt32BE(20))
}

/** JPEG 的 SOF 标记：FFC0-FFCF 里除掉 FFC4(DHT) / FFC8(JPG) / FFCC(DAC)。 */
function isSofMarker(marker: number): boolean {
  if (marker < 0xc0 || marker > 0xcf) return false
  return marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
}

/**
 * JPEG：`FFD8` 之后逐段扫（每段是 `FF xx len(2B 大端)`），
 * 只有 SOF 段带尺寸：段内布局 = 精度(1B) + 高(2B) + 宽(2B)。
 * 用 FF 字节做重同步，容忍段间杂字节；碰到 SOS/EOI 说明已过帧头，停。
 */
function jpegSize(bytes: Buffer): ImageBox | undefined {
  let offset = 2 // 跳过 FFD8
  while (offset + 3 < bytes.length) {
    if (bytes.readUInt8(offset) !== 0xff) {
      offset += 1 // 重同步
      continue
    }
    let marker = bytes.readUInt8(offset + 1)
    // FF FF ... FF 的填充字节：跳到真正的标记
    while (marker === 0xff && offset + 2 < bytes.length) {
      offset += 1
      marker = bytes.readUInt8(offset + 1)
    }
    // 无长度的独立标记
    if (marker === 0x01 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2
      continue
    }
    // EOI / SOS：没有更多帧头可看
    if (marker === 0xd9 || marker === 0xda) return undefined
    if (offset + 4 > bytes.length) return undefined
    const segmentLength = bytes.readUInt16BE(offset + 2)
    if (segmentLength < 2) return undefined
    if (isSofMarker(marker)) {
      // 段起点 offset：FF(0) 标记(1) 长度(2..4) 精度(4) 高(5..7) 宽(7..9)
      if (offset + 9 > bytes.length) return undefined
      const height = bytes.readUInt16BE(offset + 5)
      const width = bytes.readUInt16BE(offset + 7)
      return toBox(width, height)
    }
    offset += 2 + segmentLength
  }
  return undefined
}

/** GIF：`GIF87a/GIF89a` 之后 offset 6..10 是小端 uint16 宽 / 高。 */
function gifSize(bytes: Buffer): ImageBox | undefined {
  if (bytes.length < 10) return undefined
  const magic = bytes.toString('latin1', 0, 6)
  if (magic !== 'GIF87a' && magic !== 'GIF89a') return undefined
  return toBox(bytes.readUInt16LE(6), bytes.readUInt16LE(8))
}

/**
 * WEBP：`RIFF....WEBP` 之后看第一个 chunk 的 fourcc。
 * - VP8X（扩展）：24..27 是 24 位小端「宽-1」，27..30 是「高-1」；
 * - VP8 （有损）：chunk 数据从 20 开始，3 字节帧标签 + 起始码 9D 01 2A，
 *   26..28 / 28..30 各取 14 位宽高（小端位域）；
 * - VP8L（无损）：20 是签名 0x2F，21..25 是比特流：
 *   w = (v & 0x3FFF) + 1，h = ((v >> 14) & 0x3FFF) + 1。
 */
function webpSize(bytes: Buffer): ImageBox | undefined {
  if (bytes.length < 16) return undefined
  const fourcc = bytes.toString('latin1', 12, 16)
  if (fourcc === 'VP8X') {
    if (bytes.length < 30) return undefined
    return toBox(bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1)
  }
  if (fourcc === 'VP8 ') {
    if (bytes.length < 30) return undefined
    if (bytes.readUInt8(23) !== 0x9d || bytes.readUInt8(24) !== 0x01 || bytes.readUInt8(25) !== 0x2a) return undefined
    return toBox(bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff)
  }
  if (fourcc === 'VP8L') {
    if (bytes.length < 25) return undefined
    if (bytes.readUInt8(20) !== 0x2f) return undefined
    const bits = bytes.readUInt32LE(21)
    return toBox((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1)
  }
  return undefined
}

/** BMP：`BM` 之后 18..22 / 22..26 是小端 int32 宽 / 高；高为负表示自下而上，取绝对值。 */
function bmpSize(bytes: Buffer): ImageBox | undefined {
  if (bytes.length < 26) return undefined
  if (bytes.readUInt8(0) !== 0x42 || bytes.readUInt8(1) !== 0x4d) return undefined
  return toBox(Math.abs(bytes.readInt32LE(18)), Math.abs(bytes.readInt32LE(22)))
}

/**
 * 从字节里读图片尺寸；认不出返回 `undefined`。
 * 支持 png / jpeg / gif / webp（VP8X、VP8、VP8L）/ bmp。
 * 任何越界、截断、不认识的字节都走 `undefined`，**绝不抛**。
 */
export function imageSize(bytes: Buffer): ImageBox | undefined {
  if (!Buffer.isBuffer(bytes) || bytes.length < 2) return undefined
  try {
    switch (detectFormat(bytes)) {
      case 'png':
        return pngSize(bytes)
      case 'jpeg':
        return jpegSize(bytes)
      case 'gif':
        return gifSize(bytes)
      case 'webp':
        return webpSize(bytes)
      case 'bmp':
        return bmpSize(bytes)
      default:
        return undefined
    }
  } catch {
    return undefined
  }
}

// ---------------------------------------------------------------------------
// PNG 裁切
// ---------------------------------------------------------------------------

interface PngChunk {
  type: string
  data: Buffer
}

let crcTable: Uint32Array | undefined

/** PNG 用的 CRC-32（多项式 0xEDB88320，反射版），覆盖「类型 + 数据」。 */
function crc32(bytes: Buffer): number {
  if (!crcTable) {
    const table = new Uint32Array(256)
    for (let n = 0; n < 256; n += 1) {
      let c = n
      for (let k = 0; k < 8; k += 1) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      table[n] = c >>> 0
    }
    crcTable = table
  }
  const table = crcTable
  let crc = 0xffffffff
  for (const byte of bytes) crc = (crc >>> 8) ^ table[(crc ^ byte) & 0xff]!
  return (crc ^ 0xffffffff) >>> 0
}

/** 拼一个 PNG chunk：长度(4B) + 类型(4B) + 数据 + CRC(4B)。 */
function pngChunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
  const head = Buffer.alloc(4)
  head.writeUInt32BE(data.length, 0)
  const tail = Buffer.alloc(4)
  tail.writeUInt32BE(crc32(body), 0)
  return Buffer.concat([head, body, tail])
}

/** 从 offset 8 开始逐块读，直到 IEND（CRC 不校验，只拿数据）。 */
function readPngChunks(bytes: Buffer): PngChunk[] {
  const chunks: PngChunk[] = []
  let offset = 8
  while (offset + 8 <= bytes.length) {
    const length = bytes.readUInt32BE(offset)
    const type = bytes.toString('latin1', offset + 4, offset + 8)
    const dataStart = offset + 8
    const dataEnd = dataStart + length
    if (dataEnd + 4 > bytes.length) throw new Error(`PNG 数据被截断：chunk「${type}」声明 ${length} 字节但文件不够长`)
    chunks.push({ type, data: bytes.subarray(dataStart, dataEnd) })
    if (type === 'IEND') break
    offset = dataEnd + 4
  }
  return chunks
}

/** PNG 的 Paeth 预测器（filter 4）。 */
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  if (pa <= pb && pa <= pc) return a
  if (pb <= pc) return b
  return c
}

/**
 * 反过滤：把带「每行 1 字节 filter」的原始流还原成紧凑像素（行间无 filter 字节）。
 * filter 0..4 全支持；bpp = 每像素字节数（8 位深下等于通道数）。
 */
function unfilter(raw: Buffer, width: number, height: number, bpp: number): Buffer {
  const rowBytes = width * bpp
  const stride = rowBytes + 1
  if (raw.length < stride * height) {
    throw new Error(`PNG 像素数据不够：要有 ${stride * height} 字节，实际 ${raw.length} 字节`)
  }
  const out = Buffer.alloc(rowBytes * height)
  for (let y = 0; y < height; y += 1) {
    const filter = raw.readUInt8(y * stride)
    const src = y * stride + 1
    const dst = y * rowBytes
    const upRow = dst - rowBytes
    for (let x = 0; x < rowBytes; x += 1) {
      const value = raw.readUInt8(src + x)
      const left = x >= bpp ? out.readUInt8(dst + x - bpp) : 0
      const up = y > 0 ? out.readUInt8(upRow + x) : 0
      const upLeft = y > 0 && x >= bpp ? out.readUInt8(upRow + x - bpp) : 0
      let decoded: number
      switch (filter) {
        case 0: // None
          decoded = value
          break
        case 1: // Sub：加左边
          decoded = value + left
          break
        case 2: // Up：加上面
          decoded = value + up
          break
        case 3: // Average：加 (左 + 上) / 2
          decoded = value + ((left + up) >> 1)
          break
        case 4: // Paeth
          decoded = value + paeth(left, up, upLeft)
          break
        default:
          throw new Error(`PNG 行过滤类型不认识：${filter}（只支持 0..4）`)
      }
      out.writeUInt8(decoded & 0xff, dst + x)
    }
  }
  return out
}

function clampInt(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/**
 * 裁切 PNG：box = `[x1, y1, x2, y2]`（px，半开区间），越界自动 clamp 回图内。
 *
 * 流程：验格式 → 读 IHDR/PLTE/tRNS/IDAT → inflate → 反过滤 → 按 box 搬像素 →
 * 每行补 filter 0 → deflate → 重拼 IHDR/PLTE/tRNS/IDAT/IEND。
 * 调色板（colorType 3）不重映射像素、整张 PLTE 原样保留。
 *
 * 非 PNG、位深不是 8、隔行、调色板缺 PLTE、裁切框落在图外等一律抛中文 Error。
 */
export function cropPng(bytes: Buffer, box: [number, number, number, number]): Buffer {
  const format = detectFormat(bytes)
  if (format !== 'png') throw new Error(`裁切只支持 PNG，收到的是 ${format}`)

  // ---- 1. 读元信息 ----
  const chunks = readPngChunks(bytes)
  const ihdr = chunks.find((chunk) => chunk.type === 'IHDR')
  if (!ihdr || ihdr.data.length < 13) throw new Error('PNG 缺少 IHDR，无法裁切')
  const width = ihdr.data.readUInt32BE(0)
  const height = ihdr.data.readUInt32BE(4)
  const bitDepth = ihdr.data.readUInt8(8)
  const colorType = ihdr.data.readUInt8(9)
  const interlace = ihdr.data.readUInt8(12)
  if (width <= 0 || height <= 0) throw new Error(`PNG 尺寸不合法：${width}x${height}`)
  if (bitDepth !== 8) throw new Error(`裁切只支持 8 位深的 PNG，收到的是 ${bitDepth} 位`)
  const channels = PNG_CHANNELS[colorType]
  if (channels === undefined) throw new Error(`裁切不支持 PNG 颜色类型 ${colorType}（只支持 0/2/3/4/6）`)
  if (interlace !== 0) throw new Error('裁切不支持隔行扫描（interlace=1）的 PNG')

  // ---- 2. 裁切框：先验数字，再 clamp，最后确认非空 ----
  const [bx1, by1, bx2, by2] = box
  for (const value of [bx1, by1, bx2, by2]) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new Error(`裁切框不合法：坐标必须是有限数字，收到「${String(value)}」`)
    }
  }
  const x1 = clampInt(Math.floor(bx1), 0, width)
  const y1 = clampInt(Math.floor(by1), 0, height)
  const x2 = clampInt(Math.floor(bx2), 0, width)
  const y2 = clampInt(Math.floor(by2), 0, height)
  if (x2 <= x1 || y2 <= y1) {
    throw new Error(`裁切框不合法：[${bx1}, ${by1}, ${bx2}, ${by2}] 在图（${width}x${height}）外或宽高为 0`)
  }
  const cropWidth = x2 - x1
  const cropHeight = y2 - y1

  // ---- 3. 解压 + 反过滤 ----
  const idatParts = chunks.filter((chunk) => chunk.type === 'IDAT').map((chunk) => chunk.data)
  if (idatParts.length === 0) throw new Error('PNG 缺少 IDAT，无法裁切')
  const pixels = unfilter(inflateSync(Buffer.concat(idatParts)), width, height, channels)

  // ---- 4. 按行搬像素，统一用 filter 0 重写 ----
  const srcRowBytes = width * channels
  const dstRowBytes = cropWidth * channels
  const reencoded = Buffer.alloc((dstRowBytes + 1) * cropHeight)
  for (let row = 0; row < cropHeight; row += 1) {
    const dstRow = row * (dstRowBytes + 1)
    reencoded.writeUInt8(0, dstRow) // filter 0 = None
    const srcStart = (y1 + row) * srcRowBytes + x1 * channels
    pixels.copy(reencoded, dstRow + 1, srcStart, srcStart + dstRowBytes)
  }

  // ---- 5. 重拼：IHDR（8 位、非隔行）+ 原调色板 + IDAT + IEND ----
  const ihdrData = Buffer.alloc(13)
  ihdrData.writeUInt32BE(cropWidth, 0)
  ihdrData.writeUInt32BE(cropHeight, 4)
  ihdrData.writeUInt8(8, 8) // bitDepth
  ihdrData.writeUInt8(colorType, 9)
  ihdrData.writeUInt8(0, 10) // compression
  ihdrData.writeUInt8(0, 11) // filter method
  ihdrData.writeUInt8(0, 12) // interlace

  // 调色板与原透明度必须留着，否则 colorType 3 的图会变黑白/错色。
  const paletteChunks = chunks
    .filter((chunk) => chunk.type === 'PLTE' || chunk.type === 'tRNS')
    .map((chunk) => pngChunk(chunk.type, chunk.data))
  if (colorType === 3 && paletteChunks.length === 0) throw new Error('PNG 是调色板图（colorType 3）但没有 PLTE')

  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk('IHDR', ihdrData),
    ...paletteChunks,
    pngChunk('IDAT', deflateSync(reencoded)),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}
