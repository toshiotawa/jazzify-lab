import practice from '../data/practice.json' with { type: 'json' };
import { APP_STORE_ICON_SVG, APP_STORE_URL, DEFAULT_OG_IMAGE, SITE_ORIGIN } from '../registry.mjs';

export function escapeHtml(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function renderHreflangTags(alternates) {
  return alternates
    .map(
      (alt) =>
        `  <link rel="alternate" hreflang="${escapeHtml(alt.hreflang)}" href="${escapeHtml(alt.href)}" />`,
    )
    .join('\n');
}

function storeButton(data) {
  return `<a class="practice-store" href="${APP_STORE_URL}" target="_blank" rel="noopener noreferrer">${APP_STORE_ICON_SVG}${escapeHtml(data.cta.appStorePrimary)}</a>`;
}

export function renderCtaBox({ localeMeta, landingData, slug, position }) {
  const { play, feedback, sub } = practice[localeMeta.pathSlug];
  const link = `/${localeMeta.pathSlug}/?utm_source=seo_${localeMeta.pathSlug}_blog&utm_medium=organic&utm_campaign=${encodeURIComponent(slug)}&utm_content=${position}`;
  return `
    <aside class="practice-banner" data-cta-position="${position}">
      <div>
        <a href="${escapeHtml(link)}">Jazzify</a>
        <h3>${escapeHtml(play)} ${escapeHtml(feedback)}</h3>
        ${position === 'bottom' ? `<p>${escapeHtml(sub)}</p>
          <img src="/newLP/instruments.webp" alt="${escapeHtml(landingData.instruments.heading)}" width="1080" height="360" loading="lazy" />` : ''}
      </div>
      ${storeButton(landingData)}
    </aside>`;
}

export function renderLandingHtml({ localeMeta, data, alternates, cssHref, bannerScriptHref }) {
  const { play, feedback, sub, login, signup, library } = practice[localeMeta.pathSlug];
  const title = `Jazzify | ${play} ${feedback}`;
  const description = `${play} ${feedback} ${sub} ${library}`;
  const canonical = `${SITE_ORIGIN}/${localeMeta.pathSlug}/`;
  const blogUrl = `/${localeMeta.pathSlug}/blog/`;
  const questions = [
    data.faq.items[0], // App UI languages
    ...[data.instruments.mic, data.instruments.midi].map(({ badge, body }) => ({ q: badge, a: body })),
  ];

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Jazzify',
      applicationCategory: 'EducationalApplication',
      operatingSystem: 'Web, iOS',
      url: canonical,
      inLanguage: localeMeta.bcp47,
      description: description,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: questions.map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.a,
        },
      })),
    },
  ];

  const serializedJsonLd = JSON.stringify(jsonLd).replaceAll('<', '\\u003c');

  return `<!doctype html>
<html lang="${escapeHtml(localeMeta.bcp47)}" dir="${escapeHtml(localeMeta.dir)}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <meta name="robots" content="index,follow,max-image-preview:large" />
  <link rel="canonical" href="${escapeHtml(canonical)}" />
${renderHreflangTags(alternates)}
  <meta property="og:type" content="website" />
  <meta property="og:locale" content="${escapeHtml(localeMeta.ogLocale)}" />
  <meta property="og:site_name" content="Jazzify" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:url" content="${escapeHtml(canonical)}" />
  <meta property="og:image" content="${DEFAULT_OG_IMAGE}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${DEFAULT_OG_IMAGE}" />
  <link rel="stylesheet" href="${escapeHtml(cssHref)}" />
  ${bannerScriptHref ? `<script src="${escapeHtml(bannerScriptHref)}" data-current-locale="${escapeHtml(localeMeta.code)}" defer></script>` : ''}
  <script type="application/ld+json">${serializedJsonLd}</script>
</head>
<body class="practice-page">
  <header class="site-header">
    <div class="shell site-header__inner">
      <a class="brand" href="/${localeMeta.pathSlug}/">Jazzify<span>.</span></a>
      <nav class="site-nav" aria-label="Main navigation">
        <a href="${blogUrl}">${escapeHtml(data.nav.blog)}</a>
      </nav>
    </div>
  </header>
  <main class="shell">
    <section class="practice-hero">
      <div>
        <h1>${escapeHtml(play)} <span>${escapeHtml(feedback)}</span></h1>
        <p>${escapeHtml(sub)}</p>
      </div>
      <img src="/newLP/hero-poster.webp?v=battle" width="1280" height="720" alt="Jazzify" fetchpriority="high" />
      ${storeButton(data)}
    </section>
    <details>
      <summary>${escapeHtml(data.instruments.heading)}
        <img src="/newLP/instruments.webp" width="1080" height="360" alt="" />
      </summary>
      <p>${escapeHtml(data.instruments.midi.title)} · ${escapeHtml(data.instruments.mic.title)}</p>
      <img class="practice-examples" src="/newLP/instrument-examples.webp" width="1080" height="720" loading="lazy" alt="${escapeHtml(data.instruments.heading)}" />
    </details>
    <p class="practice-count"><bdi>${(333 * 12).toLocaleString(localeMeta.bcp47)}</bdi> · <bdi>${escapeHtml(library)}</bdi></p>
    <details>
      <summary>${escapeHtml(data.faq.heading)}</summary>
      ${questions.map(({ q, a }) => `<strong>${escapeHtml(q)}</strong><p>${escapeHtml(a)}</p>`).join('')}
    </details>
  </main>
  <footer class="site-footer">
    <div class="shell site-footer__inner">
      <div class="practice-access">
        <a href="/login">${escapeHtml(login)}</a>
        <a href="/signup">${escapeHtml(signup)}</a>
      </div>
      <nav class="site-nav" aria-label="Footer navigation">
        <a href="/${localeMeta.pathSlug}/">${escapeHtml(data.nav.home)}</a>
        <a href="${blogUrl}">${escapeHtml(data.nav.blog)}</a>
        <a href="${SITE_ORIGIN}/terms">${escapeHtml(data.footer.terms)}</a>
        <a href="${SITE_ORIGIN}/privacy">${escapeHtml(data.footer.privacy)}</a>
        <a href="${SITE_ORIGIN}/contact">${escapeHtml(data.footer.contact)}</a>
      </nav>
    </div>
  </footer>
</body>
</html>
`;
}
