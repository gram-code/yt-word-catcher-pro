import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, DEEPL_STORED_SENTINEL } from '../src/config/constants.js';
import { YTWordCatcherApp } from '../src/app.js';
import { AppStore } from '../src/storage/app-store.js';
import { UserscriptStorageAdapter } from '../src/storage/storage-adapter.js';
import { BaseModal } from '../src/ui/base-modal.js';
import { YouTubePlayerBar } from '../src/ui/player-bar.js';
import { SettingsModal } from '../src/ui/settings-modal.js';
import { StyleInjector } from '../src/ui/styles.js';
import { SubtitleSelectionController } from '../src/ui/subtitle-selection.js';
import { dismissToast, showToast } from '../src/ui/toast.js';
import { TranslationPopup } from '../src/ui/translation-popup.js';
import { VocabularyModal } from '../src/ui/vocabulary-modal.js';

function createDomEnv() {
  const winListeners = new Map();
  const docListeners = new Map();

  function addListener(map, type, fn, opts) {
    if (!map.has(type)) map.set(type, new Set());
    const entry = { fn, once: Boolean(opts && opts.once) };
    map.get(type).add(entry);
    if (opts && opts.signal) {
      opts.signal.addEventListener('abort', () => map.get(type)?.delete(entry), { once: true });
    }
  }
  function removeListener(map, type, fn) {
    const set = map.get(type);
    if (!set) return;
    for (const entry of set) {
      if (entry.fn === fn) set.delete(entry);
    }
  }
  function dispatch(map, type, event = {}) {
    const set = map.get(type);
    if (!set) return;
    for (const entry of [...set]) {
      if (entry.once) set.delete(entry);
      entry.fn(event);
    }
  }

  class MockElement {
    constructor(tag, nodeType = 1) {
      this.tagName = tag.toUpperCase();
      this.nodeType = nodeType;
      this.children = [];
      this.childNodes = this.children;
      this.style = {};
      this.attrs = {};
      this._cls = new Set();
      this._listeners = new Map();
      this.parentNode = null;
      this.parentElement = null;
      this._text = '';
      this.data = '';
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
    get textContent() {
      if (this.nodeType === 3) return this.data;
      if (this.children.length) return this.children.map(c => c.textContent).join('');
      return this._text;
    }
    set textContent(v) {
      const s = String(v ?? '');
      this._text = s;
      this.data = s;
      this.children.length = 0;
    }
    appendChild(c) { c.parentNode = this; c.parentElement = this; this.children.push(c); return c; }
    append(...cs) { cs.forEach(c => this.appendChild(c)); }
    insertBefore(c, ref) {
      c.parentNode = this;
      c.parentElement = this;
      const i = this.children.indexOf(ref);
      if (i >= 0) this.children.splice(i, 0, c);
      else this.children.push(c);
      return c;
    }
    remove() {
      if (this.parentNode) {
        const i = this.parentNode.children.indexOf(this);
        if (i >= 0) this.parentNode.children.splice(i, 1);
        this.parentNode = null;
        this.parentElement = null;
      }
    }
    contains(n) { return n === this || this.children.some(c => c.contains(n)); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    addEventListener(type, fn, opts) { addListener(this._listeners, type, fn, opts); }
    removeEventListener(type, fn) { removeListener(this._listeners, type, fn); }
    dispatchEvent(type, ev = {}) { dispatch(this._listeners, type, ev); }
    focus() {}
    closest(sel) {
      const cls = sel.startsWith('.') ? sel.slice(1) : null;
      let cur = this;
      while (cur) {
        if (cls && cur.classList?.contains(cls)) return cur;
        cur = cur.parentNode;
      }
      return null;
    }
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
      const sr = new MockElement('shadow');
      sr.activeElement = null;
      return sr;
    }
  }

  const body = new MockElement('body');
  let activeSelection = null;
  let rafId = 1;
  const pendingRafs = new Map();

  const saved = {
    document: globalThis.document,
    window: globalThis.window,
    MutationObserver: globalThis.MutationObserver,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
  };

  globalThis.document = {
    body,
    fullscreenElement: null,
    createElement: t => new MockElement(t, 1),
    createElementNS: (_ns, t) => new MockElement(t, 1),
    createTextNode: t => {
      const n = new MockElement('#text', 3);
      n.data = String(t);
      n._text = String(t);
      return n;
    },
    getElementById: () => null,
    querySelector: () => null,
    createRange: () => ({
      node: null,
      selectNode(n) { this.node = n; },
    }),
    addEventListener: (t, fn, opts) => addListener(docListeners, t, fn, opts),
    removeEventListener: (t, fn) => removeListener(docListeners, t, fn),
  };

  globalThis.window = {
    addEventListener: (t, fn, opts) => addListener(winListeners, t, fn, opts),
    removeEventListener: (t, fn) => removeListener(winListeners, t, fn),
    getSelection: () => activeSelection,
  };

  globalThis.MutationObserver = class { observe() {} disconnect() {} };
  globalThis.requestAnimationFrame = fn => {
    const id = rafId++;
    pendingRafs.set(id, fn);
    return id;
  };
  globalThis.cancelAnimationFrame = id => {
    pendingRafs.delete(id);
  };

  return {
    MockElement,
    body,
    setSelection: s => { activeSelection = s; },
    dispatchWindow: (t, ev) => dispatch(winListeners, t, ev),
    dispatchDocument: (t, ev) => dispatch(docListeners, t, ev),
    pendingRafCount: () => pendingRafs.size,
    flushRafs: () => {
      for (const [id, fn] of [...pendingRafs.entries()]) {
        pendingRafs.delete(id);
        fn();
      }
    },
    restore: () => {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete globalThis[k];
        else globalThis[k] = v;
      }
    },
  };
}

describe('UI modals & SubtitleSelectionController', () => {
  it('closes BaseModal on yt-navigate-finish with resumeVideo: false and supports boolean backwards compatibility', () => {
    const dom = createDomEnv();
    try {
      let closePayload = null;
      const m1 = new BaseModal('Nav Test', {
        onClose: (_modal, info) => { closePayload = info; },
      });
      dom.dispatchWindow('yt-navigate-finish');
      assert.equal(m1.isClosed, true);
      assert.deepEqual(closePayload, { handoff: false, resumeVideo: false });

      let closePayload2 = null;
      const m2 = new BaseModal('Normal Close', {
        onClose: (_modal, info) => { closePayload2 = info; },
      });
      m2.close();
      assert.deepEqual(closePayload2, { handoff: false, resumeVideo: true });

      let closePayload3 = null;
      const m3 = new BaseModal('Boolean Handoff', {
        onClose: (_modal, info) => { closePayload3 = info; },
      });
      m3.close(true);
      assert.deepEqual(closePayload3, { handoff: true, resumeVideo: false });
    } finally {
      dom.restore();
    }
  });

  it('adds pills for newly discovered language pairs in VocabularyModal.syncExternalWords', () => {
    const dom = createDomEnv();
    try {
      let wordsMap = {
        'en-ru': [{ w: 'is', tr: 'является', read: '', ctx: 'This is an island', url: '' }],
      };
      const modal = new VocabularyModal({
        theme: 'youtube',
        initialPair: 'en-ru',
        getWordsMap: () => wordsMap,
        onOpen: () => {},
        onClose: () => {},
        onOpenSettings: () => {},
        onDeleteWord: () => [],
        onClearPair: () => {},
      });

      assert.equal(modal.pairPills.has('en-ru'), true);
      assert.equal(modal.pairPills.has('ja-ru'), false);
      assert.equal(modal.pairPills.get('en-ru').getAttribute('aria-pressed'), 'true');
      // Export tab textarea is built lazily on first tab visit
      assert.equal(modal.exportTa.value, undefined);
      const exportTabBtn = modal.modal.querySelectorAll('.ywc-tab')[2];
      exportTabBtn.onclick();
      assert.ok(modal.exportTa.value.includes('This <b>is</b> an island'));

      wordsMap = {
        'en-ru': [
          { w: 'is', tr: 'является', read: '', ctx: 'This is an island', url: '' },
          { w: 'cat', tr: 'кот', read: '', ctx: '', url: '' },
        ],
        'ja-ru': [
          { w: '猫', tr: 'кошка', read: 'neko', ctx: '猫が好き', url: '' },
        ],
      };
      modal.syncExternalWords(wordsMap);

      assert.equal(modal.pairPills.has('ja-ru'), true);
      assert.equal(modal.pairPills.get('ja-ru').textContent, 'JA → RU (1)');
      assert.equal(modal.pairPills.get('en-ru').textContent, 'EN → RU (2)');
      assert.equal(modal.pairBar.children.includes(modal.pairPills.get('ja-ru')), true);
      modal.close({ handoff: false, resumeVideo: false });
    } finally {
      dom.restore();
    }
  });

  it('ignores punctuation-only drag selections, looks up snapped words, and cleans up rAF on destroy', () => {
    const dom = createDomEnv();
    try {
      const container = document.createElement('div');
      const box = document.createElement('div');
      const hlLayer = document.createElement('div');
      hlLayer.className = 'ywc-hl-layer';
      const lead = document.createTextNode('>> ');
      const w1 = document.createElement('span');
      w1.className = 'ywc-w';
      w1.appendChild(document.createTextNode('Hello'));
      const trail = document.createTextNode('.');
      box.append(hlLayer, lead, w1, trail);
      container.appendChild(box);

      let frozen = false;
      let clearCalls = 0;
      const lookups = [];
      const overlay = {
        container,
        box,
        clearHighlight: () => { clearCalls++; },
        highlightSelection: () => {},
      };

      const ctrl = new SubtitleSelectionController({
        overlay,
        isFrozen: () => frozen,
        isModalOpen: () => false,
        onFreeze: () => { frozen = true; },
        onUnfreeze: () => { frozen = false; },
        onLookup: t => lookups.push(t),
      });
      ctrl.start();

      // 1) Dragging across ONLY ">> " must clear stale selection, not call onLookup, and allow click to unfreeze
      let clearedRanges = 0;
      const punctSel = {
        rangeCount: 1,
        isCollapsed: false,
        anchorNode: lead,
        focusNode: lead,
        getRangeAt: () => ({ collapsed: false, startContainer: lead, startOffset: 0, endContainer: lead, endOffset: 3 }),
        setBaseAndExtent: () => {},
        removeAllRanges: () => { clearedRanges++; punctSel.isCollapsed = true; punctSel.rangeCount = 0; },
        toString: () => (punctSel.isCollapsed ? '' : '>> '),
      };
      dom.setSelection(punctSel);
      container.dispatchEvent('mousedown', { clientX: 0, clientY: 0 });
      dom.dispatchWindow('mouseup', { clientX: 25, clientY: 0, detail: 1 });
      assert.equal(lookups.length, 0);
      assert.equal(clearedRanges, 1);
      assert.ok(clearCalls >= 2);
      box.dispatchEvent('click', { target: lead });
      assert.equal(frozen, false);

      // 2) Dragging across ">> Hello." snaps to "Hello" and calls onLookup("Hello")
      let snappedText = '>> Hello.';
      dom.setSelection({
        rangeCount: 1,
        isCollapsed: false,
        anchorNode: lead,
        focusNode: trail,
        getRangeAt: () => ({ collapsed: false, startContainer: lead, startOffset: 0, endContainer: trail, endOffset: 1 }),
        setBaseAndExtent: (b, s, _b2, e) => {
          snappedText = b.childNodes.slice(s, e).map(n => n.textContent).join('');
        },
        toString: () => snappedText,
      });
      container.dispatchEvent('mousedown', { clientX: 0, clientY: 0 });
      dom.dispatchWindow('mouseup', { clientX: 40, clientY: 0, detail: 1 });
      assert.deepEqual(lookups, ['Hello']);

      // 3) Pending selectionchange rAF is cancelled on destroy()
      dom.dispatchDocument('selectionchange');
      assert.equal(dom.pendingRafCount(), 1);
      ctrl.destroy();
      assert.equal(dom.pendingRafCount(), 0);
    } finally {
      dom.restore();
    }
  });

  it('reverts SettingsModal preview on navigate close without resuming video, and skips punctuation-only lookup in app', async () => {
    const dom = createDomEnv();
    const savedLoc = globalThis.location;
    try {
      globalThis.location = { pathname: '/', search: '', origin: 'https://www.youtube.com' };

      let reverted = 0;
      let closeInfo = null;
      const modal = new SettingsModal({
        config: { ...DEFAULT_CONFIG },
        resolveProviderOrder: cfg => cfg.providerOrder,
        getProvider: id => ({ id, name: id, badgeKey: 'prov_google_badge', hintKey: 'prov_google_hint' }),
        onOpen: () => {},
        onClose: (_m, info) => { closeInfo = info; },
        onRevertPreview: () => { reverted++; },
        onSave: () => {},
      });
      dom.dispatchWindow('yt-navigate-finish');
      assert.equal(reverted, 1);
      assert.deepEqual(closeInfo, { handoff: false, resumeVideo: false });

      let translateCalls = 0;
      let resumeCalls = 0;
      const store = new AppStore(new UserscriptStorageAdapter({ localStorage: null, windowObj: null }), { browserLang: 'en-US' });
      const app = new YTWordCatcherApp(null, {
        store,
        httpClient: { request: () => Promise.reject(new Error('unexpected')) },
        transManager: {
          resolveOrder: cfg => cfg.providerOrder,
          getProvider: id => ({ id, name: id, badgeKey: 'prov_google_badge', hintKey: 'prov_google_hint' }),
          translate: async () => { translateCalls++; return { main: 'x', dict: [], translitSrc: '', alts: [], providerName: 'Test' }; },
        },
        ttsService: { stop() {}, clearCache() {}, speak() {} },
      });
      app.youtube.resumeVideo = () => { resumeCalls++; };

      await app.lookup('>>');
      await app.lookup('... — ?!');
      await app.lookup('>>>   ');
      assert.equal(translateCalls, 0);
      assert.equal(app.isFrozen, false);

      // Opening a modal and calling app.destroy() must NOT resume video
      app.isPausedByScript = true;
      app.openSettingsModal();
      assert.ok(app.activeModal);
      app.destroy();
      assert.equal(app.activeModal, null);
      assert.equal(resumeCalls, 0);
    } finally {
      if (savedLoc === undefined) delete globalThis.location;
      else globalThis.location = savedLoc;
      dom.restore();
    }
  });

  it('clears stale subtitle overlay on SPA navigation when next video has no captions and moves UI across players', () => {
    const dom = createDomEnv();
    const savedLoc = globalThis.location;
    try {
      const watchPlayer = document.createElement('div');
      watchPlayer.id = 'movie_player';
      const watchCapBox = document.createElement('div');
      let captionLines = [{ textContent: 'Old video subtitle' }];
      watchCapBox.querySelectorAll = sel => (sel === '.caption-visual-line' ? captionLines : []);
      watchPlayer.querySelector = sel => (sel === '.ytp-caption-window-container' ? watchCapBox : null);
      watchPlayer.getBoundingClientRect = () => ({ width: 800, height: 450 });

      const shortsPlayer = document.createElement('div');
      shortsPlayer.id = 'shorts-player';
      shortsPlayer.querySelector = () => null;
      shortsPlayer.getBoundingClientRect = () => ({ width: 0, height: 0 });

      globalThis.document.getElementById = id => {
        if (id === 'movie_player') return watchPlayer;
        if (id === 'shorts-player') return shortsPlayer;
        return null;
      };
      globalThis.document.querySelectorAll = () => [watchPlayer, shortsPlayer];
      globalThis.location = { pathname: '/watch', search: '?v=11111111111', origin: 'https://www.youtube.com' };

      const store = new AppStore(new UserscriptStorageAdapter({ localStorage: null, windowObj: null }), { browserLang: 'en-US' });
      const app = new YTWordCatcherApp(null, {
        store,
        httpClient: { request: () => Promise.reject(new Error('unexpected')) },
        transManager: {
          resolveOrder: cfg => cfg.providerOrder,
          getProvider: id => ({ id, name: id, badgeKey: 'prov_google_badge', hintKey: 'prov_google_hint' }),
          translate: async () => ({ main: 'x', dict: [], translitSrc: '', alts: [], providerName: 'Test' }),
        },
        ttsService: { stop() {}, clearCache() {}, speak() {} },
      });

      assert.equal(app.overlay.currentText, 'Old video subtitle');
      assert.equal(app.overlay.container.style.display, 'block');
      assert.equal(app.overlay.container.parentNode, watchPlayer);

      // Navigate to a new /watch video whose caption box is empty -> stale subtitle must disappear
      captionLines = [];
      globalThis.location = { pathname: '/watch', search: '?v=22222222222', origin: 'https://www.youtube.com' };
      dom.dispatchWindow('yt-navigate-finish');
      assert.equal(app.overlay.currentText, '');
      assert.equal(app.overlay.container.style.display, 'none');
      assert.equal(app.overlay.box.children.length, 1); // only hlLayer

      // Navigate to /shorts/ where watchPlayer hides and shortsPlayer activates -> overlay & popup move to shortsPlayer
      watchPlayer.getBoundingClientRect = () => ({ width: 0, height: 0 });
      shortsPlayer.getBoundingClientRect = () => ({ width: 400, height: 700 });
      globalThis.location = { pathname: '/shorts/AbCdEf12345', search: '', origin: 'https://www.youtube.com' };
      dom.dispatchWindow('yt-navigate-finish');
      assert.equal(app.overlay.container.parentNode, shortsPlayer);
      assert.equal(app.popup.node.parentNode, shortsPlayer);

      app.destroy();
    } finally {
      if (savedLoc === undefined) delete globalThis.location;
      else globalThis.location = savedLoc;
      dom.restore();
    }
  });

  it('supports flashcard TTS speak (button & S key), Word List search tab, ARIA modal attrs, and Alt+Shift+Y hotkey', () => {
    const dom = createDomEnv();
    const savedLoc = globalThis.location;
    try {
      globalThis.location = { pathname: '/watch', search: '?v=11111111111', origin: 'https://www.youtube.com' };
      const spoken = [];
      let wordsMap = {
        'en-ru': [
          { w: 'apple', tr: 'яблоко', read: '', ctx: 'red apple', url: '' },
          { w: 'banana', tr: 'банан', read: '', ctx: 'yellow banana', url: '' },
        ],
      };

      const modal = new VocabularyModal({
        theme: 'youtube',
        initialPair: 'en-ru',
        getWordsMap: () => wordsMap,
        onOpen: () => {},
        onClose: () => {},
        onOpenSettings: () => {},
        onSpeak: (w, lang) => spoken.push({ w, lang }),
        onImportBackup: () => ({ added: 0, skipped: 0, pairs: 0, valid: true }),
        onDeleteWord: w => {
          wordsMap['en-ru'] = wordsMap['en-ru'].filter(x => x.w !== w);
          return wordsMap['en-ru'];
        },
        onClearPair: () => {},
      });

      assert.equal(modal.modal.getAttribute('role'), 'dialog');
      assert.equal(modal.modal.getAttribute('aria-modal'), 'true');

      // Pressing S on flashcards triggers TTS for the active card
      dom.dispatchWindow('keydown', {
        code: 'KeyS',
        target: modal.modal,
        composedPath: () => [modal.modal],
        preventDefault() {},
        stopPropagation() {},
      });
      assert.equal(spoken.length, 1);
      assert.equal(spoken[0].lang, 'en');

      // Switch to Word List tab, filter, delete one word, then switch back to Flashcards -> deck must refresh!
      const tabs = modal.modal.querySelectorAll('.ywc-tab');
      assert.equal(tabs.length, 3);
      tabs[1].onclick();
      const searchInp = modal.modal.querySelectorAll('.ywc-search-input')[0];
      assert.ok(searchInp);
      assert.equal(modal.modal.querySelectorAll('.ywc-word-row').length, 2);
      searchInp.value = 'банан';
      searchInp.oninput();
      assert.equal(modal.modal.querySelectorAll('.ywc-word-row').length, 1);

      const delBtn = modal.modal.querySelectorAll('.ywc-btn-danger-ghost').find(b => b.classList.contains('ywc-mini'));
      assert.ok(delBtn);
      delBtn.onclick();
      assert.equal(wordsMap['en-ru'].length, 1);

      tabs[0].onclick();
      const cardWordEl = modal.modal.querySelectorAll('.ywc-card-word')[0];
      assert.equal(cardWordEl.textContent, 'apple');

      modal.close({ handoff: false, resumeVideo: false });

      // Initially empty modal receiving external words via syncExternalWords immediately populates Flashcards
      let emptyMap = { 'en-ru': [] };
      const emptyModal = new VocabularyModal({
        theme: 'youtube',
        initialPair: 'en-ru',
        getWordsMap: () => emptyMap,
        onOpen: () => {},
        onClose: () => {},
        onDeleteWord: () => [],
        onClearPair: () => {},
      });
      assert.equal(emptyModal.modal.querySelectorAll('.ywc-card-word').length, 0);
      emptyMap = { 'en-ru': [{ w: 'imported', tr: 'импортировано', read: '', ctx: '', url: '' }] };
      emptyModal.syncExternalWords(emptyMap);
      assert.equal(emptyModal.modal.querySelectorAll('.ywc-card-word').length, 1);
      assert.equal(emptyModal.modal.querySelectorAll('.ywc-card-word')[0].textContent, 'imported');

      // Clearing all words externally while on Flashcards must also clear the card view immediately
      emptyMap = { 'en-ru': [] };
      emptyModal.syncExternalWords(emptyMap);
      assert.equal(emptyModal.modal.querySelectorAll('.ywc-card-word').length, 0);
      emptyModal.close({ handoff: false, resumeVideo: false });

      // Word List search handles Turkish İ/I and Unicode NFD/NFC cleanly
      const trMap = {
        'tr-en': [
          { w: 'İstanbul', tr: 'Istanbul', read: '', ctx: 'İstanbul güzel', url: '' },
          { w: 'IŞIK', tr: 'light', read: '', ctx: '', url: '' },
        ],
      };
      const trModal = new VocabularyModal({
        theme: 'youtube',
        initialPair: 'tr-en',
        getWordsMap: () => trMap,
        onOpen: () => {},
        onClose: () => {},
        onDeleteWord: () => [],
        onClearPair: () => {},
      });
      const trTabs = trModal.modal.querySelectorAll('.ywc-tab');
      trTabs[1].onclick();
      const trSearch = trModal.modal.querySelectorAll('.ywc-search-input')[0];
      trSearch.value = 'istanbul';
      trSearch.oninput();
      assert.equal(trModal.modal.querySelectorAll('.ywc-word-row').length, 1);
      trSearch.value = 'ışık';
      trSearch.oninput();
      assert.equal(trModal.modal.querySelectorAll('.ywc-word-row').length, 1);
      trModal.close({ handoff: false, resumeVideo: false });

      // BaseModal Tab focus-trap skips display:none elements
      const focusModal = new BaseModal('Focus Trap');
      const hiddenBtn = document.createElement('button');
      hiddenBtn.style.display = 'none';
      const visibleBtn = document.createElement('button');
      let focused = null;
      focusModal.btnX.focus = () => { focused = 'btnX'; };
      visibleBtn.focus = () => { focused = 'visible'; };
      hiddenBtn.focus = () => { focused = 'hidden'; };
      focusModal.modal.append(visibleBtn, hiddenBtn);
      focusModal.modal.querySelectorAll = () => [focusModal.btnX, visibleBtn, hiddenBtn];
      focusModal.shadow.activeElement = focusModal.btnX;
      dom.dispatchWindow('keydown', { key: 'Tab', shiftKey: true, preventDefault() {}, stopPropagation() {} });
      assert.equal(focused, 'visible');
      focusModal.close({ handoff: false, resumeVideo: false });

      // Alt+Shift+Y toggles custom subtitles enabled state, and switchFromActive swaps modals cleanly
      const store = new AppStore(new UserscriptStorageAdapter({ localStorage: null, windowObj: null }), { browserLang: 'en-US' });
      const app = new YTWordCatcherApp(null, {
        store,
        httpClient: { request: () => Promise.reject(new Error('unexpected')) },
        transManager: {
          resolveOrder: cfg => cfg.providerOrder,
          getProvider: id => ({ id, name: id, badgeKey: 'prov_google_badge', hintKey: 'prov_google_hint' }),
          translate: async () => ({ main: 'x', dict: [], translitSrc: '', alts: [], providerName: 'Test' }),
        },
        ttsService: { stop() {}, clearCache() {}, speak() {} },
      });
      assert.equal(app.store.getConfig().enabled, true);
      dom.dispatchDocument('keydown', {
        altKey: true,
        shiftKey: true,
        ctrlKey: false,
        metaKey: false,
        code: 'KeyY',
        target: document.body,
        preventDefault() {},
        stopPropagation() {},
      });
      assert.equal(app.store.getConfig().enabled, false);

      app.openSettingsModal();
      assert.ok(app.activeModal instanceof SettingsModal);
      app.openVocabularyModal({ switchFromActive: true });
      assert.ok(app.activeModal instanceof VocabularyModal);
      app.openSettingsModal({ switchFromActive: true });
      assert.ok(app.activeModal instanceof SettingsModal);
      app.destroy();
    } finally {
      if (savedLoc === undefined) delete globalThis.location;
      else globalThis.location = savedLoc;
      dom.restore();
    }
  });

  it('handles jittery clicks, right-click ignore, drag-off unfreeze, modifier/link flashcard shortcuts, live deck sync, and popup safety', async () => {
    const dom = createDomEnv();
    const savedLoc = globalThis.location;
    try {
      globalThis.location = { pathname: '/watch', search: '?v=11111111111', origin: 'https://www.youtube.com' };

      // 1) SubtitleSelectionController: right-click ignored, 3px jittery click looks up snapped word, drag-off unfreezes
      const container = document.createElement('div');
      const box = document.createElement('div');
      const hlLayer = document.createElement('div');
      hlLayer.className = 'ywc-hl-layer';
      const w1 = document.createElement('span');
      w1.className = 'ywc-w';
      const w1Txt = document.createTextNode('Hello');
      w1.appendChild(w1Txt);
      const outside = document.createElement('div');
      box.append(hlLayer, w1);
      container.appendChild(box);

      let frozen = false;
      const lookups = [];
      const ctrl = new SubtitleSelectionController({
        overlay: { container, box, clearHighlight() {}, highlightSelection() {} },
        isFrozen: () => frozen,
        isModalOpen: () => false,
        onFreeze: () => { frozen = true; },
        onUnfreeze: () => { frozen = false; },
        onLookup: t => lookups.push(t),
      });
      ctrl.start();

      // Right-click (button=2) must NOT freeze
      container.dispatchEvent('mousedown', { button: 2, clientX: 10, clientY: 10 });
      assert.equal(frozen, false);

      // Jittery 3px click creating tiny non-collapsed selection inside word -> must still call onLookup('Hello')
      let snappedStr = 'el';
      dom.setSelection({
        rangeCount: 1,
        isCollapsed: false,
        anchorNode: w1Txt,
        focusNode: w1Txt,
        getRangeAt: () => ({ collapsed: false, startContainer: w1Txt, startOffset: 1, endContainer: w1Txt, endOffset: 3 }),
        setBaseAndExtent: (b, s, _b2, e) => { snappedStr = b.childNodes.slice(s, e).map(n => n.textContent).join(''); },
        toString: () => snappedStr,
      });
      container.dispatchEvent('mousedown', { button: 0, clientX: 10, clientY: 10 });
      assert.equal(frozen, true);
      dom.dispatchWindow('mouseup', { button: 0, clientX: 13, clientY: 10, detail: 1, target: w1 });
      assert.deepEqual(lookups, ['Hello']);

      // Drag off box onto outside element with collapsed selection -> must unfreeze
      dom.setSelection({
        rangeCount: 1,
        isCollapsed: true,
        anchorNode: outside,
        focusNode: outside,
        getRangeAt: () => ({ collapsed: true, startContainer: outside, startOffset: 0, endContainer: outside, endOffset: 0 }),
        setBaseAndExtent: () => {},
        toString: () => '',
      });
      container.dispatchEvent('mousedown', { button: 0, clientX: 10, clientY: 10 });
      assert.equal(frozen, true);
      dom.dispatchWindow('mouseup', { button: 0, clientX: 200, clientY: 200, detail: 1, target: outside });
      assert.equal(frozen, false);

      // Touch start freezes immediately; touchcancel & touchend outside box unfreeze cleanly
      container.dispatchEvent('touchstart', {});
      assert.equal(frozen, true);
      container.dispatchEvent('touchcancel', {});
      assert.equal(frozen, false);

      globalThis.document.elementFromPoint = () => outside;
      container.dispatchEvent('touchstart', {});
      assert.equal(frozen, true);
      container.dispatchEvent('touchend', { changedTouches: [{ clientX: 500, clientY: 500 }] });
      assert.equal(frozen, false);

      // dragstart prevents native drag-and-drop and clears _downCoords so later mouseup outside does not unfreeze
      let dragPrevented = false;
      container.dispatchEvent('mousedown', { button: 0, clientX: 10, clientY: 10 });
      assert.equal(frozen, true);
      container.dispatchEvent('dragstart', { preventDefault() { dragPrevented = true; } });
      assert.equal(dragPrevented, true);
      dom.dispatchWindow('mouseup', { button: 0, clientX: 200, clientY: 200, detail: 1, target: outside });
      assert.equal(frozen, true); // ignored because _downCoords was cleared on dragstart!
      ctrl.destroy();

      // 2) SettingsModal: DeepL sentinel preserved across reorder + invalid key blocks save without wiping + handoff reverts preview
      let savedCfg = null;
      let reverted = 0;
      const sm = new SettingsModal({
        config: { ...DEFAULT_CONFIG, deeplKey: DEEPL_STORED_SENTINEL },
        resolveProviderOrder: cfg => cfg.providerOrder,
        getProvider: id => ({ id, name: id, badgeKey: 'prov_google_badge', hintKey: 'prov_google_hint' }),
        onOpen: () => {},
        onClose: () => {},
        onRevertPreview: () => { reverted++; },
        onSave: c => { savedCfg = c; },
      });
      const keyInput = sm.modal.querySelectorAll('.ywc-input')[0];
      keyInput.value = 'invalid key with spaces';
      keyInput.oninput();
      const saveBtn = sm.modal.querySelectorAll('.ywc-act')[0];
      saveBtn.onclick();
      assert.equal(savedCfg, null); // Blocked invalid key!
      assert.equal(sm.isClosed, false);
      // Clearing input reverts to stored sentinel rather than wiping
      keyInput.value = '';
      keyInput.oninput();
      assert.equal(sm.draftConfig.deeplKey, DEEPL_STORED_SENTINEL);
      // Handoff close without saving must still revert preview
      sm.close({ handoff: true, resumeVideo: false });
      assert.equal(reverted, 1);

      // 3) VocabularyModal: live syncExternalWords updates visible non-empty flashcards, modifiers ignored, Enter on <a> allowed
      let spoken = 0;
      let wordsMap = {
        'en-ru': [
          { w: 'alpha', tr: 'альфа', read: '', ctx: '', url: 'https://youtu.be/11111111111?t=1' },
          { w: 'beta', tr: 'бета', read: '', ctx: '', url: '' },
        ],
      };
      const vm = new VocabularyModal({
        theme: 'youtube',
        initialPair: 'en-ru',
        getWordsMap: () => wordsMap,
        onOpen: () => {},
        onClose: () => {},
        onSpeak: () => { spoken++; },
        onDeleteWord: () => [],
        onClearPair: () => {},
      });
      // Ctrl+S must NOT trigger TTS
      dom.dispatchWindow('keydown', { code: 'KeyS', ctrlKey: true, target: vm.modal, composedPath: () => [vm.modal], preventDefault() {}, stopPropagation() {} });
      assert.equal(spoken, 0);
      // Enter on <a> must NOT be prevented
      const anchor = document.createElement('a');
      let enterPrevented = false;
      vm.shadow.activeElement = anchor;
      dom.dispatchWindow('keydown', { code: 'Enter', target: anchor, composedPath: () => [anchor, vm.host], preventDefault() { enterPrevented = true; }, stopPropagation() {} });
      assert.equal(enterPrevented, false);

      // External update adding 'gamma' while studying active card must preserve active card word and flip state
      const activeBefore = vm.modal.querySelectorAll('.ywc-card-word')[0].textContent;
      vm.modal.querySelectorAll('.ywc-card-box')[0].onclick(); // flip active card
      wordsMap = {
        'en-ru': [
          { w: 'alpha', tr: 'альфа', read: '', ctx: '', url: '' },
          { w: 'beta', tr: 'бета', read: '', ctx: '', url: '' },
          { w: 'gamma', tr: 'гамма', read: '', ctx: '', url: '' },
        ],
      };
      vm.syncExternalWords(wordsMap);
      assert.equal(vm.modal.querySelectorAll('.ywc-card-word')[0].textContent, activeBefore);
      assert.equal(vm.modal.querySelectorAll('.ywc-card-tr')[0].style.display, 'block');
      assert.ok(vm.modal.querySelectorAll('.ywc-card-hint')[0].textContent.startsWith('1 / 3'));

      // External update removing 'beta' & 'gamma' while still on Flashcards tab must refresh visible deck immediately
      wordsMap = { 'en-ru': [{ w: 'alpha', tr: 'альфа', read: '', ctx: '', url: '' }] };
      vm.syncExternalWords(wordsMap);
      assert.equal(vm.modal.querySelectorAll('.ywc-card-word')[0].textContent, 'alpha');
      assert.ok(vm.modal.querySelectorAll('.ywc-card-hint')[0].textContent.startsWith('1 / 1'));

      // Deleting the last flipped card must reset _currentCardFlipped so re-adding the same word starts unflipped
      if (vm.modal.querySelectorAll('.ywc-card-tr')[0].style.display !== 'block') {
        vm.modal.querySelectorAll('.ywc-card-box')[0].onclick();
      }
      assert.equal(vm.modal.querySelectorAll('.ywc-card-tr')[0].style.display, 'block');
      const cardDelBtn = vm.modal.querySelectorAll('.ywc-btn-danger-ghost')[0];
      wordsMap = { 'en-ru': [] };
      cardDelBtn.onclick();
      assert.equal(vm.modal.querySelectorAll('.ywc-card-word').length, 0);
      wordsMap = { 'en-ru': [{ w: 'alpha', tr: 'альфа', read: '', ctx: '', url: '' }] };
      vm.syncExternalWords(wordsMap);
      assert.equal(vm.modal.querySelectorAll('.ywc-card-tr')[0].style.display, 'none');
      vm.close({ handoff: false, resumeVideo: false });

      // Large Word List pagination: 125 words initially renders 100 rows + "Show more (+25)" button
      const bigWords = Array.from({ length: 125 }, (_, i) => ({
        w: `word${i}`, tr: `перевод${i}`, read: '', ctx: '', url: '',
      }));
      const bigVm = new VocabularyModal({
        theme: 'youtube',
        initialPair: 'en-ru',
        getWordsMap: () => ({ 'en-ru': bigWords }),
        onOpen: () => {},
        onClose: () => {},
        onDeleteWord: () => [],
        onClearPair: () => {},
      });
      const bigTabs = bigVm.modal.querySelectorAll('.ywc-tab');
      bigTabs[1].onclick();
      assert.equal(bigVm.modal.querySelectorAll('.ywc-word-row').length, 100);
      const moreBtn = bigVm.modal.querySelectorAll('.ywc-list-more')[0];
      assert.ok(moreBtn && moreBtn.textContent.includes('+25'));
      moreBtn.onclick();
      assert.equal(bigVm.modal.querySelectorAll('.ywc-word-row').length, 125);
      assert.equal(bigVm.modal.querySelectorAll('.ywc-list-more').length, 0);
      bigVm.close({ handoff: false, resumeVideo: false });

      // 4) Language pair change while popup is open closes popup and resets provider cooldowns
      let externalCb = null;
      let storedCfg = { ...DEFAULT_CONFIG, studyLang: 'en', nativeLang: 'ru' };
      const customAdapter = {
        readConfig: () => ({ stored: storedCfg }),
        writeConfig: c => { storedCfg = c; return c; },
        readWords: () => ({ map: {} }),
        writeWords: () => {},
        subscribe: ({ onExternalConfig }) => { externalCb = onExternalConfig; return () => {}; },
      };
      let deeplResets = 0;
      let allResets = 0;
      const store = new AppStore(customAdapter, { browserLang: 'en-US' });
      const app = new YTWordCatcherApp(null, {
        store,
        httpClient: { request: () => Promise.reject(new Error('unexpected')) },
        transManager: {
          resolveOrder: cfg => cfg.providerOrder,
          getProvider: id => ({ id, name: id, badgeKey: 'prov_google_badge', hintKey: 'prov_google_hint' }),
          resetProviderCooldown: id => { if (id === 'deepl') deeplResets++; },
          resetAllCooldowns: () => { allResets++; },
          translate: async () => ({ main: 'привет', dict: [], translitSrc: '', alts: [], providerName: 'Test' }),
        },
        ttsService: { stop() {}, clearCache() {}, speak() {} },
      });
      await app.lookup('hello');
      assert.equal(app.popup.isOpen(), true);
      // External theme/key update resets DeepL cooldown
      storedCfg = { ...storedCfg, theme: 'midnight' };
      externalCb();
      assert.equal(deeplResets, 1);
      // External language change closes popup and resets all provider cooldowns
      storedCfg = { ...storedCfg, studyLang: 'de', nativeLang: 'ru' };
      externalCb();
      assert.equal(app.popup.isOpen(), false);
      assert.equal(allResets, 1);
      app.destroy();

      // 5) TranslationPopup ARIA/copyable states, error safety, async clipboard race, CSS invariants, and SettingsModal label/swap UX
      const pop = new TranslationPopup({ onSpeak() {}, onToggleSave() {}, onClose() {}, isSaved: () => false }, 'youtube');
      assert.equal(pop.node.getAttribute('role'), 'region');
      assert.equal(pop.btnSave.getAttribute('aria-pressed'), 'false');
      pop.showLoading('word');
      assert.equal(pop.trEl.tabIndex, -1);
      assert.equal(pop.trEl.classList.contains('ywc-tr-static'), true);
      assert.doesNotThrow(() => pop.showError('word', undefined));
      assert.equal(pop.trEl.tabIndex, -1);
      pop.updateSaveButton(true);
      assert.equal(pop.btnSave.getAttribute('aria-pressed'), 'true');
      const savedNav = globalThis.navigator;
      let resolveCopy;
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: { clipboard: { writeText: () => new Promise(r => { resolveCopy = r; }) } },
      });
      try {
        pop.showResult('word', { main: 'old', providerName: 'Test', dict: [], alts: [] });
        assert.equal(pop.trEl.tabIndex, 0);
        assert.equal(pop.trEl.getAttribute('role'), 'button');
        const copyPromise = pop.trEl.onclick();
        pop.showLoading('next');
        resolveCopy();
        await copyPromise;
        // Must NOT overwrite 'Translating...' with 'Copied'
        assert.notEqual(pop.trEl.textContent, '✓ Copied to clipboard');
      } finally {
        Object.defineProperty(globalThis, 'navigator', { configurable: true, value: savedNav });
      }

      // SettingsModal swaps conflicting languages and associates labels with form controls
      const smSwap = new SettingsModal({
        config: { ...DEFAULT_CONFIG, studyLang: 'de', nativeLang: 'ru' },
        resolveProviderOrder: cfg => cfg.providerOrder,
        getProvider: id => ({ id, name: id, badgeKey: 'prov_google_badge', hintKey: 'prov_google_hint' }),
        onOpen: () => {},
        onClose: () => {},
        onSave: () => {},
      });
      const selects = smSwap.modal.querySelectorAll('.ywc-select');
      const studySel = selects.find(s => s.id === 'ywc-set-study');
      const nativeSel = selects.find(s => s.id === 'ywc-set-native');
      assert.ok(studySel && nativeSel);
      studySel.value = 'ru';
      studySel.onchange();
      assert.equal(smSwap.draftConfig.studyLang, 'ru');
      assert.equal(smSwap.draftConfig.nativeLang, 'de');
      const labels = smSwap.modal.querySelectorAll('.ywc-label').filter(el => el.tagName === 'LABEL');
      assert.ok(labels.length >= 6 && labels.every(l => Boolean(l.htmlFor)));
      smSwap.close({ handoff: false, resumeVideo: false });

      // CSS invariants: width: max-content on subtitles/toast, light theme danger contrast, color-scheme, focus-visible
      const lightCss = StyleInjector.getLightDomCss();
      const modalCss = StyleInjector.getModalCss();
      const toastCss = StyleInjector.getToastCss();
      assert.ok(lightCss.includes('width: max-content;'));
      assert.ok(toastCss.includes('width: max-content;'));
      assert.ok(modalCss.includes('--ywc-err-fg:#fff'));
      assert.ok(modalCss.includes('color: var(--ywc-err-fg)'));
      assert.ok(modalCss.includes('color-scheme: dark'));
      assert.ok(modalCss.includes(':focus-visible'));

      // VocabularyModal import shows error instead of green success when storage flush fails
      const failVm = new VocabularyModal({
        theme: 'youtube',
        initialPair: 'en-ru',
        getWordsMap: () => ({ 'en-ru': [] }),
        onOpen: () => {},
        onClose: () => {},
        onImportBackup: () => ({ added: 3, skipped: 0, pairs: 1, valid: true }),
        onFlushWrite: async () => false,
        onDeleteWord: () => [],
        onClearPair: () => {},
      });
      const fileInput = failVm.modal.querySelectorAll('.ywc-tab-content')[2].children.find(c => c.tagName === 'INPUT');
      fileInput.files = [{ size: 50, text: async () => '{"words":{"en-ru":[{"w":"a","tr":"б"}]}}' }];
      await fileInput.onchange();
      const importStatusEl = failVm.modal.querySelectorAll('.ywc-import-status')[0];
      assert.equal(importStatusEl.classList.contains('ywc-import-err'), true);
      failVm.close({ handoff: false, resumeVideo: false });

      const bar = new YouTubePlayerBar({ onOpenVocab() {} });
      assert.equal(bar.btnVocab.type, 'button');

      showToast('First', 10000, 'youtube', 'info');
      showToast('Second', 10000, 'youtube', 'info');
      const toasts = dom.body.children.filter(c => c.classList.contains('ywc-toast-host'));
      assert.equal(toasts.length, 1);
      dismissToast();
      assert.equal(dom.body.children.filter(c => c.classList.contains('ywc-toast-host')).length, 0);
    } finally {
      if (savedLoc === undefined) delete globalThis.location;
      else globalThis.location = savedLoc;
      dom.restore();
    }
  });
});
