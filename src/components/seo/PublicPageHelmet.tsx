import React, { useMemo } from 'react';
import { Helmet } from 'react-helmet-async';
import { useLocation } from 'react-router-dom';
import type { AppLocale } from '@/i18n/locales';
import { getWindow } from '@/platform';
import { buildPublicPageSeoUrls, type PublicPageSeoMeta } from '@/utils/publicPageSeo';

interface PublicPageHelmetProps extends PublicPageSeoMeta {
  htmlLang?: AppLocale;
}

const PublicPageHelmet: React.FC<PublicPageHelmetProps> = ({
  title,
  description,
  htmlLang,
}) => {
  const { pathname } = useLocation();
  const seoUrls = useMemo(() => {
    let siteOrigin = 'https://jazzify.jp';
    try {
      siteOrigin = getWindow().location.origin;
    } catch {
      /* keep default */
    }
    return buildPublicPageSeoUrls(pathname, siteOrigin);
  }, [pathname]);
  const share = seoUrls.landingCard ?? { title, description };

  return (
    <Helmet htmlAttributes={htmlLang ? { lang: htmlLang } : undefined}>
      <title>{title}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={seoUrls.canonical} />
      {seoUrls.alternates.map((alt) => (
        <link
          key={alt.hrefLang}
          rel="alternate"
          hrefLang={alt.hrefLang}
          href={alt.href}
        />
      ))}
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content="Jazzify" />
      <meta property="og:title" content={share.title} />
      <meta property="og:description" content={share.description} />
      <meta property="og:url" content={seoUrls.canonical} />
      <meta property="og:locale" content={seoUrls.ogLocale} />
      {seoUrls.ogLocaleAlternates.map((ogAlt) => (
        <meta key={ogAlt} property="og:locale:alternate" content={ogAlt} />
      ))}
      <meta property="og:image" content={seoUrls.ogImage} />
      <meta property="og:image:type" content="image/jpeg" />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:image:alt" content={seoUrls.ogImageAlt} />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={share.title} />
      <meta name="twitter:description" content={share.description} />
      <meta name="twitter:image" content={seoUrls.ogImage} />
      <meta name="twitter:image:alt" content={seoUrls.ogImageAlt} />
    </Helmet>
  );
};

export default PublicPageHelmet;
