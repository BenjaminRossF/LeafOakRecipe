# Book color contrast and orchestration

## Contract

The Book modal exposes ten canonical uppercase color presets, including Blue
`#2F5D8C` and Orange `#B4532A`, plus a separate custom `#RRGGBB` input. `Ink
muted` and `Danger` remain global design tokens but are not book presets.
Decorative icons and swatches allow the native radio labels to receive pointer
activation, while keyboard focus and 44px hit targets remain intact.

The modal preview and `BookBadge` use the shared `readableForeground` helper for
contrast-safe text. Invalid arbitrary colors use a deterministic fallback, and
color never communicates state by itself.

Create and edit management continue to use the existing `CreateBook`/`PatchBook`
contracts. Selected preset colors are submitted as canonical uppercase values,
with no API, authentication, backend, CORS, or AWS topology changes.

## Verification

Focused management integration coverage selects Blue and Orange through the
rendered modal, asserts the exact create payload and successful-close ordering,
and verifies edit radio state plus readable preview styling. Existing duplicate,
busy, refresh, and create/update behavior remains covered by the management and
modal specs. No seed data or `MockBookApi` is imported by feature tests.
