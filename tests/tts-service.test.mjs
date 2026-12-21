import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { HttpClient } from '../src/services/http-client.js';
import { TtsService } from '../src/services/tts-service.js';

function makeBuffer(headerBytes, totalLen = 256) {
  const buf = new ArrayBuffer(totalLen);
  const view = new Uint8Array(buf);
  headerBytes.forEach((b, i) => { view[i] = b; });
  return buf;
}

describe('TtsService', () => {
  it('validates MP3 ID3 and MPEG frame sync signatures and rejects non-MP3 payloads', async () => {
    let payload = makeBuffer([0x49, 0x44, 0x33]); // ID3
    const client = new HttpClient(opts => {
      assert.equal(opts.anonymous, true);
      assert.equal(opts.headers.Referer, 'https://translate.google.com/');
      queueMicrotask(() => opts.onload({ status: 200, response: payload }));
      return { abort() {} };
    });

    const tts = new TtsService(client);
    const id3Res = await tts.fetchGoogleTts('hello', 'en');
    assert.equal(id3Res.byteLength, 256);

    payload = makeBuffer([0xFF, 0xFB, 0x90]); // MPEG frame sync
    const mpegRes = await tts.fetchGoogleTts('你好', 'zh');
    assert.equal(mpegRes.byteLength, 256);

    payload = makeBuffer([0x3C, 0x68, 0x74]); // "<ht" HTML error page
    await assert.rejects(tts.fetchGoogleTts('fail', 'en'), /invalid payload/);
  });

  it('aborts in-flight Google TTS HTTP request when stop() is called', async () => {
    let aborted = false;
    const client = new HttpClient(() => ({
      abort() { aborted = true; },
    }));

    const savedSpeech = globalThis.speechSynthesis;
    globalThis.speechSynthesis = { cancel() {}, speak() {} };
    try {
      const tts = new TtsService(client);
      const speakPromise = tts.speak('testing', 'en', ['google', 'os']);
      tts.stop();
      await speakPromise;
      assert.equal(aborted, true);
    } finally {
      if (savedSpeech === undefined) delete globalThis.speechSynthesis;
      else globalThis.speechSynthesis = savedSpeech;
    }
  });

  it('falls back to system speechSynthesis on network error and clears Blob cache cleanly', async () => {
    const client = new HttpClient(opts => {
      queueMicrotask(() => opts.onerror());
      return { abort() {} };
    });

    const spoken = [];
    const revoked = [];
    const savedSpeech = globalThis.speechSynthesis;
    const savedUtter = globalThis.SpeechSynthesisUtterance;
    const savedRevoke = URL.revokeObjectURL;

    globalThis.speechSynthesis = { cancel() {}, speak: u => spoken.push(u) };
    globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; this.lang = ''; } };
    URL.revokeObjectURL = u => revoked.push(u);

    try {
      const tts = new TtsService(client);
      await tts.speak('bonjour', 'fr', ['google', 'os']);
      assert.equal(spoken.length, 1);
      assert.equal(spoken[0].text, 'bonjour');
      assert.equal(spoken[0].lang, 'fr-FR');

      tts.cache.set('en|a', 'blob:mock-1');
      tts.cache.set('en|b', 'blob:mock-2');
      tts.clearCache();
      assert.equal(tts.cache.size, 0);
      assert.deepEqual(revoked, ['blob:mock-1', 'blob:mock-2']);
    } finally {
      if (savedSpeech === undefined) delete globalThis.speechSynthesis;
      else globalThis.speechSynthesis = savedSpeech;
      if (savedUtter === undefined) delete globalThis.SpeechSynthesisUtterance;
      else globalThis.SpeechSynthesisUtterance = savedUtter;
      URL.revokeObjectURL = savedRevoke;
    }
  });

  it('falls back from OS speech to Google TTS when OS speech throws, and avoids re-fetching when cached play fails', async () => {
    let fetchCount = 0;
    const mp3 = makeBuffer([0x49, 0x44, 0x33]);
    const client = new HttpClient(opts => {
      fetchCount++;
      queueMicrotask(() => opts.onload({ status: 200, response: mp3 }));
      return { abort() {} };
    });

    const savedSpeech = globalThis.speechSynthesis;
    const savedUtter = globalThis.SpeechSynthesisUtterance;
    const savedAudio = globalThis.Audio;
    const savedCreateObj = URL.createObjectURL;
    const savedRevoke = URL.revokeObjectURL;

    let audioShouldFail = false;
    let playedUrls = [];
    let osSpoken = [];

    globalThis.speechSynthesis = {
      cancel() {},
      speak: u => {
        if (!audioShouldFail) throw new Error('OS speech unavailable');
        osSpoken.push(u.text);
      },
    };
    globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; this.lang = ''; } };
    globalThis.Audio = class {
      constructor(url) { this.url = url; }
      pause() {}
      play() {
        playedUrls.push(this.url);
        return audioShouldFail ? Promise.reject(new Error('Autoplay blocked')) : Promise.resolve();
      }
    };
    URL.createObjectURL = () => 'blob:mock-google-mp3';
    URL.revokeObjectURL = () => {};

    try {
      const tts = new TtsService(client);
      // OS primary throws -> must fall back to Google TTS
      await tts.speak('hello', 'en', ['os', 'google']);
      assert.equal(fetchCount, 1);
      assert.deepEqual(playedUrls, ['blob:mock-google-mp3']);

      // Cached Google audio fails to play -> must NOT re-fetch from Google, falls back to OS
      audioShouldFail = true;
      await tts.speak('hello', 'en', ['google', 'os']);
      assert.equal(fetchCount, 1);
      assert.deepEqual(osSpoken, ['hello']);
      tts.clearCache();
    } finally {
      if (savedSpeech === undefined) delete globalThis.speechSynthesis;
      else globalThis.speechSynthesis = savedSpeech;
      if (savedUtter === undefined) delete globalThis.SpeechSynthesisUtterance;
      else globalThis.SpeechSynthesisUtterance = savedUtter;
      if (savedAudio === undefined) delete globalThis.Audio;
      else globalThis.Audio = savedAudio;
      URL.createObjectURL = savedCreateObj;
      URL.revokeObjectURL = savedRevoke;
    }
  });

  it('falls back to Google TTS on async OS SpeechSynthesisUtterance.onerror and aborts fallback on stop()', async () => {
    let fallbackFetchStarted = false;
    let fallbackFetchAborted = false;
    const client = new HttpClient(() => {
      fallbackFetchStarted = true;
      return { abort() { fallbackFetchAborted = true; } };
    });

    const savedSpeech = globalThis.speechSynthesis;
    const savedUtter = globalThis.SpeechSynthesisUtterance;
    let lastUtterance = null;
    globalThis.speechSynthesis = {
      speaking: false,
      pending: false,
      cancel() {},
      speak: u => { lastUtterance = u; },
    };
    globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; this.lang = ''; } };

    try {
      const tts = new TtsService(client);
      await tts.speak('bonjour', 'fr', ['os', 'google']);
      assert.ok(lastUtterance && typeof lastUtterance.onerror === 'function');
      assert.equal(fallbackFetchStarted, false);

      // Simulate async OS TTS failure before utterance started
      lastUtterance.onerror({ error: 'synthesis-failed' });
      assert.equal(fallbackFetchStarted, true);

      // Calling stop() must abort the async fallback HTTP fetch
      tts.stop();
      assert.equal(fallbackFetchAborted, true);
    } finally {
      if (savedSpeech === undefined) delete globalThis.speechSynthesis;
      else globalThis.speechSynthesis = savedSpeech;
      if (savedUtter === undefined) delete globalThis.SpeechSynthesisUtterance;
      else globalThis.SpeechSynthesisUtterance = savedUtter;
    }
  });
});
