import { DEEPL_STORED_SENTINEL } from '../config/constants.js';
import { I18n } from '../i18n/i18n.js';
import { isConfiguredDeepLKey, isValidDeepLKey } from '../domain/schema.js';
import { HttpError } from './http-client.js';

export class TranslationProvider {
  constructor(id, name, badgeKey, hintKey, needKey = false) {
    this.id = id;
    this.name = name;
    this.badgeKey = badgeKey;
    this.hintKey = hintKey;
    this.needKey = needKey;
    this.cooldownUntil = 0;
  }

  isAvailable(cfg) {
    if (this.needKey && !isConfiguredDeepLKey(cfg.deeplKey)) return false;
    return Date.now() >= this.cooldownUntil;
  }

  setCooldown(ms) { this.cooldownUntil = Date.now() + ms; }
  resetCooldown() { this.cooldownUntil = 0; }
  async translate() { throw new Error('Method translate() must be implemented'); }
}

export class GoogleProvider extends TranslationProvider {
  constructor(http) {
    super('google', 'Google', 'prov_google_badge', 'prov_google_hint');
    this.http = http;
  }

  async translate(text, cfg, signal) {
    const mapLang = code => (code === 'zh' ? 'zh-CN' : code);
    const sl = encodeURIComponent(mapLang(cfg.studyLang));
    const tl = encodeURIComponent(mapLang(cfg.nativeLang));
    const res = await this.http.request({
      method: 'GET',
      url: `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${tl}&dt=t&dt=bd&dt=at&dt=rm&dj=1&q=${encodeURIComponent(text)}`,
    }, signal);
    const data = JSON.parse(res.responseText);
    const main = (data.sentences || []).map(s => s.trans || '').join('').trim();
    const translitSrc = (data.sentences || []).map(s => String(s.src_translit || '').trim()).filter(Boolean).join(' ');
    const alts = [];
    (data.alternative_translations || []).forEach(a => {
      (a.alternative || []).forEach(x => {
        const w = String((x && x.word) || '').trim();
        if (w) alts.push(w);
      });
    });
    const mainLc = main.toLowerCase();
    const altList = [...new Set(alts)].filter(w => w.toLowerCase() !== mainLc).slice(0, 5);
    return {
      main,
      dict: (data.dict || []).slice(0, 3).map(x => ({ pos: x.pos, terms: (x.terms || []).slice(0, 5) })),
      translitSrc,
      alts: altList,
    };
  }
}

export class EdgeProvider extends TranslationProvider {
  constructor(http, t) {
    super('edge', 'MS Bing', 'prov_edge_badge', 'prov_edge_hint');
    this.http = http;
    this.t = t;
    this.token = { val: '', exp: 0 };
  }

  async _fetchToken(signal) {
    const authRes = await this.http.request({ method: 'GET', url: 'https://edge.microsoft.com/translate/auth' }, signal);
    const auth = String(authRes.responseText || '').trim();
    // Reject empty, whitespace/CRLF-bearing, or HTML error responses before caching as a Bearer token.
    if (!auth || auth.length > 4096 || !/^[A-Za-z0-9._~+/=-]+$/.test(auth)) {
      throw new Error(this.t('err_ms_token'));
    }
    this.token = { val: auth, exp: Date.now() + 8 * 60 * 1000 };
    return auth;
  }

  async translate(text, cfg, signal) {
    const mapLang = code => (code === 'zh' ? 'zh-Hans' : code);
    const from = encodeURIComponent(mapLang(cfg.studyLang));
    const to = encodeURIComponent(mapLang(cfg.nativeLang));
    const url = `https://api-edge.cognitive.microsofttranslator.com/translate?api-version=3.0&from=${from}&to=${to}`;
    const body = JSON.stringify([{ Text: text }]);

    let usedCached = Boolean(this.token.val) && Date.now() <= this.token.exp;
    if (!usedCached) {
      await this._fetchToken(signal);
    }

    const doRequest = () => this.http.request({
      method: 'POST',
      url,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.token.val}` },
      data: body,
    }, signal);

    let res;
    try {
      res = await doRequest();
    } catch (err) {
      const isAuthErr = Boolean(err && (err.status === 400 || err.status === 401 || err.status === 403));
      if (isAuthErr) {
        this.token = { val: '', exp: 0 };
        // Retry once with a fresh token if the failure happened on a previously cached token.
        if (usedCached && (err.status === 401 || err.status === 403)) {
          await this._fetchToken(signal);
          try {
            res = await doRequest();
          } catch (retryErr) {
            if (retryErr && (retryErr.status === 400 || retryErr.status === 401 || retryErr.status === 403)) {
              this.token = { val: '', exp: 0 };
            }
            throw retryErr;
          }
        } else {
          throw err;
        }
      } else {
        throw err;
      }
    }
    const data = JSON.parse(res.responseText);
    return { main: (data[0]?.translations?.[0]?.text || '').trim(), dict: [], translitSrc: '', alts: [] };
  }
}

export class DeepLProvider extends TranslationProvider {
  constructor(http, t) {
    super('deepl', 'DeepL', 'prov_deepl_badge', 'prov_deepl_hint', true);
    this.http = http;
    this.t = t;
  }

  async translate(text, cfg, signal) {
    const key = String(cfg.deeplKey || '').trim();
    const useStoredKey = key === DEEPL_STORED_SENTINEL;
    if (!useStoredKey && !isValidDeepLKey(key)) throw new Error(this.t('err_deepl_key'));
    const isFreeKey = !useStoredKey && key.endsWith(':fx');
    const apiUrl = (useStoredKey || isFreeKey)
      ? 'https://api-free.deepl.com/v2/translate'
      : 'https://api.deepl.com/v2/translate';
    let targetLang = cfg.nativeLang.toUpperCase();
    if (targetLang === 'EN') targetLang = 'EN-US';
    if (targetLang === 'PT') targetLang = 'PT-PT';
    if (targetLang === 'ZH') targetLang = 'ZH-HANS';
    const sourceLang = cfg.studyLang.toUpperCase();
    const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
    if (!useStoredKey) headers.Authorization = `DeepL-Auth-Key ${key}`;
    const res = await this.http.request({
      method: 'POST',
      url: apiUrl,
      headers,
      useStoredDeepLKey: useStoredKey,
      data: `text=${encodeURIComponent(text)}&source_lang=${encodeURIComponent(sourceLang)}&target_lang=${encodeURIComponent(targetLang)}`,
    }, signal);
    const data = JSON.parse(res.responseText);
    return { main: (data.translations?.[0]?.text || '').trim(), dict: [], translitSrc: '', alts: [] };
  }
}

export class MyMemoryProvider extends TranslationProvider {
  constructor(http, t) {
    super('mymemory', 'MyMemory', 'prov_mm_badge', 'prov_mm_hint');
    this.http = http;
    this.t = t;
  }

  async translate(text, cfg, signal) {
    const mapLang = code => (code === 'zh' ? 'zh-CN' : code);
    const sl = encodeURIComponent(mapLang(cfg.studyLang));
    const tl = encodeURIComponent(mapLang(cfg.nativeLang));
    const res = await this.http.request({
      method: 'GET',
      url: `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${sl}|${tl}`,
    }, signal);
    const data = JSON.parse(res.responseText);
    // MyMemory may return HTTP 200 with a non-200 numeric or string responseStatus on errors.
    if (data.responseStatus !== undefined && data.responseStatus !== null && Number(data.responseStatus) !== 200) {
      throw new Error(data.responseDetails || this.t('err_empty'));
    }
    const out = String(data.responseData?.translatedText || '').trim();
    if (data.quotaFinished || /MYMEMORY WARNING/i.test(out)) throw new Error(this.t('err_quota'));
    return { main: out, dict: [], translitSrc: '', alts: [] };
  }
}

export class TranslationManager {
  constructor(httpClient, t = key => I18n.t(key)) {
    this.http = httpClient;
    this.t = t;
    this.providers = {
      google: new GoogleProvider(this.http),
      edge: new EdgeProvider(this.http, this.t),
      deepl: new DeepLProvider(this.http, this.t),
      mymemory: new MyMemoryProvider(this.http, this.t),
    };
    this.defaultOrder = ['google', 'edge', 'deepl', 'mymemory'];
  }

  getProvider(id) {
    return Object.hasOwn(this.providers, id) ? this.providers[id] : this.providers.google;
  }

  resetProviderCooldown(id) {
    if (Object.hasOwn(this.providers, id)) {
      this.providers[id].resetCooldown();
    }
  }

  resolveOrder(cfg) {
    const seen = new Set();
    const order = [];
    const src = Array.isArray(cfg.providerOrder) ? cfg.providerOrder : [];
    for (const id of src) {
      if (Object.hasOwn(this.providers, id) && !seen.has(id)) {
        seen.add(id);
        order.push(id);
      }
    }
    for (const id of this.defaultOrder) {
      if (!seen.has(id)) {
        seen.add(id);
        order.push(id);
      }
    }
    return order;
  }

  _formatError(err) {
    if (err instanceof HttpError) {
      if (err.code === 'timeout') return this.t('err_timeout');
      if (err.code === 'http' && err.status) return `${this.t('err_network')} (HTTP ${err.status})`;
      return this.t('err_network');
    }
    return (err && err.message) || this.t('err_network');
  }

  async translate(text, cfg, { onProgress = null, signal = null } = {}) {
    const queue = this.resolveOrder(cfg).map(id => this.providers[id]);
    const errors = [];

    for (const provider of queue) {
      if (signal && signal.aborted) {
        throw new HttpError('aborted', 'Request aborted');
      }
      if (!provider.isAvailable(cfg)) {
        errors.push(`${provider.name}: ${this.t('err_unavailable')}`);
        continue;
      }
      if (onProgress) onProgress(provider);
      try {
        const res = await provider.translate(text, cfg, signal);
        if (signal && signal.aborted) {
          throw new HttpError('aborted', 'Request aborted');
        }
        if (!res.main) throw new Error(this.t('err_empty'));
        provider.resetCooldown();
        return { ...res, providerId: provider.id, providerName: provider.name };
      } catch (err) {
        if ((signal && signal.aborted) || (err instanceof HttpError && err.code === 'aborted')) {
          throw new HttpError('aborted', 'Request aborted');
        }
        const pause = [403, 429, 456].includes(err?.status || 0) ? 30000 : 10000;
        provider.setCooldown(pause);
        errors.push(`${provider.name}: ${this._formatError(err)}`);
      }
    }

    throw new Error(errors.join('\n'));
  }
}
