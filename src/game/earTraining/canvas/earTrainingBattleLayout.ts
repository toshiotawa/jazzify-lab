import type { EarTrainingBattleSnapshot, EarTrainingStaffBandConfig } from '@/game/earTraining/types';
import { computeBattleStaffSvgHeight, CHORD_VOICING_BATTLE_STAFF_CONTAINER_MAX_WIDTH_RATIO, CHORD_VOICING_BATTLE_STAFF_RENDER_WIDTH } from '@/components/earTraining/ChordVoicingStaff';

export const PIANO_OVERLAY_HEIGHT = 88;
export const HUD_HEIGHT = 150;
export const PHRASE_INTRO_FADE_MS = 2600;
export const PHRASE_INTRO_EMPHASIS_FADE_MS = 3900;
export const FLOOR_CLEARANCE_FROM_PIANO = 56;
export const CHARACTER_DISPLAY_SIZE = 96;
export const CHARACTER_SHADOW_WIDTH = 86;
export const CHARACTER_SHADOW_HEIGHT = 18;
export const PLAYER_QUOTE_PAD_X = 10;
export const PLAYER_QUOTE_PAD_Y = 6;
export const PLAYER_QUOTE_CORNER_RADIUS = 8;
export const PLAYER_QUOTE_FONT_PX = 16;
export const PLAYER_QUOTE_CUE_GAP_PX = 8;
export const STAFF_RESERVED_MARGIN_PX = 10;
export const DEMO_BUBBLE_DISPLAY_HEIGHT = 84;
export const DEMO_BUBBLE_ANCHOR_OFFSET_Y = 18;
export const DEMO_BUBBLE_ORIGIN_Y = 0.72;

/** OSMD 譜面 overlay と揃える */
export const EAR_TRAINING_OSMD_STAFF_BAND: EarTrainingStaffBandConfig = {
  centerRatio: 0.36,
  heightRatio: 0.52,
  heightMaxPx: 360,
};

export const createEarTrainingChordVoicingStaffBand = (
  hideChordLabels = false,
): EarTrainingStaffBandConfig => ({
  centerRatio: 0.44,
  chordVoicing: true,
  hideChordLabels,
});

export const EFFECT_ASSET_PATH = '/ear-training/tutorial-earcopy-test/';
export const FUKIDASHI_ASSET_URL = `${EFFECT_ASSET_PATH}fukidashi.webp`;
export const MAGIC_CIRCLE_ASSET_URL = '/data/27304123.webp';
export const ENEMY_ATTACK_HAMMER_ASSET_URL = `${EFFECT_ASSET_PATH}effect-hammer-transparent.webp`;

export interface EarTrainingRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CharacterAnchors {
  x: number;
  footY: number;
  bodyY: number;
  headY: number;
  castY: number;
  resultTextY: number;
}

export interface BattleAnchors {
  player: CharacterAnchors;
  enemy: CharacterAnchors;
}

export const clampPercent = (value: number, max: number): number => {
  if (max <= 0) return 0;
  return Math.min(Math.max(value / max, 0), 1);
};

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

export const getPianoHeight = (): number => PIANO_OVERLAY_HEIGHT;

export const getFloorY = (height: number): number =>
  Math.max(260, height - getPianoHeight() - FLOOR_CLEARANCE_FROM_PIANO);

export const TIMING_ADJUSTMENT_SLIDER_BAND_HEIGHT = 150;

export const resolveFloorY = (height: number, timingCalibrationLayout = false): number => {
  if (!timingCalibrationLayout) {
    return getFloorY(height);
  }
  const sliderBandTop = height - TIMING_ADJUSTMENT_SLIDER_BAND_HEIGHT;
  const visibleMidY = (HUD_HEIGHT + sliderBandTop) * 0.5;
  const preferredFloorY = visibleMidY - CHARACTER_DISPLAY_SIZE * 0.35;
  const minFloorY = HUD_HEIGHT + 8;
  const maxFloorY = sliderBandTop - CHARACTER_DISPLAY_SIZE * 0.9;
  return Math.min(Math.max(preferredFloorY, minFloorY), maxFloorY);
};

export const colorForHp = (percent: number, high: number, middle: number, low: number): string => {
  if (percent > 0.5) return `#${high.toString(16).padStart(6, '0')}`;
  if (percent > 0.25) return `#${middle.toString(16).padStart(6, '0')}`;
  return `#${low.toString(16).padStart(6, '0')}`;
};

export const hashText = (value: string): string => {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = ((hash << 5) - hash) + value.charCodeAt(i);
    hash |= 0;
  }
  return `ear-${Math.abs(hash)}`;
};

export const getBattleAnchors = (
  width: number,
  height: number,
  playerX: number,
  enemyX: number,
  timingCalibrationLayout = false,
  compact: EarTrainingShortLandscapeLayout | null = null,
): BattleAnchors => {
  const floorY = resolveRuntimeFloorY(height, timingCalibrationLayout, compact);
  const characterSize = resolveRuntimeCharacterSize(compact);
  const createAnchors = (x: number): CharacterAnchors => ({
    x,
    footY: floorY,
    bodyY: floorY - characterSize * 0.52,
    headY: floorY - characterSize * 0.96,
    castY: floorY - characterSize * 0.42,
    resultTextY: floorY - characterSize * 1.12,
  });
  return {
    player: createAnchors(playerX),
    enemy: createAnchors(enemyX),
  };
};

export const getHpBarLayout = (width: number): { barWidth: number; leftX: number; rightX: number } => {
  const barWidth = Math.max(118, width * 0.29);
  return {
    barWidth,
    leftX: 18,
    rightX: width - barWidth - 18,
  };
};

export interface PhraseSlotViewport {
  slotSize: number;
  gap: number;
  startX: number;
  y: number;
  firstVisibleIndex: number;
  visibleCount: number;
}

export const getPhraseSlotViewport = (
  width: number,
  height: number,
  snapshot: Pick<EarTrainingBattleSnapshot, 'phraseSlots' | 'currentNoteIndex'>,
  pianoHeight = PIANO_OVERLAY_HEIGHT,
): PhraseSlotViewport => {
  const slots = snapshot.phraseSlots.length > 0 ? snapshot.phraseSlots : ['_'];
  const slotSize = clamp((width - 48) / Math.min(Math.max(8, slots.length), 11), 22, 36);
  const gap = 5;
  const availableWidth = Math.max(slotSize, width - 40);
  const visibleCount = Math.max(1, Math.min(slots.length, Math.floor((availableWidth + gap) / (slotSize + gap))));
  const focusedIndex = clamp(snapshot.currentNoteIndex, 0, Math.max(0, slots.length - 1));
  const firstVisibleIndex = clamp(
    focusedIndex - Math.floor(visibleCount / 2),
    0,
    Math.max(0, slots.length - visibleCount),
  );
  const visibleSlotsCount = Math.min(visibleCount, slots.length - firstVisibleIndex);
  const totalWidth = visibleSlotsCount * slotSize + (visibleSlotsCount - 1) * gap;
  const startX = Math.max(16, (width - totalWidth) / 2);
  const y = height - pianoHeight - slotSize - 18;
  return { slotSize, gap, startX, y, firstVisibleIndex, visibleCount: visibleSlotsCount };
};

export const getChordHudLayout = (
  width: number,
  snapshot: Pick<EarTrainingBattleSnapshot, 'chords'>,
): { itemWidth: number; startX: number; y: number; firstVisibleIndex: number; visibleCount: number } => {
  const itemWidth = 82;
  const leftMargin = 16;
  const rightMargin = 16;
  const availableWidth = Math.max(itemWidth, width - leftMargin - rightMargin);
  const visibleCount = Math.max(1, Math.min(snapshot.chords.length, Math.floor(availableWidth / itemWidth)));
  const activeIndex = snapshot.chords.findIndex(chord => chord.active);
  const firstVisibleIndex = clamp(
    activeIndex >= 0 ? activeIndex - visibleCount + 1 : 0,
    0,
    Math.max(0, snapshot.chords.length - visibleCount),
  );
  const chordsCount = Math.min(visibleCount, snapshot.chords.length - firstVisibleIndex);
  const startX = Math.max(leftMargin, leftMargin + (availableWidth - itemWidth * chordsCount) / 2);
  return { itemWidth, startX, y: 104, firstVisibleIndex, visibleCount: chordsCount };
};

export const getEnemyAttackGaugePosition = (
  width: number,
  height: number,
  compact: EarTrainingShortLandscapeLayout | null = null,
): { x: number; y: number } => {
  const floorY = compact?.floorY ?? getFloorY(height);
  const hudHeight = compact?.hudHeight ?? HUD_HEIGHT;
  return {
    x: width * 0.77,
    y: Math.max(hudHeight + 12, floorY - 128),
  };
};

export const estimateChordVoicingStaffRenderedHeightPx = (
  viewportWidth: number,
  hideChordLabels = false,
): number => {
  const containerWidth = Math.min(
    CHORD_VOICING_BATTLE_STAFF_RENDER_WIDTH,
    viewportWidth * CHORD_VOICING_BATTLE_STAFF_CONTAINER_MAX_WIDTH_RATIO,
  );
  const svgHeight = computeBattleStaffSvgHeight(2, hideChordLabels);
  return svgHeight * (containerWidth / CHORD_VOICING_BATTLE_STAFF_RENDER_WIDTH);
};

export const resolveStaffBandHeightPx = (
  viewportHeight: number,
  viewportWidth: number,
  staffBand: EarTrainingStaffBandConfig,
): number => {
  if (staffBand.chordVoicing) {
    return estimateChordVoicingStaffRenderedHeightPx(
      viewportWidth,
      staffBand.hideChordLabels ?? false,
    );
  }
  if (staffBand.heightRatio !== undefined) {
    const raw = viewportHeight * staffBand.heightRatio;
    return staffBand.heightMaxPx !== undefined
      ? Math.min(staffBand.heightMaxPx, raw)
      : raw;
  }
  return Math.min(280, viewportHeight * 0.42);
};

export const resolveStaffReservedBottomY = (
  viewportHeight: number,
  viewportWidth: number,
  staffBand?: EarTrainingStaffBandConfig,
): number => {
  if (!staffBand) return 0;
  const bandHeight = resolveStaffBandHeightPx(viewportHeight, viewportWidth, staffBand);
  return viewportHeight * staffBand.centerRatio + bandHeight / 2 + STAFF_RESERVED_MARGIN_PX;
};

export type QuoteBubbleSide = 'left' | 'right';

export interface QuoteBubbleSidePlacement {
  bubbleX: number;
  bubbleY: number;
  tailSide: QuoteBubbleSide;
}

export interface QuoteBubbleRootOffset {
  x: number;
  y: number;
}

export const SIDE_BUBBLE_CHAR_GAP_PX = 10;
export const SIDE_BUBBLE_TAIL_LENGTH_PX = 10;
export const SIDE_BUBBLE_EDGE_MARGIN_PX = 12;

const computeBubbleXForPreferredSide = (
  charX: number,
  bubbleWidth: number,
  preferredSide: QuoteBubbleSide,
): { bubbleX: number; tailSide: QuoteBubbleSide } => {
  const charHalf = CHARACTER_DISPLAY_SIZE / 2;
  const gap = SIDE_BUBBLE_CHAR_GAP_PX + SIDE_BUBBLE_TAIL_LENGTH_PX;
  if (preferredSide === 'left') {
    return {
      bubbleX: charX - charHalf - gap - bubbleWidth,
      tailSide: 'right',
    };
  }
  return {
    bubbleX: charX + charHalf + gap,
    tailSide: 'left',
  };
};

const isBubbleHorizontallyOverflowing = (
  bubbleX: number,
  bubbleWidth: number,
  viewportWidth: number,
): boolean => {
  const minX = SIDE_BUBBLE_EDGE_MARGIN_PX;
  const maxX = viewportWidth - SIDE_BUBBLE_EDGE_MARGIN_PX - bubbleWidth;
  return bubbleX < minX || bubbleX > maxX;
};

export const computeQuoteBubbleSidePlacement = (
  charX: number,
  footY: number,
  bubbleWidth: number,
  bubbleHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  preferredSide: QuoteBubbleSide,
  staffReservedBottomY = 0,
): QuoteBubbleSidePlacement => {
  const preferred = computeBubbleXForPreferredSide(charX, bubbleWidth, preferredSide);
  let bubbleX = preferred.bubbleX;
  let tailSide = preferred.tailSide;

  if (isBubbleHorizontallyOverflowing(bubbleX, bubbleWidth, viewportWidth)) {
    const flippedSide: QuoteBubbleSide = preferredSide === 'left' ? 'right' : 'left';
    const flipped = computeBubbleXForPreferredSide(charX, bubbleWidth, flippedSide);
    bubbleX = flipped.bubbleX;
    tailSide = flipped.tailSide;

    if (isBubbleHorizontallyOverflowing(bubbleX, bubbleWidth, viewportWidth)) {
      const minX = SIDE_BUBBLE_EDGE_MARGIN_PX;
      const maxX = viewportWidth - SIDE_BUBBLE_EDGE_MARGIN_PX - bubbleWidth;
      bubbleX = clamp(bubbleX, minX, maxX);
      tailSide = preferred.tailSide;
    }
  }

  let bubbleY = footY - bubbleHeight / 2;
  bubbleY = Math.min(bubbleY, viewportHeight - PIANO_OVERLAY_HEIGHT - 4 - bubbleHeight);
  bubbleY = Math.max(bubbleY, staffReservedBottomY);

  return { bubbleX, bubbleY, tailSide };
};

export const computeQuoteBubbleRootOffsetFromPlacement = (
  placement: QuoteBubbleSidePlacement,
  charX: number,
  footY: number,
): QuoteBubbleRootOffset => ({
  x: placement.bubbleX - charX,
  y: placement.bubbleY - footY,
});

export const getDemoBubbleVisualTopY = (anchorY: number): number =>
  anchorY + DEMO_BUBBLE_ANCHOR_OFFSET_Y - DEMO_BUBBLE_DISPLAY_HEIGHT * DEMO_BUBBLE_ORIGIN_Y;

export const getDemoBubblePosition = (
  width: number,
  height: number,
  staffReservedBottomY = 0,
): { x: number; y: number } => {
  const floorY = getFloorY(height);
  const legacyY = Math.max(HUD_HEIGHT + 46, floorY - CHARACTER_DISPLAY_SIZE - 38);
  let y = legacyY;
  if (staffReservedBottomY > 0) {
    const legacyTop = getDemoBubbleVisualTopY(legacyY);
    if (legacyTop < staffReservedBottomY) {
      y = staffReservedBottomY - (DEMO_BUBBLE_ANCHOR_OFFSET_Y - DEMO_BUBBLE_DISPLAY_HEIGHT * DEMO_BUBBLE_ORIGIN_Y);
    }
  }
  return {
    x: clamp(width * 0.77 + 62, 56, Math.max(320, width) - 56),
    y,
  };
};

export const getPhraseIntroY = (height: number): number =>
  Math.max(HUD_HEIGHT + 20, Math.round(height * 0.3));

export const getCountInOverlayLayout = (width: number, height: number): { x: number; y: number; radius: number } => {
  const radius = clamp(Math.round(Math.min(width, height) * 0.08), 44, 70);
  return { x: width / 2, y: Math.round(height * 0.42), radius };
};

export const SHORT_LANDSCAPE_BATTLE_MAX_HEIGHT_PX = 500;
export const SHORT_LANDSCAPE_CONTROL_BUTTON_WIDTH = 58;
export const SHORT_LANDSCAPE_CONTROL_BUTTON_HEIGHT = 32;
export const SHORT_LANDSCAPE_ZOOM_WIDTH = 118;

export interface EarTrainingShortLandscapeLayout {
  readonly width: number;
  readonly height: number;
  readonly hudHeight: number;
  readonly pianoHeight: number;
  readonly characterSize: number;
  readonly floorY: number;
  readonly scoreTop: number;
  readonly scoreHeight: number;
  readonly controlTop: number;
  readonly settingsX: number;
  readonly backX: number;
  readonly zoomRightPx: number;
  readonly staffReservedBottomY: number;
}

export const isShortLandscapeBattleViewport = (width: number, height: number): boolean =>
  width > height && height > 0 && height <= SHORT_LANDSCAPE_BATTLE_MAX_HEIGHT_PX;

export const resolveBattleCanvasSize = (
  clientWidth: number,
  clientHeight: number,
  allowShortLandscape: boolean,
): { width: number; height: number; compact: boolean } => {
  const width = Math.max(320, clientWidth);
  const rawHeight = Math.max(1, clientHeight);
  const compact = allowShortLandscape && isShortLandscapeBattleViewport(width, rawHeight);
  return {
    width,
    height: compact ? rawHeight : Math.max(480, rawHeight),
    compact,
  };
};

export const readBattleSafeAreaInsets = (): { top: number; right: number } => {
  if (typeof document === 'undefined' || !document.body) {
    return { top: 0, right: 0 };
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top);padding-right:env(safe-area-inset-right)';
  document.body.appendChild(probe);
  const style = getComputedStyle(probe);
  const top = Number.parseFloat(style.paddingTop) || 0;
  const right = Number.parseFloat(style.paddingRight) || 0;
  probe.remove();
  return { top, right };
};

export const resolveShortLandscapeBattleLayout = (
  width: number,
  height: number,
  safeRightPx = 0,
  safeTopPx = 0,
): EarTrainingShortLandscapeLayout => {
  const controlTop = 34 + Math.max(0, safeTopPx);
  const hudHeight = controlTop + SHORT_LANDSCAPE_CONTROL_BUTTON_HEIGHT + 6;
  const pianoHeight = clamp(Math.round(height * 0.17), 44, PIANO_OVERLAY_HEIGHT);
  const floorY = height - pianoHeight - 4;
  const scoreTop = hudHeight + 2;
  const minCharacterBand = 52;
  const maxScoreHeight = Math.max(64, floorY - minCharacterBand - scoreTop);
  const preferredScoreHeight = Math.min(160, Math.round(height * 0.38));
  const scoreHeight = Math.min(preferredScoreHeight, maxScoreHeight);
  const characterBand = floorY - (scoreTop + scoreHeight);
  const characterSize = clamp(Math.floor(characterBand - 2), 36, CHARACTER_DISPLAY_SIZE);
  const rightPad = 12 + Math.max(0, safeRightPx);
  const backX = width - rightPad - SHORT_LANDSCAPE_CONTROL_BUTTON_WIDTH;
  const settingsX = backX - 8 - SHORT_LANDSCAPE_CONTROL_BUTTON_WIDTH;
  const zoomRightPx = width - (settingsX - 8);
  return {
    width,
    height,
    hudHeight,
    pianoHeight,
    characterSize,
    floorY,
    scoreTop,
    scoreHeight,
    controlTop,
    settingsX,
    backX,
    zoomRightPx,
    staffReservedBottomY: scoreTop + scoreHeight + STAFF_RESERVED_MARGIN_PX,
  };
};

export const resolveRuntimeFloorY = (
  height: number,
  timingCalibrationLayout: boolean,
  compact: EarTrainingShortLandscapeLayout | null,
): number => (compact ? compact.floorY : resolveFloorY(height, timingCalibrationLayout));

export const resolveRuntimeCharacterSize = (
  compact: EarTrainingShortLandscapeLayout | null,
): number => compact?.characterSize ?? CHARACTER_DISPLAY_SIZE;

export const resolveRuntimePianoHeight = (
  compact: EarTrainingShortLandscapeLayout | null,
): number => compact?.pianoHeight ?? PIANO_OVERLAY_HEIGHT;
