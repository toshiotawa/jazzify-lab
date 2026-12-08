日本語で回答すること。

# Jazzify Agent Rules

Node `>=22.12.0`.

## Core Performance Invariants
- Correctness first, but this is a performance-sensitive game: prefer event-driven, cached, dirty-flag, or state-change updates.
- No new per-frame (`rAF`/`Update`/`Tick`/`useFrame`), `setInterval`/recursive `setTimeout`, or polling loops without justification.
- No broad scans, DOM queries, asset loads, or repeated allocations inside gameplay hot paths.
- Keep high-frequency runtime state in refs/stores, not per-frame React state; separate UI from simulation; clean up every `useEffect` listener/timer/subscription.

## Project Coding Conventions
- TypeScript strict: no `any`; avoid `as`/`!`; `_`-prefix unused params; no unused exports/dead code; no `console.*` in prod (use project logger); never weaken types or disable lint rules.
- React 18+ functional components; strict Hooks (never suppress `exhaustive-deps` without written reason); 不要なセカンダリラベルや説明を避ける。レイアウトに説明させる。
- Vite imports: relative or `@/path` only. Layout: `src/components/`, `src/game/`, `src/utils/`, `src/hooks/` (no circular deps). Add Vitest tests for new pure/game logic.

## Repo-Specific Invariants & Gotchas
- **Web <-> iOS parity**: Check both `src/` and `ios/Jazzify/` for clear conditions, game rules, free tier, or tutorial changes.
- **Billing & entitlement SSOT**: JP Web = Stripe, Overseas Web = Lemon Squeezy, iOS = StoreKit/Apple IAP. Access SSOT is `subscriptions.entitlement_state` (`profiles.rank` / `subscriptions.status` are secondary).
- **Ear-training key signature**: `ear_training_stages.key_fifths` (default) & `ear_training_phrases.key_fifths` (NULL inherits stage; MusicXML `<fifths>` `-7..7`).
- **iOS SPM & Xcode**: `ios/Package.resolved` is SSOT; never commit deletion of xcodeproj's `Package.resolved` after `xcodebuild` (restore: `ios/ensure-package-resolved.sh`). Sync `ios/project.yml` & `ios/Jazzify.xcodeproj/project.pbxproj`.
- **Runtime & generated**: `supabase/functions/` is Deno (not Node/Vitest). `public/ort/` & `public/vendor/` are `postinstall`-generated (gitignored).
- **Search scope**: Exclude `public/`, `assets-src/`, `scripts/data/`, `dist/`, `node_modules/`, `音源作成/`. Scope to `src/`, `ios/Jazzify/`, `netlify/`, `supabase/`, `scripts/`.
- **Safety**: Never commit or print secrets (`.env`, `.env.r2`, `/env.r2`, `ios/Secrets.xcconfig`, etc.). No destructive ops or `git push` unless explicitly instructed.

## Verification & Final Report
Run after code changes (never claim unrun checks; state skipped ones):
- `npm run type-check` (`tsc --noEmit`, 0 errors)
- `npm run lint` (0 errors, 0 warnings)
- `npx ts-prune` (0 unused exports)
- `npm test` (Vitest)

Final response (concise):
- Summary of changes & files changed
- Checks run & results
- Performance impact (report all 5: new per-frame logic, timers/polling, high-frequency React state, hot-path allocations, and cache/event/dirty-flag offloads — or explicitly state none)
- Remaining risks

## On-Demand Reference Docs (Read Only When Relevant)
- Game performance & forbidden patterns: [performance.md](docs/agents/performance.md)
- TS / React / testing / cleanup details: [coding-standards.md](docs/agents/coding-standards.md)
- Repo layout & extra commands (build/blog/PESTO): [repo-reference.md](docs/agents/repo-reference.md)
- iOS build, SPM & PESTO tests: [ios.md](docs/agents/ios.md)
- Supabase migrations (read before touching DB; use CLI not MCP, never run `--include-all` blindly): [supabase-migrations.md](docs/agents/supabase-migrations.md)
