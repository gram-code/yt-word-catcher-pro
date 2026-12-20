import { YTWordCatcherApp } from './app.js';
import { StyleInjector } from './ui/styles.js';

const lightStyleEl = StyleInjector.inject();
new YTWordCatcherApp(lightStyleEl);

try {
  speechSynthesis.getVoices();
  speechSynthesis.addEventListener?.('voiceschanged', () => speechSynthesis.getVoices());
} catch {}
