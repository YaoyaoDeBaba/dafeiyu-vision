/**
 * 图生 3D 的分发规则（0.16.0）。
 *
 * 为什么钉这条：CLI 的 make 按**位置参数是不是图片**自己决定走 image-to-model 还是
 * multiview-to-model，而视角顺序靠文件名认。一旦我们把「只取第一张」写回去，多视图就静默
 * 退化成单图——不报错、结果却差一截，所以必须有判据按住。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createTripoService } from '../src/xyq/tripo/service.js'

type Served = { argv: string[] }

function serviceRecorder() {
  const served: Served[] = []
  const service = createTripoService({
    run: async (args: string[]) => {
      served.push({ argv: args })
      // 让 probe() 认为 CLI 在：locate 走 exists 探测，这里直接回一个假路径
      return { code: 0, stdout: '{"task_id":"t1","status":"success","output":{}}', stderr: '' }
    },
    log: () => undefined,
    outDir: 'C:/tmp/tripo-test',
    locate: () => 'tripo',
  } as never)
  return { service, served }
}

test('Tripo：一张图走 image-to-model（图片在 argv 里）', async () => {
  const { service, served } = serviceRecorder()
  await service.generateModel({ prompt: '', images: ['C:/img/front.png'] })
  const argv = served.at(-1)!.argv.join(' ')
  assert.ok(argv.includes('C:/img/front.png'), '图片路径必须进 argv：' + argv)
})

test('Tripo：四张图全部进 argv（多视图不能退化成单图）', async () => {
  const { service, served } = serviceRecorder()
  const images = ['C:/img/front.png', 'C:/img/left.png', 'C:/img/back.png', 'C:/img/right.png']
  await service.generateModel({ prompt: '', images })
  const argv = served.at(-1)!.argv.join(' ')
  for (const one of images) assert.ok(argv.includes(one), `${one} 必须进 argv：${argv}`)
})

test('Tripo：图生 3D 允许空提示词（不吃 prompt）', async () => {
  const { service } = serviceRecorder()
  const result = await service.generateModel({ prompt: '', images: ['C:/img/front.png'] })
  assert.notEqual(result.ok, false, '空 prompt + 有图不该被本地拦下')
})

test('Tripo：没图也没提示词才拦', async () => {
  const { service } = serviceRecorder()
  const result = await service.generateModel({ prompt: '   ' })
  assert.equal(result.ok, false)
  assert.match(String(result.message), /提示词|参考图/)
})
