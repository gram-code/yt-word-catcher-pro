import { ALLOWED_API_HOSTS, LANGUAGES, THEMES, TRANS_LANGS, toHtmlLang } from '../../src/config/constants.js';
import { I18n } from '../../src/i18n/i18n.js';
import { AppStore } from '../../src/storage/app-store.js';
import {
  createTab,
  getExtensionApi,
  openOptionsPage,
  permissionsContains,
  permissionsRequest,
  queryActiveTab,
  reloadTab,
  sendTabMessage,
} from './browser-api.js';
import { ExtensionStorageAdapter } from './extension-storage-adapter.js';

const REQUIRED_ORIGINS = [
  'https://www.youtube.com/*',
  'https://youtube.com/*',
  ...ALLOWED_API_HOSTS.map(h => `https://${h}/*`),
];

export function isYouTubeTabUrl(url) {
  if (typeof url !== 'string') return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && (parsed.hostname === 'www.youtube.com' || parsed.hostname === 'youtube.com');
  } catch {
    return false;
  }
}

async function openExtensionDashboard(api, hash) {
  const url = api?.runtime?.getURL ? api.runtime.getURL(`options.html#${hash}`) : '';
  if (url && api?.tabs?.create) {
    try {
      await createTab(api, { url });
      return;
    } catch {}
  }
  if (api?.runtime?.openOptionsPage) {
    try { await openOptionsPage(api); } catch {}
  }
}

export async function initPopup({ api = getExtensionApi() } = {}) {
  if (!api) return null;

  const root = document.documentElement;
  const titleEl = document.getElementById('ywc-pop-title');
  const versionEl = document.getElementById('ywc-pop-ver');
  const permsBox = document.getElementById('ywc-pop-perms');
  const permsText = document.getElementById('ywc-pop-perms-text');
  const permsBtn = document.getElementById('ywc-pop-perms-btn');
  const reloadBox = document.getElementById('ywc-pop-reload');
  const reloadText = document.getElementById('ywc-pop-reload-text');
  const reloadBtn = document.getElementById('ywc-pop-reload-btn');
  const toggleInput = document.getElementById('ywc-pop-enabled');
  const toggleLabel = document.getElementById('ywc-pop-enabled-label');
  const studyLabel = document.getElementById('ywc-pop-study-label');
  const nativeLabel = document.getElementById('ywc-pop-native-label');
  const studySelect = document.getElementById('ywc-pop-study');
  const nativeSelect = document.getElementById('ywc-pop-native');
  const btnVocab = document.getElementById('ywc-pop-vocab');
  const btnSettings = document.getElementById('ywc-pop-settings');
  const statusEl = document.getElementById('ywc-pop-status');

  const manifestVer = api.runtime?.getManifest?.()?.version || '';
  if (versionEl && manifestVer) versionEl.textContent = `v${manifestVer}`;

  const adapter = new ExtensionStorageAdapter({ api, maskSecrets: true });
  await adapter.init();
  const store = new AppStore(adapter, { browserLang: typeof navigator !== 'undefined' ? navigator.language : 'en' });

  const ensureSelectOptions = (sel, selected) => {
    if (sel.children.length !== TRANS_LANGS.length) {
      sel.textContent = '';
      TRANS_LANGS.forEach(code => {
        const opt = document.createElement('option');
        opt.value = code;
        opt.textContent = `${LANGUAGES[code].native} (${code.toUpperCase()})`;
        sel.appendChild(opt);
      });
    }
    if (sel.value !== selected) {
      sel.value = selected;
    }
  };

  let activeYouTubeTabId = null;
  let staleYouTubeTabId = null;
  let writeErrorMsg = '';
  let patchQueue = Promise.resolve();

  const renderUi = () => {
    const cfg = store.getConfig();
    const pair = store.getPairKey();
    const list = store.getWords(pair);

    I18n.init(cfg.uiLang);
    root.lang = toHtmlLang(cfg.uiLang);
    root.setAttribute('data-ywc-theme', Object.hasOwn(THEMES, cfg.theme) ? cfg.theme : 'youtube');

    titleEl.textContent = 'YT Word Catcher Pro';
    toggleLabel.textContent = I18n.t('toggle_enabled_label');
    studyLabel.textContent = I18n.t('study_lang_label');
    nativeLabel.textContent = I18n.t('native_lang_label');
    btnVocab.textContent = `📖 ${I18n.t('popup_vocab_short')} (${list.length})`;
    btnSettings.textContent = `⚙️ ${I18n.t('btn_settings')}`;
    permsText.textContent = I18n.t('popup_perms_needed');
    permsBtn.textContent = I18n.t('popup_perms_btn');
    reloadText.textContent = I18n.t('popup_reload_needed');
    reloadBtn.textContent = I18n.t('popup_reload_btn');

    toggleInput.checked = Boolean(cfg.enabled);
    ensureSelectOptions(studySelect, cfg.studyLang);
    ensureSelectOptions(nativeSelect, cfg.nativeLang);

    reloadBox.hidden = staleYouTubeTabId === null;
    // Show storage write errors with top priority; otherwise show dashboard note when off YouTube.
    if (writeErrorMsg) {
      statusEl.textContent = writeErrorMsg;
      statusEl.classList.add('ywc-popup-status-err');
      statusEl.style.display = 'block';
    } else if (permsBox.hidden && activeYouTubeTabId === null && staleYouTubeTabId === null) {
      statusEl.textContent = I18n.t('popup_open_dashboard');
      statusEl.classList.remove('ywc-popup-status-err');
      statusEl.style.display = 'block';
    } else {
      statusEl.classList.remove('ywc-popup-status-err');
      statusEl.style.display = 'none';
    }
  };

  const inspectActiveTab = async () => {
    activeYouTubeTabId = null;
    staleYouTubeTabId = null;
    const tabs = await queryActiveTab(api).catch(() => []);
    const tab = Array.isArray(tabs) ? tabs[0] : null;
    if (tab && typeof tab.id === 'number' && isYouTubeTabUrl(tab.url)) {
      const ping = await sendTabMessage(api, tab.id, { type: 'ywc:ping' }).catch(() => null);
      if (ping && ping.ok) {
        activeYouTubeTabId = tab.id;
      } else {
        staleYouTubeTabId = tab.id;
      }
    }
    renderUi();
  };

  // Firefox MV3 treats host_permissions as optional until granted; prompt cleanly if missing.
  const checkPermissions = async () => {
    const granted = await permissionsContains(api, { origins: REQUIRED_ORIGINS }).catch(() => true);
    permsBox.hidden = Boolean(granted);
  };

  await checkPermissions();
  await inspectActiveTab();

  store.subscribeConfig(() => renderUi());
  store.subscribeWords(() => renderUi());
  store.subscribeWriteError(() => {
    writeErrorMsg = I18n.t('storage_write_err');
    renderUi();
  });

  permsBtn.addEventListener('click', async () => {
    const ok = await permissionsRequest(api, { origins: REQUIRED_ORIGINS }).catch(() => false);
    if (ok) {
      permsBox.hidden = true;
      await inspectActiveTab();
    }
  });

  reloadBtn.addEventListener('click', async () => {
    if (staleYouTubeTabId === null) return;
    await reloadTab(api, staleYouTubeTabId).catch(() => {});
    window.close();
  });

  const enqueueConfigAction = fn => {
    const run = patchQueue.catch(() => {}).then(fn);
    patchQueue = run.catch(() => {});
    return run;
  };

  const savePatch = patchOrFn => enqueueConfigAction(async () => {
    writeErrorMsg = '';
    await adapter.flush();
    await adapter.init();
    const fresh = store.reloadConfig();
    const patch = typeof patchOrFn === 'function' ? patchOrFn(fresh) : patchOrFn;
    store.saveConfig({ ...fresh, ...patch });
    const ok = await adapter.flush();
    if (ok === false) {
      writeErrorMsg = I18n.t('storage_write_err');
    }
    renderUi();
  });

  toggleInput.addEventListener('change', () => {
    const nextEnabled = Boolean(toggleInput.checked);
    return enqueueConfigAction(async () => {
      writeErrorMsg = '';
      if (activeYouTubeTabId !== null) {
        const reply = await sendTabMessage(api, activeYouTubeTabId, { type: 'ywc:toggle-enabled', enabled: nextEnabled }).catch(() => null);
        if (reply && reply.ok) {
          await adapter.flush();
          await adapter.init();
          store.reloadConfig();
          if (reply.saved === false) {
            writeErrorMsg = I18n.t('storage_write_err');
          }
          renderUi();
          return;
        }
      }
      await adapter.flush();
      await adapter.init();
      const fresh = store.reloadConfig();
      store.saveConfig({ ...fresh, enabled: nextEnabled });
      const ok = await adapter.flush();
      if (ok === false) {
        writeErrorMsg = I18n.t('storage_write_err');
      }
      renderUi();
    });
  });

  studySelect.addEventListener('change', () => {
    const nextStudy = studySelect.value;
    return savePatch(current => {
      const patch = { studyLang: nextStudy };
      if (nextStudy === current.nativeLang) {
        patch.nativeLang = current.studyLang;
      }
      return patch;
    });
  });

  nativeSelect.addEventListener('change', () => {
    const nextNative = nativeSelect.value;
    return savePatch(current => {
      const patch = { nativeLang: nextNative };
      if (nextNative === current.studyLang) {
        patch.studyLang = current.nativeLang;
      }
      return patch;
    });
  });

  btnVocab.addEventListener('click', async () => {
    if (activeYouTubeTabId !== null) {
      const ok = await sendTabMessage(api, activeYouTubeTabId, { type: 'ywc:open-vocab' }).catch(() => null);
      if (ok) {
        window.close();
        return;
      }
    }
    await openExtensionDashboard(api, 'vocab');
    window.close();
  });

  btnSettings.addEventListener('click', async () => {
    if (activeYouTubeTabId !== null) {
      const ok = await sendTabMessage(api, activeYouTubeTabId, { type: 'ywc:open-settings' }).catch(() => null);
      if (ok) {
        window.close();
        return;
      }
    }
    await openExtensionDashboard(api, 'settings');
    window.close();
  });

  return { store, adapter, renderUi };
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { initPopup(); }, { once: true });
  } else {
    initPopup();
  }
}
