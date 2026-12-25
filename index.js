/**
 * dsh-enhance — Host half.
 *
 * Exposes a read-only `/enhance/status` self-check route behind DSH's own
 * connection gate. The files-header dotfile switch, the boot-free preference
 * handling, and the document previews all live in `client.js`; the Host no
 * longer touches index.html or writes any browser preference.
 */
import { readFileSync } from 'node:fs'
import { collectWorkspaceRoots } from './lib/workspace-roots.js'

export const name = 'dsh-enhance'

/** The diagnostic route is served through the Web server. */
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
          preferenceKey: 'dsh.sidebar-files.workspace-search.v1',
          hiddenToggle: {
            slot: 'sidebar.right.tab.files.actions',
            id: 'dsh-enhance.hidden-toggle',
            defaultVisible: false,
            persistedIn: 'localStorage',
          },
          workspaceRoots: roots,
        })
      },
    })
  }, 'dsh-enhance: /enhance/status')
}
