import { PAIR_RE, toHtmlLang } from '../config/constants.js';
import { I18n } from '../i18n/i18n.js';
import { isValidWord, normalizeWordKey, studyLangFromPair } from '../domain/schema.js';
import { AnkiExporter } from '../utils/anki-exporter.js';
import { DOM } from '../utils/dom.js';
import { BaseModal } from './base-modal.js';

const MAX_IMPORT_JSON_BYTES = 5_000_000;
const LIST_PAGE_SIZE = 100;
const LIST_DEBOUNCE_THRESHOLD = 150;

export class VocabularyModal extends BaseModal {
  constructor(opts) {
    super(I18n.t('vocab_title'), {
      theme: opts.theme,
      onOpen: opts.onOpen,
      onClose: opts.onClose,
    });
    this.opts = opts;
    this.cardKeyHandler = null;
    this.clearConfirmTimer = null;
    this.copyBtnTimer = null;
    this._searchDebounceTimer = null;
    this.pairPills = new Map();
    this.exportTa = null;
    this.btnCopy = null;
    this.btnDl = null;
    this.btnDlAll = null;
    this.btnDlJson = null;
    this.btnClear = null;
    this._renderListItems = null;
    this._rebuildFlashcardPanel = null;
    this._cardsDirty = false;
    this._cardsEmpty = true;
    this._listDirty = false;
    this._exportDirty = false;
    this._currentCardKey = '';
    this._currentCardFlipped = false;
    this._activeTab = 'cards';

    this.wordsMap = opts.getWordsMap();
    this.pair = opts.initialPair;
    this.pairs = Object.keys(this.wordsMap)
      .filter(k => PAIR_RE.test(k) && Array.isArray(this.wordsMap[k]) && this.wordsMap[k].some(x => isValidWord(x)))
      .sort();
    if (!this.pairs.includes(this.pair)) this.pairs.unshift(this.pair);
    this.loadPair(this.pair);

    if (typeof this.opts.onOpenSettings === 'function') {
      const btnHdrSettings = DOM.el('button', 'ywc-btn ywc-btn-hdr-settings', '⚙️ ' + I18n.t('btn_settings'));
      btnHdrSettings.type = 'button';
      btnHdrSettings.title = I18n.t('btn_settings');
      btnHdrSettings.onclick = () => {
        this.close({ handoff: true, resumeVideo: false });
        this.opts.onOpenSettings();
      };
      this.actionsWrap.insertBefore(btnHdrSettings, this.btnX);
    }

    this.render();
  }

  pairLabel(p) {
    const [s, n] = String(p).split('-');
    return `${(s || '').toUpperCase()} → ${(n || '').toUpperCase()}`;
  }

  loadPair(pair) {
    this.pair = pair;
    const raw = Object.hasOwn(this.wordsMap, pair) ? this.wordsMap[pair] : null;
    this.list = Array.isArray(raw) ? raw.filter(x => isValidWord(x)) : [];
  }

  _addPairPill(pair) {
    if (this.pairPills.has(pair)) return this.pairPills.get(pair);
    const count = Object.hasOwn(this.wordsMap, pair) && Array.isArray(this.wordsMap[pair])
      ? this.wordsMap[pair].filter(x => isValidWord(x)).length : 0;
    const pill = DOM.el('button', `ywc-pair-pill ${pair === this.pair ? 'active' : ''}`, `${this.pairLabel(pair)} (${count})`);
    pill.type = 'button';
    pill.setAttribute('aria-pressed', pair === this.pair ? 'true' : 'false');
    this.pairPills.set(pair, pill);
    pill.onclick = () => {
      this.pairBar.querySelectorAll('.ywc-pair-pill').forEach(el => {
        el.classList.remove('active');
        el.setAttribute('aria-pressed', 'false');
      });
      pill.classList.add('active');
      pill.setAttribute('aria-pressed', 'true');
      this.switchPair(pair);
    };
    if (this.pairBar) this.pairBar.appendChild(pill);
    return pill;
  }

  _wordsSignature(list) {
    return list.map(x => `${x.w}\u0000${x.tr || ''}\u0000${x.read || ''}\u0000${x.ctx || ''}\u0000${x.url || ''}`).join('\u0001');
  }

  syncExternalWords(wordsMap) {
    const prevSig = this._wordsSignature(this.list);
    this.wordsMap = (wordsMap && typeof wordsMap === 'object' && !Array.isArray(wordsMap)) ? wordsMap : {};
    const externalPairs = Object.keys(this.wordsMap)
      .filter(k => PAIR_RE.test(k) && Array.isArray(this.wordsMap[k]) && this.wordsMap[k].some(x => isValidWord(x)))
      .sort();
    externalPairs.forEach(p => {
      if (!this.pairPills.has(p)) {
        if (!this.pairs.includes(p)) this.pairs.push(p);
        this._addPairPill(p);
      }
    });
    this.pairs.forEach(p => this.updatePairPill(p));
    this.loadPair(this.pair);
    const nextSig = this._wordsSignature(this.list);
    if (nextSig !== prevSig) {
      this._cardsDirty = true;
      if (this._activeTab === 'cards' && this._rebuildFlashcardPanel) {
        this._rebuildFlashcardPanel();
      }
    }
    if (this._activeTab === 'list' && this._renderListItems) {
      this._renderListItems();
      this._listDirty = false;
    } else {
      this._listDirty = true;
    }
    this.refreshExportContent();
  }

  updatePairPill(pair) {
    const pill = this.pairPills.get(pair);
    if (pill) {
      const count = Object.hasOwn(this.wordsMap, pair) && Array.isArray(this.wordsMap[pair])
        ? this.wordsMap[pair].filter(x => isValidWord(x)).length : 0;
      pill.textContent = `${this.pairLabel(pair)} (${count})`;
    }
  }

  refreshExportContent(force = false) {
    if (this.exportTa) {
      if (force || this._activeTab === 'export') {
        this.exportTa.value = AnkiExporter.buildDeckText(
          this.list,
          I18n.t('anki_video_link'),
          studyLangFromPair(this.pair)
        );
        this._exportDirty = false;
      } else {
        this._exportDirty = true;
      }
    }
    const isEmpty = this.list.length === 0;
    const hasAnyWords = Object.keys(this.wordsMap).some(
      k => PAIR_RE.test(k) && Array.isArray(this.wordsMap[k]) && this.wordsMap[k].some(x => isValidWord(x))
    );
    if (this.btnCopy) this.btnCopy.disabled = isEmpty;
    if (this.btnDl) this.btnDl.disabled = isEmpty;
    if (this.btnDlAll) this.btnDlAll.disabled = !hasAnyWords;
    if (this.btnDlJson) this.btnDlJson.disabled = !hasAnyWords;
    if (this.btnClear) this.btnClear.disabled = isEmpty;
  }

  switchPair(pair, keepTab = false) {
    if (this.cardKeyHandler) {
      window.removeEventListener('keydown', this.cardKeyHandler, true);
      this.cardKeyHandler = null;
    }
    clearTimeout(this.clearConfirmTimer);
    this.clearConfirmTimer = null;
    clearTimeout(this.copyBtnTimer);
    this.copyBtnTimer = null;
    clearTimeout(this._searchDebounceTimer);
    this._searchDebounceTimer = null;
    this._currentCardKey = '';
    this._currentCardFlipped = false;
    if (!keepTab) this._activeTab = 'cards';
    if (this.contentWrap) this.contentWrap.remove();
    this.wordsMap = this.opts.getWordsMap();
    this.loadPair(pair);
    this.renderBody();
  }

  render() {
    this.pairBar = DOM.el('div', 'ywc-pair-bar');
    this.pairs.forEach(p => this._addPairPill(p));
    this.modal.appendChild(this.pairBar);

    this.renderBody();
  }

  renderBody() {
    this.contentWrap = DOM.el('div');
    const tabs = DOM.el('div', 'ywc-tabs');
    tabs.setAttribute('role', 'tablist');
    const tabOrder = ['cards', 'list', 'export'];
    const tabBtns = {
      cards: DOM.el('button', 'ywc-tab', I18n.t('tab_cards')),
      list: DOM.el('button', 'ywc-tab', I18n.t('tab_list')),
      export: DOM.el('button', 'ywc-tab', I18n.t('tab_export')),
    };
    tabOrder.forEach(name => {
      const b = tabBtns[name];
      b.type = 'button';
      b.id = `ywc-vocab-tab-${name}`;
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-controls', `ywc-vocab-panel-${name}`);
    });
    tabs.append(tabBtns.cards, tabBtns.list, tabBtns.export);

    const panels = {
      cards: this.createFlashcardTab(),
      list: this.createListTab(),
      export: this.createExportTab(),
    };
    tabOrder.forEach(name => {
      const p = panels[name];
      p.id = `ywc-vocab-panel-${name}`;
      p.setAttribute('role', 'tabpanel');
      p.setAttribute('aria-labelledby', `ywc-vocab-tab-${name}`);
    });
    this._cardsDirty = false;

    this._rebuildFlashcardPanel = () => {
      if (this.cardKeyHandler) {
        window.removeEventListener('keydown', this.cardKeyHandler, true);
        this.cardKeyHandler = null;
      }
      const oldPanel = panels.cards;
      const nextPanel = this.createFlashcardTab();
      nextPanel.id = 'ywc-vocab-panel-cards';
      nextPanel.setAttribute('role', 'tabpanel');
      nextPanel.setAttribute('aria-labelledby', 'ywc-vocab-tab-cards');
      nextPanel.classList.toggle('active', this._activeTab === 'cards');
      if (oldPanel && oldPanel.parentNode === this.contentWrap) {
        this.contentWrap.insertBefore(nextPanel, oldPanel);
        oldPanel.remove();
      }
      panels.cards = nextPanel;
      this._cardsDirty = false;
      if (this._activeTab === 'cards' && this.cardKeyHandler) {
        window.removeEventListener('keydown', this.cardKeyHandler, true);
        window.addEventListener('keydown', this.cardKeyHandler, true);
      }
    };

    const activateTab = name => {
      this._activeTab = name;
      if (name === 'cards' && this._cardsDirty && this._rebuildFlashcardPanel) {
        this._rebuildFlashcardPanel();
      }
      if (name === 'export' && this._exportDirty) {
        this.refreshExportContent(true);
      }
      if (name === 'list' && this._listDirty && this._renderListItems) {
        this._renderListItems();
        this._listDirty = false;
      }
      Object.entries(tabBtns).forEach(([k, b]) => {
        const isActive = k === name;
        b.classList.toggle('active', isActive);
        b.setAttribute('aria-selected', isActive ? 'true' : 'false');
        b.tabIndex = isActive ? 0 : -1;
      });
      Object.entries(panels).forEach(([k, p]) => p.classList.toggle('active', k === name));
      if (this.cardKeyHandler) {
        window.removeEventListener('keydown', this.cardKeyHandler, true);
        if (name === 'cards') window.addEventListener('keydown', this.cardKeyHandler, true);
      }
    };

    tabOrder.forEach((name, i) => {
      tabBtns[name].onclick = () => activateTab(name);
      tabBtns[name].addEventListener('keydown', e => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return;
        e.preventDefault();
        const nextIdx = e.key === 'Home' ? 0
          : e.key === 'End' ? tabOrder.length - 1
          : (i + (e.key === 'ArrowRight' ? 1 : -1) + tabOrder.length) % tabOrder.length;
        const nextName = tabOrder[nextIdx];
        activateTab(nextName);
        tabBtns[nextName].focus();
      });
    });

    activateTab(this._activeTab || 'cards');
    this.contentWrap.append(tabs, panels.cards, panels.list, panels.export);
    this.modal.appendChild(this.contentWrap);
  }

  createFlashcardTab() {
    const fcContent = DOM.el('div', 'ywc-tab-content');
    if (this.list.length === 0) {
      this._cardsEmpty = true;
      this._currentCardKey = '';
      this._currentCardFlipped = false;
      fcContent.appendChild(DOM.el('div', 'ywc-desc', I18n.t('vocab_empty')));
      return fcContent;
    }
    this._cardsEmpty = false;
    const [pairStudy, pairNative] = String(this.pair).split('-');
    const shuffled = [...this.list];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    // Preserve the currently studied card across background sync rebuilds if it still exists.
    let idx = 0;
    let isFlipped = false;
    if (this._currentCardKey) {
      const keepIdx = shuffled.findIndex(x => normalizeWordKey(x.w, pairStudy) === this._currentCardKey);
      if (keepIdx >= 0) {
        if (keepIdx > 0) [shuffled[0], shuffled[keepIdx]] = [shuffled[keepIdx], shuffled[0]];
        isFlipped = this._currentCardFlipped;
      }
    }
    const cardBox = DOM.el('div', 'ywc-card-box');
    cardBox.tabIndex = 0;
    cardBox.setAttribute('role', 'button');
    cardBox.setAttribute('aria-label', I18n.t('btn_flip'));
    const wEl = DOM.el('div', 'ywc-card-word');
    wEl.lang = toHtmlLang(pairStudy);
    const readEl = DOM.el('div', 'ywc-read');
    const trEl = DOM.el('div', 'ywc-card-tr');
    trEl.lang = toHtmlLang(pairNative);
    const ctxEl = DOM.el('div', 'ywc-card-ctx');
    ctxEl.lang = toHtmlLang(pairStudy);
    const urlEl = DOM.el('a', 'ywc-link ywc-card-url');
    const hintEl = DOM.el('div', 'ywc-card-hint');
    cardBox.append(wEl, readEl, trEl, ctxEl, urlEl, hintEl);

    const renderCard = () => {
      const item = shuffled[idx];
      this._currentCardKey = item ? normalizeWordKey(item.w, pairStudy) : '';
      this._currentCardFlipped = isFlipped;
      wEl.textContent = item.w;
      if (isFlipped) {
        if (item.read) {
          readEl.textContent = `[${item.read}]`;
          readEl.style.display = 'block';
        } else {
          readEl.style.display = 'none';
        }
        trEl.style.display = 'block';
        ctxEl.style.display = 'block';
        trEl.textContent = item.tr;
        DOM.safeHighlight(ctxEl, item.ctx, item.w, pairStudy);
        const safeUrl = DOM.parseSafeVideoUrl(item.url);
        if (safeUrl) {
          urlEl.style.display = 'inline-flex';
          urlEl.href = safeUrl; urlEl.target = '_blank'; urlEl.rel = 'noopener noreferrer';
          urlEl.textContent = I18n.t('watch_moment');
          urlEl.onclick = e => e.stopPropagation();
        } else urlEl.style.display = 'none';
        hintEl.textContent = `${idx + 1} / ${shuffled.length} ${I18n.t('card_trans_shown')}`;
      } else {
        readEl.style.display = 'none';
        trEl.style.display = 'none';
        ctxEl.style.display = 'none';
        urlEl.style.display = 'none';
        hintEl.textContent = `${idx + 1} / ${shuffled.length} ${I18n.t('card_check_hint')}`;
      }
    };
    const flipCard = () => { isFlipped = !isFlipped; renderCard(); };
    const nextCard = () => { idx = (idx + 1) % shuffled.length; isFlipped = false; renderCard(); };
    const prevCard = () => { idx = (idx - 1 + shuffled.length) % shuffled.length; isFlipped = false; renderCard(); };
    const speakCurrentCard = () => {
      const item = shuffled[idx];
      if (item && typeof this.opts.onSpeak === 'function') {
        this.opts.onSpeak(item.w, pairStudy);
      }
    };
    const deleteCurrentCard = () => {
      const item = shuffled[idx];
      if (!item) return;
      this.list = this.opts.onDeleteWord(item.w, this.pair);
      this.wordsMap = this.opts.getWordsMap();
      this.updatePairPill(this.pair);
      this._listDirty = true;
      this.refreshExportContent();
      shuffled.splice(idx, 1);
      if (shuffled.length === 0) {
        this._cardsEmpty = true;
        this._currentCardKey = '';
        this._currentCardFlipped = false;
        if (this.cardKeyHandler) {
          window.removeEventListener('keydown', this.cardKeyHandler, true);
          this.cardKeyHandler = null;
        }
        fcContent.textContent = '';
        fcContent.appendChild(DOM.el('div', 'ywc-desc', I18n.t('vocab_empty')));
        this.modal.focus();
        return;
      }
      if (idx >= shuffled.length) idx = 0;
      isFlipped = false;
      renderCard();
    };

    cardBox.onclick = flipCard;
    renderCard();

    const navBar = DOM.el('div', 'ywc-card-nav');
    const btnPrev = DOM.el('button', 'ywc-btn', I18n.t('btn_prev')); btnPrev.type = 'button'; btnPrev.onclick = prevCard;
    const btnFlip = DOM.el('button', 'ywc-btn', I18n.t('btn_flip')); btnFlip.type = 'button'; btnFlip.onclick = flipCard;
    const btnNext = DOM.el('button', 'ywc-btn ywc-act', I18n.t('btn_next')); btnNext.type = 'button'; btnNext.onclick = nextCard;
    navBar.append(btnPrev, btnFlip, btnNext);

    if (typeof this.opts.onSpeak === 'function') {
      const btnSpeak = DOM.el('button', 'ywc-btn', '🔊');
      btnSpeak.type = 'button';
      btnSpeak.title = I18n.t('btn_speak');
      btnSpeak.setAttribute('aria-label', I18n.t('btn_speak'));
      btnSpeak.onclick = speakCurrentCard;
      navBar.appendChild(btnSpeak);
    }

    const btnDel = DOM.el('button', 'ywc-btn ywc-btn-danger-ghost', '🗑');
    btnDel.type = 'button';
    btnDel.title = I18n.t('btn_delete_word');
    btnDel.setAttribute('aria-label', I18n.t('btn_delete_word'));
    btnDel.onclick = deleteCurrentCard;
    navBar.appendChild(btnDel);

    const subHint = DOM.el('div', 'ywc-card-subhint', I18n.t('card_subhint'));
    const warn = DOM.el('div', 'ywc-backup-warn', I18n.t('backup_warning'));
    fcContent.append(cardBox, navBar, subHint, warn);

    this.cardKeyHandler = e => {
      if (!fcContent.classList.contains('active')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      const t = path.includes(this.host) ? (this.shadow.activeElement || e.target) : e.target;
      const tag = (t && t.tagName) ? t.tagName : '';
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(tag)) return;
      if ((e.code === 'Space' || e.code === 'Enter') && (tag === 'BUTTON' || tag === 'A')) return;
      if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); e.stopPropagation(); flipCard(); }
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') { e.preventDefault(); e.stopPropagation(); nextCard(); }
      else if (e.code === 'ArrowLeft' || e.code === 'KeyA') { e.preventDefault(); e.stopPropagation(); prevCard(); }
      else if (e.code === 'KeyS') { e.preventDefault(); e.stopPropagation(); speakCurrentCard(); }
    };
    return fcContent;
  }

  createListTab() {
    const listContent = DOM.el('div', 'ywc-tab-content');
    const searchInp = DOM.el('input', 'ywc-input ywc-search-input');
    searchInp.type = 'search';
    searchInp.placeholder = I18n.t('search_placeholder');
    searchInp.setAttribute('aria-label', I18n.t('search_placeholder'));

    const rowsWrap = DOM.el('div', 'ywc-word-list');
    const [pairStudy, pairNative] = String(this.pair).split('-');
    let visibleLimit = LIST_PAGE_SIZE;

    const renderRows = ({ resetLimit = false } = {}) => {
      if (resetLimit) visibleLimit = LIST_PAGE_SIZE;
      rowsWrap.textContent = '';
      if (!this.list.length) {
        rowsWrap.appendChild(DOM.el('div', 'ywc-desc', I18n.t('vocab_empty')));
        return;
      }
      const qStudy = normalizeWordKey(searchInp.value, pairStudy);
      const qNative = normalizeWordKey(searchInp.value, pairNative);
      const qRead = normalizeWordKey(searchInp.value, 'en');
      const filtered = (qStudy || qNative || qRead)
        ? this.list.filter(item => (
          (qStudy && normalizeWordKey(item.w, pairStudy).includes(qStudy))
          || (qNative && normalizeWordKey(item.tr, pairNative).includes(qNative))
          || (qRead && normalizeWordKey(item.read, 'en').includes(qRead))
          || (qStudy && normalizeWordKey(item.ctx, pairStudy).includes(qStudy))
        ))
        : this.list;

      if (!filtered.length) {
        rowsWrap.appendChild(DOM.el('div', 'ywc-desc', I18n.t('list_no_matches')));
        return;
      }

      // Show newest words first and cap initial DOM nodes for large dictionaries.
      const reversed = [...filtered].reverse();
      const slice = reversed.slice(0, visibleLimit);
      slice.forEach(item => {
        const row = DOM.el('div', 'ywc-word-row');
        const main = DOM.el('div', 'ywc-word-row-main');

        const headLine = DOM.el('div', 'ywc-word-row-head');
        const wSpan = DOM.el('span', 'ywc-word-row-w', item.w);
        wSpan.lang = toHtmlLang(pairStudy);
        headLine.appendChild(wSpan);
        if (item.read) {
          headLine.appendChild(DOM.el('span', 'ywc-word-row-read', `[${item.read}]`));
        }
        main.appendChild(headLine);

        if (item.tr) {
          const trEl = DOM.el('div', 'ywc-word-row-tr', item.tr);
          trEl.lang = toHtmlLang(pairNative);
          main.appendChild(trEl);
        }

        if (item.ctx) {
          const ctxEl = DOM.el('div', 'ywc-word-row-ctx');
          ctxEl.lang = toHtmlLang(pairStudy);
          DOM.safeHighlight(ctxEl, item.ctx, item.w, pairStudy);
          main.appendChild(ctxEl);
        }

        const actions = DOM.el('div', 'ywc-word-row-actions');
        const safeUrl = DOM.parseSafeVideoUrl(item.url);
        if (safeUrl) {
          const link = DOM.el('a', 'ywc-mini ywc-link', '▶');
          link.href = safeUrl;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.title = I18n.t('watch_moment');
          link.setAttribute('aria-label', I18n.t('watch_moment'));
          actions.appendChild(link);
        }

        if (typeof this.opts.onSpeak === 'function') {
          const btnSpeak = DOM.el('button', 'ywc-mini', '🔊');
          btnSpeak.type = 'button';
          btnSpeak.title = I18n.t('btn_speak');
          btnSpeak.setAttribute('aria-label', I18n.t('btn_speak'));
          btnSpeak.onclick = () => this.opts.onSpeak(item.w, pairStudy);
          actions.appendChild(btnSpeak);
        }

        const btnDel = DOM.el('button', 'ywc-mini ywc-btn-danger-ghost', '🗑');
        btnDel.type = 'button';
        btnDel.title = I18n.t('btn_delete_word');
        btnDel.setAttribute('aria-label', I18n.t('btn_delete_word'));
        btnDel.onclick = () => {
          this.list = this.opts.onDeleteWord(item.w, this.pair);
          this.wordsMap = this.opts.getWordsMap();
          this._cardsDirty = true;
          this.updatePairPill(this.pair);
          this.refreshExportContent();
          renderRows();
        };
        actions.appendChild(btnDel);

        row.append(main, actions);
        rowsWrap.appendChild(row);
      });

      const remaining = reversed.length - slice.length;
      if (remaining > 0) {
        const btnMore = DOM.el('button', 'ywc-btn ywc-list-more', `${I18n.t('list_show_more')} (+${remaining})`);
        btnMore.type = 'button';
        btnMore.onclick = () => {
          visibleLimit += LIST_PAGE_SIZE;
          renderRows();
        };
        rowsWrap.appendChild(btnMore);
      }
    };

    searchInp.oninput = () => {
      clearTimeout(this._searchDebounceTimer);
      this._searchDebounceTimer = null;
      if (this.list.length > LIST_DEBOUNCE_THRESHOLD) {
        this._searchDebounceTimer = setTimeout(() => {
          this._searchDebounceTimer = null;
          if (!this.isClosed) renderRows({ resetLimit: true });
        }, 100);
      } else {
        renderRows({ resetLimit: true });
      }
    };
    this._renderListItems = () => renderRows();
    if (this._activeTab === 'list') {
      renderRows({ resetLimit: true });
      this._listDirty = false;
    } else {
      this._listDirty = true;
    }
    listContent.append(searchInp, rowsWrap);
    return listContent;
  }

  downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = DOM.el('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  createExportTab() {
    const exContent = DOM.el('div', 'ywc-tab-content');
    const ta = DOM.el('textarea', 'ywc-input');
    ta.style.height = '20vh';
    ta.style.fontFamily = 'monospace';
    ta.style.fontSize = '12px';
    ta.readOnly = true;
    this.exportTa = ta;

    const exBar = DOM.el('div', 'ywc-foot');
    const btnCopy = DOM.el('button', 'ywc-btn', I18n.t('btn_copy'));
    btnCopy.type = 'button';
    this.btnCopy = btnCopy;
    btnCopy.onclick = async () => {
      if (this.list.length === 0) return;
      if (this._exportDirty) this.refreshExportContent(true);
      let copied = false;
      try {
        await navigator.clipboard.writeText(ta.value);
        copied = true;
      } catch {
        try {
          ta.focus();
          ta.select();
          copied = document.execCommand('copy');
        } catch {}
      }
      if (copied && !this.isClosed && btnCopy.isConnected) {
        btnCopy.textContent = I18n.t('btn_copied');
        clearTimeout(this.copyBtnTimer);
        this.copyBtnTimer = setTimeout(() => {
          if (!this.isClosed && btnCopy.isConnected) btnCopy.textContent = I18n.t('btn_copy');
        }, 2000);
      }
    };

    const btnDl = DOM.el('button', 'ywc-btn ywc-act', I18n.t('btn_dl_anki'));
    btnDl.type = 'button';
    this.btnDl = btnDl;
    btnDl.onclick = () => {
      if (this.list.length === 0) return;
      if (this._exportDirty) this.refreshExportContent(true);
      const blob = new Blob([ta.value], { type: 'text/plain;charset=utf-8' });
      this.downloadBlob(blob, AnkiExporter.safeDeckFilename(this.pair));
    };

    const btnDlAll = DOM.el('button', 'ywc-btn', I18n.t('btn_dl_all'));
    btnDlAll.type = 'button';
    this.btnDlAll = btnDlAll;
    btnDlAll.onclick = () => {
      const { blob } = AnkiExporter.buildBackupZip(this.opts.getWordsMap(), I18n.t('anki_video_link'));
      if (!blob) return;
      this.downloadBlob(blob, `youtube-words-backup-${DOM.today()}.zip`);
    };

    const btnDlJson = DOM.el('button', 'ywc-btn', I18n.t('btn_dl_json'));
    btnDlJson.type = 'button';
    this.btnDlJson = btnDlJson;
    btnDlJson.onclick = () => {
      const rawMap = this.opts.getWordsMap();
      const cleanWords = {};
      if (rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)) {
        Object.keys(rawMap).sort().forEach(p => {
          if (!PAIR_RE.test(p) || !Array.isArray(rawMap[p])) return;
          const valid = rawMap[p].filter(x => isValidWord(x));
          if (valid.length) cleanWords[p] = valid;
        });
      }
      const payload = {
        format: 'yt-word-catcher-backup',
        version: 1,
        exportedAt: new Date().toISOString(),
        words: cleanWords,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
      this.downloadBlob(blob, `youtube-words-backup-${DOM.today()}.json`);
    };

    const importStatus = DOM.el('div', 'ywc-import-status');
    let btnImportJson = null;
    if (typeof this.opts.onImportBackup === 'function') {
      const fileInp = DOM.el('input');
      fileInp.type = 'file';
      fileInp.accept = '.json,application/json';
      fileInp.style.display = 'none';
      fileInp.onchange = async () => {
        const file = fileInp.files && fileInp.files[0];
        fileInp.value = '';
        if (!file) return;
        if (file.size > MAX_IMPORT_JSON_BYTES) {
          importStatus.textContent = I18n.t('import_err');
          importStatus.className = 'ywc-import-status ywc-import-err';
          return;
        }
        try {
          const text = await file.text();
          if (this.isClosed) return;
          const parsed = JSON.parse(text);
          const res = this.opts.onImportBackup(parsed);
          if (this.isClosed) return;
          if (!res || !res.valid) {
            importStatus.textContent = I18n.t('import_err');
            importStatus.className = 'ywc-import-status ywc-import-err';
            return;
          }
          if (res.added > 0 && typeof this.opts.onFlushWrite === 'function') {
            const persisted = await this.opts.onFlushWrite();
            if (this.isClosed) return;
            if (persisted === false) {
              this.syncExternalWords(this.opts.getWordsMap());
              importStatus.textContent = I18n.t('storage_write_err');
              importStatus.className = 'ywc-import-status ywc-import-err';
              return;
            }
          }
          this.syncExternalWords(this.opts.getWordsMap());
          importStatus.textContent = `${I18n.t('import_ok')}: +${res.added} (${res.skipped} ${I18n.t('import_skipped')})`;
          importStatus.className = 'ywc-import-status ywc-import-ok';
        } catch {
          if (this.isClosed) return;
          importStatus.textContent = I18n.t('import_err');
          importStatus.className = 'ywc-import-status ywc-import-err';
        }
      };

      btnImportJson = DOM.el('button', 'ywc-btn', I18n.t('btn_import_json'));
      btnImportJson.type = 'button';
      btnImportJson.onclick = () => fileInp.click();
      exContent.appendChild(fileInp);
    }

    const btnClear = DOM.el('button', 'ywc-btn', I18n.t('btn_clear_vocab'));
    btnClear.type = 'button';
    this.btnClear = btnClear;
    let clearArmed = false;
    const resetClearButton = () => {
      clearArmed = false;
      clearTimeout(this.clearConfirmTimer);
      this.clearConfirmTimer = null;
      btnClear.textContent = I18n.t('btn_clear_vocab');
      btnClear.classList.remove('ywc-btn-danger');
    };
    btnClear.onclick = () => {
      if (this.list.length === 0) return;
      if (!clearArmed) {
        clearArmed = true;
        btnClear.textContent = I18n.t('btn_clear_confirm');
        btnClear.classList.add('ywc-btn-danger');
        clearTimeout(this.clearConfirmTimer);
        this.clearConfirmTimer = setTimeout(resetClearButton, 4000);
        return;
      }
      resetClearButton();
      this.opts.onClearPair(this.pair);
      this.wordsMap = this.opts.getWordsMap();
      this.list = [];
      this.updatePairPill(this.pair);
      this.switchPair(this.pair, true);
      this.modal.focus();
    };

    this.refreshExportContent(false);
    exBar.append(btnCopy, btnDl, btnDlAll, btnDlJson);
    if (btnImportJson) exBar.appendChild(btnImportJson);
    exBar.appendChild(btnClear);
    exContent.append(ta, exBar, importStatus);
    return exContent;
  }

  close(opts = {}) {
    if (this.cardKeyHandler) {
      window.removeEventListener('keydown', this.cardKeyHandler, true);
      this.cardKeyHandler = null;
    }
    clearTimeout(this.clearConfirmTimer);
    this.clearConfirmTimer = null;
    clearTimeout(this.copyBtnTimer);
    this.copyBtnTimer = null;
    clearTimeout(this._searchDebounceTimer);
    this._searchDebounceTimer = null;
    super.close(opts);
  }
}
