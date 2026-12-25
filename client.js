// dsh-enhance — browser half.
//
// Adds document-preview renderers on the official `documentPreviews` registry
// and the keyed `sidebar.right.tab.document` slot:
//   - audio  (mp3/wav/flac/ogg/oga/m4a/aac/opus/weba)
//   - video  (mp4/m4v/webm/ogv/mov)
//   - image  (avif/jfif/apng, filling the image gaps left by the builtin list)
//   - font   (ttf/otf/woff/woff2, rendered through the browser's FontFace API)
//   - zip    (zip/jar central-directory listing)
//
// The hidden-files default lives in the Host half's boot script; this bundle
// only registers previews. No DSH client packages are imported: React is the
// baseline module and all other interaction is through Cordis services.
window.__ModuleLoader__.load({
  id: 'dsh-enhance',
  factory: function (require) {
    'use strict'

    var React = require('react')
    var h = React.createElement
    var NS = 'dshEnhance'
    var STYLE_ID = 'dsh-enhance-style'
    var ZIP_PREVIEW_LIMIT = 500
    var ZIP_PARSE_LIMIT = 5000

    var ZH = {
      'title.audio': '音频',
      'title.video': '视频',
      'title.image': '图片',
      'title.font': '字体',
      'title.archive': 'ZIP 归档',
      'media.unsupported': '当前内容不是可播放的二进制文件。',
      'media.failed': '无法播放：浏览器不支持这个文件的编码，或文件已损坏。',
      'media.caption': '{name} · {size}',
      'image.alt': '图片预览：{name}',
      'image.unsupported': '当前内容不是可显示的图片。',
      'image.failed': '无法显示这张图片。',
      'image.caption': '{name} · {size}',
      'font.loading': '正在加载字体…',
      'font.failed': '浏览器无法加载这个字体文件。',
      'font.unsupported': '当前内容不是可预览的字体。',
      'font.sample': '永远相信美好的事情即将发生。The quick brown fox jumps over the lazy dog. 0123456789',
      'font.sampleLabel': '字体试打文字',
      'archive.empty': '空归档',
      'archive.failed': '无法读取这个归档文件。',
      'archive.zip64': '这是 ZIP64 归档，当前预览暂不支持。',
      'archive.unsupported': '当前内容不是可读取的归档。',
      'archive.summary': '{count} 个条目 · 解压后 {size}',
      'archive.truncated': '只显示前 {shown} 项，共 {count} 项',
    }

    var EN = {
      'title.audio': 'Audio',
      'title.video': 'Video',
      'title.image': 'Image',
      'title.font': 'Font',
      'title.archive': 'ZIP archive',
      'media.unsupported': 'This content is not a playable binary file.',
      'media.failed': 'Cannot play this file: the browser does not support its codec or the file is corrupted.',
      'media.caption': '{name} · {size}',
      'image.alt': 'Image preview: {name}',
      'image.unsupported': 'This content is not a displayable image.',
      'image.failed': 'This image could not be displayed.',
      'image.caption': '{name} · {size}',
      'font.loading': 'Loading font…',
      'font.failed': 'The browser could not load this font file.',
      'font.unsupported': 'This content is not a previewable font.',
      'font.sample': 'The quick brown fox jumps over the lazy dog. 0123456789',
      'font.sampleLabel': 'Sample text',
      'archive.empty': 'Empty archive',
      'archive.failed': 'This archive could not be read.',
      'archive.zip64': 'This is a ZIP64 archive, which this preview does not support yet.',
      'archive.unsupported': 'This content is not a readable archive.',
      'archive.summary': '{count} entries · {size} uncompressed',
      'archive.truncated': 'Showing the first {shown} of {count} entries',
    }

    var AUDIO_EXTENSIONS = ['mp3', 'wav', 'flac', 'ogg', 'oga', 'm4a', 'aac', 'opus', 'weba']
    var VIDEO_EXTENSIONS = ['mp4', 'm4v', 'webm', 'ogv', 'mov']
    var IMAGE_EXTRA_EXTENSIONS = ['avif', 'jfif', 'apng']
    var FONT_EXTENSIONS = ['ttf', 'otf', 'woff', 'woff2']
    var ARCHIVE_EXTENSIONS = ['zip', 'jar']

    var AUDIO_MIME = {
      mp3: 'audio/mpeg',
      wav: 'audio/wav',
      flac: 'audio/flac',
      ogg: 'audio/ogg',
      oga: 'audio/ogg',
      m4a: 'audio/mp4',
      aac: 'audio/aac',
      opus: 'audio/ogg',
      weba: 'audio/webm',
    }
    var VIDEO_MIME = {
      mp4: 'video/mp4',
      m4v: 'video/mp4',
      webm: 'video/webm',
      ogv: 'video/ogg',
      mov: 'video/quicktime',
    }
    var IMAGE_MIME = {
      avif: 'image/avif',
      jfif: 'image/jpeg',
      apng: 'image/apng',
    }

    function identity(key) { return key }

    function fileNameOf(address) {
      var raw = String(address || '').split('?')[0].split('#')[0]
      var segment = raw.slice(raw.lastIndexOf('/') + 1)
      try { return decodeURIComponent(segment) } catch (error) { return segment }
    }

    function extensionOf(address) {
      var name = fileNameOf(address).toLowerCase()
      var index = name.lastIndexOf('.')
      return index < 0 ? '' : name.slice(index + 1)
    }

    function formatBytes(bytes) {
      var value = Number(bytes)
      if (!Number.isFinite(value) || value < 0) return '—'
      if (value < 1024) return value + ' B'
      if (value < 1024 * 1024) return (value / 1024).toFixed(value < 10240 ? 1 : 0) + ' KB'
      if (value < 1024 * 1024 * 1024) return (value / (1024 * 1024)).toFixed(value < 10 * 1024 * 1024 ? 1 : 0) + ' MB'
      return (value / (1024 * 1024 * 1024)).toFixed(2) + ' GB'
    }

    function mediaMime(kind, extension) {
      if (kind === 'audio') return AUDIO_MIME[extension] || 'audio/mpeg'
      return VIDEO_MIME[extension] || 'video/mp4'
    }

    function imageMime(extension) {
      return IMAGE_MIME[extension] || 'application/octet-stream'
    }

    function bytesOf(props) {
      return props.content && props.content.kind === 'bytes' ? props.content.data : null
    }

    function useObjectUrl(data, mime) {
      var state = React.useState(null)
      var url = state[0]
      var setUrl = state[1]
      React.useEffect(function () {
        if (!data) {
          setUrl(null)
          return undefined
        }
        var next = null
        try {
          next = URL.createObjectURL(new Blob([data], { type: mime }))
        } catch (error) {
          setUrl(null)
          return undefined
        }
        setUrl(next)
        return function () {
          try { URL.revokeObjectURL(next) } catch (error) {}
        }
      }, [data, mime])
      return url
    }

    function createMediaBody(kind) {
      return function MediaBody(props) {
        var t = props.t || identity
        var data = bytesOf(props)
        var address = props.resourceAddress || ''
        var extension = extensionOf(address)
        var url = useObjectUrl(data, mediaMime(kind, extension))
        var failedState = React.useState(false)
        var failed = failedState[0]
        var setFailed = failedState[1]
        React.useEffect(function () { setFailed(false) }, [url])
        if (!data || !url) {
          return h('div', { className: 'dsh-enhance-panel', 'data-enhance-renderer': kind },
            h('p', { className: 'dsh-enhance-error', role: 'alert' }, t('media.unsupported')))
        }
        var name = fileNameOf(address) || extension || 'file'
        var mediaProps = {
          key: url,
          src: url,
          controls: true,
          preload: 'metadata',
          className: kind === 'audio' ? 'dsh-enhance-audio' : 'dsh-enhance-video',
          'data-enhance-media': kind,
          onError: function () { setFailed(true) },
        }
        return h('div', { className: 'dsh-enhance-panel', 'data-enhance-renderer': kind },
          h(kind, mediaProps),
          failed ? h('p', { className: 'dsh-enhance-error', role: 'alert' }, t('media.failed')) : null,
          h('div', { className: 'dsh-enhance-caption' },
            t('media.caption', { name: name, size: formatBytes(data.byteLength) })))
      }
    }

    var AudioBody = createMediaBody('audio')
    var VideoBody = createMediaBody('video')

    function ExtraImageBody(props) {
      var t = props.t || identity
      var data = bytesOf(props)
      var address = props.resourceAddress || ''
      var extension = extensionOf(address)
      var url = useObjectUrl(data, imageMime(extension))
      var failedState = React.useState(false)
      var failed = failedState[0]
      var setFailed = failedState[1]
      React.useEffect(function () { setFailed(false) }, [url])
      if (!data || !url) {
        return h('div', { className: 'dsh-enhance-panel', 'data-enhance-renderer': 'image' },
          h('p', { className: 'dsh-enhance-error', role: 'alert' }, t('image.unsupported')))
      }
      var name = fileNameOf(address) || extension || 'image'
      return h('div', { className: 'dsh-enhance-panel', 'data-enhance-renderer': 'image' },
        failed ? null : h('img', {
          key: url,
          src: url,
          className: 'dsh-enhance-image',
          alt: t('image.alt', { name: name }),
          decoding: 'async',
          onError: function () { setFailed(true) },
        }),
        failed ? h('p', { className: 'dsh-enhance-error', role: 'alert' }, t('image.failed')) : null,
        h('div', { className: 'dsh-enhance-caption' },
          t('image.caption', { name: name, size: formatBytes(data.byteLength) })))
    }

    var fontSequence = 0

    function FontBody(props) {
      var t = props.t || identity
      var data = bytesOf(props)
      var address = props.resourceAddress || ''
      var name = fileNameOf(address) || extensionOf(address) || 'font'
      var familyState = React.useState(null)
      var family = familyState[0]
      var setFamily = familyState[1]
      var failedState = React.useState(false)
      var failed = failedState[0]
      var setFailed = failedState[1]
      var sampleState = React.useState(function () { return t('font.sample') })
      var sample = sampleState[0]
      var setSample = sampleState[1]

      React.useEffect(function () {
        setFamily(null)
        setFailed(false)
        if (!data) return undefined
        var cancelled = false
        var familyName = 'dsh-enhance-font-' + (++fontSequence)
        var face = null
        try {
          if (typeof FontFace !== 'function' || typeof document === 'undefined' || !document.fonts) {
            setFailed(true)
            return undefined
          }
          var offset = data.byteOffset || 0
          var buffer = data.buffer.slice(offset, offset + data.byteLength)
          face = new FontFace(familyName, buffer)
        } catch (error) {
          setFailed(true)
          return undefined
        }
        face.load().then(function (loaded) {
          if (cancelled) return
          try { document.fonts.add(loaded) } catch (error) {}
          setFamily(familyName)
        }).catch(function () {
          if (!cancelled) setFailed(true)
        })
        return function () {
          cancelled = true
          try {
            if (face && document.fonts) document.fonts.delete(face)
          } catch (error) {}
        }
      }, [data])

      if (!data) {
        return h('div', { className: 'dsh-enhance-panel dsh-enhance-font-panel', 'data-enhance-renderer': 'font' },
          h('p', { className: 'dsh-enhance-error', role: 'alert' }, t('font.unsupported')))
      }
      var samples = [22, 32, 48].map(function (size) {
        return h('div', {
          key: size,
          className: 'dsh-enhance-font-card',
          style: {
            fontFamily: family ? '"' + family + '", sans-serif' : undefined,
            fontSize: size + 'px',
          },
        }, sample || t('font.sample'))
      })
      return h('div', { className: 'dsh-enhance-panel dsh-enhance-font-panel', 'data-enhance-renderer': 'font' },
        h('div', { className: 'dsh-enhance-caption' },
          t('media.caption', { name: name, size: formatBytes(data.byteLength) })),
        h('label', { className: 'dsh-enhance-font-label' },
          t('font.sampleLabel'),
          h('input', {
            className: 'dsh-enhance-font-input',
            type: 'text',
            value: sample,
            spellCheck: false,
            'aria-label': t('font.sampleLabel'),
            onChange: function (event) { setSample(event.target.value) },
          })),
        failed
          ? h('p', { className: 'dsh-enhance-error', role: 'alert' }, t('font.failed'))
          : (family ? samples : h('p', { className: 'dsh-enhance-caption' }, t('font.loading'))))
    }

    function zipError(code) {
      var error = new Error(code)
      error.code = code
      return error
    }

    function decodeZipName(bytes, flags) {
      try {
        return new TextDecoder('utf-8', { fatal: (flags & 0x800) !== 0 }).decode(bytes)
      } catch (error) {
        try { return new TextDecoder('gbk').decode(bytes) } catch (error2) {
          try { return new TextDecoder('latin1').decode(bytes) } catch (error3) { return '' }
        }
      }
    }

    function parseZipDirectory(input) {
      if (!input || typeof input.byteLength !== 'number' || !input.buffer || input.byteLength < 22) throw zipError('invalid')
      var view = new DataView(input.buffer, input.byteOffset, input.byteLength)
      var eocd = -1
      var min = Math.max(0, input.byteLength - 65557)
      for (var i = input.byteLength - 22; i >= min; i--) {
        if (view.getUint32(i, true) === 0x06054b50) {
          var commentLength = view.getUint16(i + 20, true)
          if (i + 22 + commentLength === input.byteLength) {
            eocd = i
            break
          }
        }
      }
      if (eocd < 0) throw zipError('invalid')
      if (view.getUint16(eocd + 4, true) !== 0 || view.getUint16(eocd + 6, true) !== 0) throw zipError('invalid')
      var total = view.getUint16(eocd + 10, true)
      var directorySize = view.getUint32(eocd + 12, true)
      var directoryOffset = view.getUint32(eocd + 16, true)
      if (total === 0xffff || directorySize === 0xffffffff || directoryOffset === 0xffffffff) throw zipError('zip64')
      if (directoryOffset + directorySize > input.byteLength) throw zipError('invalid')
      var entries = []
      var position = directoryOffset
      var end = directoryOffset + directorySize
      while (entries.length < ZIP_PARSE_LIMIT && position + 46 <= end) {
        if (view.getUint32(position, true) !== 0x02014b50) throw zipError('invalid')
        var flags = view.getUint16(position + 8, true)
        var method = view.getUint16(position + 10, true)
        var compressedSize = view.getUint32(position + 20, true)
        var size = view.getUint32(position + 24, true)
        var nameLength = view.getUint16(position + 28, true)
        var extraLength = view.getUint16(position + 30, true)
        var entryCommentLength = view.getUint16(position + 32, true)
        var nameStart = position + 46
        var next = nameStart + nameLength + extraLength + entryCommentLength
        if (next > end) throw zipError('invalid')
        if (compressedSize === 0xffffffff || size === 0xffffffff) throw zipError('zip64')
        var rawName = input.subarray(nameStart, nameStart + nameLength)
        var name = decodeZipName(rawName, flags)
        entries.push({
          name: name,
          directory: name.endsWith('/'),
          size: size,
          compressedSize: compressedSize,
          method: method,
        })
        position = next
      }
      return { entries: entries, total: total }
    }

    function ArchiveBody(props) {
      var t = props.t || identity
      var data = bytesOf(props)
      var parsed = React.useMemo(function () {
        if (!data) return { error: 'unsupported' }
        try { return { value: parseZipDirectory(data) } } catch (error) {
          return { error: error && error.code === 'zip64' ? 'zip64' : 'invalid' }
        }
      }, [data])
      var address = props.resourceAddress || ''
      var name = fileNameOf(address) || 'archive'
      if (parsed.error) {
        var message = parsed.error === 'unsupported' ? t('archive.unsupported')
          : parsed.error === 'zip64' ? t('archive.zip64') : t('archive.failed')
        return h('div', { className: 'dsh-enhance-panel dsh-enhance-archive-panel', 'data-enhance-renderer': 'archive' },
          h('p', { className: 'dsh-enhance-error', role: 'alert' }, message))
      }
      var entries = parsed.value.entries
      var total = parsed.value.total
      var shown = entries.slice(0, ZIP_PREVIEW_LIMIT)
      var totalSize = 0
      for (var i = 0; i < entries.length; i++) totalSize += entries[i].size || 0
      return h('div', { className: 'dsh-enhance-panel dsh-enhance-archive-panel', 'data-enhance-renderer': 'archive' },
        h('div', { className: 'dsh-enhance-caption' },
          t('media.caption', { name: name, size: formatBytes(data.byteLength) })),
        entries.length === 0
          ? h('p', { className: 'dsh-enhance-caption' }, t('archive.empty'))
          : h('ul', { className: 'dsh-enhance-archive-list' }, shown.map(function (entry, index) {
            return h('li', {
              key: index + ':' + entry.name,
              className: 'dsh-enhance-archive-row',
              'data-directory': entry.directory ? 'true' : undefined,
            },
            h('span', { className: 'dsh-enhance-archive-name' }, entry.name),
            h('span', { className: 'dsh-enhance-archive-size' }, entry.directory ? '—' : formatBytes(entry.size)))
          })),
        h('div', { className: 'dsh-enhance-caption' },
          t('archive.summary', { count: String(total), size: formatBytes(totalSize) })),
        entries.length > shown.length
          ? h('div', { className: 'dsh-enhance-caption' },
            t('archive.truncated', { shown: String(shown.length), count: String(Math.max(total, entries.length)) }))
          : null)
    }

    var CSS_TEXT = [
      '.dsh-enhance-panel{box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;width:100%;padding:20px;color:inherit;font:inherit}',
      '.dsh-enhance-panel *{box-sizing:border-box}',
      '.dsh-enhance-audio{width:min(100%,560px);max-width:100%}',
      '.dsh-enhance-video{display:block;max-width:100%;max-height:calc(100vh - 190px);border-radius:8px;background:#000}',
      '.dsh-enhance-caption{font-size:12px;line-height:1.45;opacity:.68;word-break:break-all;text-align:center}',
      '.dsh-enhance-error{font-size:13px;line-height:1.5;color:var(--dsw-alias-state-error-primary,#c0392b);text-align:center;margin:0}',
      '.dsh-enhance-image{display:block;max-width:100%;height:auto;border-radius:6px}',
      '.dsh-enhance-font-panel{align-items:stretch;justify-content:flex-start;max-width:820px;margin:0 auto}',
      '.dsh-enhance-font-label{display:flex;flex-direction:column;gap:6px;width:100%;font-size:12px;line-height:1.4;opacity:.85}',
      '.dsh-enhance-font-input{width:100%;padding:8px 10px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.35));border-radius:8px;background:transparent;color:inherit;font:inherit}',
      '.dsh-enhance-font-card{padding:16px;border:1px solid var(--dsw-alias-border-l3,rgba(128,128,128,.22));border-radius:10px;line-height:1.4;white-space:pre-wrap;word-break:break-word}',
      '.dsh-enhance-archive-panel{align-items:stretch;justify-content:flex-start;max-width:860px;margin:0 auto}',
      '.dsh-enhance-archive-list{list-style:none;margin:0;padding:0;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.35));border-radius:10px;max-height:54vh;overflow:auto}',
      '.dsh-enhance-archive-row{display:flex;gap:12px;justify-content:space-between;padding:6px 10px;border-bottom:1px solid var(--dsw-alias-border-l3,rgba(128,128,128,.22));font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}',
      '.dsh-enhance-archive-row:last-child{border-bottom:none}',
      '.dsh-enhance-archive-name{min-width:0;overflow-wrap:anywhere;word-break:break-all}',
      '.dsh-enhance-archive-size{flex:0 0 auto;opacity:.65;font-variant-numeric:tabular-nums}',
    ].join('\n')

    function installStyle() {
      if (typeof document === 'undefined' || !document.head) return function () {}
      var existing = document.getElementById(STYLE_ID)
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing)
      var tag = document.createElement('style')
      tag.id = STYLE_ID
      tag.setAttribute('data-dsh-enhance', 'style')
      tag.textContent = CSS_TEXT
      document.head.appendChild(tag)
      return function () {
        if (tag.parentNode) tag.parentNode.removeChild(tag)
      }
    }

    var RENDERERS = [
      {
        id: 'dsh-enhance/audio',
        titleKey: 'title.audio',
        extensions: AUDIO_EXTENSIONS,
        Component: AudioBody,
      },
      {
        id: 'dsh-enhance/video',
        titleKey: 'title.video',
        extensions: VIDEO_EXTENSIONS,
        Component: VideoBody,
      },
      {
        id: 'dsh-enhance/image',
        titleKey: 'title.image',
        extensions: IMAGE_EXTRA_EXTENSIONS,
        Component: ExtraImageBody,
      },
      {
        id: 'dsh-enhance/font',
        titleKey: 'title.font',
        extensions: FONT_EXTENSIONS,
        Component: FontBody,
      },
      {
        id: 'dsh-enhance/archive',
        titleKey: 'title.archive',
        extensions: ARCHIVE_EXTENSIONS,
        Component: ArchiveBody,
      },
    ]

    function apply(ctx) {
      var t = ctx.locale.bind(NS)
      ctx.effect(function () { return ctx.locale.register(NS, { zh: ZH, en: EN }) }, 'dsh-enhance: dictionaries')
      ctx.effect(installStyle, 'dsh-enhance: styles')
      RENDERERS.forEach(function (renderer) {
        ctx.effect(function () {
          return ctx.documentPreviews.register({
            id: renderer.id,
            extensions: renderer.extensions,
            binaryExtensions: renderer.extensions,
            priority: 'extension',
            title: function () { return t(renderer.titleKey) },
            loading: 'bytes-complete',
            wrap: false,
          })
        }, 'dsh-enhance: ' + renderer.id + ' metadata')
        ctx.effect(function () {
          return ctx.slots.inject('sidebar.right.tab.document', function () {
            return ctx.slots.register({
              name: 'sidebar.right.tab.document',
              key: renderer.id,
              locale: NS,
            }, renderer.Component)
          })
        }, 'dsh-enhance: ' + renderer.id + ' body')
      })
    }

    return {
      name: 'dsh-enhance',
      inject: ['slots', 'locale', 'documentPreviews'],
      apply: apply,
      __test: {
        fileNameOf: fileNameOf,
        extensionOf: extensionOf,
        formatBytes: formatBytes,
        mediaMime: mediaMime,
        imageMime: imageMime,
        parseZipDirectory: parseZipDirectory,
        renderers: RENDERERS.map(function (renderer) {
          return {
            id: renderer.id,
            titleKey: renderer.titleKey,
            extensions: Array.prototype.slice.call(renderer.extensions),
          }
        }),
      },
    }
  },
})
