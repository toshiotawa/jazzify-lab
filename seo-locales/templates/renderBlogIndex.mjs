import { DEFAULT_OG_IMAGE, SITE_ORIGIN } from '../registry.mjs';
import { escapeHtml, renderCtaBox, renderHreflangTags } from './renderLanding.mjs';

export function renderBlogIndexHtml({ localeMeta, landingData, posts, alternates, cssHref, bannerScriptHref }) {
  const canonical = `${SITE_ORIGIN}/${localeMeta.pathSlug}/blog/`;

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
  ${bannerScriptHref ? `<script src="${escapeHtml(bannerScriptHref)}" data-current-locale="${escapeHtml(localeMeta.code)}" defer></script>` : ''}
</head>
<body>
  <header class="site-header">
    <div class="shell site-header__inner">
      <a class="brand" href="/${localeMeta.pathSlug}/">Jazzify<span>.</span></a>
      <nav class="site-nav" aria-label="Blog navigation">
        <a href="/${localeMeta.pathSlug}/">${escapeHtml(landingData.nav.home)}</a>
        <a href="/${localeMeta.pathSlug}/blog/">${escapeHtml(landingData.nav.blog)}</a>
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

    ${renderCtaBox({ localeMeta, landingData, slug: 'blog_index', position: 'bottom' })}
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
