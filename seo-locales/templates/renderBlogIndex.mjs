import { APP_STORE_ICON_SVG, APP_STORE_URL, DEFAULT_OG_IMAGE, SITE_ORIGIN } from '../registry.mjs';
import { escapeHtml, renderHreflangTags } from './renderLanding.mjs';

export function renderBlogIndexHtml({ localeMeta, landingData, posts, alternates, cssHref }) {
  const isIap = localeMeta.billingMode === 'iap';
  const canonical = `${SITE_ORIGIN}/${localeMeta.pathSlug}/blog/`;
  const webSignupUrl = `${SITE_ORIGIN}/?utm_source=seo_${localeMeta.pathSlug}_blog&utm_medium=organic&utm_campaign=blog_index`;
  const primaryCtaHref = isIap ? APP_STORE_URL : webSignupUrl;
  const primaryCtaLabel = isIap ? landingData.cta.appStorePrimary : landingData.cta.webPrimary;
  const primaryTarget = isIap ? ' target="_blank" rel="noopener noreferrer"' : '';

  return `<!doctype html>
<html lang="${escapeHtml(localeMeta.bcp47)}" dir="${escapeHtml(localeMeta.dir)}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(landingData.blogSection.pageTitle)}</title>
  <meta name="description" content="${escapeHtml(landingData.blogSection.lead)}" />
  <meta name="robots" content="index,follow,max-image-preview:large" />
  <link rel="canonical" href="${escapeHtml(canonical)}" />
${renderHreflangTags(alternates)}
  <meta property="og:type" content="website" />
  <meta property="og:locale" content="${escapeHtml(localeMeta.ogLocale)}" />
  <meta property="og:site_name" content="Jazzify" />
  <meta property="og:title" content="${escapeHtml(landingData.blogSection.pageTitle)}" />
  <meta property="og:description" content="${escapeHtml(landingData.blogSection.lead)}" />
  <meta property="og:url" content="${escapeHtml(canonical)}" />
  <meta property="og:image" content="${DEFAULT_OG_IMAGE}" />
  <link rel="stylesheet" href="${escapeHtml(cssHref)}" />
</head>
<body>
  <header class="site-header">
    <div class="shell site-header__inner">
      <a class="brand" href="/${localeMeta.pathSlug}/">Jazzify<span>.</span></a>
      <nav class="site-nav" aria-label="Blog navigation">
        <a href="/${localeMeta.pathSlug}/">${escapeHtml(landingData.nav.home)}</a>
        <a href="/${localeMeta.pathSlug}/blog/">${escapeHtml(landingData.nav.blog)}</a>
        <a class="btn btn-primary btn-sm" href="${escapeHtml(primaryCtaHref)}"${primaryTarget}>${isIap ? APP_STORE_ICON_SVG : ''}${escapeHtml(primaryCtaLabel)}</a>
      </nav>
    </div>
  </header>

  <main class="shell page-main">
    <span class="eyebrow">${escapeHtml(landingData.nav.blog)}</span>
    <h1>${escapeHtml(landingData.blogSection.heading)}</h1>
    <p class="section__lead">${escapeHtml(landingData.blogSection.lead)}</p>

    <div class="grid-3">
      ${posts
        .map(
          (post) => `
        <article class="card">
          <span class="badge">${escapeHtml(post.categoryLabel)}</span>
          <h2><a href="/${localeMeta.pathSlug}/blog/${escapeHtml(post.slug)}/">${escapeHtml(post.title)}</a></h2>
          <p>${escapeHtml(post.description)}</p>
        </article>`,
        )
        .join('\n')}
    </div>

    <div class="cta-banner">
      <h3>${escapeHtml(landingData.hero.title)}</h3>
      <p>${escapeHtml(landingData.hero.subtitle)}</p>
      <div class="cta-row">
        ${
          isIap
            ? `<a class="btn btn-primary" href="${APP_STORE_URL}" target="_blank" rel="noopener noreferrer">${APP_STORE_ICON_SVG}${escapeHtml(landingData.cta.appStorePrimary)}</a>`
            : `<a class="btn btn-primary" href="${escapeHtml(webSignupUrl)}">${escapeHtml(landingData.cta.webPrimary)}</a>
               <a class="btn btn-secondary" href="${APP_STORE_URL}" target="_blank" rel="noopener noreferrer">${APP_STORE_ICON_SVG}${escapeHtml(landingData.cta.appStoreSecondary)}</a>`
        }
      </div>
      <div class="cta-banner__notes">
        <p>${escapeHtml(landingData.disclosures.uiLanguageBody)}</p>
        <p>${escapeHtml(landingData.disclosures.billingBody)}</p>
      </div>
    </div>
  </main>

  <footer class="site-footer">
    <div class="shell site-footer__inner">
      <span>© 2026 Jazzify</span>
      <nav class="site-nav" aria-label="Footer navigation">
        <a href="/${localeMeta.pathSlug}/">${escapeHtml(landingData.nav.home)}</a>
        <a href="/${localeMeta.pathSlug}/blog/">${escapeHtml(landingData.nav.blog)}</a>
        <a href="${SITE_ORIGIN}/terms">${escapeHtml(landingData.footer.terms)}</a>
        <a href="${SITE_ORIGIN}/privacy">${escapeHtml(landingData.footer.privacy)}</a>
        <a href="${SITE_ORIGIN}/contact">${escapeHtml(landingData.footer.contact)}</a>
      </nav>
    </div>
  </footer>
</body>
</html>
`;
}
