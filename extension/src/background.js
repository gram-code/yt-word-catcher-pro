import { ALLOWED_API_HOSTS, STORAGE_KEYS } from '../../src/config/constants.js';
import { isValidDeepLKey } from '../../src/domain/schema.js';
import { getExtensionApi, storageGet } from './browser-api.js';

const ALLOWED_HOST_SET = new Set(ALLOWED_API_HOSTS);
const DEEPL_HOSTS = new Set(['api-free.deepl.com', 'api.deepl.com']);
const AUTH_ALLOWED_HOSTS = new Set([
  'api-edge.cognitive.microsofttranslator.com',
  'api-free.deepl.com',
  'api.deepl.com',
]);
const ALLOWED_METHODS = new Set(['GET', 'POST']);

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
  if (parsed.protocol !== 'https:' || !ALLOWED_HOST_SET.has(host)) {
    return { ok: false, error: 'Disallowed host' };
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
    const data = await storageGet(api, [STORAGE_KEYS.CONFIG]);
    let raw = data?.[STORAGE_KEYS.CONFIG];
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw); } catch { raw = null; }
    }
    const key = typeof raw?.deeplKey === 'string' ? raw.deeplKey.trim() : '';
    return isValidDeepLKey(key) ? key : '';
  } catch {
    return '';
  }
}

export function createBackgroundController({
  fetchImpl = globalThis.fetch,
  runtimeId = '',
  readStoredDeepLKey = null,
} = {}) {
  const inFlight = new Map();

  async function executeHttp(msg) {
    const checked = validateProxyRequest(msg);
    if (!checked.ok) {
      return { ok: false, errorCode: 'network', errorMessage: checked.error };
    }

    let targetUrl = checked.url;
    const headers = { ...checked.headers };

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

    const reqId = typeof msg.requestId === 'string' ? msg.requestId : '';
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
        signal: ac.signal,
      });

      if (checked.responseType === 'arraybuffer') {
        if (!res.ok) {
          return { ok: false, status: res.status, responseBase64: '' };
        }
        const buf = await res.arrayBuffer();
        return {
          ok: true,
          status: res.status,
          responseBase64: bytesToBase64(new Uint8Array(buf)),
        };
      }
      const responseText = await res.text();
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
      const ac = typeof msg.requestId === 'string' ? inFlight.get(msg.requestId) : null;
      if (ac) {
        inFlight.delete(msg.requestId);
        ac.abort();
      }
      return Promise.resolve({ ok: true });
    }

    if (msg.type === 'ywc:http') {
      return executeHttp(msg);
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
  const controller = createBackgroundController({
    fetchImpl: globalThis.fetch.bind(globalThis),
    runtimeId: extApi.runtime.id || '',
    readStoredDeepLKey: () => defaultReadStoredDeepLKey(extApi),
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
