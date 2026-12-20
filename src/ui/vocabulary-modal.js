import { PAIR_RE, toHtmlLang } from '../config/constants.js';
import { I18n } from '../i18n/i18n.js';
import { isValidWord, studyLangFromPair } from '../domain/schema.js';
import { AnkiExporter } from '../utils/anki-exporter.js';
import { DOM } from '../utils/dom.js';
import { BaseModal } from './base-modal.js';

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
    this.pairPills = new Map();
    this.exportTa = null;
    this.btnCopy = null;
    this.btnDl = null;
    this.btnDlAll = null;
    this.btnClear = null;

    this.wordsMap = opts.getWordsMap();
    this.pair = opts.initialPair;
    this.pairs = Object.keys(this.wordsMap)
      .filter(k => PAIR_RE.test(k) && Array.isArray(this.wordsMap[k]) && this.wordsMap[k].length)
      .sort();
    if (!this.pairs.includes(this.pair)) this.pairs.unshift(this.pair);
    this.loadPair(this.pair);

    const btnHdrSettings = DOM.el('button', 'ywc-btn ywc-btn-hdr-settings', '⚙️ ' + I18n.t('btn_settings'));
    btnHdrSettings.title = I18n.t('btn_settings');
    btnHdrSettings.onclick = () => {
      this.close({ handoff: true, resumeVideo: false });
      this.opts.onOpenSettings();
    };
    this.actionsWrap.insertBefore(btnHdrSettings, this.btnX);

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
    this.pairPills.set(pair, pill);
    pill.onclick = () => {
      this.pairBar.querySelectorAll('.ywc-pair-pill').forEach(el => el.classList.remove('active'));
      pill.classList.add('active');
      this.switchPair(pair);
    };
    if (this.pairBar) this.pairBar.appendChild(pill);
    return pill;
  }

  syncExternalWords(wordsMap) {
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

  refreshExportContent() {
    if (this.exportTa) {
      this.exportTa.value = AnkiExporter.buildDeckText(
        this.list,
        I18n.t('anki_video_link'),
        studyLangFromPair(this.pair)
      );
    }
    const isEmpty = this.list.length === 0;
    const hasAnyWords = Object.keys(this.wordsMap).some(
      k => PAIR_RE.test(k) && Array.isArray(this.wordsMap[k]) && this.wordsMap[k].length > 0
    );
    if (this.btnCopy) this.btnCopy.disabled = isEmpty;
    if (this.btnDl) this.btnDl.disabled = isEmpty;
    if (this.btnDlAll) this.btnDlAll.disabled = !hasAnyWords;
    if (this.btnClear) this.btnClear.disabled = isEmpty;
  }

  switchPair(pair) {
    if (this.cardKeyHandler) {
      window.removeEventListener('keydown', this.cardKeyHandler, true);
      this.cardKeyHandler = null;
    }
    clearTimeout(this.clearConfirmTimer);
    this.clearConfirmTimer = null;
    clearTimeout(this.copyBtnTimer);
    this.copyBtnTimer = null;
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
    const tabFcBtn = DOM.el('button', 'ywc-tab active', I18n.t('tab_cards'));
    const tabExBtn = DOM.el('button', 'ywc-tab', I18n.t('tab_export'));
    tabs.append(tabFcBtn, tabExBtn);
    const fcContent = this.createFlashcardTab();
    const exContent = this.createExportTab();
    tabFcBtn.onclick = () => {
      tabExBtn.classList.remove('active'); tabFcBtn.classList.add('active');
      exContent.classList.remove('active'); fcContent.classList.add('active');
      if (this.cardKeyHandler) window.addEventListener('keydown', this.cardKeyHandler, true);
    };
    tabExBtn.onclick = () => {
      tabFcBtn.classList.remove('active'); tabExBtn.classList.add('active');
      fcContent.classList.remove('active'); exContent.classList.add('active');
      if (this.cardKeyHandler) window.removeEventListener('keydown', this.cardKeyHandler, true);
    };
    this.contentWrap.append(tabs, fcContent, exContent);
    this.modal.appendChild(this.contentWrap);
  }

  createFlashcardTab() {
    const fcContent = DOM.el('div', 'ywc-tab-content active');
    if (this.list.length === 0) {
      fcContent.appendChild(DOM.el('div', 'ywc-desc', I18n.t('vocab_empty')));
      return fcContent;
    }
    const shuffled = [...this.list];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    let idx = 0, isFlipped = false;
    const [pairStudy, pairNative] = String(this.pair).split('-');
    const cardBox = DOM.el('div', 'ywc-card-box');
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
    const deleteCurrentCard = () => {
      const item = shuffled[idx];
      if (!item) return;
      this.list = this.opts.onDeleteWord(item.w, this.pair);
      this.wordsMap = this.opts.getWordsMap();
      this.updatePairPill(this.pair);
      this.refreshExportContent();
      shuffled.splice(idx, 1);
      if (shuffled.length === 0) {
        if (this.cardKeyHandler) {
          window.removeEventListener('keydown', this.cardKeyHandler, true);
          this.cardKeyHandler = null;
        }
        fcContent.textContent = '';
        fcContent.appendChild(DOM.el('div', 'ywc-desc', I18n.t('vocab_empty')));
        return;
      }
      if (idx >= shuffled.length) idx = 0;
      isFlipped = false;
      renderCard();
    };

    cardBox.onclick = flipCard;
    renderCard();

    const navBar = DOM.el('div', 'ywc-card-nav');
    const btnPrev = DOM.el('button', 'ywc-btn', I18n.t('btn_prev')); btnPrev.onclick = prevCard;
    const btnFlip = DOM.el('button', 'ywc-btn', I18n.t('btn_flip')); btnFlip.onclick = flipCard;
    const btnNext = DOM.el('button', 'ywc-btn ywc-act', I18n.t('btn_next')); btnNext.onclick = nextCard;
    const btnDel = DOM.el('button', 'ywc-btn ywc-btn-danger-ghost', '🗑');
    btnDel.title = I18n.t('btn_delete_word');
    btnDel.onclick = deleteCurrentCard;
    navBar.append(btnPrev, btnFlip, btnNext, btnDel);

    const subHint = DOM.el('div', 'ywc-card-subhint', I18n.t('card_subhint'));
    const warn = DOM.el('div', 'ywc-backup-warn', I18n.t('backup_warning'));
    fcContent.append(cardBox, navBar, subHint, warn);

    this.cardKeyHandler = e => {
      if (!fcContent.classList.contains('active')) return;
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      // Resolve the real focused element inside our closed shadow tree.
      const t = path.includes(this.host) ? (this.shadow.activeElement || e.target) : e.target;
      const tag = (t && t.tagName) ? t.tagName : '';
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(tag)) return;
      if ((e.code === 'Space' || e.code === 'Enter') && tag === 'BUTTON') return;
      if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); e.stopPropagation(); flipCard(); }
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') { e.preventDefault(); e.stopPropagation(); nextCard(); }
      else if (e.code === 'ArrowLeft' || e.code === 'KeyA') { e.preventDefault(); e.stopPropagation(); prevCard(); }
    };
    window.addEventListener('keydown', this.cardKeyHandler, true);
    return fcContent;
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
    ta.style.height = '22vh';
    ta.style.fontFamily = 'monospace';
    ta.style.fontSize = '12px';
    ta.readOnly = true;
    this.exportTa = ta;

    const exBar = DOM.el('div', 'ywc-foot');
    const btnCopy = DOM.el('button', 'ywc-btn', I18n.t('btn_copy'));
    this.btnCopy = btnCopy;
    btnCopy.onclick = async () => {
      if (this.list.length === 0) return;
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
      if (copied) {
        btnCopy.textContent = I18n.t('btn_copied');
        clearTimeout(this.copyBtnTimer);
        this.copyBtnTimer = setTimeout(() => { btnCopy.textContent = I18n.t('btn_copy'); }, 2000);
      }
    };

    const btnDl = DOM.el('button', 'ywc-btn ywc-act', I18n.t('btn_dl_anki'));
    this.btnDl = btnDl;
    btnDl.onclick = () => {
      if (this.list.length === 0) return;
      const blob = new Blob([ta.value], { type: 'text/plain;charset=utf-8' });
      this.downloadBlob(blob, AnkiExporter.safeDeckFilename(this.pair));
    };

    const btnDlAll = DOM.el('button', 'ywc-btn', I18n.t('btn_dl_all'));
    this.btnDlAll = btnDlAll;
    btnDlAll.onclick = () => {
      const { blob } = AnkiExporter.buildBackupZip(this.opts.getWordsMap(), I18n.t('anki_video_link'));
      if (!blob) return;
      this.downloadBlob(blob, `youtube-words-backup-${DOM.today()}.zip`);
    };

    const btnClear = DOM.el('button', 'ywc-btn', I18n.t('btn_clear_vocab'));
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
      this.switchPair(this.pair);
    };

    this.refreshExportContent();
    exBar.append(btnCopy, btnDl, btnDlAll, btnClear);
    exContent.append(ta, exBar);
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
    super.close(opts);
  }
}
