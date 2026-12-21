import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { YouTubeAdapter } from '../src/youtube/youtube-adapter.js';

describe('YouTubeAdapter', () => {
  it('builds clean timestamp URLs for watch, shorts, live, embed, and strips tracking params on fallback', () => {
    const savedLocation = globalThis.location;
    try {
      const yt = new YouTubeAdapter({ onPlayerSync() {}, onCaptionsChange() {}, onVideoPlay() {} });
      yt.video = { currentTime: 93.8 };

      globalThis.location = { origin: 'https://www.youtube.com', pathname: '/watch', search: '?v=dQw4w9WgXcQ&list=PL123&si=track' };
      assert.equal(yt.getCurrentVideoUrl(), 'https://youtu.be/dQw4w9WgXcQ?t=93');

      globalThis.location = { origin: 'https://www.youtube.com', pathname: '/shorts/AbCdEf12345', search: '' };
      assert.equal(yt.getCurrentVideoUrl(), 'https://youtu.be/AbCdEf12345?t=93');

      globalThis.location = { origin: 'https://www.youtube.com', pathname: '/live/ZyXwVu98765', search: '?feature=share' };
      assert.equal(yt.getCurrentVideoUrl(), 'https://youtu.be/ZyXwVu98765?t=93');

      globalThis.location = { origin: 'https://www.youtube.com', pathname: '/@channel', search: '?si=secret_tracking' };
      assert.equal(yt.getCurrentVideoUrl(), 'https://www.youtube.com/@channel');

      // Malformed v query parameter must be ignored instead of interpolated into youtu.be URL
      globalThis.location = { origin: 'https://www.youtube.com', pathname: '/watch', search: '?v=../../evil' };
      assert.equal(yt.getCurrentVideoUrl(), 'https://www.youtube.com/watch');
    } finally {
      if (savedLocation === undefined) delete globalThis.location;
      else globalThis.location = savedLocation;
    }
  });

  it('extracts caption lines and filters YouTube auto-generated junk notices', () => {
    const yt = new YouTubeAdapter({ onPlayerSync() {}, onCaptionsChange() {}, onVideoPlay() {} });

    yt.capBox = {
      querySelectorAll: sel => {
        if (sel === '.caption-visual-line') {
          return [
            { textContent: 'English (auto-generated)' },
            { textContent: '  Hello   world  ' },
            { textContent: 'Click for settings' },
            { textContent: 'Second line' },
          ];
        }
        return [];
      },
    };
    assert.deepEqual(yt.readCaptions(), ['Hello world', 'Second line']);

    // Falls back to .ytp-caption-segment when .caption-visual-line is absent
    yt.capBox = {
      querySelectorAll: sel => {
        if (sel === '.ytp-caption-segment') {
          return [
            { textContent: 'субтитры созданы автоматически' },
            { textContent: 'Привет' },
            { textContent: 'мир' },
          ];
        }
        return [];
      },
    };
    assert.deepEqual(yt.readCaptions('ru'), ['Привет мир']);

    // Joins Japanese & Chinese segments without inserting spaces and strips CJK auto-caption banners
    yt.capBox = {
      querySelectorAll: sel => {
        if (sel === '.ytp-caption-segment') {
          return [
            { textContent: '日本語（自動生成）' },
            { textContent: '今日' },
            { textContent: 'は' },
            { textContent: '良い天気' },
          ];
        }
        return [];
      },
    };
    yt.setStudyLang('ja');
    assert.deepEqual(yt.readCaptions(), ['今日は良い天気']);

    // Korean preserves spaces between segments and filters Korean auto-caption banner
    yt.capBox = {
      querySelectorAll: sel => {
        if (sel === '.ytp-caption-segment') {
          return [
            { textContent: '한국어(자동 생성됨)' },
            { textContent: '오늘' },
            { textContent: '날씨가' },
          ];
        }
        return [];
      },
    };
    yt.setStudyLang('ko');
    assert.deepEqual(yt.readCaptions(), ['오늘 날씨가']);
  });

  it('strips >> / >>> speaker markers in both .caption-visual-line and .ytp-caption-segment and collapses CJK gaps in visual lines', () => {
    const yt = new YouTubeAdapter({ onPlayerSync() {}, onCaptionsChange() {}, onVideoPlay() {} });

    // Primary path: .caption-visual-line with >>, >>>, inline >>, standalone >>
    yt.capBox = {
      querySelectorAll: sel => {
        if (sel === '.caption-visual-line') {
          return [
            { textContent: '>>' },
            { textContent: '>> Hello everyone' },
            { textContent: 'Yes. >> What about you? >>>' },
            { textContent: '   >>>   ' },
          ];
        }
        return [];
      },
    };
    assert.deepEqual(yt.readCaptions('en'), ['Hello everyone', 'Yes. What about you?']);

    // Fallback path: .ytp-caption-segment with >> markers
    yt.capBox = {
      querySelectorAll: sel => {
        if (sel === '.ytp-caption-segment') {
          return [
            { textContent: '>>' },
            { textContent: '>> First' },
            { textContent: 'speaker.' },
            { textContent: '>> Second' },
            { textContent: '>>>' },
          ];
        }
        return [];
      },
    };
    assert.deepEqual(yt.readCaptions('en'), ['First speaker. Second']);

    // Standalone >> only returns empty array
    yt.capBox = {
      querySelectorAll: sel => (sel === '.caption-visual-line' || sel === '.ytp-caption-segment' ? [{ textContent: '>>' }] : []),
    };
    assert.deepEqual(yt.readCaptions('en'), []);

    // Primary .caption-visual-line collapses artificial ASR CJK spaces for ja and zh
    yt.capBox = {
      querySelectorAll: sel => (
        sel === '.caption-visual-line'
          ? [{ textContent: '>> 今日 は 良い 天気' }]
          : []
      ),
    };
    assert.deepEqual(yt.readCaptions('ja'), ['今日は良い天気']);

    yt.capBox = {
      querySelectorAll: sel => (
        sel === '.caption-visual-line'
          ? [{ textContent: '>> 我 们 学习 CPU 架构' }]
          : []
      ),
    };
    assert.deepEqual(yt.readCaptions('zh'), ['我们学习 CPU 架构']);
  });

  it('prefers visible #shorts-player over hidden #movie_player on /shorts/ and detaches old player cleanly', () => {
    const savedDoc = globalThis.document;
    const savedLoc = globalThis.location;
    const savedMo = globalThis.MutationObserver;
    const makePlayer = (id, visible) => {
      const cls = new Set();
      return {
        id,
        hidden: false,
        classList: {
          toggle: (c, f) => (f ? cls.add(c) : cls.delete(c)),
          remove: c => cls.delete(c),
          contains: c => cls.has(c),
        },
        getBoundingClientRect: () => (visible ? { width: 400, height: 700 } : { width: 0, height: 0 }),
        closest: () => null,
        querySelector: () => null,
      };
    };

    try {
      const watchPlayer = makePlayer('movie_player', true);
      const shortsPlayer = makePlayer('shorts-player', false);
      const synced = [];

      globalThis.MutationObserver = class { observe() {} disconnect() {} };
      globalThis.document = {
        body: {},
        getElementById: id => {
          if (id === 'movie_player') return watchPlayer;
          if (id === 'shorts-player') return shortsPlayer;
          return null;
        },
        querySelector: () => null,
        querySelectorAll: () => [watchPlayer, shortsPlayer],
      };

      const yt = new YouTubeAdapter({
        onPlayerSync: p => synced.push(p.id),
        onCaptionsChange() {},
        onVideoPlay() {},
      });
      yt.captionObserver = { observe() {}, disconnect() {} };

      // 1) On /watch, picks #movie_player
      globalThis.location = { pathname: '/watch', search: '?v=abcdefghijk', origin: 'https://www.youtube.com' };
      yt.checkPlayer();
      assert.equal(yt.player, watchPlayer);
      assert.equal(watchPlayer.classList.contains('ywc-on'), true);

      // 2) Navigate to /shorts/ where #movie_player stays hidden in DOM and #shorts-player becomes visible
      watchPlayer.getBoundingClientRect = () => ({ width: 0, height: 0 });
      shortsPlayer.getBoundingClientRect = () => ({ width: 400, height: 700 });
      globalThis.location = { pathname: '/shorts/AbCdEf12345', search: '', origin: 'https://www.youtube.com' };
      yt.checkPlayer();
      assert.equal(yt.player, shortsPlayer);
      assert.equal(watchPlayer.classList.contains('ywc-on'), false);
      assert.equal(shortsPlayer.classList.contains('ywc-on'), true);
      assert.deepEqual(synced, ['movie_player', 'shorts-player']);

      // 3) Navigate to /shorts/ before #shorts-player mounts (only hidden #movie_player in DOM) -> detaches and waits
      globalThis.document.getElementById = id => (id === 'movie_player' ? watchPlayer : null);
      globalThis.document.querySelectorAll = () => [watchPlayer];
      yt.checkPlayer();
      assert.equal(yt.player, null);
      assert.equal(shortsPlayer.classList.contains('ywc-on'), false);
      yt.destroy();
    } finally {
      if (savedDoc === undefined) delete globalThis.document;
      else globalThis.document = savedDoc;
      if (savedLoc === undefined) delete globalThis.location;
      else globalThis.location = savedLoc;
      if (savedMo === undefined) delete globalThis.MutationObserver;
      else globalThis.MutationObserver = savedMo;
    }
  });

  it('cancels pending rAF on destroy so destroyed adapter never resurrects, and detaches video when player disappears', () => {
    const savedDoc = globalThis.document;
    const savedWin = globalThis.window;
    const savedLoc = globalThis.location;
    const savedMo = globalThis.MutationObserver;
    const savedRaf = globalThis.requestAnimationFrame;
    const savedCancelRaf = globalThis.cancelAnimationFrame;

    const pendingRafs = new Map();
    let nextRaf = 1;
    let playListeners = 0;
    const video = {
      addEventListener: (t) => { if (t === 'play') playListeners++; },
      removeEventListener: (t) => { if (t === 'play') playListeners--; },
    };
    const cls = new Set();
    let currentPlayer = {
      id: 'movie_player',
      hidden: false,
      classList: {
        toggle: (c, f) => (f ? cls.add(c) : cls.delete(c)),
        remove: c => cls.delete(c),
        contains: c => cls.has(c),
      },
      getBoundingClientRect: () => ({ width: 800, height: 450 }),
      closest: () => null,
      querySelector: sel => (sel === 'video' ? video : null),
    };

    try {
      let moCallback = null;
      globalThis.MutationObserver = class {
        constructor(cb) { moCallback = cb; }
        observe() {}
        disconnect() {}
      };
      globalThis.requestAnimationFrame = fn => { const id = nextRaf++; pendingRafs.set(id, fn); return id; };
      globalThis.cancelAnimationFrame = id => { pendingRafs.delete(id); };
      globalThis.window = { addEventListener() {}, removeEventListener() {} };
      globalThis.document = {
        body: {},
        visibilityState: 'visible',
        addEventListener() {},
        removeEventListener() {},
        getElementById: id => (id === 'movie_player' ? currentPlayer : null),
        querySelector: () => null,
        querySelectorAll: () => (currentPlayer ? [currentPlayer] : []),
      };
      globalThis.location = { pathname: '/watch', search: '?v=11111111111', origin: 'https://www.youtube.com' };

      const yt = new YouTubeAdapter({ onPlayerSync() {}, onCaptionsChange() {}, onVideoPlay() {} });
      yt.start();
      assert.equal(playListeners, 1);

      // When player disappears, video play listener must be detached immediately
      currentPlayer = null;
      yt.checkPlayer();
      assert.equal(playListeners, 0);
      assert.equal(yt.video, null);

      // Schedule rAF via observer, then destroy() -> rAF must be cancelled and must not resurrect
      currentPlayer = {
        id: 'movie_player',
        hidden: false,
        classList: { toggle: (c, f) => (f ? cls.add(c) : cls.delete(c)), remove: c => cls.delete(c), contains: c => cls.has(c) },
        getBoundingClientRect: () => ({ width: 800, height: 450 }),
        closest: () => null,
        querySelector: sel => (sel === 'video' ? video : null),
      };
      moCallback([]);
      assert.equal(pendingRafs.size, 1);
      yt.destroy();
      assert.equal(pendingRafs.size, 0);
      yt.checkPlayer();
      assert.equal(yt.player, null);
    } finally {
      if (savedDoc === undefined) delete globalThis.document; else globalThis.document = savedDoc;
      if (savedWin === undefined) delete globalThis.window; else globalThis.window = savedWin;
      if (savedLoc === undefined) delete globalThis.location; else globalThis.location = savedLoc;
      if (savedMo === undefined) delete globalThis.MutationObserver; else globalThis.MutationObserver = savedMo;
      if (savedRaf === undefined) delete globalThis.requestAnimationFrame; else globalThis.requestAnimationFrame = savedRaf;
      if (savedCancelRaf === undefined) delete globalThis.cancelAnimationFrame; else globalThis.cancelAnimationFrame = savedCancelRaf;
    }
  });
});
