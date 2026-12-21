import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG } from '../src/config/constants.js';
import { HttpClient, HttpError } from '../src/services/http-client.js';
import { TranslationManager } from '../src/services/providers.js';

describe('HttpClient & TranslationManager', () => {
  it('enforces anonymous: true and falls back across providers cleanly', async () => {
    const calls = [];
    const client = new HttpClient(opts => {
      calls.push(opts);
      assert.equal(opts.anonymous, true);
      if (opts.url.includes('translate.googleapis.com')) {
        queueMicrotask(() => opts.onload({ status: 429, responseText: '' }));
      } else if (opts.url.includes('edge.microsoft.com/translate/auth')) {
        queueMicrotask(() => opts.onload({ status: 200, responseText: 'jwt-token-123' }));
      } else if (opts.url.includes('api-edge.cognitive.microsofttranslator.com')) {
        assert.ok(opts.url.includes('from=zh-Hans&to=en'));
        queueMicrotask(() => opts.onload({
          status: 200,
          responseText: JSON.stringify([{ translations: [{ text: 'hello' }] }]),
        }));
      }
      return { abort() {} };
    });

    const tm = new TranslationManager(client, k => k);
    const progress = [];
    const res = await tm.translate('你好', { ...DEFAULT_CONFIG, studyLang: 'zh', nativeLang: 'en' }, {
      onProgress: p => progress.push(p.id),
    });

    assert.equal(res.providerId, 'edge');
    assert.equal(res.main, 'hello');
    assert.deepEqual(progress, ['google', 'edge']);
    assert.equal(calls.length, 3);
  });

  it('aborts in-flight HTTP requests immediately on AbortSignal without falling back or setting cooldown', async () => {
    let abortedHandle = false;
    const calledUrls = [];

    const client = new HttpClient(opts => {
      calledUrls.push(opts.url);
      // Never resolves on its own; waits for abort()
      return {
        abort() { abortedHandle = true; },
      };
    });

    const tm = new TranslationManager(client, k => k);
    const ac = new AbortController();
    const promise = tm.translate('test', {
      ...DEFAULT_CONFIG,
      studyLang: 'en',
      nativeLang: 'ru',
      deeplKey: '12345678-aaaa-bbbb-cccc-1234567890ab:fx',
    }, { signal: ac.signal });

    ac.abort();

    await assert.rejects(promise, err => err instanceof HttpError && err.code === 'aborted');
    assert.equal(abortedHandle, true);
    // Only the first provider (Google) was contacted; DeepL and MyMemory were NEVER touched!
    assert.equal(calledUrls.length, 1);
    assert.equal(tm.getProvider('google').cooldownUntil, 0);
  });

  it('clears cached Edge bearer token on HTTP 401/403', async () => {
    let authFetches = 0;
    const client = new HttpClient(opts => {
      if (opts.url.includes('edge.microsoft.com/translate/auth')) {
        authFetches++;
        queueMicrotask(() => opts.onload({ status: 200, responseText: `tok-${authFetches}` }));
      } else if (opts.url.includes('cognitive.microsofttranslator.com')) {
        queueMicrotask(() => opts.onload({ status: 401, responseText: '' }));
      }
      return { abort() {} };
    });

    const tm = new TranslationManager(client, k => k);
    const edge = tm.getProvider('edge');
    await assert.rejects(edge.translate('hi', { ...DEFAULT_CONFIG, studyLang: 'en', nativeLang: 'ru' }));
    assert.equal(edge.token.val, '');
    assert.equal(edge.token.exp, 0);
  });

  it('routes DeepL Free (:fx) vs Pro keys and normalizes EN/PT/ZH target languages', async () => {
    const requests = [];
    const client = new HttpClient(opts => {
      requests.push(opts);
      queueMicrotask(() => opts.onload({
        status: 200,
        responseText: JSON.stringify({ translations: [{ text: 'ok' }] }),
      }));
      return { abort() {} };
    });

    const tm = new TranslationManager(client, k => k);
    const deepl = tm.getProvider('deepl');
    await deepl.translate('hello', { ...DEFAULT_CONFIG, studyLang: 'en', nativeLang: 'zh', deeplKey: 'abc-123:fx' });
    await deepl.translate('hola', { ...DEFAULT_CONFIG, studyLang: 'es', nativeLang: 'en', deeplKey: 'pro-key-999' });

    assert.equal(requests[0].url, 'https://api-free.deepl.com/v2/translate');
    assert.ok(requests[0].data.includes('target_lang=ZH-HANS'));
    assert.equal(requests[1].url, 'https://api.deepl.com/v2/translate');
    assert.ok(requests[1].data.includes('target_lang=EN-US'));
  });

  it('handles MyMemory HTTP 200 error payloads and quota warnings cleanly', async () => {
    let mode = 'statusError';
    const client = new HttpClient(opts => {
      queueMicrotask(() => {
        if (mode === 'statusError') {
          opts.onload({ status: 200, responseText: JSON.stringify({ responseStatus: 403, responseDetails: 'INVALID LANGUAGE' }) });
        } else if (mode === 'quotaFlag') {
          opts.onload({ status: 200, responseText: JSON.stringify({ responseStatus: 200, quotaFinished: true, responseData: { translatedText: 'x' } }) });
        } else if (mode === 'quotaBanner') {
          opts.onload({ status: 200, responseText: JSON.stringify({ responseStatus: 200, responseData: { translatedText: 'MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS' } }) });
        } else {
          opts.onload({ status: 200, responseText: JSON.stringify({ responseStatus: 200, responseData: { translatedText: 'мир' } }) });
        }
      });
      return { abort() {} };
    });

    const tm = new TranslationManager(client, k => k);
    const mm = tm.getProvider('mymemory');
    const cfg = { ...DEFAULT_CONFIG, studyLang: 'en', nativeLang: 'ru' };

    await assert.rejects(mm.translate('world', cfg), /INVALID LANGUAGE/);
    mode = 'quotaFlag';
    await assert.rejects(mm.translate('world', cfg), /err_quota/);
    mode = 'quotaBanner';
    await assert.rejects(mm.translate('world', cfg), /err_quota/);
    mode = 'ok';
    const ok = await mm.translate('world', cfg);
    assert.equal(ok.main, 'мир');
  });

  it('maps zh to zh-CN in Google and MyMemory and joins multi-sentence transliterations with spaces', async () => {
    const urls = [];
    const client = new HttpClient(opts => {
      urls.push(opts.url);
      queueMicrotask(() => {
        if (opts.url.includes('translate.googleapis.com')) {
          opts.onload({
            status: 200,
            responseText: JSON.stringify({
              sentences: [
                { trans: 'Привет. ' },
                { trans: 'Как дела?' },
                { src_translit: 'Nǐ hǎo.' },
                { src_translit: 'Nǐ hǎo ma?' },
              ],
            }),
          });
        } else {
          opts.onload({
            status: 200,
            responseText: JSON.stringify({ responseStatus: 200, responseData: { translatedText: 'Привет' } }),
          });
        }
      });
      return { abort() {} };
    });

    const tm = new TranslationManager(client, k => k);
    const cfg = { ...DEFAULT_CONFIG, studyLang: 'zh', nativeLang: 'ru' };
    const gRes = await tm.getProvider('google').translate('你好。你好吗？', cfg);
    assert.equal(gRes.translitSrc, 'Nǐ hǎo. Nǐ hǎo ma?');
    assert.ok(urls[0].includes('sl=zh-CN&tl=ru'));

    await tm.getProvider('mymemory').translate('你好', cfg);
    assert.ok(urls[1].includes('langpair=zh-CN|ru'));
  });

  it('handles MyMemory string "200"/"403" status, Edge token validation & cached-token 401 retry, and cooldown reset', async () => {
    let mmStatus = '200';
    const mmClient = new HttpClient(opts => {
      queueMicrotask(() => opts.onload({
        status: 200,
        responseText: JSON.stringify({ responseStatus: mmStatus, responseDetails: 'ERR', responseData: { translatedText: 'привет' } }),
      }));
      return { abort() {} };
    });
    const mmTm = new TranslationManager(mmClient, k => k);
    const okRes = await mmTm.getProvider('mymemory').translate('hello', { ...DEFAULT_CONFIG, studyLang: 'en', nativeLang: 'ru' });
    assert.equal(okRes.main, 'привет');
    mmStatus = '403';
    await assert.rejects(mmTm.getProvider('mymemory').translate('hello', { ...DEFAULT_CONFIG, studyLang: 'en', nativeLang: 'ru' }), /ERR/);

    // Edge rejects HTML error page as token, and retries once when a previously cached token gets 401
    let authReply = '<html>blocked</html>';
    let translateCalls = 0;
    const edgeClient = new HttpClient(opts => {
      if (opts.url.includes('edge.microsoft.com/translate/auth')) {
        queueMicrotask(() => opts.onload({ status: 200, responseText: authReply }));
      } else {
        translateCalls++;
        if (translateCalls === 1) {
          queueMicrotask(() => opts.onload({ status: 401, responseText: '' }));
        } else {
          queueMicrotask(() => opts.onload({ status: 200, responseText: JSON.stringify([{ translations: [{ text: 'мир' }] }]) }));
        }
      }
      return { abort() {} };
    });
    const edgeTm = new TranslationManager(edgeClient, k => k);
    const edge = edgeTm.getProvider('edge');
    await assert.rejects(edge.translate('world', { ...DEFAULT_CONFIG, studyLang: 'en', nativeLang: 'ru' }), /err_ms_token/);
    assert.equal(edge.token.val, '');

    // Seed a cached token -> first request 401s -> automatically refreshes token and succeeds on retry
    authReply = 'fresh.jwt.token-2';
    edge.token = { val: 'stale.jwt.token-1', exp: Date.now() + 60_000 };
    const retried = await edge.translate('world', { ...DEFAULT_CONFIG, studyLang: 'en', nativeLang: 'ru' });
    assert.equal(retried.main, 'мир');
    assert.equal(edge.token.val, 'fresh.jwt.token-2');
    assert.equal(translateCalls, 2);

    // resetProviderCooldown clears DeepL cooldown immediately
    const deepl = edgeTm.getProvider('deepl');
    deepl.setCooldown(30_000);
    assert.equal(deepl.isAvailable({ ...DEFAULT_CONFIG, deeplKey: 'abc-123:fx' }), false);
    edgeTm.resetProviderCooldown('deepl');
    assert.equal(deepl.isAvailable({ ...DEFAULT_CONFIG, deeplKey: 'abc-123:fx' }), true);

    // resetAllCooldowns clears all providers
    edgeTm.getProvider('google').setCooldown(30_000);
    edgeTm.getProvider('mymemory').setCooldown(30_000);
    edgeTm.resetAllCooldowns();
    assert.equal(edgeTm.getProvider('google').isAvailable(DEFAULT_CONFIG), true);
    assert.equal(edgeTm.getProvider('mymemory').isAvailable(DEFAULT_CONFIG), true);
  });

  it('returns clean localized errors on HTML-200 / null JSON responses and cleans up AbortSignal on sync transport throw', async () => {
    const htmlClient = new HttpClient(opts => {
      queueMicrotask(() => opts.onload({ status: 200, responseText: '<html>Captcha</html>' }));
      return { abort() {} };
    });
    const htmlTm = new TranslationManager(htmlClient, k => k);
    await assert.rejects(
      htmlTm.translate('hello', { ...DEFAULT_CONFIG, providerOrder: ['google'] }),
      err => err.message.includes('Google: err_empty') && !err.message.includes('Unexpected token')
    );

    const nullClient = new HttpClient(opts => {
      queueMicrotask(() => opts.onload({ status: 200, responseText: 'null' }));
      return { abort() {} };
    });
    const nullTm = new TranslationManager(nullClient, k => k);
    await assert.rejects(
      nullTm.translate('hello', { ...DEFAULT_CONFIG, providerOrder: ['google'] }),
      err => err.message.includes('Google: err_empty') && !err.message.includes('Cannot read properties')
    );

    // Sync transport throw must remove abort listener cleanly and reject with HttpError('network')
    let removedAbortListener = false;
    const fakeSignal = {
      aborted: false,
      addEventListener() {},
      removeEventListener(type) { if (type === 'abort') removedAbortListener = true; },
    };
    const throwingClient = new HttpClient(() => { throw new Error('boom'); });
    await assert.rejects(
      throwingClient.request({ url: 'https://translate.googleapis.com/translate_a/single' }, fakeSignal),
      err => err instanceof HttpError && err.code === 'network'
    );
    assert.equal(removedAbortListener, true);
  });
});
