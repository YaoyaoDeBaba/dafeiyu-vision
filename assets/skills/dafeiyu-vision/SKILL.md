---
name: dafeiyu-vision
description: 让大肥鱼"看懂图"：用 recognize_image 把本地图片交给外挂视觉模型、或交给本机浏览器里已登录的网页版豆包 / Gemini。**默认返回结构化 JSON**（元素清单 + 原图像素框 + 格子号 + 内容寻址缓存）；要老式纯文本描述（含逐字转录）传 format:"text"。用户说"看看这张图 / 这个截图 / 这个报错什么意思"并给了图片路径时用它；需要点准某个元素、要坐标、要放大复核也用它；识图是怎么配的、为什么报错、要不要白嫖网页版，按本文档查。
---

# 大肥鱼识图：给 agent 的使用指南

大肥鱼（DeepSeek）没有视觉。这个插件把图片送出去"看"，再让大肥鱼基于回来的**文本**回答。
你（agent）要做的只有一件事：**调 `recognize_image`**，别假装自己看到了图。

## 1. 什么时候该调

| 情况 | 做法 |
|---|---|
| 用户给了图片文件路径（`C:\…\x.png`、`/tmp/a.jpg`） | `recognize_image({ image_path })` |
| 用户把图贴进聊天、你收到「【图片识别】」开头的文本 | **不要再调**，那是别人替你看过的结果，直接基于它答 |
| 用户只描述图（没路径、也没粘图） | 先问路径；别凭空编图片内容 |
| 同一张图要问多个问题 | 调用一次拿完整描述，之后基于那段描述逐条回答（重复调用很慢，网页版尤其慢） |

## 2. 工具

| 工具 | 干什么 | 什么时候用 |
|---|---|---|
| `recognize_image` | 识图主入口：`{ image_path, prompt? }`，返回文本描述 | 常规使用 |
| `web_image_gen` | **生图**：`{ prompt, count? }`，用网页版豆包出图并下载到本地，返回文件路径 | 用户说"画一张 / 生成个图标 / 做个配图" |
| `vision_guide` | 返回**本指南正文**（就是你正在看的这份） | 上下文里没有本 skill 时兜底；或想确认最新口径 |
| `vision_web_status` | 查网页版（豆包 / Gemini）登录态：`{ site?: 'doubao' \| 'gemini' \| 'both' }` | 识图/生图报"没登录"时先查这个 |
| `vision_web_login` | 在用户机器上**弹出有头浏览器窗口**让用户登录：`{ site }` | 只有确认没登录、且用户人在电脑前时才用 |

`recognize_image` 的 `prompt` 是**这一次**的指令（例如"只把这页的报错代码抄出来"），
不传就用设置页里那份默认提示词（要结构化描述 + 逐字转录）。

### 2.1 生图（`web_image_gen`）怎么用

```
web_image_gen({ prompt: '一只戴红帽的蓝色小鲸鱼，扁平插画风，纯白背景，不要文字', count: 1 })
→ 1. C:\Users\…\webvision-images\web-image-1794…-1.png
```

- **必须登录网页版豆包**（生图比识图更依赖登录），没登录会直接报「没有登录」；
- 提示词写**画面**：主体 + 风格 + 构图/背景 + 要不要文字。别写"帮我画"，直接写画面内容；
- 单次 20~90 秒（要等它画完），`count` 最多 4；
- 拿到路径后**用 Markdown 图片给用户看**：`![生成图](C:\…\web-image-….png)`；
- 常见报错：`找不到「图像生成」入口` = 前端改版或该账号没开生图；`一张都没下载下来` = 图片签名 URL 过期，重试一次即可。

## 3. 它背后可能走哪一路（你不用管，但要知道差别）

设置页「肥鱼识图」里有两个开关：

- **白嫖豆包**：开 = 走本机浏览器里已登录的**网页版**（不花 API key）；关 = 走外挂视觉模型 API。
- **识图模式**：
  - `单一`：只跑一路（开着白嫖就是网页版，关着就是 API）；
  - `复合`：两路**并行**都跑，结果按来源合并成 `【网页版豆包】…【外挂模型（…）】…`。

对你的影响只有"延迟"和"措辞"：

- API 那路几秒；网页版那路 **10~25 秒**（要等网页流式结束），所以工具 `timeoutMs` 给到 120 秒；
- 复合模式返回的是**两段带来源标注**的文本：回答用户时不要复述标签，把两边内容**合并成一份**；
- 两段说法冲突时（比如文字转录不一致），**明确告诉用户有分歧**，别自己挑一个当真。

## 4. 报错怎么读（别自己瞎猜）

| 报错里出现 | 真实原因 | 你该做什么 |
|---|---|---|
| `识图未开启` | 设置页总开关关着 | 告诉用户去「设置 → 肥鱼识图」打开开关（不用重启，工具侧实时读配置） |
| `还没配置 API Key` | 走的 API 那路但没 key | 要么填 key，要么建议打开「白嫖豆包」 |
| `没有登录` / `切不到项目` | 网页版没登录 / 项目名对不上 | 先 `vision_web_status`，需要时 `vision_web_login`（要人在电脑前） |
| `没有返回可读的回答` | 页面结构变了或站点侧出错（附截图路径） | 把截图路径和原因原样告诉用户，别重试三遍 |
| `图片太大` | > 20MB | 让用户压缩后再发 |
| `两路都失败` | 复合模式下两路都挂了 | 错误里带两边原因，分别转述 |

## 5. 限制（回答时别说满）

- 一次一张图；网页版那路会**真的在用户机器上开浏览器**，慢且会留会话记录；
- 偶发验证码：需要用户在弹出的窗口里点一下；
- 识图结果是**别人（另一个模型）的描述**，可能有错；关键事实（金额、合同条款、报错原文）建议二次确认。

## 6. 更多

- 网页版是怎么驱动的、为什么必须登录、profile 放在哪：`references/web-mode.md`
- 排障清单（选择器失效 / 风控 / 登录态丢失）：`references/troubleshooting.md`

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
