# Web ロードフロー計測（改善前後）

## 手順

1. `npm run build:app && npm run preview`
2. ブラウザ DevTools → Network で **Disable cache**、**Slow 4G** を任意
3. コンソールで `localStorage.setItem('jazzifyLoadMetrics','1')` のあとリロード（本番ビルドでも有効）
4. `__jazzifyLoadMetrics.reset()` を実行
5. フロー: ログイン → ダッシュボード → コース一覧 → クエスト詳細 → 課題開始 → リトライ or 戻る → 詳細
6. `__jazzifyLoadMetrics.get()` で `loadingScreenShows` 件数とラベル、`htmlDocumentLoads` を記録
7. Network タブで **Document** タイプの件数（HTML 再取得）を手動メモ

## 目標

- 通常ページ間: HTML Document 0 回、連続する異種ロード UI なし
- ゲーム境界（`/main/play`）: Document 1 回まで