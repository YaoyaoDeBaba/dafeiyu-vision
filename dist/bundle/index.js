// src/vision/start.ts
import path8 from "node:path";
import { readFileSync as readFileSync2 } from "node:fs";
import { fileURLToPath } from "node:url";

// src/http/guards.ts
var LOOPBACK_HOSTS = /* @__PURE__ */ new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
var HOST_ORIGIN_SCHEMES = /* @__PURE__ */ new Set(["dsh-app:"]);
function hostnameOf(host) {
  const trimmed = host.trim().toLowerCase();
  if (trimmed.startsWith("[")) {
    const end = trimmed.indexOf("]");
    if (end === -1) return trimmed;
    const rest = trimmed.slice(end + 1);
    if (rest !== "" && !/^:\d+$/.test(rest)) return trimmed;
    return trimmed.slice(0, end + 1);
  }
  const colon = trimmed.lastIndexOf(":");
  if (colon !== -1 && !trimmed.slice(0, colon).includes(":") && /^\d+$/.test(trimmed.slice(colon + 1))) {
    return trimmed.slice(0, colon);
  }
  return trimmed;
}
function hostIsLoopback(host) {
  if (host === void 0 || host.trim() === "") return false;
  return LOOPBACK_HOSTS.has(hostnameOf(host));
}
function originIsLoopbackOrAbsent(origin) {
  if (origin === void 0 || origin.trim() === "") return true;
  return originLooksLikeTheHostItself(origin);
}
function originLooksLikeTheHostItself(origin) {
  try {
    const url = new URL(origin);
    if (HOST_ORIGIN_SCHEMES.has(url.protocol)) return true;
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    return LOOPBACK_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}
function applyCors(request, response) {
  const origin = request?.headers?.origin;
  if (origin === void 0 || origin.trim() === "" || !originLooksLikeTheHostItself(origin)) return;
  if (typeof response.setHeader !== "function") return;
  try {
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Vary", "Origin");
    response.setHeader("Access-Control-Allow-Methods", "GET, POST, HEAD, OPTIONS");
    response.setHeader("Access-Control-Allow-Headers", "content-type, x-drc-pair");
    response.setHeader("Access-Control-Max-Age", "600");
  } catch {
  }
}
function preflight(request, response) {
  if (request.method !== "OPTIONS") return false;
  applyCors(request, response);
  response.writeHead(204, { "Access-Control-Max-Age": "600", "Content-Length": "0" });
  response.end();
  return true;
}

// src/vision/config.ts
function isWebProtocol(protocol) {
  return protocol === "web-doubao" || protocol === "web-gemini";
}
function webSiteOf(protocol) {
  return protocol === "web-doubao" ? "doubao" : "gemini";
}
var DEFAULT_VISION_PROMPT = "\u4F60\u662F\u4E00\u540D\u4E13\u4E1A\u7684\u56FE\u50CF\u8BC6\u522B\u52A9\u624B\u3002\u8BF7\u4ED4\u7EC6\u89C2\u5BDF\u7528\u6237\u63D0\u4F9B\u7684\u56FE\u7247\uFF0C\u7528\u4E2D\u6587\u7ED9\u51FA\u8BE6\u7EC6\u3001\u7ED3\u6784\u5316\u7684\u63CF\u8FF0\uFF1A\u2460 \u6574\u4F53\u662F\u4EC0\u4E48\uFF08\u622A\u56FE/\u7167\u7247/\u56FE\u8868/UI \u754C\u9762\u7B49\uFF09\uFF1B\u2461 \u5173\u952E\u5185\u5BB9\u4E0E\u5E03\u5C40\uFF1B\u2462 \u56FE\u4E2D\u6240\u6709\u53EF\u89C1\u6587\u5B57\u9010\u5B57\u8F6C\u5F55\uFF08\u4EE3\u7801\u3001\u62A5\u9519\u3001\u6309\u94AE\u6587\u6848\u90FD\u4E0D\u8981\u6F0F\uFF09\uFF1B\u2463 \u5982\u679C\u8FD9\u662F\u5C4F\u5E55\u622A\u56FE\uFF0C\u91CD\u70B9\u63CF\u8FF0\u754C\u9762\u4E0A\u7684\u62A5\u9519\u3001\u5F39\u7A97\u3001\u6309\u94AE\u72B6\u6001\u3002";
var DEFAULT_VISION_CONFIG = {
  enabled: false,
  apiBase: "https://api.openai.com/v1",
  apiKey: "",
  model: "gpt-4o-mini",
  protocol: "auto",
  prompt: DEFAULT_VISION_PROMPT,
  timeoutMs: 6e4,
  requestTemplate: "",
  responsePath: "",
  webHeadless: true,
  webProject: "",
  freeDoubao: false,
  webSite: "doubao",
  mode: "single"
};
function redactKey(key) {
  const value = String(key ?? "");
  if (value === "") return "";
  if (value.length <= 8) return "********";
  return `${value.slice(0, 3)}\u2026${value.slice(-4)}`;
}
function toView(config) {
  return {
    enabled: config.enabled,
    apiBase: config.apiBase,
    model: config.model,
    protocol: config.protocol,
    prompt: config.prompt,
    timeoutMs: config.timeoutMs,
    requestTemplate: config.requestTemplate,
    responsePath: config.responsePath,
    webHeadless: config.webHeadless,
    webProject: config.webProject,
    freeDoubao: config.freeDoubao,
    webSite: config.webSite,
    mode: config.mode,
    apiKeySet: config.apiKey !== "",
    apiKeyHint: redactKey(config.apiKey)
  };
}
var PROTOCOLS = [
  "auto",
  "openai-chat",
  "openai-responses",
  "anthropic",
  "gemini",
  "custom",
  "web-doubao",
  "web-gemini"
];
function cleanString(value, fallback, max) {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return trimmed.length > max ? trimmed.slice(0, max) : trimmed;
}
function normalizeVisionConfig(input, base = DEFAULT_VISION_CONFIG) {
  const raw = input && typeof input === "object" ? input : {};
  let protocol = typeof raw.protocol === "string" && PROTOCOLS.includes(raw.protocol) ? raw.protocol : base.protocol;
  let freeDoubao = typeof raw.freeDoubao === "boolean" ? raw.freeDoubao : base.freeDoubao;
  let webSite = raw.webSite === "gemini" || raw.webSite === "doubao" ? raw.webSite : base.webSite;
  if (isWebProtocol(protocol)) {
    freeDoubao = true;
    webSite = webSiteOf(protocol);
    protocol = "auto";
  }
  const timeout = typeof raw.timeoutMs === "number" && Number.isFinite(raw.timeoutMs) ? Math.min(Math.max(Math.round(raw.timeoutMs), 5e3), 3e5) : base.timeoutMs;
  return {
    enabled: typeof raw.enabled === "boolean" ? raw.enabled : base.enabled,
    apiBase: cleanString(raw.apiBase, base.apiBase, 500) || base.apiBase,
    apiKey: typeof raw.apiKey === "string" ? raw.apiKey.trim().slice(0, 500) : base.apiKey,
    model: cleanString(raw.model, base.model, 200) || base.model,
    protocol,
    prompt: cleanString(raw.prompt, base.prompt, 4e3) || base.prompt,
    timeoutMs: timeout,
    requestTemplate: cleanString(raw.requestTemplate, base.requestTemplate, 8e3),
    responsePath: cleanString(raw.responsePath, base.responsePath, 200),
    webHeadless: typeof raw.webHeadless === "boolean" ? raw.webHeadless : base.webHeadless,
    webProject: cleanString(raw.webProject, base.webProject, 100),
    freeDoubao,
    webSite,
    mode: raw.mode === "composite" ? "composite" : raw.mode === "single" ? "single" : base.mode
  };
}
function planRecognition(config) {
  if (!config.freeDoubao) return { webSite: null, api: true };
  return { webSite: config.webSite, api: config.mode === "composite" };
}
function detectProtocol(apiBase) {
  const lower = String(apiBase ?? "").toLowerCase();
  if (lower.includes("anthropic")) return "anthropic";
  if (lower.includes("generativelanguage") || lower.includes("googleapis") || lower.includes("gemini")) return "gemini";
  if (lower.includes("/responses")) return "openai-responses";
  return "openai-chat";
}
function resolveProtocol(config) {
  return config.protocol === "auto" ? detectProtocol(config.apiBase) : config.protocol;
}

// src/vision/protocols.ts
var VisionError = class extends Error {
  status;
  constructor(message, status = 0) {
    super(message);
    this.name = "VisionError";
    this.status = status;
  }
};
function trimBase(base) {
  return String(base ?? "").replace(/\/+$/, "");
}
function promptOf(config, image) {
  const custom = typeof image.prompt === "string" ? image.prompt.trim() : "";
  return custom !== "" ? custom : config.prompt;
}
function deepGet(value, path23) {
  let cursor = value;
  for (const key of path23) {
    if (cursor === null || typeof cursor !== "object") return void 0;
    cursor = cursor[key];
  }
  return cursor;
}
function splitPath(path23) {
  return String(path23 ?? "").split(".").map((segment) => segment.trim()).filter((segment) => segment !== "");
}
function textFrom(value) {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) {
    const parts = [];
    for (const item of value) {
      if (typeof item === "string") {
        parts.push(item);
      } else if (item && typeof item === "object") {
        const text = item.text;
        if (typeof text === "string") parts.push(text);
      }
    }
    return parts.join("\n").trim();
  }
  return "";
}
function openAiChatBody(config, image) {
  return JSON.stringify({
    model: config.model,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: promptOf(config, image) },
          { type: "image_url", image_url: { url: `data:${image.mime};base64,${image.base64}` } }
        ]
      }
    ],
    max_tokens: 2048
  });
}
function buildRequest(config, image) {
  const base = trimBase(config.apiBase);
  const protocol = resolveProtocol(config);
  const json3 = { "content-type": "application/json" };
  if (config.apiKey) json3.Authorization = `Bearer ${config.apiKey}`;
  if (protocol === "openai-chat") {
    return {
      url: `${base}/chat/completions`,
      method: "POST",
      headers: json3,
      body: openAiChatBody(config, image),
      extract: (body2) => {
        const content = deepGet(body2, ["choices", "0", "message", "content"]);
        const text = textFrom(content);
        if (text === "") throw new VisionError("\u8BC6\u56FE\u6A21\u578B\u8FD4\u56DE\u4E86\u7A7A\u5185\u5BB9\uFF08\u68C0\u67E5\u6A21\u578B\u540D/\u534F\u8BAE\u662F\u5426\u5339\u914D\uFF09");
        return text;
      }
    };
  }
  if (protocol === "openai-responses") {
    return {
      url: `${base}/responses`,
      method: "POST",
      headers: json3,
      body: JSON.stringify({
        model: config.model,
        input: [
          {
            role: "user",
            content: [
              { type: "input_text", text: promptOf(config, image) },
              { type: "input_image", image_url: `data:${image.mime};base64,${image.base64}` }
            ]
          }
        ]
      }),
      extract: (body2) => {
        const output = deepGet(body2, ["output"]);
        const text = Array.isArray(output) ? output.map((item) => item && typeof item === "object" ? textFrom(item.content) : "").filter((line) => line !== "").join("\n").trim() : "";
        if (text === "") throw new VisionError("\u8BC6\u56FE\u6A21\u578B\u8FD4\u56DE\u4E86\u7A7A\u5185\u5BB9\uFF08\u68C0\u67E5\u6A21\u578B\u540D/\u534F\u8BAE\u662F\u5426\u5339\u914D\uFF09");
        return text;
      }
    };
  }
  if (protocol === "anthropic") {
    const url = base.endsWith("/v1") ? `${base}/messages` : `${base}/v1/messages`;
    return {
      url,
      method: "POST",
      headers: {
        "content-type": "application/json",
        "anthropic-version": "2023-06-01",
        ...config.apiKey ? { "x-api-key": config.apiKey } : {}
      },
      body: JSON.stringify({
        model: config.model,
        max_tokens: 2048,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: promptOf(config, image) },
              { type: "image", source: { type: "base64", media_type: image.mime, data: image.base64 } }
            ]
          }
        ]
      }),
      extract: (body2) => {
        const text = textFrom(deepGet(body2, ["content"]));
        if (text === "") throw new VisionError("\u8BC6\u56FE\u6A21\u578B\u8FD4\u56DE\u4E86\u7A7A\u5185\u5BB9\uFF08\u68C0\u67E5\u6A21\u578B\u540D/\u534F\u8BAE\u662F\u5426\u5339\u914D\uFF09");
        return text;
      }
    };
  }
  if (protocol === "gemini") {
    const root = base.endsWith("/v1beta") || base.endsWith("/v1") ? base : `${base}/v1beta`;
    return {
      url: `${root}/models/${encodeURIComponent(config.model)}:generateContent`,
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...config.apiKey ? { "x-goog-api-key": config.apiKey } : {}
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: promptOf(config, image) },
              { inline_data: { mime_type: image.mime, data: image.base64 } }
            ]
          }
        ]
      }),
      extract: (body2) => {
        const text = textFrom(deepGet(body2, ["candidates", "0", "content", "parts"]));
        if (text === "") throw new VisionError("\u8BC6\u56FE\u6A21\u578B\u8FD4\u56DE\u4E86\u7A7A\u5185\u5BB9\uFF08\u68C0\u67E5\u6A21\u578B\u540D/\u534F\u8BAE\u662F\u5426\u5339\u914D\uFF09");
        return text;
      }
    };
  }
  const template = config.requestTemplate.trim();
  if (template === "") throw new VisionError("\u81EA\u5B9A\u4E49\u534F\u8BAE\u9700\u8981\u5728\u8BBE\u7F6E\u9875\u586B\u5199\u8BF7\u6C42\u6A21\u677F\uFF08requestTemplate\uFF09");
  const dataUrl = `data:${image.mime};base64,${image.base64}`;
  const body = template.replaceAll("{{model}}", JSON.stringify(config.model)).replaceAll("{{prompt}}", JSON.stringify(promptOf(config, image))).replaceAll("{{image}}", JSON.stringify(image.base64)).replaceAll("{{dataUrl}}", JSON.stringify(dataUrl)).replaceAll("{{mime}}", JSON.stringify(image.mime));
  const responsePath = config.responsePath.trim();
  if (responsePath === "") throw new VisionError("\u81EA\u5B9A\u4E49\u534F\u8BAE\u9700\u8981\u5728\u8BBE\u7F6E\u9875\u586B\u5199\u54CD\u5E94\u8DEF\u5F84\uFF08responsePath\uFF09");
  return {
    url: base,
    method: "POST",
    headers: json3,
    body,
    extract: (raw) => {
      const text = textFrom(deepGet(raw, splitPath(responsePath)));
      if (text === "") throw new VisionError(`\u54CD\u5E94\u91CC\u6309 ${responsePath} \u53D6\u4E0D\u5230\u6587\u672C\uFF08\u68C0\u67E5\u54CD\u5E94\u8DEF\u5F84\uFF09`);
      return text;
    }
  };
}

// src/vision/routes.ts
var VISION_CONFIG_ROUTE = "/api/dsh-remote-dafeiyu/vision/config";
var VISION_RECOGNIZE_ROUTE = "/api/dsh-remote-dafeiyu/vision/recognize";
var VISION_MODELS_ROUTE = "/api/dsh-remote-dafeiyu/vision/models";
var VISION_WEB_STATUS_ROUTE = "/api/dsh-remote-dafeiyu/vision/web/status";
var VISION_WEB_LOGIN_ROUTE = "/api/dsh-remote-dafeiyu/vision/web/login";
var VISION_WEB_ASK_ROUTE = "/api/dsh-remote-dafeiyu/vision/web/ask";
var statusCache = /* @__PURE__ */ new Map();
var STATUS_TTL_MS = 6e4;
var MAX_BODY_BYTES = 25 * 1024 * 1024;
function json(response, status, body) {
  const payload = JSON.stringify(body);
  response.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) });
  response.end(payload);
}
function rejected(request) {
  if (!hostIsLoopback(request.headers.host)) return "host-not-loopback";
  if (!originIsLoopbackOrAbsent(request.headers.origin)) return "origin-not-trusted";
  return void 0;
}
function readBody(request) {
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    request.on("data", (chunk) => {
      size += chunk.byteLength;
      if (size > MAX_BODY_BYTES) {
        finish({ ok: false, status: 413, error: "\u8BF7\u6C42\u592A\u5927\uFF08\u56FE\u7247\u4E0A\u9650\u7EA6 20MB\uFF09" });
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => finish({ ok: true, text: Buffer.concat(chunks).toString("utf8") }));
    request.on("error", (error) => finish({ ok: false, status: 400, error: `\u8BFB\u53D6\u8BF7\u6C42\u5931\u8D25\uFF1A${String(error?.message ?? error)}` }));
  });
}
function visionConfigHandler(deps) {
  return async (request, response) => {
    const denied = rejected(request);
    if (denied) {
      json(response, 403, { ok: false, error: denied });
      return;
    }
    if (request.method === "GET" || request.method === "HEAD") {
      json(response, 200, { ok: true, config: deps.service.view(), storageFile: deps.service.configFile });
      return;
    }
    if (request.method !== "POST") {
      json(response, 405, { ok: false, error: "\u53EA\u652F\u6301 GET\uFF08\u8BFB\uFF09/ POST\uFF08\u5199\uFF09" });
      return;
    }
    const body = await readBody(request);
    if (!body.ok) {
      json(response, body.status, { ok: false, error: body.error });
      return;
    }
    let parsed;
    try {
      parsed = body.text === "" ? {} : JSON.parse(body.text);
    } catch {
      json(response, 400, { ok: false, error: "\u8BF7\u6C42\u4F53\u4E0D\u662F\u5408\u6CD5 JSON" });
      return;
    }
    const payload = parsed && typeof parsed === "object" ? parsed : {};
    const result = deps.service.save(payload.config !== void 0 ? payload.config : parsed);
    if (!result.ok) {
      json(response, 500, { ok: false, error: result.error ?? "\u4FDD\u5B58\u5931\u8D25" });
      return;
    }
    deps.log("\u8BC6\u56FE\u914D\u7F6E\u5DF2\u4FDD\u5B58", { enabled: result.config?.enabled, model: result.config?.model });
    json(response, 200, { ok: true, config: result.config });
  };
}
function visionRecognizeHandler(deps) {
  return async (request, response) => {
    const denied = rejected(request);
    if (denied) {
      json(response, 403, { ok: false, error: denied });
      return;
    }
    if (request.method !== "POST") {
      json(response, 405, { ok: false, error: "\u53EA\u652F\u6301 POST" });
      return;
    }
    const body = await readBody(request);
    if (!body.ok) {
      json(response, body.status, { ok: false, error: body.error });
      return;
    }
    let parsed;
    try {
      parsed = body.text === "" ? {} : JSON.parse(body.text);
    } catch {
      json(response, 400, { ok: false, error: "\u8BF7\u6C42\u4F53\u4E0D\u662F\u5408\u6CD5 JSON" });
      return;
    }
    const imageBase64 = typeof parsed.imageBase64 === "string" ? parsed.imageBase64 : "";
    if (imageBase64 === "") {
      json(response, 400, { ok: false, error: "\u7F3A\u5C11 imageBase64" });
      return;
    }
    try {
      const text = await deps.service.recognize({
        base64: imageBase64,
        mime: typeof parsed.mime === "string" && parsed.mime.trim() !== "" ? parsed.mime.trim() : "image/png",
        prompt: typeof parsed.prompt === "string" ? parsed.prompt : void 0
      });
      deps.log("\u8BC6\u56FE\u5B8C\u6210", { chars: text.length });
      json(response, 200, { ok: true, text });
    } catch (error) {
      const status = error instanceof VisionError && error.status >= 400 ? 502 : 400;
      const message = String(error?.message ?? error);
      deps.log("\u8BC6\u56FE\u5931\u8D25", { message: message.slice(0, 200) });
      json(response, status, { ok: false, error: message });
    }
  };
}
function visionModelsHandler(deps) {
  return async (request, response) => {
    const denied = rejected(request);
    if (denied) {
      json(response, 403, { ok: false, error: denied });
      return;
    }
    if (request.method !== "POST" && request.method !== "GET") {
      json(response, 405, { ok: false, error: "\u53EA\u652F\u6301 GET / POST" });
      return;
    }
    try {
      const models = await deps.service.listModels();
      json(response, 200, { ok: true, models });
    } catch (error) {
      const status = error instanceof VisionError && error.status >= 400 ? 502 : 400;
      json(response, status, { ok: false, error: String(error?.message ?? error) });
    }
  };
}
var WEB_SITES = ["doubao", "gemini"];
function parseWebSite(value) {
  return typeof value === "string" && WEB_SITES.includes(value) ? value : void 0;
}
function visionWebStatusHandler(deps) {
  return async (request, response) => {
    const denied = rejected(request);
    if (denied) {
      json(response, 403, { ok: false, error: denied });
      return;
    }
    if (request.method !== "GET" && request.method !== "POST") {
      json(response, 405, { ok: false, error: "\u53EA\u652F\u6301 GET / POST" });
      return;
    }
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const raw = (url.searchParams.get("site") ?? "both").toLowerCase();
    const fresh = url.searchParams.get("fresh") === "1";
    const sites = raw === "both" ? [...WEB_SITES] : (() => {
      const one = parseWebSite(raw);
      return one ? [one] : [];
    })();
    if (sites.length === 0) {
      json(response, 400, { ok: false, error: `site \u53EA\u80FD\u662F ${WEB_SITES.join(" / ")} / both` });
      return;
    }
    const results = [];
    for (const site of sites) {
      const cached = statusCache.get(site);
      if (!fresh && cached && Date.now() - cached.at < STATUS_TTL_MS) {
        results.push({ ...cached.value, cached: true });
        continue;
      }
      try {
        const value = await deps.service.webStatus(site);
        statusCache.set(site, { at: Date.now(), value });
        results.push({ ...value, cached: false });
      } catch (error) {
        results.push({ site, label: site, loggedIn: false, error: String(error?.message ?? error) });
      }
    }
    json(response, 200, { ok: true, sites: results });
  };
}
function visionWebAskHandler(deps) {
  return async (request, response) => {
    const denied = rejected(request);
    if (denied) {
      json(response, 403, { ok: false, error: denied });
      return;
    }
    if (request.method !== "POST") {
      json(response, 405, { ok: false, error: "\u53EA\u652F\u6301 POST" });
      return;
    }
    let body = {};
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of request) {
        const buf = chunk;
        size += buf.length;
        if (size > 256 * 1024) {
          json(response, 413, { ok: false, error: "prompt \u592A\u5927\uFF08>256KB\uFF09" });
          return;
        }
        chunks.push(buf);
      }
      const text = Buffer.concat(chunks).toString("utf8").trim();
      if (text !== "") body = JSON.parse(text);
    } catch {
      json(response, 400, { ok: false, error: "body \u4E0D\u662F\u5408\u6CD5 JSON" });
      return;
    }
    const prompt = String(body.prompt ?? "").trim();
    if (prompt === "") {
      json(response, 400, { ok: false, error: "\u7F3A prompt" });
      return;
    }
    const rawSite = String(body.site ?? "doubao").toLowerCase();
    const site = parseWebSite(rawSite);
    if (!site) {
      json(response, 400, { ok: false, error: "site \u53EA\u80FD\u662F " + WEB_SITES.join(" / ") });
      return;
    }
    const timeoutMs = Number.isFinite(Number(body.timeoutMs)) ? Number(body.timeoutMs) : 18e4;
    try {
      const result = await deps.service.webAsk(site, { prompt, timeoutMs });
      json(response, 200, { ok: true, site, ...result });
    } catch (error) {
      const message = String(error?.message ?? error);
      json(response, 502, { ok: false, site, error: message.slice(0, 600) });
    }
  };
}
function visionWebLoginHandler(deps) {
  return async (request, response) => {
    const denied = rejected(request);
    if (denied) {
      json(response, 403, { ok: false, error: denied });
      return;
    }
    if (request.method !== "POST") {
      json(response, 405, { ok: false, error: "\u53EA\u652F\u6301 POST" });
      return;
    }
    const body = await readBody(request);
    if (!body.ok) {
      json(response, body.status, { ok: false, error: body.error });
      return;
    }
    let parsed = {};
    try {
      parsed = body.text === "" ? {} : JSON.parse(body.text);
    } catch {
      json(response, 400, { ok: false, error: "\u8BF7\u6C42\u4F53\u4E0D\u662F\u5408\u6CD5 JSON" });
      return;
    }
    const site = parseWebSite(parsed.site);
    if (!site) {
      json(response, 400, { ok: false, error: `site \u5FC5\u987B\u662F ${WEB_SITES.join(" / ")}` });
      return;
    }
    const waitMs = typeof parsed.waitMs === "number" && Number.isFinite(parsed.waitMs) ? Math.min(Math.max(Math.round(parsed.waitMs), 3e4), 3e5) : 15e4;
    try {
      deps.log("\u6253\u5F00\u7F51\u9875\u7248\u767B\u5F55\u7A97\u53E3", { site, waitMs });
      const result = await deps.service.webLogin(site, waitMs);
      statusCache.delete(site);
      deps.log("\u7F51\u9875\u7248\u767B\u5F55\u7ED3\u679C", { site, loggedIn: result.loggedIn });
      json(response, 200, { ok: true, site, ...result });
    } catch (error) {
      json(response, 500, { ok: false, site, error: String(error?.message ?? error) });
    }
  };
}
function registerVisionRoutes(webServer, deps) {
  const definitions = [
    { kind: "exact", path: VISION_CONFIG_ROUTE, handler: visionConfigHandler(deps) },
    { kind: "exact", path: VISION_RECOGNIZE_ROUTE, handler: visionRecognizeHandler(deps) },
    { kind: "exact", path: VISION_MODELS_ROUTE, handler: visionModelsHandler(deps) },
    { kind: "exact", path: VISION_WEB_STATUS_ROUTE, handler: visionWebStatusHandler(deps) },
    { kind: "exact", path: VISION_WEB_LOGIN_ROUTE, handler: visionWebLoginHandler(deps) },
    // 2026-12-16：豆包纯文本问答（selfloop 顾问段用）。放在最后，前面各条编号语义不变。
    { kind: "exact", path: VISION_WEB_ASK_ROUTE, handler: visionWebAskHandler(deps) }
  ];
  const off = [];
  const wrapped = definitions.map((definition) => ({
    ...definition,
    handler: (request, response) => {
      applyCors(request, response);
      if (preflight(request, response)) return;
      if (request?.method === "OPTIONS") {
        response.writeHead(204);
        response.end();
        return;
      }
      return definition.handler(request, response);
    }
  }));
  try {
    for (const definition of wrapped) off.push(webServer.register({ ...definition, auth: "anonymous" }));
  } catch (error) {
    for (const unregister of off.splice(0)) {
      try {
        unregister();
      } catch {
      }
    }
    throw error;
  }
  return () => {
    for (const unregister of off) {
      try {
        unregister();
      } catch {
      }
    }
  };
}

// src/vision/service.ts
import fs4 from "node:fs";
import path4 from "node:path";

// src/vision/web/index.ts
import fs3 from "node:fs";
import path3 from "node:path";

// src/vision/web/driver.ts
import { spawn, execFileSync } from "node:child_process";
import http from "node:http";
import net from "node:net";
import { existsSync, mkdirSync } from "node:fs";
var wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function findBrowser(explicit) {
  if (explicit) return existsSync(explicit) ? explicit : void 0;
  const env = (process.env.DAFEIYU_WEBVISION_BROWSER ?? "").trim();
  if (env !== "") return existsSync(env) ? env : void 0;
  const candidates = [
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"
  ];
  return candidates.find((candidate) => existsSync(candidate));
}
function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => port > 0 ? resolve(port) : reject(new Error("\u62FF\u4E0D\u5230\u7A7A\u95F2\u7AEF\u53E3")));
    });
  });
}
function getJson(url, timeoutMs = 2e3) {
  return new Promise((resolve, reject) => {
    const request = http.get(url, { timeout: timeoutMs }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
        } catch (error) {
          reject(error);
        }
      });
    });
    request.on("timeout", () => request.destroy(new Error("CDP \u63A2\u6D4B\u8D85\u65F6")));
    request.on("error", reject);
  });
}
function killTree(pid, log) {
  try {
    if (process.platform === "win32") {
      spawn("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    } else {
      process.kill(-pid, "SIGKILL");
    }
  } catch (error) {
    log("\u6740\u6D4F\u89C8\u5668\u8FDB\u7A0B\u6811\u5931\u8D25", { pid, reason: String(error?.message ?? error) });
  }
}
async function killBrowsersUsingProfile(profileDir, log) {
  if (!existsSync(profileDir)) return 0;
  const escaped = profileDir.replace(/'/g, "''");
  const script = [
    "$target = '" + escaped + "'",
    `$hit = Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe'" |`,
    "  Where-Object { $_.CommandLine -and $_.CommandLine.Contains($target) }",
    "$n = 0",
    // 2>$null：`taskkill /T` 会对着"已经被父进程带走的孩子"报 not found，别让它刷屏
    "foreach ($p in $hit) { try { taskkill /PID $p.ProcessId /T /F 2>$null | Out-Null; $n++ } catch { } }",
    "Write-Output $n"
  ].join("\n");
  try {
    if (process.platform === "win32") {
      const out = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
        encoding: "utf8",
        timeout: 15e3,
        stdio: ["ignore", "pipe", "ignore"]
      });
      const killed = Number.parseInt(String(out).trim(), 10);
      if (Number.isFinite(killed) && killed > 0) log("\u6E05\u6389\u4E86\u5360\u7740 profile \u7684\u6D4F\u89C8\u5668\u8FDB\u7A0B", { profileDir, killed });
      return Number.isFinite(killed) ? killed : 0;
    }
    execFileSync("pkill", ["-f", profileDir], { stdio: "ignore", timeout: 1e4 });
    return 1;
  } catch {
    return 0;
  }
}
function startParentWatchdog(browserPid, log) {
  const timer = setInterval(() => {
    try {
      process.kill(browserPid, 0);
    } catch {
      clearInterval(timer);
      return;
    }
    if (process.ppid === 1) {
      clearInterval(timer);
      killTree(browserPid, log);
    }
  }, 5e3);
  timer.unref?.();
  return timer;
}
async function launchCdpBrowser(options) {
  const log = options.log ?? (() => void 0);
  const executable = findBrowser(options.executable);
  if (!executable) {
    throw new Error("\u627E\u4E0D\u5230 Edge/Chrome\uFF1A\u53EF\u4EE5\u7528\u73AF\u5883\u53D8\u91CF DAFEIYU_WEBVISION_BROWSER \u6307\u5B9A\u53EF\u6267\u884C\u6587\u4EF6\u8DEF\u5F84");
  }
  const headless = options.headless !== false;
  mkdirSync(options.profileDir, { recursive: true });
  if (options.killStale !== false) {
    const killed = await killBrowsersUsingProfile(options.profileDir, log);
    if (killed > 0) await wait(400);
  }
  const port = await freePort();
  const args = [
    headless ? "--headless=new" : "--start-maximized",
    /*
     * 无头默认视口只有 800x600，宽屏布局会被**折叠**：豆包输入框下面那排技能 chip
     * （帮我写作 / 图像生成 / 更多技能）会收进「技能」菜单里，按文本找不到「图像生成」。
     * 给一个接近真机的视口，布局与用户看到的一致。
     */
    headless ? "--window-size=1920,1080" : "",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    // 关掉 Edge 的账号同步/首次弹窗：新 profile 首启动会弹 edge://sync-confirmation-dialog，
    // 那个内部页会抢走 page target（见下面 isHttpPage 的注释）。
    "--disable-sync",
    "--no-service-autorun",
    // 上次被强杀（或插件被强退）后，Edge 会弹「恢复页面」气泡并做会话恢复，启动会拖到十几秒。
    // 登录是"点了就要看见窗口"的动作，这几个开关把那段省掉。
    "--disable-session-crashed-bubble",
    "--hide-crash-restore-bubble",
    "--disable-restore-session-state",
    "--noerrdialogs",
    "--disable-features=Translate,OptimizationHints,msSyncConsent,SigninInterception",
    "--mute-audio",
    "--hide-scrollbars",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${options.profileDir}`,
    "--lang=zh-CN",
    "about:blank"
  ];
  const child = spawn(executable, args, {
    stdio: "ignore",
    windowsHide: headless,
    cwd: options.profileDir
  });
  if (typeof child.pid === "number") startParentWatchdog(child.pid, log);
  let closed = false;
  let watchdog;
  const cleanup = async () => {
    if (closed) return;
    closed = true;
    if (watchdog) clearInterval(watchdog);
    try {
      await Promise.race([
        socket.readyState === 1 ? (socket.send(JSON.stringify({ id: -1, method: "Browser.close" })), Promise.resolve()) : Promise.resolve(),
        wait(2e3)
      ]);
      for (let i = 0; i < 40; i += 1) {
        if (!child.pid) break;
        try {
          process.kill(child.pid, 0);
        } catch {
          break;
        }
        await wait(100);
      }
    } catch {
    }
    if (typeof child.pid === "number") killTree(child.pid, log);
    await wait(150);
  };
  const readyTimeout = options.readyTimeoutMs ?? 25e3;
  const deadline = Date.now() + readyTimeout;
  let target;
  const isUsablePage = (row) => row.type === "page" && typeof row.webSocketDebuggerUrl === "string" && (row.url === "about:blank" || /^https?:/i.test(row.url ?? ""));
  while (Date.now() < deadline) {
    try {
      const list = await getJson(`http://127.0.0.1:${port}/json/list`);
      target = list.find(isUsablePage);
      if (target) break;
      if (Date.now() > deadline - readyTimeout / 2) {
        const any = list.find((row) => row.type === "page" && typeof row.webSocketDebuggerUrl === "string");
        if (any) {
          target = any;
          break;
        }
      }
    } catch {
    }
    await wait(200);
  }
  if (!target?.webSocketDebuggerUrl) {
    await cleanup();
    throw new Error(
      `\u6D4F\u89C8\u5668\u6CA1\u8D77\u6765\uFF08\u7AEF\u53E3 ${port}\uFF0C\u7B49\u4E86 ${Math.round(readyTimeout / 1e3)} \u79D2\uFF09\u3002\u5E38\u89C1\u539F\u56E0\uFF1A\u8FD9\u4E2A profile\uFF08${options.profileDir}\uFF09\u8FD8\u88AB\u522B\u7684 Edge \u8FDB\u7A0B\u5360\u7740\u2014\u2014\u63D2\u4EF6\u5DF2\u5C1D\u8BD5\u81EA\u52A8\u6E05\u7406\uFF1B\u4ECD\u5931\u8D25\u5C31\u624B\u52A8\u5173\u6389\u6240\u6709\u540C\u540D\u7A97\u53E3\u518D\u8BD5\uFF0C\u6216\u5220\u6389\u8BE5 profile \u76EE\u5F55\u8BA9\u5B83\u91CD\u5EFA`
    );
  }
  const WebSocketCtor = globalThis.WebSocket;
  if (typeof WebSocketCtor !== "function") {
    await cleanup();
    throw new Error("\u5BBF\u4E3B Node \u7248\u672C\u8FC7\u4F4E\uFF08\u6CA1\u6709\u5168\u5C40 WebSocket\uFF0C\u9700\u8981 22+\uFF09\uFF0C\u7F51\u9875\u7248\u89C6\u89C9\u4E0D\u53EF\u7528");
  }
  const socket = new WebSocketCtor(target.webSocketDebuggerUrl);
  let nextId = 1;
  const pending = /* @__PURE__ */ new Map();
  socket.addEventListener("message", (event) => {
    let message;
    try {
      message = JSON.parse(String(event.data));
    } catch {
      return;
    }
    if (typeof message.id !== "number") return;
    const waiter = pending.get(message.id);
    if (!waiter) return;
    pending.delete(message.id);
    clearTimeout(waiter.timer);
    if (message.error) waiter.reject(new Error(message.error.message ?? "CDP \u9519\u8BEF"));
    else waiter.resolve(message.result);
  });
  socket.addEventListener("close", () => {
    for (const [id, waiter] of pending) {
      pending.delete(id);
      clearTimeout(waiter.timer);
      waiter.reject(new Error("CDP \u8FDE\u63A5\u65AD\u4E86\uFF08\u6D4F\u89C8\u5668\u88AB\u5173\u6389\uFF1F\uFF09"));
    }
  });
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", () => resolve());
    socket.addEventListener("error", () => reject(new Error("\u8FDE\u4E0D\u4E0A CDP WebSocket")));
    setTimeout(() => reject(new Error("\u8FDE\u4E0D\u4E0A CDP WebSocket\uFF0810s\uFF09")), 1e4);
  });
  const call = (method, params, timeoutMs = 2e4) => {
    const id = nextId++;
    socket.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`CDP ${method} \u8D85\u65F6\uFF08${timeoutMs}ms\uFF09`));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
    });
  };
  const evaluate = async (expression, timeoutMs = 3e4) => {
    const result = await call(
      "Runtime.evaluate",
      { expression, awaitPromise: true, returnByValue: true, userGesture: false },
      timeoutMs
    );
    if (result?.exceptionDetails) {
      const detail = result.exceptionDetails.exception?.description ?? result.exceptionDetails.text ?? "\u9875\u9762\u6267\u884C\u51FA\u9519";
      throw new Error(String(detail).slice(0, 400));
    }
    return result?.result?.value;
  };
  try {
    await call("Page.enable", {}, 1e4).catch(() => void 0);
    await call("Runtime.enable", {}, 1e4).catch(() => void 0);
    await call("DOM.enable", {}, 1e4).catch(() => void 0);
    await call("Network.enable", {}, 1e4).catch(() => void 0);
  } catch {
  }
  if (headless) {
    try {
      const raw = await evaluate("navigator.userAgent", 5e3);
      if (typeof raw === "string" && raw.includes("HeadlessChrome")) {
        await call("Network.setUserAgentOverride", { userAgent: raw.replace("HeadlessChrome", "Chrome") }, 5e3);
      }
    } catch {
    }
  }
  return {
    port,
    evaluate,
    call,
    async goto(url, timeoutMs = 4e4) {
      await call("Page.navigate", { url }, timeoutMs).catch(() => void 0);
      const dl = Date.now() + timeoutMs;
      while (Date.now() < dl) {
        const state = await evaluate("document.readyState").catch(() => "loading");
        if (state === "complete") return;
        await wait(300);
      }
    },
    async bringToFront() {
      await call("Page.bringToFront", {}, 5e3).catch(() => void 0);
      await evaluate("(() => { try { window.focus(); return true } catch { return false } })()", 5e3).catch(() => false);
    },
    async screenshot(file) {
      try {
        const shot = await call("Page.captureScreenshot", { format: "png" }, 15e3);
        if (shot?.data) {
          const fs16 = await import("node:fs");
          fs16.writeFileSync(file, Buffer.from(shot.data, "base64"));
        }
      } catch {
      }
    },
    async close() {
      try {
        socket.close();
      } catch {
      }
      await cleanup();
    }
  };
}

// src/vision/web/sites.ts
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
var DOUBAO = {
  id: "doubao",
  label: "\u8C46\u5305",
  homeUrl: "https://www.doubao.com/chat/",
  loginUrl: "https://www.doubao.com/chat/",
  editorSelector: ".ProseMirror",
  authCookies: { url: "https://www.doubao.com", names: ["sessionid", "sessionid_ss"] },
  imageSkillChip: "\u56FE\u50CF\u751F\u6210",
  imageSelectors: [
    '[data-testid="receive_message"] img',
    ".flow-markdown-body img",
    '[data-testid="image_generated"] img',
    'img[src*="flow-doubao"]'
  ],
  loginProbe: `(() => {
    if (document.querySelector('[data-testid="to_login_button"]')) return false;
    if (location.search.includes('from_logout')) return false;
    return true;
  })()`,
  openUpload: `(() => {
    const btn = document.querySelector('[data-testid="upload_file_button"]');
    if (!btn) return false;
    btn.click();
    return true;
  })()`,
  fileInputSelector: "input[type=file]",
  projectChip: "\u9879\u76EE",
  answerSelectors: [
    // ⚠️ 第一条必须是**收到的那一侧**（2026-12-16 现场）：
    // 早先是全局的 '[data-testid="message_text_content"]'，它把**用户自己发的那条**也匹配进去了；
    // 长提问时豆包渲染慢，readAnswer 从后往前取到的就是自己的提问 ——
    // selfloop 顾问段因此拿回 27027 字「答案」，逐行核对全是提问原文。
    '[data-testid="receive_message"] [data-testid="message_text_content"]',
    '[data-testid="receive_message"] [data-testid*="text"]',
    '[data-testid="receive_message"]',
    ".flow-markdown-body"
  ],
  busySelectors: ['[data-testid="stop_generation_button"]', '[aria-label*="\u505C\u6B62\u751F\u6210"]']
};
var GEMINI = {
  id: "gemini",
  label: "Gemini",
  homeUrl: "https://gemini.google.com/app",
  loginUrl: "https://gemini.google.com/app",
  editorSelector: ".ql-editor",
  authCookies: { url: "https://gemini.google.com", names: ["__Secure-1PSID", "SID", "__Secure-3PSID"] },
  loginProbe: `(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    if (buttons.some((b) => (b.getAttribute('aria-label') || '').trim() === '\u767B\u5F55')) return false;
    if (document.querySelector('a[href*="accounts.google.com/ServiceLogin"]')) return false;
    return !!document.querySelector('.ql-editor');
  })()`,
  openUpload: `(() => {
    const btn = document.querySelector('button[aria-label="\u4E0A\u4F20\u548C\u5DE5\u5177"]')
      || Array.from(document.querySelectorAll('button')).find((b) => /\u4E0A\u4F20\u548C\u5DE5\u5177|Upload and tools/i.test(b.getAttribute('aria-label') || ''));
    if (!btn) return false;
    btn.click();
    return true;
  })()`,
  /**
   * ⚠️ 别写 `input[accept="image/*"]`（精确匹配）：登录后 Gemini 给的是
   * `accept="image/*,video/*"`，精确匹配会**一个都找不到**，表现是"点了上传却等不到输入框"。
   * 用子串匹配（`*=`）才稳。
   */
  fileInputSelector: 'input[accept*="image/"]',
  answerSelectors: ["model-response .markdown", "model-response message-content", "response-container", "model-response"],
  busySelectors: ['[aria-label*="\u505C\u6B62"]', '[aria-label*="Stop"]'],
  newChat: `(() => {
    const hit = Array.from(document.querySelectorAll('button, a')).find((el) => {
      const label = (el.getAttribute('aria-label') || '') + ' ' + (el.innerText || '');
      return /\u53D1\u8D77\u65B0\u5BF9\u8BDD|New chat/i.test(label);
    });
    if (!hit) return false;
    hit.click();
    return true;
  })()`,
  emptyProbe: `document.querySelectorAll('model-response').length === 0`,
  sendSelector: 'button[aria-label="\u53D1\u9001"], button[aria-label*="Send"], button[aria-label*="\u53D1\u9001"]'
};
var SITES = { doubao: DOUBAO, gemini: GEMINI };
async function isLoggedIn(client, site) {
  let cookieVerdict;
  if (site.authCookies) {
    try {
      const result = await client.call(
        "Network.getCookies",
        { urls: [site.authCookies.url] },
        1e4
      );
      if (Array.isArray(result?.cookies)) {
        cookieVerdict = site.authCookies.names.some(
          (name) => (result.cookies ?? []).some((cookie) => cookie?.name === name && (cookie?.value ?? "") !== "")
        );
      }
    } catch {
    }
  }
  if (cookieVerdict === false) return false;
  const settled = await pollTrue(client, `!!document.querySelector(${JSON.stringify(site.editorSelector)})`, 8e3);
  if (!settled) return cookieVerdict === true;
  const first = await client.evaluate(site.loginProbe).catch(() => cookieVerdict === true);
  if (first) return true;
  await wait2(1500);
  return client.evaluate(site.loginProbe).catch(() => false);
}
var wait2 = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function pollTrue(client, expression, timeoutMs, stepMs = 300) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const ok = await client.evaluate(expression).catch(() => false);
    if (ok) return true;
    await wait2(stepMs);
  }
  return false;
}
function writeTempImage(base64, mime) {
  const ext = mime.includes("jpeg") ? "jpg" : mime.includes("webp") ? "webp" : mime.includes("gif") ? "gif" : "png";
  const file = path.join(os.tmpdir(), `dafeiyu-webvision-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`);
  fs.writeFileSync(file, Buffer.from(base64, "base64"));
  return file;
}
async function setFileInput(client, selector, file) {
  const handle = await client.call("Runtime.evaluate", {
    expression: `document.querySelector(${JSON.stringify(selector)})`,
    returnByValue: false
  }).catch(() => void 0);
  const objectId = handle?.result?.objectId;
  if (!objectId) return false;
  await client.call("DOM.setFileInputFiles", { files: [file], objectId }, 2e4);
  return true;
}
async function typeInto(client, selector, text) {
  return client.evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      el.focus();
      const ok = document.execCommand('insertText', false, ${JSON.stringify(text)});
      return ok !== false;
    })()`).catch(() => false);
}
async function pressEnter(client) {
  for (const type of ["rawKeyDown", "keyUp"]) {
    await client.call("Input.dispatchKeyEvent", {
      type,
      key: "Enter",
      code: "Enter",
      windowsVirtualKeyCode: 13,
      nativeVirtualKeyCode: 13
    });
  }
}
async function clearEditor(client, selector) {
  return client.evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      el.focus();
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(el);
      selection.removeAllRanges();
      selection.addRange(range);
      document.execCommand('delete');
      return true;
    })()`).catch(() => false);
}
function editorEmptyExpression(selector) {
  return `(() => { const el = document.querySelector(${JSON.stringify(selector)}); return el ? (el.innerText || '').trim() === '' : false })()`;
}
async function clickElement(client, selector) {
  return clickExpression(client, `document.querySelector(${JSON.stringify(selector)})`);
}
async function clickExpression(client, expression) {
  const box = await client.evaluate(`(() => {
      const el = ${expression};
      if (!el) return null;
      el.scrollIntoView({ block: 'center' });
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    })()`).catch(() => null);
  if (!box) return false;
  for (const type of ["mousePressed", "mouseReleased"]) {
    await client.call("Input.dispatchMouseEvent", { type, x: box.x, y: box.y, button: "left", clickCount: 1 });
  }
  return true;
}
async function readAnswer(client, selectors, exclude = "") {
  const list = JSON.stringify(selectors);
  const result = await client.evaluate(`(() => {
      // \u8DF3\u8FC7\u300C\u7528\u6237\u81EA\u5DF1\u53D1\u7684\u90A3\u6761\u300D\u8981\u6309\u5F52\u4E00\u5316\u7A7A\u767D\u540E\u6BD4\uFF082026-12-16 \u73B0\u573A\uFF09\uFF1A
      // \u8C46\u5305\u628A\u7528\u6237\u6D88\u606F\u6E32\u67D3\u8FDB DOM \u65F6\u4F1A\u89C4\u6574\u6362\u884C\u4E0E\u8FDE\u7EED\u7A7A\u683C\uFF0C\u539F\u6587\u4E25\u683C\u76F8\u7B49\u6C38\u8FDC\u4E0D\u6210\u7ACB\uFF0C
      // \u4E8E\u662F\u957F\u63D0\u95EE\u4F1A\u628A\u63D0\u95EE\u539F\u6587\u5F53\u6210\u7B54\u6848\u8FD4\u56DE\u3002\u5F52\u4E00\u5316\u540E\u6BD4\u624D\u6293\u5F97\u4F4F\u3002
      // \u6CE8\u610F\uFF1A\u8FD9\u6BB5\u5728\u6A21\u677F\u5B57\u7B26\u4E32\u91CC\uFF0C\u6CE8\u91CA\u4E0D\u80FD\u51FA\u73B0\u53CD\u5F15\u53F7\uFF0C\u6B63\u5219\u7684 s \u8981\u5199\u6210\u53CC\u53CD\u659C\u6760\u3002
      const norm = (s) => String(s || '').replace(/\\s+/g, ' ').trim();
      const skip = norm(${JSON.stringify(exclude)});
      for (const sel of ${list}) {
        const nodes = Array.from(document.querySelectorAll(sel));
        if (nodes.length === 0) continue;
        for (let i = nodes.length - 1; i >= 0; i -= 1) {
          const text = ((nodes[i].innerText || nodes[i].textContent || '') + '').trim();
          if (text === '' || (skip !== '' && norm(text) === skip)) continue;
          return { text, selector: sel };
        }
      }
      return { text: '', selector: '' };
    })()`).catch(() => ({ text: "", selector: "" }));
  return result ?? { text: "", selector: "" };
}
async function stillBusy(client, selectors) {
  if (selectors.length === 0) return false;
  const list = JSON.stringify(selectors);
  return client.evaluate(`(() => ${list}.some((sel) => !!document.querySelector(sel)))()`).catch(() => false);
}
var NOT_LOGGED_IN_HINT = (label) => `${label}\u6CA1\u6709\u767B\u5F55\uFF1A\u5148\u5728\u300C\u80A5\u9C7C\u8BC6\u56FE\u300D\u8BBE\u7F6E\u91CC\u70B9\u300C\u767B\u5F55 ${label}\u300D\uFF0C\u5728\u5F39\u51FA\u7684\u7A97\u53E3\u91CC\u767B\u4E00\u6B21\uFF08cookie \u4F1A\u7559\u5728\u672C\u673A profile \u91CC\uFF0C\u4E4B\u540E\u957F\u671F\u6709\u6548\uFF09`;
function answerBudgetMs(timeoutMs) {
  return Math.max(Number.isFinite(timeoutMs) ? timeoutMs : 0, 15e3);
}
async function askSite(client, site, options) {
  const log = options.log ?? (() => void 0);
  await client.goto(site.homeUrl);
  const ready = await pollTrue(client, `!!document.querySelector(${JSON.stringify(site.editorSelector)})`, 25e3);
  if (!ready) throw new VisionError(`${site.label}\u9875\u9762\u6CA1\u52A0\u8F7D\u51FA\u6765\uFF08\u627E\u4E0D\u5230\u8F93\u5165\u6846 ${site.editorSelector}\uFF09\uFF1A\u68C0\u67E5\u7F51\u7EDC\uFF0C\u6216\u5148\u5728\u8BBE\u7F6E\u91CC\u767B\u5F55\u4E00\u6B21`, 0);
  const loggedIn = await isLoggedIn(client, site);
  if (!loggedIn) throw new VisionError(NOT_LOGGED_IN_HINT(site.label), 401);
  if (site.newChat) {
    const clicked = await client.evaluate(site.newChat).catch(() => false);
    if (clicked && site.emptyProbe) {
      const clean = await pollTrue(client, site.emptyProbe, 1e4);
      if (!clean) log("\u65B0\u5BF9\u8BDD\u6CA1\u6E05\u5E72\u51C0\uFF0C\u7EE7\u7EED\uFF08\u53EF\u80FD\u62BD\u5230\u65E7\u56DE\u7B54\uFF09", { site: site.id });
    }
  }
  if (options.project && options.project.trim() !== "") {
    if (!site.projectChip) {
      log("\u8BE5\u7AD9\u70B9\u4E0D\u652F\u6301\u300C\u9879\u76EE\u300D\uFF0C\u5FFD\u7565 webProject", { site: site.id });
    } else {
      const moved = await selectProject(client, site, options.project.trim());
      if (!moved) {
        throw new VisionError(
          `${site.label}\u5207\u4E0D\u5230\u9879\u76EE\u300C${options.project.trim()}\u300D\uFF1A\u786E\u8BA4\u4FA7\u680F\u300C\u9879\u76EE\u300D\u4E0B\u786E\u5B9E\u6709\u8FD9\u4E2A\u540D\u5B57\uFF08\u62FC\u5199/\u7A7A\u683C\u654F\u611F\uFF09\uFF0C\u6216\u8BE5\u7AD9\u70B9\u4E0D\u652F\u6301\u9879\u76EE`,
          0
        );
      }
      log("\u5DF2\u5207\u5230\u9879\u76EE", { site: site.id, project: options.project.trim() });
    }
  }
  return askOnCurrentPage(client, site, options);
}
async function askOnCurrentPage(client, site, options) {
  const startedAt = Date.now();
  const log = options.log ?? (() => void 0);
  await clearEditor(client, site.editorSelector);
  const textOnly = options.textOnly === true;
  if (!textOnly) {
    const opened = await client.evaluate(site.openUpload).catch(() => false);
    if (!opened) throw new VisionError(`${site.label}\u9875\u9762\u4E0A\u627E\u4E0D\u5230\u4E0A\u4F20\u5165\u53E3\uFF08\u524D\u7AEF\u53EF\u80FD\u6539\u7248\u4E86\uFF09`, 0);
    const inputReady = await pollTrue(client, `!!document.querySelector(${JSON.stringify(site.fileInputSelector)})`, 8e3);
    if (!inputReady) throw new VisionError(`${site.label}\u70B9\u4E86\u4E0A\u4F20\u4F46\u6CA1\u51FA\u73B0\u6587\u4EF6\u8F93\u5165\u6846\uFF08\u524D\u7AEF\u53EF\u80FD\u6539\u7248\u4E86\uFF09`, 0);
  }
  const imageFile = textOnly ? "" : writeTempImage(options.base64, options.mime);
  try {
    const attached = await setFileInput(client, site.fileInputSelector, imageFile).catch(() => false);
    if (!attached) throw new VisionError(`${site.label}\u585E\u56FE\u5931\u8D25\uFF08file input \u62FF\u4E0D\u5230\u53E5\u67C4\uFF09`, 0);
    const attachProbe = `(() => {
      const nodes = document.querySelectorAll('rich-textarea img, [class*="attachment" i], [class*="file-preview" i], [class*="preview" i] img');
      const text = document.body.innerText || '';
      const uploading = /\u6B63\u5728\u4E0A\u4F20|\u4E0A\u4F20\u4E2D|Uploading/.test(text);
      const hinted = /\u89E3\u91CA\u56FE\u7247|\u56FE\u7247\u5DF2\u4E0A\u4F20|Image attached/.test(text);
      return { uploading, count: nodes.length + (hinted ? 1 : 0) };
    })()`;
    const uploadDeadline = Date.now() + 3e4;
    let attachSeen = false;
    while (Date.now() < uploadDeadline) {
      const state = await client.evaluate(attachProbe).catch(() => ({ uploading: false, count: 0 }));
      if (state.count > 0) attachSeen = true;
      if (!state.uploading && attachSeen) break;
      await wait2(400);
    }
    if (!attachSeen) log("\u6CA1\u770B\u5230\u9644\u4EF6\u843D\u5730\u8FF9\u8C61\uFF0C\u7EE7\u7EED\uFF08\u4EA4\u7ED9\u56DE\u7B54\u5224\u636E\u8BF4\u8BDD\uFF09", { site: site.id });
    const typed = await typeInto(client, site.editorSelector, options.prompt);
    if (!typed) throw new VisionError(`${site.label}\u8F93\u5165\u6846\u62FF\u4E0D\u5230\u7126\u70B9`, 0);
    const emptyProbe = editorEmptyExpression(site.editorSelector);
    let sent = false;
    if (site.sendSelector) {
      sent = await clickElement(client, site.sendSelector).catch(() => false);
      if (sent) sent = await pollTrue(client, emptyProbe, 4e3);
    }
    if (!sent) {
      await pressEnter(client);
      sent = await pollTrue(client, emptyProbe, 3e3);
    }
    if (!sent) throw new VisionError(`${site.label}\u6D88\u606F\u6CA1\u53D1\u51FA\u53BB\uFF08\u8F93\u5165\u6846\u91CC\u8FD8\u7559\u7740\u5B57\uFF09\uFF1A\u524D\u7AEF\u53EF\u80FD\u6539\u7248\uFF0C\u6216\u8FD9\u9897\u8D26\u53F7\u88AB\u9650\u5236\u4E86`, 0);
    let lastText = "";
    let stableSince = 0;
    let truncated = false;
    const answerDeadline = Date.now() + answerBudgetMs(options.timeoutMs);
    while (Date.now() < answerDeadline) {
      await wait2(500);
      const answer = await readAnswer(client, site.answerSelectors, options.prompt);
      const busy = await stillBusy(client, site.busySelectors);
      if (answer.text !== lastText) {
        lastText = answer.text;
        stableSince = Date.now();
        continue;
      }
      if (lastText !== "" && !busy && Date.now() - stableSince > 1200) break;
    }
    if (lastText === "") {
      const shot = path.join(os.tmpdir(), `dafeiyu-webvision-${site.id}-${Date.now()}.png`);
      await client.screenshot(shot);
      throw new VisionError(`${site.label}\u6CA1\u6709\u8FD4\u56DE\u53EF\u8BFB\u7684\u56DE\u7B54\uFF08\u7B49\u4E86 ${Math.round((Date.now() - startedAt) / 1e3)} \u79D2\uFF09\u3002\u622A\u56FE\uFF1A${shot}`, 0);
    }
    if (Date.now() >= answerDeadline) truncated = true;
    log("\u7F51\u9875\u7248\u8BC6\u56FE\u5B8C\u6210", { site: site.id, chars: lastText.length, elapsedMs: Date.now() - startedAt });
    return { text: lastText, truncated, elapsedMs: Date.now() - startedAt };
  } finally {
    try {
      fs.unlinkSync(imageFile);
    } catch {
    }
  }
}
async function selectProject(client, site, projectName) {
  if (!site.projectChip || projectName.trim() === "") return false;
  const chip = `Array.from(document.querySelectorAll('button')).find((b) => (b.innerText || '').trim() === ${JSON.stringify(site.projectChip)})`;
  if (!await clickExpression(client, chip)) return false;
  await wait2(900);
  const item = `Array.from(document.querySelectorAll('div, button, li, [role="menuitem"], [role="option"]'))
      .filter((el) => (el.innerText || '').trim() === ${JSON.stringify(projectName)})
      .sort((a, b) => b.getBoundingClientRect().top - a.getBoundingClientRect().top)[0]`;
  if (!await clickExpression(client, item)) return false;
  await wait2(1200);
  return client.evaluate(`Array.from(document.querySelectorAll('button')).some((b) => (b.innerText || '').trim() === ${JSON.stringify(projectName)})`).catch(() => false);
}
async function probeLogin(client, site) {
  await client.goto(site.loginUrl);
  const ready = await pollTrue(client, `!!document.querySelector(${JSON.stringify(site.editorSelector)})`, 25e3);
  if (!ready) return { loggedIn: false, url: site.loginUrl };
  const loggedIn = await isLoggedIn(client, site);
  const url = await client.evaluate("location.href").catch(() => site.loginUrl);
  return { loggedIn: !!loggedIn, url };
}

// src/vision/web/image.ts
import fs2 from "node:fs";
import path2 from "node:path";
var wait3 = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function imageOutDir(dshHome) {
  return path2.join(dshHome, "storages", "dsh-remote-dafeiyu", "webvision-images");
}
async function switchToImageSkill(client, site) {
  const chipText = site.imageSkillChip;
  if (!chipText) return "";
  const direct = await clickExpression(client, `Array.from(document.querySelectorAll('button')).find((b) => (b.innerText || '').trim() === ${JSON.stringify(chipText)})`);
  if (direct) {
    await wait3(1200);
    return "chip";
  }
  const menu = await clickExpression(client, `Array.from(document.querySelectorAll('button')).find((b) => (b.innerText || '').trim() === '\u6280\u80FD')`);
  if (!menu) return "";
  await wait3(1200);
  const item = await clickExpression(client, `Array.from(document.querySelectorAll('div, button, li, [role="menuitem"], [role="option"]'))
    .filter((el) => (el.innerText || '').trim() === ${JSON.stringify(chipText)})
    .sort((a, b) => b.getBoundingClientRect().top - a.getBoundingClientRect().top)[0]`);
  if (!item) return "";
  await wait3(1200);
  return "menu";
}
async function readGeneratedImages(client, site) {
  const selectors = (site.imageSelectors ?? ['[data-testid="receive_message"] img']).join(", ");
  const raw = await client.evaluate(`(() => {
      const nodes = Array.from(document.querySelectorAll(${JSON.stringify(selectors)}));
      const seen = new Set();
      const out = [];
      for (const img of nodes) {
        const src = img.currentSrc || img.src || '';
        if (!src || seen.has(src)) continue;
        const w = img.naturalWidth || 0;
        const h = img.naturalHeight || 0;
        if (w < 200 || h < 200) continue;   // \u5934\u50CF/\u56FE\u6807
        seen.add(src);
        out.push({ src, w, h });
      }
      return out;
    })()`).catch(() => []);
  return Array.isArray(raw) ? raw : [];
}
async function fetchImageAsBase64(client, src) {
  return client.evaluate(`(async () => {
      const url = ${JSON.stringify(src)};
      if (url.startsWith('data:')) return url.split(',')[1] || '';
      const res = await fetch(url, { credentials: 'include' });
      if (!res.ok) return '';
      const bytes = new Uint8Array(await res.arrayBuffer());
      let bin = '';
      for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
      return btoa(bin);
    })()`).catch(() => "");
}
function extOf(buf) {
  if (buf.length > 8 && buf[0] === 137 && buf[1] === 80) return "png";
  if (buf.length > 3 && buf[0] === 255 && buf[1] === 216) return "jpg";
  if (buf.length > 12 && buf.slice(8, 12).toString() === "WEBP") return "webp";
  return "bin";
}
async function generateImages(client, site, outDir, options) {
  const startedAt = Date.now();
  const log = options.log ?? (() => void 0);
  const prompt = String(options.prompt ?? "").trim();
  if (prompt === "") throw new VisionError("\u751F\u56FE\u9700\u8981\u63D0\u793A\u8BCD\uFF08prompt\uFF09", 0);
  const via = await switchToImageSkill(client, site);
  if (via === "") {
    throw new VisionError(
      `${site.label}\u627E\u4E0D\u5230\u300C\u56FE\u50CF\u751F\u6210\u300D\u5165\u53E3\uFF08\u6280\u80FD chip \u548C\u300C\u6280\u80FD\u300D\u83DC\u5355\u91CC\u90FD\u6CA1\u6709\uFF09\uFF1A\u524D\u7AEF\u53EF\u80FD\u6539\u7248\uFF0C\u6216\u8FD9\u4E2A\u8D26\u53F7\u6CA1\u5F00\u751F\u56FE\u80FD\u529B`,
      0
    );
  }
  log("\u5DF2\u5207\u5230\u56FE\u50CF\u751F\u6210", { via });
  await clearEditor(client, site.editorSelector);
  if (!await typeInto(client, site.editorSelector, prompt)) throw new VisionError(`${site.label}\u8F93\u5165\u6846\u62FF\u4E0D\u5230\u7126\u70B9`, 0);
  const emptyProbe = `(() => { const el = document.querySelector(${JSON.stringify(site.editorSelector)}); return el ? (el.innerText || '').trim() === '' : false })()`;
  let sent = false;
  if (site.sendSelector) {
    sent = await clickElement(client, site.sendSelector).catch(() => false);
    if (sent) sent = await pollTrue(client, emptyProbe, 4e3);
  }
  if (!sent) {
    await pressEnter(client);
    sent = await pollTrue(client, emptyProbe, 3e3);
  }
  if (!sent) throw new VisionError(`${site.label}\u751F\u56FE\u8BF7\u6C42\u6CA1\u53D1\u51FA\u53BB\uFF08\u8F93\u5165\u6846\u91CC\u8FD8\u7559\u7740\u5B57\uFF09`, 0);
  log("\u751F\u56FE\u8BF7\u6C42\u5DF2\u53D1\u9001\uFF0C\u7B49\u51FA\u56FE", { prompt: prompt.slice(0, 40) });
  const deadline = Date.now() + Math.max(options.timeoutMs ?? 18e4, 6e4);
  const want = Math.min(Math.max(options.count ?? 1, 1), 4);
  let images = [];
  let lastKey = "";
  let stableAt = 0;
  while (Date.now() < deadline) {
    await wait3(Math.max(200, Math.min(2500, options.settleMs ?? 2500)));
    images = await readGeneratedImages(client, site);
    const key = images.map((image) => image.src).join("|");
    if (key !== lastKey) {
      lastKey = key;
      stableAt = Date.now();
      continue;
    }
    if (images.length >= want && Date.now() - stableAt > (options.settleMs ?? 8e3)) break;
  }
  if (images.length === 0) {
    const tail = await client.evaluate('(document.body.innerText || "").trim().slice(-300)').catch(() => "");
    throw new VisionError(
      `${site.label}\u6CA1\u6709\u51FA\u56FE\uFF08\u7B49\u4E86 ${Math.round((Date.now() - startedAt) / 1e3)} \u79D2\uFF09\u3002\u9875\u9762\u5C3E\u90E8\uFF1A${String(tail).replace(/\s+/g, " ").slice(0, 200)}`,
      0
    );
  }
  fs2.mkdirSync(outDir, { recursive: true });
  const files = [];
  let index = 0;
  for (const image of images.slice(0, want)) {
    index += 1;
    const base64 = await fetchImageAsBase64(client, image.src);
    if (base64 === "") {
      log("\u4E0B\u8F7D\u5931\u8D25\uFF08\u53EF\u80FD\u662F\u7B7E\u540D URL \u8FC7\u671F\uFF09", { index, src: image.src.slice(0, 80) });
      continue;
    }
    const buf = Buffer.from(base64, "base64");
    if (buf.length === 0) continue;
    const file = path2.join(outDir, `web-image-${Date.now()}-${index}.${extOf(buf)}`);
    fs2.writeFileSync(file, buf);
    files.push(file);
    log("\u5DF2\u4FDD\u5B58\u751F\u6210\u56FE", { index, file, kb: Math.round(buf.length / 1024), w: image.w, h: image.h });
  }
  if (files.length === 0) {
    throw new VisionError(`${site.label}\u51FA\u4E86 ${images.length} \u5F20\u56FE\u4F46\u4E00\u5F20\u90FD\u6CA1\u4E0B\u8F7D\u4E0B\u6765\uFF08\u7B7E\u540D URL \u53EF\u80FD\u5DF2\u8FC7\u671F\uFF09\uFF0C\u53EF\u91CD\u8BD5\u4E00\u6B21`, 0);
  }
  return { files, elapsedMs: Date.now() - startedAt, via };
}

// src/vision/web/index.ts
function webProfileDir(dshHome, site) {
  return path3.join(dshHome, "storages", "dsh-remote-dafeiyu", "webvision", site);
}
var runtimes = /* @__PURE__ */ new Map();
var MAX_QUEUE = 2;
function runtimeOf(site) {
  let runtime = runtimes.get(site);
  if (!runtime) {
    runtime = { chain: Promise.resolve(), pending: 0, lastUsed: 0 };
    runtimes.set(site, runtime);
  }
  return runtime;
}
function scheduleIdleClose(site, options) {
  const runtime = runtimeOf(site);
  if (runtime.idleTimer) clearTimeout(runtime.idleTimer);
  const idleMs = options.idleMs ?? 5 * 6e4;
  runtime.idleTimer = setTimeout(() => {
    void closeSite(site, options.log);
  }, idleMs);
  runtime.idleTimer.unref?.();
}
async function closeSite(site, log) {
  const runtime = runtimes.get(site);
  if (!runtime) return;
  if (runtime.idleTimer) {
    clearTimeout(runtime.idleTimer);
    runtime.idleTimer = void 0;
  }
  const client = runtime.client;
  runtime.client = void 0;
  if (client) {
    log?.("\u5173\u95ED\u7F51\u9875\u7248\u6D4F\u89C8\u5668", { site });
    await client.close().catch(() => void 0);
  }
}
async function closeAll(log) {
  for (const site of runtimes.keys()) await closeSite(site, log);
}
async function ensureBrowser(site, options, headless) {
  const runtime = runtimeOf(site);
  if (runtime.client) {
    runtime.lastUsed = Date.now();
    return runtime.client;
  }
  const profileDir = webProfileDir(options.dshHome, site);
  fs3.mkdirSync(profileDir, { recursive: true });
  const client = await launchCdpBrowser({
    profileDir,
    headless,
    log: options.log
  });
  runtime.client = client;
  runtime.headless = headless;
  runtime.lastUsed = Date.now();
  return client;
}
async function askViaWeb(site, input, options) {
  const runtime = runtimeOf(site);
  if (runtime.pending >= MAX_QUEUE) {
    throw new VisionError(`${SITES[site].label}\u8FD8\u5728\u5904\u7406\u4E0A\u4E00\u4E2A\u8BF7\u6C42\uFF08\u7F51\u9875\u7248\u4E00\u6B21\u53EA\u80FD\u8DD1\u4E00\u4E2A\uFF09\uFF0C\u7B49\u5B83\u7B54\u5B8C\u518D\u8BD5`, 429);
  }
  runtime.pending += 1;
  const gap = Math.max(0, (options.minGapMs ?? 5e3) - (Date.now() - runtime.lastUsed));
  const task = runtime.chain.catch(() => void 0).then(async () => {
    if (gap > 0) await new Promise((resolve) => setTimeout(resolve, gap));
    const client = await ensureBrowser(site, options, options.headless !== false);
    try {
      return await askSite(client, SITES[site], {
        textOnly: true,
        base64: "",
        mime: "image/png",
        prompt: input.prompt,
        timeoutMs: input.timeoutMs,
        project: options.project,
        log: options.log
      });
    } finally {
      runtime.lastUsed = Date.now();
      scheduleIdleClose(site, options);
    }
  }).finally(() => {
    runtime.pending = Math.max(0, runtime.pending - 1);
  });
  runtime.chain = task.catch(() => void 0);
  return task;
}
async function recognizeViaWeb(site, input, options) {
  const runtime = runtimeOf(site);
  if (runtime.pending >= MAX_QUEUE) {
    throw new VisionError(`${SITES[site].label}\u8FD8\u5728\u5904\u7406\u4E0A\u4E00\u4E2A\u8BF7\u6C42\uFF08\u7F51\u9875\u7248\u4E00\u6B21\u53EA\u80FD\u8DD1\u4E00\u4E2A\uFF09\uFF0C\u7B49\u5B83\u7B54\u5B8C\u518D\u8BD5`, 429);
  }
  runtime.pending += 1;
  const gap = Math.max(0, (options.minGapMs ?? 5e3) - (Date.now() - runtime.lastUsed));
  const task = runtime.chain.catch(() => void 0).then(async () => {
    if (gap > 0) await new Promise((resolve) => setTimeout(resolve, gap));
    const client = await ensureBrowser(site, options, options.headless !== false);
    try {
      return await askSite(client, SITES[site], {
        base64: input.base64,
        mime: input.mime,
        prompt: input.prompt,
        timeoutMs: input.timeoutMs,
        project: options.project,
        log: options.log
      });
    } finally {
      runtime.lastUsed = Date.now();
      scheduleIdleClose(site, options);
    }
  }).finally(() => {
    runtime.pending = Math.max(0, runtime.pending - 1);
  });
  runtime.chain = task.catch(() => void 0);
  return task;
}
async function runLoginSession(client, site, options = {}) {
  const startedAt = Date.now();
  const deadline = Date.now() + (options.waitMs ?? 18e4);
  await client.goto(SITES[site].loginUrl);
  await client.bringToFront();
  options.log?.("\u767B\u5F55\u7A97\u53E3\u5DF2\u5F39\u51FA\u5E76\u7F6E\u9876", { site });
  const ready = await pollTrue(client, `!!document.querySelector(${JSON.stringify(SITES[site].editorSelector)})`, 25e3);
  let loggedIn = false;
  if (ready) {
    let streak = 0;
    while (Date.now() < deadline) {
      const now = await isLoggedIn(client, SITES[site]);
      streak = now ? streak + 1 : 0;
      if (streak >= 2) {
        loggedIn = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 2e3));
    }
  } else {
    options.log?.("\u767B\u5F55\u7A97\u53E3\u91CC\u9875\u9762\u6CA1\u6E32\u67D3\u51FA\u6765\uFF08\u627E\u4E0D\u5230\u8F93\u5165\u6846\uFF09\uFF0C\u7EE7\u7EED\u7B49", { site });
  }
  await client.bringToFront().catch(() => void 0);
  return { loggedIn, waitedMs: Date.now() - startedAt };
}
async function loginSite(site, options) {
  const runtime = runtimeOf(site);
  const alreadyBusy = runtime.client !== void 0 || runtime.pending > 0;
  if (alreadyBusy) await closeSite(site, options.log);
  const client = await ensureBrowser(site, options, false);
  try {
    const result = await runLoginSession(client, site, { waitMs: options.waitMs, log: options.log });
    runtime.lastUsed = Date.now();
    scheduleIdleClose(site, { ...options, idleMs: 12e4 });
    return result;
  } catch (error) {
    await closeSite(site, options.log);
    throw error;
  }
}
async function generateImageViaWeb(site, input, options) {
  const runtime = runtimeOf(site);
  if (runtime.pending >= MAX_QUEUE) {
    throw new VisionError(`${SITES[site].label}\u8FD8\u5728\u5904\u7406\u4E0A\u4E00\u4E2A\u8BF7\u6C42\uFF08\u7F51\u9875\u7248\u4E00\u6B21\u53EA\u80FD\u8DD1\u4E00\u4E2A\uFF09\uFF0C\u7B49\u5B83\u8DD1\u5B8C\u518D\u8BD5`, 429);
  }
  runtime.pending += 1;
  const gap = Math.max(0, (options.minGapMs ?? 5e3) - (Date.now() - runtime.lastUsed));
  const task = runtime.chain.catch(() => void 0).then(async () => {
    if (gap > 0) await new Promise((resolve) => setTimeout(resolve, gap));
    const client = await ensureBrowser(site, options, options.headless !== false);
    try {
      await client.goto(SITES[site].loginUrl);
      const ready = await pollTrue(client, `!!document.querySelector(${JSON.stringify(SITES[site].editorSelector)})`, 25e3);
      if (!ready) throw new VisionError(`${SITES[site].label}\u9875\u9762\u6CA1\u52A0\u8F7D\u51FA\u6765\uFF08\u627E\u4E0D\u5230\u8F93\u5165\u6846\uFF09`, 0);
      const loggedIn = await isLoggedIn(client, SITES[site]);
      if (!loggedIn) {
        throw new VisionError(
          `${SITES[site].label}\u6CA1\u6709\u767B\u5F55\uFF1A\u5148\u5728\u8BBE\u7F6E\u9875\u300C\u7F51\u9875\u7248\uFF08\u514D key\uFF09\u300D\u91CC\u70B9\u300C\u767B\u5F55 ${SITES[site].label}\u300D\u767B\u4E00\u6B21`,
          401
        );
      }
      return await generateImages(client, SITES[site], imageOutDir(options.dshHome), {
        prompt: input.prompt,
        count: input.count,
        timeoutMs: input.timeoutMs,
        settleMs: input.settleMs,
        log: options.log
      });
    } finally {
      runtime.lastUsed = Date.now();
      scheduleIdleClose(site, options);
    }
  }).finally(() => {
    runtime.pending = Math.max(0, runtime.pending - 1);
  });
  runtime.chain = task.catch(() => void 0);
  return task;
}
async function webStatus(site, options) {
  const profileDir = webProfileDir(options.dshHome, site);
  const base = { site, label: SITES[site].label, profileDir, profileExists: fs3.existsSync(profileDir) };
  try {
    const client = await ensureBrowser(site, options, true);
    const probe = await probeLogin(client, SITES[site]);
    const runtime = runtimeOf(site);
    if (runtime.headless === true) await closeSite(site, options.log);
    else scheduleIdleClose(site, options);
    return { ...base, loggedIn: probe.loggedIn, url: probe.url };
  } catch (error) {
    return { ...base, loggedIn: false, error: String(error?.message ?? error) };
  }
}

// src/vision/service.ts
var MAX_IMAGE_BYTES = 20 * 1024 * 1024;
function assertUsable(config, image) {
  if (!config.enabled) {
    throw new VisionError("\u8BC6\u56FE\u672A\u5F00\u542F\uFF1A\u8BBE\u7F6E \u2192 \u5927\u80A5\u9C7C \u2192 \u4EBA\u8BBE \u2192 \u8BC6\u56FE\uFF0C\u6253\u5F00\u603B\u5F00\u5173", 0);
  }
  if (image.base64 === "") throw new VisionError("\u56FE\u7247\u5185\u5BB9\u4E3A\u7A7A", 0);
  if (image.base64.length * 0.75 > MAX_IMAGE_BYTES) throw new VisionError("\u56FE\u7247\u592A\u5927\uFF08\u4E0A\u9650 20MB\uFF09\uFF0C\u5148\u538B\u7F29\u518D\u53D1", 0);
}
async function recognizeViaBrowser(config, image, dshHome, log) {
  assertUsable(config, image);
  const prompt = typeof image.prompt === "string" && image.prompt.trim() !== "" ? image.prompt.trim() : config.prompt;
  const result = await recognizeViaWeb(
    config.webSite,
    { base64: image.base64, mime: image.mime, prompt, timeoutMs: config.timeoutMs },
    { dshHome, headless: config.webHeadless, project: config.webProject, log }
  );
  return result.truncated ? `${result.text}

\uFF08\u7F51\u9875\u7248\u751F\u6210\u8D85\u65F6\u88AB\u622A\u65AD\uFF1A\u4EE5\u4E0A\u662F\u5DF2\u751F\u6210\u7684\u90E8\u5206\uFF0C\u53EF\u52A0\u5927\u8D85\u65F6\u6216\u91CD\u8BD5\uFF09` : result.text;
}
function composeRecognition(branches) {
  const ok = branches.filter((b) => b.result.ok && (b.result.text ?? "").trim() !== "");
  const failed = branches.filter((b) => !(b.result.ok && (b.result.text ?? "").trim() !== ""));
  if (ok.length === 0) {
    const reasons = failed.map((b) => `${b.label}=${b.result.error ?? "\u6CA1\u6709\u8FD4\u56DE\u5185\u5BB9"}`).join("\uFF1B");
    throw new VisionError(`\u8BC6\u56FE\u4E24\u8DEF\u90FD\u5931\u8D25\u4E86\uFF1A${reasons || "\u539F\u56E0\u4E0D\u660E"}`, 0);
  }
  const body = ok.length === 1 ? (ok[0]?.result.text ?? "").trim() : ok.map((b) => `\u3010${b.label}\u3011
${(b.result.text ?? "").trim()}`).join("\n\n");
  if (failed.length === 0) return body;
  const note = failed.map((b) => `${b.label} \u5931\u8D25\uFF1A${b.result.error ?? "\u6CA1\u6709\u8FD4\u56DE\u5185\u5BB9"}`).join("\uFF1B");
  return `${body}

\uFF08\u53E6\u4E00\u8DEF\u6CA1\u6210\uFF0C\u5DF2\u5FFD\u7565\uFF1A${note}\uFF09`;
}
async function runRecognition(config, image, deps) {
  assertUsable(config, image);
  const plan = planRecognition(config);
  const webImpl = deps.webRecognize ?? recognizeViaBrowser;
  const fail = (error) => {
    const asVision = error;
    return {
      ok: false,
      error: String(asVision?.message ?? error),
      status: typeof asVision?.status === "number" ? asVision.status : 0
    };
  };
  const webRun = async () => {
    try {
      return { ok: true, text: await webImpl(config, image, deps.dshHome, deps.log) };
    } catch (error) {
      return fail(error);
    }
  };
  const apiRun = async () => {
    try {
      return { ok: true, text: await recognize(config, image) };
    } catch (error) {
      return fail(error);
    }
  };
  const webLabel = `\u7F51\u9875\u7248${config.webSite === "gemini" ? " Gemini" : "\u8C46\u5305"}`;
  const apiLabel = `\u5916\u6302\u6A21\u578B${config.model === "" ? "" : `\uFF08${config.model}\uFF09`}`;
  if (plan.webSite && plan.api) {
    const [web, api2] = await Promise.all([webRun(), apiRun()]);
    deps.log?.("\u8BC6\u56FE\u590D\u5408\u6A21\u5F0F\u5B8C\u6210", { web: web.ok, api: api2.ok });
    return composeRecognition([
      { label: webLabel, result: web },
      { label: apiLabel, result: api2 }
    ]);
  }
  if (plan.webSite) {
    const web = await webRun();
    if (!web.ok) throw new VisionError(web.error ?? "\u7F51\u9875\u7248\u8BC6\u56FE\u5931\u8D25", web.status ?? 0);
    return composeRecognition([{ label: webLabel, result: web }]);
  }
  const api = await apiRun();
  if (!api.ok) throw new VisionError(api.error ?? "\u5916\u6302\u6A21\u578B\u8BC6\u56FE\u5931\u8D25", api.status ?? 0);
  return composeRecognition([{ label: apiLabel, result: api }]);
}
function visionDir(dshHome) {
  return path4.join(dshHome, "storages", "dsh-remote-dafeiyu");
}
function visionConfigFile(dshHome) {
  return path4.join(visionDir(dshHome), "vision.json");
}
function readVisionConfig(file) {
  try {
    const raw = fs4.readFileSync(file, "utf8");
    return normalizeVisionConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_VISION_CONFIG };
  }
}
function writeVisionConfig(file, config) {
  try {
    fs4.mkdirSync(path4.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs4.writeFileSync(tmp, `${JSON.stringify(config, null, 2)}
`, "utf8");
    fs4.renameSync(tmp, file);
    return true;
  } catch {
    return false;
  }
}
function errorSnippet(body) {
  const text = String(body ?? "").replace(/\s+/g, " ").trim();
  return text.length > 240 ? `${text.slice(0, 240)}\u2026` : text;
}
async function recognize(config, image) {
  assertUsable(config, image);
  if (config.apiKey.trim() === "") {
    throw new VisionError("\u8BC6\u56FE\u8FD8\u6CA1\u914D\u7F6E API Key\uFF1A\u8BBE\u7F6E \u2192 \u5927\u80A5\u9C7C \u2192 \u4EBA\u8BBE \u2192 \u8BC6\u56FE\u91CC\u586B\u5916\u6302\u89C6\u89C9\u6A21\u578B\u7684 key", 0);
  }
  const prepared = buildRequest(config, image);
  let response;
  try {
    response = await fetch(prepared.url, {
      method: prepared.method,
      headers: prepared.headers,
      body: prepared.body,
      signal: typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? AbortSignal.timeout(config.timeoutMs) : void 0
    });
  } catch (error) {
    const reason = String(error?.message ?? error);
    throw new VisionError(`\u8FDE\u4E0D\u4E0A\u8BC6\u56FE\u6A21\u578B\uFF08${prepared.url}\uFF09\uFF1A${reason}`, 0);
  }
  const raw = await response.text();
  if (!response.ok) {
    throw new VisionError(`\u8BC6\u56FE\u6A21\u578B\u8FD4\u56DE HTTP ${response.status}\uFF1A${errorSnippet(raw) || "\uFF08\u7A7A\u54CD\u5E94\uFF09"}`, response.status);
  }
  let json3;
  try {
    json3 = raw === "" ? {} : JSON.parse(raw);
  } catch {
    throw new VisionError(`\u8BC6\u56FE\u6A21\u578B\u8FD4\u56DE\u7684\u4E0D\u662F JSON\uFF1A${errorSnippet(raw)}`, response.status);
  }
  const text = prepared.extract(json3);
  if (text === "") throw new VisionError("\u8BC6\u56FE\u6A21\u578B\u8FD4\u56DE\u4E86\u7A7A\u63CF\u8FF0\uFF08\u6362\u4E00\u5F20\u56FE\u6216\u68C0\u67E5\u63D0\u793A\u8BCD\uFF09", response.status);
  return text;
}
async function listModels(config) {
  const base = String(config.apiBase ?? "").replace(/\/+$/, "");
  const url = `${base}/models`;
  let response;
  try {
    response = await fetch(url, {
      method: "GET",
      headers: config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {},
      signal: typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? AbortSignal.timeout(15e3) : void 0
    });
  } catch (error) {
    throw new VisionError(`\u62C9\u6A21\u578B\u5217\u8868\u5931\u8D25\uFF08${url}\uFF09\uFF1A${String(error?.message ?? error)}`, 0);
  }
  const raw = await response.text();
  if (!response.ok) throw new VisionError(`\u62C9\u6A21\u578B\u5217\u8868\u5931\u8D25 HTTP ${response.status}\uFF1A${errorSnippet(raw)}`, response.status);
  try {
    const json3 = JSON.parse(raw);
    const models = Array.isArray(json3.data) ? json3.data.map((item) => typeof item?.id === "string" ? item.id : "").filter((id) => id !== "") : [];
    if (models.length === 0) throw new VisionError("\u6A21\u578B\u5217\u8868\u662F\u7A7A\u7684\uFF08\u8FD9\u4E2A\u63A5\u53E3\u53EF\u80FD\u4E0D\u652F\u6301 /models\uFF09", 0);
    return models;
  } catch (error) {
    if (error instanceof VisionError) throw error;
    throw new VisionError(`\u6A21\u578B\u5217\u8868\u89E3\u6790\u5931\u8D25\uFF1A${errorSnippet(raw)}`, response.status);
  }
}
function createVisionService(dshHome, log, deps) {
  const dir = visionDir(dshHome);
  const configFile = visionConfigFile(dshHome);
  let config = readVisionConfig(configFile);
  return {
    dir,
    configFile,
    current: () => config,
    view: () => toView(config),
    save(input) {
      const next = normalizeVisionConfig(input, config);
      if (!writeVisionConfig(configFile, next)) {
        return { ok: false, error: "\u914D\u7F6E\u5199\u4E0D\u8FDB\u53BB\uFF08\u68C0\u67E5\u78C1\u76D8/\u6743\u9650\uFF09" };
      }
      config = next;
      return { ok: true, config: toView(config) };
    },
    enabled: () => config.enabled,
    recognize: (image) => runRecognition(config, image, { dshHome, log, webRecognize: deps?.webRecognize }),
    listModels: () => listModels(config),
    webStatus: (site) => webStatus(site, { dshHome, headless: config.webHeadless, log }),
    webAsk: (site, askInput) => askViaWeb(site, askInput, { dshHome, headless: config.webHeadless, project: config.webProject, log }),
    webLogin: (site, waitMs) => loginSite(site, { dshHome, headless: false, waitMs, log }),
    generateImage: (prompt, count) => generateImageViaWeb(
      config.webSite,
      { prompt, count, timeoutMs: config.timeoutMs },
      { dshHome, headless: config.webHeadless, project: config.webProject, log }
    ),
    dispose: () => closeAll(log),
    describe: () => {
      const plan = planRecognition(config);
      return {
        enabled: config.enabled,
        protocol: resolveProtocol(config),
        freeDoubao: config.freeDoubao,
        mode: config.mode,
        webSite: plan.webSite,
        configured: plan.webSite !== null || config.apiKey !== "",
        apiKeyHint: redactKey(config.apiKey),
        model: config.model
      };
    }
  };
}

// src/vision/tools.ts
import { readFile } from "node:fs/promises";

// src/vision/recognize-json.ts
import path6 from "node:path";

// src/vision/image.ts
import { deflateSync, inflateSync } from "node:zlib";
var PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
var PNG_CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
function toBox(width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height)) return void 0;
  if (width <= 0 || height <= 0) return void 0;
  return { width, height };
}
function detectFormat(bytes) {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return "png";
  if (bytes.length >= 2 && bytes.readUInt8(0) === 255 && bytes.readUInt8(1) === 216) return "jpeg";
  if (bytes.length >= 6) {
    const magic = bytes.toString("latin1", 0, 6);
    if (magic === "GIF87a" || magic === "GIF89a") return "gif";
  }
  if (bytes.length >= 12 && bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP") return "webp";
  if (bytes.length >= 2 && bytes.readUInt8(0) === 66 && bytes.readUInt8(1) === 77) return "bmp";
  return "unknown";
}
function pngSize(bytes) {
  if (bytes.length < 24) return void 0;
  if (!bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return void 0;
  if (bytes.toString("latin1", 12, 16) !== "IHDR") return void 0;
  return toBox(bytes.readUInt32BE(16), bytes.readUInt32BE(20));
}
function isSofMarker(marker) {
  if (marker < 192 || marker > 207) return false;
  return marker !== 196 && marker !== 200 && marker !== 204;
}
function jpegSize(bytes) {
  let offset = 2;
  while (offset + 3 < bytes.length) {
    if (bytes.readUInt8(offset) !== 255) {
      offset += 1;
      continue;
    }
    let marker = bytes.readUInt8(offset + 1);
    while (marker === 255 && offset + 2 < bytes.length) {
      offset += 1;
      marker = bytes.readUInt8(offset + 1);
    }
    if (marker === 1 || marker === 216 || marker >= 208 && marker <= 215) {
      offset += 2;
      continue;
    }
    if (marker === 217 || marker === 218) return void 0;
    if (offset + 4 > bytes.length) return void 0;
    const segmentLength = bytes.readUInt16BE(offset + 2);
    if (segmentLength < 2) return void 0;
    if (isSofMarker(marker)) {
      if (offset + 9 > bytes.length) return void 0;
      const height = bytes.readUInt16BE(offset + 5);
      const width = bytes.readUInt16BE(offset + 7);
      return toBox(width, height);
    }
    offset += 2 + segmentLength;
  }
  return void 0;
}
function gifSize(bytes) {
  if (bytes.length < 10) return void 0;
  const magic = bytes.toString("latin1", 0, 6);
  if (magic !== "GIF87a" && magic !== "GIF89a") return void 0;
  return toBox(bytes.readUInt16LE(6), bytes.readUInt16LE(8));
}
function webpSize(bytes) {
  if (bytes.length < 16) return void 0;
  const fourcc = bytes.toString("latin1", 12, 16);
  if (fourcc === "VP8X") {
    if (bytes.length < 30) return void 0;
    return toBox(bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1);
  }
  if (fourcc === "VP8 ") {
    if (bytes.length < 30) return void 0;
    if (bytes.readUInt8(23) !== 157 || bytes.readUInt8(24) !== 1 || bytes.readUInt8(25) !== 42) return void 0;
    return toBox(bytes.readUInt16LE(26) & 16383, bytes.readUInt16LE(28) & 16383);
  }
  if (fourcc === "VP8L") {
    if (bytes.length < 25) return void 0;
    if (bytes.readUInt8(20) !== 47) return void 0;
    const bits = bytes.readUInt32LE(21);
    return toBox((bits & 16383) + 1, (bits >>> 14 & 16383) + 1);
  }
  return void 0;
}
function bmpSize(bytes) {
  if (bytes.length < 26) return void 0;
  if (bytes.readUInt8(0) !== 66 || bytes.readUInt8(1) !== 77) return void 0;
  return toBox(Math.abs(bytes.readInt32LE(18)), Math.abs(bytes.readInt32LE(22)));
}
function imageSize(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 2) return void 0;
  try {
    switch (detectFormat(bytes)) {
      case "png":
        return pngSize(bytes);
      case "jpeg":
        return jpegSize(bytes);
      case "gif":
        return gifSize(bytes);
      case "webp":
        return webpSize(bytes);
      case "bmp":
        return bmpSize(bytes);
      default:
        return void 0;
    }
  } catch {
    return void 0;
  }
}
var crcTable;
function crc32(bytes) {
  if (!crcTable) {
    const table2 = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = (c & 1) !== 0 ? 3988292384 ^ c >>> 1 : c >>> 1;
      table2[n] = c >>> 0;
    }
    crcTable = table2;
  }
  const table = crcTable;
  let crc = 4294967295;
  for (const byte of bytes) crc = crc >>> 8 ^ table[(crc ^ byte) & 255];
  return (crc ^ 4294967295) >>> 0;
}
function pngChunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length, 0);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([head, body, tail]);
}
function readPngChunks(bytes) {
  const chunks = [];
  let offset = 8;
  while (offset + 8 <= bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString("latin1", offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) throw new Error(`PNG \u6570\u636E\u88AB\u622A\u65AD\uFF1Achunk\u300C${type}\u300D\u58F0\u660E ${length} \u5B57\u8282\u4F46\u6587\u4EF6\u4E0D\u591F\u957F`);
    chunks.push({ type, data: bytes.subarray(dataStart, dataEnd) });
    if (type === "IEND") break;
    offset = dataEnd + 4;
  }
  return chunks;
}
function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}
function unfilter(raw, width, height, bpp) {
  const rowBytes = width * bpp;
  const stride = rowBytes + 1;
  if (raw.length < stride * height) {
    throw new Error(`PNG \u50CF\u7D20\u6570\u636E\u4E0D\u591F\uFF1A\u8981\u6709 ${stride * height} \u5B57\u8282\uFF0C\u5B9E\u9645 ${raw.length} \u5B57\u8282`);
  }
  const out = Buffer.alloc(rowBytes * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw.readUInt8(y * stride);
    const src = y * stride + 1;
    const dst = y * rowBytes;
    const upRow = dst - rowBytes;
    for (let x = 0; x < rowBytes; x += 1) {
      const value = raw.readUInt8(src + x);
      const left = x >= bpp ? out.readUInt8(dst + x - bpp) : 0;
      const up = y > 0 ? out.readUInt8(upRow + x) : 0;
      const upLeft = y > 0 && x >= bpp ? out.readUInt8(upRow + x - bpp) : 0;
      let decoded;
      switch (filter) {
        case 0:
          decoded = value;
          break;
        case 1:
          decoded = value + left;
          break;
        case 2:
          decoded = value + up;
          break;
        case 3:
          decoded = value + (left + up >> 1);
          break;
        case 4:
          decoded = value + paeth(left, up, upLeft);
          break;
        default:
          throw new Error(`PNG \u884C\u8FC7\u6EE4\u7C7B\u578B\u4E0D\u8BA4\u8BC6\uFF1A${filter}\uFF08\u53EA\u652F\u6301 0..4\uFF09`);
      }
      out.writeUInt8(decoded & 255, dst + x);
    }
  }
  return out;
}
function clampInt(value, min, max) {
  return Math.min(Math.max(value, min), max);
}
function cropPng(bytes, box) {
  const format = detectFormat(bytes);
  if (format !== "png") throw new Error(`\u88C1\u5207\u53EA\u652F\u6301 PNG\uFF0C\u6536\u5230\u7684\u662F ${format}`);
  const chunks = readPngChunks(bytes);
  const ihdr = chunks.find((chunk) => chunk.type === "IHDR");
  if (!ihdr || ihdr.data.length < 13) throw new Error("PNG \u7F3A\u5C11 IHDR\uFF0C\u65E0\u6CD5\u88C1\u5207");
  const width = ihdr.data.readUInt32BE(0);
  const height = ihdr.data.readUInt32BE(4);
  const bitDepth = ihdr.data.readUInt8(8);
  const colorType = ihdr.data.readUInt8(9);
  const interlace = ihdr.data.readUInt8(12);
  if (width <= 0 || height <= 0) throw new Error(`PNG \u5C3A\u5BF8\u4E0D\u5408\u6CD5\uFF1A${width}x${height}`);
  if (bitDepth !== 8) throw new Error(`\u88C1\u5207\u53EA\u652F\u6301 8 \u4F4D\u6DF1\u7684 PNG\uFF0C\u6536\u5230\u7684\u662F ${bitDepth} \u4F4D`);
  const channels = PNG_CHANNELS[colorType];
  if (channels === void 0) throw new Error(`\u88C1\u5207\u4E0D\u652F\u6301 PNG \u989C\u8272\u7C7B\u578B ${colorType}\uFF08\u53EA\u652F\u6301 0/2/3/4/6\uFF09`);
  if (interlace !== 0) throw new Error("\u88C1\u5207\u4E0D\u652F\u6301\u9694\u884C\u626B\u63CF\uFF08interlace=1\uFF09\u7684 PNG");
  const [bx1, by1, bx2, by2] = box;
  for (const value of [bx1, by1, bx2, by2]) {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new Error(`\u88C1\u5207\u6846\u4E0D\u5408\u6CD5\uFF1A\u5750\u6807\u5FC5\u987B\u662F\u6709\u9650\u6570\u5B57\uFF0C\u6536\u5230\u300C${String(value)}\u300D`);
    }
  }
  const x1 = clampInt(Math.floor(bx1), 0, width);
  const y1 = clampInt(Math.floor(by1), 0, height);
  const x2 = clampInt(Math.floor(bx2), 0, width);
  const y2 = clampInt(Math.floor(by2), 0, height);
  if (x2 <= x1 || y2 <= y1) {
    throw new Error(`\u88C1\u5207\u6846\u4E0D\u5408\u6CD5\uFF1A[${bx1}, ${by1}, ${bx2}, ${by2}] \u5728\u56FE\uFF08${width}x${height}\uFF09\u5916\u6216\u5BBD\u9AD8\u4E3A 0`);
  }
  const cropWidth = x2 - x1;
  const cropHeight = y2 - y1;
  const idatParts = chunks.filter((chunk) => chunk.type === "IDAT").map((chunk) => chunk.data);
  if (idatParts.length === 0) throw new Error("PNG \u7F3A\u5C11 IDAT\uFF0C\u65E0\u6CD5\u88C1\u5207");
  const pixels = unfilter(inflateSync(Buffer.concat(idatParts)), width, height, channels);
  const srcRowBytes = width * channels;
  const dstRowBytes = cropWidth * channels;
  const reencoded = Buffer.alloc((dstRowBytes + 1) * cropHeight);
  for (let row = 0; row < cropHeight; row += 1) {
    const dstRow = row * (dstRowBytes + 1);
    reencoded.writeUInt8(0, dstRow);
    const srcStart = (y1 + row) * srcRowBytes + x1 * channels;
    pixels.copy(reencoded, dstRow + 1, srcStart, srcStart + dstRowBytes);
  }
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(cropWidth, 0);
  ihdrData.writeUInt32BE(cropHeight, 4);
  ihdrData.writeUInt8(8, 8);
  ihdrData.writeUInt8(colorType, 9);
  ihdrData.writeUInt8(0, 10);
  ihdrData.writeUInt8(0, 11);
  ihdrData.writeUInt8(0, 12);
  const paletteChunks = chunks.filter((chunk) => chunk.type === "PLTE" || chunk.type === "tRNS").map((chunk) => pngChunk(chunk.type, chunk.data));
  if (colorType === 3 && paletteChunks.length === 0) throw new Error("PNG \u662F\u8C03\u8272\u677F\u56FE\uFF08colorType 3\uFF09\u4F46\u6CA1\u6709 PLTE");
  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk("IHDR", ihdrData),
    ...paletteChunks,
    pngChunk("IDAT", deflateSync(reencoded)),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}

// src/vision/geometry.ts
function edge(i, length, count) {
  return Math.round(i * length / count);
}
function cellNumber(row, col, cols) {
  return row * cols + col + 1;
}
function computeGrid(size, rows = 4, cols = 4) {
  const r = Math.min(64, Math.max(1, Math.round(rows)));
  const c = Math.min(64, Math.max(1, Math.round(cols)));
  const widthEdges = Array.from({ length: c + 1 }, (_, i) => edge(i, size.width, c));
  const heightEdges = Array.from({ length: r + 1 }, (_, i) => edge(i, size.height, r));
  return {
    rows: r,
    cols: c,
    cell_size: [widthEdges[1] - widthEdges[0], heightEdges[1] - heightEdges[0]]
  };
}
function cellBox(size, grid, n) {
  const total = grid.rows * grid.cols;
  if (!Number.isInteger(n) || n < 1 || n > total) throw new Error(`\u683C\u5B50\u7F16\u53F7\u4E0D\u5408\u6CD5\uFF1A${n}\uFF08\u8303\u56F4 1..${total}\uFF09`);
  const index = n - 1;
  const row = Math.floor(index / grid.cols);
  const col = index % grid.cols;
  const x1 = edge(col, size.width, grid.cols);
  const x2 = edge(col + 1, size.width, grid.cols);
  const y1 = edge(row, size.height, grid.rows);
  const y2 = edge(row + 1, size.height, grid.rows);
  return { box: [x1, y1, x2, y2], center: [(x1 + x2) / 2, (y1 + y2) / 2] };
}
function cellOfPoint(point, size, grid) {
  const [px, py] = point;
  const pick = (value, length, count) => {
    for (let i = 0; i < count; i += 1) {
      const start = edge(i, length, count);
      const end = edge(i + 1, length, count);
      const last = i === count - 1;
      if (value >= start && (last ? value <= end : value < end)) return i;
    }
    return value < 0 ? 0 : count - 1;
  };
  return cellNumber(pick(py, size.height, grid.rows), pick(px, size.width, grid.cols), grid.cols);
}
function normalizeBox(raw, size) {
  const values = Array.isArray(raw) ? raw.map((value) => Number(value)) : [];
  if (values.length !== 4 || values.some((value) => !Number.isFinite(value))) return void 0;
  const [ax, ay, bx, by] = values;
  const x1 = Math.max(0, Math.min(size.width, Math.round(Math.min(ax, bx))));
  const x2 = Math.max(0, Math.min(size.width, Math.round(Math.max(ax, bx))));
  const y1 = Math.max(0, Math.min(size.height, Math.round(Math.min(ay, by))));
  const y2 = Math.max(0, Math.min(size.height, Math.round(Math.max(ay, by))));
  if (x2 <= x1 || y2 <= y1) return void 0;
  return [x1, y1, x2, y2];
}
function centerOf(box) {
  return [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
}
function areaOf(box) {
  return (box[2] - box[0]) * (box[3] - box[1]);
}
function viewBoxToRoot(boxInView, origin, scale) {
  if (!(scale > 0)) throw new Error(`scale \u5FC5\u987B\u662F\u6B63\u6570\uFF0C\u6536\u5230 ${scale}`);
  const [ox, oy] = origin;
  return [
    ox + boxInView[0] / scale,
    oy + boxInView[1] / scale,
    ox + boxInView[2] / scale,
    oy + boxInView[3] / scale
  ];
}

// src/vision/cache.ts
import fs5 from "node:fs";
import path5 from "node:path";
import crypto from "node:crypto";
function sha256(data) {
  return crypto.createHash("sha256").update(data).digest("hex");
}
function createVisionCache(deps) {
  const ttlMs = deps.ttlMs ?? 24 * 60 * 60 * 1e3;
  const now = deps.now ?? Date.now;
  const inFlight = /* @__PURE__ */ new Map();
  const fileOf = (key) => {
    const keyHash = sha256(key);
    return path5.join(deps.dir, keyHash.slice(0, 2), `${keyHash}.json`);
  };
  return {
    async get(key) {
      try {
        const raw = await fs5.promises.readFile(fileOf(key), "utf8");
        const parsed = JSON.parse(raw);
        if (typeof parsed.created_at !== "number" || parsed.value === void 0) return void 0;
        const ageMs = now() - parsed.created_at;
        if (ageMs < 0 || ageMs > ttlMs) return void 0;
        return { value: parsed.value, ageMs };
      } catch {
        return void 0;
      }
    },
    async set(key, value) {
      try {
        const file = fileOf(key);
        await fs5.promises.mkdir(path5.dirname(file), { recursive: true });
        const payload = JSON.stringify({ created_at: now(), key, value });
        const tmp = `${file}.${process.pid}.tmp`;
        await fs5.promises.writeFile(tmp, payload, "utf8");
        await fs5.promises.rename(tmp, file);
      } catch {
      }
    },
    async remember(key, produce) {
      const existing = inFlight.get(key);
      if (existing !== void 0) {
        const shared = await existing;
        return { ...shared, deduped: true };
      }
      const task = (async () => {
        const cached = await this.get(key);
        if (cached !== void 0) return { value: cached.value, hit: true, ageMs: cached.ageMs, deduped: false };
        const produced = await produce();
        if (produced.cacheable) await this.set(key, produced.value);
        return { value: produced.value, hit: false, ageMs: 0, deduped: false };
      })();
      inFlight.set(key, task);
      try {
        return await task;
      } finally {
        inFlight.delete(key);
      }
    },
    clearInFlight() {
      inFlight.clear();
    }
  };
}

// src/vision/structured.ts
var VISION_SCHEMA_VERSION = 1;
var MODES = ["auto", "ui", "document", "grounding", "inventory"];
var DETAILS = ["brief", "standard", "verbose"];
var SHAPE_HINT = `\u53EA\u8F93\u51FA\u4E00\u4E2A JSON \u5BF9\u8C61\uFF0C\u4E0D\u8981\u89E3\u91CA\u3001\u4E0D\u8981 Markdown \u56F4\u680F\uFF1A
{
  "mode": "ui|document|grounding|inventory|other",
  "caption": "\u4E00\u53E5\u8BDD\u8BF4\u8FD9\u5F20\u56FE\u662F\u4EC0\u4E48",
  "layout": "\u7248\u9762/\u7ED3\u6784\u7684\u4E00\u53E5\u8BDD\u63CF\u8FF0",
  "elements": [
    {
      "label": "\u5143\u7D20\u540D\uFF08\u5982 \u5173\u95ED\u6309\u94AE / \u6807\u9898 / \u8868\u683C\u7B2C3\u884C\uFF09",
      "text": "\u5143\u7D20\u91CC\u7684\u6587\u5B57\uFF08\u6CA1\u6709\u5C31\u7A7A\u4E32\uFF09",
      "confidence": 0.0-1.0,
      "box": [x1, y1, x2, y2]
    }
  ]
}
"box" \u7528**\u539F\u56FE\u50CF\u7D20**\u3001\u5DE6\u4E0A\u89D2\u4E3A\u539F\u70B9\u3001\u534A\u5F00\u533A\u95F4\uFF1B\u6846\u8981\u8D34\u5408\u5143\u7D20\u672C\u8EAB\uFF0C\u4E0D\u8981\u7ED9\u6574\u5F20\u56FE\u3002`;
function modeHint(mode) {
  if (mode === "ui") return "\u8FD9\u662F\u754C\u9762\u622A\u56FE\uFF1A\u4F18\u5148\u5217\u53EF\u4EA4\u4E92\u5143\u7D20\uFF08\u6309\u94AE\u3001\u8F93\u5165\u6846\u3001\u83DC\u5355\u9879\u3001\u5F00\u5173\u3001\u56FE\u6807\u3001\u6807\u7B7E\u9875\uFF09\u3002";
  if (mode === "document") return "\u8FD9\u662F\u6587\u6863/\u8868\u683C\u622A\u56FE\uFF1A\u4F18\u5148\u5217\u6807\u9898\u3001\u6BB5\u843D\u5757\u3001\u8868\u5934\u4E0E\u5173\u952E\u5355\u5143\u683C\u3002";
  if (mode === "grounding") return "\u53EA\u505A\u300C\u76EE\u6807\u5B9A\u4F4D\u300D\uFF1A\u6309\u8C03\u7528\u65B9\u7ED9\u7684\u63D0\u793A\u8BCD\u627E\u51FA\u5BF9\u5E94\u5143\u7D20\uFF0C\u6846\u5C3D\u91CF\u7D27\u3002";
  if (mode === "inventory") return "\u8FD9\u662F\u4E00\u5F20\u7D20\u6750/\u7269\u54C1\u6E05\u5355\uFF1A\u9010\u9879\u5217\u51FA\u6BCF\u4E2A\u53EF\u89C1\u5BF9\u8C61\u3002";
  return "\u5148\u5224\u65AD\u8FD9\u662F\u754C\u9762\u3001\u6587\u6863\u3001\u8FD8\u662F\u81EA\u7136\u573A\u666F\uFF0C\u518D\u6309\u6700\u5408\u9002\u7684\u7C92\u5EA6\u5217\u5143\u7D20\u3002";
}
function detailHint(detail) {
  if (detail === "brief") return "caption/layout \u5404\u4E00\u53E5\uFF0C\u5143\u7D20\u6700\u591A\u53D6\u6700\u91CD\u8981\u7684\u51E0\u4E2A\u3002";
  if (detail === "verbose") return "caption/layout \u5199\u7EC6\u4E00\u4E9B\uFF08\u6BCF\u9879 1~3 \u53E5\uFF09\uFF0C\u5143\u7D20\u5C3D\u91CF\u5217\u5168\u3002";
  return "caption/layout \u5404 1~2 \u53E5\uFF0C\u5143\u7D20\u5217\u4E3B\u8981\u5BF9\u8C61\u3002";
}
function buildStructuredPrompt(request) {
  const lines = [
    "\u4F60\u5728\u505A\u4E00\u6B21\u300C\u7ED3\u6784\u5316\u8BFB\u56FE\u300D\uFF1A\u628A\u56FE\u7247\u5185\u5BB9\u6574\u7406\u6210\u53EF\u5F15\u7528\u7684\u5143\u7D20\u6E05\u5355\u3002",
    SHAPE_HINT,
    modeHint(request.mode),
    detailHint(request.detail),
    `\u56FE\u7247\u88AB\u5212\u6210 ${request.grid.rows} \u884C \xD7 ${request.grid.cols} \u5217\uFF08\u884C\u4F18\u5148 1..${request.grid.rows * request.grid.cols}\uFF09\uFF0C\u4F60\u53EF\u4EE5\u7528\u5B83\u81EA\u67E5\u8986\u76D6\u5EA6\uFF0C\u4F46 box \u4ECD\u7136\u5FC5\u987B\u7ED9\u50CF\u7D20\u3002`,
    `\u6700\u591A\u5217 ${request.maxElements} \u4E2A\u5143\u7D20\uFF1B\u6846\u5FC5\u987B\u843D\u5728\u56FE\u5185\u3002`
  ];
  const extra = (request.prompt ?? "").trim();
  if (extra !== "") lines.push(`\u8C03\u7528\u65B9\u7684\u989D\u5916\u8981\u6C42\uFF08\u4F18\u5148\u6EE1\u8DB3\uFF09\uFF1A${extra}`);
  return lines.join("\n");
}
var StructuredParseError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "StructuredParseError";
  }
};
function extractJsonCandidates(text) {
  const trimmed = String(text ?? "").trim();
  if (trimmed === "") return [];
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fence !== null && fence[1] !== void 0 ? fence[1].trim() : trimmed;
  const candidates = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "{") {
      if (depth === 0) start = i;
      depth += 1;
      continue;
    }
    if (ch === "}" && depth > 0) {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        candidates.push(body.slice(start, i + 1));
        start = -1;
      }
    }
  }
  return candidates;
}
function parseStructured(text) {
  const candidates = extractJsonCandidates(text);
  if (candidates.length === 0) throw new StructuredParseError("\u6A21\u578B\u6CA1\u6709\u8FD4\u56DE JSON \u5BF9\u8C61\uFF08\u627E\u4E0D\u5230\u6210\u5BF9\u7684\u5927\u62EC\u53F7\uFF09");
  let raw;
  let lastError;
  for (let i = candidates.length - 1; i >= 0; i -= 1) {
    try {
      const parsed = JSON.parse(candidates[i]);
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
        const record2 = parsed;
        if (Array.isArray(record2.elements) || typeof record2.caption === "string") {
          raw = parsed;
          break;
        }
      }
    } catch (error) {
      lastError = error;
    }
  }
  if (raw === void 0) {
    throw new StructuredParseError(
      `\u6A21\u578B\u8FD4\u56DE\u7684 JSON \u4E0D\u5408\u7528\uFF1A${String(lastError?.message ?? lastError ?? "\u6CA1\u6709\u540C\u65F6\u542B elements/caption \u7684\u5BF9\u8C61").slice(0, 120)}`
    );
  }
  const record = raw;
  const elementsRaw = Array.isArray(record.elements) ? record.elements : [];
  const elements = [];
  for (const item of elementsRaw) {
    if (item === null || typeof item !== "object") continue;
    const element = item;
    elements.push({
      label: typeof element.label === "string" ? element.label.trim() : "",
      text: typeof element.text === "string" ? element.text : "",
      ...typeof element.confidence === "number" && Number.isFinite(element.confidence) ? { confidence: element.confidence } : {},
      box: element.box
    });
  }
  return {
    ...typeof record.mode === "string" ? { mode: record.mode } : {},
    caption: typeof record.caption === "string" ? record.caption.trim() : "",
    layout: typeof record.layout === "string" ? record.layout.trim() : "",
    elements
  };
}
function assembleElements(input) {
  const warnings = [];
  const elements = [];
  let dropped = 0;
  for (const raw of input.parsed.elements) {
    if (elements.length >= input.maxElements) break;
    const box = normalizeBox(raw.box, input.size);
    if (box === void 0) {
      dropped += 1;
      continue;
    }
    const center = centerOf(box);
    elements.push({
      id: `el_${elements.length + 1}`,
      label: raw.label === "" ? "(\u672A\u547D\u540D\u5143\u7D20)" : raw.label,
      text: raw.text,
      ...raw.confidence === void 0 ? {} : { confidence: Math.max(0, Math.min(1, raw.confidence)) },
      box_px: box,
      center_px: center,
      cell: cellOfPoint(center, input.size, input.grid),
      area_px: areaOf(box),
      source: "root"
    });
  }
  if (dropped > 0) warnings.push(`\u6709 ${dropped} \u4E2A\u5143\u7D20\u7684\u6846\u4E0D\u5408\u6CD5\uFF08\u8D8A\u754C/\u9000\u5316\uFF09\uFF0C\u5DF2\u4E22\u5F03`);
  if (input.parsed.elements.length > input.maxElements) {
    warnings.push(`\u5143\u7D20\u8D85\u8FC7\u4E0A\u9650 ${input.maxElements}\uFF0C\u53EA\u4FDD\u7559\u4E86\u524D ${input.maxElements} \u4E2A`);
  }
  return { elements, warnings };
}

// src/vision/recognize-json.ts
var MIME_BY_EXT = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp"
};
function mimeOfPath(file) {
  const ext = String(file).split(".").pop()?.toLowerCase() ?? "";
  return MIME_BY_EXT[ext] ?? "image/png";
}
function engineLabel(service) {
  try {
    const config = service.current();
    const model = typeof config.model === "string" ? config.model : "";
    const protocol = typeof config.protocol === "string" ? config.protocol : "";
    const apiBase = typeof config.apiBase === "string" ? config.apiBase : "";
    const webSite = typeof config.webSite === "string" ? config.webSite : "";
    return `${protocol}|${model}|${apiBase}|web:${webSite}`;
  } catch {
    return "unknown";
  }
}
function structuredCacheKey(input) {
  const parts = [
    `img:${input.fileSha}`,
    `engine:${input.engine}`,
    `mode:${input.mode}`,
    `detail:${input.detail}`,
    `prompt:${sha256(input.prompt)}`,
    `schema:${VISION_SCHEMA_VERSION}`,
    `grid:${input.grid.rows}x${input.grid.cols}`,
    `zoom:${input.zoom === void 0 ? "none" : JSON.stringify(input.zoom)}`
  ];
  return parts.join("|");
}
async function askJson(service, image, promptText) {
  let lastError;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const text = await service.recognize({ base64: image.base64, mime: image.mime, prompt: promptText });
      return { parsed: parseStructured(text), attempts: attempt };
    } catch (error) {
      lastError = error;
      if (!(error instanceof StructuredParseError)) throw error;
    }
  }
  throw lastError instanceof Error ? lastError : new StructuredParseError("\u6A21\u578B\u4E24\u6B21\u90FD\u6CA1\u7ED9\u51FA\u53EF\u89E3\u6790\u7684 JSON");
}
async function runStructuredRecognition(deps, input) {
  const size = imageSize(input.bytes);
  if (size === void 0) {
    return { ok: false, error: `\u8BA4\u4E0D\u51FA\u56FE\u7247\u5C3A\u5BF8\uFF08\u53EF\u80FD\u4E0D\u662F png/jpeg/gif/webp/bmp\uFF09\uFF1A${input.file}` };
  }
  const fileSha = sha256(input.bytes);
  const grid = computeGrid(size, input.grid.rows, input.grid.cols);
  const engine = engineLabel(deps.service);
  const cacheDir = deps.cacheDir ?? path6.resolve(deps.service.dir, "..", "vision-cache");
  const cache = createVisionCache({ dir: cacheDir, ...deps.cacheTtlMs === void 0 ? {} : { ttlMs: deps.cacheTtlMs } });
  const key = structuredCacheKey({
    fileSha,
    engine,
    mode: input.mode,
    detail: input.detail,
    prompt: input.prompt ?? "",
    grid: input.grid,
    ...input.zoom === void 0 ? {} : { zoom: input.zoom }
  });
  const warnings = [];
  const hit = input.refresh ? void 0 : await cache.get(key);
  if (hit !== void 0) {
    return { ...hit.value, cache: { hit: true, key, age_ms: hit.ageMs } };
  }
  const promptText = buildStructuredPrompt({
    ...input.prompt === void 0 ? {} : { prompt: input.prompt },
    mode: input.mode,
    detail: input.detail,
    grid: input.grid,
    maxElements: input.maxElements
  });
  let parsed;
  try {
    const asked = await askJson(deps.service, { base64: input.bytes.toString("base64"), mime: mimeOfPath(input.file) }, promptText);
    parsed = asked.parsed;
    if (asked.attempts > 1) warnings.push("\u6A21\u578B\u7B2C\u4E00\u6B21\u8FD4\u56DE\u7684\u4E0D\u662F\u5408\u6CD5 JSON\uFF0C\u5DF2\u91CD\u8BD5\u4E00\u6B21");
  } catch (error) {
    deps.log?.("\u8BC6\u56FE\u7ED3\u6784\u5316\u5931\u8D25\uFF08\u4E0D\u5199\u7F13\u5B58\uFF09", { message: String(error?.message ?? error).slice(0, 160) });
    return { ok: false, error: `\u7ED3\u6784\u5316\u8BC6\u56FE\u5931\u8D25\uFF1A${String(error?.message ?? error).slice(0, 200)}` };
  }
  const assembled = assembleElements({ parsed, size, grid, maxElements: input.maxElements });
  warnings.push(...assembled.warnings);
  const modeValue = parsed.mode !== void 0 && MODES.includes(parsed.mode) ? parsed.mode : input.mode;
  const result = {
    ok: true,
    image: { path: input.file, sha256: fileSha, width: size.width, height: size.height },
    mode: modeValue,
    mode_source: input.mode === "auto" ? "auto" : "explicit",
    detail: input.detail,
    caption: parsed.caption,
    layout: parsed.layout,
    grid: { rows: grid.rows, cols: grid.cols, cell_size: grid.cell_size },
    elements: assembled.elements,
    warnings
  };
  const zoomResult = await runZoom(deps, input, size, grid, fileSha, cache, key);
  if (zoomResult !== void 0) {
    result.zoom = zoomResult.zoom;
    warnings.push(...zoomResult.warnings);
    result.warnings = warnings;
  }
  await cache.set(key, result);
  return { ...result, cache: { hit: false, key, age_ms: 0 } };
}
async function runZoom(deps, input, size, grid, fileSha, cache, parentKey) {
  const zoom = input.zoom;
  if (zoom === void 0) return void 0;
  const warnings = [];
  const scale = typeof zoom.scale === "number" && zoom.scale > 0 ? zoom.scale : 3;
  let rootBox = zoom.box;
  if (rootBox === void 0 && typeof zoom.cell === "number") {
    rootBox = cellBox(size, grid, zoom.cell).box;
  }
  if (rootBox === void 0) {
    warnings.push("zoom \u65E2\u6CA1\u7ED9 box \u4E5F\u6CA1\u7ED9 cell\uFF0C\u5DF2\u8DF3\u8FC7\u653E\u5927\u590D\u6838");
    return { zoom: { src_box: null, scale, children: [] }, warnings };
  }
  const origin = [rootBox[0], rootBox[1]];
  let cropped;
  try {
    cropped = cropPng(input.bytes, rootBox);
  } catch (error) {
    warnings.push(`zoom \u672A\u80FD\u88C1\u56FE\uFF08${String(error?.message ?? error)}\uFF09`);
    return { zoom: { src_box: rootBox, scale, children: [] }, warnings };
  }
  const childSize = imageSize(cropped) ?? size;
  const childPrompt = buildStructuredPrompt({
    ...input.prompt === void 0 ? {} : { prompt: input.prompt },
    mode: "grounding",
    detail: input.detail,
    grid: input.grid,
    maxElements: input.maxElements
  });
  const childKey = structuredCacheKey({
    fileSha,
    engine: engineLabel(deps.service),
    mode: "grounding",
    detail: input.detail,
    prompt: `${childPrompt}|zoom:${JSON.stringify(rootBox)}@${scale}`,
    grid: input.grid,
    zoom: { box: rootBox, scale }
  });
  const cached = await cache.get(childKey);
  if (cached !== void 0) {
    return { zoom: { src_box: rootBox, scale, children: cached.value }, warnings };
  }
  try {
    const asked = await askJson(deps.service, { base64: cropped.toString("base64"), mime: "image/png" }, childPrompt);
    const childGrid = computeGrid(childSize, input.grid.rows, input.grid.cols);
    const assembled = assembleElements({ parsed: asked.parsed, size: childSize, grid: childGrid, maxElements: input.maxElements });
    const children = assembled.elements.map((element) => ({
      id: element.id,
      label: element.label,
      text: element.text,
      ...element.confidence === void 0 ? {} : { confidence: element.confidence },
      box_in_view: element.box_px,
      box_px: viewBoxToRoot(element.box_px, origin, scale).map((value) => Math.round(value))
    }));
    await cache.set(childKey, children);
    return { zoom: { src_box: rootBox, scale, children }, warnings };
  } catch (error) {
    warnings.push(`zoom \u590D\u6838\u5931\u8D25\uFF1A${String(error?.message ?? error).slice(0, 120)}`);
    void parentKey;
    return { zoom: { src_box: rootBox, scale, children: [] }, warnings };
  }
}

// src/vision/tools.ts
var MIME_BY_EXT2 = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp"
};
function mimeOf(file) {
  const ext = String(file).split(".").pop()?.toLowerCase() ?? "";
  return MIME_BY_EXT2[ext] ?? "image/png";
}
function ignoredKeys(args, known) {
  return Object.keys(args ?? {}).filter((key) => !known.includes(key));
}
function stringTool(definition) {
  return {
    name: definition.name,
    description: definition.description,
    parameters: definition.parameters,
    output: {
      schema: { type: "string" },
      render: (_args, value) => [{ type: "text", text: String(value) }]
    },
    timeoutMs: definition.timeoutMs,
    execute: definition.execute
  };
}
function buildVisionTools(service, deps) {
  return [
    stringTool({
      name: "recognize_image",
      description: '\u9ED8\u8BA4\u8FD4\u56DE**\u7ED3\u6784\u5316 JSON**\uFF08\u5143\u7D20\u6E05\u5355 + \u539F\u56FE\u50CF\u7D20\u6846 + \u683C\u5B50\u53F7\uFF0C\u5E26\u5185\u5BB9\u5BFB\u5740\u7F13\u5B58\uFF09\uFF1B\u8981\u8001\u5F0F\u7EAF\u6587\u672C\u63CF\u8FF0\u5C31\u4F20 format:"text"\u3002\u7528\u4E8E\u770B\u622A\u56FE\u3001\u7167\u7247\u3001\u56FE\u8868\u3001UI\u3001\u62A5\u9519\u622A\u56FE\uFF1Btext \u6863\u542B\u9010\u5B57\u8F6C\u5F55\u3002\u4F20 image_path\uFF08\u7EDD\u5BF9\u8DEF\u5F84\uFF09\uFF1Bprompt \u53EF\u9009\uFF0C\u7528\u4E8E\u672C\u6B21\u4E34\u65F6\u6307\u4EE4\uFF08\u4F8B\u5982"\u53EA\u6284\u62A5\u9519\u90A3\u51E0\u884C"\uFF09\uFF0C\u4E0D\u4F20\u7528\u8BBE\u7F6E\u9875\u7684\u9ED8\u8BA4\u8BC6\u56FE\u63D0\u793A\u8BCD\u3002\u7F51\u9875\u7248\u90A3\u4E00\u8DEF\u5355\u6B21 10~25 \u79D2\uFF1B\u56FE\u7247\u4E0A\u9650 20MB\u3002\u4E0D\u8981\u7528\u5B83\u56DE\u7B54"\u7528\u6237\u5DF2\u7ECF\u8D34\u56FE\u7ED9\u4F60"\u7684\u573A\u666F\u2014\u2014\u90A3\u79CD\u60C5\u51B5\u4F60\u6536\u5230\u7684\u662F\u300C\u3010\u56FE\u7247\u8BC6\u522B\u3011\u300D\u5F00\u5934\u7684\u6587\u672C\uFF0C\u76F4\u63A5\u7528\u5373\u53EF\u3002',
      parameters: {
        type: "object",
        properties: {
          image_path: { type: "string", description: "\u56FE\u7247\u6587\u4EF6\u7684\u7EDD\u5BF9\u8DEF\u5F84\uFF08png/jpg/webp/gif/bmp\uFF09" },
          prompt: { type: "string", description: "\u53EF\u9009\uFF1A\u672C\u6B21\u8BC6\u56FE\u7684\u5177\u4F53\u6307\u4EE4\uFF0C\u8986\u76D6\u9ED8\u8BA4\u8BC6\u56FE\u63D0\u793A\u8BCD" },
          format: { type: "string", enum: ["text", "json"], description: "\u9ED8\u8BA4 json\uFF08\u7ED3\u6784\u5316\u5143\u7D20\u6E05\u5355\uFF09\uFF1Btext \u624D\u662F\u8001\u5F0F\u7EAF\u6587\u672C" },
          mode: { type: "string", enum: ["auto", "ui", "document", "grounding", "inventory"], description: "\u53EA\u770B json" },
          detail: { type: "string", enum: ["brief", "standard", "verbose"], description: "\u53EA\u770B json" },
          grid: { type: "object", properties: { rows: { type: "number" }, cols: { type: "number" } }, description: "\u53EA\u770B json" },
          zoom: { type: "object", properties: { cell: { type: "number" }, box: { type: "array", items: { type: "number" } }, scale: { type: "number" } }, description: "\u53EA\u770B json" },
          max_elements: { type: "number", description: "\u53EA\u770B json\uFF08\u9ED8\u8BA4 12\uFF0C\u4E0A\u9650 24\uFF09" },
          refresh: { type: "boolean", description: "\u53EA\u770B json\uFF1A\u8DF3\u8FC7\u7F13\u5B58" }
        },
        required: ["image_path"]
      },
      timeoutMs: 18e4,
      async execute(args) {
        const file = typeof args.image_path === "string" ? args.image_path : "";
        if (file === "") throw new Error("\u9700\u8981\u56FE\u7247\u7684\u7EDD\u5BF9\u8DEF\u5F84\uFF08image_path\uFF09");
        const data = await readFile(file).catch((error) => {
          throw new Error(`\u8BFB\u4E0D\u5230\u56FE\u7247\uFF1A${file}\uFF08${String(error?.message ?? error).slice(0, 120)}\uFF09`);
        });
        if (data.byteLength === 0) throw new Error(`\u56FE\u7247\u6587\u4EF6\u662F\u7A7A\u7684\uFF1A${file}`);
        if (data.byteLength > 20 * 1024 * 1024) throw new Error(`\u56FE\u7247\u592A\u5927\uFF08>20MB\uFF09\uFF1A${file}`);
        if (args.format === "text") {
          const ignored = ignoredKeys(args, ["image_path", "prompt", "format"]);
          const text = await service.recognize({
            base64: data.toString("base64"),
            mime: mimeOf(file),
            prompt: typeof args.prompt === "string" ? args.prompt : void 0
          });
          if (ignored.length === 0) return text;
          return `${text}

\uFF08\u5FFD\u7565\u672A\u77E5\u53C2\u6570\uFF1A${ignored.join(", ")}\uFF09`;
        }
        const known = ["image_path", "prompt", "format", "mode", "detail", "grid", "zoom", "max_elements", "refresh"];
        const stray = ignoredKeys(args, known);
        const mode = typeof args.mode === "string" && MODES.includes(args.mode) ? args.mode : "auto";
        const detail = typeof args.detail === "string" && DETAILS.includes(args.detail) ? args.detail : "standard";
        const gridRaw = args.grid !== null && typeof args.grid === "object" ? args.grid : {};
        const grid = {
          rows: typeof gridRaw.rows === "number" && Number.isFinite(gridRaw.rows) ? gridRaw.rows : 4,
          cols: typeof gridRaw.cols === "number" && Number.isFinite(gridRaw.cols) ? gridRaw.cols : 4
        };
        const zoomRaw = args.zoom !== null && typeof args.zoom === "object" ? args.zoom : void 0;
        const zoom = zoomRaw === void 0 ? void 0 : {
          ...typeof zoomRaw.cell === "number" ? { cell: Math.round(zoomRaw.cell) } : {},
          ...Array.isArray(zoomRaw.box) ? { box: zoomRaw.box.map((value) => Number(value)) } : {},
          ...typeof zoomRaw.scale === "number" && zoomRaw.scale > 0 ? { scale: zoomRaw.scale } : {}
        };
        const maxElements = typeof args.max_elements === "number" ? Math.min(24, Math.max(1, Math.round(args.max_elements))) : 12;
        const result = await runStructuredRecognition(
          { service, ...deps.cacheDir === void 0 ? {} : { cacheDir: deps.cacheDir }, ...deps.log === void 0 ? {} : { log: deps.log } },
          {
            file,
            bytes: Buffer.from(data),
            ...typeof args.prompt === "string" ? { prompt: args.prompt } : {},
            mode,
            detail,
            grid,
            ...zoom === void 0 ? {} : { zoom },
            maxElements,
            refresh: args.refresh === true
          }
        );
        if (stray.length > 0) {
          const warnings = Array.isArray(result.warnings) ? result.warnings : [];
          result.warnings = [...warnings, `\u5FFD\u7565\u672A\u77E5\u53C2\u6570\uFF1A${stray.join(", ")}`];
        }
        return JSON.stringify(result, null, 2);
      }
    }),
    stringTool({
      name: "web_image_gen",
      description: "\u7528**\u672C\u673A\u6D4F\u89C8\u5668\u91CC\u5DF2\u767B\u5F55\u7684\u7F51\u9875\u7248\u8C46\u5305**\u751F\u6210\u56FE\u7247\uFF08\u767D\u5AD6\uFF0C\u4E0D\u82B1 API key\uFF09\uFF1A\u5207\u5230\u300C\u56FE\u50CF\u751F\u6210\u300D\u2192 \u53D1\u63D0\u793A\u8BCD \u2192 \u628A\u51FA\u7684\u56FE\u4E0B\u8F7D\u5230\u672C\u5730\u3002prompt \u662F\u753B\u9762\u63CF\u8FF0\uFF08\u4E2D\u6587/\u82F1\u6587\u90FD\u884C\uFF0C\u8D8A\u5177\u4F53\u8D8A\u597D\uFF1A\u4E3B\u4F53\u3001\u98CE\u683C\u3001\u6784\u56FE\u3001\u80CC\u666F\u3001\u662F\u5426\u8981\u6587\u5B57\uFF09\uFF1Bcount \u60F3\u8981\u51E0\u5F20\uFF08\u9ED8\u8BA4 1\uFF0C\u4E0A\u9650 4\uFF09\uFF1B\u8FD4\u56DE\u672C\u5730\u6587\u4EF6\u7EDD\u5BF9\u8DEF\u5F84\uFF0C\u7528 ![\u63CF\u8FF0](\u8DEF\u5F84) \u6216 [\u63CF\u8FF0](\u8DEF\u5F84) \u5C55\u793A\u7ED9\u7528\u6237\u3002\u5355\u6B21 20~90 \u79D2\uFF1B\u6CA1\u767B\u5F55\u4F1A\u62A5\u300C\u6CA1\u6709\u767B\u5F55\u300D\uFF0C\u5148\u7528 vision_web_status / vision_web_login \u5904\u7406\u3002\u6CE8\u610F\uFF1A\u8FD9\u662F**\u751F\u56FE**\uFF0C\u4E0D\u662F\u8BC6\u56FE\uFF1B\u8981\u770B\u56FE\u8BF7\u7528 recognize_image\u3002",
      parameters: {
        type: "object",
        properties: {
          prompt: { type: "string", description: "\u753B\u9762\u63CF\u8FF0\uFF08\u4E3B\u4F53 + \u98CE\u683C + \u80CC\u666F\uFF0C\u8D8A\u5177\u4F53\u8D8A\u51C6\uFF09" },
          count: { type: "number", description: "\u60F3\u8981\u51E0\u5F20\uFF0C\u9ED8\u8BA4 1\uFF0C\u6700\u591A 4" }
        },
        required: ["prompt"]
      },
      timeoutMs: 24e4,
      async execute(args) {
        const prompt = typeof args.prompt === "string" ? args.prompt.trim() : "";
        if (prompt === "") throw new Error("\u751F\u56FE\u9700\u8981\u63D0\u793A\u8BCD\uFF08prompt\uFF09");
        const count = typeof args.count === "number" && Number.isFinite(args.count) ? Math.round(args.count) : 1;
        const result = await service.generateImage(prompt, count);
        const ignored = ignoredKeys(args, ["prompt", "count"]);
        const lines = result.files.map((file, index) => `${index + 1}. ${file}`);
        const body = [
          `\u5DF2\u751F\u6210 ${result.files.length} \u5F20\uFF08\u8017\u65F6 ${(result.elapsedMs / 1e3).toFixed(1)} \u79D2\uFF0C\u5165\u53E3\uFF1A${result.via}\uFF09\uFF1A`,
          ...lines
        ].join("\n");
        return ignored.length === 0 ? body : `${body}
\uFF08\u5FFD\u7565\u672A\u77E5\u53C2\u6570\uFF1A${ignored.join(", ")}\uFF09`;
      }
    }),
    stringTool({
      name: "vision_guide",
      description: "\u8FD4\u56DE\u300C\u5927\u80A5\u9C7C\u8BC6\u56FE\u300D\u7684\u5B8C\u6574\u4F7F\u7528\u6307\u5357\uFF08\u4E0E skill `dafeiyu-vision` \u540C\u4E00\u4EFD\u6B63\u6587\uFF09\uFF1A\u4EC0\u4E48\u65F6\u5019\u8BE5\u8C03 recognize_image\u3001\u5355\u4E00/\u590D\u5408\u6A21\u5F0F\u3001\u7F51\u9875\u7248\uFF08\u514D key\uFF09\u8981\u767B\u5F55\u3001\u62A5\u9519\u600E\u4E48\u8BFB\u3002\u4E0A\u4E0B\u6587\u91CC\u6CA1\u6709\u8BE5 skill \u65F6\u7528\u5B83\u515C\u5E95\u3002",
      parameters: { type: "object", properties: {} },
      timeoutMs: 15e3,
      async execute() {
        return deps.guideBody();
      }
    }),
    stringTool({
      name: "vision_web_status",
      description: '\u67E5\u300C\u7F51\u9875\u7248\u8BC6\u56FE\uFF08\u514D key\uFF09\u300D\u7684\u767B\u5F55\u6001\uFF1A\u8C46\u5305 / Gemini \u662F\u5426\u5DF2\u767B\u5F55\u3002\u8BC6\u56FE\u62A5"\u6CA1\u6709\u767B\u5F55"\u6216\u60F3\u786E\u8BA4\u5F00\u7BB1\u72B6\u6001\u65F6\u5148\u8C03\u5B83\u3002site \u4E0D\u7ED9\u9ED8\u8BA4\u67E5\u4E24\u4E2A\uFF1B\u4F1A\u8D77\u4E00\u6B21\u65E0\u5934\u6D4F\u89C8\u5668\uFF083~8 \u79D2\uFF09\u3002',
      parameters: {
        type: "object",
        properties: {
          site: { type: "string", enum: ["doubao", "gemini", "both"], description: "\u8981\u67E5\u54EA\u4E2A\u7AD9\u70B9\uFF0C\u9ED8\u8BA4 both" }
        }
      },
      timeoutMs: 9e4,
      async execute(args) {
        const raw = typeof args.site === "string" ? args.site : "both";
        const sites = raw === "both" ? ["doubao", "gemini"] : raw === "doubao" || raw === "gemini" ? [raw] : [];
        if (sites.length === 0) throw new Error("site \u53EA\u80FD\u662F doubao / gemini / both");
        const rows = [];
        for (const site of sites) {
          try {
            rows.push(await service.webStatus(site));
          } catch (error) {
            rows.push({ site, label: SITES[site].label, loggedIn: false, error: String(error?.message ?? error) });
          }
        }
        const ignored = ignoredKeys(args, ["site"]);
        const summary = rows.map((row) => `${row.label ?? row.site}\uFF1A${row.loggedIn === true ? "\u5DF2\u767B\u5F55" : `\u672A\u767B\u5F55${row.error ? `\uFF08${String(row.error)}\uFF09` : ""}`}`).join("\uFF1B");
        return ignored.length === 0 ? `${summary}
${JSON.stringify(rows)}` : `${summary}
${JSON.stringify(rows)}
\uFF08\u5FFD\u7565\u672A\u77E5\u53C2\u6570\uFF1A${ignored.join(", ")}\uFF09`;
      }
    }),
    stringTool({
      name: "vision_web_login",
      description: "\u5728\u7528\u6237\u673A\u5668\u4E0A**\u5F39\u51FA\u4E00\u4E2A\u6709\u5934\u6D4F\u89C8\u5668\u7A97\u53E3**\uFF0C\u8BA9\u7528\u6237\u767B\u5F55\u7F51\u9875\u7248\u8C46\u5305 / Gemini\u3002\u53EA\u5728\u786E\u8BA4\u672A\u767B\u5F55\u3001\u4E14\u7528\u6237\u4EBA\u5C31\u5728\u7535\u8111\u524D\u65F6\u8C03\u7528\uFF08\u7A97\u53E3\u4F1A\u62A2\u7126\u70B9\uFF09\uFF1B\u6700\u591A\u7B49 150 \u79D2\u3002\u767B\u5F55\u6001\u5B58\u5728\u672C\u673A profile \u91CC\uFF0C\u4E4B\u540E\u957F\u671F\u6709\u6548\u3002\u522B\u8FDE\u7740\u91CD\u8BD5\u2014\u2014\u7528\u6237\u6CA1\u767B\u5B8C\u91CD\u8BD5\u4E5F\u662F\u767D\u7B49\u3002",
      parameters: {
        type: "object",
        properties: {
          site: { type: "string", enum: ["doubao", "gemini"], description: "\u8981\u767B\u5F55\u54EA\u4E2A\u7AD9\u70B9" }
        },
        required: ["site"]
      },
      timeoutMs: 24e4,
      async execute(args) {
        const site = typeof args.site === "string" ? args.site : "";
        if (site !== "doubao" && site !== "gemini") throw new Error("site \u53EA\u80FD\u662F doubao / gemini");
        const result = await service.webLogin(site, 15e4);
        const label = SITES[site].label;
        const ignored = ignoredKeys(args, ["site"]);
        const tail = ignored.length === 0 ? "" : `
\uFF08\u5FFD\u7565\u672A\u77E5\u53C2\u6570\uFF1A${ignored.join(", ")}\uFF09`;
        return result.loggedIn ? `${label} \u5DF2\u767B\u5F55\uFF08\u767B\u5F55\u6001\u5B58\u5728\u672C\u673A profile\uFF0C\u4E4B\u540E\u4E0D\u7528\u518D\u767B\uFF09\u3002\u7B49\u4E86 ${Math.round(result.waitedMs / 1e3)} \u79D2\u3002${tail}` : `${label} \u8FD8\u6CA1\u767B\u4E0A\uFF1A\u7A97\u53E3\u91CC\u6CA1\u68C0\u51FA\u767B\u5F55\u6001\uFF08\u53EF\u80FD\u7528\u6237\u4E0D\u5728\u3001\u6216\u767B\u5230\u4E00\u534A\u5173\u4E86\u7A97\u53E3\uFF09\u3002\u7B49\u4E86 ${Math.round(result.waitedMs / 1e3)} \u79D2\uFF1B\u53EF\u4EE5\u518D\u8C03\u4E00\u6B21\uFF0C\u6216\u8BA9\u7528\u6237\u81EA\u5DF1\u5728\u8BBE\u7F6E\u9875\u70B9\u300C\u767B\u5F55 ${label}\u300D\u3002${tail}`;
      }
    })
  ];
}

// src/vision/skill.ts
import { cpSync, existsSync as existsSync2, mkdirSync as mkdirSync2, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path7 from "node:path";
var VISION_SKILL_NAME = "dafeiyu-vision";
var SKILL_VERSION_FILE = ".dafeiyu-skill-version";
var VISION_GUIDE_FALLBACK = [
  "# \u5927\u80A5\u9C7C\u8BC6\u56FE",
  "",
  "\u8C03 `recognize_image({ image_path, prompt? })` \u628A\u672C\u5730\u56FE\u7247\u4EA4\u7ED9\u5916\u6302\u89C6\u89C9\u6A21\u578B\uFF08\u6216\u672C\u673A\u5DF2\u767B\u5F55\u7684\u7F51\u9875\u7248\u8C46\u5305/Gemini\uFF09\uFF1A",
  '**\u9ED8\u8BA4\u8FD4\u56DE\u7ED3\u6784\u5316 JSON**\uFF08\u5143\u7D20\u6E05\u5355 + \u539F\u56FE\u50CF\u7D20\u6846 + \u683C\u5B50\u53F7\uFF0C\u5E26\u5185\u5BB9\u5BFB\u5740\u7F13\u5B58\uFF09\uFF1B\u8981\u8001\u5F0F\u7EAF\u6587\u672C\u63CF\u8FF0\u4F20 `format:"text"`\u3002',
  "\u62FF\u56DE\u7ED3\u679C\u540E\u57FA\u4E8E\u5B83\u56DE\u7B54\uFF1B\u4E0D\u8981\u58F0\u79F0\u81EA\u5DF1\u770B\u5230\u4E86\u539F\u56FE\u3002",
  "",
  "- `vision_web_status` \u67E5\u7F51\u9875\u7248\u767B\u5F55\u6001\uFF1B`vision_web_login` \u5F39\u7A97\u8BA9\u7528\u6237\u767B\u5F55\uFF08\u9700\u8981\u4EBA\u5728\u7535\u8111\u524D\uFF09\u3002",
  "- \u62A5\u9519\u539F\u6587\u7167\u8F6C\u7ED9\u7528\u6237\uFF0C\u522B\u81EA\u5DF1\u731C\u539F\u56E0\uFF1B\u5B8C\u6574\u6307\u5357\u89C1 skill `dafeiyu-vision`\u3002"
].join("\n");
function fingerprintDir(dir) {
  const walk = (rel) => {
    let entries;
    try {
      entries = readdirSync(path7.join(dir, rel), { withFileTypes: true });
    } catch {
      return [];
    }
    const out = [];
    for (const entry of [...entries].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
      const childRel = rel === "" ? entry.name : `${rel}/${entry.name}`;
      if (entry.isDirectory()) out.push(...walk(childRel));
      else {
        try {
          out.push(`${childRel}:${statSync(path7.join(dir, childRel)).size}`);
        } catch {
          out.push(`${childRel}:?`);
        }
      }
    }
    return out;
  };
  return walk("").filter((line) => !line.startsWith(SKILL_VERSION_FILE)).join("|");
}
function listSkillFiles(base, rel = "") {
  let entries;
  try {
    entries = readdirSync(path7.join(base, rel), { withFileTypes: true });
  } catch {
    return [];
  }
  const out = [];
  for (const entry of [...entries].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
    const childRel = rel === "" ? entry.name : `${rel}/${entry.name}`;
    if (entry.isDirectory()) out.push(...listSkillFiles(base, childRel));
    else out.push(childRel);
  }
  return out;
}
function verifySkillInstall(deps) {
  const problems = [];
  const files = listSkillFiles(deps.assetsRoot);
  if (!files.includes("SKILL.md")) problems.push("\u5305\u5185\u6CA1\u6709 SKILL.md");
  for (const rel of files) {
    const target = path7.join(deps.targetDir, rel);
    if (!existsSync2(target)) {
      problems.push(`\u6CA1\u94FA\u5230\uFF1A${rel}`);
      continue;
    }
    try {
      if (!readFileSync(path7.join(deps.assetsRoot, rel)).equals(readFileSync(target))) problems.push(`\u5185\u5BB9\u4E0D\u4E00\u81F4\uFF1A${rel}`);
    } catch (error) {
      problems.push(`\u8BFB\u4E0D\u51FA\u6765\uFF1A${rel}\uFF08${String(error?.message ?? error).slice(0, 60)}\uFF09`);
    }
  }
  return { ok: problems.length === 0, problems };
}
function installBundledSkills(deps) {
  let entries;
  try {
    entries = readdirSync(deps.assetsRoot, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => ({ name: entry.name, dir: path7.join(deps.assetsRoot, entry.name) })).filter((entry) => existsSync2(path7.join(entry.dir, "SKILL.md")));
  } catch (error) {
    return { ok: false, installed: [], reason: `missing-asset: ${String(error?.message ?? error).slice(0, 80)}` };
  }
  if (entries.length === 0) return { ok: false, installed: [], reason: `no-skill-under: ${deps.assetsRoot}` };
  const installed = [];
  for (const entry of entries) {
    const target = path7.join(deps.dshHome, "skills", entry.name);
    const stamp = path7.join(target, SKILL_VERSION_FILE);
    try {
      if (existsSync2(stamp) && fingerprintDir(entry.dir) === fingerprintDir(target)) continue;
      mkdirSync2(path7.dirname(target), { recursive: true });
      if (existsSync2(target)) rmSync(target, { recursive: true, force: true });
      cpSync(entry.dir, target, { recursive: true });
      writeFileSync(stamp, `${deps.version}
`, "utf8");
      installed.push(entry.name);
      const check = verifySkillInstall({ assetsRoot: entry.dir, targetDir: target });
      if (!check.ok) {
        deps.log(`\u5185\u7F6E skill\u300C${entry.name}\u300D\u94FA\u5B8C\u81EA\u68C0\u6CA1\u901A\u8FC7\uFF08\u5DE5\u5177\u672C\u8EAB\u7167\u5E38\u53EF\u7528\uFF0C\u6307\u5357\u53EF\u80FD\u662F\u6B8B\u7F3A\u7684\uFF09`, {
          problems: check.problems.slice(0, 5).join("\uFF1B")
        });
        return { ok: false, installed, reason: `verify-failed: ${entry.name}\uFF08${check.problems[0] ?? "\u672A\u77E5"}\uFF09` };
      }
    } catch (error) {
      deps.log("\u94FA skill \u5931\u8D25\uFF08\u4E0D\u5F71\u54CD\u5DE5\u5177\u672C\u8EAB\uFF09", {
        skill: entry.name,
        message: String(error?.message ?? error).slice(0, 120)
      });
      return { ok: installed.length > 0, installed, reason: `copy-failed: ${entry.name}` };
    }
  }
  if (installed.length > 0) deps.log("\u5185\u7F6E skill \u5DF2\u94FA\u5F00", { skills: installed.join(","), version: deps.version });
  return { ok: true, installed };
}
function stripFrontmatter(raw) {
  return raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim();
}
var cachedBody;
function readVisionSkillBody(assetsRoot) {
  if (cachedBody !== void 0) return cachedBody;
  try {
    cachedBody = stripFrontmatter(readFileSync(path7.join(assetsRoot, "SKILL.md"), "utf8"));
  } catch {
    cachedBody = VISION_GUIDE_FALLBACK;
  }
  return cachedBody;
}

// src/vision/start.ts
var VISION_SERVICE_NAME = "dafeiyuVision";
var GUIDANCE = [
  "## \u8BC6\u56FE\u80FD\u529B",
  '\u4F60\u53EF\u4EE5\u770B\u61C2\u56FE\uFF1A\u8C03 `recognize_image({ image_path })` \u628A\u672C\u5730\u56FE\u7247\u4EA4\u7ED9\u89C6\u89C9\u80FD\u529B\uFF0C**\u9ED8\u8BA4\u8FD4\u56DE\u7ED3\u6784\u5316 JSON**\uFF08\u5143\u7D20\u6E05\u5355 + \u539F\u56FE\u50CF\u7D20\u6846 + \u683C\u5B50\u53F7\uFF0C\u5E26\u7F13\u5B58\uFF09\uFF1B\u8981\u7EAF\u6587\u672C\u63CF\u8FF0\u5C31\u4F20 `format:"text"`\u3002',
  "\u7528\u6237\u8BF4\u300C\u770B\u770B\u8FD9\u5F20\u56FE / \u8FD9\u4E2A\u622A\u56FE / \u8FD9\u62A5\u9519\u4EC0\u4E48\u610F\u601D\u300D\u5E76\u7ED9\u51FA\u56FE\u7247\u8DEF\u5F84\u65F6\u7528\u5B83\uFF1B\u7528\u6237\u5DF2\u7ECF\u8D34\u56FE\u7684\u8BDD\u4F60\u6536\u5230\u7684\u662F\u300C\u3010\u56FE\u7247\u8BC6\u522B\u3011\u300D\u5F00\u5934\u7684\u6587\u672C\uFF0C\u76F4\u63A5\u7528\uFF0C\u4E0D\u8981\u58F0\u79F0\u4F60\u770B\u5230\u4E86\u539F\u56FE\u3002",
  "\u8BC6\u56FE\u8D70\u54EA\u4E00\u8DEF\uFF08API / \u7F51\u9875\u7248\u514D key / \u4E24\u8DEF\u5408\u5E76\uFF09\u7531\u8BBE\u7F6E\u9875\u51B3\u5B9A\uFF1B\u62A5\u9519\u5148\u770B\u539F\u6587\uFF0C\u5B8C\u6574\u6307\u5357\u89C1 skill `dafeiyu-vision`\uFF0C\u6216\u8C03 `vision_guide`\u3002",
  "\u6392\u969C\u4E24\u4EF6\u5957\uFF1A`vision_web_status` \u67E5\u7F51\u9875\u7248\u767B\u5F55\u6001\uFF0C`vision_web_login` \u5F39\u7A97\u8BA9\u7528\u6237\u767B\u5F55\uFF08\u9700\u8981\u4EBA\u5728\u7535\u8111\u524D\uFF09\u3002"
].join("\n");
function packageRoot() {
  try {
    return path8.resolve(path8.dirname(fileURLToPath(import.meta.url)), "..", "..");
  } catch {
    return process.cwd();
  }
}
function packageVersion() {
  try {
    const parsed = JSON.parse(readFileSync2(path8.join(packageRoot(), "package.json"), "utf8"));
    return typeof parsed.version === "string" ? parsed.version : "unknown";
  } catch {
    return "unknown";
  }
}
function startVision(ctx, deps) {
  const service = createVisionService(deps.dshHome, deps.log);
  const probe = {};
  const skillAssetsRoot = path8.join(packageRoot(), "assets", "skills", VISION_SKILL_NAME);
  let web;
  let unregister;
  let started = false;
  let stopped = false;
  let toolsRegistered = false;
  let toolPoll;
  try {
    const installed = installBundledSkills({
      dshHome: deps.dshHome,
      assetsRoot: path8.join(packageRoot(), "assets", "skills"),
      version: packageVersion(),
      log: deps.log
    });
    probe.skills = installed.ok ? `installed(${installed.installed.length})` : `skipped: ${installed.reason ?? "unknown"}`;
  } catch (error) {
    probe.skills = `threw: ${String(error?.message ?? error).slice(0, 80)}`;
  }
  const attachTools = (host) => {
    if (toolsRegistered || !host || typeof host.register !== "function") return false;
    try {
      const definitions = buildVisionTools(service, {
        guideBody: () => readVisionSkillBody(skillAssetsRoot),
        cacheDir: path8.join(deps.dshHome, "storages", "dsh-remote-dafeiyu", "vision-cache"),
        log: deps.log
      });
      for (const definition of definitions) host.register(definition);
      toolsRegistered = true;
      probe.tools = `registered(${definitions.length})`;
      return true;
    } catch (error) {
      probe.tools = `threw: ${String(error?.message ?? error).slice(0, 120)}`;
      return false;
    }
  };
  if (!attachTools(ctx.get?.("tools", true))) {
    probe.tools = probe.tools ?? "pending";
    let waited = 0;
    toolPoll = setInterval(() => {
      waited += 500;
      if (stopped || toolsRegistered) {
        if (toolPoll) clearInterval(toolPoll);
        toolPoll = void 0;
        return;
      }
      if (attachTools(ctx.get?.("tools", true))) {
        if (toolPoll) clearInterval(toolPoll);
        toolPoll = void 0;
        deps.log("\u8BC6\u56FE\u5DE5\u5177\u5DF2\u6CE8\u518C\uFF08tools \u670D\u52A1\u665A\u5230\uFF09", { waitedMs: waited });
        return;
      }
      if (waited >= 3e4) {
        if (toolPoll) clearInterval(toolPoll);
        toolPoll = void 0;
        probe.tools = "no-tools\uFF08\u7B49\u4E86 30 \u79D2\uFF09";
        deps.log("\u6CA1\u62FF\u5230 tools \u670D\u52A1\uFF0C\u8BC6\u56FE\u5DE5\u5177\u6CA1\u6CE8\u518C\uFF08\u8BC6\u56FE\u8DEF\u7531\u4E0E\u754C\u9762\u4E0D\u53D7\u5F71\u54CD\uFF09");
      }
    }, 500);
    toolPoll.unref?.();
  }
  try {
    const systemPrompt = ctx.get?.("systemPrompt", true);
    if (!service.enabled()) {
      probe.section = "disabled";
    } else if (systemPrompt && typeof systemPrompt.section === "function") {
      systemPrompt.section({ name: "dafeiyu:vision", order: 10100, text: GUIDANCE });
      probe.section = "registered";
    } else {
      probe.section = "no-systemPrompt";
    }
  } catch (error) {
    probe.section = `threw: ${String(error?.message ?? error).slice(0, 80)}`;
  }
  const tryStart = () => {
    if (started || stopped || !web) return;
    started = true;
    try {
      unregister = registerVisionRoutes(web, { service, log: deps.log });
      probe.routes = "registered";
    } catch (error) {
      probe.routes = `register threw: ${String(error?.message ?? error).slice(0, 80)}`;
      started = false;
      deps.log("\u8BC6\u56FE\u8DEF\u7531\u6CE8\u518C\u5931\u8D25\uFF08\u8FDC\u63A7/\u4EBA\u8BBE\u4E0D\u53D7\u5F71\u54CD\uFF09", { message: String(error?.message ?? error).slice(0, 200) });
      return;
    }
    deps.log("\u8BC6\u56FE\u8DEF\u7531\u5DF2\u6302\u4E0A");
  };
  const acceptWeb = (value, via) => {
    if (!value || typeof value !== "object") return false;
    if (typeof value.register !== "function") {
      probe.webServer = "object without register()";
      return false;
    }
    web = value;
    probe.webServer = via;
    tryStart();
    return true;
  };
  const pickFrom = (source) => {
    if (!source || typeof source !== "object") return void 0;
    const asContext = source;
    if (typeof asContext.get === "function") {
      try {
        const got = asContext.get("webServer", true);
        if (got) return got;
      } catch {
      }
    }
    try {
      return source["webServer"];
    } catch {
      return void 0;
    }
  };
  try {
    const found = ctx.get?.("webServer", true);
    if (found) acceptWeb(found, "via get");
    else probe.webServer = "none";
  } catch (error) {
    probe.webServer = `get threw: ${String(error?.message ?? error).slice(0, 80)}`;
  }
  try {
    ctx.inject?.(["webServer"], ((...args) => {
      try {
        for (const candidate of [args[0], ...args, ctx]) {
          if (acceptWeb(pickFrom(candidate), "via inject")) return;
        }
        probe.webServer = `${probe.webServer ?? "none"} (inject fired, empty)`;
      } catch (error) {
        probe["injectThrew:webServer"] = String(error?.message ?? error).slice(0, 160);
      }
    }));
  } catch (error) {
    probe["injectThrew:webServer"] = String(error?.message ?? error).slice(0, 160);
  }
  try {
    ctx.provide?.(VISION_SERVICE_NAME, {
      get enabled() {
        return service.enabled();
      },
      recognize: (image) => service.recognize(image),
      describe: () => service.describe()
    });
    probe.provide = "ok";
  } catch (error) {
    probe.provide = `threw: ${String(error?.message ?? error).slice(0, 80)}`;
  }
  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (toolPoll) {
      clearInterval(toolPoll);
      toolPoll = void 0;
    }
    const off = unregister;
    unregister = void 0;
    try {
      off?.();
    } catch {
    }
    if (started) deps.log("\u8BC6\u56FE\u8DEF\u7531\u5DF2\u505C");
    void service.dispose().catch(() => void 0);
  };
  return {
    stop,
    probe,
    service,
    __attachTools: attachTools,
    get available() {
      return !stopped && started && probe.routes === "registered";
    }
  };
}

// src/xyq/start.ts
import path22 from "node:path";

// src/xyq/service.ts
import fs10 from "node:fs";
import path14 from "node:path";

// src/xyq/cli.ts
import { spawn as spawn2 } from "node:child_process";
import fs6 from "node:fs";
import os2 from "node:os";
import path9 from "node:path";
function platformDir() {
  const arch = process.arch === "arm64" ? "arm64" : "x64";
  if (process.platform === "win32") return `win32-${arch}`;
  if (process.platform === "darwin") return `darwin-${arch}`;
  return `linux-${arch}`;
}
function binaryNameFor(platform) {
  return platform === "win32" ? "pippit-tool-cli.exe" : "pippit-tool-cli";
}
function binaryName() {
  return binaryNameFor(process.platform);
}
function locateXyqCli(options = {}) {
  const env = options.env ?? process.env;
  const home = options.home ?? os2.homedir();
  const platform = options.platform ?? process.platform;
  const exists = options.exists ?? ((file) => {
    try {
      return fs6.statSync(file).isFile();
    } catch {
      return false;
    }
  });
  const candidates = [env.XYQ_CLI_PATH, ...cachedCliCandidates(home)];
  const name = binaryNameFor(platform);
  for (const dir of (env.PATH ?? "").split(path9.delimiter)) {
    if (dir.trim() === "") continue;
    candidates.push(path9.join(dir, name));
  }
  for (const candidate of candidates) {
    if (candidate !== void 0 && candidate !== "" && exists(candidate)) return candidate;
  }
  return void 0;
}
function cachedCliCandidates(home = os2.homedir()) {
  const base = path9.join(home, ".cache", "pippit-tool-cli", "xyq-skill", platformDir(), "current");
  return [
    path9.join(base, "node_modules", "@pippit-dev", "cli", "bin", binaryName()),
    path9.join(base, "node_modules", ".bin", binaryName())
  ];
}
function ensureCliScript(home = os2.homedir()) {
  return path9.join(home, ".agents", "skills", "xyq-skill", "scripts", "ensure-cli.js");
}
var defaultCliRunner = (args, options) => new Promise((resolve) => {
  const target = cliPathForRun(args);
  const spawned = spawnArgsFor(target, args.slice(1));
  const child = spawn2(spawned.command, spawned.argv, {
    env: { ...process.env, ...options.env },
    windowsHide: true,
    // 同 sprite/browser.ts 的理由：**别继承宿主的工作目录**。
    // 子进程以某个目录为 cwd 时，Windows 不允许把那个目录改名；DSH 自更新恰恰要把
    // `D:\FeiYu` 改成 `D:\FeiYu.old-*`，一个还活着的子进程就能让安装器连试 10 次
    // `error 32` 后放弃（2026-11-12 现场就是这样）。CLI 跑完就退，但别赌它来得及。
    cwd: os2.tmpdir()
  });
  let stdout = "";
  let stderr = "";
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    try {
      child.kill();
    } catch {
    }
  }, options.timeoutMs);
  child.stdout?.on("data", (chunk) => {
    stdout += chunk.toString("utf8");
  });
  child.stderr?.on("data", (chunk) => {
    stderr += chunk.toString("utf8");
  });
  child.on("error", (error) => {
    clearTimeout(timer);
    resolve({ code: -1, stdout, stderr: `${stderr}${String(error?.message ?? error)}`, timedOut });
  });
  child.on("close", (code) => {
    clearTimeout(timer);
    resolve({ code: code ?? -1, stdout, stderr, timedOut });
  });
});
function cliPathForRun(args) {
  return args[0] ?? "";
}
function spawnArgsFor(target, argv, platform = process.platform) {
  if (platform !== "win32") return { command: target, argv };
  if (!/\.(cmd|bat)$/i.test(target)) return { command: target, argv };
  return { command: process.env.ComSpec || "cmd.exe", argv: ["/d", "/s", "/c", target, ...argv] };
}
var XYQ_INSTALL_TIMEOUT_MS = 18e4;
function truncateTail(text, limit = 64 * 1024) {
  return text.length <= limit ? text : text.slice(text.length - limit);
}
async function installCli(run, options = {}) {
  const home = options.home ?? os2.homedir();
  const script = ensureCliScript(home);
  if (!fs6.existsSync(script)) return void 0;
  const result = await run([process.execPath, script], { env: {}, timeoutMs: options.timeoutMs ?? XYQ_INSTALL_TIMEOUT_MS });
  if (result.timedOut) return void 0;
  const lines = truncateTail(result.stdout).split(/\r?\n/).filter((line) => line.trim() !== "");
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    try {
      const parsed = JSON.parse(lines[i]);
      if (typeof parsed.cli_path === "string" && parsed.cli_path !== "") return parsed.cli_path;
    } catch {
    }
  }
  return void 0;
}
async function resolveCliPath(run, options = {}) {
  const home = options.home ?? os2.homedir();
  for (const candidate of cachedCliCandidates(home)) {
    if (fs6.existsSync(candidate)) return candidate;
  }
  const installed = await installCli(run, { home });
  if (installed !== void 0 && fs6.existsSync(installed)) {
    options.log?.("\u5C0F\u4E91\u96C0 CLI \u5DF2\u5B89\u88C5", { path: path9.basename(installed) });
    return installed;
  }
  return void 0;
}

// src/xyq/selfheal.ts
import fs8 from "node:fs";
import os4 from "node:os";
import path11 from "node:path";

// src/xyq/jimeng/cli.ts
import fs7 from "node:fs";
import os3 from "node:os";
import path10 from "node:path";
function exeName(base, platform) {
  return platform === "win32" ? `${base}.exe` : base;
}
function releaseVersion(dirName) {
  const match = dirName.match(/jimeng-novel-(\d+\.\d+\.\d+)/);
  if (!match || match[1] === void 0) return [0, 0, 0];
  return match[1].split(".").map((part) => Number.parseInt(part, 10) || 0);
}
function compareVersion(a, b) {
  const left = releaseVersion(a);
  const right = releaseVersion(b);
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}
function fromPath(pathValue, fileName, platform, exists) {
  if (pathValue === void 0 || pathValue === "") return [];
  const found = [];
  for (const dir of pathValue.split(path10.delimiter)) {
    if (dir.trim() === "") continue;
    const candidate = path10.join(dir, fileName);
    if (exists(candidate)) found.push(candidate);
    if (platform === "win32" && !fileName.toLowerCase().endsWith(".exe") && exists(`${candidate}.exe`)) found.push(`${candidate}.exe`);
  }
  return found;
}
function firstExisting(candidates, exists) {
  for (const candidate of candidates) {
    if (candidate !== void 0 && candidate !== "" && exists(candidate)) return candidate;
  }
  return void 0;
}
function locateJimengCli(deps = {}) {
  const env = deps.env ?? process.env;
  const home = deps.home ?? os3.homedir();
  const platform = deps.platform ?? process.platform;
  const exists = deps.exists ?? ((file) => {
    try {
      return fs7.statSync(file).isFile();
    } catch {
      return false;
    }
  });
  const listDir = deps.listDir ?? ((dir) => {
    try {
      return fs7.readdirSync(dir);
    } catch {
      return [];
    }
  });
  const novelName = exeName("jimeng-novel", platform);
  const releasesRoot = path10.join(home, ".local", "share", "jimeng-novel", "releases");
  const releases = listDir(releasesRoot).filter((name) => name.startsWith("jimeng-novel-")).sort(compareVersion).reverse();
  const novelCandidates = [
    env.JIMENG_NOVEL_CLI,
    ...releases.map((name) => path10.join(releasesRoot, name, novelName)),
    path10.join(home, ".local", "bin", novelName),
    ...fromPath(env.PATH, novelName, platform, exists)
  ];
  const canvasName = exeName("dreamina-canvas", platform);
  const canvasCandidates = [
    env.DREAMINA_CANVAS_CLI,
    path10.join(home, "bin", canvasName),
    path10.join(home, ".local", "bin", canvasName),
    ...fromPath(env.PATH, canvasName, platform, exists)
  ];
  const novel = firstExisting(novelCandidates, exists);
  const canvas = firstExisting(canvasCandidates, exists);
  return {
    ...novel === void 0 ? {} : { novel },
    ...canvas === void 0 ? {} : { canvas }
  };
}
var JIMENG_INSTALL_HINT = "curl.exe -s https://jimeng.jianying.com/novel-cli | bash\uFF08Windows \u4E0A\u6CA1\u6709 bash\uFF1A\u5B98\u65B9\u811A\u672C\u5185\u5D4C\u4E86 PowerShell \u5B89\u88C5\u5668\uFF0C\u89C1 SKILL \u7684\u5B89\u88C5\u6BB5\uFF09";

// src/xyq/selfheal.ts
var CANVAS_INSTALL_URL = "https://jimeng.jianying.com/canvas-cli/install.ps1";
var NOVEL_CLI_URL = "https://jimeng.jianying.com/novel-cli";
var MANUAL_INSTALL_CANVAS = "\u5728 PowerShell \u91CC\u8DD1\uFF1Airm https://jimeng.jianying.com/canvas-cli/install.ps1 | iex";
var MANUAL_INSTALL_NOVEL = `\u77ED\u5267 CLI\uFF08Windows / PowerShell\uFF0C\u628A\u4E0B\u9762\u6574\u6BB5\u7C98\u8FDB PowerShell \u8DD1\uFF09\uFF1A$s=(irm 'https://jimeng.jianying.com/novel-cli'); $b=[regex]::Match($s,"DEFAULT_WINDOWS_INSTALLER_BASE64='([^']+)'").Groups[1].Value; $p=Join-Path $env:TEMP 'jimeng-novel-install.ps1'; [IO.File]::WriteAllText($p,[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b))); & $p`;
function truncate(text, limit = 400) {
  const trimmed = text.trim();
  return trimmed.length <= limit ? trimmed : `${trimmed.slice(0, limit)}\u2026`;
}
function defaultWriteTempScript(name, content) {
  const dir = fs8.mkdtempSync(path11.join(os4.tmpdir(), "jimeng-install-"));
  const file = path11.join(dir, name);
  fs8.writeFileSync(file, content, "utf8");
  return {
    file,
    cleanup: () => {
      try {
        fs8.rmSync(dir, { recursive: true, force: true });
      } catch {
      }
    }
  };
}
function extractWindowsInstaller(script) {
  const match = script.match(/DEFAULT_WINDOWS_INSTALLER_BASE64='([A-Za-z0-9+/=]+)'/);
  if (!match || match[1] === void 0) return void 0;
  try {
    return Buffer.from(match[1], "base64").toString("utf8");
  } catch {
    return void 0;
  }
}
function createJimengSelfHealer(deps) {
  const platform = deps.platform ?? process.platform;
  const now = deps.now ?? Date.now;
  const installTimeout = deps.installTimeoutMs ?? 12e4;
  const statusTimeout = deps.statusTimeoutMs ?? 2e4;
  const loginTimeout = deps.loginTimeoutMs ?? 6e4;
  const installBackoff = deps.installBackoffMs ?? 10 * 6e4;
  const loginBackoff = deps.loginBackoffMs ?? 5 * 6e4;
  const powershell = deps.powershell ?? deps.env?.JIMENG_POWERSHELL ?? (platform === "win32" ? "powershell.exe" : "powershell");
  const fetchText = deps.fetchText ?? (async (url) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`\u4E0B\u8F7D\u5931\u8D25 HTTP ${response.status}`);
    return await response.text();
  });
  const writeTemp = deps.writeTempScript ?? defaultWriteTempScript;
  const locate = () => (deps.locate ?? (() => locateJimengCli(deps.locateDeps)))();
  let installInFlight;
  let lastInstall;
  let loginInFlight;
  let lastLogin;
  async function runQuiet(args, timeoutMs) {
    const result = await deps.run(args, { env: {}, timeoutMs });
    const detail = truncate(`${result.stdout}
${result.stderr}`);
    if (result.timedOut) return { ok: false, detail: `\u8D85\u65F6\uFF08${Math.round(timeoutMs / 1e3)} \u79D2\uFF09${detail === "" ? "" : `\uFF1A${detail}`}` };
    if (result.code !== 0) return { ok: false, detail: detail === "" ? `\u9000\u51FA\u7801 ${result.code}` : detail };
    return { ok: true, detail };
  }
  async function installCanvas() {
    const command = `irm '${CANVAS_INSTALL_URL}' | iex`;
    return runQuiet([powershell, "-NoProfile", "-ExecutionPolicy", "Bypass", "-NonInteractive", "-Command", command], installTimeout);
  }
  async function installNovel() {
    let script;
    try {
      script = await fetchText(NOVEL_CLI_URL);
    } catch (error) {
      return { ok: false, detail: `\u4E0B\u8F7D ${NOVEL_CLI_URL} \u5931\u8D25\uFF1A${String(error?.message ?? error)}` };
    }
    const installer = extractWindowsInstaller(script);
    if (installer === void 0) return { ok: false, detail: "novel-cli \u811A\u672C\u91CC\u6CA1\u627E\u5230\u5185\u5D4C\u7684 Windows \u5B89\u88C5\u5668" };
    const temp = writeTemp("jimeng-novel-install.ps1", installer);
    try {
      return await runQuiet([powershell, "-NoProfile", "-ExecutionPolicy", "Bypass", "-NonInteractive", "-File", temp.file], installTimeout);
    } finally {
      temp.cleanup();
    }
  }
  async function doInstall() {
    const current = locate();
    if (current.novel !== void 0) return { ok: true, cliPath: current.novel };
    if (platform !== "win32") {
      const message2 = `\u8FD9\u53F0\u673A\u5668\u4E0D\u662F Windows\uFF0C\u63D2\u4EF6\u4E0D\u81EA\u52A8\u8DD1\u5B89\u88C5\u811A\u672C\u3002\u8BF7\u624B\u5DE5\u5B89\u88C5\u5373\u68A6 CLI \u540E\u91CD\u8BD5\u3002${MANUAL_INSTALL_NOVEL}`;
      lastInstall = { at: now(), ok: false, message: message2 };
      return { ok: false, message: message2 };
    }
    deps.log("\u5373\u68A6 CLI \u6CA1\u88C5\uFF0C\u5F00\u59CB\u81EA\u52A8\u5B89\u88C5\uFF08\u753B\u5E03 + \u77ED\u5267\uFF09", { platform });
    const canvas = await installCanvas();
    const novel = await installNovel();
    const after = locate();
    if (after.novel !== void 0) {
      deps.log("\u5373\u68A6 CLI \u81EA\u52A8\u5B89\u88C5\u5B8C\u6210", { path: path11.basename(after.novel) });
      lastInstall = { at: now(), ok: true, message: "" };
      return { ok: true, cliPath: after.novel };
    }
    const reasons = [];
    if (!canvas.ok) reasons.push(`\u753B\u5E03\uFF1A${canvas.detail}`);
    if (!novel.ok) reasons.push(`\u77ED\u5267\uFF1A${novel.detail}`);
    if (reasons.length === 0) {
      reasons.push("\u5B89\u88C5\u811A\u672C\u8DD1\u5B8C\u4E86\uFF0C\u4F46\u6CA1\u5728 ~/.local/share/jimeng-novel/releases \u4E0B\u627E\u5230 jimeng-novel.exe");
      reasons.push("\u82E5\u63D0\u793A\u6587\u4EF6\u88AB\u5360\u7528\uFF0C\u628A %USERPROFILE%\\bin\\.dreamina-canvas.install.* \u91CC\u7684 dreamina-canvas_windows_amd64.exe \u624B\u52A8\u6539\u540D\u4E3A dreamina-canvas.exe");
    }
    const message = `\u5373\u68A6 CLI \u81EA\u52A8\u5B89\u88C5\u5931\u8D25\uFF1A${reasons.join("\uFF1B")}\u3002${MANUAL_INSTALL_CANVAS}`;
    deps.log("\u5373\u68A6 CLI \u81EA\u52A8\u5B89\u88C5\u5931\u8D25\uFF08\u4E91\u96C0/\u5176\u5B83\u529F\u80FD\u4E0D\u53D7\u5F71\u54CD\uFF09", { reason: truncate(reasons.join("\uFF1B"), 200) });
    lastInstall = { at: now(), ok: false, message };
    return { ok: false, message };
  }
  async function ensureCli(autoInstall) {
    const current = locate();
    if (current.novel !== void 0) return { ok: true, cliPath: current.novel };
    if (!autoInstall) {
      return {
        ok: false,
        message: `\u6CA1\u627E\u5230\u5373\u68A6 CLI\uFF08jimeng-novel\uFF09\u3002\u672C\u6B21\u8C03\u7528\u6CA1\u5F00\u81EA\u52A8\u5B89\u88C5\uFF08autoInstall:false\uFF09\uFF1A\u9700\u8981\u81EA\u52A8\u88C5\u5C31\u518D\u8C03\u4E00\u6B21\u5E76\u4F20 autoInstall:true\uFF1B\u624B\u5DE5\u5B89\u88C5\uFF1A${MANUAL_INSTALL_CANVAS}\uFF1B${MANUAL_INSTALL_NOVEL}`
      };
    }
    if (lastInstall !== void 0 && !lastInstall.ok && now() - lastInstall.at < installBackoff) {
      return { ok: false, message: `${lastInstall.message}\uFF08${Math.ceil((installBackoff - (now() - lastInstall.at)) / 6e4)} \u5206\u949F\u5185\u4E0D\u518D\u91CD\u8BD5\uFF0C\u907F\u514D\u53CD\u590D\u4E0B\u8F7D\uFF09` };
    }
    if (installInFlight !== void 0) return installInFlight;
    installInFlight = doInstall().finally(() => {
      installInFlight = void 0;
    });
    return installInFlight;
  }
  async function readLogin(cliPath) {
    const result = await deps.run([cliPath, "credit", "get", "-j"], { env: {}, timeoutMs: statusTimeout });
    const raw = result.stdout.trim();
    if (raw === "") return void 0;
    try {
      const parsed = JSON.parse(raw);
      const error = parsed.error !== null && typeof parsed.error === "object" ? parsed.error : void 0;
      const details = error?.details !== null && typeof error?.details === "object" ? error.details : void 0;
      const auth = details?.auth !== null && typeof details?.auth === "object" ? details.auth : void 0;
      if (error?.code === "AUTH_FAILED" || auth?.nextAction === "login") return false;
      if (parsed.status === "ok" || parsed.status === "success") return true;
      if (error === void 0 && parsed.data !== void 0 && parsed.data !== null) return true;
      return void 0;
    } catch {
      return void 0;
    }
  }
  function isExpiredAuth(text) {
    const raw = text.trim();
    if (raw === "") return false;
    try {
      const parsed = JSON.parse(raw);
      const error = parsed.error !== null && typeof parsed.error === "object" ? parsed.error : void 0;
      const details = error?.details !== null && typeof error?.details === "object" ? error.details : void 0;
      const auth = details?.auth !== null && typeof details?.auth === "object" ? details.auth : void 0;
      if (auth?.nextAction === "restart") return true;
      if (auth?.reason === "authorization_expired") return true;
      if (auth?.code === 40014 || auth?.code === "40014") return true;
      if (error?.code === "AUTH_FAILED" && /过期|expired/i.test(String(error.message ?? ""))) return true;
      return false;
    } catch {
      return /authorization_expired|40014|nextAction\\?":\\?"restart/.test(raw);
    }
  }
  async function probePending(cliPath, deviceCode) {
    const result = await deps.run(
      [cliPath, "login", "--wait", "--device-code", deviceCode, "--timeout", "1s", "-j"],
      { env: {}, timeoutMs: 2e4 }
    );
    const raw = result.stdout.trim();
    if (raw === "") return "unknown";
    if (isExpiredAuth(raw)) return "expired";
    try {
      const parsed = JSON.parse(raw);
      const data = parsed.data !== null && typeof parsed.data === "object" ? parsed.data : void 0;
      if (data?.status === "logged_in" || parsed.status === "logged_in" || data?.loggedIn === true) return "logged_in";
      return "pending";
    } catch {
      return "unknown";
    }
  }
  async function startLogin(cliPath) {
    if (loginInFlight !== void 0) return loginInFlight;
    loginInFlight = runLogin(cliPath).finally(() => {
      loginInFlight = void 0;
    });
    return loginInFlight;
  }
  async function runLogin(cliPath) {
    if (lastLogin !== void 0 && now() - lastLogin.at < loginBackoff) {
      if (lastLogin.deviceCode !== void 0) {
        const state = await probePending(cliPath, lastLogin.deviceCode);
        if (state === "logged_in") return { ok: true };
        if (state === "expired") {
          deps.log("\u5373\u68A6\u6388\u6743\u5DF2\u8FC7\u671F\uFF0C\u6539\u7528 --restart \u91CD\u65B0\u53D1\u8D77\uFF08\u4E0D\u590D\u7528\u6B7B\u94FE\u63A5\uFF09", { reason: "authorization_expired" });
          lastLogin = void 0;
          return doLogin(cliPath, true);
        }
      }
      return { ok: false, message: lastLogin.message };
    }
    return doLogin(cliPath, false);
  }
  async function doLogin(cliPath, restart) {
    deps.log(
      restart ? "\u5373\u68A6\u6388\u6743\u8FC7\u671F\uFF0C\u91CD\u65B0\u53D1\u8D77\u6D4F\u89C8\u5668\u6388\u6743\uFF08--restart\uFF09" : "\u5373\u68A6\u6CA1\u767B\u5F55\uFF0C\u81EA\u52A8\u53D1\u8D77\u6D4F\u89C8\u5668\u6388\u6743\uFF08\u9700\u8981\u7528\u6237\u70B9\u94FE\u63A5\uFF09",
      { path: path11.basename(cliPath) }
    );
    const args = [cliPath, "login", "--non-interactive", ...restart ? ["--restart"] : [], "-j"];
    const result = await deps.run(args, { env: {}, timeoutMs: loginTimeout });
    if (!restart && isExpiredAuth(result.stdout)) {
      deps.log("\u5373\u68A6\u6388\u6743\u88AB\u5224\u8FC7\u671F\uFF0C\u81EA\u52A8\u6539\u7528 --restart \u91CD\u65B0\u53D1\u8D77", { reason: "authorization_expired" });
      return doLogin(cliPath, true);
    }
    if (result.timedOut) {
      const message2 = `\u5373\u68A6\u6388\u6743\u53D1\u8D77\u8D85\u65F6\uFF08${Math.round(loginTimeout / 1e3)} \u79D2\uFF09\u3002\u624B\u5DE5\uFF1A\u5728\u7EC8\u7AEF\u8DD1\u300C"${cliPath}" login --non-interactive\u300D`;
      lastLogin = { at: now(), message: message2 };
      return { ok: false, message: message2 };
    }
    let link = "";
    let nextCommand = "";
    let deviceCode = "";
    try {
      const parsed = JSON.parse(result.stdout.trim());
      const data = parsed.data !== null && typeof parsed.data === "object" ? parsed.data : void 0;
      const challenge = data?.challenge !== null && typeof data?.challenge === "object" ? data.challenge : void 0;
      if (typeof challenge?.verificationUriComplete === "string" && challenge.verificationUriComplete !== "") link = challenge.verificationUriComplete;
      else if (typeof challenge?.verificationUri === "string" && challenge.verificationUri !== "") link = challenge.verificationUri;
      if (typeof data?.nextCommand === "string" && data.nextCommand !== "") nextCommand = data.nextCommand;
      if (typeof challenge?.deviceCode === "string" && challenge.deviceCode !== "") deviceCode = challenge.deviceCode;
      if (link === "" && data?.status === "logged_in") return { ok: true };
    } catch {
    }
    if (link === "") {
      const detail = truncate(`${result.stdout}
${result.stderr}`);
      const message2 = `\u5373\u68A6\u6388\u6743\u6CA1\u62FF\u5230\u94FE\u63A5\uFF08${detail === "" ? "CLI \u6CA1\u6709\u8F93\u51FA" : detail}\uFF09\u3002\u624B\u5DE5\uFF1A\u5728\u7EC8\u7AEF\u8DD1\u300C"${cliPath}" login --non-interactive\u300D`;
      lastLogin = { at: now(), message: message2 };
      return { ok: false, message: message2 };
    }
    const lines = [`\u5373\u68A6\u8FD8\u6CA1\u767B\u5F55\u3002**\u70B9\u8FD9\u4E2A\u94FE\u63A5\u6388\u6743**\uFF1A${link}`, "\u6388\u6743\u5B8C\u544A\u8BC9\u6211\uFF0C\u6211\u63A5\u7740\u5F80\u4E0B\u8D70\uFF08\u4E0D\u7528\u518D\u95EE\u6211\u522B\u7684\uFF09\u3002"];
    if (nextCommand !== "") lines.push(`\u6388\u6743\u540E\u9700\u8981\u7EED\u7B49\u7684\u547D\u4EE4\uFF1A${nextCommand}`);
    const message = lines.join("\n");
    lastLogin = { at: now(), message, ...deviceCode === "" ? {} : { deviceCode } };
    return { ok: false, message };
  }
  return {
    ensureCli,
    readLogin,
    /** 第二步：授权在不在（只在确认「未登录」时发一次授权）。 */
    async ensureLogin(cliPath, autoLogin) {
      const loggedIn = await readLogin(cliPath);
      if (loggedIn === true) return { ok: true };
      if (loggedIn === void 0) return { ok: true };
      if (!autoLogin) {
        return {
          ok: false,
          message: `\u5373\u68A6\u8FD8\u6CA1\u767B\u5F55\uFF0C\u672C\u6B21\u8C03\u7528\u5173\u6389\u4E86\u81EA\u52A8\u6388\u6743\uFF08autoLogin:false\uFF09\u3002\u624B\u5DE5\uFF1A\u5728\u7EC8\u7AEF\u8DD1\u300C"${cliPath}" login --non-interactive\u300D\uFF0C\u518D\u628A\u8FD4\u56DE\u7684\u94FE\u63A5\u7ED9\u7528\u6237\u70B9\u3002`
        };
      }
      return startLogin(cliPath);
    },
    /** 测试/排障用：清掉进程内的退避与单飞状态。 */
    reset() {
      installInFlight = void 0;
      lastInstall = void 0;
      loginInFlight = void 0;
      lastLogin = void 0;
    }
  };
}
var XYQ_MANUAL_INSTALL = "\u5728\u7EC8\u7AEF\u8DD1\uFF1Anpx @pippit-dev/cli@latest install";
var XYQ_INSTALL_PACKAGE = "@pippit-dev/cli@latest";
var XYQ_INSTALL_SUBCOMMAND = "install";
function createXyqSelfHealer(deps) {
  const platform = deps.platform ?? process.platform;
  const now = deps.now ?? Date.now;
  const installTimeout = deps.installTimeoutMs ?? 18e4;
  const installBackoff = deps.installBackoffMs ?? 10 * 6e4;
  const locate = deps.locate ?? (() => locateXyqCli({ env: deps.env, platform }));
  const npxCommand = deps.env?.XYQ_NPX ?? (platform === "win32" ? "npx.cmd" : "npx");
  let inFlight;
  let lastInstall;
  async function doInstall() {
    const found = locate();
    if (found !== void 0) return { ok: true, cliPath: found };
    deps.log("\u5C0F\u4E91\u96C0 CLI \u6CA1\u88C5\uFF0C\u5F00\u59CB\u81EA\u52A8\u5B89\u88C5\uFF08npx @pippit-dev/cli@latest install\uFF09", { platform });
    const result = await deps.run([npxCommand, XYQ_INSTALL_PACKAGE, XYQ_INSTALL_SUBCOMMAND], {
      env: {},
      timeoutMs: installTimeout
    });
    const detail = truncate(`${result.stdout}
${result.stderr}`);
    if (result.timedOut) {
      const message2 = `\u5C0F\u4E91\u96C0 CLI \u81EA\u52A8\u5B89\u88C5\u8D85\u65F6\uFF08${Math.round(installTimeout / 1e3)} \u79D2\uFF09\u3002\u624B\u5DE5\u5B89\u88C5\uFF1A${XYQ_MANUAL_INSTALL}`;
      deps.log("\u5C0F\u4E91\u96C0 CLI \u81EA\u52A8\u5B89\u88C5\u5931\u8D25\uFF1A\u8D85\u65F6", { reason: "timeout" });
      lastInstall = { at: now(), ok: false, message: message2 };
      return { ok: false, message: message2 };
    }
    const after = locate();
    if (after !== void 0) {
      deps.log("\u5C0F\u4E91\u96C0 CLI \u81EA\u52A8\u5B89\u88C5\u5B8C\u6210", { path: path11.basename(after) });
      lastInstall = { at: now(), ok: true, message: "" };
      return { ok: true, cliPath: after };
    }
    const reason = result.code === 0 ? "\u5B89\u88C5\u547D\u4EE4\u8DD1\u5B8C\u4E86\uFF0C\u4F46\u6CA1\u627E\u5230 pippit-tool-cli\uFF08\u53EF\u80FD\u5728\u522B\u7684\u76EE\u5F55\uFF09" : detail === "" ? `\u9000\u51FA\u7801 ${result.code}` : detail;
    const message = `\u5C0F\u4E91\u96C0 CLI \u81EA\u52A8\u5B89\u88C5\u5931\u8D25\uFF1A${reason}\u3002\u624B\u5DE5\u5B89\u88C5\uFF1A${XYQ_MANUAL_INSTALL}`;
    deps.log("\u5C0F\u4E91\u96C0 CLI \u81EA\u52A8\u5B89\u88C5\u5931\u8D25\uFF08\u4E91\u96C0\u5DE5\u5177\u4ECD\u53EF\u7528\u4F46\u4F1A\u62A5\u9519\uFF09", { reason: truncate(reason, 200) });
    lastInstall = { at: now(), ok: false, message };
    return { ok: false, message };
  }
  return {
    /**
     * 第一步：CLI 在不在。**默认（autoInstall 不为 true）只报错**，不动手。
     * 失败退避 10 分钟，避免一次会话里反复跑 npx。
     */
    async ensureCli(autoInstall) {
      const found = locate();
      if (found !== void 0) return { ok: true, cliPath: found };
      if (autoInstall !== true) {
        return {
          ok: false,
          message: `\u6CA1\u627E\u5230 pippit-tool-cli\uFF08\u5C0F\u4E91\u96C0 CLI\uFF09\u3002\u9ED8\u8BA4\u4E0D\u4F1A\u81EA\u52A8\u5B89\u88C5\uFF1A\u672C\u6B21\u8C03\u7528\u6CA1\u6709\u4F20 autoInstall:true\u3002\u624B\u5DE5\u5B89\u88C5\uFF1A${XYQ_MANUAL_INSTALL}`
        };
      }
      if (lastInstall !== void 0 && !lastInstall.ok && now() - lastInstall.at < installBackoff) {
        return {
          ok: false,
          message: `${lastInstall.message}\uFF08${Math.ceil((installBackoff - (now() - lastInstall.at)) / 6e4)} \u5206\u949F\u5185\u4E0D\u518D\u91CD\u8BD5\uFF0C\u907F\u514D\u53CD\u590D\u4E0B\u8F7D\uFF09`
        };
      }
      if (inFlight !== void 0) return inFlight;
      inFlight = doInstall().finally(() => {
        inFlight = void 0;
      });
      return inFlight;
    },
    reset() {
      inFlight = void 0;
      lastInstall = void 0;
    }
  };
}

// src/xyq/config.ts
import fs9 from "node:fs";
import path13 from "node:path";

// src/paths.ts
import path12 from "node:path";
function resolveDshHome(env = process.env) {
  const explicit = (env.DSH_HOME ?? "").trim();
  if (explicit !== "") return explicit;
  const home = (env.USERPROFILE ?? env.HOME ?? "").trim();
  return home === "" ? "" : path12.join(home, ".dsh");
}

// src/xyq/config.ts
var DEFAULTS = {
  version: 1,
  enabled: true,
  accessKey: "",
  defaultVideoModel: "Seedance_2.0_mini_lite",
  defaultVideoDurationSec: 4,
  defaultImageModel: "",
  budget: { images: 10, videos: 2, maxVideoSeconds: 10 },
  freedom: "explicit",
  defaultChannel: "xyq",
  canvasMaxCredits: 50
};
function resolveXyqConfigFile(dshHome = resolveDshHome(process.env)) {
  return path13.join(dshHome, "storages", "dsh-remote-dafeiyu", "xyq.json");
}
function clampInt2(value, min, max, fallback) {
  const num2 = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.min(max, Math.max(min, num2));
}
function normalizeXyqConfig(raw) {
  const value = raw && typeof raw === "object" ? raw : {};
  const budget = value.budget && typeof value.budget === "object" ? value.budget : {};
  const freedom = value.freedom === "budgeted" || value.freedom === "open" ? value.freedom : "explicit";
  const duration = clampInt2(value.defaultVideoDurationSec, 4, 30, DEFAULTS.defaultVideoDurationSec);
  return {
    version: 1,
    enabled: typeof value.enabled === "boolean" ? value.enabled : DEFAULTS.enabled,
    accessKey: typeof value.accessKey === "string" ? value.accessKey.trim() : "",
    defaultVideoModel: typeof value.defaultVideoModel === "string" && value.defaultVideoModel.trim() !== "" ? value.defaultVideoModel.trim() : DEFAULTS.defaultVideoModel,
    defaultVideoDurationSec: duration,
    defaultImageModel: typeof value.defaultImageModel === "string" ? value.defaultImageModel.trim() : "",
    budget: {
      images: clampInt2(budget.images, 0, 200, DEFAULTS.budget.images),
      videos: clampInt2(budget.videos, 0, 50, DEFAULTS.budget.videos),
      maxVideoSeconds: clampInt2(budget.maxVideoSeconds, 4, 30, DEFAULTS.budget.maxVideoSeconds)
    },
    freedom,
    defaultChannel: value.defaultChannel === "jimeng" ? "jimeng" : "xyq",
    canvasMaxCredits: clampInt2(value.canvasMaxCredits, 0, 5e3, DEFAULTS.canvasMaxCredits)
  };
}
function readXyqConfig(file) {
  try {
    return normalizeXyqConfig(JSON.parse(fs9.readFileSync(file, "utf8")));
  } catch {
    return { ...DEFAULTS, budget: { ...DEFAULTS.budget } };
  }
}
function writeXyqConfig(file, patch) {
  const next = normalizeXyqConfig({ ...readXyqConfig(file), ...patch });
  try {
    fs9.mkdirSync(path13.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs9.writeFileSync(tmp, `${JSON.stringify(next, null, 2)}
`, "utf8");
    fs9.renameSync(tmp, file);
  } catch {
  }
  return next;
}
function viewXyqConfig(config) {
  const key = config.accessKey;
  return {
    enabled: config.enabled,
    accessKeySet: key !== "",
    accessKeyHint: key === "" ? "" : `\u2026${key.slice(-4)}`,
    defaultVideoModel: config.defaultVideoModel,
    defaultVideoDurationSec: config.defaultVideoDurationSec,
    defaultImageModel: config.defaultImageModel,
    budget: config.budget,
    freedom: config.freedom,
    defaultChannel: config.defaultChannel,
    canvasMaxCredits: config.canvasMaxCredits
  };
}

// src/xyq/channel.ts
var XYQ_CHANNEL_IDS = ["xyq", "jimeng"];
var XYQ_CHANNEL_LABELS = {
  xyq: "\u5C0F\u4E91\u96C0",
  jimeng: "\u5373\u68A6"
};
function isChannelId(value) {
  return typeof value === "string" && XYQ_CHANNEL_IDS.includes(value);
}
function normalizeChannelId(value) {
  if (value === void 0 || value === null) return "xyq";
  if (typeof value !== "string") return void 0;
  const trimmed = value.trim();
  if (trimmed === "") return "xyq";
  return isChannelId(trimmed) ? trimmed : void 0;
}
function channelParamError(value) {
  return `channel \u53EA\u80FD\u662F ${XYQ_CHANNEL_IDS.join(" / ")}\uFF08\u9ED8\u8BA4 xyq\uFF09\uFF0C\u6536\u5230\u7684\u662F\u300C${String(value)}\u300D`;
}
function unavailableMessage(probe) {
  if (probe.available) return "";
  const hint = probe.hint !== void 0 && probe.hint !== "" ? ` \u4E0B\u4E00\u6B65\uFF1A${probe.hint}` : "";
  return `${probe.label}\u901A\u9053\u4E0D\u53EF\u7528\uFF1A${probe.reason}${hint}`;
}

// src/xyq/service.ts
function absoluteDir(value) {
  const raw = value === void 0 || value.trim() === "" ? "xyq_output" : value;
  return path14.isAbsolute(raw) ? raw : path14.resolve(raw);
}
function absoluteArtifact(file, outDir) {
  if (path14.isAbsolute(file)) return file;
  const byOutDir = path14.resolve(outDir, file);
  if (fs10.existsSync(byOutDir)) return byOutDir;
  const byCwd = path14.resolve(file);
  if (fs10.existsSync(byCwd)) return byCwd;
  return byOutDir;
}
function parseJson(text) {
  const trimmed = text.trim();
  if (trimmed === "") return void 0;
  try {
    return JSON.parse(trimmed);
  } catch {
    const lines = trimmed.split(/\r?\n/).filter((line) => line.trim() !== "");
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      try {
        return JSON.parse(lines[i]);
      } catch {
      }
    }
    return void 0;
  }
}
function authMessage(text) {
  if (/登录凭证|XYQ_ACCESS_KEY|未授权|unauthorized|401|403/i.test(text)) {
    return "\u5C0F\u4E91\u96C0 Access Key \u5DF2\u8FC7\u671F\u6216\u65E0\u6548\u3002\u8BF7\u5230\u5C0F\u4E91\u96C0\u5B98\u7F51 \u2192 \u26A1CLI/API \u2192 API \u2192 \u7BA1\u7406 Access Key \u66F4\u65B0\u540E\uFF0C\u5728\u300C\u5927\u80A5\u9C7C \u2192 \u80A5\u9C7C\u505A\u68A6\u300D\u91CC\u91CD\u65B0\u586B\u5199\u3002";
  }
  return void 0;
}
function createXyqService(deps) {
  const sleep = deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const pollInterval = deps.pollIntervalMs ?? 5e3;
  const videoTimeout = deps.videoTimeoutMs ?? 15 * 6e4;
  const imageTimeout = deps.imageTimeoutMs ?? 6 * 6e4;
  const budgets = /* @__PURE__ */ new Map();
  const readConfig = () => readXyqConfig(deps.configFile);
  function budgetOf(sessionKey) {
    const current = budgets.get(sessionKey);
    if (current) return current;
    const fresh = { images: 0, videos: 0 };
    budgets.set(sessionKey, fresh);
    return fresh;
  }
  async function call(args, timeoutMs) {
    const config = readConfig();
    if (!config.enabled) return { result: { code: -1, stdout: "", stderr: "", timedOut: false }, message: "\u5C0F\u4E91\u96C0\u80FD\u529B\u5DF2\u5173\u95ED\uFF08\u8BBE\u7F6E\u9875 \u2192 \u5927\u80A5\u9C7C \u2192 \u80A5\u9C7C\u505A\u68A6\uFF09" };
    if (config.accessKey === "") {
      return {
        result: { code: -1, stdout: "", stderr: "", timedOut: false },
        message: "\u8FD8\u6CA1\u586B\u5C0F\u4E91\u96C0 Access Key\u3002\u8BF7\u5230\u5C0F\u4E91\u96C0\u5B98\u7F51 \u2192 \u26A1CLI/API \u2192 API \u2192 \u7BA1\u7406 Access Key \u65B0\u5EFA\uFF0C\u7136\u540E\u586B\u5230\u300C\u5927\u80A5\u9C7C \u2192 \u80A5\u9C7C\u505A\u68A6\u300D\u91CC\u3002"
      };
    }
    const cli = await deps.resolveCli();
    if (cli === void 0) {
      return {
        result: { code: -1, stdout: "", stderr: "", timedOut: false },
        message: "\u6CA1\u627E\u5230 pippit-tool-cli\uFF0C\u81EA\u52A8\u5B89\u88C5\u4E5F\u5931\u8D25\u4E86\u3002\u8BF7\u5148\u5728\u7EC8\u7AEF\u8FD0\u884C `npx @pippit-dev/cli@latest install`\uFF0C\u518D\u91CD\u8BD5\u3002"
      };
    }
    const result = await deps.run([cli, ...args], { env: { XYQ_ACCESS_KEY: config.accessKey }, timeoutMs });
    const combined = `${result.stdout}
${result.stderr}`;
    const auth = authMessage(combined);
    if (auth !== void 0) return { result, message: auth };
    const modelMissing = combined.match(/未找到可用模型[^\n]*/);
    if (modelMissing) return { result, message: modelMissing[0].trim() };
    const json3 = parseJson(result.stdout);
    if (result.timedOut) return { result, message: `\u5C0F\u4E91\u96C0\u547D\u4EE4\u8D85\u65F6\uFF08${Math.round(timeoutMs / 1e3)} \u79D2\uFF09` };
    if (json3 === void 0) {
      const reason = result.stderr.trim() !== "" ? result.stderr.trim() : result.stdout.trim();
      return { result, message: reason !== "" ? `\u5C0F\u4E91\u96C0\u8FD4\u56DE\u4E86\u65E0\u6CD5\u89E3\u6790\u7684\u5185\u5BB9\uFF1A${reason.slice(0, 200)}` : "\u5C0F\u4E91\u96C0\u6CA1\u6709\u8FD4\u56DE\u5185\u5BB9" };
    }
    return { result, json: json3 };
  }
  async function poll(threadId, runId, outDir, timeoutMs) {
    const started = (deps.now ?? Date.now)();
    for (; ; ) {
      const answered = await call(
        ["query-result", "--thread-id", threadId, "--run-id", runId, "--download-dir", outDir],
        Math.max(3e4, timeoutMs)
      );
      if (answered.message !== void 0) return { ok: false, files: [], message: answered.message };
      const json3 = answered.json ?? {};
      const status = typeof json3.status === "string" ? json3.status : "unknown";
      if (json3.error_message !== void 0 && String(json3.error_message).trim() !== "") {
        return { ok: false, files: [], status, message: `\u5C0F\u4E91\u96C0\u4EFB\u52A1\u5931\u8D25\uFF1A${String(json3.error_message).slice(0, 200)}` };
      }
      if (status === "succeeded") {
        const files = [];
        for (const key of ["videos", "images"]) {
          const list = Array.isArray(json3[key]) ? json3[key] : [];
          for (const item of list) {
            if (typeof item.output_path === "string" && item.output_path !== "") files.push(absoluteArtifact(item.output_path, outDir));
          }
        }
        return { ok: true, files, status };
      }
      if (status === "failed" || status === "canceled" || status === "interrupted") {
        return { ok: false, files: [], status, message: `\u5C0F\u4E91\u96C0\u4EFB\u52A1${status === "canceled" ? "\u88AB\u53D6\u6D88" : "\u5931\u8D25"}\u4E86` };
      }
      if ((deps.now ?? Date.now)() - started > timeoutMs) {
        return { ok: false, files: [], status, message: `\u7B49\u5C0F\u4E91\u96C0\u51FA\u7247\u8D85\u65F6\uFF08${Math.round(timeoutMs / 6e4)} \u5206\u949F\uFF09\uFF0C\u4EFB\u52A1\u8FD8\u5728\u8DD1\uFF1B\u7A0D\u540E\u53EF\u4EE5\u7528 thread_id/run_id \u7EE7\u7EED\u67E5\uFF1A${threadId} / ${runId}` };
      }
      await sleep(pollInterval);
    }
  }
  function fromChannel(result) {
    return {
      ok: result.ok,
      ...result.message === void 0 ? {} : { message: result.message },
      ...result.files === void 0 ? {} : { files: result.files },
      ...result.webLink === void 0 ? {} : { webLink: result.webLink }
    };
  }
  async function pickChannel(id) {
    if (id === "xyq") return {};
    const channel = deps.channels?.[id];
    if (channel === void 0) return { message: `\u6CA1\u6709\u63A5\u5165\u300C${XYQ_CHANNEL_LABELS[id] ?? id}\u300D\u901A\u9053\uFF08\u53EA\u6302\u4E86\u4E91\u96C0\uFF09` };
    const status = await channel.probe();
    if (!status.available) return { message: unavailableMessage(status) };
    return { channel };
  }
  const healer = deps.xyqHealer ?? createXyqSelfHealer({
    run: deps.run,
    log: deps.log,
    locate: deps.locateCli ?? (() => locateXyqCli())
  });
  async function preflightXyq(options) {
    const config = readConfig();
    if (!config.enabled) {
      return { ok: false, message: "\u5C0F\u4E91\u96C0\u80FD\u529B\u5DF2\u5173\u95ED\uFF08\u8BBE\u7F6E\u9875 \u2192 \u5927\u80A5\u9C7C \u2192 \u80A5\u9C7C\u505A\u68A6\uFF09\u3002\u8981\u7528\u5C31\u5148\u628A\u5F00\u5173\u6253\u5F00\u3002" };
    }
    const locateCli = deps.locateCli ?? (() => locateXyqCli());
    const present = deps.locateCli !== void 0 ? locateCli() : await deps.resolveCli();
    if (present === void 0) {
      const ensured = await healer.ensureCli(options.autoInstall === true);
      if (!ensured.ok) return { ok: false, message: ensured.message ?? "\u6CA1\u627E\u5230 pippit-tool-cli" };
    }
    if (config.accessKey === "") {
      return {
        ok: false,
        message: [
          "\u5C0F\u4E91\u96C0\u8FD8\u6CA1\u586B Access Key\u3002\u4EFB\u9009\u4E00\u5904\u586B\uFF08\u4E09\u5904\u7B49\u4EF7\uFF09\uFF1A",
          "\u2460 \u8BBE\u7F6E\u9875 \u2192\u300C\u5927\u80A5\u9C7C \u2192 \u80A5\u9C7C\u505A\u68A6\u300D\u2192 Access Key \u4E00\u680F\uFF1B",
          `\u2461 \u6216\u76F4\u63A5\u6539\u914D\u7F6E\u6587\u4EF6 ${deps.configFile} \u7684 accessKey \u5B57\u6BB5\uFF08\u6539\u5B8C\u91CD\u542F\u5BBF\u4E3B\uFF09\uFF1B`,
          "\u2462 \u6216\u8BBE\u73AF\u5883\u53D8\u91CF XYQ_ACCESS_KEY\uFF08\u63D2\u4EF6\u5C31\u662F\u628A\u5B83\u4F5C\u4E3A\u73AF\u5883\u53D8\u91CF\u4EA4\u7ED9 CLI \u7684\uFF09\u3002",
          "Key \u5728\u5C0F\u4E91\u96C0\u5B98\u7F51 \u2192 \u26A1CLI/API \u2192 API \u2192 \u7BA1\u7406 Access Key \u91CC\u5EFA\u3002"
        ].join("\n")
      };
    }
    const answered = await call(["status"], 2e4);
    if (answered.message !== void 0) return { ok: true };
    const json3 = answered.json ?? {};
    if (json3.logged_in === false) {
      return {
        ok: false,
        message: [
          "\u5C0F\u4E91\u96C0 Access Key \u6CA1\u751F\u6548\uFF08\u8FC7\u671F\u6216\u65E0\u6548\uFF09\u3002",
          "\u53BB\u5C0F\u4E91\u96C0\u5B98\u7F51 \u2192 \u26A1CLI/API \u2192 API \u2192 \u7BA1\u7406 Access Key \u66F4\u65B0\uFF0C\u7136\u540E\u586B\u5230\u8BBE\u7F6E\u9875\u300C\u5927\u80A5\u9C7C \u2192 \u80A5\u9C7C\u505A\u68A6\u300D\uFF0C",
          `\u6216\u6539\u914D\u7F6E\u6587\u4EF6 ${deps.configFile} \u7684 accessKey\uFF0C\u6216\u8BBE\u73AF\u5883\u53D8\u91CF XYQ_ACCESS_KEY\u3002`
        ].join(""),
        needsUser: true
      };
    }
    return { ok: true };
  }
  async function healChannel(channel, options) {
    if (typeof channel.preflight !== "function") return { ok: true };
    try {
      return await channel.preflight(options);
    } catch (error) {
      return { ok: false, message: `\u901A\u9053\u81EA\u6108\u65F6\u51FA\u9519\uFF1A${String(error?.message ?? error).slice(0, 200)}` };
    }
  }
  async function readyFor(id, options) {
    if (id === "xyq") return preflightXyq(options);
    const channel = deps.channels?.[id];
    if (channel === void 0) {
      return { ok: false, message: `\u6CA1\u6709\u63A5\u5165\u300C${XYQ_CHANNEL_LABELS[id] ?? id}\u300D\u901A\u9053\uFF08\u53EA\u6302\u4E86\u4E91\u96C0\uFF09` };
    }
    return healChannel(channel, options);
  }
  return {
    config: readConfig,
    view: () => viewXyqConfig(readConfig()),
    update: (patch) => viewXyqConfig(writeXyqConfig(deps.configFile, patch)),
    async status() {
      const answered = await call(["status"], 3e4);
      if (answered.message !== void 0) return { ok: false, message: answered.message };
      const json3 = answered.json ?? {};
      return {
        ok: true,
        loggedIn: json3.logged_in === true,
        source: typeof json3.source === "string" ? json3.source : "",
        ...json3.logged_in === true ? {} : { message: "Access Key \u672A\u751F\u6548\uFF0C\u8BF7\u68C0\u67E5\u662F\u5426\u8FC7\u671F" }
      };
    },
    /**
     * 事前报价（0.10.0）：只问价、不生成、不扣费。
     * 小云雀通道没有报价接口（如实说），即梦通道包 `credit estimate`。
     */
    async estimate(input) {
      if (input.channel === "xyq") {
        return { ok: false, message: '\u5C0F\u4E91\u96C0\u901A\u9053\u6CA1\u6709\u4E8B\u524D\u62A5\u4EF7\u63A5\u53E3\uFF08\u53EA\u56DE\u4F59\u989D\u4E0E\u9884\u7B97\u4E0A\u9650\uFF09\u3002\u8981\u4E8B\u524D\u62A5\u4EF7\u8BF7\u7528 channel="jimeng"\u3002' };
      }
      const channel = deps.channels?.[input.channel];
      if (channel === void 0) {
        return { ok: false, message: `\u6CA1\u6709\u63A5\u5165\u300C${XYQ_CHANNEL_LABELS[input.channel] ?? input.channel}\u300D\u901A\u9053` };
      }
      if (typeof channel.estimate !== "function") {
        return { ok: false, message: `\u300C${XYQ_CHANNEL_LABELS[input.channel] ?? input.channel}\u300D\u901A\u9053\u8FD9\u4E2A\u7248\u672C\u4E0D\u652F\u6301\u4E8B\u524D\u62A5\u4EF7` };
      }
      const result = await channel.estimate({
        type: input.type,
        model: input.model,
        ...input.duration === void 0 ? {} : { duration: input.duration }
      });
      return {
        ok: result.ok,
        ...result.credits === void 0 ? {} : { credits: result.credits },
        ...result.billedAmount === void 0 ? {} : { billedAmount: result.billedAmount },
        ...result.billedUnit === void 0 ? {} : { billedUnit: result.billedUnit },
        ...result.modelId === void 0 ? {} : { modelId: result.modelId },
        ...result.message === void 0 ? {} : { message: result.message }
      };
    },
    async balance(channel = "xyq", options = {}) {
      const healed = await readyFor(channel, options);
      if (!healed.ok) return { ok: false, message: healed.message };
      if (channel !== "xyq") {
        const picked = await pickChannel(channel);
        if (picked.channel === void 0) return { ok: false, message: picked.message ?? "\u901A\u9053\u4E0D\u53EF\u7528" };
        return picked.channel.balance();
      }
      const answered = await call(["get-credit-balance"], 3e4);
      if (answered.message !== void 0) return { ok: false, message: answered.message };
      const json3 = answered.json ?? {};
      return { ok: true, totalRemain: typeof json3.total_remain_amount === "string" ? json3.total_remain_amount : String(json3.total_remain_amount ?? "") };
    },
    async models(kind, channel = "xyq", options = {}) {
      const healed = await readyFor(channel, options);
      if (!healed.ok) return { ok: false, message: healed.message };
      if (channel !== "xyq") {
        const picked = await pickChannel(channel);
        if (picked.channel === void 0) return { ok: false, message: picked.message ?? "\u901A\u9053\u4E0D\u53EF\u7528" };
        return picked.channel.models(kind);
      }
      const answered = await call(["model", "list", "--type", kind], 6e4);
      if (answered.message !== void 0) return { ok: false, message: answered.message };
      const json3 = answered.json ?? {};
      const list = Array.isArray(json3.models) ? json3.models : [];
      return {
        ok: true,
        models: list.filter((row) => typeof row.name === "string" && String(row.name).trim() !== "").map((row) => ({
          // 生图模型只有 name（CLI 就用完整名称）；生视频模型有 key（提交要用 key）。
          key: typeof row.key === "string" && row.key !== "" ? String(row.key) : String(row.name),
          name: String(row.name)
        }))
      };
    },
    /** 通道探测：只看「装没装」（登录态在真正调用时才查，探测不许拖慢启动）。 */
    async channelProbes() {
      const rows = [];
      for (const id of ["xyq", "jimeng"]) {
        if (id === "xyq") {
          const cli = await deps.resolveCli();
          rows.push(
            cli === void 0 ? {
              id,
              label: XYQ_CHANNEL_LABELS[id],
              available: false,
              reason: "\u6CA1\u627E\u5230 pippit-tool-cli",
              hint: "\u5728\u7EC8\u7AEF\u8DD1\u300Cnpx @pippit-dev/cli@latest install\u300D"
            } : { id, label: XYQ_CHANNEL_LABELS[id], available: true, cliPath: cli }
          );
          continue;
        }
        const channel = deps.channels?.[id];
        if (channel === void 0) {
          rows.push({ id, label: XYQ_CHANNEL_LABELS[id], available: false, reason: "\u6CA1\u6709\u63A5\u5165\u8FD9\u6761\u901A\u9053" });
          continue;
        }
        rows.push(await channel.probe());
      }
      return rows;
    },
    /** 余额工具用：两条通道各报一段（一条不可用不影响另一条；同样先过自愈）。 */
    async balanceAll(options = {}) {
      const rows = [];
      const xyqReady = await readyFor("xyq", options);
      if (!xyqReady.ok) {
        rows.push({ id: "xyq", label: XYQ_CHANNEL_LABELS.xyq, ok: false, message: xyqReady.message });
      } else {
        const xyqAnswer = await call(["get-credit-balance"], 3e4);
        if (xyqAnswer.message !== void 0) {
          rows.push({ id: "xyq", label: XYQ_CHANNEL_LABELS.xyq, ok: false, message: xyqAnswer.message });
        } else {
          const json3 = xyqAnswer.json ?? {};
          rows.push({
            id: "xyq",
            label: XYQ_CHANNEL_LABELS.xyq,
            ok: true,
            totalRemain: typeof json3.total_remain_amount === "string" ? json3.total_remain_amount : String(json3.total_remain_amount ?? "")
          });
        }
      }
      const jimengReady = await readyFor("jimeng", options);
      if (!jimengReady.ok) {
        rows.push({ id: "jimeng", label: XYQ_CHANNEL_LABELS.jimeng, ok: false, message: jimengReady.message });
      } else {
        const picked = await pickChannel("jimeng");
        if (picked.channel === void 0) {
          rows.push({ id: "jimeng", label: XYQ_CHANNEL_LABELS.jimeng, ok: false, message: picked.message ?? "\u901A\u9053\u4E0D\u53EF\u7528" });
        } else {
          const result = await picked.channel.balance();
          rows.push({
            id: "jimeng",
            label: XYQ_CHANNEL_LABELS.jimeng,
            ok: result.ok,
            ...result.totalRemain === void 0 ? {} : { totalRemain: result.totalRemain },
            ...result.message === void 0 ? {} : { message: result.message }
          });
        }
      }
      return rows;
    },
    async generateImage(input) {
      const requested = input.channel ?? "xyq";
      const healed = await readyFor(requested, { autoInstall: input.autoInstall ?? false, autoLogin: input.autoLogin ?? true });
      if (!healed.ok) return { ok: false, message: healed.message };
      if (requested !== "xyq") {
        const picked = await pickChannel(requested);
        if (picked.channel === void 0) return { ok: false, message: picked.message ?? "\u901A\u9053\u4E0D\u53EF\u7528" };
        return fromChannel(
          await picked.channel.generateImage({
            prompt: input.prompt,
            ...input.model === void 0 ? {} : { model: input.model },
            ...input.images === void 0 ? {} : { images: input.images },
            ...input.ratio === void 0 ? {} : { ratio: input.ratio },
            ...input.count === void 0 ? {} : { count: input.count },
            ...input.outDir === void 0 ? {} : { outDir: input.outDir }
          })
        );
      }
      const config = readConfig();
      const sessionKey = input.sessionKey ?? "default";
      const budget = budgetOf(sessionKey);
      if (config.budget.images > 0 && budget.images >= config.budget.images) {
        return { ok: false, message: `\u672C\u4F1A\u8BDD\u7684\u751F\u56FE\u989D\u5EA6\u5DF2\u7528\u5B8C\uFF08\u4E0A\u9650 ${config.budget.images} \u5F20\uFF0C\u53EF\u5728\u300C\u5927\u80A5\u9C7C \u2192 \u80A5\u9C7C\u505A\u68A6\u300D\u91CC\u8C03\u6574\uFF09` };
      }
      const model = (input.model ?? config.defaultImageModel).trim();
      if (model === "") {
        return { ok: false, message: "\u6CA1\u6307\u5B9A\u56FE\u7247\u6A21\u578B\u3002\u5148\u7528 `model list --type image` \u67E5\u53EF\u7528\u6A21\u578B\uFF0C\u6216\u5728\u300C\u5927\u80A5\u9C7C \u2192 \u80A5\u9C7C\u505A\u68A6\u300D\u91CC\u8BBE\u9ED8\u8BA4\u56FE\u7247\u6A21\u578B\u3002" };
      }
      const args = ["generate-image", "--prompt", input.prompt, "--model", model];
      for (const image of input.images ?? []) {
        if (typeof image === "string" && image !== "") args.push("--image", image);
      }
      if (typeof input.ratio === "string" && input.ratio !== "") args.push("--ratio", input.ratio);
      if (typeof input.count === "number" && Number.isFinite(input.count) && input.count > 0) args.push("--generate-image-count", String(Math.round(input.count)));
      const submitted = await call(args, 12e4);
      if (submitted.message !== void 0) return { ok: false, message: submitted.message };
      const json3 = submitted.json ?? {};
      const threadId = typeof json3.thread_id === "string" ? json3.thread_id : "";
      const runId = typeof json3.run_id === "string" ? json3.run_id : "";
      if (threadId === "" || runId === "") return { ok: false, message: "\u5C0F\u4E91\u96C0\u6CA1\u6709\u8FD4\u56DE thread_id / run_id\uFF0C\u751F\u6210\u672A\u63D0\u4EA4\u6210\u529F" };
      budget.images += 1;
      const outDir = absoluteDir(input.outDir ?? deps.outDir);
      const polled = await poll(threadId, runId, outDir, imageTimeout);
      return {
        ok: polled.ok,
        ...polled.ok ? {} : { message: polled.message },
        threadId,
        runId,
        files: polled.files,
        ...typeof json3.web_thread_link === "string" ? { webLink: json3.web_thread_link } : {}
      };
    },
    /** UI 用：只提交生图任务，返回 thread/run（结果由 queryOnce 轮询）。 */
    async startImage(input) {
      const config = readConfig();
      const budget = budgetOf(input.sessionKey ?? "default");
      if (config.budget.images > 0 && budget.images >= config.budget.images) {
        return { ok: false, message: `\u672C\u4F1A\u8BDD\u7684\u751F\u56FE\u989D\u5EA6\u5DF2\u7528\u5B8C\uFF08\u4E0A\u9650 ${config.budget.images} \u5F20\uFF09` };
      }
      if (input.model.trim() === "") return { ok: false, message: "\u6CA1\u6307\u5B9A\u56FE\u7247\u6A21\u578B" };
      const args = ["generate-image", "--prompt", input.prompt, "--model", input.model];
      for (const image of input.images ?? []) if (image !== "") args.push("--image", image);
      if (typeof input.ratio === "string" && input.ratio !== "") args.push("--ratio", input.ratio);
      if (typeof input.resolution === "string" && input.resolution !== "") args.push("--resolution", input.resolution);
      if (typeof input.count === "number" && input.count > 0) args.push("--generate-image-count", String(Math.round(input.count)));
      const submitted = await call(args, 12e4);
      if (submitted.message !== void 0) return { ok: false, message: submitted.message };
      const json3 = submitted.json ?? {};
      const threadId = typeof json3.thread_id === "string" ? json3.thread_id : "";
      const runId = typeof json3.run_id === "string" ? json3.run_id : "";
      if (threadId === "" || runId === "") return { ok: false, message: "\u5C0F\u4E91\u96C0\u6CA1\u6709\u8FD4\u56DE thread_id / run_id" };
      budget.images += 1;
      return { ok: true, threadId, runId, ...typeof json3.web_thread_link === "string" ? { webLink: json3.web_thread_link } : {} };
    },
    /** UI 用：只提交生视频任务。 */
    async startVideo(input) {
      const config = readConfig();
      const budget = budgetOf(input.sessionKey ?? "default");
      if (config.budget.videos > 0 && budget.videos >= config.budget.videos) {
        return { ok: false, message: `\u672C\u4F1A\u8BDD\u7684\u89C6\u9891\u989D\u5EA6\u5DF2\u7528\u5B8C\uFF08\u4E0A\u9650 ${config.budget.videos} \u6761\uFF09` };
      }
      if (input.model.trim() === "") return { ok: false, message: "\u6CA1\u6307\u5B9A\u89C6\u9891\u6A21\u578B" };
      const duration = Math.min(config.budget.maxVideoSeconds, Math.max(4, Math.round(input.duration ?? config.defaultVideoDurationSec)));
      const args = ["generate-video", "--model", input.model, "--prompt", input.prompt, "--duration", String(duration)];
      for (const image of input.images ?? []) if (image !== "") args.push("--image", image);
      if (typeof input.ratio === "string" && input.ratio !== "" && input.ratio !== "adaptive") args.push("--ratio", input.ratio);
      if (typeof input.resolution === "string" && input.resolution !== "") args.push("--resolution", input.resolution);
      args.push("--task-type", "reference");
      const submitted = await call(args, 18e4);
      if (submitted.message !== void 0) return { ok: false, message: submitted.message };
      const json3 = submitted.json ?? {};
      const threadId = typeof json3.thread_id === "string" ? json3.thread_id : "";
      const runId = typeof json3.run_id === "string" ? json3.run_id : "";
      if (threadId === "" || runId === "") return { ok: false, message: "\u5C0F\u4E91\u96C0\u6CA1\u6709\u8FD4\u56DE thread_id / run_id" };
      budget.videos += 1;
      return { ok: true, threadId, runId, ...typeof json3.web_thread_link === "string" ? { webLink: json3.web_thread_link } : {} };
    },
    /** UI 用：查一次任务状态（不轮询、不阻塞）。 */
    async queryOnce(threadId, runId, outDir) {
      const answered = await call(
        ["query-result", "--thread-id", threadId, "--run-id", runId, "--download-dir", outDir],
        12e4
      );
      if (answered.message !== void 0) return { ok: false, message: answered.message };
      const json3 = answered.json ?? {};
      const status = typeof json3.status === "string" ? json3.status : "unknown";
      if (typeof json3.error_message === "string" && json3.error_message !== "") {
        return { ok: false, status, message: `\u5C0F\u4E91\u96C0\u4EFB\u52A1\u5931\u8D25\uFF1A${json3.error_message.slice(0, 200)}` };
      }
      if (status !== "succeeded") return { ok: true, status };
      const files = [];
      for (const key of ["videos", "images"]) {
        const list = Array.isArray(json3[key]) ? json3[key] : [];
        for (const item of list) {
          if (typeof item.output_path === "string" && item.output_path !== "") files.push(item.output_path);
        }
      }
      return { ok: true, status, files };
    },
    /** 模型详情（比例/分辨率/时长等），给设置面板的下拉框用。 */
    async describe(name, kind) {
      const answered = await call(["model", "describe", name, "--type", kind], 6e4);
      if (answered.message !== void 0) return { ok: false, message: answered.message };
      const json3 = answered.json ?? {};
      const model = json3.model && typeof json3.model === "object" ? json3.model : void 0;
      if (model === void 0) return { ok: false, message: "\u6CA1\u6709\u62FF\u5230\u6A21\u578B\u8BE6\u60C5" };
      return { ok: true, model };
    },
    async generateVideo(input) {
      const requested = input.channel ?? "xyq";
      const healed = await readyFor(requested, { autoInstall: input.autoInstall ?? false, autoLogin: input.autoLogin ?? true });
      if (!healed.ok) return { ok: false, message: healed.message };
      if (requested !== "xyq") {
        const picked = await pickChannel(requested);
        if (picked.channel === void 0) return { ok: false, message: picked.message ?? "\u901A\u9053\u4E0D\u53EF\u7528" };
        return fromChannel(
          await picked.channel.generateVideo({
            prompt: input.prompt,
            ...input.model === void 0 ? {} : { model: input.model },
            ...input.duration === void 0 ? {} : { duration: input.duration },
            ...input.ratio === void 0 ? {} : { ratio: input.ratio },
            ...input.images === void 0 ? {} : { images: input.images },
            ...input.outDir === void 0 ? {} : { outDir: input.outDir }
          })
        );
      }
      const config = readConfig();
      const sessionKey = input.sessionKey ?? "default";
      const budget = budgetOf(sessionKey);
      if (config.budget.videos > 0 && budget.videos >= config.budget.videos) {
        return { ok: false, message: `\u672C\u4F1A\u8BDD\u7684\u89C6\u9891\u989D\u5EA6\u5DF2\u7528\u5B8C\uFF08\u4E0A\u9650 ${config.budget.videos} \u6761\uFF0C\u53EF\u5728\u300C\u5927\u80A5\u9C7C \u2192 \u80A5\u9C7C\u505A\u68A6\u300D\u91CC\u8C03\u6574\uFF09` };
      }
      const model = (input.model ?? config.defaultVideoModel).trim();
      if (model === "") return { ok: false, message: "\u6CA1\u6307\u5B9A\u89C6\u9891\u6A21\u578B\uFF08\u9ED8\u8BA4 Seedance_2.0_mini_lite\uFF0C\u53EF\u5728\u8BBE\u7F6E\u91CC\u6539\uFF09" };
      const duration = Math.min(config.budget.maxVideoSeconds, Math.max(4, Math.round(input.duration ?? config.defaultVideoDurationSec)));
      const args = ["generate-video", "--model", model, "--prompt", input.prompt, "--duration", String(duration)];
      for (const image of input.images ?? []) {
        if (typeof image === "string" && image !== "") args.push("--image", image);
      }
      if (typeof input.ratio === "string" && input.ratio !== "") args.push("--ratio", input.ratio);
      args.push("--task-type", "reference");
      const submitted = await call(args, 18e4);
      if (submitted.message !== void 0) return { ok: false, message: submitted.message };
      const json3 = submitted.json ?? {};
      const threadId = typeof json3.thread_id === "string" ? json3.thread_id : "";
      const runId = typeof json3.run_id === "string" ? json3.run_id : "";
      if (threadId === "" || runId === "") return { ok: false, message: "\u5C0F\u4E91\u96C0\u6CA1\u6709\u8FD4\u56DE thread_id / run_id\uFF0C\u751F\u6210\u672A\u63D0\u4EA4\u6210\u529F" };
      budget.videos += 1;
      const outDir = absoluteDir(input.outDir ?? deps.outDir);
      const polled = await poll(threadId, runId, outDir, videoTimeout);
      return {
        ok: polled.ok,
        ...polled.ok ? {} : { message: polled.message },
        threadId,
        runId,
        files: polled.files,
        ...typeof json3.web_thread_link === "string" ? { webLink: json3.web_thread_link } : {}
      };
    }
  };
}

// src/xyq/routes.ts
function channelFrom(value, deps) {
  const fallback = deps.service.config().defaultChannel;
  if (value === null || value.trim() === "") return { channel: fallback };
  const id = normalizeChannelId(value);
  return id === void 0 ? { channel: fallback, error: channelParamError(value) } : { channel: id };
}
var XYQ_CONFIG_ROUTE = "/api/dsh-remote-dafeiyu/xyq/config";
var XYQ_STATUS_ROUTE = "/api/dsh-remote-dafeiyu/xyq/status";
var XYQ_BALANCE_ROUTE = "/api/dsh-remote-dafeiyu/xyq/balance";
var XYQ_MODELS_ROUTE = "/api/dsh-remote-dafeiyu/xyq/models";
var XYQ_DESCRIBE_ROUTE = "/api/dsh-remote-dafeiyu/xyq/describe";
var XYQ_GENERATE_ROUTE = "/api/dsh-remote-dafeiyu/xyq/generate";
var XYQ_RESULT_ROUTE = "/api/dsh-remote-dafeiyu/xyq/result";
var XYQ_FILE_ROUTE = "/api/dsh-remote-dafeiyu/xyq/file";
var XYQ_TRIPO_ROUTE = "/api/dsh-remote-dafeiyu/xyq/tripo";
var XYQ_TRIPO_GENERATE_ROUTE = "/api/dsh-remote-dafeiyu/xyq/tripo/generate";
var XYQ_OPENBONE_ROUTE = "/api/dsh-remote-dafeiyu/xyq/openbone";
function json2(response, status, body) {
  const payload = JSON.stringify(body);
  response.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) });
  response.end(payload);
}
function rejected2(request) {
  if (!hostIsLoopback(request.headers.host)) return "host-not-loopback";
  if (!originIsLoopbackOrAbsent(request.headers.origin)) return "origin-not-trusted";
  return void 0;
}
function readBody2(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on("data", (chunk) => {
      size += chunk.byteLength;
      if (size > 16 * 1024) {
        reject(new Error("\u8BF7\u6C42\u4F53\u592A\u5927"));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}
function xyqConfigHandler(deps) {
  return async (request, response) => {
    applyCors(request, response);
    if (preflight(request, response)) return;
    const denied = rejected2(request);
    if (denied) {
      json2(response, 403, { ok: false, error: denied });
      return;
    }
    if (request.method === "GET" || request.method === "HEAD") {
      json2(response, 200, { ok: true, config: deps.service.view() });
      return;
    }
    if (request.method !== "POST") {
      json2(response, 405, { ok: false, error: "\u53EA\u652F\u6301 GET / POST" });
      return;
    }
    if (String(request.headers["x-drc-pair"] ?? "") === "") {
      json2(response, 403, { ok: false, error: "missing x-drc-pair" });
      return;
    }
    try {
      const body = JSON.parse(await readBody2(request));
      json2(response, 200, { ok: true, config: deps.service.update(body) });
    } catch (error) {
      json2(response, 400, { ok: false, error: String(error?.message ?? error).slice(0, 200) });
    }
  };
}
function xyqQueryHandler(kind, deps) {
  return async (request, response) => {
    applyCors(request, response);
    if (preflight(request, response)) return;
    const denied = rejected2(request);
    if (denied) {
      json2(response, 403, { ok: false, error: denied });
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      json2(response, 405, { ok: false, error: "\u53EA\u652F\u6301 GET" });
      return;
    }
    try {
      if (kind === "status") {
        json2(response, 200, await deps.service.status());
        return;
      }
      if (kind === "balance") {
        const picked2 = channelFrom(new URL(request.url ?? "/", "http://localhost").searchParams.get("channel"), deps);
        if (picked2.error !== void 0) {
          json2(response, 400, { ok: false, error: picked2.error });
          return;
        }
        json2(response, 200, { ...await deps.service.balance(picked2.channel), channel: picked2.channel });
        return;
      }
      const url = new URL(request.url ?? "/", "http://localhost");
      const type = url.searchParams.get("type") === "image" ? "image" : "video";
      const picked = channelFrom(url.searchParams.get("channel"), deps);
      if (picked.error !== void 0) {
        json2(response, 400, { ok: false, error: picked.error });
        return;
      }
      const models = await deps.service.models(type, picked.channel, { autoInstall: url.searchParams.get("autoInstall") === "true" });
      json2(response, 200, { ...models, channel: picked.channel });
    } catch (error) {
      deps.log("\u5C0F\u4E91\u96C0\u67E5\u8BE2\u8DEF\u7531\u5931\u8D25", { kind, message: String(error?.message ?? error).slice(0, 160) });
      json2(response, 500, { ok: false, error: String(error?.message ?? error).slice(0, 200) });
    }
  };
}
function xyqDescribeHandler(deps) {
  return async (request, response) => {
    applyCors(request, response);
    if (preflight(request, response)) return;
    const denied = rejected2(request);
    if (denied) return json2(response, 403, { ok: false, error: denied });
    if (request.method !== "GET" && request.method !== "HEAD") return json2(response, 405, { ok: false, error: "\u53EA\u652F\u6301 GET" });
    const url = new URL(request.url ?? "/", "http://localhost");
    const name = (url.searchParams.get("name") ?? "").trim();
    const type = url.searchParams.get("type") === "video" ? "video" : "image";
    if (name === "") return json2(response, 400, { ok: false, error: "\u7F3A\u5C11 name" });
    try {
      json2(response, 200, await deps.service.describe(name, type));
    } catch (error) {
      json2(response, 500, { ok: false, error: String(error?.message ?? error).slice(0, 200) });
    }
  };
}
function xyqGenerateHandler(deps) {
  return async (request, response) => {
    applyCors(request, response);
    if (preflight(request, response)) return;
    const denied = rejected2(request);
    if (denied) return json2(response, 403, { ok: false, error: denied });
    if (request.method !== "POST") return json2(response, 405, { ok: false, error: "\u53EA\u652F\u6301 POST" });
    if (String(request.headers["x-drc-pair"] ?? "") === "") return json2(response, 403, { ok: false, error: "missing x-drc-pair" });
    try {
      const body = JSON.parse(await readBody2(request));
      const type = body.type === "video" ? "video" : "image";
      const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
      const model = typeof body.model === "string" ? body.model.trim() : "";
      if (prompt === "" || model === "") return json2(response, 400, { ok: false, error: "prompt \u4E0E model \u5FC5\u586B" });
      try {
        const { mkdirSync: mkdirSync3 } = await import("node:fs");
        mkdirSync3(deps.outDir, { recursive: true });
      } catch {
      }
      const sessionKey = typeof body.sessionKey === "string" && body.sessionKey !== "" ? body.sessionKey : "xyq-panel";
      const picked = channelFrom(typeof body.channel === "string" ? body.channel : null, deps);
      if (picked.error !== void 0) return json2(response, 400, { ok: false, error: picked.error });
      if (picked.channel !== "xyq") {
        const images = Array.isArray(body.images) ? body.images.filter((value) => typeof value === "string" && value !== "") : [];
        const result2 = type === "video" ? await deps.service.generateVideo({
          prompt,
          model,
          channel: picked.channel,
          images,
          outDir: deps.outDir,
          ...typeof body.duration === "number" ? { duration: body.duration } : {},
          ...typeof body.ratio === "string" ? { ratio: body.ratio } : {},
          autoInstall: body.autoInstall === true
        }) : await deps.service.generateImage({
          prompt,
          model,
          channel: picked.channel,
          images,
          outDir: deps.outDir,
          ...typeof body.ratio === "string" ? { ratio: body.ratio } : {},
          ...typeof body.count === "number" ? { count: body.count } : {},
          autoInstall: body.autoInstall === true
        });
        json2(response, result2.ok ? 200 : 502, { ...result2, channel: picked.channel, mode: "sync" });
        return;
      }
      const result = type === "video" ? await deps.service.startVideo({
        prompt,
        model,
        sessionKey,
        ...typeof body.duration === "number" ? { duration: body.duration } : {},
        ...typeof body.ratio === "string" ? { ratio: body.ratio } : {},
        ...typeof body.resolution === "string" ? { resolution: body.resolution } : {}
      }) : await deps.service.startImage({
        prompt,
        model,
        sessionKey,
        ...typeof body.ratio === "string" ? { ratio: body.ratio } : {},
        ...typeof body.resolution === "string" ? { resolution: body.resolution } : {},
        ...typeof body.count === "number" ? { count: body.count } : {}
      });
      json2(response, result.ok ? 200 : 502, result);
    } catch (error) {
      json2(response, 400, { ok: false, error: String(error?.message ?? error).slice(0, 200) });
    }
  };
}
function xyqResultHandler(deps) {
  return async (request, response) => {
    applyCors(request, response);
    if (preflight(request, response)) return;
    const denied = rejected2(request);
    if (denied) return json2(response, 403, { ok: false, error: denied });
    if (request.method !== "GET" && request.method !== "HEAD") return json2(response, 405, { ok: false, error: "\u53EA\u652F\u6301 GET" });
    const url = new URL(request.url ?? "/", "http://localhost");
    const threadId = (url.searchParams.get("threadId") ?? "").trim();
    const runId = (url.searchParams.get("runId") ?? "").trim();
    if (threadId === "" || runId === "") return json2(response, 400, { ok: false, error: "\u7F3A\u5C11 threadId / runId" });
    try {
      json2(response, 200, await deps.service.queryOnce(threadId, runId, deps.outDir));
    } catch (error) {
      json2(response, 500, { ok: false, error: String(error?.message ?? error).slice(0, 200) });
    }
  };
}
function xyqFileHandler(deps) {
  return async (request, response) => {
    applyCors(request, response);
    if (preflight(request, response)) return;
    const denied = rejected2(request);
    if (denied) return json2(response, 403, { ok: false, error: denied });
    if (request.method !== "GET" && request.method !== "HEAD") return json2(response, 405, { ok: false, error: "\u53EA\u652F\u6301 GET" });
    const url = new URL(request.url ?? "/", "http://localhost");
    const target = (url.searchParams.get("path") ?? "").trim();
    if (target === "") return json2(response, 400, { ok: false, error: "\u7F3A\u5C11 path" });
    const path23 = await import("node:path");
    const fs16 = await import("node:fs");
    const resolved = path23.resolve(target);
    const root = path23.resolve(deps.outDir);
    if (!resolved.startsWith(root + path23.sep)) return json2(response, 403, { ok: false, error: "path-escape" });
    try {
      const data = fs16.readFileSync(resolved);
      const ext = path23.extname(resolved).toLowerCase();
      const mime = ext === ".mp4" ? "video/mp4" : ext === ".png" ? "image/png" : ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : "application/octet-stream";
      response.writeHead(200, { "Content-Type": mime, "Content-Length": data.byteLength });
      if (request.method === "HEAD") response.end();
      else response.end(data);
    } catch {
      json2(response, 404, { ok: false, error: "\u6587\u4EF6\u4E0D\u5B58\u5728" });
    }
  };
}
function xyqTripoQueryHandler(deps) {
  return async (request, response) => {
    applyCors(request, response);
    if (preflight(request, response)) return;
    const denied = rejected2(request);
    if (denied) {
      json2(response, 403, { ok: false, error: denied });
      return;
    }
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const what = (url.searchParams.get("what") ?? "status").trim();
    const tripo = deps.tripo;
    if (tripo === void 0) {
      json2(response, 200, { ok: false, available: false, message: "Tripo 3D \u901A\u9053\u6CA1\u63A5\u4E0A\uFF08\u63D2\u4EF6\u542F\u52A8\u65F6\u6CA1\u6302\u5230 tripo \u670D\u52A1\uFF09" });
      return;
    }
    try {
      if (what === "balance") {
        const result = await tripo.balance();
        json2(response, 200, { ok: result.ok, totalRemain: result.totalRemain ?? null, message: result.message ?? "" });
        return;
      }
      if (what === "status") {
        const probe = await tripo.probe();
        const pre = tripo.preflight === void 0 ? void 0 : await tripo.preflight({ autoInstall: false, autoLogin: false });
        const loggedIn = pre === void 0 ? null : pre.ok === true;
        let remaining = null;
        if (loggedIn === true) {
          const bal = await tripo.balance().catch(() => ({ ok: false }));
          remaining = bal.ok === true ? bal.totalRemain ?? null : null;
        }
        json2(response, 200, {
          ok: true,
          available: probe.available === true,
          version: "",
          exe: probe.available === true ? String(probe.cliPath ?? "") : "",
          loggedIn,
          balance: remaining,
          message: probe.available === true ? pre !== void 0 && pre.ok !== true ? pre.message : "" : probe.reason
        });
        return;
      }
      json2(response, 400, { ok: false, error: `what \u53EA\u80FD\u662F status / balance\uFF0C\u6536\u5230\u7684\u662F\u300C${what}\u300D` });
    } catch (error) {
      deps.log("Tripo \u67E5\u8BE2\u8DEF\u7531\u5931\u8D25", { what, message: String(error?.message ?? error).slice(0, 160) });
      json2(response, 500, { ok: false, error: String(error?.message ?? error).slice(0, 200) });
    }
  };
}
function xyqTripoActionHandler(deps) {
  return async (request, response) => {
    applyCors(request, response);
    if (preflight(request, response)) return;
    const denied = rejected2(request);
    if (denied) {
      json2(response, 403, { ok: false, error: denied });
      return;
    }
    if ((request.headers["x-drc-pair"] ?? "") !== "1") {
      json2(response, 403, { ok: false, error: "\u5199\u64CD\u4F5C\u8981\u5E26 x-drc-pair: 1\uFF08\u672C\u673A\u56DE\u73AF\uFF09" });
      return;
    }
    try {
      const body = JSON.parse(await readBody2(request) || "{}");
      const action = String(body.action ?? "").trim();
      const run = deps.runCommand;
      if (run === void 0) {
        json2(response, 500, { ok: false, message: "\u547D\u4EE4\u6267\u884C\u5668\u6CA1\u63A5\u4E0A\uFF0C\u88C5/\u767B\u5F55\u90FD\u8DD1\u4E0D\u4E86" });
        return;
      }
      if (action === "install") {
        const result = await run(["npm", "i", "-g", "tripo-cli"], 3e5);
        json2(response, 200, {
          ok: result.code === 0,
          message: result.code === 0 ? "\u5DF2\u5B89\u88C5 tripo-cli" : `\u5B89\u88C5\u5931\u8D25\uFF08exit ${result.code}\uFF09\uFF1A${(result.stderr || "").slice(-300)}`
        });
        return;
      }
      if (action === "login") {
        const result = await run(["tripo", "login", "--region", "cn", "--no-wait"], 6e4);
        const text = `${result.stdout}
${result.stderr}`;
        const urlMatch = text.match(/https:\/\/\S+cli-auth\S*/);
        const codeMatch = text.match(/code[=:\s]+([A-Z0-9-]{6,12})/i) ?? text.match(/\b([A-Z0-9]{4}-[A-Z0-9]{4})\b/);
        json2(response, 200, {
          ok: result.code === 0,
          message: result.code === 0 ? "\u5DF2\u53D1\u8D77\u767B\u5F55\uFF1A\u6253\u5F00\u4E0B\u9762\u7684\u7F51\u5740\u3001\u586B\u5165\u9A8C\u8BC1\u7801\u5E76\u6388\u6743" : `\u53D1\u8D77\u767B\u5F55\u5931\u8D25\uFF08exit ${result.code}\uFF09\uFF1A${text.slice(-300)}`,
          url: urlMatch === null ? "" : urlMatch[0],
          code: codeMatch === null ? "" : codeMatch[1]
        });
        return;
      }
      json2(response, 400, { ok: false, error: `action \u53EA\u80FD\u662F install / login\uFF0C\u6536\u5230\u7684\u662F\u300C${action}\u300D` });
    } catch (error) {
      deps.log("Tripo \u52A8\u4F5C\u8DEF\u7531\u5931\u8D25", { message: String(error?.message ?? error).slice(0, 160) });
      json2(response, 500, { ok: false, error: String(error?.message ?? error).slice(0, 200) });
    }
  };
}
function xyqTripoGenerateHandler(deps) {
  return async (request, response) => {
    applyCors(request, response);
    if (preflight(request, response)) return;
    const denied = rejected2(request);
    if (denied) {
      json2(response, 403, { ok: false, error: denied });
      return;
    }
    if ((request.headers["x-drc-pair"] ?? "") !== "1") {
      json2(response, 403, { ok: false, error: "\u5199\u64CD\u4F5C\u8981\u5E26 x-drc-pair: 1\uFF08\u672C\u673A\u56DE\u73AF\uFF09" });
      return;
    }
    const tripo = deps.tripo;
    if (tripo === void 0) {
      json2(response, 200, { ok: false, message: "Tripo 3D \u901A\u9053\u6CA1\u63A5\u4E0A" });
      return;
    }
    try {
      const body = JSON.parse(await readBody2(request) || "{}");
      const prompt = String(body.prompt ?? "").trim();
      const images = (Array.isArray(body.images) ? body.images : []).map((one) => String(one).trim()).filter((one) => one !== "");
      if (prompt === "" && images.length === 0) {
        json2(response, 400, { ok: false, message: "\u8981\u4E48\u7ED9\u63D0\u793A\u8BCD\uFF08\u6587\u751F 3D\uFF09\uFF0C\u8981\u4E48\u7ED9\u81F3\u5C11\u4E00\u5F20\u53C2\u8003\u56FE\uFF08\u56FE\u751F 3D\uFF09" });
        return;
      }
      if (images.length > 4) {
        json2(response, 400, { ok: false, message: `\u591A\u89C6\u56FE\u6700\u591A 4 \u5F20\uFF08front/left/back/right\uFF09\uFF0C\u6536\u5230 ${images.length} \u5F20` });
        return;
      }
      const ready = await tripo.preflight?.({ autoInstall: false, autoLogin: false });
      if (ready !== void 0 && ready.ok !== true) {
        json2(response, 200, { ok: false, message: ready.message });
        return;
      }
      const format = String(body.format ?? "").trim();
      const then = String(body.then ?? "").trim();
      const result = await tripo.generateModel({
        prompt,
        ...images.length === 0 ? {} : { images },
        ...String(body.model ?? "").trim() === "" ? {} : { model: String(body.model).trim() },
        ...format === "" || format.toUpperCase() === "GLB" ? {} : { then: `convert:${format.toLowerCase()}` },
        ...then === "" ? {} : { then }
      });
      json2(response, 200, {
        ok: result.ok,
        message: result.message ?? "",
        files: result.files ?? [],
        taskId: result.taskId ?? ""
      });
    } catch (error) {
      deps.log("Tripo \u751F\u6210\u8DEF\u7531\u5931\u8D25", { message: String(error?.message ?? error).slice(0, 160) });
      json2(response, 500, { ok: false, message: String(error?.message ?? error).slice(0, 300) });
    }
  };
}
function xyqTripoRouter(deps, runCommand) {
  const query = xyqTripoQueryHandler(deps);
  const action = xyqTripoActionHandler({ ...deps, runCommand });
  return async (request, response) => {
    if (request.method === "POST") return action(request, response);
    return query(request, response);
  };
}
function xyqOpenBoneRouter(deps) {
  return async (request, response) => {
    applyCors(request, response);
    if (preflight(request, response)) return;
    const denied = rejected2(request);
    if (denied) {
      json2(response, 403, { ok: false, error: denied });
      return;
    }
    const openbone = deps.openbone;
    if (openbone === void 0) {
      json2(response, 200, { ok: false, available: false, message: "OpenBone \u901A\u9053\u6CA1\u63A5\u4E0A\uFF08\u63D2\u4EF6\u542F\u52A8\u65F6\u6CA1\u6302\u5230 openbone \u670D\u52A1\uFF09" });
      return;
    }
    try {
      if (request.method !== "POST") {
        const probe = await openbone.probe();
        json2(response, 200, {
          ok: true,
          available: probe.available,
          exe: probe.cliPath ?? "",
          message: probe.available ? "" : `${probe.reason ?? "\u4E0D\u53EF\u7528"}\uFF1B\u5B89\u88C5\uFF1A${probe.hint ?? "npm i -g @openbone/cli"}`
        });
        return;
      }
      if ((request.headers["x-drc-pair"] ?? "") !== "1") {
        json2(response, 403, { ok: false, error: "\u5199\u64CD\u4F5C\u8981\u5E26 x-drc-pair: 1\uFF08\u672C\u673A\u56DE\u73AF\uFF09" });
        return;
      }
      const body = JSON.parse(await readBody2(request) || "{}");
      const action = String(body.action ?? "").trim();
      const input = String(body.input ?? "").trim();
      if (input === "") {
        json2(response, 400, { ok: false, message: "input \u4E0D\u80FD\u4E3A\u7A7A\uFF08.obone \u6587\u4EF6\u8DEF\u5F84\uFF09" });
        return;
      }
      if (action === "summary") {
        const out = await openbone.summary(input);
        json2(response, 200, { ok: out.ok, message: out.message ?? "", text: out.text ?? "" });
        return;
      }
      if (action === "render") {
        const out = await openbone.render({
          input,
          ...typeof body.animation === "string" && body.animation !== "" ? { animation: body.animation } : {},
          ...typeof body.time === "number" ? { time: body.time } : {},
          ...body.bones === true ? { bones: true } : {}
        });
        json2(response, 200, { ok: out.ok, message: out.message ?? "", files: out.files ?? [] });
        return;
      }
      if (action === "export") {
        const format = String(body.format ?? "").trim();
        if (format === "") {
          json2(response, 400, { ok: false, message: "export \u8981\u7ED9 format\uFF08spritesheet / json / web / gif / mp4 \u2026\uFF09" });
          return;
        }
        const out = await openbone.export({
          input,
          format,
          ...typeof body.animation === "string" && body.animation !== "" ? { animation: body.animation } : {},
          ...typeof body.animations === "string" && body.animations !== "" ? { animations: body.animations } : {},
          ...typeof body.engine === "string" && body.engine !== "" ? { engine: body.engine } : {},
          ...typeof body.scale === "number" ? { scale: body.scale } : {},
          ...typeof body.fps === "number" ? { fps: body.fps } : {},
          ...typeof body.outName === "string" && body.outName !== "" ? { outName: body.outName } : {},
          ...body.transparent === true ? { transparent: true } : {}
        });
        json2(response, 200, { ok: out.ok, message: out.message ?? "", files: out.files ?? [] });
        return;
      }
      json2(response, 400, { ok: false, error: `action \u53EA\u80FD\u662F export / render / summary\uFF0C\u6536\u5230\u7684\u662F\u300C${action}\u300D` });
    } catch (error) {
      deps.log("OpenBone \u8DEF\u7531\u5931\u8D25", { message: String(error?.message ?? error).slice(0, 160) });
      json2(response, 500, { ok: false, message: String(error?.message ?? error).slice(0, 300) });
    }
  };
}

// src/xyq/skill.ts
import { readFileSync as readFileSync3 } from "node:fs";
import path15 from "node:path";
var XYQ_SKILL_NAME = "dafeiyu-xyq";
var XYQ_GUIDE_FALLBACK = [
  "# \u751F\u6210\u901A\u9053\uFF1A\u5C0F\u4E91\u96C0 vs \u5373\u68A6",
  "",
  "`generate_image` / `generate_video` / `xyq_models` \u90FD\u6709 `channel` \u53C2\u6570\uFF1A",
  "- `channel=xyq`\uFF08\u9ED8\u8BA4\uFF09\uFF1A\u5C0F\u4E91\u96C0\uFF0C\u8981 Access Key\uFF0C\u8425\u9500\u6210\u7247/\u77ED\u5267\u5168\u6D41\u7A0B\uFF1B",
  "- `channel=jimeng`\uFF1A\u5373\u68A6\uFF0C\u6D4F\u89C8\u5668 OAuth \u767B\u5F55\uFF08\u4E0D\u7528 Key\uFF09\uFF0C\u753B\u5E03/\u5206\u955C/\u5373\u68A6\u77ED\u5267\u3002",
  "\u4E0D\u4F20\u5C31\u662F xyq\uFF1B\u7528\u6237\u6CA1\u70B9\u540D\u522B\u81EA\u4F5C\u4E3B\u5F20\u5207\u901A\u9053\u3002\u6A21\u578B\u540D\u4E24\u6761\u901A\u9053\u4E0D\u901A\u7528\uFF0C\u5148 `xyq_models` \u518D\u751F\u6210\u3002",
  "\u5373\u68A6\u6CA1\u88C5/\u6CA1\u767B\u5F55\u65F6\u5DE5\u5177\u4F1A\u8FD4\u56DE\u4E2D\u6587\u539F\u56E0 + \u4E0B\u4E00\u6B65\u547D\u4EE4\uFF08\u542B\u7EDD\u5BF9\u8DEF\u5F84\uFF09\uFF0C\u7167\u6284\u7ED9\u7528\u6237\u3002"
].join("\n");
function stripFrontmatter2(raw) {
  return raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim();
}
var cachedBody2;
function readXyqSkillBody(assetsRoot) {
  if (cachedBody2 !== void 0) return cachedBody2;
  try {
    cachedBody2 = stripFrontmatter2(readFileSync3(path15.join(assetsRoot, "SKILL.md"), "utf8"));
  } catch {
    cachedBody2 = XYQ_GUIDE_FALLBACK;
  }
  return cachedBody2;
}

// src/xyq/tools.ts
var CHANNEL_ENUM = [...XYQ_CHANNEL_IDS];
function ignoredKeys2(args, known) {
  return Object.keys(args ?? {}).filter((key) => !known.includes(key));
}
function withIgnored(text, ignored) {
  return ignored.length === 0 ? text : `${text}
\uFF08\u5FFD\u7565\u672A\u77E5\u53C2\u6570\uFF1A${ignored.join(", ")}\uFF09`;
}
function channelOf(args, fallback = "xyq") {
  const raw = args.channel;
  if (raw === void 0 || raw === null || typeof raw === "string" && raw.trim() === "") return fallback;
  const channel = normalizeChannelId(raw);
  if (channel === void 0) throw new Error(channelParamError(raw));
  return channel;
}
function selfHealOf(args) {
  const off = (value) => value === false || value === "false";
  const on = (value) => value === true || value === "true";
  return { autoInstall: on(args.autoInstall), autoLogin: !off(args.autoLogin) };
}
var SELF_HEAL_PARAMS = {
  autoInstall: { type: "boolean", description: "\u7F3A CLI \u65F6\u81EA\u52A8\u5B89\u88C5\uFF08\u9ED8\u8BA4 false\uFF09" },
  autoLogin: { type: "boolean", description: "\u672A\u767B\u5F55\u65F6\u81EA\u52A8\u53D1\u8D77\u6388\u6743\uFF08\u9ED8\u8BA4 true\uFF09" }
};
function sessionKeyOf(exec) {
  const record = exec && typeof exec === "object" ? exec : void 0;
  const agent = record?.agent && typeof record.agent === "object" ? record.agent : void 0;
  const session = agent?.session && typeof agent.session === "object" ? agent.session : void 0;
  const id = session?.id ?? record?.sessionId ?? record?.session;
  return typeof id === "string" && id !== "" ? id : "default";
}
function resultText(result) {
  if (!result.ok) return `\u751F\u6210\u5931\u8D25\uFF1A${result.message ?? "\u672A\u77E5\u539F\u56E0"}`;
  const files = result.files ?? [];
  const lines = [`\u751F\u6210\u5B8C\u6210\uFF0C${files.length} \u4E2A\u6587\u4EF6\uFF1A`, ...files.map((file) => `- ${file}`)];
  if (result.webLink !== void 0) lines.push(`\u5728\u7EBF\u67E5\u770B\uFF1A${result.webLink}`);
  if (result.threadId !== void 0 && result.threadId !== "") {
    const runPart = result.runId !== void 0 && result.runId !== "" ? ` / runId=${result.runId}` : "";
    lines.push(`\u4EFB\u52A1\uFF1AthreadId=${result.threadId}${runPart}\uFF08\u53EF\u5582 /xyq/result?threadId=&runId= \u67E5\u72B6\u6001\u4E0E\u5BF9\u8D26\uFF09`);
  }
  return lines.join("\n");
}
function xyqTools(service, deps = {}) {
  return [
    {
      name: "generate_image",
      description: "\u751F\u6210/\u7F16\u8F91\u56FE\u7247\uFF08\u6309\u5F20\u8BA1\u79EF\u5206\uFF09\u3002\u8BE6\u89C1 skill dafeiyu-xyq\u3002",
      parameters: {
        type: "object",
        properties: {
          prompt: { type: "string" },
          model: { type: "string" },
          images: { type: "array", items: { type: "string" } },
          ratio: { type: "string" },
          count: { type: "number" },
          outDir: { type: "string" },
          channel: { type: "string", enum: CHANNEL_ENUM },
          ...SELF_HEAL_PARAMS
        },
        required: ["prompt"]
      },
      output: { schema: { type: "string" }, render: (_args, value) => [{ type: "text", text: String(value) }] },
      timeoutMs: 15 * 6e4,
      async execute(args, exec) {
        const prompt = typeof args.prompt === "string" ? args.prompt.trim() : "";
        if (prompt === "") throw new Error("\u9700\u8981 prompt\uFF08\u7528\u6237\u539F\u59CB\u63CF\u8FF0\uFF09");
        const channel = channelOf(args, service.config().defaultChannel);
        const ignored = ignoredKeys2(args, ["prompt", "model", "images", "ratio", "count", "outDir", "channel", "autoInstall", "autoLogin"]);
        const heal = selfHealOf(args);
        const images = Array.isArray(args.images) ? args.images.filter((value) => typeof value === "string" && value !== "") : [];
        const result = await service.generateImage({
          prompt,
          channel,
          autoInstall: heal.autoInstall,
          autoLogin: heal.autoLogin,
          ...typeof args.model === "string" && args.model !== "" ? { model: args.model } : {},
          images,
          ...typeof args.ratio === "string" && args.ratio !== "" ? { ratio: args.ratio } : {},
          ...typeof args.count === "number" ? { count: args.count } : {},
          ...typeof args.outDir === "string" && args.outDir !== "" ? { outDir: args.outDir } : {},
          sessionKey: sessionKeyOf(exec)
        });
        if (!result.ok) throw new Error(result.message ?? "\u751F\u6210\u5931\u8D25");
        return withIgnored(resultText(result), ignored);
      }
    },
    {
      name: "generate_video",
      description: "\u751F\u6210\u89C6\u9891\uFF08\u6309\u79D2\u8BA1\u79EF\u5206\uFF0C\u5148 xyq_estimate\uFF09\u3002\u8BE6\u89C1 skill dafeiyu-xyq\u3002",
      parameters: {
        type: "object",
        properties: {
          prompt: { type: "string" },
          model: { type: "string" },
          duration: { type: "number" },
          ratio: { type: "string" },
          images: { type: "array", items: { type: "string" } },
          outDir: { type: "string" },
          channel: { type: "string", enum: CHANNEL_ENUM },
          ...SELF_HEAL_PARAMS
        },
        required: ["prompt"]
      },
      output: { schema: { type: "string" }, render: (_args, value) => [{ type: "text", text: String(value) }] },
      timeoutMs: 25 * 6e4,
      async execute(args, exec) {
        const prompt = typeof args.prompt === "string" ? args.prompt.trim() : "";
        if (prompt === "") throw new Error("\u9700\u8981 prompt\uFF08\u7528\u6237\u539F\u59CB\u63CF\u8FF0\uFF09");
        const ignored = ignoredKeys2(args, ["prompt", "model", "duration", "ratio", "images", "outDir", "channel", "autoInstall", "autoLogin"]);
        const heal = selfHealOf(args);
        const images = Array.isArray(args.images) ? args.images.filter((value) => typeof value === "string" && value !== "") : [];
        const result = await service.generateVideo({
          prompt,
          channel: channelOf(args, service.config().defaultChannel),
          autoInstall: heal.autoInstall,
          autoLogin: heal.autoLogin,
          ...typeof args.model === "string" && args.model !== "" ? { model: args.model } : {},
          ...typeof args.duration === "number" ? { duration: args.duration } : {},
          ...typeof args.ratio === "string" && args.ratio !== "" ? { ratio: args.ratio } : {},
          images,
          ...typeof args.outDir === "string" && args.outDir !== "" ? { outDir: args.outDir } : {},
          sessionKey: sessionKeyOf(exec)
        });
        if (!result.ok) throw new Error(result.message ?? "\u751F\u6210\u5931\u8D25");
        return withIgnored(resultText(result), ignored);
      }
    },
    {
      name: "xyq_balance",
      description: "\u67E5\u989D\u5EA6\uFF1A\u4E24\u6761\u901A\u9053\u5404\u62A5\u4E00\u6BB5\uFF08\u4E0D\u53EF\u7528\u53EA\u5F71\u54CD\u81EA\u5DF1\uFF09\u3002",
      parameters: { type: "object", properties: { ...SELF_HEAL_PARAMS } },
      output: { schema: { type: "string" }, render: (_args, value) => [{ type: "text", text: String(value) }] },
      timeoutMs: 18e4,
      async execute(args) {
        const rows = await service.balanceAll(selfHealOf(args));
        const lines = rows.map(
          (row) => row.ok ? `- ${row.label}\uFF1A\u5269\u4F59 ${row.totalRemain ?? "\u672A\u77E5"}` : `- ${row.label}\uFF1A${row.message ?? "\u67E5\u8BE2\u5931\u8D25"}`
        );
        return ["\u751F\u6210\u989D\u5EA6\uFF08\u6309\u901A\u9053\uFF09\uFF1A", ...lines].join("\n");
      }
    },
    {
      name: "xyq_models",
      description: "\u67E5\u53EF\u7528\u6A21\u578B\uFF08\u5148\u5B9A\u901A\u9053\uFF0C\u4E24\u8FB9\u6A21\u578B\u540D\u4E0D\u901A\u7528\uFF09\u3002",
      parameters: {
        type: "object",
        properties: {
          type: { type: "string", enum: ["video", "image"], description: "\u7C7B\u578B" },
          channel: { type: "string", enum: CHANNEL_ENUM },
          ...SELF_HEAL_PARAMS
        },
        required: ["type"]
      },
      output: { schema: { type: "string" }, render: (_args, value) => [{ type: "text", text: String(value) }] },
      timeoutMs: 9e4,
      async execute(args) {
        const kind = args.type === "image" ? "image" : "video";
        const ignored = ignoredKeys2(args, ["type", "channel", "autoInstall", "autoLogin"]);
        const result = await service.models(kind, channelOf(args, service.config().defaultChannel), selfHealOf(args));
        if (!result.ok) throw new Error(result.message ?? "\u67E5\u8BE2\u6A21\u578B\u5931\u8D25");
        const list = result.models ?? [];
        const body = list.length === 0 ? "\uFF08\u6CA1\u6709\u67E5\u5230\u6A21\u578B\uFF09" : list.map((model) => `- ${model.name}\uFF08${model.key}\uFF09`).join("\n");
        return withIgnored(body, ignored);
      }
    },
    {
      /**
       * 事前报价（0.10.0）：跑之前先问"要花多少积分"。
       * 短剧通道包 `jimeng-novel credit estimate`；画布通道传 `nodeIds` 复用 `node quote`。
       */
      name: "xyq_estimate",
      description: "\u4E8B\u524D\u62A5\u4EF7\uFF08\u79EF\u5206\uFF09\uFF1B\u4E91\u96C0\u65E0\u62A5\u4EF7\u63A5\u53E3\u4F1A\u62D2\u7EDD\u3002\u8BE6\u89C1 skill dafeiyu-xyq\u3002",
      parameters: {
        type: "object",
        properties: {
          type: { type: "string", enum: ["image", "video"], description: "\u56FE\u6216\u89C6\u9891" },
          model: { type: "string" },
          duration: { type: "number" },
          channel: { type: "string", enum: CHANNEL_ENUM },
          canvasId: { type: "string" },
          nodeIds: { type: "array", items: { type: "string" } }
        },
        required: ["type", "model"]
      },
      output: { schema: { type: "string" }, render: (_args, value) => [{ type: "text", text: String(value) }] },
      timeoutMs: 9e4,
      async execute(args) {
        const type = args.type === "video" ? "video" : args.type === "image" ? "image" : "";
        if (type === "") throw new Error("type \u53EA\u80FD\u662F image / video");
        const model = typeof args.model === "string" ? args.model.trim() : "";
        const channel = channelOf(args, service.config().defaultChannel);
        const ignored = ignoredKeys2(args, ["type", "model", "duration", "channel", "canvasId", "nodeIds"]);
        const tailOf = (text) => ignored.length === 0 ? text : `${text}
\uFF08\u5FFD\u7565\u672A\u77E5\u53C2\u6570\uFF1A${ignored.join(", ")}\uFF09`;
        if (channel === "xyq") {
          throw new Error('\u5C0F\u4E91\u96C0\u901A\u9053\u6CA1\u6709\u4E8B\u524D\u62A5\u4EF7\u63A5\u53E3\uFF08\u5B83\u53EA\u56DE\u4F59\u989D\u4E0E\u9884\u7B97\u4E0A\u9650\uFF09\u3002\u8981\u4E8B\u524D\u62A5\u4EF7\u8BF7\u7528 channel="jimeng"\uFF0C\u6216\u5148 xyq_balance \u770B\u4F59\u989D\u3002');
        }
        const nodeIds = Array.isArray(args.nodeIds) ? args.nodeIds.filter((v) => typeof v === "string" && v !== "") : [];
        if (nodeIds.length > 0) {
          if (deps.canvas === void 0) throw new Error("\u753B\u5E03\u62A5\u4EF7\u9700\u8981\u753B\u5E03\u670D\u52A1\uFF0C\u4F46\u672C\u673A\u6CA1\u63A5\u4E0A\uFF08\u6CA1\u88C5 dreamina-canvas\uFF1F\uFF09");
          const canvasId = typeof args.canvasId === "string" ? args.canvasId : "";
          const quote = await deps.canvas.quote({ canvasId, nodeIds });
          if (quote.ok !== true || quote.data === void 0) throw new Error(quote.message ?? "\u753B\u5E03\u62A5\u4EF7\u5931\u8D25");
          return tailOf(`\u9884\u8BA1\u6D88\u8017\uFF1A${quote.data.credits} \u79EF\u5206\uFF08\u753B\u5E03\u8282\u70B9 ${nodeIds.length} \u4E2A\uFF5C\u901A\u9053 jimeng/\u753B\u5E03\uFF09`);
        }
        const result = await service.estimate({
          channel,
          type,
          model,
          ...typeof args.duration === "number" ? { duration: args.duration } : {}
        });
        if (result.ok !== true || result.credits === void 0) throw new Error(result.message ?? "\u62A5\u4EF7\u5931\u8D25");
        const billed = result.billedAmount === void 0 || result.billedUnit === void 0 ? "" : `\uFF08\u6309 ${result.billedAmount} ${result.billedUnit} \u8BA1\uFF09`;
        return tailOf(`\u9884\u8BA1\u6D88\u8017\uFF1A${result.credits} \u79EF\u5206${billed}\uFF5C\u901A\u9053 jimeng\uFF08\u5373\u68A6\uFF09\uFF5C\u6A21\u578B ${result.modelId ?? model}`);
      }
    },
    {
      /**
       * 指南兜底（契约要求每个域留一个 `<域>_guide`）：与 skill `dafeiyu-xyq` 同一份正文。
       * 模型没加载到 skill 时，一次工具调用就能拿到「什么时候选哪条通道」的口径。
       */
      name: "xyq_guide",
      description: "\u8FD4\u56DE\u300C\u751F\u6210\u901A\u9053\u300D\u4F7F\u7528\u6307\u5357\uFF08\u4E0E skill `dafeiyu-xyq` \u540C\u4E00\u4EFD\u6B63\u6587\uFF09\uFF1A\u4E24\u6761\u901A\u9053\uFF08xyq \u5C0F\u4E91\u96C0 / jimeng \u5373\u68A6\uFF09\u600E\u4E48\u9009\u3001\u8BA1\u8D39\u4E0E\u767B\u5F55\u5DEE\u5F02\u3001\u4E0D\u53EF\u7528\u65F6\u600E\u4E48\u8BFB\u9519\u8BEF\u3001\u6A21\u578B\u540D\u4E3A\u4EC0\u4E48\u4E0D\u901A\u7528\u3002\u4E0A\u4E0B\u6587\u91CC\u6CA1\u6709\u8BE5 skill \u65F6\u7528\u5B83\u515C\u5E95\u3002",
      parameters: { type: "object", properties: {} },
      output: { schema: { type: "string" }, render: (_args, value) => [{ type: "text", text: String(value) }] },
      timeoutMs: 15e3,
      async execute() {
        return deps.guideBody ? deps.guideBody() : XYQ_GUIDE_FALLBACK;
      }
    }
  ];
}

// src/xyq/jimeng/service.ts
import os5 from "node:os";
import path16 from "node:path";
function parseEnvelope(stdout) {
  const lines = stdout.split(/\r?\n/).filter((line) => line.trim() !== "");
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i];
    if (line === void 0) continue;
    try {
      const parsed = JSON.parse(line);
      if (parsed !== null && typeof parsed === "object") {
        const envelope = {};
        if (typeof parsed.status === "string") envelope.status = parsed.status;
        if ("data" in parsed) envelope.data = parsed.data;
        if (parsed.error !== null && typeof parsed.error === "object") envelope.error = parsed.error;
        return envelope;
      }
    } catch {
    }
  }
  return void 0;
}
var MEDIA_EXT = /\.(mp4|mov|webm|mkv|png|jpe?g|webp|gif|bmp|mp3|wav|m4a)$/i;
function collectMediaPaths(node, acc = [], depth = 0) {
  if (depth > 8 || node === null || node === void 0) return acc;
  if (typeof node === "string") {
    if (MEDIA_EXT.test(node) && !acc.includes(node)) acc.push(node);
    return acc;
  }
  if (Array.isArray(node)) {
    for (const item of node) collectMediaPaths(item, acc, depth + 1);
    return acc;
  }
  if (typeof node === "object") {
    for (const value of Object.values(node)) collectMediaPaths(value, acc, depth + 1);
  }
  return acc;
}
function pickNumber(node, keys, depth = 0) {
  if (depth > 6 || node === null || node === void 0) return void 0;
  if (typeof node === "number" && Number.isFinite(node)) return node;
  if (typeof node === "string" && node.trim() !== "" && Number.isFinite(Number(node))) return Number(node);
  if (typeof node !== "object") return void 0;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = pickNumber(item, keys, depth + 1);
      if (found !== void 0) return found;
    }
    return void 0;
  }
  const record = node;
  for (const key of keys) {
    const found = pickNumber(record[key], keys, depth + 1);
    if (found !== void 0) return found;
  }
  return void 0;
}
function loginHint(cliPath) {
  return `\u5728\u7EC8\u7AEF\u8DD1\u300C"${cliPath}" login --non-interactive\u300D\uFF0C\u628A\u8FD4\u56DE\u7684\u6388\u6743\u94FE\u63A5\u53D1\u7ED9\u7528\u6237\u70B9\u5F00\uFF08\u6D4F\u89C8\u5668\u91CC\u786E\u8BA4\u540E\uFF0C\u6309\u8FD4\u56DE\u7684 nextCommand \u7EED\u7B49\u5373\u5B8C\u6210\u767B\u5F55\uFF09`;
}
function envelopeMessage(envelope, cliPath, raw) {
  const error = envelope.error;
  if (error === void 0) {
    if (envelope.status === "error") return raw.trim() === "" ? "\u5373\u68A6 CLI \u8FD4\u56DE\u4E86\u9519\u8BEF\uFF08\u6CA1\u6709\u7EC6\u8282\uFF09" : raw.trim().slice(0, 300);
    return void 0;
  }
  const code = error.code ?? "";
  const text = `${error.message ?? ""} ${error.hint ?? ""} ${raw}`;
  if (code === "AUTH_FAILED" || /not_logged_in|未登录|登录已失效|credential_expired|nextAction\"?\s*:\s*\"login/i.test(text)) {
    return `\u5373\u68A6\u8FD8\u6CA1\u767B\u5F55\uFF08\u6216\u767B\u5F55\u5DF2\u8FC7\u671F\uFF09\u3002${loginHint(cliPath)}`;
  }
  const message = [error.message, error.hint].filter((part) => typeof part === "string" && part !== "").join("\uFF5C");
  return message === "" ? `\u5373\u68A6 CLI \u62A5\u9519\uFF1A${code === "" ? "\u672A\u77E5" : code}` : `\u5373\u68A6\u62A5\u9519\uFF1A${message.slice(0, 300)}`;
}
function createJimengService(deps) {
  const locate = () => (deps.locate ?? (() => locateJimengCli(deps.locateDeps)))();
  const noopLog = () => {
  };
  const healer = deps.healer ?? createJimengSelfHealer({
    run: deps.run,
    log: deps.log ?? noopLog,
    locate,
    ...deps.platform === void 0 ? {} : { platform: deps.platform },
    ...deps.env === void 0 ? {} : { env: deps.env },
    ...deps.fetchText === void 0 ? {} : { fetchText: deps.fetchText },
    ...deps.writeTempScript === void 0 ? {} : { writeTempScript: deps.writeTempScript },
    ...deps.installTimeoutMs === void 0 ? {} : { installTimeoutMs: deps.installTimeoutMs }
  });
  const waitImage = deps.waitImageSec ?? 120;
  const waitVideo = deps.waitVideoSec ?? 300;
  const outDir = deps.outDir ?? path16.join(os5.homedir(), "jimeng-output");
  const withSeparator = (dir) => dir.endsWith("/") || dir.endsWith("\\") ? dir : `${dir}${path16.sep}`;
  async function probe() {
    const paths = locate();
    if (paths.novel === void 0) {
      return {
        id: "jimeng",
        label: "\u5373\u68A6",
        available: false,
        reason: "\u6CA1\u627E\u5230\u5373\u68A6 CLI\uFF08jimeng-novel\uFF09\u2014\u2014\u4E0D\u662F\u6CA1\u767B\u5F55\uFF0C\u662F\u8FD9\u53F0\u673A\u5668\u4E0A\u6CA1\u88C5",
        hint: `\u88C5\u5B83\uFF1A${JIMENG_INSTALL_HINT}`
      };
    }
    return { id: "jimeng", label: "\u5373\u68A6", available: true, cliPath: paths.novel };
  }
  async function call(args, timeoutMs) {
    const result = await deps.run(args, { env: {}, timeoutMs });
    const raw = `${result.stdout}
${result.stderr}`;
    if (result.timedOut) return { message: `\u5373\u68A6\u547D\u4EE4\u8D85\u65F6\uFF08${Math.round(timeoutMs / 1e3)} \u79D2\uFF09\uFF1B\u4EFB\u52A1\u53EF\u80FD\u8FD8\u5728\u8DD1\uFF0C\u522B\u91CD\u65B0\u63D0\u4EA4` };
    const envelope = parseEnvelope(result.stdout);
    if (envelope === void 0) {
      if (result.code !== 0) {
        const reason = result.stderr.trim() !== "" ? result.stderr.trim() : result.stdout.trim();
        return { message: reason === "" ? `\u5373\u68A6\u547D\u4EE4\u5931\u8D25\uFF08\u9000\u51FA\u7801 ${result.code}\uFF09` : `\u5373\u68A6\u547D\u4EE4\u5931\u8D25\uFF1A${reason.slice(0, 300)}` };
      }
      return { message: "\u5373\u68A6\u8FD4\u56DE\u4E86\u65E0\u6CD5\u89E3\u6790\u7684\u5185\u5BB9\uFF08\u4E0D\u662F JSON \u4FE1\u5C01\uFF09" };
    }
    const message = envelopeMessage(envelope, args[0] ?? "", raw);
    if (message !== void 0) return { message };
    return { envelope };
  }
  async function ensureAvailable() {
    const status = await probe();
    if (!status.available) {
      const hint = status.hint === void 0 ? "" : ` \u4E0B\u4E00\u6B65\uFF1A${status.hint}`;
      return { message: `\u5373\u68A6\u901A\u9053\u4E0D\u53EF\u7528\uFF1A${status.reason}\u3002${hint}` };
    }
    return { cli: status.cliPath };
  }
  return {
    id: "jimeng",
    label: "\u5373\u68A6",
    probe,
    /** 顺序固定：CLI 在不在（缺就装）→ 授权在不在（缺就发一次授权链接）。 */
    async preflight(options = {}) {
      const autoInstall = options.autoInstall ?? false;
      const autoLogin = options.autoLogin ?? true;
      const ensured = await healer.ensureCli(autoInstall);
      if (!ensured.ok || ensured.cliPath === void 0) {
        return { ok: false, message: ensured.message ?? "\u5373\u68A6 CLI \u4E0D\u53EF\u7528" };
      }
      const login = await healer.ensureLogin(ensured.cliPath, autoLogin);
      if (!login.ok) {
        return { ok: false, message: login.message ?? "\u5373\u68A6\u9700\u8981\u5148\u6388\u6743", needsUser: true };
      }
      return { ok: true };
    },
    async generateImage(input) {
      const ready = await ensureAvailable();
      if ("message" in ready) return { ok: false, message: ready.message };
      const model = (input.model ?? deps.defaultImageModel ?? "").trim();
      if (model === "") {
        return { ok: false, message: "\u6CA1\u6307\u5B9A\u5373\u68A6\u56FE\u7247\u6A21\u578B\u3002\u5148\u7528\u300Cjimeng-novel model list --type image\u300D\u67E5\u6A21\u578B key\uFF08\u4F8B\u5982 seedream_5.5\uFF09\uFF0C\u518D\u4F20 model\u3002" };
      }
      if (input.prompt.trim() === "") return { ok: false, message: "\u9700\u8981 prompt\uFF08\u7528\u6237\u539F\u59CB\u63CF\u8FF0\uFF09" };
      const args = [ready.cli, "generate-image", "--model", model, "--prompt", input.prompt];
      for (const image of input.images ?? []) if (image !== "") args.push("--image", image);
      if (typeof input.ratio === "string" && input.ratio !== "") args.push("--ratio", input.ratio);
      if (typeof input.count === "number" && Number.isFinite(input.count) && input.count > 0) {
        args.push("--generate-image-count", String(Math.round(input.count)));
      }
      args.push("--wait", String(waitImage), "--out", withSeparator(input.outDir ?? outDir), "-j");
      const answered = await call(args, (waitImage + 60) * 1e3);
      if (answered.message !== void 0) return { ok: false, message: answered.message };
      const data = answered.envelope?.data;
      const files = collectMediaPaths(data);
      const running = typeof data?.status === "string" && String(data.status) === "running";
      if (files.length === 0) {
        return {
          ok: false,
          ...running ? { message: `\u5373\u68A6\u8FD8\u5728\u751F\u6210\uFF0C\u6CA1\u5230\u65F6\u95F4\uFF1B\u7A0D\u540E\u7528\u540C\u4E00\u4EFB\u52A1\u518D\u67E5\uFF08thread/run \u89C1\u8FD4\u56DE\uFF09\uFF1A${JSON.stringify(data ?? {}).slice(0, 200)}` } : { message: "\u5373\u68A6\u8FD4\u56DE\u91CC\u6CA1\u6709\u4EA7\u7269\u6587\u4EF6\u8DEF\u5F84" }
        };
      }
      return { ok: true, files };
    },
    async generateVideo(input) {
      const ready = await ensureAvailable();
      if ("message" in ready) return { ok: false, message: ready.message };
      const model = (input.model ?? deps.defaultVideoModel ?? "").trim();
      if (model === "") {
        return { ok: false, message: "\u6CA1\u6307\u5B9A\u5373\u68A6\u89C6\u9891\u6A21\u578B\u3002\u5148\u7528\u300Cjimeng-novel model list --type video\u300D\u67E5\u6A21\u578B key\uFF08\u4F8B\u5982 seedance_2.0\uFF09\uFF0C\u518D\u4F20 model\u3002" };
      }
      if (input.prompt.trim() === "") return { ok: false, message: "\u9700\u8981 prompt\uFF08\u7528\u6237\u539F\u59CB\u63CF\u8FF0\uFF09" };
      const args = [ready.cli, "generate-video", "--model", model, "--prompt", input.prompt];
      if (typeof input.duration === "number" && Number.isFinite(input.duration) && input.duration > 0) {
        args.push("--duration", String(Math.round(input.duration)));
      }
      for (const image of input.images ?? []) if (image !== "") args.push("--image", image);
      if (typeof input.ratio === "string" && input.ratio !== "") args.push("--ratio", input.ratio);
      args.push("--wait", String(waitVideo), "--out", withSeparator(input.outDir ?? outDir), "-j");
      const answered = await call(args, (waitVideo + 60) * 1e3);
      if (answered.message !== void 0) return { ok: false, message: answered.message };
      const data = answered.envelope?.data;
      const files = collectMediaPaths(data);
      if (files.length === 0) {
        const record = data !== null && typeof data === "object" ? data : {};
        const tid = typeof record.thread_id === "string" ? record.thread_id : "";
        const rid = typeof record.run_id === "string" ? record.run_id : "";
        return {
          ok: false,
          message: record.status === "running" ? `\u5373\u68A6\u8FD8\u5728\u51FA\u7247\uFF08thread/run\uFF1A${tid} / ${rid}\uFF09\uFF0C\u5230\u8FD9\u8F6E\u6CA1\u7B49\u5230\uFF1B\u7A0D\u540E\u7528\u540C\u4E00\u4EFB\u52A1\u518D\u67E5\uFF0C\u522B\u91CD\u65B0\u63D0\u4EA4` : "\u5373\u68A6\u8FD4\u56DE\u91CC\u6CA1\u6709\u4EA7\u7269\u6587\u4EF6\u8DEF\u5F84"
        };
      }
      return { ok: true, files };
    },
    async balance() {
      const ready = await ensureAvailable();
      if ("message" in ready) return { ok: false, message: ready.message };
      const answered = await call([ready.cli, "credit", "get", "-j"], 6e4);
      if (answered.message !== void 0) return { ok: false, message: answered.message };
      const value = pickNumber(answered.envelope?.data, ["balance", "credits", "total", "remain"]);
      if (value === void 0) return { ok: false, message: "\u5373\u68A6\u6CA1\u6709\u8FD4\u56DE\u79EF\u5206\u4F59\u989D\u5B57\u6BB5" };
      return { ok: true, totalRemain: String(value) };
    },
    /**
         * 事前报价（0.10.0）：`jimeng-novel credit estimate --type image|video --model <key> [--duration N] -j`。
         * 真机回包：`{data:{estimatedCredits:4, billedAmount:1, billedUnit:"image", modelId, priceStatus}}`。
         * 视频按时长计价（实测 `Seedance_2.5_flash` 4 秒 = 76 积分），所以视频**强烈建议**先报一次。
         */
    async estimate(input) {
      const ready = await ensureAvailable();
      if ("message" in ready) return { ok: false, message: ready.message };
      if (input.model.trim() === "") {
        return { ok: false, message: "\u62A5\u4EF7\u9700\u8981 model\uFF08\u5148\u7528 xyq_models \u67E5\u8BE5\u901A\u9053\u7684\u6A21\u578B key\uFF09" };
      }
      const args = [ready.cli, "credit", "estimate", "--type", input.type, "--model", input.model];
      if (input.type === "video" && typeof input.duration === "number" && input.duration > 0) {
        args.push("--duration", String(Math.round(input.duration)));
      }
      const answered = await call([...args, "-j"], 6e4);
      if (answered.message !== void 0) return { ok: false, message: answered.message };
      const data = answered.envelope?.data;
      const credits = pickNumber(data, ["estimatedCredits", "credits", "totalCredits"]);
      if (credits === void 0) {
        return { ok: false, message: `\u62A5\u4EF7\u56DE\u5305\u91CC\u6CA1\u6709\u79EF\u5206\u5B57\u6BB5\uFF1A${JSON.stringify(data ?? {}).slice(0, 200)}` };
      }
      const record = data !== null && typeof data === "object" ? data : {};
      const billedAmount = typeof record.billedAmount === "number" ? record.billedAmount : void 0;
      const billedUnit = typeof record.billedUnit === "string" ? record.billedUnit : void 0;
      const modelId = typeof record.modelId === "string" ? record.modelId : input.model;
      return {
        ok: true,
        credits,
        unit: "credits",
        ...billedAmount === void 0 ? {} : { billedAmount },
        ...billedUnit === void 0 ? {} : { billedUnit },
        modelId
      };
    },
    async models(kind) {
      const ready = await ensureAvailable();
      if ("message" in ready) return { ok: false, message: ready.message };
      const answered = await call([ready.cli, "model", "list", "--type", kind, "-j"], 9e4);
      if (answered.message !== void 0) return { ok: false, message: answered.message };
      const data = answered.envelope?.data;
      const record = data !== null && typeof data === "object" ? data : void 0;
      const list = Array.isArray(record?.models) ? record?.models : Array.isArray(record?.items) ? record?.items : Array.isArray(data) ? data : [];
      const items = list;
      const models = [];
      for (const item of items) {
        const key = typeof item.key === "string" && item.key !== "" ? item.key : typeof item.name === "string" ? item.name : "";
        if (key === "") continue;
        models.push({ key, name: typeof item.name === "string" && item.name !== "" ? item.name : key });
      }
      if (models.length === 0) return { ok: false, message: "\u5373\u68A6\u6CA1\u6709\u8FD4\u56DE\u53EF\u7528\u6A21\u578B\u5217\u8868" };
      return { ok: true, models };
    }
  };
}

// src/xyq/canvas/cli.ts
import fs11 from "node:fs";
function locateCanvasCli(deps = {}) {
  const env = deps.env ?? process.env;
  const explicit = (env.DREAMINA_CANVAS_CLI ?? "").trim();
  if (explicit !== "" && (deps.exists ? deps.exists(explicit) : fs11.existsSync(explicit))) return explicit;
  return locateJimengCli(deps).canvas;
}
function defaultExists(file) {
  try {
    return fs11.statSync(file).isFile();
  } catch {
    return false;
  }
}
function parseCanvasEnvelope(stdout) {
  const lines = String(stdout).split(/\r?\n/).filter((line) => line.trim() !== "");
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i];
    if (line === void 0) continue;
    const trimmed = line.trim();
    if (!trimmed.startsWith("{")) continue;
    try {
      const parsed = JSON.parse(trimmed);
      const envelope = {};
      if (typeof parsed.schemaVersion === "string") envelope.schemaVersion = parsed.schemaVersion;
      if (typeof parsed.ok === "boolean") envelope.ok = parsed.ok;
      if ("data" in parsed) envelope.data = parsed.data;
      if (parsed.error !== null && typeof parsed.error === "object") envelope.error = parsed.error;
      if (parsed.deletionConfirmation !== void 0) envelope.deletionConfirmation = parsed.deletionConfirmation;
      return envelope;
    } catch {
    }
  }
  return void 0;
}
function canvasErrorMessage(envelope, raw) {
  if (envelope.ok !== false) return void 0;
  const error = envelope.error;
  const detail = (error?.diagnostics ?? []).map((entry) => typeof entry?.detail === "string" ? entry.detail : "").filter((text) => text !== "").join("\uFF1B");
  const message = [error?.message, detail].filter((part) => typeof part === "string" && part !== "").join("\uFF5C");
  if (/no project id/i.test(`${message} ${raw}`)) {
    return '\u8FD8\u6CA1\u9009\u4E2D\u753B\u5E03\uFF1A\u5148\u8C03 xyq_canvas({action:"canvases"}) \u770B\u5217\u8868\uFF0C\u9009\u4E00\u4E2A\u628A projectId \u4F5C\u4E3A canvasId \u4F20\u8FDB\u6765\uFF1B\u6216\u5148\u5728\u7F51\u9875\u91CC\u9009\u597D\u5F53\u524D\u753B\u5E03\u3002';
  }
  return message === "" ? `\u5373\u68A6\u753B\u5E03\u547D\u4EE4\u5931\u8D25\uFF08\u6CA1\u6709\u7EC6\u8282\uFF09\uFF1A${String(raw).trim().slice(0, 200)}` : `\u5373\u68A6\u753B\u5E03\uFF1A${message.slice(0, 300)}`;
}
function createCanvasCli(deps) {
  const locate = () => {
    if (deps.executable !== void 0 && deps.executable !== "") return deps.executable;
    if (deps.locate !== void 0) return deps.locate();
    return locateCanvasCli(deps.locateDeps);
  };
  return {
    path() {
      return locate();
    },
    /**
     * 跑一条命令。**注意**：这里自动补 `--format json`（画布不认 `-j`），
     * 调用方只需要写子命令与参数。
     */
    async call(args, timeoutMs = 6e4, options = {}) {
      const cli = locate();
      if (cli === void 0) {
        return {
          message: "\u6CA1\u627E\u5230\u5373\u68A6\u753B\u5E03 CLI\uFF08dreamina-canvas\uFF09\u3002\u88C5\u5B83\uFF1A\u5728 PowerShell \u91CC\u8DD1 `irm https://jimeng.jianying.com/canvas-cli/install.ps1 | iex`\uFF0C\u88C5\u5B8C\u518D\u8BD5\u3002"
        };
      }
      const exists = deps.exists ?? defaultExists;
      if (!exists(cli)) return { message: `\u5373\u68A6\u753B\u5E03 CLI \u8DEF\u5F84\u4E0D\u5B58\u5728\uFF1A${cli}` };
      const result = await deps.run([cli, ...args, "--format", "json"], { env: {}, timeoutMs });
      const raw = `${result.stdout}
${result.stderr}`;
      if (result.timedOut) return { message: `\u5373\u68A6\u753B\u5E03\u547D\u4EE4\u8D85\u65F6\uFF08${Math.round(timeoutMs / 1e3)} \u79D2\uFF09` };
      const envelope = parseCanvasEnvelope(result.stdout) ?? parseCanvasEnvelope(result.stderr);
      if (envelope === void 0) {
        return { message: `\u5373\u68A6\u753B\u5E03\u6CA1\u6709\u8FD4\u56DE\u53EF\u89E3\u6790\u7684 JSON\uFF1A${raw.trim().slice(0, 240) || "\uFF08\u7A7A\u8F93\u51FA\uFF09"}` };
      }
      const message = canvasErrorMessage(envelope, raw);
      if (message !== void 0 && options.allowError !== true) return { message };
      return { envelope };
    }
  };
}

// src/xyq/canvas/service.ts
import fs12 from "node:fs";
import os6 from "node:os";
import path17 from "node:path";
function asRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value : void 0;
}
function str(value) {
  return typeof value === "string" ? value : "";
}
function pickArray(value, keys) {
  const record = asRecord(value);
  for (const key of keys) {
    const candidate = record?.[key];
    if (Array.isArray(candidate)) return candidate.filter((item) => item !== null && typeof item === "object");
  }
  return Array.isArray(value) ? value : [];
}
function createCanvasService(deps) {
  const waitMs = deps.loginWaitMs ?? 12e4;
  async function downloadResources(canvasId, resourceIds) {
    if (resourceIds.length === 0) return { ok: false, message: "download \u9700\u8981 resourceIds\uFF08\u6765\u81EA node-run / node-show\uFF09" };
    const dir = deps.outDir ?? path17.join(os6.homedir(), "jimeng-output");
    try {
      fs12.mkdirSync(dir, { recursive: true });
    } catch {
    }
    const paths = [];
    for (const resourceId of resourceIds) {
      const args = ["resource", "download", resourceId, "--output", dir];
      if (canvasId !== "") args.push("--project-id", canvasId);
      const answered = await deps.cli.call(args, 12e4);
      if (answered.message !== void 0) return { ok: false, message: answered.message, ...paths.length === 0 ? {} : { data: { paths } } };
      const data = asRecord(answered.envelope?.data);
      const file = str(data?.path);
      if (file !== "") paths.push(file);
    }
    if (paths.length === 0) return { ok: false, message: "\u4E0B\u8F7D\u56DE\u5305\u91CC\u6CA1\u6709 path \u5B57\u6BB5" };
    return { ok: true, data: { paths } };
  }
  return {
    available() {
      return deps.cli.path() !== void 0;
    },
    async status() {
      const answered = await deps.cli.call(["auth", "status"], 3e4);
      if (answered.message !== void 0) return { ok: false, message: answered.message };
      const data = asRecord(answered.envelope?.data);
      return {
        ok: true,
        data: {
          loggedIn: data?.loggedIn === true,
          ...str(data?.expiresAt) === "" ? {} : { expiresAt: str(data?.expiresAt) },
          ...str(data?.profile) === "" ? {} : { profile: str(data?.profile) },
          ...str(data?.region) === "" ? {} : { region: str(data?.region) },
          ...str(data?.version) === "" ? {} : { version: str(data?.version) }
        }
      };
    },
    async canvases() {
      const answered = await deps.cli.call(["canvas", "ls"], 6e4);
      if (answered.message !== void 0) return { ok: false, message: answered.message };
      const data = asRecord(answered.envelope?.data);
      const items = pickArray(answered.envelope?.data, ["items"]).map((item) => ({
        projectId: str(item.projectId) || str(item.id),
        name: str(item.name) || str(item.title) || "(\u672A\u547D\u540D\u753B\u5E03)",
        ...str(item.createdAt) === "" ? {} : { createdAt: str(item.createdAt) },
        ...str(item.updatedAt) === "" ? {} : { updatedAt: str(item.updatedAt) },
        ...str(item.webUrl) === "" ? {} : { webUrl: str(item.webUrl) }
      }));
      return { ok: true, data: { items, hasMore: data?.hasMore === true } };
    },
    async current() {
      const answered = await deps.cli.call(["canvas", "current"], 3e4);
      if (answered.message !== void 0) return { ok: false, message: answered.message };
      const data = asRecord(answered.envelope?.data);
      const current = asRecord(data?.currentCanvas);
      if (current === void 0) return { ok: true, data: null };
      const projectId = str(current.projectId) || str(current.id);
      const name = str(current.name) || str(current.title);
      return { ok: true, data: { ...projectId === "" ? {} : { projectId }, ...name === "" ? {} : { name } } };
    },
    async nodes(input = {}) {
      const args = ["node", "ls"];
      if (typeof input.canvasId === "string" && input.canvasId !== "") args.push("--project-id", input.canvasId);
      if (typeof input.type === "string" && input.type !== "") args.push("--type", input.type);
      if (typeof input.status === "string" && input.status !== "") args.push("--status", input.status);
      if (typeof input.query === "string" && input.query !== "") args.push("--query", input.query);
      const limit = Math.min(Math.max(Math.round(input.limit ?? 20), 1), 50);
      const offset = Math.min(Math.max(Math.round(input.offset ?? 0), 0), 1e3);
      args.push("--limit", String(limit), "--offset", String(offset));
      const answered = await deps.cli.call(args, 6e4);
      if (answered.message !== void 0) return { ok: false, message: answered.message };
      const data = asRecord(answered.envelope?.data);
      const items = pickArray(answered.envelope?.data, ["items"]).map((item) => ({
        nodeId: str(item.nodeId) || str(item.id),
        type: str(item.type),
        title: str(item.title) || str(item.name),
        status: str(item.status),
        ...Array.isArray(item.tags) ? { tags: item.tags.filter((tag) => typeof tag === "string") } : {}
      }));
      return { ok: true, data: { items, hasMore: data?.hasMore === true, offset, limit } };
    },
    /**
     * 登录：`auth login` 拿设备码 → **同一次调用内** `auth wait`。
     *
     * 为什么必须同一个调用里 wait（总管 2026-11-25 实测）：画布的 device flow
     * 只在 CLI 侧轮询时才会把凭证落盘——用户点了浏览器、但没人跑 `auth wait`，
     * 状态会一直是 `loggedIn:false`。所以这里等满 `loginWaitMs`（默认 120 秒），
     * 超时就如实回「点完再调一次」，不假装已登录。**不自动开浏览器**（--no-browser），
     * 把链接给用户自己点。
     */
    async login() {
      const started = await deps.cli.call(["auth", "login", "--no-browser"], 6e4);
      if (started.message !== void 0) return { ok: false, loggedIn: false, message: started.message };
      const data = asRecord(started.envelope?.data);
      const reuseState = asRecord(data?.state);
      if (data?.status === "reused" && reuseState?.loggedIn === true) return { ok: true, loggedIn: true };
      const deviceCode = str(data?.deviceCode) || str(data?.device_code);
      const link = str(data?.verificationUriComplete) || str(data?.verificationUri) || str(data?.url);
      if (deviceCode === "") {
        if (data?.loggedIn === true || data?.status === "logged_in") return { ok: true, loggedIn: true };
        return {
          ok: false,
          loggedIn: false,
          message: `\u5373\u68A6\u753B\u5E03\u767B\u5F55\u6CA1\u6709\u62FF\u5230\u8BBE\u5907\u7801\uFF1A${JSON.stringify(started.envelope?.data ?? {}).slice(0, 200)}\u3002\u624B\u5DE5\uFF1A\u5728\u7EC8\u7AEF\u8DD1 dreamina-canvas auth login`
        };
      }
      deps.log?.("\u5373\u68A6\u753B\u5E03\uFF1A\u5DF2\u53D1\u8D77\u6388\u6743\uFF0C\u7B49\u7528\u6237\u70B9\u94FE\u63A5\uFF08\u540C\u4E00\u6B21\u8C03\u7528\u5185 wait\uFF09", { waitMs });
      const waited = await deps.cli.call(["auth", "wait", "--device-code", deviceCode, "--timeout", `${Math.round(waitMs / 1e3)}s`], waitMs + 3e4);
      if (waited.message !== void 0) {
        return {
          ok: false,
          loggedIn: false,
          ...link === "" ? {} : { link },
          message: `\u5373\u68A6\u753B\u5E03\u6388\u6743\u8FD8\u6CA1\u5B8C\u6210\uFF08${waited.message}\uFF09\u3002${link === "" ? "" : `\u70B9\u8FD9\u4E2A\u94FE\u63A5\u6388\u6743\uFF1A${link}`}\u70B9\u5B8C\u518D\u8C03\u4E00\u6B21 action=login\uFF08\u6216 action=status \u770B\u7ED3\u679C\uFF09\u3002`
        };
      }
      const waitData = asRecord(waited.envelope?.data);
      const loggedIn = waitData?.loggedIn === true || waitData?.status === "logged_in" || String(waitData?.status ?? "") === "success";
      return {
        ok: loggedIn,
        loggedIn,
        ...link === "" ? {} : { link },
        ...loggedIn ? {} : { message: "\u6388\u6743\u7B49\u5F85\u7ED3\u675F\u4F46\u6CA1\u68C0\u51FA\u767B\u5F55\u6001\uFF1A\u70B9\u94FE\u63A5\u540E\u53EF\u80FD\u8D85\u65F6\u4E86\uFF0C\u518D\u8C03\u4E00\u6B21 action=login\u3002" }
      };
    },
    // ── 写操作（0.7.0）：一律 confirm → quote → confirm(credit ceiling) → run ──────
    /**
     * 建画布。**不花积分，但会在用户账号里留东西**，所以工具层要求 `confirm:true`。
     * 一次调用只建一个（不做批量循环）。
     */
    async createCanvas(name) {
      const trimmed = name.trim();
      if (trimmed === "") return { ok: false, message: "\u5EFA\u753B\u5E03\u9700\u8981 name\uFF081~40 \u5B57\uFF0C\u5EFA\u8BAE\u5E26\u65E5\u671F\u4FBF\u4E8E\u4E8B\u540E\u6E05\u7406\uFF09" };
      const answered = await deps.cli.call(["canvas", "create", trimmed], 6e4);
      if (answered.message !== void 0) return { ok: false, message: answered.message };
      const data = asRecord(answered.envelope?.data);
      const project = asRecord(data?.project);
      const projectId = str(project?.projectId) || str(data?.projectId) || str(data?.project_id) || str(data?.id);
      if (projectId === "") return { ok: false, message: `\u5EFA\u753B\u5E03\u7684\u56DE\u5305\u91CC\u6CA1\u6709 projectId\uFF1A${JSON.stringify(answered.envelope?.data ?? {}).slice(0, 200)}` };
      return { ok: true, data: { projectId, name: trimmed } };
    },
    /** 建一个图片节点（**不运行**，不花积分）。返回 nodeId；运行要另走 quote → run。 */
    async createImageNode(input) {
      if (input.canvasId.trim() === "") return { ok: false, message: "\u5EFA\u8282\u70B9\u9700\u8981 canvasId\uFF08\u5148\u7528 action=canvases \u62FF projectId\uFF09" };
      if (input.model.trim() === "") return { ok: false, message: '\u5EFA\u8282\u70B9\u9700\u8981 model\uFF08\u5148\u7528 xyq_models({type:"image", channel:"jimeng"}) \u67E5 key\uFF09' };
      if (input.prompt.trim() === "") return { ok: false, message: "\u5EFA\u8282\u70B9\u9700\u8981 prompt" };
      const title = (input.title ?? input.prompt).trim().slice(0, 24) || "\u753B\u5E03\u8282\u70B9";
      const args = ["node", "create", "image", "--project-id", input.canvasId, "--title", title, "--model", input.model, "--prompt", input.prompt];
      if (typeof input.count === "number" && input.count > 0) args.push("--count", String(Math.round(input.count)));
      args.push("--mode", input.mode ?? "t2i");
      const answered = await deps.cli.call(args, 9e4);
      if (answered.message !== void 0) return { ok: false, message: answered.message };
      const data = asRecord(answered.envelope?.data);
      const nodeRecord = asRecord(data?.node);
      const nodeId = str(nodeRecord?.nodeId) || str(data?.nodeId) || str(data?.node_id) || firstNodeId(data);
      if (nodeId === "") return { ok: false, message: `\u5EFA\u8282\u70B9\u7684\u56DE\u5305\u91CC\u6CA1\u6709 nodeId\uFF1A${JSON.stringify(data ?? {}).slice(0, 220)}` };
      return { ok: true, data: { nodeId, model: input.model } };
    },
    /** 报价：预计积分（不扣费）。 */
    async quote(input) {
      if (input.nodeIds.length === 0) return { ok: false, message: "\u62A5\u4EF7\u9700\u8981 nodeIds\uFF08\u81F3\u5C11\u4E00\u4E2A\uFF09" };
      const args = ["node", "quote"];
      for (const id of input.nodeIds) args.push("--node-id", id);
      if (input.canvasId !== "") args.push("--project-id", input.canvasId);
      const answered = await deps.cli.call(args, 6e4);
      if (answered.message !== void 0) return { ok: false, message: answered.message };
      const credits = pickCredits(answered.envelope?.data);
      if (credits === void 0) {
        return { ok: false, message: `\u62A5\u4EF7\u56DE\u5305\u91CC\u6CA1\u6709\u79EF\u5206\u5B57\u6BB5\uFF1A${JSON.stringify(answered.envelope?.data ?? {}).slice(0, 220)}` };
      }
      return { ok: true, data: { credits, raw: JSON.stringify(answered.envelope?.data ?? {}).slice(0, 400) } };
    },
    /** 批准积分上限，换短期凭证（不扣费）。 */
    async confirm(input) {
      const args = ["node", "confirm"];
      for (const id of input.nodeIds) args.push("--node-id", id);
      if (input.canvasId !== "") args.push("--project-id", input.canvasId);
      args.push("--credit-ceiling", String(Math.max(0, Math.round(input.ceiling))));
      const answered = await deps.cli.call(args, 6e4);
      if (answered.message !== void 0) return { ok: false, message: answered.message };
      const data = asRecord(answered.envelope?.data);
      const token = str(data?.creditConfirmationToken) || str(data?.creditToken) || str(data?.token);
      if (token === "") return { ok: false, message: `\u6279\u51C6\u56DE\u5305\u91CC\u6CA1\u6709 creditConfirmationToken\uFF1A${JSON.stringify(data ?? {}).slice(0, 220)}` };
      return { ok: true, data: { token } };
    },
    /**
     * 跑节点（**这一步才扣积分**）：`node run --credit-token … --wait`。
     * 产物路径从 `data` 里捞（与短剧同一套防御式提取），并把本次实扣积分带回（有就带）。
     */
    async run(input) {
      const args = ["node", "run"];
      for (const id of input.nodeIds) args.push("--node-id", id);
      if (input.canvasId !== "") args.push("--project-id", input.canvasId);
      args.push("--credit-token", input.token, "--wait", "--timeout", "10m");
      const answered = await deps.cli.call(args, (input.timeoutMs ?? 6e5) + 6e4);
      if (answered.message !== void 0) return { ok: false, message: answered.message };
      const data = answered.envelope?.data;
      const resources = collectResources(data);
      const credits = pickCredits(data);
      const artifacts = [];
      for (const resource of resources) {
        const downloaded = await downloadResources(input.canvasId, [resource.resourceId]);
        if (downloaded.ok === true && downloaded.data !== void 0) artifacts.push(...downloaded.data.paths);
      }
      if (artifacts.length === 0) {
        const ids = resources.map((item) => item.resourceId);
        return {
          ok: false,
          message: ids.length === 0 ? `\u8DD1\u5B8C\u4E86\u4F46\u6CA1\u62FF\u5230\u4EA7\u7269\uFF1A${JSON.stringify(data ?? {}).slice(0, 240)}` : `\u8DD1\u5B8C\u4E86\uFF08\u5B9E\u6263 ${credits ?? "\u672A\u77E5"} \u79EF\u5206\uFF09\uFF0C\u4F46\u4E0B\u8F7D\u5931\u8D25\uFF1B\u4EA7\u7269 resourceId\uFF1A${ids.join(", ")}\u3002\u53EF\u7A0D\u540E\u7528 action:"node-download" \u518D\u4E0B\u3002`
        };
      }
      return { ok: true, data: { artifacts, ...credits === void 0 ? {} : { credits } } };
    },
    /**
     * 删除预览：`node delete`（不带 token）会回 `deletionConfirmation{nodes[],totals,updateId}`——
     * 这就是"要删什么"的权威清单（标题/子节点数/引用数）。**不删任何东西**。
     */
    async previewNodeDeletion(input) {
      if (input.nodeIds.length === 0) return { ok: false, message: "\u5220\u8282\u70B9\u9700\u8981 nodeIds" };
      const args = ["node", "delete"];
      for (const id of input.nodeIds) args.push("--node-id", id);
      if (input.canvasId !== "") args.push("--project-id", input.canvasId);
      const answered = await deps.cli.call([...args, "--yes"], 6e4, { allowError: true });
      if (answered.message !== void 0) return { ok: false, message: answered.message };
      const envelope = answered.envelope;
      const confirmation = asRecord(envelope?.deletionConfirmation);
      if (confirmation === void 0) {
        return { ok: false, message: `\u6CA1\u62FF\u5230\u5220\u9664\u6E05\u5355\uFF1A${JSON.stringify(envelope ?? {}).slice(0, 240)}` };
      }
      const nodes = pickArray(confirmation.nodes, ["nodes"]).map((item) => ({
        nodeId: str(item.nodeId),
        title: str(item.title) || "(\u65E0\u6807\u9898)",
        type: str(item.type),
        childCount: typeof item.childCount === "number" ? item.childCount : 0
      }));
      const totalsRecord = asRecord(confirmation.totals) ?? {};
      const totals = {};
      for (const [key, value] of Object.entries(totalsRecord)) if (typeof value === "number") totals[key] = value;
      return { ok: true, data: { updateId: str(confirmation.updateId), nodes, totals } };
    },
    /** 删节点：confirm（拿 deleteConfirmationToken）→ delete。**调用前必须先 preview**。 */
    async deleteNodes(input) {
      if (input.nodeIds.length === 0) return { ok: false, message: "\u5220\u8282\u70B9\u9700\u8981 nodeIds" };
      if (input.updateId === "") return { ok: false, message: "\u5220\u8282\u70B9\u9700\u8981 updateId\uFF08\u6765\u81EA previewNodeDeletion\uFF09" };
      const nodeArgs = [];
      for (const id of input.nodeIds) nodeArgs.push("--node-id", id);
      if (input.canvasId !== "") nodeArgs.push("--project-id", input.canvasId);
      const confirmed = await deps.cli.call(["node", "delete", "confirm", ...nodeArgs, "--update-id", input.updateId, "--yes"], 6e4);
      if (confirmed.message !== void 0) return { ok: false, message: confirmed.message };
      const confirmData = asRecord(confirmed.envelope?.data);
      const token = str(confirmData?.deleteConfirmationToken) || str(confirmData?.token);
      if (token === "") return { ok: false, message: `\u786E\u8BA4\u5220\u9664\u7684\u56DE\u5305\u91CC\u6CA1\u6709 deleteConfirmationToken\uFF1A${JSON.stringify(confirmData ?? {}).slice(0, 200)}` };
      const deleted = await deps.cli.call(["node", "delete", ...nodeArgs, "--update-id", input.updateId, "--delete-token", token, "--yes"], 12e4);
      if (deleted.message !== void 0) return { ok: false, message: deleted.message };
      const data = asRecord(deleted.envelope?.data);
      const ids = Array.isArray(data?.nodeIds) ? (data?.nodeIds).filter((id) => typeof id === "string") : input.nodeIds;
      return { ok: true, data: { deleted: ids } };
    },
    /** 画布删除：**CLI 没有这个命令**（canvas 只有 create/current/ls/use），只能回网页地址让用户自己删。 */
    async canvasDeleteHint(projectId) {
      const list = await this.canvases();
      const target = list.ok === true ? list.data?.items.find((item) => item.projectId === projectId) : void 0;
      return {
        ok: false,
        message: `\u5373\u68A6\u753B\u5E03 CLI \u6CA1\u6709\u5220\u9664\u753B\u5E03\u7684\u547D\u4EE4\uFF08\u53EA\u6709 create / current / ls / use\uFF09\uFF0C\u8FD9\u4E2A\u753B\u5E03\u5220\u4E0D\u4E86\u3002${target?.webUrl === void 0 ? "" : `\u8BF7\u5728\u7F51\u9875\u91CC\u5220\uFF1A${target.webUrl}`}`,
        ...target?.webUrl === void 0 ? {} : { data: { webUrl: target.webUrl } }
      };
    },
    /** 单独下载画布产物（跑完没下到、或事后想再下）。 */
    download(input) {
      return downloadResources(input.canvasId, input.resourceIds);
    }
  };
}
function collectResources(node, depth = 0) {
  const out = [];
  const walk = (value, d) => {
    if (d > 8 || value === null || value === void 0) return;
    if (Array.isArray(value)) {
      for (const item of value) walk(item, d + 1);
      return;
    }
    if (typeof value !== "object") return;
    const record = value;
    const id = str(record.resourceId);
    if (id !== "") {
      const credits = typeof record.creditsAmount === "number" ? record.creditsAmount : void 0;
      out.push({ resourceId: id, ...credits === void 0 ? {} : { credits } });
      return;
    }
    for (const child of Object.values(record)) walk(child, d + 1);
  };
  walk(node, depth);
  return out;
}
function pickCredits(node, depth = 0) {
  const KEYS = ["totalMaxCredits", "maxCredits", "creditsAmount", "credits", "totalCredits", "credit", "cost", "price", "estimatedCredits", "total"];
  if (depth > 6 || node === null || node === void 0) return void 0;
  if (typeof node === "object" && !Array.isArray(node)) {
    const record = node;
    for (const key of KEYS) {
      const value = record[key];
      if (typeof value === "number" && Number.isFinite(value)) return value;
      if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
    }
    for (const value of Object.values(record)) {
      const found = pickCredits(value, depth + 1);
      if (found !== void 0) return found;
    }
    return void 0;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = pickCredits(item, depth + 1);
      if (found !== void 0) return found;
    }
  }
  return void 0;
}
function firstNodeId(data) {
  if (data === void 0) return "";
  const nodes = data.nodes;
  if (Array.isArray(nodes)) {
    for (const node of nodes) {
      const record = asRecord(node);
      const id = str(record?.nodeId) || str(record?.node_id) || str(record?.id);
      if (id !== "") return id;
    }
  }
  return "";
}

// src/xyq/canvas/tools.ts
var ACTIONS = ["status", "canvases", "current", "nodes", "login", "create-canvas", "node-create", "node-quote", "node-run", "node-download", "node-delete", "canvas-delete"];
function ignoredKeys3(args, known) {
  return Object.keys(args ?? {}).filter((key) => !known.includes(key));
}
function canvasTools(service, deps = {}) {
  return [
    {
      name: "xyq_canvas",
      description: "\u5373\u68A6\u753B\u5E03\uFF1A\u53EA\u8BFB\u67E5\u753B\u5E03/\u8282\u70B9\uFF1B\u5199\u64CD\u4F5C\uFF08create/node/run/delete\uFF09\u5FC5\u987B confirm:true\u3002\u8BE6\u89C1 skill dafeiyu-xyq\u3002",
      parameters: {
        type: "object",
        properties: {
          action: { type: "string", enum: [...ACTIONS], description: "\u52A8\u4F5C" },
          canvasId: { type: "string" },
          type: { type: "string" },
          status: { type: "string" },
          query: { type: "string" },
          limit: { type: "number" },
          offset: { type: "number" },
          name: { type: "string" },
          model: { type: "string" },
          prompt: { type: "string" },
          count: { type: "number" },
          mode: { type: "string", enum: ["t2i", "i2i"], description: "t2i/i2i" },
          nodeIds: { type: "array", items: { type: "string" } },
          resourceIds: { type: "array", items: { type: "string" } },
          confirm: { type: "boolean" },
          force: { type: "boolean" }
        },
        required: ["action"]
      },
      output: { schema: { type: "string" }, render: (_args, value) => [{ type: "text", text: String(value) }] },
      timeoutMs: 24e4,
      async execute(args) {
        const action = typeof args.action === "string" ? args.action : "";
        if (!ACTIONS.includes(action)) {
          throw new Error(`action \u53EA\u80FD\u662F ${ACTIONS.join(" / ")}\uFF0C\u6536\u5230\u7684\u662F\u300C${String(args.action)}\u300D`);
        }
        const ignored = ignoredKeys3(args, ["action", "canvasId", "type", "status", "query", "limit", "offset", "name", "model", "prompt", "count", "mode", "nodeIds", "resourceIds", "confirm", "force"]);
        const tail = (text) => ignored.length === 0 ? text : `${text}
\uFF08\u5FFD\u7565\u672A\u77E5\u53C2\u6570\uFF1A${ignored.join(", ")}\uFF09`;
        if (action === "status") {
          const result2 = await service.status();
          if (result2.ok !== true || result2.data === void 0) throw new Error(result2.message ?? "\u67E5\u4E0D\u5230\u5373\u68A6\u753B\u5E03\u767B\u5F55\u6001");
          const data = result2.data;
          return tail(
            [
              `\u5373\u68A6\u753B\u5E03\uFF1A${data.loggedIn ? "\u5DF2\u767B\u5F55" : "\u672A\u767B\u5F55"}`,
              ...data.expiresAt === void 0 ? [] : [`\u51ED\u636E\u5230\u671F\uFF1A${data.expiresAt}`],
              ...data.version === void 0 ? [] : [`CLI \u7248\u672C\uFF1A${data.version}`],
              ...data.loggedIn ? [] : ['\u4E0B\u4E00\u6B65\uFF1A\u8C03 xyq_canvas({action:"login"}) \u62FF\u6388\u6743\u94FE\u63A5\u3002']
            ].join("\n")
          );
        }
        if (action === "canvases") {
          const result2 = await service.canvases();
          if (result2.ok !== true || result2.data === void 0) throw new Error(result2.message ?? "\u5217\u4E0D\u51FA\u753B\u5E03");
          const items = result2.data.items;
          if (items.length === 0) return tail("\u8FD9\u4E2A\u8D26\u53F7\u4E0B\u8FD8\u6CA1\u6709\u753B\u5E03\uFF080 \u4E2A\uFF09\u3002");
          return tail(
            [
              `\u753B\u5E03 ${items.length} \u4E2A${result2.data.hasMore ? "\uFF08\u8FD8\u6709\u66F4\u591A\uFF09" : ""}\uFF1A`,
              ...items.map((item) => `- ${item.name}\uFF5C${item.projectId}${item.webUrl === void 0 ? "" : `\uFF5C${item.webUrl}`}`)
            ].join("\n")
          );
        }
        if (action === "current") {
          const result2 = await service.current();
          if (result2.ok !== true) throw new Error(result2.message ?? "\u8BFB\u4E0D\u5230\u5F53\u524D\u753B\u5E03");
          if (result2.data === null || result2.data === void 0) return tail("\u5F53\u524D\u6CA1\u6709\u9009\u4E2D\u753B\u5E03\uFF08\u53EF\u5728\u7F51\u9875\u91CC\u9009\uFF0C\u6216 create \u65F6\u52A0 --use\uFF09\u3002");
          return tail(`\u5F53\u524D\u753B\u5E03\uFF1A${result2.data.name ?? "(\u672A\u547D\u540D)"}\uFF5C${result2.data.projectId ?? "(\u65E0 id)"}`);
        }
        if (action === "nodes") {
          const result2 = await service.nodes({
            ...typeof args.canvasId === "string" && args.canvasId !== "" ? { canvasId: args.canvasId } : {},
            ...typeof args.type === "string" && args.type !== "" ? { type: args.type } : {},
            ...typeof args.status === "string" && args.status !== "" ? { status: args.status } : {},
            ...typeof args.query === "string" && args.query !== "" ? { query: args.query } : {},
            ...typeof args.limit === "number" ? { limit: args.limit } : {},
            ...typeof args.offset === "number" ? { offset: args.offset } : {}
          });
          if (result2.ok !== true || result2.data === void 0) throw new Error(result2.message ?? "\u5217\u4E0D\u51FA\u8282\u70B9");
          const items = result2.data.items;
          if (items.length === 0) return tail("\u8BE5\u8303\u56F4\u5185\u6CA1\u6709\u8282\u70B9\uFF080 \u6761\uFF09\u3002");
          return tail(
            [
              `\u8282\u70B9 ${items.length} \u6761\uFF08offset ${result2.data.offset} / limit ${result2.data.limit}${result2.data.hasMore ? "\uFF0C\u8FD8\u6709\u66F4\u591A" : ""}\uFF09\uFF1A`,
              ...items.map((item) => `- ${item.title || "(\u65E0\u6807\u9898)"}\uFF5C${item.type}\uFF5C${item.status}\uFF5C${item.nodeId}`)
            ].join("\n")
          );
        }
        const cap = Math.max(0, Math.round(deps.maxCredits ?? 50));
        const needConfirm = () => args.confirm === true ? void 0 : `\u8FD9\u662F\u5199\u64CD\u4F5C\uFF08\u4F1A\u5728\u4F60\u8D26\u53F7\u91CC\u7559\u4E1C\u897F/\u53EF\u80FD\u6263\u79EF\u5206\uFF09\uFF0C\u5FC5\u987B\u663E\u5F0F\u4F20 confirm:true \u624D\u4F1A\u6267\u884C\uFF1B\u672C\u6B21\u6CA1\u505A\u4EFB\u4F55\u4E8B\u3002`;
        if (action === "create-canvas") {
          const blocked = needConfirm();
          if (blocked !== void 0) throw new Error(blocked);
          const name = typeof args.name === "string" ? args.name : "";
          const result2 = await service.createCanvas(name);
          if (result2.ok !== true || result2.data === void 0) throw new Error(result2.message ?? "\u5EFA\u753B\u5E03\u5931\u8D25");
          return tail(`\u5DF2\u5EFA\u753B\u5E03\uFF1A${result2.data.name}\uFF5CprojectId=${result2.data.projectId}\uFF08\u4E00\u6B21\u53EA\u5EFA 1 \u4E2A\uFF1B\u4E0D\u7528\u4E86\u53BB\u7F51\u9875\u91CC\u5220\uFF09`);
        }
        if (action === "node-create") {
          const blocked = needConfirm();
          if (blocked !== void 0) throw new Error(blocked);
          const canvasId = typeof args.canvasId === "string" ? args.canvasId : "";
          const model = typeof args.model === "string" ? args.model : "";
          const prompt = typeof args.prompt === "string" ? args.prompt : "";
          const result2 = await service.createImageNode({
            canvasId,
            model,
            prompt,
            ...typeof args.count === "number" ? { count: args.count } : {},
            ...args.mode === "i2i" ? { mode: "i2i" } : { mode: "t2i" }
          });
          if (result2.ok !== true || result2.data === void 0) throw new Error(result2.message ?? "\u5EFA\u8282\u70B9\u5931\u8D25");
          return tail(`\u5DF2\u5EFA\u56FE\u7247\u8282\u70B9\uFF1AnodeId=${result2.data.nodeId}\uFF08\u8FD8\u6CA1\u8DD1\uFF0C\u4E0D\u6263\u79EF\u5206\uFF09\u3002\u4E0B\u4E00\u6B65\uFF1Axyq_canvas({action:"node-quote", canvasId:"${canvasId}", nodeIds:["${result2.data.nodeId}"]})`);
        }
        if (action === "node-quote") {
          const canvasId = typeof args.canvasId === "string" ? args.canvasId : "";
          const nodeIds = Array.isArray(args.nodeIds) ? args.nodeIds.filter((v) => typeof v === "string" && v !== "") : [];
          const result2 = await service.quote({ canvasId, nodeIds });
          if (result2.ok !== true || result2.data === void 0) throw new Error(result2.message ?? "\u62A5\u4EF7\u5931\u8D25");
          const over = result2.data.credits > cap;
          const lines2 = [
            `\u9884\u8BA1\u6D88\u8017\uFF1A${result2.data.credits} \u79EF\u5206\uFF08\u672C\u6B21\u4E0A\u9650 ${cap}\uFF09${over ? " \u2014 \u8D85\u8FC7\u4E0A\u9650\uFF0C\u4E0D\u80FD\u8DD1" : ""}`,
            over ? "\u8981\u8DD1\uFF1A\u5148\u8C03\u8BBE\u7F6E\u9875\u628A\u300C\u753B\u5E03\u79EF\u5206\u4E0A\u9650\u300D\u8C03\u9AD8\uFF0C\u6216\u6362\u4FBF\u5B9C\u6A21\u578B/\u51CF\u5F20\u6570\u3002" : '\u8981\u8DD1\uFF1Axyq_canvas({action:"node-run", confirm:true, canvasId, nodeIds})'
          ];
          return tail(lines2.join("\n"));
        }
        if (action === "node-run") {
          const blocked = needConfirm();
          if (blocked !== void 0) throw new Error(blocked);
          const canvasId = typeof args.canvasId === "string" ? args.canvasId : "";
          const nodeIds = Array.isArray(args.nodeIds) ? args.nodeIds.filter((v) => typeof v === "string" && v !== "") : [];
          if (nodeIds.length === 0) throw new Error("node-run \u9700\u8981 nodeIds\uFF08\u5148\u7528 node-create \u5EFA\u8282\u70B9\uFF09");
          const quote = await service.quote({ canvasId, nodeIds });
          if (quote.ok !== true || quote.data === void 0) throw new Error(quote.message ?? "\u62A5\u4EF7\u5931\u8D25\uFF0C\u4E0D\u6562\u8DD1");
          if (quote.data.credits > cap) {
            throw new Error(`\u9884\u8BA1\u8981 ${quote.data.credits} \u79EF\u5206\uFF0C\u8D85\u8FC7\u8BBE\u7F6E\u4E0A\u9650 ${cap}\uFF0C\u5DF2\u62D2\u7EDD\u6267\u884C\uFF08\u6CA1\u6709\u6263\u8D39\uFF09\u3002\u8C03\u9AD8\u4E0A\u9650\u6216\u6362\u4FBF\u5B9C\u6A21\u578B\u518D\u6765\u3002`);
          }
          const confirmed = await service.confirm({ canvasId, nodeIds, ceiling: cap });
          if (confirmed.ok !== true || confirmed.data === void 0) throw new Error(confirmed.message ?? "\u6279\u51C6\u5931\u8D25");
          const ran = await service.run({ canvasId, nodeIds, token: confirmed.data.token });
          if (ran.ok !== true || ran.data === void 0) throw new Error(ran.message ?? "\u8FD0\u884C\u5931\u8D25");
          return tail(
            [
              `\u5DF2\u8DD1\u5B8C\uFF0C\u5B9E\u6263\u79EF\u5206\uFF1A${ran.data.credits ?? "\u672A\u77E5"}\uFF08\u9884\u8BA1 ${quote.data.credits}\uFF0C\u4E0A\u9650 ${cap}\uFF09`,
              `\u4EA7\u7269 ${ran.data.artifacts.length} \u4E2A\uFF1A`,
              ...ran.data.artifacts.map((file) => `- ${file}`)
            ].join("\n")
          );
        }
        if (action === "node-download") {
          const canvasId = typeof args.canvasId === "string" ? args.canvasId : "";
          const resourceIds = Array.isArray(args.resourceIds) ? args.resourceIds.filter((value) => typeof value === "string" && value !== "") : [];
          const result2 = await service.download({ canvasId, resourceIds });
          if (result2.ok !== true || result2.data === void 0) throw new Error(result2.message ?? "\u4E0B\u8F7D\u5931\u8D25");
          return tail([`\u5DF2\u4E0B\u8F7D ${result2.data.paths.length} \u4E2A\uFF1A`, ...result2.data.paths.map((file) => `- ${file}`)].join("\n"));
        }
        if (action === "node-delete") {
          const canvasId = typeof args.canvasId === "string" ? args.canvasId : "";
          const nodeIds = Array.isArray(args.nodeIds) ? args.nodeIds.filter((v) => typeof v === "string" && v !== "") : [];
          if (nodeIds.length === 0) throw new Error("node-delete \u9700\u8981 nodeIds");
          const preview = await service.previewNodeDeletion({ canvasId, nodeIds });
          if (preview.ok !== true || preview.data === void 0) throw new Error(preview.message ?? "\u62FF\u4E0D\u5230\u5220\u9664\u6E05\u5355\uFF0C\u5DF2\u4E2D\u6B62");
          const list = preview.data.nodes.map((node) => `- ${node.title}\uFF5C${node.type}\uFF5C${node.nodeId}\uFF08\u5B50\u8282\u70B9 ${node.childCount}\uFF09`);
          const totals = Object.entries(preview.data.totals).map(([key, value]) => `${key}=${value}`).join(" ");
          if (args.confirm !== true) {
            return tail(
              [
                `\u5C06\u8981\u5220\u9664 ${preview.data.nodes.length} \u4E2A\u8282\u70B9\uFF08**\u4E0D\u53EF\u9006**\uFF0C\u672C\u6B21\u4EC0\u4E48\u90FD\u6CA1\u5220\uFF09\uFF1A`,
                ...list,
                ...totals === "" ? [] : [`\u5408\u8BA1\uFF1A${totals}`],
                "\u786E\u8BA4\u8981\u5220\u5C31\u518D\u8C03\u4E00\u6B21\u5E76\u4F20 confirm:true\u3002"
              ].join("\n")
            );
          }
          const deleted = await service.deleteNodes({ canvasId, nodeIds, updateId: preview.data.updateId });
          if (deleted.ok !== true || deleted.data === void 0) throw new Error(deleted.message ?? "\u5220\u9664\u5931\u8D25");
          return tail([`\u5DF2\u5220\u9664 ${deleted.data.deleted.length} \u4E2A\u8282\u70B9\uFF08\u4E0D\u53EF\u9006\uFF09\uFF1A`, ...deleted.data.deleted.map((id) => `- ${id}`)].join("\n"));
        }
        if (action === "canvas-delete") {
          if (args.confirm !== true) {
            return tail("\u5220\u9664\u753B\u5E03\u662F\u4E0D\u53EF\u9006\u7684\u5199\u64CD\u4F5C\uFF1A\u8BF7\u5148\u786E\u8BA4\u8981\u5220\u54EA\u4E2A\uFF08\u5BF9\u4E00\u4E0B projectId\uFF09\uFF0C\u518D\u8C03\u4E00\u6B21\u5E76\u4F20 confirm:true\u3002");
          }
          const canvasId = typeof args.canvasId === "string" ? args.canvasId : "";
          const hint = await service.canvasDeleteHint(canvasId);
          return tail(hint.message ?? "\u753B\u5E03\u5220\u9664\u5931\u8D25");
        }
        const result = await service.login();
        if (result.loggedIn) return tail("\u5373\u68A6\u753B\u5E03\u5DF2\u767B\u5F55\uFF08\u51ED\u636E\u5DF2\u843D\u76D8\uFF09\u3002");
        const lines = [result.message ?? "\u5373\u68A6\u753B\u5E03\u6388\u6743\u6CA1\u5B8C\u6210\u3002"];
        if (result.link !== void 0 && result.link !== "") lines.push(`\u6388\u6743\u94FE\u63A5\uFF1A${result.link}`);
        return tail(lines.join("\n"));
      }
    }
  ];
}

// src/xyq/tripo/service.ts
import path19 from "node:path";

// src/xyq/tripo/cli.ts
import fs13 from "node:fs";
import path18 from "node:path";
var TRIPO_INSTALL_HINT = "npm i -g tripo-cli\uFF08\u9700\u8981 Node.js \u2265 20\uFF09\uFF1B\u88C5\u597D\u540E\u8FD0\u884C tripo login --region cn \u6388\u6743";
var TRIPO_LOGIN_HINT = "\u5728\u7EC8\u7AEF\u8DD1 tripo login --region cn\uFF08\u56FD\u5185\u7AD9 developers.tripo3d.com\uFF1B\u6D77\u5916\u7AD9\u7528 --region ov\uFF09\uFF0C\u6D4F\u89C8\u5668\u91CC\u6838\u5BF9\u9A8C\u8BC1\u7801\u5E76\u70B9\u300C\u6388\u6743\u300D";
function locateTripoCli(deps = {}) {
  const env = deps.env ?? process.env;
  const platform = deps.platform ?? process.platform;
  const exists = deps.exists ?? ((file) => {
    try {
      return fs13.statSync(file).isFile();
    } catch {
      return false;
    }
  });
  const names = platform === "win32" ? ["tripo.cmd", "tripo.exe", "tripo.ps1", "tripo"] : ["tripo"];
  const candidates = [];
  const fromEnv = (env.TRIPO_CLI_PATH ?? "").trim();
  if (fromEnv !== "") candidates.push(fromEnv);
  for (const dir of String(env.PATH ?? env.Path ?? "").split(path18.delimiter)) {
    const one = dir.trim().replace(/^"|"$/g, "");
    if (one === "") continue;
    for (const name of names) candidates.push(path18.join(one, name));
  }
  for (const candidate of candidates) {
    if (candidate !== "" && exists(candidate)) return candidate;
  }
  return void 0;
}
function exitCodeReason(code) {
  switch (code) {
    case 0:
      return "\u6210\u529F";
    case 2:
      return "\u7528\u6CD5\u6216\u53C2\u6570\u9519\u8BEF";
    case 3:
      return "\u8BA4\u8BC1\u9519\u8BEF\uFF08\u672A\u767B\u5F55\u6216 Key \u65E0\u6548\uFF09";
    case 4:
      return "\u79EF\u5206\u4E0D\u8DB3";
    case 5:
      return "\u5185\u5BB9\u5B89\u5168\u7B56\u7565\u62D2\u7EDD";
    case 6:
      return "\u4EFB\u52A1\u5931\u8D25\uFF08\u51BB\u7ED3\u79EF\u5206\u5DF2\u9000\u56DE\uFF09\u6216\u7B49\u5F85\u8D85\u65F6\uFF08\u4EFB\u52A1\u53EF\u80FD\u4ECD\u5728\u8DD1\uFF09";
    case 7:
      return "\u7F51\u7EDC\u9519\u8BEF";
    case 8:
      return "\u8D44\u6E90\u4E0D\u5B58\u5728\uFF08\u4EFB\u52A1 id \u4E0D\u5BF9\uFF0C\u6216\u4EA7\u7269\u5DF2\u8FC7 7 \u5929\u4FDD\u7559\u671F\uFF09";
    case 9:
      return "\u89E6\u53D1\u9650\u6D41\uFF08\u5E94\u9000\u907F\u540E\u91CD\u8BD5\uFF09";
    default:
      return "\u610F\u5916\u6216\u5185\u90E8\u9519\u8BEF";
  }
}
function lastJsonLine(stdout) {
  const lines = String(stdout ?? "").split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = (lines[i] ?? "").trim();
    if (line.startsWith("{") || line.startsWith("[")) {
      try {
        const parsed = JSON.parse(line);
        if (parsed !== null && typeof parsed === "object") return parsed;
      } catch {
      }
    }
  }
  return void 0;
}
async function runTripo(run, cliPath, args, options = {}) {
  return await run([cliPath, ...args], {
    env: { TRIPO_NO_UPDATE_CHECK: "1", ...options.env ?? {} },
    timeoutMs: options.timeoutMs ?? 6e5
  });
}

// src/xyq/tripo/service.ts
var MEDIA_EXT2 = /\.(glb|gltf|fbx|obj|usdz|stl|3mf|splat|ply|png|jpe?g|webp)$/i;
function collectFiles(node, acc = [], depth = 0) {
  if (depth > 8 || node === null || node === void 0) return acc;
  if (typeof node === "string") {
    if (MEDIA_EXT2.test(node) && !acc.includes(node)) acc.push(node);
    return acc;
  }
  if (Array.isArray(node)) {
    for (const item of node) collectFiles(item, acc, depth + 1);
    return acc;
  }
  if (typeof node === "object") {
    for (const value of Object.values(node)) collectFiles(value, acc, depth + 1);
  }
  return acc;
}
function pickString(node, keys, depth = 0) {
  if (depth > 6 || node === null || typeof node !== "object") return void 0;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = pickString(item, keys, depth + 1);
      if (found !== void 0) return found;
    }
    return void 0;
  }
  const record = node;
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  for (const value of Object.values(record)) {
    if (value !== null && typeof value === "object") {
      const found = pickString(value, keys, depth + 1);
      if (found !== void 0) return found;
    }
  }
  return void 0;
}
function createTripoService(deps) {
  const locate = deps.locate ?? (() => locateTripoCli());
  const outDir = deps.outDir ?? path19.join(process.env.USERPROFILE ?? process.env.HOME ?? ".", ".dsh", "storages", "dsh-remote-dafeiyu", "tripo-output");
  const generateTimeoutMs = deps.generateTimeoutMs ?? 20 * 6e4;
  const absolute = (file) => path19.isAbsolute(file) ? file : path19.resolve(file);
  async function call(args, timeoutMs) {
    const cli = locate();
    if (cli === void 0) return { ok: false, message: `\u6CA1\u627E\u5230 tripo \u547D\u4EE4\u3002\u5B89\u88C5\uFF1A${TRIPO_INSTALL_HINT}` };
    const result = await runTripo(deps.run, cli, args, { timeoutMs });
    const json3 = lastJsonLine(result.stdout) ?? lastJsonLine(result.stderr);
    if (result.code !== 0 || result.timedOut) {
      const code = result.timedOut ? "\u8D85\u65F6" : exitCodeReason(result.code);
      const detail = (json3 !== void 0 && typeof json3.error === "string" ? json3.error : "") || (json3 !== void 0 && typeof json3.suggestion === "string" ? json3.suggestion : "") || (result.stderr || result.stdout).trim().split(/\r?\n/).slice(-3).join(" ").slice(0, 300);
      const login = result.code === 3 ? `\u3002\u4E0B\u4E00\u6B65\uFF1A${TRIPO_LOGIN_HINT}` : "";
      return { ok: false, message: `Tripo \u547D\u4EE4\u5931\u8D25\uFF08${code}\uFF09\uFF1A${detail}${login}`, raw: json3 ?? void 0 };
    }
    const files = collectFiles(json3 ?? {}).map(absolute);
    const taskId = pickString(json3, ["task_id", "taskId", "id"]);
    const preview = pickString(json3, ["preview_image", "previewImage", "preview"]);
    return {
      ok: true,
      files,
      ...taskId === void 0 ? {} : { taskId },
      ...preview === void 0 ? {} : { previewImage: absolute(preview) },
      ...json3 === void 0 ? {} : { raw: json3 }
    };
  }
  function commonArgs(input) {
    const out = path19.isAbsolute(outDir) ? outDir : path19.resolve(outDir);
    const params = (input.params ?? []).map((row) => `--param ${row.key}=${row.value}`);
    return [
      ...input.model === void 0 || input.model.trim() === "" ? [] : ["--model", input.model.trim()],
      ...input.then === void 0 || input.then.trim() === "" ? [] : ["--then", input.then.trim()],
      ...input.preset === void 0 || input.preset.trim() === "" ? [] : ["--for", input.preset.trim()],
      ...params,
      "--json",
      "--no-open",
      "--yes",
      "-o",
      out
    ];
  }
  return {
    id: "tripo",
    label: "Tripo 3D",
    async probe() {
      const cli = locate();
      if (cli === void 0) {
        return { id: "tripo", label: "Tripo 3D", available: false, reason: "\u6CA1\u5B89\u88C5 tripo \u547D\u4EE4", hint: TRIPO_INSTALL_HINT };
      }
      return { id: "tripo", label: "Tripo 3D", available: true, cliPath: cli };
    },
    /** 自愈：CLI 在不在 → 登录态在不在。**不偷偷装、不偷偷起授权**，除非调用方显式要求。 */
    async preflight(options) {
      const notes = [];
      let cli = locate();
      if (cli === void 0) {
        if (options.autoInstall !== true) {
          return { ok: false, message: `Tripo 3D \u901A\u9053\u4E0D\u53EF\u7528\uFF1A\u6CA1\u5B89\u88C5 tripo \u547D\u4EE4\u3002\u5B89\u88C5\uFF1A${TRIPO_INSTALL_HINT}\uFF08\u518D\u8C03\u4E00\u6B21\u5E76\u4F20 autoInstall:true \u53EF\u81EA\u52A8\u88C5\uFF09` };
        }
        const install = await deps.run(["npm", "i", "-g", "tripo-cli"], { env: {}, timeoutMs: 3e5 });
        if (install.code !== 0) return { ok: false, message: `\u81EA\u52A8\u5B89\u88C5 tripo-cli \u5931\u8D25\uFF08exit ${install.code}\uFF09\uFF1A${(install.stderr || "").slice(-200)}` };
        notes.push("\u5DF2\u5B89\u88C5 tripo-cli");
        cli = locate();
        if (cli === void 0) return { ok: false, message: "\u88C5\u5B8C\u4ECD\u627E\u4E0D\u5230 tripo \u547D\u4EE4\uFF08PATH \u53EF\u80FD\u9700\u8981\u91CD\u5F00\u7EC8\u7AEF\uFF09" };
      }
      const who = await runTripo(deps.run, cli, ["whoami", "--json"], { timeoutMs: 6e4 });
      if (who.code === 3) {
        return { ok: false, message: `Tripo \u672A\u767B\u5F55\u3002\u4E0B\u4E00\u6B65\uFF1A${TRIPO_LOGIN_HINT}`, needsUser: true };
      }
      if (who.code !== 0) {
        return { ok: false, message: `Tripo \u767B\u5F55\u6001\u68C0\u67E5\u5931\u8D25\uFF08exit ${who.code}\uFF09\uFF1A${(who.stderr || "").trim().slice(-200)}` };
      }
      return { ok: true, notes };
    },
    async generateModel(input) {
      const dry = input.dryRun === true ? ["--dry-run"] : [];
      const base = commonArgs(input);
      const images = (input.images ?? []).map((one) => one.trim()).filter((one) => one !== "");
      if (images.length > 0) {
        return await call(["make", ...images, ...dry, ...base], generateTimeoutMs);
      }
      if (input.prompt.trim() === "") return { ok: false, message: "\u63D0\u793A\u8BCD\u4E0D\u80FD\u4E3A\u7A7A\uFF08\u56FE\u751F 3D \u5219\u81F3\u5C11\u8981\u4E00\u5F20\u53C2\u8003\u56FE\uFF09" };
      return await call(["make", input.prompt, ...dry, ...base], generateTimeoutMs);
    },
    async process(input) {
      const step = input.step.trim();
      if (step === "") return { ok: false, message: "step \u4E0D\u80FD\u4E3A\u7A7A\uFF08texture / rig / animate / decimate / convert / segment\uFF09" };
      const out = path19.isAbsolute(input.outDir ?? outDir) ? input.outDir ?? outDir : path19.resolve(input.outDir ?? outDir);
      const params = (input.params ?? []).map((row) => `--param ${row.key}=${row.value}`);
      const group = step === "rig" || step === "animate" || step === "retarget" ? "anim" : step === "decimate" || step === "uv" || step === "complete" || step === "segment" ? "mesh" : "model";
      return await call([group, step, input.input, ...params, "--json", "--no-open", "--yes", "-o", out], generateTimeoutMs);
    },
    async task(id, options = {}) {
      return await call(
        ["task", "get", id, ...options.download === true ? ["--download", "-o", path19.resolve(options.outDir ?? outDir)] : [], "--json", "--no-open"],
        3e5
      );
    },
    async balance() {
      const cli = locate();
      if (cli === void 0) return { ok: false, message: `\u6CA1\u627E\u5230 tripo \u547D\u4EE4\u3002\u5B89\u88C5\uFF1A${TRIPO_INSTALL_HINT}` };
      const result = await runTripo(deps.run, cli, ["balance", "--json"], { timeoutMs: 6e4 });
      const json3 = lastJsonLine(result.stdout) ?? lastJsonLine(result.stderr);
      if (result.code !== 0) {
        return { ok: false, message: `\u67E5\u8BE2\u4F59\u989D\u5931\u8D25\uFF08${exitCodeReason(result.code)}\uFF09\uFF1A${json3 !== void 0 && typeof json3.error === "string" ? json3.error : (result.stderr || "").slice(-200)}` };
      }
      const total = pickString(json3, ["balance", "total", "credit", "credits"]);
      return total === void 0 ? { ok: true } : { ok: true, totalRemain: total };
    }
  };
}
function defaultTripoOutDir(dshHome) {
  return path19.join(dshHome, "storages", "dsh-remote-dafeiyu", "tripo-output");
}

// src/xyq/tripo/tools.ts
var OUT = {
  schema: { type: "string" },
  render: (_args, value) => [{ type: "text", text: String(value) }]
};
function resultText2(title, result) {
  if (!result.ok) return `${title}\u5931\u8D25\uFF1A${result.message ?? "\u672A\u77E5\u539F\u56E0"}`;
  const out = [title + "\u5B8C\u6210"];
  const files = result.files ?? [];
  if (files.length > 0) {
    out.push(`${files.length} \u4E2A\u6587\u4EF6\uFF1A`);
    for (const file of files) out.push("- " + file);
  }
  if (result.previewImage !== void 0) out.push("\u9884\u89C8\u56FE\uFF1A" + result.previewImage);
  if (result.taskId !== void 0) out.push("\u4EFB\u52A1\uFF1A" + result.taskId + "\uFF08\u53EF\u5582 tripo_task \u67E5\u72B6\u6001\uFF0C@last \u4E5F\u53EF\uFF09");
  return out.join("\n");
}
function paramList(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const row of raw) {
    if (typeof row === "string") {
      const at = row.indexOf("=");
      if (at > 0) out.push({ key: row.slice(0, at).trim(), value: row.slice(at + 1).trim() });
      continue;
    }
    if (row !== null && typeof row === "object") {
      const record = row;
      const key = typeof record.key === "string" ? record.key.trim() : "";
      const value = record.value === void 0 ? "" : String(record.value);
      if (key !== "") out.push({ key, value });
    }
  }
  return out;
}
function str2(value) {
  return typeof value === "string" ? value.trim() : "";
}
function toInput(args, dryRun) {
  const images = Array.isArray(args.images) ? args.images.map((one) => String(one).trim()).filter((one) => one !== "") : [];
  return {
    prompt: str2(args.prompt),
    ...images.length === 0 ? {} : { images },
    ...str2(args.model) === "" ? {} : { model: str2(args.model) },
    ...str2(args.then) === "" ? {} : { then: str2(args.then) },
    ...str2(args.preset) === "" ? {} : { preset: str2(args.preset) },
    ...str2(args.outDir) === "" ? {} : { outDir: str2(args.outDir) },
    params: paramList(args.params),
    dryRun: dryRun || args.dryRun === true
  };
}
function tripoTools(deps = {}) {
  const channelOf2 = () => {
    if (deps.channel === void 0) throw new Error("Tripo 3D \u901A\u9053\u6CA1\u63A5\u4E0A\uFF08\u63D2\u4EF6\u542F\u52A8\u65F6\u6CA1\u6302\u5230 tripo \u670D\u52A1\uFF09");
    return deps.channel;
  };
  const ensureReady = async (channel) => {
    const state = await channel.preflight?.({ autoInstall: false, autoLogin: false });
    if (state !== void 0 && state.ok !== true) throw new Error(state.message);
  };
  const generationParams = {
    prompt: { type: "string", description: "\u60F3\u8981\u7684\u4E1C\u897F\uFF08\u4E2D\u6587\u5373\u53EF\uFF09\u3002\u56FE\u751F 3D \u65F6\u4E5F\u53EF\u4EE5\u53EA\u586B images\u3002" },
    images: { type: "array", items: { type: "string" }, description: "\u53C2\u8003\u56FE\u672C\u5730\u8DEF\u5F84\uFF08\u7ED9\u4E86\u5C31\u8D70\u56FE\u751F 3D\uFF09\u3002\u76EE\u524D\u53EA\u7528\u7B2C\u4E00\u5F20\u3002" },
    model: { type: "string", description: "\u6A21\u578B\u522B\u540D\uFF1AP2\uFF08\u9ED8\u8BA4\uFF09/ H3.5 / H3.1 / P1\uFF1B\u539F\u6837\u4EA4\u7ED9 CLI \u7684 --model\u3002" },
    then: { type: "string", description: "\u540E\u5904\u7406\u94FE\uFF0C\u4F8B\u5982 texture,rig,convert:fbx\uFF08\u5BF9\u5E94 --then\uFF09\u3002" },
    preset: { type: "string", description: "\u573A\u666F\u9884\u8BBE\uFF1Agame-mobile / game-pc / film / print / ar-web / anim / toy\u3002" },
    params: { type: "array", items: { type: "string" }, description: "\u989D\u5916 API \u53C2\u6570\uFF0C\u5199\u6CD5 key=value\uFF08\u4F8B\u5982 pbr=true\u3001quad=true\uFF09\uFF1B\u53EF\u4F20\u591A\u6761\u3002" },
    dryRun: { type: "boolean", description: "\u53EA\u505A\u8BA1\u5212\u4E0D\u6263\u79EF\u5206\uFF08--dry-run\uFF09\u3002\u5148\u7528\u5B83\u770B\u8981\u8DD1\u4EC0\u4E48\u3002" },
    outDir: { type: "string", description: "\u4EA7\u7269\u76EE\u5F55\uFF08\u7EDD\u5BF9\u8DEF\u5F84\uFF09\uFF1B\u4E0D\u7ED9\u5C31\u843D\u63D2\u4EF6\u7684 tripo-output \u76EE\u5F55\u3002" }
  };
  return [
    {
      name: "tripo_plan",
      description: "\u5148\u7528 dry-run \u770B\u8BA1\u5212\uFF1A\u7ED9\u540C\u6837\u7684 prompt/images/model\uFF0C\u8FD4\u56DE CLI \u6253\u7B97\u7528\u4EC0\u4E48\u6A21\u578B\u3001\u8DD1\u54EA\u4E9B\u6B65\u9AA4\uFF0C**\u4E0D\u6263\u79EF\u5206**\u3002\u6B63\u5F0F\u751F\u6210\u524D\u5EFA\u8BAE\u5148\u8C03\u5B83\u4E00\u6B21\u3002",
      parameters: { type: "object", properties: generationParams, required: ["prompt"] },
      output: OUT,
      timeoutMs: 12e4,
      async execute(args) {
        const input = args ?? {};
        const channel = channelOf2();
        await ensureReady(channel);
        const result = await channel.generateModel(toInput(input, true));
        if (!result.ok) throw new Error(result.message ?? "\u8BA1\u5212\u5931\u8D25");
        return "\u8BA1\u5212\uFF08\u672A\u6263\u79EF\u5206\uFF09\uFF1A\n" + JSON.stringify(result.raw ?? {}, null, 2).slice(0, 4e3);
      }
    },
    {
      name: "tripo_text_to_3d",
      description: "\u4E00\u53E5\u8BDD\u751F\u6210 3D \u6A21\u578B\uFF08\u6587\u751F 3D\uFF09\uFF1A\u9ED8\u8BA4 P2 \u6A21\u578B\u5E26\u8D34\u56FE\uFF0C\u4EA7\u7269\u9ED8\u8BA4 GLB \u843D\u76D8\uFF0C\u8FD4\u56DE\u672C\u5730\u7EDD\u5BF9\u8DEF\u5F84\u3002\u8017\u65F6\u901A\u5E38 3~6 \u5206\u949F\u3001\u6309\u6B21\u6263\u79EF\u5206\u3002",
      parameters: { type: "object", properties: generationParams, required: ["prompt"] },
      output: OUT,
      timeoutMs: 15e5,
      async execute(args) {
        const input = args ?? {};
        if (str2(input.prompt) === "") throw new Error("prompt \u4E0D\u80FD\u4E3A\u7A7A");
        const channel = channelOf2();
        await ensureReady(channel);
        return resultText2("\u751F\u6210 3D \u6A21\u578B", await channel.generateModel(toInput(input, false)));
      }
    },
    {
      name: "tripo_image_to_3d",
      description: "\u62FF\u4E00\u5F20\u56FE\u7247\u751F\u6210 3D \u6A21\u578B\uFF08\u56FE\u751F 3D\uFF09\uFF1Aimages \u4F20\u672C\u5730\u56FE\u7247\u7EDD\u5BF9\u8DEF\u5F84\uFF08\u53EA\u7528\u7B2C\u4E00\u5F20\uFF09\u3002\u4EA7\u7269 GLB \u843D\u76D8\u5E76\u56DE\u7EDD\u5BF9\u8DEF\u5F84\u3002",
      parameters: { type: "object", properties: generationParams, required: ["images"] },
      output: OUT,
      timeoutMs: 15e5,
      async execute(args) {
        const input = args ?? {};
        const images = Array.isArray(input.images) ? input.images.map((one) => String(one)) : [];
        if (images.length === 0) throw new Error("images \u81F3\u5C11\u7ED9\u4E00\u5F20\u672C\u5730\u56FE\u7247\u8DEF\u5F84");
        const channel = channelOf2();
        await ensureReady(channel);
        return resultText2("\u56FE\u751F 3D", await channel.generateModel(toInput(input, false)));
      }
    },
    {
      name: "tripo_process",
      description: "\u5BF9\u5DF2\u6709\u6A21\u578B\u518D\u52A0\u5DE5\u4E00\u6B65\uFF1Astep=texture\uFF08AI \u8D34\u56FE\uFF09/ rig\uFF08\u7ED1\u9AA8\uFF09/ animate\uFF08\u52A8\u753B\uFF09/ decimate\uFF08\u51CF\u9762\uFF09/ convert\uFF08\u8F6C\u683C\u5F0F\uFF09/ segment\uFF08\u90E8\u4EF6\u62C6\u5206\uFF09/ uv\uFF08\u5C55 UV\uFF09\u3002input \u4F20\u672C\u5730 GLB \u8DEF\u5F84\u6216\u4EFB\u52A1 id\uFF08\u53EF\u7528 @last / @name\uFF09\u3002",
      parameters: {
        type: "object",
        properties: {
          step: { type: "string", enum: ["texture", "rig", "animate", "decimate", "convert", "segment", "uv"] },
          input: { type: "string", description: "\u672C\u5730\u6A21\u578B\u8DEF\u5F84\u6216\u4EFB\u52A1 id\uFF08@last / @name \u90FD\u884C\uFF09\u3002" },
          params: { type: "array", items: { type: "string" }, description: "\u989D\u5916\u53C2\u6570 key=value\uFF0C\u4F8B\u5982 format=fbx\u3001face_limit=5000\u3002" },
          outDir: { type: "string", description: "\u4EA7\u7269\u76EE\u5F55\uFF08\u7EDD\u5BF9\u8DEF\u5F84\uFF09\u3002" }
        },
        required: ["step", "input"]
      },
      output: OUT,
      timeoutMs: 15e5,
      async execute(args) {
        const input = args ?? {};
        const channel = channelOf2();
        await ensureReady(channel);
        return resultText2("3D \u540E\u5904\u7406\uFF08" + str2(input.step) + "\uFF09", await channel.process({
          step: str2(input.step),
          input: str2(input.input),
          params: paramList(input.params),
          ...str2(input.outDir) === "" ? {} : { outDir: str2(input.outDir) }
        }));
      }
    },
    {
      name: "tripo_task",
      description: "\u67E5\u4E00\u4E2A 3D \u4EFB\u52A1\u7684\u72B6\u6001\uFF1A\u4F20\u4EFB\u52A1 id \u6216 @last / @name\uFF1Bdownload:true \u65F6\u628A\u4EA7\u7269\u4E0B\u8F7D\u56DE\u6765\u5E76\u56DE\u672C\u5730\u7EDD\u5BF9\u8DEF\u5F84\u3002",
      parameters: {
        type: "object",
        properties: {
          id: { type: "string", description: "\u4EFB\u52A1 id\uFF0C\u6216 @last / @name\u3002" },
          download: { type: "boolean", description: "\u4E3A true \u65F6\u4E0B\u8F7D\u4EA7\u7269\u5230\u672C\u5730\u3002" },
          outDir: { type: "string", description: "\u4E0B\u8F7D\u76EE\u5F55\uFF08\u7EDD\u5BF9\u8DEF\u5F84\uFF09\u3002" }
        },
        required: ["id"]
      },
      output: OUT,
      timeoutMs: 6e5,
      async execute(args) {
        const input = args ?? {};
        const channel = channelOf2();
        const result = await channel.task(str2(input.id), {
          download: input.download === true,
          ...str2(input.outDir) === "" ? {} : { outDir: str2(input.outDir) }
        });
        if (!result.ok) throw new Error(result.message ?? "\u67E5\u8BE2\u5931\u8D25");
        return "\u4EFB\u52A1\u72B6\u6001\uFF1A\n" + JSON.stringify(result.raw ?? {}, null, 2).slice(0, 4e3);
      }
    },
    {
      name: "tripo_balance",
      description: "\u67E5 Tripo \u8D26\u53F7\u5269\u4F59\u79EF\u5206\uFF08\u4E0D\u6263\u79EF\u5206\uFF09\u3002\u751F\u6210\u524D\u60F3\u77E5\u9053\u591F\u4E0D\u591F\u5C31\u7528\u5B83\u3002",
      parameters: { type: "object", properties: {} },
      output: OUT,
      timeoutMs: 6e4,
      async execute() {
        const result = await channelOf2().balance();
        if (!result.ok) throw new Error(result.message ?? "\u67E5\u8BE2\u4F59\u989D\u5931\u8D25");
        return result.totalRemain === void 0 ? "Tripo \u4F59\u989D\u67E5\u8BE2\u6210\u529F\uFF08\u8FD4\u56DE\u91CC\u6CA1\u5E26\u6570\u503C\uFF09" : "Tripo \u5269\u4F59\u79EF\u5206\uFF1A" + result.totalRemain;
      }
    }
  ];
}

// src/xyq/openbone/service.ts
import fs15 from "node:fs";
import path21 from "node:path";

// src/xyq/openbone/cli.ts
import fs14 from "node:fs";
import path20 from "node:path";
var OPENBONE_INSTALL_HINT = "npm i -g @openbone/cli\uFF08\u9700\u8981 Node.js \u2265 20\uFF09";
function locateOpenBoneCli(deps = {}) {
  const env = deps.env ?? process.env;
  const platform = deps.platform ?? process.platform;
  const exists = deps.exists ?? ((file) => {
    try {
      return fs14.statSync(file).isFile();
    } catch {
      return false;
    }
  });
  const names = platform === "win32" ? ["openbone.cmd", "openbone.exe", "openbone.ps1", "openbone"] : ["openbone"];
  const candidates = [];
  const fromEnv = (env.OPENBONE_CLI_PATH ?? "").trim();
  if (fromEnv !== "") candidates.push(fromEnv);
  for (const dir of String(env.PATH ?? env.Path ?? "").split(path20.delimiter)) {
    const one = dir.trim().replace(/^"|"$/g, "");
    if (one === "") continue;
    for (const name of names) candidates.push(path20.join(one, name));
  }
  for (const candidate of candidates) {
    if (candidate !== "" && exists(candidate)) return candidate;
  }
  return void 0;
}
async function runOpenBone(run, cliPath, args, options = {}) {
  return await run([cliPath, ...args], {
    env: { NO_COLOR: "1", ...options.env ?? {} },
    timeoutMs: options.timeoutMs ?? 3e5
  });
}
function wrotePaths(stdout) {
  const out = [];
  for (const line of String(stdout ?? "").split(/\r?\n/)) {
    const hit = /^\s*wrote\s+(.+?)\s*$/.exec(line);
    if (hit !== null && hit[1] !== void 0 && hit[1] !== "") out.push(hit[1]);
  }
  return out;
}
function openboneError(result) {
  const all = `${result.stdout ?? ""}
${result.stderr ?? ""}`;
  for (const line of all.split(/\r?\n/)) {
    const hit = /^\s*error:\s*(.+?)\s*$/.exec(line);
    if (hit !== null && hit[1] !== void 0) return hit[1];
  }
  const tail = all.trim().slice(-200);
  return tail === "" ? `\u9000\u51FA\u7801 ${String(result.code)}` : tail;
}

// src/xyq/openbone/service.ts
var ALLOWED_FORMATS = /* @__PURE__ */ new Set([
  "obone",
  "json",
  "obonb",
  "atlas",
  "png",
  "jpeg",
  "apng",
  "gif",
  "psd",
  "avi",
  "mov",
  "mp4",
  "webm",
  "spritesheet",
  "web"
]);
var INPUT_EXT = /\.(obone|json|skel|atlas|png|jpe?g|webp)$/i;
function createOpenBoneService(deps) {
  const outDir = path21.isAbsolute(deps.outDir) ? deps.outDir : path21.resolve(deps.outDir);
  const timeoutMs = deps.timeoutMs ?? 6e5;
  const locate = deps.locate ?? (() => locateOpenBoneCli());
  const abs = (p) => path21.isAbsolute(p) ? p : path21.resolve(p);
  async function call(args, ms = timeoutMs, cwd) {
    const cli = locate();
    if (cli === void 0) return { ok: false, message: `\u6CA1\u627E\u5230 openbone \u547D\u4EE4\u3002\u5B89\u88C5\uFF1A${OPENBONE_INSTALL_HINT}` };
    const result = await runOpenBone(deps.run, cli, args, { timeoutMs: ms });
    return toResult(result);
  }
  function toResult(result) {
    if (result.code !== 0) return { ok: false, message: openboneError(result) };
    const files = wrotePaths(result.stdout).map((one) => path21.isAbsolute(one) ? one : path21.resolve(one));
    const text = String(result.stdout ?? "").trim();
    return { ok: true, ...files.length === 0 ? {} : { files }, ...text === "" ? {} : { text } };
  }
  function checkInput(input) {
    const one = String(input ?? "").trim();
    if (one === "") return "\u8F93\u5165\u8DEF\u5F84\u4E0D\u80FD\u4E3A\u7A7A";
    const target = abs(one);
    if (!INPUT_EXT.test(target)) return `\u53EA\u63A5\u53D7 .obone/.json/.skel/.atlas/\u56FE\u7247\uFF0C\u6536\u5230\u7684\u662F\u300C${path21.basename(target)}\u300D`;
    if (!/[*?[]/.test(target) && !fs15.existsSync(target)) return `\u627E\u4E0D\u5230\u6587\u4EF6\uFF1A${target}`;
    return void 0;
  }
  const needDir = (name) => {
    const sub = String(name ?? "").trim() === "" ? `ob-${Date.now().toString(36)}` : String(name).trim().replace(/[\\/:*?"<>|]/g, "_");
    const target = path21.join(outDir, sub);
    fs15.mkdirSync(target, { recursive: true });
    return target;
  };
  return {
    id: "openbone",
    label: "OpenBone",
    /** 装没装。OpenBone 免费，没有登录这一步。 */
    async probe() {
      const cli = locate();
      return cli === void 0 ? { available: false, reason: "\u6CA1\u5B89\u88C5 openbone \u547D\u4EE4", hint: OPENBONE_INSTALL_HINT } : { available: true, cliPath: cli };
    },
    /** 校验：CI 用，出错退出码非 0，原因在 message。 */
    async validate(input) {
      const missing = locate() === void 0 ? `\u6CA1\u627E\u5230 openbone \u547D\u4EE4\u3002\u5B89\u88C5\uFF1A${OPENBONE_INSTALL_HINT}` : void 0;
      if (missing !== void 0) return { ok: false, message: missing };
      const bad = checkInput(input);
      if (bad !== void 0) return { ok: false, message: bad };
      return await call(["validate", abs(input)], 6e4);
    },
    /** 结构摘要：骨骼/槽位/图片/动画/状态机，纯文本。 */
    async summary(input) {
      const missing = locate() === void 0 ? `\u6CA1\u627E\u5230 openbone \u547D\u4EE4\u3002\u5B89\u88C5\uFF1A${OPENBONE_INSTALL_HINT}` : void 0;
      if (missing !== void 0) return { ok: false, message: missing };
      const bad = checkInput(input);
      if (bad !== void 0) return { ok: false, message: bad };
      return await call(["summary", abs(input)], 6e4);
    },
    /** 渲染单帧到 PNG。 */
    async render(input) {
      const bad = checkInput(input.input);
      if (bad !== void 0) return { ok: false, message: bad };
      const dir = needDir();
      const outFile = path21.join(dir, String(input.outName ?? "frame.png").replace(/[\\/:*?"<>|]/g, "_"));
      const args = ["render", abs(input.input)];
      if (input.animation !== void 0 && input.animation.trim() !== "") args.push("--animation", input.animation.trim());
      if (input.time !== void 0 && Number.isFinite(input.time)) args.push("--time", String(input.time));
      if (input.scale !== void 0 && Number.isFinite(input.scale)) args.push("--scale", String(input.scale));
      if (input.bones === true) args.push("--bones");
      if (input.boundingBoxes === true) args.push("--bounding-boxes");
      args.push("--out", outFile);
      const result = await call(args, timeoutMs);
      if (result.ok === true) return { ...result, files: fs15.existsSync(outFile) ? [outFile] : result.files };
      return result;
    },
    /** 导出（15 种格式）。 */
    async export(input) {
      const missing = locate() === void 0 ? `\u6CA1\u627E\u5230 openbone \u547D\u4EE4\u3002\u5B89\u88C5\uFF1A${OPENBONE_INSTALL_HINT}` : void 0;
      if (missing !== void 0) return { ok: false, message: missing };
      const format = String(input.format ?? "").trim().toLowerCase();
      if (!ALLOWED_FORMATS.has(format)) return { ok: false, message: `\u4E0D\u652F\u6301\u7684\u683C\u5F0F\u300C${format}\u300D\uFF0C\u53EF\u9009\uFF1A${[...ALLOWED_FORMATS].join(" / ")}` };
      const bad = checkInput(input.input);
      if (bad !== void 0) return { ok: false, message: bad };
      const dir = needDir(input.outName);
      const args = ["export", abs(input.input), "--format", format, "--out", dir];
      if (input.animation !== void 0 && input.animation.trim() !== "") args.push("--animation", input.animation.trim());
      if (input.animations !== void 0 && input.animations.trim() !== "") args.push("--animations", input.animations.trim());
      if (input.engine !== void 0 && input.engine.trim() !== "") args.push("--engine", input.engine.trim());
      if (input.scale !== void 0 && Number.isFinite(input.scale)) args.push("--scale", String(input.scale));
      if (input.fps !== void 0 && Number.isFinite(input.fps)) args.push("--fps", String(input.fps));
      if (input.duration !== void 0 && Number.isFinite(input.duration)) args.push("--duration", String(input.duration));
      if (input.transparent === true) args.push("--transparent");
      const result = await call(args, timeoutMs);
      if (result.ok !== true) return result;
      const files = collectFiles2(dir);
      return { ok: true, ...result.message === void 0 ? {} : { message: result.message }, files };
    },
    /** 导入 Spine JSON / DragonBones，产出 .obone。 */
    async importFile(input) {
      const bad = checkInput(input.input);
      if (bad !== void 0) return { ok: false, message: bad };
      const dir = needDir();
      const base = path21.basename(input.input, path21.extname(input.input));
      const outFile = path21.join(dir, String(input.outName ?? `${base}.obone`).replace(/[\\/:*?"<>|]/g, "_"));
      const args = ["import", abs(input.input), "--out", outFile];
      if (input.atlas !== void 0 && input.atlas.trim() !== "") args.push("--atlas", abs(input.atlas.trim()));
      if (input.images !== void 0 && input.images.trim() !== "") args.push("--images", abs(input.images.trim()));
      const result = await call(args, timeoutMs);
      if (result.ok === true) return { ...result, files: fs15.existsSync(outFile) ? [outFile] : result.files };
      return result;
    },
    /** 自动绑骨：把分散的图片部件装成带骨骼的角色。 */
    async autorig(input) {
      const bad = checkInput(input.input);
      if (bad !== void 0) return { ok: false, message: bad };
      const dir = needDir();
      const outFile = path21.join(dir, String(input.outName ?? "rigged.obone").replace(/[\\/:*?"<>|]/g, "_"));
      const args = ["autorig", abs(input.input), "--out", outFile];
      if (input.slots !== void 0 && input.slots.trim() !== "") args.push("--slots", input.slots.trim());
      if (input.noIk === true) args.push("--no-ik");
      if (input.dryRun === true) args.push("--dry-run");
      const result = await call(args, timeoutMs);
      if (result.ok === true && fs15.existsSync(outFile)) return { ...result, files: [outFile] };
      return result;
    }
  };
}
function collectFiles2(dir, acc = [], depth = 0) {
  if (depth > 3) return acc;
  let rows = [];
  try {
    rows = fs15.readdirSync(dir, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const row of rows) {
    const full = path21.join(dir, row.name);
    if (row.isDirectory()) collectFiles2(full, acc, depth + 1);
    else if (row.isFile()) acc.push(full);
  }
  return acc;
}
function defaultOpenBoneOutDir(dshHome) {
  return path21.join(dshHome, "storages", "dsh-remote-dafeiyu", "openbone-output");
}

// src/xyq/openbone/tools.ts
var OUT2 = {
  schema: { type: "string" },
  render: (_args, value) => [{ type: "text", text: String(value) }]
};
function str3(value) {
  return typeof value === "string" ? value.trim() : "";
}
function num(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : void 0;
}
function resultText3(title, result) {
  if (!result.ok) return `${title}\u5931\u8D25\uFF1A${result.message ?? "\u672A\u77E5\u539F\u56E0"}`;
  const out = [title + "\u5B8C\u6210"];
  if (result.text !== void 0 && result.text !== "") out.push(result.text);
  const files = result.files ?? [];
  if (files.length > 0) {
    out.push(`${files.length} \u4E2A\u6587\u4EF6\uFF1A`);
    for (const file of files) out.push("- " + file);
  }
  return out.join("\n");
}
function openboneTools(deps = {}) {
  const channelOf2 = () => {
    if (deps.channel === void 0) throw new Error("OpenBone \u901A\u9053\u6CA1\u63A5\u4E0A\uFF08\u63D2\u4EF6\u542F\u52A8\u65F6\u6CA1\u6302\u5230 openbone \u670D\u52A1\uFF09");
    return deps.channel;
  };
  const ensureReady = async (channel) => {
    const state = await channel.probe();
    if (state.available !== true) throw new Error(`${state.reason ?? "OpenBone \u4E0D\u53EF\u7528"}\u3002\u5B89\u88C5\uFF1A${state.hint ?? "npm i -g @openbone/cli"}`);
  };
  const target = {
    input: { type: "string", description: ".obone \u6587\u4EF6\u8DEF\u5F84\uFF08\u6216\u76EE\u5F55/glob\uFF09\u3002\u7EDD\u5BF9\u8DEF\u5F84\u6700\u7A33\u3002" }
  };
  return [
    {
      name: "openbone_validate",
      description: "\u6821\u9A8C .obone \u6587\u4EF6\uFF1A\u68C0\u67E5\u574F\u5F15\u7528\u3001\u683C\u5F0F\u95EE\u9898\u3002\u5931\u8D25\u4F1A\u628A\u5177\u4F53\u95EE\u9898\u5217\u51FA\u6765\uFF0C\u9002\u5408\u5F53\u4F5C\u6539\u5B8C\u540E\u7684\u81EA\u68C0\u3002",
      parameters: { type: "object", properties: target, required: ["input"] },
      output: OUT2,
      timeoutMs: 12e4,
      async execute(args) {
        const input = args ?? {};
        if (str3(input.input) === "") throw new Error("input \u4E0D\u80FD\u4E3A\u7A7A");
        const channel = channelOf2();
        await ensureReady(channel);
        return resultText3("\u6821\u9A8C", await channel.validate(str3(input.input)));
      }
    },
    {
      name: "openbone_summary",
      description: "\u6253\u5370 .obone \u7684\u7ED3\u6784\u6458\u8981\uFF1A\u9AA8\u9ABC\u6811\u3001\u69FD\u4F4D\u3001\u56FE\u7247\u3001\u52A8\u753B\u5217\u8868\u3001\u72B6\u6001\u673A\uFF08\u542B\u8F93\u5165/\u72B6\u6001/\u8F6C\u79FB\uFF09\u3002\u52A8\u90A3\u4E2A\u6587\u4EF6\u4E4B\u524D\u5148\u8DD1\u5B83\u8BA4\u8DEF\u3002",
      parameters: { type: "object", properties: target, required: ["input"] },
      output: OUT2,
      timeoutMs: 12e4,
      async execute(args) {
        const input = args ?? {};
        if (str3(input.input) === "") throw new Error("input \u4E0D\u80FD\u4E3A\u7A7A");
        const channel = channelOf2();
        await ensureReady(channel);
        return resultText3("\u6458\u8981", await channel.summary(str3(input.input)));
      }
    },
    {
      name: "openbone_render",
      description: "\u628A\u67D0\u4E00\u6761\u52A8\u753B\u7684\u67D0\u4E00\u65F6\u523B\u6E32\u67D3\u6210 PNG\uFF0C\u8FD4\u56DE\u56FE\u7247\u7EDD\u5BF9\u8DEF\u5F84\u3002\u68C0\u67E5\u59FF\u52BF\u6700\u76F4\u63A5\u7684\u624B\u6BB5\uFF1B\u52A0 bones=true \u4F1A\u628A\u9AA8\u67B6\u753B\u5728\u4E0A\u9762\u3002",
      parameters: {
        type: "object",
        properties: {
          ...target,
          animation: { type: "string", description: "\u52A8\u753B\u540D\uFF1B\u4E0D\u7ED9\u5C31\u6E32\u67D3\u9ED8\u8BA4\u59FF\u52BF\u3002" },
          time: { type: "number", description: "\u53D6\u54EA\u4E00\u523B\uFF08\u79D2\uFF09\uFF0C\u9ED8\u8BA4 0\u3002" },
          scale: { type: "number", description: "\u7F29\u653E\uFF0C\u9ED8\u8BA4 1\u3002" },
          bones: { type: "boolean", description: "\u753B\u51FA\u9AA8\u67B6\uFF08\u8C03\u59FF\u52BF\u65F6\u5F88\u6709\u7528\uFF09\u3002" },
          boundingBoxes: { type: "boolean", description: "\u753B\u51FA\u70B9\u51FB/\u547D\u4E2D\u5224\u5B9A\u6846\u3002" },
          outName: { type: "string", description: "\u8F93\u51FA\u6587\u4EF6\u540D\uFF0C\u9ED8\u8BA4 frame.png\u3002" }
        },
        required: ["input"]
      },
      output: OUT2,
      timeoutMs: 3e5,
      async execute(args) {
        const input = args ?? {};
        if (str3(input.input) === "") throw new Error("input \u4E0D\u80FD\u4E3A\u7A7A");
        const channel = channelOf2();
        await ensureReady(channel);
        return resultText3(
          "\u6E32\u67D3",
          await channel.render({
            input: str3(input.input),
            ...str3(input.animation) === "" ? {} : { animation: str3(input.animation) },
            ...num(input.time) === void 0 ? {} : { time: num(input.time) },
            ...num(input.scale) === void 0 ? {} : { scale: num(input.scale) },
            ...input.bones === true ? { bones: true } : {},
            ...input.boundingBoxes === true ? { boundingBoxes: true } : {},
            ...str3(input.outName) === "" ? {} : { outName: str3(input.outName) }
          })
        );
      }
    },
    {
      name: "openbone_export",
      description: "\u5BFC\u51FA .obone \u5230\u5176\u5B83\u683C\u5F0F\u3002\u5E38\u7528 format\uFF1Aspritesheet\uFF08\u6E38\u620F\u5F15\u64CE\u5E8F\u5217\u5E27\u56FE\u96C6\uFF0C\u914D engine=unity|godot|flutter|generic\uFF09\u3001json\uFF08\u9AA8\u67B6\u6570\u636E\uFF09\u3001web\uFF08\u7F51\u9875\u5355\u6587\u4EF6\uFF09\u3001gif/mp4\uFF08\u9884\u89C8\uFF09\u3001png\uFF08\u9010\u5E27 ZIP\uFF0C\u914D --sequence\uFF09\u3002\u4EA7\u7269\u843D\u76D8\u5E76\u56DE\u7EDD\u5BF9\u8DEF\u5F84\u3002",
      parameters: {
        type: "object",
        properties: {
          ...target,
          format: {
            type: "string",
            description: "obone | json | obonb | atlas | png | jpeg | apng | gif | psd | avi | mov | mp4 | webm | spritesheet | web"
          },
          animation: { type: "string", description: "\u53EA\u5BFC\u8FD9\u4E00\u6761\u52A8\u753B\u3002" },
          animations: { type: "string", description: "\u591A\u6761\u52A8\u753B\uFF0C\u9017\u53F7\u5206\u9694\uFF08spritesheet/json/obonb \u6709\u6548\uFF09\u3002" },
          engine: { type: "string", description: "spritesheet \u7528\uFF1Aunity | godot | flutter | generic\u3002" },
          scale: { type: "number", description: "\u7F29\u653E\u3002" },
          fps: { type: "number", description: "\u5E27\u7387\u3002" },
          duration: { type: "number", description: "\u65F6\u957F\uFF08\u79D2\uFF09\u3002" },
          transparent: { type: "boolean", description: "\u900F\u660E\u5E95\u3002" },
          outName: { type: "string", description: "\u8F93\u51FA\u5B50\u76EE\u5F55\u540D\uFF0C\u9ED8\u8BA4\u6309\u65F6\u95F4\u6233\u3002" }
        },
        required: ["input", "format"]
      },
      output: OUT2,
      timeoutMs: 6e5,
      async execute(args) {
        const input = args ?? {};
        if (str3(input.input) === "") throw new Error("input \u4E0D\u80FD\u4E3A\u7A7A");
        if (str3(input.format) === "") throw new Error("format \u4E0D\u80FD\u4E3A\u7A7A\uFF08\u5982 spritesheet / json / web / gif\uFF09");
        const channel = channelOf2();
        await ensureReady(channel);
        return resultText3(
          "\u5BFC\u51FA",
          await channel.export({
            input: str3(input.input),
            format: str3(input.format),
            ...str3(input.animation) === "" ? {} : { animation: str3(input.animation) },
            ...str3(input.animations) === "" ? {} : { animations: str3(input.animations) },
            ...str3(input.engine) === "" ? {} : { engine: str3(input.engine) },
            ...num(input.scale) === void 0 ? {} : { scale: num(input.scale) },
            ...num(input.fps) === void 0 ? {} : { fps: num(input.fps) },
            ...num(input.duration) === void 0 ? {} : { duration: num(input.duration) },
            ...input.transparent === true ? { transparent: true } : {},
            ...str3(input.outName) === "" ? {} : { outName: str3(input.outName) }
          })
        );
      }
    },
    {
      name: "openbone_import",
      description: "\u5BFC\u5165 Spine \u9AA8\u67B6 JSON\uFF083.8\u20134.2 layout\uFF09\u6216 DragonBones 5.x\uFF0C\u4EA7\u51FA .obone\u3002\u8FD9\u662F\u300C\u628A\u5DF2\u6709 Spine \u5DE5\u7A0B\u642C\u8FC7\u6765\u300D\u7684\u5165\u53E3\uFF1B\u56FE\u7247\u4F1A\u88AB\u5185\u5D4C\u3002",
      parameters: {
        type: "object",
        properties: {
          ...target,
          atlas: { type: "string", description: "Spine \u7684 .atlas \u6587\u4EF6\u8DEF\u5F84\u3002" },
          images: { type: "string", description: "\u56FE\u7247\u76EE\u5F55\uFF08\u6CA1\u6709 atlas \u65F6\u7528\uFF09\u3002" },
          outName: { type: "string", description: "\u8F93\u51FA\u6587\u4EF6\u540D\uFF0C\u9ED8\u8BA4\u6CBF\u7528\u6E90\u6587\u4EF6\u540D\u3002" }
        },
        required: ["input"]
      },
      output: OUT2,
      timeoutMs: 6e5,
      async execute(args) {
        const input = args ?? {};
        if (str3(input.input) === "") throw new Error("input \u4E0D\u80FD\u4E3A\u7A7A");
        const channel = channelOf2();
        await ensureReady(channel);
        return resultText3(
          "\u5BFC\u5165",
          await channel.importFile({
            input: str3(input.input),
            ...str3(input.atlas) === "" ? {} : { atlas: str3(input.atlas) },
            ...str3(input.images) === "" ? {} : { images: str3(input.images) },
            ...str3(input.outName) === "" ? {} : { outName: str3(input.outName) }
          })
        );
      }
    },
    {
      name: "openbone_autorig",
      description: "\u81EA\u52A8\u7ED1\u9AA8\uFF1A\u628A\u4E00\u5806\u5206\u6563\u7684\u56FE\u7247\u90E8\u4EF6\uFF08\u5934\u3001\u8EAF\u5E72\u3001\u4E0A\u81C2\u3001\u5927\u817F\u2026\uFF09\u88C5\u6210\u5E26\u9AA8\u9ABC\u548C\u817F\u90E8 IK \u7684\u89D2\u8272\u3002dryRun=true \u53EA\u62A5\u4F1A\u5EFA\u54EA\u4E9B\u9AA8\u3001\u4E0D\u5199\u6587\u4EF6\u3002",
      parameters: {
        type: "object",
        properties: {
          ...target,
          slots: { type: "string", description: "\u90E8\u4EF6\u69FD\u4F4D\u540D\uFF0C\u9017\u53F7\u5206\u9694\uFF08head,torso,\u2026\uFF09\uFF1B\u4E0D\u7ED9\u6309\u9ED8\u8BA4\u89C4\u5219\u731C\u3002" },
          noIk: { type: "boolean", description: "\u4E0D\u751F\u6210\u817F\u90E8 IK\u3002" },
          dryRun: { type: "boolean", description: "\u53EA\u62A5\u544A\u4E0D\u5199\u6587\u4EF6\u3002" },
          outName: { type: "string", description: "\u8F93\u51FA\u6587\u4EF6\u540D\uFF0C\u9ED8\u8BA4 rigged.obone\u3002" }
        },
        required: ["input"]
      },
      output: OUT2,
      timeoutMs: 6e5,
      async execute(args) {
        const input = args ?? {};
        if (str3(input.input) === "") throw new Error("input \u4E0D\u80FD\u4E3A\u7A7A");
        const channel = channelOf2();
        await ensureReady(channel);
        return resultText3(
          "\u81EA\u52A8\u7ED1\u9AA8",
          await channel.autorig({
            input: str3(input.input),
            ...str3(input.slots) === "" ? {} : { slots: str3(input.slots) },
            ...input.noIk === true ? { noIk: true } : {},
            ...input.dryRun === true ? { dryRun: true } : {},
            ...str3(input.outName) === "" ? {} : { outName: str3(input.outName) }
          })
        );
      }
    }
  ];
}

// src/xyq/start.ts
import { fileURLToPath as fileURLToPath2 } from "node:url";

// src/xyq/guidance.ts
function xyqGuidance(freedom) {
  const lines = [
    "## \u5927\u80A5\u9C7C-\u80A5\u9C7C\u505A\u68A6\uFF08\u56FE\u7247 / \u89C6\u9891\u751F\u6210\uFF09",
    "\u8FD9\u4E2A\u80FD\u529B\u53EB\u300C\u5927\u80A5\u9C7C-\u80A5\u9C7C\u505A\u68A6\u300D\uFF0C\u4E0B\u8BBE\u4E24\u6761\u901A\u9053\uFF0C\u7528\u5DE5\u5177\u53C2\u6570 `channel` \u9009\uFF1A`channel=xyq`\uFF08\u9ED8\u8BA4\uFF0C\u5C0F\u4E91\u96C0\uFF09/ `channel=jimeng`\uFF08\u5373\u68A6\uFF09\u3002",
    "\u5DE5\u5177\uFF1A`generate_image`\u3001`generate_video`\u3001`xyq_balance`\uFF08\u4E24\u6761\u901A\u9053\u5404\u4E00\u6BB5\u989D\u5EA6\uFF09\u3001`xyq_models`\uFF08\u5148\u5B9A\u901A\u9053\u518D\u67E5\u6A21\u578B\uFF09\u3001`xyq_guide`\uFF08\u672C\u6307\u5357\u515C\u5E95\uFF09\u3002",
    "- \u5C0F\u4E91\u96C0\uFF08xyq\uFF09\uFF1A\u8425\u9500\u6210\u7247\u3001\u77ED\u5267 agent \u5168\u6D41\u7A0B\u3001Canvas \u753B\u5E03\u5DE5\u7A0B\u5316\u3002Access Key \u5728\u300C\u5927\u80A5\u9C7C \u2192 \u80A5\u9C7C\u505A\u68A6\u300D\u91CC\u586B\uFF0C\u79EF\u5206\u8BA1\u8D39\u3002",
    "- \u5373\u68A6\uFF08jimeng\uFF09\uFF1A\u5373\u68A6\u753B\u5E03\u4E0E\u77ED\u5267\u521B\u4F5C\uFF08\u753B\u5E03 CLI `dreamina-canvas` + \u77ED\u5267 CLI `jimeng-novel`\uFF09\uFF0C\u753B\u5E03/\u5206\u955C/\u5BFC\u6F14\u53F0\u7C7B\u9700\u6C42\u3002\u79EF\u5206\u8BA1\u8D39\uFF0C\u767B\u5F55\u8D70**\u6D4F\u89C8\u5668\u6388\u6743**\uFF08\u4E0D\u9700\u8981 Key\uFF09\u3002",
    "\u9009\u62E9\u53E3\u5F84\uFF1A\u7528\u6237\u70B9\u540D\u300C\u5373\u68A6 / Dreamina\u300D\u2192 jimeng\uFF1B\u70B9\u540D\u300C\u5C0F\u4E91\u96C0 / xyq\u300D\u2192 xyq\uFF1B\u6CA1\u70B9\u540D \u2192 \u9ED8\u8BA4 xyq\uFF0C\u53EA\u6709\u660E\u786E\u63D0\u51FA\u5373\u68A6\u753B\u5E03\u3001\u5373\u68A6\u77ED\u5267\u3001Dreamina \u65F6\u624D\u5207 jimeng\u3002",
    "\u4F7F\u7528\u987A\u5E8F\uFF1A`xyq_models` \u67E5\u6A21\u578B\uFF08\u4E24\u6761\u901A\u9053\u6A21\u578B\u540D\u4E0D\u901A\u7528\uFF09\u2192 `xyq_balance` \u770B\u989D\u5EA6 \u2192 \u751F\u6210 \u2192 \u628A\u5DE5\u5177\u8FD4\u56DE\u7684**\u672C\u5730\u6587\u4EF6\u7EDD\u5BF9\u8DEF\u5F84**\u544A\u8BC9\u7528\u6237\u3002",
    "\u5B89\u88C5\u4E0E\u767B\u5F55\uFF08\u4E24\u6761\u901A\u9053\u4E0D\u4E00\u6837\uFF0C\u522B\u6DF7\uFF09\uFF1A",
    "| | \u5C0F\u4E91\u96C0\uFF08xyq\uFF09 | \u5373\u68A6\uFF08jimeng\uFF09 |",
    "| \u5B89\u88C5 | `npx @pippit-dev/cli@latest install`\uFF08\u4E00\u6B21\u88C5\u597D CLI + \u901A\u7528\u521B\u4F5C Skill + \u77ED\u5267 Skill\uFF1B\u8D85\u65F6 180s\uFF09 | Windows \u5B98\u65B9\u811A\u672C\uFF1A\u753B\u5E03 `irm https://jimeng.jianying.com/canvas-cli/install.ps1 | iex`\uFF0C\u77ED\u5267\u4ECE `https://jimeng.jianying.com/novel-cli` \u91CC\u89E3\u51FA\u5185\u5D4C PowerShell \u5B89\u88C5\u5668\uFF08\u8D85\u65F6 120s\uFF09 |",
    "| \u767B\u5F55 | \u5C0F\u4E91\u96C0\u5B98\u7F51 \u26A1CLI/API \u2192 API \u2192 \u7BA1\u7406 Access Key\uFF0C\u586B\u8FDB\u8BBE\u7F6E\u9875\u6216 `xyq.json` \u7684 accessKey | `jimeng-novel login --non-interactive`\uFF0C\u628A\u8FD4\u56DE\u7684\u94FE\u63A5\u7ED9\u7528\u6237\u70B9\uFF08\u6D4F\u89C8\u5668\u6388\u6743\uFF0C\u4E0D\u7528 Key\uFF09 |",
    "| \u67E5\u989D\u5EA6 | `xyq_balance` \u7684\u4E91\u96C0\u6BB5\uFF08`get-credit-balance`\uFF09 | `xyq_balance` \u7684\u5373\u68A6\u6BB5\uFF08`jimeng-novel credit get`\uFF09 |",
    "\u8C03\u7528\u524D\u81EA\u6108\uFF1A\u5DE5\u5177\u4F1A\u5148\u81EA\u68C0\u2014\u2014CLI \u5728\u4E0D\u5728\uFF08**\u81EA\u52A8\u5B89\u88C5\u9ED8\u8BA4\u5173**\uFF0C\u53EA\u6709\u663E\u5F0F `autoInstall:true` \u624D\u88C5\uFF09\u3001\u6388\u6743\u5728\u4E0D\u5728\uFF08\u7F3A\u5C31\u53D1\u4E00\u6B21\u6D4F\u89C8\u5668\u6388\u6743\u94FE\u63A5\uFF09\u3002\u88C5\u4E86\u6CA1\u88C5\u3001\u767B\u4E86\u6CA1\u767B\u90FD\u4F1A\u7559\u4E00\u884C\u4E2D\u6587\u65E5\u5FD7\u3002",
    "\u81EA\u6108\u5F00\u5173\uFF1A`autoInstall` \u9ED8\u8BA4 false\uFF08\u5728\u7528\u6237\u673A\u5668\u4E0A\u8DD1\u8FDC\u7AEF\u811A\u672C\u5FC5\u987B\u663E\u5F0F\u6388\u6743\uFF09\u3001`autoLogin` \u9ED8\u8BA4 true\uFF1B\u4F20 false \u53EA\u62A5\u544A\u4E0D\u52A8\u624B\u3002\u540C\u4E00\u4F1A\u8BDD\u91CC\u5931\u8D25\u7684\u5B89\u88C5\u4F1A\u9000\u907F\uFF0C\u522B\u6307\u671B\u8FDE\u70B9\u51E0\u6B21\u88C5\u597D\u3002",
    "\u51FA\u9519\u600E\u4E48\u8BFB\uFF1A\u7F3A CLI / \u6CA1\u767B\u5F55\u65F6\u5DE5\u5177\u8FD4\u56DE\u4E2D\u6587\u539F\u56E0 + **\u4E0B\u4E00\u6B65\u8BE5\u8DD1\u7684\u547D\u4EE4\uFF08\u542B\u7EDD\u5BF9\u8DEF\u5F84\uFF09**\uFF1B\u6388\u6743\u94FE\u8DEF\u4E00\u65E6\u88AB\u5224\u8FC7\u671F\uFF0840014 / nextAction=restart\uFF09\u4F1A\u81EA\u52A8\u7528 `--restart` \u91CD\u5F00\u5E76\u7ED9**\u65B0\u94FE\u63A5**\uFF0C\u628A\u6700\u65B0\u90A3\u6761\u8F6C\u7ED9\u7528\u6237\uFF0C\u522B\u590D\u8FF0\u65E7\u94FE\u63A5\u3002"
  ];
  if (freedom === "explicit") lines.push("\u8C03\u7528\u7EA6\u675F\uFF1A**\u53EA\u6709\u7528\u6237\u660E\u786E\u8981\u6C42\u751F\u6210\u56FE\u7247/\u89C6\u9891\u65F6\u624D\u80FD\u8C03\u7528**\uFF1B\u4E0D\u8981\u4E3A\u4E86\u201C\u7701\u4E8B\u201D\u81EA\u884C\u751F\u6210\u3002");
  else if (freedom === "budgeted") lines.push("\u8C03\u7528\u7EA6\u675F\uFF1A\u5F00\u53D1\u4EFB\u52A1\u9700\u8981\u7D20\u6750\u65F6\u53EF\u4EE5\u81EA\u884C\u8C03\u7528\uFF0C\u4F46\u5FC5\u987B\u53D7\u8BBE\u7F6E\u91CC\u7684\u989D\u5EA6\u4E0E\u65F6\u957F\u4E0A\u9650\u7EA6\u675F\uFF1B\u7528\u5B8C\u5C31\u505C\uFF0C\u4E0D\u8981\u91CD\u590D\u751F\u6210\u3002");
  else lines.push("\u8C03\u7528\u7EA6\u675F\uFF1A\u989D\u5EA6\u5DF2\u653E\u5F00\uFF0C\u81EA\u884C\u5224\u65AD\u662F\u5426\u751F\u6210\uFF1B\u4ECD\u7136\u4E0D\u8981\u91CD\u590D\u751F\u6210\u540C\u4E00\u4E2A\u7D20\u6750\u3002");
  lines.push("\u4E91\u96C0 Access Key \u8FC7\u671F/\u65E0\u6548\u65F6\u5DE5\u5177\u4F1A\u62A5\u9519\uFF0C\u628A\u539F\u6587\u8F6C\u544A\u7528\u6237\uFF0C\u8BA9\u4ED6\u53BB\u5C0F\u4E91\u96C0\u5B98\u7F51 \u26A1CLI/API \u2192 API \u66F4\u65B0\u3002");
  return lines.join("\n");
}

// src/xyq/start.ts
function startXyq(ctx, deps) {
  const probe = {};
  const packageRoot2 = (() => {
    try {
      return path22.resolve(path22.dirname(fileURLToPath2(import.meta.url)), "..", "..");
    } catch {
      return process.cwd();
    }
  })();
  const skillAssetsRoot = path22.join(packageRoot2, "assets", "skills", XYQ_SKILL_NAME);
  const run = deps.run ?? defaultCliRunner;
  const resolveCli = deps.resolveCli ?? (() => resolveCliPath(run, { log: (message, fields) => deps.log(message, fields) }));
  const configFile = resolveXyqConfigFile(deps.dshHome);
  const outDir = path22.join(deps.dshHome, "storages", "dsh-remote-dafeiyu", "xyq-output");
  const jimengChannel = deps.jimengChannel ?? createJimengService({
    run,
    log: deps.log,
    outDir: deps.jimengOutDir ?? path22.join(deps.dshHome, "storages", "dsh-remote-dafeiyu", "jimeng-output"),
    ...deps.jimengLocateDeps === void 0 ? {} : { locateDeps: deps.jimengLocateDeps }
  });
  const tripoChannel = createTripoService({
    run,
    log: deps.log,
    outDir: defaultTripoOutDir(deps.dshHome)
  });
  const openboneChannel = createOpenBoneService({
    run,
    log: deps.log,
    outDir: deps.openboneOutDir ?? defaultOpenBoneOutDir(deps.dshHome)
  });
  const canvasCli = createCanvasCli({ run });
  const canvasService = createCanvasService({ cli: canvasCli, log: deps.log });
  const service = createXyqService({
    configFile,
    run,
    resolveCli,
    locateCli: () => locateXyqCli(),
    log: deps.log,
    // 0.12.0：产物目录显式给（绝对路径），工具回到的 files 就不再是相对 `xyq_output\xxx.png`
    outDir,
    channels: { jimeng: jimengChannel }
  });
  const disposers = [];
  let unregister;
  let started = false;
  let stopped = false;
  let toolsRegistered = false;
  let toolPoll;
  const tripoRunCommand = async (args, timeoutMs) => {
    try {
      const result = await run(args, { timeoutMs, env: { ...process.env } });
      return { code: typeof result?.code === "number" ? result.code : 0, stdout: String(result?.stdout ?? ""), stderr: String(result?.stderr ?? "") };
    } catch (error) {
      return { code: 1, stdout: "", stderr: String(error?.message ?? error) };
    }
  };
  const routeDeps = { service, outDir, log: deps.log, canvas: canvasService, tripo: tripoChannel, openbone: openboneChannel };
  const tryStart = () => {
    if (started || stopped) return;
    started = true;
    try {
      const registers = [
        [XYQ_CONFIG_ROUTE, xyqConfigHandler(routeDeps)],
        [XYQ_STATUS_ROUTE, xyqQueryHandler("status", routeDeps)],
        [XYQ_BALANCE_ROUTE, xyqQueryHandler("balance", routeDeps)],
        [XYQ_MODELS_ROUTE, xyqQueryHandler("models", routeDeps)],
        [XYQ_DESCRIBE_ROUTE, xyqDescribeHandler(routeDeps)],
        [XYQ_GENERATE_ROUTE, xyqGenerateHandler(routeDeps)],
        [XYQ_RESULT_ROUTE, xyqResultHandler(routeDeps)],
        [XYQ_FILE_ROUTE, xyqFileHandler(routeDeps)],
        // 0.16.0 Tripo 3D：GET=状态/余额，POST=装/登录动作（同一路径按方法分发，不能注册两次）
        [XYQ_TRIPO_ROUTE, xyqTripoRouter(routeDeps, tripoRunCommand)],
        [XYQ_TRIPO_GENERATE_ROUTE, xyqTripoGenerateHandler(routeDeps)],
        // 0.17.0 OpenBone 2D 骨骼动画
        [XYQ_OPENBONE_ROUTE, xyqOpenBoneRouter(routeDeps)]
      ];
      for (const [path23, handler] of registers) {
        disposers.push(web.register({ kind: "exact", path: path23, auth: "anonymous", handler }));
      }
      unregister = () => {
        for (const dispose of disposers.splice(0)) dispose();
      };
      probe.routes = "registered";
    } catch (error) {
      probe.routes = `register threw: ${String(error?.message ?? error).slice(0, 80)}`;
      started = false;
      if (disposers.length > 0) {
        const registered = disposers.splice(0);
        unregister = () => {
          for (const dispose of registered) dispose();
        };
      }
    }
  };
  let web;
  const acceptWeb = (value, via) => {
    if (!value || typeof value !== "object") return false;
    if (typeof value.register !== "function") {
      probe.webServer = "object without register()";
      return false;
    }
    web = value;
    probe.webServer = via;
    tryStart();
    return true;
  };
  const pickFrom = (source) => {
    if (!source || typeof source !== "object") return void 0;
    const asContext = source;
    if (typeof asContext.get === "function") {
      try {
        const got = asContext.get("webServer", true);
        if (got) return got;
      } catch {
      }
    }
    try {
      return source["webServer"];
    } catch {
      return void 0;
    }
  };
  try {
    const found = ctx.get?.("webServer", true);
    if (found) acceptWeb(found, "via get");
    else probe.webServer = "none";
  } catch (error) {
    probe.webServer = `get threw: ${String(error?.message ?? error).slice(0, 80)}`;
  }
  try {
    ctx.inject?.(["webServer"], ((...args) => {
      try {
        for (const candidate of [args[0], ...args, ctx]) if (acceptWeb(pickFrom(candidate), "via inject")) return;
        probe.webServer = `${probe.webServer ?? "none"} (inject fired, empty)`;
      } catch (error) {
        probe["injectThrew:webServer"] = String(error?.message ?? error).slice(0, 160);
      }
    }));
  } catch (error) {
    probe["injectThrew:webServer"] = String(error?.message ?? error).slice(0, 160);
  }
  const config = readXyqConfig(configFile);
  if (!config.enabled) {
    probe.tools = "disabled-by-config";
  } else {
    const attachTools = (host) => {
      if (toolsRegistered || host === void 0 || typeof host.register !== "function") return false;
      try {
        const definitions = [
          ...xyqTools(service, { guideBody: () => readXyqSkillBody(skillAssetsRoot), canvas: canvasService }),
          ...canvasTools(canvasService, { maxCredits: config.canvasMaxCredits }),
          // 0.12.0（2026-12-14）：Tripo 3D 工具组——与生图/生视频并列的第二组工具，产物是网格资产。
          ...tripoTools({ channel: tripoChannel }),
          ...openboneTools({ channel: openboneChannel })
        ];
        for (const tool of definitions) host.register(tool);
        toolsRegistered = true;
        probe.tools = `registered(${definitions.length})`;
        return true;
      } catch (error) {
        probe.tools = `threw: ${String(error?.message ?? error).slice(0, 80)}`;
        return false;
      }
    };
    if (!attachTools(ctx.get?.("tools", true))) {
      probe.tools = probe.tools ?? "pending";
      const pollMs = deps.toolsPollMs ?? 500;
      const waitLimit = deps.toolsWaitMs ?? 3e4;
      let waited = 0;
      toolPoll = setInterval(() => {
        waited += pollMs;
        if (stopped || toolsRegistered) {
          if (toolPoll !== void 0) clearInterval(toolPoll);
          toolPoll = void 0;
          return;
        }
        if (attachTools(ctx.get?.("tools", true))) {
          if (toolPoll !== void 0) clearInterval(toolPoll);
          toolPoll = void 0;
          deps.log("\u80A5\u9C7C\u505A\u68A6\u5DE5\u5177\u5DF2\u6CE8\u518C\uFF08tools \u670D\u52A1\u665A\u5230\uFF09", { waitedMs: waited });
          return;
        }
        if (waited >= waitLimit) {
          if (toolPoll !== void 0) clearInterval(toolPoll);
          toolPoll = void 0;
          probe.tools = "no-tools\uFF08\u7B49\u4E86 30 \u79D2\uFF09";
          deps.log("\u6CA1\u62FF\u5230 tools \u670D\u52A1\uFF0C\u751F\u6210\u5DE5\u5177\u6CA1\u6CE8\u518C\uFF08\u8DEF\u7531\u4E0E\u8BBE\u7F6E\u9875\u4E0D\u53D7\u5F71\u54CD\uFF09");
        }
      }, deps.toolsPollMs ?? 500);
      toolPoll.unref?.();
    }
    try {
      const systemPrompt = ctx.get?.("systemPrompt", true);
      if (systemPrompt && typeof systemPrompt.section === "function") {
        systemPrompt.section({ name: "dafeiyu:xyq", order: 10095, text: xyqGuidance(config.freedom) });
        probe.section = "registered";
      } else {
        probe.section = "no-systemPrompt";
      }
    } catch (error) {
      probe.section = `threw: ${String(error?.message ?? error).slice(0, 80)}`;
    }
  }
  void (async () => {
    try {
      const status = await jimengChannel.probe();
      if (status.available) {
        probe.jimeng = `available:${status.cliPath}`;
      } else {
        probe.jimeng = `unavailable:${status.reason}`;
        deps.log("\u5373\u68A6\u901A\u9053\u4E0D\u53EF\u7528\uFF08\u5C0F\u4E91\u96C0\u4E0D\u53D7\u5F71\u54CD\uFF09", { reason: status.reason });
      }
    } catch (error) {
      probe.jimeng = `probe threw:${String(error?.message ?? error).slice(0, 80)}`;
      deps.log("\u5373\u68A6\u901A\u9053\u63A2\u6D4B\u629B\u9519\uFF08\u5C0F\u4E91\u96C0\u4E0D\u53D7\u5F71\u54CD\uFF09", {
        message: String(error?.message ?? error).slice(0, 200)
      });
    }
    try {
      const canvasPath = canvasCli.path();
      probe.canvas = canvasPath === void 0 ? "unavailable:\u6CA1\u627E\u5230 dreamina-canvas" : `available:${canvasPath}`;
      if (canvasPath === void 0) {
        deps.log("\u5373\u68A6\u753B\u5E03\u4E0D\u53EF\u7528\uFF08\u77ED\u5267/\u4E91\u96C0\u4E0D\u53D7\u5F71\u54CD\uFF09", { hint: "irm https://jimeng.jianying.com/canvas-cli/install.ps1 | iex" });
      } else {
        const canvasStatus = await canvasService.status();
        probe["canvas.auth"] = canvasStatus.ok === true ? canvasStatus.data?.loggedIn === true ? "logged-in" : "not-logged-in" : `unknown:${String(canvasStatus.message ?? "").slice(0, 110)}`;
      }
    } catch (error) {
      probe.canvas = `probe threw:${String(error?.message ?? error).slice(0, 80)}`;
    }
  })();
  return {
    probe,
    service,
    stop() {
      if (stopped) return;
      stopped = true;
      try {
        unregister?.();
      } catch {
      }
      unregister = void 0;
      if (toolPoll !== void 0) {
        clearInterval(toolPoll);
        toolPoll = void 0;
      }
    }
  };
}

// src/index.ts
function apply(ctx) {
  const log = (message, extra) => {
    try {
      console.log(`[vision] ${message}`, extra ?? "");
    } catch {
    }
  };
  const dshHome = resolveDshHome(process.env);
  let visionHandle;
  try {
    visionHandle = startVision(ctx, { dshHome, log });
  } catch (error) {
    visionHandle = void 0;
    log("\u8BC6\u56FE\u670D\u52A1\u8D77\u4E0D\u6765\uFF08\u8FDC\u63A7/\u4EBA\u8BBE\u4E0D\u53D7\u5F71\u54CD\uFF09", {
      message: String(error?.message ?? error).slice(0, 200)
    });
  }
  let xyqHandle;
  try {
    xyqHandle = startXyq(ctx, { dshHome: resolveDshHome(process.env), log });
  } catch (error) {
    xyqHandle = void 0;
    log("\u5C0F\u4E91\u96C0\u80FD\u529B\u8D77\u4E0D\u6765\uFF08\u8FDC\u63A7/\u8BC6\u56FE/\u8BB0\u5FC6\u4E0D\u53D7\u5F71\u54CD\uFF09", {
      message: String(error?.message ?? error).slice(0, 200)
    });
  }
  const stop = () => {
    try {
      visionHandle?.stop();
    } catch {
    }
    try {
      xyqHandle?.stop();
    } catch {
    }
  };
  try {
    if (typeof ctx.effect === "function") {
      ctx.effect(() => stop);
    } else if (typeof ctx.on === "function") {
      ctx.on("dispose", stop);
    }
  } catch {
  }
}
export {
  apply
};
