/**
 * xyq-panel — 设置页「肥鱼做梦」分栏（React 组件）。
 *
 * 2026-12-17 按工具分类卡片重排（原来「生成参数与预算」一张卡里混着小云雀/即梦/通用，看着像每种工具交错在一起）：
 *   ① 通用 · 默认通道与调用自由度（跨工具）
 *   ② 小云雀 · 生成图片 / 视频（channel=xyq）：Access Key、默认模型/时长、预算
 *   ③ 即梦 · 画布（channel=jimeng / xyq_canvas）：画布积分上限 + 画布只读列表
 *   ④ Tripo 3D · 生成 3D 模型：CLI 状态/登录/余额 + 图生 3D 快速入口
 *   ⑤ OpenBone · 2D 骨骼动画：状态 + .obone 导出入口
 *
 * 配置：Access Key、默认模型/时长、预算上限、调用自由度；状态：登录是否有效、剩余积分。
 * 密钥只在输入框里出现一次，保存后设置页只显示“…后四位”。
 */
import { resolveHostUrl } from './host-url.js'
import { callJson } from './host-api.js'

type Hooks = {
  useState?: <S>(initial: S) => [S, (next: S) => void]
  useEffect?: (effect: () => void | (() => void), deps?: unknown[]) => void
}
type CreateElement = (type: unknown, props: Record<string, unknown>) => unknown

export interface XyqView {
  enabled: boolean
  accessKeySet: boolean
  accessKeyHint: string
  defaultVideoModel: string
  defaultVideoDurationSec: number
  defaultImageModel: string
  budget: { images: number; videos: number; maxVideoSeconds: number }
  freedom: 'explicit' | 'budgeted' | 'open'
  /** 默认生成通道：调用方没传 channel 时用它（默认 xyq）。 */
  defaultChannel?: 'xyq' | 'jimeng'
  /** 画布写操作的积分上限（报价超过就拒绝）。 */
  canvasMaxCredits?: number
}

const BASE = '/api/dsh-remote-dafeiyu/xyq'
const fieldStyle: Record<string, string> = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '6px 8px',
  borderRadius: '6px',
  border: '1px solid var(--dsw-alias-border-l2)',
  background: 'transparent',
  color: 'var(--dsw-alias-label-primary)',
  fontSize: '13px',
}
const labelStyle: Record<string, string> = { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)', marginBottom: '4px', display: 'block' }
const buttonStyle: Record<string, string> = {
  padding: '4px 12px',
  borderRadius: '6px',
  border: '1px solid var(--dsw-alias-border-l2)',
  background: 'transparent',
  color: 'var(--dsw-alias-label-primary)',
  fontSize: '13px',
  cursor: 'pointer',
}
const cardStyle: Record<string, string> = {
  border: '1px solid var(--dsw-alias-border-l2)',
  borderRadius: '10px',
  padding: '12px',
  display: 'flex',
  flexDirection: 'column',
  gap: '10px',
}
const gridStyle: Record<string, string> = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }

/** GET 一条宿主回环路由；响应不是 JSON 时也折成 { ok:false, error }（面板上要能看见错）。 */
async function getJson(path: string, timeoutMs = 30_000): Promise<Record<string, unknown>> {
  const init: RequestInit = { method: 'GET' }
  if (typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal) init.signal = AbortSignal.timeout(timeoutMs)
  const response = await fetch(resolveHostUrl(path), init)
  const text = await response.text()
  try {
    return JSON.parse(text) as Record<string, unknown>
  } catch {
    return { ok: false, error: `宿主返回了非 JSON（HTTP ${response.status}）` }
  }
}

async function postJson(path: string, body: unknown): Promise<Record<string, unknown>> {
  const response = await fetch(resolveHostUrl(path), {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-drc-pair': '1' },
    body: JSON.stringify(body),
  })
  const text = await response.text()
  try {
    return JSON.parse(text) as Record<string, unknown>
  } catch {
    return { ok: false, error: `宿主返回了非 JSON（HTTP ${response.status}）` }
  }
}

export function buildXyqPanel(deps: { createElement: CreateElement; hooks: Hooks }): (() => unknown) | undefined {
  const { createElement: h, hooks } = deps
  const useState = hooks.useState
  const useEffect = hooks.useEffect
  if (typeof useState !== 'function') return undefined

  return function XyqPanel(): unknown {
    const [cfg, setCfg] = useState<XyqView | null>(null)
    const [key, setKey] = useState<string>('')
    const [status, setStatus] = useState<string>('')
    const [balance, setBalance] = useState<string>('')
    const [busy, setBusy] = useState<boolean>(false)
    // 即梦画布（只读）：登录态 / 画布列表 / 选中画布 / 节点列表
    const [canvasState, setCanvasState] = useState<string>('')
    const [canvasList, setCanvasList] = useState<Array<{ projectId: string; name: string }>>([])
    const [canvasId, setCanvasId] = useState<string>('')
    const [canvasNodes, setCanvasNodes] = useState<Array<{ nodeId: string; type: string; title: string; status: string }>>([])
    // Tripo 3D（第三条通道）：CLI 安装/登录/余额 + 登录授权链接
    const [tripoAvailable, setTripoAvailable] = useState<boolean>(false)
    const [tripoVersion, setTripoVersion] = useState<string>('')
    const [tripoExe, setTripoExe] = useState<string>('')
    const [tripoLogin, setTripoLogin] = useState<string>('')
    const [tripoLine, setTripoLine] = useState<string>('')
    const [tripoState, setTripoState] = useState<string>('尚未检测')
    const [tripoAuth, setTripoAuth] = useState<{ url: string; code: string } | null>(null)
    const [tripoBusy, setTripoBusy] = useState<boolean>(false)
    // 图生 3D 快速入口（0.16.0）：参考图路径一行一个，1 张=image-to-model，2~4 张=multiview-to-model
    const [tripoImages, setTripoImages] = useState<string>('')
    const [tripoFormat, setTripoFormat] = useState<string>('glb')
    const [tripoGenBusy, setTripoGenBusy] = useState<boolean>(false)
    const [tripoGenState, setTripoGenState] = useState<string>('')
    // OpenBone 2D 骨骼动画（0.17.0）：MIT 免费，状态只报装没装
    const [obAvailable, setObAvailable] = useState<boolean>(false)
    const [obExe, setObExe] = useState<string>('')
    const [obState, setObState] = useState<string>('尚未检测')
    const [obBusy, setObBusy] = useState<boolean>(false)
    const [obInput, setObInput] = useState<string>('')
    const [obFormat, setObFormat] = useState<string>('spritesheet')
    const [obEngine, setObEngine] = useState<string>('generic')
    const [obOut, setObOut] = useState<string>('')

    const load = async (): Promise<void> => {
      setBusy(true)
      try {
        const result = await callJson(`${BASE}/config`, undefined)
        if (result.ok && result.config && typeof result.config === 'object') {
          setCfg(result.config as XyqView)
          setStatus('已载入')
        } else setStatus(`读取失败：${String(result.error ?? '未知错误')}`)
      } catch (error) {
        setStatus(`读取失败：${String((error as Error)?.message ?? error)}`)
      } finally {
        setBusy(false)
      }
    }

    const checkStatus = async (): Promise<void> => {
      setBusy(true)
      try {
        const s = await callJson(`${BASE}/status`, undefined)
        if (s.ok === true) setStatus(s.loggedIn === true ? `Access Key 有效（${String(s.source ?? '')}）` : String(s.message ?? 'Access Key 未生效'))
        else setStatus(`检查失败：${String(s.message ?? s.error ?? '未知错误')}`)
        const b = await callJson(`${BASE}/balance`, undefined)
        if (b.ok === true) setBalance(`剩余积分：${String(b.totalRemain ?? '未知')}`)
        else setBalance(String(b.message ?? ''))
      } catch (error) {
        setStatus(`检查失败：${String((error as Error)?.message ?? error)}`)
      } finally {
        setBusy(false)
      }
    }

    const save = async (patch: Record<string, unknown>): Promise<void> => {
      setBusy(true)
      try {
        const result = await postJson(`${BASE}/config`, patch)
        if (result.ok && result.config && typeof result.config === 'object') {
          setCfg(result.config as XyqView)
          setStatus('已保存')
          setKey('')
        } else setStatus(`保存失败：${String(result.error ?? '未知错误')}`)
      } catch (error) {
        setStatus(`保存失败：${String((error as Error)?.message ?? error)}`)
      } finally {
        setBusy(false)
      }
    }

    /** 即梦画布只读：登录态 + 画布列表 + 选中画布的节点（写操作不在这里开）。 */
    const loadCanvas = async (pick?: string): Promise<void> => {
      try {
        const s = await callJson(`${BASE}/canvas?what=status`, undefined)
        if (s.unavailable === true) {
          setCanvasState(String(s.error ?? '画布不可用'))
          setCanvasList([])
          setCanvasNodes([])
          return
        }
        const data = s.data as { loggedIn?: boolean; expiresAt?: string } | undefined
        const loggedIn = data?.loggedIn === true
        setCanvasState(
          loggedIn
            ? `画布已登录${data?.expiresAt === undefined ? '' : '（到期 ' + data.expiresAt + '）'}`
            : '画布未登录（要让 agent 跑 xyq_canvas({action:"login"}) 拿授权链接）',
        )
        const list = await callJson(`${BASE}/canvas?what=canvases`, undefined)
        if (list.ok === true && list.data !== undefined && list.data !== null) {
          const items = (list.data as { items?: Array<{ projectId: string; name: string }> }).items ?? []
          setCanvasList(items)
          const target = pick ?? (canvasId !== '' ? canvasId : items[0]?.projectId ?? '')
          if (target !== '') {
            setCanvasId(target)
            const nodes = await callJson(`${BASE}/canvas?what=nodes&canvasId=${encodeURIComponent(target)}&limit=20`, undefined)
            const nodeList = nodes.data as { items?: Array<{ nodeId: string; type: string; title: string; status: string }> } | undefined
            setCanvasNodes(nodes.ok === true ? nodeList?.items ?? [] : [])
            if (nodes.ok !== true) setCanvasState(`节点读取失败：${String(nodes.message ?? nodes.error ?? '')}`)
          } else {
            setCanvasNodes([])
          }
        }
      } catch (error) {
        setCanvasState(`画布读取失败：${String((error as Error)?.message ?? error)}`)
      }
    }

    /** Tripo：拉 status（安装/登录/余额），任何失败都写回状态行。 */
    const loadTripo = async (): Promise<void> => {
      setTripoBusy(true)
      try {
        const s = await getJson(`${BASE}/tripo?what=status`)
        if (s.ok !== true) {
          setTripoAvailable(false)
          setTripoState(`Tripo 检测失败：${String(s.message ?? s.error ?? s.code ?? '未知错误')}`)
          return
        }
        setTripoAvailable(s.available === true)
        setTripoVersion(String(s.version ?? ''))
        setTripoExe(String(s.exe ?? ''))
        setTripoLogin(s.loggedIn === true ? '已登录' : '未登录')
        setTripoLine(String(s.message ?? ''))
        const version = String(s.version ?? '')
        const exe = String(s.exe ?? '')
        setTripoState(
          s.available === true
            ? `CLI 已安装${version === '' ? '' : '（' + version + '）'}${exe === '' ? '' : '｜' + exe}｜${s.loggedIn === true ? '已登录' : '未登录'}｜剩余积分：${s.balance === null || s.balance === undefined ? '未知' : String(s.balance)}` +
              (s.message === undefined || s.message === '' || s.loggedIn === true ? '' : `｜${String(s.message)}`)
            : `CLI 未安装（见下方安装命令）${s.message === undefined || s.message === '' ? '' : '｜' + String(s.message)}`,
        )
      } catch (error) {
        setTripoState(`Tripo 检测失败：${String((error as Error)?.message ?? error)}`)
      } finally {
        setTripoBusy(false)
      }
    }

    /** Tripo：查剩余积分。 */
    const loadTripoBalance = async (): Promise<void> => {
      setTripoBusy(true)
      try {
        const b = await getJson(`${BASE}/tripo?what=balance`)
        if (b.ok === true) setTripoState(`剩余积分：${b.totalRemain === null || b.totalRemain === undefined ? '未知' : String(b.totalRemain)}${b.message === undefined || b.message === '' ? '' : String(b.message)}`)
        else setTripoState(`余额查询失败：${String(b.message ?? b.error ?? b.code ?? '未知错误')}`)
      } catch (error) {
        setTripoState(`余额查询失败：${String((error as Error)?.message ?? error)}`)
      } finally {
        setTripoBusy(false)
      }
    }

    /** Tripo：POST install / login；login 回包带 url+code 时亮出来。 */
    const postTripo = async (action: 'install' | 'login'): Promise<void> => {
      setTripoBusy(true)
      try {
        const r = await postJson(`${BASE}/tripo`, { action })
        if (r.ok !== true && r.ok !== undefined) {
          setTripoState(`${action === 'install' ? '安装' : '登录'}失败：${String(r.message ?? r.error ?? r.code ?? '未知错误')}`)
          return
        }
        const url = typeof r.url === 'string' ? r.url : ''
        const code = typeof r.code === 'string' ? r.code : ''
        setTripoAuth(url !== '' || code !== '' ? { url, code } : null)
        if (action === 'install') {
          setTripoState(String(r.message ?? '安装命令已执行，稍后点「重新检测」'))
          await loadTripo()
        } else {
          setTripoState(
            url !== '' || code !== ''
              ? '已拿到授权码：请在浏览器打开上面的链接，输入验证码完成授权，然后点「重新检测」'
              : String(r.message ?? '登录命令已执行，按终端提示完成授权后点「重新检测」'),
          )
        }
      } catch (error) {
        setTripoState(`${action === 'install' ? '安装' : '登录'}失败：${String((error as Error)?.message ?? error)}`)
      } finally {
        setTripoBusy(false)
      }
    }

    /**
     * 设置页的图生 3D 快速入口。
     * 只做「图 → 模型」，不吃提示词（与 CLI 的 image-to-model / multiview-to-model 一致）。
     * 长任务（3~6 分钟）：按钮期间禁用并提示别关页面。
     */
    const runTripoImages = async (): Promise<void> => {
      const images = tripoImages
        .split(/\r?\n/)
        .map((one) => one.trim().replace(/^["']|["']$/g, ''))
        .filter((one) => one !== '')
      if (images.length === 0) {
        setTripoGenState('先填参考图路径（一行一个）')
        return
      }
      if (images.length > 4) {
        setTripoGenState(`多视图最多 4 张（front/left/back/right），现在 ${images.length} 张`)
        return
      }
      setTripoGenBusy(true)
      setTripoGenState(`生成中（${images.length} 张参考图）…这步要几分钟，别关页面`)
      try {
        const answer = await postJson(`${BASE}/tripo/generate`, { images, format: tripoFormat, prompt: '' })
        if (answer.ok !== true) throw new Error(String(answer.message ?? answer.error ?? '生成失败'))
        const files = (Array.isArray(answer.files) ? answer.files : []).filter((file): file is string => typeof file === 'string' && file !== '')
        setTripoGenState(files.length === 0 ? `已提交，任务：${String(answer.taskId ?? '未知')}` : `已完成：${files.join('　')}`)
      } catch (error) {
        setTripoGenState(`生成失败：${String((error as Error)?.message ?? error)}`)
      } finally {
        setTripoGenBusy(false)
      }
    }

    /** OpenBone：查装没装（免费软件，没有登录态）。 */
    const loadOpenBone = async (): Promise<void> => {
      setObBusy(true)
      try {
        const s = await getJson(`${BASE}/openbone`)
        if (s.ok !== true) {
          setObAvailable(false)
          setObState(String(s.message ?? s.error ?? 'OpenBone 检测失败'))
          return
        }
        setObAvailable(s.available === true)
        setObExe(String(s.exe ?? ''))
        setObState(s.available === true ? 'OpenBone 已安装（MIT 免费，无需授权）' : String(s.message ?? '未安装'))
      } catch (error) {
        setObState(`OpenBone 检测失败：${String((error as Error)?.message ?? error)}`)
      } finally {
        setObBusy(false)
      }
    }

    /** OpenBone：导出（长任务：精灵图/视频可能几分钟）。 */
    const runOpenBoneExport = async (): Promise<void> => {
      if (obInput.trim() === '') {
        setObOut('先填 .obone 文件路径')
        return
      }
      setObBusy(true)
      setObOut('导出中…精灵图/视频可能要几分钟')
      try {
        const answer = await postJson(`${BASE}/openbone`, {
          action: 'export',
          input: obInput.trim(),
          format: obFormat,
          ...(obFormat === 'spritesheet' ? { engine: obEngine } : {}),
        })
        if (answer.ok !== true) throw new Error(String(answer.message ?? answer.error ?? '导出失败'))
        const files = (Array.isArray(answer.files) ? answer.files : []).filter((f): f is string => typeof f === 'string')
        setObOut(files.length === 0 ? String(answer.message ?? '已完成，但没拿到产物路径') : `完成，${files.length} 个文件：\n` + files.join('\n'))
      } catch (error) {
        setObOut(`导出失败：${String((error as Error)?.message ?? error)}`)
      } finally {
        setObBusy(false)
      }
    }

    useEffect?.(() => {
      void load()
      void loadCanvas()
      void loadTripo()
      void loadOpenBone()
    }, [])

    if (cfg === null) {
      return h('div', { style: { fontSize: '13px', color: 'var(--dsw-alias-label-tertiary)' }, children: status || '正在读取肥鱼做梦配置…' })
    }

    const number = (value: string, fallback: number): number => {
      const parsed = Number(value)
      return Number.isFinite(parsed) ? parsed : fallback
    }

    // 2026-12-17 重排：按工具分类卡片（原来「生成参数与预算」里混着小云雀/即梦/通用，看着像每种工具交错在一起）
    const cardHint = (text: string): unknown =>
      h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary)', lineHeight: '1.6' }, children: text })
    const toolCard = (key: string, title: string, hint: string, children: unknown[]): unknown =>
      h('div', {
        key,
        style: cardStyle,
        children: [
          h('div', {
            style: { display: 'flex', flexDirection: 'column', gap: '2px' },
            children: [
              h('span', { style: { fontSize: '13px', fontWeight: 600, color: 'var(--dsw-alias-label-primary)' }, children: title }),
              cardHint(hint),
            ],
          }),
          ...children,
        ],
      })

    return h('div', {
      style: { display: 'flex', flexDirection: 'column', gap: '12px' },
      children: [
        h('p', {
          style: { margin: 0, fontSize: '13px', color: 'var(--dsw-alias-label-secondary)', lineHeight: '1.6' },
          children:
            '「肥鱼做梦」按工具分成卡片：小云雀（生图 / 生视频，channel=xyq）、即梦（画布，channel=jimeng）、Tripo 3D（生成 3D 模型）、OpenBone（2D 骨骼动画）—— 每类一张卡片，设置各归各的。' +
            'Access Key 只归小云雀通道用：在 小云雀官网 → ⚡CLI/API → API → 管理 Access Key 新建；它有时效，过期后工具会报错并在下面提示。',
        }),
        // ① 通用（跨工具）
        toolCard('general', '通用 · 默认通道与调用自由度', '跨工具共用：默认从哪条通道出图/出片，以及 agent 能自己调用到什么程度。', [
            h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' }, children: [
              h('span', { style: labelStyle, children: '默认通道' }),
              h('select', {
                value: cfg.defaultChannel === 'jimeng' ? 'jimeng' : 'xyq',
                style: { ...fieldStyle, width: 'auto' },
                onChange: (event: { target?: { value?: string } }) => void save({ defaultChannel: String(event?.target?.value ?? 'xyq') }),
                children: [
                  h('option', { value: 'xyq', children: '小云雀（xyq，默认）' }),
                  h('option', { value: 'jimeng', children: '即梦（jimeng）' }),
                ],
              }),
            ] }),
            h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' }, children: [
              h('span', { style: labelStyle, children: '调用自由度' }),
              h('select', { value: cfg.freedom, style: { ...fieldStyle, width: 'auto' }, onChange: (event: { target?: { value?: string } }) => void save({ freedom: String(event?.target?.value ?? 'explicit') }), children: [
                h('option', { value: 'explicit', children: '仅用户明确要求（默认）' }),
                h('option', { value: 'budgeted', children: '预算内可自行调用' }),
                h('option', { value: 'open', children: '放开（只记账）' }),
              ] }),
            ] }),
            h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary)' }, children: '改动会立即写盘；自由度与提示语在重启 DSH 后对模型生效。' }),
        ]),
        // ② 小云雀（channel=xyq）：Access Key + 默认模型/时长 + 预算
        toolCard('xyq', '小云雀 · 生成图片 / 视频（channel=xyq）', '工具：generate_image / generate_video / xyq_balance / xyq_models / xyq_guide。下面的 Access Key、默认值与预算只影响小云雀通道。', [
            h('span', { style: labelStyle, children: `Access Key（${cfg.accessKeySet ? '已设置 ' + cfg.accessKeyHint : '未设置'}）` }),
            h('div', { style: { display: 'flex', gap: '8px' }, children: [
              h('input', { type: 'password', value: key, placeholder: cfg.accessKeySet ? '留空则不改' : '粘贴 Access Key', style: fieldStyle, onChange: (event: { target?: { value?: string } }) => setKey(String(event?.target?.value ?? '')) }),
              h('button', { type: 'button', style: buttonStyle, disabled: busy, onClick: () => void save(key.trim() === '' ? {} : { accessKey: key.trim() }), children: '保存 Key' }),
              h('button', { type: 'button', style: buttonStyle, disabled: busy, onClick: () => void checkStatus(), children: '检查状态/余额' }),
            ] }),
            h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary)' }, children: status }),
            h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary)' }, children: balance }),
            h('div', { style: gridStyle, children: [
              h('div', { children: [
                h('span', { style: labelStyle, children: '默认视频模型（key）' }),
                h('input', { value: cfg.defaultVideoModel, style: fieldStyle, onChange: (event: { target?: { value?: string } }) => setCfg({ ...cfg, defaultVideoModel: String(event?.target?.value ?? '') }), onBlur: () => void save({ defaultVideoModel: cfg.defaultVideoModel }) }),
              ] }),
              h('div', { children: [
                h('span', { style: labelStyle, children: '默认视频时长（秒）' }),
                h('input', { type: 'number', min: 4, max: 30, value: String(cfg.defaultVideoDurationSec), style: fieldStyle, onChange: (event: { target?: { value?: string } }) => setCfg({ ...cfg, defaultVideoDurationSec: number(String(event?.target?.value ?? ''), cfg.defaultVideoDurationSec) }), onBlur: () => void save({ defaultVideoDurationSec: cfg.defaultVideoDurationSec }) }),
              ] }),
              h('div', { children: [
                h('span', { style: labelStyle, children: '默认图片模型（完整名称）' }),
                h('input', { value: cfg.defaultImageModel, style: fieldStyle, placeholder: '如 智能图片V2.5 Fast', onChange: (event: { target?: { value?: string } }) => setCfg({ ...cfg, defaultImageModel: String(event?.target?.value ?? '') }), onBlur: () => void save({ defaultImageModel: cfg.defaultImageModel }) }),
              ] }),
            ] }),
            h('div', { style: gridStyle, children: [
              h('div', { children: [
                h('span', { style: labelStyle, children: '单会话图片上限（0 = 不限）' }),
                h('input', { type: 'number', min: 0, max: 200, value: String(cfg.budget.images), style: fieldStyle, onChange: (event: { target?: { value?: string } }) => setCfg({ ...cfg, budget: { ...cfg.budget, images: number(String(event?.target?.value ?? ''), cfg.budget.images) } }), onBlur: () => void save({ budget: cfg.budget }) }),
              ] }),
              h('div', { children: [
                h('span', { style: labelStyle, children: '单会话视频上限（0 = 不限）' }),
                h('input', { type: 'number', min: 0, max: 50, value: String(cfg.budget.videos), style: fieldStyle, onChange: (event: { target?: { value?: string } }) => setCfg({ ...cfg, budget: { ...cfg.budget, videos: number(String(event?.target?.value ?? ''), cfg.budget.videos) } }), onBlur: () => void save({ budget: cfg.budget }) }),
              ] }),
              h('div', { children: [
                h('span', { style: labelStyle, children: '单条视频最长秒数' }),
                h('input', { type: 'number', min: 4, max: 30, value: String(cfg.budget.maxVideoSeconds), style: fieldStyle, onChange: (event: { target?: { value?: string } }) => setCfg({ ...cfg, budget: { ...cfg.budget, maxVideoSeconds: number(String(event?.target?.value ?? ''), cfg.budget.maxVideoSeconds) } }), onBlur: () => void save({ budget: cfg.budget }) }),
              ] }),
            ] }),
        ]),
        // ③ 即梦（channel=jimeng）：画布积分上限 + 画布只读列表
        toolCard('jimeng', '即梦 · 画布（channel=jimeng / xyq_canvas）', '工具：xyq_canvas —— 画布只读查看；建画布/建节点/出图/删除要 agent 侧传 confirm，面板不扣积分。', [
            h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' }, children: [
              h('span', { style: labelStyle, children: '画布积分上限' }),
              h('input', { type: 'number', min: 0, max: 5000, value: String(cfg.canvasMaxCredits ?? 50), style: { ...fieldStyle, width: '120px' }, onChange: (event: { target?: { value?: string } }) => setCfg({ ...cfg, canvasMaxCredits: number(String(event?.target?.value ?? ''), 50) }), onBlur: () => void save({ canvasMaxCredits: cfg.canvasMaxCredits ?? 50 }) }),
              h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary)' }, children: '报价超过它，画布写操作直接拒绝' }),
            ] }),
            h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' }, children: [
              h('select', {
                value: canvasId,
                style: { ...fieldStyle, width: 'auto', maxWidth: '320px' },
                onChange: (event: { target?: { value?: string } }) => void loadCanvas(String(event?.target?.value ?? '')),
                children: canvasList.length === 0
                  ? [h('option', { value: '', children: '（这个账号下还没有画布）' })]
                  : canvasList.map((item) => h('option', { key: item.projectId, value: item.projectId, children: item.name })),
              }),
              h('button', { type: 'button', style: buttonStyle, disabled: busy, onClick: () => void loadCanvas(), children: '刷新' }),
            ] }),
            h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary)' }, children: canvasState }),
            h('div', {
              style: { display: 'flex', flexDirection: 'column', gap: '4px' },
              children:
                canvasNodes.length === 0
                  ? [h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary)' }, children: '该画布下暂无节点' })]
                  : canvasNodes.map((node) =>
                      h('span', {
                        key: node.nodeId,
                        style: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' },
                        children: `${node.title || '(无标题)'}｜${node.type}｜${node.status}｜${node.nodeId}`,
                      }),
                    ),
            }),
            h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary)' }, children: '建画布/建节点/出图/删除都要 agent 侧传 confirm，面板只读、不扣积分。' }),
        ]),
        // ④ Tripo 3D：CLI 状态/登录/余额 + 图生 3D 快速入口
        toolCard('tripo', 'Tripo 3D · 生成 3D 模型', 'CLI 安装 / 登录 / 余额 + 图生 3D 快速入口；文生 3D / 绑骨 / 动画请让 agent 调 tripo_* 工具。', [
            h('span', {
              style: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)', lineHeight: '1.6' },
              children:
                'Tripo 是第三条通道，做的是 3D 网格资产（GLB/FBX），不是图片视频；工具是 tripo_plan / tripo_text_to_3d / tripo_image_to_3d / tripo_process / tripo_task / tripo_balance。',
            }),
            h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }, children: [
              h('button', { type: 'button', style: buttonStyle, disabled: tripoBusy, onClick: () => void loadTripo(), children: '重新检测' }),
              h('button', { type: 'button', style: buttonStyle, disabled: tripoBusy, onClick: () => void loadTripoBalance(), children: '查余额' }),
              h('button', { type: 'button', style: buttonStyle, disabled: tripoBusy, onClick: () => void postTripo('login'), children: '去登录' }),
            ] }),
            h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary)' }, children: tripoState }),
            h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary)' }, children: `CLI：${tripoAvailable ? '已安装' : '未安装'}${tripoVersion === '' ? '' : '｜version ' + tripoVersion}${tripoExe === '' ? '' : '｜' + tripoExe}` }),
            h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary)' }, children: `登录：${tripoLogin === '' ? '未知（点「重新检测」）' : tripoLogin}${tripoLine === '' ? '' : '｜' + tripoLine}` }),
            ...(tripoAuth === null
              ? []
              : [
                  h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' }, children: `授权链接：${tripoAuth.url || '（回包未给 url）'}` }),
                  h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' }, children: `验证码：${tripoAuth.code || '（回包未给 code）'}　在浏览器打开上面的链接，输入验证码完成授权，再点「重新检测」` }),
                ]),
            ...(tripoAvailable
              ? []
              : [
                  h('span', { style: labelStyle, children: '没装 CLI：先装再点「重新检测」' }),
                  h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' }, children: [
                    h('input', { readOnly: true, value: 'npm i -g tripo-cli', style: { ...fieldStyle, width: '260px', fontFamily: 'monospace' } }),
                    h('button', { type: 'button', style: buttonStyle, disabled: tripoBusy, onClick: () => void postTripo('install'), children: '自动安装' }),
                  ] }),
                ]),
            h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary)' }, children: '下面这块是图生 3D 快速入口（文生 3D / 绑骨 / 动画请让 agent 调 tripo_* 工具，或到右下角 🎬 面板）。' }),
            h('span', { style: labelStyle, children: '图生 3D：参考图路径（一行一个）' }),
            h('textarea', {
              value: tripoImages,
              rows: 4,
              placeholder: 'C:\\图片\\角色_正面.png\nC:\\图片\\角色_左.png\nC:\\图片\\角色_背面.png\nC:\\图片\\角色_右.png',
              style: { ...fieldStyle, width: '100%', boxSizing: 'border-box', fontFamily: 'monospace', resize: 'vertical' },
              onChange: (event: { target?: { value?: string } }) => setTripoImages(String(event?.target?.value ?? '')),
            }),
            h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary)' }, children: '1 张 = 单图建模；2~4 张 = 多视图建模（视角按文件名认：front/back/left/right 或 正面/背面/左/右，认不出就按 正、左、背、右 排序）' }),
            h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }, children: [
              h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' }, children: '产物格式' }),
              h('select', {
                value: tripoFormat,
                style: { ...fieldStyle, width: 'auto' },
                onChange: (event: { target?: { value?: string } }) => setTripoFormat(String(event?.target?.value ?? 'glb')),
                children: [
                  h('option', { value: 'glb', children: 'GLB（默认，引擎首选）' }),
                  h('option', { value: 'fbx', children: 'FBX（Blender / Max / Unity 常见）' }),
                  h('option', { value: 'obj', children: 'OBJ' }),
                  h('option', { value: 'stl', children: 'STL（3D 打印）' }),
                ],
              }),
              h('button', { type: 'button', style: buttonStyle, disabled: tripoGenBusy || !tripoAvailable, onClick: () => void runTripoImages(), children: tripoGenBusy ? '生成中…' : '生成 3D' }),
            ] }),
            h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary)' }, children: tripoGenState }),
            h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary)' }, children: '生成模型按次扣积分，先用 tripo_plan 空跑报价再决定；请求失败会直接显示在上面。' }),
        ]),
        // ⑤ OpenBone：状态 + .obone 导出入口
        toolCard('openbone', 'OpenBone · 2D 骨骼动画', 'MIT 免费开源的 2D 骨骼动画工具（Spine 的开源替代）：CLI 状态 + .obone 导出入口。', [
            h('span', {
              style: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)', lineHeight: '1.6' },
              children:
                'OpenBone 是 MIT 免费开源的 2D 骨骼动画工具（Spine 的开源替代），做的是 .obone 骨骼工程和精灵图/图集，不是 3D。' +
                '工具：openbone_validate / openbone_summary / openbone_render / openbone_export / openbone_import / openbone_autorig。' +
                '它能导入 Spine 3.8–4.2 的骨架 JSON，是把已有 Spine 工程搬过来的入口。',
            }),
            h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }, children: [
              h('button', { type: 'button', style: buttonStyle, disabled: obBusy, onClick: () => void loadOpenBone(), children: '重新检测' }),
            ] }),
            h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary)' }, children: obState }),
            ...(obExe === '' ? [] : [h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary)' }, children: `CLI：${obExe}` })]),
            ...(obAvailable
              ? []
              : [
                  h('span', { style: labelStyle, children: '没装 CLI：先装再点「重新检测」' }),
                  h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' }, children: [
                    h('input', { readOnly: true, value: 'npm i -g @openbone/cli', style: { ...fieldStyle, width: '260px', fontFamily: 'monospace' } }),
                  ] }),
                ]),
            h('span', { style: labelStyle, children: '导出：.obone 文件路径' }),
            h('input', {
              value: obInput,
              placeholder: 'C:\\工程\\hero.obone',
              style: { ...fieldStyle, width: '100%', boxSizing: 'border-box', fontFamily: 'monospace' },
              onChange: (event: { target?: { value?: string } }) => setObInput(String(event?.target?.value ?? '')),
            }),
            h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }, children: [
              h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' }, children: '导出格式' }),
              h('select', {
                value: obFormat,
                style: { ...fieldStyle, width: 'auto' },
                onChange: (event: { target?: { value?: string } }) => setObFormat(String(event?.target?.value ?? 'spritesheet')),
                children: [
                  h('option', { value: 'spritesheet', children: 'spritesheet（游戏引擎序列帧）' }),
                  h('option', { value: 'json', children: 'json（骨架数据）' }),
                  h('option', { value: 'atlas', children: 'atlas（图集）' }),
                  h('option', { value: 'web', children: 'web（网页单文件）' }),
                  h('option', { value: 'gif', children: 'gif（预览动图）' }),
                  h('option', { value: 'mp4', children: 'mp4（视频）' }),
                  h('option', { value: 'png', children: 'png（逐帧 ZIP）' }),
                ],
              }),
              ...(obFormat === 'spritesheet'
                ? [
                    h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' }, children: '引擎' }),
                    h('select', {
                      value: obEngine,
                      style: { ...fieldStyle, width: 'auto' },
                      onChange: (event: { target?: { value?: string } }) => setObEngine(String(event?.target?.value ?? 'generic')),
                      children: [
                        h('option', { value: 'generic', children: 'generic' }),
                        h('option', { value: 'unity', children: 'unity' }),
                        h('option', { value: 'godot', children: 'godot' }),
                        h('option', { value: 'flutter', children: 'flutter' }),
                      ],
                    }),
                  ]
                : []),
              h('button', { type: 'button', style: buttonStyle, disabled: obBusy || !obAvailable, onClick: () => void runOpenBoneExport(), children: obBusy ? '处理中…' : '导出' }),
            ] }),
            h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary)', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }, children: obOut }),
            h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary)' }, children: '导入 Spine / 自动绑骨 / 渲染单帧请让 agent 调 openbone_* 工具。' }),
        ]),
      ],
    })
  }
}
