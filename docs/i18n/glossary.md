# Jazzify 多言語翻訳用語集・品質ガイドライン（Glossary）

8言語（`ja`, `en`, `de`, `fr`, `ko`, `zh-Hant`, `it`, `es`）の UI・LP・DB コンテンツ・ブログ・メール翻訳で一貫性を保つためのルールです。

## 1. 翻訳しない固定表記（Do Not Translate）

| カテゴリ | 固定表記ルール | NG 例 |
| :--- | :--- | :--- |
| コードネーム・コード進行 | 英語式表記に固定（`Cmaj7`, `Dm7`, `G7`, `Bm7b5`, `F#m7`, `II-V-I`, `ii-V-I`） | ドイツ式 `H`/`Hm7b5`、仏伊式 `Do`/`Ré`/`Sol`/`Si bémol` |
| 音名記号 | `C, C#, Db, D, D#, Eb, E, F, F#, Gb, G, G#, Ab, A, A#, Bb, B` | `H`, `Cis`, `Des`, `Ut`, `Mi♭` |
| ブランド・固有名称 | `Jazzify`, `App Store`, `Apple EarPods (USB-C)`, `ZOOM AMS-22`, `Stripe`, `Discord` | 音訳や勝手な意訳 |
| 技術・音楽略語 | `MIDI`, `USB-C`, `BPM`, `OS`, `FAQ`, `PDF`, `AI`, `WEB` | 不要な表記揺れ |
| 変数プレースホルダ | `{{count}}`, `{{name}}`, `{{remaining}}`, `{{message}}` | 変数名の翻訳・削除・括弧崩れ |

## 2. 言語別トーン・UI 長制約

| ロケール | トーン・敬体方針 | 英語比の目安文字長 | 注意事項 |
| :--- | :--- | :--- | :--- |
| `ja` | 丁寧語（です・ます）。ゲームの短ラベルは体言止め | 基準 | 既存表現を正本とする |
| `en` | 親しみやすく簡潔（imperative / you） | 基準（100%） | 翻訳の主要ソース（未翻訳言語のフォールバック先） |
| `de` | 親しみやすい `du`（法的ページのみ丁寧な `Sie`） | 125〜135% | 複合名詞が長くなりやすいためボタン・HUD 幅に注意。`B`/`H` 混同厳禁 |
| `fr` | 丁寧かつ親しみやすい `vous` | 115〜130% | `« ... »`、`:` `!` `?` 前の改行なしスペースに配慮。コード名は `Do/Ré` にしない |
| `ko` | 丁寧体（해요체）。短いボタンは簡潔な名詞形 | 80〜100% | サブセットフォント（`noto-sans-kr`）は LP のみ配信 |
| `zh-Hant` | 台湾・香港で自然な繁体字（繁體中文） | 60〜85% | 簡体字の混入禁止。Stripe Checkout の `locale` は `zh-TW` |
| `it` | 親しみやすい `tu`（法的ページは `Lei` / 中立表現） | 115〜125% | コード名は `Do/Re/Mi` にしない |
| `es` | 中南米・スペイン両対応の中立スペイン語（`tú` / 丁寧で明快） | 115〜125% | 中南米の Web 決済非対応国では App Store（iOS）誘導文言を優先表示 |

## 3. 音楽用語の統一（例）

| 概念 | `en` | `de` | `fr` | `ko` | `zh-Hant` | `it` | `es` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Voicing | Voicing | Voicing | Voicing | 보이싱 | 聲位配置 / Voicing | Voicing | Voicing |
| Ear training | Ear training | Gehörbildung | Formation auditive | 청음 훈련 | 聽力訓練 | Ear training | Entrenamiento auditivo |
| Shell voicing | Shell voicing | Shell-Voicing | Shell voicing | 셸 보이싱 | Shell voicing | Shell voicing | Shell voicing |
| Backing track | Backing track | Backing-Track | Piste d'accompagnement | 백킹 트랙 | 伴奏音軌 | Traccia di accompagnamento | Pista de acompañamiento |
| Chord progression | Chord progression | Akkordfolge | Progression d'accords | 코드 진행 | 和弦進行 | Progressione di accordi | Progresión de acordes |

## 4. 検証コマンド

翻訳 JSON・HTML・sitemap を更新した後は必ず以下を実行してください。

```bash
npm run verify:i18n
```
