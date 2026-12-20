import { DEFAULT_CONFIG, THEMES } from './config/constants.js';
import { I18n } from './i18n/i18n.js';
import { HttpClient, HttpError } from './services/http-client.js';
import { TranslationManager } from './services/providers.js';
import { TtsService } from './services/tts-service.js';
import { AppStore } from './storage/app-store.js';
import { YouTubePlayerBar } from './ui/player-bar.js';
import { SettingsModal } from './ui/settings-modal.js';
import { SubtitleOverlay } from './ui/subtitle-overlay.js';
import { showToast } from './ui/toast.js';
import { TranslationPopup } from './ui/translation-popup.js';
import { VocabularyModal } from './ui/vocabulary-modal.js';
import { DOM } from './utils/dom.js';
import { YouTubeAdapter } from './youtube/youtube-adapter.js';

export class YTWordCatcherApp {
  constructor(lightStyleEl, { store, httpClient, transManager, ttsService } = {}) {
    this.lightStyleEl = lightStyleEl || null;
    this.store = store || new AppStore();
    this.httpClient = httpClient || new HttpClient();
    this.transManager = transManager || new TranslationManager(this.httpClient);
    this.tts = ttsService || new TtsService(this.httpClient);

    this.ac = new AbortController();
    this.isFrozen = false;
    this.isPausedByScript = false;
    this.activeReqId = 0;
    this._lookupAc = null;
    this.currentWord = '';
    this.currentTr = '';
    this.currentRead = '';
    this.activeModal = null;
    this.menuCommandIds = [];
    this.menuRegistered = false;

    const cfg = this.store.getConfig();
    I18n.init(cfg.uiLang);

    this.overlay = new SubtitleOverlay(cfg);
    this.popup = new TranslationPopup({
      onSpeak: () => this.speakWord(),
      onToggleSave: () => this.toggleSaveWord(),
      onClose: () => this.unfreeze(true),
      isSaved: text => this.store.hasWord(text, this.store.getPairKey()),
    }, cfg.theme);
    this.playerBar = new YouTubePlayerBar({
      onOpenVocab: () => this.openVocabularyModal(),
    });

    this.youtube = new YouTubeAdapter({
      onPlayerSync: playerContainer => this._mountPlayerUi(playerContainer),
      onCaptionsChange: lines => this._renderCaptions(lines),
      onVideoPlay: () => { if (this.isFrozen) this.unfreeze(false); },
      onNavigate: () => { if (this.isFrozen && !this.activeModal) this.unfreeze(false); },
    });

    this.applyTheme(cfg.theme);
    this.popup.setLanguages(cfg.studyLang, cfg.nativeLang);
    this.youtube.setStudyLang(cfg.studyLang);
    this.youtube.setCustomCaptionsActive(cfg.enabled);
    this._initSubtitleEvents();
    this.youtube.start();
    this.registerMenuCommands();
    this._notifyIfCorruptDictionary();

    this._unsubWords = this.store.subscribeWords((wordsMap, meta) => {
      if (this.popup.isOpen() && this.currentWord) {
        this.popup.updateSaveButton(this.store.hasWord(this.currentWord, this.store.getPairKey()));
      }
      if (meta?.external && this.activeModal instanceof VocabularyModal) {
        this.activeModal.syncExternalWords(wordsMap);
      }
    });

    this._lastUiLang = cfg.uiLang;
    this._lastStudyLang = cfg.studyLang;
    this._unsubConfig = this.store.subscribeConfig((nextCfg, meta) => {
      if (!meta?.external) return;
      if (this.activeModal instanceof SettingsModal) return;
      this._applyConfig(nextCfg);
    });
  }

  _applyConfig(cfg) {
    const uiChanged = this._lastUiLang !== cfg.uiLang;
    const studyChanged = this._lastStudyLang !== cfg.studyLang;
    this._lastUiLang = cfg.uiLang;
    this._lastStudyLang = cfg.studyLang;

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

  _mountPlayerUi(playerContainer) {
    if (!this.overlay.container.isConnected || !this.popup.node.isConnected) {
      playerContainer.appendChild(this.overlay.container);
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
    if (!saved.enabled && this.isFrozen && !this.activeModal) {
      this.unfreeze(true);
    }
    this.applyEnabledVisuals(saved.enabled);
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
        this.freeze(true);
        this.activeModal = modal;
      },
      onClose: (modal, handoff) => {
        if (this.activeModal === modal) this.activeModal = null;
        if (!handoff) this.unfreeze(true);
      },
    };
  }

  openSettingsModal() {
    if (this.activeModal) return;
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
        this._applyConfig(saved);
      },
    });
  }

  openVocabularyModal() {
    if (this.activeModal) return;
    this.store.reloadWords();
    const lc = this._modalLifecycle();
    new VocabularyModal({
      theme: this.store.getConfig().theme,
      initialPair: this.store.getPairKey(),
      getWordsMap: () => this.store.getWordsMap(),
      onOpen: lc.onOpen,
      onClose: lc.onClose,
      onOpenSettings: () => this.openSettingsModal(),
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
      setTimeout(() => {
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
    if (typeof GM_registerMenuCommand !== 'function') return;
    if (this.menuRegistered) {
      if (typeof GM_unregisterMenuCommand !== 'function') return;
      this.menuCommandIds.forEach(id => {
        try { GM_unregisterMenuCommand(id); } catch {}
      });
      this.menuCommandIds = [];
    }
    this.menuCommandIds = [
      GM_registerMenuCommand(I18n.t('menu_settings'), () => this.openSettingsModal()),
      GM_registerMenuCommand(I18n.t('menu_vocab'), () => this.openVocabularyModal()),
      GM_registerMenuCommand(I18n.t('menu_toggle'), () => this.setEnabled(!this.store.getConfig().enabled)),
    ].filter(id => id !== undefined && id !== null);
    this.menuRegistered = true;
  }

  freeze(pauseVideo = false) {
    this.isFrozen = true;
    if (pauseVideo && this.youtube.pauseIfPlaying()) {
      this.isPausedByScript = true;
    }
  }

  unfreeze(resumeVideo = true) {
    this.isFrozen = false;
    this.activeReqId++;
    if (this._lookupAc) {
      this._lookupAc.abort();
      this._lookupAc = null;
    }
    this.popup.close();
    this.tts.stop();
    this.overlay.clearHighlight();
    if (resumeVideo && this.isPausedByScript) {
      this.youtube.resumeVideo();
    }
    this.isPausedByScript = false;
    this.overlay.reset();
    this._renderCaptions(this.youtube.readCaptions());
  }

  speakWord() {
    const cfg = this.store.getConfig();
    this.tts.speak(this.currentWord, cfg.studyLang, cfg.ttsOrder);
  }

  toggleSaveWord() {
    if (!this.currentWord) return;
    const cfg = this.store.getConfig();
    const isSaved = this.store.toggleWord(
      this.currentWord,
      this.currentTr,
      this.currentRead,
      DOM.joinLines(this.overlay.currentText.split('\n'), cfg.studyLang),
      this.youtube.getCurrentVideoUrl(),
      this.store.getPairKey()
    );
    this.popup.updateSaveButton(isSaved);
  }

  async lookup(text) {
    const cfg = this.store.getConfig();
    const query = DOM.normalizeQuery(text, cfg.studyLang);
    if (!query || query.length > 500) return;

    if (this._lookupAc) {
      this._lookupAc.abort();
    }
    const ac = new AbortController();
    this._lookupAc = ac;

    this.freeze(true);
    this.currentWord = query;
    this.currentTr = '';
    this.currentRead = '';
    this.popup.showLoading(query);

    const reqId = ++this.activeReqId;
    const pair = this.store.getPairKey();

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
      if (err instanceof HttpError && err.code === 'aborted') return;
      if (reqId === this.activeReqId) this.popup.showError(query, err.message);
    } finally {
      if (this._lookupAc === ac) this._lookupAc = null;
    }
  }

  _initSubtitleEvents() {
    const { signal } = this.ac;
    let downCoords = null;
    let lastSelTime = 0;
    let hlRaf = 0;

    this.overlay.container.addEventListener('mousedown', e => {
      downCoords = { x: e.clientX, y: e.clientY };
      this.overlay.clearHighlight();
      this.freeze(true);
    });

    document.addEventListener('selectionchange', () => {
      if (!this.isFrozen || hlRaf) return;
      hlRaf = requestAnimationFrame(() => {
        hlRaf = 0;
        this.overlay.highlightSelection(window.getSelection());
      });
    }, { signal });

    window.addEventListener('mouseup', e => {
      if (!downCoords) return;
      const dist = Math.hypot(e.clientX - downCoords.x, e.clientY - downCoords.y);
      downCoords = null;
      const sel = window.getSelection();
      DOM.snapSelectionToTokens(this.overlay.box, sel);
      this.overlay.highlightSelection(sel);
      const selText = sel ? sel.toString().trim() : '';
      if (selText.length > 0 && (dist > 5 || e.detail >= 2)) {
        if (this.overlay.container.contains(sel.anchorNode) || this.overlay.container.contains(sel.focusNode)) {
          lastSelTime = Date.now();
          this.lookup(selText);
        }
      }
    }, { capture: true, signal });

    this.overlay.box.addEventListener('click', e => {
      if (Date.now() - lastSelTime < 250) return;
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return;
      const wordEl = e.target.closest('.ywc-w');
      if (wordEl) {
        const r = document.createRange();
        r.selectNode(wordEl);
        const s = window.getSelection();
        s.removeAllRanges();
        s.addRange(r);
        this.overlay.highlightSelection(s);
        this.lookup(wordEl.textContent);
      } else {
        this.unfreeze(true);
      }
    });

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && this.isFrozen && !this.activeModal) this.unfreeze(true);
    }, { signal });
  }

  destroy() {
    this.ac.abort();
    if (this._lookupAc) { this._lookupAc.abort(); this._lookupAc = null; }
    if (this.activeModal) this.activeModal.close();
    if (this.menuCommandIds.length && typeof GM_unregisterMenuCommand === 'function') {
      this.menuCommandIds.forEach(id => {
        try { GM_unregisterMenuCommand(id); } catch {}
      });
      this.menuCommandIds = [];
      this.menuRegistered = false;
    }
    if (this._unsubWords) { this._unsubWords(); this._unsubWords = null; }
    if (this._unsubConfig) { this._unsubConfig(); this._unsubConfig = null; }
    this.youtube.destroy();
    this.store.destroy();
    this.tts.clearCache();
    if (this.overlay.container.isConnected) this.overlay.container.remove();
    if (this.popup.node.isConnected) this.popup.node.remove();
    if (this.playerBar.btnVocab.isConnected) this.playerBar.btnVocab.remove();
    if (this.lightStyleEl && this.lightStyleEl.isConnected) this.lightStyleEl.remove();
  }
}
