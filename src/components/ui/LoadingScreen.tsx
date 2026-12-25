import React, { useEffect } from 'react';
import { recordLoadingScreenShown } from '@/utils/analytics/loadTransitionMetrics';
import LoadProgressBar from '@/components/ui/LoadProgressBar';
import { useAuthStore } from '@/stores/authStore';
import { getStoredPreferredLocale, resolveAudienceLocale } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';

interface LoadingScreenProps {
  /** 0–1。未指定のときは不定バー。 */
  progress?: number;
  message?: string;
  error?: string | null;
  onRetry?: () => void;
  /** ページ遷移など短い待ち向け。ヒントを省略する。 */
  compact?: boolean;
}

/**
 * ローディング画面コンポーネント
 * アプリの言語設定（プロフィール / localStorage）をブラウザ言語より優先する。
 * useMemo で固定しない（認証完了後にプロフィールが入っても再判定できるようにする）。
 */
const LoadingScreen: React.FC<LoadingScreenProps> = ({
  progress,
  message,
  error,
  onRetry,
  compact = false,
}) => {
  const profile = useAuthStore((s) => s.profile);
  const locale = resolveAudienceLocale({
    preferredLocale: profile?.preferred_locale ?? getStoredPreferredLocale(),
  });
  const { t } = useTranslation(locale, 'common');

  const defaultMessage = 'Loading Jazzify...';
  const displayMessage = message ?? defaultMessage;
  const showPercent = progress !== undefined;

  useEffect(() => {
    recordLoadingScreenShown(compact ? `compact:${displayMessage}` : displayMessage);
  }, [compact, displayMessage]);

  if (error) {
    return (
      <div className="min-h-screen bg-gradient-game flex items-center justify-center p-4">
        <div className="bg-game-surface rounded-xl shadow-2xl border border-red-500 max-w-md w-full p-8 text-center">
          <div className="text-5xl mb-4">⚠️</div>
          <h2 className="text-xl font-bold text-red-400 mb-4">
            {t('loading.errorTitle')}
          </h2>
          <p className="text-gray-300 mb-6 text-sm">
            {error}
          </p>
          {onRetry && (
            <button
              onClick={onRetry}
              className="btn btn-primary w-full"
            >
              {t('common.retry')}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-game flex items-center justify-center p-4">
      <div className="text-center">
        <div className={compact ? 'relative mb-4' : 'relative mb-8'}>
          <div className={compact ? 'w-12 h-12 mx-auto' : 'w-20 h-20 mx-auto'}>
            <div className="absolute inset-0 border-4 border-primary-600 border-opacity-20 rounded-full" />
            <div className="absolute inset-0 border-4 border-transparent border-t-primary-600 rounded-full animate-spin" />
            <div className="absolute inset-0 flex items-center justify-center">
              <span className={compact ? 'text-lg text-primary-400 animate-pulse' : 'text-2xl text-primary-400 animate-pulse'}>
                🎵
              </span>
            </div>
          </div>
        </div>

        {!compact ? (
          <h1 className="text-3xl font-bold text-white mb-2 text-gradient">
            Jazzify
          </h1>
        ) : null}

        <p className={compact ? 'text-primary-300 mb-4 text-sm animate-pulse' : 'text-primary-300 mb-6 animate-pulse'}>
          {displayMessage}
        </p>

        <div className={compact ? 'w-48 mx-auto mb-2' : 'w-64 mx-auto mb-4'}>
          <LoadProgressBar
            value={progress}
            showPercent={showPercent}
          />
        </div>

        {!compact ? (
          <div className="mt-8 text-sm text-gray-400 max-w-md mx-auto">
            <p className="mb-2">
              {t('loading.midiTip')}
            </p>
            <p className="text-xs">
              {t('loading.initialNote')}
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
};

export default LoadingScreen;
