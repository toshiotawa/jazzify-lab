import React, { Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { useTranslation } from '@/i18n/useTranslation';
import { resolveAudienceLocale } from '@/utils/globalAudience';

const EmbedCodeRunPage = React.lazy(() => import('@/embed/EmbedCodeRunPage'));

const PageFallback: React.FC = () => {
  const { t } = useTranslation(resolveAudienceLocale(), 'common');
  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-black text-white">
      {t('common.loading')}
    </div>
  );
};

const EmbedRoutes: React.FC = () => (
  <Suspense fallback={<PageFallback />}>
    <Routes>
      <Route path="/embed/code-run" element={<EmbedCodeRunPage />} />
    </Routes>
  </Suspense>
);

export default EmbedRoutes;
