import { LOCALE_EN } from './en.js';
import { LOCALE_RU } from './ru.js';
import { LOCALE_ES } from './es.js';
import { LOCALE_DE } from './de.js';
import { LOCALE_FR } from './fr.js';

export class I18n {
  static currentLang = 'en';

  static locales = {
    en: LOCALE_EN,
    ru: LOCALE_RU,
    es: LOCALE_ES,
    de: LOCALE_DE,
    fr: LOCALE_FR,
  };

  static init(lang) {
    if (lang && Object.hasOwn(this.locales, lang)) {
      this.currentLang = lang;
    } else {
      const sys = (typeof navigator !== 'undefined' ? (navigator.language || 'en') : 'en').slice(0, 2).toLowerCase();
      this.currentLang = Object.hasOwn(this.locales, sys) ? sys : 'en';
    }
  }

  static t(key) {
    const dict = Object.hasOwn(this.locales, this.currentLang) ? this.locales[this.currentLang] : this.locales.en;
    if (Object.hasOwn(dict, key)) return dict[key];
    if (Object.hasOwn(this.locales.en, key)) return this.locales.en[key];
    return key;
  }
}
