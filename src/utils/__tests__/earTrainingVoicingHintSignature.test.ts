import { buildEarTrainingVoicingHintSignature } from '@/utils/earTrainingVoicingHintSignature';

describe('buildEarTrainingVoicingHintSignature', () => {
  it('joins midis in order', () => {
    expect(buildEarTrainingVoicingHintSignature([60, 64, 67])).toBe('60,64,67');
  });

  it('empty for no hints', () => {
    expect(buildEarTrainingVoicingHintSignature([])).toBe('');
  });
});