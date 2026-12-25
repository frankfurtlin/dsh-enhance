# dsh-enhance

**English** · [简体中文](README.zh-CN.md)

[![Version](https://img.shields.io/badge/version-0.2.0-blue)](package.json)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![CI](https://github.com/frankfurtlin/dsh-enhance/actions/workflows/ci.yml/badge.svg)](https://github.com/frankfurtlin/dsh-enhance/actions/workflows/ci.yml)

**A dotfile switch in the files header, plus previews for the common formats DSH leaves unrendered.**

![Dotfile switch in the file tree header beside a font preview](docs/screenshots/hero.png)

## What it does

DSH's right-Sidebar file tree hides dotfiles by default, and its document previewer stops at a fixed set of formats. This plugin adds an always-visible switch for the hidden entries and fills the preview gaps — without importing any DSH client package or changing the DSH installation.

### 1. A dotfile switch in the files header

The built-in eye toggle inside the search bar still exists. This plugin adds a second eye button at the right end of the files page header, immediately left of the refresh and search icons. It is a real toggle: `aria-pressed` reflects whether hidden entries are currently shown, and the icon is an eye when on and a crossed-out eye when off.

- **Off by default.** The initial state is DSH's own `showHidden: false`.
- **Remembered per workspace.** Turning it on writes `showHidden: true` into the files plugin's own `localStorage` entry (`dsh.sidebar-files.workspace-search.v1`), so the choice survives reloads. Both this switch and the built-in search-bar eye read and write that same entry and stay in sync.
- **No DSH files are modified and no page script is injected.** The switch is a client-side contribution to the files page's `sidebar.right.tab.files.actions` slot, plus a small header layout rule that places it left of refresh/search. The Host half only serves the read-only status route.
- **Header-only.** The switch appears beside the files page's refresh/search controls; a file preview's toolbar is unchanged.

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

If you use Plugin Manager, add `/opt/dsh/dsh-enhance` as a local bundle instead. Refresh the page once; the profile links the checkout directly, so client-side changes appear after a refresh.

The Host half exposes **`GET /enhance/status`** behind DSH's normal login gate. It reports the plugin version, the workspace roots known to the Host (for diagnostics), the files-preference key and the toggle's slot metadata.

To uninstall:

```bash
dsh plugin --profile web remove dsh-enhance
```

## Checks

```bash
npm run check   # syntax-check the Host files and the browser bundle
npm test        # node --test: 8 tests
```

The tests cover workspace-root discovery, the auth-gated status route, the files-header toggle registration, reading the files plugin's preference, renderer declarations, byte helpers and ZIP central-directory parsing.

Verified on 2026-12-25 in Chromium against DSH 0.2.2-rc.5: hidden entries are off by default; the new header switch sits immediately left of refresh/search; turning it on shows dotfiles and stores `showHidden: true` in localStorage; the on state survives a reload; the built-in search-bar eye stays in sync with the switch; WAV and WebM play in native controls; TTF loads through `FontFace` and the sample text updates; ZIP entries list correctly; JFIF/AVIF/APNG decode; broken images show an error instead of a failed `<img>`; light and dark themes render; no console or page errors.

## How it's put together

```text
index.js                 Host: /enhance/status only (auth-gated)
lib/workspace-roots.js   workspace + live-session cwd discovery for the status route
client.js                browser bundle: files-header switch + preview renderers
locale/en.json, zh.json  plugin-manager metadata
test/enhance.test.mjs    unit tests (Node test runner)
```

- **Host** registers just the read-only status route through `webServer.register`; it no longer injects a startup script. It optionally reads `workspaceRegistry` and `sessions` for diagnostics.
- **Client** is a hand-written `window.__ModuleLoader__.load` factory. It only requires `react`; it does not import `@deepseek-ai/dsh-client-*` packages. It does depend on the sidebar-files plugin through the DSH client module graph so its slot exists first.
- **The header switch** reads the files plugin's preference key directly. To change it, it drives the files plugin's own built-in eye control (opening the search bar briefly when needed) so the files plugin's store updates live and persists the change; the public API does not expose that store. It observes the eye's `aria-pressed` and the browser `storage` event to stay in sync.
- **Styles** come from a scoped `<style id="dsh-enhance-style">` that is removed when the plugin unloads.
- **ZIP** parsing reads only the central directory metadata; CRCs are not checked and no entry is decompressed.

## Security

See [SECURITY.md](SECURITY.md). This is a personal, self-hosted plugin with no hosted service and no support SLA.

## License

[MIT](LICENSE) © 2026 frankfurtlin
