import { POS_MAP, THEMES, toHtmlLang } from '../config/constants.js';
import { I18n } from '../i18n/i18n.js';
import { DOM } from '../utils/dom.js';

export class TranslationPopup {
  constructor(callbacks, theme) {
    this.callbacks = callbacks;
    this.node = DOM.el('div', 'ywc-pop');
    this.setTheme(theme);
    this.currentTranslationText = '';
    this.isCopying = false;
    this.copyTimeout = null;
    this._copyGen = 0;
    this.initUI();
  }

  setTheme(theme) {
    this.node.setAttribute('data-ywc-theme', Object.hasOwn(THEMES, theme) ? theme : 'youtube');
  }

  setLanguages(studyLang, nativeLang) {
    if (this.srcEl) this.srcEl.lang = toHtmlLang(studyLang);
    if (this.trEl) this.trEl.lang = toHtmlLang(nativeLang);
  }

  initUI() {
    this.node.setAttribute('role', 'region');
    const head = DOM.el('div', 'ywc-head');
    this.srcEl = DOM.el('div', 'ywc-src');
    this.btnSpeak = DOM.el('button', 'ywc-btn', '🔊');
    this.btnSpeak.type = 'button';
    this.btnSave = DOM.el('button', 'ywc-btn', '⭐');
    this.btnSave.type = 'button';
    this.btnSave.setAttribute('aria-pressed', 'false');
    this.btnClose = DOM.el('button', 'ywc-btn', '❌');
    this.btnClose.type = 'button';
    head.append(this.srcEl, this.btnSpeak, this.btnSave, this.btnClose);

    this.readEl = DOM.el('div', 'ywc-read');
    this.trEl = DOM.el('div', 'ywc-tr ywc-tr-static');
    this.trEl.tabIndex = -1;
    this.trEl.setAttribute('aria-live', 'polite');
    this.altEl = DOM.el('div', 'ywc-dict-row');
    this.dictEl = DOM.el('div', 'ywc-dict');
    const foot = DOM.el('div', 'ywc-foot');
    this.badgeEl = DOM.el('span', 'ywc-badge');
    foot.appendChild(this.badgeEl);

    this.node.append(head, this.readEl, this.trEl, this.altEl, this.dictEl, foot);

    ['pointerdown', 'mousedown', 'click', 'dblclick'].forEach(t => {
      this.node.addEventListener(t, e => e.stopPropagation());
    });
    this.node.addEventListener('wheel', e => e.stopPropagation(), { passive: true });

    this.btnSpeak.onclick = () => this.callbacks.onSpeak();
    this.btnSave.onclick = () => this.callbacks.onToggleSave();
    this.btnClose.onclick = () => this.callbacks.onClose();

    const copyTranslation = async () => {
      if (!this.currentTranslationText || this.isCopying) return;
      const gen = ++this._copyGen;
      const textToCopy = this.currentTranslationText;
      this.isCopying = true;
      let copied = false;
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(textToCopy);
          copied = true;
        }
      } catch {}
      if (gen !== this._copyGen) return;
      if (!copied) {
        try {
          const tmp = DOM.el('textarea');
          tmp.value = textToCopy;
          tmp.setAttribute('readonly', '');
          tmp.style.position = 'fixed';
          tmp.style.opacity = '0';
          tmp.style.pointerEvents = 'none';
          const mountTarget = (typeof document !== 'undefined' && (document.fullscreenElement || document.body)) || null;
          if (mountTarget) {
            mountTarget.appendChild(tmp);
            tmp.focus();
            tmp.select();
            copied = Boolean(document.execCommand && document.execCommand('copy'));
            tmp.remove();
          }
        } catch {}
      }
      if (gen !== this._copyGen) return;
      if (copied) {
        this.trEl.textContent = I18n.t('pop_copied');
        clearTimeout(this.copyTimeout);
        this.copyTimeout = setTimeout(() => {
          if (gen !== this._copyGen) return;
          this.trEl.textContent = this.currentTranslationText;
          this.isCopying = false;
        }, 1000);
      } else {
        this.isCopying = false;
      }
    };
    this.trEl.onclick = copyTranslation;
    this.trEl.addEventListener('keydown', e => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        copyTranslation();
      }
    });

    this.updateLocalization();
  }

  updateLocalization() {
    this.node.setAttribute('aria-label', I18n.t('pop_service'));
    this.btnSpeak.title = I18n.t('btn_speak');
    this.btnSpeak.setAttribute('aria-label', I18n.t('btn_speak'));
    this.btnSave.title = I18n.t('btn_save');
    this.btnSave.setAttribute('aria-label', I18n.t('btn_save'));
    this.btnClose.title = I18n.t('btn_close');
    this.btnClose.setAttribute('aria-label', I18n.t('btn_close'));
    this.trEl.title = this.currentTranslationText ? I18n.t('pop_copy_hint') : '';
  }

  _setTranslationCopyable(copyable) {
    this.trEl.classList.toggle('ywc-tr-static', !copyable);
    if (copyable) {
      this.trEl.tabIndex = 0;
      this.trEl.setAttribute('role', 'button');
      this.trEl.title = I18n.t('pop_copy_hint');
    } else {
      this.trEl.tabIndex = -1;
      if (typeof this.trEl.removeAttribute === 'function') this.trEl.removeAttribute('role');
      this.trEl.title = '';
    }
  }

  resetCopyState() {
    this._copyGen++;
    clearTimeout(this.copyTimeout);
    this.copyTimeout = null;
    this.isCopying = false;
  }

  showLoading(text) {
    this.resetCopyState();
    this.currentTranslationText = '';
    this._setTranslationCopyable(false);
    this.srcEl.textContent = text;
    this.readEl.style.display = 'none';
    this.altEl.style.display = 'none';
    this.trEl.textContent = I18n.t('pop_translating');
    this.dictEl.style.display = 'none';
    this.dictEl.textContent = '';
    this.badgeEl.textContent = I18n.t('pop_polling');
    this.updateSaveButton(this.callbacks.isSaved(text));
    this.node.classList.add('ywc-open');
  }

  setProgress(providerName) {
    if (this.node.classList.contains('ywc-open')) this.badgeEl.textContent = `${providerName}...`;
  }

  showResult(text, res) {
    this.resetCopyState();
    this.currentTranslationText = res.main;
    this._setTranslationCopyable(Boolean(res.main));
    this.srcEl.textContent = text;
    this.trEl.textContent = res.main;
    this.badgeEl.textContent = `${I18n.t('pop_service')}: ${res.providerName}`;

    const read = res.translitSrc || '';
    this.readEl.textContent = read ? `[${read}]` : '';
    this.readEl.style.display = read ? 'block' : 'none';

    this.altEl.textContent = '';
    if (res.alts && res.alts.length) {
      this.altEl.style.display = 'block';
      this.altEl.append(
        DOM.el('span', 'ywc-dict-pos', `${I18n.t('pop_alt_label')}: `),
        document.createTextNode(res.alts.join(', '))
      );
    } else {
      this.altEl.style.display = 'none';
    }

    this.dictEl.textContent = '';
    if (res.dict && res.dict.length > 0) {
      this.dictEl.style.display = 'block';
      res.dict.forEach(item => {
        const row = DOM.el('div', 'ywc-dict-row');
        const rawPos = String(item.pos || '').toLowerCase();
        const posKey = Object.hasOwn(POS_MAP, rawPos) ? POS_MAP[rawPos] : null;
        const posLabel = posKey ? I18n.t(posKey) : I18n.t('pos_other');
        row.append(DOM.el('span', 'ywc-dict-pos', `${posLabel}: `), document.createTextNode(item.terms.join(', ')));
        this.dictEl.appendChild(row);
      });
    } else {
      this.dictEl.style.display = 'none';
    }
    this.updateSaveButton(this.callbacks.isSaved(text));
  }

  showError(text, message) {
    this.resetCopyState();
    this.currentTranslationText = '';
    this._setTranslationCopyable(false);
    this.srcEl.textContent = text;
    this.readEl.style.display = 'none';
    this.altEl.style.display = 'none';
    this.trEl.textContent = I18n.t('pop_failed');
    this.dictEl.style.display = 'block';
    this.dictEl.textContent = '';
    String(message || '').split('\n').filter(Boolean).forEach(msg => {
      const row = DOM.el('div', 'ywc-dict-row', msg);
      row.style.color = 'var(--ywc-err)';
      this.dictEl.appendChild(row);
    });
    this.badgeEl.textContent = I18n.t('pop_fail_badge');
    this.updateSaveButton(this.callbacks.isSaved(text));
  }

  updateSaveButton(isSaved) {
    this.btnSave.textContent = '⭐';
    this.btnSave.classList.toggle('ywc-dim', !isSaved);
    this.btnSave.setAttribute('aria-pressed', isSaved ? 'true' : 'false');
  }

  close() { this.resetCopyState(); this.node.classList.remove('ywc-open'); }
  isOpen() { return this.node.classList.contains('ywc-open'); }
}
