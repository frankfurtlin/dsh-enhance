/**
 * dsh-enhance — Host half.
 *
 * 1. Publishes the known workspace roots and the boot script through the
 *    official `webserver/index-inject` seam, before the Web app boots: the
 *    right-Sidebar file tree then defaults to showing hidden entries without
 *    touching any DSH installation file.
 * 2. Exposes a read-only `/enhance/status` self-check route behind DSH's own
 *    connection gate. The document previews themselves live in `client.js`.
 */
import { readFileSync } from 'node:fs'
import { BOOT_SCRIPT } from './lib/boot-script.js'
import { collectWorkspaceRoots } from './lib/workspace-roots.js'

export const name = 'dsh-enhance'

/** The boot payload needs the Web server's index injection event. */
export const inject = ['webServer']

export const STATUS_PATH = '/enhance/status'

function versionOf() {
  try {
    return JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version ?? null
  } catch {
    return null
  }
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(body)
}

function rejectUnprivileged(ctx, req, res) {
  let rejection
  try {
    const connection = ctx.get('connection', false)
    rejection = connection && typeof connection.requestRejection === 'function'
      ? connection.requestRejection(req)
      : 401
  } catch {
    rejection = 401
  }
  if (!rejection) return false
  sendJson(res, rejection, {
    ok: false,
    error: rejection === 403 ? 'host or origin is not trusted' : 'dsh web authentication required',
  })
  return true
}

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 */
export function apply(ctx) {
  ctx.on('webserver/index-inject', (table) => {
    let roots = []
    try {
      roots = collectWorkspaceRoots(ctx)
    } catch (error) {
      try { ctx.logger?.warn?.(`dsh-enhance: workspace roots unavailable: ${String(error?.message ?? error)}`) } catch {}
    }
    table.push({ kind: 'global', name: '__DSH_ENHANCE_WORKSPACE_ROOTS__', value: roots })
    table.push({ kind: 'script', placement: 'head', text: BOOT_SCRIPT })
  })

  ctx.effect(() => {
    if (typeof ctx.webServer?.register !== 'function') return undefined
    return ctx.webServer.register({
      kind: 'exact',
      path: STATUS_PATH,
      handler(req, res) {
        if (rejectUnprivileged(ctx, req, res)) return
        let roots = []
        try { roots = collectWorkspaceRoots(ctx) } catch {}
        sendJson(res, 200, {
          ok: true,
          plugin: name,
          version: versionOf(),
          bootScriptBytes: Buffer.byteLength(BOOT_SCRIPT, 'utf8'),
          preferenceKey: 'dsh.sidebar-files.workspace-search.v1',
          optOutKey: 'dsh.enhance.workspace-search.showHidden.optout.v1',
          workspaceRoots: roots,
        })
      },
    })
  }, 'dsh-enhance: /enhance/status')
}
