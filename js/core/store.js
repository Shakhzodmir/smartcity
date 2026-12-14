/**
 * AION core 3/16: AION.store - the one place for app state (docs/ARCHITECTURE.md 5.3).
 *
 *   get(k), set(k, v) -> true when it changed, patch({k: v}) -> changed keys, on(k, fn(value, previous, key)) -> off, on('*', fn)
 *   snapshot(), reset([keys]), init({params, storage, persist})
 *
 * Keys and allowed values are listed in SCHEMA. An invalid value is refused (and reported), never stored.
 * Persisted keys go to localStorage as "aion.<key>" (JSON). Pure logic: no DOM access, so the unit tests load it in Node.
 */
(function (A) {
  'use strict';

  var WX = ['clear', 'snow', 'overcast', 'rain', 'storm'];

  /** key -> {def: default, ok: (v) => bool}. */
  var SCHEMA = {
    lang: { def: 'ko', ok: oneOf(['ko', 'en']) },
    tab: { def: 'transit', ok: oneOf(['transit', 'weather', 'news', 'culture']) },
    wx: { def: 'clear', ok: oneOf(WX) },
    wxSource: { def: 'auto', ok: oneOf(['auto', 'manual']) },
    daypart: { def: 'day', ok: oneOf(['day', 'night']) },
    dayMode: { def: 'auto', ok: oneOf(['auto', 'day', 'night']) },
    overlay: { def: null, ok: function (v) { return v === null || (typeof v === 'string' && v.length > 0); } },
    idle: { def: false, ok: isBool },
    reduced: { def: false, ok: isBool },
    textScale: { def: 1, ok: oneOf([1, 1.15, 1.3]) },
    fx: { def: 'high', ok: oneOf(['high', 'low', 'off']) },
    voice: { def: 'off', ok: oneOf(['off', 'listening', 'thinking', 'speaking']) },
    gesture: { def: 'off', ok: oneOf(['off', 'pointer', 'camera']) },
    qa: { def: false, ok: isBool }
  };
  var PERSISTED = ['lang', 'dayMode', 'textScale', 'reduced', 'fx'];

  function oneOf(list) { return function (v) { return list.indexOf(v) >= 0; }; }
  function isBool(v) { return v === true || v === false; }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

  var values = {};
  // null-prototype: a key such as "constructor" or "toString" is an ordinary (unknown) name, not a member of Object.prototype
  var listeners = Object.create(null);
  var storage = null;
  var persist = true;

  function defaults() {
    var d = {};
    for (var k in SCHEMA) if (has(SCHEMA, k)) d[k] = SCHEMA[k].def;
    return d;
  }
  values = defaults();

  function storageKey(k) { return 'aion.' + k; }

  function readStored(k) {
    if (!storage) return undefined;
    try {
      var raw = storage.getItem(storageKey(k));
      if (raw === null || raw === undefined) return undefined;
      return JSON.parse(raw);
    } catch (err) {
      return undefined;
    }
  }

  function writeStored(k, v) {
    if (!storage || !persist || PERSISTED.indexOf(k) < 0) return;
    try { storage.setItem(storageKey(k), JSON.stringify(v)); } catch (err) { /* private mode or quota: the state just stays in memory */ }
  }

  function notify(k, value, previous) {
    var lists = [listeners[k] || [], listeners['*'] || []];
    for (var n = 0; n < lists.length; n++) {
      var list = lists[n].slice();
      for (var i = 0; i < list.length; i++) {
        (function (fn) { A.guard('store', 'on:' + k, function () { return fn(value, previous, k); }); })(list[i]);
      }
    }
  }

  /** Validate and write one value without notifying. Returns {changed, previous} or null when refused. */
  function write(k, v) {
    if (!has(SCHEMA, k)) {
      A.report('store', k, new Error('unknown store key "' + k + '"'));
      return null;
    }
    if (!SCHEMA[k].ok(v)) {
      A.report('store', k, new Error('invalid value for "' + k + '": ' + JSON.stringify(v)));
      return null;
    }
    var previous = values[k];
    if (previous === v) return { changed: false, previous: previous };
    values[k] = v;
    writeStored(k, v);
    return { changed: true, previous: previous };
  }

  var store = {
    SCHEMA: SCHEMA,
    WX: WX,
    PERSISTED: PERSISTED,

    get: function (k) { return has(values, k) ? values[k] : undefined; },

    set: function (k, v) {
      var r = write(k, v);
      if (!r || !r.changed) return false;
      notify(k, v, r.previous);
      return true;
    },

    /** Set several keys, then notify: listeners see the complete new state. Returns the keys that changed. */
    patch: function (obj) {
      var changed = [];
      for (var k in obj) {
        if (!has(obj, k)) continue;
        var r = write(k, obj[k]);
        if (r && r.changed) changed.push({ key: k, value: obj[k], previous: r.previous });
      }
      for (var i = 0; i < changed.length; i++) notify(changed[i].key, changed[i].value, changed[i].previous);
      return changed.map(function (c) { return c.key; });
    },

    /** Subscribe to one key ('*' = every key). Returns the off function. A key that is not in the schema can never change: that is a typo, it is reported and nothing is subscribed. */
    on: function (k, fn) {
      if (typeof fn !== 'function') return function () {};
      if (k !== '*' && !has(SCHEMA, k)) {
        A.report('store', String(k), new Error('on(): unknown store key "' + k + '"'));
        return function () {};
      }
      (listeners[k] = listeners[k] || []).push(fn);
      return function off() {
        var list = listeners[k] || [];
        var at = list.indexOf(fn);
        if (at >= 0) list.splice(at, 1);
      };
    },

    /** A plain copy of all values. */
    snapshot: function () {
      var o = {};
      for (var k in values) if (has(values, k)) o[k] = values[k];
      return o;
    },

    defaults: defaults,

    /** Put keys back to their defaults (all keys when none are given); persisted ones are written too. Notifies for each change. */
    reset: function (keys) {
      var d = defaults();
      var list = keys || Object.keys(d);
      var patchObj = {};
      for (var i = 0; i < list.length; i++) if (has(d, list[i])) patchObj[list[i]] = d[list[i]];
      return store.patch(patchObj);
    },

    /**
     * Start-up: persisted values first, then the values from the URL (which win). Nothing is notified (nobody listens yet).
     * @param {{params?: object, storage?: object|null, persist?: boolean}} [o] params use store keys; storage is a localStorage-like object
     */
    init: function (o) {
      o = o || {};
      storage = o.storage === undefined ? null : o.storage;
      persist = o.persist !== false;
      values = defaults();
      if (persist) {
        for (var i = 0; i < PERSISTED.length; i++) {
          var k = PERSISTED[i];
          var stored = readStored(k);
          if (stored !== undefined && SCHEMA[k].ok(stored)) values[k] = stored;
        }
      }
      var params = o.params || {};
      for (var key in params) {
        if (!has(params, key) || !has(SCHEMA, key)) continue;
        if (SCHEMA[key].ok(params[key])) values[key] = params[key];
        else A.report('store', key, new Error('ignored invalid start value for "' + key + '": ' + JSON.stringify(params[key])));
      }
      return store.snapshot();
    }
  };

  A.store = store;
})(window.AION);
