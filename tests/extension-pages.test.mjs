import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_CONFIG, STORAGE_KEYS } from '../src/config/constants.js';
import { bootExtensionContent } from '../extension/src/content-entry.js';
import { initOptionsPage } from '../extension/src/options.js';
import { initPopup, isYouTubeTabUrl } from '../extension/src/popup.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG_VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;

function createMiniDom(ids = []) {
  const byId = new Map();
  const docListeners = new Map();
  const winListeners = new Map();

  class El {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.nodeType = 1;
      this.children = [];
      this.childNodes = this.children;
      this.style = {};
      this.attrs = {};
      this._cls = new Set();
      this._listeners = new Map();
      this.parentNode = null;
      this.parentElement = null;
      this._text = '';
      this.value = '';
      this.checked = false;
      this.hidden = false;
      this.lang = 'en';
      this.classList = {
        add: (...cs) => cs.forEach(c => this._cls.add(c)),
        remove: (...cs) => cs.forEach(c => this._cls.delete(c)),
        toggle: (c, f) => (f === undefined ? (this._cls.has(c) ? this._cls.delete(c) : this._cls.add(c)) : (f ? this._cls.add(c) : this._cls.delete(c))),
        contains: c => this._cls.has(c),
      };
    }
    get className() { return [...this._cls].join(' '); }
    set className(v) { this._cls = new Set(String(v || '').split(/\s+/).filter(Boolean)); }
    get isConnected() { return Boolean(this.parentNode); }
    get firstChild() { return this.children[0] || null; }
    get lastChild() { return this.children[this.children.length - 1] || null; }
    get textContent() { return this._text; }
    set textContent(v) { this._text = String(v ?? ''); if (v === '') this.children.length = 0; }
    appendChild(c) { c.parentNode = this; c.parentElement = this; this.children.push(c); return c; }
    append(...cs) { cs.forEach(c => this.appendChild(c)); }
    insertBefore(c, ref) { c.parentNode = this; c.parentElement = this; const i = this.children.indexOf(ref); if (i >= 0) this.children.splice(i, 0, c); else this.children.push(c); return c; }
    remove() { if (this.parentNode) { const i = this.parentNode.children.indexOf(this); if (i >= 0) this.parentNode.children.splice(i, 1); this.parentNode = null; this.parentElement = null; } }
    contains(n) { return n === this || this.children.some(c => c.contains?.(n)); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, new Set());
      this._listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) { this._listeners.get(type)?.delete(fn); }
    async dispatch(type, ev = {}) {
      for (const fn of [...(this._listeners.get(type) || [])]) await fn(ev);
    }
    focus() {}
    closest() { return null; }
    querySelector() { return null; }
    querySelectorAll(sel) {
      const cls = sel.startsWith('.') ? sel.slice(1) : null;
      const out = [];
      const walk = n => {
        for (const c of n.children) {
          if (cls && c.classList?.contains(cls)) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    }
    attachShadow() {
      const sr = new El('shadow');
      sr.activeElement = null;
      return sr;
    }
  }

  const root = new El('html');
  const head = new El('head');
  const body = new El('body');
  ids.forEach(([id, tag = 'div']) => {
    const node = new El(tag);
    node.id = id;
    byId.set(id, node);
    body.appendChild(node);
  });

  const saved = {
    document: globalThis.document,
    window: globalThis.window,
    location: globalThis.location,
    MutationObserver: globalThis.MutationObserver,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
    speechSynthesis: globalThis.speechSynthesis,
  };

  let closed = false;
  globalThis.document = {
    documentElement: root,
    head,
    body,
    fullscreenElement: null,
    readyState: 'complete',
    getElementById: id => byId.get(id) || null,
    createElement: tag => new El(tag),
    createElementNS: (_ns, tag) => new El(tag),
    createTextNode: t => { const n = new El('#text'); n.nodeType = 3; n._text = String(t); return n; },
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (t, fn) => { if (!docListeners.has(t)) docListeners.set(t, new Set()); docListeners.get(t).add(fn); },
    removeEventListener: (t, fn) => docListeners.get(t)?.delete(fn),
  };
  globalThis.window = {
    addEventListener: (t, fn) => { if (!winListeners.has(t)) winListeners.set(t, new Set()); winListeners.get(t).add(fn); },
    removeEventListener: (t, fn) => winListeners.get(t)?.delete(fn),
    getSelection: () => null,
    close: () => { closed = true; },
  };
  globalThis.location = { origin: 'https://www.youtube.com', pathname: '/watch', search: '?v=11111111111', hash: '' };
  globalThis.MutationObserver = class { observe() {} disconnect() {} };
  globalThis.requestAnimationFrame = fn => { fn(); return 1; };
  globalThis.cancelAnimationFrame = () => {};
  globalThis.speechSynthesis = { getVoices: () => [], addEventListener: () => {}, cancel: () => {}, speak: () => {} };

  return {
    root,
    body,
    byId,
    wasClosed: () => closed,
    restore: () => {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete globalThis[k];
        else globalThis[k] = v;
      }
    },
  };
}

function createExtApiMock({ initial = {}, permsGranted = true, activeTab = null, pingOk = false } = {}) {
  const storeData = { ...initial };
  const storageListeners = new Set();
  const msgListeners = new Set();
  const createdTabs = [];

  const api = {
    runtime: {
      id: 'ext-pages-test',
      getManifest: () => ({ version: PKG_VERSION }),
      getURL: p => `chrome-extension://ext-pages-test/${p}`,
      sendMessage: async () => ({ ok: true }),
      onMessage: {
        addListener: fn => msgListeners.add(fn),
        removeListener: fn => msgListeners.delete(fn),
      },
    },
    permissions: {
      contains: async () => permsGranted,
      request: async () => true,
    },
    tabs: {
      query: async () => (activeTab ? [activeTab] : []),
      sendMessage: async (_id, msg) => {
        if (msg.type === 'ywc:ping') return pingOk ? { ok: true } : null;
        return { ok: true };
      },
      create: async props => { createdTabs.push(props); return props; },
      reload: async () => {},
    },
    storage: {
      local: {
        get: async keys => {
          const out = {};
          for (const k of (Array.isArray(keys) ? keys : [keys])) {
            if (Object.hasOwn(storeData, k)) out[k] = storeData[k];
          }
          return out;
        },
        set: async items => {
          const changes = {};
          for (const [k, v] of Object.entries(items)) {
            changes[k] = { oldValue: storeData[k], newValue: v };
            storeData[k] = v;
          }
          for (const fn of [...storageListeners]) fn(changes, 'local');
        },
      },
      onChanged: {
        addListener: fn => storageListeners.add(fn),
        removeListener: fn => storageListeners.delete(fn),
      },
    },
  };

  return {
    api,
    getStoreData: () => storeData,
    createdTabs,
    emitExternalStorage: items => {
      const changes = {};
      for (const [k, v] of Object.entries(items)) {
        changes[k] = { oldValue: storeData[k], newValue: v };
        storeData[k] = v;
      }
      for (const fn of [...storageListeners]) fn(changes, 'local');
    },
    dispatchRuntimeMessage: (msg, sender = { id: 'ext-pages-test' }) => new Promise(resolve => {
      let handled = false;
      for (const fn of [...msgListeners]) {
        const res = fn(msg, sender, reply => { handled = true; resolve(reply); });
        if (res === true) return;
      }
      if (!handled) resolve(undefined);
    }),
  };
}

describe('Extension pages (popup, options, content-entry)', () => {
  it('validates YouTube tab URLs, updates root.lang, avoids rebuilding selects on word sync, and hides misleading Firefox pre-perm notice', async () => {
    assert.equal(isYouTubeTabUrl('https://www.youtube.com/watch?v=1'), true);
    assert.equal(isYouTubeTabUrl('https://youtube.com/shorts/abc'), true);
    assert.equal(isYouTubeTabUrl('http://www.youtube.com/watch?v=1'), false);
    assert.equal(isYouTubeTabUrl('https://evil.youtube.com.example/'), false);

    const dom = createMiniDom([
      ['ywc-pop-title', 'span'], ['ywc-pop-ver', 'span'],
      ['ywc-pop-perms', 'div'], ['ywc-pop-perms-text', 'p'], ['ywc-pop-perms-btn', 'button'],
      ['ywc-pop-reload', 'div'], ['ywc-pop-reload-text', 'p'], ['ywc-pop-reload-btn', 'button'],
      ['ywc-pop-enabled', 'input'], ['ywc-pop-enabled-label', 'span'],
      ['ywc-pop-study-label', 'label'], ['ywc-pop-native-label', 'label'],
      ['ywc-pop-study', 'select'], ['ywc-pop-native', 'select'],
      ['ywc-pop-vocab', 'button'], ['ywc-pop-settings', 'button'], ['ywc-pop-status', 'p'],
    ]);

    try {
      const mock = createExtApiMock({
        initial: {
          [STORAGE_KEYS.CONFIG]: { ...DEFAULT_CONFIG, uiLang: 'ru', studyLang: 'en', nativeLang: 'ru', _updatedAt: 1000 },
          [STORAGE_KEYS.WORDS]: { 'en-ru': [{ w: 'hello', tr: 'привет', read: '', ctx: '', url: '', d: '2026-12-21' }] },
          [STORAGE_KEYS.WORDS_TS]: 1000,
        },
        permsGranted: false,
        activeTab: { id: 10 }, // tab.url omitted before Firefox host_permissions are granted
      });

      const ctrl = await initPopup({ api: mock.api });
      assert.equal(dom.root.lang, 'ru');
      assert.equal(dom.byId.get('ywc-pop-ver').textContent, `v${PKG_VERSION}`);
      assert.equal(dom.byId.get('ywc-pop-perms').hidden, false);
      // Must NOT display misleading "not on YouTube" notice when permissions are not yet granted
      assert.equal(dom.byId.get('ywc-pop-status').style.display, 'none');

      // Select options are preserved (not cleared/rebuilt) when an external word update arrives
      const studySelect = dom.byId.get('ywc-pop-study');
      const firstOptionRef = studySelect.children[0];
      mock.emitExternalStorage({
        [STORAGE_KEYS.WORDS]: { 'en-ru': [{ w: 'hello', tr: 'привет' }, { w: 'world', tr: 'мир' }] },
        [STORAGE_KEYS.WORDS_TS]: 2000,
      });
      assert.equal(studySelect.children[0], firstOptionRef);
      assert.ok(dom.byId.get('ywc-pop-vocab').textContent.includes('(2)'));

      // Changing study language persists cleanly
      studySelect.value = 'de';
      await studySelect.dispatch('change');
      assert.equal(mock.getStoreData()[STORAGE_KEYS.CONFIG].studyLang, 'de');

      // Rapid concurrent studySelect + nativeSelect edits must serialize without clobbering each other
      const nativeSelect = dom.byId.get('ywc-pop-native');
      const origGet = mock.api.storage.local.get;
      mock.api.storage.local.get = async keys => {
        await new Promise(r => setTimeout(r, 5));
        return origGet(keys);
      };
      studySelect.value = 'fr';
      const p1 = studySelect.dispatch('change');
      nativeSelect.value = 'es';
      const p2 = nativeSelect.dispatch('change');
      await Promise.all([p1, p2]);
      mock.api.storage.local.get = origGet;
      assert.equal(mock.getStoreData()[STORAGE_KEYS.CONFIG].studyLang, 'fr');
      assert.equal(mock.getStoreData()[STORAGE_KEYS.CONFIG].nativeLang, 'es');

      // Storage write errors surface visibly inside popup status area
      const origSet = mock.api.storage.local.set;
      mock.api.storage.local.set = async () => { throw new Error('QuotaExceeded'); };
      studySelect.value = 'ja';
      await studySelect.dispatch('change');
      mock.api.storage.local.set = origSet;
      assert.equal(dom.byId.get('ywc-pop-status').style.display, 'block');
      assert.equal(dom.byId.get('ywc-pop-status').classList.contains('ywc-popup-status-err'), true);

      ctrl.store.destroy();
    } finally {
      dom.restore();
    }
  });

  it('protects SettingsModal theme preview in options.js and reverts preview cleanly on handoff', async () => {
    const dom = createMiniDom([
      ['ywc-opt-ver', 'span'], ['ywc-opt-desc', 'p'],
      ['ywc-opt-vocab', 'button'], ['ywc-opt-settings', 'button'],
    ]);
    try {
      const mock = createExtApiMock({
        initial: {
          [STORAGE_KEYS.CONFIG]: { ...DEFAULT_CONFIG, uiLang: 'de', theme: 'youtube', _updatedAt: 1000 },
        },
      });
      const ctrl = await initOptionsPage({ api: mock.api });
      assert.equal(dom.root.lang, 'de');
      assert.equal(dom.root.getAttribute('data-ywc-theme'), 'youtube');
      assert.ok(globalThis.document.title.includes('Einstellungen'));

      ctrl.openSettings();
      const settingsModal = ctrl.getActiveModal();
      // Preview light theme inside SettingsModal
      settingsModal.opts.onPreviewTheme('light');
      assert.equal(dom.root.getAttribute('data-ywc-theme'), 'light');

      // External config update while SettingsModal is open must NOT clobber live preview
      mock.emitExternalStorage({
        [STORAGE_KEYS.CONFIG]: { ...DEFAULT_CONFIG, uiLang: 'de', theme: 'midnight', _updatedAt: 2000 },
      });
      assert.equal(dom.root.getAttribute('data-ywc-theme'), 'light');

      // Switching to VocabularyModal reverts unsaved preview cleanly to stored theme ('midnight')
      ctrl.openVocab();
      assert.equal(dom.root.getAttribute('data-ywc-theme'), 'midnight');
      ctrl.getActiveModal()?.close({ handoff: false, resumeVideo: false });
      ctrl.store.destroy();
    } finally {
      dom.restore();
    }
  });

  it('handles content-entry runtime messages (ping, open-vocab, open-settings, toggle-enabled) and ignores foreign senders', async () => {
    const dom = createMiniDom([]);
    try {
      const mock = createExtApiMock({
        initial: {
          [STORAGE_KEYS.CONFIG]: { ...DEFAULT_CONFIG, enabled: true, _updatedAt: 1000 },
        },
      });
      const booted = await bootExtensionContent({ api: mock.api, force: true });
      assert.ok(booted && booted.app);

      // Foreign extension sender is ignored
      const foreign = await mock.dispatchRuntimeMessage({ type: 'ywc:ping' }, { id: 'evil-ext' });
      assert.equal(foreign, undefined);

      const ping = await mock.dispatchRuntimeMessage({ type: 'ywc:ping' });
      assert.deepEqual(ping, { ok: true, enabled: true });

      const vocabReply = await mock.dispatchRuntimeMessage({ type: 'ywc:open-vocab' });
      assert.deepEqual(vocabReply, { ok: true });
      assert.ok(booted.app.activeModal);

      const settingsReply = await mock.dispatchRuntimeMessage({ type: 'ywc:open-settings' });
      assert.deepEqual(settingsReply, { ok: true });
      assert.ok(booted.app.activeModal);

      // Toggling enabled from toolbar while SettingsModal is open syncs modal checkbox without clobbering preview
      booted.app.activeModal.opts.onPreviewTheme('light');
      const toggleReply = await mock.dispatchRuntimeMessage({ type: 'ywc:toggle-enabled', enabled: false });
      assert.deepEqual(toggleReply, { ok: true, enabled: false });
      assert.equal(mock.getStoreData()[STORAGE_KEYS.CONFIG].enabled, false);
      assert.equal(booted.app.activeModal.draftConfig.enabled, false);
      assert.equal(booted.app.overlay.container.getAttribute('data-ywc-theme'), 'light');

      booted.app.destroy();
      // Runtime message listener must be unregistered after destroy()
      const afterDestroy = await mock.dispatchRuntimeMessage({ type: 'ywc:ping' });
      assert.equal(afterDestroy, undefined);
    } finally {
      dom.restore();
    }
  });
});
