/**
 * Windows 上不能直接 spawn `.cmd`（Node 18.20.2+ 报 spawn EINVAL）。
 *
 * 2026-12-15 现场：设置页 / 悬浮面板点「刷新余额」「登录」全 500，日志 `spawn EINVAL`。
 * npm 全局装的 tripo / 云雀 / 即梦 在 Windows 下都是 .cmd shim，所以这条必须钉住。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnArgsFor } from '../src/xyq/cli.js'

test('Windows：.cmd 改用 cmd.exe /c 启动（不能直接 spawn）', () => {
  const got = spawnArgsFor('C:/npm/tripo.cmd', ['balance', '--json'], 'win32')
  assert.match(String(got.command), /cmd\.exe/i)
  assert.deepEqual(got.argv.slice(0, 3), ['/d', '/s', '/c'])
  assert.equal(got.argv[3], 'C:/npm/tripo.cmd')
  assert.deepEqual(got.argv.slice(4), ['balance', '--json'])
})

test('Windows：.bat 同样走 cmd.exe', () => {
  const got = spawnArgsFor('D:/x/run.BAT', ['a'], 'win32')
  assert.match(String(got.command), /cmd\.exe/i)
})

test('Windows：真 exe 不包 shell（避免多一层引号）', () => {
  const got = spawnArgsFor('C:/npm/tripo.exe', ['balance'], 'win32')
  assert.equal(got.command, 'C:/npm/tripo.exe')
  assert.deepEqual(got.argv, ['balance'])
})

test('非 Windows：原样 spawn', () => {
  const got = spawnArgsFor('/usr/local/bin/tripo', ['balance'], 'darwin')
  assert.equal(got.command, '/usr/local/bin/tripo')
  assert.deepEqual(got.argv, ['balance'])
})
