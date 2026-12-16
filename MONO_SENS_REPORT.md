# 単音ピッチ認識 高感度化 評価レポート

## 1. 概要・評価条件

- **対象ブランチ / worktree**: `feat/mono-pitch-sensitivity-7-8`（`/Users/apple/Documents/jazzify-lab-wt-mono-sens`）
- **ベースコミット**: `70578577f2bfcc59ebee3628d37d959ccc6eb51d`
- **評価対象**: 旧10段階感度スケール（`mono10`）のレベル **5 / 7 / 8 / 9 / 10**（必須達成目標：**7 / 8 / 9**、任意目標：**10**）
- **判定基準**:
  - 160 BPM 16分音符フレーズで **16音中15音以上** 認識（同音連打 2打×2 を含む、オクターブ違いの同ピッチクラスは許容）
  - 誤検出（`control extra`）を悪化させない
  - 和音（`poly` / PitchPlease）認識に影響を与えない（通常 `757/800`・同時和音 `27/29` から悪化させない）
  - Web（TypeScript）と iOS（Swift）の検出イベントが完全一致すること
- **パラメータロック**: `.build-derived/mono/sens/dec16/locked.sha256`（一覧 SHA-256: `bb007aafc832238fb1d1e94101dfd4d555508b286e2e8e79b25ccd1f929819d3`）。評価開始前および全評価完了後の両方で `shasum -a 256 -c` により全7ファイルの一致を確認済み。`held-out` の結果に基づく再調整は一切行っていない。

---

## 2. 合否判定

| 感度レベル（旧10段階） | 区分 | 判定 | 主な根拠（Web / iOS 完全一致） |
| --- | --- | --- | --- |
| **レベル 7** | **必須** | **合格** | 全フレーズ群で 16/16（min 16）・同音連打 100%、開発/検証/ストレスの `control extra` すべて 0（before 計 328 → 0）、`held-out` control extra 113 → 9、`poly` 完全不変 |
| **レベル 8** | **必須** | **合格** | 全フレーズ群で 16/16（min 16）・同音連打 100%、開発/検証/ストレスの `control extra` すべて 0（before 計 329 → 0）、`held-out` control extra 113 → 9、`poly` 完全不変 |
| **レベル 9** | **必須** | **合格** | 全フレーズ群で 16/16（min 16）・同音連打 100%、極小音 probe 16/16、開発/検証/ストレスの `control extra` すべて 0（before 計 338 → 0）、`held-out` control extra 115 → 9、`poly` 完全不変 |
| **レベル 10** | 任意 | **合格** | 全フレーズ群で 16/16（min 16）・同音連打 100%、極小音 probe 16/16、開発/検証/ストレスの `control extra` すべて 0（before 計 337 → 0）、`held-out` control extra 116 → 9、`poly` 完全不変 |
| **レベル 5** | 基準維持 | **合格** | 既存基準を維持しつつ、開発/検証/ストレスの `control extra` を before 計 322 → 0、`stress` の欠けを全解消、`held-out` control extra 112 → 9 に改善、`poly` 完全不変 |

- **必須目標（レベル 7・8・9）**: すべて合格
- **任意目標（レベル 10）**: 合格
- **Web / iOS 一致**: 全5レベル × 全9スイート（`core`, `supplement`, `noise`, `recorded`, `holdout`, `validation`, `stress`, `held-out`, `poly`）の before / after すべてで `parityDifferences: []`（差分 0 件）

---

## 3. レベル別 × スイート別 before / after 比較

> 表中の数値は Web・iOS 同一。フレーズの認識数は `正解/総数 (min 最小値, pairs 連打正解/連打総数, extra 誤検出)` の形式。

### 3.1 `core`（30フレーズ 480音・連打60組 / コントロール10件 期待7打）

| レベル | Before Phrase | After Phrase | Before Control | After Control |
| --- | --- | --- | --- | --- |
| 5 | 480/480 (min 16, pairs 60/60, extra 0) | 480/480 (min 16, pairs 60/60, extra 0) | 7/7 (extra 0) | 7/7 (extra 0) |
| 7 | 480/480 (min 16, pairs 60/60, extra 0) | 480/480 (min 16, pairs 60/60, extra 0) | 7/7 (extra 0) | 7/7 (extra 0) |
| 8 | 480/480 (min 16, pairs 60/60, extra 0) | 480/480 (min 16, pairs 60/60, extra 0) | 7/7 (extra 0) | 7/7 (extra 0) |
| 9 | 480/480 (min 16, pairs 60/60, extra 0) | 480/480 (min 16, pairs 60/60, extra 0) | 7/7 (extra 0) | 7/7 (extra 0) |
| 10 | 480/480 (min 16, pairs 60/60, extra 0) | 480/480 (min 16, pairs 60/60, extra 0) | 7/7 (extra 0) | 7/7 (extra 0) |

### 3.2 `supplement`（12フレーズ 192音・連打24組 / コントロール19件 期待12打）

| レベル | Before Phrase | After Phrase | Before Control | After Control |
| --- | --- | --- | --- | --- |
| 5 | 192/192 (min 16, pairs 24/24, extra 0) | 192/192 (min 16, pairs 24/24, extra 0) | 12/12 (extra 0) | 12/12 (extra 0) |
| 7 | 192/192 (min 16, pairs 24/24, extra 0) | 192/192 (min 16, pairs 24/24, extra 0) | 12/12 (extra 0) | 12/12 (extra 0) |
| 8 | 192/192 (min 16, pairs 24/24, extra 0) | 192/192 (min 16, pairs 24/24, extra 0) | 12/12 (extra 0) | 12/12 (extra 0) |
| 9 | 192/192 (min 16, pairs 24/24, extra 0) | 192/192 (min 16, pairs 24/24, extra 0) | 12/12 (extra 0) | 12/12 (extra 0) |
| 10 | 192/192 (min 16, pairs 24/24, extra 0) | 192/192 (min 16, pairs 24/24, extra 0) | 12/12 (extra 0) | 12/12 (extra 0) |

### 3.3 `noise`（環境音コントロール12件 期待4打 / 極小音 probe 16件 -62〜-68 dBFS）

| レベル | Before Control | After Control | Before Probe | After Probe |
| --- | --- | --- | --- | --- |
| 5 | 4/4 (extra 0) | 4/4 (extra 0) | 3/16 (extra 0) | 3/16 (extra 0) |
| 7 | 4/4 (extra 1) | **4/4 (extra 0)** | 10/16 (extra 0) | 10/16 (extra 0) |
| 8 | 4/4 (extra 1) | **4/4 (extra 0)** | 12/16 (extra 0) | 12/16 (extra 0) |
| 9 | 4/4 (extra 1) | **4/4 (extra 0)** | 16/16 (extra 0) | 16/16 (extra 0) |
| 10 | 4/4 (extra 1) | **4/4 (extra 0)** | 16/16 (extra 0) | 16/16 (extra 0) |

### 3.4 `recorded`（実録音4フレーズ 64音・連打8組 / 実環境・音声コントロール10件 期待0打）

| レベル | Before Phrase | After Phrase | Before Control Extra | After Control Extra |
| --- | --- | --- | --- | --- |
| 5 | 64/64 (min 16, pairs 8/8, extra 0) | 64/64 (min 16, pairs 8/8, extra 0) | 88 | **0** |
| 7 | 64/64 (min 16, pairs 8/8, extra 0) | 64/64 (min 16, pairs 8/8, extra 0) | 88 | **0** |
| 8 | 64/64 (min 16, pairs 8/8, extra 0) | 64/64 (min 16, pairs 8/8, extra 0) | 89 | **0** |
| 9 | 64/64 (min 16, pairs 8/8, extra 0) | 64/64 (min 16, pairs 8/8, extra 0) | 95 | **0** |
| 10 | 64/64 (min 16, pairs 8/8, extra 0) | 64/64 (min 16, pairs 8/8, extra 0) | 94 | **0** |

### 3.5 `holdout`（実録音4フレーズ 64音・連打8組 / 実環境・音声コントロール10件 期待0打）

| レベル | Before Phrase | After Phrase | Before Control Extra | After Control Extra |
| --- | --- | --- | --- | --- |
| 5 | 64/64 (min 16, pairs 8/8, extra 0) | 64/64 (min 16, pairs 8/8, extra 0) | 97 | **0** |
| 7 | 64/64 (min 16, pairs 8/8, extra 0) | 64/64 (min 16, pairs 8/8, extra 0) | 100 | **0** |
| 8 | 64/64 (min 16, pairs 8/8, extra 0) | 64/64 (min 16, pairs 8/8, extra 0) | 100 | **0** |
| 9 | 64/64 (min 16, pairs 8/8, extra 0) | 64/64 (min 16, pairs 8/8, extra 0) | 102 | **0** |
| 10 | 64/64 (min 16, pairs 8/8, extra 0) | 64/64 (min 16, pairs 8/8, extra 0) | 102 | **0** |

### 3.6 `validation`（実録音4フレーズ 64音・連打8組 / 実環境・音声コントロール12件 期待0打）

| レベル | Before Phrase | After Phrase | Before Control Extra | After Control Extra |
| --- | --- | --- | --- | --- |
| 5 | 64/64 (min 16, pairs 8/8, extra 0) | 64/64 (min 16, pairs 8/8, extra 0) | 137 | **0** |
| 7 | 64/64 (min 16, pairs 8/8, extra 0) | 64/64 (min 16, pairs 8/8, extra 0) | 139 | **0** |
| 8 | 64/64 (min 16, pairs 8/8, extra 0) | 64/64 (min 16, pairs 8/8, extra 0) | 139 | **0** |
| 9 | 64/64 (min 16, pairs 8/8, extra 0) | 64/64 (min 16, pairs 8/8, extra 0) | 140 | **0** |
| 10 | 64/64 (min 16, pairs 8/8, extra 0) | 64/64 (min 16, pairs 8/8, extra 0) | 140 | **0** |

### 3.7 `stress`（低SNR 24フレーズ 384音・連打48組 / 休符あり 9件 72音・連打18組 / うなりコントロール 24件 期待24打）

| レベル | Before Phrase | After Phrase | Before Spaced | After Spaced | Before Control | After Control |
| --- | --- | --- | --- | --- | --- | --- |
| 5 | 378/384 (min 13, pairs 45/48, extra 0) | **384/384 (min 16, pairs 48/48, extra 0)** | 64/72 (min 6, pairs 10/18, extra 0) | **72/72 (min 8, pairs 18/18, extra 0)** | 24/24 (extra 26) | **24/24 (extra 0)** |
| 7 | 378/384 (min 13, pairs 45/48, extra 0) | **384/384 (min 16, pairs 48/48, extra 0)** | 64/72 (min 6, pairs 10/18, extra 0) | **72/72 (min 8, pairs 18/18, extra 0)** | 24/24 (extra 28) | **24/24 (extra 0)** |
| 8 | 378/384 (min 13, pairs 45/48, extra 0) | **384/384 (min 16, pairs 48/48, extra 0)** | 64/72 (min 6, pairs 10/18, extra 0) | **72/72 (min 8, pairs 18/18, extra 0)** | 24/24 (extra 28) | **24/24 (extra 0)** |
| 9 | 378/384 (min 13, pairs 45/48, extra 0) | **384/384 (min 16, pairs 48/48, extra 0)** | 64/72 (min 6, pairs 10/18, extra 0) | **72/72 (min 8, pairs 18/18, extra 0)** | 24/24 (extra 28) | **24/24 (extra 0)** |
| 10 | 378/384 (min 13, pairs 45/48, extra 0) | **384/384 (min 16, pairs 48/48, extra 0)** | 64/72 (min 6, pairs 10/18, extra 0) | **72/72 (min 8, pairs 18/18, extra 0)** | 24/24 (extra 28) | **24/24 (extra 0)** |

### 3.8 `held-out`（最終確認専用・未調整 / 4フレーズ 64音・連打8組 / 未見実環境・音声コントロール12件 期待0打）

- 入力ハッシュ: `413ecb0dfb836d1d1a6691ddbcd2d65c78e5efe377487d2faa5d626749bcf650`

| レベル | Before Phrase | After Phrase | Before Control Extra | After Control Extra |
| --- | --- | --- | --- | --- |
| 5 | 64/64 (min 16, pairs 8/8, extra 0) | 64/64 (min 16, pairs 8/8, extra 0) | 112 | **9** |
| 7 | 64/64 (min 16, pairs 8/8, extra 0) | 64/64 (min 16, pairs 8/8, extra 0) | 113 | **9** |
| 8 | 64/64 (min 16, pairs 8/8, extra 0) | 64/64 (min 16, pairs 8/8, extra 0) | 113 | **9** |
| 9 | 64/64 (min 16, pairs 8/8, extra 0) | 64/64 (min 16, pairs 8/8, extra 0) | 115 | **9** |
| 10 | 64/64 (min 16, pairs 8/8, extra 0) | 64/64 (min 16, pairs 8/8, extra 0) | 116 | **9** |

- `after` で残存した `control extra` 9件の内訳は全5レベル共通で `Neighbor-1`: 2件、`speech-clnsp563`: 7件（他10ケースはすべて FP=0）。before（112〜116件）から約 92% 削減されており、感度レベル 5→10 に上げても誤検出の増加は 0 件だった。

---

## 4. 和音（`poly` / PitchPlease）比較

和音認識経路は単音感度設定から独立しており、全5レベル（5 / 7 / 8 / 9 / 10）の実行すべてで before 結果および基準ハッシュ（`chordsSha256: 157f7e9daccab70c37ba0fdcceb10a9d06fdad3f07023f2920d4a2b435ec3544`）とバイト単位で完全一致した（劣化 0）。

| 評価項目 | Before | After（L5/7/8/9/10 共通） | 差分 |
| --- | --- | --- | --- |
| 同時和音（Simultaneous Chords） | 27/29 (extra 9, minCorrect 2) | 27/29 (extra 9, minCorrect 2) | 0 |
| Benchmark 通常（Normal overall） | 757/800 (extra 0, withDetail 715) | 757/800 (extra 0, withDetail 715) | 0 |
| Benchmark 通常（Gate / Speaker） | 556/800 (extra 0) | 556/800 (extra 0) | 0 |
| Benchmark ストレス（Stress overall） | 74/98 (extra 2, withDetail 63) | 74/98 (extra 2, withDetail 63) | 0 |
| Benchmark ストレス（Gate） | 20/98 (extra 0) | 20/98 (extra 0) | 0 |
| Benchmark 転移（Transfer overall） | 294/320 (extra 1, withDetail 270) | 294/320 (extra 1, withDetail 270) | 0 |
| Benchmark 転移（Gate） | 217/320 (extra 1) | 217/320 (extra 1) | 0 |

---

## 5. 変更内容の要約

アプリ側の変更は Web（TypeScript）4ファイル・iOS（Swift）3ファイルの計7ファイルに同一ロジックとして実装されており、既存の UI 5段階保存キャリブレーション（UI 3 = 旧5、UI 4 = 旧6.5、UI 5 = 旧8）を維持したまま高感度帯の精度・誤検出耐性を改善した。

- **対象ファイル（ロック済み7ファイル）**:
  - Web: `src/utils/pitchInput/pitchOnsetTracker.ts`, `src/utils/pitchInput/pestoPeriodicity.ts`, `src/utils/PitchInputController.ts`, `src/workers/pestoPitchWorker.ts`
  - iOS: `ios/Jazzify/Audio/PitchOnsetTracker.swift`, `ios/Jazzify/Audio/PestoPeriodicity.swift`, `ios/Jazzify/Audio/PitchInputEngine.swift`
- **主な技術的変更点**:
  1. **感度スケールの明示化（`PitchSensitivityScale: 'ui5' | 'mono10'`）**: UI の 5段階設定を壊さずに旧10段階レベル（`deltaDb = (5 - level) * 1.7`、`minConfidence` は L5=0.50 / L7=0.44 / L8=0.41 / L9=0.30 / L10=0.28）を明示的に扱えるように拡張。
  2. **上側倍音優勢の軽量判定（`PestoPeriodicity`）**: NSDF 算出済みのラグ相関値から `period/8`, `2*period/8`, `3*period/8` の3点を線形補間（`r(1/8) - r(3/8) < sqrt(2) * r(2/8)`）し、原音 PCM を再走査せずに音声・倍音優勢なトランジェントとピアノ打鍵を識別。
  3. **立ち上がりピーク保持と背景コントラスト判定（`PitchOnsetTracker`）**: 5 ms 周期の PESTO 経路で開始前の参照音量を `ATTACK_PEAK_MS = 25` ms 保持し、背景の音量変動（`levelVariationDb`）と移動平均（`smoothedRawDb`）から定常ノイズ（`<= 0.5` dB）と変動ノイズを区別。変動ノイズ下では `BACKGROUND_CONTRAST_DB = 12` dB のコントラストと最大 `START_WINDOW_MS = 60` ms の音程安定性（`spreadCents`、`steadyPeriodSteps >= 2`、`clearestPeriodMidi`）を要求することで、音声のうねりや環境雑音での誤検出を抑制しつつピアノの弱打鍵を保持。
  4. **同音連打と持続音うなりの分離**: 8 dB 以上の深い谷では周期崩れの明瞭度閾値を `0.95 -> 0.97` に緩和し、立ち上がり確認後（20〜60 ms）の明瞭度下限も `0.80 -> 0.75` に緩和して弱めの同音連打を拾う一方、4 dB 以上の急上昇を伴わず 15 ms 超かけて明瞭度 `0.98` 以上へ戻る挙動を持続音のうなりとして除外。
  5. **周期範囲外からの復帰・クリック抑制**: 周期が取得できない領域（`clarity < 0.5`）からの復帰は立ち上がりあり 40 ms / なし 60 ms の有声継続で確定させ、ギャップ直後の単発クリック誤反応を抑制。

---

## 6. 自動テスト・検証結果

| 検証項目 | コマンド / 対象 | 結果 |
| --- | --- | --- |
| ロック検証（評価開始前・終了後） | `shasum -a 256 -c .build-derived/mono/sens/dec16/locked.sha256` | **OK**（全7ファイル一致） |
| TypeScript 型検査 | `npx tsc --noEmit -p .` | **通過**（exit 0） |
| Vitest（関連単体テスト） | `src/utils/pitchInput`, `src/utils/__tests__/pitchInputController.test.ts`, `src/utils/__tests__/pitchOnsetTracker.test.ts`, `src/workers/__tests__` | **全通過**（28ファイル / 324テスト） |
| Swift 単体テスト（macOS XCTest） | `bash scripts/mono-pitch-eval/test-swift.sh` | **全通過**（69テスト / 0失敗） |
| 採点ロジックテスト | `node --test scripts/mono-pitch-eval/test-score.mjs` | **全通過**（6テスト / 0失敗） |

---

## 7. 残課題

1. **実機マイク・スピーカー環境でのテスト**: iOS 実機および Web ブラウザの実マイク入力で、遠距離・弱打鍵・エアコンや生活音・スピーカー伴奏の回り込みがある条件での挙動と体感レイテンシを確認する必要がある。
2. **iOS 実機ネイティブ ORT 推論経路の確認**: 本評価では Web（onnxruntime-web WASM）と Swift 実装を同一フレーム入力で照合し完全一致を確認したが、iOS 実機のネイティブ ONNX Runtime 推論を含めたエンドツーエンドの数値差・性能確認は未実施。
3. **`held-out` で残存した未見コントロールの誤検出 9件**: `Neighbor-1`（2件）および `speech-clnsp563`（7件）は `held-out` 規定により未調整のまま残存している。実用上問題になる場合は、別の開発用録音セットを追加して原因を調査・検討する余地がある。
4. **UI 感度スケールとの接続検討**: 現行アプリ UI は 5段階（UI 5 = 旧8相当）で保存・運用されている。今回合格した旧レベル 9〜10 相当の高感度帯をエンドユーザーへ提供する場合は、UI の段階設計やデフォルト値の扱いを別途決める必要がある。
