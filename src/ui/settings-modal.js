import {
  DEEPL_STORED_SENTINEL,
  FONT_PRESETS,
  LANGUAGES,
  THEMES,
  TRANS_LANGS,
  UI_LANGS,
} from '../config/constants.js';
import { I18n } from '../i18n/i18n.js';
import {
  isConfiguredDeepLKey,
  sanitizeConfig,
  sanitizeTtsOrder,
} from '../domain/schema.js';
import { DOM } from '../utils/dom.js';
import { BaseModal } from './base-modal.js';

export class SettingsModal extends BaseModal {
  constructor(opts) {
    super(I18n.t('settings_title'), {
      theme: opts.config.theme,
      onOpen: opts.onOpen,
      onClose: opts.onClose,
    });
    this.opts = opts;
    this.draftConfig = {
      ...opts.config,
      providerOrder: [...opts.config.providerOrder],
      ttsOrder: [...opts.config.ttsOrder],
    };
    this._saved = false;
    this.render();
  }

  render() {
    const cfg = this.draftConfig;

    const tabs = DOM.el('div', 'ywc-settings-tabs');
    const tabDefs = [
      { id: 'interface', label: I18n.t('tab_interface') },
      { id: 'translation', label: I18n.t('tab_translation') },
    ];
    const contents = {};
    tabDefs.forEach((def, i) => {
      const btn = DOM.el('button', `ywc-settings-tab ${i === 0 ? 'active' : ''}`, def.label);
      const content = DOM.el('div', `ywc-settings-content ${i === 0 ? 'active' : ''}`);
      btn.onclick = () => {
        tabs.querySelectorAll('.ywc-settings-tab').forEach(t => t.classList.remove('active'));
        Object.values(contents).forEach(c => c.classList.remove('active'));
        btn.classList.add('active');
        content.classList.add('active');
      };
      tabs.appendChild(btn);
      contents[def.id] = content;
    });

    const secUi = DOM.el('div', 'ywc-section');

    const toggleRow = DOM.el('label', 'ywc-toggle-row');
    const chkEnabled = DOM.el('input', 'ywc-toggle-input');
    chkEnabled.type = 'checkbox';
    chkEnabled.checked = Boolean(cfg.enabled);
    chkEnabled.onchange = () => {
      cfg.enabled = chkEnabled.checked;
      this.opts.onPreviewEnabled?.(cfg.enabled);
    };
    const toggleText = DOM.el('span', 'ywc-toggle-text');
    toggleText.append(
      DOM.el('span', 'ywc-toggle-title', I18n.t('toggle_enabled_label')),
      DOM.el('span', 'ywc-toggle-hint', I18n.t('toggle_enabled_hint'))
    );
    toggleRow.append(chkEnabled, toggleText);
    secUi.appendChild(toggleRow);

    secUi.appendChild(DOM.el('label', 'ywc-label', I18n.t('ui_lang_label')));
    const sLang = DOM.el('select', 'ywc-select ywc-narrow');
    UI_LANGS.forEach(code => {
      const o = DOM.el('option', null, LANGUAGES[code].native);
      o.value = code;
      if (cfg.uiLang === code) o.selected = true;
      sLang.appendChild(o);
    });
    sLang.onchange = () => { cfg.uiLang = sLang.value; };
    secUi.appendChild(sLang);

    secUi.appendChild(DOM.el('label', 'ywc-label', I18n.t('theme_label')));
    const sTheme = DOM.el('select', 'ywc-select ywc-narrow');
    Object.keys(THEMES).forEach(id => {
      const o = DOM.el('option', null, I18n.t(THEMES[id].nameKey));
      o.value = id;
      if (cfg.theme === id) o.selected = true;
      sTheme.appendChild(o);
    });
    sTheme.onchange = () => {
      cfg.theme = sTheme.value;
      this.setTheme(cfg.theme);
      this.opts.onPreviewTheme?.(cfg.theme);
      this.opts.onPreviewOverlay?.(cfg);
    };
    secUi.appendChild(sTheme);

    secUi.appendChild(DOM.el('label', 'ywc-label', I18n.t('typography_label')));
    const typoRow = DOM.el('div', 'ywc-typography-row');

    const sFont = DOM.el('select', 'ywc-select ywc-font-family');
    FONT_PRESETS.forEach(f => {
      const o = DOM.el('option', null, I18n.t(f.nameKey));
      o.value = f.id;
      if (cfg.fontFamily === f.id) o.selected = true;
      sFont.appendChild(o);
    });
    sFont.onchange = () => { cfg.fontFamily = sFont.value; this.opts.onPreviewOverlay?.(cfg); };

    const sSize = DOM.el('select', 'ywc-select ywc-font-size');
    const sizes = [16, 18, 20, 22, 24, 26, 28, 32];
    const nearest = sizes.reduce((a, b) => Math.abs(b - cfg.fontSize) < Math.abs(a - cfg.fontSize) ? b : a);
    sizes.forEach(v => {
      const o = DOM.el('option', null, `${v}px`);
      o.value = v;
      if (v === nearest) o.selected = true;
      sSize.appendChild(o);
    });
    sSize.onchange = () => { cfg.fontSize = Number(sSize.value); this.opts.onPreviewOverlay?.(cfg); };

    typoRow.append(sFont, sSize);
    secUi.appendChild(typoRow);

    secUi.appendChild(DOM.el('label', 'ywc-label', I18n.t('bg_opacity_label')));
    const opacityRow = DOM.el('div', 'ywc-range-row');
    const rOpacity = DOM.el('input', 'ywc-range');
    rOpacity.type = 'range'; rOpacity.min = '0'; rOpacity.max = '100'; rOpacity.step = '5';
    rOpacity.value = String(cfg.bgOpacity);
    const vOpacity = DOM.el('span', 'ywc-range-val', `${cfg.bgOpacity}%`);
    rOpacity.oninput = () => {
      cfg.bgOpacity = Number(rOpacity.value);
      vOpacity.textContent = `${cfg.bgOpacity}%`;
      this.opts.onPreviewOverlay?.(cfg);
    };
    opacityRow.append(rOpacity, vOpacity);
    secUi.appendChild(opacityRow);

    secUi.appendChild(DOM.el('label', 'ywc-label', I18n.t('bottom_offset_label')));
    const offsetRow = DOM.el('div', 'ywc-range-row');
    const rOffset = DOM.el('input', 'ywc-range');
    rOffset.type = 'range'; rOffset.min = '0'; rOffset.max = '400'; rOffset.step = '5';
    rOffset.value = String(cfg.bottomOffset);
    const vOffset = DOM.el('span', 'ywc-range-val', `${cfg.bottomOffset}px`);
    rOffset.oninput = () => {
      cfg.bottomOffset = Number(rOffset.value);
      vOffset.textContent = `${cfg.bottomOffset}px`;
      this.opts.onPreviewOverlay?.(cfg);
    };
    offsetRow.append(rOffset, vOffset);
    secUi.appendChild(offsetRow);

    contents.interface.appendChild(secUi);

    const secLangs = DOM.el('div', 'ywc-section');
    const langGrid = DOM.el('div', 'ywc-lang-grid');

    const studyWrap = DOM.el('div');
    studyWrap.appendChild(DOM.el('label', 'ywc-label', I18n.t('study_lang_label')));
    const studySelect = DOM.el('select', 'ywc-select');
    TRANS_LANGS.forEach(code => {
      const o = DOM.el('option', null, LANGUAGES[code].native);
      o.value = code;
      if (cfg.studyLang === code) o.selected = true;
      studySelect.appendChild(o);
    });
    studyWrap.appendChild(studySelect);

    const nativeWrap = DOM.el('div');
    nativeWrap.appendChild(DOM.el('label', 'ywc-label', I18n.t('native_lang_label')));
    const nativeSelect = DOM.el('select', 'ywc-select');
    TRANS_LANGS.forEach(code => {
      const o = DOM.el('option', null, LANGUAGES[code].native);
      o.value = code;
      if (cfg.nativeLang === code) o.selected = true;
      nativeSelect.appendChild(o);
    });
    nativeWrap.appendChild(nativeSelect);

    const syncLanguages = changedSource => {
      if (cfg.studyLang === cfg.nativeLang) {
        const fallback = cfg.studyLang === 'en' ? 'es' : 'en';
        if (changedSource === 'study') {
          cfg.nativeLang = fallback;
          nativeSelect.value = fallback;
        } else {
          cfg.studyLang = fallback;
          studySelect.value = fallback;
        }
      }
    };

    studySelect.onchange = () => { cfg.studyLang = studySelect.value; syncLanguages('study'); };
    nativeSelect.onchange = () => { cfg.nativeLang = nativeSelect.value; syncLanguages('native'); };

    langGrid.append(studyWrap, nativeWrap);
    secLangs.appendChild(langGrid);

    const makeRow = (nameText, i, total, onUp, onDown, isDefault) => {
      const opt = DOM.el('div', 'ywc-provider-opt');
      const head = DOM.el('div', 'ywc-opt-head');
      const nameWrap = DOM.el('span', 'ywc-opt-name', nameText);
      head.append(nameWrap);
      if (isDefault) head.append(DOM.el('span', 'ywc-badge ywc-badge-def', I18n.t('prov_default')));
      const nav = DOM.el('div', 'ywc-mini-nav');
      const up = DOM.el('button', 'ywc-mini', '▲');
      up.title = I18n.t('prov_up'); up.disabled = i === 0;
      const down = DOM.el('button', 'ywc-mini', '▼');
      down.title = I18n.t('prov_down'); down.disabled = i === total - 1;
      up.onclick = ev => { ev.stopPropagation(); onUp(); };
      down.onclick = ev => { ev.stopPropagation(); onDown(); };
      nav.append(up, down);
      head.append(nav);
      opt.append(head);
      return opt;
    };

    const swapIn = (arr, i, j) => { [arr[i], arr[j]] = [arr[j], arr[i]]; };

    secLangs.appendChild(DOM.el('label', 'ywc-label', I18n.t('sec_provider')));
    secLangs.appendChild(DOM.el('div', 'ywc-desc', I18n.t('prov_order_hint')));
    const providerListWrap = DOM.el('div');
    secLangs.appendChild(providerListWrap);

    let deeplBadgeNode = null;
    const renderProviders = () => {
      providerListWrap.textContent = '';
      deeplBadgeNode = null;
      cfg.providerOrder = this.opts.resolveProviderOrder(cfg);
      cfg.providerOrder.forEach((id, i) => {
        const p = this.opts.getProvider(id);
        let badgeLabel = I18n.t(p.badgeKey);
        let isConfigured = false;
        if (p.id === 'deepl') {
          isConfigured = isConfiguredDeepLKey(cfg.deeplKey);
          badgeLabel = isConfigured ? I18n.t('key_connected') : I18n.t('key_needed');
        }
        const row = makeRow(
          p.name, i, cfg.providerOrder.length,
          () => { swapIn(cfg.providerOrder, i - 1, i); renderProviders(); },
          () => { swapIn(cfg.providerOrder, i + 1, i); renderProviders(); },
          i === 0
        );
        const head = row.firstChild;
        const badge = DOM.el('span', `ywc-badge ywc-badge-status ${isConfigured ? 'ywc-badge-ok' : ''}`, badgeLabel);
        badge.title = badgeLabel;
        if (p.id === 'deepl') deeplBadgeNode = badge;
        head.insertBefore(badge, head.lastChild);
        row.append(DOM.el('div', 'ywc-desc', I18n.t(p.hintKey)));

        if (p.id === 'deepl') {
          const deeplBox = DOM.el('div', 'ywc-deepl-box');
          let hasStoredSentinel = cfg.deeplKey === DEEPL_STORED_SENTINEL;
          const inputRow = DOM.el('div', 'ywc-deepl-input-row');
          const inpKey = DOM.el('input', 'ywc-input');
          inpKey.type = 'password';
          inpKey.autocomplete = 'off';
          inpKey.spellcheck = false;
          inpKey.placeholder = hasStoredSentinel
            ? I18n.t('deepl_saved_placeholder')
            : 'DeepL API Key (xxxxxxxx-xxxx:fx)';
          inpKey.value = hasStoredSentinel ? '' : (cfg.deeplKey || '');

          const syncBadge = () => {
            if (!deeplBadgeNode) return;
            const hasKey = isConfiguredDeepLKey(cfg.deeplKey);
            const label = hasKey ? I18n.t('key_connected') : I18n.t('key_needed');
            deeplBadgeNode.textContent = label;
            deeplBadgeNode.title = label;
            deeplBadgeNode.classList.toggle('ywc-badge-ok', hasKey);
          };

          const btnClearKey = DOM.el('button', 'ywc-mini', '✕');
          btnClearKey.type = 'button';
          btnClearKey.title = I18n.t('btn_clear_key');
          btnClearKey.setAttribute('aria-label', I18n.t('btn_clear_key'));
          btnClearKey.style.display = hasStoredSentinel ? 'inline-flex' : 'none';
          btnClearKey.onclick = () => {
            hasStoredSentinel = false;
            cfg.deeplKey = '';
            inpKey.value = '';
            inpKey.placeholder = 'DeepL API Key (xxxxxxxx-xxxx:fx)';
            btnClearKey.style.display = 'none';
            syncBadge();
          };

          inpKey.oninput = () => {
            const val = inpKey.value.trim();
            cfg.deeplKey = val || (hasStoredSentinel ? DEEPL_STORED_SENTINEL : '');
            syncBadge();
          };

          inputRow.append(inpKey, btnClearKey);

          const linkRow = DOM.el('div', 'ywc-deepl-link-row');
          const hintSpan = DOM.el('span', 'ywc-desc', I18n.t('deepl_hint_prefix') + I18n.t('deepl_hint_bold') + I18n.t('deepl_hint_suffix'));
          const apiLink = DOM.el('a', 'ywc-link', I18n.t('deepl_link'));
          apiLink.href = 'https://www.deepl.com/pro-api';
          apiLink.target = '_blank';
          apiLink.rel = 'noopener noreferrer';

          linkRow.append(hintSpan, apiLink);
          const privacyNote = DOM.el('div', 'ywc-privacy-note', I18n.t('deepl_privacy_note'));
          deeplBox.append(inputRow, linkRow, privacyNote);
          row.appendChild(deeplBox);
        }

        providerListWrap.appendChild(row);
      });
    };
    renderProviders();

    secLangs.appendChild(DOM.el('label', 'ywc-label', I18n.t('tts_sec')));
    secLangs.appendChild(DOM.el('div', 'ywc-desc', I18n.t('tts_order_hint')));
    const ttsListWrap = DOM.el('div');
    secLangs.appendChild(ttsListWrap);
    const TTS_CONFIG = {
      google: { nameKey: 'tts_google', hintKey: 'tts_google_hint' },
      os:     { nameKey: 'tts_os',     hintKey: 'tts_os_hint' },
    };
    const renderTts = () => {
      ttsListWrap.textContent = '';
      cfg.ttsOrder = sanitizeTtsOrder(cfg.ttsOrder);
      cfg.ttsOrder.forEach((id, i) => {
        if (!Object.hasOwn(TTS_CONFIG, id)) return;
        const item = TTS_CONFIG[id];
        const row = makeRow(
          I18n.t(item.nameKey), i, cfg.ttsOrder.length,
          () => { swapIn(cfg.ttsOrder, i - 1, i); renderTts(); },
          () => { swapIn(cfg.ttsOrder, i + 1, i); renderTts(); },
          i === 0
        );
        row.append(DOM.el('div', 'ywc-desc', I18n.t(item.hintKey)));
        ttsListWrap.appendChild(row);
      });
    };
    renderTts();

    contents.translation.appendChild(secLangs);

    const footer = DOM.el('div', 'ywc-foot');
    const btnCancel = DOM.el('button', 'ywc-btn', I18n.t('btn_cancel'));
    btnCancel.onclick = () => this.close();
    const btnSaveCfg = DOM.el('button', 'ywc-btn ywc-act', I18n.t('btn_save_cfg'));
    btnSaveCfg.onclick = () => {
      this._saved = true;
      this.opts.onSave(sanitizeConfig({ ...this.draftConfig }));
      this.close();
    };
    footer.append(btnCancel, btnSaveCfg);

    this.modal.append(tabs, contents.interface, contents.translation, footer);
  }

  close(opts = {}) {
    if (this.isClosed) return;
    const handoff = typeof opts === 'boolean' ? opts : Boolean(opts && opts.handoff);
    if (!handoff && !this._saved) {
      this.opts.onRevertPreview?.();
    }
    super.close(opts);
  }
}
