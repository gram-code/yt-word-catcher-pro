import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { POS_MAP, UI_LANGS, getProviderLang } from '../src/config/constants.js';
import { I18n } from '../src/i18n/i18n.js';
import { DOM } from '../src/utils/dom.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeSelectionMock(children, startContainer, startOffset, endContainer, endOffset, collapsed = false) {
  let snapped = null;
  const box = {
    nodeType: 1,
    childNodes: children,
    get firstChild() { return children[0] || null; },
    contains(n) {
      if (n === box) return true;
      return children.some(c => c === n || (c.childNodes && c.childNodes.includes(n)));
    },
  };
  children.forEach(c => {
    c.parentNode = box;
    if (c.childNodes) {
      c.childNodes.forEach(gc => { gc.parentNode = c; });
    }
  });
  const sel = {
    rangeCount: 1,
    getRangeAt: () => ({ collapsed, startContainer, startOffset, endContainer, endOffset }),
    setBaseAndExtent: (b, s, b2, e) => { snapped = { box: b, s, box2: b2, e }; },
  };
  return { box, sel, getSnapped: () => snapped };
}

function makeText(data) {
  return { nodeType: 3, data, textContent: data, parentNode: null };
}

function makeSpan(cls, text) {
  const txt = makeText(text);
  const el = {
    nodeType: 1,
    textContent: text,
    childNodes: [txt],
    parentNode: null,
    classList: { contains: c => cls.split(/\s+/).includes(c) },
  };
  txt.parentNode = el;
  return el;
}

describe('DOM & I18n', () => {
  it('tokenizes Latin contractions, hyphens, and CJK sentences without swallowing trailing quotes or hyphens', () => {
    const enTokens = DOM.tokenize("Don't stop well-known l’eau c'est-à-dire!", 'en');
    assert.ok(enTokens.includes("Don't"));
    assert.ok(enTokens.includes('well-known'));
    assert.ok(enTokens.includes('l’eau'));
    assert.ok(enTokens.includes("c'est-à-dire"));

    const quotedTokens = DOM.tokenize("He said 'hello' and \"Wait-\"", 'en');
    assert.ok(quotedTokens.includes('hello'));
    assert.equal(quotedTokens.includes("hello'"), false);
    assert.ok(quotedTokens.includes('Wait'));
    assert.equal(quotedTokens.includes('Wait-'), false);

    const ukTokens = DOM.tokenize("Українське м'ясо та 'слово'", 'uk');
    assert.ok(ukTokens.includes("м'ясо"));
    assert.ok(ukTokens.includes('слово'));
    assert.equal(ukTokens.includes("слово'"), false);

    const jaTokens = DOM.tokenize('私は猫が好きです', 'ja');
    assert.ok(jaTokens.length >= 4);
    assert.ok(jaTokens.includes('猫'));
  });

  it('strips YouTube >> / >>> speaker markers in cleanCaptionLine and normalizeQuery while keeping single >', () => {
    assert.equal(DOM.cleanCaptionLine('>> Hello everyone', 'en'), 'Hello everyone');
    assert.equal(DOM.cleanCaptionLine('>>> Hello everyone', 'en'), 'Hello everyone');
    assert.equal(DOM.cleanCaptionLine('Yes. >> What about you?', 'en'), 'Yes. What about you?');
    assert.equal(DOM.cleanCaptionLine('Yes. >>What about you?', 'en'), 'Yes. What about you?');
    assert.equal(DOM.cleanCaptionLine('Yes.>> What about you?', 'en'), 'Yes. What about you?');
    assert.equal(DOM.cleanCaptionLine('こんにちは>>おはよう', 'ja'), 'こんにちはおはよう');
    assert.equal(DOM.cleanCaptionLine('Hello >>', 'en'), 'Hello');
    assert.equal(DOM.cleanCaptionLine('>>', 'en'), '');
    assert.equal(DOM.cleanCaptionLine('   >>>   ', 'en'), '');
    assert.equal(DOM.cleanCaptionLine('>> >> Hello >>', 'en'), 'Hello');
    assert.equal(DOM.cleanCaptionLine('a > b', 'en'), 'a > b');
    assert.equal(DOM.cleanCaptionLine('>> 今日 は 良い 天気', 'ja'), '今日は良い天気');
    assert.equal(DOM.cleanCaptionLine('コーヒー は おいしい', 'ja'), 'コーヒーはおいしい');
    assert.equal(DOM.cleanCaptionLine('「猫」 が 好き', 'ja'), '「猫」が好き');

    assert.equal(DOM.normalizeQuery('>> Hello >> world >>>', 'en'), 'Hello world');
    assert.equal(DOM.normalizeQuery('>>', 'en'), '');
    assert.equal(DOM.hasWordChar('Hello'), true);
    assert.equal(DOM.hasWordChar('2026'), true);
    assert.equal(DOM.hasWordChar('猫'), true);
    assert.equal(DOM.hasWordChar('>>'), false);
    assert.equal(DOM.hasWordChar('... — ?!'), false);
  });

  it('snaps selections to .ywc-w tokens, trimming leading >> and trailing punctuation while keeping internal punctuation', () => {
    const hl = makeSpan('ywc-hl-layer', '');
    const lead = makeText('>> ');
    const w1 = makeSpan('ywc-w', 'Hello');
    const mid = makeText(', ');
    const w2 = makeSpan('ywc-w', 'world');
    const trail = makeText('."');

    // Drag across ">> Hello, world.""
    const m1 = makeSelectionMock([hl, lead, w1, mid, w2, trail], lead, 0, trail, 2);
    assert.equal(DOM.snapSelectionToTokens(m1.box, m1.sel), true);
    assert.deepEqual(m1.getSnapped(), { box: m1.box, s: 2, box2: m1.box, e: 5 });

    // Drag across ONLY ">> " — must return false and not expand onto w1
    const m2 = makeSelectionMock([hl, lead, w1, mid, w2, trail], lead, 0, lead, 3);
    assert.equal(DOM.snapSelectionToTokens(m2.box, m2.sel), false);
    assert.equal(m2.getSnapped(), null);

    // Drag across ONLY trailing punctuation '."' — must return false
    const m3 = makeSelectionMock([hl, lead, w1, mid, w2, trail], trail, 0, trail, 2);
    assert.equal(DOM.snapSelectionToTokens(m3.box, m3.sel), false);
    assert.equal(m3.getSnapped(), null);

    // Over-drag: starts inside w2 and releases slightly outside box -> clamps to end of box cleanly
    const outsideNode = makeText('outside');
    const m4 = makeSelectionMock([hl, lead, w1, mid, w2, trail], w2.childNodes[0], 0, outsideNode, 3);
    assert.equal(DOM.snapSelectionToTokens(m4.box, m4.sel), true);
    assert.deepEqual(m4.getSnapped(), { box: m4.box, s: 4, box2: m4.box, e: 5 });

    // Both endpoints outside box -> must return false
    const m5 = makeSelectionMock([hl, lead, w1, mid, w2, trail], outsideNode, 0, outsideNode, 5);
    assert.equal(DOM.snapSelectionToTokens(m5.box, m5.sel), false);
    assert.equal(m5.getSnapped(), null);

    // Centralized provider language mappings
    assert.equal(getProviderLang('zh', 'google'), 'zh-CN');
    assert.equal(getProviderLang('zh', 'googleTts'), 'zh-CN');
    assert.equal(getProviderLang('zh', 'edge'), 'zh-Hans');
    assert.equal(getProviderLang('zh', 'deepl', 'target'), 'ZH-HANS');
    assert.equal(getProviderLang('zh', 'deepl', 'source'), 'ZH');
    assert.equal(getProviderLang('pt', 'deepl', 'target'), 'PT-PT');
    assert.equal(getProviderLang('en', 'deepl', 'target'), 'EN-US');
  });

  it('highlights context with word boundaries for spaced languages, substring for ja/zh, and Turkish locale case', () => {
    assert.equal(DOM.formatAnkiContext('This is an island', 'is', 'en'), 'This <b>is</b> an island');
    assert.equal(DOM.formatAnkiContext("C'est bon, c'est vrai!", "c'est", 'fr'), "<b>C&#039;est</b> bon, <b>c&#039;est</b> vrai!");
    assert.equal(DOM.formatAnkiContext('今日は猫が好きです', '猫', 'ja'), '今日は<b>猫</b>が好きです');
    assert.equal(DOM.formatAnkiContext('我们学习架构', '学习', 'zh'), '我们<b>学习</b>架构');
    assert.equal(DOM.formatAnkiContext('İstanbul çok güzel', 'istanbul', 'tr'), '<b>İstanbul</b> çok güzel');
    assert.equal(DOM.formatAnkiContext('IŞIK açıldı', 'ışık', 'tr'), '<b>IŞIK</b> açıldı');
    // Length-changing characters elsewhere in the sentence (e.g. ẞ or emoji surrogate pairs) must not break Turkish case matching
    assert.equal(DOM.formatAnkiContext('🎉 İstanbul ve STRAẞE IŞIK', 'ışık', 'tr'), '🎉 İstanbul ve STRAẞE <b>IŞIK</b>');
    assert.equal(DOM.formatAnkiContext('Un cafe\u0301 chaud', 'café', 'fr'), 'Un <b>café</b> chaud');

    // Verify DOM.safeHighlight produces matching <b> and text nodes
    const savedDoc = globalThis.document;
    try {
      const nodes = [];
      globalThis.document = {
        createElement: tag => ({ tagName: tag.toUpperCase(), className: '', textContent: '' }),
        createTextNode: t => ({ nodeType: 3, textContent: t }),
      };
      const container = {
        set textContent(v) { if (v === '') nodes.length = 0; },
        appendChild: n => nodes.push(n),
      };
      DOM.safeHighlight(container, 'This is an island', 'is', 'en');
      assert.deepEqual(
        nodes.map(n => (n.tagName === 'B' ? `<b>${n.textContent}</b>` : n.textContent)),
        ['This ', '<b>is</b>', ' an island']
      );

      DOM.safeHighlight(container, 'İstanbul ve IŞIK', 'istanbul', 'tr');
      assert.deepEqual(
        nodes.map(n => (n.tagName === 'B' ? `<b>${n.textContent}</b>` : n.textContent)),
        ['<b>İstanbul</b>', ' ve IŞIK']
      );
    } finally {
      if (savedDoc === undefined) delete globalThis.document;
      else globalThis.document = savedDoc;
    }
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

  it('provides POS_MAP coverage across all 14 languages without duplicate object keys', () => {
    const samplesByLang = {
      en: ['noun', 'verb', 'adjective', 'adverb'],
      ru: ['существительное', 'глагол', 'прилагательное', 'наречие'],
      es: ['sustantivo', 'verbo', 'adjetivo', 'adverbio'],
      de: ['substantiv', 'verb', 'adjektiv', 'zahlwort'],
      fr: ['nom', 'verbe', 'adjectif', 'adverbe'],
      it: ['sostantivo', 'nome', 'verbo', 'pronome', 'preposizione', 'articolo', 'numerale'],
      pt: ['substantivo', 'nome', 'verbo', 'preposição', 'conjunção', 'artigo', 'numeral'],
      pl: ['rzeczownik', 'czasownik', 'przymiotnik', 'przysłówek', 'zaimek', 'przyimek', 'spójnik', 'wykrzyknik', 'rodzajnik', 'liczebnik'],
      uk: ['іменник', 'дієслово', 'прикметник', 'прислівник', 'займенник', 'прийменник', 'сполучник', 'вигук', 'артикль', 'числівник'],
      nl: ['zelfstandig naamwoord', 'werkwoord', 'bijvoeglijk naamwoord', 'bijwoord', 'voornaamwoord', 'voorzetsel', 'voegwoord', 'tussenwerpsel', 'lidwoord', 'telwoord'],
      tr: ['isim', 'ad', 'fiil', 'eylem', 'sıfat', 'zarf', 'belirteç', 'zamir', 'adıl', 'edat', 'ilgeç', 'bağlaç', 'ünlem', 'sayı', 'tanımlık'],
      ja: ['名詞', '動詞', '形容詞', '副詞'],
      zh: ['名词', '动词', '形容词', '副词'],
      ko: ['명사', '동사', '형용사', '부사'],
    };

    for (const [lang, terms] of Object.entries(samplesByLang)) {
      for (const term of terms) {
        const key = POS_MAP[term];
        assert.ok(key, `Missing POS_MAP entry "${term}" for ${lang}`);
        assert.ok(Object.hasOwn(I18n.locales.en, key), `POS_MAP value "${key}" missing from locale en`);
      }
    }

    // Ensure no duplicate literal keys exist inside POS_MAP definition in constants.js
    const constantsSrc = fs.readFileSync(path.join(ROOT, 'src', 'config', 'constants.js'), 'utf8');
    const posBlockMatch = constantsSrc.match(/export const POS_MAP = \{([\s\S]*?)\n\};/);
    assert.ok(posBlockMatch);
    const seenKeys = new Set();
    for (const m of posBlockMatch[1].matchAll(/'([^']+)'\s*:/g)) {
      assert.equal(seenKeys.has(m[1]), false, `Duplicate key "${m[1]}" in POS_MAP`);
      seenKeys.add(m[1]);
    }
  });

  it('keeps 100% key parity across all 5 locales and blocks prototype keys', () => {
    const enKeys = Object.keys(I18n.locales.en).sort();
    for (const lang of UI_LANGS) {
      assert.deepEqual(Object.keys(I18n.locales[lang]).sort(), enKeys, `Locale mismatch for ${lang}`);
    }
    I18n.init('constructor');
    assert.equal(I18n.currentLang, 'en');
    assert.equal(I18n.t('constructor'), 'constructor');

    // Verify zero unused i18n keys across src/ and extension/src/
    const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (
      e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]
    ));
    const codeFiles = [
      ...walk(path.join(ROOT, 'src')),
      ...walk(path.join(ROOT, 'extension', 'src')),
    ].filter(f => !f.includes(`${path.sep}i18n${path.sep}`));
    const allCode = codeFiles.map(f => fs.readFileSync(f, 'utf8')).join('\n');
    const unused = enKeys.filter(k => !allCode.includes(k));
    assert.deepEqual(unused, [], `Unused i18n keys detected: ${unused.join(', ')}`);
  });
});
