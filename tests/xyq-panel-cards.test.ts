/**
 * 2026-12-17：设置页「肥鱼做梦」按工具分类卡片显示（之前生成参数/即梦/通用混在一张卡里，像每种工具交错混在一起）。
 * 判据钉卡片标题 + 字段归属（谁的设置在哪张卡里 + 不再用旧的混杂卡）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// 跑编译后的 dist/tests 时，import.meta.url 在 dist 下；用 cwd（npm test 在仓根跑）定位源码
const src = readFileSync(process.cwd() + '/src/client/xyq-panel.ts', 'utf8')

test('肥鱼做梦设置面板：按工具分类 5 张卡片（通用 / 小云雀 / 即梦画布 / Tripo 3D / OpenBone）', () => {
  const titles = [
    '通用 · 默认通道与调用自由度',
    '小云雀 · 生成图片 / 视频',
    '即梦 · 画布',
    'Tripo 3D · 生成 3D 模型',
    'OpenBone · 2D 骨骼动画',
  ]
  const start = src.indexOf('return h(\'div\',')
  assert.ok(start > 0, '找不到渲染块')
  const body = src.slice(start)
  for (const t of titles) assert.ok(body.includes(t), '缺少卡片：' + t)
  assert.ok(!src.includes("children: '生成参数与预算'"), '旧的混杂卡片「生成参数与预算」要撤掉')
  const at = (s: string): number => { const i = body.indexOf(s); assert.ok(i >= 0, '缺字段/标题：' + s); return i }
  const iGeneral = at('通用 · 默认通道与调用自由度')
  const iXyq = at('小云雀 · 生成图片 / 视频')
  const iJimeng = at('即梦 · 画布')
  const iTripo = at('Tripo 3D · 生成 3D 模型')
  const iOb = at('OpenBone · 2D 骨骼动画')
  assert.ok(iGeneral < iXyq && iXyq < iJimeng && iJimeng < iTripo && iTripo < iOb, '卡片顺序：通用 → 小云雀 → 即梦 → Tripo → OpenBone')
  const inCard = (s: string, lo: number, hi: number, why: string): void => { const i = at(s); assert.ok(i > lo && i < hi, why) }
  inCard('默认通道', iGeneral, iXyq, '默认通道归通用卡')
  inCard('调用自由度', iGeneral, iXyq, '调用自由度归通用卡')
  inCard('Access Key（', iXyq, iJimeng, 'Access Key 归小云雀卡')
  inCard('默认视频模型（key）', iXyq, iJimeng, '默认模型归小云雀卡')
  inCard('单会话图片上限（0 = 不限）', iXyq, iJimeng, '预算归小云雀卡')
  inCard("children: '画布积分上限'", iJimeng, iTripo, '画布积分上限归即梦卡')
  inCard('（这个账号下还没有画布）', iJimeng, iTripo, '画布列表归即梦卡')
  inCard('图生 3D：参考图路径（一行一个）', iTripo, iOb, '图生 3D 入口归 Tripo 卡')
  inCard('导出：.obone 文件路径', iOb, body.length, '导出入口归 OpenBone 卡')
  // 每张卡片都由 toolCard(key, title, hint, children) 构建，旧内联卡片结构不再出现
  for (const key of ['general', 'xyq', 'jimeng', 'tripo', 'openbone']) assert.ok(body.includes("toolCard('" + key + "'"), '缺 toolCard(' + key + ')')
})