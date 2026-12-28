import { lowerQuality, parseQuality, QUALITY, type QualityName } from '../balloonLongTone/presentation';
import layout from './art/layout.json';

export { lowerQuality, parseQuality, QUALITY, type QualityName };

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface StageLayout {
  staff: Rect;
  flute: Rect;
  rainbow: { x: number; y: number; radius: number };
}

export const playfield = (width: number, height: number): Rect => {
  if (height >= width) {
    return { x: width * 0.04, y: height * 0.12, width: width * 0.92, height: height * 0.78 };
  }
  return { x: width * 0.06, y: height * 0.08, width: width * 0.88, height: height * 0.84 };
};

export const stageLayout = (width: number, height: number): StageLayout => {
  const field = playfield(width, height);
  const portrait = height >= width;
  const staffHeight = Math.min(portrait ? 168 : 156, field.height * 0.34);
  const staffWidth = Math.min(field.width, staffHeight * (360 / 148) * 1.15);
  const staff: Rect = {
    x: field.x + (field.width - staffWidth) / 2,
    y: field.y,
    width: staffWidth,
    height: staffHeight,
  };
  const fluteY = staff.y + staff.height + (portrait ? 36 : 28);
  const aspect = layout.width / layout.height;
  const playLeft = layout.play.left / layout.width;
  const playRight = layout.play.right / layout.width;
  const playSpan = Math.max(0.2, playRight - playLeft);
  const playCenter = (playLeft + playRight) / 2;
  let fluteHeight = Math.min(field.height * (portrait ? 0.5 : 0.56), portrait ? 320 : 300);
  let fluteWidth = Math.min(field.width, fluteHeight * aspect);
  let fluteX = field.x + (field.width - fluteWidth) / 2;
  if (portrait) {
    fluteWidth = field.width / playSpan;
    fluteHeight = fluteWidth / aspect;
    const maxHeight = field.y + field.height - fluteY;
    if (fluteHeight > maxHeight) {
      fluteHeight = maxHeight;
      fluteWidth = fluteHeight * aspect;
    }
    fluteX = field.x + field.width / 2 - playCenter * fluteWidth;
  } else {
    fluteHeight = fluteWidth / aspect;
  }
  const flute: Rect = {
    x: fluteX,
    y: fluteY,
    width: fluteWidth,
    height: fluteHeight,
  };
  const radius = Math.min(field.width * 0.4, Math.max(36, flute.y + flute.height * 0.42 - (staff.y + staff.height) - 10));
  return {
    staff,
    flute,
    rainbow: {
      x: flute.x + flute.width / 2,
      y: staff.y + staff.height + 8 + radius,
      radius,
    },
  };
};

export const RAINBOW_COLORS = [0xff5a7a, 0xffb347, 0xffe66d, 0x5ee0a0, 0x4db7ff, 0x6d7cff, 0xb57bff];
