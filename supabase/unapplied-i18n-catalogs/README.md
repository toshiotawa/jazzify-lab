# 未適用の i18n catalog

このフォルダの韓国語・イタリア語・スペイン語・繁体字中国語の catalog 4 件は、本番 DB に適用されていません。

- `20261225152000_i18n_ko_catalog.sql`
- `20261225154000_i18n_it_catalog.sql`
- `20261225154500_i18n_es_catalog.sql`
- `20261225159000_i18n_zh_hant_catalog.sql`

未翻訳のドイツ語が含まれており、実行すると `billing_campaigns` の `i18n` を古い料金・キャンペーン文言で上書きします。**このまま実行しないでください。** 自動適用を防ぐため、`supabase/migrations/` の外に移しています。
