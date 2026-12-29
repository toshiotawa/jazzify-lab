import { Application, Assets, Container, Graphics, Sprite, Texture } from 'pixi.js';
import { balloons } from './rules';
import {
  QUALITY,
  balloonRing,
  glossAmount,
  lowerQuality,
  skyStage,
  stageLayout,
  wobbleAmount,
  type QualityName,
  type SkyStage,
} from './presentation';

interface WorldSnapshot {
  fraction: number;
  cents: number | null;
  correct: boolean;
  rainbow: boolean;
  remain: number;
  combo: number;
  paused: boolean;
  playing: boolean;
  colorIndex: number;
}

export interface BalloonWorld {
  snapshot: WorldSnapshot;
  setQuality: (name: QualityName, locked: boolean) => void;
  setActive: (active: boolean) => void;
  release: (colorIndex: number, rainbow: boolean) => void;
  resetSky: () => void;
  destroy: () => void;
}

interface Floater {
  sprite: Sprite;
  active: boolean;
  vx: number;
  vy: number;
  phase: number;
}

interface Spark {
  sprite: Sprite;
  active: boolean;
  vx: number;
  vy: number;
  life: number;
}

const art = import.meta.glob('./art/*.webp', { eager: true, import: 'default' });

const artUrl = (name: string): string | null => {
  const entry = art[`./art/${name}`];
  return typeof entry === 'string' ? entry : null;
};

const SKY_WASH: Record<SkyStage, { color: number; alpha: number }> = {
  dawn: { color: 0xffb078, alpha: 0.22 },
  day: { color: 0x7ec8ff, alpha: 0.18 },
  sunset: { color: 0xff6a3d, alpha: 0.32 },
  night: { color: 0x102044, alpha: 0.52 },
};

const makeBalloonTexture = (light: string, base: string, dark: string): Texture => {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Texture.WHITE;
  const gradient = ctx.createRadialGradient(96, 92, 18, 128, 150, 120);
  gradient.addColorStop(0, light);
  gradient.addColorStop(0.45, base);
  gradient.addColorStop(1, dark);
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.ellipse(128, 140, 92, 112, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = base;
  ctx.beginPath();
  ctx.moveTo(116, 248);
  ctx.lineTo(140, 248);
  ctx.lineTo(128, 268);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.beginPath();
  ctx.ellipse(96, 96, 22, 34, -0.5, 0, Math.PI * 2);
  ctx.fill();
  return Texture.from(canvas);
};

const makeCloudTexture = (): Texture => {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Texture.WHITE;
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.beginPath();
  ctx.ellipse(70, 78, 48, 28, 0, 0, Math.PI * 2);
  ctx.ellipse(120, 62, 58, 36, 0, 0, Math.PI * 2);
  ctx.ellipse(176, 78, 46, 26, 0, 0, Math.PI * 2);
  ctx.fill();
  return Texture.from(canvas);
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

const makeRainbowTexture = (): Texture => {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Texture.WHITE;
  const gradient = ctx.createLinearGradient(40, 40, 220, 260);
  gradient.addColorStop(0, '#ff5a7a');
  gradient.addColorStop(0.2, '#ffb347');
  gradient.addColorStop(0.4, '#ffe66d');
  gradient.addColorStop(0.6, '#5ee0a0');
  gradient.addColorStop(0.8, '#4db7ff');
  gradient.addColorStop(1, '#b57bff');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.ellipse(128, 140, 92, 112, 0, 0, Math.PI * 2);
  ctx.fill();
  return Texture.from(canvas);
};

const mixColor = (from: number, to: number, mix: number): number => {
  const fr = (from >> 16) & 255;
  const fg = (from >> 8) & 255;
  const fb = from & 255;
  const tr = (to >> 16) & 255;
  const tg = (to >> 8) & 255;
  const tb = to & 255;
  const r = Math.round(fr + (tr - fr) * mix);
  const g = Math.round(fg + (tg - fg) * mix);
  const b = Math.round(fb + (tb - fb) * mix);
  return (r << 16) | (g << 8) | b;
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
  bottomInset = 0,
): Promise<BalloonWorld> => {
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

  const artUrls = Object.values(art).filter((entry): entry is string => typeof entry === 'string');
  if (artUrls.length > 0) await Assets.load(artUrls);

  const sky = new Graphics();
  const cloudLayer = new Container();
  const floaterLayer = new Container();
  const balloonLayer = new Container();
  const sparkLayer = new Container();
  app.stage.addChild(sky, cloudLayer, floaterLayer, balloonLayer, sparkLayer);

  const fallbackCloud = makeCloudTexture();
  const cloudTextures = [0, 1, 2].map((index) => {
    const url = artUrl(`cloud-${index}.webp`);
    return url ? Texture.from(url) : fallbackCloud;
  });
  const sparkTexture = makeSparkTexture();
  const frameUrl = (prefix: string, index: number): string | null => artUrl(`${prefix}-${String(index).padStart(2, '0')}.webp`);
  const bodyFrames = Array.from({ length: 12 }, (_, index) => {
    const url = frameUrl('balloon', index);
    return url ? Texture.from(url) : makeBalloonTexture('#ffffff', '#d0d4dc', '#8d95a3');
  });
  const glossFrames = Array.from({ length: 12 }, (_, index) => {
    const url = frameUrl('gloss', index);
    return url ? Texture.from(url) : bodyFrames[index] ?? Texture.WHITE;
  });
  const rainbowFrames = Array.from({ length: 12 }, (_, index) => {
    const url = frameUrl('rainbow', index);
    return url ? Texture.from(url) : makeRainbowTexture();
  });
  const tints = balloons.map((item) => Number.parseInt(item.base.slice(1), 16));

  const clouds: Sprite[] = [];
  for (let i = 0; i < 5; i++) {
    const cloud = new Sprite(cloudTextures[i % cloudTextures.length] ?? fallbackCloud);
    cloud.anchor.set(0.5);
    clouds.push(cloud);
    cloudLayer.addChild(cloud);
  }

  const balloon = new Sprite(bodyFrames[0] ?? Texture.WHITE);
  balloon.anchor.set(0.5, 0.82);
  balloonLayer.addChild(balloon);
  const shine = new Sprite(glossFrames[0] ?? Texture.WHITE);
  shine.anchor.set(0.5, 0.82);
  shine.blendMode = 'add';
  balloonLayer.addChild(shine);
  const rainbow = new Sprite(rainbowFrames[0] ?? Texture.WHITE);
  rainbow.anchor.set(0.5, 0.82);
  rainbow.alpha = 0;
  balloonLayer.addChild(rainbow);

  const ring = new Graphics();
  balloonLayer.addChild(ring);

  const floaters: Floater[] = [];
  for (let i = 0; i < 16; i++) {
    const sprite = new Sprite(bodyFrames[11] ?? Texture.WHITE);
    sprite.anchor.set(0.5, 0.8);
    sprite.visible = false;
    floaterLayer.addChild(sprite);
    floaters.push({ sprite, active: false, vx: 0, vy: 0, phase: 0 });
  }

  const sparks: Spark[] = [];
  for (let i = 0; i < 120; i++) {
    const sprite = new Sprite(sparkTexture);
    sprite.anchor.set(0.5);
    sprite.visible = false;
    sparkLayer.addChild(sprite);
    sparks.push({ sprite, active: false, vx: 0, vy: 0, life: 0 });
  }

  const snapshot: WorldSnapshot = {
    fraction: 0,
    cents: null,
    correct: false,
    rainbow: false,
    remain: 1,
    combo: 0,
    paused: false,
    playing: false,
    colorIndex: 0,
  };

  let quality: QualityName = 'standard';
  let locked = false;
  let slow = 0;
  let time = 0;
  let sparkCursor = 0;
  let floaterCursor = 0;
  let shownStage: SkyStage = 'dawn';
  let washFrom = SKY_WASH.dawn;
  let washTo = SKY_WASH.dawn;
  let washMix = 1;
  let ringRemain = -1;
  let ringCorrect = false;
  let ringX = 0;
  let ringY = 0;
  let ringRadius = 0;
  let ringVisible = false;
  let rainbowMix = 0;
  const skySpriteUrl = artUrl('sky.webp');
  const skySprite = skySpriteUrl ? new Sprite(Texture.from(skySpriteUrl)) : null;
  if (skySprite) {
    skySprite.anchor.set(0.5);
    app.stage.addChildAt(skySprite, 0);
  }

  const paintSky = (width: number, height: number): void => {
    const mix = washMix;
    const color = mixColor(washFrom.color, washTo.color, mix);
    const alpha = washFrom.alpha + (washTo.alpha - washFrom.alpha) * mix;
    sky.clear();
    if (skySprite) {
      coverSky(skySprite, width, height);
      skySprite.tint = 0xffffff;
      skySprite.alpha = 1;
    } else {
      sky.rect(0, 0, width, height).fill(0x8ed8ff);
    }
    if (alpha > 0.01) sky.rect(0, 0, width, height).fill({ color, alpha });
  };

  const layout = (): void => {
    const width = app.screen.width;
    const height = app.screen.height;
    const stage = stageLayout(width, height, bottomInset);
    const profile = QUALITY[quality];
    paintSky(width, height);
    for (let i = 0; i < clouds.length; i++) {
      const cloud = clouds[i];
      if (!cloud) continue;
      cloud.visible = i < profile.layers;
      cloud.scale.set(0.7 + i * 0.18);
      cloud.alpha = 0.35 + i * 0.08;
      if (cloud.x === 0 && cloud.y === 0) {
        cloud.position.set((i * 0.23 + 0.1) * width, (0.18 + (i % 3) * 0.16) * height);
      }
    }
    balloon.position.set(stage.balloonX, stage.balloonY);
    balloon.width = stage.balloonHeight * 0.78;
    balloon.height = stage.balloonHeight;
    ringRemain = -1;
  };

  const burst = (x: number, y: number, count: number): void => {
    const limit = QUALITY[quality].particles;
    for (let n = 0; n < count; n++) {
      let spark: Spark | null = null;
      for (let i = 0; i < limit; i++) {
        const candidate = sparks[(sparkCursor + i) % limit];
        if (candidate && !candidate.active) {
          spark = candidate;
          sparkCursor = (sparkCursor + i + 1) % limit;
          break;
        }
      }
      if (!spark) break;
      spark.active = true;
      spark.life = 0.7;
      spark.vx = Math.cos(n * 1.7) * (30 + (n % 5) * 12);
      spark.vy = Math.sin(n * 1.7) * (30 + (n % 5) * 12) - 20;
      spark.sprite.visible = true;
      spark.sprite.position.set(x, y);
      spark.sprite.alpha = 1;
    }
  };

  const drawRing = (x: number, y: number, radius: number, remain: number, correct: boolean, visible: boolean): void => {
    if (
      visible === ringVisible
      && remain === ringRemain
      && correct === ringCorrect
      && x === ringX
      && y === ringY
      && radius === ringRadius
    ) return;
    ringVisible = visible;
    ringRemain = remain;
    ringCorrect = correct;
    ringX = x;
    ringY = y;
    ringRadius = radius;
    ring.clear();
    if (!visible) return;
    ring.circle(x, y, radius);
    ring.stroke({ width: 3, color: 0xffffff, alpha: 0.28 });
    const start = -Math.PI / 2;
    const end = start + Math.PI * 2 * Math.max(0, Math.min(1, remain));
    ring.moveTo(x + Math.cos(start) * radius, y + Math.sin(start) * radius);
    ring.arc(x, y, radius, start, end);
    ring.stroke({ width: 3, color: correct ? 0xfff4b0 : 0xffffff, alpha: 0.95 });
  };

  app.ticker.maxFPS = QUALITY[quality].fps;
  app.ticker.add((ticker) => {
    const dt = Math.min(0.05, ticker.deltaMS / 1000);
    onFrame(performance.now());
    if (!snapshot.paused) time += dt;
    if (!locked) {
      if (ticker.deltaMS > 28) slow += 1;
      else slow = Math.max(0, slow - 1);
      if (slow > 24 && quality !== 'low') {
        quality = lowerQuality(quality);
        slow = 0;
        app.ticker.maxFPS = QUALITY[quality].fps;
        app.renderer.resolution = Math.min(window.devicePixelRatio || 1, QUALITY[quality].resolution);
        layout();
      }
    }
    const width = app.screen.width;
    const height = app.screen.height;
    const profile = QUALITY[quality];
    const nextStage = skyStage(snapshot.combo);
    if (nextStage !== shownStage) {
      washFrom = {
        color: washMix >= 1 ? washTo.color : washFrom.color,
        alpha: washFrom.alpha + (washTo.alpha - washFrom.alpha) * washMix,
      };
      washTo = SKY_WASH[nextStage];
      washMix = reducedMotion ? 1 : 0;
      shownStage = nextStage;
    }
    if (washMix < 1) {
      washMix = Math.min(1, washMix + dt / 0.8);
      paintSky(width, height);
    }
    if (!snapshot.paused && !reducedMotion) {
      for (let i = 0; i < clouds.length; i++) {
        const cloud = clouds[i];
        if (!cloud || !cloud.visible) continue;
        cloud.x += (8 + i * 6) * dt;
        if (cloud.x > width + 80) cloud.x = -80;
      }
    }
    const wobble = reducedMotion ? 0 : wobbleAmount(snapshot.cents, snapshot.correct);
    const gloss = glossAmount(snapshot.correct, snapshot.cents !== null && Math.abs(snapshot.cents) <= 15, snapshot.fraction);
    const frame = Math.max(0, Math.min(11, Math.round(snapshot.fraction * 11)));
    const style = balloons[snapshot.colorIndex] ?? balloons[0];
    const stage = stageLayout(width, height, bottomInset);
    const size = stage.balloonHeight * (style?.scale ?? 1);
    balloon.texture = bodyFrames[frame] ?? balloon.texture;
    shine.texture = glossFrames[frame] ?? shine.texture;
    rainbow.texture = rainbowFrames[frame] ?? rainbow.texture;
    balloon.tint = tints[snapshot.colorIndex] ?? 0xffffff;
    balloon.position.set(stage.balloonX, stage.balloonY);
    balloon.width = size * 0.78;
    balloon.height = size;
    balloon.rotation = Math.sin(time * (6 + wobble * 10)) * wobble * 0.08;
    balloon.alpha = 0.92;
    const rainbowTarget = snapshot.rainbow ? 1 : 0;
    if (reducedMotion) rainbowMix = rainbowTarget;
    else rainbowMix += (rainbowTarget - rainbowMix) * Math.min(1, dt / 0.12);
    rainbow.position.copyFrom(balloon.position);
    rainbow.width = balloon.width;
    rainbow.height = balloon.height;
    rainbow.rotation = balloon.rotation;
    rainbow.alpha = rainbowMix * 0.92;
    rainbow.visible = rainbow.alpha > 0.02;
    shine.position.copyFrom(balloon.position);
    shine.width = balloon.width;
    shine.height = balloon.height;
    shine.rotation = balloon.rotation;
    shine.alpha = profile.glow ? gloss * 0.55 : gloss * 0.28;
    shine.visible = shine.alpha > 0.02 && rainbowMix < 0.85;

    const ringNow = balloonRing(balloon.y, size);
    drawRing(balloon.x, ringNow.y, ringNow.radius, snapshot.remain, snapshot.correct, snapshot.playing && !snapshot.paused);

    for (const floater of floaters) {
      if (!floater.active) continue;
      if (!snapshot.paused && !reducedMotion) {
        floater.phase += dt;
        floater.sprite.x += (floater.vx + Math.sin(floater.phase) * 8) * dt;
        floater.sprite.y += floater.vy * dt;
        if (floater.sprite.y - floater.sprite.height * 0.85 < stage.staff.y + stage.staff.height + 12) {
          floater.sprite.y = height + 20;
        }
        if (floater.sprite.x < -40) floater.sprite.x = width + 20;
        if (floater.sprite.x > width + 40) floater.sprite.x = -20;
      }
      floater.sprite.alpha = 0.55;
    }
    for (let i = 0; i < profile.particles; i++) {
      const spark = sparks[i];
      if (!spark?.active) continue;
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
    layout();
  };
  window.addEventListener('resize', onResize);
  layout();

  return {
    snapshot,
    setQuality: (name, lock) => {
      quality = name;
      locked = lock;
      app.ticker.maxFPS = QUALITY[name].fps;
      app.renderer.resolution = Math.min(window.devicePixelRatio || 1, QUALITY[name].resolution);
      layout();
    },
    setActive: (active) => {
      if (active) app.ticker.start();
      else app.ticker.stop();
    },
    release: (colorIndex, rainbow) => {
      const slot = floaters[floaterCursor];
      floaterCursor = (floaterCursor + 1) % floaters.length;
      if (!slot) return;
      slot.active = true;
      slot.phase = floaterCursor;
      slot.vx = (floaterCursor % 2 === 0 ? -1 : 1) * (6 + (floaterCursor % 5));
      slot.vy = -10 - (floaterCursor % 6);
      slot.sprite.texture = rainbow ? (rainbowFrames[11] ?? slot.sprite.texture) : (bodyFrames[11] ?? slot.sprite.texture);
      slot.sprite.tint = rainbow ? 0xffffff : (tints[colorIndex] ?? 0xffffff);
      slot.sprite.visible = true;
      slot.sprite.alpha = 0.55;
      slot.sprite.width = balloon.width * 0.42;
      slot.sprite.height = balloon.height * 0.42;
      slot.sprite.position.set(balloon.x, balloon.y - balloon.height * 0.2);
      burst(balloon.x, balloon.y - balloon.height * 0.4, QUALITY[quality].particles > 20 ? 12 : 6);
    },
    resetSky: () => {
      snapshot.combo = 0;
      shownStage = 'dawn';
      washFrom = SKY_WASH.dawn;
      washTo = SKY_WASH.dawn;
      washMix = 1;
      layout();
    },
    destroy: () => {
      window.removeEventListener('resize', onResize);
      app.destroy(true);
    },
  };
};
