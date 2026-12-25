# Security policy

This is a **personal, self-hosted** DSH plugin. There is no hosted service and no security response SLA, but reports are welcome and will be handled on a best-effort basis.

## How to report

1. **Preferred: GitHub private vulnerability reporting** — open a draft advisory at
   [Security Advisories](https://github.com/frankfurtlin/dsh-enhance/security/advisories/new). Only the maintainer can see it.
2. **Fallback: issue** — if private reporting is unavailable, open an issue that says only that there is a security concern. Do not post reproduction steps, payloads or affected paths publicly; the maintainer will follow up.

## Supported versions

The latest commit on `main`. Please reproduce against that revision before reporting.

## What this repository touches

`dsh-enhance` is a browser-side enhancement plus a small Host half:

- It registers preview renderers through DSH's public `documentPreviews` / slot APIs and renders local file bytes with browser-native `<audio>`, `<video>`, `<img>`, `FontFace` and a read-only ZIP directory parser.
- It adds a dotfile switch to the files page header through the public `sidebar.right.tab.files.actions` slot. The switch reads and writes the files plugin's own `localStorage` preference (`dsh.sidebar-files.workspace-search.v1`) and drives that plugin's built-in eye control with DOM clicks so its store updates live. It does **not** inject a page script or modify the DSH installation.
- It registers `GET /enhance/status` for diagnostics; the route reuses DSH's own `connection.requestRejection` login gate.
- It does not make outbound network requests, does not register Agent tools, and does not write file contents to disk. The only persistent write is the files plugin's own `showHidden` preference when the user toggles the switch.

The most useful reports are:

- bypassing the DSH login gate or the `/enhance/status` route;
- script or HTML injection through the status payload, file names, media labels, or ZIP entry names;
- exposing file bytes, workspace paths or credentials to a page or route that should not see them (for example through `blob:` URLs, preview labels or the status route);
- preview handlers reading or acting on files outside the user's workspace;
- the header switch changing the wrong workspace's preference or breaking the files plugin's state.

The built-in 32 MiB complete-file cap and browser codec limits are documented product limits, not vulnerabilities.
