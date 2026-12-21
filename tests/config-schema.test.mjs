import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, FONT_PRESETS, TRANS_LANGS, UI_LANGS } from '../src/config/constants.js';
import {
  applyLegacyConfigFields,
  convertLegacyV5Config,
  detectInitialLanguages,
  isValidDeepLKey,
  sanitizeConfig,
  sanitizeWordsMap,
  stripConfigSecrets,
} from '../src/domain/schema.js';

describe('config-schema', () => {
  it('validates DeepL keys and rejects control characters or spaces', () => {
    assert.equal(isValidDeepLKey('12345678-aaaa-bbbb-cccc-1234567890ab:fx'), true);
    assert.equal(isValidDeepLKey('12345678-aaaa-bbbb-cccc-1234567890ab'), true);
    assert.equal(isValidDeepLKey(''), false);
    assert.equal(isValidDeepLKey('abc\r\nX-Injected: 1'), false);
    assert.equal(isValidDeepLKey('key with space:fx'), false);
    assert.equal(isValidDeepLKey('ключ:fx'), false);
    assert.equal(isValidDeepLKey('a'.repeat(201)), false);
  });

  it('clamps numeric fields and enforces font/theme/language allowlists', () => {
    const cfg = sanitizeConfig({
      enabled: 'yes',
      fontSize: 999,
      bgOpacity: -50,
      bottomOffset: 9999,
      fontFamily: 'url(evil.css)',
      theme: 'constructor',
      uiLang: 'toString',
      studyLang: 'constructor',
      nativeLang: '__proto__',
      deeplKey: 'bad\nkey',
      providerOrder: ['deepl', 'unknown', 'deepl', 'constructor'],
      ttsOrder: ['os', 'invalid', 'os'],
    });

    assert.equal(cfg.enabled, true);
    assert.equal(cfg.fontSize, 60);
    assert.equal(cfg.bgOpacity, 0);
    assert.equal(cfg.bottomOffset, 400);
    assert.equal(cfg.fontFamily, DEFAULT_CONFIG.fontFamily);
    assert.equal(cfg.theme, DEFAULT_CONFIG.theme);
    assert.equal(cfg.uiLang, 'en');
    assert.equal(cfg.nativeLang, 'en');
    assert.equal(cfg.studyLang, 'es');
    assert.equal(cfg.deeplKey, '');
    assert.deepEqual(cfg.providerOrder, ['deepl', 'google', 'edge', 'mymemory']);
    assert.deepEqual(cfg.ttsOrder, ['os', 'google']);
  });

  it('preserves all valid 910 (uiLang x studyLang x nativeLang) combinations', () => {
    for (const uiLang of UI_LANGS) {
      for (const studyLang of TRANS_LANGS) {
        for (const nativeLang of TRANS_LANGS) {
          if (studyLang === nativeLang) continue;
          const out = sanitizeConfig({ uiLang, studyLang, nativeLang, fontFamily: FONT_PRESETS[2].id });
          assert.equal(out.uiLang, uiLang);
          assert.equal(out.studyLang, studyLang);
          assert.equal(out.nativeLang, nativeLang);
          assert.equal(out.fontFamily, FONT_PRESETS[2].id);
        }
      }
    }
  });

  it('migrates legacy v5 and v6 config shapes cleanly', () => {
    const v5 = convertLegacyV5Config({
      uiLang: 'ru',
      source: 'ja',
      target: 'ru',
      primary: 'deepl',
      fontSize: 26,
      deeplKey: 'abcd-1234:fx',
    });
    const clean5 = sanitizeConfig(v5);
    assert.equal(clean5.studyLang, 'ja');
    assert.equal(clean5.nativeLang, 'ru');
    assert.equal(clean5.providerOrder[0], 'deepl');

    const v6 = applyLegacyConfigFields({ targetLang: 'de', nativeLang: 'ru', ttsProvider: 'os' });
    const clean6 = sanitizeConfig(v6);
    assert.equal(clean6.studyLang, 'de');
    assert.deepEqual(clean6.ttsOrder, ['os', 'google']);
  });

  it('strips deeplKey in stripConfigSecrets without mutating input', () => {
    const original = sanitizeConfig({ studyLang: 'ja', nativeLang: 'ru', deeplKey: 'secret-123:fx' });
    const pub = stripConfigSecrets(original);
    assert.equal('deeplKey' in pub, false);
    assert.equal(original.deeplKey, 'secret-123:fx');
  });

  it('detects initial languages from browser locale', () => {
    assert.deepEqual(detectInitialLanguages('ru-RU'), { uiLang: 'ru', nativeLang: 'ru', studyLang: 'en' });
    assert.deepEqual(detectInitialLanguages('en-US'), { uiLang: 'en', nativeLang: 'en', studyLang: 'es' });
    assert.deepEqual(detectInitialLanguages('ja-JP'), { uiLang: 'en', nativeLang: 'ja', studyLang: 'en' });
  });

  it('drops unknown/untrusted properties in sanitizeConfig and sanitizes words maps strictly', () => {
    const clean = sanitizeConfig({
      studyLang: 'ja',
      nativeLang: 'ru',
      primary: 'deepl',
      injectedProp: 'evil',
      hugeJunk: 'x'.repeat(1000),
    });
    assert.equal(Object.hasOwn(clean, 'primary'), false);
    assert.equal(Object.hasOwn(clean, 'injectedProp'), false);
    assert.equal(Object.hasOwn(clean, 'hugeJunk'), false);

    const safeMap = sanitizeWordsMap({
      '../../evil': [{ w: 'bad', tr: 'x' }],
      'tr-en': [
        { w: 'İstanbul', tr: 'Istanbul', read: '', ctx: '', url: 'javascript:alert(1)', d: 'bad-date' },
        { w: 'istanbul', tr: 'dup', read: '', ctx: '', url: '', d: '2026-12-21' },
      ],
    }, { parseSafeUrl: u => (u.startsWith('https://youtu.be/') ? u : ''), defaultDate: '2026-12-21' });
    assert.deepEqual(Object.keys(safeMap), ['tr-en']);
    assert.equal(safeMap['tr-en'].length, 1);
    assert.equal(safeMap['tr-en'][0].url, '');
    assert.equal(safeMap['tr-en'][0].d, '2026-12-21');
  });
});
