# Jazzify Path-Based Multilingual SEO (`en.jazzify.jp/<lang>/`)

Independent static SEO landing page and flagship blog generator for 31 path-based locales (Tier 1, Tier 2, Tier 3), designed to avoid conflicts with the core 8-language subdomain workflow (`en-blog/`, `src/components/landing/`, `src/i18n/`).

## URL Structure

- Landing Page: `https://en.jazzify.jp/<pathSlug>/` → `dist/<pathSlug>/index.html`
- Blog Index: `https://en.jazzify.jp/<pathSlug>/blog/` → `dist/<pathSlug>/blog/index.html`
- Blog Articles: `https://en.jazzify.jp/<pathSlug>/blog/<slug>/` → `dist/<pathSlug>/blog/<slug>/index.html`
- Sitemap: `https://en.jazzify.jp/seo-locales-sitemap.xml` → `dist/seo-locales-sitemap.xml`

Because `netlify.toml` uses a non-forced catch-all for `https://en.jazzify.jp/*`, Netlify automatically serves these static HTML files directly from `dist/<pathSlug>/` without modifying existing subdomain rules.

## Commands

```bash
# Build all available path-based locales into dist/
node seo-locales/scripts/build-seo-locales.mjs

# Build only Tier 1
node seo-locales/scripts/build-seo-locales.mjs --tier=1

# Verify content rules, hreflang, RTL, and IAP constraints
node seo-locales/scripts/verify-seo-locales.mjs
```

## Compliance Rules Enforced

1. `<html lang="...">` with `dir="rtl"` for `ar` and `he`, `canonical`, and `hreflang` (`x-default` → `https://en.jazzify.jp/...`).
2. App UI language disclosure near CTAs (English + 8 core languages).
3. Web-billing locales present the Library plan only: $12.99/month or $99.99/year. The overseas Library + Lesson plan and its campaign offers are discontinued.
4. IAP-guided locales (pt-BR, zh-CN) route primary CTA to App Store (id6761457001) and refer visitors to the App Store for local-currency prices.
5. Discord community is explicitly marked as paid-plans only and strictly separated from the Japanese community.
