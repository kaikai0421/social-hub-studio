const STORAGE_KEY = "social_hub_studio_v2";

const PLATFORM_META = {
  xiaohongshu: { name: "小红书", region: "国内", defaultRatio: "3:4" },
  douyin: { name: "抖音", region: "国内", defaultRatio: "9:16" },
  wechat_channels: { name: "视频号", region: "国内", defaultRatio: "9:16" },
  bilibili: { name: "B站", region: "国内", defaultRatio: "16:9" },
  wechat_mp: { name: "公众号", region: "国内", defaultRatio: "2.35:1" },
  youtube: { name: "YouTube", region: "海外", defaultRatio: "16:9" },
  instagram: { name: "Instagram", region: "海外", defaultRatio: "4:5" },
  tiktok: { name: "TikTok", region: "海外", defaultRatio: "9:16" },
  x: { name: "X", region: "海外", defaultRatio: "16:9" },
};

const COVER_PRESETS = [
  { id: "3:4", label: "3:4 竖版封面", ratio: 3 / 4, platforms: "小红书主图 / 封面" },
  { id: "9:16", label: "9:16 全屏竖版", ratio: 9 / 16, platforms: "抖音 / 视频号 / TikTok / Shorts" },
  { id: "16:9", label: "16:9 横版宽屏", ratio: 16 / 9, platforms: "B站 / YouTube / X" },
  { id: "4:5", label: "4:5 信息流竖图", ratio: 4 / 5, platforms: "Instagram 帖子" },
  { id: "2.35:1", label: "2.35:1 头条宽封", ratio: 2.35, platforms: "微信公众号首图" },
  { id: "1:1", label: "1:1 方形", ratio: 1, platforms: "通用正方形" },
];

const STAGE_LABEL = {
  idea: "选题",
  review: "待审核",
  ready: "已锁定",
  publishing: "发布中",
  done: "已完成",
};

const KIND_LABEL = {
  video: "短视频",
  images: "图文",
};

const STATUS_BADGE = {
  published: { text: "已发布", cls: "ok" },
  draft_saved: { text: "已存草稿", cls: "ok" },
  skipped_duplicate: { text: "已发布", cls: "ok" },
  skipped_rate_limit: { text: "频控保护", cls: "warn" },
  needs_login: { text: "需重新登录", cls: "warn" },
  needs_captcha: { text: "风控熔断", cls: "err" },
  unsupported_media: { text: "形态不支持", cls: "warn" },
  failed: { text: "失败", cls: "err" },
};

const DEFAULT_MODELS = [
  { id: "openai", label: "OpenAI GPT-5.4 / 6.x", provider: "openai-compatible", baseUrl: "https://api.openai.com/v1", model: "gpt-5.4", apiKey: "", useProxy: true },
  { id: "claude", label: "Claude Sonnet 5.6", provider: "anthropic", baseUrl: "https://api.anthropic.com", model: "claude-sonnet-5-6", apiKey: "", useProxy: true },
  { id: "claude-opus", label: "Claude Opus 5.6", provider: "anthropic", baseUrl: "https://api.anthropic.com", model: "claude-opus-5-6", apiKey: "", useProxy: true },
  { id: "gemini", label: "Gemini 3 / 4", provider: "gemini", baseUrl: "https://generativelanguage.googleapis.com", model: "gemini-3-pro", apiKey: "", useProxy: true },
  { id: "deepseek", label: "DeepSeek V4 Pro", provider: "openai-compatible", baseUrl: "https://api.deepseek.com/v1", model: "deepseek-v4-pro", apiKey: "", useProxy: false },
  { id: "openrouter", label: "OpenRouter / 聚合中转", provider: "openai-compatible", baseUrl: "https://openrouter.ai/api/v1", model: "anthropic/claude-sonnet-4.6", apiKey: "", useProxy: true },
  { id: "custom", label: "自定义中转站 (OpenAI 兼容)", provider: "openai-compatible", baseUrl: "https://your-relay.example.com/v1", model: "gpt-5.4", apiKey: "", useProxy: false },
];

function loadLocalSettings() {
  const isLocalHost =
    ["127.0.0.1", "localhost"].includes(location.hostname) ||
    location.hostname.startsWith("172.") ||
    location.hostname.startsWith("192.168.");
  const fallback = {
    serverUrl: isLocalHost ? location.origin : "",
    accessToken: "",
    activeModelId: "openai",
    models: DEFAULT_MODELS,
  };
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (!raw) return fallback;
    return {
      ...fallback,
      ...raw,
      models: Array.isArray(raw.models) && raw.models.length > 0 ? raw.models : DEFAULT_MODELS,
    };
  } catch {
    return fallback;
  }
}

function saveLocalSettings(next) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}

const state = {
  settings: loadLocalSettings(),
  serverSettings: null,
  connected: false,
  view: "content", // content | editor | monitor | analytics | settings
  editorTab: "compose", // compose | cover
  stageFilter: "all",
  overview: null,
  posts: [],
  activePostId: null,
  activeOverridePlatform: null, // 点击某个平台预览时展开单平台专属覆写
  previews: [],
  ledger: [],
  jobs: [],
  analytics: { snapshots: [], lastOpenCliSync: null },
  chatOpen: false,
  chatMessages: [],
  chatSending: false,
  checkingHealth: false,
  // 封面可视化裁切器状态
  cropPreset: "3:4",
  cropSource: "",
  cropRect: { x: 0.1, y: 0.1, w: 0.6, h: 0.8 },
  cropImgNatural: { w: 1, h: 1 },
  cropCacheBust: Date.now(),
  // 远端拉取的模型下拉候选缓存（按 model index）
  fetchedModelOptions: {},
};

function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove("show"), 3000);
}

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function apiBase() {
  return (state.settings.serverUrl || "").replace(/\/$/, "");
}

async function api(path, opts = {}) {
  const base = apiBase();
  if (!base) throw new Error("请先在「设置」里填写 Mac 后端地址与访问口令");
  const headers = {
    "X-Access-Token": state.settings.accessToken || "",
    ...(opts.headers || {}),
  };
  if (
    opts.body &&
    !(opts.body instanceof Blob) &&
    !(opts.body instanceof File) &&
    !(opts.body instanceof ArrayBuffer)
  ) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(base + path, {
    ...opts,
    headers,
    body:
      opts.body && headers["Content-Type"] === "application/json" && typeof opts.body !== "string"
        ? JSON.stringify(opts.body)
        : opts.body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `请求失败 (${res.status})`);
  return data;
}

function mediaUrl(postId, relPath) {
  const token = encodeURIComponent(state.settings.accessToken || "");
  return `${apiBase()}/api/media/${encodeURIComponent(postId)}/${relPath}?token=${token}&v=${state.cropCacheBust}`;
}

function screenshotUrl(fileName) {
  const token = encodeURIComponent(state.settings.accessToken || "");
  return `${apiBase()}/api/screenshots/${encodeURIComponent(fileName)}?token=${token}`;
}

async function tryLocalBootstrap() {
  const isLoopback = location.hostname === "127.0.0.1" || location.hostname === "localhost";
  if (!isLoopback) return;
  if (state.settings.accessToken) return;
  try {
    const res = await fetch(`${location.origin}/api/bootstrap-local`);
    if (res.ok) {
      const data = await res.json();
      if (data.ok && data.accessToken) {
        state.settings.serverUrl = location.origin;
        state.settings.accessToken = data.accessToken;
        saveLocalSettings(state.settings);
      }
    }
  } catch {}
}

async function refreshAll() {
  await tryLocalBootstrap();
  const dot = document.getElementById("connDot");
  try {
    const [ov, pRes, lRes, aRes, jRes, sRes] = await Promise.all([
      api("/api/overview"),
      api("/api/posts"),
      api("/api/ledger"),
      api("/api/analytics"),
      api("/api/jobs"),
      api("/api/settings"),
    ]);
    state.connected = true;
    state.overview = ov;
    state.posts = pRes.posts || [];
    state.ledger = lRes.records || [];
    state.analytics = aRes || { snapshots: [] };
    state.jobs = jRes.jobs || [];
    state.serverSettings = sRes;

    if (sRes?.modelsConfig?.models?.length) {
      state.settings.models = sRes.modelsConfig.models;
      state.settings.activeModelId = sRes.modelsConfig.activeModelId || state.settings.activeModelId;
      saveLocalSettings(state.settings);
    }

    dot.className = "conn-dot online";
    const feishuBtn = document.getElementById("openFeishuBtn");
    if (ov.feishu?.url) {
      feishuBtn.style.display = "inline-flex";
      feishuBtn.onclick = () => window.open(ov.feishu.url, "_blank");
    }
  } catch {
    state.connected = false;
    dot.className = "conn-dot offline";
  }
  render();
}

function setView(view) {
  state.view = view;
  document.querySelectorAll("[data-view]").forEach((btn) => {
    const v = btn.getAttribute("data-view");
    btn.classList.toggle("active", v === view || (view === "editor" && v === "content"));
  });
  render();
}

function getActivePost() {
  return state.posts.find((p) => p.id === state.activePostId) || null;
}

async function openEditor(postId) {
  state.activePostId = postId;
  state.view = "editor";
  state.editorTab = "compose";
  state.activeOverridePlatform = null;
  await loadPreviews(postId);
  render();
}

async function loadPreviews(postId) {
  try {
    const res = await api(`/api/posts/${encodeURIComponent(postId)}/preview`);
    state.previews = res.previews || [];
  } catch {
    state.previews = [];
  }
}

async function createNewPost() {
  try {
    const res = await api("/api/posts", {
      method: "POST",
      body: {
        stage: "idea",
        kind: "images",
        title_zh: "新内容选题",
        body_zh: "",
        tags_zh: [],
      },
    });
    await refreshAll();
    await openEditor(res.post.id);
    toast(res.feishu?.ok ? "已新建并同步到飞书" : "已新建选题");
  } catch (err) {
    toast(err.message);
  }
}

/* ==================== Render Shell ==================== */
function render() {
  const titleEl = document.getElementById("pageTitle");
  const actionsEl = document.getElementById("topbarActions");
  const mainEl = document.getElementById("mainArea");

  if (state.view === "content") {
    titleEl.textContent = "内容";
    actionsEl.innerHTML = `
      <button class="btn btn-secondary" id="btnSyncFeishu">同步飞书</button>
      <button class="btn btn-primary" id="btnNewPost">新建内容</button>
    `;
    document.getElementById("btnNewPost").onclick = createNewPost;
    document.getElementById("btnSyncFeishu").onclick = syncAllFeishu;
    renderContentView(mainEl);
  } else if (state.view === "editor") {
    const post = getActivePost();
    titleEl.textContent = post ? post.title_zh || post.id : "编辑内容";
    actionsEl.innerHTML = `
      <button class="btn btn-ghost" id="btnBackList">返回</button>
      <button class="btn btn-secondary" id="btnSavePost">保存</button>
      <button class="btn btn-primary" id="btnRunPublish">一键发布</button>
    `;
    document.getElementById("btnBackList").onclick = () => setView("content");
    renderEditorView(mainEl, post);
  } else if (state.view === "monitor") {
    titleEl.textContent = "发布监控";
    actionsEl.innerHTML = `
      <button class="btn btn-primary" id="btnCheckHealth" ${state.checkingHealth ? "disabled" : ""}>
        ${state.checkingHealth ? "巡检中…" : "巡检登录态"}
      </button>
    `;
    document.getElementById("btnCheckHealth").onclick = runHealthCheck;
    renderMonitorView(mainEl);
  } else if (state.view === "analytics") {
    titleEl.textContent = "数据";
    actionsEl.innerHTML = `
      <button class="btn btn-secondary" id="btnSafeSync">低频拉取监控</button>
      <button class="btn btn-primary" id="btnAddMetricToggle">录入快照</button>
    `;
    document.getElementById("btnSafeSync").onclick = runOpenCliSync;
    renderAnalyticsView(mainEl);
  } else if (state.view === "settings") {
    titleEl.textContent = "设置与账号";
    actionsEl.innerHTML = `<button class="btn btn-primary" id="btnSaveSettings">保存全部设置</button>`;
    renderSettingsView(mainEl);
  }

  renderAgentModelSelect();
}

function renderDisconnectedBanner() {
  if (state.connected) return "";
  return `
    <div class="banner-notice">
      <div>未连接到你的 Mac 后端。请先在设置中填写后端地址与访问口令。</div>
      <button class="btn btn-primary btn-sm" id="goSettingsBtn">前往设置</button>
    </div>
  `;
}

/* ==================== 1. 内容列表 ==================== */
function renderContentView(el) {
  const counts = state.overview?.counts || { posts: 0, ready: 0, published: 0, attention: 0 };
  const bound = state.overview?.boundAccounts || {};
  const connectedCount = Object.values(bound).filter((b) => b.loggedIn).length;
  const stages = ["all", "idea", "review", "ready", "done"];
  const stageNames = { all: "全部", idea: "选题", review: "待审核", ready: "已锁定", done: "已完成" };

  const filtered =
    state.stageFilter === "all"
      ? state.posts
      : state.posts.filter((p) => (p.stage || "idea") === state.stageFilter);

  el.innerHTML = `
    ${renderDisconnectedBanner()}
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">已接入账号</div><div class="kpi-value">${connectedCount} / 9</div></div>
      <div class="kpi-card"><div class="kpi-label">内容总数</div><div class="kpi-value">${counts.posts}</div></div>
      <div class="kpi-card"><div class="kpi-label">已发布次数</div><div class="kpi-value">${counts.published}</div></div>
      <div class="kpi-card"><div class="kpi-label">需关注异常</div><div class="kpi-value">${counts.attention}</div></div>
    </div>

    <div class="filter-bar">
      ${stages
        .map(
          (s) =>
            `<button class="tab-btn ${state.stageFilter === s ? "active" : ""}" data-stage="${s}">${stageNames[s]}</button>`
        )
        .join("")}
    </div>

    <div class="post-grid">
      <button class="post-card post-card-new" id="cardNewPost">
        <span class="plus">+</span>
        <span>新建内容</span>
      </button>
      ${filtered
        .map((p) => {
          const pubCount = (p.ledger || []).filter((r) => r.status === "published" || r.status === "draft_saved").length;
          const targetCount = (p.targets || []).length;
          const cropCount = Object.keys(p.cover_crops || {}).length;
          return `
            <div class="post-card" data-post-id="${esc(p.id)}">
              <div class="post-card-top">
                <span class="badge">${STAGE_LABEL[p.stage || "idea"]}</span>
                <span class="badge">${KIND_LABEL[p.kind] || "短视频"}</span>
              </div>
              <h3 class="post-title">${esc(p.title_zh || p.id)}</h3>
              <div class="post-meta">
                <span>目标 ${targetCount} 平台</span>
                <span>已送达 ${pubCount}</span>
                ${cropCount > 0 ? `<span>已裁切 ${cropCount} 版封面</span>` : ""}
              </div>
            </div>
          `;
        })
        .join("")}
    </div>
  `;

  document.getElementById("goSettingsBtn")?.addEventListener("click", () => setView("settings"));
  document.getElementById("cardNewPost").onclick = createNewPost;
  el.querySelectorAll("[data-stage]").forEach((btn) => {
    btn.onclick = () => {
      state.stageFilter = btn.getAttribute("data-stage");
      render();
    };
  });
  el.querySelectorAll("[data-post-id]").forEach((card) => {
    card.onclick = () => openEditor(card.getAttribute("data-post-id"));
  });
}

/* ==================== 2. 内容编辑 + 素材拖拽排序/删除 + 可视化封面裁切工作台 ==================== */
function renderEditorView(el, post) {
  if (!post) {
    el.innerHTML = `<div class="panel">未找到该内容。<button class="btn btn-secondary btn-sm" id="backEmpty">返回列表</button></div>`;
    document.getElementById("backEmpty").onclick = () => setView("content");
    return;
  }

  const cropCount = Object.keys(post.cover_crops || {}).length;
  el.innerHTML = `
    <div class="filter-bar">
      <button class="tab-btn ${state.editorTab === "compose" ? "active" : ""}" data-edtab="compose">素材与文案</button>
      <button class="tab-btn ${state.editorTab === "cover" ? "active" : ""}" data-edtab="cover">封面可视化裁切 ${cropCount > 0 ? `(${cropCount})` : ""}</button>
    </div>
    <div id="editorBody"></div>
  `;

  el.querySelectorAll("[data-edtab]").forEach((btn) => {
    btn.onclick = () => {
      state.editorTab = btn.getAttribute("data-edtab");
      render();
    };
  });

  const bodyEl = document.getElementById("editorBody");
  if (state.editorTab === "cover") {
    renderCoverStudio(bodyEl, post);
  } else {
    renderComposeStudio(bodyEl, post);
  }
}

function renderComposeStudio(el, post) {
  const allKeys = Object.keys(PLATFORM_META);
  const selectedTargets = new Set(post.targets || []);
  const bound = state.overview?.boundAccounts || {};
  const images = post.images || [];

  el.innerHTML = `
    <div class="editor-grid">
      <div class="panel">
        <div class="panel-head">
          <h2 class="panel-title">素材与母版文案</h2>
          <button class="btn btn-secondary btn-sm" id="btnAskAgentRewrite">Agent 改写</button>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px">
          <div class="field">
            <label>流程状态</label>
            <select id="edStage" class="select">
              ${Object.entries(STAGE_LABEL)
                .map(([k, v]) => `<option value="${k}" ${(post.stage || "idea") === k ? "selected" : ""}>${v}</option>`)
                .join("")}
            </select>
          </div>
          <div class="field">
            <label>内容形态</label>
            <select id="edKind" class="select">
              <option value="video" ${post.kind === "video" ? "selected" : ""}>短视频</option>
              <option value="images" ${post.kind === "images" ? "selected" : ""}>图文（多图）</option>
            </select>
          </div>
          <div class="field">
            <label>定时发布（可选）</label>
            <input id="edScheduleAt" class="input" type="datetime-local" value="${esc((post.schedule_at || "").slice(0, 16))}" />
          </div>
        </div>

        <!-- 素材管理区：上传 + 拖拽交换位置 + 左右移位 + 设为封面 + 删除 -->
        <div class="field">
          <label>素材管理（拖拽卡片可直接交换顺序，支持删除与指定封面底图）</label>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <label class="btn btn-secondary btn-sm">上传视频 / 多图<input id="uploadMediaInput" type="file" multiple accept="video/*,image/*" style="display:none" /></label>
            <label class="btn btn-secondary btn-sm">单独上传封面底图<input id="uploadCoverInput" type="file" accept="image/*" style="display:none" /></label>
            ${post.video ? `<button class="btn btn-secondary btn-sm" id="btnExtractFrame">从视频截封面帧</button>` : ""}
            ${post.cover || images.length > 0 ? `<button class="btn btn-secondary btn-sm" id="btnJumpCoverTab">去裁切各平台封面</button>` : ""}
          </div>

          ${post.video
            ? `
            <div class="media-manager-grid" style="grid-template-columns:minmax(180px,240px)">
              <div class="media-card">
                <div class="media-card-thumb" style="aspect-ratio:16/9">
                  <video src="${mediaUrl(post.id, post.video)}" muted playsinline controls></video>
                  <span class="media-idx">视频</span>
                </div>
                <div class="media-card-bar">
                  <span style="font-size:11px;color:var(--ink-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(post.video.split("/").pop())}</span>
                  <button type="button" class="icon-mini del" data-del-video="1">删</button>
                </div>
              </div>
            </div>
          `
            : ""}

          ${images.length > 0
            ? `
            <div class="media-manager-grid" id="mediaSortableGrid">
              ${images
                .map((img, idx) => {
                  const isCover = post.cover === img;
                  return `
                    <div class="media-card ${isCover ? "is-cover" : ""}" draggable="true" data-img-idx="${idx}" data-img-path="${esc(img)}">
                      <div class="media-card-thumb">
                        <img src="${mediaUrl(post.id, img)}" alt="图 ${idx + 1}" />
                        <span class="media-idx">${idx + 1}</span>
                        ${isCover ? `<span class="media-cover-tag">封面</span>` : ""}
                      </div>
                      <div class="media-card-bar">
                        <div style="display:flex;gap:3px">
                          <button type="button" class="icon-mini" data-move-left="${idx}" ${idx === 0 ? "disabled" : ""} title="前移">←</button>
                          <button type="button" class="icon-mini" data-move-right="${idx}" ${idx === images.length - 1 ? "disabled" : ""} title="后移">→</button>
                          <button type="button" class="icon-mini" data-set-cover="${esc(img)}" title="设为封面底图">封</button>
                        </div>
                        <button type="button" class="icon-mini del" data-del-img="${esc(img)}" title="删除">删</button>
                      </div>
                    </div>
                  `;
                })
                .join("")}
            </div>
          `
            : ""}

          ${post.cover && !images.includes(post.cover)
            ? `
            <div style="display:flex;align-items:center;gap:10px;margin-top:8px;padding:8px;border:1px solid var(--border);border-radius:8px">
              <img src="${mediaUrl(post.id, post.cover)}" style="width:44px;height:44px;object-fit:cover;border-radius:6px" />
              <span style="font-size:12px;color:var(--ink-2);flex:1">当前独立封面底图：${esc(post.cover.split("/").pop())}</span>
              <button type="button" class="btn btn-secondary btn-xs" id="btnCropStandaloneCover">裁切</button>
              <button type="button" class="icon-mini del" data-del-cover="1">删</button>
            </div>
          `
            : ""}
        </div>

        <div class="field">
          <label>中文标题（国内 5 平台，建议 ≤20 字）</label>
          <input id="edTitleZh" class="input" value="${esc(post.title_zh || "")}" />
        </div>
        <div class="field">
          <label>中文正文</label>
          <textarea id="edBodyZh" class="textarea">${esc(post.body_zh || "")}</textarea>
        </div>
        <div class="field">
          <label>中文标签（空格或逗号分隔）</label>
          <input id="edTagsZh" class="input" value="${esc((post.tags_zh || []).join(" "))}" />
        </div>

        <div class="field">
          <label>英文标题（海外平台，不填回退中文）</label>
          <input id="edTitleEn" class="input" value="${esc(post.title_en || "")}" />
        </div>
        <div class="field">
          <label>英文正文</label>
          <textarea id="edBodyEn" class="textarea">${esc(post.body_en || "")}</textarea>
        </div>
        <div class="field">
          <label>英文标签（空格分隔）</label>
          <input id="edTagsEn" class="input" value="${esc((post.tags_en || []).join(" "))}" />
        </div>

        <div class="field">
          <label>分发平台</label>
          <div class="platform-pills">
            ${allKeys
              .map((k) => {
                const b = bound[k];
                const label = b?.displayName && b.loggedIn ? `${PLATFORM_META[k].name} · ${b.displayName}` : PLATFORM_META[k].name;
                return `<button type="button" class="pill ${selectedTargets.has(k) ? "selected" : ""}" data-target="${k}">${esc(label)}</button>`;
              })
              .join("")}
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:16px;flex-wrap:wrap;gap:8px">
          <button class="btn btn-ghost btn-sm" id="btnDeletePost" style="color:var(--err)">删除此选题</button>
          <div style="display:flex;gap:8px">
            <button class="btn btn-secondary btn-sm" id="btnDryRun">预演校验</button>
            <button class="btn btn-secondary btn-sm" id="btnPublishDraft">全部存草稿</button>
          </div>
        </div>
      </div>

      <!-- 右侧：发前各平台实时预览（含真实比例封面缩略 + 点击展开单平台独立覆写） -->
      <div class="panel preview-sticky">
        <div class="panel-head">
          <h2 class="panel-title">各平台发前预览与微调</h2>
          <button class="btn btn-ghost btn-sm" id="btnRefreshPreview">刷新</button>
        </div>
        <div class="preview-list">
          ${state.previews.length === 0
            ? `<div style="color:var(--ink-2);font-size:13px">保存后在此查看各平台截断、标签与封面比例预览。</div>`
            : state.previews
                .map((pv) => {
                  const isEditingOv = state.activeOverridePlatform === pv.platform;
                  const ov = post.overrides?.[pv.platform] || {};
                  const presetObj = COVER_PRESETS.find((c) => c.id === pv.coverPreset) || COVER_PRESETS[0];
                  return `
                  <div class="preview-row ${isEditingOv ? "active-override" : ""}">
                    <div class="preview-row-head">
                      <strong>${PLATFORM_META[pv.platform]?.name || pv.platform}</strong>
                      <div style="display:flex;gap:6px;align-items:center">
                        <span class="badge ${pv.hasCustomCrop ? "ok" : ""}">${pv.coverPreset}${pv.hasCustomCrop ? " 已裁切" : ""}</span>
                        <span class="badge">${pv.mode === "draft" ? "草稿" : "直发"}</span>
                        <button type="button" class="btn btn-secondary btn-xs" data-toggle-ov="${pv.platform}">${isEditingOv ? "收起" : "微调"}</button>
                      </div>
                    </div>
                    <div class="preview-row-body">
                      <div class="preview-cover-box" style="aspect-ratio:${presetObj.ratio}">
                        ${pv.coverPreviewRel ? `<img src="${mediaUrl(post.id, pv.coverPreviewRel)}" alt="封面" />` : `<span style="font-size:10px;color:var(--ink-3)">无封面</span>`}
                      </div>
                      <div style="min-width:0">
                        <div class="preview-title">${esc(pv.title)}</div>
                        <div class="preview-body">${esc(pv.fullText || "（无正文）")}</div>
                      </div>
                    </div>
                    ${isEditingOv
                      ? `
                      <div style="border-top:1px solid var(--border);padding-top:10px;margin-top:4px;display:flex;flex-direction:column;gap:8px">
                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
                          <div class="field" style="margin:0"><label>专属发布模式</label>
                            <select class="select ov-mode" data-ovp="${pv.platform}" style="height:30px;padding:2px 8px;font-size:12px">
                              <option value="">跟随全局默认</option>
                              <option value="publish" ${ov.mode === "publish" ? "selected" : ""}>全自动直发</option>
                              <option value="draft" ${ov.mode === "draft" ? "selected" : ""}>存草稿箱</option>
                            </select>
                          </div>
                          <div class="field" style="margin:0"><label>封面比例</label>
                            <select class="select ov-preset" data-ovp="${pv.platform}" style="height:30px;padding:2px 8px;font-size:12px">
                              ${COVER_PRESETS.map((cp) => `<option value="${cp.id}" ${(ov.cover_preset || pv.coverPreset) === cp.id ? "selected" : ""}>${cp.id}</option>`).join("")}
                            </select>
                          </div>
                        </div>
                        <div class="field" style="margin:0"><label>该平台专属标题（留空用母版）</label><input class="input ov-title" data-ovp="${pv.platform}" value="${esc(ov.title || "")}" style="height:32px;font-size:13px" /></div>
                        <div class="field" style="margin:0"><label>该平台专属正文（留空用母版）</label><textarea class="textarea ov-body" data-ovp="${pv.platform}" style="min-height:64px;font-size:13px">${esc(ov.body || "")}</textarea></div>
                        <div style="display:flex;justify-content:space-between">
                          <button type="button" class="btn btn-secondary btn-xs" data-jump-crop="${ov.cover_preset || pv.coverPreset}">去裁切 ${ov.cover_preset || pv.coverPreset} 封面</button>
                          <button type="button" class="btn btn-primary btn-xs" data-save-ov="${pv.platform}">保存该平台微调</button>
                        </div>
                      </div>
                    `
                      : ""}
                  </div>
                `;
                })
                .join("")}
        </div>
      </div>
    </div>
  `;

  // 平台目标勾选
  el.querySelectorAll("[data-target]").forEach((btn) => {
    btn.onclick = () => btn.classList.toggle("selected");
  });

  // 单平台微调展开/保存
  el.querySelectorAll("[data-toggle-ov]").forEach((btn) => {
    btn.onclick = () => {
      const p = btn.getAttribute("data-toggle-ov");
      state.activeOverridePlatform = state.activeOverridePlatform === p ? null : p;
      render();
    };
  });
  el.querySelectorAll("[data-jump-crop]").forEach((btn) => {
    btn.onclick = () => {
      state.cropPreset = btn.getAttribute("data-jump-crop");
      state.editorTab = "cover";
      render();
    };
  });
  el.querySelectorAll("[data-save-ov]").forEach((btn) => {
    btn.onclick = async () => {
      const p = btn.getAttribute("data-save-ov");
      const nextOverrides = { ...(post.overrides || {}) };
      const modeVal = el.querySelector(`.ov-mode[data-ovp="${p}"]`).value;
      const presetVal = el.querySelector(`.ov-preset[data-ovp="${p}"]`).value;
      const titleVal = el.querySelector(`.ov-title[data-ovp="${p}"]`).value.trim();
      const bodyVal = el.querySelector(`.ov-body[data-ovp="${p}"]`).value.trim();
      nextOverrides[p] = {
        ...(nextOverrides[p] || {}),
        mode: modeVal || undefined,
        cover_preset: presetVal || undefined,
        title: titleVal || undefined,
        body: bodyVal || undefined,
      };
      await api(`/api/posts/${encodeURIComponent(post.id)}`, {
        method: "PUT",
        body: { overrides: nextOverrides },
      });
      await refreshAll();
      await loadPreviews(post.id);
      toast(`已保存 ${PLATFORM_META[p].name} 专属微调`);
      render();
    };
  });

  // 拖拽重排图片 + 左右按钮交换 + 设封面 + 删除
  const applyReorder = async (nextImages, nextCover) => {
    await api(`/api/posts/${encodeURIComponent(post.id)}/media/reorder`, {
      method: "PUT",
      body: {
        ...(nextImages ? { images: nextImages } : {}),
        ...(nextCover !== undefined ? { cover: nextCover } : {}),
      },
    });
    await refreshAll();
    await loadPreviews(post.id);
    render();
  };

  let dragFromIdx = null;
  el.querySelectorAll("#mediaSortableGrid .media-card").forEach((card) => {
    card.addEventListener("dragstart", () => {
      dragFromIdx = Number(card.getAttribute("data-img-idx"));
      card.classList.add("dragging");
    });
    card.addEventListener("dragend", () => {
      card.classList.remove("dragging");
      el.querySelectorAll(".drag-over").forEach((c) => c.classList.remove("drag-over"));
    });
    card.addEventListener("dragover", (e) => {
      e.preventDefault();
      card.classList.add("drag-over");
    });
    card.addEventListener("dragleave", () => card.classList.remove("drag-over"));
    card.addEventListener("drop", async (e) => {
      e.preventDefault();
      card.classList.remove("drag-over");
      const toIdx = Number(card.getAttribute("data-img-idx"));
      if (dragFromIdx === null || dragFromIdx === toIdx) return;
      const arr = [...images];
      const [moved] = arr.splice(dragFromIdx, 1);
      arr.splice(toIdx, 0, moved);
      await applyReorder(arr);
      toast("已调整图片顺序");
    });
  });

  el.querySelectorAll("[data-move-left]").forEach((btn) => {
    btn.onclick = async () => {
      const idx = Number(btn.getAttribute("data-move-left"));
      if (idx <= 0) return;
      const arr = [...images];
      [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
      await applyReorder(arr);
    };
  });
  el.querySelectorAll("[data-move-right]").forEach((btn) => {
    btn.onclick = async () => {
      const idx = Number(btn.getAttribute("data-move-right"));
      if (idx >= images.length - 1) return;
      const arr = [...images];
      [arr[idx + 1], arr[idx]] = [arr[idx], arr[idx + 1]];
      await applyReorder(arr);
    };
  });
  el.querySelectorAll("[data-set-cover]").forEach((btn) => {
    btn.onclick = async () => {
      const imgPath = btn.getAttribute("data-set-cover");
      await applyReorder(null, imgPath);
      toast("已设为封面底图");
    };
  });
  el.querySelectorAll("[data-del-img]").forEach((btn) => {
    btn.onclick = async () => {
      const imgPath = btn.getAttribute("data-del-img");
      await api(`/api/posts/${encodeURIComponent(post.id)}/media`, {
        method: "DELETE",
        body: { file: imgPath, role: "image" },
      });
      await refreshAll();
      await loadPreviews(post.id);
      toast("已删除图片");
      render();
    };
  });
  el.querySelector("[data-del-video]")?.addEventListener("click", async () => {
    await api(`/api/posts/${encodeURIComponent(post.id)}/media`, {
      method: "DELETE",
      body: { file: post.video, role: "video" },
    });
    await refreshAll();
    toast("已删除视频");
    render();
  });
  el.querySelector("[data-del-cover]")?.addEventListener("click", async () => {
    await api(`/api/posts/${encodeURIComponent(post.id)}/media`, {
      method: "DELETE",
      body: { file: post.cover, role: "cover" },
    });
    await refreshAll();
    toast("已移除封面底图");
    render();
  });

  document.getElementById("btnJumpCoverTab")?.addEventListener("click", () => {
    state.editorTab = "cover";
    render();
  });
  document.getElementById("btnCropStandaloneCover")?.addEventListener("click", () => {
    state.editorTab = "cover";
    render();
  });
  document.getElementById("btnExtractFrame")?.addEventListener("click", async () => {
    try {
      toast("正在从视频抽取高清封面帧…");
      await api(`/api/posts/${encodeURIComponent(post.id)}/extract-frame`, {
        method: "POST",
        body: { sec: 0.5 },
      });
      await refreshAll();
      state.editorTab = "cover";
      toast("已抽取视频帧作为封面底图，可直接裁切各平台尺寸");
      render();
    } catch (err) {
      toast(err.message);
    }
  });

  const collectForm = () => {
    const targets = [...el.querySelectorAll("[data-target].selected")].map((b) => b.getAttribute("data-target"));
    const splitTags = (v) => v.split(/[\s,，#]+/).map((s) => s.trim()).filter(Boolean);
    const sched = document.getElementById("edScheduleAt").value;
    return {
      stage: document.getElementById("edStage").value,
      kind: document.getElementById("edKind").value,
      schedule_at: sched ? new Date(sched).toISOString() : undefined,
      title_zh: document.getElementById("edTitleZh").value,
      body_zh: document.getElementById("edBodyZh").value,
      tags_zh: splitTags(document.getElementById("edTagsZh").value),
      title_en: document.getElementById("edTitleEn").value,
      body_en: document.getElementById("edBodyEn").value,
      tags_en: splitTags(document.getElementById("edTagsEn").value),
      targets,
    };
  };

  const saveCurrent = async (silent = false) => {
    const res = await api(`/api/posts/${encodeURIComponent(post.id)}`, {
      method: "PUT",
      body: collectForm(),
    });
    await refreshAll();
    await loadPreviews(post.id);
    if (!silent) toast(res.feishu?.ok ? "已保存并同步到飞书" : "已保存");
    render();
  };

  document.getElementById("btnSavePost").onclick = () => saveCurrent(false).catch((e) => toast(e.message));
  document.getElementById("btnRefreshPreview").onclick = () => saveCurrent(true).catch((e) => toast(e.message));
  document.getElementById("btnAskAgentRewrite").onclick = () => {
    toggleChat(true);
    triggerQuickPrompt("rewrite");
  };

  const handleUpload = async (files, role) => {
    for (const file of files) {
      await api(`/api/posts/${encodeURIComponent(post.id)}/upload?role=${role}`, {
        method: "POST",
        headers: { "X-File-Name": encodeURIComponent(file.name) },
        body: file,
      });
    }
    toast("素材上传完成");
    await refreshAll();
    await loadPreviews(post.id);
    render();
  };

  document.getElementById("uploadMediaInput").onchange = (e) =>
    handleUpload(e.target.files, "auto").catch((err) => toast(err.message));
  document.getElementById("uploadCoverInput").onchange = (e) =>
    handleUpload(e.target.files, "cover").catch((err) => toast(err.message));

  const startPublishJob = async (opts) => {
    try {
      await saveCurrent(true);
      const res = await api(`/api/posts/${encodeURIComponent(post.id)}/publish`, {
        method: "POST",
        body: opts,
      });
      toast("发布任务已启动");
      setView("monitor");
      pollJob(res.job.id);
    } catch (err) {
      toast(err.message);
    }
  };

  document.getElementById("btnDryRun").onclick = () => startPublishJob({ dryRun: true, noStagger: true });
  document.getElementById("btnPublishDraft").onclick = () => startPublishJob({ forceDraft: true, noStagger: false });
  document.getElementById("btnRunPublish").onclick = () => startPublishJob({ noStagger: false });

  document.getElementById("btnDeletePost").onclick = async () => {
    if (!confirm(`确定删除「${post.title_zh || post.id}」？`)) return;
    await api(`/api/posts/${encodeURIComponent(post.id)}`, { method: "DELETE" });
    state.activePostId = null;
    await refreshAll();
    setView("content");
    toast("已删除");
  };
}

/* ==================== 2B. 可视化多平台封面裁切工作台（原生 Pointer 交互 + 锁比例 + 真像素 FFmpeg 导出） ==================== */
function computeMaxCenteredCrop(imgW, imgH, targetRatio) {
  const imgRatio = imgW / imgH;
  let w, h;
  if (imgRatio > targetRatio) {
    h = 1;
    w = targetRatio / imgRatio;
  } else {
    w = 1;
    h = imgRatio / targetRatio;
  }
  return {
    x: Number(((1 - w) / 2).toFixed(4)),
    y: Number(((1 - h) / 2).toFixed(4)),
    w: Number(w.toFixed(4)),
    h: Number(h.toFixed(4)),
  };
}

function renderCoverStudio(el, post) {
  const candidates = [];
  if (post.cover) candidates.push(post.cover);
  for (const img of post.images || []) {
    if (!candidates.includes(img)) candidates.push(img);
  }

  if (candidates.length === 0) {
    el.innerHTML = `
      <div class="panel" style="display:flex;align-items:center;justify-content:space-between;gap:12px">
        <div>还没有可用于裁切的图片。请先上传封面图、图片素材，或从视频中截取一帧。</div>
        <button class="btn btn-primary btn-sm" id="backToUpload">返回上传素材</button>
      </div>
    `;
    document.getElementById("backToUpload").onclick = () => {
      state.editorTab = "compose";
      render();
    };
    return;
  }

  if (!state.cropSource || !candidates.includes(state.cropSource)) {
    state.cropSource = post.cover || candidates[0];
  }

  const presetObj = COVER_PRESETS.find((c) => c.id === state.cropPreset) || COVER_PRESETS[0];
  const savedCrops = post.cover_crops || {};

  el.innerHTML = `
    <div class="cropper-shell">
      <div class="panel">
        <div class="panel-head">
          <h2 class="panel-title">可视化裁切 · ${presetObj.label}（${presetObj.platforms}）</h2>
          <div style="display:flex;gap:8px;align-items:center">
            ${candidates.length > 1
              ? `<select id="cropSourceSelect" class="select" style="height:30px;padding:2px 8px;font-size:12px;width:160px">
                  ${candidates.map((c, idx) => `<option value="${esc(c)}" ${c === state.cropSource ? "selected" : ""}>底图 ${idx + 1}: ${esc(c.split("/").pop())}</option>`).join("")}
                </select>`
              : ""}
            <button class="btn btn-secondary btn-sm" id="btnResetCrop">居中铺满</button>
            <button class="btn btn-primary btn-sm" id="btnSaveCrop">保存此比例封面</button>
          </div>
        </div>

        <div class="crop-stage-wrap">
          <div class="crop-stage" id="cropStage">
            <img id="cropImg" src="${mediaUrl(post.id, state.cropSource)}" alt="封面源图" draggable="false" />
            <div class="crop-box" id="cropBox">
              <div class="crop-grid-v1"></div>
              <div class="crop-grid-v2"></div>
              <div class="crop-grid-h1"></div>
              <div class="crop-grid-h2"></div>
              <div class="crop-handle nw" data-handle="nw"></div>
              <div class="crop-handle ne" data-handle="ne"></div>
              <div class="crop-handle sw" data-handle="sw"></div>
              <div class="crop-handle se" data-handle="se"></div>
            </div>
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;font-size:12px;color:var(--ink-2)">
          <span>拖动白框调整构图位置，拖动四角等比缩放范围（严格锁定 ${presetObj.id} 比例）</span>
          <span id="cropReadout" style="font-variant-numeric:tabular-nums"></span>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <h2 class="panel-title">各平台封面比例</h2>
          <button class="btn btn-secondary btn-sm" id="btnBatchAutoCrop">一键生成全套</button>
        </div>
        <div class="crop-ratio-list">
          ${COVER_PRESETS.map((cp) => {
            const done = savedCrops[cp.id];
            return `
              <button type="button" class="crop-ratio-item ${cp.id === state.cropPreset ? "active" : ""}" data-select-preset="${cp.id}">
                <div style="min-width:0">
                  <div style="font-weight:600;font-size:13px">${cp.label}</div>
                  <div style="font-size:12px;color:var(--ink-2)">${cp.platforms}</div>
                  <div style="margin-top:4px"><span class="badge ${done?.output ? "ok" : ""}">${done?.output ? "已生成" : "未裁切"}</span></div>
                </div>
                ${done?.output ? `<img class="crop-mini-prev" src="${mediaUrl(post.id, done.output)}" alt="${cp.id}" />` : `<div class="crop-mini-prev" style="display:flex;align-items:center;justify-content:center;font-size:11px;color:var(--ink-3)">${cp.id}</div>`}
              </button>
            `;
          }).join("")}
        </div>
      </div>
    </div>
  `;

  const imgEl = document.getElementById("cropImg");
  const boxEl = document.getElementById("cropBox");
  const readoutEl = document.getElementById("cropReadout");

  const paintBox = () => {
    const r = state.cropRect;
    boxEl.style.left = (r.x * 100).toFixed(3) + "%";
    boxEl.style.top = (r.y * 100).toFixed(3) + "%";
    boxEl.style.width = (r.w * 100).toFixed(3) + "%";
    boxEl.style.height = (r.h * 100).toFixed(3) + "%";
    const pxW = Math.round(r.w * state.cropImgNatural.w);
    const pxH = Math.round(r.h * state.cropImgNatural.h);
    readoutEl.textContent = `选区约 ${pxW} × ${pxH} px`;
  };

  const initCropForImage = () => {
    const nw = imgEl.naturalWidth || 1000;
    const nh = imgEl.naturalHeight || 1000;
    state.cropImgNatural = { w: nw, h: nh };
    const existing = savedCrops[presetObj.id];
    if (existing && existing.source === state.cropSource) {
      state.cropRect = { x: existing.x, y: existing.y, w: existing.w, h: existing.h };
    } else {
      state.cropRect = computeMaxCenteredCrop(nw, nh, presetObj.ratio);
    }
    paintBox();
  };

  if (imgEl.complete && imgEl.naturalWidth > 0) initCropForImage();
  else imgEl.onload = initCropForImage;

  // 指针拖拽（移动框 / 四角等比缩放）
  let dragMode = null; // "move" | "nw" | "ne" | "sw" | "se"
  let startPt = null;
  let startRect = null;

  boxEl.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    const handle = e.target.getAttribute?.("data-handle");
    dragMode = handle || "move";
    startPt = { x: e.clientX, y: e.clientY };
    startRect = { ...state.cropRect };
    boxEl.setPointerCapture(e.pointerId);
  });

  boxEl.addEventListener("pointermove", (e) => {
    if (!dragMode || !startPt || !startRect) return;
    const rect = imgEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dx = (e.clientX - startPt.x) / rect.width;
    const dy = (e.clientY - startPt.y) / rect.height;
    const imgRatio = state.cropImgNatural.w / state.cropImgNatural.h;
    const targetRatio = presetObj.ratio;

    if (dragMode === "move") {
      const nx = Math.max(0, Math.min(1 - startRect.w, startRect.x + dx));
      const ny = Math.max(0, Math.min(1 - startRect.h, startRect.y + dy));
      state.cropRect = { ...startRect, x: nx, y: ny };
    } else {
      // 等比缩放：保持 (w * imgW) / (h * imgH) = targetRatio => h = w * imgRatio / targetRatio
      const signX = dragMode.includes("e") ? 1 : -1;
      const deltaW = signX * dx;
      let nw = Math.max(0.15, Math.min(1, startRect.w + deltaW));
      let nh = (nw * imgRatio) / targetRatio;
      if (nh > 1) {
        nh = 1;
        nw = (nh * targetRatio) / imgRatio;
      }
      if (nh < 0.15) {
        nh = 0.15;
        nw = (nh * targetRatio) / imgRatio;
      }
      let nx = dragMode.includes("w") ? startRect.x + (startRect.w - nw) : startRect.x;
      let ny = dragMode.includes("n") ? startRect.y + (startRect.h - nh) : startRect.y;
      nx = Math.max(0, Math.min(1 - nw, nx));
      ny = Math.max(0, Math.min(1 - nh, ny));
      state.cropRect = { x: nx, y: ny, w: nw, h: nh };
    }
    paintBox();
  });

  boxEl.addEventListener("pointerup", (e) => {
    dragMode = null;
    try { boxEl.releasePointerCapture(e.pointerId); } catch {}
  });

  document.getElementById("cropSourceSelect")?.addEventListener("change", (e) => {
    state.cropSource = e.target.value;
    render();
  });

  document.getElementById("btnResetCrop").onclick = () => {
    state.cropRect = computeMaxCenteredCrop(state.cropImgNatural.w, state.cropImgNatural.h, presetObj.ratio);
    paintBox();
  };

  document.getElementById("btnSaveCrop").onclick = async () => {
    try {
      toast(`正在导出 ${presetObj.id} 封面…`);
      await api(`/api/posts/${encodeURIComponent(post.id)}/cover-crop`, {
        method: "POST",
        body: {
          preset: presetObj.id,
          crop: { ...state.cropRect, source: state.cropSource },
        },
      });
      state.cropCacheBust = Date.now();
      await refreshAll();
      await loadPreviews(post.id);
      toast(`已保存 ${presetObj.id} 高清封面`);
      render();
    } catch (err) {
      toast(err.message);
    }
  };

  document.getElementById("btnBatchAutoCrop").onclick = async () => {
    try {
      toast("正在按当前底图批量生成 5 套常用平台封面…");
      for (const cp of COVER_PRESETS.slice(0, 5)) {
        const autoRect = computeMaxCenteredCrop(state.cropImgNatural.w, state.cropImgNatural.h, cp.ratio);
        await api(`/api/posts/${encodeURIComponent(post.id)}/cover-crop`, {
          method: "POST",
          body: { preset: cp.id, crop: { ...autoRect, source: state.cropSource } },
        });
      }
      state.cropCacheBust = Date.now();
      await refreshAll();
      await loadPreviews(post.id);
      toast("已生成全部 5 套比例封面，可点击任意一项微调构图");
      render();
    } catch (err) {
      toast(err.message);
    }
  };

  el.querySelectorAll("[data-select-preset]").forEach((btn) => {
    btn.onclick = () => {
      state.cropPreset = btn.getAttribute("data-select-preset");
      render();
    };
  });

  document.getElementById("btnSavePost").onclick = () => document.getElementById("btnSaveCrop").click();
  document.getElementById("btnRunPublish").onclick = () => {
    state.editorTab = "compose";
    render();
    toast("已切回素材与文案页，确认后点击一键发布");
  };
}

/* ==================== 3. 发布监控 ==================== */
function renderMonitorView(el) {
  const health = state.overview?.health;
  const bound = state.overview?.boundAccounts || {};
  const latestJob = state.jobs[0];

  el.innerHTML = `
    ${renderDisconnectedBanner()}

    <div class="panel">
      <div class="panel-head">
        <h2 class="panel-title">已接入账号与登录健康度</h2>
        <span style="font-size:12px;color:var(--ink-2)">${health ? "上次巡检 " + health.checkedAt.slice(0, 19).replace("T", " ") : "已导入 8 个实名登录态"}</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>平台</th><th>已绑定账号</th><th>默认模式</th><th>登录状态</th><th>操作</th></tr></thead>
          <tbody>
            ${Object.entries(state.overview?.platforms || {})
              .map(([id, cfg]) => {
                const b = bound[id] || {};
                const h = health?.results?.find((r) => r.platform === id);
                const isLogged = h ? h.loggedIn : Boolean(b.loggedIn);
                const badge = !cfg.enabled
                  ? `<span class="badge">已停用</span>`
                  : isLogged
                  ? `<span class="badge ok">登录有效</span>`
                  : `<span class="badge err">需登录</span>`;
                const accLabel = b.displayName ? `${b.displayName}${b.handle ? " · " + b.handle : ""}` : "未绑定";
                return `
                  <tr>
                    <td><strong>${esc(cfg.name)}</strong></td>
                    <td>${esc(accLabel)}</td>
                    <td>${cfg.mode === "draft" ? "草稿" : "直发"}</td>
                    <td>${badge}</td>
                    <td><button class="btn btn-secondary btn-sm" data-open-login="${id}">重新扫码</button></td>
                  </tr>
                `;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    </div>

    ${latestJob
      ? `
      <div class="panel">
        <div class="panel-head">
          <h2 class="panel-title">最近发布任务 · ${esc(latestJob.postId)}</h2>
          <div style="display:flex;gap:8px;align-items:center">
            ${latestJob.status === "running" ? `<button class="btn btn-danger btn-xs" id="btnStopRunningJob">停止任务</button>` : ""}
            <span class="badge ${latestJob.status === "done" ? "ok" : latestJob.status === "error" ? "err" : "warn"}">${latestJob.status === "running" ? "执行中" : latestJob.status === "done" ? "已结束" : "异常"}</span>
          </div>
        </div>
        <div class="log-box">${esc((latestJob.logs || []).join("\n") || "等待日志…")}</div>
      </div>
    `
      : ""}

    <div class="panel">
      <div class="panel-head">
        <h2 class="panel-title">发布台账与现场截图</h2>
        <button class="btn btn-secondary btn-sm" id="btnRefreshMonitor">刷新</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>时间</th><th>任务</th><th>平台</th><th>状态</th><th>说明</th><th>截图</th></tr></thead>
          <tbody>
            ${state.ledger.length === 0
              ? `<tr><td colspan="6" style="color:var(--ink-2)">暂无发布记录</td></tr>`
              : state.ledger
                  .map((r) => {
                    const b = STATUS_BADGE[r.status] || { text: r.status, cls: "" };
                    return `
                      <tr>
                        <td style="white-space:nowrap">${esc((r.timestamp || "").slice(5, 16).replace("T", " "))}</td>
                        <td>${esc(r.postId)}</td>
                        <td>${PLATFORM_META[r.platform]?.name || r.platform}</td>
                        <td><span class="badge ${b.cls}">${b.text}</span></td>
                        <td>${esc(r.message)}</td>
                        <td>${r.screenshotName ? `<a href="${screenshotUrl(r.screenshotName)}" target="_blank" style="color:var(--ink);text-decoration:underline">查看</a>` : "—"}</td>
                      </tr>
                    `;
                  })
                  .join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById("goSettingsBtn")?.addEventListener("click", () => setView("settings"));
  document.getElementById("btnRefreshMonitor")?.addEventListener("click", refreshAll);
  document.getElementById("btnStopRunningJob")?.addEventListener("click", async () => {
    if (!latestJob) return;
    await api(`/api/jobs/${encodeURIComponent(latestJob.id)}/stop`, { method: "POST" });
    toast("已发送停止信号");
    await refreshAll();
  });
  el.querySelectorAll("[data-open-login]").forEach((btn) => {
    btn.onclick = async () => {
      const p = btn.getAttribute("data-open-login");
      try {
        const r = await api(`/api/accounts/${p}/open-login`, { method: "POST" });
        toast(r.message || "已在 Mac 上打开登录窗口");
      } catch (err) {
        toast(err.message);
      }
    };
  });
}

/* ==================== 4. 数据看板 ==================== */
function renderAnalyticsView(el) {
  const snaps = state.analytics.snapshots || [];

  el.innerHTML = `
    ${renderDisconnectedBanner()}

    <div class="panel" id="addMetricPanel" style="display:none">
      <div class="panel-head"><h2 class="panel-title">录入平台数据快照（自动沉淀到飞书）</h2></div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px">
        <div class="field"><label>平台</label>
          <select id="mPlatform" class="select">
            ${Object.entries(PLATFORM_META).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join("")}
          </select>
        </div>
        <div class="field"><label>日期</label><input id="mDate" class="input" type="date" value="${new Date().toISOString().slice(0, 10)}" /></div>
        <div class="field"><label>粉丝数</label><input id="mFollowers" class="input" type="number" value="0" /></div>
        <div class="field"><label>曝光/播放</label><input id="mViews" class="input" type="number" value="0" /></div>
        <div class="field"><label>点赞</label><input id="mLikes" class="input" type="number" value="0" /></div>
        <div class="field"><label>评论</label><input id="mComments" class="input" type="number" value="0" /></div>
        <div class="field"><label>收藏/转发</label><input id="mSaves" class="input" type="number" value="0" /></div>
      </div>
      <div style="margin-top:12px;display:flex;justify-content:flex-end;gap:8px">
        <button class="btn btn-primary" id="btnSubmitMetric">保存并同步飞书</button>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <h2 class="panel-title">全平台数据快照（已同步飞书）</h2>
        <span style="font-size:12px;color:var(--ink-2)">${state.analytics.lastOpenCliSync ? "上次低频拉取 " + state.analytics.lastOpenCliSync.slice(0, 16).replace("T", " ") : "遵守 ≥60 分钟低频防封采集"}</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>日期</th><th>平台</th><th>账号</th><th class="num">粉丝</th><th class="num">播放/曝光</th><th class="num">点赞</th><th class="num">评论</th><th class="num">收藏/转发</th></tr></thead>
          <tbody>
            ${snaps.length === 0
              ? `<tr><td colspan="8" style="color:var(--ink-2)">暂无数据快照</td></tr>`
              : snaps
                  .map(
                    (s) => `
                    <tr>
                      <td style="white-space:nowrap">${esc(s.date)}</td>
                      <td><strong>${PLATFORM_META[s.platform]?.name || s.platform}</strong></td>
                      <td>${esc(s.account || "—")}</td>
                      <td class="num">${Number(s.followers || 0).toLocaleString()}</td>
                      <td class="num">${Number(s.views || 0).toLocaleString()}</td>
                      <td class="num">${Number(s.likes || 0).toLocaleString()}</td>
                      <td class="num">${Number(s.comments || 0).toLocaleString()}</td>
                      <td class="num">${Number(s.savesOrShares || 0).toLocaleString()}</td>
                    </tr>
                  `
                  )
                  .join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById("goSettingsBtn")?.addEventListener("click", () => setView("settings"));
  document.getElementById("btnAddMetricToggle").onclick = () => {
    const p = document.getElementById("addMetricPanel");
    p.style.display = p.style.display === "none" ? "block" : "none";
  };
  document.getElementById("btnSubmitMetric").onclick = async () => {
    try {
      const res = await api("/api/analytics", {
        method: "POST",
        body: {
          platform: document.getElementById("mPlatform").value,
          date: document.getElementById("mDate").value,
          followers: Number(document.getElementById("mFollowers").value || 0),
          views: Number(document.getElementById("mViews").value || 0),
          likes: Number(document.getElementById("mLikes").value || 0),
          comments: Number(document.getElementById("mComments").value || 0),
          savesOrShares: Number(document.getElementById("mSaves").value || 0),
        },
      });
      await refreshAll();
      toast(res.feishu?.ok ? "已保存并同步到飞书" : "已保存");
    } catch (err) {
      toast(err.message);
    }
  };
}

/* ==================== 5. 设置与账号（含最新模型一键拉取 / 连通实测 / 代理开关） ==================== */
function renderSettingsView(el) {
  const s = state.settings;
  const srv = state.serverSettings;
  const platforms = srv?.platforms || state.overview?.platforms || {};
  const bound = srv?.boundAccounts || state.overview?.boundAccounts || {};
  const globalCfg = srv?.global || state.overview?.global || { overseas_proxy: "http://127.0.0.1:1082", stagger_delay_sec: { min: 45, max: 180 } };
  const pairing = state.overview?.pairing;

  el.innerHTML = `
    <div class="panel">
      <div class="panel-head"><h2 class="panel-title">Mac 后端与手机配对</h2></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <div class="field">
          <label>后端地址（本机 / 局域网 / 外网隧道）</label>
          <input id="setServerUrl" class="input" value="${esc(s.serverUrl)}" placeholder="http://127.0.0.1:3939" />
        </div>
        <div class="field">
          <label>访问口令（Access Token）</label>
          <input id="setAccessToken" class="input" type="password" value="${esc(s.accessToken)}" placeholder="sh_..." />
        </div>
      </div>
      ${pairing
        ? `
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
          <button class="btn btn-secondary btn-sm" id="copyMobilePairBtn">复制手机同 Wi-Fi 一键配对链接</button>
          <button class="btn btn-secondary btn-sm" id="openGhPagesBtn">打开 GitHub Pages 网页端</button>
        </div>
      `
        : ""}
    </div>

    <div class="panel">
      <div class="panel-head">
        <h2 class="panel-title">Agent 模型与 API Key（支持一键拉取最新模型列表 & 连通实测）</h2>
      </div>
      ${s.models
        .map((m, idx) => {
          const fetched = state.fetchedModelOptions[idx] || [];
          return `
          <div class="preview-row" style="margin-bottom:10px">
            <div style="display:grid;grid-template-columns:1.1fr 0.9fr 1.2fr;gap:8px">
              <div class="field" style="margin:0"><label>名称</label><input class="input m-label" data-idx="${idx}" value="${esc(m.label)}" /></div>
              <div class="field" style="margin:0"><label>协议</label>
                <select class="select m-provider" data-idx="${idx}">
                  <option value="openai-compatible" ${m.provider === "openai-compatible" ? "selected" : ""}>OpenAI 兼容</option>
                  <option value="anthropic" ${m.provider === "anthropic" ? "selected" : ""}>Anthropic</option>
                  <option value="gemini" ${m.provider === "gemini" ? "selected" : ""}>Google Gemini</option>
                </select>
              </div>
              <div class="field" style="margin:0">
                <label>模型 ID</label>
                <input class="input m-model" list="mlist_${idx}" data-idx="${idx}" value="${esc(m.model)}" />
                <datalist id="mlist_${idx}">
                  ${fetched.map((id) => `<option value="${esc(id)}"></option>`).join("")}
                </datalist>
              </div>
            </div>
            <div style="display:grid;grid-template-columns:1.2fr 1.2fr;gap:8px;margin-top:8px">
              <div class="field" style="margin:0"><label>Base URL（若用第三方中转 Key，务必改成中转站地址）</label><input class="input m-url" data-idx="${idx}" value="${esc(m.baseUrl)}" /></div>
              <div class="field" style="margin:0"><label>API Key</label><input class="input m-key" type="password" data-idx="${idx}" value="${esc(m.apiKey || "")}" placeholder="sk-..." /></div>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;margin-top:8px;flex-wrap:wrap;gap:8px">
              <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--ink-2)">
                <input type="checkbox" class="m-proxy" data-idx="${idx}" ${m.useProxy ? "checked" : ""} />
                走海外代理（OpenAI / Claude / Gemini / OpenRouter 建议勾选）
              </label>
              <div style="display:flex;gap:6px">
                <button type="button" class="btn btn-secondary btn-xs" data-fetch-models="${idx}">拉取最新模型</button>
                <button type="button" class="btn btn-secondary btn-xs" data-test-model="${idx}">测试连接</button>
              </div>
            </div>
          </div>
        `;
        })
        .join("")}
    </div>

    ${Object.keys(platforms).length > 0
      ? `
      <div class="panel">
        <div class="panel-head">
          <h2 class="panel-title">9 平台账号接入与防封策略</h2>
          <span style="font-size:12px;color:var(--ink-2)">海外代理 ${esc(globalCfg.overseas_proxy || "直连")} · 国内强制直连</span>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-bottom:14px">
          <div class="field" style="margin:0"><label>海外代理地址</label><input id="cfgOverseasProxy" class="input" value="${esc(globalCfg.overseas_proxy || "")}" /></div>
          <div class="field" style="margin:0"><label>跨平台错峰最短(秒)</label><input id="cfgStaggerMin" class="input" type="number" value="${globalCfg.stagger_delay_sec?.min ?? 45}" /></div>
          <div class="field" style="margin:0"><label>跨平台错峰最长(秒)</label><input id="cfgStaggerMax" class="input" type="number" value="${globalCfg.stagger_delay_sec?.max ?? 180}" /></div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>启用</th><th>平台与绑定账号</th><th>发布模式</th><th>每日上限</th><th>最小间隔(分)</th><th>登录</th></tr></thead>
            <tbody>
              ${Object.entries(platforms)
                .map(([id, cfg]) => {
                  const b = bound[id] || {};
                  return `
                    <tr>
                      <td><input type="checkbox" class="p-enabled" data-pid="${id}" ${cfg.enabled ? "checked" : ""} /></td>
                      <td>
                        <strong>${esc(cfg.name)}</strong>
                        <div style="font-size:12px;color:var(--ink-2)">${esc(b.displayName || "未登录")}${b.handle ? " · " + esc(b.handle) : ""}</div>
                      </td>
                      <td>
                        <select class="select p-mode" data-pid="${id}" style="height:30px;padding:2px 8px;font-size:12px;width:96px">
                          <option value="publish" ${cfg.mode === "publish" ? "selected" : ""}>全自动直发</option>
                          <option value="draft" ${cfg.mode === "draft" ? "selected" : ""}>存草稿箱</option>
                        </select>
                      </td>
                      <td><input class="input p-limit" data-pid="${id}" type="number" value="${cfg.daily_limit}" style="height:30px;width:72px" /></td>
                      <td><input class="input p-interval" data-pid="${id}" type="number" value="${cfg.min_interval_min}" style="height:30px;width:82px" /></td>
                      <td><button class="btn btn-secondary btn-sm" data-open-login="${id}">${b.loggedIn ? "重登" : "去扫码"}</button></td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `
      : ""}
  `;

  const readModelRow = (idx) => ({
    ...state.settings.models[idx],
    label: el.querySelector(`.m-label[data-idx="${idx}"]`).value.trim(),
    provider: el.querySelector(`.m-provider[data-idx="${idx}"]`).value,
    model: el.querySelector(`.m-model[data-idx="${idx}"]`).value.trim(),
    baseUrl: el.querySelector(`.m-url[data-idx="${idx}"]`).value.trim(),
    apiKey: el.querySelector(`.m-key[data-idx="${idx}"]`).value.trim(),
    useProxy: el.querySelector(`.m-proxy[data-idx="${idx}"]`).checked,
  });

  // 一键拉取供应商最新模型列表
  el.querySelectorAll("[data-fetch-models]").forEach((btn) => {
    btn.onclick = async () => {
      const idx = Number(btn.getAttribute("data-fetch-models"));
      const m = readModelRow(idx);
      try {
        toast("正在拉取该接口最新可用模型…");
        const res = await api("/api/agent/models", { method: "POST", body: m });
        state.fetchedModelOptions[idx] = res.models || [];
        render();
        toast(`已拉取 ${(res.models || []).length} 个模型，点击「模型 ID」输入框可直接下拉选择`);
      } catch (err) {
        toast(err.message);
      }
    };
  });

  // 一键连通实测
  el.querySelectorAll("[data-test-model]").forEach((btn) => {
    btn.onclick = async () => {
      const idx = Number(btn.getAttribute("data-test-model"));
      const m = readModelRow(idx);
      try {
        toast(`正在测试 ${m.model}…`);
        const res = await api("/api/agent/test", { method: "POST", body: m });
        toast(`测试通过（${res.latencyMs}ms）：${res.reply}`);
      } catch (err) {
        toast(err.message);
      }
    };
  });

  document.getElementById("copyMobilePairBtn")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(pairing.mobileLanPairUrl);
      toast("已复制手机配对链接，发到微信/飞书在手机点开即自动连上");
    } catch {
      prompt("复制此链接到手机打开：", pairing.mobileLanPairUrl);
    }
  });
  document.getElementById("openGhPagesBtn")?.addEventListener("click", () => {
    window.open(pairing.githubPagesUrl, "_blank");
  });

  el.querySelectorAll("[data-open-login]").forEach((btn) => {
    btn.onclick = async () => {
      const p = btn.getAttribute("data-open-login");
      try {
        const r = await api(`/api/accounts/${p}/open-login`, { method: "POST" });
        toast(r.message || "已在 Mac 上打开扫码窗口");
      } catch (err) {
        toast(err.message);
      }
    };
  });

  document.getElementById("btnSaveSettings").onclick = async () => {
    const models = state.settings.models.map((_, idx) => readModelRow(idx));
    state.settings = {
      ...state.settings,
      serverUrl: document.getElementById("setServerUrl").value.trim(),
      accessToken: document.getElementById("setAccessToken").value.trim(),
      models,
    };
    saveLocalSettings(state.settings);

    const platformPatch = {};
    el.querySelectorAll(".p-enabled").forEach((chk) => {
      const pid = chk.getAttribute("data-pid");
      platformPatch[pid] = {
        enabled: chk.checked,
        mode: el.querySelector(`.p-mode[data-pid="${pid}"]`).value,
        daily_limit: Number(el.querySelector(`.p-limit[data-pid="${pid}"]`).value || 2),
        min_interval_min: Number(el.querySelector(`.p-interval[data-pid="${pid}"]`).value || 120),
      };
    });

    const proxyInput = document.getElementById("cfgOverseasProxy");
    if (proxyInput) {
      try {
        await api("/api/settings", {
          method: "PUT",
          body: {
            global: {
              overseas_proxy: proxyInput.value.trim(),
              stagger_delay_sec: {
                min: Number(document.getElementById("cfgStaggerMin").value || 45),
                max: Number(document.getElementById("cfgStaggerMax").value || 180),
              },
            },
            platforms: platformPatch,
            modelsConfig: {
              activeModelId: state.settings.activeModelId,
              models,
            },
          },
        });
      } catch {}
    }

    await refreshAll();
    toast(state.connected ? "全部设置与账号策略已保存" : "本地连接信息已保存，未检测到后端响应");
  };
}

/* ==================== Async Actions ==================== */
async function syncAllFeishu() {
  try {
    toast("正在同步至飞书多维表格…");
    const res = await api("/api/feishu/sync-all", { method: "POST" });
    toast(`飞书同步完成：选题 ${res.syncedPosts} 条，台账 ${res.syncedLedger} 条`);
  } catch (err) {
    toast(err.message);
  }
}

async function runHealthCheck() {
  state.checkingHealth = true;
  render();
  try {
    await api("/api/health/check", { method: "POST", body: {} });
    await refreshAll();
    toast("巡检完成");
  } catch (err) {
    toast(err.message);
  } finally {
    state.checkingHealth = false;
    render();
  }
}

async function runOpenCliSync() {
  try {
    toast("正在安全执行低频数据监控…");
    const res = await api("/api/analytics/sync-opencli", { method: "POST" });
    await refreshAll();
    toast(res.ok ? "监控采集完成" : res.skippedReason || res.output.slice(0, 60));
  } catch (err) {
    toast(err.message);
  }
}

async function pollJob(jobId) {
  for (let i = 0; i < 120; i++) {
    await new Promise((r) => setTimeout(r, 2500));
    try {
      const res = await api(`/api/jobs/${encodeURIComponent(jobId)}`);
      const idx = state.jobs.findIndex((j) => j.id === jobId);
      if (idx >= 0) state.jobs[idx] = res.job;
      else state.jobs.unshift(res.job);
      if (state.view === "monitor") render();
      if (res.job.status !== "running") {
        await refreshAll();
        toast("发布任务已结束");
        return;
      }
    } catch {
      return;
    }
  }
}

/* ==================== Agent Drawer ==================== */
function toggleChat(open) {
  state.chatOpen = typeof open === "boolean" ? open : !state.chatOpen;
  document.getElementById("chatDrawer").classList.toggle("open", state.chatOpen);
  document.getElementById("drawerBackdrop").classList.toggle("open", state.chatOpen);
  renderChatMessages();
}

function renderAgentModelSelect() {
  const sel = document.getElementById("agentModelSelect");
  sel.innerHTML = state.settings.models
    .map(
      (m) =>
        `<option value="${esc(m.id)}" ${m.id === state.settings.activeModelId ? "selected" : ""}>${esc(m.label)} · ${esc(m.model)}${m.apiKey ? "" : " (未填Key)"}</option>`
    )
    .join("");
  sel.onchange = () => {
    state.settings.activeModelId = sel.value;
    saveLocalSettings(state.settings);
  };
}

function renderChatMessages() {
  const box = document.getElementById("chatMessages");
  if (state.chatMessages.length === 0) {
    box.innerHTML = `<div class="msg assistant">你可以让我改写 8 平台中英文文案、优化标题，或复盘最近数据。API Key 在「设置」里点「测试连接」确认可用后即可直接使用。</div>`;
    return;
  }
  box.innerHTML = state.chatMessages
    .map((m, idx) => {
      const canApply = m.role === "assistant" && m.parsedJson && state.view === "editor" && state.editorTab === "compose" && state.activePostId;
      return `
        <div class="msg ${m.role}">
          <div>${esc(m.content)}</div>
          ${canApply ? `<div style="margin-top:8px"><button class="btn btn-primary btn-sm" data-apply="${idx}">一键填入当前帖子</button></div>` : ""}
        </div>
      `;
    })
    .join("");

  box.querySelectorAll("[data-apply]").forEach((btn) => {
    btn.onclick = () => {
      const m = state.chatMessages[Number(btn.getAttribute("data-apply"))];
      if (!m?.parsedJson) return;
      const d = m.parsedJson;
      if (d.title_zh) document.getElementById("edTitleZh").value = d.title_zh;
      if (d.body_zh) document.getElementById("edBodyZh").value = d.body_zh;
      if (Array.isArray(d.tags_zh)) document.getElementById("edTagsZh").value = d.tags_zh.join(" ");
      if (d.title_en) document.getElementById("edTitleEn").value = d.title_en;
      if (d.body_en) document.getElementById("edBodyEn").value = d.body_en;
      if (Array.isArray(d.tags_en)) document.getElementById("edTagsEn").value = d.tags_en.join(" ");
      toast("已回填到编辑器，记得点击保存");
    };
  });
  box.scrollTop = box.scrollHeight;
}

function extractJsonBlock(text) {
  const m = text.match(/\`\`\`json\s*([\s\S]*?)\`\`\`/);
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
}

async function sendChat(text) {
  const content = text.trim();
  if (!content || state.chatSending) return;
  const model = state.settings.models.find((m) => m.id === state.settings.activeModelId) || state.settings.models[0];
  if (!model?.apiKey) {
    toast("请先在「设置」里填入该模型的 API Key 并点「测试连接」");
    setView("settings");
    toggleChat(false);
    return;
  }

  state.chatMessages.push({ role: "user", content });
  state.chatSending = true;
  renderChatMessages();

  const activePost = getActivePost();
  const systemPrompt = [
    "你是资深跨平台社媒内容策划 Agent，服务于小红书、抖音、视频号、B站、公众号、YouTube、Instagram、X 8个平台。",
    "回答务必克制、口语、去AI腔，少用感叹号和废话。",
    activePost ? `当前正在编辑的帖子：${JSON.stringify({ title_zh: activePost.title_zh, body_zh: activePost.body_zh, kind: activePost.kind })}` : "",
    "当你为用户生成或改写完整帖子文案时，请在回复末尾附上一个 ```json 代码块，包含 title_zh, body_zh, tags_zh (数组), title_en, body_en, tags_en (数组)，以便前端一键回填。",
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const res = await api("/api/agent/chat", {
      method: "POST",
      body: {
        modelId: model.id,
        provider: model.provider,
        baseUrl: model.baseUrl,
        apiKey: model.apiKey,
        model: model.model,
        useProxy: model.useProxy,
        messages: [
          { role: "system", content: systemPrompt },
          ...state.chatMessages.slice(-10).map((m) => ({ role: m.role, content: m.content })),
        ],
      },
    });
    state.chatMessages.push({
      role: "assistant",
      content: res.reply,
      parsedJson: extractJsonBlock(res.reply),
    });
  } catch (err) {
    state.chatMessages.push({ role: "assistant", content: `调用失败：${err.message}` });
  } finally {
    state.chatSending = false;
    renderChatMessages();
  }
}

function triggerQuickPrompt(type) {
  const post = getActivePost();
  if (type === "rewrite") {
    const src = post ? `标题：${post.title_zh}\n正文：${post.body_zh}` : "请先说明你的主题";
    sendChat(`请把下面内容改写成自然、去AI味的中文与英文双语母版文案（中文标题≤20字，适配小红书/抖音/IG/X），并在末尾给出 JSON 方便一键回填：\n${src}`);
  } else if (type === "titles") {
    sendChat(`围绕「${post?.title_zh || "我的最新作品"}」给我 5 个克制、有信息量、不标题党的中英文备选标题。`);
  } else if (type === "review") {
    sendChat(`这是我最近的发布与数据摘要，请给出3条最直接的优化建议：\n${JSON.stringify({ ledger: state.ledger.slice(0, 15), snapshots: state.analytics.snapshots.slice(0, 15) })}`);
  }
}

/* ==================== Boot ==================== */
document.querySelectorAll("[data-view]").forEach((btn) => {
  btn.onclick = () => setView(btn.getAttribute("data-view"));
});
document.getElementById("openAgentSidebarBtn").onclick = () => toggleChat(true);
document.getElementById("mobileAgentBtn").onclick = () => toggleChat(true);
document.getElementById("closeChatBtn").onclick = () => toggleChat(false);
document.getElementById("drawerBackdrop").onclick = () => toggleChat(false);
document.getElementById("chatSendBtn").onclick = () => {
  const inp = document.getElementById("chatInput");
  const val = inp.value;
  inp.value = "";
  sendChat(val);
};
document.getElementById("chatInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    document.getElementById("chatSendBtn").click();
  }
});
document.querySelectorAll("[data-prompt]").forEach((btn) => {
  btn.onclick = () => triggerQuickPrompt(btn.getAttribute("data-prompt"));
});

const qs = new URLSearchParams(location.search);
if (qs.get("server") || qs.get("token")) {
  if (qs.get("server")) state.settings.serverUrl = qs.get("server");
  if (qs.get("token")) state.settings.accessToken = qs.get("token");
  saveLocalSettings(state.settings);
  history.replaceState({}, "", location.pathname);
}

refreshAll();
