# Game Performance & Architecture Rules

Detail reference for `AGENTS.md`. Read before modifying gameplay loops, Phaser/canvas systems, audio/pitch detection, or high-frequency React views.

## Core Priority

This is a performance-sensitive game project. Correctness comes first, but every implementation must also protect runtime performance.

Before writing code, always consider:

- Can this be event-driven instead of checked every frame?
- Can this be cached instead of recalculated?
- Can this be updated only when state changes?
- Can this avoid allocation during gameplay?
- Can this avoid unnecessary React re-renders?

Do not add broad per-frame logic unless there is no reasonable alternative.

---

## 1. Per-Frame Logic

Do not add new per-frame work casually. Avoid adding logic to:

- `requestAnimationFrame`
- `Update` / `Tick` / `useFrame`
- `setInterval` / `setTimeout` loops
- animation loops / physics loops / render loops / polling effects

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

---

## 2. No Expensive Operations Inside Gameplay Loops

Do not perform these inside per-frame loops, physics loops, animation loops, or hot paths:

- broad array scans unless the collection is small and bounded
- DOM queries
- object creation in large quantities
- deep cloning
- JSON serialization/deserialization
- sorting or filtering large arrays
- React state updates
- asset loading or dynamic imports
- heavy math repeated unnecessarily
- unnecessary allocations or logging
- `map/filter/reduce` in hot paths if a simple loop avoids allocations
- repeated lookup of the same object or component

Move such work to initialization, cache-building, event handlers, dirty-flag updates, fixed lower-frequency systems, or worker/background-safe processing if appropriate.

---

## 3. Avoid Garbage Collection Pressure

Gameplay code must minimize runtime allocations.

Avoid in hot paths:

- creating new arrays or new objects
- creating closures repeatedly
- spreading large objects/arrays
- temporary vector/object creation
- unnecessary string construction
- inline object literals passed to frequently called functions

Prefer object reuse, object pools where appropriate, mutable internal scratch objects in performance-critical systems, preallocated arrays, and stable references.

React state should remain immutable, but low-level game simulation code may use controlled mutation when it improves performance and is isolated.

---

## 4. React Rendering Performance

Do not store rapidly changing per-frame game state in React state unless the UI truly needs it.

Bad:

```ts
setPlayerPosition(position); // inside a frame loop
```

Prefer:

- refs for high-frequency mutable runtime state
- React state only for UI-relevant changes
- external stores with selective subscriptions
- throttled UI updates, derived UI snapshots, dirty flags

Use `useMemo`, `useCallback`, and `memo` only when they reduce real re-render cost or stabilize dependencies. Do not add them blindly.

Do not put side effects in render (no fetches, subscriptions, timers, event listeners, random mutations, or imperative game updates in component bodies).

---

## 5. Effects, Subscriptions & Timers

Every `useEffect` that creates a subscription, listener, timer, animation frame, or external resource must clean it up.

```ts
useEffect(() => {
  window.addEventListener("resize", onResize);
  return () => window.removeEventListener("resize", onResize);
}, [onResize]);
```

- Avoid effects that poll state repeatedly; respond to specific state changes.
- Do not add `setInterval` or recursive `setTimeout` unless necessary. If used: justify why event-driven is not enough, use a clear interval, clean it up, avoid overlapping timers, and throttle React state updates.

---

## 6. Asset & Resource Loading

Do not load assets during gameplay hot paths. Assets should be preloaded, cached, reused, and released intentionally if needed. Do not repeatedly create audio, image, texture, model, or large data objects during gameplay.

---

## 7. Performance Reporting Requirement

After implementing or modifying game logic, report:

- whether any new per-frame logic was added
- whether any new timer/interval/polling loop was added
- whether any new React state update can happen at high frequency
- whether any new allocations happen inside hot paths
- whether any expensive operation was moved to cache/event/dirty-flag logic

If none were added, explicitly say so.

---

## 8. Game Architecture Rules

Separate responsibilities clearly:

- React components: UI only
- game systems: simulation and rules
- stores: shared state and subscriptions
- utils: pure helper functions
- assets: loading and caching
- input: keyboard/mouse/touch/controller handling
- rendering loop: minimal orchestration only

Avoid mixing UI rendering with game simulation, input handling with physics, asset loading with frame updates, or React state with high-frequency runtime state.

Prefer simple explicit systems over clever abstractions. Do not introduce a new manager, service, registry, or framework-style abstraction unless it removes real duplication or complexity.

---

## 9. Forbidden Patterns Unless Explicitly Justified

Do not introduce these without a clear reason (if unavoidable, explain why and minimize scope):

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
