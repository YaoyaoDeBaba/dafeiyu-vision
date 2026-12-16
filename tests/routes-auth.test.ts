/**
 * routes-auth.test —— 浏览器直连的路由必须显式声明 `auth: 'anonymous'`。
 *
 * 背景：DSH 0.3.0 的 `@deepseek-ai/dsh-host-webserver` 给 `register` 加了准入
 * `auth: 'anonymous' | 'required' | 'deny'`，**缺省 required**；没有准入 peer 时
 * required 直接 401/503。设置页的两个分栏（肥鱼识图 / 鲸鱼做梦）都在浏览器里
 * 直取这些回环路由，全部要 anonymous，否则表现为「Failed to fetch」+ 分栏空白。
 *
 * 两道判据：
 * 1. 静态：源码里每条 webServer 注册调用都写了 auth（扫描器断了会因条数不足报错）；
 * 2. 运行期：把假 webServer 收到的注册项全捞出来，逐条断言 auth === 'anonymous'。
 * 准入只是第一层；真正的防线在 handler 里（rejected() = hostIsLoopback +
 * originIsLoopbackOrAbsent，再叠 CORS/preflight）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { registerVisionRoutes } from '../src/vision/routes.js'
import {
  VISION_CONFIG_ROUTE,
  VISION_MODELS_ROUTE,
  VISION_RECOGNIZE_ROUTE,
  VISION_WEB_LOGIN_ROUTE,
  VISION_WEB_STATUS_ROUTE,
  VISION_WEB_ASK_ROUTE,
} from '../src/vision/routes.js'
import { startXyq } from '../src/xyq/start.js'
import {
  XYQ_BALANCE_ROUTE,
  XYQ_CONFIG_ROUTE,
  XYQ_DESCRIBE_ROUTE,
  XYQ_FILE_ROUTE,
  XYQ_GENERATE_ROUTE,
  XYQ_MODELS_ROUTE,
  XYQ_RESULT_ROUTE,
  XYQ_STATUS_ROUTE,
  XYQ_TRIPO_ROUTE,
  XYQ_TRIPO_GENERATE_ROUTE,
  XYQ_OPENBONE_ROUTE,
} from '../src/xyq/routes.js'

interface RegisteredRoute {
  kind: string
  path: string
  auth?: string
  handler: unknown
}

function fakeWebServer(routes: RegisteredRoute[]) {
  return {
    register(route: RegisteredRoute) {
      routes.push(route)
      return () => undefined
    },
  }
}

function assertAllAnonymous(routes: RegisteredRoute[], expected: string[], where: string): void {
  assert.deepEqual(
    routes.map((route) => route.path).sort(),
    [...expected].sort(),
    `${where}：路由清单要和这份表一致（漏挂/多挂都在这里炸）`,
  )
  for (const route of routes) {
    assert.equal(route.kind, 'exact', `${where}：${route.path} 应该是 exact`)
    assert.equal(
      route.auth,
      'anonymous',
      `${where}：${route.path} 必须显式 auth: 'anonymous'（缺省 required 会被 401/503 挡掉）`,
    )
    assert.equal(typeof route.handler, 'function', `${where}：${route.path} 要带 handler`)
  }
}

test('识图：六条设置页路由都声明 auth: anonymous', () => {
  const routes: RegisteredRoute[] = []
  const off = registerVisionRoutes(fakeWebServer(routes) as never, {
    service: {} as never,
    log: () => undefined,
  })
  try {
    assertAllAnonymous(
      routes,
      [
        VISION_CONFIG_ROUTE,
        VISION_RECOGNIZE_ROUTE,
        VISION_MODELS_ROUTE,
        VISION_WEB_STATUS_ROUTE,
        VISION_WEB_LOGIN_ROUTE,
        // 2026-12-16 补：豆包纯文本问答（selfloop 顾问段在用），加路由时漏登记了
        VISION_WEB_ASK_ROUTE,
      ],
      '识图',
    )
  } finally {
    off()
  }
})

test('鲸鱼做梦：十一条设置页路由都声明 auth: anonymous', () => {
  const home = mkdtempSync(path.join(tmpdir(), 'dafeiyu-xyq-auth-'))
  const routes: RegisteredRoute[] = []
  const handle = startXyq(
    {
      get<T>(name: string, optional: true): T | undefined {
        if (name === 'webServer' && optional) return fakeWebServer(routes) as T
        return undefined
      },
      inject() {
        return () => undefined
      },
    } as never,
    {
      dshHome: home,
      log: () => undefined,
      // 即梦只探一次：给它一个"不可用"的假通道，免得测试去 spawn 真 CLI。
      jimengChannel: {
        id: 'jimeng',
        label: '即梦',
        probe: async () => ({ id: 'jimeng', label: '即梦', available: false, reason: '测试桩' }),
        generateImage: async () => ({ ok: false, message: '测试桩' }),
        generateVideo: async () => ({ ok: false, message: '测试桩' }),
        balance: async () => ({ ok: false, message: '测试桩' }),
        models: async () => ({ ok: false, message: '测试桩' }),
      } as never,
    },
  )
  try {
    assert.equal(handle.probe.routes, 'registered', '路由要挂上（挂不上这条判据就空转）')
    assertAllAnonymous(
      routes,
      [
        XYQ_CONFIG_ROUTE,
        XYQ_STATUS_ROUTE,
        XYQ_BALANCE_ROUTE,
        XYQ_MODELS_ROUTE,
        XYQ_DESCRIBE_ROUTE,
        XYQ_GENERATE_ROUTE,
        XYQ_RESULT_ROUTE,
        XYQ_FILE_ROUTE,
        // 0.16.0 Tripo 3D：GET 查状态/余额、POST 装/登录、POST 生成长任务
        XYQ_TRIPO_ROUTE,
        XYQ_TRIPO_GENERATE_ROUTE,
        // 0.17.0 OpenBone 2D 骨骼动画（GET 状态 / POST 导出渲染）
        XYQ_OPENBONE_ROUTE,
      ],
      '鲸鱼做梦',
    )
  } finally {
    handle.stop()
    rmSync(home, { recursive: true, force: true })
  }
})
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** 本仓源码根（dist/tests/*.test.js → ../../src）。 */
const SRC_ROOT = fileURLToPath(new URL('../../src', import.meta.url))

/** 递归列出源码文件（只扫 .ts；dist 与 node_modules 不在 src 下，天然排除）。 */
function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = `${dir}/${entry.name}`
    if (entry.isDirectory()) return sourceFiles(full)
    return entry.name.endsWith('.ts') ? [full] : []
  })
}

/** 从 `(` 开始按括号配平截取实参文本（跳过字符串与注释，别被 handler 里的括号骗了）。 */
function argsAt(text: string, openParen: number): string {
  let depth = 0
  let quote = ''
  for (let i = openParen; i < text.length; i += 1) {
    const ch = text[i]
    if (quote !== '') {
      if (ch === '\\') i += 1
      else if (ch === quote) quote = ''
      continue
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch
      continue
    }
    if (ch === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i += 1
      continue
    }
    if (ch === '/' && text[i + 1] === '*') {
      i += 2
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i += 1
      i += 1
      continue
    }
    if (ch === '(') depth += 1
    else if (ch === ')') {
      depth -= 1
      if (depth === 0) return text.slice(openParen + 1, i)
    }
  }
  return text.slice(openParen + 1)
}

export interface Registration {
  file: string
  name: string
  args: string
}

/**
 * 扫出所有 webServer 注册调用（register / registerFallback / registerUpgrade）。
 * 接收者只认 webServer / web!（本仓挂宿主的两种写法）；工具的 `tools.register` 不算。
 */
export function registrations(): Registration[] {
  const pattern = /(?:\bwebServer|\bweb)\s*[!?]?\s*\.\s*(register(?:Fallback|Upgrade)?)\s*\(/g
  const found: Registration[] = []
  for (const file of sourceFiles(SRC_ROOT)) {
    const text = readFileSync(file, 'utf8')
    for (const match of text.matchAll(pattern)) {
      const name = String(match[1])
      const openParen = (match.index ?? 0) + match[0].length - 1
      found.push({ file: file.slice(SRC_ROOT.length), name, args: argsAt(text, openParen) })
    }
  }
  return found
}

test('静态判据：每条 webServer 注册调用都显式声明 auth（不许赖缺省 required）', () => {
  const calls = registrations()
  assert.ok(
    calls.length >= 2,
    `注册调用只扫到 ${calls.length} 处（应当 >= 2）：扫描器认不出接收者时这条例就空转了，先修扫描器`,
  )
  const missing = calls.filter((call) => !/\bauth\s*:/.test(call.args))
  assert.deepEqual(
    missing.map((call) => `${call.file} → ${call.name}(...)`),
    [],
    "DSH 0.3.0 起 register 的准入缺省是 required：浏览器能打到的路由必须显式 auth: 'anonymous'",
  )
})