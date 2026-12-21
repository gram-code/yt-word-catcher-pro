import { ALLOWED_API_HOSTS, ALLOWED_API_PATHS, DEEPL_STORED_SENTINEL, STORAGE_KEYS } from '../../src/config/constants.js';
import { isValidDeepLKey } from '../../src/domain/schema.js';
import { getExtensionApi, storageGet, storageSet, updateSessionRules } from './browser-api.js';

const ALLOWED_HOST_SET = new Set(ALLOWED_API_HOSTS);
const DEEPL_HOSTS = new Set(['api-free.deepl.com', 'api.deepl.com']);
const AUTH_ALLOWED_HOSTS = new Set([
  'api-edge.cognitive.microsofttranslator.com',
  'api-free.deepl.com',
  'api.deepl.com',
]);
const ALLOWED_METHODS = new Set(['GET', 'POST']);
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const TTS_DNR_RULE_ID = 1;

export function bytesToBase64(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (!arr.length) return '';
  let binary = '';
  const chunkSize = 0x2000;
  for (let i = 0; i < arr.length; i += chunkSize) {
    const sub = arr.subarray(i, Math.min(i + chunkSize, arr.length));
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

export function validateProxyRequest(msg) {
  if (!msg || typeof msg !== 'object') return { ok: false, error: 'Invalid request' };
  const method = String(msg.method || 'GET').toUpperCase();
  if (!ALLOWED_METHODS.has(method)) return { ok: false, error: 'Disallowed HTTP method' };

  let parsed;
  try {
    parsed = new URL(String(msg.url || ''));
  } catch {
    return { ok: false, error: 'Invalid URL' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    parsed.protocol !== 'https:'
    || !ALLOWED_HOST_SET.has(host)
    || parsed.port !== ''
    || parsed.username !== ''
    || parsed.password !== ''
  ) {
    return { ok: false, error: 'Disallowed host' };
  }

  const allowedPaths = Object.hasOwn(ALLOWED_API_PATHS, host) ? ALLOWED_API_PATHS[host] : [];
  if (!allowedPaths.includes(parsed.pathname)) {
    return { ok: false, error: 'Disallowed path' };
  }

  const cleanHeaders = {};
  if (msg.headers && typeof msg.headers === 'object') {
    for (const [k, v] of Object.entries(msg.headers)) {
      const lower = String(k).toLowerCase();
      if (lower === 'content-type') {
        cleanHeaders['Content-Type'] = String(v);
      } else if (lower === 'authorization' && AUTH_ALLOWED_HOSTS.has(host)) {
        cleanHeaders.Authorization = String(v);
      }
    }
  }

  const timeoutMs = Math.min(15000, Math.max(1000, Number(msg.timeout) || 5000));
  const responseType = msg.responseType === 'arraybuffer' ? 'arraybuffer' : 'text';
  const useStoredDeepLKey = Boolean(msg.useStoredDeepLKey) && DEEPL_HOSTS.has(host);

  return {
    ok: true,
    method,
    host,
    url: parsed.href,
    headers: cleanHeaders,
    body: method === 'POST' && msg.data !== undefined ? String(msg.data) : undefined,
    timeoutMs,
    responseType,
    useStoredDeepLKey,
  };
}

async function defaultReadStoredDeepLKey(api) {
  if (!api?.storage?.local) return '';
  try {
    const data = await storageGet(api, [STORAGE_KEYS.DEEPL_KEY, STORAGE_KEYS.CONFIG]);
    const dedicated = typeof data?.[STORAGE_KEYS.DEEPL_KEY] === 'string'
      ? data[STORAGE_KEYS.DEEPL_KEY].trim()
      : '';
    if (isValidDeepLKey(dedicated)) return dedicated;

    // Fallback + one-time migration from legacy v11 STORAGE_KEYS.CONFIG.deeplKey
    let rawCfg = data?.[STORAGE_KEYS.CONFIG];
    if (typeof rawCfg === 'string') {
      try { rawCfg = JSON.parse(rawCfg); } catch { rawCfg = null; }
    }
    const legacyKey = typeof rawCfg?.deeplKey === 'string' ? rawCfg.deeplKey.trim() : '';
    if (isValidDeepLKey(legacyKey)) {
      const migratedCfg = { ...rawCfg, deeplKey: DEEPL_STORED_SENTINEL };
      storageSet(api, {
        [STORAGE_KEYS.DEEPL_KEY]: legacyKey,
        [STORAGE_KEYS.CONFIG]: migratedCfg,
      }).catch(() => {});
      return legacyKey;
    }
    return '';
  } catch {
    return '';
  }
}

export function buildTtsRefererSessionRule() {
  return {
    id: TTS_DNR_RULE_ID,
    priority: 1,
    action: {
      type: 'modifyHeaders',
      requestHeaders: [
        {
          header: 'Referer',
          operation: 'set',
          value: 'https://translate.google.com/',
        },
      ],
    },
    condition: {
      urlFilter: '||translate.google.com/translate_tts',
      resourceTypes: ['xmlhttprequest', 'other'],
      // Scope strictly to non-tab (extension background worker/page) requests.
      tabIds: [-1],
    },
  };
}

async function readResponseBytesWithLimit(res, maxBytes) {
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
        total += chunk.byteLength;
        if (total > maxBytes) {
          try { await reader.cancel(); } catch {}
          return { tooLarge: true, bytes: null };
        }
        chunks.push(chunk);
      }
    } finally {
      try { reader.releaseLock?.(); } catch {}
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.byteLength;
    }
    return { tooLarge: false, bytes: merged };
  }
  return { tooLarge: false, bytes: null };
}

function cancelResponseBody(res) {
  try { res?.body?.cancel?.().catch?.(() => {}); } catch {}
}

export function createBackgroundController({
  fetchImpl = globalThis.fetch,
  runtimeId = '',
  readStoredDeepLKey = null,
  ensureTtsRule = null,
} = {}) {
  const inFlight = new Map();

  function scopeRequestId(sender, rawReqId) {
    if (typeof rawReqId !== 'string' || !rawReqId) return '';
    const tabPart = sender?.tab && typeof sender.tab.id === 'number' ? sender.tab.id : 'ext';
    const framePart = typeof sender?.frameId === 'number' ? sender.frameId : 0;
    return `${tabPart}:${framePart}:${rawReqId}`;
  }

  async function executeHttp(msg, sender) {
    const checked = validateProxyRequest(msg);
    if (!checked.ok) {
      return { ok: false, errorCode: 'network', errorMessage: checked.error };
    }

    let targetUrl = checked.url;
    const headers = { ...checked.headers };

    if (checked.host === 'translate.google.com' && typeof ensureTtsRule === 'function') {
      try { await ensureTtsRule(); } catch {}
    }

    if (checked.useStoredDeepLKey) {
      const storedKey = readStoredDeepLKey ? await readStoredDeepLKey() : '';
      if (!isValidDeepLKey(storedKey)) {
        return { ok: false, status: 403, responseText: 'Missing DeepL API key' };
      }
      targetUrl = storedKey.endsWith(':fx')
        ? 'https://api-free.deepl.com/v2/translate'
        : 'https://api.deepl.com/v2/translate';
      headers.Authorization = `DeepL-Auth-Key ${storedKey}`;
    }

    const reqId = scopeRequestId(sender, msg.requestId);
    const ac = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ac.abort();
    }, checked.timeoutMs);

    if (reqId) inFlight.set(reqId, ac);

    try {
      const res = await fetchImpl(targetUrl, {
        method: checked.method,
        headers,
        body: checked.body,
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        signal: ac.signal,
      });

      const contentLen = Number(res.headers?.get?.('content-length') || 0);
      if (Number.isFinite(contentLen) && contentLen > MAX_RESPONSE_BYTES) {
        cancelResponseBody(res);
        return { ok: false, errorCode: 'network', errorMessage: 'Response too large' };
      }

      if (checked.responseType === 'arraybuffer') {
        if (!res.ok) {
          cancelResponseBody(res);
          return { ok: false, status: res.status, responseBase64: '' };
        }
        const streamed = await readResponseBytesWithLimit(res, MAX_RESPONSE_BYTES);
        if (streamed.tooLarge) {
          return { ok: false, errorCode: 'network', errorMessage: 'Response too large' };
        }
        const bytes = streamed.bytes || new Uint8Array(await res.arrayBuffer());
        if (bytes.byteLength > MAX_RESPONSE_BYTES) {
          return { ok: false, errorCode: 'network', errorMessage: 'Response too large' };
        }
        return {
          ok: true,
          status: res.status,
          responseBase64: bytesToBase64(bytes),
        };
      }
      const streamed = await readResponseBytesWithLimit(res, MAX_RESPONSE_BYTES);
      if (streamed.tooLarge) {
        return { ok: false, errorCode: 'network', errorMessage: 'Response too large' };
      }
      const responseText = streamed.bytes
        ? new TextDecoder().decode(streamed.bytes)
        : await res.text();
      if (responseText.length > MAX_RESPONSE_BYTES) {
        return { ok: false, errorCode: 'network', errorMessage: 'Response too large' };
      }
      return {
        ok: res.ok,
        status: res.status,
        responseText,
      };
    } catch (err) {
      if (timedOut) {
        return { ok: false, errorCode: 'timeout', errorMessage: 'Request timed out' };
      }
      if (ac.signal.aborted || err?.name === 'AbortError') {
        return { ok: false, errorCode: 'aborted', errorMessage: 'Request aborted' };
      }
      return { ok: false, errorCode: 'network', errorMessage: 'Network error' };
    } finally {
      clearTimeout(timer);
      if (reqId && inFlight.get(reqId) === ac) {
        inFlight.delete(reqId);
      }
    }
  }

  function handleMessage(msg, sender) {
    if (runtimeId && sender?.id !== runtimeId) {
      return null;
    }
    if (!msg || typeof msg !== 'object') return null;

    if (msg.type === 'ywc:http-abort') {
      const reqId = scopeRequestId(sender, msg.requestId);
      const ac = reqId ? inFlight.get(reqId) : null;
      if (ac) {
        inFlight.delete(reqId);
        ac.abort();
      }
      return Promise.resolve({ ok: true });
    }

    if (msg.type === 'ywc:http') {
      return executeHttp(msg, sender);
    }

    return null;
  }

  return {
    handleMessage,
    inFlightCount: () => inFlight.size,
  };
}

const extApi = getExtensionApi();
if (extApi?.runtime?.onMessage?.addListener) {
  let ttsRuleQueue = Promise.resolve();
  let ttsRuleRegistered = false;
  const ensureTtsRule = ({ force = false } = {}) => {
    if (!extApi?.declarativeNetRequest?.updateSessionRules) return Promise.resolve();
    if (!force && ttsRuleRegistered) return ttsRuleQueue;
    const run = ttsRuleQueue
      .catch(() => {})
      .then(() => {
        if (!force && ttsRuleRegistered) return;
        return updateSessionRules(extApi, {
          removeRuleIds: [TTS_DNR_RULE_ID],
          addRules: [buildTtsRefererSessionRule()],
        }).then(() => {
          ttsRuleRegistered = true;
        });
      })
      .catch(() => {
        ttsRuleRegistered = false;
      });
    ttsRuleQueue = run;
    return run;
  };

  ensureTtsRule();
  extApi.runtime.onInstalled?.addListener?.(() => { ensureTtsRule({ force: true }); });
  extApi.runtime.onStartup?.addListener?.(() => { ensureTtsRule({ force: true }); });

  const controller = createBackgroundController({
    fetchImpl: globalThis.fetch.bind(globalThis),
    runtimeId: extApi.runtime.id || '',
    readStoredDeepLKey: () => defaultReadStoredDeepLKey(extApi),
    ensureTtsRule,
  });

  extApi.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    const promise = controller.handleMessage(msg, sender);
    if (!promise) return;
    promise
      .then(res => { try { sendResponse(res); } catch {} })
      .catch(() => { try { sendResponse({ ok: false, errorCode: 'network' }); } catch {} });
    return true;
  });
}
