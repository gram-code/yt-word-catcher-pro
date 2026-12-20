import { YTWordCatcherApp } from '../../src/app.js';
import { HttpClient } from '../../src/services/http-client.js';
import { AppStore } from '../../src/storage/app-store.js';
import { StyleInjector } from '../../src/ui/styles.js';
import { getExtensionApi } from './browser-api.js';
import { createExtensionHttpTransport } from './extension-http-transport.js';
import { ExtensionStorageAdapter } from './extension-storage-adapter.js';

async function bootExtensionContent() {
  if (typeof window !== 'undefined' && window.__YWC_EXTENSION_BOOTED__) return;
  if (typeof window !== 'undefined') window.__YWC_EXTENSION_BOOTED__ = true;

  const api = getExtensionApi();
  if (!api) return;

  const storageAdapter = new ExtensionStorageAdapter({ api });
  await storageAdapter.init();

  const store = new AppStore(storageAdapter);
  const httpClient = new HttpClient(createExtensionHttpTransport(api));
  const lightStyleEl = StyleInjector.inject();
  const app = new YTWordCatcherApp(lightStyleEl, { store, httpClient });

  if (api.runtime?.onMessage?.addListener) {
    const runtimeId = api.runtime.id || '';
    api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      if (runtimeId && sender?.id !== runtimeId) return false;
      if (!msg || typeof msg !== 'object') return false;

      if (msg.type === 'ywc:ping') {
        sendResponse({ ok: true, enabled: app.store.getConfig().enabled });
        return false;
      }
      if (msg.type === 'ywc:open-vocab') {
        app.openVocabularyModal();
        sendResponse({ ok: true });
        return false;
      }
      if (msg.type === 'ywc:open-settings') {
        app.openSettingsModal();
        sendResponse({ ok: true });
        return false;
      }
      if (msg.type === 'ywc:toggle-enabled') {
        const next = typeof msg.enabled === 'boolean' ? msg.enabled : !app.store.getConfig().enabled;
        app.setEnabled(next);
        sendResponse({ ok: true, enabled: app.store.getConfig().enabled });
        return false;
      }
      return false;
    });
  }

  try {
    speechSynthesis.getVoices();
    speechSynthesis.addEventListener?.('voiceschanged', () => speechSynthesis.getVoices());
  } catch {}
}

bootExtensionContent();
