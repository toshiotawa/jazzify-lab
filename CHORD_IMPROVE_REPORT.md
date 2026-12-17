# Jazzify 和音認識改善 最終レポート（iOS / Web）

- ブランチ: `feat/chord-recognition-improve`（起点: `origin/master` `16ee4afd`）
- 対象: PitchPlease 和音認識パイプライン（Web TypeScript + iOS 同梱 JS バンドル）
- 維持基準:
  - 単音認識（PESTO 系: Web Worker + iOS Swift）は一切未変更・ゼロ回帰。160 BPM 16分音符 16発（同音連打 2打×2回含む）全フレーズ 16/16（基準 15/16 以上）、余分 0。
  - 感度仕様不変: UI 5段階、保存値 1–5、既定 UI3、単音内部レベル 2/4/6/8/12（UI5=12 および probe14 相当でも偽陽性増ゼロ）。
  - Web ↔ iOS パリティ: 全和音評価 8条件・既存同時和音・旧3ベンチマーク・単音全スイートで Web と iOS のイベント列が完全一致。

---

## 1. 変更内容と変更ファイル

### 本番コード（Web / iOS）
1. `src/utils/pitchInput/enhancedPitchPleaseDetector.ts`
   - 既存の CQT 4ホップリングバッファ `spectra` と 1フレーム前確率 `prevProbs`（事前確保済み固定配列、追加 FFT・ヒープ割り当てなし）から、和音アタック根拠（`chordAttack`、`wideChord`、`riseDb`）と MIDI 32..95 の CQT 局所ピーク／輝度／上昇ビットマスク（`peakMaskLo/Hi`、`brightMaskLo/Hi`、`riseMaskLo/Hi`）を算出してフレームに付与。
   - 複数話者の話し声・雑踏（babble）での誤発火を構造的に防ぐため、`chordAttack` は `outputProminence >= 28`・`riseDb >= 6`・安定ピーク 2音以上（`stableCount >= 2`）および複数フレーム持続（`prevProbs` / 連続ペア）＋倍音スタック確認を必須化。`wideChord` も 2フレーム連続（`wideChordRaw && prevWideChord`）を必須化。
   - 広域ボイシング（オープン／ドロップ2／シェル）でも独立音程ペアを検出できるよう `anchor` / `prevMidi` の2点追跡を導入。
2. `src/utils/pitchInput/polyPitchActiveSet.ts`
   - `PolyOnsetTracker` に `chordWindow` / `chordFromWide` を追加し、`chordAttack` 由来窓（86フレーム）と `wideChord` 由来窓（48フレーム）を分離（従来の 440ms 後リーク穴を解消）。`resetPolyOnsetTracker` でも初期化。
   - **単調安全・厳格非干渉設計**: `!chord`（和音窓外）のときは基準実装と完全に同一動作とし、単音・話し声・雑音への副作用をゼロ化。さらに `wideChord` 由来窓（`chordFromWide === true`）は倍音・残響ゴースト抑制専用とし、新規発火の確認短縮・閾値緩和・再打鍵を一切許可しない。
   - 和音アタック直後（`fresh` = `chordWindow >= 70`）は、CQT 局所ピークまたは低音倍音列（2・3倍音ピーク）に裏付けられた構成音に対して閾値緩和・確認短縮（`assist` / `stack`）を行い、構成音検出率・完全和音率・レイテンシを大幅に改善。
   - 昇順 MIDI ループによる同時発音時の上オクターブ未 `emitted` 問題（`shadow` 漏れ）を修正し、下オクターブゴースト・既発音の上オクターブ／第3倍音（12度上）ゴーストを抑制。ゴースト棄却時は必ず `confirmFrames[midi] = 0` をリセットして解除直後のバースト偽発火を防止。
   - 和音チェンジ時の共通音再打鍵（`chordRepeat`）を `chordAttack` 由来窓に限定して対応し、速いコードチェンジ追従を向上。
3. `src/utils/pitchInput/polyPitchPleaseWorkerEngine.ts`
   - `PolyPitchFrame` 型定義に上記オプショナルフィールドを追加。
4. `ios/Jazzify/Resources/pitchplease/engine/enhanced-detector.js`
   - `node scripts/copy-pitch-lab-vendor.mjs` により本番 TS ソースから再生成（Web と完全同一ロジック・パラメータ）。

### テスト・評価ハーネス
5. `src/utils/pitchInput/__tests__/polyPitchActiveSet.test.ts`
   - 和音構成音アシスト＋同時下オクターブ `shadow` 抑制、和音窓内の第3倍音（12度上）ゴースト抑制、和音共通音再打鍵＋`resetPolyOnsetTracker` 検証のユニットテスト 3件を追加（計 47件）。
6. `scripts/mono-pitch-eval/{fixtures.mjs,main.swift,recorded.mjs}`
   - 評価用の `export` 追加と、オフライン高感度回帰プローブ用の `#if ABOVE_UI5` 追加（アプリ通常ビルドは不変）。
7. `scripts/chord-eval/`（新規）
   - 調整用（dev）236件・検証用（held-out）238件の和音ベンチマーク（ルートレス、3〜5声ジャズコード、転回形、オープン／クローズ／ドロップ2／シェル、アルペジオ、ロール、弱音、部屋残響、速いコードチェンジ、単鍵／無音／ノイズ／話し声／雑踏対照）、採点テスト、`mono-guard.mjs`、Swift スピーカーゲート評価（`speaker.mjs`, `main.swift`）。

---

## 2. 和音認識の最終結果（Web = iOS イベント列完全一致）

すべての条件で `scripts/chord-eval/run.mjs --gate` および `scripts/chord-eval/speaker.mjs --gate` を **本番 Web TS と本番 iOS 同梱 JS の両方で** 通過（`Event parity` 違反 0）。

### 2.1 既存同時和音ベンチマーク（`scripts/mono-pitch-eval/poly.mjs`, UI3）

| 指標 | Baseline (Web = iOS) | Final (Web = iOS) | 変化 |
| --- | ---: | ---: | ---: |
| 構成音正解（8和音・29音） | 27 / 29 | **29 / 29** | **+2（100%）** |
| 余分（FP） | 9 | **0** | **-9（完全ゼロ）** |
| 完全一致和音（exact） | 2 / 8 | **8 / 8** | **+6（100%）** |
| 音別レイテンシ p50 / p95 | 70 / 180 ms | **60 / 100 ms** | **-10 / -80 ms** |

### 2.2 包括的和音ベンチマーク（無条件通過: Web = iOS 完全一致）

※ 検証用（`held-out`）は調整に一切使用せず、最終本番コードでのみゲート検証。

| スイート | 感度 | 構成音正解 (hits) | 早着 (<93.75ms) | 余分 (FP) | 全音揃い (complete) | 完全一致 (exact) | 遅延 p50 / p95 (ms) | 対照（単鍵 / 余分 / 偽和音） |
| --- | :---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **dev-local** (92和音+12対照) | UI3 | 338 → **403** / 537 (+65) | 248 → **310** (+62) | 146 → **98** (-48) | 39 → **63** / 128 (+24) | 14 → **38** / 128 (+24) | 75.8/230.7 → **73.1/212.7** | 8/8, FP 4→4, 偽和音 1→1 |
| **dev-local** | UI5 | 389 → **430** / 537 (+41) | 281 → **326** (+45) | 219 → **133** (-86) | 49 → **63** / 128 (+14) | 10 → **28** / 128 (+18) | 75.6/220.1 → **71.3/212.7** | 8/8, FP 4→4, 偽和音 2→2 |
| **dev-recorded** (106和音+26対照) | UI3 | 446 → **476** / 522 (+30) | 339 → **400** (+61) | 146 → **104** (-42) | 78 → **88** / 124 (+10) | 32 → **42** / 124 (+10) | 76.1/208.5 → **72.5/173.3** | 16/16, FP 166→166, 偽和音 52→52 |
| **dev-recorded** | UI5 | 461 → **481** / 522 (+20) | 372 → **414** (+42) | 319 → **204** (-115) | 87 → **91** / 124 (+4) | 13 → **25** / 124 (+12) | 73.4/180.1 → **70.7/168.5** | 16/16, FP 235→235, 偽和音 79→79 |
| **held-out-local** (92和音+12対照) | UI3 | 373 → **426** / 537 (+53) | 291 → **339** (+48) | 100 → **60** (-40) | 42 → **61** / 128 (+19) | 16 → **32** / 128 (+16) | 71.6/211.3 → **69.6/186.9** | 8/8, FP 3→3, 偽和音 2→2 |
| **held-out-local** | UI5 | 411 → **447** / 537 (+36) | 320 → **366** (+46) | 175 → **91** (-84) | 60 → **69** / 128 (+9) | 9 → **31** / 128 (+22) | 71.0/206.5 → **68.8/184.5** | 8/8, FP 4→4, 偽和音 4→4 |
| **held-out-recorded** (106和音+28対照) | UI3 | 480 → **503** / 522 (+23) | 405 → **437** (+32) | 153 → **115** (-38) | 97 → **107** / 124 (+10) | 39 → **49** / 124 (+10) | 70.0/176.9 → **66.1/147.5** | 16/16, FP 230→230, 偽和音 69→69 |
| **held-out-recorded** | UI5 | 494 → **504** / 522 (+10) | 435 → **453** (+18) | 366 → **214** (-152) | 106 → **107** / 124 (+1) | 8 → **25** / 124 (+17) | 68.3/146.2 → **63.7/137.3** | 16/16, FP 320→320, 偽和音 110→110 |

- **未見検証セット（held-out 合算）の成果**:
  - **UI3**: 構成音正解 `853 → 929 / 1059`（**+76**、検出率 80.5% → **87.7%**）、余分 `253 → 175`（**-78 / 31%削減**）、完全和音 `55 → 81 / 252`（**+26 / 1.47倍**）、対照悪化 **0件**。
  - **UI5**: 構成音正解 `905 → 951 / 1059`（**+46**、検出率 85.5% → **89.8%**）、余分 `541 → 305`（**-236 / 44%削減**）、完全和音 `17 → 56 / 252`（**+39 / 3.29倍**）、対照悪化 **0件**。

### 2.3 iOS スピーカーゲート通過時（`scripts/chord-eval/speaker.mjs --gate`: Swift `VoiceSpeakerInputGate` + `VoiceInputAudioPolicy`）

| スイート | 感度 | 構成音正解 (hits) | 早着 | 余分 (FP) | 全音揃い | 完全一致 (exact) | 遅延 p50 / p95 (ms) | 対照（単鍵 / 余分 / 偽和音） |
| --- | :---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **dev-local** | UI3 | 306 → **361** (+55) | 232 → **283** | 115 → **74** (-41) | 36 → **57** | 14 → **36** (+22) | 74.8/220.1 → **72.6/183.3** | 8/8, FP 1→1, 偽和音 1→1 |
| **dev-local** | UI5 | 355 → **388** (+33) | 264 → **300** | 183 → **105** (-78) | 47 → **56** | 11 → **29** (+18) | 73.6/217.4 → **70.1/206.9** | 8/8, FP 4→4, 偽和音 2→2 |
| **dev-recorded** | UI3 | 390 → **416** (+26) | 306 → **358** | 67 → **41** (-26) | 68 → **77** | 38 → **52** (+14) | 74.5/195.6 → **71.1/167.0** | 16/16, FP 89→89, 偽和音 18→18 |
| **dev-recorded** | UI5 | 413 → **433** (+20) | 335 → **376** | 174 → **79** (-95) | 74 → **79** | 14 → **39** (+25) | 72.8/173.3 → **69.8/165.1** | 16/16, FP 190→190, 偽和音 58→58 |
| **held-out-local** | UI3 | 338 → **381** (+43) | 270 → **315** | 66 → **46** (-20) | 38 → **52** | 18 → **30** (+12) | 70.9/206.0 → **69.0/176.9** | 8/8, FP 1→1, 偽和音 1→1 |
| **held-out-local** | UI5 | 375 → **408** (+33) | 300 → **342** | 149 → **73** (-76) | 51 → **59** | 8 → **27** (+19) | 69.6/206.0 → **67.5/184.4** | 8/8, FP 4→4, 偽和音 4→4 |
| **held-out-recorded** | UI3 | 418 → **436** (+18) | 357 → **387** | 67 → **48** (-19) | 82 → **88** | 43 → **54** (+11) | 69.3/166.2 → **65.2/126.2** | 16/16, FP 137→137, 偽和音 33→33 |
| **held-out-recorded** | UI5 | 436 → **446** (+10) | 393 → **410** | 213 → **96** (-117) | 89 → **90** | 10 → **35** (+25) | 66.1/132.4 → **62.5/121.6** | 16/16, FP 257→257, 偽和音 86→86 |

### 2.4 補助開発スイート（移調・和音後単音移行・追加対照）
- 移調・音量差・ロール幅 120件（`more other`）: UI3 正解 `+19`・余分 `-32`・完全 `+8`・p95 `-4.9ms`、UI5 正解 `+12`・余分 `-75`・完全 `+10`・p95 `-6.3ms`。
- 和音直後→160 BPM 単音16発・同音連打2組 24件（`more after`）: UI3 正解 `+1`・余分 `0`・完全 `+1`、UI5 正解 `+1`・余分 `0`・完全 `+2`（取りこぼし・余分増加なし）。
- 追加対照 134件（`extraset`: 単鍵・話し声・部屋音・stress）: UI3 `512/535`・余分 `412 vs 412`（完全非干渉）、UI5 `514/535`・余分 `591 vs 592`（-1改善）。`test-add-speech-clnsp325` 含め FAIL ゼロ。

---

## 3. 単音認識・高感度・旧ベンチマークのゼロ回帰確認（Web = iOS）

| 評価スイート | プラットフォーム | Baseline | Final | 判定 |
| --- | --- | --- | --- | :---: |
| PESTO 本番 Worker `core` (UI3) | Web = iOS | phrase 480/480 (min16, 連打60/60, FP0), ctrl 7/7 FP0 | **同値（ハッシュ一致）** | PASS |
| PESTO 本番 Worker `core` (UI5 / L12) | Web = iOS | phrase 480/480 (min16, 連打60/60, FP0), ctrl 7/7 FP0 | **同値（ハッシュ一致）** | PASS |
| PESTO 本番 Worker `supplement` (UI3) | Web = iOS | phrase 192/192 (min16, 連打24/24, FP0), ctrl 12/12 FP0 | **同値（ハッシュ一致）** | PASS |
| `mono-guard` 8スイート × UI3 / UI5 / probe14（計24組） | Web TS = Swift | phrase 計 1312/1312 (min16, 連打164/164, FP0), 弱音 7/16・16/16・16/16, 実録音対照 recorded/holdout/validation FP0, held-out FP9 | **全24組イベントハッシュ完全一致** | PASS |
| 旧 `benchmark-voice-input` `normal` (800音) | Web = iOS | 757/800 (詳細715, FP0) / gate 556/800 FP0 | **同値（`rowsSha256` 一致）** | PASS |
| 旧 `benchmark-voice-input` `stress` (98音) | Web = iOS | 74/98 (詳細63, FP2) / gate 20/98 FP0 | **同値（`rowsSha256` 一致）** | PASS |
| 旧 `benchmark-voice-input` `transfer` (320音) | Web = iOS | 294/320 (詳細270, FP1) / gate 217/320 FP1 | **同値（`rowsSha256` 一致）** | PASS |

---

## 4. テスト・静的検査結果

| チェック項目 | 実行コマンド | 結果 |
| --- | --- | --- |
| ESLint（全体） | `npm run lint` | **PASS**（0 errors, 0 warnings） |
| TypeScript（`src/` 全体） | `npx tsc --noEmit --incremental false` | **`src/` 0 errors**（※ 既存の `e2e/*.spec.ts` のみ worktree 共有 `node_modules` に `@playwright/test` 不在のため TS2307/TS7006 が発生。`src/` 変更範囲の型エラーは 0） |
| 未使用 export 検査 | `npx ts-prune` | **PASS**（変更ファイルに新規 unused export 0） |
| Vitest（全体） | `npx vitest run --config .build-derived/chord/vitest.config.ts` | **PASS**（376 ファイル / 2951 テスト全件合格） |
| 評価採点ユニットテスト | `node --test scripts/chord-eval/test-score.mjs scripts/mono-pitch-eval/test-score.mjs` | **PASS**（11 / 11 合格） |
| Swift 型検査 & XCTest | `bash scripts/mono-pitch-eval/test-swift.sh` | **PASS**（iOS Simulator SDK 型検査合格 + macOS XCTest **69 / 69** 合格） |
| `xcodebuild` フルアプリビルド／実機テスト | 未実行 | サンドボックス環境はオフライン（SPM 解決不可）かつ空き容量制約（約 21 GiB）があるため、`test-swift.sh` での Simulator SDK 型検査および macOS XCTest で代替検証済み。ホスト側での実行を推奨。 |

---

## 5. パフォーマンス影響

- **新規 per-frame（rAF / Update / Tick）ループ**: なし。既存の音声推論ホップ（256 samples / 22.05 kHz ≒ 11.6 ms 周期）内のみで動作。
- **新規タイマー / ポーリング**: なし。
- **高頻度 React state 更新**: なし（Worker / WKWebView 内の非 UI パイプラインのみ）。
- **ホットパス内のヒープ割り当て**: なし。既存の CQT 4ホップリングバッファ `spectra`（`Float64Array(4 * 309)`）を再利用し、`prevProbs`（`Float32Array(88)`）を初期化時に1回だけ確保。MIDI 特徴は 32bit ビットマスク（`peakMaskLo/Hi` 等）で受け渡し。追加 FFT なし。
- **キャッシュ・イベント・ダーティフラグ最適化**: `outputProminence >= 18 && peakDb >= -72` のゲートと確率下限（`< 0.31` スキップ）により無音・低信号時は O(1) で早期リターン。和音状態は `chordWindow` / `chordFromWide` のスカラー状態遷移のみで管理。

---

## 6. 残る注意点とホスト側・実機で確認が必要な点

1. **実機マイク・実スピーカー環境での検証**:
   - 本評価は高品質サンプル・実録単音合成・実録部屋ノイズ／話し声のオフライン再生および Swift スピーカーゲート（`VoiceSpeakerInputGate` / `VoiceInputAudioPolicy`）のオフライン再現に基づく。実機 iPhone / iPad・PC マイクの AGC・エコーキャンセラ・室内音響・スピーカー回り込み（BGM 再生中）での体感をホスト側で確認すること。
   - 特に、**非常に弱い打鍵（pp）での和音アタック**は `riseDb >= 6`・`outputProminence >= 28` で抑えられる場合がある（その場合も基準動作と同等にフォールバックし後退はしない）。実機で弱打鍵の反応を確認すること。
2. **Xcode フルビルド & ネイティブ ORT テスト**:
   - ホスト側で `xcodebuild -project ios/Jazzify.xcodeproj -scheme Jazzify -configuration Debug -destination 'generic/platform=iOS' build`（および `JazzifyPesto` スキームのネイティブ ORT テスト）を実行し、`ios/Package.resolved` が変更されていないことを確認すること（必要時は `ios/ensure-package-resolved.sh`）。
3. **残る既知の限界**:
   - 極端な低音域の密集和音（例: `felt-dry-Fm11`, `low-Ebmaj7`）や強い残響下のギター 6弦和音では、ベースモデル（PitchPlease piano WASM）自体の確率出力が遅い／低い音が依然として 250ms 窓に間に合わないケースが残る。モデル再学習なしで到達できる後処理の改善としては、非和音対照ゼロ回帰を保ちつつ未見 held-out で完全和音率 1.5〜3.3倍・FP 31〜44%削減を達成している。
4. **未コミット作業ツリーと `.build-derived/`**:
   - 指示に従い `git commit` / `git push` は行っていない。`scripts/chord-eval/` と `CHORD_IMPROVE_PROGRESS.md`・`CHORD_IMPROVE_REPORT.md` は作業ツリーに未追跡ファイルとして配置済み。一時成果物はすべて `.build-derived/` に格納済み（`node_modules` 未変更）。
