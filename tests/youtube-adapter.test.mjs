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
});
