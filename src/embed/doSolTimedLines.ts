import type { EarTrainingTutorialOsmdTimedLine } from '@/components/earTraining/tutorial/earTrainingTutorialScriptTypes';
import { DO_SOL_ANSWER_WITH_NOTES_JA, DO_SOL_PLAIN_ANSWER } from '@/embed/doSolCopy';

export const rewriteDoSolTimedLines = (
  lines: readonly EarTrainingTutorialOsmdTimedLine[] | undefined,
  transposing: boolean,
): EarTrainingTutorialOsmdTimedLine[] | undefined => {
  if (!lines) {
    return undefined;
  }
  if (!transposing) {
    return [...lines];
  }
  return lines.map((line) => {
    if (!('at' in line) || line.text.ja !== DO_SOL_ANSWER_WITH_NOTES_JA) {
      return line;
    }
    return {
      ...line,
      text: DO_SOL_PLAIN_ANSWER,
    };
  });
};
