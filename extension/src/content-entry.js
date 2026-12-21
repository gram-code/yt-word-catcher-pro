import { YTWordCatcherApp } from '../../src/app.js';
import { HttpClient } from '../../src/services/http-client.js';
import { AppStore } from '../../src/storage/app-store.js';
import { StyleInjector } from '../../src/ui/styles.js';
import { getExtensionApi } from './browser-api.js';
import { createExtensionHttpTransport } from './extension-http-transport.js';
import { ExtensionStorageAdapter } from './extension-storage-adapter.js';

export async function bootExtensionContent({ api = getExtensionApi(), force = false } = {}) {
  if (!force && typeof window !== 'undefined' && window.__YWC_EXTENSION_BOOTED__) return null;
  if (!api) return null;
  if (typeof window !== 'undefined') window.__YWC_EXTENSION_BOOTED__ = true;

  const storageAdapter = new ExtensionStorageAdapter({ api });
  await storageAdapter.init();

  const store = new AppStore(storageAdapter);
  const httpClient = new HttpClient(createExtensionHttpTransport(api));
  const lightStyleEl = StyleInjector.inject();
  const app = new YTWordCatcherApp(lightStyleEl, { store, httpClient });

  if (api.runtime?.onMessage?.addListener) {
    const runtimeId = api.runtime.id || '';
    const onRuntimeMessage = (msg, sender, sendResponse) => {
      if (runtimeId && sender?.id !== runtimeId) return;
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'ywc:ping') {
        sendResponse({ ok: true, enabled: app.store.getConfig().enabled });
        return;
      }
      if (msg.type === 'ywc:open-vocab') {
        app.openVocabularyModal({ switchFromActive: true });
        sendResponse({ ok: true });
        return;
      }
      if (msg.type === 'ywc:open-settings') {
        app.openSettingsModal({ switchFromActive: true });
        sendResponse({ ok: true });
        return;
      }
      if (msg.type === 'ywc:toggle-enabled') {
        const next = typeof msg.enabled === 'boolean' ? msg.enabled : !app.store.getConfig().enabled;
        app.setEnabled(next);
        storageAdapter.flush()
          .then(saved => {
            const reply = { ok: true, enabled: app.store.getConfig().enabled };
            if (saved === false) reply.saved = false;
            try { sendResponse(reply); } catch {}
          })
          .catch(() => { try { sendResponse({ ok: true, saved: false, enabled: app.store.getConfig().enabled }); } catch {} });
        return true;
      }
    };
    api.runtime.onMessage.addListener(onRuntimeMessage);
    const origDestroy = app.destroy.bind(app);
    app.destroy = () => {
      try { api.runtime.onMessage.removeListener?.(onRuntimeMessage); } catch {}
      origDestroy();
    };
  }

  try {
    speechSynthesis.getVoices();
    speechSynthesis.addEventListener?.('voiceschanged', () => speechSynthesis.getVoices());
  } catch {}

  return { app, store, storageAdapter };
}

if (typeof window !== 'undefined' && getExtensionApi()) {
  bootExtensionContent();
}
