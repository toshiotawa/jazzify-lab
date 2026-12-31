import React, { useEffect } from 'react';
import { Link, Navigate } from 'react-router-dom';
import PublicPageHelmet from '@/components/seo/PublicPageHelmet';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import { resolveAudienceLocale, shouldUseEnglishCopy } from '@/utils/globalAudience';
import { isGeoBillingContextPending } from '@/utils/geoBillingContext';
import { useTranslation } from '@/i18n/useTranslation';
import type { AppLocale } from '@/i18n/locales';
import {
  readCoachingCopyHostname,
  resolveCoachingCopyInJapan,
} from '@/utils/coachingRegionCopy';

const CoachingPublicPage: React.FC = () => {
  const profile = useAuthStore((state) => state.profile);
  const geoCountry = useGeoStore((state) => state.country);
  const geoStatus = useGeoStore((state) => state.status);
  const ensureCountry = useGeoStore((state) => state.ensureCountry);
  useEffect(() => {
    void ensureCountry();
  }, [ensureCountry]);
  const en = shouldUseEnglishCopy({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const resolvedLocale = resolveAudienceLocale({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const uiLocale: AppLocale = en
    ? (resolvedLocale === 'ja' ? 'en' : resolvedLocale)
    : 'ja';
  const { t } = useTranslation(uiLocale, 'coaching');
  const coachingInJapan = resolveCoachingCopyInJapan(
    profile?.country,
    geoCountry,
    readCoachingCopyHostname(),
  );

  if (!coachingInJapan) {
    // 海外ではレッスンを販売しない。国の判定が終わるまでは国内の人を戻さない。
    return isGeoBillingContextPending(geoCountry, profile?.country, geoStatus)
      ? null
      : <Navigate to="/" replace />;
  }

  const examples: readonly (readonly [string, string, string])[] = [
    ['plan', t('public.ex1Title'), t('public.ex1Body')],
    ['slides', t('public.ex2Title'), t('public.ex2Body')],
    [
      'messages',
      t('public.ex3Title'),
      t('public.ex3BodyJapan'),
    ],
  ];

  const pillars = [
    {
      tag: t('public.pillar1Tag'),
      title: t('info.pillar1Title'),
      body: t('info.pillar1Body'),
    },
    {
      tag: t('public.pillar2Tag'),
      title: t('info.pillar2Title'),
      body: t('info.pillar2Body'),
    },
    {
      tag: t('public.pillar3Tag'),
      title: t('info.pillar3Title'),
      body: t('info.pillar3Body'),
    },
    {
      tag: t('public.pillar4TagJapan'),
      title: t('info.pillar4TitleJapan'),
      body: t('info.pillar4BodyJapan'),
    },
  ];

  const steps: readonly (readonly [string, string, string])[] = [
    ['01', t('public.step1Title'), t('public.step1Body')],
    ['02', t('public.step2Title'), t('public.step2Body')],
    ['03', t('public.step3Title'), t('public.step3Body')],
    [
      '04',
      t('public.step4Title'),
      t('public.step4BodyJapan'),
    ],
  ];

  const faqs = [
    { q: t('public.faq1Q'), a: t('public.faq1A') },
    { q: t('public.faq2Q'), a: t('public.faq2A') },
    {
      q: t('public.faq3Q'),
      a: t('public.faq3AJapan'),
    },
    {
      q: t('public.faq4Q'),
      a: t('public.faq4AJapan'),
    },
  ];

  return (
    <main className="h-screen overflow-y-auto bg-slate-950 text-slate-100">
      <PublicPageHelmet
        title={t('public.metaTitle')}
        description={t('public.metaDescription')}
        htmlLang={uiLocale}
      />
      <div className="mx-auto max-w-5xl px-6 py-12 sm:py-20 space-y-16">
        <header className="space-y-6 max-w-3xl">
          <Link to="/" className="text-cyan-300 font-bold">
            Jazzify
          </Link>
          <p className="text-cyan-300 tracking-widest text-sm uppercase font-semibold">
            {t('public.eyebrow')}
          </p>
          <h1 className="text-4xl sm:text-6xl font-bold leading-tight">
            {t('public.heroTitle')}
          </h1>
          <p className="text-lg text-slate-300 leading-relaxed">
            {t('public.heroLead')}
          </p>
          <div className="rounded-2xl border border-cyan-800/80 bg-slate-900/90 p-5 text-sm leading-relaxed text-slate-200 space-y-2">
            <p className="font-semibold text-cyan-300">
              {t('public.exampleHeading')}
            </p>
            <p>{t('public.exampleBody')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/login?redirect=%2Fmain%2Fcoaching-info"
              className="inline-block rounded-full bg-cyan-400 hover:bg-cyan-300 transition-colors px-7 py-3 font-bold text-slate-950"
            >
              {t('public.cta')}
            </Link>
            <span className="text-xs text-slate-400">
              {t('public.ctaNote')}
            </span>
          </div>
        </header>

        <section className="space-y-6">
          <h2 className="text-3xl font-bold">
            {t('public.pillarsHeading')}
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            {pillars.map((item) => (
              <article
                key={item.title}
                className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 space-y-2.5"
              >
                <span className="inline-block text-xs font-semibold text-cyan-300 tracking-wide">
                  {item.tag}
                </span>
                <h3 className="text-xl font-bold text-white">{item.title}</h3>
                <p className="text-sm text-slate-300 leading-relaxed">{item.body}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="space-y-6">
          <h2 className="text-3xl font-bold">
            {t('public.stepsHeading')}
          </h2>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {steps.map(([number, title, body]) => (
              <article
                key={number}
                className="rounded-2xl border border-slate-700 bg-slate-900 p-5 space-y-2.5"
              >
                <span className="text-cyan-300 font-bold">{number}</span>
                <h3 className="text-lg font-bold">{title}</h3>
                <p className="text-sm text-slate-300 leading-relaxed">{body}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="space-y-6">
          <h2 className="text-3xl font-bold">
            {t('public.previewHeading')}
          </h2>
          <div className="grid gap-6 md:grid-cols-3">
            {examples.map(([image, label, caption]) => (
              <figure key={image} className="space-y-2.5">
                <img
                  loading="lazy"
                  src={`/coaching-examples/${image}-${en ? 'en' : 'ja'}.webp`}
                  alt={label}
                  className="w-full rounded-xl border border-slate-700"
                />
                <figcaption className="space-y-1">
                  <p className="font-semibold text-white">{label}</p>
                  <p className="text-xs text-slate-400 leading-relaxed">{caption}</p>
                </figcaption>
              </figure>
            ))}
          </div>
          <p className="text-sm text-slate-300 leading-relaxed">
            {t('public.curriculumSummary')}
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-3xl font-bold">{t('public.faqHeading')}</h2>
          {faqs.map((faq) => (
            <details key={faq.q} className="rounded-xl border border-slate-800 bg-slate-900 p-5">
              <summary className="cursor-pointer font-semibold text-white">{faq.q}</summary>
              <p className="mt-3 text-sm text-slate-300 leading-relaxed">{faq.a}</p>
            </details>
          ))}
        </section>

        <section className="rounded-2xl border border-cyan-800/70 bg-gradient-to-br from-slate-900 to-cyan-950/30 p-8 text-center space-y-4">
          <h2 className="text-2xl sm:text-3xl font-bold">
            {t('public.bottomTitle')}
          </h2>
          <p className="text-sm text-slate-300 max-w-xl mx-auto leading-relaxed">
            {t('public.bottomBody')}
          </p>
          <div>
            <Link
              to="/login?redirect=%2Fmain%2Fcoaching-info"
              className="inline-block rounded-full bg-cyan-400 hover:bg-cyan-300 transition-colors px-8 py-3.5 font-bold text-slate-950"
            >
              {t('public.cta')}
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
};

export default CoachingPublicPage;
