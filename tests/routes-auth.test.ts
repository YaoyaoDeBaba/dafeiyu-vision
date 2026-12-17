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

test('识图：三条设置页路由都声明 auth: anonymous（网页版三条已迁去肥鱼搜索）', () => {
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
      ],
      '识图',
    )
  } finally {
    off()
  }
})