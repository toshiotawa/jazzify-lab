import type { EarTrainingPhrase, EarTrainingStage } from '@/types';
import { ensureMusicXmlDeclaration } from '@/utils/musicXmlMapper';
import type { SalesPlan } from '@/utils/salesPlan';

export const keys = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
export const tempos = [120, 160, 200, 240];

export type PhraseId = string;

export const isAllLibraryPhrase = (id: PhraseId): boolean => id.endsWith('-all');

export const libraryPhraseInfo = (id: PhraseId) =>
  id === '01' || id === '02'
    ? { category: '05-major-7th', number: id, isAll: false }
    : id.endsWith('-all')
      ? { category: id.slice(0, -4), number: 'all', isAll: true }
      : { category: id.slice(0, -4), number: id.slice(-2), isAll: false };

export const isLibraryPhraseId = (value: string): boolean =>
  value === '01' || value === '02'
  || /^(?:0[1-9]|1[0-2]|1[4-9]|2[01])-[a-z0-9-]+-(?:p(?:0[1-9]|[1-9][0-9])|all)$/.test(value);

export const isPaidLibraryPhrase = (id: PhraseId) => {
  const { category, number } = libraryPhraseInfo(id);
  return category !== '05-major-7th' || number !== '01';
};

export const libraryListenLoopSec = (
  loopDurationSec: number,
  loopMeasures: number,
  sectionMeasures?: number,
): number => {
  const safeLoop = loopDurationSec > 0 ? loopDurationSec : 0;
  const ratio = sectionMeasures !== undefined && sectionMeasures > 0 && sectionMeasures < loopMeasures
    ? sectionMeasures / loopMeasures
    : 1;
  return (safeLoop * ratio) / 2;
};

export const libraryListenTimelineSec = (elapsedSec: number, loopSec: number): number => {
  if (!(loopSec > 0) || !Number.isFinite(elapsedSec)) return 0;
  const wrapped = elapsedSec % loopSec;
  return wrapped < 0 ? wrapped + loopSec : wrapped;
};

export const libraryListenMeasureNumber = (
  timelineSec: number,
  measureDurationSec: number,
  loopMeasures: number,
): number => {
  if (!(measureDurationSec > 0)) return 1;
  const raw = Math.floor(Math.max(0, timelineSec) / measureDurationSec) + 1;
  return Math.max(1, Math.min(Math.max(1, loopMeasures), raw));
};

const listenSectionMeasures = (loopMeasures: number, sectionMeasures?: number): number => {
  if (sectionMeasures !== undefined && sectionMeasures > 0 && sectionMeasures <= loopMeasures) {
    return sectionMeasures;
  }
  return loopMeasures;
};

const ATTRIBUTE_CARRY_TAGS = ['divisions', 'key', 'time', 'clef', 'staves', 'transpose'] as const;

const firstChildElement = (parent: Element, tag: string): Element | null => {
  for (const child of Array.from(parent.children)) {
    if (child.tagName === tag) return child;
  }
  return null;
};

const collectCarriedAttributes = (measures: readonly Element[], untilExclusive: number): Map<string, Element> => {
  const carried = new Map<string, Element>();
  for (let index = 0; index < untilExclusive && index < measures.length; index += 1) {
    const attributes = firstChildElement(measures[index], 'attributes');
    if (!attributes) continue;
    for (const tag of ATTRIBUTE_CARRY_TAGS) {
      const node = firstChildElement(attributes, tag);
      if (node) carried.set(tag, node);
    }
  }
  return carried;
};

const ensureMeasureAttributes = (measure: Element, carried: Map<string, Element>): void => {
  if (carried.size === 0) return;
  let attributes = firstChildElement(measure, 'attributes');
  if (!attributes) {
    attributes = measure.ownerDocument.createElement('attributes');
    measure.insertBefore(attributes, measure.firstChild);
  }
  for (const tag of ATTRIBUTE_CARRY_TAGS) {
    if (firstChildElement(attributes, tag)) continue;
    const source = carried.get(tag);
    if (source) attributes.appendChild(source.cloneNode(true));
  }
};

const stripOrphanNotationEnds = (measures: readonly Element[]): void => {
  const openTies = new Set<string>();
  const openSlurs = new Set<string>();
  for (const measure of measures) {
    for (const note of Array.from(measure.getElementsByTagName('note'))) {
      for (const tie of Array.from(note.getElementsByTagName('tie'))) {
        const type = tie.getAttribute('type');
        const key = `${note.getElementsByTagName('staff')[0]?.textContent ?? '1'}:${note.getElementsByTagName('voice')[0]?.textContent ?? '1'}`;
        if (type === 'start') openTies.add(key);
        if (type === 'stop') {
          if (!openTies.has(key)) tie.remove();
          else openTies.delete(key);
        }
      }
      for (const tied of Array.from(note.getElementsByTagName('tied'))) {
        const type = tied.getAttribute('type');
        const key = `${note.getElementsByTagName('staff')[0]?.textContent ?? '1'}:${note.getElementsByTagName('voice')[0]?.textContent ?? '1'}`;
        if (type === 'start') openTies.add(`tied:${key}`);
        if (type === 'stop') {
          if (!openTies.has(`tied:${key}`)) tied.remove();
          else openTies.delete(`tied:${key}`);
        }
      }
      for (const slur of Array.from(note.getElementsByTagName('slur'))) {
        const type = slur.getAttribute('type');
        const number = slur.getAttribute('number') ?? '1';
        if (type === 'start') openSlurs.add(number);
        if (type === 'stop') {
          if (!openSlurs.has(number)) slur.remove();
          else openSlurs.delete(number);
        }
      }
    }
  }
};

interface LibraryListenPlayScore {
  xml: string;
  loopMeasures: number;
}

export const libraryListenPlayScore = (
  xml: string,
  loopMeasures: number,
  sectionMeasures?: number,
): LibraryListenPlayScore => {
  const fallbackMeasures = Math.max(1, loopMeasures);
  const section = listenSectionMeasures(loopMeasures, sectionMeasures);
  if (!(section >= 2 && section % 2 === 0)) {
    return { xml, loopMeasures: fallbackMeasures };
  }
  const listenCount = section / 2;
  const playCount = section / 2;
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    return { xml, loopMeasures: fallbackMeasures };
  }
  const parts = Array.from(doc.getElementsByTagName('part'));
  const containers = parts.length ? parts : [doc.documentElement];
  for (const part of containers) {
    const measures = Array.from(part.children).filter(child => child.tagName === 'measure');
    if (measures.length < listenCount + playCount) {
      return { xml, loopMeasures: fallbackMeasures };
    }
  }
  for (const part of containers) {
    const measures = Array.from(part.children).filter(child => child.tagName === 'measure');
    const carried = collectCarriedAttributes(measures, listenCount);
    const kept = measures.slice(listenCount, listenCount + playCount);
    for (const measure of measures) {
      if (!kept.includes(measure)) measure.remove();
    }
    kept.forEach((measure, index) => {
      measure.setAttribute('number', String(index + 1));
    });
    if (kept[0]) ensureMeasureAttributes(kept[0], carried);
    stripOrphanNotationEnds(kept);
  }
  return {
    xml: ensureMusicXmlDeclaration(new XMLSerializer().serializeToString(doc)),
    loopMeasures: playCount,
  };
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
  sectionMeasures?: number;
}

export interface Grade {
  correct: number;
  judged: number;
}

export interface LibraryRun {
  rounds: number;
  detail: string;
  sectionMeasures?: number;
  onFinish: (grade: Grade, completed: boolean) => void;
  onStart: () => void;
}

export function practiceStage(material: Material, selected: readonly number[], id: PhraseId): EarTrainingStage {
  const info = libraryPhraseInfo(id);
  const activeSelection = info.isAll ? [selected[0] ?? 0] : selected;
  // The API publishes C followed by descending semitones. OSMD sorts by order_index.
  const phrases = keys.flatMap((key, index) => {
    if (!activeSelection.includes(index)) return [];
    const phrase = material.phrases[(12 - index) % 12];
    return [{ ...phrase, title: key, order_index: index }];
  });
  const baseTitle = info.category === '05-major-7th' ? 'Major 7th' : stageCategoryTitle(material.stage);
  return {
    ...material.stage,
    title: info.isAll ? baseTitle + ' · All' : baseTitle + ' · Phrase ' + info.number,
    phrases,
    chord_voicing_self_paced: false,
    practice_transpose: false,
    osmd_targets_from_score: true,
  };
}

// Phrase library exercises consist of equal-length call and response sections.
// For concatenated All stages, sectionMeasures is one phrase's measure count.
// Keep score time intact, including leading rests and any audio anchor correction.
export function responseTargets<T extends { measureNumber: number }>(
  targets: T[],
  measures: number,
  sectionMeasures = measures,
): T[] {
  const section = sectionMeasures > 0 ? sectionMeasures : measures;
  if (!(section > 0)) return [];
  return targets.filter(target => target.measureNumber >= 1 && ((target.measureNumber - 1) % section) >= section / 2);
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

export type ScoreRank = 'S' | 'A' | 'B' | 'C' | 'D' | 'E';

export function scoreRank(percent: number | null): ScoreRank | null {
  if (percent == null) return null;
  if (percent >= 100) return 'S';
  if (percent >= 80) return 'A';
  if (percent >= 60) return 'B';
  if (percent >= 40) return 'C';
  if (percent >= 20) return 'D';
  return 'E';
}

export function resultHeadline(percent: number | null): string {
  return scoreRank(percent) ?? 'Complete!';
}

export const rankingChallengeBpm = 120;

export function isRankingChallengeRun(bpm: number, keyCount: number, allPhrase: boolean): boolean {
  return bpm === rankingChallengeBpm && (allPhrase || keyCount === 12);
}

export function nextIndex(completed: number, count: number, rounds: number): number | null {
  return completed >= count * rounds ? null : completed % count;
}

export interface LibraryCombatHp {
  maxHp: number;
  playerHp: number;
  enemyHp: number;
}

/** 有限周回だけ全問数+1のHPを使う。∞と問題数不明はダメージなし。 */
export function libraryCombatMaxHp(questionCount: number | null, rounds: number): number | null {
  if (questionCount == null || questionCount <= 0 || !Number.isFinite(rounds) || rounds < 1) {
    return null;
  }
  return questionCount * Math.floor(rounds) + 1;
}

export function libraryCombatHp(maxHp: number, damageTaken: number): number {
  return Math.max(1, maxHp - Math.max(0, damageTaken));
}

export function libraryCombatHpFromGrade(
  maxHp: number | null,
  settled: Grade,
  current: Grade,
): LibraryCombatHp | null {
  if (maxHp == null) {
    return null;
  }
  const correct = settled.correct + current.correct;
  const misses = (settled.judged - settled.correct) + (current.judged - current.correct);
  return {
    maxHp,
    playerHp: libraryCombatHp(maxHp, misses),
    enemyHp: libraryCombatHp(maxHp, correct),
  };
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

/** 購入ページへの導線は、販売地域が確定し、ログイン済みで契約がないと確認できた人にだけ出す。 */
export function canOfferPlans(input: {
  signedIn: boolean;
  /** 契約状態を取得できていないときは null。 */
  entitlementState: string | null;
  /** レッスンの契約がないときは null。 */
  lessonEntitlementState: string | null;
  salesPlan: SalesPlan | null;
}): boolean {
  return input.signedIn
    && (input.entitlementState === 'none' || input.entitlementState === 'expired')
    && (input.lessonEntitlementState === null || input.lessonEntitlementState === 'expired')
    && input.salesPlan !== null;
}

export function offerCopyKey(region: OfferRegion): 'library.japan' | 'library.offer' | 'library.offerUnknown' {
  if (region === 'japan') return 'library.japan';
  if (region === 'overseas') return 'library.offer';
  return 'library.offerUnknown';
}
