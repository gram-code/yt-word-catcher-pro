import { ALLOWED_API_HOSTS, LANGUAGES, THEMES, TRANS_LANGS } from '../../src/config/constants.js';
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

const POPUP_STRINGS = {
  en: {
    vocabShort: 'Vocabulary',
    openDashboard: 'Vocabulary & Settings open in a dedicated tab when not on YouTube.',
    reloadNeeded: 'Reload this YouTube tab to activate interactive subtitles.',
    reloadBtn: 'Reload YouTube tab',
    permsNeeded: 'Grant YouTube & translation site permissions to enable subtitles and translation.',
    permsBtn: 'Grant permissions',
  },
  ru: {
    vocabShort: 'Словарь',
    openDashboard: 'Словарь и Настройки откроются в отдельной вкладке (вы не на YouTube).',
    reloadNeeded: 'Обновите вкладку YouTube, чтобы активировать интерактивные субтитры.',
    reloadBtn: 'Обновить вкладку YouTube',
    permsNeeded: 'Выдайте разрешения для YouTube и сервисов перевода для работы расширения.',
    permsBtn: 'Выдать разрешения',
  },
  es: {
    vocabShort: 'Vocabulario',
    openDashboard: 'Vocabulario y Ajustes se abrirán en una pestaña dedicada.',
    reloadNeeded: 'Recarga esta pestaña de YouTube para activar los subtítulos interactivos.',
    reloadBtn: 'Recargar pestaña de YouTube',
    permsNeeded: 'Concede permisos de sitio para YouTube y traductores para activar la extensión.',
    permsBtn: 'Conceder permisos',
  },
  de: {
    vocabShort: 'Wortschatz',
    openDashboard: 'Wortschatz und Einstellungen öffnen sich in einem eigenen Tab.',
    reloadNeeded: 'Lade diesen YouTube-Tab neu, um interaktive Untertitel zu aktivieren.',
    reloadBtn: 'YouTube-Tab neu laden',
    permsNeeded: 'Erteile Website-Berechtigungen für YouTube und Übersetzer.',
    permsBtn: 'Berechtigungen erteilen',
  },
  fr: {
    vocabShort: 'Vocabulaire',
    openDashboard: 'Le Vocabulaire et les Paramètres s\'ouvrent dans un onglet dédié.',
    reloadNeeded: 'Rechargez cet onglet YouTube pour activer les sous-titres interactifs.',
    reloadBtn: 'Recharger l\'onglet YouTube',
    permsNeeded: 'Accordez les autorisations pour YouTube et les services de traduction.',
    permsBtn: 'Accorder les autorisations',
  },
};

const REQUIRED_ORIGINS = [
  'https://www.youtube.com/*',
  'https://youtube.com/*',
  ...ALLOWED_API_HOSTS.map(h => `https://${h}/*`),
];

function isYouTubeTabUrl(url) {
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

async function initPopup() {
  const api = getExtensionApi();
  if (!api) return;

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
  const store = new AppStore(adapter, { browserLang: navigator.language });

  const populateSelect = (sel, selected) => {
    sel.textContent = '';
    TRANS_LANGS.forEach(code => {
      const opt = document.createElement('option');
      opt.value = code;
      opt.textContent = `${LANGUAGES[code].native} (${code.toUpperCase()})`;
      opt.selected = code === selected;
      sel.appendChild(opt);
    });
  };

  let activeYouTubeTabId = null;
  let staleYouTubeTabId = null;

  const renderUi = () => {
    const cfg = store.getConfig();
    const pair = store.getPairKey();
    const list = store.getWords(pair);
    const localStr = POPUP_STRINGS[cfg.uiLang] || POPUP_STRINGS.en;

    I18n.init(cfg.uiLang);
    root.setAttribute('data-ywc-theme', Object.hasOwn(THEMES, cfg.theme) ? cfg.theme : 'youtube');

    titleEl.textContent = 'YT Word Catcher Pro';
    toggleLabel.textContent = I18n.t('toggle_enabled_label');
    studyLabel.textContent = I18n.t('study_lang_label');
    nativeLabel.textContent = I18n.t('native_lang_label');
    btnVocab.textContent = `📖 ${localStr.vocabShort} (${list.length})`;
    btnSettings.textContent = `⚙️ ${I18n.t('btn_settings')}`;
    permsText.textContent = localStr.permsNeeded;
    permsBtn.textContent = localStr.permsBtn;
    reloadText.textContent = localStr.reloadNeeded;
    reloadBtn.textContent = localStr.reloadBtn;

    toggleInput.checked = Boolean(cfg.enabled);
    populateSelect(studySelect, cfg.studyLang);
    populateSelect(nativeSelect, cfg.nativeLang);

    reloadBox.hidden = staleYouTubeTabId === null;
    if (activeYouTubeTabId === null && staleYouTubeTabId === null) {
      statusEl.textContent = localStr.openDashboard;
      statusEl.style.display = 'block';
    } else {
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

  const savePatch = async patch => {
    // Re-hydrate from storage.local before saving so settings changed in another tab are never overwritten.
    await adapter.init();
    const fresh = store.reloadConfig();
    store.saveConfig({ ...fresh, ...patch });
    await adapter.flush();
    renderUi();
  };

  toggleInput.addEventListener('change', async () => {
    const nextEnabled = Boolean(toggleInput.checked);
    if (activeYouTubeTabId !== null) {
      const reply = await sendTabMessage(api, activeYouTubeTabId, { type: 'ywc:toggle-enabled', enabled: nextEnabled }).catch(() => null);
      if (reply && reply.ok) {
        await adapter.init();
        store.reloadConfig();
        renderUi();
        return;
      }
    }
    await savePatch({ enabled: nextEnabled });
  });

  studySelect.addEventListener('change', async () => {
    const current = store.getConfig();
    const nextStudy = studySelect.value;
    const patch = { studyLang: nextStudy };
    if (nextStudy === current.nativeLang) {
      patch.nativeLang = current.studyLang;
    }
    await savePatch(patch);
  });

  nativeSelect.addEventListener('change', async () => {
    const current = store.getConfig();
    const nextNative = nativeSelect.value;
    const patch = { nativeLang: nextNative };
    if (nextNative === current.studyLang) {
      patch.studyLang = current.nativeLang;
    }
    await savePatch(patch);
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
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { initPopup(); }, { once: true });
  } else {
    initPopup();
  }
}
