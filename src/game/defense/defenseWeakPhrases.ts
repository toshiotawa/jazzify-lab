import { translate } from '@/i18n';
import type { AppLocale } from '@/i18n/locales';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import type {
  DefensePhrase,
  DefensePlayStyle,
  DefenseStage,
} from '@/game/defense/defenseTypes';

export const DEFENSE_WEAK_LOOP_THRESHOLD = 3;
export const DEFENSE_PHRASE_LOOP_LOGS_MAX_ITEMS = 200;

export interface DefensePhraseLoopLogEntry {
  readonly phraseId: string;
  readonly phraseIndex: number;
  readonly label: string;
  readonly voicingKey: string | null;
  readonly loopsTaken: number;
  readonly switched: boolean;
}

export interface DefensePhraseLoopLogPayload {
  readonly phrase_id: string;
  readonly phrase_index: number;
  readonly label: string;
  readonly voicing_key: string | null;
  readonly loops: number;
  readonly switched: boolean;
}

export interface DefenseWeakPhraseItem {
  readonly id: string;
  readonly phraseId: string;
  readonly phraseIndex: number;
  readonly label: string;
  readonly voicingKey: string | null;
  readonly maxLoopsTaken: number;
  /** Present only on ephemeral question-drill review entries, not persisted loop logs. */
  readonly questionIndex?: number;
  readonly missCount?: number;
  readonly durationSec?: number;
}

export interface DefenseWeakReviewQueue {
  readonly playStyle: DefensePlayStyle;
  readonly items: readonly DefenseWeakPhraseItem[];
}

export const resolveDefensePhraseLoopBars = (
  stage: Pick<DefenseStage, 'phraseBars'>,
  phrase: Pick<DefensePhrase, 'loopStartMeasure' | 'loopEndMeasure' | 'chords'> | null | undefined,
): number => {
  if (phrase && phrase.loopStartMeasure != null && phrase.loopEndMeasure != null) {
    return Math.max(1, phrase.loopEndMeasure - phrase.loopStartMeasure + 1);
  }
  return Math.max(1, phrase?.chords.length ?? 0, stage.phraseBars);
};

export const resolveDefenseBarSec = (
  bpm: number,
  speedRatio: number,
  beatsPerBar: number,
): number => {
  const effectiveBpm = Math.max(1, bpm * Math.max(0.1, speedRatio));
  return (60 / effectiveBpm) * Math.max(1, beatsPerBar);
};

export const computeDefenseLoopsTaken = (
  elapsedBars: number,
  phraseLoopBars: number,
): number => {
  if (!Number.isFinite(elapsedBars) || elapsedBars < 0) {
    return 1;
  }
  const safeLoopBars = Math.max(1, phraseLoopBars);
  return Math.max(1, Math.floor(elapsedBars / safeLoopBars) + 1);
};

export const resolveDefensePhraseDisplayLabel = (params: {
  readonly playStyle: DefensePlayStyle;
  readonly phraseTitle: string;
  readonly phraseIndex: number;
  readonly voicingKey: string | null;
  readonly isEnglish: boolean;
  readonly locale?: AppLocale;
}): string => {
  const trimmedKey = params.voicingKey?.trim() ?? '';
  if (params.playStyle === 'chord_voicing' && trimmedKey.length > 0) {
    return `Key of ${trimmedKey}`;
  }
  const trimmedTitle = params.phraseTitle.trim();
  if (trimmedTitle.length > 0) {
    return trimmedTitle;
  }
  return translate(
    resolveFallbackAppLocale(params.isEnglish, params.locale),
    'game',
    'defense.phraseNum',
    { num: params.phraseIndex + 1 },
  );
};

const aggregationKeyForEntry = (entry: DefensePhraseLoopLogEntry): string => {
  const trimmedKey = entry.voicingKey?.trim() ?? '';
  if (trimmedKey.length > 0) {
    return `voicing:${trimmedKey}`;
  }
  if (entry.phraseId.length > 0) {
    return `phrase:${entry.phraseId}`;
  }
  return `index:${entry.phraseIndex}`;
};

export const buildDefenseWeakPhrases = (
  logs: readonly DefensePhraseLoopLogEntry[],
  isEnglish: boolean,
): readonly DefenseWeakPhraseItem[] => {
  interface AggregatedEntry {
    readonly id: string;
    readonly phraseId: string;
    readonly phraseIndex: number;
    readonly label: string;
    readonly voicingKey: string | null;
    maxLoopsTaken: number;
    readonly firstSeenOrder: number;
  }

  const byKey = new Map<string, AggregatedEntry>();

  logs.forEach((entry, order) => {
    const key = aggregationKeyForEntry(entry);
    const loops = Math.max(1, Math.round(entry.loopsTaken));
    const existing = byKey.get(key);
    if (existing) {
      if (loops > existing.maxLoopsTaken) {
        existing.maxLoopsTaken = loops;
      }
      return;
    }
    const trimmedLabel = entry.label.trim();
    const resolvedLabel = trimmedLabel.length > 0
      ? trimmedLabel
      : resolveDefensePhraseDisplayLabel({
        playStyle: entry.voicingKey ? 'chord_voicing' : 'phrase',
        phraseTitle: '',
        phraseIndex: entry.phraseIndex,
        voicingKey: entry.voicingKey,
        isEnglish,
      });
    byKey.set(key, {
      id: key,
      phraseId: entry.phraseId,
      phraseIndex: entry.phraseIndex,
      label: resolvedLabel,
      voicingKey: entry.voicingKey,
      maxLoopsTaken: loops,
      firstSeenOrder: order,
    });
  });

  const weak: AggregatedEntry[] = [];
  for (const item of byKey.values()) {
    if (item.maxLoopsTaken >= DEFENSE_WEAK_LOOP_THRESHOLD) {
      weak.push(item);
    }
  }

  weak.sort((a, b) => {
    if (b.maxLoopsTaken !== a.maxLoopsTaken) {
      return b.maxLoopsTaken - a.maxLoopsTaken;
    }
    return a.firstSeenOrder - b.firstSeenOrder;
  });

  return weak.map((item) => ({
    id: item.id,
    phraseId: item.phraseId,
    phraseIndex: item.phraseIndex,
    label: item.label,
    voicingKey: item.voicingKey,
    maxLoopsTaken: item.maxLoopsTaken,
  }));
};

export const buildDefenseWeakReviewQueue = (
  stage: Pick<DefenseStage, 'playStyle' | 'phrases'>,
  weakPhrases: readonly DefenseWeakPhraseItem[],
): DefenseWeakReviewQueue | null => {
  if (weakPhrases.length === 0 || stage.phrases.length === 0) {
    return null;
  }
  const items = stage.playStyle === 'chord_voicing'
    ? weakPhrases.filter((item) => (item.voicingKey?.trim() ?? '').length > 0)
    : weakPhrases.filter(
      (item) => item.phraseIndex >= 0 && item.phraseIndex < stage.phrases.length,
    );
  if (items.length === 0) {
    return null;
  }
  return {
    playStyle: stage.playStyle,
    items,
  };
};

export type DefenseWeakReviewAdvanceDecision =
  | { readonly kind: 'wait_for_backing_switch' }
  | { readonly kind: 'finish' }
  | { readonly kind: 'advance'; readonly nextCursor: number };

export interface DefenseWeakReviewAdvanceInput {
  /** 復習キューの件数 */
  readonly queueLength: number;
  /** いま判定中のキュー位置 */
  readonly cursor: number;
  /**
   * 伴奏切替（per_phrase / コール＆レスポンス）を待ってから次へ進むステージか。
   * 共有進行・別トラック・コードヴォイシングは判定と伴奏が同時に切り替わるため待たない（iOS と同じ）。
   */
  readonly waitsForBackingSwitch: boolean;
  /** 直前のフレーズへの伴奏切替がまだ確定していないか */
  readonly backingSwitchPending: boolean;
}

/**
 * 苦手フレーズ復習でフレーズ完了を検出したときに、キューを進めてよいかを決める。
 * 伴奏切替の確定前に完了が重なっても位置と残件数を進めない（速い入力で最後の復習を飛ばさない）。
 * iOS `DefenseGameSession` の切替待ちガードと同じ判定。
 */
export const resolveDefenseWeakReviewAdvance = (
  input: DefenseWeakReviewAdvanceInput,
): DefenseWeakReviewAdvanceDecision => {
  if (input.waitsForBackingSwitch && input.backingSwitchPending) {
    return { kind: 'wait_for_backing_switch' };
  }
  const nextCursor = input.cursor + 1;
  if (nextCursor >= input.queueLength) {
    return { kind: 'finish' };
  }
  return { kind: 'advance', nextCursor };
};

export const serializeDefensePhraseLoopLogs = (
  logs: readonly DefensePhraseLoopLogEntry[],
  maxItems = DEFENSE_PHRASE_LOOP_LOGS_MAX_ITEMS,
): readonly DefensePhraseLoopLogPayload[] => {
  const limit = Math.max(0, maxItems);
  return logs.slice(0, limit).map((entry) => ({
    phrase_id: entry.phraseId,
    phrase_index: entry.phraseIndex,
    label: entry.label,
    voicing_key: entry.voicingKey,
    loops: Math.max(1, Math.round(entry.loopsTaken)),
    switched: entry.switched,
  }));
};
