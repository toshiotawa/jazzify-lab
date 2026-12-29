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

export function renderLandingHtml({ localeMeta, data, alternates, blogPosts, cssHref, bannerScriptHref }) {
  const isIap = localeMeta.billingMode === 'iap';
  const canonical = `${SITE_ORIGIN}/${localeMeta.pathSlug}/`;
  const webSignupUrl = `${SITE_ORIGIN}/?utm_source=seo_${localeMeta.pathSlug}&utm_medium=organic&utm_campaign=localized_lp`;
  const blogUrl = `/${localeMeta.pathSlug}/blog/`;

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Jazzify',
      applicationCategory: 'EducationalApplication',
      operatingSystem: 'Web, iOS',
      url: canonical,
      inLanguage: localeMeta.bcp47,
      description: data.seo.description,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: data.faq.items.map((item) => ({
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

  const ctaButtonsHtml = isIap
    ? `
      <a class="btn btn-primary" href="${APP_STORE_URL}" target="_blank" rel="noopener noreferrer">${APP_STORE_ICON_SVG}${escapeHtml(data.cta.appStorePrimary)}</a>
      <a class="btn btn-secondary" href="${blogUrl}">${escapeHtml(data.nav.blog)}</a>
    `
    : `
      <a class="btn btn-primary" href="${escapeHtml(webSignupUrl)}">${escapeHtml(data.cta.webPrimary)}</a>
      <a class="btn btn-secondary" href="${APP_STORE_URL}" target="_blank" rel="noopener noreferrer">${APP_STORE_ICON_SVG}${escapeHtml(data.cta.appStoreSecondary)}</a>
    `;

  const navCtaHtml = isIap
    ? `<a class="btn btn-primary btn-sm" href="${APP_STORE_URL}" target="_blank" rel="noopener noreferrer">${APP_STORE_ICON_SVG}${escapeHtml(data.cta.appStorePrimary)}</a>`
    : `<a class="btn btn-primary btn-sm" href="${escapeHtml(webSignupUrl)}">${escapeHtml(data.cta.webPrimary)}</a>`;

  const pricingCardsHtml = data.pricing.plans
    .map((plan) => {
      const planHref = isIap ? APP_STORE_URL : webSignupUrl;
      const planTarget = isIap ? ' target="_blank" rel="noopener noreferrer"' : '';
      return `
        <article class="card${plan.highlight ? ' card--highlight' : ''}">
          ${plan.badge ? `<span class="badge">${escapeHtml(plan.badge)}</span>` : ''}
          <h3>${escapeHtml(plan.name)}</h3>
          <div class="price">${escapeHtml(plan.price)}${plan.suffix ? ` <span>${escapeHtml(plan.suffix)}</span>` : ''}</div>
          <p>${escapeHtml(plan.summary)}</p>
          <ul class="feature-list">
            ${plan.features.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}
          </ul>
          <a class="btn ${plan.highlight ? 'btn-primary' : 'btn-secondary'}" href="${escapeHtml(planHref)}"${planTarget}>${escapeHtml(plan.cta)}</a>
        </article>`;
    })
    .join('\n');

  const blogCardsHtml = blogPosts
    .map(
      (post) => `
        <article class="card">
          <span class="badge">${escapeHtml(post.categoryLabel)}</span>
          <h3><a href="/${localeMeta.pathSlug}/blog/${escapeHtml(post.slug)}/">${escapeHtml(post.title)}</a></h3>
          <p>${escapeHtml(post.description)}</p>
        </article>`,
    )
    .join('\n');

  return `<!doctype html>
<html lang="${escapeHtml(localeMeta.bcp47)}" dir="${escapeHtml(localeMeta.dir)}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(data.seo.title)}</title>
  <meta name="description" content="${escapeHtml(data.seo.description)}" />
  <meta name="robots" content="index,follow,max-image-preview:large" />
  <link rel="canonical" href="${escapeHtml(canonical)}" />
${renderHreflangTags(alternates)}
  <meta property="og:type" content="website" />
  <meta property="og:locale" content="${escapeHtml(localeMeta.ogLocale)}" />
  <meta property="og:site_name" content="Jazzify" />
  <meta property="og:title" content="${escapeHtml(data.seo.title)}" />
  <meta property="og:description" content="${escapeHtml(data.seo.description)}" />
  <meta property="og:url" content="${escapeHtml(canonical)}" />
  <meta property="og:image" content="${DEFAULT_OG_IMAGE}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(data.seo.title)}" />
  <meta name="twitter:description" content="${escapeHtml(data.seo.description)}" />
  <meta name="twitter:image" content="${DEFAULT_OG_IMAGE}" />
  <link rel="stylesheet" href="${escapeHtml(cssHref)}" />
  ${bannerScriptHref ? `<script src="${escapeHtml(bannerScriptHref)}" data-current-locale="${escapeHtml(localeMeta.code)}" defer></script>` : ''}
  <script type="application/ld+json">${serializedJsonLd}</script>
</head>
<body>
  <header class="site-header">
    <div class="shell site-header__inner">
      <a class="brand" href="/${localeMeta.pathSlug}/">Jazzify<span>.</span></a>
      <nav class="site-nav" aria-label="Main navigation">
        <a href="#features">${escapeHtml(data.nav.features)}</a>
        <a href="#modes">${escapeHtml(data.nav.modes)}</a>
        <a href="#pricing">${escapeHtml(data.nav.pricing)}</a>
        <a href="${blogUrl}">${escapeHtml(data.nav.blog)}</a>
        ${navCtaHtml}
      </nav>
    </div>
  </header>

  <main>
    <section class="hero">
      <div class="shell hero__grid">
        <div>
          <span class="eyebrow">${escapeHtml(data.hero.eyebrow)}</span>
          <h1>${escapeHtml(data.hero.title)}</h1>
          <p class="hero__lead">${escapeHtml(data.hero.subtitle)}</p>
          <div class="cta-row">
            ${ctaButtonsHtml}
          </div>
          <div class="notice-box" role="note">
            <p><strong>${escapeHtml(data.disclosures.uiLanguageTitle)}:</strong> ${escapeHtml(data.disclosures.uiLanguageBody)}</p>
            <p><strong>${escapeHtml(data.disclosures.billingTitle)}:</strong> ${escapeHtml(data.disclosures.billingBody)}</p>
          </div>
        </div>
        <div class="hero__media">
          <img src="${DEFAULT_OG_IMAGE}" alt="${escapeHtml(data.hero.imageAlt)}" width="1280" height="720" loading="eager" decoding="async" />
        </div>
      </div>
    </section>

    <section class="section" id="features">
      <div class="shell">
        <h2>${escapeHtml(data.features.heading)}</h2>
        <p class="section__lead">${escapeHtml(data.features.lead)}</p>
        <div class="grid-3">
          ${data.features.items
            .map(
              (item) => `
            <article class="card">
              <h3>${escapeHtml(item.title)}</h3>
              <p>${escapeHtml(item.body)}</p>
            </article>`,
            )
            .join('\n')}
        </div>
      </div>
    </section>

    <section class="section" id="instruments">
      <div class="shell">
        <h2>${escapeHtml(data.instruments.heading)}</h2>
        <p class="section__lead">${escapeHtml(data.instruments.lead)}</p>
        <div class="grid-2">
          <article class="card">
            <span class="badge">${escapeHtml(data.instruments.midi.badge)}</span>
            <h3>${escapeHtml(data.instruments.midi.title)}</h3>
            <p>${escapeHtml(data.instruments.midi.body)}</p>
          </article>
          <article class="card">
            <span class="badge">${escapeHtml(data.instruments.mic.badge)}</span>
            <h3>${escapeHtml(data.instruments.mic.title)}</h3>
            <p>${escapeHtml(data.instruments.mic.body)}</p>
          </article>
        </div>
      </div>
    </section>

    <section class="section" id="modes">
      <div class="shell">
        <h2>${escapeHtml(data.modes.heading)}</h2>
        <p class="section__lead">${escapeHtml(data.modes.lead)}</p>
        <div class="grid-3">
          ${data.modes.items
            .map(
              (mode) => `
            <article class="card">
              <h3>${escapeHtml(mode.title)}</h3>
              <p>${escapeHtml(mode.body)}</p>
            </article>`,
            )
            .join('\n')}
        </div>
      </div>
    </section>

    <section class="section" id="roadmap">
      <div class="shell">
        <h2>${escapeHtml(data.roadmap.heading)}</h2>
        <p class="section__lead">${escapeHtml(data.roadmap.lead)}</p>
        <ol class="roadmap">
          ${data.roadmap.steps
            .map(
              (step, idx) => `
            <li>
              <div class="roadmap__step">${escapeHtml(step.label || `Step ${idx + 1}`)}</div>
              <h3>${escapeHtml(step.title)}</h3>
              <p>${escapeHtml(step.body)}</p>
            </li>`,
            )
            .join('\n')}
        </ol>
      </div>
    </section>

    <section class="section" id="community">
      <div class="shell">
        <div class="card card--highlight">
          <span class="badge">${escapeHtml(data.community.badge)}</span>
          <h2>${escapeHtml(data.community.heading)}</h2>
          <p>${escapeHtml(data.community.body)}</p>
          <p><strong>${escapeHtml(data.community.separationNote)}</strong></p>
        </div>
      </div>
    </section>

    <section class="section" id="pricing">
      <div class="shell">
        <h2>${escapeHtml(data.pricing.heading)}</h2>
        <p class="section__lead">${escapeHtml(data.pricing.lead)}</p>
        <div class="grid-2">
          ${pricingCardsHtml}
        </div>
        ${data.pricing.premiumNote ? `<p class="section__lead">${escapeHtml(data.pricing.premiumNote)}</p>` : ''}
        <div class="notice-box" role="note">
          <p><strong>${escapeHtml(data.disclosures.billingTitle)}:</strong> ${escapeHtml(data.disclosures.billingBody)}</p>
          <p><strong>${escapeHtml(data.disclosures.uiLanguageTitle)}:</strong> ${escapeHtml(data.disclosures.uiLanguageBody)}</p>
          <p>${escapeHtml(data.community.separationNote)}</p>
        </div>
      </div>
    </section>

    <section class="section" id="guides">
      <div class="shell">
        <h2>${escapeHtml(data.blogSection.heading)}</h2>
        <p class="section__lead">${escapeHtml(data.blogSection.lead)}</p>
        <div class="grid-3">
          ${blogCardsHtml}
        </div>
      </div>
    </section>

    <section class="section" id="faq">
      <div class="shell">
        <h2>${escapeHtml(data.faq.heading)}</h2>
        <div class="faq-list">
          ${data.faq.items
            .map(
              (item) => `
            <details class="faq-item">
              <summary>${escapeHtml(item.q)}</summary>
              <p>${escapeHtml(item.a)}</p>
            </details>`,
            )
            .join('\n')}
        </div>
      </div>
    </section>
  </main>

  <footer class="site-footer">
    <div class="shell site-footer__inner">
      <span>© 2026 Jazzify</span>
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
