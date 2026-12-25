import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { CodeRunDemoFinishOutcome } from '@/components/survival/codeRun/CodeRunGameScreen';
import {
  CODE_RUN_HERO_SPRITE_HEIGHT,
  CODE_RUN_HERO_SPRITE_URL,
  CODE_RUN_HERO_SPRITE_WIDTH,
} from '@/components/survival/codeRun/codeRunSpriteUrls';
import type { DifficultyConfig } from '@/components/survival/SurvivalTypes';
import { fetchSurvivalStage } from '@/components/survival/SurvivalStageDefinitions';
import type { CodeRunDemoDifficulty } from '@/embed/codeRunDemoCatalog';
import {
  applyDemoConfigToStage,
  buildCodeRunDemoLpUrl,
  resolveCodeRunDemo,
  resolveCodeRunDemoDifficulty,
} from '@/embed/codeRunDemoCatalog';
import {
  CODE_RUN_DEMO_EVENTS,
  trackCodeRunDemoEvent,
} from '@/embed/codeRunDemoAnalytics';
import { useSurvivalMidiSession } from '@/hooks/useSurvivalMidiSession';
import {
  DEFAULT_SURVIVAL_BGM_SETTINGS,
  fetchSurvivalBgmSettings,
  fetchSurvivalDifficultySettings,
  resolveStageBgmUrl,
  toSurvivalBgmSettingsMap,
} from '@/platform/supabaseSurvival';
import { installDvhViewport } from '@/utils/dvhViewport';
import { isIphoneSafari, requestAppFullscreen } from '@/utils/fullscreenSupport';
import { useTranslation } from '@/i18n/useTranslation';
import { resolveAudienceLocale } from '@/utils/globalAudience';
import './embedCodeRunStart.css';

const LazyCodeRunGameScreen = React.lazy(
  () => import('@/components/survival/codeRun/CodeRunGameScreen'),
);

type EmbedScreen = 'pre' | 'playing' | 'finished';

const EmbedCodeRunPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const demoId = searchParams.get('id');
  const autoStart = searchParams.get('fs') === '1';
  const embedFrom = searchParams.get('from');
  const demoConfig = useMemo(() => resolveCodeRunDemo(demoId), [demoId]);
  const audienceLocale = resolveAudienceLocale({ preferredLocale: demoConfig?.lpLocale });
  const { t } = useTranslation(audienceLocale, 'game');
  const survivalMidi = useSurvivalMidiSession();
  const rootRef = useRef<HTMLDivElement | null>(null);

  const [difficulty, setDifficulty] = useState<CodeRunDemoDifficulty>(() => (
    resolveCodeRunDemoDifficulty(searchParams.get('d'))
    ?? resolveCodeRunDemo(demoId)?.defaultDifficulty
    ?? 'easy'
  ));

  const trackContext = useMemo(
    () => (demoConfig ? { demoConfig, difficulty, from: embedFrom } : null),
    [demoConfig, difficulty, embedFrom],
  );

  const [screen, setScreen] = useState<EmbedScreen>('pre');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [stageDefinition, setStageDefinition] = useState<Awaited<ReturnType<typeof fetchSurvivalStage>>>(null);
  const [gameConfig, setGameConfig] = useState<DifficultyConfig | null>(null);
  const [finishOutcome, setFinishOutcome] = useState<CodeRunDemoFinishOutcome | null>(null);
  const didAutoStartRef = useRef(false);

  /** LP 内に埋め込む場合、LP へ戻す CTA は無意味なので登録ページへ向ける */
  const ctaTarget = searchParams.get('cta') === 'signup' ? 'signup' : 'lp';
  const lpUrl = demoConfig
    ? buildCodeRunDemoLpUrl(demoConfig, { from: embedFrom })
    : 'https://jazzify.jp/';

  useEffect(() => installDvhViewport(), []);

  const loadStage = useCallback(async () => {
    if (!demoConfig) {
      setLoadError(t('embedCodeRun.unknownDemoId'));
      return null;
    }
    setLoadError(null);
    const row = await fetchSurvivalStage(demoConfig.mapCategory, demoConfig.stageNumber);
    if (!row || row.playMode !== 'code_run') {
      setLoadError(t('embedCodeRun.stageNotFound'));
      return null;
    }
    const stage = applyDemoConfigToStage(row, difficulty);

    let bgmSettings = DEFAULT_SURVIVAL_BGM_SETTINGS;
    try {
      bgmSettings = toSurvivalBgmSettingsMap(await fetchSurvivalBgmSettings());
    } catch { /* fallback */ }

    let baseConfig: DifficultyConfig = {
      difficulty: stage.difficulty,
      displayName: stage.name,
      description: stage.name,
      descriptionEn: stage.nameEn,
      allowedChords: stage.allowedChords,
      enemySpawnRate: 1,
      enemySpawnCount: 1,
      enemyStatMultiplier: 1,
      expMultiplier: 1,
      itemDropRate: 1,
      bgmUrl: resolveStageBgmUrl(stage, bgmSettings),
    };

    try {
      const settings = await fetchSurvivalDifficultySettings();
      const matched = settings.find((entry) => entry.difficulty === stage.difficulty);
      if (matched) {
        baseConfig = {
          ...baseConfig,
          displayName: matched.displayName,
          description: matched.description ?? stage.name,
          descriptionEn: matched.descriptionEn ?? stage.nameEn,
          enemySpawnRate: matched.enemySpawnRate,
          enemySpawnCount: matched.enemySpawnCount,
          enemyStatMultiplier: matched.enemyStatMultiplier,
          expMultiplier: matched.expMultiplier,
          itemDropRate: matched.itemDropRate,
        };
      }
    } catch { /* noop */ }

    setStageDefinition(stage);
    setGameConfig(baseConfig);
    return stage;
  }, [demoConfig, difficulty, t]);

  const startDemo = useCallback(async () => {
    if (!demoConfig || !trackContext) return;
    const stage = await loadStage();
    if (!stage) return;
    // ステージ取得成功後にのみ play を送る（失敗時にキーイベントを汚さない）
    trackCodeRunDemoEvent(CODE_RUN_DEMO_EVENTS.play, trackContext);
    setScreen('playing');
  }, [demoConfig, loadStage, trackContext]);

  useEffect(() => {
    if (!autoStart || didAutoStartRef.current || !demoConfig) return;
    didAutoStartRef.current = true;
    void startDemo().then(() => {
      if (rootRef.current) {
        void requestAppFullscreen(rootRef.current);
      }
    });
  }, [autoStart, demoConfig, startDemo]);

  const handleFinish = useCallback((outcome: CodeRunDemoFinishOutcome) => {
    if (!trackContext) return;
    if (outcome === 'clear') {
      trackCodeRunDemoEvent(CODE_RUN_DEMO_EVENTS.clear, trackContext);
    } else if (outcome === 'timeout') {
      trackCodeRunDemoEvent(CODE_RUN_DEMO_EVENTS.timeout, trackContext);
    }
    setFinishOutcome(outcome);
    setScreen('finished');
  }, [trackContext]);

  const openFullscreenTab = useCallback(() => {
    if (!demoConfig) return;
    const params = new URLSearchParams({ id: demoConfig.id, fs: '1', d: difficulty });
    if (embedFrom?.trim()) params.set('from', embedFrom.trim());
    if (ctaTarget === 'signup') params.set('cta', 'signup');
    const url = `${window.location.origin}/embed/code-run?${params.toString()}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  }, [ctaTarget, demoConfig, difficulty, embedFrom]);

  const handleCtaClick = useCallback(() => {
    if (!trackContext) return;
    trackCodeRunDemoEvent(CODE_RUN_DEMO_EVENTS.ctaClick, trackContext, {
      outcome: finishOutcome ?? 'unknown',
      cta_target: ctaTarget,
    });
  }, [ctaTarget, finishOutcome, trackContext]);

  if (!demoConfig) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black px-6 text-center text-white">
        <div>
          <h1 className="text-xl font-bold">{t('embedCodeRun.demoNotFound')}</h1>
          <p className="mt-2 text-sm text-white/70">
            {t('embedCodeRun.demoHint')}
          </p>
        </div>
      </div>
    );
  }

  const difficultyOptions: readonly {
    readonly value: CodeRunDemoDifficulty;
    readonly name: string;
    readonly hint: string;
  }[] = [
    {
      value: 'easy',
      name: 'EASY',
      hint: t('embedCodeRun.hintEasy'),
    },
    {
      value: 'normal',
      name: 'NORMAL',
      hint: t('embedCodeRun.hintNormal'),
    },
  ];

  return (
    <div
      ref={rootRef}
      className="min-h-screen bg-black text-white"
      style={{ minHeight: 'var(--dvh, 100dvh)' }}
    >
      {screen === 'pre' && (
        <div className="ecr-screen">
          <div className="ecr-screen__scanlines" aria-hidden="true" />
          <div className="ecr-screen__inner">
            <p className="ecr-eyebrow">JAZZIFY</p>
            <h1 className="ecr-logo">Chord Run</h1>
            <p className="ecr-lead">
              {t('embedCodeRun.lead')}
            </p>

            <div className="ecr-difficulty" role="group" aria-label={t('embedCodeRun.difficulty')}>
              {difficultyOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className="ecr-difficulty__option"
                  aria-pressed={difficulty === option.value}
                  onClick={() => setDifficulty(option.value)}
                >
                  <span className="ecr-difficulty__name">{option.name}</span>
                  <span className="ecr-difficulty__hint">{option.hint}</span>
                </button>
              ))}
            </div>

            {loadError && <p className="ecr-error">{loadError}</p>}

            <div className="ecr-stage" aria-hidden="true">
              <img
                className="ecr-stage__hero"
                src={CODE_RUN_HERO_SPRITE_URL}
                width={CODE_RUN_HERO_SPRITE_WIDTH}
                height={CODE_RUN_HERO_SPRITE_HEIGHT}
                alt=""
                decoding="async"
              />
              <div className="ecr-stage__ground" />
            </div>

            <button
              type="button"
              onClick={() => { void startDemo(); }}
              className="ecr-start"
            >
              <span className="ecr-start__shine" aria-hidden="true" />
              <span className="ecr-start__caret" aria-hidden="true">▶</span>
              {t('embedCodeRun.start')}
            </button>

            {isIphoneSafari() && (
              <button type="button" onClick={openFullscreenTab} className="ecr-secondary">
                {t('embedCodeRun.openFullscreen')}
              </button>
            )}
          </div>
        </div>
      )}

      {screen === 'playing' && stageDefinition && gameConfig && (
        <React.Suspense fallback={<div className="flex min-h-screen items-center justify-center">{t('survival.loading')}</div>}>
          <LazyCodeRunGameScreen
            difficulty={stageDefinition.difficulty}
            config={gameConfig}
            stageDefinition={stageDefinition}
            autoRun
            hintMode={demoConfig.hintMode}
            onBackToSelect={() => setScreen('pre')}
            onBackToMenu={() => setScreen('pre')}
            survivalMidi={survivalMidi}
            preferredLocale={demoConfig.lpLocale}
            fullscreenRootRef={rootRef}
            onOpenFullscreenTab={isIphoneSafari() ? openFullscreenTab : undefined}
            demoMode={{
              timeLimitSec: demoConfig.timeLimitSec,
              onFinish: handleFinish,
            }}
          />
        </React.Suspense>
      )}

      {screen === 'finished' && (
        <div className="ecr-screen">
          <div className="ecr-screen__scanlines" aria-hidden="true" />
          <div className="ecr-screen__inner">
            <p className="ecr-eyebrow">
              {finishOutcome === 'clear' ? 'STAGE CLEAR' : 'GAME OVER'}
            </p>
            <h2 className="ecr-logo">
              {finishOutcome === 'clear'
                ? t('embedCodeRun.niceRun')
                : finishOutcome === 'timeout'
                  ? t('embedCodeRun.timesUp')
                  : t('embedCodeRun.tryAgain')}
            </h2>
            <p className="ecr-lead">
              {t('embedCodeRun.finishedLead')}
            </p>

            <div className="ecr-stage" aria-hidden="true">
              <img
                className="ecr-stage__hero"
                src={CODE_RUN_HERO_SPRITE_URL}
                width={CODE_RUN_HERO_SPRITE_WIDTH}
                height={CODE_RUN_HERO_SPRITE_HEIGHT}
                alt=""
                decoding="async"
              />
              <div className="ecr-stage__ground" />
            </div>

            {ctaTarget === 'signup' ? (
              <a
                href="/signup"
                target="_top"
                onClick={handleCtaClick}
                className="ecr-start"
              >
                <span className="ecr-start__shine" aria-hidden="true" />
                <span className="ecr-start__caret" aria-hidden="true">▶</span>
                {t('embedCodeRun.startFree')}
              </a>
            ) : (
              <a
                href={lpUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleCtaClick}
                className="ecr-start"
              >
                <span className="ecr-start__shine" aria-hidden="true" />
                <span className="ecr-start__caret" aria-hidden="true">▶</span>
                {t('embedCodeRun.exploreJazzify')}
              </a>
            )}

            <button
              type="button"
              onClick={() => {
                setFinishOutcome(null);
                setScreen('pre');
              }}
              className="ecr-secondary"
            >
              {t('embedCodeRun.playAgain')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default EmbedCodeRunPage;
