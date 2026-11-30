/**
 * vision/geometry —— 纯算术：SOM 网格、坐标归一、zoom 坐标链。
 *
 * 为什么单独一层：这些是**判据要逐像素核对**的东西（规格 §5.2/§5.3），
 * 混在 service 里就会被网络/模型噪声盖住，测试也没法无容差断言。
 * 这里全部是纯函数：输入尺寸/框，输出格子号与像素框，不碰 IO。
 */

export interface ImageSize {
  width: number
  height: number
}

export interface Grid {
  rows: number
  cols: number
  /** 每个格子的宽/高（像素，取整后），格边 = round(c*w/cols) 推出来的实际间隔 */
  cell_size: [number, number]
}

export type Box = [number, number, number, number]

/** 第 i 条格边（左/上边界）：`round(i * length / count)`——与规格 §1 的 B 方案一致。 */
function edge(i: number, length: number, count: number): number {
  return Math.round((i * length) / count)
}

/** 行优先、1-based 的格子编号：`n = r*cols + c + 1`。 */
export function cellNumber(row: number, col: number, cols: number): number {
  return row * cols + col + 1
}

/** 计算网格；rows/cols 至少 1，最多 64（防止模型给的荒唐值把内存撑爆）。 */
export function computeGrid(size: ImageSize, rows = 4, cols = 4): Grid {
  const r = Math.min(64, Math.max(1, Math.round(rows)))
  const c = Math.min(64, Math.max(1, Math.round(cols)))
  const widthEdges = Array.from({ length: c + 1 }, (_, i) => edge(i, size.width, c))
  const heightEdges = Array.from({ length: r + 1 }, (_, i) => edge(i, size.height, r))
  return {
    rows: r,
    cols: c,
    cell_size: [widthEdges[1]! - widthEdges[0]!, heightEdges[1]! - heightEdges[0]!],
  }
}

/** 某个格子的像素框（半开区间）与中心点。n 从 1 开始；越界抛错。 */
export function cellBox(size: ImageSize, grid: Grid, n: number): { box: Box; center: [number, number] } {
  const total = grid.rows * grid.cols
  if (!Number.isInteger(n) || n < 1 || n > total) throw new Error(`格子编号不合法：${n}（范围 1..${total}）`)
  const index = n - 1
  const row = Math.floor(index / grid.cols)
  const col = index % grid.cols
  const x1 = edge(col, size.width, grid.cols)
  const x2 = edge(col + 1, size.width, grid.cols)
  const y1 = edge(row, size.height, grid.rows)
  const y2 = edge(row + 1, size.height, grid.rows)
  return { box: [x1, y1, x2, y2], center: [(x1 + x2) / 2, (y1 + y2) / 2] }
}

/**
 * 由「点」反查格子号（半开区间 `[x1,x2)`，最后一个格子含右边缘）。
 * 规格 §3 要求 `cell` 用中心点反查，这里就是那条实现。
 */
export function cellOfPoint(point: [number, number], size: ImageSize, grid: Grid): number {
  const [px, py] = point
  const pick = (value: number, length: number, count: number): number => {
    for (let i = 0; i < count; i += 1) {
      const start = edge(i, length, count)
      const end = edge(i + 1, length, count)
      const last = i === count - 1
      if (value >= start && (last ? value <= end : value < end)) return i
    }
    // 浮点越界（比如刚好等于 width）：夹到最后一格
    return value < 0 ? 0 : count - 1
  }
  return cellNumber(pick(py, size.height, grid.rows), pick(px, size.width, grid.cols), grid.cols)
}

/** 框归一：保证 x1<x2、y1<y2，并夹进图内（像素整数）。 */
export function normalizeBox(raw: unknown, size: ImageSize): Box | undefined {
  const values = Array.isArray(raw) ? raw.map((value) => Number(value)) : []
  if (values.length !== 4 || values.some((value) => !Number.isFinite(value))) return undefined
  const [ax, ay, bx, by] = values as [number, number, number, number]
  const x1 = Math.max(0, Math.min(size.width, Math.round(Math.min(ax, bx))))
  const x2 = Math.max(0, Math.min(size.width, Math.round(Math.max(ax, bx))))
  const y1 = Math.max(0, Math.min(size.height, Math.round(Math.min(ay, by))))
  const y2 = Math.max(0, Math.min(size.height, Math.round(Math.max(ay, by))))
  if (x2 <= x1 || y2 <= y1) return undefined
  return [x1, y1, x2, y2]
}

export function centerOf(box: Box): [number, number] {
  return [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]
}

export function areaOf(box: Box): number {
  return (box[2] - box[0]) * (box[3] - box[1])
}

/**
 * zoom 坐标链（规格 §1「抄 B 的 zoom」）：子图像素 ÷ scale + 父图原点。
 *
 * - `boxInView` 是**放大图本地像素**（parent 原点为 (0,0) 的那套坐标）
 * - `origin` 是父图（通常是根图）原点：从根图裁子图时用的 `[x1,y1]`
 * - 返回根图像素框；可递归（把这次的 box 当父图再裁）。
 *
 * 纯算术、无取整（规格 §5.3 要求逐像素相等）——要取整由调用方决定。
 */
export function viewBoxToRoot(boxInView: Box, origin: [number, number], scale: number): Box {
  if (!(scale > 0)) throw new Error(`scale 必须是正数，收到 ${scale}`)
  const [ox, oy] = origin
  return [
    ox + boxInView[0] / scale,
    oy + boxInView[1] / scale,
    ox + boxInView[2] / scale,
    oy + boxInView[3] / scale,
  ]
}

/** 反向：根图框 → 放大图本地像素（裁切 + 缩放要用它）。 */
export function rootBoxToView(rootBox: Box, origin: [number, number], scale: number): Box {
  if (!(scale > 0)) throw new Error(`scale 必须是正数，收到 ${scale}`)
  const [ox, oy] = origin
  return [
    (rootBox[0] - ox) * scale,
    (rootBox[1] - oy) * scale,
    (rootBox[2] - ox) * scale,
    (rootBox[3] - oy) * scale,
  ]
}

/** 给定 scale 与缩放框，算裁切参数（origin/size）——zoom 的实现就靠这三样。 */
export function zoomCropParams(rootBox: Box, size: ImageSize, scale: number): {
  origin: [number, number]
  src_box: Box
  view_size: [number, number]
} {
  const normalized = normalizeBox(rootBox, size)
  if (normalized === undefined) throw new Error(`zoom.box 不合法：${JSON.stringify(rootBox)}`)
  const viewWidth = Math.round((normalized[2] - normalized[0]) * scale)
  const viewHeight = Math.round((normalized[3] - normalized[1]) * scale)
  return { origin: [normalized[0], normalized[1]], src_box: normalized, view_size: [viewWidth, viewHeight] }
}
