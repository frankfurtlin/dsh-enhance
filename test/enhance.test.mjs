import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { collectWorkspaceRoots, normalizeWorkspaceKey } from '../lib/workspace-roots.js'
import { apply as applyHost, STATUS_PATH } from '../index.js'

const PREF_KEY = 'dsh.sidebar-files.workspace-search.v1'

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

test('host apply registers only the auth-gated status route, with no index-inject hook', () => {
  const listeners = new Map()
  const routes = []
  const fake = {
    get(name) {
      if (name === 'workspaceRegistry') return { list: () => [{ path: '/root/project' }] }
      if (name === 'connection') return { requestRejection: () => undefined }
      return undefined
    },
    on(name, fn) { listeners.set(name, fn) },
    effect(fn) { return fn() },
    webServer: { register(route) { routes.push(route); return () => {} } },
  }
  applyHost(fake)
  assert.equal(listeners.size, 0)
  assert.equal(routes.length, 1)
  assert.equal(routes[0].path, STATUS_PATH)
  let statusCode
  let responseBody
  routes[0].handler({}, {
    writeHead(status) { statusCode = status },
    end(body) { responseBody = body },
  })
  assert.equal(statusCode, 200)
  const payload = JSON.parse(responseBody)
  assert.equal(payload.ok, true)
  assert.equal(payload.preferenceKey, PREF_KEY)
  assert.equal(payload.hiddenToggle.slot, 'sidebar.right.tab.files.actions')
  assert.equal(payload.hiddenToggle.defaultVisible, false)
  assert.deepEqual(payload.workspaceRoots, ['/root/project'])
})

test('client registers five preview renderers and the files-header toggle', () => {
  const mod = loadClient()
  const dictionaries = []
  const definitions = []
  const registrations = []
  const slotInjections = []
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
      inject(name, fn) { slotInjections.push(name); return fn() },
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
  assert.equal(registrations.length, 6)
  assert.equal(slotInjections.filter(name => name === 'sidebar.right.tab.document').length, 5)
  assert.equal(slotInjections.filter(name => name === 'sidebar.right.tab.files.actions').length, 1)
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
  const bodyRegistrations = registrations.filter(item => item.definition.name === 'sidebar.right.tab.document')
  assert.deepEqual(bodyRegistrations.map(item => item.definition.key).sort(), Array.from(ids).sort())
  for (const item of bodyRegistrations) {
    assert.equal(item.definition.locale, 'dshEnhance')
    assert.equal(typeof item.component, 'function')
  }
  const toggleRegistrations = registrations.filter(item => item.definition.name === 'sidebar.right.tab.files.actions')
  assert.equal(toggleRegistrations.length, 1)
  assert.equal(toggleRegistrations[0].definition.id, 'dsh-enhance.hidden-toggle')
  assert.equal(toggleRegistrations[0].definition.order, 0)
  assert.equal(toggleRegistrations[0].definition.locale, 'dshEnhance')
  assert.equal(typeof toggleRegistrations[0].component, 'function')
})

test('client hidden-toggle helpers read the files plugin preference', () => {
  const { __test } = loadClient()
  const storageWith = value => ({ getItem(key) { return key === __test.preferenceKey ? value : null } })
  assert.equal(__test.preferenceKey, PREF_KEY)
  for (const cwd of ['/root/a/', '/', 'C:\\', 'C:/', 'C:/work', '', null]) {
    assert.equal(__test.workspaceKeyOf(cwd), normalizeWorkspaceKey(cwd))
  }
  assert.equal(__test.readShowHidden(storageWith(null), '/root/a'), false)
  assert.equal(__test.readShowHidden(storageWith(JSON.stringify({ '/root/a': { showHidden: true } })), '/root/a'), true)
  assert.equal(__test.readShowHidden(storageWith(JSON.stringify({ '/root/a': { showHidden: true } })), '/root/b'), false)
  assert.equal(__test.readShowHidden(storageWith(JSON.stringify({ '/root/a': { showHidden: false } })), '/root/a'), false)
  assert.equal(__test.readShowHidden(storageWith('{broken'), '/root/a'), false)
  assert.equal(__test.readShowHidden(null, '/root/a'), false)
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
