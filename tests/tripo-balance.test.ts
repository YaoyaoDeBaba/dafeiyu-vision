/**
 * Tripo 余额解析（2026-12-15 现场回归）。
 *
 * CLI 实际回的是 `{"balance":360,...}`——**数字** 360。
 * 原 pickString 只认 string，于是路由回 ok:true + totalRemain:null，界面显示「剩余积分：未知」。
 * 这条判据钉住：数字型余额必须能取出来。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createTripoService } from '../src/xyq/tripo/service.js'

function serviceReturning(balanceJson: string) {
  return createTripoService({
    run: async () => ({ code: 0, stdout: balanceJson, stderr: '' }),
    log: () => undefined,
    outDir: 'C:/tmp/tripo-test',
    locate: () => 'C:/npm/tripo.cmd',
  } as never)
}

test('Tripo 余额：数字型 balance 必须能解析出来', async () => {
  const service = serviceReturning('{"balance":360,"currency":"CNY","frozen":0,"balance_amount":"25.20","frozen_amount":"0.00"}')
  const result = await service.balance()
  assert.equal(result.ok, true)
  assert.equal(result.totalRemain, '360', '数字 360 要变成 "360"，不能是 null')
})

test('Tripo 余额：字符串型也照旧支持', async () => {
  const service = serviceReturning('{"balance":"420"}')
  const result = await service.balance()
  assert.equal(result.totalRemain, '420')
})

test('Tripo 余额：字段缺失时不编造', async () => {
  const service = serviceReturning('{"currency":"CNY"}')
  const result = await service.balance()
  assert.equal(result.ok, true)
  assert.equal(result.totalRemain, undefined)
})
