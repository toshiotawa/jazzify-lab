import { buildDoSolSharePageUrl, resolveDoSolCtaTarget } from '@/embed/doSolCta';
import { rewriteDoSolTimedLines } from '@/embed/doSolTimedLines';
import {
  playsTimingAdjustmentClearJingle,
  resolveCoachingTrialClosingScene,
} from '@/embed/coachingTrialClosing';
import { buildOsmdTimingAdjustmentV1Script } from '@/components/earTraining/tutorial/buildOsmdTimingAdjustmentV1Script';
import { formatDoSolScore, doSolCopy } from '@/embed/doSolCopy';

describe('resolveDoSolCtaTarget', () => {
  it('sends LP embeds to signup and other visits to the landing page', () => {
    expect(resolveDoSolCtaTarget('signup', 'https://jazzify.jp')).toEqual({
      kind: 'signup',
      href: '/signup',
      target: '_top',
    });
    expect(resolveDoSolCtaTarget(null, 'https://jazzify.jp')).toEqual({
      kind: 'lp',
      href: 'https://jazzify.jp/?utm_source=do_sol&utm_medium=web&utm_campaign=do_sol_embed',
      target: '_blank',
    });
  });
});

describe('rewriteDoSolTimedLines', () => {
  it('drops Do and Sol from the answer cue only for transposing instruments', () => {
    const lines = [
      { at: { loop: 0, measure: 3, beat: 1 }, text: { ja: '返す（ドとソ）', en: 'Answer (Do & Sol)' } },
    ];
    expect(rewriteDoSolTimedLines(lines, false)?.[0]?.text.ja).toBe('返す（ドとソ）');
    expect(rewriteDoSolTimedLines(lines, true)?.[0]?.text.ja).toBe('返す');
  });
});

describe('coaching trial closing', () => {
  const script = buildOsmdTimingAdjustmentV1Script();
  const osmdIndex = script.scenes.findIndex((scene) => (
    scene.type === 'chord_osmd' && scene.contentRef === 'mq-b1-q1-osmd'
  ));
  const closing = script.scenes[osmdIndex + 1];
  const previous = script.scenes[osmdIndex];

  it('replaces only the trial dialogue after the Do/Sol scene', () => {
    expect(closing?.type).toBe('dialogue_only');
    if (!closing || !previous) {
      throw new Error('missing scenes');
    }
    const replaced = resolveCoachingTrialClosingScene(script.scenes, osmdIndex + 1, closing, 'trial');
    expect(replaced.type).toBe('dialogue_only');
    if (replaced.type === 'dialogue_only') {
      expect(replaced.lines).toHaveLength(2);
      expect(replaced.lines[0]?.ja).toBe('これが気に入ったら明日も来るといい');
      expect(replaced.lines[1]?.ja).toBe('お主にふさわしい課題を用意して待っておるぞ');
    }
    const questScene = resolveCoachingTrialClosingScene(script.scenes, osmdIndex + 1, closing, 'quest');
    expect(questScene).toBe(closing);
    if (closing.type === 'dialogue_only') {
      expect(closing.lines[0]?.ja).toBe('よし。ドとソで返事ができたのう。');
    }
  });

  it('plays the clear jingle only for the main quest entry', () => {
    expect(playsTimingAdjustmentClearJingle('quest')).toBe(true);
    expect(playsTimingAdjustmentClearJingle('trial')).toBe(false);
    expect(playsTimingAdjustmentClearJingle('settings')).toBe(false);
  });
});

describe('doSol result copy', () => {
  it('formats the score heading', () => {
    expect(formatDoSolScore(doSolCopy('ja'), 83)).toBe('Score 83%');
  });
});

describe('buildDoSolSharePageUrl', () => {
  it('shares a clean embed URL without LP query flags', () => {
    expect(buildDoSolSharePageUrl('https://jazzify.jp/')).toBe(
      'https://jazzify.jp/embed/do-sol?from=share',
    );
  });
});
