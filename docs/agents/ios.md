# iOS Development, SPM & Parity Reference

Detail reference for `AGENTS.md`. Read before building or modifying anything under `ios/`.

## 1. Web ↔ iOS Parity

- クリア条件・ゲームルール・無料枠・チュートリアル仕様などを変更する際は、Web (`src/`) と iOS (`ios/Jazzify/`) の両方に影響がないか確認する。
- 課金は iOS が StoreKit / Apple IAP（日本 Web: Stripe、海外 Web: Lemon Squeezy）。利用可否の正本は `subscriptions.entitlement_state`（`profiles.rank` や `subscriptions.status` は補助）。

## 2. Xcode / SPM Pin Rules

- iOS の SPM ピンは `ios/Package.resolved` が正本。
- `xcodebuild` 後に xcodeproj 内の `Package.resolved` が消えても、その削除をコミットしない。`ios/ensure-package-resolved.sh` で復元する。
- `ios/project.yml` と `ios/Jazzify.xcodeproj/project.pbxproj` の同期（バージョンやリソース追加など）に注意する。
- `ios/Secrets.xcconfig` などの秘密ファイルは絶対にコミット・出力しない。

## 3. Build & Test Commands

- ビルド検証:
  ```bash
  xcodebuild -project ios/Jazzify.xcodeproj -scheme Jazzify -configuration Debug -destination 'generic/platform=iOS' build
  ```
- PESTO ネイティブテスト: 専用スキーム `JazzifyPesto` / `JazzifyPestoTests` を使用。詳細と回帰チェックは `ios/PERFORMANCE_NOTES.md` を参照。
- アプリバージョン（`MARKETING_VERSION`）パッチ上げ: `.agents/skills/bump-app-version/SKILL.md` を参照。
