// Share the LP headline, instrument labels and App Store text across the blog.
import en from '../../../src/i18n/seo/en.json' with { type: 'json' };
import de from '../../../src/i18n/seo/de.json' with { type: 'json' };
import fr from '../../../src/i18n/seo/fr.json' with { type: 'json' };
import es from '../../../src/i18n/seo/es.json' with { type: 'json' };
import it from '../../../src/i18n/seo/it.json' with { type: 'json' };
import ko from '../../../src/i18n/seo/ko.json' with { type: 'json' };
import zhHant from '../../../src/i18n/seo/zh-Hant.json' with { type: 'json' };

const pages = { en, de, fr, es, it, ko, 'zh-Hant': zhHant };

export const getBlogCtaCopy = (locale) => (pages[locale] ?? en).shell;
