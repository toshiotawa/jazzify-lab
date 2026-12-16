# 単音ピッチ感度 上限拡張（旧10段階 → 11/12）評価

- ブランチ: `feat/mono-pitch-sensitivity-12`（起点 edee44dc = feat/mono-pitch-sensitivity-7-8）
- パラメータ（Web `pitchOnsetTracker.ts` / iOS `PitchOnsetTracker.swift` 同一）
  - deltaDb = (5 - level) * 1.7 をそのまま延長: L11 ON -45.2 dB / OFF -55.2 dB、L12 ON -46.9 dB / OFF -56.9 dB
  - minConfidence: L10 0.28 → L11 0.26 → L12 0.24
  - mono10 スケールの上限を 10 → 12（MONO_SENSITIVITY_MAX / maxMonoLevel）。UI 5段階（2/4/6/8/10）とレベル1〜10の値は不変
- 評価ハーネス: `--level 11|12` を許可。変更前に 11/12 は存在しないため `--gate` は変更前 L10 と L5 に対して比較

## 結果（Web / iOS 同一、parityDifferences 0、全スイート --gate 通過）

| スイート | L10 | L11 | L12 |
| --- | --- | --- | --- |
| core phrase | 480/480 min16 連打60/60 extra0 | 同左 | 同左 |
| core control | 7/7 extra0 | 同左 | 同左 |
| supplement | 192/192 min16 連打24/24、control 12/12 extra0 | 同左 | 同左 |
| noise probe（極小音） | 16/16 | 16/16 | 16/16 |
| noise control | 4/4 extra0 | 同左 | 同左 |
| recorded / holdout / validation | 各 64/64 min16 連打8/8、control extra0 | 同左 | 同左 |
| stress | phrase 384/384 連打48/48、spaced 72/72、control 24/24 extra0 | 同左 | 同左 |
| held-out | 64/64 min16 連打8/8、control extra 9 | 同左（9） | 同左（9） |
| poly（和音） | normal 757/800、同時 27/29 | 基準と完全一致 | 基準と完全一致 |

- tsc 通過、vitest 28ファイル/324テスト通過、Swift XCTest 69件通過、採点テスト 6件通過
- ロック `.build-derived/mono/sens/dec16/locked.sha256`: 変更した2ファイル（pitchOnsetTracker.ts / PitchOnsetTracker.swift）のみ不一致（意図どおり）。残り5ファイル一致。L10 を再実行し Web イベントが変更前と完全一致することを確認
- 注意: 既存の評価セットは L9 以降で飽和しており、L11/L12 でもスコアは L10 と同一（イベントのタイミングのみ一部変化）。11/12 の効果は実機の遠距離・弱打鍵で確認が必要

