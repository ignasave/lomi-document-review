import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { en } from './locales/en';

declare module 'i18next' {
  interface CustomTypeOptions {
    resources: { translation: typeof en };
    // Intl.NumberFormat accepts decimal strings and preserves their exact cents.
    interpolationFormatTypeMap: { currency: string };
  }
}

export const defaultLocale = 'en';
export const i18n = createInstance();
void i18n.use(initReactI18next).init({
  lng: defaultLocale,
  fallbackLng: defaultLocale,
  supportedLngs: [defaultLocale],
  resources: { [defaultLocale]: { translation: en } },
  initAsync: false,
  interpolation: { escapeValue: false },
});
