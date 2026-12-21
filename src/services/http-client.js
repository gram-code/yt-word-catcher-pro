export class HttpError extends Error {
  constructor(code, message, status = null) {
    super(message || code);
    this.name = 'HttpError';
    this.code = code; // 'aborted' | 'timeout' | 'network' | 'http'
    this.status = status;
  }
}

export class HttpClient {
  constructor(transport) {
    if (typeof transport !== 'function') {
      throw new Error('HttpClient requires a transport function');
    }
    this._transport = transport;
  }

  request(options, signal = null) {
    if (signal && signal.aborted) {
      return Promise.reject(new HttpError('aborted', 'Request aborted'));
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      let handle = null;

      const cleanup = () => {
        if (signal && onAbort) {
          signal.removeEventListener('abort', onAbort);
        }
      };

      const finish = (fn, val) => {
        if (settled) return;
        settled = true;
        cleanup();
        fn(val);
      };

      const onAbort = () => {
        try { handle?.abort?.(); } catch {}
        finish(reject, new HttpError('aborted', 'Request aborted'));
      };

      if (signal) {
        signal.addEventListener('abort', onAbort, { once: true });
      }

      try {
        handle = this._transport({
          timeout: 5000,
          ...options,
          // Never forward browser cookies to external translation/TTS endpoints.
          anonymous: true,
          onload: res => {
            if (res.status >= 200 && res.status < 300) {
              finish(resolve, res);
            } else {
              finish(reject, new HttpError('http', `HTTP ${res.status}`, res.status));
            }
          },
          onerror: () => finish(reject, new HttpError('network', 'Network error')),
          ontimeout: () => finish(reject, new HttpError('timeout', 'Request timed out')),
          onabort: () => finish(reject, new HttpError('aborted', 'Request aborted')),
        });
      } catch (err) {
        finish(reject, new HttpError('network', err?.message || 'Network error'));
      }
    });
  }
}
