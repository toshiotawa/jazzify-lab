import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { getEffectiveCanvasDpr } from '@/utils/canvasOptimizations';

import { BACKGROUND_IMAGE_URLS } from '@/game/earTraining/canvas/earTrainingBattleBackground';
import {
  copyCachedBattleImages,
  preloadEarTrainingBattleImages,
} from '@/game/earTraining/canvas/earTrainingBattleImagePreload';
import type { BackgroundCacheState } from '@/game/earTraining/canvas/earTrainingBattleDrawState';
import {
  getCachedDefenseEnemySprites,
  loadDefenseEnemySprites,
} from '@/game/defense/defenseEnemySprites';
import type { DefenseEnemySpriteAtlas } from '@/game/defense/defenseEnemySprites';
import {
  createTrainingSceneAssets,
  drawTrainingScene,
  invalidateBackgroundCache,
  type TrainingSceneAssets,
} from '@/game/training/drawTrainingScene';
import type { TrainingSceneHud } from '@/game/training/trainingSceneHud';
import type { TrainingRuntime } from '@/game/training/trainingTypes';
import { DEFENSE_PLAYER_SCENE_IMAGE_URLS } from '@/game/defense/defensePlayerSprites';

export interface TrainingCanvasHandle {
  draw: (runtime: TrainingRuntime, hud: TrainingSceneHud) => void;
}

interface TrainingCanvasProps {
  readonly className?: string;
}

const TRAINING_SCENE_IMAGE_URLS = [
  ...DEFENSE_PLAYER_SCENE_IMAGE_URLS,
  ...Object.values(BACKGROUND_IMAGE_URLS),
] as const;

export const TrainingCanvas = forwardRef<TrainingCanvasHandle, TrainingCanvasProps>(
  ({ className }, ref) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
    const sizeRef = useRef({ width: 0, height: 0 });
    const atlasRef = useRef<DefenseEnemySpriteAtlas | null>(null);
    const assetsRef = useRef<TrainingSceneAssets | null>(null);

    useImperativeHandle(ref, () => ({
      draw: (runtime: TrainingRuntime, hud: TrainingSceneHud) => {
        const ctx = ctxRef.current;
        if (!ctx) return;
        const { width, height } = sizeRef.current;
        if (width <= 0 || height <= 0) return;
        drawTrainingScene(ctx, width, height, runtime, hud, atlasRef.current, assetsRef.current);
      },
    }), []);

    useEffect(() => {
      let cancelled = false;
      const backgroundCache: BackgroundCacheState = {
        width: 0,
        height: 0,
        timingCalibrationLayout: false,
        compactFloorY: 0,
        canvas: null,
      };

      const cachedAtlas = getCachedDefenseEnemySprites();
      if (cachedAtlas) {
        atlasRef.current = cachedAtlas;
      }

      const loadedImages = copyCachedBattleImages(TRAINING_SCENE_IMAGE_URLS);
      assetsRef.current = createTrainingSceneAssets(loadedImages, backgroundCache);

      void loadDefenseEnemySprites((atlas) => {
        if (!cancelled) atlasRef.current = atlas;
      });
      void preloadEarTrainingBattleImages(TRAINING_SCENE_IMAGE_URLS, (imageMap) => {
        if (cancelled) return;
        for (const [url, image] of imageMap) loadedImages.set(url, image);
        invalidateBackgroundCache(backgroundCache);
      });

      return () => {
        cancelled = true;
        atlasRef.current = null;
        assetsRef.current = null;
      };
    }, []);

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return undefined;
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return undefined;
      ctxRef.current = ctx;

      const resize = (): void => {
        const parent = canvas.parentElement;
        const width = parent?.clientWidth ?? 800;
        const height = parent?.clientHeight ?? 400;
        const dpr = getEffectiveCanvasDpr();
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        sizeRef.current = { width, height };
        if (assetsRef.current) {
          invalidateBackgroundCache(assetsRef.current.backgroundCache);
        }
      };

      resize();
      window.addEventListener('resize', resize);
      return () => {
        window.removeEventListener('resize', resize);
        ctxRef.current = null;
      };
    }, []);

    return <canvas ref={canvasRef} className={className} aria-hidden />;
  },
);

TrainingCanvas.displayName = 'TrainingCanvas';
