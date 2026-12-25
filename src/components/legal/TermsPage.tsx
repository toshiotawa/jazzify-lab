import React from 'react';
import SiteFooter from '@/components/common/SiteFooter';
import { useNavigate } from 'react-router-dom';
import { getTermsContent, type TermsVariant } from '@/components/legal/termsContent';
import { getTermsPageSeo } from '@/components/legal/termsSeo';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import { resolveAudienceLocale } from '@/utils/globalAudience';
import PublicPageHelmet from '@/components/seo/PublicPageHelmet';

export interface TermsPageProps {
  variant?: TermsVariant;
}

const TermsPage: React.FC<TermsPageProps> = ({ variant = 'web' }) => {
  const navigate = useNavigate();
  const { profile } = useAuthStore();
  const geoCountry = useGeoStore(state => state.country);
  const locale = resolveAudienceLocale({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const isEnglishCopy = locale !== 'ja';
  const isGerman = locale === 'de';
  const isFrench = locale === 'fr';
  const termsContent = getTermsContent({
    variant,
    locale,
  });
  const seo = getTermsPageSeo(variant, locale);
  const backButtonLabel = isFrench ? '← Retour' : isGerman ? '← Zurück' : isEnglishCopy ? '← Back' : '← 戻る';
  const backButtonAria = isFrench
    ? 'Revenir à la page précédente'
    : isGerman
      ? 'Zur vorherigen Seite zurückkehren'
      : isEnglishCopy
        ? 'Go back to the previous page'
        : '前のページに戻る';
  const pageTitle =
    variant === 'ios'
      ? (isFrench ? 'Conditions d’utilisation (app iOS)' : isGerman ? 'Nutzungsbedingungen (iOS-App)' : isEnglishCopy ? 'Terms of Service (iOS App)' : '利用規約（iOSアプリ版）')
      : (isFrench ? 'Conditions d’utilisation' : isGerman ? 'Nutzungsbedingungen' : isEnglishCopy ? 'Terms of Service' : '利用規約');
  const lastUpdatedLabel = isFrench ? 'Dernière mise à jour :' : isGerman ? 'Zuletzt aktualisiert:' : isEnglishCopy ? 'Last updated:' : '最終更新日:';
  const companyFooter = isEnglishCopy ? 'KindWords LLC (Godo Kaisha KindWords)' : '合同会社KindWords';
  const contactFooter = isFrench
    ? (
        <p>
          Pour toute question concernant ces Conditions, écrivez à{' '}
          <a href="mailto:toshiotawa@me.com" className="underline text-blue-300">toshiotawa@me.com</a>.
        </p>
      )
    : isGerman
    ? (
        <p>
          Bei Fragen zu diesen Nutzungsbedingungen wenden Sie sich bitte per E-Mail an{' '}
          <a href="mailto:toshiotawa@me.com" className="underline text-blue-300">toshiotawa@me.com</a>.
        </p>
      )
    : isEnglishCopy
      ? (
          <p>
            For questions about these Terms, email{' '}
            <a href="mailto:toshiotawa@me.com" className="underline text-blue-300">toshiotawa@me.com</a>.
          </p>
        )
      : (
          <p>
            本規約に関するお問い合わせは <a href="mailto:toshiotawa@me.com" className="underline text-blue-300">toshiotawa@me.com</a> までお願いいたします。
          </p>
        );

  const helmetTitle = seo.title;

  return (
    <div className="bg-slate-900 text-white flex flex-col h-screen overflow-y-auto" style={{ WebkitOverflowScrolling: 'touch' }}>
      <PublicPageHelmet
        title={helmetTitle}
        description={seo.description}
        htmlLang={locale}
      />
      <header className="border-b border-white/10 bg-slate-900/80 backdrop-blur">
        <div className="container mx-auto px-6 py-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-sm border border-white/10"
            aria-label={backButtonAria}
          >
            {backButtonLabel}
          </button>
        </div>
      </header>

      <main className="flex-1">
        <div className="container mx-auto px-6 py-12 space-y-10">
          <header>
            <h1 className="text-3xl font-bold mb-2">{pageTitle}</h1>
            <p className="text-sm text-gray-400">{lastUpdatedLabel} {termsContent.lastUpdated}</p>
          </header>

          <div className="space-y-10">
            {termsContent.articles.map(article => (
              <article key={article.id} className="space-y-3">
                <h2 className="text-2xl font-semibold text-white">{article.title}</h2>
                {article.paragraphs.map((paragraph, index) => (
                  <p key={`${article.id}-paragraph-${index}`} className="text-gray-300 leading-relaxed">
                    {paragraph}
                  </p>
                ))}
                {article.points && (
                  <ul className="list-disc pl-6 space-y-1 text-gray-300">
                    {article.points.map((point, index) => (
                      <li key={`${article.id}-point-${index}`} className="leading-relaxed">
                        {point}
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            ))}
          </div>

          <footer className="border-t border-white/10 pt-6 text-sm text-gray-400">
            <p>{companyFooter}</p>
            {contactFooter}
          </footer>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
};

export default TermsPage;
