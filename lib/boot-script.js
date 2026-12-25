/**
 * Head script injected before the DSH Web app boots.
 *
 * The right-Sidebar file tree keeps per-workspace search preferences in
 * localStorage under `dsh.sidebar-files.workspace-search.v1`; its built-in
 * default for `showHidden` is false. This script makes the default true for
 * every workspace root the Host injected, while preserving an explicit choice
 * to turn the eye off:
 *
 *  - `getItem` for the preference key returns a copy with `showHidden: true`
 *    added to every known root that has no explicit `showHidden` choice, so the
 *    files plugin reads hidden entries as shown on page load.
 *  - `setItem` watches the files plugin's writes. When a root that was shown
 *    loses `showHidden`, the reader turned the eye off; the root is recorded in
 *    an opt-out key and no longer seeded on later loads. Turning it back on
 *    clears that opt-out.
 *
 * Nothing is written at startup: if the plugin is removed before the reader
 * changes any preference, localStorage is untouched and the tree reverts to its
 * built-in defaults. The script is plain fixed text injected from the Host;
 * no reader-controlled value is embedded in it.
 */
export const BOOT_SCRIPT = String.raw`(function () {
  'use strict';
  var g = globalThis;
  var roots = g.__DSH_ENHANCE_WORKSPACE_ROOTS__;
  if (!Array.isArray(roots) || roots.length === 0) return;
  var storage;
  try { storage = g.localStorage; } catch (error) { return; }
  var StorageCtor = g.Storage;
  if (!storage || typeof StorageCtor !== 'function' || !StorageCtor.prototype) return;
  var proto = StorageCtor.prototype;
  var origGet = proto.getItem;
  var origSet = proto.setItem;
  if (typeof origGet !== 'function' || typeof origSet !== 'function') return;

  var PREF_KEY = 'dsh.sidebar-files.workspace-search.v1';
  var OPT_OUT_KEY = 'dsh.enhance.workspace-search.showHidden.optout.v1';

  function normalizeRoot(path) {
    if (typeof path !== 'string' || path === '') return '';
    var trimmed = path.replace(/[/\\]+$/, '');
    if (trimmed === '') return path.slice(0, 1);
    if (/^[A-Za-z]:$/.test(trimmed) && path.length > trimmed.length) return path.slice(0, 3);
    return trimmed;
  }

  function parseObject(raw) {
    if (raw === null || raw === undefined || raw === '') return {};
    var value = JSON.parse(raw);
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      throw new TypeError('not an object');
    }
    return value;
  }

  function readRaw(key) {
    try { return origGet.call(storage, key); } catch (error) { return null; }
  }

  function readOptOut() {
    try {
      var value = parseObject(readRaw(OPT_OUT_KEY));
      var set = Object.create(null);
      var keys = Object.keys(value);
      for (var i = 0; i < keys.length; i++) {
        if (value[keys[i]] === true) set[keys[i]] = true;
      }
      return set;
    } catch (error) {
      return Object.create(null);
    }
  }

  function writeOptOut(set) {
    try { origSet.call(storage, OPT_OUT_KEY, JSON.stringify(set)); } catch (error) {}
  }

  function seed(raw) {
    var map;
    try { map = parseObject(raw); } catch (error) { return raw; }
    var optOut = readOptOut();
    var changed = false;
    for (var i = 0; i < roots.length; i++) {
      var key = normalizeRoot(roots[i]);
      if (key === '' || optOut[key] === true) continue;
      var entry = map[key];
      if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
        map[key] = { showHidden: true };
        changed = true;
        continue;
      }
      if (entry.showHidden === false) continue;
      if (entry.showHidden !== true) {
        entry.showHidden = true;
        changed = true;
      }
    }
    if (!changed) return raw;
    try { return JSON.stringify(map); } catch (error) { return raw; }
  }

  proto.getItem = function getItem(key) {
    var value = origGet.call(this, key);
    if (this === storage && key === PREF_KEY) return seed(value);
    return value;
  };

  proto.setItem = function setItem(key, value) {
    if (this === storage && key === PREF_KEY) {
      try {
        var previous;
        try { previous = parseObject(seed(readRaw(PREF_KEY))); } catch (error) { previous = {}; }
        var next = parseObject(String(value));
        var optOut = readOptOut();
        var names = Object.keys(previous);
        var nextNames = Object.keys(next);
        for (var i = 0; i < nextNames.length; i++) {
          if (names.indexOf(nextNames[i]) === -1) names.push(nextNames[i]);
        }
        var touched = false;
        for (var j = 0; j < names.length; j++) {
          var name = names[j];
          var oldEntry = previous[name];
          var newEntry = next[name];
          var wasShown = !!(oldEntry && typeof oldEntry === 'object' && oldEntry.showHidden === true);
          var isShown = !!(newEntry && typeof newEntry === 'object' && newEntry.showHidden === true);
          if (wasShown && !isShown) {
            if (optOut[name] !== true) { optOut[name] = true; touched = true; }
          } else if (isShown && optOut[name] === true) {
            delete optOut[name];
            touched = true;
          }
        }
        if (touched) writeOptOut(optOut);
      } catch (error) {}
    }
    return origSet.call(this, key, value);
  };
})();`
