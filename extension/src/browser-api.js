/**
 * Minimal cross-browser WebExtension API bridge for Chrome MV3, Firefox MV3,
 * and Safari Web Extensions. Uses native Promise APIs directly under `browser.*`
 * (avoiding invalid callback argument TypeErrors in Firefox/Safari) and
 * supports both Promise and callback forms under `chrome.*`.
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

function isNativePromiseNamespace(api) {
  return Boolean(api && typeof globalThis.browser !== 'undefined' && api === globalThis.browser);
}

function callApi(api, target, method, args) {
  const fn = target && target[method];
  if (typeof fn !== 'function') {
    return Promise.reject(new Error(`Missing extension API method: ${method}`));
  }

  // Firefox & Safari `browser.*` APIs natively return Promises and reject extra callback arguments.
  if (isNativePromiseNamespace(api)) {
    try {
      return Promise.resolve(fn.apply(target, args));
    } catch (err) {
      return Promise.reject(err instanceof Error ? err : new Error(String(err || 'Extension API error')));
    }
  }

  // Chrome MV3 supports Promises natively (Chrome 99+) and callback-style APIs on older/mocked environments.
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
      const maybePromise = fn.call(target, ...args, res => {
        const lastErr = api?.runtime?.lastError;
        if (lastErr) finishErr(lastErr.message || lastErr);
        else finishOk(res);
      });
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(finishOk, finishErr);
      }
    } catch (err) {
      // Only fall back to Promise invocation when a Promise-only mock/API rejects the extra callback arg.
      if (err instanceof TypeError) {
        try {
          Promise.resolve(fn.apply(target, args)).then(finishOk, finishErr);
        } catch (err2) {
          finishErr(err2 || err);
        }
      } else {
        finishErr(err);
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

export function reloadTab(api, tabId) {
  return callApi(api, api?.tabs, 'reload', [tabId]);
}

export function createTab(api, createProperties) {
  return callApi(api, api?.tabs, 'create', [createProperties]);
}

export function openOptionsPage(api) {
  return callApi(api, api?.runtime, 'openOptionsPage', []);
}

export function permissionsContains(api, permissions) {
  if (!api?.permissions?.contains) return Promise.resolve(true);
  return callApi(api, api.permissions, 'contains', [permissions]);
}

export function permissionsRequest(api, permissions) {
  if (!api?.permissions?.request) return Promise.resolve(true);
  return callApi(api, api.permissions, 'request', [permissions]);
}

export function updateSessionRules(api, options) {
  if (!api?.declarativeNetRequest?.updateSessionRules) return Promise.resolve();
  return callApi(api, api.declarativeNetRequest, 'updateSessionRules', [options]);
}
