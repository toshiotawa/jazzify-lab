---
name: audio-sync
description: >-
  Synchronizes audio playback positions between two video or audio recordings
  (e.g., camera mic vs. quiet iPad/screen recording) using a two-stage pipeline:
  active-segment extraction, frequency-normalized STFT onset-flux coarse search,
  and 48kHz band-limited PHAT-beta + envelope fine alignment. Also detects
  jump-cuts (per-segment offsets) and clock drift (ppm). Use when the user asks
  to 音声位置同期, 音声再生位置同期, 動画同士の音声同期, カメラとiPadの同期,
  オフセット算出, GCC-PHATがうまくいかない, or multi-cam audio alignment.
---

# Audio Playback Position Sync (`audio-sync`)

カメラ動画と iPad 画面収録／別マイク録音など、**音量差・SN比差・EQ差・無音区間・途中カット**がある2つの動画・音声の再生位置をサブミリ秒精度で同期するワークフロー。

専用スクリプト: [scripts/sync-audio-offset.py](file:///Users/apple/Documents/jazzify-lab/scripts/sync-audio-offset.py)

## なぜ通常の GCC-PHAT で失敗するか

1. **無音区間が多い（画面収録等）**: 90%以上が無音（-240 dBFS）の場合、全編一括相関はノイズに埋もれる。
2. **スピーカー／マイクのEQ差**: ライン音声は低域（<300Hz）主体でも、小型スピーカー経由のカメラマイクは中高域（400–4kHz）しか拾わない。
3. **$\beta=1.0$ の完全白色化（素の GCC-PHAT）**: AAC 高域カット帯域や低SNR帯域の位相ノイズを増幅して破綻する。
4. **途中カット・複数クリップ**: カメラ側がジャンプカット編集済みだと単一オフセットは原理的に存在せず、区間別オフセットが必要になる。

## 前提環境

- `ffmpeg` / `ffprobe`
- Python 3 + `numpy` + `scipy`（リポジトリ内では `./音源作成/.venv/bin/python` が利用可能）
- Google Drive URL が渡された場合は `gdrive` プラグイン CLI（`gdrive readonly info` / `gdrive readonly download`）で取得する。**6GB超の動画より、音声のみファイル（`.mp3` / `.m4a` / `.wav`）があればそちらを優先**してダウンロード時間とディスク容量を節約する。

## 手順

### 1. 素材の準備（Google Drive の場合）

作業用ディレクトリを `/tmp/video_sync` に作成し、対象ファイルを取得する（空き容量を `df -h /tmp` で事前確認）。

```bash
mkdir -p /tmp/video_sync
gdrive readonly info <FILE_ID>
gdrive readonly download <FILE_ID> --out /tmp/video_sync/ref.mp4
```

### 2. 同期オフセットの自動算出

`ref` に基準側（カメラ等）、`target` に合わせる側（iPad・別録音等）を指定して実行する。

```bash
./音源作成/.venv/bin/python scripts/sync-audio-offset.py \
  <REF_PATH> <TARGET_PATH> \
  --check-pts-gaps \
  --json /tmp/video_sync/sync_report.json
```

#### 主なオプション

| オプション | デフォルト | 用途 |
|---|---|---|
| `--band LO HI` | `400 4000` | 精密同期（48kHz PHAT-$\beta$・エンベロープ）の通過帯域 (Hz)。低音楽器のみなら `150 2500` 等へ調整 |
| `--coarse-band LO HI` | `200 5000` | 粗同期（16kHz オンセットフラックス）の帯域 (Hz) |
| `--beta` | `0.5` | PHAT-$\beta$ 指数（`0.5–0.7` が低SNRに強い。`1.0` は通常の GCC-PHAT、`0.0` は生相互相関） |
| `--silence-db` | `-75` | target 側の無音判定閾値 (dBFS)。環境音がある別マイク録音なら `-50` 程度に上げる |
| `--min-z` | `12.0` | 48kHz PHAT-$\beta$ の最小 Z-score |
| `--max-env-diff-ms` | `15.0` | PHAT-$\beta$ とエンベロープ相関の許容乖離 (ms)。`PHAT-Z < 30` かつ乖離が大きい偽陽性を除外（`0` で無効） |
| `--align-first-pts` | オフ | `ffmpeg` で `aresample=async=1:first_pts=0` を掛けて映像 PTS=0 基準にパディングしてから算出 |
| `--verify-mix OUT.wav` | なし | 最有力アンカー付近で左=Ref / 右=Target のステレオ確認音声を書き出す |
| `--json OUT.json` | なし | 構造化JSONレポートを出力 |

### 3. 出力の読み方と判定

- **オフセット定義**: `offset = ref_time - target_time`
  - 負値（例: `-225.012s`）なら `target` の方が先に開始している（`target` の `225.012s` が `ref` の `0.000s` に相当）。
  - 正値（例: `+10.500s`）なら `ref` の方が先に開始している。
- **信頼性の目安**:
  - `PHAT-Z >= 25` かつ `|EnvDiff| <= 2ms`（または `Body: OK`）であればサブミリ秒精度で確実な同期点。
- **タイムライン診断 (`Diagnosis`)**:
  - `continuous`: 全アンカーのオフセット差が `0.5s` 未満。単一オフセット＋クロックドリフト（ppm / ms per hour）を採用。
  - `jump_cuts`: オフセットが `0.5s` 以上ジャンプしている箇所がある。`DeltaPrev` が各区間間のカット量（短縮量）を示すため、区間ごとに分割配置するか、カット前の元素材で同期する。
- **PTS補正の確認**:
  - `PTS note` に `ref_start - tgt_start` の差分が表示される。映像基準で1フレーム未満まで厳密に合わせたい場合は `--align-first-pts` を付けて再実行するか、この差分を加味する。

### 4. 一時ファイルのクリーンアップ

Google Drive から `/tmp/video_sync/` へダウンロードした動画・音声はサイズが大きいため、同期結果の報告後（または不要になった時点）に削除してディスクを解放する。

```bash
rm -rf /tmp/video_sync
```
