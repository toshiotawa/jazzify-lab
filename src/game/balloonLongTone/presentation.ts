/** Visual rules for balloon long tone. Pure functions; no DOM and no audio. */

const RAINBOW_CENTS = 15;
const RAINBOW_RELEASE = 0.2;

/** Full balloon body inside its sprite. Width is a fraction of sprite width; height and center are fractions of sprite height. */
export const BALLOON_BODY = {
  halfWidth: 0.286,
  halfHeight: 0.252,
  centerFromAnchor: 0.442,
};

export const balloonRing = (balloonY: number, size: number): { y: number; radius: number } => {
  const halfWidth = size * 0.78 * BALLOON_BODY.halfWidth;
  const halfHeight = size * BALLOON_BODY.halfHeight;
  return {
    y: balloonY - size * BALLOON_BODY.centerFromAnchor,
    radius: Math.max(halfWidth, halfHeight) + 12,
  };
};

export type SkyStage = 'dawn' | 'day' | 'sunset' | 'night';
export type QualityName = 'low' | 'standard' | 'high';

interface QualityProfile {
  name: QualityName;
  fps: 30 | 60;
  resolution: number;
  particles: number;
  layers: number;
  glow: boolean;
}

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface StageLayout {
  staff: Rect;
  balloonX: number;
  balloonY: number;
  balloonHeight: number;
  ringRadius: number;
  ringY: number;
}

export const QUALITY: Record<QualityName, QualityProfile> = {
  low: { name: 'low', fps: 30, resolution: 1, particles: 15, layers: 2, glow: false },
  standard: { name: 'standard', fps: 60, resolution: 1.5, particles: 50, layers: 3, glow: false },
  high: { name: 'high', fps: 60, resolution: 2, particles: 120, layers: 5, glow: true },
};

export const isStableSample = (cents: number | null, correct: boolean): boolean =>
  correct && cents !== null && Math.abs(cents) <= RAINBOW_CENTS;

export const nextRainbow = (
  rainbow: boolean,
  offFor: number,
  stable: boolean,
  dt: number,
): { rainbow: boolean; offFor: number } => {
  if (stable) return { rainbow: true, offFor: 0 };
  if (!rainbow) return { rainbow: false, offFor: 0 };
  const next = offFor + dt;
  if (next >= RAINBOW_RELEASE) return { rainbow: false, offFor: next };
  return { rainbow: true, offFor: next };
};

export const skyStage = (combo: number): SkyStage => {
  if (combo >= 7) return 'night';
  if (combo >= 4) return 'sunset';
  if (combo >= 2) return 'day';
  return 'dawn';
};

export const nextCombo = (combo: number, completed: boolean, deflated: boolean): number => {
  if (deflated) return 0;
  if (completed) return combo + 1;
  return combo;
};

export const parseQuality = (raw: string | null): QualityName | null => {
  if (raw === 'low' || raw === 'standard' || raw === 'high') return raw;
  return null;
};

export const lowerQuality = (current: QualityName): QualityName => {
  if (current === 'high') return 'standard';
  return 'low';
};

/** Portrait reels crop the top and bottom. Keep the staff, balloon, and ring in the middle. */
export const playfield = (width: number, height: number, bottomInset = 0): Rect => {
  const usable = Math.max(1, height - Math.max(0, bottomInset));
  if (usable >= width) {
    return {
      x: width * 0.06,
      y: usable * 0.22,
      width: width * 0.8,
      height: usable * 0.47,
    };
  }
  const side = Math.min(width * 0.46, usable * 0.86);
  return {
    x: (width - side) / 2,
    y: usable * 0.08,
    width: side,
    height: side,
  };
};

/** Staff sits above the balloon. The largest red balloon and its ring stay inside the playfield. */
export const stageLayout = (width: number, height: number, bottomInset = 0): StageLayout => {
  const field = playfield(width, height, bottomInset);
  const portrait = height >= width;
  const staffHeight = Math.min(portrait ? 96 : 88, field.height * 0.24);
  const staffWidth = Math.min(field.width - 24, portrait ? 132 : 140);
  const staff: Rect = {
    x: field.x + (field.width - staffWidth) / 2,
    y: field.y + 4,
    width: staffWidth,
    height: staffHeight,
  };
  const gap = 18;
  const areaTop = staff.y + staff.height + gap;
  const areaBottom = field.y + field.height - 6;
  const areaHeight = Math.max(80, areaBottom - areaTop);
  const balloonHeight = Math.min(field.width * (portrait ? 0.56 : 0.46), areaHeight * 0.86);
  const ringRadius = balloonRing(0, balloonHeight).radius;
  const ringY = areaTop + ringRadius + 4;
  const balloonY = ringY + balloonHeight * BALLOON_BODY.centerFromAnchor;
  return {
    staff,
    balloonX: field.x + field.width * 0.5,
    balloonY,
    balloonHeight,
    ringRadius,
    ringY,
  };
};

export const wobbleAmount = (cents: number | null, correct: boolean): number => {
  if (cents === null) return 0;
  if (correct) return Math.min(1, Math.abs(cents) / 50);
  return Math.min(1, 0.45 + Math.abs(cents) / 80);
};

export const glossAmount = (correct: boolean, stable: boolean, fraction: number): number => {
  if (fraction <= 0.2) return 0;
  if (!correct) return 0.15 * fraction;
  return (stable ? 1 : 0.55) * fraction;
};
