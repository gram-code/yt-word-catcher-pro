import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { UI_LANGS } from '../src/config/constants.js';
import { I18n } from '../src/i18n/i18n.js';
import { DOM } from '../src/utils/dom.js';

describe('DOM & I18n', () => {
  it('tokenizes Latin contractions, hyphens, and CJK sentences', () => {
    const enTokens = DOM.tokenize("Don't stop well-known l’eau!", 'en');
    assert.ok(enTokens.includes("Don't"));
    assert.ok(enTokens.includes('well-known'));
    assert.ok(enTokens.includes('l’eau'));

    const jaTokens = DOM.tokenize('私は猫が好きです', 'ja');
    assert.ok(jaTokens.length >= 4);
    assert.ok(jaTokens.includes('猫'));
  });

  it('validates safe HTTP(S) and YouTube-only video URLs strictly', () => {
    assert.equal(DOM.parseSafeHttpUrl('https://youtu.be/dQw4w9WgXcQ?t=10'), 'https://youtu.be/dQw4w9WgXcQ?t=10');
    assert.equal(DOM.parseSafeHttpUrl('javascript:alert(1)'), '');
    assert.equal(DOM.parseSafeHttpUrl('data:text/html,hi'), '');
    assert.equal(DOM.parseSafeHttpUrl('file:///etc/passwd'), '');
    assert.equal(DOM.parseSafeHttpUrl('not a url'), '');

    assert.equal(DOM.parseSafeVideoUrl('https://youtu.be/dQw4w9WgXcQ?t=10'), 'https://youtu.be/dQw4w9WgXcQ?t=10');
    assert.equal(DOM.parseSafeVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    assert.equal(DOM.parseSafeVideoUrl('http://youtu.be/dQw4w9WgXcQ'), '');
    assert.equal(DOM.parseSafeVideoUrl('https://evil.example/phish'), '');
  });

  it('normalizes queries and joins lines cleanly for no-space CJK (ja/zh) vs spaced (ko/en) languages', () => {
    assert.equal(DOM.normalizeQuery('今日 は\n良い 天気', 'ja'), '今日は良い天気');
    assert.equal(DOM.normalizeQuery('我 们\n学习 CPU 架构', 'zh'), '我们学习 CPU 架构');
    assert.equal(DOM.normalizeQuery('오늘\n날씨가   좋아요', 'ko'), '오늘 날씨가 좋아요');
    assert.equal(DOM.joinLines(['今日は', '良い天気'], 'ja'), '今日は良い天気');
    assert.equal(DOM.joinLines(['오늘 날씨가', '좋아요'], 'ko'), '오늘 날씨가 좋아요');
  });

  it('keeps 100% key parity across all 5 locales and blocks prototype keys', () => {
    const enKeys = Object.keys(I18n.locales.en).sort();
    for (const lang of UI_LANGS) {
      assert.deepEqual(Object.keys(I18n.locales[lang]).sort(), enKeys, `Locale mismatch for ${lang}`);
    }
    I18n.init('constructor');
    assert.equal(I18n.currentLang, 'en');
    assert.equal(I18n.t('constructor'), 'constructor');
  });
});
