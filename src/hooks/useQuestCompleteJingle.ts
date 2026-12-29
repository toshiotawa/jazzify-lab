import { useEffect, useRef } from 'react';
import { FantasySoundManager } from '@/utils/FantasySoundManager';

const playDefaultClearJingle = (): void => {
  FantasySoundManager.playQuestCompleteJingle();
};

const playDefaultGameOverJingle = (): void => {
  FantasySoundManager.playGameOverJingle();
};

/** ゲームクリア（stageClear）遷移時にクエスト完了ジングルを 1 回だけ再生 */
export function useQuestCompleteJingleOnStageClear(
  gameState: string,
  stageClearValue = 'stageClear',
  playJingle: () => void = playDefaultClearJingle,
): void {
  const playedRef = useRef(false);

  useEffect(() => {
    if (gameState === stageClearValue) {
      if (!playedRef.current) {
        playedRef.current = true;
        try {
          playJingle();
        } catch {
          /* noop */
        }
      }
    } else {
      playedRef.current = false;
    }
  }, [gameState, playJingle, stageClearValue]);
}

/** Tutorial 完了 CTA 表示時にクエスト完了ジングルを 1 回だけ再生 */
export function useQuestCompleteJingleWhenVisible(visible: boolean): void {
  const playedRef = useRef(false);

  useEffect(() => {
    if (visible) {
      if (!playedRef.current) {
        playedRef.current = true;
        try {
          FantasySoundManager.ensureContextsRunning();
          FantasySoundManager.playQuestCompleteJingle();
        } catch {
          /* noop */
        }
      }
    } else {
      playedRef.current = false;
    }
  }, [visible]);
}

/** ゲームオーバー遷移時に Gameover ジングルを 1 回だけ再生 */
export function useGameOverJingleOnGameOver(
  gameState: string,
  gameOverValue = 'gameOver',
  playJingle: () => void = playDefaultGameOverJingle,
): void {
  const playedRef = useRef(false);

  useEffect(() => {
    if (gameState === gameOverValue) {
      if (!playedRef.current) {
        playedRef.current = true;
        try {
          playJingle();
        } catch {
          /* noop */
        }
      }
    } else {
      playedRef.current = false;
    }
  }, [gameOverValue, gameState, playJingle]);
}
