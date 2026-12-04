日本語で回答すること。

# AI Coding Rules for This Project

> プロジェクト構成・主要コマンド・Antigravity スキル等のリポジトリ概要は `GEMINI.md` を参照。

## 0. Core Priority

This is a performance-sensitive game project.

Correctness comes first, but every implementation must also protect runtime performance.

Before writing code, always consider:

- Can this be event-driven instead of checked every frame?
- Can this be cached instead of recalculated?
- Can this be updated only when state changes?
- Can this avoid allocation during gameplay?
- Can this avoid unnecessary React re-renders?

Do not add broad per-frame logic unless there is no reasonable alternative.

---

## 1. General Principles

- All code must be valid TypeScript with strict mode enabled.
- Run `tsc --noEmit` and ensure 0 errors.
- Run ESLint with `npm run lint` and ensure 0 errors and 0 warnings.
- Run `npx ts-prune` and ensure there are no unused exports.
- Run Vitest tests with `npm test` when code is changed.
- Do not claim that commands were run unless they were actually run.
- If commands cannot be run, clearly state which checks were not run.
- Write clean, minimal code.
- Avoid unused variables, functions, imports, exports, files, and branches.
- Prefer deleting unnecessary code over adding abstractions.
- No `console.log`, `console.warn`, or `console.error` in production code. Use the project logger if needed.
- Prefer `const` over `let` unless reassignment is required.
- Use arrow functions for callbacks.

---

## 2. Performance Rules for Game Code

### 2.1 Per-frame logic

Do not add new per-frame work casually.

Avoid adding logic to:

- `requestAnimationFrame`
- `Update`
- `Tick`
- `useFrame`
- `setInterval`
- `setTimeout` loops
- animation loops
- physics loops
- render loops
- polling effects

Any new per-frame or repeated loop logic must include a short justification in the final response.

Before adding per-frame logic, prefer:

- event-driven updates
- dirty flags
- cached values
- throttled updates
- fixed-interval updates
- spatial partitioning
- precomputed data
- state-change-based updates

Bad:

```ts
// Checking everything every frame
for (const enemy of enemies) {
  enemy.findNearestTarget(players);
}
```

Better:

```ts
// Recalculate only on a fixed interval or when relevant state changes
targetingSystem.updateIfNeeded(elapsedTime);
```

### 2.2 No expensive operations inside gameplay loops

Do not perform these inside per-frame loops, physics loops, animation loops, or hot paths:

- broad array scans unless the collection is small and bounded
- DOM queries
- object creation in large quantities
- deep cloning
- JSON serialization/deserialization
- sorting
- filtering large arrays
- React state updates
- asset loading
- dynamic imports
- heavy math repeated unnecessarily
- unnecessary allocations
- logging
- `map/filter/reduce` in hot paths if a simple loop avoids allocations
- repeated lookup of the same object or component

If such work is necessary, move it to:

- initialization
- cache-building
- event handlers
- dirty-flag updates
- fixed lower-frequency systems
- worker/background-safe processing if appropriate

### 2.3 Avoid garbage collection pressure

Gameplay code must minimize runtime allocations.

Avoid in hot paths:

- creating new arrays
- creating new objects
- creating closures repeatedly
- spreading large objects/arrays
- temporary vector/object creation
- unnecessary string construction
- inline object literals passed to frequently called functions

Prefer:

- object reuse
- object pools where appropriate
- mutable internal scratch objects in performance-critical systems
- preallocated arrays
- stable references

React state should remain immutable, but low-level game simulation code may use controlled mutation when it improves performance and is isolated.

### 2.4 React rendering performance

Avoid unnecessary React re-renders.

Do not store rapidly changing per-frame game state in React state unless the UI truly needs it.

Bad:

```ts
setPlayerPosition(position);
```

inside a frame loop.

Prefer:

- refs for high-frequency mutable runtime state
- React state only for UI-relevant changes
- external stores with selective subscriptions
- throttled UI updates
- derived UI snapshots
- dirty flags

Use `useMemo`, `useCallback`, and `memo` only when they reduce real re-render cost or stabilize dependencies. Do not add them blindly.

Do not put side effects in render.

No fetches, subscriptions, timers, event listeners, random mutations, or imperative game updates in component bodies.

### 2.5 Effects and subscriptions

Every `useEffect` that creates a subscription, listener, timer, animation frame, or external resource must clean it up.

Bad:

```ts
useEffect(() => {
  window.addEventListener("resize", onResize);
}, []);
```

Good:

```ts
useEffect(() => {
  window.addEventListener("resize", onResize);
  return () => window.removeEventListener("resize", onResize);
}, [onResize]);
```

Avoid effects that poll state repeatedly.

Prefer effects that respond to specific state changes.

### 2.6 Timers and intervals

Do not add `setInterval` or recursive `setTimeout` unless necessary.

If a timer is used:

- justify why an event-driven approach is not enough
- use a clear interval
- clean it up
- avoid creating overlapping timers
- avoid updating React state every tick unless throttled

### 2.7 Asset and resource loading

Do not load assets during gameplay hot paths.

Assets should be:

- preloaded
- cached
- reused
- released intentionally if needed

Do not repeatedly create audio, image, texture, model, or large data objects during gameplay.

### 2.8 Performance reporting requirement

After implementing or modifying game logic, report:

- whether any new per-frame logic was added
- whether any new timer/interval/polling loop was added
- whether any new React state update can happen at high frequency
- whether any new allocations happen inside hot paths
- whether any expensive operation was moved to cache/event/dirty-flag logic

If none were added, explicitly say so.

---

## 3. TypeScript Rules

- Never use `any`.
- Prefer precise types over broad types.
- Use interfaces or type aliases for props, state, domain objects, and return values.
- No unused variables, functions, imports, or exports.
- No unused parameters unless prefixed with `_`.
- Avoid type assertions such as `as` and non-null assertions `!`.
- Prefer type guards, discriminated unions, and explicit validation.
- Avoid overly generic abstractions unless they clearly reduce complexity.
- Do not weaken types to make errors disappear.

---

## 4. React Rules

- Use React 18+ functional components.
- No class components.
- Follow Hooks rules strictly.
- No Hooks in loops, conditions, or nested functions.
- Always include required dependencies in hook dependency arrays.
- Do not suppress `exhaustive-deps` unless there is a clear written reason.
- Ensure JSX accessibility.
- 不要なセカンダリラベルや説明を避ける。レイアウトに説明させる。
- No unused props.
- Do not destructure props that are not used.
- Keep components small and focused.
- Separate game simulation logic from UI rendering logic.
- Do not place heavy computation directly in render.
- Memoize expensive derived values only when useful.

---

## 5. Game Architecture Rules

Separate responsibilities clearly:

- React components: UI only
- game systems: simulation and rules
- stores: shared state and subscriptions
- utils: pure helper functions
- assets: loading and caching
- input: keyboard/mouse/touch/controller handling
- rendering loop: minimal orchestration only

Avoid mixing:

- UI rendering and game simulation
- input handling and physics
- asset loading and frame updates
- React state and high-frequency runtime state

Prefer simple explicit systems over clever abstractions.

Do not introduce a new manager, service, registry, or framework-style abstraction unless it removes real duplication or complexity.

---

## 6. Cleanup Rules

- Only export what is used by other files.
- Remove dead code immediately.
- Remove unused branches, temporary helpers, and old implementations.
- Do not keep fallback code unless it is actively used.
- Do not leave TODO comments for issues that should be fixed now.
- Check with `npx ts-prune` after generation.
- If unused items are found, remove or refactor them.

---

## 7. Testing Rules

- Add Vitest tests for new pure functions and important logic.
- Prioritize tests for:
  - game rules
  - collision logic
  - scoring logic
  - state transitions
  - utility functions
  - edge cases
- Do not write shallow tests that only verify implementation details.
- Mock dependencies when needed.
- Avoid testing React internals directly.
- New logic should be testable without requiring a real render loop whenever possible.

Coverage should be high for new logic, but do not create meaningless tests only to satisfy a number.

---

## 8. Project-Specific Rules

- Use React 18+ best practices.
- For Vite, imports must be relative or use configured aliases such as `@/path`.
- No unsupported absolute paths.
- Components go in `src/components/`.
- Game systems go in `src/game/` or the existing game logic directory.
- Utilities go in `src/utils/`.
- Hooks go in `src/hooks/`.
- Types go close to the code that owns them unless shared broadly.
- Avoid circular dependencies.
- Keep file names and exports consistent.
- 耳コピバトル（コードヴォイシング）の譜面調号は Supabase の `ear_training_stages.key_fifths`（デフォルト）と、必要ならフレーズ単位の `ear_training_phrases.key_fifths`（NULL のときステージを継承）。MusicXML の `<fifths>` と同じ -7〜7。
- iOS の SPM ピンは `ios/Package.resolved` が正本。`xcodebuild` 後に xcodeproj 内の `Package.resolved` が消えても、その削除をコミットしない。`ios/ensure-package-resolved.sh` で復元する。
- Supabase マイグレーションのリモート適用手順は **§12** を参照。

---

## 9. Implementation Workflow

When generating or modifying code:

1. Inspect the existing architecture before adding new patterns.
2. Choose the simplest implementation that satisfies the requirement.
3. Avoid adding new per-frame logic unless necessary.
4. Prefer event-driven, cached, or dirty-flag-based updates.
5. Write the code.
6. Remove unused code.
7. Run or request running:
   - `tsc --noEmit`
   - `npm run lint`
   - `npx ts-prune`
   - `npm test`
8. Fix all real errors.
9. Report (see also Section 11 Final Response Format):
   - changed files
   - whether checks were run
   - whether any per-frame/timer/high-frequency logic was added
   - any performance risks that remain

Do not output final code while pretending checks passed if they were not actually run.

---

## 10. Forbidden Patterns Unless Explicitly Justified

Do not introduce these without a clear reason:

- new global polling loops
- new frame-loop scans over all entities
- React state updates every frame
- broad DOM queries during gameplay
- asset loading during gameplay
- repeated object creation in hot paths
- unnecessary manager/service abstractions
- duplicated state sources
- hidden side effects in utility functions
- large rewrites for small feature requests
- adding dependencies for simple problems
- weakening TypeScript types to silence errors
- disabling lint rules to pass checks

If one of these is unavoidable, explain why and minimize the scope.

---

## 11. Final Response Format

After implementation, respond concisely with:

- Summary of what changed
- Files changed
- Checks run and results
- Performance impact (include Section 2.8 items: per-frame/timer/high-frequency state/allocations, or state none)
- Any remaining risks

This aligns with Section 9 step 9 and Section 2.8.

---

## 12. Supabase マイグレーション（リモート適用）

正本 SQL は `supabase/migrations/*.sql`。リンク先プロジェクトは `supabase link` 済みの **Jazzify**（`tfjubyqveoivwfmqeoij`、東京）を前提とする。

### 12.1 エージェントは CLI を使う（MCP に依存しない）

- **Cursor の Supabase MCP**（OAuth）が `Unrecognized client_id` 等で失敗することがある。マイグレーション適用・履歴確認は **Supabase CLI** で行う。
- ローカル Docker なしでも、`supabase login` 済みなら `supabase migration list` / `supabase db push` はリモートへ接続できる（`Initialising login role...` は正常）。

### 12.2 基本コマンド

```bash
supabase migration list          # 左=ローカル、右=リモートの適用済みバージョン
supabase db push --dry-run --yes # 適用予定の確認（stdout/stderr 両方に出力される）
supabase db push --yes           # 未適用分をリモートに適用
```

適用後は `supabase migration list` で対象バージョンが **ローカル・リモート両方** に出ることを確認する。

### 12.3 履歴ずれ（よくあるエラーと対処）

このリポジトリは過去にリモート直適用・スカッシュ・**同一タイムスタンプの別ファイル**（例: 同じ `20251104090000` が2本）があり、CLI の履歴と `supabase/migrations/` が完全には一致しない。

| 症状 | 意味 | エージェントの対処 |
| :--- | :--- | :--- |
| `Remote migration versions not found in local migrations directory` | リモート履歴に、ローカルに無いバージョンが残っている | CLI が示す `supabase migration repair --status reverted <versions...>` を実行（**履歴テーブルの整理**。既存スキーマは消えない）。その後 `db push` を再試行。 |
| `Found local migration files to be inserted before the last migration` / `duplicate key ... schema_migrations_pkey` | リモートは新しいが、ローカルに「順序が古い扱い」や **重複 version** のファイルが残っている | いきなり `--include-all` で全件流さない。下記 **12.4** で **今回追加したマイグレーションだけ** を適用する。 |
| `supabase db push --include-all` で古い SQL が再実行されそう | 本番データ破損リスク | 原則禁止。どうしても必要なら dry-run で対象ファイルを全件確認し、ユーザーに明示承認を得る。 |

`migration repair` は **本番スキーマのロールバックではない**。`supabase_migrations.schema_migrations` の記録を CLI と整合させる操作。実行後は `migration list` を必ず見る。

### 12.4 新規マイグレーションだけを適用する（推奨手順）

`db push` が重複 version や順序で止まり、**末尾の未適用ファイルだけ**載せたいとき:

1. `supabase db push --include-all --dry-run --yes` の出力を **ファイルに保存**（`2>&1` で stderr も含める）。
2. 出力から `20261204....sql` 等の **適用予定ファイル名**を抽出する。
3. **今回適用したいもの以外**を一時退避（例: `/tmp/jazzify_migration_stash/` へ `mv`。git 履歴は触らない）。
4. `supabase db push --yes` で残したファイルだけ適用する。
5. 退避した SQL を **すべて** `supabase/migrations/` に戻す。
6. `supabase migration list` で新版本がリモートに付いたことを確認する。

新規ファイルは `supabase migration new <name>` で作り、**既存と重ならないタイムスタンプ**にする（同じ14桁 prefix の二重定義を増やさない）。

### 12.5 検証（任意）

Dashboard → SQL Editor または RPC 名の存在確認で、マイグレーションの意図（関数・ポリシー・シード）が載ったかを見る。エージェントは **適用を主張する前に** `migration list` の結果を実際に取ること（§1: 実行していないコマンドを通したことにしない）。
