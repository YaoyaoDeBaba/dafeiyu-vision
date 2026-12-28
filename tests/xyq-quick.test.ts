import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// 悬浮「肥鱼做梦」面板的即梦通道回归（2026-12-28）：
// 1) 图片模型 key ≠ 显示名，别把 name 当 key 提交；
// 2) 模型参数要带 channel，否则即梦模型去问小云雀 CLI；
// 3) 即梦 /generate 是同步返回（mode:'sync' + files），不能当云雀去等 threadId/runId。
const source = readFileSync(fileURLToPath(new URL('../../src/client/xyq-quick.ts', import.meta.url)), 'utf8')

test('即梦图片模型提交用 key，display name 只用于展示', () => {
  assert.match(source, /key: typeof row\.key === 'string' && row\.key !== '' \? row\.key : row\.name, name: row\.name/, '图片模型必须优先用 row.key（即梦的 gpt_image_2_6_sunburst），小云雀没有 key 时才回落 name')
})

test('模型参数请求带当前通道', () => {
  assert.match(source, /\/describe\?name=\$\{encodeURIComponent\(option\.key\)\}&type=\$\{option\.type\}&channel=\$\{mediaChannel\(\)\}/, 'describe 不带 channel 会永远问小云雀，即梦模型拿不到比例/分辨率')
})

test('即梦同步生成结果直接渲染 files，不等 threadId/runId', () => {
  assert.match(source, /answer\.mode === 'sync'/, '必须识别同步返回')
  assert.match(source, /appendResultFiles\(syncFiles\)/, '同步返回的 files 要直接渲染到结果区')
})
