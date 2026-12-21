import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUNDLE_PATH = path.join(ROOT, 'yt-word-catcher-pro.user.js');
const PKG_VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;

describe('Built userscript bundle invariants', () => {
  const code = fs.readFileSync(BUNDLE_PATH, 'utf8');

  it('parses cleanly as valid JavaScript', () => {
    assert.doesNotThrow(() => new Function(code));
  });

  it('preserves @name and @namespace for seamless upgrades and matches package.json @version', () => {
    assert.match(code, /^\/\/ @name\s+YT Word Catcher Pro$/m);
    assert.match(code, /^\/\/ @namespace\s+https:\/\/github\.com\/gram-code\/yt-word-catcher-pro$/m);
    const verRe = new RegExp(`^// @version\\s+${PKG_VERSION.replaceAll('.', '\\.')}$`, 'm');
    assert.match(code, verRe);
  });

  it('contains no forbidden security/policy patterns or unprefixed CSS custom properties', () => {
    const forbidden = [
      /innerHTML/,
      /outerHTML/,
      /insertAdjacentHTML/,
      /\beval\(/,
      /unsafeWindow/,
      /\bconfirm\(/,
      /@updateURL/,
      /@downloadURL/,
      /:root\b/,
      /\bSRS\b/i,
      /Google Cloud/,
    ];
    for (const pat of forbidden) {
      assert.equal(pat.test(code), false, `Forbidden pattern found in bundle: ${pat}`);
    }

    const cssVars = [...new Set(code.match(/--[a-zA-Z][a-zA-Z0-9_-]*/g) || [])];
    const nonYwc = cssVars.filter(v => !v.startsWith('--ywc-'));
    assert.deepEqual(nonYwc, []);
  });

  it('uses a single GM_xmlhttpRequest call site with anonymous: true', () => {
    // 1 in @grant header + 1 in HttpClient constructor
    const gmXhrMatches = code.match(/GM_xmlhttpRequest/g) || [];
    assert.equal(gmXhrMatches.length, 2);
    assert.match(code, /anonymous:\s*true/);
  });

  it('has no residual ES module import/export statements', () => {
    assert.equal(/^\s*import\s/m.test(code), false);
    assert.equal(/^\s*export\s/m.test(code), false);
  });

  it('boots end-to-end in a simulated YouTube DOM and opens modals cleanly', () => {
    class MockNode {
      constructor(tag) {
        this.tagName = tag.toUpperCase();
        this.nodeType = 1;
        this.children = [];
        this.childNodes = this.children;
        this.style = {};
        this.attrs = {};
        this._cls = new Set();
        this.parentNode = null;
        this.parentElement = null;
        this._text = '';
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
      contains(n) { return n === this || this.children.some(c => c.contains && c.contains(n)); }
      setAttribute(k, v) { this.attrs[k] = String(v); }
      getAttribute(k) { return this.attrs[k] ?? null; }
      addEventListener() {}
      removeEventListener() {}
      focus() {}
      closest() { return null; }
      querySelector(sel) {
        if (sel === '.ytp-right-controls') return rightControls;
        if (sel === '.ytp-settings-button') return settingsBtn;
        if (sel === 'video') return video;
        if (sel === '.ytp-caption-window-container') return capBox;
        return null;
      }
      querySelectorAll(sel) {
        if (sel === '.caption-visual-line') return [{ textContent: 'Hello world' }];
        return [];
      }
      attachShadow() { const sr = new MockNode('shadow'); sr.activeElement = null; return sr; }
    }

    const head = new MockNode('head');
    const body = new MockNode('body');
    const player = new MockNode('div');
    const rightControls = new MockNode('div');
    const settingsBtn = new MockNode('button');
    rightControls.appendChild(settingsBtn);
    const video = new MockNode('video');
    video.paused = false; video.currentTime = 42;
    video.pause = () => { video.paused = true; };
    video.play = () => { video.paused = false; return Promise.resolve(); };
    const capBox = new MockNode('div');
    player.append(rightControls, video, capBox);
    body.appendChild(player);

    const gmStore = {};
    const lsStore = {};
    const menuFns = [];

    const saved = {
      document: globalThis.document,
      window: globalThis.window,
      location: globalThis.location,
      MutationObserver: globalThis.MutationObserver,
      requestAnimationFrame: globalThis.requestAnimationFrame,
      speechSynthesis: globalThis.speechSynthesis,
      GM_getValue: globalThis.GM_getValue,
      GM_setValue: globalThis.GM_setValue,
      GM_addValueChangeListener: globalThis.GM_addValueChangeListener,
      GM_removeValueChangeListener: globalThis.GM_removeValueChangeListener,
      GM_registerMenuCommand: globalThis.GM_registerMenuCommand,
      GM_unregisterMenuCommand: globalThis.GM_unregisterMenuCommand,
      GM_xmlhttpRequest: globalThis.GM_xmlhttpRequest,
    };

    try {
      globalThis.document = {
        head, body, fullscreenElement: null,
        createElement: t => new MockNode(t),
        createElementNS: (_ns, t) => new MockNode(t),
        createTextNode: t => { const n = new MockNode('#text'); n.nodeType = 3; n._text = t; return n; },
        getElementById: id => (id === 'movie_player' ? player : null),
        querySelector: () => null,
        addEventListener: () => {},
        removeEventListener: () => {},
      };
      globalThis.window = {
        addEventListener: () => {},
        removeEventListener: () => {},
        localStorage: {
          getItem: k => (Object.hasOwn(lsStore, k) ? lsStore[k] : null),
          setItem: (k, v) => { lsStore[k] = String(v); },
        },
        getSelection: () => null,
      };
      globalThis.location = { search: '?v=dQw4w9WgXcQ', pathname: '/watch', origin: 'https://www.youtube.com' };
      globalThis.MutationObserver = class { observe() {} disconnect() {} };
      globalThis.requestAnimationFrame = fn => { fn(); return 1; };
      globalThis.speechSynthesis = { getVoices: () => [], addEventListener: () => {}, cancel: () => {}, speak: () => {} };
      globalThis.GM_getValue = (k, d) => (Object.hasOwn(gmStore, k) ? gmStore[k] : d);
      globalThis.GM_setValue = (k, v) => { gmStore[k] = v; };
      globalThis.GM_addValueChangeListener = () => 1;
      globalThis.GM_removeValueChangeListener = () => {};
      globalThis.GM_registerMenuCommand = (label, fn) => { menuFns.push({ label, fn }); return menuFns.length; };
      globalThis.GM_unregisterMenuCommand = () => {};
      globalThis.GM_xmlhttpRequest = () => ({ abort() {} });

      new Function(code)();

      assert.equal(head.children.length, 1);
      assert.equal(player.classList.contains('ywc-on'), true);
      assert.equal(menuFns.length, 3);

      // Open SettingsModal via menu command
      menuFns[0].fn();
      const modalHost = body.children.find(c => c.classList.contains('ywc-modal-host'));
      assert.ok(modalHost);
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete globalThis[k];
        else globalThis[k] = v;
      }
    }
  });
});
