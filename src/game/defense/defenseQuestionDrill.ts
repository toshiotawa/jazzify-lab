import type { DefenseAnswerLayout, DefensePhraseChord, DefenseQuestionDrill, DefenseStage, DefenseTensionDegree } from '@/game/defense/defenseTypes';
import { getPhraseChordSteps } from '@/utils/phraseChordSteps';
import { midiToNoteName } from '@/utils/musicXmlOrnamentExpander';
import { parseVoicingNoteName } from '@/utils/voicingMusicXml';

const TENSION_OFFSETS: Readonly<Record<DefenseTensionDegree, number>> = {
  b9: 1, '9': 2, '#9': 3, '11': 5, '#11': 6, b13: 8, '13': 9,
};

const isTensionDegree = (value: unknown): value is DefenseTensionDegree =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(TENSION_OFFSETS, value);

const isBoundedInteger = (value: unknown, maximum: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= maximum;

export const parseDefenseAnswerLayout = (value: unknown): DefenseAnswerLayout | null =>
  value === 'horizontal_ordered' || value === 'horizontal_unordered' ? value : null;

export const parseDefenseQuestionDrill = (value: unknown): DefenseQuestionDrill | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !('mode' in value)) return null;
  if (!('target_kos' in value) || !isBoundedInteger(value.target_kos, 100)) return null;
  if ('sample_size' in value && !isBoundedInteger(value.sample_size, 256)) return null;
  const settings = {
    targetKos: value.target_kos,
    ...('sample_size' in value && typeof value.sample_size === 'number' ? { sampleSize: value.sample_size } : {}),
  };
  const baseFields = ['mode', 'target_kos', 'sample_size'];
  if (value.mode === 'authored' && Object.keys(value).every((key) => baseFields.includes(key))) {
    return { mode: 'authored', ...settings };
  }
  if (value.mode !== 'tension' || !('roots' in value) || !('degrees' in value)
    || !Array.isArray(value.roots) || !Array.isArray(value.degrees)
    || Object.keys(value).some((key) => ![...baseFields, 'roots', 'degrees'].includes(key))) return null;
  const roots = value.roots.filter((root): root is string => typeof root === 'string' && /^[A-G][#b]?$/.test(root));
  const degrees = value.degrees.filter(isTensionDegree);
  if (!roots.length || roots.length !== value.roots.length || new Set(roots).size !== roots.length
    || !degrees.length || degrees.length !== value.degrees.length || new Set(degrees).size !== degrees.length
    || (settings.sampleSize ?? 1) > roots.length * degrees.length) return null;
  return { mode: 'tension', ...settings, roots, degrees };
};

const isDefenseQuestionCompatibleStage = (stage: Pick<DefenseStage, 'playStyle' | 'attackTrigger'
  | 'audioRegistrationMode' | 'audioUrl' | 'callResponseBars' | 'callResponseResponseBars' | 'melodyAudioUrl'>): boolean =>
  stage.playStyle === 'chord_voicing' && stage.attackTrigger === 'measure'
  && stage.audioRegistrationMode === 'single_source' && Boolean(stage.audioUrl?.trim())
  && stage.callResponseBars == null && stage.callResponseResponseBars == null && stage.melodyAudioUrl == null;

export const prepareDefenseQuestionStage = (stage: DefenseStage): DefenseStage => {
  const drill = stage.questionDrill;
  if (drill?.mode !== 'tension' || !stage.audioUrl) return stage;
  const templateId = stage.id + ':tension-template';
  if (stage.phrases[0]?.id === templateId) return stage;

  const chords: DefensePhraseChord[] = [];
  for (const root of drill.roots) {
    const rootMidi = parseVoicingNoteName(root + '4').midi;
    for (const degree of drill.degrees) {
      // Use a fixed octave only for storage; the exercise accepts any octave.
      const pitchClass = ((rootMidi + TENSION_OFFSETS[degree]) % 12 + 12) % 12;
      const pitchMidi = 60 + pitchClass;
      const orderIndex = chords.length;
      chords.push({
        id: templateId + ':' + orderIndex,
        orderIndex,
        chordName: root.replace('#', '♯').replace('b', '♭') + ' ' + degree.replace('#', '♯').replace('b', '♭'),
        measureNumber: 1,
        notes: [{ orderIndex: 0, pitchMidi, pitchClass, noteName: midiToNoteName(pitchMidi), staff: 1, stepIndex: 0 }],
      });
    }
  }

  return {
    ...stage,
    playRootOnChordChange: false,
    phrases: [{
      id: templateId, orderIndex: 0, title: stage.title, audioUrl: stage.audioUrl,
      loopStartMeasure: null, loopEndMeasure: null, keyFifths: null, requiredCompletionCount: 1, chords,
    }],
  };
};

export const validateDefenseQuestionStage = (stage: DefenseStage): boolean => {
  const drill = stage.questionDrill;
  if (!drill && !stage.answerLayout) return true;
  if (!isDefenseQuestionCompatibleStage(stage) || (drill && stage.voicingDrill)
    || (drill?.mode === 'tension' && stage.answerLayout)) return false;
  const candidates = stage.phrases[0]?.chords;
  if (drill && (!candidates?.length || (drill.sampleSize ?? 1) > candidates.length)) return false;
  const rows = drill ? candidates ?? [] : stage.phrases.flatMap((phrase) => phrase.chords);
  if (!rows.length) return false;
  return rows.every((chord) => {
    const { steps } = getPhraseChordSteps(chord.notes);
    const expectsSingleStep = stage.answerLayout === 'horizontal_unordered'
      || (drill && stage.answerLayout !== 'horizontal_ordered');
    if (!steps.length || (expectsSingleStep && steps.length !== 1)) return false;
    return !stage.answerLayout || steps.every((step) => new Set(step.pitchClasses).size === step.pitchClasses.length);
  });
};
