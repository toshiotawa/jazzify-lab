import type { EarTrainingPhrase, EarTrainingStage } from '@/types';

export const keys = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
export const tempos = [120, 160, 200, 240];

export type PhraseId = string;

export const libraryPhraseInfo = (id: PhraseId) =>
  id === '01' || id === '02'
    ? { category: '05-major-7th', number: id }
    : { category: id.slice(0, -4), number: id.slice(-2) };

export const isLibraryPhraseId = (value: string): boolean =>
  value === '01' || value === '02'
  || /^(?:0[1-9]|1[0-2]|1[4-9]|20)-[a-z0-9-]+-p(?:0[1-9]|[1-9][0-9])$/.test(value);

export const isPaidLibraryPhrase = (id: PhraseId) => {
  const { category, number } = libraryPhraseInfo(id);
  return category !== '05-major-7th' || number !== '01';
};

export const stageCategoryTitle = (stage: EarTrainingStage, locale = 'en') => {
  const japanese = locale === 'ja';
  const translations = stage.i18n;
  const localized = translations ? Object.entries(translations).find(([key]) => key === locale)?.[1]?.title : undefined;
  const title = localized || (japanese ? stage.title : stage.title_en || stage.title);
  const stripped = title.replace(/\s+#\d+\s+\(\d+\s*BPM\)\s*$/, '');
  return japanese ? stripped.replace(/^\d+\.\s*/, '') : stripped;
};

export interface Material {
  stage: EarTrainingStage;
  phrases: EarTrainingPhrase[];
}

export interface Grade {
  correct: number;
  judged: number;
}

export interface LibraryRun {
  rounds: number;
  detail: string;
  onFinish: (grade: Grade, completed: boolean) => void;
  onStart: () => void;
}

export function practiceStage(material: Material, selected: readonly number[], id: PhraseId): EarTrainingStage {
  // The API publishes C followed by descending semitones. OSMD sorts by order_index.
  const phrases = keys.flatMap((key, index) => {
    if (!selected.includes(index)) return [];
    const phrase = material.phrases[(12 - index) % 12];
    return [{ ...phrase, title: key, order_index: index }];
  });
  return {
    ...material.stage,
    title: libraryPhraseInfo(id).category === '05-major-7th'
      ? 'Major 7th · Phrase ' + libraryPhraseInfo(id).number
      : stageCategoryTitle(material.stage) + ' · Phrase ' + libraryPhraseInfo(id).number,
    phrases,
    chord_voicing_self_paced: false,
    practice_transpose: false,
    osmd_targets_from_score: true,
  };
}

// These Major 7th exercises consist of equal-length call and response sections.
// Keep score time intact, including leading rests and any audio anchor correction.
export function responseTargets<T extends { measureNumber: number }>(targets: T[], measures: number): T[] {
  return targets.filter(target => target.measureNumber > measures / 2);
}

export function finalizedGrade(states: Iterable<{ completed: boolean; failed: boolean }>): Grade {
  let correct = 0;
  let judged = 0;
  for (const state of states) {
    if (state.completed) correct++;
    if (state.completed || state.failed) judged++;
  }
  return { correct, judged };
}

export function combineGrades(previous: Grade, current: Grade): Grade {
  return { correct: previous.correct + current.correct, judged: previous.judged + current.judged };
}

export function accuracy(grade: Grade): string | null {
  return grade.judged ? `${Math.round(100 * grade.correct / grade.judged)}%` : null;
}

export function accuracyPercent(grade: Grade): number | null {
  return grade.judged ? Math.round(100 * grade.correct / grade.judged) : null;
}

export function resultHeadline(percent: number | null): string {
  if (percent == null) return 'Complete!';
  if (percent >= 90) return 'Perfect!';
  if (percent >= 70) return 'Great!';
  if (percent >= 40) return 'Good!';
  if (percent <= 0) return 'Keep going!';
  return 'Nice try!';
}

export function nextIndex(completed: number, count: number, rounds: number): number | null {
  return completed >= count * rounds ? null : completed % count;
}

export function musicalDurationSec(bpm: number, beatsPerMeasure: number, loopMeasures: number): number {
  return (60 / Math.max(1, bpm)) * Math.max(1, beatsPerMeasure) * Math.max(1, loopMeasures);
}

type OfferRegion = 'japan' | 'overseas' | 'unknown';

export function resolveOfferRegion(input: {
  billingCurrency?: string | null;
  geoCountry?: string | null;
}): OfferRegion {
  if (input.billingCurrency === 'JPY') return 'japan';
  if (input.billingCurrency === 'USD') return 'overseas';
  const geo = input.geoCountry?.trim().toUpperCase();
  if (geo === 'JP' || geo === 'JPN' || geo === 'JAPAN') return 'japan';
  if (geo) return 'overseas';
  return 'unknown';
}

export function offerCopyKey(region: OfferRegion): 'library.japan' | 'library.offer' | 'library.offerUnknown' {
  if (region === 'japan') return 'library.japan';
  if (region === 'overseas') return 'library.offer';
  return 'library.offerUnknown';
}
