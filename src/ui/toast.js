import { THEMES } from '../config/constants.js';
import { DOM } from '../utils/dom.js';
import { StyleInjector } from './styles.js';

export function showToast(message, duration = 12000, theme = 'youtube', variant = 'warn') {
  try {
    const host = DOM.el('div', 'ywc-toast-host');
    host.setAttribute('data-ywc-theme', Object.hasOwn(THEMES, theme) ? theme : 'youtube');
    const shadow = host.attachShadow({ mode: 'closed' });
    const style = DOM.el('style');
    style.textContent = StyleInjector.getToastCss();
    const toast = DOM.el('div', variant === 'info' ? 'ywc-toast ywc-toast-info' : 'ywc-toast', message);
    shadow.append(style, toast);
    const root = document.fullscreenElement || document.body;
    if (!root) return;
    root.appendChild(host);
    setTimeout(() => {
      if (host.isConnected) host.remove();
    }, duration);
  } catch {}
}
