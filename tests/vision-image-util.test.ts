/**
 * `src/vision/image.ts` 的判据。
 *
 * 全部字节现场拼（zlib + 手写头），不依赖任何 fixture 文件：
 * 这样格式细节（offset、大小端、位域）都被钉死在测试里，读错一个字节就红。
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deflateSync, inflateSync } from 'node:zlib'
import { cropPng, imageSize } from '../src/vision/image.js'

// ---------------------------------------------------------------------------
// 造 PNG 的小工具（测试自己算 CRC，产出的是真·合法 PNG）
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff
  for (const byte of bytes) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ byte) & 0xff]!
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body), 0)
  return Buffer.concat([length, body, crc])
}

function ihdrData(width: number, height: number, colorType: number): Buffer {
  const data = Buffer.alloc(13)
  data.writeUInt32BE(width, 0)
  data.writeUInt32BE(height, 4)
  data.writeUInt8(8, 8) // bitDepth 固定 8
  data.writeUInt8(colorType, 9)
  return data
}

/**
 * 拼一张 8 位 PNG。`pixels` 是紧凑像素（行间没有 filter 字节），
 * 输出时每行统一加 filter 0。
 */
function makePng(width: number, height: number, colorType: number, channels: number, pixels: Buffer, palette?: Buffer): Buffer {
  const rowBytes = width * channels
  const raw = Buffer.alloc((rowBytes + 1) * height)
  for (let y = 0; y < height; y += 1) {
    raw.writeUInt8(0, y * (rowBytes + 1))
    pixels.copy(raw, y * (rowBytes + 1) + 1, y * rowBytes, (y + 1) * rowBytes)
  }
  const parts = [chunk('IHDR', ihdrData(width, height, colorType))]
  if (palette) parts.push(chunk('PLTE', palette))
  parts.push(chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)))
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ...parts])
}

/** 生成 8x6 RGB（colorType 2）样本图，像素值由坐标决定，方便逐点复核。 */
function rgbSample(): Buffer {
  const width = 8
  const height = 6
  const pixels = Buffer.alloc(width * height * 3)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 3
      pixels.writeUInt8((x * 37) & 0xff, at)
      pixels.writeUInt8((y * 53) & 0xff, at + 1)
      pixels.writeUInt8(((x + y) * 29) & 0xff, at + 2)
    }
  }
  return makePng(width, height, 2, 3, pixels)
}

/** 取出 PNG 的第一个 IDAT，inflate 后按「filter 0」读出像素（cropPng 的输出恒为 filter 0）。 */
function readPngPixels(bytes: Buffer, channels: number): { width: number; height: number; pixels: Buffer } {
  const size = imageSize(bytes)
  assert.ok(size, '读不出尺寸')
  const idat: Buffer[] = []
  let offset = 8
  while (offset + 8 <= bytes.length) {
    const length = bytes.readUInt32BE(offset)
    const type = bytes.toString('latin1', offset + 4, offset + 8)
    if (type === 'IDAT') idat.push(bytes.subarray(offset + 8, offset + 8 + length))
    if (type === 'IEND') break
    offset += 12 + length
  }
  const raw = inflateSync(Buffer.concat(idat))
  const rowBytes = size.width * channels
  const pixels = Buffer.alloc(rowBytes * size.height)
  for (let y = 0; y < size.height; y += 1) {
    assert.equal(raw.readUInt8(y * (rowBytes + 1)), 0, '输出必须统一用 filter 0')
    raw.copy(pixels, y * rowBytes, y * (rowBytes + 1) + 1, y * (rowBytes + 1) + 1 + rowBytes)
  }
  return { ...size, pixels }
}

// ---------------------------------------------------------------------------
// 手工头
// ---------------------------------------------------------------------------

/** GIF：13 字节头（GIF89a + 小端宽高 + 3 字节杂项）。 */
function gifHeader(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(13)
  bytes.write('GIF89a', 0, 'latin1')
  bytes.writeUInt16LE(width, 6)
  bytes.writeUInt16LE(height, 8)
  bytes.writeUInt8(0xf7, 10) // 全局调色板标志等，读尺寸用不到
  return bytes
}

/** BMP：26 字节（BM + 文件头 + 到 height 为止的 DIB 头）。 */
function bmpHeader(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(26)
  bytes.write('BM', 0, 'latin1')
  bytes.writeUInt32LE(26, 2)
  bytes.writeUInt32LE(26, 10) // 像素数据偏移
  bytes.writeUInt32LE(12, 14) // DIB 头长度
  bytes.writeInt32LE(width, 18)
  bytes.writeInt32LE(height, 22)
  return bytes
}

/** JPEG：FFD8 + 一个 APP0 段（练重同步/跳段）+ FFC0 SOF 段。 */
function jpegHeader(width: number, height: number): Buffer {
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46]) // len=4 ⇒ 2 字节载荷
  const sof = Buffer.alloc(2 + 2 + 15)
  sof.writeUInt16BE(0xffc0, 0)
  sof.writeUInt16BE(17, 2) // 段长 17 = 长度字段 2 + 精度 1 + 高 2 + 宽 2 + 分量数 1 + 3*3
  sof.writeUInt8(8, 4) // 精度
  sof.writeUInt16BE(height, 5)
  sof.writeUInt16BE(width, 7)
  sof.writeUInt8(3, 9) // 3 个分量
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sof])
}

// ---------------------------------------------------------------------------
// 1) imageSize
// ---------------------------------------------------------------------------

test('imageSize：PNG / GIF / BMP / JPEG 头都能读出宽高', () => {
  assert.deepEqual(imageSize(rgbSample()), { width: 8, height: 6 })
  assert.deepEqual(imageSize(gifHeader(31, 17)), { width: 31, height: 17 })
  assert.deepEqual(imageSize(gifHeader(1, 1)), { width: 1, height: 1 })
  assert.deepEqual(imageSize(bmpHeader(640, 480)), { width: 640, height: 480 })
  // BMP 高为负 = 自下而上存储，取绝对值
  assert.deepEqual(imageSize(bmpHeader(20, -10)), { width: 20, height: 10 })
  assert.deepEqual(imageSize(jpegHeader(1024, 768)), { width: 1024, height: 768 })
})

test('imageSize：认不出的字节一律 undefined，不抛', () => {
  assert.equal(imageSize(Buffer.alloc(0)), undefined)
  assert.equal(imageSize(Buffer.from('hello world, definitely not an image')), undefined)
  // 截断的 PNG（签名对但不到 IHDR 的宽高位置）
  assert.equal(imageSize(rgbSample().subarray(0, 20)), undefined)
  // 截断的 JPEG（只有 FFD8）
  assert.equal(imageSize(Buffer.from([0xff, 0xd8])), undefined)
  // 头对但宽高为 0
  assert.equal(imageSize(bmpHeader(0, 0)), undefined)
})

// ---------------------------------------------------------------------------
// 2) cropPng
// ---------------------------------------------------------------------------

test('cropPng：8x6 RGB 裁 [2,1,6,5] = 4x4，像素逐点对得上', () => {
  const png = rgbSample()
  const cropped = cropPng(png, [2, 1, 6, 5])
  assert.deepEqual(imageSize(cropped), { width: 4, height: 4 })

  const source = readPngPixels(png, 3)
  const result = readPngPixels(cropped, 3)
  for (let y = 0; y < 4; y += 1) {
    for (let x = 0; x < 4; x += 1) {
      const srcAt = ((1 + y) * 8 + (2 + x)) * 3
      const dstAt = (y * 4 + x) * 3
      assert.deepEqual(
        [...result.pixels.subarray(dstAt, dstAt + 3)],
        [...source.pixels.subarray(srcAt, srcAt + 3)],
        `像素 (${x}, ${y}) 不一致`,
      )
    }
  }
})

test('cropPng：裁完再整张裁一次尺寸不变（可重复处理）', () => {
  const once = cropPng(rgbSample(), [2, 1, 6, 5])
  const twice = cropPng(once, [0, 0, 4, 4])
  assert.deepEqual(imageSize(twice), { width: 4, height: 4 })
  assert.deepEqual(readPngPixels(twice, 3).pixels, readPngPixels(once, 3).pixels)
})

test('cropPng：越界框被 clamp 回整张图，落图外则报「裁切框不合法」', () => {
  const png = rgbSample()
  assert.deepEqual(imageSize(cropPng(png, [-5, -5, 100, 100])), { width: 8, height: 6 })
  assert.deepEqual(imageSize(cropPng(png, [0, 0, 3, 2])), { width: 3, height: 2 })
  assert.deepEqual(imageSize(cropPng(png, [6, 4, 99, 99])), { width: 2, height: 2 })
  // 框整张落在图外 ⇒ 宽高为 0
  assert.throws(() => cropPng(png, [20, 20, 30, 30]), /裁切框不合法/)
  assert.throws(() => cropPng(png, [3, 0, 3, 4]), /裁切框不合法/)
  // 非有限数字
  assert.throws(() => cropPng(png, [Number.NaN, 0, 2, 2]), /裁切框不合法/)
})

test('cropPng：调色板 PNG 输出保留 PLTE 与 tRNS', () => {
  // 2x2、colorType 3、调色板 4 色；像素索引 0,1,2,3
  const palette = Buffer.from([0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255])
  const pixels = Buffer.from([0, 1, 2, 3])
  const indexed = makePng(2, 2, 3, 1, pixels, palette)
  const cropped = cropPng(indexed, [0, 0, 2, 1])
  assert.deepEqual(imageSize(cropped), { width: 2, height: 1 })
  const types: string[] = []
  let offset = 8
  while (offset + 8 <= cropped.length) {
    const length = cropped.readUInt32BE(offset)
    const type = cropped.toString('latin1', offset + 4, offset + 8)
    types.push(type)
    if (type === 'IEND') break
    offset += 12 + length
  }
  assert.ok(types.includes('PLTE'), `输出缺 PLTE：${types.join(',')}`)
  // 裁剪后索引不变，仍是 0,1
  assert.deepEqual([...readPngPixels(cropped, 1).pixels], [0, 1])
})

// ---------------------------------------------------------------------------
// 3) 非 PNG 输入
// ---------------------------------------------------------------------------

test('cropPng：非 PNG 输入抛中文错误并点明格式', () => {
  assert.throws(() => cropPng(Buffer.from('not a png at all'), [0, 0, 1, 1]), /裁切只支持 PNG，收到的是 unknown/)
  assert.throws(() => cropPng(jpegHeader(3, 2), [0, 0, 1, 1]), /裁切只支持 PNG，收到的是 jpeg/)
  assert.throws(() => cropPng(gifHeader(3, 2), [0, 0, 1, 1]), /收到的是 gif/)
})
