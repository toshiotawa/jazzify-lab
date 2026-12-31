import { DEFAULT_OG_IMAGE, SITE_ORIGIN } from '../registry.mjs';
import { escapeHtml, renderCtaBox, renderHreflangTags } from './renderLanding.mjs';

export function renderBlogArticleHtml({
  localeMeta,
  landingData,
  post,
  relatedPosts,
  alternates,
  cssHref,
  bannerScriptHref,
}) {
  const canonical = `${SITE_ORIGIN}/${localeMeta.pathSlug}/blog/${post.slug}/`;
  const blogUrl = `/${localeMeta.pathSlug}/blog/`;

  const publishedDate = post.publishedAt || '2026-07-15';
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: post.title,
      description: post.description,
      inLanguage: localeMeta.bcp47,
      mainEntityOfPage: canonical,
      image: DEFAULT_OG_IMAGE,
      datePublished: `${publishedDate}T00:00:00Z`,
      dateModified: `${publishedDate}T00:00:00Z`,
      author: { '@type': 'Person', name: 'Toshio Nagayoshi' },
      publisher: { '@type': 'Organization', name: 'Jazzify', url: SITE_ORIGIN },
      articleSection: post.categoryLabel,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Jazzify', item: `${SITE_ORIGIN}/${localeMeta.pathSlug}/` },
        { '@type': 'ListItem', position: 2, name: landingData.nav.blog, item: `${SITE_ORIGIN}${blogUrl}` },
        { '@type': 'ListItem', position: 3, name: post.title, item: canonical },
      ],
    },
  ];
  const serializedJsonLd = JSON.stringify(jsonLd).replaceAll('<', '\\u003c');

  const tocHtml =
    Array.isArray(post.toc) && post.toc.length > 0
      ? `
    <nav class="article-toc" aria-label="${escapeHtml(landingData.blogSection.tocLabel)}">
      <strong>${escapeHtml(landingData.blogSection.tocLabel)}</strong>
      <ol>
        ${post.toc
          .map((item) => `<li><a href="#${escapeHtml(item.id)}">${escapeHtml(item.label)}</a></li>`)
          .join('')}
      </ol>
    </nav>`
      : '';

  return `<!doctype html>
<html lang="${escapeHtml(localeMeta.bcp47)}" dir="${escapeHtml(localeMeta.dir)}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(post.title)} | Jazzify</title>
  <meta name="description" content="${escapeHtml(post.description)}" />
  <meta name="robots" content="index,follow,max-image-preview:large" />
  <link rel="canonical" href="${escapeHtml(canonical)}" />
${renderHreflangTags(alternates)}
  <meta property="og:type" content="article" />
  <meta property="og:locale" content="${escapeHtml(localeMeta.ogLocale)}" />
  <meta property="og:site_name" content="Jazzify" />
  <meta property="og:title" content="${escapeHtml(post.title)} | Jazzify" />
  <meta property="og:description" content="${escapeHtml(post.description)}" />
  <meta property="og:url" content="${escapeHtml(canonical)}" />
  <meta property="og:image" content="${DEFAULT_OG_IMAGE}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(post.title)} | Jazzify" />
  <meta name="twitter:description" content="${escapeHtml(post.description)}" />
  <meta name="twitter:image" content="${DEFAULT_OG_IMAGE}" />
  <link rel="stylesheet" href="${escapeHtml(cssHref)}" />
  ${bannerScriptHref ? `<script src="${escapeHtml(bannerScriptHref)}" data-current-locale="${escapeHtml(localeMeta.code)}" defer></script>` : ''}
  <script type="application/ld+json">${serializedJsonLd}</script>
</head>
<body>
  <header class="site-header">
    <div class="shell site-header__inner">
      <a class="brand" href="/${localeMeta.pathSlug}/">Jazzify<span>.</span></a>
      <nav class="site-nav" aria-label="Blog navigation">
        <a href="/${localeMeta.pathSlug}/">${escapeHtml(landingData.nav.home)}</a>
        <a href="${blogUrl}">${escapeHtml(landingData.nav.blog)}</a>
      </nav>
    </div>
  </header>

  <main class="shell page-main">
    <article class="article">
      <div class="article-breadcrumb">
        <a href="/${localeMeta.pathSlug}/">${escapeHtml(landingData.nav.home)}</a>
        <span>/</span>
        <a href="${blogUrl}">${escapeHtml(landingData.nav.blog)}</a>
        <span>/</span>
        <span>${escapeHtml(post.categoryLabel)}</span>
      </div>

      <h1>${escapeHtml(post.title)}</h1>
      <p class="article-meta">
        ${escapeHtml(landingData.blogSection.byPrefix)} Toshio Nagayoshi · ${escapeHtml(landingData.blogSection.publishedPrefix)} <time datetime="${escapeHtml(publishedDate)}">${escapeHtml(publishedDate)}</time>
      </p>

      ${renderCtaBox({ localeMeta, landingData, slug: post.slug, position: 'top' })}
      ${tocHtml}

      <div class="article-content">
        ${post.bodyHtml}
      </div>

      ${renderCtaBox({ localeMeta, landingData, slug: post.slug, position: 'bottom' })}

      <section class="related-section" aria-labelledby="related-heading">
        <h2 id="related-heading">${escapeHtml(landingData.blogSection.relatedHeading)}</h2>
        <div class="grid-2">
          ${relatedPosts
            .map(
              (rel) => `
            <article class="card">
              <span class="badge">${escapeHtml(rel.categoryLabel)}</span>
              <h3><a href="/${localeMeta.pathSlug}/blog/${escapeHtml(rel.slug)}/">${escapeHtml(rel.title)}</a></h3>
              <p>${escapeHtml(rel.description)}</p>
            </article>`,
            )
            .join('\n')}
        </div>
      </section>
    </article>
  </main>

  <footer class="site-footer">
    <div class="shell site-footer__inner">
      <span>© 2026 Jazzify</span>
      <nav class="site-nav" aria-label="Footer navigation">
        <a href="/${localeMeta.pathSlug}/">${escapeHtml(landingData.nav.home)}</a>
        <a href="${blogUrl}">${escapeHtml(landingData.nav.blog)}</a>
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
