---
name: dafeiyu-vision
description: 让大肥鱼"看懂图"：用 recognize_image 把本地图片交给外挂视觉模型。**默认返回结构化 JSON**（元素清单 + 原图像素框 + 格子号 + 内容寻址缓存）；要老式纯文本描述（含逐字转录）传 format:"text"。
---

# 大肥鱼识图：给 agent 的使用指南

识图走**外挂视觉模型**（OpenAI / Anthropic / Gemini 兼容接口，在设置页「大肥鱼 → 肥鱼识图」里配）。
2026-12-17 起网页版（白嫖豆包 / Gemini）整块迁去「肥鱼搜索」——识图不再走网页版。
你（agent）要做的只有一件事：**调 `recognize_image`**，别假装自己看到了图。

## 1. 什么时候该调

| 情况 | 做法 |
|---|---|
| 用户给了图片文件路径（`C:\…\x.png`、`/tmp/a.jpg`） | `recognize_image({ image_path })` |
| 用户把图贴进聊天、你收到「【图片识别】」开头的文本 | **不要再调**，那是别人替你看过的结果，直接基于它答 |
| 用户只描述图（没路径、也没粘图） | 先问路径；别凭空编图片内容 |
| 同一张图要问多个问题 | 调用一次拿完整描述，之后基于那段描述逐条回答（重复调用很慢） |

## 2. 工具

| 工具 | 干什么 | 什么时候用 |
|---|---|---|
| `recognize_image` | 识图主入口：`{ image_path, prompt? }`，返回描述 / 结构化 JSON | 常规使用 |
| `vision_guide` | 返回**本指南正文** | 上下文里没有本 skill 时兜底；或想确认最新口径 |

`recognize_image` 的 `prompt` 是**这一次**的指令（例如"只把这页的报错代码抄出来"），
不传就用设置页里那份默认提示词（要结构化描述 + 逐字转录）。

## 3. 它怎么工作

- 识图只走**外挂视觉模型**：设置页「大肥鱼 → 肥鱼识图」里配接口地址 / API Key / 模型名 / 协议。
- 网页版（白嫖豆包 / Gemini）已迁去「肥鱼搜索」：网页版登录、纯文本问答、`web_image_gen` 生图归那边。
- 单次几秒；工具 `timeoutMs` 180 秒（含结构化 JSON 的解析重试）。

## 4. 报错怎么读（别自己瞎猜）

| 报错里出现 | 真实原因 | 你该做什么 |
|---|---|---|
| `识图未开启` | 设置页总开关关着 | 告诉用户去「设置 → 肥鱼识图」打开开关 |
| `还没配置 API Key` | 没填 key | 让用户填 key（或换一个免 key 的模型） |
| `图片太大` | > 20MB | 让用户压缩后再发 |
| 其它上游错误（502 / 超时） | 外挂模型那边挂了 | 把原因原样转述给用户，别瞎猜 |

## 5. 限制（回答时别说满）

- 一次一张图；
- 识图结果是**别人（另一个模型）的描述**，可能有错；关键事实（金额、合同条款、报错原文）建议二次确认。

## 6. 更多

- 排障清单：`references/troubleshooting.md`

## 结构化读图：`format:"json"`（v2）

默认（不传 `format`）还是老的纯文本，**一个字都没变**。要「可引用的元素清单 + 像素框」时传 `format:"json"`：

```jsonc
recognize_image({
  image_path: "C:/shots/a.png",
  format: "json",
  mode: "ui",              // auto|ui|document|grounding|inventory（默认 auto）
  detail: "standard",      // brief|standard|verbose
  grid: { rows: 4, cols: 4 },
  zoom: { box: [100,200,300,400], scale: 3 },   // 或 zoom:{cell:7, scale:3}
  max_elements: 12,
  refresh: false           // true 跳过缓存
})
```

返回（仍是**字符串**，里面是 JSON）：

- `image.sha256 / width / height`、`caption / layout`；
- `elements[]`：`id`（el_1…）、`label`、`text`、`confidence`、**`box_px`（原图像素）**、`center_px`、`cell`（格号）、`area_px`；
- `zoom.children[]`：放大复核的子元素，`box_in_view`（放大图本地像素）+ `box_px`（换算回根图）；
- `cache: { hit, key, age_ms }`；`warnings[]`。

**纪律**：

1. **坐标只认根图**：`box_px/center_px` 一律原图像素；子图的要再走一次 `root = origin + px/scale`。
2. 同一张图同一个 prompt **只花一次钱**（按 `sha256(字节)` 做键 + 24h TTL）；改 `mode/detail/grid/zoom` 会换键重算，`refresh:true` 强制重算。
3. `cell` 用中心点按半开区间反查，适合说「第 7 格」这种引用。
4. 模型两次都吐不出合法 JSON ⇒ `ok:false`，**且不写缓存**（不会拿坏结果污染下次）。

### 已知边界：zoom 只支持 PNG

- PNG（截图/豆包产物）可 zoom；JPEG/WebP 会回 warning 并跳过子图（根图分析不受影响）。
- 要补 JPEG **只用纯 JS 的 `jpeg-js`**，别引 `sharp`；WebP 不做。

## 默认档 = 结构化 JSON（0.14.0 起）

`recognize_image` **不传 `format` 就是结构化**（元素清单 + 原图像素框 + 格子号 + 内容寻址缓存）；老式纯文本要**显式** `format:"text"`。

```jsonc
// ① 要坐标（默认档）
recognize_image({ image_path: "C:/shots/a.png" })
→ { ok, image:{sha256,width,height}, grid, elements:[{ box_px, center_px, cell }], cache }

// ② 要纯文本
recognize_image({ image_path: "C:/shots/a.png", format: "text" })
→ 一段描述（含逐字转录）
```

**内部纪律**：面板预览、「【图片识别】」注入那条走的是**路由 → `service.recognize`**，不经过工具层，
所以默认档翻转不影响它；以后任何需要纯文本的内部代码，一律直接调 `service.recognize` 或显式传 `format:"text"`，**不许靠默认值**。