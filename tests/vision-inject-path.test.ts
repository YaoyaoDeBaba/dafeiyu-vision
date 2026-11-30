/**
 * vision-inject-path.test —— 钉住「面板注入」那条路不做格式化（0.14.0 破坏性变更的护栏）。
 *
 * 背景：`recognize_image` 的默认档从「纯文本」翻成「结构化 JSON」。
 * 面板那条「发到当前会话」的注入文案是 `【图片识别】\n<文本>`，它走的是**路由**（`/vision/recognize` →
 * `service.recognize`），**不经过工具层**——所以默认档翻转**不许**影响这条路径一个字。
 *
 * 这里直接喂一个假 service 给路由处理器，断言返回的就是**原文**（不是 JSON、不加任何包装）。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { visionRecognizeHandler, VISION_RECOGNIZE_ROUTE } from '../src/vision/routes.js'

const RAW_TEXT = '【图片识别】\n这是一个对话框，标题写着「你好」，右下角有确定按钮。'

function fakeRequest(payload: unknown) {
  // 只实现 handler 真正用到的三样：on('data'|'end')、method、headers
  const emitter = new EventEmitter() as EventEmitter & Record<string, unknown>
  emitter.method = 'POST'
  emitter.url = VISION_RECOGNIZE_ROUTE
  emitter.headers = { host: '127.0.0.1:49843', 'content-type': 'application/json' }
  emitter.destroy = () => undefined
  setTimeout(() => {
    emitter.emit('data', Buffer.from(JSON.stringify(payload), 'utf8'))
    emitter.emit('end')
  }, 0)
  return emitter
}

function fakeResponse() {
  const captured: { status?: number; body?: unknown } = {}
  return {
    captured,
    setHeader: () => undefined,
    writeHead: (status: number) => {
      captured.status = status
    },
    end: (payload: string) => {
      captured.body = JSON.parse(payload) as unknown
    },
  }
}

test('面板注入路径：路由原样返回 service.recognize 的文本（不因默认档翻成 JSON 而改变）', async () => {
  const calls: Array<Record<string, unknown>> = []
  const handler = visionRecognizeHandler({
    service: {
      recognize: async (input: Record<string, unknown>) => {
        calls.push(input)
        return RAW_TEXT
      },
    } as never,
    log: () => {},
  } as never)

  const response = fakeResponse()
  await handler(fakeRequest({ imageBase64: Buffer.from('fake').toString('base64'), mime: 'image/png' }) as never, response as never)

  assert.equal(response.captured.status, 200)
  const body = response.captured.body as { ok: boolean; text: string }
  assert.equal(body.ok, true)
  assert.equal(body.text, RAW_TEXT, '路由必须原样回文本，不许包成 JSON 结构')
  assert.equal(calls.length, 1, '应该只调一次 service.recognize')
})
