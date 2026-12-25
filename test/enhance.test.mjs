import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { BOOT_SCRIPT } from '../lib/boot-script.js'
import { collectWorkspaceRoots, normalizeWorkspaceKey } from '../lib/workspace-roots.js'
import { apply as applyHost, STATUS_PATH } from '../index.js'

const PREF_KEY = 'dsh.sidebar-files.workspace-search.v1'
const OPT_OUT_KEY = 'dsh.enhance.workspace-search.showHidden.optout.v1'

function loadClient() {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  let definition
  const window = { __ModuleLoader__: { load(value) { definition = value } } }
  vm.runInNewContext(source, { window, TextDecoder })
  assert.equal(definition.id, 'dsh-enhance')
  const fakeReact = {
    createElement() { return undefined },
    useState(value) { return [typeof value === 'function' ? value() : value, () => {}] },
    useEffect() {},
    useMemo(fn) { return fn() },
  }
  const factory = definition.factory
  const module = factory((name) => {
    if (name === 'react') return fakeReact
    throw new Error(`unexpected require ${name}`)
  })
  return module
}

/** A tiny in-memory Storage class; every boot-script test gets a fresh prototype. */
function makeStorage(initial = {}) {
  class Storage {
    constructor() { this.map = new Map(Object.entries(initial)) }
    getItem(key) { return this.map.has(key) ? this.map.get(key) : null }
    setItem(key, value) { this.map.set(key, String(value)) }
    removeItem(key) { this.map.delete(key) }
  }
  return Storage
}

function boot(storage, roots) {
  const context = {
    globalThis: null,
    __DSH_ENHANCE_WORKSPACE_ROOTS__: roots,
    localStorage: storage,
    Storage: storage.constructor,
  }
  context.globalThis = context
  vm.runInNewContext(BOOT_SCRIPT, context)
  return storage
}

test('boot script seeds showHidden for known roots without writing on read', () => {
  const Storage = makeStorage()
  const storage = boot(new Storage(), ['/root/a', '/root/b/'])
  assert.equal(storage.map.size, 0)
  const value = JSON.parse(storage.getItem(PREF_KEY))
  assert.deepEqual(value, {
    '/root/a': { showHidden: true },
    '/root/b': { showHidden: true },
  })
})

test('boot script preserves other fields and respects an explicit false', () => {
  const initial = {
    [PREF_KEY]: JSON.stringify({
      '/root/a': { rules: [] },
      '/root/b': { showHidden: false },
      '/root/c': { showHidden: true, respectGitignore: false },
    }),
  }
  const storage = boot(new (makeStorage(initial))(), ['/root/a', '/root/b', '/root/c'])
  const value = JSON.parse(storage.getItem(PREF_KEY))
  assert.deepEqual(value['/root/a'], { rules: [], showHidden: true })
  assert.deepEqual(value['/root/b'], { showHidden: false })
  assert.deepEqual(value['/root/c'], { showHidden: true, respectGitignore: false })
})

test('boot script records an explicit eye-off and does not re-enable it on reboot', () => {
  const Storage = makeStorage()
  const storage = boot(new Storage(), ['/root/a', '/root/b'])
  const snapshot = JSON.parse(storage.getItem(PREF_KEY))
  delete snapshot['/root/a'].showHidden
  storage.setItem(PREF_KEY, JSON.stringify(snapshot))
  assert.deepEqual(JSON.parse(storage.getItem(OPT_OUT_KEY)), { '/root/a': true })

  const raw = Object.fromEntries(storage.map)
  const rebooted = boot(new (makeStorage(raw))(), ['/root/a', '/root/b'])
  const value = JSON.parse(rebooted.getItem(PREF_KEY))
  assert.deepEqual(value['/root/a'], {})
  assert.deepEqual(value['/root/b'], { showHidden: true })
})

test('boot script clears the opt-out when the eye is turned back on', () => {
  const Storage = makeStorage()
  const storage = boot(new Storage(), ['/root/a'])
  const snapshot = JSON.parse(storage.getItem(PREF_KEY))
  delete snapshot['/root/a'].showHidden
  storage.setItem(PREF_KEY, JSON.stringify(snapshot))
  assert.deepEqual(JSON.parse(storage.getItem(OPT_OUT_KEY)), { '/root/a': true })

  storage.setItem(PREF_KEY, JSON.stringify({ '/root/a': { showHidden: true } }))
  assert.deepEqual(JSON.parse(storage.getItem(OPT_OUT_KEY)), {})
  const rebooted = boot(new (makeStorage(Object.fromEntries(storage.map)))(), ['/root/a'])
  assert.deepEqual(JSON.parse(rebooted.getItem(PREF_KEY))['/root/a'], { showHidden: true })
})

test('boot script is a no-op without storage or roots', () => {
  assert.doesNotThrow(() => vm.runInNewContext(BOOT_SCRIPT, { globalThis: {}, __DSH_ENHANCE_WORKSPACE_ROOTS__: ['/root/a'] }))
  const Storage = makeStorage()
  const storage = boot(new Storage(), [])
  assert.equal(storage.getItem(PREF_KEY), null)
})

test('workspace root normalization matches the files plugin', () => {
  assert.equal(normalizeWorkspaceKey('/root/a/'), '/root/a')
  assert.equal(normalizeWorkspaceKey('/'), '/')
  assert.equal(normalizeWorkspaceKey('C:\\'), 'C:\\')
  assert.equal(normalizeWorkspaceKey('C:/'), 'C:/')
  assert.equal(normalizeWorkspaceKey('C:/work'), 'C:/work')
  assert.equal(normalizeWorkspaceKey(''), '')
  assert.equal(normalizeWorkspaceKey(null), '')
})

test('collectWorkspaceRoots combines registry workspaces and live session cwds', () => {
  const fake = {
    get(name) {
      if (name === 'workspaceRegistry') return { list: () => [{ path: '/root/a' }, { path: '/root/shared' }] }
      if (name === 'sessions') return { list: () => [{ header: { cwd: '/root/a' } }, { header: { cwd: '/root/b' } }] }
      return undefined
    },
  }
  assert.deepEqual(collectWorkspaceRoots(fake), ['/root/a', '/root/shared', '/root/b'])
  assert.deepEqual(collectWorkspaceRoots({ get() { throw new Error('service unavailable') } }), [])
})

test('host apply injects the workspace roots and boot script and registers status', () => {
  const listeners = new Map()
  const routes = []
  const fake = {
    get(name) {
      if (name === 'workspaceRegistry') return { list: () => [{ path: '/root/project' }] }
      if (name === 'sessions') return { list: () => [{ header: { cwd: '/root/project' } }] }
      return undefined
    },
    on(name, fn) { listeners.set(name, fn) },
    effect(fn) { return fn() },
    webServer: { register(route) { routes.push(route); return () => {} } },
    logger: { warn() {} },
  }
  applyHost(fake)
  assert.equal(routes.length, 1)
  assert.equal(routes[0].path, STATUS_PATH)
  const table = []
  listeners.get('webserver/index-inject')(table)
  assert.equal(table.length, 2)
  assert.deepEqual(table[0], { kind: 'global', name: '__DSH_ENHANCE_WORKSPACE_ROOTS__', value: ['/root/project'] })
  assert.equal(table[1].kind, 'script')
  assert.equal(table[1].placement, 'head')
  assert.match(table[1].text, /workspace-search\.v1/)
})

test('client registers five renderers and bodies through the official services', () => {
  const mod = loadClient()
  const dictionaries = []
  const definitions = []
  const registrations = []
  const ctx = {
    locale: {
      bind() { return key => key },
      register(namespace, dicts) { dictionaries.push({ namespace, dicts }); return () => {} },
    },
    effect(fn) { return fn() },
    documentPreviews: {
      register(definition) { definitions.push(definition); return () => {} },
    },
    slots: {
      inject(name, fn) { assert.equal(name, 'sidebar.right.tab.document'); return fn() },
      register(definition, component) { registrations.push({ definition, component }); return () => {} },
    },
  }
  mod.apply(ctx)
  assert.equal(mod.inject.join(','), 'slots,locale,documentPreviews')
  assert.equal(dictionaries.length, 1)
  assert.equal(dictionaries[0].namespace, 'dshEnhance')
  assert.deepEqual(Object.keys(dictionaries[0].dicts).sort(), ['en', 'zh'])
  assert.deepEqual(Object.keys(dictionaries[0].dicts.zh).sort(), Object.keys(dictionaries[0].dicts.en).sort())
  assert.equal(definitions.length, 5)
  assert.equal(registrations.length, 5)
  const ids = new Set()
  for (const definition of definitions) {
    assert.equal(ids.has(definition.id), false)
    ids.add(definition.id)
    assert.equal(definition.loading, 'bytes-complete')
    assert.equal(definition.wrap, false)
    assert.equal(definition.priority, 'extension')
    assert.equal(typeof definition.title(), 'string')
    assert.deepEqual(Array.from(definition.binaryExtensions), Array.from(definition.extensions))
    assert.equal(new Set(Array.from(definition.extensions)).size, definition.extensions.length)
  }
  assert.deepEqual(registrations.map(item => item.definition.key).sort(), Array.from(ids).sort())
  for (const item of registrations) {
    assert.equal(item.definition.name, 'sidebar.right.tab.document')
    assert.equal(item.definition.locale, 'dshEnhance')
    assert.equal(typeof item.component, 'function')
  }
})

test('client helpers resolve names and media types', () => {
  const { __test } = loadClient()
  assert.equal(__test.fileNameOf('dsh-resource://file/session/s1/%E9%9F%B3%E9%A2%91.mp3'), '音频.mp3')
  assert.equal(__test.extensionOf('dsh-resource://file/session/s1/a/b.MP4'), 'mp4')
  assert.equal(__test.mediaMime('audio', 'flac'), 'audio/flac')
  assert.equal(__test.mediaMime('video', 'webm'), 'video/webm')
  assert.equal(__test.imageMime('avif'), 'image/avif')
  assert.equal(__test.formatBytes(1536), '1.5 KB')
})

test('client declares unique extension renderers across the new formats', () => {
  const { __test } = loadClient()
  const renderers = __test.renderers
  const ids = new Set(renderers.map(renderer => renderer.id))
  assert.equal(ids.size, renderers.length)
  const all = new Set(renderers.flatMap(renderer => renderer.extensions))
  for (const extension of ['mp3', 'wav', 'flac', 'ogg', 'm4a', 'opus', 'mp4', 'webm', 'mov', 'avif', 'jfif', 'apng', 'ttf', 'otf', 'woff', 'woff2', 'zip', 'jar']) {
    assert.equal(all.has(extension), true, extension)
  }
})

function makeZip(files) {
  const encoder = new TextEncoder()
  const locals = []
  const centrals = []
  let offset = 0
  for (const file of files) {
    const name = encoder.encode(file.name)
    const data = encoder.encode(file.data || '')
    const local = new Uint8Array(30 + name.length + data.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(4, 20, true)
    lv.setUint16(6, 0x800, true)
    lv.setUint16(8, 0, true)
    lv.setUint32(18, data.length, true)
    lv.setUint32(22, data.length, true)
    lv.setUint16(26, name.length, true)
    local.set(name, 30)
    local.set(data, 30 + name.length)
    locals.push(local)

    const central = new Uint8Array(46 + name.length)
    const cv = new DataView(central.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(8, 0x800, true)
    cv.setUint16(10, 0, true)
    cv.setUint32(20, data.length, true)
    cv.setUint32(24, data.length, true)
    cv.setUint16(28, name.length, true)
    cv.setUint32(42, offset, true)
    central.set(name, 46)
    centrals.push(central)
    offset += local.length
  }
  const directory = centrals.reduce((sum, item) => sum + item.length, 0)
  const eocd = new Uint8Array(22)
  const ev = new DataView(eocd.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(8, files.length, true)
  ev.setUint16(10, files.length, true)
  ev.setUint32(12, directory, true)
  ev.setUint32(16, offset, true)
  const out = new Uint8Array(offset + directory + eocd.length)
  let cursor = 0
  for (const part of [...locals, ...centrals, eocd]) { out.set(part, cursor); cursor += part.length }
  return out
}

test('zip parser reads central directory entries and reports zip64/invalid', () => {
  const { __test } = loadClient()
  const archive = makeZip([
    { name: 'dir/' },
    { name: 'dir/hello.txt', data: 'hello' },
    { name: '中文.txt', data: 'ok' },
  ])
  const parsed = __test.parseZipDirectory(archive)
  assert.equal(parsed.total, 3)
  assert.deepEqual(Array.from(parsed.entries, entry => entry.name), ['dir/', 'dir/hello.txt', '中文.txt'])
  assert.equal(parsed.entries[0].directory, true)
  assert.equal(parsed.entries[1].size, 5)

  const zip64 = new Uint8Array(22)
  const zv = new DataView(zip64.buffer)
  zv.setUint32(0, 0x06054b50, true)
  zv.setUint16(10, 0xffff, true)
  assert.throws(() => __test.parseZipDirectory(zip64), error => error.code === 'zip64')
  assert.throws(() => __test.parseZipDirectory(new Uint8Array(22)), error => error.code === 'invalid')
})
