# ファンタジーステージ新規セットアップ手順書

ファンタジーモードに新しいステージ（phrases等）を追加する際の手順をまとめたドキュメント。

---

## 目次

1. [ファイルの準備](#1-ファイルの準備)
2. [管理画面でBGMアップロード（R2 + カウントイン付与）](#2-管理画面でbgmアップロードr2--カウントイン付与)
   - [2.1 II-V-I レッスンコース: BGM 一括アップロード（CLI）](#21-ii-v-i-レッスンコース-bgm-一括アップロードcli)
   - [2.2 II-V-I: カウントインと音源・楽譜の同期](#22-ii-v-i-カウントインと音源楽譜の同期)
3. [ステージのDB設定（マイグレーション）](#3-ステージのdb設定マイグレーション)
4. [MusicXMLのSupabase一括格納](#4-musicxmlのsupabase一括格納)
5. [ステージとBGMの紐付け](#5-ステージとbgmの紐付け)
6. [結合モード（timing_combining）の設定](#6-結合モードtiming_combiningの設定)

---

## 1. ファイルの準備

### 必要なファイル

| ファイル種別 | 形式 | 用途 |
|---|---|---|
| 音源（MP3） | `.mp3` | BGM再生用。R2にアップロードする |
| 楽譜（MusicXML） | `.musicxml` | OSMD楽譜表示 + コード進行データ抽出用。SupabaseのDBに格納 |

### ファイル命名規則

```
phrase {番号} countin{カウントイン小節数} {小節数}bars {BPM}BPM [pickup].{拡張子}
```

**例:**
- `phrase 1 countin1 4bars 140BPM.mp3` — カウントイン1小節、4小節、140BPM
- `phrase 15 countin0 4bars 140BPM pickup.mp3` — カウントインなし、ピックアップ（弱起）あり
- `phrase 16 countin1 8bars 140BPM.mp3` — カウントイン1小節、8小節

### ファイル名から読み取る設定値

| ファイル名の要素 | DB カラム | 備考 |
|---|---|---|
| `countin{N}` | `count_in_measures` | カウントイン小節数。`0`の場合は含まれない |
| `{N}bars` | `measure_count` | 楽曲の小節数（カウントイン除く） |
| `{N}BPM` | `bpm` | テンポ |
| `pickup` | `is_auftakt = true` | 弱起。ループ時にピックアップ小節を除外 |

---

## 2. 管理画面でBGMアップロード（R2 + カウントイン付与）

### 前提条件

- Netlify Functions 用の環境変数（本番は Netlify 環境変数、ローカルで Functions を動かす場合は `.env` 等）にサーバー専用の Cloudflare R2 認証情報が設定されていること（`VITE_` プレフィックスは絶対に付けない）

```
R2_ACCOUNT_ID=xxx
R2_ACCESS_KEY_ID=xxx
R2_SECRET_ACCESS_KEY=xxx
R2_BUCKET_NAME=jazzify-assets
R2_PUBLIC_URL=https://jazzify-cdn.com
VITE_R2_PUBLIC_URL=https://jazzify-cdn.com
```

### 手順

1. **管理画面にアクセス**: ブラウザで `/admin` にアクセス
2. **「ファンタジーBGM管理」セクション** を開く（`FantasyBgmManager`）
3. **各フィールドを入力**:
   - **名称**: `phrase 1 BGM` のようにわかりやすい名前
   - **BPM**: ファイル名から読み取った値（例: `140`）
   - **拍子**: `4`（4/4拍子）
   - **小節数**: ファイル名から読み取った値（例: `4` or `8`）
   - **カウントイン小節数**: ファイル名から読み取った値（例: `1`）
4. **MP3ファイルを選択**
5. **オプション設定**:
   - **「MP3に変換」**: WAV/OGGの場合はON
   - **「カウント追加」**: カウントイン音声が未付与の場合はON（BPM入力必須）
     - 拍数を指定可能（デフォルト: 4拍）
6. **「アップロード」ボタン** をクリック

### カウントイン自動付与の仕組み

管理画面の「カウント追加」チェックにより、以下の処理が自動実行される:

1. ブラウザ上で音声をデコード（`decodeAudioFile`）
2. BPMから4拍分のクリック音を生成（`generateCountInAudio` — 600Hz、減衰エンベロープ付き）
3. 元の音声の先頭にクリック音を結合（`prependCountInToAudio`）
4. MP3にエンコード（`encodeToMp3` — 192kbps）
5. R2にアップロード（`uploadFantasyBgm` — パス: `fantasy-bgm/{bgmId}.mp3`）
6. `fantasy_bgm_assets` テーブルに `mp3_url` と `r2_key` を記録

### ピックアップ（弱起）の場合

- **カウント追加は不要**（`countin0` = カウントインなし）
- ステージ設定で `is_auftakt = true` にすることで、2回目以降のループでピックアップ小節のノーツが除外される

### 2.1 II-V-I レッスンコース: BGM 一括アップロード（CLI）

12 調 × 10 セグメント（計 120 本）の MP3 を、DB の `bgm_url` と同じキー名で R2 に置く場合は **スクリプト**を使う（管理画面から 120 回アップロードする必要がない）。

| 項目 | 内容 |
|---|---|
| スクリプト | リポジトリルートで `node scripts/upload-ii-v-i-mp3-to-r2.mjs` |
| 音源元 | `public/II-V-I_1-50/II-V-I_{範囲}_{キーsuffix}.mp3` |
| R2 キー | `fantasy-bgm/ii-v-i-{範囲}-{slug}.mp3`（例: `ii-v-i-1-5-c.mp3`） |
| 公開 URL 例 | `https://jazzify-cdn.com/fantasy-bgm/ii-v-i-1-5-c.mp3`（CDN は `VITE_R2_PUBLIC_URL` に合わせる） |

**前提（Node.js）**

- **18 以上**が必要。未導入なら macOS では `brew install node`、または [nodejs.org](https://nodejs.org/) の LTS を入れる。
- **nvm** / **fnm** 利用時はルートで `nvm install` / `fnm install`（`.nvmrc` と `.node-version` は Node **20** を想定）。
- `npm install` 後に `npm run verify:node` で最低バージョンを確認できる。

**認証（推奨: Wrangler）**

1. `env.r2.example` を参考に、プロジェクトルートに **`.env.r2` または `env.r2`**（`.gitignore` 済み）を置き、少なくとも次を設定する:
   - `CF_ACCOUNT_ID` … Cloudflare アカウント ID（Wrangler の `CLOUDFLARE_ACCOUNT_ID` に渡る）
   - `R2_BUCKET` … バケット名（未設定時はスクリプト既定 `jazzify-assets`）
2. ルートに **`wrangler.toml`** がある（R2 CLI 用の最小設定）。手動 put 時は次で `.env.r2` / `env.r2` のアカウント ID を自動注入できる:  
   `npm run wrangler:r2 -- r2 object put jazzify-assets/キー -f ./ローカル.mp3 --content-type audio/mpeg`
3. 一度だけ: `npx wrangler login`（ブラウザで OAuth）
4. `npm install`（`devDependencies` の `wrangler` で CLI を解決。Windows では `node` 直起動で **npx ENOENT** を避ける）
5. `node scripts/upload-ii-v-i-mp3-to-r2.mjs`  
   - 確認のみ: `--dry-run`  
   - **S3 互換 API トークン**で上げる場合: `--s3`（`.env.r2` または `env.r2` の `CF_ACCESS_KEY` / `CF_SECRET_KEY` が必要）  
   - R2 API が **500** を返すことがある（一時障害）。スクリプトは **自動リトライ**（既定 4 回、`II_V_I_UPLOAD_RETRIES` で変更、`--no-retry` でオフ）。欠けた分だけ **同じコマンドを再実行**しても上書きでよい

**キーローテーション（R2 API トークン）**

- Cloudflare ダッシュボードで新トークン発行 → 古いトークンを失効 → `.env.r2` または `env.r2` の `CF_ACCESS_KEY` / `CF_SECRET_KEY` を差し替え（`--s3` 利用時のみ。Wrangler ログイン方式では未使用）
- 管理画面からのブラウザアップロード用は Netlify のサーバー専用環境変数 `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` も同様に差し替える（`VITE_CLOUDFLARE_*` は使用しない）

コース全体（DB・マイグレーション・`order_index` の注意など）は [II_V_I_LESSON_COURSE_SETUP.md](./II_V_I_LESSON_COURSE_SETUP.md) を参照。

### 2.1a 開発者用 chord_voicing テスト用クリック MP3（R2）

`supabase/migrations/*developer_course_chord_voicing*` の `audio_url` と一致するキーで R2 に置く。

| 項目 | 内容 |
|---|---|
| 生成 | `node scripts/build-dev-chord-voicing-click-mp3.mjs` → `public/fantasy-bgm/ear-training-dev-chord-voicing-phrase-01.mp3` 等 |
| R2 アップロード | `node scripts/upload-dev-chord-voicing-mp3-to-r2.mjs`（`--dry-run` / `--s3` / `--dir` は `upload-ii-v-i-mp3-to-r2.mjs` と同様の意味） |
| CDN パージ（上書き後） | 同スクリプトに `--purge-cdn`、またはアップロードをスキップして `--purge-only`。要 `CF_ZONE_ID` と `CF_API_TOKEN`（`env.r2.example` 参照） |

### 2.2 II-V-I: カウントインと音源・楽譜の同期

`progression_timing` で `fantasy_stages.count_in_measures = 1` のとき、**BGMManager**（`src/utils/BGMManager.ts`）は次の前提で時間を合わせます。

| 概念 | 意味 |
|---|---|
| **生の再生位置 0 秒** | カウントイン区間の**開始**（メトロノーム・無音など） |
| **`loopBegin` 秒**（= `count_in_measures × (60/BPM) × 拍子`） | 楽譜の **M1・拍1**＝ゲーム内「音楽時間 0」 |
| **楽譜・ノーツ** | MusicXML の小節 1 からが演奏。カウントイン用の空小節は XML に無くてよい（正規化後に M1 が 0 秒に一致） |

そのため **バッキング MP3 がいきなり本編（M1）から始まっている**と、`count_in_measures = 1` のままでは **約 1 小節分**、音とノーツ／楽譜がズレます。

**対処（推奨）:**

1. **音源の先頭に、DB と同じ長さのカウントイン区間を付ける**（無音でも可）。長さは `1 小節 = (60/BPM) × time_signature` 秒（例: BPM 160・4/4 なら **1.5 秒**）。
2. リポジトリ付属スクリプトで一括処理する場合:  
   `node scripts/prepend-count-in-to-ii-v-i-mp3.mjs --dry-run` で対象確認 →  
   **バックアップを取ったうえで** `node scripts/prepend-count-in-to-ii-v-i-mp3.mjs --in-place`  
   （`ffmpeg` が PATH に必要。各ファイルに `.bak` が残る）
3. 上書き後、従来どおり [2.1](#21-ii-v-i-レッスンコース-bgm-一括アップロードcli) の手順で R2 に再アップロードする。

**代替（音源を触らない場合）:** DB の `count_in_measures` を **0** にし、ゲーム側のカウントイン期待を外す。ただし「演奏開始前の 1 小節分の猶予」は音源側に無いので、体験は先頭付与の場合と異なる。

**クリック音が欲しい場合:** 管理画面の「カウント追加」（[上記「カウントイン自動付与」](#カウントイン自動付与の仕組み)）や DAW で先頭にクリックを付けてから R2 にアップロードする。

---

## 3. ステージのDB設定（マイグレーション）

### マイグレーションの作成

Supabase MCP の `apply_migration` または `supabase/migrations/` フォルダに SQL ファイルを作成。

### 例: progression_timing ステージの INSERT

```sql
INSERT INTO fantasy_stages (
  stage_number, name, description,
  mode, stage_tier, bpm, time_signature,
  measure_count, count_in_measures, is_auftakt,
  max_hp, enemy_gauge_seconds, enemy_count,
  enemy_hp, min_damage, max_damage,
  allowed_chords, chord_progression, show_guide
) VALUES (
  '1-1', '炎のプレリュード', 'ランク1 ステージ1',
  'progression_timing', 'phrases', 140, 4,
  4, 1, false,
  100, 30, 3,
  50, 10, 20,
  '{}', '{}', true
);
```

### ステージモード一覧

| モード | 説明 |
|---|---|
| `progression_timing` | 個別のフレーズステージ。楽譜表示 + コード進行タイミング判定 |
| `timing_combining` | 複数の子ステージを結合して順次演奏する |

### 重要な設定値

| カラム | 型 | 説明 |
|---|---|---|
| `stage_number` | text | `'1-1'` 〜 `'3-10'` 形式 |
| `stage_tier` | text | `'basic'`, `'advanced'`, `'phrases'` 等 |
| `mode` | text | ステージモード |
| `bpm` | integer | テンポ |
| `time_signature` | integer | 拍子（4 = 4/4拍子） |
| `measure_count` | integer | 小節数（カウントインを除く演奏部分） |
| `count_in_measures` | integer | カウントイン小節数 |
| `is_auftakt` | boolean | ピックアップ（弱起）の有無 |
| `music_xml` | text | MusicXMLの全文テキスト |
| `chord_progression_data` | jsonb | コード進行データ（MusicXMLから自動抽出も可） |
| `bgm_url` | text | R2上のMP3 URL |
| `combined_stage_ids` | jsonb | timing_combining用：子ステージIDの配列 |
| `combined_section_repeats` | jsonb | timing_combining用：各セクションのリピート回数 |

---

## 4. MusicXMLのSupabase一括格納

MusicXMLファイルは大きい（10KB〜40KB/件）ため、MCPの `execute_sql` ではパラメータサイズ制限に引っかかる場合がある。以下の手順で一括格納する。

### 手順

#### Step 1: 一時的な SECURITY DEFINER 関数を作成

Supabase MCP の `execute_sql` で以下を実行:

```sql
CREATE OR REPLACE FUNCTION public.admin_update_music_xml(
  p_stage_tier text,
  p_stage_number text,
  p_xml text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE fantasy_stages
  SET music_xml = p_xml
  WHERE stage_tier = p_stage_tier AND stage_number = p_stage_number;
END;
$$;
```

> **SECURITY DEFINER** により、anon key で呼び出しても RLS をバイパスして更新できる。

#### Step 2: Node.js スクリプトで一括更新

`scripts/upload-musicxml-via-api.mjs` を作成して実行:

```javascript
import fs from 'fs';
import path from 'path';

const SUPABASE_URL = 'https://your-project.supabase.co';
const SUPABASE_ANON_KEY = 'your-anon-key';
const PUBLIC_DIR = './public';
const STAGE_TIER = 'phrases';

// ステージ番号 → フレーズ番号のマッピング
const STAGE_MAP = {
  '1-1': 1, '1-2': 2, '1-3': 3, /* ... */
};

function findMusicXmlFile(phraseNum) {
  const files = fs.readdirSync(PUBLIC_DIR);
  const regex = new RegExp(`^phrase ${phraseNum}[\\s\\S]*\\.musicxml$`, 'i');
  const match = files.find(f => regex.test(f));
  if (!match) throw new Error(`MusicXML not found for phrase ${phraseNum}`);
  return path.join(PUBLIC_DIR, match);
}

async function updateStage(stageNumber, xmlContent) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/admin_update_music_xml`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
    },
    body: JSON.stringify({
      p_stage_tier: STAGE_TIER,
      p_stage_number: stageNumber,
      p_xml: xmlContent,
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`HTTP ${res.status}: ${text}`);
  }
}

async function main() {
  for (const [stageNum, phraseNum] of Object.entries(STAGE_MAP)) {
    const filePath = findMusicXmlFile(phraseNum);
    const xml = fs.readFileSync(filePath, 'utf-8');
    await updateStage(stageNum, xml);
    console.log(`✓ ${stageNum} (phrase ${phraseNum})`);
  }
  console.log('完了');
}

main().catch(console.error);
```

実行:
```bash
node scripts/upload-musicxml-via-api.mjs
```

#### Step 3: 一時関数を削除

Supabase MCP の `execute_sql` で以下を実行:

```sql
DROP FUNCTION IF EXISTS public.admin_update_music_xml(text, text, text);
```

#### Step 4: 確認

```sql
SELECT stage_number,
  CASE WHEN music_xml IS NOT NULL THEN length(music_xml) ELSE 0 END as xml_length
FROM fantasy_stages
WHERE stage_tier = 'phrases'
ORDER BY stage_number;
```

### なぜこのアプローチが必要か

| 方法 | 問題点 |
|---|---|
| MCP `execute_sql` で直接UPDATE | パラメータサイズ制限（100KB）でMusicXMLが入りきらない場合がある |
| Supabase CLI `db execute` | CLI バージョンによっては未対応。`--linked` フラグが使えない |
| REST API で直接UPDATE | RLS ポリシーにより anon key では更新不可 |
| **SECURITY DEFINER + REST API RPC** | **RLSバイパス可能、サイズ制限なし、anon keyで実行可能** |

---

## 5. ステージとBGMの紐付け

BGMアップロード後、管理画面の「ステージ管理」で各ステージに `bgm_url` を設定する。

### 管理画面での設定

1. `/admin` → 「ファンタジーステージ管理」（`FantasyStageManager`）
2. 対象ステージを選択して編集
3. **「BGMアセットから選択」** プルダウンでアップロードしたBGMを選択
   - BPM、拍子、小節数、カウントイン小節数が自動入力される
4. または **「BGM URL（直接入力）」** フィールドにR2のURLを直接貼り付け
5. 保存

### R2上のファイルパス構造

```
fantasy-bgm/{bgmId}.mp3
```

公開URL: `https://{CDN_DOMAIN}/fantasy-bgm/{bgmId}.mp3`

---

## 6. 結合モード（timing_combining）の設定

ランクごとの最終ステージ（例: 1-10, 2-10, 3-10）は `timing_combining` モードで、ランク内の全ステージを結合して順次演奏する。

### DB設定例

```sql
UPDATE fantasy_stages
SET
  combined_stage_ids = '["id-of-1-1", "id-of-1-2", ..., "id-of-1-9"]'::jsonb,
  combined_section_repeats = '[2, 2, 2, 2, 2, 2, 2, 1, 1]'::jsonb
WHERE stage_number = '1-10' AND stage_tier = 'phrases';
```

### リピート回数の決定ルール

| 子ステージの小節数 | リピート回数 |
|---|---|
| 4小節 | **2回**（計8小節相当） |
| 8小節 | **1回** |

### 結合モードの動作

1. 子ステージのノーツを順番にロード
2. 各セクションを `combined_section_repeats` で指定された回数繰り返す
3. 2回目以降のリピートではカウントイン小節のノーツを除外
4. 全セクションを連結して1つの楽曲として再生

---

## 全体フロー図

```
[MP3/MusicXMLファイルを準備]
        │
        ├── MP3 ──→ [管理画面: FantasyBgmManager] または [CLI: upload-ii-v-i-mp3-to-r2.mjs]
        │              ├── カウントイン自動付与（オプション・管理画面のみ）
        │              ├── MP3変換（オプション）
        │              └── R2にアップロード → bgm_url を取得
        │
        ├── MusicXML ──→ [SECURITY DEFINER関数 + Node.jsスクリプト]
        │                   └── Supabase REST API 経由で music_xml カラムに一括格納
        │
        └── ステージ設定 ──→ [マイグレーションSQL or 管理画面]
                              ├── ステージメタデータ（BPM, 小節数, モード等）
                              ├── bgm_url を紐付け
                              └── timing_combining の結合設定
```

---

## 環境変数一覧

| 変数名 | 用途 |
|---|---|
| `VITE_SUPABASE_URL` | Supabase API エンドポイント |
| `VITE_SUPABASE_ANON_KEY` | Supabase anon key（公開用） |
| `R2_ACCOUNT_ID` | Cloudflare R2 アカウントID（Netlify Functions サーバー専用・公開禁止） |
| `R2_ACCESS_KEY_ID` | R2 アクセスキー（Netlify Functions サーバー専用・公開禁止） |
| `R2_SECRET_ACCESS_KEY` | R2 シークレットキー（Netlify Functions サーバー専用・公開禁止） |
| `R2_BUCKET_NAME` | R2 バケット名（既定: `jazzify-assets`、Netlify Functions 用） |
| `R2_PUBLIC_URL` | R2 公開URL（既定: `https://jazzify-cdn.com`、Netlify Functions 用） |
| `VITE_R2_PUBLIC_URL` | R2 公開URL（CDN・非シークレット） |
| `.env.r2` または `env.r2` の `CF_ACCOUNT_ID` | II-V-I BGM 一括アップロード（Wrangler）用。Git に含めない |
| 同上の `CF_ACCESS_KEY` / `CF_SECRET_KEY` | 一括アップロード `--s3` モード用（キーローテーション時に更新） |

---

## 注意事項

- **SECURITY DEFINER 関数は作業後に必ず削除する**（セキュリティリスク）
- MusicXMLファイルは DB 格納後 `public/` から削除してよい（バックアップを別途保持）
- Supabase 無料枠: ストレージ 500MB、月間通信 5GB。MusicXMLはテキストデータなので十分余裕あり
- R2 への通常アップロードは管理画面（ブラウザ）経由。大量ファイル（例: II-V-I 120 本）は `scripts/upload-ii-v-i-mp3-to-r2.mjs`（[2.1](#21-ii-v-i-レッスンコース-bgm-一括アップロードcli)）
- カウントイン付与はブラウザ上の Web Audio API で処理されるため、ローカル環境での実行が必要
