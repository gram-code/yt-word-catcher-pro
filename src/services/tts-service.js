import { LANGUAGES } from '../config/constants.js';
import { HttpClient } from './http-client.js';

export class TtsService {
  constructor(httpClient = new HttpClient()) {
    this.http = httpClient;
    this.cache = new Map();
    this.CACHE_MAX = 30;
    this.currentAudio = null;
    this.activeReqId = 0;
    this._fetchAc = null;
  }

  stop() {
    this.activeReqId++;
    if (this._fetchAc) {
      this._fetchAc.abort();
      this._fetchAc = null;
    }
    if (this.currentAudio) {
      try { this.currentAudio.pause(); } catch {}
      this.currentAudio = null;
    }
    try { speechSynthesis.cancel(); } catch {}
  }

  clearCache() {
    this.stop();
    for (const url of this.cache.values()) {
      if (url) {
        try { URL.revokeObjectURL(url); } catch {}
      }
    }
    this.cache.clear();
  }

  async speak(text, lang, order) {
    const clean = String(text || '').trim();
    if (!clean) return;
    this.stop();
    const key = `${lang}|${clean}`;
    const seq = Array.isArray(order) && order.length ? order : ['google', 'os'];
    const reqId = ++this.activeReqId;
    const ac = new AbortController();
    this._fetchAc = ac;

    for (const m of seq) {
      if (reqId !== this.activeReqId) return;
      if (m === 'os') { this.speakOs(clean, lang); return; }
      if (this.cache.has(key)) {
        if (await this.playUrl(this.cache.get(key), reqId)) return;
        if (reqId !== this.activeReqId) return;
      }
      if (clean.length <= 200) {
        try {
          const buf = await this.fetchGoogleTts(clean, lang, ac.signal);
          if (reqId !== this.activeReqId) return;
          const url = URL.createObjectURL(new Blob([buf], { type: 'audio/mpeg' }));
          this.remember(key, url);
          if (await this.playUrl(url, reqId)) return;
        } catch {}
      }
    }
    if (reqId === this.activeReqId) this.speakOs(clean, lang);
  }

  remember(key, url) {
    if (this.cache.has(key)) {
      const oldUrl = this.cache.get(key);
      if (oldUrl) setTimeout(() => URL.revokeObjectURL(oldUrl), 5000);
    }
    if (this.cache.size >= this.CACHE_MAX) {
      const oldestKey = this.cache.keys().next().value;
      const oldestUrl = this.cache.get(oldestKey);
      this.cache.delete(oldestKey);
      if (oldestUrl) setTimeout(() => URL.revokeObjectURL(oldestUrl), 5000);
    }
    this.cache.set(key, url);
  }

  async fetchGoogleTts(text, lang, signal = null) {
    const langData = Object.hasOwn(LANGUAGES, lang) ? LANGUAGES[lang] : null;
    const ttsLang = (langData?.code === 'zh') ? 'zh-CN' : (langData?.code || lang);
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

  speakOs(text, lang) {
    try {
      const u = new SpeechSynthesisUtterance(text);
      const data = Object.hasOwn(LANGUAGES, lang) ? LANGUAGES[lang] : null;
      u.lang = data ? data.tts : lang;
      speechSynthesis.speak(u);
    } catch (e) {
      console.warn('[YWC] Native speech error:', e);
    }
  }
}
