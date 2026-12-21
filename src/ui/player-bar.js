import { YT_SELECTORS } from '../config/constants.js';
import { I18n } from '../i18n/i18n.js';
import { DOM } from '../utils/dom.js';

export class YouTubePlayerBar {
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.initButtons();
  }

  initButtons() {
    this.btnVocab = DOM.el('button', 'ytp-button ywc-ytp-btn');
    this.btnVocab.type = 'button';
    this.btnVocab.appendChild(DOM.svg(DOM.icons.book, '0 0 24 24', 26));
    this.btnVocab.onclick = e => {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onOpenVocab();
    };
    this.updateTitles();
  }

  updateTitles() {
    const label = I18n.t('ytp_vocab_title');
    this.btnVocab.title = label;
    this.btnVocab.setAttribute('aria-label', label);
  }

  mount(playerContainer) {
    try {
      const rightControls = playerContainer.querySelector(YT_SELECTORS.RIGHT_CONTROLS);
      if (!rightControls) return;
      if (!rightControls.contains(this.btnVocab)) {
        const settingsBtn = rightControls.querySelector(YT_SELECTORS.SETTINGS_BTN);
        if (settingsBtn && settingsBtn.parentNode) settingsBtn.parentNode.insertBefore(this.btnVocab, settingsBtn);
        else rightControls.appendChild(this.btnVocab);
      }
    } catch (e) { console.warn('[YWC] Mount error:', e); }
  }
}
