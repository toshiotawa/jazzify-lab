import type { DefensePhrase, DefenseStage, DefenseVoicingDrill, DefenseQuestionDrill } from '@/game/defense/defenseTypes';
import { isDefenseMajorKey, transposeDefensePhraseToKey } from '@/game/defense/defenseVoicingKeys';
import { getPhraseChordSteps } from '@/utils/phraseChordSteps';
import type { MajorKey } from '@/utils/twoHandVoicingIntermediateCourse';

type DrillItem = { readonly kind: 'key'; readonly key: MajorKey }
  | { readonly kind: 'chord'; readonly index: number };

export interface DefenseVoicingDrillRun {
  readonly items: readonly DrillItem[];
  readonly cursor: number;
  readonly config: DefenseVoicingDrill | DefenseQuestionDrill;
}

const shuffledBag = (
  candidates: readonly DrillItem[],
  previous: DrillItem | undefined,
  random: () => number,
): DrillItem[] => {
  const bag = candidates.slice();
  for (let i = bag.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const first = bag[i];
    const second = bag[j];
    if (first && second) {
      bag[i] = second;
      bag[j] = first;
    }
  }
  const first = bag[0];
  if (bag.length > 1 && first && first === previous) {
    const i = 1 + Math.floor(random() * (bag.length - 1));
    const other = bag[i];
    if (other) {
      bag[0] = other;
      bag[i] = first;
    }
  }
  return bag;
};

export const repeatDefenseQuestionBag = (
  run: DefenseVoicingDrillRun,
  random: () => number = Math.random,
): DefenseVoicingDrillRun => ({
  ...run,
  items: shuffledBag(run.items, run.items[run.cursor], random),
  cursor: 0,
});

export const parseDefenseVoicingDrill = (value: unknown): DefenseVoicingDrill | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if (!('mode' in value) || !('rounds' in value)) return null;
  const { mode, rounds } = value;
  if (Object.keys(value).some((key) => key !== 'mode' && key !== 'rounds' && key !== 'keys')) return null;
  if (typeof rounds !== 'number' || !Number.isInteger(rounds) || rounds < 1 || rounds > 20) return null;
  if (mode === 'chords' && !('keys' in value)) return { mode, rounds };
  if (mode !== 'keys' || !('keys' in value) || !Array.isArray(value.keys)) return null;
  const keys = value.keys.filter((key): key is MajorKey => typeof key === 'string' && isDefenseMajorKey(key));
  return keys.length > 0 && keys.length === value.keys.length && new Set(keys).size === keys.length
    ? { mode, rounds, keys }
    : null;
};

export const defenseVoicingDrillPracticeItems = (stage: DefenseStage): readonly DrillItem[] => {
  const config = stage.voicingDrill;
  const template = stage.phrases[0];
  if (stage.questionDrill) return template?.chords.map((_, index) => ({ kind: 'chord', index })) ?? [];
  if (!config || stage.playStyle !== 'chord_voicing' || !template
    || (template.requiredCompletionCount ?? stage.requiredCompletionCount) < 1
    || template.chords.length === 0
    || template.chords.some((chord) => getPhraseChordSteps(chord.notes).steps.length !== 1)) return [];
  return config.mode === 'keys'
    ? config.keys.map((key) => ({ kind: 'key', key }))
    : template.chords.map((_, index) => ({ kind: 'chord', index }));
};

export const createDefenseVoicingDrillRun = (
  stage: DefenseStage,
  random: () => number = Math.random,
): DefenseVoicingDrillRun | null => {
  const config = stage.questionDrill ?? stage.voicingDrill;
  const candidates = defenseVoicingDrillPracticeItems(stage);
  if (!config || candidates.length === 0) return null;
  if (config.mode === 'authored' || config.mode === 'tension') {
    const count = config.sampleSize ?? candidates.length;
    if (count < 1 || count > candidates.length) return null;
    return { config, items: shuffledBag(candidates, undefined, random).slice(0, count), cursor: 0 };
  }
  const items: DrillItem[] = [];
  for (let lap = 0; lap < config.rounds; lap += 1) {
    const bag = shuffledBag(candidates, items[items.length - 1], random);
    items.push(...bag);
  }
  return { config, items, cursor: 0 };
};

export const defenseVoicingDrillPhrases = (stage: DefenseStage, item: DrillItem): readonly DefensePhrase[] => {
  const template = stage.phrases[0];
  if (!template) return [];
  if (item.kind === 'key') {
    return [transposeDefensePhraseToKey(
      template,
      stage.voicingLowestKey ?? 'C',
      item.key,
      stage.voicingMinLowestNote ?? 'C3',
      stage.staffLayout,
    )];
  }
  const chord = template.chords[item.index];
  if (!chord) return [];
  return [{ ...template, requiredCompletionCount: 1, chords: [{ ...chord, measureNumber: 1 }] }];
};
