/**
 * OpenBone 通道（0.17.0）。
 *
 * 钉三件事：
 *   1. 输出解析按 `wrote <path>` / `error: <msg>` 行前缀（CLI 不是 JSON）；
 *   2. 没装 CLI 时给的是「怎么装」而不是瞎跑；
 *   3. 格式白名单挡住乱传（CLI 自己也会报，但本地先挡更省事）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { wrotePaths, openboneError } from '../src/xyq/openbone/cli.js'
import { createOpenBoneService } from '../src/xyq/openbone/service.js'

test('OpenBone：wrote 行能捞出来（相对路径原样）', () => {
  const out = 'model: hero.obone\nwrote build/hero.json (0.8 KB)\nwrote build/hero.atlas (2.1 KB)'
  assert.deepEqual(wrotePaths(out), ['build/hero.json (0.8 KB)', 'build/hero.atlas (2.1 KB)'])
})

test('OpenBone：error 行优先于其它文本', () => {
  assert.equal(openboneError({ code: 1, stdout: 'noise\nerror: Not an OpenBone document\nmore', stderr: '' } as never), 'Not an OpenBone document')
})

test('OpenBone：没有 error 行时退回末尾文本', () => {
  const why = openboneError({ code: 1, stdout: '', stderr: 'ENOENT: no such file' } as never)
  assert.match(why, /ENOENT/)
})

test('OpenBone：没装 CLI 时给出安装提示，不瞎跑', async () => {
  const service = createOpenBoneService({
    run: async () => ({ code: 0, stdout: '', stderr: '', timedOut: false }),
    outDir: 'C:/tmp/ob',
    locate: () => undefined,
  })
  const probe = await service.probe()
  assert.equal(probe.available, false)
  assert.match(String(probe.hint), /npm i -g @openbone\/cli/)
  const result = await service.validate('C:/x.obone')
  assert.equal(result.ok, false)
  assert.match(String(result.message), /没找到 openbone/)
})

test('OpenBone：不支持的导出格式被本地拦下', async () => {
  const service = createOpenBoneService({
    run: async () => ({ code: 0, stdout: '', stderr: '', timedOut: false }),
    outDir: 'C:/tmp/ob',
    locate: () => 'C:/npm/openbone.cmd',
  })
  const result = await service.export({ input: 'C:/x.obone', format: 'exe' })
  assert.equal(result.ok, false)
  assert.match(String(result.message), /不支持的格式/)
})

test('OpenBone：扩展名不在白名单的输入被拦', async () => {
  const service = createOpenBoneService({
    run: async () => ({ code: 0, stdout: '', stderr: '', timedOut: false }),
    outDir: 'C:/tmp/ob',
    locate: () => 'C:/npm/openbone.cmd',
  })
  const result = await service.validate('C:/evil.exe')
  assert.equal(result.ok, false)
  assert.match(String(result.message), /只接受/)
})