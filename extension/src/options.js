import { THEMES, getProviderMeta, toHtmlLang } from '../../src/config/constants.js';
import { resolveProviderOrder } from '../../src/domain/schema.js';
import { I18n } from '../../src/i18n/i18n.js';
import { HttpClient } from '../../src/services/http-client.js';
import { TtsService } from '../../src/services/tts-service.js';
import { AppStore } from '../../src/storage/app-store.js';
import { SettingsModal } from '../../src/ui/settings-modal.js';
import { showToast } from '../../src/ui/toast.js';
import { VocabularyModal } from '../../src/ui/vocabulary-modal.js';
import { getExtensionApi } from './browser-api.js';
import { createExtensionHttpTransport } from './extension-http-transport.js';
import { ExtensionStorageAdapter } from './extension-storage-adapter.js';

export async function initOptionsPage({ api = getExtensionApi() } = {}) {
  if (!api) return null;

  const adapter = new ExtensionStorageAdapter({ api, maskSecrets: true });
  await adapter.init();

  const store = new AppStore(adapter, { browserLang: typeof navigator !== 'undefined' ? navigator.language : 'en' });
  const httpClient = new HttpClient(createExtensionHttpTransport(api));
  const tts = new TtsService(httpClient);

  const root = document.documentElement;
  const verEl = document.getElementById('ywc-opt-ver');
  const descEl = document.getElementById('ywc-opt-desc');
  const btnVocab = document.getElementById('ywc-opt-vocab');
  const btnSettings = document.getElementById('ywc-opt-settings');

  const manifestVer = api.runtime?.getManifest?.()?.version || '';
  if (verEl && manifestVer) verEl.textContent = `v${manifestVer}`;

  let activeModal = null;

  const applyThemeAndLabels = () => {
    const cfg = store.getConfig();
    I18n.init(cfg.uiLang);
    root.lang = toHtmlLang(cfg.uiLang);
    root.setAttribute('data-ywc-theme', Object.hasOwn(THEMES, cfg.theme) ? cfg.theme : 'youtube');
    if (typeof document !== 'undefined') {
      document.title = `YT Word Catcher Pro — ${I18n.t('vocab_title')} & ${I18n.t('btn_settings')}`;
    }
    const count = store.getWords(store.getPairKey()).length;
    btnVocab.textContent = `📖 ${I18n.t('vocab_title')} (${count})`;
    btnSettings.textContent = `⚙️ ${I18n.t('btn_settings')}`;
    descEl.textContent = I18n.t('backup_warning');
  };

  const openSettings = () => {
    if (activeModal) activeModal.close({ handoff: true, resumeVideo: false });
    const freshCfg = store.reloadConfig();
    activeModal = new SettingsModal({
      config: freshCfg,
      resolveProviderOrder: cfg => resolveProviderOrder(cfg),
      getProvider: id => getProviderMeta(id),
      onOpen: m => { activeModal = m; },
      onClose: m => {
        tts.stop();
        if (activeModal === m) activeModal = null;
      },
      onPreviewTheme: theme => {
        root.setAttribute('data-ywc-theme', Object.hasOwn(THEMES, theme) ? theme : 'youtube');
        if (activeModal) activeModal.setTheme(theme);
      },
      onPreviewOverlay: () => {},
      onPreviewEnabled: () => {},
      onRevertPreview: () => applyThemeAndLabels(),
      onSave: nextCfg => {
        store.saveConfig(nextCfg);
        applyThemeAndLabels();
      },
    });
  };

  const openVocab = () => {
    if (activeModal) activeModal.close({ handoff: true, resumeVideo: false });
    store.reloadWords();
    activeModal = new VocabularyModal({
      theme: store.getConfig().theme,
      initialPair: store.getPairKey(),
      getWordsMap: () => store.getWordsMap(),
      onOpen: m => { activeModal = m; },
      onClose: m => {
        tts.stop();
        if (activeModal === m) activeModal = null;
      },
      onOpenSettings: () => openSettings(),
      onSpeak: (word, studyLang) => tts.speak(word, studyLang, store.getConfig().ttsOrder),
      onImportBackup: raw => store.importWordsBackup(raw),
      onFlushWrite: () => store.flush(),
      onDeleteWord: (word, pair) => store.deleteWord(word, pair),
      onClearPair: pair => store.clearWords(pair),
    });
  };

  store.subscribeConfig(() => {
    if (activeModal instanceof SettingsModal) return;
    applyThemeAndLabels();
  });
  store.subscribeWords((wordsMap, meta) => {
    applyThemeAndLabels();
    if (meta?.external && activeModal instanceof VocabularyModal) {
      activeModal.syncExternalWords(wordsMap);
    }
  });
  store.subscribeWriteError(() => {
    showToast(I18n.t('storage_write_err'), 8000, store.getConfig().theme, 'warn');
  });

  applyThemeAndLabels();
  btnVocab.addEventListener('click', openVocab);
  btnSettings.addEventListener('click', openSettings);

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('pagehide', () => {
      tts.clearCache();
      store.destroy();
    }, { once: true });
  }

  try {
    speechSynthesis.getVoices();
    speechSynthesis.addEventListener?.('voiceschanged', () => speechSynthesis.getVoices());
  } catch {}

  const hash = String((typeof location !== 'undefined' ? location.hash : '') || '').toLowerCase();
  if (hash === '#settings') openSettings();
  else if (hash === '#vocab') openVocab();

  return { store, adapter, openSettings, openVocab, getActiveModal: () => activeModal };
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { initOptionsPage(); }, { once: true });
  } else {
    initOptionsPage();
  }
}
