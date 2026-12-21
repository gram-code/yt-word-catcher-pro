import { getExtensionApi, sendRuntimeMessage } from './browser-api.js';

export function base64ToArrayBuffer(base64) {
  const clean = String(base64 || '');
  if (!clean) return new ArrayBuffer(0);
  const binary = atob(clean);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function generateRequestId(seq) {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `ywc_${globalThis.crypto.randomUUID()}`;
  }
  return `ywc_${Date.now()}_${Math.random().toString(36).slice(2, 10)}_${seq}`;
}

/**
 * HttpClient transport for content scripts: routes cross-origin translation
 * and TTS requests through the extension background service worker / event page.
 */
export function createExtensionHttpTransport(api = getExtensionApi()) {
  let nextReqId = 1;

  return function extensionHttpTransport(opts) {
    const requestId = generateRequestId(nextReqId++);
    let aborted = false;

    const payload = {
      type: 'ywc:http',
      requestId,
      method: opts.method || 'GET',
      url: opts.url,
      headers: opts.headers || {},
      data: opts.data,
      responseType: opts.responseType || 'text',
      timeout: opts.timeout || 5000,
      useStoredDeepLKey: Boolean(opts.useStoredDeepLKey),
    };

    sendRuntimeMessage(api, payload)
      .then(res => {
        if (aborted) return;
        if (!res || typeof res !== 'object') {
          opts.onerror?.();
          return;
        }
        if (res.errorCode === 'aborted') {
          opts.onabort?.();
          return;
        }
        if (res.errorCode === 'timeout') {
          opts.ontimeout?.();
          return;
        }
        if (res.errorCode || typeof res.status !== 'number') {
          opts.onerror?.();
          return;
        }

        if (opts.responseType === 'arraybuffer') {
          const buf = base64ToArrayBuffer(res.responseBase64);
          opts.onload?.({
            status: res.status,
            response: buf,
            responseText: '',
          });
        } else {
          const text = typeof res.responseText === 'string' ? res.responseText : '';
          opts.onload?.({
            status: res.status,
            response: text,
            responseText: text,
          });
        }
      })
      .catch(() => {
        if (!aborted) opts.onerror?.();
      });

    return {
      abort() {
        if (aborted) return;
        aborted = true;
        sendRuntimeMessage(api, { type: 'ywc:http-abort', requestId }).catch(() => {});
      },
    };
  };
}
