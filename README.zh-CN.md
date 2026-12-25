# dsh-enhance

**简体中文** · [English](README.md)

[![Version](https://img.shields.io/badge/version-0.1.0-blue)](package.json)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![CI](https://github.com/frankfurtlin/dsh-enhance/actions/workflows/ci.yml/badge.svg)](https://github.com/frankfurtlin/dsh-enhance/actions/workflows/ci.yml)

**让 DSH 右侧文件树默认显示隐藏文件，并补上 DSH 默认不支持的常见文件预览。**

![隐藏文件树与字体预览](docs/screenshots/hero.png)

## 它做什么

DSH 右侧文件树默认不显示点文件；文档预览也只覆盖固定的一批格式。本插件补上这两处，不改 DSH 安装目录，也不 import 任何 DSH Client 包。

### 1. 右侧文件树默认显示隐藏文件

DSH 自带的文件树本来就有“显示隐藏项”的眼睛按钮，只是每个工作区的默认值是 `showHidden: false`。本插件通过官方 `webserver/index-inject` 注入一段固定启动脚本：在文件插件读取偏好之前，为当前已注册的 workspace 根目录补上 `showHidden: true`。因此 `.git`、`.env`、`.github`、`.dsh` 这类以 `.` 开头的文件和目录会直接出现在文件树和搜索里。

- **眼睛按钮仍然有效**：手动关掉后，本插件会把该工作区的明确关闭选择记在独立的 opt-out key 里；刷新不会又被强行打开，再次打开后恢复。
- **不改 DSH 文件**：启动脚本只存在于页面进程内，不是运行时补丁。
- **没有改动偏好时不写盘**：默认值是在读取时合并的；如果用户在动过眼睛按钮之前卸载插件，内置偏好保持原样。
- **边界**：种子取自页面渲染时已知的 workspace 根目录和活跃会话 cwd。页面打开期间新建的 workspace 要刷新一次才会被纳入；原插件的多标签页偏好本来也不跨标签实时同步。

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

用 Plugin Manager 的话，把 `/opt/dsh/dsh-enhance` 作为本地 bundle 添加即可。刷新一次 DSH 页面；profile 直接链接仓库目录，所以改 Host 代码会立即生效。

Host 侧还会注册 **`GET /enhance/status`**（复用 DSH 登录闸门）。它返回插件版本、下次页面渲染时发现的 workspace 根目录以及偏好/opt-out key，用于排查“隐藏项默认值没生效”。

卸载：

```bash
dsh plugin --profile web remove dsh-enhance
```

## 自检与测试

```bash
npm run check   # Host 文件与浏览器 bundle 语法检查
npm test        # node --test：12 个测试
```

测试覆盖启动脚本的偏好注入与 opt-out、workspace 根目录发现、Host 注入缝、预览渲染器声明、字节辅助函数和 ZIP 中央目录解析。

2026-12-25 在 Chromium 里对真实 DSH 0.2.2-rc.5 验证：隐藏项默认显示；眼睛关闭后隐藏并跨刷新保持；重新打开后恢复；WAV 与 WebM 可在原生控件播放；TTF 通过 `FontFace` 加载且试打文字同步更新；ZIP 条目正确列出；JFIF/AVIF/APNG 均能解码；损坏图片显示错误而不是失败的 `<img>`；明暗主题正常；无 console/page error。

## 实现结构

```text
index.js                 Host：index-inject 行 + 需登录的 /enhance/status
lib/boot-script.js       固定启动脚本：注入并保留隐藏文件偏好
lib/workspace-roots.js   workspace 与活跃会话 cwd 发现
client.js                浏览器 bundle：documentPreviews 注册与渲染器
locale/en.json, zh.json  插件管理器元数据
test/enhance.test.mjs    Node test runner 单测
```

- **Host** 使用 `webServer.register`、`webserver/index-inject`，可选读取 `workspaceRegistry` 与 `sessions`。
- **Client** 是手写的 `window.__ModuleLoader__.load` 工厂，只 `require('react')`，不 import `@deepseek-ai/dsh-client-*`。
- **样式** 来自自己的 `<style id="dsh-enhance-style">`，插件卸载时移除。
- **ZIP** 只读取中央目录元数据，不校验 CRC、不解压内容。

## 安全

见 [SECURITY.md](SECURITY.md)。这是个人自托管插件，不提供托管服务，也没有支持 SLA。

## License

[MIT](LICENSE) © 2026 frankfurtlin
