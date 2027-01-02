# 更新日志

本项目的插件版本、Git 标签和 GitHub Release 使用同一个版本号。每条记录同时标注本次同步的上游 `DDDMUC/dsh-free-search` 版本与提交，便于核对移植范围。

## 0.22.0 — 2027-01-02

上游对照 `DDDMUC/dsh-free-search` `1.8.9`（`e870a68`）。检查范围为 `1.8.5`–`1.8.9`。

- 设置页新增关键词来源池，首条匹配且有已启用来源的规则优先。独立搜索 API、显式选引擎和未命中的默认路由保持兼容。
- 搜索工具添加 `source_tier`。并发结果添加 `consensus` 和 `corroboration`，保留站点轮转。抓取、研究及正文缓存检索返回一致的 `citationRef`。
- 重写 README 的安装、来源池、结果标注及上游同步说明。DSH 原生图片接口、活动面板及跨宿主安装器等宿主功能保留在上游。

## 0.21.0 — 2027-01-01

上游对照：`DDDMUC/dsh-free-search` `1.8.4`（`1d8182b`），检查范围 `1.8.0`–`1.8.4`。

- 将上游正文缓存适配为 Magpie 进程内缓存。抓取与研究共用 `fetchCacheTtl` 设置（0–5 分钟，默认实时抓取），可复用至少 300 字符的公开直连正文，`cache_search` 可检索已缓存正文。
- 命中时保留原抓取时间，并重新执行公网地址和域名黑名单检查。跳过含查询参数或片段、经过 GitHub 前缀代理、带 Cookie 或禁止缓存的响应。
- DSH 深度研究预设、额度页、npm 扩展更新与独立 `./mcp` 入口依赖上游宿主功能。Magpie 继续使用现有研究工具、宿主管理的凭据及插件注册入口。

## 0.20.1 — 2026-12-31

上游对照：`DDDMUC/dsh-free-search` `1.7.10`（发布提交 `5b2df00`）；本次无新的上游提交，基线保持不变。

### 修复

- 设置项审计：设置页控件、`page/app.js` 默认值与 `index.mjs` 的 `DEFAULTS` 52 项一一对应，未发现需要剔除的不可实现选项。
- `cfg()` 补齐 `mode` / `safeSearch` 白名单归一化，空 `fallback` 回落默认回退链，与设置页说明一致。
- 修正设置页提示：`safeSearch` 作用范围（Bing、DuckDuckGo HTML / Lite、Google CSE、Yandex）、`bingMarket` 留空行为、`degoogInstances` 顺序尝试、`deepseekMinScore` 仅对 DeepSeek 原生搜索生效。
- 重写 README「上游同步范围」，按「已移植 / 未移植」分类并为未移植项给出原因。
- 新增设置项一致性回归测试，离线测试 201 → 202。
- `package.json` 版本、UA（`magpie-free-search-port/0.20.1` 与 `MagpieFreeSearch/0.20.1`）、测试断言与 README 版本号同步到 `0.20.1`。

## 0.20.0 — 2026-12-31

上游对照：`DDDMUC/dsh-free-search` `1.7.10`（发布提交 `5b2df00`），检查范围 `1.7.8`–`1.7.10` 及 `master` 到 `cc53582`。`1.7.9` 之后未见新的可移植运行时代码：`1.7.10` 发布提交本身只调整版本号、源计数徽章与 README。

### 新增

- 领域来源 `context7`（上游 `#262` / `1.7.8`）：`domain_search({source: 'context7', query})` 调用 Context7 v3 文档搜索接口 `https://context7.com/api/v3/search?query=…&type=json`，解析 `codeSnippets` 与 `infoSnippets`，结果数限制 1–15（默认 8）。无密钥匿名请求；在插件进程环境变量提供 `CONTEXT7_API_KEY` 时改用 `Authorization: Bearer` 请求头（密钥不进入 URL）。`domain_search` 描述同步补充该来源。
- 需密钥搜索来源 `bocha`（Bocha · 博查搜索，`https://open.bochaai.com`）与 `linkup`（Linkup，`https://app.linkup.so`）（上游 `1.7.8` 扩展包，移植为内置引擎）：分别向 `https://api.bochaai.com/v1/web-search` 与 `https://api.linkup.so/v1/search` 发送 `POST`，支持 `timeRange`（`day` / `week` / `month` / `year`）映射；Bocha 结果数 1–50，Linkup 结果数 1–20；两者都按 `url` 去重。错误信息保留供应商语义：401/403 鉴权失败、402 额度/余额耗尽、429 限流，并带有 HTTP 状态码以匹配既有的失败分类和冷却逻辑。
- 独立搜索来源数从 69 增至 71（40 个免密钥 + 31 个需密钥），搜索入口从 70 增至 72；`package.json` 的 `description`、`magpie.summary`（中英文）与设置页来源徽章同步更新。

### 修复

- Exa 免密钥 MCP（上游 `cce51a6`）：请求地址改为 `https://mcp.exa.ai/mcp?dynamicHighlights=true`；当 JSON-RPC `result.isError === true` 或返回文本为空且包含限流提示时，识别为 `Exa MCP rate limit (HTTP 429): …`，使冷却与 `keylessFirst` 下的 keyed 回退能按瞬态失败处理，而不是把它当成普通工具错误。

### 兼容与安全

- `package.json` 版本、UA（`magpie-free-search-port/0.20.0` 与 `MagpieFreeSearch/0.20.0`）、测试断言与文档同步到 `0.20.0`；许可证继续保持 `MIT + No Capture License (MITNC-1.1)`，不跟随上游 `MITNC-1.0`。
- 未新增运行时依赖；新来源的密钥只通过请求头发送，不写入 URL、日志或错误信息；Bocha/Linkup 的 `postJson` 继续使用 `redirect: 'error'` 与 15 秒超时。
- 新增 5 项回归测试（Exa `dynamicHighlights` 与限流回退、Bocha/Linkup 错误分类与请求体、`context7` 匿名与 Bearer 两种模式），离线测试总数 201。
- README 重写为更简洁的结构，删除旧版冗长条目，保留准确来源清单、设置说明、安全限制、上游同步范围与许可证说明。
- 新增 `.gitattributes`（`* text=auto eol=lf`），统一仓库内文本文件的换行符为 LF。此前在 Windows 上开启 `core.autocrlf` 检出会让 `LICENSE` 变成 CRLF，令许可证测试在本机失效；现在克隆或重新检出都能得到与测试一致的 LF 文件。

### 未移植（DSH 专用或与 Magpie 宿主冲突）

- `deepseekToolsApiKey` 状态/聚焦修复（`93497d2`）、`context7ApiKey` 设置项、总来源计数卡片与 DSH 设置页 UI 改动：Magpie 设置页有独立表单与徽章计算。
- 上游 `lib/proxy.js` 的 Windows 系统代理自动探测（`76fa166`）：依赖 Node 原生代理隧道，Magpie 插件直接使用宿主 `fetch`。
- `scholar_fulltext` 的 `allowFakeIpCidrs` 透传（`906c858`）：Magpie 版本不解析 PDF，也没有对应 CIDR 配置。
- `1.7.9` 之后到 `1.7.10` 的 DSH 会话/提示词/扩展包重构（`8b6942e`、`3a811f1`、`303d603`、`5b2df00`）与 `cc53582` 的首轮静音弹窗文案：依赖 DSH 会话与提示词注入 API。`specstream` / `tapline` 在 Magpie 中继续内置。

## 0.19.0 — 2026-12-30

上游对照：`DDDMUC/dsh-free-search` `1.7.7`（提交 `737d76f`），检查范围 `1.7.5`–`1.7.7`。主分支 `aaf51e9` 在发布后只更新发布文档。

- 设置页按路由与回退、搜索来源、结果与缓存、网页抓取、扩展工具分组，支持键盘切换、实时来源计数、折叠引擎参数及撤销未保存更改。
- 参考上游 #261，保存时保留当前版本未列出的引擎 ID、失败类别和禁用工具 ID。运行时仍只使用当前版本支持的来源和工具。
- 网页抓取标签按现有运行逻辑显示直连、FetchPro 和 Parallel 的回退顺序。密钥继续由 Magpie 或插件进程配置。
- DSH 的深度研究 V2 预设、扩展包加载、凭据中心、宿主接管和浏览器抓取层依赖 DSH 专用 API，本次保留 Magpie 现有研究与抓取工具。以上适配独立实现。

## 0.18.0 — 2026-12-30

上游基线：`DDDMUC/dsh-free-search` `1.7.4`（提交 `fa7d5a8`，标签 `v1.7.4`）；本次对比上一基线 `1.6.7`（`7f62dac`），覆盖上游 `1.6.8`–`1.7.4`。

### 新增

- 抓取层识别 Cloudflare / WAF 挑战页（上游 `1.7.2` `#259`）：`web_fetch` 与 `scholar_fulltext` 的直连抓取新增 `cf-mitigated: challenge` 响应头判断与 `looksLikeChallengePage` 页面识别（英文 `Just a moment...`、`Attention Required! | Cloudflare`、`Verify you are human` 与中文 `请稍候…` / `正在进行安全验证` / `由 Cloudflare 提供的性能和安全服务` 等本地化页面），不再把挑战页当 200 正文返回，而是继续升级到云端抓取层（Parallel / FetchPro）；强特征只在可见正文 ≤2500 字、脚本特征只在 ≤1500 字时生效，避免误杀挂在 Cloudflare 后的长文章。
- 抓取层识别未渲染的 JS 空壳（上游 `1.7.2` `#259`）：新增 `looksLikeHollowShell`（原始 HTML ≥8 KiB 且可见正文 ≤100 字），命中时把页面交给云端抓取层重试；云端全部失败或未启用时仍原样返回这份短正文，普通短页面（小于 8 KiB）行为不变。
- 腾讯元宝 FetchPro 抓取档（上游 `1.7.x`）：新增 `fetchViaYuanbaoPro`（`POST https://api.wsa.cloud.tencent.com/FetchPro`，`NeedHtml/NeedImages/NeedLinks=false`，8 MB 上限，返回 `Data.Main.Content` Markdown）与 `yuanbaoProFallback`；新增设置 `fetchProTier`：`off`（默认）/ `beforeParallel`（直连失败后先试 FetchPro）/ `afterParallel`（Parallel 失败后再试），读取插件进程环境变量 `TENCENTCLOUD_WSA_APIKEY`，未配置密钥、目标域名在黑名单或直连 401/407 时自动跳过。上游的 `afterBrowser` / `beforeExa` 在本仓库映射为 `beforeParallel` / `afterParallel`（本插件没有浏览器抓取层）。
- Reddit 平台搜索增强（上游 `1.6.8`）：配置 `REDDIT_CLIENT_ID` / `REDDIT_CLIENT_SECRET` 时改走 OAuth（`client_credentials`，令牌进程内缓存并在过期前 60 秒刷新，请求 `oauth.reddit.com/search`），否则沿用 `old.reddit.com/search.json`；直连失败（非取消）时回退公开网页索引 `site:reddit.com`，只保留 `reddit.com` 域名结果，并返回 `degraded:true`、`requestedSource:'reddit'`、`actualSource:'web'` 与 `warning`。
- 腾讯元宝搜索改用官方 SearchPro 参数（上游 `1.6.8`）：新增 `yuanbaoCnt`（把结果数映射到官方 10/20/30/40/50 档位）与 `yuanbaoFreshness`（`day→d1`、`week→d7`、`month→m1`、`year→y1`，无法映射时省略），请求体新增 `Cnt` 与 `Freshness`，不再发送 `FromTime` / `ToTime`。
- 番剧截图子意图（上游 `1.6.9` / `1.6.8`）：新增 `isAnimeScreenshotQuery`（识别「哪部番 / 什么番 / 第几集 / 动画截图 / 番剧出处 / which anime / anime screenshot / アニメのシーン」等提示）与 `tracemoeMaxSimilarity`（相似度挂在不可枚举 symbol 上，不进入 JSON 输出）；`image_search` 的 `auto` 在命中该子意图时先试 `tracemoe`，仅当最高相似度 ≥85%（`TRACEMOE_MIN_SIMILARITY`）才直接返回，否则把 `trace.moe top similarity x% < 85%` 写入说明并继续 SauceNAO → IQDB → Google Vision → DeepSeek → 百度识图链路；落回 SauceNAO 时的说明前缀与上游一致。

### 兼容与安全

- 设置页新增「腾讯元宝 FetchPro」下拉（`page/index.html`、`app.js` 的 `defaults` / `snapshot` / 渲染 / 保存），默认 `off`，不改变既有默认行为；`cfg()` 对非法 `fetchProTier` 回落为 `off`。
- `web_fetch`、`platform_search`、`image_search` 的工具描述同步补充挑战页/空壳/FetchPro、Reddit OAuth 与降级、`tracemoe` 子意图与 85% 门槛。
- FetchPro 仅在 `fetchProTier` 非 `off` 且配置密钥时调用，每次 `web_fetch` 至多一次，URL 先经 `safeUrl` 校验（拒绝私网、回环与带凭据地址）并检查域名黑名单。
- 未新增运行时依赖；新增辅助函数继续通过非函数 `internals` 暴露（`looksLikeChallengePage`、`looksLikeHollowShell`、`fetchViaYuanbaoPro`、`yuanbaoProKey`、`yuanbaoCnt`、`yuanbaoFreshness`、`redditSourcesFromListing`、`isAnimeScreenshotQuery`、`tracemoeMaxSimilarity`、`TRACEMOE_MIN_SIMILARITY`）。
- 新增 10 项回归测试（挑战页识别、空壳识别、设置页 `fetchProTier` 接线、FetchPro 请求与错误、`web_fetch` 按档升级、空壳降级保留短正文、取消后不返回空壳短正文、Reddit OAuth 缓存与 `site:reddit.com` 回退、元宝 `Cnt`/`Freshness`、番剧截图子意图与 85% 门槛回退），离线测试总数 195。
- 取消语义补齐：`web_fetch` 在请求被取消时抛出 `Search cancelled`，不再回落到空壳短正文；Reddit OAuth 令牌缓存键改用 SHA-256 摘要，不在内存索引里保留明文 `client_secret`。
- `package.json` 版本、UA 与测试断言同步到 `0.18.0`；许可证继续使用 `MIT + No Capture License (MITNC-1.1)`，不跟随上游 `1.3.7+` 的 `MITNC-1.0`。

### 未移植（DSH 专用）

- `session_switch.js` 与输入栏引擎切换（`turn` / `session` 作用域、切换提醒、`agent.ctx.tools.restrict` 首轮省略联网工具定义）、`web_access_guard` 的 `omitTools` 持久化：依赖 DSH 的会话与工具注册 API。
- 右栏深度研究报告菜单（`deleteReportFile` / `revealReportFile`、检查状态与缓存提示、`deep_research_view.js`）：依赖 DSH Web 桥与本地 `explorer.exe` 打开动作，本插件没有报告存储与侧栏。
- 网页侧改动：composer 下拉统一、回到顶部浮球、侧栏标签拆分与轮询去重、活动面板与 i18n、`1.7.1` 构建期 CSS 压缩（`src/client/*`、`src/server/*`、`lib/client.js`、`tools/build.mjs`）。
- 系统提示词相关（`prompt_builder.js` 的模式无关化、`prompt_i18n.js` 的切换提醒文案、内容未变时不再重挂提示段）：Magpie 插件不注入系统提示词，无对应 API。
- 上游 `lib/index.js` 的 Web 桥路由重构与设置变更不再整库清空 `searchCache`：本插件没有 DSH Web 桥，缓存键已包含语义字段。

## 0.17.1 — 2026-12-29

上游基线：`DDDMUC/dsh-free-search` `1.6.7`（提交 `7f62dac`）

### 修复

- Magpie 宿主只接受 `^[a-z0-9][a-z0-9-]{0,31}$` 的搜索来源 ID，原先带下划线的 `zhihu_global` / `zhihu_site` 会被宿主静默丢弃：插件实际注册 70 个搜索来源，宿主里只剩 68 个，两个知乎来源在 Magpie 中不可用。两个来源 ID 改名为 `zhihu-global` / `zhihu-site`，并同步 `index.mjs` 的引擎表、能力层、显示名、密钥链接与调用分支，设置页来源清单，`README.md` 与测试断言。
- 新增「搜索 / 工具名称符合 Magpie 宿主命名规则」回归测试，防止后续新增来源再次被宿主静默丢弃；离线测试总数 185。

## 0.17.0 — 2026-12-28

上游基线：`DDDMUC/dsh-free-search` `1.6.7`（提交 `7f62dac`）

### 新增

- 图片搜索新增 4 个引擎：`google-vision`（Cloud Vision `WEB_DETECTION`，需 `GOOGLE_VISION_API_KEY`）、`google-lens`（经 SerpApi，需 `SERPAPI_API_KEY`，仅公网图片 URL）、`saucenao`（二次元 / 插画溯源，需 `SAUCENAO_API_KEY`，短配额 30 秒 / 长配额 1 小时冷却）、`iqdb`（免密钥，JPEG / PNG / GIF，≤8 MiB 且 ≤7500×7500，URL 先经 SSRF 守卫下载字节再 multipart 上传）。`IMAGE_ENGINE_IDS` 现为 7 个引擎，`normalizeImageEngine('google-lens')` 不再判为 unknown。
- `image_search` 的 `auto` 编排按上游重写：二次元 / 插画查询走 SauceNAO → IQDB → Google Vision → DeepSeek → 百度识图 →（零结果且持有公网 URL）Google Lens；通用图走 DeepSeek → Google Vision → 百度识图 → Lens；纯文字找图、`region` 与 `need_content` 仍只走 DeepSeek；`tracemoe` 仅显式指定。新增 `buildMultipart`（保留 `buildBaiduMultipart` 兼容）、`mapSaucenaoResults`、`updateSaucenaoQuota`、`isSaucenaoCoolingDown`、`parseIqdbResults`、`searchIqdb`、`mapGoogleVisionResults`、`mapGoogleLensResults`、`redactSerpapiKey`、`isAnimeImageQuery`；`imageRequest` 支持二进制读取与逐跳 SSRF 校验。
- X / Grok 强化：新增 `isRegularFile`、`parseCmdJsEntrypoint`、`resolveCommandEntry`、`resolveGrokCommand`（Windows `.cmd` / `.bat` shim 解析为 node 入口）、`probeGrokStatus`、`isInProgressPlaceholder`、`parseGrokResponse`、`grokItemsFromStdout`、`xSourcesFromItems`。`xSearchPrompt` 增加 `summary` / `uncertainty`；`runGrokCli` 使用解析后的 command + prefixArgs、180 秒超时、取消返回 `AbortError`。`runPlatform('x')` 成功时把 `summary` / `uncertainty` 挂在 `xMeta`；失败时 `searchVertical` 回退公共网页搜索 `site:x.com <query>`，返回 `degraded:true`、`requestedSource:'x'`、`actualSource:'web'` 与警告，保留 `{ results, cached }` 兼容。
- `engineRotation`（默认关闭）：新增 `rotateGroup`、`planCandidates`，仅在等价能力层内轮换，保留 `timeRange` 与 `keylessFirst` 分层，不跨层提升；仅在 `engineRotation === true` 且未命中缓存时于 Auto / Multi 使用轮换游标。设置页「搜索路由」新增开关，`defaults` / `snapshot` / 渲染 / 保存均已接入，默认 `false`。
- Scholar Phase 1：`scholarMeta` 增加并清洗 `status` / `arxivId` / `arxivUrl` / `publishedUrl` / `codeUrl` / `bibtex`；新增 `isPreprintVenue`、`extractCodeUrl`、`cleanScholarStatus`、`cleanScholarBibtex`。Crossref 增加 `type` / `update-to` / `abstract`（识别 retracted / preprint / codeUrl）；OpenAlex 增加 `type` / `is_retracted` / `ids`；S2 增加 `externalIds.ArXiv` 与 codeUrl；arXiv 解析 `<arxiv:comment>`、`status:'preprint'`、`arxivId` / `arxivUrl` 并加入 350ms `paceArxiv`；dblp 增加超时 / 202 bot challenge / 503 empty pool；S2 无密钥权重 0.45 与 4 秒超时；`SCHOLAR_WEIGHTS` 增加 `dblp:0.95`。`mergeScholarRows` 三层合并（DOI → arXiv ID 去版本 → 归一标题 + 第一作者姓氏 + 年份 ±1），venue 权威优先正式来源，合并 authors、保留 `publishedUrl` + `arxivUrl`、状态优先级 `retracted > published > preprint`、提取 `codeUrl`、BibTeX 按权威选择；`rankScholarRows` 支持 `_ranks[].weight` 覆盖并清理内部字段。
- `scholar_fulltext` 增加 `status` / `codeUrl` / `arxivId` / `arxivUrl` 与 Crossref BibTeX（4 秒、缓存 100、失败静默）；全文目标顺序 JATS XML → arXiv HTML → ar5iv HTML → `fullText` → landing page → PDF → OA（最多 5 个），返回 `fulltextKind`（`abstract-only` / `html` / `pdf`）、`status`、`bibtex`、`codeUrl`、`arxivId`，保持 Magpie 本地「PDF 不解析」与 `fetchedUrl` 行为。
- Evidence 摘要：新增 `multiPartSuffixes`、`domainOf`、`summarizeEvidence`、`formatEvidenceSummary`、`appendEvidenceSummary`、`stripEvidenceSummary`；`search()` 的 `meta` 新增 `evidence` 与 `evidenceSummary`（兼容 `date` 与 `publishedAt`）。

### 兼容与安全

- `package.json` 版本、UA、`magpie.summary`（补充 7 引擎图片搜索）、README、CHANGELOG 与测试断言同步到 `0.17.0` / 上游 `1.6.7`。
- 设置页 `image_search` 描述更新为 7 个引擎；新增 `engineRotation` 开关默认关闭，不改变既有默认顺序。
- IQDB 下载图片先经 SSRF 守卫逐跳校验并限制字节数；Google Lens 只发送公网图片 URL；SauceNAO 配额冷却期内不再请求；SerpApi 查询参数密钥在错误与诊断输出中脱敏。
- 未新增运行时依赖；模块顶层仍只导出 `FreeSearchPlugin` 与 `export default { id, server }`，新增辅助函数通过非函数 `internals` 暴露。

### 修复

- 调用方传入简化取消对象（只有 `{ aborted, reason }`、没有 `addEventListener`）时不再抛 `TypeError: signal?.addEventListener is not a function`。新增 `onSignalAbort` / `offSignalAbort` / `combineAbortSignals` / `linkedController` / `releaseController`，统一改造 `request`、`postJson`、`requestGithubJson`、`resolveSignedLink`、`runScholar`、`requestJsonFollowingRedirects`、`postForm`、`imageRequest`、`fetchPublicPage`、`fetchOaText`、`runWithSignalAbort`、`search()` 的超时与取消监听；`runExtractCli` 在收到简化对象时改用内部 `AbortController` 转发，再交给 `execFile`。真实 `AbortSignal` 路径行为不变。
- 新增 3 项回归测试（简化 abort 对象下的 `web_search` / `web_fetch`，`runExtractCli` 的 `{ aborted }` 取消，以及 `runGrokCli` 的独立临时目录与回收），离线测试总数 184。
- `engineRotation` 开启时，被轮换到候选队首的引擎不再被标记为 `fallback` / `degraded`：上游轮换的是路由头本身，该引擎就是本次请求的首选引擎，不应把主动轮换报告成回退。
- Magpie 宿主只接受 `^[a-z0-9][a-z0-9-]{0,31}$` 的搜索来源 ID，原先带下划线的 `zhihu_global` / `zhihu_site` 会被宿主静默丢弃（70 个注册项只在宿主出现 68 个，设置页「需密钥来源」区仍列出两个知乎来源）。两个来源 ID 改名为 `zhihu-global` / `zhihu-site`，`index.mjs`、设置页来源清单、README 与测试断言同步更新；`searchZhihuEngine` 的调用参数、引擎能力层与显示名保持不变。
- `agy` 与 X / Grok CLI 的固定工作目录（`%TEMP%/magpie-free-search-agy`、`magpie-free-search-x`）改为每次调用 `mkdtempSync` 独立目录，进程结束、出错或取消时 `rmSync` 回收；并发调用不再共享同一 cwd，也不再在临时目录残留空目录。

### 未移植（DSH 专用）

- DSH React 六标签设置页（含图片搜索标签）、composer 引擎切换器与 Star banner、`web_access_guard`、`turn_budget_guard` / `turn_budget_meta`、`lib/restore.js` 与 `mcp_server` 的 pre-uninstall 恢复、Deep Research v2 的 DSH 适配、活动面板与 payload 存储、统一引擎注册表与 MCP 懒加载、会话级 `sessionEnginePolicy`、浏览器 / Moli 无头抓取层、`ask_user_question` 与 `tools/post-execute` 钩子、多密钥轮换 `quotaKeyFailover`、npm 第三方扩展引擎安装器、DSH 侧栏标签 / `/free-search-engine` 命令。原因同上：依赖 DSH 的会话、工作区、凭据中心或私有 UI，Magpie 插件没有对应 API。
- 上游 `1.3.7+` 的许可证变化只标注差异；本仓库继续使用 `MIT + No Capture License (MITNC-1.1)`。

## 0.16.0 — 2026-12-27

上游基线：`DDDMUC/dsh-free-search` `1.5.6`（提交 `37a793f`）

### 新增

- 移植上游 HTML SERP 家族：`baidu-html`（百度网页）、`so360`（360 搜索）、`sogou`（搜狗）、`wechat`（微信文章 · 搜狗）、`toutiao`（今日头条），含反爬页面检测与搜狗签名 `/link` 中间页解析（最多 6 条，失败保留原链）。均为可选来源，不进入默认聚合池。
- 移植上游新 API 来源：`degoog`（自建实例轮询，可选 Bearer 密钥）、`google`（Custom Search，分页最多 30 条与 `dateRestrict`）、`yandex`（Base64 XML、`Api-Key`、folderId、429 `retry-after`）、`deepseek-official`（Anthropic 兼容 Messages + `deepseek_web_search`）、`zhihu_global` / `zhihu_site`（MCP `global_search` / `zhihu_search`）、`openai`（Responses `web_search`）、`gemini`（Interactions `google_search`）、`claude`（Messages `web_search_20250305`）、`agy`（本地 Antigravity CLI，25 秒超时与取消支持）。
- 新增第 16 个扩展工具 `local_html_search`（工具箱 mode `html`）：只读搜索本地 HTML 的标题、H1–H3、描述与正文；UTF-8 / GBK / GB2312 / GB18030 / UTF-16 / windows-1252 解码；CJK unigram + bigram 分词；优先 `node:sqlite` FTS5 增量索引（按 `(mtime, size)` 复用、删除消失文件），不可用时回退纯 JS BM25；跳过隐藏目录、依赖目录、敏感文件、符号链接与超大文件。
- 新增第 17 个扩展工具 `parallel_fetch`：经 `https://mcp.parallel.ai/mcp` 的 `web_fetch` 抓取单个公开网页全文，支持 SSE / JSON、8 MB 上限与 429 冷却；`parallelFetch` 取 `off` / `keyless` / `keyed`，默认 `off`。`web_fetch` 在直连失败时按该开关回退，但只发送无查询参数、无凭据的公网 URL，直连 401/407 不回退，keyed 密钥只从进程环境变量 `PARALLEL_API_KEY` 读取。
- 移植上游 `platform_search` 的 10 个平台来源：V2EX、Bilibili、Reddit、Stack Overflow、掘金、豆瓣、Qiita、YouTube、Vimeo、X（本地 Grok CLI）。它们只在 `platform_search` 内可达，不注册为 Magpie 搜索 API。
- 移植上游 `domain_search` 的 29 个免密钥领域来源：crates、github_releases、endoflife、registries（Maven / RubyGems / Go / Homebrew / Docker / Packagist / NuGet）、huggingface、nvd、osv、cisakev、yahoofinance、coingecko、frankfurter、sec_edgar、imf、cfets、cninfo、worldbank、wikidata、holidays、worldclock、openmeteo、rdap、gleif、googlenews、gdelt、aihot、federalregister、courtlistener、openlegaldata、uk_legislation。同样只在 `domain_search` 内可达。
- 移植上游 `search_quality.js` 的不确定性标注：搜索 `meta.uncertainty` 给出 `level` 与语言匹配的 `notes`（空结果 / 单源 / 同站 / 仅两源 / 时间过滤无日期 / 部分失败 / 聚合站）。

### 兼容与安全

- 来源计数：独立来源 54 → 69（免密钥 33 → 40，需密钥 21 → 29），聚合候选 23 → 30（默认启用仍为 19），`search` hook 入口 55 → 70；扩展工具 15 → 17，工具箱长尾工具 12 → 13。
- 平台与领域来源复用现有 `request` / `postJson` / `requestGithubJson` / `clean` / `safeResultUrl` / `blocked`，因此同样遵守 `blockedDomains`、结果 URL 白名单、超时、响应大小上限与取消信号；它们共用现有 50 条结果缓存，键包含配置指纹。
- `agy` 与 X 的 Grok CLI 只在用户显式点名 `agy` / `x` 时执行本地命令；使用临时工作目录、`windowsHide`、超时与取消，不继承调用方参数。
- `google` 的密钥按上游行为放在查询参数中，属于已知差异；其余新增需密钥来源只通过请求头传密钥。错误信息继续经 `redactSecrets` 脱敏。
- 未新增运行时依赖；模块顶层仍只导出 `FreeSearchPlugin` 一个函数入口，新增辅助函数全部通过非函数 `internals` 暴露。
- 设置页新增 Degoog 实例、Google CSE ID、Yandex folderId / searchType、OpenAI / Gemini / Claude 模型与端点、Parallel 抓取模式的字段与校验；`package.json` 版本、UA、`magpie.summary`、README 计数同步到 `0.16.0`。

### 未移植（DSH 专用）

- Deep Research v2 与 `lib_research.js`：依赖 DSH `sessionController` / `workspaceRegistry` / 宿主模型与子代理。
- 活动面板与 payload 存储、会话级 `sessionEnginePolicy`、DSH React 设置页 / 侧栏标签 / `/free-search-engine` 命令。
- 浏览器 / Moli 无头抓取层、`ask_user_question` 与 `tools/post-execute`（因此 `parallelFetch` 没有 `ask` 档）、多密钥轮换 `quotaKeyFailover`、npm 第三方扩展引擎安装器。

## 0.15.3 — 2026-12-27

上游基线：`DDDMUC/dsh-free-search` `1.5.6`（提交 `37a793f`）

### 新增

- 同步 `97e1a2f`：新增 3 个 360 垂直来源 `so360-baike`（360 百科）、`so360-image`（360 图片 JSON 接口 `image.so.com/j`，`sn=0` 首屏）、`so360-news`（360 新闻），含上游解析规则（百科直链与 `_360百科`/`cite` 清理、图片原图直链与尺寸/来源摘要、新闻外部直链过滤 `so.com` 内部跳转）。三者与 SearXNG 同为可选来源：加入 `FREE_ENGINES` / 设置页可选列表，但排除在 `DEFAULTS.enabled`、默认聚合池与自动路由之外（默认启用来源仍为 19 个）。
- 同步 `c352dd6`、`ebc4237`、`310f0e4`：新增第 15 个扩展工具 `image_search`（工具箱 mode `image`）。
  - `deepseek-image`：DeepSeek Search API 图片搜索（`POST /v1/tools/search`，支持 `text_to_image` / `image_to_image`、文字提示、`region` 局部框选、`need_content`），按成功请求计费；密钥只从进程环境变量 `DEEPSEEK_TOOLS_API_KEY`（或 `DEEPSEEK_API_KEY`）读取，不写入插件设置页。`deepseekBaseUrl` 设置与 `deepseek-tools` 来源共用。
  - `baidu-shitu`：免密钥百度识图（上传图片 / 图片 URL → `window.cardData` → `pcsimi` 相似图），仅支持以图搜图；`auto` 在无 DeepSeek 密钥或 DeepSeek 返回 401/402/429 时自动回退。
  - `tracemoe`：免密钥 trace.moe 动漫截图溯源，仅显式 `engine=tracemoe` 时调用；`auto` 从不选择。
  - 输入支持 http(s) 图片地址、本地图片文件路径（`~` 展开）、data URL 与 base64；按文件头识别 JPEG / PNG / GIF / WebP，单边 10–8192 像素、最大 32 MiB。输出统一带 `notice`，来源 URL 经 `safeResultUrl` 过滤；上游 `error.class` 统一映射为本仓库的 `failureClass`。
- 同步 `69a3b78` 的 SSRF 性能部分：`assertPublicHost` 增加 30 秒 DNS 缓存（最多 256 条）与并发 singleflight 去重，只缓存原始 `{address, family}[]`，每次请求仍重新校验私网、回环与保留地址。

### 兼容与安全

- 来源计数：独立来源 51 → 54（免密钥 30 → 33，需密钥 21 不变），聚合候选网页来源 20 → 23（默认启用仍为 19），`search` hook 入口 52 → 55；扩展工具 14 → 15，工具箱长尾工具 11 → 12。
- 百度识图返回的结果页与相似图接口地址先经 `safeUrl` + `assertPublicHost` 校验，并限制为 `baidu.com` 域；重定向逐跳重新校验，拒绝私网、回环、内网与非 `baidu.com` 地址；相似图请求失败不影响同源结果。
- 图片输入校验、请求超时、响应大小上限与取消信号均复用本仓库现有约束；未新增运行时依赖，模块顶层仍只导出 `FreeSearchPlugin` 一个函数入口。
- `package.json` 版本、`UA`（3 处）、`magpie.summary`、设置页计数与文案同步到 `0.15.3`；`page/app.js` 默认启用集合排除 SearXNG 与 360 三个可选来源。
- DeepSeek 图片搜索密钥始终从环境变量读取，不写入日志、缓存键或凭据文件；错误信息会对当前调用密钥做脱敏。

### 未移植（DSH 专用）

- `d06bd83` 活动面板 payload 显示（DSH UI 专用）。
- `69a3b78` 的 unified engine registry 与 lazy MCP loaders（本仓库为单文件 Magpie 适配，无对应模块层）。
- `ea2be19` Deep Research v2 Phase 1、侧栏标签、`local_html_search` 模块与默认 `parallelFetch=ask`（依赖上游 DSH 研究扩展 / host / ctx 桥接，本仓库无对应能力）。
- 上游 README、截图、贡献者头像与 i18n / UI 资源提交。
- 许可证：上游仍为 `MIT + No Capture License (MITNC-1.0)`，本仓库按用户要求继续使用 `MITNC-1.1` 并保留双方版权声明（见 `LICENSE`）；本次移植的 360 与图片搜索代码随本仓库按 `MITNC-1.1` 分发。

### 验证

- `node --check index.mjs`、`node --check page/app.js`、`node --check test.mjs`：通过。
- `node --test test.mjs`：152 项全部通过（新增 360 解析与请求、DNS 缓存/singleflight、图片头识别与输入/region 校验、DeepSeek/Baidu/trace.moe 编排、百度 cardData/multipart/URL 守卫、设置页默认值等离线用例）。
- 未在 Magpie GUI 中逐项点击验证 360 与图片工具的真实供应商请求；真实网络行为取决于供应商页面结构与配额。

## 0.15.2 — 2026-12-26

上游基线：`DDDMUC/dsh-free-search` `1.5.2`（提交 `3ea792e`，仅版本号变更；功能代码基线为已同步的 `1a361da`）

### 许可证

- 仓库许可证由 MIT + NO CLAUDE License (MITNC-1.0) 更新为 MIT + No Capture License (MITNC-1.1)，采用 [`the-shop/mitnc`](https://github.com/the-shop/mitnc/blob/v1.1/LICENSE) `v1.1`（提交 `8dea197`）官方原文，`LICENSE` 保留 `dsh-free-search contributors` 与 `stanlylove` 版权声明。
- MITNC-1.1 采用基于行为的排除规则（Section 2 NO CAPTURE EXCLUSION）与安全港，保留 SPDX 标识 `LicenseRef-MITNC-1.1` 与 Section 1（通知、CMI 与向下传递）要求；属源码可用许可，非 OSI 开源。
- `package.json` 继续使用 `SEE LICENSE IN LICENSE`；README 许可段落、`index.mjs` 注释与许可证测试同步更新到 MITNC-1.1。
- 合规提示：上游 `DDDMUC/dsh-free-search` 目前仍为 MITNC-1.0，其 Section 1 要求衍生作品继续受 Section 2（NO CLAUDE EXCLUSION）约束，官方升级说明要求版权持有人或贡献者同意；后续再分发上游派生部分前请确认上游授权。

### 验证

- `LICENSE` 与官方 `v1.1` 文本逐行比对：除版权声明行外完全一致。
- `node --check index.mjs`、`node --check page/app.js`、`node --check test.mjs`：通过。
- `node --test test.mjs`：145 项全部通过。

## 0.15.1 — 2026-12-26

上游基线：`DDDMUC/dsh-free-search` `1.5.2`（提交 `3ea792e`，仅上游版本号变更；功能代码基线为此前已同步的 `1a361da`）

### 修复

- 修复 Magpie 宿主加载器报 `TypeError: signal.addEventListener is not a function`（`index.mjs` 的 `runWithSignalAbort`）：宿主 `servers(mod)` 在模块缺少默认导出时会把所有函数导出都当作插件入口，以 `(input, options)` 调用；`0.15.0` 顶层导出的 `runWithSignalAbort(startFn, signal)` 因此收到 `options` 而非 `AbortSignal`。
- 模块顶层现在只导出 `FreeSearchPlugin` 一个函数入口，其余 18 个辅助函数改为模块内声明并集中在非函数的 `internals` 导出中；同时新增 `export default { id: 'magpie-free-search-port', server: FreeSearchPlugin }`，宿主优先通过 `default.server` 加载，不再遍历并误调用辅助导出（也消除了 `ensurePluginMcp` / `removePluginMcp` 等在加载阶段被误调用带来的副作用）。
- `runWithSignalAbort` 增加防御：`startFn` 非函数时返回已解析 Promise；`signal` 缺失或缺少 `addEventListener` 时直接执行 `startFn`，不再抛错；清理监听时容错缺少 `removeEventListener` 的 signal。

### 同步结论

- 上游 `1.5.2` 相对已同步的 `1a361da` 仅改动 `package.json` 与 `lib/client.js` 的版本号（1.5.1 → 1.5.2），无功能代码变化，无需移植。
- 插件版本与 UA 同步升级为 `0.15.1`。

### 验证

- `node --check index.mjs`、`node --check page/app.js`、`node --check test.mjs`：通过。
- `node --test test.mjs`：145 项全部通过，0 失败；新增导出面检查（顶层函数导出仅 `FreeSearchPlugin`、`default` 指向该入口、复刻宿主 `servers(mod)` 只返回 1 个入口）与 `runWithSignalAbort` 非 AbortSignal 参数容错用例。
- 全部网络测试使用 mock `fetch`，未调用真实供应商；未在 Magpie GUI 中逐项实测，需在 Magpie 中更新插件后生效。

## 0.15.0 — 2026-12-26

上游基线：`DDDMUC/dsh-free-search` `1.5.1`（提交 `01a28c7`），并移植其后的 `1a361da`

### 同步结论

- 已移植上游 `1.5.0` 的可选外部 CLI 正文抽取（#250 / #251，含 `8e620e6` 超时与诊断修正）：`extract` 由开关改为 `off` / `simple` / `cli` 三态，新增 `extractCommand` 与 `extractArgs`；`cli` 通过 `execFile` 直接执行用户显式配置的命令（不经过 shell），把 `slimHtml()` 后的 HTML 写入 stdin，子进程只继承最小环境变量白名单，退出码 0 且 stdout 去掉首尾空白后 ≥300 字符才采用；失败、超时、过短或输出超限回退内置 `simple` 抽取（再失败回退精简 HTML）。只对 HTML 响应且原文 ≥300 字符触发，不传 URL/Cookie、不写临时文件、stderr 不进入正文。
- 已移植上游 `1.5.1` 之后的 `1a361da` 单引擎尝试超时修复：新增 `engineTimeoutMs`（`0` 自动 = 总预算一半且不超过 10 秒，显式值夹在 1–60 秒）；串行回退与 Multi 中单个引擎超时按 `transient` 失败跳过、换下一个候选并写入 60 秒短冷却，不再耗尽总预算；总预算耗尽或调用方取消仍按总超时/取消处理，不写引擎冷却；外层 AbortSignal 竞速避免忽略取消信号的引擎拖住调用方。
- 设置页同步：搜索路由新增「单引擎超时 (ms)」；「抓取正文抽取」改为三态下拉并新增「抽取命令」「命令参数」两行（仅 `cli` 时显示，切换时重算页面滚动模式，不引入第二滚动条），保存时校验命令与参数控制字符、数量与长度上限。
- 未移植（DSH 专用或本插件无对应层）：
  - `1.5.0` 的 #248 会话级/来源引擎排除：依赖 DSH 会话事件（`sessionId` / `cwd` / `agentPreset`）、`AsyncLocalStorage` 上下文、右栏 bridge 面板与 `agents` / `sessions` 服务，Magpie 插件没有等价宿主能力；本插件继续使用全局启用/禁用与来源池配置。
  - `1.5.1` 的原生 Moli 浏览器后端与短文本 T1.5 无头浏览器回退：本插件没有浏览器渲染抓取层（`web_fetch` / `research` 只做公开 HTTP 直连抓取）。
  - `a7b25a7` 的 DSH 设置页卡片与引擎芯片排版调整：本插件使用独立的 Magpie 设置页。

### 验证

- `node --check index.mjs`、`node --check page/app.js`、`node --check test.mjs`：通过。
- `node --test test.mjs`：143 项全部通过，0 失败；新增外部 CLI 抽取（stdin/参数/最小环境变量/失败回退/非 HTML 不调用/取消）、`minimalExtractEnv`、`runWithSignalAbort`、单引擎尝试超时（自动与显式上限、瞬态回退、短冷却、总预算不冷却、`fallbackOn` 停止、Multi 部分结果）和设置页选项回归用例。
- Magpie 自带 Bun `1.5.0`（Windows）离线冒烟：`execFile` CLI 抽取、最小环境变量、超时/取消、`web_fetch` CLI 路径以及 `search` 单引擎超时回退与冷却均正常；使用隔离的 `MAGPIE_CONFIG_DIR`，未改动真实 Magpie 配置。
- `git diff --check`：通过。
- 全部网络测试使用 mock `fetch`，未调用真实供应商；未在 Magpie GUI 中逐项实测。

## 0.14.2 — 2026-12-25

上游基线：`DDDMUC/dsh-free-search` `1.4.10`（提交 `799c93f`）

### 同步结论

- 上游 `v1.4.7..v1.4.10` 含 `1.4.8`（DSH 0.4 兼容）、`1.4.9`（本地 `file_search` 与 DSH 工具箱保存修正）、`1.4.10`（GitHub 专用 URL 前缀代理）；`1.4.10` 之后还有未发布的外部 CLI 抽取功能（#250 / #251），上游版本号仍为 `1.4.10`。
- 已移植 `file_search`：只读搜索本地文本文件，支持关键词/正则、大小写、glob、上下文行、结果上限与取消检查；跳过隐藏文件、依赖目录、敏感文件名/扩展名、二进制、符号链接和超过 1 MB 的文件，不发起网络请求；已接入 `TOOL_IDS`、`toolbox` 模式 `file` 与设置页工具列表。
- 已移植 GitHub 前缀代理：新增 `githubPrefix` 设置（默认关闭，仅接受无凭据、无查询参数、无片段的 `https://` 前缀），用于 `platform_search` / `domain_search` / `multi_search` 的 GitHub 查询与 `web_fetch` / `research` 抓取层；每跳校验前缀代理主机与重定向目标为公网地址，并还原原始 GitHub URL，不暴露代理地址。
- 未移植（DSH 专用或不适用）：`1.4.8` 的 DSH 0.4 认证/workspace/`research_host` 适配；`1.4.9` 的 `toolbox` 字段 `volatile` 保存机制（本插件沿用保存后重启插件生效并明确提示）。`1.4.10` 之后尚未发布的 #250/#251 外部 CLI 正文抽取会执行用户配置的外部进程，且上游尚未发版，本轮暂不引入，待上游发布后评估。

### 验证

- `node --check index.mjs`、`node --check page/app.js`、`node --check test.mjs`：通过。
- `node --test test.mjs`：130 项全部通过，0 失败；新增 `file_search`（跳过规则、glob、正则、大小写、上限、工具箱调用）、GitHub 前缀代理（规范化、白名单重写与还原、平台搜索行为与非法前缀回退直连）和设置页选项回归用例。
- `git diff --check`：通过。
- 全部网络测试使用 mock `fetch`，未调用真实付费供应商；未在 Magpie GUI 中逐项实测。

## 0.14.1 — 2026-12-24

上游基线：`DDDMUC/dsh-free-search` `1.4.7`（提交 `5b9eef6`）

### 修复与优化

- 设置页缓存时长留空不再保存成 `0`，保留空值并按默认 5 分钟处理；补充非数字校验，修复保存后与提示语义不一致。
- 设置页渲染对缺失或类型异常的数组配置回退默认值，避免空白或勾选状态错误；保存成功后同步本地配置，连续保存不再写回旧值；错误提示统一处理非 `Error` 抛出对象。
- 修正 Multi 结果上限提示文案，与保存校验保持一致。
- 修复无 `<article>/<main>` 页面正文抽取时访问 `null.size` 的异常，改为使用已剪枝的 `body`。
- 网络请求在非成功响应、超大响应、错误内容类型和重定向时主动取消响应流，减少连接资源占用；超时与调用方取消使用带原因的 `abort`，重试和失败分类更准确。
- 统一文本内容类型判断，修复 `application/xhtml+xml` 被误拒。
- 冷却记录保留原始失败类别，避免鉴权失败冷却后退化为 `unknown`；过期冷却与过期缓存会及时删除。
- Bing 时间筛选统一映射，`year` 正确使用 `ez4`；`web_search`、`advanced_search`、`multi_search` 的 `timeRange` 统一为枚举 schema。
- `cache_search` 遵循当前缓存开关和缓存时长，并清理过期搜索摘要；已抓取网页正文仍可检索。
- MCP 自动修复与清理补齐 `pluginsOffered` 一致性，缺少 `mcp` 字段时也能清理本插件标记，且不会凭空创建 `mcp` 字段。
- `maxResults` 小数向下取整；天气、视频、诊断工具补充空参数校验，学术引用与全文路径补充取消检查。

### 验证

- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：125 项全部通过，0 失败；新增设置页保存语义、无主标签正文抽取、XHTML 抓取、Bing 时间筛选、冷却类别、缓存开关、MCP 边界、结果数取整、天气/视频/诊断工具回归用例。
- `git diff --check`：通过。
- 全部网络测试使用 mock `fetch`，未调用真实付费供应商；未在 Magpie GUI 中逐项实测。

## 0.14.0 — 2026-12-23

上游基线：`DDDMUC/dsh-free-search` `1.4.7`（提交 `5b9eef6`）

### 同步结论

- 上游 `1.4.5..1.4.7` 的适用改动集中在 `cbb6794`（`fix(search): propagate multi cancellation and complete cache keys (#69)`）；另有共享工具文案重构、DSH 设置页 toolbox 开关、源码拆分及发布/文档提交。
- 已移植：调用方取消时立即中止 Multi 与单引擎链并保留 `Search cancelled`，不再把取消伪装成 Multi 失败后回退；Multi 总预算到点后保留已完成来源、停止等待迟到引擎并跳过 top-up；top-up 使用剩余预算并响应取消；`one()`、缓存命中及引擎执行前后增加取消检查，取消后既不命中也不写入缓存；预算超时可正确显示超时原因。
- 已核对本插件逐引擎原始结果缓存：`cacheKeyBase` 覆盖 `run()` / `clean()` 使用的全部配置字段（含 `bingMarket`、DeepSeek/Perplexity/SearXNG/Tavily 端点与专属参数、metaso/yuanbao/zhipu 设置等），无需移植上游面向整条聚合结果的缓存键或扩大缓存失效面。
- 未移植（DSH 专用或不适用）：DSH 设置页与 toolbox UI、MCP 私有适配/面板架构、`lib/domain_meta.js` 与学术常量模块拆分、上游新增 assert 脚本。
- 保持 MIT + NO CLAUDE License (MITNC-1.0)，不新增运行时依赖；离线测试全部使用 mock `fetch`，未调用真实付费供应商。

### 验证

- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：115 项全部通过，0 失败；新增调用方取消与预取消、Multi 预算到点保留已完成来源、取消后不命中缓存、引擎专属缓存键回归用例。

## 0.13.1 — 2026-12-23

上游基线：`DDDMUC/dsh-free-search` `1.4.5`（提交 `533efae`）

### 同步结论

- 上游 `1.4.4..1.4.5` 仅包含 `8462b13` 及发布/文档提交：为 DSH 的 `lib/mcp_adapter.js` 增加 streamable-http MCP 调用的 `searchProxy` / 环境代理路由，并补充对应断言脚本与文档。
- 本插件的 Exa、Parallel、Keenable、阿里云百炼等 MCP 风格搜索调用走 Magpie 宿主 `fetch`，不维护 DSH 的搜索/抓取代理层或独立 MCP 适配器；该改动不适用于本插件，未新增代理隧道或运行时依赖。
- 已复核既有 MCP 引擎解析、SSE 响应、失败分类、密钥隔离和安全校验路径，运行时行为与 `0.13.0` 保持一致；版本与上游基线同步到 `0.13.1`。

### 验证

- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：111 项全部通过，0 失败；全部使用 mock `fetch`，未调用真实付费供应商。

## 0.13.0 — 2026-12-23

上游基线：`DDDMUC/dsh-free-search` `1.4.4`（提交 `117a7f2`）

### 同步结论

- 上游 `1.4.1..1.4.4` 的主要改动：`6081c6c` 将搜索强度与 Multi 预设合并为统一档位、`576cd27` 修复未设置缓存时长时的默认 5 分钟，其余为 DSH 设置页布局、搜索预算秒级编辑、活动记录与可观测性、首次安装检测、提示词构造器拆分、源码拆分及文档/版本更新。
- 已移植：统一 `SEARCH_TIERS` 档位表（`off` / `fast` / `balanced` / `deep` 共用路由、预算、并发上限与目标源数）；`balanced` 改为多引擎并默认最多 3 个来源；`deep` 默认目标 2 个成功源；`multiMinSources=0` 跟随档位；`multiMaxResults` 规范化（默认 20、范围 1–100）；缓存时长缺省回退 5 分钟，显式 `0` 仍禁用缓存。
- 设置页与 `page/app.js` 同步新语义：Balanced 标为多引擎，`multiMinSources` 允许 `0` 并说明跟随档位，缓存时长与预算提示同步更新。
- 未移植（DSH 专用或不适用）：DSH 设置页重排与秒级预算控件、设置 rail、活动记录/搜索追踪、首次安装检测、版本可观测性日志、prompt builder 拆分、源码拆分、issue templates 及 DSH 私有界面。
- 不新增运行时依赖；离线测试全部使用 mock `fetch`，未调用真实付费供应商。

### 验证

- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：111 项全部通过，0 失败；新增统一档位纯函数、Balanced 默认并发 3 源、Deep 默认目标 2 源补跑、缓存缺省与显式 0 回归用例。

## 0.12.0 — 2026-12-21

上游基线：`DDDMUC/dsh-free-search` `1.4.1`（提交 `ed002cb`）

### 同步结论

- 上游 `1.3.7..1.4.1` 的主要改动：`#235` `multi_search` 无损 JSON、`ff7cf46` 统一出站 URL 守卫与 DNS/代理预检、`c3eeff6` 脱敏诊断导出、`182e735` 设置页与多密钥配额轮换、DSH 设置页底栏修复、源码拆分重构及文档/徽章更新。
- 已移植/加固：搜索错误信息新增通用密钥脱敏（`redactSecrets` / `redactError`），覆盖 `Bearer`、`api_key=`、`sk-` 等模式及当前调用密钥；新增 `multi_search` 无损 JSON 与 `research` 私网结果不抓取回归。
- 保留并复核：`web_fetch`、`research`、`scholar_fulltext` 共用同一套私网/保留地址与逐跳重定向校验；PDF 仍只返回链接不下载。
- 未移植（不适用于 Magpie）：无头浏览器 SSRF 守卫、代理隧道预检、PDF 二进制 DNS 固定（本插件不下载 PDF）、多密钥 `quotaKeyFailover`（Magpie 每个搜索 API 只有一把密钥）、DSH 设置页 UI/活动面板/诊断导出界面与源码拆分重构。
- 已知边界：Magpie 插件运行在平台 `fetch` 上，无法使用 Node 原生 `lookup` 固定连接地址；抓取前仍逐跳解析并拒绝私网/保留地址。

### 验证

- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：107 项全部通过，0 失败；新增错误脱敏、`multi_search` 无损 JSON、`research` 私网拦截用例。

## 0.11.2 — 2026-12-21

上游基线：`DDDMUC/dsh-free-search` `1.3.7`（提交 `4ee8d77`）

### 许可证同步

- 按维护者要求，将本项目许可证同步为上游 `1.3.7` 的 MIT + NO CLAUDE License (MITNC-1.0)，`LICENSE` 保留 `dsh-free-search contributors` 与 `stanlylove` 版权声明。
- `package.json` 的 `license` 字段改为 `SEE LICENSE IN LICENSE`；README 许可与致谢同步更新。
- `0.11.1` 条目中的许可证说明为当时状态，现由本版本完成许可证切换。

### 验证

- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：104 项全部通过，0 失败；新增许可证文件、版权声明与 `package.json` 许可证字段断言。

## 0.11.1 — 2026-12-21

上游基线：`DDDMUC/dsh-free-search` `1.3.7`（提交 `4ee8d77`）

### 同步结论

- 上游 `1.3.6..1.3.7` 共 4 个提交（`a7f3341`、`bc09919`、`2026cb5`、`4ee8d77`）：安全修复 `#230` / `#231` / `#232`、对应测试、发布版本号与许可证变更。
- `#230` / `#232` 修复 DSH 外置扩展密钥状态渲染与无头浏览器 SSRF 守卫（`lib/client.js`、`lib/browser_guard.js`、`lib/fetch_provider.js` 浏览器路径）；本插件没有浏览器抓取层，外置密钥由 Magpie 搜索 API 管理，不适用。
- `#231` 为 `scholar_fulltext` 的 PDF 二进制下载固定 DNS 解析结果；本插件 `scholar_fulltext` 不下载或解析 PDF，只抓取 HTML/XML/文本并返回 PDF 链接，不涉及该路径。
- 搜索、抓取正文、失败分类与缓存逻辑无其他改动，本版本不修改运行时逻辑；补充两条离线回归测试，确认网页抓取逐跳拦截重定向到私网地址、学术全文拒绝 `application/pdf` 响应。

### 许可证提示

- 上游 `1.3.7` 起改为 MIT + NO CLAUDE License (MITNC-1.0)。本仓库当前代码基线截至上游 `1.3.6`，继续使用 MIT 许可证；后续移植 `1.3.7` 及之后代码前需评估许可证兼容性。

### 验证

- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：103 项全部通过，0 失败；新增用例均使用 mock `fetch`，不访问真实供应商。

## 0.11.0 — 2026-12-19

上游基线：`DDDMUC/dsh-free-search` `1.3.6`（提交 `6bdf8a0`），新增移植 `c0b34b9`、`32eb694`。

### 新增与修复

- **Keenable MCP 前缀解析（上游 #229）**：结果块首行支持 `[srh_…] Title:` / `URL:` / `Published:` / `Snippets:` 可选前缀，统一 CRLF，标题去空白，摘要最多 3 行；无前缀的旧格式保持兼容；匿名档失败后仍按既有 `keylessFirst` 逻辑回退到带密钥档。
- **可配置搜索预算**：新增 `searchBudgetMs`（0 = 跟随 `searchProfile`：`fast` 8s / `balanced` 15s / `off`、`deep` 30s；显式正数夹在 1–120s 并取整），替换原固定 30 秒总预算。
- **结果质量评估**：新增 `assessResultQuality()` 与 `queryTerms()`（拉丁词整词、CJK 双字切分，停用词过滤），判定 `empty`、`low-relevance`（覆盖率 < 0.2）、`duplicate`（≥3 条且唯一 URL 占比 < 0.5）、`spam`（全部落在明显垃圾域名）。
- **可选质量门控**：`qualityGate`（默认 `off`，保持既有行为）。开启后，单引擎结果低置信且 `fallbackOn` 含 `invalid-response`、链上仍有候选时继续回退，保留得分最高的低质备选并在最后返回。
- **可观测 meta**：搜索返回新增 `meta`：`engineUsed`、`latencyMs`、`degraded`、`fallbackChain`、`failureReason`、`resultCount`、`quality`，只作信号，不改变引擎解析结果。
- 设置页新增“搜索总预算 (ms)”输入与“结果质量门控”开关。

### 与上游的差异

- 上游 1.3.5 的质量门控默认开启；本插件默认 `off`，避免改变既有搜索结果选择，需要时可在设置页开启。
- 上游的搜索活动面板、`search_trace` 的 Symbol 附加与 DSH 设置页 UI 未移植；本插件直接把 meta 放进 JSON 输出。

### 验证

- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：101 项全部通过，0 失败；新增 Keenable 前缀、预算夹取、质量评估、质量门控四组离线用例（mock `fetch`，不访问真实供应商）。

## 0.10.9 — 2026-12-17

上游基线：`DDDMUC/dsh-free-search` `1.3.4`（提交 `bdff48f`）

### 性能优化

- 正文抽取（`extract: simple`）重写热路径：`extractAttrs()` 只为 `class`/`id` 建键，节点用 `parent` 指针替代每层复制的祖先数组，噪声词前缀/后缀与 `article`/`main` 标签集合提升为模块常量并缓存 token 判定，`extractMeasure()` 对纯文本段落走免正则快路径，`extractParse()` 不再为整篇文档生成小写副本。827 KB 页面实测 `web_fetch` 单次 1393 ms → 42 ms（约 33 倍），抽取层热态中位数 18 ms。
- `slimHtml()` 把 `script`/`style`/`noscript`/`template` 与超长 `data:` 属性的五次全串扫描合并为一次交替匹配。
- `siteOf()` 的多标签公共后缀表从数组线性查找改为 `Set`，并用 `lastIndexOf` 切片替代 `split` 分配。
- `one()` 的缓存键选项部分按 `o` 对象用 `WeakMap` 记忆，空密钥复用预计算的 SHA-256 身份，避免每次搜索重复哈希与序列化。
- `search()` 用 `Set` 做成员判断与去重，单引擎链只调用一次 `classifyFailure()`；`classifyFailure()` 的六个正则提升为模块常量。

### 验证

- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：97 项全部通过，0 失败。
- 新旧实现差分校验：`text`、`slimHtml`、`siteOf` 在边界样例上逐字节等价；`extractMainHtml` 在 22 组样例上输出完全一致。
- 基准全程使用 mock `fetch`，未调用任何真实供应商。

## 0.10.8 — 2026-12-17

上游基线：`DDDMUC/dsh-free-search` `1.3.4`（提交 `bdff48f`）

### 同步结论

- 上游 `1.3.3..1.3.4` 共 4 个提交（`4bf2296`、`45bbe95`、`9bc4974`、`bdff48f`），改动集中在 DSH 设置页界面层：`lib/client.js` 固定底栏与星标卡贴合卡片底边、修复 JSX 片段嵌套，新增 DSH 断言脚本 `tools/assert-footer-star.mjs`，以及 README/`docs/tests.md` 的测试计数与 `package.json` 版本号。
- 搜索、抓取、失败分类、安全与缓存逻辑无改动，因此本版本不修改插件运行时代码；仅同步版本号、README 上游基线与本更新日志，并重跑全量回归确认既有功能未受影响。

### 未移植（DSH 专用）

- `lib/client.js` 的底栏/星标卡样式与 JSX 嵌套修复属于 DSH 设置页私有 UI；Magpie 设置页是本仓库自有的 HTML/CSS 页面，结构不同，不适用。
- `tools/assert-footer-star.mjs` 是上游 DSH 自有断言脚本。

### 验证

- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：97 项全部通过，0 失败。
- `git diff --check`：无空白错误。

## 0.10.7 — 2026-12-17

上游基线：`DDDMUC/dsh-free-search` `1.3.3`（提交 `1a49fec`）

### 修复

- Tavily 的 HTTP 432（“This request exceeds your plan's set usage limit”）现在归类为 `quota`，不再落入 `unknown`；`fallbackOn` 含 `quota` 时会按额度耗尽处理并继续回退。补充 `plan usage limit`、`usage limit exceeded` 等文本匹配。

### 未移植（DSH 专用或对本插件无影响）

- OpenAI / Gemini / Claude 模型内置搜索迁移为独立扩展包、升级时自动安装扩展、DSH host 的 fetch provider 接管、多密钥轮换均依赖 DSH 架构或每供应商多密钥；Magpie 每个搜索 API 只有一个密钥。
- 微信 `#js_content` 隐藏样式清理：本插件抓取后直接抽取纯文本，不执行 CSS 可见性判断，正文不会因 `visibility/opacity` 丢失。

### 验证

- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：97 项全部通过，0 失败；新增 432 配额分类用例。

## 0.10.6 — 2026-12-16

上游基线：`DDDMUC/dsh-free-search` `1.3.1`（提交 `7a441a7`）

### 新增

- 工具箱模式（`toolbox`，上游 #220）：开启后 10 个长尾扩展工具收进一个 `extra_search({mode, args})` 工具，减少模型工具列表；`web_search`、`advanced_search`、`web_fetch` 保持独立。参数按被映射工具 schema 校验，错误返回 schema 供重试；`disabledTools` 会移除对应 `mode`，全部关闭时不注册 `extra_search`。默认关闭。
- 设置页新增“工具箱模式（extra_search）”开关。

### 未移植（DSH 专用）

- 密钥来源迁移为独立扩展包、外部引擎测试分发、DSH 0.3.0 host 兼容、MCP 密钥转发、Parallel 抓取回退与询问流、文档与界面重构均依赖 DSH 宿主或 MCP 架构，不适用于 Magpie。

### 验证

- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：96 项全部通过，0 失败；新增工具箱路由、参数校验、禁用联动与设置页开关用例。
- 全部测试使用 mock `fetch`，未调用真实付费供应商。

## 0.10.5 — 2026-12-15

上游基线：`DDDMUC/dsh-free-search` `1.2.1`（提交 `b837b2a`）；本轮上游无新提交，修复来自 Magpie 实机测试。

### 修复

- `web_fetch` 和 `research` 不再把正文为空的页面算作抓取成功。脚本驱动的搜索落地页、纯 JS 站点会返回 HTTP 200 但没有可读正文，此前会让 `research` 虚高证据质量并缓存空文档；现在这类页面直接报 `Page returned no readable text`。

### 验证

- `node --check index.mjs`：通过。
- `node --test test.mjs`：93 项全部通过，0 失败；新增空正文页面不计入证据的用例。
- Magpie `0.1.6494` 实机：13 个扩展工具全部调用成功；52 个搜索入口正常注册；关闭插件后本插件 MCP 记录自动清除，重新开启后自动补回，插件选项无变化。
## 0.10.4 — 2026-12-15

上游基线：`DDDMUC/dsh-free-search` `1.2.1`（提交 `b837b2a`）

### 新增

- 学术垂直来源：OpenAlex、Semantic Scholar、PubMed、Europe PMC、dblp、Zenodo、DOAJ、ChinaXiv、OpenAIRE。
- `scholar` 学术聚合来源：并发核心来源，按 DOI / 标题去重，使用倒数排名融合排序；生物医学查询追加 PubMed / Europe PMC，中文查询追加 OpenAIRE。
- `scholar_fulltext` 工具：按 DOI、URL 或检索词解析 OA 全文，优先 Europe PMC XML 和 OA HTML；PDF 只返回链接。
- `scholar_citations` 工具：返回参考文献与被引论文，优先 OpenAlex，失败时回退 Semantic Scholar。
- `domain_search` 支持全部学术来源；设置页新增学术来源清单与筛选。

### 安全

- 学术来源沿用结果 URL 白名单、私网地址拦截、重定向次数、响应大小和超时限制。
- 全文抓取只接受 HTML/XML/纯文本；PDF 不解析；不访问本机或私有地址。
- 学术来源不进入默认网页聚合池，避免一次普通搜索扇出到多个受限 API。

### 验证

- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：92 项全部通过，0 失败；新增 10 个学术来源、聚合去重、全文与引用工具用例。
- 全部测试使用 mock `fetch`，未调用真实供应商接口。
- Magpie `0.1.6494` 本地加载：52 个搜索入口、13 个扩展工具；真实调用 OpenAlex 搜索、`scholar_citations` 和 `scholar_fulltext` 均成功。测试后已移除临时本地插件并恢复原 GitHub 插件配置。

## 0.10.3 — 2026-12-15

上游基线：`DDDMUC/dsh-free-search` `1.2.1`（提交 `b837b2a`）

### 移植

- Crossref / arXiv 结果附带学术元数据：作者（最多 6 位）、期刊或会议、DOI、被引次数、开放获取 PDF 链接。
- `domain_search` 输出新增 `authors` / `venue` / `doi` / `citations` / `oaUrl` 字段；原生搜索文本以 `[作者 · 期刊 · cited N · doi:… · OA: …]` 追加，原有 `title` / `url` / `text` / `age` 形状不变。
- 字段全部经过清洗：DOI 仅接受 `10.x/y` 形式，作者去重并截断，OA 链接只允许凭据无关的 http(s)。

### 未移植

- 上游 `1.2.x` 新增的学术聚合来源（OpenAlex、Semantic Scholar、PubMed、Europe PMC、dblp、Zenodo、DOAJ、ChinaXiv）与 `scholar_fulltext` / `scholar_citations` 工具：会改变来源与工具清单，留作后续按需接入。

### 性能

同一台机器、同一份 mock 数据、无网络请求：

| 场景 | 0.10.2 | 0.10.3 |
| --- | --- | --- |
| 348 KB / 900 层嵌套页面正文抽取 | 532 ms | 160–260 ms |
| 2000 条原始结果清洗为 20 条 | 47.5 ms | 7–11 ms |
| 100k 字符片段预算分配 | 按字符循环 | 按项批量分配 |

- 正文序列化从「每层重建整段字符串」改为一次迭代输出，深嵌套页面由 O(n·depth) 降为 O(n)。
- 文本长度改为一次后序遍历缓存，噪声判断与 article/main 选择不再重复遍历子树。
- 结果清洗改为单次遍历并在达到目标条数后提前结束；字符串截断不再为每个字符创建数组。
- 大响应读取改为分块收集后一次 `join`，避免逐块字符串拼接。
- 片段预算分配保持逐字节相同的结果，随机 60 组参数对比 0 差异。

### 等价性与验证

- 4 类页面（深嵌套、导航/侧栏、代码块、短页）正文抽取输出与 `0.10.2` 完全一致。
- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：85 项全部通过，0 失败；新增学术元数据用例。
- 全部测试使用 mock `fetch`，未调用真实供应商接口。

> 「精简 100 倍、提速 100 倍」无法按字面实现：1300+ 行压到十几行等于删除功能，搜索耗时也主要由网络与供应商决定。本条目给出的是可测量、可复现的优化结果。

## 0.10.2 — 2026-12-14

上游基线：`DDDMUC/dsh-free-search` `1.1.2`（提交 `5e54d3f`）

### 新增

- 移植上游 SerpApi 引擎（`serpapi`），作为第 21 个需密钥独立来源：
  - `GET https://serpapi.com/search.json?engine=google`，密钥放查询串 `api_key`。
  - 不支持 `num`；一次请求即一页 10 条结果，因此不再二次请求。
  - 时间筛选映射为 Google `tbs`（`qdr:d` / `qdr:w` / `qdr:m` / `qdr:y`）。
  - 解析 `organic_results[]`，`date` 文本（`"Dec 1, 2026"`、`"3 days ago"`）统一为 `YYYY-MM-DD`。
  - 401 提示密钥无效、429 提示额度或限流；请求地址中的密钥在错误信息里替换为 `***`。
  - 默认关闭，不进入聚合、回退链或语言池；缺少密钥时不会发起请求。

### 未移植

- 上游 `1.1.1` / `1.1.2` 的其余改动属于 DSH 私有能力：设置页布局与数据源分组、扩展安装/卸载行、`bridge` 可信主机修复、俄语/中文 i18n、活动面板图标。

### 验证

- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：84 项全部通过，0 失败；新增 SerpApi 请求形状、`tbs` 映射、日期解析、密钥脱敏与 401 用例。
- `git diff --check`：无空白错误。

## 0.10.1 — 2026-12-13

上游基线：`DDDMUC/dsh-free-search` `1.1.0`（提交 `1402628`，无新提交）

### 修复

- 修复「启用扩展工具后，插件加载时自动补回 Library MCP」失效：
  - Magpie 在插件加载后用启动时读到的副本整份重写 `library.json`，会把插件刚补回的行覆盖掉。
  - 插件现在在加载后的 0–20 秒内多次校验并补回，宿主写回落地后记录会恢复。
  - 补回时同步写入 `pluginsOffered`，避免 Magpie 认为已提供而不再补、或重复添加第二行。
  - 网关地址变化时会更新本插件记录的 URL；只改本插件自己的行。
- 关闭插件时同时移除 `pluginsOffered` 标记，避免下次开启时被误判为「已提供」。

### 验证

- 真实 Magpie 0.1.6343 宿主实测：删除记录后加载插件，记录自动补回并在宿主写回后保持；关闭插件后清除，重新开启后再次补回。
- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：82 项全部通过，0 失败；新增宿主整份写回后的补回用例。
- `git diff --check`：无空白错误。

## 0.10.0 — 2026-12-13

上游基线：`DDDMUC/dsh-free-search` `1.1.0`（提交 `1402628`，无新提交）

### 修复

- 修复 `0.9.13` 的宿主重启竞态：Magpie 重启时旧宿主可能在新宿主之后才退出，旧宿主的退出清理会删掉新宿主刚补回的 MCP 记录，而 `pluginsOffered` 又会阻止 Magpie 再次补回，导致「启用扩展工具时自动补回 MCP」失效。
- 现在每次宿主加载都会写入 `magpie-free-search.host.json` 加载令牌；退出清理只在该令牌仍属于自己时执行。被替换的旧宿主不再删除记录。
- 清理仍只在插件被关闭或卸载时生效；插件仍启用、状态无法读取或条目无法识别时一律保留。

### 验证

- 新增双进程回归：旧宿主挂起 → 新宿主补回记录 → 旧宿主退出，`library.json` 中记录保持为 1。
- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：81 项全部通过，0 失败。
- `git diff --check`：无空白错误。

### 版本说明

- 仓库早期混入了上游 `v0.9.11`–`v0.9.19` 标签，`v0.9.14` 已指向上游旧提交。本版本改用 `0.10.0`，避免与上游标签冲突。

## 0.9.13 — 2026-12-13

上游基线：`DDDMUC/dsh-free-search` `1.1.0`（提交 `1402628`，无新提交）

### 新增

- 关闭或卸载插件时自动清除本插件生成的 Library MCP 记录：
  - 卸载：Magpie 宿主按 `plugin` 标记自动移除；宿主退出时本插件也会同步确认清理。
  - 关闭：插件在宿主退出前同步删除自己的记录；若宿主直接结束进程，下次加载时兜底清理。
  - 关闭「扩展工具」后重新加载插件也会清除上次留下的记录。

### 安全

- 只删除 `plugin` 字段等于 `magpie-free-search-port` 的记录；同名但无标记的用户自建服务器、其他插件记录、`pluginsOffered` 及其他 Library 字段原样保留。
- `plugins.json` 缺失、损坏、结构未知或插件条目无法识别（例如本地文件夹安装）时按“仍启用”处理，不删除任何记录；写入前保留 `library.json.codex.bak`。
- 清理是幂等的；缺少 `library.json`、无本插件记录或 JSON 损坏时返回状态而不改写文件。

### 验证

- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：79 项全部通过，0 失败；新增清理、用户自建服务器保留、插件开关状态识别和扩展工具关闭兜底用例。
- `git diff --check`：无空白错误。

## 0.9.12 — 2026-12-13

上游基线：`DDDMUC/dsh-free-search` `1.1.0`（提交 `1402628`）

### 新增

- 移植 SearchApi（`searchapi`）独立需密钥来源：`GET https://www.searchapi.io/api/v1/search`，Bearer 鉴权，支持 `last_day` / `last_week` / `last_month` / `last_year` 时间过滤，单次最多 10 条。
- 移植 Google 跳转 token 解析：搜索结果带 `link_token` 时调用免费 `google_resolve` 接口还原真实目标地址；解析失败、超时或返回错误时保留原链接，不阻断搜索。
- SearchApi 默认关闭，不进入聚合、回退链或语言池；缺少密钥时在请求前失败。

### 修复

- 移植 Exa 免密钥 MCP 时间窗修复：接口本身没有日期参数，现在会在返回前丢弃明确超出 `day` / `week` / `month` / `year` 窗口的 `Published` 结果；日期仅精确到天时保留一天余量。
- `request()`、`postJson()` 与网页抓取在 HTTP 错误中附带 `Retry-After`，例如 `HTTP 429 retry-after: 33s` 或 HTTP 日期原样透传；不会在单次工具调用内自动等待重试。

### 兼容性核对

- 上游 `1.1.0` 的深度研究扩展、DSH 活动面板、外部研究器、扩展安装器、俄语界面、按凭据层级重排的设置页，以及 OpenAlex / Semantic Scholar 可选密钥不属于 Magpie `search` hook 所需能力，未移植。
- 现有 20 个免密钥来源、搜索强度、缓存、密钥隔离、SSRF 拦截、响应大小和超时限制保持不变。
- 40 个独立来源、41 个原生入口、11 个扩展工具；没有新增运行时依赖。

### 验证

- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：76 项全部通过，0 失败；新增 SearchApi 请求 / token 解析回退、Exa 时间窗和 `Retry-After` 用例。
- `git diff --check`：无空白错误。

## 0.9.11 — 2026-12-12

上游基线：`DDDMUC/dsh-free-search` `1.0.9`（提交 `78c7895`）

### 新增

- 移植上游 `#69` 搜索强度档位 `searchProfile`：
  - `off`：跟随现有 `mode`，默认值，升级后行为不变。
  - `fast` / `balanced`：未点名具体引擎时走单引擎与现有回退链。
  - `deep`：未点名具体引擎时走多引擎路径；`multiMaxEngines` 为 0 时默认使用 6 个来源，显式配置仍优先。
- 档位只在 `mode` 为 Auto / Multi 时接管路由；工具显式传入引擎或 `mode` 固定为具体引擎时不生效。
- 设置页「搜索路由」新增「搜索强度」下拉，并纳入保存、重置与变更检测。

### 兼容性核对

- 上游 `1.0.8` / `1.0.9` 的其余提交为 DSH 俄语/中文界面文案、搜索活动 NDJSON 存储和发布提交；本插件没有对应 DSH UI 或活动面板，未移植。
- 39 个独立来源、40 个原生搜索入口、11 个扩展工具及需密钥来源默认关闭策略保持不变；没有新增请求端点或运行时依赖。
- 显式 `multi_search` / `research` 仍按原有语义执行多引擎，不受 `fast` / `balanced` 档位误伤。

### 验证

- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：73 项全部通过，0 失败；新增 Deep 默认 6 源、Fast 覆盖 Multi、显式引擎优先和设置页快照用例。
- `git diff --check`：无空白错误。

## 0.9.10 — 2026-12-11

上游基线：`DDDMUC/dsh-free-search` `1.0.7`（提交 `00e826c`；本轮为验证 `0.9.9` 后发现的问题修复，上游未再更新）

### 修复

- 正文抽取会整块删除 `<button>`，而 MDN、TypeScript twoslash 一类文档用内联 `<button class="twoslash-hover">` 包住代码标识符，导致代码块里 `createServer`、`hostname`、`port` 这类标识符整段消失，只剩 `const { } = ( ' node:http ' )`。
- 现在在 `<pre>` / `<code>` 内部遇到 `button`、`select`、`label`、`textarea`、`dialog` 时只删除标签、保留其文字；代码块之外的同类标签仍然整块删除。该行为是对上游 `#204` 的修正，上游同样存在此问题。

### 验证

- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：70 项全部通过，0 失败；新增「代码块内联标注保留标识符、正文悬浮按钮仍删除」用例。
- 真实页面抽查：`https://nodejs.org/en/about` 开启抽取后 5961 → 4561 字符，导航与页脚被剔除，`const { createServer } = require('node:http'); const hostname = ...` 代码块完整保留。
- Magpie 宿主实测：设置页勾选「抓取时提取正文」保存后 `plugins.json` 写入 `extract: simple` 并即时生效，调用宿主 `web_fetch` 工具同一页面返回抽取后的正文；取消勾选保存后回到完整正文，其余设置未被改动。

## 0.9.9 — 2026-12-11

上游基线：`DDDMUC/dsh-free-search` `1.0.7`（提交 `00e826c`）

### 新增

- 移植上游 `#204` 的可选正文抽取（`extract: simple`）：`web_fetch` / `research` 抓取后先做 `slimHtml()`，再用手写栈式解析器剔除导航、侧栏、页脚与评论区。抽取不足 300 字符、结构异常或抛错时原样返回未抽取内容，最坏等于没开。默认关闭，设置页「结果与缓存」新增「抓取时提取正文」开关。
- 移植上游 `#207`：Perplexity 只在官方端点 `api.perplexity.ai` 携带 `x-pplx-integration: magpie-free-search` 归因头，自定义网关不带，避免向第三方代理暴露插件名。

### 兼容性核对

- 上游 `1.0.6` → `1.0.7` 的其余改动为 DSH 私有能力：搜索活动面板、NDJSON 活动存储、无头浏览器代理档位与升级器，本插件没有对应宿主接口，未移植。
- 39 个来源、40 个原生入口、11 个扩展工具与费用安全默认值保持不变；正文抽取为可选开关，默认不影响现有行为。

### 验证

- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：69 项全部通过，0 失败；新增正文抽取（开启 / 关闭 / 短页面回退）与 Perplexity 归因头用例。
- `git diff --check`：无空白错误。

## 0.9.8 — 2026-12-10

核对上游 `1.0.5`（`45b3c6d`）。本轮更新集中在 DSH 搜索活动记录。为 Magpie 原生搜索入口补充缓存回归检查，验证重复查询返回相同结果且只调用一次来源。

## 0.9.7 — 2026-12-09

上游基线：`DDDMUC/dsh-free-search` `1.0.2`（提交 `3f6160d`；master 额外只有 CI 提交 `031207a`）

### 安全

- 移植上游外扫修复中的 IPv6 过渡前缀拦截：NAT64 `64:ff9b::/32` 全部拒绝，不再只检查内嵌 IPv4 是否为私网；6to4、Teredo、文档保留前缀继续拒绝。避免 `http://[64:ff9b::a9fe:a9fe]/` 一类地址经本机 NAT64 网关访问 `169.254.169.254` 等内网目标。
- 新增离线回归测试，覆盖 NAT64 公网/私网嵌入、`64:ff9b:1::/48`、6to4 和 Teredo；测试会断言不发起任何网络请求。

### 兼容性核对

- 上游 `1.0.x` 的搜索活动面板、扩展引擎安装器、抓取专用代理面板、升级器和 CI 徽章依赖 DSH 宿主能力，不适用于 Magpie。
- 外扫报告中的其余修复已核对：本插件没有密钥日志点、Markdown 研究解析器、本地向量重排或 DSH 域名引擎；请求超时覆盖正文读取阶段，不存在上游提到的响应头后挂起问题。
- 内置 39 个来源、40 个原生入口、11 个扩展工具及费用安全默认值保持不变。

### 验证

- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：66 项全部通过，0 失败。
- `git diff --check`：无空白错误。

## 0.9.6 — 2026-12-06

上游基线：`DDDMUC/dsh-free-search` `0.9.100`（提交 `520e8d8`）

### 兼容性核对

- 上游 `0.9.100` 只新增 DSH 专用的 npm 扩展引擎安装/卸载、扩展发现和回退链接线；它依赖 DSH profile、pnpm workspace 和运行时加载任意 npm 代码。
- Magpie 插件没有对应宿主能力，加载第三方引擎代码还会扩大代码执行面，因此本版本不移植扩展引擎机制；内置 39 个来源、40 个原生入口和 11 个扩展工具保持不变。
- `0.9.5` 的费用安全默认值继续生效：可选密钥来源默认先走匿名档，用户显式关闭后才优先使用密钥。

### 验证

- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：65 项全部通过，0 失败。
- `git diff --check`：无空白错误。

## 0.9.5 — 2026-12-05

上游基线：`DDDMUC/dsh-free-search` `0.9.99`（提交 `384cb88`）

### 变更

- 同步上游 0.9.99 的费用安全默认值：`keylessFirst` 默认开启。AnySearch、Tavily、Firecrawl、You.com、Exa、Parallel、Keenable 等可选密钥来源会先使用匿名档；匿名档失败后才改用 Magpie 中配置的密钥。用户仍可在设置页显式关闭。
- 设置页首次加载和保存都按“未显式关闭即开启”处理，避免旧配置缺少该字段时静默改走计费档。
- 核对 `0.9.95`–`0.9.99` 的其余更新：DSH 私有设置页重构、MCP 服务端、活动面板、PDF 抓取链和 DeepSeek Fetch 路径不适用于 Magpie 原生 `search` hook；DOI/arXiv 精确查询、来源筛选、Tapline 和尾部 DNS 点处理已在之前版本移植。

### 验证

- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：65 项全部通过，0 失败。
- 新增离线测试：默认先匿名档、显式关闭后优先使用密钥；全程 mock `fetch`，不产生真实供应商请求。

## 0.9.4 — 2026-12-04

上游基线：`DDDMUC/dsh-free-search` `0.9.88`（提交 `bf71ed4`）

### 修复

- 设置页默认不再创建内层滚动条：宽屏且内容未超高时，只保留 Magpie 宿主设置页的外层滚动条，鼠标滚轮可直接滚动整页。
- 内容自然高度超过约 2300px（窄屏、展开全部设置）时，才启用最大 2200px 的内层滚动容器，避免宿主 iframe 的 2400px 上限裁切底部。
- 内层滚动到顶部或底部后继续滚轮仍会联动外层；筛选、展开/收起设置和窗口尺寸变化都会重新计算滚动模式。

### 验证

- `node --check page/app.js`：通过。
- `node --test test.mjs`：64 项全部通过，0 失败。
- Chromium 宽屏 1200px、设置折叠：无内层滚动条，滚轮使外层 `scrollY` 从 0 变为 600。
- Chromium 620px、展开全部设置：启用内层滚动；内层到底后继续滚轮，外层 `scrollY` 从 0 变为 600。

## 0.9.3 — 2026-12-03

上游基线：`DDDMUC/dsh-free-search` `0.9.88`（提交 `bf71ed4`）

### 新增

- 接入 Tapline Brave Search：`GET https://api.tapline.sh/v1/brave-search/search`，密钥只走 `X-API-Key` 请求头，结果读取 `results[]`，支持 `past_day` / `past_week` / `past_month` / `past_year` 时间过滤。
- Tapline 作为需密钥、显式调用的独立来源，不进入默认聚合池、回退链或语言池；缺少密钥时在发请求前报错。
- 设置页滚轮改为滚动链接：内层还能滚动时由设置页处理；到达顶部或底部后，继续滚动会联动外层 Magpie 设置页。
- README 精简，删除“版本与更新日志”章节，版本信息保留在顶部，完整历史统一放在 `CHANGELOG.md`。

### 变更

- 独立来源从 38 个增加到 39 个（20 个免密钥、19 个需密钥），原生搜索入口从 39 个增加到 40 个。
- 设置页、插件简介、README 和测试中的来源数量同步更新。

### 验证

- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：64 项全部通过，0 失败。
- 无头 Chrome：来源筛选 `ddg` 显示 `2/20`；内层到底后继续滚轮，外层 `scrollY` 从 0 变为 600；内层到顶后继续反向滚轮，外层从 1200 变为 600。
- 未调用真实供应商接口；Tapline 测试使用 mock `fetch`。

### 未移植

- DSH 的外部引擎安装/卸载分组、可编辑序号的设置行、DSH 私有设置组件与对应断言。
- DSH 外部 runner 清理逻辑；Magpie 插件没有对应的外部引擎运行时。

## 0.9.2 — 2026-12-02

上游基线：`DDDMUC/dsh-free-search` `0.9.88`（提交 `06c433c`）

### 新增

- 移植上游“按名称或 ID 筛选来源”的仅显示过滤：聚合源列表和需密钥来源列表各有一个独立筛选框，支持清除按钮和 `Esc`。
- 筛选不写入 `enabled`、回退链、语言池或 Magpie 搜索 API 配置；行号、勾选状态和显示顺序保持真实值。

### 修复

- 设置页内层滚动可滚动时始终接管垂直滚轮，滚动到顶部或底部后不再把滚动链交给 Magpie 设置页，消除“内侧到底带动外侧”的双滚动体验。
- 来源筛选只重排所在面板内部，不触发其他面板换列；展开选项时原有稳定 Grid 行为保持不变。

### 验证

- `node --check index.mjs`、`node --check page/app.js`：通过。
- `node --test test.mjs`：62 项全部通过，0 失败。
- 无头 Chrome 回归：设置页 20 个免密钥来源；输入 `ddg` 显示 `2/20`，清除后恢复 20；无横向溢出。
- 无头 Chrome 滚动回归：内层滚动到底部或顶部后继续滚轮，外层设置页 `scrollY` 保持 0，不再发生滚动链传递。
- Magpie CLI 临时启用验证：`loaded=true`，39 个搜索入口、11 个扩展工具和本插件 `magpie-free-search-port` 的 Library MCP 记录均正常；验证后已恢复插件为关闭状态。
- 未调用真实供应商接口；本轮没有网络请求逻辑变更。

### 未移植

- 上游本次仅修改 DSH 私有设置 UI 与对应断言，没有搜索引擎、抓取或安全逻辑变化；DSH 的私有组件结构不适用于 Magpie 插件面板。

## 0.9.1 — 2026-12-01

上游基线：`DDDMUC/dsh-free-search` `0.9.88`（提交 `a798c4b`）

### 新增

- Crossref 支持完整 DOI 精确查询，包括 `doi:` 前缀和 `doi.org` 链接；返回作品的 DOI 与请求不一致时拒绝结果。
- arXiv 支持完整标识符查询，包括新旧编号、版本后缀、`arxiv.org` 链接和 arXiv DOI；校验返回论文与请求一致。
- Perplexity 支持 OpenAI 兼容的 `chat/completions` 端点、模型选择和引用解析，覆盖 Perplexity citations、OpenAI/OpenRouter annotations 与 Gemini grounding metadata。
- 设置页新增 Perplexity 端点与模型字段，并校验地址必须是无凭据的 http(s) URL。
- 启用扩展工具且至少注册一个工具时，插件会检查并补回自己缺失的 Magpie Library MCP 记录，写入前保留 `library.json.codex.bak`。

### 修复

- 设置页从 CSS 多列流式布局改为稳定响应式 Grid；展开选项时其他面板不再换列，选项位置保持可预期。
- 设置页滚轮滚动增加兜底，兼容不同滚动单位；内部滚动容器保留，避免宿主 iframe 高度裁切。
- 域名黑名单匹配前去掉尾部 DNS 点。
- 日期解析支持纯年份，避免 Crossref 年份被解析为 1970。

### 验证

- `node --test test.mjs`：61 项全部通过，0 失败。
- `node --check index.mjs`、`node --check page/app.js`：通过。
- 设置页在 1600 / 1200 / 800 / 620 宽度下分别为 4 / 3 / 2 / 1 列，无横向溢出；滚轮可滚动；展开面板后其他面板位置不变。
- Magpie 宿主加载成功，列出 11 个工具和 39 个搜索入口。
- 未调用真实付费供应商接口；供应商测试全部使用 mock `fetch`，MCP 测试使用临时目录。

### 未移植

- DSH 私有活动面板、侧栏与斜杠命令。
- DSH 搜索代理隧道、浏览器渲染与浏览器路径设置。
- DSH MCP 服务端与模型内置搜索。

## 0.9.0 — 2026-12-01

上游基线：`DDDMUC/dsh-free-search` `0.9.88`（提交 `a798c4b`）

该版本未单独发布，功能并入 `0.9.1`。

## 0.8.0 — 2026-11-30

上游基线：`DDDMUC/dsh-free-search` `0.9.84`（提交 `0550d06`）

### 变更

- 插件显示名改为“免费搜索”，简介与图标使用本插件资源。
- 11 个扩展工具的描述加入中文功能介绍。
- 修复 IPv4 映射 IPv6 私网地址绕过网页抓取限制的问题。

## 0.3.1 — 2026-11-20

上游基线：`DDDMUC/dsh-free-search` `0.9.73`（提交 `5dabc1d`）

### 变更

- 接入 16 个需密钥独立搜索 API，注册为独立搜索入口，默认关闭且不进入聚合池。
- 缺少密钥时在发请求前报错。
- 新增设置面板、工具栏和离线测试。
