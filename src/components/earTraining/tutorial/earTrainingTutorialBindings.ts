import type { AppLocale } from '@/i18n/locales';
import type { InputMethod } from '@/types';
import type { NotationInstrumentId } from '@/utils/notationInstrument';
import type { VoiceOutputRoute } from '@/utils/voiceOutputRoute';
import type { HeadphoneTrial } from '@/utils/pitchInput/gameVoiceInput';
import type { VoiceRecognitionMode } from '@/utils/pitchInput/voiceRecognitionMode';
import type {
  EarTrainingTutorialOsmdSceneResult,
  EarTrainingTutorialUiOverrides,
} from './earTrainingTutorialScriptTypes';

/** 敵からの攻撃・敵ゲージ・プレイヤー被ダメージを抑止する（チュートリアル向け）。 */
export const isEarTrainingTutorialNoCombat = (
  ui?: EarTrainingTutorialUiOverrides | null,
): boolean => Boolean(ui?.disableEnemyAttacks ?? ui?.playerInvincible);

/** プレイヤーの火の玉・完成ダメージは通常通り発火させる（`noCombat` でも有効）。 */
export const shouldTutorialFirePlayerAttacks = (
  _ui?: EarTrainingTutorialUiOverrides | null,
): boolean => true;

export interface EarTrainingTutorialBindings {
  ui: EarTrainingTutorialUiOverrides;
  isEnglishCopy: boolean;
  locale?: AppLocale;
  setCharacterText: (text: string) => void;
  onSceneComplete: (result?: EarTrainingTutorialOsmdSceneResult) => void;
  onExit: () => void;
  /** OSMD タイミング調整チュートリアル: Great 非表示・確認モーダル・ピアノ非表示 */
  timingCalibrationMode?: boolean;
  /** タイミング調整 OSMD のバトル UI が読み込み完了したとき（進むボタン表示用） */
  onBattleReady?: () => void;
  /** 埋め込み体験など、保存済み設定を変えずに楽器・入力を上書きする */
  playSession?: EarTrainingPlaySession;
}

export interface EarTrainingPlaySession {
  notationInstrumentId: NotationInstrumentId;
  notationOctaveShift: number;
  inputMethod: Extract<InputMethod, 'midi' | 'voice' | 'touch'>;
  midiDeviceId: string | null;
  hideSettingsButton: boolean;
  voiceSensitivity?: number;
  voiceOutputRoute?: VoiceOutputRoute;
  voiceRecognitionMode?: VoiceRecognitionMode;
  headphoneTrial?: HeadphoneTrial;
  voiceLowRegister?: boolean;
}

export const clampTutorialPlayerHp = (
  currentHp: number,
  damage: number,
  invincible: boolean,
): number => {
  if (invincible) {
    return Math.max(1, currentHp - damage);
  }
  return Math.max(0, currentHp - damage);
};

export const shouldTutorialBlockGameOver = (
  playerHp: number,
  invincible: boolean,
): boolean => invincible && playerHp <= 0;
