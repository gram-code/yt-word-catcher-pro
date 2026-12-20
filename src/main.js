import { YTWordCatcherApp } from './app.js';
import { HttpClient } from './services/http-client.js';
import { AppStore } from './storage/app-store.js';
import { UserscriptStorageAdapter } from './storage/storage-adapter.js';
import { StyleInjector } from './ui/styles.js';

function createGmMenuAdapter() {
  let commandIds = [];
  let registered = false;
  return {
    register(items) {
      if (typeof GM_registerMenuCommand !== 'function') return;
      if (registered) {
        if (typeof GM_unregisterMenuCommand !== 'function') return;
        commandIds.forEach(id => { try { GM_unregisterMenuCommand(id); } catch {} });
        commandIds = [];
      }
      commandIds = items
        .map(item => GM_registerMenuCommand(item.label, item.onClick))
        .filter(id => id !== undefined && id !== null);
      registered = true;
    },
    clear() {
      if (commandIds.length && typeof GM_unregisterMenuCommand === 'function') {
        commandIds.forEach(id => { try { GM_unregisterMenuCommand(id); } catch {} });
        commandIds = [];
        registered = false;
      }
    },
  };
}

const lightStyleEl = StyleInjector.inject();
const store = new AppStore(new UserscriptStorageAdapter());
const httpClient = new HttpClient(opts => GM_xmlhttpRequest(opts));

new YTWordCatcherApp(lightStyleEl, {
  store,
  httpClient,
  menuAdapter: createGmMenuAdapter(),
});

try {
  speechSynthesis.getVoices();
  speechSynthesis.addEventListener?.('voiceschanged', () => speechSynthesis.getVoices());
} catch {}
