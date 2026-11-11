# UI architecture review

Reviewed 2026-11-11. This pass covers the landing showcase, shared UI styling overrides, and administration rendering. It is not a claim that every screen has received exhaustive interaction testing.

## Changes

- Separated the showcase entry, carousel, playback lifecycle, demo frame, shared demo elements, and seven feature previews. Each module has a specific responsibility.
- Registered demo names, headings, CSS variants and preview components together in `feature-showcase.tsx`. Carousel labels derive from those same slide records.
- Replaced demo navigation conditionals with explicit view and section configuration. The demo rail continues to use the product's space registry and shared sidebar hierarchy components.
- Moved long asynchronous administration handlers out of JSX, and replaced nested tab-query selection with keyed lookup.
- Removed CSS `!important` declarations and Tailwind important utilities. Shared class merging resolves consumer overrides. Motion declarations now opt in through `prefers-reduced-motion: no-preference`, instead of a global important reset.
- Kept the existing typography tokens and inherited font family. No new visual language or font introduced.

## Extension rules

Use configuration for stable repeated definitions such as navigation, feature registration, labels, and supported variants. Keep stateful interactions in components or hooks, and business rules in domain services. Avoid configuration that hides control flow or bypasses TypeScript.

New previews belong in their own module and one feature registry entry. Playback owns timers, visibility and reduced-motion handling. Previews consume playback state and never call production mutation endpoints.

Product UI uses shared shadcn primitives and the established type and colour tokens. Use flex/grid with explicit minimum sizing for scrollable children. Avoid viewport arithmetic duplicated across descendants and avoid important overrides. Keep exceptional styling scoped to its feature.

Permissions, guest quotas and Orb authorization remain server-owned. A UI visibility condition is not an access policy. Configuration must not turn sensitive authorization checks into client-controlled values.

Prefer named handlers and early returns to nested conditional expressions. Extract components for independent responsibilities or actual repeated behaviour, rather than fragmenting every wrapper element.

## Verification and remaining work

Workspace typechecking and production build passed. All 11 existing unit tests passed. Browser checks at 1436px and 390px confirmed no horizontal page overflow in the showcase. Reduced-motion CSS was reviewed; OS-level reduced-motion emulation was not performed during this pass.

The production build still reports large application and LiveKit chunks. LiveKit remains an on-demand dependency. Bundle analysis and further route/dependency splitting remain separate performance work; raising the warning threshold would not improve performance.

The landing stylesheet still contains historical styling and remains a candidate for incremental removal of unused selectors and feature-local CSS extraction. This pass intentionally preserves those selectors rather than guessing which dynamic states are unused. Full signed-in screen, keyboard, zoom and assistive-technology regression coverage remains necessary before a broad release.
