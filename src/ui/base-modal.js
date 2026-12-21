import { THEMES } from '../config/constants.js';
import { I18n } from '../i18n/i18n.js';
import { DOM } from '../utils/dom.js';
import { StyleInjector } from './styles.js';

/**
 * Base modal isolated inside a closed Shadow DOM so host page scripts cannot
 * inspect sensitive inputs such as the DeepL API key.
 */
export class BaseModal {
  constructor(titleText, lifecycle = {}) {
    this._lifecycle = lifecycle;
    this._prevActiveElement = (typeof document !== 'undefined' && document.activeElement) ? document.activeElement : null;
    this._lifecycle.onOpen?.(this);

    this.prevBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    this.host = DOM.el('div', 'ywc-modal-host');
    this.setTheme(lifecycle.theme || 'youtube');
    this.shadow = this.host.attachShadow({ mode: 'closed' });

    const style = DOM.el('style');
    style.textContent = StyleInjector.getModalCss();
    this.shadow.appendChild(style);

    this.overlay = DOM.el('div', 'ywc-overlay');
    this.modal = DOM.el('div', 'ywc-modal');
    this.modal.tabIndex = -1;
    this.modal.setAttribute('role', 'dialog');
    this.modal.setAttribute('aria-modal', 'true');
    this.modal.setAttribute('aria-labelledby', 'ywc-modal-title');

    const head = DOM.el('div', 'ywc-modal-title');
    this.titleEl = DOM.el('span', null, titleText);
    this.titleEl.id = 'ywc-modal-title';
    head.append(this.titleEl);

    this.actionsWrap = DOM.el('div', 'ywc-modal-actions');
    this.btnX = DOM.el('button', 'ywc-btn', '❌');
    this.btnX.type = 'button';
    this.btnX.title = I18n.t('btn_close');
    this.btnX.setAttribute('aria-label', I18n.t('btn_close'));
    this.actionsWrap.appendChild(this.btnX);
    head.appendChild(this.actionsWrap);

    this.headEl = head;
    this.modal.appendChild(head);
    this.overlay.appendChild(this.modal);
    this.shadow.appendChild(this.overlay);
    this.isClosed = false;
    this.domObserver = null;

    this.keyHandler = this.onKeyDown.bind(this);
    this.overlay.onclick = e => { if (e.target === this.overlay) this.close(); };
    this.btnX.onclick = () => this.close();

    this.overlay.addEventListener('wheel', e => e.stopPropagation(), { passive: true });
    this.modal.addEventListener('keydown', e => {
      if (e.key !== 'Escape') e.stopPropagation();
    });
    this.modal.addEventListener('keyup', e => e.stopPropagation());
    this.modal.addEventListener('keypress', e => e.stopPropagation());

    window.addEventListener('keydown', this.keyHandler, true);
    this.onNavigateHandler = () => this.close({ handoff: false, resumeVideo: false });
    window.addEventListener('yt-navigate-finish', this.onNavigateHandler, { once: true });

    this.mountTo = target => {
      if (!target || this.isClosed) return;
      // Disconnect before moving so relocating the host does not trigger close().
      if (this.domObserver) this.domObserver.disconnect();
      if (this.host.parentNode !== target) target.appendChild(this.host);
      this.domObserver = new MutationObserver(() => {
        if (!this.host.isConnected) this.close();
      });
      this.domObserver.observe(target, { childList: true });
    };

    this.onFullscreenHandler = () => {
      const target = document.fullscreenElement || document.body;
      this.mountTo(target);
    };
    document.addEventListener('fullscreenchange', this.onFullscreenHandler);

    const root = document.fullscreenElement || document.body;
    this.mountTo(root);
    this.modal.focus();
  }

  setTheme(theme) {
    this.host.setAttribute('data-ywc-theme', Object.hasOwn(THEMES, theme) ? theme : 'youtube');
  }

  setTitle(t) { this.titleEl.textContent = t; }

  onKeyDown(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.close();
      return;
    }
    if (e.key === 'Tab') {
      const isVisible = el => {
        if (typeof el.getClientRects === 'function') {
          return el.getClientRects().length > 0;
        }
        let cur = el;
        while (cur) {
          if (cur.style && cur.style.display === 'none') return false;
          cur = cur.parentNode;
        }
        return true;
      };
      const focusables = this.modal.querySelectorAll
        ? [...this.modal.querySelectorAll('button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')].filter(isVisible)
        : [];
      if (focusables.length > 0) {
        const active = this.shadow?.activeElement;
        const idx = focusables.indexOf(active);
        if (e.shiftKey) {
          if (idx <= 0) {
            e.preventDefault();
            focusables[focusables.length - 1].focus();
          }
        } else if (idx === -1 || idx >= focusables.length - 1) {
          e.preventDefault();
          focusables[0].focus();
        }
      }
      return;
    }
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
    const insideModal = path.includes(this.modal) || path.includes(this.host);
    if (!insideModal) {
      const blockedCodes = [
        'Space', 'KeyK', 'KeyJ', 'KeyL', 'KeyF', 'KeyT', 'KeyC', 'KeyM',
        'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Comma', 'Period',
        'Slash', 'Home', 'End',
        'Digit0', 'Digit1', 'Digit2', 'Digit3', 'Digit4',
        'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9',
      ];
      if (blockedCodes.includes(e.code)) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
  }

  close(opts = {}) {
    if (this.isClosed) return;
    const { handoff = false, resumeVideo = true } = typeof opts === 'boolean'
      ? { handoff: opts, resumeVideo: !opts }
      : (opts || {});
    this.isClosed = true;
    if (this.prevBodyOverflow !== undefined) {
      document.body.style.overflow = this.prevBodyOverflow;
    }
    window.removeEventListener('keydown', this.keyHandler, true);
    window.removeEventListener('yt-navigate-finish', this.onNavigateHandler);
    document.removeEventListener('fullscreenchange', this.onFullscreenHandler);
    if (this.domObserver) { this.domObserver.disconnect(); this.domObserver = null; }
    if (this.host.isConnected) this.host.remove();
    if (!handoff && this._prevActiveElement && this._prevActiveElement.isConnected && typeof this._prevActiveElement.focus === 'function') {
      try { this._prevActiveElement.focus(); } catch {}
    }
    this._prevActiveElement = null;
    this._lifecycle.onClose?.(this, { handoff, resumeVideo });
  }
}
