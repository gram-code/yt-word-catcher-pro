import { DEFAULT_CONFIG, THEMES } from './config/constants.js';
import { I18n } from './i18n/i18n.js';
import { HttpError } from './services/http-client.js';
import { TranslationManager } from './services/providers.js';
import { TtsService } from './services/tts-service.js';
import { YouTubePlayerBar } from './ui/player-bar.js';
import { SettingsModal } from './ui/settings-modal.js';
import { SubtitleOverlay } from './ui/subtitle-overlay.js';
import { SubtitleSelectionController } from './ui/subtitle-selection.js';
import { dismissToast, showToast } from './ui/toast.js';
import { TranslationPopup } from './ui/translation-popup.js';
import { VocabularyModal } from './ui/vocabulary-modal.js';
import { DOM } from './utils/dom.js';
import { YouTubeAdapter } from './youtube/youtube-adapter.js';

export class YTWordCatcherApp {
  constructor(lightStyleEl, { store, httpClient, transManager, ttsService, menuAdapter = null } = {}) {
    if (!store) throw new Error('YTWordCatcherApp requires a store');
    if (!httpClient && (!transManager || !ttsService)) {
      throw new Error('YTWordCatcherApp requires httpClient or custom services');
    }
    this.lightStyleEl = lightStyleEl || null;
    this.store = store;
    this.httpClient = httpClient || null;
    this.transManager = transManager || new TranslationManager(this.httpClient);
    this.tts = ttsService || new TtsService(this.httpClient);
    this.menuAdapter = menuAdapter;

    this.isFrozen = false;
    this.isPausedByScript = false;
    this.activeReqId = 0;
    this._lookupAc = null;
    this.currentWord = '';
    this.currentTr = '';
    this.currentRead = '';
    this._lookupPair = null;
    this._lookupStudyLang = null;
    this.activeModal = null;
    this._corruptToastTimer = null;

    const cfg = this.store.getConfig();
    I18n.init(cfg.uiLang);

    this.overlay = new SubtitleOverlay(cfg);
    this.popup = new TranslationPopup({
      onSpeak: () => this.speakWord(),
      onToggleSave: () => this.toggleSaveWord(),
      onClose: () => this.unfreeze(true),
      isSaved: text => this.store.hasWord(text, this._lookupPair || this.store.getPairKey()),
    }, cfg.theme);
    this.playerBar = new YouTubePlayerBar({
      onOpenVocab: () => this.openVocabularyModal(),
    });

    this.youtube = new YouTubeAdapter({
      onPlayerSync: playerContainer => this._mountPlayerUi(playerContainer),
      onCaptionsChange: lines => this._renderCaptions(lines),
      onVideoPlay: () => { if (this.isFrozen) this.unfreeze(false); },
      onNavigate: () => {
        if (this.isFrozen && !this.activeModal) {
          this.unfreeze(false);
        } else if (!this.isFrozen) {
          this.overlay.reset();
          this._renderCaptions(this.youtube.readCaptions());
        }
      },
    });

    this.applyTheme(cfg.theme);
    this.popup.setLanguages(cfg.studyLang, cfg.nativeLang);
    this.youtube.setStudyLang(cfg.studyLang);
    this.youtube.setCustomCaptionsActive(cfg.enabled);
    this.selectionController = new SubtitleSelectionController({
      overlay: this.overlay,
      isFrozen: () => this.isFrozen,
      isModalOpen: () => Boolean(this.activeModal),
      onFreeze: pauseVideo => this.freeze(pauseVideo),
      onUnfreeze: resumeVideo => this.unfreeze(resumeVideo),
      onLookup: text => this.lookup(text),
    });
    this.selectionController.start();
    this.youtube.start();
    this.registerMenuCommands();
    this._notifyIfCorruptDictionary();

    this._unsubWords = this.store.subscribeWords((wordsMap, meta) => {
      if (this.popup.isOpen() && this.currentWord) {
        const activePair = this._lookupPair || this.store.getPairKey();
        this.popup.updateSaveButton(this.store.hasWord(this.currentWord, activePair));
      }
      if (meta?.external && this.activeModal instanceof VocabularyModal) {
        this.activeModal.syncExternalWords(wordsMap);
      }
    });

    this._lastUiLang = cfg.uiLang;
    this._lastStudyLang = cfg.studyLang;
    this._lastNativeLang = cfg.nativeLang;
    this._unsubConfig = this.store.subscribeConfig((nextCfg, meta) => {
      if (!meta?.external) return;
      if (this.activeModal instanceof SettingsModal) return;
      this._applyConfig(nextCfg);
      if (this.popup.isOpen() && this.currentWord) {
        const activePair = this._lookupPair || this.store.getPairKey();
        this.popup.updateSaveButton(this.store.hasWord(this.currentWord, activePair));
      }
    });

    this._unsubWriteErr = this.store.subscribeWriteError(() => {
      showToast(I18n.t('storage_write_err'), 8000, this.store.getConfig().theme, 'warn');
    });

    this._hotkeyAc = new AbortController();
    document.addEventListener('keydown', e => {
      if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || e.code !== 'KeyY') return;
      if (this.activeModal) return;
      const t = e.target;
      const tag = (t && t.tagName) ? t.tagName : '';
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) || (t && t.isContentEditable)) return;
      e.preventDefault();
      e.stopPropagation();
      this.setEnabled(!this.store.getConfig().enabled);
    }, { signal: this._hotkeyAc.signal });
  }

  _applyConfig(cfg) {
    const uiChanged = this._lastUiLang !== cfg.uiLang;
    const studyChanged = this._lastStudyLang !== cfg.studyLang;
    const nativeChanged = this._lastNativeLang !== cfg.nativeLang;
    this._lastUiLang = cfg.uiLang;
    this._lastStudyLang = cfg.studyLang;
    this._lastNativeLang = cfg.nativeLang;

    // Close open translation popup if the language pair changed so words are never saved to the wrong pair.
    if ((studyChanged || nativeChanged) && (this.popup.isOpen() || this._lookupAc)) {
      if (!this.activeModal && this.isFrozen) {
        this.unfreeze(false);
      } else {
        this._dismissPopupOnly();
      }
    }

    if (studyChanged || nativeChanged) {
      this.transManager.resetAllCooldowns?.();
    } else {
      // Clear DeepL cooldown on external/saved config changes (e.g. key updated via Options page).
      this.transManager.resetProviderCooldown?.('deepl');
    }

    this.applyTheme(cfg.theme);
    this.popup.setLanguages(cfg.studyLang, cfg.nativeLang);
    this.youtube.setStudyLang(cfg.studyLang);
    this.overlay.applyStyles(cfg);
    if (!cfg.enabled && this.isFrozen && !this.activeModal) {
      this.unfreeze(true);
    }
    this.applyEnabledVisuals(cfg.enabled);
    if (studyChanged && !this.isFrozen) {
      this.overlay.reset();
      this._renderCaptions(this.youtube.readCaptions());
    }
    if (uiChanged) {
      I18n.init(cfg.uiLang);
      this.updateLocalization();
    }
  }

  _dismissPopupOnly() {
    this.activeReqId++;
    if (this._lookupAc) {
      this._lookupAc.abort();
      this._lookupAc = null;
    }
    this.popup.close();
    this.tts.stop();
    this.overlay.clearHighlight();
    this._lookupPair = null;
    this._lookupStudyLang = null;
  }

  _mountPlayerUi(playerContainer) {
    if (this.overlay.container.parentNode !== playerContainer) {
      playerContainer.appendChild(this.overlay.container);
    }
    if (this.popup.node.parentNode !== playerContainer) {
      playerContainer.appendChild(this.popup.node);
    }
    this.playerBar.mount(playerContainer);
  }

  _renderCaptions(lines, force = false) {
    if (!force && !this.store.getConfig().enabled) {
      this.overlay.container.style.display = 'none';
      return;
    }
    this.overlay.render(lines, force ? false : this.isFrozen);
  }

  applyTheme(theme) {
    const valid = Object.hasOwn(THEMES, theme) ? theme : DEFAULT_CONFIG.theme;
    this.overlay.setTheme(valid);
    this.popup.setTheme(valid);
    if (this.activeModal) this.activeModal.setTheme(valid);
  }

  applyEnabledVisuals(enabled) {
    this.youtube.setCustomCaptionsActive(enabled);
    if (!enabled) {
      this.overlay.container.style.display = 'none';
      return;
    }
    if (this.isFrozen) {
      if (this.overlay.currentText) {
        this.overlay.container.style.display = 'block';
      } else {
        this._renderCaptions(this.youtube.readCaptions(), true);
      }
    } else {
      this.overlay.reset();
      this._renderCaptions(this.youtube.readCaptions());
    }
  }

  setEnabled(enabled) {
    const saved = this.store.setEnabled(enabled);
    if (this.activeModal instanceof SettingsModal) {
      this.activeModal.syncExternalEnabled?.(saved.enabled);
      this.applyEnabledVisuals(saved.enabled);
    } else {
      this._applyConfig(saved);
    }
    showToast(
      I18n.t(saved.enabled ? 'toast_enabled' : 'toast_disabled'),
      3500,
      saved.theme,
      'info'
    );
  }

  _modalLifecycle() {
    return {
      onOpen: modal => {
        if (this.popup.isOpen() || this._lookupAc) {
          this._dismissPopupOnly();
        }
        this.freeze(true);
        this.activeModal = modal;
      },
      onClose: (modal, { handoff = false, resumeVideo = true } = {}) => {
        this.tts.stop();
        if (this.activeModal === modal) this.activeModal = null;
        if (!handoff) this.unfreeze(resumeVideo);
      },
    };
  }

  openSettingsModal({ switchFromActive = false } = {}) {
    if (this.activeModal) {
      if (!switchFromActive || this.activeModal instanceof SettingsModal) return;
      this.activeModal.close({ handoff: true, resumeVideo: false });
    }
    const freshCfg = this.store.reloadConfig();
    const lc = this._modalLifecycle();
    new SettingsModal({
      config: freshCfg,
      resolveProviderOrder: cfg => this.transManager.resolveOrder(cfg),
      getProvider: id => this.transManager.getProvider(id),
      onOpen: lc.onOpen,
      onClose: lc.onClose,
      onPreviewTheme: theme => this.applyTheme(theme),
      onPreviewOverlay: cfg => this.overlay.applyStyles(cfg),
      onPreviewEnabled: enabled => this.applyEnabledVisuals(enabled),
      onRevertPreview: () => {
        this._applyConfig(this.store.getConfig());
      },
      onSave: nextCfg => {
        const saved = this.store.saveConfig(nextCfg);
        this.transManager.resetProviderCooldown?.('deepl');
        this._applyConfig(saved);
      },
    });
  }

  openVocabularyModal({ switchFromActive = false } = {}) {
    if (this.activeModal) {
      if (!switchFromActive || this.activeModal instanceof VocabularyModal) return;
      this.activeModal.close({ handoff: true, resumeVideo: false });
    }
    this.store.reloadWords();
    const lc = this._modalLifecycle();
    new VocabularyModal({
      theme: this.store.getConfig().theme,
      initialPair: this.store.getPairKey(),
      getWordsMap: () => this.store.getWordsMap(),
      onOpen: lc.onOpen,
      onClose: lc.onClose,
      onOpenSettings: () => this.openSettingsModal(),
      onSpeak: (word, studyLang) => {
        const cfg = this.store.getConfig();
        this.tts.speak(word, studyLang, cfg.ttsOrder);
      },
      onImportBackup: raw => this.store.importWordsBackup(raw),
      onFlushWrite: () => this.store.flush(),
      onDeleteWord: (word, pair) => this.store.deleteWord(word, pair),
      onClearPair: pair => {
        this.store.clearWords(pair);
        if (pair === this.store.getPairKey()) {
          this.popup.updateSaveButton(false);
        }
      },
    });
  }

  _notifyIfCorruptDictionary() {
    const corruptKey = this.store.getCorruptKey();
    if (corruptKey) {
      this._corruptToastTimer = setTimeout(() => {
        this._corruptToastTimer = null;
        showToast(I18n.t('corrupt_toast') + corruptKey, 20000, this.store.getConfig().theme, 'warn');
      }, 2000);
    }
  }

  updateLocalization() {
    this.playerBar.updateTitles();
    this.popup.updateLocalization();
    this.registerMenuCommands();
  }

  registerMenuCommands() {
    if (!this.menuAdapter || typeof this.menuAdapter.register !== 'function') return;
    this.menuAdapter.register([
      { label: I18n.t('menu_settings'), onClick: () => this.openSettingsModal() },
      { label: I18n.t('menu_vocab'), onClick: () => this.openVocabularyModal() },
      { label: I18n.t('menu_toggle'), onClick: () => this.setEnabled(!this.store.getConfig().enabled) },
    ]);
  }

  freeze(pauseVideo = false) {
    this.isFrozen = true;
    if (pauseVideo && this.youtube.pauseIfPlaying()) {
      this.isPausedByScript = true;
    }
  }

  unfreeze(resumeVideo = true) {
    this.isFrozen = false;
    this._dismissPopupOnly();
    if (resumeVideo && this.isPausedByScript) {
      this.youtube.resumeVideo();
    }
    this.isPausedByScript = false;
    this.overlay.reset();
    this._renderCaptions(this.youtube.readCaptions());
  }

  speakWord() {
    const cfg = this.store.getConfig();
    this.tts.speak(this.currentWord, this._lookupStudyLang || cfg.studyLang, cfg.ttsOrder);
  }

  toggleSaveWord() {
    if (!this.currentWord) return;
    const cfg = this.store.getConfig();
    const pair = this._lookupPair || this.store.getPairKey();
    const studyLang = this._lookupStudyLang || cfg.studyLang;
    const isSaved = this.store.toggleWord(
      this.currentWord,
      this.currentTr,
      this.currentRead,
      DOM.joinLines(this.overlay.currentText.split('\n'), studyLang),
      this.youtube.getCurrentVideoUrl(),
      pair
    );
    this.popup.updateSaveButton(isSaved);
  }

  async lookup(text) {
    const cfg = this.store.getConfig();
    const query = DOM.normalizeQuery(text, cfg.studyLang);
    if (!query || query.length > 500 || !DOM.hasWordChar(query)) return;

    if (this._lookupAc) {
      this._lookupAc.abort();
    }
    const ac = new AbortController();
    this._lookupAc = ac;

    this.freeze(true);
    const pair = this.store.getPairKey();
    this._lookupPair = pair;
    this._lookupStudyLang = cfg.studyLang;
    this.currentWord = query;
    this.currentTr = '';
    this.currentRead = '';
    this.popup.showLoading(query);

    const reqId = ++this.activeReqId;

    try {
      const res = await this.transManager.translate(query, cfg, {
        signal: ac.signal,
        onProgress: p => {
          if (reqId === this.activeReqId) this.popup.setProgress(p.name);
        },
      });
      if (reqId === this.activeReqId) {
        this.currentTr = res.main;
        this.currentRead = res.translitSrc || '';
        this.popup.showResult(query, res);
        this.store.enrichSavedWord(query, pair, { tr: res.main, read: res.translitSrc });
      }
    } catch (err) {
      if ((err instanceof HttpError && err.code === 'aborted') || err?.name === 'AbortError') return;
      if (reqId === this.activeReqId) this.popup.showError(query, err?.message || I18n.t('err_network'));
    } finally {
      if (this._lookupAc === ac) this._lookupAc = null;
    }
  }

  destroy() {
    if (this._corruptToastTimer) {
      clearTimeout(this._corruptToastTimer);
      this._corruptToastTimer = null;
    }
    dismissToast();
    if (this.selectionController) {
      this.selectionController.destroy();
      this.selectionController = null;
    }
    if (this._hotkeyAc) {
      this._hotkeyAc.abort();
      this._hotkeyAc = null;
    }
    if (this._lookupAc) { this._lookupAc.abort(); this._lookupAc = null; }
    if (this.activeModal) this.activeModal.close({ handoff: false, resumeVideo: false });
    if (this.menuAdapter && typeof this.menuAdapter.clear === 'function') {
      this.menuAdapter.clear();
    }
    if (this._unsubWords) { this._unsubWords(); this._unsubWords = null; }
    if (this._unsubConfig) { this._unsubConfig(); this._unsubConfig = null; }
    if (this._unsubWriteErr) { this._unsubWriteErr(); this._unsubWriteErr = null; }
    this.youtube.destroy();
    this.store.destroy();
    this.popup.close();
    this.tts.clearCache();
    if (this.overlay.container.isConnected) this.overlay.container.remove();
    if (this.popup.node.isConnected) this.popup.node.remove();
    if (this.playerBar.btnVocab.isConnected) this.playerBar.btnVocab.remove();
    if (this.lightStyleEl && this.lightStyleEl.isConnected) this.lightStyleEl.remove();
  }
}
