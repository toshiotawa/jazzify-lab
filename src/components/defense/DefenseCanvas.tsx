/**
 * Defense mode canvas host. Drawing is driven imperatively by the game loop via `draw(runtime, hud)`
 * so no React state changes per frame.
 */
import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import {
  applyWebCanvasShadowBlurGuard,
  getEffectiveCanvasDpr,
} from '@/utils/canvasOptimizations';

import { getBattleViewport } from '@/game/earTraining/canvas/earTrainingBattleLayout';
import { BACKGROUND_IMAGE_URLS } from '@/game/earTraining/canvas/earTrainingBattleBackground';
import { BATTLE_EFFECT_SPRITE_URLS } from '@/game/earTraining/canvas/earTrainingBattleImageAssets';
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
  DEFENSE_SWEEP_URLS,
  createDefenseSceneAssets,
  drawDefenseScene,
  invalidateBackgroundCache,
  type DefenseSceneAssets,
} from '@/game/defense/drawDefenseScene';
import { DEFENSE_PLAYER_SCENE_IMAGE_URLS } from '@/game/defense/defensePlayerSprites';
import type { DefenseSceneHud } from '@/game/defense/defenseSceneHud';
import type { DefenseRuntime } from '@/game/defense/defenseTypes';

export interface DefenseCanvasHandle {
  draw: (runtime: DefenseRuntime, hud: DefenseSceneHud) => void;
}

interface DefenseCanvasProps {
  readonly className?: string;
}

const DEFENSE_SCENE_IMAGE_URLS = [
  ...DEFENSE_PLAYER_SCENE_IMAGE_URLS,
  ...DEFENSE_SWEEP_URLS,
  BATTLE_EFFECT_SPRITE_URLS.fireball,
  ...Object.values(BACKGROUND_IMAGE_URLS),
] as const;

export const DefenseCanvas = forwardRef<DefenseCanvasHandle, DefenseCanvasProps>(
  ({ className }, ref) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
    const sizeRef = useRef({ width: 0, height: 0 });
    const atlasRef = useRef<DefenseEnemySpriteAtlas | null>(null);
    const assetsRef = useRef<DefenseSceneAssets | null>(null);

    useImperativeHandle(ref, () => ({
      draw: (runtime: DefenseRuntime, hud: DefenseSceneHud) => {
        const ctx = ctxRef.current;
        if (!ctx) return;
        const { width, height } = sizeRef.current;
        if (width <= 0 || height <= 0) return;
        drawDefenseScene(ctx, width, height, runtime, hud, atlasRef.current, assetsRef.current);
      },
    }), []);

    useEffect(() => {
      let cancelled = false;
      const backgroundCache: BackgroundCacheState = {
        width: 0,
        height: 0,
        timingCalibrationLayout: false,
        canvas: null,
      };

      const cachedAtlas = getCachedDefenseEnemySprites();
      if (cachedAtlas) {
        atlasRef.current = cachedAtlas;
      }

      const loadedImages = copyCachedBattleImages(DEFENSE_SCENE_IMAGE_URLS);
      assetsRef.current = createDefenseSceneAssets(loadedImages, backgroundCache);

      void loadDefenseEnemySprites((atlas) => {
        if (!cancelled) atlasRef.current = atlas;
      });
      void preloadEarTrainingBattleImages(DEFENSE_SCENE_IMAGE_URLS, (imageMap) => {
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
      applyWebCanvasShadowBlurGuard(ctx);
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
        const scene = getBattleViewport(width, height);
        ctx.setTransform(canvas.width / scene.width, 0, 0, canvas.height / scene.height, 0, 0);
        sizeRef.current = scene;
        if (assetsRef.current) {
          invalidateBackgroundCache(assetsRef.current.backgroundCache);
        }
      };

      resize();
      const observer = new ResizeObserver(resize);
      if (canvas.parentElement) observer.observe(canvas.parentElement);
      return () => {
        observer.disconnect();
        ctxRef.current = null;
      };
    }, []);

    return <canvas ref={canvasRef} className={className} aria-hidden />;
  },
);

DefenseCanvas.displayName = 'DefenseCanvas';
