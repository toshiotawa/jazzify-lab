# Coding, Testing & Workflow Standards

Detail reference for `AGENTS.md`.

## 1. General Principles

- All code must be valid TypeScript with strict mode enabled.
- Run `npm run type-check` (`tsc --noEmit`) and ensure 0 errors.
- Run `npm run lint` (ESLint `--max-warnings 0`) and ensure 0 errors and 0 warnings.
- Run `npx ts-prune` and ensure there are no unused exports.
- Run Vitest tests with `npm test` when code is changed.
- Do not claim that commands were run unless they were actually run; if commands cannot be run, clearly state which checks were not run.
- Write clean, minimal code; avoid unused variables, functions, imports, exports, files, and branches.
- Prefer deleting unnecessary code over adding abstractions.
- No `console.log`, `console.warn`, or `console.error` in production code. Use the project logger if needed.
- Prefer `const` over `let` unless reassignment is required.
- Use arrow functions for callbacks.

---

## 2. TypeScript Rules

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

## 3. React Rules

- Use React 18+ functional components (no class components).
- Follow Hooks rules strictly (no Hooks in loops, conditions, or nested functions).
- Always include required dependencies in hook dependency arrays; do not suppress `exhaustive-deps` unless there is a clear written reason.
- Ensure JSX accessibility.
- 不要なセカンダリラベルや説明を避ける。レイアウトに説明させる。
- No unused props; do not destructure props that are not used.
- Keep components small and focused.
- Separate game simulation logic from UI rendering logic.
- Do not place heavy computation directly in render; memoize expensive derived values only when useful.

---

## 4. Cleanup Rules

- Only export what is used by other files.
- Remove dead code immediately (unused branches, temporary helpers, old implementations).
- Do not keep fallback code unless it is actively used.
- Do not leave TODO comments for issues that should be fixed now.
- Check with `npx ts-prune` after generation and remove/refactor unused items.

---

## 5. Testing Rules

- Add Vitest tests for new pure functions and important logic.
- Prioritize tests for game rules, collision logic, scoring logic, state transitions, utility functions, and edge cases.
- Do not write shallow tests that only verify implementation details.
- Mock dependencies when needed; avoid testing React internals directly.
- New logic should be testable without requiring a real render loop whenever possible.
- Coverage should be high for new logic, but do not create meaningless tests only to satisfy a number.

---

## 6. Web / Vite Project Structure Rules

- Use React 18+ best practices.
- For Vite, imports must be relative or use configured aliases such as `@/path` (no unsupported absolute paths).
- Components go in `src/components/`.
- Game systems go in `src/game/` or the existing game logic directory.
- Utilities go in `src/utils/`.
- Hooks go in `src/hooks/`.
- Types go close to the code that owns them unless shared broadly.
- Avoid circular dependencies and keep file names and exports consistent.

---

## 7. Implementation Workflow & Final Response Format

1. Inspect the existing architecture before adding new patterns.
2. Choose the simplest implementation that satisfies the requirement.
3. Avoid adding new per-frame logic unless necessary; prefer event-driven, cached, or dirty-flag updates.
4. Write the code and remove unused code.
5. Run checks (`npm run type-check`, `npm run lint`, `npx ts-prune`, `npm test`) and fix all real errors.
6. Respond concisely with:
   - Summary of what changed
   - Files changed
   - Checks run and results
   - Performance impact (per-frame / timer / high-frequency React state / hot-path allocations / moved to cache-event-dirty-flag, or state none)
   - Any remaining risks
