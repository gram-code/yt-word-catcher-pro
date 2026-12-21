import { LANGUAGES, TTS_ENGINE_IDS, getProviderLang } from '../config/constants.js';

export class TtsService {
  constructor(httpClient) {
    this.http = httpClient;
    this.cache = new Map();
    this.CACHE_MAX = 30;
    this.currentAudio = null;
    this.activeReqId = 0;
    this._fetchAc = null;
    this._osDelayTimer = null;
    this._revokeTimers = new Set();
    // Pluggable strategy table keyed by engine id (matches TTS_ENGINES).
    this.engines = {
      google: (clean, lang, ctx) => this._speakGoogle(clean, lang, ctx),
      os: (clean, lang, ctx) => this._speakOsWithFallback(clean, lang, ctx),
    };
  }

  stop() {
    this.activeReqId++;
    if (this._osDelayTimer) {
      clearTimeout(this._osDelayTimer);
      this._osDelayTimer = null;
    }
    if (this._fetchAc) {
      this._fetchAc.abort();
      this._fetchAc = null;
    }
    if (this.currentAudio) {
      try { this.currentAudio.pause(); } catch {}
      this.currentAudio = null;
    }
    let cancelledOs = false;
    try {
      if (typeof speechSynthesis !== 'undefined') {
        const active = speechSynthesis.speaking === undefined
          ? true
          : Boolean(speechSynthesis.speaking || speechSynthesis.pending);
        if (active) {
          speechSynthesis.cancel();
          cancelledOs = Boolean(speechSynthesis.speaking || speechSynthesis.pending);
        }
      }
    } catch {}
    return cancelledOs;
  }

  clearCache() {
    this.stop();
    for (const timer of this._revokeTimers) {
      clearTimeout(timer);
    }
    this._revokeTimers.clear();
    for (const url of this.cache.values()) {
      if (url) {
        try { URL.revokeObjectURL(url); } catch {}
      }
    }
    this.cache.clear();
  }

  _scheduleRevoke(url) {
    if (!url) return;
    const timer = setTimeout(() => {
      this._revokeTimers.delete(timer);
      try { URL.revokeObjectURL(url); } catch {}
    }, 5000);
    this._revokeTimers.add(timer);
  }

  async _speakGoogle(clean, lang, { key, reqId, signal }) {
    if (this.cache.has(key)) {
      return await this.playUrl(this.cache.get(key), reqId);
    }
    if (clean.length > 200) return false;
    try {
      const buf = await this.fetchGoogleTts(clean, lang, signal);
      if (reqId !== this.activeReqId) return true;
      const url = URL.createObjectURL(new Blob([buf], { type: 'audio/mpeg' }));
      this.remember(key, url);
      return await this.playUrl(url, reqId);
    } catch {
      return false;
    }
  }

  async _speakOsWithFallback(clean, lang, { key, reqId, signal, cancelledOs, remainingIds }) {
    // Avoid Chromium's synchronous cancel() + speak() utterance drop bug when
    // an active OS utterance was just cancelled.
    if (cancelledOs) {
      await new Promise(resolve => {
        this._osDelayTimer = setTimeout(() => {
          this._osDelayTimer = null;
          resolve();
        }, 25);
      });
      if (reqId !== this.activeReqId) return true;
    }

    const triggerFallback = () => {
      if (reqId !== this.activeReqId || !remainingIds.length) return;
      const fbAc = new AbortController();
      this._fetchAc = fbAc;
      (async () => {
        try {
          for (const nextId of remainingIds) {
            if (reqId !== this.activeReqId) return;
            const nextEngine = Object.hasOwn(this.engines, nextId) ? this.engines[nextId] : null;
            if (!nextEngine) continue;
            const ok = await nextEngine(clean, lang, {
              key, reqId, signal: fbAc.signal, cancelledOs: false, remainingIds: [],
            });
            if (ok || reqId !== this.activeReqId) return;
          }
        } finally {
          if (this._fetchAc === fbAc) this._fetchAc = null;
        }
      })().catch(() => {});
    };

    return this.speakOs(clean, lang, { onAsyncError: triggerFallback });
  }

  async speak(text, lang, order) {
    const clean = String(text || '').trim();
    if (!clean) return;
    const cancelledOs = this.stop();
    const key = `${lang}|${clean}`;
    const seq = Array.isArray(order) && order.length ? order : TTS_ENGINE_IDS;
    const reqId = ++this.activeReqId;
    const ac = new AbortController();
    this._fetchAc = ac;

    try {
      for (let i = 0; i < seq.length; i++) {
        const id = seq[i];
        if (reqId !== this.activeReqId) return;
        const engine = Object.hasOwn(this.engines, id) ? this.engines[id] : null;
        if (!engine) continue;
        const ok = await engine(clean, lang, {
          key,
          reqId,
          signal: ac.signal,
          cancelledOs,
          remainingIds: seq.slice(i + 1),
        });
        if (ok || reqId !== this.activeReqId) return;
      }
      if (reqId === this.activeReqId && !seq.includes('os')) {
        this.speakOs(clean, lang);
      }
    } finally {
      if (this._fetchAc === ac) this._fetchAc = null;
    }
  }

  remember(key, url) {
    if (this.cache.has(key)) {
      const oldUrl = this.cache.get(key);
      this._scheduleRevoke(oldUrl);
    }
    if (this.cache.size >= this.CACHE_MAX) {
      const oldestKey = this.cache.keys().next().value;
      const oldestUrl = this.cache.get(oldestKey);
      this.cache.delete(oldestKey);
      this._scheduleRevoke(oldestUrl);
    }
    this.cache.set(key, url);
  }

  async fetchGoogleTts(text, lang, signal = null) {
    const ttsLang = getProviderLang(lang, 'googleTts', 'source');
    const res = await this.http.request({
      method: 'GET',
      url: `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(ttsLang)}&q=${encodeURIComponent(text)}`,
      headers: { 'Referer': 'https://translate.google.com/' },
      responseType: 'arraybuffer',
      timeout: 5000,
    }, signal);
    // Verify MP3 magic bytes (ID3 header or MPEG frame sync) instead of trusting Content-Type.
    const isMp3 = res.response && res.response.byteLength > 128 && (() => {
      const b = new Uint8Array(res.response, 0, 3);
      return (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) || (b[0] === 0xFF && (b[1] & 0xE0) === 0xE0);
    })();
    if (!isMp3) throw new Error(`TTS invalid payload (status ${res.status})`);
    return res.response;
  }

  playUrl(url, reqId) {
    return new Promise(resolve => {
      if (reqId !== this.activeReqId) { resolve(false); return; }
      const audio = new Audio(url);
      this.currentAudio = audio;

      let settled = false;
      const done = ok => {
        if (settled) return;
        settled = true;
        audio.onerror = null;
        if (!ok && this.currentAudio === audio) this.currentAudio = null;
        resolve(ok && reqId === this.activeReqId);
      };

      audio.onended = () => {
        if (this.currentAudio === audio) this.currentAudio = null;
      };
      audio.onerror = () => done(false);
      audio.play().then(() => done(true)).catch(() => done(false));
    });
  }

  speakOs(text, lang, { onAsyncError = null } = {}) {
    try {
      if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') {
        return false;
      }
      const u = new SpeechSynthesisUtterance(text);
      const data = Object.hasOwn(LANGUAGES, lang) ? LANGUAGES[lang] : null;
      u.lang = data ? data.tts : lang;
      if (typeof onAsyncError === 'function') {
        let started = false;
        let errored = false;
        u.onstart = () => { started = true; };
        u.onerror = ev => {
          if (started || errored) return;
          const code = ev?.error || '';
          if (code === 'canceled' || code === 'interrupted') return;
          errored = true;
          onAsyncError();
        };
      }
      speechSynthesis.speak(u);
      return true;
    } catch (e) {
      console.warn('[YWC] Native speech error:', e);
      return false;
    }
  }
}
