# dsh-enhance

**English** · [简体中文](README.zh-CN.md)

[![Version](https://img.shields.io/badge/version-0.1.0-blue)](package.json)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![CI](https://github.com/frankfurtlin/dsh-enhance/actions/workflows/ci.yml/badge.svg)](https://github.com/frankfurtlin/dsh-enhance/actions/workflows/ci.yml)

**Dotfiles in the right-Sidebar file tree by default, plus previews for the common formats DSH leaves unrendered.**

![Hidden files in the file tree beside a font preview](docs/screenshots/hero.png)

## What it does

DSH's right-Sidebar file tree hides dotfiles by default, and its document previewer stops at a fixed set of formats. This plugin fills both gaps without importing any DSH client package or changing the DSH installation.

### 1. Hidden files, visible by default

The built-in eye toggle still exists — its default is just `showHidden: false` for every workspace. `dsh-enhance` injects one fixed startup script through the official `webserver/index-inject` seam. Before the files plugin reads its preferences, the script adds `showHidden: true` to each known workspace root, so `.git`, `.env`, `.github` and `.dsh` appear immediately.

- **The eye toggle still wins.** Turning it off records an explicit choice for that workspace in a separate opt-out key. The choice survives reloads and the plugin will not force it back on. Turning it back on clears the opt-out.
- **No DSH files are modified.** The script lives in page memory only; it is not a runtime patch.
- **No preference is written until you change one.** The default is merged on read. If you remove the plugin before touching the toggle, the built-in preference stays untouched.
- **Workspace roots are seeded when the page is rendered.** A workspace created while the page is open is picked up after a refresh. Multi-tab preference changes are not cross-tab live-synced — that is the original files plugin's behavior.

### 2. More document previews

Registered through the public `ctx.documentPreviews.register(...)` API and the keyed `sidebar.right.tab.document` slot. Existing renderers and tab types are left alone.

| Renderer | Added extensions | Behavior |
|---|---|---|
| Audio | `mp3` `wav` `flac` `ogg` `oga` `m4a` `aac` `opus` `weba` | Native `<audio controls>`; the browser handles decode and playback |
| Video | `mp4` `m4v` `webm` `ogv` `mov` | Native `<video controls>`, fitted to the preview pane |
| Image | `avif` `jfif` `apng` | Added to the built-in image formats as `<img>` |
| Font | `ttf` `otf` `woff` `woff2` | Loaded with the browser's `FontFace`; an editable sample shows 22 / 32 / 48 px lines |
| Archive | `zip` `jar` | Read-only central-directory listing with entry names and uncompressed sizes; nothing is extracted |

All rendering happens locally. The plugin makes no outbound requests, registers no Agent tools, and writes nothing to the prompt or session context. It displays the same bytes DSH's built-in previews receive.

### Not supported (and why)

| Format | Why |
|---|---|
| `avi` `mkv` `flv` `wmv` `wma` | Chromium cannot decode these containers/codecs natively |
| `tiff` / `tif` `heic` / `heif` `psd` `ai` `sketch` | Browser-native image decoding is unavailable or unreliable |
| `7z` `rar` `tar` `gz` and other archives | The previewer lists ZIP/JAR directories only |
| `eot` | Not supported by `FontFace` |
| ZIP64 archives | Rejected with an explicit message rather than misread |
| Files larger than 32 MiB | DSH's `readBytes` complete-file cap (the built-in PDF/image/Office previews share it) |

## Install

Requires a DSH Web profile (`web`). Tested with DSH **0.2.2-rc.5**. There are no npm dependencies and no build step.

```bash
git clone https://github.com/frankfurtlin/dsh-enhance /opt/dsh/dsh-enhance
dsh plugin --profile web add /opt/dsh/dsh-enhance
```

If you use Plugin Manager, add `/opt/dsh/dsh-enhance` as a local bundle instead. Refresh the DSH page once. Host plugin changes are picked up immediately because the profile links the checkout directly.

The Host half exposes **`GET /enhance/status`** behind DSH's normal login gate. It reports the plugin version, workspace roots found at the next page render, and the preference/opt-out keys; it is useful when debugging why the hidden-file default did not appear.

To uninstall:

```bash
dsh plugin --profile web remove dsh-enhance
```

## Checks

```bash
npm run check   # syntax-check the Host files and the browser bundle
npm test        # node --test: 12 tests
```

The tests cover boot-script preference seeding and opt-out handling, workspace-root discovery, the Host injection seam, renderer declarations, byte helpers and ZIP central-directory parsing.

Verified on 2026-12-25 in Chromium against DSH 0.2.2-rc.5: hidden entries visible by default; the eye-off choice hides them and survives reload; eye-on restores them; WAV and WebM play in native controls; TTF loads through `FontFace` and the sample text updates; ZIP entries list correctly; JFIF/AVIF/APNG decode; broken images show an error instead of a failed `<img>`; light and dark themes render; no console or page errors.

## How it's put together

```text
index.js                 Host: index-inject rows + /enhance/status (auth-gated)
lib/boot-script.js       fixed startup script: seeds / preserves the hidden-files preference
lib/workspace-roots.js   workspace + live-session cwd discovery
client.js                browser bundle: documentPreviews registrations and renderers
locale/en.json, zh.json  plugin-manager metadata
test/enhance.test.mjs    unit tests (Node test runner)
```

- **Host** uses `webServer.register` and `webserver/index-inject`, plus optional reads of `workspaceRegistry` and `sessions`.
- **Client** is a hand-written `window.__ModuleLoader__.load` factory. It only requires `react`; it does not import `@deepseek-ai/dsh-client-*` packages.
- **Styles** come from a scoped `<style id="dsh-enhance-style">` that is removed when the plugin unloads.
- **ZIP** parsing reads only the central directory metadata; CRCs are not checked and no entry is decompressed.

## Security

See [SECURITY.md](SECURITY.md). This is a personal, self-hosted plugin with no hosted service and no support SLA.

## License

[MIT](LICENSE) © 2026 frankfurtlin
