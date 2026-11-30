/**
 * vision/cache —— 内容寻址的结果缓存（规格 §4）。
 *
 * 三件事，别加第四件：
 *   1. **键不按路径/mtime**：图片用 `sha256(字节)` 当身份（同一张图复制到别处也算命中）；
 *   2. **同键并发只打一次上游**（in-flight 合并）——多个会话同时看同一张图时不重复花钱；
 *   3. **失败不写**：只有 `ok:true` 的结果才落盘，过期按 TTL 重算。
 *
 * 落盘：`<dir>/<sha 前 2 位>/<keyhash>.json`（分桶是为了单目录别堆上万文件）。
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

export interface VisionCacheHit<T> {
  value: T
  ageMs: number
}

export interface VisionCache {
  /** 按 key 读；没有/过期/坏文件都当未命中。 */
  get<T>(key: string): Promise<VisionCacheHit<T> | undefined>
  /** 写入（失败静默：缓存坏了不该让识图失败）。 */
  set(key: string, value: unknown): Promise<void>
  /**
   * 命中直接用；未命中跑 `produce`，期间同键的并发调用**共用同一个 promise**。
   * `produce` 返回 `cacheable:false` 时不写盘（失败路径）。
   */
  remember<T>(
    key: string,
    produce: () => Promise<{ value: T; cacheable: boolean }>,
  ): Promise<{ value: T; hit: boolean; ageMs: number; deduped: boolean }>
  /** 测试/排障：清掉进程内的 in-flight 表。 */
  clearInFlight(): void
}

export function sha256(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex')
}

export interface VisionCacheDeps {
  /** 缓存根目录（绝对路径）。 */
  dir: string
  /** TTL，默认 24 小时。 */
  ttlMs?: number
  now?: () => number
}

export function createVisionCache(deps: VisionCacheDeps): VisionCache {
  const ttlMs = deps.ttlMs ?? 24 * 60 * 60 * 1000
  const now = deps.now ?? Date.now
  const inFlight = new Map<string, Promise<{ value: unknown; hit: boolean; ageMs: number; deduped: boolean }>>()

  const fileOf = (key: string): string => {
    const keyHash = sha256(key)
    return path.join(deps.dir, keyHash.slice(0, 2), `${keyHash}.json`)
  }

  return {
    async get<T>(key: string): Promise<VisionCacheHit<T> | undefined> {
      try {
        const raw = await fs.promises.readFile(fileOf(key), 'utf8')
        const parsed = JSON.parse(raw) as { created_at?: number; value?: T }
        if (typeof parsed.created_at !== 'number' || parsed.value === undefined) return undefined
        const ageMs = now() - parsed.created_at
        if (ageMs < 0 || ageMs > ttlMs) return undefined
        return { value: parsed.value, ageMs }
      } catch {
        return undefined
      }
    },

    async set(key: string, value: unknown): Promise<void> {
      try {
        const file = fileOf(key)
        await fs.promises.mkdir(path.dirname(file), { recursive: true })
        const payload = JSON.stringify({ created_at: now(), key, value })
        const tmp = `${file}.${process.pid}.tmp`
        await fs.promises.writeFile(tmp, payload, 'utf8')
        await fs.promises.rename(tmp, file)
      } catch {
        /* 缓存写失败不影响识图结果 */
      }
    },

    async remember<T>(key: string, produce: () => Promise<{ value: T; cacheable: boolean }>) {
      const existing = inFlight.get(key)
      if (existing !== undefined) {
        const shared = (await existing) as { value: T; hit: boolean; ageMs: number; deduped: boolean }
        return { ...shared, deduped: true }
      }
      const task = (async () => {
        const cached = await this.get<T>(key)
        if (cached !== undefined) return { value: cached.value, hit: true, ageMs: cached.ageMs, deduped: false }
        const produced = await produce()
        if (produced.cacheable) await this.set(key, produced.value)
        return { value: produced.value, hit: false, ageMs: 0, deduped: false }
      })()
      inFlight.set(key, task as Promise<{ value: unknown; hit: boolean; ageMs: number; deduped: boolean }>)
      try {
        return await task
      } finally {
        inFlight.delete(key)
      }
    },

    clearInFlight(): void {
      inFlight.clear()
    },
  }
}
