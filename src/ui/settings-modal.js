import {
  DEEPL_STORED_SENTINEL,
  FONT_PRESETS,
  LANGUAGES,
  THEMES,
  TRANS_LANGS,
  TTS_ENGINES,
  UI_LANGS,
} from '../config/constants.js';
import { I18n } from '../i18n/i18n.js';
import {
  isConfiguredDeepLKey,
  isValidDeepLKey,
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
    this._hasStoredSentinel = this.draftConfig.deeplKey === DEEPL_STORED_SENTINEL;
    this._deeplRawInput = this._hasStoredSentinel ? '' : (this.draftConfig.deeplKey || '');
    this._deeplErrorEl = null;
    this._chkEnabled = null;
    this._saved = false;
    this.render();
  }

  syncExternalEnabled(enabled) {
    this.draftConfig.enabled = Boolean(enabled);
    if (this._chkEnabled) {
      this._chkEnabled.checked = this.draftConfig.enabled;
    }
  }

  render() {
    const cfg = this.draftConfig;

    const tabs = DOM.el('div', 'ywc-settings-tabs');
    tabs.setAttribute('role', 'tablist');
    const tabDefs = [
      { id: 'interface', label: I18n.t('tab_interface') },
      { id: 'translation', label: I18n.t('tab_translation') },
    ];
    const tabButtons = {};
    const contents = {};
    const activateSettingsTab = activeId => {
      tabDefs.forEach(def => {
        const isActive = def.id === activeId;
        tabButtons[def.id].classList.toggle('active', isActive);
        tabButtons[def.id].setAttribute('aria-selected', isActive ? 'true' : 'false');
        tabButtons[def.id].tabIndex = isActive ? 0 : -1;
        contents[def.id].classList.toggle('active', isActive);
      });
    };
    tabDefs.forEach((def, i) => {
      const tabId = `ywc-settings-tab-${def.id}`;
      const panelId = `ywc-settings-panel-${def.id}`;
      const btn = DOM.el('button', `ywc-settings-tab ${i === 0 ? 'active' : ''}`, def.label);
      btn.type = 'button';
      btn.id = tabId;
      btn.tabIndex = i === 0 ? 0 : -1;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', i === 0 ? 'true' : 'false');
      btn.setAttribute('aria-controls', panelId);
      const content = DOM.el('div', `ywc-settings-content ${i === 0 ? 'active' : ''}`);
      content.id = panelId;
      content.setAttribute('role', 'tabpanel');
      content.setAttribute('aria-labelledby', tabId);
      btn.onclick = () => activateSettingsTab(def.id);
      btn.addEventListener('keydown', e => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return;
        e.preventDefault();
        const nextIdx = e.key === 'Home' ? 0
          : e.key === 'End' ? tabDefs.length - 1
          : (i + (e.key === 'ArrowRight' ? 1 : -1) + tabDefs.length) % tabDefs.length;
        const nextId = tabDefs[nextIdx].id;
        activateSettingsTab(nextId);
        tabButtons[nextId].focus();
      });
      tabs.appendChild(btn);
      tabButtons[def.id] = btn;
      contents[def.id] = content;
    });

    const makeLabel = (text, forId = '') => {
      const lbl = DOM.el('label', 'ywc-label', text);
      if (forId) lbl.htmlFor = forId;
      return lbl;
    };

    const secUi = DOM.el('div', 'ywc-section');

    const toggleRow = DOM.el('label', 'ywc-toggle-row');
    const chkEnabled = DOM.el('input', 'ywc-toggle-input');
    chkEnabled.type = 'checkbox';
    chkEnabled.checked = Boolean(cfg.enabled);
    this._chkEnabled = chkEnabled;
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

    secUi.appendChild(makeLabel(I18n.t('ui_lang_label'), 'ywc-set-ui-lang'));
    const sLang = DOM.el('select', 'ywc-select ywc-narrow');
    sLang.id = 'ywc-set-ui-lang';
    UI_LANGS.forEach(code => {
      const o = DOM.el('option', null, LANGUAGES[code].native);
      o.value = code;
      if (cfg.uiLang === code) o.selected = true;
      sLang.appendChild(o);
    });
    sLang.onchange = () => { cfg.uiLang = sLang.value; };
    secUi.appendChild(sLang);

    secUi.appendChild(makeLabel(I18n.t('theme_label'), 'ywc-set-theme'));
    const sTheme = DOM.el('select', 'ywc-select ywc-narrow');
    sTheme.id = 'ywc-set-theme';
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

    secUi.appendChild(makeLabel(I18n.t('typography_label'), 'ywc-set-font'));
    const typoRow = DOM.el('div', 'ywc-typography-row');

    const sFont = DOM.el('select', 'ywc-select ywc-font-family');
    sFont.id = 'ywc-set-font';
    sFont.setAttribute('aria-label', I18n.t('typography_label'));
    FONT_PRESETS.forEach(f => {
      const o = DOM.el('option', null, I18n.t(f.nameKey));
      o.value = f.id;
      if (cfg.fontFamily === f.id) o.selected = true;
      sFont.appendChild(o);
    });
    sFont.onchange = () => { cfg.fontFamily = sFont.value; this.opts.onPreviewOverlay?.(cfg); };

    const sSize = DOM.el('select', 'ywc-select ywc-font-size');
    sSize.id = 'ywc-set-size';
    sSize.setAttribute('aria-label', I18n.t('typography_label'));
    const sizes = [14, 16, 18, 20, 22, 24, 26, 28, 32, 36, 42, 48, 60];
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

    secUi.appendChild(makeLabel(I18n.t('bg_opacity_label'), 'ywc-set-opacity'));
    const opacityRow = DOM.el('div', 'ywc-range-row');
    const rOpacity = DOM.el('input', 'ywc-range');
    rOpacity.id = 'ywc-set-opacity';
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

    secUi.appendChild(makeLabel(I18n.t('bottom_offset_label'), 'ywc-set-offset'));
    const offsetRow = DOM.el('div', 'ywc-range-row');
    const rOffset = DOM.el('input', 'ywc-range');
    rOffset.id = 'ywc-set-offset';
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
    studyWrap.appendChild(makeLabel(I18n.t('study_lang_label'), 'ywc-set-study'));
    const studySelect = DOM.el('select', 'ywc-select');
    studySelect.id = 'ywc-set-study';
    TRANS_LANGS.forEach(code => {
      const o = DOM.el('option', null, LANGUAGES[code].native);
      o.value = code;
      if (cfg.studyLang === code) o.selected = true;
      studySelect.appendChild(o);
    });
    studyWrap.appendChild(studySelect);

    const nativeWrap = DOM.el('div');
    nativeWrap.appendChild(makeLabel(I18n.t('native_lang_label'), 'ywc-set-native'));
    const nativeSelect = DOM.el('select', 'ywc-select');
    nativeSelect.id = 'ywc-set-native';
    TRANS_LANGS.forEach(code => {
      const o = DOM.el('option', null, LANGUAGES[code].native);
      o.value = code;
      if (cfg.nativeLang === code) o.selected = true;
      nativeSelect.appendChild(o);
    });
    nativeWrap.appendChild(nativeSelect);

    studySelect.onchange = () => {
      const prevStudy = cfg.studyLang;
      cfg.studyLang = studySelect.value;
      if (cfg.studyLang === cfg.nativeLang) {
        const swapped = prevStudy !== cfg.studyLang ? prevStudy : (cfg.studyLang === 'en' ? 'es' : 'en');
        cfg.nativeLang = swapped;
        nativeSelect.value = swapped;
      }
    };
    nativeSelect.onchange = () => {
      const prevNative = cfg.nativeLang;
      cfg.nativeLang = nativeSelect.value;
      if (cfg.studyLang === cfg.nativeLang) {
        const swapped = prevNative !== cfg.nativeLang ? prevNative : (cfg.nativeLang === 'en' ? 'es' : 'en');
        cfg.studyLang = swapped;
        studySelect.value = swapped;
      }
    };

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
      up.type = 'button';
      up.title = I18n.t('prov_up');
      up.setAttribute('aria-label', `${nameText}: ${I18n.t('prov_up')}`);
      up.disabled = i === 0;
      const down = DOM.el('button', 'ywc-mini', '▼');
      down.type = 'button';
      down.title = I18n.t('prov_down');
      down.setAttribute('aria-label', `${nameText}: ${I18n.t('prov_down')}`);
      down.disabled = i === total - 1;
      up.onclick = ev => { ev.stopPropagation(); onUp(); };
      down.onclick = ev => { ev.stopPropagation(); onDown(); };
      nav.append(up, down);
      head.append(nav);
      opt.append(head);
      return { opt, up, down };
    };

    const swapIn = (arr, i, j) => { [arr[i], arr[j]] = [arr[j], arr[i]]; };

    secLangs.appendChild(DOM.el('div', 'ywc-label', I18n.t('sec_provider')));
    secLangs.appendChild(DOM.el('div', 'ywc-desc', I18n.t('prov_order_hint')));
    const providerListWrap = DOM.el('div');
    secLangs.appendChild(providerListWrap);

    let deeplBadgeNode = null;
    const renderProviders = (focusTarget = null) => {
      providerListWrap.textContent = '';
      deeplBadgeNode = null;
      this._deeplErrorEl = null;
      cfg.providerOrder = this.opts.resolveProviderOrder(cfg);
      let btnToFocus = null;
      cfg.providerOrder.forEach((id, i) => {
        const p = this.opts.getProvider(id);
        let badgeLabel = I18n.t(p.badgeKey);
        let isConfigured = false;
        if (p.id === 'deepl') {
          isConfigured = isConfiguredDeepLKey(cfg.deeplKey);
          badgeLabel = isConfigured ? I18n.t('key_connected') : I18n.t('key_needed');
        }
        const { opt: row, up, down } = makeRow(
          p.name, i, cfg.providerOrder.length,
          () => { swapIn(cfg.providerOrder, i - 1, i); renderProviders({ id, dir: i - 1 === 0 ? 'down' : 'up' }); },
          () => { swapIn(cfg.providerOrder, i + 1, i); renderProviders({ id, dir: i + 1 === cfg.providerOrder.length - 1 ? 'up' : 'down' }); },
          i === 0
        );
        if (focusTarget && focusTarget.id === id) {
          btnToFocus = focusTarget.dir === 'up' ? up : down;
        }
        const head = row.firstChild;
        const badge = DOM.el('span', `ywc-badge ywc-badge-status ${isConfigured ? 'ywc-badge-ok' : ''}`, badgeLabel);
        badge.title = badgeLabel;
        if (p.id === 'deepl') deeplBadgeNode = badge;
        head.insertBefore(badge, head.lastChild);
        row.append(DOM.el('div', 'ywc-desc', I18n.t(p.hintKey)));

        if (p.id === 'deepl') {
          const deeplBox = DOM.el('div', 'ywc-deepl-box');
          const inputRow = DOM.el('div', 'ywc-deepl-input-row');
          const inpKey = DOM.el('input', 'ywc-input');
          inpKey.id = 'ywc-set-deepl-key';
          inpKey.type = 'password';
          inpKey.autocomplete = 'off';
          inpKey.spellcheck = false;
          inpKey.setAttribute('aria-label', 'DeepL API Key');
          inpKey.placeholder = this._hasStoredSentinel
            ? I18n.t('deepl_saved_placeholder')
            : 'DeepL API Key (xxxxxxxx-xxxx:fx)';
          inpKey.value = this._deeplRawInput;

          const errEl = DOM.el('div', 'ywc-deepl-err');
          errEl.style.display = 'none';
          this._deeplErrorEl = errEl;

          const syncKeyUi = () => {
            const rawVal = inpKey.value.trim();
            const hasInvalid = rawVal !== '' && !isValidDeepLKey(rawVal);
            errEl.textContent = hasInvalid ? I18n.t('err_deepl_key_invalid') : '';
            errEl.style.display = hasInvalid ? 'block' : 'none';
            if (deeplBadgeNode) {
              const hasKey = !hasInvalid && isConfiguredDeepLKey(cfg.deeplKey);
              const label = hasKey ? I18n.t('key_connected') : I18n.t('key_needed');
              deeplBadgeNode.textContent = label;
              deeplBadgeNode.title = label;
              deeplBadgeNode.classList.toggle('ywc-badge-ok', hasKey);
            }
            btnClearKey.style.display = (this._hasStoredSentinel || rawVal !== '') ? 'inline-flex' : 'none';
          };

          const btnClearKey = DOM.el('button', 'ywc-mini', '✕');
          btnClearKey.type = 'button';
          btnClearKey.title = I18n.t('btn_clear_key');
          btnClearKey.setAttribute('aria-label', I18n.t('btn_clear_key'));
          btnClearKey.onclick = () => {
            this._hasStoredSentinel = false;
            this._deeplRawInput = '';
            cfg.deeplKey = '';
            inpKey.value = '';
            inpKey.placeholder = 'DeepL API Key (xxxxxxxx-xxxx:fx)';
            syncKeyUi();
          };

          inpKey.oninput = () => {
            const val = inpKey.value.trim();
            this._deeplRawInput = inpKey.value;
            cfg.deeplKey = val || (this._hasStoredSentinel ? DEEPL_STORED_SENTINEL : '');
            syncKeyUi();
          };

          syncKeyUi();
          inputRow.append(inpKey, btnClearKey);

          const linkRow = DOM.el('div', 'ywc-deepl-link-row');
          const hintSpan = DOM.el('span', 'ywc-desc', I18n.t('deepl_hint_prefix') + I18n.t('deepl_hint_bold') + I18n.t('deepl_hint_suffix'));
          const apiLink = DOM.el('a', 'ywc-link', I18n.t('deepl_link'));
          apiLink.href = 'https://www.deepl.com/pro-api';
          apiLink.target = '_blank';
          apiLink.rel = 'noopener noreferrer';

          linkRow.append(hintSpan, apiLink);
          const privacyNote = DOM.el('div', 'ywc-privacy-note', I18n.t('deepl_privacy_note'));
          deeplBox.append(inputRow, errEl, linkRow, privacyNote);
          row.appendChild(deeplBox);
        }

        providerListWrap.appendChild(row);
      });
      if (btnToFocus && typeof btnToFocus.focus === 'function') {
        try { btnToFocus.focus(); } catch {}
      }
    };
    renderProviders();

    secLangs.appendChild(DOM.el('div', 'ywc-label', I18n.t('tts_sec')));
    secLangs.appendChild(DOM.el('div', 'ywc-desc', I18n.t('tts_order_hint')));
    const ttsListWrap = DOM.el('div');
    secLangs.appendChild(ttsListWrap);
    const ttsById = Object.fromEntries(TTS_ENGINES.map(e => [e.id, e]));
    const renderTts = (focusTarget = null) => {
      ttsListWrap.textContent = '';
      cfg.ttsOrder = sanitizeTtsOrder(cfg.ttsOrder);
      let btnToFocus = null;
      cfg.ttsOrder.forEach((id, i) => {
        if (!Object.hasOwn(ttsById, id)) return;
        const item = ttsById[id];
        const { opt: row, up, down } = makeRow(
          I18n.t(item.nameKey), i, cfg.ttsOrder.length,
          () => { swapIn(cfg.ttsOrder, i - 1, i); renderTts({ id, dir: i - 1 === 0 ? 'down' : 'up' }); },
          () => { swapIn(cfg.ttsOrder, i + 1, i); renderTts({ id, dir: i + 1 === cfg.ttsOrder.length - 1 ? 'up' : 'down' }); },
          i === 0
        );
        if (focusTarget && focusTarget.id === id) {
          btnToFocus = focusTarget.dir === 'up' ? up : down;
        }
        row.append(DOM.el('div', 'ywc-desc', I18n.t(item.hintKey)));
        ttsListWrap.appendChild(row);
      });
      if (btnToFocus && typeof btnToFocus.focus === 'function') {
        try { btnToFocus.focus(); } catch {}
      }
    };
    renderTts();

    contents.translation.appendChild(secLangs);

    const footer = DOM.el('div', 'ywc-foot');
    const btnCancel = DOM.el('button', 'ywc-btn', I18n.t('btn_cancel'));
    btnCancel.type = 'button';
    btnCancel.onclick = () => this.close();
    const btnSaveCfg = DOM.el('button', 'ywc-btn ywc-act', I18n.t('btn_save_cfg'));
    btnSaveCfg.type = 'button';
    btnSaveCfg.onclick = () => {
      const trimmedInput = String(this._deeplRawInput || '').trim();
      if (trimmedInput !== '' && !isValidDeepLKey(trimmedInput)) {
        activateSettingsTab('translation');
        if (this._deeplErrorEl) {
          this._deeplErrorEl.textContent = I18n.t('err_deepl_key_invalid');
          this._deeplErrorEl.style.display = 'block';
        }
        return;
      }
      this._saved = true;
      this.opts.onSave(sanitizeConfig({ ...this.draftConfig }));
      this.close();
    };
    footer.append(btnCancel, btnSaveCfg);

    this.modal.append(tabs, contents.interface, contents.translation, footer);
  }

  close(opts = {}) {
    if (this.isClosed) return;
    if (!this._saved) {
      this.opts.onRevertPreview?.();
    }
    super.close(opts);
  }
}
