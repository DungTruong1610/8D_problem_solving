import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import vi from './locales/vi.json';
import en from './locales/en.json';
import de from './locales/de.json';

// The product is Vietnamese; `en` and `de` only mirror the shell keys.
i18n.use(initReactI18next).init({
    lng: 'vi',
    fallbackLng: 'vi',
    interpolation: { escapeValue: false },
    resources: {
        vi: { translation: vi },
        en: { translation: en },
        de: { translation: de },
    },
});

export default i18n;
