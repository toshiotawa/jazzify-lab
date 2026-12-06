import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { cn } from '@/utils/cn';
import type { CodeRunPixelScaleMode } from '@/utils/codeRunLayout';
import { computeCodeRunPixelScale, computeCodeRunVisibleCameraAxis } from '@/utils/codeRunLayout';
import type { CodeRunChordNameText, CodeRunJumpFeedbackEffect, CodeRunMapSpec, CodeRunPlayer, CodeRunState, CodeRunTileKind } from './CodeRunTypes';

type ImageMap = Record<string, HTMLImageElement>;

export interface CodeRunCanvasHandle {
  draw: (state: CodeRunState) => void;
}

interface CodeRunCanvasProps {
  /** 初期マップおよび命令的 draw() 呼び出し前の描画用状態 */
  state: CodeRunState;
  className?: string;
  pixelScaleMode?: CodeRunPixelScaleMode;
  pixelScaleFactor?: number;
}

const loadImage = (url: string): HTMLImageElement => {
  const image = new Image();
  image.decoding = 'async';
  image.src = url;
  return image;
};

const collectAssetUrls = (map: CodeRunMapSpec): string[] => {
  const urls = new Set<string>();
  urls.add(map.assets.background);
  urls.add(map.assets.playerHurt);
  for (const url of map.assets.player) urls.add(url);
  for (const url of map.assets.slime) urls.add(url);
  const { tiles } = map.assets;
  urls.add(tiles.ground);
  if (tiles.groundTop) urls.add(tiles.groundTop);
  if (tiles.groundTopLeft) urls.add(tiles.groundTopLeft);
  if (tiles.groundTopRight) urls.add(tiles.groundTopRight);
  urls.add(tiles.brick);
  urls.add(tiles.platform);
  urls.add(tiles.block);
  urls.add(tiles.spike);
  urls.add(tiles.flag);
  return [...urls];
};

const applySharpCanvas = (ctx: CanvasRenderingContext2D): void => {
  ctx.imageSmoothingEnabled = false;
  ctx.imageSmoothingQuality = 'low';
};

function useImages(map: CodeRunMapSpec): ImageMap {
  return useMemo(() => {
    const images: ImageMap = {};
    for (const url of collectAssetUrls(map)) images[url] = loadImage(url);
    return images;
  }, [map]);
}

const drawImageOrRect = (
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement | undefined,
  x: number,
  y: number,
  width: number,
  height: number,
  fallback: string,
): void => {
  const rx = Math.round(x);
  const ry = Math.round(y);
  const rw = Math.round(width);
  const rh = Math.round(height);
  if (image?.complete && image.naturalWidth > 0) {
    ctx.drawImage(image, rx, ry, rw, rh);
    return;
  }
  ctx.fillStyle = fallback;
  ctx.fillRect(rx, ry, rw, rh);
};

const tileColor: Record<CodeRunTileKind, string> = {
  ground: '#4a3828',
  brick: '#5c4030',
  platform: '#3d3028',
  block: '#6a4a32',
};

const buildGroundSurfaceColumns = (solids: CodeRunMapSpec['solids'], groundSurfaceY: number, tileSize: number): Set<number> => {
  const columns = new Set<number>();
  for (const tile of solids) {
    if (tile.kind === 'ground' && tile.y === groundSurfaceY) {
      columns.add(Math.round(tile.x / tileSize));
    }
  }
  return columns;
};

const tileImageUrl = (
  tiles: CodeRunMapSpec['assets']['tiles'],
  kind: CodeRunTileKind,
  tile: { x: number; y: number },
  groundSurfaceY: number,
  tileSize: number,
  groundSurfaceColumns: Set<number>,
): string => {
  if (kind === 'ground' && tile.y === groundSurfaceY) {
    const col = Math.round(tile.x / tileSize);
    const hasLeft = groundSurfaceColumns.has(col - 1);
    const hasRight = groundSurfaceColumns.has(col + 1);
    if (!hasLeft && tiles.groundTopLeft) return tiles.groundTopLeft;
    if (!hasRight && tiles.groundTopRight) return tiles.groundTopRight;
    if (tiles.groundTop) return tiles.groundTop;
  }
  return tiles[kind];
};

export interface CodeRunBackgroundLayout {
  drawW: number;
  drawH: number;
  drawY: number;
  /** 画像下端より下を埋めるグラデーション開始 Y。不要なら null。 */
  gradientTop: number | null;
}

/** 背景画像下端の霧色（グラデーション接続用）。 */
const CODE_RUN_BG_GRADIENT_TOP = '#6d4a7a';
const CODE_RUN_BG_GRADIENT_MID = '#452a52';
const CODE_RUN_BG_GRADIENT_BOTTOM = '#1a0c22';
const CODE_RUN_BG_PARALLAX_Y = 0.08;
const JUMP_FEEDBACK_PARTICLES = [
  { symbol: '♪', dx: -22, dy: -13, color: 'rgba(126, 233, 255,' },
  { symbol: '✦', dx: 0, dy: -20, color: 'rgba(255, 229, 122,' },
  { symbol: '♪', dx: 23, dy: -11, color: 'rgba(255, 245, 185,' },
] as const;

/** 横タイル前提で幅に合わせ、縦長ワールドは cameraY パララックスで上へ流す。 */
export const computeBackgroundLayout = (
  viewWidth: number,
  viewHeight: number,
  naturalWidth: number,
  naturalHeight: number,
  worldHeight: number,
  cameraY: number,
): CodeRunBackgroundLayout => {
  const drawW = viewWidth;
  const drawH = naturalHeight * (viewWidth / naturalWidth);
  const bottomAlignedY = viewHeight - drawH;

  let drawY: number;
  if (worldHeight > viewHeight) {
    const rawDrawY = bottomAlignedY - cameraY * CODE_RUN_BG_PARALLAX_Y;
    drawY = Math.min(0, rawDrawY);
  } else {
    drawY = (viewHeight - drawH) / 2 - cameraY * CODE_RUN_BG_PARALLAX_Y;
  }

  const roundedDrawY = Math.round(drawY);
  const roundedDrawH = Math.round(drawH);
  const imageBottom = roundedDrawY + roundedDrawH;
  const gradientTop = imageBottom < viewHeight ? imageBottom : null;

  return { drawW, drawH, drawY: roundedDrawY, gradientTop };
};

interface CachedBgGradient {
  topY: number;
  viewHeight: number;
  gradient: CanvasGradient;
}

const drawBackgroundGradient = (
  ctx: CanvasRenderingContext2D,
  gradientTop: number,
  viewWidth: number,
  viewHeight: number,
  cacheRef: React.MutableRefObject<CachedBgGradient | null>,
): void => {
  const topY = Math.max(0, Math.round(gradientTop));
  if (topY >= viewHeight) return;
  let cached = cacheRef.current;
  if (!cached || cached.topY !== topY || cached.viewHeight !== viewHeight) {
    const gradient = ctx.createLinearGradient(0, topY, 0, viewHeight);
    gradient.addColorStop(0, CODE_RUN_BG_GRADIENT_TOP);
    gradient.addColorStop(0.45, CODE_RUN_BG_GRADIENT_MID);
    gradient.addColorStop(1, CODE_RUN_BG_GRADIENT_BOTTOM);
    cached = { topY, viewHeight, gradient };
    cacheRef.current = cached;
  }
  ctx.fillStyle = cached.gradient;
  ctx.fillRect(0, topY, viewWidth, viewHeight - topY);
};

const drawBackground = (
  ctx: CanvasRenderingContext2D,
  state: CodeRunState,
  images: ImageMap,
  cameraX: number,
  cameraY: number,
  gradientCacheRef: React.MutableRefObject<CachedBgGradient | null>,
): void => {
  const { map } = state;
  const bg = images[map.assets.background];
  ctx.fillStyle = '#071026';
  ctx.fillRect(0, 0, map.viewWidth, map.viewHeight);
  if (bg?.complete && bg.naturalWidth > 0) {
    const layout = computeBackgroundLayout(
      map.viewWidth,
      map.viewHeight,
      bg.naturalWidth,
      bg.naturalHeight,
      map.worldHeight,
      cameraY,
    );
    const drawW = Math.round(layout.drawW);
    const drawH = Math.round(layout.drawH);
    if (layout.gradientTop !== null) {
      drawBackgroundGradient(ctx, layout.gradientTop, map.viewWidth, map.viewHeight, gradientCacheRef);
    }
    const parallax = -(cameraX * 0.18) % drawW;
    for (let x = parallax - drawW; x < map.viewWidth + drawW; x += drawW) {
      ctx.drawImage(bg, Math.round(x), layout.drawY, drawW, drawH);
    }
    ctx.fillStyle = 'rgba(6, 10, 18, 0.22)';
    ctx.fillRect(0, 0, map.viewWidth, map.viewHeight);
    const groundBandTop = map.groundRow * map.tileSize - map.tileSize * 2;
    ctx.fillStyle = 'rgba(12, 16, 24, 0.12)';
    ctx.fillRect(0, groundBandTop, map.viewWidth, map.viewHeight - groundBandTop);
  }
};

const drawPlayerSprite = (
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement | undefined,
  player: CodeRunState['player'],
  fallback: string,
): void => {
  const footY = Math.round(player.y + player.height);
  const centerX = Math.round(player.x + player.width / 2);

  if (!image?.complete || image.naturalWidth <= 0 || image.naturalHeight <= 0) {
    ctx.fillStyle = fallback;
    ctx.fillRect(Math.round(player.x), Math.round(player.y), Math.round(player.width), Math.round(player.height));
    return;
  }

  const drawW = image.naturalWidth;
  const drawH = image.naturalHeight;
  const drawX = Math.round(centerX - drawW / 2);
  const drawY = Math.round(footY - drawH);

  if (player.facing < 0) {
    const anchorX = Math.round(centerX + drawW / 2);
    ctx.save();
    ctx.translate(anchorX, drawY);
    ctx.scale(-1, 1);
    ctx.drawImage(image, 0, 0);
    ctx.restore();
    return;
  }

  ctx.drawImage(image, drawX, drawY);
};

const codeRunJumpFeedbackProgress = (
  effect: CodeRunJumpFeedbackEffect,
  elapsedSec: number,
): number | null => {
  const progress = (elapsedSec - effect.startedAtSec) / effect.durationSec;
  if (progress < 0 || progress > 1) return null;
  return progress;
};

const drawJumpFeedbackEffect = (
  ctx: CanvasRenderingContext2D,
  effect: CodeRunJumpFeedbackEffect | null,
  elapsedSec: number,
): void => {
  if (!effect) return;
  const progress = codeRunJumpFeedbackProgress(effect, elapsedSec);
  if (progress === null) return;

  const easeOut = 1 - ((1 - progress) ** 3);
  const fade = 1 - progress;
  const centerX = effect.x;
  const footY = effect.y - 2;
  const radiusX = 18 + 24 * easeOut;
  const radiusY = 5 + 7 * easeOut;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = 2;
  ctx.strokeStyle = `rgba(126, 233, 255, ${0.48 * fade})`;
  ctx.beginPath();
  ctx.ellipse(centerX, footY, radiusX, radiusY, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 1;
  ctx.strokeStyle = `rgba(255, 223, 116, ${0.38 * fade})`;
  ctx.beginPath();
  ctx.ellipse(centerX, footY, radiusX * 0.68, radiusY * 0.72, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const particle of JUMP_FEEDBACK_PARTICLES) {
    const spread = 0.72 + easeOut * 0.38;
    const px = centerX + particle.dx * spread;
    const py = footY + particle.dy - progress * 14;
    ctx.fillStyle = `${particle.color} ${0.56 * fade})`;
    ctx.fillText(particle.symbol, px, py);
  }
  ctx.restore();
};

const drawChordNameTexts = (
  ctx: CanvasRenderingContext2D,
  texts: readonly CodeRunChordNameText[],
  player: CodeRunPlayer,
  elapsedSec: number,
): void => {
  if (texts.length === 0) return;
  const headX = player.x + player.width / 2;
  const headY = player.y - 12;
  ctx.save();
  ctx.font = 'bold 26px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = 'rgba(0,0,0,0.85)';
  ctx.lineWidth = 3;
  ctx.fillStyle = '#d9f2ff';
  for (const text of texts) {
    const progress = (elapsedSec - text.startedAtSec) / text.durationSec;
    if (progress < 0 || progress >= 1) continue;
    const alpha = 1 - progress;
    const offsetY = -40 * progress;
    ctx.globalAlpha = alpha;
    ctx.strokeText(text.text, headX + 1.5, headY + offsetY - 1.5);
    ctx.fillText(text.text, headX, headY + offsetY);
  }
  ctx.restore();
};

const shouldBlinkInvulnerable = (state: CodeRunState): boolean => {
  if (state.player.invulFrames <= 0) return false;
  const tick = Math.floor(state.elapsedSec * 60);
  return Math.floor(tick / 4) % 2 === 0;
};

const CodeRunCanvasInner = forwardRef<CodeRunCanvasHandle, CodeRunCanvasProps>(({
  state,
  className,
  pixelScaleMode = 'fit',
  pixelScaleFactor = 1,
}, ref) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const gradientCacheRef = useRef<CachedBgGradient | null>(null);
  const latestStateRef = useRef<CodeRunState>(state);
  const images = useImages(state.map);
  const imagesRef = useRef<ImageMap>(images);
  imagesRef.current = images;

  // マップ毎の地面表面列をキャッシュし、毎フレームの全タイル走査と Set 確保を無くす。
  const groundSurfaceCacheRef = useRef<{ map: CodeRunMapSpec; columns: Set<number> } | null>(null);

  const { viewWidth, viewHeight } = state.map;
  const [pixelScale, setPixelScale] = useState(1);
  const pixelScaleRef = useRef(pixelScale);
  pixelScaleRef.current = pixelScale;
  const bufferScaleRef = useRef(1);
  const containerSizeRef = useRef({ width: 0, height: 0 });

  const renderState = useCallback((targetState: CodeRunState): void => {
    latestStateRef.current = targetState;
    const ctx = ctxRef.current;
    if (!ctx) return;

    const { map } = targetState;
    const scale = pixelScaleRef.current;
    const bufferScale = bufferScaleRef.current;

    ctx.setTransform(bufferScale, 0, 0, bufferScale, 0, 0);
    applySharpCanvas(ctx);

    // cover 表示では見切れた分だけカメラを寄せ直さないと、プレイヤーが画面外へ出てしまう。
    const container = containerSizeRef.current;
    const visibleWidth = scale > 0
      ? Math.min(map.viewWidth, container.width / scale)
      : map.viewWidth;
    const visibleHeight = scale > 0
      ? Math.min(map.viewHeight, container.height / scale)
      : map.viewHeight;
    const cameraX = computeCodeRunVisibleCameraAxis(
      targetState.cameraX,
      targetState.player.x + targetState.player.width / 2,
      visibleWidth,
      map.viewWidth,
      map.worldWidth,
    );
    const cameraY = computeCodeRunVisibleCameraAxis(
      targetState.cameraY,
      targetState.player.y + targetState.player.height / 2,
      visibleHeight,
      map.viewHeight,
      map.worldHeight,
    );

    const activeImages = imagesRef.current;
    drawBackground(ctx, targetState, activeImages, cameraX, cameraY, gradientCacheRef);
    ctx.save();
    ctx.translate(-Math.round(cameraX), -Math.round(cameraY));

    const tileImages = map.assets.tiles;
    const groundSurfaceY = map.groundRow * map.tileSize;
    let groundSurfaceCache = groundSurfaceCacheRef.current;
    if (!groundSurfaceCache || groundSurfaceCache.map !== map) {
      groundSurfaceCache = {
        map,
        columns: buildGroundSurfaceColumns(map.solids, groundSurfaceY, map.tileSize),
      };
      groundSurfaceCacheRef.current = groundSurfaceCache;
    }
    const groundSurfaceColumns = groundSurfaceCache.columns;

    for (const tile of map.solids) {
      if (tile.x + tile.width < cameraX - map.tileSize || tile.x > cameraX + map.viewWidth + map.tileSize) continue;
      if (tile.y + tile.height < cameraY - map.tileSize || tile.y > cameraY + map.viewHeight + map.tileSize) continue;
      const url = tileImageUrl(tileImages, tile.kind, tile, groundSurfaceY, map.tileSize, groundSurfaceColumns);
      drawImageOrRect(
        ctx,
        activeImages[url],
        tile.x,
        tile.y,
        tile.width,
        tile.height,
        tileColor[tile.kind],
      );
    }

    for (const spike of map.spikes) {
      if (spike.x + spike.width < cameraX - map.tileSize || spike.x > cameraX + map.viewWidth + map.tileSize) continue;
      if (spike.y + spike.height < cameraY - map.tileSize || spike.y > cameraY + map.viewHeight + map.tileSize) continue;
      drawImageOrRect(ctx, activeImages[tileImages.spike], spike.x, spike.y, spike.width, spike.height, '#5a6078');
    }

    const flag = activeImages[tileImages.flag];
    const flagY = map.goalY ?? map.groundRow * map.tileSize - 84;
    ctx.fillStyle = '#3a3048';
    ctx.fillRect(map.goalX, flagY, 5, 84);
    drawImageOrRect(ctx, flag, map.goalX + 3, flagY, 56, 48, '#e8a040');

    const slimeFrames = map.assets.slime;
    const enemyScale = 1.12;
    for (const enemy of targetState.enemies) {
      if (!enemy.alive) continue;
      const frame = slimeFrames[Math.abs(Math.floor(enemy.anim)) % slimeFrames.length];
      const ew = enemy.width * enemyScale;
      const eh = enemy.height * enemyScale;
      const ex = enemy.x - (ew - enemy.width) / 2;
      const ey = enemy.y - (eh - enemy.height);
      drawImageOrRect(ctx, activeImages[frame], ex, ey, ew, eh, '#7fd75a');
    }

    drawJumpFeedbackEffect(ctx, targetState.jumpFeedbackEffect, targetState.elapsedSec);
    if (!shouldBlinkInvulnerable(targetState)) {
      const playerFrames = map.assets.player;
      const useHurt = targetState.player.hurtFrames > 0;
      const playerIndex = useHurt
        ? -1
        : !targetState.player.onGround
          ? Math.min(3, playerFrames.length - 1)
          : Math.abs(targetState.player.vx) > 0.3
            ? Math.abs(Math.floor(targetState.player.runPhase)) % Math.max(1, playerFrames.length - 1)
            : 0;
      const frameUrl = useHurt
        ? map.assets.playerHurt
        : (playerFrames[playerIndex] ?? playerFrames[0]);
      const playerImage = activeImages[frameUrl];
      drawPlayerSprite(ctx, playerImage, targetState.player, '#e9d7ff');
    }
    drawChordNameTexts(ctx, targetState.chordNameTexts, targetState.player, targetState.elapsedSec);

    ctx.restore();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }, []);

  useImperativeHandle(ref, () => ({
    draw: renderState,
  }), [renderState]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = (): void => {
      const { width, height } = el.getBoundingClientRect();
      containerSizeRef.current.width = width;
      containerSizeRef.current.height = height;
      setPixelScale(computeCodeRunPixelScale(width, height, viewWidth, viewHeight, pixelScaleMode, pixelScaleFactor));
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [viewWidth, viewHeight, pixelScaleMode, pixelScaleFactor]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // ドット絵 (imageRendering: 'pixelated') のため Retina DPR 倍率は掛けず、
    // バッファ倍率を最大 2 に抑えて画面録画時のピクセル転送・GPU 負荷を大幅削減する。
    const bufferScale = Math.max(1, Math.min(2, pixelScale));
    bufferScaleRef.current = bufferScale;
    canvas.width = Math.round(viewWidth * bufferScale);
    canvas.height = Math.round(viewHeight * bufferScale);
    canvas.style.width = `${viewWidth * pixelScale}px`;
    canvas.style.height = `${viewHeight * pixelScale}px`;

    const ctx = canvas.getContext('2d', { alpha: false });
    ctxRef.current = ctx;
    gradientCacheRef.current = null;
    if (ctx) {
      applySharpCanvas(ctx);
      renderState(latestStateRef.current);
    }
  }, [viewWidth, viewHeight, pixelScale, renderState]);

  useEffect(() => {
    renderState(state);
  }, [images, state, renderState]);

  return (
    <div
      ref={containerRef}
      className={cn('flex h-full w-full items-center justify-center', className)}
    >
      <canvas
        ref={canvasRef}
        style={{ display: 'block', imageRendering: 'pixelated' }}
      />
    </div>
  );
});

CodeRunCanvasInner.displayName = 'CodeRunCanvas';

const CodeRunCanvas = React.memo(CodeRunCanvasInner);

export default CodeRunCanvas;
