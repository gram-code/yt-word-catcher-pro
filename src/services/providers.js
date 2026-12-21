import { DEEPL_STORED_SENTINEL, PROVIDER_IDS, PROVIDER_META, getProviderLang } from '../config/constants.js';
import { I18n } from '../i18n/i18n.js';
import { isConfiguredDeepLKey, isPlainObject, isValidDeepLKey, resolveProviderOrder } from '../domain/schema.js';
import { HttpError } from './http-client.js';

function parseProviderJson(text, expectArray, errMsg) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(errMsg);
  }
  if (expectArray ? !Array.isArray(parsed) : !isPlainObject(parsed)) {
    throw new Error(errMsg);
  }
  return parsed;
}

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
  constructor(http, t = key => I18n.t(key)) {
    const m = PROVIDER_META.google;
    super(m.id, m.name, m.badgeKey, m.hintKey, m.needKey);
    this.http = http;
    this.t = t;
  }

  async translate(text, cfg, signal) {
    const sl = encodeURIComponent(getProviderLang(cfg.studyLang, 'google', 'source'));
    const tl = encodeURIComponent(getProviderLang(cfg.nativeLang, 'google', 'target'));
    const res = await this.http.request({
      method: 'GET',
      url: `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${tl}&dt=t&dt=bd&dt=at&dt=rm&dj=1&q=${encodeURIComponent(text)}`,
    }, signal);
    const data = parseProviderJson(res.responseText, false, this.t('err_empty'));
    const sentences = Array.isArray(data.sentences) ? data.sentences : [];
    const main = sentences.map(s => s?.trans || '').join('').trim();
    const translitSrc = sentences.map(s => String(s?.src_translit || '').trim()).filter(Boolean).join(' ');
    const alts = [];
    (Array.isArray(data.alternative_translations) ? data.alternative_translations : []).forEach(a => {
      (Array.isArray(a?.alternative) ? a.alternative : []).forEach(x => {
        const w = String((x && x.word) || '').trim();
        if (w) alts.push(w);
      });
    });
    const mainLc = main.toLowerCase();
    const altList = [...new Set(alts)].filter(w => w.toLowerCase() !== mainLc).slice(0, 5);
    return {
      main,
      dict: (Array.isArray(data.dict) ? data.dict : []).slice(0, 3).map(x => ({
        pos: x?.pos,
        terms: (Array.isArray(x?.terms) ? x.terms : []).slice(0, 5),
      })),
      translitSrc,
      alts: altList,
    };
  }
}

export class EdgeProvider extends TranslationProvider {
  constructor(http, t) {
    const m = PROVIDER_META.edge;
    super(m.id, m.name, m.badgeKey, m.hintKey, m.needKey);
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
    const from = encodeURIComponent(getProviderLang(cfg.studyLang, 'edge', 'source'));
    const to = encodeURIComponent(getProviderLang(cfg.nativeLang, 'edge', 'target'));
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
    const data = parseProviderJson(res.responseText, true, this.t('err_empty'));
    return { main: (data[0]?.translations?.[0]?.text || '').trim(), dict: [], translitSrc: '', alts: [] };
  }
}

export class DeepLProvider extends TranslationProvider {
  constructor(http, t) {
    const m = PROVIDER_META.deepl;
    super(m.id, m.name, m.badgeKey, m.hintKey, m.needKey);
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
    const targetLang = getProviderLang(cfg.nativeLang, 'deepl', 'target');
    const sourceLang = getProviderLang(cfg.studyLang, 'deepl', 'source');
    const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
    if (!useStoredKey) headers.Authorization = `DeepL-Auth-Key ${key}`;
    const res = await this.http.request({
      method: 'POST',
      url: apiUrl,
      headers,
      useStoredDeepLKey: useStoredKey,
      data: `text=${encodeURIComponent(text)}&source_lang=${encodeURIComponent(sourceLang)}&target_lang=${encodeURIComponent(targetLang)}`,
    }, signal);
    const data = parseProviderJson(res.responseText, false, this.t('err_empty'));
    return { main: (data.translations?.[0]?.text || '').trim(), dict: [], translitSrc: '', alts: [] };
  }
}

export class MyMemoryProvider extends TranslationProvider {
  constructor(http, t) {
    const m = PROVIDER_META.mymemory;
    super(m.id, m.name, m.badgeKey, m.hintKey, m.needKey);
    this.http = http;
    this.t = t;
  }

  async translate(text, cfg, signal) {
    const sl = encodeURIComponent(getProviderLang(cfg.studyLang, 'mymemory', 'source'));
    const tl = encodeURIComponent(getProviderLang(cfg.nativeLang, 'mymemory', 'target'));
    const res = await this.http.request({
      method: 'GET',
      url: `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${sl}|${tl}`,
    }, signal);
    const data = parseProviderJson(res.responseText, false, this.t('err_empty'));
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
      google: new GoogleProvider(this.http, this.t),
      edge: new EdgeProvider(this.http, this.t),
      deepl: new DeepLProvider(this.http, this.t),
      mymemory: new MyMemoryProvider(this.http, this.t),
    };
    this.defaultOrder = [...PROVIDER_IDS];
  }

  getProvider(id) {
    return Object.hasOwn(this.providers, id) ? this.providers[id] : this.providers.google;
  }

  resetProviderCooldown(id) {
    if (Object.hasOwn(this.providers, id)) {
      this.providers[id].resetCooldown();
    }
  }

  resetAllCooldowns() {
    Object.values(this.providers).forEach(p => p.resetCooldown());
  }

  resolveOrder(cfg) {
    return resolveProviderOrder(cfg);
  }

  _formatError(err) {
    if (err instanceof HttpError) {
      if (err.code === 'timeout') return this.t('err_timeout');
      if (err.code === 'http' && err.status) return `${this.t('err_network')} (HTTP ${err.status})`;
      return this.t('err_network');
    }
    if (err instanceof SyntaxError || err instanceof TypeError) {
      return this.t('err_empty');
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
