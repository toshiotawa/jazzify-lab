/** hideLobby / autoStartBattle 時に OSMD チュートリアルバトルを自動開始してよいか */
export const shouldAutoStartTutorialOsmdBattle = (params: {
  hideLobby: boolean;
  autoStartBattle: boolean;
  alreadyStarted: boolean;
  gameState: string;
  hasMusicXml: boolean;
  scoreErrorText: string | null;
  audioPrepared: boolean;
  targetCount: number;
  /** 埋め込み体験だけ、入力の接続が終わるまで開始しない。省略時は従来どおり。 */
  inputReady?: boolean;
}): boolean => {
  if (!params.hideLobby && !params.autoStartBattle) {
    return false;
  }
  if (params.alreadyStarted) {
    return false;
  }
  if (params.gameState !== 'idle') {
    return false;
  }
  if (!params.hasMusicXml || params.scoreErrorText) {
    return false;
  }
  if (!params.audioPrepared) {
    return false;
  }
  if (params.targetCount <= 0) {
    return false;
  }
  if (params.inputReady === false) {
    return false;
  }
  return true;
};
