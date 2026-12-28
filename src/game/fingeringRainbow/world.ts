import { Application, Assets, Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import { FLUTE_KEYS, KEY_LABEL, type FluteKey } from './rules';
import { QUALITY, RAINBOW_COLORS, lowerQuality, stageLayout, type QualityName } from './presentation';
import { guideTone, type GuideTone } from './session';
import layout from './art/layout.json';

interface KeyBox {
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
}

interface LayoutFile {
  width: number;
  height: number;
  play: { left: number; right: number };
  keys: Record<FluteKey, KeyBox>;
}

const fluteLayout = layout as LayoutFile;

interface FadeRainbow {
  colors: number;
  fromRight: boolean;
  life: number;
}

interface Spark {
  sprite: Sprite;
  active: boolean;
  vx: number;
  vy: number;
  life: number;
}

export interface RainbowSnapshot {
  colors: number;
  fromRight: boolean;
  mask: number;
  target: number;
  flashMask: number;
  matched: boolean;
  flashUntil: number;
  paused: boolean;
  playing: boolean;
}

export interface RainbowWorld {
  snapshot: RainbowSnapshot;
  setQuality: (name: QualityName, locked: boolean) => void;
  setActive: (active: boolean) => void;
  sparkle: () => void;
  fadeRainbow: (colors: number, fromRight: boolean) => void;
  keyAt: (clientX: number, clientY: number) => FluteKey | null;
  destroy: () => void;
}

const skyArt = import.meta.glob('../balloonLongTone/art/{sky,cloud-*}.webp', { eager: true, import: 'default' });
const fluteArt = import.meta.glob('./art/*.webp', { eager: true, import: 'default' });

const artUrl = (table: Record<string, unknown>, name: string): string | null => {
  const entry = Object.entries(table).find(([path]) => path.endsWith(`/${name}`))?.[1];
  return typeof entry === 'string' ? entry : null;
};

const makeSparkTexture = (): Texture => {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Texture.WHITE;
  const glow = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(0.4, 'rgba(255,236,160,0.9)');
  glow.addColorStop(1, 'rgba(255,200,80,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 32, 32);
  return Texture.from(canvas);
};

const coverSky = (sprite: Sprite, width: number, height: number): void => {
  const texW = sprite.texture.width || 1;
  const texH = sprite.texture.height || 1;
  const scale = Math.max(width / texW, height / texH);
  sprite.width = texW * scale;
  sprite.height = texH * scale;
  sprite.position.set(width / 2, height / 2);
};

export const createWorld = async (
  host: HTMLElement,
  reducedMotion: boolean,
  onFrame: (now: number) => void,
): Promise<RainbowWorld> => {
  const app = new Application();
  await app.init({
    preference: 'webgl',
    backgroundAlpha: 0,
    antialias: false,
    autoDensity: true,
    resolution: Math.min(window.devicePixelRatio || 1, 1.5),
    resizeTo: host,
  });
  host.append(app.canvas);
  app.canvas.style.width = '100%';
  app.canvas.style.height = '100%';
  app.canvas.setAttribute('aria-hidden', 'true');

  const urls = [...Object.values(skyArt), ...Object.values(fluteArt)].filter((entry): entry is string => typeof entry === 'string');
  if (urls.length > 0) await Assets.load(urls);

  const sky = new Graphics();
  const cloudLayer = new Container();
  const rainbowLayer = new Graphics();
  const fluteLayer = new Container();
  const glowLayer = new Graphics();
  const sparkLayer = new Container();
  app.stage.addChild(sky, cloudLayer, rainbowLayer, fluteLayer, glowLayer, sparkLayer);

  const skyUrl = artUrl(skyArt, 'sky.webp');
  const skySprite = skyUrl ? new Sprite(Texture.from(skyUrl)) : null;
  if (skySprite) {
    skySprite.anchor.set(0.5);
    app.stage.addChildAt(skySprite, 0);
  }
  const cloudTextures = [0, 1, 2].map((index) => {
    const url = artUrl(skyArt, `cloud-${index}.webp`);
    return url ? Texture.from(url) : Texture.WHITE;
  });
  const clouds: Sprite[] = [];
  for (let i = 0; i < 5; i++) {
    const cloud = new Sprite(cloudTextures[i % cloudTextures.length] ?? Texture.WHITE);
    cloud.anchor.set(0.5);
    clouds.push(cloud);
    cloudLayer.addChild(cloud);
  }

  const bodyUrl = artUrl(fluteArt, 'flute-body.webp');
  const body = new Sprite(bodyUrl ? Texture.from(bodyUrl) : Texture.WHITE);
  body.anchor.set(0.5);
  fluteLayer.addChild(body);

  const keySprites = new Map<FluteKey, Sprite>();
  const labels = new Map<FluteKey, Text>();
  for (const key of FLUTE_KEYS) {
    const url = artUrl(fluteArt, `key-${key}.webp`);
    const sprite = new Sprite(url ? Texture.from(url) : Texture.WHITE);
    sprite.anchor.set(0.5);
    fluteLayer.addChild(sprite);
    keySprites.set(key, sprite);
    const label = new Text({
      text: KEY_LABEL[key],
      style: { fill: 0x17365a, fontSize: 18, fontWeight: '700', fontFamily: 'system-ui, sans-serif' },
    });
    label.anchor.set(0.5);
    fluteLayer.addChild(label);
    labels.set(key, label);
  }

  const sparkTexture = makeSparkTexture();
  const sparks: Spark[] = [];
  for (let i = 0; i < 80; i++) {
    const sprite = new Sprite(sparkTexture);
    sprite.anchor.set(0.5);
    sprite.visible = false;
    sparkLayer.addChild(sprite);
    sparks.push({ sprite, active: false, vx: 0, vy: 0, life: 0 });
  }

  const snapshot: RainbowSnapshot = {
    colors: 0,
    fromRight: false,
    mask: 0,
    target: 0,
    flashMask: 0,
    matched: false,
    flashUntil: 0,
    paused: false,
    playing: false,
  };

  let quality: QualityName = 'standard';
  let locked = false;
  let slow = 0;
  let sparkCursor = 0;
  let painted = '';
  let grow = 1;
  let shownColors = 0;
  let shownFromRight = false;
  const fading: FadeRainbow[] = [];
  const keyScreen = new Map<FluteKey, { x: number; y: number; r: number }>();

  const paintSky = (width: number, height: number): void => {
    sky.clear();
    if (skySprite) {
      coverSky(skySprite, width, height);
    } else {
      sky.rect(0, 0, width, height).fill(0x8ed8ff);
    }
  };

  const layoutStage = (): void => {
    const width = app.screen.width;
    const height = app.screen.height;
    const stage = stageLayout(width, height);
    paintSky(width, height);
    for (let i = 0; i < clouds.length; i++) {
      const cloud = clouds[i];
      if (!cloud) continue;
      cloud.visible = i < QUALITY[quality].layers;
      cloud.scale.set(0.7 + i * 0.18);
      cloud.alpha = 0.35 + i * 0.08;
      if (cloud.x === 0 && cloud.y === 0) {
        cloud.position.set((i * 0.23 + 0.1) * width, (0.16 + (i % 3) * 0.14) * height);
      }
    }
    body.position.set(stage.flute.x + stage.flute.width / 2, stage.flute.y + stage.flute.height / 2);
    body.width = stage.flute.width;
    body.height = stage.flute.height;
    for (const key of FLUTE_KEYS) {
      const sprite = keySprites.get(key);
      const label = labels.get(key);
      const box = fluteLayout.keys[key];
      if (!sprite || !label || !box) continue;
      sprite.position.copyFrom(body.position);
      sprite.width = stage.flute.width;
      sprite.height = stage.flute.height;
      const x = stage.flute.x + (box.cx / fluteLayout.width) * stage.flute.width;
      const y = stage.flute.y + (box.cy / fluteLayout.height) * stage.flute.height;
      label.position.set(x, y);
      label.style.fontSize = Math.max(12, stage.flute.height * 0.08);
      const radius = Math.max(box.w / fluteLayout.width * stage.flute.width, box.h / fluteLayout.height * stage.flute.height) * 0.62;
      keyScreen.set(key, { x, y, r: radius });
    }
    painted = '';
  };

  const drawArc = (colors: number, fromRight: boolean, alpha: number, amount: number): void => {
    if (colors <= 0 || alpha <= 0) return;
    const stage = stageLayout(app.screen.width, app.screen.height);
    const { x, y, radius } = stage.rainbow;
    for (let i = 0; i < colors; i++) {
      const span = (i === colors - 1 ? amount : 1) * Math.PI;
      if (span <= 0.001) continue;
      const color = RAINBOW_COLORS[i] ?? 0xffffff;
      const band = radius - i * 7;
      if (fromRight) rainbowLayer.arc(x, y, band, 0, -span, true);
      else rainbowLayer.arc(x, y, band, Math.PI, Math.PI + span, false);
      rainbowLayer.stroke({ width: 7, color, alpha, cap: 'round' });
    }
  };

  const toneColor = (tone: GuideTone): number => {
    if (tone === 'matched') return 0x3dcc7a;
    if (tone === 'held') return 0x1d4f9c;
    if (tone === 'guide') return 0x7ec8ff;
    if (tone === 'release') return 0xff9a3c;
    return 0xffffff;
  };

  const paintKeys = (now: number): void => {
    const flashing = now < snapshot.flashUntil && snapshot.mask === 0;
    const target = flashing ? snapshot.flashMask : snapshot.target;
    const state = `${snapshot.mask}|${target}|${flashing ? 1 : 0}`;
    if (state === painted) return;
    painted = state;
    glowLayer.clear();
    for (const key of FLUTE_KEYS) {
      const sprite = keySprites.get(key);
      const label = labels.get(key);
      if (!sprite) continue;
      const tone = guideTone(target, snapshot.mask, key, flashing);
      sprite.tint = toneColor(tone);
      if (label) label.style.fill = tone === 'held' ? 0xffffff : 0x17365a;
      if (tone !== 'guide') continue;
      const spot = keyScreen.get(key);
      if (!spot) continue;
      glowLayer.circle(spot.x, spot.y, spot.r).stroke({ width: 4, color: 0xb9e4ff, alpha: 0.95 });
    }
  };

  const burst = (x: number, y: number): void => {
    const limit = QUALITY[quality].particles;
    for (let n = 0; n < Math.min(18, limit); n++) {
      let spark: Spark | null = null;
      for (let i = 0; i < limit; i++) {
        const candidate = sparks[(sparkCursor + i) % sparks.length];
        if (candidate && !candidate.active) {
          spark = candidate;
          sparkCursor = (sparkCursor + i + 1) % sparks.length;
          break;
        }
      }
      if (!spark) break;
      spark.active = true;
      spark.life = 0.7;
      spark.vx = Math.cos(n * 1.7) * (28 + (n % 5) * 10);
      spark.vy = Math.sin(n * 1.7) * (28 + (n % 5) * 10) - 16;
      spark.sprite.visible = true;
      spark.sprite.position.set(x, y);
      spark.sprite.alpha = 1;
    }
  };

  app.ticker.maxFPS = QUALITY[quality].fps;
  app.ticker.add((ticker) => {
    const dt = Math.min(0.05, ticker.deltaMS / 1000);
    onFrame(performance.now());
    if (!locked) {
      if (ticker.deltaMS > 28) slow += 1;
      else slow = Math.max(0, slow - 1);
      if (slow > 24 && quality !== 'low') {
        quality = lowerQuality(quality);
        slow = 0;
        app.ticker.maxFPS = QUALITY[quality].fps;
        app.renderer.resolution = Math.min(window.devicePixelRatio || 1, QUALITY[quality].resolution);
        layoutStage();
      }
    }
    const width = app.screen.width;
    const height = app.screen.height;
    if (!snapshot.paused && !reducedMotion) {
      for (let i = 0; i < clouds.length; i++) {
        const cloud = clouds[i];
        if (!cloud || !cloud.visible) continue;
        cloud.x += (8 + i * 6) * dt;
        if (cloud.x > width + 80) cloud.x = -80;
      }
    }
    if (snapshot.colors !== shownColors || snapshot.fromRight !== shownFromRight) {
      grow = snapshot.colors > shownColors && snapshot.colors > 0 && !reducedMotion ? 0 : 1;
      shownColors = snapshot.colors;
      shownFromRight = snapshot.fromRight;
    }
    if (!snapshot.paused && grow < 1) grow = Math.min(1, grow + dt / 0.25);
    rainbowLayer.clear();
    drawArc(snapshot.colors, snapshot.fromRight, 0.95, grow);
    for (let i = fading.length - 1; i >= 0; i--) {
      const item = fading[i];
      if (!item) continue;
      if (!snapshot.paused) item.life -= dt;
      drawArc(item.colors, item.fromRight, Math.max(0, item.life / 0.8), 1);
      if (item.life <= 0) fading.splice(i, 1);
    }
    paintKeys(performance.now());
    const limit = QUALITY[quality].particles;
    for (let i = 0; i < sparks.length; i++) {
      const spark = sparks[i];
      if (!spark?.active) continue;
      if (i >= limit) {
        spark.active = false;
        spark.sprite.visible = false;
        continue;
      }
      spark.life -= dt;
      spark.sprite.x += spark.vx * dt;
      spark.sprite.y += spark.vy * dt;
      spark.sprite.alpha = Math.max(0, spark.life);
      if (spark.life <= 0) {
        spark.active = false;
        spark.sprite.visible = false;
      }
    }
  });

  const onResize = (): void => {
    app.renderer.resize(host.clientWidth, host.clientHeight);
    layoutStage();
  };
  window.addEventListener('resize', onResize);
  layoutStage();

  return {
    snapshot,
    setQuality: (name, lock) => {
      quality = name;
      locked = lock;
      app.ticker.maxFPS = QUALITY[name].fps;
      app.renderer.resolution = Math.min(window.devicePixelRatio || 1, QUALITY[name].resolution);
      layoutStage();
    },
    setActive: (active) => {
      if (active) app.ticker.start();
      else app.ticker.stop();
    },
    sparkle: () => {
      const stage = stageLayout(app.screen.width, app.screen.height);
      burst(stage.rainbow.x, stage.rainbow.y - stage.rainbow.radius * 0.2);
    },
    fadeRainbow: (colors, fromRight) => {
      fading.push({ colors, fromRight, life: 0.8 });
    },
    keyAt: (clientX, clientY) => {
      const rect = app.canvas.getBoundingClientRect();
      const stage = stageLayout(app.screen.width, app.screen.height);
      const x = ((clientX - rect.left) / rect.width) * app.screen.width;
      const y = ((clientY - rect.top) / rect.height) * app.screen.height;
      let best: FluteKey | null = null;
      let bestDist = Number.POSITIVE_INFINITY;
      for (const key of FLUTE_KEYS) {
        const box = fluteLayout.keys[key];
        if (!box) continue;
        const left = stage.flute.x + (box.x / fluteLayout.width) * stage.flute.width;
        const top = stage.flute.y + (box.y / fluteLayout.height) * stage.flute.height;
        const w = (box.w / fluteLayout.width) * stage.flute.width;
        const h = (box.h / fluteLayout.height) * stage.flute.height;
        const padX = Math.max(8, w * 0.2);
        const padY = Math.max(14, h * 0.45);
        if (x < left - padX || x > left + w + padX || y < top - padY || y > top + h + padY) continue;
        const cx = stage.flute.x + (box.cx / fluteLayout.width) * stage.flute.width;
        const cy = stage.flute.y + (box.cy / fluteLayout.height) * stage.flute.height;
        const dist = (x - cx) * (x - cx) + (y - cy) * (y - cy);
        if (dist < bestDist) {
          best = key;
          bestDist = dist;
        }
      }
      return best;
    },
    destroy: () => {
      window.removeEventListener('resize', onResize);
      app.destroy(true);
    },
  };
};
