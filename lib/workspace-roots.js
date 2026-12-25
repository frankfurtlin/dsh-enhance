/**
 * Workspace-root discovery for dsh-enhance.
 *
 * The browser preference store for the right-Sidebar file tree is seeded from
 * a global injected into index.html before the app boots. That seed needs the
 * workspace roots known to the Host: every registered workspace plus every
 * live Session's working directory (the two can spell the same directory
 * differently when a symlink is involved, and the file tree keys preferences by
 * the Session's cwd string, not by the canonical workspace path).
 */

/**
 * Normalize a working directory the same way the file tree's workspaceKey does.
 * @param {unknown} path - raw working directory.
 * @returns {string} the normalized preference key, or '' for an unusable value.
 */
export function normalizeWorkspaceKey(path) {
  if (typeof path !== 'string' || path === '') return ''
  const trimmed = path.replace(/[/\\]+$/, '')
  if (trimmed === '') return path.slice(0, 1)
  if (/^[A-Za-z]:$/.test(trimmed) && path.length > trimmed.length) return path.slice(0, 3)
  return trimmed
}

function rootsOf(service, pick) {
  const list = (() => {
    try {
      return typeof service?.list === 'function' ? service.list() : []
    } catch {
      return []
    }
  })()
  const roots = []
  for (const item of Array.isArray(list) ? list : []) {
    const value = pick(item)
    if (typeof value === 'string' && value !== '') roots.push(value)
  }
  return roots
}

/**
 * Collect the working-directory strings the file-tree preference book may use.
 * @param {import('@deepseek-ai/cordis').Context} ctx - Host plugin context.
 * @returns {string[]} unique roots in discovery order.
 */
export function collectWorkspaceRoots(ctx) {
  const get = (name) => {
    try {
      return typeof ctx?.get === 'function' ? ctx.get(name, false) : undefined
    } catch {
      return undefined
    }
  }
  const seen = new Set()
  const out = []
  const add = (value) => {
    if (typeof value !== 'string' || value === '') return
    const key = normalizeWorkspaceKey(value)
    if (key === '' || seen.has(key)) return
    seen.add(key)
    out.push(value)
  }
  for (const path of rootsOf(get('workspaceRegistry'), workspace => workspace?.path)) add(path)
  for (const cwd of rootsOf(get('sessions'), session => session?.header?.cwd)) add(cwd)
  return out
}
