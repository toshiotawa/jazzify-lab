# 翻訳担当エージェント向け引き継ぎガイド（Step 2 `de` パイロット / Step 3 横展開）

パイプライン整備は完了しています。新規言語（例：`de`）を投入する際は以下の4ストリームを並列で進められます。

## 1. ブログ全102記事（`de.jazzify.jp/blog/`）
```bash
# 1) 英語102記事からリンク・UTM・frontmatter 変換済みの雛形を生成
npm run prepare:blog:i18n -- --locale=de
# 2) en-blog/src/data/blog-i18n/de/*.md の本文・title・description・TOC・alt を翻訳
#    （※ CTA href / data-blog-cta / 内部リンクURL / slug / category / コード記号は変更しない）
# 3) 検証 & ビルド
npm run verify:blog:i18n -- --locale=de
npm run build:blog:i18n -- --locale=de
npm run verify:blog:i18n -- --locale=de --check-dist
```

## 2. DB コンテンツ（32テーブル）
```bash
# 1) SUPABASE_URL と SUPABASE_SERVICE_ROLE_KEY を設定して ja/en 原文をエクスポート
npm run export:db-i18n -- --locale=de
# 2) i18n-work/db/de/<table>.json の `translations` を埋める（空文字のままなら未上書きで en フォールバック）
# 3) 冪等 SQL マイグレーションを生成
npm run build:db-i18n-sql -- --locale=de --out=supabase/migrations/<timestamp>_i18n_de.sql
```
- コーチング自動メッセージ（`coaching_insert_welcome_messages` / `coaching_insert_resume_message`）の各国語文面は、`20261225113000_multilingual_locale_foundation.sql` をベースに `CASE v_pref_locale` 分岐を追加。
- スライド内画像は全海外言語で英語 `url_en` を共通利用。

## 3. UI カタログ・法的ページ・ヘルプ
- UI カタログ: `src/i18n/catalogs/<locale>/{common,billing}.json` を翻訳 → `npm run sync:ios-locales` で iOS Bundle へ自動同期。
- 法的ページ（`terms`, `privacy`, `tokushoho`）は各言語訳の冒頭に「法的解釈は日本語版/英語版を正本とする」旨の注記を付記。
- 音楽用語ルールは [glossary.md](file:///Users/apple/Documents/jazzify-lab/docs/i18n/glossary.md) を厳守（`Cmaj7`, `Bm7b5`, `II-V-I` 固定）。

## 4. 公開切替（全翻訳・DB適用・OGP画像・E2E 完了後）
1. `src/i18n/locales.ts` の `PUBLISHED_LOCALES` に `'de'` を追加。
2. `ios/Jazzify/App/Config.swift` の `AppLocale.publishedCases` に `.de` を追加し、`ios/Jazzify/Info.plist` の `CFBundleLocalizations` に `de` を追加。
3. `npm run generate:locale-html && npm run generate:sitemap && npm run verify:i18n`。
4. `public/og/jazzify-controller-de.jpg` 配置後、`social-cards.json` と `src/i18n/seo/de.json` の画像 URL を更新。
