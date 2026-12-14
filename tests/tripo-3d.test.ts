/**
 * tripo-3d.test —— Tripo 3D 通道的判据（0.12.0，2026-12-14）。
 *
 * 钉住：通道定位（PATH/环境变量）、退出码翻译（4 积分不足 / 3 认证 / 6 任务失败或超时）、
 * `--json` 末行解析、产物绝对路径收集、generateModel/process/task/balance 的 argv 形状，
 * 以及**生图/生视频工具的 channel 枚举不许出现 tripo**（两条通道集合必须分开）。
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { createTripoService } from '../src/xyq/tripo/service.js'
import { collectFiles, } from '../src/xyq/tripo/service.js'
import { exitCodeReason, lastJsonLine, locateTripoCli } from '../src/xyq/tripo/cli.js'
import { XYQ_CHANNEL_IDS, TRIO_CHANNEL_IDS } from '../src/xyq/channel.js'

function fakeRun(script: Array<{ code: number; stdout: string; stderr?: string; timedOut?: boolean }>) {
  const calls: Array<{ args: string[]; env: Record<string, string> }> = []
  let index = 0
  const run = async (args: string[], options: { env: Record<string, string> }) => {
    calls.push({ args, env: options.env })
    const step = script[Math.min(index, script.length - 1)]!
    index += 1
    return { code: step.code, stdout: step.stdout, stderr: step.stderr ?? '', timedOut: step.timedOut === true }
  }
  return { run, calls }
}

test('定位：TRIPO_CLI_PATH 优先，其次 PATH 里的 tripo.cmd', () => {
  const found = locateTripoCli({ env: { PATH: 'C:\\bin', TRIPO_CLI_PATH: 'D:\\custom\\tripo.cmd' }, platform: 'win32', exists: (f) => f === 'D:\\custom\\tripo.cmd' })
  assert.equal(found, 'D:\\custom\\tripo.cmd')
  const viaPath = locateTripoCli({ env: { PATH: 'C:\\bin' }, platform: 'win32', exists: (f) => f.endsWith('tripo.cmd') })
  assert.ok(String(viaPath).endsWith('tripo.cmd'))
  assert.equal(locateTripoCli({ env: { PATH: 'C:\\bin' }, platform: 'win32', exists: () => false }), undefined)
})

test('退出码翻译：4 必须说「积分不足」而不是笼统失败；6 要提到超时可能仍在跑', () => {
  assert.equal(exitCodeReason(4), '积分不足')
  assert.equal(exitCodeReason(3).startsWith('认证错误'), true)
  assert.ok(exitCodeReason(6).includes('等待超时'))
  assert.equal(exitCodeReason(0), '成功')
})

test('末行解析：只取最后一行能解析的 JSON（stderr 进度不混进来）', () => {
  const stdout = 'progress...\n{"a":1}\n{"task_id":"t-9","status":"success"}\n'
  assert.deepEqual(lastJsonLine(stdout), { task_id: 't-9', status: 'success' })
  assert.equal(lastJsonLine('no json here'), undefined)
})

test('产物收集：认得 glb/fbx/stl 等 3D 扩展名，不把普通字符串当文件', () => {
  const files = collectFiles({ data: { model: { url: 'D:\\out\\a.glb' }, list: ['x.txt', 'b.fbx'] }, ok: true })
  assert.deepEqual(files.sort(), ['D:\\out\\a.glb', 'b.fbx'])
})

test('argv：make 带 --json --no-open --yes -o；图生走图片路径；dry-run 只在 plan 时加', async () => {
  const { run, calls } = fakeRun([{ code: 0, stdout: JSON.stringify({ task_id: 't1', files: ['C:\\o\\m.glb'] }) }])
  const svc = createTripoService({ run: run as never, locate: () => 'C:\\npm\\tripo.cmd', outDir: 'C:\\out' })
  const plan = await svc.generateModel({ prompt: '一只鲸鱼', dryRun: true })
  assert.equal(plan.ok, true)
  const args = calls[0]!.args.slice(1)
  assert.equal(args[0], 'make')
  assert.ok(args.includes('--dry-run'))
  assert.ok(args.includes('--json') && args.includes('--no-open') && args.includes('--yes'))
  assert.ok(args.includes('-o'))
  await svc.generateModel({ prompt: 'x', images: ['C:\\in\\ref.png'], model: 'H3.5', then: 'texture,rig' })
  const second = calls[1]!.args.slice(1)
  assert.equal(second[1], 'C:\\in\\ref.png', '图生：图片作位置参数')
  assert.ok(second.includes('--model') && second.includes('H3.5'))
  assert.ok(second.includes('--then'))
  assert.equal(second.includes('--dry-run'), false)
})

test('失败：积分不足（exit 4）翻译成人话并带原始 error 文本', async () => {
  const { run } = fakeRun([{ code: 4, stdout: JSON.stringify({ error: 'insufficient credits' }) }])
  const svc = createTripoService({ run: run as never, locate: () => 'tripo', outDir: 'C:\\out' })
  const result = await svc.generateModel({ prompt: 'x' })
  assert.equal(result.ok, false)
  assert.ok(String(result.message).includes('积分不足'), String(result.message))
  assert.ok(String(result.message).includes('insufficient credits'))
})

test('未登录（exit 3）失败文案要带登录命令', async () => {
  const { run } = fakeRun([{ code: 3, stdout: JSON.stringify({ error: 'no API key configured' }) }])
  const svc = createTripoService({ run: run as never, locate: () => 'tripo', outDir: 'C:\\out' })
  const result = await svc.generateModel({ prompt: 'x' })
  assert.equal(result.ok, false)
  assert.ok(String(result.message).includes('tripo login --region cn'), String(result.message))
})

test('preflight：没装 CLI 时不偷偷装（autoInstall 缺省 false）', async () => {
  const { run, calls } = fakeRun([{ code: 0, stdout: '{}' }])
  const svc = createTripoService({ run: run as never, locate: () => undefined, outDir: 'C:\\out' })
  const state = await svc.preflight!({ autoInstall: false, autoLogin: false })
  assert.equal(state.ok, false)
  assert.equal(calls.length, 0, '不该跑任何命令')
  assert.ok(('message' in state ? state.message : '').includes('tripo-cli'))
})

test('preflight：whoami exit 3 ⇒ 未登录（needsUser）', async () => {
  const { run } = fakeRun([{ code: 3, stdout: JSON.stringify({ error: 'no API key configured' }) }])
  const svc = createTripoService({ run: run as never, locate: () => 'tripo', outDir: 'C:\\out' })
  const state = await svc.preflight!({ autoInstall: false, autoLogin: false })
  assert.equal(state.ok, false)
  assert.equal((state as { needsUser?: boolean }).needsUser, true)
})

test('通道集合分离：生图/生视频通道不许出现 tripo', () => {
  assert.deepEqual([...XYQ_CHANNEL_IDS], ['xyq', 'jimeng'])
  assert.deepEqual([...TRIO_CHANNEL_IDS], ['tripo'])
})