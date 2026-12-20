import { DEFAULT_CONFIG, LANGUAGES, STORAGE_KEYS, THEMES, TRANS_LANGS } from '../../src/config/constants.js';
import {
  detectInitialLanguages,
  isPlainObject,
  isValidWord,
  pairKey,
  readTimestamp,
  sanitizeConfig,
} from '../../src/domain/schema.js';
import { I18n } from '../../src/i18n/i18n.js';
import {
  getExtensionApi,
  queryActiveTab,
  sendTabMessage,
  storageGet,
  storageSet,
} from './browser-api.js';

const POPUP_YT_HINT = {
  en: 'Open a YouTube tab to launch Vocabulary or Settings.',
  ru: 'Откройте вкладку YouTube, чтобы открыть Словарь или Настройки.',
  es: 'Abre una pestaña de YouTube para abrir Vocabulario o Ajustes.',
  de: 'Öffne einen YouTube-Tab für Vokabeln oder Einstellungen.',
  fr: 'Ouvrez un onglet YouTube pour ouvrir le Vocabulaire ou les Paramètres.',
};

function isYouTubeTabUrl(url) {
  if (typeof url !== 'string') return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && (parsed.hostname === 'www.youtube.com' || parsed.hostname === 'youtube.com');
  } catch {
    return false;
  }
}

function parseMaybeJson(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'string') {
    try { return JSON.parse(raw); } catch { return null; }
  }
  return raw;
}

async function initPopup() {
  const api = getExtensionApi();
  if (!api) return;

  const root = document.documentElement;
  const titleEl = document.getElementById('ywc-pop-title');
  const versionEl = document.getElementById('ywc-pop-ver');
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

  const data = await storageGet(api, [STORAGE_KEYS.CONFIG, STORAGE_KEYS.WORDS]).catch(() => ({}));
  const rawCfg = parseMaybeJson(data?.[STORAGE_KEYS.CONFIG]);
  const baseCfg = isPlainObject(rawCfg)
    ? { ...DEFAULT_CONFIG, ...rawCfg }
    : { ...DEFAULT_CONFIG, ...detectInitialLanguages(navigator.language) };
  let cfg = sanitizeConfig(baseCfg);

  const rawWords = parseMaybeJson(data?.[STORAGE_KEYS.WORDS]);
  const wordsMap = isPlainObject(rawWords) ? rawWords : {};

  I18n.init(cfg.uiLang);
  root.setAttribute('data-ywc-theme', Object.hasOwn(THEMES, cfg.theme) ? cfg.theme : 'youtube');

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

  const updateLabels = () => {
    const pair = pairKey(cfg);
    const list = Object.hasOwn(wordsMap, pair) && Array.isArray(wordsMap[pair])
      ? wordsMap[pair].filter(x => isValidWord(x))
      : [];
    titleEl.textContent = 'YT Word Catcher Pro';
    toggleLabel.textContent = I18n.t('enabled_label');
    studyLabel.textContent = I18n.t('study_lang');
    nativeLabel.textContent = I18n.t('native_lang');
    btnVocab.textContent = `📖 ${I18n.t('menu_vocab').replace(/^📖\s*/, '')} (${list.length})`;
    btnSettings.textContent = `⚙️ ${I18n.t('btn_settings')}`;
    toggleInput.checked = Boolean(cfg.enabled);
  };

  populateSelect(studySelect, cfg.studyLang);
  populateSelect(nativeSelect, cfg.nativeLang);
  updateLabels();

  const saveConfigPatch = async patch => {
    const prevTs = readTimestamp(cfg._updatedAt);
    cfg = sanitizeConfig({ ...cfg, ...patch });
    cfg._updatedAt = Math.max(Date.now(), prevTs + 1);
    await storageSet(api, { [STORAGE_KEYS.CONFIG]: cfg }).catch(() => {});
    populateSelect(studySelect, cfg.studyLang);
    populateSelect(nativeSelect, cfg.nativeLang);
    updateLabels();
  };

  let activeYouTubeTabId = null;
  const tabs = await queryActiveTab(api).catch(() => []);
  const tab = Array.isArray(tabs) ? tabs[0] : null;
  if (tab && typeof tab.id === 'number' && isYouTubeTabUrl(tab.url)) {
    const ping = await sendTabMessage(api, tab.id, { type: 'ywc:ping' }).catch(() => null);
    if (ping && ping.ok) {
      activeYouTubeTabId = tab.id;
    }
  }

  if (activeYouTubeTabId === null) {
    btnVocab.disabled = true;
    btnSettings.disabled = true;
    statusEl.textContent = POPUP_YT_HINT[cfg.uiLang] || POPUP_YT_HINT.en;
    statusEl.style.display = 'block';
  } else {
    statusEl.style.display = 'none';
  }

  toggleInput.addEventListener('change', async () => {
    const nextEnabled = Boolean(toggleInput.checked);
    if (activeYouTubeTabId !== null) {
      const reply = await sendTabMessage(api, activeYouTubeTabId, { type: 'ywc:toggle-enabled', enabled: nextEnabled }).catch(() => null);
      if (reply && reply.ok) {
        cfg = sanitizeConfig({ ...cfg, enabled: Boolean(reply.enabled) });
        updateLabels();
        return;
      }
    }
    await saveConfigPatch({ enabled: nextEnabled });
  });

  studySelect.addEventListener('change', async () => {
    const nextStudy = studySelect.value;
    const patch = { studyLang: nextStudy };
    if (nextStudy === cfg.nativeLang) {
      patch.nativeLang = cfg.studyLang;
    }
    await saveConfigPatch(patch);
  });

  nativeSelect.addEventListener('change', async () => {
    const nextNative = nativeSelect.value;
    const patch = { nativeLang: nextNative };
    if (nextNative === cfg.studyLang) {
      patch.studyLang = cfg.nativeLang;
    }
    await saveConfigPatch(patch);
  });

  btnVocab.addEventListener('click', async () => {
    if (activeYouTubeTabId === null) return;
    await sendTabMessage(api, activeYouTubeTabId, { type: 'ywc:open-vocab' }).catch(() => {});
    window.close();
  });

  btnSettings.addEventListener('click', async () => {
    if (activeYouTubeTabId === null) return;
    await sendTabMessage(api, activeYouTubeTabId, { type: 'ywc:open-settings' }).catch(() => {});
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
