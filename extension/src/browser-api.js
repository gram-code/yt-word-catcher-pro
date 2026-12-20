/**
 * Minimal cross-browser WebExtension API bridge for Chrome MV3, Firefox MV3,
 * and Safari Web Extensions (supports both Promise-based `browser.*` and
 * callback-based `chrome.*`).
 */
export function getExtensionApi() {
  if (typeof globalThis.browser !== 'undefined' && globalThis.browser?.runtime) {
    return globalThis.browser;
  }
  if (typeof globalThis.chrome !== 'undefined' && globalThis.chrome?.runtime) {
    return globalThis.chrome;
  }
  return null;
}

function callApi(api, target, method, args) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finishOk = val => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const finishErr = err => {
      if (settled) return;
      settled = true;
      reject(err instanceof Error ? err : new Error(String(err || 'Extension API error')));
    };

    try {
      const fn = target && target[method];
      if (typeof fn !== 'function') {
        finishErr(`Missing extension API method: ${method}`);
        return;
      }
      // Prefer Promise return (Firefox, Safari, modern Chrome MV3) with callback fallback.
      const maybePromise = fn.call(target, ...args, res => {
        const lastErr = api?.runtime?.lastError;
        if (lastErr) finishErr(lastErr.message || lastErr);
        else finishOk(res);
      });
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(finishOk, finishErr);
      }
    } catch (err) {
      // Some strict `browser.*` polyfills reject extra callback arguments; retry Promise-only.
      try {
        const p = target[method](...args);
        if (p && typeof p.then === 'function') {
          p.then(finishOk, finishErr);
        } else {
          finishOk(p);
        }
      } catch (err2) {
        finishErr(err2 || err);
      }
    }
  });
}

export function storageGet(api, keys) {
  return callApi(api, api?.storage?.local, 'get', [keys]);
}

export function storageSet(api, items) {
  return callApi(api, api?.storage?.local, 'set', [items]);
}

export function sendRuntimeMessage(api, message) {
  return callApi(api, api?.runtime, 'sendMessage', [message]);
}

export function queryActiveTab(api) {
  return callApi(api, api?.tabs, 'query', [{ active: true, currentWindow: true }]);
}

export function sendTabMessage(api, tabId, message) {
  return callApi(api, api?.tabs, 'sendMessage', [tabId, message]);
}
