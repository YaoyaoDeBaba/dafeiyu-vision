/**
 * xyq-quick —— 形象菜单里的「肥鱼做梦」面板（0.25）。
 *
 * 一块面板完成：写 prompt → 选模型（生图/生视频自动切参数）→ 调比例/分辨率/时长/数量
 * → 看预计积分 → 生成 → 轮询结果 → 预览产物。右上角齿轮打开二级窗口填 Access Key。
 */
import { resolveHostUrl } from './host-url.js'
import { makeDraggable } from './draggable.js'

const BASE = '/api/dsh-remote-dafeiyu/xyq'
const PRICE_PER_SECOND: Record<string, number> = {
  'Seedance_2.0_mini_lite': 4,
  'Seedance_2.0_mini': 6,
  'Seedance_2.5': 20,
  'Seedance_2.5_draft': 2,
  'seedance2.0_vision': 12,
  'seedance2.0_fast_vision': 8,
}
const PRICE_PER_IMAGE: Record<string, number> = {
  '智能图片V2.5 Fast': 2,
  '智能图片V2.5 Pro': 6,
}

/** Tripo 3D 路由（长任务：一次 POST 跑完 3~6 分钟）。 */
const TRIPO_BASE = '/api/dsh-remote-dafeiyu/xyq/tripo'
const TRIPO_MODELS: ReadonlyArray<{ value: string; text: string }> = [
  { value: 'P2', text: 'P2（默认，可编辑低模）' },
  { value: 'H3.5', text: 'H3.5（高精度）' },
  { value: 'H3.1', text: 'H3.1' },
  { value: 'P1', text: 'P1' },
]
const TRIPO_FORMATS: ReadonlyArray<{ value: string; text: string }> = [
  { value: 'glb', text: 'GLB' },
  { value: 'fbx', text: 'FBX' },
  { value: 'obj', text: 'OBJ' },
  { value: 'stl', text: 'STL' },
]

/** OpenBone 2D 骨骼动画路由（MIT 免费，无授权）。 */
const OPENBONE_BASE = '/api/dsh-remote-dafeiyu/xyq/openbone'
const OPENBONE_FORMATS: ReadonlyArray<{ value: string; text: string }> = [
  { value: 'spritesheet', text: 'spritesheet（引擎序列帧）' },
  { value: 'json', text: 'json（骨架数据）' },
  { value: 'atlas', text: 'atlas（图集）' },
  { value: 'web', text: 'web（网页单文件）' },
  { value: 'gif', text: 'gif（预览动图）' },
  { value: 'mp4', text: 'mp4（视频）' },
  { value: 'png', text: 'png（逐帧 ZIP）' },
]
const OPENBONE_ENGINES: ReadonlyArray<{ value: string; text: string }> = [
  { value: 'generic', text: 'generic' },
  { value: 'unity', text: 'unity' },
  { value: 'godot', text: 'godot' },
  { value: 'flutter', text: 'flutter' },
]

type Channel = 'xyq' | 'jimeng' | 'tripo' | 'openbone'

interface ModelOption {
  type: 'image' | 'video'
  /** 提交/查询用的标识：生图=完整名称；生视频=模型 key。 */
  key: string
  name: string
}

export interface XyqQuickHandle {
  open(): void
  dispose(): void
}

async function getJson(path: string): Promise<Record<string, unknown>> {
  const response = await fetch(resolveHostUrl(path), { signal: AbortSignal.timeout(30_000) })
  return (await response.json()) as Record<string, unknown>
}

/** 拼一个「文字 + 下拉」小块（样式和现有 .params 一致），返回 select 供调用方读值。 */
function makeLabeledSelect(
  doc: Document,
  parent: HTMLElement,
  label: string,
  values: ReadonlyArray<{ value: string; text: string }>,
): HTMLSelectElement {
  const wrapper = doc.createElement('label')
  wrapper.style.display = 'block'
  const text = doc.createElement('span')
  text.className = 'line'
  text.textContent = label
  const select = doc.createElement('select')
  for (const item of values) {
    const option = doc.createElement('option')
    option.value = item.value
    option.textContent = item.text
    select.appendChild(option)
  }
  wrapper.append(text, select)
  parent.appendChild(wrapper)
  return select
}

async function postJson(path: string, body: unknown): Promise<Record<string, unknown>> {
  const response = await fetch(resolveHostUrl(path), {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-drc-pair': '1' },
    body: JSON.stringify(body),
  })
  return (await response.json()) as Record<string, unknown>
}

export function mountXyqQuick(): XyqQuickHandle {
  const doc = (globalThis as { document?: Document }).document
  if (!doc || !doc.body) return { open: () => {}, dispose: () => {} }

  const styleId = 'dafeiyu-xyq-quick-style'
  doc.getElementById(styleId)?.remove()
  const style = doc.createElement('style')
  style.id = styleId
  style.textContent = `
#dafeiyu-xyq-quick { position: fixed; right: 24px; top: 10vh; width: min(620px, 92vw); max-height: 84vh; overflow: auto; padding: 18px;
  border-radius: 12px; border: 1px solid #1f3b63;
  background: #0d1117; color: #7fb0ff;
  box-shadow: 0 12px 36px rgba(0,0,0,.45); font-size: 14px; line-height: 1.6; z-index: 2147483001; display: none; }
#dafeiyu-xyq-quick.open { display: block; }
#dafeiyu-xyq-quick .head { display: flex; align-items: center; flex-wrap: wrap; row-gap: 6px; gap: 8px; margin-bottom: 8px; font-weight: 600; }
#dafeiyu-xyq-quick .head .grow { flex: 1; }
#dafeiyu-xyq-quick .head button { background: transparent; border: 0; color: inherit; cursor: pointer; font-size: 14px; }
#dafeiyu-xyq-quick textarea { width: 100%; box-sizing: border-box; min-height: 70px; resize: vertical; padding: 8px;
  border-radius: 8px; border: 1px solid #1f3b63; background: transparent; color: inherit; font: inherit; }
#dafeiyu-xyq-quick select, #dafeiyu-xyq-quick input { width: 100%; box-sizing: border-box; padding: 6px 8px; margin-top: 6px;
  border-radius: 8px; border: 1px solid #1f3b63; background: transparent; color: inherit; font: inherit; }
#dafeiyu-xyq-quick .params { display: flex; flex-direction: column; gap: 0; margin-top: 6px; }
#dafeiyu-xyq-quick .line { color: #5f8fe0; margin-top: 6px; font-size: 12px; }
#dafeiyu-xyq-quick .actions { display: flex; gap: 8px; margin-top: 10px; }
#dafeiyu-xyq-quick .actions button { flex: 1; padding: 7px 10px; border-radius: 8px; border: 0; cursor: pointer;
  background: #4b7bec; color: #fff; font-size: 13px; }
#dafeiyu-xyq-quick .actions button.ghost { background: #13233f; color: #8ab4ff; }
#dafeiyu-xyq-quick .result { margin-top: 10px; display: flex; flex-direction: column; gap: 8px; }
#dafeiyu-xyq-quick .result img, #dafeiyu-xyq-quick .result video { max-width: 100%; border-radius: 8px; }
#dafeiyu-xyq-quick .status { margin-top: 6px; font-size: 12px; color: #4b7bec; }
#dafeiyu-xyq-settings { position: fixed; inset: 0; background: rgba(0,0,0,.45); display: none; align-items: center;
  justify-content: center; z-index: 2147483002; }
#dafeiyu-xyq-settings.open { display: flex; }
#dafeiyu-xyq-settings .box { width: 320px; padding: 14px; border-radius: 12px; border: 1px solid #1f3b63;
  background: #0d1117; color: #7fb0ff; font-size: 13px; }
#dafeiyu-xyq-settings .box .title { font-weight: 600; margin-bottom: 8px; }
#dafeiyu-xyq-settings .box input { width: 100%; box-sizing: border-box; padding: 6px 8px; margin-top: 6px; border-radius: 8px;
  border: 1px solid #1f3b63; background: transparent; color: inherit; font: inherit; }
#dafeiyu-xyq-settings .box .row { display: flex; gap: 8px; margin-top: 10px; justify-content: flex-end; }
#dafeiyu-xyq-settings .box button { padding: 5px 12px; border-radius: 8px; border: 1px solid #1f3b63;
  background: transparent; color: inherit; cursor: pointer; font-size: 13px; }

  /* 白底蓝字覆盖（0.31） */
  #dafeiyu-xyq-quick { background: #ffffff !important; color: #1d4ed8 !important; border-color: #c7d9f7 !important; }
  #dafeiyu-xyq-quick textarea, #dafeiyu-xyq-quick select, #dafeiyu-xyq-quick input { background: #ffffff !important; color: #1d3f8f !important; border-color: #c7d9f7 !important; }
  #dafeiyu-xyq-quick .line, #dafeiyu-xyq-quick .status { color: #4a6bb3 !important; }
  #dafeiyu-xyq-quick .actions button { background: #1d4ed8 !important; color: #ffffff !important; }
  #dafeiyu-xyq-quick .actions button.ghost { background: #eaf1ff !important; color: #1d4ed8 !important; }
  #dafeiyu-xyq-quick .head button { color: #1d4ed8 !important; }
  #dafeiyu-xyq-settings .box { background: #ffffff !important; color: #1d4ed8 !important; border-color: #c7d9f7 !important; }
  #dafeiyu-xyq-settings .box input { background: #ffffff !important; color: #1d3f8f !important; border-color: #c7d9f7 !important; }
  #dafeiyu-xyq-settings .box button { background: #eaf1ff !important; color: #1d4ed8 !important; border-color: #c7d9f7 !important; }
`
  doc.head.appendChild(style)

  const panel = doc.createElement('div')
  panel.id = 'dafeiyu-xyq-quick'
  const head = doc.createElement('div')
  head.className = 'head'
  const title = doc.createElement('span')
  title.className = 'grow'
  title.textContent = '肥鱼做梦'
  const gear = doc.createElement('button')
  gear.type = 'button'
  gear.textContent = '⚙'
  gear.title = '设置 Access Key'
  const close = doc.createElement('button')
  close.type = 'button'
  close.textContent = '✕'
  head.append(title, gear, close)

  const prompt = doc.createElement('textarea')
  prompt.placeholder = '描述你要生成的内容（用户原话，不要扩写）'
  const channelSelect = doc.createElement('select')
  channelSelect.title = '生成通道（跟设置页「默认通道」同步）'
  for (const [value, label] of [['xyq', '小云雀'], ['jimeng', '即梦'], ['tripo', 'Tripo 3D'], ['openbone', 'OpenBone 2D']] as const) {
    const option = doc.createElement('option')
    option.value = value
    option.textContent = `通道：${label}`
    channelSelect.appendChild(option)
  }
  const modelSelect = doc.createElement('select')
  const params = doc.createElement('div')
  params.className = 'params'
  const estimate = doc.createElement('div')
  estimate.className = 'line'
  const balance = doc.createElement('div')
  balance.className = 'line'
  const actions = doc.createElement('div')
  actions.className = 'actions'
  const generate = doc.createElement('button')
  generate.type = 'button'
  generate.textContent = '生成'
  const refreshBtn = doc.createElement('button')
  refreshBtn.type = 'button'
  refreshBtn.className = 'ghost'
  refreshBtn.textContent = '刷新余额'
  actions.append(generate, refreshBtn)
  const status = doc.createElement('div')
  status.className = 'status'
  const result = doc.createElement('div')
  result.className = 'result'
  // Tripo 3D 专用区块：只有选中 tripo 时才显示，xyq/jimeng 一行不动
  const tripoBlock = doc.createElement('div')
  tripoBlock.className = 'params'
  tripoBlock.style.display = 'none'
  const tripoModelSelect = makeLabeledSelect(doc, tripoBlock, '3D 模型', TRIPO_MODELS)
  const tripoFormatSelect = makeLabeledSelect(doc, tripoBlock, '产物格式', TRIPO_FORMATS)
  /*
   * 参考图输入（0.16.0 补）：一行一个本地绝对路径。
   * 0 行 = 文生 3D（用上面的 prompt）；1 行 = image-to-model；2~4 行 = multiview-to-model。
   * 视角由 CLI 按**文件名**识别（front/back/left/right 或 正面/背面/左/右），认不出就按
   * front,left,back,right 的位置顺序猜——所以多图时提示语把这条规矩写出来。
   */
  const tripoImagesLabel = doc.createElement('label')
  tripoImagesLabel.className = 'field'
  tripoImagesLabel.textContent = '参考图（可选，一行一个本地路径；留空=文生 3D）'
  tripoImagesLabel.style.display = 'block'
  tripoImagesLabel.style.marginTop = '8px'
  const tripoImages = doc.createElement('textarea')
  tripoImages.placeholder = 'C:\\图片\\角色_正面.png\nC:\\图片\\角色_左.png\nC:\\图片\\角色_背面.png\nC:\\图片\\角色_右.png'
  tripoImages.rows = 4
  tripoImages.style.width = '100%'
  tripoImages.style.boxSizing = 'border-box'
  tripoImages.style.fontFamily = 'inherit'
  tripoImages.style.fontSize = '12px'
  tripoImages.style.resize = 'vertical'
  const tripoImagesHint = doc.createElement('div')
  tripoImagesHint.className = 'status'
  tripoImagesHint.textContent = '多图时按文件名认视角（front/背面/左/右…）；认不出就按 正、左、背、右 排序。'
  tripoBlock.append(tripoImagesLabel, tripoImages, tripoImagesHint)
  /** 把文本框切成路径数组：去空行、去首尾空白、去引号。 */
  const readTripoImages = (): string[] => tripoImages.value.split(/\r?\n/).map((one) => one.trim().replace(/^["']|["']$/g, '')).filter((one) => one !== '')
  // OpenBone 专用区块：只有选中 openbone 时显示。输入是 .obone 路径，不是提示词。
  const obBlock = doc.createElement('div')
  obBlock.className = 'params'
  obBlock.style.display = 'none'
  const obFormatSelect = makeLabeledSelect(doc, obBlock, '导出格式', OPENBONE_FORMATS)
  const obEngineSelect = makeLabeledSelect(doc, obBlock, '引擎（spritesheet）', OPENBONE_ENGINES)
  const obInputLabel = doc.createElement('label')
  obInputLabel.className = 'field'
  obInputLabel.textContent = '.obone 文件路径'
  obInputLabel.style.display = 'block'
  obInputLabel.style.marginTop = '8px'
  const obInput = doc.createElement('input')
  obInput.type = 'text'
  obInput.placeholder = 'C:\\工程\\hero.obone'
  obInput.style.width = '100%'
  obInput.style.boxSizing = 'border-box'
  obInput.style.fontSize = '12px'
  obBlock.append(obInputLabel, obInput)
  const obHint = doc.createElement('div')
  obHint.className = 'status'
  obHint.textContent = '导入 Spine / 自动绑骨 / 渲染单帧请让 agent 调 openbone_* 工具。'
  obBlock.append(obHint)
  panel.append(head, prompt, channelSelect, modelSelect, params, estimate, tripoBlock, obBlock, balance, actions, status, result)
  doc.body.appendChild(panel)
  makeDraggable(panel, head, 'xyq')

  // 设置二级窗口
  const overlay = doc.createElement('div')
  overlay.id = 'dafeiyu-xyq-settings'
  const box = doc.createElement('div')
  box.className = 'box'
  const boxTitle = doc.createElement('div')
  boxTitle.className = 'title'
  boxTitle.textContent = '小云雀 Access Key'
  const keyInput = doc.createElement('input')
  keyInput.type = 'password'
  keyInput.placeholder = '粘贴 Access Key'
  const keyHint = doc.createElement('div')
  keyHint.className = 'line'
  keyHint.textContent = '在 小云雀官网 → ⚡CLI/API → API → 管理 Access Key 新建'
  const boxRow = doc.createElement('div')
  boxRow.className = 'row'
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  cancel.textContent = '取消'
  const saveKey = doc.createElement('button')
  saveKey.type = 'button'
  saveKey.textContent = '保存'
  boxRow.append(cancel, saveKey)
  box.append(boxTitle, keyInput, keyHint, boxRow)
  overlay.appendChild(box)
  doc.body.appendChild(overlay)

  let options: ModelOption[] = []
  let paramSpec: { ratio?: { options: Array<string | number>; labels?: Record<string, string>; default?: string | number }; resolution?: { options: string[]; default?: string }; duration?: { min: number; max: number; default: number } } = {}
  let busy = false
  let pollTimer: ReturnType<typeof setInterval> | undefined

  const clearPoll = (): void => {
    if (pollTimer) clearInterval(pollTimer)
    pollTimer = undefined
  }
  const setStatus = (text: string): void => {
    status.textContent = text
  }

  const selected = (): ModelOption | undefined => {
    const value = modelSelect.value
    return options.find((entry) => `${entry.type}::${entry.key}` === value)
  }

  const currentChannel = (): Channel => {
    const value = channelSelect.value
    if (value === 'jimeng') return 'jimeng'
    if (value === 'tripo') return 'tripo'
    if (value === 'openbone') return 'openbone'
    return 'xyq'
  }
  const channelLabel = (): string => {
    const channel = currentChannel()
    if (channel === 'tripo') return 'Tripo 3D'
    if (channel === 'openbone') return 'OpenBone'
    return channel === 'jimeng' ? '即梦' : '小云雀'
  }
  /** 切成给生图/生视频的通道名（tripo / openbone 不走那些路由）。 */
  const mediaChannel = (): 'xyq' | 'jimeng' => (currentChannel() === 'jimeng' ? 'jimeng' : 'xyq')
  /** 显隐：tripo 时藏生图/生视频专用控件，显示 3D 区块。 */
  const syncChannelUi = (): void => {
    const is3d = currentChannel() === 'tripo'
    modelSelect.style.display = is3d ? 'none' : ''
    params.style.display = is3d ? 'none' : ''
    estimate.style.display = is3d ? 'none' : ''
    tripoBlock.style.display = is3d ? '' : 'none'
    const isOb = currentChannel() === 'openbone'
    obBlock.style.display = isOb ? '' : 'none'
    prompt.style.display = isOb ? 'none' : ''
    generate.textContent = is3d ? '生成 3D' : isOb ? '导出' : '生成'
  }

  const refreshBalance = async (): Promise<void> => {
    try {
      // Tripo 另走一条查积分的路由，不碰小云雀/即梦那条
      if (currentChannel() === 'tripo') {
        // 面板同时要「登录没登录」+「多少积分」：一次 status 就都拿到了
        // （status 内部会先探登录态，登录了才去查余额；比单查 balance 多一次 CLI，但省一条往返）。
        const answer = await getJson(`${TRIPO_BASE}?what=status`)
        if (answer.ok !== true) {
          balance.textContent = String(answer.message ?? answer.error ?? 'Tripo 状态读取失败')
          return
        }
        // 后端约定：available/probe 拿不到 CLI，loggedIn=null 表示「没探出来」，不是「没登录」
        const installed = answer.available === true
        const login = answer.loggedIn === true ? '已登录' : answer.loggedIn === false ? '未登录（点右侧「登录」）' : '登录态未知'
        const remain = answer.balance === null || answer.balance === undefined || answer.balance === '' ? '未知' : String(answer.balance)
        balance.textContent = installed
          ? `Tripo 3D：${login} ｜ 剩余积分 ${remain}`
          : `Tripo 3D：未安装 CLI（${String(answer.message ?? '先装 tripo-cli')}）`
        return
      }
      const answer = await getJson(`${BASE}/balance?channel=${mediaChannel()}`)
      balance.textContent =
        answer.ok === true
          ? `剩余积分（${channelLabel()}）：${String(answer.totalRemain ?? '未知')}`
          : String(answer.message ?? '余额读取失败')
    } catch (error) {
      balance.textContent = `余额读取失败：${String((error as Error)?.message ?? error)}`
    }
  }

  const loadModels = async (): Promise<void> => {
    setStatus('正在读取模型…')
    try {
      // 按**当前通道**拉模型（两条通道的模型名不通用，0.11.0）
      const channel = mediaChannel()
      const [images, videos] = await Promise.all([
        getJson(`${BASE}/models?type=image&channel=${channel}`),
        getJson(`${BASE}/models?type=video&channel=${channel}`),
      ])
      if (images.ok === false || videos.ok === false) {
        const why = String(images.message ?? images.error ?? videos.message ?? videos.error ?? '')
        setStatus(`${channelLabel()} 模型读取失败：${why}`)
      }
      const list: ModelOption[] = []
      for (const row of Array.isArray(images.models) ? (images.models as Array<Record<string, unknown>>) : []) {
        if (typeof row.name !== 'string') continue
        // 即梦的图片模型 key ≠ 显示名（gpt_image_2_6_sunburst / 图片模型 2.6 Pro），
        // 提交必须带 key；小云雀图片模型只回 name（key 缺省），才回落到 name。
        list.push({ type: 'image', key: typeof row.key === 'string' && row.key !== '' ? row.key : row.name, name: row.name })
      }
      for (const row of Array.isArray(videos.models) ? (videos.models as Array<Record<string, unknown>>) : []) {
        if (typeof row.name !== 'string') continue
        list.push({ type: 'video', key: typeof row.key === 'string' && row.key !== '' ? row.key : row.name, name: row.name })
      }
      options = list
      modelSelect.textContent = ''
      for (const option of options) {
        const element = doc.createElement('option')
        element.value = `${option.type}::${option.key}`
        element.textContent = `${option.type === 'image' ? '🖼 ' : '🎬 '}${option.name}`
        modelSelect.appendChild(element)
      }
      if (options.length > 0) await onModelChange()
      else
        setStatus(
          mediaChannel() === 'jimeng'
            ? '即梦没有可用模型：先让 agent 跑 xyq_canvas({action:"status"}) 或 xyq_balance({channel:"jimeng"}) 确认登录态（未登录要先授权），再重试；模型名两条通道不通用。'
            : '小云雀没有可用模型：先确认设置页已填 Access Key（xyq_balance 可复检），模型名两条通道不通用。',
        )
    } catch (error) {
      setStatus(`读取模型失败：${String((error as Error)?.message ?? error)}`)
    }
  }

  const fillSelect = (label: string, values: Array<{ value: string; text: string }>, current?: string): HTMLSelectElement => {
    const wrapper = doc.createElement('label')
    wrapper.style.display = 'block'
    const text = doc.createElement('span')
    text.className = 'line'
    text.textContent = label
    const select = doc.createElement('select')
    for (const value of values) {
      const element = doc.createElement('option')
      element.value = value.value
      element.textContent = value.text
      select.appendChild(element)
    }
    if (current !== undefined && values.some((value) => value.value === String(current))) select.value = String(current)
    wrapper.append(text, select)
    params.appendChild(wrapper)
    return select
  }

  const updateEstimate = (): void => {
    const option = selected()
    if (!option) {
      estimate.textContent = '预计消耗：—'
      return
    }
    if (option.type === 'video') {
      const duration = Number((panel.querySelector('select[data-param="duration"]') as HTMLSelectElement | null)?.value ?? paramSpec.duration?.default ?? 5)
      const price = PRICE_PER_SECOND[option.key] ?? Object.entries(PRICE_PER_SECOND).find(([key]) => option.key === key)?.[1]
      estimate.textContent = price ? `预计消耗：约 ${duration * price} 积分（${duration}s × ${price}/s，参考）` : '预计消耗：以实际扣费为准'
    } else {
      const count = Number((panel.querySelector('select[data-param="count"]') as HTMLSelectElement | null)?.value ?? 1)
      const price = PRICE_PER_IMAGE[option.name]
      estimate.textContent = price ? `预计消耗：约 ${count * price} 积分（参考）` : '预计消耗：以实际扣费为准'
    }
  }

  const onModelChange = async (): Promise<void> => {
    const option = selected()
    params.textContent = ''
    paramSpec = {}
    updateEstimate()
    if (!option) return
    setStatus('正在读取模型参数…')
    try {
      const answer = await getJson(`${BASE}/describe?name=${encodeURIComponent(option.key)}&type=${option.type}&channel=${mediaChannel()}`)
      if (answer.ok !== true) {
        setStatus(String(answer.message ?? '读取模型参数失败'))
        return
      }
      const model = (answer.model ?? {}) as Record<string, any>
      paramSpec.ratio = model.ratio
      paramSpec.resolution = model.resolution
      paramSpec.duration = model.duration
      if (option.type === 'image') {
        if (model.ratio?.options) {
          const labels = model.ratio.option_labels ?? {}
          fillSelect('比例', model.ratio.options.map((value: string | number) => ({ value: String(value), text: String(labels[String(value)] ?? String(value)) })), model.ratio.default)
        }
        if (model.resolution?.options) {
          fillSelect('分辨率', model.resolution.options.map((value: string) => ({ value, text: value })), model.resolution.default)
        }
        fillSelect('数量', [1, 2, 3, 4].map((n) => ({ value: String(n), text: String(n) + ' 张' })), '1')
      } else {
        if (model.duration) {
          const min = Number(model.duration.min ?? 4)
          const max = Number(model.duration.max ?? 10)
          const values: Array<{ value: string; text: string }> = []
          for (let d = min; d <= max; d += 1) values.push({ value: String(d), text: `${d} 秒` })
          const select = fillSelect('时长', values, model.duration.default ?? min)
          select.dataset.param = 'duration'
          select.addEventListener('change', updateEstimate)
        }
        if (model.ratio?.options) {
          const labels = model.ratio.option_labels ?? {}
          fillSelect('画幅比例', model.ratio.options.map((value: string | number) => ({ value: String(value), text: String(labels[String(value)] ?? String(value)) })), model.ratio.default)
        }
        if (model.resolution?.options) {
          fillSelect('分辨率', model.resolution.options.map((value: string) => ({ value, text: value })), model.resolution.default)
        }
      }
      // 数量选择也要触发估价
      const countSelect = params.querySelector('select:last-of-type') as HTMLSelectElement | null
      if (countSelect && option.type === 'image') countSelect.addEventListener('change', updateEstimate)
      setStatus('')
      updateEstimate()
    } catch (error) {
      setStatus(`读取模型参数失败：${String((error as Error)?.message ?? error)}`)
    }
  }

  const readParam = (index: number): string | undefined => {
    const selects = params.querySelectorAll('select')
    const element = selects[index] as HTMLSelectElement | undefined
    return element?.value
  }

  /** Tripo 3D：长任务，一次 POST 跑完 3~6 分钟，返回直接带文件。 */
  const startTripo = async (): Promise<void> => {
    const text = prompt.value.trim()
    const images = readTripoImages()
    // 图生 3D 不吃 prompt：有图就可以空提示词；无图必须有 prompt。
    if (images.length === 0 && text === '') return setStatus('写 prompt（文生 3D）或填参考图路径（图生 3D）')
    if (images.length > 4) return setStatus(`多视图最多 4 张，现在填了 ${images.length} 张`)
    busy = true
    generate.disabled = true
    clearPoll()
    result.textContent = ''
    setStatus(images.length === 0 ? '生成中（文生 3D）…这步要几分钟，别关页面' : `生成中（图生 3D，${images.length} 张参考图）…这步要几分钟，别关页面`)
    try {
      const answer = await postJson(`${TRIPO_BASE}/generate`, {
        prompt: text,
        model: tripoModelSelect.value,
        format: tripoFormatSelect.value,
        ...(images.length === 0 ? {} : { images }),
      })
      if (answer.ok !== true) throw new Error(String(answer.message ?? answer.error ?? '生成失败'))
      const files = (Array.isArray(answer.files) ? answer.files : []).filter((file): file is string => typeof file === 'string' && file !== '')
      if (files.length === 0) {
        const taskId = String(answer.taskId ?? '')
        setStatus(taskId === '' ? '已提交，但没拿到文件路径' : `已提交，任务：${taskId}（产物还没落盘）`)
      } else {
        setStatus(typeof answer.message === 'string' && answer.message !== '' ? answer.message : '已完成')
        for (const file of files) {
          const line = doc.createElement('div')
          line.className = 'line'
          line.textContent = file
          line.style.wordBreak = 'break-all'
          result.appendChild(line)
        }
      }
    } catch (error) {
      setStatus(`生成失败：${String((error as Error)?.message ?? error)}`)
    } finally {
      busy = false
      generate.disabled = false
      if (currentChannel() === 'tripo') void refreshBalance()
    }
  }

  /** OpenBone：导出 .obone（长任务）。 */
  const startOpenBone = async (): Promise<void> => {
    const input = obInput.value.trim()
    if (input === '') return setStatus('先填 .obone 文件路径')
    const format = obFormatSelect.value
    busy = true
    generate.disabled = true
    clearPoll()
    result.textContent = ''
    setStatus(`导出中（${format}）…精灵图/视频可能要几分钟`)
    try {
      const answer = await postJson(`${OPENBONE_BASE}`, {
        action: 'export',
        input,
        format,
        ...(format === 'spritesheet' ? { engine: obEngineSelect.value } : {}),
      })
      if (answer.ok !== true) throw new Error(String(answer.message ?? answer.error ?? '导出失败'))
      const files = (Array.isArray(answer.files) ? answer.files : []).filter((f): f is string => typeof f === 'string' && f !== '')
      setStatus(files.length === 0 ? String(answer.message ?? '已完成，但没拿到产物路径') : `完成，${files.length} 个文件`)
      for (const file of files) {
        const line = doc.createElement('div')
        line.className = 'line'
        line.textContent = file
        line.style.wordBreak = 'break-all'
        result.appendChild(line)
      }
    } catch (error) {
      setStatus(`导出失败：${String((error as Error)?.message ?? error)}`)
    } finally {
      busy = false
      generate.disabled = false
    }
  }

  const appendResultFiles = (files: string[]): void => {
    for (const file of files) {
      const url = resolveHostUrl(`${BASE}/file?path=${encodeURIComponent(file)}`)
      if (/\.(png|jpe?g|webp)$/i.test(file)) {
        const img = doc.createElement('img')
        img.src = url
        result.appendChild(img)
      } else {
        const video = doc.createElement('video')
        video.src = url
        video.controls = true
        result.appendChild(video)
      }
    }
  }

  const startGenerate = async (): Promise<void> => {
    if (busy) return
    if (currentChannel() === 'tripo') return startTripo()
    if (currentChannel() === 'openbone') return startOpenBone()
    const option = selected()
    const text = prompt.value.trim()
    if (!option) return setStatus('先选一个模型')
    if (text === '') return setStatus('先写 prompt')
    busy = true
    generate.disabled = true
    clearPoll()
    result.textContent = ''
    setStatus('提交中…')
    try {
      const payload: Record<string, unknown> = { type: option.type, prompt: text, model: option.key, sessionKey: 'xyq-panel', channel: mediaChannel() }
      if (option.type === 'image') {
        const selects = params.querySelectorAll('select')
        if (selects[0]) payload.ratio = (selects[0] as HTMLSelectElement).value
        if (selects[1]) payload.resolution = (selects[1] as HTMLSelectElement).value
        if (selects[2]) payload.count = Number((selects[2] as HTMLSelectElement).value)
      } else {
        const selects = params.querySelectorAll('select')
        let i = 0
        if (paramSpec.duration) payload.duration = Number((selects[i++] as HTMLSelectElement).value)
        if (paramSpec.ratio) payload.ratio = (selects[i++] as HTMLSelectElement).value
        if (paramSpec.resolution) payload.resolution = (selects[i++] as HTMLSelectElement).value
      }
      const answer = await postJson(`${BASE}/generate`, payload)
      if (answer.ok !== true) throw new Error(String(answer.message ?? answer.error ?? '提交失败'))
      // 即梦通道是一次性同步命令（路由回 mode:'sync' + files），没有 threadId/runId，不能按云雀那套去轮询。
      const syncFiles = (Array.isArray(answer.files) ? answer.files : []).filter((file): file is string => typeof file === 'string' && file !== '')
      if (answer.mode === 'sync' || (answer.threadId === undefined && syncFiles.length > 0)) {
        busy = false
        generate.disabled = false
        setStatus(syncFiles.length > 0 ? '已完成' : '已完成，但没拿到产物路径')
        appendResultFiles(syncFiles)
        void refreshBalance()
        return
      }
      const threadId = String(answer.threadId ?? '')
      const runId = String(answer.runId ?? '')
      if (!threadId || !runId) throw new Error('没有拿到任务 id')
      setStatus('已提交，等待出片…')
      void refreshBalance()
      const started = Date.now()
      pollTimer = setInterval(() => {
        void (async () => {
          try {
            const state = await getJson(`${BASE}/result?threadId=${encodeURIComponent(threadId)}&runId=${encodeURIComponent(runId)}`)
            if (state.ok !== true) throw new Error(String(state.message ?? '查询失败'))
            const st = String(state.status ?? '')
            if (st === 'succeeded') {
              clearPoll()
              busy = false
              generate.disabled = false
              setStatus('已完成')
              appendResultFiles((Array.isArray(state.files) ? state.files : []).filter((file): file is string => typeof file === 'string'))
              void refreshBalance()
            } else if (st === 'failed' || st === 'canceled' || st === 'interrupted') {
              clearPoll()
              busy = false
              generate.disabled = false
              setStatus(`任务${st === 'canceled' ? '被取消' : '失败'}`)
            } else if (Date.now() - started > 15 * 60_000) {
              clearPoll()
              busy = false
              generate.disabled = false
              setStatus('等待超时，任务可能还在跑；稍后到网页端查看')
            } else {
              setStatus(`生成中…（${Math.round((Date.now() - started) / 1000)}s）`)
            }
          } catch (error) {
            clearPoll()
            busy = false
            generate.disabled = false
            setStatus(`查询失败：${String((error as Error)?.message ?? error)}`)
          }
        })()
      }, 2500)
    } catch (error) {
      busy = false
      generate.disabled = false
      setStatus(`生成失败：${String((error as Error)?.message ?? error)}`)
    }
  }

  modelSelect.addEventListener('change', () => void onModelChange())
  channelSelect.addEventListener('change', () => {
    // 切通道：模型名不通用，先清空再按新通道重拉（连同余额）
    options = []
    modelSelect.textContent = ''
    params.textContent = ''
    paramSpec = {}
    updateEstimate()
    syncChannelUi()
    if (currentChannel() === 'tripo') {
      // Tripo 不拉生图/生视频模型，只看积分
      setStatus('已切到 Tripo 3D')
      void refreshBalance()
      return
    }
    setStatus(`已切到 ${channelLabel()}，正在读取模型…`)
    void loadModels()
    void refreshBalance()
  })
  generate.addEventListener('click', () => void startGenerate())
  refreshBtn.addEventListener('click', () => void refreshBalance())
  close.addEventListener('click', () => panel.classList.remove('open'))
  gear.addEventListener('click', async () => {
    overlay.classList.add('open')
    keyInput.value = ''
    try {
      const answer = await getJson(`${BASE}/config`)
      const cfg = (answer.config ?? {}) as Record<string, unknown>
      keyHint.textContent = cfg.accessKeySet === true ? `已设置（${String(cfg.accessKeyHint ?? '')}），重新输入会覆盖` : '尚未设置'
    } catch {
      /* 忽略 */
    }
  })
  cancel.addEventListener('click', () => overlay.classList.remove('open'))
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) overlay.classList.remove('open')
  })
  saveKey.addEventListener('click', async () => {
    const value = keyInput.value.trim()
    if (value === '') return
    try {
      const answer = await postJson(`${BASE}/config`, { accessKey: value })
      if (answer.ok !== true) throw new Error(String(answer.error ?? '保存失败'))
      keyInput.value = ''
      overlay.classList.remove('open')
      setStatus('Access Key 已保存')
      await refreshBalance()
    } catch (error) {
      keyHint.textContent = `保存失败：${String((error as Error)?.message ?? error)}`
    }
  })

  const onClick = (event: MouseEvent): void => {
    if (!panel.classList.contains('open')) return
    const target = event.target as Node | null
    if (target && panel.contains(target)) return
    panel.classList.remove('open')
  }
  doc.addEventListener('click', onClick)

  let channelSynced = false

  return {
    open(): void {
      panel.classList.add('open')
      // 首次打开：通道跟设置页的「默认通道」对齐，再拉模型与余额
      if (!channelSynced) {
        channelSynced = true
        void (async () => {
          try {
            const answer = await getJson(`${BASE}/config`)
            const cfg = (answer.config ?? {}) as Record<string, unknown>
            if (cfg.defaultChannel === 'jimeng') channelSelect.value = 'jimeng'
            else channelSelect.value = 'xyq'
          } catch {
            /* 读不到就按默认 xyq */
          }
          syncChannelUi()
          await refreshBalance()
          await loadModels()
        })()
        return
      }
      void refreshBalance()
      if (options.length === 0 && currentChannel() !== 'tripo') void loadModels()
    },
    dispose(): void {
      clearPoll()
      doc.removeEventListener('click', onClick)
      panel.remove()
      overlay.remove()
      style.remove()
    },
  }
}
