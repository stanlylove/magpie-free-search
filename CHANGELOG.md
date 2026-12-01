# 更新日志

本项目的插件版本、Git 标签和 GitHub Release 使用同一个版本号。每条记录同时标注本次同步的上游 `DDDMUC/dsh-free-search` 版本与提交，便于核对移植范围。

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
