# dsh-enhance

**简体中文** · [English](README.md)

[![Version](https://img.shields.io/badge/version-0.2.0-blue)](package.json)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![CI](https://github.com/frankfurtlin/dsh-enhance/actions/workflows/ci.yml/badge.svg)](https://github.com/frankfurtlin/dsh-enhance/actions/workflows/ci.yml)

**右侧文件栏标题栏加一个隐藏项开关，并补上 DSH 默认不支持的常见文件预览。**

![文件树标题栏的隐藏项开关与字体预览](docs/screenshots/hero.png)

## 它做什么

DSH 右侧文件树默认不显示点文件，文档预览也只覆盖固定的一批格式。本插件加一个常驻的隐藏项开关，并补齐预览，不改 DSH 安装目录，也不 import 任何 DSH Client 包。

### 1. 文件栏标题栏的隐藏项开关

DSH 自带的“显示隐藏项”眼睛仍在搜索栏里。本插件在文件页标题栏右侧、刷新和搜索图标的紧左边，再加一个眼睛按钮。它是一个真正的开关：`aria-pressed` 表示当前是否显示隐藏项，开启时是眼睛图标，关闭时是带斜杠的眼睛。

- **默认关闭**：初始状态就是 DSH 自己的 `showHidden: false`。
- **按工作区记住**：开启时把 `showHidden: true` 写进文件插件自己的 `localStorage` 条目（`dsh.sidebar-files.workspace-search.v1`），刷新后保持。这个开关和搜索栏里的内置眼睛读写同一个条目，状态互相同步。
- **不改 DSH 文件、不注入页面脚本**：开关是客户端对文件页 `sidebar.right.tab.files.actions` slot 的贡献，再加一条小的 header 排列规则，把它排到刷新/搜索左边。Host 侧只保留只读状态路由。
- **只在文件页标题栏**：文件预览打开时的工具条不变。

### 2. 补齐右侧预览

通过官方 `ctx.documentPreviews.register(...)` 与 `sidebar.right.tab.document` keyed slot 注册；不改内置渲染器，也不替换 Tab 类型。

| 渲染器 | 新增后缀 | 说明 |
|---|---|---|
| 音频 | `mp3` `wav` `flac` `ogg` `oga` `m4a` `aac` `opus` `weba` | 原生 `<audio controls>`，浏览器负责解码和播放 |
| 视频 | `mp4` `m4v` `webm` `ogv` `mov` | 原生 `<video controls>`，适配预览区尺寸 |
| 图片补充 | `avif` `jfif` `apng` | 补上内置图片列表没覆盖的浏览器可解码格式 |
| 字体 | `ttf` `otf` `woff` `woff2` | 用 `FontFace` 加载；可编辑的试打文字显示 22 / 32 / 48px 三档 |
| 归档 | `zip` `jar` | 只读解析中央目录，列出条目名与解压后大小；不解压落盘 |

所有预览都在浏览器本地渲染。插件不发起外部网络请求，不注册 Agent 工具，也不往系统提示词或会话上下文写内容；显示的是 DSH 内置预览拿到的同一份字节。

### 仍然不支持的格式（原因）

| 格式 | 原因 |
|---|---|
| `avi` `mkv` `flv` `wmv` `wma` | Chromium 无法原生解码这些容器/编码 |
| `tiff` / `tif` `heic` / `heif` `psd` `ai` `sketch` | 浏览器原生图片解码不可用或不可靠 |
| `7z` `rar` `tar` `gz` 等其它归档 | 当前只解析 ZIP/JAR 中央目录 |
| `eot` | `FontFace` 不支持 |
| ZIP64 归档 | 会明确提示不支持，而不是误读 |
| 大于 32 MiB 的文件 | 受 DSH `readBytes` 的完整文件上限约束（内置 PDF/图片/Office 同样受限） |

## 安装

需要 DSH Web profile（`web`）。在 DSH **0.2.2-rc.5** 上验证；无 npm 依赖，无构建步骤。

```bash
git clone https://github.com/frankfurtlin/dsh-enhance /opt/dsh/dsh-enhance
dsh plugin --profile web add /opt/dsh/dsh-enhance
```

用 Plugin Manager 的话，把 `/opt/dsh/dsh-enhance` 作为本地 bundle 添加即可。刷新一次 DSH 页面；profile 直接链接仓库目录，客户端改动刷新后生效。

Host 侧只注册 **`GET /enhance/status`**（复用 DSH 登录闸门）。它返回插件版本、Host 已知的 workspace 根目录（排障用）、文件偏好 key 和开关的 slot 信息。

卸载：

```bash
dsh plugin --profile web remove dsh-enhance
```

## 自检与测试

```bash
npm run check   # Host 文件与浏览器 bundle 语法检查
npm test        # node --test：8 个测试
```

测试覆盖 workspace 根目录发现、需要登录的状态路由、文件栏开关的 slot 注册、读取文件插件偏好、预览渲染器声明、字节辅助函数和 ZIP 中央目录解析。

2026-12-25 在 Chromium 里对真实 DSH 0.2.2-rc.5 验证：隐藏项默认关闭；新开关位于刷新/搜索图标紧左边；打开后隐藏项出现，并在 localStorage 写入 `showHidden: true`；刷新后仍然开启；搜索栏里的内置眼睛与开关状态同步；WAV 与 WebM 可在原生控件播放；TTF 通过 `FontFace` 加载且试打文字同步更新；ZIP 条目正确列出；JFIF/AVIF/APNG 均能解码；损坏图片显示错误而不是失败的 `<img>`；明暗主题正常；无 console/page error。

## 实现结构

```text
index.js                 Host：只注册需登录的 /enhance/status
lib/workspace-roots.js   状态路由用的 workspace 与活跃会话 cwd 发现
client.js                浏览器 bundle：文件栏开关 + 预览渲染器
locale/en.json, zh.json  插件管理器元数据
test/enhance.test.mjs    Node test runner 单测
```

- **Host** 只用 `webServer.register` 注册只读状态路由，不再注入启动脚本；可选读取 `workspaceRegistry` 与 `sessions` 做诊断。
- **Client** 是手写的 `window.__ModuleLoader__.load` 工厂，只 `require('react')`，不 import `@deepseek-ai/dsh-client-*`。它在客户端模块依赖里声明需要 sidebar-files 插件，确保对方的 slot 先存在。
- **标题栏开关**直接读取文件插件的偏好 key；切换时驱动文件插件自己的内置眼睛控制（需要时短暂展开搜索栏再收起），让文件插件的 store 立即更新并持久化；公开 API 没有暴露这个 store。开关通过观察眼睛的 `aria-pressed` 和浏览器 `storage` 事件保持同步。
- **样式** 来自自己的 `<style id="dsh-enhance-style">`，插件卸载时移除。
- **ZIP** 只读取中央目录元数据，不校验 CRC、不解压内容。

## 安全

见 [SECURITY.md](SECURITY.md)。这是个人自托管插件，不提供托管服务，也没有支持 SLA。

## License

[MIT](LICENSE) © 2026 frankfurtlin
